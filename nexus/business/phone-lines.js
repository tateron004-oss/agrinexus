"use strict";

// WHAT THE PHONE FRONT DESK SAYS, IN EVERY LANGUAGE KYRO SPEAKS (13 December 2026, owner: "all elements of kyro must work through voice and text in all languages"). The owner chooses which
// languages a business offers ("add French to my business phone"). A first draft in the other languages: a native speaker should listen to each before it is offered widely.
//   hears: "twilio" = Twilio's own speech recognition understands it; "record" = it does not (Twilio's list has no current support), so what the caller says is recorded, written down by
//   the OpenAI transcriber and the recording deleted.

const line = (name, locale, hears, words) => Object.freeze({ name, locale, hears, ...words });

const PHONE_LANGUAGES = Object.freeze({
  en: line("English", "en-US", "twilio", {
    offer: n => `For English, press ${n}.`,
    hello: b => `Hello, you've reached ${b}. I'm Kyro, an automatic helper, not a person. I can answer questions about ${b}, or take a message. How can I help?`,
    again: "Sorry, I didn't catch that. What would you like to know?",
    thanks: b => `Thank you for calling ${b}. Goodbye.`,
    askName: "Of course. What is your name?",
    more: t => `${t} Is there anything else? You can also say "leave a message".`,
    noAnswer: b => `I'm sorry, I don't have an answer to that. I can take a message so ${b} can call you back. What is your name?`,
    nameAgain: "Sorry, what is your name?",
    say: c => `Thank you, ${c}. Please say your message now, and I'll pass it on.`,
    messageAgain: "Sorry, I didn't catch that. Please say your message.",
    failed: b => `I'm sorry, I couldn't save your message just now. Please call ${b} again later. Goodbye.`,
    passed: (b, number) => `Thank you. Your message has been passed on to ${b}. ${number ? "They will call you back at this number." : "They will be in touch."} Goodbye.`,
    silence: "I did not hear anything. Goodbye."
  }),
  es: line("Spanish", "es-US", "twilio", {
    offer: n => `Para español, oprima ${n}.`,
    hello: b => `Hola, se ha comunicado con ${b}. Soy Kyro, un asistente automático, no una persona. Puedo responder preguntas sobre ${b} o tomar un mensaje. ¿En qué puedo ayudarle?`,
    again: "Perdón, no le entendí. ¿Qué quiere saber?",
    thanks: b => `Gracias por llamar a ${b}. Adiós.`,
    askName: "Claro. ¿Cómo se llama?",
    more: t => `${t} ¿Algo más? También puede decir "dejar un mensaje".`,
    noAnswer: b => `Lo siento, no tengo esa respuesta. Puedo tomar un mensaje para que ${b} le devuelva la llamada. ¿Cómo se llama?`,
    nameAgain: "Perdón, ¿cómo se llama?",
    say: c => `Gracias, ${c}. Diga su mensaje ahora y lo pasaré.`,
    messageAgain: "Perdón, no le entendí. Diga su mensaje, por favor.",
    failed: b => `Lo siento, no pude guardar su mensaje. Vuelva a llamar a ${b} más tarde. Adiós.`,
    passed: (b, number) => `Gracias. Su mensaje ha sido entregado a ${b}. ${number ? "Le llamarán a este número." : "Se pondrán en contacto."} Adiós.`,
    silence: "No escuché nada. Adiós."
  }),
  fr: line("French", "fr-FR", "twilio", {
    offer: n => `Pour le français, appuyez sur ${n}.`,
    hello: b => `Bonjour, vous êtes bien chez ${b}. Je suis Kyro, un assistant automatique, pas une personne. Je peux répondre aux questions sur ${b} ou prendre un message. Comment puis-je vous aider ?`,
    again: "Pardon, je n'ai pas compris. Que voulez-vous savoir ?",
    thanks: b => `Merci d'avoir appelé ${b}. Au revoir.`,
    askName: "Bien sûr. Comment vous appelez-vous ?",
    more: t => `${t} Autre chose ? Vous pouvez aussi dire « laisser un message ».`,
    noAnswer: b => `Désolé, je n'ai pas la réponse. Je peux prendre un message pour que ${b} vous rappelle. Comment vous appelez-vous ?`,
    nameAgain: "Pardon, comment vous appelez-vous ?",
    say: c => `Merci, ${c}. Dites votre message maintenant et je le transmettrai.`,
    messageAgain: "Pardon, je n'ai pas compris. Dites votre message, s'il vous plaît.",
    failed: b => `Désolé, je n'ai pas pu enregistrer votre message. Veuillez rappeler ${b} plus tard. Au revoir.`,
    passed: (b, number) => `Merci. Votre message a été transmis à ${b}. ${number ? "On vous rappellera à ce numéro." : "On vous contactera."} Au revoir.`,
    silence: "Je n'ai rien entendu. Au revoir."
  }),
  pt: line("Portuguese", "pt-BR", "twilio", {
    offer: n => `Para português, aperte ${n}.`,
    hello: b => `Olá, você ligou para ${b}. Sou Kyro, um assistente automático, não uma pessoa. Posso responder perguntas sobre ${b} ou anotar um recado. Como posso ajudar?`,
    again: "Desculpe, não entendi. O que você quer saber?",
    thanks: b => `Obrigado por ligar para ${b}. Até logo.`,
    askName: "Claro. Qual é o seu nome?",
    more: t => `${t} Mais alguma coisa? Você também pode dizer "deixar um recado".`,
    noAnswer: b => `Desculpe, não tenho essa resposta. Posso anotar um recado para ${b} retornar a ligação. Qual é o seu nome?`,
    nameAgain: "Desculpe, qual é o seu nome?",
    say: c => `Obrigado, ${c}. Diga o seu recado agora e eu vou passar.`,
    messageAgain: "Desculpe, não entendi. Diga o seu recado, por favor.",
    failed: b => `Desculpe, não consegui salvar o seu recado. Ligue para ${b} de novo mais tarde. Até logo.`,
    passed: (b, number) => `Obrigado. O seu recado foi entregue a ${b}. ${number ? "Vão ligar de volta neste número." : "Vão entrar em contato."} Até logo.`,
    silence: "Não ouvi nada. Até logo."
  }),
  ar: line("Arabic", "ar-EG", "twilio", {
    offer: n => `للغة العربية، اضغط ${n}.`,
    hello: b => `مرحباً، لقد اتصلت بـ ${b}. أنا كيرو، مساعد آلي ولست شخصاً. يمكنني الإجابة عن الأسئلة حول ${b} أو أخذ رسالة. كيف أساعدك؟`,
    again: "عذراً، لم أسمع جيداً. ماذا تريد أن تعرف؟",
    thanks: b => `شكراً لاتصالك بـ ${b}. مع السلامة.`,
    askName: "بالتأكيد. ما اسمك؟",
    more: t => `${t} هل هناك شيء آخر؟ يمكنك أيضاً أن تقول «اترك رسالة».`,
    noAnswer: b => `عذراً، ليس لدي إجابة عن هذا. يمكنني أخذ رسالة ليتصل بك ${b}. ما اسمك؟`,
    nameAgain: "عذراً، ما اسمك؟",
    say: c => `شكراً يا ${c}. قل رسالتك الآن وسأوصلها.`,
    messageAgain: "عذراً، لم أسمع جيداً. قل رسالتك من فضلك.",
    failed: b => `عذراً، لم أستطع حفظ رسالتك. يرجى الاتصال بـ ${b} لاحقاً. مع السلامة.`,
    passed: (b, number) => `شكراً. تم إيصال رسالتك إلى ${b}. ${number ? "سيتصلون بك على هذا الرقم." : "سيتواصلون معك."} مع السلامة.`,
    silence: "لم أسمع شيئاً. مع السلامة."
  }),
  sw: line("Kiswahili", "sw-KE", "record", {
    offer: n => `Kwa Kiswahili, bonyeza ${n}.`,
    hello: b => `Habari, umefika ${b}. Mimi ni Kyro, msaidizi wa kompyuta, si mtu. Ninaweza kujibu maswali kuhusu ${b} au kuchukua ujumbe. Maneno yako yanarekodiwa ili niyaelewe, kisha yanafutwa. Nikusaidie vipi?`,
    again: "Samahani, sikusikia vizuri. Ungependa kujua nini?",
    thanks: b => `Asante kwa kupiga simu ${b}. Kwaheri.`,
    askName: "Sawa. Jina lako ni nani?",
    more: t => `${t} Kuna kingine? Unaweza pia kusema "acha ujumbe".`,
    noAnswer: b => `Samahani, sina jibu la hilo. Ninaweza kuchukua ujumbe ili ${b} wakupigie. Jina lako ni nani?`,
    nameAgain: "Samahani, jina lako ni nani?",
    say: c => `Asante, ${c}. Sema ujumbe wako sasa, nami nitaufikisha.`,
    messageAgain: "Samahani, sikusikia vizuri. Tafadhali sema ujumbe wako.",
    failed: b => `Samahani, sikuweza kuhifadhi ujumbe wako. Tafadhali piga ${b} tena baadaye. Kwaheri.`,
    passed: (b, number) => `Asante. Ujumbe wako umefikishwa kwa ${b}. ${number ? "Watakupigia kwa nambari hii." : "Watawasiliana nawe."} Kwaheri.`,
    silence: "Sikusikia chochote. Kwaheri."
  }),
  ha: line("Hausa", "ha-NG", "record", {
    offer: n => `Don Hausa, danna ${n}.`,
    hello: b => `Sannu, kun kira ${b}. Ni ne Kyro, mataimaki na na'ura, ba mutum ba. Zan iya amsa tambayoyi game da ${b} ko in ɗauki saƙo. Ana naɗar abin da kake faɗa domin in fahimta, sannan a goge shi. Yaya zan taimaka?`,
    again: "Yi haƙuri, ban ji sosai ba. Me kuke son sani?",
    thanks: b => `Mun gode da kiran ${b}. Sai an jima.`,
    askName: "To. Menene sunanka?",
    more: t => `${t} Akwai wani abu kuma? Kuna iya cewa "bar saƙo".`,
    noAnswer: b => `Yi haƙuri, ba ni da amsar wannan. Zan iya ɗaukar saƙo domin ${b} su kira ka. Menene sunanka?`,
    nameAgain: "Yi haƙuri, menene sunanka?",
    say: c => `Na gode, ${c}. Faɗi saƙonka yanzu, zan isar da shi.`,
    messageAgain: "Yi haƙuri, ban ji sosai ba. Don Allah faɗi saƙonka.",
    failed: b => `Yi haƙuri, ban iya ajiye saƙonka ba. Don Allah a sake kiran ${b} daga baya. Sai an jima.`,
    passed: (b, number) => `Na gode. An isar da saƙonka ga ${b}. ${number ? "Za su kira ka a wannan lambar." : "Za su tuntuɓe ka."} Sai an jima.`,
    silence: "Ban ji komai ba. Sai an jima."
  }),
  am: line("Amharic", "am-ET", "record", {
    offer: n => `ለአማርኛ ${n} ይጫኑ።`,
    hello: b => `ሰላም፣ ወደ ${b} ደውለዋል። እኔ ኪሮ ነኝ፣ አውቶማቲክ ረዳት እንጂ ሰው አይደለሁም። ስለ ${b} ጥያቄዎችን መመለስ ወይም መልእክት መያዝ እችላለሁ። ለመረዳት እንዲያስችለኝ የሚናገሩት ይቀዳል፣ ከዚያ ይሰረዛል። ምን ልርዳዎት?`,
    again: "ይቅርታ፣ በደንብ አልሰማሁም። ምን ማወቅ ይፈልጋሉ?",
    thanks: b => `ወደ ${b} ስለደወሉ እናመሰግናለን። ደህና ይሁኑ።`,
    askName: "እሺ። ስምዎ ማን ነው?",
    more: t => `${t} ሌላ ነገር አለ? "መልእክት ልተው" ማለትም ይችላሉ።`,
    noAnswer: b => `ይቅርታ፣ ለዚህ መልስ የለኝም። ${b} መልሰው እንዲደውሉልዎ መልእክት መያዝ እችላለሁ። ስምዎ ማን ነው?`,
    nameAgain: "ይቅርታ፣ ስምዎ ማን ነው?",
    say: c => `አመሰግናለሁ፣ ${c}። አሁን መልእክትዎን ይናገሩ፤ አደርሳለሁ።`,
    messageAgain: "ይቅርታ፣ በደንብ አልሰማሁም። እባክዎ መልእክትዎን ይናገሩ።",
    failed: b => `ይቅርታ፣ መልእክትዎን ማስቀመጥ አልቻልኩም። እባክዎ ቆይተው ወደ ${b} ይደውሉ። ደህና ይሁኑ።`,
    passed: (b, number) => `አመሰግናለሁ። መልእክትዎ ለ${b} ደርሷል። ${number ? "በዚህ ቁጥር መልሰው ይደውሉልዎታል።" : "ያነጋግሩዎታል።"} ደህና ይሁኑ።`,
    silence: "ምንም አልሰማሁም። ደህና ይሁኑ።"
  }),
  yo: line("Yoruba", "yo-NG", "record", {
    offer: n => `Fún èdè Yorùbá, tẹ ${n}.`,
    hello: b => `Ẹ n lẹ́, ẹ ti pe ${b}. Èmi ni Kyro, olùrànlọ́wọ́ aládàáṣiṣẹ́, kì í ṣe ènìyàn. Mo lè dáhùn ìbéèrè nípa ${b} tàbí kí n gba ọ̀rọ̀ yín sílẹ̀. A ó gba ohun yín sílẹ̀ kí n lè gbọ́ ọ yé, lẹ́yìn náà a ó pa á rẹ́. Báwo ni mo ṣe lè ràn yín lọ́wọ́?`,
    again: "Ẹ má bínú, n kò gbọ́ dáadáa. Kí ni ẹ fẹ́ mọ̀?",
    thanks: b => `Ẹ ṣé tí ẹ pe ${b}. Ó dàbọ̀.`,
    askName: "Ó dára. Kí ni orúkọ yín?",
    more: t => `${t} Ṣé nǹkan mìíràn wà? Ẹ tún lè sọ pé "fi ọ̀rọ̀ sílẹ̀".`,
    noAnswer: b => `Ẹ má bínú, n kò ní ìdáhùn sí ìyẹn. Mo lè gba ọ̀rọ̀ yín kí ${b} lè pè yín padà. Kí ni orúkọ yín?`,
    nameAgain: "Ẹ má bínú, kí ni orúkọ yín?",
    say: c => `Ẹ ṣé, ${c}. Ẹ sọ ọ̀rọ̀ yín báyìí, màá jíṣẹ́ rẹ̀.`,
    messageAgain: "Ẹ má bínú, n kò gbọ́ dáadáa. Ẹ jọ̀wọ́ sọ ọ̀rọ̀ yín.",
    failed: b => `Ẹ má bínú, n kò lè fi ọ̀rọ̀ yín pamọ́. Ẹ jọ̀wọ́ tún pe ${b} nígbà mìíràn. Ó dàbọ̀.`,
    passed: (b, number) => `Ẹ ṣé. A ti jíṣẹ́ ọ̀rọ̀ yín fún ${b}. ${number ? "Wọn yóò pè yín padà lórí nọ́mbà yìí." : "Wọn yóò kàn sí yín."} Ó dàbọ̀.`,
    silence: "N kò gbọ́ nǹkan kan. Ó dàbọ̀."
  }),
  ig: line("Igbo", "ig-NG", "record", {
    offer: n => `Maka asụsụ Igbo, pịa ${n}.`,
    hello: b => `Ndewo, ị kpọrọ ${b}. Abụ m Kyro, onye enyemaka igwe, abụghị m mmadụ. Enwere m ike ịza ajụjụ gbasara ${b} ma ọ bụ nara ozi. A na-edekọ ihe ị na-ekwu ka m ghọta ya, e mesịa ehichapụ ya. Kedu ka m ga-esi nyere gị aka?`,
    again: "Ndo, anụghị m nke ọma. Gịnị ka ịchọrọ ịma?",
    thanks: b => `Daalụ maka ịkpọ ${b}. Ka ọ dị.`,
    askName: "Ọ dị mma. Gịnị bụ aha gị?",
    more: t => `${t} Ọ dị ihe ọzọ? Ị nwekwara ike ikwu "hapụ ozi".`,
    noAnswer: b => `Ndo, enweghị m azịza nke ahụ. Enwere m ike ịnara ozi ka ${b} kpọghachi gị. Gịnị bụ aha gị?`,
    nameAgain: "Ndo, gịnị bụ aha gị?",
    say: c => `Daalụ, ${c}. Kwuo ozi gị ugbu a, aga m eziga ya.`,
    messageAgain: "Ndo, anụghị m nke ọma. Biko kwuo ozi gị.",
    failed: b => `Ndo, enweghị m ike ịchekwa ozi gị. Biko kpọọ ${b} ọzọ ma emechaa. Ka ọ dị.`,
    passed: (b, number) => `Daalụ. Ezigala ozi gị nye ${b}. ${number ? "Ha ga-akpọghachi gị na nọmba a." : "Ha ga-akpọtụrụ gị."} Ka ọ dị.`,
    silence: "Anụghị m ihe ọ bụla. Ka ọ dị."
  })
});

// "I want to leave a message" and "no, that is all", as a caller says them in each language.
const PHONE_MESSAGE_WORDS = Object.freeze({
  es: /(?:dejar (?:un )?(?:mensaje|recado)|tomar (?:un )?mensaje|que me llamen|ll[aá]menme|hablar con (?:una )?(?:persona|alguien))/i,
  fr: /(?:laisser un message|prendre un message|rappelez[- ]moi|qu'on me rappelle|parler (?:à|avec) (?:une personne|quelqu'un))/i,
  pt: /(?:deixar (?:um )?(?:recado|mensagem)|me liguem|me ligue|falar com (?:uma )?(?:pessoa|alguém))/i,
  ar: /(?:اترك رسالة|ترك رسالة|رسالة|اتصلوا بي|أتحدث مع (?:شخص|أحد))/,
  sw: /(?:acha ujumbe|kuacha ujumbe|nipigie(?:ni)?|(?:ongea|zungumza) na mtu)/i,
  ha: /(?:bar sa[ƙk]o|in bar sa[ƙk]o|ku kira ni|magana da mutum)/i,
  am: /(?:መልእክት|መልሳችሁ ደውሉ|ሰው ማነጋገር)/,
  yo: /(?:f[ií] [ọo]̀?r[ọo]̀? s[ií]l[ẹe]̀?|fi oro sile|[ẹe] pè mí|ba ènìyàn s[ọo]̀r[ọo]̀?)/i,
  ig: /(?:hap[ụu] ozi|kp[ọo]ghachi m|gwa mmad[ụu] okwu)/i
});
const PHONE_DONE_WORDS = Object.freeze({
  es: /^(?:no|no,? gracias|nada|nada m[aá]s|eso es todo|es todo|adi[oó]s|hasta luego)[.!]?$/i,
  fr: /^(?:non|non,? merci|rien|rien d'autre|c'est tout|au revoir)[.!]?$/i,
  pt: /^(?:n[aã]o|n[aã]o,? obrigad[oa]|nada|nada mais|[eé] s[oó]|tchau|at[eé] logo)[.!]?$/i,
  ar: /^(?:لا|لا،? شكراً?|هذا كل شيء|مع السلامة|خلاص)[.!؟]?$/,
  sw: /^(?:hapana|la|hapana asante|hakuna|ni hayo tu|basi|kwaheri)[.!]?$/i,
  ha: /^(?:a'?a|a'?a,? na gode|babu|shi ke nan|sai an jima)[.!]?$/i,
  am: /^(?:አይ|የለም|አይ አመሰግናለሁ|በቃ|ደህና ሁን|ደህና ሁኚ)[።.!]?$/,
  yo: /^(?:r[aá]r[aá]|r[aá]r[aá],? [ẹe] ṣ[eé]|ó tó|o to|ó dàbọ̀|o dabo)[.!]?$/i,
  ig: /^(?:mba|mba,? daal[ụu]|ọ zuola|o zuola|ka ọ dị|ka o di)[.!]?$/i
});
const PHONE_NAME_LEADS = Object.freeze([
  /^(?:(?:hola|s[ií]|claro|bueno)[,.]?\s+)?(?:me llamo|mi nombre es|soy|habla)\s+/i,
  /^(?:(?:bonjour|oui|alors)[,.]?\s+)?(?:je m'appelle|mon nom est|je suis|c'est)\s+/i,
  /^(?:(?:ol[aá]|sim|claro)[,.]?\s+)?(?:meu nome [eé]|eu me chamo|me chamo|sou|aqui [eé])\s+/i,
  /^(?:اسمي|أنا)\s+/,
  /^(?:(?:habari|ndiyo|sawa)[,.]?\s+)?(?:jina langu ni|naitwa|mimi ni)\s+/i,
  /^(?:sunana|ni ne|ni ce)\s+/i,
  /^(?:ስሜ|እኔ)\s+/,
  /^(?:orúk[ọo] mi ni|oruko mi ni|èmi ni|emi ni)\s+/i,
  /^(?:aha m b[ụu]|ab[ụu] m)\s+/i
]);

const MAX_PHONE_LANGUAGES = 4; // besides English: a longer menu loses the caller
const CODES = Object.freeze(Object.keys(PHONE_LANGUAGES));
// "es,fr" as saved in the workspace -> the languages offered besides English, each once, known ones only.
const phoneLanguagesOf = value => [...new Set(String(value || "").toLowerCase().split(",").map(code => code.trim()))].filter(code => code !== "en" && CODES.includes(code)).slice(0, MAX_PHONE_LANGUAGES);

module.exports = Object.freeze({ PHONE_LANGUAGES, PHONE_MESSAGE_WORDS, PHONE_DONE_WORDS, PHONE_NAME_LEADS, MAX_PHONE_LANGUAGES, phoneLanguagesOf });
