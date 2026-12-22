"use strict";
// "Find work with my skills" BY VOICE as a signed-in test account, in all ten languages (22 Dec 2026; nexus/knowledge/career-path.js, PRs #1360-#1366): after the Google search link, an account whose country is one of the
// ones with a checked government job service also gets that service's own link, named in the account's language ("Egypt: government employment service (labour.gov.eg)"). A guest has no country, so this needs an account.
//
// The country is the test account's own (set when it was registered), so tell the case which one it is: KYRO_TEST_COUNTRY="Egypt" (the name as it appears on the account; nothing is read from the account itself).
// With it set, each case also expects the exact link name in that language (taken from career-path.js, so it cannot drift from the app); with it unset, the case checks only the parts every account gets. The links are buttons on the
// screen. Nothing is saved, bought or sent (read-only), but each case is a spoken turn, which costs OpenAI voice time: a short run is
//   node scripts/live-voice-suite/run.js --only kl-career-country-en,kl-career-country-fr,kl-career-country-ar,kl-career-country-sw,kl-career-country-am
// (the phrases below were each checked against skillsWorkRequest in public/kyro-koachlearn-courses.js; speech-to-text may still mishear Hausa, Yoruba, Igbo or Amharic, which the rig reports as a warning).
const careerPath = require("../../../nexus/knowledge/career-path.js");

const country = String(process.env.KYRO_TEST_COUNTRY || "").trim();
const escape = text => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SAYS = Object.freeze({
  en: "Find work with my skills.",
  es: "Busca trabajo con mis habilidades.",
  fr: "Trouve du travail avec mes compétences.",
  pt: "Procure trabalho com minhas habilidades.",
  ar: "ابحث عن عمل بمهاراتي.",
  sw: "Tafuta kazi kwa ujuzi wangu.",
  ha: "Nemo aiki da fasahata.",
  yo: "Wa iṣẹ pẹlu ọgbọn mi.",
  ig: "Chọta ọrụ site na nka m.",
  am: "በክህሎቴ ሥራ ፈልግልኝ።"
});

// the account's own country link in this language, when it has one beyond the search links (otherwise there is nothing extra to expect)
function countryButtons(lang) {
  if (!country) return [];
  const searchOnly = careerPath.jobLinks({ country: "", lang }).length;
  const links = careerPath.jobLinks({ country, lang });
  return links.length > searchOnly ? [escape(links[links.length - 1].name)] : [];
}

module.exports = Object.freeze(Object.keys(SAYS).map(lang => {
  const head = String(careerPath.textFor(lang, "jobsHead") || "").split(/[.։።。]/)[0].trim();
  const buttons = countryButtons(lang);
  return {
    id: `kl-career-country-${lang}`, area: "career", needs: "account", ...(lang === "en" ? {} : { lang }), say: SAYS[lang], timeoutMs: 60000,
    expect: { screen: ["list", "text"], ...(head ? { text: escape(head) } : {}), ...(buttons.length ? { buttons } : {}), notText: "I cannot find|not sure what you|guarantee|garantizamos|garantit" }
  };
}));
