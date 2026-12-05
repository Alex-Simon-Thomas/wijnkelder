// Google sign-in (Google Identity Services, token model) and the Sheets and Drive calls.
// Browser only. Every failure becomes an AppError with a code the screens know.
import { newCellarRequest, missingTabs, wineToRow, cellRange, settingRow, HEADERS, TABS } from "./sheets.js";
import { cellarFromValues } from "./tasting.js";

// Public by design (ADR 0003): browser sign-in has no secret.
const CLIENT_ID = "285089346931-kg2sol4mbbeg8tdrr2l9bkbcmr2as328.apps.googleusercontent.com";
const DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";
export const SCOPES = `openid email profile ${DRIVE_FILE}`;

const GIS_SRC = "https://accounts.google.com/gsi/client";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

// Codes: cancelled, popup-blocked, no-drive-access, offline, expired, not-found, not-a-cellar, unknown.
export class AppError extends Error {
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

let gisReady;
// Call at startup: if the script only loads on the tap, Safari may block the popup that follows.
export function loadGis() {
  gisReady ??= new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisReady = undefined; // try again on the next tap
      script.remove();
      reject(new AppError("offline", "Google sign-in script did not load"));
    };
    document.head.append(script);
  });
  return gisReady;
}

let tokenClient;
let pending;

// Opens Google's sign-in popup. Must run from a tap, or the browser blocks the popup.
// With `hint` (an email) and no prompt, a returning person only sees the popup flash by.
export async function signIn({ hint } = {}) {
  await loadGis();
  if (pending) pending.reject(new AppError("cancelled", "superseded"));
  tokenClient ??= google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: SCOPES,
    callback: (response) => {
      const p = pending;
      pending = undefined;
      if (!p) return;
      if (response.error) {
        p.reject(new AppError(response.error === "access_denied" ? "cancelled" : "unknown", response.error));
      } else if (!google.accounts.oauth2.hasGrantedAllScopes(response, DRIVE_FILE)) {
        p.reject(new AppError("no-drive-access"));
      } else {
        p.resolve({ accessToken: response.access_token, expiresAt: Date.now() + response.expires_in * 1000 });
      }
    },
    error_callback: (err) => {
      const p = pending;
      pending = undefined;
      p?.reject(new AppError(err.type === "popup_failed_to_open" ? "popup-blocked" : "cancelled", err.type));
    },
  });
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    tokenClient.requestAccessToken({ prompt: hint ? "" : "select_account", login_hint: hint ?? "" });
  });
}

async function call(url, token, { method = "GET", body } = {}) {
  if (!navigator.onLine) throw new AppError("offline");
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new AppError("offline", err.message);
  }
  if (response.ok) return response.json();
  if (response.status === 401) throw new AppError("expired");
  // drive.file answers 404 for a deleted sheet and 403 for one the app may no longer open.
  if (response.status === 404 || response.status === 403) throw new AppError("not-found", `HTTP ${response.status}`);
  throw new AppError("unknown", `HTTP ${response.status}`);
}

// { email, name, firstName } of the signed-in person.
export async function getAccount(token) {
  const info = await call("https://openidconnect.googleapis.com/v1/userinfo", token);
  return { email: info.email, name: info.name ?? info.email, firstName: info.given_name ?? info.name ?? info.email };
}

// Creates the kelder sheet in the person's Drive and returns its id.
export async function createCellar(token) {
  const sheet = await call(`${SHEETS}?fields=spreadsheetId`, token, { method: "POST", body: newCellarRequest() });
  return sheet.spreadsheetId;
}

// Reads the kelder: { title, ...cellarFromValues } with every tab, and each tab's sheetId for writes.
// A trashed sheet is not-found; one without the four tabs is not-a-cellar.
export async function readCellar(token, cellarId) {
  const id = encodeURIComponent(cellarId);
  const [file, meta] = await Promise.all([
    call(`https://www.googleapis.com/drive/v3/files/${id}?fields=trashed`, token),
    call(`${SHEETS}/${id}?fields=properties.title,sheets.properties(title,sheetId)`, token),
  ]);
  if (file.trashed) throw new AppError("not-found", "in trash");
  const missing = missingTabs(meta);
  if (missing.length) throw new AppError("not-a-cellar", `missing tabs: ${missing.join(", ")}`);
  const sheetIds = Object.fromEntries(meta.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
  return { title: meta.properties.title, ...(await readTabs(token, cellarId, Object.values(TABS), sheetIds)) };
}

// The Instellingen tab's values, header row first.
async function readSettings(token, cellarId) {
  const range = encodeURIComponent(TABS.settings);
  const values = await call(`${SHEETS}/${encodeURIComponent(cellarId)}/values/${range}?valueRenderOption=UNFORMATTED_VALUE`, token);
  return values.values ?? [];
}

// Writes one setting in the Instellingen tab: over its row if it has one, else in a new row. RAW, as text.
export async function saveSetting(token, cellarId, key, value) {
  const id = encodeURIComponent(cellarId);
  const values = await readSettings(token, cellarId);
  const row = settingRow(values, key);
  if (row) {
    const range = encodeURIComponent(`'${TABS.settings}'!B${row}`);
    await call(`${SHEETS}/${id}/values/${range}?valueInputOption=RAW`, token, { method: "PUT", body: { values: [[value]] } });
    return;
  }
  const range = encodeURIComponent(`'${TABS.settings}'!A1`);
  await call(`${SHEETS}/${id}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, token, {
    method: "POST",
    body: { values: values.length ? [[key, value]] : [HEADERS[TABS.settings], [key, value]] },
  });
}

// Reads the named tabs in one call, for the re-read just before a write (ADR 0001).
// Tabs not named come back empty; `sheetIds` are passed through for the write's requests.
export async function readTabs(token, cellarId, tabs, sheetIds = {}) {
  const ranges = tabs.map((t) => `ranges=${encodeURIComponent(`'${t}'`)}`).join("&");
  const data = await call(
    `${SHEETS}/${encodeURIComponent(cellarId)}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`, token);
  const valuesByTab = Object.fromEntries(tabs.map((t, i) => [t, data.valueRanges?.[i]?.values ?? []]));
  return cellarFromValues(valuesByTab, sheetIds);
}

// Applies Sheets requests (see sheets.js) in one spreadsheets.batchUpdate: all or nothing.
export async function applyRequests(token, cellarId, requests) {
  if (!requests.length) return;
  await call(`${SHEETS}/${encodeURIComponent(cellarId)}:batchUpdate`, token, { method: "POST", body: { requests } });
}

// Adds a wine as a new row under the last one. RAW, so a name starting with "=" stays text.
// A Wijnen tab emptied by hand gets its header row back first, or the wine would be read as the header.
export async function appendWine(token, cellarId, header, wine) {
  const id = encodeURIComponent(cellarId);
  const range = encodeURIComponent(`'${TABS.wines}'!A1`);
  await call(`${SHEETS}/${id}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, token, {
    method: "POST",
    body: { values: header.length ? [wineToRow(wine, header)] : [HEADERS[TABS.wines], wineToRow(wine)] },
  });
}

// Writes single fields of wines already in the sheet, in one call.
// `changes` is a list of { row, key, value }; fields without a column in the sheet are skipped.
export async function updateWineCells(token, cellarId, header, changes) {
  const data = changes
    .map(({ row, key, value }) => ({ range: cellRange(header, key, row), values: [[value]] }))
    .filter((d) => d.range);
  if (!data.length) return;
  await call(`${SHEETS}/${encodeURIComponent(cellarId)}/values:batchUpdate`, token, {
    method: "POST",
    body: { valueInputOption: "RAW", data },
  });
}

// Public by design: the key is restricted to the app's origins (and docs.google.com) and to
// the Picker API only. The Picker needs it, the token and the project number (APP_ID).
const PICKER_KEY = "AIzaSyA-WHa5CzIb8CMpQA8bX6hfq1t_SpwILX8";
const APP_ID = "285089346931";
const GAPI_SRC = "https://apis.google.com/js/api.js";

let pickerReady;
// Call when the choice screen shows, so the picker opens at once on the tap.
export function loadPicker() {
  if (pickerReady) return pickerReady;
  const loading = new Promise((resolve, reject) => {
    const failed = () => reject(new AppError("offline", "Google Picker did not load"));
    const loadPickerModule = () => gapi.load("picker", { callback: resolve, onerror: failed });
    if (window.gapi) return loadPickerModule();
    const script = document.createElement("script");
    script.src = GAPI_SRC;
    script.async = true;
    script.onload = loadPickerModule;
    script.onerror = () => {
      script.remove();
      failed();
    };
    document.head.append(script);
  });
  pickerReady = loading;
  loading.catch(() => {
    if (pickerReady === loading) pickerReady = undefined; // try again on the next tap
  });
  return loading;
}

// Opens Google's file picker on Google Sheets files, shared ones first, and resolves with the
// picked sheet's id. Picking grants this app that one sheet under drive.file (ADR 0001).
export async function pickSheet(token) {
  await loadPicker();
  const { picker } = google;
  const sheets = picker.ViewId.SPREADSHEETS;
  const view = (ownedByMe, label) =>
    new picker.DocsView(sheets).setOwnedByMe(ownedByMe).setMode(picker.DocsViewMode.LIST).setLabel(label);
  return new Promise((resolve, reject) => {
    new picker.PickerBuilder()
      .setAppId(APP_ID)
      .setDeveloperKey(PICKER_KEY)
      .setOAuthToken(token)
      .setLocale("nl")
      .setTitle("Kies de Wijnkelder-sheet")
      .addView(view(false, "Gedeeld met mij"))
      .addView(view(true, "Mijn sheets"))
      .setCallback((data) => {
        const action = data[picker.Response.ACTION];
        if (action === picker.Action.PICKED) resolve(data[picker.Response.DOCUMENTS][0][picker.Document.ID]);
        else if (action === picker.Action.CANCEL) reject(new AppError("cancelled", "picker closed"));
      })
      .build()
      .setVisible(true);
  });
}

export function sheetUrl(cellarId) {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(cellarId)}/edit`;
}
