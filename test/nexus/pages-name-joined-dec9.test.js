"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { pageNamed } = require("../../nexus/business/pages-voice");

const editable = { pages: [{ slug: "reach-us-a1", title: "Reach Us" }, { slug: "spring-sale-b2", title: "Spring Sale" }, { slug: "ask-us-c3", title: "Ask Us" }] };

test("a page name the ear joins or splits is still found", () => {
  assert.equal(pageNamed(editable, "What is the link to the ReachUs form?").slug, "reach-us-a1");
  assert.equal(pageNamed(editable, "What is the link to the Reach Us form?").slug, "reach-us-a1");
  assert.equal(pageNamed(editable, "show the springsale page").slug, "spring-sale-b2");
});

test("short names and unrelated words do not match by accident", () => {
  assert.equal(pageNamed(editable, "what is the link to the asks form"), null);
  assert.equal(pageNamed(editable, "what is the link to the contact form"), null);
});
