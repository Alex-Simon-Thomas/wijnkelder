// The sheets module turns kelder rows into wines and back, without Google.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HEADERS, TABS, WINE_COLUMNS, SCHEMA_VERSION, CELLAR_TITLE,
  wineFromRow, wineToRow, rowsToWines, bottleCount, columnLetter, cellRange, newCellarRequest, missingTabs, settingsFromRows, newWineId,
} from "../sheets.js";

const header = HEADERS[TABS.wines];

const riscal = {
  id: "w-1", producer: "Marqués de Riscal", name: "Reserva", vintage: 2019, wineType: "red",
  grapes: ["tempranillo", "graciano"], country: "Spanje", region: "Rioja", stock: 3,
  description: "Klassieke Rioja.", tastingNotes: "Kers, vanille.", pairings: ["lamsbout", "chorizo"],
  drinkFrom: 2023, drinkTo: 2030, price: 14.99, shop: "AH", occasion: null, added: "2026-12-05",
};

test("a wine survives the trip to a row and back", () => {
  assert.deepEqual(wineFromRow(wineToRow(riscal)), riscal);
});

test("rows show Dutch type words and lists joined with semicolons", () => {
  const row = wineToRow(riscal);
  assert.equal(row[header.indexOf("type")], "rood");
  assert.equal(row[header.indexOf("druiven")], "tempranillo; graciano");
  assert.equal(row[header.indexOf("cadeau of gelegenheid")], "");
});

test("columns are found by header, so a reordered sheet still reads right", () => {
  const shuffled = [...header].reverse();
  const row = wineToRow(riscal, shuffled);
  assert.deepEqual(wineFromRow(row, shuffled), riscal);
});

test("header matching ignores case and spaces, and unknown columns are left empty", () => {
  const custom = ["  ID ", "Naam", "mijn eigen kolom"];
  assert.deepEqual(wineToRow(riscal, custom), ["w-1", "Reserva", ""]);
  const wine = wineFromRow(["w-1", "Reserva", "iets"], custom);
  assert.equal(wine.name, "Reserva");
  assert.equal(wine.producer, null);
});

test("values typed by hand in the sheet are read sensibly", () => {
  const row = header.map(() => "");
  row[header.indexOf("id")] = "w-2";
  row[header.indexOf("jaargang")] = "2021";
  row[header.indexOf("prijs")] = "12,50";
  row[header.indexOf("type")] = " Rosé ";
  row[header.indexOf("voorraad")] = "";
  row[header.indexOf("druiven")] = "grenache;  cinsault ;";
  const wine = wineFromRow(row);
  assert.equal(wine.vintage, 2021);
  assert.equal(wine.price, 12.5);
  assert.equal(wine.wineType, "rose");
  assert.equal(wine.stock, 0);
  assert.deepEqual(wine.grapes, ["grenache", "cinsault"]);
});

test("an unknown type or a non-number reads as empty", () => {
  const row = header.map(() => "");
  row[header.indexOf("type")] = "oranje";
  row[header.indexOf("jaargang")] = "oud";
  const wine = wineFromRow(row);
  assert.equal(wine.wineType, null);
  assert.equal(wine.vintage, null);
});

test("NV is a vintage, kept as NV in the sheet", () => {
  const row = header.map(() => "");
  row[header.indexOf("jaargang")] = " nv ";
  assert.equal(wineFromRow(row).vintage, "NV");
  assert.equal(wineToRow({ ...riscal, vintage: "NV" })[header.indexOf("jaargang")], "NV");
});

test("columnLetter counts like the sheet: A to Z, then AA", () => {
  assert.deepEqual([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnLetter), ["A", "B", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
});

test("cellRange finds a field's column by header, or none", () => {
  assert.equal(cellRange(header, "id", 5), "'Wijnen'!A5");
  assert.equal(cellRange(header, "stock", 2), `'Wijnen'!${columnLetter(header.indexOf("voorraad"))}2`);
  assert.equal(cellRange(["naam", " Voorraad "], "stock", 3), "'Wijnen'!B3");
  assert.equal(cellRange(["naam"], "id", 3), null);
});

test("a wine without an id is never written", () => {
  assert.throws(() => wineToRow({ ...riscal, id: null }));
});

test("rowsToWines skips empty rows and remembers each wine's sheet row", () => {
  const values = [header, wineToRow(riscal), [], ["", "  "], wineToRow({ ...riscal, id: "w-3" })];
  const wines = rowsToWines(values);
  assert.deepEqual(wines.map((w) => [w.id, w.row]), [["w-1", 2], ["w-3", 5]]);
});

test("a row typed in by hand gets a new id, flagged so it is written back", () => {
  const row = header.map(() => "");
  row[header.indexOf("naam")] = "Huiswijn";
  const [wine] = rowsToWines([header, row]);
  assert.ok(wine.id);
  assert.equal(wine.idIsNew, true);
  assert.equal(rowsToWines([header, wineToRow(riscal)])[0].idIsNew, undefined);
});

test("rowsToWines of an empty or header-only tab is an empty kelder", () => {
  assert.deepEqual(rowsToWines(undefined), []);
  assert.deepEqual(rowsToWines([header]), []);
});

test("new wine ids are unique", () => {
  assert.notEqual(newWineId(), newWineId());
});

test("bottleCount adds up the voorraad", () => {
  assert.equal(bottleCount([]), 0);
  assert.equal(bottleCount([{ stock: 3 }, { stock: 0 }, { stock: 2 }]), 5);
});

test("a new kelder is called Wijnkelder and has the four tabs with header rows", () => {
  const body = newCellarRequest();
  assert.equal(body.properties.title, CELLAR_TITLE);
  assert.deepEqual(body.sheets.map((s) => s.properties.title), ["Wijnen", "Scores", "Geopend", "Instellingen"]);
  for (const sheet of body.sheets) {
    const first = sheet.data[0].rowData[0].values.map((v) => v.userEnteredValue.stringValue);
    assert.deepEqual(first, HEADERS[sheet.properties.title]);
    assert.equal(sheet.properties.gridProperties.frozenRowCount, 1);
  }
  assert.equal(HEADERS[TABS.wines].length, WINE_COLUMNS.length);
});

test("a new kelder records its version in Instellingen", () => {
  const settings = newCellarRequest().sheets.find((s) => s.properties.title === TABS.settings);
  const values = settings.data[0].rowData.map((r) => r.values.map((v) => Object.values(v.userEnteredValue)[0]));
  assert.deepEqual(settingsFromRows(values), { versie: SCHEMA_VERSION });
});

test("missingTabs names the tabs a spreadsheet lacks", () => {
  const all = { sheets: Object.values(TABS).map((title) => ({ properties: { title } })) };
  assert.deepEqual(missingTabs(all), []);
  assert.deepEqual(missingTabs({ sheets: [{ properties: { title: "Wijnen" } }] }), ["Scores", "Geopend", "Instellingen"]);
  assert.deepEqual(missingTabs({}), Object.values(TABS));
});
