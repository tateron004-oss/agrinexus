"use strict";
// Every phrase Kyro TEACHES about learning groups and pilots must be one Kyro understands when it is said back, in all 10 languages (found 5 Dec 2026 while making the pilot videos:
// Arabic "I agree, join group" and "create a group" were never understood, because fold() drops the hamza that the patterns still had; Portuguese "crie", Yoruba "dá … sílẹ̀",
// Igbo "kọọs", Arabic "تابع دورتي" and Amharic "ኮርሴን ቀጥል" were not understood either; and in Amharic the group name, which comes before የሚባል, was taken from the words after it).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const voice = require("../../nexus/knowledge/koachlearn-dashboard-voice.js");
const { studyRequest } = require("../../public/kyro-koachlearn-study.js");

const quoted = text => (/["«“]([^"»”]+)["»”]/.exec(text) || [])[1];

test("in every language, the join, agree, create-a-group and continue phrases Kyro teaches are understood when said back", () => {
  for (const [lang, words] of Object.entries(voice.TEXT)) {
    const agree = quoted(words.consent).replace("{code}", "JR7K2M4Q");
    assert.deepEqual(voice.dashboardRequest(agree), { kind: "join", code: "JR7K2M4Q", agreed: true }, `${lang} consent: ${agree}`);
    const ask = quoted(words.askCode);
    assert.equal(voice.dashboardRequest(ask)?.kind, "join", `${lang} askCode: ${ask}`);
    const create = quoted(words.askName);
    const made = voice.dashboardRequest(create);
    assert.equal(made?.kind, "create", `${lang} askName: ${create}`);
    assert.ok(made.name && !/ቡድን|ፍጠር/.test(made.name), `${lang} askName gives the group's name, not the rest of the sentence: ${made.name}`);
    const goOn = quoted(voice.PILOT_TEXT[lang].pilotOther);
    assert.equal(studyRequest(goOn)?.kind, "resume", `${lang} pilotOther: ${goOn}`);
  }
});

test("Amharic: the group's name is the words before የሚባል", () => {
  assert.deepEqual(voice.dashboardRequest("CITAD Kano የሚባል የትምህርት ቡድን ፍጠር"), { kind: "create", name: "CITAD Kano" });
});

test("every Arabic word in the group patterns is written as fold() leaves it (no hamza or other marks), so it can match", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../nexus/knowledge/koachlearn-dashboard-voice.js"), "utf8");
  const lines = source.split("\n").filter(line => /^const (GROUP|CREATE|JOIN|LEAVE|AGREE|NAMED|MY_GROUPS|SHOW) = /.test(line));
  assert.ok(lines.length >= 8);
  for (const word of lines.join(" ").match(/[؀-ۿ]+/g) || []) {
    assert.equal(word, word.normalize("NFKD").replace(/[ً-ٰٟ]/g, ""), `"${word}" cannot match after fold()`);
  }
});

test("every new join code has a letter and a digit, so Kyro can read it back (before, about 1 code in 11 was all letters and could never be joined)", () => {
  const groups = require("../../nexus/knowledge/koachlearn-groups.js");
  const crypto = require("node:crypto");
  const fixed = [Buffer.alloc(8, 0), Buffer.alloc(8, 23), Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]), Buffer.from([23, 24, 25, 26, 27, 28, 29, 30])];
  for (let i = 0; i < 2000; i += 1) fixed.push(crypto.randomBytes(8));
  for (const bytes of fixed) {
    const code = groups.newCode(() => bytes);
    assert.match(code, /^[A-HJKMNP-Z2-9]{8}$/);
    assert.ok(/\d/.test(code) && /[A-Z]/.test(code), code);
    assert.equal(voice.dashboardRequest(`Join group ${code}`)?.code, code, code);
    assert.equal(voice.dashboardRequest(`Make group ${code} a pilot with number 1`)?.code, code, code);
  }
});
