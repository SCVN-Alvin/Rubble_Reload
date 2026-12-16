// quality-flag.test.mjs — whether a build may carry the quality code and the shot keys (VID, D-200/D-201).
// usage: node --test build/quality-flag.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { qualityFlag } from "./vite.mjs";

test("the quality flag: on for a video, on for a playable with an effect, off otherwise", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-qflag-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "assets"));
  const write = (o) => fs.writeFileSync(path.join(dir, "assets/render.json"), JSON.stringify(o));
  assert.equal(qualityFlag(dir), false, "no render.json");
  write({ kind: "video", hero: {} }); assert.equal(qualityFlag(dir), true);
  write({ playable: {} }); assert.equal(qualityFlag(dir), false, "an empty playable profile");
  write({ playable: { anisotropy: 8 } }); assert.equal(qualityFlag(dir), false, "anisotropy needs no post code");
  write({ playable: { bloom: false, grade: null } }); assert.equal(qualityFlag(dir), false);
  write({ playable: { bloom: { threshold: 0.9 } } }); assert.equal(qualityFlag(dir), true);
  write({ playable: { grade: { exposure: 1, contrast: 1, saturation: 1 }, msaa: 1, supersample: 1, motionBlur: 0 } }); assert.equal(qualityFlag(dir), false, "neutral settings ship no code");
  write({ playable: { grade: { contrast: 1.1 } } }); assert.equal(qualityFlag(dir), true, "a real grade");
  write({ playable: { msaa: 4 } }); assert.equal(qualityFlag(dir), true);
});
