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
  for (const id of ["#loginView", "#doorTalkBtn", "#doorTalkWord", "#doorAccountBtn", "#doorBackBtn", "#doorMessage", "#doorHelp", "#doorHelpPicture", "#doorHelpWords", "#doorLanguages"]) nodes[id] = element();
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
  assert.match(fs.readFileSync("public/sw.js", "utf8"), /kyro-front-door\.js\?v=kyro-front-door-1/);
  assert.match(app, /kyroDoorGreet\(eventType\)/);
  assert.match(app, /never write two forms with a slash/);
});
