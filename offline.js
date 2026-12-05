// The last read kelder, kept on the phone so the list, a wine and Gedronken open with no signal.
// One copy, for the signed-in account and its kelder; signing out clears it. Of the Instellingen
// tab only the first names are kept: the Gemini-sleutel never goes into the phone's copy.
// Takes the storage as an argument so Node can test it with a stand-in for localStorage.
import { NAME_PREFIX, peopleFromSettings } from "./tasting.js";

const KEY = "wijnkelder.offline";

// Whether the phone thinks it has a connection. Writes and Gemini check this before they start.
// Without a navigator (Node) it counts as online.
export function isOnline(nav = globalThis.navigator) {
  return nav?.onLine ?? true;
}

const sameEmail = (a, b) => Boolean(a) && Boolean(b) && a.toLowerCase() === b.toLowerCase();

// Only the "naam <email>" rows: an allowlist, so a setting added later stays off the phone too.
const namesOnly = (settings) => Object.fromEntries(
  Object.entries(settings ?? {}).filter(([key]) => key.toLowerCase().startsWith(NAME_PREFIX)));

export function createOfflineStore(storage, now = () => Date.now()) {
  return {
    // After each successful read. A full or blocked storage only means no offline copy.
    save(email, cellarId, cellar) {
      const { people, settings, ...rest } = cellar;
      try {
        storage.setItem(KEY, JSON.stringify({
          email, cellarId, savedAt: now(), cellar: { ...rest, settings: namesOnly(settings) },
        }));
      } catch (err) {
        console.warn("Could not keep the kelder for offline use", err);
      }
    },
    // { cellar, savedAt } for this account and kelder, or null.
    load(email, cellarId) {
      let stored;
      try {
        stored = JSON.parse(storage.getItem(KEY));
      } catch {
        return null;
      }
      if (!stored?.cellar || !sameEmail(stored.email, email) || stored.cellarId !== cellarId) return null;
      const { cellar, savedAt } = stored;
      return { savedAt, cellar: { ...cellar, people: peopleFromSettings(cellar.settings) } };
    },
    clear() {
      storage.removeItem(KEY);
    },
  };
}

const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const two = (n) => String(n).padStart(2, "0");
const sameDay = (a, b) => a.toDateString() === b.toDateString();

// When the copy was read, for "Offline · bijgewerkt …": "14:05", "gisteren 14:05", "28 nov 14:05",
// or with the year when it isn't this year.
export function updatedLabel(savedAt, now = new Date()) {
  const d = new Date(savedAt);
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  if (sameDay(d, now)) return time;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return `gisteren ${time}`;
  const year = d.getFullYear() === now.getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year} ${time}`;
}

// The line over a stored copy: "Offline · bijgewerkt 14:05", or once there is a connection again
// (and the kelder isn't read yet) "Bijgewerkt 14:05".
export function storedLine(savedAt, online, now = new Date()) {
  const when = updatedLabel(savedAt, now);
  return online ? `Bijgewerkt ${when}` : `Offline · bijgewerkt ${when}`;
}
