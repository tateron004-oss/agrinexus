"use strict";
// Live talk with Toni has a ceiling for each learner and course, so its cost can be planned (nexus/knowledge/toni-lesson.js, server/toni-talk.js). Made-up learner.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createToniLesson } = require("../../nexus/knowledge/toni-lesson.js");
const { createToniTalk } = require("../../server/toni-talk.js");

const published = { name: "Internet Basics", chapters: [{ name: "One", lessons: [{ title: "Lesson 1: The internet", text: "The internet links computers.", check: [] }] }] };

function screen({ free = false } = {}) {
  let clock = Date.UTC(2027, 0, 10);
  const rows = new Map(), sent = [];
  const records = { list: async ({ ownerId, workspaceId }) => (rows.has(`${ownerId}|${workspaceId}`) ? [{ data: rows.get(`${ownerId}|${workspaceId}`) }] : []),
    upsertSingleton: async ({ ownerId, workspaceId, data }) => { rows.set(`${ownerId}|${workspaceId}`, data); } };
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "toni-minutes-"));
  const talk = createToniTalk({ env: { OPENAI_API_KEY: "test-key", TONI_TALK_PER_DAY: "99" }, directory, now: () => clock, setTimer: () => ({ unref() {} }),
    session: async () => ({ type: "realtime", model: "gpt-realtime-2.1", output_modalities: ["audio"] }),
    fetchImpl: async (url, options) => { sent.push({ url, options }); return { ok: true, text: async () => "v=0 answer", headers: { get: () => "/v1/realtime/calls/call_1" } }; } });
  const planner = { studyPacks: { load: async () => published }, koachLearn: { courses: async () => [] }, koachLearnGuestHeld: () => false, noteLearning() {},
    lessonAccess: async () => ({ billing: free ? { why: "free-lesson" } : null }), model: { respond: async () => "" } };
  const toni = createToniLesson({ planner, records, voice: { say: async () => ({ audio: Buffer.from("s") }), hear: async () => "", talk }, notesDir: directory });
  const context = { tenantId: "t", userId: "learner", roles: [], permissions: [] };
  const post = (route, body = {}, lang = "en") => toni.handle({ method: "POST", route, body: { lang, course: "internet-basics", lesson: 0, slide: 0, sdp: "v=0 offer", ...body }, context });
  const lesson = () => toni.handle({ method: "GET", route: "lesson", query: { lang: "en", course: "internet-basics" }, context });
  const modelOf = n => JSON.parse(sent.filter(one => one.options.body?.get)[n].options.body.get("session")).model;
  return { post, lesson, sent, modelOf, pass: seconds => { clock += seconds * 1000; } };
}

test("each learner has ninety minutes of live talk in a course, the minutes its price pays for; after them she is not silenced", async () => {
  const s = screen();
  assert.equal((await s.lesson()).json.talk, true);
  for (let n = 0; n < 22; n += 1) assert.equal((await s.post("talk")).json.seconds, 240);
  assert.equal((await s.post("talk")).json.seconds, 120, "only what is left");
  const over = await s.post("talk");
  assert.equal(over.status, 429);
  assert.equal(over.json.reason, "used-up");
  assert.equal((await s.lesson()).json.talk, false);
});

test("a conversation that ends early is hung up and only its time is counted", async () => {
  const s = screen();
  for (let n = 0; n < 6; n += 1) {
    const made = (await s.post("talk")).json;
    assert.equal(made.seconds, 240);
    s.pass(30);
    await s.post("talk-end", { id: made.id });
    await s.post("talk-end", { id: made.id }); // (sent twice: given back once)
  }
  assert.equal(s.sent.filter(one => /hangup$/.test(one.url)).length, 6);
  // six half-minutes used: eighty-seven minutes are left
  for (let n = 0; n < 21; n += 1) assert.equal((await s.post("talk")).json.seconds, 240);
  assert.equal((await s.post("talk")).json.seconds, 180);
  assert.equal((await s.post("talk")).status, 429);
});

test("the free first lesson gets a short taste, and the small voice model is used except where it got the language wrong", async () => {
  const s = screen({ free: true });
  assert.equal((await s.post("talk")).json.seconds, 180);
  assert.equal(s.modelOf(0), "gpt-realtime-2.1-mini");
  const paid = screen();
  await paid.post("talk", {}, "am");
  assert.equal(paid.modelOf(0), "gpt-realtime-2.1");
});
