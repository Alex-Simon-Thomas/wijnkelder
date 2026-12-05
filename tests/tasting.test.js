// Scores, Fles open, undo and Gedronken, planned on a fresh read of the sheet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HEADERS, TABS, wineToRow } from "../sheets.js";
import {
  cellarFromValues, firstName, peopleFromSettings, nameKey, scoresFor, ownScore, saveScoreRequests,
  openBottlePlan, undoOpenPlan, addBottlePlan, openedFor, finishedWines, adoptIds,
} from "../tasting.js";

const IDS = { [TABS.wines]: 11, [TABS.scores]: 22, [TABS.opened]: 33, [TABS.settings]: 44 };
const STOCK_COL = HEADERS[TABS.wines].indexOf("voorraad");

const wine = (id, stock, over = {}) => ({
  id, producer: "Domaine", name: `Wijn ${id}`, vintage: 2020, wineType: "red", grapes: [], stock, pairings: [], ...over,
});

// A sheet as Google returns it, built from wines, scores, opened rows and settings.
function sheet({ wines = [], scores = [], opened = [], settings = [] } = {}) {
  return cellarFromValues({
    [TABS.wines]: [HEADERS[TABS.wines], ...wines.map((w) => wineToRow(w))],
    [TABS.scores]: [HEADERS[TABS.scores], ...scores],
    [TABS.opened]: [HEADERS[TABS.opened], ...opened],
    [TABS.settings]: [HEADERS[TABS.settings], ["versie", 1], ...settings],
  }, IDS);
}

const cellOf = (request) => {
  const { range, rows } = request.updateCells;
  const v = rows[0].values[0].userEnteredValue;
  return { sheetId: range.sheetId, row: range.startRowIndex + 1, col: range.startColumnIndex, value: v.numberValue ?? v.stringValue };
};
const appended = (request) => ({
  sheetId: request.appendCells.sheetId,
  values: request.appendCells.rows[0].values.map((c) => c.userEnteredValue.numberValue ?? c.userEnteredValue.stringValue),
});

const ALEX = "alex@example.com";
const SANNE = "sanne.devries@example.com";

// ---- Fles open ----

test("Fles open takes one bottle and adds a Geopend row, in one batch", () => {
  const fresh = sheet({ wines: [wine("a", 3), wine("b", 2)] });
  const plan = openBottlePlan(fresh, { wineId: "b", me: "Alex@Example.com", date: "2026-12-05" });
  assert.equal(plan.stock, 1);
  assert.deepEqual(cellOf(plan.requests[0]), { sheetId: 11, row: 3, col: STOCK_COL, value: 1 });
  assert.deepEqual(appended(plan.requests[1]), { sheetId: 33, values: ["b", "2026-12-05", ALEX] });
  assert.equal(plan.requests.length, 2);
});

test("opening the last bottle sets voorraad to 0, and the wine moves to Gedronken", () => {
  const fresh = sheet({ wines: [wine("a", 1)] });
  const plan = openBottlePlan(fresh, { wineId: "a", me: ALEX, date: "2026-12-05" });
  assert.equal(plan.stock, 0);
  assert.equal(cellOf(plan.requests[0]).value, 0);
  const after = sheet({ wines: [wine("a", 0)], opened: [["a", "2026-12-05", ALEX]] });
  assert.deepEqual(finishedWines(after.wines, after.opened).map((w) => w.id), ["a"]);
});

test("no bottle is opened when there are none left, or the wine is gone", () => {
  const fresh = sheet({ wines: [wine("a", 0)] });
  assert.equal(openBottlePlan(fresh, { wineId: "a", me: ALEX, date: "2026-12-05" }), null);
  assert.equal(openBottlePlan(fresh, { wineId: "zz", me: ALEX, date: "2026-12-05" }), null);
});

test("re-read before write: the plan starts from the sheet as it is now, not from the phone's old copy", () => {
  // This phone saw 3 bottles; the other phone opened one meanwhile, and a wine was added above it.
  const fresh = sheet({ wines: [wine("new", 1), wine("a", 2)] });
  const plan = openBottlePlan(fresh, { wineId: "a", me: ALEX, date: "2026-12-05" });
  assert.equal(plan.stock, 1, "2 − 1, not the stale 3 − 1");
  assert.equal(cellOf(plan.requests[0]).row, 3, "the wine's row in the fresh read");
});

test("the Geopend header row is put back first if the tab was emptied", () => {
  const fresh = cellarFromValues({ [TABS.wines]: [HEADERS[TABS.wines], wineToRow(wine("a", 2))], [TABS.opened]: [] }, IDS);
  const plan = openBottlePlan(fresh, { wineId: "a", me: ALEX, date: "2026-12-05" });
  assert.deepEqual(appended(plan.requests[1]).values, HEADERS[TABS.opened]);
  assert.deepEqual(appended(plan.requests[2]).values, ["a", "2026-12-05", ALEX]);
});

// ---- Undo ----

test("undo gives the bottle back and removes the Geopend row", () => {
  const opened = { wineId: "a", date: "2026-12-05", person: ALEX };
  const fresh = sheet({ wines: [wine("a", 0)], opened: [["b", "2026-12-01", SANNE], ["a", "2026-12-05", ALEX]] });
  const plan = undoOpenPlan(fresh, opened);
  assert.equal(plan.stock, 1);
  assert.deepEqual(cellOf(plan.requests[0]), { sheetId: 11, row: 2, col: STOCK_COL, value: 1 });
  assert.deepEqual(plan.requests[1].deleteDimension.range, { sheetId: 33, dimension: "ROWS", startIndex: 2, endIndex: 3 });
});

test("undo without a matching Geopend row adds no bottle: it was undone already", () => {
  const opened = { wineId: "a", date: "2026-12-05", person: ALEX };
  const fresh = sheet({ wines: [wine("a", 3)], opened: [["a", "2026-12-05", SANNE], ["a", "2026-12-04", ALEX]] });
  const plan = undoOpenPlan(fresh, opened);
  assert.equal(plan.stock, 3);
  assert.deepEqual(plan.requests, []);
});

test("undo counts from the fresh voorraad, so a bottle added on the other phone meanwhile stays", () => {
  const fresh = sheet({ wines: [wine("a", 4)], opened: [["a", "2026-12-05", ALEX]] });
  assert.equal(undoOpenPlan(fresh, { wineId: "a", date: "2026-12-05", person: ALEX }).stock, 5);
});

test("undo removes only one of two bottles opened today, the last one, and never someone else's", () => {
  const fresh = sheet({
    wines: [wine("a", 1)],
    opened: [["a", "2026-12-05", ALEX], ["a", "2026-12-05", SANNE], ["a", "2026-12-05", ALEX]],
  });
  const plan = undoOpenPlan(fresh, { wineId: "a", date: "2026-12-05", person: ALEX });
  assert.equal(plan.requests[1].deleteDimension.range.startIndex, 3, "row 4, Alex's second");
});

test("undo of a wine that is gone is null", () => {
  const fresh = sheet({ wines: [wine("a", 0)] });
  assert.equal(undoOpenPlan(fresh, { wineId: "zz", date: "2026-12-05", person: ALEX }), null);
});

// ---- +1 fles ----

test("+1 fles brings a gedronken wine back", () => {
  const fresh = sheet({ wines: [wine("a", 0)] });
  const plan = addBottlePlan(fresh, "a");
  assert.equal(plan.stock, 1);
  assert.equal(cellOf(plan.requests[0]).value, 1);
  assert.deepEqual(finishedWines(sheet({ wines: [wine("a", 1)] }).wines, []), []);
  assert.equal(addBottlePlan(fresh, "zz"), null);
});

// ---- Scores ----

test("scores are per person: each wine shows everyone's, yours first", () => {
  const fresh = sheet({
    wines: [wine("a", 1), wine("b", 1)],
    scores: [["a", SANNE, 5, "Heerlijk", "2026-12-01"], ["a", ALEX, 4, "", "2026-12-02"], ["b", ALEX, 2, "", "2026-12-02"]],
  });
  const a = scoresFor(fresh.scores, "a", { me: ALEX });
  assert.deepEqual(a.map((s) => [s.person, s.stars, s.note]), [[ALEX, 4, null], [SANNE, 5, "Heerlijk"]]);
  assert.equal(ownScore(fresh.scores, "a", SANNE).stars, 5);
  assert.equal(ownScore(fresh.scores, "b", SANNE), null);
});

test("a new score adds a row under your email, and your first name once", () => {
  const fresh = sheet({ wines: [wine("a", 1)], scores: [["a", SANNE, 5, "", "2026-12-01"]] });
  const requests = saveScoreRequests(fresh, {
    wineId: "a", me: "Alex@Example.com", myName: "Alex", stars: 4, note: " Fris ", date: "2026-12-05",
  });
  assert.deepEqual(appended(requests[0]), { sheetId: 22, values: ["a", ALEX, 4, "Fris", "2026-12-05"] });
  assert.deepEqual(appended(requests[1]), { sheetId: 44, values: [nameKey(ALEX), "Alex"] });
  assert.equal(requests.length, 2);
});

test("changing your score overwrites only your own row", () => {
  const fresh = sheet({
    wines: [wine("a", 1)],
    scores: [["a", SANNE, 5, "Top", "2026-12-01"], ["a", ALEX, 2, "Te zuur", "2026-12-02"]],
    settings: [[nameKey(ALEX), "Alex"]],
  });
  const requests = saveScoreRequests(fresh, { wineId: "a", me: ALEX, myName: "Alex", stars: 3, note: "", date: "2026-12-05" });
  const cells = requests.map(cellOf);
  assert.ok(cells.every((c) => c.sheetId === 22 && c.row === 3), "only row 3, Alex's");
  assert.deepEqual(cells.map((c) => [c.col, c.value]), [[2, 3], [3, ""], [4, "2026-12-05"]]);
});

test("a score needs 1 to 5 stars", () => {
  const fresh = sheet({ wines: [wine("a", 1)] });
  for (const stars of [0, 6, 2.5, null]) {
    assert.throws(() => saveScoreRequests(fresh, { wineId: "a", me: ALEX, stars, date: "2026-12-05" }));
  }
});

test("scores with stars outside 1 to 5 are not shown", () => {
  const fresh = sheet({ wines: [wine("a", 1)], scores: [["a", ALEX, 9, "", ""], ["a", SANNE, "", "", ""]] });
  assert.deepEqual(scoresFor(fresh.scores, "a"), []);
});

// ---- Names ----

test("people show by first name: the one they signed in with, else a guess from the email", () => {
  const people = peopleFromSettings({ versie: 1, [nameKey(ALEX)]: "Alex" });
  assert.equal(firstName("ALEX@example.com", people), "Alex");
  assert.equal(firstName(SANNE, people), "Sanne");
  assert.equal(firstName("jdoe85@example.com", people), "Jdoe");
  assert.equal(firstName("a.devries@example.com", people), "Devries");
  assert.equal(firstName("x@example.com", new Map([["x@example.com", "alex"]])), "Alex");
  assert.equal(firstName(null, people), "Iemand");
});

// ---- Gedronken ----

test("Gedronken lists wines at voorraad 0, the most recently opened first", () => {
  const fresh = sheet({
    wines: [wine("old", 0, { added: "2026-01-01" }), wine("new", 0), wine("stocked", 2), wine("never", 0, { added: "2026-06-01" })],
    opened: [["old", "2026-03-01", ALEX], ["new", "2026-11-30", ALEX], ["new", "2026-12-04", SANNE], ["stocked", "2026-12-05", ALEX]],
  });
  assert.deepEqual(finishedWines(fresh.wines, fresh.opened).map((w) => w.id), ["new", "never", "old"]);
  assert.deepEqual(openedFor(fresh.opened, "new").map((o) => o.date), ["2026-12-04", "2026-11-30"]);
});

test("a date typed into the sheet by hand (a serial number) reads as a date", () => {
  const fresh = sheet({ wines: [wine("a", 0)], opened: [["a", 46361, ALEX]] });
  assert.equal(fresh.opened[0].date, "2026-12-05");
});

// ---- Rows without an id ----

test("a row typed without an id keeps the id this phone knows it by, and the write puts it in the sheet", () => {
  const noId = wine("x", 2);
  const values = [HEADERS[TABS.wines], wineToRow(noId).map((v, i) => (i === 0 ? "" : v))];
  const phone = cellarFromValues({ [TABS.wines]: values }, IDS);
  const fresh = adoptIds(cellarFromValues({ [TABS.wines]: values, [TABS.opened]: [HEADERS[TABS.opened]] }, IDS), phone.wines);
  const id = phone.wines[0].id;
  assert.equal(fresh.wines[0].id, id);
  const plan = openBottlePlan(fresh, { wineId: id, me: ALEX, date: "2026-12-05" });
  assert.deepEqual(plan.requests.slice(0, 2).map(cellOf).map((c) => [c.col, c.value]), [[STOCK_COL, 1], [0, id]]);
});

test("a bottle is never logged when the sheet has no voorraad column", () => {
  const header = HEADERS[TABS.wines].filter((h) => h !== "voorraad");
  const fresh = cellarFromValues({ [TABS.wines]: [header, wineToRow(wine("a", 2), header)] }, IDS);
  fresh.wines[0].stock = 2; // as if the phone still showed bottles
  assert.throws(() => openBottlePlan(fresh, { wineId: "a", me: ALEX, date: "2026-12-05" }), /voorraad/);
});
