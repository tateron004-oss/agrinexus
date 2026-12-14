"use strict";

// SET UP MY FRONT DESK (owner, 9 December 2026: "we must expect for the businesses to be everything from cooking to washing windows and all points in between ... yes build the setup interview").
// An owner says "set up my front desk" and Kyro asks the eight things nearly every small business is asked (public/kyro-intake-forms.js "frontDeskSetup", one question at a time). This file turns the
// owner's answers into the front desk's facts, in one write the owner says yes to:
//   * each answer becomes a chat answer (editable.chatAnswers) under a topic customers' words meet ("prices, costs and quotes"), in the owner's own words;
//   * the hours answer ("Monday to Friday 8 to 6, Saturday 9 to 1") becomes the real opening hours when every part of it can be read; otherwise it is kept as a chat answer, in the owner's words;
//   * a chat page called Ask Us is made when the business has none, so there is a link to give customers at once.
// The web chat and the phone front desk then answer only from these facts (nexus/pages/chat-answer.js, receptionist.js, phone-front-desk.js). Saying it again replaces the answers it made before, and
// leaves every other chat answer alone. Nothing is sent to anyone.

const scheduleVoice = require("./scheduling-voice.js");
const pagesVoice = require("./pages-voice.js");
const chatVoice = require("./chat-voice.js");
const { PHONE_LANGUAGES, MAX_PHONE_LANGUAGES, phoneLanguagesOf } = require("./phone-lines.js");

const lower = value => String(value || "").toLowerCase();
const clean = value => String(value ?? "").replace(/\s+/g, " ").trim();
const sentence = value => { const t = clean(value).replace(/^["'“”]+|["'“”]+$/g, ""); if (!t) return ""; const out = t.charAt(0).toUpperCase() + t.slice(1); return /[.!?]$/.test(out) ? out : `${out}.`; };

// The eight questions, in the order Kyro asks them. `topic` is what the chat matches a customer's words against, and what the owner hears when they ask "what are my chat answers".
const SETUP_TOPICS = Object.freeze([
  Object.freeze({ key: "what", topic: "services, products and what we offer", label: "What you do" }),
  Object.freeze({ key: "area", topic: "location and the area we serve", label: "Where" }),
  Object.freeze({ key: "price", topic: "prices, costs and quotes", label: "Prices" }),
  Object.freeze({ key: "hours", topic: "hours and the days we are available", label: "Hours" }),
  Object.freeze({ key: "book", topic: "booking, appointments and orders", label: "Booking and orders" }),
  Object.freeze({ key: "travel", topic: "delivery, pickup and coming to you", label: "Delivery or coming to you" }),
  Object.freeze({ key: "pay", topic: "payment, cash, cards and ways to pay", label: "Payment" }),
  Object.freeze({ key: "problem", topic: "refunds, returns, guarantees and problems", label: "If something goes wrong" })
]);
const SETUP_KEYS = Object.freeze(SETUP_TOPICS.map(item => item.key));
const SETUP_TOPIC_SET = new Set(SETUP_TOPICS.map(item => lower(item.topic)));
const CHAT_PAGE_TITLE = "Ask Us";
const DAY_NAMES = Object.freeze(["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]);
const WEEK_ORDER = Object.freeze(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]);

// The sentence the finished interview sends (with the answers in args.frontDesk). It is never what a person says: "set up my front desk" starts the interview on the page.
const SAVE_COMMAND = "Save my front desk setup answers";
const SAVE_PATTERN = /^save my front desk setup answers\.?$/i;
// "Add French to my business phone", "answer my business phone in Arabic too", "take Hausa off my phone line"
const PHONE_NAMES = Object.freeze({ spanish: "es", french: "fr", portuguese: "pt", arabic: "ar", swahili: "sw", kiswahili: "sw", hausa: "ha", amharic: "am", yoruba: "yo", igbo: "ig" });
const NAMES = `(${Object.keys(PHONE_NAMES).join("|")})`;
const LEAD = "^(?:(?:please|kyro|nexus)[, ]+|(?:can|could) you\\s+)*";
const PHONE = "(?:my|our|the)\\s+(?:business\\s+)?(?:phone(?: line| front desk)?|front desk)";
const PHONE_ON = [new RegExp(`${LEAD}(?:add|turn on|switch on|enable|offer)\\s+${NAMES}\\s+(?:to|on|for)\\s+${PHONE}[.!?]*$`, "i"), new RegExp(`${LEAD}(?:answer|make)\\s+${PHONE}\\s+(?:answer\\s+)?(?:(?:also|too)\\s+)?in\\s+${NAMES}(?:\\s+(?:too|also|as well))?[.!?]*$`, "i")];
const PHONE_OFF = [new RegExp(`${LEAD}(?:remove|turn off|switch off|disable|take)\\s+${NAMES}\\s+(?:off\\s+|from\\s+|on\\s+|for\\s+|off of\\s+)?${PHONE}[.!?]*$`, "i"), new RegExp(`${LEAD}stop\\s+(?:answering|offering)\\s+(?:${PHONE}\\s+in\\s+)?${NAMES}(?:\\s+on\\s+${PHONE})?[.!?]*$`, "i")];
// -> { on, language: "fr" } or null
function phoneLanguageRequest(command) {
  const said = clean(command);
  for (const [on, patterns] of [[false, PHONE_OFF], [true, PHONE_ON]]) for (const pattern of patterns) { const found = pattern.exec(said); if (found) return { on, language: PHONE_NAMES[found[1].toLowerCase()] }; }
  return null;
}
const classifySetup = command => {
  if (SAVE_PATTERN.test(clean(command))) return "frontDeskSetup";
  const phone = phoneLanguageRequest(command);
  return phone ? (phone.on ? "phoneLanguageOn" : "phoneLanguageOff") : null;
};

function planPhoneLanguage({ on, language, editable = {}, workspace = "your workspace" }) {
  const name = `"${workspace}"`;
  const current = phoneLanguagesOf(editable.phoneLanguages);
  const spoken = PHONE_LANGUAGES[language]?.name;
  if (!spoken) return { response: "I can add Spanish, French, Portuguese, Arabic, Kiswahili, Hausa, Amharic, Yoruba or Igbo to your business phone. Which one?", info: true };
  if (on === current.includes(language)) return { response: on ? `${spoken} is already offered on the business phone for ${name}.` : `${spoken} is not turned on for the business phone of ${name}.`, info: true };
  if (on && current.length >= MAX_PHONE_LANGUAGES) return { response: `The business phone for ${name} already offers ${current.map(code => PHONE_LANGUAGES[code].name).join(", ")} besides English. A longer menu loses callers. Take one off first.`, info: true };
  const next = on ? [...current, language] : current.filter(code => code !== language);
  const menu = next.map((code, index) => `press ${index + 2} for ${PHONE_LANGUAGES[code].name}`).join(", ");
  return {
    prompt: on
      ? `I will add ${spoken} to the business phone for ${name}. After the English greeting callers will hear: ${menu}. A caller who chooses one is answered in that language from what you wrote down. Should I go ahead?`
      : `I will take ${spoken} off the business phone for ${name}. ${next.length ? `Callers will hear: ${menu}.` : "Callers will hear English only."} Should I go ahead?`,
    apply: saved => ({ ...saved, phoneLanguages: next.join(",") }),
    done: on ? `${spoken} is now offered on the business phone for ${name}.` : `${spoken} is no longer offered on the business phone for ${name}.`
  };
}

// "Monday to Friday 8 to 6, Saturday 9 to 1, closed Sunday" -> the opening hours, when EVERY part can be read; otherwise null (the owner's words are then kept as a chat answer).
function hoursFrom(answer, { editable, workspace, today }) {
  const text = clean(answer);
  if (!text || text.length > 300) return null;
  if (/\b(?:appointment|call|varies|depends|flexible|by request|on request|24|around the clock|any ?time|seasonal|summer|winter)\b/i.test(text)) return null;
  // split at a comma, a semicolon, a full stop, or an "and" that starts a new set of days ("... and closed Sunday"); a part with no time and no "closed" ("Monday, Wednesday and Friday 9 to 5") joins the next
  const pieces = text.split(/\s*(?:;|,|\.\s|\band\b(?=\s+(?:closed\b|(?:on\s+)?(?:mon|tue|wed|thu|fri|sat|sun|weekend|weekday|every|daily)\w*[^,;]*?\d)))\s*/i).map(clean).filter(Boolean);
  const parts = [];
  let carry = "";
  for (const piece of pieces) {
    const joined = carry ? `${carry} ${piece}` : piece;
    if (!/\d|\b(?:closed|noon|midnight)\b/i.test(piece)) { carry = joined; continue; }
    parts.push(joined); carry = "";
  }
  if (carry) return null;
  if (!parts.length || parts.length > 7) return null;
  // The answer is the whole week: a day it does not name is closed. (The spoken "set my hours" changes only the days it names, on top of an assumed Monday to Friday, 9 to 5 when none are saved: "Monday, Wednesday and
  // Friday 9 to 5" would have left Tuesday and Thursday open. Each part is therefore read on its own and only its own days are kept.)
  const week = new Map();
  const said = [];
  for (const part of parts) {
    const days = scheduleVoice.daysIn(part);
    if (!days.length) return null;
    const plan = scheduleVoice.planScheduleWrite("setHours", { command: `set my hours ${part}`, editable: { ...editable, hours: [] }, workspace, today, nowTime: "12:00" });
    if (!plan || typeof plan.apply !== "function") return null;
    const rows = plan.apply({ ...editable, hours: [] }).hours || [];
    for (const day of days) {
      const row = rows.find(item => lower(item.day) === DAY_NAMES[day]);
      if (row) week.set(DAY_NAMES[day], { day: DAY_NAMES[day], open: row.open, close: row.close }); else week.delete(DAY_NAMES[day]);
    }
    said.push(plan.done.replace(/^Set the hours of "[^"]*" to /, "").replace(/^"[^"]*" is now closed on /, "closed on ").replace(/\.$/, ""));
  }
  return { hours: WEEK_ORDER.filter(day => week.has(day)).map(day => week.get(day)), said };
}

function planFrontDeskSetup({ args = {}, editable = {}, workspace = "your workspace", today = "" }) {
  const name = `"${workspace}"`;
  const given = args && typeof args.frontDesk === "object" && args.frontDesk ? args.frontDesk : {};
  const answers = {};
  for (const key of SETUP_KEYS) {
    const raw = Array.isArray(given[key]) ? given[key].join(" ") : given[key];
    const text = clean(raw).slice(0, chatVoice.ANSWER_MAX);
    if (text) answers[key] = text;
  }
  if (!answers.what) return { response: 'I need to know what your business does first. Say "set up my front desk" and I will ask you the questions again.', missingInformation: ["what"] };

  const hours = answers.hours ? hoursFrom(answers.hours, { editable, workspace, today }) : null;
  const rows = SETUP_TOPICS.filter(item => answers[item.key] && !(item.key === "hours" && hours)).map(item => ({ topic: item.topic, answer: sentence(answers[item.key]) }));
  const kept = (editable.chatAnswers || []).filter(row => !SETUP_TOPIC_SET.has(lower(row.topic)));
  const replaced = (editable.chatAnswers || []).length - kept.length;
  if (kept.length + rows.length > chatVoice.MAX_CHAT_ANSWERS) return { response: `${name} already holds too many chat answers to add these. Remove some first.`, info: true };

  const hasChatPage = (editable.pages || []).some(page => page.kind === "chat");
  const makePage = !hasChatPage && (editable.pages || []).length < pagesVoice.MAX_PAGES && !(editable.pages || []).some(page => lower(page.title) === lower(CHAT_PAGE_TITLE));
  const slug = makePage ? pagesVoice.newSlug(CHAT_PAGE_TITLE, new Set((editable.pages || []).map(page => page.slug))) : "";

  const lines = SETUP_TOPICS.filter(item => answers[item.key]).map(item => (item.key === "hours" && hours ? `Opening hours: ${hours.said.join("; ")}.` : `${item.label}: "${sentence(answers[item.key])}"`));
  const prompt = `I will save your front desk for ${name}. ${lines.join(" ")}`
    + `${replaced ? " These replace the answers from your last setup." : ""}`
    + `${makePage ? ` I will also make a chat page called ${CHAT_PAGE_TITLE}, with its own link for your customers.` : ""}`
    + " Customers may be shown these words as you said them, on your chat page and on your business phone. Should I go ahead?";

  const apply = current => {
    const others = (current.chatAnswers || []).filter(row => !SETUP_TOPIC_SET.has(lower(row.topic)));
    const next = { ...current, chatAnswers: [...others, ...rows].slice(0, chatVoice.MAX_CHAT_ANSWERS) };
    if (hours) next.hours = hours.hours;
    if (makePage && !(current.pages || []).some(page => page.kind === "chat")) {
      next.pages = [...(current.pages || []), { slug, kind: "chat", title: CHAT_PAGE_TITLE, headline: CHAT_PAGE_TITLE,
        body: "Ask a question and I will answer from what this business has written down. If I do not know, you can leave a message.",
        button: "Ask", fields: "", status: "on", askConsent: "yes", minutes: 0, daysAhead: 0, zone: "", createdOn: today }];
    }
    return next;
  };
  const link = makePage ? pagesVoice.linkOf(slug) : "";
  const done = `Your front desk is set up, with ${rows.length} ${rows.length === 1 ? "answer" : "answers"}${hours ? " and your opening hours" : ""}.`
    + (makePage ? ` Your chat page is called ${CHAT_PAGE_TITLE}, and its link is ${link}. Share it with your customers.` : ' Say "show my pages" for the link to your chat page.')
    + ' Say "what are my chat answers" to hear them, or "set up my front desk" any time to change them.';
  return { prompt, apply, done };
}

module.exports = Object.freeze({ SETUP_TOPICS, SETUP_KEYS, SAVE_COMMAND, CHAT_PAGE_TITLE, classifySetup, planFrontDeskSetup, planPhoneLanguage, phoneLanguageRequest, hoursFrom });
