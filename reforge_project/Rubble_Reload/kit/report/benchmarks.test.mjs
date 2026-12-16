// benchmarks.test.mjs — the benchmark reader (V1b task 2): a game's QA standards, what QA held its playables to, the
// genre's gold standards and each named reference's record, from the newest benchmarks/*.json beside the game packs.
// usage: node --test kit/report/benchmarks.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { benchmarks } from "./benchmarks.mjs";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const TOOL = path.join(import.meta.dirname, "benchmarks.mjs");
const rec = (o) => ({ key: `${o.game}|${o.number}`, genre: "Arcade idle", level: "", external: false, copy: [], used_by_titles: [], links: [], slack: {}, cites: 1, cited_by: [], quotes: [], cats: [], pack: null, ...o });
const DATA = { source: "fixture", data: "2026-11-03", aliases: { "Prison Operation!": "Prison Life" }, benchmarks: [
  rec({ game: "Pizza Ready!", number: "026", level: "golden", cites: 45, pack: "pizza-ready", copy: ["Speed stack/sell/node"], cited_by: ["Cafe Life 002", "Prison Operation! 009"], quotes: ["Adjust the selling speed to match Playable 026."], cats: ["Speed/Timing"] }),
  rec({ game: "Township", number: "ext", level: "golden", external: true, cites: 20, cited_by: ["Burger Please 030"] }),
  rec({ game: "Cafe Life", number: "003", level: "title", cites: 7, pack: "cafe-life", cited_by: ["Cafe Life 002"], slack: { based_on: "Suzy's Restaurant 002/010" }, quotes: ["Match the cup stack of 003."] }),
  rec({ game: "Cafe Life", number: "002", cites: 9, pack: "cafe-life", cited_by: ["Cafe Life 006"] }),
  rec({ game: "Snake Clash", number: "012", genre: ".io growth", level: "golden", cites: 3 }),
  rec({ game: "Prison Life", number: "006", level: "title", cites: 4, pack: "prison-life" }),
] };

function fixture() {
  const packs = mkTemp(path.join(os.tmpdir(), "pk-bench-"));
  fs.mkdirSync(path.join(packs, "benchmarks"));
  fs.writeFileSync(path.join(packs, "benchmarks", "2026-10-01_old.json"), JSON.stringify({ data: "2026-10-01", benchmarks: [] }));
  fs.writeFileSync(path.join(packs, "benchmarks", "2026-11-03_ryan-gallery.json"), JSON.stringify(DATA));
  fs.mkdirSync(path.join(packs, "pizza-ready", "studies", "p026long"), { recursive: true });
  fs.mkdirSync(path.join(packs, "cafe-life", "studies", "p002morestack"), { recursive: true });
  return packs;
}

test("the game's own standards, with whether the pack studied them and what they were built from", () => {
  const out = benchmarks({ packs: fixture(), game: "cafe-life" });
  assert.match(out, /data 2026-11-03/, "reads the newest file, not the older one");
  const own = out.split("## ")[2];
  assert.match(own, /Cafe Life 003 · title/);
  assert.match(own, /built from Suzy's Restaurant 002\/010/);
  assert.match(own, /not studied/);
  assert.doesNotMatch(own, /Cafe Life 002 ·/, "an untiered record is not a standard");
});

test("what QA held the game's playables to, a studied benchmark named by its study folder", () => {
  const out = benchmarks({ packs: fixture(), game: "Cafe Life" });
  const held = out.split("## ")[3];
  assert.match(held, /Pizza Ready! 026 · golden/);
  assert.match(held, /pizza-ready\/studies\/p026long\//);
  assert.match(held, /cited for Cafe Life 002/);
  assert.match(held, /Adjust the selling speed to match Playable 026\./);
});

test("a game named another way in QA's titles is found through the aliases", () => {
  const out = benchmarks({ packs: fixture(), game: "prison-life" });
  assert.match(out.split("## ")[3], /Pizza Ready! 026 · golden.*cited for Prison Operation! 009/s);
});

test("the genre's gold standards, the game's own genre by default, external games marked", () => {
  const out = benchmarks({ packs: fixture(), game: "cafe-life" });
  const genre = out.split("## ")[4];
  assert.match(genre, /Arcade idle/);
  assert.match(genre, /Township ext · golden · an outside game/);
  assert.doesNotMatch(genre, /Snake Clash/);
  assert.match(benchmarks({ packs: fixture(), game: "cafe-life", genre: ".io growth" }).split("## ")[4], /Snake Clash 012/);
});

test("each named reference: its record, or that QA never cited it", () => {
  const out = benchmarks({ packs: fixture(), game: "cafe-life", refs: ["002", "13"] });
  const refs = out.split("## ")[5];
  assert.match(refs, /Cafe Life 002 · untiered · 9 QA citations/);
  assert.match(refs, /cafe-life\/studies\/p002morestack\//);
  assert.match(refs, /Cafe Life 013: no record \(QA has not cited it\)/);
});

test("the command line prints the same, and says what it needs", () => {
  const packs = fixture();
  const r = spawnSync("node", [TOOL, "--packs", packs, "--game", "cafe-life", "--ref", "002"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Cafe Life 003 · title/);
  const out = path.join(packs, "project", "references", "study", "benchmarks.md");
  const w = spawnSync("node", [TOOL, "--packs", packs, "--game", "cafe-life", "--out", out], { encoding: "utf8" });
  assert.equal(w.status, 0, w.stderr);
  assert.equal(fs.readFileSync(out, "utf8"), w.stdout, "--out writes what it prints");
  const bad = spawnSync("node", [TOOL, "--game", "cafe-life"], { encoding: "utf8" });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /usage/);
  const none = spawnSync("node", [TOOL, "--packs", mkTemp(path.join(os.tmpdir(), "pk-bench-empty-")), "--game", "x"], { encoding: "utf8" });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /no benchmarks/);
});
