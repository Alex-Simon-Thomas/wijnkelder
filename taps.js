// One tap at a time: no second kelder or second wine from a double tap. Pure (it takes the button and
// whether there is a token), so Node's test runner can check it.
import { NAV } from "./html.js";

// Actions that only change the screen. They never wait on Google, so they are never locked.
export const SCREEN_ACTIONS = new Set([
  "chip", "settings", "back", "choose", "wine", "wine-back", "edit", "star", "key-setup", "key-skip", "key-cancel", "hint-close",
  "start-key", "start-share", "start-hide",
  "overview", "overview-by", "overview-bar", "filter-clear",
  ...NAV.map(([key]) => `nav-${key}`),
]);

// Taps that open a Google window may always start over: if Google never reports a closed popup
// or picker, they'd stay locked.
export const SIGN_IN_ACTIONS = new Set(["sign-in", "reconnect", "refresh", "retry", "partner-cellar"]);

// Aanvullen has its own lock: it waits on Gemini for up to a minute, and Opslaan must work meanwhile.
export const ENRICH = "enrich";

// `run(name, button, task)` runs a tap's task unless one like it is still running. Screen changes are
// never locked, and without a token a waiting tap is stuck at Google's popup, so a new one may start
// over (its sign-in replaces the old popup) instead of leaving the app dead. The button is disabled
// while its task runs.
export function createTapLock({ hasToken }) {
  const locked = { write: false, [ENRICH]: false };
  return async function run(name, button, task) {
    if (SCREEN_ACTIONS.has(name)) return task();
    const lock = name === ENRICH ? ENRICH : "write";
    if (locked[lock] && (lock === ENRICH || (!SIGN_IN_ACTIONS.has(name) && hasToken()))) return;
    locked[lock] = true;
    button.disabled = true;
    try {
      await task();
    } finally {
      locked[lock] = false;
      if (button.isConnected) button.disabled = false;
    }
  };
}
