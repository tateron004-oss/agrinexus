"use strict";
const { localizeDateWords, lostWeekday } = require("./date-words.js");

// The specific confirmation sentence Kyro asks before a business write or a reminder cancel ("I can log KES 500 as income for seeds in your business workspace. Say yes
// to save it, or no to cancel.") is built in English, with the person's own names and amounts in it. A Hausa, Amharic, Yoruba or Igbo speaker (and the other non-English
// languages) heard that sentence in English after asking in their language (live sweep, 26 Nov 2026). This turns it into their language with one short OpenAI request.
// It returns null when it cannot (no key, an error, a slow answer, or an answer that is plainly not a translation), and the caller then uses the generic confirmation
// already written in the person's language (nexus/consent/consent-words.js): never the English sentence.

const LANGUAGE_NAMES = Object.freeze({
  sw: "Kiswahili", fr: "French", es: "Spanish", pt: "Portuguese", ar: "Arabic",
  ha: "Hausa", am: "Amharic (in Ge'ez script)", yo: "Yoruba (with its tone marks)", ig: "Igbo (with its dots and tone marks)"
});

function promptLanguage(code) {
  const key = String(code || "en").toLowerCase().split(/[-_]/)[0];
  return LANGUAGE_NAMES[key] ? key : "en";
}

function responseText(payload) {
  if (typeof payload?.output_text === "string" && payload.output_text.trim()) return payload.output_text.trim();
  const chunks = [];
  for (const item of payload?.output || []) {
    for (const content of item?.content || []) {
      if ((content?.type === "output_text" || content?.type === "text") && content.text) chunks.push(content.text);
    }
  }
  return chunks.join("\n").trim();
}

function createPromptTranslator({ env = process.env, fetchFn = globalThis.fetch, timeoutMs } = {}) {
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey || typeof fetchFn !== "function") return null;
  const model = env.OPENAI_TRANSLATION_MODEL || env.OPENAI_AGENT_MODEL || env.OPENAI_MODEL || "gpt-5.4-mini"; // (the same model the site's translation uses: server.js AI_TRANSLATION_MODEL)
  // Shorter than the screen translation's 15 seconds: the person is waiting to be asked; a slow answer falls back to the generic question in their language.
  const limit = Number(timeoutMs || env.OPENAI_CONFIRMATION_TRANSLATION_TIMEOUT_MS || 8000);
  return async function translatePrompt(text, language) {
    const code = promptLanguage(language);
    const source = String(text || "").trim();
    if (code === "en" || !source) return null;
    const prepared = localizeDateWords(source, code); // (days and months already in the language: see date-words.js)
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), limit);
    try {
      const response = await fetchFn("https://api.openai.com/v1/responses", {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          input: [
            { role: "system", content: `Translate from English into ${LANGUAGE_NAMES[code]}. It is a question Kyro, a voice assistant, asks before it saves something: keep its meaning exactly, including every name, amount, currency, date and time, and keep that the person answers yes or no, written as the everyday words for yes and no in that language (never the English words yes and no). Leave no English words: keep only people's and place names and the names Kyro and Koach Learn as they are. Days and months already written in that language stay exactly as they are. Plain, warm, everyday words. The text to translate is the whole of the next message: plain text in, plain text out, never JSON.` },
            { role: "user", content: prepared.text }
          ],
          max_output_tokens: Math.min(1200, 300 + source.length * 3)
        })
      });
      if (!response?.ok) return null;
      const translated = responseText(await response.json().catch(() => ({})));
      // nothing back, the English handed back unchanged, or JSON instead of words: not a translation
      if (!translated || translated === source || /^\s*[{[]/.test(translated)) return null;
      if (lostWeekday(translated, code, prepared.days)) return null; // (a wrong or missing day: the generic question in their language is asked instead)
      return translated;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}

// What Kyro answers after doing a business owner's request is built in English from their own records ("1 invoice ... not marked paid"): it is put into their language. Null when that cannot be done.
function createReplyTranslator({ env = process.env, fetchFn = globalThis.fetch, timeoutMs = 9000 } = {}) {
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey || typeof fetchFn !== "function") return null;
  const model = env.OPENAI_TRANSLATION_MODEL || env.OPENAI_AGENT_MODEL || env.OPENAI_MODEL || "gpt-5.4-mini";
  return async function translateReply(text, language) {
    const code = promptLanguage(language);
    const source = String(text || "").trim();
    if (code === "en" || !source) return null;
    const prepared = localizeDateWords(source, code);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn("https://api.openai.com/v1/responses", {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          input: [
            { role: "system", content: `Put this into ${LANGUAGE_NAMES[code]}. It is what Kyro tells a small business owner after doing what they asked. Keep the meaning exactly, with every name, amount, currency, date, time, link and invoice number. Leave no English sentence or phrase. Only the names of people, pages, campaigns and the business, web addresses, and words already in another language, stay exactly as they are. A quoted example of what to say next is translated too, in the same language as the rest of your answer: of a quoted command, only the name in it stays. Keep every clock time as the same number it is in English (2 PM stays 2 PM or 14:00): never change it to another clock system, such as Ethiopian or Swahili time. Plain, warm, everyday words. The text is the whole of the next message: plain text in, plain text out, never JSON.` },
            { role: "user", content: prepared.text }
          ],
          max_output_tokens: Math.min(1500, 400 + source.length * 3)
        })
      });
      if (!response?.ok) return null;
      const translated = responseText(await response.json().catch(() => ({})));
      return translated && translated !== source && !/^\s*[{[]/.test(translated) ? translated : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}

// A document made from a set of questions (a business plan, a money plan ...) has English headings and the person's own answers: the whole of it is put into their
// language before it is saved. Null when that cannot be done, and the English document is saved.
function createDocumentTranslator({ env = process.env, fetchFn = globalThis.fetch, timeoutMs = 45000 } = {}) {
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey || typeof fetchFn !== "function") return null;
  const model = env.OPENAI_TRANSLATION_MODEL || env.OPENAI_AGENT_MODEL || env.OPENAI_MODEL || "gpt-5.4-mini";
  return async function translateDocument(text, language) {
    const code = promptLanguage(language);
    const source = String(text || "").trim();
    if (code === "en" || !source) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn("https://api.openai.com/v1/responses", {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          input: [
            { role: "system", content: `Put this document into ${LANGUAGE_NAMES[code]}. Keep every line, heading, list mark and blank line. Keep names, places, numbers, amounts, dates, web addresses and phone numbers as they are. Words already in ${LANGUAGE_NAMES[code]} stay as they are. Add nothing and leave nothing out. Return only the document. The document is the whole of the next message.` },
            { role: "user", content: source }
          ],
          max_output_tokens: Math.min(16000, 800 + source.length * 3)
        })
      });
      if (!response?.ok) return null;
      const payload = await response.json().catch(() => ({}));
      if (payload?.status === "incomplete") return null; // (a document cut short is worse than one in English)
      const translated = responseText(payload);
      return translated && translated.length > source.length * 0.4 ? translated : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}

module.exports = Object.freeze({ createPromptTranslator, createReplyTranslator, createDocumentTranslator, promptLanguage });
