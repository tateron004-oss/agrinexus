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

function businessWritingRequest(text) {
  const said = String(text || "").trim();
  if (!said || said.length > 600 || NOT_OURS.test(said)) return null;
  if (PROPOSAL.test(said)) return { kind: "proposal" };
  if (PROCEDURE.test(said)) return { kind: "procedure" };
  if (BUDGET.test(said) && BUSINESS_WORDS.test(said)) return { kind: "budget" };
  return null;
}

const COMMON = "You are Kyro, writing a document the person will use. Write the document itself only: no greeting, no comment before or after. The first line is the title. Put each heading on its own line and use short numbered or dashed lines. Use only the facts the person gave. For anything you do not know, leave a blank in square brackets, such as [Your organization], [name], [date] or [amount]. Never invent names, prices, figures, dates, partners or results. Keep it under 700 words, in plain language. ";
const OUTLINES = Object.freeze({
  proposal: "This is a proposal. Headings: To, From and Date; Summary; The need; What we propose; Who it serves; Timeline; Budget (each cost on its own line with [amount] unless the person gave it, then a total line); What success looks like and how we will measure it; Who we are; Next step.",
  procedure: "This is a written procedure for staff. Headings: Purpose; Who does it and when; What you need; Steps (numbered, one action each, in the order they are done); Safety and checks; If something goes wrong; Approved by [name], [date].",
  budget: "This is a business budget worksheet. Headings: Period; Money coming in (one line for each source); One-time costs; Regular costs; Totals (money coming in, money going out, money left, and how to work each one out); Three things to watch. Every figure the person did not give is [amount]. Do not estimate figures and do not give tax, legal or investment advice."
});
const TITLES = Object.freeze({ proposal: "Proposal", procedure: "Procedure", budget: "Budget" });

// The title: the first line of what was written when it reads like one, else the kind of document.
function titleOf(body, kind) {
  const first = String(body).split("\n").map(line => line.replace(/^[#*\s]+|[*\s]+$/g, "").trim()).find(Boolean) || "";
  return first.length >= 4 && first.length <= 100 && !/[:\[]\s*$/.test(first) ? first : TITLES[kind];
}

// One tool-less model call; null when there is no model, it fails, or it returns next to nothing (the request then takes the ordinary path).
async function writeBusinessDocument({ request, text, model, command, profile }) {
  if (!request || typeof model?.respond !== "function") return null;
  const reply = await model.respond({ goal: String(text || ""), instructions: COMMON + OUTLINES[request.kind], maxOutputTokens: 1800,
    interactionProfile: profile, tenantId: command?.tenantId, conversationHistory: [], memories: [], capabilities: [] }).catch(() => null);
  const body = typeof reply === "string" ? reply.replace(/^```[a-z]*\n?|\n?```$/g, "").replace(/\*\*/g, "").replace(/^#{1,6}\s*/gm, "").trim() : "";
  if (body.length < 200) return null;
  return { kind: request.kind, title: titleOf(body, request.kind), content: body.slice(0, 12000) };
}

module.exports = Object.freeze({ businessWritingRequest, writeBusinessDocument, OUTLINES });
