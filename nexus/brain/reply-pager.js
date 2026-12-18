"use strict";

// Long Kyro replies come one short piece at a time (the owner, 18 December 2026: everything "too long to read or understand through text or language", phone and business
// included; lessons and tests stay complete). Nothing is left out or reworded: the pieces joined together are the whole reply, and "more" brings the next one.

const { listReply } = require("../../public/kyro-koachlearn-courses.js");
const { words } = require("../knowledge/short-screens.js");
const { contentGuardReply } = require("./content-guard.js");
const { investmentGuardReply } = require("./investment-guard.js");
const { scamGuardReply } = require("./scam-guard.js");
const { readSafetyDetailed } = require("../companion/safety.js");

// A refusal or a care-and-safety answer is a warning: never in pieces.
const WARNED = [contentGuardReply, investmentGuardReply, scamGuardReply, readSafetyDetailed];
const warned = asked => Boolean(asked) && WARNED.some(read => Boolean(read(asked)));

const LONG = 450; // a reply up to this many characters is already short enough
const PIECE = 280;
const EXPIRES_MS = 10 * 60000;
const pending = new Map();

// Said whole, always: anyone in danger must not have to ask for the rest.
const SAFETY = /\b(?:911|988|999|112|116|1199)\b|\b(?:emergency services|ambulance|suicid\w*|crisis (?:line|text)|poison control|hotline|helpline)\b/i;
// What the person asked to have written: they need all of it to copy or send.
const WRITING = /\b(?:write|draft|compose|type up|translate|letter|e-?mail|resume|cv|speech|script|flyer|invoice|escrib\w*|redact\w*|carta|écri[rst]\w*|rédig\w*|lettre|escrev\w*|andika|barua)\b|اكتب|رسالة|ጻፍ|ደብዳቤ/i;

const PERIODS_INSIDE = "(?<!\\b\\p{Lu}\\.)(?<!(?:^|[:፦]\\s)\\d{1,2}\\.)(?<!\\b(?:e\\.g|i\\.e|vs|[Dd]r|[Mm]r|[Mm]rs|[Ss]t|[Nn]o)\\.)";
const SENTENCE_END = new RegExp(`${PERIODS_INSIDE}(?<=[.!?።؟])\\s+`, "u");

// The reply as pieces: lines stay lines, and no sentence is cut.
function pieces(text) {
  const parts = [];
  for (const line of String(text || "").split("\n")) {
    let first = true;
    for (const sentence of line.split(SENTENCE_END)) {
      if (!sentence.trim()) continue;
      parts.push({ text: sentence.trim(), join: first ? "\n" : " " });
      first = false;
    }
  }
  const out = [];
  for (const part of parts) {
    const last = out.length - 1;
    if (last >= 0 && out[last].length + part.text.length + 1 <= PIECE) out[last] += part.join + part.text;
    else out.push(part.text);
  }
  // (a few words are not worth another "more")
  if (out.length > 1 && out[out.length - 1].length < 90) { const tail = out.pop(); out[out.length - 1] += `\n${tail}`; }
  return out;
}

const keepWhole = ({ text, asked = "", plan = null }) => String(text || "").length <= LONG || SAFETY.test(text) || WRITING.test(asked) || warned(asked) ||
  Boolean(plan && (plan.tutor || plan.screen || plan.walkthrough || plan.longForm || plan.guardrail || plan.emergency || plan.riskTier === "high" || plan.riskTier === "critical" || /^koachlearn-(?:study|test)/.test(plan.knowledge || "")));

function piece(state) {
  const more = state.index + 1 < state.chunks.length;
  const chunk = state.chunks[state.index];
  return Object.freeze({ chunk, more, first: state.index === 0, lang: state.lang, extra: state.extra, moreLabel: words(state.lang).more,
    response: more ? `${chunk}\n${words(state.lang).moreLine}` : chunk });
}

// The first piece of a long reply, or null when the reply is to be left as it is.
function page(key, text, { lang = "en", asked = "", plan = null, extra = null } = {}) {
  if (!key || keepWhole({ text, asked, plan })) return null;
  const chunks = pieces(text);
  if (chunks.length < 2) return null;
  const state = { chunks, index: 0, lang: String(lang || "en").slice(0, 2).toLowerCase(), extra, at: Date.now() };
  pending.delete(key);
  pending.set(key, state);
  if (pending.size > 5000) pending.delete(pending.keys().next().value);
  return piece(state);
}

// The next piece, when "more" is what was said. Anything else ends the reply that was being read.
function next(key, said) {
  const state = pending.get(key);
  if (!state) return null;
  if (Date.now() - state.at > EXPIRES_MS || !listReply(String(said || "").replace(/^\s*(?:hey\s+)?kyro\b[\s,]*/i, ""))?.more) { pending.delete(key); return null; }
  state.index += 1;
  state.at = Date.now();
  const out = piece(state);
  if (!out.more) pending.delete(key);
  return out;
}

module.exports = { page, next, pieces, keepWhole, LONG, PIECE };
