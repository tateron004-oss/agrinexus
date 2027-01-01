"use strict";

// KYRO FOR BUSINESS: REMINDER CALLS, FIRST STAGE (owner, 31 December 2026: "yes, that order works, start on the reminder calls").
// Kyro rings, says it is an automated helper and who it is calling for, gives the booking's day and time, and the person answers with one key:
// 1 confirm, 2 cancel, 3 leave a message, 9 no more calls. A key needs no reading and no clear speech.
//   * This stage is a PRACTICE CALL only, to the platform owner's own linked phone, on request ("call my phone with a sample reminder"). Nothing is saved or changed,
//     and no customer is ever called. Calling customers needs their agreement to be called, which is not collected yet.
//   * turn() decides what is said and what comes next, and names what the person chose (outcome) so the real calls can use the same steps.
//   * The words are a first draft in the languages other than English: a native speaker should listen before customers hear them.

const { dayText, timeText } = require("./morning-email.js");

const PATH = "/api/voice/phone/reminder";
const DAILY_CAP = 10;

const words = (name, locale, hello, booked, menu, confirmed, cancelled, say, heard, notHeard, stopped, silence, practice, bye) =>
  Object.freeze({ name, locale, hello, booked, menu, confirmed, cancelled, say, heard, notHeard, stopped, silence, practice, bye });

const WORDS = Object.freeze({
  en: words("English", "en-US",
    "Hello. This is Kyro, an automated helper, not a person. I am calling for {business}.",
    "You have an appointment on {day} at {time}.",
    "To confirm, press 1. To cancel, press 2. To leave a message, press 3. To stop these calls, press 9.",
    "Thank you. Your appointment is confirmed.",
    "Your appointment is cancelled.",
    "Say your message after the tone.",
    "I heard: {message}. Thank you. I will pass it on.",
    "Sorry, I did not hear a message.",
    "All right. You will not get any more of these calls.",
    "I did not get a key press.",
    "This was a practice call, so nothing was changed.",
    "Goodbye."),
  es: words("Spanish", "es-US",
    "Hola. Soy Kyro, un asistente automático, no una persona. Llamo de parte de {business}.",
    "Tiene una cita el {day} a las {time}.",
    "Para confirmar, oprima 1. Para cancelar, oprima 2. Para dejar un mensaje, oprima 3. Para no recibir más estas llamadas, oprima 9.",
    "Gracias. Su cita está confirmada.",
    "Su cita está cancelada.",
    "Diga su mensaje después del tono.",
    "Escuché: {message}. Gracias. Lo voy a transmitir.",
    "Lo siento, no escuché ningún mensaje.",
    "De acuerdo. No recibirá más estas llamadas.",
    "No recibí ninguna tecla.",
    "Esta fue una llamada de práctica, así que no se cambió nada.",
    "Adiós."),
  fr: words("French", "fr-FR",
    "Bonjour. Ici Kyro, un assistant automatique, pas une personne. J'appelle de la part de {business}.",
    "Vous avez un rendez-vous le {day} à {time}.",
    "Pour confirmer, tapez 1. Pour annuler, tapez 2. Pour laisser un message, tapez 3. Pour ne plus recevoir ces appels, tapez 9.",
    "Merci. Votre rendez-vous est confirmé.",
    "Votre rendez-vous est annulé.",
    "Dites votre message après le signal.",
    "J'ai entendu : {message}. Merci. Je vais le transmettre.",
    "Désolé, je n'ai entendu aucun message.",
    "D'accord. Vous ne recevrez plus ces appels.",
    "Je n'ai reçu aucune touche.",
    "C'était un appel d'essai, donc rien n'a été modifié.",
    "Au revoir."),
  pt: words("Portuguese", "pt-BR",
    "Olá. Aqui é o Kyro, um assistente automático, não uma pessoa. Estou ligando em nome de {business}.",
    "Você tem um horário marcado: {day}, às {time}.",
    "Para confirmar, aperte 1. Para cancelar, aperte 2. Para deixar um recado, aperte 3. Para não receber mais estas ligações, aperte 9.",
    "Obrigado. Seu horário está confirmado.",
    "Seu horário foi cancelado.",
    "Diga seu recado depois do sinal.",
    "Eu ouvi: {message}. Obrigado. Vou passar o recado.",
    "Desculpe, não ouvi nenhum recado.",
    "Tudo bem. Você não vai receber mais estas ligações.",
    "Não recebi nenhuma tecla.",
    "Esta foi uma ligação de teste, então nada foi alterado.",
    "Até logo."),
  ar: words("Arabic", "ar-EG",
    "مرحباً. أنا كايرو، مساعد آلي ولست شخصاً. أتصل بك من طرف {business}.",
    "لديك موعد يوم {day} الساعة {time}.",
    "للتأكيد اضغط 1. للإلغاء اضغط 2. لترك رسالة اضغط 3. لإيقاف هذه المكالمات اضغط 9.",
    "شكراً. تم تأكيد موعدك.",
    "تم إلغاء موعدك.",
    "قل رسالتك بعد النغمة.",
    "سمعت: {message}. شكراً. سأنقل رسالتك.",
    "عذراً، لم أسمع أي رسالة.",
    "حسناً. لن تصلك هذه المكالمات بعد الآن.",
    "لم يصلني أي ضغط على الأزرار.",
    "كانت هذه مكالمة تجريبية، لذلك لم يتغير شيء.",
    "مع السلامة."),
  sw: words("Kiswahili", "sw-KE",
    "Habari. Mimi ni Kyro, msaidizi wa kompyuta, si mtu. Ninapiga simu kwa niaba ya {business}.",
    "Una miadi siku ya {day} saa {time}.",
    "Kuthibitisha, bonyeza moja. Kughairi, bonyeza mbili. Kuacha ujumbe, bonyeza tatu. Kusimamisha simu hizi, bonyeza tisa.",
    "Asante. Miadi yako imethibitishwa.",
    "Miadi yako imeghairiwa.",
    "Sema ujumbe wako baada ya mlio.",
    "Nimesikia: {message}. Asante. Nitaufikisha.",
    "Samahani, sikusikia ujumbe wowote.",
    "Sawa. Hutapokea tena simu hizi.",
    "Sikupokea kitufe chochote.",
    "Hii ilikuwa simu ya majaribio, kwa hivyo hakuna kilichobadilishwa.",
    "Kwaheri."),
  ha: words("Hausa", "ha-NG",
    "Sannu. Ni ne Kyro, mataimaki na na'ura, ba mutum ba. Ina kira ne a madadin {business}.",
    "Kana da alƙawari ranar {day} da ƙarfe {time}.",
    "Don tabbatarwa, danna ɗaya. Don sokewa, danna biyu. Don barin saƙo, danna uku. Don daina waɗannan kiran, danna tara.",
    "Na gode. An tabbatar da alƙawarinka.",
    "An soke alƙawarinka.",
    "Faɗi saƙonka bayan ƙarar.",
    "Na ji: {message}. Na gode. Zan isar da shi.",
    "Yi haƙuri, ban ji wani saƙo ba.",
    "To. Ba za a ƙara yi maka waɗannan kiran ba.",
    "Ban ga an danna komai ba.",
    "Wannan kiran gwaji ne, don haka ba a canza komai ba.",
    "Sai an jima."),
  am: words("Amharic", "am-ET",
    "ሰላም። እኔ ካይሮ ነኝ፣ አውቶማቲክ ረዳት እንጂ ሰው አይደለሁም። የምደውለው በ{business} ስም ነው።",
    "{day} በ{time} ቀጠሮ አለዎት።",
    "ለማረጋገጥ አንድ ቁጥርን ይጫኑ። ለመሰረዝ ሁለት ቁጥርን ይጫኑ። መልእክት ለመተው ሦስት ቁጥርን ይጫኑ። እነዚህ ጥሪዎች እንዲቆሙ ዘጠኝ ቁጥርን ይጫኑ።",
    "እናመሰግናለን። ቀጠሮዎ ተረጋግጧል።",
    "ቀጠሮዎ ተሰርዟል።",
    "ከድምፁ በኋላ መልእክትዎን ይናገሩ።",
    "የሰማሁት፦ {message}። እናመሰግናለን። አስተላልፋለሁ።",
    "ይቅርታ፣ መልእክት አልሰማሁም።",
    "እሺ። ከእንግዲህ እነዚህ ጥሪዎች አይደርስዎትም።",
    "ምንም ቁልፍ አልተጫነም።",
    "ይህ የሙከራ ጥሪ ነበር፣ ስለዚህ ምንም አልተቀየረም።",
    "ደህና ይሁኑ።"),
  yo: words("Yoruba", "yo-NG",
    "Ẹ ǹlẹ́. Èmi ni Kyro, olùrànlọ́wọ́ ẹ̀rọ, kì í ṣe ènìyàn. Mo ń pè yín lórúkọ {business}.",
    "Ẹ ní àdéhùn ní {day} ní aago {time}.",
    "Láti fìdí rẹ̀ múlẹ̀, ẹ tẹ ọ̀kan. Láti fagilé e, ẹ tẹ èjì. Láti fi ọ̀rọ̀ sílẹ̀, ẹ tẹ ẹ̀ta. Láti dá àwọn ìpè yìí dúró, ẹ tẹ ẹ̀sán.",
    "Ẹ ṣeun. A ti fìdí àdéhùn yín múlẹ̀.",
    "A ti fagilé àdéhùn yín.",
    "Ẹ sọ ọ̀rọ̀ yín lẹ́yìn ìró náà.",
    "Ohun tí mo gbọ́ ni: {message}. Ẹ ṣeun. Màá jíṣẹ́ náà.",
    "Ẹ má bínú, mi ò gbọ́ ọ̀rọ̀ kankan.",
    "Ó dára. Ẹ kò ní gba àwọn ìpè yìí mọ́.",
    "Mi ò rí bọ́tìnì tí ẹ tẹ̀.",
    "Ìpè ìdánwò ni èyí, nítorí náà a kò yí ohunkóhun padà.",
    "Ó dàbọ̀."),
  ig: words("Igbo", "ig-NG",
    "Ndewo. Abụ m Kyro, onye enyemaka igwe, abụghị m mmadụ. Ana m akpọ n'aha {business}.",
    "Ị nwere oge a haziri na {day} n'elekere {time}.",
    "Iji kwado ya, pịa otu. Iji kagbuo ya, pịa abụọ. Iji hapụ ozi, pịa atọ. Iji kwụsị oku ndị a, pịa itoolu.",
    "Daalụ. A kwadoro oge gị.",
    "A kagbuola oge gị.",
    "Kwuo ozi gị mgbe ụda ahụ gasịrị.",
    "Ihe m nụrụ bụ: {message}. Daalụ. M ga-ezisa ya.",
    "Ndo, anụghị m ozi ọ bụla.",
    "Ọ dị mma. Ị gaghị enweta oku ndị a ọzọ.",
    "Anatabeghị m mkpịsị ọ bụla ị pịrị.",
    "Nke a bụ oku nnwale, ya mere e nweghị ihe a gbanwere.",
    "Ka ọ dị.")
});

// Kiswahili counts the hours from six in the morning: 14:30 is "saa 8:30 mchana". (The words already carry "saa".)
function clockText(lang, time) {
  if (lang !== "sw" || !/^\d{2}:\d{2}$/.test(time)) return timeText(lang, time);
  const [hour, minute] = time.split(":").map(Number);
  const part = hour >= 4 && hour < 12 ? "asubuhi" : hour >= 12 && hour < 16 ? "mchana" : hour >= 16 && hour < 19 ? "jioni" : "usiku";
  return `${(hour + 6) % 12 || 12}:${String(minute).padStart(2, "0")} ${part}`;
}
const languageOf = value => (Object.prototype.hasOwnProperty.call(WORDS, String(value || "")) ? String(value) : "en");
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, key) => (Object.prototype.hasOwnProperty.call(values, key) ? values[key] : all));
const xml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&apos;" }[ch]));

// "Call my phone with a sample reminder (in Spanish)". English only while this is the owner's own practice call.
const LANGUAGE_NAMES = Object.freeze({ english: "en", spanish: "es", french: "fr", portuguese: "pt", arabic: "ar", swahili: "sw", kiswahili: "sw", hausa: "ha", amharic: "am", yoruba: "yo", igbo: "ig" });
function sampleReminderRequest(command = "") {
  const text = String(command || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 160) return null;
  if (!/\b(?:sample|practice|test) (?:booking |appointment )?reminder\b/i.test(text)) return null;
  if (!/\b(?:call|ring|phone) (?:me|my (?:phone|number|cell ?phone|cell))\b/i.test(text) && !/\b(?:sample|practice|test) (?:booking |appointment )?reminder (?:phone )?call\b/i.test(text)) return null;
  const named = /\bin (english|spanish|french|portuguese|arabic|kiswahili|swahili|hausa|amharic|yoruba|igbo)\b/i.exec(text);
  return { lang: named ? LANGUAGE_NAMES[named[1].toLowerCase()] : "en" };
}

// -> { say: [sentences], next: "key" | "message" | null, attempt, outcome }
function turn({ lang, step = "start", digits = "", heard = "", day = "", time = "", business = "", attempt = 1 }) {
  const code = languageOf(lang);
  const w = WORDS[code];
  const ended = (outcome, ...said) => ({ say: [...said, w.practice, w.bye], next: null, attempt, outcome });
  if (step === "start") {
    return { say: [fill(w.hello, { business }), fill(w.booked, { day: dayText(code, day), time: clockText(code, time) }), w.menu], next: "key", attempt: 1, outcome: "" };
  }
  if (step === "message") {
    const message = String(heard || "").replace(/\s+/g, " ").trim().replace(/[.!?።؟]+$/, "").slice(0, 200);
    return message ? ended("message", fill(w.heard, { message })) : ended("", w.notHeard);
  }
  if (digits === "1") return ended("confirmed", w.confirmed);
  if (digits === "2") return ended("cancelled", w.cancelled);
  if (digits === "3") return { say: [w.say], next: "message", attempt, outcome: "" };
  if (digits === "9") return ended("stop", w.stopped);
  // no key, or a key that means nothing: asked once more, then goodbye
  if (attempt >= 2) return { say: [w.silence, w.bye], next: null, attempt, outcome: "" };
  return { say: [...(digits ? [] : [w.silence]), w.menu], next: "key", attempt: attempt + 1, outcome: "" };
}

const address = (base, query) => `${base}${PATH}?${new URLSearchParams(query).toString()}`;

// The phone service's instructions for one turn. speak(text, locale) -> a <Play> or <Say> element. The query is part of what the phone service signs, so it cannot be altered.
async function twiml({ query, digits = "", heard = "", business, base, speak }) {
  const lang = languageOf(query.lang);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(query.day || "") ? query.day : "";
  const time = /^\d{2}:\d{2}$/.test(query.time || "") ? query.time : "";
  const step = query.step === "key" || query.step === "message" ? query.step : "start";
  const result = turn({ lang, step, digits: String(digits).slice(0, 1), heard, day, time, business, attempt: Math.max(1, Math.min(2, Number(query.try) || 1)) });
  const w = WORDS[lang];
  const spoken = await speak(result.say.join(" "), w.locale);
  const next = extra => xml(address(base, { lang, day, time, try: String(result.attempt), ...extra }));
  let body = `${spoken}\n  <Hangup/>`;
  if (result.next === "key") body = `<Gather input="dtmf" numDigits="1" timeout="8" actionOnEmptyResult="true" action="${next({ step: "key" })}" method="POST">\n    ${spoken}\n  </Gather>`;
  if (result.next === "message") body = `${spoken}\n  <Record action="${next({ step: "message" })}" method="POST" maxLength="20" timeout="3" playBeep="true" trim="trim-silence"/>\n  ${await speak(`${w.notHeard} ${w.bye}`, w.locale)}\n  <Hangup/>`;
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  ${body}\n</Response>`, outcome: result.outcome, lang };
}

module.exports = Object.freeze({ WORDS, PATH, DAILY_CAP, sampleReminderRequest, turn, twiml, address, languageOf });
