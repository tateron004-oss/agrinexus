"use strict";

const { localDay, validTimeZone, DEFAULT_TIME_ZONE } = require("../brief/compose.js");
const { addDays, weekdayOf, extractDay } = require("../personal/dates.js");
const insights = require("./insights.js");
const crmVoice = require("./crm-voice.js");
const financeVoice = require("./finance-voice.js");
const programsVoice = require("./programs-voice.js");
const operationsVoice = require("./operations-voice.js");
const scheduleVoice = require("./scheduling-voice.js");
const campaignVoice = require("./campaigns-voice.js");
const pipelineVoice = require("./pipeline-voice.js");
const sequenceVoice = require("./sequences-voice.js");
const pagesVoice = require("./pages-voice.js");
const planVoice = require("./plan-voice.js");
const frontDeskSetup = require("./front-desk-setup.js");
const { normalizeSpokenText } = require("../i18n/spoken-input.js");
const automationCommands = require("../../public/kyro-automation-commands.js");
const { whenOf, parseEachPrice, parseQuantity, parseCount } = require("../farmwork/parse.js");

// Shared classify+extract+execute logic for business/nonprofit voice and
// typed commands (add a customer/donor, log an expense, create an invoice,
// track a grant, manage tasks/appointments, generate documents/plan/
// marketing drafts, read the performance dashboard).
//
// This started as inline logic in server.js's legacy `nexus_business_assistant`
// OpenAI-native tool handler (reached via real spoken voice through
// dispatchRealtimeToolCall/executeNexusOpenAiNativeTool). It was extracted
// here, unchanged in behavior, so the authoritative runtime's `business.manage`/
// `business.query` canonical tools (nexus/runtime/create-runtime.js, planned
// via nexus/brain/planner.js's completeBusinessPlan fast path) can reach the
// EXACT SAME tested logic instead of a real user's TYPED command (which goes
// through the authoritative runtime, not the legacy OpenAI-native path)
// falling through to the AI planner's free guess among an unrelated tool
// catalog and fabricating the wrong action -- confirmed live: "add a donor
// named X" typed into the app created a generic "documents.create" text file
// instead of adding a donor anywhere.
//
// Both callers inject a `businessRequest({method, pathname, body})` function
// bound to their own real backend bridge (server.js's
// authoritativeNexusRuntime.businessRequest with a resolved user, or the
// authoritative runtime's own createBusinessApi(...).handle with a resolved
// context) -- this module never constructs identity itself.

function sanitizeText(value = "", maxLength = 480) {
  return String(value || "")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

// "Green Acres Farm Supply in Kisumu" is a name and a place. A trailing " in <Capitalised place>" is cut off when there are at least two words before it ("Hope in Action" stays whole).
function withoutTrailingPlace(name = "") {
  const match = /^(.+?)\s+(?:in|at|based in|located in)\s+[A-Z][A-Za-z'-]*(?:\s+[A-Z][A-Za-z'-]*){0,2}$/.exec(String(name).trim());
  return match && match[1].trim().split(/\s+/).length >= 2 ? match[1].trim() : String(name).trim();
}

function extractBusinessName(command = "", args = {}) {
  const text = String(command || "");
  const nameMatch = text.match(/\b(?:called|named|titled)\s+["']?([^"'.,\n]{2,80})["']?/i);
  return sanitizeText(args.businessName || args.title || (nameMatch ? withoutTrailingPlace(nameMatch[1].trim()) : ""), 180);
}

// Resolves which business/nonprofit workspace a voice command like "add a
// customer named X" or "log a $50 expense" should act on. Most users only
// ever have one workspace, so defaulting to it (rather than always asking
// "which business?") keeps the common case one turn instead of two; a
// business name spoken in the command still takes priority when the user has
// more than one. Falls back to the most recently updated workspace (the list
// endpoint already orders by updated_at desc) when neither a name match nor
// a lone workspace resolves it, and always names the workspace it picked in
// the response so a wrong guess is easy to notice and correct.
async function resolveBusinessClient(businessRequest, command = "") {
  const listing = await businessRequest({ method: "GET", pathname: "/api/nexus/runtime/business/clients" });
  const clients = listing?.body?.clients || [];
  if (!clients.length) return { clients, client: null };
  const text = String(command || "").toLowerCase();
  // Found live (systemic ambiguous-match sweep): the same "first match wins"
  // bug already fixed for resolveGrant/resolveTask/resolveAppointmentIndex/
  // resolveListingIndex in this file -- Array.find picked whichever workspace
  // happened to come first in the array, not the most specific name actually
  // spoken. Two workspaces "Grace" and "Grace's Bakery" (an ordinary
  // real-world naming collision): "log a $50 expense for Grace's Bakery"
  // could silently record into the wrong, shorter-named workspace depending
  // purely on array order, corrupting both workspaces' ledgers with no error.
  // Now picks the longest (most specific) matching name; unlike its siblings,
  // a genuine tie falls back to the first tied match (the most recently
  // updated, since this list is already ordered by updated_at desc) rather
  // than refusing outright -- every one of resolveBusinessClient's ~20 call
  // sites treats a null client as "you have no workspace at all" and would
  // show that misleading message on a tie, unlike the siblings' callers which
  // are built to ask a clarifying question.
  const matches = clients.filter(item => {
    const name = item.data?.info?.businessName;
    return name && text.includes(String(name).toLowerCase());
  });
  if (matches.length) {
    const longest = Math.max(...matches.map(item => String(item.data.info.businessName).length));
    const named = matches.find(item => String(item.data.info.businessName).length === longest);
    return { clients, client: named };
  }
  return { clients, client: clients[0] };
}

// A time of day or day word, as in "on Saturdays", "at 3pm", "tomorrow", "next week".
const NAME_STOP_TIME = "(?:tomorrow|today|tonight|saturdays?|sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|next|this|every|noon|\\d{1,2}(?::\\d{2})?\\s?(?:am|pm)\\b|\\d{1,2}:\\d{2})";
// The name is only the person's name, not the rest of the sentence ("Amina Wanjiru phone 0712345678", "Amina Wanjiru and she buys maize",
// "John Otieno from Kisumu", "Peter Kamau on Saturdays"). It stops at the first word that is clearly not part of a name; at most five words.
// "and" only ends the name when a lowercase word follows ("Hope and Light Foundation" is one name).
const NAME_STOP_WORDS = new RegExp("\\s+(?:(?:phone|mobile|cell|email|e-mail|contact|number|who|whose|from|lives?|living|works?|she|he|they|that|which|because|is|was|has|had|owes?|pays?|paid|buys?|sells?|wants?|needs?|comes?|asked?)\\b|(?:on|at|by)\\s+" + NAME_STOP_TIME + ")", "i");
const NAME_STOP_AND = /\s+and\s+(?=[a-z])/;
function personNameOnly(raw = "") {
  let text = String(raw || "").trim();
  const cuts = [text.search(NAME_STOP_WORDS), text.search(NAME_STOP_AND)].filter(index => index > 0);
  if (cuts.length) text = text.slice(0, Math.min(...cuts));
  return text.split(/\s+/).slice(0, 5).join(" ").replace(/[\s.,;:-]+$/, "").trim();
}

// A person's name as said: "Dr. John O'Neil" keeps its title (the dot after Dr/Mr/Mrs/Ms/Prof/Eng/Rev/Hon is dropped, so it does not end the name) and an apostrophe inside a name
// ("O'Neil", "N'Dour") does not end it either.
const PERSON_TITLES = /\b(Dr|Mr|Mrs|Ms|Prof|Eng|Rev|Hon|Fr|Sr|Jr)\.\s+/g;
const NAME_AFTER_CALLED = /\b(?:named|called)\s+["']?((?:[^"'.,\n]|(?<=[A-Za-z])'(?=[A-Za-z])){2,80})["']?/i;
// An email address said whole, dots and all ("maria@example.org"), before the looser contact readings that stop at a dot.
const EMAIL_IN_TEXT = /([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/;

function extractLeadArgs(command = "", args = {}) {
  const text = String(command || "").replace(PERSON_TITLES, "$1 ");
  const nameMatch = text.match(NAME_AFTER_CALLED)
    // "Add Grace Otieno to my customers", "Add Grace Otieno as a customer", "New customer: Grace Otieno"
    || text.match(/\b[Aa]dd\s+([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,3})\s+(?:as|to)\s+(?:a |an |my |the |our )?(?:customer|donor|lead|client|sponsor|volunteer|member|congregant|buyer|seller|tenant|landlord)s?\b/)
    || text.match(/\b[Nn]ew\s+(?:customer|donor|lead|client|sponsor|volunteer|member|congregant|buyer|seller|tenant|landlord)\s*[:,-]\s*([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,3})/)
    || text.match(/\b(?:customer|donor|lead|client|sponsor|volunteer|member|congregant|buyer|seller|tenant|landlord)\s+["']?([A-Z][A-Za-z .'-]{1,60})["']?/);
  // "member"/"congregant" -- a church or congregation's own word for the
  // person being tracked -- is kept verbatim rather than forced into an
  // existing bucket; computeBusinessDashboard below counts it too.
  // "buyer"/"seller"/"tenant"/"landlord" -- a real estate workspace's own
  // words for the person being tracked -- follow the same pattern.
  const typeMatch = text.match(/\b(customer|donor|lead|sponsor|volunteer|client|participant|member|congregant|buyer|seller|tenant|landlord)s?\b/i);
  const contactMatch = text.match(EMAIL_IN_TEXT)
    || text.match(/\b(?:contact|phone(?: number)?|mobile(?: number)?|email(?: address)?|reach(?:able)? at)\s*(?:is\s+|:\s*)?["']?([^"'\n,.]{3,80})/i)
    || text.match(/([+()\d\s.-]{7,}|[^\s,]+@[^\s,]+)/);
  return {
    name: sanitizeText(args.name || (nameMatch ? personNameOnly(nameMatch[1]) : ""), 160),
    type: sanitizeText(args.type || (typeMatch ? typeMatch[1].toLowerCase() : "customer"), 40),
    contact: sanitizeText(args.contact || (contactMatch ? contactMatch[1].trim() : ""), 160)
  };
}

// A real conversational intake: name, contact and stated need captured from
// what was actually said and appended as a persisted lead row, rather than
// nexus/business/templates.js's clientIntakeFormTemplate() -- a blank
// Markdown form with underscored fields for someone to print and hand-fill,
// which captures nothing anyone said. "for NAME" is checked first so
// "take an intake for Grace Otieno" doesn't have its name swallowed by the
// looser "named/called" pattern matching something later in the sentence.
function extractIntakeArgs(command = "", args = {}) {
  const text = String(command || "").replace(PERSON_TITLES, "$1 ");
  const nameMatch = text.match(/\bintake\s+for\s+["']?([A-Z][A-Za-z .'-]{1,60})["']?/i)
    || text.match(NAME_AFTER_CALLED);
  const contactMatch = text.match(EMAIL_IN_TEXT)
    || text.match(/\b(?:contact|phone|email|reach(?:able)? at)\s+["']?([^"'\n,.]{3,80})/i)
    || text.match(/([+()\d\s.-]{7,}|[^\s,]+@[^\s,]+)/);
  const needMatch = text.match(/\b(?:needs?|regarding|about)\s+([^"'\n.]{3,300})(?:[.?!]|$)/i);
  return {
    name: sanitizeText(args.name || (nameMatch ? personNameOnly(nameMatch[1]) : ""), 160),
    contact: sanitizeText(args.contact || (contactMatch ? contactMatch[1].trim() : ""), 160),
    need: sanitizeText(args.need || (needMatch ? needMatch[1].trim() : ""), 300)
  };
}

// Infers which of strategy.js's real agent profiles fits the request, so
// "draft an investor pitch" produces the Investor Agent template and
// "help with a grant strategy" produces the Grant Writing Agent template,
// rather than everything collapsing onto the generic "coach" profile.
const STRATEGY_PROFILE_MATCHERS = [
  ["investor", /\binvestor|pitch deck|funding pitch|raise\b/i],
  ["grants", /\bgrant\b/i],
  ["donors", /\bdonor|stewardship|fundraising\b/i],
  ["volunteers", /\bvolunteer\b/i],
  ["marketing", /\bmarketing\b/i],
  ["finance", /\bfinanc(?:e|ial)|cash flow|budget(?:ing)?\b/i],
  ["government", /\bgovernment|public[- ]sector|curriculum|institutional\b/i],
  ["research", /\bresearch|market research|competitor\b/i],
  ["product", /\bproduct|feature|roadmap\b/i],
  ["operations", /\boperations|daily execution|weekly priorit(?:y|ies)\b/i],
  ["content", /\bcontent|script|deck|one-pager|copy\b/i],
  ["partnerships", /\bpartnership|partner(?:ing)?\b/i],
  ["technical", /\btechnical|deployment|integration\b/i],
  ["business", /\blaunch (?:plan|kit)\b/i],
  ["strategy", /\bstrategy|strategic plan\b/i]
];
function inferStrategyProfile(command = "") {
  const text = String(command || "");
  for (const [profile, regex] of STRATEGY_PROFILE_MATCHERS) if (regex.test(text)) return profile;
  return "coach";
}

// Money the people using Nexus actually deal in. Order matters: the country-specific shillings come before plain "shillings".
const CURRENCY_WORDS = [
  ["UGX", "ugx|uganda(?:n)? shillings?"], ["TZS", "tzs|tsh|tanzania(?:n)? shillings?"], ["KES", "kes|kshs?|kenya(?:n)? shillings?|shillings?|shilingi"],
  ["NGN", "ngn|naira|₦"], ["GHS", "ghs|cedis?"], ["ZAR", "zar|rand"], ["USD", "usd|dollars?|\\$"], ["EUR", "eur|euros?|€"]
];
const NUMBER = "\\d[\\d,]*(?:\\.\\d+)?";
const currencyWord = ([, words]) => `(?:${words})`;
const ANY_CURRENCY = CURRENCY_WORDS.map(currencyWord).join("|");
function currencyIn(text) {
  const named = CURRENCY_WORDS.find(([, words]) => new RegExp(`(?:^|[^a-z])(?:${words})(?![a-z])`, "i").test(text));
  return named ? named[0] : "";
}
// An amount written next to its currency: "$50", "KES 6,000", "6000 shillings". Null when there is none.
function amountWithCurrency(text) {
  // What was SAID: "two thousand shillings" -> "2000 shillings", "2 million shillings" -> "2000000 shillings" (nexus/i18n/spoken-input.js).
  // Read from a copy, so names and notes keep the words that were used.
  text = normalizeSpokenText(String(text || ""));
  const adjacent = new RegExp(`(?:(?<![a-z])(?:${ANY_CURRENCY})\\s?(${NUMBER}))|(?:(${NUMBER})\\s?(?:${ANY_CURRENCY})(?![a-z]))`, "i").exec(text);
  const raw = adjacent && (adjacent[1] || adjacent[2]);
  return raw ? { amount: Number(raw.replace(/,/g, "")), currency: currencyIn(adjacent[0]) } : null;
}
function formatMoney(currency, amount) {
  return currency === "USD" || !currency ? `$${Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `${currency} ${Number(amount).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

const PLEDGE_NOTE = 'A pledge is a promise, not money received, so I have not added it to your income. When it is paid, say for example "received 5000 shillings donation from Maria" and I will log it.';
const TYPE_QUESTION = transaction => `Is this ${transaction.amount} money you received (income) or money you paid out (an expense)? Say "income" or "expense" with it.`;
const LEDGER_LIMIT = 200;
// A sale "on credit" (or "will pay next week", "has not paid yet") is not money received. The ledger counts income when it arrives, so it is not logged until it is paid.
const SALE_ON_CREDIT = /\b(?:on credit|on account|on loan|(?:will|to|promised to|promises to) pay(?: me)? (?:later|next|on|after|in|tomorrow|at the end)|pay(?:s|ing)? (?:me )?(?:later|next week|next month|tomorrow)|has not paid|hasn't paid|have not paid|haven't paid|yet to pay|not yet paid|owes? (?:me|us)|unpaid)\b/i;
const CREDIT_NOTE = 'That sounds like a sale on credit: the money has not come in yet. The business ledger counts income when it is received, so I have not logged it. When it is paid, say for example "received 60000 shillings from Otieno for maize" and I will log it.';
// A restricted gift names what it is held for ("a restricted donation of 500 for the youth program"); an expense is charged to a restricted fund by saying so ("spent 100 on seeds from the youth program fund"). Blank = unrestricted.
function fundOf(text) {
  if (/\brestricted\b/i.test(text)) {
    // the purpose is the first "for the ..." / "to the ..." that is not an amount ("a restricted donation of 500 dollars for the youth program from Maria Chen")
    const purpose = /\b(?:for|to)\s+(?:the\s+)?([a-z][a-z' -]{2,40}?)(?=\s+(?:from|on|today|yesterday|this|last|by|worth|of|restricted)\b|[,.]|$)/i.exec(text);
    return (purpose ? purpose[1] : "restricted").trim().toLowerCase();
  }
  const fromFund = /\bfrom\s+(?:the\s+)?([a-z][a-z' -]{2,40}?)\s+fund\b/i.exec(text);
  return fromFund ? fromFund[1].trim().toLowerCase() : "";
}
function extractTransactionArgs(command = "", args = {}) {
  const text = String(command || "");
  const withCurrency = amountWithCurrency(text);
  const bare = withCurrency ? null : new RegExp(`\\b(?:of|for|worth)\\s+(${NUMBER})`, "i").exec(normalizeSpokenText(text));
  let rawAmount = args.amount !== undefined ? Number(args.amount) : withCurrency ? withCurrency.amount : bare ? Number(bare[1].replace(/,/g, "")) : NaN;
  // "sold 10 bags of maize at 3000 shillings each": the price is for ONE, the money is the count times it. Found by the audit: only the price was logged.
  if (args.amount === undefined) {
    const said = normalizeSpokenText(text);
    const each = parseEachPrice(said);
    const after = /\b(?:sold|sell|bought|buy|purchased)\s+(.+)$/i.exec(said)?.[1] || "";
    const counted = each && (parseQuantity(after) || parseCount(after));
    if (each && counted) rawAmount = Math.round(counted.value * each.amount * 100) / 100;
  }
  const currency = String(args.currency || withCurrency?.currency || "").toUpperCase().slice(0, 3);
  // Found live: bare "paid" was an unconditional expense signal, checked
  // before income words, even overriding an explicit "income" label --
  // "record income: client paid me $500" logged an EXPENSE, swinging
  // netIncome by $1,000 in the wrong direction for a single payment
  // received. "Paid" is genuinely ambiguous (I paid someone = expense;
  // someone paid me / I got paid = income) -- the passive/received-money
  // construction is now recognized as an income signal, separate from the
  // other, unambiguous expense words.
  const receivedPayment = /\b(?:paid me|pay me|got paid|was paid|is paying me|payment received|received payment)\b/i.test(text);
  // Found live: "received" alone sat in the unambiguous-income word list, so
  // any sentence with "received" was logged as income even when the money
  // is flowing OUT -- "We received the electricity bill for $340" logged
  // $340 of INCOME, swinging netIncome by $680 for a single transaction.
  // "Received a bill/invoice" is the exact same "genuinely ambiguous, needs
  // its own override" shape "paid" was already fixed for just below:
  // recognized as an explicit expense signal, checked before the generic
  // income-word list.
  const receivedBillOrInvoice = /\breceived\b(?:\s+\w+){0,3}\s+\b(bill|invoice|statement|demand notice)\b/i.test(text);
  const explicitIncomeWord = /\b(income|revenue|donation|donated|sale|sold|earned|received|nimeuza|nimepokea|mapato|mauzo)\b/i.test(text);
  const explicitExpenseWord = /\b(expense|spent|spend|purchase|purchased|bought|cost|nimetumia|nimenunua|nimelipa|matumizi|gharama)\b/i.test(text);
  const ambiguousPaidAsExpense = !receivedPayment && /\bpaid\b/i.test(text);
  const type = explicitExpenseWord || ambiguousPaidAsExpense || receivedBillOrInvoice ? "expense"
    : receivedPayment || explicitIncomeWord ? "income" : "expense";
  // Found by the audit: "log a payment of 5000" or "record a transaction of 5000" was silently saved as an EXPENSE, and "we got a pledge of 5000" as income. With no word that says which way the money
  // went, it is asked; a pledge is a promise, not money received, so it is not added to income until it is paid.
  const typeKnown = Boolean(args.type) || explicitExpenseWord || ambiguousPaidAsExpense || receivedBillOrInvoice || receivedPayment || explicitIncomeWord;
  const pledge = /\bpledg(?:e|ed|es|ing)\b/i.test(text) && !/\b(?:received|fulfil+ed|honou?red|paid|came in|collected|redeemed)\b/i.test(text);
  // "sold 5 bags of maize for 6000 shillings" -> maize; "spent 2000 shillings on seed" -> seed
  const soldItem = text.match(/\b(?:sold|sell|nimeuza)\s+(.+?)\s+(?:for|at|kwa)\b/i);
  const spentOn = text.match(/\b(?:on|for|kwa)\s+(?![\d$€₦]|shilingi\b)([^\n,.]{2,60})/i);
  // (the fund an expense is paid from, and the name of the giver, are not part of the category: "seeds from the youth program fund" is the category "seeds")
  const category = (soldItem ? soldItem[1] : spentOn ? spentOn[1] : "").replace(/\s+(?:today|yesterday|this (?:week|month|year))\s*$/i, "").replace(/\s+from\s+(?:the\s+)?[a-z][a-z' -]{2,40}\s+fund\b.*$/i, "").replace(/\s+from\s+[A-Z][\w .'-]*$/, "").trim();
  return {
    // Found live: a negative amount (reachable via direct tool-call
    // arguments) silently flipped the meaning of "type" -- an "expense"
    // logged with a negative amount reduced the expenses total instead of
    // increasing it, and vice versa for "income" (the summary always adds
    // amount into the matching bucket, never subtracts). Sign is carried
    // entirely by "type"; amount itself is always a non-negative magnitude.
    amount: Number.isFinite(rawAmount) && rawAmount >= 0 ? rawAmount : null,
    currency,
    type: sanitizeText(args.type || type, 20),
    typeKnown,
    pledge,
    onCredit: !args.type && type === "income" && SALE_ON_CREDIT.test(text),
    category: sanitizeText(args.category || category, 160),
    description: sanitizeText(args.description || text, 500),
    fund: sanitizeText(args.fund || fundOf(text), 80)
  };
}

// Found live (date/timezone audit): this used to compute "today"/"this week"/"this month"/"this year"
// (and, below, every transaction/invoice date stamp) from the SERVER's UTC clock
// (now.getUTCFullYear/getUTCDate/getUTCDay, toISOString().slice(0,10)) instead of the person's own local
// day -- unlike every other module in this app (personal/items.js, farmwork/index.js, healthwork/index.js,
// companion/*, wellness/log.js, community/desk.js, brief/*), which all use the shared localDay(now,
// timeZone) utility. In this app's own default zone, Africa/Nairobi (UTC+3), local midnight falls 3 hours
// BEFORE UTC midnight: a sale logged at 00:15 Nairobi time (21:15 UTC the day before) got stamped with
// YESTERDAY's UTC date, then silently vanished from "today's" total when the same person asked a few
// hours later (now fully into UTC's next day too) -- both the write and the read used the same wrong
// clock, so this stayed invisible except in exactly this ~3-hour window every day. Uses the same
// DST-immune, date-only-string arithmetic (localDay + addDays) every other module already relies on.
// The person's own clock, HH:MM (24-hour), so a booking for "today" is never made for a time that has already passed.
function timeIn(now, timeZone) {
  try { return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: validTimeZone(timeZone || DEFAULT_TIME_ZONE) }).format(now).replace(/^24:/, "00:"); } catch { return ""; }
}
function todayIn(now, timeZone) { return localDay(now, validTimeZone(timeZone || DEFAULT_TIME_ZONE)); }
// "this month", "last month", "today", "this week", "this year"; anything else means everything recorded.
function periodIn(text, now = new Date(), timeZone) {
  const day = todayIn(now, timeZone);
  const [year, month] = day.split("-");
  if (/\btoday\b/i.test(text)) return { label: "today", from: day, to: day };
  if (/\bthis week\b/i.test(text)) { const monday = addDays(day, -((weekdayOf(day) + 6) % 7)); return { label: "this week", from: monday, to: day }; }
  if (/\blast month\b/i.test(text)) { const firstOfThisMonth = `${year}-${month}-01`; const lastDayOfLastMonth = addDays(firstOfThisMonth, -1); return { label: "last month", from: `${lastDayOfLastMonth.slice(0, 7)}-01`, to: lastDayOfLastMonth }; }
  if (/\bthis month\b/i.test(text)) return { label: "this month", from: `${year}-${month}-01`, to: day };
  if (/\bthis year\b/i.test(text)) return { label: "this year", from: `${year}-01-01`, to: day };
  return { label: "so far", from: "", to: "" };
}

// Income and expense totals per currency, so shillings and dollars are never added together.
function financeTotals(transactions = [], { from = "", to = "", match = "" } = {}) {
  const needle = String(match || "").trim().toLowerCase();
  const totals = {};
  for (const row of transactions) {
    if (from && (!row.date || row.date < from)) continue;
    if (to && (!row.date || row.date > to)) continue;
    if (needle && !`${row.category} ${row.description}`.toLowerCase().includes(needle)) continue;
    const currency = row.currency || "USD";
    const entry = totals[currency] || (totals[currency] = { income: 0, expenses: 0, incomeCount: 0, expenseCount: 0 });
    if (row.type === "expense") { entry.expenses += row.amount; entry.expenseCount += 1; } else { entry.income += row.amount; entry.incomeCount += 1; }
  }
  return totals;
}

function describeFinances(totals, { label, focus, workspaceName }) {
  const currencies = Object.keys(totals);
  if (!currencies.length) return `You have no ${focus === "expenses" ? "expenses" : focus === "income" ? "income" : "income or expenses"} recorded ${label === "so far" ? "yet" : label}. To start, say for example "I sold 5 bags of maize for 6000 shillings" or "Log a 500 shilling expense for seed".`;
  const parts = currencies.map(currency => {
    const t = totals[currency];
    const income = `${formatMoney(currency, t.income)} income (${t.incomeCount} ${t.incomeCount === 1 ? "entry" : "entries"})`;
    const expenses = `${formatMoney(currency, t.expenses)} expenses (${t.expenseCount} ${t.expenseCount === 1 ? "entry" : "entries"})`;
    if (focus === "expenses") return expenses;
    if (focus === "income") return income;
    return `${income} and ${expenses}, net ${formatMoney(currency, t.income - t.expenses)}`;
  });
  return `${label === "so far" ? "So far" : label.charAt(0).toUpperCase() + label.slice(1)}, in "${workspaceName}": ${parts.join("; ")}.`;
}

// Found live: invoice numbers were derived from "invoices.length + 1001" at
// creation time, not a persistent monotonic counter. Since deleting an
// invoice (the only mechanism is the generic row-remove UI, a plain splice
// with no cross-array cleanup) shrinks invoices.length without renumbering
// or removing that invoice's now-orphaned invoiceItems rows, the very next
// invoice created could be assigned a number that's ALREADY in use by a
// still-existing invoice -- exportInvoice's lookup joins invoices and
// invoiceItems purely by this string, so the new invoice's header gets
// printed with a mix of its own AND the other client's line items on one
// PDF. Scanning every invoiceNumber ever seen (in both arrays, so an
// orphaned line item still "reserves" its number) and picking one past the
// highest ever used can never collide, even across deletions.
function nextInvoiceNumber(editable) {
  const used = [...(editable.invoices || []), ...(editable.invoiceItems || [])]
    .map(item => Number(String(item.invoiceNumber || "").replace(/^INV-/i, "")))
    .filter(Number.isFinite);
  return `INV-${(used.length ? Math.max(...used) : 1000) + 1}`;
}

// "Create an invoice for Test Person for 5,000 shillings": the client is the first name after "for"; an amount said after it is the invoice's amount, not part of the client's name
// (it used to be: the invoice was made out to "Test Person for 5", the comma ended the name, and the amount was thrown away).
function extractInvoiceArgs(command = "", args = {}) {
  const text = String(command || "");
  const after = /\bfor\s+["']?(.+)$/i.exec(text);
  const tail = after ? after[1].replace(/[.!?]+\s*$/, "") : "";
  let cut = tail.search(/\s+(?:for|of|worth|at)\s+(?:[A-Za-z]{0,3}\s?)?[$€£]?\d/i);
  if (cut < 0 && amountWithCurrency(tail)) { const words = /\s+(?:for|of|worth)\s+(?![^]*\s(?:for|of|worth)\s)/i.exec(tail); cut = words ? words.index : -1; } // ("for five thousand shillings")
  const namePart = (cut >= 0 ? tail.slice(0, cut) : tail).replace(/["']/g, "").split(/[.,;]/)[0].trim().slice(0, 80);
  const amountText = cut >= 0 ? tail.slice(cut) : "";
  const money = amountText ? amountWithCurrency(amountText) : null;
  const bare = amountText && !money ? /^\s*(?:for|of|worth|at)\s+[$€£]?(\d[\d,]*(?:\.\d+)?)\s*$/i.exec(amountText) : null;
  return {
    clientName: sanitizeText(args.clientName || args.name || namePart, 160),
    amount: money && Number.isFinite(money.amount) && money.amount > 0 ? money.amount : null,
    currency: money ? money.currency : "",
    // an amount said with no currency is asked about, not guessed
    bareAmount: bare ? Number(bare[1].replace(/,/g, "")) : null
  };
}

function extractInvoiceItemArgs(command = "", args = {}) {
  // "five bags of maize at five hundred shillings each" -> "5 bags of maize at 500 shillings each"
  const text = normalizeSpokenText(String(command || ""));
  const invoiceMatch = text.match(/\b(INV-\d+)\b/i);
  let body = text;
  const colonIndex = text.lastIndexOf(":");
  if (colonIndex !== -1) {
    body = text.slice(colonIndex + 1).trim();
  } else if (invoiceMatch) {
    body = text.slice(invoiceMatch.index + invoiceMatch[0].length).trim();
  } else {
    const itemMatch = text.match(/\b(?:line[- ]?item|item)s?\b/i);
    if (itemMatch) body = text.slice(itemMatch.index + itemMatch[0].length).trim();
  }
  body = body.replace(/^(?:to|for|on|is)\s+/i, "").trim();
  const lineMatch = body.match(/^(\d+(?:\.\d+)?)?\s*(.+?)\s+at\s+\$?\s?(\d+(?:,\d{3})*(?:\.\d{1,2})?)(?:\s*(?:each|per\s+\w+))?/i);
  const rawQuantity = args.quantity !== undefined ? Number(args.quantity) : (lineMatch && lineMatch[1] ? Number(lineMatch[1]) : 1);
  const rawPrice = args.unitPrice !== undefined ? Number(args.unitPrice) : (lineMatch ? Number(lineMatch[3].replace(/,/g, "")) : NaN);
  // Found live (follow-up sweep): unlike extractTransactionArgs/extractGrantArgs/extractListingArgs,
  // this never parsed a currency at all -- "5 bags of maize at 500 shillings each" silently dropped
  // "shillings", so the line item was always treated as USD regardless of what was actually said.
  const withCurrency = amountWithCurrency(body);
  return {
    invoiceNumber: sanitizeText(args.invoiceNumber || (invoiceMatch ? invoiceMatch[1].toUpperCase() : ""), 40),
    description: sanitizeText(args.description || (lineMatch ? lineMatch[2].trim() : body), 300),
    quantity: Number.isFinite(rawQuantity) && rawQuantity > 0 ? rawQuantity : 1,
    // Found live: a negative unitPrice (reachable via direct tool-call
    // arguments, not through text parsing, which can never produce a
    // negative number here) silently reduced an invoice's total by any
    // amount a caller supplied, with only the spoken/typed confirmation
    // text as a safeguard. Rejected the same way a non-finite price already is.
    unitPrice: Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : null,
    currency: String(args.currency || withCurrency?.currency || "").toUpperCase().slice(0, 3)
  };
}

function extractGrantArgs(command = "", args = {}, options = {}) {
  const text = String(command || "");
  const funderMatch = text.match(/\b(?:from|with)\s+(?:the\s+)?([^"'.,\n]{2,80}?)(?=\s+for\b|[,.]|$)/i);
  const programMatch = text.match(/\b(?:called|named|titled)\s+["']?([^"'.,\n]{2,80})["']?/i);
  // Found live (business/CRM audit): unlike extractTransactionArgs/extractListingArgs, this only ever
  // matched a literal "$" prefix -- a grant amount stated in a local currency (KES/UGX/NGN/GHS/ZAR/...)
  // was silently parsed as amount: 0, with no clarification prompt and no amount even mentioned in the
  // confirmation message, since precheck() only checks that a funder/program name exists.
  const withCurrency = amountWithCurrency(text);
  const deadlineMatch = text.match(/\bdeadline\s+(?:is\s+|of\s+)?["']?([^"'.,\n]{3,40})["']?/i)
    || text.match(/\bdue\s+(?:by\s+|on\s+)?["']?([^"'.,\n]{3,40})["']?/i);
  const rawAmount = args.amount !== undefined ? Number(args.amount) : (withCurrency ? withCurrency.amount : NaN);
  // "from/with deadline Friday" is no funder; "called Clean Water Fund from the Gates Foundation" is the program "Clean Water Fund" and the funder, not one long program name.
  const funderOnly = funderMatch && !/^(?:deadline|due|a deadline|the deadline)\b/i.test(funderMatch[1].trim()) ? funderMatch[1].trim() : "";
  const programOnly = programMatch ? programMatch[1].replace(/\s+(?:from|with|for|deadline|due|worth)\b.*$/i, "").trim() : "";
  return {
    funderName: sanitizeText(args.funderName || funderOnly, 160),
    program: sanitizeText(args.program || programOnly, 160),
    // Found live: a negative amount (reachable via direct tool-call
    // arguments) passed straight through with no sign check, the same gap
    // already fixed for invoice-item unitPrice/quantity.
    amount: Number.isFinite(rawAmount) && rawAmount >= 0 ? rawAmount : 0,
    currency: String(args.currency || withCurrency?.currency || "USD").toUpperCase().slice(0, 3),
    kind: /\b(?:contract|rfp|bid|tender)\b/i.test(text) ? "contract" : /\bloan\b/i.test(text) ? "loan" : "grant",
    deadline: isoDayOrText(sanitizeText(args.deadline || (deadlineMatch ? deadlineMatch[1].trim() : ""), 40), options.today),
    deadlineText: sanitizeText(args.deadline || (deadlineMatch ? deadlineMatch[1].trim() : ""), 40)
  };
}

function extractGrantStatusArgs(command = "", args = {}) {
  const text = String(command || "");
  const statusMatch = text.match(/\bstatus\s+(?:to|as)\s+["']?([A-Za-z][A-Za-z -]{2,30})["']?/i)
    || text.match(/\b(?:as|to)\s+["']?([A-Za-z][A-Za-z -]{2,30})["']?\s*$/i);
  return { status: sanitizeText(args.status || (statusMatch ? statusMatch[1].trim() : ""), 40) };
}

// Found live (business/CRM audit): the same "first match wins" bug already
// fixed for resolveListingIndex below -- Array.find picked whichever grant
// appeared FIRST in the array, not the most specific one actually named. A
// funder's renewal/follow-on grant sharing a name prefix with an earlier one
// from the same funder ("Ford Foundation" / "Ford Foundation Youth
// Innovation Fund" -- an ordinary real-world naming pattern) could silently
// mark the wrong grant awarded, with no error or confirmation mismatch shown.
// Now picks the longest matching funder/program name (the most specific
// one); a genuine tie between two grants is left ambiguous rather than
// guessed, the same way resolveListingIndex refuses to guess.
function resolveGrant(grants, command = "") {
  const text = String(command || "").toLowerCase();
  const matches = grants.map(grant => ({ grant, matchedLength: Math.max(
    grant.funderName && text.includes(String(grant.funderName).toLowerCase()) ? String(grant.funderName).length : -1,
    grant.program && text.includes(String(grant.program).toLowerCase()) ? String(grant.program).length : -1
  ) })).filter(entry => entry.matchedLength >= 0);
  if (!matches.length) return null;
  const longest = Math.max(...matches.map(entry => entry.matchedLength));
  const longestMatches = matches.filter(entry => entry.matchedLength === longest);
  return longestMatches.length === 1 ? longestMatches[0].grant : null;
}

// A day said by voice ("Friday", "15 October") as a real date (YYYY-MM-DD), because the follow-up and deadline reminder sweeps only read real dates: a due date saved as
// the words "Friday" never fired a reminder. Left as spoken when it is not a day we can read, or when no "today" is known.
function isoDayOrText(value, today) {
  const text = String(value || "");
  if (!text || !today || /^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const found = extractDay(text, today);
  return found?.day || text;
}

function extractTaskArgs(command = "", args = {}, options = {}) {
  const text = String(command || "");
  const titleMatch = text.match(/\btask\s+(?:to|called|named|titled)\s+["']?([^"'.,\n]{2,120})["']?/i)
    || text.match(/\b(?:called|named|titled)\s+["']?([^"'.,\n]{2,120})["']?/i);
  const assigneeMatch = text.match(/\bassign(?:ed)?\s+to\s+["']?([A-Z][A-Za-z .'-]{1,60})["']?/i);
  const dueMatch = text.match(/\bdue\s+(?:by\s+|on\s+)?["']?([^"'.,\n]{3,40})["']?/i);
  const priorityMatch = text.match(/\b(low|medium|high|urgent)\s*priority\b/i) || text.match(/\bpriority\s*(?:is|:)?\s*(low|medium|high|urgent)\b/i);
  // With no commas ("call the borehole contractor due Friday") the title would swallow the due date and the owner: it stops where those begin.
  const titleOnly = titleMatch ? titleMatch[1].replace(/\s+(?:due|assigned?\s+to|(?:low|medium|high|urgent)\s*priority|priority\b|by\s+(?:tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next)).*$/i, "").trim() : "";
  return {
    title: sanitizeText(args.title || titleOnly, 200),
    assignee: sanitizeText(args.assignee || (assigneeMatch ? assigneeMatch[1].replace(/\s+(?:due|(?:low|medium|high|urgent)\b|priority\b).*$/i, "").trim() : ""), 120),
    dueDate: isoDayOrText(sanitizeText(args.dueDate || (dueMatch ? dueMatch[1].trim() : ""), 40), options.today),
    // what was said, for reading back ("due Friday"); dueDate is what is stored
    dueDateText: sanitizeText(args.dueDate || (dueMatch ? dueMatch[1].trim() : ""), 40),
    priority: sanitizeText(args.priority || (priorityMatch ? priorityMatch[1].toLowerCase() : "medium"), 20)
  };
}

function extractTaskStatusArgs(command = "", args = {}) {
  const text = String(command || "");
  const statusWord = "(to ?do|in[- ]?progress|done|complete[d]?|finish(?:ed)?|blocked|on hold|cancel(?:l)?ed)";
  const specific = text.match(new RegExp(`\\b(?:status|task)\\s+(?:to|as)\\s+["']?${statusWord}["']?`, "i"));
  const generic = [...text.matchAll(new RegExp(`\\b${statusWord}\\b`, "gi"))];
  const raw = (specific ? specific[1] : (generic.length ? generic[generic.length - 1][1] : "")).toLowerCase();
  const normalized = /done|complete|finish/.test(raw) ? "done"
    : /progress/.test(raw) ? "in progress"
    : /to ?do/.test(raw) ? "todo"
    : /hold/.test(raw) ? "on hold"
    : /cancel/.test(raw) ? "cancelled"
    : /block/.test(raw) ? "blocked"
    : "";
  return { status: sanitizeText(args.status || normalized, 30) };
}

// Same fix, same reason as resolveGrant above: two tasks whose titles share a
// prefix ("Follow up with buyer" / "Follow up with buyer about financing")
// could resolve to the wrong one depending purely on array order. Now picks
// the longest (most specific) matching title; a genuine tie is ambiguous.
function resolveTask(tasks, command = "") {
  const text = String(command || "").toLowerCase();
  const matches = tasks.filter(task => task.title && text.includes(String(task.title).toLowerCase()));
  if (!matches.length) return null;
  const longest = Math.max(...matches.map(task => String(task.title).length));
  const longestMatches = matches.filter(task => String(task.title).length === longest);
  return longestMatches.length === 1 ? longestMatches[0] : null;
}

// "Add a showing at 12 Moi Avenue tomorrow at 3pm": a showing (viewing, site visit) is an appointment at a property, not a new property listing.
// The title is the kind plus the place; the time words, if any, are kept apart as the start.
const SHOWING_WORD = /\b(showing|viewing|site visit|open house)\b/i;
const START_TIME_TOKEN = new RegExp("(?:\\s+(?:on|at|by))?\\s+(?=" + NAME_STOP_TIME + "\\b)", "i");
function extractShowingArgs(text) {
  const m = SHOWING_WORD.exec(text);
  if (!m) return null;
  const kind = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
  let rest = text.slice(m.index + m[0].length).replace(/[.!?]+$/, "").trim();
  let preposition = "at";
  const lead = /^(at|of|for)\s+/i.exec(rest);
  if (lead) { preposition = lead[1].toLowerCase(); rest = rest.slice(lead[0].length); }
  let start = "";
  const padded = " " + rest;
  const time = START_TIME_TOKEN.exec(padded);
  if (time) { start = padded.slice(time.index + time[0].length).trim(); rest = padded.slice(0, time.index).trim(); }
  return { title: rest ? kind + " " + preposition + " " + rest : kind, start };
}
// "on Friday", "tomorrow at 3pm", "at 3pm": the little word that goes before the start, if any.
const startPhraseFor = start => (!start ? "" : /^(?:tomorrow|today|tonight|next|this|every|noon|at |on )/i.test(start) ? " " + start : /^\d{1,2}(?::\d{2})?\s?(?:am|pm)\b|^\d{1,2}:\d{2}/i.test(start) ? " at " + start : " on " + start);

function extractAppointmentArgs(command = "", args = {}) {
  const text = String(command || "");
  // Said with the word "appointment", the existing reading below applies unchanged.
  const showing = !/\bappointment\b/i.test(text) ? extractShowingArgs(text) : null;
  if (showing) return { title: sanitizeText(args.title || showing.title, 200), start: sanitizeText(args.start || showing.start, 60) };
  // "appointment for site visit at 12 Moi Avenue tomorrow at 3pm": the start is where the DAY or TIME begins ("tomorrow at 3pm"), not the first "at", so the place stays in the title.
  const whole = /\bappointment\s+(?:for|with|called|named|titled)\s+["']?(.+?)["']?[.!?]*$/i.exec(text);
  if (whole) {
    const padded = " " + whole[1];
    const time = START_TIME_TOKEN.exec(padded);
    if (time && padded.slice(0, time.index).trim().length >= 2) {
      return { title: sanitizeText(args.title || padded.slice(0, time.index).trim(), 200), start: sanitizeText(args.start || padded.slice(time.index + time[0].length).trim(), 60) };
    }
  }
  const titleMatch = text.match(/\bappointment\s+(?:for|with|called|named|titled)\s+["']?(.+?)["']?(?=\s+(?:on|at)\s+|[,.]|$)/i)
    || text.match(/\b(?:called|named|titled)\s+["']?(.+?)["']?(?=\s+(?:on|at)\s+|[,.]|$)/i);
  const startMatch = text.match(/\b(?:on|at)\s+([^"'.,\n]{3,60})$/i);
  return {
    title: sanitizeText(args.title || (titleMatch ? titleMatch[1].trim() : ""), 200),
    start: sanitizeText(args.start || (startMatch ? startMatch[1].trim() : ""), 60)
  };
}

// Found live (systemic ambiguous-match sweep): the same "first match wins"
// bug already fixed for resolveGrant/resolveTask/resolveListingIndex in this
// file -- findIndex picked whichever appointment happened to be first in the
// array, not the most specific title actually named. Two appointments "Vet
// visit" and "Vet visit follow-up": "sync my vet visit follow-up
// appointment" could resolve to the plain "Vet visit" and push the WRONG
// appointment to the user's real calendar provider as an external side
// effect. Now picks the longest (most specific) matching title; a genuine
// tie is left ambiguous rather than guessed, same as its siblings.
function resolveAppointmentIndex(appointments, command = "") {
  const text = String(command || "").toLowerCase();
  const matches = appointments.map((appointment, index) => ({ appointment, index }))
    .filter(entry => entry.appointment.title && text.includes(String(entry.appointment.title).toLowerCase()));
  if (matches.length) {
    matches.sort((a, b) => String(b.appointment.title).length - String(a.appointment.title).length);
    const longest = String(matches[0].appointment.title).length;
    const longestMatches = matches.filter(entry => String(entry.appointment.title).length === longest);
    return longestMatches.length === 1 ? longestMatches[0].index : -1;
  }
  const unsynced = appointments.map((appointment, index) => ({ appointment, index }))
    .filter(entry => entry.appointment.status !== "synced" && entry.appointment.status !== "synced-simulated");
  return unsynced.length === 1 ? unsynced[0].index : -1;
}

// Core-essentials real estate support: property listings, reusing this same
// generic workspace engine (see the "listings" field added in
// service.js/templates.js) rather than a separate real-estate-only system.
const PROPERTY_TYPE_WORDS = ["house", "condo", "condominium", "apartment", "townhouse", "duplex", "land", "lot", "commercial", "office", "warehouse"];
const LISTING_STATUS_WORDS = "(active|pending|under contract|sold|off[- ]market|coming soon|withdrawn|expired)";

function extractListingArgs(command = "", args = {}) {
  const text = String(command || "");
  // "123 Main St", "456 Oak Avenue, Nairobi" -- a street number followed by
  // words, stopping before a price/status/bed-bath clause rather than
  // swallowing the rest of the sentence.
  const addressMatch = text.match(/\b(\d{1,6}\s+[A-Za-z0-9][A-Za-z0-9 .,'-]{2,80}?)(?=\s+(?:for|at|priced|listed|status|with|is|as|on|by|tomorrow|today|tonight|next|this)\b|[,.]|$)/i);
  // "dollars" (no $ sign, no k/K suffix) added: "List 789 Pine Rd for
  // 450,000 dollars" previously matched nothing at all and silently saved
  // the listing with price: 0, with no error or clarification shown.
  // Read from a copy with spoken amounts as digits ("two million dollars" -> "2000000 dollars"); the address above keeps its own words.
  const priceText = normalizeSpokenText(text);
  const priceMatch = priceText.match(/\$\s?(\d+(?:,\d{3})*(?:\.\d{1,2})?)(?:\s?[kK]\b)?/)
    || priceText.match(/\b(\d+(?:,\d{3})*)\s?[kK]\b/)
    || priceText.match(/\b(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s+dollars?\b/i);
  // Found live (real-estate/GPS follow-up audit): only $/k-suffix/"dollars"
  // prices were recognized at all -- a listing priced in any of this app's
  // own primary-market local currencies (KES, UGX, NGN, etc., the exact
  // vocabulary extractTransactionArgs already recognizes) matched nothing
  // and was silently saved with price: 0. Falls back to the same
  // amountWithCurrency() helper the ledger uses when no $/k/dollars match.
  const localPrice = !priceMatch ? amountWithCurrency(text) : null;
  const priceRaw = priceMatch ? Number(priceMatch[1].replace(/,/g, "")) : localPrice ? localPrice.amount : NaN;
  const price = Number.isFinite(priceRaw) ? (priceMatch && /[kK]/.test(priceMatch[0]) ? priceRaw * 1000 : priceRaw) : NaN;
  const priceCurrency = args.currency ? String(args.currency).toUpperCase().slice(0, 3) : (localPrice ? localPrice.currency : "USD");
  const bedsMatch = text.match(/\b(\d+)\s*(?:bed|beds|bedroom|bedrooms|br)\b/i);
  const bathsMatch = text.match(/\b(\d+(?:\.\d)?)\s*(?:bath|baths|bathroom|bathrooms|ba)\b/i);
  const typeMatch = text.match(new RegExp(`\\b(${PROPERTY_TYPE_WORDS.join("|")})\\b`, "i"));
  const statusMatch = text.match(new RegExp(`\\bstatus\\s+(?:to|as)\\s+["']?${LISTING_STATUS_WORDS}["']?`, "i")) || text.match(new RegExp(`\\b${LISTING_STATUS_WORDS}\\b`, "i"));
  return {
    address: sanitizeText(args.address || (addressMatch ? addressMatch[1].trim() : ""), 200),
    // Found live: the args.price branch (a direct tool-call argument, not
    // the text-parsed branch) had no finite/sign check at all, the same gap
    // already fixed for invoice-item unitPrice/quantity and grant amount.
    price: args.price !== undefined ? (Number.isFinite(Number(args.price)) && Number(args.price) >= 0 ? Number(args.price) : 0) : (Number.isFinite(price) ? price : 0),
    currency: priceCurrency || "USD",
    propertyType: sanitizeText(args.propertyType || (typeMatch ? typeMatch[1].toLowerCase() : ""), 40),
    // Found live (real-estate/document audit): unlike price just above (and
    // every other numeric field in this file), these had no Number.isFinite
    // check -- a tool-call arg like beds: "two" produced beds: NaN, which
    // normalizeEditable (nexus/business/service.js) then rejects with a
    // thrown business_workspace_invalid error. addListing's own handler has
    // no try/catch around that PUT, so this surfaced as an unhandled
    // rejection instead of a clean clarifying question, breaking the
    // graceful-degradation pattern the rest of this file follows.
    beds: args.beds !== undefined ? (Number.isFinite(Number(args.beds)) ? Number(args.beds) : 0) : (bedsMatch ? Number(bedsMatch[1]) : 0),
    baths: args.baths !== undefined ? (Number.isFinite(Number(args.baths)) ? Number(args.baths) : 0) : (bathsMatch ? Number(bathsMatch[1]) : 0),
    // Found live: only the text-parsed branch normalized to lowercase --
    // args.status (a structured tool-call argument, e.g. "Active") was
    // stored verbatim, and computeBusinessDashboard's exact-case status
    // filters then silently dropped that listing from active/pending/sold
    // counts and total value, with no error. Mirrors the identical,
    // already-fixed case-sensitivity bug for grant.status.
    status: sanitizeText(String(args.status || (statusMatch ? statusMatch[1] : "")).toLowerCase().replace(/\s+/g, "-"), 30)
  };
}

// "Show my sold listings", "which houses do I have under 500k", "list my 3 bedroom properties", "listings between 200k and 400k": the words that narrow a list of listings. A status, a kind of property, a number of bedrooms
// ("3 bedroom" is exactly 3; "at least 3", "3 or more" and "3+" are 3 or more; "at most 3" and "3 or fewer" are 3 or fewer) and a price (under / over / between). Nothing here changes a listing: it only chooses which to read out.
function spokenAmount(raw) {
  const text = String(raw || "").replace(/[$,]/g, "").trim().toLowerCase();
  const match = /^(\d+(?:\.\d+)?)\s*(k|m|million|thousand)?$/.exec(text);
  if (!match) return null;
  const base = Number(match[1]);
  const factor = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6 }[match[2]] || 1;
  return Number.isFinite(base) ? base * factor : null;
}
function listingFilter(command = "") {
  const text = normalizeSpokenText(String(command || "")).toLowerCase().replace(/\s+/g, " ");
  const filter = {};
  const status = new RegExp(`\\b${LISTING_STATUS_WORDS}\\b`).exec(text);
  if (status) filter.status = status[1].replace(/\s+/g, "-").replace("off-market", "off-market");
  const type = new RegExp(`\\b(${PROPERTY_TYPE_WORDS.join("|")})s?\\b`).exec(text);
  if (type) filter.propertyType = type[1];
  const beds = /\b(at least|at most|up to|minimum of|maximum of|more than|fewer than|less than)?\s*(\d+)\s*(\+|or more|or fewer|or less|or less)?\s*(?:bed|beds|bedroom|bedrooms|br)\b/.exec(text);
  if (beds) {
    const number = Number(beds[2]); const lead = beds[1] || ""; const tail = beds[3] || "";
    if (/at most|up to|maximum|fewer|less/.test(lead) || /fewer|less/.test(tail)) filter.maxBeds = /fewer than|less than/.test(lead) ? number - 1 : number;
    else if (/at least|minimum|more than/.test(lead) || /\+|more/.test(tail)) filter.minBeds = /more than/.test(lead) ? number + 1 : number;
    else { filter.minBeds = number; filter.maxBeds = number; }
  }
  const AMOUNT = "\\$?\\s?(\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s?(?:k|m|million|thousand)?)";
  let m;
  if ((m = new RegExp(`\\bbetween\\s+${AMOUNT}\\s+and\\s+${AMOUNT}`).exec(text))) { const a = spokenAmount(m[1]); const b = spokenAmount(m[2]); if (a !== null && b !== null) { filter.minPrice = Math.min(a, b); filter.maxPrice = Math.max(a, b); } }
  else {
    if ((m = new RegExp(`\\b(?:under|below|less than|cheaper than|at most|up to|no more than|maximum of)\\s+${AMOUNT}`).exec(text))) { const a = spokenAmount(m[1]); if (a !== null) filter.maxPrice = a; }
    if ((m = new RegExp(`\\b(?:over|above|more than|at least|minimum of|no less than|from)\\s+${AMOUNT}(?!\\s?(?:bed|beds|bedroom|bedrooms|br)\\b)`).exec(text))) { const a = spokenAmount(m[1]); if (a !== null) filter.minPrice = a; }
  }
  return filter;
}
function filterWords(filter) {
  const parts = [];
  if (filter.status) parts.push(filter.status.replace(/-/g, " "));
  if (filter.propertyType) parts.push(filter.propertyType);
  if (filter.minBeds !== undefined && filter.minBeds === filter.maxBeds) parts.push(`${filter.minBeds} bedroom`);
  else { if (filter.minBeds !== undefined) parts.push(`${filter.minBeds} or more bedrooms`); if (filter.maxBeds !== undefined) parts.push(`${filter.maxBeds} or fewer bedrooms`); }
  if (filter.minPrice !== undefined && filter.maxPrice !== undefined) parts.push(`priced ${filter.minPrice.toLocaleString("en-US")} to ${filter.maxPrice.toLocaleString("en-US")}`);
  else { if (filter.maxPrice !== undefined) parts.push(`priced under ${filter.maxPrice.toLocaleString("en-US")}`); if (filter.minPrice !== undefined) parts.push(`priced over ${filter.minPrice.toLocaleString("en-US")}`); }
  return parts.join(", ");
}
function listingMatches(listing, filter) {
  const status = String(listing.status || "").toLowerCase();
  if (filter.status && !(status === filter.status || (filter.status === "pending" && status === "under-contract"))) return false;
  if (filter.propertyType && String(listing.propertyType || "").toLowerCase() !== filter.propertyType) return false;
  const beds = Number(listing.beds) || 0;
  if (filter.minBeds !== undefined && beds < filter.minBeds) return false;
  if (filter.maxBeds !== undefined && beds > filter.maxBeds) return false;
  const price = Number(listing.price) || 0;
  if ((filter.minPrice !== undefined || filter.maxPrice !== undefined) && !price) return false;
  if (filter.minPrice !== undefined && price < filter.minPrice) return false;
  if (filter.maxPrice !== undefined && price > filter.maxPrice) return false;
  return true;
}
// The same address, said or typed a little differently ("123 Main St." / "123 main st"), is the same property.
const addressKey = address => String(address || "").toLowerCase().replace(/[.,#]/g, " ").replace(/\s+/g, " ").trim();
const RELISTABLE = new Set(["sold", "withdrawn", "expired", "off-market"]);

function resolveListingIndex(listings, command = "") {
  const text = String(command || "").toLowerCase();
  // Found live: findIndex picked whichever matching address came FIRST in
  // the array, not the most specific one -- when one listing's address is a
  // literal prefix of another's (e.g. two units at the same street, "500
  // Elm St" and "500 Elm St Apt 2"), a command naming the more specific
  // address ("mark 500 Elm St Apt 2 as sold") could still resolve to the
  // wrong, shorter-address listing depending purely on array order. Now
  // picks the LONGEST matching address (the most specific one), not the
  // first one encountered.
  const matches = listings.map((listing, index) => ({ listing, index }))
    .filter(entry => entry.listing.address && text.includes(String(entry.listing.address).toLowerCase()));
  if (matches.length) {
    matches.sort((a, b) => String(b.listing.address).length - String(a.listing.address).length);
    const longestLength = String(matches[0].listing.address).length;
    const longestMatches = matches.filter(entry => String(entry.listing.address).length === longestLength);
    if (longestMatches.length === 1) return longestMatches[0].index;
    // Found live: nothing stops two listings from sharing the exact same
    // address (e.g. a property re-listed for a new buyer after an earlier
    // deal fell through, without editing the old row), and Array.sort is
    // stable -- a tie in address length always resolved to whichever
    // identical-address listing was added FIRST, not the one the caller
    // meant. Prefer the active one among an identical-address tie (that's
    // almost always the one a "mark X as sold/pending" command means);
    // only give up and ask when that's still ambiguous.
    const activeAmongLongest = longestMatches.filter(entry => String(entry.listing.status || "").toLowerCase() === "active");
    return activeAmongLongest.length === 1 ? activeAmongLongest[0].index : -1;
  }
  // Only fall back to "the one active listing" when the caller didn't name
  // an address-shaped token at all (real estate addresses are effectively
  // always digit-led, e.g. "123 Main St"). If they named a specific address
  // that matched nothing, that is a real mismatch to report -- silently
  // falling back to a different property would risk marking the wrong one
  // sold/pending, unlike resolveAppointmentIndex's lower-stakes equivalent.
  if (/\d/.test(text)) return -1;
  const active = listings.map((listing, index) => ({ listing, index })).filter(entry => String(entry.listing.status || "").toLowerCase() === "active");
  return active.length === 1 ? active[0].index : -1;
}

// Mirrors public/business-services.js's renderDashboard() computation
// exactly -- same field names, same filters, same reduces -- so a voice
// summary of "how's my business doing" is always numerically identical to
// what the workspace's own dashboard section shows.
function computeBusinessDashboard(editable, period = {}) {
  // Shillings and dollars are never added together: the dashboard totals the currency used most, and names any others.
  // ("How is my nonprofit doing THIS MONTH": the money is for the period asked about; the counts and totals below are overall.)
  const byCurrency = financeTotals(editable.transactions, { from: period.from || "", to: period.to || "" });
  const currencies = Object.keys(byCurrency).sort((a, b) => (byCurrency[b].incomeCount + byCurrency[b].expenseCount) - (byCurrency[a].incomeCount + byCurrency[a].expenseCount));
  const currency = currencies[0] || "USD";
  const income = byCurrency[currency]?.income || 0;
  const expenses = byCurrency[currency]?.expenses || 0;
  // Found live: extractLeadArgs only lowercases the regex-fallback branch --
  // a structured tool-call arg (args.type: "Donor") is stored verbatim, so a
  // naturally-capitalized lead type fell into "others" below instead of its
  // real bucket. Same case-sensitivity bug class already fixed for
  // unpaidInvoices/grantsAwarded, fixed the same way: compare lowercased.
  const leadType = row => String(row.type || "").toLowerCase();
  const customers = editable.leads.filter(row => leadType(row) === "customer").length;
  const donors = editable.leads.filter(row => leadType(row) === "donor").length;
  const sponsors = editable.leads.filter(row => leadType(row) === "sponsor").length;
  const volunteers = editable.leads.filter(row => leadType(row) === "volunteer").length;
  // Real estate lead types get their own explicit counts, same as
  // customers/donors/sponsors/volunteers, rather than falling into the
  // generic "others" bucket where a voice summary can't name them clearly.
  const buyers = editable.leads.filter(row => leadType(row) === "buyer").length;
  const sellers = editable.leads.filter(row => leadType(row) === "seller").length;
  const tenants = editable.leads.filter(row => leadType(row) === "tenant").length;
  const landlords = editable.leads.filter(row => leadType(row) === "landlord").length;
  // Any type outside the ones counted above (e.g. "member"/"congregant" for
  // a church, or "client" from a conversational intake) is still real,
  // saved data -- counted here so it never silently disappears from the
  // summary, rather than hardcoding every new church/industry word as its
  // own bucket.
  const others = editable.leads.filter(row => !["customer", "donor", "sponsor", "volunteer", "buyer", "seller", "tenant", "landlord"].includes(leadType(row))).length;
  // Found live (follow-up sweep): this summed every line item's total across ALL currencies with no
  // bucketing, then the caller hard-prefixed the result with a literal "$" -- the same "mixed
  // magnitudes under one mislabeled total" shape already fixed for grants and listings just below.
  // Bucket by each item's own currency (defaulting missing/legacy data to USD) and report the
  // dominant one plus any others, still rounding each line to the cent before summing (matches the
  // invoice PDF export's own fix) so a bucket's total can never drift from what a generated invoice
  // actually shows, even by a cent, for a fractional-cent unit price.
  const invoiceTotals = {};
  for (const item of editable.invoiceItems) {
    const itemCurrency = String(item.currency || "USD").toUpperCase();
    invoiceTotals[itemCurrency] = Math.round(((invoiceTotals[itemCurrency] || 0) + item.quantity * item.unitPrice) * 100) / 100;
  }
  const invoiceTotalEntries = Object.entries(invoiceTotals).sort((a, b) => b[1] - a[1]);
  const invoiceCurrency = invoiceTotalEntries[0]?.[0] || "USD";
  const invoiceTotal = invoiceTotalEntries[0]?.[1] || 0;
  const otherInvoiceCurrencies = invoiceTotalEntries.slice(1).map(([entryCurrency]) => entryCurrency);
  // Found live: same case-sensitivity bug already fixed below for
  // grant.status -- invoice.status is also freeform text, so a naturally
  // typed "Paid" (capital P) never matched this exact-lowercase check and
  // that invoice silently stayed counted as unpaid forever.
  const unpaidInvoices = editable.invoices.filter(invoice => String(invoice.status || "").toLowerCase() !== "paid").length;
  // Found live (business/CRM audit): both totals used to sum grant.amount across ALL grants with no
  // per-currency bucketing, then the caller hard-prefixed both with a literal "$" -- a real dollar
  // amount mixed with an unrelated currency's magnitude under one mislabeled total, the same shape
  // already fixed for activeListingTotals just below. Bucket by each grant's own currency (defaulting
  // missing/legacy data to USD) and report the dominant one plus any others.
  const grantRequestedTotals = {}; const grantAwardedTotals = {};
  for (const grant of editable.grants) {
    const grantCurrency = String(grant.currency || "USD").toUpperCase();
    grantRequestedTotals[grantCurrency] = Math.round(((grantRequestedTotals[grantCurrency] || 0) + (Number(grant.amount) || 0)) * 100) / 100;
    // Found live: grant.status is freeform text with no normalization --
    // "Awarded" (capitalized, exactly how a natural "set the grant status to
    // Awarded" phrase gets stored) never matches this exact-lowercase check,
    // so a correctly-marked grant's amount silently vanishes from the
    // awarded total with no error or indication.
    if (String(grant.status || "").toLowerCase() === "awarded") {
      grantAwardedTotals[grantCurrency] = Math.round(((grantAwardedTotals[grantCurrency] || 0) + (Number(grant.amount) || 0)) * 100) / 100;
    }
  }
  const grantRequestedEntries = Object.entries(grantRequestedTotals).sort((a, b) => b[1] - a[1]);
  const grantsRequestedCurrency = grantRequestedEntries[0]?.[0] || "USD";
  const grantsRequested = grantRequestedEntries[0]?.[1] || 0;
  const otherGrantRequestedCurrencies = grantRequestedEntries.slice(1).map(([entryCurrency]) => entryCurrency);
  const grantAwardedEntries = Object.entries(grantAwardedTotals).sort((a, b) => b[1] - a[1]);
  const grantsAwardedCurrency = grantAwardedEntries[0]?.[0] || "USD";
  const grantsAwarded = grantAwardedEntries[0]?.[1] || 0;
  const otherGrantAwardedCurrencies = grantAwardedEntries.slice(1).map(([entryCurrency]) => entryCurrency);
  // Found live: same case-sensitivity bug already fixed above for
  // unpaidInvoices/grantsAwarded -- task.status is also freeform text (see
  // extractTaskStatusArgs), so a naturally typed "Done"/"Complete" (capital)
  // never matched this exact-lowercase check and that task stayed counted as
  // open forever.
  const openTasks = editable.tasks.filter(task => { const status = String(task.status || "").toLowerCase(); return status !== "done" && status !== "complete"; }).length;
  const upcomingAppointments = editable.appointments.filter(appointment => appointment.status !== "cancelled").length;
  const listings = editable.listings || [];
  // Case-insensitive, matching extractListingArgs' own normalization fix --
  // a defense-in-depth for any already-saved or externally-written record
  // whose status wasn't normalized at write time (e.g. a direct API write).
  const listingStatus = listing => String(listing.status || "").toLowerCase();
  const activeListings = listings.filter(listing => listingStatus(listing) === "active").length;
  const pendingListings = listings.filter(listing => listingStatus(listing) === "pending" || listingStatus(listing) === "under-contract").length;
  const soldListings = listings.filter(listing => listingStatus(listing) === "sold").length;
  // Found live: this used to sum every active listing's price together
  // regardless of currency, then the caller labeled the whole total with the
  // WORKSPACE'S TRANSACTION currency (an unrelated field) -- a $450,000 USD
  // listing next to a KES-priced one, or a listing worth-total displayed
  // under a currency with no bearing on any listing's actual price. Bucket
  // by each listing's own currency (defaulting missing/legacy data to USD,
  // its prior implicit assumption) and report the dominant one plus any
  // others, matching the transaction currency/otherCurrencies pattern above.
  const activeListingTotals = {};
  for (const listing of listings) {
    if (listingStatus(listing) !== "active") continue;
    const listingCurrency = String(listing.currency || "USD").toUpperCase();
    activeListingTotals[listingCurrency] = Math.round(((activeListingTotals[listingCurrency] || 0) + (Number(listing.price) || 0)) * 100) / 100;
  }
  const listingCurrencyEntries = Object.entries(activeListingTotals).sort((a, b) => b[1] - a[1]);
  const activeListingCurrency = listingCurrencyEntries[0]?.[0] || "USD";
  const activeListingValue = listingCurrencyEntries[0]?.[1] || 0;
  const otherListingCurrencies = listingCurrencyEntries.slice(1).map(([entryCurrency]) => entryCurrency);
  return {
    netIncome: income - expenses, income, expenses, currency, otherCurrencies: currencies.slice(1),
    customers, donors, sponsors, volunteers, buyers, sellers, tenants, landlords, others,
    invoiceTotal, invoiceCurrency, otherInvoiceCurrencies, unpaidInvoices,
    grantsRequested, grantsRequestedCurrency, otherGrantRequestedCurrencies,
    grantsAwarded, grantsAwardedCurrency, otherGrantAwardedCurrencies,
    openTasks, totalTasks: editable.tasks.length,
    upcomingAppointments,
    totalListings: listings.length, activeListings, pendingListings, soldListings, activeListingValue, activeListingCurrency, otherListingCurrencies
  };
}

// Classifies a command into exactly one business sub-intent, or null if the
// command isn't business-shaped at all. The order and exclusions here are
// load-bearing -- see each flag's inline note -- and must stay in sync with
// server.js's legacy nexus_business_assistant handler, which uses this same
// function (rather than a second, hand-maintained copy of these regexes).
// (the insight reads -- cash outlook, follow-ups due, deadlines due, people served, volunteer hours -- are in insights.js; "how are we doing" is the dashboard)
const INSIGHT_READS = insights.INSIGHT_INTENTS.filter(intent => intent !== "howAreWeDoing");
const READ_INTENTS = new Set(["dashboard", "list", "financeSummary", "donationSummary", "listListings", ...crmVoice.CRM_READ_INTENTS, ...INSIGHT_READS, ...financeVoice.FINANCE_READ_INTENTS, ...programsVoice.PROGRAM_READ_INTENTS, ...operationsVoice.OPERATIONS_READ_INTENTS, ...scheduleVoice.SCHEDULE_READ_INTENTS, ...campaignVoice.CAMPAIGN_READ_INTENTS, ...pipelineVoice.PIPELINE_READ_INTENTS, ...sequenceVoice.SEQUENCE_READ_INTENTS, ...pagesVoice.PAGE_READ_INTENTS, ...planVoice.PLAN_READ_INTENTS]);

function classify(command = "") {
  // A request about the person's own outside-tool automations ("send new customer Grace to my sales sheet automation", "show my automations", "connect Zapier") is the automations', never a business request: the
  // words "new customer" in it read as adding a customer, and a person with no business workspace was told they had nowhere to put it.
  if (automationCommands.parseTrigger(command) || automationCommands.isList(command) || automationCommands.isOpen(command)) return null;
  // The finished "set up my front desk" interview (front-desk-setup.js): its own fixed sentence, sent by the page with the answers; never a sentence a person says
  const setupIntent = frontDeskSetup.classifySetup(command);
  if (setupIntent) return setupIntent;
  // Kyro for Business plans (plan-voice.js): before the pages, whose "web chat" would otherwise take "subscribe to the web chat plan"
  const planIntent = planVoice.classifyPlan(command);
  if (planIntent) return planIntent;
  // Questions about how the organisation is doing, money to cover expenses, who needs a follow-up, funding deadlines, people served and volunteer hours come before the general word-matching below, which
  // would otherwise read "customers or donors" as a list request and "log 3 volunteer hours for Joy" as a new person called by that whole phrase.
  // Follow-up sequences come before the front desk: a sequence is named by its own word, and its name may hold another command's word ("Quote Follow-up" is not the quotes) (sequences-voice.js).
  const sequence = sequenceVoice.classifySequence(command);
  if (sequence) return sequence;
  // Pages the owner's customers can open: a landing page, a form, a survey, a booking page (pages-voice.js).
  const pageIntent = pagesVoice.classifyPage(command);
  if (pageIntent) return pageIntent;
  // The front desk comes first: "who can I call back" is the people who agreed to calls, not the follow-ups that are due (scheduling-voice.js keeps its phrases narrow).
  const schedule = scheduleVoice.classifySchedule(command);
  if (schedule) return schedule;
  // Campaigns and who agreed to get messages (campaigns-voice.js).
  const campaign = campaignVoice.classifyCampaign(command);
  if (campaign) return campaign;
  // Deals, the pipeline, tags and a contact's notes and history (pipeline-voice.js).
  const pipeline = pipelineVoice.classifyPipeline(command);
  if (pipeline) return pipeline;
  const insight = insights.classifyInsight(command);
  if (insight === "howAreWeDoing") return "dashboard";
  if (insight) return insight;
  // Bills, a bank balance, budgets, pledges, restricted funds and the margin and campaign calculators (finance-voice.js).
  const finance = financeVoice.classifyFinance(command);
  if (finance) return finance;
  // Volunteer hours and skills, participants' consent, services, results, goals and the impact report (programs-voice.js).
  const programs = programsVoice.classifyPrograms(command);
  if (programs) return programs;
  // The register of licences and other papers that expire, the inventory, where contacts came from, and what a contract or grant carries (operations-voice.js).
  const operations = operationsVoice.classifyOperations(command);
  if (operations) return operations;
  // "church"/"congregation"/"parish"/"ministry" (in the congregational sense,
  // not a government ministry -- server.js's legacy weather/safety code uses
  // "ministry" the government way, in a completely different command shape,
  // so there is no real collision here) let a church or faith community use
  // this same workspace with its own words rather than being forced to say
  // "business" or "nonprofit".
  const BUSINESS_WORKSPACE_NOUN = "(?:business(?:es)?|nonprofit|non-profit|ngo|church(?:es)?|congregation|parish|admin[- ]assistant|workspace)s?";
  // ("a business summary", "a summary of my business", "a business summary for Kyro Test Workspace": found by the live voice test, the voice model adds the workspace's name and this was refused as "could not tell what to do")
  const wantsBusinessDashboard = (/\b(business|nonprofit|church|congregation|parish)\b/i.test(command) && /\b(dashboard|doing|performing|performance summary|financial summary|business summary|summary of (?:my|our|the) (?:business|nonprofit|church|congregation|parish))\b/i.test(command))
    || (/\b(?:summary|overview)\b/i.test(command) && /\bworkspace\b/i.test(command) && !/\b(?:farm|weather|health|drone|field)\b/i.test(command))
    // "Give me a quick rundown of the business", "an overview of my nonprofit", "a snapshot of our business" (the owner's own records: "an overview of business structures" is not this)
    || /\b(?:run-?down|overview|snapshot|round-?up)\s+of\s+(?:my|our|the)\s+(?:business|nonprofit|church|congregation|parish)\b/i.test(command);
  // "We were promised a grant of 3000 dollars from the Hope Foundation due next March", "we were awarded a grant": a grant said as news is a grant to log (it still asks for a yes)
  const saysGotGrant = /\b(?:we|i)\s+(?:were|was|got|received|have been|won|have won|are getting|will get|were told we(?:'ll| will) get)\b[^.?!]{0,25}\b(?:promised|awarded|given|offered|a|an)\s+(?:a |an )?(?:grant|funding)\b/i.test(command) && !/\?/.test(command);
  // "Open the business workspace" / "go to my nonprofit" (found on production: refused with "I could not tell what to do with that in your business records"): it is answered with the person's
  // workspaces, the same as "show my business workspace". Only the business-type words count here, not the bare word "workspace" ("open the farm workspace" is the farm window).
  const wantsOpenBusiness = /\b(?:open|go to)\s+(?:the|my)\s+(?:business(?:es)?|nonprofit|non-profit|ngo|church(?:es)?|congregation|parish)\b/i.test(command);
  const wantsList = (
    wantsOpenBusiness
    || (/\b(list|show)\b/i.test(command) && new RegExp(`\\b${BUSINESS_WORKSPACE_NOUN}\\b`, "i").test(command))
    || new RegExp(`\\b(?:which|what)\\s+${BUSINESS_WORKSPACE_NOUN}\\b`, "i").test(command)
    || new RegExp(`\\b${BUSINESS_WORKSPACE_NOUN}\\b.{0,20}\\bdo i have\\b`, "i").test(command)
  ) && !/\b(start|create|new|set ?up|begin)\b/i.test(command);
  // "How do I find customers for my new business?" / "How do I start a business?" are questions for the checked guide ("new" is in "new business", "start" in "start a business"); found by the live voice audit,
  // where the first asked "What is the name of the customer to add?" and, with a workspace, the second would have offered to start one.
  const askingHow = /^\s*(?:please\s+)?(?:how (?:do|can|could|should|would|to)\b|ways? to\b|what(?:'s| is| are) (?:the )?(?:best|good|some)\b|(?:what|which)\b[^.?!]{0,60}\b(?:should|do|can|could|would) (?:i|we)\b)/i.test(command);
  const wantsAddLead = /\b(?:add|create|new|log|track)\b/i.test(command) && /\b(customer|donor|lead|sponsor|volunteer|client|participant|member|congregant|buyer|seller|tenant|landlord)s?\b/i.test(command) && !/\btask\b/i.test(command) && !/\b(?:appointment|showing|viewing|site visit|open house)\b/i.test(command)
    && !askingHow
    // "Create a volunteer coordination plan" or "a donor stewardship plan" is a plan about people, not a new person to add.
    && !/\b(?:plan|strategy|outline|handbook|programme|program)\b/i.test(command)
    // "Create a client intake form" / "an application checklist for participants" is a document, not a new person
    && !/\b(?:intake form|forms?|checklist|agreement|contract|documents?)\b/i.test(command);
  // "I sold 5 bags of maize for 6000 shillings", "we spent KES 2,000 on seed": first person, a money verb and an amount written with its currency.
  const saysWhatHappened = (/\b(?:i|we)\s+(?:just\s+)?(?:sold|spent|paid|bought|earned|received)\b/i.test(command) || /\bnime(?:uza|tumia|nunua|lipa|pokea)\b/i.test(command)
    // the subject is often left out when speaking: "Received a 1000 dollar donation from Maria Chen for the youth program", "Got a 500 dollar gift from Pat"
    || (/\b(?:received|got)\b[^.?!]{0,40}\b(?:donation|gift|contribution)\b/i.test(command) && !/\b(?:pledg\w*|bill|invoice)\b/i.test(command))) && amountWithCurrency(command) !== null;
  const wantsLogTransaction = (/\b(?:log|record|add|track)\b/i.test(command) && /\b(expense|income|transaction|payment|donation|sale|revenue)\b/i.test(command)) || saysWhatHappened;
  // "How much did I spend on seed this month?", "Show me my income this week": a question about the money already logged.
  const wantsFinanceSummary = !wantsLogTransaction && !/\b(?:listings?|propert(?:y|ies)|houses|homes|condos|apartments|townhouses|duplexes)\b/i.test(command) && !/\b(?:log|record|track|create|start|new)\b|\badd\b(?!\s+up)/i.test(command)
    && /\b(?:how much|total|summary|summari[sz]e|what (?:is|are|was|were|did|have)|show|tell me|list|give me)\b/i.test(command)
    // "make" is a money word only in "how much do I make"; as the opening request ("Make a list of the documents I need to get an ID") it is the verb of a thing to be made (found on the live site on 27 October 2026: a guest heard that they had no business workspace)
    && /\b(?:my|our|i|we)\b/i.test(command) && /\b(?:expenses?|income|sales|revenue|profit|spen[dt]|earn(?:ed|ings)?|make|made|sell|sold)\b/i.test(command.replace(/^\s*(?:please\s+)?(?:(?:hey\s+)?(?:kyro|nexus)[,.]?\s+)?(?:(?:can|could|would|will) you\s+)?make\s+(?:me\s+)?(?:an?|the|my|some)\b/i, " "));
  const wantsAddInvoiceItem = /\binvoice\b/i.test(command) && /\b(?:line[- ]?item|item)s?\b/i.test(command) && /\b(?:add|include)\b/i.test(command);
  const wantsGenerateInvoicePdf = !wantsAddInvoiceItem && /\binvoice\b/i.test(command) && /\b(?:generate|print|export|make)\b/i.test(command) && /\b(pdf|receipt)\b/i.test(command);
  const wantsCreateInvoice = !wantsAddInvoiceItem && !wantsGenerateInvoicePdf && /\b(invoice|receipt)\b/i.test(command) && /\b(?:create|add|start|open|new)\b/i.test(command);
  // ("add a contract with City Parks for 20000 dollars" tracks a contract as a funding opportunity; "create a service contract" is a document, so only add/track/log/record and a named counterparty count)
  const wantsAddGrant = (/\b(?:add|create|new|log|track)\b/i.test(command) && /\b(grant|funding)\b/i.test(command))
    || saysGotGrant
    || (/\b(?:add|track|log|record)\b/i.test(command) && /\b(?:contract|rfp|bid|tender)\b\s+(?:with|from|for|at)\b/i.test(command) && !/\b(?:agreement|template|form|document)\b/i.test(command));
  const wantsUpdateGrantStatus = /\b(?:mark|update|set|change)\b/i.test(command) && /\bgrant\b/i.test(command);
  const wantsAddTask = /\b(?:add|create|new)\b/i.test(command) && /\btask\b/i.test(command);
  const wantsUpdateTaskStatus = !wantsAddTask && /\b(?:mark|update|set|change|complete|finish)\b/i.test(command) && /\btask\b/i.test(command);
  const wantsSyncAppointment = /\bsync\b/i.test(command) && /\b(appointment|calendar)\b/i.test(command);
  const wantsAddAppointment = !wantsSyncAppointment && /\b(?:add|schedule|create|book|arrange|set up|new)\b/i.test(command) && (/\bappointment\b/i.test(command) || /\b(?:showing|viewing|site visit|open house)\b/i.test(command));
  // Core-essentials real estate support: property listings. "list a
  // property"/"add a listing" is a creation verb here, distinct from
  // wantsList's read-only "list my businesses" (a different noun entirely,
  // so there is no collision) and from wantsListListings below (excluded by
  // requiring the absence of a read-style word first).
  // Found live: the single most natural real-estate phrasing -- "List 123
  // Main Street for $450,000" -- names neither "listing" nor "property" at
  // all, so it fell through to the generic create-workspace fallback.
  // Widened with a real street-address pattern as an alternate noun signal.
  const looksLikeStreetAddress = /\b\d+\s+[a-z0-9.'-]+(?:\s+[a-z0-9.'-]+){0,4}\s+(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|way|court|ct|boulevard|blvd|place|pl)\b/i.test(command);
  const wantsAddListing = /\b(?:add|create|new|list)\b/i.test(command) && (/\b(listing|property)\b/i.test(command) || looksLikeStreetAddress) && !/\b(?:my|show|what|which)\b/i.test(command);
  // "Mark 123 Main Street as sold": a street address with a status word is a listing status change even without the word "listing".
  const wantsUpdateListingStatus = !wantsAddListing && /\b(?:mark|update|set|change)\b/i.test(command)
    && (/\b(listing|property)\b/i.test(command) || (looksLikeStreetAddress && new RegExp(`\\b${LISTING_STATUS_WORDS}\\b`, "i").test(command)));
  const wantsListListings = !wantsAddListing && !wantsUpdateListingStatus && /\b(listings?|properties|houses|homes|condos|apartments|townhouses|duplexes)\b/i.test(command) && /\b(?:show|list|what|which|my|do i have)\b/i.test(command);
  const wantsGenerateDocuments = /\b(?:create|generate|draft|make)\b/i.test(command) && /\b(service agreement|contract|intake form|client intake|application checklist)\b/i.test(command);
  const wantsGenerateBusinessPlanPdf = /\bbusiness plan\b/i.test(command) && /\b(?:generate|print|export|make)\b/i.test(command) && /\b(pdf|document)\b/i.test(command);
  const wantsGenerateMarketing = /\b(?:create|generate|make|draft)\b/i.test(command) && /\b(flyer|newsletter|promotional email|marketing email|marketing material|marketing content|marketing draft|social(?: media)? (?:posts?|captions?)|(?:facebook|instagram|linkedin|twitter|tiktok|whatsapp) posts?|advertisements?|adverts?|web ?site (?:copy|content|page|text)|web ?page|landing page)\b/i.test(command);
  // Confirmed live: business.manage/business.query already existed for every
  // OTHER business operation, but "strategy" (service.js's operation===
  // "strategy", which calls strategy.js's real agent-profile templates --
  // investor pitch, marketing strategy, grant strategy, and 12 more) was only
  // ever reachable from the dashboard's own "Generate" button
  // (public/business-services.js), which posts straight to the REST endpoint
  // and never goes through this classifier. A typed/spoken "help me draft an
  // investor pitch strategy" had no route to it at all. Excludes the other
  // generate-* intents' own phrasing (an "intake form"/"business plan pdf"/
  // "marketing flyer" request should still resolve to those, not this).
  // Found live: this only ever matched a literal compound "X strategy" (or a
  // handful of other exact nouns), rejecting the tool's own marquee phrases
  // and the natural way a person actually names each of strategy.js's 12
  // real agent profiles -- "Draft a grant proposal", "Help with a financial
  // literacy plan for my business", "Create a government partnership plan",
  // "Draft a donor stewardship plan" all returned null and fell to a
  // non-sequitur "what should I call this workspace?" fallback. Widened to
  // the real profile names/purposes (grant writing, donor relations,
  // volunteer coordination, financial literacy, minority/women/black/brown-
  // owned business development, government/public-sector partnership,
  // investor/product/operations/research/technical/content) rather than
  // only their "X strategy" form.
  const wantsGenerateStrategy = !wantsGenerateDocuments && !wantsGenerateBusinessPlanPdf && !wantsGenerateMarketing &&
    /\b(?:create|generate|draft|write|make|help (?:me )?(?:with|write|draft))\b/i.test(command) &&
    /\b(strategy|strategic plan|pitch|investor pitch|pitch deck|business plan outline|marketing strategy|marketing plan|grant strategy|grant proposal|grant writing|donor strategy|donor relations|donor stewardship|fundraising strategy|fundraising plan|volunteer strategy|volunteer coordination|financial plan|financial literacy|partnership strategy|partnership plan|government partnership|public[\s-]?sector partnership|minority[\s-]?owned|women[\s-]?owned|black[\s-]?owned|brown[\s-]?owned|business development plan|launch plan|launch kit|product (?:plan|roadmap)|operations plan|research plan|technical plan|content (?:plan|strategy))\b/i.test(command);
  // A real, conversational client/customer/congregant intake -- captures a
  // name, contact and stated need as a persisted lead row -- is distinct from
  // wantsGenerateDocuments' "create an intake form" (a blank, unfilled
  // Markdown template for someone to print and hand-fill). Excluding "form"
  // keeps the two from colliding.
  const wantsPerformIntake = /\b(?:perform|start|take|record|do|complete|begin)\b/i.test(command) && /\bintake\b/i.test(command) && !/\bform\b/i.test(command);
  // Narrower than server.js's own bare fallback (which assumes ANY command
  // reaching that handler is business-related, since the model already chose
  // the tool) -- this classifier is also reached from a deterministic fast
  // path that runs BEFORE any tool selection, against every typed command in
  // the app, so it must not swallow unrelated text into a bogus "create a
  // workspace called <command>" plan. Require an explicit start/create verb
  // alongside the business/nonprofit/church word.
  // "Create a business plan for my bakery" asks for a plan, not for a workspace called by that whole sentence, so a plan, proposal or strategy word is not a workspace request.
  // "Start a workspace" / "set up my workspace" / "create a new workspace" (found on production: it reached the AI model, which planned a document and failed): the bare word counts only right after
  // the verb and an article, so "start the farm workspace" is still the farm window.
  const wantsBareWorkspace = /\b(?:start|create|set ?up|begin|make)\s+(?:me\s+)?(?:a|an|my|the)?\s*(?:new\s+)?workspace\b/i.test(command);
  const wantsCreateWorkspace = ((/\b(business|nonprofit|non-profit|ngo|church|congregation|parish)\b/i.test(command) && /\b(start|create|new|set ?up|begin)\b/i.test(command)) || wantsBareWorkspace)
    && !/\b(?:plan|proposal|strategy|pitch|forecast|budget)\b/i.test(command) && !askingHow;

  // Reading the workspace back ("who are my customers", "who owes me money") and the two small changes an owner makes most (mark an invoice paid, set a follow-up day).
  const crmIntent = crmVoice.classifyCrm(command);
  if (crmIntent) return crmIntent;
  // "Show my donations", "How much have donors given", "What did Maria Chen donate" (a question about gifts already logged; "record a donation ..." is a log).
  const wantsDonationSummary = !wantsLogTransaction && !/\b(?:log|record|add|track|create|start|new)\b/i.test(command)
    && /\b(?:donations?|donated|donate|donors? (?:have |has )?(?:given|gave))\b/i.test(command) && /\b(?:show|list|what|how much|total|who|tell me|give me)\b/i.test(command);
  if (wantsBusinessDashboard) return "dashboard";
  if (wantsDonationSummary) return "donationSummary";
  if (wantsFinanceSummary) return "financeSummary";
  if (wantsList) return "list";
  if (wantsAddLead) return "addLead";
  if (wantsLogTransaction) return "logTransaction";
  if (wantsAddInvoiceItem) return "addInvoiceItem";
  if (wantsGenerateInvoicePdf) return "generateInvoicePdf";
  if (wantsCreateInvoice) return "createInvoice";
  if (wantsAddGrant) return "addGrant";
  if (wantsUpdateGrantStatus) return "updateGrantStatus";
  if (wantsAddTask) return "addTask";
  if (wantsUpdateTaskStatus) return "updateTaskStatus";
  if (wantsSyncAppointment) return "syncAppointment";
  if (wantsAddAppointment) return "addAppointment";
  if (wantsAddListing) return "addListing";
  if (wantsUpdateListingStatus) return "updateListingStatus";
  if (wantsListListings) return "listListings";
  if (wantsPerformIntake) return "performIntake";
  if (wantsGenerateDocuments) return "generateDocuments";
  if (wantsGenerateBusinessPlanPdf) return "generateBusinessPlanPdf";
  if (wantsGenerateMarketing) return "generateMarketing";
  if (wantsGenerateStrategy) return "generateStrategy";
  if (wantsCreateWorkspace) return "createWorkspace";
  return null;
}

function isReadIntent(intent) { return READ_INTENTS.has(intent); }

// Synchronous, no-database precheck for the planner's deterministic fast
// path: classifies the command and, for intents with a field that `run()`
// itself checks before ever calling businessRequest, reproduces that same
// missing-field question so the plan can carry it as `clarification`
// instead of proceeding to confirmation on an incomplete action. Must stay
// in sync with the equivalent early checks inside `run()` above -- each one
// is duplicated here only because `run()`'s checks are guard clauses ahead
// of its first `await`, not because the logic is meaningfully different.
function precheck(command = "", args = {}) {
  const intent = classify(command);
  if (!intent) return { intent: null, toolId: null, clarification: null };
  const toolId = isReadIntent(intent) ? "business.query" : "business.manage";
  let clarification = null;
  if (intent === "addLead") {
    const lead = extractLeadArgs(command, args);
    if (!lead.name) clarification = `What is the name of the ${lead.type} to add?`;
  } else if (intent === "performIntake") {
    const intake = extractIntakeArgs(command, args);
    if (!intake.name) clarification = "What is the name of the person for this intake?";
  } else if (intent === "logTransaction") {
    const transaction = extractTransactionArgs(command, args);
    if (!transaction.amount || transaction.amount <= 0) clarification = `What is the amount for this ${transaction.type}, and in which currency?`;
    else if (!transaction.currency) clarification = `Which currency is ${transaction.amount} in, for example shillings or dollars?`;
    else if (transaction.pledge) clarification = PLEDGE_NOTE;
    else if (transaction.onCredit) clarification = CREDIT_NOTE;
    else if (!transaction.typeKnown) clarification = TYPE_QUESTION(transaction);
  } else if (intent === "addInvoiceItem") {
    const item = extractInvoiceItemArgs(command, args);
    // Found live (business-module follow-up audit): extractInvoiceItemArgs already correctly parses and
    // preserves a real 0 (Number.isFinite(rawPrice) && rawPrice>=0 ? rawPrice : null), but this falsy check
    // treated a legitimate $0 line item (a waived fee, a free add-on shown for transparency -- an ordinary
    // real invoice line, unlike a $0 transaction) the same as "no price given," re-asking forever since
    // every retry re-parses "$0" into unitPrice:0 and hits the same falsy check again -- a genuine dead end
    // with no way to complete the action through voice/chat at all.
    if (item.unitPrice === null) clarification = "What is the unit price for this line item?";
  } else if (scheduleVoice.SCHEDULE_WRITE_INTENTS.includes(intent)) {
    // the question the front desk would ask, before anyone is asked for a yes (nothing here needs the workspace)
    clarification = scheduleVoice.missingFor(intent, command);
  } else if (campaignVoice.CAMPAIGN_WRITE_INTENTS.includes(intent)) {
    clarification = campaignVoice.missingFor(intent, command);
  } else if (intent === "addGrant") {
    const grant = extractGrantArgs(command, args);
    if (!grant.funderName && !grant.program) clarification = "What is the name of the funder or the grant/funding program?";
  } else if (intent === "updateGrantStatus") {
    const statusArgs = extractGrantStatusArgs(command, args);
    if (!statusArgs.status) clarification = "What status should I set this grant to?";
  } else if (intent === "addTask") {
    const task = extractTaskArgs(command, args);
    if (!task.title) clarification = "What is the task?";
  } else if (intent === "updateTaskStatus") {
    const statusArgs = extractTaskStatusArgs(command, args);
    if (!statusArgs.status) clarification = "What status should I set this task to?";
  } else if (intent === "addAppointment") {
    const appointment = extractAppointmentArgs(command, args);
    if (!appointment.title) clarification = "What should I call this appointment?";
  } else if (intent === "addListing") {
    const listing = extractListingArgs(command, args);
    if (!listing.address) clarification = "What is the address of the property to list?";
  } else if (intent === "updateListingStatus") {
    const listing = extractListingArgs(command, args);
    if (!listing.status) clarification = "What status should I set this listing to -- active, pending, sold, or off-market?";
  } else if (intent === "createWorkspace") {
    const businessName = extractBusinessName(command, args);
    if (!businessName) clarification = "What should I call this business or nonprofit workspace?";
  }
  return { intent, toolId, clarification };
}

// Runs a business command end to end: classify -> extract -> (resolve via
// businessRequest) -> confirm -> execute. Returns a plain
// {status, response, ...} object; the caller adds its own envelope fields
// (e.g. server.js's {...common, capability: "business-assistant"}).
// `confirmed` mirrors the legacy handler's own `args.confirmed === true ||
// args.confirmation === true` check -- callers whose own framework already
// gates confirmation before this ever runs (the authoritative runtime's
// business.manage tool, confirmationRequired: true) should simply always
// pass `confirmed: true`.
// canSend: whether this account may send messages to customers (not a guest or a demo account). Scheduling a send for later is refused unless it is exactly true, because the later send is made by the background worker, which cannot see the account.
async function run({ command = "", args = {}, confirmed, businessRequest, timeZone, sendMessage, canSend = false }) {
  if (typeof businessRequest !== "function") throw new Error("A businessRequest bridge function is required.");
  const isConfirmed = confirmed !== undefined ? Boolean(confirmed) : (args.confirmed === true || args.confirmation === true);
  const intent = classify(command);

  // The front desk setup interview's answers (front-desk-setup.js): the chat answers, the opening hours and an Ask Us chat page, in one write after one yes that reads every answer back
  if (intent === "frontDeskSetup") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const editable = resolved.client.data.editable;
    const plan = frontDeskSetup.planFrontDeskSetup({ args, editable, workspace, today: todayIn(new Date(), timeZone) });
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: plan.apply(editable) } });
    return { status: "completed", localOnly: true, response: plan.done, businessRecord: updated?.body || null, summary: plan.done };
  }

  // "Add French to my business phone" (front-desk-setup.js)
  if (intent === "phoneLanguageOn" || intent === "phoneLanguageOff") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const editable = resolved.client.data.editable;
    const plan = frontDeskSetup.planPhoneLanguage({ ...frontDeskSetup.phoneLanguageRequest(command), editable, workspace: resolved.client.data?.info?.businessName || "your workspace" });
    if (plan.response) return { status: "completed", localOnly: true, response: plan.response, summary: plan.response };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: plan.apply(editable) } });
    return { status: "completed", localOnly: true, response: plan.done, businessRecord: updated?.body || null, summary: plan.done };
  }

  // Kyro for Business: what plan the business is on and its phone minutes, and subscribing (a yes first, then a Stripe payment page; the plan starts when Stripe says it is paid)
  if (planVoice.PLAN_READ_INTENTS.includes(intent) || planVoice.PLAN_WRITE_INTENTS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    if (planVoice.PLAN_READ_INTENTS.includes(intent)) {
      const response = planVoice.readPlan(intent, { client: resolved.client, workspace });
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const plan = planVoice.planSubscribe({ command, client: resolved.client, workspace });
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    let made;
    try {
      made = await businessRequest({ method: "POST", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}/checkout`, body: { confirmed: true, consent: true, expectedVersion: resolved.client.version, plan: plan.plan, ...(plan.trial ? { trial: true } : {}) } });
    } catch (error) {
      return { status: "needs-input", response: `I could not make the payment page, so nothing was charged. ${String(error?.message || "").replace(/\s+/g, " ").trim()}`.trim(), missingInformation: [] };
    }
    const url = made?.body?.data?.subscription?.checkoutUrl;
    if (!url) return { status: "needs-input", response: "I could not make the payment page, so nothing was charged.", missingInformation: [] };
    const response = plan.done(url);
    return { status: "completed", localOnly: true, response, businessRecord: made.body, summary: response };
  }

  if (scheduleVoice.SCHEDULE_READ_INTENTS.includes(intent) || scheduleVoice.SCHEDULE_WRITE_INTENTS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const editable = resolved.client.data.editable;
    const now = new Date();
    const ctx = { command, editable, workspace, today: todayIn(now, timeZone), nowTime: timeIn(now, timeZone), formatMoney };
    if (scheduleVoice.SCHEDULE_READ_INTENTS.includes(intent)) {
      const response = scheduleVoice.readSchedule(intent, ctx);
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const plan = scheduleVoice.planScheduleWrite(intent, ctx);
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    // A message to a customer is marked sent only after the sending provider says it went out; a failure is said, and nothing is marked.
    if (plan.send) {
      if (typeof sendMessage !== "function") return { status: "needs-input", response: "I can write the confirmation, but sending a message is not available from here. Use the text or email command with the customer's number or address.", missingInformation: [] };
      try { await sendMessage(plan.send); } catch (error) {
        return { status: "needs-input", response: String(error?.message || "I could not send it, so nothing was sent.").replace(/\s+/g, " "), missingInformation: [] };
      }
    }
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: plan.apply(editable) } });
    return { status: "completed", localOnly: true, response: plan.done, businessRecord: updated?.body || null, summary: plan.done };
  }

  // Campaigns: an approved message to the customers who agreed to get messages, and what came of it (campaigns-voice.js). Each message is counted sent only when the provider says it went out.
  if (campaignVoice.CAMPAIGN_READ_INTENTS.includes(intent) || campaignVoice.CAMPAIGN_WRITE_INTENTS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const editable = resolved.client.data.editable;
    const ctx = { command, editable, workspace, today: todayIn(new Date(), timeZone), formatMoney, nowClock: timeIn(new Date(), timeZone), timeZone: validTimeZone(timeZone || DEFAULT_TIME_ZONE), canSend: canSend === true, language: args?.language || "" };
    if (campaignVoice.CAMPAIGN_READ_INTENTS.includes(intent)) {
      const response = campaignVoice.readCampaign(intent, ctx);
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const plan = campaignVoice.planCampaignWrite(intent, ctx);
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    let apply = plan.apply; let done = plan.done;
    if (plan.sendMany) {
      if (typeof sendMessage !== "function") return { status: "needs-input", response: "I can write the campaign, but sending messages is not available from here, so nothing was sent.", missingInformation: [] };
      const results = [];
      for (const message of plan.sendMany) {
        try { await sendMessage(message); results.push({ ok: true, message }); } catch (error) {
          results.push({ ok: false, message, error: String(error?.message || "not sent").replace(/\s+/g, " ") });
          // sending that is switched off, not set up or refused for this account fails the same way for everyone: stop at the first, instead of failing it fifty times
          if (!results.some(item => item.ok) && /not set up|restricted|cannot send|not available|disabled/i.test(String(error?.message || ""))) break;
        }
      }
      if (!results.some(item => item.ok)) return { status: "needs-input", response: `Nothing was sent. ${results[0]?.error || "The messages could not be sent."}`, missingInformation: [] };
      ({ apply, done } = plan.finish(results));
    }
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: apply(editable) } });
    return { status: "completed", localOnly: true, response: done, businessRecord: updated?.body || null, summary: done };
  }

  // Pages the owner's customers can open (pages-voice.js; the public side is nexus/pages/public-pages.js). Every change asks for a yes first; nothing is sent to anyone from here.
  if (pagesVoice.PAGE_READ_INTENTS.includes(intent) || pagesVoice.PAGE_WRITE_INTENTS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const editable = resolved.client.data.editable;
    const ctx = { command, editable, workspace, today: todayIn(new Date(), timeZone), formatMoney, timeZone: validTimeZone(timeZone || DEFAULT_TIME_ZONE) };
    if (pagesVoice.PAGE_READ_INTENTS.includes(intent)) {
      const response = pagesVoice.readPage(intent, ctx);
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const plan = pagesVoice.planPageWrite(intent, ctx);
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: plan.apply(editable) } });
    return { status: "completed", localOnly: true, response: plan.done, businessRecord: updated?.body || null, summary: plan.done };
  }

  // Follow-up sequences: built and started by voice, sent by the background worker (sequence-sender.js). Every change asks for a yes first; nothing is sent from here.
  if (sequenceVoice.SEQUENCE_READ_INTENTS.includes(intent) || sequenceVoice.SEQUENCE_WRITE_INTENTS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const editable = resolved.client.data.editable;
    const ctx = { command, editable, workspace, today: todayIn(new Date(), timeZone), formatMoney, timeZone: validTimeZone(timeZone || DEFAULT_TIME_ZONE) };
    if (sequenceVoice.SEQUENCE_READ_INTENTS.includes(intent)) {
      const response = sequenceVoice.readSequence(intent, ctx);
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const plan = sequenceVoice.planSequenceWrite(intent, ctx);
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: plan.apply(editable) } });
    return { status: "completed", localOnly: true, response: plan.done, businessRecord: updated?.body || null, summary: plan.done };
  }

  // The sales pipeline: deals and their stages, tags, and the notes and history of a contact (pipeline-voice.js). Every change asks for a yes first.
  if (pipelineVoice.PIPELINE_READ_INTENTS.includes(intent) || pipelineVoice.PIPELINE_WRITE_INTENTS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const editable = resolved.client.data.editable;
    const ctx = { command, editable, workspace, today: todayIn(new Date(), timeZone), formatMoney };
    if (pipelineVoice.PIPELINE_READ_INTENTS.includes(intent)) {
      const response = pipelineVoice.readPipeline(intent, ctx);
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const plan = pipelineVoice.planPipelineWrite(intent, ctx);
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: plan.apply(editable) } });
    return { status: "completed", localOnly: true, response: plan.done, businessRecord: updated?.body || null, summary: plan.done };
  }

  if (operationsVoice.OPERATIONS_READ_INTENTS.includes(intent) || operationsVoice.OPERATIONS_WRITE_INTENTS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const editable = resolved.client.data.editable;
    const today = todayIn(new Date(), timeZone);
    const ctx = { command, editable, workspace, today, formatMoney, normalize: normalizeSpokenText };
    if (operationsVoice.OPERATIONS_READ_INTENTS.includes(intent)) {
      const response = operationsVoice.readOperations(intent, ctx);
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const plan = operationsVoice.planOperationsWrite(intent, ctx);
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: plan.apply(editable) } });
    return { status: "completed", localOnly: true, response: plan.done, businessRecord: updated?.body || null, summary: plan.done };
  }

  if (programsVoice.PROGRAM_READ_INTENTS.includes(intent) || programsVoice.PROGRAM_WRITE_INTENTS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const editable = resolved.client.data.editable;
    const today = todayIn(new Date(), timeZone);
    const ctx = { command, editable, workspace, today, formatMoney, normalize: normalizeSpokenText };
    if (programsVoice.PROGRAM_READ_INTENTS.includes(intent)) {
      const response = programsVoice.readPrograms(intent, ctx);
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const plan = programsVoice.planProgramWrite(intent, ctx);
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: plan.apply(editable) } });
    return { status: "completed", localOnly: true, response: plan.done, businessRecord: updated?.body || null, summary: plan.done };
  }

  if (financeVoice.FINANCE_READ_INTENTS.includes(intent) || financeVoice.FINANCE_WRITE_INTENTS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const editable = resolved.client.data.editable;
    const today = todayIn(new Date(), timeZone);
    const ctx = { command, editable, workspace, today, formatMoney, amountOf: amountWithCurrency, normalize: normalizeSpokenText };
    if (financeVoice.FINANCE_READ_INTENTS.includes(intent)) {
      const response = financeVoice.readFinance(intent, ctx);
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const plan = financeVoice.planFinanceWrite(intent, ctx);
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: plan.apply(editable) } });
    return { status: "completed", localOnly: true, response: plan.done, businessRecord: updated?.body || null, summary: plan.done };
  }

  if (INSIGHT_READS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const response = insights.readInsight(intent, { command, editable: resolved.client.data.editable, workspace, today: todayIn(new Date(), timeZone), formatMoney, leadTypeWanted: crmVoice.leadTypeWanted });
    return { status: "completed", localOnly: true, response, summary: response };
  }

  if (crmVoice.CRM_READ_INTENTS.includes(intent) || crmVoice.CRM_WRITE_INTENTS.includes(intent)) {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    const workspace = resolved.client.data?.info?.businessName || "your workspace";
    const editable = resolved.client.data.editable;
    const today = todayIn(new Date(), timeZone);
    if (crmVoice.CRM_READ_INTENTS.includes(intent)) {
      const response = crmVoice.readCrm(intent, { command, editable, workspace, today, formatMoney });
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const plan = crmVoice.planCrmWrite(intent, { command, editable, workspace, today, formatMoney });
    if (plan.response) return plan.info ? { status: "completed", localOnly: true, response: plan.response, summary: plan.response } : { status: "needs-input", response: plan.response, missingInformation: plan.missingInformation || [] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: plan.prompt };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable: plan.apply(editable) } });
    return { status: "completed", localOnly: true, response: plan.done, businessRecord: updated?.body || null, summary: plan.done };
  }

  if (intent === "dashboard") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) {
      return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one.", missingInformation: ["businessName"] };
    }
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const period = periodIn(command, new Date(), timeZone);
    const dashboard = computeBusinessDashboard(resolved.client.data.editable, period);
    // Found live: listings have no currency field of their own and are
    // always created/shown as USD elsewhere (see the other formatMoney("USD",
    // listing.price) call sites in this file) -- but this line was labeling
    // activeListingValue with dashboard.currency, which is picked from the
    // business's transaction ledger and can be a completely different
    // currency (e.g. a business that logs its day-to-day income in KES would
    // have a $250,000 USD listing spoken back as "worth KES 250,000").
    const listingPhrase = dashboard.totalListings
      ? ` ${dashboard.activeListings} active listing${dashboard.activeListings === 1 ? "" : "s"} worth ${formatMoney(dashboard.activeListingCurrency, dashboard.activeListingValue)}${dashboard.otherListingCurrencies.length ? `, not counting listings in ${dashboard.otherListingCurrencies.join(", ")}` : ""}, ${dashboard.pendingListings} pending, ${dashboard.soldListings} sold;`
      : "";
    const buyerSellerPhrase = (dashboard.buyers || dashboard.sellers || dashboard.tenants || dashboard.landlords)
      ? ` ${dashboard.buyers} buyer${dashboard.buyers === 1 ? "" : "s"}, ${dashboard.sellers} seller${dashboard.sellers === 1 ? "" : "s"}${dashboard.tenants ? `, ${dashboard.tenants} tenant${dashboard.tenants === 1 ? "" : "s"}` : ""}${dashboard.landlords ? `, ${dashboard.landlords} landlord${dashboard.landlords === 1 ? "" : "s"}` : ""};`
      : "";
    const response = `Here is the performance summary for "${workspaceName}"${period.from ? ` ${period.label}` : ""}: net income ${formatMoney(dashboard.currency, dashboard.netIncome)} (income ${formatMoney(dashboard.currency, dashboard.income)}, expenses ${formatMoney(dashboard.currency, dashboard.expenses)}${dashboard.otherCurrencies.length ? `, not counting entries in ${dashboard.otherCurrencies.join(", ")}` : ""});${listingPhrase} ${dashboard.customers} customer${dashboard.customers === 1 ? "" : "s"}, ${dashboard.donors} donor${dashboard.donors === 1 ? "" : "s"}, ${dashboard.sponsors} sponsor${dashboard.sponsors === 1 ? "" : "s"}, ${dashboard.volunteers} volunteer${dashboard.volunteers === 1 ? "" : "s"}${dashboard.others ? `, ${dashboard.others} other contact${dashboard.others === 1 ? "" : "s"} (members, clients, and similar)` : ""};${buyerSellerPhrase} ${formatMoney(dashboard.invoiceCurrency, dashboard.invoiceTotal)} invoiced${dashboard.otherInvoiceCurrencies.length ? `, not counting invoices in ${dashboard.otherInvoiceCurrencies.join(", ")}` : ""} with ${dashboard.unpaidInvoices} invoice${dashboard.unpaidInvoices === 1 ? "" : "s"} not marked paid; ${formatMoney(dashboard.grantsRequestedCurrency, dashboard.grantsRequested)} in grants tracked${dashboard.otherGrantRequestedCurrencies.length ? `, not counting grants in ${dashboard.otherGrantRequestedCurrencies.join(", ")}` : ""}, ${formatMoney(dashboard.grantsAwardedCurrency, dashboard.grantsAwarded)} awarded${dashboard.otherGrantAwardedCurrencies.length ? `, not counting awarded grants in ${dashboard.otherGrantAwardedCurrencies.join(", ")}` : ""}; ${dashboard.openTasks} of ${dashboard.totalTasks} tasks not yet done; ${dashboard.upcomingAppointments} active appointment${dashboard.upcomingAppointments === 1 ? "" : "s"}.${period.from ? ` The income and expenses are for ${period.label}; the contacts, invoices, grants and tasks are totals so far.` : ""}`;
    return { status: "completed", localOnly: true, response, businessDashboard: dashboard, summary: response };
  }

  // "Show my donations", "How much have donors given": the donations logged in the workspace, per currency (never added across currencies) and per giver when one was named.
  if (intent === "donationSummary") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) {
      const response = "You have no business or nonprofit workspace yet, so no donations are recorded. Tell me its name and I can start one.";
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const gifts = (resolved.client.data.editable.transactions || []).filter(row => row.type === "income" && (row.category === "donation" || /\bdonat(?:ion|ed)\b/i.test(row.description || "")));
    if (!gifts.length) {
      const response = `No donations are logged in "${workspaceName}" yet. Say, for example, "record a donation of 50 dollars from Maria Chen".`;
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const byCurrency = new Map();
    for (const gift of gifts) {
      const code = String(gift.currency || "USD").toUpperCase();
      const entry = byCurrency.get(code) || { total: 0, count: 0, givers: new Map() };
      entry.total += Number(gift.amount) || 0; entry.count += 1;
      const giver = /^Donation from (.+)$/.exec(gift.description || "")?.[1];
      if (giver) entry.givers.set(giver, (entry.givers.get(giver) || 0) + (Number(gift.amount) || 0));
      byCurrency.set(code, entry);
    }
    const parts = [...byCurrency.entries()].map(([code, entry]) => {
      const named = [...entry.givers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([giver, total]) => `${giver} ${formatMoney(code, total)}`);
      return `${formatMoney(code, entry.total)} from ${entry.count} gift${entry.count === 1 ? "" : "s"}${named.length ? ` (${named.join(", ")})` : ""}`;
    });
    const response = `Donations in "${workspaceName}": ${parts.join("; ")}.`;
    return { status: "completed", localOnly: true, response, summary: response, businessRecord: null };
  }

  if (intent === "financeSummary") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    const period = periodIn(command, new Date(), timeZone);
    const focus = /\b(?:spen[dt]|expenses?)\b/i.test(command) && !/\b(?:income|earn|sales|revenue|sell|sold|make|made|profit)\b/i.test(command) ? "expenses"
      : /\b(?:income|earn(?:ed|ings)?|sales|revenue|sell|sold|make|made)\b/i.test(command) && !/\b(?:spen[dt]|expenses?|profit)\b/i.test(command) ? "income" : "both";
    if (!resolved.client) {
      const response = "You have not recorded any income or expenses yet, because you do not have a business or nonprofit workspace. Tell me its name and I can start one, then say for example \"I sold 5 bags of maize for 6000 shillings\".";
      return { status: "completed", localOnly: true, response, summary: response };
    }
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const item = command.match(/\b(?:spen[dt]|paid|earn(?:ed)?|made|make|sold|sell)\b.*?\b(?:on|for|from)\s+(?!this\b|last\b|today\b|the\b)([a-z][a-z ]{1,40}?)(?=\s+(?:today|this|last|so far|all time)\b|[?.!,]|$)/i)?.[1];
    const totals = financeTotals(resolved.client.data.editable.transactions, { from: period.from, to: period.to, match: item });
    const response = describeFinances(totals, { label: period.label, focus, workspaceName });
    return { status: "completed", localOnly: true, response, summary: response, businessRecord: null };
  }

  if (intent === "list") {
    const listing = await businessRequest({ method: "GET", pathname: "/api/nexus/runtime/business/clients" });
    const clients = listing?.body?.clients || [];
    const response = clients.length
      ? `You have ${clients.length} business or nonprofit workspace${clients.length === 1 ? "" : "s"}: ${clients.map(item => item.data?.info?.businessName || "Untitled").join(", ")}.`
      : "You do not have a business or nonprofit workspace yet. Tell me its name and what it does, and I can start one.";
    return { status: "completed", localOnly: true, response, businessClients: clients, summary: response };
  }

  if (intent === "addLead") {
    const lead = extractLeadArgs(command, args);
    if (!lead.name) return { status: "needs-input", response: `What is the name of the ${lead.type} to add?`, missingInformation: ["name"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before adding customers or donors.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    // The same person added twice is said, not saved twice.
    const alreadyThere = (resolved.client.data.editable.leads || []).find(row => String(row.name || "").trim().toLowerCase() === lead.name.toLowerCase() && String(row.type || "customer").toLowerCase() === lead.type);
    if (alreadyThere) {
      const response = `${lead.name} is already on your list as a ${lead.type} in "${workspaceName}", so I did not add them again.`;
      return { status: "completed", localOnly: true, response, summary: response };
    }
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can add ${lead.name} as a ${lead.type} to "${workspaceName}". Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, leads: [...resolved.client.data.editable.leads,
      { name: lead.name, contact: lead.contact, type: lead.type, need: "", stage: "new", nextAction: "", followUpDate: "" }] };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Added ${lead.name} as a ${lead.type} to "${workspaceName}".`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "performIntake") {
    const intake = extractIntakeArgs(command, args);
    if (!intake.name) return { status: "needs-input", response: "What is the name of the person for this intake?", missingInformation: ["name"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before taking an intake.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const needPhrase = intake.need ? `, who needs ${intake.need}` : "";
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can record an intake for ${intake.name}${needPhrase} in "${workspaceName}". Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, leads: [...resolved.client.data.editable.leads,
      { name: intake.name, contact: intake.contact, type: "client", need: intake.need, stage: "new", nextAction: intake.need ? `Follow up on: ${intake.need}` : "Follow up", followUpDate: "" }] };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Recorded an intake for ${intake.name}${needPhrase} in "${workspaceName}".`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "logTransaction") {
    const transaction = extractTransactionArgs(command, args);
    if (!transaction.amount || transaction.amount <= 0) return { status: "needs-input", response: `What is the amount for this ${transaction.type}, and in which currency?`, missingInformation: ["amount"] };
    if (!transaction.currency) return { status: "needs-input", response: `Which currency is ${transaction.amount} in, for example shillings or dollars?`, missingInformation: ["currency"] };
    if (transaction.pledge) return { status: "needs-input", response: PLEDGE_NOTE, missingInformation: ["received"] };
    if (transaction.onCredit) return { status: "needs-input", response: CREDIT_NOTE, missingInformation: ["received"] };
    if (!transaction.typeKnown) return { status: "needs-input", response: TYPE_QUESTION(transaction), missingInformation: ["type"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before logging income or expenses.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    // A workspace keeps 200 money entries. Found by the audit: the 201st was refused with a generic error nobody could act on.
    if ((resolved.client.data?.editable?.transactions || []).length >= LEDGER_LIMIT) return { status: "needs-input", response: `"${workspaceName}" already holds ${LEDGER_LIMIT} money entries, which is the most one workspace keeps, so I have not added this one. Ask me for a summary of what is there, then start a new workspace for the next period, or remove entries you no longer need.`, missingInformation: [] };
    const categoryPhrase = `${transaction.category ? ` for ${transaction.category}` : ""}${transaction.fund ? `, ${transaction.type === "income" ? "restricted to" : "from the"} ${transaction.fund}${transaction.type === "income" ? "" : " fund"}` : ""}`;
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can log a ${formatMoney(transaction.currency, transaction.amount)} ${transaction.type}${categoryPhrase} in "${workspaceName}". Should I go ahead?` };
    // A donation from someone already on the list is tied to them ("Donation from Maria Chen"), and every donation is categorised as one, so "show my donations" can find it.
    const isDonation = transaction.type === "income" && /\bdonat(?:ion|ed)\b/i.test(transaction.description);
    const donorSaid = isDonation ? /\bfrom\s+([A-Z][A-Za-z .'-]{1,60}?)(?=\s+(?:for|on|today|yesterday|this)\b|[,.]|$)/.exec(transaction.description) : null;
    const donorLead = donorSaid ? (resolved.client.data.editable.leads || []).find(row => String(row.name || "").trim().toLowerCase() === donorSaid[1].trim().toLowerCase()) : null;
    const editable = { ...resolved.client.data.editable, transactions: [...resolved.client.data.editable.transactions,
      { date: whenOf(command, todayIn(new Date(), timeZone))?.day || todayIn(new Date(), timeZone), type: transaction.type, category: transaction.category || (isDonation ? "donation" : ""), amount: transaction.amount, currency: transaction.currency,
        description: donorLead ? `Donation from ${donorLead.name}` : transaction.description, fund: transaction.fund || "" }] };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Logged a ${formatMoney(transaction.currency, transaction.amount)} ${transaction.type}${categoryPhrase} in "${workspaceName}".${donorLead ? ` Recorded as a donation from ${donorLead.name}.` : ""}`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "addInvoiceItem") {
    const item = extractInvoiceItemArgs(command, args);
    // Found live (business-module follow-up audit): same falsy-zero gap as precheck()'s mirror of this
    // check above -- a legitimate $0 line item (a waived fee, a free add-on) was rejected and re-prompted
    // forever, since every retry re-parses "$0" into unitPrice:0 and hits the same falsy check again.
    if (item.unitPrice === null) return { status: "needs-input", response: "What is the unit price for this line item?", missingInformation: ["unitPrice"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before adding invoice line items.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const invoices = resolved.client.data.editable.invoices;
    const invoiceNumber = item.invoiceNumber || invoices.at(-1)?.invoiceNumber || "";
    if (!invoiceNumber) return { status: "needs-input", response: `"${workspaceName}" does not have any invoices yet. Create one first, then I can add line items to it.`, missingInformation: ["invoiceNumber"] };
    if (!invoices.some(invoice => invoice.invoiceNumber === invoiceNumber)) return { status: "needs-input", response: `I could not find invoice ${invoiceNumber} in "${workspaceName}".`, missingInformation: ["invoiceNumber"] };
    // Found live (money-arithmetic audit): each invoiceItems row carries its own currency (fixed below,
    // same commit as the currency-persistence fix), but nothing stopped a later item from using a
    // DIFFERENT currency than items already on the same invoice -- the invoice header itself has no
    // currency field at all. exportInvoice's PDF total then summed raw quantity*unitPrice across every
    // item regardless of currency, blending e.g. $100 USD and KES 3,000 into one meaningless "3100.00"
    // with no currency label. The same "sum across currency with no match check" bug already
    // found-and-fixed in this module's own sibling paths (grants, transactions, the dashboard's
    // invoiceTotals bucketing) -- refusing a mismatched item here is simpler and more correct for an
    // invoice (inherently one bill, one currency) than trying to print a multi-currency total.
    const itemCurrency = (item.currency || "USD").toUpperCase();
    const existingItems = resolved.client.data.editable.invoiceItems.filter(row => row.invoiceNumber === invoiceNumber);
    const mismatched = existingItems.find(row => (row.currency || "USD").toUpperCase() !== itemCurrency);
    if (mismatched) return { status: "needs-input", response: `Invoice ${invoiceNumber} already has line items in ${mismatched.currency || "USD"}; I can't mix that with ${itemCurrency} on the same invoice.`, missingInformation: ["currency"] };
    // Found live (follow-up sweep): this hardcoded "$" regardless of what currency was actually said,
    // and never even saved a currency onto the stored line item -- fixed the same way transaction/
    // grant/listing amounts already are, with formatMoney() and a persisted currency field.
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can add ${item.quantity} x ${item.description || "line item"} at ${formatMoney(item.currency, item.unitPrice)} to invoice ${invoiceNumber} in "${workspaceName}". Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, invoiceItems: [...resolved.client.data.editable.invoiceItems,
      { invoiceNumber, description: item.description, quantity: item.quantity, unitPrice: item.unitPrice, currency: item.currency || "USD" }] };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Added ${item.quantity} x ${item.description || "line item"} at ${formatMoney(item.currency, item.unitPrice)} to invoice ${invoiceNumber} in "${workspaceName}".`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "generateInvoicePdf") {
    const invoiceMatch = command.match(/\b(INV-\d+)\b/i);
    const invoiceNumberArg = sanitizeText(args.invoiceNumber || (invoiceMatch ? invoiceMatch[1].toUpperCase() : ""), 40);
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const invoices = resolved.client.data.editable.invoices;
    const invoiceNumber = invoiceNumberArg || invoices.at(-1)?.invoiceNumber || "";
    if (!invoiceNumber) return { status: "needs-input", response: `"${workspaceName}" does not have any invoices yet.`, missingInformation: ["invoiceNumber"] };
    if (!invoices.some(invoice => invoice.invoiceNumber === invoiceNumber)) return { status: "needs-input", response: `I could not find invoice ${invoiceNumber} in "${workspaceName}".`, missingInformation: ["invoiceNumber"] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can generate a real, printable PDF for invoice ${invoiceNumber} in "${workspaceName}". Should I go ahead?` };
    const generated = await businessRequest({ method: "POST", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}/invoice-pdf`,
      body: { invoiceNumber, expectedVersion: resolved.client.version } });
    const response = `Generated the PDF for invoice ${invoiceNumber} in "${workspaceName}". Open Business services to download it.`;
    return { status: "completed", localOnly: true, response, businessRecord: generated?.body || null, summary: response };
  }

  if (intent === "createInvoice") {
    const invoiceArgs = extractInvoiceArgs(command, args);
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before creating an invoice.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const invoiceNumber = nextInvoiceNumber(resolved.client.data.editable);
    if (invoiceArgs.bareAmount !== null) return { status: "needs-input", response: `What currency is ${invoiceArgs.bareAmount.toLocaleString("en-US")} in? For example, say "${invoiceArgs.bareAmount} shillings" or "${invoiceArgs.bareAmount} dollars".`, missingInformation: ["currency"] };
    const clientPhrase = invoiceArgs.clientName ? ` for ${invoiceArgs.clientName}` : "";
    // An amount said with the request becomes the invoice's one line ("Amount due"), so the invoice is not left empty with the amount lost.
    const amountPhrase = invoiceArgs.amount ? ` for ${formatMoney(invoiceArgs.currency, invoiceArgs.amount)}` : "";
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can create invoice ${invoiceNumber}${clientPhrase}${amountPhrase} in "${workspaceName}". Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, invoices: [...resolved.client.data.editable.invoices,
      { invoiceNumber, clientName: invoiceArgs.clientName, date: todayIn(new Date(), timeZone), dueDate: "", notes: "", status: "draft" }],
    invoiceItems: invoiceArgs.amount ? [...resolved.client.data.editable.invoiceItems, { invoiceNumber, description: "Amount due", quantity: 1, unitPrice: invoiceArgs.amount, currency: invoiceArgs.currency || "USD" }] : resolved.client.data.editable.invoiceItems };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Created invoice ${invoiceNumber}${clientPhrase}${amountPhrase} in "${workspaceName}".`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "addGrant") {
    const grant = extractGrantArgs(command, args, { today: todayIn(new Date(), timeZone) });
    if (!grant.funderName && !grant.program) return { status: "needs-input", response: "What is the name of the funder or the grant/funding program?", missingInformation: ["funderName"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before tracking a grant.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const grantLabel = grant.funderName || grant.program;
    const grantWord = grant.kind === "contract" ? "contract" : grant.kind === "loan" ? "loan" : "grant or funding opportunity";
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can add a${grant.amount ? ` ${formatMoney(grant.currency, grant.amount)}` : ""} ${grantWord} from "${grantLabel}" to "${workspaceName}". Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, grants: [...resolved.client.data.editable.grants,
      { funderName: grant.funderName, program: grant.program, amount: grant.amount, currency: grant.currency, deadline: grant.deadline, status: "researching", notes: "", kind: grant.kind || "grant", eligibility: "", requirements: "", reportDue: "" }] };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Added a ${grantWord} from "${grantLabel}" to "${workspaceName}".`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "updateGrantStatus") {
    const statusArgs = extractGrantStatusArgs(command, args);
    if (!statusArgs.status) return { status: "needs-input", response: "What status should I set this grant to?", missingInformation: ["status"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const grants = resolved.client.data.editable.grants;
    const target = resolveGrant(grants, command);
    if (!target) return { status: "needs-input", response: `I could not find a grant matching that funder or program in "${workspaceName}". Name the funder or program exactly as you tracked it.`, missingInformation: ["funderName"] };
    const grantLabel = target.funderName || target.program;
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can set the "${grantLabel}" grant status to "${statusArgs.status}" in "${workspaceName}". Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, grants: grants.map(grant => grant === target ? { ...grant, status: statusArgs.status } : grant) };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Set the "${grantLabel}" grant status to "${statusArgs.status}" in "${workspaceName}".`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "addTask") {
    const task = extractTaskArgs(command, args, { today: todayIn(new Date(), timeZone) });
    if (!task.title) return { status: "needs-input", response: "What is the task?", missingInformation: ["title"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before adding tasks.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const assigneePhrase = task.assignee ? `, assigned to ${task.assignee}` : "";
    const duePhrase = task.dueDateText ? `, due ${task.dueDateText}` : "";
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can add a task to "${workspaceName}": ${task.title}${assigneePhrase}${duePhrase}. Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, tasks: [...resolved.client.data.editable.tasks,
      { title: task.title, status: "todo", dueDate: task.dueDate, assignee: task.assignee, priority: task.priority }] };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Added a task to "${workspaceName}": ${task.title}${assigneePhrase}${duePhrase}.`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "updateTaskStatus") {
    const statusArgs = extractTaskStatusArgs(command, args);
    if (!statusArgs.status) return { status: "needs-input", response: "What status should I set this task to?", missingInformation: ["status"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const tasks = resolved.client.data.editable.tasks;
    const target = resolveTask(tasks, command);
    if (!target) return { status: "needs-input", response: `I could not find a task matching that in "${workspaceName}". Name it exactly as you created it.`, missingInformation: ["title"] };
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can set the "${target.title}" task status to "${statusArgs.status}" in "${workspaceName}". Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, tasks: tasks.map(item => item === target ? { ...item, status: statusArgs.status } : item) };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Set the "${target.title}" task status to "${statusArgs.status}" in "${workspaceName}".`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "addAppointment") {
    const appointment = extractAppointmentArgs(command, args);
    if (!appointment.title) return { status: "needs-input", response: "What should I call this appointment?", missingInformation: ["title"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before adding appointments.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const startPhrase = startPhraseFor(appointment.start);
    // Found live: nothing checked a new appointment's time against existing
    // ones -- two showings for the same property could be booked for the
    // identical slot with zero warning. This tool never books a real
    // calendar event on its own (the user has to explicitly "sync" it), so
    // a match here surfaces as a heads-up rather than a refusal -- a real
    // double-booking for two different things at the same clock time is a
    // legitimate use of this tool, but the caller should still be told.
    const conflict = appointment.start && (resolved.client.data.editable.appointments || [])
      .find(item => item.status !== "cancelled" && String(item.start || "").trim().toLowerCase() === appointment.start.trim().toLowerCase());
    const conflictNote = conflict ? ` Note: "${conflict.title}" is already scheduled for the same time -- check this isn't a double-booking.` : "";
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can add an appointment "${appointment.title}"${startPhrase} to "${workspaceName}" as a local plan.${conflictNote} This does not book anything on a real calendar until you sync it. Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, appointments: [...resolved.client.data.editable.appointments,
      (() => { const when = scheduleVoice.parseWhen(appointment.start, todayIn(new Date(), timeZone)); const startAt = when.day && when.time ? `${when.day}T${when.time}` : ""; return { title: appointment.title, start: appointment.start, end: "", notes: "", status: "scheduled", calendarEventId: "", calendarLink: "", startAt, durationMinutes: startAt ? 60 : 0, customer: "", service: "", confirmation: "" }; })()] };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Added an appointment "${appointment.title}"${startPhrase} to "${workspaceName}" as a local plan.${conflictNote} Say "sync it to my calendar" when you want a real calendar event created.`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "syncAppointment") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const appointments = resolved.client.data.editable.appointments;
    const index = resolveAppointmentIndex(appointments, command);
    if (index === -1) return { status: "needs-input", response: `Which appointment in "${workspaceName}" should I sync? Name it exactly as you created it.`, missingInformation: ["title"] };
    const target = appointments[index];
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can sync "${target.title}" to your configured calendar provider now, creating a real event. Should I go ahead?` };
    const synced = await businessRequest({ method: "POST", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}/appointment-sync`,
      body: { appointmentIndex: index, expectedVersion: resolved.client.version, confirmed: true } });
    const syncedAppointment = synced?.body?.data?.editable?.appointments?.[index];
    const wasReal = syncedAppointment?.status === "synced";
    const response = wasReal
      ? `Synced "${target.title}" to your real calendar provider.`
      : `Synced "${target.title}" using the local demo calendar double -- no real calendar provider is configured, so this is a labeled simulated event, not a real booking.`;
    return { status: "completed", localOnly: true, response, businessRecord: synced?.body || null, summary: response };
  }

  if (intent === "addListing") {
    const listing = extractListingArgs(command, args);
    if (!listing.address) return { status: "needs-input", response: "What is the address of the property to list?", missingInformation: ["address"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business workspace yet. Tell me its name and I can start one before adding a listing.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const status = listing.status || "active";
    // The same property listed twice is two listings that disagree about its price and status: it is said, and nothing is added. A property that was sold, withdrawn or has expired can be listed again.
    const already = (resolved.client.data.editable.listings || []).find(item => addressKey(item.address) === addressKey(listing.address) && !RELISTABLE.has(String(item.status || "").toLowerCase()));
    if (already) return { status: "completed", localOnly: true, response: `${already.address} is already in "${workspaceName}" as ${already.status || "active"}${already.price ? ` at ${formatMoney(already.currency || "USD", already.price)}` : ""}. Nothing was added. To change it, say, for example, "set ${already.address} to pending" or "set ${already.address} to sold".`, summary: "That property is already listed." };
    // Found live: only $ was ever recognized, so a local-currency price (see
    // extractListingArgs' currency fix) was formatted and stored as if it
    // were dollars -- "4,500,000 shillings" displayed as "$4,500,000".
    const pricePhrase = listing.price ? ` at ${formatMoney(listing.currency, listing.price)}` : "";
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can list ${listing.address}${pricePhrase} in "${workspaceName}" as ${status}. Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, listings: [...(resolved.client.data.editable.listings || []),
      { address: listing.address, price: listing.price, currency: listing.currency, propertyType: listing.propertyType, beds: listing.beds, baths: listing.baths, status, notes: "" }] };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Listed ${listing.address}${pricePhrase} in "${workspaceName}" as ${status}.`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "updateListingStatus") {
    const listingArgs = extractListingArgs(command, args);
    if (!listingArgs.status) return { status: "needs-input", response: "What status should I set this listing to -- active, pending, sold, or off-market?", missingInformation: ["status"] };
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business workspace yet.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const listings = resolved.client.data.editable.listings || [];
    const index = resolveListingIndex(listings, command);
    if (index === -1) return { status: "needs-input", response: `I could not find a listing matching that address in "${workspaceName}". Name the address exactly as you listed it.`, missingInformation: ["address"] };
    const target = listings[index];
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can set ${target.address} to ${listingArgs.status} in "${workspaceName}". Should I go ahead?` };
    const editable = { ...resolved.client.data.editable, listings: listings.map((listing, itemIndex) => itemIndex === index ? { ...listing, status: listingArgs.status } : listing) };
    const updated = await businessRequest({ method: "PUT", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}`,
      body: { expectedVersion: resolved.client.version, info: resolved.client.data.info, editable } });
    const response = `Set ${target.address} to ${listingArgs.status} in "${workspaceName}".`;
    return { status: "completed", localOnly: true, response, businessRecord: updated?.body || null, summary: response };
  }

  if (intent === "listListings") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    const everyListing = resolved.client?.data?.editable?.listings || [];
    const workspaceName = resolved.client?.data?.info?.businessName || "your workspace";
    const filter = listingFilter(command);
    const narrowed = Object.keys(filter).length > 0;
    const listings = narrowed ? everyListing.filter(listing => listingMatches(listing, filter)) : everyListing;
    if (narrowed && everyListing.length && !listings.length) {
      const none = `No listings in "${workspaceName}" match ${filterWords(filter)}. You have ${everyListing.length} listing${everyListing.length === 1 ? "" : "s"} in all; say "show my listings" to hear them.`;
      return { status: "completed", localOnly: true, response: none, businessListings: [], summary: none };
    }
    const response = listings.length
      ? `"${workspaceName}" has ${listings.length} ${narrowed ? `listing${listings.length === 1 ? "" : "s"} that match ${filterWords(filter)}` : `listing${listings.length === 1 ? "" : "s"}`}: ${listings.map(listing => `${listing.address} (${listing.status}${listing.price ? `, ${formatMoney(listing.currency || "USD", listing.price)}` : ""})`).join("; ")}.`
      : `"${workspaceName}" has no listings yet. Say something like "list 123 Main Street for $450,000" to add one.`;
    return { status: "completed", localOnly: true, response, businessListings: listings, summary: response };
  }

  if (intent === "generateDocuments") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before generating documents.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can generate a service agreement template, a client intake form, and an application checklist for "${workspaceName}". These are draft templates only -- review them with someone qualified before use. Should I go ahead?` };
    const generated = await businessRequest({ method: "POST", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}/generate`,
      body: { operation: "documents", expectedVersion: resolved.client.version } });
    const response = `Generated a service agreement template, a client intake form, and an application checklist for "${workspaceName}". Open Business services to review and download them.`;
    return { status: "completed", localOnly: true, response, businessRecord: generated?.body || null, summary: response };
  }

  if (intent === "generateBusinessPlanPdf") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before generating a business plan.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can generate a real, printable PDF of the business plan document already saved in "${workspaceName}". Should I go ahead?` };
    const generated = await businessRequest({ method: "POST", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}/business-plan-pdf`,
      body: { expectedVersion: resolved.client.version } });
    const response = `Generated the business plan PDF for "${workspaceName}". Open Business services to review and download it.`;
    return { status: "completed", localOnly: true, response, businessRecord: generated?.body || null, summary: response };
  }

  if (intent === "generateMarketing") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before generating marketing materials.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can generate a flyer, a newsletter draft, and a promotional email draft for "${workspaceName}". These are draft files only -- nothing is published or sent. Should I go ahead?` };
    const generated = await businessRequest({ method: "POST", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}/generate`,
      body: { operation: "marketing", expectedVersion: resolved.client.version } });
    const response = `Generated a flyer, a newsletter draft, and a promotional email draft for "${workspaceName}". Open Business services to review and download them.`;
    return { status: "completed", localOnly: true, response, businessRecord: generated?.body || null, summary: response };
  }

  if (intent === "generateStrategy") {
    const resolved = await resolveBusinessClient(businessRequest, command);
    if (!resolved.client) return { status: "needs-input", response: "You do not have a business or nonprofit workspace yet. Tell me its name and I can start one before drafting a strategy document.", missingInformation: ["businessName"] };
    const workspaceName = resolved.client.data?.info?.businessName || "your workspace";
    const profile = inferStrategyProfile(command);
    const { agentProfiles } = require("./strategy");
    const profileName = agentProfiles[profile]?.name || "Strategy Agent";
    if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can draft a ${profileName} planning outline for "${workspaceName}". This is a draft structure template, not live research or an investor assessment -- review it with someone qualified before use. Should I go ahead?` };
    const generated = await businessRequest({ method: "POST", pathname: `/api/nexus/runtime/business/clients/${resolved.client.record_id}/generate`,
      body: { operation: "strategy", profile, expectedVersion: resolved.client.version } });
    const response = `Drafted a ${profileName} planning outline for "${workspaceName}". Open Business services to review and download it.`;
    return { status: "completed", localOnly: true, response, businessRecord: generated?.body || null, summary: response };
  }

  // Fallback: create a new workspace. Reached for `createWorkspace` and,
  // matching the legacy handler's own final fallback, anything else the
  // caller has already decided is business-related (e.g. the model chose
  // this tool) but this classifier didn't otherwise recognize.
  const businessName = extractBusinessName(command, args);
  if (!businessName) {
    // Found live (business/CRM follow-up audit): a request this classifier
    // genuinely doesn't recognize at all (e.g. "mark invoice paid" -- there
    // is no such action yet) always landed here and asked "what should I
    // call this workspace," even when a real workspace already exists.
    // That's actively misleading, not just unhelpful -- it implies no
    // workspace was ever created. Check for an existing workspace first and
    // give an honest "I didn't understand that" response instead. If the
    // lookup itself fails (e.g. the workspace store is unreachable), that's
    // unrelated to this unrecognized command -- fall through to the
    // original "name a new workspace" prompt rather than surfacing the
    // lookup failure as if it were the answer to what was asked.
    const existing = await resolveBusinessClient(businessRequest, command).catch(() => ({ client: null }));
    if (existing.client) {
      const workspaceName = existing.client.data?.info?.businessName || "your workspace";
      return { status: "needs-input", response: `I didn't understand that as a request for "${workspaceName}". Try logging income or an expense, adding or updating a lead/listing/grant/task, or asking for your dashboard.`, missingInformation: [] };
    }
    return { status: "needs-input", response: "What should I call this business or nonprofit workspace?", missingInformation: ["businessName"] };
  }
  if (!isConfirmed) return { status: "needs-confirmation", requiresConfirmation: true, response: `I can start a new business or nonprofit workspace called "${businessName}" and save it to your account. Should I go ahead?` };
  const created = await businessRequest({ method: "POST", pathname: "/api/nexus/runtime/business/clients", body: { businessName, consent: true } });
  const response = `Started a business/nonprofit workspace called "${businessName}". Open Business services anytime to keep building it out.`;
  return { status: "completed", localOnly: true, response, businessRecord: created?.body || null, summary: response };
}

// Found by the phrase sweep: on the typed route "add a donor named Grace Otieno", "create an invoice for Grace Otieno" and "mark invoice INV-1001 as paid" from an account with no business workspace first asked "Should I go
// ahead?" and only after the yes said there is no workspace. The planner now asks this BEFORE staging any confirmation (no model, one read of the person's own workspaces). Every business request needs a
// workspace except starting one and listing them (which already says there are none).
function needsWorkspace(intent) { return Boolean(intent) && intent !== "createWorkspace" && intent !== "list"; }
// (the phrase must be one classify() reads as "createWorkspace", which needs the word business or nonprofit: a bare "start a workspace called X" is not)
const START_HINT = 'say "start a business workspace called" and its name (or "nonprofit workspace" if it is a nonprofit)';
function noWorkspaceReply(intent) {
  if (isReadIntent(intent)) return `You have no business or nonprofit workspace yet. To begin, ${START_HINT}.`;
  return `You have no business or nonprofit workspace yet, so there is nowhere to put that. Shall I start one first? To do that, ${START_HINT}; then ask me again.`;
}

// What the person is asked before a confirmed action is saved: exactly the amount, currency and item that will be logged.
// Null for every other business action, which keeps the generic confirmation wording.
function confirmationPrompt(command = "") {
  if (classify(command) !== "logTransaction") return null;
  const transaction = extractTransactionArgs(command, {});
  if (!transaction.amount || transaction.amount <= 0 || !transaction.currency) return null;
  return `I can log ${formatMoney(transaction.currency, transaction.amount)} as ${transaction.type === "expense" ? "an expense" : "income"}${transaction.category ? ` for ${transaction.category}` : ""} in your business workspace. Say yes to save it, or no to cancel.`;
}

module.exports = Object.freeze({
  amountWithCurrency, asksAboutOwnRecords: command => insights.classifyInsight(command) !== null || financeVoice.classifyFinance(command) !== null || programsVoice.classifyPrograms(command) !== null || operationsVoice.classifyOperations(command) !== null,
  sanitizeText, classify, isReadIntent, needsWorkspace, noWorkspaceReply, precheck, run, confirmationPrompt,
  extractBusinessName, resolveBusinessClient, extractLeadArgs, extractTransactionArgs,
  extractInvoiceArgs, extractInvoiceItemArgs, extractGrantArgs, extractGrantStatusArgs, resolveGrant,
  extractTaskArgs, extractTaskStatusArgs, resolveTask, extractAppointmentArgs, resolveAppointmentIndex,
  extractIntakeArgs, inferStrategyProfile, computeBusinessDashboard,
  extractListingArgs, listingFilter, resolveListingIndex, nextInvoiceNumber, formatMoney, periodIn
});
