// The small rules every way into a wine shares: the sheet, the form and Gemini's answer.
// Pure functions only, so Node's test runner can check them.

// The earliest and latest year the app takes, for a vintage or a drinkvenster.
export const FIRST_YEAR = 1800;
export const LAST_YEAR = 2200;

// The sheet keeps a list in one cell with this between the items.
export const SHEET_LIST_SEPARATOR = "; ";
// What separates the items of a list in the sheet ("; "), and in the form (a comma too).
export const SHEET_LIST_SPLIT = ";";
export const FORM_LIST_SPLIT = /[;,]/;

// Text to a list: split, trimmed, empty items dropped.
export function splitList(text, separator = FORM_LIST_SPLIT) {
  return String(text ?? "").split(separator).map((s) => s.trim()).filter(Boolean);
}

// "NV", "nv" or " NV ": a wine without a vintage.
export const isNonVintage = (text) => /^\s*nv\s*$/i.test(String(text ?? ""));

// A whole year the app takes for a drinkvenster.
export const isYear = (n) => Number.isInteger(n) && n >= FIRST_YEAR && n <= LAST_YEAR;

// A whole year that can be a vintage: no later than next year.
export const isVintageYear = (n, year) => Number.isInteger(n) && n >= FIRST_YEAR && n <= year + 1;
