// recttool.test.mjs — the Rect Tool's maths (editor/recttool.ts): a grip's drag as a stretch along the plane's axes, an
// axis the selection is flat along left alone (2026-11-30 (review): a 0.3 m drag on an upright Text seen from above
// multiplied its scale by 300,000), and the hit test that lets a press inside the rectangle be the view's own.
// The module is bundled with esbuild (Babylon's maths only) and run as plain data.
// usage: node --test kit/src/editor/recttool.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const HERE = import.meta.dirname;
const KIT = path.resolve(HERE, "../..");
const nodePaths = [path.join(KIT, "starter/node_modules"), path.join(KIT, "../node_modules"), path.join(KIT, "node_modules")].filter((p) => fs.existsSync(path.join(p, "@babylonjs/core")));
const esbuild = createRequire(path.join(KIT, "package.json"))("esbuild");

let R;
before(async () => {
  const file = path.join(mkTemp(path.join(os.tmpdir(), "pk-recttool-")), "recttool.mjs");
  await esbuild.build({ stdin: { contents: `export { stretch, inside } from "${path.join(KIT, "src/editor/recttool.ts")}";`, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  R = await import(file);
});

const box = { u0: -1, u1: 1, v0: 0, v1: 2 };
const near = (a, b) => Math.abs(a - b) < 1e-9;

test("a side's drag stretches its axis from the opposite edge, the other axis kept", () => {
  const s = R.stretch(box, { u: 1, v: 0 }, 1, 5);
  assert.ok(near(s.su, 1.5) && near(s.sv, 1) && near(s.fu, -1) && near(s.fv, 1), JSON.stringify(s));
  const alt = R.stretch(box, { u: 1, v: 0 }, 1, 0, { mid: true });
  assert.ok(near(alt.su, 2) && near(alt.fu, 0), JSON.stringify(alt));
  const shift = R.stretch(box, { u: 1, v: 1 }, 2, 0.5, { shift: true });
  assert.ok(near(shift.su, 2) && near(shift.sv, 2), JSON.stringify(shift));
});

test("an axis the selection is flat along is not stretched (no 1e-6 width): the scale stays finite and sane", () => {
  const flat = { u0: -1, u1: 1, v0: 3, v1: 3 }; // an upright sprite seen from above: no extent along v
  for (const g of [{ u: 0, v: 1 }, { u: 0, v: -1 }, { u: 1, v: 1 }, { u: -1, v: -1 }]) for (const o of [{}, { shift: true }, { mid: true }]) {
    const s = R.stretch(flat, g, 0.3, 0.3, o);
    assert.ok(Number.isFinite(s.su) && Number.isFinite(s.sv) && s.su <= 2 && s.sv <= 2, JSON.stringify({ g, o, s }));
    if (!g.u) assert.ok(near(s.su, 1) && near(s.sv, 1), "a side on the flat axis does nothing");
  }
  const point = { u0: 2, u1: 2, v0: 2, v1: 2 };
  const s = R.stretch(point, { u: 1, v: 1 }, 5, 5, { shift: true });
  assert.ok(near(s.su, 1) && near(s.sv, 1), JSON.stringify(s));
});

test("a press inside the drawn rectangle (either winding), outside it, or with no rectangle", () => {
  const cw = [[10, 10], [110, 10], [110, 60], [10, 60]], ccw = [...cw].reverse();
  for (const cs of [cw, ccw]) {
    assert.equal(R.inside(cs, 50, 30), true);
    assert.equal(R.inside(cs, 5, 30), false);
    assert.equal(R.inside(cs, 50, 70), false);
  }
  // a perspective quad (a trapezoid)
  assert.equal(R.inside([[40, 10], [80, 10], [120, 60], [0, 60]], 10, 15), false);
  assert.equal(R.inside([[40, 10], [80, 10], [120, 60], [0, 60]], 60, 30), true);
  assert.equal(R.inside([], 0, 0), false);
});
