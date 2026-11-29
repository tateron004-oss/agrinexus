"use strict";

// THE WORDS AND PAPERS OF BUILD MY BUSINESS: the questions, what each step says, the launch checklist, and the documents it saves. Pure functions over the journey's state, with no model and no database
// (nexus/business/builder/journey.js decides what happens; this decides what is said). Everything Kyro says here is written in English and translated for the person's language by journey.js.
//
// The rules it keeps: facts about a country come only from its pack (official pages, dated), a U.S. state's from state-entities-data.js; where a page did not say, Kyro says so; Kyro never files or pays anything,
// never asks for or keeps an ID, tax or account number, and says it is not a lawyer, accountant or financial adviser.

const { packFor } = require("./countries/index.js");
const { states: STATES } = require("../../knowledge/state-entities.js");
const { businessPlanDocument } = require("../../knowledge/business-plan-doc.js");

const STATE_BY_CODE = Object.freeze(Object.fromEntries(STATES.map(record => [record.code, record])));
const clean = value => String(value ?? "").replace(/\s+/g, " ").trim();

const QUESTIONS = Object.freeze([
  { id: "idea", required: true, ask: "What business do you have in mind? If you are not sure yet, tell me you are not sure.", help: "Think about what people already ask you to do for them, what you are good at, and what people near you complain they cannot find. Tell me any one of those." },
  { id: "place", required: true, ask: "Where will you run it? Tell me the country and the town or city. In the United States, tell me the state too.", help: "For example: Nakuru, Kenya. Or: Stockton, California." },
  { id: "customers", required: true, ask: "Who will buy from you?", help: "Picture one real person who would pay you. Where are they, and when do they need it? For example: office workers at lunch time." },
  { id: "offer", required: true, ask: "What exactly will you sell first, and what might you charge?", help: "Start with one or two things. If you do not know a price, say what people near you pay for something like it." },
  { id: "selling", ask: "How will people buy from you: a shop, a market stall, from home, you go to them, or online?", help: "You can pick more than one. Say what is cheapest to try first." },
  { id: "money", ask: "How much money can you put in to start? A rough amount is fine, or say none yet. You can also say skip.", help: "Only a rough amount. Do not tell me account numbers." },
  { id: "experience", ask: "What experience or skills do you bring, and how many hours a week can you give it?", help: "Past jobs, things you learned at home, languages you speak: all of it counts." },
  { id: "owners", ask: "Is it just you, or do you have partners? No names needed.", help: "Say just me, or me and one partner." },
  { id: "name", ask: "What would you like to call the business? Say suggest and I will offer some names.", help: "A short name that is easy to say is best. Say suggest for ideas." }
]);

const STAGES = Object.freeze(["ask", "assess", "resources", "plan", "register", "tax", "licence", "page", "launch"]);
const STAGE_NAMES = Object.freeze({ ask: "your idea", assess: "an honest look at the idea", resources: "help and money", plan: "your plan", register: "registration", tax: "your tax number", licence: "licences and permits", page: "your order page", launch: "your launch checklist" });

const OPENING = "Let's build your business together, one step at a time: your idea, help you can use, your plan, registration, tax, licences, a web page and your first customers. I save as we go, so you can say stop and come back any time. I am an AI, not a lawyer or accountant, and I never need your ID, tax or bank numbers.";

// ---- the launch checklist ----
const CHECKLIST = Object.freeze([
  { id: "plan", label: "Save your one-page business plan", how: "Say: go to my plan." },
  { id: "name", label: "Check that your business name is free", how: "Search the name on the official registration site before you pay anything." },
  { id: "register", label: "Register your business", how: "Say: go to registration." },
  { id: "tax", label: "Get your tax number", how: "Say: go to tax." },
  { id: "licence", label: "Get the licences and permits you need", how: "Say: go to licences." },
  { id: "account", label: "Open a separate account or mobile money line for the business", how: "Ask your bank or mobile money agent what they need. Keep business money apart from your own." },
  { id: "page", label: "Put your order page online", how: "Say: make my page." },
  { id: "sell", label: "Ask five people to buy or order", how: "Tell five people who fit your customer what you sell and the price, and ask them to order. Write down what they say." },
  { id: "records", label: "Start recording your sales and costs", how: "Write every sale and cost the same day. You can tell me, for example: log 500 as income." }
]);

const DONE_WORDS = [
  ["plan", /\b(?:plan)\b/], ["name", /\bname\b/], ["register", /\bregist\w*|\bincorporat\w*|\bfiled\b/], ["tax", /\btax|\bpin\b|\bein\b|\btin\b/], ["licence", /\blicen[cs]\w*|\bpermit\w*/],
  ["account", /\baccount\b|\bmobile money\b|\bbank\b/], ["page", /\bpage\b|\bwebsite\b/], ["sell", /\bfive\b|\bcustomers?\b|\bfirst (?:sale|order)\b|\b5\b/], ["records", /\brecords?\b|\brecording\b|\bbooks\b/]
];
// "I registered", "mark the tax number done", "I opened the account" -> the item's id
function doneFrom(text) {
  const said = clean(text).toLowerCase();
  if (/\?|^(?:how|what|where|when|why|can|should|do|does|is|are)\b|\b(?:haven'?t|have not|didn'?t|did not|not yet|need to|want to|going to|how to)\b/.test(said)) return null;
  const marked = /^(?:mark|tick|check off)\b.*\b(?:done|complete|finished)?/.test(said) || /\b(?:is|are) (?:done|complete|finished)\b/.test(said)
    || /^i(?:'ve| have)? (?:already )?(?:done|finished|completed|registered|got|gotten|opened|filed|saved|checked|talked|asked|started|made|put)\b/.test(said);
  if (!marked) return null;
  const hit = DONE_WORDS.find(([, pattern]) => pattern.test(said));
  return hit ? hit[0] : null;
}

// "go to registration", "show me the tax step", "back to my plan"
const JUMPS = [["resources", /\b(?:resources|help and money|funding|support)\b/], ["register", /\bregist\w*/], ["tax", /\btax/], ["licence", /\blicen[cs]\w*|\bpermits?\b/], ["plan", /\bplan\b/], ["page", /\bpage\b|\bstore\b|\bwebsite\b/], ["assess", /\bidea\b|\bassessment\b/], ["launch", /\blaunch\b|\bcheck ?list\b/]];
function jumpFrom(text) {
  const said = clean(text).toLowerCase().replace(/[.!?]+$/, "");
  const m = /^(?:please )?(?:(?:go|jump|skip|move|take me|back) (?:ahead |back )?to|show me|open) (?:the |my )?(.{3,40}?)(?: step| part| stage)?(?: please)?$/.exec(said);
  if (!m) return null;
  const hit = JUMPS.find(([, pattern]) => pattern.test(m[1]));
  return hit ? hit[0] : null;
}

// ---- where ----
function placeWords(state) {
  const answers = state.answers || {};
  const record = state.place?.region ? STATE_BY_CODE[state.place.region] : null;
  const pack = packFor(state.place?.country);
  return clean(answers.place) || [record?.name, pack?.name].filter(Boolean).join(", ");
}
const money = amount => (typeof amount === "number" && Number.isFinite(amount) ? `$${amount.toLocaleString("en-US")}` : "");
const firstSentence = (value, max = 220) => {
  const text = clean(value).replace(/\s*\([^()]*https?:[^()]*\)/g, "");
  if (!text) return "";
  if (text.length <= max) return text.replace(/[.\s]+$/, "");
  const stop = text.slice(0, max).lastIndexOf(". ");
  return stop > 20 ? text.slice(0, stop) : "";
};

// A U.S. state's own filing office, fees and licence note
function stateLines(code) {
  const record = STATE_BY_CODE[code];
  if (!record) return null;
  const fee = (label, entity) => (money(entity?.filingFee) ? `${label} filing fee ${money(entity.filingFee)}` : `${label} fee: I could not confirm it`);
  const online = record.onlineFilingUrl && record.onlineFilingUrl !== record.agencyUrl ? record.onlineFilingUrl : "";
  return {
    name: record.name,
    register: `In ${record.name}, the filing office is ${firstSentence(record.agency, 120) || "the state's filing office"}. ${fee("LLC", record.llc)}. ${fee("Corporation", record.corporation)}. Extra yearly fees or taxes can apply; ask me how much an LLC costs in ${record.name} to hear them.`,
    licence: firstSentence(record.businessLicenseNote, 260),
    sources: [
      { name: `${record.name}: filing office (official)`, url: record.agencyUrl },
      ...(online ? [{ name: `${record.name}: file online (official)`, url: online }] : []),
      ...(record.llc?.source ? [{ name: `${record.name}: LLC filing information (official)`, url: record.llc.source }] : [])
    ].filter(item => item.url)
  };
}

const packSources = (pack, keys) => [...new Set(keys)].map(key => pack?.sources?.[key]).filter(Boolean).map(item => ({ name: item.name, url: item.url }));
const unique = list => list.filter((item, index) => list.findIndex(other => other.url === item.url) === index).slice(0, 6);
const NO_FACTS = place => `I do not have checked official facts for ${place || "your country"} yet, so I will not guess. Say search for local help and I will look on the web and show you the pages.`;

// ---- what each step says: { text, spoken, sources, buttons } ----
const BUTTONS = Object.freeze({ next: ["Next", "Next"], back: ["Back", "Back"], pause: ["Pause for now", "Stop"], savePlan: ["Save my plan", "Save my plan"], search: ["Search for local help", "Search for local help"], savePacket: ["Save my registration packet", "Save my packet"], saveTax: ["Save my tax and licence sheet", "Save my tax sheet"], page: ["Make my order page", "Make my page"], skip: ["Not now", "Next"], yes: ["Yes", "Yes"], no: ["No", "No"], checklist: ["My checklist", "My checklist"] });
const buttons = (...ids) => ids.map(id => ({ id: `build-${id}`, label: BUTTONS[id][0], command: BUTTONS[id][1] }));

function resourcesView(state) {
  const pack = packFor(state.place?.country);
  const place = placeWords(state);
  if (!pack) return { text: `Help and money. ${NO_FACTS(place)} Say next for your plan.`, sources: [], buttons: buttons("search", "next", "back") };
  const line = item => `• ${item.name}: ${item.what} ${item.who}`;
  const support = (pack.support || []).slice(0, 3).map(line);
  const funding = (pack.funding || []).slice(0, 2).map(line);
  const text = [`Help and money in ${pack.name}, from official pages checked ${pack.checkedOn}.`,
    support.length ? `Free or official help:\n${support.join("\n")}` : "",
    funding.length ? `Money:\n${funding.join("\n")}` : "I could not confirm a government funding programme that is open now.",
    `Before you trust any offer: ${pack.scamWarning}`,
    "Say search for local help to look for suppliers and local groups, or next for your plan."].filter(Boolean).join("\n\n");
  const sources = unique(packSources(pack, [...(pack.support || []), ...(pack.funding || [])].map(item => item.source)));
  return { text, spoken: `Here is the help and money I found for ${pack.name}. It is on your screen. Say search for local help, or next for your plan.`, sources, buttons: buttons("search", "next", "back") };
}

function planView() {
  return { text: "Your plan. I can write your one-page business plan from your own answers and save it, so you can show it to a lender, a partner or a mentor. Say save my plan, or next to go on to registration.", buttons: buttons("savePlan", "next", "back") };
}

function registerView(state) {
  const pack = packFor(state.place?.country);
  const place = placeWords(state);
  if (!pack) return { text: `Registration. ${NO_FACTS(place)} Say next when you want to go on.`, sources: [], buttons: buttons("search", "next", "back") };
  const local = pack.code === "us" ? stateLines(state.place?.region) : null;
  const fees = local ? "" : pack.register.fees ? `Fees: ${pack.register.fees}` : "I could not confirm the fees; check the official site.";
  const text = [`Registration in ${local ? local.name : pack.name}.`, pack.register.text, local ? local.register : fees, `Checked ${pack.checkedOn}. You file it yourself on the official site; I cannot file it for you yet.`,
    "Say save my packet and I will make a sheet with your details and these steps, or next for your tax number."].filter(Boolean).join("\n\n");
  const sources = unique([...(local ? local.sources : []), ...packSources(pack, pack.register.sources)]);
  return { text, spoken: `Here is how to register in ${local ? local.name : pack.name}. The steps are on your screen. Say save my packet, or next.`, sources, buttons: buttons("savePacket", "next", "back") };
}

function taxView(state) {
  const pack = packFor(state.place?.country);
  if (!pack) return { text: `Your tax number. ${NO_FACTS(placeWords(state))} Say next for licences.`, sources: [], buttons: buttons("search", "next", "back") };
  const text = [`Your tax number in ${pack.name}.`, pack.tax.text, `Checked ${pack.checkedOn}. Type any ID or tax number only on the official site, never to me.`, "Say next for licences and permits, or save my tax sheet."].join("\n\n");
  return { text, spoken: `Here is how to get your tax number in ${pack.name}. It is on your screen. Say next for licences.`, sources: unique(packSources(pack, pack.tax.sources)), buttons: buttons("saveTax", "next", "back") };
}

function licenceView(state) {
  const pack = packFor(state.place?.country);
  if (!pack) return { text: `Licences and permits. ${NO_FACTS(placeWords(state))} Say next for your order page.`, sources: [], buttons: buttons("search", "next", "back") };
  const local = pack.code === "us" ? stateLines(state.place?.region) : null;
  const text = [`Licences and permits in ${local ? local.name : pack.name}.`, pack.licence.text, local && local.licence ? `${local.name}: ${local.licence}.` : "", `Checked ${pack.checkedOn}. Ask the office what applies to your business before you start selling.`,
    "Say save my tax sheet to keep tax and licences together, or next for your order page."].filter(Boolean).join("\n\n");
  return { text, spoken: "Here are the licences and permits to check. They are on your screen. Say save my tax sheet, or next.", sources: unique([...packSources(pack, pack.licence.sources), ...(local ? local.sources.slice(0, 1) : [])]), buttons: buttons("saveTax", "next", "back") };
}

function pageView(state) {
  if (state.page?.link) return { text: `Your order page is online: ${state.page.link}\nShare that link with your customers. Their orders come to your business records. If you have turned on alerts, you also get one when an order arrives. Say next for your checklist.`, spoken: "Your order page is already online. Say next for your checklist.", buttons: buttons("next", "back") };
  return { text: "Your order page. I can make a simple web page that shows what you sell, where people can send you an order request with their name and phone number. Anyone with the link can see it. It does not take payments. Say make my page, or next to do it later.", buttons: buttons("page", "skip", "back") };
}

const nextOpen = (state, after = null) => {
  const open = CHECKLIST.filter(item => !state.done?.[item.id]);
  if (!open.length) return null;
  if (!after) return open[0];
  const from = CHECKLIST.findIndex(item => item.id === after);
  return open.find(item => CHECKLIST.indexOf(item) > from) || open[0];
};

function checklistView(state, focus = null) {
  const lines = CHECKLIST.map(item => `${state.done?.[item.id] ? "✓" : "○"} ${item.label}`);
  const item = focus || nextOpen(state);
  const count = CHECKLIST.filter(row => state.done?.[row.id]).length;
  const head = `Your launch checklist: ${count} of ${CHECKLIST.length} done.`;
  if (!item) return { text: `${head}\n${lines.join("\n")}\n\nEvery item is done. Your business is launched. Keep talking to your customers and recording your sales.`, spoken: "Every item on your launch checklist is done. Your business is launched.", buttons: buttons("pause") };
  const ask = `Next: ${item.label}. ${item.how} Have you done this? Say yes, or next to see another.`;
  return { text: `${head}\n${lines.join("\n")}\n\n${ask}`, spoken: `${head} ${ask}`, buttons: buttons("yes", "next", "pause"), item: item.id };
}

function stageView(state) {
  if (state.stage === "resources") return resourcesView(state);
  if (state.stage === "plan") return planView(state);
  if (state.stage === "register") return registerView(state);
  if (state.stage === "tax") return taxView(state);
  if (state.stage === "licence") return licenceView(state);
  if (state.stage === "page") return pageView(state);
  return checklistView(state);
}

// ---- the documents ----
const answer = (state, key) => clean(state.answers?.[key]) || "Not decided yet";
const businessName = state => clean(state.name) || clean(state.answers?.name) || "My business";
const NOT_ADVICE = "This is general information to help you act. It is not legal, tax or financial advice. Rules and fees change, so confirm on the official pages before you pay or file.";

function planDocument(state) {
  const a = state.answers || {};
  const made = businessPlanDocument({
    business: `${businessName(state)}: ${clean(a.idea)}. First offer: ${clean(a.offer) || "not decided yet"}`,
    customers: clean(a.customers), channels: clean(a.selling), revenue: clean(a.offer),
    resources: [clean(a.money) ? `Starting money: ${clean(a.money)}` : "", clean(a.experience) ? `Skills and time: ${clean(a.experience)}` : ""].filter(Boolean).join(". "),
    partners: clean(a.owners)
  });
  if (!made) return null;
  const notes = clean(state.assessment) ? `\n\nKYRO'S HONEST LOOK AT THE IDEA (an AI's view: test it with real customers)\n${String(state.assessment).trim()}` : "";
  return { title: `Business plan: ${businessName(state)}`.slice(0, 120), content: `${made.content}\n\nWhere: ${placeWords(state)}${notes}`.slice(0, 12000) };
}

function listSources(sources) { return sources.map(source => `• ${source.name}: ${source.url}`).join("\n"); }

function filingPacket(state) {
  const view = registerView(state);
  const pack = packFor(state.place?.country);
  const content = [`REGISTRATION PACKET: ${businessName(state)}`, "",
    "YOUR DETAILS (check every line)", `Business name you want: ${businessName(state)}`, "Second and third name choices: ______________ , ______________", `What the business does: ${answer(state, "idea")}`, `First thing you sell: ${answer(state, "offer")}`, `Where: ${placeWords(state) || "Not decided yet"}`, `Owners: ${answer(state, "owners")}`, "Business address: ______________", "",
    "GATHER BEFORE YOU START", "• Two or three name choices", "• The business address", "• A short description of what you do", "• The owners' details and a photo ID for each owner (type ID numbers only on the official site)", "• A way to pay the official fee", "",
    "HOW TO REGISTER", pack ? view.text.split("\n\n").slice(1, -1).join("\n\n") : "Find your government's business registry and follow its steps.", "",
    "AFTER YOU FILE", "• Keep the certificate and receipt", "• Get your tax number", "• Get the licences and permits you need", "• Put renewal dates in your calendar", "",
    "OFFICIAL PAGES", view.sources.length ? listSources(view.sources) : "Search for your government's business registry.", "", NOT_ADVICE].join("\n");
  return { title: `Registration packet: ${businessName(state)}`.slice(0, 120), content };
}

function taxSheet(state) {
  const tax = taxView(state);
  const licence = licenceView(state);
  const pack = packFor(state.place?.country);
  const body = view => (pack ? view.text.split("\n\n").slice(1, -1).join("\n\n") : "Ask your government's tax office and local council what applies.");
  const sources = unique([...(tax.sources || []), ...(licence.sources || [])]);
  const content = [`TAX NUMBER AND LICENCES: ${businessName(state)}`, "", `Business: ${answer(state, "idea")}`, `Where: ${placeWords(state) || "Not decided yet"}`, "",
    "TAX NUMBER", body(tax), "", "LICENCES AND PERMITS", body(licence), "",
    "WRITE DOWN WHEN YOU HAVE THEM (keep this sheet private)", "Date I got my tax number: ______________", "Licence or permit: ______________  Renew by: ______________", "",
    "OFFICIAL PAGES", sources.length ? listSources(sources) : "Search for your government's tax office.", "", NOT_ADVICE].join("\n");
  return { title: `Tax and licences: ${businessName(state)}`.slice(0, 120), content };
}

function searchQuery(state) {
  return `Official free business support, local suppliers and permit requirements for this small business: ${clean(state.answers?.idea).slice(0, 120)}. Location: ${placeWords(state).slice(0, 80)}`;
}

module.exports = Object.freeze({ QUESTIONS, STAGES, STAGE_NAMES, OPENING, CHECKLIST, BUTTONS, buttons, doneFrom, jumpFrom, nextOpen, checklistView, stageView, planDocument, filingPacket, taxSheet, searchQuery, placeWords, businessName, stateLines });
