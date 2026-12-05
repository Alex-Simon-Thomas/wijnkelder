// The Startkaart: the first steps for a new kelder, and which of them are done.
// Pure functions only, so Node's test runner can check them.
import { sameEmail } from "./tasting.js";

// The steps in order. `action` is what an open step's button does (see app.js); "Kelder gemaakt"
// is always done, so it has none.
export const START_STEPS = [
  { key: "cellar", label: "Kelder gemaakt" },
  { key: "wine", label: "Voeg je eerste wijn toe", action: "nav-add" },
  { key: "gemini", label: "Stel Gemini in", detail: "Dan vult de app wijnen voor je aan", action: "start-key" },
  { key: "partner", label: "Nodig je partner uit", detail: "Jullie zien dan dezelfde kelder", action: "start-share" },
];

// Whether someone other than `me` has used the kelder: an email in Scores, Geopend or a `naam` row.
export function hasPartner({ scores = [], opened = [], people = new Map() }, me) {
  const emails = [...scores.map((s) => s.person), ...opened.map((o) => o.person), ...people.keys()];
  return emails.some((email) => email && !sameEmail(email, me));
}

// Each step with whether it is done. `hasKey`: the household's Gemini-sleutel is set.
export function startSteps(cellar, { me, hasKey }) {
  const done = {
    cellar: true,
    wine: cellar.wines.length > 0, // a finished wine counts too
    gemini: Boolean(hasKey),
    partner: hasPartner(cellar, me),
  };
  return START_STEPS.map((step) => ({ ...step, done: done[step.key] }));
}

// The card shows until every step is done or it was hidden on this phone. Not on the stored offline
// copy: it leaves the key out, so the Gemini step can't be told.
export const showsStartCard = (steps, { offline, hidden }) => !offline && !hidden && steps.some((s) => !s.done);
