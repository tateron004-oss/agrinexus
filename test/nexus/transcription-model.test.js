"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kyroSpeech = require("../../server/kyro-speech.js");

// OpenAI shuts off whisper-1, gpt-4o-transcribe and gpt-4o-mini-transcribe on 26 February 2027.
const server = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8").replace(/\r\n/g, "\n");
function load({ env = {}, sent = [] } = {}) {
  const block = server.slice(server.indexOf("const OPENAI_TRANSCRIPTION_LANGUAGES"), server.indexOf("function openAiRealtimeSessionConfig("));
  const from = server.indexOf("async function openAiTranscribeAudio(");
  const fn = server.slice(from, server.indexOf("\n}\n", from) + 3);
  const box = {
    process: { env: { OPENAI_API_KEY: "test-key", ...env } }, NEXUS_REALTIME_ALLOWED_MODELS: new Set(), kyroSpeech, FormData, Blob, Buffer,
    fetch: async (url, options) => { sent.push({ url, form: options.body }); return { ok: true, json: async () => ({ text: "heard" }) }; }
  };
  vm.runInNewContext(block.replace(/^const /gm, "var ") + fn, box);
  return box;
}
const LANGUAGES = ["en", "es", "fr", "sw", "ar", "pt", "ha", "am", "yo", "ig"];
const plain = value => JSON.parse(JSON.stringify(value));

test("a setting that still names a model being shut off is passed over", () => {
  for (const name of ["", undefined, "whisper-1", "gpt-4o-transcribe", "gpt-4o-mini-transcribe", "gpt-4o-mini-transcribe-2025-12-15", "gpt-4o-transcribe-diarize"]) assert.equal(kyroSpeech.transcribeModel(name), "gpt-transcribe", String(name));
  assert.equal(kyroSpeech.transcribeModel("gpt-live-transcribe"), "gpt-live-transcribe");
});

test("every language's live voice is written down by the new model, with its words to listen for", () => {
  const box = load();
  const env = { OPENAI_REALTIME_TRANSCRIBE_MODEL: "gpt-4o-mini-transcribe", OPENAI_REALTIME_NATIVE_TRANSCRIBE_MODEL: "gpt-4o-transcribe" };
  for (const language of LANGUAGES) {
    const session = plain(box.openAiRealtimeTranscription(language, env));
    assert.equal(session.model, "gpt-transcribe", language);
    assert.equal(session.language, undefined, "the new model takes a list, never both");
    assert.ok(session.prompt.includes("Koach Learn"), language);
    assert.ok(session.keywords.includes("Kyro") && session.keywords.length > 3, language);
    assert.ok(session.keywords.every(word => word && !/[<>\r\n]/.test(word)), "OpenAI refuses the whole request for these characters");
    assert.equal(session.keywords.includes("Switch to English"), language !== "en", language);
  }
  // It refuses "ha", "am", "yo" and "ig" outright, which would leave those speakers with no voice.
  for (const language of ["ha", "am", "yo", "ig"]) assert.equal(box.openAiRealtimeTranscription(language, {}).languages, undefined, language);
  assert.deepEqual(plain(box.openAiRealtimeTranscription("sw-KE", {}).languages), ["sw", "en"]);
  assert.deepEqual(plain(box.openAiRealtimeTranscription("en", {}).languages), ["en"]);
});

test("another model chosen by setting is sent the older shape", () => {
  const session = plain(load().openAiRealtimeTranscription("fr", { OPENAI_REALTIME_COMMAND_TRANSCRIBE_MODEL: "gpt-realtime-whisper" }));
  assert.deepEqual(Object.keys(session).sort(), ["language", "model", "prompt"]);
  assert.equal(session.language, "fr");
});

test("phone recordings are written down the same way", async () => {
  const sent = [];
  const box = load({ sent, env: { OPENAI_TRANSCRIBE_MODEL: "gpt-4o-mini-transcribe" } });
  const audioBase64 = Buffer.from("x").toString("base64");
  const heard = await box.openAiTranscribeAudio({ audioBase64, language: "sw" });
  assert.equal(heard.model, "gpt-transcribe");
  assert.equal(sent[0].form.get("model"), "gpt-transcribe");
  assert.equal(sent[0].form.get("language"), null);
  assert.deepEqual(sent[0].form.getAll("languages[]"), ["sw", "en"]);
  assert.ok(sent[0].form.getAll("keywords[]").includes("ghairi"));
  await box.openAiTranscribeAudio({ audioBase64, language: "ha", prompt: "Ina magana da Hausa." });
  assert.deepEqual(sent[1].form.getAll("languages[]"), []);
  assert.equal(sent[1].form.get("prompt"), "Ina magana da Hausa.");
  await box.openAiTranscribeAudio({ audioBase64 });
  assert.deepEqual([...sent[2].form.keys()].sort(), ["file", "model"]);
});

// The new model now and then sends a broken-character mark in Amharic (5 of 52 results, 23 Dec 2026): it is not shown.
test("a broken-character mark is not passed on", async () => {
  const box = load();
  box.fetch = async () => ({ ok: true, json: async () => ({ text: "ሰላ\uFFFD\uFFFDም" }) });
  assert.equal((await box.openAiTranscribeAudio({ audioBase64: Buffer.from("x").toString("base64") })).transcript, "ሰላም");
  assert.ok(fs.readFileSync(path.join(__dirname, "../../public/kyro-live-transcript.js"), "utf8").includes("replace(/\\uFFFD+/g, \"\")"));
});
