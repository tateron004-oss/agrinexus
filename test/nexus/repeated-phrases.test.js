"use strict";
// Repeated phrases (23 December 2026): the speech-to-text model looped in Amharic, and the smaller voice model said Amharic sentences twice.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { collapseRepeats, createLog } = require("../../public/kyro-live-transcript.js");
const ra = require("../../server/koachlearn-read-aloud.js");
const kyroSpeech = require("../../server/kyro-speech.js");

test("a phrase written over and over is written once", () => {
  assert.equal(collapseRepeats("Yetew ledi lamsat. ".repeat(9).trim()), "Yetew ledi lamsat.");
  assert.equal(collapseRepeats(`ግብ ለመገዳለ፣ ${"የንግዶ መርምንዳገት፣ ለመገዳለ፣ ".repeat(60)}የንግዶ መርምንዳ`), "ግብ ለመገዳለ፣ የንግዶ መርምንዳገት፣");
  assert.equal(collapseRepeats(`Show ${"the ".repeat(20)}map`), "Show the map");
});

test("what people really say twice or three times stays", () => {
  for (const said of ["No, no, no.", "very very good", "Cancel it. Cancel it.", "sosai sosai", "My number is 5 5 5 5 5 5 5 5", "1 2 1 2 1 2", "Open the course, then open the lesson, then open the test.", ""]) assert.equal(collapseRepeats(said), said);
});

test("the live captions drop the loop, and Kyro's own words are left alone", () => {
  const log = createLog();
  log.noteEvent("conversation.item.input_audio_transcription.completed", { item_id: "a", transcript: "open my lesson ".repeat(5) });
  log.noteEvent("response.output_audio_transcript.done", { item_id: "b", transcript: "Ha, ha, ha. ".repeat(3).trim() });
  assert.deepEqual(log.turns().map(turn => turn.text), ["open my lesson", "Ha, ha, ha. Ha, ha, ha. Ha, ha, ha."]);
});

const usage = { input_tokens: 100, output_token_details: { audio_tokens: 1000, text_tokens: 100 } };
const sound = seconds => Buffer.alloc(Math.round(seconds * 24000) * 2);
const amharic = "የሞባይል ገንዘብ ዋሌት ከሲም ካርድዎ ጋር የተገናኘ ሂሳብ ነው።"; // 40 characters: about 6 seconds to say
function reader(lengths, lang = "am", { title = amharic, heard = [], text = "" } = {}) {
  const calls = [];
  const listened = [];
  const made = ra.createReadAloud({
    env: { OPENAI_API_KEY: "test" }, directory: fs.mkdtempSync(path.join(os.tmpdir(), "kl-rep-")),
    fetchImpl: async () => ({ ok: true, json: async () => ({ chapters: [{ lessons: [{ title, text }] }] }) }),
    // (what is heard back: the last one given is heard again if there are more takes than entries; nothing given means the text itself)
    hear: async () => { listened.push(1); const next = heard[Math.min(listened.length, heard.length) - 1]; if (next instanceof Error) throw next; return next ?? title; },
    speak: async (text, instructions, options) => { calls.push(options.model); return { pcm: sound(lengths[Math.min(calls.length, lengths.length) - 1]), transcript: text, usage }; },
    encode: async pcm => Buffer.from(String(pcm.length / 48000))
  });
  return { calls, listened, get: () => made.handle("/api/koachlearn/read.mp3", { lang, course: "water-basics", lesson: "0", part: "0" }) };
}

test("a recording that runs long is made again, and the right length is the one kept", async () => {
  const { get, calls } = reader([12, 6]);
  assert.equal((await get()).audio.toString(), "6");
  assert.deepEqual(calls, [ra.FULL_MODEL, ra.FULL_MODEL]);
});

test("a recording that runs on and on is never played", async () => {
  const { get, calls } = reader([30]);
  assert.equal((await get()).status, 502);
  assert.equal(calls.length, 3);
});

test("only Amharic uses the larger voice model, and its cost is counted at its own price", async () => {
  const { get, calls } = reader([6], "en");
  await get();
  assert.deepEqual(calls, ["gpt-realtime-2.1-mini"]);
  assert.ok(Math.abs(ra.costOf(usage, ra.FULL_MODEL) - 0.0668) < 0.0001);
});

test("Kyro's spoken replies follow the same two rules", async () => {
  const calls = [];
  const speak = async (text, instructions, options) => { calls.push(options.model); return { pcm: sound(calls.length === 1 ? 12 : 6), transcript: text }; };
  const out = await kyroSpeech.say(amharic, { apiKey: "test", speak, encode: async pcm => Buffer.from(String(pcm.length / 48000)) });
  assert.equal(out.audio.toString(), "6");
  assert.equal(out.model, ra.FULL_MODEL);
  assert.deepEqual(calls, [ra.FULL_MODEL, ra.FULL_MODEL]);
});

test("Amharic lessons are recorded in shorter parts, so the first one is not long in coming", () => {
  const lesson = { title: "ርዕስ", text: `${amharic}\n`.repeat(12) };
  assert.ok(ra.partsOf(lesson, ra.PART_MAX_FULL).every(part => part.length <= ra.PART_MAX_FULL));
  assert.ok(ra.partsOf(lesson, ra.PART_MAX_FULL).length > ra.partsOf(lesson).length);
});

const first = "ትምህርቱ ስለ ገንዘብ ነው።", second = "ዛሬ እንጀምራለን።";

test("Amharic is given to the voice one sentence at a time, and the sentences are joined", async () => {
  assert.deepEqual(ra.unitsOf(`${first} ${second}`, 20), [first, second]);
  const spoken = [];
  const made = ra.createReadAloud({
    env: { OPENAI_API_KEY: "test" }, directory: fs.mkdtempSync(path.join(os.tmpdir(), "kl-rep-")),
    fetchImpl: async () => ({ ok: true, json: async () => ({ chapters: [{ lessons: [{ title: first, text: second }] }] }) }),
    speak: async text => { spoken.push(text); return { pcm: sound(3), transcript: text, usage }; },
    hear: async () => "",
    encode: async pcm => Buffer.from(String(pcm.length / 48000))
  });
  const out = await made.handle("/api/koachlearn/read.mp3", { lang: "am", course: "water-basics", lesson: "0", part: "0" });
  assert.deepEqual(spoken, [first, second]);
  assert.equal(out.audio.toString(), "6.3"); // two sentences and the pause between them
});

test("words heard twice are noticed, and words written twice are not held against the voice", () => {
  assert.ok(ra.stutters("የሚጥለው ግብር።", "የሚጥለው ግብር። የሚጥለው ግብር።"));
  assert.ok(ra.stutters(amharic, `${amharic} ${amharic}`));
  assert.ok(!ra.stutters(amharic, amharic));
  assert.ok(!ra.stutters("sosai sosai", "Sosai, sosai."));
  assert.ok(!ra.stutters("55 1.3 2021", "55 1.3 2021"));
});

test("a sentence heard twice is recorded again, even though the voice's own transcript looks right", async () => {
  const { get, calls } = reader([6, 6], "am", { heard: [`${amharic} ${amharic}`, amharic] });
  assert.ok((await get()).audio);
  assert.equal(calls.length, 2);
});

test("if it still repeats after three tries, the shortest take is played rather than nothing", async () => {
  const { get, calls } = reader([9, 7, 8], "am", { heard: [`${amharic} ${amharic}`] });
  assert.equal((await get()).audio.toString(), "7");
  assert.equal(calls.length, 3);
});

test("a recording still plays when it cannot be listened to, and other languages are not listened to", async () => {
  const failed = reader([6], "am", { heard: [new Error("down")] });
  assert.ok((await failed.get()).audio);
  assert.equal(failed.calls.length, 1);
  const english = reader([6], "en");
  await english.get();
  assert.equal(english.listened.length, 0);
});

test("a right reading written down in another alphabet is not taken for a repeat", () => {
  assert.ok(!ra.stutters("አሁን AfCFTA ምን እንደሆነ፣ አነስተኛ ነጋዴን እንዴት ሊረዳ እንደሚችል እና ለዕቃዎ ይሠራ እንደሆነ የት እንደሚያረጋግጡ መናገር ይችላሉ።", "އަހުން، އޭއެފްސީއެފްޓީއޭ މިން އިންދަހޮނެ، އަނަސްތެންޔާނަގަދެއިން އެންޑޭޓްވިރަދާ އެންދެމިޗެލިން، އެންނާ ލެއެކްއަވޯލް އީސަރާ އިންދަހޮނެ، ޔެޓިސް އެންދަންޔަރަގަގެތު މަންނަގަރިއްޗިލައްލު."));
  assert.ok(ra.stutters(amharic, "އަހުން، އޭއެފްސީއެފްޓީއޭ މިން އިންދަހޮނެ، އަނަސްތެންޔާނަގަދެއިން އެންޑޭޓްވިރަދާ އެންދެމިޗެލިން، އެންނާ ލެއެކްއަވޯލް އީސަރާ އިންދަހޮނެ، ޔެޓިސް އެންދަންޔަރަގަގެތު މަންނަގަރިއްޗިލައްލު."));
});
