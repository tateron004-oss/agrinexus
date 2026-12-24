// THE FRONT DOOR (owner, 24 December 2026: "yes, build the one-button front door"; many of the people Kyro is for read very little).
// Someone who is not signed in sees one big "Tap to talk" button, the ten languages each written in its own words, and two plain choices: "Make an account" and "Sign in".
// Talking needs no name: the tap asks for the microphone (with a picture of which button to press), starts a guest, and Kyro says hello first.
// Making an account asks one thing per screen (name, then email, then password). Signing in is email, password and one button.
// "Forgot password?" asks for the email and sends a link; the link opens Kyro on one box for a new password, and saving it signs the person in.
// Inside a Koach Learn lesson the door is not used: students sign in or start by name there.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KyroFrontDoor = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const LANGUAGES = Object.freeze([["en", "English"], ["es", "Español"], ["fr", "Français"], ["pt", "Português"], ["ar", "العربية"], ["sw", "Kiswahili"], ["ha", "Hausa"], ["am", "አማርኛ"], ["yo", "Yorùbá"], ["ig", "Igbo"]]);

  // (the other nine are first drafts that no native speaker has read)
  const WORDS = Object.freeze({
    en: { talk: "Tap to talk", allow: "Tap “Allow”", blocked: "Tap the lock at the top. Then allow the microphone.", again: "Try again", opening: "One moment…", failed: "That did not work. Tap again.", back: "Back",
      join: "Make an account", signIn: "Sign in", nameQuestion: "What is your name?", emailQuestion: "What is your email?", passwordQuestion: "Choose a password", passwordHint: "8 letters or numbers, or more", next: "Next", finish: "Make my account", show: "Show", hide: "Hide", email: "Email", password: "Password",
      badName: "Type your name.", badEmail: "Check your email. It is not right.", badPassword: "Type 8 or more letters or numbers.", exists: "You already have an account.", busy: "Too many tries. Wait a little.", wrong: "The email or password is not right.", missing: "Type your email and password.",
      forgot: "Forgot password?", send: "Send it", checkEmail: "Check your email. Press the link in it. It works for 30 minutes. Look in Spam too.", cannotSend: "We cannot send email right now.", newPassword: "Choose a new password", save: "Save", oldLink: "That link is too old. Ask for a new one." },
    es: { talk: "Toca para hablar", allow: "Toca “Permitir”", blocked: "Toca el candado de arriba. Después permite el micrófono.", again: "Probar otra vez", opening: "Un momento…", failed: "No funcionó. Toca otra vez.", back: "Atrás",
      join: "Crear una cuenta", signIn: "Entrar", nameQuestion: "¿Cómo te llamas?", emailQuestion: "¿Cuál es tu correo?", passwordQuestion: "Elige una contraseña", passwordHint: "8 letras o números, o más", next: "Siguiente", finish: "Crear mi cuenta", show: "Ver", hide: "Ocultar", email: "Correo", password: "Contraseña",
      badName: "Escribe tu nombre.", badEmail: "Revisa tu correo. No está bien.", badPassword: "Escribe 8 letras o números, o más.", exists: "Ya tienes una cuenta.", busy: "Demasiados intentos. Espera un poco.", wrong: "El correo o la contraseña no es correcto.", missing: "Escribe tu correo y tu contraseña.",
      forgot: "¿Olvidaste tu contraseña?", send: "Enviar", checkEmail: "Revisa tu correo. Toca el enlace. Sirve 30 minutos. Mira también en Spam.", cannotSend: "Ahora no podemos enviar correos.", newPassword: "Elige una contraseña nueva", save: "Guardar", oldLink: "Ese enlace ya es viejo. Pide uno nuevo." },
    fr: { talk: "Touchez pour parler", allow: "Touchez « Autoriser »", blocked: "Touchez le cadenas en haut. Puis autorisez le micro.", again: "Réessayer", opening: "Un instant…", failed: "Ça n’a pas marché. Touchez encore.", back: "Retour",
      join: "Créer un compte", signIn: "Se connecter", nameQuestion: "Comment vous appelez-vous ?", emailQuestion: "Quel est votre e-mail ?", passwordQuestion: "Choisissez un mot de passe", passwordHint: "8 lettres ou chiffres, ou plus", next: "Suivant", finish: "Créer mon compte", show: "Voir", hide: "Cacher", email: "E-mail", password: "Mot de passe",
      badName: "Écrivez votre nom.", badEmail: "Vérifiez votre e-mail. Il n’est pas correct.", badPassword: "Écrivez 8 lettres ou chiffres, ou plus.", exists: "Vous avez déjà un compte.", busy: "Trop d’essais. Attendez un peu.", wrong: "L’e-mail ou le mot de passe n’est pas correct.", missing: "Écrivez votre e-mail et votre mot de passe.",
      forgot: "Mot de passe oublié ?", send: "Envoyer", checkEmail: "Regardez vos e-mails. Touchez le lien. Il marche 30 minutes. Regardez aussi dans les spams.", cannotSend: "Nous ne pouvons pas envoyer d’e-mail pour le moment.", newPassword: "Choisissez un nouveau mot de passe", save: "Enregistrer", oldLink: "Ce lien est trop vieux. Demandez-en un nouveau." },
    pt: { talk: "Toque para falar", allow: "Toque em “Permitir”", blocked: "Toque no cadeado em cima. Depois permita o microfone.", again: "Tentar de novo", opening: "Um momento…", failed: "Não funcionou. Toque de novo.", back: "Voltar",
      join: "Criar uma conta", signIn: "Entrar", nameQuestion: "Qual é o seu nome?", emailQuestion: "Qual é o seu e-mail?", passwordQuestion: "Escolha uma senha", passwordHint: "8 letras ou números, ou mais", next: "Avançar", finish: "Criar minha conta", show: "Ver", hide: "Esconder", email: "E-mail", password: "Senha",
      badName: "Escreva seu nome.", badEmail: "Confira seu e-mail. Não está certo.", badPassword: "Escreva 8 letras ou números, ou mais.", exists: "Você já tem uma conta.", busy: "Muitas tentativas. Espere um pouco.", wrong: "O e-mail ou a senha não está certo.", missing: "Escreva seu e-mail e sua senha.",
      forgot: "Esqueceu a senha?", send: "Enviar", checkEmail: "Veja seu e-mail. Toque no link. Ele vale por 30 minutos. Olhe também no Spam.", cannotSend: "Não conseguimos enviar e-mail agora.", newPassword: "Escolha uma senha nova", save: "Salvar", oldLink: "Esse link está velho. Peça um novo." },
    ar: { talk: "اضغط للتحدث", allow: "اضغط «سماح»", blocked: "اضغط على القفل في الأعلى، ثم اسمح بالميكروفون.", again: "حاول مرة أخرى", opening: "لحظة…", failed: "لم ينجح ذلك. اضغط مرة أخرى.", back: "رجوع",
      join: "إنشاء حساب", signIn: "تسجيل الدخول", nameQuestion: "ما اسمك؟", emailQuestion: "ما بريدك الإلكتروني؟", passwordQuestion: "اختر كلمة مرور", passwordHint: "8 أحرف أو أرقام أو أكثر", next: "التالي", finish: "أنشئ حسابي", show: "إظهار", hide: "إخفاء", email: "البريد الإلكتروني", password: "كلمة المرور",
      badName: "اكتب اسمك.", badEmail: "تحقق من بريدك. إنه غير صحيح.", badPassword: "اكتب 8 أحرف أو أرقام أو أكثر.", exists: "لديك حساب بالفعل.", busy: "محاولات كثيرة. انتظر قليلاً.", wrong: "البريد الإلكتروني أو كلمة المرور غير صحيحة.", missing: "اكتب بريدك الإلكتروني وكلمة المرور.",
      forgot: "هل نسيت كلمة المرور؟", send: "أرسل", checkEmail: "تحقق من بريدك. اضغط على الرابط. يعمل لمدة 30 دقيقة. انظر أيضًا في البريد المزعج.", cannotSend: "لا يمكننا إرسال البريد الآن.", newPassword: "اختر كلمة مرور جديدة", save: "حفظ", oldLink: "هذا الرابط قديم. اطلب رابطًا جديدًا." },
    sw: { talk: "Gusa uongee", allow: "Gusa “Ruhusu”", blocked: "Gusa kufuli iliyo juu. Kisha ruhusu maikrofoni.", again: "Jaribu tena", opening: "Subiri kidogo…", failed: "Haikufanya kazi. Gusa tena.", back: "Rudi",
      join: "Fungua akaunti", signIn: "Ingia", nameQuestion: "Jina lako ni nani?", emailQuestion: "Barua pepe yako ni ipi?", passwordQuestion: "Chagua nenosiri", passwordHint: "Herufi au namba 8, au zaidi", next: "Endelea", finish: "Fungua akaunti yangu", show: "Onyesha", hide: "Ficha", email: "Barua pepe", password: "Nenosiri",
      badName: "Andika jina lako.", badEmail: "Angalia barua pepe yako. Si sahihi.", badPassword: "Andika herufi au namba 8, au zaidi.", exists: "Tayari una akaunti.", busy: "Umejaribu mara nyingi. Subiri kidogo.", wrong: "Barua pepe au nenosiri si sahihi.", missing: "Andika barua pepe na nenosiri lako.",
      forgot: "Umesahau nenosiri?", send: "Tuma", checkEmail: "Angalia barua pepe yako. Bonyeza kiungo. Kinafanya kazi kwa dakika 30. Angalia pia kwenye Spam.", cannotSend: "Hatuwezi kutuma barua pepe sasa.", newPassword: "Chagua nenosiri jipya", save: "Hifadhi", oldLink: "Kiungo hicho ni cha zamani. Omba kipya." },
    ha: { talk: "Danna ka yi magana", allow: "Danna “Ba da izini”", blocked: "Danna makullin da ke sama. Sannan ka ba makirufo izini.", again: "Sake gwadawa", opening: "Jira kaɗan…", failed: "Bai yi aiki ba. Sake dannawa.", back: "Koma baya",
      join: "Buɗe asusu", signIn: "Shiga", nameQuestion: "Menene sunanka?", emailQuestion: "Menene imel ɗinka?", passwordQuestion: "Zaɓi kalmar sirri", passwordHint: "Haruffa ko lambobi 8, ko fiye", next: "Gaba", finish: "Buɗe asusuna", show: "Nuna", hide: "Ɓoye", email: "Imel", password: "Kalmar sirri",
      badName: "Rubuta sunanka.", badEmail: "Duba imel ɗinka. Bai yi daidai ba.", badPassword: "Rubuta haruffa ko lambobi 8, ko fiye.", exists: "Kana da asusu tuni.", busy: "An gwada sau da yawa. Jira kaɗan.", wrong: "Imel ko kalmar sirri ba daidai ba ne.", missing: "Rubuta imel da kalmar sirrinka.",
      forgot: "Ka manta kalmar sirri?", send: "Aika", checkEmail: "Duba imel ɗinka. Danna mahaɗin. Yana aiki na minti 30. Duba cikin Spam ma.", cannotSend: "Ba za mu iya aika imel yanzu ba.", newPassword: "Zaɓi sabuwar kalmar sirri", save: "Ajiye", oldLink: "Wannan mahaɗin ya tsufa. Nemi sabo." },
    am: { talk: "ለመናገር ይንኩ", allow: "«ፍቀድ» የሚለውን ይንኩ", blocked: "ከላይ ያለውን ቁልፍ ምልክት ይንኩ። ከዚያ ማይክሮፎኑን ይፍቀዱ።", again: "እንደገና ይሞክሩ", opening: "አንድ አፍታ…", failed: "አልተሳካም። እንደገና ይንኩ።", back: "ተመለስ",
      join: "መለያ ይፍጠሩ", signIn: "ይግቡ", nameQuestion: "ስምዎ ማን ነው?", emailQuestion: "ኢሜይልዎ ምንድን ነው?", passwordQuestion: "የይለፍ ቃል ይምረጡ", passwordHint: "8 ወይም ከዚያ በላይ ፊደላት ወይም ቁጥሮች", next: "ቀጥል", finish: "መለያዬን ፍጠር", show: "አሳይ", hide: "ደብቅ", email: "ኢሜይል", password: "የይለፍ ቃል",
      badName: "ስምዎን ይጻፉ።", badEmail: "ኢሜይልዎን ያረጋግጡ። ትክክል አይደለም።", badPassword: "8 ወይም ከዚያ በላይ ፊደላት ወይም ቁጥሮች ይጻፉ።", exists: "ቀድሞውኑ መለያ አለዎት።", busy: "ብዙ ጊዜ ሞክረዋል። ትንሽ ይጠብቁ።", wrong: "ኢሜይሉ ወይም የይለፍ ቃሉ ትክክል አይደለም።", missing: "ኢሜይልዎንና የይለፍ ቃልዎን ይጻፉ።",
      forgot: "የይለፍ ቃል ረሱ?", send: "ላክ", checkEmail: "ኢሜይልዎን ይመልከቱ። አገናኙን ይጫኑ። ለ30 ደቂቃ ይሰራል። ስፓም ውስጥም ይመልከቱ።", cannotSend: "አሁን ኢሜይል መላክ አልቻልንም።", newPassword: "አዲስ የይለፍ ቃል ይምረጡ", save: "አስቀምጥ", oldLink: "ይህ አገናኝ ጊዜው አልፏል። አዲስ ይጠይቁ።" },
    yo: { talk: "Tẹ láti sọ̀rọ̀", allow: "Tẹ “Gbà láàyè”", blocked: "Tẹ àmì àgádágodo tó wà lókè. Lẹ́yìn náà gba gbohùngbohùn láàyè.", again: "Gbìyànjú lẹ́ẹ̀kan sí i", opening: "Dúró díẹ̀…", failed: "Kò ṣiṣẹ́. Tẹ̀ ẹ́ lẹ́ẹ̀kan sí i.", back: "Padà",
      join: "Ṣí àkọọ́lẹ̀", signIn: "Wọlé", nameQuestion: "Kí ni orúkọ rẹ?", emailQuestion: "Kí ni ímeèlì rẹ?", passwordQuestion: "Yan ọ̀rọ̀ aṣínà", passwordHint: "Lẹ́tà tàbí nọ́mbà 8, tàbí jù bẹ́ẹ̀ lọ", next: "Tẹ̀síwájú", finish: "Ṣí àkọọ́lẹ̀ mi", show: "Fi hàn", hide: "Fi pamọ́", email: "Ímeèlì", password: "Ọ̀rọ̀ aṣínà",
      badName: "Kọ orúkọ rẹ.", badEmail: "Wo ímeèlì rẹ. Kò tọ́.", badPassword: "Kọ lẹ́tà tàbí nọ́mbà 8, tàbí jù bẹ́ẹ̀ lọ.", exists: "O ti ní àkọọ́lẹ̀ tẹ́lẹ̀.", busy: "O ti gbìyànjú jù. Dúró díẹ̀.", wrong: "Ímeèlì tàbí ọ̀rọ̀ aṣínà kò tọ́.", missing: "Kọ ímeèlì àti ọ̀rọ̀ aṣínà rẹ.",
      forgot: "O gbàgbé ọ̀rọ̀ aṣínà?", send: "Fi ránṣẹ́", checkEmail: "Wo ímeèlì rẹ. Tẹ ìjápọ̀ inú rẹ̀. Ó ṣiṣẹ́ fún ìṣẹ́jú 30. Wo inú Spam pẹ̀lú.", cannotSend: "A kò lè fi ímeèlì ránṣẹ́ báyìí.", newPassword: "Yan ọ̀rọ̀ aṣínà tuntun", save: "Fi pamọ́ sílẹ̀", oldLink: "Ìjápọ̀ yẹn ti pẹ́ jù. Béèrè fún tuntun." },
    ig: { talk: "Pịa ka i kwuo okwu", allow: "Pịa “Kwe”", blocked: "Pịa mkpọchi dị n’elu. Wee kwe ka igwe okwu rụọ ọrụ.", again: "Nwaa ọzọ", opening: "Chere ntakịrị…", failed: "Ọ rụghị ọrụ. Pịa ọzọ.", back: "Laghachi",
      join: "Mepee akaụntụ", signIn: "Banye", nameQuestion: "Gịnị bụ aha gị?", emailQuestion: "Gịnị bụ email gị?", passwordQuestion: "Họrọ okwuntughe", passwordHint: "Mkpụrụedemede ma ọ bụ nọmba 8, ma ọ bụ karịa", next: "Gaa n’ihu", finish: "Mepee akaụntụ m", show: "Gosi", hide: "Zoo", email: "Email", password: "Okwuntughe",
      badName: "Dee aha gị.", badEmail: "Lelee email gị. Ọ dịghị mma.", badPassword: "Dee mkpụrụedemede ma ọ bụ nọmba 8, ma ọ bụ karịa.", exists: "Ị nweelarị akaụntụ.", busy: "Ị nwaala ọtụtụ ugboro. Chere ntakịrị.", wrong: "Email ma ọ bụ okwuntughe ezighi ezi.", missing: "Dee email gị na okwuntughe gị.",
      forgot: "Ị chefuru okwuntughe?", send: "Zipu ya", checkEmail: "Lelee email gị. Pịa njikọ dị na ya. Ọ na-arụ ọrụ nkeji 30. Lekwaa na Spam.", cannotSend: "Anyị enweghị ike izipu email ugbu a.", newPassword: "Họrọ okwuntughe ọhụrụ", save: "Chekwaa", oldLink: "Njikọ ahụ ochiela. Rịọ nke ọhụrụ." }
  });
  const words = language => WORDS[language] || WORDS.en;

  // Pictures of what to press: the browser's own question with "allow" ringed, and the lock at the top once it has been refused.
  const MIC = '<path d="M0-13a6 6 0 0 1 6 6v7a6 6 0 0 1-12 0v-7a6 6 0 0 1 6-6zM-10-1a10 10 0 0 0 20 0M0 9v7M-6 16h12" fill="none" stroke="#173240" stroke-width="2.6" stroke-linecap="round"/>';
  const PICTURES = Object.freeze({
    allow: `<svg viewBox="0 0 220 120" width="220" height="120"><rect x="4" y="4" width="212" height="112" rx="14" fill="#fff"/><g transform="translate(110 38)">${MIC}</g><rect x="22" y="74" width="78" height="30" rx="8" fill="#d8dee3"/><rect x="120" y="74" width="78" height="30" rx="8" fill="#1f8a5b"/><path d="M147 89l8 8 17-18" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><rect x="113" y="67" width="92" height="44" rx="13" fill="none" stroke="#f5a623" stroke-width="5"/></svg>`,
    blocked: `<svg viewBox="0 0 220 120" width="220" height="120"><rect x="4" y="4" width="212" height="112" rx="14" fill="#fff"/><rect x="16" y="18" width="188" height="30" rx="15" fill="#e8ecef"/><g transform="translate(36 33)"><rect x="-7" y="-2" width="14" height="11" rx="2" fill="#173240"/><path d="M-4-2v-3a4 4 0 0 1 8 0v3" fill="none" stroke="#173240" stroke-width="2.4"/></g><circle cx="36" cy="33" r="18" fill="none" stroke="#f5a623" stroke-width="5"/><g transform="translate(80 84)">${MIC}</g><rect x="112" y="70" width="62" height="30" rx="15" fill="#1f8a5b"/><circle cx="159" cy="85" r="11" fill="#fff"/></svg>`
  });

  // "Make an account": one thing per screen
  const STEPS = Object.freeze([
    { name: "name", question: "nameQuestion", wrong: "badName", icon: "👤", ok: value => Boolean(value.trim()) },
    { name: "email", question: "emailQuestion", wrong: "badEmail", icon: "✉️", ok: value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) },
    { name: "password", question: "passwordQuestion", wrong: "badPassword", icon: "🔒", ok: value => value.length >= 8 && Boolean(value.trim()) }
  ]);

  // the link in the "forgot password" email: #lang=..&reset=..&email=..  (kept after the # so the code is never sent to any server by opening it)
  function resetLink(hash) {
    const asked = new URLSearchParams(String(hash || "").replace(/^#/, ""));
    const token = asked.get("reset"), email = asked.get("email");
    return token && email ? { token, email, language: asked.get("lang") || "" } : null;
  }
  // read once, as the page loads, and taken out of the address bar at once
  const page = typeof window !== "undefined" ? window : null;
  const resetArrival = resetLink(page?.location?.hash);
  if (resetArrival) page.history?.replaceState(null, "", page.location.pathname + page.location.search);
  else page?.addEventListener?.("hashchange", () => { if (resetLink(page.location.hash)) page.location.reload(); }); // (the link opened in a tab that was already on Kyro)

  // why signing in was refused, in the person's language. (An answer with its own reason, like an account that was switched off, is shown as it came.)
  function signInMessage(language, error) {
    const say = words(language);
    if (error?.status === 401) return say.wrong;
    if (error?.status === 429) return say.busy;
    if (error?.status === 403 && error.message) return error.message;
    return say.failed;
  }

  // hooks: language(), setLanguage(code), takeMicrophone(), microphoneRefused(), enter() -> true when in, talk(microphone), signUp(details) -> throws { status, code },
  // forgot({ email, language }) -> { status }, reset({ email, token, newPassword }), signIn({ email, password }), resetArrival (from the email link)
  function install(doc, hooks) {
    const view = doc?.querySelector("#loginView");
    const talk = doc?.querySelector("#doorTalkBtn");
    if (!view || !talk) return false;
    if (doc.documentElement.classList.contains("in-koachlearn")) { view.removeAttribute("data-door"); return false; }
    const at = id => doc.querySelector(id);
    let busy = false;
    let help = "";
    let message = "";
    let step = 0;
    let joining = false;
    let joinMessage = "";
    const shown = { join: true, signIn: false, reset: true }; // (a new password is shown as it is typed: there is no second box to catch a slip)

    const box = name => at(`#join-${name}`);
    // "forgot password": ask for the email -> it was sent -> (from the link) a new password -> or the link was too old
    const arrival = hooks.resetArrival || null;
    let stage = "ask";
    let sending = false;
    let forgotMessage = "";
    function drawPassword(input, button, visible, say) {
      input.type = visible ? "text" : "password";
      button.textContent = visible ? say.hide : say.show;
      button.hidden = false;
    }
    function draw() {
      const say = words(hooks.language());
      at("#doorTalkWord").textContent = say.talk;
      at("#doorJoinBtn").textContent = say.join;
      at("#doorAccountBtn").textContent = say.signIn;
      at("#doorBackBtn").textContent = say.back;
      at("#doorMessage").textContent = message ? say[message] : "";
      at("#doorHelp").hidden = !help;
      at("#doorHelpPicture").innerHTML = help ? PICTURES[help] : "";
      at("#doorHelpWords").textContent = help ? say[help] : "";
      talk.disabled = busy;
      for (const button of at("#doorLanguages").children) button.setAttribute("aria-pressed", String(button.dataset.language === hooks.language()));

      // the sign-in screen (the form the page already had)
      at("#signInTitle").textContent = say.signIn;
      at("#signInEmailWord").textContent = say.email;
      at("#signInPasswordWord").textContent = say.password;
      at("#signInBtn").textContent = say.signIn;
      drawPassword(at("#password"), at("#signInShowBtn"), shown.signIn, say);

      // the make-an-account screen
      const now = STEPS[step];
      at("#joinBackBtn").textContent = say.back;
      at("#joinPicture").textContent = now.icon;
      for (const { name, question } of STEPS) {
        at(`#join-${name}-row`).hidden = name !== now.name;
        at(`#join-${name}-question`).textContent = say[question];
      }
      at("#joinHint").hidden = now.name !== "password";
      at("#joinHint").textContent = say.passwordHint;
      drawPassword(box("password"), at("#joinShowBtn"), shown.join, say);
      at("#joinShowBtn").hidden = now.name !== "password";
      at("#joinNextBtn").textContent = step === STEPS.length - 1 ? say.finish : say.next;
      at("#joinNextBtn").disabled = joining;
      at("#joinMessage").textContent = joinMessage ? say[joinMessage] : "";
      at("#joinSignInBtn").hidden = joinMessage !== "exists";
      at("#joinSignInBtn").textContent = say.signIn;

      // the forgot-password screens
      at("#signInForgotBtn").textContent = say.forgot;
      at("#signInForgotBtn").hidden = false;
      at("#forgotBackBtn").textContent = say.back;
      at("#forgotPicture").textContent = stage === "new" ? "🔒" : stage === "sent" ? "📨" : "✉️";
      at("#forgot-email-row").hidden = stage !== "ask";
      at("#forgot-email-question").textContent = say.emailQuestion;
      at("#forgot-password-row").hidden = stage !== "new";
      at("#forgot-password-question").textContent = say.newPassword;
      at("#forgotWords").hidden = stage === "ask" || stage === "new";
      at("#forgotWords").textContent = stage === "sent" ? say.checkEmail : stage === "old" ? say.oldLink : "";
      at("#forgotHint").hidden = stage !== "new";
      at("#forgotHint").textContent = say.passwordHint;
      drawPassword(at("#forgot-password"), at("#forgotShowBtn"), shown.reset, say);
      at("#forgotShowBtn").hidden = stage !== "new";
      at("#forgotMessage").textContent = forgotMessage ? say[forgotMessage] : "";
      at("#forgotNextBtn").textContent = stage === "ask" ? say.send : stage === "new" ? say.save : stage === "old" ? say.forgot : say.signIn;
      at("#forgotNextBtn").disabled = sending;
    }
    const show = (next = {}) => { if ("help" in next) help = next.help; if ("message" in next) message = next.message; draw(); };
    const open = screen => { view.setAttribute("data-door", screen); at("#loginMessage").textContent = ""; };
    const goTo = index => { step = index; joinMessage = ""; draw(); box(STEPS[step].name).focus?.(); };

    for (const [code, name] of LANGUAGES) {
      const button = doc.createElement("button");
      button.type = "button";
      button.dataset.language = code;
      button.lang = code;
      button.textContent = name;
      button.addEventListener("click", () => { hooks.setLanguage(code); draw(); });
      at("#doorLanguages").appendChild(button);
    }
    const forgot = next => { stage = next; forgotMessage = ""; open("forgot"); draw(); (next === "ask" ? at("#forgot-email") : next === "new" ? at("#forgot-password") : null)?.focus?.(); };
    const signInScreen = email => { if (email) at("#email").value = email; at("#password").value = ""; open("account"); draw(); };
    at("#signInForgotBtn").addEventListener("click", () => { at("#forgot-email").value = at("#email").value.trim(); forgot("ask"); });
    at("#forgotBackBtn").addEventListener("click", () => { if (sending) return; at("#forgot-password").value = ""; signInScreen(); });
    at("#forgotShowBtn").addEventListener("click", () => { shown.reset = !shown.reset; draw(); });
    at("#forgotForm").addEventListener("submit", async event => {
      event?.preventDefault?.();
      if (sending) return;
      if (stage === "sent") { signInScreen(at("#forgot-email").value.trim()); return; }
      if (stage === "old") { at("#forgot-email").value = arrival.email; forgot("ask"); return; }
      const email = stage === "new" ? arrival.email : at("#forgot-email").value.trim();
      const password = at("#forgot-password").value;
      if (stage === "ask" && !STEPS[1].ok(email)) { forgotMessage = "badEmail"; draw(); return; }
      if (stage === "new" && !STEPS[2].ok(password)) { forgotMessage = "badPassword"; draw(); return; }
      sending = true;
      forgotMessage = "opening";
      draw();
      try {
        if (stage === "ask") {
          const answer = await hooks.forgot({ email, language: hooks.language() });
          // (only "sent" may be called sent: a service that cannot send says so, instead of leaving someone waiting for a letter)
          if (answer?.status === "sent") { stage = "sent"; forgotMessage = ""; } else forgotMessage = "cannotSend";
        } else {
          await hooks.reset({ email, token: arrival.token, newPassword: password });
          at("#forgot-password").value = "";
          forgotMessage = "";
          // saved: straight in. (If that last step fails, the sign-in screen is right there with the email filled.)
          try { await hooks.signIn({ email, password }); } catch (error) { signInScreen(email); at("#loginMessage").textContent = signInMessage(hooks.language(), error); }
        }
      } catch (error) {
        if (stage === "new" && error?.status === 400 && error.code !== "password") { stage = "old"; forgotMessage = ""; }
        else forgotMessage = error?.status === 429 ? "busy" : "failed";
      }
      sending = false;
      draw();
    });
    at("#doorAccountBtn").addEventListener("click", () => { open("account"); draw(); });
    at("#doorBackBtn").addEventListener("click", () => open("open"));
    at("#doorJoinBtn").addEventListener("click", () => { open("join"); goTo(0); });
    at("#joinBackBtn").addEventListener("click", () => { if (joining) return; if (step === 0) open("open"); else goTo(step - 1); });
    at("#joinShowBtn").addEventListener("click", () => { shown.join = !shown.join; draw(); });
    at("#signInShowBtn").addEventListener("click", () => { shown.signIn = !shown.signIn; draw(); });
    at("#joinSignInBtn").addEventListener("click", () => { at("#email").value = box("email").value.trim(); box("password").value = ""; open("account"); draw(); at("#password").focus?.(); });
    // (the big button and the keyboard's own "go" key both arrive here)
    at("#joinForm").addEventListener("submit", async event => {
      event?.preventDefault?.();
      if (joining) return;
      const now = STEPS[step];
      if (!now.ok(box(now.name).value)) { joinMessage = now.wrong; draw(); return; }
      if (step < STEPS.length - 1) { goTo(step + 1); return; }
      joining = true;
      joinMessage = "opening";
      draw();
      try {
        await hooks.signUp({ name: box("name").value.trim(), email: box("email").value.trim(), password: box("password").value, language: hooks.language() });
        box("password").value = "";
        joinMessage = "";
      } catch (error) {
        const refused = STEPS.findIndex(item => item.name === error?.code);
        if (refused >= 0) { step = refused; joinMessage = STEPS[refused].wrong; }
        else joinMessage = error?.code === "exists" ? "exists" : error?.status === 429 ? "busy" : "failed";
      }
      joining = false;
      draw();
    });
    // (the page starts these greyed out until this runs; draw() below does the same for the talk button)
    at("#doorJoinBtn").disabled = false;
    at("#doorAccountBtn").disabled = false;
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
    // someone who pressed the link in the email lands straight on "choose a new password", in the language they asked in
    if (arrival) {
      if (WORDS[arrival.language]) hooks.setLanguage(arrival.language);
      forgot("new");
    }
    return true;
  }

  return { install, words, signInMessage, resetLink, resetArrival, WORDS, LANGUAGES, PICTURES, STEPS };
});
