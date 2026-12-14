"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { looksLikeBusinessAsk } = require("../../public/kyro-business-asks.js");
const { businessWritingRequest, writeBusinessDocument, documentLanguage } = require("../../nexus/documents/business-writing.js");
const { wordsFor, moneyCsv } = require("../../nexus/documents/spreadsheet-export.js");
const forms = require("../../public/kyro-intake-forms.js");
const engine = require("../../public/kyro-voice-intake.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");

// 13 December 2026, owner: "all elements of kyro must work through voice and text in all languages". This covers that day's business features. Every name below is made up.
const OTHERS = ["es", "fr", "pt", "ar", "sw", "ha", "am", "yo", "ig"];
const ASKS = { es: "Hazme una factura para Juan por 50 dólares", fr: "Fais-moi un devis pour 200 euros", pt: "Faça um recibo de 25 reais", ar: "اكتب فاتورة لأحمد", sw: "Tengeneza risiti ya Grace",
  ha: "Yi min rasit na Grace", am: "ደረሰኝ አዘጋጅልኝ", yo: "Ṣe rìsíìtì fún Grace", ig: "Meere m risiiti" };

test("a request for paperwork is noticed in every language, and ordinary talk is not", () => {
  for (const code of OTHERS) assert.equal(looksLikeBusinessAsk(ASKS[code]), true, code);
  for (const said of ["¿Qué tiempo hace hoy?", "Llama a mi madre", "Habari za asubuhi", "What is the weather?", "Make an invoice for John"]) assert.equal(looksLikeBusinessAsk(said), false, said);
});

test("another language is put into English once so the same rules decide, and English is never sent to be translated", async () => {
  const sent = [];
  const planner = Object.create(OpenEndedPlanner.prototype);
  planner.model = { respond: async input => { sent.push(input.goal); return "Write an invoice for Juan for 50 dollars."; } };
  const english = await planner.englishBusinessAsk({ text: ASKS.es });
  assert.equal(businessWritingRequest(english)?.kind, "invoice");
  assert.equal(await planner.englishBusinessAsk({ text: "Make an invoice for John" }), "");
  assert.equal(sent.length, 1);
});

test("the document is written in the person's language, or the one they name", async () => {
  assert.equal(documentLanguage("Write an invoice for Juan", "es-US"), "Spanish");
  assert.equal(documentLanguage("Write an invoice for Grace in Swahili.", "en-US"), "Kiswahili");
  assert.equal(documentLanguage("Write an invoice for Grace", "en-US"), "");
  for (const code of OTHERS) assert.ok(documentLanguage("x", code), code);
  let asked;
  await writeBusinessDocument({ request: { kind: "invoice", paperwork: true }, text: ASKS.es, model: { respond: async input => { asked = input.instructions; return "Factura\nPara: Juan\nTotal: $50\nVence: [fecha]"; } }, command: { locale: "es" } });
  assert.match(asked, /Write the whole document, the title and every heading included, in Spanish/);
});

test("a spreadsheet's headings are in the person's language", () => {
  for (const code of OTHERS) { const words = wordsFor(code); assert.equal(words.money.length, 9, code); assert.equal(words.people.length, 7, code); assert.notEqual(words.moneyTitle, "Sales and expenses", code); }
  assert.match(moneyCsv([{ data: { day: "2099-01-01", type: "expense", amount: 5 } }], [], "fr").text, /^Date,Type,Catégorie[\s\S]*Dépense/);
});

test("the front desk questions are asked in every language, however the request to start arrived", () => {
  for (const code of OTHERS) {
    for (const field of forms.frontDeskSetup.fields) assert.ok(field[code]?.question && field[code]?.label, `${code} ${field.key}`);
    const interview = engine.create(forms.frontDeskSetup, { language: code, seedUtterance: { text: "Set up my front desk" } });
    const first = JSON.stringify(interview.start());
    assert.ok(first.includes(forms.frontDeskSetup[code].intro), code);
    assert.equal(forms.isFrontDeskSetupRequest("set up my front desk"), true);
  }
  for (const said of ["Configura mi recepción", "Configure mon accueil", "Configure minha recepção", "أعد إعداد الاستقبال", "Andaa mapokezi yangu", "Shirya tebur ɗina", "መቀበያዬን አዘጋጅ", "Ṣètò ìgbàlejò mi", "Hazie nnabata m"]) assert.equal(forms.isFrontDeskSetupRequest(said), true, said);
});

test("the live voice is told to use the tools with English, and the page loads the gate", () => {
  const server = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8");
  assert.match(server, /always call a tool, with command in plain English naming the language for any document/);
  for (const file of ["index.html", "sw.js"]) assert.match(fs.readFileSync(path.join(__dirname, "../../public", file), "utf8"), /kyro-business-asks\.js/);
  assert.match(fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8"), /function kyroOtherLanguageAsk\(said\)/);
});

test("in Spanish, French, Portuguese and Arabic the interview can be paused, continued and left by voice", () => {
  for (const [code, stop, go, cancel] of [["es", "parar", "continuar", "cancelar"], ["fr", "arrête", "continuer", "annuler"], ["pt", "pare", "continuar", "cancelar"], ["ar", "توقف", "تابع", "إلغاء"]]) {
    const interview = engine.create(forms.frontDeskSetup, { language: code });
    interview.start();
    assert.equal(interview.handleUtterance(stop, { utteranceId: "a" }).action, "paused", code);
    assert.equal(forms.isResumeContinueRequest(go), true, code);
    interview.resume();
    assert.equal(interview.handleUtterance(cancel, { utteranceId: "b" }).action, "cancelled", code);
  }
});

test("end to end: a typed Spanish or Hausa request reaches the same plan as the English one", async () => {
  const model = { plan: async () => { throw new Error("must not reach the AI planning model"); }, respond: async input => {
    if (/^Translate the person's request/.test(input.instructions)) return /Añade/.test(input.goal) ? "Add French to my business phone." : "Write a receipt for Grace for 25 dollars for a haircut.";
    return "Recibo\nRecibido de: Grace\nCantidad: $25\nPor: corte de pelo\nFecha: [fecha]";
  } };
  const tool = (tool_id, domain) => ({ tool_id, domain, risk_tier: "low", confirmation_required: false });
  const tools = { list: async () => [tool("documents.create", "documents"), tool("business.manage", "business"), tool("business.query", "business")] };
  const applications = { list: () => [{ applicationId: "documents" }, { applicationId: "business" }] };
  const planner = new OpenEndedPlanner({ model, tools, applications });
  const plan = (text, locale) => planner.plan({ command: { text, tenantId: "t", actorId: "u", locale, channel: "typed" }, context: {} });
  for (const [text, locale] of [["Hazme un recibo de 25 dólares para Grace por un corte de pelo", "es"], ["Yi min rasit na Grace", "ha"]]) {
    const made = await plan(text, locale);
    assert.equal(made.steps[0]?.toolId, "documents.create", `${locale}: ${JSON.stringify(made).slice(0, 300)}`);
    assert.match(made.steps[0].input.content, /Grace/);
  }
  const phone = await plan("Añade francés a mi teléfono", "es");
  assert.equal(phone.steps[0]?.toolId, "business.manage", JSON.stringify(phone).slice(0, 300));
  assert.match(phone.steps[0].input.command, /^Add French to my business phone/);
});
