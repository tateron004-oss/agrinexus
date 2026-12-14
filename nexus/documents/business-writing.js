"use strict";

// "Write a proposal to the county workforce board", "write a procedure for opening my bakery", "make a budget for my food truck": a business document written to a proper outline and saved as a
// Word file. Before this (live voice check, 13 December 2026) a proposal was saved as a plain text file, a procedure was only talked about, and a business budget opened the personal money
// interview. English only: other languages keep the path they had. public/app.js (KYRO_BUSINESS_WRITING) must claim the same sentences when they are said aloud.

const LEAD = String.raw`^(?:please\s+)?(?:(?:hey\s+)?(?:kyro|nexus)[,.]?\s+)?(?:(?:can|could|would|will) you\s+(?:please\s+)?)?(?:(?:i )?(?:want|need|would like|'d like) (?:you )?to\s+)?(?:help me\s+(?:to\s+)?)?(?:(?:write|create|make|draft|prepare|put together|type up|build|generate|compose)\s+(?:me\s+)?|(?:i )?(?:need|want)\s+)(?:(?:a|an|my|our|the|some)\s+)?`;
// up to three describing words before the noun, but never words that turn it into something else ("an appointment for a procedure")
const BETWEEN = String.raw`(?:(?!(?:appointment|booking|time|date|for|about|of|to|call|reminder|note|list|checklist)\b)[a-z'-]+\s+){0,3}?`;
const PROPOSAL = new RegExp(`${LEAD}${BETWEEN}proposal\\b`, "i");
const PROCEDURE = new RegExp(`${LEAD}${BETWEEN}(?:standard operating procedures?|operating procedures?|operations? manual|procedures?|sop)\\b`, "i");
const BUDGET = new RegExp(`${LEAD}${BETWEEN}budget\\b`, "i");
// a budget is a business document only when it is for a business or a piece of work; "a budget for my family" stays the personal money interview
const BUSINESS_WORDS = /\b(?:business|company|shop|store|farm|truck|bakery|salon|barbershop|restaurant|cafe|café|stall|kiosk|church|ministry|nonprofit|non-profit|organi[sz]ation|team|club|daycare|program(?:me)?|project|event|school|association|cooperative|co-op|start-?up|clinic)\b/i;
const NOT_OURS = /\b(?:template|example|sample|sponsorship|marriage|wedding|resume|résumé|cv|business plan)\b|\bas a (?:csv|spreadsheet)\b|^\s*(?:how|what|why|when|which|should|is|are|does|do|can i|send)\b/i;

// EVERYDAY PAPERWORK (live voice check, 13 December 2026): of six ordinary requests none came out right. An invoice and a quote waited for a yes with nothing to see, a receipt and a late-payment
// letter were refused for lack of a business workspace, a price list asked for the items the person had just said, and a reply to a customer made up why the order was late. Each is now written
// from what was said and saved as a Word file, workspace or not.
const PAPER_LEAD = LEAD.replace("(?:write|create|make|draft|prepare|put together|type up|build|generate|compose)", "(?:write|create|make|draft|prepare|put together|type up|build|generate|compose|give|get|do)");
const PAPER = Object.freeze([
  ["collection", new RegExp(`${PAPER_LEAD}${BETWEEN}(?:(?:late[- ]payment|overdue(?: payment| invoice)?|past[- ]due|collections?)\\s+(?:letter|notice|reminder|message)|payment reminder (?:letter|notice|message)|(?:letter|message|notice) to [^.?!]{1,60}?\\b(?:who (?:still )?(?:owes?|has not paid|hasn't paid)|about (?:the |their |his |her )?(?:late|overdue|unpaid) payment))`, "i")],
  ["reply", new RegExp(`${PAPER_LEAD}(?:(?:polite|professional|short|kind|friendly|nice)\\s+){0,2}(?:(?:reply|response|answer|apology(?: letter| message)?)\\s+(?:back )?to\\s+(?:a|an|my|the|this|our)\\s+(?:(?:unhappy|angry|upset|bad|negative)\\s+)?(?:customer|client|complaint|review|guest)\\b)`, "i")],
  ["invoice", new RegExp(`${PAPER_LEAD}${BETWEEN}invoice\\b`, "i")],
  ["receipt", new RegExp(`${PAPER_LEAD}${BETWEEN}receipt\\b`, "i")],
  ["pricelist", new RegExp(`${PAPER_LEAD}${BETWEEN}(?:price (?:list|sheet)|rate (?:card|sheet)|list of (?:my |our )?prices)\\b`, "i")],
  ["quote", new RegExp(`${PAPER_LEAD}${BETWEEN}(?:quote|quotation|estimate)\\b(?=[^?]*(?:\\bfor\\b|\\$|\\d|\\bdollars?\\b|\\blabou?r\\b))(?!\\s+(?:about|from|on the))`, "i")]
]);
// (a caterer quotes a wedding, so the paperwork has its own, shorter list; anything that is to be sent to someone keeps the sending path)
const NOT_PAPER = /\b(?:template|example|sample|inspirational|motivational|bible|famous|of the day)\b|\bas a (?:csv|spreadsheet)\b|^\s*(?:how|what|why|when|which|should|is|are|does|do|can i|send)\b|\b(?:send|e-?mail|text) (?:it|this|them|him|her)\b|\band (?:send|e-?mail)\b/i;

function businessWritingRequest(text) {
  const said = String(text || "").trim();
  if (!said || said.length > 600) return null;
  if (!NOT_PAPER.test(said)) for (const [kind, pattern] of PAPER) if (pattern.test(said)) return { kind, paperwork: true };
  if (NOT_OURS.test(said)) return null;
  if (PROPOSAL.test(said)) return { kind: "proposal" };
  if (PROCEDURE.test(said)) return { kind: "procedure" };
  if (BUDGET.test(said) && BUSINESS_WORDS.test(said)) return { kind: "budget" };
  return null;
}

const COMMON = "You are Kyro, writing a document the person will use. Write the document itself only: no greeting, no comment before or after. The first line is the title. Put each heading on its own line and use short numbered or dashed lines. Use only the facts the person gave. For anything you do not know, leave a blank in square brackets, such as [Your organization], [name], [date] or [amount]. Never invent names, prices, figures, dates, partners or results. Keep it under 700 words, in plain language. ";
const OUTLINES = Object.freeze({
  proposal: "This is a proposal. Headings: To, From and Date; Summary; The need; What we propose; Who it serves; Timeline; Budget (each cost on its own line with [amount] unless the person gave it, then a total line); What success looks like and how we will measure it; Who we are; Next step.",
  procedure: "This is a written procedure for staff. Headings: Purpose; Who does it and when; What you need; Steps (numbered, one action each, in the order they are done); Safety and checks; If something goes wrong; Approved by [name], [date].",
  budget: "This is a business budget worksheet. Headings: Period; Money coming in (one line for each source); One-time costs; Regular costs; Totals (money coming in, money going out, money left, and how to work each one out); Three things to watch. Every figure the person did not give is [amount]. Do not estimate figures and do not give tax, legal or investment advice.",
  invoice: "This is an invoice. Lines: From; Bill to; Invoice number [number]; Date [date]; Items (one line each: how many, what, price each, line total); Total due; How to pay; Due by [date]. Work out line totals and the total from the figures the person gave, and check the adding. Keep it short.",
  quote: "This is a price quote. Lines: From; To; Date [date]; The work or items with the price of each; Total; What is included; Price good until [date]; How to accept. Work out the total from the figures the person gave, and check the adding. Keep it short.",
  receipt: "This is a receipt. Lines only: Receipt number [number]; Date [date]; Received from; Amount; For; Paid by [cash, card or other]; Received by [name]. Very short.",
  pricelist: "This is a price list to show customers. A title, then one line for each item with exactly the price the person gave. Add no items and no prices of your own. End with [opening hours] and [phone or contact]. Very short.",
  collection: "This is a polite, firm letter asking for a late payment. Lines: Date [date]; Dear the person's name; what is owed and for what [work or goods]; ask for payment by [date]; how to pay; an offer to talk if there is a problem; sign off with [your name]. No threats, no fees or legal claims the person did not mention.",
  reply: "This is a short reply to a customer, ready to copy. Greet them, acknowledge what went wrong in the words the person used, apologise, say what happens next with [what you will do] unless the person said, and sign off with [your name]. Never give a reason for what happened and never promise a refund, discount or date unless the person said it."
});
const TITLES = Object.freeze({ proposal: "Proposal", procedure: "Procedure", budget: "Budget", invoice: "Invoice", quote: "Quote", receipt: "Receipt", pricelist: "Price list", collection: "Payment reminder", reply: "Reply to a customer" });
// a receipt or a reply is short when it is right
const SHORTEST = Object.freeze({ proposal: 200, procedure: 200, budget: 200 });

// The title: the first line of what was written when it reads like one, else the kind of document.
function titleOf(body, kind) {
  const first = String(body).split("\n").map(line => line.replace(/^[#*\s]+|[*\s]+$/g, "").trim()).find(Boolean) || "";
  return first.length >= 4 && first.length <= 100 && !/[:\[]\s*$/.test(first) ? first : TITLES[kind];
}

// The language the document is written in: one named in the request ("... in Spanish") or, without one, the person's own language.
const LANGUAGE_NAMES = Object.freeze({ es: "Spanish", fr: "French", pt: "Portuguese", sw: "Kiswahili", ar: "Arabic", ha: "Hausa", am: "Amharic (in Ge'ez script)", yo: "Yoruba (with its tone marks)", ig: "Igbo (with its dots and tone marks)" });
function documentLanguage(text, locale) {
  const named = /\bin (spanish|french|portuguese|kiswahili|swahili|arabic|hausa|amharic|yoruba|igbo|english)\b[.!?\s]*$/i.exec(String(text || ""));
  if (named) return Object.values(LANGUAGE_NAMES).find(name => name.toLowerCase().startsWith(named[1].toLowerCase() === "swahili" ? "kiswahili" : named[1].toLowerCase())) || "";
  return LANGUAGE_NAMES[String(locale || "").toLowerCase().split(/[-_]/)[0]] || "";
}

// One tool-less model call; null when there is no model, it fails, or it returns next to nothing (the request then takes the ordinary path).
async function writeBusinessDocument({ request, text, model, command, profile }) {
  const language = documentLanguage(command?.spokenEnglish || text, command?.locale);
  const inLanguage = language ? ` Write the whole document, the title and every heading included, in ${language}, and the blanks in [brackets] in ${language} too.` : "";
  if (!request || typeof model?.respond !== "function") return null;
  const reply = await model.respond({ goal: String(text || ""), instructions: COMMON + OUTLINES[request.kind] + inLanguage, maxOutputTokens: language ? 2600 : 1800,
    interactionProfile: profile, tenantId: command?.tenantId, conversationHistory: [], memories: [], capabilities: [] }).catch(() => null);
  const body = typeof reply === "string" ? reply.replace(/^```[a-z]*\n?|\n?```$/g, "").replace(/\*\*/g, "").replace(/^#{1,6}\s*/gm, "").trim() : "";
  if (body.length < (language ? 40 : (SHORTEST[request.kind] || 60)) || (request.paperwork && /^(?:i (?:can|cannot|can't|need|am)|sorry|what |which )/i.test(body))) return null;
  return { kind: request.kind, title: titleOf(body, request.kind), content: body.slice(0, 12000) };
}

module.exports = Object.freeze({ businessWritingRequest, writeBusinessDocument, documentLanguage, OUTLINES });
