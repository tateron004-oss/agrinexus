"use strict";

// BUILD MY BUSINESS (owner, 29 November 2026): one conversation that takes a person from an idea to a launched business. Kyro asks one question at a time, gives an honest look at the idea, shows official help and money,
// writes the one-page plan, prepares the registration packet and the tax and licence sheet, can put an order page online, and keeps a launch checklist. Progress is saved to the person's own record after every turn, so
// "continue my business" picks it up another day. What each step says is in content.js; which words steer it is in public/kyro-build-business.js (shared with the page).
//
// The rules it keeps:
//  * nothing is filed, paid or sent; a web page goes online only after a yes to exactly that page, and never for a guest;
//  * no ID, tax, bank or card number is kept (long number runs are taken out of what is saved);
//  * facts about a country come from its pack of official pages; the AI model only gives opinions, names, page wording and translations, under rules that forbid inventing prices, laws or figures;
//  * a checked guide's question, a request that is plainly something else, or a lesson is left to the usual routes, and the journey stays open.
//
// createBuildBusiness({ records, model, pages, now }) -> { turn({ command, context }) -> plan | null }
const words = require("../../../public/kyro-build-business.js");
const content = require("./content.js");
const { placeFrom, packFor } = require("./countries/index.js");
const { stateFromText, stateEntityIntent } = require("../../knowledge/state-entities.js");
const { usSmallBusinessTopic } = require("../../knowledge/us-small-business.js");
const { africaTopic } = require("../../knowledge/africa-small-business.js");
const tutorMode = require("../../tutor/tutor.js");

const OPEN_MS = 45 * 60 * 1000;
const MAX_SESSIONS = 5000;
const MAX_CACHE = 1500;
const RECORD = Object.freeze({ type: "business-build-journey", workspace: userId => `business-build:${userId}` });
const LANGUAGES = Object.freeze({ en: "English", es: "Spanish", fr: "French", pt: "Portuguese", sw: "Kiswahili", ar: "Arabic", ha: "Hausa", yo: "Yoruba (with its tone marks)", ig: "Igbo (with its dots and tone marks)", am: "Amharic (in Ge'ez script)" });

const clean = value => String(value ?? "").replace(/\s+/g, " ").trim();
// an ID, tax, bank or card number said by mistake is never kept
const NUMBERS = /\b\d{3}[- ]\d{2}[- ]\d{4}\b|\b(?:\d[ -]?){12,19}\b|\b\d{9,}\b/g;
const scrub = value => { const text = clean(value).slice(0, 600); const out = text.replace(NUMBERS, "[number left out]"); return { text: out, removed: out !== text }; };
// A question rather than an answer. Answers often begin with the same words ("Will sell online", "What I sell is soap", "Where I live"), so these need the shape of a question.
const QUESTION = /[?؟]\s*$|^(?:(?:and|but|so|ok|okay)[, ]+)?(?:(?:what|where|when|which)(?! (?:i|we)\b)|how|why|explain|tell me|who (?:can|should|will|is|are|do|does)|(?:can|could|should|do|does|did|is|are|am|will|would) (?:i|you|we|it|there|they)\b)\b/i;
const NOT_SURE = /\b(?:i (?:do not|don'?t) know|not (?:really )?sure|no idea|i have no idea|help me (?:with this|choose|decide|think)|i(?:'m| am) (?:not sure|stuck)|can you suggest|suggest (?:something|ideas?))\b|\b(?:sijui|no (?:lo )?se|je ne (?:sais|suis) pas|nao sei|ban sani ba|amaghi m|n ko mo)\b|لا أعرف|لا اعرف|አላውቅም/i;
// ("I'm not sure" said on its own, not inside a longer answer such as "I'm not sure of the price yet but I will sell rice and beans")
const unsure = text => NOT_SURE.test(text) && text.split(" ").length <= 9;
const SUGGEST = /^(?:please )?(?:suggest(?: (?:some )?(?:names?|ideas?))?|give me (?:some )?(?:names?|ideas?)|you (?:choose|pick|suggest)|pendekeza|sugiere|suggere|sugira)[.!]*$/i;

const IDEA_RULES = "You are Kyro, helping someone start a small business. From what they told you, suggest exactly three small businesses they could start cheaply, each in one short sentence saying why it fits them. Invent no prices, statistics, laws or demand figures. Never suggest anything illegal, harmful or deceptive. Number them 1, 2, 3. Plain words, no markdown. End by asking which one they like, or to say their own.";
const ASSESS_RULES = "You are Kyro, helping someone start a small business. Give an honest look at their idea in under 130 words, in four short parts: what looks promising; the biggest risk; one cheap test to do this week before spending money; the main costs to price (name them, give no amounts they did not give). Do not flatter. Never invent prices, statistics, competitors, laws or demand. Plain words, no markdown. If the idea is illegal, harmful or deceptive, say you cannot help build it and why. You are not their lawyer or accountant.";
const ADVISE_RULES = "You are Kyro, helping someone build a small business, one step at a time. Answer their question in under 70 words, plainly. Use what they told you. Never invent fees, laws, deadlines, statistics, names of programmes or web addresses: when it depends on official rules, say to check the official site or ask them to say 'search for local help'. Never ask for ID, tax, bank or card numbers. No markdown. Do not claim you did anything.";
const NAME_RULES = "Suggest five short, easy to say business names for the business described. Plain list numbered 1 to 5, one per line, no explanations, no markdown. Do not use a well known brand. After the list add one sentence saying to check the name is free on the official registration site.";
const PAGE_RULES = "Write the words of a simple web page where customers can order from this small business. Reply with JSON only: {\"headline\": \"under 10 words\", \"text\": \"under 60 words\"}. Use only facts they gave: what is sold, where, and a price only if they gave one. No claims such as best, cheapest or trusted, no reviews, no promises they did not make, no ID or phone numbers.";

function fresh(lang) { return { v: 1, stage: "ask", step: 0, lang, answers: {}, place: { country: null, region: null }, name: "", assessment: "", done: {}, page: null, pending: null, sub: null, openUntil: 0, startedOn: new Date().toISOString().slice(0, 10) }; }
const started = state => Boolean(state && (Object.keys(state.answers || {}).length || state.stage !== "ask"));

function createBuildBusiness({ records = null, model = null, pages = null, now = Date.now, searchAvailable = true } = {}) {
  const sessions = new Map();
  const cache = new Map();
  const keyOf = command => (command?.tenantId && command?.actorId ? `${command.tenantId}:${command.actorId}` : "");
  const scopeOf = command => ({ tenantId: command.tenantId, userId: command.actorId });

  async function load(scope) {
    if (!records?.list) return null;
    const rows = await records.list({ tenantId: scope.tenantId, ownerId: scope.userId, workspaceId: RECORD.workspace(scope.userId), recordType: RECORD.type, limit: 1 }).catch(() => []);
    const data = rows && rows[0] && rows[0].data;
    return data && data.v === 1 ? JSON.parse(JSON.stringify(data)) : null;
  }
  async function save(scope, state) {
    if (!records?.upsertSingleton) return false;
    try {
      await records.upsertSingleton({ tenantId: scope.tenantId, ownerId: scope.userId, workspaceId: RECORD.workspace(scope.userId), recordType: RECORD.type, classification: "sensitive",
        data: state, provenance: { source: "kyro-build-my-business" }, actorId: scope.userId });
      return true;
    } catch { return false; }
  }

  // one tool-less model call; null when there is no model or it fails
  async function ask(command, instructions, goal, maxOutputTokens = 400) {
    if (typeof model?.respond !== "function") return null;
    const reply = await model.respond({ goal, instructions, maxOutputTokens, tenantId: command.tenantId, locale: command.locale, conversationHistory: [], memories: [], capabilities: [] }).catch(() => null);
    return typeof reply === "string" && reply.trim() ? reply.trim() : null;
  }
  const speakIn = lang => ` Write in ${LANGUAGES[lang] || "English"}.`;
  // Kyro's own sentences, in the person's language; English when a translation cannot be had. The same sentence is translated once.
  async function translate(command, text, lang, maxOutputTokens = 3000) {
    if (!text || lang === "en" || !LANGUAGES[lang]) return text;
    const key = `${lang}|${text}`;
    if (cache.has(key)) return cache.get(key);
    const out = await ask(command, `Translate the text in "question" from English into ${LANGUAGES[lang]}. Output only the translation. Keep every name, number, money amount, date, web address, bullet, check mark and line break, and the names Kyro and Koach Learn. Plain, warm, everyday words. Speak to the person the same polite way in every sentence (in Spanish "usted", in French "vous"). Words the person is told to say (such as next, back, stop, yes, save, search) are translated too.`, text, maxOutputTokens);
    if (!out) return text;
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(key, out);
    return out;
  }

  // a long document is translated a few paragraphs at a time, so nothing is cut off
  async function translateLong(command, text, lang) {
    if (lang === "en" || !LANGUAGES[lang]) return text;
    const parts = [];
    for (const block of String(text).split("\n\n")) {
      const last = parts.length - 1;
      if (last >= 0 && parts[last].length + block.length < 1500) parts[last] += `\n\n${block}`; else parts.push(block);
    }
    return (await Promise.all(parts.map(part => translate(command, part, lang)))).join("\n\n");
  }

  const facts = state => JSON.stringify({ ...state.answers, name: state.name || state.answers.name || "", country: packFor(state.place.country)?.name || state.answers.place || "" });

  // ---- the plan the planner returns ----
  // (lang: the card's own words and buttons follow the language of the journey, which can differ from the app's)
  const tutorOf = (state, active) => Object.freeze({ active, kind: "business", subject: "", lang: state.lang, turn: state.step + 1, step: state.stage === "ask" ? state.step + 1 : 0, total: content.QUESTIONS.length });
  const base = command => ({ goal: String(command.spokenText || command.text || "").trim() || "Build my business", riskTier: "low", clarification: null, planningAttempts: 0 });
  // body: text Kyro wrote in English (translated here); said: text already in the person's language (the model's), put first
  async function reply(command, state, { body = "", said = "", spoken = "", sources = [], buttons = [], active = true }) {
    const lang = state.lang;
    const translated = await translate(command, body, lang);
    const response = [said, translated].filter(Boolean).join("\n\n");
    const offers = [];
    // (the card always has its own "Pause for now" button, so pause is not offered a second time)
    for (const button of buttons.filter(item => item.id !== "build-pause")) offers.push({ id: button.id, label: await translate(command, button.label, lang, 100), command: button.command });
    const aloud = spoken ? [said, await translate(command, spoken, lang, 300)].filter(Boolean).join(" ") : "";
    return Object.freeze({ ...base(command), application: "conversation", steps: [], response, sourceRequired: false, modelAnswered: Boolean(said), tutor: tutorOf(state, active),
      ...(offers.length && active ? { offers } : {}), ...(sources.length ? { sources } : {}), ...(aloud ? { spoken: aloud } : {}) });
  }
  async function documentPlan(command, state, made, after) {
    const text = await translateLong(command, made.content, state.lang);
    return Object.freeze({ ...base(command), application: "documents", tutor: tutorOf(state, true), spoken: await translate(command, `I saved it. It is on your screen, with a download button. ${after}`, state.lang, 200),
      steps: [{ clientStepId: "build-business-document", title: "Save your business document", toolId: "documents.create", input: { title: made.title, content: text.slice(0, 12000), format: "docx", reopenAfterSave: true }, dependsOn: [], fallbackToolIds: [] }] });
  }

  // ---- views ----
  const questionAt = state => content.QUESTIONS[Math.min(state.step, content.QUESTIONS.length - 1)];
  const askView = (state, lead = "") => {
    const question = questionAt(state);
    const follow = state.sub === "region" ? "Which U.S. state?" : state.sub === "country" ? "Which country is that in?" : state.sub === "skills" ? "Tell me what you are good at, or what people ask you for help with." : "";
    // (a follow-up question carries its number too: said bare, "Which country is that in?" was answered by the voice instead of read aloud, live check of 29 November 2026)
    const text = `Question ${state.step + 1} of ${content.QUESTIONS.length}. ${follow || question.ask}`;
    return { body: [lead, text].filter(Boolean).join("\n\n"), buttons: content.buttons(...(state.step > 0 ? ["back", "pause"] : ["pause"])) };
  };
  async function view(command, state, lead = "") {
    if (state.stage === "ask") return reply(command, state, askView(state, lead));
    if (state.stage === "assess") return assessView(command, state, lead);
    const shown = content.stageView(state);
    state.focus = shown.item || null;
    return reply(command, state, { body: [lead, shown.text].filter(Boolean).join("\n\n"), spoken: shown.spoken ? [lead, shown.spoken].filter(Boolean).join(" ") : "", sources: shown.sources || [], buttons: shown.buttons });
  }
  async function assessView(command, state, lead = "") {
    if (!state.assessment) state.assessment = await ask(command, ASSESS_RULES + speakIn(state.lang), `What they told you: ${facts(state)}`, 500) || "";
    const body = [lead, state.assessment ? "My honest look at your idea:" : "I cannot give my look at your idea just now. Your answers are saved."].filter(Boolean).join("\n\n");
    const head = await translate(command, body, state.lang);
    const tail = await translate(command, "Ask me anything about this, or say next for the help and money you can use.", state.lang);
    const plan = await reply(command, state, { body: "", said: [head, state.assessment, tail].filter(Boolean).join("\n\n"), buttons: content.buttons("next", "back", "pause") });
    return plan;
  }

  // ---- the questions ----
  async function answerQuestion(command, state, said, control) {
    const question = questionAt(state);
    if (control === "page") return view(command, state, "We will make your page after these questions.");
    const advance = async (lead = "") => {
      state.sub = null;
      if (state.step + 1 < content.QUESTIONS.length) { state.step += 1; return view(command, state, lead); }
      state.stage = "assess"; state.assessment = "";
      return view(command, state, lead || "That is all my questions. Well done.");
    };
    if (control === "back") { if (state.sub) state.sub = null; else if (state.step > 0) state.step -= 1; return view(command, state); }
    if (control === "repeat" || control === "next" && !state.answers[question.id]) return view(command, state, control === "next" ? "I still need your answer to this one." : "");
    if (control === "next") return advance();
    if (control === "skip") return question.required ? view(command, state, "I need this one to help you properly.") : advance();
    const kept = scrub(said);
    const warning = kept.removed ? "I do not save ID, bank or card numbers, so I left that out." : "";

    if (question.id === "place") {
      const joined = state.sub ? `${state.answers.place || ""}, ${kept.text}`.replace(/^, /, "") : kept.text;
      const found = placeFrom(joined);
      if (state.sub === "region") {
        const region = stateFromText(kept.text) || stateFromText(`in ${kept.text.toUpperCase()}`);
        if (region) { state.place = { country: "us", region }; state.answers.place = joined; return advance(warning); }
        // asked once: carry on without the state rather than ask forever
        state.answers.place = joined; state.place = { country: "us", region: null }; return advance("I will use the national United States facts. You can say start over to change the state.");
      }
      if (QUESTION.test(said) && !found.country) return advise(command, state, said);
      if (found.country) {
        state.answers.place = joined; state.place = { country: found.country, region: found.state };
        if (found.country === "us" && !found.state) { state.sub = "region"; return view(command, state, warning); }
        return advance(warning);
      }
      if (unsure(said)) return view(command, state, question.help);
      state.answers.place = joined;
      if (state.sub !== "country") { state.sub = "country"; return view(command, state, warning); }
      state.place = { country: "other", region: null };
      return advance("I do not have checked official facts for that country yet, but I can still help you plan, and search the web for the official pages.");
    }

    if (SUGGEST.test(said) && question.id === "name") {
      const names = await ask(command, NAME_RULES + speakIn(state.lang), `The business: ${facts(state)}`, 250);
      return names ? reply(command, state, { said: names, body: "Say the name you like, or your own.", buttons: content.buttons("back", "pause") }) : view(command, state, "I cannot suggest names just now. Say a name you like, or say skip.");
    }
    if (question.id === "idea" && (state.sub === "skills" ? !SUGGEST.test(said) : unsure(said) || SUGGEST.test(said))) {
      if (state.sub !== "skills") { state.sub = "skills"; return view(command, state, "That is fine. We will find one together."); }
      const ideas = await ask(command, IDEA_RULES + speakIn(state.lang), `What they said they are good at: ${kept.text}`, 400);
      state.sub = "pick"; state.answers.skills = kept.text;
      return ideas ? reply(command, state, { said: ideas, buttons: content.buttons("pause") }) : view(command, state, question.help);
    }
    if (unsure(said)) return view(command, state, question.help);
    if (QUESTION.test(said) && control === null) return advise(command, state, said);
    // "number 2" after three ideas: the idea's own words
    if (question.id === "idea" && state.sub === "pick") {
      const pick = /^(?:number |the )?(1|2|3|one|two|three|first|second|third)(?: one)?[.!]*$/i.exec(said);
      if (pick) {
        const number = { one: 1, first: 1, two: 2, second: 2, three: 3, third: 3 }[pick[1].toLowerCase()] || Number(pick[1]);
        const line = state.ideas && state.ideas[number - 1];
        if (line) { state.answers.idea = line; return advance(); }
      }
    }
    state.answers[question.id] = kept.text;
    // (a speech-to-text comma inside the name would stop "the Sunny Plate page" being found by voice)
    if (question.id === "name") state.name = kept.text.replace(/^(?:call it|name it|let'?s call it|i(?:'ll| will) call it|it is|it'?s)\s+/i, "").replace(/[.!?]+$/, "").replace(/\s*,\s*/g, " ").slice(0, 60);
    return advance(warning);
  }

  async function advise(command, state, said) {
    const answer = await ask(command, ADVISE_RULES + speakIn(state.lang), `The step: ${content.STAGE_NAMES[state.stage]}. What they told you: ${facts(state)}. Their question: ${scrub(said).text}`, 300);
    const again = state.stage === "ask" ? askView(state).body : "Say next to carry on, back, or stop.";
    if (!answer) return reply(command, state, { body: `I cannot answer that just now.\n\n${again}`, buttons: content.buttons("next", "pause") });
    return reply(command, state, { said: answer, body: again, buttons: content.buttons(...(state.stage === "ask" ? ["pause"] : ["next", "back", "pause"])) });
  }

  // ---- the order page ----
  async function offerPage(command, context, state) {
    if (state.page?.link) return view(command, state);
    if (Array.isArray(context?.permissions) && context.permissions.includes("guest:restricted")) return reply(command, state, { body: "To put a page online, sign in with your own account first. Your answers are here. Say next for your checklist.", buttons: content.buttons("next", "pause") });
    if (!pages) return reply(command, state, { body: "I cannot put a page online here. Say next for your checklist.", buttons: content.buttons("next", "pause") });
    const raw = await ask(command, PAGE_RULES + speakIn(state.lang), `The business: ${facts(state)}`, 350);
    let made = null;
    try { made = JSON.parse(String(raw || "").replace(/^```(?:json)?|```$/g, "").trim()); } catch { made = null; }
    const headline = clean(made?.headline).slice(0, 120) || content.businessName(state);
    const text = clean(made?.text).slice(0, 600) || [clean(state.answers.offer), clean(state.answers.place)].filter(Boolean).join("\n");
    state.pending = { kind: "page", headline, text: text.replace(NUMBERS, "") };
    const intro = await translate(command, `Here is the page I would put online for ${content.businessName(state)}:`, state.lang);
    const rest = await translate(command, "Visitors can send their name, phone or email, and their order, which is saved in your business records. Anyone with the link can see the page. Should I put it online? Say yes or no.", state.lang);
    return reply(command, state, { said: `${intro}\n\n${state.pending.headline}\n${state.pending.text}\n\n${rest}`, buttons: content.buttons("yes", "no") });
  }
  async function publishPage(command, context, state) {
    const wanted = state.pending; state.pending = null;
    try {
      const made = await pages.publish(context, { businessName: content.businessName(state), headline: wanted.headline, body: wanted.text, lang: state.lang, timeZone: command.timeZone || context?.timeZone || "" });
      state.page = { slug: made.slug, link: made.link }; state.done.page = true;
      return view(command, state);
    } catch (error) {
      return reply(command, state, { body: `I could not put the page online, so nothing was published. ${error?.code === "build_pages_full" ? error.message : "Say make my page to try again, or next."}`, buttons: content.buttons("page", "next", "pause") });
    }
  }

  // ---- one turn inside the journey ----
  async function step(command, context, state, said) {
    const control = words.controlWord(said) || words.controlWord(clean(command.text));
    if (state.pending) {
      const pending = state.pending;
      if (pending.kind === "restart") {
        state.pending = null;
        if (control === "yes") { Object.assign(state, fresh(state.lang), { openUntil: state.openUntil }); return view(command, state, content.OPENING); }
        return view(command, state, "Okay, I kept everything.");
      }
      if (control === "yes") return publishPage(command, context, state);
      state.pending = null;
      if (control === "no" || control === "skip") return view(command, state, "Okay, I did not put it online.");
      if (control === "next") { state.stage = "launch"; return view(command, state, "I did not put it online."); }
    }
    if (control === "restart") { state.pending = { kind: "restart" }; return reply(command, state, { body: "Starting over clears your saved answers. Saved documents and web pages stay. Say yes to start over, or no.", buttons: content.buttons("yes", "no") }); }
    if (control === "checklist") { state.stage = "launch"; return view(command, state); }
    const done = content.doneFrom(said);
    if (done && state.stage !== "ask") { state.done[done] = true; state.stage = "launch"; return view(command, state, "Marked as done."); }
    const jump = content.jumpFrom(said);
    if (jump && (state.stage !== "ask" || Object.keys(state.answers).length >= 4)) { state.stage = jump; if (jump === "assess") state.assessment = state.assessment || ""; return view(command, state); }
    if (control === "page" && state.stage !== "ask") { state.stage = "page"; return offerPage(command, context, state); }
    if (state.stage === "ask") return answerQuestion(command, state, said, control);

    const index = content.STAGES.indexOf(state.stage);
    const go = target => { state.stage = target; return view(command, state); };
    if (control === "back") { if (index <= 1) { state.stage = "ask"; state.step = content.QUESTIONS.length - 1; return view(command, state); } return go(content.STAGES[index - 1]); }
    if (control === "repeat") return view(command, state);
    if (state.stage === "launch") {
      if (control === "yes" && state.focus) { state.done[state.focus] = true; return view(command, state, "Marked as done."); }
      if (control === "next" || control === "skip" || control === "no") {
        const following = content.nextOpen(state, state.focus);
        const shown = content.checklistView(state, following);
        state.focus = shown.item || null;
        return reply(command, state, { body: shown.text, spoken: shown.spoken, buttons: shown.buttons });
      }
      return advise(command, state, said);
    }
    if (state.stage === "page" && (control === "yes" || control === "save")) return offerPage(command, context, state);
    if (control === "next" || control === "skip" || control === "no" || (control === "yes" && state.stage !== "plan" && state.stage !== "register")) return go(content.STAGES[index + 1]);
    if (control === "save" || control === "yes") {
      if (state.stage === "plan") {
        const made = content.planDocument(state);
        if (!made) return reply(command, state, { body: "I need what your business is and who your customers are first. Say back until you reach those questions.", buttons: content.buttons("back", "pause") });
        state.done.plan = true;
        return documentPlan(command, state, made, "Say next to go on to registration.");
      }
      if (state.stage === "register") return documentPlan(command, state, content.filingPacket(state), "Say next for your tax number.");
      if (state.stage === "tax" || state.stage === "licence") return documentPlan(command, state, content.taxSheet(state), "Say next to carry on.");
      return view(command, state);
    }
    if (control === "search") {
      if (!searchAvailable) return advise(command, state, said);
      const query = content.searchQuery(state);
      return Object.freeze({ ...base(command), application: "live-knowledge", tutor: tutorOf(state, true), spoken: await translate(command, "I searched the web. Check each page before you trust it. Say next to carry on.", state.lang, 200),
        steps: [{ clientStepId: "build-business-search", title: "Search for local help", toolId: "knowledge.search", input: { query, requireCurrentSources: true }, dependsOn: [], fallbackToolIds: [] }] });
    }
    return advise(command, state, said);
  }

  // A real question that a checked guide answers ("how much does an LLC cost in Ohio?") stays the guide's.
  const guideQuestion = (said, context) => QUESTION.test(said) && Boolean(stateEntityIntent(said) || usSmallBusinessTopic(said) || africaTopic(said, { timeZone: context?.timeZone, country: context?.country }));

  async function turn({ command, context }) {
    if (context?.deterministicOnly === true) return null;
    const key = keyOf(command);
    // the person's own words (spokenText) are what is saved; the planner's cleaned form (command.text: no wake word or filler) is read for what they mean
    const said = clean(command?.spokenText || command?.text);
    const cleaned = clean(command?.text) || said;
    if (!key || !said || said.length > 900) return null;
    const request = words.buildRequest(cleaned) || words.buildRequest(said);
    let session = sessions.get(key) || null;
    if (session && now() > session.openUntil) { sessions.delete(key); session = null; }
    // the server was restarted while the journey was on the screen: the saved record says it was open
    if (!session && !request && context?.tutorLessonOpen === true) {
      const saved = await load(scopeOf(command));
      if (saved && saved.openUntil > now()) { session = saved; sessions.set(key, session); }
    }
    if (!session && !request) return null;
    if (session && !request) {
      // the card was closed: the journey is paused, and what is said now is not an answer to it
      if (context?.tutorLessonOpen === false) {
        const stopping = words.controlWord(cleaned) === "pause";
        await close(command, key, session);
        // (closing the card sends "stop": it is answered here, so it never goes on to the AI model)
        return stopping ? reply(command, session, { body: "Saved. Say continue my business any time to carry on.", active: false }) : null;
      }
      if (tutorMode.tutorRequest(cleaned)) { await close(command, key, session); return null; }
      if (words.isOtherRequest(cleaned) || guideQuestion(cleaned, context)) return null;
    }
    let state = session || await load(scopeOf(command));
    const locale = String(command?.locale || "en").toLowerCase().split(/[-_]/)[0];
    const lang = locale !== "en" && LANGUAGES[locale] ? locale : request && request.wordsLang !== "en" ? request.wordsLang : state?.lang && locale === "en" && !request ? state.lang : "en";

    if (!session) {
      const returning = started(state);
      if (!state) state = fresh(lang);
      state.lang = lang; state.pending = null;
      open(key, state);
      let plan;
      if (request.kind === "restart" && returning) plan = await step(command, context, state, "start over");
      else if (request.kind === "checklist" && returning) { state.stage = "launch"; plan = await view(command, state); }
      else if (returning) plan = await view(command, state, `Welcome back. We were working on ${content.STAGE_NAMES[state.stage]}${state.name ? ` for ${state.name}` : ""}.`);
      else plan = await view(command, state, content.OPENING);
      await save(scopeOf(command), state);
      return plan;
    }

    if (state.lang !== lang && locale !== "en") state.lang = lang;
    open(key, state);
    if (words.controlWord(said) === "pause" || words.controlWord(cleaned) === "pause") {
      await close(command, key, state);
      return reply(command, state, { body: "Saved. We will stop here. Say continue my business any time to carry on.", active: false });
    }
    let plan;
    if (request && request.kind === "restart") plan = await step(command, context, state, "start over");
    else if (request && request.kind === "checklist") { state.stage = "launch"; plan = await view(command, state); }
    else if (request) plan = await view(command, state);
    else plan = await step(command, context, state, said);
    if (state.sub === "pick" && plan?.response && !state.ideas?.length) state.ideas = String(plan.response).split("\n").map(line => /^\s*[1-3][.)]\s*(.+)$/.exec(line)?.[1]).filter(Boolean);
    await save(scopeOf(command), state);
    return plan;
  }

  function open(key, state) {
    state.openUntil = now() + OPEN_MS;
    if (!sessions.has(key) && sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    sessions.set(key, state);
  }
  async function close(command, key, state) {
    state.openUntil = 0; state.pending = null;
    sessions.delete(key);
    await save(scopeOf(command), state);
  }

  return Object.freeze({ turn, load, isOpen: command => { const session = sessions.get(keyOf(command)); return Boolean(session && now() <= session.openUntil); } });
}

module.exports = Object.freeze({ createBuildBusiness, scrub, LANGUAGES, RECORD, ASSESS_RULES, ADVISE_RULES });
