// Overzicht: the kelder in bars (Je kelder), the Kelder list filtered on a bar, and two people's
// scores side by side (Jullie scores).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cellarBars, matchesFilter, visibleWines, filterFromBar } from "../cellar.js";
import { scoreComparison } from "../tasting.js";

const YEAR = 2026;
const wine = (id, over) => ({
  id, producer: null, name: `Wijn ${id}`, vintage: null, wineType: "red", grapes: [], region: null,
  country: null, stock: 1, drinkFrom: null, drinkTo: null, ...over,
});
const short = (bars) => bars.map((b) => [b.label, b.count]);

test("bars count bottles in stock, not wines, and leave finished wines out", () => {
  const wines = [
    wine("1", { region: "Anjou", stock: 3 }),
    wine("2", { region: "Anjou", stock: 2 }),
    wine("3", { region: "Saumur", stock: 6 }),
    wine("4", { region: "Chinon", stock: 0 }),
  ];
  assert.deepEqual(short(cellarBars(wines, "region")), [["Saumur", 6], ["Anjou", 5]]);
});

test("a region is one bar whatever its case or accents, under the spelling seen first", () => {
  const wines = [wine("1", { region: "Côtes du Rhône" }), wine("2", { region: "cotes du rhone", stock: 2 })];
  assert.deepEqual(short(cellarBars(wines, "region")), [["Côtes du Rhône", 3]]);
});

test("the top six by bottles, then one bar overig with the rest", () => {
  const wines = ["A", "B", "C", "D", "E", "F", "G", "H"].map((r, i) => wine(String(i), { region: r, stock: 9 - i }));
  const bars = cellarBars(wines, "region");
  assert.deepEqual(short(bars), [["A", 9], ["B", 8], ["C", 7], ["D", 6], ["E", 5], ["F", 4], ["overig", 5]]);
  assert.equal(bars.at(-1).other, true);
});

test("equal counts go by name, and wines without the value have no bar", () => {
  const wines = [wine("1", { region: "Saumur" }), wine("2", { region: "Anjou" }), wine("3", { region: null })];
  assert.deepEqual(short(cellarBars(wines, "region")), [["Anjou", 1], ["Saumur", 1]]);
});

test("a wine with two grapes counts its bottles under each, with the grape's first letter up", () => {
  const wines = [wine("1", { grapes: ["grenache", "syrah"], stock: 2 }), wine("2", { grapes: ["Syrah"] })];
  assert.deepEqual(short(cellarBars(wines, "grapes")), [["Syrah", 3], ["Grenache", 2]]);
});

test("type bars come in the chips' order, with the type for its bottle colour", () => {
  const wines = [wine("1", { wineType: "white", stock: 4 }), wine("2", { wineType: "red" }), wine("3", { wineType: "sparkling" })];
  const bars = cellarBars(wines, "wineType");
  assert.deepEqual(short(bars), [["Rood", 1], ["Wit", 4], ["Bubbels", 1]]);
  assert.deepEqual(bars.map((b) => b.wineType), ["red", "white", "sparkling"]);
});

test("jaargang bars go in year order, with NV apart at the end", () => {
  const wines = [
    wine("1", { vintage: 2021, stock: 2 }), wine("2", { vintage: "NV" }), wine("3", { vintage: 2018 }),
    wine("4", { vintage: 2021 }), wine("5", { vintage: null }),
  ];
  const bars = cellarBars(wines, "vintage");
  assert.deepEqual(short(bars), [["2018", 1], ["2021", 3], ["NV", 1]]);
  assert.equal(bars.at(-1).apart, true);
});

test("jaargang: the six years with the most bottles, in year order, the rest overig after NV", () => {
  const years = [2010, 2012, 2014, 2016, 2018, 2020, 2022, 2024];
  const wines = years.map((y, i) => wine(String(i), { vintage: y, stock: i < 2 ? 1 : 3 }));
  wines.push(wine("nv", { vintage: "NV", stock: 2 }));
  assert.deepEqual(short(cellarBars(wines, "vintage")),
    [["2014", 3], ["2016", 3], ["2018", 3], ["2020", 3], ["2022", 3], ["2024", 3], ["NV", 2], ["overig", 2]]);
});

test("a bar's filter lists the wines counted in it, overig too", () => {
  const wines = ["A", "B", "C", "D", "E", "F", "G"].map((r, i) => wine(String(i), { region: r, stock: 9 - i }));
  wines.push(wine("a2", { region: "a" }), wine("none", { region: null }));
  const bars = cellarBars(wines, "region");
  const listed = (bar) => wines.filter((w) => matchesFilter(w, filterFromBar("region", bar))).map((w) => w.id);
  assert.deepEqual(listed(bars[0]), ["0", "a2"]);
  assert.deepEqual(listed(bars.at(-1)), ["6"]);
  assert.equal(filterFromBar("region", bars[0]).label, "A");
  assert.equal(filterFromBar("region", bars.at(-1)).label, "Overige regio's");
});

test("the NV bar filters on wines without a vintage year", () => {
  const wines = [wine("1", { vintage: "NV" }), wine("2", { vintage: 2020 })];
  const nv = cellarBars(wines, "vintage").find((b) => b.label === "NV");
  assert.deepEqual(wines.filter((w) => matchesFilter(w, filterFromBar("vintage", nv))).map((w) => w.id), ["1"]);
});

test("the list's filter combines with search and the type chips; no filter lets everything through", () => {
  const wines = [
    wine("1", { region: "Anjou", wineType: "white", producer: "Bablut" }),
    wine("2", { region: "Anjou", wineType: "red", producer: "Bablut" }),
    wine("3", { region: "Saumur", wineType: "white", producer: "Bablut" }),
  ];
  const anjou = filterFromBar("region", cellarBars(wines, "region")[0]);
  const ids = (view) => visibleWines(wines, { year: YEAR, ...view }).map((w) => w.id);
  assert.deepEqual(ids({ filter: anjou }), ["1", "2"]);
  assert.deepEqual(ids({ filter: anjou, chip: "white" }), ["1"]);
  assert.deepEqual(ids({ filter: anjou, query: "wijn 2" }), ["2"]);
  assert.deepEqual(ids({ filter: null }), ["1", "2", "3"]);
});

// ---- Jullie scores ----

const ME = "alex@example.com";
const SANNE = "sanne@example.com";
const GUEST = "guest@example.com";
const score = (wineId, person, stars) => ({ wineId, person, stars, note: "", date: "2026-12-01" });
const titled = (id, name, stock = 1) => wine(id, { name, stock });

test("no one else scored a wine you scored: no comparison", () => {
  const wines = [titled("1", "Clos du Pin")];
  assert.equal(scoreComparison([score("1", ME, 5)], wines, ME), null);
  assert.equal(scoreComparison([score("1", ME, 5), score("2", SANNE, 4)], wines, ME), null);
  assert.equal(scoreComparison([score("1", SANNE, 4)], wines, ""), null);
});

test("you are put next to the person with the most wines you both scored", () => {
  const wines = ["1", "2", "3"].map((id) => titled(id, `Wijn ${id}`));
  const scores = [
    score("1", ME, 4), score("2", ME, 3), score("3", ME, 5),
    score("1", GUEST, 4),
    score("1", "Sanne@Example.com", 2), score("2", SANNE, 3),
  ];
  const result = scoreComparison(scores, wines, "ALEX@example.com");
  assert.equal(result.other, "sanne@example.com");
  assert.equal(result.rows.length, 2);
});

test("every wine you both scored, finished ones too, the biggest difference first, then by title", () => {
  const wines = [titled("1", "Clos du Pin", 0), titled("2", "Bulle Royal"), titled("3", "La Chapinière"), titled("4", "Anjou Blanc")];
  const scores = [
    score("1", ME, 5), score("1", SANNE, 5),
    score("2", ME, 4), score("2", SANNE, 2),
    score("3", ME, 3), score("3", SANNE, 5),
    score("4", ME, 4), score("4", SANNE, 4),
  ];
  const { rows } = scoreComparison(scores, wines, ME);
  assert.deepEqual(rows.map((r) => [r.wine.name, r.mine, r.theirs]),
    [["Bulle Royal", 4, 2], ["La Chapinière", 3, 5], ["Anjou Blanc", 4, 4], ["Clos du Pin", 5, 5]]);
});

test("Allebei dol op: both 4 stars or more, the highest together first, up to three", () => {
  const wines = ["1", "2", "3", "4", "5"].map((id) => titled(id, `Wijn ${id}`));
  const scores = [["1", 4, 4], ["2", 5, 5], ["3", 5, 4], ["4", 4, 5], ["5", 3, 5]]
    .flatMap(([id, a, b]) => [score(id, ME, a), score(id, SANNE, b)]);
  const { favourites } = scoreComparison(scores, wines, ME);
  assert.deepEqual(favourites.map((r) => r.wine.id), ["2", "3", "4"]);
});

test("Meest oneens: two stars or more apart, the biggest first, up to three", () => {
  const wines = ["1", "2", "3", "4", "5"].map((id) => titled(id, `Wijn ${id}`));
  const scores = [["1", 1, 5], ["2", 4, 2], ["3", 5, 2], ["4", 2, 4], ["5", 4, 3]]
    .flatMap(([id, a, b]) => [score(id, ME, a), score(id, SANNE, b)]);
  const { disagreements } = scoreComparison(scores, wines, ME);
  assert.deepEqual(disagreements.map((r) => r.wine.id), ["1", "3", "2"]);
});

test("scores without stars, and scores of wines no longer in the kelder, are left out", () => {
  const wines = [titled("1", "Clos du Pin")];
  const scores = [score("1", ME, 4), score("1", SANNE, null), score("9", ME, 5), score("9", SANNE, 5)];
  assert.equal(scoreComparison(scores, wines, ME), null);
});
