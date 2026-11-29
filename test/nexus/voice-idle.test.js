"use strict";
// Kyro keeps talking with learners and never moves them to typing (owner, 29 Nov 2026); the one voice it stops by itself is a microphone nobody has used for five
// minutes (public/kyro-voice-idle.js), and a tap brings it back.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const idle = require("../../public/kyro-voice-idle.js");
const read = file => fs.readFileSync(path.join(__dirname, "..", "..", file), "utf8");

test("the microphone closes only after five quiet minutes, and never during a reply or a voice form", () => {
  const t = 1_000_000_000;
  const base = { now: t, active: true, startedAt: t - 20 * 60000, lastUserSpeechAt: 0, lastKyroSpokeAt: 0, lastActivityAt: 0 };
  assert.equal(idle.IDLE_MS, 5 * 60 * 1000);
  assert.equal(idle.shouldClose(base), true, "twenty minutes with nobody using it");
  assert.equal(idle.shouldClose({ ...base, lastUserSpeechAt: t - 4 * 60000 }), false, "the learner spoke four minutes ago (thinking time)");
  assert.equal(idle.shouldClose({ ...base, lastKyroSpokeAt: t - 60000 }), false, "Kyro spoke a minute ago");
  assert.equal(idle.shouldClose({ ...base, lastActivityAt: t - 30000 }), false, "the screen was touched");
  assert.equal(idle.shouldClose({ ...base, startedAt: t - 2 * 60000 }), false, "just started");
  assert.equal(idle.shouldClose({ ...base, replyUnderway: true }), false, "Kyro is answering");
  assert.equal(idle.shouldClose({ ...base, intakeOpen: true }), false, "a voice form is being filled in");
  assert.equal(idle.shouldClose({ ...base, active: false }), false, "no session");
  assert.equal(idle.shouldClose({ ...base, lastUserSpeechAt: t - 5 * 60000 }), true, "exactly five minutes");
});

test("what is said when it closes, in all 10 languages, and how to get Kyro back", () => {
  for (const lang of ["en", "es", "fr", "pt", "sw", "ar", "ha", "am", "yo", "ig"]) assert.ok(idle.LINES[lang] && idle.LINES[lang].length > 30, lang);
  assert.match(idle.closedLine("en"), /^I turned the microphone off because it was quiet for a while\. Tap the microphone/);
  assert.equal(idle.closedLine("sw-KE"), idle.LINES.sw);
  assert.equal(idle.closedLine("zz"), idle.LINES.en);
  for (const line of Object.values(idle.LINES)) assert.doesNotMatch(line, /typ|escri|écri|andika|rubuta/i, "never sends anyone to typing");
});

test("wired: loaded by the page and kept offline; the app closes an idle microphone as an explicit stop (so it is not restarted by itself)", () => {
  assert.ok(read("public/index.html").includes('<script src="/kyro-voice-idle.js?v=kyro-voice-idle-1"></script>'));
  assert.ok(read("public/sw.js").includes("`/kyro-voice-idle.js?v=kyro-voice-idle-1`"));
  const app = read("public/app.js");
  assert.ok(app.includes('stopRealtimeVoiceSession("explicit-stop: microphone idle");'));
  assert.ok(app.includes("const line = idle.closedLine("));
  assert.ok(/explicit-stop/.test(app.slice(app.indexOf("function stopRealtimeVoiceSession"), app.indexOf("function stopRealtimeVoiceSession") + 1200)), "stop treats explicit-stop as the person's own stop");
});
