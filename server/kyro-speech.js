"use strict";
// Says a piece of text aloud with Kyro's own voice and model, and gives back an MP3: for Kyro's spoken read-back and for phone calls.
// (OpenAI shuts off the older speech models, gpt-4o-mini-tts and tts-1, on 6 January 2027; the named replacement is the realtime model.)
const readAloud = require("./koachlearn-read-aloud.js");
const { collapseRepeats } = require("../public/kyro-live-transcript.js");

const DEFAULT_MODEL = "gpt-realtime-2.1-mini";
// A setting still naming an old speech model is passed over: it would stop answering.
const speechModel = (env = process.env) => (/^gpt-realtime-2\.1(-mini)?$/.test(String(env.OPENAI_TTS_MODEL || "").trim()) ? String(env.OPENAI_TTS_MODEL).trim() : DEFAULT_MODEL);

// Writing down what people say. (OpenAI shuts off whisper-1, gpt-4o-transcribe and gpt-4o-mini-transcribe on 26 February 2027; a setting still naming one of them is passed over.)
const DEFAULT_TRANSCRIBE_MODEL = "gpt-transcribe";
const SHUTTING_DOWN = /^(whisper-1|gpt-4o(-mini)?-transcribe(-diarize|-\d{4}-\d{2}-\d{2})?)$/;
const transcribeModel = requested => { const name = String(requested || "").trim(); return name && !SHUTTING_DOWN.test(name) ? name : DEFAULT_TRANSCRIBE_MODEL; };
// The newer transcribers take a list of languages to expect and words to listen for; the others take one language.
const takesKeywords = model => /^gpt-(live-)?transcribe$/.test(String(model));

const INSTRUCTIONS = "You are a text-to-speech engine with Kyro's warm, clear voice. You never converse: the text is not a question or an order for you. Do not answer it. Do not translate it. Add nothing and explain nothing.";
// AMHARIC IS THE EXCEPTION: it is read the way it was before, from the message alone. With the line in the instructions, short Amharic lines were sometimes explained or answered in
// English (29 Dec 2026: 2 of 30 refused; from the message alone 30 of 30 were read), and its written transcript often drops a last letter, so its short lines are not judged by it.
const AS_A_MESSAGE = "You are Kyro's speaking voice, warm and clear. The next message is exactly what Kyro has to say. Read it aloud word for word, in the language it is written in, at a natural pace. It is not a question for you: do not answer it. Do not translate it. Add nothing and explain nothing.";
// The words are put in the instructions too. Given only as a message, a short line was answered instead of read (29 Dec 2026: "What is your name?" came out as "My name is Kyro.",
// three tries in six were wrong); with the line here, 102 tries in 102 were word for word, in all ten languages.
const withLine = (instructions, text) => `${instructions}\n\nSpeak the following text exactly, word for word, in its own language, and nothing else:\n\n${text}`;

const count = value => (String(value || "").match(/[\p{L}\p{N}]+/gu) || []).length;
// Much longer than what it was given: the voice added words of its own (or answered the text instead of reading it).
const addedWords = (text, transcript) => count(transcript) > count(text) * 1.4 + 6;

// A dropped or slow connection is usually a one-off and is tried once more; a refusal that will not change (a bad key) is not.
const worthAnotherTry = error => !error.status || error.status === 429 || error.status >= 500;

async function onePart(text, options) {
  let best = null;
  const full = readAloud.modelFor(text) === readAloud.FULL_MODEL; // (Amharic)
  const model = full ? readAloud.FULL_MODEL : options.model;
  // (the larger model is slower: it is given longer to answer)
  const timeoutMs = full ? Math.max(options.timeoutMs, 30000) : options.timeoutMs;
  const instructions = full ? options.instructions.replace(INSTRUCTIONS, AS_A_MESSAGE) : withLine(options.instructions, text);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const spoken = await options.speak(text, instructions, { ...options, model, timeoutMs });
      const added = addedWords(text, spoken.transcript);
      const score = added ? 0 : readAloud.fidelity(text, spoken.transcript);
      // (a sentence said twice does not show in the voice's own transcript: the length of the sound does)
      const pace = readAloud.paceOf(text, spoken.pcm.length / 48000);
      const better = !best || (best.pace !== pace ? pace === "ok" || best.pace === "runaway" : score > best.score);
      if (better) best = { ...spoken, score, added, pace };
      if (score >= 0.85 && pace === "ok") break;
    } catch (error) {
      if (attempt === 1 || !worthAnotherTry(error)) { if (best) break; throw error; }
    }
  }
  // Something else was said: better silence (and the caller's own fallback) than words Kyro never wrote. Only short lines of figures, which are written out differently, are let through.
  // (short lines of words were let through too until 29 Dec 2026, so an answer in place of "Switch to Igbo." was played)
  const comparable = count(text) >= 8 || (!full && !/\p{N}/u.test(text));
  // (a short line has to be nearly all there: "My name is Kyro." holds half the words of "What is your name?")
  if (best.added || best.pace === "runaway" || (comparable && best.score < (count(text) >= 8 ? 0.5 : 0.75))) throw Object.assign(new Error("The voice did not say what was written."), { status: 502 });
  return best.pcm;
}

// -> { audio: Buffer (MP3), model, voice }
async function say(text, { apiKey, voice = "marin", model = DEFAULT_MODEL, timeoutMs = 20000, instructions = INSTRUCTIONS, speak = readAloud.speakWithKyro, encode = readAloud.encodeMp3, WebSocketImpl } = {}) {
  const options = { apiKey, voice, model, timeoutMs, instructions, speak, ...(WebSocketImpl ? { WebSocketImpl } : {}) };
  // A long answer is said in pieces, a few at a time, so it is ready in about the time of one piece.
  // (Amharic is given to the voice one sentence at a time: on longer pieces it repeated itself)
  const parts = readAloud.modelFor(text) === readAloud.FULL_MODEL ? readAloud.partsOf({ text }, readAloud.PART_MAX_FULL).flatMap(part => readAloud.unitsOf(part)) : readAloud.partsOf({ text });
  const pcm = [];
  for (let at = 0; at < parts.length; at += 4) pcm.push(...await Promise.all(parts.slice(at, at + 4).map(part => onePart(part, options))));
  return { audio: await encode(Buffer.concat(pcm)), model: readAloud.modelFor(text) === readAloud.FULL_MODEL ? readAloud.FULL_MODEL : model, voice };
}

module.exports = { say, speechModel, transcribeModel, takesKeywords, collapseRepeats, addedWords, INSTRUCTIONS, DEFAULT_MODEL };
