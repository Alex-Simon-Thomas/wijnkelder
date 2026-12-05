// The Kelder list: which wines show, search, the filter chips, nu drinken, and duplicates.
// Pure functions only, so Node's test runner can check them.
import { WINE_TYPES } from "./sheets.js";

// "rosé" to "Rosé": a type's word as a label.
export const typeLabel = (wineType) => WINE_TYPES[wineType][0].toUpperCase() + WINE_TYPES[wineType].slice(1);

// The chips under the search field, in order: Alles, one per type, Nu drinken.
export const CHIPS = [
  { key: "all", label: "Alles" },
  ...Object.keys(WINE_TYPES).map((type) => ({ key: type, label: typeLabel(type), type })),
  { key: "drinkNow", label: "Nu drinken" },
];

// Lower case, no accents, single spaces: "Rosé  Côtes" and "rose cotes" compare equal.
export function normalize(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export const inStock = (wine) => (wine.stock ?? 0) > 0;

// Nu drinken (glossary): inside the drinkvenster, its last year included. A missing "from" means
// the window is open at the start, a missing "to" open at the end. No window at all: not nu drinken.
export function isDrinkNow(wine, year) {
  const { drinkFrom: from, drinkTo: to } = wine;
  if (from == null && to == null) return false;
  return (from == null || from <= year) && (to == null || year <= to);
}

// Where a wine stands against its drinkvenster: "now", "early", "late", or null without one.
export function drinkingWindowState(wine, year) {
  if (wine.drinkFrom == null && wine.drinkTo == null) return null;
  if (isDrinkNow(wine, year)) return "now";
  return wine.drinkFrom != null && year < wine.drinkFrom ? "early" : "late";
}

// Every word of the query must appear in the name, producer, region, country, a grape or a gerecht.
export function matchesSearch(wine, query) {
  const words = normalize(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  const haystack = normalize(
    [wine.name, wine.producer, wine.region, wine.country, ...(wine.grapes ?? []), ...(wine.pairings ?? [])].join(" "));
  return words.every((w) => haystack.includes(w));
}

export function matchesChip(wine, chipKey, year) {
  const chip = CHIPS.find((c) => c.key === chipKey);
  if (!chip || chip.key === "all") return true;
  if (chip.key === "drinkNow") return isDrinkNow(wine, year);
  return wine.wineType === chip.type;
}

// "Marqués de Riscal Reserva 2019": producer, name and vintage, skipping what's empty.
export function wineTitle(wine) {
  return [wine.producer, wine.name, wine.vintage].filter((p) => p != null && p !== "").join(" ");
}

// The Kelder list: wines in stock that match the search and the chip, sorted by title.
export function visibleWines(wines, { query = "", chip = "all", year }) {
  return wines
    .filter((w) => inStock(w) && matchesSearch(w, query) && matchesChip(w, chip, year))
    .sort((a, b) => normalize(wineTitle(a)).localeCompare(normalize(wineTitle(b)), "nl"));
}

// The header's "N flessen · N nu op hun best": bottles in stock, and how many of those bottles are
// nu drinken (counted in bottles, so both numbers read as flessen).
export function cellarSummary(wines, year) {
  const stocked = wines.filter(inStock);
  const bottles = stocked.reduce((sum, w) => sum + w.stock, 0);
  const drinkNow = stocked.filter((w) => isDrinkNow(w, year)).reduce((sum, w) => sum + w.stock, 0);
  return { bottles, drinkNow };
}

// The same wijn is the same producer, name and vintage, ignoring case, accents and spaces.
// Finished wines count too: adding bottles brings one back from Gedronken.
export function findDuplicate(wines, wine) {
  const key = (w) => [normalize(w.producer), normalize(w.name), normalize(w.vintage)].join("|");
  const target = key(wine);
  return wines.find((w) => w.id !== wine.id && key(w) === target) ?? null;
}

// "Zoek op Google": a Google search for the producer, name and vintage.
export function googleSearchUrl(wine) {
  return `https://www.google.com/search?q=${encodeURIComponent(wineTitle(wine))}`;
}
