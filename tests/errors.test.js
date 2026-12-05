// Errors the screens know, and their retry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AppError, MESSAGES, PICK_MESSAGES, errorCode, isLostCellar, retryLabel } from "../errors.js";

test("a known AppError keeps its code; anything else is unknown, and unknown has a message too", () => {
  assert.equal(errorCode(new AppError("read-only")), "read-only");
  assert.equal(errorCode(new AppError("nonsense")), "unknown");
  assert.equal(errorCode(new AppError("toString")), "unknown");
  assert.equal(errorCode(new TypeError("x")), "unknown");
  assert.equal(errorCode(undefined), "unknown");
  assert.ok(MESSAGES.unknown);
});

test("every code has a Dutch message, and so has every picker code", () => {
  for (const text of [...Object.values(MESSAGES), ...Object.values(PICK_MESSAGES)]) assert.ok(text.length > 10);
});

test("a deleted or foreign sheet means choosing another kelder", () => {
  assert.equal(isLostCellar("not-found"), true);
  assert.equal(isLostCellar("not-a-cellar"), true);
  assert.equal(isLostCellar("offline"), false);
});

test("sign-in failures retry by signing in again; the rest by trying again", () => {
  for (const code of ["cancelled", "popup-blocked", "no-drive-access", "expired"]) assert.equal(retryLabel(code), "Opnieuw inloggen");
  for (const code of ["offline", "read-only", "unknown"]) assert.equal(retryLabel(code), "Opnieuw proberen");
});
