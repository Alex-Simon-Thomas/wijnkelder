// The Startkaart: which first steps are done, and when the card shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { START_STEPS, startSteps, hasPartner, showsStartCard } from "../start-card.js";

const ME = "Alex@example.com";
const empty = () => ({ wines: [], scores: [], opened: [], people: new Map() });
const doneKeys = (steps) => steps.filter((s) => s.done).map((s) => s.key);

test("the four steps, in order, and every open one has a way to do it", () => {
  assert.deepEqual(START_STEPS.map((s) => s.label),
    ["Kelder gemaakt", "Voeg je eerste wijn toe", "Stel Gemini in", "Nodig je partner uit"]);
  assert.ok(START_STEPS.slice(1).every((s) => s.action));
});

test("a new kelder has only Kelder gemaakt done", () => {
  assert.deepEqual(doneKeys(startSteps(empty(), { me: ME, hasKey: false })), ["cellar"]);
});

test("any wine counts as the first wine, a finished one too", () => {
  const cellar = { ...empty(), wines: [{ id: "a", stock: 0 }] };
  assert.deepEqual(doneKeys(startSteps(cellar, { me: ME, hasKey: false })), ["cellar", "wine"]);
});

test("Gemini is done once the household has a key", () => {
  assert.ok(doneKeys(startSteps(empty(), { me: ME, hasKey: true })).includes("gemini"));
});

test("the partner counts once another email is in Scores, Geopend or a naam row", () => {
  assert.equal(hasPartner({ scores: [{ person: "sanne@example.com" }] }, ME), true);
  assert.equal(hasPartner({ opened: [{ person: "sanne@example.com" }] }, ME), true);
  assert.equal(hasPartner({ people: new Map([["sanne@example.com", "Sanne"]]) }, ME), true);
});

test("your own email, in any case, is not a partner", () => {
  const cellar = {
    scores: [{ person: "alex@example.com" }],
    opened: [{ person: "ALEX@EXAMPLE.COM" }],
    people: new Map([["alex@example.com", "Alex"]]),
  };
  assert.equal(hasPartner(cellar, ME), false);
  assert.equal(hasPartner({ scores: [{ person: "" }] }, ME), false);
});

test("a kelder like Alex's has only the partner step open", () => {
  const cellar = { ...empty(), wines: [{ id: "a", stock: 3 }], scores: [{ person: "alex@example.com" }] };
  const steps = startSteps(cellar, { me: ME, hasKey: true });
  assert.deepEqual(steps.filter((s) => !s.done).map((s) => s.key), ["partner"]);
  assert.equal(showsStartCard(steps, { offline: false, hidden: false }), true);
});

test("the card is gone when every step is done, when hidden, and on the stored offline copy", () => {
  const open = startSteps(empty(), { me: ME, hasKey: false });
  const allDone = open.map((s) => ({ ...s, done: true }));
  assert.equal(showsStartCard(open, { offline: false, hidden: false }), true);
  assert.equal(showsStartCard(allDone, { offline: false, hidden: false }), false);
  assert.equal(showsStartCard(open, { offline: false, hidden: true }), false);
  assert.equal(showsStartCard(open, { offline: true, hidden: false }), false);
});
