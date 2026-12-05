// The pieces every screen is built from: escaping, Dutch wording for counts, dates and prices, the
// header, the bottom navigation, the bottle pictogram, form fields and the error card.
// Pure functions only (they return HTML text), so Node's test runner can check them.
import { WINE_TYPES } from "./sheets.js";
import { drinkingWindowState, typeLabel } from "./cellar.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const bottles = (n) => (n === 1 ? "1 fles" : `${n} flessen`);

// "2026-12-05" to "5 dec 2026". Anything else stays as it is.
export const dateLabel = (iso) => {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso ?? "") ? new Date(`${iso}T12:00:00`) : null;
  return d ? d.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }) : iso ?? "";
};
export const starText = (n) => "★".repeat(n) + "☆".repeat(5 - n);
export const priceText = (p) => (p == null ? null : `€ ${p.toFixed(2).replace(".", ",")}`);

// The drinkvenster on a card: its years, and whether it is nu drinken.
export function drinkingWindowText(wine, year) {
  const { drinkFrom: from, drinkTo: to } = wine;
  const years = from != null && to != null ? `${from}–${to}` : from != null ? `vanaf ${from}` : `tot ${to}`;
  switch (drinkingWindowState(wine, year)) {
    case "now": return to != null ? `nu drinken, tot ${to}` : "nu drinken";
    case "early": return years;
    case "late": return `${years}, voorbij`;
    default: return "";
  }
}

const LOGO = `<img class="logo" src="icons/logo.svg" width="34" height="34" alt="">`;
export const LEGAL = `<p class="links"><a href="privacy.html">Privacy</a> · <a href="voorwaarden.html">Voorwaarden</a></p>`;
const GEAR = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>`;

const BARS = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M4 3.5v17"/><g fill="currentColor"><rect x="7" y="5" width="10" height="3.6" rx="1.3"/><rect x="7" y="10.2" width="13" height="3.6" rx="1.3"/><rect x="7" y="15.4" width="6" height="3.6" rx="1.3"/></g></svg>`;

// The app's header: the logo and name, a line under it, and the ways to Overzicht (`overview`,
// the Kelder list only) and Instellingen, as icon buttons at the right, Overzicht first.
export function header(meta = "", { settings = false, overview = false } = {}) {
  return `<header class="head">${LOGO}<div class="head-text"><h1>Wijnkelder</h1>${meta ? `<p class="meta">${esc(meta)}</p>` : ""}</div>
    ${overview ? `<button class="icon-btn" data-action="overview" aria-label="Overzicht">${BARS}</button>` : ""}${settings ? `<button class="icon-btn" data-action="settings" aria-label="Instellingen">${GEAR}</button>` : ""}</header>`;
}

// A screen's header with a way back instead of the logo.
export function backHeader(title, action = "back") {
  return `<header class="head"><button class="icon-btn back" data-action="${action}" aria-label="Terug">‹</button><h1 tabindex="-1">${title}</h1></header>`;
}

// An error card with one way forward: the `retry` action, so the caller sets what it retries.
// `before` is an extra line above the message.
export function problemCard(message, label, { primary = false, before = "" } = {}) {
  return `<section class="card error" role="alert">${before ? `<p>${esc(before)}</p>` : ""}<p tabindex="-1">${esc(message)}</p>
    <button class="btn${primary ? " primary" : ""}" data-action="retry">${label}</button></section>`;
}

// ---- Bottom navigation ----

// Code names from the glossary: cellar (Kelder), wineAdvice (Wat eten we), add (Toevoegen), finished (Gedronken).
const NAV_ICONS = {
  cellar: `<path d="M4 10l8-6 8 6v10H4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="9" cy="15" r="1.6" fill="currentColor"/><circle cx="15" cy="15" r="1.6" fill="currentColor"/>`,
  wineAdvice: `<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 0-3 3-3 6s1 4 3 4v8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
  add: `<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
  finished: `<path d="M5 12l4 4 10-10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
};
export const NAV = [
  ["cellar", "Kelder"],
  ["wineAdvice", "Wat eten we"],
  ["add", "Toevoegen"],
  ["finished", "Gedronken"],
];

// The bottom navigation, with `current` (one of NAV's keys, or none) marked.
export function nav(current) {
  return `<nav class="nav" aria-label="Menu">${NAV.map(([key, label]) => `
    <button data-action="nav-${key}"${key === current ? ` class="on" aria-current="page"` : ""}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${NAV_ICONS[key]}</svg>${label}</button>`).join("")}</nav>`;
}

// A type's bottle from icons/bottles.svg, in its wine colour. Without a type: a grey Bordeaux.
export function bottleIcon(wineType, width = 20, height = 54) {
  const known = Object.hasOwn(WINE_TYPES, wineType ?? "");
  const type = known ? wineType : "red";
  const colour = known ? `var(--bottle-${type})` : "var(--muted)";
  return `<svg class="bottle" viewBox="0 0 24 64" width="${width}" height="${height}" aria-hidden="true" style="color:${colour}"><use href="#bottle-${type}"/></svg>`;
}

// ---- Forms ----

// One labelled field of a form, with its error under it.
export function field(key, label, values, errors, { kind = "text", inputmode, placeholder, rows = 3 } = {}) {
  const err = errors[key];
  const attrs = `id="f-${key}" name="${key}"${inputmode ? ` inputmode="${inputmode}"` : ""}`
    + `${placeholder ? ` placeholder="${esc(placeholder)}"` : ""}${err ? ` aria-invalid="true" aria-describedby="e-${key}"` : ""}`;
  const input = kind === "textarea"
    ? `<textarea ${attrs} rows="${rows}">${esc(values[key])}</textarea>`
    : `<input ${attrs} type="text" autocomplete="off" value="${esc(values[key])}">`;
  return `<div class="field"><label for="f-${key}">${label}</label>${input}${err ? `<p class="field-error" id="e-${key}">${esc(err)}</p>` : ""}</div>`;
}

// The type as five bottles to choose from.
export function typePicker(values, errors) {
  const err = errors.wineType;
  return `<fieldset class="field types"${err ? ` aria-describedby="e-wineType"` : ""}><legend>Type</legend><div class="type-options">
    ${Object.keys(WINE_TYPES).map((code) => `<label class="type-option">
      <input type="radio" name="wineType" value="${code}"${values.wineType === code ? " checked" : ""}>
      ${bottleIcon(code, 14, 38)}<span>${esc(typeLabel(code))}</span></label>`).join("")}
    </div>${err ? `<p class="field-error" id="e-wineType">${esc(err)}</p>` : ""}</fieldset>`;
}

// One row of a wine's field list; an empty field shows a dash, so Bewerken shows what's missing.
export const fieldRow = (label, value) =>
  `<div><dt>${label}</dt><dd>${value == null || value === "" ? `<span class="muted">—</span>` : esc(value)}</dd></div>`;

export const textBlock = (t) => (t ? `<p>${esc(t)}</p>` : `<p class="muted">—</p>`);
