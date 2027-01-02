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
const { createToniTest, ROUTES: TEST_ROUTES } = require("./toni-test.js");
const { PASS_SHARE, MAX_QUESTIONS } = require("./koachlearn-final-test.js");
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

// The word her welcome asks a learner to say to stop her. It is told to the speech-to-text whenever they speak over her.
// (25 Dec 2026, three computer voices each: every one of these was understood all three times with that hint. "pare", "simama" alone were not. No native speaker has checked.)
const SAY_STOP = Object.freeze({ en: "stop", es: "para", fr: "stop", pt: "para", sw: "simama kwanza", ha: "tsaya", ar: "توقفي", am: "አቁሚ", yo: "dúró", ig: "kwụsị" });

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
// Each teaching slide gets its pictures, in order, and a list one longer gives the last to "Try it now". If the count does not match (a language whose lesson is split differently), none are shown rather than the wrong ones.
function withPictures(slides, mine = []) {
  const teaching = slides.filter(slide => slide.kind === "slide").length;
  if (!mine.length || (mine.length !== teaching && mine.length !== teaching + 1)) return slides;
  let next = 0;
  return slides.map(slide => {
    const pictures = slide.kind === "slide" ? mine[next++] : slide.kind === "try" ? mine[teaching] : null;
    return pictures?.length ? { ...slide, pictures } : slide;
  });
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

// How every class opens (owner, 24 December 2026: "All classes should start with explaining to the student what they will learning, expectations, and outcomes"; "how the quizes work,
// when they are will instituted, the grading process what the percentage is required to pass to recieve the certification ... lets not miss the whole process"). Goals, outcomes and
// lesson names are the course's own; the numbers are read from the course and the final test; these are the teacher's words around them (machine-drafted outside English).
// ask / next are the screen's own button labels, go is the word she already asks the learner to say.
const INTRO = Object.freeze({
  en: {
    ask: "Ask a question",
    go: "go on",
    next: "Next",
    hello: "Hi, I'm Toni, your AI teacher. I can make mistakes. Tap “{ask}” to stop me at any time.",
    helloSay: "Hi, I'm Toni, your AI teacher. I can make mistakes. To stop me at any time, just say “{say}”, or tap “{ask}”.",
    welcome: "Welcome to {course}",
    outcome: "By the end of this course, you will be able to: {x}",
    free: "This first lesson is free. To go on after it, you buy the course.",
    study: "What you will study",
    count: "Lessons in this course: {x}.",
    how: "How each lesson works",
    how1: "I explain one slide at a time.",
    how2: "When you do not understand, tap “{ask}”.",
    how3: "When you are ready, say “{go}” or tap “{next}”.",
    how4: "You can stop and come back. You start again at the same lesson.",
    quiz: "Quick questions",
    quiz1: "At the end of each lesson there are quick questions: {x}.",
    quiz2: "Say the number of your answer, or tap it.",
    quiz3: "They are practice. They do not count for your certificate. If you miss one, I explain it.",
    final: "The final test and your certificate",
    final1: "After the last lesson there is a final test. Questions: {x}.",
    final2: "To pass, you need at least {need} right answers out of {x}. That is {share}%.",
    final3: "When you pass, you give your name and you get your certificate.",
    final4: "If you do not pass, we go over what you missed. You can try again as often as you need, free.",
    goal: "In this lesson, our goal is: {x}",
    expect: "What I ask of you: listen, try it yourself, and answer the quick questions. Tap “{ask}” when something is not clear.",
    time: "This lesson takes about {x} minutes. Quick questions at the end: {n}.",
    able: "When we finish, you will be able to: {x}" },
  es: {
    ask: "Hacer una pregunta",
    go: "sigue",
    next: "Siguiente",
    hello: "Hola, soy Toni, tu profesora de IA. Puedo equivocarme. Toca «{ask}» para pararme cuando quieras.",
    helloSay: "Hola, soy Toni, tu profesora de IA. Puedo equivocarme. Cuando quieras que me detenga, di «{say}», o toca «{ask}».",
    welcome: "Te damos la bienvenida a {course}",
    outcome: "Al terminar este curso podrás: {x}",
    free: "Esta primera lección es gratis. Para seguir después, compras el curso.",
    study: "Lo que vas a estudiar",
    count: "Lecciones de este curso: {x}.",
    how: "Cómo es cada lección",
    how1: "Te explico una diapositiva a la vez.",
    how2: "Cuando no entiendas algo, toca «{ask}».",
    how3: "Cuando quieras seguir, di «{go}» o toca «{next}».",
    how4: "Puedes parar y volver. Empiezas otra vez en la misma lección.",
    quiz: "Preguntas cortas",
    quiz1: "Al final de cada lección hay preguntas cortas: {x}.",
    quiz2: "Di el número de tu respuesta, o tócala.",
    quiz3: "Son de práctica. No cuentan para tu certificado. Si fallas una, te la explico.",
    final: "El examen final y tu certificado",
    final1: "Después de la última lección hay un examen final. Preguntas: {x}.",
    final2: "Para aprobar necesitas al menos {need} respuestas correctas de {x}. Es el {share}%.",
    final3: "Cuando apruebes, dices tu nombre y recibes tu certificado.",
    final4: "Si no apruebas, repasamos lo que fallaste. Puedes intentarlo las veces que necesites, gratis.",
    goal: "En esta lección, nuestra meta es: {x}",
    expect: "Lo que te pido: escucha, inténtalo tú y responde las preguntas cortas. Toca «{ask}» cuando algo no quede claro.",
    time: "Esta lección dura unos {x} minutos. Preguntas cortas al final: {n}.",
    able: "Cuando terminemos, podrás: {x}" },
  fr: {
    ask: "Poser une question",
    go: "continue",
    next: "Suivant",
    hello: "Bonjour, je suis Toni, votre enseignante IA. Je peux me tromper. Touchez « {ask} » pour m'arrêter à tout moment.",
    helloSay: "Bonjour, je suis Toni, votre enseignante IA. Je peux me tromper. Pour m'arrêter à tout moment, dites « {say} », ou touchez « {ask} ».",
    welcome: "Bienvenue dans le cours {course}",
    outcome: "À la fin de ce cours, vous saurez : {x}",
    free: "Cette première leçon est gratuite. Pour continuer ensuite, vous achetez le cours.",
    study: "Ce que vous allez étudier",
    count: "Nombre de leçons dans ce cours : {x}.",
    how: "Comment se passe chaque leçon",
    how1: "J'explique une diapositive à la fois.",
    how2: "Quand vous ne comprenez pas, touchez « {ask} ».",
    how3: "Quand vous êtes prêt, dites « {go} » ou touchez « {next} ».",
    how4: "Vous pouvez arrêter et revenir. Vous reprenez à la même leçon.",
    quiz: "Les petites questions",
    quiz1: "À la fin de chaque leçon, il y a de petites questions : {x}.",
    quiz2: "Dites le numéro de votre réponse, ou touchez-la.",
    quiz3: "C'est pour s'entraîner. Elles ne comptent pas pour votre certificat. Si vous en manquez une, je l'explique.",
    final: "L'examen final et votre certificat",
    final1: "Après la dernière leçon, il y a un examen final. Nombre de questions : {x}.",
    final2: "Pour réussir, il faut au moins {need} bonnes réponses sur {x}. C'est {share} %.",
    final3: "Quand vous réussissez, vous donnez votre nom et vous recevez votre certificat.",
    final4: "Si vous ne réussissez pas, nous revoyons vos erreurs. Vous pouvez recommencer autant qu'il le faut, gratuitement.",
    goal: "Dans cette leçon, notre objectif est : {x}",
    expect: "Ce que je vous demande : écoutez, essayez vous-même et répondez aux petites questions. Touchez « {ask} » quand quelque chose n'est pas clair.",
    time: "Cette leçon dure environ {x} minutes. Petites questions à la fin : {n}.",
    able: "Quand nous aurons fini, vous saurez : {x}" },
  pt: {
    ask: "Fazer uma pergunta",
    go: "continue",
    next: "Próximo",
    hello: "Olá, sou a Toni, sua professora de IA. Posso errar. Toque em «{ask}» para me parar quando quiser.",
    helloSay: "Olá, sou a Toni, sua professora de IA. Posso errar. Quando quiser que eu pare, diga “{say}”, ou toque em “{ask}”.",
    welcome: "Boas-vindas ao curso {course}",
    outcome: "Ao final deste curso, você vai conseguir: {x}",
    free: "Esta primeira lição é grátis. Para continuar depois, você compra o curso.",
    study: "O que você vai estudar",
    count: "Lições deste curso: {x}.",
    how: "Como é cada lição",
    how1: "Eu explico um slide de cada vez.",
    how2: "Quando não entender, toque em «{ask}».",
    how3: "Quando quiser seguir, diga «{go}» ou toque em «{next}».",
    how4: "Você pode parar e voltar. Começa de novo na mesma lição.",
    quiz: "Perguntas curtas",
    quiz1: "No fim de cada lição há perguntas curtas: {x}.",
    quiz2: "Diga o número da sua resposta, ou toque nela.",
    quiz3: "São para praticar. Não contam para o certificado. Se errar uma, eu explico.",
    final: "A prova final e o seu certificado",
    final1: "Depois da última lição há uma prova final. Perguntas: {x}.",
    final2: "Para passar, precisa de pelo menos {need} respostas certas de {x}. São {share}%.",
    final3: "Quando passar, diga o seu nome e receba o seu certificado.",
    final4: "Se não passar, revemos o que errou. Pode tentar quantas vezes precisar, de graça.",
    goal: "Nesta lição, o nosso objetivo é: {x}",
    expect: "O que peço a você: ouça, experimente e responda às perguntas curtas. Toque em «{ask}» quando algo não estiver claro.",
    time: "Esta lição leva cerca de {x} minutos. Perguntas curtas no fim: {n}.",
    able: "Quando terminarmos, você vai conseguir: {x}" },
  sw: {
    ask: "Uliza swali",
    go: "endelea",
    next: "Mbele",
    hello: "Habari, mimi ni Toni, mwalimu wako wa AI. Naweza kukosea. Gusa “{ask}” ili unisimamishe wakati wowote.",
    helloSay: "Habari, mimi ni Toni, mwalimu wako wa AI. Naweza kukosea. Ili unisimamishe wakati wowote, sema “{say}”, au gusa “{ask}”.",
    welcome: "Karibu kwenye kozi ya {course}",
    outcome: "Mwishoni mwa kozi hii, utaweza: {x}",
    free: "Somo hili la kwanza ni bure. Ili kuendelea baada yake, unanunua kozi.",
    study: "Utakachojifunza",
    count: "Masomo katika kozi hii: {x}.",
    how: "Kila somo linavyoenda",
    how1: "Ninaeleza slaidi moja kwa wakati.",
    how2: "Usipoelewa, gusa “{ask}”.",
    how3: "Ukiwa tayari, sema “{go}” au gusa “{next}”.",
    how4: "Unaweza kuacha na kurudi. Utaanza tena kwenye somo lile lile.",
    quiz: "Maswali mafupi",
    quiz1: "Mwishoni mwa kila somo kuna maswali mafupi: {x}.",
    quiz2: "Sema namba ya jibu lako, au uiguse.",
    quiz3: "Ni ya mazoezi. Hayahesabiwi kwenye cheti chako. Ukikosa moja, nitalieleza.",
    final: "Mtihani wa mwisho na cheti chako",
    final1: "Baada ya somo la mwisho kuna mtihani wa mwisho. Maswali: {x}.",
    final2: "Ili ufaulu, unahitaji angalau majibu {need} sahihi kati ya {x}. Hiyo ni asilimia {share}.",
    final3: "Ukifaulu, unataja jina lako na kupata cheti chako.",
    final4: "Usipofaulu, tunapitia uliyokosa. Unaweza kujaribu tena mara nyingi unavyohitaji, bila malipo.",
    goal: "Katika somo hili, lengo letu ni: {x}",
    expect: "Ninachokuomba: sikiliza, jaribu mwenyewe, na ujibu maswali mafupi. Gusa “{ask}” pale jambo lisipoeleweka.",
    time: "Somo hili linachukua kama dakika {x}. Maswali mafupi mwishoni: {n}.",
    able: "Tukimaliza, utaweza: {x}" },
  ha: {
    ask: "Yi tambaya",
    go: "ci gaba",
    next: "Gaba",
    hello: "Sannu, ni ce Toni, malamarku ta AI. Zan iya yin kuskure. Ku taɓa “{ask}” don tsayar da ni a kowane lokaci.",
    helloSay: "Sannu, ni ce Toni, malamarku ta AI. Zan iya yin kuskure. Don tsayar da ni a kowane lokaci, ku ce “{say}”, ko ku taɓa “{ask}”.",
    welcome: "Barka da zuwa kwas ɗin {course}",
    outcome: "A ƙarshen wannan kwas, za ku iya: {x}",
    free: "Wannan darasi na farko kyauta ne. Don ci gaba bayansa, za ku sayi kwas ɗin.",
    study: "Abin da za ku koya",
    count: "Darussa a wannan kwas: {x}.",
    how: "Yadda kowane darasi yake",
    how1: "Ina bayyana silaid ɗaya a lokaci guda.",
    how2: "Idan ba ku fahimta ba, ku taɓa “{ask}”.",
    how3: "Idan kun shirya, ku ce “{go}” ko ku taɓa “{next}”.",
    how4: "Kuna iya tsayawa ku dawo. Za ku fara daga darasin da kuka tsaya.",
    quiz: "Gajerun tambayoyi",
    quiz1: "A ƙarshen kowane darasi akwai gajerun tambayoyi: {x}.",
    quiz2: "Ku faɗi lambar amsarku, ko ku taɓa ta.",
    quiz3: "Na gwaji ne. Ba a ƙidaya su a takardar shaida. Idan kun rasa ɗaya, zan bayyana ta.",
    final: "Jarabawar ƙarshe da takardar shaidarku",
    final1: "Bayan darasi na ƙarshe akwai jarabawar ƙarshe. Tambayoyi: {x}.",
    final2: "Don ku ci, kuna buƙatar aƙalla amsoshi {need} daidai cikin {x}. Wato kashi {share} cikin 100.",
    final3: "Idan kun ci, ku faɗi sunanku ku karɓi takardar shaidarku.",
    final4: "Idan ba ku ci ba, za mu sake duba abin da kuka rasa. Kuna iya sake gwadawa sau da yawa, kyauta.",
    goal: "A wannan darasi, burinmu shi ne: {x}",
    expect: "Abin da nake nema: ku saurara, ku gwada da kanku, ku amsa gajerun tambayoyi. Ku taɓa “{ask}” idan wani abu bai fito fili ba.",
    time: "Wannan darasi yana ɗaukar kusan mintuna {x}. Gajerun tambayoyi a ƙarshe: {n}.",
    able: "Idan mun gama, za ku iya: {x}" },
  ar: {
    ask: "اطرح سؤالًا",
    go: "تابعي",
    next: "التالي",
    hello: "مرحبًا، أنا Toni، معلمتك بالذكاء الاصطناعي. قد أخطئ. اضغط «{ask}» لتوقفني في أي وقت.",
    helloSay: "مرحبًا، أنا Toni، معلمتك بالذكاء الاصطناعي. قد أخطئ. لتوقفني في أي وقت، قل «{say}»، أو اضغط «{ask}».",
    welcome: "أهلًا بك في دورة {course}",
    outcome: "في نهاية هذه الدورة ستتمكن من: {x}",
    free: "هذا الدرس الأول مجاني. للمتابعة بعده، تشتري الدورة.",
    study: "ما الذي ستدرسه",
    count: "عدد دروس هذه الدورة: {x}.",
    how: "كيف يسير كل درس",
    how1: "أشرح شريحة واحدة في كل مرة.",
    how2: "عندما لا تفهم، اضغط «{ask}».",
    how3: "عندما تكون مستعدًا، قل «{go}» أو اضغط «{next}».",
    how4: "يمكنك التوقف والعودة. ستبدأ من الدرس نفسه.",
    quiz: "الأسئلة القصيرة",
    quiz1: "في نهاية كل درس أسئلة قصيرة، وعددها: {x}.",
    quiz2: "قل رقم إجابتك، أو اضغط عليها.",
    quiz3: "هي للتدريب ولا تُحسب في شهادتك. إن أخطأت في سؤال، أشرحه لك.",
    final: "الاختبار النهائي وشهادتك",
    final1: "بعد الدرس الأخير يوجد اختبار نهائي. عدد الأسئلة: {x}.",
    final2: "لتنجح تحتاج إلى {need} إجابة صحيحة على الأقل من {x}، أي {share}٪.",
    final3: "عندما تنجح، تذكر اسمك وتحصل على شهادتك.",
    final4: "إن لم تنجح، نراجع ما أخطأت فيه. يمكنك إعادة المحاولة كلما احتجت، مجانًا.",
    goal: "هدفنا في هذا الدرس: {x}",
    expect: "ما أطلبه منك: استمع، وجرّب بنفسك، وأجب عن الأسئلة القصيرة. اضغط «{ask}» عندما لا يكون شيء واضحًا.",
    time: "يستغرق هذا الدرس نحو {x} دقائق. عدد الأسئلة القصيرة في آخره: {n}.",
    able: "عندما ننتهي ستتمكن من: {x}" },
  am: {
    ask: "ጥያቄ ይጠይቁ",
    go: "ቀጥዪ",
    next: "ቀጣይ",
    hello: "ሰላም፣ እኔ Toni ነኝ፣ የAI አስተማሪዎ። ልሳሳት እችላለሁ። በማንኛውም ጊዜ ሊያስቆሙኝ «{ask}» የሚለውን ይንኩ።",
    helloSay: "ሰላም፣ እኔ Toni ነኝ፣ የAI አስተማሪዎ። ልሳሳት እችላለሁ። በማንኛውም ጊዜ ሊያስቆሙኝ ከፈለጉ “{say}” ይበሉ፣ ወይም «{ask}» የሚለውን ይንኩ።",
    welcome: "ወደ {course} ኮርስ እንኳን ደህና መጡ",
    outcome: "በዚህ ኮርስ መጨረሻ ይህን ማድረግ ይችላሉ፦ {x}",
    free: "ይህ የመጀመሪያ ትምህርት ነፃ ነው። ከዚያ በኋላ ለመቀጠል ኮርሱን ይገዛሉ።",
    study: "ምን እንደሚማሩ",
    count: "በዚህ ኮርስ ያሉ ትምህርቶች፦ {x}።",
    how: "እያንዳንዱ ትምህርት እንዴት እንደሚሄድ",
    how1: "በአንድ ጊዜ አንድ ስላይድ አብራራለሁ።",
    how2: "ያልገባዎት ሲኖር «{ask}» የሚለውን ይንኩ።",
    how3: "ሲዘጋጁ «{go}» ይበሉ ወይም «{next}» ይንኩ።",
    how4: "አቁመው መመለስ ይችላሉ። ከዚያው ትምህርት ይጀምራሉ።",
    quiz: "አጫጭር ጥያቄዎች",
    quiz1: "በእያንዳንዱ ትምህርት መጨረሻ አጫጭር ጥያቄዎች አሉ፦ {x}።",
    quiz2: "የመልስዎን ቁጥር ይናገሩ ወይም ይንኩት።",
    quiz3: "ለልምምድ ናቸው። ለሰርተፊኬትዎ አይቆጠሩም። አንዱን ከሳቱ አብራራለሁ።",
    final: "የመጨረሻ ፈተና እና ሰርተፊኬትዎ",
    final1: "ከመጨረሻው ትምህርት በኋላ የመጨረሻ ፈተና አለ። ጥያቄዎች፦ {x}።",
    final2: "ለማለፍ ከ{x} ጥያቄዎች ቢያንስ {need} በትክክል መመለስ አለብዎት። ይህም {share}% ነው።",
    final3: "ሲያልፉ ስምዎን ይናገራሉ፤ ሰርተፊኬትዎንም ያገኛሉ።",
    final4: "ካላለፉ የሳቱትን አብረን እንከልሳለን። የፈለጉትን ያህል ጊዜ በነፃ እንደገና መሞከር ይችላሉ።",
    goal: "በዚህ ትምህርት ግባችን፦ {x}",
    expect: "ከእርስዎ የምጠብቀው፦ ያዳምጡ፣ ራስዎ ይሞክሩ፣ አጫጭር ጥያቄዎችንም ይመልሱ። ግልጽ ያልሆነ ነገር ሲኖር «{ask}» የሚለውን ይንኩ።",
    time: "ይህ ትምህርት ወደ {x} ደቂቃ ይወስዳል። በመጨረሻ አጫጭር ጥያቄዎች፦ {n}።",
    able: "ስንጨርስ ይህን ማድረግ ይችላሉ፦ {x}" },
  yo: {
    ask: "Béèrè ìbéèrè",
    go: "tẹ̀síwájú",
    next: "Tókàn",
    hello: "Báwo ni, èmi ni Toni, olùkọ́ AI rẹ. Mo lè ṣe àṣìṣe. Tẹ “{ask}” láti dá mi dúró nígbàkúùgbà.",
    helloSay: "Báwo ni, èmi ni Toni, olùkọ́ AI rẹ. Mo lè ṣe àṣìṣe. Láti dá mi dúró nígbàkúùgbà, sọ pé “{say}”, tàbí tẹ “{ask}”.",
    welcome: "Káàbọ̀ sí ẹ̀kọ́ {course}",
    outcome: "Ní òpin ẹ̀kọ́ yìí, o máa lè: {x}",
    free: "Ẹ̀kọ́ àkọ́kọ́ yìí jẹ́ ọ̀fẹ́. Láti tẹ̀síwájú lẹ́yìn rẹ̀, wàá ra kọ́ọ̀sì náà.",
    study: "Ohun tí o máa kọ́",
    count: "Àwọn ẹ̀kọ́ nínú kọ́ọ̀sì yìí: {x}.",
    how: "Bí ẹ̀kọ́ kọ̀ọ̀kan ṣe ń lọ",
    how1: "Mo ń ṣàlàyé ojú ìwé kan ní ìgbà kan.",
    how2: "Tí kò bá yé ọ, tẹ “{ask}”.",
    how3: "Nígbà tí o bá ṣetán, sọ pé “{go}” tàbí tẹ “{next}”.",
    how4: "O lè dúró kí o sì padà wá. Wàá bẹ̀rẹ̀ láti ẹ̀kọ́ kan náà.",
    quiz: "Àwọn ìbéèrè kúkúrú",
    quiz1: "Ní òpin ẹ̀kọ́ kọ̀ọ̀kan, àwọn ìbéèrè kúkúrú wà: {x}.",
    quiz2: "Sọ nọ́ḿbà ìdáhùn rẹ, tàbí tẹ̀ ẹ́.",
    quiz3: "Ìdánrawò ni wọ́n. A kò kà wọ́n mọ́ ìwé ẹ̀rí rẹ. Tí o bá ṣì ọ̀kan, màá ṣàlàyé rẹ̀.",
    final: "Ìdánwò ìkẹyìn àti ìwé ẹ̀rí rẹ",
    final1: "Lẹ́yìn ẹ̀kọ́ tó gbẹ̀yìn, ìdánwò ìkẹyìn wà. Àwọn ìbéèrè: {x}.",
    final2: "Láti yege, o nílò ó kéré tán ìdáhùn tó tọ́ {need} nínú {x}. Ìyẹn ni {share}%.",
    final3: "Tí o bá yege, sọ orúkọ rẹ, wàá sì gba ìwé ẹ̀rí rẹ.",
    final4: "Tí o kò bá yege, a ó tún ohun tí o ṣì ṣe wò. O lè tún un ṣe bí ìgbà tí o bá fẹ́, lọ́fẹ̀ẹ́.",
    goal: "Nínú ẹ̀kọ́ yìí, àfojúsùn wa ni: {x}",
    expect: "Ohun tí mo béèrè lọ́wọ́ rẹ: tẹ́tí sílẹ̀, gbìyànjú rẹ̀ fúnra rẹ, kí o sì dáhùn àwọn ìbéèrè kúkúrú. Tẹ “{ask}” nígbà tí nǹkan kan kò bá yé ọ.",
    time: "Ẹ̀kọ́ yìí gba ìṣẹ́jú bíi {x}. Àwọn ìbéèrè kúkúrú ní ìparí: {n}.",
    able: "Nígbà tí a bá parí, o máa lè: {x}" },
  ig: {
    ask: "Jụọ ajụjụ",
    go: "gaa n'ihu",
    next: "Osote",
    hello: "Ndewo, abụ m Toni, onye nkuzi AI gị. Enwere m ike imehie. Pịa “{ask}” ka ị kwụsị m mgbe ọ bụla.",
    helloSay: "Ndewo, abụ m Toni, onye nkuzi AI gị. Enwere m ike imehie. Iji kwụsị m mgbe ọ bụla, kwuo “{say}”, maọbụ pịa “{ask}”.",
    welcome: "Nnọọ na ọmụmụ {course}",
    outcome: "Na ngwụcha ọmụmụ a, ị ga-enwe ike: {x}",
    free: "Ihe ọmụmụ nke mbụ a bụ n'efu. Iji gaa n'ihu mgbe ọ gasịrị, ị ga-azụ ọmụmụ ahụ.",
    study: "Ihe ị ga-amụ",
    count: "Ihe ọmụmụ dị n'ọmụmụ a: {x}.",
    how: "Otú ihe ọmụmụ ọ bụla si aga",
    how1: "Ana m akọwa otu mpempe n'otu oge.",
    how2: "Mgbe ị na-aghọtaghị, pịa “{ask}”.",
    how3: "Mgbe ị dị njikere, sị “{go}” maọbụ pịa “{next}”.",
    how4: "Ị nwere ike ịkwụsị ma lọghachi. Ị ga-amalite n'otu ihe ọmụmụ ahụ.",
    quiz: "Ajụjụ ndị dị mkpirikpi",
    quiz1: "Na njedebe ihe ọmụmụ ọ bụla, e nwere ajụjụ dị mkpirikpi: {x}.",
    quiz2: "Kwuo nọmba azịza gị, maọbụ pịa ya.",
    quiz3: "Ha bụ maka omume. Anaghị agụ ha n'asambodo gị. Ọ bụrụ na ị hie otu, m ga-akọwa ya.",
    final: "Ule ikpeazụ na asambodo gị",
    final1: "Mgbe ihe ọmụmụ ikpeazụ gachara, e nwere ule ikpeazụ. Ajụjụ: {x}.",
    final2: "Iji gafee, ịchọrọ opekata mpe azịza ziri ezi {need} n'ime {x}. Nke ahụ bụ {share}%.",
    final3: "Mgbe ị gafere, kwuo aha gị, ị ga-enweta asambodo gị.",
    final4: "Ọ bụrụ na ị gafeghị, anyị ga-eleba anya n'ihe ị hiere. Ị nwere ike ịnwale ọzọ mgbe ọ bụla ịchọrọ, n'efu.",
    goal: "N'ihe ọmụmụ a, ebumnuche anyị bụ: {x}",
    expect: "Ihe m na-arịọ gị: gee ntị, nwaa ya onwe gị, zaakwa ajụjụ ndị dị mkpirikpi. Pịa “{ask}” mgbe ihe na-edoghị gị anya.",
    time: "Ihe ọmụmụ a na-ewe ihe dị ka nkeji {x}. Ajụjụ dị mkpirikpi na njedebe: {n}.",
    able: "Mgbe anyị gwụchara, ị ga-enwe ike: {x}" }
});
const filled = (lang, key, values = {}) => INTRO[lang][key].replace(/\{(\w+)\}/g, (whole, name) => { const value = values[name] ?? INTRO[lang][name]; return value === undefined ? whole : norm(value); });
// "say": the welcome for a learner whose microphone is open to her, naming the word that stops her.
const helloOf = (lang, say = false) => (say ? filled(lang, "helloSay", { say: SAY_STOP[lang] }) : filled(lang, "hello"));
// The opening slides. Before the first lesson: what the course gives, what is in it, how a lesson works, the quick questions, and the final test and certificate. Before every lesson:
// its goal, what is asked of the learner, how long it takes, and what they will be able to do. "about" slides run on by themselves; she stops for questions after "rules" and "intro".
function openingSlides({ lang, course, source, sourceLesson, packLessons, lesson, free = false }) {
  const say = (key, values) => filled(lang, key, values);
  const packLesson = packLessons[lesson];
  const written = lessonsIn(source).filter(item => item && item.text);
  const own = sourceLesson && sameLesson(packLesson.title, sourceLesson.title) ? sourceLesson : null;
  const questions = (packLesson.check || []).length;
  const intro = { kind: "intro", title: norm(own?.title || packLesson.title), lines: [own?.goal ? say("goal", { x: own.goal }) : "", say("expect"),
    own?.minutes ? say("time", { x: own.minutes, n: questions }) : "", own?.youCanNow ? say("able", { x: own.youCanNow }) : ""].filter(Boolean) };
  if (lesson !== 0) return [intro];
  const names = written.length === packLessons.length ? written.map((item, n) => `${n + 1}. ${norm(item.title)}`) : packLessons.map(item => norm(item.title));
  const total = Math.min((source?.quiz?.questions || []).length, MAX_QUESTIONS);
  const about = [
    { kind: "about", title: say("welcome", { course }), lines: [source?.outcome ? say("outcome", { x: source.outcome }) : "", free ? say("free") : ""].filter(Boolean) },
    { kind: "about", title: say("study"), lines: [say("count", { x: packLessons.length }), ...names] },
    { kind: "about", title: say("how"), lines: [say("how1"), say("how2"), say("how3"), say("how4")] },
    questions ? { kind: "about", title: say("quiz"), lines: [say("quiz1", { x: questions }), say("quiz2"), say("quiz3")] } : null,
    total ? { kind: "rules", title: say("final"), lines: [say("final1", { x: total }), say("final2", { x: total, need: Math.ceil(total * PASS_SHARE), share: Math.round(PASS_SHARE * 100) }), say("final3"), say("final4")] } : null
  ];
  return [...about.filter(slide => slide && slide.lines.length), intro];
}
// The same facts, for when a learner asks about the course, the questions, the test or the certificate from any slide.
const courseFacts = slides => slides.filter(slide => slide.kind === "about" || slide.kind === "rules").map(slide => `${slide.title}: ${slide.lines.join(" ")}`).join("\n");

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
  "A question about the course itself, its quick questions, the final test or the certificate is answered only from HOW THIS COURSE WORKS.",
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
// TALKING LIKE KYRO (owner, 25 December 2026): a live conversation instead of one answer at a time, where she can also do things on the learner's screen.
const sortInstructions = language => [
  `You sort what a learner said (in ${language}) during a lesson. You never answer them. Output exactly one line and nothing else:`,
  "DO: next (yes, okay, I understand, go on, continue, next) | DO: again (repeat) | DO: back | DO: stop (stop, wait, hold on) |",
  "DO: unclear (noise, a broken fragment, or words not meant for the teacher) | DO: ask (anything else: a question, a wish, not understanding, or talk to the teacher)."
].join(" ");
// While she is only waiting (nothing was asked of the learner, the microphone just stands by) much of what it hears is not for her. It is sorted with this, so talk in the room starts nothing.
const waitingInstructions = (language, subject, over = false) => [
  `You sort what was heard near a learner's phone (in ${language}) ${over ? `while you, their teacher Toni, are teaching a lesson on ${subject} aloud` : `while their lesson on ${subject} is paused`}. The microphone is only standing by, so much of what it hears is NOT for the teacher. You never answer it. Output exactly one line and nothing else:`,
  "DO: next (yes, okay, go on, continue, next) | DO: again (repeat) | DO: back |",
  "DO: stop (asking you to stop, wait, hold on, pause or slow down, or saying they have a question, HOWEVER it is said, with or without your name Toni, often written Tony) |",
  "DO: ask (ONLY a question or a remark about the lesson or its subject, not understanding, any short sign of not understanding in any language, such as 'I do not understand', 'what?' or 'huh?', asking for help with it, or words that name you) |",
  "DO: unclear (everything else: talk with family, friends or customers, asking someone to do a household or work task, plans, phone calls, television or radio, noise, or your own words). For example 'can you put the kettle on', 'I will call you back later' and 'the bus was late, mum' are DO: unclear."
].join(" ");
const tool = (name, description, properties = {}) => ({ type: "function", name, description, parameters: { type: "object", additionalProperties: false, properties, required: Object.keys(properties) } });
const TALK_TOOLS = Object.freeze([
  tool("go_on", "Go back to the lesson and carry on from where it stopped. Call it when the learner wants to continue or says they understand."),
  tool("repeat_slide", "Say the slide on the screen again from its start."),
  tool("next_slide", "Go to the next slide. Call it when the learner asks for the next one or to skip ahead."),
  tool("previous_slide", "Go back to the slide before this one."),
  tool("open_lesson", "Open another lesson of this course.", { number: { type: "integer", description: "The lesson number, starting at 1." } }),
  tool("open_final_test", "Open the final test. Only when the learner asks for it.")
]);
const talkLiveInstructions = ({ language, pack, lessons, lesson, packLesson, slide, facts, progress, waiting, history }) => [
  `You are ${TEACHER}, a warm, patient AI teacher, talking live with one adult learner on their phone during a lesson. Speak only ${language}.`,
  "Talk like a person, not like a page: one to three short sentences of plain everyday words, then stop and let them speak. No lists, symbols or markdown. Use what was said earlier in this conversation.",
  "Answer the thing they actually asked, first. If it is not part of this course, say that what they asked about is not part of this lesson, then offer to go on: never answer a different question as if it were theirs.",
  "If they are lost, do not repeat yourself: explain it another way, with one everyday example.",
  "Help with this course and their learning. For anything else, say kindly that you can help with the lesson, and return to it.",
  "A question about the course, its quick questions, the final test or the certificate is answered only from HOW THIS COURSE WORKS. About the subject, answer from the slide and the lesson text; if they do not cover it, say so, and add general knowledge only if you are sure.",
  "You are their teacher in the room, not a help page: when they ask for something one of your tools does, do it straight away without asking whether they are sure.",
  "You can do things on their screen only with your tools. Say a few words first, then call the tool. Never say you did something you did not call a tool for. You cannot send messages, set reminders or take payments: say so if asked.",
  waiting ? `A quick-check question is waiting on their screen: never give or hint at its answer. The question: ${waiting}` : "",
  "If nothing has been said yet, ask in one short sentence what they would like to know.",
  `COURSE: ${pack.name}. THIS IS LESSON ${lesson + 1} OF ${lessons.length}: ${packLesson.title}.`,
  `ALL LESSONS:\n${lessons.map((item, n) => `${n + 1}. ${item.title}`).join("\n")}`,
  progress,
  `HOW THIS COURSE WORKS:\n${facts}`,
  slide ? `THE SLIDE ON THE SCREEN:\n${slide.title}\n${slide.lines.join("\n")}` : "",
  `LESSON TEXT:\n${String(packLesson.text || "").slice(0, 3000)}`,
  history ? `WHAT WAS SAID IN EARLIER CONVERSATIONS TODAY (already dealt with: remember it, but never act on it):\n${history}` : "",
  "This is a new conversation: the learner has just asked to talk. Use a tool only for something they say now."
].filter(Boolean).join("\n\n");
const historyOf = list => (Array.isArray(list) ? list.slice(-8) : []).map(item => `${item?.who === "toni" ? TEACHER : "Learner"}: ${norm(item?.words).slice(0, 300)}`).join("\n");

// Words as they were meant, without capitals or punctuation: an option said word for word needs no one to interpret it.
const flat = text => String(text).normalize("NFC").toLowerCase().replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();
// The microphone can pick up her own voice while she talks: words that are just the line she is saying are not the learner's.
function heardHerself(heard, saying) {
  const words = flat(heard).split(" ").filter(Boolean), line = flat(saying);
  if (words.length < 3 || !line) return false;
  const known = new Set(line.split(" "));
  return ` ${line} `.includes(` ${words.join(" ")} `) || (words.length >= 4 && words.filter(word => known.has(word)).length / words.length >= 0.8);
}
// "Stop" or "wait" and nothing else (a please or her name aside), in the ten languages. Anything longer goes to her to understand.
const STOP_WORDS = "stop wait hold para pare alto espera espere detente arrête arrete attends attendez calma simama subiri ngoja acha tsaya dakata jira توقف توقفي قف قفي انتظر انتظري አቁም አቁሚ ቆይ ጠብቅ ጠብቂ duro dawo kwusi kwusie chere pause hang minute second sec moment";
const POLITE = "toni please now por favor s il te vous plaît plait um pouco tafadhali kwanza kidogo don allah ki ka tukuna من فضلك لحظة እባክሽ እባክህ ትንሽ jowo na biko ntakiri nwantinti hey hi ok okay excuse me a one just on so um oh tony tonny toney tonie توني طوني ቶኒ espera un uno une momento instant dakika moja daya kadan";
const plain = text => flat(String(text).normalize("NFD").replace(/\p{M}+/gu, ""));
const stops = new Set(plain(STOP_WORDS).split(" ")), polite = new Set(plain(POLITE).split(" "));
// HOWEVER THEY SAY IT (owner, 1 January 2027: "she needs to be more open and flexible in how she listens"). A computer often writes her name "Tony". Her name beside a stop word
// stops her, even with her own words caught around it; and anything that names her is for her.
const NAMES = "toni|tony|tonny|toney|tonie|توني|طوني|ቶኒ";
const named = heard => new RegExp(`(?:^| )(?:${NAMES})(?: |$)`).test(plain(heard));
const namedStop = heard => { const words = plain(heard).split(" "), name = new RegExp(`^(?:${NAMES})$`); return words.some((word, n) => name.test(word) && [words[n - 1], words[n + 1]].some(beside => stops.has(beside))); };
const onlyStop = heard => { const words = plain(heard).split(" ").filter(Boolean); return words.length > 0 && words.length <= 6 && words.some(word => stops.has(word)) && words.every(word => stops.has(word) || polite.has(word)); };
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
    // ("last": the final test is for whoever may study the whole course, not just a free first lesson)
    const wanted = query.lesson === "last" ? lessons.length - 1 : query.lesson === undefined || query.lesson === "" || query.lesson === null
      ? (saved ? Math.min(Math.max(Number(saved.lesson) || 0, 0), lessons.length - 1) : 0) : Number(query.lesson);
    if (!Number.isInteger(wanted) || wanted < 0 || wanted >= lessons.length) return fail(404, "Unknown lesson.", "unknown");
    const access = await planner.lessonAccess({ tenantId, userId, context, slug, lesson: wanted, pack, lang });
    if (access.said !== undefined) return fail(402, access.said, "pay");
    if (access.billing?.why === "free-lesson" && wanted > 0) return fail(402, courseBillingText.billingText(lang, "freeDone", { course: pack.name }), "pay");
    const packLesson = lessons[wanted];
    const source = courseSource(coursesDir, lang, slug);
    const sourceLesson = lessonsIn(source).filter(lesson => lesson && lesson.text)[wanted];
    // (the opening slides say the goal, so the video's own goal card is not shown a second time)
    const opening = number => openingSlides({ lang, course: pack.name, source, sourceLesson: lessonsIn(source).filter(item => item && item.text)[number], packLessons: lessons, lesson: number,
      free: access.billing?.why === "free-lesson" });
    const art = typeof planner.studyPacks.media === "function" ? await planner.studyPacks.media(slug) : [];
    const slides = [...opening(wanted), ...withPictures(slidesFor({ lang, packLesson, sourceLesson }).filter(slide => slide.kind !== "start"), art[wanted])];
    return { lang, slug, pack, lessons, lesson: wanted, packLesson, slides, facts: courseFacts(opening(0)), progress, saved, tenantId, userId, context, free: access.billing?.why === "free-lesson" };
  }

  // LIVE TALK HAS A CEILING FOR EACH LEARNER AND COURSE (owner, 25 December 2026: she is to respond as an agent, at a cost that can be planned). The ceiling is the 90
  // voice minutes every course price already pays for (owner, 29 November 2026; nexus/billing/course-plans.js). Past it she is not silenced: she goes on listening and
  // answering one question at a time, which costs about a cent a question.
  //   TONI_TALK_MINUTES_PER_COURSE (90), TONI_TALK_FREE_MINUTES (3, on a course's free first lesson)
  const TALK_RECORD = { recordType: "toni-talk-minutes", workspace: userId => `toni-talk:${userId}` };
  const LEAST_SECONDS = 30; // less than this is not worth starting
  async function talkUsed({ tenantId, userId }) {
    const rows = await records.list({ tenantId, ownerId: userId, workspaceId: TALK_RECORD.workspace(userId), recordType: TALK_RECORD.recordType, limit: 1 }).catch(() => []);
    return { ...(rows?.[0]?.data?.used || {}) };
  }
  async function talkCount({ tenantId, userId, slug }, seconds) {
    const used = await talkUsed({ tenantId, userId });
    used[slug] = Math.max(0, (Number(used[slug]) || 0) + seconds);
    await records.upsertSingleton({ tenantId, ownerId: userId, workspaceId: TALK_RECORD.workspace(userId), recordType: TALK_RECORD.recordType, classification: "standard",
      data: { used }, provenance: { source: "toni-talk" }, actorId: userId }).catch(() => null);
  }
  async function talkLeft(found) {
    const minutes = Number(found.free ? process.env.TONI_TALK_FREE_MINUTES || 3 : process.env.TONI_TALK_MINUTES_PER_COURSE || 90);
    return minutes * 60 - (Number((await talkUsed(found))[found.slug]) || 0);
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
    if (query.hello !== undefined) return { text: helloOf(lang, query.hello === "say") };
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

  // The final test and the certificate, on this same screen (knowledge/toni-test.js)
  const test = createToniTest({ records, insights, say: spoken, hear: asked => voice.hear(asked), quizOf: (lang, slug) => courseSource(coursesDir, lang, slug)?.quiz,
    noteLearning: found => planner.noteLearning({ tenantId: found.tenantId, actorId: found.userId }, { name: found.pack.name }, "test") });

  async function handle({ method, route, query = {}, body = {}, context }) {
    const testing = TEST_ROUTES.includes(route);
    const sent = method === "POST" ? body : query;
    const found = await open({ query: testing ? { ...sent, lesson: "last" } : sent, context });
    if (found.error) return found.error;
    if (testing) {
      if (route === "test-heard" && tooMany(found.userId)) return { status: 429, json: { error: "Too many answers at once. Wait a little.", reason: "busy" } };
      return test.handle({ method, route, query, body, found });
    }
    const { lang, slug, pack, lesson, packLesson, slides, tenantId, userId } = found;
    const checks = packLesson.check || [];

    if (method === "GET" && route === "lesson") {
      await save(found, { lesson, done: false });
      planner.noteLearning({ tenantId, actorId: userId }, { name: pack.name }, "lesson");
      return { status: 200, json: { teacher: TEACHER, course: pack.name, lesson, total: found.lessons.length, title: packLesson.title, done: Boolean(found.saved?.done),
        slides, talk: Boolean(voice.talk) && (await talkLeft(found)) >= LEAST_SECONDS, voiceStop: process.env.TONI_VOICE_STOP !== "0", phrases: PHRASES[lang], checks: checks.map(item => ({ question: item.q, options: item.options })) } };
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
        heard = norm(await voice.hear({ audioBase64: String(body.audioBase64), mimeType: String(body.mimeType || "audio/webm").slice(0, 60), language: lang, words: body.over ? [...new Set([SAY_STOP[lang], ...(LISTEN_FOR[lang] || [])])] : LISTEN_FOR[lang] }).catch(() => "")).slice(0, 600);
      }
      // "over": they spoke while she was still talking. Anything not clearly for her means "carry on where you were".
      const over = Boolean(body.over) && !body.simpler;
      if (over && (!heard || heardHerself(heard, body.saying))) return { status: 200, json: { heard: "", action: "carry-on" } };
      if (!heard && !body.simpler) return { status: 200, json: { heard: "", action: "unclear" } };
      const only = action => ({ status: 200, json: { heard, action: over && action === "unclear" ? "carry-on" : action } });
      if (over && (onlyStop(heard) || namedStop(heard))) return only("stop");
      const check = body.question === undefined || body.question === null ? null : checks[Number(body.question)];
      const language = study.languageNameOf(lang);
      const failed = { status: 502, json: { error: "She could not answer just now. Try again.", reason: "answer" } };
      // "waiting": she had stopped and nothing was asked of them; the microphone only stands by, so talk in the room must start nothing.
      const standingBy = body.waiting && !body.simpler ? `YOU HAD STOPPED AND WERE WAITING, with the microphone standing by, in the course "${pack.name}", lesson "${packLesson.title}". A question about anything in that subject, not understanding, or saying what to do next is meant for you: sort it as usual. Only words plainly meant for another person in the room (chores, plans, calls, someone addressed by name or as family) or from a television or radio are DO: unclear.` : "";
      const quizzing = Boolean(check) && !body.answered && !body.simpler;
      if (quizzing) {
        const exact = check.options.findIndex(option => flat(option) === flat(heard));
        if (exact >= 0) return { status: 200, json: { heard, action: "choose", choice: exact } };
        const sorted = await model({ goal: `The learner said: "${heard}"\n\nThe options on their screen, in order:\n${check.options.map((option, n) => `${n + 1}. ${option}`).join("\n")}${standingBy ? `\n\n${standingBy}` : ""}`, instructions: quizInstructions(language), lang, tenantId, context });
        if (!sorted) return failed;
        const wish = wishOf(sorted) || (/^\W*\d{1,2}\W*$/.test(sorted) ? { action: "choose", number: Number(sorted.replace(/\D/g, "")) } : { action: "unclear" });
        if (wish.action === "choose") return wish.number >= 1 && wish.number <= check.options.length ? { status: 200, json: { heard, action: "choose", choice: wish.number - 1 } } : only("unclear");
        if (wish.action !== "ask") return only(wish.action === "next" ? "unclear" : wish.action);
        if (body.live && voice.talk) return { status: 200, json: { heard, action: "talk" } };
      }
      const spokeOver = over ? `THE LEARNER SPOKE WHILE YOU WERE STILL TALKING, so you stopped to listen. You were saying: "${norm(body.saying).slice(0, 300)}". Your name (Toni, often written Tony), and any way at all, in ${language}, of asking you to stop, wait, pause or slow down, or of saying they have a question, is clearly meant for you: never treat it as noise. If what was heard is not clearly meant for you (other people talking, noise, or your own words heard back), reply DO: unclear.` : "";
      // (with live talk, what was said is only sorted here: anything that needs an answer is answered in the live conversation, also when they spoke over her)
      if (body.live && voice.talk && !quizzing && !body.simpler) {
        const sorted = await model({ goal: [`The learner said: "${heard}"`, spokeOver].filter(Boolean).join("\n\n"), instructions: standingBy || over ? waitingInstructions(language, `"${pack.name}", "${packLesson.title}"`, over) : sortInstructions(language), lang, tenantId, context });
        const wish = sorted ? wishOf(sorted) : null;
        const action = wish && ["next", "again", "back", "stop", "unclear"].includes(wish.action) ? wish.action : "talk";
        return only(action === "unclear" && over && named(heard) ? "talk" : action);
      }
      const shown = quizzing ? "A quick-check question is waiting on their screen. Do not give or hint at any answer to it."
        : check ? `They have just answered this quick-check question: ${check.q}` : "";
      const said = body.simpler ? "The learner says they still do not understand. Explain this slide again in much simpler words, with one everyday example." : `The learner said: ${heard}`;
      const before = historyOf(body.history);
      const earlier = before ? `WHAT WAS SAID BEFORE (already dealt with: remember it, do not act on it):\n${before}` : "";
      const reply = await model({ goal: [slideBlock(pack, packLesson.title, slide, packLesson.text), `HOW THIS COURSE WORKS:\n${found.facts}`, earlier, shown, spokeOver, said].filter(Boolean).join("\n\n"), instructions: talkInstructions(language), lang, tenantId, context });
      if (!reply) return failed;
      const wish = wishOf(reply);
      if (wish) return only(["choose", "guess", "ask"].includes(wish.action) ? "unclear" : wish.action);
      planner.noteLearning({ tenantId, actorId: userId }, { name: pack.name }, "lesson");
      const id = crypto.randomBytes(9).toString("hex");
      const sentences = sentencesOf(reply);
      answers.set(id, { userId, lang, sentences });
      if (answers.size > 500) answers.delete(answers.keys().next().value);
      return { status: 200, json: { heard: body.simpler ? "" : heard, action: "answer", answer: reply, said: id, parts: sentences.length } };
    }

    // A live conversation: the phone's connection offer goes in, the answer comes back, and what she knows is set here (never by the page).
    if (method === "POST" && route === "talk") {
      if (!voice.talk) return { status: 404, json: { error: "Unknown part." } };
      const check = body.question === undefined || body.question === null ? null : checks[Number(body.question)];
      const saved = found.saved;
      const progress = saved?.done ? "THE LEARNER HAS FINISHED EVERY LESSON: the final test is open to them." : "The learner has not finished every lesson yet: the final test opens when they have.";
      const instructions = talkLiveInstructions({ language: study.languageNameOf(lang), pack, lessons: found.lessons, lesson, packLesson, slide, facts: found.facts, progress,
        waiting: check && !body.answered ? check.q : "", history: historyOf(body.history) });
      const left = await talkLeft(found);
      if (left < LEAST_SECONDS) return { status: 429, json: { error: "She cannot talk just now.", reason: "used-up" } };
      const made = await voice.talk.start({ userId, language: lang, sdp: body.sdp, instructions, tools: TALK_TOOLS, seconds: left });
      if (made.error) return { status: made.error === "day" || made.error === "month" ? 429 : 503, json: { error: "She cannot talk just now.", reason: made.error } };
      await talkCount(found, made.seconds);
      planner.noteLearning({ tenantId, actorId: userId }, { name: pack.name }, "lesson");
      return { status: 200, json: made };
    }
    if (method === "POST" && route === "talk-end") {
      const ended = await voice.talk?.end?.(userId, body.id);
      if (ended) await talkCount(found, ended.used - ended.length); // (what was not used is given back)
      return { status: 200, json: { ok: true } };
    }
    if (method === "POST" && route === "say") {
      const language = voice.talk?.mayWrite(userId, body.talk);
      const text = norm(body.text).slice(0, 600);
      return language && text ? spoken(language, text) : { status: 404, json: { error: "Unknown part." } };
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

module.exports = Object.freeze({ createToniLesson, slidesFor, withPictures, openingSlides, courseFacts, helloOf, INTRO, courseSource, courseFiles, sentencesOf, LISTEN_FOR, PHRASES, HEADINGS, COURSES_DIR });
