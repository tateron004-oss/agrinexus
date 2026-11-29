// When a live voice session has been quiet for a long time, the microphone is closed (owner, 29 Nov 2026: Kyro must keep talking with learners and never move them to
// typing, so the only voice that is stopped is an open microphone with nobody using it). Nobody speaking, Kyro not speaking, and nothing touched on the screen for
// IDLE_MS closes it; the person taps the microphone and Kyro is back at once. A reply Kyro is still giving, or a voice form being filled in, keeps it open.
//
//   shouldClose({ now, active, startedAt, lastUserSpeechAt, lastKyroSpokeAt, lastActivityAt, replyUnderway, intakeOpen }) -> boolean
//   closedLine(lang) -> what is shown and said when it closes, in the person's language (English when the language is not one of the 10)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KyroVoiceIdle = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const IDLE_MS = 5 * 60 * 1000;

  function shouldClose(state = {}) {
    if (!state.active || state.replyUnderway || state.intakeOpen) return false;
    const now = Number(state.now) || Date.now();
    const last = Math.max(Number(state.startedAt) || 0, Number(state.lastUserSpeechAt) || 0, Number(state.lastKyroSpokeAt) || 0, Number(state.lastActivityAt) || 0);
    if (!last) return false;
    return now - last >= IDLE_MS;
  }

  const LINES = Object.freeze({
    en: "I turned the microphone off because it was quiet for a while. Tap the microphone when you want to talk, and I will be right here.",
    es: "Apagué el micrófono porque hubo silencio un rato. Toca el micrófono cuando quieras hablar y aquí estaré.",
    fr: "J'ai coupé le micro, car tout était calme depuis un moment. Touchez le micro quand vous voulez parler, je serai là.",
    pt: "Desliguei o microfone porque ficou em silêncio por um tempo. Toque no microfone quando quiser falar e eu estarei aqui.",
    sw: "Nimezima kipaza sauti kwa sababu kumekuwa kimya kwa muda. Gusa kipaza sauti ukitaka kuongea, nami nitakuwa hapa.",
    ar: "أوقفت الميكروفون لأن المكان كان هادئًا لبعض الوقت. اضغط على الميكروفون عندما تريد التحدث، وسأكون هنا.",
    ha: "Na kashe makirufo saboda an yi shiru na ɗan lokaci. Taɓa makirufo idan kana son magana, ina nan.",
    am: "ለተወሰነ ጊዜ ጸጥታ ስለነበረ ማይክሮፎኑን አጥፍቻለሁ። መናገር ሲፈልጉ ማይክሮፎኑን ይንኩ፤ እዚሁ እገኛለሁ።",
    yo: "Mo ti pa makirofóònù nítorí pé ó ti dákẹ́ fún ìgbà díẹ̀. Tẹ makirofóònù nígbà tí o bá fẹ́ sọ̀rọ̀, màá wà níbí.",
    ig: "Agbanyụọla m igwe okwu n'ihi na ọ dị jụụ ruo oge ụfọdụ. Pịa igwe okwu mgbe ịchọrọ ikwu okwu, m ga-anọ ebe a."
  });
  function closedLine(lang) {
    const code = String(lang || "en").toLowerCase().slice(0, 2);
    return LINES[code] || LINES.en;
  }

  return Object.freeze({ IDLE_MS, shouldClose, closedLine, LINES });
});
