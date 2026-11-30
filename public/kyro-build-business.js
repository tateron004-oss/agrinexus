// BUILD MY BUSINESS: which words start it, carry it on, or steer it (29 November 2026). Kyro takes a person from an idea to a launched business in one conversation (nexus/business/builder/).
// Shared by the server (the planner) and the page (public/app.js takes such a spoken turn itself and sends it the typed way, so the journey answers it, never the voice model from memory).
// The words are in Kyro's 10 languages, machine-drafted like the courses.
//
//   buildRequest(text)    -> null | { kind: "start" | "resume" | "checklist" | "restart", wordsLang }     words that ask for the journey
//   controlWord(text)     -> null | "next" | "back" | "repeat" | "skip" | "pause" | "yes" | "no" | "save" | "search" | "page" | "checklist" | "restart"     what a short sentence means INSIDE the journey
//   isOtherRequest(text)  -> true for a sentence that is plainly something else ("play music", "remind me to ...", "open the map"): the journey leaves it alone and stays open
//
// Deliberately narrow: "how do I start a business in Ohio?" stays the checked state guide's, "write my business plan" stays the interview's, "create a business workspace called X" stays the workspace's.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./kyro-koachlearn-courses.js"));
  else root.KyroBuildBusiness = factory(root.KyroKoachLearnCourses);
})(typeof self !== "undefined" ? self : this, function (courses) {
  "use strict";
  const plain = value => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const fold = courses && courses.fold ? courses.fold : plain;
  const END_MARKS = /[.!?,;:؟۔።]+$/;
  const flat = text => fold(String(text || "").replace(/[’‘]/g, "'")).replace(/\s+/g, " ").trim();
  // the name, a greeting and politeness around a request are not part of it
  const tidy = text => flat(text)
    .replace(/^(?:(?:hey|hi|hello|ok|okay|so|well|um|uh|yes|please|coach)[,.!]?\s+)*(?:(?:kyro|nexus)[,.:!]?\s+)?(?:(?:please|can you|could you|will you|would you|kindly)\s+)*/, "")
    .replace(/(?:[,.]?\s+(?:please|now|for me please|kyro|thanks|thank you))+(?=[.?!]*$)/, "")
    .replace(END_MARKS, "").trim();
  // what a speech-to-text puts between the words ("Pause, for now.", "Continue. My business.") is not part of a request
  const unbroken = text => text.replace(/[,;،፣]|[.!?:؟۔።](?=\s)/g, " ").replace(/\s+/g, " ").trim();

  // ---- starting ----
  const TAIL = "(?: (?:for me|with me|from (?:scratch|the start|the beginning|an idea|my idea|idea to launch|the idea to launch)|step by step|from start to finish|the right way|today))*";
  const LEAD_EN = "(?:(?:i (?:want|need|would like|'d like) (?:you )?to |i(?:'m| am) (?:ready|trying) to |help (?:me|us) (?:to )?|let'?s |let us )?)";
  // ("open my business" opens what is already there; "open a business" and "open my own business" start one)
  const VERB_EN = "(?:build|launch|set ?up|create|start|make|plan out|open(?= (?:a |an |my own |our own )))";
  const START = [
    ["en", new RegExp("^" + LEAD_EN + VERB_EN + " (?:my|a|an|our) (?:own )?(?:new |small |first )?(?:small )?business" + TAIL + "$")],
    ["en", /^(?:build my business|business builder|open the business builder)$/],
    ["en", /^i(?:'ve| have)? ?(?:got )?(?:a |an )?(?:new )?(?:business idea|idea for (?:a |my )?(?:new |small )?business)\b/],
    ["en", /^(?:help (?:me|us) )?(?:turn|take) (?:my|this|an|the) idea (?:in ?to|to) (?:a |my )?(?:real )?(?:business|launch)\b|^(?:take|walk) (?:me|us) from (?:(?:an?|my|the) )?idea to (?:a )?launch\b/],
    ["es", /^(?:(?:ayudame a|quiero|necesito) (?:crear|armar|montar|empezar|iniciar|abrir|construir|lanzar) (?:mi|un) (?:propio |pequeno )?negocio(?: (?:desde cero|paso a paso))?$|tengo una idea de negocio\b)/],
    ["fr", /^(?:(?:aide[- ]moi a|aidez[- ]moi a|je veux|j'ai besoin de) (?:creer|monter|lancer|demarrer|construire|ouvrir) (?:mon|une|ma) (?:propre |petite )?(?:entreprise|affaire|activite)(?: (?:de zero|pas a pas|etape par etape))?$|j'ai une idee d'(?:entreprise|affaire|activite)\b)/],
    ["pt", /^(?:(?:me ajude a|ajude[- ]me a|quero|preciso) (?:criar|montar|abrir|comecar|construir|lancar) (?:o )?(?:meu|um) (?:proprio |pequeno )?negocio(?: (?:do zero|passo a passo))?$|tenho uma ideia de negocio\b)/],
    ["sw", /^(?:(?:ni|m)?saidie (?:ku)?(?:anzisha|anza|jenga|fungua) biashara(?: yangu)?$|nataka (?:kuanzisha|kuanza|kujenga|kufungua) biashara(?: yangu)?$|nijengee biashara|nina wazo la biashara\b)/],
    ["ha", /^(?:taimake ni (?:in )?(?:kafa|fara|gina|bude) (?:sabon )?(?:kasuwanci|kasuwancina|sana'ata)|ina son (?:in )?(?:kafa|fara|gina|bude) (?:kasuwanci|kasuwancina)|ina da (?:wata )?(?:dabara|tunani|shawara) (?:ta )?kasuwanci)/],
    ["yo", /^(?:ran mi lowo (?:lati )?(?:da|bere|ko) (?:owo|isowo)(?: mi)?(?: sile)?|mo fe (?:da|bere) (?:owo|isowo)(?: mi)?(?: sile)?|mo ni (?:ero|imoran) (?:owo|isowo)\b)/],
    ["ig", /^(?:nyere m aka (?:imalite|ibido|iwulite|imeghe) (?:azumahia|ahia)(?: m)?|achoro m (?:imalite|ibido|imeghe) (?:azumahia|ahia)(?: m)?|e?nwere m (?:echiche|aro) (?:azumahia|ahia)\b)/],
    ["ar", /^(?:ساعدني (?:في |على |ان )?(?:ابني|انشي|انشاء|ابدا|بدء|تاسيس|اسس) (?:مشروعي|مشروع|عملي|تجارتي|شركتي)|اريد (?:ان )?(?:ابني|انشي|ابدا|اسس|انشاء|بدء) (?:مشروعي|مشروع|عملي|تجارتي|شركتي|مشروعا)|لدي فكره (?:ل)?(?:مشروع|تجاره)|عندي فكره مشروع)/],
    ["am", /^(?:ንግዴን (?:እንድጀምር|እንድመሰርት|እንድገነባ) እርዳኝ|(?:የራሴን )?ንግድ (?:መጀመር|መመስረት|መክፈት) እፈልጋለሁ|የንግድ (?:ሀሳብ|ሐሳብ) አለኝ)/]
  ];
  const RESUME = [
    ["en", /^(?:(?:continue|resume|carry on|keep going|go back to|back to|pick up|go on)(?: (?:building|with|on))* (?:my|the|our) business(?: build(?:er)?| journey)?|where (?:am i|was i|did (?:i|we) (?:stop|leave off)) (?:with|on|in) (?:building )?(?:my|the|our) business(?: build)?)$/],
    ["es", /^(?:continuar|sigamos|seguir|retomar) (?:con )?(?:mi|el) negocio$/], ["fr", /^(?:continuer|reprendre|continue|reprends) (?:avec )?(?:mon|le) (?:entreprise|projet d'entreprise|affaire)$/], ["pt", /^(?:continuar|retomar) (?:com )?(?:o )?meu negocio$/],
    ["sw", /^(?:endelea na|tuendelee na|rudi kwenye) biashara yangu$/], ["ha", /^(?:ci gaba da|mu ci gaba da) kasuwancina$/], ["yo", /^(?:te siwaju|tesiwaju|je ka te siwaju) (?:pelu |lori )?(?:owo|isowo) mi$/], ["ig", /^(?:ga n'ihu na|ka anyi gaa n'ihu na) (?:azumahia|ahia) m$/],
    ["ar", /^(?:تابع|اكمل|لنكمل|واصل) (?:مشروعي|عملي)$/], ["am", /^(?:ንግዴን (?:ቀጥል|እንቀጥል)|ወደ ንግዴ ተመለስ)$/]
  ];
  const CHECKLIST = [
    ["en", /^(?:(?:show|read|open|see|check|what(?:'s| is) (?:on|left on|next on)) )?(?:me )?(?:my|the) (?:business(?: launch)?|launch) check ?list$/],
    ["es", /^(?:muestrame )?(?:mi )?lista (?:de lanzamiento|de mi negocio)$/], ["fr", /^(?:montre[- ]moi )?(?:ma )?liste de (?:lancement|mon entreprise)$/], ["pt", /^(?:mostre[- ]me )?(?:a )?(?:minha )?lista (?:de lancamento|do meu negocio)$/],
    ["sw", /^(?:onyesha )?orodha ya biashara yangu$/], ["ha", /^(?:nuna )?jerin ayyukan kasuwancina$/], ["yo", /^(?:fi )?atojo (?:owo|isowo) mi(?: han)?$/], ["ig", /^(?:gosi )?ndepu?ta (?:azumahia|ahia) m$/], ["ar", /^(?:اعرض )?قائمه (?:مشروعي|اطلاق مشروعي)$/], ["am", /^የንግዴን ዝርዝር(?: አሳይ)?$/]
  ];
  const RESTART = [
    ["en", /^(?:start (?:my |the )?business(?: build)? over(?: again)?|start over with (?:my|a new) business|restart (?:my )?business(?: build)?|i have a different business idea)$/]
  ];

  function buildRequest(text) {
    const said = unbroken(tidy(text));
    if (!said || said.length > 200 || /\bworkspace\b|\bbusiness plan\b|\bcalled\b/.test(said)) return null;
    for (const [kind, list] of [["restart", RESTART], ["resume", RESUME], ["checklist", CHECKLIST], ["start", START]]) {
      for (const [lang, pattern] of list) if (pattern.test(said)) return { kind, wordsLang: lang };
    }
    return null;
  }

  // ---- inside the journey ----
  const CONTROL = {
    pause: "stop|pause|stop for now|pause for now|that'?s (?:enough|all)(?: for now| for today)?|i'?m done(?: for now| for today)?|save and stop|later|not now|quit|exit|close|stop (?:the )?business(?: build)?|stop tutoring|para|parar|detente|pausa|arrete|arreter|ca suffit|parar por agora|pare|acha|inatosha|simamisha|acha somo|tsaya|dakata|duro|o to|kwusi|zuru|توقف|كفي|يكفي|አቁም|በቃ",
    restart: "start over|start again|start from the (?:start|beginning)|empezar de nuevo|recommencer|recomecar|anza upya|sake farawa|bere lati ibere|bidoghachi|ابدا من جديد|እንደገና ጀምር",
    back: "back|go back|previous|go back one|atras|volver|regresa|retour|precedent|voltar|anterior|rudi|nyuma|koma baya|baya|pada seyin|seyin|laghachi azu|azu|رجوع|السابق|ተመለስ",
    repeat: "repeat|say (?:it|that) again|again|repeat that|repeat the question|what was the question|repite|otra vez|repete|encore|repetir|de novo|rudia|sema tena|maimaita|tun so|so lekan si|kwuo ozo|اعد|كرر|ድገም",
    skip: "skip|skip (?:it|that|this)(?: one)?|pass|saltar|omitir|passer|passe|pular|ruka|tsallake|fo|fo o|mafee|wupuo|تخط|تخطي|ዝለል",
    save: "save(?: (?:it|that|this|my (?:plan|business plan|packet|registration packet|filing packet|tax sheet|tax packet|sheet|document)|the (?:plan|packet|sheet|document)))?|make (?:my|the) (?:plan|packet|sheet)|yes save it|guardar(?:lo)?|guarda(?: (?:mi plan|el documento))?|enregistre(?:r)?(?: (?:le|mon) (?:plan|document))?|salvar|salva(?: (?:o|meu) (?:plano|documento))?|hifadhi(?: mpango(?: wangu)?)?|ajiye(?: shi)?|fi pamo|chekwaa|احفظ(?: الخطه)?|አስቀምጥ",
    search: "search(?: (?:for )?(?:local )?(?:help|resources|suppliers)(?: near me)?)?|search the web|find local help|look for local help|buscar(?: ayuda)?|chercher(?: de l'aide)?|procurar(?: ajuda)?|pesquisar|tafuta(?: msaada)?|nemo(?: taimako)?|wa(?: iranlowo)?|choo(?: enyemaka)?|ابحث(?: عن مساعده)?|ፈልግ",
    page: "(?:make|create|build) (?:my|a|the) (?:web ?page|page|order page|store ?page|store|shop page|website|web site|online store|online shop)|haz mi pagina|cree ma page|crie minha pagina|tengeneza ukurasa wangu",
    checklist: "(?:show (?:me )?)?(?:my |the )?(?:check ?list|launch check ?list|business check ?list)|where am i|mi lista|ma liste|minha lista|orodha yangu",
    next: "next|next step|next one|continue|carry on|go on|move on|keep going|let'?s go|what'?s next|what is next|siguiente|continuar|continua|sigue|adelante|suivant|continue[rz]?|proximo|avancar|prosseguir|endelea|inayofuata|ifuatayo|na gaba|ci gaba|eyi to kan|tesiwaju|te siwaju|osote|gaa n'ihu|n'ihu|التالي|تابع|استمر|ቀጥል|ቀጣይ",
    yes: "yes|yeah|yep|yes please|sure|ok|okay|go ahead|do it|that'?s right|correct|si|si por favor|claro|oui|d'accord|vas-y|sim|pode|ndiyo|ndio|sawa|e|eh|na'am|to|beeni|ee|eyi ni|ee biko|ngwa|نعم|اجل|موافق|አዎ|እሺ",
    no: "no|nope|no thanks|no thank you|not yet|don'?t|cancel|never ?mind|no gracias|non|non merci|nao|nao obrigado|hapana|a'a|aa|rara|mba|لا|لا شكرا|አይ|አይደለም"
  };
  // (the order matters: the first that matches wins)
  const CONTROLS = Object.keys(CONTROL).map(kind => [kind, new RegExp("^(?:" + CONTROL[kind] + ")$")]);
  function controlWord(text) {
    // said alone, "yes" and "ok" are the answer, so they are read before the politeness is taken off
    const alone = flat(text).replace(END_MARKS, "").replace(/[,.]?\s+(?:please|thanks|thank you|kyro)$/, "").replace(END_MARKS, "");
    for (const said of [alone, tidy(text)].map(unbroken)) {
      if (!said || said.length > 60) continue;
      for (const [kind, pattern] of CONTROLS) if (pattern.test(said)) return kind;
    }
    return null;
  }

  // A sentence that is plainly its own request: the journey leaves it to Kyro's usual routes and is still open afterwards. Answers such as "Sell tomatoes" or "Find customers at offices" are NOT taken for these.
  const OTHER = /^(?:open (?:the |my )?(?:map|maps|music|documents?|reminders?|notes?|lists?|calendar|weather|health|agriculture|learning|business and grants)\b|play (?:some |a )?(?:music|song|video|radio)|play .{0,40}\b(?:music|song|video|radio)\b|pause the (?:music|video)|call (?:my|\+?\d)|text (?:my|\+?\d)|send (?:a|an|my) (?:text|message|email|sms)|remind me\b|set (?:a|an) (?:reminder|timer|alarm)\b|show (?:me )?(?:my (?:reminders|notes|documents|saved documents|lists|calendar|customers|invoices)|(?:a |the |some )?(?:map|weather|pictures?|videos?))|search the internet|search online for|look up |directions? to |navigate to |take me to |close (?:it|this|the)\b|what(?:'s| is) the (?:weather|time|date)\b|how(?:'s| is) the weather\b|teach me\b|tutor me\b|cheza |piga simu|nikumbushe|hali ya hewa)/;
  const isOtherRequest = text => OTHER.test(tidy(text));

  return Object.freeze({ buildRequest, controlWord, isOtherRequest });
});
