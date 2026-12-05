// The screens that show the kelder: the Kelder list with search and chips, a wine, and Gedronken,
// each with the quiet line while they show the copy kept on the phone.
import {
  CHIPS, visibleWines, cellarSummary, drinkingWindowState, wineTitle, inStock, googleSearchUrl, typeLabel,
} from "./cellar.js";
import { scoresFor, ownScore, openedFor, finishedWines } from "./tasting.js";
import { storedLine, isOnline } from "./offline.js";
import { isInstalled } from "./device.js";
import { startSteps, showsStartCard } from "./start-card.js";
import {
  esc, bottles, dateLabel, starText, priceText, drinkingWindowText, header, backHeader, nav, bottleIcon, fieldRow, textBlock,
} from "./html.js";
import {
  state, app, session, device, showScreen, takeNotice, endEdit, me, nameOf, people, thisYear, geminiKey,
} from "./state.js";
import { SCREEN } from "./history.js";
import { LIST, PLACE, listOf } from "./places.js";
import { drinkingWindowBarHtml } from "./drinking-window.js";

// ---- Offline ----

// The quiet line on the Kelder list, a wine and Gedronken while they show the stored copy.
// Online again (or online but Google out of reach), it offers to read the kelder again.
function offlineLine() {
  if (!state.offlineSince) return "";
  const online = isOnline();
  return `<p class="offline" role="status">${esc(storedLine(state.offlineSince, online))}${online
    ? ` · <button class="link" data-action="refresh">Vernieuwen</button>` : ""}</p>`;
}

// Redraws the screen the stored copy was on, after reading the kelder again or a change of
// connection. While something is being typed (the search too) only the line changes.
export function redrawStored() {
  const line = app.querySelector(".offline");
  if (!line) return;
  if (document.activeElement?.matches?.("input, textarea")) {
    if (state.offlineSince) line.outerHTML = offlineLine();
    else line.remove();
    return;
  }
  showCurrent();
}

// The Kelder list or Gedronken.
export const showList = (list) => (list === LIST.finished ? showFinished() : showCellar());

// The Kelder list, a wine or Gedronken, whichever the person was on.
export function showCurrent() {
  const { place } = state;
  return place.name === PLACE.wine ? showWine(place.id, place.from) : showList(listOf(place));
}

// ---- Shared by the lists ----

// A wine's scores, yours first.
const wineScores = (wine) => scoresFor(state.cellar.scores, wine.id, { me: me(), people: people() });

// Scores in short, for a card: "Alex ★4 · Sanne ★5".
const scoresShort = (wine) => wineScores(wine).map((s) => `${nameOf(s.person)} ★${s.stars}`).join(" · ");

// A wine on the Kelder list or Gedronken. The card opens the wine; `extra` sits beside it.
function wineCard(wine, { from = LIST.cellar, foot, extra = "" } = {}) {
  const where = [wine.region ?? wine.country, wine.grapes.join(", ")].filter(Boolean).join(" · ");
  const footText = foot ?? [bottles(wine.stock), drinkingWindowText(wine, thisYear())].filter(Boolean).join(" · ");
  const scores = scoresShort(wine);
  return `<article class="card wine"><button class="wine-open" data-action="wine" data-id="${esc(wine.id)}" data-from="${from}">
    ${bottleIcon(wine.wineType)}
    <span class="txt"><b>${esc(wineTitle(wine) || "Naamloze wijn")}</b>${where ? `<span class="where">${esc(where)}</span>` : ""}
    <span class="foot">${esc(footText)}</span>${scores ? `<span class="stars-short">${esc(scores)}</span>` : ""}
    ${foot == null ? drinkingWindowBarHtml(wine, thisYear()) : ""}</span></button>${extra}</article>`;
}

// ---- Startkaart ----

// The Startkaart's steps, or null when it doesn't show.
function startCardSteps() {
  const steps = startSteps(state.cellar, { me: me(), hasKey: Boolean(geminiKey()) });
  const shown = showsStartCard(steps, {
    offline: Boolean(state.offlineSince),
    hidden: device.startCardHidden(session.cellarId()),
  });
  return shown ? steps : null;
}

// The first steps for a new kelder, each open one a button to the screen that does it. `full` on an
// empty kelder (in place of the empty-kelder card); small above the list once there are wines,
// with only the open steps.
function startCardHtml(steps, { full }) {
  const done = steps.filter((s) => s.done).length;
  const rows = steps.map((step, i) => {
    if (step.done) {
      return full ? `<li class="step done"><span class="mark" aria-hidden="true">✓</span>
        <span class="txt"><b>${esc(step.label)}</b></span><span class="sr">, gedaan</span></li>` : "";
    }
    return `<li><button class="step" data-action="${step.action}"><span class="mark" aria-hidden="true">${i}</span>
      <span class="txt"><b>${esc(step.label)}</b>${full && step.detail ? `<span>${esc(step.detail)}</span>` : ""}</span>
      <span class="go" aria-hidden="true">›</span></button></li>`;
  }).join("");
  return `<section class="card start${full ? "" : " small"}" aria-labelledby="start-title">
    <div class="start-head"><h2 id="start-title"${full ? ` tabindex="-1"` : ""}>Aan de slag</h2>
      <span class="muted small">${done} van ${steps.length} gedaan</span></div>
    <ol class="start-steps">${rows}</ol>
    <p class="start-hide"><button class="link" data-action="start-hide" aria-label="Startkaart verbergen">Verbergen</button></p></section>`;
}

// ---- Kelder ----

function listHtml() {
  const { cellar, view } = state;
  const top = takeNotice();
  if (!cellar.wines.length) {
    const steps = startCardSteps();
    if (steps) return top + startCardHtml(steps, { full: true });
  }
  if (!cellar.wines.some(inStock)) {
    const finished = cellar.wines.length > 0;
    return `${top}<section class="card empty">${bottleIcon("red", 30, 80)}
      <div><h2 tabindex="-1">${finished ? "Alle flessen zijn op" : "Je kelder is nog leeg"}</h2>
      <p>${finished ? "Voeg een nieuwe wijn toe, of vul een gedronken wijn aan." : "Voeg je eerste wijn toe en houd zo bij hoeveel flessen je hebt."}</p>
      <button class="btn primary" data-action="nav-add">${finished ? "Wijn toevoegen" : "Eerste wijn toevoegen"}</button></div>
    </section>`;
  }
  const wines = visibleWines(cellar.wines, { ...view, year: thisYear() });
  if (!wines.length) {
    const why = view.chip === "drinkNow" && !cellar.wines.some((w) => inStock(w) && drinkingWindowState(w, thisYear()))
      ? " Nu drinken werkt voor wijnen met een drinkvenster, en die heeft nog geen van je wijnen."
      : "";
    return `${top}<p class="muted center">Geen wijnen gevonden.${why}</p>`;
  }
  return top + wines.map((w) => wineCard(w)).join("");
}

// The chips: an Overzicht bar's filter first ("Anjou ×", a tap takes it away), then the type chips.
function chipsHtml() {
  const { chip, filter } = state.view;
  const filterChip = filter ? `<button class="chip on filter" data-action="filter-clear"
    aria-label="Filter ${esc(filter.label)} weghalen">${esc(filter.label)} <span aria-hidden="true">×</span></button>` : "";
  return filterChip + CHIPS.map((c) => `<button class="chip${c.key === chip ? " on" : ""}" data-action="chip" data-chip="${c.key}"
    aria-pressed="${c.key === chip}">${esc(c.label)}</button>`).join("");
}

// How to put the app on the home screen, until it runs from there or the hint is closed.
function installHint() {
  if (isInstalled() || device.hintClosed()) return "";
  return `<section class="card hint" role="note">
    <p><b>Zet Wijnkelder op je beginscherm.</b> iPhone: tik in Safari op Deel en dan op Zet op beginscherm. Android: tik in Chrome op ⋮ en dan op App installeren.</p>
    <button class="link" data-action="hint-close">Verbergen</button></section>`;
}

export function showCellar() {
  const { cellar, view } = state;
  state.place = { name: PLACE.cellar };
  endEdit();
  const { bottles: n, drinkNow } = cellarSummary(cellar.wines, thisYear());
  const tools = cellar.wines.some(inStock)
    ? `<input class="search" id="search" type="search" placeholder="Zoek wijn of gerecht…" aria-label="Zoek in je kelder"
        autocomplete="off" value="${esc(view.query)}">
      <div class="chips" role="group" aria-label="Filter">${chipsHtml()}</div>`
    : "";
  const steps = cellar.wines.length ? startCardSteps() : null;
  showScreen({ name: SCREEN.cellar }, `${header(`${bottles(n)} · ${drinkNow} nu op hun best`, { settings: true, overview: true })}
    ${offlineLine()}${installHint()}${steps ? startCardHtml(steps, { full: false }) : ""}${tools}<div id="list">${listHtml()}</div>${nav("cellar")}`);
}

// Search and chips redraw only the list, so the keyboard stays open while typing.
export function refreshList() {
  app.querySelector("#list").innerHTML = listHtml();
  const chips = app.querySelector(".chips");
  if (chips) chips.innerHTML = chipsHtml();
}

// ---- Wijn ----

function scoresHtml(wine) {
  const { cellar, scoreDraft } = state;
  const others = wineScores(wine).filter((s) => s.person !== me().toLowerCase());
  const mine = ownScore(cellar.scores, wine.id, me());
  const draftHere = scoreDraft?.wineId === wine.id ? scoreDraft : null;
  const stars = draftHere?.stars ?? mine?.stars ?? 0;
  const note = draftHere?.note ?? mine?.note ?? "";
  const starButtons = [1, 2, 3, 4, 5].map((n) => `<button type="button" class="star${n <= stars ? " on" : ""}"
    data-action="star" data-stars="${n}" role="radio" aria-checked="${n === stars}"
    aria-label="${n} ${n === 1 ? "ster" : "sterren"}">★</button>`).join("");
  const otherScores = others.map((s) => `<div class="score">
      <p><b>${esc(nameOf(s.person))}</b> <span class="stars" aria-label="${s.stars} van 5 sterren">${starText(s.stars)}</span></p>
      ${s.note ? `<p class="score-note">${esc(s.note)}</p>` : ""}</div>`).join("");
  return `<section class="card scores"><h2>Scores</h2>
    ${otherScores || `<p class="muted">${mine ? "Nog geen score van je partner." : "Nog geen scores."}</p>`}
    <form id="score-form" class="score-form" novalidate>
      <p class="score-label"><b>Jouw score</b> <span class="muted small">${esc(nameOf(me()))}</span></p>
      <div class="star-row" role="radiogroup" aria-label="Jouw score">${starButtons}</div>
      <label class="sr" for="score-note">Notitie bij je score</label>
      <textarea id="score-note" name="note" rows="2" maxlength="500" placeholder="Korte notitie (mag leeg blijven)">${esc(note)}</textarea>
      <button class="btn primary" type="submit"${stars ? "" : " disabled"}>${mine ? "Score bijwerken" : "Score opslaan"}</button>
    </form></section>`;
}

// The bar after Fles open, with Ongedaan maken, while the undo lasts.
function undoHtml() {
  const { undo } = state;
  return undo ? `<div class="toast undo" role="status"><span>Fles geopend: ${esc(undo.title)}</span>
    <button data-action="undo-open">Ongedaan maken</button></div>` : "";
}

// A wine, opened from the Kelder list or Gedronken (`from`). A wine that is gone shows that list.
export function showWine(id, from = LIST.cellar) {
  const { cellar } = state;
  const wine = cellar?.wines.find((w) => w.id === id);
  if (!wine) return showList(from);
  state.place = { name: PLACE.wine, id, from };
  endEdit();
  const opened = openedFor(cellar.opened, wine.id);
  const where = [wine.wineType ? typeLabel(wine.wineType) : null, wine.region, wine.country].filter(Boolean).join(" · ");
  const top = takeNotice();
  const title = [wine.name ?? wine.producer ?? "Naamloze wijn", wine.vintage].filter((p) => p != null).join(" ");
  const drinkingWindowLine = drinkingWindowText(wine, thisYear());
  const pairings = wine.pairings.length
    ? `<ul class="tags">${wine.pairings.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : `<p class="muted">—</p>`;
  const drinkingWindowYears = [wine.drinkFrom, wine.drinkTo].some((y) => y != null) ? `${wine.drinkFrom ?? "…"}–${wine.drinkTo ?? "…"}` : null;
  showScreen({ name: SCREEN.wine, id, from }, `${backHeader(from === LIST.finished ? "Gedronken" : "Wijn")}
    ${offlineLine()}${top}
    <section class="card wine-top">${bottleIcon(wine.wineType, 30, 80)}
      <div class="txt">${wine.producer && wine.name ? `<p class="muted">${esc(wine.producer)}</p>` : ""}
        <h2>${esc(title)}</h2>
        ${where ? `<p class="muted">${esc(where)}</p>` : ""}
        <p class="stock">${wine.stock > 0 ? bottles(wine.stock) : "Gedronken, geen flessen meer"}${drinkingWindowLine ? ` · ${esc(drinkingWindowLine)}` : ""}</p>
        ${drinkingWindowBarHtml(wine, thisYear(), { large: true })}
      </div></section>
    <div class="actions">
      <button class="btn primary" data-action="open-bottle"${wine.stock > 0 ? "" : " disabled"}>Fles open</button>
      <button class="btn" data-action="add-one" data-id="${esc(wine.id)}">+1 fles</button>
    </div>
    ${scoresHtml(wine)}
    <section class="card"><h2>Beschrijving</h2>${textBlock(wine.description)}
      <h2>Proefnotities</h2>${textBlock(wine.tastingNotes)}
      <h2>Gerechten</h2>${pairings}</section>
    <section class="card"><dl class="fields">
      ${fieldRow("Producent", wine.producer)}${fieldRow("Naam", wine.name)}${fieldRow("Jaargang", wine.vintage)}
      ${fieldRow("Type", wine.wineType ? typeLabel(wine.wineType) : null)}${fieldRow("Druiven", wine.grapes.join(", "))}
      ${fieldRow("Land", wine.country)}${fieldRow("Regio", wine.region)}${fieldRow("Voorraad", bottles(wine.stock))}
      ${fieldRow("Drinkvenster", drinkingWindowYears)}${fieldRow("Prijs", priceText(wine.price))}${fieldRow("Winkel", wine.shop)}
      ${fieldRow("Cadeau of gelegenheid", wine.occasion)}${fieldRow("Toegevoegd", dateLabel(wine.added))}
    </dl></section>
    <section class="card"><h2>Geopend</h2>
      ${opened.length
        ? `<ul class="opened">${opened.map((o) => `<li>${esc(dateLabel(o.date))} · ${esc(nameOf(o.person))}</li>`).join("")}</ul>`
        : `<p class="muted">Nog geen fles geopend.</p>`}</section>
    <button class="btn" data-action="edit">Bewerken</button>
    <a class="btn" href="${esc(googleSearchUrl(wine))}" target="_blank" rel="noopener">Zoek op Google</a>
    ${undoHtml()}
    ${nav(from)}`);
}

// ---- Gedronken ----

export function showFinished() {
  const { cellar } = state;
  state.place = { name: PLACE.finished };
  endEdit();
  const wines = finishedWines(cellar.wines, cellar.opened);
  const top = takeNotice();
  const cards = wines.map((wine) => {
    const dates = openedFor(cellar.opened, wine.id).map((o) => dateLabel(o.date));
    const foot = dates.length ? `Geopend: ${dates.slice(0, 3).join(", ")}${dates.length > 3 ? " …" : ""}` : "Geen flessen meer";
    return wineCard(wine, {
      from: LIST.finished,
      foot,
      extra: `<button class="mini" data-action="add-one" data-id="${esc(wine.id)}" aria-label="+1 fles: ${esc(wineTitle(wine))}">+1 fles</button>`,
    });
  }).join("");
  showScreen({ name: SCREEN.finished }, `${header(wines.length === 1 ? "1 wijn gedronken" : `${wines.length} wijnen gedronken`, { settings: true })}
    ${offlineLine()}<h2 tabindex="-1">Gedronken</h2>
    ${top}
    ${cards || `<section class="card"><p>Nog niets gedronken. Wijnen waarvan alle flessen op zijn, komen hier met jullie scores.</p></section>`}
    ${nav(LIST.finished)}`);
}
