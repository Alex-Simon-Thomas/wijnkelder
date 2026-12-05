// The Kelder list: stock, search, chips, nu drinken, the header counts and duplicates.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHIPS, normalize, isDrinkNow, drinkingWindowState, matchesSearch, visibleWines, cellarSummary, findDuplicate, wineTitle,
  googleSearchUrl,
} from "../cellar.js";

const YEAR = 2026;
const wine = (over) => ({
  id: over.id, producer: null, name: null, vintage: null, wineType: "red", grapes: [], region: null,
  country: null, stock: 1, drinkFrom: null, drinkTo: null, ...over,
});

const riscal = wine({ id: "1", producer: "Marqués de Riscal", name: "Reserva", vintage: 2019, grapes: ["tempranillo"], region: "Rioja", stock: 3, drinkFrom: 2023, drinkTo: 2030 });
const chablis = wine({ id: "2", producer: "William Fèvre", name: "Chablis 1er Cru", vintage: 2021, wineType: "white", grapes: ["chardonnay"], region: "Bourgogne", stock: 2, drinkFrom: 2027, drinkTo: 2032 });
const angel = wine({ id: "3", producer: "Château d'Esclans", name: "Whispering Angel", vintage: 2023, wineType: "rose", grapes: ["grenache", "cinsault"], region: "Côtes de Provence", stock: 1, drinkTo: 2025 });
const ruinart = wine({ id: "4", producer: "Ruinart", name: "Blanc de Blancs", vintage: "NV", wineType: "sparkling", grapes: ["chardonnay"], region: "Champagne", stock: 1 });
const finished = wine({ id: "5", producer: "Torres", name: "Sangre de Toro", wineType: "red", stock: 0, drinkFrom: 2024, drinkTo: 2027 });
const all = [riscal, chablis, angel, ruinart, finished];

const ids = (wines) => wines.map((w) => w.id);

test("only wines with voorraad above 0 are listed", () => {
  assert.deepEqual(ids(visibleWines(all, { year: YEAR })).sort(), ["1", "2", "3", "4"]);
  assert.deepEqual(visibleWines([wine({ id: "x", stock: -1 })], { year: YEAR }), []);
});

test("the list is sorted by producer, name and vintage", () => {
  assert.deepEqual(ids(visibleWines(all, { year: YEAR })), ["3", "1", "4", "2"]);
});

test("search looks in name, producer, grape and region, ignoring case and accents", () => {
  const find = (query) => ids(visibleWines(all, { query, year: YEAR })).sort();
  assert.deepEqual(find("reserva"), ["1"]);
  assert.deepEqual(find("MARQUES"), ["1"]);
  assert.deepEqual(find("chardonnay"), ["2", "4"]);
  assert.deepEqual(find("cotes de provence"), ["3"]);
  assert.deepEqual(find("cinsault"), ["3"]);
  assert.deepEqual(find(""), ["1", "2", "3", "4"]);
  assert.deepEqual(find("   "), ["1", "2", "3", "4"]);
  assert.deepEqual(find("barolo"), []);
});

test("every word of the search must match somewhere", () => {
  assert.equal(matchesSearch(chablis, "fevre chardonnay"), true);
  assert.equal(matchesSearch(chablis, "fevre tempranillo"), false);
});

test("search looks in the country and the gerechten too, but not in the notes", () => {
  const wine = { ...riscal, country: "Spanje", pairings: ["lamsbout", "manchego"], tastingNotes: "kers" };
  assert.equal(matchesSearch(wine, "spanje"), true);
  assert.equal(matchesSearch(wine, "lamsbout rioja"), true);
  assert.equal(matchesSearch(wine, "kers"), false);
});

test("the chips filter on type and on nu drinken", () => {
  const chip = (key) => ids(visibleWines(all, { chip: key, year: YEAR })).sort();
  assert.deepEqual(chip("all"), ["1", "2", "3", "4"]);
  assert.deepEqual(chip("red"), ["1"]);
  assert.deepEqual(chip("white"), ["2"]);
  assert.deepEqual(chip("rose"), ["3"]);
  assert.deepEqual(chip("sparkling"), ["4"]);
  assert.deepEqual(chip("dessert"), []);
  assert.deepEqual(chip("drinkNow"), ["1"]);
});

test("search and chip combine", () => {
  assert.deepEqual(ids(visibleWines(all, { query: "chardonnay", chip: "white", year: YEAR })), ["2"]);
});

test("the chips are the seven from the spec, in order", () => {
  assert.deepEqual(CHIPS.map((c) => c.label), ["Alles", "Rood", "Wit", "Rosé", "Bubbels", "Dessert", "Nu drinken"]);
});

test("nu drinken: inside the drinkvenster, its first and last year included", () => {
  const w = { drinkFrom: 2024, drinkTo: 2028 };
  assert.equal(isDrinkNow(w, 2023), false);
  assert.equal(isDrinkNow(w, 2024), true);
  assert.equal(isDrinkNow(w, 2028), true);
  assert.equal(isDrinkNow(w, 2029), false);
});

test("nu drinken with half a window, or none", () => {
  assert.equal(isDrinkNow({ drinkFrom: 2024, drinkTo: null }, 2026), true);
  assert.equal(isDrinkNow({ drinkFrom: 2027, drinkTo: null }, 2026), false);
  assert.equal(isDrinkNow({ drinkFrom: null, drinkTo: 2026 }, 2026), true);
  assert.equal(isDrinkNow({ drinkFrom: null, drinkTo: 2025 }, 2026), false);
  assert.equal(isDrinkNow({ drinkFrom: null, drinkTo: null }, 2026), false);
});

test("drinkingWindowState says early, now or late", () => {
  assert.equal(drinkingWindowState(riscal, YEAR), "now");
  assert.equal(drinkingWindowState(chablis, YEAR), "early");
  assert.equal(drinkingWindowState(angel, YEAR), "late");
  assert.equal(drinkingWindowState(ruinart, YEAR), null);
});

test("the header counts bottles in stock, and those of them nu op hun best", () => {
  assert.deepEqual(cellarSummary(all, YEAR), { bottles: 7, drinkNow: 3 });
  assert.deepEqual(cellarSummary([], YEAR), { bottles: 0, drinkNow: 0 });
  assert.deepEqual(cellarSummary([finished], YEAR), { bottles: 0, drinkNow: 0 });
});

test("a duplicate is the same producer, name and vintage, ignoring case, accents and spaces", () => {
  const typed = { producer: "  marques de RISCAL", name: "reserva ", vintage: 2019 };
  assert.equal(findDuplicate(all, typed), riscal);
  assert.equal(findDuplicate(all, { ...typed, vintage: 2020 }), null);
  assert.equal(findDuplicate(all, { ...typed, name: "Gran Reserva" }), null);
});

test("NV matches NV, and a finished wine still counts as a duplicate", () => {
  assert.equal(findDuplicate(all, { producer: "ruinart", name: "blanc de blancs", vintage: "nv" }), ruinart);
  assert.equal(findDuplicate(all, { producer: "Torres", name: "Sangre de Toro", vintage: null }), finished);
});

test("a wine is not its own duplicate", () => {
  assert.equal(findDuplicate(all, riscal), null);
});

test("the card title joins producer, name and vintage", () => {
  assert.equal(wineTitle(riscal), "Marqués de Riscal Reserva 2019");
  assert.equal(wineTitle(ruinart), "Ruinart Blanc de Blancs NV");
  assert.equal(wineTitle(wine({ name: "Huiswijn" })), "Huiswijn");
});

test("normalize drops accents, case and extra spaces", () => {
  assert.equal(normalize("  Côtes  du RHÔNE "), "cotes du rhone");
  assert.equal(normalize(null), "");
});

test("Zoek op Google searches for producer, name and vintage", () => {
  assert.equal(googleSearchUrl(riscal), "https://www.google.com/search?q=Marqu%C3%A9s%20de%20Riscal%20Reserva%202019");
});
