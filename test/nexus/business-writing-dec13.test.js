"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { businessWritingRequest, writeBusinessDocument } = require("../../nexus/documents/business-writing.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");
const forms = require("../../public/kyro-intake-forms.js");

const page = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8").replace(/\r\n/g, "\n");
const lead = /const KYRO_OPEN_LEAD = [^\n]*\n/.exec(page)[0];
const rule = /const KYRO_BUSINESS_WRITING = [^\n]*\n/.exec(page)[0];
const pageRule = new Function(`${lead}${rule}return KYRO_BUSINESS_WRITING;`)();

const WANTED = [
  ["Write a proposal to the county workforce board to train twenty young people in farm and small business skills.", "proposal"],
  ["Can you draft a grant proposal for our youth program?", "proposal"],
  ["Write a procedure for opening my bakery in the morning.", "procedure"],
  ["I need a standard operating procedure for cleaning the salon.", "procedure"],
  ["Please create an SOP for closing the shop.", "procedure"],
  ["Make a budget for my food truck for one month.", "budget"],
  ["I want you to prepare a budget for our church event.", "budget"]
];
const LEFT_ALONE = ["Make me a budget.", "Make a budget for my family.", "Make an appointment for a procedure.", "How do I write a proposal?", "Write my sponsorship proposal.", "Write a business plan for my shop.",
  "Show me a proposal template.", "Walk me through the procedure.", "Write a letter to my landlord.", "What is the procedure for registering a business?"];

test("proposals, procedures and business budgets are recognised, by the server and by the page alike", () => {
  for (const [text, kind] of WANTED) {
    assert.equal(businessWritingRequest(text)?.kind, kind, text);
    if (kind !== "proposal") assert.equal(pageRule.test(text), true, `page: ${text}`); // a proposal is already claimed by the page's own document rule
  }
  for (const text of LEFT_ALONE) assert.equal(businessWritingRequest(text), null, text);
  for (const text of ["Make me a budget.", "Make a budget for my family.", "Make an appointment for a procedure.", "Walk me through the procedure.", "Write a letter to my landlord."]) assert.equal(pageRule.test(text), false, `page: ${text}`);
});

test("a business budget is not the personal money interview, and a personal one still is", () => {
  assert.equal(forms.isMoneyPlanRequest("Make a budget for my food truck for one month."), false);
  assert.equal(forms.isMoneyPlanRequest("Make a budget for my bakery."), false);
  assert.equal(forms.isMoneyPlanRequest("Make me a budget."), true);
});

const WRITTEN = `Opening the Bakery\nPurpose\n- Open safely and on time.\nSteps\n1. Unlock the door and turn on the lights.\n2. Check the fridge temperature and write it down.\n3. Wash hands, put on an apron.\n4. Turn on the oven.\nApproved by [name], [date].`;

test("the writer is given the outline and told never to invent; a failed or empty reply is left to the ordinary path", async () => {
  let asked;
  const made = await writeBusinessDocument({ request: { kind: "procedure" }, text: "Write a procedure for opening my bakery.", model: { respond: async r => { asked = r; return WRITTEN; } }, command: { tenantId: "t" } });
  assert.equal(made.title, "Opening the Bakery");
  assert.match(asked.instructions, /Never invent/);
  assert.match(asked.instructions, /Steps \(numbered/);
  for (const reply of ["ok", null]) assert.equal(await writeBusinessDocument({ request: { kind: "budget" }, text: "x", model: { respond: async () => reply }, command: {} }), null);
  assert.equal(await writeBusinessDocument({ request: { kind: "budget" }, text: "x", model: { respond: async () => { throw new Error("down"); } }, command: {} }), null);
});

test("the planner saves it as a Word file without calling the planning model", async () => {
  let planned = 0;
  const planner = new OpenEndedPlanner({ model: { plan: async () => { planned += 1; return null; }, respond: async () => WRITTEN },
    memory: { search: async () => [] }, tools: { list: async () => [{ tool_id: "documents.create" }] }, applications: { list: () => [{ applicationId: "documents" }] } });
  const plan = await planner.plan({ command: { text: "Write a procedure for opening my bakery in the morning.", tenantId: "t", actorId: "u" }, context: {} });
  assert.equal(plan.steps[0].toolId, "documents.create");
  assert.equal(plan.steps[0].input.format, "docx");
  assert.match(plan.steps[0].input.content, /Unlock the door/);
  assert.equal(planned, 0);
});
