// The screens: sign in, choose how to start, the Kelder list, a wine, Toevoegen and Bewerken,
// Gedronken, Settings, and short Dutch errors.
import {
  loadGis, loadPicker, signIn, getAccount, createCellar, readCellar, readTabs, appendWine, updateWineCells, applyRequests,
  pickSheet, sheetUrl, AppError,
} from "./google.js";
import { enrich, testKey, cleanKey, keyHint, GEMINI_KEY_SETTING, GEMINI_KEY_PAGE, GeminiError } from "./gemini.js";
import { createSession } from "./session.js";
import { newWineId, cellRange, wineCellRequest, wineHeader, settingRequest, TABS, WINE_TYPES } from "./sheets.js";
import {
  CHIPS, typeLabel, visibleWines, cellarSummary, drinkingWindowState, wineTitle, findDuplicate, inStock, googleSearchUrl,
} from "./cellar.js";
import { wineFromForm, wineToForm, changedFields } from "./wine-form.js";
import {
  firstName, scoresFor, ownScore, saveScoreRequests, openBottlePlan, undoOpenPlan, addBottlePlan, openedFor, finishedWines,
  adoptIds, idRequests,
} from "./tasting.js";
import { createOfflineStore, storedLine, isOnline } from "./offline.js";
import { THEMES, createDevice, applyTheme, isInstalled } from "./device.js";

// Registers the service worker so the app opens with no signal.
// updateViaCache "none": the update check skips the HTTP cache for sw.js and files.js.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
    .catch((err) => console.error("Service worker failed to register", err));
}

// The Google token stays in this tab's own storage: gone when the app closes, and out of reach of
// anything else on this site.
const session = createSession(localStorage, undefined, sessionStorage);
const offlineStore = createOfflineStore(localStorage);
const device = createDevice(localStorage);
applyTheme(device.theme());
const app = document.getElementById("app");
let cellar = null; // { title, header, wines } once read
let offlineSince = null; // when the stored copy on screen was read, until the kelder is read again
let view = { query: "", chip: "all" }; // the Kelder list's search and chip
let draft = null; // what was typed on Toevoegen and not saved yet
let pending = null; // { wine } waiting on the duplicate question
let notice = ""; // a short line above the list after a save
let current = { name: "cellar" }; // the screen a write returns to: cellar, wine (with id and from), finished
let editing = null; // { id, before, adding } while Bewerken is open; `adding` is Toevoegen's unsaved wine
let scoreDraft = null; // { wineId, stars, note } while you set your score
let undo = null; // { opened, title, timer } for a few seconds after Fles open (timer set once it shows)

const UNDO_MS = 8000;
let enrichNote = null; // { kind: "ok" | "error" | "need-key", code, text } under Aanvullen
let enriched = {}; // the form values the last Aanvullen filled in, to tell them from what was typed
let enrichWaiting = false; // while Gemini is asked: Toevoegen shows it, however often it is redrawn
let enrichRun = 0; // goes up when the wine on Toevoegen is saved or dropped: a late answer is for no one

const thisYear = () => new Date().getFullYear();
const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD, local time

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const bottles = (n) => (n === 1 ? "1 fles" : `${n} flessen`);
// "2026-12-05" to "5 dec 2026".
const dateLabel = (iso) => {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso ?? "") ? new Date(`${iso}T12:00:00`) : null;
  return d ? d.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }) : iso ?? "";
};
const starText = (n) => "★".repeat(n) + "☆".repeat(5 - n);
const priceText = (p) => (p == null ? null : `€ ${p.toFixed(2).replace(".", ",")}`);
const me = () => session.account()?.email ?? "";

const LOGO = `<img class="logo" src="icons/logo.svg" width="34" height="34" alt="">`;
const LEGAL = `<p class="links"><a href="privacy.html">Privacy</a> · <a href="voorwaarden.html">Voorwaarden</a></p>`;
const GEAR = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>`;

function header(meta = "", { settings = false } = {}) {
  return `<header class="head">${LOGO}<div class="head-text"><h1>Wijnkelder</h1>${meta ? `<p class="meta">${esc(meta)}</p>` : ""}</div>
    ${settings ? `<button class="icon-btn" data-action="settings" aria-label="Instellingen">${GEAR}</button>` : ""}</header>`;
}

function show(html) {
  app.innerHTML = html;
  app.querySelector("[tabindex='-1']")?.focus();
}

// ---- Screens ----

function showSignIn() {
  show(`${header()}
    <p class="lead">Jullie wijnen, voorraad, scores en wijnadvies bij een gerecht, samen op je eigen telefoon.</p>
    <button class="btn primary" data-action="sign-in">Inloggen met Google</button>
    <p class="muted">Je kelder staat in je eigen Google Drive. De app ziet alleen de sheets die hij zelf maakt of die jij kiest.</p>
    ${LEGAL}`);
}

// An error card with one way forward (the `retry` action, so set retryAction first).
function problemCard(message, label, { primary = false } = {}) {
  return `<section class="card error" role="alert"><p tabindex="-1">${esc(message)}</p>
    <button class="btn${primary ? " primary" : ""}" data-action="retry">${label}</button></section>`;
}

// How to start: a new kelder, or the partner's. With `problem` (the remembered kelder can't be
// opened any more) it says so first, and offers to try that kelder again.
function showChoose(problem = "") {
  const name = session.account()?.firstName;
  loadPicker().catch(() => {}); // ready before the tap; the tap retries if this failed
  show(`${header()}
    ${problem
      ? `${problemCard(problem, "Opnieuw proberen")}<p>Of kies een andere kelder:</p>`
      : `<h2 tabindex="-1">${name ? `Hoi ${esc(name)}` : "Welkom"}</h2>
        <p>Hoe wil je beginnen?</p>`}
    <button class="choice" data-action="new-cellar"><b>Nieuwe kelder</b><span>Maakt een sheet "Wijnkelder" in je eigen Google Drive.</span></button>
    <button class="choice" data-action="partner-cellar"><b>Kelder van partner openen</b><span>Kies de sheet die je partner met je heeft gedeeld.</span></button>
    <p class="links"><button class="link" data-action="sign-out">Afmelden</button></p>`);
}

function showBusy(text) {
  show(`${header()}<p class="busy" role="status">${esc(text)}</p>`);
}

// ---- Offline ----

// The quiet line on the Kelder list, a wine and Gedronken while they show the stored copy.
// Online again (or online but Google out of reach), it offers to read the kelder again.
function offlineLine() {
  if (!offlineSince) return "";
  const online = isOnline();
  return `<p class="offline" role="status">${esc(storedLine(offlineSince, online))}${online
    ? ` · <button class="link" data-action="refresh">Vernieuwen</button>` : ""}</p>`;
}

// Redraws the screen the stored copy was on, after reading the kelder again or a change of
// connection. While something is being typed (the search too) only the line changes.
function redrawStored() {
  const line = app.querySelector(".offline");
  if (!line) return;
  if (document.activeElement?.matches?.("input, textarea")) {
    if (offlineSince) line.outerHTML = offlineLine();
    else line.remove();
    return;
  }
  showCurrent();
}

// The Kelder list, a wine or Gedronken, whichever the person was on.
function showCurrent() {
  if (current.name === "wine") return showWine(current.id, current.from);
  return current.name === "finished" ? showFinished() : showCellar();
}

// A short bar that says why nothing happened; the screen, and anything typed on it, stays.
// It replaces the undo bar, as an undo can't be written offline either.
function flash(text) {
  endUndo();
  app.querySelector(".toast")?.remove();
  app.insertAdjacentHTML("beforeend", `<div class="toast alert" role="alert"><span>${esc(text)}</span></div>`);
  const bar = app.lastElementChild;
  setTimeout(() => bar.remove(), 4000);
}

// Writes, and anything that asks Gemini, call this first: offline it says "Geen verbinding" and
// returns false, so the tap does nothing. Back online, the same tap works again.
function requireConnection(text = "Geen verbinding. Wijzigen kan weer zodra je online bent.") {
  if (isOnline()) return true;
  flash(text);
  return false;
}

// ---- Bottom navigation ----

// Code names from the glossary: cellar (Kelder), wineAdvice (Wat eten we), add (Toevoegen), finished (Gedronken).
const NAV_ICONS = {
  cellar: `<path d="M4 10l8-6 8 6v10H4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="9" cy="15" r="1.6" fill="currentColor"/><circle cx="15" cy="15" r="1.6" fill="currentColor"/>`,
  wineAdvice: `<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 0-3 3-3 6s1 4 3 4v8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
  add: `<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
  finished: `<path d="M5 12l4 4 10-10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
};
const NAV = [
  ["cellar", "Kelder"],
  ["wineAdvice", "Wat eten we"],
  ["add", "Toevoegen"],
  ["finished", "Gedronken"],
];

// Actions that only change the screen. They never wait on Google, so they are never locked.
const SCREEN_ACTIONS = new Set([
  "chip", "settings", "back", "choose", "wine", "wine-back", "edit", "star", "key-setup", "key-skip", "key-cancel", "hint-close",
  ...NAV.map(([key]) => `nav-${key}`),
]);

function nav(current) {
  return `<nav class="nav" aria-label="Menu">${NAV.map(([key, label]) => `
    <button data-action="nav-${key}"${key === current ? ` class="on" aria-current="page"` : ""}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${NAV_ICONS[key]}</svg>${label}</button>`).join("")}</nav>`;
}

// A type's bottle from icons/bottles.svg, in its wine colour. Without a type: a grey Bordeaux.
function bottleIcon(wineType, width = 20, height = 54) {
  const known = Object.hasOwn(WINE_TYPES, wineType ?? "");
  const type = known ? wineType : "red";
  const colour = known ? `var(--bottle-${type})` : "var(--muted)";
  return `<svg class="bottle" viewBox="0 0 24 64" width="${width}" height="${height}" aria-hidden="true" style="color:${colour}"><use href="#bottle-${type}"/></svg>`;
}

// ---- Kelder ----

// The drinkvenster on a card: its years, and whether it is nu drinken.
function drinkingWindowText(wine) {
  const { drinkFrom: from, drinkTo: to } = wine;
  const years = from != null && to != null ? `${from}–${to}` : from != null ? `vanaf ${from}` : `tot ${to}`;
  switch (drinkingWindowState(wine, thisYear())) {
    case "now": return to != null ? `nu drinken, tot ${to}` : "nu drinken";
    case "early": return years;
    case "late": return `${years}, voorbij`;
    default: return "";
  }
}

// First names by email: the kelder's, plus your own as Google gives it, before your first score saves it.
function people() {
  const account = session.account();
  const known = new Map(cellar.people);
  if (account?.firstName && !known.has(account.email.toLowerCase())) known.set(account.email.toLowerCase(), account.firstName);
  return known;
}
const nameOf = (email) => firstName(email, people());

// A wine's scores, yours first.
const wineScores = (wine) => scoresFor(cellar.scores, wine.id, { me: me(), people: people() });

// The line above a screen after a save; shown once.
function noticeHtml() {
  const html = notice ? `<p class="note" role="status">${esc(notice)}</p>` : "";
  notice = "";
  return html;
}

// Scores in short, for a card: "Alex ★4 · Sanne ★5".
function scoresShort(wine) {
  return wineScores(wine)
    .map((s) => `${nameOf(s.person)} ★${s.stars}`).join(" · ");
}

// A wine on the Kelder list or Gedronken. The card opens the wine; `extra` sits beside it.
function wineCard(wine, { from = "cellar", foot, extra = "" } = {}) {
  const where = [wine.region ?? wine.country, wine.grapes.join(", ")].filter(Boolean).join(" · ");
  const footText = foot ?? [bottles(wine.stock), drinkingWindowText(wine)].filter(Boolean).join(" · ");
  const scores = scoresShort(wine);
  return `<article class="card wine"><button class="wine-open" data-action="wine" data-id="${esc(wine.id)}" data-from="${from}">
    ${bottleIcon(wine.wineType)}
    <span class="txt"><b>${esc(wineTitle(wine) || "Naamloze wijn")}</b>${where ? `<span class="where">${esc(where)}</span>` : ""}
    <span class="foot">${esc(footText)}</span>${scores ? `<span class="stars-short">${esc(scores)}</span>` : ""}</span></button>${extra}</article>`;
}

function listHtml() {
  const top = noticeHtml();
  if (!cellar.wines.some(inStock)) {
    const finished = cellar.wines.length > 0;
    return `${top}<section class="card empty">${bottleIcon("red", 30, 80)}
      <div><h2 tabindex="-1">${finished ? "Alle flessen zijn op" : "Je kelder is nog leeg"}</h2>
      <p>${finished ? "Voeg een nieuwe wijn toe, of vul een gedronken wijn aan." : "Voeg je eerste wijn toe en houd zo bij hoeveel flessen je hebt."}</p>
      <button class="btn primary" data-action="nav-add">${finished ? "Wijn toevoegen" : "Eerste wijn toevoegen"}</button></div>
    </section>`;
  }
  const wines = visibleWines(cellar.wines, { ...view, year: thisYear() });
  if (!wines.length) {
    const why = view.chip === "drinkNow" && !cellar.wines.some((w) => inStock(w) && drinkingWindowState(w, thisYear()))
      ? " Nu drinken werkt voor wijnen met een drinkvenster, en die heeft nog geen van je wijnen."
      : "";
    return `${top}<p class="muted center">Geen wijnen gevonden.${why}</p>`;
  }
  return top + wines.map((w) => wineCard(w)).join("");
}

function chipsHtml() {
  return CHIPS.map((c) => `<button class="chip${c.key === view.chip ? " on" : ""}" data-action="chip" data-chip="${c.key}"
    aria-pressed="${c.key === view.chip}">${esc(c.label)}</button>`).join("");
}

function showCellar() {
  current = { name: "cellar" };
  endEdit();
  const { bottles: n, drinkNow } = cellarSummary(cellar.wines, thisYear());
  const tools = cellar.wines.some(inStock)
    ? `<input class="search" id="search" type="search" placeholder="Zoek wijn of gerecht…" aria-label="Zoek in je kelder"
        autocomplete="off" value="${esc(view.query)}">
      <div class="chips" role="group" aria-label="Filter">${chipsHtml()}</div>`
    : "";
  show(`${header(`${bottles(n)} · ${drinkNow} nu op hun best`, { settings: true })}
    ${offlineLine()}${installHint()}${tools}<div id="list">${listHtml()}</div>${nav("cellar")}`);
}

// How to put the app on the home screen, until it runs from there or the hint is closed.
function installHint() {
  if (isInstalled() || device.hintClosed()) return "";
  return `<section class="card hint" role="note">
    <p><b>Zet Wijnkelder op je beginscherm.</b> iPhone: tik in Safari op Deel en dan op Zet op beginscherm. Android: tik in Chrome op ⋮ en dan op App installeren.</p>
    <button class="link" data-action="hint-close">Verbergen</button></section>`;
}

// Search and chips redraw only the list, so the keyboard stays open while typing.
function refreshList() {
  app.querySelector("#list").innerHTML = listHtml();
  const chips = app.querySelector(".chips");
  if (chips) chips.innerHTML = chipsHtml();
}

// ---- Toevoegen ----

function field(key, label, values, errors, { kind = "text", inputmode, placeholder, rows = 3 } = {}) {
  const err = errors[key];
  const attrs = `id="f-${key}" name="${key}"${inputmode ? ` inputmode="${inputmode}"` : ""}`
    + `${placeholder ? ` placeholder="${esc(placeholder)}"` : ""}${err ? ` aria-invalid="true" aria-describedby="e-${key}"` : ""}`;
  const input = kind === "textarea"
    ? `<textarea ${attrs} rows="${rows}">${esc(values[key])}</textarea>`
    : `<input ${attrs} type="text" autocomplete="off" value="${esc(values[key])}">`;
  return `<div class="field"><label for="f-${key}">${label}</label>${input}${err ? `<p class="field-error" id="e-${key}">${esc(err)}</p>` : ""}</div>`;
}

function typePicker(values, errors) {
  const err = errors.wineType;
  return `<fieldset class="field types"${err ? ` aria-describedby="e-wineType"` : ""}><legend>Type</legend><div class="type-options">
    ${Object.keys(WINE_TYPES).map((code) => `<label class="type-option">
      <input type="radio" name="wineType" value="${code}"${values.wineType === code ? " checked" : ""}>
      ${bottleIcon(code, 14, 38)}<span>${esc(typeLabel(code))}</span></label>`).join("")}
    </div>${err ? `<p class="field-error" id="e-wineType">${esc(err)}</p>` : ""}</fieldset>`;
}

// The line under Aanvullen: what Gemini filled in, or why it couldn't, with a way forward.
// Shown once, like the notice above the list: the next showAdd no longer has it.
function takeEnrichNoteHtml() {
  const note = enrichNote;
  enrichNote = null;
  if (!note) return "";
  if (note.kind === "ok") return `<p class="note" role="status">${esc(note.text)}</p>`;
  const button = note.kind === "need-key"
    ? `<button class="btn" type="button" data-action="key-setup" data-from="add">Gemini-sleutel toevoegen</button>`
    : note.code === "gemini-key" ? `<button class="btn" type="button" data-action="settings">Naar Instellingen</button>` : "";
  return `<div class="card error" role="alert"><p>${esc(note.text)}</p>${button}</div>`;
}

function showAdd(values = draft ?? { stock: "1" }, errors = {}) {
  const f = (key, label, opts) => field(key, label, values, errors, opts);
  const count = Object.keys(errors).length;
  const top = editing
    ? `<header class="head"><button class="icon-btn back" data-action="wine-back" aria-label="Terug">‹</button><h1 tabindex="-1">Wijn bewerken</h1></header>`
    : `${header()}<h2 tabindex="-1">Wijn toevoegen</h2>
    <form id="enrich-form" class="enrich" novalidate>
      <label for="f-enrich">Typ de naam van de wijn en laat Gemini de rest aanvullen</label>
      <div class="enrich-row">
        <input id="f-enrich" name="enrich" type="text" autocomplete="off" placeholder="Marqués de Riscal Reserva 2019" value="${esc(values.enrich)}">
        <button class="btn primary" type="submit">Aanvullen</button>
      </div>
      <p class="muted small" id="enrich-status" role="status"></p>
    </form>
    ${takeEnrichNoteHtml()}`;
  show(`${top}
    ${count ? `<p class="card error" role="alert">Kijk nog even naar ${count === 1 ? "het veld met een melding" : "de velden met een melding"}.</p>` : ""}
    <form id="wine-form" class="form" novalidate>
      ${f("producer", "Producent", { placeholder: "Marqués de Riscal" })}
      ${f("name", "Naam", { placeholder: "Reserva" })}
      ${f("vintage", "Jaargang", { placeholder: "2019 of NV" })}
      ${typePicker(values, errors)}
      ${f("grapes", "Druiven", { placeholder: "tempranillo, graciano" })}
      <div class="pair">${f("country", "Land", { placeholder: "Spanje" })}${f("region", "Regio", { placeholder: "Rioja" })}</div>
      <div class="pair">${f("stock", "Voorraad", { inputmode: "numeric" })}${f("price", "Prijs (€)", { inputmode: "decimal", placeholder: "14,99" })}</div>
      ${f("shop", "Winkel", { placeholder: "Albert Heijn" })}
      ${f("occasion", "Cadeau of gelegenheid", { placeholder: "Van Sanne, verjaardag" })}
      <div class="pair">${f("drinkFrom", "Drinken vanaf", { inputmode: "numeric", placeholder: String(thisYear()) })}${f("drinkTo", "Drinken tot", { inputmode: "numeric", placeholder: String(thisYear() + 5) })}</div>
      ${f("description", "Beschrijving", { kind: "textarea" })}
      ${f("tastingNotes", "Proefnotities", { kind: "textarea" })}
      ${f("pairings", "Gerechten", { placeholder: "lamsbout, chorizo" })}
      <button class="btn primary" type="submit">Opslaan</button>
      ${editing ? `<button class="btn" type="button" data-action="wine-back">Annuleren</button>` : ""}
    </form>
    ${nav(editing ? null : "add")}`);
  showEnrichWaiting();
  if (count) app.querySelector("[aria-invalid], .types[aria-describedby] input")?.focus();
}

const ENRICH_WAITING = "Gemini vult de wijn aan, dat kan even duren…";

// The Aanvullen button and its status line, as they are while Gemini is asked or not.
function showEnrichWaiting() {
  const button = app.querySelector("#enrich-form [type=submit]");
  if (!button) return;
  button.disabled = enrichWaiting;
  app.querySelector("#enrich-status").textContent = enrichWaiting ? ENRICH_WAITING : "";
}

function formValues(form) {
  return Object.fromEntries([...new FormData(form).entries()].map(([k, v]) => [k, String(v)]));
}

// What is typed on Toevoegen now: the wine form and the Aanvullen field. Null when it isn't shown.
function typedOnAdd() {
  const form = app.querySelector("#wine-form");
  if (!form) return null;
  return { ...formValues(form), enrich: app.querySelector("#f-enrich")?.value ?? "" };
}

// ---- Aanvullen and the Gemini-sleutel ----

// The household's Gemini-sleutel from the kelder's Instellingen tab, or undefined.
// It lives in memory with the kelder only; an offline copy of the kelder should leave it out.
const geminiKey = () => cellar?.settings?.[GEMINI_KEY_SETTING];

// The fields Aanvullen can fill, by their Dutch name in the "Niet ingevuld" line.
const ENRICH_FIELDS = {
  producent: ["producer"], naam: ["name"], jaargang: ["vintage"], type: ["wineType"], druiven: ["grapes"],
  land: ["country"], regio: ["region"], beschrijving: ["description"], proefnotities: ["tastingNotes"],
  gerechten: ["pairings"], drinkvenster: ["drinkFrom", "drinkTo"],
};

const GEMINI_MESSAGES = {
  "gemini-key": "Gemini accepteert de Gemini-sleutel van je kelder niet. Vervang hem in Instellingen.",
  "gemini-limit": "Daglimiet van Gemini bereikt, probeer het morgen opnieuw",
  "gemini-busy": "Gemini heeft het even te druk. Probeer het over een minuut opnieuw.",
  "gemini-unusable": "Gemini gaf geen bruikbaar antwoord. Controleer de naam en probeer het opnieuw, of vul de velden zelf in.",
  offline: "Geen verbinding. Aanvullen werkt alleen met internet; de velden kun je ook zelf invullen.",
  "gemini-error": "Er ging iets mis bij Gemini. Probeer het zo opnieuw, of vul de velden zelf in.",
};

// Logs a Gemini failure and returns its code, with anything unexpected as gemini-error. Neither log
// holds the key: a GeminiError carries only Google's status and reason.
function logGeminiError(err) {
  if (err instanceof GeminiError) console.warn("Gemini:", err.message);
  else console.error(err);
  return err instanceof GeminiError && GEMINI_MESSAGES[err.code] ? err.code : "gemini-error";
}

// Gemini fills in the form from the typed name. Nothing is saved: the person checks the form first.
async function enrichWine() {
  draft = typedOnAdd() ?? draft;
  const text = draft.enrich.trim();
  if (!text) {
    enrichNote = { kind: "error", text: "Typ eerst de naam van de wijn, zoals op het etiket." };
    return showAdd(draft);
  }
  if (!requireConnection(GEMINI_MESSAGES.offline)) return;
  const key = geminiKey();
  if (!key && offlineSince) {
    // The copy kept on the phone leaves the key out: it is known again once the kelder is read.
    enrichNote = { kind: "error", text: "Je kelder komt nog uit de bewaarde kopie. Tik in de kelder op Vernieuwen en probeer het dan opnieuw." };
    return showAdd(draft);
  }
  if (!key) {
    enrichNote = { kind: "need-key", text: "Aanvullen werkt met de gratis Gemini-sleutel van je huishouden. Die is nog niet ingesteld." };
    return showAdd(draft);
  }
  enrichWaiting = true;
  showEnrichWaiting();
  app.querySelector("#enrich-form + .note, #enrich-form + .card.error")?.remove(); // the previous answer's line
  const run = enrichRun;
  let result;
  try {
    result = await enrich(key, text, { year: thisYear() });
  } catch (err) {
    result = { err };
  }
  enrichWaiting = false;
  showEnrichWaiting();
  // Screens stay free while Gemini answers. Only Toevoegen takes the answer: never Bewerken, and
  // never the next wine when this one was saved meanwhile.
  if (editing || run !== enrichRun) return;
  const onAdd = Boolean(app.querySelector("#enrich-form"));
  const typed = (onAdd && typedOnAdd()) || draft;
  if (!typed) return;
  if (result.err) {
    const code = logGeminiError(result.err);
    enrichNote = { kind: "error", code, text: GEMINI_MESSAGES[code] };
    draft = typed;
  } else {
    const { values, filled } = result;
    // What the last Aanvullen filled in and nobody changed is cleared first, so nothing of an earlier
    // wine stays behind; what the person typed stays where Gemini has nothing better.
    const stale = Object.entries(enriched).filter(([k, v]) => typed[k] === v).map(([k]) => [k, ""]);
    draft = { ...typed, ...Object.fromEntries(stale), ...values };
    enriched = values;
    const missing = Object.keys(ENRICH_FIELDS).filter((label) => !ENRICH_FIELDS[label].some((k) => filled.includes(k)));
    enrichNote = {
      kind: "ok",
      text: `Aangevuld door Gemini. Controleer de velden voor je opslaat.${missing.length ? ` Niet ingevuld: ${missing.join(", ")}.` : ""}`,
    };
  }
  if (onAdd) showAdd(draft);
}

// Where the key screen goes back to: after Nieuwe kelder ("new") the Kelder, else where it came from.
// `saved` is the line that says the key was saved, on the screen that comes next.
function keyBack(from, saved = "") {
  if (from === "add") {
    if (saved) enrichNote = { kind: "ok", text: `${saved} Tik op Aanvullen.` };
    return showAdd();
  }
  notice = saved;
  return from === "settings" ? showSettings() : showCellar();
}

// Three steps to a key in Google AI Studio, a field to paste it, and a test before saving.
function showKeySetup({ from = "new", error = "" } = {}) {
  const replacing = Boolean(geminiKey());
  show(`${header()}
    <h2 tabindex="-1">${replacing ? "Gemini-sleutel vervangen" : "Gemini instellen"}</h2>
    <p>Met een gratis Gemini-sleutel vult de app wijnen voor je aan en geeft hij wijnadvies. Iedereen met wie je de kelder deelt, gebruikt dezelfde sleutel.</p>
    <ol class="steps">
      <li>Open <a href="${GEMINI_KEY_PAGE}" target="_blank" rel="noopener">Google AI Studio</a> en log in met je Google-account.</li>
      <li>Tik op <b>Create API key</b> (zo heet de knop bij Google). Vraagt AI Studio om een project, kies er dan een of laat er een maken.</li>
      <li>Kopieer de sleutel en plak hem hieronder.</li>
    </ol>
    <form id="key-form" class="form" data-from="${esc(from)}" novalidate>
      <div class="field"><label for="f-key">Gemini-sleutel</label>
        <input id="f-key" name="key" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"${error ? ` aria-invalid="true" aria-describedby="e-key"` : ""}>
        ${error ? `<p class="field-error" id="e-key">${esc(error)}</p>` : ""}</div>
      <button class="btn primary" type="submit">Testen en opslaan</button>
    </form>
    <p class="muted small">Gratis kan het hele huishouden samen zo'n 40 keer per dag aanvullen of om wijnadvies vragen. De sleutel staat in het tabblad Instellingen van je kelder-sheet.</p>
    <p class="links">${from === "new"
      ? `<button class="link" data-action="key-skip">Overslaan, de app werkt ook zonder Gemini</button>`
      : `<button class="link" data-action="key-cancel" data-from="${esc(from)}">Annuleren</button>`}</p>`);
  if (error) app.querySelector("#f-key").focus();
}

// On the key screen a bad key is the pasted one, not the kelder's: other failures read as on Toevoegen.
const keyTestMessage = (code) => (code === "gemini-key"
  ? "Gemini accepteert deze sleutel niet. Kopieer de hele sleutel opnieuw, of maak een nieuwe in AI Studio."
  : GEMINI_MESSAGES[code]);

// Tests the pasted key with one small call, then writes it into the kelder's Instellingen tab,
// over the row it had or in a new one, found in the fresh read just before writing.
function saveKey(text, from) {
  const key = cleanKey(text);
  if (!key) return showKeySetup({ from, error: "Dit lijkt geen Gemini-sleutel. Kopieer de hele sleutel uit AI Studio en plak hem opnieuw." });
  return write("De sleutel wordt getest…", () => saveKey(text, from), async (token, fresh) => {
    try {
      await testKey(key);
    } catch (err) {
      if (!(err instanceof GeminiError)) throw err;
      return showKeySetup({ from, error: keyTestMessage(logGeminiError(err)) });
    }
    showBusy("De sleutel wordt opgeslagen…");
    const sheetId = fresh.sheetIds[TABS.settings];
    await applyRequests(token, session.cellarId(), [settingRequest(sheetId, fresh.settingRows, GEMINI_KEY_SETTING, key)]);
    cellar.settings = { ...cellar.settings, [GEMINI_KEY_SETTING]: key };
    keyBack(from, from === "add" ? "Gemini-sleutel opgeslagen." : "Gemini-sleutel opgeslagen. Aanvullen werkt nu op Toevoegen.");
  }, [TABS.settings]);
}

// The same producer, name and vintage is already in the kelder: add bottles, or save it apart.
function showDuplicate(wine, existing) {
  pending = { wine };
  const status = existing.stock > 0 ? `nu ${bottles(existing.stock)}` : "gedronken";
  show(`${header()}
    <section class="card">
      <h2 tabindex="-1">Deze wijn staat al in je kelder</h2>
      <p><b>${esc(wineTitle(existing))}</b>, ${esc(status)}.</p>
      <button class="btn primary" data-action="dup-add">${bottles(wine.stock)} erbij doen</button>
      <button class="btn" data-action="dup-new">Toch als aparte wijn opslaan</button>
    </section>
    <p class="links"><button class="link" data-action="nav-add">Terug naar het formulier</button></p>`);
}

// ---- Wijn (detail) ----

// One row of the field list; an empty field shows a dash, so Bewerken shows what's missing.
const fieldRow = (label, value) =>
  `<div><dt>${label}</dt><dd>${value == null || value === "" ? `<span class="muted">—</span>` : esc(value)}</dd></div>`;

const textBlock = (t) => (t ? `<p>${esc(t)}</p>` : `<p class="muted">—</p>`);

function scoresHtml(wine) {
  const others = wineScores(wine).filter((s) => s.person !== me().toLowerCase());
  const mine = ownScore(cellar.scores, wine.id, me());
  const draftHere = scoreDraft?.wineId === wine.id ? scoreDraft : null;
  const stars = draftHere?.stars ?? mine?.stars ?? 0;
  const note = draftHere?.note ?? mine?.note ?? "";
  const starButtons = [1, 2, 3, 4, 5].map((n) => `<button type="button" class="star${n <= stars ? " on" : ""}"
    data-action="star" data-stars="${n}" role="radio" aria-checked="${n === stars}"
    aria-label="${n} ${n === 1 ? "ster" : "sterren"}">★</button>`).join("");
  const otherScores = others.map((s) => `<div class="score">
      <p><b>${esc(nameOf(s.person))}</b> <span class="stars" aria-label="${s.stars} van 5 sterren">${starText(s.stars)}</span></p>
      ${s.note ? `<p class="score-note">${esc(s.note)}</p>` : ""}</div>`).join("");
  return `<section class="card scores"><h2>Scores</h2>
    ${otherScores || `<p class="muted">${mine ? "Nog geen score van je partner." : "Nog geen scores."}</p>`}
    <form id="score-form" class="score-form" novalidate>
      <p class="score-label"><b>Jouw score</b> <span class="muted small">${esc(nameOf(me()))}</span></p>
      <div class="star-row" role="radiogroup" aria-label="Jouw score">${starButtons}</div>
      <label class="sr" for="score-note">Notitie bij je score</label>
      <textarea id="score-note" name="note" rows="2" maxlength="500" placeholder="Korte notitie (mag leeg blijven)">${esc(note)}</textarea>
      <button class="btn primary" type="submit"${stars ? "" : " disabled"}>${mine ? "Score bijwerken" : "Score opslaan"}</button>
    </form></section>`;
}

function showWine(id, from = "cellar") {
  const wine = cellar?.wines.find((w) => w.id === id);
  if (!wine) return from === "finished" ? showFinished() : showCellar();
  current = { name: "wine", id, from };
  endEdit();
  const opened = openedFor(cellar.opened, wine.id);
  const where = [wine.wineType ? typeLabel(wine.wineType) : null, wine.region, wine.country].filter(Boolean).join(" · ");
  const top = noticeHtml();
  const title = [wine.name ?? wine.producer ?? "Naamloze wijn", wine.vintage].filter((p) => p != null).join(" ");
  const drinkingWindowLine = drinkingWindowText(wine);
  const pairings = wine.pairings.length
    ? `<ul class="tags">${wine.pairings.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : `<p class="muted">—</p>`;
  const drinkingWindowYears = [wine.drinkFrom, wine.drinkTo].some((y) => y != null) ? `${wine.drinkFrom ?? "…"}–${wine.drinkTo ?? "…"}` : null;
  show(`<header class="head"><button class="icon-btn back" data-action="back" aria-label="Terug">‹</button>
      <h1 tabindex="-1">${from === "finished" ? "Gedronken" : "Wijn"}</h1></header>
    ${offlineLine()}${top}
    <section class="card wine-top">${bottleIcon(wine.wineType, 30, 80)}
      <div class="txt">${wine.producer && wine.name ? `<p class="muted">${esc(wine.producer)}</p>` : ""}
        <h2>${esc(title)}</h2>
        ${where ? `<p class="muted">${esc(where)}</p>` : ""}
        <p class="stock">${wine.stock > 0 ? bottles(wine.stock) : "Gedronken, geen flessen meer"}${drinkingWindowLine ? ` · ${esc(drinkingWindowLine)}` : ""}</p>
      </div></section>
    <div class="actions">
      <button class="btn primary" data-action="open-bottle"${wine.stock > 0 ? "" : " disabled"}>Fles open</button>
      <button class="btn" data-action="add-one" data-id="${esc(wine.id)}">+1 fles</button>
    </div>
    ${scoresHtml(wine)}
    <section class="card"><h2>Beschrijving</h2>${textBlock(wine.description)}
      <h2>Proefnotities</h2>${textBlock(wine.tastingNotes)}
      <h2>Gerechten</h2>${pairings}</section>
    <section class="card"><dl class="fields">
      ${fieldRow("Producent", wine.producer)}${fieldRow("Naam", wine.name)}${fieldRow("Jaargang", wine.vintage)}
      ${fieldRow("Type", wine.wineType ? typeLabel(wine.wineType) : null)}${fieldRow("Druiven", wine.grapes.join(", "))}
      ${fieldRow("Land", wine.country)}${fieldRow("Regio", wine.region)}${fieldRow("Voorraad", bottles(wine.stock))}
      ${fieldRow("Drinkvenster", drinkingWindowYears)}${fieldRow("Prijs", priceText(wine.price))}${fieldRow("Winkel", wine.shop)}
      ${fieldRow("Cadeau of gelegenheid", wine.occasion)}${fieldRow("Toegevoegd", dateLabel(wine.added))}
    </dl></section>
    <section class="card"><h2>Geopend</h2>
      ${opened.length
        ? `<ul class="opened">${opened.map((o) => `<li>${esc(dateLabel(o.date))} · ${esc(nameOf(o.person))}</li>`).join("")}</ul>`
        : `<p class="muted">Nog geen fles geopend.</p>`}</section>
    <button class="btn" data-action="edit">Bewerken</button>
    <a class="btn" href="${esc(googleSearchUrl(wine))}" target="_blank" rel="noopener">Zoek op Google</a>
    ${undoHtml()}
    ${nav(from)}`);
}

// The bar after Fles open, with Ongedaan maken, while the undo lasts.
function undoHtml() {
  return undo ? `<div class="toast undo" role="status"><span>Fles geopend: ${esc(undo.title)}</span>
    <button data-action="undo-open">Ongedaan maken</button></div>` : "";
}

// The undo window starts once the bar is on screen, not while the kelder is still being read.
function armUndo() {
  if (!undo) return;
  undo.timer = setTimeout(() => {
    undo = null;
    app.querySelector(".toast.undo")?.remove();
  }, UNDO_MS);
}

function endUndo() {
  clearTimeout(undo?.timer);
  undo = null;
}

// ---- Gedronken ----

function showFinished() {
  current = { name: "finished" };
  endEdit();
  const wines = finishedWines(cellar.wines, cellar.opened);
  const top = noticeHtml();
  const cards = wines.map((wine) => {
    const dates = openedFor(cellar.opened, wine.id).map((o) => dateLabel(o.date));
    const foot = dates.length ? `Geopend: ${dates.slice(0, 3).join(", ")}${dates.length > 3 ? " …" : ""}` : "Geen flessen meer";
    return wineCard(wine, {
      from: "finished",
      foot,
      extra: `<button class="mini" data-action="add-one" data-id="${esc(wine.id)}" aria-label="+1 fles: ${esc(wineTitle(wine))}">+1 fles</button>`,
    });
  }).join("");
  show(`${header(wines.length === 1 ? "1 wijn gedronken" : `${wines.length} wijnen gedronken`, { settings: true })}
    ${offlineLine()}<h2 tabindex="-1">Gedronken</h2>
    ${top}
    ${cards || `<section class="card"><p>Nog niets gedronken. Wijnen waarvan alle flessen op zijn, komen hier met jullie scores.</p></section>`}
    ${nav("finished")}`);
}

// Wat eten we comes in a later release.
function showSoon(key, title, text) {
  show(`${header()}<section class="card"><h2 tabindex="-1">${title}</h2><p>${text}</p>
    <p class="muted small">Komt in een volgende update.</p></section>${nav(key)}`);
}

// The kelder is known but the Google token ran out: one tap renews it (a popup needs a tap).
function showReconnect() {
  const account = session.account();
  show(`${header("", { settings: true })}
    <section class="card">
      <h2 tabindex="-1">Welkom terug</h2>
      <p>Google vraagt om even opnieuw te verbinden.</p>
      <button class="btn primary" data-action="reconnect">Doorgaan als ${esc(account.email)}</button>
    </section>`);
}

// The stored copy of the kelder leaves the key out, so there the key is unknown, not missing.
function geminiRow() {
  const key = geminiKey();
  const unknown = !key && offlineSince;
  const state = key ? `Ingesteld, eindigt op ${esc(keyHint(key))}` : unknown ? "Te zien als je kelder is vernieuwd" : "Niet ingesteld";
  return `<div><span class="muted small">Gemini-sleutel</span><b>${state}</b>
    <button class="link" data-action="key-setup" data-from="settings">${key || unknown ? "Vervangen" : "Toevoegen"}</button></div>`;
}

function showSettings() {
  const account = session.account();
  const id = session.cellarId();
  const theme = device.theme();
  show(`<header class="head"><button class="icon-btn back" data-action="back" aria-label="Terug">‹</button><h1 tabindex="-1">Instellingen</h1></header>
    ${noticeHtml()}
    <section class="card rows">
      <div><span class="muted small">Ingelogd als</span><b>${esc(account.name)}</b><span class="muted">${esc(account.email)}</span></div>
      ${id ? `<div><span class="muted small">Kelder</span><b>${esc(cellar?.title ?? "Wijnkelder")}</b></div>` : ""}
      ${cellar ? geminiRow() : ""}
      <div><label class="muted small" for="theme">Thema op deze telefoon</label>
        <select id="theme">${THEMES.map((t) => `<option value="${t.key}"${t.key === theme ? " selected" : ""}>${esc(t.label)}</option>`).join("")}</select></div>
    </section>
    ${id ? `<section class="card">
      <h2>Deel met je partner</h2>
      <p>Tik in Google Sheets op Delen en voeg het Google-adres van je partner toe als bewerker. Je partner kiest daarna in de app <b>Kelder van partner openen</b>.</p>
      <a class="btn" href="${esc(sheetUrl(id))}" target="_blank" rel="noopener">Openen in Google Sheets</a>
    </section>` : ""}
    <button class="btn" data-action="sign-out">Afmelden</button>
    ${LEGAL}`);
}

// ---- Errors ----

const MESSAGES = {
  cancelled: "Inloggen is afgebroken.",
  "popup-blocked": "Je browser hield het inlogvenster van Google tegen. Sta pop-ups toe voor deze site en probeer het opnieuw.",
  "no-drive-access": "Wijnkelder heeft toegang tot Google Drive nodig om je kelder te bewaren. Vink die toegang aan als Google erom vraagt.",
  expired: "Je verbinding met Google is verlopen. Log even opnieuw in.",
  offline: "Geen verbinding. Controleer je internet en probeer het opnieuw.",
  "read-only": "Je mag deze kelder alleen bekijken. Vraag de eigenaar om je in Google Sheets bewerker van de sheet te maken en probeer het dan opnieuw.",
  "no-columns": "In het tabblad Wijnen ontbreken de kolomkoppen 'naam' en 'producent' in rij 1. Zet de kolomkoppen terug in de eerste rij van je sheet en probeer het opnieuw.",
  "not-found": "Je kelder kan niet worden geopend. Misschien is de sheet verwijderd of staat hij in de prullenbak van Google Drive, of is hij niet meer met je gedeeld. Haal hem terug, vraag je partner hem opnieuw te delen, of kies een andere kelder.",
  "not-a-cellar": "Deze sheet is geen Wijnkelder: de tabbladen Wijnen, Scores, Geopend en Instellingen ontbreken.",
};

// A sheet just picked in the file picker that can't be used as the kelder.
const PICK_MESSAGES = {
  "not-found": "Deze sheet kan niet worden geopend. Misschien staat hij in de prullenbak van Google Drive.",
  "not-a-cellar": MESSAGES["not-a-cellar"],
  unknown: "Er ging iets mis bij Google. Probeer het zo opnieuw.",
};

// Each error offers a way forward: the retry that fits. A kelder that can't be opened any more
// (deleted, or no longer shared) leads to the choice screen. With a kelder open, a way back to
// it too (an unsaved wine stays in the form).
function showError(err, retry) {
  const code = err instanceof AppError && MESSAGES[err.code] ? err.code : "unknown";
  if (code === "unknown") console.error(err);
  // The write landed and only the read after it failed: the retry reads, it never writes again.
  const landed = Boolean(err?.afterWrite);
  retryAction = landed ? () => openCellar() : retry;
  if (code === "not-found" || code === "not-a-cellar") {
    cellar = null;
    offlineStore.clear(); // a kelder that can't be opened any more doesn't open offline either
    offlineSince = null;
    return showChoose(MESSAGES[code]);
  }
  const signedIn = Boolean(session.account());
  const retryLabel = ["cancelled", "popup-blocked", "no-drive-access", "expired"].includes(code) ? "Opnieuw inloggen" : "Opnieuw proberen";
  const below = cellar
    ? `<p class="links"><button class="link" data-action="nav-cellar">Terug naar de kelder</button></p>`
    : signedIn ? `<p class="links"><button class="link" data-action="sign-out">Afmelden</button></p>` : LEGAL;
  show(`${header()}
    <section class="card error" role="alert">
      ${landed ? `<p>Je wijziging is opgeslagen, maar je kelder kon daarna niet opnieuw worden gelezen.</p>` : ""}
      <p>${esc(MESSAGES[code])}</p>
      <button class="btn primary" data-action="retry">${retryLabel}</button>
    </section>
    ${below}`);
}

let retryAction = start;

// ---- Flow ----

// Signs in (or renews the token) from a tap, and records who signed in.
async function signInFromTap() {
  const token = await signIn({ hint: session.account()?.email });
  const account = await getAccount(token.accessToken);
  session.signedIn(account, token);
  return token.accessToken;
}

async function tokenFromTap() {
  return session.token() ?? signInFromTap();
}

// Rows typed into the sheet by hand got an id on reading; write it back so it stays the same.
// Best effort: if it fails, the next read tries again. Without an id column there's nowhere to keep it.
// The rows are read again just before, and an id is only written onto a row that still holds the same
// wine, so a sheet sorted or trimmed on the other phone never gets an id in another wine's row.
async function keepIds(token) {
  const unkept = cellar.wines.filter((w) => w.idIsNew);
  if (!unkept.length || !cellRange(cellar.header, "id", 2)) return;
  try {
    const fresh = adoptIds(await readTabs(token, session.cellarId(), [TABS.wines], cellar.sheetIds), cellar.wines);
    const ids = new Set(unkept.map((w) => w.id));
    const rows = fresh.wines.filter((w) => w.idIsNew && ids.has(w.id));
    if (!rows.length) return;
    await updateWineCells(token, session.cellarId(), fresh.header, rows.map((w) => ({ row: w.row, key: "id", value: w.id })));
    const kept = new Set(rows.map((w) => w.id));
    unkept.filter((w) => kept.has(w.id)).forEach((w) => delete w.idIsNew);
  } catch (err) {
    console.warn("Could not write wine ids back", err);
  }
}

// Keeps the kelder just read on the phone, for reading offline.
function keep(cellarId) {
  offlineStore.save(me(), cellarId, cellar);
  offlineSince = null;
}

// Reads the kelder and keeps a copy on the phone.
async function readAndKeep(token) {
  cellar = await readCellar(token, session.cellarId());
  keep(session.cellarId());
}

// No connection: the copy from the last read, if this phone has one for this account and kelder.
function showStored() {
  const copy = offlineStore.load(me(), session.cellarId());
  if (!copy) return false;
  cellar = copy.cellar;
  offlineSince = copy.savedAt;
  showCellar();
  return true;
}

async function openCellar(token = session.token(), next = showCellar) {
  // Offline the stored copy opens at once, even after the Google token ran out.
  if (!isOnline() && showStored()) return;
  if (!token) return showReconnect();
  showBusy("Je kelder wordt geopend…");
  try {
    await readAndKeep(token);
    await keepIds(token);
    next();
  } catch (err) {
    // The phone said online, but Google couldn't be reached.
    if (err.code === "offline" && showStored()) return;
    if (err.code === "expired") {
      session.tokenExpired();
      return showReconnect();
    }
    showError(err, () => openCellar());
  }
}

// After a write: read the kelder again and say what changed, on the screen the write came from.
// From Toevoegen (`list`), the typed wine is forgotten and the whole list shows. `wrote: false` when
// nothing was written after all. A read that fails after a write is marked, so its retry only reads.
async function saved(token, message, { list = false, wrote = true } = {}) {
  if (list && wrote) forgetDraft();
  try {
    await readAndKeep(token);
  } catch (err) {
    if (wrote) err.afterWrite = true;
    throw err;
  }
  await keepIds(token);
  notice = message;
  if (list || current.name === "cellar") {
    view = { query: "", chip: "all" };
    return showCellar();
  }
  return showCurrent();
}

// Every write: a token first (from the tap, so Google's popup may open), then a fresh read of the
// tabs it changes just before writing, so two phones don't undo each other's bottles.
// A failure offers `retry`; an expired token asks for a tap.
async function write(busyText, retry, task, tabs = [TABS.wines]) {
  if (!requireConnection()) return;
  try {
    const token = await tokenFromTap();
    showBusy(busyText);
    const fresh = await readTabs(token, session.cellarId(), tabs, cellar.sheetIds);
    await task(token, adoptIds(fresh, cellar.wines));
  } catch (err) {
    if (err.code === "expired") session.tokenExpired();
    showError(err, retry);
  }
}

// The wine on Toevoegen is saved or dropped: forget what was typed, what Aanvullen filled in, and
// any Aanvullen answer still on its way.
function forgetDraft() {
  draft = null;
  pending = null;
  enriched = {};
  enrichNote = null;
  enrichRun += 1;
}

// The wine is no longer in the sheet (removed on the other phone): back to the list.
async function wineGone(token) {
  await saved(token, "Deze wijn staat niet meer in je kelder.", { list: true, wrote: false });
}

async function addWine(token, cols, wine) {
  // Without these columns the row would be saved empty (a title above the header row, say).
  // An emptied tab is fine: it gets its header row back with the wine.
  if (cols.length && !cellRange(cols, "name", 2) && !cellRange(cols, "producer", 2)) throw new AppError("no-columns");
  const row = { ...wine, id: newWineId(), added: today() };
  await appendWine(token, session.cellarId(), cols, row);
  await saved(token, `${wineTitle(row)} staat in je kelder.`, { list: true });
}

// Saves the form. The fresh read lets the duplicate check see the other phone's wines too.
function saveWine(values) {
  if (editing) return saveEdit(values);
  draft = values;
  const { wine, errors } = wineFromForm(values, { year: thisYear() });
  if (Object.keys(errors).length) return showAdd(values, errors);
  return write("De wijn wordt opgeslagen…", () => saveWine(values), async (token, { header: cols, wines }) => {
    const existing = findDuplicate(wines, wine);
    if (existing) return showDuplicate(wine, existing);
    await addWine(token, cols, wine);
  });
}

// Adds the new bottles to the wine already there, found again in the fresh read.
function addToExisting() {
  const { wine } = pending;
  return write("De flessen worden toegevoegd…", addToExisting, async (token, { header: cols, wines }) => {
    const existing = findDuplicate(wines, wine);
    if (!existing) return addWine(token, cols, wine); // removed meanwhile: save it as new
    const total = existing.stock + wine.stock;
    const changes = [{ row: existing.row, key: "stock", value: total }];
    if (existing.idIsNew) changes.push({ row: existing.row, key: "id", value: existing.id });
    await updateWineCells(token, session.cellarId(), cols, changes);
    await saved(token, `${wineTitle(existing)}: nu ${bottles(total)}.`, { list: true });
  });
}

// Bewerken: writes only the fields the person changed, onto the wine as it is now in the sheet.
function saveEdit(values) {
  draft = values;
  const { id, before } = editing;
  const { wine, errors } = wineFromForm(values, { year: thisYear(), minStock: 0 });
  if (Object.keys(errors).length) return showAdd(values, errors);
  return write("De wijn wordt opgeslagen…", () => saveEdit(values), async (token, fresh) => {
    const now = fresh.wines.find((w) => w.id === id);
    if (!now) return wineGone(token);
    const changes = changedFields(before, wine)
      .map((key) => ({ key, request: wineCellRequest(fresh.sheetIds[TABS.wines], fresh.header, now.row, key, wine[key]) }));
    const requests = changes.map((c) => c.request).filter(Boolean);
    // A changed field whose column is gone from the sheet can't be saved: say which.
    const lost = changes.filter((c) => !c.request).map((c) => wineHeader(c.key));
    const lostLine = lost.length ? `Niet opgeslagen: ${lost.join(", ")} (de kolom ontbreekt in je sheet).` : "";
    const savedLine = requests.length ? "Wijzigingen opgeslagen." : lost.length ? "" : "Niets veranderd.";
    await applyRequests(token, session.cellarId(), requests.length ? [...requests, ...idRequests(fresh, now)] : []);
    // Bewerken ends when the wine shows again, so a retry after a failed read still knows what it edits.
    await saved(token, [savedLine, lostLine].filter(Boolean).join(" "), { wrote: requests.length > 0 });
  });
}

function startEdit() {
  const wine = cellar.wines.find((w) => w.id === current.id);
  if (!wine) return showCellar();
  const values = wineToForm(wine);
  // Compare against the form's own reading of the wine, so an untouched field never counts as changed.
  // Bewerken borrows the form: a wine typed on Toevoegen and not saved yet waits in `adding`.
  editing = { id: wine.id, before: wineFromForm(values, { year: thisYear(), minStock: 0 }).wine, adding: draft };
  draft = null;
  showAdd(values);
}

// Bewerken is over: the wine that was being typed on Toevoegen is the draft again.
function endEdit() {
  if (!editing) return;
  draft = editing.adding ?? null;
  editing = null;
}

function leaveEdit() {
  endEdit();
  showWine(current.id, current.from);
}

// Fles open: voorraad −1 and a row in Geopend, in one write. Undo stays offered for a few seconds.
function openBottle() {
  const { id } = current;
  endUndo();
  return write("De fles wordt geopend…", openBottle, async (token, fresh) => {
    const plan = openBottlePlan(fresh, { wineId: id, me: me(), date: today() });
    if (!plan) {
      return fresh.wines.some((w) => w.id === id) ? saved(token, "Er zijn geen flessen meer van deze wijn.", { wrote: false }) : wineGone(token);
    }
    await applyRequests(token, session.cellarId(), plan.requests);
    undo = { opened: plan.opened, title: wineTitle(plan.wine) };
    try {
      await saved(token, plan.stock > 0 ? `Nog ${bottles(plan.stock)} over.` : "Dat was de laatste fles. De wijn staat nu bij Gedronken.");
    } finally {
      armUndo();
    }
  }, [TABS.wines, TABS.opened]);
}

// Undo takes what was opened as an argument, so the retry after a failed write still knows it.
function undoOpen(opened = undo?.opened) {
  if (!opened) return;
  endUndo();
  return write("De fles gaat terug in de kelder…", () => undoOpen(opened), async (token, fresh) => {
    const plan = undoOpenPlan(fresh, opened);
    if (!plan) return wineGone(token);
    await applyRequests(token, session.cellarId(), plan.requests);
    const undone = plan.requests.length > 0;
    await saved(token, undone ? `Ongedaan gemaakt: weer ${bottles(plan.stock)}.` : `Deze fles stond al terug: ${bottles(plan.stock)}.`, { wrote: undone });
  }, [TABS.wines, TABS.opened]);
}

// +1 fles, from the wine or from Gedronken: brings a gedronken wine back to the kelder.
function addOne(button) {
  const id = button.dataset.id;
  const again = () => addOne(button);
  return write("De fles wordt toegevoegd…", again, async (token, fresh) => {
    const plan = addBottlePlan(fresh, id);
    if (!plan) return wineGone(token);
    await applyRequests(token, session.cellarId(), plan.requests);
    await saved(token, plan.stock === 1 ? `${wineTitle(plan.wine)} is terug in je kelder.` : `Nu ${bottles(plan.stock)}.`);
  });
}

// Your score: tapping a star only changes the screen; Opslaan writes it.
function pickStar(button) {
  const note = app.querySelector("#score-note")?.value ?? "";
  scoreDraft = { wineId: current.id, stars: Number(button.dataset.stars), note };
  const form = app.querySelector("#score-form");
  form.querySelectorAll(".star").forEach((star) => {
    const n = Number(star.dataset.stars);
    star.classList.toggle("on", n <= scoreDraft.stars);
    star.setAttribute("aria-checked", String(n === scoreDraft.stars));
  });
  form.querySelector("[type=submit]").disabled = false;
}

function saveScore(note) {
  const wineId = current.id;
  const stars = scoreDraft?.wineId === wineId ? scoreDraft.stars : ownScore(cellar.scores, wineId, me())?.stars;
  if (!stars) return;
  scoreDraft = { wineId, stars, note };
  return write("Je score wordt opgeslagen…", () => saveScore(note), async (token, fresh) => {
    if (!fresh.wines.some((w) => w.id === wineId)) return wineGone(token);
    const requests = saveScoreRequests(fresh, {
      wineId, me: me(), myName: session.account()?.firstName, stars, note, date: today(),
    });
    await applyRequests(token, session.cellarId(), requests);
    scoreDraft = null;
    await saved(token, "Je score is opgeslagen.");
  }, [TABS.wines, TABS.scores, TABS.settings]);
}

function addAsSeparate() {
  const { wine } = pending;
  return write("De wijn wordt opgeslagen…", addAsSeparate, (token, { header: cols }) => addWine(token, cols, wine));
}

async function newCellar() {
  if (!requireConnection("Geen verbinding. Een kelder maken kan alleen met internet.")) return;
  try {
    const token = await tokenFromTap(); // first, while the tap still allows a popup
    showBusy("Je kelder wordt gemaakt in je Google Drive…");
    session.rememberCellar(await createCellar(token));
    await openCellar(token, () => showKeySetup({ from: "new" }));
  } catch (err) {
    if (err.code === "expired") {
      session.tokenExpired(); // the retry button is a new tap, so it may open Google's popup
    }
    showError(err, newCellar);
  }
}

// The partner's kelder: pick the shared sheet in Google's file picker, check it's a kelder,
// then remember it on this phone like a new one.
async function partnerCellar() {
  if (!requireConnection("Geen verbinding. Een kelder openen kan alleen met internet.")) return;
  try {
    const token = await tokenFromTap();
    let id;
    try {
      id = await pickSheet(token);
    } catch (err) {
      if (err.code === "cancelled") return; // closed the picker: stay on the choice screen
      throw err;
    }
    showBusy("De kelder wordt geopend…");
    try {
      cellar = await readCellar(token, id);
    } catch (err) {
      if (!PICK_MESSAGES[err.code]) throw err;
      retryAction = partnerCellar;
      return show(`${header()}
        ${problemCard(`${PICK_MESSAGES[err.code]} Kies de sheet die je partner met je deelde.`, "Andere sheet kiezen", { primary: true })}
        <p class="links"><button class="link" data-action="choose">Terug</button></p>`);
    }
    session.rememberCellar(id);
    keep(id);
    await keepIds(token);
    showCellar();
  } catch (err) {
    if (err.code === "expired") session.tokenExpired();
    cellar = null;
    showError(err, partnerCellar);
  }
}

async function signInAndRoute() {
  try {
    const token = await signInFromTap();
    if (session.cellarId()) await openCellar(token);
    else showChoose();
  } catch (err) {
    showError(err, signInAndRoute);
  }
}

function start() {
  if (!session.account()) return showSignIn();
  if (session.cellarId()) return openCellar();
  showChoose();
}

const actions = {
  "sign-in": signInAndRoute,
  reconnect: signInAndRoute,
  // Vernieuwen on the stored copy: read the kelder again, with one tap to Google if the token ran out.
  refresh: () => (session.token() ? openCellar() : signInAndRoute()),
  "new-cellar": newCellar,
  "partner-cellar": partnerCellar,
  choose: () => showChoose(),
  retry: () => retryAction(),
  settings: showSettings,
  back: () => {
    if (!cellar) return start();
    if (current.name === "wine" && current.from === "finished") return showFinished();
    return showCellar();
  },
  wine: (button) => {
    scoreDraft = null;
    endUndo();
    showWine(button.dataset.id, button.dataset.from);
  },
  "wine-back": leaveEdit,
  edit: startEdit,
  star: pickStar,
  "open-bottle": openBottle,
  "undo-open": () => undoOpen(),
  "add-one": addOne,
  chip: (button) => {
    view.chip = button.dataset.chip;
    refreshList();
  },
  "nav-cellar": () => (cellar ? showCellar() : start()),
  "nav-add": () => {
    if (editing) endEdit();
    showAdd();
  },
  "nav-wineAdvice": () => showSoon("wineAdvice", "Wat eten we", "Typ een gerecht en krijg wijnadvies uit je eigen kelder."),
  "nav-finished": () => (cellar ? showFinished() : start()),
  "hint-close": (button) => {
    device.closeHint();
    button.closest(".hint").remove();
  },
  "key-setup": (button) => showKeySetup({ from: button.dataset.from }),
  "key-skip": () => showCellar(),
  "key-cancel": (button) => keyBack(button.dataset.from),
  "dup-add": addToExisting,
  "dup-new": addAsSeparate,
  "sign-out": () => {
    session.signedOut();
    offlineStore.clear();
    offlineSince = null;
    cellar = null;
    editing = null;
    forgetDraft();
    scoreDraft = null;
    endUndo();
    showSignIn();
  },
};

// Taps that open a Google window may always start over: if Google never reports a closed popup
// or picker, they'd stay locked.
const SIGN_IN = new Set(["sign-in", "reconnect", "refresh", "retry", "partner-cellar"]);
const locked = { write: false, enrich: false };

// One tap at a time: no second kelder or second wine from a double tap. Screen changes are never
// locked, and without a token a waiting tap is stuck at Google's popup, so a new one may start over
// (its sign-in replaces the old popup) instead of leaving the app dead.
// Aanvullen has its own lock: it waits on Gemini for up to a minute, and Opslaan must work meanwhile.
async function run(name, button, task) {
  if (SCREEN_ACTIONS.has(name)) return task();
  const lock = name === "enrich" ? "enrich" : "write";
  if (locked[lock] && (lock === "enrich" || (!SIGN_IN.has(name) && session.token()))) return;
  locked[lock] = true;
  button.disabled = true;
  try {
    await task();
  } finally {
    locked[lock] = false;
    if (button.isConnected) button.disabled = false;
  }
}

app.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  const action = button && actions[button.dataset.action];
  if (action) run(button.dataset.action, button, () => action(button));
});

app.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  const button = form.querySelector("[type=submit]");
  if (form.id === "enrich-form") return run("enrich", button, enrichWine);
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
  if (!editing && event.target.closest("#wine-form, #enrich-form")) draft = typedOnAdd() ?? draft;
  if (event.target.id !== "search") return;
  view.query = event.target.value;
  refreshList();
});

// The bottle pictograms must be inline in the page for their gradients to render.
fetch("icons/bottles.svg")
  .then((r) => (r.ok ? r.text() : ""))
  .then((svg) => document.body.insertAdjacentHTML("afterbegin", svg))
  .catch(() => {});

// Back online with the stored copy on screen: read the kelder again and redraw. Without a valid
// token, or if Google is still out of reach, the copy stays and its line offers Vernieuwen.
async function backOnline() {
  if (!offlineSince || !cellar) return;
  const token = session.token();
  const who = me();
  const cellarId = session.cellarId();
  if (token) {
    try {
      const fresh = await readCellar(token, cellarId);
      // Signed out, or another kelder opened, while this read was on its way: drop it.
      if (me() !== who || session.cellarId() !== cellarId || !offlineSince) return;
      cellar = fresh;
      keep(cellarId);
      await keepIds(token);
    } catch (err) {
      if (err.code === "expired") session.tokenExpired();
    }
  }
  redrawStored();
}
window.addEventListener("online", () => backOnline());
window.addEventListener("offline", () => redrawStored());

loadGis().catch(() => {}); // ready before the first tap; a tap retries if this failed
start();
