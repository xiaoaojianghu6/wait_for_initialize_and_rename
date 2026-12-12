import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildExplorePlaces, resolveExplorePlace } from "./places";

const source = JSON.parse(readFileSync(new URL("../../../campus/places.json", import.meta.url), "utf8"));
const fc = { type: "FeatureCollection", features: source.map((p: Record<string, unknown>) => ({
  type: "Feature", properties: p, geometry: { type: "Point", coordinates: [p.lng, p.lat] },
})) };

test("exploration destinations bind the actual seven featured destinations, never prototype coordinates", () => {
  const before = structuredClone(fc);
  const places = buildExplorePlaces(fc);
  assert.equal(places.length, source.length);
  for (const id of ["library", "museum", "west12", "east9", "field", "gym", "southgate"]) assert.ok(places.some(p => p.id === id));
  for (const id of ["park", "wutong", "lake", "mountain"]) assert.equal(places.some(p => p.id === id), false);
  const east9 = places.find(p => p.id === "east9")!;
  const original = source.find((p: Record<string, unknown>) => p.dupOfBuilding === "way/1023544717");
  assert.deepEqual(east9.coordinates, [original.lng, original.lat]);
  assert.notDeepEqual(east9.coordinates, east9.displayCoordinates);
  assert.equal(east9.buildingId, "way/1023544717");
  assert.deepEqual(fc, before);
});

test("changing transient place numbers does not change exploration entity IDs", () => {
  const renumbered = structuredClone(fc);
  renumbered.features.forEach((f: { properties: Record<string, unknown> }, i: number) => { f.properties.id = i + 10000; });
  assert.deepEqual(buildExplorePlaces(renumbered).map(p => p.id), buildExplorePlaces(fc).map(p => p.id));
});

test("all original points retain their own navigation destination even with repeated building associations", () => {
  const places = buildExplorePlaces(fc);
  for (const original of source) {
    const place = resolveExplorePlace({ id: original.id, name: original.name, lng: original.lng, lat: original.lat }, places);
    assert.ok(place, original.name);
    assert.deepEqual(place.coordinates, [original.lng, original.lat], `${original.id} must not borrow another destination`);
  }
  const split = places.filter(p => p.buildingId?.match(/^(way|relation|node)\/\d+\/\d+$/));
  assert.ok(split.length >= 8, "local split OSM IDs remain available");
});

test("source order cannot move a persisted exploration entity to a different place", () => {
  const original = buildExplorePlaces(fc).map(p => [p.id, p.name, p.coordinates]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const reversed = buildExplorePlaces({ ...fc, features: [...fc.features].reverse() })
    .map(p => [p.id, p.name, p.coordinates]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  assert.deepEqual(reversed, original);
});

test("legacy map clicks resolve stable buildings, numeric businesses and nearby names safely", () => {
  const places = buildExplorePlaces(fc);
  const library = places.find(p => p.id === "library")!;
  for (const id of [library.id, library.buildingId, library.sourcePlaceId]) {
    assert.equal(resolveExplorePlace({ id, name: library.name, lng: library.coordinates[0], lat: library.coordinates[1] }, places)?.id, "library");
  }
  assert.equal(resolveExplorePlace({ name: library.name, lng: 0, lat: 0 }, places), undefined);
});

test("malformed and unnamed point records are omitted without inventing destinations", () => {
  assert.deepEqual(buildExplorePlaces(null), []);
  assert.deepEqual(buildExplorePlaces({ features: [null, {}, { properties: { name: "bad" }, geometry: { type: "Point", coordinates: [NaN, 30] } }] }), []);
});
