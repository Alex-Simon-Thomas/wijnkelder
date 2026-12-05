// Where the app goes back to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIST, PLACE, listOf } from "../places.js";
import { NAV } from "../html.js";

test("a wine belongs to the list it was opened from; a list to itself", () => {
  assert.equal(listOf({ name: PLACE.wine, id: "a", from: LIST.finished }), LIST.finished);
  assert.equal(listOf({ name: PLACE.wine, id: "a", from: LIST.cellar }), LIST.cellar);
  assert.equal(listOf({ name: PLACE.finished }), LIST.finished);
  assert.equal(listOf({ name: PLACE.cellar }), LIST.cellar);
});

test("anything unknown belongs to the Kelder list", () => {
  assert.equal(listOf({ name: PLACE.wine, id: "a", from: "elders" }), LIST.cellar);
  assert.equal(listOf(undefined), LIST.cellar);
});

test("both lists are items of the bottom navigation, so a wine marks the list it came from", () => {
  const keys = NAV.map(([key]) => key);
  for (const list of Object.values(LIST)) assert.ok(keys.includes(list));
});
