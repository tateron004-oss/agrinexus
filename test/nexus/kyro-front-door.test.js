"use strict";
// The front door (24 December 2026): one "Tap to talk" button for someone who is not signed in.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const door = require("../../public/kyro-front-door.js");

const index = fs.readFileSync("public/index.html", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");

// a page with only what the door touches
function page({ inKoachLearn = false } = {}) {
  const element = () => {
    const node = { attributes: {}, dataset: {}, children: [], listeners: {}, hidden: false, textContent: "", innerHTML: "",
      setAttribute: (name, value) => { node.attributes[name] = value; }, removeAttribute: name => { delete node.attributes[name]; },
      addEventListener: (name, run) => { node.listeners[name] = run; }, appendChild: child => node.children.push(child), click: () => node.listeners.click?.() };
    return node;
  };
  const nodes = {};
  for (const id of ["#loginView", "#doorTalkBtn", "#doorTalkWord", "#doorJoinBtn", "#doorAccountBtn", "#doorBackBtn", "#doorMessage", "#doorHelp", "#doorHelpPicture", "#doorHelpWords", "#doorLanguages",
    "#loginMessage", "#signInTitle", "#signInEmailWord", "#signInPasswordWord", "#signInBtn", "#signInShowBtn", "#email", "#password",
    "#joinForm", "#joinBackBtn", "#joinPicture", "#joinHint", "#joinShowBtn", "#joinMessage", "#joinSignInBtn", "#joinNextBtn",
    "#join-name", "#join-email", "#join-password", "#join-name-row", "#join-email-row", "#join-password-row", "#join-name-question", "#join-email-question", "#join-password-question",
    "#signInForgotBtn", "#forgotForm", "#forgotBackBtn", "#forgotPicture", "#forgot-email", "#forgot-password", "#forgot-email-row", "#forgot-password-row", "#forgot-email-question", "#forgot-password-question",
    "#forgotWords", "#forgotHint", "#forgotShowBtn", "#forgotMessage", "#forgotNextBtn"]) nodes[id] = element();
  for (const id of ["#join-name", "#join-email", "#join-password", "#email", "#password", "#forgot-email", "#forgot-password"]) nodes[id].value = "";
  nodes["#loginView"].attributes["data-door"] = "open";
  return { nodes, documentElement: { classList: { contains: () => inKoachLearn } }, querySelector: id => nodes[id], createElement: element };
}
function hooks(overrides = {}) {
  const done = [];
  let language = "en";
  const microphone = { getTracks: () => [{ stop: () => done.push("microphone-stopped") }] };
  return { done, value: { language: () => language, setLanguage: code => { language = code; }, takeMicrophone: async () => { done.push("microphone"); return microphone; }, microphoneRefused: async () => false,
    enter: async () => { done.push("enter"); return true; }, talk: async stream => { done.push(stream === microphone ? "talk" : "talk-without-microphone"); }, ...overrides } };
}
const tap = async (doc, id) => { await doc.nodes[id].listeners.click(); };

test("every language has every word, and each is offered under its own name", () => {
  const needed = Object.keys(door.WORDS.en);
  assert.deepEqual(door.LANGUAGES.map(([code]) => code).sort(), Object.keys(door.WORDS).sort());
  for (const [code] of door.LANGUAGES) for (const key of needed) assert.ok(door.WORDS[code][key], `${code}.${key}`);
  assert.equal(door.LANGUAGES.length, 10);
});

test("one tap asks for the microphone, goes in and starts talking, with no name to type", async () => {
  const doc = page(), run = hooks();
  assert.equal(door.install(doc, run.value), true);
  await tap(doc, "#doorTalkBtn");
  assert.deepEqual(run.done, ["microphone", "enter", "talk"]);
  assert.match(app, /enter: \(\) => startGuestUserSession\(\{ automatic: true \}\)/);
});

test("a refused microphone shows which button to press, and nobody is signed in", async () => {
  for (const [refused, picture] of [[false, "allow"], [true, "blocked"]]) {
    const doc = page(), run = hooks({ takeMicrophone: async () => { throw new Error("no"); }, microphoneRefused: async () => refused });
    door.install(doc, run.value);
    await tap(doc, "#doorTalkBtn");
    assert.equal(doc.nodes["#doorHelp"].hidden, false);
    assert.equal(doc.nodes["#doorHelpWords"].textContent, door.WORDS.en[picture]);
    assert.equal(doc.nodes["#doorHelpPicture"].innerHTML, door.PICTURES[picture]);
    assert.deepEqual(run.done, []);
    assert.equal(doc.nodes["#doorTalkBtn"].disabled, false); // (it can be tapped again)
  }
});

test("if getting in fails, it says so and lets go of the microphone", async () => {
  const doc = page(), run = hooks({ enter: async () => false });
  door.install(doc, run.value);
  await tap(doc, "#doorTalkBtn");
  assert.equal(doc.nodes["#doorMessage"].textContent, door.WORDS.en.failed);
  assert.deepEqual(run.done, ["microphone", "microphone-stopped"]);
});

test("choosing a language changes the words, and the sign-in form is one tap away and back", async () => {
  const doc = page(), run = hooks();
  door.install(doc, run.value);
  const swahili = doc.nodes["#doorLanguages"].children.find(button => button.dataset.language === "sw");
  swahili.click();
  assert.equal(doc.nodes["#doorTalkWord"].textContent, door.WORDS.sw.talk);
  assert.equal(swahili.attributes["aria-pressed"], "true");
  await tap(doc, "#doorAccountBtn");
  assert.equal(doc.nodes["#loginView"].attributes["data-door"], "account");
  await tap(doc, "#doorBackBtn");
  assert.equal(doc.nodes["#loginView"].attributes["data-door"], "open");
});

test("inside a Koach Learn lesson the door is not used", () => {
  const doc = page({ inKoachLearn: true });
  assert.equal(door.install(doc, hooks().value), false);
  assert.equal(doc.nodes["#loginView"].attributes["data-door"], undefined);
});

test("the page carries the door, the old sign-in form, and Kyro greets first", () => {
  assert.match(index, /id="loginView"[^>]*data-door="open"/);
  assert.match(index, /id="doorTalkBtn"/);
  assert.match(index, /data-testid="start-standard-user"/);
  assert.ok(index.indexOf("/kyro-front-door.js") < index.indexOf("/app.js?v="));
  assert.match(fs.readFileSync("public/sw.js", "utf8"), /kyro-front-door\.js\?v=kyro-front-door-4/);
  assert.match(app, /kyroDoorGreet\(eventType\)/);
  assert.match(app, /never write two forms with a slash/);
});

test("the buttons look busy until the page can answer them, so no tap is silently lost", () => {
  assert.match(index, /id="doorTalkBtn"[^>]* disabled>/);
  assert.match(index, /id="doorAccountBtn" disabled/);
  assert.match(index, /id="doorMessage"[^>]*>Opening…</);
  const doc = page();
  doc.nodes["#doorTalkBtn"].disabled = doc.nodes["#doorAccountBtn"].disabled = doc.nodes["#doorJoinBtn"].disabled = true;
  doc.nodes["#doorMessage"].textContent = "Opening…";
  door.install(doc, hooks().value);
  assert.equal(doc.nodes["#doorTalkBtn"].disabled, false);
  assert.equal(doc.nodes["#doorAccountBtn"].disabled, false);
  assert.equal(doc.nodes["#doorJoinBtn"].disabled, false);
  assert.equal(doc.nodes["#doorMessage"].textContent, "");
});

const type = (doc, id, value) => { doc.nodes[id].value = value; };
const next = doc => doc.nodes["#joinForm"].listeners.submit({ preventDefault() {} });

test("making an account asks one thing at a time, and says plainly what is wrong", async () => {
  const sent = [];
  const doc = page(), run = hooks({ signUp: async details => sent.push(details) });
  door.install(doc, run.value);
  await tap(doc, "#doorJoinBtn");
  assert.equal(doc.nodes["#loginView"].attributes["data-door"], "join");
  const showing = () => ["name", "email", "password"].filter(name => !doc.nodes[`#join-${name}-row`].hidden);
  assert.deepEqual(showing(), ["name"]);
  await next(doc);
  assert.equal(doc.nodes["#joinMessage"].textContent, door.WORDS.en.badName);
  type(doc, "#join-name", "Amina Bello"); await next(doc);
  assert.deepEqual(showing(), ["email"]);
  type(doc, "#join-email", "not-an-email"); await next(doc);
  assert.equal(doc.nodes["#joinMessage"].textContent, door.WORDS.en.badEmail);
  type(doc, "#join-email", "amina@example.com"); await next(doc);
  assert.deepEqual(showing(), ["password"]);
  assert.equal(doc.nodes["#join-password"].type, "text"); // (seen while typing: there is no second box to catch a slip)
  assert.equal(doc.nodes["#joinNextBtn"].textContent, door.WORDS.en.finish);
  type(doc, "#join-password", "short"); await next(doc);
  assert.equal(doc.nodes["#joinMessage"].textContent, door.WORDS.en.badPassword);
  assert.deepEqual(sent, []);
  type(doc, "#join-password", "a-long-one-42"); await next(doc);
  assert.deepEqual(sent, [{ name: "Amina Bello", email: "amina@example.com", password: "a-long-one-42", language: "en" }]);
  assert.equal(doc.nodes["#join-password"].value, "");
});

test("Back goes one step at a time, then to the front door", async () => {
  const doc = page(), run = hooks();
  door.install(doc, run.value);
  await tap(doc, "#doorJoinBtn");
  type(doc, "#join-name", "Amina"); await next(doc);
  await tap(doc, "#joinBackBtn");
  assert.equal(doc.nodes["#join-name-row"].hidden, false);
  assert.equal(doc.nodes["#join-name"].value, "Amina");
  await tap(doc, "#joinBackBtn");
  assert.equal(doc.nodes["#loginView"].attributes["data-door"], "open");
});

test("an email that already has an account offers signing in, with the email already there", async () => {
  const doc = page(), run = hooks({ signUp: async () => { throw Object.assign(new Error("taken"), { status: 409, code: "exists" }); } });
  door.install(doc, run.value);
  await tap(doc, "#doorJoinBtn");
  for (const [id, value] of [["#join-name", "Amina"], ["#join-email", "amina@example.com"], ["#join-password", "a-long-one-42"]]) { type(doc, id, value); await next(doc); }
  assert.equal(doc.nodes["#joinMessage"].textContent, door.WORDS.en.exists);
  assert.equal(doc.nodes["#joinSignInBtn"].hidden, false);
  await tap(doc, "#joinSignInBtn");
  assert.equal(doc.nodes["#loginView"].attributes["data-door"], "account");
  assert.equal(doc.nodes["#email"].value, "amina@example.com");
});

test("the sign-in screen is in the chosen language and says why it was refused", async () => {
  const doc = page(), run = hooks();
  door.install(doc, run.value);
  doc.nodes["#doorLanguages"].children.find(button => button.dataset.language === "ha").click();
  await tap(doc, "#doorAccountBtn");
  assert.equal(doc.nodes["#signInTitle"].textContent, door.WORDS.ha.signIn);
  assert.equal(doc.nodes["#signInEmailWord"].textContent, door.WORDS.ha.email);
  assert.equal(doc.nodes["#password"].type, "password");
  await tap(doc, "#signInShowBtn");
  assert.equal(doc.nodes["#password"].type, "text");
  assert.equal(door.signInMessage("ha", { status: 401 }), door.WORDS.ha.wrong);
  assert.equal(door.signInMessage("ha", { status: 429 }), door.WORDS.ha.busy);
  assert.equal(door.signInMessage("en", { status: 403, message: "This account has been switched off." }), "This account has been switched off.");
  assert.equal(door.signInMessage("en", {}), door.WORDS.en.failed);
});

const forgotNext = doc => doc.nodes["#forgotForm"].listeners.submit({ preventDefault() {} });

test("forgot password: the email is asked for, and only a sent letter is called sent", async () => {
  for (const [status, words] of [["sent", "checkEmail"], ["queued-needs-provider", "cannotSend"]]) {
    const asked = [];
    const doc = page(), run = hooks({ forgot: async details => { asked.push(details); return { status }; } });
    door.install(doc, run.value);
    await tap(doc, "#doorAccountBtn");
    doc.nodes["#email"].value = "amina@example.com";
    await tap(doc, "#signInForgotBtn");
    assert.equal(doc.nodes["#loginView"].attributes["data-door"], "forgot");
    assert.equal(doc.nodes["#forgot-email"].value, "amina@example.com"); // (not typed twice)
    await forgotNext(doc);
    assert.deepEqual(asked, [{ email: "amina@example.com", language: "en" }]);
    const shown = status === "sent" ? doc.nodes["#forgotWords"] : doc.nodes["#forgotMessage"];
    assert.equal(shown.textContent, door.WORDS.en[words]);
    assert.equal(doc.nodes["#forgot-email-row"].hidden, status === "sent");
  }
});

test("the link in the email opens a new-password box, and saving it goes straight in", async () => {
  const done = [];
  const arrival = door.resetLink("#lang=sw&reset=abc123&email=amina%40example.com");
  assert.deepEqual(arrival, { token: "abc123", email: "amina@example.com", language: "sw" });
  assert.equal(door.resetLink("#learning"), null);
  const doc = page(), run = hooks({ resetArrival: arrival, reset: async details => done.push(["reset", details]), signIn: async details => done.push(["signIn", details]) });
  door.install(doc, run.value);
  assert.equal(doc.nodes["#loginView"].attributes["data-door"], "forgot");
  assert.equal(doc.nodes["#forgot-password-question"].textContent, door.WORDS.sw.newPassword);
  doc.nodes["#forgot-password"].value = "short"; await forgotNext(doc);
  assert.equal(doc.nodes["#forgotMessage"].textContent, door.WORDS.sw.badPassword);
  doc.nodes["#forgot-password"].value = "a-new-long-one"; await forgotNext(doc);
  assert.deepEqual(done, [["reset", { email: "amina@example.com", token: "abc123", newPassword: "a-new-long-one" }], ["signIn", { email: "amina@example.com", password: "a-new-long-one" }]]);
});

test("an old link says so and offers a new one", async () => {
  const doc = page(), run = hooks({ resetArrival: { token: "old", email: "amina@example.com", language: "en" }, reset: async () => { throw Object.assign(new Error("Invalid or expired reset code"), { status: 400 }); } });
  door.install(doc, run.value);
  doc.nodes["#forgot-password"].value = "a-new-long-one"; await forgotNext(doc);
  assert.equal(doc.nodes["#forgotWords"].textContent, door.WORDS.en.oldLink);
  await forgotNext(doc);
  assert.equal(doc.nodes["#forgot-email-row"].hidden, false);
  assert.equal(doc.nodes["#forgot-email"].value, "amina@example.com");
});

test("the door's sign-in screen shows only email, password and one button; a lesson keeps its own way in", () => {
  const css = fs.readFileSync("public/styles.css", "utf8");
  assert.match(css, /\[data-door="account"\] \.door-extra \{ display: none !important; \}/);
  for (const piece of [/<label class="door-extra">Language/, /id="loginProfiles" class="login-profiles door-extra"/, /class="guest-start door-extra"/]) assert.match(index, piece);
  assert.doesNotMatch(index, /id="email" value=/); // (no sample address typed in for them)
  // (only one field each may be called "Email" and "Password": the release scripts find the sign-in boxes by those words)
  assert.doesNotMatch(index, /<label[^>]*for="join-[a-z]+">(Email|Password)</);
});

test("every release script that fills in the sign-in form opens it from the front door first", () => {
  for (const file of ["nexus-diagnose-browser-login-binding", "nexus-diagnose-maps-outcome-lifecycle", "nexus-run-browser-capability-probes"]) {
    const source = fs.readFileSync(`scripts/${file}.js`, "utf8");
    assert.ok(source.indexOf("#doorAccountBtn") > 0 && source.indexOf("#doorAccountBtn") < source.lastIndexOf('getByLabel("Email"'), file);
  }
});
