// Scores, Fles open and Gedronken: who gave which score, which bottles were opened, and the plans for
// the writes that change the kelder (a new wine, bottles, scores, and ids written back).
// Pure functions only, so Node's test runner can check them.
// A plan works on `latest`: the tabs it changes, read again just before writing, so two phones
// don't undo each other's bottles.
import {
  TABS, SCORE_COLUMNS, OPENED_COLUMNS, recordToRow, recordCellRequests,
  appendRowRequest, deleteRowRequest, wineCellRequest, settingsFromRows, settingRowsFromValues,
  rowsToWines, scoresFromRows, openedFromRows, newWineRequests, hasWineColumn,
} from "./sheets.js";
import { AppError } from "./errors.js";
import { normalize, wineTitle } from "./cellar.js";

export const sameEmail = (a, b) => Boolean(a) && Boolean(b) && a.toLowerCase() === b.toLowerCase();

// ---- People ----

// First names live in Instellingen as "naam <email>" rows, written by each person's own phone,
// so the partner's name shows on your phone too.
export const NAME_PREFIX = "naam ";
export const nameKey = (email) => `${NAME_PREFIX}${email.toLowerCase()}`;

export function peopleFromSettings(settings) {
  const people = new Map();
  for (const [key, value] of Object.entries(settings ?? {})) {
    if (key.toLowerCase().startsWith(NAME_PREFIX) && String(value).trim()) {
      people.set(key.slice(NAME_PREFIX.length).trim().toLowerCase(), String(value).trim());
    }
  }
  return people;
}

const capital = (word) => word[0].toUpperCase() + word.slice(1);

// A person's first name: the one they signed in with, else a guess from their email
// ("sanne.devries@" → "Sanne"; an initial is skipped: "j.devries@" → "Devries").
export function firstName(email, people) {
  if (!email) return "Iemand";
  const known = people?.get(email.toLowerCase());
  if (known) return capital(known);
  const words = email.split("@")[0].split(/[._+\-\d]/).filter(Boolean);
  const word = words.find((w) => w.length > 1) ?? words[0] ?? email;
  return capital(word.toLowerCase());
}

// The kelder's tabs, read in one call, as the app uses them. `valuesByTab` maps a tab's title to
// its values (header first); a tab that wasn't read is simply empty.
export function cellarFromValues(valuesByTab, sheetIds = {}) {
  const tab = (title) => valuesByTab[title] ?? [];
  const settings = settingsFromRows(tab(TABS.settings));
  return {
    sheetIds,
    header: tab(TABS.wines)[0] ?? [],
    wines: rowsToWines(tab(TABS.wines)),
    scoreHeader: tab(TABS.scores)[0] ?? [],
    scores: scoresFromRows(tab(TABS.scores)),
    openedHeader: tab(TABS.opened)[0] ?? [],
    opened: openedFromRows(tab(TABS.opened)),
    settings,
    settingRows: settingRowsFromValues(tab(TABS.settings)),
    people: peopleFromSettings(settings),
  };
}

// ---- Scores ----

// A wine's scores with stars, yours first, then by first name.
export function scoresFor(scores, wineId, { me, people } = {}) {
  return scores
    .filter((s) => s.wineId === wineId && s.stars)
    .sort((a, b) => (sameEmail(b.person, me) - sameEmail(a.person, me))
      || firstName(a.person, people).localeCompare(firstName(b.person, people), "nl"));
}

export function ownScore(scores, wineId, me) {
  return scores.find((s) => s.wineId === wineId && sameEmail(s.person, me)) ?? null;
}

// The requests that save your score: your own row is overwritten, or a new row added.
// Nobody else's row is touched. Also adds your first name to Instellingen if it isn't there yet.
export function saveScoreRequests(latest, { wineId, me, myName, stars, note, date }) {
  if (!(Number.isInteger(stars) && stars >= 1 && stars <= 5)) throw new Error("Stars must be 1 to 5");
  const record = { wineId, person: me.toLowerCase(), stars, note: note?.trim() ?? "", date };
  const sheetId = latest.sheetIds[TABS.scores];
  const mine = ownScore(latest.scores, wineId, me);
  const requests = mine
    ? recordCellRequests(sheetId, latest.scoreHeader, mine.row, { stars, note: record.note, date }, SCORE_COLUMNS)
    : appendRequests(sheetId, latest.scoreHeader, recordToRow(record, SCORE_COLUMNS, latest.scoreHeader), SCORE_COLUMNS);
  const wine = latest.wines.find((w) => w.id === wineId);
  if (wine) requests.push(...idRequests(latest, wine));
  if (myName && !latest.people.has(me.toLowerCase())) {
    requests.push(appendRowRequest(latest.sheetIds[TABS.settings], [nameKey(me), myName]));
  }
  return requests;
}

// An append, with the header row put back first if the tab was emptied by hand.
function appendRequests(sheetId, header, values, columns) {
  return header?.length
    ? [appendRowRequest(sheetId, values)]
    : [appendRowRequest(sheetId, Object.values(columns)), appendRowRequest(sheetId, values)];
}

// Rows typed into the sheet without an id get a new random id on every read. Before a plan, give
// such a row in the latest read the id this phone already knows it by (same row, same wine), so the
// write finds it; the plan then writes that id into the sheet.
export function adoptIds(latest, known) {
  for (const wine of latest.wines) {
    if (!wine.idIsNew) continue;
    const same = known.find((k) => k.idIsNew && k.row === wine.row && wineTitle(k) === wineTitle(wine));
    if (same) wine.id = same.id;
  }
  return latest;
}

// The voorraad cell of a wine, plus its id cell when the id isn't in the sheet yet.
// Throws when the sheet has no voorraad column, so a bottle is never logged without being taken.
function stockRequests(latest, wine, stock) {
  const sheetId = latest.sheetIds[TABS.wines];
  const request = wineCellRequest(sheetId, latest.header, wine.row, "stock", stock);
  if (!request) throw new AppError("no-stock-column", "The Wijnen tab has no voorraad column");
  return [request, ...idRequests(latest, wine)];
}

// The id cell of a wine whose id isn't in the sheet yet (none without an id column).
export function idRequests(latest, wine) {
  const request = wine.idIsNew && wineCellRequest(latest.sheetIds[TABS.wines], latest.header, wine.row, "id", wine.id);
  return request ? [request] : [];
}

// ---- Jullie scores (Overzicht) ----

// You next to the other person who scored the most of the same wines (in practice your partner).
// Null when no one shares a scored wine with you. `rows`: every wine you both scored, finished
// (gedronken) ones too, the biggest difference first, then by title, as { wine, mine, theirs, diff }.
// `favourites`: both 4 stars or more, the highest together first, up to three. `disagreements`:
// two stars or more apart, the biggest first, up to three. Scores of a wine whose row was taken out
// of the sheet are left out: there is no title to show.
export function scoreComparison(scores, wines, me) {
  if (!me) return null;
  const byId = new Map(wines.map((w) => [w.id, w]));
  const starsOf = new Map(); // person → wineId → stars, their first score of each wine
  for (const s of scores) {
    if (!s.stars || !s.person || !byId.has(s.wineId)) continue;
    const person = s.person.toLowerCase();
    if (!starsOf.has(person)) starsOf.set(person, new Map());
    if (!starsOf.get(person).has(s.wineId)) starsOf.get(person).set(s.wineId, s.stars);
  }
  const mine = starsOf.get(me.toLowerCase());
  if (!mine) return null;
  const shared = (person) => [...starsOf.get(person).keys()].filter((id) => mine.has(id));
  const other = [...starsOf.keys()]
    .filter((p) => !sameEmail(p, me))
    .map((p) => ({ p, n: shared(p).length }))
    .filter(({ n }) => n > 0)
    .sort((a, b) => b.n - a.n || a.p.localeCompare(b.p))[0]?.p;
  if (!other) return null;
  const byTitle = (a, b) => normalize(wineTitle(a.wine)).localeCompare(normalize(wineTitle(b.wine)), "nl");
  const rows = shared(other).map((id) => {
    const row = { wine: byId.get(id), mine: mine.get(id), theirs: starsOf.get(other).get(id) };
    return { ...row, diff: Math.abs(row.mine - row.theirs) };
  }).sort((a, b) => b.diff - a.diff || byTitle(a, b));
  const favourites = rows.filter((r) => r.mine >= 4 && r.theirs >= 4)
    .sort((a, b) => (b.mine + b.theirs) - (a.mine + a.theirs) || byTitle(a, b)).slice(0, 3);
  const disagreements = rows.filter((r) => r.diff >= 2).slice(0, 3);
  return { other, rows, favourites, disagreements };
}

// ---- Fles open and undo ----

// Fles open, planned on the latest read: voorraad −1 and a row in Geopend, in one batch.
// Null when the wine is gone or has no bottles left (the other phone opened the last one).
export function openBottlePlan(latest, { wineId, me, date }) {
  const wine = latest.wines.find((w) => w.id === wineId);
  if (!wine || wine.stock <= 0) return null;
  const stock = wine.stock - 1;
  const record = { wineId, date, person: me.toLowerCase() };
  return {
    stock,
    wine,
    opened: record,
    requests: [
      ...stockRequests(latest, wine, stock),
      ...appendRequests(latest.sheetIds[TABS.opened], latest.openedHeader,
        recordToRow(record, OPENED_COLUMNS, latest.openedHeader), OPENED_COLUMNS),
    ],
  };
}

// Undo, planned on the latest read: voorraad +1 and the Geopend row removed (the last one that
// matches, in case the same person opened two bottles of it today). Null when the wine is gone.
// Without a matching Geopend row the bottle is already back: no requests, so it is never added twice.
export function undoOpenPlan(latest, opened) {
  const wine = latest.wines.find((w) => w.id === opened.wineId);
  if (!wine) return null;
  const row = latest.opened
    .filter((o) => o.wineId === opened.wineId && o.date === opened.date && sameEmail(o.person, opened.person))
    .at(-1)?.row;
  if (!row) return { stock: wine.stock, requests: [] };
  const stock = wine.stock + 1;
  return {
    stock,
    requests: [...stockRequests(latest, wine, stock), deleteRowRequest(latest.sheetIds[TABS.opened], row)],
  };
}

// +1 fles, or the bottles of a wine typed on Toevoegen that was already in the kelder, planned on the
// latest read. Null when the wine is gone.
export function addBottlePlan(latest, wineId, count = 1) {
  const wine = latest.wines.find((w) => w.id === wineId);
  if (!wine) return null;
  const stock = Math.max(wine.stock, 0) + count;
  return { stock, wine, requests: stockRequests(latest, wine, stock) };
}

// ---- Toevoegen ----

// A new wine as a row in Wijnen, with its id and the date it was added. Throws "no-columns" when the
// tab has rows but no naam or producent column (a title above the header row, say): the row would be
// saved empty. An emptied tab is fine: it gets its header row back with the wine.
export function newWinePlan(latest, wine, { id, date }) {
  const { header } = latest;
  if (header.length && !hasWineColumn(header, "name") && !hasWineColumn(header, "producer")) throw new AppError("no-columns");
  const row = { ...wine, id, added: date };
  return { wine: row, requests: newWineRequests(latest.sheetIds[TABS.wines], header, row) };
}

// ---- Ids written back ----

// Rows typed into the sheet by hand got an id on reading (`known`, the kelder on screen). The plan writes
// those ids into the latest read's rows, but only onto a row that still holds the same wine, so a sheet
// sorted or trimmed on the other phone never gets an id in another wine's row. `ids` are the wines whose
// id gets written.
export function idWriteBackPlan(latest, known) {
  const unkept = new Set(known.filter((w) => w.idIsNew).map((w) => w.id));
  adoptIds(latest, known);
  const writes = latest.wines
    .filter((w) => w.idIsNew && unkept.has(w.id))
    .map((w) => ({ id: w.id, requests: idRequests(latest, w) }))
    .filter((w) => w.requests.length); // none without an id column
  return { ids: writes.map((w) => w.id), requests: writes.flatMap((w) => w.requests) };
}

// ---- Gedronken ----

// The dates a wine's bottles were opened, newest first, with who opened them.
export function openedFor(opened, wineId) {
  return opened
    .filter((o) => o.wineId === wineId && o.date)
    .sort((a, b) => b.date.localeCompare(a.date) || b.row - a.row);
}

// Gedronken: wines at voorraad 0, the most recently opened first. A wine with no Geopend rows
// (its voorraad was set to 0 in the sheet) goes by the date it was added, then by title.
export function finishedWines(wines, opened) {
  const last = new Map();
  for (const o of opened) {
    if (o.date && !(last.get(o.wineId) >= o.date)) last.set(o.wineId, o.date);
  }
  const when = (w) => last.get(w.id) ?? w.added ?? "";
  return wines
    .filter((w) => (w.stock ?? 0) <= 0)
    .sort((a, b) => when(b).localeCompare(when(a))
      || normalize(wineTitle(a)).localeCompare(normalize(wineTitle(b)), "nl"));
}
