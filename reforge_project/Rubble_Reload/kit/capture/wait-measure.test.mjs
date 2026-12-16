// wait-measure.test.mjs — round zero waits for the Studio's measure of the packed file (D-217) in one command, instead of
// building it again or polling with sleep: it returns as soon as the Studio's file says done or failed, prints what to
// act on, and says plainly when there is no measure to wait for.
// usage: node --test capture/wait-measure.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const TOOL = path.join(import.meta.dirname, "wait-measure.mjs");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kit-wait-measure-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const DONE = { status: "done", milestone: "M2", round: 1, build: { ok: true, bytes: 2402280, requests: 0, draws: [{ view: "start", total: 30, baseline: 32, ok: true }], notVerified: [] },
  phone: { device: [375, 812], portrait: { started: true, firstFrameMs: 1193, errors: [], requests: [], fps: 60, still: ".studio/reviews/pre-M2-1/measured/first-portrait.png" }, landscape: { started: true, firstFrameMs: 1046, errors: ["boom"], requests: [], fps: 56.7, still: ".studio/reviews/pre-M2-1/measured/first-landscape.png" } },
  rules: { counts: { pass: 26, fail: 1, notChecked: 0 }, failing: [{ id: "brief-L12", rule: "The arrow turns to the pad", observed: "no arrow after 4 s" }] } };

test("a finished measure is printed at once: the build, each side of the phone check, the failing rules and the stills", () => {
  const f = path.join(tmp, "done.json");
  fs.writeFileSync(f, JSON.stringify(DONE));
  const r = spawnSync(process.execPath, [TOOL, f], { encoding: "utf8", timeout: 10000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\[measure\] done · M2 round 1/);
  assert.match(r.stdout, /build passes · 2\.402 MB · 0 requests/);
  assert.match(r.stdout, /landscape 375×812|landscape: started/);
  assert.match(r.stdout, /1 error: boom/);
  assert.match(r.stdout, /rules: 26 pass · 1 fail · 0 not checked/);
  assert.match(r.stdout, /FAIL brief-L12: The arrow turns to the pad \(no arrow after 4 s\)/);
  assert.match(r.stdout, /first-portrait\.png/);
});

test("a running measure is waited for, and the result printed when the Studio writes it", async () => {
  const f = path.join(tmp, "running.json");
  fs.writeFileSync(f, JSON.stringify({ status: "running", milestone: "M2", round: 1 }));
  const child = spawn(process.execPath, [TOOL, f, "--every", "0.1"], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(child.exitCode, null, "still waiting while the Studio measures");
  fs.writeFileSync(f, JSON.stringify(DONE));
  const code = await new Promise((r) => child.on("exit", r));
  assert.equal(code, 0);
  assert.match(out, /\[measure\] done · M2 round 1/);
});

test("a failed build says so and what to do", () => {
  const f = path.join(tmp, "failed.json");
  fs.writeFileSync(f, JSON.stringify({ status: "failed", milestone: "M2", round: 1, error: "vite fell over", note: "The Studio's build failed: run yarn build yourself to see why" }));
  const r = spawnSync(process.execPath, [TOOL, f], { encoding: "utf8", timeout: 10000 });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /\[measure\] failed · M2 round 1: vite fell over/);
  assert.match(r.stdout, /run yarn build yourself/);
});

test("no file: there is no Studio measure to wait for, said with what to do instead", () => {
  const r = spawnSync(process.execPath, [TOOL, path.join(tmp, "missing.json")], { encoding: "utf8", timeout: 10000 });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /no measure from the Studio/i);
  assert.match(r.stdout, /yarn build/);
});

test("a measure still running at the time limit says so and exits", () => {
  const f = path.join(tmp, "slow.json");
  fs.writeFileSync(f, JSON.stringify({ status: "running", milestone: "M2", round: 1 }));
  const r = spawnSync(process.execPath, [TOOL, f, "--timeout", "0.5", "--every", "0.1"], { encoding: "utf8", timeout: 10000 });
  assert.equal(r.status, 3);
  assert.match(r.stdout, /still measuring after/);
});
