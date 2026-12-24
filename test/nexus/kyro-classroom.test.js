"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const classroom = require("../../public/kyro-classroom.js");

// The classroom inside a Koach Learn page (owner, 22 December 2026: "cut the tutor box down to a simple classroom. reduce all confusion").

const root = path.resolve(__dirname, "..", "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const LANGUAGES = ["en", "es", "fr", "pt", "sw", "ha", "yo", "ig", "ar", "am"];

test("every button and line of the classroom is in all ten languages", () => {
  const keys = Object.keys(classroom.WORDS.en).sort();
  for (const lang of LANGUAGES) {
    assert.deepEqual(Object.keys(classroom.words(lang)).sort(), keys, lang);
    for (const key of keys) {
      assert.ok(classroom.words(lang)[key].trim(), `${lang}.${key}`);
      if (lang !== "en") assert.notEqual(classroom.words(lang)[key], classroom.WORDS.en[key], `${lang}.${key} is still English`);
    }
  }
  assert.equal(classroom.words("zz"), classroom.WORDS.en);
});

test("the lesson comes from the Koach Learn link, and is remembered for a reload", () => {
  assert.deepEqual(classroom.lessonAsked("?study=ar:internet-basics"), { lang: "ar", slug: "internet-basics" });
  assert.deepEqual(classroom.lessonAsked("", "en:internet-basics"), { lang: "en", slug: "internet-basics" });
  assert.deepEqual(classroom.lessonAsked("?study=<script>", ""), null);
  assert.equal(classroom.lessonAsked(""), null);
  assert.equal(classroom.openCommand({ lang: "es", slug: "internet-basics" }), "Study course internet-basics es");
});

test("a quick-check question gets big number buttons, and a list of steps does not", () => {
  assert.deepEqual(classroom.answerNumbers("Quick check: what is the internet? 1) A network 2) A phone 3) A game"), [1, 2, 3]);
  assert.deepEqual(classroom.answerNumbers("Which one is the web?\n1. Pages you visit\n2. The cable"), [1, 2]);
  assert.deepEqual(classroom.answerNumbers("ما هو الإنترنت؟ ١) شبكة ٢) هاتف"), [1, 2]);
  assert.deepEqual(classroom.answerNumbers("Do this: 1. Open settings. 2. Tap Wi-Fi. Ready?"), []);
  assert.deepEqual(classroom.answerNumbers("The internet links computers. It costs 1.5 dollars."), []);
});

test("Kyro opened by itself is not turned into a classroom", () => {
  const added = [];
  const page = { location: { search: "?study=en:internet-basics" }, sessionStorage: { getItem: () => null, setItem: () => added.push("kept") }, document: {} };
  page.parent = page; // (not inside another page)
  assert.equal(classroom.install(page), false);
  assert.equal(classroom.install({ parent: {}, location: { search: "" }, sessionStorage: page.sessionStorage, document: {} }), false, "framed without a lesson");
  assert.deepEqual(added, []);
});

test("the classroom loads before the app and works without a signal", () => {
  const html = read("public/index.html");
  const at = html.indexOf("/kyro-classroom.js?v=");
  assert.ok(at > 0 && at < html.indexOf("</head>"), "read in the head, before app.js tidies the address");
  const asked = html.match(/\/kyro-classroom\.js\?v=[\w-]+/)[0];
  assert.ok(read("public/sw.js").includes(asked), "the offline copy holds the same version");
});

test("the teacher's picture is served as a picture, kept for offline use, labelled as AI, and rings while Kyro talks", () => {
  const own = read("public/kyro-classroom.js");
  const asked = own.match(/"(\/kyro-teacher\.webp\?v=\d+)"/)[1];
  assert.ok(read("public/sw.js").includes(asked), "the offline copy holds the same picture");
  const picture = fs.readFileSync(path.join(root, "public", "kyro-teacher.webp"));
  assert.equal(picture.subarray(8, 12).toString(), "WEBP");
  assert.ok(picture.length < 60_000, "small enough for a learner's phone data");
  assert.match(read("server.js"), /"\.webp": "image\/webp"/);
  for (const lang of LANGUAGES) assert.match(classroom.words(lang).teacher, /AI|IA|ذكاء|ኤአይ/, lang);
  assert.match(read("public/app.js"), /function kyroIsSpeaking\(/);
  assert.ok(own.includes("kyroIsSpeaking"));
  assert.match(own, /\$\{TEACHER_NAME\} · \$\{T\.teacher\}/, "her name sits beside the words that say this is an AI teacher");
});

test("inside a lesson, the talk button and the voice follow the lesson's language, not the account's", () => {
  // (seen 23 December: an Arabic lesson with an English talk button under it)
  const app = read("public/app.js").replace(/\r\n/g, "\n");
  const cut = name => app.match(new RegExp(`function ${name}\\([^\\n]*\\{\\n[\\s\\S]*?\\n\\}`))[0];
  const run = new Function("window", "data", "localStorage", "canonicalLanguageCode", `${cut("classroomLanguage")}\n${cut("languageCode")}\n${cut("voiceLanguageCode")}\nreturn [languageCode(), voiceLanguageCode()];`);
  const same = value => value;
  const account = [{ user: { language: "en" } }, { getItem: () => "en" }, same];
  assert.deepEqual(run({ kyroClassroomLanguage: "ar" }, ...account), ["ar", "ar"]);
  assert.deepEqual(run({}, ...account), ["en", "en"], "outside the classroom the account's language stands");
  assert.match(read("public/kyro-classroom.js"), /win\.kyroClassroomLanguage = lesson\.lang;/);
  // every line the talk button can show is in all the languages
  const shell = require("../../public/kyro-shell-words.js");
  for (const lang of LANGUAGES.filter(code => code !== "en")) {
    for (const line of ["Tap to talk to Kyro", "Kyro is listening", "Kyro can't hear you. Tap to reconnect", "Allow the microphone to talk to Kyro", "Connecting…"]) assert.ok(shell[lang]?.[line], `${lang}: ${line}`);
  }
});

test("in a lesson the talk button says the teacher's name in every language; everywhere else it says Kyro", () => {
  const app = read("public/app.js").replace(/\r\n/g, "\n");
  const rename = new Function("window", `${app.match(/function nameOfWhoIsListening\([\s\S]*?\n\}/)[0]}\nreturn nameOfWhoIsListening;`);
  const shell = require("../../public/kyro-shell-words.js");
  for (const lang of LANGUAGES.filter(code => code !== "en")) {
    for (const line of ["Tap to talk to Kyro", "Kyro is listening", "Kyro can't hear you. Tap to reconnect", "Allow the microphone to talk to Kyro"]) {
      const shown = rename({ kyroClassroomTeacher: "Toni" })(shell[lang][line]);
      assert.ok(shown.includes("Toni") && !shown.includes("Kyro"), `${lang}: ${line}`);
    }
  }
  assert.equal(rename({})("Tap to talk to Kyro"), "Tap to talk to Kyro");
  assert.match(read("public/kyro-classroom.js"), /win\.kyroClassroomTeacher = TEACHER_NAME;/);
});

test("the classroom uses the page's own lesson, voice and microphone", () => {
  const app = read("public/app.js");
  const own = read("public/kyro-classroom.js");
  for (const name of ["handleNexusUnifiedBrainRuntimeCommand", "realtimeVoiceActive", "kyroSpeakPageLine"]) {
    assert.match(app, new RegExp(`function ${name}\\(`), name);
    assert.ok(own.includes(name), name);
  }
  for (const mark of ["data-kyro-tutor-box", "data-kyro-test-answer", "data-kyro-certificate", "data-kyro-lesson-media", "data-kyro-slide-next"]) assert.ok(app.includes(mark), mark);
  assert.ok(read("public/index.html").includes("nexusPermanentMicrophoneBtn"));
});

test("in a lesson the voice goes by the teacher's name and says it is an AI; everywhere else it is Kyro", () => {
  const server = read("server.js").replace(/\r\n/g, "\n");
  const lesson = new Function(`${server.match(/function lessonTeacherInstructions\([\s\S]*?\n\}/)[0]}\nreturn lessonTeacherInstructions;`)();
  const said = lesson("You are Kyro, the live voice companion inside AgriNexus. If asked your name, say Kyro.");
  assert.ok(!said.includes("Kyro"));
  assert.match(said, /You are Toni, the AI teacher for this Koach Learn lesson/);
  assert.match(said, /say you are Toni, their AI teacher/);
  assert.match(said, /You are an AI, not a real person/);
  assert.match(server, /inLesson: body\.lesson === true/, "the page only says yes or no; it cannot choose the name");
  assert.match(server, /openAiAgentsRealtimeClientConfig\(user, language, process\.env, inLesson\)/, "the browser is given the same instructions");
  assert.match(read("public/app.js"), /lesson: Boolean\(typeof window !== "undefined" && window\.kyroClassroomTeacher\)/);
});

test("in a lesson she opens by saying her name and that she is an AI teacher, and every step is short", () => {
  const study = require("../../nexus/knowledge/koachlearn-study.js");
  const pack = { name: "Sample course", chapters: [{ name: "One", lessons: [{ title: "First", text: "A short lesson.", check: [] }] }] };
  const opening = study.studyGoal({ pack, index: 0, said: "start", first: true, intro: true, languageName: "English", teacher: "Toni" });
  assert.match(opening, /do not greet or introduce yourself/);
  assert.equal(study.teacherOpening("en", "Toni"), 'Hi, I\'m Toni, your AI teacher. I can make mistakes. Say "stop" at any time.');
  // every language has its own greeting, and the stop word in it is one the lesson hears
  const stops = { en: "stop", es: "para", fr: "arrête", pt: "parar", sw: "acha", ha: "tsaya", ar: "توقف", am: "አቁም", yo: "dúró", ig: "kwụsị" };
  for (const [lang, word] of Object.entries(stops)) {
    const line = study.teacherOpening(lang, "Toni");
    assert.ok(line.includes("Toni") && line.includes(word), lang);
    if (lang !== "en") assert.notEqual(line, study.teacherOpening("en", "Toni"), lang);
    assert.equal(study.isStudyStop(word), true, lang);
  }
  assert.doesNotMatch(opening, /saying you are an AI tutor/, "one opening, not two");
  const rules = study.studyInstructions("English", "Toni");
  assert.match(rules, /^You are Toni, an AI teacher tutoring/);
  assert.ok(!rules.includes("Kyro"));
  assert.match(rules, /two or three short spoken sentences per reply, each sentence under fifteen words/);
  assert.ok(rules.length <= 2000, `${rules.length} characters`);
  assert.match(study.studyInstructions("English"), /^You are Kyro, tutoring/);
  assert.match(read("nexus/compat/server-runtime-adapter.js"), /body\.lesson === true \? Object\.freeze\(\{ \.\.\.voicedContext, lessonTeacher: "Toni" \}\)/);
  assert.match(read("nexus/brain/planner.js"), /teacher: context\?\.lessonTeacher \|\| ""/);
});
