// The phone remembers the account, the token while it lasts, and the kelder per account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSession } from "../session.js";

function fakeStorage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
}

const alex = { email: "alex@example.com", name: "Alex", firstName: "Alex" };

test("a new phone has no account, token or kelder", () => {
  const s = createSession(fakeStorage());
  assert.equal(s.account(), null);
  assert.equal(s.token(), null);
  assert.equal(s.cellarId(), null);
});

test("the token lives in its own storage and never with the account", () => {
  const storage = fakeStorage();
  const tab = fakeStorage();
  const s = createSession(storage, undefined, tab);
  s.signedIn(alex, { accessToken: "t", expiresAt: Date.now() + 3600_000 });
  assert.equal(s.token(), "t");
  assert.doesNotMatch(storage.getItem("wijnkelder.session"), /"t"|accessToken/);
  // The app closed and opened again: a new tab storage, so no token, but still signed in.
  const next = createSession(storage, undefined, fakeStorage());
  assert.equal(next.token(), null);
  assert.deepEqual(next.account(), alex);
});

test("a tab storage that refuses still signs in, until a reload", () => {
  const refusing = { getItem: () => null, setItem: () => { throw new Error("blocked"); } };
  const s = createSession(fakeStorage(), undefined, refusing);
  s.signedIn(alex, { accessToken: "t", expiresAt: Date.now() + 3600_000 });
  assert.equal(s.token(), "t");
  s.signedOut();
  assert.equal(s.token(), null);
});

test("a token an earlier release kept with the account is removed and never used", () => {
  const storage = fakeStorage();
  storage.setItem("wijnkelder.session", JSON.stringify({ account: alex, token: { accessToken: "old", expiresAt: Date.now() + 3600_000 } }));
  const s = createSession(storage, undefined, fakeStorage());
  assert.equal(s.token(), null);
  assert.doesNotMatch(storage.getItem("wijnkelder.session"), /old/);
  assert.deepEqual(s.account(), alex);
});

test("the kelder id is remembered across launches", () => {
  const storage = fakeStorage();
  const first = createSession(storage);
  first.signedIn(alex, { accessToken: "t", expiresAt: Date.now() + 3600_000 });
  first.rememberCellar("sheet-1");
  const next = createSession(storage);
  assert.deepEqual(next.account(), alex);
  assert.equal(next.cellarId(), "sheet-1");
  assert.equal(next.token(), "t");
});

test("a token counts as gone a minute before it expires", () => {
  let now = 0;
  const s = createSession(fakeStorage(), () => now);
  s.signedIn(alex, { accessToken: "t", expiresAt: 3600_000 });
  now = 3600_000 - 61_000;
  assert.equal(s.token(), "t");
  now = 3600_000 - 59_000;
  assert.equal(s.token(), null);
});

test("signing out keeps the kelder for when the same account signs back in", () => {
  const s = createSession(fakeStorage());
  s.signedIn(alex, { accessToken: "t", expiresAt: Date.now() + 3600_000 });
  s.rememberCellar("sheet-1");
  s.signedOut();
  assert.equal(s.account(), null);
  assert.equal(s.cellarId(), null);
  s.signedIn(alex, { accessToken: "t2", expiresAt: Date.now() + 3600_000 });
  assert.equal(s.cellarId(), "sheet-1");
  s.signedIn({ ...alex, email: "partner@example.com" }, { accessToken: "t3", expiresAt: Date.now() + 3600_000 });
  assert.equal(s.cellarId(), null);
});

test("picking another kelder replaces the remembered one", () => {
  const s = createSession(fakeStorage());
  s.signedIn(alex, { accessToken: "t", expiresAt: Date.now() + 3600_000 });
  s.rememberCellar("sheet-1");
  s.rememberCellar("sheet-2");
  assert.equal(s.cellarId(), "sheet-2");
});

test("unreadable stored data starts fresh instead of breaking the app", () => {
  const storage = fakeStorage();
  storage.setItem("wijnkelder.session", "{not json");
  assert.equal(createSession(storage).account(), null);
});
