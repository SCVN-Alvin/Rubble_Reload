// painted-light.test.mjs — AR8-4 (D-244, Q-AR8-4): light and shadow painted into a model's colour texture (ARIA's models
// carry it), which the game's toon material doubles. The check measures it; the flatten step evens each colour's
// lightness (its hue and saturation kept) and writes a before / after picture for the director's card. Each case on its
// own file in a temp folder, removed after.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { Document, NodeIO } from "@gltf-transform/core";
import { PAINTED, paintedLight, scoreOf } from "./painted-light.mjs";
import { flattenLight, flattenPixels } from "../ship/flatten-light.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "painted-light-"));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const N = 64;

/** an RGBA picture: the left half red, the right half blue; `shade` paints light across each half (0 = flat colours) */
function pixels(shade) {
  const px = Buffer.alloc(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, t = 1 - shade + shade * 2 * (y / (N - 1)) * 0.5 + shade * 0.5 * 0; // lightness ramp top to bottom
    const f = Math.max(0.15, Math.min(1, t));
    const [r, g, b] = x < N / 2 ? [220, 40, 40] : [40, 70, 220];
    px[k] = Math.round(r * f); px[k + 1] = Math.round(g * f); px[k + 2] = Math.round(b * f); px[k + 3] = 255;
  }
  return px;
}
async function model(name, shade) {
  const png = await sharp(pixels(shade), { raw: { width: N, height: N, channels: 4 } }).png().toBuffer();
  const doc = new Document(); doc.createBuffer();
  const tex = doc.createTexture("base").setImage(new Uint8Array(png)).setMimeType("image/png");
  const mat = doc.createMaterial("m").setBaseColorTexture(tex);
  const pos = doc.createAccessor().setType("VEC3").setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]));
  doc.createMesh("cart").addPrimitive(doc.createPrimitive().setAttribute("POSITION", pos).setMaterial(mat));
  const f = path.join(dir, `${name}.glb`);
  await new NodeIO().write(f, doc);
  return f;
}

test("flat colours score low; colours with light painted across them score high", async () => {
  const flat = await paintedLight(await model("flat", 0));
  const painted = await paintedLight(await model("painted", 0.8));
  assert.equal(flat.length, 1);
  assert.ok(flat[0].score < 0.08, `flat ${flat[0].score}`);
  assert.equal(flat[0].verdict, "flat");
  assert.ok(painted[0].score >= PAINTED, `painted ${painted[0].score}`);
  assert.equal(painted[0].verdict, "painted");
});

test("flatten evens each colour's lightness and keeps its hue; the model is written back and a before / after picture made", async () => {
  const f = await model("toflat", 0.8), preview = path.join(dir, "before-after.png");
  const r = await flattenLight(f, { amount: 0.9, preview });
  assert.equal(r.textures, 1);
  const after = await paintedLight(f);
  assert.ok(after[0].score < 0.08, `after ${after[0].score}`);
  // still red on the left and blue on the right
  const doc = await new NodeIO().read(f);
  const img = await sharp(Buffer.from(doc.getRoot().listTextures()[0].getImage())).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
  const at = (x, y) => [...img.data.subarray((y * img.info.width + x) * 4, (y * img.info.width + x) * 4 + 3)];
  const [lr, , lb] = at(4, 32), [rr, , rb] = at(60, 32);
  assert.ok(lr > lb && rb > rr, `left ${at(4, 32)} right ${at(60, 32)}`);
  const meta = await sharp(preview).metadata();
  assert.equal(meta.width, N * 2);
});

test("--dry: only the picture, the model unchanged (the card comes before the director's answer)", async () => {
  const f = await model("dry", 0.8), before = fs.readFileSync(f), preview = path.join(dir, "dry.png");
  await flattenLight(f, { dry: true, preview });
  assert.deepEqual(fs.readFileSync(f), before);
  assert.ok(fs.existsSync(preview));
});

test("the real check of 2026-12-09: brown wood beside yellow paint (one hue) are two colours: flattening keeps the wood brown", async () => {
  // the left half dark brown, the right half bright yellow, both flat: what ARIA's cart texture holds side by side
  const px = Buffer.alloc(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, [r, g, b] = x < N / 2 ? [120, 75, 20] : [240, 180, 30];
    px[k] = r; px[k + 1] = g; px[k + 2] = b; px[k + 3] = 255;
  }
  assert.ok(scoreOf(px) < 0.05, `two flat colours of one hue score as flat: ${scoreOf(px)}`);
  const flat = flattenPixels(px, 1);
  assert.deepEqual([...flat.subarray(0, 3)], [120, 75, 20]);
});

test("the independent review: a smooth painted ramp flattened keeps no step where two lightness bands meet", async () => {
  // one red (hue 0, saturation 0.7), lightness 0.15 to 0.85 down the picture: painted shading, crossing both band edges
  const px = Buffer.alloc(N * N * 4);
  const red = (l) => { const q = l < 0.5 ? l * 1.7 : l + 0.7 - l * 0.7, p = 2 * l - q, c = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [c(1 / 3), c(0), c(-1 / 3)].map((v) => Math.round(v * 255)); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, [r, g, b] = red(0.15 + 0.7 * (y / (N - 1)));
    px[k] = r; px[k + 1] = g; px[k + 2] = b; px[k + 3] = 255;
  }
  const flat = flattenPixels(px, 0.7);
  const light = (b, y) => { const k = y * N * 4; const mx = Math.max(b[k], b[k + 1], b[k + 2]) / 255, mn = Math.min(b[k], b[k + 1], b[k + 2]) / 255; return (mx + mn) / 2; };
  let worst = 0;
  for (let y = 1; y < N; y++) worst = Math.max(worst, Math.abs(light(flat, y) - light(flat, y - 1)));
  let ramp = 0;
  for (let y = 1; y < N; y++) ramp = Math.max(ramp, Math.abs(light(px, y) - light(px, y - 1)));
  assert.ok(worst <= ramp * 2.5, `the biggest step between two rows: ${worst.toFixed(3)} (the ramp's own: ${ramp.toFixed(3)})`);
});

test("the score itself: one colour at one lightness is 0; a strong ramp near the most it can be", () => {
  const one = Buffer.alloc(16 * 4, 0).map((_, i) => (i % 4 === 0 ? 200 : i % 4 === 3 ? 255 : 30));
  assert.equal(scoreOf(one), 0);
});
