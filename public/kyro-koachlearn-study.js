// Which words ask Kyro to TEACH a Koach Learn course alongside it ("help me study the farm records course", "teach me lesson 2", "continue my course", "nifundishe kozi ya kilimo")?
// Kyro then tutors the learner from that course's own lessons and quick checks (nexus/knowledge/koachlearn-study.js; the study packs are built from the courses, koachlearn-catalog/build/make-study-packs.js).
// Shared by the server (the planner) and the page (public/app.js takes such a spoken turn itself and sends it the typed way, so it is answered with the course, never from memory).
// It reads the same 10 languages as the course finder (public/kyro-koachlearn-courses.js). The words are machine-drafted, like the courses.
//
//   studyRequest(text) -> null | { kind, ordinal, lesson, terms, slug, wordsLang }
//     kind     "start" (a course named or picked), "resume" (carry on where I stopped), "next" (the next lesson), "lesson" (a lesson by number)
//     ordinal  1-9 when a course from the list just shown is picked ("number 2", "the second one"), else null
//     lesson   the lesson number asked for, else null
//     terms    what the course is about or called (folded words), [] when none
//     slug     a course's own name in the catalogue ("agri-agribusiness-farm-management": the "Study with Kyro" link sends it), else null
//
// Deliberately narrow: a word asking to study or be taught is needed with a course word, a lesson number, or a pick from the list; or one of the plain "continue my course" / "next lesson"
// sentences. "Find me a course on farming" stays the course finder's; "teach me fractions" stays the general tutor's.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./kyro-koachlearn-courses.js"));
  else root.KyroKoachLearnStudy = factory(root.KyroKoachLearnCourses);
})(typeof self !== "undefined" ? self : this, function (courses) {
  "use strict";
  const fold = courses && courses.fold ? courses.fold : s => String(s || "").toLowerCase();

  // Asking to study or be taught (folded: no accents or tone marks).
  const STUDY = [
    /\b(?:help (?:me|us) (?:to )?(?:study|learn|with|through|go through|understand|do|finish)|teach (?:me|us)|tutor (?:me|us)|coach (?:me|us)|study|studying|let'?s (?:study|learn|do|start)|take (?:me|us) through|walk (?:me|us) through|start (?:the |my |this )?(?:course|lesson))\b/,
    /\b(?:ayudame a (?:estudiar|aprender)|ensename|estudiar|estudiemos|quiero estudiar|explicame)\b/,
    /\b(?:aide[- ]moi a (?:etudier|apprendre)|apprends[- ]moi|enseigne[- ]moi|etudier|etudions|je veux etudier|explique[- ]moi)\b/,
    /\b(?:me ajude a (?:estudar|aprender)|ajude[- ]me a (?:estudar|aprender)|me ensine|ensine[- ]me|estudar|vamos estudar|quero estudar|me explique)\b/,
    /\b(?:nisaidie (?:ku)?(?:soma|somea|jifunza)|nifundishe|nataka kusoma|tusome|tujifunze|nisomeshe)\b/,
    /\b(?:taimaka (?:min|mini|mani|mana) (?:in |na |mu )?(?:karanta|koyi|koya|nazarci)|koya (?:min|mini|mana)|ina son (?:in |na )?(?:karanta|koyi|nazarci)|mu karanta|mu koyi)\b/,
    /\b(?:ran mi lowo (?:lati )?(?:ko|kawe)|ko mi|mo fe ko|mo fe kawe|je ka ko|je ka kawe)\b/,
    /\b(?:nyere m aka (?:imu|igu)|kuziere m|achoro m imu|ka anyi mua|ka anyi muo)\b/,
    /(?:ساعدني (?:في |على )?(?:دراسه|ادرس|اتعلم|تعلم)|علمني|اريد ان ادرس|لندرس|درسني|اشرح لي)/,
    /(?:እንዳጠና|አስተምረኝ|ማጥናት እፈልጋለሁ|እንማር|ላጥና|አብረን እንማር)/
  ];
  // A course or lesson word.
  const COURSE = /\b(?:course|courses|koach ?learn|koachlearn|curso|cours|formation|kozi|kwas|kwasa\w*|koosi|eko|omumu ihe|ihe omumu|nkuzi|lesson|leccion|lecon|licao|aula|somo|darasi)\b|ኮርስ|ትምህርት|دوره|درس|كورس/;
  // "continue my course", "where did I stop", in each language.
  const RESUME = [
    /\b(?:continue|resume|carry on|keep going|pick up|go on)(?: with)? (?:my|the|our) (?:course|lesson|lessons|studies|studying|koach ?learn course)\b|\bwhere (?:did i|was i|did we) (?:stop|leave off|get to)\b|\bback to my course\b/,
    /\b(?:continuar|seguir) (?:con )?(?:mi|el) (?:curso|leccion)\b/, /\b(?:continuer|reprendre) (?:mon|le) cours\b/, /\b(?:continuar|retomar) (?:o )?(?:meu )?(?:curso|aula)\b/,
    /\b(?:endelea|tuendelee|nirudishe) (?:na )?(?:kozi|somo)\b/, /\bci gaba da (?:kwas|darasi)\w*\b/, /\b(?:tesiwaju|je ka tesiwaju) (?:pelu )?(?:eko|koosi)\b/, /\b(?:gaa n'?ihu|ka anyi gaa n'?ihu) (?:na )?(?:omumu ihe|ihe omumu|nkuzi|koos)\b/,
    /(?:ትምህርቱን|ኮርሱን|ኮርሴን) (?:ቀጥል|እንቀጥል)|(?:استمر|نكمل|اكمل|تابع) (?:في )?(?:الدوره|الدرس|دورتي)/
  ];
  const NEXT = /\b(?:next lesson|siguiente leccion|proxima leccion|lecon suivante|prochaine lecon|proxima (?:licao|aula)|somo (?:linalofuata|lijalo)|darasi na gaba|eko (?:to kan|tokan|ti o kan)|ihe omumu (?:ozo|na-esote))\b|ቀጣዩ ትምህርት|الدرس التالي/;
  const LESSON_NO = /(?:\b(?:lesson|leccion|lecon|licao|aula|somo|darasi|ihe omumu|eko)|ትምህርት|الدرس|درس)\s*(?:no\.?\s*|number\s*|numero\s*|namba\s*|#)?(\d{1,2})\b/;
  const ORDINAL_NO = /(?:\b(?:number|numero|namba|lamba|nomba|course)|ቁጥር|رقم|#)\s*(\d)\b/;
  const ORDINAL_WORDS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, primero: 1, segundo: 2, tercero: 3, premier: 1, deuxieme: 2, troisieme: 3, primeiro: 1, terceiro: 3, kwanza: 1, pili: 2, tatu: 3 };
  const ORDINAL_WORD = /\b(first|second|third|fourth|fifth|primero|segundo|tercero|premier|deuxieme|troisieme|primeiro|terceiro)\b(?: (?:one|course|curso|cours))?|\b(?:ya|la) (kwanza|pili|tatu)\b/;
  // ("Study course agri-agribusiness-farm-management ig": what the "Study with Kyro" link sends, with the language of the course page it came from)
  // (a two-word course, such as internet-basics, counts when the language follows it, as the link always sends; three words or more count either way)
  const SLUG = /\bcourse ([a-z0-9]+(?:(?:-[a-z0-9]+){2,}|-[a-z0-9]+(?= (?:en|es|fr|ar|sw|ha|am|yo|ig|pt)\b)))(?: (en|es|fr|ar|sw|ha|am|yo|ig|pt))?\b/;
  // Words that are part of the asking, not of what the course is about.
  const OWN_WORDS = new Set(("help me us to study studying learn with through go understand do finish teach tutor coach let lets let's start take walk the my this our a an please kyro hey "
    + "course courses lesson lessons koach learn koachlearn number one first second third fourth fifth again now today "
    + "ayudame estudiar ensename estudiemos quiero explicame curso leccion numero el la mi "
    + "aide moi apprends enseigne etudier etudions je veux explique cours lecon numero le mon "
    + "ajude ensine estudar vamos quero explique curso licao aula numero o meu "
    + "nisaidie kusoma kujifunza nifundishe nataka tusome tujifunze nisomeshe kozi somo namba ya la "
    + "taimaka min mini mani mana in na mu karanta koyi koya ina son nazarci kwas kwasa darasi lamba "
    + "ran mi lowo lati ko kawe fe je ka eko koosi nomba "
    + "nyere m aka imu igu kuziere achoro anyi mua muo omumu ihe nkuzi "
    + "of on about for in called named from at it some more and y et de del sobre sur du des aide-moi apprends-moi enseigne-moi explique-moi ensine-me ajude-me da do em kuhusu game gbasara nipa").split(/\s+/));
  // (the asking words of Amharic and Arabic carry prefixes and endings, so they are matched inside a word)
  const OWN_INSIDE = /^(?:ኮርስ|ትምህርት|ስለ|በ|አስተምረኝ|እንዳጠና|ማጥናት|እፈልጋለሁ|እንማር|ላጥና|አብረን)|^(?:و|ب|ل|ف)?(?:ال)?(?:دوره|دورات|درس|كورس)$|^(?:علمني|ساعدني|ادرس|اتعلم|تعلم|دراسه|اريد|ان|لندرس|درسني|اشرح|لي|في|على|عن)$/;

  // Speech-to-text writes a spoken number as a word ("help me study number one", "lesson two"), so a number word right after "number" or "lesson" becomes its digit (folded words, 1-10).
  const NUMBER_WORDS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
    un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10,
    um: 1, dois: 2, duas: 2, sete: 7, oito: 8, nove: 9, dez: 10,
    moja: 1, mbili: 2, tatu: 3, nne: 4, tano: 5, sita: 6, saba: 7, nane: 8, tisa: 9, kumi: 10,
    daya: 1, biyu: 2, uku: 3, hudu: 4, biyar: 5, shida: 6, bakwai: 7, takwas: 8, tara: 9, goma: 10,
    okan: 1, eji: 2, meji: 2, eta: 3, meta: 3, erin: 4, merin: 4, arun: 5, marun: 5,
    otu: 1, abuo: 2, ato: 3, ano: 4, ise: 5, isii: 6, asaa: 7, asato: 8, itoolu: 9, iri: 10,
    "واحد": 1, "اثنين": 2, "اثنان": 2, "ثلاثه": 3, "اربعه": 4, "خمسه": 5,
    "አንድ": 1, "ሁለት": 2, "ሶስት": 3, "ሦስት": 3, "አራት": 4, "አምስት": 5
  };
  const NUMBER_KEY = "(?:number|numero|namba|lamba|nomba|course|lesson|leccion|lecon|licao|aula|somo|darasi|ihe omumu)";
  const NUMBER_WORD = new RegExp(`((?<![\\p{L}\\p{M}])${NUMBER_KEY}\\s+|(?:ቁጥር|ትምህርት|رقم|الدرس|درس)\\s*)(${Object.keys(NUMBER_WORDS).join("|")})(?=ን?(?![\\p{L}\\p{M}]))`, "gu");
  function numbersAsDigits(folded) {
    return folded.replace(NUMBER_WORD, (whole, key, word) => `${key}${NUMBER_WORDS[word]}`);
  }

  function studyRequest(text) {
    const said = String(text || "").trim();
    if (!said || said.length > 240) return null;
    const folded = numbersAsDigits(fold(said).replace(/\bcoach ?learn\b/g, "koach learn"));
    const wordsLang = courses && courses.wordsLanguage ? courses.wordsLanguage(said) : null;
    const lessonHit = LESSON_NO.exec(folded);
    const lesson = lessonHit ? Number(lessonHit[1]) : null;
    if (RESUME.some(pattern => pattern.test(folded))) return Object.freeze({ kind: "resume", ordinal: null, lesson, terms: Object.freeze([]), slug: null, wordsLang });
    if (NEXT.test(folded)) return Object.freeze({ kind: "next", ordinal: null, lesson: null, terms: Object.freeze([]), slug: null, wordsLang });
    // "lesson 4", "go to lesson 4", "take me to lesson 4" on its own (the course is the one being studied)
    if (lessonHit && folded.replace(LESSON_NO, " ").replace(/\b(?:go|take me|move|skip|jump|back|now|to|please|let'?s|ok(?:ay)?|kyro|na|ir a|aller a|vamos para|nenda|je ka lo|gaa)\b/g, " ").replace(/[\s,.!?]+/g, "").length <= 2) {
      return Object.freeze({ kind: "lesson", ordinal: null, lesson, terms: Object.freeze([]), slug: null, wordsLang });
    }
    if (!STUDY.some(pattern => pattern.test(folded))) return null;
    const slugHit = SLUG.exec(folded);
    const ordinalHit = lessonHit ? null : (ORDINAL_NO.exec(folded) || null);
    const wordHit = ORDINAL_WORD.exec(folded);
    const ordinal = ordinalHit ? Number(ordinalHit[1]) : wordHit ? (ORDINAL_WORDS[wordHit[1]] || ORDINAL_WORDS[wordHit[2]] || null) : null;
    // ("of course, teach me more" is not a course: that stays the general tutor's)
    if (!COURSE.test(folded.replace(/\bof course\b/g, " ")) && !ordinal && !slugHit) return null;
    const terms = slugHit ? [] : folded.split(/[\s,.;:!?¿¡،؟"“”«»()\[\]/\\|*#]+/).map(t => t.replace(/^'+|'+$/g, "").replace(/^(?:l|d|qu|j|s|m|t|c|n)'(?=\p{L})/u, "")).filter(t => t.length >= 2 && !OWN_WORDS.has(t) && !/^\d+(?:st|nd|rd|th)?$/.test(t)
      && !OWN_INSIDE.test(t)).slice(0, 6);
    return Object.freeze({ kind: lesson ? "lesson" : "start", ordinal, lesson, terms: Object.freeze(terms), slug: slugHit ? slugHit[1] : null, slugLang: slugHit && slugHit[2] ? slugHit[2] : null, wordsLang });
  }

  // The learner's Koach Learn record (nexus/knowledge/koachlearn-sync.js): "link my Koach Learn", "my certificate number is q4w7e2rt", "what have I finished on Koach Learn?",
  // "show my Koach Learn certificates". -> null | { kind: "link", number } | { kind: "show" }
  // A certificate number is 5-16 letters and digits with at least one digit and one letter; said aloud it comes back spelled out ("q 4 w 7 e 2 r t"), so single letters
  // and digits after the certificate word are joined.
  const CERT_WORD = /\b(?:certificates?|cert|certificados?|certificats?|vyeti|cheti|takardar shaida\w*|takardun shaida\w*|iwe eri|asambodo)\b|شهاد\S*|ሰርተፊኬት\S*/;
  const KOACH = /\bkoach ?learn\b|\bkoachlearn\b/;
  // a digit said as a word inside a spelled-out number (0-9; folded)
  const SPOKEN_DIGITS = Object.freeze({ zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
    cero: "0", uno: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6", siete: "7", ocho: "8", nueve: "9",
    deux: "2", trois: "3", quatre: "4", cinq: "5", sept: "7", huit: "8", neuf: "9", dois: "2", quatro: "4", sete: "7", oito: "8", nove: "9",
    sifuri: "0", moja: "1", mbili: "2", tatu: "3", nne: "4", tano: "5", sita: "6", saba: "7", nane: "8", tisa: "9" });
  const RECORD_WORD = /\b(?:link|connect|sync|finish|finished|complete|completed|done|passed|earned|progress|record|records|vincula\w*|conecta\w*|terminado|terminados|termine|completado|progreso|registro|lie[rz]?|connecte[rz]?|termines?|progres|dossier|liga[rr]?|concluido|conclui|progresso|registo|unganisha|nimemaliza|nimemaliza nini|maendeleo|rekodi|hada|haɗa|gama|na gama|ci gaba|bayanai|so po|pari|ti pari|ilosiwaju|akosile|jikota|mechara|mụchaala|muchaala|ndeko)\b|ربط|انهيت|اكملت|تقدم|سجل|አገናኝ|ጨረስኩ|ጨርሻለሁ|እድገት|መዝገብ/;
  function recordRequest(text) {
    const said = String(text || "").trim();
    if (!said || said.length > 240) return null;
    // (speech-to-text writes "Coach Learn", "CoachLearn" (live voice run, 27 Nov 2026), and may write "Koch Learn", "Kotch Learn", "coach learning")
    const folded = fold(said).replace(/\b[kc]oa?t?ch[ -]?learn(?:ing)?\b/g, "koach learn");
    const cert = CERT_WORD.exec(folded);
    if (cert) {
      const NUMBER = /^(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{5,16}$/;
      const pieces = folded.split(/[\s,.;:!?#"'()-]+/).filter(Boolean);
      let candidate = pieces.find(piece => NUMBER.test(piece)) || "";
      if (!candidate) {
        // spelled out: the longest run of single letters and digits ("q 4 w 7 e 2 r t"), a digit said as a word ("q four w seven", "q cuatro w siete"), and a number
        // written in pieces ("q4w7 e2rt")
        const digitWord = piece => (piece in SPOKEN_DIGITS ? SPOKEN_DIGITS[piece] : null);
        let run = []; let best = "";
        const close = () => { const joined = run.join(""); if (NUMBER.test(joined) && joined.length > best.length) best = joined; run = []; };
        for (const piece of folded.slice(cert.index + cert[0].length).split(/[\s,.;:!?#-]+/).filter(Boolean)) {
          const digit = digitWord(piece);
          if (digit !== null && run.length) run.push(digit);
          else if (/^[a-z0-9]$/.test(piece) || (/\d/.test(piece) && /^[a-z0-9]{2,8}$/.test(piece))) run.push(piece);
          else close();
        }
        close();
        candidate = best;
      }
      if (NUMBER.test(candidate)) return Object.freeze({ kind: "link", number: candidate });
    }
    if (KOACH.test(folded) && (cert || RECORD_WORD.test(folded))) return Object.freeze({ kind: "show" });
    if (cert && /\b(?:my|mis|mes|meus|minhas|vyeti vyangu|cheti changu|na|mi|mi|m)\b|شهاداتي|ሰርተፊኬቶቼ/.test(folded) && !/\b(?:how|what is|como|comment|vipi|yaya)\b/.test(folded)) return Object.freeze({ kind: "show" });
    return null;
  }

  // Paying for courses (nexus/billing): "how much are the courses?", "buy one course", "buy 10 courses", "buy every course for a year", "buy more voice minutes",
  // "how many courses do I have left?", "I paid" / "check my payment". -> null | { kind: "prices" | "buy" | "balance" | "check", plan }
  const BUY = /\b(?:buy|purchase|pay for|comprar|compra|compre|acheter|achete|achat|nunua|kununua|ninunue|saya|sayi|biya|ra|zuta|izuta|zụta)\b|اشتري|اشتر|شراء|ግዛ|መግዛት|ልግዛ|እገዛ/;
  const PRICE = /\b(?:how much|price|prices|cost|costs|cuanto|cuesta|precio|precios|combien|prix|tarif|quanto|preco|precos|bei gani|bei|nawa|kudin|farashi|elo ni|owo|ego ole|ego)\b|كم|سعر|اسعار|ዋጋ|ስንት/;
  const PLAN_COURSE = /\b(?:courses?|curso|cursos|cours|kozi|kwas|kwasa\w*|eko|nkuzi|omumu ihe|ihe omumu|lessons?|classes?|koach ?learn)\b|ኮርስ|ኮርሶ[ችቹ]|دوره|دورات|كورس/;
  const VOICE_MIN = /\b(?:voice minutes?|more minutes|minutes? of voice|minutos de voz|minutes de voix|minutos de voz|dakika za sauti|mintunan murya|iseju ohun|nkeji olu)\b|دقائق صوت|የድምፅ ደቂቃ/;
  const YEAR = /\b(?:every course|all (?:the )?courses|all courses|a year|for a year|todos los cursos|tous les cours|todos os cursos|kozi zote|duk kwasa|gbogbo eko|ihe omumu niile|ọmụmụ ihe niile)\b|كل الدورات|ሁሉንም ኮርሶች/;
  const COUNT_WORDS = { one: 1, a: 1, an: 1, uno: 1, un: 1, una: 1, um: 1, uma: 1, moja: 1, daya: 1, okan: 1, otu: 1, three: 3, tres: 3, trois: 3, tatu: 3, uku: 3, meta: 3, ato: 3, ten: 10, diez: 10, dix: 10, dez: 10, kumi: 10, goma: 10, mewa: 10, iri: 10, "واحد": 1, "ثلاث": 3, "ثلاثه": 3, "عشر": 10, "عشره": 10, "አንድ": 1, "ሶስት": 3, "ሦስት": 3, "አስር": 10, "አሥር": 10 };
  // ("my plan" is the course plan only when it is asked about: "save my plan" and "go to my plan" are Build My Business, and were answered "sign in to buy courses", live voice check of 29 November 2026)
  const BALANCE = /\b(?:courses? (?:do i have|have i got|i have) left|how many courses|my course plan|(?<!\b(?:save|to|open|write|make|create|build|edit|print|download|send|read|finish|delete) )my plan|minutes (?:do i have )?left|my voice minutes|cursos me quedan|cours me reste|cursos me restam|kozi ngapi|zimebaki)\b/;
  const CHECK = /\b(?:i (?:have )?paid|i just paid|check my payment|did my payment|payment (?:go|went) through|ya pague|j'ai paye|ja paguei|nimelipa|na biya|mo ti san|akwụọla m|akwuola m)\b|دفعت|ከፍያለሁ/;
  // A price question with no course word in it, said on its own ("what are the prices?", "how much does it cost?", "¿cuáles son los precios?", "bei ni ngapi?"): the whole sentence, so "what are the prices of tomatoes"
  // is never taken. Kyro answers it with the course prices for the person's country, to a guest too (20 Dec 2026).
  const BARE_PRICE = /^(?:(?:what|which) (?:are|is) (?:the |your |all the |kyro s |koach learn s )?(?:prices?|pricing|costs?)(?: (?:of|for) (?:koach learn|the courses|courses|kyro))?|(?:show|tell|give) me (?:the |your |all the )?(?:prices|pricing)|(?:the |your |all the )?(?:prices|pricing)|how much (?:does it|do they|is it|are they) cost|how much is it|how much are they|cuales son (?:los |sus )?precios|(?:los |sus )?precios|cuanto cuesta|quels sont (?:les |vos )?prix|(?:les |vos )?prix|combien ca coute|quais sao (?:os |seus )?precos|(?:os |seus )?precos|quanto custa|bei ni ngapi|bei gani|bei zako|bei|menene farashin|farashin|farashi|nawa ne|ki ni owo|iye owo|ego ole(?: ka o bu)?|onuahia|ما هي الاسعار|الاسعار|كم السعر|ዋጋው ስንት ነው|ዋጋ ስንት ነው|ዋጋ)$/;
  function purchaseRequest(text) {
    const said = String(text || "").trim();
    if (!said || said.length > 200) return null;
    const folded = fold(said).replace(/\b[kc]oa?t?ch[ -]?learn(?:ing)?\b/g, "koach learn");
    const bare = folded.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").replace(/^(?:(?:hey|ok|okay|kyro|nexus|please|por favor|tafadhali) )+/, "").replace(/ (?:please|por favor|tafadhali)$/, "").trim();
    if (BARE_PRICE.test(bare)) return Object.freeze({ kind: "prices", plan: null });
    const voice = VOICE_MIN.test(folded);
    const course = PLAN_COURSE.test(folded);
    // ("I paid" on its own, or with payment or course words: "I paid the rent" is not about courses)
    if (CHECK.test(folded) && (course || /\b(?:payment|pago|paiement|pagamento|malipo)\b/.test(folded) || folded.split(/\s+/).filter(Boolean).length <= 3)) return Object.freeze({ kind: "check", plan: null });
    if (BALANCE.test(folded)) return Object.freeze({ kind: "balance", plan: null });
    if (!voice && !course) return null;
    if (BUY.test(folded)) {
      if (voice) return Object.freeze({ kind: "buy", plan: "voice" });
      if (YEAR.test(folded)) return Object.freeze({ kind: "buy", plan: "year" });
      const digit = /\b(10|3|1)\b/.exec(folded);
      const word = folded.split(/[\s,.!?]+/).find(w => w in COUNT_WORDS);
      const n = digit ? Number(digit[1]) : word ? COUNT_WORDS[word] : 1;
      return Object.freeze({ kind: "buy", plan: n >= 10 ? "course10" : n >= 3 ? "course3" : "course1" });
    }
    if (PRICE.test(folded)) return Object.freeze({ kind: "prices", plan: null });
    return null;
  }

  // Help inside a course lesson: "this wording is confusing" (a report, and the lesson again more simply), "explain it more simply" / "I don't understand", "show it in English".
  // -> null | { kind: "confusing" | "plain" | "english" }
  const CONFUSING = /\b(?:(?:this |the )?wording is confusing|confusing|confused by|report (?:this|the) (?:wording|lesson|sentence)|hard to understand|redaccion es confusa|es confuso|confusa|formulation est confuse|c'est confus|texto esta confuso|esta confuso|yanachanganya|inachanganya|maneno haya|yana rikitarwa|rikitarwa|n dani laamu|n da mi laamu|ọrọ yii|oro yii|na-agbagwoju|agbagwoju)\b|مربك|ግራ የሚያጋባ/;
  // (The Arabic words in these patterns are written FOLDED, as fold() leaves them: ا for أ إ آ, ه for ة. Written with أ or ة they could never match: Kyro's own button words
  // "اشرحها بشكل أبسط" and "اعرضها بالإنجليزية", said aloud, were not understood until 2 December 2026.)
  const PLAIN = /\b(?:explain (?:it |that |this )?(?:again|more simply|simpler|in simple(?:r)? words)|more simply|simpler|i don'?t understand|i do not understand|say it more simply|explica(?:lo|melo)? (?:mas )?(?:facil|simple)|no entiendo|explique plus simplement|plus simplement|je ne comprends pas|explique de forma mais simples|mais simples|nao entendo|eleza kwa urahisi|sielewi|bayyana shi a saukake|ban gane ba|ban fahimta ba|salaye re ni ona to rorun|ko ye mi|kowaa ya n'uzo di mfe|aghotaghi m)\b|اشرحها بشكل ابسط|بشكل ابسط|بطريقه ابسط|لم افهم|لا افهم|በቀላሉ አስረዳኝ|አልገባኝም/;
  const ENGLISH = /\b(?:in english|english version|show (?:it )?in english|muestralo en ingles|en ingles|montre-le en anglais|en anglais|mostre em ingles|em ingles|onyesha kwa kiingereza|kwa kiingereza|nuna shi da turanci|da turanci|fi han ni ede geesi|ni ede geesi|gosi ya n'asusu bekee|asusu bekee)\b|بالانجليزيه|بالانجليزي|بالانكليزي|በእንግሊዝኛ/;
  function lessonHelpRequest(text) {
    const said = String(text || "").trim();
    if (!said || said.length > 200) return null;
    const folded = fold(said);
    if (CONFUSING.test(folded)) return Object.freeze({ kind: "confusing" });
    if (ENGLISH.test(folded)) return Object.freeze({ kind: "english" });
    if (PLAIN.test(folded)) return Object.freeze({ kind: "plain" });
    return null;
  }
  // Signing up for Koach Learn: "how do I sign up for Koach Learn?", "create a Koach Learn account", "join Koach Learn". -> boolean
  const SIGNUP = /\b(?:sign ?up|signup|register|registration|create (?:an? |my )?account|make (?:an? )?account|open (?:an? )?account|join|registrar(?:me|se)?|crear (?:una )?cuenta|inscribirme|s'inscrire|m'inscrire|inscription|creer un compte|cadastrar|inscrever|criar (?:uma )?conta|kujisajili|jisajili|fungua akaunti|yi rajista|rajista|bude asusu|forukosile|forukọsilẹ|debanye aha|mepee akaunti)\b|تسجيل|سجل|انشاء حساب|መመዝገብ|ልመዝገብ|አካውንት/;
  function signupRequest(text) {
    const said = String(text || "").trim();
    if (!said || said.length > 200) return false;
    const folded = fold(said).replace(/\b[kc]oa?t?ch[ -]?learn(?:ing)?\b/g, "koach learn");
    return /\bkoach ?learn\b/.test(folded) && (SIGNUP.test(folded) || /\b(?:create|make|open|start)\b.*\baccount\b/.test(folded));
  }
  // The owner's report: "show the learner reports", "pass rates by language", "show the Koach Learn report". -> boolean
  function insightsRequest(text) {
    const folded = fold(String(text || "")).replace(/\b[kc]oa?t?ch[ -]?learn(?:ing)?\b/g, "koach learn");
    return /\b(?:(?:show|read|give) (?:me )?(?:the )?(?:learner|learners'?|wording|koach learn) reports?|pass rates? (?:by|per|for each) language|(?:quiz|quick.check|learners?'?) pass rates?|koach learn report|how are (?:the )?learners doing)\b/.test(folded);
  }

  // The course's FINAL TEST with Kyro (nexus/knowledge/koachlearn-final-test.js): "start the final test", "take the final quiz", "I want to try the test again", "anza mtihani wa mwisho",
  // "fara jarabawar ƙarshe", "የመጨረሻውን ፈተና ጀምር". The words are written folded, as fold() leaves them (Arabic ي for ئ, ا for أ). -> boolean
  const FINAL_TEST = /\b(?:final (?:test|quiz|exam)|(?:re ?take|redo|try) (?:the |my )?(?:test|quiz|exam)(?: again)?|(?:test|quiz|exam) again|examen final|prueba final|test final|quiz final|teste final|prova final|exame final|mtihani wa mwisho|jaribio la mwisho|jarabawar karshe|jarrabawar karshe|idanwo ikeyin|ule ikpeazu|ule ikpe azu)\b|(?:الاختبار|الامتحان) النهايي|የመጨረሻ(?:ውን|ው)? ፈተና/;
  function finalTestRequest(text) {
    const said = String(text || "").trim();
    if (!said || said.length > 160) return false;
    return FINAL_TEST.test(fold(said));
  }

  // "How do I take a course?", "how does Koach Learn work?", "¿cómo hago un curso?", "nitasomaje kozi?", "ኮርስ እንዴት እማራለሁ?": the whole way through a course with Kyro
  // (nexus/knowledge/koachlearn-how-to.js). A course, class or lesson word is needed, or Koach Learn / Kyro named: "how do I take my medicine" is not this. -> boolean
  const HOW_TO = /\b(?:how (?:do|can|should|would) (?:i|we|you|someone|people) (?:take|start|do|use|study|follow|begin|learn with) (?:a |an |the |my |this |one )?(?:koach learn )?(?:course|class|lesson)s?\b|how (?:does|do) (?:koach learn|kyro|this|the courses?|a course) work\b|how (?:to|do i|can i|should i|do we|can we) use (?:koach learn|kyro)\b|como (?:hago|tomo|empiezo|estudio|sigo|hacer|tomar|estudiar) (?:un |el |los |mi )?curso|como funciona (?:koach learn|kyro|el curso)|comment (?:suivre|faire|prendre|commencer|etudier) (?:un |le |mon )?cours|comment (?:ca|marche|fonctionne) (?:koach learn|kyro)|como (?:faco|fazer|comeco|estudo|sigo) (?:um |o |meu )?curso|(?:nitasomaje|ninasomaje|nisomeje|nitafanyaje) kozi|jinsi ya (?:kusoma|kufanya|kuanza) kozi|yaya (?:zan|ake|zan iya) (?:karanta|yi|fara|koyi) (?:kwas|darasi)|bawo ni mo se (?:le )?(?:ko|kekoo|bere) (?:eko|ekoo)|kedu ka m ga.?esi (?:muo|mu|malite) (?:omumu ihe|nkuzi))|كيف (?:ادرس|اخذ|ابدا|اتعلم) (?:دوره|الدوره|درس)|ኮርስ እንዴት (?:እወስዳለሁ|እማራለሁ|እጀምራለሁ)/;
  function howToRequest(text) {
    const said = String(text || "").trim();
    if (!said || said.length > 160) return false;
    return HOW_TO.test(fold(said).replace(/\b[kc]oa?t?ch[ -]?learn(?:ing)?\b/g, "koach learn"));
  }

  return Object.freeze({ studyRequest, recordRequest, purchaseRequest, lessonHelpRequest, signupRequest, insightsRequest, finalTestRequest, howToRequest });
});
