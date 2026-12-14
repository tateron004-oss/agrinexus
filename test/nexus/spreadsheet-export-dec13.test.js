"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spreadsheetRequest, moneyCsv, customersCsv, cell } = require("../../nexus/documents/spreadsheet-export.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");

// 13 December 2026: sales, expenses and customers saved as a spreadsheet. Every name and figure below is made up.

test("what asks for a spreadsheet, and what does not", () => {
  assert.deepEqual(spreadsheetRequest("Save my sales and expenses as a spreadsheet."), { money: true, customers: false });
  assert.deepEqual(spreadsheetRequest("Can you make a spreadsheet of my customers?"), { money: false, customers: true });
  assert.deepEqual(spreadsheetRequest("Export my customer list to Excel"), { money: false, customers: true });
  assert.deepEqual(spreadsheetRequest("Download my books for my bookkeeper"), { money: true, customers: false });
  assert.deepEqual(spreadsheetRequest("Give me my sales and customers as a CSV file"), { money: true, customers: true });
  for (const said of ["Show my sales", "How much did I sell today?", "What is a spreadsheet?", "Make a budget for my food truck", "Send my customers a message", "Teach me Excel"]) assert.equal(spreadsheetRequest(said), null, said);
});

test("the page claims the same sentences the server makes a file from", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  const rule = new RegExp(app.match(/const KYRO_SPREADSHEET = \/(.+)\/i;/)[1], "i");
  for (const said of ["Save my sales and expenses as a spreadsheet.", "Can you make a spreadsheet of my customers?", "Export my customer list to Excel", "Download my books for my bookkeeper"]) assert.ok(rule.test(said), said);
  for (const said of ["Show my sales", "Teach me Excel", "What is a spreadsheet?"]) assert.ok(!rule.test(said), said);
});

test("the rows are the person's own records, and a cell can never run as a formula", () => {
  const money = moneyCsv([{ data: { day: "2099-01-02", type: "expense", category: "seed", item: "maize seed, 2 bags", amount: 40, currency: "USD", unpaid: true } }],
    [{ data: { info: { businessName: "Sunrise Repairs" }, editable: { transactions: [{ date: "2099-01-01", type: "income", category: "sales", amount: 90, currency: "USD", description: "=cmd()" }] } } }]);
  const lines = money.text.split("\r\n");
  assert.equal(money.count, 2);
  assert.equal(lines[0], "Date,Type,Category,Item or note,Who,Amount,Currency,Paid,From");
  assert.equal(lines[1], "2099-01-01,Sale or income,sales,'=cmd(),,90,USD,Yes,Sunrise Repairs");
  assert.equal(lines[2], "2099-01-02,Expense,seed,\"maize seed, 2 bags\",,40,USD,No,My books");
  assert.equal(cell("+15550001111"), "+15550001111");
  assert.equal(cell("@sum(A1)"), "'@sum(A1)");
  const people = customersCsv([{ data: { name: "Grace Example", phone: "+15550002222", role: "buyer" } }], []);
  assert.match(people.text, /Grace Example,\+15550002222,buyer/);
});

test("the planner saves the spreadsheet as a file without the model, and says so when there is nothing yet", async () => {
  const catalog = { tools: [{ toolId: "documents.create" }], applications: [{ applicationId: "documents" }] };
  const made = async rows => {
    const fake = Object.create(OpenEndedPlanner.prototype);
    Object.assign(fake, { catalog: async () => catalog, farmWork: { store: { list: async ({ collection }) => (collection === "money" ? rows : []) } }, businessWorkspaces: {} });
    return fake.spreadsheetPlan({ money: true, customers: false }, { text: "Save my sales as a spreadsheet", tenantId: "t", actorId: "u" }, {});
  };
  const plan = await made([{ data: { day: "2099-01-02", type: "income", amount: 5, currency: "USD" } }]);
  assert.equal(plan.application, "documents");
  assert.equal(plan.steps[0].toolId, "documents.create");
  assert.equal(plan.steps[0].input.format, "csv");
  assert.match(plan.steps[0].title, /^Create Sales and expenses \d{4}-\d\d-\d\d$/);
  const none = await made([]);
  assert.equal(none.steps.length, 0);
  assert.match(none.response, /nothing to put in a spreadsheet/);
});

test("a very long book keeps the newest whole rows and says how many were left out, and the file is written as a spreadsheet", async t => {
  const rows = Array.from({ length: 2000 }, (_, index) => ({ data: { day: `2099-01-01`, type: "income", amount: index, currency: "USD", item: "an item with a fairly long description" } }));
  const money = moneyCsv(rows, []);
  assert.ok(money.text.length <= 50000);
  assert.ok(money.left > 0);
  assert.equal(money.count + money.left, 2000);
  assert.ok(money.text.endsWith("My books"));
  const os = require("node:os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kyro-sheet-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const exporter = require("../../server/providers/exportProvider.js");
  const made = await exporter.exportDocument({ title: "Customers", content: "Name,Type\r\nGrace Example,buyer", format: "csv", spreadsheet: true, confirmed: true, userConfirmed: true }, { NEXUS_EXPORT_DIR: dir, NEXUS_DOCUMENT_EXPORT_ENABLED: "true", NEXUS_EXPORT_ENABLED: "true" });
  const file = made.body?.data?.filename;
  assert.match(String(file), /\.csv$/, JSON.stringify(made.body).slice(0, 200));
  assert.equal(fs.readFileSync(path.join(dir, file), "utf8"), "\uFEFFName,Type\r\nGrace Example,buyer\r\n");
});
