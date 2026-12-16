// flatten-light.mjs — AR8-4 (D-244, Q-AR8-4): the painted light taken out of a model's colour texture, only when the
// director picked it on a card (check/painted-light.mjs measures it). Each colour's pixels (grouped by hue and saturation,
// as the check groups them) have their lightness moved toward that colour's median by `--amount` (0.7 by default; 1 =
// one flat lightness per colour), their hue and saturation kept, so the game's toon material does the shading. Grey and
// transparent pixels are left as they are. `--preview <file.png>` writes the first texture before and after, side by side,
// for the card's picture. The model is written back in place (or to `--out`), its other data untouched.
// `--dry` writes only the picture (for the card, before the director answers).
// usage (from the project): node kit/ship/flatten-light.mjs <model.glb> [--amount 0.7] [--preview before-after.png] [--dry] [--out file.glb]
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { BANDS, colourTextures, groupOf, groups, hsl } from "../check/painted-light.mjs";

/** where two lightness bands meet, and how near them the pull fades (the independent review) */
const BAND_EDGES = Array.from({ length: BANDS - 1 }, (_, i) => (i + 1) / BANDS), EDGE_FADE = 0.08;
/** the saturation line between two groups of one hue (painted-light.mjs groupOf), and how near it the pull fades */
const SAT_EDGE = 0.55, SAT_FADE = 0.1;

/** HSL back to RGB */
function rgb(h, s, l) {
  if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const ch = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [ch(h + 1 / 3), ch(h), ch(h - 1 / 3)].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255));
}

/** RGBA pixels with each colour's lightness moved toward its median by `amount` */
export function flattenPixels(px, amount = 0.7) {
  const by = groups(px), med = new Map();
  for (const [g, xs] of by) med.set(g, xs[xs.length >> 1]);
  const out = Buffer.from(px);
  for (let k = 0; k < px.length; k += 4) {
    const g = groupOf(px, k); if (g < 0) continue;
    const [h, s, l] = hsl(px[k], px[k + 1], px[k + 2]);
    // the independent review: near the edge between two lightness bands the pull fades out, so a smooth painted ramp
    // that crosses it meets the edge unchanged from both sides (no step), while a flat colour stays at its own middle
    const edge = Math.min(...BAND_EDGES.map((e) => Math.abs(l - e))) / EDGE_FADE, satEdge = Math.abs(s - SAT_EDGE) / SAT_FADE;
    const [r, gg, b] = rgb(h, s, l + (med.get(g) - l) * amount * Math.min(1, edge, satEdge));
    out[k] = r; out[k + 1] = gg; out[k + 2] = b;
  }
  return out;
}

const FORMAT = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpeg" };

export async function flattenLight(file, o = {}) {
  const amount = Math.max(0, Math.min(1, Number(o.amount ?? 0.7)));
  await MeshoptDecoder.ready; await MeshoptEncoder.ready;
  const sharp = (await import("sharp")).default;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
  const doc = await io.read(file);
  let textures = 0, first = null;
  for (const t of colourTextures(doc)) {
    const img = t.getImage(); if (!img) continue;
    const { data, info } = await sharp(Buffer.from(img)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const flat = flattenPixels(data, amount);
    const fmt = FORMAT[t.getMimeType()] ?? "png";
    const enc = await sharp(flat, { raw: { width: info.width, height: info.height, channels: 4 } })[fmt](fmt === "png" ? {} : { quality: 90 }).toBuffer();
    t.setImage(new Uint8Array(enc)).setMimeType(fmt === "png" ? "image/png" : `image/${fmt}`);
    if (!first) first = { before: data, after: flat, info };
    textures++;
  }
  if (!o.dry) await io.write(o.out ?? file, doc);
  if (o.preview && first) {
    const { width: w, height: h } = first.info;
    const raw = (b) => sharp(b, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
    await sharp({ create: { width: w * 2, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await raw(first.before), left: 0, top: 0 }, { input: await raw(first.after), left: w, top: 0 }]).png().toFile(o.preview);
  }
  return { textures, amount };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const a = process.argv.slice(2), file = a.find((x) => !x.startsWith("--") && /\.glb$/i.test(x));
  const opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  if (!file || !fs.existsSync(file)) { console.error("usage: node kit/ship/flatten-light.mjs <model.glb> [--amount 0.7] [--preview before-after.png] [--out file.glb]"); process.exit(2); }
  const r = await flattenLight(file, { amount: opt("--amount"), preview: opt("--preview"), out: opt("--out"), dry: a.includes("--dry") });
  console.log(`${r.textures} colour texture(s) ${a.includes("--dry") ? "looked at, the model unchanged" : "flattened"} (amount ${r.amount})${opt("--preview") ? `; before / after: ${opt("--preview")}` : ""}`);
}
