// The phone's own choices: the theme and the install hint.
import { test } from "node:test";
import assert from "node:assert/strict";
import { THEMES, createDevice, themeColours, applyTheme, isInstalled } from "../device.js";

function fakeStorage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
}

test("the themes are Automatisch and the four of the app, in order", () => {
  assert.deepEqual(THEMES.map((t) => t.label), ["Automatisch", "Licht", "Warm donker", "Antraciet en goud", "Diep wijnrood"]);
});

test("a new phone follows the phone's own setting, and a chosen theme is remembered", () => {
  const storage = fakeStorage();
  assert.equal(createDevice(storage).theme(), "auto");
  createDevice(storage).setTheme("charcoal");
  assert.equal(createDevice(storage).theme(), "charcoal");
});

test("an unknown theme is never stored or read", () => {
  const storage = fakeStorage();
  const device = createDevice(storage);
  device.setTheme("neon");
  assert.equal(device.theme(), "auto");
  storage.setItem("wijnkelder.theme", "neon");
  assert.equal(device.theme(), "auto");
});

test("the install hint stays closed once closed", () => {
  const storage = fakeStorage();
  assert.equal(createDevice(storage).hintClosed(), false);
  createDevice(storage).closeHint();
  assert.equal(createDevice(storage).hintClosed(), true);
});

test("a blocked storage never breaks the app", () => {
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  const device = createDevice(blocked);
  assert.equal(device.theme(), "auto");
  assert.doesNotThrow(() => device.setTheme("light"));
  assert.equal(device.hintClosed(), false);
});

test("the browser bar takes the theme's colour; Automatisch keeps one per colour scheme", () => {
  assert.deepEqual(themeColours("auto"), { light: "#f7f2eb", dark: "#171113" });
  assert.deepEqual(themeColours("wine-dark"), { light: "#220a10", dark: "#220a10" });
});

test("applying a theme sets data-theme and both theme-color metas", () => {
  const metas = { light: {}, dark: {} };
  const doc = {
    documentElement: { dataset: {} },
    querySelector: (sel) => {
      const scheme = sel.includes("light") ? "light" : "dark";
      return { setAttribute: (name, value) => { metas[scheme][name] = value; } };
    },
  };
  applyTheme("charcoal", doc);
  assert.equal(doc.documentElement.dataset.theme, "charcoal");
  assert.deepEqual(metas, { light: { content: "#121212" }, dark: { content: "#121212" } });
});

test("installed means opened from the home screen, on Android or iPhone", () => {
  assert.equal(isInstalled({ matchMedia: () => ({ matches: false }), navigator: {} }), false);
  assert.equal(isInstalled({ matchMedia: () => ({ matches: true }), navigator: {} }), true);
  assert.equal(isInstalled({ matchMedia: () => ({ matches: false }), navigator: { standalone: true } }), true);
});

test("Verbergen on the Startkaart counts for that kelder only, and stays", () => {
  const storage = fakeStorage();
  assert.equal(createDevice(storage).startCardHidden("kelder-a"), false);
  createDevice(storage).hideStartCard("kelder-a");
  assert.equal(createDevice(storage).startCardHidden("kelder-a"), true);
  assert.equal(createDevice(storage).startCardHidden("kelder-b"), false);
});

test("without a kelder id nothing is hidden or stored", () => {
  const storage = fakeStorage();
  createDevice(storage).hideStartCard(undefined);
  assert.equal(createDevice(storage).startCardHidden(undefined), false);
  assert.equal(createDevice(storage).startCardHidden("undefined"), false);
});

test("Verbergen on the Startkaart still hides it for the session when the storage refuses", () => {
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  const device = createDevice(blocked);
  device.hideStartCard("kelder-a");
  assert.equal(device.startCardHidden("kelder-a"), true);
});
