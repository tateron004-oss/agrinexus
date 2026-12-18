"use strict";

// Short screens (owner, 18 December 2026, after testing on a phone: "too much to see ... we need to compartmentalize this data ... the goal is micro learning"). Kyro shows and says ONE small piece at a
// time: three courses by name, one step of the instructions, and the rest when the person asks for "more" or says a number (public/kyro-koachlearn-courses.js listReply reads those replies).
// Nothing is cut out and no course is changed: only how much comes at once. Machine-drafted in each language, like the courses.
//
//   words(lang) -> { more, moreLine, pick, study, about, inLanguage, head }
//   heading(lang, { query, language }) -> "Courses about \"farming\":"
//   sentences(text) -> [sentence]     chunksOf(lines, size) -> [chunk]

const WORDS = Object.freeze({
  en: { more: "More", moreLine: "Say \"more\" to go on.", pick: "Say a number to hear about it.", study: "Study it", head: "Courses{in}{about}:", about: " about \"{query}\"", inLanguage: " in {language}" },
  es: { more: "Más", moreLine: "Di «más» para seguir.", pick: "Di un número para saber de ese curso.", study: "Estudiarlo", head: "Cursos{in}{about}:", about: " sobre «{query}»", inLanguage: " en {language}" },
  fr: { more: "Suite", moreLine: "Dites « suite » pour continuer.", pick: "Dites un numéro pour en savoir plus.", study: "L'étudier", head: "Cours{in}{about} :", about: " sur « {query} »", inLanguage: " en {language}" },
  ar: { more: "المزيد", moreLine: "قل «المزيد» للمتابعة.", pick: "قل رقمًا لتعرف عن الدورة.", study: "ادرسها", head: "الدورات{in}{about}:", about: " عن «{query}»", inLanguage: " باللغة {language}" },
  sw: { more: "Zaidi", moreLine: "Sema \"zaidi\" ili kuendelea.", pick: "Sema namba ili usikie kuihusu.", study: "Isome", head: "Kozi{in}{about}:", about: " kuhusu \"{query}\"", inLanguage: " kwa {language}" },
  ha: { more: "Ƙari", moreLine: "Ka ce \"ƙari\" don ci gaba.", pick: "Faɗi lamba don jin bayani a kai.", study: "Koye shi", head: "Kwasa-kwasai{in}{about}:", about: " game da \"{query}\"", inLanguage: " da {language}" },
  am: { more: "ተጨማሪ", moreLine: "ለመቀጠል «ተጨማሪ» ይበሉ።", pick: "ስለ አንዱ ለመስማት ቁጥሩን ይናገሩ።", study: "አጥናው", head: "{about}{in}ኮርሶች፦", about: "ስለ «{query}» ", inLanguage: "በ{language} " },
  yo: { more: "Síwájú", moreLine: "Sọ pé \"síwájú\" láti tẹ̀síwájú.", pick: "Sọ nọ́mbà kan láti gbọ́ nípa rẹ̀.", study: "Kọ́ ọ", head: "Àwọn ẹ̀kọ́{in}{about}:", about: " nípa \"{query}\"", inLanguage: " ní èdè {language}" },
  ig: { more: "Ọzọ", moreLine: "Kwuo \"ọzọ\" ka ị gaa n'ihu.", pick: "Kwuo nọmba ka ị nụ maka ya.", study: "Mụọ ya", head: "Ọmụmụ ihe{in}{about}:", about: " gbasara \"{query}\"", inLanguage: " n'asụsụ {language}" },
  pt: { more: "Mais", moreLine: "Diga \"mais\" para continuar.", pick: "Diga um número para saber mais.", study: "Estudar", head: "Cursos{in}{about}:", about: " sobre \"{query}\"", inLanguage: " em {language}" }
});

const words = lang => WORDS[lang] || WORDS.en;

function heading(lang, { query = "", language = "" } = {}) {
  const w = words(lang);
  return w.head.replace("{in}", () => (language ? w.inLanguage.replace("{language}", () => language) : "")).replace("{about}", () => (query ? w.about.replace("{query}", () => query) : ""));
}

// (cut after a full stop, question or exclamation mark, Latin, Arabic or Ethiopic, that a space follows)
const sentences = text => String(text || "").split(/(?<=[.!?።؟])\s+/).map(part => part.trim()).filter(Boolean);

function chunksOf(lines, size = 1) {
  const chunks = [];
  for (let i = 0; i < lines.length; i += size) chunks.push(lines.slice(i, i + size).join("\n"));
  return chunks;
}

module.exports = Object.freeze({ words, heading, sentences, chunksOf, WORDS });
