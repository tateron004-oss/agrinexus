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

test("Amharic is read from the message alone, and a dropped last letter does not silence it", async () => {
  let seen = "";
  const line = "እባክዎ ትምህርቱን እንቀጥል።";
  const out = await kyroSpeech.say(line, { apiKey: "test-key", instructions: `${kyroSpeech.INSTRUCTIONS} Do not read markdown symbols.`,
    speak: async (text, instructions) => { seen = instructions; return { pcm: sound(1.5), transcript: "እባክዎ ትምህርቱን እንቀጥ", usage: {} }; }, encode: async pcm => Buffer.from("mp3:" + pcm.length) });
  assert.ok(out.audio.length > 0);
  assert.ok(!seen.includes(line), seen);
  assert.ok(seen.includes("The next message is exactly what Kyro has to say") && seen.endsWith("Do not read markdown symbols."), seen);
  await assert.rejects(speakOnce("ስምዎ ማን ነው?", said("My name is Kyro. I am your assistant and I am here to help you with your farm and your work today.")), /did not say what was written/);
});
