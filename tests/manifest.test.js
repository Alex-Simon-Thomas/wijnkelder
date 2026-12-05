// The install prompt and home screen use the manifest's icons: each must exist,
// be a real PNG of the size the manifest claims, and be cached for offline use.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

const root = join(import.meta.dirname, "..");
const manifest = JSON.parse(readFileSync(join(root, "manifest.webmanifest"), "utf8"));

function cachedFiles() {
  const sandbox = { self: {} };
  vm.runInNewContext(readFileSync(join(root, "files.js"), "utf8"), sandbox);
  return [...sandbox.self.APP_FILES];
}

// Width and height from the PNG header (IHDR chunk).
function pngSize(file) {
  const buf = readFileSync(join(root, file));
  assert.equal(buf.toString("ascii", 1, 4), "PNG", `${file} is not a PNG`);
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
}

test("the manifest names the app Wijnkelder, short name Kelder", () => {
  assert.equal(manifest.name, "Wijnkelder");
  assert.equal(manifest.short_name, "Kelder");
});

test("every manifest icon is a PNG of its stated size, and cached", () => {
  const cached = new Set(cachedFiles());
  for (const icon of manifest.icons) {
    assert.equal(pngSize(icon.src), icon.sizes, icon.src);
    assert.ok(cached.has(icon.src), `${icon.src} is not in files.js`);
  }
});

test("there is a 192 and a 512 icon, and a maskable one", () => {
  const sizes = manifest.icons.filter((i) => (i.purpose ?? "any") === "any").map((i) => i.sizes);
  assert.ok(sizes.includes("192x192") && sizes.includes("512x512"));
  assert.ok(manifest.icons.some((i) => i.purpose === "maskable"));
});

test("the Apple touch icon is 180 by 180", () => {
  assert.equal(pngSize("icons/apple-touch-icon.png"), "180x180");
});
