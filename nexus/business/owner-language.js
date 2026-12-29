"use strict";

// A business owner who works in another language. The records, bookings, campaigns, quotes and invoices are run by rules that read English, so "who owes me money" said in Spanish, Hausa or Amharic did nothing
// (found making the Kyro for Business video, 28 December 2026). The request is put into one English command first, keeping the owner's own words for anything that is written, sent or named; the reply is put back into their language.

const dispatch = require("./voice-dispatch.js");
const { handoutRequest } = require("../knowledge/handout-templates.js");

const INSTRUCTIONS = "A small business owner wrote this in another language (it may be Swahili, Hausa, Amharic, Yoruba, Igbo, Arabic or any other). Work out what they want done, then answer with ONE line of plain English, or exactly NO if it is not about running their business.\n"
  + "Pick the one form that matches and fill each <...> from THEIR message:\n"
  + "create a booking page called <page name>\n"
  + "what appointments do I have this week\n"
  + "create an email campaign called <campaign name> saying <message>   (only when they ask to create one and give the message)\n"
  + "send the <campaign name> campaign   (when they ask to send a campaign, with no new message: their word for send, such as tuma, aika, zipu, fi ránṣẹ́, ላክ or أرسل, is not create; a campaign may be called kampeni, kamfen, mkpọsa, ìpolongo, ዘመቻ or حملة)\n"
  + "<customer> asked for a quote for <thing>   (also: a customer asked the price or an estimate; Swahili nukuu, Hausa ƙiyasin farashi, Yoruba ìdíyelé, Igbo ọnụahịa and Amharic የዋጋ ግምት all mean this; Yoruba \"NAME béèrè ìdíyelé fún THING\" means \"NAME asked for a quote for THING\")\n"
  + "create an invoice for <customer> for <amount> dollars for <thing>\n"
  + "who owes me money   (also: who has not paid, who has my debt; in Hausa \"wa ke bin bashina\" means exactly this)\n"
  + "add a customer named <customer>\n"
  + "make a flyer for <what it is about>\n"
  + "write a Facebook post for <what it is about>   (only when they ask for a flyer or a post to be made; it is never a campaign)\n"
  + "Any other business request: the same thing in plain English.\n"
  + "<page name>, <campaign name> and <message> are copied exactly as written, in their own letters, never translated: a campaign named in Arabic or Amharic stays in Arabic or Amharic letters. <customer> is the name of a person written in their message, very often its first word: put that name in and never leave it out. Keep every person's name, number, amount, date, time and phone number. Do not answer or carry out the request.";

// A translation that brought in a name or a number the owner never said, or left a <blank>, is not used.
const ENGLISH_WORDS = /^(?:Facebook|Instagram|WhatsApp|TikTok|LinkedIn|Twitter|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|I|Create|Send|Who|What|Make|Write|Add|Show|List|Record|Log|Book|Set|How|Do|Can|Please|Remind|Cancel|Delete|Mark)$/;
function faithful(english, said) {
  if (/[<>]/.test(english)) return false;
  const source = said.toLowerCase().normalize("NFD").replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660));
  // (in Arabic or Amharic letters a person's name is rightly respelled, so only the numbers can be checked there)
  const names = english.match(/[\p{Script=Arabic}\p{Script=Ethiopic}]/u.test(said) ? /\d+/g : /(?<![\p{L}\p{M}])\p{Lu}[\p{L}\p{M}]+|\d+/gu) || [];
  return names.every(word => ENGLISH_WORDS.test(word) || source.includes(word.toLowerCase().normalize("NFD")));
}

// "send the حملة X campaign": the word for campaign in their language is not part of its name. A name the owner did not write (a translated one) sends nothing: it is asked for again.
const CAMPAIGN_WORD = /^(?:(?:the|campaign|kampeni(?: ya)?|kamfen(?: ɗin)?|mkpọsa|ìpolongo|ዘመቻ|الحملة|حملة)(?:\s+|$))+/iu;
const AFTER_CAMPAIGN_WORD = /(?:kampeni(?: ya)?|kamfen(?: ɗin)?|mkpọsa|ìpolongo|campaña|campagne|campanha|الحملة|حملة)\s+(.+?)(?:\s+ránṣẹ́)?$/iu;
function namedSend(english, said) {
  const match = /^send the (.+?) campaign$/i.exec(english);
  if (!match) return english;
  const name = match[1].replace(/^["“«']+|["”»']+$/g, "").replace(CAMPAIGN_WORD, "").trim();
  if (name && said.toLowerCase().normalize("NFD").includes(name.toLowerCase().normalize("NFD"))) return `send the ${name} campaign`;
  // (the model lost the name: it is what they wrote after their word for campaign)
  const written = AFTER_CAMPAIGN_WORD.exec(said.replace(/[.!?؟።]+$/u, ""))?.[1];
  return written ? `send the ${written} campaign` : "";
}

// { english } when the business rules should run it; { handout } (the English sentence) for a flyer or a post, which is still written in the owner's language; {} for anything else.
async function ownerRequestInEnglish({ model, text, tenantId }) {
  const said = String(text || "").trim();
  if (typeof model?.respond !== "function" || !said || said.length > 600) return {};
  // (a second try when the first answer brought in something they never said)
  for (let tries = 0; tries < 2; tries += 1) {
    const reply = await model.respond({ goal: said, instructions: INSTRUCTIONS, maxOutputTokens: 300, tenantId }).catch(() => null);
    const answer = typeof reply === "string" ? reply.trim().replace(/^"+|"+$/g, "").trim() : "";
    // (a closing full stop is dropped, except the one that ends the owner's own message)
    let command = / saying /i.test(answer) ? answer : answer.replace(/[.。።]$/, "");
    if (!answer || /^no\b\.?$/i.test(answer)) return {};
    // ("the customer Sam asked ..." is read by the rules as "Sam asked ...")
    command = command.replace(/^(?:the )?customer (?=\p{Lu})/u, "").replace(/^The customer (?=\p{Lu})/u, "");
    const intent = dispatch.classify(command);
    if (intent === "generateMarketing" || handoutRequest(command)) return { handout: command };
    const english = namedSend(command, said);
    if (english && faithful(english, said)) return dispatch.classify(english) ? { english } : {};
  }
  return {};
}

const LANGUAGE_NAMES = Object.freeze({ es: "Spanish", fr: "French", pt: "Portuguese", sw: "Swahili", ha: "Hausa", ar: "Arabic", am: "Amharic", yo: "Yoruba", ig: "Igbo" });

// The words of a flyer or a post, in the owner's own language: a headline and a few short lines, from the facts in their request and nothing else. null when the model gives nothing usable.
async function ownerHandout({ model, text, locale, tenantId }) {
  const language = LANGUAGE_NAMES[String(locale || "").slice(0, 2).toLowerCase()];
  if (typeof model?.respond !== "function" || !language) return null;
  const instructions = `A small business owner asks for a flyer, post or similar. Write it in ${language} only. The first line is a short headline. Then a few short lines with the facts they gave: what, price, days, place, how to reach them. `
    + "Use ONLY facts in their message: never add a price, date, place, promise or hashtag they did not give, and leave no [brackets]. Plain text, no markdown. Output only the flyer or post itself.";
  const reply = await model.respond({ goal: String(text || "").slice(0, 600), instructions, maxOutputTokens: 700, tenantId }).catch(() => null);
  const lines = String(typeof reply === "string" ? reply : "").replace(/[*#]{2,}|^#+\s*/gm, "").split("\n").map(line => line.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  // (in Arabic a left-to-right mark keeps the groups of a phone number in their order)
  const inOrder = line => (language === "Arabic" ? line.replace(/\+?\d[\d ()-]{5,}\d/g, "\u200E$&") : line);
  return { title: inOrder(lines[0].slice(0, 80)), content: lines.slice(1).map(inOrder).join("\n") };
}

module.exports = Object.freeze({ ownerRequestInEnglish, ownerHandout });
