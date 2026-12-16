// cli-main.test.mjs — a kit script run by hand must run wherever the project lives (D-230, Q1.1). Five scripts checked
// `import.meta.url === \`file://${process.argv[1]}\``: the URL is percent-encoded ("%20"), argv[1] is not, so in a folder
// whose path holds a space (a Studio project under "My Drive", a name with a space) the script did nothing and said
// nothing (luna.mjs wrote no luna.json in the deep dive's projects). Each run here from a copy in a temp folder named with
// a space and Vietnamese letters, removed after.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const KIT = fileURLToPath(new URL("..", import.meta.url));
const made = [];
const mkTemp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "pk cli main Dự án ")); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

/** every .mjs of the kit outside node_modules and tests */
function scripts(dir = KIT, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) scripts(p, out);
    else if (e.name.endsWith(".mjs") && !e.name.endsWith(".test.mjs")) out.push(p);
  }
  return out;
}

test("no kit script compares import.meta.url with a file:// string built from argv[1]", () => {
  const bad = scripts().filter((f) => /import\.meta\.url\s*===\s*`file:\/\/\$\{process\.argv\[1\]\}`/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(bad.map((f) => path.relative(KIT, f)), []);
});

test("luna.mjs run from a folder with a space prints its usage instead of nothing", () => {
  const d = path.join(mkTemp(), "capture"); fs.mkdirSync(d);
  for (const f of ["luna.mjs", "page.mjs", "chrome.mjs"]) fs.copyFileSync(path.join(KIT, "capture", f), path.join(d, f));
  const r = spawnSync(process.execPath, [path.join(d, "luna.mjs")], { encoding: "utf8" });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /usage: node kit\/capture\/luna\.mjs/);
});

test("unity-yaml.mjs run from a folder with a space reads the file it is given", () => {
  const d = mkTemp();
  fs.copyFileSync(path.join(KIT, "ship", "unity-yaml.mjs"), path.join(d, "unity-yaml.mjs"));
  const yaml = path.join(d, "one.prefab");
  fs.writeFileSync(yaml, "%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n--- !u!1 &100\nGameObject:\n  m_Name: Cube\n");
  const r = spawnSync(process.execPath, [path.join(d, "unity-yaml.mjs"), yaml], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Cube/);
});
