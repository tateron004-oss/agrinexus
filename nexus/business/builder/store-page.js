"use strict";

// The order page Build My Business puts online (only after the person said yes to exactly this page): a form page in their own business workspace, shown at "/p/<link>" by nexus/pages/public-pages.js.
// Orders come back into the workspace (the person is added to the customers) and the owner is told. It takes no payment.
const { createBusinessApi } = require("../api.js");
const pagesVoice = require("../pages-voice.js");

const ROOT = "/api/nexus/runtime/business/clients";
const clean = value => String(value ?? "").replace(/\s+/g, " ").trim();
const lower = value => clean(value).toLowerCase();

// (the first two labels keep the English words "name" and "phone or email", which is how an order is matched to a customer: see public-pages.js readSubmission)
const FIELD_WORDS = Object.freeze({
  en: ["Your name", "Phone or email", "What would you like to order?", "When do you need it?"],
  es: ["Su nombre / Your name", "Teléfono o correo / Phone or email", "¿Qué desea pedir?", "¿Para cuándo lo necesita?"],
  fr: ["Votre nom / Your name", "Téléphone ou e-mail / Phone or email", "Que voulez-vous commander ?", "Pour quand ?"],
  pt: ["Seu nome / Your name", "Telefone ou e-mail / Phone or email", "O que deseja encomendar?", "Para quando precisa?"],
  sw: ["Jina lako / Your name", "Simu au barua pepe / Phone or email", "Ungependa kuagiza nini?", "Unahitaji lini?"],
  ha: ["Sunanka / Your name", "Waya ko imel / Phone or email", "Me kake son yin oda?", "Yaushe kake bukata?"],
  yo: ["Orúkọ rẹ / Your name", "Fóònù tàbí ímeèlì / Phone or email", "Kí ni o fẹ́ paṣẹ?", "Ìgbà wo ni o nílò rẹ̀?"],
  ig: ["Aha gị / Your name", "Ekwentị ma ọ bụ email / Phone or email", "Gịnị ka ị chọrọ ịtụ?", "Olee mgbe ị chọrọ ya?"],
  ar: ["اسمك / Your name", "الهاتف أو البريد / Phone or email", "ماذا تريد أن تطلب؟", "متى تحتاجه؟"],
  am: ["ስምዎ / Your name", "ስልክ ወይም ኢሜይል / Phone or email", "ምን ማዘዝ ይፈልጋሉ?", "መቼ ያስፈልግዎታል?"]
});
const BUTTON_WORDS = Object.freeze({ en: "Send my order", es: "Enviar mi pedido", fr: "Envoyer ma commande", pt: "Enviar meu pedido", sw: "Tuma oda yangu", ha: "Aika odata", yo: "Fi ìbéèrè mi ránṣẹ́", ig: "Zipu ọda m", ar: "أرسل طلبي", am: "ትዕዛዜን ላክ" });

function createStorePages({ repository, access, consents, env }) {
  let api = null;
  return Object.freeze({
    async publish(context, { businessName, headline, body, lang = "en", timeZone = "" }) {
      api ||= createBusinessApi({ access, consents, agent: null }, { env, repository });
      const call = (method, pathname, payload = {}) => api.handle({ method, pathname, context, body: payload });
      const name = clean(businessName).slice(0, 60) || "My business";
      const listed = await call("GET", ROOT);
      let record = (listed?.body?.clients || []).find(item => lower(item.data?.info?.businessName) === lower(name));
      if (!record) record = (await call("POST", ROOT, { businessName: name, consent: true })).body;
      else await call("POST", "/api/nexus/runtime/business/consent/grant", { confirmed: true });
      const editable = record.data.editable;
      const pages = editable.pages || [];
      const existing = pages.find(page => lower(page.title) === lower(name));
      if (!existing && pages.length >= pagesVoice.MAX_PAGES) throw Object.assign(new Error("This business already holds the most pages it can. Delete one first."), { code: "build_pages_full" });
      const slug = existing ? existing.slug : pagesVoice.newSlug(name, new Set(pages.map(page => page.slug)));
      const labels = FIELD_WORDS[lang] || FIELD_WORDS.en;
      const page = { slug, kind: "form", title: name, headline: clean(headline).slice(0, 120) || name, body: String(body || "").trim().slice(0, 1200), button: BUTTON_WORDS[lang] || BUTTON_WORDS.en, fields: labels.join(pagesVoice.FIELD_SPLIT), status: "on", askConsent: "yes", minutes: 0, daysAhead: 0, zone: timeZone || "", createdOn: existing?.createdOn || new Date().toISOString().slice(0, 10) };
      const nextPages = existing ? pages.map(item => (item.slug === slug ? page : item)) : [...pages, page];
      await call("PUT", `${ROOT}/${record.record_id}`, { expectedVersion: record.version, editable: { ...editable, pages: nextPages } });
      return { slug, link: pagesVoice.linkOf(slug), workspaceName: record.data.info.businessName };
    }
  });
}

module.exports = Object.freeze({ createStorePages, FIELD_WORDS });
