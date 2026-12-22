"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const matcher = require("../../public/kyro-koachlearn-courses.js");
const Screen = require("../../public/kyro-result-screen.js");
const kl = require("../../nexus/knowledge/koachlearn-courses.js");
const choice = require("../../nexus/knowledge/course-choice.js");
const career = require("../../nexus/knowledge/career-path.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");
const { fakeMemory } = require("./farmwork-fake.js");

// Skills for work (21 December 2026): a career path, skills proof and where to look for work with these skills. SKILLS ONLY: nothing here may promise a job or a placement (the owner's rule).
// All course names, certificate numbers and dates below are invented.
const LANGS = ["en", "es", "fr", "ar", "sw", "ha", "am", "yo", "ig", "pt"];
const every = [...new Set(Object.values(choice.COURSES).flatMap(set => [...set.start, ...set.next]))];
const coursesIn = lang => every.map((slug, i) => ({ i: 1000 + i, n: `Sample ${slug} (${lang})`, c: 46, s: "one thing, another thing", d: "", g: slug, o: {} }));
const catalog = () => kl.createKoachLearnCatalog({ fetchImpl: async url => {
  const file = String(url).split("/data/")[1];
  const lang = String(file).replace(".json", "");
  return { ok: true, status: 200, json: async () => (file === "meta.json" ? { counts: {}, categories: [] } : LANGS.includes(lang) ? coursesIn(lang) : []) };
} });
const ROWS = [
  { number: "zz11aa22", studentId: 7, courseName: "Invented Bookkeeping Course", completedAt: "2026-10-02T00:00:00Z" },
  { number: "yy33bb44", studentId: 7, courseName: "Invented Customer Care Course", completedAt: "2026-12-05T00:00:00Z" }
];
function setup(actor, locale = "en", { linked = false, rows = ROWS } = {}) {
  const planner = new OpenEndedPlanner({ model: { plan: async () => { throw new Error("no model"); }, respond: async () => null }, tools: { list: async () => [] }, applications: { list: () => [] },
    memory: Object.assign(fakeMemory(), { search: async () => [] }), koachLearn: catalog(),
    koachLearnSync: { configured: true, forStudent: async () => rows, certificates: async () => rows, byNumber: async () => null },
    automationRecords: { list: async () => (linked ? [{ data: { studentId: 7 } }] : []) } });
  return (text, context = {}) => planner.plan({ command: { text, tenantId: "career", actorId: actor, locale }, context: { timeZone: "UTC", ...context } });
}
const names = plan => Screen.buildModel({ ok: true, status: "completed", response: plan.response, screen: plan.screen }, { command: "x", lang: "en" }).items.map(item => item.name);

test("a person who lost work and needs new skills is asked the three questions kindly, and gets a skills path with its hours and no job promise", async () => {
  const ask = setup("worker");
  const first = await ask("I lost my job and need new skills");
  assert.equal(first.knowledge, "koachlearn-choose:question");
  assert.match(first.response, /^I am sorry things are changing\. I can help you build new skills\. I will ask 3 short questions/);
  assert.match(first.response, /I can't promise a job/);
  await ask("1"); await ask("1");
  const plan = await ask("3");
  assert.equal(plan.knowledge, "koachlearn-courses:found");
  assert.match(plan.response, /^Skills to build, in this order\. About 9 hours of lessons in all:/, "six courses of 90 minutes");
  assert.match(plan.response, /This builds skills\. I can't promise a job or place you in one\. To see where to look for work with these skills, say "find work with my skills"\./);
  assert.deepEqual(names(plan), ["1. Sample agri-post-harvest (en)", "2. Sample agri-cooperatives-markets (en)", "3. Sample agri-farm-finance (en)"], "a learner who wants to go further starts with the next steps");
  // the ordinary course questions are not changed
  const plain = setup("plain");
  const open = await plain("help me choose a course");
  assert.match(open.response, /^I will ask you 3 short questions to find the right courses for you\./);
  await plain("1"); await plain("1");
  assert.match((await plain("3")).response, /^Where I would start, for you:/);
});

test("the career path is the same in all ten languages: its own kind first line, the hours, and the skills-not-a-job line", async () => {
  for (const lang of LANGS) {
    const ask = setup(`career-${lang}`, lang);
    const first = await ask("I lost my job and need new skills");
    assert.equal(first.knowledge, "koachlearn-choose:question", lang);
    assert.ok(first.response.startsWith(career.textFor(lang, "intro")), lang);
    await ask("1"); await ask("1");
    const plan = await ask("1");
    assert.equal(plan.knowledge, "koachlearn-courses:found", lang);
    assert.ok(plan.response.startsWith(career.textFor(lang, "head", { hours: career.hoursText(lang, 6) })), lang);
    assert.ok(plan.response.includes(career.textFor(lang, "tail")), lang);
  }
});

test("the three requests are recognised in all ten languages, and the neighbouring requests are left alone", () => {
  const yes = {
    careerRequest: ["I lost my job and need new skills", "I was laid off, what can I learn?", "Help me change careers", "I need a new career", "What skills should I learn for a new job?", "What jobs can I train for?",
      "Perdí mi trabajo y quiero aprender nuevas habilidades", "Quiero cambiar de carrera", "J’ai perdu mon emploi, je veux apprendre de nouvelles compétences", "Je veux changer de carrière",
      "Perdi meu emprego e quero aprender novas habilidades", "Quero mudar de carreira", "Nimepoteza kazi, nataka kujifunza ujuzi mpya", "Nataka kubadilisha kazi", "Na rasa aiki, ina so in koyi sabbin fasahohi",
      "Mo padanu iṣẹ́, mo fẹ́ kọ́ ọgbọ́n tuntun", "Furu m ọrụ, achọrọ m ịmụta nka ọhụrụ", "فقدت عملي وأريد تعلم مهارات جديدة", "أريد تغيير المهنة", "ሥራዬን አጣሁ፣ አዲስ ክህሎት መማር እፈልጋለሁ", "ሙያ መቀየር እፈልጋለሁ"],
    skillsProofRequest: ["Show me my skills", "show my skills proof", "What can I show an employer?", "How can I prove my skills?", "Muéstrame mis habilidades", "Montre-moi mes compétences", "Mostre minhas habilidades",
      "Nionyeshe ujuzi wangu", "Nuna min fasahata", "Fi ogbon mi han mi", "Gosi m nka m", "اعرض لي مهاراتي", "ክህሎቴን አሳየኝ"],
    skillsWorkRequest: ["Find work with my skills", "Where can I look for work with what I learned?", "Find jobs using bookkeeping skills", "Busca trabajo con mis habilidades", "Trouve du travail avec mes compétences",
      "Procure trabalho com as minhas habilidades", "Tafuta kazi kwa ujuzi wangu", "Nemo aiki da fasahata", "Wa iṣẹ́ pẹ̀lú ọgbọ́n mi", "ابحث عن عمل بمهاراتي", "በክህሎቴ ሥራ ፈልግ"]
  };
  for (const [name, list] of Object.entries(yes)) for (const text of list) assert.ok(matcher[name](text), `${name}: ${text}`);
  const no = ["I lost my job", "I lost my job, what benefits can I get?", "Find me a course about farming", "Find jobs near me", "What are the prices?", "Show my blood pressure", "I need work", "My skills are weak at maths", "find jobs for farmers"];
  for (const name of Object.keys(yes)) for (const text of no) assert.equal(matcher[name](text), null, `${name}: ${text}`);
  assert.equal(matcher.skillsWorkRequest("Find jobs using bookkeeping skills").skill, "bookkeeping");
  // (a bare job search keeps its own honest answer: it is not taken here)
  assert.equal(matcher.skillsWorkRequest("find jobs near me"), null);
});

test("skills proof: a guest is asked to sign in, an unlinked learner for a certificate number, a linked one sees finished courses newest first with the plain note", async () => {
  const guest = await setup("g")("Show me my skills", { permissions: ["tasks:create", "guest:restricted"] });
  assert.equal(guest.knowledge, "koachlearn-skills:sign-up");
  assert.match(guest.response, /sign in or create your free account first/);
  const unlinked = await setup("u")("Show me my skills");
  assert.equal(unlinked.knowledge, "koachlearn-skills:ask");
  const linked = await setup("l", "en", { linked: true })("Show me my skills");
  assert.equal(linked.knowledge, "koachlearn-skills:shown");
  assert.match(linked.response, /^Here is what you have finished on Koach Learn:/);
  const customer = linked.response.indexOf("Invented Customer Care Course, finished 2026-12-05, certificate yy33bb44.");
  const books = linked.response.indexOf("Invented Bookkeeping Course, finished 2026-10-02, certificate zz11aa22.");
  assert.ok(customer > 0 && books > customer, "newest first");
  const more = await setup("l2", "en", { linked: true })("what can I show an employer");
  assert.equal(more.knowledge, "koachlearn-skills:shown");
  // (the note is its own piece, on the last page: "not a licence", "do not promise a job")
  assert.match(career.textFor("en", "proofNote"), /not a licence and they do not promise a job/);
  const none = await setup("n", "en", { linked: true, rows: [] })("show my skills");
  assert.equal(none.knowledge, "koachlearn-skills:none");
  assert.match(none.response, /do not see a finished course/);
});

test("where to look for work: real search links for the skills, the American Job Center finder only in the United States, and never a promise", async () => {
  const named = await setup("w1")("Find jobs using bookkeeping skills", { country: "United States" });
  assert.equal(named.knowledge, "koachlearn-skills:work");
  assert.match(named.response, /I do not search listings, and I can't promise a job\./);
  assert.match(named.response, /Your skills: bookkeeping\./);
  assert.equal(named.sources[0].url, "https://www.google.com/search?q=bookkeeping%20jobs%20near%20me&ibp=htl;jobs");
  assert.equal(named.sources[1].url, career.JOBS_US_URL);
  assert.doesNotMatch(named.response, /local employment office/, "the US answer points at the Job Center instead");
  const abroad = await setup("w2")("Find work with my skills", { country: "Nigeria" });
  assert.equal(abroad.sources.length, 2, "Nigeria: the search plus the government's own job site");
  assert.match(abroad.sources[0].url, /^https:\/\/www\.google\.com\/search\?q=entry%20level%20jobs%20near%20me/);
  assert.equal(abroad.sources[1].url, "https://nelex.gov.ng/jobs");
  assert.match(abroad.response, /local employment office/);
  const noService = await setup("w2b")("Find work with my skills", { country: "Mozambique" });
  assert.equal(noService.sources.length, 1, "a country with no checked service gets the search only");
  // a linked learner's most recent finished courses are the skills
  const linked = await setup("w3", "en", { linked: true })("Find work with my skills", { country: "Nigeria" });
  assert.match(linked.response, /Your skills: Invented Customer Care Course, Invented Bookkeeping Course\./);
  assert.equal(linked.sources.length, 3, "two skill searches plus the Nigerian government site");
  // a guest may use it (it is only links)
  const guest = await setup("w4")("Find work with my skills", { country: "Nigeria", permissions: ["tasks:create", "guest:restricted"] });
  assert.equal(guest.knowledge, "koachlearn-skills:work");
  // every language says it can't promise a job, and has every line
  const keys = Object.keys(career.TEXT.en);
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(career.TEXT[lang]), keys, lang);
    for (const key of keys) {
      const placeholders = (career.TEXT.en[key].match(/\{\w+\}/g) || []).sort().join();
      assert.equal((career.TEXT[lang][key].match(/\{\w+\}/g) || []).sort().join(), placeholders, `${lang}.${key}`);
    }
  }
});

test("the page takes the three requests itself when spoken, and a short answer to the career questions is the answer", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  const start = app.indexOf("function kyroKoachLearnQuestion(text)");
  const body = app.slice(start, start + 1800);
  for (const name of ["careerRequest", "skillsProofRequest", "skillsWorkRequest"]) assert.match(body, new RegExp(`klc\\.${name}\\(text\\)`), name);
  assert.match(app, /plan\?\.knowledge === "koachlearn-choose:question"/, "the career questions are answered by a short reply, as the course questions are");
});

test("a link from koachlearn.com (?career=<language>) opens Kyro as a guest in that language and starts the career path", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
  assert.match(app, /const career = params\.get\("career"\);/);
  assert.match(app, /if \(career !== null\) sessionStorage\.setItem\(KYRO_CHOOSE_LINK_KEY, "career"\);/);
  assert.match(app, /const asked = choose !== null \? choose : career !== null \? career : guest;/, "the language in the link is the language Kyro opens in");
  // (what the link says on the person's behalf is the request the planner turns into the career path, in the language the link chose)
  assert.ok(matcher.careerRequest("I lost my job and need new skills"));
});

test("country job links: Nigeria, Kenya, Ghana, South Africa and the 21 Dec batch get their government's own site, in every language, and only those two countries", () => {
  const ng = career.jobLinks({ skills: ["bookkeeping"], country: "Nigeria", lang: "en" });
  assert.equal(ng.length, 2);
  assert.equal(ng[1].url, "https://nelex.gov.ng/jobs");
  const ke = career.jobLinks({ skills: [], country: "Kenya", lang: "sw" });
  assert.equal(ke[ke.length - 1].url, "https://neaims.go.ke/");
  assert.match(ke[ke.length - 1].name, /Mamlaka ya Taifa ya Ajira ya Kenya/);
  for (const lang of ["en", "es", "fr", "ar", "sw", "ha", "am", "yo", "ig", "pt"]) {
    for (const country of ["Nigeria", "Kenya", "Ghana", "South Africa", "Tanzania", "Uganda", "Ethiopia", "Rwanda", "DR Congo", "Cameroon", "Côte d'Ivoire", "Angola", "Zambia", "Zimbabwe", "Egypt", "Senegal", "Malawi"]) {
      const last = career.jobLinks({ country, lang }).pop();
      assert.ok(last.name && last.name.length > 10, `${country} ${lang} has a name`);
      assert.match(last.url, /^https:\/\//);
    }
  }
  assert.equal(career.jobLinks({ country: "Mozambique" }).length, 1);
  assert.equal(career.jobLinks({ country: "Ghana" }).pop().url, "https://www.glmis.gov.gh/Jobs/Joblistings");
  assert.equal(career.jobLinks({ country: "South Africa", lang: "fr" }).pop().url, "https://essa.labour.gov.za/EssaOnline/WebBeans/");
  assert.equal(career.jobLinks({ country: "rsa" }).length, 2);
  assert.equal(career.jobLinks({ country: "" }).length, 1);
  assert.equal(career.jobLinks({ country: "United States" }).length, 2, "the US keeps only its own finder");
  // the 21 Dec batch: exact addresses, and the spellings people and accounts use
  const expected = { Tanzania: "https://portal.ajira.go.tz/", Uganda: "https://vacancies.psc.go.ug/", Ethiopia: "https://lmis.gov.et/", Rwanda: "https://recruitment.mifotra.gov.rw/", "Democratic Republic of the Congo": "https://onem.cd/demandeurs-demploi/offres-demploi", "DRC": "https://onem.cd/demandeurs-demploi/offres-demploi", Cameroun: "https://fnecm.org/offres", "Ivory Coast": "https://agenceemploijeunes.ci/offres-emploi", Angola: "https://www.inefop.gov.ao/", Zimbabwe: "https://erecruitment.psc.gov.zw/", Zambia: "https://lmis.grz.gov.zm/" };
  for (const [country, url] of Object.entries(expected)) assert.equal(career.jobLinks({ country }).pop().url, url, country);
  assert.equal(career.jobLinks({ country: "Rwanda", lang: "fr" }).pop().name, "Rwanda: portail des emplois publics (MIFOTRA)");
  assert.equal(career.jobLinks({ country: "Tanzania", lang: "en" }).pop().name, "Tanzania: government jobs portal (Ajira)", "named as government jobs, so nobody expects the whole job market");
  // countries whose official site could not be confirmed (or whose certificate is not trusted) get the search only; bare "Congo" is ambiguous
  for (const country of ["Morocco", "Mozambique", "Congo", "Republic of the Congo"]) assert.equal(career.jobLinks({ country }).length, 1, `${country} has no checked service`);
  assert.equal(career.jobLinks({ country: "Zimbabwe", lang: "en" }).pop().name, "Zimbabwe: government jobs portal (PSC)");
  assert.equal(career.jobLinks({ country: "Zambia", lang: "en" }).pop().name, "Zambia: labour market information site (LMIS)", "named for what it is, not as a job board");
  assert.match(career.jobLinks({ country: "Egypt", lang: "en" }).pop().url, /^https:\/\/www\.labour\.gov\.eg\/en\//);
  assert.match(career.jobLinks({ country: "Egypt", lang: "ar" }).pop().url, /^https:\/\/www\.labour\.gov\.eg\/ar\//, "Arabic readers get the Arabic page");
  assert.equal(career.jobLinks({ country: "EG", lang: "fr" }).pop().name, "Égypte: service public de l'emploi (labour.gov.eg)");
  assert.equal(career.jobLinks({ country: "Senegal", lang: "fr" }).pop().url, "https://emploijeunes.sn/");
  assert.equal(career.jobLinks({ country: "Sénégal", lang: "fr" }).pop().name, "Sénégal: agence emploi jeunes (ANPEJ)");
  assert.equal(career.jobLinks({ country: "Malawi", lang: "en" }).pop().url, "https://dhrmd.gov.mw/");
  assert.equal(career.jobLinks({ country: "Malawi", lang: "en" }).pop().name, "Malawi: government jobs portal (DHRMD)");
  // the dead-certificate site is never offered
  assert.ok(!career.COUNTRY_SERVICES.some(service => /nde\.gov\.ng/.test(service.url)));
});
