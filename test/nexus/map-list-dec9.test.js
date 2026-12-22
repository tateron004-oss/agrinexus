"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// 8 December 2026 (live voice check): "Show me Stockton, Cairo or Mombasa on a map." was answered "Here is Stockton, Cairo, Or Mombasa on the map." (the place search fuzzily matched the whole list). A list is no one place:
// the first is shown and the rest are asked for next, one at a time.
const app = fs.readFileSync(path.join(__dirname, "..", "..", "public", "app.js"), "utf8");
const source = app.slice(app.indexOf("async function kyroOpenMapAtPlace("), app.indexOf("\n}\n", app.indexOf("async function kyroOpenMapAtPlace(")) + 3);

async function run(place, { fuzzy = true } = {}) {
  const said = [];
  const searched = [];
  const sandbox = {
    String, Number, Array, Date, setTimeout, Promise, Math,
    setVoiceResponse: line => said.push(line),
    request: async (url, options) => { searched.push(options.body.query); return { places: fuzzy || !/,|\bor\b|\band\b/i.test(options.body.query) ? [{ lat: 1, lng: 2 }] : [] }; },
    dispatchGenesisWorkspaceAction: () => true, kyroWithoutPoliteTail: text => text, KYRO_US_STATES: new Set(["california"]),
    document: { body: { dataset: {} } }, waitForStableUserMapCanvas: () => Promise.resolve(), userMap: null, escapeHtml: text => text
  };
  vm.createContext(sandbox);
  vm.runInContext(source + "\nthis.run = kyroOpenMapAtPlace;", sandbox);
  await sandbox.run(place, "show me " + place + " on a map", "en");
  return { said: said.join(" "), searched };
}

test("a list with an 'or', two commas or two 'and's shows the first place and asks for the rest next, even if the whole would match fuzzily", async () => {
  for (const place of ["Stockton, Cairo or Mombasa", "Stockton, Cairo, Mombasa", "Stockton and Cairo and Mombasa"]) {
    const out = await run(place);
    assert.equal(out.searched[0], "Stockton", place);
    assert.match(out.said, /Here is Stockton on the map\./, place);
    assert.match(out.said, /I show one place at a time\. Say Cairo, Mombasa next/, place);
  }
});

test("one place that holds a comma or an 'and' is still searched whole", async () => {
  for (const place of ["Mombasa, Kenya", "Trinidad and Tobago", "Paris, Texas"]) {
    const out = await run(place);
    assert.equal(out.searched[0], place);
    assert.doesNotMatch(out.said, /one place at a time/);
  }
});
