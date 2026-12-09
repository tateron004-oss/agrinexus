"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// 8 December 2026 (live voice check): "Start a business called Mama Grace Studio." reached the page as "Start or set up a business workspace": the name was lost and the question that came back named no business.
const page = fs.readFileSync(path.join(__dirname, "../../public/app.js"), "utf8");
const source = /function kyroKeepSpokenNames\(command\) \{[\s\S]*?\n\}\n/.exec(page)[0];

function keep(command, heard, age = 1000) {
  return new Function("kyroHeard", `${source}\nreturn kyroKeepSpokenNames;`)({ text: heard, at: Date.now() - age })(command);
}

test("a name the person said after called or named is kept when the model's tool call drops it", () => {
  assert.equal(keep("Start or set up a business workspace", "Start a business called Mama Grace Studio."), "Start a business called Mama Grace Studio.");
  assert.equal(keep("Create a contact form with name, phone and message", "Create a contact form called Reach Us with the fields name, phone and message."), "Create a contact form called Reach Us with the fields name, phone and message.");
});

test("the tool call is left alone when it keeps the name, when nothing was heard lately, or when it is about something else", () => {
  assert.equal(keep("Start a business called Mama Grace Studio", "Start a business called Mama Grace Studio."), "Start a business called Mama Grace Studio");
  assert.equal(keep("Start or set up a business workspace", "Start a business called Mama Grace Studio.", 30000), "Start or set up a business workspace");
  assert.equal(keep("What is the weather", "Start a business called Mama Grace Studio."), "What is the weather");
  assert.equal(keep("Open my reminders", "Remind me to call mum tomorrow."), "Open my reminders");
  assert.equal(keep("", "Start a business called Mama Grace Studio."), "");
});

test("the voice session's tool calls go through it, and the tool function itself is untouched", () => {
  assert.match(page, /callNexusTool: kyroToolCallWithNames,/);
  assert.match(page, /async function callNexusOpenAiRealtimeTool\(toolName, args = \{\}\) \{\s+const command = String\(args\.command \|\| args\.query \|\| ""\)\.trim\(\);/);
});
