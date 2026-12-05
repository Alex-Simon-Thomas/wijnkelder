// The phone's back gesture: every screen the person goes deeper into gets one browser history entry,
// so back goes back a screen instead of leaving the app. Pure (it decides, the page acts), so Node's
// test runner can check it. Nothing goes in the URL.
//
// The history is a stack of screens: the Kelder list at the bottom (depth 0), the other three nav
// tabs at depth 1, deeper screens (a wine, Bewerken, Instellingen, Overzicht, the key screen) on top.
// From any tab, back returns to the Kelder; from the Kelder, back leaves the app.

// A screen in history: `name`, and for a wine or Bewerken its `id` (and `from`, the list it was
// opened from); for the key screen `from` (KEY_FROM).
export const SCREEN = {
  cellar: "cellar",
  finished: "finished",
  add: "add",
  wineAdvice: "wineAdvice",
  wine: "wine",
  edit: "edit",
  settings: "settings",
  overview: "overview",
  key: "key",
  // Sign-in and the choice of kelder: outside the kelder, so the stack starts over.
  start: "start",
};

import { LIST } from "./places.js";

const TAB = new Set([SCREEN.finished, SCREEN.add, SCREEN.wineAdvice]);

// Two entries are the same screen: the same name, and for a wine or Bewerken the same wine.
export const sameScreen = (a, b) => Boolean(a && b && a.name === b.name && (a.id ?? null) === (b.id ?? null));

// What showing `screen` does to the history `stack` (screens by depth, `depth` the current one):
// `{ back: n }` goes back n entries first, then `push` adds an entry or `replace` swaps the current
// one. Null: no change (busy, errors, the question about a duplicate wine have no entry).
// `forward` is true for a tap that goes deeper (DIRECTION.forward), false for a screen shown after
// a write, after back, or as a fallback.
export function historyStep({ stack, depth, screen, forward = false }) {
  if (!screen) return null;
  if (screen.name === SCREEN.start) return { back: depth };
  if (screen.name === SCREEN.cellar) return { back: depth, replace: screen };
  if (TAB.has(screen.name)) return depth === 0 ? { back: 0, push: screen } : { back: depth - 1, replace: screen };
  if (forward && !sameScreen(stack[depth], screen)) return { back: 0, push: screen };
  // The same screen further down (Bewerken saved shows its wine; a saved key shows Instellingen
  // again): go back to it, so back never shows a screen twice.
  for (let i = depth; i >= 0; i--) {
    if (sameScreen(stack[i], screen)) return { back: depth - i, replace: screen };
  }
  return { back: 0, replace: screen };
}

// The stack and depth after a step from historyStep. The page does the same to the browser's
// history, so the two stay in step.
export function applyStep({ stack, depth }, step) {
  const at = depth - step.back;
  const kept = stack.slice(0, at + 1);
  if (step.push) return { stack: [...kept, step.push], depth: at + 1 };
  if (step.replace) kept[at] = step.replace;
  return { stack: kept, depth: at };
}

// The screen to show for a history entry the person went back (or forward) to, or what takes its
// place when it can't be shown any more: no kelder (signed out) starts over; a wine that is gone
// shows its list; Bewerken can't be reopened from history, so it shows its wine.
export function screenFromHistory(screen, { hasCellar, wineExists }) {
  if (!hasCellar) return { name: SCREEN.start };
  if (!screen || !Object.values(SCREEN).includes(screen.name) || screen.name === SCREEN.start) return { name: SCREEN.cellar };
  if (screen.name === SCREEN.wine || screen.name === SCREEN.edit) {
    if (!wineExists(screen.id)) return { name: screen.from === LIST.finished ? SCREEN.finished : SCREEN.cellar };
    return { name: SCREEN.wine, id: screen.id, from: screen.from };
  }
  return screen;
}
