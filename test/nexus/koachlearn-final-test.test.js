"use strict";
// A Koach Learn course's final test with Kyro, built for learners who may fail (owner, 3 Dec 2026: "we really need to make this easy for successes and failures"):
// one question at a time, answered by a number or the answer's words in any of the 10 languages; scored on the server; 70% passes and gives a certificate anyone can check;
// "not yet" goes over each missed question and the test can be taken again at once, free, as often as needed. Every course, question and name here is MADE UP.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const ft = require("../../nexus/knowledge/koachlearn-final-test.js");
const cert = require("../../nexus/knowledge/koachlearn-certificate.js");
const study = require("../../public/kyro-koachlearn-study.js");
const kls = require("../../nexus/knowledge/koachlearn-study.js");
const kl = require("../../nexus/knowledge/koachlearn-courses.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");
const { fakeMemory } = require("./farmwork-fake.js");
const ROOT = path.join(__dirname, "..", "..");

const QUIZ = { name: "Final quiz: Farm records", questions: Array.from({ length: 10 }, (_, n) => ({ q: `Question ${n + 1}?`, options: ["Maize", "A notebook", "Rain", "Goats"], answer: n % 4 })) };

test("'start the final test' is understood in all 10 languages (the words Kyro itself teaches), and ordinary sentences are left alone", () => {
  for (const [lang, words] of Object.entries(ft.TEXT)) {
    const quoted = [...words.offer.matchAll(/[«"“]\s*([^»"”]+?)\s*[»"”]/g)].map(hit => hit[1]);
    assert.ok(quoted.length, `${lang}: the offer says what to say`);
    assert.equal(study.finalTestRequest(quoted[0]), true, `${lang}: ${quoted[0]}`);
    assert.deepEqual(Object.keys(words).sort(), Object.keys(ft.TEXT.en).sort(), `${lang} has every sentence`);
  }
  for (const say of ["I want to retake the test", "Take the final quiz", "Fara jarabawar ƙarshe", "Bẹ̀rẹ̀ ìdánwò ìkẹyìn", "Bido ule ikpeazụ", "ابدأ الاختبار النهائي"]) assert.equal(study.finalTestRequest(say), true, say);
  for (const say of ["Teach me about testing soil", "what is a final answer", "test my blood pressure", "Help me study number 1"]) assert.equal(study.finalTestRequest(say), false, say);
});

test("an answer is a number said or tapped, a number word in the learner's language, or the answer's own words; anything unclear is asked again", () => {
  const options = ["Maize", "A notebook", "Rain", "Goats"];
  const said = {
    "2": 1, "number 3": 2, "Number two.": 1, "the second one": 1, "I think it is a notebook": 1, "goats": 3, "٢": 1,
    "namba tatu": 2, "lamba biyu": 1, "nọ́mbà mẹ́ta": 2, "nọmba abụọ": 1, "número cuatro": 3, "numéro deux": 1, "rakamu moja": 0, "رقم ثلاثة": 2, "ቁጥር ሁለት": 1
  };
  for (const [words, index] of Object.entries(said)) assert.equal(ft.answerFrom(words, options), index, words);
  for (const words of ["", "I don't know", "2 or 3", "number 9", "yes"]) assert.equal(ft.answerFrom(words, options), null, words);
});

test("the score: 70% passes; a second try asks the same questions in a new order", () => {
  const first = ft.startTest(QUIZ, { attempt: 1 });
  assert.deepEqual(first.order, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  first.answers = first.order.map(n => (n < 7 ? QUIZ.questions[n].answer : (QUIZ.questions[n].answer + 1) % 4));
  assert.deepEqual(ft.grade(first), { right: 7, total: 10, need: 7, passed: true, missed: [7, 8, 9] });
  first.answers[0] = 3;
  assert.equal(ft.grade(first).passed, false);
  let seed = 0.37; const again = ft.startTest(QUIZ, { attempt: 2, random: () => { seed = (seed * 9301 + 0.49297) % 1; return seed; } });
  assert.notDeepEqual(again.order, first.order);
  assert.deepEqual(again.order.slice().sort((a, b) => a - b), first.order);
  assert.equal(ft.startTest({ questions: [] }), null);
  // what the page is sent: the question number and the options, never the right answer
  assert.deepEqual(ft.questionForPage(first), { n: 1, total: 10, options: ["Maize", "A notebook", "Rain", "Goats"] });
  assert.equal(ft.questionText("en", first), "Question 1 of 10.\nQuestion 1?\n1. Maize\n2. A notebook\n3. Rain\n4. Goats");
});

test("a certificate: a number of 8 clear letters and digits, kept with the learner's chosen name, found again by its number (in any case), and never given twice", async () => {
  const rows = [];
  const records = { list: async q => rows.filter(row => row.workspaceId === q.workspaceId && row.recordType === q.recordType && row.tenantId === q.tenantId),
    upsertSingleton: async row => { rows.push(row); return row; } };
  let calls = 0; const bytes = () => { calls += 1; return Buffer.from(calls === 1 ? [0, 1, 2, 3, 4, 5, 6, 7] : calls === 2 ? [0, 1, 2, 3, 4, 5, 6, 7] : [9, 9, 9, 9, 9, 9, 9, 9]); };
  const one = await cert.issueCertificate(records, { userId: "u1" }, { name: "Amina Bello", course: "Farm records", slug: "agri-farm-records", lang: "ha", right: 8, total: 10 }, { randomBytes: bytes });
  assert.match(one.number, /^[A-HJ-KM-NP-Z2-9]{8}$/);
  assert.equal(rows[0].ownerId, "u1"); assert.equal(rows[0].tenantId, cert.CERTIFICATE_TENANT);
  const two = await cert.issueCertificate(records, { userId: "u2" }, { name: "Juma", course: "Farm records", right: 7, total: 10 }, { randomBytes: bytes });
  assert.notEqual(two.number, one.number, "a number already given is not given again");
  const found = await cert.findCertificate(records, {}, one.number.toLowerCase());
  assert.deepEqual([found.name, found.course, found.right, found.total, found.lang], ["Amina Bello", "Farm records", 8, 10, "ha"]);
  assert.equal(await cert.findCertificate(records, {}, "ZZZZZZZZ"), null);
  assert.equal(await cert.findCertificate(records, {}, "short"), null);
  assert.equal(cert.cleanName("My name is Amina Bello."), "Amina Bello");
  assert.equal(cert.cleanName("Jina langu ni Juma Mwangi"), "Juma Mwangi");
  assert.equal(cert.cleanName("Adébáyọ̀ Ọlá"), "Adébáyọ̀ Ọlá");
  assert.equal(cert.cleanName("12345"), "");
  assert.match(cert.certificateUrl(one.number, {}), /^https:\/\/nexus-genesis-certified\.onrender\.com\/certificate\.html#[A-Z0-9]{8}$/);
});

// ---- through the planner: a learner who does not pass, goes over what was missed, tries again, passes, and gets a certificate ----
function setup({ context = {} } = {}) {
  const asked = [];
  const model = { plan: async () => { throw new Error("the planning model must not be asked"); }, respond: async request => { asked.push(request); return `Because the lesson says so (${asked.length}).`; } };
  const rows = [];
  const records = {
    list: async q => rows.filter(row => row.workspaceId === q.workspaceId && row.recordType === q.recordType && (!q.ownerId || row.ownerId === q.ownerId)).slice(-1).map(row => ({ data: row.data })),
    upsertSingleton: async row => { rows.push(row); return row; }
  };
  const pack = { slug: "agri-farm-records", lang: "en", name: "Farm Records", chapters: [{ name: "Chapter 1", lessons: [{ title: "Lesson 1: Keeping records", text: "Write money in and money out in a notebook.", check: [] }, { title: "Lesson 2: Rain", text: "Rain is measured in millimetres.", check: [] }] }] };
  const catalog = { courses: async () => [{ i: 101, n: "Farm Records", c: 46, s: "", d: "", g: "agri-farm-records" }], search: kl.search };
  const materials = { forCourse: async ({ categoryId, courseId }) => (categoryId === 46 && courseId === 101 ? { lessons: [], finalQuiz: QUIZ, checks: [] } : null) };
  const planner = new OpenEndedPlanner({ model, tools: { list: async () => [] }, applications: { list: () => [] }, memory: Object.assign(fakeMemory(), { search: async () => [] }),
    koachLearn: catalog, studyPacks: { load: async () => pack }, courseMaterials: materials, automationRecords: records, tutorSessions: require("../../nexus/tutor/tutor.js").createTutorSessions() });
  const ask = text => planner.plan({ command: { text, tenantId: "t1", actorId: "u1", locale: "en" }, context: { timeZone: "Africa/Lagos", ...context } });
  return { ask, asked, rows };
}

test("through the planner: not yet, the missed questions gone over with why, a free second try, a pass, the name, and the certificate", async () => {
  const { ask, asked, rows } = setup();
  rows.push({ workspaceId: "koachlearn-study:u1", recordType: "koachlearn-study-progress", ownerId: "u1", data: { current: "agri-farm-records", courses: { "agri-farm-records": { lang: "en", name: "Farm Records", courseId: 101, lesson: 1, total: 2, done: true } } } });

  const start = await ask("Start the final test");
  assert.match(start.response, /^The final test for Farm Records: 10 questions\. Take your time\./);
  assert.match(start.response, /Question 1 of 10\.\nQuestion 1\?\n1\. Maize/);
  assert.deepEqual(start.tutor.course.test, { n: 1, total: 10, options: ["Maize", "A notebook", "Rain", "Goats"] });
  assert.equal(JSON.stringify(start).includes("\"answer\""), false, "the right answers never leave the server");

  // first try: 6 right, 4 wrong (not yet); one answer not understood is simply asked again
  const unclear = await ask("hmm I don't know");
  assert.match(unclear.response, /^I did not catch your answer\. Say or tap a number from 1 to 4\./);
  assert.equal(unclear.tutor.course.test.n, 1);
  let last;
  for (let n = 0; n < 10; n += 1) last = await ask(String(n < 6 ? QUIZ.questions[n].answer + 1 : ((QUIZ.questions[n].answer + 1) % 4) + 1));
  assert.match(last.response, /^You got 6 out of 10\. You need 7 to pass\. That is okay: many people need more than one try/);
  assert.match(last.response, /Question: Question 7\?\nThe right answer is: Rain\.\nBecause the lesson says so/);
  assert.match(asked.at(-1).goal, /LESSON TEXT:\nRain is measured in millimetres\./, "why is taught from the course's own lesson");
  assert.match(last.response, /Say "next" when you are ready for the next one\.$/);
  assert.equal(last.tutor.course.review, true);
  const progress = () => rows.filter(row => row.workspaceId === "koachlearn-study:u1").at(-1).data.courses["agri-farm-records"].final;
  assert.deepEqual([progress().attempts, progress().best, progress().passed], [1, 6, false]);

  await ask("next"); await ask("next");
  const done = await ask("next");
  assert.match(done.response, /^Question: Question 10\?[\s\S]*\n\nThat was the last one\. When you are ready, say "start the final test" to try again\. It is free\./, "the last missed question ends with how to try again");

  // second try: same questions, new order; all right
  const again = await ask("start the final test");
  assert.match(again.response, /^Try number 2 of the final test for Farm Records: the same 10 questions, in a new order\./);
  for (let n = 0; n < 10; n += 1) {
    const shown = n === 0 ? again : last;
    const q = QUIZ.questions.find(item => shown.response.includes(`\n${item.q}\n`));
    last = await ask(q.options[q.answer]);
  }
  assert.equal(last.response, "Well done! You passed: 10 out of 10. What name should go on your certificate? Say it or type it.");
  assert.deepEqual([progress().attempts, progress().best, progress().passed], [2, 10, true]);

  const named = await ask("My name is Amina Bello");
  assert.match(named.response, /^Congratulations, Amina Bello! Your certificate for Farm Records is ready\. Its number is ([A-Z0-9]{8})\. Anyone can check it here: https:\/\/\S+\/certificate\.html#\1$/);
  const number = /number is ([A-Z0-9]{8})/.exec(named.response)[1];
  assert.equal(named.tutor.course.certificate.number, number);
  assert.equal(progress().certificate, number);
  assert.equal((await cert.findCertificate({ list: async q => rows.filter(row => row.workspaceId === q.workspaceId) }, {}, number)).name, "Amina Bello");
});

test("the page: answers are big numbered buttons, a Next button while missed questions are gone over, a button for the certificate; the certificate page checks a number", () => {
  const app = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
  assert.match(app, /function kyroDrawTestButtons\(screen, before, tutor\)/);
  assert.match(app, /"data-kyro-test-answer": String\(n \+ 1\)/);
  assert.match(app, /window\.KyroKoachLearnStudy\.finalTestRequest\(text\)/, "the page sends 'start the final test' the typed way");
  const page = fs.readFileSync(path.join(ROOT, "public", "certificate.html"), "utf8");
  assert.match(page, /\/api\/nexus\/runtime\/koachlearn\/certificate\//);
  for (const lang of ["en", "es", "fr", "pt", "sw", "ar", "ha", "yo", "ig", "am"]) assert.match(page, new RegExp(`\\b${lang}: \\{ title: `), lang);
});

test("during the final test the page shows only the answers: no web picture or video buttons (seen in the live voice run, 3 Dec 2026)", () => {
  const fs = require("fs"); const path = require("path");
  const root = path.join(__dirname, "..", "..");
  const app = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");
  const planner = fs.readFileSync(path.join(root, "nexus", "brain", "planner.js"), "utf8");
  assert.ok(planner.includes("total: course.total, finalTest: true, ...extra })"), "every final-test turn is marked for the page");
  assert.ok(app.includes("if (subject && !(tutor && tutor.course && (tutor.course.media || tutor.course.finalTest))) {"));
});

test("no lesson or final test without signing up, unless an admin (owner, 4 Dec 2026): a guest is asked to sign in or make a free account, and nothing is saved", async () => {
  const saved = { workspaceId: "koachlearn-study:u1", recordType: "koachlearn-study-progress", ownerId: "u1", data: { current: "agri-farm-records", courses: { "agri-farm-records": { lang: "en", name: "Farm Records", courseId: 101, lesson: 1, total: 2, done: true } } } };
  const guest = setup({ context: { permissions: ["tasks:create", "guest:restricted"], roles: ["standard-user"] } });
  guest.rows.push(saved);
  const before = guest.rows.length;
  for (const say of ["Continue my course", "Start the final test", "Lesson 2"]) {
    const reply = await guest.ask(say);
    assert.equal(reply.response, kls.studyText("en", "signUp"), say);
    assert.equal(reply.tutor, undefined, `${say}: no lesson or test is opened`);
  }
  assert.ok((await guest.ask("How do I take a course?")).response.endsWith(`\n\n${kls.studyText("en", "signUp")}`), "a guest asking how is told up front that lessons need an account");
  assert.equal(guest.rows.length, before, "nothing is saved for a guest");
  assert.equal(guest.asked.length, 0, "the tutor model is never asked for a guest");
  // an admin is never held back
  const admin = setup({ context: { permissions: ["guest:restricted"], roles: ["admin"] } });
  admin.rows.push(saved);
  assert.match((await admin.ask("Start the final test")).response, /^The final test for Farm Records/);
  // a signed-in learner goes straight in
  const member = setup({ context: { permissions: ["tasks:create"], roles: ["standard-user"] } });
  member.rows.push(saved);
  assert.match((await member.ask("Start the final test")).response, /^The final test for Farm Records/);
  // the sign-up sentence is in all 10 languages, each in its own words
  for (const [lang, words] of Object.entries(kls.TEXT)) assert.ok(words.signUp && (lang === "en" || words.signUp !== kls.TEXT.en.signUp), lang);
});
