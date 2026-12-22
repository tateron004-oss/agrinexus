"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// 8 December 2026 (live voice check): "Make me a flyer for my bake sale on Saturday at ten at the church hall with an illustration of fresh bread." was heard as two sentences (the speech-to-text ended the turn at the pause).
// The first half made the flyer; the voice model's tool call for the whole request then took the flyer down and the answer was "already handled" with nothing on the screen.
const page = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");

function merge(prev, last, command, { gap = 2000, age = 1000 } = {}) {
  const source = /function kyroSplitMerge\(command\) \{[\s\S]*?\n\}/.exec(page)[0];
  const now = Date.now();
  const fn = new Function("kyroHeardPrev", "kyroHeard", `${source}\nreturn kyroSplitMerge;`)(
    { text: prev, at: now - age - gap }, { text: last, at: now - age });
  return fn(command);
}

test("a command that holds the words of both of the last two sentences heard, close together, is one request said in two halves", () => {
  assert.equal(merge("Make me a flyer for my bake sale on Saturday at 10 at the church hall.", "With an illustration of fresh bread.",
    "Create a flyer for a bake sale on Saturday at 10 at the church hall with an illustration of fresh bread. Include title, details, and a clear call to attend."), true);
  assert.equal(merge("I think my grandmother is being scammed.", "Who do I call?", "My grandmother is being scammed, who do I call about it"), true);
});

test("two separate requests, a command for only one of them, a long pause, or a stale pair are not a merge", () => {
  assert.equal(merge("Make me a flyer for my bake sale.", "What is the weather in Nairobi?", "What is the weather in Nairobi"), false);
  assert.equal(merge("Make me a flyer for my bake sale on Saturday.", "With an illustration of fresh bread.", "Open my reminders"), false);
  assert.equal(merge("Make me a flyer for my bake sale on Saturday.", "With an illustration of fresh bread.", "Create a flyer for a bake sale on Saturday with an illustration of fresh bread", { gap: 20000 }), false, "the pause was long");
  assert.equal(merge("Make me a flyer for my bake sale on Saturday.", "With an illustration of fresh bread.", "Create a flyer for a bake sale on Saturday with an illustration of fresh bread", { age: 40000 }), false, "a long time ago");
  assert.equal(merge("", "", "Create a flyer"), false);
});

test("the screen the first half opened is kept for the merged request, and the page notes the sentence heard before the last", () => {
  assert.match(page, /function kyroDismissStaleWorkspace\(command = ""\) \{\s*\/\/[^\n]*\n\s*if \(typeof kyroSplitMerge === "function" && kyroSplitMerge\(command\)\) return;/);
  assert.match(page, /\{ kyroHeardPrev = kyroHeard; kyroHeard = \{ key: heardKey,/);
});
