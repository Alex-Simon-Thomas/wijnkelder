// Getting to the kelder: signing in, reading the kelder and keeping a copy on the phone, the copy
// when there is no connection, making a kelder or opening the partner's, and what a failure shows.
import {
  signIn, getAccount, createCellar, readCellar, readTabs, applyRequests, pickSheet,
} from "./google.js";
import { TABS, hasWineColumn } from "./sheets.js";
import { idWriteBackPlan } from "./tasting.js";
import { isOnline } from "./offline.js";
import { MESSAGES, PICK_MESSAGES, errorCode, isLostCellar } from "./errors.js";
import { state, session, offlineStore, me, requireConnection, forgetDraft, endUndo } from "./state.js";
import { showCellar, redrawStored } from "./cellar-screens.js";
import {
  showSignIn, showChoose, showBusy, showReconnect, showError, showKeySetup, showPickProblem,
} from "./screens.js";
import { KEY_FROM } from "./places.js";

// ---- Failures ----

// Every failure goes here: an expired token is forgotten, so the retry (a new tap) may open Google's
// popup; a kelder that can't be opened any more leads to the choice screen; anything else shows its
// error with `retry`. After a write that landed, the retry only reads, it never writes again.
export function fail(err, retry) {
  if (err?.code === "expired") session.tokenExpired();
  const code = errorCode(err);
  if (code === "unknown") console.error(err);
  const landed = Boolean(err?.wroteFirst);
  state.retry = landed ? () => openCellar() : retry;
  if (isLostCellar(code)) {
    state.cellar = null;
    offlineStore.clear(); // a kelder that can't be opened any more doesn't open offline either
    state.offlineSince = null;
    return showChoose(MESSAGES[code]);
  }
  showError(code, { landed });
}

// ---- Signing in ----

// Signs in (or renews the token) from a tap, and records who signed in.
async function signInFromTap() {
  const token = await signIn({ hint: session.account()?.email });
  const account = await getAccount(token.accessToken);
  session.signedIn(account, token);
  return token.accessToken;
}

// The token, or Google's popup for one when it ran out. Only from a tap.
export async function tokenFromTap() {
  return session.token() ?? signInFromTap();
}

export async function signInAndRoute() {
  try {
    const token = await signInFromTap();
    if (session.cellarId()) await openCellar(token);
    else showChoose();
  } catch (err) {
    fail(err, signInAndRoute);
  }
}

export function start() {
  if (!session.account()) return showSignIn();
  if (session.cellarId()) return openCellar();
  showChoose();
}

export function signOut() {
  session.signedOut();
  offlineStore.clear();
  state.offlineSince = null;
  state.cellar = null;
  state.editing = null;
  forgetDraft();
  state.scoreDraft = null;
  endUndo();
  showSignIn();
}

// ---- Reading the kelder ----

// Rows typed into the sheet by hand got an id on reading; write it back so it stays the same.
// Best effort: if it fails, the next read tries again. Without an id column there's nowhere to keep it.
export async function writeBackIds(token) {
  const { cellar } = state;
  if (!cellar.wines.some((w) => w.idIsNew) || !hasWineColumn(cellar.header, "id")) return;
  try {
    const latest = await readTabs(token, session.cellarId(), [TABS.wines], cellar.sheetIds);
    const plan = idWriteBackPlan(latest, cellar.wines);
    if (!plan.requests.length) return;
    await applyRequests(token, session.cellarId(), plan.requests);
    const written = new Set(plan.ids);
    cellar.wines.filter((w) => w.idIsNew && written.has(w.id)).forEach((w) => delete w.idIsNew);
  } catch (err) {
    console.warn("Could not write wine ids back", err);
  }
}

// Keeps the kelder just read on the phone, for reading offline.
function storeCopy(cellarId) {
  offlineStore.save(me(), cellarId, state.cellar);
  state.offlineSince = null;
}

// Reads the kelder and keeps a copy on the phone.
export async function readAndStore(token) {
  state.cellar = await readCellar(token, session.cellarId());
  storeCopy(session.cellarId());
}

// No connection: the copy from the last read, if this phone has one for this account and kelder.
function showStored() {
  const copy = offlineStore.load(me(), session.cellarId());
  if (!copy) return false;
  state.cellar = copy.cellar;
  state.offlineSince = copy.savedAt;
  showCellar();
  return true;
}

export async function openCellar(token = session.token(), next = showCellar) {
  // Offline the stored copy opens at once, even after the Google token ran out.
  if (!isOnline() && showStored()) return;
  if (!token) return showReconnect();
  showBusy("Je kelder wordt geopend…");
  try {
    await readAndStore(token);
    await writeBackIds(token);
    next();
  } catch (err) {
    // The phone said online, but Google couldn't be reached.
    if (err.code === "offline" && showStored()) return;
    if (err.code === "expired") {
      session.tokenExpired();
      return showReconnect();
    }
    fail(err, () => openCellar());
  }
}

// Vernieuwen on the stored copy: read the kelder again, with one tap to Google if the token ran out.
export const refresh = () => (session.token() ? openCellar() : signInAndRoute());

// Back online with the stored copy on screen: read the kelder again and redraw. Without a valid
// token, or if Google is still out of reach, the copy stays and its line offers Vernieuwen.
export async function backOnline() {
  if (!state.offlineSince || !state.cellar) return;
  const token = session.token();
  const who = me();
  const cellarId = session.cellarId();
  if (token) {
    try {
      const latest = await readCellar(token, cellarId);
      // Signed out, or another kelder opened, while this read was on its way: drop it.
      if (me() !== who || session.cellarId() !== cellarId || !state.offlineSince) return;
      state.cellar = latest;
      storeCopy(cellarId);
      await writeBackIds(token);
    } catch (err) {
      if (err.code === "expired") session.tokenExpired();
    }
  }
  redrawStored();
}

// ---- A kelder to start with ----

export async function newCellar() {
  if (!requireConnection("Geen verbinding. Een kelder maken kan alleen met internet.")) return;
  try {
    const token = await tokenFromTap(); // first, while the tap still allows a popup
    showBusy("Je kelder wordt gemaakt in je Google Drive…");
    session.rememberCellar(await createCellar(token));
    await openCellar(token, () => showKeySetup({ from: KEY_FROM.newCellar }));
  } catch (err) {
    fail(err, newCellar);
  }
}

// The partner's kelder: pick the shared sheet in Google's file picker, check it's a kelder,
// then remember it on this phone like a new one.
export async function partnerCellar() {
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
      state.cellar = await readCellar(token, id);
    } catch (err) {
      if (!PICK_MESSAGES[err.code]) throw err;
      state.retry = partnerCellar;
      return showPickProblem(err.code);
    }
    session.rememberCellar(id);
    storeCopy(id);
    await writeBackIds(token);
    showCellar();
  } catch (err) {
    state.cellar = null;
    fail(err, partnerCellar);
  }
}
