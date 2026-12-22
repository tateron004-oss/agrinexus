"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const nav = require("../../public/kyro-navigation.js");
const { createNavigationService } = require("../../nexus/navigation/service.js");

// 7 December 2026 (live voice check): "Give me directions from Mexico City to Guadalajara" was drawn through Spain: 919 km of road in Portugal. "Guadalajara" alone is Spain's before Mexico's, and the road service
// snapped the far-away start to a road in the wrong country, and answered anyway. Names are the real ones; the coordinates are rounded.

const MEXICO_CITY = { label: "Ciudad de México", lat: 19.43, lng: -99.13 };
const GUADALAJARA_SPAIN = { label: "Guadalajara, Castilla-La Mancha", lat: 40.74, lng: -2.51 };
const GUADALAJARA_NEARBY = { label: "Guadalajara, Castilla-La Mancha", lat: 40.63, lng: -3.16 };
const GUADALAJARA_JALISCO = { label: "Guadalajara, Jalisco", lat: 20.68, lng: -103.34 };
const DALLAS = { label: "Dallas, Texas", lat: 32.78, lng: -96.8 };
const MEMPHIS = { label: "Memphis, Tennessee", lat: 35.15, lng: -90.05 };
const MEMPHIS_EGYPT = { label: "Memphis, Egypt", lat: 29.85, lng: 31.25 };

function navigator(places) {
  const calls = [];
  const api = async body => {
    calls.push(body);
    if (body.action === "search") return { places: places[body.query] || [] };
    if (body.action === "route") return { route: { distanceMeters: 460000, durationSeconds: 20000, mode: "drive", geometry: [[body.from.lng, body.from.lat], [body.to.lng, body.to.lat]], steps: [{ instruction: "Head west", distanceMeters: 460000, alongMeters: 460000, name: "", type: "depart" }] } };
    return {};
  };
  return { calls, navigator: nav.createNavigator({ api, speak() {}, storage: null, language: "en" }) };
}

test("two named places: the best-known reading of each, unless that pair is too far apart to drive and another pair of the same names is not", async () => {
  const mexico = navigator({ "Mexico City": [MEXICO_CITY], Guadalajara: [GUADALAJARA_SPAIN, GUADALAJARA_NEARBY, GUADALAJARA_JALISCO] });
  const said = await mexico.navigator.handle("Give me directions from Mexico City to Guadalajara");
  assert.match(said, /^From Mexico City to Guadalajara:/);
  const route = mexico.calls.find(call => call.action === "route");
  assert.deepEqual([route.to.lat, route.to.lng], [GUADALAJARA_JALISCO.lat, GUADALAJARA_JALISCO.lng], "Mexico's Guadalajara, not Spain's");
  assert.ok(mexico.calls.filter(call => call.action === "search").every(call => call.count === 6), "up to six readings of each name are asked for");
  // two places that are really far apart and have no nearer reading are still drawn as asked (the road service says whether they can be driven)
  const far = navigator({ "Mexico City": [MEXICO_CITY], Lisbon: [{ label: "Lisbon", lat: 38.72, lng: -9.14 }] });
  await far.navigator.handle("Give me directions from Mexico City to Lisbon");
  assert.deepEqual(far.calls.find(call => call.action === "route").to, { lat: 38.72, lng: -9.14 });
  // a name with another reading far away does not change a pair that is already a drive: Dallas to Memphis stays in Tennessee
  const us = navigator({ Dallas: [DALLAS], Memphis: [MEMPHIS, MEMPHIS_EGYPT] });
  await us.navigator.handle("Give me directions from Dallas to Memphis");
  assert.deepEqual(us.calls.find(call => call.action === "route").to, { lat: MEMPHIS.lat, lng: MEMPHIS.lng });
});

function reply(payload, status = 200) { return { ok: status < 400, status, statusText: "", async json() { return payload; }, async text() { return JSON.stringify(payload); }, headers: { get: () => "application/json" } }; }

test("a road that is shorter than the straight line between its ends is no route: the road service snapped the places to the wrong country", async () => {
  const wrong = { code: "Ok", routes: [{ distance: 919000, duration: 38700, geometry: { coordinates: [[-6.5, 38.8], [-6.4, 38.9]] }, legs: [] }] };
  const urls = [];
  const service = createNavigationService({ env: {}, fetchImpl: async url => { urls.push(String(url)); return reply(wrong); } });
  const from = { lat: 19.43, lng: -99.13 }; const to = { lat: 40.74, lng: -2.51 };
  await assert.rejects(service.route({ from, to, mode: "drive", language: "en" }), error => error.code === "no_route" || /couldn't find a way/.test(error.message));
  // asked for a line to SHOW (a trip, not guidance), the flight line is drawn, not the wrong road
  const shown = await service.route({ from, to, mode: "drive", language: "en", allowStraightLine: true });
  assert.equal(shown.mode, "air"); assert.ok(shown.distanceMeters > 8000000);
});

test("a search can be asked for more readings of a name, and asks the same as before when it is not", async () => {
  const seen = [];
  const places = Array.from({ length: 8 }, (_, index) => ({ lat: String(10 + index), lon: String(20 + index), display_name: `Place ${index}`, name: `Place ${index}`, category: "place", importance: 0.9 - index / 100, address: {} }));
  const service = createNavigationService({ env: {}, fetchImpl: async url => { seen.push(new URL(String(url)).searchParams.get("limit")); return reply(places); } });
  assert.equal((await service.search({ query: "Placeville" })).length, 3);
  assert.equal((await service.search({ query: "Placeville", count: 6 })).length, 6);
  assert.deepEqual(seen, ["5", "10"]);
});

test("the backup place search keeps the state or country the person named, and does not turn a list of places into the first of them", async () => {
  const asked = [];
  const fetchImpl = async url => {
    const address = new URL(String(url)); asked.push(address.hostname);
    if (/photon/.test(address.hostname)) return reply({ features: [] });
    if (/geocoding-api/.test(address.hostname)) {
      const name = address.searchParams.get("name");
      return reply({ results: name === "Stockton" ? [{ name: "Stockton", admin1: "California", country: "United States", latitude: 37.96, longitude: -121.29 }] : name === "Mombasa" ? [{ name: "Mombasa", admin1: "Mombasa", country: "Kenya", latitude: -4.04, longitude: 39.67 }] : [] });
    }
    return reply([]);
  };
  const service = createNavigationService({ env: {}, fetchImpl, placeFallback: true });
  // a place and its state: found
  assert.equal((await service.search({ query: "Stockton, California" }))[0].lat, 37.96);
  assert.equal((await service.search({ query: "Mombasa, Kenya" }))[0].lat, -4.04);
  // a list, or a place with the wrong state: not found, so the page can offer the places one at a time
  assert.deepEqual(await service.search({ query: "Stockton, Cairo, or Mombasa" }), []);
  assert.deepEqual(await service.search({ query: "Stockton, Cairo and Mombasa" }), []);
  assert.deepEqual(await service.search({ query: "Stockton, Texas" }), []);
});
