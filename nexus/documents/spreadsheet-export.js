"use strict";

// SAVE MY SALES, EXPENSES OR CUSTOMERS AS A SPREADSHEET (13 December 2026): a file the owner can hand to a bookkeeper. It is a CSV (opens in Excel and Google Sheets), saved as a document
// with a Download button. It holds only what the person recorded: the farm and shop books (nexus/farmwork) and the business workspace's money entries and contacts. Nothing is worked out or guessed.
//   spreadsheetRequest(text) -> { money: boolean, customers: boolean } | null
//   moneyCsv(farmRows, clients) / customersCsv(farmParties, clients) -> { text, count }

const LEAD = "^(?:(?:please|kyro|nexus|hey kyro|hey|ok|okay)[, ]+|(?:can|could|would) you\\s+(?:please\\s+)?)*";
const ONE = "(?:sales|expenses?|income|spending|costs|money(?: records?)?|books|transactions|records|customers?(?: list)?|clients?(?: list)?|buyers|leads|contacts(?: list)?)";
const WHAT = `(?:all\\s+(?:of\\s+)?)?(?:my|our|the)\\s+(?:business\\s+|shop\\s+|farm\\s+)?(${ONE}(?:(?:\\s*,\\s*|\\s+and\\s+)(?:(?:my|our|the)\\s+)?${ONE})*)`;
const SHEET = "(?:spread\\s?sheet|excel(?:\\s+(?:file|sheet))?|csv(?:\\s+file)?)";
const FOR = "(?:\\s+for\\s+(?:my|our|the)\\s+(?:accountant|bookkeeper|book keeper|tax (?:person|preparer)|records|taxes))?(?:\\s+please)?[.!?]*$";
const PATTERNS = [
  new RegExp(`${LEAD}(?:save|export|download|put|turn|get|give me|make|create)\\s+(?:me\\s+)?(?:a copy of\\s+)?${WHAT}\\s+(?:as|to|into|in|on)\\s+(?:a\\s+|an\\s+)?${SHEET}${FOR}`, "i"),
  new RegExp(`${LEAD}(?:make|create|give me|get me|send me|i need|i want)\\s+(?:me\\s+)?(?:a|an)\\s+${SHEET}\\s+(?:of|with|for|from)\\s+${WHAT}${FOR}`, "i"),
  new RegExp(`${LEAD}(?:export|download)\\s+${WHAT}${FOR}`, "i")
];

function spreadsheetRequest(text) {
  const said = String(text || "").replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
  if (!said || said.length > 200) return null;
  for (const pattern of PATTERNS) {
    const found = pattern.exec(said);
    if (!found) continue;
    const what = found[1].toLowerCase();
    const customers = /customer|client|buyer|lead|contact/.test(what);
    const money = /sales|expense|income|spending|cost|money|books|transaction|record(?!s? list)/.test(what.replace(/(?:customer|client|contact)s? (?:list|records?)/g, ""));
    return { money: money || !customers, customers };
  }
  return null;
}

// A cell a spreadsheet program would run as a formula ("=...", "+...", "@...") is written as plain text.
function cell(value) {
  let text = String(value ?? "").replace(/\r?\n/g, " ").trim();
  if (typeof value !== "number" && /^[=+\-@\t]/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text) && !/^\+\d[\d ()-]+$/.test(text)) text = `'${text}`;
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
// A saved document holds at most 50,000 characters (documents/executor.js), and a cut there would break a row in half: the newest whole rows are kept and the caller is told how many were left out.
const MAX_CHARACTERS = 49000;
function table(header, rows) {
  const head = header.map(cell).join(",");
  const lines = rows.map(row => row.map(cell).join(","));
  let size = head.length;
  let from = lines.length;
  while (from > 0 && size + lines[from - 1].length + 2 <= MAX_CHARACTERS) { size += lines[from - 1].length + 2; from -= 1; }
  return { text: [head, ...lines.slice(from)].join("\r\n"), count: rows.length - from, left: from };
}

function moneyCsv(farmRows = [], clients = []) {
  const rows = [];
  for (const record of farmRows) {
    const data = record?.data || {};
    rows.push([data.day || "", data.type === "expense" ? "Expense" : "Sale or income", data.category || "", data.item || data.note || "", data.party || "", Number(data.amount) || 0, data.currency || "", data.unpaid ? "No" : "Yes", "My books"]);
  }
  for (const client of clients) {
    const name = client?.data?.info?.businessName || "Business";
    for (const row of client?.data?.editable?.transactions || []) rows.push([row.date || "", row.type === "expense" ? "Expense" : "Sale or income", row.category || "", row.description || "", row.donor || row.party || "", Number(row.amount) || 0, row.currency || "", "Yes", name]);
  }
  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return table(["Date", "Type", "Category", "Item or note", "Who", "Amount", "Currency", "Paid", "From"], rows);
}

function customersCsv(farmParties = [], clients = []) {
  const rows = [];
  for (const record of farmParties) {
    const data = record?.data || {};
    rows.push([data.name || "", data.phone || "", data.role || "", data.products || "", data.area || "", "", "My contacts"]);
  }
  for (const client of clients) {
    const name = client?.data?.info?.businessName || "Business";
    for (const row of client?.data?.editable?.leads || []) rows.push([row.name || "", row.contact || "", row.type || "", row.need || "", row.stage || "", row.followUpDate || "", name]);
  }
  return table(["Name", "Phone or email", "Type", "Need or products", "Stage or area", "Follow up on", "From"], rows);
}

module.exports = Object.freeze({ spreadsheetRequest, moneyCsv, customersCsv, cell });
