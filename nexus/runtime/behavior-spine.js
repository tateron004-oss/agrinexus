"use strict";

const { NexusRuntimeError } = require("./authoritative-task-engine.js");
const { createWorkspaceOutcome } = require("../contracts/workspace-outcome.js");
const { createCommand } = require("../contracts/command.js");
const crypto = require("node:crypto");
const businessDispatch = require("../business/voice-dispatch.js");
const { resolveReminderTime, describeMoment, extractAssistantReminderTask } = require("../reminders/time-phrase.js");
const { setReplySw } = require("../reminders/swahili-reminder.js");
const { toSecondPerson } = require("../reminders/second-person.js");
const { isWomensCareSearch, WOMENS_CARE_NOTE } = require("../knowledge/womens-health-topics.js");
const replyPager = require("../brain/reply-pager.js");
const { isPrivateReminder } = require("../reminders/private-reminder.js");
const { userConfirmableConsent, consentRecipient, consentSendChannel, dailyCaps, informedConfirmationPrompt, genericConfirmationPrompt, declinedReply } = require("../consent/user-confirmable-consents.js");
const { consentLanguage } = require("../consent/consent-words.js");

// Errors from communications.send that mean nothing went out (the provider is switched off or not configured, or refused the
// request before sending). An undelivered text or failed call is not here: the provider did try, so it still counts.
const NOT_SENT_CODES = new Set(["communications_provider_unavailable", "communications_send_blocked", "automation_not_found", "automation_blocked", "automation_unreachable", "automation_restricted", "automation_incomplete"]);

class BehaviorSpine {
  constructor({ agent, engine, tasks, conversations, workspaceStates, businessPreview, reminderCancelPreview, translatePrompt, translateReply }) {
    if (!agent?.command || !engine?.executeTask || !tasks?.get || !workspaceStates?.stage || !workspaceStates?.acknowledge) {
      throw new Error("The authoritative agent, task engine, and task repository are required.");
    }
    Object.assign(this, { agent, engine, tasks, conversations, workspaceStates, businessPreview: typeof businessPreview === "function" ? businessPreview : null, reminderCancelPreview: typeof reminderCancelPreview === "function" ? reminderCancelPreview : null, translatePrompt: typeof translatePrompt === "function" ? translatePrompt : null });
    this.translateReply = typeof translateReply === "function" ? translateReply : null;
  }

  async turn({ input, context }) {
    // Long replies come one short piece at a time (brain/reply-pager.js): "more" brings the next one. The release checks read whole replies.
    const paging = context?.deterministicOnly !== true && !String(input?.conversationId || "").startsWith("cnv_acceptance_");
    const rest = paging ? replyPager.next(context?.userId, input?.text) : null;
    if (rest) return pagedEnvelope({ command: { commandId: `${input.correlationId}:more`, correlationId: input.correlationId, conversationId: input.conversationId || null },
      plan: { goal: String(input.text || ""), application: "conversation", riskTier: "low", clarification: null, steps: [], sourceRequired: false, planningAttempts: 0, knowledge: "reply-pager", responseLanguage: rest.lang, ...rest.extra }, piece: rest });
    const planned = await this.agent.command({ input, context });
    // Only for a caller that asked for deterministic answers alone (context.deterministicOnly): there was none, so nothing was created
    // and the caller carries on with its own pipeline.
    if (planned.action === "defer") return { schema: "nexus.behavior-turn.v1", authoritative: true, deferred: true, completed: false, state: "deferred", response: "" };
    // A plain conversational answer (greeting, "who are you", a general question answered without tools) has
    // no task to execute or render. AgentService already returned it; it used to fall through to
    // executeTask(planned.task.taskId) with no task and surface as a 503 "runtime unavailable".
    if (planned.action === "respond") {
      const plan = planned.plan;
      const first = paging ? replyPager.page(context?.userId, planned.response, { plan, asked: input?.text, lang: plan?.responseLanguage || input?.locale,
        extra: { sources: plan?.sources, offers: plan?.offers, offerLine: plan?.offerLine } }) : null;
      if (first) return pagedEnvelope({ command: planned.command, plan, piece: first });
      return conversationEnvelope({ command: planned.command, plan, response: planned.response });
    }
    if (planned.action === "clarify") {
      return envelope({ command: planned.command, plan: planned.plan, task: planned.task,
        state: "clarification_required", completed: false,
        response: planned.plan.clarification, outcome: { verified: false, reason: "clarification_required" } });
    }

    const execution = await this.engine.executeTask({ context, taskId: planned.task.taskId }).catch(error => this.ownerProblem(error, planned.plan, planned.command));
    const task = await this.tasks.get({ tenantId: context.tenantId, taskId: planned.task.taskId, includeSteps: true });
    return this.resolveExecution({ command: planned.command, plan: planned.plan, execution, task, context });
  }

  // The structured-intake counterpart to turn(): the plan already came from a completed voice
  // intake's own collected answers (agent.intake(), via structured-intakes.js), never from the
  // AI planner, so there is no plan.response/plan.clarification branch to handle here -- a
  // structured intake's plan always has real steps to execute.
  async intakeTurn({ input, context }) {
    const planned = await this.agent.intake({ input, context });
    const execution = await this.engine.executeTask({ context, taskId: planned.task.taskId });
    const task = await this.tasks.get({ tenantId: context.tenantId, taskId: planned.task.taskId, includeSteps: true });
    return this.resolveExecution({ command: planned.command, plan: planned.plan, execution, task, context });
  }

  // Resumes a task left in awaiting_confirmation by turn(): approves or
  // rejects the pending step, then continues the same task through the same
  // execution states turn() itself handles, rather than letting a fresh
  // command re-plan from scratch and lose the pending step's context.
  async confirm({ input, context }) {
    const { taskId, stepId, approved } = input;
    if (!taskId) throw new NexusRuntimeError("task_id_required", "A task ID is required to confirm a pending step.", 400);
    if (!stepId) throw new NexusRuntimeError("step_id_required", "A step ID is required to confirm a pending step.", 400);
    const priorTask = await this.tasks.get({ tenantId: context.tenantId, taskId, includeSteps: true });
    if (!priorTask) throw new NexusRuntimeError("task_not_found", "Task not found.", 404);
    if (priorTask.ownerId !== context.userId && !context.hasRole?.("admin")) {
      throw new NexusRuntimeError("task_owner_required", "Only the task owner may confirm this task.", 403);
    }
    // An administrator may decline someone else's waiting step, never say yes to it: the step's tool would run as the administrator,
    // against the administrator's own records (the engine's approve() holds the same rule).
    if (approved && priorTask.ownerId !== context.userId) {
      throw new NexusRuntimeError("confirmation_owner_required", "Only the person this task belongs to can say yes to it.", 403);
    }
    // (the person's language, which the page sends with a yes or no: without it the reply after a no was English: live check, 26 Nov 2026)
    const command = createCommand({ text: input.text || (approved ? "Confirmed." : "Cancelled."),
      channel: input.channel || "api", locale: input.locale, correlationId: input.correlationId || crypto.randomUUID(),
      conversationId: priorTask.conversationId, taskId, tenantId: context.tenantId, actorId: context.userId });
    // (the stored steps name their tool tool_id; the sentences that say what was done ("Saved ...", "Cancelled your reminder ...") look for toolId, as in a plan made just now, so both names are given)
    const plan = { application: priorTask.application, goal: priorTask.goal, riskTier: priorTask.riskTier,
      clarification: null, steps: (priorTask.steps || []).map(step => ({ ...step, toolId: step.toolId || step.tool_id })) };
    await this.engine.approve({ tenantId: context.tenantId, taskId, stepId, actorId: context.userId, approved: Boolean(approved) });
    const consent = approved ? await this.recordConfirmedConsent({ priorTask, stepId, command, context, text: input.text, channel: input.channel }) : null;
    if (consent?.limitReached) {
      const response = `I did not send it: you have used today's limit of ${consent.limit} ${consent.noun || "messages"} through Nexus. Try again tomorrow.`;
      const cancelled = await this.engine.transition({ tenantId: context.tenantId, taskId, actorId: context.userId,
        nextState: "cancelled", reason: "Daily message send limit reached", outcome: { verified: false, reason: "send_limit_reached" } });
      await this.conversations?.append?.({ tenantId: context.tenantId, conversationId: command.conversationId,
        actorId: null, role: "assistant", content: response, provenance: { type: "send_limit_outcome", systemActor: "nexus-brain", taskId } });
      return envelope({ command, plan, task: cancelled, state: "cancelled", completed: false, response,
        outcome: { verified: false, reason: "send_limit_reached" } });
    }
    if (!approved) {
      const cancelled = await this.engine.transition({ tenantId: context.tenantId, taskId, actorId: context.userId,
        nextState: "cancelled", reason: "User declined the requested confirmation",
        outcome: { verified: false, reason: "declined_by_user" } });
      const declined = declinedReply(command?.locale || context?.locale || "en");
      await this.conversations?.append?.({ tenantId: context.tenantId, conversationId: command.conversationId,
        actorId: null, role: "assistant", content: declined,
        provenance: { type: "declined_outcome", systemActor: "nexus-brain", taskId } });
      return envelope({ command, plan, task: cancelled, state: "cancelled", completed: false,
        response: declined, outcome: { verified: false, reason: "declined_by_user" } });
    }
    let execution;
    try {
      execution = await this.engine.executeTask({ context, taskId }).catch(problem => this.ownerProblem(problem, plan, command));
    } catch (error) {
      // A send that verifiably went nowhere (the provider is off, or refused the request before sending) must not use up a slot in
      // the person's daily cap: release the consent that was recorded for it, but only one recorded by this very confirmation.
      if (consent?.justGranted && NOT_SENT_CODES.has(error?.code) && this.engine.consents?.release) {
        await this.engine.consents.release({ tenantId: context.tenantId, subjectId: context.userId, consentId: consent.consent_id, reason: error.code }).catch(() => null);
      }
      throw error;
    }
    const task = await this.tasks.get({ tenantId: context.tenantId, taskId, includeSteps: true });
    // The screen acknowledges what it showed with the ids the TASK was made under (the engine checks them against the task), so the result of a confirmation
    // carries those. The confirmation's own command (above) stays the one recorded with the consent. Without this, "yes" completed the write but the
    // acknowledgement was refused with 409 and the task stayed "verifying" for ever.
    const resultCommand = { ...command, commandId: task?.commandId || command.commandId, correlationId: task?.correlationId || command.correlationId };
    return this.resolveExecution({ command: resultCommand, plan, execution, task, context });
  }

  // What the person is asked before they say yes. A step that will write their health information says exactly what
  // is stored and that yes is consent; every other confirmation keeps the generic wording.
  // In the person's language (the command's locale, which is their saved language when the page sends none): a consent prompt in English was given to an
  // Amharic speaker in a live voice run (25 Nov 2026). The business and reminder sentences are built in English with the person's names and amounts in them, so for
  // any other language they are translated (translatePrompt); when that cannot be done the generic question in their language is asked: never the English sentence.
  async confirmationPrompt({ task, pendingStepId, context, language }) {
    const spoken = language || context?.locale || context?.language || "en";
    const generic = genericConfirmationPrompt(spoken);
    const step = (task?.steps || []).find(item => item.step_id === pendingStepId);
    const tool = step?.tool_id && this.engine.tools?.get ? await this.engine.tools.get(step.tool_id).catch(() => null) : null;
    const informed = informedConfirmationPrompt({ scope: tool?.consent_scope, step, language: spoken });
    if (informed) return informed;
    const english = (step?.tool_id === "business.manage" ? businessDispatch.confirmationPrompt(step.input?.command) || await this.businessPromptFor(step, context) : null)
      || (step?.tool_id === "reminders.cancel" ? await this.reminderCancelPromptFor(step, context) : null);
    if (!english) return generic;
    if (consentLanguage(spoken) === "en") return english;
    return (await this.translatedPrompt(english, consentLanguage(spoken))) || generic;
  }

  // Never blocks the prompt: any failure gives null, and the caller asks the generic question in the person's language.
  async translatedPrompt(text, language) {
    if (!this.translatePrompt) return null;
    try { const translated = await this.translatePrompt(text, language); return typeof translated === "string" && translated.trim() ? translated.trim() : null; } catch { return null; }
  }

  // The reminder that a cancel will remove, by name and time. Never blocks the prompt: any failure falls back to the generic wording.
  async reminderCancelPromptFor(step, context) {
    if (!this.reminderCancelPreview || !context) return null;
    try { return await this.reminderCancelPreview({ input: step.input || {}, context }); } catch { return null; }
  }

  // The specific sentence for a business write (who is added, which invoice, what is created), the same one the spoken path gives. Never blocks the prompt: any failure falls back to the generic wording.
  async businessPromptFor(step, context) {
    if (!this.businessPreview || !context) return null;
    try { return await this.businessPreview({ command: step.input?.command, args: step.input?.args, context }); } catch { return null; }
  }

  // Saying yes to that prompt is the person's consent to that one write. Bound to this task and scope, and only when the
  // task's own owner says it: an administrator confirming for someone else does not consent on their behalf.
  async recordConfirmedConsent({ priorTask, stepId, command, context, text, channel }) {
    const consents = this.engine.consents;
    if (!consents?.grant || !consents?.active || !this.engine.tools?.get) return null;
    if (priorTask.ownerId !== context.userId) return null;
    const step = (priorTask.steps || []).find(item => item.step_id === stepId);
    const tool = step?.tool_id ? await this.engine.tools.get(step.tool_id) : null;
    const policy = userConfirmableConsent(tool?.consent_scope, step);
    if (!policy) return null;
    // Found live: this used to reuse ANY active consent for the (task, scope) pair, regardless of which step it was
    // granted for. Several canonical tools share one consent_scope (health.record, health.chronic-intake, and
    // health.chronic-reading all use "health:record:write") -- so a compound request planned as two steps in one
    // task ("log my blood pressure and also my glucose reading") would have its SECOND step's own genuine
    // confirmation silently discarded: the person still had to say yes again (confirmation_state is per-step and
    // still enforced below), but the audit trail's stored receipt -- what they actually typed/said, its stepId,
    // commandId -- only ever recorded the FIRST step's confirmation, never the second's. Filtering by stepId keeps
    // a genuine RETRY of the same step idempotent (no duplicate grant, no extra count against a daily cap) while
    // giving every distinct step its own real, separately-receipted consent. Deliberately not passed at the
    // execute()-time consent gate in authoritative-task-engine.js -- that check only needs to know SOME step's
    // confirmation already covers this scope for this task, which stays correctly task+scope-scoped.
    const existing = await consents.active({ tenantId: context.tenantId, subjectId: context.userId, scope: tool.consent_scope, taskId: priorTask.taskId, stepId });
    if (existing) return existing;
    // A capped scope (message sends, calls) stops the action rather than consenting once the person's daily allowance is used.
    const grantArgs = { tenantId: context.tenantId, subjectId: context.userId, taskId: priorTask.taskId, scope: tool.consent_scope,
      purpose: policy.purpose, policyVersion: policy.policyVersion, recipient: consentRecipient(tool.consent_scope, step),
      receipt: { source: "user-confirmation", channel: channel || "api", sendChannel: consentSendChannel(tool.consent_scope, step), taskId: priorTask.taskId, stepId, commandId: command.commandId,
        correlationId: command.correlationId, confirmation: String(text || "").slice(0, 200), grantedAt: new Date().toISOString() } };
    let granted;
    if (consents.grantIfUnderCap) {
      // The real repository checks every cap and grants inside one locked transaction, closing the
      // check-then-grant race a separate countGrantedSince()-then-grant() sequence can't (see
      // grantIfUnderCap's own comment in nexus/consent/repository.js).
      const result = await consents.grantIfUnderCap({ ...grantArgs, caps: dailyCaps(tool.consent_scope, step) });
      if (result?.limitReached) return result;
      granted = result;
    } else {
      if (consents.countGrantedSince) {
        for (const cap of dailyCaps(tool.consent_scope, step)) {
          const used = await consents.countGrantedSince({ tenantId: context.tenantId, subjectId: context.userId, scope: tool.consent_scope, hours: 24, channel: cap.channel });
          if (used >= cap.limit) return { limitReached: true, limit: cap.limit, noun: cap.noun };
        }
      }
      granted = await consents.grant(grantArgs);
    }
    // Found live (record-repository/consent follow-up audit): the actual
    // moment of informed consent -- a real person hearing/reading the
    // prompt and saying yes -- was never written to the audit trail here,
    // even though the codebase's own acceptance self-test probe
    // (server-runtime-adapter.js) already audits consent.granted/revoked
    // for its synthetic grant/revoke. The grant itself persists in
    // nexus_consents regardless, but an auditor reviewing nexus_audit_events
    // (documented as "everything Kyro did") saw only the resulting
    // tool.completed event, with no trace of when/how consent was obtained.
    if (this.engine.audit) await this.engine.audit.record({ tenantId: context.tenantId, actorId: context.userId,
      correlationId: command.correlationId, taskId: priorTask.taskId, eventType: "consent.granted", outcome: "success",
      metadata: { consentId: granted.consent_id, scope: tool.consent_scope, stepId } });
    return { ...granted, justGranted: true };
  }

  // A business answer is built in English from the owner's records; in another language it is translated (the English stays if that cannot be done, so nothing is lost).
  async ownerReply(plan, task, command, context) {
    const language = String(command?.locale || "en").slice(0, 2).toLowerCase();
    const answer = businessAnswerResponse(plan, task) || (language === "sw" ? "" : documentSavedResponse(plan, task, context));
    if (!answer || language === "en" || !this.translateReply) return "";
    try { return String(await this.translateReply(answer, language) || "").trim(); } catch { return ""; }
  }

  // Why a business request could not be done ("Nothing was sent ...") is put into the owner's language too; the failure itself is unchanged.
  async ownerProblem(error, plan, command) {
    const language = String(command?.locale || "en").slice(0, 2).toLowerCase();
    if (language !== "en" && this.translateReply && (plan?.steps || []).some(step => /^business\./.test(String(step?.toolId || "")))) {
      const said = await this.translateReply(String(error?.message || ""), language).catch(() => null);
      if (said) error.message = said;
    }
    throw error;
  }

  async resolveExecution({ command, plan, execution, task, context }) {
    if (execution.state === "awaiting_confirmation") {
      return envelope({ command, plan, task, execution, state: "confirmation_required", completed: false,
        response: await this.confirmationPrompt({ task, pendingStepId: execution.pendingStepId, context, language: command?.locale }),
        outcome: { verified: false, reason: "confirmation_required", pendingStepId: execution.pendingStepId } });
    }
    if (execution.state === "awaiting_render") {
      const owners = await this.ownerReply(plan, task, command, context);
      const result = envelope({ command, plan, task, execution, state: "render_required", completed: false,
        response: owners || reminderSetResponse(plan, context) || healthSavedResponse(plan, context) || placesFoundResponse(plan, task, context) || documentSavedResponse(plan, task, context) || businessAnswerResponse(plan, task) || reminderCancelledResponse(plan, task) || automationSentResponse(plan, task) || "Nexus completed the governed execution and is rendering the verified result.",
        outcome: { verified: true, renderVerified: false, reason: "renderer_acknowledgement_required" } });
      await this.workspaceStates.stage({ tenantId: context.tenantId, ownerId: context.userId,
        taskId: task.taskId, outcome: result.render });
      return result;
    }
    if (!execution.completed || execution.state !== "completed" || task?.outcome?.verified !== true) {
      throw new NexusRuntimeError("behavior_outcome_unverified",
        "Nexus did not verify a visible or audible outcome, so the request is not complete.", 502);
    }
    const response = completedResponse(task);
    await this.conversations?.append?.({ tenantId: context.tenantId, conversationId: command.conversationId,
      actorId: null, role: "assistant", content: response,
      provenance: { type: "verified_outcome", systemActor: "nexus-brain", taskId: task.taskId,
        receiptIds: execution.receipts.map(item => item.receiptId) } });
    return envelope({ command, plan, task, execution, state: "completed", completed: true, response,
      outcome: { verified: true, visibleOrAudible: true,
        receiptIds: execution.receipts.map(item => item.receiptId) } });
  }

  async acknowledge({ input, context }) {
    const execution = await this.engine.acknowledgeRender({ context, taskId: input.taskId,
      commandId: input.commandId, correlationId: input.correlationId, workspace: input.workspace, rendered: input.rendered,
      visible: input.visible, audible: input.audible, evidence: input.evidence });
    await this.workspaceStates.acknowledge({ tenantId: context.tenantId, actorId: context.userId,
      taskId: input.taskId, receipt: { rendered: input.rendered, visible: input.visible,
        audible: input.audible, evidence: input.evidence, observedAt: input.observedAt } });
    return Object.freeze({ schema: "nexus.behavior-acknowledgement.v1", authoritative: true,
      legacyFallbackUsed: false, taskId: input.taskId, commandId: input.commandId,
      state: execution.state, completed: execution.completed, outcome: execution.outcome });
  }
}

// What is said after a send to an outside automation was accepted: which automation, and the words that went (never the link).
function automationSentResponse(plan, task) {
  try {
    const step = (plan?.steps || []).find(item => item?.toolId === "automations.trigger");
    if (!step) return "";
    const output = (task?.steps || []).find(item => item?.tool_id === "automations.trigger")?.output;
    if (output?.sent !== true) return "";
    const words = String(step.input?.text || "").replace(/\s+/g, " ").trim().slice(0, 160);
    return `Sent to your automation ${output.connection || step.input?.connection}${words ? `: "${words}"` : ""}. The outside service accepted it.`;
  } catch { return ""; }
}

// What is said after a one-time reminder is set: the task and the time, in the person's own words and time zone, not "Nexus completed the governed execution".
// It reads the time the same way the reminder was scheduled (the same parser and the same time zone), so what is said is what was set.
function reminderSetResponse(plan, context) {
  try {
    const step = (plan?.steps || []).find(item => item?.toolId === "reminders.schedule");
    if (!step) return "";
    const input = step.input || {};
    const rawText = String(input.when || input.reminder || input.text || input.message || input.title || "").trim();
    const offset = Number(input.timeOffsetMinutes);
    const hasOffset = Number.isFinite(offset) && offset > 0 && offset <= 60 * 24 * 365;
    if (!rawText && !hasOffset) return "";
    const task = extractAssistantReminderTask(String(input.reminder || input.title || rawText).trim());
    // Asked for in Kiswahili: answered in Kiswahili, with the time it was set for.
    if (input.language === "sw" && input.reminder) {
      const timing = hasOffset ? null : resolveReminderTime(rawText, { timeZone: context?.timeZone, language: "sw" });
      const whenSw = hasOffset ? `baada ya dakika ${offset}, ${describeMoment(new Date(Date.now() + offset * 60000), { timeZone: context?.timeZone, language: "sw" })}`
        : timing.status === "ok" ? timing.readbackSw : String(input.whenSw || "").trim();
      return whenSw ? `${setReplySw({ task: String(input.reminder).trim(), whenSw })}${isPrivateReminder(String(input.reminder)) ? " Arifa kwenye simu yako itasema tu kuwa una ukumbusho wa faragha." : ""}` : "";
    }
    // The time it was set for, read back in the person's own zone ("at 8:00 pm today"), so what is said is what was set.
    const when = hasOffset
      ? `in ${offset} minute${offset === 1 ? "" : "s"}, ${describeMoment(new Date(Date.now() + offset * 60000), { timeZone: context?.timeZone })}`
      : (() => { const timing = resolveReminderTime(rawText, { timeZone: context?.timeZone }); return timing.status === "ok" ? timing.readback : ""; })();
    if (!when) return "";
    // (about something private, the notification on the phone says only that she has a private reminder; she is told, so it is no surprise)
    return `Okay. I will remind you ${/^about\s/i.test(task) ? "" : "to "}${toSecondPerson(task)} ${when}.${isPrivateReminder(task) ? " The notification on your phone will say only that you have a private reminder." : ""}`;
  } catch { return ""; }
}

// After a yes to saving a health reading the person was told only "Nexus completed the governed execution and is rendering the verified result" (found walking the real page).
// Say what was saved, in plain words, from the step's own numbers. No guidance, no diagnosis: the clinician-reviewed wording stays where it is. English only for now;
// a Kiswahili sentence needs a fluent speaker, so a Kiswahili turn keeps the older line.
function healthSavedResponse(plan, context) {
  try {
    const step = (plan?.steps || []).find(item => item?.toolId === "health.record" || item?.toolId === "health.chronic-reading");
    if (!step) return "";
    const input = step.input || {};
    if (input.language === "sw" || context?.locale === "sw" || context?.language === "sw") return "";
    const num = key => (Number.isFinite(Number(input[key])) && input[key] !== null && input[key] !== "" ? Number(input[key]) : null);
    const systolic = num("systolic"); const diastolic = num("diastolic");
    if (systolic !== null && diastolic !== null) return `Saved your blood pressure reading: ${systolic} over ${diastolic}.`;
    if (num("glucose") !== null) return `Saved your blood sugar reading: ${num("glucose")}.`;
    if (num("oxygenSaturation") !== null) return `Saved your oxygen reading: ${num("oxygenSaturation")} percent.`;
    if (num("pulse") !== null) return `Saved your pulse reading: ${num("pulse")}.`;
    if (num("temperature") !== null) return `Saved your temperature reading: ${num("temperature")}.`;
    return "Saved your health reading.";
  } catch { return ""; }
}

// After "cancel my reminder about ..." and a yes, the person was told only "Done. It is on your screen." Say which reminder was cancelled, or why nothing was (none found, several match, none named).
function reminderCancelledResponse(plan, task) {
  try {
    // (a plan made just now names its tool toolId; the plan rebuilt from the stored task after a "yes" names it tool_id)
    if (!(plan?.steps || []).some(item => (item?.toolId || item?.tool_id) === "reminders.cancel")) return "";
    const out = Object.assign({}, ...(task?.steps || []).map(item => (item?.output && typeof item.output === "object" ? item.output : {})));
    if (out.cancelled === true && out.reminder) return `Cancelled your reminder "${String(out.reminder).trim()}".`;
    if (out.cancelled !== false) return "";
    const list = Array.isArray(out.candidates) ? out.candidates.filter(Boolean).slice(0, 5).join("; ") : "";
    if (out.reason === "ambiguous") return `More than one reminder matches, so I cancelled none.${list ? ` They are: ${list}.` : ""} Say which one, for example by what it is about.`;
    if (out.reason === "not_found") return `I could not find a reminder like that, so I cancelled nothing.${list ? ` Your reminders are: ${list}.` : " You have no upcoming reminders."}`;
    if (out.reason === "which_reminder") return `Which reminder should I cancel?${list ? ` You have: ${list}.` : " You have no upcoming reminders."}`;
    if (out.reason === "no_longer_upcoming") return "That reminder has already gone off or been cancelled, so nothing changed.";
    return "";
  } catch { return ""; }
}

// After "Find a pharmacy near me" / "Find a clinic near Kisumu" the person was told only "Nexus completed the governed execution..." (phrase sweep). Say what was found: the first few names, where it
// looked, the notes the search added (a guessed place, a different country), or the question when no town is known. A directory lookup only, never a booking.
function placesFoundResponse(plan, task, context) {
  try {
    const step = (plan?.steps || []).find(item => item?.toolId === "pharmacy.find" || item?.toolId === "clinic.find");
    if (!step) return "";
    const out = Object.assign({}, ...(task?.steps || []).map(item => (item?.output && typeof item.output === "object" ? item.output : {})));
    if (out.needsLocation && out.question) return String(out.question);
    const sw = context?.locale === "sw" || context?.language === "sw";
    const pharmacy = step.toolId === "pharmacy.find";
    const cards = Array.isArray(out.cards) ? out.cards : [];
    const notes = [out.locationNote, out.countryNote].filter(Boolean).join(" ");
    const near = out.searchedNear ? ` ${sw ? "karibu na" : "near"} ${out.searchedNear}` : "";
    if (!cards.length) return [sw ? `Sikupata ${pharmacy ? "duka la dawa" : "kliniki"}${near || " karibu"} sasa hivi.` : `I did not find a ${pharmacy ? "pharmacy" : "clinic"}${near || " nearby"} just now.`, notes].filter(Boolean).join(" ");
    const names = cards.slice(0, 5).map(card => card.name).filter(Boolean).join("; ");
    const head = sw ? `Nimepata ${pharmacy ? "maduka" : "kliniki"} ${cards.length}${near}: ${names}.` : `I found ${cards.length} ${pharmacy ? "pharmac" + (cards.length === 1 ? "y" : "ies") : "clinic" + (cards.length === 1 ? "" : "s")}${near}: ${names}.`;
    const kind = sw ? "Hii ni orodha ya mahali tu; hakuna kilichowekwa wala mtu aliyewasiliana naye." : "This is a directory lookup only; nothing was booked or contacted.";
    const womensCare = !pharmacy && isWomensCareSearch(plan?.goal) ? WOMENS_CARE_NOTE[sw ? "sw" : "en"] : "";
    return [head, kind, notes, womensCare].filter(Boolean).join(" ");
  } catch { return ""; }
}

// Found on production: "Create a document titled TEST Kyro check ..." really saved the document, and the person was told only "Nexus completed the governed execution and is rendering the verified
// result." Say what was saved: its name, what kind of file it is, and where to get it (the card carries the Download button).
const DOCUMENT_KIND_LABELS = Object.freeze({ pdf: "PDF", docx: "Word", md: "Markdown", txt: "text", json: "JSON" });
function documentSavedResponse(plan, task, context) {
  try {
    const step = (plan?.steps || []).find(item => item?.toolId === "documents.create");
    if (!step) return "";
    const out = Object.assign({}, ...(task?.steps || []).map(item => (item?.output && typeof item.output === "object" ? item.output : {})));
    if (!out.documentId) return "";
    const title = String(step.input?.title || out.title || "your document").replace(/\s+/g, " ").trim().slice(0, 80);
    const extension = String(out.filename || "").split(".").pop().toLowerCase();
    const kind = DOCUMENT_KIND_LABELS[extension] || DOCUMENT_KIND_LABELS[String(step.input?.format || "").toLowerCase()] || DOCUMENT_KIND_LABELS.txt;
    const sw = context?.locale === "sw" || context?.language === "sw";
    return sw
      ? `Nimehifadhi "${title}" kama faili ya ${kind}; bonyeza Download kwenye kadi.`
      : `Saved "${title}" as a ${kind} file; press Download on the card.`;
  } catch { return ""; }
}

// "Open the business workspace" / "show my business workspace": the business tool already worded its answer ("You do not have a business or nonprofit workspace yet. Tell me its name and what it does,
// and I can start one."), and the person was told only "Nexus completed the governed execution...". Say the tool's own answer.
function businessAnswerResponse(plan, task) {
  try {
    const step = (plan?.steps || []).find(item => /^business\./.test(String(item?.toolId || "")));
    if (!step) return "";
    const out = Object.assign({}, ...(task?.steps || []).map(item => (item?.output && typeof item.output === "object" ? item.output : {})));
    const answer = String(out.response || out.summary || "").replace(/\s+/g, " ").trim();
    return answer ? answer.slice(0, 400) : "";
  } catch { return ""; }
}

function completedResponse(task) {
  const explicit = task?.outcome?.summary || task?.outcome?.message;
  return explicit || `Completed and verified: ${task.goal}`;
}

// The client speaks and shows result.response for any state other than render_required, so a conversational
// turn carries no workspace render (there is no authoritative workspace for "conversation").
// One piece on the screen with its sources; what to do next is offered after the last piece.
function pagedEnvelope({ command, plan, piece }) {
  const { offers = [], offerLine, ...base } = { ...plan, ...piece.extra };
  const paged = Object.freeze({ ...base, response: piece.response, screen: Object.freeze({ headline: piece.chunk }),
    offers: piece.more ? [{ id: "kl-more", label: piece.moreLabel, command: "more" }] : offers || [], ...(!piece.more && offerLine ? { offerLine } : {}) });
  return conversationEnvelope({ command, plan: paged, response: piece.response });
}

function conversationEnvelope({ command, plan, response }) {
  return Object.freeze({ schema: "nexus.behavior-turn.v1", authoritative: true, legacyFallbackUsed: false,
    commandId: command.commandId, correlationId: command.correlationId, conversationId: command.conversationId,
    taskId: null, application: "conversation", state: "completed", completed: true, response,
    outcome: { verified: true, reason: "conversation_response", modelAnswered: plan?.modelAnswered === true },
    plan, receipts: [], render: null });
}

function envelope({ command, plan, execution = null, task = null, state, completed, response, outcome }) {
  const render = createWorkspaceOutcome({ command, plan, task, state, response, outcome });
  return Object.freeze({ schema: "nexus.behavior-turn.v1", authoritative: true,
    legacyFallbackUsed: false, commandId: command.commandId,
    correlationId: command.correlationId, conversationId: command.conversationId,
    taskId: task?.taskId || null, application: plan.application, state, completed,
    response, outcome, plan,
    receipts: execution?.receipts || [], render });
}

module.exports = Object.freeze({ BehaviorSpine, automationSentResponse, healthSavedResponse, placesFoundResponse, documentSavedResponse, businessAnswerResponse, reminderSetResponse, reminderCancelledResponse });
