// THE CLASSROOM inside a Koach Learn page (owner, 22 December 2026: "cut the tutor box down to a simple classroom. reduce all confusion"; many learners read very little and
// rarely use a computer). When Koach Learn opens Kyro beside a lesson, the learner sees only the lesson: its picture, the tutor's words, "Go on", "Read it to me" and one big
// talk button. The rest of Kyro's screen is not drawn over, it is hidden; the lesson itself, the voice and every language work as they do in Kyro.
// THE TEACHER (owner, 24 December 2026): Toni, used with her approval, labelled with her name and as an AI teacher, with a ring while she talks. Her picture stands as it
// is until the voice is on; then she moves and her lips follow the lesson voice (public/kyro-teacher-live.js). If that cannot be had, the still picture stays.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else { root.KyroClassroom = api; api.install(root); }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const WORDS = Object.freeze({
    en: { teacher: "AI teacher", ask: "Ask a question", asking: "Ask your question now. I am listening.", opening: "Opening your lesson…", open: "Open my lesson", back: "Back to my lesson", on: "Go on", hear: "Read it to me", type: "Type my answer", closed: "Press the button at the top, then press the tutor button again." },
    es: { teacher: "Profesora de IA", ask: "Hacer una pregunta", asking: "Haz tu pregunta ahora. Te escucho.", opening: "Abriendo tu lección…", open: "Abrir mi lección", back: "Volver a mi lección", on: "Seguir", hear: "Léemelo", type: "Escribir mi respuesta", closed: "Toca el botón de arriba y después toca otra vez el botón del tutor." },
    fr: { teacher: "Enseignante IA", ask: "Poser une question", asking: "Posez votre question. Je vous écoute.", opening: "Ouverture de votre leçon…", open: "Ouvrir ma leçon", back: "Revenir à ma leçon", on: "Continuer", hear: "Lisez-le-moi", type: "Écrire ma réponse", closed: "Appuyez sur le bouton en haut, puis de nouveau sur le bouton du tuteur." },
    pt: { teacher: "Professora de IA", ask: "Fazer uma pergunta", asking: "Faça a sua pergunta. Estou ouvindo.", opening: "Abrindo sua aula…", open: "Abrir minha aula", back: "Voltar para minha aula", on: "Continuar", hear: "Leia para mim", type: "Escrever minha resposta", closed: "Toque no botão de cima e depois toque de novo no botão do tutor." },
    sw: { teacher: "Mwalimu wa AI", ask: "Uliza swali", asking: "Uliza swali lako sasa. Ninasikiliza.", opening: "Tunafungua somo lako…", open: "Fungua somo langu", back: "Rudi kwenye somo langu", on: "Endelea", hear: "Nisomee", type: "Andika jibu langu", closed: "Bonyeza kitufe kilicho juu, kisha ubonyeze tena kitufe cha mwalimu." },
    ha: { teacher: "Malamar AI", ask: "Yi tambaya", asking: "Yi tambayarka yanzu. Ina sauraro.", opening: "Ana buɗe darasinka…", open: "Buɗe darasina", back: "Koma darasina", on: "Ci gaba", hear: "Karanta min", type: "Rubuta amsata", closed: "Danna maɓallin da ke sama, sannan ka sake danna maɓallin malami." },
    yo: { teacher: "Olùkọ́ AI", ask: "Béèrè ìbéèrè", asking: "Béèrè ìbéèrè rẹ báyìí. Mo ń gbọ́.", opening: "À ń ṣí ẹ̀kọ́ rẹ…", open: "Ṣí ẹ̀kọ́ mi", back: "Padà sí ẹ̀kọ́ mi", on: "Tẹ̀síwájú", hear: "Kà á fún mi", type: "Kọ ìdáhùn mi", closed: "Tẹ bọ́tìnì tó wà lókè, lẹ́yìn náà tẹ bọ́tìnì olùkọ́ lẹ́ẹ̀kan sí i." },
    ig: { teacher: "Onye nkuzi AI", ask: "Jụọ ajụjụ", asking: "Jụọ ajụjụ gị ugbu a. Ana m ege ntị.", opening: "Anyị na-emepe ihe ọmụmụ gị…", open: "Mepee ihe ọmụmụ m", back: "Laghachi n'ihe ọmụmụ m", on: "Gaa n'ihu", hear: "Gụọrọ m ya", type: "Dee azịza m", closed: "Pịa bọtịnụ dị n'elu, wee pịa bọtịnụ onye nkuzi ọzọ." },
    ar: { teacher: "معلّمة بالذكاء الاصطناعي", ask: "اطرح سؤالًا", asking: "اطرح سؤالك الآن. أنا أستمع.", opening: "نفتح درسك…", open: "افتح درسي", back: "العودة إلى درسي", on: "تابع", hear: "اقرأه لي", type: "أكتب إجابتي", closed: "اضغط الزر في الأعلى، ثم اضغط زر المعلّم مرة أخرى." },
    am: { teacher: "የኤአይ መምህር", ask: "ጥያቄ ይጠይቁ", asking: "ጥያቄዎን አሁን ይጠይቁ። እያዳመጥኩ ነው።", opening: "ትምህርትዎን እየከፈትን ነው…", open: "ትምህርቴን ክፈት", back: "ወደ ትምህርቴ ተመለስ", on: "ቀጥል", hear: "አንብብልኝ", type: "መልሴን ልጻፍ", closed: "ከላይ ያለውን አዝራር ይጫኑ፣ ከዚያ የአስተማሪውን አዝራር እንደገና ይጫኑ።" }
  });
  // What "Go on" says to the tutor: the lesson rules teach the next step on it, and never take it for a quiz answer (nexus/knowledge/koachlearn-study.js).
  const GO_ON = "I understand";
  const KEY = "kyroClassroom";
  const TEACHER = "/kyro-teacher.webp?v=3";
  const TEACHER_NAME = "Toni";
  const TEACHER_LIVE = "/kyro-teacher-live.js";
  const LESSON = /^([a-z]{2}):([a-z0-9]+(?:-[a-z0-9]+)+)$/;
  const SLOW_MS = 25000; // a lesson's first step is written by the tutor; past this a button to open it is offered
  const GAP_MS = 12000; // between two steps the card can be away while the tutor writes; past this the way back is offered
  // A question with numbered answers in the tutor's words (the quick check): the numbers to offer as big buttons.
  function answerNumbers(text) {
    const plain = String(text || "").replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x660));
    const found = [];
    let first = 0;
    for (const match of plain.matchAll(/(?:^|[\s:?؟፧(])([1-5])[.)](?=\s)/g)) {
      if (Number(match[1]) !== found.length + 1) continue;
      if (!found.length) first = match.index + 1;
      found.push(found.length + 1);
    }
    // (the question comes before its answers: a numbered list of steps that ends "Ready?" is not one)
    return found.length >= 2 && /[?؟፧]/.test(plain.slice(0, first)) ? found : [];
  }

  // The lesson this page was opened for: from the link (?study=<language>:<course>), or remembered for a reload.
  function lessonAsked(search, remembered = "") {
    let asked = "";
    try { asked = new URLSearchParams(search || "").get("study") || ""; } catch { asked = ""; }
    const found = LESSON.exec(asked) || LESSON.exec(String(remembered || ""));
    return found ? { lang: found[1], slug: found[2] } : null;
  }
  const words = lang => (Object.prototype.hasOwnProperty.call(WORDS, lang) ? WORDS[lang] : WORDS.en);
  const openCommand = lesson => `Study course ${lesson.slug} ${lesson.lang}`;

  const CSS = `
  html.kyro-classroom, html.kyro-classroom body { overflow: hidden !important; background: #fdf8ee !important; }
  html.kyro-classroom body > *:not([data-kyro-result]):not(#nexusPermanentMicrophoneDock):not(#kyroClassroom):not(script):not(style) { opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; }
  html.kyro-classroom [data-kyro-result] { background: #fdf8ee; color: #1d1d1f; padding: 16px 16px 108px; gap: 14px; align-items: stretch; }
  html.kyro-classroom [data-kyro-result]::before, html.kyro-classroom [data-kyro-result]::after { flex: 0 0 0; }
  html.kyro-classroom [data-kyro-result] > * { order: 3; flex: none; width: 100%; max-width: 34em; margin-inline: auto; }
  /* (no "Tutor:" heading or step number over a lesson: the picture and the words are the lesson) */
  html.kyro-classroom [data-kyro-result] > h2 { order: 1; margin: 0 auto; color: #1d1d1f; font-size: 1.3rem; line-height: 1.3; text-align: center; }
  html.kyro-classroom [data-kyro-result] > [data-kyro-tutor-step] { order: 1; margin-block: -10px 0 !important; color: #5c5c66 !important; text-align: center; }
  html.kyro-classroom [data-kyro-result] > .klc-ask { order: 4; border-color: #c81e1e; color: #c81e1e; }
  html.kyro-classroom [data-kyro-result] > [data-kyro-tutor-box] { order: 4; }
  html.kyro-classroom [data-kyro-result] > .klc-tools { order: 5; position: sticky; bottom: 0; z-index: 2; background: #fdf8ee; padding: 8px 0; }
  html.kyro-classroom [data-kyro-result] > .klc-type { order: 6; }
  html.kyro-classroom [data-kyro-result] > .klc-answers { order: 4; position: static; }
  html.kyro-classroom .klc-answers > button { font-size: 1.5rem; }
  html.kyro-classroom [data-kyro-result] p.kyro-result-headline, html.kyro-classroom [data-kyro-result] .kyro-result-note { color: #1d1d1f; font-size: 1.2rem; line-height: 1.55; text-align: start; }
  html.kyro-classroom [data-kyro-result] li { background: #fff; border: 1px solid #e7e1d4; }
  html.kyro-classroom [data-kyro-result] .kyro-result-offer { background: #fff; color: #c81e1e; border: 2px solid #c81e1e; font-size: 1rem; }
  html.kyro-classroom [data-kyro-lesson-media] { order: 1 !important; }
  html.kyro-classroom [data-kyro-lesson-media] > div:first-child { max-height: 22vh; }
  html.kyro-classroom [data-kyro-result] > .klc-teacher { order: 2; }
  .klc-teacher { display: flex; flex-direction: column; align-items: center; gap: 6px; margin: 0; }
  .klc-teacher img, .klc-teacher video { width: clamp(112px, 19vh, 176px); aspect-ratio: 1; object-fit: cover; border-radius: 24px; border: 4px solid #fff; box-shadow: 0 2px 10px #0000001f; }
  .klc-teacher img[hidden] { display: none; }
  .klc-teacher video { width: clamp(180px, 34vh, 320px); } /* (moving, she is the lesson: bigger) */
  .klc-teacher figcaption { font-size: .85rem; color: #5c5c66; }
  .klc-teacher.klc-talking img, .klc-teacher.klc-talking video { border-color: #c81e1e; animation: klc-talk 1.1s ease-in-out infinite; }
  @keyframes klc-talk { 0%, 100% { box-shadow: 0 0 0 0 #c81e1e55; } 50% { box-shadow: 0 0 0 9px #c81e1e00; } }
  @media (prefers-reduced-motion: reduce) { .klc-teacher.klc-talking img, .klc-teacher.klc-talking video { animation: none; } }
  html.kyro-classroom [data-kyro-lesson-media] span { color: #5c5c66 !important; }
  html.kyro-classroom [data-kyro-lesson-media] button { background: #1f2a44 !important; min-height: 48px; }
  html.kyro-classroom [data-kyro-offer="kl-confusing"], html.kyro-classroom .kyro-result-close, html.kyro-classroom .kyro-result-links, html.kyro-classroom .kyro-result-group,
  html.kyro-classroom [data-kyro-tutor-stop], html.kyro-classroom [data-kyro-tutor-demo], html.kyro-classroom [data-kyro-tutor-box] textarea, html.kyro-classroom [data-kyro-tutor-box] button[type="submit"] { display: none !important; }
  html.kyro-classroom .klc-typing [data-kyro-tutor-box] textarea { display: block !important; background: #fff !important; color: #1d1d1f !important; }
  html.kyro-classroom .klc-typing [data-kyro-tutor-box] button[type="submit"] { display: inline-block !important; }
  html.kyro-classroom .klc-tools { display: flex; flex-direction: row; gap: 10px; }
  html.kyro-classroom .klc-tools > button { flex: 1; }
  /* the picture's own buttons are arrows, so "Go on" is the only button that moves the lesson */
  html.kyro-classroom [data-kyro-slide-back], html.kyro-classroom [data-kyro-slide-next] { font-size: 0 !important; min-width: 64px; }
  html.kyro-classroom [data-kyro-slide-back]::after { content: "\\25C0"; font-size: 1.3rem; }
  html.kyro-classroom [data-kyro-slide-next]::after { content: "\\25B6"; font-size: 1.3rem; }
  html.kyro-classroom [dir="rtl"] [data-kyro-slide-back]::after, html.kyro-classroom [dir="rtl"][data-kyro-lesson-media] [data-kyro-slide-back]::after { content: "\\25B6"; }
  html.kyro-classroom [dir="rtl"] [data-kyro-slide-next]::after { content: "\\25C0"; }
  .klc-big, .klc-second, .klc-plain { font: inherit; cursor: pointer; min-height: 52px; border-radius: 14px; padding: 12px 16px; width: 100%; }
  .klc-big { background: #c81e1e; color: #fff; border: 2px solid #c81e1e; font-weight: 700; font-size: 1.25rem; }
  .klc-second { background: #fff; color: #1d1d1f; border: 2px solid #e7e1d4; font-weight: 600; font-size: 1.05rem; }
  .klc-plain { background: transparent; border: 0; color: #5c5c66; text-decoration: underline; min-height: 44px; }
  .klc-big:disabled { opacity: .6; }
  html.kyro-classroom body #nexusPermanentMicrophoneDock, html.kyro-classroom body.user-mode.kyro-task-stage #nexusPermanentMicrophoneDock:not(:focus-within) {
    position: fixed !important; left: 0 !important; right: 0 !important; bottom: 0 !important; width: auto !important; max-width: none !important; height: auto !important; margin: 0 !important; transform: none !important; padding: 10px 16px 12px !important;
    overflow: visible !important; clip: auto !important; clip-path: none !important; pointer-events: auto !important; z-index: 2147482600 !important; display: flex !important; flex-direction: column; align-items: center; gap: 4px;
    background: #fdf8ee; border-top: 1px solid #e7e1d4; white-space: normal; }
  html.kyro-classroom #nexusPermanentMicrophoneBtn { width: 100% !important; max-width: 34em !important; min-height: 58px !important; font-size: 1.2rem !important; border-radius: 999px !important; }
  html.kyro-classroom #nexusPermanentMicrophoneStatus { background: transparent !important; border: 0 !important; color: #5c5c66 !important; box-shadow: none !important; max-width: 34em !important; padding: 0 !important; font-size: .85rem !important; text-align: center; }
  #kyroClassroom { position: fixed; inset: 0; z-index: 2147482400; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 24px 24px 150px; background: #fdf8ee; color: #1d1d1f; text-align: center; font-size: 1.2rem; }
  #kyroClassroom[hidden] { display: none; }
  #kyroClassroom button { max-width: 24em; }`;

  function install(win) {
    let lesson = null;
    try {
      if (!win || !win.document || win.parent === win) return false; // (only inside another page; Koach Learn is the only one allowed to hold Kyro)
      lesson = lessonAsked(win.location.search, win.sessionStorage.getItem(KEY));
      if (!lesson) return false;
      win.sessionStorage.setItem(KEY, `${lesson.lang}:${lesson.slug}`);
    } catch { return false; }
    const doc = win.document, T = words(lesson.lang), rtl = lesson.lang === "ar";
    doc.documentElement.classList.add("kyro-classroom");
    win.kyroClassroomTeacher = TEACHER_NAME; // (the talk button under her picture says her name)
    win.kyroClassroomLanguage = lesson.lang; // (the talk button, its notes and the voice are in the lesson's language, whatever the account is set to)
    const style = doc.createElement("style");
    style.id = "kyroClassroomStyle"; style.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(style);

    let readNext = false; // a step asked for by tapping while the voice is on is read out, as a spoken one is
    const send = said => { readNext = voiceOn(); try { void win.handleNexusUnifiedBrainRuntimeCommand(said, { source: "typed", kyroDirect: true }); } catch { /* the lesson is still on the screen */ } };
    const make = (tag, className, text) => { const node = doc.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; };
    const button = (className, text, run) => { const node = make("button", className, text); node.type = "button"; node.addEventListener("click", () => run(node)); return node; };
    const voiceOn = () => { try { return win.realtimeVoiceActive() === true; } catch { return false; } };
    const talking = () => { try { return win.kyroIsSpeaking() === true; } catch { return false; } };
    // (the picture is never in the way: if it cannot be fetched, it is taken out and the lesson stands as before)
    function teacher() {
      const figure = make("figure", "klc-teacher"), picture = make("img");
      picture.src = TEACHER; picture.alt = ""; picture.addEventListener("error", () => figure.remove());
      figure.append(picture, make("figcaption", "", `${TEACHER_NAME} · ${T.teacher}`));
      return figure;
    }

    // "Read it to me": Kyro's own voice says what is on the card; if the voice is not on yet, it is switched on first.
    function hear(card) {
      const said = [wordsOn(card), ...[...card.querySelectorAll("[data-kyro-test-answer]")].map(node => node.textContent.trim())].filter(Boolean).join(" ");
      if (!said) return;
      const say = () => { try { return win.kyroSpeakPageLine(said) === true; } catch { return false; } };
      if (voiceOn()) { say(); return; }
      try { doc.getElementById("nexusPermanentMicrophoneBtn").click(); } catch { return; }
      let tries = 0;
      const wait = win.setInterval(() => { tries += 1; if ((voiceOn() && say()) || tries > 30) win.clearInterval(wait); }, 500);
    }

    // "Ask a question": she stops talking and listens (owner, 24 December 2026: "i cant ask questions"). With the voice off, it is switched on.
    function ask(node) {
      if (voiceOn()) {
        try { win.cancelActiveRealtimeResponse?.("classroom-ask"); } catch { /* nothing was being said */ }
        try { win.kyroPageVoiceStop?.(); } catch { /* the page was not speaking */ }
        win.KyroTeacherLive?.hush();
      } else {
        try { doc.getElementById("nexusPermanentMicrophoneBtn").click(); } catch { return; }
      }
      node.textContent = T.asking;
      win.clearTimeout(node.klcBack);
      node.klcBack = win.setTimeout(() => { node.textContent = T.ask; }, 10000);
    }

    // Toni moving (only in a classroom; without it, her picture and the plain voice)
    try { void import(TEACHER_LIVE).then(module => { win.KyroTeacherLive = module.createTeacherLive(win); }).catch(() => {}); } catch { /* an old browser: the picture */ }

    const panel = make("div"); panel.id = "kyroClassroom"; panel.dir = rtl ? "rtl" : "ltr"; panel.setAttribute("role", "status");
    let seen = Date.now(); // when the lesson card was last on the screen (or when this page opened)
    let shown = "";
    function showPanel(kind) {
      panel.hidden = false;
      if (shown === kind) return;
      shown = kind; panel.textContent = "";
      if (kind === "opening") panel.append(teacher(), make("p", "", T.opening));
      else if (kind === "closed") panel.append(make("p", "", T.closed));
      else panel.append(button("klc-big", T.open, node => { node.disabled = true; win.setTimeout(() => { node.disabled = false; }, 8000); send(openCommand(lesson)); }));
    }

    let had = false;
    const wordsOn = card => [...card.querySelectorAll(".kyro-result-headline, .kyro-result-lead, .kyro-result-note, li")].map(node => node.textContent.trim()).filter(Boolean).join(" ");
    function sync() {
      const card = doc.querySelector("[data-kyro-result]");
      if (!card) {
        const login = doc.getElementById("loginView");
        const late = Date.now() - seen > (had ? GAP_MS : SLOW_MS);
        showPanel(!late ? "opening" : login && !login.classList.contains("hidden") ? "closed" : "open");
        return;
      }
      had = true; seen = Date.now(); panel.hidden = true; shown = "";
      card.dir = rtl ? "rtl" : "ltr";
      // (the card ends exactly where the talk button's bar begins, whatever its height in this language)
      const room = (doc.getElementById("nexusPermanentMicrophoneDock")?.offsetHeight || 0) + "px";
      if (card.style.paddingBottom !== room) card.style.paddingBottom = room;
      const teaching = Boolean(card.querySelector("[data-kyro-tutor-box]"));
      const heading = card.querySelector(":scope > h2");
      if (teaching && heading && /^(Tutor|Mwalimu):\s*/.test(heading.textContent)) heading.textContent = heading.textContent.replace(/^(Tutor|Mwalimu):\s*/, "");
      const testing = Boolean(card.querySelector("[data-kyro-test]"));
      const kind = teaching ? (testing ? "test" : "lesson") : "other";
      let figure = card.querySelector(":scope > .klc-teacher");
      if (teaching && !figure && !card.klcNoTeacher) { figure = teacher(); figure.querySelector("img").addEventListener("error", () => { card.klcNoTeacher = true; }); card.appendChild(figure); }
      if (!teaching && figure) { figure.remove(); figure = null; }
      if (figure) { figure.classList.toggle("klc-talking", talking()); win.KyroTeacherLive?.mount(figure); }
      const old = card.querySelector(":scope > .klc-tools");
      if (old && old.getAttribute("data-kind") === kind) return;
      card.querySelectorAll(":scope > .klc-tools, :scope > .klc-type, :scope > .klc-ask").forEach(node => node.remove());
      const tools = make("div", "klc-tools"); tools.setAttribute("data-kind", kind);
      tools.append(button("klc-second", T.hear, () => hear(card)));
      if (kind === "lesson") {
        tools.append(button("klc-big", T.on, node => { node.disabled = true; win.setTimeout(() => { node.disabled = false; }, 6000); send(GO_ON); }));
        card.appendChild(button("klc-second klc-ask", T.ask, ask));
        card.appendChild(button("klc-plain klc-type", T.type, () => { card.classList.toggle("klc-typing"); card.querySelector("[data-kyro-tutor-box] textarea")?.focus(); }));
      }
      // (anything that is not the lesson, a finished course or an answer to something else, has one way back)
      if (kind === "other" && !card.querySelector("[data-kyro-certificate]")) tools.append(button("klc-big", T.back, () => send(openCommand(lesson))));
      card.appendChild(tools);
      if (readNext) { readNext = false; hear(card); }
      const numbers = kind === "lesson" ? answerNumbers(wordsOn(card)) : [];
      if (numbers.length) {
        const answers = make("div", "klc-tools klc-answers"); answers.setAttribute("data-kind", kind);
        for (const n of numbers) answers.append(button("klc-second", String(n), node => { node.parentNode.querySelectorAll("button").forEach(other => { other.disabled = true; }); send(String(n)); }));
        card.insertBefore(answers, tools);
      }
    }

    // The certificate opens here, with a way back, never in a new tab; no other link leaves the classroom.
    doc.addEventListener("click", event => {
      const link = event.target && event.target.closest ? event.target.closest("a[target=\"_blank\"]") : null;
      if (!link) return;
      event.preventDefault(); event.stopPropagation();
      if (!link.hasAttribute("data-kyro-certificate")) return;
      shown = "certificate"; panel.textContent = "";
      const frame = make("iframe"); frame.src = link.href; frame.title = link.textContent; frame.style.cssText = "flex:1;width:100%;border:0;background:#fff";
      panel.append(button("klc-second", T.back, () => { panel.hidden = true; shown = ""; }), frame);
      panel.style.zIndex = "2147482700"; panel.style.paddingBottom = "16px"; panel.hidden = false;
    }, true);

    const start = () => {
      doc.body.appendChild(panel);
      showPanel("opening");
      // (while the certificate is open, the screen underneath is left as it is)
      win.setInterval(() => { if (shown !== "certificate") { panel.style.zIndex = ""; panel.style.paddingBottom = ""; sync(); } }, 400);
    };
    if (doc.body) start(); else doc.addEventListener("DOMContentLoaded", start);
    return true;
  }

  return Object.freeze({ WORDS, GO_ON, lessonAsked, words, openCommand, answerNumbers, install });
});
