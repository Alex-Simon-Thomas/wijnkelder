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

// ---- Overzicht: the kelder in bars ----

// What Je kelder can count by: Regio, Druif, Type, Jaargang. `other` names the overig bar's chip,
// `none` is the line when no wine in stock has a value for it.
export const BAR_KINDS = [
  { key: "region", label: "Regio", other: "Overige regio's", none: "Nog geen regio's ingevuld bij je wijnen." },
  { key: "grapes", label: "Druif", other: "Overige druiven", none: "Nog geen druiven ingevuld bij je wijnen." },
  { key: "wineType", label: "Type", none: "Nog geen type ingevuld bij je wijnen." },
  { key: "vintage", label: "Jaargang", other: "Overige jaargangen", none: "Nog geen jaargangen ingevuld bij je wijnen." },
];
export const barKind = (by) => BAR_KINDS.find((k) => k.key === by);
const TOP_BARS = 6;
const NV_KEY = "nv";

// The values a wine is counted under, by key (case and accents don't matter), with how they show.
function barValues(wine, by) {
  if (by === "wineType") return wine.wineType ? [{ key: wine.wineType, label: typeLabel(wine.wineType) }] : [];
  if (by === "vintage") {
    if (wine.vintage === "NV") return [{ key: NV_KEY, label: "NV" }];
    return Number.isInteger(wine.vintage) ? [{ key: String(wine.vintage), label: String(wine.vintage) }] : [];
  }
  const values = by === "grapes" ? wine.grapes ?? [] : [wine.region];
  const label = (v) => (by === "grapes" ? v[0].toUpperCase() + v.slice(1) : v);
  return values.filter((v) => normalize(v)).map((v) => ({ key: normalize(v), label: label(String(v).trim()) }));
}

// Je kelder: bars of the bottles in stock by `by` (one of BAR_KINDS' keys), each { label, count, keys }.
// Type: one bar per type in the chips' order, with its `wineType`. The rest: the six with the most
// bottles (equal ones by name), then one bar overig (`other`) with the rest. Jaargang shows its six
// in year order, then NV (`apart`), then overig. A wine with two grapes counts under each.
export function cellarBars(wines, by) {
  const counts = new Map();
  for (const wine of wines.filter(inStock)) {
    for (const { key, label } of barValues(wine, by)) {
      const bar = counts.get(key) ?? { label, count: 0, keys: [key] };
      bar.count += wine.stock;
      counts.set(key, bar);
    }
  }
  if (by === "wineType") {
    return Object.keys(WINE_TYPES).filter((t) => counts.has(t)).map((t) => ({ ...counts.get(t), wineType: t }));
  }
  const nv = by === "vintage" ? counts.get(NV_KEY) : null;
  counts.delete(NV_KEY);
  const ranked = [...counts.values()]
    .sort((a, b) => b.count - a.count || normalize(a.label).localeCompare(normalize(b.label), "nl"));
  const top = ranked.slice(0, TOP_BARS);
  if (by === "vintage") top.sort((a, b) => Number(a.label) - Number(b.label));
  const rest = ranked.slice(TOP_BARS);
  return [
    ...top,
    ...(nv ? [{ ...nv, apart: true }] : []),
    ...(rest.length ? [{
      label: "overig", other: true, count: rest.reduce((sum, b) => sum + b.count, 0), keys: rest.flatMap((b) => b.keys),
    }] : []),
  ];
}

// The Kelder list's filter after a tap on a bar: { by, keys, label }, the label for its chip.
export function filterFromBar(by, bar) {
  const label = bar.other ? barKind(by).other : bar.label;
  return { by, keys: bar.keys, label };
}

// A wine passes the filter when it is counted in that bar. No filter lets every wine through.
export function matchesFilter(wine, filter) {
  if (!filter) return true;
  return barValues(wine, filter.by).some((v) => filter.keys.includes(v.key));
}

// The Kelder list: wines in stock that match the search, the chip and a bar's filter, sorted by title.
export function visibleWines(wines, { query = "", chip = "all", filter = null, year }) {
  return wines
    .filter((w) => inStock(w) && matchesSearch(w, query) && matchesChip(w, chip, year) && matchesFilter(w, filter))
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
