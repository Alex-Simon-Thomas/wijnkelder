// The pieces the screens are built from: escaping, Dutch wording, the error card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { esc, bottles, dateLabel, starText, priceText, drinkingWindowText, problemCard, nav, bottleIcon, header } from "../html.js";

test("text is escaped before it goes into the page", () => {
  assert.equal(esc(`<b a="1">'&'</b>`), "&#60;b a=&#34;1&#34;&#62;&#39;&#38;&#39;&#60;/b&#62;");
  assert.equal(esc(null), "");
});

test("bottles, stars and prices read in Dutch", () => {
  assert.equal(bottles(1), "1 fles");
  assert.equal(bottles(0), "0 flessen");
  assert.equal(starText(3), "★★★☆☆");
  assert.equal(priceText(14.9), "€ 14,90");
  assert.equal(priceText(null), null);
});

test("a date reads as day, short month and year; anything else stays as it is", () => {
  assert.match(dateLabel("2026-12-05"), /^5 dec\.? 2026$/);
  assert.equal(dateLabel("gisteren"), "gisteren");
  assert.equal(dateLabel(undefined), "");
});

test("the drinkvenster on a card: nu drinken, early, past, or nothing", () => {
  assert.equal(drinkingWindowText({ drinkFrom: 2024, drinkTo: 2030 }, 2026), "nu drinken, tot 2030");
  assert.equal(drinkingWindowText({ drinkFrom: 2024, drinkTo: null }, 2026), "nu drinken");
  assert.equal(drinkingWindowText({ drinkFrom: 2028, drinkTo: 2030 }, 2026), "2028–2030");
  assert.equal(drinkingWindowText({ drinkFrom: 2028, drinkTo: null }, 2026), "vanaf 2028");
  assert.equal(drinkingWindowText({ drinkFrom: null, drinkTo: 2020 }, 2026), "tot 2020, voorbij");
  assert.equal(drinkingWindowText({ drinkFrom: null, drinkTo: null }, 2026), "");
});

test("the error card escapes its message, offers the retry, and may have a line above it", () => {
  const card = problemCard("<kapot>", "Opnieuw proberen", { primary: true, before: "Opgeslagen." });
  assert.match(card, /role="alert"/);
  assert.match(card, /<p>Opgeslagen\.<\/p><p tabindex="-1">&#60;kapot&#62;<\/p>/);
  assert.match(card, /class="btn primary" data-action="retry">Opnieuw proberen</);
  const plain = problemCard("x", "y");
  assert.doesNotMatch(plain, /primary/);
  assert.equal(plain.match(/<p/g).length, 1);
});

test("the navigation marks the current item only", () => {
  const html = nav("finished");
  assert.equal(html.match(/aria-current="page"/g).length, 1);
  assert.match(html, /data-action="nav-finished" class="on"/);
  assert.doesNotMatch(nav(null), /aria-current/);
});

test("a wine without a known type gets a grey Bordeaux bottle", () => {
  assert.match(bottleIcon("rose"), /var\(--bottle-rose\).*#bottle-rose/);
  assert.match(bottleIcon(null), /var\(--muted\).*#bottle-red/);
  assert.match(bottleIcon("__proto__"), /#bottle-red/);
});

test("the Kelder header has Overzicht before Instellingen, each named for screen readers", () => {
  const html = header("3 flessen", { settings: true, overview: true });
  assert.ok(html.indexOf('aria-label="Overzicht"') < html.indexOf('aria-label="Instellingen"'));
  assert.ok(html.includes('data-action="overview"'));
  assert.ok(!header("", { settings: true }).includes("overview"));
});
