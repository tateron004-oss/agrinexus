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
//
// A free pilot (owner, 4 Dec 2026: "how many students, courses? ... so we dont get 50 people choosing multiple courses"): Koach Learn's team (an admin) makes a group a pilot,
// with up to 25 places, up to 3 courses chosen with the organization, and 14 days (owner, 5 Dec 2026: one course, up to 14 days to complete it; "this cannot be an effort that is longstanding", so never more than 30 days). Each learner who joins takes one place (leaving does not give it back, so 25 places mean
// 25 people), and the first pilot course they study becomes their one pilot course. At most 3 pilots run at once. While it runs, a pilot learner studies their pilot course free
// and nothing else through the pilot; when it ends, their progress and certificates stay.
//   makePilot(records, admin, code, { courses: [{ slug, name }], seats, days, startsAt }) / pilotAccess(records, userId, slug) / pilotOf(group)
//
// Paid course seats (owner, 6 Dec 2026: sponsors and yearly contracts, "yes build it"): an organization or a sponsor pays Koach Learn (by invoice) for a block of course seats, and
// Koach Learn's team (an admin) adds them to the organization's group. One seat is one learner taking one course: the first time a member studies a course, a seat becomes theirs
// for it (up to perLearner courses each, 1 unless the contract says more), and they study it like a bought course, with Kyro by voice. Seats are used within the contract's
// days (a year unless said otherwise); adding seats again tops the block up. Progress and certificates stay when the seats end.
//   addSeats(records, admin, code, { seats, days, perLearner, startsAt }) / seatAccess(records, userId, slug) / seatsOf(group)

const crypto = require("crypto");
const { CERTIFICATE_TENANT } = require("./koachlearn-certificate.js");

const GROUP_TENANT = process.env.KOACHLEARN_GROUP_TENANT_ID || CERTIFICATE_TENANT;
const PAGE_SIZE = 100;
const MAX_MEMBERS = 20000;
const MAX_GROUPS_LED = 25;
const SEATS = Object.freeze({ maxSeats: 100000, days: 365, maxDays: 731, perLearner: 1, maxPerLearner: 50 });
const PILOT = Object.freeze({ seats: 25, maxSeats: 100, days: 14, maxDays: 30, maxCourses: 3, maxActive: Math.max(1, Number(process.env.KOACHLEARN_MAX_PILOTS) || 3) });
const RECORD = Object.freeze({
  group: { recordType: "koachlearn-learning-group", workspace: code => `koachlearn-group:${code}` },
  page: { recordType: "koachlearn-learning-group-members", workspace: (code, n) => `koachlearn-group:${code}:members:${n}` },
  mine: { recordType: "koachlearn-learning-groups-of", workspace: userId => `koachlearn-groups-of:${userId}` },
  pilots: { recordType: "koachlearn-learning-pilots", workspace: () => "koachlearn-pilots" }
});
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
// (every code has at least one letter AND one digit: Kyro reads a code back by those, so before 5 Dec 2026 about 1 code in 11, all letters, could never be said back to join)
const newCode = (randomBytes = crypto.randomBytes) => {
  const bytes = [...randomBytes(8)];
  const code = bytes.map(byte => LETTERS[byte % LETTERS.length]);
  const DIGITS = LETTERS.replace(/[A-Z]/g, ""), ALPHA = LETTERS.replace(/\d/g, "");
  if (!code.some(ch => /\d/.test(ch))) code[7] = DIGITS[bytes[7] % DIGITS.length];
  if (!code.some(ch => /[A-Z]/.test(ch))) code[0] = ALPHA[bytes[0] % ALPHA.length];
  return code.join("");
};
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
    if (group) out.push({ code: group.code, name: group.name, role: entry.role, members: Number(group.count) || 0, pilot: pilotOf(group), seats: seatsOf(group) });
  }
  return out;
}

// One leader asking twice for the same name (a request sent again, two screens, a retry) gets the group they already made, not a second one with another code. Requests from one person are
// taken one at a time so two arriving together cannot both pass the check.
function createGroup(records, person, request, options) {
  const userId = person && person.userId;
  return userId ? oneAtATime(`create:${userId}`, () => createGroupNow(records, person, request, options)) : createGroupNow(records, person, request, options);
}

async function createGroupNow(records, { userId, name: personName = "" }, { name }, { randomBytes, now = () => new Date() } = {}) {
  const groupName = cleanText(name, 80);
  if (!records?.upsertSingleton || !userId || groupName.length < 2) return { ok: false, why: "name" };
  const mine = await mineOf(records, userId);
  for (const entry of (mine.groups || []).filter(item => item.role === "leader")) {
    const led = await readGroup(records, entry.code);
    if (led && String(led.name || "").trim().toLowerCase() === groupName.toLowerCase()) return { ok: true, already: true, group: { code: led.code, name: led.name } };
  }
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
    const pilot = group.pilot || null;
    const holders = pilot ? (pilot.holders || []) : [];
    if (pilot && now().getTime() >= Date.parse(pilot.endsAt)) return { ok: false, why: "ended", group: { code: wanted, name: group.name }, pilot: pilotOf(group, now().getTime()) };
    if (pilot && !holders.includes(userId) && holders.length >= pilot.seats) return { ok: false, why: "full", group: { code: wanted, name: group.name }, pilot: pilotOf(group, now().getTime()) };
    // (the newest page, or a new one when it is full)
    let n = Math.max(0, (Number(group.pages) || 1) - 1);
    let page = (await readOne(records, RECORD.page.workspace(wanted, n), RECORD.page.recordType)) || { members: [] };
    if (page.members.length >= PAGE_SIZE) { n += 1; page = { members: [] }; }
    const member = { userId, tenantId, name: cleanText(name, 80), email: cleanText(email, 120), joinedAt: now().toISOString() };
    await write(records, userId, RECORD.page.workspace(wanted, n), RECORD.page.recordType, { members: [...page.members, member] });
    await write(records, group.leaders[0].userId, RECORD.group.workspace(wanted), RECORD.group.recordType, { ...group, count: (Number(group.count) || 0) + 1, pages: Math.max(Number(group.pages) || 0, n + 1),
      ...(pilot ? { pilot: { ...pilot, holders: holders.includes(userId) ? holders : [...holders, userId] } } : {}) });
    await oneAtATime(`mine:${userId}`, async () => {
      const fresh = await mineOf(records, userId);
      await write(records, userId, RECORD.mine.workspace(userId), RECORD.mine.recordType, { groups: [...(fresh.groups || []).filter(entry => !(entry.code === wanted && entry.role === "member")), { code: wanted, role: "member", page: n }] });
    });
    return { ok: true, already: false, group: { code: wanted, name: group.name }, pilot: pilot ? pilotOf({ ...group, pilot: { ...pilot, holders: holders.includes(userId) ? holders : [...holders, userId] } }, now().getTime()) : null };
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
  return { ok: true, group: { code: group.code, name: group.name, members: Number(group.count) || 0, createdAt: group.createdAt, pilot: pilotOf(group), seats: seatsOf(group) }, page: n, pages: Math.max(pages, 1), members: (stored && stored.members) || [] };
}

// ---- free pilots ----
// What anyone shown a pilot may see of it (not who holds which place).
function pilotOf(group, at = Date.now()) {
  const pilot = group && group.pilot;
  if (!pilot) return null;
  const state = at < Date.parse(pilot.startsAt) ? "soon" : at < Date.parse(pilot.endsAt) ? "running" : "ended";
  return { seats: pilot.seats, used: (pilot.holders || []).length, courses: (pilot.courses || []).map(course => ({ slug: course.slug, name: course.name })), startsAt: pilot.startsAt, endsAt: pilot.endsAt, state };
}

// An admin makes a group a pilot (and becomes one of its leaders, to follow it). -> { ok, group, pilot } | { ok: false, why: "code" | "courses" | "already" | "too-many" | "too-big" }
async function makePilot(records, { userId, name: personName = "" }, code, { courses = [], seats = PILOT.seats, days = PILOT.days, startsAt = null } = {}, { now = () => new Date() } = {}) {
  const wanted = normalCode(code);
  if (!records?.upsertSingleton || !userId || !/^[A-Z0-9]{8}$/.test(wanted)) return { ok: false, why: "code" };
  const list = [];
  for (const course of Array.isArray(courses) ? courses : []) {
    const slug = String(course && course.slug || "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,100}$/.test(slug) || list.some(item => item.slug === slug)) continue;
    list.push({ slug, name: cleanText(course.name || slug, 120) });
  }
  if (!list.length || list.length > PILOT.maxCourses) return { ok: false, why: "courses" };
  const places = Math.min(Math.max(Math.round(Number(seats) || PILOT.seats), 1), PILOT.maxSeats);
  const length = Math.min(Math.max(Math.round(Number(days) || PILOT.days), 1), PILOT.maxDays);
  const at = now().getTime();
  const start = startsAt && Number.isFinite(Date.parse(startsAt)) ? Date.parse(startsAt) : at;
  return oneAtATime("pilots", () => oneAtATime(`group:${wanted}`, async () => {
    const group = await readGroup(records, wanted);
    if (!group) return { ok: false, why: "code" };
    if (group.pilot && at < Date.parse(group.pilot.endsAt)) return { ok: false, why: "already", group: { code: wanted, name: group.name }, pilot: pilotOf(group, at) };
    const index = (await readOne(records, RECORD.pilots.workspace(), RECORD.pilots.recordType)) || { pilots: [] };
    const running = (index.pilots || []).filter(item => at < Date.parse(item.endsAt) && item.code !== wanted);
    if (running.length >= PILOT.maxActive) return { ok: false, why: "too-many", running: running.length };
    // (people already in the group hold places)
    const holders = [];
    for (let n = 0; n < (Number(group.pages) || 0); n += 1) {
      const page = await readOne(records, RECORD.page.workspace(wanted, n), RECORD.page.recordType);
      for (const member of (page && page.members) || []) if (!holders.includes(member.userId)) holders.push(member.userId);
    }
    if (holders.length > places) return { ok: false, why: "too-big", members: holders.length };
    const pilot = { seats: places, courses: list, startsAt: new Date(start).toISOString(), endsAt: new Date(start + length * 86400000).toISOString(), createdBy: userId, holders, choices: {} };
    const leaders = (group.leaders || []).some(leader => leader.userId === userId) ? group.leaders : [...(group.leaders || []), { userId, name: cleanText(personName, 80) }];
    await write(records, group.leaders[0].userId, RECORD.group.workspace(wanted), RECORD.group.recordType, { ...group, leaders, pilot });
    await write(records, userId, RECORD.pilots.workspace(), RECORD.pilots.recordType, { pilots: [...(index.pilots || []).filter(item => item.code !== wanted && Date.parse(item.endsAt) > at - 365 * 86400000), { code: wanted, endsAt: pilot.endsAt }] });
    if (!(group.leaders || []).some(leader => leader.userId === userId)) await oneAtATime(`mine:${userId}`, async () => {
      const fresh = await mineOf(records, userId);
      if (!(fresh.groups || []).some(entry => entry.code === wanted && entry.role === "leader")) await write(records, userId, RECORD.mine.workspace(userId), RECORD.mine.recordType, { groups: [...(fresh.groups || []), { code: wanted, role: "leader" }] });
    });
    return { ok: true, group: { code: wanted, name: group.name }, pilot: pilotOf({ pilot }, at) };
  }));
}

// May this learner study this course through a pilot? -> { ok: true, group } | { ok: false, limited, ended }
//   limited: { why: "other-course" | "not-in-pilot" | "soon", group, course?, courses?, startsAt? }  (a running pilot they hold a place in, which does not cover this course)
//   ended:   { group, endsAt }  (a pilot of theirs that has ended)
async function pilotAccess(records, userId, slug, { now = () => new Date() } = {}) {
  const wanted = String(slug || "").toLowerCase();
  const mine = await mineOf(records, userId);
  let limited = null; let ended = null;
  for (const entry of mine.groups || []) {
    if (entry.role !== "member") continue;
    const group = await readGroup(records, entry.code);
    const pilot = group && group.pilot;
    if (!pilot || !(pilot.holders || []).includes(userId)) continue;
    const at = now().getTime(); const named = { code: group.code, name: group.name };
    if (at >= Date.parse(pilot.endsAt)) { ended = ended || { group: named, endsAt: pilot.endsAt }; continue; }
    if (at < Date.parse(pilot.startsAt)) { limited = limited || { why: "soon", group: named, startsAt: pilot.startsAt }; continue; }
    const nameOf = s => ((pilot.courses || []).find(course => course.slug === s) || {}).name || s;
    const chosen = (pilot.choices || {})[userId];
    if (chosen === wanted) return { ok: true, group: named };
    if (!chosen && (pilot.courses || []).some(course => course.slug === wanted)) {
      // (the first pilot course studied becomes theirs, one change at a time)
      const kept = await oneAtATime(`group:${group.code}`, async () => {
        const fresh = await readGroup(records, group.code);
        const freshPilot = fresh && fresh.pilot;
        if (!freshPilot) return null;
        const already = (freshPilot.choices || {})[userId];
        if (already) return already;
        await write(records, fresh.leaders[0].userId, RECORD.group.workspace(fresh.code), RECORD.group.recordType, { ...fresh, pilot: { ...freshPilot, choices: { ...(freshPilot.choices || {}), [userId]: wanted } } });
        return wanted;
      });
      if (kept === wanted) return { ok: true, group: named, first: true };
      limited = { why: "other-course", group: named, course: nameOf(kept) };
      continue;
    }
    limited = chosen ? { why: "other-course", group: named, course: nameOf(chosen) } : { why: "not-in-pilot", group: named, courses: (pilot.courses || []).map(course => course.name) };
  }
  return { ok: false, limited, ended };
}

// ---- paid course seats ----
const seatsUsed = paid => Object.values((paid && paid.grants) || {}).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
// What a leader or an admin is shown of a group's paid seats (not who holds which).
function seatsOf(group, at = Date.now()) {
  const paid = group && group.paid;
  if (!paid) return null;
  const state = at < Date.parse(paid.startsAt) ? "soon" : at < Date.parse(paid.endsAt) ? "running" : "ended";
  return { seats: paid.seats, used: seatsUsed(paid), perLearner: paid.perLearner, startsAt: paid.startsAt, endsAt: paid.endsAt, state };
}

// An admin adds paid seats to a group (and becomes one of its leaders, to follow it). While a block is running, adding more tops it up (a new number of days, or courses each,
// replaces the old one); once it has ended, a new block starts. -> { ok, group, seats, added, topUp } | { ok: false, why: "code" | "seats" }
async function addSeats(records, { userId, name: personName = "" }, code, { seats, days = null, perLearner = null, startsAt = null } = {}, { now = () => new Date() } = {}) {
  const wanted = normalCode(code);
  if (!records?.upsertSingleton || !userId || !/^[A-Z0-9]{8}$/.test(wanted)) return { ok: false, why: "code" };
  const added = Math.round(Number(seats));
  if (!(added >= 1)) return { ok: false, why: "seats" };
  const at = now().getTime();
  const dayCount = days == null ? null : Math.min(Math.max(Math.round(Number(days) || SEATS.days), 1), SEATS.maxDays);
  const each = perLearner == null ? null : Math.min(Math.max(Math.round(Number(perLearner) || SEATS.perLearner), 1), SEATS.maxPerLearner);
  return oneAtATime(`group:${wanted}`, async () => {
    const group = await readGroup(records, wanted);
    if (!group) return { ok: false, why: "code" };
    const running = group.paid && at < Date.parse(group.paid.endsAt);
    let paid;
    if (running) {
      const start = Date.parse(group.paid.startsAt);
      paid = { ...group.paid, seats: Math.min(group.paid.seats + added, SEATS.maxSeats), perLearner: each || group.paid.perLearner,
        endsAt: dayCount ? new Date(start + dayCount * 86400000).toISOString() : group.paid.endsAt, toppedUpAt: new Date(at).toISOString() };
    } else {
      const start = startsAt && Number.isFinite(Date.parse(startsAt)) ? Date.parse(startsAt) : at;
      paid = { seats: Math.min(added, SEATS.maxSeats), perLearner: each || SEATS.perLearner, startsAt: new Date(start).toISOString(),
        endsAt: new Date(start + (dayCount || SEATS.days) * 86400000).toISOString(), createdBy: userId, grants: {} };
    }
    const leaders = (group.leaders || []).some(leader => leader.userId === userId) ? group.leaders : [...(group.leaders || []), { userId, name: cleanText(personName, 80) }];
    await write(records, group.leaders[0].userId, RECORD.group.workspace(wanted), RECORD.group.recordType, { ...group, leaders, paid });
    if (!(group.leaders || []).some(leader => leader.userId === userId)) await oneAtATime(`mine:${userId}`, async () => {
      const fresh = await mineOf(records, userId);
      if (!(fresh.groups || []).some(entry => entry.code === wanted && entry.role === "leader")) await write(records, userId, RECORD.mine.workspace(userId), RECORD.mine.recordType, { groups: [...(fresh.groups || []), { code: wanted, role: "leader" }] });
    });
    return { ok: true, group: { code: wanted, name: group.name }, seats: seatsOf({ paid }, at), added, topUp: Boolean(running) };
  });
}

// May this learner study this course on a paid seat of one of their groups? -> { ok: true, group, first? } | { ok: false, limited, ended }
//   limited: { why: "used-up" | "per-learner" | "soon", group, courses?, startsAt? }   ended: { group, endsAt }
async function seatAccess(records, userId, slug, { now = () => new Date(), name = "" } = {}) {
  const wanted = String(slug || "").toLowerCase();
  if (!wanted) return { ok: false, limited: null, ended: null };
  const mine = await mineOf(records, userId);
  let limited = null; let ended = null;
  for (const entry of mine.groups || []) {
    if (entry.role !== "member") continue;
    const group = await readGroup(records, entry.code);
    const paid = group && group.paid;
    if (!paid) continue;
    const at = now().getTime(); const named = { code: group.code, name: group.name };
    if (at >= Date.parse(paid.endsAt)) { ended = ended || { group: named, endsAt: paid.endsAt }; continue; }
    if (at < Date.parse(paid.startsAt)) { limited = limited || { why: "soon", group: named, startsAt: paid.startsAt }; continue; }
    if (((paid.grants || {})[userId] || []).includes(wanted)) return { ok: true, group: named };
    // (a new course takes a seat, one change at a time)
    const got = await oneAtATime(`group:${group.code}`, async () => {
      const fresh = await readGroup(records, group.code);
      const block = fresh && fresh.paid;
      if (!block || now().getTime() >= Date.parse(block.endsAt)) return { why: "ended" };
      const mineNow = (block.grants || {})[userId] || [];
      if (mineNow.includes(wanted)) return { ok: true };
      if (mineNow.length >= block.perLearner) return { why: "per-learner", courses: mineNow.map(s => (block.names || {})[s] || s) };
      if (seatsUsed(block) >= block.seats) return { why: "used-up" };
      await write(records, fresh.leaders[0].userId, RECORD.group.workspace(fresh.code), RECORD.group.recordType, { ...fresh, paid: { ...block, grants: { ...(block.grants || {}), [userId]: [...mineNow, wanted] },
        names: { ...(block.names || {}), ...(name ? { [wanted]: cleanText(name, 120) } : {}) } } });
      return { ok: true, first: true };
    });
    if (got.ok) return { ok: true, group: named, ...(got.first ? { first: true } : {}) };
    if (got.why === "ended") { ended = ended || { group: named, endsAt: paid.endsAt }; continue; }
    limited = limited || { why: got.why, group: named, ...(got.courses ? { courses: got.courses } : {}) };
  }
  return { ok: false, limited, ended };
}

module.exports = Object.freeze({ GROUP_TENANT, PAGE_SIZE, PILOT, SEATS, RECORD, makePilot, pilotAccess, pilotOf, addSeats, seatAccess, seatsOf, createGroup, joinGroup, leaveGroup, groupsOf, readGroup, groupPage, normalCode, newCode });
