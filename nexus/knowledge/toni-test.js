"use strict";
// THE FINAL TEST ON TONI'S OWN SCREEN (owner, 25 December 2026: no still pictures, one screen for a learner who reads little). The questions are the course's own final quiz,
// in its own language, from the course files, each with why the right answer is right. Same rules as the spoken test (knowledge/koachlearn-final-test.js): one question at a
// time, 70% passes, never "failed", free retakes, a certificate with a number anyone can check. Which option is right is never sent before the test is over, the score is
// worked out here, and no paid model is asked anything.
//   GET  lesson/test         ?lang&course                          -> where this learner is: a question | name | certificate
//   POST lesson/test         { n, choice }                         -> the next question, or the result
//   POST lesson/test-heard   { n, audioBase64, mimeType }          -> { heard, choice }   (a spoken answer)
//   GET  lesson/test-audio   ?what=question|review|passed|notyet|certificate
//   POST lesson/certificate  { name }                              -> the certificate

const crypto = require("crypto");
const study = require("./koachlearn-study.js");
const rules = require("./koachlearn-final-test.js");
const certificates = require("./koachlearn-certificate.js");

const KEYS = ["title", "speak", "sayNumber", "passed", "notYet", "score", "nameAsk", "makeCert", "certReady", "certNumber", "seeCert", "missed", "rightAnswer", "tryAgain", "toLessons", "none", "sayName"];
const words = list => Object.freeze(Object.fromEntries(KEYS.map((key, n) => [key, list[n]])));
const WORDS = Object.freeze({
  en: words(["Final test", "Say my answer", "Say the number, or tap your answer.", "You passed!", "Not yet. You can try again, free.", "{right} of {total} right", "What name goes on your certificate?", "Make my certificate", "Your certificate is ready.", "Certificate number", "See my certificate", "Show what I missed", "The right answer is:", "Try the test again", "Back to the lessons", "The final test is not ready for this course.", "Say my name"]),
  es: words(["Examen final", "Decir mi respuesta", "Di el número o toca tu respuesta.", "¡Aprobaste!", "Todavía no. Puedes intentarlo otra vez, gratis.", "{right} de {total} bien", "¿Qué nombre va en tu certificado?", "Hacer mi certificado", "Tu certificado está listo.", "Número de certificado", "Ver mi certificado", "Ver lo que fallé", "La respuesta correcta es:", "Hacer el examen otra vez", "Volver a las lecciones", "El examen final de este curso no está listo.", "Decir mi nombre"]),
  fr: words(["Test final", "Dire ma réponse", "Dites le numéro ou touchez votre réponse.", "Vous avez réussi !", "Pas encore. Vous pouvez réessayer, c’est gratuit.", "{right} bonnes réponses sur {total}", "Quel nom mettre sur votre certificat ?", "Faire mon certificat", "Votre certificat est prêt.", "Numéro du certificat", "Voir mon certificat", "Voir mes erreurs", "La bonne réponse est :", "Refaire le test", "Revenir aux leçons", "Le test final de ce cours n’est pas prêt.", "Dire mon nom"]),
  pt: words(["Prova final", "Falar minha resposta", "Diga o número ou toque na sua resposta.", "Você passou!", "Ainda não. Você pode tentar de novo, de graça.", "{right} de {total} certas", "Que nome vai no seu certificado?", "Fazer meu certificado", "Seu certificado está pronto.", "Número do certificado", "Ver meu certificado", "Ver o que errei", "A resposta certa é:", "Fazer a prova de novo", "Voltar às lições", "A prova final deste curso não está pronta.", "Falar meu nome"]),
  sw: words(["Mtihani wa mwisho", "Sema jibu langu", "Sema namba, au gusa jibu lako.", "Umefaulu!", "Bado. Unaweza kujaribu tena, bure.", "Sahihi {right} kati ya {total}", "Jina gani liandikwe kwenye cheti chako?", "Tengeneza cheti changu", "Cheti chako kiko tayari.", "Namba ya cheti", "Ona cheti changu", "Ona niliyokosea", "Jibu sahihi ni:", "Fanya mtihani tena", "Rudi kwenye masomo", "Mtihani wa mwisho wa kozi hii haujawa tayari.", "Sema jina langu"]),
  ha: words(["Jarrabawar ƙarshe", "Faɗi amsata", "Faɗi lambar, ko danna amsarka.", "Ka ci!", "Ba tukuna ba. Za ka iya sake gwadawa, kyauta.", "Daidai {right} cikin {total}", "Wane suna za a rubuta a takardar shaidarka?", "Yi takardar shaidata", "Takardar shaidarka ta shirya.", "Lambar takardar shaida", "Duba takardar shaidata", "Nuna abin da na rasa", "Amsar daidai ita ce:", "Sake yin jarrabawar", "Koma darussan", "Jarrabawar ƙarshe ta wannan kwas ba ta shirya ba.", "Faɗi sunana"]),
  yo: words(["Ìdánwò ìkẹyìn", "Sọ ìdáhùn mi", "Sọ nọ́mbà náà, tàbí tẹ ìdáhùn rẹ.", "O ti yege!", "Kò tíì tó. O lè tún gbìyànjú, lọ́fẹ̀ẹ́.", "{right} nínú {total} ló tọ́", "Orúkọ wo ni ká kọ sórí ìwé-ẹ̀rí rẹ?", "Ṣe ìwé-ẹ̀rí mi", "Ìwé-ẹ̀rí rẹ ti ṣetán.", "Nọ́mbà ìwé-ẹ̀rí", "Wo ìwé-ẹ̀rí mi", "Fi ohun tí mo ṣì hàn", "Ìdáhùn tó tọ́ ni:", "Tún ìdánwò náà ṣe", "Padà sí àwọn ẹ̀kọ́", "Ìdánwò ìkẹyìn ẹ̀kọ́ yìí kò tíì ṣetán.", "Sọ orúkọ mi"]),
  ig: words(["Ule ikpeazụ", "Kwuo azịza m", "Kwuo nọmba ahụ, ma ọ bụ pịa azịza gị.", "Ị gafere!", "Ọ dịbeghị. Ị nwere ike ịnwa ọzọ, n'efu.", "{right} n'ime {total} ziri ezi", "Olee aha a ga-ede n'asambodo gị?", "Mee asambodo m", "Asambodo gị adịla njikere.", "Nọmba asambodo", "Lee asambodo m", "Gosi ihe m zahiere", "Azịza ziri ezi bụ:", "Were ule ahụ ọzọ", "Laghachi n'ihe ọmụmụ", "Ule ikpeazụ nke ọmụmụ a adịbeghị njikere.", "Kwuo aha m"]),
  am: words(["የመጨረሻ ፈተና", "መልሴን ልናገር", "ቁጥሩን ይናገሩ፣ ወይም መልስዎን ይንኩ።", "አልፈዋል!", "ገና አልደረሱም። በነጻ እንደገና መሞከር ይችላሉ።", "ከ{total} {right} ትክክል", "በምስክር ወረቀትዎ ላይ የትኛው ስም ይጻፍ?", "የምስክር ወረቀቴን አዘጋጅ", "የምስክር ወረቀትዎ ዝግጁ ነው።", "የምስክር ወረቀት ቁጥር", "የምስክር ወረቀቴን አሳይ", "የሳትኩትን አሳይ", "ትክክለኛው መልስ፦", "ፈተናውን እንደገና ውሰድ", "ወደ ትምህርቶቹ ተመለስ", "የዚህ ኮርስ የመጨረሻ ፈተና ገና አልተዘጋጀም።", "ስሜን ልናገር"]),
  ar: words(["الاختبار النهائي", "قل إجابتي", "قل الرقم أو اضغط على إجابتك.", "لقد نجحت!", "ليس بعد. يمكنك المحاولة مرة أخرى مجانًا.", "{right} من {total} صحيحة", "ما الاسم الذي نكتبه على شهادتك؟", "أنشئ شهادتي", "شهادتك جاهزة.", "رقم الشهادة", "اعرض شهادتي", "أرني ما أخطأت فيه", "الإجابة الصحيحة هي:", "أعد الاختبار", "العودة إلى الدروس", "الاختبار النهائي لهذه الدورة غير جاهز.", "قل اسمي"])
});

function createToniTest({ records, quizOf, hear, say, insights = null, noteLearning = () => {} }) {
  const running = new Map(); // the test each learner is in (answers are kept here, never on the phone)
  const results = new Map(); // what they missed last time, so it can be read to them
  const keep = (map, key, value) => { map.delete(key); map.set(key, value); if (map.size > 5000) map.delete(map.keys().next().value); };
  const scoreLine = (w, result) => w.score.replace("{right}", result.right).replace("{total}", result.total);

  const questionView = state => {
    const q = rules.current(state);
    return { stage: "question", id: state.id, attempt: state.attempt, n: state.at + 1, total: state.questions.length, need: rules.need(state.questions.length), question: q.q, options: q.options.slice() };
  };
  const certificateView = (found, final, w) => ({ stage: "certificate", id: final.certificate, right: final.best, total: final.total,
    certificate: { number: final.certificate, url: certificates.certificateUrl(final.certificate) }, words: w });

  function begin(found, key, final) {
    const state = rules.startTest(quizOf(found.lang, found.slug), { attempt: (Number(final?.attempts) || 0) + 1 });
    if (state) { state.id = crypto.randomBytes(8).toString("hex"); keep(running, key, state); }
    return state;
  }

  async function record(found, final) {
    const { lang, slug, pack, lessons, saved, progress, tenantId, userId } = found;
    await study.saveProgress(records, { tenantId, userId }, { slug, lang, name: pack.name, courseId: saved?.courseId || null, lesson: saved?.lesson ?? lessons.length - 1, total: lessons.length, done: true, final }, progress);
  }

  // found: the lesson door's own checks have passed for this learner and course (knowledge/toni-lesson.js)
  async function handle({ method, route, query = {}, body = {}, found }) {
    const { lang, slug, tenantId, userId, context, saved } = found;
    const w = WORDS[lang], key = `${userId}|${slug}|${lang}`, final = saved?.final || null;
    const none = { status: 404, json: { error: w.none, reason: "no-test" } };

    if (route === "test" && method === "GET") {
      if (final?.certificate) return { status: 200, json: certificateView(found, final, w) };
      let state = running.get(key);
      if (!state && final?.passed) return { status: 200, json: { stage: "name", id: "passed", right: final.best, total: final.total, name: context.name || "", words: w } };
      state = state || begin(found, key, final);
      return state ? { status: 200, json: { ...questionView(state), words: w } } : none;
    }

    if (route === "test" && method === "POST") {
      const state = running.get(key);
      if (!state) return { status: 409, json: { error: w.title, reason: "start-again" } };
      const q = rules.current(state), choice = Number(body.choice);
      // (a tap sent twice, or an old screen: the question they are really on is shown again)
      if (Number(body.n) !== state.at + 1 || !Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return { status: 200, json: { ...questionView(state), words: w } };
      state.answers.push(choice); state.at += 1;
      noteLearning(found);
      if (state.at < state.questions.length) return { status: 200, json: { ...questionView(state), words: w } };
      running.delete(key);
      const result = rules.grade(state);
      await record(found, { attempts: state.attempt, best: Math.max(Number(final?.best) || 0, result.right), total: result.total, passed: Boolean(final?.passed || result.passed), lastAt: new Date().toISOString(),
        ...(final?.certificate ? { certificate: final.certificate } : {}) });
      if (insights) await insights.recordCheck({ tenantId, userId }, { lang, slug, check: result.passed ? "right" : "wrong" }).catch(() => null);
      const missed = result.missed.map(index => { const item = state.questions[index]; return { question: item.q, answer: item.options[item.answer], why: String(item.why || "") }; });
      keep(results, key, { id: state.id, result, missed });
      const shared = { id: state.id, right: result.right, total: result.total, need: result.need, words: w };
      return { status: 200, json: result.passed ? { stage: "name", ...shared, name: context.name || "" } : { stage: "review", ...shared, missed } };
    }

    const writeDown = async words => {
      const audio = String(body.audioBase64 || "");
      return audio && audio.length < 4_000_000 ? String(await hear({ audioBase64: audio, mimeType: String(body.mimeType || "audio/webm").slice(0, 60), language: lang, words }).catch(() => "")).slice(0, 300) : "";
    };

    // (the name for the certificate, said instead of typed: the learner sees it written and can change it before the certificate is made)
    if (route === "test-heard" && method === "POST" && body.name === true) {
      if (!final?.passed) return { status: 409, json: { error: w.title, reason: "not-passed" } };
      const name = certificates.cleanName(await writeDown());
      return { status: 200, json: { name, ...(name ? {} : { message: rules.testText(lang, "nameAgain") }) } };
    }

    if (route === "test-heard" && method === "POST") {
      const state = running.get(key);
      if (!state || Number(body.n) !== state.at + 1) return { status: 200, json: { heard: "", choice: null, message: w.sayNumber } };
      const options = rules.current(state).options;
      const heard = await writeDown(options);
      const choice = heard ? rules.answerFrom(heard, options) : null;
      return { status: 200, json: { heard, choice, ...(choice === null ? { message: rules.testText(lang, "notHeard", { max: options.length }) } : {}) } };
    }

    if (route === "test-audio" && method === "GET") {
      const what = String(query.what || "");
      let text = "";
      if (what === "question") {
        const state = running.get(key);
        // (the question and its numbered options, without "question 3 of 20": a second try has a new order, and each question is recorded only once)
        if (state && state.id === query.id && Number(query.n) === state.at + 1) { const q = rules.current(state); text = `${q.q}\n${q.options.map((option, n) => `${n + 1}. ${option}`).join("\n")}`; }
      } else if (what === "certificate") text = w.certReady;
      else if (what === "passed" && final?.passed) text = `${w.passed} ${scoreLine(w, { right: final.best, total: final.total })}. ${w.nameAsk}`;
      else {
        const last = results.get(key);
        if (last && last.id === query.id && what === "notyet") text = `${w.notYet} ${scoreLine(w, last.result)}.`;
        const item = last && last.id === query.id && what === "review" ? last.missed[Number(query.i)] : null;
        if (item) text = `${item.question} ${w.rightAnswer} ${item.answer}. ${item.why}`;
      }
      return text ? say(lang, text) : { status: 404, json: { error: "Unknown part." } };
    }

    if (route === "certificate" && method === "POST") {
      if (final?.certificate) return { status: 200, json: certificateView(found, final, w) };
      if (!final?.passed) return { status: 409, json: { error: w.title, reason: "not-passed" } };
      const name = certificates.cleanName(body.name);
      if (!name) return { status: 400, json: { error: rules.testText(lang, "nameAgain"), reason: "name" } };
      const made = await certificates.issueCertificate(records, { userId }, { name, course: found.pack.name, slug, lang, right: final.best, total: final.total });
      if (!made) return { status: 503, json: { error: w.title, reason: "certificate" } };
      const now = { ...final, certificate: made.number };
      await record(found, now);
      return { status: 200, json: certificateView(found, now, w) };
    }

    return { status: 404, json: { error: "Not found." } };
  }

  return Object.freeze({ handle });
}

module.exports = Object.freeze({ createToniTest, WORDS, ROUTES: Object.freeze(["test", "test-heard", "test-audio", "certificate"]) });
