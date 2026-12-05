// What this phone keeps for itself, apart from who is signed in: the theme, whether the install
// hint was closed, and the kelders whose Startkaart was hidden. Takes the storage as an argument so Node can test it with a stand-in.

// The themes of app.css, in the order Instellingen lists them. "auto" follows the phone: light, or
// warm-dark. `colour` is the theme's background, for the browser's own bar.
export const THEMES = [
  { key: "auto", label: "Automatisch" },
  { key: "light", label: "Licht", colour: "#f7f2eb" },
  { key: "warm-dark", label: "Warm donker", colour: "#171113" },
  { key: "charcoal", label: "Antraciet en goud", colour: "#121212" },
  { key: "wine-dark", label: "Diep wijnrood", colour: "#220a10" },
];

const THEME_KEY = "wijnkelder.theme";
const HINT_KEY = "wijnkelder.installHintClosed";
const START_CARD_KEY = "wijnkelder.startCardHidden."; // + the kelder's id
const isTheme = (key) => THEMES.some((t) => t.key === key);

// A blocked or full storage only means the choice isn't remembered.
export function createDevice(storage) {
  const get = (key) => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  const set = (key, value) => {
    try {
      storage.setItem(key, value);
    } catch {
      // not remembered
    }
  };
  // Kelders hidden in this session, so Verbergen works even when the storage can't remember it.
  const hiddenNow = new Set();
  return {
    theme() {
      const key = get(THEME_KEY);
      return isTheme(key) ? key : "auto";
    },
    setTheme(key) {
      if (isTheme(key)) set(THEME_KEY, key);
    },
    hintClosed: () => get(HINT_KEY) === "1",
    closeHint: () => set(HINT_KEY, "1"),
    // Verbergen on the Startkaart counts for one kelder: another kelder on this phone still shows it.
    startCardHidden: (cellarId) => Boolean(cellarId) && (hiddenNow.has(cellarId) || get(START_CARD_KEY + cellarId) === "1"),
    hideStartCard(cellarId) {
      if (!cellarId) return;
      hiddenNow.add(cellarId);
      set(START_CARD_KEY + cellarId, "1");
    },
  };
}

// The browser bar's colour while the phone is light and while it is dark. A chosen theme has one
// colour for both; "auto" has the light and the warm-dark background.
export function themeColours(key) {
  const colour = THEMES.find((t) => t.key === key)?.colour;
  return { light: colour ?? THEMES[1].colour, dark: colour ?? THEMES[2].colour };
}

// Sets the theme on the page: data-theme for app.css, and the two theme-color metas.
export function applyTheme(key, doc = globalThis.document) {
  doc.documentElement.dataset.theme = key;
  const colours = themeColours(key);
  for (const scheme of ["light", "dark"]) {
    doc.querySelector(`meta[name="theme-color"][media*="${scheme}"]`)?.setAttribute("content", colours[scheme]);
  }
}

// Whether the app runs from the home screen (iPhone reports it its own way).
export function isInstalled(win = globalThis) {
  return Boolean(win.matchMedia?.("(display-mode: standalone)").matches || win.navigator?.standalone);
}
