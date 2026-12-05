// The screens: sign in, choose how to start, the Kelder, Settings, and short Dutch errors.
import { loadGis, signIn, getAccount, createCellar, readCellar, sheetUrl, AppError } from "./google.js";
import { createSession } from "./session.js";
import { bottleCount } from "./sheets.js";

// Registers the service worker so the app opens with no signal.
// updateViaCache "none": the update check skips the HTTP cache for sw.js and files.js.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
    .catch((err) => console.error("Service worker failed to register", err));
}

const session = createSession(localStorage);
const app = document.getElementById("app");
let cellar = null; // { title, wines } once read

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const bottles = (n) => (n === 1 ? "1 fles" : `${n} flessen`);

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

function showChoose() {
  const name = session.account()?.firstName;
  show(`${header()}
    <h2 tabindex="-1">${name ? `Hoi ${esc(name)}` : "Welkom"}</h2>
    <p>Hoe wil je beginnen?</p>
    <button class="choice" data-action="new-cellar"><b>Nieuwe kelder</b><span>Maakt een sheet "Wijnkelder" in je eigen Google Drive.</span></button>
    <button class="choice" disabled><b>Kelder van partner openen</b><span>Komt binnenkort.</span></button>
    <p class="links"><button class="link" data-action="sign-out">Afmelden</button></p>`);
}

function showBusy(text) {
  show(`${header()}<p class="busy" role="status">${esc(text)}</p>`);
}

function showKelder() {
  const n = bottleCount(cellar.wines);
  const body = cellar.wines.length
    ? `<p class="note">Je kelder heeft ${cellar.wines.length === 1 ? "1 wijn" : `${cellar.wines.length} wijnen`}. De lijst komt in de volgende update.</p>`
    : `<section class="card empty">
        <svg class="bottle" viewBox="0 0 24 64" width="30" height="80" aria-hidden="true" style="color:var(--bottle-red)"><use href="#bottle-red"/></svg>
        <div><h2 tabindex="-1">Je kelder is nog leeg</h2>
        <p>Voeg je eerste wijn toe. Typ de naam en houd zo bij hoeveel flessen je hebt.</p>
        <button class="btn primary" disabled>Eerste wijn toevoegen</button>
        <p class="muted small">Komt in de volgende update.</p></div>
      </section>`;
  show(`${header(bottles(n), { settings: true })}${body}`);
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

function showSettings() {
  const account = session.account();
  const id = session.cellarId();
  show(`<header class="head"><button class="icon-btn back" data-action="back" aria-label="Terug">‹</button><h1 tabindex="-1">Instellingen</h1></header>
    <section class="card rows">
      <div><span class="muted small">Ingelogd als</span><b>${esc(account.name)}</b><span class="muted">${esc(account.email)}</span></div>
      ${id ? `<div><span class="muted small">Kelder</span><b>${esc(cellar?.title ?? "Wijnkelder")}</b>
        <a href="${esc(sheetUrl(id))}" target="_blank" rel="noopener">Openen in Google Sheets</a></div>` : ""}
    </section>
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
  "not-found": "Je kelder is niet gevonden. Misschien is de sheet verwijderd of staat hij in de prullenbak van Google Drive. Haal hem daar terug, of maak een nieuwe kelder.",
  unknown: "Er ging iets mis bij Google. Probeer het zo opnieuw.",
};

// Each error offers a way forward: the retry that fits, and for a missing kelder a new one.
function showError(err, retry) {
  const code = err instanceof AppError && MESSAGES[err.code] ? err.code : "unknown";
  if (code === "unknown") console.error(err);
  retryAction = retry;
  const signedIn = Boolean(session.account());
  const retryLabel = ["cancelled", "popup-blocked", "no-drive-access", "expired"].includes(code) ? "Opnieuw inloggen" : "Opnieuw proberen";
  show(`${header()}
    <section class="card error" role="alert">
      <p>${esc(MESSAGES[code])}</p>
      <button class="btn primary" data-action="retry">${retryLabel}</button>
      ${code === "not-found" ? `<button class="btn" data-action="replace-cellar">Nieuwe kelder maken</button>` : ""}
    </section>
    ${signedIn ? `<p class="links"><button class="link" data-action="sign-out">Afmelden</button></p>` : LEGAL}`);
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

async function openCellar(token = session.token()) {
  if (!token) return showReconnect();
  showBusy("Je kelder wordt geopend…");
  try {
    cellar = await readCellar(token, session.cellarId());
    showKelder();
  } catch (err) {
    if (err.code === "expired") {
      session.tokenExpired();
      return showReconnect();
    }
    showError(err, () => openCellar());
  }
}

async function newCellar() {
  try {
    const token = await tokenFromTap(); // first, while the tap still allows a popup
    showBusy("Je kelder wordt gemaakt in je Google Drive…");
    session.rememberCellar(await createCellar(token));
    await openCellar(token);
  } catch (err) {
    if (err.code === "expired") {
      session.tokenExpired(); // the retry button is a new tap, so it may open Google's popup
    }
    showError(err, newCellar);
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
  "new-cellar": newCellar,
  "replace-cellar": () => {
    session.forgetCellar();
    return newCellar();
  },
  retry: () => retryAction(),
  settings: showSettings,
  back: () => (cellar ? showKelder() : start()),
  "sign-out": () => {
    session.signedOut();
    cellar = null;
    showSignIn();
  },
};

// Sign-in taps may always start over: if Google never reports a closed popup, they'd stay locked.
const SIGN_IN = new Set(["sign-in", "reconnect", "retry"]);
let busy = false;
app.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button || (busy && !SIGN_IN.has(button.dataset.action))) return;
  busy = true; // one tap at a time: no second kelder from a double tap
  button.disabled = true;
  try {
    await actions[button.dataset.action]?.();
  } finally {
    busy = false;
    if (button.isConnected) button.disabled = false;
  }
});

// The bottle pictograms must be inline in the page for their gradients to render.
fetch("icons/bottles.svg")
  .then((r) => (r.ok ? r.text() : ""))
  .then((svg) => document.body.insertAdjacentHTML("afterbegin", svg))
  .catch(() => {});

loadGis().catch(() => {}); // ready before the first tap; a tap retries if this failed
start();
