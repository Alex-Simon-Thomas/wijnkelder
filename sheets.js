// The kelder sheet's layout, and the conversion between its rows and wines.
// Pure functions only: no Google calls, so Node's test runner can check them.
import { splitList, isNonVintage, SHEET_LIST_SEPARATOR, SHEET_LIST_SPLIT } from "./values.js";

export const CELLAR_TITLE = "Wijnkelder";
export const SCHEMA_VERSION = 1;

export const TABS = {
  wines: "Wijnen",
  scores: "Scores",
  opened: "Geopend",
  settings: "Instellingen",
};

// Wijnen columns: the code name and the Dutch header the person sees in the sheet.
// Rows are read by header, so a person may reorder columns in the sheet.
export const WINE_COLUMNS = [
  { key: "id", header: "id", kind: "text" },
  { key: "producer", header: "producent", kind: "text" },
  { key: "name", header: "naam", kind: "text" },
  { key: "vintage", header: "jaargang", kind: "vintage" },
  { key: "wineType", header: "type", kind: "wineType" },
  { key: "grapes", header: "druiven", kind: "list" },
  { key: "country", header: "land", kind: "text" },
  { key: "region", header: "regio", kind: "text" },
  { key: "stock", header: "voorraad", kind: "int" },
  { key: "description", header: "beschrijving", kind: "text" },
  { key: "tastingNotes", header: "proefnotities", kind: "text" },
  { key: "pairings", header: "gerechten", kind: "list" },
  { key: "drinkFrom", header: "drinken vanaf", kind: "int" },
  { key: "drinkTo", header: "drinken tot", kind: "int" },
  { key: "price", header: "prijs", kind: "number" },
  { key: "shop", header: "winkel", kind: "text" },
  { key: "occasion", header: "cadeau of gelegenheid", kind: "text" },
  { key: "added", header: "toegevoegd", kind: "text" },
];

// Scores and Geopend columns: code name to the Dutch header. Read by header, like Wijnen.
export const SCORE_COLUMNS = { wineId: "wijn", person: "persoon", stars: "sterren", note: "notitie", date: "datum" };
export const OPENED_COLUMNS = { wineId: "wijn", date: "datum", person: "persoon" };

export const HEADERS = {
  [TABS.wines]: WINE_COLUMNS.map((c) => c.header),
  [TABS.scores]: Object.values(SCORE_COLUMNS),
  [TABS.opened]: Object.values(OPENED_COLUMNS),
  [TABS.settings]: ["sleutel", "waarde"],
};

// Type in code (matches the bottle ids in icons/bottles.svg) and in the sheet.
export const WINE_TYPES = {
  red: "rood",
  white: "wit",
  rose: "rosé",
  sparkling: "bubbels",
  dessert: "dessert",
};

export function newWineId() {
  return crypto.randomUUID();
}

const isBlank = (v) => v === undefined || v === null || String(v).trim() === "";

// A header cell as the app compares it: no case, no spaces around it.
const headerKey = (h) => String(h ?? "").trim().toLowerCase();

// A number typed as text. The last comma or point is the decimal sign, so Dutch "1.234,50" and
// English "1,234.50" both read as 1234.5, and "14,99" as 14.99.
function numberFromText(text) {
  const s = String(text).trim();
  const dutch = s.lastIndexOf(",") > s.lastIndexOf(".");
  return Number(dutch ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, ""));
}

function parseCell(value, kind) {
  if (kind === "list") {
    return isBlank(value) ? [] : splitList(value, SHEET_LIST_SPLIT);
  }
  if (isBlank(value)) return null;
  if (kind === "int" || kind === "number") {
    const n = typeof value === "number" ? value : numberFromText(value);
    if (!Number.isFinite(n)) return null;
    return kind === "int" ? Math.trunc(n) : n;
  }
  if (kind === "vintage") {
    if (isNonVintage(value)) return "NV";
    return parseCell(value, "int");
  }
  if (kind === "wineType") {
    const text = String(value).trim().toLowerCase();
    const found = Object.entries(WINE_TYPES).find(([code, dutch]) => text === dutch || text === code);
    return found ? found[0] : null;
  }
  return String(value).trim();
}

function formatCell(value, kind) {
  if (kind === "list") return (value ?? []).join(SHEET_LIST_SEPARATOR);
  if (value === null || value === undefined) return "";
  if (kind === "wineType") return WINE_TYPES[value] ?? "";
  return value;
}

// Header text to column index, ignoring case and surrounding spaces.
function columnIndex(header) {
  const index = new Map();
  header.forEach((h, i) => {
    const key = headerKey(h);
    if (key && !index.has(key)) index.set(key, i);
  });
  return index;
}

// One sheet row to a wine. A missing column reads as empty.
export function wineFromRow(row, header = HEADERS[TABS.wines]) {
  const index = columnIndex(header);
  const wine = {};
  for (const col of WINE_COLUMNS) {
    const i = index.get(col.header);
    wine[col.key] = parseCell(i === undefined ? undefined : row[i], col.kind);
  }
  wine.stock ??= 0;
  return wine;
}

// A wine to a sheet row, in the order of the sheet's own header.
// Columns the app doesn't know stay empty; only write a row back over the columns the app owns.
export function wineToRow(wine, header = HEADERS[TABS.wines]) {
  if (!wine.id) throw new Error("A wine needs an id before it is written");
  const byHeader = new Map(WINE_COLUMNS.map((c) => [c.header, c]));
  return header.map((h) => {
    const col = byHeader.get(headerKey(h));
    return col ? formatCell(wine[col.key], col.kind) : "";
  });
}

// The Wijnen tab's values (header first) to wines. Each wine carries `row`, its 1-based sheet
// row, for later updates. Empty rows are skipped. A row typed into the sheet by hand has no id:
// it gets a new one with `idIsNew: true`, and the caller writes it back so the id stays stable.
// So does a row whose id an earlier row already has (a row copied in the sheet): the first keeps it.
export function rowsToWines(values) {
  if (!values?.length) return [];
  const [header, ...rows] = values;
  const wines = [];
  const seen = new Set();
  rows.forEach((row, i) => {
    if (!row?.some((cell) => !isBlank(cell))) return;
    const wine = wineFromRow(row, header);
    wine.row = i + 2;
    if (!wine.id || seen.has(wine.id)) {
      wine.id = newWineId();
      wine.idIsNew = true;
    }
    seen.add(wine.id);
    wines.push(wine);
  });
  return wines;
}

// Where a wine field is in the sheet: { col, index }, or null if the field or its column is unknown.
function wineColumn(header, key) {
  const col = WINE_COLUMNS.find((c) => c.key === key);
  const index = col ? header.findIndex((h) => headerKey(h) === col.header) : -1;
  return index === -1 ? null : { col, index };
}

// A wine field's Dutch column header, as the person sees it in the sheet.
export const wineHeader = (key) => WINE_COLUMNS.find((c) => c.key === key)?.header ?? key;

// Whether the Wijnen tab has a column for a wine field.
export const hasWineColumn = (header, key) => wineColumn(header, key) !== null;

// A cell for Sheets' requests: numbers as numbers, everything else as text (like RAW).
const cellData = (v) => ({
  userEnteredValue: typeof v === "number" ? { numberValue: v } : { stringValue: String(v ?? "") },
});

// The body for Sheets' spreadsheets.create: the four tabs, each with a frozen header row,
// and the schema version in Instellingen. One call creates the whole kelder.
export function newCellarRequest() {
  const rowsFor = (title) =>
    title === TABS.settings ? [HEADERS[title], ["versie", SCHEMA_VERSION]] : [HEADERS[title]];
  return {
    properties: { title: CELLAR_TITLE, locale: "nl_NL" },
    sheets: Object.values(TABS).map((title) => ({
      properties: { title, gridProperties: { frozenRowCount: 1 } },
      data: [{ startRow: 0, startColumn: 0, rowData: rowsFor(title).map((r) => ({ values: r.map(cellData) })) }],
    })),
  };
}

// Which of the four tabs a spreadsheet (Sheets API metadata) lacks. Empty means it is a kelder.
export function missingTabs(spreadsheet) {
  const present = new Set((spreadsheet?.sheets ?? []).map((s) => s.properties?.title));
  return Object.values(TABS).filter((t) => !present.has(t));
}

// The Instellingen tab's values to an object: { versie: 1, ... }. Of two rows with the same key the
// first counts: it is also the row a new value is written to (settingRowsFromValues).
export function settingsFromRows(values) {
  const settings = {};
  for (const [key, value] of (values ?? []).slice(1)) {
    const name = isBlank(key) ? "" : String(key).trim();
    if (name && !(name in settings)) settings[name] = value ?? "";
  }
  return settings;
}

// ---- Scores, Geopend and Instellingen rows ----

// A date cell as "YYYY-MM-DD". The app writes text; a date typed into the sheet reads as a serial number.
export function dateText(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86_400_000).toISOString().slice(0, 10);
  }
  return isBlank(value) ? null : String(value).trim();
}

// A tab's values (header first) to records by `columns`, each with its 1-based sheet `row`.
function rowsToRecords(values, columns) {
  if (!values?.length) return [];
  const [header, ...rows] = values;
  const index = columnIndex(header);
  const records = [];
  rows.forEach((row, i) => {
    if (!row?.some((cell) => !isBlank(cell))) return;
    const record = { row: i + 2 };
    for (const [key, h] of Object.entries(columns)) {
      const j = index.get(h);
      record[key] = j === undefined ? null : row[j] ?? null;
    }
    records.push(record);
  });
  return records;
}

const email = (v) => (isBlank(v) ? null : String(v).trim().toLowerCase());

// Scores rows: { row, wineId, person (email, lower case), stars (1–5 or null), note, date }.
export function scoresFromRows(values) {
  return rowsToRecords(values, SCORE_COLUMNS).map((r) => {
    const stars = parseCell(r.stars, "int");
    return {
      row: r.row,
      wineId: parseCell(r.wineId, "text"),
      person: email(r.person),
      stars: stars >= 1 && stars <= 5 ? stars : null,
      note: parseCell(r.note, "text"),
      date: dateText(r.date),
    };
  });
}

// Geopend rows: { row, wineId, date, person }.
export function openedFromRows(values) {
  return rowsToRecords(values, OPENED_COLUMNS).map((r) => ({
    row: r.row, wineId: parseCell(r.wineId, "text"), date: dateText(r.date), person: email(r.person),
  }));
}

// A record to a row in the order of the tab's header; unknown columns stay empty.
// An empty header (the tab was emptied by hand) means the app's own order.
export function recordToRow(record, columns, header) {
  const order = header?.length ? header : Object.values(columns);
  const byHeader = new Map(Object.entries(columns).map(([key, h]) => [h, key]));
  return order.map((h) => {
    const key = byHeader.get(headerKey(h));
    return key ? record[key] ?? "" : "";
  });
}

// ---- Requests for Sheets' spreadsheets.batchUpdate ----
// A write that touches two tabs (a bottle opened: voorraad and Geopend) goes in one batchUpdate,
// which Google applies all or nothing.


// Sets one cell. `row` is 1-based, `col` 0-based. Strings stay text, like RAW.
export function setCellRequest(sheetId, row, col, value) {
  return {
    updateCells: {
      range: { sheetId, startRowIndex: row - 1, endRowIndex: row, startColumnIndex: col, endColumnIndex: col + 1 },
      rows: [{ values: [cellData(value)] }],
      fields: "userEnteredValue",
    },
  };
}

// Adds a row under the last row with data.
export function appendRowRequest(sheetId, values) {
  return { appendCells: { sheetId, rows: [{ values: values.map(cellData) }], fields: "userEnteredValue" } };
}

// Removes a row; the rows below move up.
export function deleteRowRequest(sheetId, row) {
  return { deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: row - 1, endIndex: row } } };
}

// Adds a wine as a new row in Wijnen, in the order of the sheet's own header. A Wijnen tab emptied by
// hand gets its header row back first, or the wine would be read as the header.
export function newWineRequests(sheetId, header, wine) {
  return header.length
    ? [appendRowRequest(sheetId, wineToRow(wine, header))]
    : [appendRowRequest(sheetId, HEADERS[TABS.wines]), appendRowRequest(sheetId, wineToRow(wine))];
}

// Sets one field of a wine in Wijnen, in the sheet's own format (Dutch type word, lists with "; ").
// Null when the sheet has no column for it.
export function wineCellRequest(sheetId, header, row, key, value) {
  const at = wineColumn(header, key);
  return at ? setCellRequest(sheetId, row, at.index, formatCell(value, at.col.kind)) : null;
}

// Sets the cells of an existing record (Scores or Geopend) that have a column, by header.
export function recordCellRequests(sheetId, header, row, record, columns) {
  const index = columnIndex(header);
  return Object.entries(record)
    .filter(([key]) => columns[key] && index.has(columns[key]))
    .map(([key, value]) => setCellRequest(sheetId, row, index.get(columns[key]), value ?? ""));
}

// Where each setting is in the Instellingen tab: { key: 1-based row }. Only rows, never values, so it
// may be kept with the kelder's offline copy (the Gemini-sleutel is a value).
export function settingRowsFromValues(values) {
  const rows = {};
  (values ?? []).forEach((row, i) => {
    const key = String(row?.[0] ?? "").trim();
    if (i > 0 && key && !(key in rows)) rows[key] = i + 1;
  });
  return rows;
}

// Writes one setting: over its value cell when the tab has a row for it, else as a new row.
export function settingRequest(sheetId, settingRows, key, value) {
  const row = settingRows?.[key];
  return row ? setCellRequest(sheetId, row, 1, value) : appendRowRequest(sheetId, [key, value]);
}
