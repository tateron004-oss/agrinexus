"use strict";
// A Koach Learn course's FINAL TEST, taken with Kyro (owner, 3 Dec 2026: "what if they want to take the course again, because they failed it or because they didn't understand ...
// there is going to be a lot of people taking courses that are not good students. we really need to make this easy for successes and failures").
//
// How it goes, for a learner who reads little and may fail:
//   - One question at a time, read aloud, with its options numbered. The learner says the number (or the answer's words), or taps a big numbered button.
//   - The questions are the course's own final quiz on Koach Learn (knowledge/koachlearn-materials.js). They are kept on the server: the page is sent the question and its options,
//     never which one is right, and the score is worked out here, never by the AI model.
//   - 70% passes. Passing: the learner says the name for the certificate, and Kyro gives it (knowledge/koachlearn-certificate.js).
//   - Not yet: never "failed". Kyro says the score and how many were needed, then goes over each question they missed, one at a time: the question, the right answer, and why
//     (taught from the course's own lessons). Then they can take the test again at once, as often as they need, free; or go back to any lesson first. The best score is kept.
//
//   finalTestRequest(text) is in public/kyro-koachlearn-study.js (the page and the server read the same words).
//   startTest(finalQuiz, { attempt, random }) -> state      answerFrom(said, options) -> index | null      grade(state) -> { right, total, need, passed, missed }
//   questionText(lang, state) / testText(lang, key, values)

const PASS_SHARE = 0.7;
const MAX_QUESTIONS = 30;

// ---- the test itself ----
function shuffled(list, random) { const out = list.slice(); for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; }
function startTest(finalQuiz, { attempt = 1, random = Math.random } = {}) {
  const questions = ((finalQuiz && finalQuiz.questions) || []).filter(q => q && q.q && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length).slice(0, MAX_QUESTIONS);
  if (!questions.length) return null;
  // (a second try asks the same questions in a new order, so it is learning that is tested, not the order remembered)
  const order = attempt > 1 ? shuffled(questions.map((_, n) => n), random) : questions.map((_, n) => n);
  return { phase: "asking", attempt, questions, order, at: 0, answers: [], missed: [], reviewAt: 0, misses: 0 };
}
const need = total => Math.ceil(total * PASS_SHARE);
function grade(state) {
  const total = state.questions.length;
  const missed = [];
  let right = 0;
  state.order.forEach((questionIndex, n) => { if (state.answers[n] === state.questions[questionIndex].answer) right += 1; else missed.push(questionIndex); });
  return { right, total, need: need(total), passed: right >= need(total), missed };
}
const current = state => (state && state.phase === "asking" ? state.questions[state.order[state.at]] : null);

// ---- reading the learner's answer: a number (said as a digit or a word, in the 10 languages), or the answer's own words ----
const fold = text => String(text || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[ƙ]/g, "k").replace(/[ɗ]/g, "d").replace(/[ɓ]/g, "b").replace(/[ة]/g, "ه").replace(/[أإآ]/g, "ا")
  .replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const NUMBER = {
  one: 1, two: 2, three: 3, four: 4, five: 5, first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
  uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, primera: 1, primero: 1, segunda: 2, segundo: 2, tercera: 3, tercero: 3, cuarta: 4, cuarto: 4,
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, premier: 1, premiere: 1, deuxieme: 2, troisieme: 3, quatrieme: 4,
  um: 1, uma: 1, dois: 2, duas: 2, quatro: 4, primeiro: 1, primeira: 1, terceiro: 3, terceira: 3, quarto: 4, quarta: 4,
  moja: 1, mbili: 2, tatu: 3, nne: 4, tano: 5, kwanza: 1, pili: 2,
  daya: 1, biyu: 2, uku: 3, hudu: 4, biyar: 5, farko: 1,
  okan: 1, kan: 1, eji: 2, meji: 2, eta: 3, meta: 3, erin: 4, merin: 4, arun: 5, marun: 5, akoko: 1, ekeji: 2, iketa: 3, ikerin: 4,
  otu: 1, abuo: 2, ato: 3, ano: 4, ise: 5, mbu: 1,
  "واحد": 1, "الاول": 1, "اثنين": 2, "اثنان": 2, "الثاني": 2, "ثلاثه": 3, "الثالث": 3, "اربعه": 4, "الرابع": 4, "خمسه": 5,
  "አንድ": 1, "ሁለት": 2, "ሶስት": 3, "ሦስት": 3, "አራት": 4, "አምስት": 5, "አንደኛ": 1, "ሁለተኛ": 2, "ሶስተኛ": 3, "ሦስተኛ": 3, "አራተኛ": 4
};
const ORDINAL = new Set(["first", "second", "third", "fourth", "fifth", "primera", "primero", "segunda", "segundo", "tercera", "tercero", "cuarta", "cuarto", "premier", "premiere", "deuxieme", "troisieme",
  "quatrieme", "primeiro", "primeira", "terceiro", "terceira", "quarto", "quarta", "kwanza", "pili", "farko", "akoko", "ekeji", "iketa", "ikerin", "mbu", "الاول", "الثاني", "الثالث", "الرابع",
  "አንደኛ", "ሁለተኛ", "ሶስተኛ", "ሦስተኛ", "አራተኛ"]);
const ARABIC_DIGITS = { "١": 1, "٢": 2, "٣": 3, "٤": 4, "٥": 5, "٦": 6 };
function answerFrom(said, options) {
  const count = Array.isArray(options) ? options.length : 0;
  if (!count) return null;
  const text = fold(String(said || "").replace(/[١-٦]/g, digit => String(ARABIC_DIGITS[digit])));
  if (!text) return null;
  // the answer's own words (the whole option said, or said inside a sentence), when exactly one option matches
  const folded = options.map(fold);
  const exact = folded.findIndex(option => option && option === text);
  if (exact >= 0) return exact;
  const inside = folded.map((option, n) => (option.length >= 3 && (` ${text} `).includes(` ${option} `) ? n : -1)).filter(n => n >= 0);
  if (inside.length === 1) return inside[0];
  // a number: a digit, or a number word ("number two", "the second one", "namba mbili", "lamba biyu", "ቁጥር ሁለት")
  const numbers = []; const ordinals = [];
  for (const word of text.split(" ")) {
    if (/^\d{1,2}$/.test(word)) numbers.push(Number(word));
    else if (Object.prototype.hasOwnProperty.call(NUMBER, word) && NUMBER[word] > 0) (ORDINAL.has(word) ? ordinals : numbers).push(NUMBER[word]);
  }
  // ("the second one": the ordinal is the answer, and "one" only stands for it)
  const pick = list => { const wanted = [...new Set(list)].filter(n => n >= 1 && n <= count); return wanted.length === 1 ? wanted[0] - 1 : null; };
  return ordinals.length ? pick(ordinals) : pick(numbers);
}

// ---- Kyro's sentences (machine-drafted, like the courses; the owner accepts this for now) ----
const TEXT = Object.freeze({
  en: { offer: "You have finished every lesson of {course}. When you are ready, say \"start the final test\". It is free, and you can take it again as many times as you need.",
    start: "The final test for {course}: {total} questions. Take your time. For each one, say or tap the number of your answer.", again: "Try number {attempt} of the final test for {course}: the same {total} questions, in a new order. Take your time.",
    question: "Question {n} of {total}.", notHeard: "I did not catch your answer. Say or tap a number from 1 to {max}.",
    passed: "Well done! You passed: {right} out of {total}. What name should go on your certificate? Say it or type it.",
    certificate: "Congratulations, {name}! Your certificate for {course} is ready. Its number is {number}. Anyone can check it here: {url}",
    notYet: "You got {right} out of {total}. You need {need} to pass. That is okay: many people need more than one try, and you can try again for free. First, let us look at the questions you missed, one at a time.",
    review: "Question: {q}\nThe right answer is: {answer}.", reviewNext: "Say \"next\" when you are ready for the next one.",
    reviewDone: "That was the last one. When you are ready, say \"start the final test\" to try again. It is free. You can also go back to any lesson first: say \"lesson\" and its number.",
    paused: "The final test is paused. Say \"start the final test\" whenever you want to begin again.", none: "The final test for {course} is not ready in Kyro yet. You can take it on Koach Learn.",
    noCourse: "Which course is the test for? Say \"help me study\" and the course name first.", nameAgain: "Please say the name to put on your certificate." },
  es: { offer: "Has terminado todas las lecciones de {course}. Cuando estés listo, di «empezar el examen final». Es gratis y puedes repetirlo todas las veces que necesites.",
    start: "El examen final de {course}: {total} preguntas. Tómate tu tiempo. En cada una, di o toca el número de tu respuesta.", again: "Intento número {attempt} del examen final de {course}: las mismas {total} preguntas, en otro orden. Tómate tu tiempo.",
    question: "Pregunta {n} de {total}.", notHeard: "No entendí tu respuesta. Di o toca un número del 1 al {max}.",
    passed: "¡Muy bien! Aprobaste: {right} de {total}. ¿Qué nombre ponemos en tu certificado? Dilo o escríbelo.",
    certificate: "¡Felicidades, {name}! Tu certificado de {course} está listo. Su número es {number}. Cualquiera puede comprobarlo aquí: {url}",
    notYet: "Sacaste {right} de {total}. Necesitas {need} para aprobar. No pasa nada: mucha gente necesita más de un intento, y puedes volver a intentarlo gratis. Primero, veamos una por una las preguntas que fallaste.",
    review: "Pregunta: {q}\nLa respuesta correcta es: {answer}.", reviewNext: "Di «siguiente» cuando estés listo para la próxima.",
    reviewDone: "Esa fue la última. Cuando estés listo, di «empezar el examen final» para intentarlo de nuevo. Es gratis. También puedes volver antes a cualquier lección: di «lección» y su número.",
    paused: "El examen final está en pausa. Di «empezar el examen final» cuando quieras volver a empezar.", none: "El examen final de {course} todavía no está listo en Kyro. Puedes hacerlo en Koach Learn.",
    noCourse: "¿De qué curso es el examen? Primero di «ayúdame a estudiar» y el nombre del curso.", nameAgain: "Por favor, di el nombre que irá en tu certificado." },
  fr: { offer: "Vous avez terminé toutes les leçons de {course}. Quand vous êtes prêt, dites « commencer le test final ». C'est gratuit, et vous pouvez le refaire autant de fois qu'il le faut.",
    start: "Le test final de {course} : {total} questions. Prenez votre temps. Pour chacune, dites ou touchez le numéro de votre réponse.", again: "Essai numéro {attempt} du test final de {course} : les mêmes {total} questions, dans un autre ordre. Prenez votre temps.",
    question: "Question {n} sur {total}.", notHeard: "Je n'ai pas compris votre réponse. Dites ou touchez un numéro de 1 à {max}.",
    passed: "Bravo ! Vous avez réussi : {right} sur {total}. Quel nom faut-il mettre sur votre certificat ? Dites-le ou écrivez-le.",
    certificate: "Félicitations, {name} ! Votre certificat pour {course} est prêt. Son numéro est {number}. Tout le monde peut le vérifier ici : {url}",
    notYet: "Vous avez eu {right} sur {total}. Il en faut {need} pour réussir. Ce n'est pas grave : beaucoup de gens ont besoin de plus d'un essai, et vous pouvez réessayer gratuitement. D'abord, revoyons une par une les questions manquées.",
    review: "Question : {q}\nLa bonne réponse est : {answer}.", reviewNext: "Dites « suivante » quand vous êtes prêt pour la prochaine.",
    reviewDone: "C'était la dernière. Quand vous êtes prêt, dites « commencer le test final » pour réessayer. C'est gratuit. Vous pouvez aussi revenir d'abord à une leçon : dites « leçon » et son numéro.",
    paused: "Le test final est en pause. Dites « commencer le test final » quand vous voulez recommencer.", none: "Le test final de {course} n'est pas encore prêt dans Kyro. Vous pouvez le passer sur Koach Learn.",
    noCourse: "Pour quel cours est ce test ? Dites d'abord « aide-moi à étudier » et le nom du cours.", nameAgain: "Dites, s'il vous plaît, le nom à mettre sur votre certificat." },
  pt: { offer: "Você terminou todas as lições de {course}. Quando estiver pronto, diga \"começar o teste final\". É grátis, e você pode refazê-lo quantas vezes precisar.",
    start: "O teste final de {course}: {total} perguntas. Com calma. Em cada uma, diga ou toque o número da sua resposta.", again: "Tentativa número {attempt} do teste final de {course}: as mesmas {total} perguntas, em outra ordem. Com calma.",
    question: "Pergunta {n} de {total}.", notHeard: "Não entendi sua resposta. Diga ou toque um número de 1 a {max}.",
    passed: "Muito bem! Você passou: {right} de {total}. Que nome devemos pôr no seu certificado? Diga ou escreva.",
    certificate: "Parabéns, {name}! Seu certificado de {course} está pronto. O número dele é {number}. Qualquer pessoa pode conferir aqui: {url}",
    notYet: "Você acertou {right} de {total}. Precisa de {need} para passar. Tudo bem: muita gente precisa de mais de uma tentativa, e você pode tentar de novo de graça. Primeiro, vamos ver uma por uma as perguntas que você errou.",
    review: "Pergunta: {q}\nA resposta certa é: {answer}.", reviewNext: "Diga \"próxima\" quando estiver pronto para a próxima.",
    reviewDone: "Essa foi a última. Quando estiver pronto, diga \"começar o teste final\" para tentar de novo. É grátis. Você também pode voltar antes a qualquer lição: diga \"lição\" e o número dela.",
    paused: "O teste final está pausado. Diga \"começar o teste final\" quando quiser recomeçar.", none: "O teste final de {course} ainda não está pronto no Kyro. Você pode fazê-lo na Koach Learn.",
    noCourse: "O teste é de qual curso? Primeiro diga \"me ajude a estudar\" e o nome do curso.", nameAgain: "Por favor, diga o nome que vai no seu certificado." },
  sw: { offer: "Umemaliza masomo yote ya {course}. Ukiwa tayari, sema \"anza mtihani wa mwisho\". Ni bure, na unaweza kuufanya tena mara nyingi kadiri unavyohitaji.",
    start: "Mtihani wa mwisho wa {course}: maswali {total}. Usiwe na haraka. Kwa kila swali, sema au gusa namba ya jibu lako.", again: "Jaribio la {attempt} la mtihani wa mwisho wa {course}: maswali yale yale {total}, kwa mpangilio mpya. Usiwe na haraka.",
    question: "Swali la {n} kati ya {total}.", notHeard: "Sikusikia jibu lako vizuri. Sema au gusa namba kuanzia 1 hadi {max}.",
    passed: "Hongera! Umefaulu: {right} kati ya {total}. Jina gani liandikwe kwenye cheti chako? Lisema au uliandike.",
    certificate: "Hongera, {name}! Cheti chako cha {course} kiko tayari. Namba yake ni {number}. Mtu yeyote anaweza kukihakiki hapa: {url}",
    notYet: "Umepata {right} kati ya {total}. Unahitaji {need} ili kufaulu. Si vibaya: watu wengi huhitaji kujaribu zaidi ya mara moja, na unaweza kujaribu tena bure. Kwanza, tuangalie maswali uliyokosa, moja baada ya jingine.",
    review: "Swali: {q}\nJibu sahihi ni: {answer}.", reviewNext: "Sema \"inayofuata\" ukiwa tayari kwa swali linalofuata.",
    reviewDone: "Hilo lilikuwa la mwisho. Ukiwa tayari, sema \"anza mtihani wa mwisho\" ili kujaribu tena. Ni bure. Unaweza pia kurudi kwanza kwenye somo lolote: sema \"somo\" na namba yake.",
    paused: "Mtihani wa mwisho umesimamishwa. Sema \"anza mtihani wa mwisho\" wakati wowote unapotaka kuanza tena.", none: "Mtihani wa mwisho wa {course} bado haujawa tayari kwenye Kyro. Unaweza kuufanya kwenye Koach Learn.",
    noCourse: "Mtihani ni wa kozi gani? Kwanza sema \"nifundishe\" na jina la kozi.", nameAgain: "Tafadhali sema jina la kuandika kwenye cheti chako." },
  ar: { offer: "لقد أنهيت كل دروس {course}. عندما تكون مستعدًا، قل «ابدأ الاختبار النهائي». إنه مجاني، ويمكنك إعادته كلما احتجت.",
    start: "الاختبار النهائي لـ {course}: {total} سؤالًا. خذ وقتك. في كل سؤال، قل رقم إجابتك أو المسه.", again: "المحاولة رقم {attempt} للاختبار النهائي لـ {course}: الأسئلة نفسها ({total})، بترتيب جديد. خذ وقتك.",
    question: "السؤال {n} من {total}.", notHeard: "لم أفهم إجابتك. قل أو المس رقمًا من 1 إلى {max}.",
    passed: "أحسنت! لقد نجحت: {right} من {total}. ما الاسم الذي نكتبه على شهادتك؟ قله أو اكتبه.",
    certificate: "مبروك يا {name}! شهادتك في {course} جاهزة. رقمها {number}. يمكن لأي شخص التحقق منها هنا: {url}",
    notYet: "حصلت على {right} من {total}. تحتاج إلى {need} للنجاح. لا بأس: كثير من الناس يحتاجون إلى أكثر من محاولة، ويمكنك المحاولة مجددًا مجانًا. أولًا، لنراجع الأسئلة التي أخطأت فيها، واحدًا تلو الآخر.",
    review: "السؤال: {q}\nالإجابة الصحيحة هي: {answer}.", reviewNext: "قل «التالي» عندما تكون مستعدًا للسؤال التالي.",
    reviewDone: "كان هذا الأخير. عندما تكون مستعدًا، قل «ابدأ الاختبار النهائي» لتحاول مرة أخرى. إنه مجاني. ويمكنك أيضًا الرجوع أولًا إلى أي درس: قل «الدرس» ورقمه.",
    paused: "الاختبار النهائي متوقف مؤقتًا. قل «ابدأ الاختبار النهائي» متى أردت أن تبدأ من جديد.", none: "الاختبار النهائي لـ {course} ليس جاهزًا في Kyro بعد. يمكنك أداؤه على Koach Learn.",
    noCourse: "لأي دورة هذا الاختبار؟ قل أولًا «ساعدني في دراسة» واسم الدورة.", nameAgain: "من فضلك، قل الاسم الذي سيُكتب على شهادتك." },
  ha: { offer: "Kun gama dukkan darussan {course}. Idan kun shirya, ku ce \"fara jarabawar ƙarshe\". Kyauta ce, kuma za ku iya sake ta sau nawa kuke buƙata.",
    start: "Jarabawar ƙarshe ta {course}: tambayoyi {total}. Kada ku yi gaggawa. A kowace tambaya, ku faɗi ko ku taɓa lambar amsarku.", again: "Gwaji na {attempt} na jarabawar ƙarshe ta {course}: tambayoyi {total} iri ɗaya, a sabon tsari. Kada ku yi gaggawa.",
    question: "Tambaya ta {n} cikin {total}.", notHeard: "Ban ji amsarku sosai ba. Ku faɗi ko ku taɓa lamba daga 1 zuwa {max}.",
    passed: "Madalla! Kun ci: {right} cikin {total}. Wane suna za a rubuta a kan takardar shaidarku? Ku faɗe shi ko ku rubuta shi.",
    certificate: "Barka da nasara, {name}! Takardar shaidarku ta {course} ta shirya. Lambarta ita ce {number}. Kowa zai iya duba ta a nan: {url}",
    notYet: "Kun sami {right} cikin {total}. Kuna buƙatar {need} don cin jarabawar. Babu laifi: mutane da yawa suna buƙatar gwadawa fiye da sau ɗaya, kuma za ku iya sake gwadawa kyauta. Da farko, bari mu duba tambayoyin da kuka kuskure, ɗaya bayan ɗaya.",
    review: "Tambaya: {q}\nAmsar daidai ita ce: {answer}.", reviewNext: "Ku ce \"na gaba\" idan kun shirya don ta gaba.",
    reviewDone: "Wannan ita ce ta ƙarshe. Idan kun shirya, ku ce \"fara jarabawar ƙarshe\" don sake gwadawa. Kyauta ce. Kuna kuma iya komawa kowane darasi tukuna: ku ce \"darasi\" da lambarsa.",
    paused: "An dakatar da jarabawar ƙarshe. Ku ce \"fara jarabawar ƙarshe\" duk lokacin da kuke son sake farawa.", none: "Jarabawar ƙarshe ta {course} ba ta shirya a Kyro ba tukuna. Za ku iya yin ta a Koach Learn.",
    noCourse: "Jarabawar ta wane kwas ce? Da farko ku ce \"taimaka min in karanta\" da sunan kwas ɗin.", nameAgain: "Don Allah ku faɗi sunan da za a rubuta a kan takardar shaidarku." },
  yo: { offer: "O ti parí gbogbo ẹ̀kọ́ inú {course}. Nígbà tí o bá ṣetán, sọ pé \"bẹ̀rẹ̀ ìdánwò ìkẹyìn\". Ọ̀fẹ́ ni, o sì lè tún un ṣe ní iye ìgbà tí o bá nílò.",
    start: "Ìdánwò ìkẹyìn fún {course}: ìbéèrè {total}. Má ṣe kánjú. Fún ìbéèrè kọ̀ọ̀kan, sọ tàbí tẹ nọ́mbà ìdáhùn rẹ.", again: "Ìgbìyànjú kẹ́ {attempt} ti ìdánwò ìkẹyìn fún {course}: àwọn ìbéèrè {total} kan náà, ní ètò tuntun. Má ṣe kánjú.",
    question: "Ìbéèrè {n} nínú {total}.", notHeard: "N kò gbọ́ ìdáhùn rẹ dáadáa. Sọ tàbí tẹ nọ́mbà kan láti 1 sí {max}.",
    passed: "O ṣe dáadáa! O yege: {right} nínú {total}. Orúkọ wo ni kí a kọ sórí ìwé ẹ̀rí rẹ? Sọ ọ́ tàbí kọ ọ́.",
    certificate: "Ẹ kú oríire, {name}! Ìwé ẹ̀rí rẹ fún {course} ti ṣetán. Nọ́mbà rẹ̀ ni {number}. Ẹnikẹ́ni lè yẹ̀ ẹ́ wò níbí: {url}",
    notYet: "O gba {right} nínú {total}. O nílò {need} láti yege. Kò burú: ọ̀pọ̀ ènìyàn máa ń nílò ju ìgbìyànjú kan lọ, o sì lè tún gbìyànjú lọ́fẹ̀ẹ́. Lákọ̀ọ́kọ́, jẹ́ kí a wo àwọn ìbéèrè tí o ṣàṣìṣe, ọ̀kan lẹ́yìn èkejì.",
    review: "Ìbéèrè: {q}\nÌdáhùn tó tọ́ ni: {answer}.", reviewNext: "Sọ pé \"èyí tó kàn\" nígbà tí o bá ṣetán fún èyí tó kàn.",
    reviewDone: "Ìyẹn ni ìkẹyìn. Nígbà tí o bá ṣetán, sọ pé \"bẹ̀rẹ̀ ìdánwò ìkẹyìn\" láti tún gbìyànjú. Ọ̀fẹ́ ni. O tún lè padà sí ẹ̀kọ́ èyíkéyìí lákọ̀ọ́kọ́: sọ pé \"ẹ̀kọ́\" àti nọ́mbà rẹ̀.",
    paused: "A ti dá ìdánwò ìkẹyìn dúró. Sọ pé \"bẹ̀rẹ̀ ìdánwò ìkẹyìn\" nígbàkígbà tí o bá fẹ́ tún bẹ̀rẹ̀.", none: "Ìdánwò ìkẹyìn fún {course} kò tíì ṣetán nínú Kyro. O lè ṣe é lórí Koach Learn.",
    noCourse: "Ẹ̀kọ́ wo ni ìdánwò náà wà fún? Kọ́kọ́ sọ pé \"ràn mí lọ́wọ́ láti kọ́\" àti orúkọ ẹ̀kọ́ náà.", nameAgain: "Jọ̀wọ́ sọ orúkọ tí a ó kọ sórí ìwé ẹ̀rí rẹ." },
  ig: { offer: "Ị mechaala nkuzi niile nke {course}. Mgbe ị dị njikere, kwuo \"bido ule ikpeazụ\". Ọ bụ n'efu, ị nwekwara ike ime ya ugboro ole ọ bụla ị chọrọ.",
    start: "Ule ikpeazụ nke {course}: ajụjụ {total}. Ewela oke ọsọ. Maka ajụjụ ọ bụla, kwuo ma ọ bụ pịa nọmba azịza gị.", again: "Nnwale nke {attempt} nke ule ikpeazụ nke {course}: otu ajụjụ {total} ahụ, n'usoro ọhụrụ. Ewela oke ọsọ.",
    question: "Ajụjụ {n} n'ime {total}.", notHeard: "Anụghị m azịza gị nke ọma. Kwuo ma ọ bụ pịa nọmba site na 1 ruo {max}.",
    passed: "I mere nke ọma! Ị gafere: {right} n'ime {total}. Kedu aha a ga-ede n'asambodo gị? Kwuo ya ma ọ bụ dee ya.",
    certificate: "Ekele, {name}! Asambodo gị maka {course} adịla njikere. Nọmba ya bụ {number}. Onye ọ bụla nwere ike ilele ya ebe a: {url}",
    notYet: "Ị nwetara {right} n'ime {total}. Ị chọrọ {need} iji gafee. Ọ dịghị njọ: ọtụtụ mmadụ na-achọ ịnwale karịa otu ugboro, ị nwekwara ike ịnwale ọzọ n'efu. Nke mbụ, ka anyị lee ajụjụ ndị ị zaghị nke ọma, otu otu.",
    review: "Ajụjụ: {q}\nAzịza ziri ezi bụ: {answer}.", reviewNext: "Kwuo \"nke ọzọ\" mgbe ị dị njikere maka nke na-esote.",
    reviewDone: "Nke ahụ bụ nke ikpeazụ. Mgbe ị dị njikere, kwuo \"bido ule ikpeazụ\" ka ị nwalee ọzọ. Ọ bụ n'efu. Ị nwekwara ike buru ụzọ laghachi na nkuzi ọ bụla: kwuo \"nkuzi\" na nọmba ya.",
    paused: "Akwụsịtụrụ ule ikpeazụ. Kwuo \"bido ule ikpeazụ\" mgbe ọ bụla ị chọrọ ịmalite ọzọ.", none: "Ule ikpeazụ nke {course} adịbeghị njikere na Kyro. Ị nwere ike ime ya na Koach Learn.",
    noCourse: "Ule ahụ bụ maka ọmụmụ ihe ole? Buru ụzọ kwuo \"nyere m aka ịmụ\" na aha ọmụmụ ihe ahụ.", nameAgain: "Biko kwuo aha a ga-ede n'asambodo gị." },
  am: { offer: "የ{course} ትምህርቶችን በሙሉ ጨርሰዋል። ዝግጁ ሲሆኑ «የመጨረሻውን ፈተና ጀምር» ይበሉ። ነጻ ነው፤ የሚያስፈልግዎትን ያህል ጊዜ እንደገና ሊወስዱት ይችላሉ።",
    start: "የ{course} የመጨረሻ ፈተና፦ {total} ጥያቄዎች። አይቸኩሉ። ለእያንዳንዱ ጥያቄ የመልስዎን ቁጥር ይናገሩ ወይም ይንኩ።", again: "የ{course} የመጨረሻ ፈተና ሙከራ ቁጥር {attempt}፦ ያው {total} ጥያቄዎች፣ በአዲስ ቅደም ተከተል። አይቸኩሉ።",
    question: "ጥያቄ {n} ከ{total}።", notHeard: "መልስዎን በደንብ አልሰማሁም። ከ1 እስከ {max} ያለ ቁጥር ይናገሩ ወይም ይንኩ።",
    passed: "ጎበዝ! አልፈዋል፦ ከ{total} {right}። በሰርተፊኬትዎ ላይ ምን ስም ይጻፍ? ይናገሩት ወይም ይጻፉት።",
    certificate: "እንኳን ደስ አለዎት፣ {name}! የ{course} ሰርተፊኬትዎ ዝግጁ ነው። ቁጥሩ {number} ነው። ማንም ሰው እዚህ ሊያረጋግጠው ይችላል፦ {url}",
    notYet: "ከ{total} {right} አግኝተዋል። ለማለፍ {need} ያስፈልጋል። ችግር የለውም፦ ብዙ ሰዎች ከአንድ ጊዜ በላይ መሞከር ያስፈልጋቸዋል፤ በነጻ እንደገና መሞከር ይችላሉ። በመጀመሪያ የሳቷቸውን ጥያቄዎች አንድ በአንድ እንመልከት።",
    review: "ጥያቄ፦ {q}\nትክክለኛው መልስ፦ {answer}።", reviewNext: "ለቀጣዩ ዝግጁ ሲሆኑ «ቀጣይ» ይበሉ።",
    reviewDone: "ይህ የመጨረሻው ነበር። ዝግጁ ሲሆኑ እንደገና ለመሞከር «የመጨረሻውን ፈተና ጀምር» ይበሉ። ነጻ ነው። መጀመሪያ ወደ ማንኛውም ትምህርት መመለስም ይችላሉ፦ «ትምህርት» እና ቁጥሩን ይበሉ።",
    paused: "የመጨረሻው ፈተና ቆሟል። እንደገና መጀመር ሲፈልጉ «የመጨረሻውን ፈተና ጀምር» ይበሉ።", none: "የ{course} የመጨረሻ ፈተና በKyro ውስጥ ገና ዝግጁ አይደለም። በKoach Learn ላይ ሊወስዱት ይችላሉ።",
    noCourse: "ፈተናው ለየትኛው ኮርስ ነው? መጀመሪያ «እንዳጠና እርዳኝ» እና የኮርሱን ስም ይበሉ።", nameAgain: "እባክዎ በሰርተፊኬትዎ ላይ የሚጻፈውን ስም ይናገሩ።" }
});
const fill = (template, values = {}) => String(template).replace(/\{(\w+)\}/g, (whole, name) => (values[name] === undefined ? whole : String(values[name])));
function testText(lang, key, values) { const words = TEXT[lang] || TEXT.en; return fill(words[key] || TEXT.en[key] || "", values); }
// "Question 3 of 20." then the question, then its options numbered: read aloud the same way they are drawn as buttons.
function questionText(lang, state) {
  const q = current(state);
  if (!q) return "";
  return `${testText(lang, "question", { n: state.at + 1, total: state.questions.length })}\n${q.q}\n${q.options.map((option, n) => `${n + 1}. ${option}`).join("\n")}`;
}
// What the page draws for the question: its number, the question and the options, never which one is right.
function questionForPage(state) {
  const q = current(state);
  return q ? Object.freeze({ n: state.at + 1, total: state.questions.length, options: Object.freeze(q.options.slice()) }) : null;
}

module.exports = Object.freeze({ PASS_SHARE, MAX_QUESTIONS, startTest, answerFrom, grade, current, questionText, questionForPage, testText, need, TEXT, PASS_SHARE });
