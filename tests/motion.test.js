// Which way each screen change moves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tapDirection, DIRECTION } from "../motion.js";
import { NAV } from "../html.js";
import { SCREEN_ACTIONS } from "../taps.js";

test("a wine, Bewerken, Instellingen, Overzicht and the key screen slide in, also from the Startkaart", () => {
  for (const action of ["wine", "edit", "settings", "overview", "key-setup", "start-key", "start-share"]) {
    assert.equal(tapDirection(action), DIRECTION.forward, action);
  }
});

test("their back buttons slide out, and so does a bar on Overzicht to the filtered Kelder list", () => {
  for (const action of ["back", "wine-back", "key-cancel", "overview-bar"]) assert.equal(tapDirection(action), DIRECTION.back, action);
});

test("Overslaan on the key screen moves on to the kelder, Terug from a wrong sheet goes back", () => {
  assert.equal(tapDirection("key-skip"), DIRECTION.forward);
  assert.equal(tapDirection("choose"), DIRECTION.back);
});

test("the four nav tabs cross-fade", () => {
  assert.equal(NAV.length, 4);
  for (const [key] of NAV) assert.equal(tapDirection(`nav-${key}`), DIRECTION.tab, key);
});

test("writes, sign-in and retry change the screen at once, and so does every screen they show", () => {
  for (const action of ["save", "open-bottle", "undo-open", "add-one", "sign-in", "reconnect", "retry", "refresh",
    "new-cellar", "partner-cellar", "dup-add", "dup-new", "sign-out", "enrich"]) {
    assert.equal(tapDirection(action), DIRECTION.none, action);
  }
});

// Taps that redraw only a part of the screen, or the same screen.
const PART_OF_SCREEN = ["chip", "star", "hint-close", "overview-by", "filter-clear", "start-hide"];

test("taps that change nothing but a part of the screen don't move it", () => {
  for (const action of PART_OF_SCREEN) assert.equal(tapDirection(action), DIRECTION.none, action);
});

test("every screen-changing tap has a direction on purpose: none of them falls to none unlisted", () => {
  const partOfScreen = new Set(PART_OF_SCREEN);
  for (const action of SCREEN_ACTIONS) {
    if (partOfScreen.has(action)) continue;
    assert.notEqual(tapDirection(action), DIRECTION.none, action);
  }
});

test("an unknown name doesn't throw", () => {
  assert.equal(tapDirection("nothing"), DIRECTION.none);
  assert.equal(tapDirection(""), DIRECTION.none);
});
