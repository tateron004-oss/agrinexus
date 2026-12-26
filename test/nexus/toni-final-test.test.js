"use strict";
// The final test on Toni's own screen (nexus/knowledge/toni-test.js). Made-up learner; nothing here is live data.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createToniLesson, courseSource, COURSES_DIR } = require("../../nexus/knowledge/toni-lesson.js");
const { WORDS } = require("../../nexus/knowledge/toni-test.js");
const { findCertificate } = require("../../nexus/knowledge/koachlearn-certificate.js");

const LANGS = ["en", "es", "fr", "pt", "sw", "ha", "ar", "am", "yo", "ig"];
const SLUG = "internet-basics";
const written = courseSource(COURSES_DIR, "en", SLUG);
const lessons = written.chapters.flatMap(chapter => chapter.lessons);
const published = { name: "Internet Basics", chapters: [{ name: "One", lessons: lessons.slice(0, 2).map((lesson, n) => ({ title: `Lesson ${n + 1}: ${lesson.title}`, text: String(lesson.text), check: [] })) }] };

function screen({ access = async () => ({ billing: null }), heard = "" } = {}) {
  const rows = new Map();
  const records = {
    list: async ({ ownerId, workspaceId }) => [...rows.values()].filter(row => row.workspaceId === workspaceId && (!ownerId || row.ownerId === ownerId)),
    upsertSingleton: async row => { rows.set(`${row.ownerId}|${row.workspaceId}`, row); }
  };
  const said = [], listened = [], asked = [];
  const planner = { studyPacks: { load: async () => published }, koachLearn: { courses: async () => [] }, koachLearnGuestHeld: () => false, lessonAccess: async request => { asked.push(request); return access(request); },
    noteLearning() {}, model: { respond: async () => { throw new Error("the test never asks a paid model"); } } };
  const voice = { say: async (lang, text) => { said.push(text); return { audio: Buffer.from("sound") }; }, hear: async request => { listened.push(request); return heard; } };
  const toni = createToniLesson({ planner, records, voice, notesDir: fs.mkdtempSync(path.join(os.tmpdir(), "toni-test-")) });
  const context = { tenantId: "t", userId: "learner", name: "Amina Practice", roles: [], permissions: [] };
  const get = (route, query = {}, lang = "en") => toni.handle({ method: "GET", route, query: { lang, course: SLUG, ...query }, context });
  const post = (route, body = {}, lang = "en") => toni.handle({ method: "POST", route, body: { lang, course: SLUG, ...body }, context });
  // answers every question from the course file: right for the first `right` of them
  async function sit(view, right) {
    let now = view, n = 0;
    while (now.stage === "question") {
      const q = courseSource(COURSES_DIR, "en", SLUG).quiz.questions.find(item => item.q === now.question);
      assert.ok(q, "the question is the course's own");
      now = (await post("test", { n: now.n, choice: n < right ? q.answer : (q.answer + 1) % q.options.length })).json;
      n += 1;
    }
    return now;
  }
  return { get, post, sit, said, listened, asked, rows };
}

test("every course has a final quiz in all ten languages, with a reason for each answer", () => {
  for (const lang of LANGS) {
    const quiz = courseSource(COURSES_DIR, lang, SLUG).quiz;
    assert.ok(quiz.questions.length >= 10, lang);
    for (const q of quiz.questions) assert.ok(q.q && q.why && q.options.length >= 2 && q.options[q.answer], lang);
    assert.equal(Object.keys(WORDS[lang]).length, Object.keys(WORDS.en).length, lang);
    for (const word of Object.values(WORDS[lang])) assert.ok(word, lang);
  }
});

test("the question goes to the phone without its answer, is asked in the learner's language, and needs the whole course", async () => {
  const s = screen();
  const { status, json } = await s.get("test", {}, "sw");
  assert.equal(status, 200);
  assert.equal(json.stage, "question");
  assert.equal(json.question, courseSource(COURSES_DIR, "sw", SLUG).quiz.questions[0].q);
  assert.ok(!("answer" in json) && !("why" in json) && !JSON.stringify(json).includes("\"answer\""));
  assert.equal(s.asked[0].lesson, 1, "access is checked for the last lesson, not the free first one");

  const free = screen({ access: async () => ({ billing: { why: "free-lesson" } }) });
  assert.equal((await free.get("test")).status, 402);
});

test("she reads the question and its numbered options, and a spoken number chooses one", async () => {
  const s = screen({ heard: "number two" });
  const view = (await s.get("test")).json;
  const audio = await s.get("test-audio", { what: "question", id: view.id, n: "1" });
  assert.ok(audio.audio);
  assert.equal(s.said[0], `${view.question}\n${view.options.map((option, n) => `${n + 1}. ${option}`).join("\n")}`);
  const heard = (await s.post("test-heard", { n: 1, audioBase64: "AAAA", mimeType: "audio/webm" })).json;
  assert.equal(heard.choice, 1);
  assert.deepEqual(s.listened[0].words, view.options);
  assert.equal((await s.get("test-audio", { what: "question", id: "someone-else", n: "1" })).status, 404);
});

test("a tap sent twice does not answer the next question", async () => {
  const s = screen();
  const view = (await s.get("test")).json;
  assert.equal((await s.post("test", { n: 1, choice: 0 })).json.n, 2);
  assert.equal((await s.post("test", { n: 1, choice: 0 })).json.n, 2);
  assert.equal(view.total >= 10, true);
});

test("not passing: the score, what was missed and why, then another try; no certificate", async () => {
  const s = screen();
  const result = await s.sit((await s.get("test")).json, 3);
  assert.equal(result.stage, "review");
  assert.equal(result.right, 3);
  assert.equal(result.missed.length, result.total - 3);
  assert.ok(result.missed[0].question && result.missed[0].answer && result.missed[0].why);
  assert.ok((await s.get("test-audio", { what: "review", id: result.id, i: "0" })).audio);
  assert.ok((await s.get("test-audio", { what: "notyet", id: result.id })).audio);
  assert.equal((await s.post("certificate", { name: "Amina Practice" })).status, 409);
  const again = (await s.get("test")).json;
  assert.equal(again.stage, "question");
  assert.equal(again.attempt, 2);
});

test("passing: the name, then a certificate anyone can check, and it is there next time", async () => {
  const s = screen({ heard: "my name is Amina Bello" });
  const passed = await s.sit((await s.get("test")).json, 999);
  assert.equal(passed.stage, "name");
  assert.equal(passed.name, "Amina Practice");
  assert.equal((await s.post("test-heard", { name: true, audioBase64: "AAAA" })).json.name, "Amina Bello");
  assert.equal((await s.post("certificate", { name: "1234" })).status, 400);
  const made = (await s.post("certificate", { name: "Amina Bello" })).json;
  assert.equal(made.stage, "certificate");
  assert.match(made.certificate.number, /^[A-Z2-9]{8}$/);
  assert.match(made.certificate.url, new RegExp(`certificate\\.html#${made.certificate.number}$`));

  const records = { list: async ({ workspaceId }) => [...s.rows.values()].filter(row => row.workspaceId === workspaceId) };
  const checked = await findCertificate(records, {}, made.certificate.number);
  assert.equal(checked.name, "Amina Bello");
  assert.equal((await s.get("test")).json.certificate.number, made.certificate.number);
  assert.equal((await s.post("certificate", { name: "Another Name" })).json.certificate.number, made.certificate.number, "one certificate a course");
  const progress = [...s.rows.values()].find(row => row.recordType === "koachlearn-study-progress").data.courses[SLUG];
  assert.equal(progress.final.passed, true);
  assert.equal(progress.done, true);
});
