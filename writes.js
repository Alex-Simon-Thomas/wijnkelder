// Every change to the kelder: a new wine (or bottles added to the one already there), Bewerken,
// Fles open and its undo, +1 fles, and your score. Each one asks for a token from the tap, reads
// the tabs it changes again, plans its requests on that latest read, and reads the kelder after.
import { readTabs, applyRequests } from "./google.js";
import { TABS, newWineId } from "./sheets.js";
import { findDuplicate, wineTitle } from "./cellar.js";
import { wineFromForm, wineToForm, editPlan } from "./wine-form.js";
import {
  ownScore, saveScoreRequests, openBottlePlan, undoOpenPlan, addBottlePlan, newWinePlan, adoptIds,
} from "./tasting.js";
import { bottles } from "./html.js";
import {
  state, app, session, me, today, thisYear, requireConnection, endEdit, endUndo, forgetDraft,
} from "./state.js";
import { showCellar, showCurrent, showWine } from "./cellar-screens.js";
import { showAdd, showDuplicate } from "./add-screen.js";
import { showBusy } from "./screens.js";
import { fail, tokenFromTap, readAndStore, writeBackIds } from "./opening.js";
import { PLACE } from "./places.js";

const UNDO_MS = 8000;

// Every write: a token first (from the tap, so Google's popup may open), then the latest read of the
// tabs it changes just before writing, so two phones don't undo each other's bottles.
// A failure offers `retry`.
export async function write(busyText, retry, task, tabs = [TABS.wines]) {
  if (!requireConnection()) return;
  try {
    const token = await tokenFromTap();
    showBusy(busyText);
    const latest = await readTabs(token, session.cellarId(), tabs, state.cellar.sheetIds);
    await task(token, adoptIds(latest, state.cellar.wines));
  } catch (err) {
    fail(err, retry);
  }
}

// After a write: read the kelder again and say what changed, on the screen the write came from.
// From Toevoegen (`list`), the typed wine is forgotten and the whole list shows. `wrote: false` when
// nothing was written after all. A read that fails after a write is marked, so its retry only reads.
async function reloadAfterWrite(token, message, { list = false, wrote = true } = {}) {
  if (list && wrote) forgetDraft();
  try {
    await readAndStore(token);
  } catch (err) {
    if (wrote) err.wroteFirst = true;
    throw err;
  }
  await writeBackIds(token);
  state.notice = message;
  if (list || state.place.name === PLACE.cellar) {
    state.view = { query: "", chip: "all" };
    return showCellar();
  }
  return showCurrent();
}

// The wine is no longer in the sheet (removed on the other phone): back to the list.
const wineGone = (token) => reloadAfterWrite(token, "Deze wijn staat niet meer in je kelder.", { list: true, wrote: false });

// ---- Toevoegen ----

async function addWine(token, latest, wine) {
  const plan = newWinePlan(latest, wine, { id: newWineId(), date: today() });
  await applyRequests(token, session.cellarId(), plan.requests);
  await reloadAfterWrite(token, `${wineTitle(plan.wine)} staat in je kelder.`, { list: true });
}

// Saves the form: a new wine from Toevoegen, or the wine open in Bewerken. The latest read lets the
// duplicate check see the other phone's wines too.
export function saveWine(values) {
  if (state.editing) return saveEdit(values);
  state.draft = values;
  const { wine, errors } = wineFromForm(values, { year: thisYear() });
  if (Object.keys(errors).length) return showAdd(values, errors);
  return write("De wijn wordt opgeslagen…", () => saveWine(values), async (token, latest) => {
    const existing = findDuplicate(latest.wines, wine);
    if (existing) return showDuplicate(wine, existing);
    await addWine(token, latest, wine);
  });
}

// Adds the new bottles to the wine already there, found again in the latest read.
export function addToExisting() {
  const { wine } = state.duplicate;
  return write("De flessen worden toegevoegd…", addToExisting, async (token, latest) => {
    const existing = findDuplicate(latest.wines, wine);
    if (!existing) return addWine(token, latest, wine); // removed meanwhile: save it as new
    const plan = addBottlePlan(latest, existing.id, wine.stock);
    await applyRequests(token, session.cellarId(), plan.requests);
    await reloadAfterWrite(token, `${wineTitle(existing)}: nu ${bottles(plan.stock)}.`, { list: true });
  });
}

export function addAsSeparate() {
  const { wine } = state.duplicate;
  return write("De wijn wordt opgeslagen…", addAsSeparate, (token, latest) => addWine(token, latest, wine));
}

// ---- Bewerken ----

export function startEdit() {
  const wine = state.cellar.wines.find((w) => w.id === state.place.id);
  if (!wine) return showCellar();
  const values = wineToForm(wine);
  // Compare against the form's own reading of the wine, so an untouched field never counts as changed.
  // Bewerken borrows the form: a wine typed on Toevoegen and not saved yet waits in `adding`.
  state.editing = { id: wine.id, before: wineFromForm(values, { year: thisYear(), minStock: 0 }).wine, adding: state.draft };
  state.draft = null;
  showAdd(values);
}

export function leaveEdit() {
  endEdit();
  showWine(state.place.id, state.place.from);
}

// Writes only the fields the person changed, onto the wine as it is now in the sheet.
function saveEdit(values) {
  state.draft = values;
  const { id, before } = state.editing;
  const { wine, errors } = wineFromForm(values, { year: thisYear(), minStock: 0 });
  if (Object.keys(errors).length) return showAdd(values, errors);
  return write("De wijn wordt opgeslagen…", () => saveEdit(values), async (token, latest) => {
    const plan = editPlan(latest, { id, before, wine });
    if (!plan) return wineGone(token);
    await applyRequests(token, session.cellarId(), plan.requests);
    // Bewerken ends when the wine shows again, so a retry after a failed read still knows what it edits.
    await reloadAfterWrite(token, plan.message, { wrote: plan.wrote });
  });
}

// ---- Fles open, undo and +1 fles ----

// The undo window starts once the bar is on screen, not while the kelder is still being read.
function armUndo() {
  const { undo } = state;
  if (!undo) return;
  undo.timer = setTimeout(() => {
    state.undo = null;
    app.querySelector(".toast.undo")?.remove();
  }, UNDO_MS);
}

// Fles open: voorraad −1 and a row in Geopend, in one write. Undo stays offered for a few seconds.
export function openBottle() {
  const { id } = state.place;
  endUndo();
  return write("De fles wordt geopend…", openBottle, async (token, latest) => {
    const plan = openBottlePlan(latest, { wineId: id, me: me(), date: today() });
    if (!plan) {
      return latest.wines.some((w) => w.id === id)
        ? reloadAfterWrite(token, "Er zijn geen flessen meer van deze wijn.", { wrote: false })
        : wineGone(token);
    }
    await applyRequests(token, session.cellarId(), plan.requests);
    state.undo = { opened: plan.opened, title: wineTitle(plan.wine) };
    try {
      await reloadAfterWrite(token, plan.stock > 0 ? `Nog ${bottles(plan.stock)} over.` : "Dat was de laatste fles. De wijn staat nu bij Gedronken.");
    } finally {
      armUndo();
    }
  }, [TABS.wines, TABS.opened]);
}

// Undo takes what was opened as an argument, so the retry after a failed write still knows it.
export function undoOpen(opened = state.undo?.opened) {
  if (!opened) return;
  endUndo();
  return write("De fles gaat terug in de kelder…", () => undoOpen(opened), async (token, latest) => {
    const plan = undoOpenPlan(latest, opened);
    if (!plan) return wineGone(token);
    await applyRequests(token, session.cellarId(), plan.requests);
    const undone = plan.requests.length > 0;
    await reloadAfterWrite(token, undone ? `Ongedaan gemaakt: weer ${bottles(plan.stock)}.` : `Deze fles stond al terug: ${bottles(plan.stock)}.`, { wrote: undone });
  }, [TABS.wines, TABS.opened]);
}

// +1 fles, from the wine or from Gedronken: brings a gedronken wine back to the kelder.
export function addOne(button) {
  const { id } = button.dataset;
  return write("De fles wordt toegevoegd…", () => addOne(button), async (token, latest) => {
    const plan = addBottlePlan(latest, id);
    if (!plan) return wineGone(token);
    await applyRequests(token, session.cellarId(), plan.requests);
    await reloadAfterWrite(token, plan.stock === 1 ? `${wineTitle(plan.wine)} is terug in je kelder.` : `Nu ${bottles(plan.stock)}.`);
  });
}

// ---- Score ----

// Tapping a star only changes the screen; Opslaan writes it.
export function pickStar(button) {
  const note = app.querySelector("#score-note")?.value ?? "";
  const scoreDraft = { wineId: state.place.id, stars: Number(button.dataset.stars), note };
  state.scoreDraft = scoreDraft;
  const form = app.querySelector("#score-form");
  form.querySelectorAll(".star").forEach((star) => {
    const n = Number(star.dataset.stars);
    star.classList.toggle("on", n <= scoreDraft.stars);
    star.setAttribute("aria-checked", String(n === scoreDraft.stars));
  });
  form.querySelector("[type=submit]").disabled = false;
}

export function saveScore(note) {
  const wineId = state.place.id;
  const { scoreDraft } = state;
  const stars = scoreDraft?.wineId === wineId ? scoreDraft.stars : ownScore(state.cellar.scores, wineId, me())?.stars;
  if (!stars) return;
  state.scoreDraft = { wineId, stars, note };
  return write("Je score wordt opgeslagen…", () => saveScore(note), async (token, latest) => {
    if (!latest.wines.some((w) => w.id === wineId)) return wineGone(token);
    const requests = saveScoreRequests(latest, {
      wineId, me: me(), myName: session.account()?.firstName, stars, note, date: today(),
    });
    await applyRequests(token, session.cellarId(), requests);
    state.scoreDraft = null;
    await reloadAfterWrite(token, "Je score is opgeslagen.");
  }, [TABS.wines, TABS.scores, TABS.settings]);
}
