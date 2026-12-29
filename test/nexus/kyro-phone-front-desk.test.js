"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createPhoneFrontDesk, callerName, MESSAGE_WORDS, DONE_WORDS } = require("../../nexus/business/phone-front-desk.js");

// 6 December 2026, Kyro for Business: the phone front desk. A customer calling a business's own number is answered from the owner's written facts only, and can leave a message
// that lands in the owner's customers. Every business, name and number below is made up.

const AT = new Date("2099-03-04T07:00:00Z");
const ANSWERS = [{ topic: "delivery", answer: "Delivery is free over 50 dollars within 5 km." }];
const HOURS = [{ day: "Monday", open: "08:00", close: "18:00" }];
const CALLER = "+15550001111";

function fakeModel(reply) {
  const calls = [];
  return { calls, async respond(request) { calls.push(request); return reply; } };
}
function harness({ model = null, conflicts = 0, noBusiness = false, env = {} } = {}) {
  let record = { tenant_id: "tenant_b", owner_id: "owner_b", record_id: "rec_b", version: 1, state: "active", data: { info: { businessName: "Sunrise Repairs" }, editable: { chatAnswers: ANSWERS, hours: HOURS, leads: [] } } };
  const told = []; let failures = conflicts; let listed = null;
  const repository = {
    async list(query) { listed = query; return noBusiness ? [] : [JSON.parse(JSON.stringify(record))]; },
    async update({ expectedVersion, data, provenance }) {
      if (failures > 0) { failures -= 1; record = { ...record, version: record.version + 1 }; throw new Error("Record version conflict"); }
      if (expectedVersion !== record.version) throw new Error("Record version conflict");
      record = { ...record, version: record.version + 1, data: JSON.parse(JSON.stringify(data)), provenance };
      return record;
    }
  };
  const desk = createPhoneFrontDesk({ runtime: async () => ({ businessRecords: repository, planner: model ? { model } : undefined }), env, now: () => AT, notify: async item => { told.push(item); }, logger: { error() {} } });
  return { desk, told, peek: () => record, listed: () => listed };
}
// walks a call the way server.js does: the step and memo carried between turns
async function call(desk, lines, { tenantId = "tenant_b", callerNumber = CALLER } = {}) {
  const heard = [];
  let state = { step: "start", memo: {} };
  for (const speech of [null, ...lines]) {
    const turn = await desk.turn({ tenantId, step: state.step, speech: speech || "", callerNumber, memo: state.memo });
    heard.push(turn);
    if (!turn || turn.hangup) break;
    state = { step: turn.next, memo: turn.memo };
  }
  return heard;
}

test("the caller hears at once that it is an automatic helper, and a question is answered from the owner's words", async () => {
  const h = harness();
  const [hello, answered] = await call(h.desk, ["Do you deliver?"]);
  assert.match(hello.say, /reached Sunrise Repairs\. I'm Kyro, an automatic helper, not a person/);
  assert.equal(hello.next, "ask");
  assert.deepEqual(h.listed(), { tenantId: "tenant_b", workspaceId: "operations", recordType: "business-client", limit: 5 });
  assert.match(answered.say, /^Delivery is free over 50 dollars within 5 km\. Is there anything else\?/);
  assert.equal(answered.next, "ask");
  assert.equal(h.peek().version, 1, "asking saves nothing");
});

test("a question the owner's words do not match goes to the AI with only the business's facts", async () => {
  const model = fakeModel("Yes, we deliver for free on orders over 50 dollars within 5 kilometres.");
  const h = harness({ model });
  const [, answered] = await call(h.desk, ["Can you bring it to my house?"]);
  assert.match(answered.say, /^Yes, we deliver for free/);
  assert.equal(model.calls.length, 1);
  assert.equal(model.calls[0].tenantId, "tenant_b");
  assert.match(model.calls[0].goal, /Business name: Sunrise Repairs[\s\S]*- delivery: Delivery is free/);
  // switched off: no model call, so the caller is offered a message instead
  const off = fakeModel("never");
  const [, none] = await call(harness({ model: off, env: { KYRO_FRONT_DESK_AI: "0" } }).desk, ["Can you bring it to my house?"]);
  assert.match(none.say, /I don't have an answer to that\. I can take a message/);
  assert.equal(off.calls.length, 0);
});

test("with no answer it takes a name and message, saves the caller as a customer, and tells the owner", async () => {
  const h = harness({ model: fakeModel("NO_ANSWER") });
  const heard = await call(h.desk, ["How much to fix a cracked phone screen?", "My name is Amara Okafor.", "Please call me about the screen price."]);
  assert.match(heard[1].say, /I don't have an answer to that\. I can take a message so Sunrise Repairs can call you back\. What is your name\?/);
  assert.equal(heard[1].next, "name");
  assert.match(heard[2].say, /^Thank you, Amara Okafor\. Please say your message now/);
  assert.equal(heard[3].hangup, true);
  assert.match(heard[3].say, /passed on to Sunrise Repairs\. They will call you back at this number\. Goodbye\./);
  const saved = h.peek().data.editable;
  assert.equal(h.peek().provenance.source, "phone-front-desk");
  assert.deepEqual(saved.pageResponses.map(row => [row.kind, row.title, row.name, row.contact, row.answers]), [["phone", "Phone front desk", "Amara Okafor", CALLER, "Message: Please call me about the screen price."]]);
  const person = saved.leads.find(row => row.name === "Amara Okafor");
  assert.deepEqual({ contact: person.contact, type: person.type, stage: person.stage, source: person.source }, { contact: CALLER, type: "customer", stage: "new", source: "page: Phone front desk" });
  assert.equal(person.messageConsent || "", "", "a phone call is not consent to marketing messages");
  assert.match(saved.contactNotes.at(-1).text, /^Left a phone message: Please call me about the screen price\./);
  assert.equal(h.told.length, 1);
  assert.deepEqual([h.told[0].tenantId, h.told[0].userId, h.told[0].title], ["tenant_b", "owner_b", "New phone message: Amara Okafor"]);
  assert.doesNotMatch(h.told[0].body, /screen/, "the message itself is not put in a phone notification");
});

test("asking for a person, an unclear name, a silent turn and saying goodbye are all handled kindly", async () => {
  const h = harness();
  const heard = await call(h.desk, ["Can I talk to the owner?", "", "it's Ben", ""]);
  assert.equal(heard[1].next, "name"); assert.match(heard[1].say, /What is your name\?/);
  assert.equal(heard[2].next, "name"); assert.match(heard[2].say, /Sorry, what is your name\?/);
  assert.match(heard[3].say, /Thank you, Ben\./);
  assert.equal(heard[4].next, "message", "a silent message turn asks again, nothing is saved");
  assert.equal(h.peek().version, 1);
  const [, quiet] = await call(h.desk, [""]);
  assert.match(quiet.say, /didn't catch that/); assert.equal(quiet.next, "ask");
  const [, bye] = await call(h.desk, ["No, that's all."]);
  assert.equal(bye.hangup, true); assert.match(bye.say, /Thank you for calling Sunrise Repairs\. Goodbye\./);
  // a withheld number is still kept, and the caller is not promised a call back to it
  const withheld = await call(harness().desk, ["leave a message", "Grace", "Are you open on Sunday?"], { callerNumber: "" });
  assert.match(withheld.at(-1).say, /They will be in touch\. Goodbye\./);
});

test("the words that mean 'take a message' or 'that's all' are not over-eager", () => {
  for (const said of ["leave a message", "Can I leave him a message", "please take a message", "call me back", "I want to speak to someone", "is this a real person?", "I need a representative"]) assert.ok(MESSAGE_WORDS.test(said), said);
  for (const said of ["Can I pay in person?", "Do you deliver?", "what time do you close", "my message is about delivery prices"]) assert.equal(MESSAGE_WORDS.test(said), false, said);
  for (const said of ["no", "No thanks.", "that's all", "Goodbye", "nothing else"]) assert.ok(DONE_WORDS.test(said), said);
  for (const said of ["no, I want to know about delivery", "nothing works on my phone"]) assert.equal(DONE_WORDS.test(said), false, said);
  assert.equal(callerName("Hi, my name is Amara Okafor."), "Amara Okafor");
  assert.equal(callerName("this is Ben"), "Ben");
  assert.equal(callerName("   "), "");
});

test("a save that meets a newer version is tried again; no business means the old decline is used", async () => {
  const h = harness({ conflicts: 2 });
  const heard = await call(h.desk, ["leave a message", "Chidi", "Is my laptop ready?"]);
  assert.match(heard.at(-1).say, /passed on to Sunrise Repairs/);
  assert.equal(h.peek().data.editable.pageResponses.length, 1);
  assert.equal(await harness({ noBusiness: true }).desk.turn({ tenantId: "tenant_b", step: "start" }), null);
  assert.equal(await harness().desk.turn({ tenantId: "", step: "start" }), null);
  // a broken save: the caller is told honestly, and the call ends
  const broken = harness({ conflicts: 99 });
  const failed = await call(broken.desk, ["leave a message", "Chidi", "Is my laptop ready?"]);
  assert.match(failed.at(-1).say, /couldn't save your message just now/);
  assert.equal(broken.told.length, 0);
});

// ---- server.js: off by default, only on a business's own number, never the platform's line, and signature-checked ----
const SERVER = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8");
function extract(name) {
  const start = SERVER.indexOf(`function ${name}(`);
  const end = SERVER.indexOf("\nfunction ", start + 1);
  return SERVER.slice(start, end);
}

test("server.js: the phone front desk is off unless switched on, and only for a business's own number", () => {
  const sandbox = { process: { env: {} } };
  vm.runInNewContext(`${extract("phoneFrontDeskEnabled")}; this.on = phoneFrontDeskEnabled;`, sandbox);
  assert.equal(sandbox.on({}), false);
  assert.equal(sandbox.on({ PHONE_FRONT_DESK_ENABLED: "1" }), false);
  assert.equal(sandbox.on({ PHONE_FRONT_DESK_ENABLED: "true" }), true);
  const incoming = SERVER.slice(SERVER.indexOf(`url.pathname === "/api/voice/phone/incoming"`), SERVER.indexOf(`url.pathname === "/api/voice/phone/incoming"`) + 1600);
  assert.match(incoming, /validTwilioWebhookSignature[\s\S]*resolveAuthorizedPhoneCaller[\s\S]*phoneFrontDeskEnabled\(process\.env\) && process\.env\.PUBLIC_BASE_URL && businessSpaces\.currentSpace\(\) !== businessSpaces\.DEFAULT_SPACE[\s\S]*phoneScreeningEnabled/);
  const route = SERVER.slice(SERVER.indexOf(`url.pathname === "/api/voice/phone/front-desk"`), SERVER.indexOf(`url.pathname === "/api/voice/phone/screening-gather"`));
  assert.match(route, /validTwilioWebhookSignature\(req, url, body\)[\s\S]*403/);
  assert.match(route, /!phoneFrontDeskEnabled\(process\.env\) \|\| businessSpaces\.currentSpace\(\) === businessSpaces\.DEFAULT_SPACE[\s\S]*<Hangup\/>/);
  const step = extract("phoneFrontDeskStep");
  assert.match(step, /PHONE_FRONT_DESK_MAX_TURNS/);
  assert.match(step, /front-desk:\$\{phoneSessionKey\(body\)\}/, "kept per call, server-side");
  assert.doesNotMatch(step, /front-desk\?/, "nothing the caller said goes into a URL");
  assert.match(step, /tenantId: currentTenantId\(\)/);
});

test("the owner hears the phone messages by voice, and the owner's own call and voicemail words are left alone", () => {
  const pagesVoice = require("../../nexus/business/pages-voice.js");
  const voiceDispatch = require("../../nexus/business/voice-dispatch.js");
  for (const said of ["what phone messages did I get", "any front desk messages?", "read my phone messages", "who called the business", "Kyro, show me messages from the phone"]) {
    assert.equal(pagesVoice.classifyPage(said), "phoneMessages", said);
    assert.equal(voiceDispatch.classify(said), "phoneMessages", `dispatch: ${said}`);
  }
  for (const said of ["call my mom", "send a message to John", "play my voicemail", "who called me"]) assert.notEqual(pagesVoice.classifyPage(said), "phoneMessages", said);
  const editable = { pageResponses: [{ kind: "chat", name: "Web Visitor", answers: "Message: hi" }, { kind: "phone", name: "Amara Okafor", contact: CALLER, at: "2099-03-04 10:00", answers: "Message: Please call me about the screen price." }] };
  assert.equal(pagesVoice.readPage("phoneMessages", { command: "what phone messages did I get", editable, workspace: "Sunrise Repairs" }),
    `"Sunrise Repairs" has 1 phone message. Latest: Amara Okafor, ${CALLER}, 2099-03-04 10:00: Please call me about the screen price.`);
  assert.match(pagesVoice.readPage("phoneMessages", { command: "x", editable: { pageResponses: [] }, workspace: "Sunrise Repairs" }), /no phone messages yet/);
});

test("the demo shop answers its phone without a plan, and no other business does", async () => {
  const { demoPhoneSpace, DEMO_ANSWERS } = require("../../nexus/business/phone-front-desk.js");
  const { tenantIdFor } = require("../../server/businessSpaces.js");
  const paidOn = { NEXUS_REAL_PROVIDER_EXECUTION_ENABLED: "true", NEXUS_BUSINESS_BILLING_ENABLED: "true", STRIPE_SECRET_KEY: "sk_test_made_up" };
  const [demo] = await call(harness({ env: paidOn }).desk, [], { tenantId: tenantIdFor("kyro-demo") });
  assert.match(demo.say, /reached Sunrise Repairs/);
  const [other] = await call(harness({ env: paidOn }).desk, [], { tenantId: tenantIdFor("another-shop") });
  assert.equal(other, null, "a business with no plan still gets the old decline");
  const [off] = await call(harness({ env: { ...paidOn, KYRO_DEMO_PHONE_SPACE: "0" } }).desk, [], { tenantId: tenantIdFor("kyro-demo") });
  assert.equal(off, null);
  assert.equal(demoPhoneSpace({}), "kyro-demo");
  assert.ok(DEMO_ANSWERS.what && DEMO_ANSWERS.hours);
});

test("a caller asked for their name who asks to leave a message is asked for the name again", async () => {
  const h = harness({ model: fakeModel("NO_ANSWER") });
  const heard = await call(h.desk, ["How much is it?", "I want to leave a message", "Amara Okafor"]);
  assert.equal(heard[2].next, "name");
  assert.match(heard[2].say, /What is your name\?/);
  assert.match(heard[3].say, /^Thank you, Amara Okafor/);
});
