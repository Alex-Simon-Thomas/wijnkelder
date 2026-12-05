// The Toevoegen form: its fields, and turning what was typed into a wine (or Dutch errors).
// Pure functions only, so Node's test runner can check them.
import { WINE_TYPES } from "./sheets.js";

// Text the person typed for each field, by the wine's code name. All strings.
export const FORM_FIELDS = [
  "producer", "name", "vintage", "wineType", "grapes", "country", "region", "stock",
  "price", "shop", "occasion", "drinkFrom", "drinkTo", "description", "tastingNotes", "pairings",
];

const text = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

// "tempranillo, graciano" or "tempranillo; graciano" to a list.
const list = (v) => String(v ?? "").split(/[;,]/).map((s) => s.trim()).filter(Boolean);

const number = (v) => {
  const s = String(v ?? "").trim().replace(",", ".");
  if (s === "") return null;
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
};

// Turns the form's text into { wine, errors }. `errors` maps a field to a Dutch message;
// the wine is only usable when it is empty. The id and `added` date are the caller's.
export function wineFromForm(fields, { year }) {
  const errors = {};
  const wine = {};
  for (const key of ["producer", "name", "country", "region", "shop", "occasion", "description", "tastingNotes"]) {
    wine[key] = text(fields[key]);
  }
  wine.grapes = list(fields.grapes);
  wine.pairings = list(fields.pairings);

  if (!wine.name && !wine.producer) errors.name = "Vul een naam of producent in.";

  wine.wineType = Object.hasOwn(WINE_TYPES, fields.wineType) ? fields.wineType : null;
  if (!wine.wineType) errors.wineType = "Kies een type.";

  const vintage = text(fields.vintage);
  if (vintage === null) wine.vintage = null;
  else if (/^nv$/i.test(vintage)) wine.vintage = "NV";
  else if (/^\d{4}$/.test(vintage) && +vintage >= 1800 && +vintage <= year + 1) wine.vintage = +vintage;
  else errors.vintage = "Vul een jaartal in, of NV.";

  const stock = number(fields.stock);
  if (stock === null) wine.stock = 1;
  else if (Number.isInteger(stock) && stock >= 1 && stock <= 999) wine.stock = stock;
  else errors.stock = "Vul een aantal flessen in, 1 of meer.";

  const price = number(fields.price);
  if (Number.isNaN(price)) errors.price = "Vul een bedrag in, zoals 12,50.";
  else wine.price = price === null ? null : Math.round(price * 100) / 100;

  for (const key of ["drinkFrom", "drinkTo"]) {
    const y = number(fields[key]);
    if (y === null) wine[key] = null;
    else if (Number.isInteger(y) && y >= 1800 && y <= 2200) wine[key] = y;
    else errors[key] = "Vul een jaartal in.";
  }
  if (wine.drinkFrom != null && wine.drinkTo != null && wine.drinkFrom > wine.drinkTo) {
    errors.drinkTo = "Dit jaar ligt voor het beginjaar.";
  }
  return { wine, errors };
}

// A wine back to form text, so a form can be refilled (after "Terug", and for Bewerken later).
export function formFromWine(wine) {
  const fields = {};
  for (const key of FORM_FIELDS) {
    const v = wine[key];
    if (key === "grapes" || key === "pairings") fields[key] = (v ?? []).join(", ");
    else if (key === "price" && v != null) fields[key] = String(v).replace(".", ",");
    else fields[key] = v == null ? "" : String(v);
  }
  return fields;
}
