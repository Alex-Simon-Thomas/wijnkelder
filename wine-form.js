// The Toevoegen form: its fields, and turning what was typed into a wine (or Dutch errors).
// Pure functions only, so Node's test runner can check them.
import { WINE_TYPES, TABS, wineCellRequest, wineHeader } from "./sheets.js";
import { idRequests } from "./tasting.js";
import { splitList, isNonVintage, isYear, isVintageYear } from "./values.js";

// Text the person typed for each field, by the wine's code name. All strings.
export const FORM_FIELDS = [
  "producer", "name", "vintage", "wineType", "grapes", "country", "region", "stock",
  "price", "shop", "occasion", "drinkFrom", "drinkTo", "description", "tastingNotes", "pairings",
];

const text = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

const number = (v) => {
  const s = String(v ?? "").trim().replace(",", ".");
  if (s === "") return null;
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
};

// Turns the form's text into { wine, errors }. `errors` maps a field to a Dutch message;
// the wine is only usable when it is empty. The id and `added` date are the caller's.
// `minStock` is 0 for Bewerken, where a gedronken wine keeps voorraad 0.
export function wineFromForm(fields, { year, minStock = 1 }) {
  const errors = {};
  const wine = {};
  for (const key of ["producer", "name", "country", "region", "shop", "occasion", "description", "tastingNotes"]) {
    wine[key] = text(fields[key]);
  }
  // "tempranillo, graciano" or "tempranillo; graciano" to a list.
  wine.grapes = splitList(fields.grapes);
  wine.pairings = splitList(fields.pairings);

  if (!wine.name && !wine.producer) errors.name = "Vul een naam of producent in.";

  wine.wineType = Object.hasOwn(WINE_TYPES, fields.wineType) ? fields.wineType : null;
  if (!wine.wineType) errors.wineType = "Kies een type.";

  const vintage = text(fields.vintage);
  if (vintage === null) wine.vintage = null;
  else if (isNonVintage(vintage)) wine.vintage = "NV";
  else if (/^\d{4}$/.test(vintage) && isVintageYear(+vintage, year)) wine.vintage = +vintage;
  else errors.vintage = "Vul een jaartal in, of NV.";

  const stock = number(fields.stock);
  if (stock === null) wine.stock = minStock;
  else if (Number.isInteger(stock) && stock >= minStock && stock <= 999) wine.stock = stock;
  else errors.stock = `Vul een aantal flessen in, ${minStock} of meer.`;

  const price = number(fields.price);
  if (Number.isNaN(price)) errors.price = "Vul een bedrag in, zoals 12,50.";
  else wine.price = price === null ? null : Math.round(price * 100) / 100;

  for (const key of ["drinkFrom", "drinkTo"]) {
    const y = number(fields[key]);
    if (y === null) wine[key] = null;
    else if (isYear(y)) wine[key] = y;
    else errors[key] = "Vul een jaartal in.";
  }
  if (wine.drinkFrom != null && wine.drinkTo != null && wine.drinkFrom > wine.drinkTo) {
    errors.drinkTo = "Dit jaar ligt voor het beginjaar.";
  }
  return { wine, errors };
}

// A wine back to form text, for Bewerken: the Toevoegen form, filled in.
export function wineToForm(wine) {
  const fields = {};
  for (const key of FORM_FIELDS) {
    const value = wine[key];
    if (Array.isArray(value)) fields[key] = value.join(", ");
    else if (key === "price" && value != null) fields[key] = String(value).replace(".", ",");
    else fields[key] = value == null ? "" : String(value);
  }
  return fields;
}

// The form fields whose value differs between two wines. Bewerken writes only these, so a bottle
// the other phone opened meanwhile isn't undone by an edit that left the voorraad alone.
export function changedFields(before, after) {
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  return FORM_FIELDS.filter((key) => !same(before[key], after[key]));
}

// Bewerken, planned on the latest read: only the fields the person changed, onto the wine as it is now
// in the sheet. Null when the wine is gone. A changed field whose column is gone from the sheet can't be
// saved, so `message` says which. `wrote` is false when there is nothing to write.
export function editPlan(latest, { id, before, wine }) {
  const now = latest.wines.find((w) => w.id === id);
  if (!now) return null;
  const changes = changedFields(before, wine)
    .map((key) => ({ key, request: wineCellRequest(latest.sheetIds[TABS.wines], latest.header, now.row, key, wine[key]) }));
  const requests = changes.map((c) => c.request).filter(Boolean);
  const lost = changes.filter((c) => !c.request).map((c) => wineHeader(c.key));
  const lostLine = lost.length ? `Niet opgeslagen: ${lost.join(", ")} (de kolom ontbreekt in je sheet).` : "";
  const savedLine = requests.length ? "Wijzigingen opgeslagen." : lost.length ? "" : "Niets veranderd.";
  return {
    requests: requests.length ? [...requests, ...idRequests(latest, now)] : [],
    message: [savedLine, lostLine].filter(Boolean).join(" "),
    wrote: requests.length > 0,
  };
}

// ---- Aanvullen ----

// The fields Aanvullen can fill, by their Dutch name in the "Niet ingevuld" line.
const ENRICH_FIELDS = {
  producent: ["producer"], naam: ["name"], jaargang: ["vintage"], type: ["wineType"], druiven: ["grapes"],
  land: ["country"], regio: ["region"], beschrijving: ["description"], proefnotities: ["tastingNotes"],
  gerechten: ["pairings"], drinkvenster: ["drinkFrom", "drinkTo"],
};

// Gemini's `values` on the form as typed. What the last Aanvullen filled in (`previous`) and nobody
// changed is cleared first, so nothing of an earlier wine stays behind; what the person typed stays
// where Gemini has nothing better.
export function withEnriched(typed, previous, values) {
  const stale = Object.entries(previous).filter(([k, v]) => typed[k] === v).map(([k]) => [k, ""]);
  return { ...typed, ...Object.fromEntries(stale), ...values };
}

// The line under Aanvullen after an answer, naming what Gemini couldn't fill in.
export function enrichedLine(filled) {
  const missing = Object.keys(ENRICH_FIELDS).filter((label) => !ENRICH_FIELDS[label].some((k) => filled.includes(k)));
  return `Aangevuld door Gemini. Controleer de velden voor je opslaat.${missing.length ? ` Niet ingevuld: ${missing.join(", ")}.` : ""}`;
}
