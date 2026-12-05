// Where the person is in the app, by name, so screens and writes agree on where to go back to.
// Pure, so Node's test runner can check it.

// The two lists a wine opens from: the Kelder list and Gedronken.
export const LIST = { cellar: "cellar", finished: "finished" };

// The screens a write returns to: a list, or a wine (with its `id` and the list it was opened `from`).
export const PLACE = { ...LIST, wine: "wine" };

// Where the Gemini-sleutel screen was opened from, and so where it goes back to. `cellar` is the
// Startkaart on the Kelder list.
export const KEY_FROM = { newCellar: "new", add: "add", settings: "settings", cellar: "cellar" };

// The list a place belongs to: a wine belongs to the list it was opened from.
export const listOf = (place) => (place?.name === PLACE.wine ? place.from : place?.name) === LIST.finished
  ? LIST.finished : LIST.cellar;
