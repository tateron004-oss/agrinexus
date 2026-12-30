"use strict";

// KYRO FOR BUSINESS: EACH CUSTOMER MESSAGE ARRIVES IN THE OWNER'S EMAIL (owner, 28 December 2026: "start on the email messages"). A busy owner does not open Kyro to look for
// messages. When the phone front desk or the web chat takes one, it is also emailed to the business owner's own sign-in address, in the language on their account.
//   * Only the owner's own account address is ever written to: nothing a caller or visitor types chooses where it goes.
//   * It is sent as the platform (system mail, like a password code), never as the business, and never holds up the call or the page.
//   * At most DAILY_CAP a day for one business, so a prank caller cannot flood an inbox. The message is still saved to the customer list either way.
//   * KYRO_OWNER_MESSAGE_EMAIL=0 turns it off.
// The words below other than English are a first draft: a native speaker should read them.

const DAILY_CAP = 40;

// subject(business) | phone / chat: how the message came | from, contact, message: field names | unknown: no name | withheld: no number | footer
const WORDS = Object.freeze({
  en: { subject: b => `New customer message for ${b}`, phone: "A customer called and left a message.", chat: "A customer left a message on your chat page.", from: "Name", contact: "How to reach them", message: "Message", unknown: "Not given", withheld: "Number hidden", footer: "Call or write to the customer yourself. You do not need to sign in to read this." },
  es: { subject: b => `Nuevo mensaje de un cliente para ${b}`, phone: "Un cliente llamó y dejó un mensaje.", chat: "Un cliente dejó un mensaje en su página de chat.", from: "Nombre", contact: "Cómo contactarlo", message: "Mensaje", unknown: "No lo dio", withheld: "Número oculto", footer: "Llame o escriba usted al cliente. No necesita iniciar sesión para leer esto." },
  fr: { subject: b => `Nouveau message d'un client pour ${b}`, phone: "Un client a appelé et a laissé un message.", chat: "Un client a laissé un message sur votre page de discussion.", from: "Nom", contact: "Comment le joindre", message: "Message", unknown: "Non indiqué", withheld: "Numéro masqué", footer: "Appelez ou écrivez vous-même au client. Pas besoin de vous connecter pour lire ceci." },
  pt: { subject: b => `Nova mensagem de um cliente para ${b}`, phone: "Um cliente ligou e deixou uma mensagem.", chat: "Um cliente deixou uma mensagem na sua página de conversa.", from: "Nome", contact: "Como falar com o cliente", message: "Mensagem", unknown: "Não informado", withheld: "Número oculto", footer: "Ligue ou escreva ao cliente. Não é preciso entrar na conta para ler isto." },
  sw: { subject: b => `Ujumbe mpya wa mteja kwa ${b}`, phone: "Mteja alipiga simu na kuacha ujumbe.", chat: "Mteja aliacha ujumbe kwenye ukurasa wako wa mazungumzo.", from: "Jina", contact: "Jinsi ya kumpata", message: "Ujumbe", unknown: "Hakutaja", withheld: "Nambari imefichwa", footer: "Mpigie au mwandikie mteja mwenyewe. Huhitaji kuingia kwenye akaunti ili kusoma ujumbe huu." },
  ha: { subject: b => `Sabon saƙon abokin ciniki zuwa ${b}`, phone: "Wani abokin ciniki ya kira ya bar saƙo.", chat: "Wani abokin ciniki ya bar saƙo a shafin hirarka.", from: "Suna", contact: "Yadda za a same shi", message: "Saƙo", unknown: "Bai faɗa ba", withheld: "An ɓoye lambar", footer: "Ka kira ko ka rubuta wa abokin cinikin da kanka. Ba sai ka shiga asusu ba don karanta wannan." },
  ar: { subject: b => `رسالة جديدة من زبون إلى ${b}`, phone: "اتصل زبون وترك رسالة.", chat: "ترك زبون رسالة على صفحة الدردشة الخاصة بك.", from: "الاسم", contact: "طريقة التواصل معه", message: "الرسالة", unknown: "لم يذكره", withheld: "الرقم مخفي", footer: "اتصل بالزبون أو راسله بنفسك. لا تحتاج إلى تسجيل الدخول لقراءة هذه الرسالة." },
  am: { subject: b => `ለ${b} አዲስ የደንበኛ መልእክት`, phone: "አንድ ደንበኛ ደውሎ መልእክት ትቷል።", chat: "አንድ ደንበኛ በውይይት ገጽዎ ላይ መልእክት ትቷል።", from: "ስም", contact: "እንዴት እንደሚያገኙት", message: "መልእክት", unknown: "አልተናገረም", withheld: "ቁጥሩ ተደብቋል", footer: "ደንበኛውን ራስዎ ይደውሉለት ወይም ይጻፉለት። ይህን ለማንበብ መግባት አያስፈልግዎትም።" },
  yo: { subject: b => `Ìfiránṣẹ́ oníbàárà tuntun fún ${b}`, phone: "Oníbàárà kan pè, ó sì fi ìfiránṣẹ́ sílẹ̀.", chat: "Oníbàárà kan fi ìfiránṣẹ́ sílẹ̀ lórí ojú-ìwé ìfọ̀rọ̀wérọ̀ rẹ.", from: "Orúkọ", contact: "Bí a ṣe lè kàn sí i", message: "Ìfiránṣẹ́", unknown: "Kò sọ ọ́", withheld: "Nọ́mbà pamọ́", footer: "Pè é tàbí kọ̀wé sí oníbàárà náà fúnra rẹ. O kò nílò láti wọlé kí o tó ka èyí." },
  ig: { subject: b => `Ozi ọhụrụ onye ahịa maka ${b}`, phone: "Otu onye ahịa kpọrọ oku hapụ ozi.", chat: "Otu onye ahịa hapụrụ ozi na ibe mkparịta ụka gị.", from: "Aha", contact: "Otu ị ga-esi kpọtụrụ ya", message: "Ozi", unknown: "O kwughị ya", withheld: "Ezochiri nọmba", footer: "Kpọọ ma ọ bụ degara onye ahịa ahụ n'onwe gị. Ịkwesịghị ịbanye tupu ị gụọ nke a." }
});
const NAMES = Object.freeze({ english: "en", spanish: "es", french: "fr", portuguese: "pt", swahili: "sw", kiswahili: "sw", hausa: "ha", arabic: "ar", amharic: "am", yoruba: "yo", igbo: "ig" });

// "es", "es-MX" or "Spanish" -> "es"; anything Kyro does not speak -> "en"
function languageOf(value) {
  const said = String(value || "").trim().toLowerCase();
  const code = NAMES[said] || said.split(/[-_]/)[0];
  return Object.prototype.hasOwnProperty.call(WORDS, code) ? code : "en";
}

const oneLine = (value, max) => String(value || "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const hidden = contact => !contact || /^(?:number withheld|anonymous|\+?266696687|\+?7378742833)$/i.test(contact);

// a booking made online is told the same way (29 December 2026: the booking page made at sign-up)
const BOOKING = Object.freeze({
  en: { subject: b => `New booking for ${b}`, line: "A customer booked a time on your booking page.", when: "When", note: "Note" },
  es: { subject: b => `Nueva reserva para ${b}`, line: "Un cliente reservó una hora en su página de reservas.", when: "Cuándo", note: "Nota" },
  fr: { subject: b => `Nouvelle réservation pour ${b}`, line: "Un client a pris rendez-vous sur votre page de réservation.", when: "Quand", note: "Remarque" },
  pt: { subject: b => `Nova marcação para ${b}`, line: "Um cliente marcou uma hora na sua página de marcações.", when: "Quando", note: "Nota" },
  sw: { subject: b => `Miadi mpya kwa ${b}`, line: "Mteja ameweka miadi kwenye ukurasa wako wa miadi.", when: "Lini", note: "Maelezo" },
  ha: { subject: b => `Sabon alƙawari ga ${b}`, line: "Wani abokin ciniki ya ɗauki alƙawari a shafin alƙawarinka.", when: "Yaushe", note: "Bayani" },
  ar: { subject: b => `حجز جديد لدى ${b}`, line: "حجز زبون موعدًا من صفحة الحجز الخاصة بك.", when: "الموعد", note: "ملاحظة" },
  am: { subject: b => `ለ${b} አዲስ ቀጠሮ`, line: "አንድ ደንበኛ በቀጠሮ ገጽዎ ላይ ቀጠሮ ይዟል።", when: "መቼ", note: "ማስታወሻ" },
  yo: { subject: b => `Àdéhùn tuntun fún ${b}`, line: "Oníbàárà kan ṣe àdéhùn lórí ojú-ìwé àdéhùn rẹ.", when: "Ìgbà wo", note: "Àkíyèsí" },
  ig: { subject: b => `Oge ndebe ọhụrụ maka ${b}`, line: "Otu onye ahịa debere oge na ibe ndebe oge gị.", when: "Mgbe", note: "Ihe ndetu" }
});
// "2027-01-05T10:00" in the owner's language
function whenText(language, slot) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(String(slot || ""));
  if (!match) return oneLine(slot, 60);
  return new Intl.DateTimeFormat(language === "ar" ? "ar-u-nu-latn" : language, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(`${match[1]}T${match[2]}:00Z`));
}

const { WORDS: PAGE_WORDS } = require("./morning-words.js");
const esc = value => String(value ?? "").replace(/[&<>"'`]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;", "`": "&#96;" }[ch]));

function build({ language, business, kind, name, contact, message, when, cancelUrl }) {
  const words = WORDS[languageOf(language)];
  if (kind === "booking") {
    const code = languageOf(language), own = BOOKING[code], reach = oneLine(contact, 120), note = oneLine(message, 1000);
    const lines = [own.line, "", `${own.when}: ${whenText(code, when)}`, `${words.from}: ${oneLine(name, 60) || words.unknown}`, `${words.contact}: ${hidden(reach) ? words.withheld : reach}`, ...(note ? [`${own.note}: ${note}`] : []), "", words.footer];
    const subject = own.subject(oneLine(business, 80) || "Kyro");
    if (!cancelUrl) return { subject, text: lines.join("\n") };
    // the button opens a page that asks first; nothing is cancelled by opening it
    const link = `${cancelUrl}&lang=${code}`, label = PAGE_WORDS[code].cancelButton;
    return {
      subject, text: [...lines, "", `${label}: ${link}`].join("\n"),
      html: `<!doctype html><html lang="${code}"${code === "ar" ? ' dir="rtl"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;font:17px/1.6 Arial,sans-serif;color:#1d2a24;padding:20px">${lines.map(line => (line ? `<div>${esc(line)}</div>` : "<br>")).join("")}<p style="margin-top:24px"><a href="${esc(link)}" style="display:inline-block;padding:11px 18px;background:#8a1c14;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">${esc(label)}</a></p></body></html>`
    };
  }
  const reach = oneLine(contact, 120);
  return {
    subject: words.subject(oneLine(business, 80) || "Kyro"),
    text: [
      words[kind === "phone" ? "phone" : "chat"],
      "",
      `${words.from}: ${oneLine(name, 60) || words.unknown}`,
      `${words.contact}: ${hidden(reach) ? words.withheld : reach}`,
      `${words.message}: ${oneLine(message, 1000)}`,
      "",
      words.footer
    ].join("\n")
  };
}

//   findOwner({ tenantId, userId }) -> { email, language } | null      send({ to, subject, text }) -> true when the mail service took it
function createOwnerMessageEmail({ findOwner, send, env = process.env, now = () => new Date(), logger = null }) {
  const sent = new Map(); // tenantId -> { day, count }
  async function emailOwner({ tenantId, userId, kind, business, name, contact, message, when, cancelUrl }) {
    try {
      if (env.KYRO_OWNER_MESSAGE_EMAIL === "0" || !tenantId || (!oneLine(message, 1000) && kind !== "booking")) return false;
      const day = now().toISOString().slice(0, 10);
      const count = sent.get(tenantId)?.day === day ? sent.get(tenantId).count : 0;
      if (count >= DAILY_CAP) return false;
      sent.set(tenantId, { day, count: count + 1 });
      const owner = await findOwner({ tenantId, userId });
      const to = String(owner?.email || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || /\.invalid$/i.test(to)) return false;
      const ok = await send({ to, ...build({ language: owner.language, business, kind, name, contact, message, when, cancelUrl }) });
      if (!ok) logger?.warn?.("owner_message_email.not_sent", { error: { code: "mail_not_configured" } });
      return Boolean(ok);
    } catch (error) {
      logger?.error?.("owner_message_email.failed", { error: { code: error.code, message: String(error.message || "").slice(0, 200) } });
      return false;
    }
  }
  // the morning email looks the owner up the same way (morning-email.js)
  return Object.assign(emailOwner, { findOwner });
}

module.exports = Object.freeze({ createOwnerMessageEmail, build, languageOf, WORDS, BOOKING, DAILY_CAP });
