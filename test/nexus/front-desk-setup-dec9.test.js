"use strict";
// "Set up my front desk" (owner, 9 Dec 2026): eight questions for any small business, from cooking to washing windows, saved after one yes as chat answers, opening hours and an Ask Us chat page.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const forms = require("../../public/kyro-intake-forms.js");
const engineApi = require("../../public/kyro-voice-intake.js");
const setup = require("../../nexus/business/front-desk-setup.js");
const dispatch = require("../../nexus/business/voice-dispatch.js");
const { structuredIntakePlan } = require("../../nexus/intake/structured-intakes.js");
const { answerFor } = require("../../nexus/pages/chat-answer.js");

const WINDOWS = { what: "We wash windows for homes and shops", area: "Stockton and Lodi", price: "About 5 dollars a window, free estimates",
  hours: "Monday to Friday 8 to 6, Saturday 9 to 1, closed Sunday", book: "Call us or leave a message here", travel: "We come to you",
  pay: "Cash, cards and Zelle", problem: "If we miss a spot we come back free" };

function fakeBusiness(editable) {
  const writes = [];
  const client = { record_id: "biz-test-1", version: 3, data: { info: { businessName: "Test Window Co" }, editable } };
  const businessRequest = async ({ method, pathname, body }) => {
    if (method === "GET" && pathname === "/api/nexus/runtime/business/clients") return { body: { clients: [client] } };
    if (method === "PUT") { writes.push(body); client.data.editable = body.editable; client.version += 1; return { body: { ok: true } }; }
    throw new Error(`unexpected ${method} ${pathname}`);
  };
  return { businessRequest, writes, client };
}

test("the request words start the interview, and other front desk sentences are left alone", () => {
  for (const said of ["Set up my front desk", "Kyro, set up my front desk.", "help me set up the front desk for my business", "front desk setup", "teach my front desk", "I want to set up my AI front desk", "set up my front desk again please"]) {
    assert.equal(forms.isFrontDeskSetupRequest(said), true, said);
  }
  for (const said of ["subscribe to the front desk plan", "what phone messages did the front desk get", "create a chat page called Ask Us", "when someone asks about delivery, tell them it is free", "set my hours Monday to Friday 9 to 5", "how does the front desk work?"]) {
    assert.equal(forms.isFrontDeskSetupRequest(said), false, said);
  }
});

test("the interview asks the eight questions one at a time and hands every answer to the server", () => {
  let clock = 0;
  const engine = engineApi.create(forms.frontDeskSetup, { now: () => (clock += 10000) });
  const first = engine.start();
  assert.match(first.say, /eight short questions/);
  assert.match(first.say, /What does your business do or sell\?/);
  let decision;
  const answers = [WINDOWS.what, WINDOWS.area, "skip", WINDOWS.hours, WINDOWS.book, WINDOWS.travel, WINDOWS.pay, WINDOWS.problem];
  for (const answer of answers) decision = engine.handleUtterance(answer, { id: String(clock) });
  assert.equal(decision.action, "submit", "no read-back of its own: the server reads everything back before the yes");
  const request = forms.frontDeskSetup.toRequest(decision.values);
  assert.deepEqual(Object.keys(request).sort(), ["area", "book", "hours", "pay", "problem", "travel", "what"].sort());
  assert.equal(request.price, undefined, "a skipped question sends nothing");
});

test("the finished interview becomes one business step that waits for a yes", () => {
  const plan = structuredIntakePlan("front-desk-setup", { ...WINDOWS, extra: "ignored" });
  assert.equal(plan.application, "business");
  assert.equal(plan.steps.length, 1);
  assert.equal(plan.steps[0].toolId, "business.manage");
  assert.equal(plan.steps[0].input.command, setup.SAVE_COMMAND);
  assert.equal(plan.steps[0].input.args.frontDesk.what, WINDOWS.what);
  assert.equal(plan.steps[0].input.args.frontDesk.extra, undefined);
  assert.throws(() => structuredIntakePlan("front-desk-setup", { area: "Stockton" }), error => error.code === "front_desk_setup_incomplete");
  assert.equal(dispatch.classify(setup.SAVE_COMMAND), "frontDeskSetup");
  assert.notEqual(dispatch.classify("set up my front desk"), "frontDeskSetup", "only the page's own sentence saves");
});

test("before the yes every answer is read back; after it the answers, hours and an Ask Us page are saved", async () => {
  const { businessRequest, writes, client } = fakeBusiness({ chatAnswers: [{ topic: "parking", answer: "Free parking behind the shop." }], pages: [] });
  const asked = await dispatch.run({ command: setup.SAVE_COMMAND, args: { frontDesk: WINDOWS }, confirmed: false, businessRequest, timeZone: "America/Los_Angeles" });
  assert.equal(asked.status, "needs-confirmation");
  assert.equal(writes.length, 0, "nothing is written before the yes");
  for (const words of ["We wash windows for homes and shops.", "About 5 dollars a window, free estimates.", "8 AM to 6 PM on Mondays", "closed on Sundays", "Cash, cards and Zelle.", "chat page called Ask Us", "Should I go ahead?"]) {
    assert.ok(asked.response.includes(words), words);
  }
  const done = await dispatch.run({ command: setup.SAVE_COMMAND, args: { frontDesk: WINDOWS }, confirmed: true, businessRequest, timeZone: "America/Los_Angeles" });
  assert.equal(done.status, "completed");
  assert.match(done.response, /Your front desk is set up, with 7 answers and your opening hours/);
  assert.match(done.response, /\/p\/ask-us-/);
  const saved = client.data.editable;
  assert.equal(saved.chatAnswers.length, 8, "the 7 answers plus the owner's own parking answer");
  assert.ok(saved.chatAnswers.some(row => row.topic === "parking"), "the owner's other answers are kept");
  assert.equal(saved.hours.find(row => row.day === "saturday").close, "13:00");
  assert.equal(saved.hours.some(row => row.day === "sunday"), false);
  assert.equal(saved.pages.filter(page => page.kind === "chat").length, 1);
  // what a customer asks is answered from it
  assert.equal(answerFor(saved, "How much does it cost?").text, "About 5 dollars a window, free estimates.");
  assert.equal(answerFor(saved, "Do you take cards?").text, "Cash, cards and Zelle.");
  assert.equal(answerFor(saved, "Are you open Saturday?").text, "Saturday: 9 AM to 1 PM.");

  // saying it again replaces the setup's answers, keeps the owner's own, and makes no second chat page
  const again = await dispatch.run({ command: setup.SAVE_COMMAND, args: { frontDesk: { what: "We cater parties and family dinners", hours: "by appointment only" } }, confirmed: true, businessRequest });
  assert.equal(again.status, "completed");
  const after = client.data.editable;
  assert.deepEqual(after.chatAnswers.map(row => row.topic).sort(), ["hours and the days we are available", "parking", "services, products and what we offer"].sort());
  assert.equal(after.chatAnswers.find(row => row.topic.startsWith("hours")).answer, "By appointment only.", "hours that are not a timetable are kept in the owner's words");
  assert.equal(after.pages.filter(page => page.kind === "chat").length, 1);
});

test("without what the business does nothing is saved", async () => {
  const { businessRequest, writes } = fakeBusiness({ chatAnswers: [], pages: [] });
  const result = await dispatch.run({ command: setup.SAVE_COMMAND, args: { frontDesk: { area: "Fresno" } }, confirmed: true, businessRequest });
  assert.equal(result.status, "needs-input");
  assert.equal(writes.length, 0);
});

test("opening hours are read only when every part is a timetable", () => {
  const ctx = { editable: {}, workspace: "Shop", today: "2026-12-09" };
  assert.deepEqual(setup.hoursFrom("Monday, Wednesday and Friday 9 to 5", ctx).hours.map(row => row.day), ["monday", "wednesday", "friday"]);
  assert.equal(setup.hoursFrom("Tuesday through Saturday 10 AM to 7 PM and closed Sunday and Monday", ctx).hours.length, 5);
  assert.equal(setup.hoursFrom("Mon-Fri 9-5", ctx).hours.length, 5);
  for (const words of ["by appointment only", "it depends on the season", "Saturday", "we open at noon", "24 hours"]) assert.equal(setup.hoursFrom(words, ctx), null, words);
});

test("the yes question for a business step is made with the step's answers", () => {
  const spine = fs.readFileSync(path.join(__dirname, "../../nexus/runtime/behavior-spine.js"), "utf8");
  assert.ok(spine.includes("this.businessPreview({ command: step.input?.command, args: step.input?.args, context })"));
  const executor = fs.readFileSync(path.join(__dirname, "../../nexus/business/authoritative-executor.js"), "utf8");
  assert.ok(executor.includes("return async function preview({ command, args, context }) {"));
});

test("the page starts the interview by voice and typed, and takes the yes itself", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  assert.ok(app.includes("window.KyroIntakeForms?.isFrontDeskSetupRequest?.(trimmed)"));
  assert.ok(app.includes("window.KyroIntakeForms?.isFrontDeskSetupRequest?.(text)"));
  assert.ok(app.includes("window.KyroIntakeForms?.isTelehealthRequest?.(command) || window.KyroIntakeForms?.isFrontDeskSetupRequest?.(command) || window.KyroCapture"), "the voice model is kept out while the interview runs");
  assert.ok(app.includes('intakeId: "front-desk-setup"'));
  assert.ok(app.includes("nexusPendingBehaviorConfirmation = { taskId: result.taskId, stepId: result.outcome.pendingStepId };"));
  assert.ok(app.includes('if (id === "front-desk-setup"'));
});
