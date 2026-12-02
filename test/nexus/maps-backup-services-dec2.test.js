"use strict";
// 2 December 2026: on the live server every route failed because the main free place search did not answer there. A second free place search (Photon) and a second road service are asked before giving up.
const test = require("node:test");
const assert = require("node:assert/strict");
const maps = require("../../server/providers/googleMapsProvider");

const json = (body, status = 200) => ({ ok: status < 400, status, statusText: status < 400 ? "OK" : "Forbidden", text: async () => JSON.stringify(body) });
const feature = (name, key, value, lon, lat, extra = {}) => ({ type: "Feature", properties: { osm_key: key, osm_value: value, name, ...extra }, geometry: { type: "Point", coordinates: [lon, lat] } });
const PHOTON = {
  // invented points, not real places' coordinates
  "Alpha Town": [feature("Alpha Town", "boundary", "administrative", 10, 20, { country: "Testland" }), feature("Alpha Town", "place", "city", 11, 21, { state: "North", country: "Testland" })],
  "Beta Village": [feature("Beta Village", "place", "village", 12, 22, { state: "North", country: "Testland" })],
  "Nowhere Place": []
};

function fakeWeb({ nominatimStatus = 403, osrmStatus = 200, backupRoad = true, seen = [] } = {}) {
  return async (url) => {
    const u = new URL(String(url));
    seen.push(u.hostname);
    if (u.hostname === "nominatim.openstreetmap.org") return json({ error: { message: "Access blocked" } }, nominatimStatus);
    if (u.hostname === "photon.komoot.io") return json({ type: "FeatureCollection", features: PHOTON[u.searchParams.get("q")] || [] });
    if (u.hostname === "router.project-osrm.org") return osrmStatus === 200 ? json({ routes: [{ distance: 12345, duration: 678, geometry: { coordinates: [[11, 21], [12, 22]] } }] }) : json({ message: "busy" }, osrmStatus);
    if (u.hostname === "routing.openstreetmap.de" && backupRoad) return json({ routes: [{ distance: 23456, duration: 789, geometry: { coordinates: [[11, 21], [12, 22]] } }] });
    return json({ message: "unexpected" }, 500);
  };
}

test("a place is found by the backup search when the main one refuses, and the city beats the region of the same name", async () => {
  const seen = [];
  const place = await maps.geocodeLocation("Alpha Town", fakeWeb({ seen }), {});
  assert.deepEqual([place.lat, place.lon], [21, 11]);
  assert.equal(place.label, "Alpha Town, North, Testland");
  assert.ok(seen.includes("nominatim.openstreetmap.org") && seen.includes("photon.komoot.io"));
});

test("a place neither search finds is said to be not found", async () => {
  await assert.rejects(maps.geocodeLocation("Nowhere Place", fakeWeb(), {}), /location-not-found:Nowhere Place/);
});

test("a route is computed when the main place search refuses the server", async () => {
  const result = await maps.route({ origin: "Alpha Town", destination: "Beta Village" }, { NEXUS_MAPS_FETCH_IMPL: fakeWeb() });
  assert.equal(result.body.status, "completed");
  assert.equal(result.body.data.distanceMeters, 12345);
  assert.equal(result.body.data.originLat, 21);
});

test("the backup road service is asked when the main one does not answer", async () => {
  const seen = [];
  const result = await maps.route({ origin: "Alpha Town", destination: "Beta Village" }, { NEXUS_MAPS_FETCH_IMPL: fakeWeb({ osrmStatus: 503, seen }) });
  assert.equal(result.body.status, "completed");
  assert.equal(result.body.data.distanceMeters, 23456);
  assert.ok(seen.includes("routing.openstreetmap.de"));
});

test("when every service fails the person is told the map service did not answer", async () => {
  const result = await maps.route({ origin: "Alpha Town", destination: "Beta Village" }, { NEXUS_MAPS_FETCH_IMPL: async () => json({ message: "down" }, 503) });
  assert.match(result.body.message || result.body.error || JSON.stringify(result.body), /did not answer/);
});
