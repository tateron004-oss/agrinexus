"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const publicPages = require("../../nexus/pages/public-pages.js");
const receptionist = require("../../nexus/pages/receptionist.js");
const { normalizeEditable } = require("../../nexus/business/service.js");

// 6 December 2026, Kyro for Business: the web chat's front desk. The owner's written answers are still tried first, word for word. When none matches (or the customer asks in another
// language), the AI model answers ONLY from the business's written facts, in the customer's language; when the facts do not cover it, the page offers to take a message as before.
// Every name, number and business below is made up.

const AT = new Date("2099-03-04T07:00:00Z");
const ANSWERS = [
  { topic: "delivery", answer: "Delivery is free over 50 dollars within 5 km." },
  { topic: "", answer: "We accept cash and mobile money." }
];
const HOURS = [{ day: "Monday", open: "08:00", close: "18:00" }, { day: "Saturday", open: "09:00", close: "13:00" }];

// a stand-in model: records what it was asked and replies as told
function fakeModel(reply) {
  const calls = [];
  return { calls, async respond(request) { calls.push(request); return typeof reply === "function" ? reply(request) : reply; } };
}

test("the front desk sees only the business's facts and its strict rules, and answers in the customer's language", async () => {
  const model = fakeModel("Sí, la entrega es gratis para pedidos de más de 50 dólares dentro de 5 km.");
  const editable = { chatAnswers: ANSWERS, hours: HOURS };
  const got = await receptionist.receptionistAnswer({ model, editable, businessName: "Mama Grace Bakery", question: "¿Hacen entregas a domicilio?", tenantId: "tenant_1" });
  assert.deepEqual(got, { kind: "ai", text: "Sí, la entrega es gratis para pedidos de más de 50 dólares dentro de 5 km." });
  const [call] = model.calls;
  assert.equal(call.tenantId, "tenant_1", "the business's own AI budget is charged");
  assert.match(call.goal, /Business name: Mama Grace Bakery/);
  assert.match(call.goal, /Opening hours: .*Monday: 8 AM to 6 PM/);
  assert.match(call.goal, /- delivery: Delivery is free over 50 dollars within 5 km\./);
  assert.match(call.goal, /- : We accept cash and mobile money\./);
  assert.match(call.goal, /CUSTOMER'S QUESTION:\n¿Hacen entregas a domicilio\?/);
  assert.match(call.instructions, /ONLY the business facts/);
  assert.match(call.instructions, /NO_ANSWER/);
  assert.match(call.instructions, /same language the customer wrote in/);
  assert.match(call.instructions, /not a person/);
  assert.ok(call.instructions.length <= 2000, "fits the model's instruction limit");
  // no hours saved: the model is told so, and is never handed an assumed 9 to 5
  assert.match(receptionist.factsOf({ chatAnswers: [], hours: [] }, "Shop"), /Opening hours: not written down\.[\s\S]*no other answers yet/);
});

test("the front desk stays quiet when the facts do not answer, when there is no model, and when anything fails", async () => {
  const editable = { chatAnswers: ANSWERS, hours: HOURS };
  const ask = model => receptionist.receptionistAnswer({ model, editable, businessName: "Shop", question: "How much is a wedding cake?" });
  assert.equal(await ask(fakeModel("NO_ANSWER")), null);
  assert.equal(await ask(fakeModel("  NO_ANSWER.  ")), null);
  assert.equal(await ask(fakeModel(null)), null);
  assert.equal(await ask(fakeModel("")), null);
  assert.equal(await ask(null), null);
  assert.equal(await ask({}), null);
  assert.equal(await ask({ async respond() { throw Object.assign(new Error("budget used up"), { code: "cost_budget_exceeded" }); } }), null);
  const slow = { respond: () => new Promise(resolve => setTimeout(() => resolve("too late"), 200)) };
  assert.equal(await receptionist.receptionistAnswer({ model: slow, editable, question: "hi there", timeoutMs: 20 }), null, "a slow model never holds the page up");
  assert.equal(await receptionist.receptionistAnswer({ model: fakeModel("x"), editable, question: "   " }), null, "an empty question asks nothing");
  const long = await ask(fakeModel("a ".repeat(2000)));
  assert.ok(long.text.length <= 700, "a long reply is cut short");
});

// ---- the public chat page, with the same stand-ins the web chat tests use ----
function harness({ model, env = {}, runtimeModel = undefined } = {}) {
  const page = { slug: "ask-us-k3m9x2qa", kind: "chat", title: "Ask Us", headline: "Ask Us", body: "Ask a question.", button: "Ask", fields: "", status: "on", askConsent: "yes", minutes: 0, daysAhead: 0, zone: "Africa/Nairobi", createdOn: "2099-03-01" };
  const editable = normalizeEditable({ businessName: "Mama Grace Bakery" }, { pages: [page], chatAnswers: ANSWERS, hours: HOURS });
  const record = { tenant_id: "tenant_1", owner_id: "owner_1", record_id: "rec_1", version: 1, data: { info: { businessName: "Mama Grace Bakery" }, editable } };
  let updates = 0;
  const repository = {
    async findPageRecord({ slug }) { return slug === page.slug ? JSON.parse(JSON.stringify(record)) : null; },
    async update() { updates += 1; return record; }
  };
  const clock = { at: AT.getTime() };
  const active = { businessRecords: repository, ...(runtimeModel ? { planner: { model: runtimeModel } } : {}) };
  const handler = publicPages.createPublicPages({ runtime: async () => active, env: { PUBLIC_PAGES_SECRET: "test-secret", ...env }, now: () => new Date(clock.at), logger: { error() {} }, ...(model !== undefined ? { model } : {}) });
  return { handler, clock, updates: () => updates };
}
function request(method, pathName, form = null) {
  const body = form ? new URLSearchParams(form).toString() : "";
  const req = Readable.from(body ? [Buffer.from(body)] : []);
  Object.assign(req, { method, headers: { ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}), "x-forwarded-for": "10.0.0.9" }, socket: { remoteAddress: "10.0.0.9" } });
  const res = { status: 0, body: "", writeHead(status) { this.status = status; }, end(chunk) { this.body += chunk || ""; } };
  return { req, res, url: { pathname: pathName } };
}
const PATH = "/p/ask-us-k3m9x2qa";
const tokenOf = html => /name="t" value="([^"]+)"/.exec(html)[1];
async function ask(h, q) {
  const opened = request("GET", PATH); await h.handler.handle(opened.req, opened.res, opened.url); h.clock.at += 4000;
  const r = request("POST", PATH, { act: "ask", q, website: "", t: tokenOf(opened.res.body) });
  await h.handler.handle(r.req, r.res, r.url);
  return { status: r.res.status, body: r.res.body };
}

test("a customer asking in Spanish is answered by the front desk from the owner's words, and asking still saves nothing", async () => {
  const model = fakeModel("Sí, la entrega es gratis para pedidos de más de 50 dólares dentro de 5 km.");
  const h = harness({ runtimeModel: model });
  const got = await ask(h, "¿Hacen entregas a domicilio?");
  assert.equal(got.status, 200);
  assert.match(got.body, /Sí, la entrega es gratis para pedidos de más de 50 dólares/);
  assert.doesNotMatch(got.body, /I do not have an answer/);
  assert.doesNotMatch(got.body, /<details open>/, "answered, so the message form stays closed");
  assert.match(got.body, /automatic helper, not a person/, "the page still says it is not a person");
  assert.equal(model.calls.length, 1); assert.equal(model.calls[0].tenantId, "tenant_1");
  assert.equal(h.updates(), 0, "asking saves nothing");
});

test("the owner's written answer still wins word for word, and the model is not even asked", async () => {
  const model = fakeModel("something else");
  const got = await ask(harness({ model }), "Do you deliver?");
  assert.match(got.body, /Delivery is free over 50 dollars within 5 km\./);
  assert.equal(model.calls.length, 0);
});

test("when the facts do not cover it, the page offers to take a message exactly as before", async () => {
  const model = fakeModel("NO_ANSWER");
  const got = await ask(harness({ model }), "How much is a wedding cake?");
  assert.match(got.body, /I do not have an answer to that/);
  assert.match(got.body, /<details open>/);
  assert.equal(model.calls.length, 1);
});

test("a model that fails, no model at all, or KYRO_FRONT_DESK_AI=0 leaves the old chat working", async () => {
  const broken = { async respond() { throw new Error("provider down"); } };
  assert.match((await ask(harness({ model: broken }), "How much is a wedding cake?")).body, /I do not have an answer to that/);
  assert.match((await ask(harness(), "How much is a wedding cake?")).body, /I do not have an answer to that/, "a runtime with no planner");
  const off = fakeModel("should not be used");
  assert.match((await ask(harness({ model: off, env: { KYRO_FRONT_DESK_AI: "0" } }), "How much is a wedding cake?")).body, /I do not have an answer to that/);
  assert.equal(off.calls.length, 0);
  // what the model says is shown as text, never as page code
  const sly = fakeModel("<script>alert(1)</script> We accept mobile money.");
  const shown = await ask(harness({ model: sly }), "¿Puedo pagar con el móvil?");
  assert.doesNotMatch(shown.body, /<script>alert/); assert.match(shown.body, /&lt;script&gt;alert/);
});
