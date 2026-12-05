// The offline copy of the kelder: stored after each read, per account and kelder, without the
// Gemini-sleutel, and gone after signing out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createOfflineStore, updatedLabel, storedLine, isOnline } from "../offline.js";

function fakeStorage() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    data,
  };
}

const cellar = () => ({
  title: "Wijnkelder",
  sheetIds: { Wijnen: 0, Scores: 1 },
  header: ["id", "naam"],
  wines: [{ id: "w1", name: "Clos du Pin", vintage: 2020, stock: 1, grapes: [], pairings: [], row: 2 }],
  scores: [{ wine: "w1", person: "alex@example.com", stars: 4, note: "" }],
  opened: [{ wine: "w1", date: "2026-12-05", person: "alex@example.com" }],
  settings: { versie: 1, "gemini-sleutel": "sleutel-van-het-huishouden", "naam alex@example.com": "Alex" },
  people: new Map([["alex@example.com", "Alex"]]),
});

const at = (iso) => () => new Date(iso).getTime();

test("a stored kelder loads back with its wines, scores, opened bottles and names", () => {
  const storage = fakeStorage();
  createOfflineStore(storage, at("2026-12-05T14:05:00")).save("alex@example.com", "sheet-1", cellar());
  const copy = createOfflineStore(storage).load("alex@example.com", "sheet-1");
  assert.equal(copy.savedAt, new Date("2026-12-05T14:05:00").getTime());
  assert.equal(copy.cellar.title, "Wijnkelder");
  assert.deepEqual(copy.cellar.wines, cellar().wines);
  assert.deepEqual(copy.cellar.scores, cellar().scores);
  assert.deepEqual(copy.cellar.opened, cellar().opened);
  assert.deepEqual(copy.cellar.sheetIds, cellar().sheetIds);
  assert.equal(copy.cellar.people.get("alex@example.com"), "Alex");
});

test("the Gemini-sleutel and other settings never reach the phone's copy", () => {
  const storage = fakeStorage();
  createOfflineStore(storage).save("alex@example.com", "sheet-1", cellar());
  const raw = [...storage.data.values()].join("");
  assert.doesNotMatch(raw, /sleutel-van-het-huishouden/);
  assert.doesNotMatch(raw, /gemini/i);
  const copy = createOfflineStore(storage).load("alex@example.com", "sheet-1");
  assert.deepEqual(copy.cellar.settings, { "naam alex@example.com": "Alex" });
});

test("saving does not change the kelder in memory", () => {
  const live = cellar();
  createOfflineStore(fakeStorage()).save("alex@example.com", "sheet-1", live);
  assert.equal(live.settings["gemini-sleutel"], "sleutel-van-het-huishouden");
  assert.ok(live.people instanceof Map);
});

test("another account or another kelder gets nothing", () => {
  const storage = fakeStorage();
  const store = createOfflineStore(storage);
  store.save("alex@example.com", "sheet-1", cellar());
  assert.equal(store.load("sanne@example.com", "sheet-1"), null);
  assert.equal(store.load("alex@example.com", "sheet-2"), null);
  assert.ok(store.load("ALEX@example.com", "sheet-1"), "email case doesn't matter");
});

test("signing out clears the copy", () => {
  const storage = fakeStorage();
  const store = createOfflineStore(storage);
  store.save("alex@example.com", "sheet-1", cellar());
  store.clear();
  assert.equal(store.load("alex@example.com", "sheet-1"), null);
  assert.equal(storage.data.size, 0);
});

test("a full or broken storage never breaks the app", () => {
  const full = { ...fakeStorage(), setItem: () => { throw new Error("QuotaExceededError"); } };
  assert.doesNotThrow(() => createOfflineStore(full).save("alex@example.com", "sheet-1", cellar()));
  const broken = fakeStorage();
  broken.setItem("wijnkelder.offline", "{not json");
  assert.equal(createOfflineStore(broken).load("alex@example.com", "sheet-1"), null);
  assert.equal(createOfflineStore(fakeStorage()).load(null, null), null);
});

test("the updated time reads as a time today, gisteren, or a date", () => {
  const now = new Date("2026-12-05T18:00:00");
  assert.equal(updatedLabel(new Date("2026-12-05T09:07:00").getTime(), now), "09:07");
  assert.equal(updatedLabel(new Date("2026-12-04T22:30:00").getTime(), now), "gisteren 22:30");
  assert.equal(updatedLabel(new Date("2026-11-28T14:05:00").getTime(), now), "28 nov 14:05");
  assert.equal(updatedLabel(new Date("2025-12-31T08:00:00").getTime(), now), "31 dec 2025 08:00");
});

test("online follows the browser's own flag", () => {
  assert.equal(isOnline({ onLine: true }), true);
  assert.equal(isOnline({ onLine: false }), false);
  assert.equal(isOnline(undefined), true, "no navigator (Node): assume online");
});

test("the line over the stored copy says Offline only while there is no connection", () => {
  const now = new Date("2026-12-05T18:00:00");
  const savedAt = new Date("2026-12-05T14:05:00").getTime();
  assert.equal(storedLine(savedAt, false, now), "Offline · bijgewerkt 14:05");
  assert.equal(storedLine(savedAt, true, now), "Bijgewerkt 14:05");
});
