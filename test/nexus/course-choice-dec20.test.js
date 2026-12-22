"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const matcher = require("../../public/kyro-koachlearn-courses.js");
const Screen = require("../../public/kyro-result-screen.js");
const kl = require("../../nexus/knowledge/koachlearn-courses.js");
const choice = require("../../nexus/knowledge/course-choice.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");
const { fakeMemory } = require("./farmwork-fake.js");

// A tester (20 December 2026): "if he doesn't know what course to take, how does he choose? Especially a farmer or a low learner." Kyro asks three short questions (work, reading, studied before) and says where to start.
// All course names below are invented; the courses are found by their language-neutral names.
const LANGS = ["en", "es", "fr", "ar", "sw", "ha", "am", "yo", "ig", "pt"];
const every = [...new Set(Object.values(choice.COURSES).flatMap(set => [...set.start, ...set.next]))];
const coursesIn = lang => every.map((slug, i) => ({ i: 1000 + i, n: `Sample ${slug} (${lang})`, c: 46, s: "one thing, another thing", d: "", g: slug, o: {} }));
const catalog = () => kl.createKoachLearnCatalog({ fetchImpl: async url => {
  const file = String(url).split("/data/")[1];
  const lang = String(file).replace(".json", "");
  return { ok: true, status: 200, json: async () => (file === "meta.json" ? { counts: {}, categories: [] } : LANGS.includes(lang) ? coursesIn(lang) : []) };
} });
function setup(actor, locale = "en") {
  const planner = new OpenEndedPlanner({ model: { plan: async () => { throw new Error("no model"); }, respond: async () => null }, tools: { list: async () => [] }, applications: { list: () => [] },
    memory: Object.assign(fakeMemory(), { search: async () => [] }), koachLearn: catalog() });
  return (text, context = {}) => planner.plan({ command: { text, tenantId: "choose", actorId: actor, locale }, context: { timeZone: "UTC", ...context } });
}
const names = plan => Screen.buildModel({ ok: true, status: "completed", response: plan.response, screen: plan.screen }, { command: "x", lang: "en" }).items.map(item => item.name);

test("a farmer who does not know what to take is asked three short questions, then told where to start", async () => {
  const ask = setup("farmer");
  const first = await ask("I don't know what course to take");
  assert.equal(first.knowledge, "koachlearn-choose:question");
  assert.match(first.response, /3 short questions/);
  assert.equal(first.screen.items.length, 6, "six kinds of work, each a button");
  assert.deepEqual(first.screen.items.map(item => item.command), ["1", "2", "3", "4", "5", "6"]);
  assert.match(first.screen.title, /\(1 of 3\)/);
  const second = await ask("farming");
  assert.match(second.screen.title, /reading easy/);
  assert.equal(second.screen.items.length, 3);
  const third = await ask("3");
  assert.match(third.screen.title, /studied this before/);
  const plan = await ask("1");
  assert.equal(plan.knowledge, "koachlearn-courses:found");
  assert.deepEqual(names(plan), ["1. Sample agri-soil-health (en)", "2. Sample agri-staple-crop-husbandry (en)", "3. Sample agri-livestock-health (en)"]);
  assert.match(plan.response, /^Where I would start, for you:/);
  assert.match(plan.response, /teach each course by voice/, "said to a person who would rather listen");
  assert.deepEqual(plan.offers.map(offer => offer.command), ["more"]);
  const more = await ask("more");
  assert.deepEqual(names(more), ["1. Sample agri-post-harvest (en)", "2. Sample agri-cooperatives-markets (en)", "3. Sample agri-farm-finance (en)"]);
  assert.doesNotMatch(more.response, /by voice/, "said once, with the first three");
  const picked = await ask("number two");
  assert.equal(picked.knowledge, "koachlearn-courses:pick");
  assert.match(picked.screen.headline, /agri-cooperatives-markets/);
});

test("a person who reads easily and wants to go further starts with the next steps, and is not told about voice", async () => {
  const ask = setup("leader");
  await ask("Help me choose a course");
  await ask("4");
  await ask("1");
  const plan = await ask("3");
  assert.deepEqual(names(plan), ["1. Sample lead-inclusive-teams (en)", "2. Sample lead-change-management (en)", "3. Sample nonprofit-board-governance (en)"]);
  assert.doesNotMatch(plan.response, /by voice/);
});

test("every kind of work has six courses, and each works through the questions", async () => {
  for (const [index, work] of choice.WORK.entries()) {
    const ask = setup(`work-${work}`);
    await ask("which course is right for me?");
    await ask(String(index + 1));
    await ask("2");
    const plan = await ask("1");
    assert.equal(names(plan).length, 3, work);
    const more = await ask("more");
    assert.equal(names(more).length, Math.min(3, choice.COURSES[work].start.length + choice.COURSES[work].next.length - 3), work);
    assert.deepEqual(choice.courseIds({ work, level: 1 }).slice(0, 3), choice.COURSES[work].start, work);
  }
});

test("the questions, the choices and the plan are in all ten languages", async () => {
  for (const lang of LANGS) {
    const words = choice.TEXT[lang];
    assert.ok(words, lang);
    for (const key of ["intro", "step", "hint", "head", "tail", "stopped", "unavailable"]) assert.ok(words[key] && words[key].length > 3, `${lang}.${key}`);
    assert.equal(words.q1.length, 7, `${lang} q1`);
    assert.equal(words.q2.length, 4, `${lang} q2`);
    assert.equal(words.q3.length, 4, `${lang} q3`);
    const ask = setup(`lang-${lang}`, lang);
    const phrase = { en: "Help me choose a course", es: "Ayúdame a elegir un curso", fr: "Aide-moi à choisir un cours", ar: "ساعدني في اختيار دورة", sw: "Nisaidie kuchagua kozi", ha: "Taimaka min in zaɓi kwas", am: "ኮርስ እንድመርጥ እርዳኝ", yo: "Ràn mí lọ́wọ́ láti yan ẹ̀kọ́", ig: "Nyere m aka ịhọrọ ọmụmụ ihe", pt: "Me ajude a escolher um curso" }[lang];
    const first = await ask(phrase);
    assert.equal(first.knowledge, "koachlearn-choose:question", lang);
    assert.equal(first.responseLanguage, lang);
    assert.equal(first.screen.title, `${words.q1[0]} ${words.step.replace("{n}", 1)}`);
    assert.deepEqual(first.screen.items.map(item => item.name), words.q1.slice(1).map((name, i) => `${i + 1}. ${name}`));
    await ask("1");
    await ask("1");
    const plan = await ask("1");
    assert.equal(plan.responseLanguage, lang);
    assert.ok(plan.response.startsWith(words.head), `${lang}: ${plan.response.slice(0, 40)}`);
    assert.match(names(plan)[0], new RegExp(`\\(${lang}\\)`), `${lang}: the courses are the ones in that language`);
  }
});

test("the work can be said in words in every language, and the numbers in any of them", () => {
  const said = { farm: ["I am a farmer", "Soy agricultor", "Je suis paysan", "Eu tenho uma lavoura", "Mimi ni mkulima", "Ni manomi ne", "Ina noma", "Agbe ni mi", "Ọrụ ugbo", "أنا مزارع", "ገበሬ ነኝ"],
    biz: ["I have a shop", "Tengo una tienda", "J'ai une boutique", "Tenho uma loja", "Nina duka", "Ina kasuwanci", "Mo ní ṣọ́ọ̀bù okoowo", "Azụmahịa", "عندي محل", "የራሴ ንግድ"],
    job: ["I need a job", "Busco empleo", "Je cherche un emploi", "Procuro emprego", "Natafuta kazi", "Ina neman aiki", "وظيفة", "ሥራ እፈልጋለሁ"],
    lead: ["I lead a church", "Dirijo un equipo", "Je dirige une équipe", "Lidero uma equipe", "Naongoza kikundi", "Ina jagorantar ƙungiya", "فريق", "ቡድን"],
    tech: ["my phone", "Quiero usar el teléfono", "mon téléphone", "meu telefone", "simu yangu", "waya", "kọ̀ǹpútà", "ekwentị", "الهاتف", "ስልክ"],
    youth: ["I am a student", "Soy estudiante", "Je suis étudiant", "Sou estudante", "Mimi ni mwanafunzi", "dalibi ne", "ile-iwe", "nwata", "طالب", "ተማሪ"] };
  for (const [work, list] of Object.entries(said)) for (const text of list) assert.equal(choice.readWork(text), work, text);
  for (const [text, number] of [["1", 1], ["number 3", 3], ["tres", 3], ["tatu", 3], ["ثلاثة", 3], ["٤", 4], ["ስድስት", 6], ["mefa", 6], ["five", 5]]) assert.equal(matcher.chooseAnswer(text), number, text);
  assert.equal(choice.readNumber(2, "4"), null, "question 2 has three choices");
  assert.equal(choice.readNumber(1, "6"), 6);
  assert.equal(choice.readWork("the weather"), null);
});

test("\"help me choose\" is recognised in all ten languages, and a search for a topic is left to the search", () => {
  const yes = ["Help me choose a course", "I don't know what course to take", "Which course is right for me?", "What should I learn", "Where do I start", "Kyro, please help me choose a course.",
    "Ayúdame a elegir un curso", "¿Qué curso debo tomar?", "No sé qué curso tomar", "Aide-moi à choisir un cours", "Quel cours dois-je suivre ?", "Je ne sais pas quel cours suivre", "Me ajude a escolher um curso", "Qual curso devo fazer?", "Não sei qual curso fazer",
    "Nisaidie kuchagua kozi", "Sijui kozi gani nisome", "Taimaka min in zaɓi kwas", "Wane kwas zan yi?", "Ràn mí lọ́wọ́ láti yan ẹ̀kọ́", "Mi ò mọ ẹ̀kọ́ wo ni mo yẹ kí n kọ́", "Nyere m aka ịhọrọ ọmụmụ ihe", "Amaghị m ọmụmụ ihe m ga-amụ",
    "ساعدني في اختيار دورة", "لا أعرف أي دورة أختار", "ኮርስ እንድመርጥ እርዳኝ", "የትኛውን ኮርስ ልውሰድ?"];
  for (const text of yes) assert.ok(matcher.chooseRequest(text), text);
  const no = ["Find me a course about farming", "what should I study for my exam", "Show me Hausa courses", "I want a course on small business", "Búscame un curso sobre agricultura", "Nataka kozi za kilimo", "Nipe kozi kuhusu biashara",
    "continue my course", "What courses are there", "ابحث لي عن دورة عن الزراعة", "Trouve-moi un cours sur la cuisine", "Procure um curso sobre finanças"];
  for (const text of no) assert.equal(matcher.chooseRequest(text), null, text);
  assert.equal(matcher.chooseRequest("Find me a course about farming".repeat(1)), null);
});

test("something else said between the questions ends them, \"stop\" says so, and a long sentence is a new request", async () => {
  const ask = setup("wander");
  await ask("Help me choose a course");
  const again = await ask("hmm");
  assert.equal(again.knowledge, "koachlearn-choose:question");
  assert.match(again.response, /Please say or tap a number from 1 to 6/);
  const gone = await ask("hmm").catch(() => null);
  assert.notEqual(gone?.knowledge, "koachlearn-choose:question", "the second miss ends the questions");
  const ask2 = setup("stopper");
  await ask2("Help me choose a course");
  await ask2("1");
  const stopped = await ask2("stop");
  assert.equal(stopped.knowledge, "koachlearn-choose:stopped");
  assert.match(stopped.response, /help me choose a course/);
  const ask3 = setup("longer");
  await ask3("Help me choose a course");
  const other = await ask3("Find me a course about farming please quickly").catch(() => null);
  assert.match(other?.knowledge || "", /^koachlearn-courses:/, "taken as the course search it is");
  const spoken = setup("spoken");
  await spoken("Help me choose a course");
  await spoken("what is the weather", { deterministicOnly: true }).catch(() => null);
  const kept = await spoken("farming");
  assert.equal(kept.knowledge, "koachlearn-choose:question", "the spoken-only route leaves the questions alone");
});

test("the page takes the questions and their answers, and a link from the course pages opens Kyro as a guest with no login screen", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  assert.match(app, /function kyroChooseAnswer\(text\)/);
  assert.match(app, /klc\.courseRequest\(text\) \|\| \(typeof klc\.chooseRequest === "function" && klc\.chooseRequest\(text\)\)/, "taken with the course finder");
  assert.match(app, /\|\| kyroChooseAnswer\(text\)\)/, "and the answers while a question is on the screen");
  assert.match(app, /kyroChooseAt = result\.plan\?\.knowledge === "koachlearn-choose:question"/);
  assert.match(app, /KYRO_CHOOSE_LINK_KEY = "kyroChooseLink"/);
  assert.match(app, /params\.get\("choose"\)/);
  assert.match(app, /params\.get\("guest"\)/, "a plain \"Talk with Kyro\" link opens a guest without starting the questions");
  assert.match(app, /sessionStorage\.getItem\(KYRO_GUEST_LINK_KEY\)\) void startGuestUserSession/);
  assert.match(app, /startGuestUserSession\(\{ automatic: true \}\)/);
  assert.match(app, /const opening = chooseLink === "career" \? "I lost my job and need new skills" : "Help me choose a course";/);
  assert.match(app, /handleNexusUnifiedBrainRuntimeCommand\(opening, \{ source: "typed", kyroDirect: true \}\)/);
  // (a typed name is still asked for on the login screen itself)
  assert.match(app, /Please type your name so Nexus can greet you\./);
  assert.match(app, /const automatic = options && options\.automatic === true;/);
  // (the study link still waits for a sign-in)
  assert.match(app, /Study course \$\{slug\} \$\{lang\}/);
});

test("the course pages on koachlearn.com offer \"not sure which course?\" in all ten languages, and it opens Kyro in that language", () => {
  const site = path.join(__dirname, "../../koachlearn-catalog/site");
  const window = {};
  new Function("window", fs.readFileSync(path.join(site, "i18n.js"), "utf8"))(window);
  for (const lang of LANGS) assert.ok(window.KL_TEXT[lang].pick && window.KL_TEXT[lang].pick.length > 10, lang);
  assert.match(fs.readFileSync(path.join(site, "index.html"), "utf8"), /<a id="pick" class="pick"/);
  const app = fs.readFileSync(path.join(site, "app.js"), "utf8");
  assert.match(app, /\$\("pick"\)\.href = `\$\{KYRO\}\?choose=\$\{state\.lang\}`/);
  assert.match(app, /\?study=\$\{state\.lang\}/, "\"Study with Kyro\" is unchanged");
});

// 22 December 2026: the courses a new learner starts with are ONE list for the whole of Koach Learn (koachlearn-catalog site/starters.json). The quiz reads it; its own list is the fallback.
// (invented course names throughout)
test("the shared starting list is checked: a good one is used, anything wrong for a kind of work falls back to the quiz's own", () => {
  const own = choice.startersFrom(null);
  for (const work of choice.WORK) assert.deepEqual(own[work], choice.COURSES[work].start, `${work} falls back to its own list`);
  const shared = choice.startersFrom({ start: { farm: ["sample-new-farm", "agri-soil-health", "sample-new-farm", "a-third", "a-fourth"], biz: "not a list", job: [], lead: ["Bad Name!", 7, null, "../x"], tech: ["sample-tech-one"] } });
  assert.deepEqual(shared.farm, ["sample-new-farm", "agri-soil-health", "a-third"], "no repeats, at most three");
  assert.deepEqual(shared.biz, choice.COURSES.biz.start, "not a list: its own");
  assert.deepEqual(shared.job, choice.COURSES.job.start, "empty: its own");
  assert.deepEqual(shared.lead, choice.COURSES.lead.start, "only bad names: its own");
  assert.deepEqual(shared.tech, ["sample-tech-one"]);
  assert.deepEqual(shared.youth, choice.COURSES.youth.start, "missing: its own");
  assert.deepEqual(choice.courseIds({ work: "farm", level: 1 }, { start: { farm: ["sample-new-farm"] } }).slice(0, 2), ["sample-new-farm", choice.COURSES.farm.next[0]]);
  assert.deepEqual(choice.courseIds({ work: "farm", level: 1 }).slice(0, 3), choice.COURSES.farm.start, "no shared list: its own");
});

function catalogWith(startersAnswer) {
  const extra = lang => ({ i: 5000, n: `Sample sample-new-farm (${lang})`, c: 46, s: "one thing", d: "", g: "sample-new-farm", o: {} });
  return kl.createKoachLearnCatalog({ fetchImpl: async url => {
    if (String(url).endsWith("/starters.json")) return startersAnswer;
    const file = String(url).split("/data/")[1]; const lang = String(file).replace(".json", "");
    return { ok: true, status: 200, json: async () => (file === "meta.json" ? { counts: {}, categories: [] } : LANGS.includes(lang) ? [...coursesIn(lang), extra(lang)] : []) };
  } });
}
async function askFarm(actor, catalogue) {
  const planner = new OpenEndedPlanner({ model: { plan: async () => { throw new Error("no model"); }, respond: async () => null }, tools: { list: async () => [] },
    memory: Object.assign(fakeMemory(), { search: async () => [] }), koachLearn: catalogue });
  const ask = text => planner.plan({ command: { text, tenantId: "choose", actorId: actor, locale: "en" }, context: { timeZone: "UTC" } });
  await ask("I don't know what course to take"); await ask("farming"); await ask("2");
  return names(await ask("1"));
}

test("the quiz starts a farmer on the shared list when the catalogue has one, and on its own list when it has not", async () => {
  const shared = await askFarm("shared-list", catalogWith({ ok: true, status: 200, json: async () => ({ start: { farm: ["sample-new-farm", "agri-soil-health", "agri-livestock-health"] } }) }));
  assert.deepEqual(shared, ["1. Sample sample-new-farm (en)", "2. Sample agri-soil-health (en)", "3. Sample agri-livestock-health (en)"], "the shared list, in its order");
  const down = await askFarm("list-down", catalogWith({ ok: false, status: 503, json: async () => ({}) }));
  assert.deepEqual(down, ["1. Sample agri-soil-health (en)", "2. Sample agri-staple-crop-husbandry (en)", "3. Sample agri-livestock-health (en)"], "the catalogue did not answer: its own list");
  const wrong = await askFarm("list-wrong", catalogWith({ ok: true, status: 200, json: async () => ["not", "an", "object"] }));
  assert.deepEqual(wrong, down, "a list of the wrong shape is ignored");
});

test("the catalogue reader hands the shared list over as read, and keeps the last good copy when a refresh fails", async () => {
  let answer = { ok: true, status: 200, json: async () => ({ start: { farm: ["sample-new-farm"] } }) }; let clock = 0;
  const reader = kl.createKoachLearnCatalog({ now: () => clock, ttlMs: 1000, fetchImpl: async url => { assert.match(String(url), /\/starters\.json$/); return answer; } });
  assert.deepEqual((await reader.starters()).start.farm, ["sample-new-farm"]);
  answer = { ok: false, status: 500, json: async () => ({}) }; clock = 5000;
  assert.deepEqual((await reader.starters()).start.farm, ["sample-new-farm"], "the last good copy");
});
