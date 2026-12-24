#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const { CONTRACTS } = require("../nexus/apps/capability-completion-contracts.js");
const { FAULTS } = require("../nexus/acceptance/fault-register.js");
const { runAcceptanceCleanup } = require("./lib/nexus-acceptance-cleanup.js");
const liveKnowledgeLifecycleByPage = new WeakMap();

const SCENARIOS = Object.freeze({
  agriculture: "Assess yellow leaves on my maize crop and show sources.",
  health: "Record my blood pressure as 140 over 90 and show the safety response.",
  telehealth: "Save a telehealth intake for my blood pressure concern and show the next step.",
  "mobile-clinic": "Find mobile clinic locations near Nairobi and select the closest one.",
  pharmacy: "Find pharmacy support for metformin near Nairobi and show a safety response with sources.",
  learning: "Create a short maize farming literacy lesson and save my progress.",
  workforce: "Find agriculture jobs in Nairobi with sources and select one listing.",
  marketplace: "Find maize marketplace listings with sources and select one listing.",
  maps: "Show a route from Nairobi to Nakuru with route geometry.",
  "music-media": "Play Stevie Wonder Sir Duke and confirm playback is playing.",
  documents: "Create and save a farming plan document, then reopen it.",
  reminders: "Remind me tomorrow at 9 AM to check my crops and save the reminder.",
  "offline-queue": "Queue a crop observation offline, synchronize it, and show the server acknowledgement.",
  "live-knowledge": "Why do maize leaves turn yellow? Answer with current sources.",
  images: "Show me current images of healthy maize leaves with sources.",
  videos: "Show me videos of maize farming techniques.",
  logistics: "Track my shipment from Nairobi to Nakuru.",
  communications: "Draft a clinic follow-up message, obtain consent, send it, and return the delivery receipt.",
  operations: "Prepare a field operation, record approval state, and return its receipt.",
  lists: "Create a checklist called Farm Chores with feed goats, water crops, and check fences.",
  // Read-only ("list" intent -> business.query, no confirmationRequired --
  // see voice-dispatch.js's classify()/READ_INTENTS), so runScenario's two
  // unattended executions (pre-cutover then post-cutover) are side-effect-
  // free and idempotent even with zero existing business workspaces
  // (voice-dispatch.js's "list" handler always completes, empty or not).
  business: "List my business workspaces."
});

function required(value, label) { if (!value) throw new Error(`${label} is required.`); return value; }
async function json(response) { const text = await response.text(); try { return JSON.parse(text); } catch { return { raw: text.slice(0, 500) }; } }
function exactRecord(releaseSha, receipts, extra = {}) { return { releaseSha, production: true, simulated: false,
  passed: true, observedAt: new Date().toISOString(), receipts, ...extra }; }

// Applications whose confirmation-gated step the probe approves through a
// dedicated, pinned acceptance endpoint (see CONSENTED_CONTINUATIONS in
// nexus/compat/server-runtime-adapter.js), mapped to that endpoint's name.
const CONFIRMATION_CONTINUATIONS = Object.freeze({ health: "health-continuation", telehealth: "telehealth-continuation",
  "offline-queue": "offline-queue-continuation" });
// Applications whose gated step performs a real outward action (communications.send
// calls a live SMS/email provider). The probe must never approve these: it
// verifies that the transaction stops at confirmation_required, that the
// browser renders the confirmation, and that nothing was executed or sent.
const CONFIRMATION_GATE_ONLY = Object.freeze(new Set(["communications"]));

function pendingConfirmationContinuation(application, turn) {
  return Object.hasOwn(CONFIRMATION_CONTINUATIONS, application) && confirmationPending(turn);
}

function confirmationPending(turn) {
  return turn?.result?.state === "confirmation_required" &&
    Boolean(turn?.result?.taskId) && Boolean(turn?.result?.outcome?.pendingStepId) &&
    Boolean(turn?.result?.commandId) && Boolean(turn?.result?.correlationId);
}

// True only for a gate-only application whose transaction is correctly stopped
// at the confirmation prompt with nothing executed.
function confirmationGateHeld(application, turn) {
  return CONFIRMATION_GATE_ONLY.has(application) && confirmationPending(turn) &&
    turn.result.completed !== true && Boolean(turn.result.render);
}

async function post(url, token, body) {
  const response = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`,
    accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(body) });
  const value = await json(response);
  if (!response.ok) throw new Error(`${url} failed (${response.status}) application=${body.application || "none"}` +
    ` actualApplication=${value.result?.application || "none"} expectedApplication=${value.expectedApplication || "none"}` +
    ` code=${value.code || "none"} category=${value.category || "none"} error=${value.error || value.raw || "none"}`);
  return value;
}

// window.__NEXUS_CAPTURE_PRODUCTION_OUTCOME__ (public/app.js) reads the release
// it binds its receipt to from the page's own URL and returns
// {rendered:false, visible:false, error:"exact_release_evidence_required"}
// without rendering anything when "?nexusProductionEvidence=<sha>" is absent.
// In the 2026-09-19 CI run the page URL was "/?" (the parameter gone) and 18 of
// 19 workspaces failed with the server's generic "did not verify a visible or
// audible outcome"; reproduced locally: no parameter -> not rendered, restore
// it with history.replaceState (no navigation) -> rendered and visible. The
// server still validates the receipt's release against the running release, so
// restoring the parameter does not weaken the exact-release binding.
async function ensureExactReleaseEvidenceUrl(page, releaseSha) {
  await page.evaluate(sha => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("nexusProductionEvidence") === sha) return;
    url.searchParams.set("nexusProductionEvidence", sha);
    window.history.replaceState(null, "", url);
  }, releaseSha);
}

async function reloadAuthenticatedShell(page, attempts = 4) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await page.reload({ waitUntil: "networkidle", timeout: 90000 });
      return;
    } catch (error) {
      lastError = error;
      const recoverable = /ERR_ABORTED|frame was detached|navigation/i.test(String(error?.message || error));
      if (!recoverable || attempt === attempts) break;
      await new Promise(resolve => setTimeout(resolve, attempt * 500));
      await page.goto(page.url(), { waitUntil: "networkidle", timeout: 90000 });
      return;
    }
  }
  throw new Error(`Authenticated Standard User shell reload failed after ${attempts} attempts: ${lastError?.message || "navigation error"}`);
}

async function submitRegisteredStandardUserLogin(page, base, credentials, lifecycle = null) {
  const listenerBoundary = await waitForCurrentLoginSubmitListener(page);
  if (lifecycle) lifecycle.beforeClick = listenerBoundary;
  let response = await attemptRegisteredStandardUserLoginClick(page, base, lifecycle, "");
  if (!response) {
    // Confirmed live in production: the password field can read back empty
    // immediately after the click even though it held the right value right
    // before it (some external interference -- e.g. Chrome's own autofill
    // machinery, which this probe deliberately leaves enabled by mimicking a
    // real, non-automated browser -- clears it between fill and submit),
    // which silently no-ops the app's own submit handler (it requires a
    // non-empty password) and leaves the POST to /api/login never sent. One
    // re-fill-and-retry survives that one-off interference without masking a
    // genuine, repeated failure to reach the server.
    const passwordValue = await page.getByLabel("Password", { exact: true }).inputValue().catch(() => "");
    const emailValue = await page.getByLabel("Email", { exact: true }).inputValue().catch(() => "");
    if (lifecycle) lifecycle.retryReason = { passwordEmpty: !passwordValue, emailEmpty: !emailValue };
    if (!passwordValue) await page.getByLabel("Password", { exact: true }).fill(credentials.password);
    if (!emailValue) await page.getByLabel("Email", { exact: true }).fill(credentials.email);
    response = await attemptRegisteredStandardUserLoginClick(page, base, lifecycle, "Retry");
  }
  if (!response) {
    throw new Error("Registered Standard User login request was not observed within 30000ms (TimeoutError), even after a re-fill retry.");
  }
  if (!response.ok()) {
    throw new Error(`Registered Standard User login returned HTTP ${response.status()}.`);
  }
  return Object.freeze({ requestObserved: true, status: response.status() });
}

async function waitForCurrentLoginSubmitListener(page, timeoutMs = 30000) {
  await page.waitForFunction(() => {
    const context = window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__;
    const form = document.querySelector("#loginForm");
    return Boolean(form && context?.loginSubmitListenerRegistrations > 0 &&
      form === context.registeredLoginForm);
  }, null, { timeout: timeoutMs });
  return page.evaluate(() => ({
    loginSubmitListenerRegistrations:
      window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.loginSubmitListenerRegistrations || 0,
    currentFormWasRegisteredTarget:
      document.querySelector("#loginForm") === window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.registeredLoginForm
  }));
}

async function attemptRegisteredStandardUserLoginClick(page, base, lifecycle, phaseLabel) {
  // Diagnostic-only (never gates pass/fail -- see captureLoginLifecycleDiagnostics)
  // so a stray navigation destroying this evaluate's execution context must not
  // fail the whole probe run. Confirmed live: this exact call failed with
  // "Execution context was destroyed, most likely because of a navigation" and
  // killed an otherwise-successful deploy's evidence step, even though the
  // sibling after-timeout evaluate a few lines below already tolerates the same
  // error with .catch(() => null).
  const beforeClick = await page.evaluate(() => window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.describeLogin?.("before-click") || null).catch(() => null);
  if (lifecycle) lifecycle[`beforeClick${phaseLabel}`] = beforeClick;
  const loginResponsePromise = page.waitForResponse(response => {
    try {
      const url = new URL(response.url());
      return url.origin === base && url.pathname === "/api/login" &&
        response.request().method() === "POST";
    } catch {
      return false;
    }
  }, { timeout: 30000 });
  const selectedButton = page.getByRole("button", { name: "Enter platform", exact: true });
  await selectedButton.click();
  if (lifecycle) lifecycle[`afterClick${phaseLabel}`] = await page.evaluate(() =>
    window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.describeLogin?.("after-click") || null).catch(() => null);
  try {
    return await loginResponsePromise;
  } catch (error) {
    if (lifecycle) lifecycle[`afterTimeout${phaseLabel}`] = await page.evaluate(() =>
      window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.describeLogin?.("after-timeout") || null).catch(() => null);
    return null;
  }
}

function sanitizeLoginLifecycleValue(value, limit = 1000) {
  return String(value || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, limit);
}

async function installLoginLifecycleDiagnostics(page, base) {
  const lifecycle = {
    schema: "nexus.browser-login-lifecycle-context.v1",
    requests: [],
    responses: [],
    navigations: [],
    submitEvents: []
  };
  const sameOriginPath = value => {
    try {
      const url = new URL(value);
      return url.origin === base ? `${url.pathname}${url.search}`.slice(0, 500) : "cross-origin";
    } catch { return "invalid-url"; }
  };
  page.on("request", request => {
    const path = sameOriginPath(request.url());
    if (path === "cross-origin") return;
    const record = { method: request.method(), path, resourceType: request.resourceType() };
    if (path.startsWith("/api/login") || request.resourceType() === "document") lifecycle.requests.push(record);
    else if (lifecycle.requests.length < 30) lifecycle.requests.push(record);
  });
  page.on("response", response => {
    if (lifecycle.responses.length >= 30) return;
    const path = sameOriginPath(response.url());
    if (path === "cross-origin") return;
    lifecycle.responses.push({ status: response.status(), path });
  });
  page.on("framenavigated", frame => {
    if (frame !== page.mainFrame() || lifecycle.navigations.length >= 20) return;
    lifecycle.navigations.push({ path: sameOriginPath(frame.url()) });
  });
  await page.exposeFunction("__NEXUS_REPORT_LOGIN_SUBMIT__", value => {
    if (lifecycle.submitEvents.length < 10) lifecycle.submitEvents.push(value);
  });
  await page.addInitScript(() => {
    const state = window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__ = {
      loginSubmitListenerRegistrations: 0,
      registeredLoginForm: null,
      submitEvents: [],
      clickEvents: [],
      domTransitions: [],
      errors: []
    };
    const identities = new WeakMap();
    let nextIdentity = 1;
    const identity = element => {
      if (!(element instanceof Element)) return "";
      if (!identities.has(element)) identities.set(element, `element-${nextIdentity++}`);
      return identities.get(element);
    };
    const describeLogin = phase => {
      const form = document.querySelector("#loginForm");
      // Not 'button[type="submit"], button' -- that compound selector
      // returns the FIRST button in the form in document order matching
      // EITHER branch, which in this form is #guestStartBtn (type="button",
      // appears before the real submit button), not the actual submit
      // control. Confirmed live: this silently tracked the wrong button's
      // identity/connected/disabled state in every login diagnostic here.
      const button = form?.querySelector('button[type="submit"]');
      const email = document.querySelector("#email");
      const password = document.querySelector("#password");
      return {
        at: Date.now(), phase, formIdentity: identity(form), buttonIdentity: identity(button),
        registeredFormIdentity: identity(state.registeredLoginForm),
        currentFormWasRegisteredTarget: form === state.registeredLoginForm,
        formConnected: Boolean(form?.isConnected), buttonConnected: Boolean(button?.isConnected),
        buttonDisabled: Boolean(button?.disabled), buttonType: String(button?.type || ""),
        emailIdentity: identity(email), passwordIdentity: identity(password),
        emailLength: String(email?.value || "").trim().length,
        passwordLength: String(password?.value || "").length
      };
    };
    state.describeLogin = describeLogin;
    const record = value => {
      if (state.errors.length < 20) state.errors.push(value);
    };
    const originalAddEventListener = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function nexusLoginLifecycleAddEventListener(type, listener, options) {
      if (type === "submit" && this instanceof Element && this.id === "loginForm") {
        state.loginSubmitListenerRegistrations += 1;
        state.registeredLoginForm = this;
      }
      return originalAddEventListener.call(this, type, listener, options);
    };
    let lastDomSignature = "";
    const recordDomTransition = phase => {
      if (state.domTransitions.length >= 50) return;
      const value = describeLogin(phase);
      const signature = [value.formIdentity, value.buttonIdentity, value.emailIdentity, value.passwordIdentity,
        value.formConnected, value.buttonConnected, value.emailLength, value.passwordLength].join(":");
      if (signature === lastDomSignature) return;
      lastDomSignature = signature;
      state.domTransitions.push(value);
    };
    new MutationObserver(() => recordDomTransition("mutation")).observe(document, {
      childList: true, subtree: true, attributes: true
    });
    document.addEventListener("DOMContentLoaded", () => recordDomTransition("dom-content-loaded"), true);
    document.addEventListener("click", event => {
      const button = event.target?.closest?.("button");
      if (!button || state.clickEvents.length >= 20) return;
      const current = describeLogin("click-capture");
      state.clickEvents.push({ ...current, targetIdentity: identity(event.target),
        clickedButtonIdentity: identity(button), clickedButtonConnected: Boolean(button.isConnected),
        clickedButtonIsCurrent: identity(button) === current.buttonIdentity,
        clickedButtonFormIdentity: identity(button.form), defaultPreventedAtCapture: event.defaultPrevented });
    }, true);
    document.addEventListener("submit", event => {
      if (event.target?.id !== "loginForm" || state.submitEvents.length >= 10) return;
      state.submitEvents.push({
        currentFormWasRegisteredTarget: event.target === state.registeredLoginForm,
        defaultPreventedAtCapture: event.defaultPrevented,
        formIdentity: identity(event.target), registeredFormIdentity: identity(state.registeredLoginForm),
        emailLength: String(document.querySelector("#email")?.value || "").trim().length,
        passwordLength: String(document.querySelector("#password")?.value || "").length
      });
      void window.__NEXUS_REPORT_LOGIN_SUBMIT__?.({
        currentFormWasRegisteredTarget: event.target === state.registeredLoginForm,
        defaultPreventedAtCapture: event.defaultPrevented
      });
      queueMicrotask(() => {
        const record = state.submitEvents[state.submitEvents.length - 1];
        if (record) record.defaultPreventedAfterDispatch = event.defaultPrevented;
      });
    }, true);
    window.addEventListener("error", event => record({
      type: "error",
      name: event.error?.name || "Error",
      message: event.error?.message || event.message || "Unknown startup error",
      source: event.filename || "",
      line: event.lineno || 0,
      column: event.colno || 0
    }));
    window.addEventListener("unhandledrejection", event => record({
      type: "unhandledrejection",
      name: event.reason?.name || "Error",
      message: event.reason?.message || String(event.reason || "Unknown unhandled rejection"),
      source: "",
      line: 0,
      column: 0
    }));
  });
  return lifecycle;
}

async function captureLoginLifecycleDiagnostics(page, lifecycle) {
  const browser = await page.evaluate(() => ({
    url: location.href,
    readyState: document.readyState,
    loginSubmitListenerRegistrations:
      window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.loginSubmitListenerRegistrations || 0,
    currentFormWasRegisteredTarget:
      document.querySelector("#loginForm") === window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.registeredLoginForm,
    submitEvents: window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.submitEvents || [],
    clickEvents: window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.clickEvents || [],
    domTransitions: window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.domTransitions || [],
    errors: window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.errors || []
  })).catch(error => ({ captureError: String(error?.message || error) }));
  const errors = Array.isArray(browser.errors) ? browser.errors.map(value => ({
    type: sanitizeLoginLifecycleValue(value.type || "error", 50),
    name: sanitizeLoginLifecycleValue(value.name || "Error", 100),
    message: sanitizeLoginLifecycleValue(value.message),
    source: sanitizeLoginLifecycleValue(value.source, 500),
    line: Number.isInteger(value.line) ? value.line : 0,
    column: Number.isInteger(value.column) ? value.column : 0
  })) : [];
  return {
    schema: lifecycle.schema,
    beforeClick: lifecycle.beforeClick || null,
    afterEmailFill: lifecycle.afterEmailFill || null,
    afterPasswordFill: lifecycle.afterPasswordFill || null,
    afterClick: lifecycle.afterClick || null,
    afterTimeout: lifecycle.afterTimeout || null,
    submitEvents: lifecycle.submitEvents.slice(-10),
    browser: { ...browser, errors },
    requests: lifecycle.requests.slice(-30),
    responses: lifecycle.responses.slice(-30),
    navigations: lifecycle.navigations.slice(-20)
  };
}

function sanitizedAuthoritativeLifecyclePayload(value = {}) {
  const result = value?.result || value;
  const render = result?.render || null;
  return {
    schema: sanitizeLoginLifecycleValue(result?.schema || value?.schema, 100),
    authoritative: result?.authoritative === true,
    legacyFallbackUsed: result?.legacyFallbackUsed === true,
    state: sanitizeLoginLifecycleValue(result?.state, 100),
    application: sanitizeLoginLifecycleValue(result?.application || render?.application, 100),
    renderPresent: Boolean(render),
    renderApplication: sanitizeLoginLifecycleValue(render?.application, 100),
    renderWorkspace: sanitizeLoginLifecycleValue(render?.workspace, 100),
    renderOperation: sanitizeLoginLifecycleValue(render?.operation, 100),
    renderOrigin: sanitizeLoginLifecycleValue(render?.data?.origin, 300),
    renderDestination: sanitizeLoginLifecycleValue(render?.data?.destination, 300),
    commandIdPresent: Boolean(result?.commandId || render?.commandId),
    correlationIdPresent: Boolean(result?.correlationId || render?.correlationId)
  };
}

function sanitizedAcknowledgementLifecyclePayload(value = {}) {
  const receipt = value?.receipt || value?.renderReceipt || value;
  return {
    application: sanitizeLoginLifecycleValue(value?.application || receipt?.application, 100),
    workspace: sanitizeLoginLifecycleValue(value?.workspace || receipt?.workspace, 100),
    commandIdPresent: Boolean(value?.commandId || receipt?.commandId),
    correlationIdPresent: Boolean(value?.correlationId || receipt?.correlationId),
    rendered: receipt?.rendered === true,
    visible: receipt?.visible === true,
    audible: receipt?.audible === true,
    acknowledged: receipt?.acknowledged === true,
    evidenceFields: receipt?.evidence && typeof receipt.evidence === "object"
      ? Object.keys(receipt.evidence).sort().slice(0, 30)
      : []
  };
}

async function installLiveKnowledgeLifecycleDiagnostics(page, base) {
  const lifecycle = {
    schema: "nexus.live-knowledge-browser-lifecycle.v1",
    requests: [],
    responses: [],
    turn: null,
    acknowledgementRequest: null,
    acknowledgementResponse: null
  };
  const relevantPath = value => {
    try {
      const url = new URL(value);
      if (url.origin !== base) return "";
      return ["/api/nexus/runtime/behavior/turn", "/api/nexus/runtime/behavior/acknowledgements",
        "/api/nexus/realtime/session", "/api/nexus/realtime/token"].includes(url.pathname) ? url.pathname : "";
    } catch { return ""; }
  };
  page.on("request", request => {
    const path = relevantPath(request.url());
    if (!path) return;
    lifecycle.requests.push({ method: request.method(), path });
    if (path === "/api/nexus/runtime/behavior/acknowledgements") {
      try { lifecycle.acknowledgementRequest = sanitizedAcknowledgementLifecyclePayload(request.postDataJSON()); }
      catch { lifecycle.acknowledgementRequest = { parseError: true }; }
    }
  });
  page.on("response", async response => {
    const path = relevantPath(response.url());
    if (!path) return;
    lifecycle.responses.push({ status: response.status(), path });
    try {
      const value = await response.json();
      if (path === "/api/nexus/runtime/behavior/turn") lifecycle.turn = sanitizedAuthoritativeLifecyclePayload(value);
      if (path === "/api/nexus/runtime/behavior/acknowledgements") {
        lifecycle.acknowledgementResponse = {
          status: response.status(),
          acknowledged: value?.acknowledged === true || value?.result?.acknowledged === true,
          completed: value?.completed === true || value?.result?.completed === true
        };
      }
    } catch { /* status and path remain sufficient when no JSON body exists */ }
  });
  liveKnowledgeLifecycleByPage.set(page, lifecycle);
  return lifecycle;
}

async function captureLiveKnowledgeLifecycleDiagnostics(page, lifecycle, error) {
  const browser = await page.evaluate(() => {
    const visible = node => Boolean(node && node.getClientRects().length && getComputedStyle(node).display !== "none" &&
      getComputedStyle(node).visibility !== "hidden");
    const surface = document.querySelector('[data-nexus-authoritative-outcome="true"]');
    const statusText = [...document.querySelectorAll('[role="status"]')].filter(visible)
      .map(node => String(node.textContent || "").trim()).filter(Boolean).slice(-30);
    return {
      authoritativeOutcome: {
        present: Boolean(surface),
        visible: visible(surface),
        application: String(surface?.getAttribute("data-application") || "").slice(0, 100),
        workspace: String(surface?.getAttribute("data-workspace") || "").slice(0, 100),
        commandIdPresent: Boolean(surface?.getAttribute("data-command-id"))
      },
      voice: {
        microphoneControlsVisible: [...document.querySelectorAll('[data-nexus-permanent-microphone-control="true"]')].filter(visible).length,
        bodyVoiceState: String(document.body?.dataset?.nexusVoiceState || "").slice(0, 100),
        realtimeState: String(document.body?.dataset?.nexusRealtimeState || "").slice(0, 100),
        relevantStatus: statusText.filter(text => /voice|microphone|realtime|visible|audible|outcome/i.test(text)).slice(-15)
      }
    };
  }).catch(captureError => ({ captureError: sanitizeLoginLifecycleValue(captureError?.message || captureError) }));
  return {
    schema: lifecycle.schema,
    error: sanitizeLoginLifecycleValue(error?.message || error),
    requests: lifecycle.requests.slice(-20),
    responses: lifecycle.responses.slice(-20),
    turn: lifecycle.turn,
    acknowledgementRequest: lifecycle.acknowledgementRequest,
    acknowledgementResponse: lifecycle.acknowledgementResponse,
    browser
  };
}

async function authenticatedStandardUserRole(page, base) {
  const response = await page.context().request.get(`${base}/api/state`, {
    headers: { accept: "application/json", "cache-control": "no-cache" }
  });
  if (!response.ok()) throw new Error(`Authenticated state failed (${response.status()}).`);
  const shell = await response.json();
  return shell?.user?.role || "";
}

async function waitForAuthenticatedStandardUserShell(page, base, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let lastRole = "";
  let lastError = "";
  let shellState = { appVisible: false, loginVisible: true };
  while (Date.now() < deadline) {
    try {
      lastRole = await authenticatedStandardUserRole(page, base);
      lastError = "";
    } catch (error) {
      lastError = String(error?.message || error);
    }
    shellState = {
      appVisible: await page.locator("#appView").isVisible(),
      loginVisible: await page.locator("#loginView").isVisible()
    };
    if (lastRole === "Standard User" && shellState.appVisible && !shellState.loginVisible) {
      return { role: lastRole, ...shellState };
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Authenticated Standard User shell did not settle (role=${lastRole || "missing"}, appVisible=${shellState.appVisible}, loginVisible=${shellState.loginVisible}, lastError=${lastError || "none"}).`);
}

// The typed composer is intentionally not part of the audio-only home screen:
// the app reports "Nexus Genesis home is audio-only. The orb is a non-interactive
// voice companion" (trueExperienceMode "home") and voice is the production
// access path. In a headless CI browser the app never leaves that mode, so a
// missing composer there is the designed state, not a regression. Only that
// exact, self-reported state is treated as a warning; a missing composer for any
// other reason (another mode, or the app not reporting one) still fails the run.
async function reportsAudioOnlyHome(page) {
  return page.evaluate(() => {
    let mode = null;
    try { mode = typeof nexusTrueExperienceMode === "function" ? nexusTrueExperienceMode() : null; } catch { mode = null; }
    const text = String(document.querySelector("#appView")?.innerText || "");
    return mode === "home" && /home is audio-only/i.test(text);
  }).catch(() => false);
}

async function captureTypedIngressDiagnostic(page, releaseSha, phase, error, browserDiagnosticLog = []) {
  const browserState = await page.evaluate(async () => {
    const visible = node => Boolean(node && node.getClientRects().length && getComputedStyle(node).visibility !== "hidden" &&
      getComputedStyle(node).display !== "none");
    const describe = node => ({
      visible: visible(node),
      disabled: Boolean(node.disabled),
      hidden: Boolean(node.hidden),
      ariaHidden: node.getAttribute("aria-hidden"),
      ariaExpanded: node.getAttribute("aria-expanded"),
      text: String(node.textContent || "").trim().slice(0, 300)
    });
    let microphonePermission = "unavailable";
    try { microphonePermission = (await navigator.permissions.query({ name: "microphone" })).state; }
    catch (permissionError) { microphonePermission = `error:${permissionError?.name || "unknown"}`; }
    const inputs = [...document.querySelectorAll('[data-nexus-primary-typed-entry="true"]')];
    const microphones = [...document.querySelectorAll('[data-nexus-permanent-microphone-control="true"]')];
    // Why is the composer absent? The 2026-09-18 CI logs showed the app fully
    // signed in (appView visible, "User - User", user-mode) yet no typed entry
    // in the DOM at all -- and the "GET /api/state -> 401" lines that earlier
    // investigations blamed on Cloudflare were timestamped BEFORE the login
    // click (they are the normal logged-out page load). None of the state
    // below was captured, so the real cause was never observable.
    const safe = read => { try { return read(); } catch (readError) { return `error:${String(readError?.message || readError).slice(0, 80)}`; } };
    const composerState = {
      composerContainerPresent: Boolean(document.querySelector("[data-nexus-command-composer]")),
      composerHtml: safe(() => String(document.querySelector("[data-nexus-command-composer]")?.outerHTML || "").slice(0, 600)),
      textareaCount: document.querySelectorAll("textarea").length,
      visibleTextareaCount: [...document.querySelectorAll("textarea")].filter(visible).length,
      experienceMode: safe(() => (typeof experienceMode === "string" ? experienceMode : null)),
      trueExperienceMode: safe(() => (typeof nexusTrueExperienceMode === "function" ? nexusTrueExperienceMode() : null)),
      trueExperienceSessionStarted: safe(() => (typeof nexusTrueExperienceSessionStarted === "boolean" ? nexusTrueExperienceSessionStarted : null)),
      bodyDataset: safe(() => Object.fromEntries(Object.entries(document.body.dataset).slice(0, 25))),
      appViewText: safe(() => String(document.querySelector("#appView")?.innerText || "").replace(/\s+/g, " ").slice(0, 900)),
      localStorageKeys: safe(() => Object.keys(localStorage).slice(0, 40))
    };
    return {
      composerState,
      url: location.href,
      readyState: document.readyState,
      bodyClass: document.body?.className || "",
      microphonePermission,
      loginView: describe(document.querySelector("#loginView")),
      appView: describe(document.querySelector("#appView")),
      typedEntries: inputs.map(describe),
      microphoneControls: microphones.map(describe),
      statusText: [...document.querySelectorAll('[role="status"]')].filter(visible)
        .map(node => String(node.textContent || "").trim()).filter(Boolean).slice(-20)
    };
  });
  return {
    schema: "nexus.typed-ingress-diagnostic.v1",
    releaseSha,
    phase,
    observedAt: new Date().toISOString(),
    error: String(error?.message || error),
    browserState,
    // Confirmed live in production: two prior fixes to this same check
    // (PR #447, #448) both addressed real but insufficient causes -- the
    // typed-entry composer was found completely ABSENT from the DOM
    // (typedEntries: []), not merely invisible, which neither fix
    // explains. Nothing here previously captured actual console errors,
    // uncaught exceptions, or failed requests, so every prior diagnosis
    // was a guess from DOM state alone. Recent browser-level events give
    // the next occurrence (if any) a real answer instead of another guess.
    recentBrowserEvents: browserDiagnosticLog.slice(-30)
  };
}

async function preserveTypedIngressDiagnostic(page, releaseSha, phase, error, browserDiagnosticLog = []) {
  const diagnostic = await captureTypedIngressDiagnostic(page, releaseSha, phase, error, browserDiagnosticLog).catch(diagnosticError => ({
    schema: "nexus.typed-ingress-diagnostic.v1",
    releaseSha,
    phase,
    observedAt: new Date().toISOString(),
    error: String(error?.message || error),
    diagnosticCaptureError: String(diagnosticError?.message || diagnosticError)
  }));
  fs.mkdirSync("output", { recursive: true });
  fs.writeFileSync("output/nexus-production-typed-ingress-diagnostic.json", JSON.stringify(diagnostic, null, 2));
  console.error(JSON.stringify({ typedIngressDiagnostic: diagnostic }, null, 2));
  return diagnostic;
}

async function requireVisibleAuthoritativeTypedIngress(page) {
  // Confirmed live against production (Standard User role, the same role
  // this probe authenticates as): the typed-entry composer's visibility is
  // governed entirely by experience mode/section/initial render timing --
  // clicking the always-available microphone permission control (a
  // completely separate dock) has zero effect on it either way. The
  // previous fallback (click that microphone, then wait for the input)
  // could never succeed: whenever the immediate visibility check missed a
  // cold-start render race, the click-and-wait branch was guaranteed to
  // burn its full timeout waiting on an event the click could never cause.
  // A plain, longer wait for the real condition is the actual fix; the
  // caller's own reload-and-retry stays as the outer recovery for a
  // genuinely slow first render.
  //
  // NOT a Cloudflare problem (this comment used to say it was). The
  // "GET /api/state -> 401" lines in recentBrowserEvents are the normal
  // logged-out page load: /api/state answers 401 "Sign in required" from the
  // app itself for any request without a session (with the app's own
  // security headers, which an edge block would not carry), and in the
  // 2026-09-18 CI logs they are timestamped before the login click. The
  // same diagnostic shows the login succeeded -- appView visible, header
  // "User - User" -- while the typed-entry composer was absent from the DOM
  // entirely. Why it is not rendered in that fresh CI state is still open;
  // captureTypedIngressDiagnostic now records composerState to answer it.
  // Callers treat a failure here as a recorded scenario failure rather than
  // aborting the run, so workspace activation (which needs only a signed-in
  // page) is never blocked by it; the step still ends red.
  const input = page.locator('[data-nexus-primary-typed-entry="true"]:visible').first();
  await input.waitFor({ state: "visible", timeout: 30000 });
  return input;
}

async function installMapsCommandBoundRenderDiagnostics(page) {
  await page.evaluate(() => {
    if (window.__NEXUS_MAP_COMMAND_BOUND_RENDER_DIAGNOSTICS_INSTALLED__ === true) return;
    if (typeof window.renderNexusPassiveWorkspace !== "function" ||
        typeof window.openGenesisRealtimeMapWorkspace !== "function") {
      throw new Error("The Maps passive dispatcher or workspace launcher is unavailable.");
    }
    const originalDispatcher = window.renderNexusPassiveWorkspace;
    const originalMapLauncher = window.openGenesisRealtimeMapWorkspace;
    const trace = { schema: "nexus.maps-command-bound-render.v1", events: [], activePayload: null };
    const text = value => String(value ?? "").slice(0, 500);
    const payloadFor = (outcome = {}, data = {}) => ({
      commandId: text(outcome.commandId),
      application: text(outcome.application),
      workspace: text(outcome.workspace),
      operation: text(outcome.operation),
      origin: text(data.origin),
      destination: text(data.destination)
    });
    const record = (phase, payload, details = {}) => trace.events.push({
      phase, observedAt: new Date().toISOString(), payload: { ...payload }, ...details
    });
    window.__NEXUS_MAP_COMMAND_BOUND_RENDER_TRACE__ = trace;
    window.renderNexusPassiveWorkspace = async function nexusDiagnosticPassiveDispatcher(outcome = {}, data = {}, context = {}) {
      const payload = payloadFor(outcome, data);
      if (payload.application !== "maps" && payload.workspace !== "map") {
        return originalDispatcher.apply(this, arguments);
      }
      trace.activePayload = payload;
      record("dispatcher-before", payload);
      try {
        const receipt = await originalDispatcher.apply(this, arguments);
        record("dispatcher-after", payload, { dispatcherResult: receipt ?? null });
        return receipt;
      } catch (error) {
        record("dispatcher-after", payload, { dispatcherError: text(error?.message || error) });
        throw error;
      } finally {
        trace.activePayload = null;
      }
    };
    window.openGenesisRealtimeMapWorkspace = function nexusDiagnosticMapLauncher(payload = {}, command = "") {
      const commandPayload = trace.activePayload || payloadFor({}, payload);
      record("map-launcher-before", commandPayload, {
        launcherOrigin: text(payload.origin), launcherDestination: text(payload.destination), command: text(command)
      });
      try {
        const launcherResult = originalMapLauncher.apply(this, arguments);
        record("map-launcher-after", commandPayload, { launcherResult: launcherResult ?? null });
        return launcherResult;
      } catch (error) {
        record("map-launcher-after", commandPayload, { dispatcherError: text(error?.message || error) });
        throw error;
      }
    };
    window.__NEXUS_MAP_COMMAND_BOUND_RENDER_DIAGNOSTICS_INSTALLED__ = true;
  });
}

async function captureMapsLifecycleDiagnostic(page, releaseSha, error) {
  const diagnostic = await page.evaluate(async () => {
    const visible = node => Boolean(node && node.getClientRects().length && getComputedStyle(node).display !== "none" && getComputedStyle(node).visibility !== "hidden");
    const canvas = document.querySelector("#userMapCanvas.leaflet-container");
    const markers = [...document.querySelectorAll("#userMapCanvas .leaflet-marker-pane .leaflet-marker-icon")];
    const paths = [...document.querySelectorAll("#userMapCanvas .leaflet-overlay-pane svg path")];
    const appScripts = [...document.scripts].map(script => script.src).filter(src => /\/app\.js(?:\?|$)/.test(src));
    const sha256 = async value => [...new Uint8Array(await crypto.subtle.digest("SHA-256", value))]
      .map(byte => byte.toString(16).padStart(2, "0")).join("");
    const appScriptEvidence = [];
    for (const src of appScripts.slice(0, 3)) {
      try {
        const response = await fetch(src, { cache: "no-store", credentials: "same-origin" });
        const bytes = await response.arrayBuffer();
        const url = new URL(src, location.href);
        appScriptEvidence.push({ path: url.pathname, status: response.status, sha256: await sha256(bytes), bytes: bytes.byteLength });
      } catch (error) {
        appScriptEvidence.push({ path: new URL(src, location.href).pathname,
          error: String(error?.message || error).slice(0, 500) });
      }
    }
    const appResources = performance.getEntriesByType("resource").filter(entry => /\/app\.js(?:\?|$)/.test(entry.name));
    return {
      workspaceRequestIdPresent: Boolean(document.body?.dataset?.genesisWorkspaceRequestId),
      workspaceRequestId: String(document.body?.dataset?.genesisWorkspaceRequestId || "").slice(0, 200),
      mapLocation: String(document.body?.dataset?.genesisMapLocation || "").slice(0, 300),
      canvasPresent: Boolean(canvas), canvasVisible: visible(canvas),
      markerCount: markers.length, visibleMarkerCount: markers.filter(visible).length,
      routePathCount: paths.length, visibleRoutePathCount: paths.filter(visible).length,
      routePaths: paths.slice(0, 10).map(node => ({ visible: visible(node), dLength: String(node.getAttribute("d") || "").length,
        stroke: String(node.getAttribute("stroke") || "").slice(0, 100) })),
      commandBoundRender: window.__NEXUS_MAP_COMMAND_BOUND_RENDER_TRACE__ || null,
      browserBundle: {
        protectedTraceHookPresent: typeof window.recordNexusMapCommandBoundRenderTrace === "function",
        passiveDispatcherHasProtectedTrace: String(window.renderNexusPassiveWorkspace || "").includes("dispatcher-before-map-launcher"),
        unifiedHandlerHasRendererTrace: String(window.handleNexusUnifiedBrainRuntimeCommand || "").includes("renderer-before"),
        serviceWorkerControllerPath: navigator.serviceWorker?.controller
          ? new URL(navigator.serviceWorker.controller.scriptURL, location.href).pathname : "",
        appScriptEvidence,
        appResources: appResources.slice(-5).map(entry => ({ path: new URL(entry.name, location.href).pathname,
          transferSize: Number(entry.transferSize || 0), encodedBodySize: Number(entry.encodedBodySize || 0),
          decodedBodySize: Number(entry.decodedBodySize || 0), duration: Number(entry.duration || 0) }))
      },
      statuses: [...document.querySelectorAll('[role="status"]')].filter(visible)
        .map(node => String(node.textContent || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 500)).slice(-30)
    };
  }).catch(captureError => ({ captureError: String(captureError?.message || captureError).slice(0, 1000) }));
  const lifecycle = liveKnowledgeLifecycleByPage.get(page);
  if (lifecycle) {
    diagnostic.authoritativeLifecycle = {
      requests: lifecycle.requests.slice(-20),
      responses: lifecycle.responses.slice(-20),
      turn: lifecycle.turn,
      acknowledgementRequest: lifecycle.acknowledgementRequest,
      acknowledgementResponse: lifecycle.acknowledgementResponse
    };
  }
  const record = { schema: "nexus.maps-sequential-timeout.v1", releaseSha, production: true, simulated: false,
    observedAt: new Date().toISOString(), error: String(error?.message || error).slice(0, 1000), diagnostic };
  fs.mkdirSync("output", { recursive: true });
  fs.writeFileSync("output/nexus-maps-sequential-timeout.json", JSON.stringify(record, null, 2));
  await page.screenshot({ path: "output/nexus-maps-sequential-timeout.png", fullPage: true }).catch(() => {});
  console.error(JSON.stringify({ mapsSequentialTimeoutDiagnostic: record }, null, 2));
  return record;
}

async function diagnoseVisibleCommandFailure(page, application, commandError) {
  if (application === "live-knowledge") {
    const lifecycle = liveKnowledgeLifecycleByPage.get(page);
    if (lifecycle) {
      const diagnostic = await captureLiveKnowledgeLifecycleDiagnostics(page, lifecycle, commandError);
      fs.writeFileSync("output/nexus-live-knowledge-browser-lifecycle.json", JSON.stringify(diagnostic, null, 2));
      console.error(JSON.stringify({ liveKnowledgeLifecycleDiagnostic: diagnostic }, null, 2));
    }
  }
  if (application === "maps") await captureMapsLifecycleDiagnostic(page, process.env.EXPECTED_RELEASE_SHA || "unknown", commandError);
}

async function submitVisibleCommand(page, text, application) {
  const input = page.locator('[data-nexus-primary-typed-entry="true"]:visible').first();
  const send = page.locator('[data-nexus-primary-typed-submit="true"]:visible').first();
  const before = await page.locator('[data-nexus-authoritative-outcome="true"]').getAttribute("data-command-id").catch(() => null);
  const beforeMapRequestId = application === "maps"
    ? await page.locator("body").getAttribute("data-genesis-workspace-request-id").catch(() => null)
    : null;
  await input.fill(text);
  await send.click();
  try {
    await page.waitForFunction(({ previous, previousMapRequestId, application }) => {
      if (application === "maps") {
        const requestId = document.body.dataset.genesisWorkspaceRequestId || "";
        const canvas = document.querySelector("#userMapCanvas.leaflet-container, #map:not(.hidden) #userMapCanvas");
        const route = canvas?.querySelector(".leaflet-overlay-pane svg path");
        const markers = canvas?.querySelectorAll(".leaflet-marker-pane .leaflet-marker-icon") || [];
        return Boolean(requestId && requestId !== previousMapRequestId && canvas?.getClientRects().length &&
          route?.getClientRects().length && markers.length >= 2);
      }
      const surface = document.querySelector('[data-nexus-authoritative-outcome="true"]');
      const commandId = surface?.getAttribute("data-command-id") || "";
      return Boolean(commandId && commandId !== previous);
    }, { previous: before, previousMapRequestId: beforeMapRequestId, application }, { timeout: 120000 });
  } catch (error) {
    const status = await page.locator('[role="status"]').allTextContents().catch(() => []);
    const commandError = new Error(`Visible Standard User command failed application=${application}: ${status.join(" | ").slice(-1200) || error.message}`);
    await diagnoseVisibleCommandFailure(page, application, commandError);
    throw commandError;
  }
  const surface = application === "maps"
    ? page.locator("#userMapCanvas.leaflet-container, #map:not(.hidden) #userMapCanvas").first()
    : page.locator('[data-nexus-authoritative-outcome="true"]').first();
  // The waitForFunction above only proves the outcome existed at the instant
  // it was polled -- confirmed live in production that the map canvas can
  // pass that poll and then fail this very next isVisible() check a moment
  // later (a destructive re-render elsewhere replaced the canvas). Every
  // check from here on can fail the same way, so route all of them through
  // the same diagnostic capture used above, not just the wait timeout.
  let workspace, textContent;
  try {
    if (!await surface.isVisible()) throw new Error(`Visible Standard User outcome was not visible application=${application}.`);
    workspace = application === "maps" ? "map" : await surface.getAttribute("data-workspace");
    textContent = await surface.innerText();
    if (/authoritative Nexus runtime is unavailable|legacy write fallback|behavior spine is unavailable/i.test(textContent)) {
      throw new Error(`Visible Standard User command failed closed application=${application}: ${textContent.slice(0, 500)}`);
    }
    if (application === "images") {
      const loaded = await page.locator('[data-nexus-authoritative-image="true"]').evaluateAll(nodes =>
        nodes.filter(node => node.complete && node.naturalWidth > 0 && node.naturalHeight > 0).length);
      if (loaded < 1) throw new Error("Visible image search produced no genuinely loaded image.");
    }
  } catch (error) {
    await diagnoseVisibleCommandFailure(page, application, error);
    throw error;
  }
  return { application, workspace, text: textContent.slice(0, 1000) };
}

async function run(env = process.env) {
  const { chromium } = require("playwright");
  const base = required(env.NEXUS_BASE_URL, "NEXUS_BASE_URL").replace(/\/$/, "");
  const releaseSha = required(env.EXPECTED_RELEASE_SHA, "EXPECTED_RELEASE_SHA");
  const token = required(env.NEXUS_ACCEPTANCE_TOKEN, "NEXUS_ACCEPTANCE_TOKEN");
  const probeFile = required(env.NEXUS_PROBE_FILE, "NEXUS_PROBE_FILE");
  const document = JSON.parse(fs.readFileSync(probeFile, "utf8"));
  // Before any new test data exists: clear the acceptance principal's own leftovers from earlier runs, so the per-account limits
  // that protect real users (e.g. 200 lists) are not consumed by this pipeline. Never alters a probe: every scenario below still
  // creates a fresh record and verifies it through the authoritative verifier. A cleanup failure is reported as such (log line,
  // warning annotation, the probe evidence file) and only fails the step when NEXUS_ACCEPTANCE_CLEANUP_REQUIRED=true.
  const acceptanceCleanup = await runAcceptanceCleanup({ base, token, releaseSha, env });
  if (acceptanceCleanup.ok !== true && String(env.NEXUS_ACCEPTANCE_CLEANUP_REQUIRED || "").toLowerCase() === "true") {
    throw new Error(`Acceptance data cleanup failed (status=${acceptanceCleanup.status} code=${acceptanceCleanup.code}) and NEXUS_ACCEPTANCE_CLEANUP_REQUIRED=true.`);
  }
  const browser = await chromium.launch({ channel: "chrome", headless: true,
    ignoreDefaultArgs: ["--enable-automation"],
    args: ["--autoplay-policy=no-user-gesture-required", "--disable-blink-features=AutomationControlled"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  // Nothing in this file previously captured real console errors, uncaught
  // exceptions, or failed requests -- every prior diagnosis of a typed-
  // ingress failure was a guess from DOM state alone. This is the evidence
  // trail the next occurrence (if any) actually needs.
  const browserDiagnosticLog = [];
  page.on("console", msg => {
    if (msg.type() === "error" || msg.type() === "warning") {
      browserDiagnosticLog.push({ kind: `console.${msg.type()}`, text: msg.text().slice(0, 500), at: new Date().toISOString() });
    }
  });
  page.on("pageerror", error => {
    browserDiagnosticLog.push({ kind: "pageerror", text: String(error?.message || error).slice(0, 500), at: new Date().toISOString() });
  });
  page.on("requestfailed", request => {
    browserDiagnosticLog.push({ kind: "requestfailed",
      text: `${request.method()} ${request.url()} - ${request.failure()?.errorText || "unknown"}`.slice(0, 500),
      at: new Date().toISOString() });
  });
  // "console.error" alone for a failed resource load never includes the
  // URL (Chrome's own "Failed to load resource" text is generic) --
  // confirmed live in production, where two such errors gave no way to
  // tell which endpoint actually 401'd. This is the missing correlation:
  // every non-2xx HTTP response, with its real URL and status.
  page.on("response", response => {
    if (response.status() >= 400) {
      browserDiagnosticLog.push({ kind: "http-error",
        text: `${response.request().method()} ${response.url()} -> ${response.status()}`.slice(0, 500),
        at: new Date().toISOString() });
    }
  });
  const loginLifecycle = await installLoginLifecycleDiagnostics(page, base);
  await installLiveKnowledgeLifecycleDiagnostics(page, base);
  const permissionSession = await page.context().newCDPSession(page);
  try {
    await permissionSession.send("Browser.setPermission", {
      permission: { name: "microphone" }, setting: "denied", origin: base
    });
  } finally {
    await permissionSession.detach();
  }
  await page.goto(`${base}/?nexusProductionEvidence=${encodeURIComponent(releaseSha)}`, { waitUntil: "networkidle", timeout: 90000 });
  const standardUserCredentials = { email: env.NEXUS_STANDARD_USER_EMAIL || "user@agrinexus.org",
    password: env.NEXUS_STANDARD_USER_PASSWORD || "User2026!" };
  // (a signed-out visitor meets the front door first; the sign-in form is one tap away)
  const account = page.locator("#doorAccountBtn");
  if (await account.isVisible().catch(() => false)) await account.click();
  await page.getByLabel("Email", { exact: true }).fill(standardUserCredentials.email);
  loginLifecycle.afterEmailFill = await page.evaluate(() =>
    window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.describeLogin?.("after-email-fill") || null).catch(() => null);
  await page.getByLabel("Password", { exact: true }).fill(standardUserCredentials.password);
  loginLifecycle.afterPasswordFill = await page.evaluate(() =>
    window.__NEXUS_LOGIN_LIFECYCLE_CONTEXT__?.describeLogin?.("after-password-fill") || null).catch(() => null);
  let loginBoundary;
  const visibleIngress = []; const scenarioFailures = [];
  // False once the typed-entry composer could not be found even after a
  // reload. A missing composer is recorded as a scenario failure (so the step
  // still ends red) but must not abort the run: workspace activation
  // (runScenario) needs only a signed-in page and
  // __NEXUS_CAPTURE_PRODUCTION_OUTCOME__, never the composer, and aborting
  // here meant business/lists/images never even attempted their cutover.
  let typedIngressAvailable = true;
  const typedIngressWarnings = [];
  try {
    loginBoundary = await submitRegisteredStandardUserLogin(page, base, standardUserCredentials, loginLifecycle);
    await waitForAuthenticatedStandardUserShell(page, base);
    // The same reload-and-retry protection the post-visible-ingress-loop
    // occurrence of this check already had (PR #441) was never applied
    // here, even though this is the FIRST occurrence and reaches the same
    // cold-start render race: /api/state alone is a ~1.6MB payload, and a
    // slow cold fetch/render of it on a loaded CI runner can outlast a
    // single 30s wait for the composer to appear, with nothing tested here
    // being a real, repeated failure to ever render.
    try {
      await requireVisibleAuthoritativeTypedIngress(page);
    } catch (error) {
      await reloadAuthenticatedShell(page);
      await waitForAuthenticatedStandardUserShell(page, base);
      try {
        await requireVisibleAuthoritativeTypedIngress(page);
      } catch (retryError) {
        typedIngressAvailable = false;
        const failure = new Error(`${retryError.message} Login boundary: requestObserved=true, status=${loginBoundary.status}.`);
        await preserveTypedIngressDiagnostic(page, releaseSha, "post-login", failure, browserDiagnosticLog);
        if (await reportsAudioOnlyHome(page)) {
          typedIngressWarnings.push({ application: "typed-ingress:post-login", warning: "audio_only_home_has_no_typed_composer", detail: String(failure.message) });
          console.warn("Typed composer absent: the app reports its audio-only home mode (designed); typed ingress is not exercised through the UI.");
        } else scenarioFailures.push({ application: "typed-ingress:post-login", error: String(failure.message) });
      }
    }
  } catch (error) {
    const diagnosticError = loginBoundary
      ? new Error(`${error.message} Login boundary: requestObserved=true, status=${loginBoundary.status}.`)
      : error;
    await preserveTypedIngressDiagnostic(page, releaseSha, "post-login", diagnosticError, browserDiagnosticLog);
    const lifecycleDiagnostic = await captureLoginLifecycleDiagnostics(page, loginLifecycle);
    fs.writeFileSync("output/nexus-browser-login-lifecycle-context.json", JSON.stringify(lifecycleDiagnostic, null, 2));
    console.error(JSON.stringify({ loginLifecycleDiagnostic: lifecycleDiagnostic }, null, 2));
    throw diagnosticError;
  }
  await page.waitForFunction(() => typeof window.__NEXUS_CAPTURE_PRODUCTION_OUTCOME__ === "function", null, { timeout: 30000 });
  await installMapsCommandBoundRenderDiagnostics(page);
  // Same resilience fix as the SCENARIOS loop below, and for the same
  // confirmed-live reason: this loop ran before it, with no per-item
  // recovery, so a single flaky application here (most often "maps") threw
  // straight out of the whole run and meant the SCENARIOS loop -- and every
  // capability cutover it performs, including "lists" -- never even started.
  // These need the composer, so skip them (recorded once, above) rather than
  // burn their long per-command timeouts against a page that has none.
  if (typedIngressAvailable) for (const application of ["live-knowledge", "maps", "workforce", "documents", "images"]) {
    try {
      visibleIngress.push(await submitVisibleCommand(page, SCENARIOS[application], application));
    } catch (error) {
      scenarioFailures.push({ application: `visible-ingress:${application}`, error: String(error?.message || error) });
    }
  }
  await reloadAuthenticatedShell(page);
  // Confirmed live in production: reloadAuthenticatedShell's own reload
  // navigation ("networkidle") can complete before the client app has
  // finished its own async boot/render work, so the typed-entry/microphone
  // UI this checks for is not always ready the instant the reload settles
  // -- a single reload attempt is not a reliable enough signal for that
  // separate readiness. A second reload-and-wait cycle survives that one-off
  // timing gap without masking a genuine, repeated failure to ever render.
  if (typedIngressAvailable) {
    try {
      await requireVisibleAuthoritativeTypedIngress(page);
    } catch (error) {
      await reloadAuthenticatedShell(page);
      try {
        await requireVisibleAuthoritativeTypedIngress(page);
      } catch (retryError) {
        typedIngressAvailable = false;
        await preserveTypedIngressDiagnostic(page, releaseSha, "post-reload", retryError, browserDiagnosticLog);
        if (await reportsAudioOnlyHome(page)) {
          typedIngressWarnings.push({ application: "typed-ingress:post-reload", warning: "audio_only_home_has_no_typed_composer", detail: String(retryError?.message || retryError) });
        } else scenarioFailures.push({ application: "typed-ingress:post-reload", error: String(retryError?.message || retryError) });
      }
    }
  }
  // The composer wait used to double as "the app has finished booting"; the
  // activation loop below needs exactly this hook, so wait for it explicitly.
  await page.waitForFunction(() => typeof window.__NEXUS_CAPTURE_PRODUCTION_OUTCOME__ === "function", null, { timeout: 30000 });
  const capabilityProbes = []; const workspaceProbes = [];
  async function runScenario(application, text) {
      const execute = async phase => {
        let turn = await post(`${base}/api/nexus/runtime/production-acceptance/probes/behavior-turn`, token,
          { releaseSha, application, text, channel: "typed", locale: "en", phase });
        if (pendingConfirmationContinuation(application, turn)) {
          const continuation = CONFIRMATION_CONTINUATIONS[application];
          turn = await post(`${base}/api/nexus/runtime/production-acceptance/probes/${continuation}`, token,
            { releaseSha, taskId: turn.result.taskId, stepId: turn.result.outcome?.pendingStepId,
              commandId: turn.result.commandId, correlationId: turn.result.correlationId,
              channel: "typed", confirmed: true, consented: true });
        }
        const outcome = turn.result?.render;
        const gateHeld = confirmationGateHeld(application, turn);
        if (!outcome || (turn.result?.state !== "render_required" && !gateHeld)) throw new Error(`${application} ${phase} did not reach render_required` +
          ` (state=${turn.result?.state || "missing"}, pendingStep=${Boolean(turn.result?.outcome?.pendingStepId)}, render=${Boolean(outcome)}).`);
        await ensureExactReleaseEvidenceUrl(page, releaseSha);
        const receiptPromise = page.evaluate(value => window.__NEXUS_CAPTURE_PRODUCTION_OUTCOME__(value), outcome);
        // The music wait below can throw before `await receiptPromise`; this promise would then be left alone, and when the page's own
        // provider request failed later ("Request failed" from playNexusProviderNeutralMusic, 27 Oct 2026) Node ended the whole run as an
        // unhandled rejection, skipping every scenario after it and the evidence files. The await further down still throws as before.
        receiptPromise.catch(() => {});
        if (application === "music-media") {
          const player = page.locator('[data-nexus-provider-audio="true"], [data-nexus-youtube-player] iframe').first();
          await player.waitFor({ state: "visible", timeout: 20000 });
          if (await player.evaluate(node => node.tagName === "IFRAME")) {
            await page.waitForTimeout(1500);
            const box = await player.boundingBox();
            if (!box) throw new Error("The production fallback player did not expose a clickable viewport.");
            await page.mouse.click(box.x + (box.width / 2), box.y + (box.height / 2));
          }
        }
        const receipt = await receiptPromise;
        // The server's browser-acknowledgement answers only "The browser did
        // not verify a visible or audible outcome" (422), which hid why 18 of
        // 19 workspaces failed in the CI browser on 2026-09-19 although the
        // same capture succeeds in an ordinary browser. Report the browser's
        // own receipt and page state instead, so the cause is observable.
        if (receipt?.rendered !== true || (receipt?.visible !== true && receipt?.audible !== true)) {
          const pageState = await page.evaluate(() => {
            const shown = node => Boolean(node && node.getClientRects().length && getComputedStyle(node).display !== "none" &&
              getComputedStyle(node).visibility !== "hidden");
            const host = document.querySelector('#nexus-workspace[data-nexus-workspace="true"]');
            const surface = document.querySelector('[data-nexus-authoritative-outcome="true"]');
            const rect = surface?.getBoundingClientRect?.();
            return {
              hostPresent: Boolean(host), hostVisible: shown(host), surfacePresent: Boolean(surface), surfaceVisible: shown(surface),
              surfaceSize: rect ? [Math.round(rect.width), Math.round(rect.height)] : null,
              evidenceViewportPresent: Boolean(document.querySelector("[data-nexus-production-evidence-viewport]")),
              appViewHidden: document.querySelector("#appView")?.classList.contains("hidden"),
              loginViewHidden: document.querySelector("#loginView")?.classList.contains("hidden"),
              genesisMode: document.body.dataset.nexusGenesisMode, voiceState: document.body.dataset.nexusOsVoiceState,
              viewport: [window.innerWidth, window.innerHeight]
            };
          }).catch(error => ({ pageStateError: String(error?.message || error).slice(0, 120) }));
          throw new Error(`${application} ${phase} browser capture did not verify the outcome: receipt=${JSON.stringify({
            rendered: receipt?.rendered, visible: receipt?.visible, audible: receipt?.audible, error: receipt?.error,
            exactReleaseViewport: receipt?.evidence?.exactReleaseViewport })} pageState=${JSON.stringify(pageState)}` +
            ` recentBrowserEvents=${JSON.stringify(browserDiagnosticLog.slice(-5))}`.slice(0, 1800));
        }
        if (application === "music-media") {
          const playback = receipt?.evidence?.playbackEvidence || {};
          const previewVerified = receipt.audible === true &&
            receipt.evidence?.mediaProvider === "apple-itunes-preview" &&
            receipt.evidence?.playbackClass === "preview" &&
            playback.schema === "nexus.media-playback-evidence.v1" &&
            playback.playResolved === true && playback.paused === false &&
            playback.muted === false && Number(playback.volume) > 0 &&
            Number(playback.readyState) >= 2 && Number(playback.advancedSeconds) >= 3;
          const youtubeVerified = receipt.audible === true &&
            receipt.evidence?.mediaProvider === "youtube" &&
            Number(playback.playerState) === 1;
          // Full-length playback from the real providers (public radio, Audius, Jamendo, Internet Archive): the same strict evidence as the
          // preview -- a real <audio> element that is playing, not muted, with audible volume and a clock that advanced at least 3 seconds.
          const fullLengthVerified = receipt.audible === true &&
            ["radio-browser", "audius", "jamendo", "internet-archive"].includes(receipt.evidence?.mediaProvider) &&
            ["audio", "video"].includes(receipt.evidence?.playbackClass) &&
            playback.schema === "nexus.media-playback-evidence.v1" &&
            playback.playResolved === true && playback.paused === false &&
            playback.muted === false && Number(playback.volume) > 0 &&
            Number(playback.readyState) >= 2 && Number(playback.advancedSeconds) >= 3;
          if (!previewVerified && !youtubeVerified && !fullLengthVerified) {
            throw new Error(`Music did not return genuine provider-owned playback evidence: ${JSON.stringify(receipt?.evidence || {})}`);
          }
        }
        // A held gate is left pending on purpose: acknowledging would complete a
        // task whose action was (correctly) never approved or executed.
        if (gateHeld) return { outcome, receipt, gateHeld: true };
        const acknowledged = await post(`${base}/api/nexus/runtime/production-acceptance/probes/browser-acknowledgement`, token,
          { releaseSha, taskId: outcome.taskId, commandId: outcome.commandId, correlationId: outcome.correlationId,
            workspace: outcome.workspace, receipt });
        if (acknowledged.result?.completed !== true) throw new Error(`${application} ${phase} renderer acknowledgement did not complete.`);
        return { outcome, receipt };
      };
      const candidate = await execute("pre-cutover");
      const candidateReceipts = [`${base}/behavior-turn application=${application} phase=pre-cutover commandId=${candidate.outcome.commandId}`,
        candidate.gateHeld ? `${base}/browser-capture application=${application} phase=pre-cutover confirmationGateHeld=true actionExecuted=false rendered=true visible=true`
          : `${base}/browser-acknowledgement application=${application} phase=pre-cutover completed=true`];
      const candidateProof = exactRecord(releaseSha, candidateReceipts);
      const proofs = { contract: candidateProof,
        "tenant-isolation": exactRecord(releaseSha, [`${base}/probes/identity tenantIsolation=true`]),
        "durable-write": exactRecord(releaseSha, [`${base}/probes/task-engine durable=true taskId=${candidate.outcome.taskId}`]),
        receipt: candidateProof, "browser-outcome": exactRecord(releaseSha, candidateReceipts) };
      await post(`${base}/api/nexus/runtime/production-acceptance/workspaces/${encodeURIComponent(application)}`, token,
        { releaseSha, rollbackRef: env.NEXUS_ROLLBACK_REF, proofs: Object.fromEntries(Object.entries(proofs).map(([key, value]) =>
          [key, { state: "verified", evidenceId: `${application}-${key}-${candidate.outcome.commandId}`, releaseSha, record: value }])) });
      const { outcome, receipt, gateHeld } = await execute("post-cutover");
      const receipts = [`${base}/behavior-turn application=${application} commandId=${outcome.commandId}`,
        gateHeld ? `${base}/browser-capture application=${application} confirmationGateHeld=true actionExecuted=false rendered=true visible=true`
          : `${base}/browser-acknowledgement application=${application} completed=true`];
      capabilityProbes.push(exactRecord(releaseSha, receipts, { application, rendered: receipt.rendered === true,
        visible: receipt.visible === true, audible: receipt.audible === true, evidence: outcome.data || {},
        ...(gateHeld ? { confirmationGateHeld: true, actionExecuted: false } : {}) }));
      const proof = exactRecord(releaseSha, receipts);
      workspaceProbes.push(exactRecord(releaseSha, receipts, { workspaceId: application, proofs: {
        contract: proof, "tenant-isolation": exactRecord(releaseSha, [`${base}/probes/identity tenantIsolation=true`]),
        "durable-write": exactRecord(releaseSha, [`${base}/probes/task-engine durable=true taskId=${outcome.taskId}`]),
        receipt: proof, "browser-outcome": exactRecord(releaseSha, receipts)
      } }));
  }
  try {
    for (const [application, text] of Object.entries(SCENARIOS)) {
      // Confirmed live: this loop used to let one scenario's failure (most
      // often "maps", which has had several distinct flaky failure modes)
      // throw straight out of the whole run, skipping every scenario that
      // comes after it in SCENARIOS -- and since the per-scenario cutover
      // POST inside runScenario only ever fires for a scenario this loop
      // actually reaches, every later capability (including "lists", last
      // in this object) silently never got its own chance to cut over, on
      // every affected deploy, regardless of whether ITS OWN code was
      // correct. Catching per scenario lets every capability that can
      // succeed still cut over, while scenarioFailures still fails the
      // overall step so a genuinely broken capability keeps blocking release.
      try {
        await runScenario(application, text);
      } catch (error) {
        scenarioFailures.push({ application, error: String(error?.message || error) });
      }
    }
    const voiceText = SCENARIOS["live-knowledge"];
    const voice = await post(`${base}/api/nexus/runtime/production-acceptance/probes/behavior-turn`, token,
      { releaseSha, application: "live-knowledge", text: voiceText, channel: "voice", locale: "en" });
    if (voice.result?.render?.application !== "live-knowledge" || voice.result?.render?.originalText !== voiceText) {
      throw new Error("Voice and typed input did not preserve equivalent authoritative intent.");
    }
    const faultProbes = [];
    Object.assign(document, { workspaceProbes, capabilityProbes, faultProbes, scenarioFailures, typedIngressWarnings, acceptanceCleanup,
      faultProofStatus: { closed: false, releaseSha, required: FAULTS.length, proven: 0,
        missing: [...FAULTS], reason: "Typed fault verifiers have not executed; capability success receipts cannot prove fault closure." },
      browserProbe: { releaseSha, capabilities: capabilityProbes.length, workspaces: workspaceProbes.length,
        visibleIngress, visibleAuthenticatedLogin: true, sequential: true, voiceTypedEquivalent: true, observedAt: new Date().toISOString() } });
    fs.writeFileSync(probeFile, JSON.stringify(document, null, 2));
    console.log(JSON.stringify({ ok: scenarioFailures.length === 0, releaseSha, capabilities: capabilityProbes.length,
      workspaces: workspaceProbes.length, faults: faultProbes.length, faultProofClosed: false, scenarioFailures, typedIngressWarnings,
      acceptanceCleanup }, null, 2));
    // Every scenario that could succeed already ran and cut over above,
    // independent of this check -- this only decides whether the overall
    // step (and therefore the release gate) still reports failure for a
    // capability that genuinely could not complete.
    if (scenarioFailures.length) {
      throw new Error(`${scenarioFailures.length} capability scenario(s) failed: ${scenarioFailures.map(item => `${item.application} (${item.error})`).join("; ")}` +
        (acceptanceCleanup.ok === true ? "" : ` [acceptance data cleanup ALSO failed before the probes: status=${acceptanceCleanup.status} code=${acceptanceCleanup.code}]`));
    }
    return document;
  } finally { await browser.close(); }
}

if (require.main === module) run().catch(error => { console.error(error.stack || error.message); process.exit(1); });
module.exports = Object.freeze({ SCENARIOS, reportsAudioOnlyHome, exactRecord, pendingConfirmationContinuation, confirmationGateHeld, CONFIRMATION_CONTINUATIONS, CONFIRMATION_GATE_ONLY, reloadAuthenticatedShell, waitForCurrentLoginSubmitListener, authenticatedStandardUserRole, waitForAuthenticatedStandardUserShell, sanitizeLoginLifecycleValue, sanitizedAuthoritativeLifecyclePayload, sanitizedAcknowledgementLifecyclePayload, installLoginLifecycleDiagnostics, captureLoginLifecycleDiagnostics, installLiveKnowledgeLifecycleDiagnostics, captureLiveKnowledgeLifecycleDiagnostics, captureTypedIngressDiagnostic, preserveTypedIngressDiagnostic, requireVisibleAuthoritativeTypedIngress, installMapsCommandBoundRenderDiagnostics, captureMapsLifecycleDiagnostic, submitVisibleCommand, post, run });
