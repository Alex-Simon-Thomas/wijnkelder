// Google sign-in (Google Identity Services, token model) and the Sheets and Drive calls.
// Browser only. Every failure becomes an AppError with a code the screens know.
import { newCellarRequest, missingTabs, rowsToWines, TABS } from "./sheets.js";

// Public by design (ADR 0003): browser sign-in has no secret.
const CLIENT_ID = "285089346931-kg2sol4mbbeg8tdrr2l9bkbcmr2as328.apps.googleusercontent.com";
const DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";
export const SCOPES = `openid email profile ${DRIVE_FILE}`;

const GIS_SRC = "https://accounts.google.com/gsi/client";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

// Codes: cancelled, popup-blocked, no-drive-access, offline, expired, not-found, unknown.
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

// Signing out forgets the token here and ends it at Google; the app's access to the sheet stays.
export function signOut(accessToken) {
  if (accessToken && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(accessToken, () => {});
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

// Reads the kelder: { title, wines }. A trashed sheet, or one without the four tabs, is not-found.
export async function readCellar(token, cellarId) {
  const id = encodeURIComponent(cellarId);
  const [file, meta] = await Promise.all([
    call(`https://www.googleapis.com/drive/v3/files/${id}?fields=trashed`, token),
    call(`${SHEETS}/${id}?fields=properties.title,sheets.properties.title`, token),
  ]);
  if (file.trashed) throw new AppError("not-found", "in trash");
  const missing = missingTabs(meta);
  if (missing.length) throw new AppError("not-found", `missing tabs: ${missing.join(", ")}`);
  const range = encodeURIComponent(TABS.wines);
  const values = await call(`${SHEETS}/${id}/values/${range}?valueRenderOption=UNFORMATTED_VALUE`, token);
  return { title: meta.properties.title, wines: rowsToWines(values.values) };
}

export function sheetUrl(cellarId) {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(cellarId)}/edit`;
}
