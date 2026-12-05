// A failure the screens know how to show: a short code, with a detail for the console, and its
// Dutch message. Pure, so Node's test runner can check it.
export class AppError extends Error {
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

export const MESSAGES = {
  cancelled: "Inloggen is afgebroken.",
  "popup-blocked": "Je browser hield het inlogvenster van Google tegen. Sta pop-ups toe voor deze site en probeer het opnieuw.",
  "no-drive-access": "Wijnkelder heeft toegang tot Google Drive nodig om je kelder te bewaren. Vink die toegang aan als Google erom vraagt.",
  expired: "Je verbinding met Google is verlopen. Log even opnieuw in.",
  offline: "Geen verbinding. Controleer je internet en probeer het opnieuw.",
  "read-only": "Je mag deze kelder alleen bekijken. Vraag de eigenaar om je in Google Sheets bewerker van de sheet te maken en probeer het dan opnieuw.",
  "no-columns": "In het tabblad Wijnen ontbreken de kolomkoppen 'naam' en 'producent' in rij 1. Zet de kolomkoppen terug in de eerste rij van je sheet en probeer het opnieuw.",
  "no-stock-column": "In het tabblad Wijnen ontbreekt de kolomkop 'voorraad' in rij 1. Zet die kolomkop terug in de eerste rij van je sheet en probeer het opnieuw.",
  "not-found": "Je kelder kan niet worden geopend. Misschien is de sheet verwijderd of staat hij in de prullenbak van Google Drive, of is hij niet meer met je gedeeld. Haal hem terug, vraag je partner hem opnieuw te delen, of kies een andere kelder.",
  "not-a-cellar": "Deze sheet is geen Wijnkelder: de tabbladen Wijnen, Scores, Geopend en Instellingen ontbreken.",
  unknown: "Er ging iets mis. Probeer het opnieuw.",
};

// A sheet just picked in the file picker that can't be used as the kelder.
export const PICK_MESSAGES = {
  "not-found": "Deze sheet kan niet worden geopend. Misschien staat hij in de prullenbak van Google Drive.",
  "not-a-cellar": MESSAGES["not-a-cellar"],
  unknown: "Er ging iets mis bij Google. Probeer het zo opnieuw.",
};

// The code of a failure the screens know, or "unknown" for anything else (a bug, say).
export const errorCode = (err) => (err instanceof AppError && Object.hasOwn(MESSAGES, err.code) ? err.code : "unknown");

// The kelder can't be opened any more (deleted, or no longer shared): the way forward is another kelder.
export const isLostCellar = (code) => code === "not-found" || code === "not-a-cellar";

// What the retry button says: signing in again, or trying again.
const SIGN_IN_AGAIN = new Set(["cancelled", "popup-blocked", "no-drive-access", "expired"]);
export const retryLabel = (code) => (SIGN_IN_AGAIN.has(code) ? "Opnieuw inloggen" : "Opnieuw proberen");
