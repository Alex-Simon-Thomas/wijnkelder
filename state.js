// What the app keeps while it runs: the kelder on screen, where the person is, and what they typed
// and haven't saved. Browser only. Every screen and flow reads and changes it here, in one place.
import { createSession } from "./session.js";
import { createOfflineStore, isOnline } from "./offline.js";
import { createDevice } from "./device.js";
import { firstName } from "./tasting.js";
import { esc } from "./html.js";
import { PLACE } from "./places.js";
import { GEMINI_KEY_SETTING } from "./gemini.js";
import { DIRECTION } from "./motion.js";
import { SCREEN, historyStep, applyStep } from "./history.js";

// The Google token stays in this tab's own storage: gone when the app closes, and out of reach of
// anything else on this site.
export const session = createSession(localStorage, undefined, sessionStorage);
export const offlineStore = createOfflineStore(localStorage);
export const device = createDevice(localStorage);
export const app = document.getElementById("app");

// The Kelder list with no search, Alles, and no Overzicht bar's filter.
export function freshView() {
  return { query: "", chip: "all", filter: null };
}

export const state = {
  cellar: null, // { title, header, wines, … } once read
  offlineSince: null, // when the stored copy on screen was read, until the kelder is read again
  view: freshView(), // the Kelder list's search, chip and Overzicht bar, in memory only
  overview: { by: "region" }, // what Je kelder on Overzicht counts by (BAR_KINDS in cellar.js)
  place: { name: PLACE.cellar }, // the screen a write returns to (see places.js)
  notice: "", // a short line above the next screen after a save, shown once
  retry: null, // what the retry button on an error does
  draft: null, // what was typed on Toevoegen and not saved yet
  duplicate: null, // { wine } waiting on the question whether to add it to the one already there
  editing: null, // { id, before, adding } while Bewerken is open; `adding` is Toevoegen's unsaved wine
  scoreDraft: null, // { wineId, stars, note } while you set your score
  undo: null, // { opened, title, timer } for a few seconds after Fles open (timer set once it shows)
  enrich: {
    note: null, // { kind: "ok" | "error" | "need-key", code, text }: the line under Aanvullen, shown once
    filled: {}, // the form values the last Aanvullen filled in, to tell them from what was typed
    waiting: false, // while Gemini is asked: Toevoegen shows it, however often it is redrawn
    run: 0, // goes up when the wine on Toevoegen is saved or dropped: a late answer is for no one
  },
};

export const thisYear = () => new Date().getFullYear();
export const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD, local time
export const me = () => session.account()?.email ?? "";

// First names by email: the kelder's, plus your own as Google gives it, before your first score saves it.
export function people() {
  const account = session.account();
  const known = new Map(state.cellar.people);
  if (account?.firstName && !known.has(account.email.toLowerCase())) known.set(account.email.toLowerCase(), account.firstName);
  return known;
}
export const nameOf = (email) => firstName(email, people());

// ---- Showing a screen ----

let tapDirectionNow = DIRECTION.none; // the direction of the tap being handled, for the screens it shows
let transition = null; // the view transition on screen, until it ends
let drawId = 0; // goes up with every show(): a slower, older draw is for no one
let afterDraw = null; // what waits for the next draw, while one is pending

// Runs `task` (the part of a tap that runs at once) with the direction its screens move in.
export function duringTap(direction, task) {
  tapDirectionNow = direction;
  try {
    return task();
  } finally {
    tapDirectionNow = DIRECTION.none;
  }
}

// Puts a screen on: `direction` (DIRECTION in motion.js) says how it moves in. By default the
// tap's direction, so a deeper screen slides in, back slides out, and the nav tabs cross-fade;
// outside a tap (the screen after a write) it changes at once, and so do busy and errors always. Without View
// Transitions every screen changes at once, as before. A new screen skips any that is still moving.
// `screen` (SCREEN in history.js) is the screen's place in the browser history, so the back
// gesture goes back to it; busy, errors and questions pass none and leave history alone.
// Returns the ViewTransition, or null, for code that waits on its `finished`.
export function show(html, direction = tapDirectionNow, screen = null) {
  recordScreen(screen, direction);
  const id = ++drawId;
  afterDraw ??= []; // what waited for a screen that was skipped waits for this one
  const draw = () => {
    if (id !== drawId) return; // a newer screen was asked for meanwhile
    app.innerHTML = html;
    app.querySelector("[tabindex='-1']")?.focus();
    const waiting = afterDraw;
    afterDraw = null;
    for (const task of waiting) {
      try {
        task();
      } catch (err) {
        console.error(err); // one failing task never keeps the others from running
      }
    }
  };
  if (direction === DIRECTION.none || !document.startViewTransition) {
    skipTransition();
    draw();
    return null;
  }
  const root = document.documentElement;
  root.dataset.nav = direction;
  const t = document.startViewTransition(draw);
  transition = t;
  t.ready.catch(() => {}); // a skipped move rejects `ready`; the screen is drawn all the same
  t.finished.finally(() => {
    if (transition !== t) return; // a newer transition owns data-nav now
    transition = null;
    delete root.dataset.nav;
  }).catch((err) => console.error(err)); // only when drawing the screen itself failed
  return t;
}

// A screen with its place in history (SCREEN in history.js), moving in the tap's direction.
export const showScreen = (screen, html) => show(html, tapDirectionNow, screen);

// Runs `task` once the screen asked for last is drawn: at once when it is, otherwise right after
// its draw (a view transition draws a frame later). For code that reads or changes the screen
// after show(). When a newer screen replaces the pending one, the task runs after that one.
export function whenDrawn(task) {
  if (afterDraw) afterDraw.push(task);
  else task();
}

// Ends a moving screen at once, on its new state. A tap never waits for an animation.
// True when one was moving.
export function skipTransition() {
  if (!transition) return false;
  transition.skipTransition();
  return true;
}

// ---- History: the back gesture goes back a screen ----

// The app's own stack of history entries (a mirror of the browser's, from the Kelder at depth 0),
// and the depth of the current one. Each entry's state is `{ wijnkelder: { depth, screen } }`;
// the URL never changes.
let historyStack = [{ name: SCREEN.cellar }];
let historyDepth = 0;
let restoring = false; // while a screen from history is shown: it never pushes a new entry
let goingBack = null; // { timer } while the app goes back quietly, until the browser arrives
const historyQueue = []; // history changes waiting until it arrived, in order
const ARRIVE_MS = 1000; // a quiet back that never arrives is given up after this

const currentEntry = () => ({ wijnkelder: { depth: historyDepth, screen: historyStack[historyDepth] } });

// History changes run one after another: going back is asynchronous in the browser, and a push
// before it arrived would land in the wrong place.
function inHistoryOrder(change) {
  if (goingBack) historyQueue.push(change);
  else change();
}

function goBackQuietly(steps, then) {
  historyDepth -= steps;
  historyQueue.unshift(then);
  // If the browser never arrives (an entry that isn't there any more), carry on from where it is.
  goingBack = { timer: setTimeout(() => backArrived(history.state?.wijnkelder?.depth), ARRIVE_MS) };
  history.go(-steps);
}

// The quiet back arrived: run what waited for it.
function backArrived(depth) {
  clearTimeout(goingBack?.timer);
  goingBack = null;
  if (Number.isInteger(depth)) historyDepth = depth;
  while (!goingBack && historyQueue.length) historyQueue.shift()();
}

// Records a shown screen in history: a deeper screen pushes an entry, a tab or a screen after a
// write takes its place in the stack (history.js decides).
function recordScreen(screen, direction) {
  if (!screen) return;
  const forward = !restoring && direction === DIRECTION.forward;
  inHistoryOrder(() => {
    const step = historyStep({ stack: historyStack, depth: historyDepth, screen, forward });
    if (!step) return;
    historyStack = applyStep({ stack: historyStack, depth: historyDepth }, step).stack;
    const settle = () => {
      if (step.push) {
        historyDepth += 1;
        history.pushState(currentEntry(), "");
      } else if (step.replace) history.replaceState(currentEntry(), "");
    };
    if (step.back > 0) goBackQuietly(step.back, settle);
    else settle();
  });
}

// The app's start: a reload or relaunch begins at the Kelder, never on a screen from before. The
// browser keeps the tab's old entries, so it goes back to the bottom one first.
export function startHistory() {
  const depth = history.state?.wijnkelder?.depth;
  historyDepth = Number.isInteger(depth) && depth > 0 ? depth : 0;
  historyStack = [{ name: SCREEN.cellar }];
  const root = () => history.replaceState(currentEntry(), "");
  if (historyDepth > 0) goBackQuietly(historyDepth, root);
  else root();
}

// The browser went to another history entry (the back gesture, the back button, or the app going
// back quietly). Returns `{ screen, direction }` for the page to show, or null when it was the
// app's own quiet back arriving (at the depth it went to), with nothing to show.
export function arriveInHistory(event) {
  const entry = event.state?.wijnkelder;
  const depth = Number.isInteger(entry?.depth) ? entry.depth : 0;
  if (goingBack && depth === historyDepth) {
    backArrived(depth);
    return null;
  }
  // The phone animated the back itself (an iPhone edge swipe): no slide on top of it.
  const direction = event.hasUAVisualTransition ? DIRECTION.none
    : depth < historyDepth ? DIRECTION.back : depth > historyDepth ? DIRECTION.forward : DIRECTION.none;
  historyDepth = depth;
  historyStack[depth] = entry?.screen ?? { name: SCREEN.cellar };
  return { screen: entry?.screen ?? null, direction };
}

// Shows the screen from history with the direction of the move; it takes the place of its entry.
export function duringHistoryMove(direction, task) {
  restoring = true;
  try {
    return duringTap(direction, task);
  } finally {
    restoring = false;
  }
}

// The on-screen back buttons go back through history, so they and the back gesture never drift
// apart; after a quiet back the app is still making, in turn. Without an entry to go back to (a
// screen shown before any other), `fallback` draws.
export function goBack(fallback) {
  inHistoryOrder(() => {
    if (historyDepth > 0) history.back();
    else fallback();
  });
}

// The line above a screen after a save; shown once.
export function takeNotice() {
  const html = state.notice ? `<p class="note" role="status">${esc(state.notice)}</p>` : "";
  state.notice = "";
  return html;
}

export function endUndo() {
  clearTimeout(state.undo?.timer);
  state.undo = null;
}

// A short bar that says why nothing happened; the screen, and anything typed on it, stays.
// It replaces the undo bar, as an undo can't be written offline either.
export function flash(text) {
  endUndo();
  // After a screen that is still being drawn, or that screen would wipe the bar.
  whenDrawn(() => {
    app.querySelector(".toast")?.remove();
    app.insertAdjacentHTML("beforeend", `<div class="toast alert" role="alert"><span>${esc(text)}</span></div>`);
    const bar = app.lastElementChild;
    setTimeout(() => bar.remove(), 4000);
  });
}

// Writes, and anything that asks Gemini, call this first: offline it says "Geen verbinding" and
// returns false, so the tap does nothing. Back online, the same tap works again.
export function requireConnection(text = "Geen verbinding. Wijzigen kan weer zodra je online bent.") {
  if (isOnline()) return true;
  flash(text);
  return false;
}

// Bewerken is over: the wine that was being typed on Toevoegen is the draft again.
export function endEdit() {
  if (!state.editing) return;
  state.draft = state.editing.adding ?? null;
  state.editing = null;
}

// The wine on Toevoegen is saved or dropped: forget what was typed, what Aanvullen filled in, and
// any Aanvullen answer still on its way.
export function forgetDraft() {
  state.draft = null;
  state.duplicate = null;
  state.enrich.filled = {};
  state.enrich.note = null;
  state.enrich.run += 1;
}

// The household's Gemini-sleutel from the kelder's Instellingen tab, or undefined.
// It lives in memory with the kelder only; the offline copy of the kelder leaves it out.
export const geminiKey = () => state.cellar?.settings?.[GEMINI_KEY_SETTING];
