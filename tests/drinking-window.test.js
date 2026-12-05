// The drinkvenster as a bar: where the window and this year's marker sit, and the bar's HTML.
import { test } from "node:test";
import assert from "node:assert/strict";
import { drinkingWindowBar, drinkingWindowBarHtml, windowYearLabels } from "../drinking-window.js";

const YEAR = 2026;
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);
const bar = (drinkFrom, drinkTo, year = YEAR) => drinkingWindowBar({ drinkFrom, drinkTo }, year);

// Each year is one step on the scale, so the window's last year is inside the bar, the marker sits
// in the middle of this year, and the scale runs from a year before to a year after.
test("a full window with this year inside it", () => {
  const b = bar(2024, 2030); // scale 2023 to 2031: 9 years
  assert.equal(b.state, "now");
  near(b.start, 1 / 9);
  near(b.end, 8 / 9);
  near(b.marker, 3.5 / 9);
  assert.equal(b.openStart, false);
  assert.equal(b.openEnd, false);
  assert.deepEqual([b.from, b.to], [2024, 2030]);
});

test("this year in the window's last year is still inside the bar", () => {
  const b = bar(2024, 2026);
  assert.equal(b.state, "now");
  assert.ok(b.marker > b.start && b.marker < b.end);
});

test("this year before the window widens the scale to this year, with room before it", () => {
  const b = bar(2028, 2032); // scale 2025 to 2033: 9 years
  assert.equal(b.state, "early");
  near(b.marker, 1.5 / 9);
  near(b.start, 3 / 9);
  near(b.end, 8 / 9);
});

test("this year after the window widens the scale to this year, with room after it", () => {
  const b = bar(2018, 2022); // scale 2017 to 2027: 11 years
  assert.equal(b.state, "late");
  near(b.start, 1 / 11);
  near(b.end, 6 / 11);
  near(b.marker, 9.5 / 11);
});

test("a window with only a start runs open to the right edge", () => {
  const now = bar(2024, null); // scale 2023 to 2028: 6 years
  assert.equal(now.state, "now");
  assert.equal(now.openEnd, true);
  assert.equal(now.openStart, false);
  near(now.start, 1 / 6);
  assert.equal(now.end, 1);
  near(now.marker, 3.5 / 6);
  assert.equal(now.to, null);

  const early = bar(2028, null); // scale 2025 to 2030: 6 years
  assert.equal(early.state, "early");
  near(early.start, 3 / 6);
  near(early.marker, 1.5 / 6);
});

test("a window with only an end runs open from the left edge", () => {
  const now = bar(null, 2030); // scale 2024 to 2031: 8 years
  assert.equal(now.state, "now");
  assert.equal(now.openStart, true);
  assert.equal(now.openEnd, false);
  assert.equal(now.start, 0);
  near(now.end, 7 / 8);
  near(now.marker, 2.5 / 8);

  const late = bar(null, 2020); // scale 2018 to 2027: 10 years
  assert.equal(late.state, "late");
  near(late.end, 3 / 10);
  near(late.marker, 8.5 / 10);
});

test("the marker and the window always fit on the bar", () => {
  for (const [from, to] of [[2024, 2030], [2040, 2050], [1990, 2000], [2026, 2026], [2040, null], [null, 1990], [2026, null], [null, 2026]]) {
    const b = bar(from, to);
    for (const f of [b.start, b.end, b.marker]) assert.ok(f >= 0 && f <= 1, `${from}–${to}: ${f}`);
    assert.ok(b.marker > 0 && b.marker < 1, `${from}–${to}: marker on the edge`);
    assert.ok(b.start < b.end);
  }
});

test("no bar without a drinkvenster, or with one the form would refuse", () => {
  assert.equal(bar(null, null), null);
  assert.equal(bar(2030, 2020), null);
  assert.equal(bar(5, 2030), null);
  assert.equal(bar(2024, 20300), null);
  assert.equal(drinkingWindowBarHtml({ drinkFrom: 2030, drinkTo: 2020 }, YEAR), "");
  assert.equal(drinkingWindowBarHtml({ drinkFrom: null, drinkTo: null }, YEAR), "");
});

test("the bar is decoration, coloured by state, fading on an open side", () => {
  const html = drinkingWindowBarHtml({ drinkFrom: 2024, drinkTo: null }, YEAR);
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /class="window-bar now open-end"/);
  assert.doesNotMatch(html, /window-years/);
  assert.match(drinkingWindowBarHtml({ drinkFrom: null, drinkTo: 2020 }, YEAR), /class="window-bar late open-start"/);
  assert.match(drinkingWindowBarHtml({ drinkFrom: 2028, drinkTo: 2030 }, YEAR), /class="window-bar early"/);
});

test("the large bar has the start year, nu and the end year under it, in order", () => {
  const years = (from, to) => [...drinkingWindowBarHtml({ drinkFrom: from, drinkTo: to }, YEAR, { large: true })
    .matchAll(/<span style="left:[\d.]+%">([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.match(drinkingWindowBarHtml({ drinkFrom: 2024, drinkTo: 2030 }, YEAR, { large: true }), /window-bar large now/);
  assert.deepEqual(years(2024, 2030), ["2024", "nu", "2030"]);
  assert.deepEqual(years(2028, 2032), ["nu", "2028", "2032"]);
  assert.deepEqual(years(2018, 2022), ["2018", "2022", "nu"]);
  assert.deepEqual(years(2026, 2030), ["2026", "nu", "2030"]);
  assert.deepEqual(years(2020, 2026), ["2020", "nu", "2026"]);
  assert.deepEqual(years(2024, null), ["2024", "nu"]);
  assert.deepEqual(years(null, 2030), ["nu", "2030"]);
});

test("the years sit under the points they name, spread just enough not to overlap", () => {
  const labels = (from, to) => windowYearLabels(bar(from, to));
  // Far apart: each label right under its point.
  const full = labels(2022, 2030); // scale 2021 to 2031: 11 years
  assert.deepEqual(full.map((l) => l.text), ["2022", "nu", "2030"]);
  near(full[0].at, 1 / 11);
  near(full[1].at, 5.5 / 11);
  near(full[2].at, 10 / 11);
  // Near an end of a long scale: kept from hanging over it.
  const long = labels(2018, 2034); // scale 2017 to 2035: 19 years
  near(long[0].at, 0.08);
  near(long[2].at, 0.92);
  // Close together (the window starts this year): pushed apart, in order, inside the bar.
  for (const [from, to] of [[2026, 2028], [2024, 2026], [2026, 2026], [2025, 2027], [2026, null], [null, 2026]]) {
    const ls = labels(from, to);
    for (const l of ls) assert.ok(l.at >= 0.08 - 1e-9 && l.at <= 0.92 + 1e-9, `${from}–${to}: ${l.text} at ${l.at}`);
    for (let i = 1; i < ls.length; i++) assert.ok(ls[i].at - ls[i - 1].at >= 0.16 - 1e-9, `${from}–${to}: overlap`);
  }
});
