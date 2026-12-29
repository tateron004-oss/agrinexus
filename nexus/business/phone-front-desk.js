"use strict";

// KYRO FOR BUSINESS, THE PHONE FRONT DESK (owner, 6 Dec 2026: "yes to the prices, start the phone front desk"). A customer calls a business's own number (a number linked to its business space);
// the caller is not one of the business's own people, so instead of being turned away they reach the front desk. It works like the web chat's front desk (nexus/pages/receptionist.js):
//   * it says at once that it is an automatic helper, not a person;
//   * a question is answered from the owner's written chat answers word for word first, then by the AI from ONLY the business's written facts; nothing is made up;
//   * when it has no answer, or the caller asks for a person or to leave a message, it takes their name and message, saves them to the owner's customers (with the number they called from),
//     and tells the owner;
//   * the server (server.js, /api/voice/phone/front-desk) keeps the step and what was said between turns, caps the turns, and turns this into TwiML. This file holds no phone code at all.
//   turn({ tenantId, step, speech, callerNumber, memo }) -> { say, next, memo, hangup } | null (null: this number has no business set up, so the old decline is used)

const crypto = require("node:crypto");
const chatAnswer = require("../pages/chat-answer.js");
const receptionist = require("../pages/receptionist.js");
const { readSubmission, applySubmission } = require("../pages/public-pages.js");
const { normalizeEditable } = require("./service.js");
const frontDeskPlans = require("./front-desk-plans.js");
const { tenantIdFor } = require("../../server/businessSpaces.js");
// OTHER LANGUAGES ON THE PHONE (phone-lines.js): when the owner has added one ("add French to my business phone"), the greeting offers it by number and the whole call is then spoken and heard
// in it. The owner's written answers may be in English, so a question in another language goes to the AI, which answers in the caller's language from those facts only.
const { PHONE_LANGUAGES, PHONE_MESSAGE_WORDS, PHONE_DONE_WORDS, PHONE_NAME_LEADS, phoneLanguagesOf } = require("./phone-lines.js");

const STEPS = Object.freeze(["start", "ask", "name", "message"]);
const SAVE_ATTEMPTS = 4;
const PHONE_PAGE = Object.freeze({ slug: "phone-front-desk", kind: "chat", title: "Phone front desk", askConsent: "no" });
const MESSAGE_WORDS = /\b(?:leave (?:\w+ )?(?:a |an )?(?:\w+ )?message|take a message|call me back|(?:speak|talk) (?:to|with)|(?:a|an) (?:real |live )?(?:person|human|operator)|representative)\b/i;
const DONE_WORDS = /^(?:no|nope|no,? thanks?(?: you)?|no,? that'?s (?:all|it)|that'?s (?:all|it)|nothing(?: else)?|goodbye|bye(?: bye)?|i'?m good|all good)[.!]?$/i;
const NAME_LEAD = /^(?:(?:hi|hello|hey|yes|yeah|sure|ok|okay)[,.]?\s+)?(?:my name is|my name's|the name is|this is|it is|it's|i am|i'm|call me)\s+/i;

// THE DEMO LINE (owner, 27 December 2026: "get the demo shop ready so I can test the phone"). The platform's own demonstration shop answers its phone without a plan, so it can be tried and
// shown without a card, and it is given these sample details the first time it is called (never over anything it has already been taught). Every other business still needs a phone plan.
// KYRO_DEMO_PHONE_SPACE names another business, or "0" for none.
function demoPhoneSpace(env = process.env) {
  const space = String(env.KYRO_DEMO_PHONE_SPACE ?? "kyro-demo").trim();
  return space === "0" ? "" : space;
}
const DEMO_ANSWERS = Object.freeze({
  what: "This is a sample shop that shows how Kyro answers a business phone. The sample services are haircuts and braiding",
  area: "This is a sample shop, so there is no address to visit",
  price: "A haircut is 25 dollars and braiding starts at 80 dollars",
  hours: "Monday to Friday 9 to 6, Saturday 10 to 2",
  book: "To book, leave your name and number and we will call you back to set a time",
  pay: "We take cash and cards"
});

const tidy = (value, max) => String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
function callerName(said) {
  const name = PHONE_NAME_LEADS.reduce((text, lead) => text.replace(lead, ""), tidy(said, 200).replace(NAME_LEAD, "")).replace(/[.!?,።؟]+$/, "").trim();
  return name.split(" ").slice(0, 4).join(" ").slice(0, 60);
}

function createPhoneFrontDesk({ runtime, env = process.env, now = () => new Date(), notify = null, emailOwner = null, logger = null, model = undefined }) {
  // the business behind this tenant: its newest active business workspace (one per business space in practice)
  async function business(tenantId) {
    if (!tenantId) return null;
    const active = await runtime();
    const repository = active?.businessRecords;
    if (!repository?.list) return null;
    const rows = await repository.list({ tenantId, workspaceId: "operations", recordType: "business-client", limit: 5 });
    const record = (rows || []).find(row => row && row.state !== "deleted" && !row.deleted_at && row.data);
    if (!record) return null;
    // once paid plans are on, only a business on a plan with phone minutes has the phone front desk (front-desk-plans.js); the others keep the old decline
    const demo = Boolean(demoPhoneSpace(env)) && tenantId === tenantIdFor(demoPhoneSpace(env));
    if (!demo && !frontDeskPlans.access(record.data.subscription, env).phone) return null;
    const editable = normalizeEditable(record.data.info || {}, record.data.editable || {});
    const name = tidy(record.data.info?.businessName, 120) || "this business";
    return { active, repository, record, editable, name };
  }

  async function answer(found, question, lang = "en") {
    // (the owner's own words are read out exactly as written only to an English caller; anyone else is answered in their own language from the same facts)
    const written = lang === "en" ? chatAnswer.answerFor(found.editable, question, found.name) : { kind: "none" };
    if (written.kind !== "none" && written.text) return written.text;
    if (env.KYRO_FRONT_DESK_AI === "0") return "";
    const frontDesk = model === undefined ? found.active?.planner?.model || null : model;
    const ai = await receptionist.receptionistAnswer({ model: frontDesk, editable: found.editable, businessName: found.name, question, tenantId: found.record.tenant_id });
    return ai ? ai.text : "";
  }

  // the caller's message, kept like the web chat's "leave a message": a page answer, a customer, a contact note, and a note to the owner
  async function save(found, { name, message, callerNumber }) {
    const at = now();
    const contact = tidy(callerNumber, 40) || "Number withheld";
    const sub = readSubmission(PHONE_PAGE, { n: name || "Phone caller", c: contact, m: message }, at);
    if (sub.error) return false;
    let current = found;
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
      const made = applySubmission(current.editable, PHONE_PAGE, sub, {}, at);
      if (made.error) return false;
      const editable = made.editable;
      const responses = editable.pageResponses || [];
      if (responses.length) responses[responses.length - 1] = { ...responses[responses.length - 1], kind: "phone" };
      const notes = editable.contactNotes || [];
      if (notes.length) notes[notes.length - 1] = { ...notes[notes.length - 1], kind: "phone", text: `Left a phone message: ${message.slice(0, 200)}` };
      try {
        await current.repository.update({ tenantId: current.record.tenant_id, recordId: current.record.record_id, actorId: current.record.owner_id, expectedVersion: current.record.version, data: { ...current.record.data, editable }, provenance: { source: "phone-front-desk" } });
        break;
      } catch (error) {
        if (attempt === SAVE_ATTEMPTS - 1) { logger?.error?.("phone_front_desk.save_failed", { error: { code: error.code, message: error.message } }); return false; }
        current = await business(found.record.tenant_id);
        if (!current) return false;
      }
    }
    // (not waited for: the caller is on the line, and the message is already saved)
    if (typeof emailOwner === "function") Promise.resolve(emailOwner({ tenantId: current.record.tenant_id, userId: current.record.owner_id, kind: "phone", business: current.name, name, contact, message })).catch(() => {});
    if (typeof notify === "function") {
      try { await notify({ tenantId: current.record.tenant_id, userId: current.record.owner_id, key: `phone-front-desk:${at.getTime()}:${crypto.randomBytes(3).toString("hex")}`, title: `New phone message: ${name || "a caller"}`, body: `${name || "Someone"} called and left a message. It is in your customers.` }); } catch (error) { logger?.error?.("phone_front_desk.notify_failed", { error: { code: error.code, message: error.message } }); }
    }
    return true;
  }

  // the phone time since the last turn, added to the business's minutes this month (a call that ends without a goodbye loses only its last few seconds). Never stops the call.
  async function countSeconds(found, seconds) {
    if (!(Number(seconds) > 0)) return found;
    let current = found;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const subscription = frontDeskPlans.addSeconds(current.record.data.subscription, seconds, now());
        const updated = await current.repository.update({ tenantId: current.record.tenant_id, recordId: current.record.record_id, actorId: current.record.owner_id, expectedVersion: current.record.version, data: { ...current.record.data, subscription }, provenance: { source: "phone-front-desk-minutes" } });
        const record = updated && updated.data ? { ...current.record, ...updated } : { ...current.record, version: current.record.version + 1, data: { ...current.record.data, subscription } };
        return { ...current, record };
      } catch (error) {
        if (attempt === 1) { logger?.error?.("phone_front_desk.minutes_failed", { error: { code: error.code, message: error.message } }); return current; }
        current = (await business(found.record.tenant_id)) || current;
      }
    }
    return current;
  }

  async function turn({ tenantId, step = "start", speech = "", digits = "", callerNumber = "", memo = {}, seconds = 0 } = {}) {
    let found = await business(tenantId);
    if (!found) return null;
    found = await countSeconds(found, seconds);
    const name = found.name;
    const said = tidy(speech, 400);
    const offered = phoneLanguagesOf(found.editable.phoneLanguages);
    let lang = offered.includes(memo.lang) ? memo.lang : "en";
    // the number the caller pressed for a language, offered only until one is chosen
    const picked = lang === "en" && step === "ask" ? offered[Number(String(digits)) - 2] : undefined;
    if (picked) lang = picked;
    const words = PHONE_LANGUAGES[lang];
    const kept = { name: tidy(memo.name, 60), question: tidy(memo.question, 400), ...(lang === "en" ? {} : { lang }) };
    // every reply in another language says so (the server sets the voice from it, and how the caller is heard)
    const reply = (say, next, keep, more = {}) => ({ say, next, memo: keep, ...(lang === "en" ? {} : { language: words.locale, hears: words.hears, lang }), silence: words.silence, ...more });
    if (!STEPS.includes(step) || step === "start") {
      const offers = offered.map((code, index) => ({ say: PHONE_LANGUAGES[code].offer(index + 2), language: PHONE_LANGUAGES[code].locale }));
      return reply(words.hello(name), "ask", {}, offers.length ? { offers } : {});
    }
    if (picked) return reply(words.hello(name), "ask", kept);
    if (step === "ask") {
      if (!said) return reply(words.again, "ask", kept);
      if (DONE_WORDS.test(said) || PHONE_DONE_WORDS[lang]?.test(said)) return reply(words.thanks(name), "end", kept, { hangup: true });
      if (MESSAGE_WORDS.test(said) || PHONE_MESSAGE_WORDS[lang]?.test(said)) return reply(words.askName, "name", kept);
      const text = await answer(found, said, lang);
      if (text) return reply(words.more(text), "ask", kept);
      return reply(words.noAnswer(name), "name", { ...kept, question: said });
    }
    if (step === "name") {
      // asking for a message again is not a name ("Thank you, I want to leave" was heard in a practice call)
      if (MESSAGE_WORDS.test(said) || PHONE_MESSAGE_WORDS[lang]?.test(said)) return reply(words.askName, "name", kept);
      const caller = callerName(said);
      if (!caller) return reply(words.nameAgain, "name", kept);
      return reply(words.say(caller), "message", { ...kept, name: caller });
    }
    const message = said || kept.question;
    if (!message) return reply(words.messageAgain, "message", kept);
    const saved = await save(found, { name: kept.name, message, callerNumber });
    if (!saved) return reply(words.failed(name), "end", {}, { hangup: true });
    return reply(words.passed(name, tidy(callerNumber, 40)), "end", {}, { hangup: true });
  }

  return Object.freeze({ turn, business });
}

module.exports = Object.freeze({ createPhoneFrontDesk, demoPhoneSpace, DEMO_ANSWERS, callerName, MESSAGE_WORDS, DONE_WORDS, STEPS });
