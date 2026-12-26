"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const groups = require("../../nexus/knowledge/koachlearn-groups.js");
const { handleSite, BASE } = require("../../nexus/knowledge/koachlearn-site.js");
const { handleDashboard } = require("../../nexus/knowledge/koachlearn-dashboard.js");

// The team code on Koach Learn's own screens (owner, 25 December 2026): a pilot learner types the code, is told what the leaders will see, and goes to their lesson.

function memory() {
  const rows = new Map();
  return {
    rows,
    list: async ({ workspaceId, ownerId, recordType }) => { const key = `${workspaceId || ownerId}|${recordType}`; return rows.has(key) ? [{ data: rows.get(key) }] : []; },
    upsertSingleton: async ({ workspaceId, ownerId, recordType, data }) => { rows.set(`${workspaceId || ownerId}|${recordType}`, structuredClone(data)); }
  };
}
const billing = { enforced: true, confirmPending: async () => null, summary: async () => ({ coursesLeft: 0, allCoursesUntil: "", chosen: [] }) };
const learner = (userId, name = "Test Learner") => ({ tenantId: "tenant-a", userId, name, roles: [], permissions: [] });
const names = { es: { "community-health-worker": "Trabajo comunitario de salud" } };
const courseName = async (lang, slug) => names[lang]?.[slug] || "";

async function pilot(records, { courses = ["community-health-worker", "internet-basics"], seats = 25 } = {}) {
  const made = await groups.createGroup(records, { userId: "leader-1", name: "Test Leader" }, { name: "Test Team" });
  await groups.makePilot(records, { userId: "admin-1", name: "Admin" }, made.group.code, { courses: courses.map(slug => ({ slug, name: slug })), seats });
  return made.group.code;
}
const ask = (records, context, route, { body = {}, query = {} } = {}) => handleSite({ method: route === "me" ? "GET" : "POST", pathname: `${BASE}${route}`, body, query, context, email: context ? `${context.userId}@example.test` : "", billing, records, courseName });

test("nobody joins a team without signing in, and a wrong code says so; guessing codes is slowed down", async () => {
  const records = memory();
  assert.equal((await ask(records, null, "team", { body: { code: "ABCD2345" } })).status, 401);
  assert.equal((await ask(records, { ...learner("visitor"), permissions: ["guest:restricted"] }, "team", { body: { code: "ABCD2345" } })).status, 401);
  for (let i = 0; i < 8; i += 1) assert.equal((await ask(records, learner("guesser"), "team", { body: { code: "ABCD2345" } })).status, 404);
  assert.equal((await ask(records, learner("guesser"), "team", { body: { code: "ABCD2345" } })).status, 429);
  assert.equal((await ask(records, learner("someone-else"), "team", { body: { code: "ABCD2345" } })).status, 404);
});

test("the team's name is shown first; nothing is shared until the learner agrees; then the leader sees them", async () => {
  const records = memory();
  const code = await pilot(records);
  const me = learner("amina", "Amina Example");
  const typed = ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4).toLowerCase()} `;
  const found = await ask(records, me, "team", { body: { code: typed } });
  assert.deepEqual(found, { status: 200, json: { name: "Test Team", already: false } });
  assert.equal((await groups.groupsOf(records, "amina")).length, 0, "looking at a team does not join it");

  const joined = await ask(records, me, "team", { body: { code, agree: true, lang: "es" } });
  assert.equal(joined.status, 200);
  assert.deepEqual(joined.json.team.courses, [{ slug: "community-health-worker", name: "Trabajo comunitario de salud" }, { slug: "internet-basics", name: "internet-basics" }]);
  assert.equal(joined.json.team.chosen, false);
  assert.equal((await ask(records, me, "team", { body: { code } })).json.already, true);

  const seen = await handleDashboard({ records, method: "GET", pathname: `/api/nexus/runtime/koachlearn/groups/${code}`, context: learner("leader-1") });
  assert.deepEqual(seen.json.members.map(member => [member.name, member.email]), [["Amina Example", "amina@example.test"]]);
});

test("the first course studied is the learner's one course, and their team screen then shows only that one", async () => {
  const records = memory();
  const code = await pilot(records);
  const me = learner("amina");
  await ask(records, me, "team", { body: { code, agree: true } });
  assert.equal((await groups.pilotAccess(records, "amina", "internet-basics")).ok, true);
  const now = await ask(records, me, "me", { query: { course: "community-health-worker", lang: "en" } });
  assert.equal(now.json.team.chosen, true);
  assert.deepEqual(now.json.team.courses.map(course => course.slug), ["internet-basics"]);
  assert.equal(now.json.own, false);
});

test("a full team is refused; a learner can leave; someone with no team sees no team", async () => {
  const records = memory();
  const code = await pilot(records, { seats: 1 });
  await ask(records, learner("first"), "team", { body: { code, agree: true } });
  const second = await ask(records, learner("second"), "team", { body: { code, agree: true } });
  assert.equal(second.status, 409);
  assert.equal(second.json.code, "full");
  assert.equal("team" in (await ask(records, learner("second"), "me")).json, false);

  assert.deepEqual(await ask(records, learner("first"), "leave", { body: { code } }), { status: 200, json: { left: true } });
  assert.equal("team" in (await ask(records, learner("first"), "me")).json, false);
  assert.equal((await ask(records, learner("first"), "leave", { body: { code } })).status, 404);
});
