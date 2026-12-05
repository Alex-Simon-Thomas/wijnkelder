// The back gesture goes back a screen: which history entries each screen change makes, and what a
// history entry shows when the person goes back to it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCREEN, historyStep, screenFromHistory, sameScreen } from "../history.js";

const cellar = { name: SCREEN.cellar };
const finished = { name: SCREEN.finished };
const add = { name: SCREEN.add };
const settings = { name: SCREEN.settings };
const overview = { name: SCREEN.overview };
const wine = (id, from = "cellar") => ({ name: SCREEN.wine, id, from });
const edit = (id) => ({ name: SCREEN.edit, id });
const key = (from) => ({ name: SCREEN.key, from });

// Runs screen changes from the Kelder, as the page does, and returns the stack and depth.
function walk(...changes) {
  let stack = [cellar];
  let depth = 0;
  for (const [screen, forward] of changes) {
    const step = historyStep({ stack, depth, screen, forward });
    if (!step) continue;
    depth -= step.back;
    stack = stack.slice(0, depth + 1);
    if (step.push) {
      depth += 1;
      stack.push(step.push);
    } else if (step.replace) stack[depth] = step.replace;
  }
  return { stack, depth };
}

test("a wine, Instellingen, Overzicht and the key screen each push one entry", () => {
  assert.deepEqual(walk([wine("a"), true]).stack, [cellar, wine("a")]);
  assert.deepEqual(walk([settings, true], [key("settings"), true]).stack, [cellar, settings, key("settings")]);
  assert.deepEqual(walk([overview, true]).stack, [cellar, overview]);
});

test("Bewerken pushes on its wine, and saving it goes back to the wine instead of a second one", () => {
  assert.deepEqual(walk([wine("a"), true], [edit("a"), true]).stack, [cellar, wine("a"), edit("a")]);
  const saved = walk([wine("a"), true], [edit("a"), true], [wine("a"), false]);
  assert.deepEqual(saved, { stack: [cellar, wine("a")], depth: 1 });
});

test("a saved key goes back to Instellingen, or to Toevoegen, where it was opened", () => {
  assert.deepEqual(walk([settings, true], [key("settings"), true], [settings, false]).stack, [cellar, settings]);
  assert.deepEqual(walk([add, false], [key("add"), true], [add, false]).stack, [cellar, add]);
});

test("nav tabs don't stack: back from any tab is the Kelder, back from the Kelder leaves the app", () => {
  assert.deepEqual(walk([finished, false], [add, false], [finished, false]).stack, [cellar, finished]);
  assert.deepEqual(walk([finished, false], [cellar, false]), { stack: [cellar], depth: 0 });
});

test("a tab from deep in another list starts that tab over on the Kelder", () => {
  assert.deepEqual(walk([finished, false], [wine("a", "finished"), true], [add, false]).stack, [cellar, add]);
  assert.deepEqual(walk([wine("a"), true], [edit("a"), true], [finished, false]).stack, [cellar, finished]);
});

test("the Kelder list after a write, or a bar on Overzicht, goes back to the bottom", () => {
  assert.deepEqual(walk([add, false], [cellar, false]), { stack: [cellar], depth: 0 });
  assert.deepEqual(walk([overview, true], [cellar, false]), { stack: [cellar], depth: 0 });
});

test("a screen redrawn after a write takes the place of its own entry", () => {
  assert.deepEqual(walk([wine("a"), true], [wine("a"), false]).stack, [cellar, wine("a")]);
  assert.deepEqual(walk([finished, false], [finished, false]).stack, [cellar, finished]);
});

test("busy, errors and the duplicate question leave history alone; sign-in starts over", () => {
  assert.equal(historyStep({ stack: [cellar, wine("a")], depth: 1, screen: null }), null);
  assert.deepEqual(historyStep({ stack: [cellar, wine("a")], depth: 1, screen: { name: SCREEN.start } }), { back: 1 });
});

test("a tap that shows the screen already on top doesn't push it twice", () => {
  assert.deepEqual(walk([settings, true], [settings, true]).stack, [cellar, settings]);
});

test("two wines are different screens; the same wine is the same screen whatever list it came from", () => {
  assert.equal(sameScreen(wine("a"), wine("b")), false);
  assert.equal(sameScreen(wine("a"), wine("a", "finished")), true);
  assert.equal(sameScreen(cellar, null), false);
});

test("an entry shows its own screen while it can", () => {
  const ctx = { hasCellar: true, wineExists: () => true };
  assert.deepEqual(screenFromHistory(wine("a", "finished"), ctx), wine("a", "finished"));
  assert.deepEqual(screenFromHistory(settings, ctx), settings);
  assert.deepEqual(screenFromHistory(key("settings"), ctx), key("settings"));
});

test("fallbacks: signed out starts over, a gone wine shows its list, Bewerken shows its wine", () => {
  assert.deepEqual(screenFromHistory(wine("a"), { hasCellar: false, wineExists: () => true }), { name: SCREEN.start });
  const gone = { hasCellar: true, wineExists: () => false };
  assert.deepEqual(screenFromHistory(wine("a"), gone), cellar);
  assert.deepEqual(screenFromHistory(wine("a", "finished"), gone), finished);
  const there = { hasCellar: true, wineExists: () => true };
  assert.deepEqual(screenFromHistory({ name: SCREEN.edit, id: "a", from: "cellar" }, there), wine("a"));
});

test("an entry without a known screen (from before this release, or another page) shows the Kelder", () => {
  const ctx = { hasCellar: true, wineExists: () => true };
  assert.deepEqual(screenFromHistory(null, ctx), cellar);
  assert.deepEqual(screenFromHistory({ name: "nothing" }, ctx), cellar);
  assert.deepEqual(screenFromHistory({ name: SCREEN.start }, ctx), cellar);
});
