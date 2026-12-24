// THE FRONT DOOR (owner, 24 December 2026: "yes, build the one-button front door"; many of the people Kyro is for read very little).
// Someone who is not signed in sees one big "Tap to talk" button, the ten languages each written in its own words, and a small "I have an account".
// No name to type: the tap asks for the microphone (with a picture of which button to press), starts a guest, and Kyro says hello first.
// The sign-in form is the same one as before, one tap away. Inside a Koach Learn lesson the door is not used: students sign in or start by name there.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KyroFrontDoor = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const LANGUAGES = Object.freeze([["en", "English"], ["es", "Español"], ["fr", "Français"], ["pt", "Português"], ["ar", "العربية"], ["sw", "Kiswahili"], ["ha", "Hausa"], ["am", "አማርኛ"], ["yo", "Yorùbá"], ["ig", "Igbo"]]);

  // (the other nine are first drafts that no native speaker has read)
  const WORDS = Object.freeze({
    en: { talk: "Tap to talk", allow: "Tap “Allow”", blocked: "Tap the lock at the top. Then allow the microphone.", again: "Try again", opening: "One moment…", failed: "That did not work. Tap again.", account: "I have an account", back: "Back" },
    es: { talk: "Toca para hablar", allow: "Toca “Permitir”", blocked: "Toca el candado de arriba. Después permite el micrófono.", again: "Probar otra vez", opening: "Un momento…", failed: "No funcionó. Toca otra vez.", account: "Tengo una cuenta", back: "Atrás" },
    fr: { talk: "Touchez pour parler", allow: "Touchez « Autoriser »", blocked: "Touchez le cadenas en haut. Puis autorisez le micro.", again: "Réessayer", opening: "Un instant…", failed: "Ça n’a pas marché. Touchez encore.", account: "J’ai un compte", back: "Retour" },
    pt: { talk: "Toque para falar", allow: "Toque em “Permitir”", blocked: "Toque no cadeado em cima. Depois permita o microfone.", again: "Tentar de novo", opening: "Um momento…", failed: "Não funcionou. Toque de novo.", account: "Tenho uma conta", back: "Voltar" },
    ar: { talk: "اضغط للتحدث", allow: "اضغط «سماح»", blocked: "اضغط على القفل في الأعلى، ثم اسمح بالميكروفون.", again: "حاول مرة أخرى", opening: "لحظة…", failed: "لم ينجح ذلك. اضغط مرة أخرى.", account: "لديّ حساب", back: "رجوع" },
    sw: { talk: "Gusa uongee", allow: "Gusa “Ruhusu”", blocked: "Gusa kufuli iliyo juu. Kisha ruhusu maikrofoni.", again: "Jaribu tena", opening: "Subiri kidogo…", failed: "Haikufanya kazi. Gusa tena.", account: "Nina akaunti", back: "Rudi" },
    ha: { talk: "Danna ka yi magana", allow: "Danna “Ba da izini”", blocked: "Danna makullin da ke sama. Sannan ka ba makirufo izini.", again: "Sake gwadawa", opening: "Jira kaɗan…", failed: "Bai yi aiki ba. Sake dannawa.", account: "Ina da asusu", back: "Koma baya" },
    am: { talk: "ለመናገር ይንኩ", allow: "«ፍቀድ» የሚለውን ይንኩ", blocked: "ከላይ ያለውን ቁልፍ ምልክት ይንኩ። ከዚያ ማይክሮፎኑን ይፍቀዱ።", again: "እንደገና ይሞክሩ", opening: "አንድ አፍታ…", failed: "አልተሳካም። እንደገና ይንኩ።", account: "መለያ አለኝ", back: "ተመለስ" },
    yo: { talk: "Tẹ láti sọ̀rọ̀", allow: "Tẹ “Gbà láàyè”", blocked: "Tẹ àmì àgádágodo tó wà lókè. Lẹ́yìn náà gba gbohùngbohùn láàyè.", again: "Gbìyànjú lẹ́ẹ̀kan sí i", opening: "Dúró díẹ̀…", failed: "Kò ṣiṣẹ́. Tẹ̀ ẹ́ lẹ́ẹ̀kan sí i.", account: "Mo ní àkọọ́lẹ̀", back: "Padà" },
    ig: { talk: "Pịa ka i kwuo okwu", allow: "Pịa “Kwe”", blocked: "Pịa mkpọchi dị n’elu. Wee kwe ka igwe okwu rụọ ọrụ.", again: "Nwaa ọzọ", opening: "Chere ntakịrị…", failed: "Ọ rụghị ọrụ. Pịa ọzọ.", account: "Enwere m akaụntụ", back: "Laghachi" }
  });
  const words = language => WORDS[language] || WORDS.en;

  // Pictures of what to press: the browser's own question with "allow" ringed, and the lock at the top once it has been refused.
  const MIC = '<path d="M0-13a6 6 0 0 1 6 6v7a6 6 0 0 1-12 0v-7a6 6 0 0 1 6-6zM-10-1a10 10 0 0 0 20 0M0 9v7M-6 16h12" fill="none" stroke="#173240" stroke-width="2.6" stroke-linecap="round"/>';
  const PICTURES = Object.freeze({
    allow: `<svg viewBox="0 0 220 120" width="220" height="120"><rect x="4" y="4" width="212" height="112" rx="14" fill="#fff"/><g transform="translate(110 38)">${MIC}</g><rect x="22" y="74" width="78" height="30" rx="8" fill="#d8dee3"/><rect x="120" y="74" width="78" height="30" rx="8" fill="#1f8a5b"/><path d="M147 89l8 8 17-18" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><rect x="113" y="67" width="92" height="44" rx="13" fill="none" stroke="#f5a623" stroke-width="5"/></svg>`,
    blocked: `<svg viewBox="0 0 220 120" width="220" height="120"><rect x="4" y="4" width="212" height="112" rx="14" fill="#fff"/><rect x="16" y="18" width="188" height="30" rx="15" fill="#e8ecef"/><g transform="translate(36 33)"><rect x="-7" y="-2" width="14" height="11" rx="2" fill="#173240"/><path d="M-4-2v-3a4 4 0 0 1 8 0v3" fill="none" stroke="#173240" stroke-width="2.4"/></g><circle cx="36" cy="33" r="18" fill="none" stroke="#f5a623" stroke-width="5"/><g transform="translate(80 84)">${MIC}</g><rect x="112" y="70" width="62" height="30" rx="15" fill="#1f8a5b"/><circle cx="159" cy="85" r="11" fill="#fff"/></svg>`
  });

  // hooks: language(), setLanguage(code), takeMicrophone(), microphoneRefused(), enter() -> true when in, talk(microphone)
  function install(doc, hooks) {
    const view = doc?.querySelector("#loginView");
    const talk = doc?.querySelector("#doorTalkBtn");
    if (!view || !talk) return false;
    if (doc.documentElement.classList.contains("in-koachlearn")) { view.removeAttribute("data-door"); return false; }
    const at = id => doc.querySelector(id);
    let busy = false;
    let help = "";
    let message = "";

    function draw() {
      const say = words(hooks.language());
      at("#doorTalkWord").textContent = say.talk;
      at("#doorAccountBtn").textContent = say.account;
      at("#doorBackBtn").textContent = say.back;
      at("#doorMessage").textContent = message ? say[message] : "";
      at("#doorHelp").hidden = !help;
      at("#doorHelpPicture").innerHTML = help ? PICTURES[help] : "";
      at("#doorHelpWords").textContent = help ? say[help] : "";
      talk.disabled = busy;
      for (const button of at("#doorLanguages").children) button.setAttribute("aria-pressed", String(button.dataset.language === hooks.language()));
    }
    const show = (next = {}) => { if ("help" in next) help = next.help; if ("message" in next) message = next.message; draw(); };

    for (const [code, name] of LANGUAGES) {
      const button = doc.createElement("button");
      button.type = "button";
      button.dataset.language = code;
      button.lang = code;
      button.textContent = name;
      button.addEventListener("click", () => { hooks.setLanguage(code); draw(); });
      at("#doorLanguages").appendChild(button);
    }
    at("#doorAccountBtn").addEventListener("click", () => view.setAttribute("data-door", "account"));
    at("#doorBackBtn").addEventListener("click", () => view.setAttribute("data-door", "open"));
    talk.addEventListener("click", async () => {
      if (busy) return;
      busy = true;
      // The microphone is asked for first, inside the tap itself, while the picture shows which button to press.
      let microphone;
      const asking = hooks.takeMicrophone();
      const picture = setTimeout(() => show({ help: "allow" }), 500); // (not shown when it was already allowed)
      show({ help: "", message: "" });
      try {
        microphone = await asking;
      } catch {
        clearTimeout(picture);
        busy = false;
        const refused = await Promise.resolve(hooks.microphoneRefused()).catch(() => false);
        show({ help: refused ? "blocked" : "allow", message: "" });
        return;
      }
      clearTimeout(picture);
      show({ help: "", message: "opening" });
      const inside = await Promise.resolve(hooks.enter()).catch(() => false);
      busy = false;
      if (!inside) {
        microphone?.getTracks?.().forEach(track => track.stop());
        show({ message: "failed" });
        return;
      }
      show({ message: "" });
      await Promise.resolve(hooks.talk(microphone)).catch(() => { /* the screen inside says what to do */ });
    });
    draw();
    return true;
  }

  return { install, words, WORDS, LANGUAGES, PICTURES };
});
