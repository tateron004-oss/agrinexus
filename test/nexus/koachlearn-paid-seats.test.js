"use strict";
// Paid course seats (owner, 6 Dec 2026: sponsors and yearly contracts, "yes build it"): an organization or a sponsor pays for a block of course seats, Koach Learn's team adds
// them to the group, and each member's first course takes a seat (up to N courses each). Every person, course, group and code here is MADE UP.
const test = require("node:test");
const assert = require("node:assert/strict");
const groups = require("../../nexus/knowledge/koachlearn-groups.js");
const voice = require("../../nexus/knowledge/koachlearn-dashboard-voice.js");
const kl = require("../../nexus/knowledge/koachlearn-courses.js");
const { createCourseBilling } = require("../../nexus/billing/course-billing.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");
const { fakeMemory } = require("./farmwork-fake.js");

function fakeRecords() {
  const rows = new Map();
  return {
    rows,
    list: async q => [...rows.values()].filter(row => row.tenantId === q.tenantId && (!q.workspaceId || row.workspaceId === q.workspaceId) && (!q.recordType || row.recordType === q.recordType) && (!q.ownerId || row.ownerId === q.ownerId)).map(row => ({ data: JSON.parse(JSON.stringify(row.data)) })),
    upsertSingleton: async row => { rows.set(`${row.tenantId}|${row.workspaceId}|${row.recordType}`, { ...row, data: JSON.parse(JSON.stringify(row.data)) }); return row; }
  };
}
const DAY = 86400000;
const START = Date.parse("2027-01-04T09:00:00.000Z");
const clock = days => () => new Date(START + days * DAY);
const person = n => ({ userId: `s${n}`, tenantId: "t1", name: `Learner ${n}`, email: `learner${n}@example.test` });
async function newGroup(records, name = "Sponsored Class", lead = "lead1") {
  const made = await groups.createGroup(records, { userId: lead, name: "Grace Leader" }, { name });
  assert.ok(made.ok);
  return made.group.code;
}

test("adding seats: a year by default, topping up adds to the block, an ended block starts again, and the admin follows the group", async () => {
  const records = fakeRecords();
  const code = await newGroup(records);
  assert.equal((await groups.addSeats(records, { userId: "admin1" }, code, { seats: 0 })).why, "seats");
  assert.equal((await groups.addSeats(records, { userId: "admin1" }, "ZZZZZZZZ", { seats: 10 })).why, "code");

  const made = await groups.addSeats(records, { userId: "admin1", name: "Team" }, code, { seats: 600 }, { now: clock(0) });
  assert.deepEqual([made.ok, made.topUp, made.seats.seats, made.seats.used, made.seats.perLearner, made.seats.state, made.seats.endsAt], [true, false, 600, 0, 1, "running", "2028-01-04T09:00:00.000Z"]);
  assert.ok((await groups.groupsOf(records, "admin1")).some(g => g.code === code && g.role === "leader" && g.seats && g.seats.seats === 600));

  const more = await groups.addSeats(records, { userId: "admin1" }, code, { seats: 100, perLearner: 3 }, { now: clock(30) });
  assert.deepEqual([more.topUp, more.added, more.seats.seats, more.seats.perLearner, more.seats.endsAt], [true, 100, 700, 3, "2028-01-04T09:00:00.000Z"], "a top-up keeps the dates");

  const short = await groups.addSeats(records, { userId: "admin1" }, await newGroup(records, "Short"), { seats: 5, days: 5000, perLearner: 500 }, { now: clock(0) });
  assert.deepEqual([Date.parse(short.seats.endsAt) - START, short.seats.perLearner], [731 * DAY, 50], "at most two years and 50 courses each");

  const again = await groups.addSeats(records, { userId: "admin1" }, code, { seats: 20 }, { now: clock(400) });
  assert.deepEqual([again.topUp, again.seats.seats, again.seats.used], [false, 20, 0], "after the block ends, a new one starts");
});

test("using seats: each member's first course takes a seat, the same course again takes none, the per-learner limit and the block's size are kept, and nothing opens once it has ended", async () => {
  const records = fakeRecords();
  const code = await newGroup(records);
  await groups.addSeats(records, { userId: "admin1" }, code, { seats: 3, days: 30 }, { now: clock(0) });
  for (let n = 1; n <= 4; n += 1) await groups.joinGroup(records, person(n), code, { now: clock(0) });
  const at = { now: clock(1) };

  assert.deepEqual(await groups.seatAccess(records, "s1", "biz-book-keeping", { ...at, name: "Bookkeeping" }), { ok: true, group: { code, name: "Sponsored Class" }, first: true });
  assert.deepEqual(await groups.seatAccess(records, "s1", "biz-book-keeping", at), { ok: true, group: { code, name: "Sponsored Class" } }, "the same course again is free of a new seat");
  const second = await groups.seatAccess(records, "s1", "agri-farm-records", at);
  assert.deepEqual([second.ok, second.limited.why, second.limited.courses], [false, "per-learner", ["Bookkeeping"]]);
  assert.equal((await groups.seatAccess(records, "s2", "agri-farm-records", at)).ok, true);
  assert.equal((await groups.seatAccess(records, "s3", "job-interview-skills", at)).ok, true);
  const fourth = await groups.seatAccess(records, "s4", "job-interview-skills", at);
  assert.deepEqual([fourth.ok, fourth.limited.why], [false, "used-up"]);
  assert.equal((await groups.readGroup(records, code)).paid.seats, 3);
  assert.equal(groups.seatsOf(await groups.readGroup(records, code), START + DAY).used, 3);

  const outsider = await groups.seatAccess(records, "s9", "biz-book-keeping", at);
  assert.deepEqual(outsider, { ok: false, limited: null, ended: null }, "only members of the group");
  const late = await groups.seatAccess(records, "s1", "biz-book-keeping", { now: clock(31) });
  assert.deepEqual([late.ok, late.ended.group.code], [false, code], "after the block ends, its courses need a purchase");
});

test("seats taken at the same moment: never more than the block", async () => {
  const records = fakeRecords();
  const code = await newGroup(records);
  await groups.addSeats(records, { userId: "admin1" }, code, { seats: 5 });
  for (let n = 1; n <= 12; n += 1) await groups.joinGroup(records, person(n), code);
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) => groups.seatAccess(records, `s${i + 1}`, "biz-book-keeping")));
  assert.equal(results.filter(r => r.ok).length, 5);
  assert.equal(groups.seatsOf(await groups.readGroup(records, code)).used, 5);
});

test("the admin's words: \"add 600 seats to group\" with days, years and courses each; a pilot request is still a pilot", () => {
  assert.deepEqual(voice.dashboardRequest("Add 600 seats to group AB12CD34"), { kind: "seats", code: "AB12CD34", seats: 600, days: null, perLearner: null });
  assert.deepEqual(voice.dashboardRequest("add 1,200 paid seats to group ab12cd34 for 2 years, 3 courses each"), { kind: "seats", code: "AB12CD34", seats: 1200, days: 730, perLearner: 3 });
  assert.deepEqual(voice.dashboardRequest("Give group AB12CD34 50 more seats for 90 days"), { kind: "seats", code: "AB12CD34", seats: 50, days: 90, perLearner: null });
  assert.deepEqual(voice.dashboardRequest("Top up group AB12CD34 with 40 seats for 6 months, two courses per learner"), { kind: "seats", code: "AB12CD34", seats: 40, days: 180, perLearner: 2 });
  assert.equal(voice.dashboardRequest("Make group AB12CD34 a pilot with numbers 1, 2 for 25 seats").kind, "pilot");
  for (const lang of ["en", "es", "fr", "pt", "ar", "sw", "ha", "yo", "ig", "am"]) for (const key of ["seatsUsedUp", "seatsLimit", "seatsEnded", "seatsReport"]) {
    const text = voice.dashboardText(lang, key, { name: "Sponsored Class", courses: "Bookkeeping", date: "4 January 2028", used: 3, seats: 60 });
    assert.ok(!/\{\w+\}/.test(text) && text.includes("Sponsored Class"), `${lang} ${key}`);
    if (lang !== "en") assert.notEqual(text, voice.dashboardText("en", key, { name: "Sponsored Class", courses: "Bookkeeping", date: "4 January 2028", used: 3, seats: 60 }), `${lang} ${key} is translated`);
  }
});

// ---- through Kyro ----
const COURSES = { en: [
  { i: 101, n: "Farm Records", c: 46, s: "Keeping records", d: "For farmers", g: "agri-farm-records" },
  { i: 102, n: "Bookkeeping", c: 46, s: "Books", d: "For shops", g: "biz-book-keeping" },
  { i: 103, n: "Job Interviews", c: 46, s: "Interviews", d: "For job seekers", g: "job-interview-skills" }] };
const packFor = (lang, slug) => { const course = COURSES.en.find(item => item.g === slug); return course && { slug, lang, name: course.n, chapters: [{ name: "Ch", lessons: [1, 2, 3].map(n => ({ title: `Lesson ${n}`, text: `Lesson ${n}: text`, check: [] })) }] }; };

function setup({ paid = true } = {}) {
  const records = fakeRecords();
  const koachLearn = kl.createKoachLearnCatalog({ fetchImpl: async url => {
    const file = String(url).split("/data/")[1].replace(/\.json$/, "");
    if (file === "meta") return { ok: true, status: 200, json: async () => ({ counts: {}, categories: [{ id: 46, name: "Skills" }] }) };
    return { ok: true, status: 200, json: async () => COURSES[file] || [] };
  } });
  const real = createCourseBilling({ env: { KOACHLEARN_COURSES_PAID: paid ? "1" : "0", STRIPE_SECRET_KEY: "sk_test_x" }, records });
  const courseBilling = paid ? { ...real, access: async () => ({ ok: false, why: "none", voiceLeft: 0 }) } : real;
  const model = { plan: async () => { throw new Error("the planning model must not be asked"); }, respond: async () => "A taught step." };
  const planner = new OpenEndedPlanner({ model, tools: { list: async () => [] }, applications: { list: () => [] }, memory: Object.assign(fakeMemory(), { search: async () => [] }),
    koachLearn, studyPacks: { load: async (lang, slug) => packFor(lang, slug) }, automationRecords: records, courseBilling, tutorSessions: require("../../nexus/tutor/tutor.js").createTutorSessions() });
  const ask = (text, { user = "u1", roles = [], name = "" } = {}) => planner.plan({ command: { text, tenantId: "t1", actorId: user, locale: "en" },
    context: { timeZone: "UTC", country: "United States", roles, name, email: `${user}@example.test`, permissions: ["tasks:create"] } });
  return { ask, records };
}

test("through Kyro: only an admin adds seats; a member studies on a seat with no purchase; a second course and a full block say why before the prices; the leader hears the seats", async () => {
  const { ask, records } = setup();
  const made = await ask("Create a learning group called Sponsored Class", { user: "lead1", name: "Grace Leader" });
  const code = /join code is ([A-Z0-9]{8})/.exec(made.response)[1];

  await ask(`Add 2 seats to group ${code}`, { user: "lead1" }).catch(() => null);
  assert.equal((await groups.readGroup(records, code)).paid, undefined, "a leader who is not an admin cannot");

  const admin = { user: "admin1", roles: ["Admin"], name: "Koach Team" };
  assert.match((await ask(`Add seats to group ${code}`, admin)).response, /^How many seats\?/);
  assert.match((await ask("Add 2 seats to group ZZZZ9999", admin)).response, /^No group has that code\./);
  const added = await ask(`Add 2 seats to group ${code}`, admin);
  assert.match(added.response, new RegExp(`^Sponsored Class \\(${code}\\) now has 2 paid course seats, 0 used, up to 1 course\\(s\\) for each learner, until .+\\.`));
  const topped = await ask(`Add 1 more seat to group ${code}`, admin);
  assert.match(topped.response, new RegExp(`^Added 1 seats to Sponsored Class \\(${code}\\): 3 in all, 0 used`));

  for (const n of [1, 2, 3, 4]) await groups.joinGroup(records, person(n), code);
  const first = await ask("Study course biz-book-keeping en", { user: "s1" });
  assert.equal(first.response, "A taught step.", "the seat opens the course with no purchase");
  await ask("stop", { user: "s1" });
  const second = await ask("Study course agri-farm-records en", { user: "s1" });
  assert.equal(second.knowledge, "koachlearn-billing:need");
  assert.match(second.response, /^Your place with Sponsored Class is already used for: Bookkeeping\. Ask your group leader about more\. To study Farm Records with Kyro, buy a course pack\./);

  for (const n of [2, 3]) { assert.equal((await ask("Study course agri-farm-records en", { user: `s${n}` })).response, "A taught step."); await ask("stop", { user: `s${n}` }); }
  const full = await ask("Study course agri-farm-records en", { user: "s4" });
  assert.match(full.response, /^The course places Sponsored Class paid for are all used\. Ask your group leader about more\./);

  const report = await ask("How is my group doing?", { user: "lead1" });
  assert.match(report.response, /Sponsored Class has paid course places: 3 of 3 used, until /);
});

test("courses not yet paid: seats are never used up while every course is open anyway", async () => {
  const { ask, records } = setup({ paid: false });
  const code = await newGroup(records);
  await groups.addSeats(records, { userId: "admin1" }, code, { seats: 1 });
  await groups.joinGroup(records, person(1), code);
  assert.equal((await ask("Study course biz-book-keeping en", { user: "s1" })).response, "A taught step.");
  assert.equal(groups.seatsOf(await groups.readGroup(records, code)).used, 0);
});
