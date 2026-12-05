// Aanvullen on Toevoegen, and saving the household's Gemini-sleutel: the parts that wait on Gemini.
import { applyRequests } from "./google.js";
import { enrich, testKey, cleanKey, GEMINI_KEY_SETTING, GeminiError } from "./gemini.js";
import { TABS, settingRequest } from "./sheets.js";
import { withEnriched, enrichedLine } from "./wine-form.js";
import { state, session, thisYear, requireConnection, geminiKey, whenDrawn } from "./state.js";
import { showAdd, showEnrichWaiting, clearEnrichNote, typedOnAdd, isAddShown } from "./add-screen.js";
import { showBusy, showKeySetup, leaveKeySetup } from "./screens.js";
import { write } from "./writes.js";
import { KEY_FROM } from "./places.js";

const GEMINI_MESSAGES = {
  "gemini-key": "Gemini accepteert de Gemini-sleutel van je kelder niet. Vervang hem in Instellingen.",
  "gemini-limit": "Daglimiet van Gemini bereikt, probeer het morgen opnieuw",
  "gemini-busy": "Gemini heeft het even te druk. Probeer het over een minuut opnieuw.",
  "gemini-unusable": "Gemini gaf geen bruikbaar antwoord. Controleer de naam en probeer het opnieuw, of vul de velden zelf in.",
  offline: "Geen verbinding. Aanvullen werkt alleen met internet; de velden kun je ook zelf invullen.",
  "gemini-error": "Er ging iets mis bij Gemini. Probeer het zo opnieuw, of vul de velden zelf in.",
};

// Logs a Gemini failure and returns its code, with anything unexpected as gemini-error. Neither log
// holds the key: a GeminiError carries only Google's status and reason.
function logGeminiError(err) {
  if (err instanceof GeminiError) console.warn("Gemini:", err.message);
  else console.error(err);
  return err instanceof GeminiError && GEMINI_MESSAGES[err.code] ? err.code : "gemini-error";
}

// Shows Toevoegen again with a line under Aanvullen.
function showEnrichNote(note) {
  state.enrich.note = note;
  return showAdd(state.draft);
}

// Gemini fills in the form from the typed name. Nothing is saved: the person checks the form first.
export async function enrichWine() {
  state.draft = typedOnAdd() ?? state.draft;
  const text = state.draft.enrich.trim();
  if (!text) return showEnrichNote({ kind: "error", text: "Typ eerst de naam van de wijn, zoals op het etiket." });
  if (!requireConnection(GEMINI_MESSAGES.offline)) return;
  const key = geminiKey();
  if (!key && state.offlineSince) {
    // The copy kept on the phone leaves the key out: it is known again once the kelder is read.
    return showEnrichNote({ kind: "error", text: "Je kelder komt nog uit de bewaarde kopie. Tik in de kelder op Vernieuwen en probeer het dan opnieuw." });
  }
  if (!key) {
    return showEnrichNote({ kind: "need-key", text: "Aanvullen werkt met de gratis Gemini-sleutel van je huishouden. Die is nog niet ingesteld." });
  }
  state.enrich.waiting = true;
  showEnrichWaiting();
  clearEnrichNote();
  const { run } = state.enrich;
  let result;
  try {
    result = await enrich(key, text, { year: thisYear() });
  } catch (err) {
    result = { err };
  }
  await new Promise((resolve) => whenDrawn(resolve)); // read the screen as it is, not one being drawn
  state.enrich.waiting = false;
  showEnrichWaiting();
  // Screens stay free while Gemini answers. Only Toevoegen takes the answer: never Bewerken, and
  // never the next wine when this one was saved meanwhile.
  if (state.editing || run !== state.enrich.run) return;
  const onAdd = isAddShown();
  const typed = (onAdd && typedOnAdd()) || state.draft;
  if (!typed) return;
  if (result.err) {
    const code = logGeminiError(result.err);
    state.enrich.note = { kind: "error", code, text: GEMINI_MESSAGES[code] };
    state.draft = typed;
  } else {
    state.draft = withEnriched(typed, state.enrich.filled, result.values);
    state.enrich.filled = result.values;
    state.enrich.note = { kind: "ok", text: enrichedLine(result.filled) };
  }
  if (onAdd) showAdd(state.draft);
}

// On the key screen a bad key is the pasted one, not the kelder's: other failures read as on Toevoegen.
const keyTestMessage = (code) => (code === "gemini-key"
  ? "Gemini accepteert deze sleutel niet. Kopieer de hele sleutel opnieuw, of maak een nieuwe in AI Studio."
  : GEMINI_MESSAGES[code]);

// Tests the pasted key with one small call, then writes it into the kelder's Instellingen tab,
// over the row it had or in a new one, found in the latest read just before writing.
export function saveKey(text, from) {
  const key = cleanKey(text);
  if (!key) return showKeySetup({ from, error: "Dit lijkt geen Gemini-sleutel. Kopieer de hele sleutel uit AI Studio en plak hem opnieuw." });
  return write("De sleutel wordt getest…", () => saveKey(text, from), async (token, latest) => {
    try {
      await testKey(key);
    } catch (err) {
      if (!(err instanceof GeminiError)) throw err;
      return showKeySetup({ from, error: keyTestMessage(logGeminiError(err)) });
    }
    showBusy("De sleutel wordt opgeslagen…");
    const sheetId = latest.sheetIds[TABS.settings];
    await applyRequests(token, session.cellarId(), [settingRequest(sheetId, latest.settingRows, GEMINI_KEY_SETTING, key)]);
    state.cellar.settings = { ...state.cellar.settings, [GEMINI_KEY_SETTING]: key };
    leaveKeySetup(from, from === KEY_FROM.add ? "Gemini-sleutel opgeslagen." : "Gemini-sleutel opgeslagen. Aanvullen werkt nu op Toevoegen.");
  }, [TABS.settings]);
}
