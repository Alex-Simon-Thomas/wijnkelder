// The app's start: the service worker, what each tap does, and the page's events.
// The screens are in screens.js, cellar-screens.js and add-screen.js; getting to the kelder in
// opening.js; the changes to it in writes.js; Aanvullen and the Gemini-sleutel in gemini-flow.js.
import { loadGis } from "./google.js";
import { applyTheme } from "./device.js";
import {
  state, app, session, device, endEdit, endUndo, duringTap, skipTransition, whenDrawn,
  startHistory, arriveInHistory, duringHistoryMove, goBack,
} from "./state.js";
import { SCREEN, screenFromHistory } from "./history.js";
import { tapDirection } from "./motion.js";
import { showCellar, showFinished, showWine, showList, refreshList, redrawStored } from "./cellar-screens.js";
import { showAdd, typedOnAdd } from "./add-screen.js";
import { showChoose, showSettings, showSoon, showKeySetup, leaveKeySetup } from "./screens.js";
import { showOverview, pickBarKind, pickBar } from "./overview-screen.js";
import {
  start, signInAndRoute, signOut, refresh, newCellar, partnerCellar, backOnline,
} from "./opening.js";
import {
  saveWine, addToExisting, addAsSeparate, startEdit, leaveEdit, openBottle, undoOpen, addOne, pickStar, saveScore,
} from "./writes.js";
import { enrichWine, saveKey } from "./gemini-flow.js";
import { createTapLock, ENRICH, SCREEN_ACTIONS } from "./taps.js";
import { LIST, PLACE, KEY_FROM, listOf } from "./places.js";

// Registers the service worker so the app opens with no signal.
// updateViaCache "none": the update check skips the HTTP cache for sw.js and files.js.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
    .catch((err) => console.error("Service worker failed to register", err));
}

applyTheme(device.theme());

// Without a kelder (signed out, or not chosen yet) the lists start over instead.
const toList = (show) => () => (state.cellar ? show() : start());

const actions = {
  "sign-in": signInAndRoute,
  reconnect: signInAndRoute,
  refresh,
  "new-cellar": newCellar,
  "partner-cellar": partnerCellar,
  choose: () => showChoose(),
  retry: () => state.retry?.(),
  settings: () => showSettings(),
  overview: toList(showOverview),
  "overview-by": pickBarKind,
  "overview-bar": pickBar,
  // Terug goes back through history, as the back gesture does. Without an entry (a screen shown
  // before any other) a wine goes to the list it was opened from; anything else to the Kelder list.
  back: () => goBack(toList(() => showList(state.place.name === PLACE.wine ? listOf(state.place) : LIST.cellar))),
  wine: (button) => {
    state.scoreDraft = null;
    endUndo();
    showWine(button.dataset.id, button.dataset.from);
  },
  "wine-back": () => goBack(leaveEdit),
  edit: startEdit,
  star: pickStar,
  "open-bottle": openBottle,
  "undo-open": () => undoOpen(),
  "add-one": addOne,
  chip: (button) => {
    state.view.chip = button.dataset.chip;
    refreshList();
  },
  "filter-clear": () => {
    state.view.filter = null;
    refreshList();
  },
  "nav-cellar": toList(showCellar),
  "nav-add": () => {
    endEdit();
    showAdd();
  },
  "nav-wineAdvice": () => showSoon("wineAdvice", "Wat eten we", "Typ een gerecht en krijg wijnadvies uit je eigen kelder."),
  "nav-finished": toList(showFinished),
  "hint-close": (button) => {
    device.closeHint();
    button.closest(".hint").remove();
  },
  "key-setup": (button) => showKeySetup({ from: button.dataset.from }),
  // The Startkaart's open steps (Toevoegen is nav-add), and Verbergen for this kelder on this phone.
  "start-key": () => showKeySetup({ from: KEY_FROM.cellar }),
  "start-share": () => showSettings({ focusShare: true }),
  "start-hide": () => {
    device.hideStartCard(session.cellarId());
    showCellar();
    // The button is gone: focus goes on to the first wine (not the search: that opens the keyboard),
    // or to the empty-kelder card, which show() already did.
    whenDrawn(() => app.querySelector("#list .wine-open")?.focus({ preventScroll: true }));
  },
  "key-skip": () => showCellar(),
  "key-cancel": (button) => goBack(() => leaveKeySetup(button.dataset.from)),
  "dup-add": addToExisting,
  "dup-new": addAsSeparate,
  "sign-out": signOut,
};

const run = createTapLock({ hasToken: () => Boolean(session.token()) });

app.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  const action = button && actions[button.dataset.action];
  if (action) duringTap(tapDirection(button.dataset.action), () => run(button.dataset.action, button, () => action(button)));
});

// A tap while a screen is still moving ends that move, on the new screen, and still counts. The
// finger went down on the moving picture (the browser sends that to <html>) or on the screen being
// replaced, so the click lands on no control: it goes on to what is under the finger now. Only to a
// screen change or a field: a tap aimed at the old screen never writes on the new one.
let tapSkipped = false;
document.addEventListener("pointerdown", () => {
  tapSkipped = skipTransition();
}, { capture: true });
document.addEventListener("click", (event) => {
  const skipped = tapSkipped;
  tapSkipped = false;
  if (!skipped || event.target.closest?.("[data-action], a, label, input, select, textarea")) return;
  const { clientX: x, clientY: y } = event;
  whenDrawn(() => { // the skipped move may draw its screen a moment later
    const control = document.elementFromPoint(x, y)?.closest("[data-action], input, select, textarea");
    if (control?.matches("input, select, textarea")) control.focus();
    else if (SCREEN_ACTIONS.has(control?.dataset.action)) control.click();
  });
}, { capture: true });

app.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  const button = form.querySelector("[type=submit]");
  if (form.id === "enrich-form") return run(ENRICH, button, enrichWine);
  if (form.id === "key-form") return run("save-key", button, () => saveKey(form.elements.key.value, form.dataset.from));
  if (form.id === "score-form") return run("save", button, () => saveScore(form.elements.note.value));
  run("save", button, () => saveWine(typedOnAdd()));
});

// The theme changes at once and is remembered on this phone.
app.addEventListener("change", (event) => {
  if (event.target.id !== "theme") return;
  // Applied even when the phone can't remember it.
  device.setTheme(event.target.value);
  applyTheme(event.target.value);
});

// Typing in the search field filters the list at once, with no AI. Typing on Toevoegen is kept as
// the draft, so the wine is still there after a look at another screen.
app.addEventListener("input", (event) => {
  if (!state.editing && event.target.closest("#wine-form, #enrich-form")) state.draft = typedOnAdd() ?? state.draft;
  if (event.target.id !== "search") return;
  state.view.query = event.target.value;
  refreshList();
});

// The bottle pictograms must be inline in the page for their gradients to render.
fetch("icons/bottles.svg")
  .then((r) => (r.ok ? r.text() : ""))
  .then((svg) => document.body.insertAdjacentHTML("afterbegin", svg))
  .catch(() => {});

window.addEventListener("online", () => backOnline());
window.addEventListener("offline", () => redrawStored());

// ---- The back gesture ----

// The screen a history entry stands for (history.js says which, or what takes its place).
function showFromHistory(screen) {
  switch (screen.name) {
    case SCREEN.start: return start();
    case SCREEN.cellar: return showCellar();
    case SCREEN.finished: return showFinished();
    case SCREEN.add:
      endEdit();
      return showAdd();
    case SCREEN.wineAdvice: return actions["nav-wineAdvice"]();
    case SCREEN.wine:
      // Back from Bewerken leaves it without saving, as Annuleren does: showWine ends it, and a
      // wine typed on Toevoegen is the draft again.
      state.scoreDraft = null;
      return showWine(screen.id, screen.from);
    case SCREEN.settings: return showSettings();
    case SCREEN.overview: return showOverview();
    case SCREEN.key: return showKeySetup({ from: screen.from });
    default: return showCellar();
  }
}

// Back (or forward) through history shows that entry's screen, moving as the on-screen back
// button does.
window.addEventListener("popstate", (event) => {
  const arrived = arriveInHistory(event);
  if (!arrived) return;
  const screen = screenFromHistory(arrived.screen, {
    hasCellar: Boolean(state.cellar),
    wineExists: (id) => state.cellar.wines.some((w) => w.id === id),
  });
  duringHistoryMove(arrived.direction, () => showFromHistory(screen));
});

startHistory();
loadGis().catch(() => {}); // ready before the first tap; a tap retries if this failed
start();
