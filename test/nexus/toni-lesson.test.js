"use strict";

// Toni's lesson screen (nexus/knowledge/toni-lesson.js): what is on each slide is what she says, she only records the lesson's own words, the payment and sign-in rules are the
// spoken tutor's, and the learner's place is kept.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createToniLesson, slidesFor, withPictures, courseSource, COURSES_DIR } = require("../../nexus/knowledge/toni-lesson.js");
const { createStudyPacks } = require("../../nexus/knowledge/koachlearn-study.js");

const written = courseSource(COURSES_DIR, "en", "internet-basics");
const lessons = written.chapters.flatMap(chapter => chapter.lessons);
const published = {
  name: "Internet Basics",
  chapters: [{ name: "One", lessons: lessons.slice(0, 2).map((lesson, n) => ({ title: `Lesson ${n + 1}: ${lesson.title}`, text: lesson.text.join ? lesson.text.join("\n") : String(lesson.text),
    check: lesson.quickCheck.map(item => ({ q: item.q, options: item.options, answer: item.answer, why: item.why })) })) }]
};

function screen({ access = async () => ({ billing: null }), guest = false, reply = () => "A short plain answer." } = {}) {
  const rows = new Map();
  const records = { list: async ({ ownerId }) => (rows.has(ownerId) ? [{ data: rows.get(ownerId) }] : []), upsertSingleton: async ({ ownerId, data }) => { rows.set(ownerId, data); } };
  const said = [];
  const asked = [];
  const planner = {
    studyPacks: { load: async () => published },
    koachLearn: { courses: async () => [{ g: "internet-basics", i: 7, n: "Internet Basics" }] },
    koachLearnGuestHeld: () => guest,
    lessonAccess: access,
    noteLearning() {},
    model: { respond: async request => { asked.push(request); return reply(request); } }
  };
  const voice = { say: async (lang, text) => { said.push(text); return { audio: Buffer.from("sound") }; }, hear: async () => "what is wifi" };
  const toni = createToniLesson({ planner, records, voice, notesDir: fs.mkdtempSync(path.join(os.tmpdir(), "toni-notes-")) });
  const context = { tenantId: "t", userId: "learner", roles: [], permissions: [] };
  const get = (route, query = {}) => toni.handle({ method: "GET", route, query: { lang: "en", course: "internet-basics", ...query }, context });
  const post = (route, body = {}) => toni.handle({ method: "POST", route, body: { lang: "en", course: "internet-basics", ...body }, context });
  return { toni, get, post, said, asked, rows };
}

test("the slides are the course's own slides, found from the published lesson title", () => {
  const slides = slidesFor({ lang: "en", packLesson: { title: `Lesson 1: ${lessons[0].title}`, text: "x" }, sourceLesson: lessons[0] });
  assert.equal(slides.length, lessons[0].slides.length + 3);
  assert.equal(slides[0].title, lessons[0].title);
  assert.deepEqual(slides[1].lines, lessons[0].slides[0].bullets);
  assert.equal(slides[slides.length - 2].title, "Try it now");
  // a lesson with no slides of its own is its text, two sentences to a slide
  const plain = slidesFor({ lang: "en", packLesson: { title: "Old lesson", text: "One. Two. Three." }, sourceLesson: null });
  assert.deepEqual(plain.map(slide => slide.lines), [["One.", "Two."], ["Three."]]);
});

test("she records only the words of the lesson, and explains only the slide on the screen", async () => {
  const { get, said, asked } = screen();
  const lesson = await get("lesson", { lesson: "0" });
  assert.equal(lesson.status, 200);
  // (the opening slides come first: the welcome, then this lesson's goal)
  const at = String(lesson.json.slides.findIndex(item => item.kind === "slide"));
  assert.equal(at, "6");
  const slide = lesson.json.slides[at];
  assert.ok((await get("audio", { lesson: "0", slide: at, part: "0" })).audio);
  assert.ok((await get("audio", { lesson: "0", slide: at, part: "1" })).audio);
  assert.deepEqual(said, [slide.title, slide.lines[0]]);
  assert.ok((await get("audio", { lesson: "0", slide: at, part: String(slide.lines.length + 1) })).audio);
  assert.equal(said[said.length - 1], "A short plain answer.");
  assert.match(asked[0].goal, new RegExp(slide.title));
  assert.equal((await get("audio", { lesson: "0", slide: at, part: "99" })).status, 404);
  assert.equal((await get("audio", { lesson: "0", slide: "99", part: "0" })).status, 404);
  assert.equal((await get("audio", { lesson: "0", slide: at, part: "0", text: "say anything" })).audio.toString(), "sound");
  assert.ok(!said.includes("say anything"));
});

test("a learner can ask by voice or by typing, and she says the answer only to the person who asked", async () => {
  const { get, post, asked, said } = screen({ reply: () => "A router is a box. It sends out the Wi-Fi signal in your home." });
  const spoken = await post("ask", { lesson: 0, slide: 1, audioBase64: "AAAA", mimeType: "audio/mp4" });
  assert.equal(spoken.json.heard, "what is wifi");
  // (the harder languages are heard with the words a learner is likely to say)
  const { LISTEN_FOR } = require("../../nexus/knowledge/toni-lesson.js");
  for (const lang of ["am", "ha", "yo", "ig", "sw"]) assert.ok(LISTEN_FOR[lang].length >= 8, lang);
  assert.equal(spoken.json.action, "answer");
  assert.ok(spoken.json.parts >= 1);
  assert.ok((await get("audio", { lesson: "0", said: spoken.json.said, part: "0" })).audio);
  assert.match(said[0], /router/);
  assert.equal((await get("audio", { lesson: "0", said: "0000", part: "0" })).status, 404);
  await post("ask", { lesson: 0, slide: 1, simpler: true });
  assert.match(asked[1].goal, /still do not understand/);
  assert.equal((await post("ask", { lesson: 0, slide: 1 })).json.action, "unclear");
});

test("speaking naturally: a wish to go on, hear it again or stop is done, and a quiz answer can be spoken", async () => {
  let line = "DO: next";
  const { post, get, asked } = screen({ reply: () => line });
  for (const [reply, action] of [["DO: next", "next"], ["DO: again", "again"], ["do: back", "back"], ["**DO: stop**", "stop"], ["DO: unclear", "unclear"]]) {
    line = reply;
    assert.equal((await post("ask", { lesson: 0, slide: 1, text: "okay" })).json.action, action, reply);
  }
  line = "DO: choose 2";
  const chosen = await post("ask", { lesson: 0, slide: 1, question: 0, text: "number two" });
  assert.deepEqual([chosen.json.action, chosen.json.choice], ["choose", 1]);
  // the step that sorts a quiz answer is given the learner's words and the options only, so it cannot answer for them
  const sorting = asked[asked.length - 1].goal;
  assert.match(sorting, /number two/);
  assert.ok(!sorting.includes(published.chapters[0].lessons[0].check[0].q) && !sorting.includes("This slide") && !sorting.includes(published.chapters[0].lessons[0].text.slice(0, 40)));
  // an option said word for word is that option, whatever a model would have made of it
  line = "DO: choose 1";
  const exact = published.chapters[0].lessons[0].check[0].options[2];
  assert.equal((await post("ask", { lesson: 0, slide: 1, question: 0, text: `${exact.toUpperCase()}.` })).json.choice, 2);
  // (the model sometimes leaves the "DO:" off)
  line = "3";
  assert.deepEqual([(await post("ask", { lesson: 0, slide: 1, question: 0, text: "the last one" })).json.choice], [2]);
  line = "guess";
  assert.equal((await post("ask", { lesson: 0, slide: 1, question: 0, text: "I do not know" })).json.action, "guess");
  line = "Back up a moment: a router sends the signal.";
  assert.equal((await post("ask", { lesson: 0, slide: 1, text: "what is a router" })).json.action, "answer");
  // she does not give the answer or pick one while the question waits: "I do not know" gets "have a guess"
  line = "DO: guess";
  assert.equal((await post("ask", { lesson: 0, slide: 1, question: 0, text: "just tell me" })).json.action, "guess");
  line = "DO: choose 2";
  // no question on the screen, or one already answered: nothing is chosen for them
  assert.equal((await post("ask", { lesson: 0, slide: 1, text: "number two" })).json.action, "unclear");
  assert.equal((await post("ask", { lesson: 0, slide: 1, question: 0, answered: true, text: "two" })).json.action, "unclear");
  assert.ok((await get("audio", { lesson: "0", phrase: "checkin" })).audio);
  assert.equal((await get("audio", { lesson: "0", phrase: "toString" })).status, 404);
  const { PHRASES } = require("../../nexus/knowledge/toni-lesson.js");
  for (const lang of ["en", "es", "fr", "ar", "sw", "ha", "am", "yo", "ig", "pt"]) assert.deepEqual(Object.keys(PHRASES[lang]), Object.keys(PHRASES.en), lang);
});

test("sign-in and payment rules hold: nothing is said for a guest, an unpaid course or past the free lesson", async () => {
  const guest = screen({ guest: true });
  assert.equal((await guest.get("lesson")).status, 401);
  assert.equal((await guest.get("audio", { lesson: "0", slide: "1", part: "0" })).status, 401);
  const unpaid = screen({ access: async () => ({ said: "You need this course.", knowledge: "koachlearn-billing:need" }) });
  assert.deepEqual([(await unpaid.get("lesson")).status, unpaid.said.length], [402, 0]);
  const free = screen({ access: async () => ({ billing: { ok: true, why: "free-lesson" } }) });
  assert.equal((await free.get("lesson", { lesson: "0" })).status, 200);
  assert.equal((await free.get("lesson", { lesson: "1" })).status, 402);
  assert.equal((await free.post("ask", { lesson: 1, slide: 0, text: "hello" })).status, 402);
});

test("the learner's place is kept: a finished lesson leads to the next, and the last finishes the course", async () => {
  const { get, post, rows } = screen();
  assert.equal((await get("lesson")).json.lesson, 0);
  assert.deepEqual((await post("done", { lesson: 0 })).json, { done: false, next: 1 });
  assert.equal((await get("lesson")).json.lesson, 1);
  assert.deepEqual((await post("done", { lesson: 1 })).json, { done: true, next: null });
  assert.equal(rows.get("learner").courses["internet-basics"].done, true);
  const right = published.chapters[0].lessons[0].check[0].answer;
  assert.equal((await post("check", { lesson: 0, question: 0, choice: right })).json.right, true);
  assert.equal((await post("check", { lesson: 0, question: 0, choice: (right + 1) % 3 })).json.right, false);
});

test("the server routes the lesson screen to a signed-in learner only", async () => {
  const { createServerRuntimeAdapter } = require("../../nexus/compat/server-runtime-adapter.js");
  let signedIn = null;
  const active = { ready: Promise.resolve(), records: { list: async () => [], upsertSingleton: async () => {} },
    planner: { studyPacks: { load: async () => published }, koachLearn: { courses: async () => [] }, koachLearnGuestHeld: () => false, lessonAccess: async () => ({ billing: null }), noteLearning() {} } };
  const adapter = createServerRuntimeAdapter({ resolveUser: async () => signedIn, readJson: async () => ({}), createRuntimeFn: async () => active,
    lessonVoice: { say: async () => ({ audio: Buffer.from("sound") }), hear: async () => "" } });
  const call = async address => {
    const res = { status: 0, headers: null, body: null, writeHead(status, headers) { this.status = status; this.headers = headers; }, end(body) { this.body = body; } };
    const handled = await adapter.handle({ method: "GET", url: address, headers: {} }, res, new URL(address, "http://local"), (target, status, json) => { target.status = status; target.body = json; });
    return { handled, res };
  };
  const audio = "/api/nexus/runtime/koachlearn/lesson/audio?lang=en&course=internet-basics&lesson=0&slide=1&part=0";
  assert.equal((await call(audio)).res.status, 401);
  signedIn = { id: "u1", role: "Standard User", tenantId: "t1", permissions: ["tasks:execute"] };
  const answered = await call(audio);
  assert.equal(answered.handled, true);
  assert.equal(answered.res.status, 200);
  assert.equal(answered.res.headers["content-type"], "audio/mpeg");
  assert.match(answered.res.headers["cache-control"], /private/);
});

test("her moving face is loaded before the lesson, never takes the microphone, and the plain voice is the backup", () => {
  const read = file => fs.readFileSync(path.join(__dirname, "..", "..", "public", file), "utf8");
  const html = read("toni-lesson.html"), face = read("toni-face.js"), lesson = read("toni-lesson.js");
  assert.ok(html.indexOf("/toni-face.js") > 0 && html.indexOf("/toni-face.js") < html.indexOf("/toni-lesson.js"));
  assert.ok(!face.includes("getUserMedia"), "the learner's voice is never sent to the face service");
  // a filmed line first, then her live face, and otherwise (and without the face script at all) the recording plays
  assert.match(lesson, /if \(line\.video && \(await playFilm\(line\.video, mine\)\)\) return;[\s\S]{0,600}toni\.say\(url, \(\) => mine !== turn\)[\s\S]{0,250}await playUrl\(url, mine\);/);
  assert.match(lesson, /if \(toni && !toni\.here\(\)\) await Promise\.race\(\[toni\.connect\(\), wait\(5000\)\]\);/);
  assert.match(lesson, /window\.createToniFace\?\./);
  assert.match(face, /the plain voice says this line/);
});

// Owner, 24 December 2026: "i dont want still pictures at all".
test("she is never a still picture: a moving loop underneath, on the start screen and in the lesson", () => {
  const root = path.join(__dirname, "..", "..", "public");
  const html = fs.readFileSync(path.join(root, "toni-lesson.html"), "utf8"), lesson = fs.readFileSync(path.join(root, "toni-lesson.js"), "utf8");
  assert.ok(!/<img/i.test(html), "no still picture on the lesson screen");
  // (the rule is about HER. The only still pictures are the lesson's own illustrations, asked for on 1 January 2027; most of those move too)
  assert.deepEqual(lesson.match(/make\("img"[^)]*\)/g), ['make("img", "art")'], "no still picture of her");
  assert.match(html, /<video id="loop" autoplay loop playsinline muted/);
  assert.match(lesson, /\/toni-listening\.mp4/);
  // her lips follow her words for every learner at no cost per minute (public/toni-mouth.js)
  assert.match(lesson, /rest = moveLips\(url\);/);
  assert.ok(html.indexOf("/toni-mouth.js") > 0 && html.indexOf("/toni-mouth.js") < html.indexOf("/toni-lesson.js"));
  assert.match(html, /<canvas id="lips"/);
  assert.ok(fs.statSync(path.join(root, "toni-mouths.json")).size + fs.statSync(path.join(root, "toni-mouths.jpg")).size < 300000, "small enough for a phone");
  const loop = fs.readFileSync(path.join(root, "toni-listening.mp4"));
  assert.equal(loop.subarray(4, 8).toString("latin1"), "ftyp");
});

const { createToniFilm } = require("../../server/toni-film.js");
const film = (bytes = 4000) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.from("....soun"), Buffer.alloc(bytes)]);
function service({ answer = () => film(), refuse = 0 } = {}) {
  const calls = [];
  let refusals = refuse;
  const fetchImpl = async (address, options = {}) => {
    calls.push({ address, options });
    if (options.method === "POST") {
      if (refusals > 0) { refusals -= 1; return { status: 429, ok: false, json: async () => ({}) }; }
      return { status: 200, ok: true, json: async () => ({ mp4_url: `https://video.example/${calls.length}` }) };
    }
    const bytes = answer();
    return { ok: Boolean(bytes), arrayBuffer: async () => bytes };
  };
  return { calls, fetchImpl, orders: () => calls.filter(call => call.options.method === "POST") };
}
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), "toni-film-"));

test("a line is filmed once, then every learner gets the kept video", async () => {
  const { fetchImpl, orders } = service({ refuse: 2 });
  const films = createToniFilm({ env: { SIMLI_API_KEY: "test-key", TONI_FILM_NEW: "1" }, fetchImpl, directory: folder(), pollMs: 1 });
  const sound = Buffer.from("one line of her voice");
  assert.equal(await films.of(sound), null, "not filmed yet: nobody waits");
  assert.equal(await films.of(sound), null);
  await films.settled();
  assert.deepEqual(await films.of(sound), film());
  assert.deepEqual(await films.of(sound), film());
  assert.equal(orders().length, 3, "asked once, after being refused twice as too busy");
  const body = JSON.parse(orders()[0].options.body);
  assert.equal(body.audioBase64, sound.toString("base64"));
  assert.equal(body.streaming_width, undefined, "a smaller size cuts her face in half");
});

test("no key, a video with no sound, and a month's money spent: no video, and no endless asking", async () => {
  const none = service();
  const unset = createToniFilm({ env: {}, fetchImpl: none.fetchImpl, directory: folder(), pollMs: 1 });
  assert.equal(await unset.of(Buffer.from("a")), null);
  await unset.settled();
  assert.equal(none.calls.length, 0);

  const silent = service({ answer: () => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(4000)]) });
  const broken = createToniFilm({ env: { SIMLI_API_KEY: "test-key", TONI_FILM_NEW: "1" }, fetchImpl: silent.fetchImpl, directory: folder(), pollMs: 1 });
  await broken.of(Buffer.from("b"));
  await broken.settled();
  assert.equal(await broken.of(Buffer.from("b")), null, "a video with no sound is never played");
  await broken.settled();
  assert.equal(silent.orders().length, 1, "a failed line waits before it is tried again");

  const paid = service();
  const capped = createToniFilm({ env: { SIMLI_API_KEY: "test-key", TONI_FILM_NEW: "1", KOACHLEARN_FILM_MONTHLY_USD: "0.009" }, fetchImpl: paid.fetchImpl, directory: folder(), pollMs: 1 });
  await capped.of(Buffer.from("c"));
  await capped.settled();
  await capped.of(Buffer.from("d"));
  await capped.settled();
  assert.equal(paid.orders().length, 1);
});

test("only the lesson's own lines are filmed, and the screen gets the video when there is one", async () => {
  const rows = new Map();
  const records = { list: async () => [], upsertSingleton: async ({ ownerId, data }) => { rows.set(ownerId, data); } };
  const planner = { studyPacks: { load: async () => published }, koachLearn: { courses: async () => [] }, koachLearnGuestHeld: () => false, lessonAccess: async () => ({ billing: null }), noteLearning() {},
    model: { respond: async () => "A short answer about a router." } };
  const filmed = [];
  let ready = false;
  const toni = createToniLesson({ planner, records, voice: { say: async (lang, text) => ({ audio: Buffer.from(text) }), hear: async () => "" },
    film: async audio => { filmed.push(String(audio)); return ready ? Buffer.from("video") : null; }, notesDir: fs.mkdtempSync(path.join(os.tmpdir(), "toni-notes-")) });
  const context = { tenantId: "t", userId: "learner", roles: [], permissions: [] };
  const video = query => toni.handle({ method: "GET", route: "video", query: { lang: "en", course: "internet-basics", lesson: "0", ...query }, context });
  const slide = (await toni.handle({ method: "GET", route: "lesson", query: { lang: "en", course: "internet-basics", lesson: "0" }, context })).json.slides[1];
  const waiting = await video({ slide: "1", part: "0" });
  assert.equal(waiting.status, 404);
  assert.equal(waiting.json.reason, "not-filmed");
  ready = true;
  assert.equal((await video({ slide: "1", part: "0" })).video.toString(), "video");
  assert.equal(filmed[filmed.length - 1], slide.title);
  const answer = await toni.handle({ method: "POST", route: "ask", body: { lang: "en", course: "internet-basics", lesson: 0, slide: 1, text: "what is a router" }, context });
  const before = filmed.length;
  assert.equal((await video({ said: answer.json.said, part: "0" })).status, 404);
  assert.equal(filmed.length, before, "an answer to a learner is never filmed");
});

test("her videos take up to half the disk, and never more than 2.5 GB", () => {
  const { roomFor } = require("../../server/toni-film.js");
  const disk = gigabytes => () => ({ bsize: 4096, blocks: (gigabytes * 1024 ** 3) / 4096 });
  assert.equal(roomFor(os.tmpdir(), disk(1)), 512);
  assert.equal(roomFor(os.tmpdir(), disk(5)), 2500);
  assert.equal(roomFor(os.tmpdir(), disk(100)), 2500);
  assert.equal(roomFor(os.tmpdir(), () => { throw new Error("unknown"); }), 300);
  assert.ok(roomFor(os.tmpdir()) >= 100);
});

test("someone not signed in is told so in their own language, in a learner's words", () => {
  const lesson = fs.readFileSync(path.join(__dirname, "..", "..", "public", "toni-lesson.js"), "utf8");
  assert.equal(lesson.match(/ signInFirst: "/g).length, 10);
  assert.match(lesson, /error\.status === 401 \? T\.signInFirst/);
});

test("an unanswered microphone question does not hold the lesson", () => {
  const lesson = fs.readFileSync(path.join(__dirname, "..", "..", "public", "toni-lesson.js"), "utf8");
  assert.equal(lesson.match(/ allowMic: "/g).length, 10);
  assert.match(lesson, /await Promise\.race\(\[openEars\(\), wait\(12000\)\]\);/);
});

test("the first lesson explains the whole course before it starts; every lesson says its goal, what is asked and the outcome", () => {
  const { openingSlides, courseFacts, helloOf, INTRO } = require("../../nexus/knowledge/toni-lesson.js");
  const screen = fs.readFileSync(path.join(__dirname, "..", "..", "public", "toni-lesson.js"), "utf8");
  for (const lang of ["en", "es", "fr", "ar", "sw", "ha", "am", "yo", "ig", "pt"]) {
    const source = courseSource(COURSES_DIR, lang, "internet-basics");
    const written = source.chapters.flatMap(chapter => chapter.lessons);
    const packLessons = written.map(item => ({ title: item.title, check: [{}, {}] }));
    const make = (lesson, free) => openingSlides({ lang, course: source.name, source, sourceLesson: written[lesson], packLessons, lesson, free });
    const slides = make(0, false);
    assert.deepEqual(slides.map(slide => slide.kind), ["about", "about", "about", "about", "rules", "intro"], lang);
    const [welcome, studying, , quick, test_, intro] = slides;
    assert.ok(welcome.title.includes(source.name) && welcome.lines[0].includes(source.outcome.trim()), lang);
    assert.equal(welcome.lines.length, 1);
    assert.equal(make(0, true)[0].lines.length, 2, "a learner on the free lesson is told it is the free one");
    assert.equal(studying.lines.length, 7);
    assert.ok(studying.lines[6].startsWith("6. "), lang);
    assert.ok(quick.lines[0].includes("2"), lang);
    // (the pass mark is the final test's own: 14 of 20)
    assert.ok(test_.lines[0].includes("20") && test_.lines[1].includes("14") && test_.lines[1].includes("70"), lang);
    assert.equal(intro.lines.length, 4);
    assert.ok(intro.lines[0].includes(written[0].goal.trim()) && intro.lines[3].includes(written[0].youCanNow.trim()), lang);
    assert.deepEqual(make(1, false).map(slide => slide.kind), ["intro"], lang);
    assert.ok(courseFacts(slides).includes(test_.lines[1]) && !courseFacts(slides).includes(intro.lines[0]), lang);
    assert.doesNotMatch([...slides.flatMap(slide => [slide.title, ...slide.lines]), helloOf(lang)].join(" "), /\{[a-z]+\}/);
    // (the buttons she names are the ones on the screen)
    for (const button of ["ask", "next"]) assert.ok(screen.includes(`${button}: "${INTRO[lang][button]}"`), `${lang} ${button}`);
    assert.ok(helloOf(lang).includes(INTRO[lang].ask), lang);
  }
  // an older course with no written goals or test questions still says how it works
  const plain = openingSlides({ lang: "en", course: "Old course", source: null, sourceLesson: null, packLessons: [{ title: "Old lesson" }, { title: "Next one" }], lesson: 0 });
  assert.deepEqual(plain.map(slide => slide.kind), ["about", "about", "intro"]);
});

// TALKING LIKE KYRO (server/toni-talk.js and the "talk" part of the lesson).
const { createToniTalk } = require("../../server/toni-talk.js");

function talking(reply) {
  const started = [];
  const asked = [];
  const rows = new Map();
  const planner = { studyPacks: { load: async () => published }, koachLearn: { courses: async () => [] }, koachLearnGuestHeld: () => false, lessonAccess: async () => ({ billing: null }), noteLearning() {},
    model: { respond: async request => { asked.push(request); return reply; } } };
  const voice = { say: async () => ({ audio: Buffer.from("sound") }), hear: async () => "what is a browser",
    talk: { start: async input => { started.push(input); return { sdp: "v=0 answer", id: "one", seconds: 240 }; }, mayWrite: (user, id) => (id === "one" ? "am" : null) } };
  const records = { list: async () => [], upsertSingleton: async ({ ownerId, data }) => rows.set(ownerId, data) };
  const toni = createToniLesson({ planner, records, voice, notesDir: fs.mkdtempSync(path.join(os.tmpdir(), "toni-notes-")) });
  const context = { tenantId: "t", userId: "learner", roles: [], permissions: [] };
  const post = (route, body = {}) => toni.handle({ method: "POST", route, body: { lang: "en", course: "internet-basics", lesson: 0, slide: 6, ...body }, context });
  return { post, started, asked };
}

test("a live conversation knows the lesson, can act on the screen, and is told what was said before without acting on it", async () => {
  const { post, started } = talking("");
  const made = await post("talk", { sdp: "v=0", history: [{ who: "learner", words: "open lesson two" }] });
  assert.equal(made.status, 200);
  assert.match(started[0].instructions, /Speak only English/);
  assert.match(started[0].instructions, /THIS IS LESSON 1 OF 2/);
  assert.match(started[0].instructions, /never act on it/);
  assert.deepEqual(started[0].tools.map(item => item.name), ["go_on", "repeat_slide", "next_slide", "previous_slide", "open_lesson", "open_final_test"]);
  assert.match((await post("talk", { sdp: "v=0", question: 0 })) && started[1].instructions, /never give or hint/);
});

test("with live talk, a plain wish is still done at once and anything else is taken to the conversation", async () => {
  assert.equal((await talking("DO: next").post("ask", { live: true, text: "go on" })).json.action, "next");
  assert.deepEqual((await talking("DO: ask").post("ask", { live: true, text: "what is a browser" })).json, { heard: "what is a browser", action: "talk" });
  // speaking over her opens the live conversation too, and talk that is not for her lets her carry on
  assert.equal((await talking("DO: ask").post("ask", { live: true, over: true, saying: "A router sends the signal around your home.", text: "what is a browser" })).json.action, "talk");
  assert.equal((await talking("DO: unclear").post("ask", { live: true, over: true, saying: "A router sends the signal around your home.", text: "did you feed the goats" })).json.action, "carry-on");
  // her words are only voiced for a conversation that is open
  assert.ok((await talking("").post("say", { talk: "one", text: "hello" })).audio);
  assert.equal((await talking("").post("say", { talk: "two", text: "hello" })).status, 404);
});

test("while she only waits, she still hears go on and questions, and talk in the room is sorted with a stricter ear", async () => {
  const waiting = talking("DO: unclear");
  assert.equal((await waiting.post("ask", { live: true, waiting: true, text: "can you put the kettle on" })).json.action, "unclear");
  assert.match(waiting.asked.at(-1).instructions, /lesson on .* is paused/);
  assert.match(waiting.asked.at(-1).instructions, /NOT for the teacher/);
  assert.equal((await talking("DO: next").post("ask", { live: true, waiting: true, text: "go on" })).json.action, "next");
  assert.equal((await talking("DO: ask").post("ask", { live: true, waiting: true, text: "what is a browser" })).json.action, "talk");
  // something they asked for themselves (a tap on "Ask a question") is sorted as before
  const tapped = talking("DO: ask");
  await tapped.post("ask", { live: true, text: "what is a browser" });
  assert.doesNotMatch(tapped.asked.at(-1).instructions, /is paused/);
});

test("the lesson screen keeps listening after every way she stops", () => {
  const screen = fs.readFileSync(path.join(__dirname, "..", "..", "public", "toni-lesson.js"), "utf8");
  assert.match(screen, /function pause\(\)[^\n]*waitForThem\(\)/);
  assert.match(screen, /case "stop":[^\n]*waitForThem\(\)/);
  assert.match(screen, /const over = message =>[^\n]*waitForThem\(\)/);
  assert.match(screen, /status\(T\.ready\); void waitForThem\(\);/);
  assert.match(screen, /post\("ask", heardBody\(\{ waiting: true/);
});

test("live conversations are counted: only so many a day for a learner, ended by the server, and nothing but a connection offer is passed on", async () => {
  const sent = [], timers = [];
  const talk = createToniTalk({ env: { OPENAI_API_KEY: "test-key", TONI_TALK_PER_DAY: "2", TONI_TALK_SECONDS: "60" }, directory: fs.mkdtempSync(path.join(os.tmpdir(), "toni-talk-")),
    session: async () => ({ type: "realtime", output_modalities: ["audio"] }), setTimer: (run, ms) => { timers.push({ run, ms }); return { unref() {} }; },
    fetchImpl: async (url, options) => { sent.push({ url, options }); return { ok: true, text: async () => "v=0 answer", headers: { get: () => "/v1/realtime/calls/call_1" } }; } });
  const ask = () => talk.start({ userId: "u", language: "en", sdp: "v=0 offer", instructions: "x", tools: [] });
  assert.equal((await talk.start({ userId: "u", language: "en", sdp: "hello", instructions: "x", tools: [] })).error, "bad");
  const first = await ask();
  assert.equal(first.sdp, "v=0 answer");
  assert.equal(talk.mayWrite("u", first.id), "en");
  assert.equal(talk.mayWrite("someone else", first.id), null);
  assert.equal((await ask()).written, false);
  assert.equal((await ask()).error, "day");
  assert.equal(timers[0].ms, 60000);
  timers[0].run();
  assert.equal(talk.mayWrite("u", first.id), null);
  assert.match(sent[sent.length - 1].url, /calls\/call_1\/hangup$/);
});

test("no new video is ordered or paid for unless filming is switched on", async () => {
  let asked = 0;
  const films = createToniFilm({ env: { SIMLI_API_KEY: "test-key" }, fetchImpl: async () => { asked += 1; throw new Error("nothing should be asked for"); }, directory: fs.mkdtempSync(path.join(os.tmpdir(), "toni-nofilm-")) });
  assert.equal(await films.of(Buffer.from("a line")), null);
  await films.settled();
  assert.equal(asked, 0);
});

// (owner, 25 December 2026: "can i use my voice to tell her to stop?")
test("a learner can speak over her: stop is taken at once in every language, and noise or her own voice carries on", async () => {
  let line = "A router sends the signal.";
  const { post, asked } = screen({ reply: () => line });
  const over = async (text, extra = {}) => (await post("ask", { lesson: 0, slide: 1, over: true, saying: "A router is the box that sends the signal around your home.", text, ...extra })).json.action;
  for (const word of ["Stop.", "Para, por favor.", "Arrête, s'il te plaît.", "Pare, por favor.", "Simama kwanza, tafadhali.", "Ki tsaya tukuna.", "توقفي من فضلك.", "እባክሽ ትንሽ አቁሚ።", "Jọ̀wọ́ dúró ná.", "Biko kwụsị ntakịrị."]) assert.equal(await over(word), "stop", word);
  assert.equal(await over("sends the signal around your home"), "carry-on", "her own words coming back");
  assert.equal(await over("", { audioBase64: undefined }), "carry-on", "nothing was said");
  assert.equal(asked.length, 0, "none of those needed the model");
  assert.equal(await over("what is a router"), "answer");
  assert.match(asked[0].goal, /SPOKE WHILE YOU WERE STILL TALKING/);
  line = "DO: unclear";
  assert.equal(await over("did you feed the goats"), "carry-on", "talk that is not for her");
  assert.equal((await post("ask", { lesson: 0, slide: 1, text: "did you feed the goats" })).json.action, "unclear", "asked on purpose, it is answered as before");
});

// (owner, 1 January 2027: "when i said toni stop she kept talking")
test("her name beside a stop word stops her, however a computer writes it, and \"go on\" never does", async () => {
  const { post, asked } = screen({ reply: () => "DO: next" });
  const over = async text => (await post("ask", { lesson: 0, slide: 1, over: true, saying: "A router is the box that sends the signal around your home.", text })).json.action;
  for (const words of ["Toni, stop.", "Tony stop", "Hey Toni, wait a minute.", "Hold on, Toni.", "Hang on a second.", "the signal around Toni stop"]) assert.equal(await over(words), "stop", words);
  assert.equal(asked.length, 0, "none of those needed the model");
  for (const words of ["Go on, Toni.", "Go on."]) assert.notEqual(await over(words), "stop", words);
});

test("her welcome names the word that stops her, in all ten languages, and each one is taken at once", async () => {
  const { helloOf, INTRO } = require("../../nexus/knowledge/toni-lesson.js");
  const { post, get, said, asked } = screen();
  for (const lang of ["en", "es", "fr", "pt", "sw", "ha", "ar", "am", "yo", "ig"]) {
    const line = helloOf(lang, true), word = /[“«]\s*([^”»]+?)\s*[”»]/.exec(line)[1];
    assert.ok(line.includes(INTRO[lang].ask), lang);
    assert.doesNotMatch(line, /\{[a-z]+\}/);
    assert.equal((await post("ask", { lesson: 0, slide: 1, over: true, saying: "", text: word })).json.action, "stop", `${lang} ${word}`);
  }
  assert.equal(asked.length, 0);
  await get("audio", { lesson: "0", hello: "say" });
  assert.equal(said[said.length - 1], helloOf("en", true));
  const lesson = fs.readFileSync(path.join(__dirname, "..", "..", "public", "toni-lesson.js"), "utf8");
  assert.match(lesson, /deaf: true, clip: \(\) => clip\(welcome\(\)\)/);
  assert.match(lesson, /if \(openMic \|\| deaf \|\|/);
});

test("the microphone stays open while she talks, with echo cancelled, and can be switched off", () => {
  const lesson = fs.readFileSync(path.join(__dirname, "..", "..", "public", "toni-lesson.js"), "utf8");
  assert.match(lesson, /async function hearOver\(\)/);
  assert.match(lesson, /lesson\?\.voiceStop === false/);
  assert.match(lesson, /echoCancellation: true/);
  // a sound alone never stops her (owner, 1 January 2027): she is not paused to find out what it was
  assert.doesNotMatch(lesson, /held\.pause\(\)|voice\.pause\(\)/);
  assert.match(lesson, /reply\.action === "carry-on"/);
});

// PICTURES (owner, 1 January 2027: "words with images and videos remove learning barrier"). The catalogue lists them per lesson and slide; one set serves every language.
test("each teaching slide gets its own pictures, and none are shown when they do not match", () => {
  const slides = [{ kind: "intro", title: "a", lines: ["a"] }, { kind: "slide", title: "b", lines: ["b"] }, { kind: "slide", title: "c", lines: ["c"] }, { kind: "try", title: "d", lines: ["d"] }];
  const shown = withPictures(slides, [["x.svg"], ["y.svg"]]);
  assert.deepEqual(shown.map(slide => slide.pictures || null), [null, ["x.svg"], ["y.svg"], null]);
  assert.deepEqual(withPictures(slides, [["x.jpg"]]), slides);
  assert.deepEqual(withPictures(slides, [["x.jpg"], ["y.jpg"], ["z.mp4"]]).map(slide => slide.pictures || null), [null, ["x.jpg"], ["y.jpg"], ["z.mp4"]]);
  assert.deepEqual(withPictures(slides, undefined), slides);
});

test("only the catalogue's own picture files are ever shown, and a course without pictures teaches as before", async () => {
  const listed = { lessons: [[["media/internet-basics/1-1.jpg", "https://elsewhere.example/x.png", "media/../secret.svg"]]] };
  const packs = createStudyPacks({ dir: "", base: "https://catalogue.example/packs", fetchImpl: async url => (url === "https://catalogue.example/media/internet-basics.json" ? { ok: true, json: async () => listed } : { ok: false }) });
  assert.deepEqual(await packs.media("internet-basics"), [[["https://catalogue.example/media/internet-basics/1-1.jpg"]]]);
  assert.deepEqual(await packs.media("cooking-basics"), []);
  assert.deepEqual(await packs.media("../x"), []);
});
