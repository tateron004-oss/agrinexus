"use strict";

// The first-group countries for Build My Business (owner, 29 November 2026: "start with our koachlearn groups first"): the United States, Kenya, Nigeria, Ghana, Ethiopia, Tanzania, South Africa, Mexico, Colombia and the
// Dominican Republic. Each pack holds only what was read on official pages, with those pages and the date. Any other country can still be built for: Kyro then says it has no checked facts for it.
//
//   placeFrom(text) -> { country: "ke" | ... | "other" | null, state: "CA" | null }     which country (and U.S. state) the words name
//   packFor(code) -> the pack | null
const { stateFromText } = require("../../../knowledge/state-entities.js");

const PACKS = Object.freeze({
  us: require("./us.js"), ke: require("./ke.js"), ng: require("./ng.js"), gh: require("./gh.js"), et: require("./et.js"),
  tz: require("./tz.js"), za: require("./za.js"), mx: require("./mx.js"), co: require("./co.js"), do: require("./do.js")
});

const flat = text => String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ");

// the country's own names in Kyro's languages, then its larger cities
const NAMES = Object.freeze({
  ke: /\b(?:kenya|kenia|kenyan|nairobi|mombasa|kisumu|nakuru|eldoret|thika)\b|كينيا|ኬንያ/,
  ng: /\b(?:nigeria|nijeriya|naijiria|naija|lagos|abuja|kano|ibadan|port harcourt|enugu|kaduna|benin city|onitsha|owerri|abeokuta|ilorin)\b|نيجيريا|ናይጄሪያ/,
  gh: /\b(?:ghana|gana|accra|kumasi|tamale|takoradi|cape coast)\b|غانا|ጋና/,
  et: /\b(?:ethiopia|etiopia|ethiopie|uhabeshi|addis ababa|addis abeba|addis|dire dawa|mekelle|hawassa|bahir dar)\b|ኢትዮጵያ|አዲስ አበባ|اثيوبيا|إثيوبيا/,
  tz: /\b(?:tanzania|tanzanie|dar es salaam|dodoma|arusha|mwanza|mbeya|zanzibar|morogoro)\b|تنزانيا|ታንዛኒያ/,
  za: /\b(?:south africa|sudafrica|afrique du sud|africa do sul|afrika kusini|afirka ta kudu|johannesburg|joburg|cape town|durban|pretoria|soweto|gqeberha|port elizabeth|bloemfontein|polokwane)\b|جنوب أفريقيا|جنوب افريقيا|ደቡብ አፍሪካ/,
  mx: /\b(?:mexico|mexique|meksiko|cdmx|guadalajara|monterrey|puebla|tijuana|merida|queretaro|oaxaca)\b|المكسيك|ሜክሲኮ/,
  co: /\b(?:colombia|colombie|kolombia|bogota|medellin|barranquilla|cartagena|bucaramanga|cali, colombia)\b|كولومبيا|ኮሎምቢያ/,
  do: /\b(?:dominican republic|republica dominicana|republique dominicaine|dominicana|santo domingo|punta cana|la romana|santiago de los caballeros)\b|الدومينيكان|ዶሚኒካን/
});
const UNITED_STATES = /\b(?:united states(?: of america)?|the states|u\.?s\.?a\.?|u\.s\.|in the us|america|estados unidos|eeuu|ee\.uu|etats[- ]unis|marekani|amurka|amerika)(?![a-z])|أمريكا|امريكا|الولايات المتحدة|አሜሪካ/;

function placeFrom(text) {
  const raw = String(text || "");
  const value = flat(raw);
  // a U.S. state first: "New Mexico" is a state, not Mexico
  const state = stateFromText(raw);
  if (state) return { country: "us", state };
  for (const [code, pattern] of Object.entries(NAMES)) if (pattern.test(value) || pattern.test(raw)) return { country: code, state: null };
  if (UNITED_STATES.test(value) || UNITED_STATES.test(raw) || /\bUS\b/.test(raw)) return { country: "us", state: null };
  return { country: null, state: null };
}

const packFor = code => PACKS[code] || null;

module.exports = Object.freeze({ PACKS, placeFrom, packFor });
