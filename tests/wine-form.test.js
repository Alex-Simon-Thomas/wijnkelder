// The Toevoegen form: typed text to a wine, with Dutch errors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { wineFromForm, wineToForm, changedFields, FORM_FIELDS } from "../wine-form.js";
import { WINE_COLUMNS } from "../sheets.js";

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
