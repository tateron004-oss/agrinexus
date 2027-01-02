"use strict";
// Toni's lesson screen, built for a phone (owner, 24 December 2026). One slide at a time as real text; Toni says each line while it is lit up, then explains that slide.
// "Ask a question" or "Stop" stops her at once; "Go on" picks up at the same line. The microphone is open only while the learner is asking. The server side is nexus/knowledge/toni-lesson.js.
(function () {
  const ACCOUNT = "https://koachlearn.com/courses/account.html";
  const API = "/api/nexus/runtime/koachlearn/lesson/";
  const WORDS = {
    en: { start: "Start the lesson", lesson: "Lesson {n} of {total}", slide: "slide {s} of {slides}", talking: "Toni is talking", stopped: "Stopped", ready: "Tap Next when you are ready", ask: "Ask a question", listening: "I am listening. Tap when you are done.", yourTurn: "Your turn. Just talk to me.", done: "I am done", thinking: "Let me think", asked: "You asked", goOn: "Go on with the lesson", still: "I still don't understand", again: "Say it again", stop: "Stop", play: "Go on", next: "Next", back: "Back", type: "Type your question", send: "Send", noMic: "I cannot use your microphone. Type your question.", notHeard: "I did not hear a question. Please try again.", failed: "That did not work. Please try again.", retry: "Try again", loading: "Getting your lesson ready", check: "Quick check", right: "Right!", wrong: "Not that one. The answer is:", nextLesson: "Next lesson", finished: "You finished this lesson. Well done!", courseDone: "You finished every lesson. Well done!", test: "Take the final test", allowMic: "To talk with Toni, allow the microphone.", signInFirst: "Please sign in to start your lesson.", signIn: "Sign in", teacher: "Toni, your AI teacher. She can make mistakes.", noVoice: "Her voice is not available right now. Read along below." },
    es: { start: "Empezar la lección", lesson: "Lección {n} de {total}", slide: "diapositiva {s} de {slides}", talking: "Toni está hablando", stopped: "En pausa", ready: "Toca Siguiente cuando quieras", ask: "Hacer una pregunta", listening: "Te escucho. Toca cuando termines.", yourTurn: "Tu turno. Háblame.", done: "Ya terminé", thinking: "Déjame pensar", asked: "Preguntaste", goOn: "Seguir con la lección", still: "Todavía no entiendo", again: "Repetir", stop: "Parar", play: "Seguir", next: "Siguiente", back: "Atrás", type: "Escribe tu pregunta", send: "Enviar", noMic: "No puedo usar tu micrófono. Escribe tu pregunta.", notHeard: "No escuché una pregunta. Inténtalo otra vez.", failed: "Eso no funcionó. Inténtalo otra vez.", retry: "Intentar de nuevo", loading: "Preparando tu lección", check: "Repaso rápido", right: "¡Correcto!", wrong: "Esa no. La respuesta es:", nextLesson: "Siguiente lección", finished: "Terminaste esta lección. ¡Muy bien!", courseDone: "Terminaste todas las lecciones. ¡Muy bien!", test: "Hacer el examen final", allowMic: "Para hablar con Toni, permite el micrófono.", signInFirst: "Inicia sesión para empezar tu lección.", signIn: "Iniciar sesión", teacher: "Toni, tu profesora de IA. Puede equivocarse.", noVoice: "Su voz no está disponible ahora. Lee abajo." },
    fr: { start: "Commencer la leçon", lesson: "Leçon {n} sur {total}", slide: "diapo {s} sur {slides}", talking: "Toni parle", stopped: "En pause", ready: "Touchez Suivant quand vous êtes prêt", ask: "Poser une question", listening: "Je vous écoute. Touchez quand vous avez fini.", yourTurn: "À vous. Parlez-moi.", done: "J'ai fini", thinking: "Laissez-moi réfléchir", asked: "Vous avez demandé", goOn: "Continuer la leçon", still: "Je ne comprends toujours pas", again: "Répéter", stop: "Arrêter", play: "Continuer", next: "Suivant", back: "Retour", type: "Écrivez votre question", send: "Envoyer", noMic: "Je ne peux pas utiliser votre micro. Écrivez votre question.", notHeard: "Je n'ai pas entendu de question. Réessayez.", failed: "Cela n'a pas marché. Réessayez.", retry: "Réessayer", loading: "Préparation de votre leçon", check: "Petite vérification", right: "Exact !", wrong: "Pas celle-là. La réponse est :", nextLesson: "Leçon suivante", finished: "Vous avez terminé cette leçon. Bravo !", courseDone: "Vous avez terminé toutes les leçons. Bravo !", test: "Passer le test final", allowMic: "Pour parler avec Toni, autorisez le micro.", signInFirst: "Connectez-vous pour commencer votre leçon.", signIn: "Se connecter", teacher: "Toni, votre enseignante IA. Elle peut se tromper.", noVoice: "Sa voix n'est pas disponible. Lisez ci-dessous." },
    pt: { start: "Começar a lição", lesson: "Lição {n} de {total}", slide: "slide {s} de {slides}", talking: "A Toni está falando", stopped: "Parado", ready: "Toque em Próximo quando quiser", ask: "Fazer uma pergunta", listening: "Estou ouvindo. Toque quando terminar.", yourTurn: "Sua vez. Fale comigo.", done: "Terminei", thinking: "Deixe-me pensar", asked: "Você perguntou", goOn: "Continuar a lição", still: "Ainda não entendi", again: "Repetir", stop: "Parar", play: "Continuar", next: "Próximo", back: "Voltar", type: "Escreva sua pergunta", send: "Enviar", noMic: "Não consigo usar o seu microfone. Escreva sua pergunta.", notHeard: "Não ouvi uma pergunta. Tente de novo.", failed: "Não funcionou. Tente de novo.", retry: "Tentar de novo", loading: "Preparando sua lição", check: "Revisão rápida", right: "Certo!", wrong: "Essa não. A resposta é:", nextLesson: "Próxima lição", finished: "Você terminou esta lição. Parabéns!", courseDone: "Você terminou todas as lições. Parabéns!", test: "Fazer a prova final", allowMic: "Para falar com a Toni, permita o microfone.", signInFirst: "Entre para começar a sua lição.", signIn: "Entrar", teacher: "Toni, sua professora de IA. Ela pode errar.", noVoice: "A voz dela não está disponível agora. Leia abaixo." },
    sw: { start: "Anza somo", lesson: "Somo {n} kati ya {total}", slide: "ukurasa {s} kati ya {slides}", talking: "Toni anaongea", stopped: "Imesimama", ready: "Gusa Endelea mbele ukiwa tayari", ask: "Uliza swali", listening: "Nakusikiliza. Gusa ukimaliza.", yourTurn: "Zamu yako. Ongea nami.", done: "Nimemaliza", thinking: "Ngoja nifikirie", asked: "Uliuliza", goOn: "Endelea na somo", still: "Bado sielewi", again: "Rudia", stop: "Simamisha", play: "Endelea", next: "Mbele", back: "Nyuma", type: "Andika swali lako", send: "Tuma", noMic: "Siwezi kutumia maikrofoni yako. Andika swali lako.", notHeard: "Sikusikia swali. Jaribu tena.", failed: "Haikufanikiwa. Jaribu tena.", retry: "Jaribu tena", loading: "Somo lako linaandaliwa", check: "Swali la haraka", right: "Sahihi!", wrong: "Si hilo. Jibu ni:", nextLesson: "Somo linalofuata", finished: "Umemaliza somo hili. Hongera!", courseDone: "Umemaliza masomo yote. Hongera!", test: "Fanya mtihani wa mwisho", allowMic: "Ili kuzungumza na Toni, ruhusu maikrofoni.", signInFirst: "Tafadhali ingia ili uanze somo lako.", signIn: "Ingia", teacher: "Toni, mwalimu wako wa AI. Anaweza kukosea.", noVoice: "Sauti yake haipatikani sasa. Soma hapa chini." },
    ha: { start: "Fara darasin", lesson: "Darasi {n} cikin {total}", slide: "shafi {s} cikin {slides}", talking: "Toni tana magana", stopped: "An tsaya", ready: "Danna Gaba idan ka shirya", ask: "Yi tambaya", listening: "Ina saurare. Danna idan ka gama.", yourTurn: "Lokacinka ne. Yi mini magana.", done: "Na gama", thinking: "Bari in yi tunani", asked: "Ka tambaya", goOn: "Ci gaba da darasin", still: "Har yanzu ban gane ba", again: "Sake faɗa", stop: "Tsaya", play: "Ci gaba", next: "Gaba", back: "Baya", type: "Rubuta tambayarka", send: "Aika", noMic: "Ba zan iya amfani da makirufonka ba. Rubuta tambayarka.", notHeard: "Ban ji tambaya ba. Sake gwadawa.", failed: "Bai yi aiki ba. Sake gwadawa.", retry: "Sake gwadawa", loading: "Ana shirya darasinka", check: "Gajeren gwaji", right: "Daidai!", wrong: "Ba wannan ba. Amsar ita ce:", nextLesson: "Darasi na gaba", finished: "Ka gama wannan darasi. Madalla!", courseDone: "Ka gama dukkan darussa. Madalla!", test: "Yi jarrabawar ƙarshe", allowMic: "Don yin magana da Toni, ka ba da izinin makirufo.", signInFirst: "Da fatan ka shiga don fara darasinka.", signIn: "Shiga", teacher: "Toni, malamarka ta AI. Tana iya yin kuskure.", noVoice: "Ba a samun muryarta yanzu. Karanta a ƙasa." },
    ar: { start: "ابدأ الدرس", lesson: "الدرس {n} من {total}", slide: "الشريحة {s} من {slides}", talking: "توني تتكلم", stopped: "متوقف", ready: "اضغط التالي عندما تكون مستعدًا", ask: "اطرح سؤالًا", listening: "أنا أسمعك. اضغط عندما تنتهي.", yourTurn: "دورك الآن. تكلّم معي.", done: "انتهيت", thinking: "دعني أفكر", asked: "سألت", goOn: "تابع الدرس", still: "ما زلت لا أفهم", again: "أعيدي", stop: "توقفي", play: "تابعي", next: "التالي", back: "السابق", type: "اكتب سؤالك", send: "إرسال", noMic: "لا أستطيع استخدام الميكروفون. اكتب سؤالك.", notHeard: "لم أسمع سؤالًا. حاول مرة أخرى.", failed: "لم ينجح ذلك. حاول مرة أخرى.", retry: "حاول مرة أخرى", loading: "نجهّز درسك", check: "سؤال سريع", right: "صحيح!", wrong: "ليست هذه. الإجابة هي:", nextLesson: "الدرس التالي", finished: "أنهيت هذا الدرس. أحسنت!", courseDone: "أنهيت كل الدروس. أحسنت!", test: "خذ الاختبار النهائي", allowMic: "للتحدث مع Toni، اسمح باستخدام الميكروفون.", signInFirst: "سجّل الدخول لتبدأ درسك.", signIn: "تسجيل الدخول", teacher: "توني، معلّمتك بالذكاء الاصطناعي. قد تخطئ.", noVoice: "صوتها غير متاح الآن. اقرأ أدناه." },
    am: { start: "ትምህርቱን ጀምር", lesson: "ትምህርት {n} ከ{total}", slide: "ገጽ {s} ከ{slides}", talking: "ቶኒ እየተናገረች ነው", stopped: "ቆሟል", ready: "ሲዘጋጁ ቀጣይ የሚለውን ይንኩ", ask: "ጥያቄ ይጠይቁ", listening: "እያዳመጥኩ ነው። ሲጨርሱ ይንኩ።", yourTurn: "ተራዎ ነው። ያናግሩኝ።", done: "ጨርሻለሁ", thinking: "ላስብበት", asked: "የጠየቁት", goOn: "ትምህርቱን ቀጥል", still: "አሁንም አልገባኝም", again: "ድገሚው", stop: "አቁሚ", play: "ቀጥዪ", next: "ቀጣይ", back: "ተመለስ", type: "ጥያቄዎን ይጻፉ", send: "ላክ", noMic: "ማይክሮፎንዎን መጠቀም አልቻልኩም። ጥያቄዎን ይጻፉ።", notHeard: "ጥያቄ አልሰማሁም። እንደገና ይሞክሩ።", failed: "አልተሳካም። እንደገና ይሞክሩ።", retry: "እንደገና ሞክር", loading: "ትምህርትዎ እየተዘጋጀ ነው", check: "አጭር ጥያቄ", right: "ትክክል!", wrong: "ያ አይደለም። መልሱ፦", nextLesson: "ቀጣዩ ትምህርት", finished: "ይህን ትምህርት ጨርሰዋል። ጎበዝ!", courseDone: "ሁሉንም ትምህርቶች ጨርሰዋል። ጎበዝ!", test: "የመጨረሻውን ፈተና ይውሰዱ", allowMic: "ከToni ጋር ለመነጋገር ማይክሮፎኑን ይፍቀዱ።", signInFirst: "ትምህርትዎን ለመጀመር እባክዎ ይግቡ።", signIn: "ግባ", teacher: "ቶኒ፣ የኤአይ መምህርዎ። ልትሳሳት ትችላለች።", noVoice: "ድምጿ አሁን አይገኝም። ከታች ያንብቡ።" },
    yo: { start: "Bẹ̀rẹ̀ ẹ̀kọ́ náà", lesson: "Ẹ̀kọ́ {n} nínú {total}", slide: "ojú ìwé {s} nínú {slides}", talking: "Toni ń sọ̀rọ̀", stopped: "Ó dúró", ready: "Tẹ Tókàn nígbà tí o bá ṣetán", ask: "Béèrè ìbéèrè", listening: "Mo ń gbọ́. Tẹ ẹ́ nígbà tí o bá parí.", yourTurn: "Ó kàn ọ́. Bá mi sọ̀rọ̀.", done: "Mo ti parí", thinking: "Jẹ́ kí n ronú", asked: "O béèrè", goOn: "Tẹ̀síwájú ẹ̀kọ́ náà", still: "Kò tíì yé mi", again: "Tún un sọ", stop: "Dúró", play: "Tẹ̀síwájú", next: "Tókàn", back: "Padà", type: "Kọ ìbéèrè rẹ", send: "Fi ránṣẹ́", noMic: "Mi ò lè lo gbohùngbohùn rẹ. Kọ ìbéèrè rẹ.", notHeard: "Mi ò gbọ́ ìbéèrè kankan. Gbìyànjú lẹ́ẹ̀kan sí i.", failed: "Kò ṣiṣẹ́. Gbìyànjú lẹ́ẹ̀kan sí i.", retry: "Gbìyànjú lẹ́ẹ̀kan sí i", loading: "A ń pèsè ẹ̀kọ́ rẹ", check: "Ìdánwò kékeré", right: "O tọ́!", wrong: "Kì í ṣe ìyẹn. Ìdáhùn ni:", nextLesson: "Ẹ̀kọ́ tókàn", finished: "O ti parí ẹ̀kọ́ yìí. O ṣeun!", courseDone: "O ti parí gbogbo ẹ̀kọ́. O ṣeun!", test: "Ṣe ìdánwò ìkẹyìn", allowMic: "Láti bá Toni sọ̀rọ̀, gba ẹ̀rọ gbohùngbohùn láyè.", signInFirst: "Jọ̀wọ́ wọlé láti bẹ̀rẹ̀ ẹ̀kọ́ rẹ.", signIn: "Wọlé", teacher: "Toni, olùkọ́ AI rẹ. Ó lè ṣe àṣìṣe.", noVoice: "Ohùn rẹ̀ kò sí báyìí. Kà á nísàlẹ̀." },
    ig: { start: "Malite ihe ọmụmụ", lesson: "Ihe ọmụmụ {n} n'ime {total}", slide: "ibe {s} n'ime {slides}", talking: "Toni na-ekwu okwu", stopped: "Akwụsịla", ready: "Pịa Osote mgbe ị dị njikere", ask: "Jụọ ajụjụ", listening: "Ana m ege ntị. Pịa mgbe ị mechara.", yourTurn: "Ọ bụ oge gị. Gwa m okwu.", done: "Emechaala m", thinking: "Ka m chee echiche", asked: "Ị jụrụ", goOn: "Gaa n'ihu na ihe ọmụmụ", still: "Aghọtabeghị m", again: "Kwuo ya ọzọ", stop: "Kwụsị", play: "Gaa n'ihu", next: "Osote", back: "Azụ", type: "Dee ajụjụ gị", send: "Zipu", noMic: "Enweghị m ike iji igwe okwu gị. Dee ajụjụ gị.", notHeard: "Anụghị m ajụjụ ọ bụla. Nwaa ọzọ.", failed: "Ọ rụghị ọrụ. Nwaa ọzọ.", retry: "Nwaa ọzọ", loading: "A na-akwado ihe ọmụmụ gị", check: "Obere ule", right: "Ọ ziri ezi!", wrong: "Ọ bụghị nke ahụ. Azịza bụ:", nextLesson: "Ihe ọmụmụ na-esote", finished: "Ị mechaala ihe ọmụmụ a. Ọ dị mma!", courseDone: "Ị mechaala ihe ọmụmụ niile. Ọ dị mma!", test: "Were ule ikpeazụ", allowMic: "Iji soro Toni kwurịta okwu, kwe ka ejiri igwe okwu.", signInFirst: "Biko banye ka ị malite ihe ọmụmụ gị.", signIn: "Banye", teacher: "Toni, onye nkuzi AI gị. O nwere ike imehie.", noVoice: "Olu ya adịghị ugbu a. Gụọ n'okpuru." }
  };

  const asked = /^([a-z]{2}):([a-z0-9-]+)$/.exec(new URLSearchParams(location.search).get("study") || "");
  const lang = asked && WORDS[asked[1]] ? asked[1] : "en";
  const slug = asked ? asked[2] : "";
  // (a link to the final test itself)
  const wantsTest = new URLSearchParams(location.search).get("test") === "1";
  const T = WORDS[lang];
  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
  const $ = id => document.getElementById(id);
  const screen = $("screen"), controls = $("controls"), face = $("face");
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

  const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; };
  const button = (className, text, run) => { const node = make("button", className, text); node.type = "button"; node.addEventListener("click", run); return node; };
  const row = (...items) => { const node = make("div", "row"); node.append(...items); return node; };
  const show = (body, buttons = []) => { screen.replaceChildren(...body); screen.scrollTop = 0; controls.replaceChildren(...buttons); controls.hidden = !buttons.length; };

  // (older phones have no AbortSignal.timeout)
  const within = ms => { const stop = new AbortController(); setTimeout(() => stop.abort(), ms); return stop.signal; };

  // ---- the server ----------------------------------------------------------------------------------------------------------------------
  const where = extra => new URLSearchParams({ lang, course: slug, ...extra }).toString();
  async function get(route, extra) {
    const response = await fetch(`${API}${route}?${where(extra)}`, { credentials: "same-origin", signal: within(25000) });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(json.error || "failed"), { status: response.status, said: json.error });
    return json;
  }
  async function post(route, body) {
    const response = await fetch(`${API}${route}`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang, course: slug, ...body }), signal: within(60000) });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(json.error || "failed"), { status: response.status, said: json.error });
    return json;
  }

  // ---- her voice -----------------------------------------------------------------------------------------------------------------------
  // One player for everything (a phone lets a page make sound only after a tap, and then only through what that tap started). Each line is fetched whole before it plays.
  const player = new Audio();
  const clips = new Map();
  let turn = 0; // anything being said belongs to one turn; stopping starts a new one
  const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
  // SHE IS ALWAYS MOVING (owner, 24 December 2026: "i dont want still pictures at all"). Underneath is a short loop of her listening; on top, a line of the lesson filmed once and watched
  // by any number of learners; her live face (public/toni-face.js) says what is not filmed: answers to questions, and a line nobody has asked for before. The lesson is never silent:
  // whatever cannot be shown is still heard.
  const talkVideo = $("talk"), frame = talkVideo.parentNode, loopVideo = $("loop");
  const listening = fetch("/toni-listening.mp4").then(response => (response.ok ? response.blob() : null)).then(blob => (blob ? URL.createObjectURL(blob) : null)).catch(() => null);
  const keepMoving = video => { video.muted = true; video.loop = true; video.playsInline = true; void listening.then(url => { if (url) { if (video.src !== url) video.src = url; video.play().catch(() => {}); } }); return video; };
  keepMoving(loopVideo);
  let filmUnlocked = false;
  const unlock = () => {
    player.src = SILENCE; player.play().catch(() => {}); toni?.wake();
    if (!filmUnlocked) { filmUnlocked = true; talkVideo.src = SILENCE; talkVideo.play().catch(() => {}); }
  };
  const toni = window.createToniFace?.({ video: $("live"), onShow: here => frame.classList.toggle("moving", here) });
  // one filmed line. -> false when it would not play, so that her voice is used
  function playFilm(url, mine) {
    return new Promise(resolve => {
      let last = -1, stuck = 0, seen = false;
      const finish = said => {
        clearInterval(watch);
        talkVideo.onplaying = talkVideo.onended = talkVideo.onerror = talkVideo.onpause = null;
        setTimeout(() => { if (talkVideo.paused || talkVideo.ended) frame.classList.remove("filmed"); }, said ? 450 : 0); // (the next line usually follows at once)
        resolve(said);
      };
      const watch = setInterval(() => {
        if (mine !== turn) return finish(true);
        stuck = talkVideo.currentTime === last ? stuck + 1 : 0;
        last = talkVideo.currentTime;
        if (stuck >= (seen ? 10 : 4)) finish(seen);
      }, 1000);
      talkVideo.onplaying = () => { if (mine !== turn) return; seen = true; frame.classList.add("filmed"); voice = talkVideo; void hearOver(); };
      talkVideo.onended = () => finish(true);
      talkVideo.onerror = () => finish(false);
      // (the phone itself stopped it, a call or an alarm: she stops, and "Go on" picks up the same line)
      talkVideo.onpause = () => { if (mine !== turn) return finish(true); if (!talkVideo.ended) { pause(); finish(true); } };
      talkVideo.muted = false;
      talkVideo.src = url;
      talkVideo.play().catch(() => finish(false));
    });
  }
  // A line is { video, sound() }: the filmed line when there is one, and her recorded voice.
  async function speak(line, mine) {
    if (line.video && (await playFilm(line.video, mine))) return;
    if (mine !== turn) return;
    const url = await line.sound();
    if (!url || mine !== turn) return;
    // (lips on every line: wait a moment for her face)
    if (toni && !toni.here()) await Promise.race([toni.connect(), wait(5000)]);
    if (mine !== turn) return;
    if (toni?.here() && (await toni.say(url, () => mine !== turn))) return;
    if (mine !== turn) return;
    await playUrl(url, mine);
  }
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  // fetched whole, and kept once it has arrived (a video that is not made yet is asked for again the next time)
  function fetched(route, extra, tries) {
    const url = `${API}${route}?${where(extra)}`;
    if (!clips.has(url)) {
      clips.set(url, (async () => {
        for (let attempt = 0; attempt < tries; attempt += 1) {
          const response = await fetch(url, { credentials: "same-origin", signal: within(30000) }).catch(() => null);
          if (response && response.ok) return URL.createObjectURL(await response.blob());
          if (response && response.status !== 429) break;
          if (attempt + 1 < tries) await wait(1500);
        }
        clips.delete(url);
        return null;
      })());
    }
    return clips.get(url);
  }
  async function clip(extra) {
    const sound = () => fetched("audio", extra, 6).then(url => { if (url) void lips?.listenTo(url); return url; });
    const video = extra.said === undefined ? await fetched("video", extra, 1) : null;
    return video || (await sound()) ? { video, sound } : null;
  }
  async function fetchAhead(list) { const mine = lesson; for (const get of list) { if (lesson !== mine) return; await get(); } }
  function stopVoice() { turn += 1; deaf = false; player.pause(); talkVideo.pause(); frame.classList.remove("filmed"); toni?.hush(); face.classList.remove("talking"); }
  // HER FACE AT NO COST PER LEARNER (owner, 25 December 2026: thousands of learners, and her lips must match what she says). public/toni-mouth.js listens to the line on
  // the phone and lays the right mouth on her listening loop as it is said. Nothing is paid per minute and any number of learners can watch.
  const lips = window.createToniMouth?.({ canvas: $("lips"), loop: loopVideo, frame });
  const moveLips = url => (lips && !toni?.here() ? lips.speak(url, player) : () => {}); // -> call what it returns when the line is over
  function playUrl(url, mine) {
    return new Promise(resolve => {
      let last = -1, stuck = 0, rest = () => {};
      const finish = () => { rest(); clearInterval(watch); player.removeEventListener("ended", finish); player.removeEventListener("error", finish); player.removeEventListener("pause", paused); resolve(); };
      // (the phone itself stopped the sound, a call or an alarm: she stops, and "Go on" picks up the same line)
      const paused = () => { if (mine !== turn) return finish(); if (player.paused && !player.ended) { pause(); finish(); } };
      const watch = setInterval(() => {
        if (mine !== turn) return finish();
        stuck = player.currentTime === last ? stuck + 1 : 0;
        last = player.currentTime;
        if (stuck >= 10) finish();
      }, 1000);
      player.addEventListener("ended", finish);
      player.addEventListener("error", finish);
      player.addEventListener("pause", paused);
      player.src = url;
      rest = moveLips(url);
      voice = player;
      player.play().then(() => { if (mine === turn) void hearOver(); }).catch(finish);
    });
  }
  // Says the items in order from `from`, lighting each one up. -> true when all were said, false when stopped part way.
  async function sayAll(items, from, onAt) {
    stopVoice();
    const mine = turn;
    let silent = 0;
    for (let at = from; at < items.length; at += 1) {
      const item = items[at];
      if (item.optional && !(await item.optional)) continue; // (a slide with no explanation)
      if (mine !== turn) return false;
      onAt(at);
      if (item.node) { item.node.classList.add("on"); item.node.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
      const said = await item.clip();
      if (mine !== turn) { if (item.node) item.node.classList.remove("on"); return false; }
      if (said) { face.classList.add("talking"); $("state").textContent = T.talking; saying = item.node ? item.node.textContent : $("course").textContent; deaf = Boolean(item.deaf); if (deaf) overClose(); await speak(said, mine); deaf = false; }
      else { silent += 1; $("state").textContent = T.noVoice; await wait(Math.min(1200 + (item.node?.textContent.length || 20) * 55, 7000)); }
      face.classList.remove("talking");
      if (item.node) item.node.classList.remove("on");
      if (mine !== turn) return false;
      await wait(250);
      if (mine !== turn) return false;
    }
    return true;
  }

  // ---- the lesson ----------------------------------------------------------------------------------------------------------------------
  let lesson = null;       // what the server sent
  let at = 0;              // the slide on the screen
  let line = -1;           // the line she is on (-1 her greeting, 0 the slide's title, then its lines, then her explanation)
  let speaking = false;
  let finished = false;    // she has said the whole slide
  let items = [];
  let greeted = false;
  let quiz = 0;
  let answered = false;    // the quick-check question on the screen has been answered
  let choose = null;       // answers it
  let onward = null;       // at the end of a lesson: goes to the next one
  let place = "start";     // start | slide | check | end | test
  let testRow = [];        // the buttons of the test screen
  let talk = 0;            // one conversation turn; anything that moves the lesson starts a new one, so a late answer is dropped
  let lock = null;
  const keepAwake = () => { if (navigator.wakeLock && !lock) navigator.wakeLock.request("screen").then(value => { lock = value; value.addEventListener("release", () => { lock = null; }); }).catch(() => {}); };
  const status = text => { $("state").textContent = text; };

  function header() {
    if (loopVideo.paused) loopVideo.play().catch(() => {});
    $("course").textContent = lesson.course;
    const position = place === "slide" ? ` · ${fill(T.slide, { s: at + 1, slides: lesson.slides.length })}` : place === "check" ? ` · ${T.check}` : "";
    $("where").textContent = `${fill(T.lesson, { n: lesson.lesson + 1, total: lesson.total })}${position}`;
    const done = place === "end" ? 1 : place === "check" ? .9 : (at + (finished ? 1 : 0)) / (lesson.slides.length + 1);
    $("bar").firstElementChild.style.width = `${Math.round(done * 100)}%`;
  }

  // ---- hearing the learner -------------------------------------------------------------------------------------------------------------
  // The learner just talks: the microphone opens when she stops speaking (and when "Ask a question" is tapped), and closes as soon as they have finished.
  // It is never open while she is speaking, so her own voice cannot cut her off.
  let ears = null;        // one AudioContext, made by the Start tap (a phone only lets a tap make one)
  let mayListen = false;  // the learner allowed the microphone
  let recording = null;
  async function openEars() {
    try { ears = ears || new (window.AudioContext || window.webkitAudioContext)(); void ears.resume(); } catch { ears = null; }
    toni?.wake(ears);
    try {
      if (!window.MediaRecorder) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(track => track.stop());
      mayListen = true;
    } catch { mayListen = false; }
  }
  const stopListening = send => { if (recording) recording.finish(send); };
  // -> the recording, or null when nothing was said
  async function record() {
    stopListening(false);
    overClose();
    const mine = talk;
    let stream;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error("no microphone");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch { mayListen = false; return undefined; }
    mayListen = true;
    if (mine !== talk) { stream.getTracks().forEach(track => track.stop()); return null; }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find(name => MediaRecorder.isTypeSupported?.(name)) || "";
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const pieces = [];
    recorder.addEventListener("dataavailable", event => { if (event.data.size) pieces.push(event.data); });
    let meter = null, source = null;
    try {
      if (ears) { void ears.resume(); meter = ears.createAnalyser(); meter.fftSize = 512; source = ears.createMediaStreamSource(stream); source.connect(meter); }
    } catch { meter = null; }
    const samples = meter ? new Uint8Array(meter.fftSize) : null;
    const level = () => { meter.getByteTimeDomainData(samples); return samples.reduce((top, value) => Math.max(top, Math.abs(value - 128)), 0); };
    return new Promise(resolve => {
      let spoke = false, quiet = 0, passed = 0, floor = 0, began = 0, last = 0;
      const finish = send => {
        if (recording?.finish !== finish) return;
        recording = null;
        clearInterval(timer);
        const hand = () => {
          stream.getTracks().forEach(track => track.stop()); source?.disconnect();
          // (more than a word or two is likely a question: her live face is called while it is being understood)
          resolve(send ? Object.assign(new Blob(pieces, { type: recorder.mimeType || type }), { long: last - began >= 1500 }) : null);
        };
        if (recorder.state === "inactive") return hand();
        recorder.addEventListener("stop", hand, { once: true });
        recorder.stop(); // (the phone goes back to its loud speaker only when the microphone is let go)
      };
      const timer = setInterval(() => {
        passed += 100;
        if (meter && ears.state === "running") {
          const now = level();
          if (passed <= 300) floor = Math.max(floor, now); // (how loud the room is before anyone speaks)
          const loud = Math.min(Math.max(floor * 2.5, 8), 22);
          if (now > loud) { began = spoke ? began : passed; last = passed; spoke = true; quiet = 0; } else quiet += 100;
          if (spoke && quiet >= 1500) return finish(true);
          if (!spoke && passed >= 9000) return finish(false);
        } else if (passed >= 12000) return finish(true);
        if (passed >= 30000) finish(true);
      }, 100);
      recording = { finish };
      recorder.start();
    });
  }

  // ---- speaking over her ----------------------------------------------------------------------------------------------------------------
  // (owner, 25 December 2026: "can i use my voice to tell her to stop?") While her voice sounds the microphone stays open, with the phone's echo cancelling. When the
  // learner speaks she pauses where she is; if it turns out to be nothing (a noise, or her own voice coming back) she carries on from that spot.
  let voice = null;     // what her voice is coming from
  let saying = "";      // the words she is on
  let openMic = null;   // the microphone that is open while she talks
  let falseAlarms = 0;  // noises in a row: after six she stops listening over herself until the next slide
  let deaf = false;     // she is saying the word that stops her: she does not listen for it in her own voice
  // the welcome that names that word is only for a learner whose microphone she can hear
  const welcome = () => ({ lesson: lesson.lesson, hello: mayListen && lesson.voiceStop !== false ? "say" : 1 });
  const overClose = () => { const was = openMic; openMic = null; was?.close?.(); };

  async function hearOver() {
    if (openMic || deaf || !mayListen || !ears || !window.MediaRecorder || lesson?.voiceStop === false || falseAlarms >= 6 || asking !== "idle") return;
    const me = openMic = {};
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch { if (openMic === me) openMic = null; return; }
    if (openMic !== me) { stream.getTracks().forEach(track => track.stop()); return; }
    let meter, source;
    try { void ears.resume(); meter = ears.createAnalyser(); meter.fftSize = 2048; source = ears.createMediaStreamSource(stream); source.connect(meter); }
    catch { stream.getTracks().forEach(track => track.stop()); openMic = null; return; }
    const samples = new Uint8Array(meter.fftSize);
    const level = () => { meter.getByteTimeDomainData(samples); return samples.reduce((top, value) => Math.max(top, Math.abs(value - 128)), 0); };
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find(name => MediaRecorder.isTypeSupported?.(name)) || "";
    let recorder = null, pieces = [], age = 0;
    const begin = () => {
      const mine = pieces = [];
      recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      recorder.addEventListener("dataavailable", event => { if (event.data.size) mine.push(event.data); });
      recorder.start(); age = 0;
    };
    const shut = () => { clearInterval(timer); stream.getTracks().forEach(track => track.stop()); source.disconnect(); };
    me.close = () => { shut(); try { if (recorder.state !== "inactive") recorder.stop(); } catch { /* already stopped */ } };
    let passed = 0, room = 0, hits = 0, spoke = false, quiet = 0, lasted = 0, line = "";
    // what was caught is done with; she listens again if she is still talking
    const done = () => {
      clearInterval(timer);
      if (openMic === me) openMic = null;
      recorder.addEventListener("stop", () => { shut(); void saidOver(new Blob(pieces, { type: recorder.mimeType || type }), line); }, { once: true });
      recorder.stop();
      setTimeout(() => { if (voice && !voice.paused && !voice.ended) void hearOver(); }, 100);
    };
    const timer = setInterval(() => {
      if (openMic !== me) return me.close();
      const now = level();
      passed += 50; age += 50;
      // (her own voice left over in the microphone, and the room, set how loud the learner must be)
      const loud = Math.min(Math.max(room * 2, 14) * (1 + falseAlarms * 0.4), 48);
      if (spoke) {
        lasted += 50;
        quiet = now > loud * 0.7 ? 0 : quiet + 50;
        if (quiet >= 900 || lasted >= 6000) done(); // ("stop" is very short: however little was caught, it is listened to)
        return;
      }
      if (passed <= 560) { room = Math.max(room, Math.min(now, 24)); return; }
      hits = now > loud ? hits + 1 : Math.max(hits - 0.34, 0);
      const sounding = voice && !voice.paused && !voice.ended;
      if (hits >= 3 && sounding) { spoke = true; line = saying; }
      else if (age >= 4000 && now <= loud) { try { recorder.stop(); begin(); } catch { /* keeps the one it has */ } }
    }, 50);
    begin();
  }

  // (owner, 1 January 2027: "she keeps missing words or stopping") A SOUND ALONE NEVER STOPS HER. She talks on while what was caught is understood, and stops only when it
  // is "stop", or something asked of her. A cough, a click, the room or her own voice change nothing at all. (The Stop button stops her at once.)
  async function saidOver(blob, line) {
    const mine = talk;
    let reply = null;
    try {
      reply = await post("ask", { lesson: lesson.lesson, slide: place === "slide" ? at : lesson.slides.length - 1, ...(place === "check" ? { question: quiz, answered } : {}), text: "", over: true, saying: line, live: Boolean(lesson.talk), history: said.slice(-6),
        audioBase64: await base64(blob), mimeType: blob.type });
    } catch { /* not understood this time: she carries on */ }
    if (mine !== talk) return;
    const talking = voice && !voice.paused && !voice.ended;
    // (an "okay" or "yes" said along with her is not a wish to jump: while she talks, moving on is the Next button)
    if (!reply || reply.action === "carry-on" || reply.action === "unclear" || (reply.action === "next" && talking)) { falseAlarms += 1; return; }
    falseAlarms = 0;
    interrupt();
    buttons();
    return act(reply);
  }

  // ---- talking like Kyro ----------------------------------------------------------------------------------------------------------------
  // The lesson is filmed; when the learner wants to talk, this is a live conversation: they speak when they like, she stops when they do, she remembers what was said,
  // and she can go on with the lesson, say a slide again, open a lesson or the final test. It ends itself after a quiet spell, and the server ends it after a few minutes.
  const QUIET_MS = 25000;
  const said = []; // what was said today in these conversations, so she does not forget between them
  let live = null;

  function endLive() {
    const call = live; live = null;
    if (!call) return;
    clearTimeout(call.idle); clearInterval(call.watch);
    call.still?.();
    // (the server hangs up and counts only the time used; "keepalive" lets it go out even as the page is closing)
    if (call.id) void fetch(`${API}talk-end`, { method: "POST", keepalive: true, credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang, course: slug, lesson: lesson.lesson, id: call.id }) }).catch(() => {});
    call.mic?.getTracks().forEach(track => track.stop());
    try { call.channel?.close(); call.peer?.close(); } catch { /* already gone */ }
    if (call.out) { call.out.srcObject = null; }
    toni?.unfollow();
    face.classList.remove("talking", "hearing");
    asking = "idle";
  }

  function bubbleFor(who, words) {
    if (!words) return;
    said.push({ who, words }); if (said.length > 20) said.shift();
    let holder = screen.querySelector("[data-talk]");
    if (!holder) { holder = make("div"); holder.dataset.talk = "1"; screen.append(holder); }
    const line = make("p", who === "toni" ? "note" : "line", who === "toni" ? words : `${T.asked}: ${words}`);
    holder.append(line);
    while (holder.children.length > 4) holder.firstChild.remove();
    line.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // Back to the lesson where it was.
  function resume() {
    interrupt(); clearAnswer();
    // (she has just said so herself, or the learner tapped to go on: no second "let's go on")
    if (place === "slide") return finished ? forward() : void speakFrom(line);
    if (place === "check") return answered ? nextQuestion() : void openCheck(quiz);
    buttons();
  }

  function doAsked(name, args) {
    if (name === "go_on") return resume();
    if (name === "repeat_slide") { interrupt(); clearAnswer(); return place === "check" ? void openCheck(quiz) : replay(); }
    if (name === "next_slide") { interrupt(); clearAnswer(); if (place === "slide") return forward(); if (place === "check" && answered) return nextQuestion(); return resume(); }
    if (name === "previous_slide") { interrupt(); clearAnswer(); return void openSlide(place === "slide" ? Math.max(at - 1, 0) : lesson.slides.length - 1); }
    if (name === "open_lesson") { interrupt(); clearAnswer(); return void load(Math.min(Math.max(Number(args.number) || 1, 1), lesson.total) - 1); }
    if (name === "open_final_test") {
      if (!lesson.done) return status(T.ready);
      endLive(); void openTest();
    }
  }

  async function talkLive(first = "") {
    interrupt();
    const mine = talk;
    asking = "live"; status(T.thinking); buttons();
    const call = live = { idle: 0, watch: 0, wanted: null };
    const stale = () => live !== call || mine !== talk;
    const over = message => { if (stale()) return; endLive(); status(message || T.ready); buttons(); void waitForThem(); };
    const quietFrom = () => { clearTimeout(call.idle); call.idle = setTimeout(() => over(T.ready), QUIET_MS); };
    try {
      call.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (stale()) { call.mic.getTracks().forEach(track => track.stop()); return; }
      mayListen = true;
      void toni?.connect();
      const peer = call.peer = new RTCPeerConnection();
      call.mic.getTracks().forEach(track => peer.addTrack(track, call.mic));
      const out = call.out = new Audio(); out.autoplay = true;
      peer.ontrack = event => {
        const stream = event.streams[0];
        out.srcObject = stream; out.play().catch(() => {});
        // (her lips follow her live voice, worked out on the phone)
        if (lips && !toni?.here()) { call.still?.(); call.still = lips.follow(stream, ears); }
        // (heard from her face, lips in step, when there is one; straight from the line when there is not: never both, never neither)
        call.watch = setInterval(() => { if (toni?.here()) toni.follow(stream); out.muted = Boolean(toni?.following()); }, 250);
      };
      const channel = call.channel = peer.createDataChannel("oai-events");
      const send = event => { if (channel.readyState === "open") channel.send(JSON.stringify(event)); };
      let written = false, id = "";
      channel.onopen = () => {
        if (stale()) return;
        if (first) { send({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: first }] } }); bubbleFor("learner", first); }
        // (her opening words can never do anything on the screen: nothing has been asked yet)
        send({ type: "response.create", ...(first ? {} : { response: { tool_choice: "none" } }) });
        status(T.yourTurn); quietFrom();
      };
      // (a language whose live voice is not good enough writes her words, and they are said in her recorded voice, a sentence at a time so that she starts sooner)
      const voiced = async piece => {
        for (let go = 0; go < 2; go += 1) {
          const response = await fetch(`${API}say`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang, course: slug, lesson: lesson.lesson, talk: id, text: piece }), signal: within(30000) }).catch(() => null);
          if (response?.ok) return URL.createObjectURL(await response.blob());
          if (response?.status === 404) break;
        }
        return "";
      };
      const sayWritten = async words => {
        const pieces = words.split(/(?<=[.!?؟።])\s+/).reduce((list, piece) => { if (list.length && (list[list.length - 1].length < 25 || piece.length < 12)) list[list.length - 1] += ` ${piece}`; else list.push(piece); return list; }, []).map(voiced);
        // THE MICROPHONE IS CLOSED ONLY WHILE HER VOICE CAN BE HEARD (so she does not hear herself; the Stop button stops her then). While a voice is still being made it stays
        // open: a learner who speaks then is heard, and what she was about to say is dropped. It used to close as soon as her words were written, and "go on with the lesson", said
        // during an Amharic wait, was lost (29 December 2026).
        const track = call.mic.getAudioTracks()[0];
        const mic = open => { if (track) track.enabled = open; };
        const own = ++turn;
        call.saying = own;
        clearTimeout(call.idle); call.aloud = true; call.waiting = true; buttons();
        for (const [n, next] of pieces.entries()) {
          // (between sentences the microphone opens again only for a real wait, not for the moment one follows the last)
          let url = n ? await Promise.race([next, wait(1200).then(() => null)]) : null;
          if (url === null) { call.waiting = true; mic(true); url = await next; }
          if (stale() || own !== turn) break;
          if (!url) continue; // (her words are on the screen all the same)
          call.waiting = false; mic(false);
          face.classList.add("talking"); status(T.talking);
          await speak({ sound: async () => url }, own);
          URL.revokeObjectURL(url);
        }
        if (stale() || call.saying !== own) return; // (they spoke, or a newer answer is being said: that one has the screen and the microphone now)
        face.classList.remove("talking"); call.aloud = false; call.waiting = false;
        mic(true);
        buttons();
        if (call.wanted) return void doAsked(...call.wanted);
        status(T.yourTurn); quietFrom();
      };
      channel.onmessage = message => {
        if (stale()) return;
        let event; try { event = JSON.parse(message.data); } catch { return; }
        const type = event.type || "";
        if (type === "input_audio_buffer.speech_started") { if (call.waiting) { turn += 1; call.saying = 0; call.waiting = false; call.aloud = false; call.wanted = null; buttons(); } clearTimeout(call.idle); toni?.quiet(); face.classList.remove("talking"); face.classList.add("hearing"); status(T.yourTurn); }
        else if (type === "input_audio_buffer.speech_stopped") { face.classList.remove("hearing"); status(T.thinking); }
        else if (type === "conversation.item.input_audio_transcription.completed") bubbleFor("learner", String(event.transcript || "").trim());
        else if (type === "output_audio_buffer.started") { clearTimeout(call.idle); face.classList.add("talking"); status(T.talking); }
        else if (type === "output_audio_buffer.stopped" || type === "output_audio_buffer.cleared") {
          face.classList.remove("talking");
          if (call.wanted) return void setTimeout(() => { if (!stale()) doAsked(...call.wanted); }, 900);
          status(T.yourTurn); quietFrom();
        }
        else if (type === "response.done") {
          const items = event.response?.output || [];
          const words = items.flatMap(item => item.content || []).map(part => part.transcript || part.text || "").join(" ").trim();
          bubbleFor("toni", words);
          const asked = items.find(item => item.type === "function_call");
          if (asked) { let args = {}; try { args = JSON.parse(asked.arguments || "{}"); } catch { /* none */ } call.wanted = [asked.name, args]; }
          if (written && words) void sayWritten(words);
          else if (call.wanted && !words) doAsked(...call.wanted);
        }
      };
      peer.onconnectionstatechange = () => { if (["failed", "closed", "disconnected"].includes(peer.connectionState)) over(T.ready); };
      await peer.setLocalDescription(await peer.createOffer());
      const made = await post("talk", { lesson: lesson.lesson, slide: place === "slide" ? at : lesson.slides.length - 1, ...(place === "check" ? { question: quiz, answered } : {}), sdp: peer.localDescription.sdp, history: said.slice(-8) });
      if (stale()) return;
      written = Boolean(made.written); id = call.id = made.id;
      await peer.setRemoteDescription({ type: "answer", sdp: made.sdp });
      setTimeout(() => over(T.ready), made.seconds * 1000);
    } catch (error) {
      if (stale()) return;
      endLive();
      if (error.status === 401 || error.status === 402) return problem(error);
      // (no live conversation this time: she still listens and answers, one question at a time)
      lesson.talk = false;
      void openAndListen();
    }
  }

  // ---- the buttons ---------------------------------------------------------------------------------------------------------------------
  let asking = "idle"; // idle | listening | thinking | live
  function buttons() {
    face.classList.toggle("small", place === "test"); // (in the test the answers need the room)
    face.classList.toggle("pictured", place === "slide" && Boolean(lesson.slides[at]?.pictures?.length)); // (a picture needs room too; her lips are still there to see)
    if (place === "test") { controls.replaceChildren(...testRow.map(item => (typeof item === "function" ? item() : item))); controls.hidden = !testRow.length; return; }
    if (asking === "live") {
      const back = button("red", T.goOn, () => { unlock(); resume(); });
      controls.replaceChildren(...(live?.aloud ? [button("outline", T.stop, () => stopVoice()), back] : [back])); controls.hidden = false; return;
    }
    const ask = button(asking === "listening" ? "red pulse" : "outline", asking === "listening" ? T.listening : asking === "thinking" ? T.thinking : T.ask, askTap);
    const list = [ask];
    if (asking === "listening") list.push(button("plain", T.type, typeQuestion));
    if (place === "slide") {
      const back = button("", T.back, () => (at > 0 ? openSlide(at - 1) : openSlide(0)));
      const middle = speaking ? button("", T.stop, pause) : button("", finished ? T.again : T.play, () => (finished ? replay() : carryOn()));
      list.push(row(back, middle, button(finished && !speaking ? "red" : "", T.next, forward)));
    } else if (place === "check") {
      if (answered) list.push(button("red", T.next, nextQuestion));
      else list.push(row(button("", T.back, () => openSlide(lesson.slides.length - 1)), button("", T.again, () => openCheck(quiz))));
    } else if (place === "end" && onward) list.push(onward);
    controls.replaceChildren(...list);
    controls.hidden = false;
  }
  const setAsking = value => { asking = value; face.classList.toggle("hearing", value === "listening"); buttons(); };

  // Whatever was going on stops: her voice, the microphone and any answer on its way.
  function interrupt() {
    talk += 1;
    waiting = null;
    overClose();
    endLive();
    stopVoice();
    stopListening(false);
    speaking = false;
    asking = "idle";
    face.classList.remove("hearing");
  }
  const clearAnswer = () => screen.querySelectorAll("[data-talk]").forEach(node => node.remove());

  // Says one of her own lines (a check-in, "Well done"), showing it beside her picture.
  async function teacherSays(key) {
    const text = lesson.phrases[key];
    const mine = talk;
    status(text);
    const said = await clip({ lesson: lesson.lesson, phrase: key });
    if (mine !== talk) return false;
    if (said) { stopVoice(); const own = turn; face.classList.add("talking"); saying = text; await speak(said, own); face.classList.remove("talking"); if (own !== turn) return false; }
    else await wait(900);
    return mine === talk;
  }

  // Her turn is over: the learner's begins. "misses" counts silences and words that were not caught.
  async function listen(misses = 0) {
    waiting = null;
    if (!mayListen) { setAsking("idle"); status(T.ready); return; }
    const mine = talk;
    status(T.yourTurn);
    setAsking("listening");
    const blob = await record();
    if (mine !== talk) return;
    if (blob === undefined) { setAsking("idle"); status(T.noMic); return; }
    if (blob === null) {
      setAsking("idle");
      // (a teacher waits, says so once, and waits again; she does not rush on by herself)
      if (misses === 0 && (await teacherSays("wait"))) return listen(1);
      if (mine === talk) { status(T.ready); void waitForThem(); }
      return;
    }
    await understand({ blob }, misses);
  }

  const base64 = blob => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1] || ""); reader.onerror = reject; reader.readAsDataURL(blob); });

  // ---- waiting for them ----------------------------------------------------------------------------------------------------------------
  // (owner, 1 January 2027: "my words won't start her up again") Whenever she has stopped and is waiting, she still listens for "go on", "again" or a question, so a learner
  // never has to find a button. The buttons stay as they are. A noise or talk that is not for her changes nothing, and she lets the microphone go after a while.
  const WAITING_MS = 120000;
  let waiting = null;
  async function waitForThem() {
    const me = waiting = {};
    const mine = talk;
    const gone = () => waiting !== me || mine !== talk || asking !== "idle" || document.visibilityState === "hidden";
    await wait(300); // (the microphone she was using a moment ago is let go first)
    if (gone() || !mayListen || !window.MediaRecorder || ears?.state !== "running" || lesson?.voiceStop === false || !["slide", "check", "end"].includes(place)) return;
    const invite = () => status(place === "check" && !answered ? T.yourTurn : lesson.phrases.wait);
    invite();
    const until = Date.now() + WAITING_MS;
    let missed = 0;
    while (missed < 8 && Date.now() < until) {
      const blob = await record();
      if (gone()) return;
      if (blob === undefined) break;
      if (blob === null) continue;
      status(T.thinking);
      let reply = null;
      try { reply = await post("ask", heardBody({ waiting: true, audioBase64: await base64(blob), mimeType: blob.type })); } catch { /* not understood this time */ }
      if (gone()) return;
      if (reply && reply.action !== "unclear" && reply.action !== "stop") return act(reply);
      if (!reply || reply.action === "unclear") missed += 1;
      invite();
    }
    status(T.ready);
  }

  // What is sent with anything they say or type.
  const heardBody = ({ text = "", simpler = false, ...sound }) => ({ lesson: lesson.lesson, slide: place === "slide" ? at : lesson.slides.length - 1, ...(place === "check" ? { question: quiz, answered } : {}),
    text, simpler, live: Boolean(lesson.talk), history: said.slice(-6), ...sound });

  // What the learner said (or typed) goes to her; what she understood is done here.
  async function understand({ blob = null, text = "", simpler = false }, misses = 0) {
    const mine = ++talk;
    overClose();
    stopVoice();
    if (blob?.long || text || simpler) void toni?.connect();
    status(T.thinking);
    setAsking("thinking");
    let reply;
    try {
      const body = heardBody({ text, simpler, ...(blob ? { audioBase64: await base64(blob), mimeType: blob.type } : {}) });
      // (a dropped signal: the same words are sent once more before she asks them to say it again)
      reply = await post("ask", body).catch(async error => {
        if (error.status && error.status < 500) throw error;
        await wait(1500);
        if (mine !== talk) throw error;
        return post("ask", body);
      });
    } catch (error) {
      if (mine !== talk) return;
      setAsking("idle");
      if (error.status === 401 || error.status === 402) return problem(error);
      if (error.status === 429 && error.said) return status(error.said);
      if (misses < 2 && (await teacherSays("missed"))) return listen(misses + 1);
      if (mine === talk) status(T.failed);
      return;
    }
    if (mine !== talk) return;
    setAsking("idle");
    return act(reply, misses);
  }

  // What she understood, done.
  async function act(reply, misses = 0) {
    const mine = talk;
    switch (reply.action) {
      case "next": if (place === "check") { if (answered) return nextQuestion(); return listen(misses); } if (place === "end") return onward?.click(); return finished ? forward() : carryOn();
      case "again": return place === "check" ? openCheck(quiz) : replay();
      case "back": return place === "slide" ? openSlide(Math.max(at - 1, 0)) : openSlide(lesson.slides.length - 1);
      case "stop": status(T.stopped); buttons(); void waitForThem(); return;
      case "choose": return choose?.(reply.choice);
      case "guess": if (await teacherSays("guess")) return listen(misses); return;
      case "answer": return answerAloud(reply);
      case "talk": return talkLive(reply.heard);
      default: if (misses < 2 && (await teacherSays("missed"))) return listen(misses + 1); if (mine === talk) { status(T.ready); void waitForThem(); }
    }
  }

  async function answerAloud(reply) {
    const mine = talk;
    for (const [who, words] of [["learner", reply.heard], ["toni", reply.answer]]) if (words) said.push({ who, words });
    said.splice(0, said.length - 20);
    clearAnswer();
    const bubble = make("div"); bubble.dataset.talk = "1";
    if (reply.heard) bubble.append(make("p", "line", `${T.asked}: ${reply.heard}`));
    const words = make("p", "note", reply.answer);
    bubble.append(words, button("", T.still, () => { unlock(); interrupt(); void understand({ simpler: true }); }));
    screen.append(bubble);
    words.scrollIntoView({ block: "nearest", behavior: "smooth" });
    // (an answer is said by her live face; a few seconds for it to arrive, and the answer is heard either way)
    if (toni) await Promise.race([toni.connect(), wait(5000)]);
    if (mine !== talk) return;
    const parts = Array.from({ length: reply.parts }, (_, part) => ({ node: words, clip: () => clip({ lesson: lesson.lesson, said: reply.said, part }) }));
    void fetchAhead(parts.map(item => item.clip));
    if (!(await sayAll(parts, 0, () => {})) || mine !== talk) return;
    if (!(await teacherSays("helped"))) return;
    await listen();
  }

  function askTap() {
    unlock();
    if (asking === "listening") return stopListening(true);
    if (asking === "thinking") return;
    interrupt();
    void toni?.connect(); // (a question is coming)
    void (lesson.talk ? talkLive() : openAndListen());
  }
  async function openAndListen() {
    const mine = talk;
    if (!ears || !mayListen) await openEars();
    if (mine !== talk) return;
    if (!mayListen) return typeQuestion(T.noMic);
    await listen(1);
  }

  function typeQuestion(message) {
    interrupt();
    clearAnswer();
    status(typeof message === "string" && message ? message : T.type);
    buttons();
    const holder = make("div"); holder.dataset.talk = "1";
    const box = make("textarea"); box.setAttribute("aria-label", T.type); box.maxLength = 600; box.placeholder = T.type;
    holder.append(box, button("red", T.send, () => { const text = box.value.trim(); if (!text) return; unlock(); clearAnswer(); void understand({ text }); }));
    screen.append(holder);
    box.focus();
  }

  // ---- the slides ----------------------------------------------------------------------------------------------------------------------
  function openSlide(index, { speak = true } = {}) {
    interrupt();
    place = "slide"; at = index; line = -1; finished = false; falseAlarms = 0;
    const slide = lesson.slides[at];
    const card = make("div", "card");
    const title = make("h2", "", slide.title);
    const lines = slide.lines.map(text => make("p", "line", text));
    // (the picture of what she is saying, above her words, and it stays there while the lines go by)
    const art = (slide.pictures || []).map(src => {
      const film = /\.mp4$/.test(src), shown = film ? make("video", "art") : make("img", "art");
      if (film) { shown.muted = shown.loop = shown.autoplay = shown.playsInline = true; shown.setAttribute("aria-label", slide.title); } else shown.alt = slide.title; // (her voice is the sound: a clip is silent)
      shown.src = src; shown.addEventListener("error", () => shown.remove()); return shown;
    });
    card.classList.toggle("pictured", art.length > 0);
    const arts = make("div", "arts"); arts.append(...art);
    card.append(title, ...(art.length ? [arts] : []), ...lines);
    const part = n => () => clip({ lesson: lesson.lesson, slide: index, part: n });
    items = [title, ...lines].map((node, n) => ({ id: n, node, clip: part(n) }));
    if (!greeted && index === 0) items.unshift({ id: -1, node: null, deaf: true, clip: () => clip(welcome()) });
    if (slide.kind === "slide") {
      const note = make("p", "note"); note.hidden = true; card.append(note);
      const written = get("note", { lesson: lesson.lesson, slide: index }).then(answer => { note.textContent = answer.text || ""; note.hidden = !answer.text; return answer.text; }).catch(() => "");
      items.push({ id: slide.lines.length + 1, node: note, optional: written, clip: async () => ((await written) ? part(slide.lines.length + 1)() : null) });
    }
    screen.replaceChildren(card); screen.scrollTop = 0;
    header();
    face.hidden = false;
    void fetchAhead(items.map(item => item.clip)); // (the slide's lines are fetched ahead, so there is no gap between them)
    if (speak) void speakFrom(-1); else buttons();
  }

  // Says the slide from one line on (by its number, so it is the same line even when the greeting is no longer in front of it).
  async function speakFrom(id) {
    keepAwake();
    clearAnswer();
    finished = false;
    speaking = true;
    status(T.talking);
    buttons();
    const mine = talk;
    const start = Math.max(items.findIndex(item => item.id >= id), 0);
    const all = await sayAll(items, start, n => { line = items[n].id; if (items[n].id >= 0) greeted = true; });
    if (!all || mine !== talk) return;
    speaking = false;
    finished = true;
    header();
    buttons();
    const following = lesson.slides[at + 1];
    if (following) void fetchAhead([0, ...following.lines.map((_, n) => n + 1)].map(part => () => clip({ lesson: lesson.lesson, slide: at + 1, part })));
    // (the slides about the course run on by themselves, up to the test and certificate, where she stops for questions)
    if (lesson.slides[at].kind === "about") { await wait(700); if (mine === talk) openSlide(at + 1); return; }
    // (after the opening, and after teaching a slide, she asks whether it made sense, and waits)
    if (["rules", "intro", "slide"].includes(lesson.slides[at].kind)) { if (!(await teacherSays("checkin"))) return; }
    await listen();
  }

  // Back to where she was, the way a teacher says it: "Good. Let's go on."
  async function carryOn() {
    interrupt();
    clearAnswer();
    const from = line, mine = talk;
    speaking = true; buttons();
    if (from >= 0 && !(await teacherSays("resume"))) return;
    if (mine === talk) await speakFrom(from);
  }
  function replay() { interrupt(); void speakFrom(0); }
  function pause() { interrupt(); status(T.stopped); buttons(); void waitForThem(); }
  function forward() {
    if (at + 1 < lesson.slides.length) openSlide(at + 1);
    else if (lesson.checks.length) openCheck(0);
    else void openEnd();
  }

  // ---- quick check ---------------------------------------------------------------------------------------------------------------------
  function nextQuestion() { if (quiz + 1 < lesson.checks.length) openCheck(quiz + 1); else void openEnd(); }

  async function openCheck(index) {
    interrupt();
    place = "check"; quiz = index; answered = false; falseAlarms = 0;
    const item = lesson.checks[index];
    const card = make("div", "card");
    const question = make("h2", "", item.question);
    const reason = make("p", "note"); reason.hidden = true;
    choose = async choice => {
      if (answered) return;
      interrupt();
      options.forEach(node => { node.disabled = true; });
      const mine = talk;
      let result;
      try { result = await post("check", { lesson: lesson.lesson, question: index, choice }); }
      catch { options.forEach(node => { node.disabled = false; }); status(T.failed); buttons(); return; }
      if (mine !== talk) return;
      answered = true;
      options[result.answer].classList.add("right");
      if (!result.right) options[choice].classList.add("wrong");
      reason.textContent = `${result.right ? T.right : `${T.wrong} ${item.options[result.answer]}.`} ${result.why}`;
      reason.hidden = false;
      reason.scrollIntoView({ block: "nearest", behavior: "smooth" });
      buttons();
      if (!(await teacherSays(result.right ? "praise" : "gentle"))) return;
      if (!(await sayAll([{ node: reason, clip: () => clip({ lesson: lesson.lesson, check: index, why: 1 }) }], 0, () => {})) || mine !== talk) return;
      await listen();
    };
    const options = item.options.map((text, choice) => button("option", `${choice + 1}. ${text}`, () => { unlock(); void choose(choice); }));
    card.append(question, ...options, reason);
    screen.replaceChildren(card); screen.scrollTop = 0;
    header();
    face.hidden = false;
    buttons();
    const mine = talk;
    status(T.talking);
    if (!(await sayAll([{ node: question, clip: () => clip({ lesson: lesson.lesson, check: index }) }], 0, () => {})) || mine !== talk) return;
    if (!(await teacherSays("quiz"))) return;
    await listen();
  }

  async function openEnd() {
    interrupt();
    place = "end"; onward = null;
    face.hidden = false;
    status(T.teacher);
    header();
    screen.replaceChildren(make("p", "center", T.loading));
    buttons();
    const mine = talk;
    let result;
    try { result = await post("done", { lesson: lesson.lesson }); }
    catch {
      if (mine !== talk) return;
      screen.replaceChildren(make("p", "center", T.failed));
      onward = button("red", T.retry, () => { void openEnd(); });
      buttons();
      return;
    }
    if (mine !== talk) return;
    screen.replaceChildren(make("h2", "center", result.done ? T.courseDone : T.finished));
    if (result.done) onward = button("red", T.test, () => { unlock(); void openTest(); });
    else onward = button("red", T.nextLesson, () => { unlock(); interrupt(); void load(result.next); });
    buttons();
    if (!(await teacherSays("praise"))) return;
    await listen(1);
  }

  // ---- the final test -------------------------------------------------------------------------------------------------------------------
  // One question to a screen. She reads it, the learner says the number or taps the answer. Right and wrong are only shown when the test is over.
  const testSound = (view, what, extra = {}) => ({ video: null, sound: () => fetched("test-audio", { what, id: view.id, ...extra }, 3).then(url => { if (url) void lips?.listenTo(url); return url; }) });
  async function testScreen(view, card, controlsNow) {
    interrupt();
    place = "test"; onward = null; testRow = controlsNow;
    face.hidden = false;
    $("course").textContent = lesson.course;
    $("where").textContent = view.n ? `${view.words.title} · ${view.n} / ${view.total}` : view.words.title;
    $("bar").firstElementChild.style.width = `${view.n ? Math.round(((view.n - 1) / view.total) * 100) : 100}%`;
    screen.replaceChildren(card); screen.scrollTop = 0;
    status(T.talking);
    buttons();
  }
  const sayTest = async (view, node, what, extra) => { const mine = talk; speaking = true; const all = await sayAll([{ node, deaf: true, clip: async () => testSound(view, what, extra) }], 0, () => {}); speaking = false; return all && mine === talk; };

  async function openTest() {
    interrupt();
    place = "test"; testRow = []; falseAlarms = 0;
    face.hidden = false; screen.replaceChildren(make("p", "center", T.loading)); buttons();
    const mine = talk;
    let view;
    try { view = await get("test", {}); }
    catch (error) {
      if (mine !== talk) return;
      if (error.status === 401 || error.status === 402) return problem(error);
      screen.replaceChildren(make("p", "center", error.said || T.failed));
      testRow = [button("red", T.retry, () => { unlock(); void openTest(); }), button("", T.back, () => openSlide(0))];
      return buttons();
    }
    if (mine !== talk) return;
    showTest(view);
  }
  function showTest(view) {
    if (view.stage === "question") return void testQuestion(view);
    if (view.stage === "name") return void testName(view);
    if (view.stage === "review") return void testResult(view);
    return void testCertificate(view);
  }

  async function testQuestion(view) {
    const w = view.words;
    const card = make("div", "card testing");
    const question = make("h2", "", view.question);
    let sent = false;
    const answer = async choice => {
      if (sent) return;
      sent = true; interrupt();
      options.forEach(node => { node.disabled = true; });
      options[choice].classList.add("picked");
      const mine = talk;
      let next;
      try { next = await post("test", { n: view.n, choice }); }
      catch (error) {
        if (mine !== talk) return;
        if (error.status === 409) return void openTest(); // (the server started again: so does the test)
        sent = false; options.forEach(node => { node.disabled = false; node.classList.remove("picked"); }); status(T.failed); return buttons();
      }
      if (mine === talk) showTest({ words: w, ...next });
    };
    const options = view.options.map((text, choice) => button("option", `${choice + 1}. ${text}`, () => { unlock(); void answer(choice); }));
    card.append(question, ...options, make("p", "note", w.sayNumber));
    const mic = () => button(asking === "listening" ? "red pulse" : "outline", asking === "listening" ? T.listening : asking === "thinking" ? T.thinking : w.speak, () => {
      unlock();
      if (asking === "listening") return stopListening(true);
      if (asking === "thinking") return;
      interrupt(); buttons();
      void (async () => { if (!ears || !mayListen) await openEars(); if (!mayListen) return status(T.noMic); await testHear(view, answer); })();
    });
    await testScreen(view, card, [mic, row(button("", T.again, () => { unlock(); void testQuestion(view); }), button("", w.toLessons, () => openSlide(0)))]);
    if (!(await sayTest(view, question, "question", { n: view.n }))) return;
    await testHear(view, answer);
  }

  async function testHear(view, answer, misses = 0) {
    if (!mayListen) { status(view.words.sayNumber); return buttons(); }
    const mine = talk;
    status(T.yourTurn);
    setAsking("listening");
    const blob = await record();
    if (mine !== talk) return;
    setAsking("idle");
    if (!blob) return status(view.words.sayNumber);
    status(T.thinking);
    setAsking("thinking");
    let reply = null;
    try { reply = await post("test-heard", { n: view.n, audioBase64: await base64(blob), mimeType: blob.type }); } catch { /* asked for again below */ }
    if (mine !== talk) return;
    setAsking("idle");
    if (reply && Number.isInteger(reply.choice)) return answer(reply.choice);
    status(reply?.message || T.failed);
    if (!misses) { await wait(1800); if (mine === talk) return testHear(view, answer, 1); }
  }

  const scoreOf = view => view.words.score.replace("{right}", view.right).replace("{total}", view.total);

  async function testName(view) {
    const w = view.words;
    const card = make("div", "card");
    const title = make("h2", "center", w.passed);
    const box = make("input"); box.type = "text"; box.value = view.name || ""; box.maxLength = 80; box.autocomplete = "name"; box.setAttribute("aria-label", w.nameAsk);
    const wrong = make("p", "note"); wrong.hidden = true;
    card.append(title, make("p", "center", scoreOf(view)), make("p", "line", w.nameAsk), box, wrong);
    const mic = () => button(asking === "listening" ? "red pulse" : "outline", asking === "listening" ? T.listening : asking === "thinking" ? T.thinking : w.sayName, () => {
      unlock();
      if (asking === "listening") return stopListening(true);
      if (asking === "thinking") return;
      interrupt(); buttons();
      void (async () => {
        if (!ears || !mayListen) await openEars();
        if (!mayListen) return status(T.noMic);
        const mine = talk;
        status(T.yourTurn); setAsking("listening");
        const blob = await record();
        if (mine !== talk) return;
        setAsking("idle");
        if (!blob) return status(T.ready);
        status(T.thinking); setAsking("thinking");
        let reply = null;
        try { reply = await post("test-heard", { name: true, audioBase64: await base64(blob), mimeType: blob.type }); } catch { /* said below */ }
        if (mine !== talk) return;
        setAsking("idle");
        if (reply?.name) box.value = reply.name;
        status(reply?.name ? T.ready : reply?.message || T.failed);
      })();
    });
    const go = button("red", w.makeCert, async () => {
      unlock(); interrupt(); go.disabled = true;
      const mine = talk;
      try { const made = await post("certificate", { name: box.value }); if (mine === talk) showTest(made); }
      catch (error) { if (mine !== talk) return; go.disabled = false; wrong.textContent = error.said || T.failed; wrong.hidden = false; }
    });
    await testScreen(view, card, [mic, go]);
    status(T.talking);
    await sayTest(view, title, "passed");
    if (place === "test" && asking === "idle") status("");
  }

  async function testResult(view, at = -1) {
    const w = view.words;
    const card = make("div", "card");
    const item = at < 0 ? null : view.missed[at];
    const title = make("h2", item ? "" : "center", item ? item.question : w.notYet);
    if (item) card.append(title, make("p", "line", `${w.rightAnswer} ${item.answer}`), make("p", "note", item.why));
    else card.append(title, make("p", "center", scoreOf(view)));
    const last = item && at + 1 >= view.missed.length;
    const forward = !item ? button("red", w.missed, () => { unlock(); void testResult(view, 0); })
      : last ? button("red", w.tryAgain, () => { unlock(); void openTest(); })
      : button("red", T.next, () => { unlock(); void testResult(view, at + 1); });
    await testScreen(view, card, [forward, button("", w.toLessons, () => openSlide(0))]);
    await sayTest(view, title, item ? "review" : "notyet", item ? { i: at } : {});
  }

  async function testCertificate(view) {
    const w = view.words;
    const card = make("div", "card center");
    const title = make("h2", "", w.certReady);
    const link = make("a", "button red", w.seeCert); link.href = view.certificate.url; link.target = "_blank"; link.rel = "noopener";
    card.append(title, make("p", "", scoreOf(view)), make("p", "note", `${w.certNumber}: ${view.certificate.number}`));
    await testScreen(view, card, [link, button("", w.toLessons, () => openSlide(0))]);
    await sayTest(view, title, "certificate");
  }

  // ---- opening -------------------------------------------------------------------------------------------------------------------------
  function problem(error) {
    toni?.close();
    face.hidden = true;
    const link = make("a", "button red", T.signIn);
    link.href = `${ACCOUNT}#lang=${lang}&course=${encodeURIComponent(slug)}`; link.target = "_top";
    // (someone not signed in gets one plain sentence in their language, never the server's own wording)
    if (error.status === 401 || error.status === 402) show([make("p", "center", error.status === 401 ? T.signInFirst : error.said || T.signIn)], [link]);
    else show([make("p", "center", error.said || T.failed)], [button("red", T.retry, () => { unlock(); void load(); })]);
  }

  async function load(index) {
    interrupt();
    clips.clear();
    show([make("p", "center", T.loading)]);
    try { lesson = await get("lesson", index === undefined ? {} : { lesson: index }); }
    catch (error) { problem(error); return; }
    openSlide(0);
    void fetchPhrases();
  }
  const fetchPhrases = () => fetchAhead(Object.keys(lesson.phrases).map(phrase => () => clip({ lesson: lesson.lesson, phrase })));

  async function start() {
    show([make("p", "center", T.loading)]);
    try { lesson = await get("lesson", {}); }
    catch (error) { problem(error); return; }
    place = "start";
    $("course").textContent = lesson.course;
    $("where").textContent = `${fill(T.lesson, { n: lesson.lesson + 1, total: lesson.total })} · ${lesson.title}`;
    const picture = make("div", "frame big"), moving = make("video"); moving.poster = "/kyro-teacher.webp"; moving.autoplay = true; moving.setAttribute("aria-hidden", "true");
    picture.append(keepMoving(moving));
    const box = make("div", "center"); box.append(picture, make("p", "", T.teacher));
    // (the one tap that lets the phone play her voice and hear the learner)
    const open = test => async () => {
      unlock(); keepAwake();
      const ready = make("p", "", T.loading);
      show([box, ready]);
      moving.play().catch(() => {});
      // (the phone asks about the microphone: say why, and never hold the lesson for a question nobody answers - an answer given later still counts)
      const why = setTimeout(() => { ready.textContent = T.allowMic; }, 1500);
      await Promise.race([openEars(), wait(12000)]);
      clearTimeout(why);
      void fetchPhrases();
      // (a filmed greeting starts at once; one not filmed yet waits a few seconds for her live face, and no longer)
      if (test) return void openTest();
      const hello = await clip(welcome());
      if (!hello?.video && toni) await Promise.race([toni.connect(), wait(6000)]);
      openSlide(0);
    };
    // (someone who has finished every lesson can go straight to the test)
    show([box], wantsTest ? [button("red", T.test, open(true))] : lesson.done ? [button("red", T.start, open(false)), button("outline", T.test, open(true))] : [button("red", T.start, open(false))]);
    if (!wantsTest) void clip({ lesson: lesson.lesson, hello: "say" });
  }

  // A locked phone or another app: she stops and the microphone closes; "Go on" is there when the learner comes back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") loopVideo.play().catch(() => {});
    if (document.visibilityState !== "hidden" || !lesson || place === "start") return;
    interrupt(); toni?.close(); status(T.stopped); buttons();
  });

  // Tell the Koach Learn page around this one that the tutor is answering (it shows "unavailable" when it hears nothing).
  if (window.parent !== window) {
    const tell = type => window.parent.postMessage({ type }, "*");
    const check = () => fetch("/api/healthz", { cache: "no-store" }).then(response => tell(response.ok ? "kyro-ready" : "kyro-down")).catch(() => tell("kyro-down"));
    check();
    setInterval(check, 30000);
  }

  if (slug) void start(); else show([make("p", "center", T.failed)]);
})();
