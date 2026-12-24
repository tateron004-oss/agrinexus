"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createTeacherFace, MAX_SECONDS } = require("../../server/kyro-teacher-face.js");

// Toni's moving face in the Koach Learn classroom (owner, 24 December 2026). The face service charges by the minute, so the counting is the part that must not fail.

const root = path.resolve(__dirname, "..", "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");

function service({ env = {}, answer = { ok: true, status: 200, json: async () => ({ session_token: "pass" }) } } = {}) {
  const asked = [];
  let clock = Date.parse("2027-01-10T10:00:00Z");
  const face = createTeacherFace({ env: { SIMLI_API_KEY: "key-for-test", ...env }, now: () => clock, fetchImpl: async (url, options) => { asked.push({ url, options }); return answer; } });
  return { face, asked, pass: seconds => { clock += seconds * 1000; } };
}

test("with no key there is no face and nothing is asked of the service", async () => {
  const face = createTeacherFace({ env: {}, fetchImpl: async () => { throw new Error("must not be called"); } });
  assert.equal(face.on(), false);
  assert.deepEqual(await face.start({}, "learner"), { ok: false, reason: "off" });
});

test("the page gets a short-lived pass and never the key; the session has a time limit", async () => {
  const { face, asked } = service();
  const made = await face.start({}, "learner");
  assert.equal(made.ok, true);
  assert.equal(made.token, "pass");
  assert.ok(!JSON.stringify(made).includes("key-for-test"));
  const sent = JSON.parse(asked[0].options.body);
  assert.equal(sent.maxSessionLength, MAX_SECONDS);
  assert.equal(sent.maxIdleTime, 60);
});

test("only the time used stays counted, measured here; another person cannot end a session", async () => {
  const { face, pass } = service();
  const db = {};
  const made = await face.start(db, "learner");
  assert.equal(db.teacherFace.monthSeconds, MAX_SECONDS, "held in full while it runs");
  assert.equal(face.end(db, "someone-else", made.id).ok, false);
  pass(95);
  assert.deepEqual(face.end(db, "learner", made.id), { ok: true, seconds: 95 });
  assert.equal(db.teacherFace.monthSeconds, 95);
  assert.equal(db.teacherFace.users.learner, 95);
  assert.equal(face.end(db, "learner", made.id).ok, false, "given back once only");
  assert.equal(db.teacherFace.monthSeconds, 95);
});

test("a learner's day and everyone's month each have a ceiling", async () => {
  const day = service({ env: { KOACHLEARN_TEACHER_DAILY_MINUTES: "10" } });
  const db = {};
  assert.equal((await day.face.start(db, "learner")).ok, true);
  assert.deepEqual(await day.face.start(db, "learner"), { ok: false, reason: "day" });
  assert.equal((await day.face.start(db, "another")).ok, true, "the next learner still has theirs");
  day.pass(24 * 3600);
  assert.equal((await day.face.start(db, "learner")).ok, true, "a new day");

  const month = service({ env: { KOACHLEARN_TEACHER_MONTHLY_MINUTES: "12" } });
  const books = {};
  assert.equal((await month.face.start(books, "a")).seconds, 600);
  assert.equal((await month.face.start(books, "b")).seconds, 120, "only what is left");
  assert.deepEqual(await month.face.start(books, "c"), { ok: false, reason: "month" });
});

test("when the service refuses, nothing is charged", async () => {
  const { face } = service({ answer: { ok: false, status: 429, json: async () => ({}) } });
  const db = {};
  const made = await face.start(db, "learner");
  assert.equal(made.reason, "busy");
  assert.equal(db.teacherFace.monthSeconds, 0);
  assert.equal(db.teacherFace.users.learner, 0);
});

test("the video library the classroom asks for is installed with the site, at a fixed version", () => {
  const asked = read("public/kyro-teacher-live.js").match(/const VIDEO_LIBRARY = "([^"]+)"/)[1];
  assert.ok(read("server.js").includes(`"${asked}": path.join(ROOT, "node_modules", "livekit-client", "dist", "livekit-client.esm.mjs")`), "served at the address the page asks for");
  assert.match(JSON.parse(read("package.json")).dependencies["livekit-client"], /^\d+\.\d+\.\d+$/, "a needed library (not a development one), pinned");
  assert.ok(fs.existsSync(path.join(root, "node_modules", "livekit-client", "dist", "livekit-client.esm.mjs")), "installed");
});

test("the classroom only ever adds her face: the plain voice is what plays until she can be seen and heard", () => {
  const live = read("public/kyro-teacher-live.js");
  assert.match(live, /state !== "ready" \|\| context\?\.state !== "running" \|\| speaker\.paused/, "switched to only when she can be heard");
  assert.match(live, /function stop\(\) \{[^}]*?turnDown\(false\)/s, "the plain voice comes back when she goes");
  assert.doesNotMatch(live, /getUserMedia/, "the learner's microphone never goes to the face service");
  assert.match(read("public/app.js"), /audioElement: window\.KyroTeacherLive\?\.voiceElement\(\)/);
  for (const file of ["public/nexus-openai-realtime-agent.js", "public/vendor/nexus-openai-realtime-agent.bundle.mjs"]) assert.match(read(file), /audioElement: options\.audioElement/, file);
  const server = read("server.js");
  const route = server.slice(server.indexOf('url.pathname === "/api/teacher/face"'), server.indexOf('url.pathname === "/api/voice/realtime/session"'));
  assert.match(route, /if \(!accountableUser\(user\)\) return send\(res, 401/, "signed-in learners only");
  assert.match(route, /nexusGenesisVoiceOriginAllowed\(req\)/);
});
