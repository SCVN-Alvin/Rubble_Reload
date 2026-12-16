// painted-light.mjs — AR8-4 (D-244, Q-AR8-4): light and shadow painted into a model's colour texture. ARIA's models carry
// it (Tripo paints soft shading into the texture, AR0), and the game's toon material lights the model again, so it can
// look double-shaded and darker than the game's own props. This measures it: the texture's pixels grouped by colour (hue
// and saturation), and within each colour how far its lightness spreads (the 10th to the 90th percentile), weighted by
// how much of the texture each colour covers. Flat toon colours score near 0; painted light near 0.3 and above. Grey and
// near-grey pixels are left out (a black tyre beside a white stripe is two colours, not shading). The fix, only when the
// director picks it on a card, is ship/flatten-light.mjs.
// usage (from the project): node kit/check/painted-light.mjs <model.glb> [--json]
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

/** at or above this the texture carries painted light worth showing the director */
/** set by the real check of 2026-12-09: ARIA's cart texture 0.14 (visibly painted), a strong painted ramp 0.17, flat colours
 * 0 (with lightness bands, D-244 AR8-4); to revisit as more real ARIA models come */
export const PAINTED = 0.12;
const HUE_BINS = 12, MIN_SHARE = 0.01;
/** lightness bands (dark, mid, light): two materials of one hue stay two colours */
export const BANDS = 3;

/** a pixel's hue (0..1), saturation and lightness (HSL) */
export function hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : mx === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6;
  return [h, Math.min(1, s), l];
}
/** the colour group a pixel belongs to, or -1 for grey and the transparent: its hue, its saturation and its lightness
 * band (dark, mid, light), so two materials of one hue stay two colours (the real check of 2026-12-09: ARIA's cart held
 * brown wood and yellow paint of one hue; grouped by hue alone, the wood was pulled toward the paint and the shading
 * score counted the two as painted light) */
export function groupOf(px, k) {
  if (px[k + 3] < 128) return -1;
  const [h, s, l] = hsl(px[k], px[k + 1], px[k + 2]);
  if (s < 0.2) return -1;
  return (Math.min(HUE_BINS - 1, Math.floor(h * HUE_BINS)) * 2 + (s < 0.55 ? 0 : 1)) * BANDS + Math.min(BANDS - 1, Math.floor(l * BANDS));
}
const pct = (xs, p) => xs[Math.min(xs.length - 1, Math.max(0, Math.round(p * (xs.length - 1))))];

/** each colour group's pixels' lightness, sorted */
export function groups(px) {
  const by = new Map();
  for (let k = 0; k < px.length; k += 4) {
    const g = groupOf(px, k); if (g < 0) continue;
    const l = hsl(px[k], px[k + 1], px[k + 2])[2];
    (by.get(g) ?? by.set(g, []).get(g)).push(l);
  }
  for (const xs of by.values()) xs.sort((a, b) => a - b);
  return by;
}

/** the painted-light score of RGBA pixels: each colour's lightness spread, weighted by its share */
export function scoreOf(px) {
  const by = groups(px);
  let total = 0; for (const xs of by.values()) total += xs.length;
  if (!total) return 0;
  let score = 0;
  for (const xs of by.values()) if (xs.length / total >= MIN_SHARE) score += (pct(xs, 0.9) - pct(xs, 0.1)) * (xs.length / total);
  return Math.round(score * 1000) / 1000;
}

const io = () => new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
/** the colour textures of a model (every material's base colour) */
export function colourTextures(doc) {
  const set = new Set();
  for (const m of doc.getRoot().listMaterials()) { const t = m.getBaseColorTexture(); if (t) set.add(t); }
  return [...set];
}

/** each colour texture's score and verdict ("painted" at PAINTED or above, else "flat") */
export async function paintedLight(file) {
  await MeshoptDecoder.ready;
  const sharp = (await import("sharp")).default;
  const doc = await io().read(file);
  const out = [];
  for (const t of colourTextures(doc)) {
    const img = t.getImage(); if (!img) continue;
    const { data, info } = await sharp(Buffer.from(img)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const score = scoreOf(data);
    out.push({ texture: t.getName() || t.getURI() || "(texture)", size: [info.width, info.height], score, verdict: score >= PAINTED ? "painted" : "flat" });
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const file = process.argv[2];
  if (!file || !fs.existsSync(file)) { console.error("usage: node kit/check/painted-light.mjs <model.glb> [--json]"); process.exit(2); }
  const r = await paintedLight(file);
  if (process.argv.includes("--json")) console.log(JSON.stringify(r));
  else for (const t of r) console.log(`${t.texture} (${t.size.join(" × ")}): painted light ${t.score} → ${t.verdict === "painted" ? "painted: light and shadow are painted in; the toon material will double them. Ask the director on a card whether to flatten it (kit/ship/flatten-light.mjs --preview)" : "flat enough for the toon material"}`);
  if (!r.length) console.log("No colour texture in this model.");
}
