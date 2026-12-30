"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const kyroSpeech = require("../../server/kyro-speech.js");

// Found 29 Dec 2026: the voice answered short lines instead of reading them, and the answer was played.
const sound = seconds => Buffer.alloc(Math.round(seconds * 48000));
const said = transcript => async () => ({ pcm: sound(1.5), transcript, usage: {} });
const speakOnce = (text, speak) => kyroSpeech.say(text, { apiKey: "test-key", speak, encode: async pcm => Buffer.from("mp3:" + pcm.length) });

test("the voice is told the exact line to say", async () => {
  let seen = "";
  await speakOnce("What is your name?", async (text, instructions) => { seen = instructions; return { pcm: sound(1.5), transcript: text, usage: {} }; });
  assert.ok(seen.endsWith("and nothing else:\n\nWhat is your name?"), seen);
  assert.ok(seen.includes("never converse"));
});

test("a short line that comes out as something else is tried again, then not played", async () => {
  let tries = 0;
  await assert.rejects(speakOnce("Switch to Igbo.", async () => { tries += 1; return said("I don't have a message to read yet.")(); }), /did not say what was written/);
  assert.equal(tries, 2);
  await assert.rejects(speakOnce("What is your name?", said("My name is Kyro.")), /did not say what was written/);
  const out = await speakOnce("Jina lako ni nani?", said("Jina lako ni nani?"));
  assert.ok(out.audio.length > 0);
});

test("a short line of figures, written out differently, is still played", async () => {
  const out = await speakOnce("$29", said("twenty nine dollars"));
  assert.ok(out.audio.length > 0);
});
