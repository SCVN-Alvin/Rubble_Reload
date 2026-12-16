// chrome.test.mjs — the start-of-run sweep's folder rules (2026-11-19): a pk-chrome-prof* or pk-cdp-* folder no Chrome uses and over
// a minute old is removed; a fresh one (another capture may be about to hand it to its Chrome) and anything else stay.
// Run in a child with its own TMPDIR, so the real temp folder is not touched; the test's folder is removed after.
// And its sound (Ryan, 2026-11-25: the tests were too loud while he worked): silent unless PK_SOUND=on, which the Studio's
// Settings → Tools → "Sound in background tests" sets; every tool that starts a headless Chrome takes the flag.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { soundFlags } from "./chrome.mjs";

test("sweepChrome removes old unused profiles only", () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pk-sweep-test-")));
  try {
    const mk = (name, ageS) => { const d = path.join(tmp, name); fs.mkdirSync(path.join(d, "Default"), { recursive: true }); fs.writeFileSync(path.join(d, "Local State"), "{}"); const t = (Date.now() - ageS * 1000) / 1000; fs.utimesSync(d, t, t); return d; };
    mk("pk-chrome-prof-OLDaaa", 3600);
    mk("pk-chrome-prof", 3600); // the fixed name an older kit used
    mk("pk-chrome-prof-NEWbbb", 5);
    mk("pk-cdp-OLDccc", 3600); // cdp.mjs's profile (the kit's checks)
    mk("pk-cdp-NEWddd", 5);
    mk("pk-open-sides-keepme", 3600);
    const out = execFileSync(process.execPath, ["--input-type=module", "-e",
      `import { sweepChrome } from ${JSON.stringify(new URL("./chrome.mjs", import.meta.url).href)}; console.log(JSON.stringify(sweepChrome()));`],
      { env: { ...process.env, TMPDIR: tmp }, encoding: "utf8" });
    const r = JSON.parse(out.trim().split("\n").pop());
    // only this test's folders: the sweep also stops a left-over kit Chrome anywhere on the Mac and lists its profile, so
    // another run's leftovers (the Studio's suites run beside this) are no failure (the review of main, 2026-11-25)
    const mine = new Set(["pk-chrome-prof-OLDaaa", "pk-chrome-prof", "pk-chrome-prof-NEWbbb", "pk-cdp-OLDccc", "pk-cdp-NEWddd", "pk-open-sides-keepme"]);
    assert.deepEqual(r.removed.filter((n) => mine.has(n)).sort(), ["pk-cdp-OLDccc", "pk-chrome-prof", "pk-chrome-prof-OLDaaa"]);
    assert.deepEqual(fs.readdirSync(tmp).sort(), ["pk-cdp-NEWddd", "pk-chrome-prof-NEWbbb", "pk-open-sides-keepme"]);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("headless Chrome is silent by default and for anything but on", () => {
  assert.deepEqual(soundFlags({}), ["--mute-audio"]);
  assert.deepEqual(soundFlags({ PK_SOUND: "off" }), ["--mute-audio"]);
  assert.deepEqual(soundFlags({ PK_SOUND: "" }), ["--mute-audio"]);
});

test("PK_SOUND=on plays the sound", () => {
  assert.deepEqual(soundFlags({ PK_SOUND: "on" }), []);
});

test("every tool that starts a headless Chrome takes its sound flags", () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const tools = fs.readdirSync(dir).filter((f) => f.endsWith(".mjs") && !f.endsWith(".test.mjs"));
  const launching = tools.filter((f) => fs.readFileSync(path.join(dir, f), "utf8").includes('"--headless=new"'));
  assert.ok(launching.length >= 6, `the six launchers found (${launching.join(", ")})`);
  for (const f of launching) assert.match(fs.readFileSync(path.join(dir, f), "utf8"), /\.\.\.soundFlags\(\)/, `${f} passes soundFlags()`);
});
