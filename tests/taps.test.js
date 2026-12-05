// One tap at a time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTapLock, ENRICH } from "../taps.js";

const button = () => ({ disabled: false, isConnected: true });

// A task that waits until it is told to finish.
function pendingTask() {
  let finish;
  const done = new Promise((resolve) => {
    finish = resolve;
  });
  return { run: () => done, finish };
}

test("a second write while one runs is ignored, and the button is disabled meanwhile", async () => {
  const run = createTapLock({ hasToken: () => true });
  const first = pendingTask();
  const b = button();
  const running = run("save", b, first.run);
  assert.equal(b.disabled, true);
  let second = false;
  await run("open-bottle", button(), () => { second = true; });
  assert.equal(second, false);
  first.finish();
  await running;
  assert.equal(b.disabled, false);
  await run("open-bottle", button(), () => { second = true; });
  assert.equal(second, true);
});

test("screen changes are never locked", async () => {
  const run = createTapLock({ hasToken: () => true });
  const first = pendingTask();
  const running = run("save", button(), first.run);
  let shown = false;
  await run("nav-cellar", button(), () => { shown = true; });
  assert.equal(shown, true);
  first.finish();
  await running;
});

test("without a token, or for a tap that opens Google, a new tap may start over", async () => {
  let token = false;
  const run = createTapLock({ hasToken: () => token });
  const stuck = pendingTask();
  const running = run("save", button(), stuck.run);
  let ran = 0;
  await run("open-bottle", button(), () => { ran += 1; });
  token = true;
  await run("retry", button(), () => { ran += 1; });
  assert.equal(ran, 2);
  stuck.finish();
  await running;
});

test("Aanvullen has its own lock: Opslaan works while it waits, a second Aanvullen does not", async () => {
  const run = createTapLock({ hasToken: () => false });
  const gemini = pendingTask();
  const running = run(ENRICH, button(), gemini.run);
  let saved = false;
  let again = false;
  await run("save", button(), () => { saved = true; });
  await run(ENRICH, button(), () => { again = true; });
  assert.deepEqual([saved, again], [true, false]);
  gemini.finish();
  await running;
});

test("a failed task frees the lock, and a button no longer on screen is left alone", async () => {
  const run = createTapLock({ hasToken: () => true });
  const gone = { disabled: false, isConnected: false };
  await assert.rejects(run("save", gone, async () => {
    throw new Error("boom");
  }));
  assert.equal(gone.disabled, true);
  let ran = false;
  await run("save", button(), () => { ran = true; });
  assert.equal(ran, true);
});
