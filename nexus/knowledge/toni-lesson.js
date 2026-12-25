"use strict";

// Toni's lesson screen (owner, 24 December 2026: "Toni is just talking and not speaking to whats on the screen"; "the student has to be able to ask toni or stop her when they dont
// understand. Toni should be able to pick the lesson up afterwards and continue the lessons"; "people are going to be on their phones").
// One slide at a time, as real text: the same words that are on the course's own lesson video (scripts/koachlearn-courses). Toni says that slide's lines, then explains that slide and
// nothing else. Each line is a short recording made once and kept, so it plays smoothly on a phone and the line being said can be lit up. The microphone is only open while the learner
// is asking, so she is never cut off by her own voice.
// Who may study, and where each learner is, are the spoken tutor's own rules and record (nexus/brain/planner.js lessonAccess, koachlearn-study.js).
//
//   createToniLesson({ planner, records, voice: { say(lang, text), hear({ audioBase64, mimeType, language }) }, insights, coursesDir, notesDir })
//     .handle({ method, route, query, body, context }) -> { status, json } | { status, audio }

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const study = require("./koachlearn-study.js");
const courseBillingText = require("../billing/course-billing-text.js");

const TEACHER = "Toni";
const COURSES_DIR = path.join(__dirname, "..", "..", "scripts", "koachlearn-courses");
const LANGS = ["en", "es", "fr", "ar", "sw", "ha", "am", "yo", "ig", "pt"];
// The headings the course videos put on their slides (scripts/koachlearn-export.js LABELS).
const HEADINGS = Object.freeze({
  en: ["Goal:", "Try it now", "You can now"], es: ["Objetivo:", "Pruébalo ahora", "Ahora puedes"], fr: ["Objectif :", "Essayez maintenant", "Vous savez maintenant"], ar: ["الهدف:", "جرّب الآن", "يمكنك الآن"],
  sw: ["Lengo:", "Jaribu sasa", "Sasa unaweza"], ha: ["Manufa:", "Gwada yanzu", "Yanzu za ku iya"], am: ["ግብ:", "አሁን ይሞክሩ", "አሁን", " ይችላሉ።"], yo: ["Àfojúsùn:", "Gbìyànjú báyìí", "Báyìí o lè"],
  ig: ["Ebumnuche:", "Nwaa ugbu a", "Ugbu a ị nwere ike"], pt: ["Objetivo:", "Experimente agora", "Agora você consegue"]
});
const norm = value => String(value || "").normalize("NFC").replace(/\s+/g, " ").trim();

// What a teacher says between the slides: checking understanding, waiting, praising, correcting gently. Ours, word for word (machine-drafted outside English, like the courses).
const PHRASES = Object.freeze({
  en: { checkin: "Does that make sense? Ask me anything, or say go on.", helped: "Did that help? Say go on when you are ready.", wait: "Take your time. Say go on when you are ready.", resume: "Good. Let's go on.", praise: "Well done!", gentle: "Not quite, and that is okay.", guess: "Have a guess. It is okay to be wrong, and I will explain it.", quiz: "Tell me your answer.", missed: "Sorry, I did not catch that. Please say it again." },
  es: { checkin: "¿Se entiende? Pregúntame lo que quieras, o di sigue.", helped: "¿Te ayudó? Di sigue cuando quieras.", wait: "Tómate tu tiempo. Di sigue cuando quieras.", resume: "Muy bien. Sigamos.", praise: "¡Muy bien!", gentle: "Casi. No pasa nada.", guess: "Intenta adivinar. No pasa nada si fallas, yo te lo explico.", quiz: "Dime tu respuesta.", missed: "Perdón, no te escuché bien. Dilo otra vez." },
  fr: { checkin: "Est-ce que c'est clair ? Posez-moi une question, ou dites continue.", helped: "Est-ce que cela vous aide ? Dites continue quand vous voulez.", wait: "Prenez votre temps. Dites continue quand vous voulez.", resume: "Très bien. Continuons.", praise: "Bravo !", gentle: "Pas tout à fait, et ce n'est pas grave.", guess: "Essayez de deviner. Ce n'est pas grave de se tromper, je vous expliquerai.", quiz: "Dites-moi votre réponse.", missed: "Pardon, je n'ai pas bien entendu. Répétez, s'il vous plaît." },
  pt: { checkin: "Fez sentido? Pergunte o que quiser, ou diga continue.", helped: "Isso ajudou? Diga continue quando quiser.", wait: "Sem pressa. Diga continue quando quiser.", resume: "Muito bem. Vamos continuar.", praise: "Muito bem!", gentle: "Quase. Não tem problema.", guess: "Tente adivinhar. Pode errar, que eu explico.", quiz: "Diga a sua resposta.", missed: "Desculpe, não ouvi bem. Pode repetir?" },
  sw: { checkin: "Umeelewa? Niulize chochote, au sema endelea.", helped: "Imesaidia? Sema endelea ukiwa tayari.", wait: "Chukua muda wako. Sema endelea ukiwa tayari.", resume: "Vizuri. Tuendelee.", praise: "Hongera!", gentle: "Sio hivyo, na ni sawa tu.", guess: "Jaribu kubahatisha. Ukikosea si neno, nitakueleza.", quiz: "Niambie jibu lako.", missed: "Samahani, sikusikia vizuri. Sema tena." },
  ha: { checkin: "Ka fahimta? Ka tambaye ni komai, ko ka ce ci gaba.", helped: "Wannan ya taimaka? Ka ce ci gaba idan ka shirya.", wait: "Ka ɗauki lokacinka. Ka ce ci gaba idan ka shirya.", resume: "To, mu ci gaba.", praise: "Madalla!", gentle: "Ba haka ba ne, kuma ba laifi.", guess: "Ka gwada zaɓa. Ba laifi ka yi kuskure, zan yi bayani.", quiz: "Faɗa mini amsarka.", missed: "Yi haƙuri, ban ji da kyau ba. Sake faɗa." },
  ar: { checkin: "هل هذا واضح؟ اسألني أي شيء، أو قل تابعي.", helped: "هل ساعدك هذا؟ قل تابعي عندما تكون مستعدًا.", wait: "خذ وقتك. قل تابعي عندما تكون مستعدًا.", resume: "جيد. لنتابع.", praise: "أحسنت!", gentle: "ليس تمامًا، ولا بأس بذلك.", guess: "حاول أن تخمّن. لا بأس إن أخطأت، وسأشرح لك.", quiz: "قل لي إجابتك.", missed: "عذرًا، لم أسمع جيدًا. أعد من فضلك." },
  am: { checkin: "ግልጽ ነው? ማንኛውንም ይጠይቁኝ፣ ወይም ቀጥዪ ይበሉ።", helped: "ረድቶዎታል? ሲዘጋጁ ቀጥዪ ይበሉ።", wait: "ጊዜ ይውሰዱ። ሲዘጋጁ ቀጥዪ ይበሉ።", resume: "ጥሩ። እንቀጥል።", praise: "ጎበዝ!", gentle: "ትክክል አይደለም፤ ችግር የለም።", guess: "ይገምቱ። ቢሳሳቱ ችግር የለም፤ አብራራለሁ።", quiz: "መልስዎን ይንገሩኝ።", missed: "ይቅርታ፣ በደንብ አልሰማሁም። እባክዎ ይድገሙት።" },
  yo: { checkin: "Ṣé ó yé ọ? Béèrè ohunkóhun lọ́wọ́ mi, tàbí sọ pé tẹ̀síwájú.", helped: "Ṣé ìyẹn ràn ọ́ lọ́wọ́? Sọ pé tẹ̀síwájú nígbà tí o bá ṣetán.", wait: "Má kánjú. Sọ pé tẹ̀síwájú nígbà tí o bá ṣetán.", resume: "Ó dáa. Jẹ́ ká tẹ̀síwájú.", praise: "O ṣeun, o ṣe dáadáa!", gentle: "Kò rí bẹ́ẹ̀, kò sì burú.", guess: "Gbìyànjú láti mú ọ̀kan. Kò burú bí o bá ṣì í, màá ṣàlàyé.", quiz: "Sọ ìdáhùn rẹ fún mi.", missed: "Má bínú, mi ò gbọ́ dáadáa. Jọ̀wọ́ tún sọ." },
  ig: { checkin: "Ọ doro gị anya? Jụọ m ihe ọ bụla, maọbụ sị gaa n'ihu.", helped: "Nke ahụ nyeere gị aka? Sị gaa n'ihu mgbe ị dị njikere.", wait: "Were oge gị. Sị gaa n'ihu mgbe ị dị njikere.", resume: "Ọ dị mma. Ka anyị gaa n'ihu.", praise: "Ị mere nke ọma!", gentle: "Ọ bụghị ya, ọ dịghịkwa njọ.", guess: "Nwaa ịkọ nkọ. Ọ dịghị njọ ma ị mehie, m ga-akọwa ya.", quiz: "Gwa m azịza gị.", missed: "Ndo, anụghị m nke ọma. Biko kwuo ya ọzọ." }
});

// What a learner is likely to say, told to the speech-to-text for the languages it otherwise writes down wrongly. Computer voice, 24 Dec 2026, open questions as the live site
// hears them -> with these words: Amharic 0.33 -> 1.00, Hausa 0.64 -> 1.00, Yoruba 0.61 -> 0.93, Igbo 0.73 -> 0.96 (Swahili 1.00 either way). Real speakers are still to be heard.
const LISTEN_FOR = Object.freeze({
  am: ["አዎ", "ቀጥዪ", "አልገባኝም", "እንደገና", "ተመለሺ", "ቆዪ", "ምንድን ነው", "ለምን", "እንዴት", "አስረዳኝ", "አንደኛው", "ሁለተኛው", "ሶስተኛው", "አራተኛው"],
  ha: ["ci gaba", "Ban gane ba", "Sake faɗa", "Koma baya", "Tsaya", "Mene ne", "Me yasa", "Yaya", "bayyana", "Na biyu"],
  ig: ["Ee", "gaa n'ihu", "Aghọtaghị m", "Kwuo ya ọzọ", "Kwụsị", "Gịnị bụ", "Gịnị mere", "Kedu", "kọwaa", "Nke abụọ"],
  yo: ["tẹ̀síwájú", "Kò yé mi", "Tún sọ", "Dúró", "Kíni", "Kílódé", "Báwo", "ṣàlàyé", "Èkejì"],
  sw: ["endelea", "Sielewi", "Sema tena", "Subiri", "ni nini", "Kwa nini", "Vipi", "eleza"]
});

// ---- the slide words ------------------------------------------------------------------------------------------------------------------
const indexes = new Map();
function courseFiles(dir) {
  if (indexes.has(dir)) return indexes.get(dir);
  const found = new Map();
  const walk = folder => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) { if (entry.name !== "i18n") walk(full); continue; }
      if (!entry.name.endsWith(".js") || entry.name === "catalog.js") continue;
      const id = /\bid:\s*["']([a-z0-9-]+)["']/.exec(fs.readFileSync(full, "utf8").slice(0, 4000));
      if (id) found.set(id[1], path.relative(dir, full));
    }
  };
  try { walk(dir); } catch { /* no course sources here: the lesson text is used instead */ }
  indexes.set(dir, found);
  return found;
}
// The course as it was written, in one language (null when there is no source for it). Not kept in require's cache: the server's memory is small.
function courseSource(dir, lang, slug) {
  const relative = courseFiles(dir).get(slug);
  if (!relative) return null;
  const file = lang === "en" ? path.join(dir, relative) : path.join(dir, "i18n", lang, relative.replace(/\.js$/, `-${lang}.js`));
  try {
    const resolved = require.resolve(file);
    const value = require(resolved);
    delete require.cache[resolved];
    return value;
  } catch { return null; }
}
const lessonsIn = source => ((source && source.chapters) || []).flatMap(chapter => chapter.lessons || []);

// When a course has no slides of its own (the older courses), its lesson text is put two sentences to a slide.
function textSlides(lesson) {
  const sentences = String(lesson.text || "").split(/\n+|(?<=[.!?؟።])\s+/).map(line => norm(line.replace(/^[-•]\s*/, ""))).filter(Boolean);
  const slides = [];
  for (let at = 0; at < sentences.length; at += 2) slides.push({ kind: "slide", title: norm(lesson.title), lines: sentences.slice(at, at + 2) });
  return slides;
}
// The published lesson is named "Lesson 2: <title>"; the course source has the title alone.
function sameLesson(published, written) {
  const a = norm(published), b = norm(written);
  return a === b || (a.endsWith(b) && /[:：፦]\s*$/.test(a.slice(0, a.length - b.length)));
}
// The slides of one lesson, in the order the lesson video shows them.
function slidesFor({ lang, packLesson, sourceLesson }) {
  if (!sourceLesson || !sameLesson(packLesson.title, sourceLesson.title) || !Array.isArray(sourceLesson.slides)) return textSlides(packLesson);
  const [goal, tryIt, youCanNow, after = ""] = HEADINGS[lang] || HEADINGS.en;
  return [
    { kind: "start", title: norm(sourceLesson.title), lines: [norm(`${goal} ${sourceLesson.goal}`)] },
    ...sourceLesson.slides.map(slide => ({ kind: "slide", title: norm(slide.title), lines: (slide.bullets || []).map(norm).filter(Boolean) })),
    { kind: "try", title: tryIt, lines: [norm(sourceLesson.tryIt)] },
    { kind: "end", title: youCanNow, lines: [norm(`${sourceLesson.youCanNow}${after}`)] }
  ].filter(slide => slide.lines.some(Boolean));
}

// ---- what the model is told --------------------------------------------------------------------------------------------------------------
const noteInstructions = language => [
  `You are ${TEACHER}, an AI teacher. You explain ONE slide to one adult learner who may read slowly, in ${language} only.`,
  "Teach it as a warm, patient teacher would: say what it means in your own plain words and give one small everyday example, speaking to the learner as \"you\". Do not read the slide's lines again word for word.",
  "Stay on this slide: use only what the slide and the lesson text say, add no facts, and do not move on to anything else.",
  "Two or three short sentences, each under fifteen words. No greeting, no question, no lists, symbols or markdown."
].join(" ");
// The learner speaks naturally; what they mean is read here, in any of the ten languages. A plain wish to move on is done, anything else is answered.
const talkInstructions = language => [
  `You are ${TEACHER}, an AI teacher. Your learner just spoke during a lesson (heard through a phone microphone). Lesson language: ${language}.`,
  "If they only want something done, reply with that one line and nothing else:",
  "DO: next (yes, okay, I understand, go on, continue, next) | DO: again (repeat, say it again) | DO: back | DO: stop (stop, wait, hold on) |",
  "DO: unclear (noise, a broken fragment, or words not meant for you).",
  "If they are lost or say they do not understand, do not repeat yourself: explain it a different way, with one everyday example.",
  `Otherwise answer them as a warm, patient teacher, in ${language} only, in two or three short sentences of plain everyday words, speaking to them as "you". No lists, symbols or markdown, and no question at the end.`,
  "Answer from the slide and the lesson text. If they do not cover it, say it is not in this lesson and, only if you are sure, answer briefly as general knowledge."
].join(" ");
// While a quick-check question is waiting, what the learner said is only sorted here. This step never sees the lesson or the question, so it cannot answer for them.
const quizInstructions = language => [
  `You sort what a learner said (in ${language}) while a multiple-choice question is on their screen. You never answer the question, and which option is correct does not matter to you.`,
  "Output exactly one line and nothing else:",
  "DO: choose 1 when they name the first option, DO: choose 2 for the second, and so on: always a digit, the option THEY named, by number or place (three, the second one, the last one) or by saying its words, even unsure. |",
  "DO: guess (they do not know, or ask for the answer, a hint or help, or ask which one is right) |",
  "DO: again (repeat the question) | DO: back | DO: stop (stop, wait, hold on) | DO: ask (they ask about something else) | DO: unclear (noise, a broken fragment, or words not meant for you)."
].join(" ");
// Her instructions for the screen, whether the whole reply is one (the model sometimes leaves the "DO:" off).
const DO = /^\W*(?:DO\s*:\s*(next|again|back|stop|unclear|guess|ask|choose)\s*(\d{1,2})?|(next|again|back|stop|unclear|guess|ask|choose)\s*(\d{1,2})?\W*$)/i;
const wishOf = reply => { const found = DO.exec(reply); return found ? { action: (found[1] || found[3]).toLowerCase(), number: Number(found[2] || found[4]) } : null; };
// Words as they were meant, without capitals or punctuation: an option said word for word needs no one to interpret it.
const flat = text => String(text).normalize("NFC").toLowerCase().replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();
// An answer is said a sentence at a time, so she starts speaking as soon as the first one is ready.
function sentencesOf(text) {
  const out = [];
  for (const piece of String(text).split(/(?<=[.!?؟።])\s+/).map(norm).filter(Boolean)) {
    if (out.length && (out[out.length - 1].length < 25 || piece.length < 12)) out[out.length - 1] += ` ${piece}`;
    else out.push(piece);
  }
  return out;
}
const slideBlock = (pack, lessonTitle, slide, text) => [
  `Course: ${pack.name}. Lesson: ${lessonTitle}.`,
  `THE SLIDE ON THE SCREEN:\n${slide.title}\n${slide.lines.join("\n")}`,
  `LESSON TEXT:\n${String(text || "").slice(0, 3000)}`
].join("\n\n");

function createToniLesson({ planner, records, voice, film = null, insights = null, coursesDir = COURSES_DIR, notesDir = "", now = Date.now } = {}) {
  const notes = new Map();
  const asked = new Map();
  const answers = new Map(); // what she just answered, kept a while so it can be said (only ever her own words, only to the person who asked)
  const folder = notesDir || path.join(fs.existsSync("/var/data") ? "/var/data" : require("os").tmpdir(), "toni-lesson-notes");

  const model = async ({ goal, instructions, lang, tenantId, context }) => {
    const { createInteractionProfile } = require("../experience/interaction-profile.js");
    const profile = createInteractionProfile({ locale: lang, userPreferences: context?.userPreferences || {}, channel: "typed" });
    const reply = await planner.model.respond({ goal, instructions, locale: lang, tenantId, maxOutputTokens: 300, interactionProfile: profile, conversationHistory: [], memories: [], capabilities: [] }).catch(() => null);
    return String((typeof reply === "string" ? reply : reply?.response || reply?.text) || "").replace(/[*#`_]+/g, "").trim();
  };

  // One explanation for one slide, written once and kept, so every learner hears the same one and it is paid for once.
  async function noteFor({ pack, lang, slug, lesson, at, slide, packLesson, tenantId, context }) {
    if (slide.kind !== "slide" || !planner.model?.respond) return "";
    const key = crypto.createHash("sha256").update(["2", lang, slug, lesson, at, slide.title, ...slide.lines, packLesson.text].join("\n")).digest("hex").slice(0, 32);
    if (notes.has(key)) return notes.get(key);
    const file = path.join(folder, `${key}.txt`);
    const kept = await fs.promises.readFile(file, "utf8").catch(() => "");
    const made = kept || await model({ goal: `${slideBlock(pack, packLesson.title, slide, packLesson.text)}\n\nExplain this slide.`, instructions: noteInstructions(study.languageNameOf(lang)), lang, tenantId, context });
    const text = made.length > 420 ? "" : made;
    if (!text) return "";
    if (!kept) await fs.promises.mkdir(folder, { recursive: true }).then(() => fs.promises.writeFile(file, text)).catch(() => {});
    notes.set(key, text);
    if (notes.size > 2000) notes.delete(notes.keys().next().value);
    return text;
  }

  // The lesson asked for, after the same checks the spoken tutor makes. -> { error } | the lesson
  async function open({ query, context }) {
    const lang = String(query.lang || "");
    const slug = String(query.course || "");
    const fail = (status, message, reason) => ({ error: { status, json: { error: message, reason } } });
    if (!LANGS.includes(lang) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) return fail(400, "Unknown lesson.", "unknown");
    if (!context || planner.koachLearnGuestHeld(context)) return fail(401, study.studyText(lang, "signUp"), "sign-in");
    const { tenantId, userId } = context;
    const pack = await planner.studyPacks.load(lang, slug);
    if (!pack) return fail(503, study.studyText(lang, "unavailable"), "unavailable");
    const lessons = study.lessonsOf(pack);
    const progress = await study.readProgress(records, { tenantId, userId });
    const saved = progress?.courses?.[slug] || null;
    const wanted = query.lesson === undefined || query.lesson === "" || query.lesson === null
      ? (saved ? Math.min(Math.max(Number(saved.lesson) || 0, 0), lessons.length - 1) : 0) : Number(query.lesson);
    if (!Number.isInteger(wanted) || wanted < 0 || wanted >= lessons.length) return fail(404, "Unknown lesson.", "unknown");
    const access = await planner.lessonAccess({ tenantId, userId, context, slug, lesson: wanted, pack, lang });
    if (access.said !== undefined) return fail(402, access.said, "pay");
    if (access.billing?.why === "free-lesson" && wanted > 0) return fail(402, courseBillingText.billingText(lang, "freeDone", { course: pack.name }), "pay");
    const packLesson = lessons[wanted];
    const sourceLesson = lessonsIn(courseSource(coursesDir, lang, slug)).filter(lesson => lesson && lesson.text)[wanted];
    return { lang, slug, pack, lessons, lesson: wanted, packLesson, slides: slidesFor({ lang, packLesson, sourceLesson }), progress, saved, tenantId, userId, context };
  }

  async function save(found, { lesson, done }) {
    const courses = await planner.koachLearn.courses(found.lang).catch(() => []);
    const course = courses.find(item => item.g === found.slug);
    await study.saveProgress(records, { tenantId: found.tenantId, userId: found.userId },
      { slug: found.slug, lang: found.lang, name: found.pack.name, courseId: course?.i || found.saved?.courseId || null, lesson, total: found.lessons.length, done: done || Boolean(found.saved?.done) }, found.progress);
  }

  const spoken = async (lang, text) => {
    const made = await voice.say(lang, text);
    return made?.audio ? { status: 200, audio: made.audio } : { status: made?.status || 503, json: { error: "Her voice is not available right now.", reason: "voice" } };
  };

  const tooMany = userId => {
    const recent = (asked.get(userId) || []).filter(at => now() - at < 10 * 60000);
    recent.push(now());
    asked.set(userId, recent);
    if (asked.size > 5000) asked.delete(asked.keys().next().value);
    return recent.length > 90; // (a talking learner says "go on" often: this only stops a runaway page)
  };

  // The words of one of the lesson's own lines, as asked for by its place in the lesson.
  async function lineOf(query, { checks, slide, noteArgs, lang }) {
    if (query.hello !== undefined) return { text: study.teacherOpening(lang, TEACHER) };
    if (query.phrase !== undefined) return Object.hasOwn(PHRASES[lang], String(query.phrase)) ? { text: PHRASES[lang][String(query.phrase)] } : { error: "Unknown part." };
    if (query.check !== undefined) {
      const item = checks[Number(query.check)];
      if (!item) return { error: "Unknown question." };
      return { text: query.why !== undefined ? `${item.options[item.answer]}. ${item.why}` : [item.q, ...item.options.map((option, n) => `${n + 1}. ${option}.`)].join("\n") };
    }
    if (!slide) return { error: "Unknown slide." };
    const parts = [slide.title, ...slide.lines];
    const part = Number(query.part);
    const text = Number.isInteger(part) && part >= 0 ? (part < parts.length ? parts[part] : part === parts.length ? await noteFor(noteArgs) : "") : "";
    return text ? { text } : { error: "Unknown part." };
  }

  async function handle({ method, route, query = {}, body = {}, context }) {
    const found = await open({ query: method === "POST" ? body : query, context });
    if (found.error) return found.error;
    const { lang, slug, pack, lesson, packLesson, slides, tenantId, userId } = found;
    const checks = packLesson.check || [];

    if (method === "GET" && route === "lesson") {
      await save(found, { lesson, done: false });
      planner.noteLearning({ tenantId, actorId: userId }, { name: pack.name }, "lesson");
      return { status: 200, json: { teacher: TEACHER, course: pack.name, lesson, total: found.lessons.length, title: packLesson.title, done: Boolean(found.saved?.done),
        slides, phrases: PHRASES[lang], checks: checks.map(item => ({ question: item.q, options: item.options })) } };
    }

    const at = Number(method === "POST" ? body.slide : query.slide);
    const slide = Number.isInteger(at) ? slides[at] : null;
    const noteArgs = { pack, lang, slug, lesson, at, slide, packLesson, tenantId, context };

    if (method === "GET" && route === "note") {
      if (!slide) return { status: 404, json: { error: "Unknown slide." } };
      return { status: 200, json: { text: await noteFor(noteArgs) } };
    }

    // Only the lesson's own words are ever recorded or filmed here: a greeting, a slide's title, lines or explanation, or a quick-check question and its reason.
    if (method === "GET" && (route === "audio" || route === "video")) {
      const filming = route === "video";
      // (an answer to a learner is said to them alone and is not filmed: her live face says it)
      if (!filming && query.said !== undefined) {
        const answer = answers.get(String(query.said));
        const text = answer && answer.userId === userId ? answer.sentences[Number(query.part)] : "";
        return text ? spoken(answer.lang, text) : { status: 404, json: { error: "Unknown part." } };
      }
      const words = await lineOf(query, { checks, slide, noteArgs, lang });
      if (words.error) return { status: 404, json: { error: words.error } };
      if (!filming) return spoken(lang, words.text);
      const made = film ? await voice.say(lang, words.text) : null;
      const video = made?.audio ? await film(made.audio) : null;
      return video ? { status: 200, video } : { status: 404, json: { error: "Not filmed yet.", reason: "not-filmed" } };
    }

    // Everything the learner says comes here: "go on", "again", a question, or a quick-check answer.
    if (method === "POST" && route === "ask") {
      if (!slide) return { status: 404, json: { error: "Unknown slide." } };
      if (tooMany(userId)) return { status: 429, json: { error: "Too many questions at once. Wait a little.", reason: "busy" } };
      let heard = norm(body.text).slice(0, 600);
      if (!heard && body.audioBase64 && String(body.audioBase64).length < 4_000_000) {
        heard = norm(await voice.hear({ audioBase64: String(body.audioBase64), mimeType: String(body.mimeType || "audio/webm").slice(0, 60), language: lang, words: LISTEN_FOR[lang] }).catch(() => "")).slice(0, 600);
      }
      if (!heard && !body.simpler) return { status: 200, json: { heard: "", action: "unclear" } };
      const check = body.question === undefined || body.question === null ? null : checks[Number(body.question)];
      const language = study.languageNameOf(lang);
      const failed = { status: 502, json: { error: "She could not answer just now. Try again.", reason: "answer" } };
      const quizzing = Boolean(check) && !body.answered && !body.simpler;
      if (quizzing) {
        const exact = check.options.findIndex(option => flat(option) === flat(heard));
        if (exact >= 0) return { status: 200, json: { heard, action: "choose", choice: exact } };
        const sorted = await model({ goal: `The learner said: "${heard}"\n\nThe options on their screen, in order:\n${check.options.map((option, n) => `${n + 1}. ${option}`).join("\n")}`, instructions: quizInstructions(language), lang, tenantId, context });
        if (!sorted) return failed;
        const wish = wishOf(sorted) || (/^\W*\d{1,2}\W*$/.test(sorted) ? { action: "choose", number: Number(sorted.replace(/\D/g, "")) } : { action: "unclear" });
        if (wish.action === "choose") return { status: 200, json: wish.number >= 1 && wish.number <= check.options.length ? { heard, action: "choose", choice: wish.number - 1 } : { heard, action: "unclear" } };
        if (wish.action !== "ask") return { status: 200, json: { heard, action: wish.action === "next" ? "unclear" : wish.action } };
      }
      const shown = quizzing ? "A quick-check question is waiting on their screen. Do not give or hint at any answer to it."
        : check ? `They have just answered this quick-check question: ${check.q}` : "";
      const said = body.simpler ? "The learner says they still do not understand. Explain this slide again in much simpler words, with one everyday example." : `The learner said: ${heard}`;
      const reply = await model({ goal: [slideBlock(pack, packLesson.title, slide, packLesson.text), shown, said].filter(Boolean).join("\n\n"), instructions: talkInstructions(language), lang, tenantId, context });
      if (!reply) return failed;
      const wish = wishOf(reply);
      if (wish) return { status: 200, json: { heard, action: ["choose", "guess", "ask"].includes(wish.action) ? "unclear" : wish.action } };
      planner.noteLearning({ tenantId, actorId: userId }, { name: pack.name }, "lesson");
      const id = crypto.randomBytes(9).toString("hex");
      const sentences = sentencesOf(reply);
      answers.set(id, { userId, lang, sentences });
      if (answers.size > 500) answers.delete(answers.keys().next().value);
      return { status: 200, json: { heard: body.simpler ? "" : heard, action: "answer", answer: reply, said: id, parts: sentences.length } };
    }

    if (method === "POST" && route === "check") {
      const item = checks[Number(body.question)];
      const choice = Number(body.choice);
      if (!item || !Number.isInteger(choice) || choice < 0 || choice >= item.options.length) return { status: 404, json: { error: "Unknown question." } };
      const right = choice === Number(item.answer);
      if (insights) await insights.recordCheck({ tenantId, userId }, { lang, slug, check: right ? "right" : "wrong" }).catch(() => null);
      return { status: 200, json: { right, answer: Number(item.answer), why: item.why } };
    }

    if (method === "POST" && route === "done") {
      const last = lesson >= found.lessons.length - 1;
      await save(found, { lesson: last ? lesson : lesson + 1, done: last });
      return { status: 200, json: { done: last, next: last ? null : lesson + 1 } };
    }

    return { status: 404, json: { error: "Not found." } };
  }

  return Object.freeze({ handle });
}

module.exports = Object.freeze({ createToniLesson, slidesFor, courseSource, courseFiles, sentencesOf, LISTEN_FOR, PHRASES, HEADINGS, COURSES_DIR });
