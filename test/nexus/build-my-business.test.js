"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const words = require("../../public/kyro-build-business.js");
const { createBuildBusiness, scrub } = require("../../nexus/business/builder/journey.js");
const { createStorePages } = require("../../nexus/business/builder/store-page.js");
const { PACKS, placeFrom } = require("../../nexus/business/builder/countries/index.js");
const content = require("../../nexus/business/builder/content.js");
const publicPages = require("../../nexus/pages/public-pages.js");
const { freePortSync } = require("../helpers/free-port.js");

// 29 November 2026: Build My Business: one conversation from an idea to a launched business, saved as it goes. Names, places and numbers here are invented.

const root = path.join(__dirname, "../..");

function memoryRecords() {
  const rows = new Map();
  return {
    rows,
    async list({ workspaceId }) { return rows.has(workspaceId) ? [{ data: JSON.parse(rows.get(workspaceId)) }] : []; },
    async upsertSingleton({ workspaceId, data, classification, subjectId }) { assert.equal(classification, "sensitive"); assert.equal(subjectId, undefined, "owner-keyed, so account erasure wipes it"); rows.set(workspaceId, JSON.stringify(data)); }
  };
}
function fakeModel() {
  const calls = [];
  return {
    calls,
    async respond(request) {
      calls.push(request);
      const rules = request.instructions;
      if (rules.startsWith("Translate")) return `[ES] ${request.goal}`;
      if (rules.startsWith("Write the words of a simple web page")) return JSON.stringify({ headline: "Hot lunch in Stockton", text: "Rice and beans, made fresh. 8 dollars." });
      if (rules.includes("suggest exactly three")) return "1. Lunch boxes for offices.\n2. Weekend baking.\n3. Home cleaning.\nWhich one do you like?";
      if (rules.startsWith("Suggest five")) return "1. Sunny Plate\n2. Noon Box";
      if (rules.includes("honest look")) return "Promising: office workers need lunch. Risk: spoiled food. Test: take five orders. Costs: food and boxes.";
      return "A short plain answer.";
    }
  };
}
function setup(extra = {}) {
  const records = memoryRecords(); const model = fakeModel(); const published = []; const clock = { at: Date.parse("2099-03-04T10:00:00Z") };
  const pages = { async publish(context, page) { published.push(page); return { slug: "sunny-plate-abcd1234", link: "https://example.test/p/sunny-plate-abcd1234", workspaceName: page.businessName }; } };
  const make = () => createBuildBusiness({ records, model, pages, now: () => clock.at, ...extra });
  let journey = make(); let open = false;
  const say = async (text, { context = {}, locale = "en-US", command = {} } = {}) => {
    const plan = await journey.turn({ command: { tenantId: "t1", actorId: "u1", text, spokenText: text, locale, ...command }, context: { tutorLessonOpen: open, permissions: [], ...context } });
    if (plan && plan.tutor) open = plan.tutor.active === true;
    return plan;
  };
  return { records, model, published, clock, say, restart: () => { journey = make(); }, state: () => JSON.parse(records.rows.get("business-build:u1")) };
}
const ANSWERS = ["I want to sell hot lunches to office workers", "Stockton, California", "Office workers downtown", "Rice and beans for 8 dollars", "I take orders by phone and deliver", "About 300 dollars", "I cooked for ten years, 20 hours a week", "Just me", "Sunny Plate"];

test("the words that start it, and the ones that stay with the guides, the interview and the workspace", () => {
  for (const text of ["Build my business", "Hey Kyro, help me build my business", "help me start a business from scratch", "I want to start a business", "I have a business idea", "take me from idea to launch", "Ayúdame a crear mi negocio", "Aide-moi à créer mon entreprise", "Me ajude a criar meu negócio", "Nisaidie kuanzisha biashara yangu", "Taimake ni in kafa kasuwancina", "Ran mi lọ́wọ́ láti dá òwò mi sílẹ̀", "Nyere m aka ịmalite azụmahịa m", "أريد أن أبني مشروعي", "ንግዴን እንድጀምር እርዳኝ"]) assert.equal(words.buildRequest(text)?.kind, "start", text);
  assert.equal(words.buildRequest("continue my business").kind, "resume");
  assert.equal(words.buildRequest("show my launch checklist").kind, "checklist");
  for (const text of ["How do I start a business in Ohio?", "How do I start a business?", "Set up a business in Ohio", "Create a business workspace called Acme", "Write my business plan", "Open my business", "Walk me through starting a business", "Show my checklists", "Show my business dashboard", "My business made 200 dollars"]) assert.equal(words.buildRequest(text), null, text);
  for (const [text, word] of [["next", "next"], ["Stop", "pause"], ["Stop tutoring", "pause"], ["go back", "back"], ["skip", "skip"], ["save my plan", "save"], ["make my page", "page"], ["ndiyo", "yes"], ["Rárá", "no"], ["siguiente", "next"], ["ቀጥል", "next"], ["I sell soap", null]]) assert.equal(words.controlWord(text), word, text);
  for (const text of ["play some music", "remind me to call my supplier tomorrow", "open the map"]) assert.equal(words.isOtherRequest(text), true, text);
  for (const text of ["Sell tomatoes", "Find customers at offices", "open a shop in town"]) assert.equal(words.isOtherRequest(text), false, text);
});

test("commas and full stops the speech-to-text puts between the words do not hide a command", async () => {
  for (const [text, word] of [["Pause, for now.", "pause"], ["Stop, for now.", "pause"], ["Pause. For now.", "pause"], ["Save, my plan.", "save"], ["Go, back.", "back"], ["Yes, please.", "yes"], ["No, thank you.", "no"], ["Rice, beans", null], ["No, I sell soap", null]]) assert.equal(words.controlWord(text), word, text);
  assert.equal(words.buildRequest("Continue, my business.")?.kind, "resume");
  assert.equal(words.buildRequest("Build, my business.")?.kind, "start");
  const kit = setup();
  await kit.say("Build my business"); await kit.say(ANSWERS[0]);
  const stopped = await kit.say("Pause, for now.");
  assert.equal(stopped.tutor.active, false); assert.match(stopped.response, /Say continue my business/);
  assert.equal(kit.state().answers.place, undefined, "the command was not saved as the answer");
});

test("the voice model's tool call and the words heard send one turn, whichever comes first", () => {
  const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
  const hear = app.slice(app.indexOf("let kyroBuildToolSentAt = 0;"), app.indexOf("function kyroTutorOwns(text)"));
  const sandbox = { sent: [], at: 100000 };
  require("node:vm").runInNewContext(`
    let kyroTutorSentAt = 0, kyroPageSpeaksUntil = 0, kyroLastSpokenOpen = { key: "", at: 0 };
    const Date = { now: () => at };
    const kyroBuildBusinessClaim = text => !/music/.test(text);
    const kyroWithoutPoliteTail = text => String(text);
    const kyroTakeOverTurn = () => {};
    const handleNexusUnifiedBrainRuntimeCommand = text => { sent.push(text); };
    ${hear}
    this.heard = (text, again = false) => kyroHearBuildBusiness(text, again);
    this.justSent = text => kyroBuildJustSent(text);
    // what callNexusOpenAiRealtimeTool does when its own words reach the journey first
    this.toolFirst = text => { sent.push(text); kyroTutorSentAt = at; kyroLastSpokenOpen = { key: text.toLowerCase(), at }; kyroBuildToolSentAt = at; };
  `, sandbox);
  // the words come first: the model's tool call, in its own wording, is not sent
  sandbox.heard("Pause for now.");
  sandbox.at += 1500;
  assert.equal(sandbox.justSent("pause the business build"), true);
  assert.equal(sandbox.justSent("play some music"), false, "another request is still the tool's");
  sandbox.heard("Pause for now.", true);
  assert.deepEqual(sandbox.sent, ["Pause for now."]);
  // the tool call comes first: the words heard a moment later are not sent again, and the sentence after them is
  sandbox.sent.length = 0; sandbox.at += 20000;
  sandbox.toolFirst("skip this question");
  sandbox.at += 800;
  assert.equal(sandbox.heard("Skip."), true);
  assert.deepEqual(sandbox.sent, ["skip this question"]);
  sandbox.at += 6000; sandbox.heard("Next.");
  assert.deepEqual(sandbox.sent, ["skip this question", "Next."]);
  // and the page really asks before it lets the tool call through
  assert.match(app, /async function callNexusOpenAiRealtimeTool\([\s\S]{0,1200}kyroBuildJustSent\(command\)\) return \{/);
  assert.match(app, /kyroBuildBusinessClaim\(command\)\) kyroBuildToolSentAt = Date\.now\(\);/);
});

test("\"save my plan\" and \"go to my plan\" are the journey's, not a question about paying for courses", async () => {
  const { purchaseRequest } = require("../../public/kyro-koachlearn-study.js");
  for (const text of ["Save my plan.", "save my plan", "Go to my plan.", "back to my plan", "open my plan", "read my plan"]) assert.equal(purchaseRequest(text), null, text);
  for (const text of ["What is my plan?", "my plan", "show my plan", "What is my course plan?", "How many courses do I have left?"]) assert.equal(purchaseRequest(text)?.kind, "balance", text);
  // in the planner, with course billing switched on, the journey gets these
  const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");
  const kit = createBuildBusiness({ records: memoryRecords(), model: fakeModel() });
  const planner = new OpenEndedPlanner({ model: { async plan() { throw new Error("not asked"); }, async respond() { return "x"; } }, tools: {}, applications: {}, courseBilling: {}, buildBusiness: kit });
  const ask = text => planner.plan({ command: { tenantId: "t1", actorId: "u1", text, locale: "en-US" }, context: { tenantId: "t1", userId: "u1", permissions: [], tutorLessonOpen: true } });
  await ask("Build my business"); for (const said of ANSWERS.slice(0, -1)) await ask(said);
  await ask("Sunny, plate.");
  await ask("go to my plan");
  const saved = await ask("save my plan");
  assert.equal(saved.steps[0]?.toolId, "documents.create");
  assert.match(saved.steps[0].input.title, /Business plan: Sunny plate/, "a speech-to-text comma is not part of the name");
});

test("the card's own words follow the language the journey is in", async () => {
  const kit = setup();
  const start = await kit.say("Quiero crear mi negocio");
  assert.equal(start.tutor.lang, "es");
  assert.match(kit.model.calls.find(call => call.instructions.startsWith("Translate")).instructions, /same polite way in every sentence/);
  const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
  const words = app.slice(app.indexOf("const KYRO_BUILD_CARD_WORDS"), app.indexOf("// The name of a day of the week (0 = Sunday)"));
  const sandbox = {};
  require("node:vm").runInNewContext(`const languageCode = () => "en"; ${words} this.of = kyroBuildCardWords;`, sandbox);
  assert.equal(sandbox.of("es").pause, "Pausar"); assert.equal(sandbox.of(undefined).pause, "Pause for now"); assert.equal(sandbox.of("zz").send, "Send");
  assert.match(app, /building \? kyroBuildCardWords\(tutor\.lang\) : null/);
});

test("the place: the country or U.S. state is read from what was said", () => {
  for (const [text, country, state] of [["Nakuru, Kenya", "ke", null], ["Lagos", "ng", null], ["Kumasi, Ghana", "gh", null], ["Addis Ababa", "et", null], ["Dar es Salaam", "tz", null], ["Soweto, South Africa", "za", null], ["Guadalajara, México", "mx", null], ["Medellín", "co", null], ["Santo Domingo", "do", null], ["Stockton, California", "us", "CA"], ["Santa Fe, New Mexico", "us", "NM"], ["somewhere in the United States", "us", null], ["a small town", null, null]]) assert.deepEqual(placeFrom(text), { country, state }, text);
});

test("every country pack holds only facts with a named official page and a date", () => {
  assert.deepEqual(Object.keys(PACKS).sort(), ["co", "do", "et", "gh", "ke", "mx", "ng", "tz", "us", "za"]);
  for (const [code, pack] of Object.entries(PACKS)) {
    assert.equal(pack.code, code);
    assert.match(pack.checkedOn, /^\d{1,2} \w+ 2026$/, code);
    assert.ok(pack.scamWarning.length > 20, code);
    const used = [...pack.register.sources, ...pack.tax.sources, ...pack.licence.sources, ...pack.support.map(item => item.source), ...pack.funding.map(item => item.source)];
    for (const key of used) assert.ok(pack.sources[key], `${code}: the source ${key} is listed`);
    for (const source of Object.values(pack.sources)) { assert.match(source.url, /^https?:\/\//, `${code} ${source.url}`); assert.ok(source.name, code); }
    for (const text of [pack.register.text, pack.tax.text, pack.licence.text]) { assert.ok(text.length > 40 && text.length <= 950, `${code}: ${text.length}`); assert.doesNotMatch(text, /\*\*|^#/m); }
    assert.ok(pack.support.length >= 1, code);
  }
});

test("the whole journey: nine questions, an honest look, help, the plan, registration, tax, licences, a page only after a yes, and the checklist", async () => {
  const kit = setup();
  const first = await kit.say("Build my business");
  assert.match(first.response, /never need your ID, tax or bank numbers[\s\S]*Question 1 of 9/);
  assert.equal(first.tutor.active, true); assert.equal(first.tutor.kind, "business"); assert.equal(first.tutor.total, 9);
  let plan;
  for (const said of ANSWERS) plan = await kit.say(said);
  assert.match(plan.response, /My honest look at your idea:[\s\S]*Promising: office workers need lunch/);
  assert.equal(kit.state().place.region, "CA"); assert.equal(kit.state().name, "Sunny Plate");
  plan = await kit.say("next");
  assert.match(plan.response, /Help and money in the United States[\s\S]*Small Business Development Centers/);
  assert.ok(plan.sources.some(item => /sba\.gov/.test(item.url)));
  const search = await kit.say("search for local help");
  assert.deepEqual([search.application, search.steps[0].toolId, search.response], ["live-knowledge", "knowledge.search", undefined]);
  assert.match(search.steps[0].input.query, /hot lunches[\s\S]*Stockton, California/);
  await kit.say("next");
  const saved = await kit.say("save my plan");
  assert.equal(saved.steps[0].toolId, "documents.create");
  assert.match(saved.steps[0].input.title, /Business plan: Sunny Plate/);
  assert.match(saved.steps[0].input.content, /hot lunches[\s\S]*Office workers downtown[\s\S]*KYRO'S HONEST LOOK/);
  plan = await kit.say("next");
  assert.match(plan.response, /Registration in California[\s\S]*LLC filing fee \$\d+[\s\S]*I cannot file it for you yet/);
  const packet = await kit.say("save my packet");
  assert.match(packet.steps[0].input.content, /REGISTRATION PACKET: Sunny Plate[\s\S]*GATHER BEFORE YOU START[\s\S]*OFFICIAL PAGES[\s\S]*https:/);
  plan = await kit.say("next"); assert.match(plan.response, /Employer Identification Number[\s\S]*free from the IRS/);
  const sheet = await kit.say("save my tax sheet");
  assert.match(sheet.steps[0].input.content, /TAX NUMBER[\s\S]*LICENCES AND PERMITS[\s\S]*keep this sheet private/);
  await kit.say("next");
  plan = await kit.say("next"); assert.match(plan.response, /Your order page[\s\S]*does not take payments/);
  const preview = await kit.say("make my page");
  assert.match(preview.response, /Hot lunch in Stockton[\s\S]*Should I put it online\?/);
  assert.equal(kit.published.length, 0, "nothing is published before the yes");
  const live = await kit.say("yes");
  assert.equal(kit.published.length, 1); assert.equal(kit.published[0].businessName, "Sunny Plate");
  assert.match(live.response, /https:\/\/example\.test\/p\/sunny-plate-abcd1234|launch checklist/);
  plan = await kit.say("I registered the business");
  assert.match(plan.response, /Marked as done[\s\S]*✓ Register your business/);
  assert.equal(kit.state().done.register, true); assert.equal(kit.state().done.page, true); assert.equal(kit.state().done.plan, true);
  const stopped = await kit.say("stop");
  assert.equal(stopped.tutor.active, false); assert.match(stopped.response, /Say continue my business/);
  assert.equal(await kit.say("next"), null, "once stopped, a later sentence is not the journey's");
  const back = await kit.say("continue my business");
  assert.match(back.response, /Welcome back[\s\S]*Sunny Plate[\s\S]*3 of 9 done/);
});

test("a no leaves the page unpublished, and a guest cannot put one online", async () => {
  const kit = setup();
  await kit.say("Build my business"); for (const said of ANSWERS) await kit.say(said);
  await kit.say("go to my page"); await kit.say("make my page");
  const no = await kit.say("no");
  assert.match(no.response, /did not put it online/); assert.equal(kit.published.length, 0);
  const guest = await kit.say("make my page", { context: { permissions: ["guest:restricted"] } });
  assert.match(guest.response, /sign in with your own account/);
  await kit.say("yes", { context: { permissions: ["guest:restricted"] } });
  assert.equal(kit.published.length, 0);
});

test("not sure of an idea, a question along the way, going back, and ID numbers that are never kept", async () => {
  const kit = setup();
  await kit.say("Help me build my business");
  assert.match((await kit.say("I'm not sure yet")).response, /what you are good at/);
  assert.match((await kit.say("I cook well and I like helping neighbours")).response, /1\. Lunch boxes for offices/);
  const picked = await kit.say("number 2");
  assert.equal(kit.state().answers.idea, "Weekend baking.");
  assert.match(picked.response, /Question 2 of 9/);
  assert.match((await kit.say("Why do you need to know where I am")).response, /A short plain answer[\s\S]*Question 2 of 9/);
  assert.match((await kit.say("a little town by the river")).response, /Question 2 of 9\. Which country is that in/);
  assert.match((await kit.say("Ghana")).response, /Question 3 of 9/);
  assert.equal(kit.state().place.country, "gh");
  assert.match((await kit.say("back")).response, /Question 2 of 9/);
  await kit.say("Kumasi, Ghana");
  const warned = await kit.say("My neighbours, my ID is 123456789012");
  assert.match(warned.response, /do not save ID, bank or card numbers/);
  assert.doesNotMatch(kit.records.rows.get("business-build:u1"), /123456789012/);
  assert.equal(scrub("my number is 123-45-6789").text, "my number is [number left out]");
  // answers that begin like questions are kept as answers
  await kit.say("Will sell at the market and from home, I am not sure of the price yet but about ten cedis");
  assert.match(kit.state().answers.offer, /^Will sell at the market/);
  await kit.say("What I use is my own kitchen");
  assert.equal(kit.state().answers.selling, "What I use is my own kitchen");
  assert.equal(scrub("I have 250000 naira").removed, false);
});

test("a country with no checked facts is said to have none, never guessed", async () => {
  const kit = setup();
  await kit.say("Build my business"); await kit.say("I sell cloth"); await kit.say("a town near the lake"); await kit.say("Rwanda");
  for (const said of ["Neighbours", "Cloth", "skip", "skip", "skip", "skip", "skip"]) await kit.say(said);
  await kit.say("next");
  await kit.say("next");
  const register = await kit.say("next");
  assert.match(register.response, /do not have checked official facts[\s\S]*will not guess/);
});

test("other requests, a guide's question, a lesson and a closed card are left to Kyro's usual routes; a restart of the server keeps an open journey", async () => {
  const kit = setup();
  await kit.say("Build my business"); await kit.say(ANSWERS[0]);
  assert.equal(await kit.say("play some music"), null);
  assert.equal(await kit.say("How much does it cost to form an LLC in Ohio?"), null);
  assert.match((await kit.say("Stockton, California")).response, /Question 3 of 9/, "still open after those");
  kit.restart();
  assert.match((await kit.say("Office workers")).response, /Question 4 of 9/, "the saved record says it was open");
  assert.equal(await kit.say("a sentence after the card was closed", { context: { tutorLessonOpen: false } }), null);
  assert.equal(await kit.say("next"), null);
  assert.match((await kit.say("continue my business")).response, /Welcome back/);
  assert.equal(await kit.say("teach me fractions"), null);
  // a journey left for more than 45 minutes is closed
  await kit.say("continue my business"); kit.clock.at += 46 * 60 * 1000;
  assert.equal(await kit.say("Office workers"), null);
  // the spoken tool route never calls the model for it
  assert.equal(await kit.say("build my business", { context: { deterministicOnly: true } }), null);
});

test("starting over asks first", async () => {
  const kit = setup();
  await kit.say("Build my business"); await kit.say(ANSWERS[0]);
  assert.match((await kit.say("start over")).response, /clears your saved answers/);
  await kit.say("no"); assert.equal(kit.state().answers.idea, ANSWERS[0]);
  await kit.say("start over"); await kit.say("yes");
  assert.deepEqual(kit.state().answers, {});
});

test("another language: Kyro's sentences are translated, the model writes in that language, and English stays if translation fails", async () => {
  const kit = setup();
  const plan = await kit.say("Ayúdame a crear mi negocio", { locale: "es-MX" });
  assert.match(plan.response, /^\[ES\] [\s\S]*Question 1 of 9/);
  assert.equal(plan.offers, undefined, "pause is not offered a second time: the card has its own button");
  const second = await kit.say("Vender comida", { locale: "es-MX" });
  assert.ok(second.offers.length > 0 && second.offers.every(offer => offer.label.startsWith("[ES]") && !offer.command.startsWith("[ES]")), "labels are translated, the commands stay");
  for (const said of ["Guadalajara, México", "Oficinas", "Tacos", "skip", "skip", "skip", "skip", "skip"]) await kit.say(said, { locale: "es-MX" });
  const assess = kit.model.calls.find(call => call.instructions.includes("honest look"));
  assert.match(assess.instructions, /Write in Spanish\./);
  const quiet = createBuildBusiness({ records: memoryRecords(), model: null });
  const english = await quiet.turn({ command: { tenantId: "t", actorId: "u", text: "Build my business", locale: "es" }, context: {} });
  assert.match(english.response, /Question 1 of 9/);
});

test("the order page goes into the person's own business records and its public link takes an order", async () => {
  const records = [];
  const repository = {
    async list() { return records.map(item => JSON.parse(JSON.stringify(item))); },
    async create(item) { const row = { record_id: `rec_${records.length + 1}`, version: 1, data: item.data, owner_id: item.ownerId, tenant_id: item.tenantId }; records.push(row); return JSON.parse(JSON.stringify(row)); },
    async getOwned({ recordId }) { return JSON.parse(JSON.stringify(records.find(row => row.record_id === recordId))); },
    async update({ recordId, expectedVersion, data }) { const row = records.find(item => item.record_id === recordId); assert.equal(expectedVersion, row.version); row.version += 1; row.data = data; return JSON.parse(JSON.stringify(row)); }
  };
  const granted = new Set();
  const consents = { async active({ scope }) { return granted.has(scope) ? { consent_id: scope } : null; }, async grant({ scope }) { granted.add(scope); return { consent_id: scope }; } };
  const store = createStorePages({ repository, consents, access: { async authorize() {} }, env: {} });
  const made = await store.publish({ tenantId: "t1", userId: "u1" }, { businessName: "Sunny Plate", headline: "Hot lunch", body: "Rice and beans.", lang: "sw", timeZone: "Africa/Nairobi" });
  assert.match(made.link, /\/p\/sunny-plate-[a-z0-9]{8}$/);
  const page = records[0].data.editable.pages[0];
  assert.deepEqual([page.kind, page.status, page.askConsent, page.button], ["form", "on", "yes", "Tuma oda yangu"]);
  const html = publicPages.renderPage(page, { token: "x", editable: records[0].data.editable, now: new Date() });
  assert.match(html, /Hot lunch[\s\S]*Jina lako/);
  const sub = publicPages.readSubmission(page, { f0: "Amani Test", f1: "amani@example.com", f2: "Two lunches" }, new Date());
  assert.deepEqual([sub.name, sub.contact], ["Amani Test", "amani@example.com"]);
  // saying yes again updates the same page, in the same business
  const again = await store.publish({ tenantId: "t1", userId: "u1" }, { businessName: "Sunny Plate", headline: "New words", body: "Soup too.", lang: "en" });
  assert.equal(again.slug, made.slug); assert.equal(records.length, 1); assert.equal(records[0].data.editable.pages.length, 1);
});

test("the checklist's marks are only made from a plain statement", () => {
  assert.equal(content.doneFrom("I opened the account"), "account");
  assert.equal(content.doneFrom("mark the tax number done"), "tax");
  for (const text of ["How do I get a tax number?", "I have not registered yet", "I need to register", "What licence do I need"]) assert.equal(content.doneFrom(text), null, text);
});

test("the page loads the shared words, claims these sentences before its forms, and reads the short line aloud", () => {
  const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
  assert.match(fs.readFileSync(path.join(root, "public/index.html"), "utf8"), /<script src="\/kyro-build-business\.js\?v=kyro-build-business-2">/);
  assert.match(fs.readFileSync(path.join(root, "public/sw.js"), "utf8"), /\/kyro-build-business\.js\?v=kyro-build-business-2/);
  assert.match(app, /const kyroBuildTurn = typeof kyroBuildBusinessClaim === "function" && kyroBuildBusinessClaim\(text\);/);
  assert.match(app, /const turnText = kyroBuildTurn \? text : routedText;[\s\S]{0,2000}text: turnText,/);
  const heard = app.indexOf("kyroHearBuildBusiness(trimmed, heardAgain)) return true;");
  assert.ok(heard > 0 && heard < app.indexOf("isBusinessPlanRequest?.(trimmed)) {"), "before the interviews");
  // a yes or no to a step waiting for approval is not taken by the journey
  assert.match(app, /function kyroBuildBusinessClaim\(text\) \{[\s\S]{0,700}nexusPendingBehaviorConfirmation && detectNexusPendingConfirmationReply\(said\)\) return false;/);
  assert.match(app, /if \(typeof result\.plan\?\.spoken === "string" && result\.plan\.spoken\.trim\(\)\) message = result\.plan\.spoken;/);
  const server = fs.readFileSync(path.join(root, "nexus/runtime/create-runtime.js"), "utf8");
  assert.match(server, /buildBusiness: createBuildBusiness\(\{ records, model, pages: createStorePages\(/);
});

// (the runtime builds the planner, and with it Build My Business, only when there is a model; the database is only opened when a query is made, so nothing is reached)
test("the real runtime starts with Build My Business wired into the planner", () => {
  const script = `
    process.env.NEXUS_DISABLE_LOCAL_ENV_FILES = "true";
    const { createRuntime } = require(${JSON.stringify(path.join(root, "nexus", "runtime", "create-runtime.js"))});
    const quiet = { info() {}, warn() {}, error() {}, log() {} };
    createRuntime({ env: { DATABASE_URL: "postgres://127.0.0.1:${freePortSync()}/nexus_test", DATABASE_SSL: "false", AGRINEXUS_STATE_STORE: "postgres", NEXUS_ACCEPTANCE_TOKEN: "t",
      RENDER_GIT_COMMIT: "a".repeat(40), NEXUS_RELEASE_SHA: "a".repeat(40) }, logger: quiet, planningModel: { async plan() { return {}; }, async respond() { return ""; } } });
    console.log("runtime with planner created");
    process.exit(0);`;
  const out = require("node:child_process").execFileSync(process.execPath, ["-e", script], { cwd: root, encoding: "utf8", timeout: 60000 });
  assert.match(out, /runtime with planner created/);
});

test("in the planner it comes after the safety readers and before the tutor, and a crisis is still answered first", async () => {
  const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");
  const kit = createBuildBusiness({ records: memoryRecords(), model: fakeModel() });
  const companion = { async handle({ command }) { return /want to die/i.test(command.text) ? { response: "You matter. Please call your emergency number now." } : null; } };
  const planner = new OpenEndedPlanner({ model: { async plan() { throw new Error("the planning model is not asked"); }, async respond() { return "x"; } }, tools: {}, applications: {}, companion, buildBusiness: kit });
  const context = { tenantId: "t1", userId: "u1", permissions: [] };
  const ask = (text, extra = {}) => planner.plan({ command: { tenantId: "t1", actorId: "u1", text, locale: "en-US" }, context: { ...context, ...extra } });
  const start = await ask("Hey Kyro, help me build my business please");
  assert.equal(start.tutor.kind, "business"); assert.match(start.response, /Question 1 of 9/);
  const crisis = await ask("I want to die", { tutorLessonOpen: true });
  assert.match(crisis.response, /You matter/);
  const answer = await ask("I want to sell soap", { tutorLessonOpen: true });
  assert.match(answer.response, /Question 2 of 9/);
});
