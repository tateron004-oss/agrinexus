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

const STEPS = Object.freeze(["start", "ask", "name", "message"]);
const SAVE_ATTEMPTS = 4;
const PHONE_PAGE = Object.freeze({ slug: "phone-front-desk", kind: "chat", title: "Phone front desk", askConsent: "no" });
const MESSAGE_WORDS = /\b(?:leave (?:\w+ )?(?:a |an )?(?:\w+ )?message|take a message|call me back|(?:speak|talk) (?:to|with)|(?:a|an) (?:real |live )?(?:person|human|operator)|representative)\b/i;
const DONE_WORDS = /^(?:no|nope|no,? thanks?(?: you)?|no,? that'?s (?:all|it)|that'?s (?:all|it)|nothing(?: else)?|goodbye|bye(?: bye)?|i'?m good|all good)[.!]?$/i;
const NAME_LEAD = /^(?:(?:hi|hello|hey|yes|yeah|sure|ok|okay)[,.]?\s+)?(?:my name is|my name's|the name is|this is|it is|it's|i am|i'm|call me)\s+/i;

// SPANISH ON THE PHONE (13 Dec 2026): when the owner has said "add Spanish to my business phone" (editable.phoneSpanish), the greeting offers Spanish (press 2, or say "español") and the whole
// call is then spoken and heard in Spanish. The owner's written answers may be in English, so a Spanish question goes to the AI, which answers in the caller's language from those facts only.
const WANTS_SPANISH = /^(?:(?:en )?espa[nñ]ol|spanish)[.!]?$|\b(?:(?:habla|hablan|hablas|en) espa[nñ]ol|in spanish)\b/i;
const NAME_LEAD_ES = /^(?:(?:hola|s[ií]|claro|bueno)[,.]?\s+)?(?:me llamo|mi nombre es|soy|habla)\s+/i;
const PHRASES = Object.freeze({
  en: Object.freeze({
    hello: name => `Hello, you've reached ${name}. I'm Kyro, an automatic helper, not a person. I can answer questions about ${name}, or take a message. How can I help?`,
    again: "Sorry, I didn't catch that. What would you like to know?",
    thanks: name => `Thank you for calling ${name}. Goodbye.`,
    askName: "Of course. What is your name?",
    more: text => `${text} Is there anything else? You can also say "leave a message".`,
    noAnswer: name => `I'm sorry, I don't have an answer to that. I can take a message so ${name} can call you back. What is your name?`,
    nameAgain: "Sorry, what is your name?",
    say: caller => `Thank you, ${caller}. Please say your message now, and I'll pass it on.`,
    messageAgain: "Sorry, I didn't catch that. Please say your message.",
    failed: name => `I'm sorry, I couldn't save your message just now. Please call ${name} again later. Goodbye.`,
    passed: (name, number) => `Thank you. Your message has been passed on to ${name}. ${number ? "They will call you back at this number." : "They will be in touch."} Goodbye.`,
    silence: "I did not hear anything. Goodbye."
  }),
  es: Object.freeze({
    hello: name => `Hola, se ha comunicado con ${name}. Soy Kyro, un asistente automático, no una persona. Puedo responder preguntas sobre ${name} o tomar un mensaje. ¿En qué puedo ayudarle?`,
    again: "Perdón, no le entendí. ¿Qué quiere saber?",
    thanks: name => `Gracias por llamar a ${name}. Adiós.`,
    askName: "Claro. ¿Cómo se llama?",
    more: text => `${text} ¿Algo más? También puede decir "dejar un mensaje".`,
    noAnswer: name => `Lo siento, no tengo esa respuesta. Puedo tomar un mensaje para que ${name} le devuelva la llamada. ¿Cómo se llama?`,
    nameAgain: "Perdón, ¿cómo se llama?",
    say: caller => `Gracias, ${caller}. Diga su mensaje ahora y lo pasaré.`,
    messageAgain: "Perdón, no le entendí. Diga su mensaje, por favor.",
    failed: name => `Lo siento, no pude guardar su mensaje. Vuelva a llamar a ${name} más tarde. Adiós.`,
    passed: (name, number) => `Gracias. Su mensaje ha sido entregado a ${name}. ${number ? "Le llamarán a este número." : "Se pondrán en contacto."} Adiós.`,
    silence: "No escuché nada. Adiós."
  })
});
const SPANISH_OFFER = "Para español, oprima dos.";
const MESSAGE_WORDS_ES = /(?:dejar (?:un )?(?:mensaje|recado)|tomar (?:un )?mensaje|que me llamen|ll[aá]menme|hablar con (?:una )?(?:persona|alguien))/i;
const DONE_WORDS_ES = /^(?:no|no,? gracias|nada|nada m[aá]s|eso es todo|es todo|adi[oó]s|hasta luego)[.!]?$/i;

const tidy = (value, max) => String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
function callerName(said) {
  const name = tidy(said, 200).replace(NAME_LEAD, "").replace(NAME_LEAD_ES, "").replace(/[.!?,]+$/, "").trim();
  return name.split(" ").slice(0, 4).join(" ").slice(0, 60);
}

function createPhoneFrontDesk({ runtime, env = process.env, now = () => new Date(), notify = null, logger = null, model = undefined }) {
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
    if (!frontDeskPlans.access(record.data.subscription, env).phone) return null;
    const editable = normalizeEditable(record.data.info || {}, record.data.editable || {});
    const name = tidy(record.data.info?.businessName, 120) || "this business";
    return { active, repository, record, editable, name };
  }

  async function answer(found, question, lang = "en") {
    // (the owner's own words are read out exactly as written only to an English caller; a Spanish caller is answered in Spanish from the same facts)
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
    const offered = found.editable.phoneSpanish === "on";
    const chose = offered && memo.lang !== "es" && step === "ask" && (String(digits) === "2" || WANTS_SPANISH.test(said));
    const lang = offered && (chose || memo.lang === "es") ? "es" : "en";
    const words = PHRASES[lang];
    const kept = { name: tidy(memo.name, 60), question: tidy(memo.question, 400), ...(lang === "es" ? { lang } : {}) };
    // every reply says which language it is in (the server sets the voice and the speech recognition from it)
    const reply = (say, next, keep, more = {}) => ({ say, next, memo: keep, ...(lang === "es" ? { language: "es-US" } : {}), silence: words.silence, ...more });
    if (!STEPS.includes(step) || step === "start") {
      return reply(words.hello(name), "ask", {}, offered ? { offer: { say: SPANISH_OFFER, language: "es-US" } } : {});
    }
    if (chose) return reply(words.hello(name), "ask", kept);
    if (step === "ask") {
      if (!said) return reply(words.again, "ask", kept);
      if (DONE_WORDS.test(said) || (lang === "es" && DONE_WORDS_ES.test(said))) return reply(words.thanks(name), "end", kept, { hangup: true });
      if (MESSAGE_WORDS.test(said) || (lang === "es" && MESSAGE_WORDS_ES.test(said))) return reply(words.askName, "name", kept);
      const text = await answer(found, said, lang);
      if (text) return reply(words.more(text), "ask", kept);
      return reply(words.noAnswer(name), "name", { ...kept, question: said });
    }
    if (step === "name") {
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

module.exports = Object.freeze({ createPhoneFrontDesk, callerName, MESSAGE_WORDS, DONE_WORDS, STEPS });
