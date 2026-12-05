"use strict";
// Free pilots for organizations (owner, 4 Dec 2026: "how do we set up a free pilot? ... how many students, courses ... so we dont get 50 people choosing mulitple courses"):
// up to 25 learners, 1 to 3 courses with one course per learner (the first studied), 30 days, at most 3 pilots at once, made by Koach Learn's own team only.
// Every person, course, group and code here is MADE UP.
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
const START = Date.parse("2026-12-07T09:00:00.000Z");
const clock = days => () => new Date(START + days * DAY);
const COURSES3 = [{ slug: "agri-farm-records", name: "Farm Records" }, { slug: "biz-book-keeping", name: "Bookkeeping" }, { slug: "job-interview-skills", name: "Job Interviews" }];
const person = n => ({ userId: `s${n}`, tenantId: "t1", name: `Learner ${n}`, email: `learner${n}@example.test` });

async function newGroup(records, name = "Job Readiness Class", lead = "lead1") {
  const made = await groups.createGroup(records, { userId: lead, name: "Grace Leader" }, { name });
  assert.ok(made.ok);
  return made.group.code;
}

test("making a pilot: 1 to 3 courses, places and days kept within limits, at most 3 running at once, and a group already bigger than its places is refused", async () => {
  const records = fakeRecords();
  const code = await newGroup(records);
  assert.equal((await groups.makePilot(records, { userId: "admin1" }, code, { courses: [] })).why, "courses");
  assert.equal((await groups.makePilot(records, { userId: "admin1" }, code, { courses: [...COURSES3, { slug: "extra-course", name: "Extra" }] })).why, "courses");
  assert.equal((await groups.makePilot(records, { userId: "admin1" }, "ZZZZZZZZ", { courses: COURSES3 })).why, "code");

  const made = await groups.makePilot(records, { userId: "admin1", name: "Team" }, code, { courses: COURSES3 }, { now: clock(0) });
  assert.equal(made.ok, true);
  assert.deepEqual([made.pilot.seats, made.pilot.used, made.pilot.state, made.pilot.endsAt], [25, 0, "running", "2027-01-06T09:00:00.000Z"], "25 places, 30 days");
  assert.equal((await groups.makePilot(records, { userId: "admin1" }, code, { courses: COURSES3 }, { now: clock(1) })).why, "already");
  assert.ok((await groups.groupsOf(records, "admin1")).some(g => g.code === code && g.role === "leader" && g.pilot), "the admin follows it as a leader");

  const big = await groups.makePilot(records, { userId: "admin1" }, await newGroup(records, "Big"), { courses: COURSES3, seats: 500, days: 400 }, { now: clock(0) });
  assert.deepEqual([big.pilot.seats, Date.parse(big.pilot.endsAt) - START], [100, 90 * DAY], "at most 100 places and 90 days");
  assert.equal((await groups.makePilot(records, { userId: "admin1" }, await newGroup(records, "Third"), { courses: COURSES3.slice(0, 1) }, { now: clock(0) })).ok, true);
  const fourth = await groups.makePilot(records, { userId: "admin1" }, await newGroup(records, "Fourth"), { courses: COURSES3.slice(0, 1) }, { now: clock(2) });
  assert.deepEqual([fourth.ok, fourth.why, fourth.running], [false, "too-many", 3]);
  const later = await groups.makePilot(records, { userId: "admin1" }, await newGroup(records, "Fifth"), { courses: COURSES3.slice(0, 1) }, { now: clock(31) });
  assert.equal(later.ok, true, "a pilot that has ended frees a place for a new one");

  const crowded = await newGroup(records, "Crowded");
  for (let n = 1; n <= 3; n += 1) await groups.joinGroup(records, person(n), crowded, { now: clock(0) });
  const tooBig = await groups.makePilot(records, { userId: "admin2" }, crowded, { courses: COURSES3, seats: 2 }, { now: clock(31) });
  assert.deepEqual([tooBig.why, tooBig.members], ["too-big", 3]);
  const fits = await groups.makePilot(records, { userId: "admin2" }, crowded, { courses: COURSES3, seats: 3 }, { now: clock(31) });
  assert.deepEqual([fits.ok, fits.pilot.used], [true, 3], "people already in it hold places");
});

test("joining a pilot: the 26th learner is refused, leaving does not free a place, and no one joins once it has ended", async () => {
  const records = fakeRecords();
  const code = await newGroup(records);
  await groups.makePilot(records, { userId: "admin1" }, code, { courses: COURSES3 }, { now: clock(0) });
  for (let n = 1; n <= 25; n += 1) assert.equal((await groups.joinGroup(records, person(n), code, { now: clock(1) })).ok, true, `learner ${n}`);
  const full = await groups.joinGroup(records, person(26), code, { now: clock(1) });
  assert.deepEqual([full.ok, full.why, full.pilot.used, full.pilot.seats], [false, "full", 25, 25]);
  assert.equal((await groups.leaveGroup(records, { userId: "s3" }, code)).ok, true);
  assert.equal((await groups.joinGroup(records, person(26), code, { now: clock(2) })).why, "full", "a place, once taken, stays taken");
  assert.equal((await groups.joinGroup(records, person(3), code, { now: clock(2) })).ok, true, "but the one who left may come back");
  const late = await groups.joinGroup(records, person(27), code, { now: clock(30) });
  assert.deepEqual([late.ok, late.why, late.pilot.state], [false, "ended", "ended"]);
});

test("one course per learner: the first pilot course studied becomes theirs; another is refused; a course outside the pilot, before it starts and after it ends", async () => {
  const records = fakeRecords();
  const code = await newGroup(records);
  await groups.makePilot(records, { userId: "admin1" }, code, { courses: COURSES3, startsAt: new Date(START + DAY).toISOString() }, { now: clock(0) });
  await groups.joinGroup(records, person(1), code, { now: clock(0) });
  const early = await groups.pilotAccess(records, "s1", "agri-farm-records", { now: clock(0) });
  assert.deepEqual([early.ok, early.limited.why], [false, "soon"]);

  const first = await groups.pilotAccess(records, "s1", "biz-book-keeping", { now: clock(2) });
  assert.deepEqual([first.ok, first.first, first.group.code], [true, true, code]);
  assert.deepEqual(await groups.pilotAccess(records, "s1", "biz-book-keeping", { now: clock(3) }), { ok: true, group: { code, name: "Job Readiness Class" } });
  const other = await groups.pilotAccess(records, "s1", "agri-farm-records", { now: clock(3) });
  assert.deepEqual(other.limited, { why: "other-course", group: { code, name: "Job Readiness Class" }, course: "Bookkeeping" });
  await groups.joinGroup(records, person(2), code, { now: clock(3) });
  const outside = await groups.pilotAccess(records, "s2", "space-travel", { now: clock(3) });
  assert.deepEqual([outside.limited.why, outside.limited.courses], ["not-in-pilot", ["Farm Records", "Bookkeeping", "Job Interviews"]]);
  const over = await groups.pilotAccess(records, "s1", "biz-book-keeping", { now: clock(40) });
  assert.deepEqual([over.ok, over.limited, over.ended.group.code], [false, null, code]);
  assert.deepEqual(await groups.pilotAccess(records, "nobody", "biz-book-keeping", { now: clock(3) }), { ok: false, limited: null, ended: null }, "not in any pilot: nothing to say");

  // two learners asking at once: each keeps their own first course
  await groups.joinGroup(records, person(4), code, { now: clock(3) });
  await groups.joinGroup(records, person(5), code, { now: clock(3) });
  const both = await Promise.all([groups.pilotAccess(records, "s4", "job-interview-skills", { now: clock(3) }), groups.pilotAccess(records, "s5", "agri-farm-records", { now: clock(3) })]);
  assert.deepEqual(both.map(r => r.ok), [true, true]);
  const stored = await groups.readGroup(records, code);
  assert.deepEqual([stored.pilot.choices.s1, stored.pilot.choices.s4, stored.pilot.choices.s5], ["biz-book-keeping", "job-interview-skills", "agri-farm-records"]);
});

test("the pilot sentences are in all 10 languages, and the admin's request is read with its courses, places and days", () => {
  for (const [lang, table] of Object.entries(voice.PILOT_TEXT)) {
    for (const key of ["pilotConsent", "pilotFull", "pilotEnded", "pilotSoon", "pilotJoined", "pilotOther", "pilotNotIn", "pilotReport"]) assert.ok(table[key], `${lang} ${key}`);
  }
  assert.deepEqual(Object.keys(voice.PILOT_TEXT).sort(), ["am", "ar", "en", "es", "fr", "ha", "ig", "pt", "sw", "yo"]);
  assert.deepEqual(voice.dashboardRequest("Make group JR7K2M4Q a pilot with numbers 1, 2 and 3"), { kind: "pilot", code: "JR7K2M4Q", picks: [1, 2, 3], seats: null, days: null });
  assert.deepEqual(voice.dashboardRequest("Turn group JR7K2M4Q into a pilot with number 2 for 15 learners for 20 days"), { kind: "pilot", code: "JR7K2M4Q", picks: [2], seats: 15, days: 20 });
  assert.equal(voice.dashboardRequest("I want to pilot a plane"), null);
});

// ---- through Kyro ----
const COURSES = { en: [
  { i: 101, n: "Farm Records", c: 46, s: "Keeping records", d: "For farmers", g: "agri-farm-records" },
  { i: 102, n: "Bookkeeping", c: 46, s: "Books", d: "For shops", g: "biz-book-keeping" },
  { i: 103, n: "Job Interviews", c: 46, s: "Interviews", d: "For job seekers", g: "job-interview-skills" },
  { i: 104, n: "Poultry Basics", c: 46, s: "Chickens", d: "For farmers", g: "agri-poultry-basics" }] };
const packFor = (lang, slug) => { const course = COURSES.en.find(item => item.g === slug); return course && { slug, lang, name: course.n, chapters: [{ name: "Ch", lessons: [1, 2, 3].map(n => ({ title: `Lesson ${n}`, text: `Lesson ${n}: text`, check: [] })) }] }; };

function setup({ paid = false } = {}) {
  const records = fakeRecords();
  const koachLearn = kl.createKoachLearnCatalog({ fetchImpl: async url => {
    const file = String(url).split("/data/")[1].replace(/\.json$/, "");
    if (file === "meta") return { ok: true, status: 200, json: async () => ({ counts: {}, categories: [{ id: 46, name: "Skills" }] }) };
    return { ok: true, status: 200, json: async () => COURSES[file] || [] };
  } });
  // (courses paid: no one here has bought anything, so the purchase check always says no)
  const real = createCourseBilling({ env: { KOACHLEARN_COURSES_PAID: "1", STRIPE_SECRET_KEY: "sk_test_x" }, records });
  const courseBilling = paid ? { ...real, access: async () => ({ ok: false, why: "none", voiceLeft: 0 }) } : null;
  const model = { plan: async () => { throw new Error("the planning model must not be asked"); }, respond: async () => "A taught step." };
  const planner = new OpenEndedPlanner({ model, tools: { list: async () => [] }, applications: { list: () => [] }, memory: Object.assign(fakeMemory(), { search: async () => [] }),
    koachLearn, studyPacks: { load: async (lang, slug) => packFor(lang, slug) }, automationRecords: records, courseBilling, tutorSessions: require("../../nexus/tutor/tutor.js").createTutorSessions() });
  const ask = (text, { user = "u1", roles = [], name = "" } = {}) => planner.plan({ command: { text, tenantId: "t1", actorId: user, locale: "en" },
    context: { timeZone: "UTC", country: "United States", roles, name, email: `${user}@example.test`, permissions: ["tasks:create"] } });
  return { ask, records };
}

test("through Kyro: only an admin makes a pilot, from the courses just shown; joining says the dates, places and courses; a pilot learner keeps to one course", async () => {
  const { ask, records } = setup();
  const made = await ask("Create a learning group called Job Readiness Class", { user: "lead1", name: "Grace Leader" });
  const code = /join code is ([A-Z0-9]{8})/.exec(made.response)[1];

  const notAdmin = await ask(`Make group ${code} a pilot with numbers 1 and 2`, { user: "lead1" }).catch(() => null); // (not a pilot request for Kyro: it goes on to the general planner)
  assert.equal((await groups.readGroup(records, code)).pilot, undefined, "a leader who is not an admin cannot");
  assert.doesNotMatch(String(notAdmin && notAdmin.response), /free pilot/);

  const admin = { user: "admin1", roles: ["Admin"], name: "Koach Team" };
  const noList = await ask(`Make group ${code} a pilot with numbers 1 and 2`, admin);
  assert.match(noList.response, /^Which courses\? First say "find me courses on"/);
  await ask("Find me courses on records, bookkeeping and interviews", admin);
  const shown = (await ask("Find me a course on bookkeeping", admin));
  assert.equal(shown.knowledge, "koachlearn-courses:found");
  const pilot = await ask(`Make group ${code} a pilot with number 1 for 10 learners`, admin);
  assert.match(pilot.response, new RegExp(`^Job Readiness Class \\(${code}\\) is now a free pilot: up to 10 learners, until .+, with these courses: Bookkeeping\\.`));

  const consent = await ask(`Join group ${code}`, { user: "s1" });
  assert.match(consent.response, /It is a free pilot until .+, with 10 places left\. Its courses: Bookkeeping\./);
  const joined = await ask(`I agree, join group ${code}`, { user: "s1" });
  assert.match(joined.response, /^You joined Job Readiness Class\..* Your free pilot runs until .+\. Choose one of its courses: Bookkeeping\./);

  const mine = await ask("Study course biz-book-keeping en", { user: "s1" });
  assert.equal(mine.response, "A taught step.");
  assert.equal(mine.tutor.course.name, "Bookkeeping");
  await ask("stop", { user: "s1" });
  const other = await ask("Study course agri-poultry-basics en", { user: "s1" });
  assert.equal(other.knowledge, "koachlearn-pilot:limited");
  assert.match(other.response, /^Your free pilot with Job Readiness Class covers one course for you: Bookkeeping\./);

  const report = await ask("How is my group doing?", { user: "lead1" });
  assert.match(report.response, /Job Readiness Class is a free pilot: 1 of 10 places taken, until /);
});

test("through Kyro with paid courses: the pilot course opens free, another course asks for a purchase after saying which course is theirs, and an admin is never asked to pay", async () => {
  const { ask, records } = setup({ paid: true });
  const code = await newGroup(records, "Evening Class");
  await groups.makePilot(records, { userId: "admin1" }, code, { courses: COURSES3.slice(0, 2) });
  await groups.joinGroup(records, person(1), code);

  const free = await ask("Study course agri-farm-records en", { user: "s1" });
  assert.equal(free.response, "A taught step.", "the pilot course is free");
  await ask("stop", { user: "s1" });
  const paid = await ask("Study course agri-poultry-basics en", { user: "s1" });
  assert.equal(paid.knowledge, "koachlearn-billing:need");
  assert.match(paid.response, /^Your free pilot with Evening Class covers one course for you: Farm Records\..* To study Poultry Basics with Kyro, buy a course pack\./);
  const stranger = await ask("Study course agri-poultry-basics en", { user: "u9" });
  assert.match(stranger.response, /^To study Poultry Basics with Kyro, buy a course pack\./, "no pilot line for someone not in one");
  const team = await ask("Study course agri-poultry-basics en", { user: "admin1", roles: ["Admin"] });
  assert.equal(team.response, "A taught step.");
});
