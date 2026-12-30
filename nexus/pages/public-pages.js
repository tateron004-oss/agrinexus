"use strict";

// THE PUBLIC SIDE OF THE OWNER'S PAGES (9 November 2026): "/p/<slug>" shows a landing page, a form, a survey or a booking page that the owner made by voice (nexus/business/pages-voice.js), and takes what a visitor sends.
// Anyone with the link can open it, with no account, so this is built to be careful:
//   * the page is plain HTML with no script at all; every word that came from the owner or a visitor is escaped; the page asks search engines to leave it alone (noindex) and is never stored by a browser or a proxy;
//   * only a page that is ON is shown, and only the page's own words are read from the workspace, never anything else in it;
//   * a submission needs a signed time token (a bot that posts in a second, or a stale page, is turned away), an empty hidden "website" field (a bot fills it), and fits size limits (each answer 1,000 characters, 6,000 in all);
//   * it is rate limited: 5 an hour from one address to one page, 60 an hour to one page, 300 a day to one workspace; past that it says to try later;
//   * a form or a booking adds the person to the customers (never over an existing "no" to messages), and a tick in the consent box is the ONLY thing recorded as agreeing to get messages;
//   * a booking is checked against the opening hours and the appointments AGAIN when it is sent, inside a versioned save, so two people can never take the same time; the loser is told and shown the times that are left;
//   * the owner is told with a notification (never the visitor's words in it beyond a name), and everything is kept in the workspace.

const crypto = require("node:crypto");
const scheduling = require("../business/scheduling-voice.js");
const pagesVoice = require("../business/pages-voice.js");
const chatAnswer = require("./chat-answer.js");
const chatWords = require("./chat-words.js");
const bookingWords = require("./booking-words.js");
const autoBooking = require("../business/auto-booking.js");
const { bookingKey } = require("../business/morning-email.js");
const receptionist = require("./receptionist.js");
const frontDeskPlans = require("../business/front-desk-plans.js");
const { localClock } = require("../brief/schedule.js");
const { normalizeEditable } = require("../business/service.js");
const { addDays, describeDay } = require("../personal/dates.js");

const SLUG = /^[a-z0-9][a-z0-9-]{3,78}[a-z0-9]$/;
const ANSWER_MAX = 1000;
const TOTAL_MAX = 6000;
const BODY_MAX = 24 * 1024;
const MIN_FILL_MS = 2000;
const MAX_FILL_MS = 2 * 60 * 60 * 1000;
const PER_IP_PER_HOUR = 5;
const PER_PAGE_PER_HOUR = 60;
const PER_WORKSPACE_PER_DAY = 300;
// a chat page answers a question without saving anything, so it can take more questions than a form takes answers
const CHAT_QUESTION_MAX = 300;
const CHAT_PER_IP_PER_HOUR = 40;
const CHAT_PER_PAGE_PER_HOUR = 400;
const SAVE_ATTEMPTS = 4;
const STEP = 30;

const esc = value => String(value ?? "").replace(/[&<>"'`]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;", "`": "&#96;" }[ch]));
const tidy = (value, max) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[ \t]+/g, " ").replace(/\r\n?/g, "\n").trim().slice(0, max);
const lower = value => String(value || "").toLowerCase();
const paragraphs = text => String(text || "").split(/\n{1,}/).map(item => item.trim()).filter(Boolean).map(item => `<p>${esc(item)}</p>`).join("");

const CSS = "body{margin:0;font:17px/1.55 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#f6f7f5;color:#1d2a24}main{max-width:36rem;margin:0 auto;padding:1.5rem 1rem 3rem}h1{font-size:1.7rem;line-height:1.2;margin:.2rem 0 1rem}p{margin:.6rem 0}form{margin-top:1.2rem}label{display:block;margin:.9rem 0 .25rem;font-weight:600}input,select,textarea{width:100%;box-sizing:border-box;font:inherit;padding:.65rem .7rem;border:1px solid #9aa59f;border-radius:.45rem;background:#fff;color:inherit}textarea{min-height:6rem}button{margin-top:1.2rem;font:inherit;font-weight:700;padding:.75rem 1.4rem;border:0;border-radius:.5rem;background:#1f6f54;color:#fff;cursor:pointer}.check{display:flex;gap:.6rem;align-items:flex-start;margin:1rem 0 0;font-weight:400}.check input{width:auto;margin-top:.35rem}.day{margin:1rem 0 .3rem;font-weight:700}.slots{display:flex;flex-wrap:wrap;gap:.5rem}.slot{display:inline-flex;align-items:center;gap:.35rem;margin:0;padding:.4rem .7rem;border:1px solid #9aa59f;border-radius:.45rem;background:#fff;font-weight:600}.slot input{width:auto}.pickday{display:block;margin:.6rem 0;padding:.9rem 1rem;border:2px solid #1f6f54;border-radius:.6rem;background:#fff;color:#14503c;font-weight:700;text-decoration:none;text-align:center}.pickday::first-letter{text-transform:uppercase}.note{color:#52605a;font-size:.92rem}.ok{background:#e4f3ea;border:1px solid #9cc9ae;border-radius:.5rem;padding:.8rem 1rem}.bad{background:#fbe9e7;border:1px solid #e0a9a2;border-radius:.5rem;padding:.8rem 1rem}.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}.q{background:#fff;border:1px solid #c9d1cc;border-radius:.5rem;padding:.6rem .9rem}details{margin-top:1.4rem;border-top:1px solid #c9d1cc;padding-top:.6rem}summary{cursor:pointer;font-weight:700;padding:.4rem 0}footer{margin-top:2.5rem;color:#6b7771;font-size:.85rem}@media(prefers-color-scheme:dark){body{background:#14201b;color:#e7efe9}input,select,textarea,.slot,.pickday{background:#1c2b24;color:#e7efe9;border-color:#5b6b63}.note,footer{color:#a9b8b0}.ok{background:#173326;border-color:#2f6a4c}.bad{background:#3a1c18;border-color:#7a3a33}.q{background:#1c2b24;border-color:#5b6b63}details{border-color:#5b6b63}}";

function shell(title, inner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>${inner}<footer>Made with Kyro</footer></main></body></html>`;
}
// the same page shell, marked with the language it is in (Arabic reads right to left)
const inLanguage = (lang, html) => html.replace('<html lang="en">', () => `<html lang="${lang}"${lang === "ar" ? ' dir="rtl"' : ""}>`);
const chatNote = (lang, title, text) => inLanguage(lang, shell(title, `<h1>${esc(title)}</h1><p>${esc(text)}</p>`));
const notFoundHtml = () => shell("Page not available", `<h1>This page is not available</h1><p>The link may be wrong, or the page has been turned off.</p>`);

// ---- reading a visitor's form ----
function parseForm(raw) {
  const params = new URLSearchParams(String(raw || ""));
  const out = {};
  for (const [key, value] of params) if (/^[a-z0-9_]{1,12}$/i.test(key) && !(key in out)) out[key] = value;
  return out;
}

// the signed time token: "<issued-at ms>.<hmac>" so a page that is too fresh (a bot), too old, or for another page is refused
function tokenFor(secret, slug, at) { return `${at}.${crypto.createHmac("sha256", secret).update(`${slug}|${at}`).digest("base64url").slice(0, 22)}`; }
function tokenOk(secret, slug, token, now) {
  const m = /^(\d{10,16})\.([A-Za-z0-9_-]{22})$/.exec(String(token || ""));
  if (!m) return false;
  const expected = tokenFor(secret, slug, m[1]).split(".")[1];
  const a = Buffer.from(m[2]); const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  const age = now - Number(m[1]);
  return age >= MIN_FILL_MS && age <= MAX_FILL_MS;
}

// ---- the booking times that are free ----
const pad = n => String(n).padStart(2, "0");
const hhmm = minutes => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
const toMin = time => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(time || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
function slotsFor(editable, page, now) {
  const clock = localClock(now, page.zone || undefined);
  const minutes = Math.max(10, Number(page.minutes) || 30);
  const days = Math.min(Math.max(Number(page.daysAhead) || 14, 1), 30);
  const nowTime = hhmm(clock.minutes);
  const out = [];
  for (let i = 0; i < days && out.length < 8; i += 1) {
    const day = addDays(clock.day, i);
    const hours = scheduling.hoursFor(editable, day);
    if (!hours) continue;
    const times = [];
    for (let start = toMin(hours.open); start + minutes <= toMin(hours.close) && times.length < 48; start += STEP) {
      if (scheduling.check(editable, day, hhmm(start), minutes, { today: clock.day, nowTime }).ok) times.push(hhmm(start));
    }
    if (times.length) out.push({ day, times });
  }
  return { slots: out, today: clock.day, nowTime, minutes };
}
const clockWords = time => { const [h, m] = time.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? `:${pad(m)}` : ""} ${h < 12 ? "AM" : "PM"}`; };

// ---- the page ----
const dayWords = (lang, day, today) => (lang === "en" ? describeDay(day, today) : new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn" : lang, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`)));
const timeWords = (lang, time) => (lang === "en" ? clockWords(time) : time);
// the language of a booking page, form or survey: what the visitor picked, else the page's own, else their browser's
function visitorLanguage(chosen, page, accept = "") {
  const known = value => (value && Object.prototype.hasOwnProperty.call(bookingWords.WORDS, value) ? value : "");
  return known(chosen) || known(page.lang) || String(accept).split(",").map(item => known(item.trim().slice(0, 2).toLowerCase())).find(Boolean) || "en";
}
const languageNav = (page, lang, day = "") => `<p class="note">${Object.keys(chatWords.WORDS).map(code => (code === lang ? `<strong>${esc(chatWords.WORDS[code].language)}</strong>` : `<a style="display:inline-block;white-space:nowrap" href="/p/${esc(page.slug)}?lang=${code}${day ? `&amp;day=${esc(day)}` : ""}">${esc(chatWords.WORDS[code].language)}</a>`)).join(" · ")}</p>`;
// which day's times to show: the one asked for, the one a returned form was for, or the only one there is ("" shows the days)
function dayShown(found, asked) {
  if (found.slots.some(item => item.day === asked)) return asked;
  return found.slots.length === 1 ? found.slots[0].day : "";
}
function renderForm(page, { token, editable, now, message, values = {}, lang = "en", day: asked = "" }) {
  const w = bookingWords.WORDS[lang], c = chatWords.WORDS[lang];
  // (a message the page itself raised is shown in the visitor's language)
  const said = { "Please enter your name.": c.needName, "Please enter your phone number or email.": c.needContact, "Please choose a time.": w.needTime, "Sorry, that time was just taken. Please choose another.": w.taken, "Please fill in at least one answer.": w.needAnswer, "Please give a phone number or email so they can reply.": w.needReply, "That is too long. Please shorten it.": w.long }[message] || message;
  const fields = pagesVoice.fieldList(page);
  const rows = [];
  if (page.kind === "booking") {
    const found = slotsFor(editable, page, now), { slots, today } = found;
    const shown = dayShown(found, asked || String(values.slot || "").slice(0, 10));
    if (!slots.length) rows.push(`<p class="bad">${esc(w.none)}</p>`);
    // first screen: the days only, as big buttons
    else if (!shown) return `${said ? `<p class="bad">${esc(said)}</p>` : ""}<p class="day">${esc(w.day)}</p>${slots.map(item => `<a class="pickday" href="/p/${esc(page.slug)}?lang=${lang}&amp;day=${item.day}">${esc(dayWords(lang, item.day, today))}</a>`).join("")}`;
    else {
      const day = slots.find(item => item.day === shown);
      if (slots.length > 1) rows.push(`<p><a href="/p/${esc(page.slug)}?lang=${lang}">${esc(w.otherDay)}</a></p>`);
      rows.push(`<p class="day">${esc(dayWords(lang, day.day, today))}</p><p>${esc(w.choose)}</p><div class="slots">${day.times.map(time => `<label class="slot"><input type="radio" name="slot" value="${esc(`${day.day}T${time}`)}"${values.slot === `${day.day}T${time}` ? " checked" : ""} required> ${esc(timeWords(lang, time))}</label>`).join("")}</div>`);
      rows.push(`<label for="n">${esc(c.name)}</label><input id="n" name="n" maxlength="80" autocomplete="name" required value="${esc(values.n)}"><label for="c">${esc(c.contact)}</label><input id="c" name="c" maxlength="120" autocomplete="email" required value="${esc(values.c)}"><label for="q">${esc(w.note)}</label><textarea id="q" name="q" maxlength="${ANSWER_MAX}">${esc(values.q)}</textarea>`);
    }
  } else {
    fields.forEach((label, index) => {
      const key = `f${index}`;
      const rating = /\(1-5\)\s*$/.test(label); const yesno = /\(yes\/no\)\s*$/i.test(label);
      const shown = label.replace(/\s*\((?:1-5|yes\/no)\)\s*$/i, "");
      const long = /message|comment|tell|why|what|how|anything|improve|note|describe|question/i.test(label) && !rating && !yesno;
      const value = values[key] || "";
      rows.push(`<label for="${key}">${esc(shown)}</label>${rating ? `<select id="${key}" name="${key}"><option value="">${esc(w.option)}</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}"${String(n) === value ? " selected" : ""}>${n}${n === 1 ? ` (${esc(w.poor)})` : n === 5 ? ` (${esc(w.great)})` : ""}</option>`).join("")}</select>` : yesno ? `<select id="${key}" name="${key}"><option value="">${esc(w.option)}</option><option value="Yes"${value === "Yes" ? " selected" : ""}>${esc(w.yes)}</option><option value="No"${value === "No" ? " selected" : ""}>${esc(w.no)}</option></select>` : long ? `<textarea id="${key}" name="${key}" maxlength="${ANSWER_MAX}">${esc(value)}</textarea>` : `<input id="${key}" name="${key}" maxlength="${ANSWER_MAX}" value="${esc(value)}">`}`);
    });
  }
  if (!rows.length) return "";
  const consent = page.askConsent === "yes" ? `<label class="check"><input type="checkbox" name="agree" value="yes"> ${esc(c.consent)}</label>` : "";
  const button = !page.button || page.button === "Book this time" ? (page.kind === "booking" ? w.book : w.send) : page.button === "Send" ? w.send : page.button === "Send my answers" ? w.sendAnswers : page.button;
  return `<form method="post" action="/p/${esc(page.slug)}" autocomplete="on">${said ? `<p class="bad">${esc(said)}</p>` : ""}${rows.join("")}${consent}<div class="hp" aria-hidden="true"><label for="website">${esc(c.empty)}</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div><input type="hidden" name="t" value="${esc(token)}"><input type="hidden" name="lang" value="${lang}"><button type="submit">${esc(button)}</button><p class="note">${esc(c.sentTo)}</p></form>`;
}
// the chat page: no script, so a question is a form post and the answer comes back on a fresh page with the question above it, another question box below, and a way to leave a message.
// It is in the visitor's choice of the ten languages (chat-words.js), the business's own first; what the owner wrote (answers, their own headline or words) is never changed.
const STARTER_BODY = chatWords.WORDS.en.intro;
function renderChat(page, { token, message, values = {}, question = "", answer = null, leave = false, lang: chosen = "", bookingSlug = "" }) {
  const lang = chatWords.languageOf(chosen || page.lang);
  const w = chatWords.WORDS[lang];
  const hidden = `<div class="hp" aria-hidden="true"><label for="website">${esc(w.empty)}</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div><input type="hidden" name="t" value="${esc(token)}"><input type="hidden" name="lang" value="${lang}">`;
  const answered = Boolean(answer && answer.text);
  const thread = question ? `<p class="q"><strong>${esc(w.asked)}</strong> ${esc(question)}</p>${answered ? `<p class="ok">${esc(answer.text)}</p>` : `<p class="bad">${esc(w.noAnswer)}</p>`}` : "";
  const button = !page.button || page.button === "Ask" ? w.button : page.button;
  const ask = `<form method="post" action="/p/${esc(page.slug)}" autocomplete="off"><input type="hidden" name="act" value="ask"><label for="q">${esc(question ? w.askMore : w.ask)}</label><input id="q" name="q" maxlength="${CHAT_QUESTION_MAX}" required>${hidden}<button type="submit">${esc(button)}</button></form>`;
  const consent = page.askConsent === "yes" ? `<label class="check"><input type="checkbox" name="agree" value="yes"> ${esc(w.consent)}</label>` : "";
  const open = leave || (question && !answered);
  const said = { "Please enter your name.": w.needName, "Please enter your phone number or email.": w.needContact, "Please type a message.": w.needMessage }[message] || message;
  const form = `<details${open ? " open" : ""}><summary>${esc(w.leave)}</summary><form method="post" action="/p/${esc(page.slug)}" autocomplete="on">${said ? `<p class="bad">${esc(said)}</p>` : ""}<input type="hidden" name="act" value="leave"><label for="n">${esc(w.name)}</label><input id="n" name="n" maxlength="80" autocomplete="name" required value="${esc(values.n)}"><label for="c">${esc(w.contact)}</label><input id="c" name="c" maxlength="120" autocomplete="email" required value="${esc(values.c)}"><label for="m">${esc(w.message)}</label><textarea id="m" name="m" maxlength="${ANSWER_MAX}">${esc(values.m !== undefined ? values.m : question)}</textarea>${consent}${hidden.replace('for="website"', 'for="website2"').replace('id="website"', 'id="website2"')}<button type="submit">${esc(w.send)}</button><p class="note">${esc(w.sentTo)}</p></form></details>`;
  const nav = `<p class="note">${Object.keys(chatWords.WORDS).map(code => (code === lang ? `<strong>${esc(chatWords.WORDS[code].language)}</strong>` : `<a style="display:inline-block;white-space:nowrap" href="/p/${esc(page.slug)}?lang=${code}">${esc(chatWords.WORDS[code].language)}</a>`)).join(" · ")}</p>`;
  const headline = !page.headline || page.headline === "Ask Us" ? w.title : page.headline;
  const body = !page.body || page.body === STARTER_BODY ? w.intro : page.body;
  return inLanguage(lang, shell(!page.title || page.title === "Ask Us" ? w.title : page.title, `${nav}<h1>${esc(headline)}</h1>${paragraphs(body)}<p class="note">${esc(w.helper)}</p>${bookingSlug ? `<p><a href="/p/${esc(bookingSlug)}?lang=${lang}"><strong>${esc(bookingTitle(lang))}</strong></a></p>` : ""}${thread}${ask}${form}`));
}
function renderPage(page, ctx) {
  if (page.kind === "chat") return renderChat(page, { ...ctx, leave: Boolean(ctx.message) });
  const lang = visitorLanguage(ctx.lang, page, ctx.accept);
  const body = String(page.body || "").replace(/^Pick a time that suits you\./, bookingWords.WORDS[lang].pick);
  const own = page.headline === autoBooking.PAGE_TITLE ? bookingTitle(lang) : page.headline || page.title;
  const whose = page.title === autoBooking.PAGE_TITLE && ctx.business ? `<p><strong>${esc(ctx.business)}</strong></p>` : "";
  const day = page.kind === "booking" ? String(ctx.day || "").replace(/[^0-9-]/g, "") : "";
  const intro = `${languageNav(page, lang, day)}${whose}<h1>${esc(own)}</h1>${paragraphs(body)}`;
  return inLanguage(lang, shell(page.title === autoBooking.PAGE_TITLE ? bookingTitle(lang) : page.title, intro + renderForm(page, { ...ctx, lang })));
}
const thanks = (page, extra = "", lang = "en") => inLanguage(lang, shell(page.title, `<h1>${esc(lang === "en" ? "Thank you" : chatWords.WORDS[lang].thanks)}</h1><p class="ok">${esc(extra || (page.kind === "survey" ? bookingWords.WORDS[lang].answered : chatWords.WORDS[lang].sent))}</p>`));

// ---- what a submission does to the workspace ----
const CONTACT_LABEL = /phone|mobile|email|e-mail|contact|whatsapp|number/i;
const NAME_LABEL = /(^|\b)(?:your\s+|full\s+)?name\b/i;
function readSubmission(page, form, now) {
  const clock = localClock(now, page.zone || undefined);
  const answers = []; let name = ""; let contact = ""; let total = 0;
  if (page.kind === "booking" || page.kind === "chat") {
    name = tidy(form.n, 80); contact = tidy(form.c, 120);
    const q = tidy(page.kind === "chat" ? form.m : form.q, ANSWER_MAX);
    if (!name) return { error: "Please enter your name." };
    if (!contact) return { error: "Please enter your phone number or email." };
    if (q) answers.push(page.kind === "chat" ? `Message: ${q}` : `Note: ${q}`);
    if (page.kind === "chat" && !q) return { error: "Please type a message." };
  } else {
    const labels = pagesVoice.fieldList(page);
    labels.forEach((label, index) => {
      const value = tidy(form[`f${index}`], ANSWER_MAX);
      if (!value) return;
      const rating = /\(1-5\)\s*$/.test(label);
      if (rating && !/^[1-5]$/.test(value)) return;
      const shown = label.replace(/\s*\((?:1-5|yes\/no)\)\s*$/i, "");
      total += value.length;
      answers.push(`${shown}: ${value}`);
      if (page.kind !== "survey") {
        if (!contact && CONTACT_LABEL.test(label)) contact = value.slice(0, 120);
        else if (!name && NAME_LABEL.test(label)) name = value.slice(0, 80);
      }
    });
    if (!answers.length) return { error: "Please fill in at least one answer." };
    if (page.kind === "form" && !contact) return { error: "Please give a phone number or email so they can reply." };
  }
  if (total > TOTAL_MAX) return { error: "That is too long. Please shorten it." };
  const agree = page.askConsent === "yes" && form.agree === "yes";
  return { name, contact, answers: answers.join(" | ").slice(0, TOTAL_MAX), agree, day: clock.day, at: `${clock.day} ${hhmm(clock.minutes)}` };
}

function applySubmission(editable, page, sub, form, now) {
  const clock = localClock(now, page.zone || undefined);
  const responses = [...(editable.pageResponses || []), { page: page.slug, title: page.title, at: sub.at, name: sub.name, contact: sub.contact, answers: sub.answers, consent: sub.agree ? "yes" : "", kind: page.kind }];
  const capped = responses.length > pagesVoice.MAX_RESPONSES ? responses.slice(responses.length - pagesVoice.MAX_RESPONSES) : responses;
  let next = { ...editable, pageResponses: capped };
  let bookedAt = "";
  if (page.kind === "booking") {
    const [day, time] = String(form.slot || "").split("T");
    const minutes = Math.max(10, Number(page.minutes) || 30);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "") || !/^\d{2}:\d{2}$/.test(time || "")) return { error: "Please choose a time." };
    const verdict = scheduling.check(next, day, time, minutes, { today: clock.day, nowTime: hhmm(clock.minutes) });
    if (!verdict.ok) return { conflict: true };
    const words = `${describeDay(day, clock.day)} at ${clockWords(time)}`;
    bookedAt = words;
    next = { ...next, appointments: [...(next.appointments || []), { title: `${page.title}: ${sub.name}`, start: words, end: "", notes: sub.answers || "Booked on the website.", status: "scheduled", calendarEventId: "", calendarLink: "", startAt: `${day}T${time}`, durationMinutes: minutes, customer: sub.name, service: page.title, confirmation: "online" }] };
  }
  // a form or a booking adds the person to the customers; a survey is anonymous
  if (page.kind !== "survey" && sub.contact) {
    const key = lower(sub.contact).replace(/[\s()-]/g, "");
    const leads = next.leads || [];
    const at = leads.findIndex(row => (row.contact && lower(row.contact).replace(/[\s()-]/g, "") === key) || (sub.name && lower(row.name) === lower(sub.name)));
    const consentRow = sub.agree ? { messageConsent: "yes", messageConsentDate: clock.day } : {};
    if (at < 0) next = { ...next, leads: [...leads, { name: sub.name || sub.contact, contact: sub.contact, type: "customer", need: (sub.answers || "").slice(0, 300), stage: "new", nextAction: "", followUpDate: "", source: `page: ${page.title}`, ...consentRow }].slice(0, 200) };
    else if (sub.agree && !String(leads[at].messageConsent || "").trim()) next = { ...next, leads: leads.map((row, i) => (i === at ? { ...row, ...consentRow } : row)) };
    const who = sub.name || sub.contact;
    next = { ...next, contactNotes: [...(next.contactNotes || []), { contact: (leads[at] || {}).name || who, at: clock.day, kind: "page", text: page.kind === "booking" ? `Booked online: ${page.title}, ${bookedAt}` : page.kind === "chat" ? `Left a message on the ${page.title} chat${sub.answers ? `: ${sub.answers.slice(0, 200)}` : ""}` : `Sent the ${page.title} form${sub.answers ? `: ${sub.answers.slice(0, 200)}` : ""}` }].slice(-2000) };
  }
  return { editable: next, bookedAt };
}

// ---- the HTTP side ----
// model: the AI model for the front desk (receptionist.js), or null for the owner's written answers only. Unset, it is the runtime planner's own model; KYRO_FRONT_DESK_AI=0 turns it off.
const bookingTitle = lang => autoBooking.WORDS[lang]?.page || autoBooking.PAGE_TITLE;
const contactKey = contact => lower(contact).replace(/[\s()-]/g, "");
function createPublicPages({ runtime, env = process.env, now = () => new Date(), notify = null, emailOwner = null, logger = null, model = undefined, cancelLink = null }) {
  if (typeof runtime !== "function") throw new Error("A way to reach the runtime is required.");
  const secret = env.PUBLIC_PAGES_SECRET || env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
  const hits = new Map();
  const tooMany = (key, limit) => {
    const at = now().getTime(); const list = (hits.get(key) || []).filter(time => at - time < 3600_000);
    if (list.length >= limit) { hits.set(key, list); return true; }
    list.push(at); hits.set(key, list);
    if (hits.size > 5000) for (const [k, v] of hits) { if (!v.some(time => at - time < 3600_000)) hits.delete(k); }
    return false;
  };
  const send = (res, status, html, extra = {}) => { res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer", ...extra }); res.end(html); return true; };
  const readBody = req => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", chunk => { size += chunk.length; if (size > BODY_MAX) { reject(Object.assign(new Error("too large"), { code: "too_large" })); req.destroy(); return; } chunks.push(chunk); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
  const clientKey = req => String((req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "unknown").slice(0, 64);
  const found = async slug => {
    const active = await runtime();
    const repository = active.businessRecords;
    if (!repository?.findPageRecord) return { repository: null };
    const record = await repository.findPageRecord({ slug });
    if (!record) return { repository, record: null };
    const editable = normalizeEditable(record.data.info, record.data.editable);
    const page = (editable.pages || []).find(item => item.slug === slug && item.status === "on") || null;
    return { active, repository, record, editable, page };
  };

  async function handle(req, res, url) {
    const m = /^\/p\/([a-z0-9-]{5,80})\/?$/.exec(url.pathname);
    if (!m || !SLUG.test(m[1])) return false;
    const slug = m[1];
    if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "POST") return send(res, 405, shell("Not allowed", "<h1>Not allowed</h1>"), { allow: "GET, HEAD, POST" });
    let state;
    try { state = await found(slug); } catch (error) { logger?.error?.("public_page.lookup_failed", { error: { code: error.code, message: error.message } }); return send(res, 503, shell("Try again later", "<h1>Please try again in a moment</h1>")); }
    if (!state.page) return send(res, 404, notFoundHtml());
    const at = now();
    const accept = String(req.headers["accept-language"] || "");
    // the booking page made at sign-up, while it is on: the chat page links to it
    const bookingSlug = (state.editable.pages || []).find(item => item.slug === state.record.data?.bookingSlug && item.status === "on")?.slug || "";
    if (req.method !== "POST") return send(res, 200, req.method === "HEAD" ? "" : renderPage(state.page, { bookingSlug, business: state.record.data?.info?.businessName || "", token: tokenFor(secret, slug, String(at.getTime())), editable: state.editable, now: at, lang: url.searchParams?.get("lang") || "", day: url.searchParams?.get("day") || "", accept }));

    if (!/^application\/x-www-form-urlencoded\b/i.test(String(req.headers["content-type"] || ""))) return send(res, 415, shell("Not allowed", "<h1>Not allowed</h1>"));
    // a chat page's body is read first, because a question (answered, nothing saved) and a message (saved like a form) are limited differently
    let form = null;
    const readForm = async () => { try { form = parseForm(await readBody(req)); return null; } catch (error) { return send(res, error.code === "too_large" ? 413 : 400, shell("Too long", "<h1>That was too long</h1>")); } };
    if (state.page.kind === "chat") { const failed = await readForm(); if (failed) return failed; }
    const asking = state.page.kind === "chat" && form.act === "ask";
    const limited = asking ? tooMany(`chatip:${slug}:${clientKey(req)}`, CHAT_PER_IP_PER_HOUR) || tooMany(`chatpage:${slug}`, CHAT_PER_PAGE_PER_HOUR) : tooMany(`ip:${slug}:${clientKey(req)}`, PER_IP_PER_HOUR) || tooMany(`page:${slug}`, PER_PAGE_PER_HOUR);
    if (limited && state.page.kind === "chat") { const w = chatWords.WORDS[chatWords.languageOf(form?.lang || state.page.lang)]; return send(res, 429, chatNote(chatWords.languageOf(form?.lang || state.page.lang), w.title, w.wait), { "retry-after": "3600" }); }
    if (limited) return send(res, 429, shell("Please wait", "<h1>Please try again later</h1><p>Too many answers were sent to this page. Please wait a while.</p>"), { "retry-after": "3600" });
    if (!form) { const failed = await readForm(); if (failed) return failed; }
    // a bot fills the hidden field or posts at once; an old or foreign page has no good token. All of them are told the same, kindly
    const lang = state.page.kind === "chat" ? chatWords.languageOf(form.lang || state.page.lang) : visitorLanguage(form.lang, state.page, accept);
    if ((form.website || !tokenOk(secret, slug, form.t, at.getTime())) && (state.page.kind === "chat" || lang !== "en")) return send(res, 400, chatNote(lang, chatWords.WORDS[lang].title, chatWords.WORDS[lang].old));
    if (form.website || !tokenOk(secret, slug, form.t, at.getTime())) return send(res, 400, shell("Please try again", `<h1>Please load the page again</h1><p class="bad">The page was out of date. Open the link again and send it once more.</p>`));
    if (asking) {
      const question = tidy(form.q, CHAT_QUESTION_MAX);
      const freshToken = tokenFor(secret, slug, String(at.getTime() - MIN_FILL_MS - 1));
      if (!question) return send(res, 422, renderPage(state.page, { bookingSlug, business: state.record.data?.info?.businessName || "", token: freshToken, editable: state.editable, now: at, lang }));
      const businessName = String(state.record.data?.info?.businessName || state.page.title);
      let answer = chatAnswer.answerFor(state.editable, question, businessName);
      // (no written answer matched: the front desk answers from the same written facts, in the customer's language, or the page offers to take a message as before)
      // (once paid plans are on, the AI answers only for a business on a Kyro for Business plan; the owner's written answers always work)
      if (answer.kind === "none" && env.KYRO_FRONT_DESK_AI !== "0" && frontDeskPlans.access(state.record.data?.subscription, env).chat) {
        let frontDesk = model;
        if (frontDesk === undefined) frontDesk = state.active?.planner?.model || null;
        answer = (await receptionist.receptionistAnswer({ model: frontDesk, editable: state.editable, businessName, question, tenantId: state.record.tenant_id })) || answer;
      }
      return send(res, 200, renderChat(state.page, { bookingSlug, token: freshToken, question, answer, lang }));
    }
    if (state.page.kind === "chat" && form.act !== "leave") return send(res, 400, shell("Please try again", `<h1>Please load the page again</h1>`));
    const sub = readSubmission(state.page, form, at);
    if (sub.error) return send(res, 422, renderPage(state.page, { business: state.record.data?.info?.businessName || "", token: tokenFor(secret, slug, String(at.getTime() - MIN_FILL_MS - 1)), editable: state.editable, now: at, message: sub.error, values: form, lang }));

    let outcome = null; let current = state;
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
      const dayCount = (current.editable.pageResponses || []).filter(row => String(row.at).slice(0, 10) === sub.day).length;
      if (dayCount >= PER_WORKSPACE_PER_DAY) return send(res, 429, shell("Closed for today", "<h1>This page cannot take more answers today</h1><p>Please try again tomorrow.</p>"));
      const made = applySubmission(current.editable, current.page, sub, form, at);
      if (made.error) return send(res, 422, renderPage(current.page, { business: current.record.data?.info?.businessName || "", token: tokenFor(secret, slug, String(at.getTime() - MIN_FILL_MS - 1)), editable: current.editable, now: at, message: made.error, values: form, lang }));
      if (made.conflict) return send(res, 409, renderPage(current.page, { business: current.record.data?.info?.businessName || "", token: tokenFor(secret, slug, String(at.getTime() - MIN_FILL_MS - 1)), editable: current.editable, now: at, message: "Sorry, that time was just taken. Please choose another.", values: form, lang }));
      try {
        await current.repository.update({ tenantId: current.record.tenant_id, recordId: current.record.record_id, actorId: current.record.owner_id, expectedVersion: current.record.version, data: { ...current.record.data, editable: made.editable,
          // the language this customer used, so a follow-up to them is written in it (morning-email.js)
          ...(sub.contact ? { customerLanguages: { ...(current.record.data.customerLanguages || {}), [contactKey(sub.contact)]: lang } } : {}) }, provenance: { source: "public-page" } });
        outcome = made; break;
      } catch (error) {
        if (attempt === SAVE_ATTEMPTS - 1) { logger?.error?.("public_page.save_failed", { error: { code: error.code, message: error.message } }); return send(res, 503, shell("Try again later", "<h1>Please try again in a moment</h1>")); }
        try { current = await found(slug); } catch { return send(res, 503, shell("Try again later", "<h1>Please try again in a moment</h1>")); }
        if (!current.page) return send(res, 404, notFoundHtml());
      }
    }
    // a message left on the chat page also goes to the owner's email (not waited for: the visitor is looking at the page)
    if (typeof emailOwner === "function" && (state.page.kind === "chat" || state.page.kind === "booking")) Promise.resolve(emailOwner({ tenantId: current.record.tenant_id, userId: current.record.owner_id, kind: state.page.kind, business: current.record.data.info?.businessName || state.page.title, name: sub.name, contact: sub.contact,
      message: state.page.kind === "chat" ? form.m : form.q, ...(state.page.kind === "booking" ? { when: String(form.slot || ""), ...(cancelLink ? { cancelUrl: cancelLink(current.record.record_id, bookingKey(String(form.slot || ""), sub.name)) } : {}) } : {}) })).catch(() => {});
    if (typeof notify === "function") {
      try { await notify({ tenantId: current.record.tenant_id, userId: current.record.owner_id, key: `page:${slug}:${at.getTime()}:${crypto.randomBytes(3).toString("hex")}`, title: state.page.kind === "booking" ? `New booking: ${state.page.title}` : state.page.kind === "chat" ? `New chat message: ${state.page.title}` : `New answer: ${state.page.title}`, body: state.page.kind === "booking" ? `${sub.name || "Someone"} booked ${outcome.bookedAt}.` : state.page.kind === "chat" ? `${sub.name || "Someone"} left a message on your chat page.` : state.page.kind === "survey" ? "Someone answered your survey." : `${sub.name || "Someone"} sent the ${state.page.title} form.` }); } catch (error) { logger?.error?.("public_page.notify_failed", { error: { code: error.code, message: error.message } }); }
    }
    if (state.page.kind === "chat") return send(res, 200, chatNote(lang, chatWords.WORDS[lang].thanks, chatWords.WORDS[lang].sent));
    const [day, time] = String(form.slot || "").split("T");
    const when = state.page.kind !== "booking" ? "" : lang === "en" ? outcome.bookedAt : `${dayWords(lang, day, day)}, ${timeWords(lang, time)}`;
    return send(res, 200, thanks(state.page, when ? bookingWords.WORDS[lang].booked.replace("{when}", () => when) : "", lang));
  }
  return Object.freeze({ handle });
}

module.exports = Object.freeze({ createPublicPages, renderPage, readSubmission, applySubmission, slotsFor, parseForm, tokenFor, tokenOk, esc, SLUG, PER_IP_PER_HOUR, PER_PAGE_PER_HOUR, PER_WORKSPACE_PER_DAY, MIN_FILL_MS, MAX_FILL_MS });
