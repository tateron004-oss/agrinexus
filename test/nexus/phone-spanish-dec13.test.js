"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createPhoneFrontDesk } = require("../../nexus/business/phone-front-desk.js");
const setup = require("../../nexus/business/front-desk-setup.js");
const dispatch = require("../../nexus/business/voice-dispatch.js");
const { normalizeEditable } = require("../../nexus/business/service.js");

// 13 December 2026: an owner can offer Spanish on the business phone. Every business and name below is made up.

function desk({ phoneSpanish = "on", reply = "Sí, la entrega es gratis a partir de 50 dólares." } = {}) {
  const calls = [];
  let record = { tenant_id: "t1", owner_id: "o1", record_id: "r1", version: 1, state: "active", data: { info: { businessName: "Sunrise Repairs" }, editable: { phoneSpanish, chatAnswers: [{ topic: "delivery", answer: "Delivery is free over 50 dollars." }], leads: [] } } };
  const repository = { async list() { return [JSON.parse(JSON.stringify(record))]; }, async update({ data }) { record = { ...record, version: record.version + 1, data: JSON.parse(JSON.stringify(data)) }; return record; } };
  const front = createPhoneFrontDesk({ runtime: async () => ({ businessRecords: repository }), env: {}, model: { async respond(request) { calls.push(request); return reply; } }, notify: async () => {} });
  return { front, calls };
}

test("a business that offers Spanish says so, and a caller who presses 2 is heard and answered in Spanish", async () => {
  const { front, calls } = desk();
  const hello = await front.turn({ tenantId: "t1" });
  assert.match(hello.say, /^Hello, you've reached Sunrise Repairs/);
  assert.deepEqual(hello.offer, { say: "Para español, oprima dos.", language: "es-US" });
  assert.equal(hello.language, undefined);
  const chosen = await front.turn({ tenantId: "t1", step: "ask", digits: "2", memo: hello.memo });
  assert.match(chosen.say, /^Hola, se ha comunicado con Sunrise Repairs/);
  assert.equal(chosen.language, "es-US");
  assert.equal(chosen.silence, "No escuché nada. Adiós.");
  const answered = await front.turn({ tenantId: "t1", step: "ask", speech: "¿Hacen entregas?", memo: chosen.memo });
  assert.match(answered.say, /^Sí, la entrega es gratis.*¿Algo más\?/);
  assert.equal(calls.length, 1);
  assert.match(calls[0].goal, /Delivery is free over 50 dollars[\s\S]*¿Hacen entregas\?/);
});

test("a Spanish caller can leave a message, all in Spanish", async () => {
  const { front } = desk({ reply: "NO_ANSWER" });
  const start = await front.turn({ tenantId: "t1", step: "ask", speech: "español", memo: {} });
  assert.match(start.say, /^Hola/);
  const asked = await front.turn({ tenantId: "t1", step: "ask", speech: "Quiero dejar un mensaje", memo: start.memo });
  assert.equal(asked.say, "Claro. ¿Cómo se llama?");
  const named = await front.turn({ tenantId: "t1", step: "name", speech: "Me llamo Lucia Prueba", memo: asked.memo });
  assert.match(named.say, /^Gracias, Lucia Prueba\./);
  const done = await front.turn({ tenantId: "t1", step: "message", speech: "Necesito una cotización", callerNumber: "+15550001111", memo: named.memo });
  assert.match(done.say, /Su mensaje ha sido entregado a Sunrise Repairs/);
  assert.equal(done.hangup, true);
});

test("a business that has not added Spanish is unchanged, even if 2 is pressed", async () => {
  const { front } = desk({ phoneSpanish: "" });
  const hello = await front.turn({ tenantId: "t1" });
  assert.equal(hello.offer, undefined);
  const next = await front.turn({ tenantId: "t1", step: "ask", digits: "2", speech: "", memo: {} });
  assert.match(next.say, /^Sorry, I didn't catch that/);
  assert.equal(next.language, undefined);
});

test("the owner turns Spanish on and off by saying so, after a yes, and it is kept in the workspace", () => {
  for (const said of ["Add Spanish to my business phone", "Answer my business phone in Spanish too", "Can you add Spanish to my front desk?"]) assert.equal(dispatch.classify(said), "phoneSpanishOn", said);
  for (const said of ["Turn off Spanish on my business phone", "Remove Spanish from my phone line"]) assert.equal(dispatch.classify(said), "phoneSpanishOff", said);
  for (const said of ["Teach me Spanish", "Call my customer in Spanish", "Add Spanish to my resume"]) assert.ok(!/^phoneSpanish/.test(String(dispatch.classify(said))), said);
  const plan = setup.planPhoneSpanish({ on: true, editable: {}, workspace: "Sunrise Repairs" });
  assert.match(plan.prompt, /press 2[\s\S]*Should I go ahead\?/);
  assert.equal(plan.apply({}).phoneSpanish, "on");
  assert.equal(setup.planPhoneSpanish({ on: false, editable: {} }).info, true);
  assert.equal(normalizeEditable({ businessName: "Sunrise Repairs" }, { phoneSpanish: "on" }).phoneSpanish, "on");
  assert.equal(normalizeEditable({ businessName: "Sunrise Repairs" }, { phoneSpanish: "yes" }).phoneSpanish, "");
});

test("the page sends the owner's sentence, and the server takes the pressed key and speaks the chosen language", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  const rule = app.match(/const KYRO_PHONE_SPANISH = \/(.+)\/i;/);
  assert.ok(rule);
  const pattern = new RegExp(rule[1], "i");
  for (const said of ["Add Spanish to my business phone", "Answer my business phone in Spanish too", "Turn off Spanish on my business phone"]) assert.ok(pattern.test(said), said);
  assert.ok(!pattern.test("Teach me Spanish"));
  const server = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8");
  assert.match(server, /digits: String\(body\.Digits \|\| ""\)/);
  assert.match(server, /numDigits="1"/);
});
