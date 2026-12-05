// The sheets module turns kelder rows into wines and back, without Google.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HEADERS, TABS, WINE_COLUMNS, SCHEMA_VERSION, CELLAR_TITLE,
  wineFromRow, wineToRow, rowsToWines, hasWineColumn, newWineRequests, newCellarRequest, missingTabs, settingsFromRows, settingRowsFromValues, settingRequest, newWineId,
  scoresFromRows, openedFromRows, recordToRow, wineCellRequest, setCellRequest, OPENED_COLUMNS,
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

test("hasWineColumn finds a field's column by header, or none", () => {
  assert.equal(hasWineColumn(header, "id"), true);
  assert.equal(hasWineColumn(["naam", " Voorraad "], "stock"), true);
  assert.equal(hasWineColumn(["naam"], "id"), false);
  assert.equal(hasWineColumn(header, "nonsense"), false);
});

const appendedValues = (request) =>
  request.appendCells.rows[0].values.map((c) => c.userEnteredValue.numberValue ?? c.userEnteredValue.stringValue);

test("a new wine is one appended row in the sheet's own column order; a name starting with = stays text", () => {
  const own = ["naam", "id", "voorraad", "eigen kolom"];
  const requests = newWineRequests(7, own, { ...riscal, name: "=SUM(1)", stock: 2 });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].appendCells.sheetId, 7);
  assert.deepEqual(appendedValues(requests[0]), ["=SUM(1)", "w-1", 2, ""]);
  assert.deepEqual(requests[0].appendCells.rows[0].values[0].userEnteredValue, { stringValue: "=SUM(1)" });
});

test("a new wine in an emptied Wijnen tab puts the header row back first", () => {
  const requests = newWineRequests(7, [], riscal);
  assert.equal(requests.length, 2);
  assert.deepEqual(appendedValues(requests[0]), header);
  assert.deepEqual(appendedValues(requests[1]), wineToRow(riscal));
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

test("a row copied in the sheet gets its own id; the first row keeps the shared one", () => {
  const row = wineToRow(riscal);
  const [first, copy, third] = rowsToWines([header, row, [...row], [...row]]);
  assert.equal(first.id, riscal.id);
  assert.equal(first.idIsNew, undefined);
  assert.notEqual(copy.id, riscal.id);
  assert.equal(copy.idIsNew, true);
  assert.notEqual(third.id, copy.id);
  assert.equal(third.idIsNew, true);
});

test("rowsToWines of an empty or header-only tab is an empty kelder", () => {
  assert.deepEqual(rowsToWines(undefined), []);
  assert.deepEqual(rowsToWines([header]), []);
});

test("new wine ids are unique", () => {
  assert.notEqual(newWineId(), newWineId());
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

test("of two rows with the same setting the first counts, the row a new value is written to", () => {
  const values = [["sleutel", "waarde"], ["gemini-sleutel", "eerste"], ["gemini-sleutel", "tweede"]];
  assert.equal(settingsFromRows(values)["gemini-sleutel"], "eerste");
  assert.equal(settingRowsFromValues(values)["gemini-sleutel"], 2);
});

test("a price typed as Dutch text reads right, with or without thousands", () => {
  const price = (text) => {
    const row = header.map(() => "");
    row[header.indexOf("naam")] = "X";
    row[header.indexOf("prijs")] = text;
    return wineFromRow(row, header).price;
  };
  assert.equal(price("14,99"), 14.99);
  assert.equal(price("1.234,50"), 1234.5);
  assert.equal(price("14.99"), 14.99);
  assert.equal(price("1,234.50"), 1234.5);
  assert.equal(price("veel"), null);
});

test("missingTabs names the tabs a spreadsheet lacks", () => {
  const all = { sheets: Object.values(TABS).map((title) => ({ properties: { title } })) };
  assert.deepEqual(missingTabs(all), []);
  assert.deepEqual(missingTabs({ sheets: [{ properties: { title: "Wijnen" } }] }), ["Scores", "Geopend", "Instellingen"]);
  assert.deepEqual(missingTabs({}), Object.values(TABS));
});

test("Scores and Geopend rows are read by header, emails in lower case", () => {
  const scores = scoresFromRows([["persoon", "wijn", "sterren", "notitie", "datum"], ["Alex@X.nl", "w-1", "4", "", "2026-12-05"], []]);
  assert.deepEqual(scores, [{ row: 2, wineId: "w-1", person: "alex@x.nl", stars: 4, note: null, date: "2026-12-05" }]);
  assert.deepEqual(openedFromRows([HEADERS[TABS.opened], ["w-1", 46361, "a@x.nl"]]),
    [{ row: 2, wineId: "w-1", date: "2026-12-05", person: "a@x.nl" }]);
});

test("a record becomes a row in the tab's own column order", () => {
  const record = { wineId: "w-1", date: "2026-12-05", person: "a@x.nl" };
  assert.deepEqual(recordToRow(record, OPENED_COLUMNS, ["persoon", "eigen", "wijn", "datum"]), ["a@x.nl", "", "w-1", "2026-12-05"]);
  assert.deepEqual(recordToRow(record, OPENED_COLUMNS, []), ["w-1", "2026-12-05", "a@x.nl"]);
});

test("wineCellRequest writes a field in the sheet's format, or nothing without a column", () => {
  const req = wineCellRequest(7, header, 4, "wineType", "rose");
  assert.deepEqual(req.updateCells.range, { sheetId: 7, startRowIndex: 3, endRowIndex: 4, startColumnIndex: header.indexOf("type"), endColumnIndex: header.indexOf("type") + 1 });
  assert.equal(req.updateCells.rows[0].values[0].userEnteredValue.stringValue, "rosé");
  assert.equal(wineCellRequest(7, ["id", "naam"], 4, "stock", 1), null);
  assert.equal(setCellRequest(7, 2, 0, 3).updateCells.rows[0].values[0].userEnteredValue.numberValue, 3);
});

test("settingRowsFromValues finds each setting's row below the header, and never keeps a value", () => {
  const rows = settingRowsFromValues([["sleutel", "waarde"], ["versie", 1], [" gemini-sleutel ", "geheim"], ["versie", 2]]);
  assert.deepEqual(rows, { versie: 2, "gemini-sleutel": 3 });
  assert.ok(!JSON.stringify(rows).includes("geheim"));
  assert.deepEqual(settingRowsFromValues(undefined), {});
});

test("settingRequest overwrites a setting's value cell, or adds a row for a new one", () => {
  const over = settingRequest(5, { "gemini-sleutel": 3 }, "gemini-sleutel", "abc").updateCells;
  assert.deepEqual(over.range, { sheetId: 5, startRowIndex: 2, endRowIndex: 3, startColumnIndex: 1, endColumnIndex: 2 });
  assert.equal(over.rows[0].values[0].userEnteredValue.stringValue, "abc");
  const added = settingRequest(5, {}, "gemini-sleutel", "abc").appendCells;
  assert.deepEqual(added.rows[0].values.map((v) => v.userEnteredValue.stringValue), ["gemini-sleutel", "abc"]);
});
