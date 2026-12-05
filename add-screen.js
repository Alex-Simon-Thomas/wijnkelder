// Toevoegen and Bewerken (the same form), Aanvullen's line under its field, and the question when
// the wine is already in the kelder.
import { wineTitle } from "./cellar.js";
import { esc, bottles, header, backHeader, nav, field, typePicker } from "./html.js";
import { state, app, show, showScreen, whenDrawn, thisYear } from "./state.js";
import { SCREEN } from "./history.js";
import { KEY_FROM } from "./places.js";

const ENRICH_WAITING = "Gemini vult de wijn aan, dat kan even duren…";

// The line under Aanvullen: what Gemini filled in, or why it couldn't, with a way forward.
// Shown once, like the notice above the list: the next showAdd no longer has it.
function takeEnrichNote() {
  const { note } = state.enrich;
  state.enrich.note = null;
  if (!note) return "";
  if (note.kind === "ok") return `<p class="note" role="status">${esc(note.text)}</p>`;
  const button = note.kind === "need-key"
    ? `<button class="btn" type="button" data-action="key-setup" data-from="${KEY_FROM.add}">Gemini-sleutel toevoegen</button>`
    : note.code === "gemini-key" ? `<button class="btn" type="button" data-action="settings">Naar Instellingen</button>` : "";
  return `<div class="card error" role="alert"><p>${esc(note.text)}</p>${button}</div>`;
}

// The form, filled with `values` (by default what was typed and not saved yet), and its errors.
// While Bewerken is open it edits that wine, without Aanvullen.
export function showAdd(values = state.draft ?? { stock: "1" }, errors = {}) {
  const { editing } = state;
  const f = (key, label, opts) => field(key, label, values, errors, opts);
  const count = Object.keys(errors).length;
  const top = editing
    ? backHeader("Wijn bewerken", "wine-back")
    : `${header()}<h2 tabindex="-1">Wijn toevoegen</h2>
    <form id="enrich-form" class="enrich" novalidate>
      <label for="f-enrich">Typ de naam van de wijn en laat Gemini de rest aanvullen</label>
      <div class="enrich-row">
        <input id="f-enrich" name="enrich" type="text" autocomplete="off" placeholder="Marqués de Riscal Reserva 2019" value="${esc(values.enrich)}">
        <button class="btn primary" type="submit">Aanvullen</button>
      </div>
      <p class="muted small" id="enrich-status" role="status"></p>
    </form>
    ${takeEnrichNote()}`;
  const screen = editing ? { name: SCREEN.edit, id: editing.id, from: state.place.from } : { name: SCREEN.add };
  showScreen(screen, `${top}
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
  whenDrawn(() => {
    showEnrichWaiting();
    if (count) app.querySelector("[aria-invalid], .types[aria-describedby] input")?.focus();
  });
}

// The Aanvullen button and its status line, as they are while Gemini is asked or not.
export function showEnrichWaiting() {
  const button = app.querySelector("#enrich-form [type=submit]");
  if (!button) return;
  button.disabled = state.enrich.waiting;
  app.querySelector("#enrich-status").textContent = state.enrich.waiting ? ENRICH_WAITING : "";
}

// Takes the previous Aanvullen answer's line off the screen while Gemini is asked again.
export function clearEnrichNote() {
  app.querySelector("#enrich-form + .note, #enrich-form + .card.error")?.remove();
}

const formValues = (form) => Object.fromEntries([...new FormData(form).entries()].map(([k, v]) => [k, String(v)]));

// What is typed on Toevoegen now: the wine form and the Aanvullen field. Null when it isn't shown.
export function typedOnAdd() {
  const form = app.querySelector("#wine-form");
  if (!form) return null;
  return { ...formValues(form), enrich: app.querySelector("#f-enrich")?.value ?? "" };
}

// Whether Toevoegen (not Bewerken) is on screen.
export const isAddShown = () => Boolean(app.querySelector("#enrich-form"));

// The same producer, name and vintage is already in the kelder: add bottles, or save it apart.
export function showDuplicate(wine, existing) {
  state.duplicate = { wine };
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
