"use strict";
// Runs INSIDE the page (the runner sends this function's source to Chrome). It stands in for a person with a microphone: the page is given a pretend microphone, each sentence is turned into real speech by the app's own
// /api/voice/speak and played into that microphone, and everything the page then does (what it heard, which tool the model called, which screen it drew, what the model said) is written to a log the runner reads.
// Nothing here may refer to anything outside the function: it is stringified and run in the page.
function installKyroVoiceRig(makeEvaluator) {
  if (window.__kyroRig) return "already installed";
  const rig = window.__kyroRig = { log: [], buffers: {}, t0: Date.now(), used: 0 };
  const log = rig.log;
  const add = (kind, value) => { let text; try { text = typeof value === "string" ? value : JSON.stringify(value); } catch { text = String(value); } log.push({ at: Date.now() - rig.t0, kind, text: String(text).slice(0, 6000) }); };
  rig.add = add;
  try { Object.defineProperty(document, "visibilityState", { get: () => "visible", configurable: true }); Object.defineProperty(document, "hidden", { get: () => false, configurable: true }); document.hasFocus = () => true; } catch { /* optional */ }

  // the pretend microphone
  const ctx = rig.ctx = new AudioContext(); const dest = rig.dest = ctx.createMediaStreamDestination();
  const osc = ctx.createOscillator(); const gain = ctx.createGain(); gain.gain.value = 0; osc.connect(gain); gain.connect(dest); osc.start();
  const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async constraints => { if (constraints && constraints.audio) { rig.used += 1; return dest.stream; } return original(constraints); };

  // what the page does, written down (wrapping the app's own functions)
  const SKIP = /delta|rate_limits|input_audio_buffer\.append|output_audio_buffer|response\.(?:content_part|output_item)\.|\.added$/i;
  const textOf = payload => { const p = payload || {}; const item = p.item || {}; const content = Array.isArray(item.content) ? item.content.map(part => (part && (part.transcript || part.text)) || "").join(" ") : ""; return String(p.transcript || p.text || content || (p.error && p.error.message) || p.message || p.toolName || p.name || item.name || p.status || "").trim(); };
  const wrap = (name, describe, kind) => {
    const fn = window[name]; if (typeof fn !== "function" || fn.__rigWrapped) return false;
    const wrapped = function (...args) { let line = null; try { line = describe(args); if (line !== null) add(kind, line); } catch { /* describing never breaks the page */ } return fn.apply(this, args); };
    wrapped.__rigWrapped = true; window[name] = wrapped; return true;
  };
  wrap("handleOpenAiAgentsRealtimeEvent", a => { const type = String((a[1] && a[1].type) || ""); if (SKIP.test(type) || SKIP.test(String(a[0]))) return null; return `${a[0]}${type ? " " + type : ""} ${textOf(a[1])}${type === "response.done" ? " meta=" + JSON.stringify((a[1].response && a[1].response.metadata) || null) : ""}`; }, "event");
  wrap("routeKyroVoiceIntakeTranscript", a => `${(a[0] && a[0].transcript) || ""}\u0001${(a[0] && a[0].source) || ""}\u0001${(a[0] && a[0].utteranceId) || ""}`, "heard");
  wrap("handleNexusUnifiedBrainRuntimeCommand", a => `${a[0]}\u0001${(a[1] && a[1].source) || ""}`, "typed-route");
  wrap("callNexusOpenAiRealtimeTool", a => `${(a[0] && (a[0].name || a[0])) || ""}\u0001${JSON.stringify(a[1] || (a[0] && a[0].arguments) || "").slice(0, 160)}`, "tool");
  wrap("kyroSpeakPageLine", a => String(a[0] || ""), "page-line");
  // (the page's own voice, which reads the answers of the text-only languages -- Hausa, Amharic, Yoruba, Igbo -- and says "now speaking <language>" after a switch: without this the rig heard "nothing said")
  wrap("kyroPageSay", a => String(a[0] || ""), "page-line");
  wrap("handleKyroDismissCommand", a => String(a[0] || ""), "dismiss");
  wrap("kyroShowResultScreen", a => String(a[1] || ""), "screen-call");
  // what the idle-return watcher sees on each look (every three seconds), so a screen taken down while Kyro was still speaking can be explained
  try {
    const looked = window.kyroAutoReturnSnapshot;
    if (typeof looked === "function" && !looked.__rigWrapped) {
      const watching = function (...args) {
        const seen = looked.apply(this, args);
        try { add("tick", `speak=${seen.assistantSpeaking} quietMs=${Date.now() - seen.lastActivityAt} result=${seen.resultShowing} answer=${seen.answerShowing} work=${seen.workOpen} pending=${seen.pendingConfirmation}`); } catch { /* describing never breaks the page */ }
        return seen;
      };
      watching.__rigWrapped = true; window.kyroAutoReturnSnapshot = watching;
    }
  } catch { /* the rig still works without it */ }
  // who takes a result screen down (the reason a return to the orb gives, or the code that removed it), so a screen that vanishes can be explained
  wrap("kyroReturnToOrb", a => JSON.stringify((a[0] && { reason: a[0].reason, source: a[0].source }) || {}), "return-to-orb");
  try {
    const originalRemove = Element.prototype.remove;
    Element.prototype.remove = function (...args) {
      try { if (this.getAttribute && this.getAttribute("data-kyro-result") !== null) add("screen-removed", String(new Error().stack || "").split("\n").slice(2, 5).map(line => line.trim().replace(/^at /, "").slice(0, 70)).join(" <- ")); } catch { /* describing never breaks the page */ }
      return originalRemove.apply(this, args);
    };
  } catch { /* the rig still works without it */ }
  const realFetch = window.fetch;
  if (!realFetch.__rigWrapped) {
    window.fetch = function (resource, options) {
      const promise = realFetch.apply(this, arguments);
      try {
        const url = String((resource && resource.url) || resource);
        if (/\/api\/(?:voice|nexus\/runtime)\//.test(url) && !/speak|stall|status|session/.test(url)) {
          promise.then(response => add("web", `${(options && options.method) || "GET"} ${url.replace(/^https?:\/\/[^/]+/, "").replace(/\?.*/, "")} ${response.status}`), error => add("web", `FAILED ${url} ${error && error.message}`));
        }
      } catch { /* optional */ }
      return promise;
    };
    window.fetch.__rigWrapped = true;
  }

  // speech: the sentence as real audio
  // (a case or step can name the language its sentence is in: { say, lang: "ha" }; the pretend voice then reads it as that language. OpenAI's speech has no tuned Hausa, Amharic, Yoruba or Igbo voice, so
  // those sound foreign; the owner, 25 Nov 2026: "i dont care how it sounds. i want it to work".)
  const LOCALES = { en: "en-US", es: "es-US", fr: "fr-FR", sw: "sw-KE", ar: "ar-EG", pt: "pt-BR", ha: "ha-NG", am: "am-ET", yo: "yo-NG", ig: "ig-NG" };
  const speakOnce = async (text, lang) => {
    const key = "t:" + (lang || "") + ":" + text; if (rig.buffers[key]) return key;
    // (otherwise a sentence written in Spanish is spoken as Spanish, anything else as English)
    const language = LOCALES[lang] ? lang : (/[¿¡ñáéíóú]/i.test(text) ? "es" : "en");
    const result = await window.request("/api/voice/speak", { method: "POST", body: { correlationId: "voice-suite-" + Date.now(), text, language, locale: LOCALES[language], rate: 1, pitch: 1, forceOpenAi: true, pageVoice: true } }); /* (pageVoice: only the audio back, nothing saved: the test must not load the site it tests) */
    const url = result && result.voiceResult && result.voiceResult.audioDataUrl;
    if (!url) throw new Error("the speech service returned no audio");
    rig.buffers[key] = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    return key;
  };
  rig.speech = async (text, lang) => { let last; for (let n = 0; n < 4; n += 1) { try { return await speakOnce(text, lang); } catch (error) { last = error; await new Promise(r => setTimeout(r, 2500)); } } throw last; };
  rig.mark = () => log.length;
  // true when nothing is being said by the model or the page and nothing is being heard
  rig.busy = () => {
    const recent = log.filter(entry => entry.at > Date.now() - rig.t0 - 1800);
    return recent.some(entry => entry.kind === "event" && /response\.created|output_audio_transcript\.delta|audio_start|speech_started/.test(entry.text) && !/->/.test(entry.text));
  };
  rig.say = async (text, lang) => { const key = await rig.speech(text, lang); const index = log.length; await ctx.resume(); const source = ctx.createBufferSource(); source.buffer = rig.buffers[key]; source.connect(dest); source.start(); return { index, seconds: source.buffer.duration }; };
  // waits until the model has stopped talking (so the next sentence is not spoken over it)
  rig.settle = async (maxMs = 25000) => {
    const start = Date.now(); let lastCount = -1; let still = 0;
    while (Date.now() - start < maxMs) {
      const relevant = log.filter(e => e.kind === "page-line" || (e.kind === "event" && /response\.created|output_audio\.done|audio_start|audio_stopped|output_audio_transcript\.done/.test(e.text))).length;
      // (a long reading keeps playing for a minute after the model has finished producing it: the page says whether the voice is still speaking, and the next sentence waits for that, or it would cut the reading off: found on 5 November 2026)
      const speaking = (() => { try { return typeof window.kyroAutoReturnSnapshot === "function" && window.kyroAutoReturnSnapshot().assistantSpeaking === true; } catch { return false; } })();
      if (speaking) { still = 0; } else if (relevant === lastCount) { still += 1; if (still >= 4) break; } else { still = 0; lastCount = relevant; }
      await new Promise(r => setTimeout(r, 700));
    }
    return Date.now() - start;
  };

  // what is on the screen
  const visible = node => { const box = node.getBoundingClientRect(); return box.width > 0 && box.height > 0; };
  const topKind = () => {
    let node = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    while (node && node !== document.body) {
      if (node.getAttribute && node.getAttribute("data-kyro-result")) return "kyro-screen:" + node.getAttribute("data-kyro-result");
      if (node.hasAttribute && node.hasAttribute("data-nexus-visual-shell")) return "legacy-card";
      if (node.id === "kyroVoiceIntakePanel") return "intake-panel";
      if (node.id === "nexus-workspace") return "workspace-card";
      if (node.hasAttribute && node.hasAttribute("data-kyro-media-player")) return "music-player";
      node = node.parentElement;
    }
    return "orb";
  };
  // what is on the screen over time (kind and first words, noted only when it changes), so a case that fails after its screen has already cleared can still say what the screen was
  try {
    let lastSeen = "";
    setInterval(() => {
      try {
        const now = [...document.querySelectorAll("[data-kyro-result]")].filter(visible).map(node => `${node.getAttribute("data-kyro-result")}|${node.innerText.replace(/\s+/g, " ").trim().slice(0, 70)}`).join(" || ");
        if (now !== lastSeen) { lastSeen = now; add("screen-seen", now || "(no screen)"); }
      } catch { /* describing never breaks the page */ }
    }, 700);
  } catch { /* the rig still works without it */ }
  rig.screens = () => [...document.querySelectorAll("[data-kyro-result]")].filter(visible).map(node => ({
    kind: node.getAttribute("data-kyro-result"), app: node.getAttribute("data-kyro-app") || "", keep: node.hasAttribute("data-kyro-keep"),
    // a saved document's words are in an editable box, which innerText leaves out: they are read too, so a case can tell a document from a description of one (found on 27 October 2026: a saved "Website Bio" held the instruction to write one)
    text: [node.innerText, ...[...node.querySelectorAll("textarea")].map(box => box.value)].join(" ").replace(/\s+/g, " ").trim().slice(0, 1500),
    buttons: [...node.querySelectorAll("button,a,label[data-kyro-upload-button]")].map(b => b.innerText.trim()).filter(Boolean).slice(0, 40),
    fields: [...node.querySelectorAll("input,textarea,select")].map(n => n.name || n.type || "").slice(0, 20),
    images: node.querySelectorAll("img").length, frames: node.querySelectorAll("iframe,video").length,
    links: node.querySelectorAll("[data-kyro-listing-links] a, a[data-kyro-source-link]").length, hasDownload: [...node.querySelectorAll("button,a")].some(b => /download/i.test(b.innerText))
  }));
  rig.player = () => {
    try {
      const controller = window.KyroMediaPlayerController; const state = controller && controller.getState ? controller.getState() : null;
      return { active: Boolean(state && state.active), state: state ? state.state : "", title: state ? String(state.title || "").slice(0, 80) : "", status: state ? String(state.status || "").slice(0, 120) : "", frames: document.querySelectorAll("iframe[src*=youtube]").length, bar: Boolean(document.querySelector("[data-kyro-media-player]:not([hidden])")) };
    } catch { return { active: false, state: "", title: "", status: "", frames: 0, bar: false }; }
  };
  rig.intake = () => { const panel = document.querySelector("#kyroVoiceIntakePanel"); return panel && visible(panel) ? panel.innerText.replace(/\s+/g, " ").trim().slice(0, 500) : ""; };

  // everything the runner needs to judge one sentence, since `index`
  rig.state = index => {
    const slice = log.slice(index);
    const of = kind => slice.filter(e => e.kind === kind).map(e => e.text);
    const heard = [...new Set(of("heard").map(t => t.split("\u0001")[0]).filter(t => t && t !== "null"))];
    const events = of("event");
    const modelSaid = events.filter(t => /output_audio_transcript\.done/.test(t)).map(t => t.replace(/^.*transport_event response\.output_audio_transcript\.done\s*/, "").trim()).filter(Boolean);
    return {
      heard, tools: of("tool").map(t => t.split("\u0001")[0]), typed: of("typed-route").map(t => t.split("\u0001")[0]), pageLines: of("page-line"), modelSaid, dismissed: of("dismiss").length > 0,
      timeline: slice.filter(e => ["typed-route", "screen-call", "return-to-orb", "screen-removed", "page-line", "heard", "tick", "screen-seen"].includes(e.kind) || (e.kind === "event" && /output_audio_transcript\.done|response\.created|response\.done|speech_started|speech_stopped|buffer\.committed|session\.created|closing|microphone_track/.test(e.text)))
        .map(e => `${e.at}ms ${e.kind} ${e.kind === "event" ? String(e.text).replace(/\s+/g, " ").replace(/^transport_event /, "").slice(0, 90)
          : e.kind === "heard" ? (parts => `${parts[0].slice(0, 24)} via ${parts[1]} id=${parts[2] || "none"}`)(String(e.text).split("\u0001")) : String(e.text).replace(/\s+/g, " ").slice(0, e.kind === "tick" ? 200 : 46)}`),
      web: of("web"), screenCalls: of("screen-call"), returns: of("return-to-orb"), removals: of("screen-removed"), screens: rig.screens(), top: topKind(), intake: rig.intake(), player: rig.player(),
      typedBox: (() => { try { const box = document.querySelector("#nexusCommandCenterInput"); return Boolean(box && visible(box)); } catch { return false; } })(),
      routeSteps: (() => { try { const sheet = document.querySelector("[data-kyro-route-steps]"); return sheet ? sheet.innerText.replace(/\s+/g, " ").trim().slice(0, 600) : ""; } catch { return ""; } })(),
      mapCenter: (() => { try { const c = typeof userMap !== "undefined" && userMap && userMap.getCenter ? userMap.getCenter() : null; return c ? { lat: Number(c.lat.toFixed(2)), lng: Number(c.lng.toFixed(2)), zoom: userMap.getZoom(), open: document.body.classList.contains("user-map-full-open"), where: document.body.dataset.genesisMapLocation || "" } : { open: document.body.classList.contains("user-map-full-open"), where: document.body.dataset.genesisMapLocation || "" }; } catch { return null; } })(),
      language: (() => { try { return typeof voiceLanguageCode === "function" ? voiceLanguageCode() : (typeof languageCode === "function" ? languageCode() : ""); } catch { return ""; } })(),
      section: typeof currentSectionId === "function" ? currentSectionId() : "", voiceActive: typeof realtimeVoiceActive === "function" ? realtimeVoiceActive() : false,
      responding: events.filter(t => /response\.created/.test(t)).length > events.filter(t => /response\.done/.test(t)).length, now: Date.now() - rig.t0
    };
  };

  // taps and typing, as a person would
  const matcher = (label, flags = "i") => new RegExp(label, flags);
  rig.tap = (label, nth = 0) => {
    const screen = [...document.querySelectorAll("[data-kyro-result]")].filter(visible).pop() || document.body;
    const re = matcher(label); const nodes = [...screen.querySelectorAll("button,a,label,[role=button]")].filter(n => re.test(n.innerText.trim()));
    const node = nodes[nth]; if (!node) return { tapped: false, available: [...screen.querySelectorAll("button,a")].map(n => n.innerText.trim()).filter(Boolean).slice(0, 20) };
    node.click(); return { tapped: true, label: node.innerText.trim().slice(0, 60) };
  };
  rig.type = (selector, value, nth = 0) => {
    const screen = [...document.querySelectorAll("[data-kyro-result]")].filter(visible).pop() || document;
    const node = [...screen.querySelectorAll(selector)][nth]; if (!node) return false;
    node.focus();
    const proto = node.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : node.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(node, value);
    node.dispatchEvent(new Event("input", { bubbles: true })); node.dispatchEvent(new Event("change", { bubbles: true })); return true;
  };
  // a small picture or PDF handed to the file chooser on the screen
  rig.chooseFile = async (kind = "image") => {
    const input = [...document.querySelectorAll("[data-kyro-result] input[type=file]")].pop(); if (!input) return false;
    const canvas = document.createElement("canvas"); canvas.width = 300; canvas.height = 160; const g = canvas.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, 300, 160); g.fillStyle = "#000"; g.font = "bold 30px sans-serif"; g.fillText("MAIZE PRICE 50 KES", 10, 80);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    const transfer = new DataTransfer(); transfer.items.add(new File([blob], kind + ".png", { type: "image/png" })); input.files = transfer.files; input.dispatchEvent(new Event("change", { bubbles: true })); return true;
  };
  rig.typedCommand = text => { window.handleNexusUnifiedBrainRuntimeCommand(text, { source: "typed" }); return true; };
  rig.clear = () => { document.querySelectorAll("[data-kyro-result]").forEach(node => node.remove()); try { window.KyroMediaPlayerController && window.KyroMediaPlayerController.stop && window.KyroMediaPlayerController.stop({ announce: false }); } catch { /* optional */ } return true; };

  // starts the live voice session the way a person does: tap the microphone (sometimes twice: the page wants a microphone it has already been given)
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  rig.startVoice = async () => {
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      // The page starts a voice session by itself after sign-in, with no microphone yet ("Nexus Realtime requires one preverified microphone stream"), and while that start is in flight a tap on the microphone is answered
      // "already starting" and nothing starts. Wait for that start to finish (or give up on it) before tapping, so the tap is the one that starts the session.
      for (let i = 0; i < 24; i += 1) { if (typeof realtimeVoiceStarting === "undefined" || !realtimeVoiceStarting) break; await sleep(750); }
      try { if (typeof realtimeVoiceStarting !== "undefined" && realtimeVoiceStarting) realtimeVoiceStarting = false; } catch { /* not ours to reset */ }
      const button = document.getElementById("nexusPermanentMicrophoneBtn"); if (button) button.click();
      for (let i = 0; i < 40; i += 1) { await sleep(750); if (typeof realtimeVoiceActive === "function" && realtimeVoiceActive()) { await sleep(2500); return true; } }
    }
    return false;
  };

  // judging and running cases, here in the page (so the same code runs from a script that drives Chrome and from a person's own signed-in browser)
  const { evaluate } = makeEvaluator();
  rig.evaluate = evaluate;
  // A spoken language switch stops the voice and starts it again in the new language (about 12 seconds on the live site, 25 Nov 2026).
  // Found on that run: the check passed, then the second look 3.5 seconds later fell in that gap and failed with "no longer connected".
  // So after a pass, give a voice the page is restarting up to 30 seconds to come back before the second look.
  const voiceUp = () => typeof realtimeVoiceActive === "function" && realtimeVoiceActive() && !(typeof realtimeVoiceStarting !== "undefined" && realtimeVoiceStarting);
  rig.waitForVoiceBack = async (maxMs = 30000) => {
    const start = Date.now();
    while (Date.now() - start < maxMs) { if (voiceUp()) { await sleep(1500); if (voiceUp()) return true; } await sleep(750); }
    return false;
  };
  rig.until = async (mark, expect, timeoutMs) => {
    const start = Date.now(); let state = null; let outcome = null;
    while (Date.now() - start < timeoutMs) {
      state = rig.state(mark); outcome = evaluate(expect, state, { requireVoiceActive: true });
      if (outcome.pass) { await sleep(3500); if (!voiceUp()) await rig.waitForVoiceBack(); state = rig.state(mark); return { state, outcome: evaluate(expect, state, { requireVoiceActive: true }) }; }
      await sleep(900);
    }
    return { state, outcome };
  };
  rig.cleanup = async lastState => {
    // a form still open is ended the way a person ends it (its own voice command), so the session's normal answering is restored
    if (lastState && lastState.intake) { try { await rig.say("Cancel."); await sleep(7000); } catch { /* cleared below */ } }
    // a tutoring lesson still open (a case that failed before its own stop) is ended the way a person ends it, so the next case does not start inside it
    try {
      if (typeof kyroTutorOpen === "function" && kyroTutorOpen()) {
        await rig.say("Stop tutoring."); await sleep(6000);
        if (kyroTutorOpen()) { kyroTutorEnd(); await sleep(1500); }
      }
    } catch { /* cleared below */ }
    // a language case that failed before its own switch back leaves the account in that language: it is put back to English, the way a person would
    try { if (typeof languageCode === "function" && languageCode() !== "en") { await rig.say("Switch to English.", "en"); await sleep(9000); } } catch { /* the next case says what it heard */ }
    // still not English: it is put back without the voice, so one language that did not hear cannot spoil the next one (29 Dec 2026: Amharic missed it and Yoruba was never really tried)
    try { if (typeof languageCode === "function" && languageCode() !== "en" && typeof changeLanguageByVoice === "function") { await changeLanguageByVoice("Switch to English."); await sleep(9000); } } catch { /* the next case says what it heard */ }
    rig.clear();
  };
  rig.runSteps = async (startMark, steps, defaultTimeout) => {
    let mark = startMark; let last = null; const failures = []; const warnings = [];
    for (const step of steps || []) {
      if (step.tap !== undefined) { const result = rig.tap(step.tap, step.nth || 0); if (!result.tapped) { failures.push(`could not tap "${step.tap}" (buttons: ${(result.available || []).join(" | ")})`); break; } await sleep(1500); }
      else if (step.type) { if (!rig.type(step.type.selector, step.type.value, step.type.nth || 0)) { failures.push(`no field for ${step.type.selector}`); break; } }
      else if (step.choose) { if (!(await rig.chooseFile(step.choose))) { failures.push("no file chooser on the screen"); break; } mark = rig.mark(); }
      else if (step.say) { await rig.settle(120000); mark = (await rig.say(step.say, step.lang)).index; }
      else if (step.wait) await sleep(step.wait);
      // the signal goes or comes back, as the browser says it (navigator.onLine and the offline / online events): { offline: true } then { offline: false }. runCase puts the real value back at the end.
      else if (step.offline !== undefined) { rig.offlineSet = true; try { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => !step.offline }); } catch { /* the event below is still sent */ } window.dispatchEvent(new Event(step.offline ? "offline" : "online")); await sleep(1200); }
      // sets something up behind the scenes with the page's own signed-in session (for example a second résumé, so a list of résumés has something to list): { post: { path, body } }
      else if (step.post) {
        let ok = false;
        try { const response = await fetch(step.post.path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(step.post.body || {}) }); ok = response.ok; } catch { ok = false; }
        if (!ok) { failures.push(`could not set up ${step.post.path}`); break; }
      }
      if (step.expect) {
        const { state, outcome } = await rig.until(mark, step.expect, step.timeoutMs || defaultTimeout);
        last = state; failures.push(...(outcome ? outcome.failures : ["no state"])); warnings.push(...(outcome ? outcome.warnings : []));
        if (outcome && !outcome.pass) break;
      }
    }
    return { failures, warnings, state: last };
  };
  // what the page did, kept with a failed case so the cause can be read from the report
  rig.detail = state => (state ? { heard: state.heard, modelSaid: state.modelSaid.map(line => line.slice(0, 140)), tools: state.tools, typed: state.typed, pageLines: state.pageLines.map(line => line.slice(0, 100)), top: state.top, section: state.section, web: state.web.slice(-6), screenCalls: (state.screenCalls || []).map(line => line.slice(0, 80)), dismissed: state.dismissed, returns: state.returns, removals: state.removals, timeline: state.timeline, mapCenter: state.mapCenter, routeSteps: state.routeSteps, modelFull: state.modelSaid.map(line => line.slice(0, 900)), screenText: (state.screens || []).map(screen => `${screen.kind}: ${screen.text.slice(0, 900)}`) } : null);
  rig.runCase = async entry => {
    const started = Date.now(); const timeout = entry.timeoutMs || 30000;
    try {
      let mark; let first;
      // The pretend voice is turned into words by a real speech-to-text, which sometimes drops or changes a word ("My email got hacked, what do I do?" came back as "My email got do I do."). A case that names the word it needs to have been heard (heard: "hacked") is said once more, after a clean-up, when it failed and that word was not heard: the page cannot be blamed for words it never received.
      for (let attempt = 1; ; attempt += 1) {
        if (entry.typed) { mark = rig.mark(); rig.typedCommand(entry.typed); } else { await rig.settle(120000); mark = (await rig.say(entry.say, entry.lang)).index; }
        first = await rig.until(mark, entry.expect || {}, timeout);
        const failed = !first.outcome || first.outcome.failures.length > 0;
        const misheard = entry.heard && !entry.typed && !((first.state && first.state.heard) || []).some(line => new RegExp(entry.heard, "i").test(line));
        if (!failed || !misheard || attempt >= 2) break;
        try { await rig.cleanup(first.state); } catch { /* the next try starts from what is there */ }
      }
      let failures = [...(first.outcome ? first.outcome.failures : ["no state"])]; let warnings = [...(first.outcome ? first.outcome.warnings : [])]; let last = first.state;
      if (!failures.length && entry.then) { const rest = await rig.runSteps(mark, entry.then, timeout); failures = rest.failures; warnings = warnings.concat(rest.warnings); last = rest.state || last; }
      if (rig.offlineSet) { rig.offlineSet = false; try { delete navigator.onLine; window.dispatchEvent(new Event("online")); } catch { /* the real value was never replaced */ } }
      await rig.cleanup(last);
      return { id: entry.id, area: entry.area, say: entry.say || entry.typed, status: failures.length ? "fail" : "pass", failures, warnings, ms: Date.now() - started, heard: (first.state && first.state.heard) || [], detail: failures.length ? rig.detail(last || first.state) : undefined };
    } catch (error) {
      try { await rig.cleanup(null); } catch { /* the next case starts clean anyway */ }
      return { id: entry.id, area: entry.area, say: entry.say || entry.typed, status: "error", failures: [String((error && error.message) || error)], warnings: [], ms: Date.now() - started, heard: [] };
    }
  };
  // runs the cases one after another without being waited for: read rig.results (and rig.running) to follow it
  rig.results = []; rig.running = false; rig.finished = false;
  rig.runCases = entries => {
    rig.results = []; rig.running = true; rig.finished = false; rig.stop = false;
    (async () => {
      for (const entry of entries) {
        if (rig.stop) break;
        const result = await rig.runCase(entry); rig.results.push(result);
        if (typeof realtimeVoiceActive === "function" && !realtimeVoiceActive()) { result.reconnected = await rig.startVoice(); if (!result.reconnected) break; }
      }
      rig.running = false; rig.finished = true;
    })().catch(error => { rig.running = false; rig.finished = true; rig.crash = String((error && error.message) || error); });
    return entries.length;
  };
  return "installed";
}

// The one string that installs the rig in a page (the runner sends it to Chrome; a person can also paste it in their own browser's console).
function buildInstallScript({ compact = false } = {}) {
  const { makeEvaluator } = require("./expect.js");
  const source = `(${installKyroVoiceRig.toString()})(${makeEvaluator.toString()})`;
  // compact: whole-line comments and indentation taken out, for pasting (nothing else is changed)
  return compact ? source.split("\n").filter(line => !/^\s*\/\//.test(line)).map(line => line.replace(/^\s+/, "")).join("\n") : source;
}

module.exports = { installKyroVoiceRig, buildInstallScript };
