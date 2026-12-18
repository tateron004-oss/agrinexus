"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const matcher = require("../../public/kyro-koachlearn-courses.js");
const Screen = require("../../public/kyro-result-screen.js");
const kl = require("../../nexus/knowledge/koachlearn-courses.js");
const short = require("../../nexus/knowledge/short-screens.js");
const { OpenEndedPlanner } = require("../../nexus/brain/planner.js");
const { fakeMemory } = require("./farmwork-fake.js");

// The owner (18 December 2026): "too much to see on the phone ... micro learning", for Kyro only, never for the lessons. Kyro shows three courses by name; a number or "more" brings the rest.
// All course names below are invented.
const COURSES = ["Alpha Soil", "Bravo Water", "Charlie Seed", "Delta Market", "Echo Storage", "Foxtrot Goats", "Golf Poultry"]
  .map((name, i) => ({ i: 100 + i, n: `${name} Farming`, c: 46, s: "first thing, second thing, third thing", d: "", g: `course-${i}`, o: {} }));
const catalog = () => kl.createKoachLearnCatalog({ fetchImpl: async url => {
  const file = String(url).split("/data/")[1];
  return { ok: true, status: 200, json: async () => (file === "meta.json" ? { counts: {}, categories: [] } : file === "en.json" ? COURSES : []) };
} });
function setup(actor) {
  const planner = new OpenEndedPlanner({ model: { plan: async () => { throw new Error("no model"); }, respond: async () => null }, tools: { list: async () => [] }, applications: { list: () => [] },
    memory: Object.assign(fakeMemory(), { search: async () => [] }), koachLearn: catalog() });
  return (text, context = {}) => planner.plan({ command: { text, tenantId: "short", actorId: actor, locale: "en" }, context: { timeZone: "UTC", ...context } });
}
const draw = plan => Screen.buildModel({ ok: true, status: "completed", response: plan.response, screen: plan.screen }, { command: "x", lang: "en" });
const names = plan => draw(plan).items.map(item => item.name);

test("three courses by name, three more on \"more\", and what one teaches when its number is said", async () => {
  const ask = setup("u1");
  const first = await ask("Find me a course about farming");
  assert.deepEqual(names(first), ["1. Alpha Soil Farming", "2. Bravo Water Farming", "3. Charlie Seed Farming"]);
  assert.doesNotMatch(first.response, /first thing/);
  assert.deepEqual([first.sources.length, first.offers.map(offer => offer.command)], [0, ["more"]], "no button per course under the list");
  const second = await ask("more");
  assert.deepEqual(names(second), ["1. Delta Market Farming", "2. Echo Storage Farming", "3. Foxtrot Goats Farming"]);
  const picked = await ask("number two");
  assert.equal(picked.knowledge, "koachlearn-courses:pick");
  assert.equal(picked.screen.headline, "Echo Storage Farming");
  assert.equal(picked.screen.note, "first thing, second thing.");
  assert.deepEqual([picked.sources.length, picked.offers.map(offer => offer.command)], [1, ["help me study number 2"]]);
  const last = await ask("more");
  assert.deepEqual([names(last), last.offers], [["1. Golf Poultry Farming"], []]);
});

test("anything else ends the short screen, and \"next\" is never taken: it belongs to lessons", async () => {
  for (const between of [{ text: "Koach Learn courses about quantum physics" }, { text: "what is the weather", context: { deterministicOnly: true } }]) {
    const ask = setup(`u2-${between.text}`);
    await ask("Find me a course about farming");
    await ask(between.text, between.context).catch(() => null);
    const after = await ask("2").catch(() => null);
    assert.notEqual(after?.knowledge, "koachlearn-courses:pick", between.text);
  }
  assert.equal(matcher.listReply("next"), null);
  assert.equal(matcher.listReply("next lesson"), null);
});

test("the replies are read in all ten languages, and only when they are the whole reply", () => {
  for (const [lang, words] of Object.entries(short.WORDS)) {
    const word = /["«](.+?)["»]/.exec(words.moreLine)[1].trim();
    assert.deepEqual(matcher.listReply(word), { more: true }, `${lang}: ${word}`);
  }
  for (const say of ["2", "Number two.", "the second one", "mbili", "biyu", "ሁለት", "رقم ٢", "abụọ", "èjì", "dos"]) assert.deepEqual(matcher.listReply(say), { pick: 2 }, say);
  for (const say of ["the first aid course", "I want more money", "2 bags of maize", "yes", ""]) assert.equal(matcher.listReply(say), null, say);
});

test("each course on the screen is something to tap, which sends its number", () => {
  const { JSDOM } = (() => { try { return require("jsdom"); } catch { return {}; } })();
  const model = Screen.buildModel({ response: "x", screen: kl.koachLearnAnswer({ kind: "found", replyLang: "en", courseLang: "en", terms: [], courses: COURSES }).screen }, { lang: "en" });
  assert.deepEqual(model.items.map(item => item.command), ["number 1", "number 2", "number 3"]);
  if (!JSDOM) return;
  const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>");
  const tapped = [];
  Screen.show(dom.window.document, model, { onOffer: offer => tapped.push(offer.command) }, "en");
  dom.window.document.querySelectorAll("[data-kyro-pick]")[1].click();
  assert.deepEqual(tapped, ["number 2"]);
});

// Long replies from anywhere (phone and business included) come one piece at a time (the owner, 18 December 2026). Invented text below.
const pager = require("../../nexus/brain/reply-pager.js");
const LONG_TEXT = ["Here is how your month looks.", ...Array.from({ length: 24 }, (_, i) => `Customer ${i + 1} at U.S. Road paid for item number ${i + 1}.`)].join(" ");

test("a long reply comes in short pieces that together are the whole reply", () => {
  let part = pager.page("p1", LONG_TEXT, { lang: "en" });
  const got = [part.chunk];
  while (part.more) { assert.match(part.response, /Say "more" to go on\.$/); part = pager.next("p1", "More."); got.push(part.chunk); }
  assert.ok(got.length > 2 && got.every(chunk => chunk.length <= pager.PIECE + 100), got.map(c => c.length).join());
  assert.equal(got.join(" ").replace(/\s+/g, " "), LONG_TEXT);
  assert.ok(got.every(chunk => !/U\.S\.$/.test(chunk)), "no piece ends inside a sentence");
  assert.equal(pager.next("p1", "more"), null);
});

test("anything else ends it; short, safety, written and lesson replies are never cut", () => {
  pager.page("p2", LONG_TEXT);
  assert.equal(pager.next("p2", "what is the weather"), null);
  assert.equal(pager.next("p2", "more"), null);
  assert.equal(pager.page("p3", "Two short sentences. That is all."), null);
  assert.equal(pager.page("p3", `${LONG_TEXT} If you are in danger call 911.`), null);
  assert.equal(pager.page("p3", LONG_TEXT, { asked: "Draft a letter to my supplier" }), null);
  assert.equal(pager.page("p3", LONG_TEXT, { asked: "je, ninunue bitcoin?" }), null, "a refusal is a warning: said whole");
  for (const plan of [{ tutor: {} }, { longForm: true }, { knowledge: "koachlearn-test:question" }, { riskTier: "critical" }]) assert.equal(pager.page("p3", LONG_TEXT, { plan }), null, JSON.stringify(plan));
});

test("the runtime cuts a long conversational answer for the screen, and \"more\" brings the rest without asking the planner again", async () => {
  const { BehaviorSpine } = require("../../nexus/runtime/behavior-spine.js");
  let asked = 0;
  const spine = new BehaviorSpine({ engine: { executeTask: async () => {} }, tasks: { get: async () => {} }, workspaceStates: { stage: async () => {}, acknowledge: async () => {} }, conversations: {},
    agent: { command: async ({ input }) => { asked += 1; return { action: "respond", command: { commandId: "c", correlationId: input.correlationId }, response: LONG_TEXT, plan: { application: "conversation", offers: [{ id: "next", label: "Next", command: "next one" }] } }; } } });
  const turn = text => spine.turn({ input: { text, correlationId: "x", locale: "en" }, context: { userId: "u-spine" } });
  let reply = await turn("How did my month go?");
  assert.ok(reply.response.length < 450);
  assert.deepEqual(reply.plan.offers.map(offer => offer.command), ["more"]);
  while (reply.plan.offers[0]?.command === "more") reply = await turn("more");
  assert.equal(asked, 1);
  assert.deepEqual(reply.plan.offers.map(offer => offer.command), ["next one"], "what to do next is offered after the last piece");
});
