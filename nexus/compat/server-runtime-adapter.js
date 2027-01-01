"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { createBusinessApi } = require("../business/api.js");
const { createRecentSubmissions } = require("../intake/recent-submissions.js");
const { createRuntime } = require("../runtime/create-runtime.js");
const { checkRuntimeHealth } = require("../runtime/health.js");
const { createTaskApi } = require("./task-api.js");
const { createWaitingApprovalsApi } = require("./waiting-approvals.js");
const { createAutomationsApi } = require("../automations/api.js");
const { createControlApi } = require("./control-api.js");
const { createSyncApi } = require("./sync-api.js");
const { NexusRuntimeError } = require("../runtime/authoritative-task-engine.js");
const { MemoryRepository } = require("../memory/repository.js");
const { evaluateObservabilityAlerts } = require("../observability/alert-evaluator.js");
const { executeProductionCase } = require("../path2/production-case.js");
const { createAcceptanceCleanup } = require("../acceptance/data-hygiene.js");
const { classifyRuntimeError } = require("../runtime/error-taxonomy.js");
const { createWorkspaceOutcome } = require("../contracts/workspace-outcome.js");
const { createNavigationService } = require("../navigation/service.js");
const { repeatTurnAnyLanguage } = require("../reminders/repeat-turn.js");
const { resolveReminderTimeZone } = require("../reminders/time-zone.js");
const { createDeliveryReminders } = require("../reminders/delivery-store.js");
const { createMemoryNotifications, createMemoryRepeatStore } = require("../reminders/memory-stores.js");
const { createMemoryContactStore } = require("../memory/memory-contact-store.js");
const { createMemoryRecords } = require("../health/memory-records.js");
const { createPublicPages } = require("../pages/public-pages.js");
const { createMorningEmail, zoneOf } = require("../business/morning-email.js");
const autoBooking = require("../business/auto-booking.js");
const frontDeskPlans = require("../business/front-desk-plans.js");
const { BusinessRepository } = require("../business/repository.js");
const { planFrontDeskSetup } = require("../business/front-desk-setup.js");
const { normalizeEditable } = require("../business/service.js");
const { createPhoneFrontDesk, DEMO_ANSWERS } = require("../business/phone-front-desk.js");

function safeDatabaseIdentifier(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 128);
}

function createServerRuntimeAdapter({ env = process.env, resolveUser, readJson, logger = console,
  createRuntimeFn = createRuntime, checkHealthFn = checkRuntimeHealth, isRestrictedFrom = () => false, memoryContactStore = null, urgentFallback = null, lessonVoice = null, emailOwner = null, businessSignupPaid = null, findOwner = null, sendMail = null, reminderSample = null } = {}) {
  let runtimePromise = null;
  let lessonScreen = null;
  // A finished interview sent twice (the page gave up waiting and the person said yes again) is saved once.
  const recentIntakes = createRecentSubmissions();
  // The GPS's place search, reverse lookup and routing (see navigation/service.js). Position is never logged or stored.
  const navigation = createNavigationService({ env });
  async function runtime() {
    if (!runtimePromise) runtimePromise = Promise.resolve().then(() => createRuntimeFn({ env, logger, reminderSample })).catch(error => { runtimePromise = null; throw error; });
    return runtimePromise;
  }
  async function status() {
    try { const active = await runtime(); await active.ready; return await checkHealthFn(active, { env }); }
    catch (error) { const failure = classifyRuntimeError(error); return { ok: false, authoritative: true, durable: false,
      category: failure.category, code: failure.code, retryable: failure.retryable,
      message: `${failure.message} No legacy write fallback was used.`,
      legacyWriteFallbackUsed: false, releaseSha: env.RENDER_GIT_COMMIT || env.GIT_SHA || "development" }; }
  }
  // The owner's public pages ("/p/<code>": a landing page, form, survey or booking page). No sign-in: see nexus/pages/public-pages.js for what keeps that safe.
  const publicPages = createPublicPages({
    emailOwner,
    // the owner's "Cancel this booking" button (morning-email.js, made just below)
    cancelLink: (recordId, key) => (env.SESSION_SECRET && sendMail ? morningEmail.cancelLink(recordId, key) : ""),
    runtime: async () => { const active = await runtime(); await active.ready; return active; },
    env, logger,
    notify: async ({ tenantId, userId, key, title, body }) => { const active = await runtime(); return active.notifications.enqueue({ tenantId, userId, channel: "push", scheduledAt: new Date(), idempotencyKey: key, content: { title, body, kind: "page_answer" } }); }
  });
  // Kyro for Business, the morning email and the follow-ups the owner approves from it, with no sign-in (see nexus/business/morning-email.js).
  const records = async () => { const active = await runtime(); await active.ready; return new BusinessRepository(active.db); };
  const morningEmail = createMorningEmail({
    env, logger, findOwner, send: sendMail,
    origin: () => String(env.KYRO_BUSINESS_ORIGIN || "https://learn.koachlearn.com").replace(/\/+$/, ""),
    active: record => frontDeskPlans.access(record.data.subscription, env).chat,
    repository: {
      list: async () => (await records()).listMorningEmailWorkspaces(),
      get: async recordId => (await records()).findBusinessRecord({ recordId }),
      update: async (record, data) => (await records()).update({ tenantId: record.tenant_id, recordId: record.record_id, actorId: record.owner_id, expectedVersion: record.version, data, provenance: { source: "morning-email" } })
    }
  });
  const sendMorningEmails = () => (findOwner && sendMail ? morningEmail.sendDue() : Promise.resolve({ checked: 0, sent: 0 }));
  // Kyro for Business, the phone front desk: a customer calling a business's own number (see nexus/business/phone-front-desk.js; the TwiML is in server.js)
  const phoneFrontDesk = createPhoneFrontDesk({
    emailOwner,
    runtime: async () => { const active = await runtime(); await active.ready; return active; },
    env, logger,
    notify: async ({ tenantId, userId, key, title, body }) => { const active = await runtime(); return active.notifications.enqueue({ tenantId, userId, channel: "push", scheduledAt: new Date(), idempotencyKey: key, content: { title, body, kind: "phone_message" } }); }
  });
  const phoneFrontDeskTurn = request => phoneFrontDesk.turn(request);
  // A business that signed up and paid on the website (nexus/business/signup.js): its workspace, its front desk answers, its Ask Us chat page and its plan, made for its own new account.
  // Safe to run again: the workspace is made once and the answers replace the ones from the last run.
  async function setUpSignedBusiness({ user, businessName, answers, language, subscription, zone = "", booking = null }) {
    const active = await runtime(); await active.ready;
    const api = createBusinessApi(active, { env });
    const context = { tenantId: user.tenantId, userId: user.id, requestId: null };
    const root = "/api/nexus/runtime/business/clients";
    const record = (await api.handle({ method: "GET", pathname: root, context })).body.clients[0]
      || (await api.handle({ method: "POST", pathname: root, context, body: { businessName, consent: true } })).body;
    // the owner agreed to both on the form: keeping the business's details, and the monthly plan
    for (const scope of ["business:client-data", "business:billing"]) {
      if (!await active.consents.active({ tenantId: context.tenantId, subjectId: context.userId, scope }))
        await active.consents.grant({ tenantId: context.tenantId, subjectId: context.userId, scope, purpose: "Website sign-up", policyVersion: "business-services-v1", receipt: { userConfirmed: true, requestId: null } });
    }
    const plan = planFrontDeskSetup({ args: { frontDesk: answers }, editable: record.data.editable, workspace: businessName, today: new Date().toISOString().slice(0, 10) });
    const editable = plan.apply ? plan.apply(record.data.editable) : record.data.editable;
    if (language !== "en") editable.phoneLanguages = language;
    // the chat page opens in the owner's language (a visitor can pick another)
    editable.pages = (editable.pages || []).map(page => (page.kind === "chat" ? { ...page, lang: language } : page));
    // the booking page, from the days and times the owner ticked (auto-booking.js)
    const booked = autoBooking.sync(editable, booking, { slug: record.data.bookingSlug, zone: zoneOf(zone), lang: language, today: new Date().toISOString().slice(0, 10) });
    await new BusinessRepository(active.db).update({ tenantId: context.tenantId, recordId: record.record_id, actorId: context.userId, expectedVersion: record.version,
      data: { ...record.data, editable: normalizeEditable(record.data.info, booked.editable), bookingSlug: booked.slug, subscription: subscription(record.data.subscription), morningEmail: { ...(record.data.morningEmail || {}), on: true, zone, lang: language } }, provenance: { source: "website-signup" } });
    return { recordId: record.record_id, slug: (editable.pages || []).find(page => page.kind === "chat")?.slug || "", bookingSlug: booking ? booked.slug : "" };
  }
  // the platform's demo shop gets sample details the first time its phone is called, and only while nobody has taught it anything (phone-front-desk.js, the demo line)
  async function setUpDemoBusiness({ user, businessName }) {
    const active = await runtime(); await active.ready;
    const api = createBusinessApi(active, { env });
    const context = { tenantId: user.tenantId, userId: user.id, requestId: null };
    const root = "/api/nexus/runtime/business/clients";
    const record = (await api.handle({ method: "GET", pathname: root, context })).body.clients[0]
      || (await api.handle({ method: "POST", pathname: root, context, body: { businessName, consent: true } })).body;
    if ((record.data.editable?.chatAnswers || []).length || (record.data.editable?.hours || []).length) return false;
    const plan = planFrontDeskSetup({ args: { frontDesk: DEMO_ANSWERS }, editable: record.data.editable, workspace: businessName, today: new Date().toISOString().slice(0, 10) });
    if (!plan.apply) return false;
    // a caller can press 2 for Spanish
    const editable = { ...plan.apply(record.data.editable), phoneLanguages: "es" };
    await new BusinessRepository(active.db).update({ tenantId: context.tenantId, recordId: record.record_id, actorId: context.userId, expectedVersion: record.version,
      data: { ...record.data, editable: normalizeEditable(record.data.info, editable) }, provenance: { source: "demo-phone-line" } });
    return true;
  }
  // the owner changes their answers from the private link in their welcome email (signup.js). The form is the whole truth: an emptied box is removed, opening hours included
  async function updateSignedAnswers({ user, answers, booking = null }) {
    const active = await runtime(); await active.ready;
    const api = createBusinessApi(active, { env });
    const context = { tenantId: user.tenantId, userId: user.id, requestId: null };
    const record = (await api.handle({ method: "GET", pathname: "/api/nexus/runtime/business/clients", context })).body.clients[0];
    if (!record) throw new Error("the business's workspace was not found");
    const base = { ...record.data.editable, hours: [] };
    const plan = planFrontDeskSetup({ args: { frontDesk: answers }, editable: base, workspace: record.data.info?.businessName || "", today: new Date().toISOString().slice(0, 10) });
    if (!plan.apply) throw new Error("the answers could not be saved");
    const language = record.data.morningEmail?.lang || "en";
    const booked = autoBooking.sync(plan.apply(base), booking, { slug: record.data.bookingSlug, zone: zoneOf(record.data.morningEmail?.zone), lang: language, today: new Date().toISOString().slice(0, 10) });
    await new BusinessRepository(active.db).update({ tenantId: context.tenantId, recordId: record.record_id, actorId: context.userId, expectedVersion: record.version,
      data: { ...record.data, editable: normalizeEditable(record.data.info, booked.editable), bookingSlug: booked.slug }, provenance: { source: "website-answers" } });
    return { bookingSlug: booking ? booked.slug : "" };
  }
  async function handle(req, res, url, send) {
    if (url.pathname.startsWith("/p/")) return publicPages.handle(req, res, url);
    if (["/business/follow-up", "/business/morning", "/business/booking"].includes(url.pathname)) return morningEmail.handle(req, res, url);
    if (!url.pathname.startsWith("/api/nexus/runtime")) return false;
    if (url.pathname === "/api/nexus/runtime/status" && req.method === "GET") { const result = await status(); send(res, result.ok ? 200 : 503, result); return true; }
    if (url.pathname === "/api/nexus/runtime/production-acceptance" && req.method === "GET") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      let acceptanceStage = "runtime-create";
      try {
        const active = await runtime();
        acceptanceStage = "runtime-ready"; await active.ready;
        acceptanceStage = "runtime-health"; const health = await checkHealthFn(active, { env });
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        acceptanceStage = "acceptance-report";
        const report = await active.acceptance.report({ releaseSha, applications: active.applications, health });
        send(res, report.ok ? 200 : 503, report);
      } catch (error) {
        const code = error.code || "acceptance_evidence_unavailable";
        const stage = String(error.stage || acceptanceStage || "runtime-initialization").replace(/[^a-z0-9-]/gi, "").slice(0, 64);
        logger.error?.("authoritative.acceptance.unavailable", { code, stage });
        send(res, 503, { ok: false, authoritative: true, releaseSha: env.RENDER_GIT_COMMIT || env.GIT_SHA || "development", code, stage,
          error: "Production acceptance evidence is unavailable; no readiness value was inferred." });
      }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/evidence" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try { const active=await runtime();await active.ready;const body=await readJson(req);const releaseSha=env.RENDER_GIT_COMMIT||env.GIT_SHA||"development";
        if(body.releaseSha!==releaseSha){send(res,409,{error:"Evidence SHA does not match the active release.",code:"evidence_sha_mismatch"});return true;}
        const result=await active.acceptance.recordEvidence({...body,releaseSha,sourceSha:releaseSha});send(res,201,{ok:true,evidence:result});
      } catch(error){send(res,400,{error:error.message,code:error.code||"evidence_rejected"});} return true;
    }
    if (url.pathname === "/api/nexus/runtime/path2/usability-sessions" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try { const active = await runtime(); await active.ready; const body = await readJson(req);
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Usability evidence SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const session = await active.path2Evidence.recordUsabilitySession(body); send(res, 201, { ok: true, session });
      } catch (error) { send(res, 400, { error: error.message, code: error.code || "usability_evidence_rejected" }); } return true;
    }
    if (url.pathname === "/api/nexus/runtime/path2/lane-evidence" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try { const active = await runtime(); await active.ready; const body = await readJson(req);
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Path 2 lane evidence SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const evidence = await active.path2Evidence.recordLaneEvidence({ ...body, releaseSha });
        send(res, 201, { ok: true, evidence });
      } catch (error) { send(res, 400, { error: error.message, code: error.code || "path2_lane_evidence_rejected" }); } return true;
    }
    if (url.pathname === "/api/nexus/runtime/path2/machine-cases" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try { const active = await runtime(); await active.ready; const body = await readJson(req);
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Path 2 machine case SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const machineCase = await active.path2Evidence.recordMachineCase({ ...body, releaseSha });
        send(res, 201, { ok: true, machineCase });
      } catch (error) { send(res, 400, { error: error.message, code: error.code || "path2_machine_case_rejected" }); } return true;
    }
    if (url.pathname === "/api/nexus/runtime/path2/production-case" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try { const active = await runtime(); await active.ready; const body = await readJson(req); const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Path 2 case SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const evidence = await executeProductionCase({ active, principal: await acceptancePrincipal(active), input: body, releaseSha });
        const deferRecording = body.deferRecording === true && ["crossApplication", "verification"].includes(body.lane);
        let duplicate = false; try { if (!deferRecording) await active.path2Evidence.recordMachineCase(evidence); }
        catch (error) { if (error.code !== "duplicate_machine_case") throw error; duplicate = true; }
        send(res, evidence.passed ? (duplicate ? 200 : 201) : 422, { ok: evidence.passed, evidence, duplicate, deferred: deferRecording });
      } catch (error) { send(res, 400, { error: error.message, code: error.code || "path2_production_case_rejected" }); } return true;
    }
    if (url.pathname === "/api/nexus/runtime/path2/stability-passes" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try { const active = await runtime(); await active.ready; const body = await readJson(req);
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Path 2 stability receipt SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const stabilityPass = await active.path2Evidence.recordStabilityPass({ ...body, releaseSha });
        send(res, 201, { ok: true, stabilityPass });
      } catch (error) { send(res, 400, { error: error.message, code: error.code || "path2_stability_evidence_rejected" }); } return true;
    }
    if (url.pathname === "/api/nexus/runtime/path2/certification" && req.method === "GET") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try { const active = await runtime(); await active.ready; const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        const report = await active.path2Evidence.durableReport({ releaseSha, path1Baseline: url.searchParams.get("path1Baseline") });
        send(res, report.certified ? 200 : 503, report);
      } catch (error) { send(res, 400, { error: error.message, code: error.code || "path2_certification_unavailable" }); } return true;
    }
    const workspaceProofMatch=url.pathname.match(/^\/api\/nexus\/runtime\/production-acceptance\/workspaces\/([^/]+)$/);
    if (workspaceProofMatch && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try { const active=await runtime();await active.ready;const body=await readJson(req);const releaseSha=env.RENDER_GIT_COMMIT||env.GIT_SHA||"development";const workspaceId=decodeURIComponent(workspaceProofMatch[1]);
        if(body.releaseSha!==releaseSha){send(res,409,{error:"Workspace proof SHA does not match the active release.",code:"evidence_sha_mismatch"});return true;}
        if(!active.applications.get(workspaceId)){send(res,404,{error:"Unknown workspace.",code:"workspace_not_found"});return true;}
        const result=await active.workspaceMigrations.activate({workspaceId,proofs:body.proofs,releaseSha,rollbackRef:body.rollbackRef});send(res,201,{ok:true,migration:result});
      } catch(error){send(res,400,{error:error.message,code:error.code||"workspace_proof_rejected"});} return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/behavior-turn" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try {
        const active = await runtime(); await active.ready; const body = await readJson(req);
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        if (!active.behavior?.turn) { send(res, 503, { ok: false, releaseSha, code: "behavior_planner_unavailable", error: "The authoritative behavior planner is unavailable." }); return true; }
        const principal = await acceptancePrincipal(active); const marker = crypto.randomUUID();
        const correlationId = `acceptance-${marker}`;
        const acceptancePreCutover = body.phase === "pre-cutover";
        const result = await active.behavior.turn({ input: { text: String(body.text || ""), channel: body.channel === "voice" ? "voice" : "typed",
          locale: body.locale || "en", correlationId, conversationId: `cnv_acceptance_${marker.replace(/-/g, "").slice(0, 20)}` },
          context: acceptanceContext(principal, { actorId: principal.userId,
            requestId: correlationId, correlationId, roles: principal.roles || [principal.role].filter(Boolean),
            permissions: acceptanceExecutionPermissions(principal), acceptancePreCutover,
            acceptanceApplication: acceptancePreCutover ? body.application : null }) });
        const applicationMatched = !body.application || result.application === body.application;
        send(res, applicationMatched ? 200 : 422, { ok: applicationMatched, releaseSha, expectedApplication: body.application || null, result });
      } catch (error) { const failure = classifyRuntimeError(error); send(res, failure.status || 503,
        { ok: false, releaseSha: env.RENDER_GIT_COMMIT || env.GIT_SHA || "development", code: failure.code, category: failure.category,
          stage: String(error.stage || "behavior-execution").replace(/[^a-z0-9-]/gi, "-").slice(0, 64), error: String(error.message || failure.message).slice(0, 300) }); }
      return true;
    }
    // Removes the acceptance run's own leftovers (see nexus/acceptance/data-hygiene.js and docs/ACCEPTANCE_DATA_HYGIENE.md): the
    // acceptance principal's test lists, documents, reminders and health/operation records from earlier runs, so the per-account
    // limits that protect real users are never consumed by the test harness. Token-gated and release-bound like every probe; the
    // principal comes from acceptancePrincipal(), never from the request; the body can only choose a dry run and (bounded) retention.
    if (url.pathname === "/api/nexus/runtime/production-acceptance/cleanup" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
      try {
        const active = await runtime(); await active.ready; const body = await readJson(req);
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Cleanup SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const result = await createAcceptanceCleanup({ db: active.db, logger }).cleanup({ principal: await acceptancePrincipal(active),
          dryRun: body.dryRun === true, olderThanMinutes: body.olderThanMinutes, retainPerType: body.retainPerType });
        send(res, 200, { ...result, releaseSha });
      } catch (error) {
        const code = String(error.code || "acceptance_cleanup_failed").replace(/[^a-z0-9_]/gi, "").slice(0, 64) || "acceptance_cleanup_failed";
        logger.error?.("authoritative.acceptance.cleanup_failed", { code });
        // Never the raw database error text (it can name tables, columns or values): a stable code and a fixed sentence.
        send(res, error.status === 403 ? 403 : 503, { ok: false, releaseSha, code, error: code === "acceptance_cleanup_refused"
          ? "Cleanup is only available to the production acceptance principal." : "Acceptance data cleanup failed; no probe result was changed." });
      }
      return true;
    }
    const continuationName = url.pathname.startsWith("/api/nexus/runtime/production-acceptance/probes/")
      ? url.pathname.slice("/api/nexus/runtime/production-acceptance/probes/".length) : "";
    const consentedContinuation = Object.hasOwn(CONSENTED_CONTINUATIONS, continuationName) ? CONSENTED_CONTINUATIONS[continuationName] : null;
    if (consentedContinuation && req.method === "POST") {
      const { application, label, toolId, scope, codeKey, purpose, finished } = consentedContinuation;
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try {
        const active = await runtime(); await active.ready; const body = await readJson(req);
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        if (body.confirmed !== true || body.consented !== true) { send(res, 422, { error: "Explicit " + label + " confirmation and consent are required.", code: "acceptance_" + codeKey + "_authorization_required" }); return true; }
        const principal = await acceptancePrincipal(active);
        const task = await active.tasks.get({ tenantId: principal.tenantId, taskId: body.taskId, includeSteps: true });
        const step = (task?.steps || []).find(item => item.step_id === body.stepId);
        if (!task || task.ownerId !== principal.userId || task.application !== application ||
            task.commandId !== body.commandId || task.correlationId !== body.correlationId ||
            !step || step.tool_id !== toolId || step.confirmation_state !== "required") {
          send(res, 409, { error: label + " continuation does not match the pending acceptance transaction.", code: "acceptance_" + codeKey + "_transaction_mismatch" }); return true;
        }
        const tool = await active.tools.get(step.tool_id);
        if (!tool || tool.consent_scope !== scope || tool.confirmation_required !== true) {
          send(res, 409, { error: "The governed " + label + " tool contract does not match the continuation.", code: "acceptance_" + codeKey + "_contract_mismatch" }); return true;
        }
        const consent = await active.consents.grant({ tenantId: principal.tenantId, subjectId: principal.userId,
          taskId: task.taskId, scope: tool.consent_scope, purpose, policyVersion: "production-acceptance-v1",
          receipt: { source: "production-acceptance", releaseSha,
            taskId: task.taskId, stepId: step.step_id, commandId: task.commandId, correlationId: task.correlationId } });
        await active.engine.approve({ tenantId: principal.tenantId, taskId: task.taskId, stepId: step.step_id,
          actorId: principal.userId, approved: true });
        const context = acceptanceContext(principal, { actorId: principal.userId,
          requestId: "acceptance-" + codeKey + "-" + task.commandId, correlationId: task.correlationId,
          roles: principal.roles || [principal.role].filter(Boolean), permissions: acceptanceExecutionPermissions(principal) });
        const execution = await active.engine.executeTask({ context, taskId: task.taskId });
        const resumedTask = await active.tasks.get({ tenantId: principal.tenantId, taskId: task.taskId, includeSteps: true });
        if (execution.state !== "awaiting_render") {
          send(res, 503, { ok: false, releaseSha, code: "acceptance_" + codeKey + "_render_not_reached", error: label + " continuation did not reach renderer verification." }); return true;
        }
        const command = { commandId: task.commandId, correlationId: task.correlationId, conversationId: task.conversationId,
          text: task.goal, channel: body.channel === "voice" ? "voice" : "typed" };
        const plan = { application, steps: (resumedTask.steps || []).map(item => ({ input: item.input || {} })) };
        const render = createWorkspaceOutcome({ command, plan, task: resumedTask, state: "render_required",
          response: "Nexus completed the confirmed " + finished + " and is rendering the verified result.",
          outcome: { verified: true, reason: "renderer_acknowledgement_required" } });
        await active.workspaceStates.stage({ tenantId: principal.tenantId, ownerId: principal.userId,
          taskId: task.taskId, outcome: render });
        send(res, 200, { ok: true, releaseSha, consentId: consent.consent_id, result: { state: "render_required",
          completed: false, application, taskId: task.taskId, commandId: task.commandId,
          correlationId: task.correlationId, render, receipts: execution.receipts || [] } });
      } catch (error) { const failure = classifyRuntimeError(error); send(res, failure.status || 503,
        { ok: false, releaseSha: env.RENDER_GIT_COMMIT || env.GIT_SHA || "development", code: failure.code,
          category: failure.category, error: String(error.message || failure.message).slice(0, 300) }); }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/offline-queue-continuation" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try {
        const active = await runtime(); await active.ready; const body = await readJson(req);
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        if (body.confirmed !== true) { send(res, 422, { error: "Explicit Offline Queue confirmation is required.", code: "acceptance_offline_queue_confirmation_required" }); return true; }
        const principal = await acceptancePrincipalForTask(active, body.taskId);
        const task = await active.tasks.get({ tenantId: principal.tenantId, taskId: body.taskId, includeSteps: true });
        const step = (task?.steps || []).find(item => item.step_id === body.stepId);
        if (!task || task.ownerId !== principal.userId || task.application !== "offline-queue" ||
            task.commandId !== body.commandId || task.correlationId !== body.correlationId ||
            !step || step.tool_id !== "offline.sync" || step.confirmation_state !== "required") {
          send(res, 409, { error: "Offline Queue continuation does not match the pending acceptance transaction.", code: "acceptance_offline_queue_transaction_mismatch" }); return true;
        }
        const tool = await active.tools.get(step.tool_id);
        if (!tool || tool.tool_id !== "offline.sync" || tool.consent_scope || tool.confirmation_required !== true) {
          send(res, 409, { error: "The governed Offline Queue tool contract does not match the continuation.", code: "acceptance_offline_queue_contract_mismatch" }); return true;
        }
        await active.engine.approve({ tenantId: principal.tenantId, taskId: task.taskId, stepId: step.step_id,
          actorId: principal.userId, approved: true });
        const context = acceptanceContext(principal, { actorId: principal.userId,
          requestId: `acceptance-offline-queue-${task.commandId}`, correlationId: task.correlationId,
          roles: principal.roles || [principal.role].filter(Boolean), permissions: acceptanceExecutionPermissions(principal) });
        const execution = await active.engine.executeTask({ context, taskId: task.taskId });
        const resumedTask = await active.tasks.get({ tenantId: principal.tenantId, taskId: task.taskId, includeSteps: true });
        if (execution.state !== "awaiting_render") {
          send(res, 503, { ok: false, releaseSha, code: "acceptance_offline_queue_render_not_reached", error: "Offline Queue continuation did not reach renderer verification." }); return true;
        }
        const command = { commandId: task.commandId, correlationId: task.correlationId, conversationId: task.conversationId,
          text: task.goal, channel: body.channel === "voice" ? "voice" : "typed" };
        const plan = { application: "offline-queue", steps: (resumedTask.steps || []).map(item => ({ input: item.input || {} })) };
        const render = createWorkspaceOutcome({ command, plan, task: resumedTask, state: "render_required",
          response: "Nexus completed the confirmed Offline Queue transaction and is rendering the verified server acknowledgement.",
          outcome: { verified: true, reason: "renderer_acknowledgement_required" } });
        await active.workspaceStates.stage({ tenantId: principal.tenantId, ownerId: principal.userId,
          taskId: task.taskId, outcome: render });
        send(res, 200, { ok: true, releaseSha, result: { state: "render_required", completed: false,
          application: "offline-queue", taskId: task.taskId, commandId: task.commandId,
          correlationId: task.correlationId, render, receipts: execution.receipts || [] } });
      } catch (error) { const failure = classifyRuntimeError(error); send(res, failure.status || 503,
        { ok: false, releaseSha: env.RENDER_GIT_COMMIT || env.GIT_SHA || "development", code: failure.code,
          category: failure.category, error: String(error.message || failure.message).slice(0, 300) }); }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/browser-acknowledgement" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try {
        const active = await runtime(); await active.ready; const body = await readJson(req);
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const receipt = body.receipt || {};
        if (receipt.rendered !== true || (receipt.visible !== true && receipt.audible !== true)) {
          send(res, 422, { ok: false, releaseSha, code: "browser_outcome_unverified", error: "The browser did not verify a visible or audible outcome." }); return true;
        }
        const principal = await acceptancePrincipal(active);
        const result = await active.behavior.acknowledge({ input: { taskId: body.taskId, commandId: body.commandId,
          correlationId: body.correlationId, workspace: body.workspace, rendered: true, visible: receipt.visible === true,
          audible: receipt.audible === true, evidence: { ...receipt.evidence, releaseSha, browserObservedAt: receipt.observedAt } },
          context: acceptanceContext(principal, { actorId: principal.userId,
            requestId: `acceptance-browser-${body.commandId}`, correlationId: body.correlationId,
            roles: principal.roles || [principal.role].filter(Boolean), permissions: acceptanceExecutionPermissions(principal) }) });
        send(res, result.completed === true ? 200 : 503, { ok: result.completed === true, releaseSha, result });
      } catch (error) { const failure = classifyRuntimeError(error); send(res, failure.status || 503,
        { ok: false, releaseSha: env.RENDER_GIT_COMMIT || env.GIT_SHA || "development", code: failure.code, category: failure.category, error: failure.message }); }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/fault-isolation" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
      try {
        const active = await runtime(); await active.ready; const body = await readJson(req);
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const result = await executeProductionFaultIsolation({ active, principal: await acceptancePrincipal(active),
          releaseSha, acceptanceToken: env.NEXUS_ACCEPTANCE_TOKEN });
        send(res, result.ok ? 200 : 503, result);
      } catch (error) {
        const failure = classifyRuntimeError(error);
        logger.error?.("authoritative.acceptance.fault_isolation_probe_failed", { code: failure.code, category: failure.category });
        send(res, 503, { ok: false, releaseSha, code: failure.code, category: failure.category,
          error: failure.message });
      }
      return true;
    }
    const objectiveProbe = url.pathname.match(/^\/api\/nexus\/runtime\/production-acceptance\/probes\/(consolidated-brain|realtime-voice|documents-lifecycle|healthcare-controls|predictive-model)$/);
    if (objectiveProbe && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      let active; let body; const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
      try {
        active = await runtime(); await active.ready; body = await readJson(req);
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const result = await runObjectiveProbe(objectiveProbe[1], { active, env, releaseSha });
        send(res, result.ok ? 200 : 503, { releaseSha, ...result });
      } catch (error) {
        logger.error?.("authoritative.acceptance.objective_probe_failed", { probe: objectiveProbe[1], code: error.code || error.name });
        send(res, 503, { ok: false, releaseSha, probe: objectiveProbe[1], code: error.code || "objective_probe_failed",
          error: String(error.message || "The production objective probe failed.").slice(0, 300) });
      }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/task-engine" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      let probeStage = "runtime";
      try {
        const active = await runtime(); await active.ready;
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        const body = await readJson(req);
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        probeStage = "identity";
        const marker = crypto.randomUUID(); const principal = await acceptancePrincipal(active);
        const command = { commandId: `cmd_${marker}`, correlationId: `acceptance-${marker}`, conversationId: `cnv_${marker}`,
          tenantId: principal.tenantId, actorId: principal.userId, channel: "release", locale: "en", text: "Verify authoritative task persistence" };
        probeStage = "create";
        const created = await active.engine.create({ command, goal: `Exact-release task-engine probe ${releaseSha}`,
          application: "general", riskTier: "low", steps: [{ title: "Verify durable task lifecycle" }] });
        probeStage = "transition";
        const transitioned = await active.engine.transition({ tenantId: command.tenantId, taskId: created.taskId,
          actorId: command.actorId, nextState: "cancelled", reason: "Production acceptance probe completed" });
        probeStage = "readback";
        const persisted = await active.tasks.get({ tenantId: command.tenantId, taskId: created.taskId, includeSteps: true });
        const passed = transitioned.state === "cancelled" && persisted?.state === "cancelled" && Array.isArray(persisted.steps) && persisted.steps.length === 1;
        send(res, passed ? 200 : 503, { ok: passed, releaseSha, taskId: created.taskId, state: persisted?.state,
          durable: Boolean(persisted), steps: persisted?.steps?.length || 0 });
      } catch (error) {
        const code = error.code || error.name || "task_engine_probe_failed";
        logger.error?.("authoritative.acceptance.task_engine_probe_failed", { code, stage: probeStage });
        send(res, 503, { ok: false, releaseSha: env.RENDER_GIT_COMMIT || env.GIT_SHA || "development",
          code, stage: probeStage, error: String(error.message || "The authoritative task-engine probe failed.").slice(0, 300) });
      }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/semantic-memory" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try {
        const active = await runtime(); await active.ready;
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        const body = await readJson(req);
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const marker = crypto.randomUUID(); const embedding = new Array(1536).fill(0); embedding[0] = 1; const principal = await acceptancePrincipal(active);
        const scope = { tenantId: principal.tenantId, principalId: principal.userId, memoryClass: "semantic", purpose: `acceptance-${marker}` };
        const stored = await active.memory.remember({ ...scope, content: { marker }, searchableText: `acceptance ${marker}`,
          embedding, embeddingModel: "acceptance-deterministic-v1", provenance: { source: "production-acceptance", releaseSha },
          importance: 0, confidence: 1, verificationState: "source_verified", sensitivity: "internal" });
        const reconstructed = new MemoryRepository(active.db);
        const recalled = await reconstructed.recall({ ...scope, embedding, roles: [], limit: 5 });
        const persisted = recalled.some(item => item.memory_id === stored.memory_id && item.content?.marker === marker);
        const cleanedUp = await reconstructed.forget({ tenantId: scope.tenantId, principalId: scope.principalId, memoryId: stored.memory_id });
        const passed = persisted && cleanedUp;
        send(res, passed ? 200 : 503, { ok: passed, releaseSha, durable: persisted, repositoryReconstructed: true, cleanedUp });
      } catch (error) {
        logger.error?.("authoritative.acceptance.semantic_memory_probe_failed", { code: error.code || error.name });
        send(res, 503, { ok: false, code: error.code || "semantic_memory_probe_failed", error: "The authoritative semantic-memory probe failed." });
      }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/consent-audit" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try {
        const active = await runtime(); await active.ready;
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        const body = await readJson(req);
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const marker = crypto.randomUUID(); const principal = await acceptancePrincipal(active); const tenantId = principal.tenantId;
        const subjectId = principal.userId; const correlationId = `acceptance-consent-${marker}`;
        const receipt = { source: "production-acceptance", releaseSha, marker };
        const granted = await active.consents.grant({ tenantId, subjectId, scope: `acceptance:${marker}`,
          purpose: "Verify immutable consent and audit receipts", policyVersion: "acceptance-v1", receipt });
        await active.audit.record({ tenantId, actorId: principal.userId, correlationId,
          eventType: "consent.granted", outcome: "success", metadata: { consentId: granted.consent_id, releaseSha } });
        const revoked = await active.consents.revoke({ tenantId, subjectId, consentId: granted.consent_id });
        await active.audit.record({ tenantId, actorId: principal.userId, correlationId,
          eventType: "consent.revoked", outcome: "success", metadata: { consentId: granted.consent_id, releaseSha } });
        const consentResult = await active.db.query("select * from nexus_consents where tenant_id=$1 and subject_id=$2 and consent_id=$3", [tenantId, subjectId, granted.consent_id]);
        const auditResult = await active.db.query("select * from nexus_audit_events where tenant_id=$1 and correlation_id=$2 order by occurred_at,event_id", [tenantId, correlationId]);
        const persisted = (consentResult.rows || consentResult)[0]; const events = auditResult.rows || auditResult;
        const preservedReceipt = persisted?.receipt?.marker === marker && persisted?.receipt?.releaseSha === releaseSha;
        const immutableReceipts = persisted?.state === "revoked" && Boolean(persisted?.granted_at) && Boolean(persisted?.revoked_at) &&
          preservedReceipt && events.length === 2 && events[0]?.event_type === "consent.granted" && events[1]?.event_type === "consent.revoked" &&
          events.every(event => event.release_sha === releaseSha);
        send(res, immutableReceipts ? 200 : 503, { ok: immutableReceipts, releaseSha, immutableReceipts,
          consentState: persisted?.state, auditEventCount: events.length, receiptPreserved: preservedReceipt });
      } catch (error) {
        logger.error?.("authoritative.acceptance.consent_audit_probe_failed", { code: error.code || error.name });
        send(res, 503, { ok: false, code: error.code || "consent_audit_probe_failed", error: "The authoritative consent-audit probe failed." });
      }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/offline-sync" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      let active; let tenantId; let deviceId; let operationId;
      try {
        active = await runtime(); await active.ready;
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        const body = await readJson(req);
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const marker = crypto.randomUUID(); const principal = await acceptancePrincipal(active); tenantId = principal.tenantId;
        const userId = principal.userId; deviceId = `acceptance-${marker}`; operationId = `conflict-${marker}`;
        const conflict = await active.sync.apply({ tenantId, userId, deviceId, operationId,
          entityType: "record", entityId: `acceptance-${marker}`, baseVersion: 1,
          payload: { releaseSha, marker } }, async ({ phase }) => phase === "inspect" ? { version: 2, releaseSha } : null);
        const durableConflict = conflict?.state === "conflict" && conflict?.conflict?.serverVersion === 2;
        const resolved = await active.sync.resolve({ tenantId, userId, deviceId, syncId: conflict.sync_id,
          resolution: "accept-server", expectedServerVersion: 2 });
        const changes = await active.sync.changes({ tenantId, userId, deviceId, since: new Date(0), limit: 10 });
        const recovered = resolved?.state === "rejected" && resolved?.conflict?.resolution === "accept-server" &&
          changes.some(item => item.sync_id === conflict.sync_id && item.state === "rejected");
        await active.db.query("delete from nexus_sync_operations where tenant_id=$1 and device_id=$2 and operation_id=$3", [tenantId, deviceId, operationId]);
        const cleanup = await active.sync.changes({ tenantId, userId, deviceId, since: new Date(0), limit: 10 });
        const cleanedUp = !cleanup.some(item => item.sync_id === conflict.sync_id);
        const conflictRecovery = durableConflict && recovered && cleanedUp;
        send(res, conflictRecovery ? 200 : 503, { ok: conflictRecovery, releaseSha, conflictRecovery,
          durableConflict, resolution: resolved?.conflict?.resolution, cleanedUp });
      } catch (error) {
        if (active?.db && tenantId && deviceId && operationId) {
          try { await active.db.query("delete from nexus_sync_operations where tenant_id=$1 and device_id=$2 and operation_id=$3", [tenantId, deviceId, operationId]); } catch {}
        }
        logger.error?.("authoritative.acceptance.offline_sync_probe_failed", { code: error.code || error.name });
        send(res, 503, { ok: false, code: error.code || "offline_sync_probe_failed", error: "The authoritative offline-sync probe failed." });
      }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/identity" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try {
        const active = await runtime(); await active.ready;
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        const body = await readJson(req);
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const membership = await acceptancePrincipal(active);
        const permission = membership.role === "admin" || (membership.permissions || []).includes("*")
          ? "acceptance:identity" : (membership.permissions || [])[0];
        if (!permission) { send(res, 503, { ok: false, releaseSha, code: "identity_probe_permission_unavailable", error: "The active membership has no probeable permission." }); return true; }
        const sameTenant = await active.access.authorize({ tenantId: membership.tenantId, actorId: membership.userId,
          permission, purpose: `Exact-release identity isolation probe ${releaseSha}` });
        let crossTenantDenied = false;
        try {
          await active.access.authorize({ tenantId: crypto.randomUUID(), actorId: membership.userId,
            permission, purpose: `Exact-release cross-tenant denial probe ${releaseSha}` });
        } catch (error) { crossTenantDenied = error?.code === "tenant_membership_required"; }
        const tenantIsolation = sameTenant?.authorized === true && crossTenantDenied;
        send(res, tenantIsolation ? 200 : 503, { ok: tenantIsolation, releaseSha, tenantIsolation,
          sameTenantAuthorized: sameTenant?.authorized === true, crossTenantDenied });
      } catch (error) {
        logger.error?.("authoritative.acceptance.identity_probe_failed", { code: error.code || error.name });
        send(res, 503, { ok: false, code: error.code || "identity_probe_failed", error: "The authoritative identity isolation probe failed." });
      }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/observability" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try {
        const active = await runtime(); await active.ready;
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        const body = await readJson(req);
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        const membership = await acceptancePrincipal(active);
        const marker = crypto.randomUUID(); const traceId = `acceptance-observability-${marker}`;
        await active.observability.record({ tenantId: membership.tenantId, actorId: membership.userId, traceId,
          correlationId: traceId, component: "production-acceptance", eventType: "threshold-probe", outcome: "error",
          durationMs: 1250, provider: "authoritative-runtime", costMicros: 7, releaseSha, metadata: { releaseSha, marker } });
        const persistedResult = await active.db.query(`select trace_id,outcome,duration_ms,cost_micros,release_sha from nexus_observability_events
          where tenant_id=$1 and trace_id=$2 and release_sha=$3`, [membership.tenantId, traceId, releaseSha]);
        const events = persistedResult.rows || persistedResult; const alerts = evaluateObservabilityAlerts(events);
        const tracesReady = events.length === 1 && events[0].trace_id === traceId && events[0].release_sha === releaseSha;
        const costsReady = tracesReady && Number(events[0].cost_micros) === 7;
        const alertsReady = ["execution-failure", "latency-budget", "cost-threshold"].every(kind => alerts.some(alert => alert.kind === kind && alert.traceId === traceId));
        const passed = tracesReady && costsReady && alertsReady;
        send(res, passed ? 200 : 503, { ok: passed, releaseSha, tracesReady, costsReady, alertsReady, alertCount: alerts.length });
      } catch (error) {
        logger.error?.("authoritative.acceptance.observability_probe_failed", { code: error.code || error.name });
        send(res, 503, { ok: false, code: error.code || "observability_probe_failed", error: "The authoritative observability probe failed." });
      }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/production-acceptance/probes/object-storage" && req.method === "POST") {
      if (!acceptanceAuthorized(req, env.NEXUS_ACCEPTANCE_TOKEN)) { send(res, 401, { error: "A valid production acceptance token is required.", code: "acceptance_authentication_required" }); return true; }
      try {
        const active = await runtime(); await active.ready;
        const releaseSha = env.RENDER_GIT_COMMIT || env.GIT_SHA || "development";
        const body = await readJson(req);
        if (body.releaseSha !== releaseSha) { send(res, 409, { error: "Probe SHA does not match the active release.", code: "evidence_sha_mismatch" }); return true; }
        if (!active.objectStorage) { send(res, 503, { ok: false, releaseSha, code: "object_storage_unavailable", error: "Shared object storage is unavailable." }); return true; }
        const key = "nexus/production-acceptance/object-storage/redeploy-marker.json";
        let previous = null;
        try { const stored = await active.objectStorage.get(key); previous = JSON.parse(stored.body.toString("utf8")); }
        catch (error) { if (!["NoSuchKey", "NotFound", "NoSuchObject"].includes(error?.name) && !["NoSuchKey", "NotFound"].includes(error?.Code)) throw error; }
        const priorHistory = Array.isArray(previous?.releases)
          ? previous.releases.filter(item => item && /^[0-9a-f]{40}$/.test(item.releaseSha || ""))
          : /^[0-9a-f]{40}$/.test(previous?.releaseSha || "")
            ? [{ releaseSha: previous.releaseSha, writtenAt: previous.writtenAt || null }]
            : [];
        const priorRelease = priorHistory.find(item => item.releaseSha !== releaseSha) || null;
        const releases = priorHistory.some(item => item.releaseSha === releaseSha)
          ? priorHistory
          : [...priorHistory, { releaseSha, writtenAt: new Date().toISOString() }];
        const marker = Buffer.from(JSON.stringify({ schema: "nexus.object-storage-release-history.v1", releases }));
        const written = await active.objectStorage.put({ key, body: marker, contentType: "application/json",
          metadata: { purpose: "production-acceptance", release: releaseSha } });
        const reread = await active.objectStorage.get(key); const current = JSON.parse(reread.body.toString("utf8"));
        const currentWriteVerified = Array.isArray(current.releases) && current.releases.some(item => item.releaseSha === releaseSha) && written.sizeBytes === marker.length;
        const priorReleaseSha = priorRelease?.releaseSha || null;
        const redeployPersistent = Boolean(priorReleaseSha) && currentWriteVerified;
        send(res, redeployPersistent ? 200 : 202, { ok: true, releaseSha, currentWriteVerified, redeployPersistent,
          priorReleaseObserved: Boolean(priorReleaseSha), priorReleaseDifferent: Boolean(priorReleaseSha && priorReleaseSha !== releaseSha) });
      } catch (error) {
        logger.error?.("authoritative.acceptance.object_storage_probe_failed", { code: error.code || error.name });
        send(res, 503, { ok: false, code: error.code || "object_storage_probe_failed", error: "The authoritative object-storage probe failed." });
      }
      return true;
    }
    // Stripe's webhook for Koach Learn course purchases (a backup for a learner who closes the tab before coming back): signed with KOACHLEARN_STRIPE_WEBHOOK_SECRET,
    // checked in nexus/billing/course-checkout.js, and a paid checkout of the exact price is granted once to the person it was started for.
    if (url.pathname === "/api/nexus/runtime/koachlearn/webhooks/stripe" && req.method === "POST") {
      if (!env.KOACHLEARN_STRIPE_WEBHOOK_SECRET) { send(res, 503, { code: "course_webhook_unavailable", error: "The course payment webhook is not set up." }); return true; }
      try {
        const chunks = []; let length = 0;
        for await (const chunk of req) { const bytes = Buffer.from(chunk); length += bytes.length; if (length > 1024 * 1024) { send(res, 413, { code: "course_webhook_too_large", error: "Webhook body exceeds the limit." }); return true; } chunks.push(bytes); }
        const active = await runtime(); await active.ready;
        if (!active.courseBilling) { send(res, 503, { code: "course_billing_unavailable", error: "Course payments are unavailable." }); return true; }
        const purchase = active.courseBilling.stripeWebhook(Buffer.concat(chunks), req.headers["stripe-signature"]);
        const result = purchase ? await active.courseBilling.grantFromWebhook(purchase) : { granted: false };
        send(res, 200, { received: true, granted: result.granted === true });
      } catch (error) { send(res, error.status || 400, { code: error.code || "course_webhook_invalid", error: error.status ? error.message : "Invalid webhook." }); }
      return true;
    }
    // A Kyro certificate, checked by its number (public, no sign-in: public/certificate.html asks this). Only what the certificate itself says: the name on it, the course, the score and the date.
    const certificateAsk = /^\/api\/nexus\/runtime\/koachlearn\/certificate\/([A-Za-z0-9]{8})$/.exec(url.pathname);
    if (certificateAsk && req.method === "GET") {
      try {
        const active = await runtime(); await active.ready;
        const found = await require("../knowledge/koachlearn-certificate.js").findCertificate(active.records, {}, certificateAsk[1]);
        send(res, found ? 200 : 404, found ? { ok: true, certificate: found } : { ok: false, code: "certificate_not_found", error: "No certificate has that number." });
      } catch { send(res, 503, { ok: false, code: "certificate_unavailable", error: "Certificates cannot be checked right now." }); }
      return true;
    }
    if (url.pathname === "/api/nexus/runtime/business/webhooks/stripe" && req.method === "POST") {
      if (env.NEXUS_REAL_PROVIDER_EXECUTION_ENABLED !== "true" || env.NEXUS_BUSINESS_BILLING_ENABLED !== "true" || !env.STRIPE_WEBHOOK_SECRET) {
        send(res, 503, { code: "business_provider_unavailable", error: "Business billing webhooks are disabled or unconfigured." }); return true;
      }
      try { const active = await runtime(); await active.ready; const result = await createBusinessApi(active, { env, onSignupPaid: businessSignupPaid }).webhook(req); send(res, 200, result); }
      catch (error) { send(res, error.status || 503, { code: error.code || "business_webhook_unavailable", error: error.status ? error.message : "Business webhook processing is unavailable." }); }
      return true;
    }
    const user = await resolveUser(req);
    // Koach Learn's own screens (nexus/knowledge/koachlearn-site.js): prices and "am I signed in?" answer a visitor too.
    if (url.pathname.startsWith("/api/nexus/runtime/koachlearn/site/")) {
      try {
        const active = await runtime(); await active.ready;
        const context = user ? requestContext(req, user, isRestrictedFrom) : null;
        const answer = await require("../knowledge/koachlearn-site.js").handleSite({ method: req.method, pathname: url.pathname, query: Object.fromEntries(url.searchParams.entries()),
          body: req.method === "POST" ? await readJson(req) : {}, context, country: String(user?.country || url.searchParams.get("country") || ""), email: String(user?.email || ""),
          billing: active.courseBilling, records: active.records, courseName: async (lang, slug) => (await active.planner?.studyPacks?.load(lang, slug))?.name || "" });
        send(res, answer.status, answer.json, { "cache-control": "no-store" });
      } catch (error) {
        logger.error?.("authoritative.koachlearn_site.failed", { code: error.code || error.name });
        send(res, 503, { error: "Koach Learn accounts are unavailable right now. Try again." }, { "cache-control": "no-store" });
      }
      return true;
    }
    if (!user) { send(res, 401, { error: "Authentication is required for authoritative Nexus tasks." }); return true; }
    // Toni's lesson screen: one slide at a time, her voice for that slide, and the learner's questions about it (nexus/knowledge/toni-lesson.js).
    if (url.pathname.startsWith("/api/nexus/runtime/koachlearn/lesson/")) {
      try {
        const active = await runtime(); await active.ready;
        if (!active.planner || !lessonVoice) { send(res, 503, { error: "Lessons with Toni are unavailable right now." }, { "cache-control": "no-store" }); return true; }
        if (!lessonScreen) lessonScreen = require("../knowledge/toni-lesson.js").createToniLesson({ planner: active.planner, records: active.records, voice: lessonVoice, film: lessonVoice.film, insights: active.planner.koachLearnInsights });
        const answer = await lessonScreen.handle({ method: req.method, route: url.pathname.slice("/api/nexus/runtime/koachlearn/lesson/".length), query: Object.fromEntries(url.searchParams.entries()),
          body: req.method === "POST" ? await readJson(req) : {}, context: requestContext(req, user, isRestrictedFrom) });
        if (answer.audio) {
          res.writeHead(200, { "content-type": "audio/mpeg", "content-length": answer.audio.length, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" });
          res.end(answer.audio);
        } else if (answer.video) {
          res.writeHead(200, { "content-type": "video/mp4", "content-length": answer.video.length, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" });
          res.end(answer.video);
        } else send(res, answer.status, answer.json, { "cache-control": "no-store" });
      } catch (error) {
        logger.error?.("authoritative.toni_lesson.failed", { code: error.code || error.name });
        send(res, 503, { error: "Lessons with Toni are unavailable right now. Try again." }, { "cache-control": "no-store" });
      }
      return true;
    }
    try {
      const active = await runtime(); await active.ready; const api = createTaskApi(active.engine); const controls = createControlApi(active); const syncApi=createSyncApi(active); const context = requestContext(req, user, isRestrictedFrom);
      const body = ["POST", "PUT", "PATCH"].includes(req.method) ? await readJson(req) : {};
      const request = { context, body, channel: body.channel || "api", locale: body.locale || user.language || "en", params: {},
        query: Object.fromEntries(url.searchParams.entries()) };
      // The learning dashboard: a learner's own progress and study time, and learning groups for organizations (nexus/knowledge/koachlearn-dashboard.js).
      const learning = url.pathname.startsWith("/api/nexus/runtime/koachlearn/") ? await require("../knowledge/koachlearn-dashboard.js").handleDashboard({ records: active.records, method: req.method,
        pathname: url.pathname, query: request.query, body, context, name: String(user.name || user.displayName || "") }) : null;
      if (learning) {
        if (learning.csv) send(res, learning.status, learning.csv, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${learning.filename}"`, "cache-control": "no-store" });
        else send(res, learning.status, learning.json, { "cache-control": "no-store" });
        return true;
      }
      let result = null;
      if (url.pathname.startsWith("/api/nexus/runtime/business/")) {
        // Found live (business/marketplace audit): nexus/business's own authorize() only checks
        // org-membership permissions, which every non-guest signed-in role holds unconditionally --
        // there's no way for the business engine itself to distinguish an Investor/Provider Reviewer
        // account from a real Standard User. Checked here, at the one integration point that still has
        // the legacy user.role, so a restricted account can't create a real Stripe checkout session the
        // same way it's already blocked from every other real-money route in server.js.
        if (req.method === "POST" && /^\/api\/nexus\/runtime\/business\/clients\/[^/]+\/checkout$/.test(url.pathname) && isRestrictedFrom(user, "external-transaction")) {
          send(res, 403, { error: "This account type cannot start a real payment transaction.", code: "business_checkout_restricted" }); return true;
        }
        result = await createBusinessApi(active, { env }).handle({ method: req.method, pathname: url.pathname, context, body });
      } else if (url.pathname === "/api/nexus/runtime/koachlearn/checkout/confirm" && req.method === "POST") {
        // Back from the payment page: the provider is asked whether this checkout is paid, and a paid checkout of this person's becomes their purchase (nexus/billing/course-billing.js).
        if (!active.courseBilling) { send(res, 503, { error: "Course payments are unavailable.", code: "course_billing_unavailable" }); return true; }
        const provider = body.provider === "paystack" ? "paystack" : body.provider === "stripe" ? "stripe" : "";
        const reference = String(body.reference || "").slice(0, 120);
        if (!provider || !reference) { send(res, 400, { error: "A provider and a reference are needed.", code: "course_checkout_invalid" }); return true; }
        const confirmed = await active.courseBilling.confirm({ tenantId: context.tenantId, userId: context.userId }, { provider, reference }).catch(() => ({ paid: false, error: true }));
        const summary = await active.courseBilling.summary({ tenantId: context.tenantId, userId: context.userId }).catch(() => null);
        send(res, 200, { authoritative: true, paid: confirmed.paid === true, granted: confirmed.granted === true, plan: confirmed.purchase ? confirmed.purchase.plan : null, summary }, { "cache-control": "no-store" }); return true;
      } else if (url.pathname === "/api/nexus/runtime/behavior/turn" && req.method === "POST") {
        if (!active.behavior) { send(res, 503, { error: "The authoritative behavior spine is unavailable; no legacy fallback was used.", code: "behavior_spine_unavailable" }); return true; }
        // The device's own time zone, when the app sends one and it is a real IANA zone, so "7am" means 7am where the person is.
        const zonedContext = validIanaZone(body.timeZone) ? Object.freeze({ ...context, timeZone: body.timeZone }) : context;
        // Whether the app has a tutoring lesson on the screen (true or false when it says; nothing when it does not): the planner ends a lesson the app says is closed instead of treating what is said next as a lesson answer (nexus/brain/planner.js tutorTurn).
        const turnContext = typeof body.tutorLessonOpen === "boolean" ? Object.freeze({ ...zonedContext, tutorLessonOpen: body.tutorLessonOpen }) : zonedContext;
        // Whether the app's voice is on: a spoken course tutoring turn uses the learner's voice minutes (nexus/billing).
        const voicedContext = body.voiceOn === true ? Object.freeze({ ...turnContext, voiceOn: true }) : turnContext;
        // Inside a Koach Learn lesson the teacher on screen is Toni (public/kyro-classroom.js). The app only says yes or no; the name is set here.
        const classContext = body.lesson === true ? Object.freeze({ ...voicedContext, lessonTeacher: "Toni" }) : voicedContext;
        let result;
        try {
          result = await active.behavior.turn({ input: { correlationId: request.context.requestId,
            conversationId: body.conversationId, taskId: body.taskId, channel: request.channel,
            locale: request.locale, text: body.text }, context: classContext });
        } catch (error) {
          // Found by the phrase sweep: "I have chest pain" is answered by a tool provider; when that call fails the person got an HTTP 503 and no words at all. The urgent answers that need no provider (the same sentences the
          // older route gives) are said instead; anything that is not urgent keeps its error exactly as before.
          const providerDown = error?.code === "provider_request_failed" || Number(error?.status) === 503;
          const words = providerDown && typeof urgentFallback === "function" ? await Promise.resolve(urgentFallback(body.text, user)).catch(() => null) : null;
          if (!words) throw error;
          result = { schema: "nexus.behavior-turn.v1", authoritative: true, legacyFallbackUsed: false, correlationId: request.context.requestId, conversationId: body.conversationId || null, taskId: null, application: "conversation", state: "completed", completed: true,
            response: String(words), outcome: { verified: false, reason: "urgent_answer_without_provider", modelAnswered: false }, plan: { goal: String(body.text || ""), application: "conversation", riskTier: "critical", clarification: null, steps: [], response: String(words) }, receipts: [], render: null };
        }
        send(res, result.completed ? 200 : 202, result); return true;
      } else if (url.pathname === "/api/nexus/runtime/behavior/intake" && req.method === "POST") {
        // The completion step for a voice-driven guided intake (public/kyro-voice-intake.js +
        // public/kyro-intake-forms.js): the answers were already collected and validated client-side,
        // so this takes them directly rather than re-parsing a synthesized sentence through the AI
        // planner. Same envelope/auth/error handling as behavior/turn above -- a client that already
        // knows how to render a nexus.behavior-turn.v1 response needs no special-casing for this route.
        if (!active.behavior?.intakeTurn) { send(res, 503, { error: "The authoritative behavior spine is unavailable; no legacy write fallback was used.", code: "behavior_spine_unavailable" }); return true; }
        const intakeContext = validIanaZone(body.timeZone) ? Object.freeze({ ...context, timeZone: body.timeZone }) : context;
        const result = await recentIntakes.once({ tenantId: context.tenantId, userId: context.userId, intakeId: body.intakeId, values: body.values || {} },
          () => active.behavior.intakeTurn({ input: { correlationId: request.context.requestId,
            conversationId: body.conversationId, channel: request.channel, locale: request.locale,
            intakeId: body.intakeId, values: body.values || {} }, context: intakeContext }));
        send(res, result.completed ? 200 : 202, result); return true;
      } else if (url.pathname === "/api/nexus/runtime/behavior/confirm" && req.method === "POST") {
        if (!active.behavior?.confirm) { send(res, 503, { error: "The authoritative behavior spine is unavailable; no legacy fallback was used.", code: "behavior_spine_unavailable" }); return true; }
        // The device's own time zone, as for a turn, so what is said after the yes ("Cancelled your reminder ... due Wed 14 Oct, 9:00 am") is in the person's time and not in UTC.
        const confirmContext = validIanaZone(body.timeZone) ? Object.freeze({ ...context, timeZone: body.timeZone }) : context;
        const result = await active.behavior.confirm({ input: { correlationId: request.context.requestId,
          taskId: body.taskId, stepId: body.stepId, approved: body.approved === true,
          channel: request.channel, locale: request.locale, text: body.text }, context: confirmContext });
        send(res, result.completed ? 200 : 202, result); return true;
      } else if (url.pathname === "/api/nexus/runtime/behavior/conversation" && req.method === "GET") {
        const conversationId = String(request.query.conversationId || "").trim();
        if (!conversationId) { send(res, 400, { error: "Conversation ID is required.", code: "conversation_id_required" }); return true; }
        // A conversationId is only tenant-scoped in storage, not owner-scoped --
        // without this, any authenticated tenant member could read another
        // user's full message history by supplying a conversationId they saw
        // returned elsewhere (task creation, behavior-turn responses).
        const conversationOwnerId = await active.conversations.owner({ tenantId: context.tenantId, conversationId });
        if (conversationOwnerId && conversationOwnerId !== context.userId && !context.hasRole("admin")) {
          send(res, 403, { error: "Only the conversation owner may view its history.", code: "conversation_owner_required" }); return true;
        }
        const turns = await active.conversations.recent({ tenantId: context.tenantId, conversationId,
          limit: Math.min(Math.max(Number(request.query.limit) || 24, 1), 100) });
        send(res, 200, { schema: "nexus.behavior-conversation.v1", authoritative: true,
          conversationId, turns: turns.map(turn => ({ role: turn.role, content: turn.content,
            occurredAt: turn.created_at || turn.occurredAt, provenance: turn.provenance || {} })) }); return true;
      } else if (url.pathname === "/api/nexus/runtime/behavior/readiness" && req.method === "GET") {
        const database = active.db && typeof active.db.query === "function"
          ? await active.db.query("select 1 as authoritative_runtime_ready")
          : null;
        send(res, database ? 200 : 503, { schema: "nexus.behavior-readiness.v1", authoritative: true,
          releaseSha: env.RENDER_GIT_COMMIT || env.GIT_SHA || "development", databaseConnected: Boolean(database), behaviorSpineReady: Boolean(active.behavior),
          conversationRecoveryReady: Boolean(active.conversations?.recent) }); return true;
      } else if (url.pathname === "/api/nexus/runtime/behavior/acknowledgements" && req.method === "POST") {
        if (!active.behavior?.acknowledge) { send(res, 503, { error: "The authoritative renderer acknowledgement path is unavailable.", code: "behavior_acknowledgement_unavailable" }); return true; }
        const acknowledged = await active.behavior.acknowledge({ input: {
          taskId: body.taskId, commandId: body.commandId, correlationId: body.correlationId,
          workspace: body.workspace, rendered: body.rendered === true, visible: body.visible === true,
          audible: body.audible === true, evidence: body.evidence || {}
        }, context });
        send(res, acknowledged.completed ? 200 : 422, acknowledged); return true;
      } else if (url.pathname === "/api/nexus/runtime/commands" && req.method === "POST") {
        if (!active.agent) { send(res, 503, { error: "The authoritative planning provider is unavailable; no phrase-specific fallback was used.", code: "planning_provider_unavailable" }); return true; }
        const planned = await active.agent.command({ input: { correlationId: request.context.requestId,
          conversationId: body.conversationId, taskId: body.taskId, channel: request.channel, locale: request.locale, text: body.text }, context });
        send(res, planned.action === "clarify" ? 200 : 201, planned); return true;
      } else if (url.pathname === "/api/nexus/runtime/tasks" && req.method === "POST") { await active.cutover.requireAuthoritative(body.application); result = await api.create(request); }
      else if (url.pathname === "/api/nexus/runtime/tasks" && req.method === "GET") result = await api.list(request);
      else if (url.pathname === "/api/nexus/runtime/waiting-approvals" && req.method === "GET") result = await createWaitingApprovalsApi(active.engine).list(request);
      // The person's outside-tool automations (a name and a secret link each): list, connect, remove. The link is never sent back (see nexus/automations/api.js).
      else if (url.pathname === "/api/nexus/runtime/automations" && req.method === "GET") result = await createAutomationsApi({ records: active.records }).list(request);
      else if (url.pathname === "/api/nexus/runtime/automations" && req.method === "POST") result = await createAutomationsApi({ records: active.records }).create(request, body);
      else if (url.pathname === "/api/nexus/runtime/automations/remove" && req.method === "POST") result = await createAutomationsApi({ records: active.records }).remove(request, body);
      else if (url.pathname === "/api/nexus/runtime/observability/summary" && req.method === "GET") {
        if (!context.can("observability:read") && !context.hasRole("admin")) { send(res, 403, { error: "Observability permission is required.", code: "permission_denied" }); return true; }
        send(res, 200, await active.observability.summary({ tenantId: context.tenantId, windowMinutes: request.query.windowMinutes })); return true;
      } else if (url.pathname === "/api/nexus/runtime/operations" && req.method === "GET") {
        if (!context.can("observability:read") && !context.hasRole("admin")) { send(res, 403, { error: "Observability permission is required.", code: "permission_denied" }); return true; }
        send(res, 200, await active.observability.operationalView({ tenantId: context.tenantId, windowMinutes: request.query.windowMinutes })); return true;
      } else if (url.pathname === "/api/nexus/runtime/audit/events" && req.method === "GET") {
        // The review surface Phase 3 of the JARVIS-mode plan calls for: a
        // list of everything Kyro (or anyone else) did, tenant-wide -- not
        // just what one task's owner can see, so it's gated the same way
        // as the other tenant-wide operational views above.
        if (!context.can("observability:read") && !context.hasRole("admin")) { send(res, 403, { error: "Observability permission is required.", code: "permission_denied" }); return true; }
        const events = await active.audit.list({ tenantId: context.tenantId, actorId: request.query.actorId,
          taskId: request.query.taskId, eventType: request.query.eventType, limit: Number(request.query.limit) || 100 });
        send(res, 200, { authoritative: true, events }); return true;
      } else if (url.pathname === "/api/nexus/runtime/autonomy/pause" && req.method === "GET") {
        if (!context.can("observability:read") && !context.hasRole("admin")) { send(res, 403, { error: "Observability permission is required.", code: "permission_denied" }); return true; }
        send(res, 200, { authoritative: true, ...(await active.autonomyControl.status({ tenantId: context.tenantId })) }); return true;
      } else if (url.pathname === "/api/nexus/runtime/autonomy/pause" && req.method === "POST") {
        // Gated on the admin role alone, not a permission string -- this is a
        // tenant-wide kill switch for every future autonomous task, a step
        // above read-only operational visibility.
        if (!context.hasRole("admin")) { send(res, 403, { error: "The admin role is required to change autonomy pause state.", code: "permission_denied" }); return true; }
        const status = await active.autonomyControl.setPaused({ tenantId: context.tenantId, actorId: context.userId,
          paused: body.paused === true, reason: body.reason || "" });
        send(res, 200, { authoritative: true, ...status.data }); return true;
      } else if (url.pathname === "/api/nexus/runtime/artifacts" && req.method === "POST") {
        if (!active.objectStorage) { send(res, 503, {error:"Shared object storage is unavailable.",code:"object_storage_unavailable"}); return true; }
        // Storing a file is a write that costs real storage, so it is for a signed-in account that may keep things (a guest session, which anyone can start without signing up, may not), the file and its
        // labels have size limits, a task it is attached to must be the caller's own, and each person has a storage allowance.
        const checked = await checkArtifactUpload({ body, context, active, env });
        if (checked.error) { send(res, checked.status, { error: checked.error, code: checked.code }); return true; }
        const { bytes, fields } = checked;
        const artifactId=`artifact_${crypto.randomUUID()}`; const key=active.objectStorage.key({tenantId:context.tenantId,ownerId:context.userId,artifactId,filename:fields.filename||fields.title||"artifact"});
        const stored=await active.objectStorage.put({key,body:bytes,contentType:fields.contentType,metadata:{tenant:context.tenantId,owner:context.userId}});
        const artifact=await active.artifacts.create({artifactId,tenantId:context.tenantId,ownerId:context.userId,taskId:fields.taskId,kind:fields.kind||"document",title:fields.title||fields.filename||"Artifact",contentType:fields.contentType,objectKey:key,checksum:stored.checksum,sizeBytes:stored.sizeBytes,metadata:fields.metadata});
        send(res,201,{artifact,contentStored:true}); return true;
      } else if (/^\/api\/nexus\/runtime\/artifacts\/[^/]+$/.test(url.pathname) && req.method === "GET") {
        const artifactId=decodeURIComponent(url.pathname.split("/").pop()); const artifact=await active.artifacts.get({tenantId:context.tenantId,ownerId:context.userId,artifactId});
        if(!artifact){send(res,404,{error:"Artifact not found."});return true;} if(!active.objectStorage){send(res,503,{error:"Shared object storage is unavailable.",code:"object_storage_unavailable"});return true;}
        const object=await active.objectStorage.get(artifact.object_key); send(res,200,{artifact,contentBase64:object.body.toString("base64"),contentType:object.contentType}); return true;
      } else if (url.pathname === "/api/nexus/runtime/documents" && req.method === "GET") {
        const list = await active.documents.list({ tenantId: context.tenantId, ownerId: context.userId, limit: Number(request.query.limit) || 50 });
        send(res, 200, { authoritative: true, documents: list.map(row => formatDocumentSummary(row)) }); return true;
      } else if (/^\/api\/nexus\/runtime\/documents\/[^/]+\/pictures(?:\/\d+)?$/.test(url.pathname) && req.method === "GET") {
        // The pictures in a designed document (owner-scoped like the document itself): the list, or one picture's bytes for the card's preview. Never cached, never sniffed.
        const parts = url.pathname.split("/");
        const index = /^\d+$/.test(parts[parts.length - 1]) ? Number(parts.pop()) : -1;
        parts.pop();
        const documentId = decodeURIComponent(parts.pop());
        let stored = [];
        try { stored = typeof active.documents.getPictures === "function" ? await active.documents.getPictures({ tenantId: context.tenantId, ownerId: context.userId, documentId }) : []; } catch { stored = []; }
        const list = (Array.isArray(stored) ? stored : []).filter(item => item && typeof item.dataBase64 === "string");
        if (index < 0) { send(res, 200, { authoritative: true, pictures: list.map((item, n) => ({ n, role: item.role || "", source: item.source || "", title: item.title || "", credit: item.credit || "", caption: item.caption || "" })) }); return true; }
        const item = list[index];
        const mime = item && /^image\/(?:png|jpeg)$/.test(String(item.mime || "")) ? item.mime : "";
        if (!mime) { send(res, 404, { error: "Picture not found.", code: "picture_not_found" }); return true; }
        const bytes = Buffer.from(item.dataBase64, "base64");
        res.writeHead(200, { "content-type": mime, "content-length": bytes.length, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" });
        res.end(bytes);
        return true;
      } else if (/^\/api\/nexus\/runtime\/documents\/[^/]+$/.test(url.pathname) && req.method === "DELETE") {
        // Archive (hide) one of the caller's own documents; the file and its versions are kept. Owner scoping is in the query, so a
        // document that is not the caller's is reported exactly like one that does not exist.
        const documentId = decodeURIComponent(url.pathname.split("/").pop());
        const archived = await active.documents.archive({ tenantId: context.tenantId, ownerId: context.userId, documentId });
        if (!archived) { send(res, 404, { error: "Document not found.", code: "document_not_found" }); return true; }
        await active.audit.record({ tenantId: context.tenantId, actorId: context.userId, correlationId: context.correlationId || crypto.randomUUID(),
          eventType: "document.archived", outcome: "completed", metadata: { documentId: archived.document_id, title: archived.title } });
        send(res, 200, { authoritative: true, archived: true, document: { documentId: archived.document_id, title: archived.title } }); return true;
      } else if (/^\/api\/nexus\/runtime\/documents\/[^/]+$/.test(url.pathname) && req.method === "GET") {
        const documentId = decodeURIComponent(url.pathname.split("/").pop());
        const document = await active.documents.get({ tenantId: context.tenantId, ownerId: context.userId, documentId });
        if (!document) { send(res, 404, { error: "Document not found.", code: "document_not_found" }); return true; }
        // the words the document was made from, so a screen can edit them (owner-scoped like the lookup above; "" for an older document saved before the words were kept)
        let sourceText = "";
        try { sourceText = typeof active.documents.getSource === "function" ? String((await active.documents.getSource({ tenantId: context.tenantId, ownerId: context.userId, documentId }))?.sourceText || "") : ""; } catch { sourceText = ""; }
        // documents.create today writes real bytes to local disk (no S3
        // credentials configured) rather than the shared object store, so
        // object_key carries a "local:<filename>" reference instead of an S3
        // key -- this is the one place that distinction is resolved back
        // into real content, tenant/owner-scoped exactly like the artifacts
        // download route above.
        if (String(document.object_key || "").startsWith("local:")) {
          const filename = document.object_key.slice("local:".length);
          if (!/^[0-9a-f-]+\.(json|txt|md|pdf|docx|html|csv)$/i.test(filename)) { send(res, 404, { error: "Document not found.", code: "document_not_found" }); return true; }
          const exportRoot = path.resolve(String(env.NEXUS_EXPORT_DIR || "").trim() || path.join(process.cwd(), "output", "nexus-exports"));
          const filePath = path.join(exportRoot, filename);
          if (!filePath.startsWith(exportRoot)) { send(res, 403, { error: "Forbidden.", code: "path_traversal_rejected" }); return true; }
          try {
            const bytes = fs.readFileSync(filePath);
            send(res, 200, { authoritative: true, document: formatDocumentSummary(document), sourceText,
              contentBase64: bytes.toString("base64"), contentType: contentTypeForFormat(document.document_type) });
          } catch {
            // The file on disk is gone (the app was updated since). Use the copy kept in the database, owner-scoped like the lookup above.
            let kept = null;
            try { kept = active.documents.getFileContent ? await active.documents.getFileContent({ tenantId: context.tenantId, ownerId: context.userId, documentId }) : null; } catch { kept = null; }
            if (kept) send(res, 200, { authoritative: true, document: formatDocumentSummary(document), sourceText, contentBase64: kept, contentType: contentTypeForFormat(document.document_type) });
            else send(res, 404, { error: "The document record exists but its file is unavailable.", code: "document_file_missing" });
          }
          return true;
        }
        if (!active.objectStorage) { send(res, 503, { error: "Shared object storage is unavailable.", code: "object_storage_unavailable" }); return true; }
        const object = await active.objectStorage.get(document.object_key);
        send(res, 200, { authoritative: true, document: formatDocumentSummary(document), sourceText, contentBase64: object.body.toString("base64"), contentType: object.contentType });
        return true;
      } else if (url.pathname === "/api/nexus/runtime/workspaces" && req.method === "GET") {
        const statuses = await Promise.all(active.applications.list().map(async application => ({ ...application,
          migration: await active.workspaceMigrations.status(application.applicationId) })));
        send(res, 200, { authoritative: true, workspaces: statuses }); return true;
      }
      else if (url.pathname === "/api/nexus/runtime/devices" && req.method === "GET") result = await controls.listDevices(request);
      else if (/^\/api\/nexus\/runtime\/devices\/[^/]+\/(lifecycle|push)$/.test(url.pathname) && req.method === "POST") {
        request.params.deviceId = decodeURIComponent(url.pathname.split("/").at(-2));
        result = url.pathname.endsWith("/lifecycle") ? await controls.deviceLifecycle(request) : await controls.registerPush(request);
      }
      else if (url.pathname === "/api/nexus/runtime/observability" && req.method === "GET") {
        if (!context.can("observability:read") && !context.hasRole("admin")) { send(res, 403, { error: "Observability permission is required.", code: "permission_denied" }); return true; }
        result = { status: 200, body: { authoritative: true, ...(await active.observability.snapshot({ tenantId: context.tenantId })) } };
      }
      else if (/^\/api\/nexus\/runtime\/tasks\/[^/]+\/progress$/.test(url.pathname) && req.method === "GET") {
        const taskId = decodeURIComponent(url.pathname.split("/").at(-2));
        const task = await active.tasks.get({ tenantId: context.tenantId, taskId, includeSteps: false });
        if (!task) { send(res, 404, { error: "Task not found.", code: "task_not_found" }); return true; }
        if (task.ownerId !== context.userId && !context.hasRole("admin")) { send(res, 403, { error: "Task owner is required.", code: "permission_denied" }); return true; }
        // Ordinary owners receive only task progress, never tenant-wide alerts or costs.
        const snapshot = await active.observability.snapshot({ tenantId: context.tenantId, taskId });
        result = { status: 200, body: { authoritative: true, progress: snapshot.progress } };
      }
      else if (url.pathname === "/api/nexus/runtime/navigation" && req.method === "POST") result = await navigation.handle(request);
      else if (url.pathname === "/api/nexus/runtime/companion/emergency-location" && req.method === "POST") {
        // The phone's position after an emergency alert the person triggered. Goes only to members they chose (see companion/emergency-location.js); never stored or logged.
        if (!active.companion?.shareEmergencyLocation) { send(res, 503, { error: "Emergency location is unavailable.", code: "emergency_location_unavailable" }); return true; }
        try { result = await active.companion.shareEmergencyLocation({ tenantId: context.tenantId, userId: context.userId, alertId: body.alertId, position: body.position }); }
        catch (error) { if (!error.status) throw error; result = { status: error.status, body: { error: error.message, code: error.code, ...(error.ended ? { ended: true } : {}) } }; }
      }
      else if (url.pathname === "/api/nexus/runtime/devices" && req.method === "POST") result = await controls.registerDevice(request);
      else if (/^\/api\/nexus\/runtime\/devices\/[^/]+$/.test(url.pathname) && req.method === "DELETE") { request.params.deviceId=decodeURIComponent(url.pathname.split("/").pop()); result=await controls.revokeDevice(request); }
      else if (url.pathname === "/api/nexus/runtime/schedules" && req.method === "POST") result = await controls.createSchedule(request);
      else if (url.pathname === "/api/nexus/runtime/notifications" && req.method === "POST") result = await controls.createNotification(request);
      else if (url.pathname === "/api/nexus/runtime/privacy/deletions" && req.method === "POST") result = await controls.requestDeletion(request);
      else if (url.pathname === "/api/nexus/runtime/sync/push" && req.method === "POST") result=await syncApi.push(request);
      else if (url.pathname === "/api/nexus/runtime/sync/pull" && req.method === "GET") result=await syncApi.pull(request);
      else if (/^\/api\/nexus\/runtime\/sync\/conflicts\/[^/]+$/.test(url.pathname) && req.method === "POST") { request.params.syncId=decodeURIComponent(url.pathname.split("/").pop()); result=await syncApi.resolve(request); }
      else {
        const match = url.pathname.match(/^\/api\/nexus\/runtime\/tasks\/([^/]+)(?:\/(execute|transition|steps\/([^/]+)\/(approve|execute)))?$/);
        if (!match) { send(res, 404, { error: "Authoritative runtime route not found." }); return true; }
        request.params.taskId = decodeURIComponent(match[1]);
        if (!match[2] && req.method === "GET") result = await api.get(request);
        else if (match[2] === "execute" && req.method === "POST") result = await api.executeTask(request);
        else if (match[2] === "transition" && req.method === "POST") result = await api.transition(request);
        else if (match[3] && match[4] === "approve" && req.method === "POST") { request.params.stepId = decodeURIComponent(match[3]); result = await api.approve(request); }
        else if (match[3] && match[4] === "execute" && req.method === "POST") { request.params.stepId = decodeURIComponent(match[3]); result = await api.execute(request); }
        else { send(res, 405, { error: "Method not allowed." }); return true; }
      }
      send(res, result.status, result.body);
    } catch (error) {
      if (process.env.NODE_ENV !== "production") console.error("[debug] authoritative runtime error:", url.pathname, error.message, error.stack);
      logger.error?.("authoritative.runtime.request_failed", {
          code: error.code || error.name,
          requestId: req.headers["x-request-id"] || "",
          schema: safeDatabaseIdentifier(error.schema),
          table: safeDatabaseIdentifier(error.table),
          column: safeDatabaseIdentifier(error.column),
          constraint: safeDatabaseIdentifier(error.constraint),
          routine: safeDatabaseIdentifier(error.routine)
        });
      if (error instanceof NexusRuntimeError || error.status) send(res, error.status, { error: error.message, code: error.code, details: error.details });
      else send(res, 503, { error: "The authoritative Nexus runtime is unavailable; no legacy write fallback was used.", code: error.code || "authoritative_runtime_unavailable" });
    }
      return true;
    }
  async function businessRequest({ method, pathname, body = {}, user }) {
    // Same restriction check as the main HTTP dispatcher above -- this is a second, separate entry point
    // into the business engine (used by the voice/conversational dispatcher) that would otherwise bypass
    // it entirely. No current voice-dispatch action reaches .../checkout, but closing it here too avoids
    // silently reopening the gap the moment one does.
    if (method === "POST" && /^\/api\/nexus\/runtime\/business\/clients\/[^/]+\/checkout$/.test(pathname) && isRestrictedFrom(user, "external-transaction")) {
      throw new NexusRuntimeError("business_checkout_restricted", "This account type cannot start a real payment transaction.", 403);
    }
    const active = await runtime(); await active.ready;
    const context = requestContext({ headers: {} }, user, isRestrictedFrom);
    return createBusinessApi(active, { env }).handle({ method, pathname, context, body });
  }
  // Mirrors the /api/nexus/runtime/behavior/turn and .../acknowledgements
  // HTTP handling above, but callable in-process with a plain user object
  // instead of raw req/res -- the same pattern businessRequest already uses.
  // This is what lets a non-HTTP caller (the legacy server.js voice/native
  // tool dispatcher) reach the real, authoritative task engine for a
  // capability (e.g. lists) that only exists in this runtime, instead of
  // duplicating its logic.
  async function behaviorTurnRequest({ text, channel = "api", locale = "en", user, conversationId, taskId, deterministicOnly = false, timeZone }) {
    const active = await runtime(); await active.ready;
    if (!active.behavior) throw Object.assign(new Error("The authoritative behavior spine is unavailable; no legacy write fallback was used."), { code: "behavior_spine_unavailable", status: 503 });
    const requestBase = requestContext({ headers: {} }, user, isRestrictedFrom);
    // the zone the device sends wins over the one saved on the profile, as on the typed route (POST .../behavior/turn)
    const baseContext = validIanaZone(timeZone) ? Object.freeze({ ...requestBase, timeZone }) : requestBase;
    // The planner reads this to stop before the AI model / tool steps; see nexus/compat/voice-planner-bridge.js.
    const context = deterministicOnly === true ? Object.freeze({ ...baseContext, deterministicOnly: true }) : baseContext;
    return active.behavior.turn({ input: { correlationId: context.requestId, conversationId, taskId, channel, locale, text }, context });
  }
  async function behaviorAcknowledgeRequest({ taskId, commandId, correlationId, workspace, rendered, visible, audible, evidence = {}, user }) {
    const active = await runtime(); await active.ready;
    if (!active.behavior?.acknowledge) throw Object.assign(new Error("The authoritative renderer acknowledgement path is unavailable."), { code: "behavior_acknowledgement_unavailable", status: 503 });
    const context = requestContext({ headers: {} }, user, isRestrictedFrom);
    return active.behavior.acknowledge({ input: { taskId, commandId, correlationId, workspace, rendered, visible, audible, evidence }, context });
  }
  // Mirrors POST /api/nexus/runtime/behavior/confirm in-process: resumes a task a behavior turn left in
  // confirmation_required (for example cancelling a reminder), for the same non-HTTP caller.
  async function behaviorConfirmRequest({ taskId, stepId, approved = true, text, channel = "api", user }) {
    const active = await runtime(); await active.ready;
    if (!active.behavior?.confirm) throw Object.assign(new Error("The authoritative behavior spine is unavailable; no legacy write fallback was used."), { code: "behavior_spine_unavailable", status: 503 });
    const context = requestContext({ headers: {} }, user, isRestrictedFrom);
    return active.behavior.confirm({ input: { correlationId: context.requestId, taskId, stepId, approved: approved === true, channel, text }, context });
  }
  // Mirrors POST /api/nexus/runtime/privacy/deletions in-process: lets the
  // legacy /api/account/erase flow (server.js) request real erasure of this
  // user's authoritative Postgres/nexus data (memory, tasks, records,
  // schedules, devices, etc. -- see data-lifecycle-repository.js's
  // executeDeletion) as part of the same "Delete my account" action, instead
  // of leaving it reachable only via a separate API the real client never
  // calls. Reuses createControlApi's requestDeletion so the permission check
  // and deletion.execute job enqueue stay identical to the HTTP path.
  async function requestDeletionRequest({ user }) {
    const active = await runtime(); await active.ready;
    const context = requestContext({ headers: {} }, user, isRestrictedFrom);
    const result = await createControlApi(active).requestDeletion({ context, body: {} });
    return result.body;
  }
  // The older command route and the phone line set, list and stop repeating reminders in the SAME store the planner uses (nexus_schedules, sent by the worker's own sweep), so a
  // reminder that repeats there is one that is really delivered. Returns the words to answer with, or null when this is not about repeating reminders; throws when the store cannot
  // be reached (the caller then says so plainly instead of claiming it was set). No AI model is needed.
  // The two reminder stores the older route writes to. A test or local development server may opt in to in-memory stand-ins (NEXUS_TEST_REMINDER_STORE=memory, never in production);
  // otherwise it is the real database, and when that cannot be reached this throws.
  const memoryStores = env.NEXUS_TEST_REMINDER_STORE === "memory" && env.NODE_ENV !== "production" ? { notifications: createMemoryNotifications(), repeatReminderRecords: createMemoryRepeatStore(), contacts: memoryContactStore || createMemoryContactStore() } : null;
  async function reminderStores(need) {
    if (memoryStores) return memoryStores;
    const active = await runtime(); await active.ready;
    if (!active[need]) throw Object.assign(new Error("The reminder store is unavailable."), { code: "reminder_store_unavailable", status: 503 });
    return active;
  }
  async function repeatReminderTurnRequest({ text, user, timeZone }) {
    const stores = await reminderStores("repeatReminderRecords");
    const context = requestContext({ headers: {} }, user, isRestrictedFrom);
    return repeatTurnAnyLanguage({ text, store: stores.repeatReminderRecords, tenantId: context.tenantId, userId: context.userId, timeZone: validIanaZone(timeZone) ? timeZone : context.timeZone });
  }
  // One person's one-time reminders in the delivery store (see nexus/reminders/delivery-store.js): list, schedule (de-duplicated), change, cancel. Throws when the store cannot be reached.
  async function deliveryRemindersFor({ user }) {
    const stores = await reminderStores("notifications");
    const context = requestContext({ headers: {} }, user, isRestrictedFrom);
    return createDeliveryReminders({ notifications: stores.notifications, tenantId: context.tenantId, userId: context.userId });
  }
  // The person's own saved contacts (the planner's store: "Save John's number as +254..."), for the older command route and the phone line, so a name saved on either path is found on both.
  // Only ever this person's own rows (tenant and user come from the signed-in account). list() is newest first; save() puts the number where the planner reads it. Throws when the store cannot be reached.
  const seededPlannerContacts = new Set();
  async function contactBookFor({ user }) {
    let memory = memoryStores ? memoryStores.contacts : null;
    if (!memory) { const active = await runtime(); await active.ready; memory = active.memory; }
    const context = requestContext({ headers: {} }, user, isRestrictedFrom);
    const scope = { tenantId: context.tenantId, userId: context.userId };
    // Test servers only (the in-memory stand-in is on): NEXUS_TEST_PLANNER_CONTACTS='{"person@example.com":[{"name":"Grace","phone":"+254712345678"}]}' puts those contacts in that
    // person's planner store the first time it is read, as if they had said "save Grace's number" to the planner. Never read when a real database is used.
    const email = String(user?.email || "").trim().toLowerCase();
    if (memoryStores && email && env.NEXUS_TEST_PLANNER_CONTACTS && !seededPlannerContacts.has(email)) {
      seededPlannerContacts.add(email);
      let seed = {}; try { seed = JSON.parse(env.NEXUS_TEST_PLANNER_CONTACTS) || {}; } catch { /* not seeded */ }
      for (const item of Array.isArray(seed[email]) ? seed[email] : []) await memory.saveContact({ ...scope, name: String(item.name), phone: String(item.phone || "") });
    }
    return Object.freeze({
      async list() {
        return (await memory.listContacts(scope)).map(row => ({ id: row.memory_id || "", name: row.content.name, phone: row.content.phone || "", email: row.content.email || "", savedAt: row.created_at ? new Date(row.created_at).toISOString() : "" }));
      },
      async save({ name, phone }) { return memory.saveContact({ ...scope, name, phone }); }
    });
  }
  // The record store the planner saves health readings to (health.record, health.chronic-reading), for the older routes that show, delete and correct a person's readings: they look at it as
  // well as at db.profile (see health/store-readings.js). Resolves { records, tenantId, userId, timeZone } for this person only; throws when the store cannot be reached. A test or local
  // development server may opt in to an in-memory stand-in (NEXUS_TEST_READINGS_STORE=memory, never in production).
  const memoryReadings = env.NEXUS_TEST_READINGS_STORE === "memory" && env.NODE_ENV !== "production" ? createMemoryRecords() : null;
  async function healthReadingsStoreFor({ user }) {
    const context = requestContext({ headers: {} }, user, isRestrictedFrom);
    if (memoryReadings) return { records: memoryReadings, tenantId: context.tenantId, userId: context.userId, timeZone: context.timeZone };
    const active = await runtime(); await active.ready;
    if (!active.records) throw Object.assign(new Error("The health record store is unavailable."), { code: "health_record_store_unavailable", status: 503 });
    return { records: active.records, tenantId: context.tenantId, userId: context.userId, timeZone: context.timeZone };
  }
  // The town the person once told Kyro ("I live in Kisumu"), for the older routes' "find a pharmacy near me": "" when none is saved or the store cannot be reached. Only this person's own facts.
  async function savedTownFor({ user }) {
    try {
      const context = requestContext({ headers: {} }, user, isRestrictedFrom);
      const active = await runtime(); await active.ready;
      const rows = active.memory?.profile ? await active.memory.profile({ tenantId: context.tenantId, userId: context.userId }) : [];
      return String(rows.map(row => row.content).find(fact => fact && fact.kind === "location" && typeof fact.value === "string" && fact.value)?.value || "");
    } catch { return ""; }
  }
  return Object.freeze({ setUpDemoBusiness, handle, status, businessRequest, healthReadingsStoreFor, savedTownFor, behaviorTurnRequest, behaviorAcknowledgeRequest, behaviorConfirmRequest, requestDeletionRequest, repeatReminderTurnRequest, deliveryRemindersFor, contactBookFor, phoneFrontDeskTurn, setUpSignedBusiness, updateSignedAnswers, sendMorningEmails, memoryHealthReadingRecords: memoryReadings });
}

async function runObjectiveProbe(probe, { active, env, releaseSha }) {
  const principal = await acceptancePrincipal(active);
  if (probe === "consolidated-brain") {
    const singleRuntime = active.behavior?.agent === active.agent && active.agent?.planner === active.planner &&
      active.agent?.engine === active.engine && active.behavior?.engine === active.engine && active.behavior?.tasks === active.tasks;
    const authoritativeRegistries = Boolean(active.tools?.list && active.applications?.list && active.engine?.executeTask && active.behavior?.turn);
    return { ok: singleRuntime && authoritativeRegistries, singleRuntime, authoritativeRegistries,
      legacyFallbackUsed: false, runtimeIdentity: "authoritative-behavior-spine" };
  }
  if (probe === "realtime-voice") {
    const configured = Boolean(env.OPENAI_API_KEY) && /^gpt-realtime/i.test(String(env.OPENAI_REALTIME_MODEL || "gpt-realtime-2"));
    const base = { tenantId: principal.tenantId, actorId: principal.userId, locale: "en",
      correlationId: `acceptance-voice-${crypto.randomUUID()}`, conversationId: `cnv_acceptance_voice_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
      text: "Create a document farming plan, save it, and reopen it" };
    const context = acceptanceContext(principal, { actorId: principal.userId, roles: principal.roles || [principal.role].filter(Boolean),
      permissions: acceptanceExecutionPermissions(principal) });
    const typed = await active.planner.plan({ command: { ...base, commandId: `cmd_${crypto.randomUUID()}`, channel: "typed" }, context });
    const voice = await active.planner.plan({ command: { ...base, commandId: `cmd_${crypto.randomUUID()}`, channel: "voice" }, context });
    const typedContract = planContract(typed); const voiceContract = planContract(voice);
    const equivalent = JSON.stringify(typedContract) === JSON.stringify(voiceContract);
    return { ok: configured && equivalent, configured, equivalent, typedContract, voiceContract,
      realtimeModel: env.OPENAI_REALTIME_MODEL || "gpt-realtime-2" };
  }
  if (probe === "documents-lifecycle") {
    const marker = crypto.randomUUID(); const correlationId = `acceptance-documents-${marker}`;
    const result = await active.behavior.turn({ input: { text: `Create a document farming plan ${marker}, save it, and reopen it`, channel: "typed",
      locale: "en", correlationId, conversationId: `cnv_acceptance_documents_${marker.replace(/-/g, "").slice(0, 12)}` },
      context: acceptanceContext(principal, { actorId: principal.userId, requestId: correlationId, correlationId,
        roles: principal.roles || [principal.role].filter(Boolean), permissions: acceptanceExecutionPermissions(principal) }) });
    const evidence = (result.receipts || []).flatMap(item => item.verification?.evidence || item.evidence || []);
    const renderData = result.render?.data || {};
    const documentId = evidence.find(item => item?.documentId)?.documentId || renderData.documentId || null;
    // Confirmed: the JSON.stringify(result).includes(...) fallbacks checked
    // for the FIELD NAME appearing anywhere in the serialized result, not
    // its value -- JSON.stringify({reopenVerified:false}).includes(
    // "reopenVerified") is also true, so this acceptance gate could never
    // actually fail on a dishonest or missing verification, only on the key
    // being entirely absent. Rely only on the typed evidence check.
    //
    // renderData is the same typed fallback documentId already used above,
    // not a repeat of that bug: nexus.workspace-outcome.v2's data field
    // merges each completed step's real raw output
    // (nexus/contracts/workspace-outcome.js's mergeStepObjects), so
    // documents.create's real executor (nexus/documents/executor.js)
    // landing savedVersion/reopenVerified there is genuine typed evidence,
    // checked by exact value (=== true / a real version number), never by
    // key presence.
    const saved = evidence.some(item => item?.savedVersion || item?.persisted === true)
      || Boolean(renderData.savedVersion) || renderData.persisted === true;
    const reopened = evidence.some(item => item?.reopenVerified === true) || renderData.reopenVerified === true;
    const fullLifecycle = result.application === "documents" && result.state === "render_required" && Boolean(documentId) && saved && reopened;
    return { ok: fullLifecycle, fullLifecycle, documentId, saved, reopened, signedReceiptCount: (result.receipts || []).length };
  }
  if (probe === "healthcare-controls") return governedModelProbe(active, principal, releaseSha, { domain: "health", confidence: 0.98, healthcare: true });
  if (probe === "predictive-model") return governedModelProbe(active, principal, releaseSha, { domain: "agriculture", confidence: 0.92, healthcare: false });
  throw Object.assign(new Error("Unknown production objective probe."), { code: "objective_probe_unknown" });
}

function planContract(plan) {
  return { application: plan?.application, riskTier: plan?.riskTier,
    steps: (plan?.steps || []).map(step => ({ toolId: step.toolId, input: step.input, dependsOn: step.dependsOn || [] })) };
}

async function governedModelProbe(active, principal, releaseSha, { domain, confidence, healthcare }) {
  const marker = crypto.randomUUID(); const modelVersionId = `modelVersion_${marker.replace(/-/g, "")}`;
  try {
    const registered = await active.models.register({ tenantId: principal.tenantId, modelVersionId,
      modelKey: `acceptance-${domain}-${marker}`, version: releaseSha.slice(0, 12), domain,
      artifactChecksum: crypto.createHash("sha256").update(`${releaseSha}:${marker}`).digest("hex"),
      trainingProvenance: { source: "exact-release-production-acceptance", releaseSha },
      confidencePolicy: { expertReviewBelow: healthcare ? 1 : 0.5 }, intendedUse: `Governed ${domain} acceptance validation`,
      limitations: ["acceptance-only synthetic record"], createdBy: principal.userId });
    const approved = await active.models.approve({ tenantId: principal.tenantId, modelVersionId,
      reviewerId: principal.userId, validationSummary: { releaseSha, checks: ["provenance", "confidence", "expert-review"] } });
    const activated = await active.models.activate({ tenantId: principal.tenantId, modelVersionId });
    const prediction = await active.models.recordPrediction({ tenantId: principal.tenantId, subjectId: principal.userId,
      modelVersionId, inputProvenance: { source: "production-acceptance", releaseSha, marker },
      output: { classification: "acceptance-validation", releaseSha }, confidence });
    const lifecycleValid = registered?.model_version_id === modelVersionId && approved?.state === "approved" && activated?.state === "active";
    const provenanceValid = prediction?.input_provenance?.releaseSha === releaseSha || prediction?.inputProvenance?.releaseSha === releaseSha;
    const expertReviewRequired = prediction?.disposition === "expert_review" && prediction?.review_state === "pending";
    const validatedModels = lifecycleValid && provenanceValid && (healthcare ? expertReviewRequired : prediction?.disposition === "informational");
    return healthcare ? { ok: validatedModels, expertValidation: validatedModels, expertReviewRequired, lifecycleValid, provenanceValid }
      : { ok: validatedModels, validatedModels, lifecycleValid, provenanceValid, disposition: prediction?.disposition };
  } finally {
    await active.db.query("delete from nexus_predictions where tenant_id=$1 and model_version_id=$2", [principal.tenantId, modelVersionId]);
    await active.db.query("delete from nexus_model_versions where tenant_id is not distinct from $1 and model_version_id=$2", [principal.tenantId, modelVersionId]);
  }
}

async function executeProductionFaultIsolation({ active, principal, releaseSha, acceptanceToken }) {
  if (!active?.tasks?.save || !active?.engine?.create || !active?.engine?.transition || !active?.db?.query ||
      !active?.providers?.executors?.["maps.view"] || !active?.providers?.verify || !active?.tools?.get) {
    const error = new Error("The authoritative fault-isolation dependencies are unavailable.");
    error.code = "fault_isolation_dependencies_unavailable";
    throw error;
  }
  const marker = crypto.randomUUID(); const taskIdMarker = marker.replace(/-/g, "");
  const command = { commandId: `cmd_${marker}`, correlationId: `acceptance-fault-${marker}`,
    conversationId: `cnv_${taskIdMarker.slice(0, 20)}`, tenantId: principal.tenantId,
    actorId: principal.userId, channel: "release", locale: "en",
    text: "Verify exact-release production fault isolation" };
  let created; let staleTransitionRejected = false; let staleTaskUnchanged = false;
  let providerFailureObserved = false; let providerFailureCode = null; let providerFailureStage = null;
  let databaseFailureDiagnosed = false; let databaseFailureSafe = false; let databaseRecovered = false;
  let unrelatedCapabilitySurvived = false; let recoveryReceiptVerified = false;
  try {
    created = await active.engine.create({ command, goal: `Fault-isolation probe ${releaseSha}`,
      application: "general", riskTier: "low", steps: [{ title: "Reject a stale authoritative transition" }] });
    const transitioned = await active.engine.transition({ tenantId: principal.tenantId, taskId: created.taskId,
      actorId: principal.userId, nextState: "cancelled", reason: "Acceptance stale-transition baseline" });
    const staleCandidate = { ...created, state: "cancelled", version: Number(created.version) + 1,
      updatedAt: new Date().toISOString() };
    try { await active.tasks.save(staleCandidate, created.version); }
    catch (error) { staleTransitionRejected = error?.name === "ConcurrencyError"; }
    const afterRejection = await active.tasks.get({ tenantId: principal.tenantId, taskId: created.taskId, includeSteps: true });
    staleTaskUnchanged = staleTransitionRejected && afterRejection?.state === transitioned.state &&
      Number(afterRejection?.version) === Number(transitioned.version);

    const context = acceptanceContext(principal, { actorId: principal.userId,
      requestId: `acceptance-fault-${marker}`, correlationId: command.correlationId,
      roles: principal.roles || [principal.role].filter(Boolean), permissions: acceptanceExecutionPermissions(principal) });
    const executor = active.providers.executors["maps.view"];
    try {
      await executor({ input: { origin: "Nairobi", destination: "Nakuru",
        __nexusAcceptanceFault: { token: acceptanceToken, kind: "provider_failure", releaseSha } },
        context, taskId: created.taskId, stepId: `stp_fault_${taskIdMarker.slice(0, 16)}`,
        idempotencyKey: `acceptance-provider-fault-${marker}` });
    } catch (error) {
      providerFailureCode = String(error?.code || "");
      providerFailureStage = String(error?.stage || "");
      providerFailureObserved = providerFailureCode === "acceptance_provider_failure" &&
        providerFailureStage === "provider-execution-maps-view";
    }

    try { await active.db.query("select 1/0 as nexus_acceptance_fault"); }
    catch (error) {
      const diagnostic = classifyRuntimeError(Object.assign(
        new Error("PostgreSQL acceptance probe produced a controlled database error."),
        { code: `database_${String(error?.code || "query_error")}` }));
      databaseFailureDiagnosed = diagnostic.category === "database_unavailable";
      const serialized = JSON.stringify(diagnostic);
      databaseFailureSafe = !/(postgres(?:ql)?:\/\/|password|credential|NEXUS_ACCEPTANCE_TOKEN)/i.test(serialized);
    }
    const recovery = await active.db.query("select 1 as nexus_acceptance_recovered");
    databaseRecovered = Number((recovery.rows || recovery)[0]?.nexus_acceptance_recovered) === 1;

    const recoveryStepId = `stp_recovery_${taskIdMarker.slice(0, 16)}`;
    const recoveryResult = await executor({ input: { origin: "Nairobi", destination: "Nakuru",
      certificationCaseId: `p2c_fault_recovery_${taskIdMarker.slice(0, 16)}` }, context,
      taskId: created.taskId, stepId: recoveryStepId, idempotencyKey: `acceptance-provider-recovery-${marker}` });
    const tool = await active.tools.get("maps.view");
    const verification = await active.providers.verify({ tool, result: recoveryResult, context,
      taskId: created.taskId, stepId: recoveryStepId });
    recoveryReceiptVerified = verification?.verified === true;
    unrelatedCapabilitySurvived = databaseRecovered && recoveryReceiptVerified;
  } finally {
    if (created?.taskId) {
      await active.db.query("delete from nexus_task_steps where tenant_id=$1 and task_id=$2", [principal.tenantId, created.taskId]);
      await active.db.query("delete from nexus_tasks where tenant_id=$1 and task_id=$2", [principal.tenantId, created.taskId]);
    }
  }
  const ok = staleTransitionRejected && staleTaskUnchanged && providerFailureObserved &&
    databaseFailureDiagnosed && databaseFailureSafe && databaseRecovered &&
    unrelatedCapabilitySurvived && recoveryReceiptVerified;
  return Object.freeze({ ok, releaseSha, staleTransitionRejected, staleTaskUnchanged,
    providerFailureObserved, providerFailureCode, providerFailureStage,
    databaseFailureDiagnosed, databaseFailureSafe, databaseRecovered,
    unrelatedCapabilitySurvived, recoveryReceiptVerified });
}

const DOCUMENT_CONTENT_TYPES = Object.freeze({ json: "application/json", txt: "text/plain", md: "text/markdown",
  pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", html: "text/html; charset=utf-8", csv: "text/csv; charset=utf-8" });
function contentTypeForFormat(format) { return DOCUMENT_CONTENT_TYPES[String(format || "").toLowerCase()] || "application/octet-stream"; }
function formatDocumentSummary(row) {
  // the design (flyer, newsletter, email, ...) a document was made in, so the screen can offer pictures and the other file types for it
  let metadata = row.metadata;
  if (typeof metadata === "string") { try { metadata = JSON.parse(metadata); } catch { metadata = null; } }
  const design = metadata && typeof metadata === "object" && typeof metadata.design === "string" && /^[a-z]{3,12}$/.test(metadata.design) ? metadata.design : "";
  return { documentId: row.document_id, title: row.title, documentType: row.document_type,
    version: row.version || null, createdAt: row.created_at, updatedAt: row.updated_at, ...(design ? { design } : {}) };
}

function acceptanceAuthorized(req, expected) {
  if (!expected) return false;
  const supplied = String(req.headers?.authorization || "").replace(/^Bearer\s+/i, "");
  const left = Buffer.from(supplied); const right = Buffer.from(String(expected));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

// Acceptance continuations that approve ONE confirmation-gated, consent-scoped
// step so the exact-release probe can prove the confirmed transaction end to
// end. Each entry pins the application, the single tool it may approve and that
// tool's consent scope; anything else is rejected as a contract mismatch.
const CONSENTED_CONTINUATIONS = Object.freeze({
  "health-continuation": Object.freeze({ application: "health", label: "Health", toolId: "health.record", scope: "health:record:write", codeKey: "health",
    purpose: "Exact-release production Health transaction proof", finished: "Health transaction" }),
  "telehealth-continuation": Object.freeze({ application: "telehealth", label: "Telehealth", toolId: "telehealth.prepare", scope: "health:telehealth-intake:write", codeKey: "telehealth",
    purpose: "Exact-release production Telehealth intake proof", finished: "Telehealth intake" })
});

async function acceptancePrincipal(active) {
  const result = await active.db.query(`select tenant_id,user_id,role,permissions from nexus_organization_memberships
    where state='active' and 'acceptance:identity'=any(permissions) order by updated_at desc limit 1`);
  const row = (result.rows || result)[0];
  if (!row) { const error = new Error("No active production acceptance identity is available."); error.code = "acceptance_identity_unavailable"; throw error; }
  return Object.freeze({ tenantId: row.tenant_id, userId: row.user_id, role: row.role, permissions: row.permissions || [] });
}

async function acceptancePrincipalForTask(active, taskId) {
  const result = await active.db.query(`select m.tenant_id,m.user_id,m.role,m.permissions
    from nexus_tasks t join nexus_organization_memberships m
      on m.tenant_id=t.tenant_id and m.user_id=t.owner_id
    where t.task_id=$1 and m.state='active' and 'acceptance:identity'=any(m.permissions)
    order by m.updated_at desc limit 1`, [taskId]);
  const row = (result.rows || result)[0];
  if (!row) { const error = new Error("The pending task has no active production acceptance owner."); error.code = "acceptance_transaction_owner_unavailable"; throw error; }
  return Object.freeze({ tenantId: row.tenant_id, userId: row.user_id, role: row.role, permissions: row.permissions || [] });
}

function positiveNumber(value, fallback) { const number = Number(value); return Number.isFinite(number) && number > 0 ? number : fallback; }

// -> { error, status, code } or { bytes, fields }. See the artifacts route above.
async function checkArtifactUpload({ body, context, active, env }) {
  const refuse = (status, code, error) => ({ status, code, error });
  if (!context.can("memory:write")) return refuse(403, "permission_denied", "Sign in with a full account to store files.");
  const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  for (const field of ["filename", "title", "kind", "contentType", "taskId"]) {
    if (body[field] !== undefined && body[field] !== null && typeof body[field] !== "string") return refuse(400, "artifact_field_invalid", `${field} must be text.`);
  }
  if (body.metadata !== undefined && body.metadata !== null && (typeof body.metadata !== "object" || Array.isArray(body.metadata) || JSON.stringify(body.metadata).length > 8192)) {
    return refuse(400, "artifact_metadata_invalid", "metadata must be a small object (at most 8 KB).");
  }
  if (typeof body.contentBase64 !== "string") return refuse(400, "artifact_content_required", "Artifact content is required.");
  const maxBytes = positiveNumber(env.NEXUS_ARTIFACT_MAX_BYTES, 10 * 1024 * 1024);
  if (Math.floor(body.contentBase64.length * 3 / 4) > maxBytes) return refuse(413, "artifact_too_large", `A stored file can be at most ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  const bytes = Buffer.from(body.contentBase64, "base64");
  if (!bytes.length) return refuse(400, "artifact_content_required", "Artifact content is required.");
  if (bytes.length > maxBytes) return refuse(413, "artifact_too_large", `A stored file can be at most ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  const fields = { filename: text(body.filename, 200), title: text(body.title, 200), kind: text(body.kind, 60), contentType: text(body.contentType, 120) || undefined,
    taskId: text(body.taskId, 100) || undefined, metadata: body.metadata || {} };
  // A task this file is attached to must be the caller's own (the same rule as every other task route).
  if (fields.taskId) {
    const task = await active.tasks?.get?.({ tenantId: context.tenantId, taskId: fields.taskId, includeSteps: false });
    if (!task || (task.ownerId !== context.userId && !context.hasRole("admin"))) return refuse(404, "task_not_found", "Task not found.");
  }
  // Each person has a storage allowance (files and bytes), so one account cannot fill the shared bucket.
  if (active.artifacts?.usage) {
    const usage = await active.artifacts.usage({ tenantId: context.tenantId, ownerId: context.userId });
    if (usage.count >= positiveNumber(env.NEXUS_ARTIFACT_MAX_PER_PERSON, 200) || usage.bytes + bytes.length > positiveNumber(env.NEXUS_ARTIFACT_MAX_BYTES_PER_PERSON, 500 * 1024 * 1024)) {
      return refuse(413, "artifact_quota_exceeded", "Your file storage is full. Remove files you no longer need, then try again.");
    }
  }
  return { bytes, fields };
}

// A real IANA time zone name (like "Africa/Nairobi"); anything else, including non-strings, is ignored.
function validIanaZone(value) {
  if (typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(value)) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; }
}

// The person's own clock (their saved zone, or their country's), so a time they say means their time on every path; the zone the device sends with a request still wins over this.
function userClockZone(user) {
  if (validIanaZone(user?.timeZone)) return user.timeZone;
  const zone = resolveReminderTimeZone({ user, fallback: "" });
  return zone || "";
}

function requestContext(req, user, isRestrictedFrom = () => false) {
  const roles = new Set([user.role, ...(user.roles || [])].filter(Boolean)); const permissions = new Set([...(user.permissions || [])].filter(Boolean));
  const requestId = String(req.headers["x-request-id"] || crypto.randomUUID());
  // Bound to the real legacy user object (not just its derived roles/permissions) so a planner-layer
  // consumer -- e.g. the health-worker toolkit, which has no native concept of userIsRestrictedFrom's
  // Investor/Provider Reviewer denylist -- can ask the same question every other real-effect route
  // in server.js already asks, without needing the raw user object threaded through separately.
  // Found live (identity/access-control follow-up audit): acceptanceContext() below honors a "*" wildcard
  // permission (matching AccessControl.authorize()'s own nexus_organization_memberships.permissions
  // handling), but this context -- the one built for every real live user request -- did not. Harmless
  // today (authoritativeRuntimeUser() only ever grants an explicit permission list, never "*"), but kept
  // consistent so a future admin/superuser permission model doesn't silently fail under this context.
  return Object.freeze({ requestId, correlationId: requestId, tenantId: String(user.tenantId || user.organizationId || "tenant_default"), userId: String(user.id), name: String(user.name || user.displayName || "").slice(0, 80), country: String(user.country || ""), email: String(user.email || ""), ...(userClockZone(user) ? { timeZone: userClockZone(user) } : {}), roles: [...roles], permissions: [...permissions], hasRole: role => roles.has(role), can: permission => permissions.has("*") || permissions.has(permission), isRestrictedFrom: restriction => isRestrictedFrom(user, restriction) });
}

function acceptanceContext(principal, values = {}) {
  const roles = new Set(values.roles || principal.roles || [principal.role].filter(Boolean));
  const permissions = new Set(values.permissions || principal.permissions || []);
  return Object.freeze({ tenantId: principal.tenantId, userId: principal.userId, ...values,
    roles: [...roles], permissions: [...permissions], hasRole: role => roles.has(role),
    can: permission => permissions.has("*") || permissions.has(permission) });
}

function acceptanceExecutionPermissions(principal) {
  return [...new Set([...(principal.permissions || []), "acceptance:identity", "tasks:execute"])];
}

module.exports = Object.freeze({ createServerRuntimeAdapter, requestContext, acceptanceAuthorized, acceptancePrincipal,
  acceptanceContext, acceptanceExecutionPermissions, executeProductionFaultIsolation, runObjectiveProbe, governedModelProbe, planContract });
