"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const autoBooking = require("../../nexus/business/auto-booking.js");
const publicPages = require("../../nexus/pages/public-pages.js");
const { normalizeEditable } = require("../../nexus/business/service.js");
const { readSignup, renderForm, renderAnswers } = require("../../nexus/business/signup.js");
const { build } = require("../../nexus/business/owner-message-email.js");
const { gather } = require("../../nexus/business/morning-email.js");

// 29 December 2026: a new business gets a booking page from the days and times the owner ticks, so bookings arrive with no sign-in.
const LANGS = ["en", "es", "fr", "pt", "sw", "ha", "ar", "am", "yo", "ig"];
const BOOKING = { days: ["tuesday", "wednesday", "saturday"], open: "09:00", close: "12:00", minutes: 60 };
const NOW = new Date("2027-01-04T15:00:00Z"); // Monday morning in Chicago
const made = (booking = BOOKING, options = {}) => autoBooking.sync({ hours: [], pages: [], leads: [], appointments: [] }, booking, { zone: "America/Chicago", lang: "es", today: "2027-01-04", ...options });

test("the form reads the ticked days and times, and refuses a closing time before the opening time", () => {
  const form = text => readSignup(new URLSearchParams(`business=Rosa&name=R&email=r%40example.com&q_what=hair&plan=chat&agree=yes&${text}`));
  assert.deepEqual(form("day=saturday&day=tuesday&day=nonsense&open=10%3A00&close=14%3A00&appt=45").values.booking, { days: ["tuesday", "saturday"], open: "10:00", close: "14:00", minutes: 45 });
  assert.equal(form("open=10%3A00&close=14%3A00").values.booking, null, "no day ticked: no booking page");
  assert.deepEqual(form("day=monday&open=15%3A00&close=09%3A00").wrong, ["close"]);
});

test("the page offers only the ticked days and times, keeps its link, and turns off when the days are cleared", () => {
  const first = made();
  const editable = normalizeEditable({ businessName: "Rosa" }, first.editable);
  const page = editable.pages.find(item => item.slug === first.slug);
  assert.deepEqual([page.kind, page.status, page.minutes, page.askConsent, page.zone], ["booking", "on", 60, "yes", "America/Chicago"]);
  const { slots } = publicPages.slotsFor(editable, page, NOW);
  assert.equal(slots[0].day, "2027-01-05");
  assert.deepEqual(slots[0].times[0], "09:00");
  assert.equal(slots[0].times.at(-1), "11:00", "the last appointment ends at closing time");
  assert.ok(!slots.some(slot => ["2027-01-04", "2027-01-07", "2027-01-10"].includes(slot.day)), "closed days are not offered");
  const again = autoBooking.sync(first.editable, { ...BOOKING, minutes: 30 }, { slug: first.slug });
  assert.equal(again.editable.pages.length, 1);
  assert.equal(again.slug, first.slug);
  const off = autoBooking.sync(first.editable, null, { slug: first.slug });
  assert.equal(off.editable.pages[0].status, "off");
  assert.equal(made(null).editable.pages.length, 0);
});

test("the booking page and every word speak all ten languages", () => {
  const { editable, slug } = made();
  const page = editable.pages.find(item => item.slug === slug);
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(autoBooking.WORDS[lang]), Object.keys(autoBooking.WORDS.en), lang);
    const html = publicPages.renderPage(page, { token: "t", editable, now: NOW, lang });
    assert.ok(html.includes(autoBooking.WORDS[lang].page), lang);
    assert.ok(renderForm(lang).replace(/&#39;/g, "'").includes(autoBooking.WORDS[lang].section), lang);
    assert.ok(renderAnswers(lang, { id: "a", token: "b", booking: BOOKING }).includes('value="saturday" checked'), lang);
    if (lang !== "en") assert.notEqual(autoBooking.dayName(lang, 0), "Monday", lang);
    const email = build({ language: lang, business: "Rosa", kind: "booking", name: "Ada", contact: "ada@example.com", message: "", when: "2027-01-05T09:00" });
    assert.ok(!/undefined/.test(email.subject + email.text), lang);
  }
  const chat = publicPages.renderPage({ slug: "ask-us-12345678", kind: "chat", title: "Ask Us", headline: "Ask Us", body: "", lang: "en" }, { token: "t", bookingSlug: slug });
  assert.ok(chat.includes(`href="/p/${slug}?lang=en"`), "the chat page links to it");
});

test("a booking shows in the morning email without the page's own name as a service", () => {
  const { editable, slug } = made();
  const page = editable.pages.find(item => item.slug === slug);
  const form = { slot: "2027-01-05T09:00", n: "Ada", c: "ada@example.com", agree: "yes" };
  const sub = publicPages.readSubmission(page, form, NOW);
  const booked = publicPages.applySubmission(editable, page, sub, form, NOW);
  const found = gather({ editable: booked.editable, today: "2027-01-05" });
  assert.deepEqual(found.bookings, [{ key: "2027-01-05T09:00|ada", time: "09:00", name: "Ada", service: "" }]);
});

test("the owner's cancel button asks first, then frees the time and tells the customer in their language", async () => {
  const { Readable } = require("node:stream");
  const { createMorningEmail, bookingKey } = require("../../nexus/business/morning-email.js");
  const { editable, slug } = made();
  const page = editable.pages.find(item => item.slug === slug);
  const form = { slot: "2027-01-05T09:00", n: "Ada", c: "ada@example.com" };
  const booked = publicPages.applySubmission(editable, page, publicPages.readSubmission(page, form, NOW), form, NOW).editable;
  let record = { tenant_id: "t", owner_id: "u", record_id: "rec_1234", version: 1, data: { info: { businessName: "Rosa" }, editable: booked, customerLanguages: { "ada@example.com": "es" }, morningEmail: { on: true, zone: "America/Chicago" } } };
  const mail = [];
  const service = createMorningEmail({ env: { SESSION_SECRET: "test-only" }, now: () => NOW, origin: () => "https://x.example.test",
    findOwner: async () => ({ email: "rosa@example.com", language: "en" }), send: async message => { mail.push(message); return true; },
    repository: { list: async () => [record], get: async () => record, update: async (from, data) => { record = { ...record, version: record.version + 1, data }; return record; } } });
  const call = async (link, method = "GET", body = "") => {
    const req = Readable.from(body ? [Buffer.from(body)] : []); req.method = method; req.headers = {};
    const res = { writeHead(status) { this.status = status; }, end(html) { this.html = html; } };
    await service.handle(req, res, new URL(link));
    return res;
  };
  const link = `${service.cancelLink("rec_1234", bookingKey("2027-01-05T09:00", "Ada"))}&lang=en`;
  assert.ok(!link.includes("example.com%40") && !link.includes("ada@"), "no address in the link");
  const email = build({ language: "en", business: "Rosa", kind: "booking", name: "Ada", contact: "ada@example.com", when: "2027-01-05T09:00", cancelUrl: link.replace("&lang=en", "") });
  assert.ok(email.html.includes("Cancel this booking") && email.text.includes(link));
  assert.match((await call(link)).html, /Cancel this booking\?[\s\S]*Ada[\s\S]*Yes, cancel it/);
  assert.equal(record.data.editable.appointments[0].status, "scheduled", "opening cancels nothing");
  assert.ok(!publicPages.slotsFor(record.data.editable, page, NOW).slots[0].times.includes("09:00"));
  assert.match((await call(link, "POST", "tell=yes")).html, /cancelled\. The time is free again[\s\S]*has been emailed/);
  assert.ok(publicPages.slotsFor(record.data.editable, page, NOW).slots[0].times.includes("09:00"), "the time is offered again");
  assert.deepEqual([mail.length, mail[0].to, mail[0].replyTo], [1, "ada@example.com", "rosa@example.com"]);
  assert.match(mail[0].text, /ha sido cancelada/);
  assert.match((await call(link, "POST", "tell=yes")).html, /already cancelled/);
  assert.equal(mail.length, 1);
  assert.equal((await call(link.replace(/t=[^&]+/, "t=wrong"), "POST")).status, 404);
  // the same person books the same time again: the button cancels the new booking, not the old cancelled one
  record.data.editable.appointments.push({ ...record.data.editable.appointments[0], status: "scheduled" });
  assert.match((await call(link)).html, /Cancel this booking\?/);
  await call(link, "POST");
  assert.deepEqual(record.data.editable.appointments.map(row => row.status), ["cancelled", "cancelled"]);
});

test("a long day shows every time, on its own screen; the sign-up form shows only what is needed", () => {
  const { editable, slug } = made({ days: ["tuesday", "wednesday"], open: "09:00", close: "18:00", minutes: 30 });
  const page = editable.pages.find(item => item.slug === slug);
  const days = publicPages.renderPage(page, { token: "t", editable, now: NOW, lang: "es" });
  assert.equal((days.match(/name="slot"/g) || []).length, 0);
  assert.ok(days.includes("Elija un día") && days.includes(`/p/${slug}?lang=es&amp;day=2027-01-05`));
  const times = publicPages.renderPage(page, { token: "t", editable, now: NOW, lang: "es", day: "2027-01-05" });
  assert.equal((times.match(/name="slot"/g) || []).length, 18);
  assert.ok(times.includes('value="2027-01-05T17:30"') && times.includes("Elegir otro día"));
  const back = publicPages.renderPage(page, { token: "t", editable, now: NOW, lang: "en", values: { slot: "2027-01-05T10:00", n: "A" }, message: "Please enter your name." });
  assert.ok(back.includes('value="2027-01-05T10:00" checked'), "a returned form keeps the day and time");
  for (const lang of LANGS) {
    const html = renderForm(lang);
    const open = html.replace(/<details[\s\S]*?<\/details>/g, "");
    assert.deepEqual([...open.matchAll(/<textarea[^>]*name="([^"]+)"/g)].map(m => m[1]), ["q_what"], lang);
    assert.ok(!open.includes('name="day"'), lang);
    assert.ok(html.includes('name="q_area"') && html.includes('name="day"'), "still there, one tap away");
  }
  assert.match(renderForm("en", { values: { q_hours: "9 to 5" } }), /<details open><summary>\+ Add more/);
});
