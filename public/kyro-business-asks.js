// Does a sentence in another language look like asking for a business document, a spreadsheet or a language on the business phone? (13 December 2026: these worked only when said in English.)
// Only a gate: it needs a "make / add / save" word AND one of those things. The server then has the sentence put into English and the ordinary English rules decide (nexus/brain/planner.js);
// the page uses the same gate so a spoken request takes the typed route, which can show and save the file. A first draft per language: a native speaker should try each.
//   looksLikeBusinessAsk(text) -> boolean
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KyroBusinessAsks = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const WORDS = Object.freeze({
    es: { make: "haz|hazme|hacer|crea|créame|crear|escribe|escríbeme|escribir|prepara|prepárame|dame|guarda|guardar|exporta|quiero|necesito|añade|añadir|agrega|agregar|quita|redacta",
      thing: "factura|cotización|presupuesto|recibo|lista de precios|carta|respuesta|propuesta|procedimiento|hoja de cálculo|excel|teléfono" },
    fr: { make: "fais|fais-moi|faire|crée|créez|créer|écris|écrire|rédige|rédiger|prépare|préparer|donne|enregistre|exporte|je veux|j'ai besoin|ajoute|ajouter|retire|enlève",
      thing: "facture|devis|reçu|liste des? prix|tarifs|lettre|réponse|proposition|procédure|budget|feuille de calcul|tableur|excel|téléphone" },
    pt: { make: "faça|faz|fazer|crie|criar|escreva|escrever|prepare|preparar|me dê|salve|salvar|exporte|quero|preciso|adicione|adicionar|tire|remova",
      thing: "fatura|orçamento|cotação|recibo|lista de preços|carta|resposta|proposta|procedimento|planilha|folha de cálculo|excel|telefone" },
    sw: { make: "tengeneza|nitengenezee|andika|niandikie|andaa|niandalie|nipe|hifadhi|nataka|ninataka|nahitaji|ninahitaji|ongeza|ondoa",
      thing: "ankara|invoisi|nukuu ya bei|makadirio|risiti|stakabadhi|orodha ya bei|barua|jibu|pendekezo|utaratibu|bajeti|lahajedwali|excel|simu" },
    ar: { make: "أنشئ|أنشي|اكتب|جهز|جهّز|حضر|أعطني|احفظ|صدر|صدّر|أريد|أحتاج|أضف|ضيف|احذف|اعمل",
      thing: "فاتورة|عرض سعر|تسعيرة|إيصال|قائمة أسعار|خطاب|رسالة|رد|مقترح|اقتراح|إجراء|إجراءات|ميزانية|جدول|إكسل|هاتف|تلفون" },
    ha: { make: "yi min|yi mini|rubuta|ƙirƙiri|kirkiri|shirya|ba ni|ajiye|ina so|ina bukatar|ƙara|kara|cire",
      thing: "daftari|daftarin|rasit|jerin farashi|wasiƙa|wasika|amsa|shawara|tsari|kasafin kuɗi|kasafin kudi|excel|waya" },
    am: { make: "አዘጋጅ|አዘጋጂ|አዘጋጅልኝ|ጻፍ|ጻፊ|ጻፍልኝ|ፍጠር|ስጠኝ|አስቀምጥ|እፈልጋለሁ|ጨምር|አስወግድ|ሥራልኝ|ስራልኝ",
      thing: "ደረሰኝ|ኢንቮይስ|የዋጋ|ደብዳቤ|መልስ|ፕሮፖዛል|ሂደት|በጀት|ኤክሴል|ስልክ" },
    yo: { make: "ṣe|se|kọ|ṣẹ̀dá|seda|fún mi|fun mi|fi pamọ́|fi pamo|mo fẹ́|mo fe|mo nílò|mo nilo|ṣàfikún|fi kún|yọ",
      thing: "ìwé owó|iwe owo|invoice|rìsíìtì|risiti|iye owó|iye owo|lẹ́tà|leta|èsì|esi|àbá|ìlànà|ilana|ìṣúná|isuna|excel|fóònù|foonu" },
    ig: { make: "mee|meere m|dee|deere m|mepụta|mepụtara m|mepuuta|nye m|chekwaa|achọrọ m|achoro m|tinye|wepụ|wepu",
      thing: "akwụkwọ ọnụahịa|invoice|risiiti|ọnụahịa|onuahia|akwụkwọ ozi|azịza|aziza|atụmatụ|usoro|mmefu ego|excel|ekwentị|ekwenti" }
  });
  // no \b: it does not know letters outside plain English. A word starts after a space, punctuation or the start; Arabic may carry its article or a joined "and".
  const edge = list => new RegExp(`(?:^|[\\s,.;:!?¿¡'"()])(?:و)?(?:ال)?(?:${list})`, "i");
  const RULES = Object.values(WORDS).map(words => [edge(words.make), edge(words.thing)]);

  function looksLikeBusinessAsk(text) {
    const said = String(text || "").normalize("NFC").replace(/[’]/g, "'").trim();
    if (!said || said.length > 600) return false;
    return RULES.some(([make, thing]) => make.test(said) && thing.test(said));
  }
  return Object.freeze({ looksLikeBusinessAsk, WORDS });
});
