// budget.test.mjs — the budget always prints its result with --json, the error in it (the review of 2026-11-26, finding 4:
// a playable whose budget.config.mjs could not be read printed nothing, and the Studio read "no result")
// usage: node --test budget.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const BUDGET = path.join(import.meta.dirname, "budget.mjs");
const run = (dir) => { const r = spawnSync(process.execPath, [BUDGET, "--json"], { cwd: dir, encoding: "utf8" }); return { code: r.status, last: r.stdout.trim().split("\n").at(-1) ?? "" }; };

test("a budget.config.mjs that cannot be read: the result still comes, saying so", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-budget-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "budget.config.mjs"), "export default {\n  html: \n");
  const r = run(dir);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.last);
  assert.equal(j.ok, false);
  assert.match(j.error, /^budget: budget\.config\.mjs could not be read/);
});

test("no packed file: the result says so", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-budget-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "budget.config.mjs"), "export default {};\n");
  const j = JSON.parse(run(dir).last);
  assert.match(j.error, /dist\/index\.html missing/);
});
