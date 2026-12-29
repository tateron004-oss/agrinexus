"use strict";

const { phoneLanguagesOf } = require("./phone-lines.js");
const templates = require("./templates");
const frontDeskPlans = require("./front-desk-plans");
const { NexusRuntimeError } = require("../runtime/authoritative-task-engine");
const { renderPdfBuffer } = require("../../server/providers/exportProvider");
const { formatMoney } = require("./voice-dispatch.js");
const DATA_SCOPE = "business:client-data";
const AI_SCOPE = "business:ai";
const BILLING_SCOPE = "business:billing";
// Every distinct consent scope this service ever grants. Found live: revokeConsent() only ever revoked DATA_SCOPE --
// assistant()/plan() grant AI_SCOPE and checkout()/refreshSubscription() grant BILLING_SCOPE, but nothing anywhere
// could revoke those two. A person calling the one and only "/consent/revoke" endpoint, expecting it to withdraw
// their business consent, would find AI-sharing and billing consent silently still active forever.
const ALL_SCOPES = [DATA_SCOPE, AI_SCOPE, BILLING_SCOPE];
const ALLOWED_OPERATIONS = new Set(["launch-kit", "landing-page", "assistant-package", "workflow", "strategy", "documents", "marketing"]);
const INPUT_FIELDS = ["businessName", "industry", "location", "customer", "problem", "request", "objective", "audience"];

function fail(code, message, status = 400) { throw new NexusRuntimeError(code, message, status); }
function cleanInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("business_input_invalid", "Business details are required.");
  const result = {};
  for (const key of INPUT_FIELDS) {
    if (input[key] !== undefined && typeof input[key] !== "string") fail("business_input_invalid", `${key} must be text.`);
    result[key] = String(input[key] || "").trim().slice(0, 4000);
  }
  if (!result.businessName) fail("business_name_required", "Enter a business name.");
  return result;
}
function normalizeEditable(info, input = {}) {
  const invalid = () => fail("business_workspace_invalid", "Assistant and workspace fields must use the supported text, checkbox and row formats.");
  const object = value => value && typeof value === "object" && !Array.isArray(value);
  if (!object(input) || JSON.stringify(input).length > 150000) invalid();
  const starter = templates.defaultClientWorkspace(info);
  // Found live: a numeric field only had to be individually finite -- two
  // such fields (e.g. an invoice line's quantity and unitPrice) could each
  // pass this check yet their PRODUCT overflow to Infinity (IEEE-754 double
  // range), so exportInvoice's PDF could print "Total due: Infinity" with no
  // error surfaced anywhere. A generous cap on any single field, well above
  // any real quantity/price/amount this workspace deals in, keeps every
  // product of two such fields safely finite.
  const MAX_WORKSPACE_NUMBER = 1e9;
  // Found live: this only ever checked type and finiteness on a numeric
  // field, never sign -- a negative quantity/unitPrice/amount/price passed
  // straight through, reachable via the direct PUT .../clients/:id API even
  // though voice-dispatch.js's extractInvoiceItemArgs() already rejects a
  // negative unitPrice for the conversational path. Two negatives (e.g.
  // quantity: -100, unitPrice: -50) multiply back into a fabricated
  // POSITIVE invoice total with no relationship to any real transaction,
  // and a single negative produces a negative "Total due" on a real
  // client-facing PDF (exportInvoice() renders these rows directly).
  // nonNegativeKeys names which of this row shape's numeric fields must be
  // >= 0; every other field (including intentionally-signed ones, if any
  // are ever added) is unaffected.
  function strings(value, defaults, nonNegativeKeys = null) {
    if (!object(value)) invalid();
    return Object.fromEntries(Object.keys(defaults).map(key => {
      const item = value[key] === undefined ? defaults[key] : value[key];
      if (typeof item !== typeof defaults[key] || (typeof item === "string" && item.length > 8000)
        || (typeof item === "number" && (!Number.isFinite(item) || Math.abs(item) > MAX_WORKSPACE_NUMBER))) invalid();
      if (typeof item === "number" && nonNegativeKeys?.has(key) && item < 0) invalid();
      return [key, item];
    }));
  }
  function rows(value, shape, limit = 200, nonNegativeKeys = null) {
    if (!Array.isArray(value) || value.length > limit) invalid();
    return value.map(row => strings(row, shape, nonNegativeKeys));
  }
  const studioInput = input.assistantStudio === undefined ? {} : input.assistantStudio;
  if (!object(studioInput)) invalid();
  const base = starter.assistantStudio;
  const knowledge = studioInput.knowledge === undefined ? base.knowledge : studioInput.knowledge;
  if (!Array.isArray(knowledge) || knowledge.length > 100 || knowledge.some(item => typeof item !== "string" || item.length > 8000)) invalid();
  const assistantStudio = {
    ...strings(studioInput, { name: base.name, purpose: base.purpose, personality: base.personality, testMessage: base.testMessage }),
    knowledge: [...knowledge],
    channels: rows(studioInput.channels === undefined ? base.channels : studioInput.channels, { name: "", enabled: false, job: "" }, 100),
    workflows: rows(studioInput.workflows === undefined ? base.workflows : studioInput.workflows, { name: "", trigger: "", steps: "", status: "draft" }, 100),
    deployment: rows(studioInput.deployment === undefined ? base.deployment : studioInput.deployment, { item: "", done: false }, 100)
  };
  // Found live: invoiceNumber is the only link between an invoice header
  // and its line items (two independent flat arrays), but nothing ever
  // checked that two invoices didn't share the same number -- a client that
  // (re)computes a number from a stale/shrunk invoices.length (e.g. after
  // deleting an earlier invoice) could silently collide with a real,
  // still-existing invoice, and exportInvoice's PDF would then mix a
  // different client's line items onto the wrong invoice by that shared
  // string. Rejecting the write here is defense-in-depth on top of fixing
  // the number-generation itself at both places that create one.
  const invoices = rows(input.invoices === undefined ? starter.invoices : input.invoices, { invoiceNumber: "", clientName: "", date: "", dueDate: "", notes: "", status: "draft" });
  const invoiceNumbers = invoices.map(item => item.invoiceNumber).filter(Boolean);
  if (new Set(invoiceNumbers).size !== invoiceNumbers.length) invalid();
  return {
    // "type" turns this into a combined customer/donor/sponsor tracker
    // rather than a leads-only list; "followUpDate" is a real date field
    // (distinct from the free-text "nextAction") so a follow-up can be
    // reminded on, not just described.
    leads: rows(input.leads === undefined ? starter.leads : input.leads, { name: "", contact: "", type: "customer", need: "", stage: "new", nextAction: "", followUpDate: "", skills: "", availability: "", source: "", consent: "", consentDate: "", callConsent: "", callConsentDate: "", messageConsent: "", messageConsentDate: "", tags: "" }),
    // A sales pipeline with the person's own stages, the deals in it, and a history of notes and calls for each contact (pipeline-voice.js; 9 November 2026). All start empty, so a workspace saved before this existed reads back exactly as it was.
    pipelineStages: rows(input.pipelineStages === undefined ? (starter.pipelineStages || []) : input.pipelineStages, { name: "" }, 10),
    deals: rows(input.deals === undefined ? (starter.deals || []) : input.deals, { id: "", title: "", contact: "", value: 0, currency: "USD", stage: "", openedOn: "", movedOn: "", closedOn: "", note: "" }, 400, new Set(["value"])),
    contactNotes: rows(input.contactNotes === undefined ? (starter.contactNotes || []) : input.contactNotes, { contact: "", at: "", kind: "note", text: "" }, 2000),
    // Follow-up sequences (sequences-voice.js, 9 November 2026): the sequences, their steps, and the people running through them. All start empty, so a workspace saved before this existed reads back exactly as it was.
    sequences: rows(input.sequences === undefined ? (starter.sequences || []) : input.sequences, { name: "", status: "active", createdOn: "" }, 20),
    sequenceSteps: rows(input.sequenceSteps === undefined ? (starter.sequenceSteps || []) : input.sequenceSteps, { sequence: "", step: 1, afterDays: 0, channel: "email", subject: "", message: "" }, 200, new Set(["step", "afterDays"])),
    sequenceRuns: rows(input.sequenceRuns === undefined ? (starter.sequenceRuns || []) : input.sequenceRuns, { sequence: "", customer: "", startedOn: "", nextStep: 1, dueOn: "", status: "active", lastSentOn: "", note: "", claimedAt: "", zone: "" }, 600, new Set(["nextStep"])),
    // Pages the owner's customers can open (pages-voice.js, public-pages.js, 9 November 2026): landing pages, forms, surveys and booking pages, and what visitors sent. Both start empty, so a workspace saved before reads back as it was.
    pages: rows(input.pages === undefined ? (starter.pages || []) : input.pages, { slug: "", kind: "landing", title: "", headline: "", body: "", button: "", fields: "", status: "on", askConsent: "no", minutes: 0, daysAhead: 0, zone: "", createdOn: "", lang: "" }, 20, new Set(["minutes", "daysAhead"])),
    // the answers the web chat page gives a visitor, in the owner's own words (nexus/pages/chat-answer.js): a few words on the topic, and the answer
    chatAnswers: rows(input.chatAnswers === undefined ? (starter.chatAnswers || []) : input.chatAnswers, { topic: "", answer: "" }, 100),
    // the languages the owner added to the business phone besides English, e.g. "es,fr" (phone-lines.js, phone-front-desk.js)
    phoneLanguages: phoneLanguagesOf(input.phoneLanguages).join(","),
    pageResponses: rows(input.pageResponses === undefined ? (starter.pageResponses || []) : input.pageResponses, { page: "", title: "", at: "", name: "", contact: "", answers: "", consent: "", kind: "" }, 1000),
    // Phase 3 of the small-business assistant team: campaigns (a message to send by email or text to the customers who agreed to get messages) and the log of what was sent to whom, whether it failed and whether they replied.
    // Both start empty, so a workspace saved before this existed reads back exactly as it was.
    campaigns: rows(input.campaigns === undefined ? (starter.campaigns || []) : input.campaigns, { name: "", channel: "email", subject: "", message: "", status: "draft", createdOn: "", sentOn: "", sendOn: "", sendTime: "", scheduleZone: "", note: "", claimedAt: "", lang: "" }, 100),
    campaignLog: rows(input.campaignLog === undefined ? (starter.campaignLog || []) : input.campaignLog, { campaign: "", customer: "", channel: "email", to: "", status: "sent", at: "", note: "" }, 1500),
    // Phase 3 of the business-intelligence tools (the people side). Volunteer hours, the services each participant received (recorded only once their consent is recorded), the results measured, and the program goals.
    // Hours and services are the lists that grow fastest, so they hold 400 rows rather than 200. All start empty, so a workspace saved before this existed reads back exactly as it was.
    volunteerHours: rows(input.volunteerHours === undefined ? (starter.volunteerHours || []) : input.volunteerHours, { volunteer: "", hours: 0, date: "", activity: "", program: "" }, 400, new Set(["hours"])),
    services: rows(input.services === undefined ? (starter.services || []) : input.services, { participant: "", service: "", date: "", program: "", hours: 0, notes: "" }, 400, new Set(["hours"])),
    outcomes: rows(input.outcomes === undefined ? (starter.outcomes || []) : input.outcomes, { program: "", measure: "", value: 0, unit: "", date: "", notes: "" }, 200, new Set(["value"])),
    programGoals: rows(input.programGoals === undefined ? (starter.programGoals || []) : input.programGoals, { program: "", goal: "", target: 0, unit: "", deadline: "" }, 100, new Set(["target"])),
    socialPosts: rows(input.socialPosts === undefined ? starter.socialPosts : input.socialPosts, { platform: "", caption: "", status: "draft" }),
    // Tool 5: project/task management. Extended from a flat checklist
    // (title/status only) to carry a due date, an assignee, and a
    // priority -- what a "manager," not just a list, actually needs.
    tasks: rows(input.tasks === undefined ? starter.tasks : input.tasks, { title: "", status: "todo", dueDate: "", assignee: "", priority: "medium" }),
    // Tool 2 of the small-business/nonprofit suite: income and expense
    // tracking. "amount" is the first numeric field in this workspace --
    // the Number.isFinite guard above exists specifically so a stray
    // NaN/Infinity here can never silently corrupt a summed total.
    transactions: rows(input.transactions === undefined ? starter.transactions : input.transactions, { date: "", type: "income", category: "", amount: 0, currency: "USD", description: "", fund: "" }, 200, new Set(["amount"])),
    // Phase 2 of the business-intelligence tools. "fund" on a transaction is the purpose a restricted gift is held for ("youth program"); blank means unrestricted.
    // Bills are money to pay later (counted as an expense only when marked paid), pledges are promised gifts (income only when received), budgets are monthly limits per category, and cashBalance is the bank balance the person
    // told us (asOf is the day it was true). All start empty, so a workspace saved before this existed reads back exactly as it was.
    bills: rows(input.bills === undefined ? (starter.bills || []) : input.bills, { payee: "", description: "", amount: 0, currency: "USD", dueDate: "", status: "unpaid", recurring: "", paidDate: "" }, 200, new Set(["amount"])),
    pledges: rows(input.pledges === undefined ? (starter.pledges || []) : input.pledges, { donor: "", amount: 0, currency: "USD", expectedDate: "", purpose: "", restricted: false, status: "outstanding", receivedDate: "" }, 200, new Set(["amount"])),
    budgets: rows(input.budgets === undefined ? (starter.budgets || []) : input.budgets, { category: "", amount: 0, currency: "USD", period: "month" }, 100, new Set(["amount"])),
    cashBalance: strings(input.cashBalance === undefined ? { amount: 0, currency: "USD", asOf: "" } : input.cashBalance, { amount: 0, currency: "USD", asOf: "" }, new Set(["amount"])),
    // Tool 3: invoices/receipts. An invoice header (client, dates, status)
    // is stored separately from its line items, joined by "invoiceNumber" --
    // the same flat-row validation this workspace already uses for every
    // other list has no concept of a nested array within one row, so a
    // real one-to-many relationship has to be modeled as two flat lists
    // rather than one row holding an embedded line-items array.
    invoices,
    // Found live (follow-up sweep): unlike transactions/grants/listings, this shape genuinely had no
    // currency field -- the grants "Found live" comment above claims invoiceItems already had one, but
    // it never did, so a value could never persist even via the direct API and every line item was
    // silently treated as USD regardless of what was actually said or stored.
    invoiceItems: rows(input.invoiceItems === undefined ? starter.invoiceItems : input.invoiceItems, { invoiceNumber: "", description: "", quantity: 1, unitPrice: 0, currency: "USD" }, 200, new Set(["quantity", "unitPrice"])),
    // Tool 4: grant and funding tracking. The existing "Grant Writing Agent"
    // (strategy.js) only ever produced a one-shot text template -- nothing
    // persisted an actual funding opportunity, its deadline, or its
    // application status across visits.
    // Found live (business/CRM audit): unlike transactions/invoiceItems/listings, grants had no currency
    // field at all -- a value could never persist even via the direct API, so every grant was silently
    // treated as USD regardless of what was actually said or stored.
    grants: rows(input.grants === undefined ? starter.grants : input.grants, { funderName: "", program: "", amount: 0, currency: "USD", deadline: "", status: "researching", notes: "", kind: "grant", eligibility: "", requirements: "", reportDue: "" }, 200, new Set(["amount"])),
    // Phase 3b of the business-intelligence tools. A grant row can be a contract, a loan or a bid ("kind"), and carries what makes the organisation eligible, what the funder requires, and when the next report is due.
    // The register holds the papers that expire (licences, insurance, certifications, policies, board records, filings); the inventory holds products, supplies, equipment and donated goods with a reorder level and a waste count.
    // Both start empty, so a workspace saved before this existed reads back exactly as it was.
    compliance: rows(input.compliance === undefined ? (starter.compliance || []) : input.compliance, { item: "", kind: "license", issuer: "", number: "", expires: "", status: "active", notes: "" }, 200),
    inventory: rows(input.inventory === undefined ? (starter.inventory || []) : input.inventory, { item: "", kind: "product", quantity: 0, unit: "", reorderAt: 0, value: 0, currency: "USD", location: "", wasted: 0, notes: "" }, 400, new Set(["quantity", "reorderAt", "value", "wasted"])),
    // Tool 5 of the small-business/nonprofit suite: appointment scheduling.
    // A real Google Calendar integration already exists (server/providers/
    // calendarProvider.js, createEvent()) but was only reachable through
    // voice/typed nexus_calendar commands, never surfaced in this
    // workspace. calendarEventId/calendarLink stay empty until an
    // appointment is actually synced -- an unsynced row is honestly just a
    // local plan, never mistaken for a real calendar booking.
    // Phase 1 of the small-business assistant team: a booking now also carries a real day and time ("startAt", YYYY-MM-DDTHH:MM in the business's own zone), how long it lasts, who it is for, what for and whether the
    // customer was sent a confirmation, so availability can be checked and a double-booking refused. "start" stays the words as they were said. An older saved booking has no startAt and reads back exactly as it was.
    appointments: rows(input.appointments === undefined ? starter.appointments : input.appointments, { title: "", start: "", end: "", notes: "", status: "scheduled", calendarEventId: "", calendarLink: "", startAt: "", durationMinutes: 0, customer: "", service: "", confirmation: "" }, 400, new Set(["durationMinutes"])),
    // The days and times the business is open (one row per open day, e.g. { day: "monday", open: "09:00", close: "17:00" }). No rows means no hours were set; the assistant then assumes Monday to Friday, 9 to 5, and says so.
    hours: rows(input.hours === undefined ? (starter.hours || []) : input.hours, { day: "", open: "", close: "" }, 7),
    // Core-essentials real estate support: property listings. Reuses this
    // same generic workspace/leads/invoices engine rather than a separate
    // vertical-specific system -- "leads" already tracks buyer/seller/tenant
    // people (see extractLeadArgs' typeMatch in voice-dispatch.js), so a
    // listing only needs to add the one thing leads/tasks/appointments don't
    // already cover: a property record with an address, price, and status.
    // Found live (real-estate/GPS follow-up audit): a listing's price was
    // always assumed to be USD -- extractListingArgs now records the real
    // currency a local-currency price was stated in, but this shape's
    // allowlist (rows()/strings() keep only keys present in the shape
    // template) would have silently stripped that field on every write.
    listings: rows(input.listings === undefined ? starter.listings : input.listings, { address: "", price: 0, currency: "USD", propertyType: "", beds: 0, baths: 0, status: "active", notes: "" }, 200, new Set(["price", "beds", "baths"])),
    assistantScripts: strings(input.assistantScripts === undefined ? starter.assistantScripts : input.assistantScripts, starter.assistantScripts),
    landingPage: strings(input.landingPage === undefined ? starter.landingPage : input.landingPage, starter.landingPage),
    // Tool 1: a real, editable, versioned business plan document -- distinct
    // from the existing AI-generated `planning` field (a one-shot outline)
    // and from strategy.js's template generator (a text blob, not a
    // structured, saved document). Named sections use the same
    // fixed-key/strings() validation the landing page already uses, so
    // editing one section can never corrupt the others.
    businessPlan: strings(input.businessPlan === undefined ? starter.businessPlan : input.businessPlan, starter.businessPlan),
    assistantStudio
  };
}
function filesFor(info, editable, operation, profile = "coach") {
  const workspace = { ...templates.defaultClientWorkspace(info), ...editable, businessName: info.businessName };
  const files = {};
  const put = (name, content) => { files[name] = { content, draft: true }; };
  if (operation === "launch-kit" || operation === "workflow") {
    put("01_Launch_Kit.md", templates.businessLaunchKit(info));
    put("02_Social_Calendar.csv", templates.socialCalendar(info));
    put("03_AI_Assistant_System.md", templates.aiAssistantSystem(info));
    put("04_Customer_AI_Assistant.md", templates.assistantPrompt(info));
    put("05_Phone_Assistant_Workflow.md", templates.phoneAssistantScript(info));
    put("06_Outreach_Scripts.md", templates.outreachScripts(info));
    put("website/index.html", templates.websiteHtml(info));
    put("website/styles.css", templates.websiteCss());
  }
  if (["landing-page", "workflow"].includes(operation)) {
    put("landing-page/index.html", templates.landingPageHtml(workspace));
    put("landing-page/styles.css", templates.landingPageCss());
  }
  if (["assistant-package", "workflow"].includes(operation)) {
    put("assistant-studio/assistant-system-package.md", templates.assistantStudioPrompt(workspace));
    put("assistant-studio/assistant-config.json", JSON.stringify(workspace.assistantStudio, null, 2));
    put("assistant-studio/assistant-preview.md", "Template preview; no AI or message was sent.\n\n" + templates.testAssistantReply(workspace, workspace.assistantStudio.testMessage));
  }
  if (operation === "workflow") for (const action of ["leads", "social", "phone", "followup"]) put(`workflows/${action}.md`, templates.clientWorkflowOutput(info, action));
  if (operation === "documents") {
    put("documents/Service_Agreement.md", templates.serviceAgreementTemplate(info));
    put("documents/Client_Intake_Form.md", templates.clientIntakeFormTemplate(info));
    put("documents/Application_Checklist.md", templates.applicationChecklistTemplate(info));
  }
  if (operation === "marketing") {
    put("marketing/flyer/index.html", templates.flyerHtml(workspace));
    put("marketing/flyer/flyer.css", templates.flyerCss());
    put("marketing/Newsletter.md", templates.newsletterTemplate(info));
    put("marketing/Promotional_Email.md", templates.emailCampaignTemplate(info));
  }
  if (operation === "strategy") {
    const { agentProfiles, createResponse } = require("./strategy");
    if (!Object.hasOwn(agentProfiles, profile)) fail("business_profile_unknown", "Unknown planning template.");
    put(`strategy/${profile}.md`, createResponse({ agent: profile, request: info.request || info.problem, objective: info.objective, audience: info.audience || info.customer, memory: editable.assistantStudio.knowledge.join("\n") }));
  }
  return files;
}

class BusinessService {
  constructor({ repository, access, consents, providers = {}, agent = null, onSignupPaid = null }) {
    Object.assign(this, { repository, access, consents, providers, agent, onSignupPaid });
  }
  async authorize(context, write = false) {
    if (!context?.tenantId || !context.userId) fail("business_identity_required", "Sign in to use business services.", 401);
    await this.access.authorize({ tenantId: context.tenantId, actorId: context.userId,
      subjectId: context.userId, permission: write ? "tasks:execute" : "tasks:read", purpose: "business-client-workspace" });
  }
  async consent(context, explicit = false, scope = DATA_SCOPE) {
    let consent = await this.consents.active({ tenantId: context.tenantId, subjectId: context.userId, scope });
    if (!consent && explicit === true) consent = await this.consents.grant({ tenantId: context.tenantId,
      subjectId: context.userId, scope, purpose: "User-approved business workspace operation", policyVersion: "business-services-v1",
      receipt: { userConfirmed: true, requestId: context.requestId || null } });
    if (!consent) fail("business_consent_required", "Explicit consent is required for this business operation.", 403);
    return consent;
  }
  async owned(context, recordId) {
    return this.repository.getOwned({ tenantId: context.tenantId, ownerId: context.userId, recordId });
  }
  // A workspace saved before a list or field existed (bills, pledges, budgets, a cash balance, the fund on a transaction) is read back with those empty, as if it had always had them, so the page and the voice reads never meet a
  // missing list. This only fills in what is absent: nothing is written until the person's next save, and a record that cannot be read as a workspace is returned as it was.
  withDefaults(record) {
    try {
      const info = record?.data?.info;
      if (!info || !record.data.editable) return record;
      return { ...record, data: { ...record.data, editable: normalizeEditable(info, record.data.editable) } };
    } catch { return record; }
  }
  async list(context) {
    await this.authorize(context);
    const records = await this.repository.list({ tenantId: context.tenantId, ownerId: context.userId, workspaceId: "operations", recordType: "business-client" });
    return Array.isArray(records) ? records.map(record => this.withDefaults(record)) : records;
  }
  async create(context, body) {
    await this.authorize(context, true); const input = cleanInput(body);
    await this.consent(context, body.consent === true);
    const info = templates.inferBusiness(input);
    return this.repository.create({ tenantId: context.tenantId, ownerId: context.userId, subjectId: context.userId,
      workspaceId: "operations", recordType: "business-client", classification: "sensitive",
      data: { info, editable: normalizeEditable(info), files: {}, subscription: { state: "not_configured" } },
      provenance: { source: "nexusos-fa0614ce-adapted", generatedBy: "template", externalAction: false } });
  }
  async get(context, recordId) { await this.authorize(context); return this.withDefaults(await this.owned(context, recordId)); }
  async update(context, recordId, body) {
    await this.authorize(context, true); await this.consent(context);
    const record = await this.owned(context, recordId);
    if (!Number.isInteger(body.expectedVersion) || body.expectedVersion !== record.version) fail("business_version_conflict", "Reload the current workspace before saving.", 409);
    const info = templates.inferBusiness(cleanInput({ ...record.data.info, ...(body.info || {}) }));
    const editable = normalizeEditable(info, body.editable || record.data.editable);
    return this.repository.update({ tenantId: context.tenantId, recordId, actorId: context.userId,
      expectedVersion: body.expectedVersion, data: { ...record.data, info, editable }, provenance: { source: "owner-correction" } });
  }
  async generate(context, recordId, body) {
    await this.authorize(context, true); await this.consent(context);
    if (!ALLOWED_OPERATIONS.has(body.operation)) fail("business_operation_unknown", "Unknown draft operation.");
    const record = await this.owned(context, recordId);
    if (body.expectedVersion !== record.version) fail("business_version_conflict", "Reload the current workspace before generating.", 409);
    const files = filesFor(record.data.info, record.data.editable, body.operation, body.profile);
    return this.repository.update({ tenantId: context.tenantId, recordId, actorId: context.userId,
      expectedVersion: record.version, data: { ...record.data, files: { ...record.data.files, ...files },
        lastWorkflow: { mode: "template", steps: templates.agenticPlan(record.data.info), published: false, externalAction: false } },
      provenance: { source: "nexusos-fa0614ce-adapted", operation: body.operation, generatedBy: "template", externalAction: false } });
  }
  async exportInvoice(context, recordId, body) {
    await this.authorize(context, true); await this.consent(context);
    const record = await this.owned(context, recordId);
    if (body.expectedVersion !== record.version) fail("business_version_conflict", "Reload the current workspace before generating an invoice.", 409);
    const invoiceNumber = String(body.invoiceNumber || "").trim();
    if (!invoiceNumber) fail("business_invoice_number_required", "Provide the invoice number to generate.");
    const invoice = record.data.editable.invoices.find(item => item.invoiceNumber === invoiceNumber);
    if (!invoice) fail("business_invoice_not_found", "No invoice with that number exists in this workspace.", 404);
    const items = record.data.editable.invoiceItems.filter(item => item.invoiceNumber === invoiceNumber);
    // A "|" inside a client-entered description or name would otherwise be
    // read back as an extra table column by the shared markdown-table
    // renderer -- not a security issue (this never reaches a database
    // query or shell), but it would silently corrupt the printed invoice.
    const cell = value => String(value ?? "").replace(/\|/g, "/");
    // Found live: the footer total summed the raw, unrounded
    // quantity*unitPrice products, while each row displayed its OWN
    // independently-rounded total -- these can legitimately disagree by a
    // cent whenever a unit price has a fractional-cent component (e.g. fuel
    // at $3.999/gal, an entirely ordinary real-world price), producing a
    // client-facing invoice PDF that doesn't add up to itself. Standard
    // accounting practice: round each line to the cent first, then sum the
    // already-rounded cent values for the total.
    const rowTotals = items.map(item => Math.round(item.quantity * item.unitPrice * 100) / 100);
    // Found live (money-arithmetic audit): the total summed rowTotals with no currency label or check
    // at all -- addInvoiceItem now refuses to let a new item's currency mismatch what's already on this
    // invoice (nexus/business/voice-dispatch.js), but this still buckets by currency as defense-in-depth
    // for any invoice item written before that fix, or through another path, rather than silently
    // blending currencies into one meaningless number the way a plain sum would.
    const currencyTotals = {};
    items.forEach((item, index) => { const currency = (item.currency || "USD").toUpperCase(); currencyTotals[currency] = Math.round(((currencyTotals[currency] || 0) + rowTotals[index]) * 100) / 100; });
    const totalLine = Object.entries(currencyTotals).map(([currency, amount]) => formatMoney(currency, amount)).join(" + ");
    const content = [
      `Bill to: ${cell(invoice.clientName || "Client")}`,
      `Date: ${cell(invoice.date)}    Due: ${cell(invoice.dueDate)}`,
      "",
      "| Description | Qty | Unit Price | Total |",
      "|---|---|---|---|",
      ...items.map((item, index) => `| ${cell(item.description)} | ${item.quantity} | ${formatMoney(item.currency, item.unitPrice)} | ${formatMoney(item.currency, rowTotals[index])} |`),
      "",
      `Total due: ${totalLine}`,
      invoice.notes ? invoice.notes : ""
    ].join("\n");
    const pdf = await renderPdfBuffer(`Invoice ${invoiceNumber}`, content);
    const fileName = `invoices/${invoiceNumber}.pdf`;
    return this.repository.update({ tenantId: context.tenantId, recordId, actorId: context.userId,
      expectedVersion: record.version,
      data: { ...record.data, files: { ...record.data.files, [fileName]: { content: pdf.toString("base64"), binary: true, contentType: "application/pdf" } } },
      provenance: { source: "owner-requested-invoice-pdf", invoiceNumber, externalAction: false } });
  }
  async syncAppointment(context, recordId, body) {
    await this.authorize(context, true); await this.consent(context);
    if (body.confirmed !== true) fail("business_confirmation_required", "Confirm creating a real calendar event first.", 409);
    const record = await this.owned(context, recordId);
    if (body.expectedVersion !== record.version) fail("business_version_conflict", "Reload the current workspace before syncing this appointment.", 409);
    const index = Number(body.appointmentIndex);
    const appointments = record.data.editable.appointments;
    if (!Number.isInteger(index) || !appointments[index]) fail("business_appointment_not_found", "No appointment at that position exists in this workspace.", 404);
    const appointment = appointments[index];
    // Found live: unlike checkout() just above (refuses a second real
    // subscription once one is active), this had no equivalent guard --
    // re-syncing an appointment that was already synced created a SECOND
    // real duplicate event on the user's actual calendar and silently
    // overwrote the stored calendarEventId/calendarLink, orphaning the first
    // event with no way to manage it through the app anymore.
    // Found live (business-module follow-up audit): the guard compared
    // appointment.status with an exact-string match, but normalizeEditable()
    // never validates/normalizes this field's case at all (it's a freeform
    // string up to 8000 chars, writable directly via the generic PUT the
    // dashboard's own save endpoint uses for every other field) -- the same
    // case-sensitivity bug class already fixed repeatedly elsewhere in this
    // file's sweep predicates, just never applied to the one write-time guard
    // whose entire purpose is preventing a real duplicate external side
    // effect. "Synced"/"SYNCED" (written via the raw API, not reachable from
    // today's voice/chat surface, but reachable from the same REST endpoint
    // any other client -- mobile, an integration, a future UI -- would use)
    // silently bypassed the guard and let a second real calendar event through.
    const normalizedStatus = String(appointment.status || "").toLowerCase();
    if (normalizedStatus === "synced" || normalizedStatus === "synced-simulated") {
      fail("business_appointment_already_synced", "This appointment is already synced to your calendar.", 409);
    }
    if (!this.providers.calendar) fail("business_provider_unavailable", "Calendar sync is unavailable.", 503);
    const result = await this.providers.calendar({ title: appointment.title, start: appointment.start,
      end: appointment.end, notes: appointment.notes });
    // A successful sync can still be the local demo double's simulated
    // fallback (no real credentials configured) -- never label that the
    // same as a real, provider-verified booking.
    const synced = appointment => ({ ...appointment,
      calendarEventId: result.eventId || "", calendarLink: result.htmlLink || "",
      status: result.providerVerified ? "synced" : "synced-simulated" });
    const updatedAppointments = appointments.map((item, itemIndex) => itemIndex === index ? synced(item) : item);
    return this.repository.update({ tenantId: context.tenantId, recordId, actorId: context.userId, expectedVersion: record.version,
      data: { ...record.data, editable: { ...record.data.editable, appointments: updatedAppointments } },
      provenance: { source: "owner-requested-calendar-sync", externalAction: true, providerVerified: Boolean(result.providerVerified) } });
  }
  async exportBusinessPlan(context, recordId, body) {
    await this.authorize(context, true); await this.consent(context);
    const record = await this.owned(context, recordId);
    if (body.expectedVersion !== record.version) fail("business_version_conflict", "Reload the current workspace before generating the plan document.", 409);
    const plan = record.data.editable.businessPlan;
    const sections = [
      ["Executive Summary", plan.executiveSummary],
      ["Market Analysis", plan.marketAnalysis],
      ["Products & Services", plan.productsServices],
      ["Marketing & Sales", plan.marketingSales],
      ["Operations Plan", plan.operationsPlan],
      ["Financial Plan", plan.financialPlan],
      ["Funding Request", plan.fundingRequest]
    ];
    const content = sections.map(([title, body]) => `## ${title}\n\n${body?.trim() || "[Not yet written.]"}`).join("\n\n");
    const pdf = await renderPdfBuffer(`${record.data.info.businessName} - Business Plan`, content);
    const fileName = "business-plan/Business_Plan.pdf";
    return this.repository.update({ tenantId: context.tenantId, recordId, actorId: context.userId,
      expectedVersion: record.version,
      data: { ...record.data, files: { ...record.data.files, [fileName]: { content: pdf.toString("base64"), binary: true, contentType: "application/pdf" } } },
      provenance: { source: "owner-requested-business-plan-pdf", externalAction: false } });
  }
  async export(context, recordId) {
    await this.authorize(context); const record = await this.owned(context, recordId);
    return { schema: "nexus.business-export.v1", version: record.version, info: record.data.info,
      editable: record.data.editable, files: record.data.files, planning: record.data.planning || null, lastWorkflow: record.data.lastWorkflow || null, subscription: record.data.subscription, exportedAt: new Date().toISOString() };
  }
  async remove(context, recordId, body) {
    await this.authorize(context, true);
    if (body.confirmed !== true) fail("business_confirmation_required", "Confirm deletion first.", 409);
    return this.repository.deleteOwned({ tenantId: context.tenantId, ownerId: context.userId, recordId, expectedVersion: body.expectedVersion });
  }
  async preview(context, recordId, body) {
    await this.authorize(context); const record = await this.owned(context, recordId);
    const workspace = { ...record.data.editable, businessName: record.data.info.businessName };
    return { mode: "template-preview", externalAction: false, reply: templates.testAssistantReply(workspace, String(body.message || "").slice(0, 8000)) };
  }
  status() { return this.providers.status?.() || { aiConfigured: false, billingConfigured: false, liveCertified: false }; }
  async assistant(context, recordId, body) {
    await this.authorize(context, true);
    if (body.confirmed !== true) fail("business_confirmation_required", "Confirm sharing this draft with the AI provider.", 409);
    // Found live (business/personal sibling sweep): unlike plan() right below, this never checked
    // DATA_SCOPE (the base "you may use/store my business data" consent) before AI_SCOPE -- so once a
    // user revoked business consent (revokeConsent() correctly withdraws DATA_SCOPE/AI_SCOPE/
    // BILLING_SCOPE together), a later assistant() call with consent:true silently re-granted ONLY
    // AI_SCOPE and shared the entire workspace (all CRM/financial data in record.data.editable) with
    // the AI provider anyway, even though the user's base data-storage consent was not active.
    await this.consent(context);
    await this.consent(context, body.consent === true, AI_SCOPE);
    const record = await this.owned(context, recordId);
    if (!this.providers.assistant) fail("business_provider_unavailable", "Business AI is unavailable.", 503);
    return this.providers.assistant({ workspace: { ...record.data.editable, businessName: record.data.info.businessName }, message: String(body.message || "").slice(0, 8000), tenantId: context.tenantId });
  }
  async plan(context, recordId, body) {
    await this.authorize(context, true);
    if (body.confirmed !== true) fail("business_confirmation_required", "Confirm sharing business details with the AI planner.", 409);
    await this.consent(context); await this.consent(context, body.consent === true, AI_SCOPE);
    const record = await this.owned(context, recordId);
    if (record.version !== body.expectedVersion) fail("business_version_conflict", "Reload before planning.", 409);
    if (!this.providers.plan) fail("business_provider_unavailable", "Business AI planning is unavailable.", 503);
    const planning = await this.providers.plan({ info: record.data.info, tenantId: context.tenantId });
    return this.repository.update({ tenantId: context.tenantId, recordId, actorId: context.userId, expectedVersion: record.version,
      data: { ...record.data, planning }, provenance: { source: "owner-requested-business-plan", externalAction: false, providerInvoked: true } });
  }
  async checkout(context, recordId, body) {
    await this.authorize(context, true);
    if (body.confirmed !== true) fail("business_confirmation_required", "Confirm creating a provider checkout.", 409);
    // Found live (business/marketplace audit): unlike assistant()/plan() above (both fixed to check base
    // DATA_SCOPE before their own AI_SCOPE), this only ever checked BILLING_SCOPE -- so a user who
    // revoked all business consent (revokeConsent() withdraws DATA_SCOPE/AI_SCOPE/BILLING_SCOPE together)
    // could still re-grant just BILLING_SCOPE with a later checkout({consent:true}) call and get a real
    // Stripe checkout session created, even though their base "you may use/store my business data"
    // consent was never re-confirmed.
    await this.consent(context);
    await this.consent(context, body.consent === true, BILLING_SCOPE);
    const record = await this.owned(context, recordId);
    if (record.version !== body.expectedVersion) fail("business_version_conflict", "Reload before creating checkout.", 409);
    if (record.data.subscription?.state === "active") fail("business_subscription_active", "This workspace already has a verified paid subscription.", 409);
    // Found live (calendar-sync sibling sweep, same shape as
    // syncAppointment's already-synced guard above): the version-conflict
    // check just above only catches a stale-version replay (e.g. a
    // double-click before the first response lands); it does nothing for a
    // second, version-current checkout request while an earlier one is still
    // pending. That created a real SECOND Stripe Checkout Session (a new
    // idempotency key, since the key is derived from the now-bumped record
    // version) and overwrote the stored sessionId, orphaning the first
    // session -- if the customer then completed payment on the orphaned
    // session, the webhook's sessionId-identity check would reject that
    // payment's event, so a real charge could land with the workspace never
    // marked active. refreshSubscription() (which re-checks the real Stripe
    // session and can flip a genuinely abandoned one to "expired") is the
    // supported way past this, not silently minting another session.
    if (["checkout_created", "pending_payment"].includes(record.data.subscription?.state)) {
      fail("business_checkout_pending", "A checkout for this workspace is already pending. Use the existing checkout link, or refresh the subscription status once it has expired.", 409);
    }
    if (!this.providers.checkout) fail("business_provider_unavailable", "Business billing is unavailable.", 503);
    // the free first month is once per business (front-desk-plans.js TRIAL_DAYS)
    const trial = body.trial === true;
    if (trial && record.data.subscription?.trialUsed) fail("business_trial_used", "This business has already had its free first month.", 409);
    const created = await this.providers.checkout({ tenantId: context.tenantId, ownerId: context.userId, recordId, version: record.version, plan: body.plan, trial });
    const subscription = record.data.subscription?.trialUsed ? { ...created, trialUsed: true } : created;
    return this.repository.update({ tenantId: context.tenantId, recordId, actorId: context.userId, expectedVersion: record.version,
      data: { ...record.data, subscription }, provenance: { source: "stripe-checkout", paid: false } });
  }
  async refreshSubscription(context, recordId) {
    await this.authorize(context, true); await this.consent(context, false, BILLING_SCOPE);
    const record = await this.owned(context, recordId);
    if (!this.providers.refresh) fail("business_provider_unavailable", "Business billing is unavailable.", 503);
    const verified = await this.providers.refresh({ tenantId: context.tenantId, ownerId: context.userId, recordId, sessionId: record.data.subscription?.sessionId });
    return this.repository.update({ tenantId: context.tenantId, recordId, actorId: context.userId, expectedVersion: record.version,
      data: { ...record.data, subscription: { ...record.data.subscription, ...verified } }, provenance: { source: "stripe-session-verification" } });
  }
  async grantConsent(context, body) {
    await this.authorize(context, true);
    if (body.confirmed !== true) fail("business_confirmation_required", "Confirm business storage consent first.", 409);
    await this.consent(context, true);
    return { granted: true, scope: DATA_SCOPE };
  }
  async revokeConsent(context) {
    await this.authorize(context);
    const revoked = [];
    for (const scope of ALL_SCOPES) {
      const consent = await this.consents.active({ tenantId: context.tenantId, subjectId: context.userId, scope });
      if (consent) { await this.consents.revoke({ tenantId: context.tenantId, subjectId: context.userId, consentId: consent.consent_id }); revoked.push(scope); }
    }
    return { revoked: true, scopes: revoked };
  }
  async webhook(raw, signature) {
    if (!this.providers.verifyWebhook) fail("business_provider_unavailable", "Business billing webhooks are unavailable.", 503);
    const event = this.providers.verifyWebhook(raw, signature);
    // Kyro for Business (6 Dec 2026): a subscription's later life comes as invoices and subscription changes, found by the ids put on the subscription at checkout (providers.js)
    if (["invoice.paid", "invoice.payment_failed", "customer.subscription.deleted", "customer.subscription.updated"].includes(event.type)) return this.subscriptionEvent(event);
    if (!["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed", "checkout.session.expired"].includes(event.type)) return { received: true, ignored: true };
    const session = event.data?.object;
    const meta = session?.metadata || {};
    // a sign-up from the website has no workspace yet: nexus/business/signup.js makes it (and reads the checkout from Stripe itself)
    if (meta.kyroSignup) {
      if (!this.onSignupPaid || !["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) return { received: true, ignored: true };
      await this.onSignupPaid(session.id);
      return { received: true };
    }
    if (!meta.nexusTenantId || !meta.nexusOwnerId || !meta.nexusRecordId || !Number.isFinite(event.created)) fail("business_webhook_invalid", "Checkout metadata is incomplete.");
    const record = await this.repository.getOwned({ tenantId: meta.nexusTenantId, ownerId: meta.nexusOwnerId, recordId: meta.nexusRecordId });
    const current = record.data.subscription || {};
    if (current.sessionId !== session.id || session.client_reference_id !== [meta.nexusTenantId, meta.nexusOwnerId, meta.nexusRecordId].join(":")) fail("business_checkout_identity_mismatch", "Checkout does not belong to this record.", 409);
    if (current.eventId === event.id || (current.eventCreated || 0) > event.created) return { received: true, duplicateOrStale: true };
    // a free-first-month checkout completes with nothing to pay: Stripe has the card, and the plan starts now
    const trialStart = current.trial === true && session.status === "complete" && session.payment_status === "no_payment_required";
    const paid = (session.status === "complete" && session.payment_status === "paid") || trialStart;
    if (current.paid && !paid) return { received: true, ignored: true };
    const ids = typeof session.subscription === "string" && /^sub_[A-Za-z0-9_]+$/.test(session.subscription) ? { subscriptionId: session.subscription } : {};
    if (typeof session.customer === "string" && /^cus_[A-Za-z0-9_]+$/.test(session.customer)) ids.customerId = session.customer;
    const started = paid && !current.paid ? frontDeskPlans.newPeriod({ ...current, usage: null }, { periodStart: new Date(event.created * 1000).toISOString(), periodEnd: "" }) : current;
    const subscription = { ...started, ...ids, ...(trialStart ? { trialUsed: true } : {}), paid, state: paid ? "active" : session.status === "expired" ? "expired" : "pending_payment",
      providerVerified: true, eventId: event.id, eventCreated: event.created };
    await this.repository.update({ tenantId: meta.nexusTenantId, recordId: record.record_id, actorId: "stripe-webhook",
      expectedVersion: record.version, data: { ...record.data, subscription }, provenance: { source: "stripe-signed-event", eventId: event.id } });
    return { received: true };
  }
  // a monthly invoice paid (a new month starts and its phone minutes are counted afresh), a failed payment (the plan pauses), a cancellation, or a status change
  async subscriptionEvent(event) {
    const object = event.data?.object || {};
    const isInvoice = event.type.startsWith("invoice.");
    const subscriptionId = isInvoice ? (typeof object.subscription === "string" ? object.subscription : object.parent?.subscription_details?.subscription) : object.id;
    const meta = (isInvoice ? object.subscription_details?.metadata || object.parent?.subscription_details?.metadata : object.metadata) || {};
    if (!/^sub_[A-Za-z0-9_]+$/.test(String(subscriptionId || "")) || !meta.nexusTenantId || !meta.nexusOwnerId || !meta.nexusRecordId || !Number.isFinite(event.created)) return { received: true, ignored: true };
    const record = await this.repository.getOwned({ tenantId: meta.nexusTenantId, ownerId: meta.nexusOwnerId, recordId: meta.nexusRecordId });
    const current = record.data.subscription || {};
    // only the subscription this workspace actually paid for; the first invoice may arrive before the checkout event that names it
    if (current.subscriptionId && current.subscriptionId !== subscriptionId) fail("business_checkout_identity_mismatch", "Subscription does not belong to this record.", 409);
    if (current.subscriptionEventId === event.id || (current.subscriptionEventCreated || 0) > event.created) return { received: true, duplicateOrStale: true };
    let next = { ...current, subscriptionId };
    if (event.type === "invoice.paid") {
      const line = object.lines?.data?.find(item => item?.period) || {};
      const startAt = Number(line.period?.start || object.period_start), endAt = Number(line.period?.end || object.period_end);
      const periodStart = Number.isFinite(startAt) ? new Date(startAt * 1000).toISOString() : new Date(event.created * 1000).toISOString();
      const periodEnd = Number.isFinite(endAt) ? new Date(endAt * 1000).toISOString() : "";
      next = current.periodStart === periodStart ? { ...next, periodEnd } : frontDeskPlans.newPeriod(next, { periodStart, periodEnd });
      next = { ...next, paid: true, state: "active", plan: next.plan || meta.nexusPlan || "" };
    } else if (event.type === "invoice.payment_failed") next = { ...next, paid: false, state: "past_due" };
    else if (event.type === "customer.subscription.deleted") next = { ...next, paid: false, state: "canceled" };
    else {
      const status = String(object.status || "");
      if (["past_due", "unpaid", "incomplete_expired"].includes(status)) next = { ...next, paid: false, state: "past_due" };
      else if (status === "canceled") next = { ...next, paid: false, state: "canceled" };
      else return { received: true, ignored: true };
    }
    next = { ...next, providerVerified: true, subscriptionEventId: event.id, subscriptionEventCreated: event.created };
    await this.repository.update({ tenantId: meta.nexusTenantId, recordId: record.record_id, actorId: "stripe-webhook",
      expectedVersion: record.version, data: { ...record.data, subscription: next }, provenance: { source: "stripe-signed-event", eventId: event.id } });
    return { received: true };
  }


}
module.exports = Object.freeze({ BusinessService, cleanInput, normalizeEditable, filesFor, DATA_SCOPE });
