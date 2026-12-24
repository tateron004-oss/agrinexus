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
function reader(lengths, lang = "am") {
  const calls = [];
  const made = ra.createReadAloud({
    env: { OPENAI_API_KEY: "test" }, directory: fs.mkdtempSync(path.join(os.tmpdir(), "kl-rep-")),
    fetchImpl: async () => ({ ok: true, json: async () => ({ chapters: [{ lessons: [{ title: amharic }] }] }) }),
    speak: async (text, instructions, options) => { calls.push(options.model); return { pcm: sound(lengths[Math.min(calls.length, lengths.length) - 1]), transcript: text, usage }; },
    encode: async pcm => Buffer.from(String(pcm.length / 48000))
  });
  return { calls, get: () => made.handle("/api/koachlearn/read.mp3", { lang, course: "water-basics", lesson: "0", part: "0" }) };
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
