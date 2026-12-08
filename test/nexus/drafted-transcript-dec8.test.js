"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// 8 December 2026 (live voice check): "Write a Facebook post for my salon opening on Saturday." was heard as the post itself (emoji, hashtags, "[Insert Date]"): the speech-to-text wrote it instead of writing down the words said.
// Nothing said aloud has those in it, so the page does not take such a transcript as a request, and the voice model's own draft is cut off.
const page = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
const server = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8");

test("a transcript with emoji, hashtags or [placeholders] is written text, not speech; ordinary requests are not", () => {
  const detect = new Function(`${/function kyroDraftedTranscript\(text\) \{[\s\S]*?\n\}/.exec(page)[0]}\nreturn kyroDraftedTranscript;`)();
  assert.ok(detect("\u{1F31F} Grand Opening Alert! Join us this Saturday for the GRAND OPENING of Glitz & Glam Salon!"));
  assert.ok(detect("Come celebrate with us #GrandOpening #SalonLaunch"));
  assert.ok(detect("Date: [Insert Date] Time: [Insert Time]"));
  assert.ok(detect("Welcome to [Your Business Name] - Your Premier Catering Service"));
  for (const said of ["Write a Facebook post for my salon opening on Saturday.", "Make an Instagram post for my bake sale on Saturday at ten at the church hall.", "Remind me to call Dr. Lee at 3.", "Add a note that the pump needs a new seal", "Nikumbushe kesho saa tatu asubuhi kunywa dawa.", "My number is 555 0100 and I am number 1 in the class #1"]) assert.ok(!detect(said), said);
});

test("the page asks to hear it again once, and is not taken by the old transcript routes; the speech-to-text is told to write down only the words said", () => {
  assert.match(page, /if \(trimmed && source !== "tool-call" && !kyroActiveVoiceIntake && kyroHearDraftedTranscript\(trimmed\)\) return true;/);
  assert.match(page, /function kyroHearDraftedTranscript\(trimmed\) \{\s+if \(!kyroDraftedTranscript\(trimmed\)\) return false;\s+if \(Date\.now\(\) - kyroDraftedAskedAt > 15000\) \{/);
  assert.match(page, /Sorry, I did not catch that\. Please say it again\./);
  const hint = /const OPENAI_REALTIME_TRANSCRIPTION_HINT = "([^"]+)";/.exec(server)[1];
  assert.match(hint, /^Write only the words said\. /);
  assert.match(hint, /Kyro, AgriNexus, Koach Learn\./);
});
