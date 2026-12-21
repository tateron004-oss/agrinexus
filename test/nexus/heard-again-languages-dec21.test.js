"use strict";
// The same spoken words reach the page more than once (the voice session's own report and the history of the conversation). The page keeps the last words it heard so the repeat is not taken a
// second time. That key kept only a-z and 0-9, so a short answer in Arabic or Amharic ("واحد", "ሁለት") became an empty key and was never recognised as a repeat: one spoken "one" counted as two answers and a
// question was skipped (live voice run in Arabic, 21 December 2026: the same item arrived by "realtime-transport" and "realtime-history", and both were answered).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");

test("the heard-again key keeps the letters of every language, not only a-z", () => {
  const start = app.indexOf("function routeKyroVoiceIntakeTranscript");
  const body = app.slice(start, start + 9000);
  assert.match(body, /const again = trimmed\.toLowerCase\(\)\.replace\(\/\[\^\\p\{L\}\\p\{N\} \]\/gu, " "\)/);
  assert.match(body, /const heardKey = trimmed\.toLowerCase\(\)\.replace\(\/\[\^\\p\{L\}\\p\{N\} \]\/gu, " "\)/);
  assert.doesNotMatch(body.slice(0, 3000), /replace\(\/\[\^a-z0-9 \]\/g/);
  // (the same normaliser, on the answers people give: none of them may come out empty)
  const key = text => text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
  for (const said of ["واحد", "ثلاثة.", "አንድ", "ሁለት።", "Daya", "Ọ̀kan", "Otu", "Un", "Um", "Moja", "1", "Three."]) assert.ok(key(said), said);
  assert.equal(key("واحد."), key("واحد"));
  assert.equal(key("Ọ̀kan!"), key("ọ̀kan"));
  // (the old one could not tell these apart from nothing)
  for (const said of ["واحد", "አንድ"]) assert.equal(said.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim(), "");
});
