// The screens around the kelder: sign in, how to start, waiting, reconnecting, Instellingen, the
// Gemini-sleutel, errors, and Wat eten we until it comes.
import { loadPicker, sheetUrl } from "./google.js";
import { keyHint, GEMINI_KEY_PAGE } from "./gemini.js";
import { THEMES } from "./device.js";
import { MESSAGES, PICK_MESSAGES, retryLabel } from "./errors.js";
import { esc, header, backHeader, nav, problemCard, LEGAL } from "./html.js";
import { state, app, session, device, show, showScreen, whenDrawn, takeNotice, geminiKey } from "./state.js";
import { SCREEN } from "./history.js";
import { showCellar } from "./cellar-screens.js";
import { showAdd } from "./add-screen.js";
import { KEY_FROM } from "./places.js";
import { DIRECTION } from "./motion.js";

// Sign-in and the choice of kelder are outside the kelder: history starts over there.
const START = { name: SCREEN.start };

export function showSignIn() {
  showScreen(START, `${header()}
    <p class="lead">Jullie wijnen, voorraad, scores en wijnadvies bij een gerecht, samen op je eigen telefoon.</p>
    <button class="btn primary" data-action="sign-in">Inloggen met Google</button>
    <p class="muted">Je kelder staat in je eigen Google Drive. De app ziet alleen de sheets die hij zelf maakt of die jij kiest.</p>
    ${LEGAL}`);
}

// How to start: a new kelder, or the partner's. With `problem` (the remembered kelder can't be
// opened any more) it says so first, and offers to try that kelder again.
export function showChoose(problem = "") {
  const name = session.account()?.firstName;
  loadPicker().catch(() => {}); // ready before the tap; the tap retries if this failed
  showScreen(START, `${header()}
    ${problem
      ? `${problemCard(problem, "Opnieuw proberen")}<p>Of kies een andere kelder:</p>`
      : `<h2 tabindex="-1">${name ? `Hoi ${esc(name)}` : "Welkom"}</h2>
        <p>Hoe wil je beginnen?</p>`}
    <button class="choice" data-action="new-cellar"><b>Nieuwe kelder</b><span>Maakt een sheet "Wijnkelder" in je eigen Google Drive.</span></button>
    <button class="choice" data-action="partner-cellar"><b>Kelder van partner openen</b><span>Kies de sheet die je partner met je heeft gedeeld.</span></button>
    <p class="links"><button class="link" data-action="sign-out">Afmelden</button></p>`);
}

// The sheet picked in the file picker can't be the kelder: pick another, or go back.
export function showPickProblem(code) {
  showScreen(START, `${header()}
    ${problemCard(`${PICK_MESSAGES[code]} Kies de sheet die je partner met je deelde.`, "Andere sheet kiezen", { primary: true })}
    <p class="links"><button class="link" data-action="choose">Terug</button></p>`);
}

export function showBusy(text) {
  show(`${header()}<p class="busy" role="status">${esc(text)}</p>`, DIRECTION.none);
}

// The kelder is known but the Google token ran out: one tap renews it (a popup needs a tap).
export function showReconnect() {
  const account = session.account();
  showScreen(START, `${header("", { settings: true })}
    <section class="card">
      <h2 tabindex="-1">Welkom terug</h2>
      <p>Google vraagt om even opnieuw te verbinden.</p>
      <button class="btn primary" data-action="reconnect">Doorgaan als ${esc(account.email)}</button>
    </section>`);
}

// Wat eten we comes in a later release.
export function showSoon(key, title, text) {
  showScreen({ name: key }, `${header()}<section class="card"><h2 tabindex="-1">${title}</h2><p>${text}</p>
    <p class="muted small">Komt in een volgende update.</p></section>${nav(key)}`);
}

// ---- Instellingen ----

// The stored copy of the kelder leaves the key out, so there the key is unknown, not missing.
function geminiRow() {
  const key = geminiKey();
  const unknown = !key && state.offlineSince;
  const status = key ? `Ingesteld, eindigt op ${esc(keyHint(key))}` : unknown ? "Te zien als je kelder is vernieuwd" : "Niet ingesteld";
  return `<div><span class="muted small">Gemini-sleutel</span><b>${status}</b>
    <button class="link" data-action="key-setup" data-from="${KEY_FROM.settings}">${key || unknown ? "Vervangen" : "Toevoegen"}</button></div>`;
}

// `focusShare`: opened from the Startkaart, so it goes straight to "Deel met je partner".
export function showSettings({ focusShare = false } = {}) {
  const { cellar } = state;
  const account = session.account();
  const id = session.cellarId();
  const theme = device.theme();
  showScreen({ name: SCREEN.settings }, `${backHeader("Instellingen")}
    ${takeNotice()}
    <section class="card rows">
      <div><span class="muted small">Ingelogd als</span><b>${esc(account.name)}</b><span class="muted">${esc(account.email)}</span></div>
      ${id ? `<div><span class="muted small">Kelder</span><b>${esc(cellar?.title ?? "Wijnkelder")}</b></div>` : ""}
      ${cellar ? geminiRow() : ""}
      <div><label class="muted small" for="theme">Thema op deze telefoon</label>
        <select id="theme">${THEMES.map((t) => `<option value="${t.key}"${t.key === theme ? " selected" : ""}>${esc(t.label)}</option>`).join("")}</select></div>
    </section>
    ${id ? `<section class="card" id="share">
      <h2 tabindex="-1">Deel met je partner</h2>
      <p>Tik in Google Sheets op Delen en voeg het Google-adres van je partner toe als bewerker. Je partner kiest daarna in de app <b>Kelder van partner openen</b>.</p>
      <a class="btn" href="${esc(sheetUrl(id))}" target="_blank" rel="noopener">Openen in Google Sheets</a>
    </section>` : ""}
    <button class="btn" data-action="sign-out">Afmelden</button>
    ${LEGAL}`);
  if (focusShare) whenDrawn(() => app.querySelector("#share h2")?.focus());
}

// ---- Gemini-sleutel ----

// Three steps to a key in Google AI Studio, a field to paste it, and a test before saving.
// `from` (KEY_FROM) is where it goes back to.
export function showKeySetup({ from = KEY_FROM.newCellar, error = "" } = {}) {
  const replacing = Boolean(geminiKey());
  showScreen({ name: SCREEN.key, from }, `${header()}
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
    <p class="links">${from === KEY_FROM.newCellar
      ? `<button class="link" data-action="key-skip">Overslaan, de app werkt ook zonder Gemini</button>`
      : `<button class="link" data-action="key-cancel" data-from="${esc(from)}">Annuleren</button>`}</p>`);
  if (error) whenDrawn(() => app.querySelector("#f-key")?.focus());
}

// Leaves the key screen for where it was opened from: Toevoegen, Instellingen, or (after Nieuwe kelder
// or from the Startkaart) the Kelder list. `savedLine` says the key was saved, on the screen that comes next.
export function leaveKeySetup(from, savedLine = "") {
  if (from === KEY_FROM.add) {
    if (savedLine) state.enrich.note = { kind: "ok", text: `${savedLine} Tik op Aanvullen.` };
    return showAdd();
  }
  state.notice = savedLine;
  return from === KEY_FROM.settings ? showSettings() : showCellar();
}

// ---- Errors ----

// An error with the retry that fits (the caller sets `state.retry`). `landed`: the write was saved
// and only the read after it failed. With a kelder open, a way back to it too (an unsaved wine stays
// in the form).
export function showError(code, { landed = false } = {}) {
  const below = state.cellar
    ? `<p class="links"><button class="link" data-action="nav-cellar">Terug naar de kelder</button></p>`
    : session.account() ? `<p class="links"><button class="link" data-action="sign-out">Afmelden</button></p>` : LEGAL;
  show(`${header()}
    ${problemCard(MESSAGES[code], retryLabel(code), {
      primary: true,
      before: landed ? "Je wijziging is opgeslagen, maar je kelder kon daarna niet opnieuw worden gelezen." : "",
    })}
    ${below}`, DIRECTION.none);
}
