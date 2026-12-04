"use strict";
// Learning groups: an organization (a nonprofit, a school, a workforce program) follows its learners' progress on the learning dashboard (owner, 4 Dec 2026).
// Anyone signed in can start a group and gets a join code; a learner joins with that code, and is told when joining that the group's leaders will see their name, email,
// courses, lessons, test scores, certificates and study time. A learner can leave at any time, and the group then sees nothing more of them.
//
// Kept in the record store's one shared account (as certificates are):
//   koachlearn-group:<CODE>              the group: its name, leaders and how many members it has
//   koachlearn-group:<CODE>:members:<n>  its members, 100 to a page (so one page is rewritten when someone joins, not the whole list)
//   koachlearn-groups-of:<userId>        the groups a person leads or belongs to
// Joins and leaves of one group are done one at a time inside this server (one server runs the site).
//
//   createGroup(records, person, { name }) / joinGroup(records, person, code) / leaveGroup(records, person, code)
//   groupsOf(records, userId) / readGroup(records, code) / groupPage(records, code, viewerId, page)

const crypto = require("crypto");
const { CERTIFICATE_TENANT } = require("./koachlearn-certificate.js");

const GROUP_TENANT = process.env.KOACHLEARN_GROUP_TENANT_ID || CERTIFICATE_TENANT;
const PAGE_SIZE = 100;
const MAX_MEMBERS = 20000;
const MAX_GROUPS_LED = 25;
const RECORD = Object.freeze({
  group: { recordType: "koachlearn-learning-group", workspace: code => `koachlearn-group:${code}` },
  page: { recordType: "koachlearn-learning-group-members", workspace: (code, n) => `koachlearn-group:${code}:members:${n}` },
  mine: { recordType: "koachlearn-learning-groups-of", workspace: userId => `koachlearn-groups-of:${userId}` }
});
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = (randomBytes = crypto.randomBytes) => [...randomBytes(8)].map(byte => LETTERS[byte % LETTERS.length]).join("");
const normalCode = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const cleanText = (value, max) => String(value || "").normalize("NFC").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

// (one change at a time per group)
const queues = new Map();
function oneAtATime(key, work) {
  const before = queues.get(key) || Promise.resolve();
  const run = before.then(work, work);
  const settled = run.catch(() => null);
  queues.set(key, settled);
  settled.then(() => { if (queues.get(key) === settled) queues.delete(key); });
  return run;
}

async function readOne(records, workspaceId, recordType) {
  if (!records?.list) return null;
  const rows = await records.list({ tenantId: GROUP_TENANT, workspaceId, recordType, limit: 1 }).catch(() => []);
  const data = rows && rows[0] && rows[0].data;
  return data && typeof data === "object" ? data : null;
}
const write = (records, ownerId, workspaceId, recordType, data) => records.upsertSingleton({ tenantId: GROUP_TENANT, ownerId, workspaceId, recordType, classification: "standard",
  data, provenance: { source: "koachlearn-learning-groups" }, actorId: ownerId });

const readGroup = (records, code) => readOne(records, RECORD.group.workspace(normalCode(code)), RECORD.group.recordType);
async function mineOf(records, userId) { return (await readOne(records, RECORD.mine.workspace(userId), RECORD.mine.recordType)) || { groups: [] }; }

async function groupsOf(records, userId) {
  const mine = await mineOf(records, userId);
  const out = [];
  for (const entry of mine.groups || []) {
    const group = await readGroup(records, entry.code);
    if (group) out.push({ code: group.code, name: group.name, role: entry.role, members: Number(group.count) || 0 });
  }
  return out;
}

async function createGroup(records, { userId, name: personName = "" }, { name }, { randomBytes, now = () => new Date() } = {}) {
  const groupName = cleanText(name, 80);
  if (!records?.upsertSingleton || !userId || groupName.length < 2) return { ok: false, why: "name" };
  const mine = await mineOf(records, userId);
  if ((mine.groups || []).filter(entry => entry.role === "leader").length >= MAX_GROUPS_LED) return { ok: false, why: "too-many" };
  for (let tries = 0; tries < 3; tries += 1) {
    const code = newCode(randomBytes);
    if (await readGroup(records, code)) continue;
    const group = { code, name: groupName, createdAt: now().toISOString(), leaders: [{ userId, name: cleanText(personName, 80) }], count: 0, pages: 0 };
    await write(records, userId, RECORD.group.workspace(code), RECORD.group.recordType, group);
    await oneAtATime(`mine:${userId}`, async () => {
      const fresh = await mineOf(records, userId);
      await write(records, userId, RECORD.mine.workspace(userId), RECORD.mine.recordType, { groups: [...(fresh.groups || []), { code, role: "leader" }] });
    });
    return { ok: true, group: { code, name: groupName } };
  }
  return { ok: false, why: "busy" };
}

// person = { userId, tenantId, name, email }: tenantId is where the learner's own progress is kept, so the group's leaders can read it.
async function joinGroup(records, { userId, tenantId, name = "", email = "" }, code, { now = () => new Date() } = {}) {
  const wanted = normalCode(code);
  if (!records?.upsertSingleton || !userId || !tenantId || !/^[A-Z0-9]{8}$/.test(wanted)) return { ok: false, why: "code" };
  return oneAtATime(`group:${wanted}`, async () => {
    const group = await readGroup(records, wanted);
    if (!group) return { ok: false, why: "code" };
    const mine = await mineOf(records, userId);
    if ((mine.groups || []).some(entry => entry.code === wanted && entry.role === "member")) return { ok: true, already: true, group: { code: wanted, name: group.name } };
    if ((Number(group.count) || 0) >= MAX_MEMBERS) return { ok: false, why: "full" };
    // (the newest page, or a new one when it is full)
    let n = Math.max(0, (Number(group.pages) || 1) - 1);
    let page = (await readOne(records, RECORD.page.workspace(wanted, n), RECORD.page.recordType)) || { members: [] };
    if (page.members.length >= PAGE_SIZE) { n += 1; page = { members: [] }; }
    const member = { userId, tenantId, name: cleanText(name, 80), email: cleanText(email, 120), joinedAt: now().toISOString() };
    await write(records, userId, RECORD.page.workspace(wanted, n), RECORD.page.recordType, { members: [...page.members, member] });
    await write(records, group.leaders[0].userId, RECORD.group.workspace(wanted), RECORD.group.recordType, { ...group, count: (Number(group.count) || 0) + 1, pages: Math.max(Number(group.pages) || 0, n + 1) });
    await oneAtATime(`mine:${userId}`, async () => {
      const fresh = await mineOf(records, userId);
      await write(records, userId, RECORD.mine.workspace(userId), RECORD.mine.recordType, { groups: [...(fresh.groups || []).filter(entry => !(entry.code === wanted && entry.role === "member")), { code: wanted, role: "member", page: n }] });
    });
    return { ok: true, already: false, group: { code: wanted, name: group.name } };
  });
}

async function leaveGroup(records, { userId }, code) {
  const wanted = normalCode(code);
  const mine = await mineOf(records, userId);
  const entry = (mine.groups || []).find(item => item.code === wanted && item.role === "member");
  if (!entry) return { ok: false, why: "not-member" };
  return oneAtATime(`group:${wanted}`, async () => {
    const group = await readGroup(records, wanted);
    const page = (await readOne(records, RECORD.page.workspace(wanted, entry.page), RECORD.page.recordType)) || { members: [] };
    const kept = page.members.filter(member => member.userId !== userId);
    if (kept.length !== page.members.length) await write(records, userId, RECORD.page.workspace(wanted, entry.page), RECORD.page.recordType, { members: kept });
    if (group) await write(records, group.leaders[0].userId, RECORD.group.workspace(wanted), RECORD.group.recordType, { ...group, count: Math.max(0, (Number(group.count) || 0) - 1) });
    await oneAtATime(`mine:${userId}`, async () => {
      const fresh = await mineOf(records, userId);
      await write(records, userId, RECORD.mine.workspace(userId), RECORD.mine.recordType, { groups: (fresh.groups || []).filter(item => !(item.code === wanted && item.role === "member")) });
    });
    return { ok: true, group: { code: wanted, name: group ? group.name : "" } };
  });
}

// One page of a group's members, for one of its leaders only: who they are and when they joined (their progress is read by the caller from their own records).
async function groupPage(records, code, viewerId, page = 0) {
  const group = await readGroup(records, code);
  if (!group) return { ok: false, status: 404, why: "code" };
  if (!(group.leaders || []).some(leader => leader.userId === viewerId)) return { ok: false, status: 403, why: "not-leader" };
  const pages = Number(group.pages) || 0;
  const n = Math.min(Math.max(Number(page) || 0, 0), Math.max(pages - 1, 0));
  const stored = pages ? await readOne(records, RECORD.page.workspace(group.code, n), RECORD.page.recordType) : null;
  return { ok: true, group: { code: group.code, name: group.name, members: Number(group.count) || 0, createdAt: group.createdAt }, page: n, pages: Math.max(pages, 1), members: (stored && stored.members) || [] };
}

module.exports = Object.freeze({ GROUP_TENANT, PAGE_SIZE, RECORD, createGroup, joinGroup, leaveGroup, groupsOf, readGroup, groupPage, normalCode, newCode });
