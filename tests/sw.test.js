// Guards the update path: if any of these reads goes through the browser's HTTP cache,
// a pushed version reaches phones late or half-updated (learned on Club Distances, 2026-10-15).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const read = (f) => readFileSync(join(root, f), "utf8");

test("install fetches every app file past the HTTP cache", () => {
  assert.match(read("sw.js"), /new Request\(f, \{ cache: "reload" \}\)/);
});

test("a file missing from the cache is revalidated with the server", () => {
  assert.match(read("sw.js"), /fetch\(request, \{ cache: "no-cache" \}\)/);
});

test("the update check skips the HTTP cache for sw.js and files.js", () => {
  assert.match(read("app.js"), /register\("sw\.js", \{ updateViaCache: "none" \}\)/);
});

test("the cache name carries the release version, so a push installs as a new version", () => {
  assert.match(read("sw.js"), /const VERSION = "\d+\.\d+\.\d+";\r?\nconst CACHE_PREFIX = "wijnkelder-";\r?\nconst CACHE = `\$\{CACHE_PREFIX\}\$\{VERSION\}`;/);
});

// An old worker that writes or opens its cache can re-create it after the new one cleared it,
// or fill it with the new release's files, so a launch serves a mix of two versions.
test("only install opens the cache, and nothing writes to it afterwards", () => {
  const sw = read("sw.js");
  assert.equal(sw.match(/caches\.open\(/g)?.length, 1);
  assert.match(sw, /"install"[\s\S]*caches\.open\(CACHE\)[\s\S]*"activate"/);
  assert.doesNotMatch(sw, /\.put\(|\.add\(/);
});

test("activate clears only this app's old caches, not other apps on the github.io origin", () => {
  assert.match(read("sw.js"), /k\.startsWith\(CACHE_PREFIX\) && k !== CACHE/);
});
