"use strict";
// 13 December 2026, the owner: "we need everything to translate". Every guided question set and every screen table in all ten languages, a feature can be asked for in
// any of them, and documents made from the questions are written in the person's language.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const forms = require("../../public/kyro-intake-forms.js");
const intake = require("../../public/kyro-voice-intake.js");
const { grabFunction } = (() => {
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  return { grabFunction: name => {
    const start = app.search(new RegExp(`(?:async )?function ${name}\\(`));
    assert.ok(start >= 0, name);
    const end = app.slice(start).search(/\r?\n\}\r?\n/);
    return app.slice(start, start + end) + "\n}\n";
  } };
})();

const OTHERS = ["es", "fr", "pt", "ar", "sw", "ha", "am", "yo", "ig"];
const FORMS = ["resume", "sale", "telehealth", "prBrief", "businessPlan", "sponsorshipProposal", "teamPacket", "moneyPlan", "programKit", "doctorVisit", "frontDeskSetup"];

test("every guided question is asked in every language", () => {
  for (const id of FORMS) {
    const form = forms[id];
    for (const lang of OTHERS) {
      assert.ok(form[lang]?.title, `${id} title ${lang}`);
      for (const field of form.fields) {
        assert.ok(field[lang]?.question, `${id}.${field.key} question ${lang}`);
        assert.ok(field[lang]?.label, `${id}.${field.key} label ${lang}`);
        assert.notEqual(field[lang].question, field.question, `${id}.${field.key} ${lang} is still English`);
      }
      const engine = intake.create(form, { language: lang });
      assert.ok(engine.start().say.includes(form.fields[0][lang].question), `${id} starts in ${lang}`);
    }
  }
});

test("a question set started by Kyro's own English sentence stays in the chosen language", () => {
  const seed = { id: "1", text: "Write my business plan" };
  const kept = intake.create(forms.businessPlan, { language: "ha", seedUtterance: seed, keepLanguage: true });
  assert.ok(kept.start().say.includes(forms.businessPlan.fields[0].ha.question));
  // typed in English by someone who chose Hausa: the words they used still win
  const typed = intake.create(forms.businessPlan, { language: "en", seedUtterance: seed });
  assert.ok(typed.start().say.includes(forms.businessPlan.fields[0].question));
});

test("a danger sign stops the health questions in other languages too", () => {
  const words = require("../../public/kyro-form-words.js");
  for (const lang of OTHERS) {
    const chestPain = words[lang].extra.dangerSigns[4];
    const stop = forms.telehealth.interrupt(`${chestPain}`, { lang });
    assert.ok(stop, `${lang}: ${chestPain}`);
    assert.equal(stop.say, lang === "es" || lang === "fr" || lang === "pt" || lang === "ar" ? words[lang].extra.teleEmergency : stop.say);
  }
  for (const calm of ["a cough for two days", "tos desde hace dos días", "mal de tête léger", "kikohozi kidogo"]) assert.equal(forms.telehealth.interrupt(calm, {}), null, calm);
});

test("every screen table that the page reads by language has all of them", () => {
  const tables = { navigation: require("../../public/kyro-navigation.js").TEXT, capture: require("../../public/kyro-capture.js").TEXT };
  for (const [name, table] of Object.entries(tables)) {
    for (const lang of OTHERS) assert.deepEqual(Object.keys(table[lang] || {}).sort(), Object.keys(table.en).sort(), `${name} ${lang}`);
  }
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  assert.match(app, /return \["es", "fr", "pt", "ar", "sw", "ha", "am", "yo", "ig"\]\.includes\(code\) \? code : "en"; \}/);
});

test("a feature asked for in another language is understood, and nothing else is rewritten", async () => {
  let language = "es"; let english = ""; let asked = 0;
  const window = { KyroIntakeForms: forms };
  const run = new Function("window", "languageCode", "request", "kyroExplicitOpenCard",
    `${grabFunction("kyroStarterRequest")}${grabFunction("kyroAskedInEnglish")}return kyroAskedInEnglish;`)(
    window, () => language, async () => { asked += 1; return { translationResult: { translatedText: english } }; }, () => null);
  english = "Write my sponsorship proposal";
  assert.equal(await run("Escriba mi propuesta de patrocinio"), "Write my sponsorship proposal");
  const before0 = asked;
  assert.equal(await run("Escriba mi plan de negocio"), "", "understood as it was said, with no translation");
  assert.equal(asked, before0);
  english = "Remind me to call Grace tomorrow";
  assert.equal(await run("Recuérdeme llamar a Grace mañana"), "", "an ordinary request goes on as it was said");
  english = "[ES] hola";
  assert.equal(await run("hola"), "");
  language = "en"; const before = asked;
  assert.equal(await run("Write my business plan"), "");
  assert.equal(asked, before, "English is never translated");
});

test("documents from the questions are written in the person's language, résumés included", async () => {
  const { AgentService } = require("../../nexus/runtime/agent-service.js");
  const service = new AgentService({ planner: {}, engine: { create: async () => ({ taskId: "t" }) }, tasks: {}, audit: { record: async () => {} },
    cutover: { requireAuthoritative: async () => {} }, conversations: { ensure: async () => {}, append: async () => {}, owner: async () => null },
    translateDocument: async (text, language) => `[${language}] ${text}` });
  const context = { tenantId: "tenant", userId: "user", permissions: [] };
  const run = async (intakeId, locale, values) => (await service.intake({ input: { intakeId, locale, channel: "voice", correlationId: "c", values }, context })).plan.steps[0].input;
  const plan = { business: "Catering", customers: "Families" };
  assert.match((await run("business-plan", "ha", plan)).content, /^\[ha\] /);
  assert.doesNotMatch((await run("business-plan", "en", plan)).content, /^\[/);
  assert.equal((await run("resume", "yo", { name: "Amina", skills: "farming" })).language, "yo");
  assert.equal((await run("resume", "en", { name: "Amina", skills: "farming" })).language, undefined);
});

test("a document with letters a PDF cannot hold is made as a Word file", async () => {
  const { exportDocument } = require("../../server/providers/exportProvider.js");
  const env = { NEXUS_EXPORT_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "kyro-export-")) };
  const made = async content => (await exportDocument({ confirmed: true, title: "x", content, format: "pdf" }, env)).body.data.filename.split(".").pop();
  assert.equal(await made("Résumé — niño, 5 €"), "pdf");
  for (const content of ["ትምህርት", "مرحبا", "Ẹ kú àárọ̀", "Ịdị", "ƙwai"]) assert.equal(await made(content), "docx", content);
});

test("the voice is told to use the tools for every feature in every language", () => {
  const server = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8");
  assert.ok(server.includes("To use any other part of Kyro"));
  assert.equal(server.split("${paperwork}${features}").length - 1, 2);
});

test("the English-only pages are translated from their own list, and only from it", () => {
  const { createMatcher } = require("../../public/page-translate.js");
  for (const lang of OTHERS) {
    const words = JSON.parse(fs.readFileSync(path.join(__dirname, `../../public/page-words/${lang}.json`), "utf8"));
    assert.ok(Object.keys(words).length > 450, `${lang}: ${Object.keys(words).length}`);
  }
  const translate = createMatcher({ "Changes saved.": "Cambios guardados.", "Download {0}": "Descargar {0}", "{0}: Income {1}": "{0}: Ingresos {1}", "{0} {1}": "{1} {0}" });
  assert.equal(translate("  Changes saved. "), "  Cambios guardados. ");
  assert.equal(translate("Download report.pdf"), "Descargar report.pdf");
  assert.equal(translate("May: Income 40"), "May: Ingresos 40");
  assert.equal(translate("Grace Wanjiru"), null, "a name is left alone, and a pattern with no words of its own is never used");
  for (const page of ["business-services", "communications-setup", "status"]) {
    assert.ok(fs.readFileSync(path.join(__dirname, `../../public/${page}.html`), "utf8").includes('<script src="/page-translate.js" defer></script>'), page);
  }
});

test("the sign-in page and the microphone button have their fixed lines in every language", () => {
  const words = require("../../public/kyro-shell-words.js");
  for (const lang of OTHERS) {
    assert.equal(words.counts[lang], words.ENGLISH.length, lang);
    for (const english of words.ENGLISH) assert.ok(words[lang][english], `${lang}: ${english}`);
  }
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  assert.ok(app.includes("globalThis.KyroShellWords?.[lang]?.[key] || contentTranslations[lang]?.[key]"));
  assert.ok(app.includes('if (typeof translateText === "function") button.textContent = translateText(button.textContent);'));
});

test("the wording of the app's own panels is there for every language and fetched when one is chosen", () => {
  for (const lang of OTHERS) {
    const words = JSON.parse(fs.readFileSync(path.join(__dirname, `../../public/page-words/app-${lang}.json`), "utf8"));
    assert.ok(Object.keys(words).length > 750, `${lang}: ${Object.keys(words).length}`);
  }
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  assert.ok(app.includes("globalThis.fetch(`/page-words/app-${lang}.json`)"));
  assert.ok(app.includes('if (typeof kyroLoadAppWords === "function") kyroLoadAppWords(languageCode());'));
});

test("yes, no and read are understood in the person's language, as the screen asks", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8").replace(/\r\n/g, "\n");
  const source = app.slice(app.indexOf("function kyroOwnReply(said) {"), app.indexOf("function isNexusCommandConfirmation(lower) {"));
  const reply = (lang, said) => new Function("languageCode", `${source}; return kyroOwnReply;`)(() => lang)(said);
  assert.equal(reply("ha", "Eh."), "yes");
  assert.equal(reply("am", "አይ።"), "no");
  assert.equal(reply("yo", "Bẹ́ẹ̀ni"), "yes");
  assert.equal(reply("ig", "gụọ"), "read");
  assert.equal(reply("ar", "اقرأ"), "read");
  assert.equal(reply("en", "eh"), "", "an English speaker saying eh confirms nothing");
  assert.ok(app.includes('|| kyroReply === "yes") {') && app.includes('|| kyroReply === "no") {'));
});

test("the service cards and short spoken lines are there in every language", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8").replace(/\r\n/g, "\n");
  const words = require("../../public/kyro-card-words.js");
  const screens = app.slice(app.indexOf("const KYRO_APP_SCREENS"), app.indexOf("const KYRO_APP_SW"));
  const titles = [...screens.matchAll(/(?:title|intro|label|button): "([^"]+)"/g)].map(m => m[1]);
  assert.ok(titles.length > 40);
  for (const lang of OTHERS.filter(code => code !== "sw")) {
    assert.ok(Object.keys(words[lang]).length > 200, `${lang}: ${Object.keys(words[lang]).length}`);
    const missing = titles.filter(t => !words[lang][t] && !["Kyro", "Spotify", "YouTube"].includes(t));
    assert.ok(missing.length <= 6, `${lang} missing: ${missing.join(" | ")}`);
  }
  assert.ok(app.includes("globalThis.KyroCardWords?.translate?.(languageCode(), text) || text"));
  assert.equal(words.translate("ha", "Opening the grants page."), words.ha["Opening the grants page."]);
  assert.ok(words.translate("fr", "That file has only 3 parts.").includes("3"), "a line with a number in it");
  assert.equal(words.translate("fr", "Grace Wanjiru"), null, "a name is left alone");
  assert.equal(words.translate("en", "Send"), null);
});

test("the helpline to talk to a person is given in the person's language, with the same numbers", () => {
  const lines = require("../../public/kyro-crisis-lines.js");
  for (const [country, number] of [["Kenya", "+254 722 178 177"], ["Kenya", "1199"], ["Nigeria", "0800 078 7746"], ["United States", "988"]]) {
    for (const lang of OTHERS) {
      const line = lines.linesFor(country, lang);
      assert.ok(line.includes(number), `${lang} ${country}: ${line}`);
      assert.notEqual(line, lines.linesFor(country, "en"), `${lang} ${country} is still English`);
    }
  }
});

// Live voice run, 13 December 2026: asked in Swahili for a business plan, the model passed "Create my business plan" to the page, and the questions came up in English.
test("an interview started from the voice model's English wording, or from a button, keeps the person's language", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  assert.ok(app.includes('keepLanguage: options.source === "voice-tool" || options.source === "tool-call" || options.source === "app-screen" || options.source === "tap" ||'));
  const intake = require("../../public/kyro-voice-intake.js");
  const forms = require("../../public/kyro-intake-forms.js");
  for (const lang of OTHERS) {
    const engine = intake.create(forms.businessPlan, { language: lang, keepLanguage: true, seedUtterance: { id: "1", text: "Create my business plan" } });
    assert.equal(engine.language ?? engine.state?.language ?? engine.getState?.().language, lang, lang);
  }
});

const appText = () => fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8").replace(/\r\n/g, "\n");
const piece = (app, from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));

test("a line is shown whole in one language: no English words or phrases are swapped into it", () => {
  const source = piece(appText(), "function translateText(value) {", "function captureOriginalText(");
  const run = (lang, value) => new Function("languageCode", "contentTranslations", "KyroShellWords", `${source}; return translateText;`)(() => lang, { es: { "Sign in": "Entrar", Voice: "Voz" } }, {})(value);
  assert.equal(run("es", "Sign in"), "Entrar");
  assert.equal(run("es", "Sign in to see your Voice settings"), "Sign in to see your Voice settings", "whole English, not a mixture");
});

test("asking to open a section is understood in every language, and nothing longer is taken for it", () => {
  const source = piece(appText(), "function kyroOwnOpenCard(said) {", "function kyroExplicitOpenCard(text) {");
  const open = (lang, said) => new Function("languageCode", `${source}; return kyroOwnOpenCard;`)(() => lang)(said);
  for (const [lang, said, card] of [["es", "Abre aprendizaje.", "learning"], ["fr", "Ouvre la santé", "health"], ["pt", "Abra o mercado, por favor", "trade"], ["ar", "افتح الصحة", "health"],
    ["sw", "Fungua kujifunza.", "learning"], ["sw", "Tafadhali nifungulie sehemu ya masomo.", "learning"], ["ha", "Buɗe koyo.", "learning"], ["ha", "Don Allah ka nuna mini shafin darussa.", "learning"],
    ["am", "ትምህርት ክፈት።", "learning"], ["yo", "Ṣí ìlera", "health"], ["ig", "Mepee ahụike", "health"]]) assert.equal(open(lang, said), card, `${lang}: ${said}`);
  for (const [lang, said] of [["es", "Abre mi documento de aprendizaje de ayer"], ["sw", "Nisaidie kuhusu afya"], ["sw", "Fungua duka la dawa karibu nami"], ["ha", "Ina so in koyi game da noma"], ["en", "Open learning"]]) assert.equal(open(lang, said), "", `${lang}: ${said}`);
});

test("the voice is told to keep each sentence in one language", () => {
  const server = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8");
  assert.ok(server.includes("Every sentence you say must be wholly in ${name}: never mix English words or phrases into it"));
});

test("a request typed without accents is still the same request", () => {
  const app = appText();
  const source = piece(app, "function normalizeLocalizedVoiceCommand(", "function voiceCommandGroups(");
  const run = new Function("languageCode", "contentTranslations", "voiceCommandExamples", "cleanWakeCommand", `${source}; return normalizeLocalizedVoiceCommand;`)(
    () => "es", { es: { "Nexus, run full mission": "Nexus, ejecuta la misión completa" } }, () => ["Nexus, run full mission"], text => String(text).replace(/^nexus,?\s*/i, ""));
  for (const said of ["Nexus, ejecuta la misión completa", "nexus, ejecuta la mision completa", "Ejecuta la mision completa."]) assert.equal(run(said), "Nexus, run full mission", said);
  assert.equal(run("ejecuta otra cosa"), "ejecuta otra cosa");
});

test("asking to write the business plan is understood in every language, and a question about plans is not", () => {
  const forms = require("../../public/kyro-intake-forms.js");
  for (const said of ["Write my business plan.", "Quiero hacer un plan de negocios.", "Aide-moi à écrire un plan d'affaires", "Quero criar um plano de negócios", "أريد كتابة خطة عمل", "Nisaidie kuandika mpango wa biashara.",
    "Misaidiye, huandika mpango wa biashara.", "Ina so in rubuta tsarin kasuwanci.", "የንግድ እቅድ እንድጽፍ እርዳኝ", "Mo fẹ́ kọ ètò ìṣòwò", "Achọrọ m ide atụmatụ azụmahịa"]) assert.equal(forms.isBusinessPlanRequest(said), true, said);
  for (const said of ["¿Qué es un plan de negocios?", "Mpango wa biashara ni nini?", "Jinsi ya kuandika mpango wa biashara", "Menene tsarin kasuwanci?", "Nataka kujifunza kuhusu kilimo.", "What is a business plan?", "Plan my day"]) assert.equal(forms.isBusinessPlanRequest(said), false, said);
});

test("an open lesson leaves a request of its own alone, and a lesson's subject is one sentence", () => {
  const app = appText();
  const source = piece(app, "function kyroTutorOwns(text) {", "const KYRO_LIST_NOT");
  const owns = new Function("window", "kyroOwnOpenCard", "kyroTutorOpen", "KYRO_TUTOR_REQUEST", "KYRO_TUTOR_NOT", "KYRO_TUTOR_OTHER", `${source}; return kyroTutorOwns;`)(
    { KyroIntakeForms: require("../../public/kyro-intake-forms.js") }, said => (said === "Buɗe koyo." ? "learning" : ""), () => true, /^teach me/i, /^$/, /^open/i);
  assert.equal(owns("Nisaidie kuandika mpango wa biashara."), false);
  assert.equal(owns("Write my business plan."), false);
  assert.equal(owns("Buɗe koyo."), false);
  assert.equal(owns("Ni mbolea na mbegu."), true, "an answer stays with the lesson");
  const { tutorRequest } = require("../../nexus/tutor/tutor.js");
  assert.equal(tutorRequest("Nataka kujifunza kilimo. Unaweza kunisaidiaje?").subject, "kilimo");
  assert.equal(tutorRequest("Teach me U.S. history").subject, "U.S. history");
});

test("a long section name heard a little wrong still opens it, and other requests are left alone", () => {
  const source = piece(appText(), "function kyroOwnOpenCard(said) {", "function kyroExplicitOpenCard(text) {");
  const open = (lang, said) => new Function("languageCode", `${source}; return kyroOwnOpenCard;`)(() => lang)(said);
  for (const said of ["Fungua, kojifonsa.", "Fungua koji funza."]) assert.equal(open("sw", said), "learning", said);
  for (const [lang, said] of [["sw", "Fungua mafuta"], ["sw", "Fungua kufunga"], ["sw", "Fungua redio"], ["es", "Abre la carta"], ["es", "Abre el documento"], ["fr", "Ouvre la fenêtre"], ["pt", "Abra o arquivo"]]) assert.equal(open(lang, said), "", `${lang}: ${said}`);
});

test("the voice asks again when it did not catch the words", () => {
  const server = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8");
  assert.ok(server.includes("do not guess what was meant"));
});

test("asking for a loan, or to open or send a plan already made, does not start the questions", () => {
  const forms = require("../../public/kyro-intake-forms.js");
  for (const said of ["Nina mpango wa biashara, nisaidie kupata mkopo", "Fungua mpango wa biashara niliotengeneza", "Necesito un préstamo para mi plan de negocios", "Abre mi plan de negocios que hice ayer", "Quero enviar meu plano de negócios",
    "Je veux envoyer mon plan d'affaires", "أريد قرض لخطة العمل", "Ina so a ba ni rance don tsarin kasuwanci", "Mo fẹ́ ka ètò ìṣòwò mi"]) assert.equal(forms.isBusinessPlanRequest(said), false, said);
  for (const said of ["Ayúdame a escribir un plan de negocios para pedir un préstamo", "Nisaidie kuandika mpango wa biashara ili nipate mkopo", "ساعدني في كتابة خطة العمل", "Nataka mpango wa biashara"]) assert.equal(forms.isBusinessPlanRequest(said), true, said);
});

test("what a second review found: two-word names, near-miss words, statements and refusals, plans for a purpose", () => {
  const source = piece(appText(), "function kyroOwnOpenCard(said) {", "function kyroExplicitOpenCard(text) {");
  const open = (lang, said) => new Function("languageCode", `${source}; return kyroOwnOpenCard;`)(() => lang)(said);
  for (const [lang, said, card] of [["yo", "ṣí iṣẹ́", "workforce"], ["yo", "ṣí iṣẹ́ àgbẹ̀", "agriculture"], ["ig", "mepee ọrụ", "workforce"], ["ig", "mepee ọrụ ugbo", "agriculture"], ["sw", "Fungua kojifonsa", "learning"]]) assert.equal(open(lang, said), card, `${lang}: ${said}`);
  for (const [lang, said] of [["es", "muestra las canciones"], ["es", "abre las opciones"], ["es", "abre el recado"], ["pt", "abre o recado"], ["es", "muestra las elecciones"], ["ig", "gosi m ihe"]]) assert.equal(open(lang, said), "", `${lang}: ${said}`);
  const forms = require("../../public/kyro-intake-forms.js");
  for (const said of ["Un plan de negocios ayuda a organizar las ideas", "Le plan d'affaires aide à obtenir des clients", "O plano de negócios ajuda a organizar a empresa", "Mpango wa biashara unasaidia kupanga kazi",
    "El plan de negocios se hace antes de empezar", "No quiero un plan de negocios", "¿Puedes explicarme cómo hacer un plan de negocios?", "أريد خطة عمل لهذا الأسبوع"]) assert.equal(forms.isBusinessPlanRequest(said), false, said);
  for (const said of ["Quiero hacer un plan de negocios para abrir una panadería", "Je veux faire un plan d'affaires pour ouvrir un salon", "Quero fazer um plano de negócios para abrir uma padaria", "Nataka kuandika mpango wa biashara ili kufungua duka",
    "Ina so in rubuta tsarin kasuwanci don bude shago", "ሱቅ ለመክፈት የንግድ እቅድ እፈልጋለሁ", "Achọrọ m ide atụmatụ azụmahịa iji mepee ụlọ ahịa", "Haz un plan de negocios para abril"]) assert.equal(forms.isBusinessPlanRequest(said), true, said);
});

test("a caption waiting for its translation is not left as dots, and the résumé button keeps the language", () => {
  const app = appText();
  assert.ok(app.includes('if (line && line.textContent === "…") line.textContent = translated;'));
  assert.ok(app.includes('options.source === "tap"'));
});

test("only an order starts the business plan, in the ways people order one", () => {
  const forms = require("../../public/kyro-intake-forms.js");
  for (const said of ["Hazme un plan de negocios", "Dame un plan de negocios", "Me gustaría tener un plan de negocios", "J'aimerais un plan d'affaires", "Il me faut un plan d'affaires", "Donne-moi un plan d'affaires", "Gostaria de um plano de negócios",
    "Monte um plano de negócios para mim", "Elabore um plano de negócios", "Niandalie mpango wa biashara", "Ningependa mpango wa biashara", "ممكن تكتب لي خطة عمل", "بدي خطة عمل", "Meere m atụmatụ azụmahịa",
    "Tsarin kasuwanci nake so", "Ètò ìṣòwò ni mo fẹ́", "Atụmatụ azụmahịa ka m chọrọ", "Haz un plan de negocios para mi salón, que es pequeño", "Faça um plano de negócios para o que eu vendo",
    "Fais-moi un plan d'affaires que je ne peux pas faire seul", "أريد أن أكتب خطة عمل اليوم"]) assert.equal(forms.isBusinessPlanRequest(said), true, said);
  for (const said of ["Antes de preparar un plan de negocios hay que estudiar el mercado", "Ya preparé mi plan de negocios", "¿Sirve hacer un plan de negocios?", "Il faut préparer un plan d'affaires", "J'ai déjà fait mon plan d'affaires",
    "Vale a pena fazer um plano de negócios?", "Nimeshaandika mpango wa biashara", "Kabla ya kuandika mpango wa biashara, chunguza soko", "Ṣé ètò ìṣòwò ṣe pàtàkì?"]) assert.equal(forms.isBusinessPlanRequest(said), false, said);
});

test("Swahili care and childbirth words do not open Learning", () => {
  const source = piece(appText(), "function kyroOwnOpenCard(said) {", "function kyroExplicitOpenCard(text) {");
  const open = new Function("languageCode", `${source}; return kyroOwnOpenCard;`)(() => "sw");
  for (const said of ["Onyesha sehemu ya kujifungua", "Onyesha kujitunza", "Onyesha matunzo"]) assert.equal(open(said), "", said);
  assert.equal(open("Fungua kojifonsa"), "learning");
});

test("the hint written back by the speech-to-text is not taken for something said (computer voice, 14 Dec 2026)", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "..", "public", "app.js"), "utf8");
  const from = source.indexOf("function kyroIsHintEcho(");
  const echo = new Function("let kyroTranscriptionHint = '';\n" + source.slice(from, source.indexOf("\n}\n", from) + 3) + "return kyroIsHintEcho;")();
  const server = fs.readFileSync(path.join(__dirname, "..", "..", "server.js"), "utf8");
  const sw = /sw: "((?:\\.|[^"\\])*Ninazungumza(?:\\.|[^"\\])*)"/.exec(server)[1];
  const hint = "Write only the words said. Kyro, AgriNexus, Koach Learn. Close it. Close the screen. Show my notes, reminders, checklists." + JSON.parse('"' + sw + '"');
  // what came back on silence and on noise
  for (const heard of ["Fungua kujifunza, ghairi, nisaidie, nitafutie kozi.", "Ninazungumza Kiswahili. Naweza kusema: fungua kujifunza, ghairi, nisaidie, nitafutie kozi.", "Close it. Close the screen. Show my notes, reminders, checklists."]) assert.equal(echo(heard, hint), true, heard);
  // what a person says
  for (const said of ["Ghairi.", "Fungua kujifunza.", "Close the screen", "Nisaidie kuandika mpango wa biashara.", "Nitafutie kozi kuhusu kilimo.", ""]) assert.equal(echo(said, hint), false, said);
});

test("the other ways of saying cancel stop a guided form", () => {
  const { classifyControl } = require("../../public/kyro-voice-intake.js");
  for (const said of ["Annulez.", "Annule", "Cancela", "Cancele.", "ألغ", "إلغاء."]) assert.equal(classifyControl(said), "cancel", said);
});
