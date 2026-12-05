// The rules the sheet, the form and Gemini's answer share: lists, NV and year bounds.
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitList, isNonVintage, isYear, isVintageYear, SHEET_LIST_SPLIT } from "../values.js";

test("a form list splits on commas and semicolons, trimmed, without empty items", () => {
  assert.deepEqual(splitList(" tempranillo, graciano;; garnacha "), ["tempranillo", "graciano", "garnacha"]);
  assert.deepEqual(splitList(""), []);
  assert.deepEqual(splitList(null), []);
});

test("a sheet list splits on semicolons only, so a comma stays inside an item", () => {
  assert.deepEqual(splitList("lam, rosmarijn; kaas", SHEET_LIST_SPLIT), ["lam, rosmarijn", "kaas"]);
});

test("NV in any case and with spaces is a wine without a vintage", () => {
  for (const nv of ["NV", "nv", " Nv "]) assert.equal(isNonVintage(nv), true);
  for (const other of ["NVX", "2019", "", null]) assert.equal(isNonVintage(other), false);
});

test("a drinkvenster year is a whole year from 1800 to 2200", () => {
  assert.deepEqual([1799, 1800, 2200, 2201, 2020.5, NaN, null].map(isYear), [false, true, true, false, false, false, false]);
});

test("a vintage is a whole year from 1800 to next year", () => {
  assert.deepEqual([1799, 1800, 2026, 2027, 2028, null].map((y) => isVintageYear(y, 2026)), [false, true, true, true, false, false]);
});
