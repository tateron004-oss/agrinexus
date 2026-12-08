"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const nav = require("../../public/kyro-navigation.js");

// 7 December 2026 (owner): after a route from Stockton to Sacramento he asked for a map of California; the map showed Africa and Asia and Kyro said it was not displaying one.
// Live voice reproduction: "A map of California" and "Display a map of California" were not taken by the page, so the voice model went looking for map pictures and the map stayed on the whole world.

const app = fs.readFileSync(path.join(__dirname, "..", "..", "public", "app.js"), "utf8");
function pageRules() {
  const line = name => { const m = app.match(new RegExp(`^const ${name} = .*;$`, "m")); assert.ok(m, name); return m[0]; };
  const fn = name => { const start = app.indexOf(`function ${name}(`); const end = app.indexOf("\n}\n", start); assert.ok(start >= 0, name); return app.slice(start, end + 2); };
  const code = ["KYRO_OPEN_VERB", "KYRO_OPEN_LEAD", "KYRO_MISHEARD_OPEN", "KYRO_OPEN_MAP_NOT", "KYRO_MAP_LEAD", "KYRO_MAP_VERB", "KYRO_MAP_PLACE_ON", "KYRO_MAP_PLACE_OF", "KYRO_MAP_PLACE_NAMED", "KYRO_MAP_PLACE_BARE", "KYRO_MAP_NOT_A_PLACE"].map(line).join("\n")
    + "\n" + ["kyroHeardOpenVerb", "kyroWithoutPoliteTail", "kyroMapPlace"].map(fn).join("\n") + "\nreturn { kyroMapPlace };";
  return new Function(code)();
}

test("a map of a place is a map, however it is asked for: after another request, with give me, display, i need, or with no verb at all", () => {
  const { kyroMapPlace } = pageRules();
  for (const said of ["Show me a map of California.", "Now show me a map of California.", "Now, show me a map of California.", "And now a map of California.", "Okay, now show me the map of California", "A map of California.", "Map of California.",
    "The map of California please", "Give me a map of California.", "Get me a map of California", "Display a map of California.", "I need a map of California", "I want a map of California", "Draw a map of California", "Can you give me a map of California?",
    "Show me California on the map.", "Open the Stockton map.", "Display Cairo on a map"]) assert.match(kyroMapPlace(said), /^(?:California|Stockton|Cairo)$/, said);
  assert.equal(kyroMapPlace("Now, show me a map of California."), "California");
  assert.equal(kyroMapPlace("Map of Stockton, California"), "Stockton, California");
});

test("not places: the plain map, a route, something nearby, the person's own things", () => {
  const { kyroMapPlace } = pageRules();
  for (const said of ["Open the map.", "A map.", "Give me a map.", "Give me a map of my farm", "Display a map of my clients", "Show me my clients on the map", "Give me a map of the world", "Map of the route from Stockton to Sacramento", "A map of clinics near me",
    "Give me directions from Stockton to Sacramento", "Show me the route from Cairo to Alexandria on the map", "What is the weather in California", "Now tell me about California"]) assert.equal(kyroMapPlace(said), "", said);
});

test("the route asked as a question, or with give me or tell me, is read out between the two places, and \"show me the route\" stays the map tool's", () => {
  for (const said of ["What is the route from Stockton to Sacramento?", "What’s the route from Stockton to Sacramento?", "Give me the route from Stockton to Sacramento", "Tell me the best route from Stockton to Sacramento.", "Can you give me the route from Stockton to Sacramento", "I need the fastest route from Stockton to Sacramento"]) {
    const parsed = nav.parseCommand(said);
    assert.deepEqual([parsed && parsed.type, parsed && parsed.from, parsed && parsed.to], ["between", "Stockton", "Sacramento"], said);
  }
  assert.equal(nav.parseCommand("Show me the route from Stockton to Sacramento"), null);
  assert.equal(nav.parseCommand("What is the route from Stockton to Sacramento via Lodi"), null, "a route with a stop is the map tool's");
  assert.equal(nav.parseCommand("Give me directions from Stockton to Sacramento").type, "between");
  assert.equal(nav.parseCommand("What is the route to success"), null);
});

test("the wider matchers are versioned so phones fetch them", () => {
  assert.match(fs.readFileSync(path.join(__dirname, "..", "..", "public", "index.html"), "utf8"), /kyro-navigation\.js\?v=kyro-navigation-10/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "..", "public", "sw.js"), "utf8"), /kyro-navigation\.js\?v=kyro-navigation-10/);
});

// ---- any place, in any country (the owner, 7 December 2026: Memphis, Dallas and Fresno were only examples) ----

function toolPlaceRules() {
  const grab = name => { const m = app.match(new RegExp(`^const ${name} = .*;$`, "m")); assert.ok(m, name); return m[0]; };
  const fn = name => { const start = app.indexOf(`function ${name}(`); const end = app.indexOf("\n}\n", start); assert.ok(start >= 0, name); return app.slice(start, end + 2); };
  const code = ["KYRO_OPEN_VERB", "KYRO_OPEN_LEAD", "KYRO_MISHEARD_OPEN", "KYRO_OPEN_MAP_NOT", "KYRO_MAP_NOT_A_PLACE", "KYRO_MAP_TOOL_NOT", "KYRO_MAP_TOOL_PLACE"].map(grab).join("\n")
    + "\n" + ["kyroHeardOpenVerb", "kyroWithoutPoliteTail", "kyroPlaceForMapTool"].map(fn).join("\n") + "\nreturn { kyroPlaceForMapTool };";
  return new Function(code)();
}

test("one place given to the model's map tool opens the map there, for a city or a country anywhere, and never for a route, something nearby or the person's own things", () => {
  const { kyroPlaceForMapTool } = toolPlaceRules();
  for (const [said, place] of [["Show me Memphis", "Memphis"], ["Show me Fresno.", "Fresno"], ["show me dallas", "dallas"], ["Where is Nairobi", "Nairobi"], ["Let me see Lagos on the map", "Lagos"], ["Show me Guadalajara, Mexico", "Guadalajara, Mexico"],
    ["Find Kumasi on a map", "Kumasi"], ["Show me the city of Medellin", "Medellin"], ["Bogota", "Bogota"], ["Show me the state of Ohio", "Ohio"], ["Open Santo Domingo on the map", "Santo Domingo"]]) assert.equal(kyroPlaceForMapTool(said), place, said);
  for (const said of ["Show me the route from Dallas to Memphis", "Directions from Fresno to Los Angeles", "Show me clinics near Fresno", "How far is Memphis from Dallas", "Show me my farm", "Show me pictures of Memphis", "Show me the map", "Show me the weather in Dallas", "Open the map", "Take me to Memphis", ""]) assert.equal(kyroPlaceForMapTool(said), "", said);
  assert.match(app, /if \(toolName === "nexus_maps_route"\) \{\s+const single = kyroPlaceForMapTool\(command\);\s+if \(single\) \{[\s\S]{0,400}void kyroOpenMapAtPlace\(single, command,/);
});

test("a landmark the first place search does not know is found by the backup searches, with or without a leading \"the\"; a stand-in network keeps the old behaviour", async () => {
  const { createNavigationService } = require("../../nexus/navigation/service.js");
  const asked = [];
  const reply = payload => ({ ok: true, status: 200, statusText: "OK", async json() { return payload; }, async text() { return JSON.stringify(payload); }, headers: { get: () => "application/json" } });
  const fetchImpl = async url => {
    const address = new URL(String(url)); asked.push(`${address.hostname}?${address.searchParams.get("q") || address.searchParams.get("name") || ""}`);
    if (/photon/.test(address.hostname) && address.searchParams.get("q") === "Springfield airport") return reply({ features: [{ geometry: { coordinates: [-100.5, 40.25] }, properties: { name: "Springfield Regional Airport", city: "Springfield", state: "Exampleland", country: "Testland", osm_key: "aeroway" } }] });
    if (/photon/.test(address.hostname)) return reply({ features: [] });
    return reply(/geocoding-api/.test(address.hostname) ? { results: [] } : []);
  };
  const withBackups = createNavigationService({ env: {}, fetchImpl, placeFallback: true });
  const found = await withBackups.search({ query: "the Springfield airport" });
  assert.equal(found.length, 1); assert.deepEqual([found[0].lat, found[0].lng], [40.25, -100.5]); assert.match(found[0].label, /Springfield Regional Airport/);
  assert.ok(asked.some(item => item === "photon.komoot.io?Springfield airport"), asked.join(" | "));
  // with a stand-in network and no switch, nothing but the main search is asked, as before
  asked.length = 0;
  const plain = createNavigationService({ env: {}, fetchImpl });
  assert.deepEqual(await plain.search({ query: "the Springfield airport" }), []);
  assert.deepEqual(asked.map(item => item.split("?")[0]), ["nominatim.openstreetmap.org"]);
  // when the main search does not answer at all, the backup still finds the place; when nothing finds it, the main search's own failure is the answer
  const broken = createNavigationService({ env: {}, placeFallback: true, fetchImpl: async url => { const host = new URL(String(url)).hostname; if (/nominatim/.test(host)) return { ok: false, status: 403, statusText: "Forbidden", async json() { return {}; }, async text() { return ""; }, headers: { get: () => "" } }; return fetchImpl(url); } });
  assert.equal((await broken.search({ query: "Springfield airport" })).length, 1);
  await assert.rejects(broken.search({ query: "a place nobody has heard of" }), /couldn't answer|couldn't reach|busy/);
});
