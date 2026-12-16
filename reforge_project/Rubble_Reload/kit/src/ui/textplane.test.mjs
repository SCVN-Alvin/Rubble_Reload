// textplane.test.mjs — a Text's words drawn on its plane (ui/textplane.ts): each line of a value with new lines at its own
// height, the block centred, as layout.ts textBox sizes the box (2026-11-30 (review): "BUY\nNOW" shipped on one line);
// one line drawn exactly where it always was. The module is bundled with esbuild and its drawing run on a recording canvas.
// usage: node --test kit/src/ui/textplane.test.mjs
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

let T;
before(async () => {
  const file = path.join(mkTemp(path.join(os.tmpdir(), "pk-textplane-")), "textplane.mjs");
  await esbuild.build({ stdin: { contents: `export * from "${path.join(KIT, "src/ui/textplane.ts")}";`, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  T = await import(file);
});

/** TextPlane.set run on a plane w×h (parent units) with a 256-px wide texture that records what is drawn (each character 10 px) */
const draw = (text, style, w = 4, h = 1.4, icon = null) => {
  const width = 256, height = Math.round((256 * h) / w), calls = [];
  const ctx = { clearRect() {}, beginPath() {}, moveTo() {}, arcTo() {}, closePath() {}, fill() {}, measureText: (s) => ({ width: s.length * 10 }),
    fillText: (s, x, y) => calls.push({ s, x, y, align: ctx.textAlign }), drawImage: (_im, x, y, iw, ih) => calls.push({ icon: true, x, y, iw, ih }) };
  const self = { text: "", font: "BakbakOne", icon, style: { em: 1, align: "center", color: "#fff", ...style },
    tex: { getSize: () => ({ width, height }), getContext: () => ctx, update() {} }, mesh: { getBoundingInfo: () => ({ boundingBox: { extendSize: { x: w / 2 } } }) } };
  T.TextPlane.prototype.set.call(self, text);
  return { calls, width, height, px: (1 / w) * width };
};

test("one line: drawn once, at the middle of the texture as before", () => {
  for (const align of ["left", "center", "right"]) {
    const { calls, width, height, px } = draw("BUY", { align });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].s, "BUY");
    assert.equal(calls[0].y, height / 2 + px * 0.06, "the old baseline, to the pixel");
    assert.equal(calls[0].x, align === "center" ? width / 2 : align === "left" ? 2 : width - 2);
  }
});

test("new lines: each line drawn on its own, a line height apart, the block centred", () => {
  const { calls, height, px } = draw("BUY\nNOW", {}, 4, 2.8);
  assert.deepEqual(calls.map((c) => c.s), ["BUY", "NOW"], "no line holds the \\n as a space");
  const gap = calls[1].y - calls[0].y;
  assert.ok(Math.abs(gap - px * 1.4) < 1e-9, `a line height apart (${gap})`);
  assert.ok(Math.abs((calls[0].y + calls[1].y) / 2 - (height / 2 + px * 0.06)) < 1e-9, "centred on the old middle");
  // the box textBox makes for it (1.4 sizes a line): both lines inside the texture
  assert.ok(calls[0].y - px / 2 >= 0 && calls[1].y + px / 2 <= height, JSON.stringify({ calls, height }));
  assert.deepEqual(T.lineYs(3, 10, 100), [100 / 2 - 14 + 0.6, 50.6, 100 / 2 + 14 + 0.6]);
});

test("an icon beside lines: the widest line sets the pair's width, every line starts after the image", () => {
  const icon = { width: 10, height: 10 };
  const { calls, width, px } = draw("A\nLONGER", {}, 4, 2.8, icon);
  const im = calls.find((c) => c.icon), texts = calls.filter((c) => !c.icon);
  const ih = px * 1.05, gap = px * 0.2, tw = 6 * 10;
  assert.ok(Math.abs(im.x - (width - ih - gap - tw) / 2) < 1e-9, "centred with the widest line");
  assert.deepEqual(texts.map((c) => c.s), ["A", "LONGER"]);
  assert.ok(texts.every((c) => Math.abs(c.x - (im.x + ih + gap)) < 1e-9 && c.align === "left"));
});
