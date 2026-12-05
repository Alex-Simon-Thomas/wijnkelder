// Gemini: the household's own key, the Aanvullen prompt, and checking its answer.
// Everything except `generate` is pure, so Node's test runner checks it without calling Gemini.
// The key only ever goes in the x-goog-api-key header: never in a URL, a log or an error.
import { WINE_TYPES } from "./sheets.js";
import { normalize } from "./cellar.js";
import { isOnline } from "./offline.js";
import { AppError } from "./errors.js";
import { splitList, isNonVintage, isYear, isVintageYear } from "./values.js";

// The one place the models are named, in the order they are tried. Both are free, without free search
// grounding (so none is asked for), and each has its own daily limit. Flash-lite answers fast; the next
// one is the backup for when it is busy or has reached its limit.
export const MODELS = ["gemini-3.5-flash-lite", "gemini-4-hydrogen"];
const endpoint = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

// The key's name in the Instellingen tab.
export const GEMINI_KEY_SETTING = "gemini-sleutel";

// Where the owner makes a key.
export const GEMINI_KEY_PAGE = "https://aistudio.google.com/apikey";

// Codes the screens know: gemini-key (bad key), gemini-limit (daily limit), gemini-busy (per minute),
// gemini-unusable (no usable answer), offline, gemini-error (anything else). gemini-model (a model that
// is gone or refuses the request) only passes the prompt on to the next model.
export class GeminiError extends AppError {}

// A pasted key without spaces or quotes around it, or null if it can't be one.
export function cleanKey(text) {
  const key = String(text ?? "").trim().replace(/^["']|["']$/g, "");
  return /^[A-Za-z0-9._-]{20,200}$/.test(key) ? key : null;
}

// The last four characters, so Settings can show which key is in use without showing it.
export function keyHint(key) {
  return key ? `…${String(key).slice(-4)}` : "";
}

// ---- Aanvullen ----

// The answer's fields, in the fixed shape the prompt asks for.
const SHAPE = `{
  "producer": "naam van de producent of null",
  "name": "naam van de wijn zonder producent en jaartal, of null",
  "vintage": 2019,
  "wineType": "rood",
  "grapes": ["druif"],
  "country": "land in het Nederlands",
  "region": "regio of appellation",
  "description": "2 of 3 zinnen over producent, streek en stijl",
  "tastingNotes": "1 of 2 zinnen over geur en smaak",
  "pairings": ["kort gerecht"],
  "drinkingWindow": { "from": 2024, "to": 2030 }
}`;

// The name as the person typed it, on one line and without quotes that could end the prompt's quote.
function cleanName(text) {
  return String(text ?? "").replace(/[\s"“”]+/g, " ").trim().slice(0, 200);
}

// The Dutch prompt for one wine. `year` lets Gemini place the drinkvenster.
export function enrichPrompt(text, { year }) {
  return [
    "Je bent een wijnkenner. Vul de gegevens aan van deze wijn:",
    `"${cleanName(text)}"`,
    "",
    "Antwoord alleen met JSON in precies deze vorm:",
    SHAPE,
    "",
    "Regels:",
    `- wineType is een van: ${Object.values(WINE_TYPES).join(", ")}.`,
    '- vintage is het jaartal uit de naam als een getal, "NV" voor een wijn zonder jaargang, of null als het jaartal niet in de naam staat.',
    "- grapes en pairings zijn lijsten met korte namen zonder komma's. pairings zijn 3 tot 5 gerechten bij de wijn.",
    "- country, description, tastingNotes en pairings in het Nederlands.",
    `- drinkingWindow: de jaren waarin deze wijn op zijn best is. Het is nu ${year}.`,
    "- Gebruik null voor wat je niet weet. Verzin geen producent of jaartal.",
  ].join("\n");
}

// The generateContent body: one prompt, and an answer in JSON. The model thinks "high" by default,
// which can take over a minute; "low" is its lowest level. The output limit counts thinking too, so it
// leaves room for both, and stops a runaway answer from running on for minutes.
export function requestBody(prompt) {
  return {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: "low" },
    },
  };
}

// The text of Gemini's first answer, or null when there is none (blocked, empty).
export function answerText(response) {
  const parts = response?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  // A thinking model may also send its thoughts as parts marked `thought`: only the answer counts.
  const text = parts.map((p) => (typeof p?.text === "string" && !p.thought ? p.text : "")).join("").trim();
  return text || null;
}

// JSON from Gemini's text: the whole text, or the object in it when it is wrapped in a ``` block
// or a sentence. Null when it doesn't parse.
export function parseJson(text) {
  const body = String(text ?? "").trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  for (const candidate of [body, start !== -1 && end > start ? body.slice(start, end + 1) : null]) {
    if (candidate === null) continue;
    try {
      return JSON.parse(candidate);
    } catch {
      // try the next
    }
  }
  return null;
}

const isText = (v) => typeof v === "string" && v.trim() !== "" && !/^(null|onbekend|unknown|n\/a)$/i.test(v.trim());
const short = (v, max) => (isText(v) ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);

// A list item may not hold a comma or semicolon: the form splits on them.
function list(v, max = 8) {
  const items = Array.isArray(v) ? v : isText(v) ? splitList(v) : [];
  const clean = items
    .map((item) => short(typeof item === "string" ? item.replace(/\s*[;,]\s*/g, " en ") : item, 60))
    .filter(Boolean);
  return [...new Set(clean)].slice(0, max);
}

const asYear = (v) => {
  const n = typeof v === "number" ? v : isText(v) && /^\s*\d{4}\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) ? n : null;
};

// "Rosé", "rose" and "ROSE" are the same type.
function wineType(v) {
  if (!isText(v)) return null;
  const t = normalize(v);
  const aliases = { mousserend: "sparkling", schuimwijn: "sparkling", zoet: "dessert" };
  const found = Object.entries(WINE_TYPES).find(([code, dutch]) => t === code || t === normalize(dutch));
  return found ? found[0] : aliases[t] ?? null;
}

// Gemini's answer (the parsed generateContent response) to form values: { values, filled }.
// `values` holds text for each usable field, as the Toevoegen form takes it; `filled` lists their keys.
// Throws GeminiError "gemini-unusable" when nothing in the answer is usable.
export function enrichFromAnswer(response, { year }) {
  const parsed = parseJson(answerText(response));
  // One wine wrapped in a list is still that wine.
  const data = Array.isArray(parsed) && parsed.length === 1 ? parsed[0] : parsed;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    const why = response?.candidates?.[0]?.finishReason ?? response?.promptFeedback?.blockReason ?? "no candidate";
    throw new GeminiError("gemini-unusable", `no JSON object (${why})`);
  }
  const values = {};
  const put = (key, value) => {
    if (value !== null && value !== "") values[key] = String(value);
  };

  put("producer", short(data.producer, 100));
  put("name", short(data.name, 100));
  put("country", short(data.country, 60));
  put("region", short(data.region, 100));
  put("description", short(data.description, 1000));
  put("tastingNotes", short(data.tastingNotes, 1000));
  put("wineType", wineType(data.wineType));

  if (isText(data.vintage) && isNonVintage(data.vintage)) put("vintage", "NV");
  else {
    const v = asYear(data.vintage);
    if (isVintageYear(v, year)) put("vintage", v);
  }

  const grapes = list(data.grapes);
  if (grapes.length) values.grapes = grapes.join(", ");
  const pairings = list(data.pairings);
  if (pairings.length) values.pairings = pairings.join(", ");

  const drinkingWindow = data.drinkingWindow && typeof data.drinkingWindow === "object" ? data.drinkingWindow : {};
  const from = asYear(drinkingWindow.from);
  const to = asYear(drinkingWindow.to);
  if (isYear(from) && isYear(to) && from > to) {
    // A window that ends before it starts is unusable as a whole.
  } else {
    if (isYear(from)) put("drinkFrom", from);
    if (isYear(to)) put("drinkTo", to);
  }

  const filled = Object.keys(values);
  if (!filled.length) throw new GeminiError("gemini-unusable", "no usable fields");
  return { values, filled };
}

// ---- Errors ----

// An HTTP error from Gemini to a GeminiError. `body` is the parsed error JSON, if any.
// Only the status and Google's reason go into the error: never the key, never the request.
export function errorFromResponse(status, body) {
  const error = body?.error ?? {};
  const details = Array.isArray(error.details) ? error.details : [];
  const reasons = details.map((d) => d?.reason).filter(Boolean);
  const quotaIds = details.flatMap((d) => (Array.isArray(d?.violations) ? d.violations : []))
    .map((v) => String(v?.quotaId ?? v?.quotaMetric ?? ""));
  const message = String(error.message ?? "");
  const detail = [`HTTP ${status}`, error.status, ...reasons].filter(Boolean).join(" ");

  const badKey = reasons.some((r) => /API_KEY/.test(r)) || /api key/i.test(message);
  // A 403 is about the key unless Google names another reason (a model not offered here, say).
  const keyDenied = status === 403 && (!reasons.length || badKey || reasons.some((r) => /ACCESS_DENIED|SERVICE_DISABLED/.test(r)));
  if (status === 401 || keyDenied || (status === 400 && badKey)) return new GeminiError("gemini-key", detail);
  if (status === 429) {
    // Per day unless Google says per minute, or asks to retry within two minutes.
    const retry = details.map((d) => parseFloat(d?.retryDelay)).find(Number.isFinite);
    const perDay = quotaIds.some((q) => /per ?day/i.test(q));
    const perMinute = quotaIds.some((q) => /per ?minute/i.test(q)) || (retry !== undefined && retry <= 120);
    return new GeminiError(perMinute && !perDay ? "gemini-busy" : "gemini-limit", detail);
  }
  // Overloaded or timed out on Google's side: worth trying again in a minute.
  if (status === 503 || status === 504) return new GeminiError("gemini-busy", detail);
  // The model is gone, or refuses this request: the next model may still answer.
  if (status === 404 || status === 400) return new GeminiError("gemini-model", detail);
  return new GeminiError("gemini-error", detail);
}

// ---- The call (browser) ----

// How long to wait for an answer. Without a limit a hung call would keep the tap waiting for good.
// Per model, so with the backup a person waits at most a minute.
const TIMEOUT_MS = 30_000;

// Sends one prompt to one model and returns the parsed response. `fetcher` is fetch, or a stand-in in tests.
export async function generate(key, body, {
  model = MODELS[0], fetcher = globalThis.fetch, online = isOnline, timeoutMs = TIMEOUT_MS,
} = {}) {
  if (!online()) throw new GeminiError("offline");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response;
    try {
      response = await fetcher(endpoint(model), {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      throw controller.signal.aborted ? new GeminiError("gemini-busy", "timeout") : new GeminiError("offline", err?.name);
    }
    return await readResponse(response, controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function readResponse(response, signal) {
  const json = await response.json().catch(() => {
    if (signal.aborted) throw new GeminiError("gemini-busy", "timeout");
    return null;
  });
  if (!response.ok) throw errorFromResponse(response.status, json);
  if (!json) throw new GeminiError("gemini-unusable", "no JSON response");
  return json;
}

const RETRY_ELSEWHERE = new Set(["gemini-busy", "gemini-limit", "gemini-model"]);

// Sends one prompt to the first model that answers. A busy model, one at its daily limit or one that
// is gone passes the prompt on to the next; any other failure (a bad key, no connection) stops at once.
// When every model failed, the daily limit is reported only if all of them reached it: otherwise a
// minute may be enough.
export async function ask(key, body, options = {}) {
  const failures = [];
  for (const model of MODELS) {
    try {
      return await generate(key, body, { ...options, model });
    } catch (err) {
      if (!RETRY_ELSEWHERE.has(err.code)) throw err;
      failures.push(err);
    }
  }
  throw failures.find((e) => e.code === "gemini-busy") ?? failures.find((e) => e.code === "gemini-limit") ?? failures.at(-1);
}

// Fills in a wine from what the person typed: { values, filled } for the form.
export async function enrich(key, text, { year, ...options }) {
  const response = await ask(key, requestBody(enrichPrompt(text, { year })), options);
  return enrichFromAnswer(response, { year });
}

// One small call to check a pasted key before it is saved, passed on to the backup when a model is busy.
// A reached daily limit means Google knew the key, so it works. Busy everywhere is an error: the key
// was never checked, so it isn't saved.
export async function testKey(key, options) {
  try {
    await ask(key, requestBody('Antwoord met {"ok": true}'), options);
  } catch (err) {
    if (err.code !== "gemini-limit") throw err;
  }
}
