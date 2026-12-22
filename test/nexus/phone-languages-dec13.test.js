"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createPhoneFrontDesk } = require("../../nexus/business/phone-front-desk.js");
const { PHONE_LANGUAGES, PHONE_MESSAGE_WORDS, PHONE_DONE_WORDS, phoneLanguagesOf } = require("../../nexus/business/phone-lines.js");
const setup = require("../../nexus/business/front-desk-setup.js");
const dispatch = require("../../nexus/business/voice-dispatch.js");
const { normalizeEditable } = require("../../nexus/business/service.js");

// 13 December 2026: an owner can offer any of Kyro's languages on the business phone. Every business and name below is made up.
const OTHERS = ["es", "fr", "pt", "ar", "sw", "ha", "am", "yo", "ig"];

function desk({ phoneLanguages = "es,sw", reply = "NO_ANSWER" } = {}) {
  const calls = [];
  let record = { tenant_id: "t1", owner_id: "o1", record_id: "r1", version: 1, state: "active", data: { info: { businessName: "Sunrise Repairs" }, editable: { phoneLanguages, chatAnswers: [{ topic: "delivery", answer: "Delivery is free over 50 dollars." }], leads: [] } } };
  const repository = { async list() { return [JSON.parse(JSON.stringify(record))]; }, async update({ data }) { record = { ...record, version: record.version + 1, data: JSON.parse(JSON.stringify(data)) }; return record; } };
  const front = createPhoneFrontDesk({ runtime: async () => ({ businessRecords: repository }), env: {}, model: { async respond(request) { calls.push(request); return reply; } }, notify: async () => {} });
  return { front, calls };
}

test("every language has every line, and says the business's name and the number to press", () => {
  assert.deepEqual(Object.keys(PHONE_LANGUAGES).sort(), ["en", ...OTHERS].sort());
  const keys = Object.keys(PHONE_LANGUAGES.en).sort();
  for (const [code, words] of Object.entries(PHONE_LANGUAGES)) {
    assert.deepEqual(Object.keys(words).sort(), keys, code);
    assert.match(words.hello("Sunrise Repairs"), /Sunrise Repairs/, code);
    assert.match(words.offer(3), /3/, code);
    assert.match(words.passed("Sunrise Repairs", "+1"), /Sunrise Repairs/, code);
    if (code !== "en") assert.ok(PHONE_MESSAGE_WORDS[code] && PHONE_DONE_WORDS[code], code);
  }
});

test("a business that offers languages names each, and the number pressed chooses it; only those Twilio hears are left to Twilio", async () => {
  const { front, calls } = desk({ reply: "Ndiyo, tunaleta bure." });
  const hello = await front.turn({ tenantId: "t1" });
  assert.match(hello.say, /^Hello, you've reached Sunrise Repairs/);
  assert.deepEqual(hello.offers.map(offer => [offer.say, offer.language]), [["Para español, oprima 2.", "es-US"], ["Kwa Kiswahili, bonyeza 3.", "sw-KE"]]);
  const spanish = await front.turn({ tenantId: "t1", step: "ask", digits: "2", memo: hello.memo });
  assert.equal(spanish.language, "es-US");
  assert.equal(spanish.hears, "twilio");
  const swahili = await front.turn({ tenantId: "t1", step: "ask", digits: "3", memo: hello.memo });
  assert.equal(swahili.hears, "record");
  assert.match(swahili.say, /^Habari, umefika Sunrise Repairs/);
  const answered = await front.turn({ tenantId: "t1", step: "ask", speech: "Mnaleta bidhaa?", memo: swahili.memo });
  assert.match(answered.say, /^Ndiyo, tunaleta bure\./);
  assert.equal(calls.length, 1);
});

test("in each language a caller can leave a message", async () => {
  const said = { es: "quiero dejar un mensaje", fr: "je veux laisser un message", pt: "quero deixar um recado", ar: "أريد أن أترك رسالة", sw: "nataka kuacha ujumbe", ha: "ina so in bar saƙo", am: "መልእክት ልተው", yo: "fi ọ̀rọ̀ sílẹ̀", ig: "hapụ ozi" };
  for (const code of OTHERS) {
    const { front } = desk({ phoneLanguages: code });
    const start = await front.turn({ tenantId: "t1", step: "ask", digits: "2", memo: {} });
    const asked = await front.turn({ tenantId: "t1", step: "ask", speech: said[code], memo: start.memo });
    assert.equal(asked.next, "name", code);
    assert.equal(asked.say, PHONE_LANGUAGES[code].askName, code);
  }
});

test("a business with no other language is unchanged, even if 2 is pressed", async () => {
  const { front } = desk({ phoneLanguages: "" });
  assert.equal((await front.turn({ tenantId: "t1" })).offers, undefined);
  const next = await front.turn({ tenantId: "t1", step: "ask", digits: "2", speech: "", memo: {} });
  assert.match(next.say, /^Sorry, I didn't catch that/);
  assert.equal(next.language, undefined);
});

test("the owner adds and removes languages by saying so, up to four, and they are kept in the workspace", () => {
  for (const said of ["Add Spanish to my business phone", "Answer my business phone in Swahili too", "Can you add Hausa to my front desk?"]) assert.equal(dispatch.classify(said), "phoneLanguageOn", said);
  for (const said of ["Turn off French on my business phone", "Remove Igbo from my phone line"]) assert.equal(dispatch.classify(said), "phoneLanguageOff", said);
  for (const said of ["Teach me Spanish", "Call my customer in French", "Add Arabic to my resume"]) assert.ok(!/^phoneLanguage/.test(String(dispatch.classify(said))), said);
  assert.deepEqual(setup.phoneLanguageRequest("Add Yoruba to my business phone"), { on: true, language: "yo" });
  const plan = setup.planPhoneLanguage({ on: true, language: "fr", editable: { phoneLanguages: "es" }, workspace: "Sunrise Repairs" });
  assert.match(plan.prompt, /press 2 for Spanish, press 3 for French[\s\S]*Should I go ahead\?/);
  assert.equal(plan.apply({}).phoneLanguages, "es,fr");
  assert.equal(setup.planPhoneLanguage({ on: true, language: "am", editable: { phoneLanguages: "es,fr,pt,ar" } }).info, true);
  assert.equal(normalizeEditable({ businessName: "Sunrise Repairs" }, { phoneLanguages: "es,xx,es,en" }).phoneLanguages, "es");
  assert.deepEqual(phoneLanguagesOf("sw, HA"), ["sw", "ha"]);
});

test("the server records what the phone service cannot hear, only from Twilio, and deletes the recording", () => {
  const server = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8");
  assert.match(server, /turn\.hears === "record"[\s\S]{0,400}<Record action=/);
  assert.match(server, /if \(!\/\^https:\\\/\\\/api\\\.twilio\\\.com\\\/\/\.test\(url\)\) return ""/);
  assert.match(server, /Recordings\/\$\{body\.RecordingSid\}\.json`, \{ method: "DELETE"/);
});
