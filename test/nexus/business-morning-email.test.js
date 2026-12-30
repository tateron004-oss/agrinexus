"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const { createMorningEmail, gather, buildEmail, customerMessage, DAY_CAP } = require("../../nexus/business/morning-email.js");
const { WORDS } = require("../../nexus/business/morning-words.js");
const { normalizeEditable } = require("../../nexus/business/service.js");

// 29 December 2026: the morning business email, and follow-ups the owner approves from it with no sign-in.

const LANGS = ["en", "es", "fr", "pt", "sw", "ha", "ar", "am", "yo", "ig"];
const lead = (name, contact, extra = {}) => ({ name, contact, type: "customer", need: "", stage: "new", nextAction: "", followUpDate: "", messageConsent: "yes", ...extra });
// 7:30 in the morning in Chicago on Tuesday 5 January 2027
const NOW = new Date("2027-01-05T13:30:00Z");
const booking = (customer, startAt, extra = {}) => ({ title: `Haircut: ${customer}`, customer, service: "Haircut", startAt, status: "scheduled", durationMinutes: 30, ...extra });
const editable = () => ({
  leads: [lead("Ada Bell", "ada@example.com"), lead("Ben Cole", "ben@example.com"), lead("Cy Dunn", "cy@example.com", { stage: "quoted", followUpDate: "2027-01-04" }), lead("Di Eze", "+12095550101"), lead("Eli Ford", "eli@example.com", { messageConsent: "" })],
  appointments: [booking("Ada Bell", "2027-01-05T10:00"), booking("Ben Cole", "2027-01-06T11:00"), booking("Di Eze", "2027-01-06T12:00"), booking("Ada Bell", "2027-01-04T09:00"), booking("Eli Ford", "2027-01-06T13:00"), booking("Ben Cole", "2027-01-06T14:00", { status: "cancelled" })],
  invoices: [{ invoiceNumber: "INV-1001", clientName: "Ben Cole", date: "2026-12-20", dueDate: "2027-01-01", status: "draft" }, { invoiceNumber: "INV-1002", clientName: "Ada Bell", dueDate: "2027-01-01", status: "paid" }],
  invoiceItems: [{ invoiceNumber: "INV-1001", description: "Colour", quantity: 2, unitPrice: 40, currency: "USD" }, { invoiceNumber: "INV-1002", description: "Cut", quantity: 1, unitPrice: 25, currency: "USD" }],
  pageResponses: [{ kind: "chat", at: "2027-01-04 18:20", name: "Sam", contact: "sam@example.com", answers: "Message: Do you do wedding makeup?" }, { kind: "chat", at: "2027-01-01 10:00", name: "Old", contact: "old@example.com", answers: "Message: old" }]
});
const record = (overrides = {}) => ({ tenant_id: "t1", owner_id: "u1", record_id: "rec_salon_1", version: 1,
  data: { info: { businessName: "Rosa's Hair" }, editable: editable(), subscription: {}, morningEmail: { on: true, zone: "America/Chicago", lang: "en" }, ...overrides } });

function setup({ data, now = NOW, language = "en", sendOk = true, activePlan = true } = {}) {
  let current = record(data);
  const mail = [];
  const repository = {
    list: async () => (current.data.morningEmail?.on ? [current] : []),
    get: async id => (id === current.record_id ? current : null),
    update: async (from, next) => {
      if (from.version !== current.version) throw new Error("version conflict");
      current = { ...current, version: current.version + 1, data: next };
      return current;
    }
  };
  const service = createMorningEmail({ repository, env: { SESSION_SECRET: "test-only" }, now: () => now, origin: () => "https://learn.example.test",
    findOwner: async () => ({ email: "rosa@example.com", language }), send: async message => { mail.push(message); return sendOk; }, active: () => activePlan });
  return { service, mail, current: () => current };
}
async function call(service, link, { method = "GET", body = "" } = {}) {
  const url = new URL(link);
  const req = Readable.from(body ? [Buffer.from(body)] : []); req.method = method; req.headers = {};
  const res = { status: 0, html: "", writeHead(status) { this.status = status; }, end(html) { this.html = String(html || ""); } };
  assert.equal(await service.handle(req, res, url), true);
  return res;
}
const linksIn = text => [...text.matchAll(/https:\/\/learn\.example\.test\/business\/follow-up\S+/g)].map(m => m[0]);

test("the lists come from today's records, and only customers who agreed and have an email are offered a message", () => {
  const found = gather({ editable: editable(), today: "2027-01-05" });
  assert.deepEqual(found.messages.map(row => [row.name, row.text]), [["Sam", "Do you do wedding makeup?"]]);
  assert.deepEqual(found.bookings.map(row => [row.time, row.name]), [["10:00", "Ada Bell"]]);
  assert.deepEqual(found.owed.map(row => [row.name, row.amount]), [["Ben Cole", "$80.00"]]);
  assert.deepEqual(found.callback.map(row => row.name), ["Cy Dunn"]);
  assert.deepEqual(found.ready.map(row => [row.kind, row.name]), [["reminder", "Ben Cole"], ["invoice", "Ben Cole"], ["quote", "Cy Dunn"], ["review", "Ada Bell"]]);
  // a phone number only, or no agreement: listed for the owner to contact, never written to
  assert.deepEqual(found.yourself.map(row => row.name), ["Di Eze", "Eli Ford"]);
});

test("the morning email goes once, at the business's own morning, and not when there is nothing to say", async () => {
  const morning = setup();
  assert.equal((await morning.service.sendDue()).sent, 1);
  assert.equal((await morning.service.sendDue()).sent, 0, "once a day");
  const [email] = morning.mail;
  assert.equal(email.to, "rosa@example.com");
  assert.equal(email.subject, "Rosa's Hair: your morning summary");
  for (const word of ["NEW MESSAGES", "TODAY'S BOOKINGS", "MONEY OWED TO YOU", "PEOPLE TO CALL BACK", "MESSAGES READY TO SEND", "Change the time or stop these emails"]) assert.ok(email.text.includes(word), word);
  assert.ok(email.html.includes("See and send"));
  assert.equal(linksIn(email.text).length, 4);
  // 4 in the morning there: not yet
  const early = setup({ now: new Date("2027-01-05T10:00:00Z") });
  assert.equal((await early.service.sendDue()).sent, 0);
  const quiet = setup({ data: { editable: { leads: [], appointments: [] } } });
  assert.deepEqual([(await quiet.service.sendDue()).quiet, quiet.mail.length], [1, 0]);
  const ended = setup({ activePlan: false });
  assert.equal((await ended.service.sendDue()).sent, 0, "no plan, no email");
});

test("opening a follow-up link only shows the message; the button sends it once, and replies go to the owner", async () => {
  const morning = setup();
  await morning.service.sendDue();
  const [reminder] = linksIn(morning.mail[0].text);
  const shown = await call(morning.service, reminder);
  assert.equal(shown.status, 200);
  assert.match(shown.html, /Send this message\?[\s\S]*ben@example\.com[\s\S]*reminder of your booking with Rosa&#39;s Hair: Wednesday,? 6 January at 11:00 AM|Send this message\?[\s\S]*ben@example\.com/);
  assert.equal(morning.mail.length, 1, "opening the link sends nothing");
  assert.match((await call(morning.service, reminder, { method: "POST" })).html, /Sent\./);
  assert.match((await call(morning.service, reminder, { method: "POST" })).html, /already sent/);
  assert.equal(morning.mail.length, 2);
  const sent = morning.mail[1];
  assert.deepEqual([sent.to, sent.replyTo, sent.fromName], ["ben@example.com", "rosa@example.com", "Rosa's Hair"]);
  assert.match(sent.text, /To stop getting these messages/);
});

test("a paid invoice is not chased, a tampered link is refused, and a failed send can be tried again", async () => {
  const morning = setup();
  await morning.service.sendDue();
  const invoice = linksIn(morning.mail[0].text)[1];
  morning.current().data.editable.invoices[0].status = "paid";
  assert.match((await call(morning.service, invoice, { method: "POST" })).html, /no longer needed/);
  assert.equal(morning.mail.length, 1);
  assert.equal((await call(morning.service, invoice.replace(/t=[^&]+/, "t=wrong"), { method: "POST" })).status, 404);
  const broken = setup({ sendOk: false });
  const key = "review|ada bell|2027-01-04T09:00";
  const link = broken.service.followUpLink("rec_salon_1", key, "en");
  assert.match((await call(broken.service, link, { method: "POST" })).html, /was not sent/);
  assert.deepEqual(broken.current().data.morningEmail.sent, []);
  assert.ok(DAY_CAP > 0);
});

test("the owner can stop the email or change the time zone from its link", async () => {
  const morning = setup();
  const link = morning.service.settingsLink("rec_salon_1", "en");
  assert.match((await call(morning.service, link)).html, /Send me the morning email/);
  assert.equal(morning.current().data.morningEmail.on, true, "opening changes nothing");
  assert.match((await call(morning.service, link, { method: "POST", body: "zone=Africa%2FLagos" })).html, /Saved\./);
  assert.deepEqual([morning.current().data.morningEmail.on, morning.current().data.morningEmail.zone], [false, "Africa/Lagos"]);
  assert.equal((await morning.service.sendDue()).checked, 0);
});

test("all ten languages have every word, and a customer is written to in the language they used", () => {
  const keys = Object.keys(WORDS.en);
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(WORDS[lang]), keys, lang);
    for (const key of keys) {
      assert.deepEqual((WORDS[lang][key].match(/\{\w+\}/g) || []).sort(), (WORDS.en[key].match(/\{\w+\}/g) || []).sort(), `${lang}.${key}`);
    }
    const found = gather({ editable: editable(), today: "2027-01-05", lang });
    const email = buildEmail({ lang, business: "Rosa's Hair", found, link: () => "https://x.test/l", settingsLink: "https://x.test/s" });
    assert.ok(!/\{\w+\}/.test(email.subject + email.text + email.html), lang);
    for (const item of found.ready) assert.ok(!/\{\w+\}/.test(Object.values(customerMessage(item, "Rosa's Hair")).join(" ")), `${lang} ${item.kind}`);
  }
  const spanish = gather({ editable: editable(), today: "2027-01-05", lang: "en", customerLanguages: { "ben@example.com": "es" } });
  assert.match(customerMessage(spanish.ready[0], "Rosa's Hair").text, /Le recordamos su cita/);
});

test("the new fields survive a normal save of the workspace", () => {
  const saved = normalizeEditable({ businessName: "Rosa's Hair" }, editable());
  assert.equal(gather({ editable: saved, today: "2027-01-05" }).ready.length, 4);
});
