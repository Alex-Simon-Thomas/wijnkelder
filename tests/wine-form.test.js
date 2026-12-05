// The Toevoegen form: typed text to a wine, with Dutch errors.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  wineFromForm, wineToForm, changedFields, FORM_FIELDS, editPlan, withEnriched, enrichedLine,
} from "../wine-form.js";
import { WINE_COLUMNS, HEADERS, TABS, wineToRow } from "../sheets.js";
import { cellarFromValues } from "../tasting.js";

const YEAR = 2026;
const typed = {
  producer: " Marqués de Riscal ", name: "Reserva", vintage: "2019", wineType: "red",
  grapes: "tempranillo, graciano;", country: "Spanje", region: "Rioja", stock: "3", price: "14,99",
  shop: "AH", occasion: "", drinkFrom: "2023", drinkTo: "2030", description: "Klassieke Rioja.",
  tastingNotes: "Kers, vanille.", pairings: "lamsbout; chorizo",
};

test("a fully typed form becomes a wine", () => {
  const { wine, errors } = wineFromForm(typed, { year: YEAR });
  assert.deepEqual(errors, {});
  assert.deepEqual(wine, {
    producer: "Marqués de Riscal", name: "Reserva", vintage: 2019, wineType: "red",
    grapes: ["tempranillo", "graciano"], country: "Spanje", region: "Rioja", stock: 3, price: 14.99,
    shop: "AH", occasion: null, drinkFrom: 2023, drinkTo: 2030, description: "Klassieke Rioja.",
    tastingNotes: "Kers, vanille.", pairings: ["lamsbout", "chorizo"],
  });
});

test("the form has a field for every wine column except id and added", () => {
  const columns = WINE_COLUMNS.map((c) => c.key).filter((k) => !["id", "added"].includes(k));
  assert.deepEqual([...FORM_FIELDS].sort(), columns.sort());
});

test("voorraad defaults to 1, and NV is a vintage", () => {
  const { wine, errors } = wineFromForm({ name: "Brut", wineType: "sparkling", vintage: "nv" }, { year: YEAR });
  assert.deepEqual(errors, {});
  assert.equal(wine.stock, 1);
  assert.equal(wine.vintage, "NV");
  assert.equal(wine.price, null);
  assert.deepEqual(wine.grapes, []);
});

test("a name or producer and a type are needed", () => {
  const { errors } = wineFromForm({}, { year: YEAR });
  assert.ok(errors.name);
  assert.ok(errors.wineType);
  assert.deepEqual(wineFromForm({ producer: "Ruinart", wineType: "sparkling" }, { year: YEAR }).errors, {});
});

test("an unknown type is refused", () => {
  assert.ok(wineFromForm({ name: "X", wineType: "orange" }, { year: YEAR }).errors.wineType);
});

test("bad numbers get a Dutch message per field", () => {
  const { errors } = wineFromForm(
    { name: "X", wineType: "red", vintage: "19", stock: "0", price: "veel", drinkFrom: "2030", drinkTo: "2025" },
    { year: YEAR },
  );
  assert.deepEqual(Object.keys(errors).sort(), ["drinkTo", "price", "stock", "vintage"]);
  assert.match(errors.vintage, /NV/);
});

test("a vintage after next year is refused, next year is fine", () => {
  assert.ok(wineFromForm({ name: "X", wineType: "red", vintage: "2028" }, { year: YEAR }).errors.vintage);
  assert.equal(wineFromForm({ name: "X", wineType: "red", vintage: "2027" }, { year: YEAR }).wine.vintage, 2027);
});

test("a price takes a comma or a point, rounded to cents", () => {
  assert.equal(wineFromForm({ name: "X", wineType: "red", price: "12.5" }, { year: YEAR }).wine.price, 12.5);
  assert.equal(wineFromForm({ name: "X", wineType: "red", price: "9,999" }, { year: YEAR }).wine.price, 10);
});

test("Bewerken fills the form from a wine, and an untouched form changes nothing", () => {
  const { wine } = wineFromForm(typed, { year: YEAR });
  const values = wineToForm(wine);
  assert.equal(values.grapes, "tempranillo, graciano");
  assert.equal(values.price, "14,99");
  assert.equal(values.occasion, "");
  const again = wineFromForm(values, { year: YEAR }).wine;
  assert.deepEqual(changedFields(wine, again), []);
  assert.deepEqual(changedFields(wine, { ...again, stock: 5, grapes: ["tempranillo"] }), ["grapes", "stock"]);
});

test("Bewerken allows voorraad 0 for a gedronken wine; Toevoegen doesn't", () => {
  assert.equal(wineFromForm({ ...typed, stock: "0" }, { year: YEAR, minStock: 0 }).wine.stock, 0);
  assert.ok(wineFromForm({ ...typed, stock: "0" }, { year: YEAR }).errors.stock);
});

// ---- Bewerken ----

const stored = { id: "w", producer: "Domaine", name: "Rood", vintage: 2020, wineType: "red", grapes: [], pairings: [], stock: 3 };
const latestWith = (header, w = stored) => cellarFromValues({ [TABS.wines]: [header, wineToRow(w, header)] }, { [TABS.wines]: 11 });
const before = wineFromForm(wineToForm(stored), { year: YEAR, minStock: 0 }).wine;
const edited = (change) => wineFromForm({ ...wineToForm(stored), ...change }, { year: YEAR, minStock: 0 }).wine;
const cellsOf = (requests) => requests.map((r) => [r.updateCells.range.startColumnIndex, r.updateCells.rows[0].values[0].userEnteredValue]);

test("Bewerken writes only the changed field, onto the wine's row in the latest read", () => {
  const header = HEADERS[TABS.wines];
  const plan = editPlan(latestWith(header), { id: "w", before, wine: edited({ region: "Rioja" }) });
  assert.deepEqual(cellsOf(plan.requests), [[header.indexOf("regio"), { stringValue: "Rioja" }]]);
  assert.equal(plan.requests[0].updateCells.range.startRowIndex, 1);
  assert.equal(plan.message, "Wijzigingen opgeslagen.");
  assert.equal(plan.wrote, true);
});

test("Bewerken without a change writes nothing", () => {
  const plan = editPlan(latestWith(HEADERS[TABS.wines]), { id: "w", before, wine: before });
  assert.deepEqual(plan, { requests: [], message: "Niets veranderd.", wrote: false });
});

test("a changed field without a column in the sheet is named, the rest is saved", () => {
  const header = HEADERS[TABS.wines].filter((h) => h !== "winkel" && h !== "regio");
  const plan = editPlan(latestWith(header), { id: "w", before, wine: edited({ shop: "AH", region: "Rioja", country: "Spanje" }) });
  assert.equal(plan.requests.length, 1);
  assert.equal(plan.message, "Wijzigingen opgeslagen. Niet opgeslagen: regio, winkel (de kolom ontbreekt in je sheet).");
  const onlyLost = editPlan(latestWith(header), { id: "w", before, wine: edited({ shop: "AH" }) });
  assert.deepEqual(onlyLost, { requests: [], message: "Niet opgeslagen: winkel (de kolom ontbreekt in je sheet).", wrote: false });
});

test("Bewerken of a wine that is gone from the sheet has no plan", () => {
  assert.equal(editPlan(latestWith(HEADERS[TABS.wines]), { id: "elders", before, wine: before }), null);
});

// ---- Aanvullen ----

test("Aanvullen fills the form, keeps what was typed where Gemini has nothing, and clears its own old answer", () => {
  const typed = { producer: "Riscal", name: "oud antwoord", region: "zelf getypt", grapes: "" };
  const previous = { name: "oud antwoord", region: "eerder aangevuld", grapes: "garnacha" };
  const merged = withEnriched(typed, previous, { producer: "Marqués de Riscal", country: "Spanje" });
  assert.deepEqual(merged, { producer: "Marqués de Riscal", name: "", region: "zelf getypt", grapes: "", country: "Spanje" });
});

test("the line after Aanvullen names what Gemini could not fill in", () => {
  const all = ["producer", "name", "vintage", "wineType", "grapes", "country", "region", "description", "tastingNotes", "pairings", "drinkTo"];
  assert.equal(enrichedLine(all), "Aangevuld door Gemini. Controleer de velden voor je opslaat.");
  assert.equal(enrichedLine(["name", "wineType"]),
    "Aangevuld door Gemini. Controleer de velden voor je opslaat. Niet ingevuld: producent, jaargang, druiven, land, regio, beschrijving, proefnotities, gerechten, drinkvenster.");
});
