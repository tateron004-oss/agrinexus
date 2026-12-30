"use strict";

// KYRO FOR BUSINESS: A BOOKING PAGE AT SIGN-UP (owner, 29 December 2026: "yes, add the booking page"). A new business used to get only a chat page, so no bookings could arrive until the owner signed in.
// The owner ticks the days customers can book and picks the times: written hours are only read in English, and ticks work the same in all ten languages and never guess a time.
//   * No day ticked: no booking page (and one made earlier is turned off).
//   * The ticked days and times are the business's opening hours, so the chat page and the bookings agree.
// The words other than English are a first draft: a native speaker should read them.

const pagesVoice = require("./pages-voice.js");

const DAYS = Object.freeze(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]);
const LENGTHS = Object.freeze([15, 30, 45, 60, 90, 120]);
const PAGE_TITLE = "Book a time"; // shown to a visitor in their own language (public-pages.js)
const TIMES = Object.freeze(Array.from({ length: 35 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`)); // 06:00 to 23:00

const WORDS = Object.freeze({
  en: { section: "Online booking", hint: "Tick the days customers can book. Leave them all empty if you do not want a booking page.", from: "From", until: "Until", length: "How long is one appointment?", minutes: "minutes", link: "Your booking page, to share with customers:", page: "Book a time", checkTimes: "Check the times: the closing time must be after the opening time." },
  es: { section: "Reservas en línea", hint: "Marque los días en que sus clientes pueden reservar. Déjelos vacíos si no quiere una página de reservas.", from: "Desde", until: "Hasta", length: "¿Cuánto dura una cita?", minutes: "minutos", link: "Su página de reservas, para compartir con sus clientes:", page: "Reservar una hora", checkTimes: "Revise las horas: la de cierre debe ser después de la de apertura." },
  fr: { section: "Réservation en ligne", hint: "Cochez les jours où vos clients peuvent réserver. Laissez tout vide si vous ne voulez pas de page de réservation.", from: "De", until: "À", length: "Combien de temps dure un rendez-vous ?", minutes: "minutes", link: "Votre page de réservation, à partager avec vos clients :", page: "Prendre rendez-vous", checkTimes: "Vérifiez les heures : la fermeture doit être après l'ouverture." },
  pt: { section: "Marcações online", hint: "Marque os dias em que os clientes podem marcar. Deixe tudo vazio se não quiser uma página de marcações.", from: "Das", until: "Até", length: "Quanto tempo dura uma marcação?", minutes: "minutos", link: "A sua página de marcações, para partilhar com os clientes:", page: "Marcar uma hora", checkTimes: "Verifique as horas: o fecho tem de ser depois da abertura." },
  sw: { section: "Kuweka miadi mtandaoni", hint: "Weka alama kwenye siku ambazo wateja wanaweza kuweka miadi. Acha zote tupu ikiwa hutaki ukurasa wa miadi.", from: "Kuanzia", until: "Hadi", length: "Miadi moja inachukua muda gani?", minutes: "dakika", link: "Ukurasa wako wa miadi, wa kuwatumia wateja:", page: "Weka miadi", checkTimes: "Angalia saa: saa ya kufunga lazima iwe baada ya saa ya kufungua." },
  ha: { section: "Ɗaukar alƙawari ta intanet", hint: "Yi alama a ranakun da abokan ciniki za su iya ɗaukar alƙawari. Bar su duka babu alama idan ba ka son shafin alƙawari.", from: "Daga", until: "Zuwa", length: "Alƙawari ɗaya yana ɗaukar tsawon nawa?", minutes: "mintuna", link: "Shafin alƙawarinka, domin ka aika wa abokan ciniki:", page: "Ɗauki alƙawari", checkTimes: "Duba lokutan: lokacin rufewa dole ya kasance bayan lokacin buɗewa." },
  ar: { section: "الحجز عبر الإنترنت", hint: "ضع علامة على الأيام التي يمكن للزبائن الحجز فيها. اتركها كلها فارغة إن لم ترد صفحة حجز.", from: "من", until: "إلى", length: "كم يستغرق الموعد الواحد؟", minutes: "دقيقة", link: "صفحة الحجز الخاصة بك، لمشاركتها مع زبائنك:", page: "احجز موعدًا", checkTimes: "تحقق من الأوقات: يجب أن يكون وقت الإغلاق بعد وقت الفتح." },
  am: { section: "በኢንተርኔት ቀጠሮ መያዝ", hint: "ደንበኞች ቀጠሮ መያዝ የሚችሉባቸውን ቀናት ምልክት ያድርጉ። የቀጠሮ ገጽ ካልፈለጉ ሁሉንም ባዶ ይተዉት።", from: "ከ", until: "እስከ", length: "አንድ ቀጠሮ ምን ያህል ጊዜ ይወስዳል?", minutes: "ደቂቃ", link: "ለደንበኞችዎ የሚያጋሩት የቀጠሮ ገጽዎ፦", page: "ቀጠሮ ይያዙ", checkTimes: "ሰዓቶቹን ያረጋግጡ፦ የመዝጊያ ሰዓት ከመክፈቻ ሰዓት በኋላ መሆን አለበት።" },
  yo: { section: "Ṣíṣe àdéhùn lórí ayélujára", hint: "Fi àmì sí àwọn ọjọ́ tí àwọn oníbàárà lè ṣe àdéhùn. Fi gbogbo rẹ̀ sílẹ̀ lófo bí o kò bá fẹ́ ojú-ìwé àdéhùn.", from: "Láti", until: "Títí di", length: "Báwo ni àdéhùn kan ṣe máa ń pẹ́ tó?", minutes: "ìṣẹ́jú", link: "Ojú-ìwé àdéhùn rẹ, láti pín fún àwọn oníbàárà:", page: "Ṣe àdéhùn", checkTimes: "Yẹ àwọn àkókò wò: àkókò ìtìpa gbọ́dọ̀ wà lẹ́yìn àkókò ṣíṣí." },
  ig: { section: "Idebe oge n'ịntanetị", hint: "Kanye akara n'ụbọchị ndị ahịa nwere ike idebe oge. Hapụ ha niile ma ọ bụrụ na ịchọghị ibe ndebe oge.", from: "Site na", until: "Ruo", length: "Ogologo oge ole ka otu oge ndebe na-ewe?", minutes: "nkeji", link: "Ibe ndebe oge gị, ka gị na ndị ahịa kerịta:", page: "Debe oge", checkTimes: "Lelee oge ndị ahụ: oge mmechi ga-adịrịrị n'azụ oge mmeghe." }
});

const locale = lang => (lang === "ar" ? "ar-u-nu-latn" : lang);
// 4 January 2027 is a Monday
const dayName = (lang, index) => new Intl.DateTimeFormat(locale(lang), { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2027, 0, 4 + index, 12)));
function timeName(lang, time) {
  if (lang !== "en") return time;
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

// the form -> { days, open, close, minutes } or null (no day ticked); bad: true when the times cannot be used
function readBooking(form) {
  const days = DAYS.filter(day => form.getAll("day").includes(day));
  const open = TIMES.includes(form.get("open")) ? form.get("open") : "09:00";
  const close = TIMES.includes(form.get("close")) ? form.get("close") : "17:00";
  const minutes = LENGTHS.includes(Number(form.get("appt"))) ? Number(form.get("appt")) : 30;
  if (!days.length) return { booking: null, bad: false };
  return { booking: { days, open, close, minutes }, bad: close <= open };
}

// the form's booking section, filled with what was chosen before
function fields(lang, booking = null, { heading = true } = {}) {
  const w = WORDS[lang];
  const chosen = booking || { days: [], open: "09:00", close: "17:00", minutes: 30 };
  const options = (list, value, label) => list.map(item => `<option value="${item}"${item === value ? " selected" : ""}>${label(item)}</option>`).join("");
  const select = (name, title, list, value, label) => `<label for="${name}">${title}</label><select id="${name}" name="${name}" style="box-sizing:border-box;width:100%;font:inherit;padding:.6rem;border-radius:8px">${options(list, value, label)}</select>`;
  return `${heading ? `<h2>${w.section}</h2>` : ""}<p><small>${w.hint}</small></p>`
    + DAYS.map((day, index) => `<label class="pick"><input type="checkbox" name="day" value="${day}"${chosen.days.includes(day) ? " checked" : ""}><span>${dayName(lang, index)}</span></label>`).join("")
    + select("open", w.from, TIMES, chosen.open, time => timeName(lang, time))
    + select("close", w.until, TIMES, chosen.close, time => timeName(lang, time))
    + select("appt", w.length, LENGTHS, chosen.minutes, n => `${n} ${w.minutes}`);
}

// The workspace with the booking page as the owner chose it. slug: the page made before, if any -> { editable, slug } ("" when there is no booking page).
function sync(editable, booking, { slug = "", zone = "", lang = "en", today = "" } = {}) {
  const pages = editable.pages || [];
  const mine = slug ? pages.find(page => page.slug === slug) : null;
  if (!booking) return mine ? { editable: { ...editable, pages: pages.map(page => (page.slug === slug ? { ...page, status: "off" } : page)) }, slug } : { editable, slug: "" };
  const hours = booking.days.map(day => ({ day, open: booking.open, close: booking.close }));
  if (mine) return { editable: { ...editable, hours, pages: pages.map(page => (page.slug === slug ? { ...page, status: "on", minutes: booking.minutes, zone, lang } : page)) }, slug };
  if (pages.length >= pagesVoice.MAX_PAGES) return { editable: { ...editable, hours }, slug: "" };
  const made = pagesVoice.newSlug(PAGE_TITLE, new Set(pages.map(page => page.slug)));
  const page = { slug: made, kind: "booking", title: PAGE_TITLE, headline: PAGE_TITLE, body: "Pick a time that suits you.", button: "Book this time", fields: "", status: "on", askConsent: "yes", minutes: booking.minutes, daysAhead: 14, zone, createdOn: today, lang };
  return { editable: { ...editable, hours, pages: [...pages, page] }, slug: made };
}

module.exports = Object.freeze({ DAYS, LENGTHS, TIMES, PAGE_TITLE, WORDS, readBooking, fields, sync, dayName, timeName });
