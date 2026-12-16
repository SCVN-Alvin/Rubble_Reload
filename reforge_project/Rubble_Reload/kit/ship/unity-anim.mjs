// unity-anim.mjs — a Unity AnimationClip (.anim, exported read-only with unity-export.mjs) as the kit's clip
// (assets/animations/<name>.anim, src/scene/keyclips.ts), keys and slopes as Unity has them: the transform (position,
// Euler rotation, scale), the active flag, and the look Unity's renderers and materials animate — a material's colour
// (_Color, _BaseColor, _TintColor) and a SpriteRenderer's Color (r, g, b → `color`, a → `alpha`), _EmissionColor →
// `emission`, the main texture's offset (_MainTex_ST / _BaseMap_ST z, w → `uv`), a renderer's enabled box → `visible` —
// plus the clip's Animation Events, its loop and its sample rate. What the kit's clips cannot key (a texture's tiling, a
// sprite swap, another component's field, a script's value) is never dropped in silence: each is a GAP line, which the
// agent raises as an asset gap card or says in PLAN.md (a member's M-round: a bridge's colour fade vanished unsaid).
// usage: node kit/ship/unity-anim.mjs <clip.anim> [--out <file.anim | dir/>] [--name <clip name>]
//   without --out the clip is printed; --out dir/ (a trailing slash) writes <dir>/<name>.anim. Exit 0 with or without
//   gaps (they are printed as "GAP …" lines); 1 when the file is not an AnimationClip.
import fs from "node:fs";
import path from "node:path";
import { parseUnityYaml } from "./unity-yaml.mjs";

const r5 = (v) => Math.round(v * 1e5) / 1e5;
const num = (v) => (typeof v === "number" ? v : Number(v));
/** a slope Unity writes as Infinity (a step: the key's value held until the next key) */
const stepped = (s) => !Number.isFinite(num(s)) || Math.abs(num(s)) > 1e30;
/** Unity's keys as the kit's: [time, value, inSlope, outSlope] or [time, value, , , 3] for a held (Constant) key */
function keysOf(curve, pick = (v) => num(v)) {
  return (curve?.m_Curve ?? []).map((k) => {
    const v = pick(k.value), i = pick(k.inSlope), o = pick(k.outSlope);
    if (stepped(o)) return [r5(num(k.time)), r5(v), 0, 0, 3];
    // an Infinity in-slope alone (a step into this key): its out-slope kept, the in-slope the line's (a missing slope)
    return stepped(i) ? [r5(num(k.time)), r5(v), null, r5(o)] : [r5(num(k.time)), r5(v), r5(i), r5(o)];
  });
}
/** Unity's quaternion (x, y, z, w) as its Inspector's Euler degrees (Z, then X, then Y) */
function euler(q) {
  const [x, y, z, w] = [q.x, q.y, q.z, q.w].map(num);
  const sp = Math.max(-1, Math.min(1, 2 * (w * x - y * z)));
  const ex = Math.asin(sp), ey = Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y)), ez = Math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z));
  return [ex, ey, ez].map((a) => (a * 180) / Math.PI);
}
const LOOK = [
  // [attribute pattern, prop, axis by channel]
  [/^material\.(_Color|_BaseColor|_TintColor|_MainColor)\.([rgb])$/, "color"],
  [/^m_Color\.([rgb])$/, "color"],
  [/^material\.(_Color|_BaseColor|_TintColor|_MainColor)\.a$/, "alpha"],
  [/^m_Color\.a$/, "alpha"],
  [/^material\._EmissionColor\.([rgb])$/, "emission"],
];
const AXIS = { r: 0, g: 1, b: 2, x: 0, y: 1, z: 2 };
const RENDERERS = new Set([23, 137, 212, 199, 96]); // Mesh, Skinned Mesh, Sprite, Particle System, Trail renderers

/** the clip and what it could not keep: `{ clip, gaps: string[], notes: string[] }`; null when not an AnimationClip */
export function convertAnim(text, { name } = {}) {
  const doc = parseUnityYaml(text).find((d) => d.type === "AnimationClip");
  if (!doc) return null;
  const a = doc.body, set = a.m_AnimationClipSettings ?? {}, tracks = [], gaps = [], notes = [];
  const track = (p, prop, axis, keys) => { if (keys.length) tracks.push({ path: p ?? "", prop, ...(axis !== undefined ? { axis } : {}), keys }); };
  const where = (p) => (p ? `"${p}"` : "the clip's object");
  // the transform's vector curves: a track per axis
  for (const [list, prop] of [[a.m_PositionCurves, "pos"], [a.m_EulerCurves, "rot"], [a.m_ScaleCurves, "scl"]])
    for (const c of list ?? []) for (const ax of ["x", "y", "z"]) track(c.path, prop, AXIS[ax], keysOf(c.curve, (v) => num(v?.[ax] ?? 0)));
  // a turn kept only as quaternions (no Euler curves for that object): each key turned into Euler degrees, the clip
  // turning by the shortest way between keys (as Unity does for quaternion curves)
  const eulerPaths = new Set((a.m_EulerCurves ?? []).map((c) => c.path ?? ""));
  let quats = false;
  for (const c of a.m_RotationCurves ?? []) {
    if (eulerPaths.has(c.path ?? "")) continue;
    const ks = (c.curve?.m_Curve ?? []).map((k) => [num(k.time), euler(k.value ?? {})]);
    for (const i of [0, 1, 2]) track(c.path, "rot", i, ks.map(([t, e]) => [r5(t), r5(e[i])]));
    if (ks.length) { quats = true; eulerPaths.add(c.path ?? ""); }
  }
  // the float curves (and, for a turn kept only there, the editor's Euler curves)
  const editorEuler = (a.m_EditorCurves ?? []).filter((c) => /^localEulerAnglesRaw\.[xyz]$/.test(c.attribute) && !eulerPaths.has(c.path ?? ""));
  for (const c of [...(a.m_FloatCurves ?? []), ...editorEuler]) {
    const at = String(c.attribute ?? ""), cls = num(c.classID), keys = keysOf(c.curve);
    const values = new Set(keys.map((k) => k[1])), still = values.size <= 1 ? ` (held at ${[...values][0] ?? "?"}: no change over the clip)` : "";
    let m;
    if (cls === 1 && at === "m_IsActive") { track(c.path, "active", undefined, keys.map(([t, v]) => [t, v >= 0.5 ? 1 : 0, 0, 0, 3])); continue; }
    if (RENDERERS.has(cls) && at === "m_Enabled") { track(c.path, "visible", undefined, keys.map(([t, v]) => [t, v >= 0.5 ? 1 : 0, 0, 0, 3])); continue; }
    if (cls === 4 && (m = /^(m_LocalPosition|m_LocalScale|localEulerAnglesRaw|m_LocalEulerAngles)\.([xyz])$/.exec(at))) {
      const prop = m[1] === "m_LocalPosition" ? "pos" : m[1] === "m_LocalScale" ? "scl" : "rot";
      if (!tracks.some((t) => t.path === (c.path ?? "") && t.prop === prop && t.axis === AXIS[m[2]])) track(c.path, prop, AXIS[m[2]], keys);
      continue;
    }
    const look = LOOK.find(([re]) => re.test(at));
    if (look) { const ch = /\.([rgb])$/.exec(at)?.[1]; track(c.path, look[1], look[1] === "alpha" ? undefined : AXIS[ch], keys); continue; }
    if ((m = /^material\.(_MainTex|_BaseMap)_ST\.([zw])$/.exec(at))) { track(c.path, "uv", m[2] === "z" ? 0 : 1, keys); continue; }
    if (/^material\.(_MainTex|_BaseMap)_ST\.[xy]$/.test(at)) { gaps.push(`a texture's tiling (${at}) on ${where(c.path)}${still}: the kit's clips key the offset only`); continue; }
    gaps.push(`${at || "an unnamed value"} (class ${cls}${c.script?.guid ? `, script ${c.script.guid}` : ""}) on ${where(c.path)}${still}: not a value the kit's clips key`);
  }
  for (const c of a.m_PPtrCurves ?? []) gaps.push(`${c.attribute ?? "an object reference"} on ${where(c.path)}: a swap of a sprite or an object over time (${(c.curve ?? []).length} keys), not keyed by the kit's clips`);
  // Animation Events: a time and a name (and its text or number) handed to the game's onEvent
  const events = (a.m_Events ?? []).map((e) => {
    const arg = e.data ? String(e.data) : num(e.floatParameter) ? String(num(e.floatParameter)) : num(e.intParameter) ? String(num(e.intParameter)) : "";
    return { t: r5(num(e.time)), name: String(e.functionName ?? ""), ...(arg ? { arg } : {}) };
  }).filter((e) => e.name);
  const clip = { name: name ?? String(a.m_Name ?? "clip"), ...(num(set.m_LoopTime) ? {} : { loop: false }), sampleRate: num(a.m_SampleRate) || 30, tracks, ...(events.length ? { events } : {}), ...(quats ? { rotation: "quaternion" } : {}) };
  return { clip, gaps, notes };
}

/** the clip as the editor writes it (one key per line) */
export const clipText = (c) => JSON.stringify(c, null, 1).replace(/\[[^[\]{}"]*\]/g, (m) => JSON.stringify(JSON.parse(m))) + "\n";

if (process.argv[1] && import.meta.filename === fs.realpathSync(process.argv[1])) {
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const file = args.find((x, i) => !x.startsWith("--") && !["--out", "--name"].includes(args[i - 1]));
  if (!file) { console.error("usage: node kit/ship/unity-anim.mjs <clip.anim> [--out <file.anim | dir/>] [--name <clip name>]"); process.exit(2); }
  const r = convertAnim(fs.readFileSync(file, "utf8"), { name: opt("--name") });
  if (!r) { console.error(`${file}: not a Unity AnimationClip`); process.exit(1); }
  const out = opt("--out");
  if (out) {
    const target = out.endsWith("/") ? path.join(out, `${r.clip.name}.anim`) : out;
    const root = process.cwd(), abs = path.resolve(target);
    if (!abs.startsWith(root + path.sep)) { console.error(`refused: ${target} is outside the project (${root})`); process.exit(3); }
    fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, clipText(r.clip));
    console.log(`wrote ${path.relative(root, abs)}: ${r.clip.tracks.length} tracks, ${r.clip.events?.length ?? 0} events, ${r.clip.loop === false ? "plays once" : "loops"}`);
  } else process.stdout.write(clipText(r.clip));
  const props = [...new Set(r.clip.tracks.map((t) => t.prop))];
  console.error(`[unity-anim] ${r.clip.name}: ${r.clip.tracks.length} tracks (${props.join(", ") || "none"})${r.clip.events?.length ? `, ${r.clip.events.length} events` : ""}`);
  for (const n of r.notes) console.error(`NOTE ${n}`);
  for (const g of r.gaps) console.error(`GAP ${g}`);
}
