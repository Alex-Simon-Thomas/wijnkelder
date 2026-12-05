// The drinkvenster as a bar: the window from start to end, and a marker for this year.
// Pure functions only, so Node's test runner can check them.
import { drinkingWindowState } from "./cellar.js";
import { isYear } from "./values.js";

// Where the window and this year sit on a wine's own bar, as fractions from 0 (left) to 1 (right),
// or null without a drinkvenster. Each year is one step: a window covers its last year too, and the
// marker sits in the middle of this year. The scale runs from a year before the start (or this
// year, if earlier) to a year after the end (or this year, if later), so the marker always fits.
// An open side gets an extra year of room, for the bar to fade out in. A window typed into the sheet
// by hand that the form would refuse (backwards, or a year out of bounds) gets no bar; its text stays.
export function drinkingWindowBar(wine, year) {
  const state = drinkingWindowState(wine, year);
  if (!state) return null;
  const { drinkFrom: from, drinkTo: to } = wine;
  if ([from, to].some((y) => y != null && !isYear(y)) || (from != null && to != null && from > to)) return null;
  const openStart = from == null;
  const openEnd = to == null;
  const low = Math.min(from ?? to, year) - (openStart ? 2 : 1);
  const high = Math.max(to ?? from, year) + (openEnd ? 2 : 1) + 1;
  const at = (y) => (y - low) / (high - low);
  return {
    state, from, to, openStart, openEnd,
    start: openStart ? 0 : at(from),
    end: openEnd ? 1 : at(to + 1),
    marker: at(year + 0.5),
  };
}

// How far a year label stays from the bar's ends and from the next label, as fractions of the bar.
const LABEL_EDGE = 0.08;
const LABEL_GAP = 0.16;

// The large bar's labels: the start year, "nu" and the end year, in order along the bar, each under
// the point it names. Labels that would overlap are pushed apart, and none hangs over an end.
export function windowYearLabels(bar) {
  const labels = [{ text: bar.from, at: bar.start }, { text: "nu", at: bar.marker }, { text: bar.to, at: bar.end }]
    .filter((l) => l.text != null)
    .sort((a, b) => a.at - b.at)
    .map((l) => ({ text: String(l.text), at: Math.min(Math.max(l.at, LABEL_EDGE), 1 - LABEL_EDGE) }));
  const forward = () => labels.forEach((l, i) => { if (i) l.at = Math.max(l.at, labels[i - 1].at + LABEL_GAP); });
  forward();
  const last = labels.length - 1;
  labels[last].at = Math.min(labels[last].at, 1 - LABEL_EDGE);
  for (let i = last - 1; i >= 0; i--) labels[i].at = Math.min(labels[i].at, labels[i + 1].at - LABEL_GAP);
  labels[0].at = Math.max(labels[0].at, LABEL_EDGE);
  forward();
  return labels;
}

const percent = (f) => `${(f * 100).toFixed(1)}%`;

// The bar's HTML: thin for a card, `large` with the years under it for the wine screen. It repeats
// what the drinkvenster text says, so screen readers skip it. Empty without a drinkvenster.
export function drinkingWindowBarHtml(wine, year, { large = false } = {}) {
  const bar = drinkingWindowBar(wine, year);
  if (!bar) return "";
  const classes = ["window-bar", large && "large", bar.state, bar.openStart && "open-start", bar.openEnd && "open-end"];
  const track = `<span class="track"><i style="left:${percent(bar.start)};right:${percent(1 - bar.end)}"></i>`
    + `<u style="left:${percent(bar.marker)}"></u></span>`;
  const years = large
    ? `<span class="window-years">${windowYearLabels(bar)
      .map((l) => `<span style="left:${percent(l.at)}">${l.text}</span>`).join("")}</span>`
    : "";
  return `<span class="${classes.filter(Boolean).join(" ")}" aria-hidden="true">${track}${years}</span>`;
}
