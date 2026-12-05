// Overzicht: the kelder in bars (Je kelder) and your scores next to your partner's (Jullie scores).
// Opened from the Kelder list's header; it reads only the kelder on screen, so it works on the
// stored copy too. A tap on a bar opens the Kelder list filtered on it.
import { BAR_KINDS, barKind, cellarBars, filterFromBar, wineTitle } from "./cellar.js";
import { scoreComparison } from "./tasting.js";
import { esc, bottles, starText, backHeader } from "./html.js";
import { state, app, showScreen, me, nameOf, freshView } from "./state.js";
import { SCREEN } from "./history.js";
import { showCellar } from "./cellar-screens.js";

// ---- Je kelder ----

function switchHtml() {
  const { by } = state.overview;
  return BAR_KINDS.map((k) => `<button class="chip${k.key === by ? " on" : ""}" data-action="overview-by"
    data-by="${k.key}" aria-pressed="${k.key === by}">${k.label}</button>`).join("");
}

// One button per bar, its length against the longest. Type bars take their bottle's colour.
// Each button carries its own bar, so a tap filters on the bar shown, even if the kelder was read
// again meanwhile.
function barsHtml() {
  const { by } = state.overview;
  const bars = cellarBars(state.cellar.wines, by);
  if (!bars.length) return `<p class="muted">${barKind(by).none}</p>`;
  const most = Math.max(...bars.map((b) => b.count));
  return bars.map((bar, i) => {
    const colour = bar.wineType ? `var(--bottle-${bar.wineType})` : bar.other ? "var(--muted)" : "var(--accent)";
    const width = Math.max(4, Math.round((bar.count / most) * 100));
    return `<button class="bar${bar.apart || bar.other ? " apart" : ""}" data-action="overview-bar" data-by="${by}"
      data-keys="${esc(JSON.stringify(bar.keys))}" data-label="${esc(bar.label)}"${bar.other ? " data-other" : ""}${bar.wineType ? ` data-type="${bar.wineType}"` : ""}
      aria-label="${esc(bar.label)}: ${bottles(bar.count)}. Toon in je kelder" style="--i:${i}">
      <span class="bar-label">${esc(bar.label)}</span>
      <span class="bar-track"><i style="width:${width}%;background:${colour}"></i></span>
      <span class="bar-count">${bar.count}</span></button>`;
  }).join("");
}

// ---- Jullie scores ----

const titleOf = (row) => esc(wineTitle(row.wine) || "Naamloze wijn");
const stars = (n) => `<span class="stars" aria-label="${n} van 5 sterren">${starText(n)}</span>`;

function scoresHtml() {
  const { cellar } = state;
  const result = scoreComparison(cellar.scores, cellar.wines, me());
  if (!result) {
    return `<p class="muted">Zodra jij en je partner dezelfde wijn een score geven, zie je hier jullie scores naast elkaar: waar jullie allebei dol op zijn, en waar jullie het oneens zijn.</p>`;
  }
  const { other, rows, favourites, disagreements } = result;
  const line = (label, list) => (list.length
    ? `<p class="compare-line"><b>${label}</b> ${list.map(titleOf).join(" · ")}</p>` : "");
  return `${line("Allebei dol op:", favourites)}${line("Meest oneens:", disagreements)}
    <table class="compare">
      <thead><tr><th scope="col">Wijn</th><th scope="col">${esc(nameOf(me()))}</th><th scope="col">${esc(nameOf(other))}</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><th scope="row">${titleOf(r)}</th><td>${stars(r.mine)}</td><td>${stars(r.theirs)}</td></tr>`).join("")}</tbody>
    </table>`;
}

// ---- The screen ----

// The bars grow in once, when the screen opens; switching between Regio, Druif, … doesn't.
export function showOverview() {
  showScreen({ name: SCREEN.overview }, `${backHeader("Overzicht")}
    <section class="card overview">
      <h2>Je kelder</h2>
      <div class="chips" role="group" aria-label="Tel per">${switchHtml()}</div>
      <div class="bars grow" id="bars">${barsHtml()}</div>
    </section>
    <section class="card overview">
      <h2>Jullie scores</h2>
      ${scoresHtml()}
    </section>`);
}

export function pickBarKind(button) {
  state.overview.by = button.dataset.by;
  app.querySelector(".overview .chips").innerHTML = switchHtml();
  const bars = app.querySelector("#bars");
  bars.classList.remove("grow");
  bars.innerHTML = barsHtml();
}

// A tap on a bar: the Kelder list with only that bar's wines, as a chip that can be taken away.
// A Type bar sets the type chip instead. The search starts empty, so the list matches the bar.
export function pickBar(button) {
  const { by, keys, label, type } = button.dataset;
  const bar = { keys: JSON.parse(keys), label, other: "other" in button.dataset };
  state.view = type ? { ...freshView(), chip: type } : { ...freshView(), filter: filterFromBar(by, bar) };
  showCellar();
}
