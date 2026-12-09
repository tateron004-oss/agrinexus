"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { classifyPage } = require("../../nexus/business/pages-voice.js");

// 9 December 2026 (live voice check): "Turn off the spring sale page." reached the page as "Turn off or hide the Spring Sale page ... Do not delete the page; just disable it." and the page asked to delete it for good.
test("a sentence that says not to delete a page is a turn-off, not a delete", () => {
  assert.equal(classifyPage("Turn off or hide the Spring Sale page in Mama Grace Studio (set it to inactive) so visitors can't see it. Do not delete the page; just disable it."), "setPageStatus");
  assert.equal(classifyPage("Turn off the Spring Sale page, don't remove it."), "setPageStatus");
});

test("a real delete is still a delete", () => {
  for (const text of ["Delete the Spring Sale page", "Remove the Spring Sale page", "Get rid of my Feedback survey", "I do not want to keep the Spring Sale page, delete it"]) assert.equal(classifyPage(text), "deletePage", text);
});
