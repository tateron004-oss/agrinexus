"use strict";
// The learning dashboard (owner, 4 Dec 2026: "a completion dashboard where we could track progress and see when students logged on and how long they were on the site learning ... for orgs
// ... or even their own"): study time from Kyro's lesson and test turns, the learner's own view, learning groups with a join code (joining only after agreeing to what the group sees), the
// group view for its leaders only, the requests the page makes, and the same by voice in ten languages. Every person, course, group and code here is MADE UP.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const activity = require("../../nexus/knowledge/koachlearn-activity.js");
const groups = require("../../nexus/knowledge/koachlearn-groups.js");
const { handleDashboard, toCsv } = require("../../nexus/knowledge/koachlearn-dashboard.js");
const voice = require("../../nexus/knowledge/koachlearn-dashboard-voice.js");
const kl = require("../../nexus/knowledge/koachlearn-courses.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");
const { fakeMemory } = require("./farmwork-fake.js");
const ROOT = path.join(__dirname, "..", "..");

// A record store like the real one: one row per (tenant, workspace, type) for upsertSingleton; each write takes a moment, so writes can overlap.
function fakeRecords({ delay = 0 } = {}) {
  const rows = new Map();
  const wait = () => new Promise(resolve => setTimeout(resolve, delay));
  return {
    rows,
    list: async q => { await wait(); return [...rows.values()].filter(row => row.tenantId === q.tenantId && (!q.workspaceId || row.workspaceId === q.workspaceId) && (!q.recordType || row.recordType === q.recordType) && (!q.ownerId || row.ownerId === q.ownerId)).map(row => ({ data: JSON.parse(JSON.stringify(row.data)) })); },
    upsertSingleton: async row => { await wait(); rows.set(`${row.tenantId}|${row.workspaceId}|${row.recordType}`, { ...row, data: JSON.parse(JSON.stringify(row.data)) }); return row; }
  };
}
const at = (minutes, base = "2026-12-01T09:00:00.000Z") => new Date(Date.parse(base) + minutes * 60000).toISOString();

test("study time: turns less than 15 minutes apart are one sitting (first turn to last, plus 2 minutes to read); a longer gap starts a new sitting; minutes go to the day the sitting started", () => {
  let data = null;
  for (const minute of [0, 4, 10, 22]) data = activity.addTurn(data, { at: at(minute), course: "Farm Records" });
  assert.equal(data.sessions.length, 1);
  assert.equal(data.totalMinutes, 24);
  data = activity.addTurn(data, { at: at(60), course: "Bookkeeping", kind: "test" });
  assert.equal(data.sessions.length, 2, "38 minutes after the last turn is a new sitting");
  assert.deepEqual(data.sessions[1].courses, ["Bookkeeping"]); assert.equal(data.sessions[1].tests, 1);
  assert.equal(data.totalMinutes, 26);
  assert.deepEqual(data.days, { "2026-12-01": 26 });
  // a sitting that runs past midnight stays on its first day
  let late = activity.addTurn(null, { at: "2026-12-01T23:55:00.000Z" });
  late = activity.addTurn(late, { at: "2026-12-02T00:05:00.000Z" });
  assert.deepEqual(late.days, { "2026-12-01": 12 });
});

test("the learner's own view: each course with its lesson, final test and certificate; study time for 7 and 30 days and each day; the newest sittings first", () => {
  const progress = { current: "a", courses: {
    a: { name: "Farm Records", lang: "en", lesson: 2, total: 6, done: false, at: "2026-12-01T10:00:00Z" },
    b: { name: "Bookkeeping", lang: "sw", lesson: 5, total: 6, done: true, at: "2026-12-02T10:00:00Z", final: { attempts: 2, best: 8, total: 10, passed: true, certificate: "QW7E2RT4" } } } };
  let kept = null;
  for (const time of [at(0), at(5), at(0, "2026-11-20T08:00:00.000Z")].sort()) kept = activity.addTurn(kept, { at: time, course: "Farm Records" });
  const view = activity.dashboardView(progress, kept, { now: () => new Date("2026-12-03T12:00:00Z") });
  assert.deepEqual(view.courses.map(course => [course.name, course.lesson, course.total, course.lessonsDone, course.certificate]), [["Bookkeeping", 6, 6, true, "QW7E2RT4"], ["Farm Records", 3, 6, false, null]]);
  assert.deepEqual(view.courses[0].test, { attempts: 2, best: 8, total: 10, passed: true });
  assert.deepEqual([view.coursesStarted, view.lessonsFinished, view.certificates], [2, 1, 1]);
  assert.deepEqual(view.minutes, { total: 9, last7: 7, last30: 9 });
  assert.equal(view.perDay.length, 30); assert.equal(view.perDay[29].day, "2026-12-03");
  assert.equal(view.sessions[0].start, at(0), "newest sitting first");
  assert.equal(view.lastActive, at(5));
});

test("the activity log writes at most once a minute per learner (each write keeps a version), and a new sitting is always written", async () => {
  const records = fakeRecords(); let writes = 0;
  const counted = { ...records, upsertSingleton: async row => { writes += 1; return records.upsertSingleton(row); } };
  let clock = Date.parse(at(0));
  const log = activity.createActivityLog(counted, { now: () => new Date(clock) });
  const scope = { tenantId: "t1", userId: "u1" };
  await log.note(scope, { course: "Farm Records" });
  for (let n = 0; n < 5; n += 1) { clock += 10000; await log.note(scope, { course: "Farm Records" }); }
  assert.equal(writes, 1, "six turns in under a minute: one write");
  clock += 30000; await log.note(scope, {}); assert.equal(writes, 2);
  clock += 20 * 60000; await log.note(scope, {}); assert.equal(writes, 3, "a new sitting is written at once");
  assert.equal((await log.read(scope)).sessions.length, 2);
});

test("groups: a leader starts one and gets a join code; a learner joins and leaves; only leaders see the members; no join is lost when many join at once", async () => {
  const records = fakeRecords({ delay: 2 });
  let n = 0; const bytes = () => Buffer.from([n++, 3, 5, 7, 11, 13, 17, 19]);
  const made = await groups.createGroup(records, { userId: "lead1", name: "Grace Leader" }, { name: "  Evening <b>Class</b> " }, { randomBytes: bytes });
  assert.equal(made.ok, true); assert.match(made.group.code, /^[A-Z2-9]{8}$/);
  assert.equal(made.group.name, "Evening b Class /b", "no markup is kept in a name");
  const code = made.group.code;
  assert.deepEqual((await groups.createGroup(records, { userId: "lead1" }, { name: "x" })).why, "name");
  assert.equal((await groups.joinGroup(records, { userId: "s1", tenantId: "t1" }, "NOPE2345")).why, "code");

  await Promise.all(Array.from({ length: 30 }, (_, i) => groups.joinGroup(records, { userId: `s${i}`, tenantId: "t1", name: `Learner ${i}`, email: `l${i}@example.test` }, code.toLowerCase())));
  const page = await groups.groupPage(records, code, "lead1", 0);
  assert.equal(page.ok, true);
  assert.equal(page.members.length, 30, "every join kept");
  assert.equal(page.group.members, 30);
  assert.equal((await groups.joinGroup(records, { userId: "s3", tenantId: "t1" }, code)).already, true);
  assert.deepEqual(await groups.groupPage(records, code, "s3", 0), { ok: false, status: 403, why: "not-leader" });
  assert.deepEqual((await groups.groupsOf(records, "s3")).map(g => [g.code, g.role]), [[code, "member"]]);
  assert.deepEqual((await groups.groupsOf(records, "lead1")).map(g => [g.role, g.members]), [["leader", 30]]);

  const left = await groups.leaveGroup(records, { userId: "s3" }, code);
  assert.equal(left.ok, true);
  const after = await groups.groupPage(records, code, "lead1", 0);
  assert.equal(after.members.some(member => member.userId === "s3"), false, "a learner who leaves is no longer seen");
  assert.equal(after.group.members, 29);
  assert.equal((await groups.leaveGroup(records, { userId: "s3" }, code)).why, "not-member");
});

test("groups: members are kept 100 to a page, and the leader pages through them", async () => {
  const records = fakeRecords();
  const made = await groups.createGroup(records, { userId: "lead1" }, { name: "Big Program" });
  for (let i = 0; i < 205; i += 1) await groups.joinGroup(records, { userId: `s${i}`, tenantId: "t1" }, made.group.code);
  const pages = await Promise.all([0, 1, 2].map(p => groups.groupPage(records, made.group.code, "lead1", p)));
  assert.deepEqual(pages.map(p => p.members.length), [100, 100, 5]);
  assert.equal(pages[0].pages, 3);
  const leaving = await groups.leaveGroup(records, { userId: "s150" }, made.group.code);
  assert.equal(leaving.ok, true);
  assert.equal((await groups.groupPage(records, made.group.code, "lead1", 1)).members.length, 99);
});

test("the page's requests: my own view; starting and joining need an account; joining needs the learner's agreement; the group view and spreadsheet are for leaders only", async () => {
  const records = fakeRecords();
  const member = { tenantId: "t1", userId: "s1", email: "amina@example.test", roles: ["standard-user"], permissions: [] };
  const leader = { tenantId: "t1", userId: "lead1", email: "lead@example.test", roles: ["standard-user"], permissions: [] };
  const guest = { tenantId: "t1", userId: "g1", roles: ["standard-user"], permissions: ["guest:restricted"] };
  const call = (context, method, pathname, extra = {}) => handleDashboard({ records, method, pathname: `/api/nexus/runtime/koachlearn/${pathname}`, context, ...extra });

  await records.upsertSingleton({ tenantId: "t1", ownerId: "s1", workspaceId: "koachlearn-study:s1", recordType: "koachlearn-study-progress", data: { courses: { a: { name: "Farm Records", lesson: 1, total: 4, done: false, at: "2026-12-01T10:00:00Z" } } } });
  const mine = await call(member, "GET", "dashboard");
  assert.equal(mine.status, 200);
  assert.equal(mine.json.me.coursesStarted, 1); assert.deepEqual(mine.json.groups, []);

  assert.equal((await call(guest, "POST", "groups", { body: { name: "Guests" } })).status, 403);
  const made = await call(leader, "POST", "groups", { body: { name: "Evening Class" }, name: "Grace Leader" });
  assert.equal(made.status, 201);
  const code = made.json.group.code;
  assert.equal((await call(guest, "POST", "groups/join", { body: { code, agree: true } })).status, 403);
  const unagreed = await call(member, "POST", "groups/join", { body: { code } });
  assert.equal(unagreed.status, 400); assert.equal(unagreed.json.code, "group_agree_first");
  assert.equal((await call(member, "POST", "groups/join", { body: { code, agree: true }, name: "=HYPERLINK(\"x\")" })).status, 200);

  assert.equal((await call(member, "GET", `groups/${code}`)).status, 403, "a member never sees the others");
  const view = await call(leader, "GET", `groups/${code}`, { query: {} });
  assert.equal(view.status, 200);
  assert.equal(view.json.members.length, 1);
  assert.deepEqual([view.json.members[0].email, view.json.members[0].coursesStarted, view.json.members[0].courses[0].name], ["amina@example.test", 1, "Farm Records"]);
  assert.equal("sessions" in view.json.members[0], false, "leaders get a summary, not each sitting");
  const sheet = await call(leader, "GET", `groups/${code}`, { query: { format: "csv" } });
  assert.match(sheet.csv, /^Name,Email,Joined,/);
  assert.match(sheet.csv, /"'=HYPERLINK\(""x""\)"/, "a cell that starts like a formula is never run by a spreadsheet");
  assert.equal((await call(member, "POST", "groups/leave", { body: { code } })).status, 200);
  assert.equal((await call(leader, "GET", `groups/${code}`, { query: {} })).json.members.length, 0);
  assert.equal(await call(member, "GET", "status"), null, "other paths are not the dashboard's");
  assert.equal(toCsv([]).trim().split(",").length, 10);
});

test("the server sends the dashboard's requests to it, signed in only, and the page exists in ten languages with the same words", () => {
  const adapter = fs.readFileSync(path.join(ROOT, "nexus", "compat", "server-runtime-adapter.js"), "utf8");
  assert.ok(adapter.indexOf("koachlearn-dashboard.js") > adapter.indexOf("const user = await resolveUser(req);"), "after sign-in is checked");
  const page = fs.readFileSync(path.join(ROOT, "public", "learning.html"), "utf8");
  const words = new Function(`${page.match(/var WORDS = (\{[\s\S]*?\n  \});/)[0]}; return WORDS;`)();
  assert.deepEqual(Object.keys(words).sort(), ["am", "ar", "en", "es", "fr", "ha", "ig", "pt", "sw", "yo"]);
  for (const [lang, table] of Object.entries(words)) assert.deepEqual(Object.keys(table).sort(), Object.keys(words.en).sort(), lang);
  assert.doesNotMatch(page, /innerHTML/, "what people typed is only ever shown as text");
});

test("by voice: what is understood, in several languages, and what is left alone", () => {
  const said = {
    "show my learning dashboard": { kind: "show" }, "How long have I studied?": { kind: "show" }, "muéstrame mi aprendizaje": { kind: "show" },
    "create a learning group called Evening Class": { kind: "create", name: "Evening Class" }, "crea un grupo de aprendizaje llamado Clase de la tarde": { kind: "create", name: "Clase de la tarde" },
    "Ina son in kafa ƙungiyar karatu mai suna Ajin Yamma": { kind: "create", name: "Ajin Yamma" }, "create a study group": { kind: "create", name: "" },
    "join group AB12CD34": { kind: "join", code: "AB12CD34", agreed: false }, "I agree, join group a b 1 2 c d 3 4": { kind: "join", code: "AB12CD34", agreed: true },
    "nakubali, jiunge na kikundi XY34ZW56": { kind: "join", code: "XY34ZW56", agreed: true }, "leave group AB12CD34": { kind: "leave", code: "AB12CD34" }, "what are my learning groups": { kind: "groups" }
  };
  for (const [words, wanted] of Object.entries(said)) assert.deepEqual(voice.dashboardRequest(words), wanted, words);
  for (const words of ["what food group is rice", "start a group chat with mom", "what is the dashboard on my car", "teach me machine learning", "help me study number 1"]) assert.equal(voice.dashboardRequest(words), null, words);
  for (const [lang, table] of Object.entries(voice.TEXT)) assert.deepEqual(Object.keys(table).sort(), Object.keys(voice.TEXT.en).sort(), lang);
  assert.equal(voice.minutesText("en", 135), "2 hours 15 minutes");
  assert.equal(voice.minutesText("sw", 20), "dakika 20");
});

function setup({ context = {} } = {}) {
  const model = { plan: async () => { throw new Error("the planning model must not be asked"); }, respond: async () => "Taught." };
  const records = fakeRecords();
  const catalog = { courses: async () => [], search: kl.search };
  const planner = new OpenEndedPlanner({ model, tools: { list: async () => [] }, applications: { list: () => [] }, memory: Object.assign(fakeMemory(), { search: async () => [] }),
    koachLearn: catalog, automationRecords: records, tutorSessions: require("../../nexus/tutor/tutor.js").createTutorSessions() });
  const ask = (text, who = {}) => planner.plan({ command: { text, tenantId: "t1", actorId: who.userId || "u1", locale: "en" }, context: { timeZone: "Africa/Lagos", email: who.email, name: who.name, ...context, ...(who.context || {}) } });
  return { ask, records };
}

test("through Kyro: a group is started by voice; joining first says what the group sees and joins only on \"I agree\"; the summary is spoken with a button to the page; a guest is asked to sign in", async () => {
  const { ask, records } = setup();
  const made = await ask("Create a learning group called Evening Class", { userId: "lead1", name: "Grace Leader" });
  const code = /join code is ([A-Z0-9]{8})/.exec(made.response)[1];
  assert.match(made.response, /^Your learning group Evening Class is ready\./);
  assert.match(made.sources[0].url, /\/learning\.html\?lang=en$/);

  const asked = await ask(`Join group ${code}`, { userId: "s1", email: "amina@example.test", name: "Amina" });
  assert.match(asked.response, /its leaders will see your name, email, courses, test scores, certificates and study time/);
  assert.equal((await groups.groupPage(records, code, "lead1", 0)).members.length, 0, "not joined before agreeing");
  const joined = await ask(`I agree, join group ${code}`, { userId: "s1", email: "amina@example.test", name: "Amina" });
  assert.match(joined.response, /^You joined Evening Class\./);
  const page = await groups.groupPage(records, code, "lead1", 0);
  assert.deepEqual([page.members[0].name, page.members[0].email], ["Amina", "amina@example.test"]);

  const empty = await ask("Show my learning dashboard", { userId: "s2" });
  assert.match(empty.response, /You have no study time with Kyro yet/);
  await activity.activityLogFor(records).note({ tenantId: "t1", userId: "s1" }, { course: "Farm Records" });
  const shown = await ask("How long have I studied?", { userId: "s1" });
  assert.match(shown.response, /In the last 7 days you studied 2 minutes with Kyro, and 2 minutes in all\./);
  const spoken = await ask("Muéstrame mi aprendizaje", { userId: "s1" });
  assert.match(spoken.response, /^En los últimos 7 días estudiaste 2 minutos con Kyro/);

  const guest = await ask("Show my learning dashboard", { userId: "g1", context: { permissions: ["guest:restricted"] } });
  assert.match(guest.response, /please sign in or create your free account first/);
  // the leader hears how the group is going; a member does not hear about the others
  await ask(`I agree, join group ${code}`, { userId: "s2", email: "juma@example.test", name: "Juma" });
  const report = await ask("How is my group doing?", { userId: "lead1" });
  assert.match(report.response, /^Evening Class has 2 learners\. In the last 7 days 1 of them studied, 2 minutes in all\. 0 have finished all the lessons of a course, and 0 certificates have been earned\. Not studied in the last 7 days: Juma\.$/);
  const byCode = await ask(`Show the progress of group ${code}`, { userId: "lead1" });
  assert.equal(byCode.response, report.response);
  assert.match((await ask("How is my group doing?", { userId: "s1" })).response, /^Only a group's leaders hear how the group is doing\./);

  const left = await ask(`Leave group ${code}`, { userId: "s1" });
  assert.match(left.response, /^You left Evening Class\./);
  assert.match((await ask("How is my group doing?", { userId: "lead1" })).response, /^Evening Class has 1 learners\./);
});

test("the group report's sentences exist in all ten languages", () => {
  for (const [lang, table] of Object.entries(voice.REPORT)) assert.deepEqual(Object.keys(table).sort(), Object.keys(voice.REPORT.en).sort(), lang);
  assert.deepEqual(voice.dashboardRequest("How is my group doing?"), { kind: "report", code: null });
  assert.equal(voice.dashboardRequest("how is my food group doing"), null);
});

test("groups: asking twice for the same group name (a repeat, a retry, two requests at once) gives back the one group, not a second code", async () => {
  const records = fakeRecords();
  const [first, second] = await Promise.all([
    groups.createGroup(records, { userId: "lead9", name: "Grace Leader" }, { name: "Test Class" }),
    groups.createGroup(records, { userId: "lead9", name: "Grace Leader" }, { name: "  test class " })
  ]);
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.group.code, first.group.code);
  const again = await groups.createGroup(records, { userId: "lead9" }, { name: "Test Class" });
  assert.equal(again.group.code, first.group.code);
  assert.equal((await groups.groupsOf(records, "lead9")).length, 1);
  const other = await groups.createGroup(records, { userId: "lead9" }, { name: "Another Class" });
  assert.notEqual(other.group.code, first.group.code);
  assert.equal((await groups.groupsOf(records, "lead9")).length, 2);
  const someoneElse = await groups.createGroup(records, { userId: "lead10" }, { name: "Test Class" });
  assert.notEqual(someoneElse.group.code, first.group.code);
});
