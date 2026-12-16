// qa-repeat.test.mjs — the studio's repeated QA items (kit/check/qa-repeat.json), read by the qa-repeat-checklist Skill
// and listed on the Studio's review card: every item complete and unique; an item from QA's benchmarks (V1b task 4)
// names the benchmark it is checked against, and every value it quotes is one a pack's study gives (never worked out).
// usage: node --test kit/check/qa-repeat.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const FILE = path.join(import.meta.dirname, "qa-repeat.json");
const { items } = JSON.parse(fs.readFileSync(FILE, "utf8"));

test("every item has an id, a title, a count, a check and a guideline, and ids are unique", () => {
  assert.ok(items.length >= 13);
  for (const i of items) {
    for (const k of ["id", "title", "check", "guideline"]) assert.equal(typeof i[k], "string", `${i.id}: ${k}`);
    assert.ok(Number.isInteger(i.count) && i.count > 0, `${i.id}: count`);
    assert.ok(i.title.length <= 90, `${i.id}: the review card shows the title on one line`);
  }
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
});

test("the benchmark items say which loops they apply to, name their benchmarks and where the project's own value is", () => {
  const bench = items.filter((i) => i.benchmark);
  assert.deepEqual(bench.map((i) => i.id).sort(), ["machine-animation", "pad-payment", "sell-flow", "stack-response"]);
  for (const i of bench) {
    assert.match(i.appliesTo, /\S/, `${i.id}: appliesTo`);
    assert.match(i.benchmark, /Pizza Ready/, `${i.id}: names a gold benchmark`);
    assert.match(i.check, /QA's standard|Feel standards/, `${i.id}: the check compares with the project's own benchmark`);
    assert.match(i.countOf ?? "", /Ryan/, `${i.id}: says what its count counts`);
  }
});
