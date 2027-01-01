"use strict";

// KYRO FOR BUSINESS: THE MORNING EMAIL, AND FOLLOW-UPS THE OWNER APPROVES (owner, 29 December 2026: "build the morning business email and show me first for 1 and 2").
// Each morning, at 7 in the business's own time, the owner gets: new messages, today's bookings, money owed, who to call back, and the follow-up messages that are ready
// (a booking reminder, a payment reminder, a quote follow-up, a thank-you asking how it went). Everything comes from the business's own saved records; nothing is guessed.
//   * No sign-in. Each follow-up is a signed private link. Opening it only SHOWS the message; it is sent only when the owner presses the button (mail scanners open links).
//   * A follow-up is worked out again from today's records when the link is opened: a paid invoice or a cancelled booking is no longer offered.
//   * A customer is written to only when they agreed to get messages and have an email address; the others are listed for the owner to contact.
//   * The message is in the customer's language when a page recorded it, else the owner's. Replies go to the owner.
//   * A follow-up goes once (a versioned claim before sending), and at most DAY_CAP a day for one business.
//   * The email is sent at most once a day, and not at all when there is nothing to say. The owner can stop it, or change the time zone, from the link at the bottom.

const crypto = require("crypto");
const { WORDS } = require("./morning-words.js");
const { WORDS: SIGNUP_WORDS } = require("./signup-words.js");
const campaigns = require("./campaigns-voice.js");
const { formatMoney } = require("./voice-dispatch.js");
const { PAGE_TITLE } = require("./auto-booking.js");
const { localClock } = require("../brief/schedule.js");
const { addDays } = require("../personal/dates.js");

const SEND_FROM = 7 * 60;
const SEND_UNTIL = 11 * 60;
const LIST_MAX = 10;
const DAY_CAP = 20;
const KEPT_KEYS = 500;
const AGAIN_DAYS = 7; // a payment reminder for the same invoice is offered again after a week
const BODY_MAX = 4 * 1024;
const PATHS = Object.freeze(["/business/follow-up", "/business/morning", "/business/booking"]);
const ZONES = Object.freeze(["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "America/Mexico_City", "America/Bogota", "America/Sao_Paulo",
  "Europe/London", "Europe/Paris", "Africa/Accra", "Africa/Dakar", "Africa/Abidjan", "Africa/Lagos", "Africa/Douala", "Africa/Kinshasa", "Africa/Luanda", "Africa/Johannesburg", "Africa/Cairo",
  "Africa/Nairobi", "Africa/Addis_Ababa", "Africa/Dar_es_Salaam", "Africa/Kampala", "Africa/Kigali", "Asia/Dubai"]);
const DEFAULT_ZONE = "America/Los_Angeles";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const lower = value => String(value || "").trim().toLowerCase();
const tidy = (value, max) => String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const esc = value => String(value ?? "").replace(/[&<>"'`]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;", "`": "&#96;" }[ch]));
const languageOf = value => (Object.prototype.hasOwnProperty.call(WORDS, String(value || "")) ? String(value) : "en");
const zoneOf = value => (ZONES.includes(value) ? value : DEFAULT_ZONE);
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, key) => (Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : all));
const cityOf = zone => zone.split("/").pop().replace(/_/g, " ");
const contactKey = contact => lower(contact).replace(/[\s()-]/g, "");
// a booking is named by its time and its customer: nobody else can hold that time, and no address goes into a link
const bookingKey = (startAt, customer) => `${startAt}|${lower(customer)}`;

const locale = lang => (lang === "ar" ? "ar-u-nu-latn" : lang);
const dayText = (lang, day) => (ISO.test(day) ? new Intl.DateTimeFormat(locale(lang), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`)) : day);
function timeText(lang, time) {
  if (lang !== "en") return time;
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}
const moneyText = totals => Object.entries(totals).map(([currency, amount]) => formatMoney(currency, amount)).join(" + ");

function invoiceTotals(invoice, items) {
  const totals = {};
  for (const item of items.filter(row => row.invoiceNumber === invoice.invoiceNumber)) {
    const currency = String(item.currency || "USD").toUpperCase();
    totals[currency] = Math.round(((totals[currency] || 0) + Number(item.quantity) * Number(item.unitPrice)) * 100) / 100;
  }
  return totals;
}

// who a booking is for, and how to reach them: the customer list, else what they typed on the booking page
function bookingDetails(editable, key, customerLanguages, fallback) {
  // (the live one first: the same customer may book the same time again after a cancellation)
  const rows = editable.appointments || [];
  const same = row => bookingKey(row.startAt, row.customer) === key;
  const live = rows.findIndex(row => same(row) && !/cancel/i.test(row.status || ""));
  const index = live >= 0 ? live : rows.findIndex(same);
  if (index < 0) return null;
  const row = editable.appointments[index];
  const lead = (editable.leads || []).find(item => lower(item.name) === lower(row.customer));
  const typed = [...(editable.pageResponses || [])].reverse().find(item => item.kind === "booking" && lower(item.name) === lower(row.customer));
  const contact = typed?.contact || lead?.contact || "";
  return { index, name: row.customer || row.title, day: String(row.startAt).slice(0, 10), time: String(row.startAt).slice(11, 16), cancelled: /cancel/i.test(row.status || ""), contact,
    to: campaigns.usable("email", contact), lang: languageOf(customerLanguages[contactKey(contact)] || fallback) };
}

function cancellationMessage(booking, business) {
  const w = WORDS[booking.lang];
  const values = { name: booking.name, business, day: dayText(booking.lang, booking.day), time: timeText(booking.lang, booking.time) };
  return { subject: fill(w.cancelSubject, { business }), text: fill(w.cancelText, values) };
}

// What today's records say: the lists for the owner, and the follow-ups that could be sent. Pure; the same inputs give the same keys.
function gather({ editable = {}, today, state = {}, customerLanguages = {}, lang = "en" }) {
  const leads = editable.leads || [];
  const leadNamed = name => (lower(name) ? leads.find(row => lower(row.name) === lower(name)) : null) || null;
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);
  const since = `${yesterday} 07:00`;

  const messages = (editable.pageResponses || []).filter(row => (row.kind === "chat" || row.kind === "form") && String(row.at) >= since)
    .map(row => ({ name: row.name, contact: row.contact, text: tidy(String(row.answers || "").replace(/^Message:\s*/, ""), 200) }));
  const live = (editable.appointments || []).filter(row => !/cancel/i.test(row.status || "") && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(row.startAt || ""));
  const onDay = day => live.filter(row => row.startAt.slice(0, 10) === day).sort((a, b) => a.startAt.localeCompare(b.startAt));
  const bookings = onDay(today).map(row => ({ key: bookingKey(row.startAt, row.customer), time: row.startAt.slice(11, 16), name: row.customer || row.title, service: row.service === PAGE_TITLE ? "" : row.service }));
  const unpaid = (editable.invoices || []).filter(row => lower(row.status) !== "paid");
  const owed = unpaid.map(row => ({ name: row.clientName, number: row.invoiceNumber, amount: moneyText(invoiceTotals(row, editable.invoiceItems || [])), due: ISO.test(row.dueDate || "") ? row.dueDate : "" })).filter(row => row.amount);
  const callback = leads.filter(row => ISO.test(row.followUpDate || "") && row.followUpDate <= today && !/lost|closed/i.test(row.stage || ""))
    .map(row => ({ name: row.name, contact: row.contact, note: tidy(row.nextAction, 120) }));

  const wanted = [];
  for (const row of onDay(tomorrow)) wanted.push({ kind: "reminder", key: `reminder|${lower(row.customer)}|${row.startAt}`, name: row.customer, values: { day: tomorrow, time: row.startAt.slice(11, 16) } });
  for (const row of owed.filter(item => item.due && item.due < today)) wanted.push({ kind: "invoice", key: `invoice|${row.number}`, name: row.name, repeat: true, values: { number: row.number, amount: row.amount, day: row.due } });
  for (const row of leads.filter(item => lower(item.stage) === "quoted" && ISO.test(item.followUpDate || "") && item.followUpDate <= today)) wanted.push({ kind: "quote", key: `quote|${lower(row.name)}|${row.followUpDate}`, name: row.name, values: {} });
  for (const row of onDay(yesterday)) wanted.push({ kind: "review", key: `review|${lower(row.customer)}|${row.startAt}`, name: row.customer, values: {} });

  const sentAt = new Map((state.sent || []).map(item => [item.key, item.day]));
  const ready = []; const yourself = [];
  for (const item of wanted) {
    if (!lower(item.name)) continue;
    const when = sentAt.get(item.key);
    if (when && !(item.repeat && when <= addDays(today, -AGAIN_DAYS))) continue;
    const lead = leadNamed(item.name);
    const to = lead ? campaigns.usable("email", lead.contact) : "";
    if (!to || lower(lead.messageConsent) !== "yes") { yourself.push({ kind: item.kind, name: item.name, contact: lead?.contact || "" }); continue; }
    ready.push({ ...item, to, lang: languageOf(customerLanguages[contactKey(lead.contact)] || lang) });
  }
  return { messages, bookings, owed, callback, ready, yourself };
}

const isEmpty = found => !["messages", "bookings", "owed", "callback", "ready", "yourself"].some(key => found[key].length);

// The message a customer gets, in their language: subject and text, with the line telling them how to stop.
function customerMessage(item, business) {
  const w = WORDS[item.lang];
  const values = { ...item.values, name: item.name, business, ...(item.values.day ? { day: dayText(item.lang, item.values.day) } : {}), ...(item.values.time ? { time: timeText(item.lang, item.values.time) } : {}) };
  const stop = campaigns.STOP_LINES[item.lang] || campaigns.STOP_LINE;
  return { subject: fill(w[`${item.kind}Subject`], { business }), text: `${fill(w[`${item.kind}Text`], values)}\n\n${stop}` };
}

// The owner's email, as plain text and as a simple page with big buttons. link(key) -> the private address of one follow-up.
function buildEmail({ lang, business, found, link, settingsLink, cancelLink = null }) {
  const w = WORDS[languageOf(lang)];
  const sections = [];
  const add = (title, rows) => { if (rows.length) sections.push({ title, rows: rows.slice(0, LIST_MAX) }); };
  const join = parts => parts.filter(Boolean).join(" · ");
  add(w.messages, found.messages.map(row => ({ line: join([row.name, row.contact, row.text]) })));
  add(w.bookings, found.bookings.map(row => ({ line: join([timeText(lang, row.time), row.name, row.service]), ...(cancelLink ? { small: cancelLink(row.key) } : {}) })));
  add(w.owed, found.owed.map(row => ({ line: join([row.name, row.amount, row.number, row.due && dayText(lang, row.due)]) })));
  add(w.callback, found.callback.map(row => ({ line: join([row.name, row.contact, row.note]) })));
  add(w.ready, found.ready.map(row => ({ line: join([w[row.kind], row.name]), href: link(row.key) })));
  add(w.yourself, found.yourself.map(row => ({ line: join([w[row.kind], row.name, row.contact]) })));

  const subject = fill(w.subject, { business });
  const text = [w.hello, ...sections.flatMap(section => ["", section.title.toUpperCase(), ...(section.title === w.ready ? [w.readyNote] : []), ...section.rows.flatMap(row => [`- ${row.line}`, ...(row.href ? [`  ${w.button}: ${row.href}`] : []), ...(row.small ? [`  ${w.cancelButton}: ${row.small}`] : [])])]), "", `${w.settings}: ${settingsLink}`].join("\n");
  const block = section => `<h2 style="font-size:18px;margin:24px 0 8px;color:#14532d">${esc(section.title)}</h2>${section.title === w.ready ? `<p style="margin:0 0 8px;color:#4d5c55">${esc(w.readyNote)}</p>` : ""}`
    + section.rows.map(row => `<div style="padding:10px 0;border-bottom:1px solid #e3e8e5"><div>${esc(row.line)}</div>${row.href ? `<a href="${esc(row.href)}" style="display:inline-block;margin-top:8px;padding:11px 18px;background:#14532d;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">${esc(w.button)}</a>` : ""}${row.small ? `<div style="margin-top:6px;font-size:14px"><a href="${esc(row.small)}" style="color:#14532d">${esc(w.cancelButton)}</a></div>` : ""}</div>`).join("");
  const html = `<!doctype html><html lang="${languageOf(lang)}"${lang === "ar" ? ' dir="rtl"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f6f7f5;color:#1d2a24;font:17px/1.5 Arial,sans-serif"><div style="max-width:560px;margin:0 auto;padding:20px"><p style="margin:0 0 4px"><strong>${esc(business)}</strong></p><p style="margin:0">${esc(w.hello)}</p>${sections.map(block).join("")}<p style="margin-top:28px;font-size:14px"><a href="${esc(settingsLink)}" style="color:#14532d">${esc(w.settings)}</a></p></div></body></html>`;
  return { subject, text, html };
}

const CSS = "body{margin:0;font:17px/1.55 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#f6f7f5;color:#1d2a24}main{max-width:36rem;margin:0 auto;padding:1rem 1rem 3rem}h1{font-size:1.5rem}blockquote{margin:1rem 0;padding:1rem;background:#fff;border:1px solid #cfd9d3;border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere}button{font:inherit;font-weight:700;width:100%;padding:.9rem;margin-top:1rem;border:0;border-radius:10px;background:#14532d;color:#fff;cursor:pointer}select{box-sizing:border-box;width:100%;font:inherit;padding:.6rem;border-radius:8px}label{display:block;font-weight:600;margin-top:1rem}.ok{background:#e7f4ec;border-radius:8px;padding:.8rem}.bad{background:#fdecea;border-radius:8px;padding:.8rem}";
const shell = (lang, title, inner) => `<!doctype html><html lang="${lang}"${lang === "ar" ? ' dir="rtl"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><main><p><strong>Koach Learn</strong> · Kyro for Business</p><h1>${esc(title)}</h1>${inner}</main></body></html>`;

function renderConfirm({ lang, item, business, action }) {
  const w = WORDS[lang], message = customerMessage(item, business);
  return shell(lang, w.confirmTitle, `<p>${esc(w.to)}: <strong>${esc(item.name)}</strong> (${esc(item.to)})</p><blockquote dir="auto"><strong>${esc(message.subject)}</strong>\n\n${esc(message.text)}</blockquote><p>${esc(w.replies)}</p><form method="post" action="${esc(action)}"><button type="submit">${esc(w.send)}</button></form>`);
}
// "Cancel this booking?": nothing changes until the button is pressed
function renderCancel({ lang, booking, business, action }) {
  const w = WORDS[lang];
  const who = `<p><strong>${esc(booking.name)}</strong><br>${esc(dayText(lang, booking.day))} · ${esc(timeText(lang, booking.time))}${booking.contact ? `<br>${esc(booking.contact)}` : ""}</p>`;
  const message = booking.to ? cancellationMessage(booking, business) : null;
  const tell = message ? `<label style="font-weight:400"><input type="checkbox" name="tell" value="yes" checked> ${esc(w.tell)}</label><blockquote dir="auto"><strong>${esc(message.subject)}</strong>\n\n${esc(message.text)}</blockquote>` : `<p>${esc(w.tellThem)}</p>`;
  return shell(lang, w.cancelTitle, `${who}<form method="post" action="${esc(action)}">${tell}<button type="submit">${esc(w.cancelYes)}</button></form>`);
}
function renderSettings({ lang, state, action, saved = false }) {
  const w = WORDS[lang];
  const zones = ZONES.map(zone => `<option value="${zone}"${zone === zoneOf(state.zone) ? " selected" : ""}>${esc(cityOf(zone))}</option>`).join("");
  return shell(lang, w.settingsTitle, `${saved ? `<p class="ok">${esc(w.saved)}</p>` : ""}<form method="post" action="${esc(action)}"><label><input type="checkbox" name="on" value="yes"${state.on ? " checked" : ""}> ${esc(w.on)}</label><label for="zone">${esc(w.zone)}</label><select id="zone" name="zone">${zones}</select><button type="submit">${esc(w.save)}</button></form>`);
}

//   repository: { list() -> records, get(recordId) -> record, update(record, data) -> record (versioned; throws on a lost race) }
//   findOwner({ tenantId, userId }) -> { email, language } | null      send({ to, subject, text, html?, replyTo?, fromName? }) -> true when the mail service took it
//   active(record) -> the business still has a plan
function createMorningEmail({ repository, findOwner, send, active = () => true, env = process.env, now = () => new Date(), origin = () => "https://learn.koachlearn.com", logger = null }) {
  const secret = () => env.SESSION_SECRET || "";
  const sign = text => crypto.createHmac("sha256", secret()).update(text).digest("base64url").slice(0, 32);
  const same = (given, right) => { const a = Buffer.from(String(given || "")), b = Buffer.from(right); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  const encode = key => Buffer.from(key, "utf8").toString("base64url");
  const followUpLink = (recordId, key, lang) => `${origin()}/business/follow-up?s=${encodeURIComponent(recordId)}&k=${encode(key)}&t=${sign(`business-followup|${recordId}|${key}`)}&lang=${lang}`;
  // (no language: the booking email adds the owner's own, which it knows and this does not)
  const cancelLink = (recordId, key) => `${origin()}/business/booking?s=${encodeURIComponent(recordId)}&k=${encode(key)}&t=${sign(`business-booking|${recordId}|${key}`)}`;
  const settingsLink = (recordId, lang) => `${origin()}/business/morning?s=${encodeURIComponent(recordId)}&t=${sign(`business-morning|${recordId}`)}&lang=${lang}`;

  const clockFor = record => localClock(now(), zoneOf(record.data.morningEmail?.zone));
  const foundFor = (record, owner) => gather({ editable: record.data.editable, today: clockFor(record).day, state: record.data.morningEmail || {}, customerLanguages: record.data.customerLanguages || {}, lang: languageOf(owner?.language || record.data.morningEmail?.lang) });
  const business = record => tidy(record.data.info?.businessName, 80) || "Kyro";
  const ownerOf = record => findOwner({ tenantId: record.tenant_id, userId: record.owner_id });
  const save = (record, patch) => repository.update(record, { ...record.data, morningEmail: { ...record.data.morningEmail, ...patch } });

  async function sendDue() {
    const stats = { checked: 0, sent: 0, quiet: 0, errors: 0 };
    if (env.KYRO_MORNING_EMAIL === "0" || !secret()) return stats;
    for (const record of await repository.list()) {
      try {
        const state = record.data.morningEmail;
        if (!state?.on || !active(record)) continue;
        stats.checked += 1;
        const clock = clockFor(record);
        if (clock.minutes < SEND_FROM || clock.minutes >= SEND_UNTIL || state.lastDay === clock.day) continue;
        const owner = await ownerOf(record);
        const to = String(owner?.email || "").trim();
        if (!to || /\.invalid$/i.test(to)) continue;
        const lang = languageOf(owner.language || state.lang);
        const found = foundFor(record, owner);
        // the day is claimed before anything is sent, so two servers, or one twice, never send two
        await save(record, { lastDay: clock.day });
        if (isEmpty(found)) { stats.quiet += 1; continue; }
        const email = buildEmail({ lang, business: business(record), found, link: key => followUpLink(record.record_id, key, lang), settingsLink: settingsLink(record.record_id, lang), cancelLink: key => `${cancelLink(record.record_id, key)}&lang=${lang}` });
        if (await send({ to, ...email })) stats.sent += 1; else stats.errors += 1;
      } catch (error) {
        stats.errors += 1;
        logger?.error?.("morning_email.failed", { error: { code: error.code, message: String(error.message || "").slice(0, 200) } });
      }
    }
    return stats;
  }

  // one follow-up, pressed by the owner: claimed, sent once, and put back if the mail service did not take it
  async function sendFollowUp(record, key) {
    const state = record.data.morningEmail || {};
    const today = clockFor(record).day;
    if ((state.sent || []).some(item => item.key === key && !(key.startsWith("invoice|") && item.day <= addDays(today, -AGAIN_DAYS)))) return "already";
    const owner = await ownerOf(record);
    const item = foundFor(record, owner).ready.find(row => row.key === key);
    if (!item || !owner?.email) return "gone";
    if ((state.sent || []).filter(row => row.day === today).length >= DAY_CAP) return "failed";
    const claimed = await save(record, { sent: [...(state.sent || []).filter(row => row.key !== key), { key, day: today }].slice(-KEPT_KEYS) });
    let ok = false;
    try { ok = Boolean(await send({ to: item.to, ...customerMessage(item, business(record)), replyTo: owner.email, fromName: business(record) })); }
    catch (error) { logger?.error?.("morning_email.follow_up_failed", { error: { code: error.code, message: String(error.message || "").slice(0, 200) } }); }
    if (ok) return "sent";
    await save(claimed, { sent: (claimed.data.morningEmail.sent || []).filter(row => row.key !== key) }).catch(() => {});
    return "failed";
  }

  // the slot is freed first; the customer is told only after that is saved, and only if the owner left the box ticked
  async function cancelBooking(record, key, tell) {
    let current = record, booking = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const owner = await ownerOf(current);
      booking = bookingDetails(current.data.editable, key, current.data.customerLanguages || {}, owner?.language || current.data.morningEmail?.lang);
      if (!booking) return { outcome: "gone" };
      if (booking.cancelled) return { outcome: "cancelledAlready" };
      const editable = current.data.editable;
      const changed = { ...editable, appointments: editable.appointments.map((row, i) => (i === booking.index ? { ...row, status: "cancelled" } : row)),
        contactNotes: [...(editable.contactNotes || []), { contact: booking.name, at: clockFor(current).day, kind: "page", text: `Booking cancelled: ${booking.day} ${booking.time}` }].slice(-2000) };
      try { await repository.update(current, { ...current.data, editable: changed }); }
      catch (error) { if (attempt === 2) throw error; current = await repository.get(current.record_id); continue; }
      if (!tell || !booking.to) return { outcome: "cancelled" };
      let ok = false;
      try { ok = Boolean(await send({ to: booking.to, ...cancellationMessage(booking, business(current)), replyTo: owner?.email || "", fromName: business(current) })); }
      catch (error) { logger?.error?.("morning_email.cancel_notice_failed", { error: { code: error.code, message: String(error.message || "").slice(0, 200) } }); }
      return { outcome: "cancelled", note: ok ? "told" : "notTold" };
    }
    return { outcome: "gone" };
  }

  const reply = (res, status, html, extra = {}) => { res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex", ...extra }); res.end(html); return true; };
  const readBody = req => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", chunk => { size += chunk.length; if (size > BODY_MAX) { reject(new Error("too large")); req.destroy(); return; } chunks.push(chunk); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });

  async function handle(req, res, url) {
    if (!PATHS.includes(url.pathname)) return false;
    const lang = languageOf(url.searchParams.get("lang"));
    const w = WORDS[lang], again = SIGNUP_WORDS[lang].again;
    const bad = (status, title) => reply(res, status, shell(lang, title, `<p class="bad">${esc(again)}</p>`));
    try {
      if (!["GET", "HEAD", "POST"].includes(req.method)) return bad(405, w.settingsTitle);
      const id = String(url.searchParams.get("s") || ""), token = String(url.searchParams.get("t") || "");
      const followUp = url.pathname === "/business/follow-up", cancel = url.pathname === "/business/booking";
      const key = followUp || cancel ? Buffer.from(String(url.searchParams.get("k") || ""), "base64url").toString("utf8") : "";
      const title = followUp ? w.confirmTitle : cancel ? w.cancelTitle : w.settingsTitle;
      const signed = followUp ? `business-followup|${id}|${key}` : cancel ? `business-booking|${id}|${key}` : `business-morning|${id}`;
      if (!secret() || !/^[A-Za-z0-9_-]{4,80}$/.test(id) || !same(token, sign(signed))) return bad(404, title);
      const record = await repository.get(id);
      if (!record) return bad(404, title);
      const action = `${url.pathname}${url.search}`;
      if (cancel) {
        const said = (text, extra = "") => reply(res, 200, shell(lang, title, `<p class="ok">${esc(text)}</p>${extra}`));
        if (req.method === "POST") {
          const form = new URLSearchParams(await readBody(req));
          const done = await cancelBooking(record, key, form.get("tell") === "yes");
          return said(w[done.outcome], done.note ? `<p class="${done.note === "told" ? "ok" : "bad"}">${esc(w[done.note])}</p>` : "");
        }
        const booking = bookingDetails(record.data.editable, key, record.data.customerLanguages || {}, (await ownerOf(record))?.language || record.data.morningEmail?.lang);
        if (!booking || booking.day < clockFor(record).day) return said(w.gone);
        if (booking.cancelled) return said(w.cancelledAlready);
        return reply(res, 200, renderCancel({ lang, booking, business: business(record), action }));
      }
      if (followUp) {
        if (req.method === "POST") {
          const outcome = await sendFollowUp(record, key);
          return reply(res, 200, shell(lang, title, `<p class="${outcome === "failed" ? "bad" : "ok"}">${esc(w[outcome])}</p>`));
        }
        const item = foundFor(record, await ownerOf(record)).ready.find(row => row.key === key);
        const sent = (record.data.morningEmail?.sent || []).some(row => row.key === key);
        if (!item) return reply(res, 200, shell(lang, title, `<p class="ok">${esc(sent ? w.already : w.gone)}</p>`));
        return reply(res, 200, renderConfirm({ lang, item, business: business(record), action }));
      }
      const state = record.data.morningEmail || { on: false };
      if (req.method !== "POST") return reply(res, 200, renderSettings({ lang, state, action }));
      const form = new URLSearchParams(await readBody(req));
      const next = { ...state, on: form.get("on") === "yes", zone: zoneOf(form.get("zone")) };
      await save(record, next);
      return reply(res, 200, renderSettings({ lang, state: next, action, saved: true }));
    } catch (error) {
      logger?.error?.("morning_email.page_failed", { error: { code: error.code, message: String(error.message || "").slice(0, 200) } });
      return bad(503, w.settingsTitle);
    }
  }

  return Object.freeze({ sendDue, handle, followUpLink, settingsLink, cancelLink });
}

module.exports = Object.freeze({ createMorningEmail, gather, buildEmail, customerMessage, renderConfirm, renderSettings, renderCancel, bookingKey, isEmpty, dayText, timeText, ZONES, DEFAULT_ZONE, zoneOf, cityOf, contactKey, PATHS, DAY_CAP });
