"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { businessWritingRequest, writeBusinessDocument } = require("../../nexus/documents/business-writing.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");

// 13 December 2026: six everyday requests tried on the live site, none came out right. Every name and figure below is made up.
const page = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8").replace(/\r\n/g, "\n");
const pageRule = new Function(`${/const KYRO_PAPERWORK = [^\n]*\n/.exec(page)[0]}return KYRO_PAPERWORK;`)();

const WANTED = [
  ["Make an invoice for John Testfarmer for three bags of maize at $40 each.", "invoice"],
  ["Write a quote for painting Mary's shop. $500 for labor and $200 for paint.", "quote"],
  ["Write a quote for catering a wedding for 80 people at $12 a plate.", "quote"],
  ["Give me a receipt for $25 from Grace for a haircut.", "receipt"],
  ["Make a price list for my salon. Haircut, $20. Braids, $80. Wash, $10.", "pricelist"],
  ["Write late payment letter to Peter who owes me $150.", "collection"],
  ["Can you write a letter to Peter who owes me 150 dollars?", "collection"],
  ["Write a reply to a customer who complained that her order was late.", "reply"],
  ["I need a polite response to a bad review.", "reply"]
];
const LEFT_ALONE = ["Give me a quote about success.", "Give me an inspirational quote.", "Send John an invoice.", "Make an invoice and send it to John.", "Show my invoices.", "Record my receipt.", "Write a letter to my landlord.", "Make me a shopping list.", "What is a price list?", "Reply to Grace's text.", "Show me an invoice template."];

test("everyday paperwork is recognised by the server and by the page alike", () => {
  for (const [text, kind] of WANTED) {
    assert.equal(businessWritingRequest(text)?.kind, kind, text);
    assert.equal(pageRule.test(text), true, `page: ${text}`);
  }
  for (const text of LEFT_ALONE) {
    assert.equal(businessWritingRequest(text), null, text);
    assert.equal(pageRule.test(text), false, `page: ${text}`);
  }
});

const RECEIPT = "Receipt\nReceipt number [number]\nDate [date]\nReceived from: Grace\nAmount: $25\nFor: haircut\nPaid by [cash, card or other]\nReceived by [name]";

test("a short receipt is kept, and a model that asks a question instead of writing is not saved", async () => {
  const request = businessWritingRequest("Give me a receipt for $25 from Grace for a haircut.");
  let asked;
  const written = await writeBusinessDocument({ request, text: "x", model: { respond: async input => { asked = input; return RECEIPT; } }, command: {} });
  assert.equal(written.title, "Receipt");
  assert.match(asked.instructions, /Never invent/);
  assert.equal(await writeBusinessDocument({ request, text: "x", model: { respond: async () => "I need to know the name of your business before I can make this receipt for you." }, command: {} }), null);
});

test("paperwork is made without a workspace, while a workspace owner's own invoice command is still recorded", async () => {
  const planner = count => {
    const fake = Object.create(OpenEndedPlanner.prototype);
    Object.assign(fake, { catalog: async () => ({ tools: [{ tool_id: "documents.create", toolId: "documents.create" }], applications: [{ applicationId: "documents" }] }), model: { respond: async () => RECEIPT.replace("Receipt", "Invoice") }, businessWorkspaces: { count: async () => count } });
    return fake;
  };
  const made = await planner(0).writingPlan(businessWritingRequest("Create an invoice for Grace for $50"), { text: "Create an invoice for Grace for $50", tenantId: "t", actorId: "u" });
  assert.equal(made.steps[0].input.format, "docx");
  const source = fs.readFileSync(path.join(__dirname, "../../nexus/brain/planner.js"), "utf8");
  assert.match(source, /const theirs = recorded && !businessVoiceDispatch\.isReadIntent\?\.\(recorded\)/);
});
