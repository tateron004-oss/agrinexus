"use strict";
// Koach Learn's own sign-in and buy screens (owner, 22 December 2026: Koach Learn is in charge of the learning, the tutoring and the payments, and nobody is sent to
// Kyro who does not need to be). Those screens are pages on koachlearn.com that ask this server quietly in the background. Only those addresses may do that: a
// change sent from any other website is refused, including other names under koachlearn.com.

const SITE_ORIGINS = Object.freeze(["https://koachlearn.com", "https://www.koachlearn.com"]);
const SITE_PREFIXES = Object.freeze(["/api/koachlearn/", "/api/nexus/runtime/koachlearn/site/"]);
const RESET_PAGE = "https://koachlearn.com/courses/account.html";

// A learner who makes their own account studies and buys courses. The account cannot send messages or place calls, write health records, link other providers or
// start other payments (Koach Learn's own course purchase is checked separately and allows it).
const LEARNER_RESTRICTIONS = Object.freeze(["health-record-write", "communications-send", "external-transaction", "account-provider-link"]);
const MIN_PASSWORD = 8;

const isSitePath = pathname => SITE_PREFIXES.some(prefix => String(pathname).startsWith(prefix));
const allowedOrigins = env => SITE_ORIGINS.concat(String(env.KOACHLEARN_SITE_ORIGINS || "").split(",").map(item => item.trim()).filter(Boolean));

function refuse(res) {
  res.writeHead(403, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify({ error: "This can only be used from Koach Learn." }));
}

// -> true when the request is finished here (the browser's "may I ask?" call, or a website that may not)
function handleSiteOrigin(req, res, pathname, env = process.env) {
  if (!isSitePath(pathname)) return false;
  res.setHeader("Vary", "Origin");
  const origin = String(req.headers.origin || "");
  const allowed = allowedOrigins(env).includes(origin);
  if (allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
  if (req.method === "OPTIONS") {
    if (!allowed) { refuse(res); return true; }
    res.writeHead(204, { "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type", "access-control-max-age": "600" });
    res.end();
    return true;
  }
  // (a change needs one of our own pages; a plain read with no Origin is a health check or a person typing the address)
  if (!allowed && (origin || req.method !== "GET")) { refuse(res); return true; }
  return false;
}

// The "forgot password" email a Koach Learn learner gets: a link to press, not a long code to copy, in the language of the page they asked from.
const RESET_WORDS = Object.freeze({
  en: ["Your Koach Learn password", "Press this link to choose a new password. It works for 30 minutes.", "If you did not ask for this, do nothing."],
  es: ["Tu contraseña de Koach Learn", "Toca este enlace para elegir una contraseña nueva. Sirve durante 30 minutos.", "Si no lo pediste, no hagas nada."],
  fr: ["Votre mot de passe Koach Learn", "Appuyez sur ce lien pour choisir un nouveau mot de passe. Il est valable 30 minutes.", "Si vous n’avez rien demandé, ne faites rien."],
  pt: ["Sua senha do Koach Learn", "Toque neste link para escolher uma nova senha. Ele vale por 30 minutos.", "Se você não pediu isso, não faça nada."],
  sw: ["Nenosiri lako la Koach Learn", "Bonyeza kiungo hiki kuchagua nenosiri jipya. Kinafanya kazi kwa dakika 30.", "Kama hukuomba hili, usifanye chochote."],
  ha: ["Kalmar sirrinka ta Koach Learn", "Danna wannan mahaɗin don zaɓar sabuwar kalmar sirri. Yana aiki na minti 30.", "Idan ba kai ka nema ba, kada ka yi komai."],
  yo: ["Ọ̀rọ̀ aṣínà Koach Learn rẹ", "Tẹ ìjápọ̀ yìí láti yan ọ̀rọ̀ aṣínà tuntun. Ó ṣiṣẹ́ fún ìṣẹ́jú 30.", "Tí kì í bá ṣe ìwọ ló béèrè, má ṣe ohunkóhun."],
  ig: ["Okwuntughe Koach Learn gị", "Pịa njikọ a ka ị họrọ okwuntughe ọhụrụ. Ọ na-arụ ọrụ nkeji 30.", "Ọ bụrụ na ọ bụghị gị rịọrọ ya, emela ihe ọ bụla."],
  am: ["የKoach Learn የይለፍ ቃልዎ", "አዲስ የይለፍ ቃል ለመምረጥ ይህን አገናኝ ይጫኑ። ለ30 ደቂቃ ይሰራል።", "ይህን ካልጠየቁ ምንም አያድርጉ።"],
  ar: ["كلمة مرور Koach Learn", "اضغط على هذا الرابط لاختيار كلمة مرور جديدة. يعمل لمدة 30 دقيقة.", "إذا لم تطلب ذلك، فلا تفعل شيئًا."]
});
function resetEmail({ email, token, lang = "en" }) {
  const code = Object.prototype.hasOwnProperty.call(RESET_WORDS, lang) ? lang : "en";
  const [subject, press, ignore] = RESET_WORDS[code];
  const link = `${RESET_PAGE}#lang=${code}&reset=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
  return { subject, text: [press, "", link, "", ignore].join("\n") };
}

// The same letter for someone who pressed "Forgot password?" on Kyro's own front door: Kyro's name, and a link back to Kyro.
function kyroResetEmail({ email, token, lang = "en", page }) {
  const code = Object.prototype.hasOwnProperty.call(RESET_WORDS, lang) ? lang : "en";
  const [subject, press, ignore] = RESET_WORDS[code];
  const link = `${page}#lang=${code}&reset=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
  return { subject: subject.replace("Koach Learn", "Kyro"), text: [press, "", link, "", ignore].join("\n") };
}

module.exports = Object.freeze({ handleSiteOrigin, isSitePath, resetEmail, kyroResetEmail, SITE_ORIGINS, LEARNER_RESTRICTIONS, MIN_PASSWORD, RESET_PAGE });
