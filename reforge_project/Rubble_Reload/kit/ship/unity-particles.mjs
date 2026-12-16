// unity-particles.mjs — a Unity FX prefab's Particle Systems as FX objects for a project's layout (D-041: Unity is the
// library; read-only through Git, nothing checked out or written in the Unity repo). Each GameObject of the prefab becomes
// a node (its Transform kept), each Particle System the node's `particles` in Unity's layout (src/fx/particledef.ts): the
// Main module (3D Start Size and Rotation too), Emission and its bursts (their probability), Shape (its Radius
// Thickness), Velocity (Linear, Orbital, Radial, Speed Modifier), Limit Velocity, Inherit Velocity, Force, Color / Size /
// Rotation over Lifetime (Separate Axes) and by Speed, Noise (its Rotation and Size Amounts), Collision (Planes in the
// prefab; World as the ground), Sub Emitters (Birth, Collision and Death, to systems under it; Inherit), Texture Sheet
// Animation, Trails (Particle mode; the trail material, its colours and width), Prewarm, the Renderer (its material's
// texture, blend and tint, Unity's built-in Default-Particle too; a mesh by its name, an FBX's own mesh name; Horizontal
// Billboards; Render Alignment View / World / Local; the stretch's Length, Speed and Camera Scales). Unity's curves (with their
// tangents) are sampled into linear keys; a start value given as a curve over the duration becomes its range (Babylon
// picks start values between two numbers). Unity's shapes point along their Z, the kit's along Y: the shape's rotation is
// turned to match. What the kit does not play is listed as a warning (Lights, World collision's colliders, separate axes of
// Noise and Limit Velocity, a sub emitter on trigger…), never silently dropped. With --textures, each texture the materials use is exported
// (≤ 256 px, lossy WebP; D-028) unless the project has one of that name already. Prints a provenance line for PLAN.md.
// usage: node kit/ship/unity-particles.mjs --repo <unity repo> --ref <commit> --path <prefab in repo>
//          [--into assets/layout.json --under <parent path> --at x,y,z] [--textures assets/textures] [--json out.json]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parseUnityYaml } from "./unity-yaml.mjs";
import { formatLayout } from "../src/scene/layout-format.mjs";

const argv = process.argv.slice(2), flag = (n) => { const i = argv.indexOf(n); return i < 0 ? undefined : argv[i + 1]; };
const repo = flag("--repo"), ref = flag("--ref"), prefab = flag("--path");
if (!repo || !ref || !prefab) { console.error("usage: node kit/ship/unity-particles.mjs --repo <repo> --ref <commit> --path <prefab> [--into layout.json --under <path> --at x,y,z] [--textures dir] [--json out]"); process.exit(2); }
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { maxBuffer: 1 << 28 });
const commit = git("rev-parse", "--short=9", ref).toString().trim();
const show = (p) => git("show", `${commit}:${p}`);
const warnings = [];
const warn = (where, what) => warnings.push(`${where}: ${what}`);
const r4 = (v) => Math.round(v * 1e4) / 1e4;

// --- Unity values ---------------------------------------------------------------------------------------------------
/** a Unity AnimationCurve at t (Hermite with its tangents; held at its ends) */
function curveAt(keys, t) {
  if (!keys?.length) return 0;
  if (t <= keys[0].time) return keys[0].value;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t > b.time) continue;
    const dt = b.time - a.time || 1e-6, s = (t - a.time) / dt, s2 = s * s, s3 = s2 * s;
    const m0 = Number.isFinite(a.outSlope) ? a.outSlope * dt : 0, m1 = Number.isFinite(b.inSlope) ? b.inSlope * dt : 0;
    return (2 * s3 - 3 * s2 + 1) * a.value + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * b.value + (s3 - s2) * m1;
  }
  return keys[keys.length - 1].value;
}
/** a curve as linear keys: its own key times and enough between them (9 over 0..1) to follow its tangents */
function sampleCurve(keys, mult) {
  const ts = [...new Set([...keys.map((k) => k.time), ...Array.from({ length: 9 }, (_, i) => i / 8)])].filter((t) => t >= 0 && t <= 1).sort((a, b) => a - b);
  return ts.map((t) => [r4(t), r4(curveAt(keys, t) * mult)]);
}
const flat = (keys) => keys.every((k) => Math.abs(k.value - keys[0].value) < 1e-6);
/** a curve as the kit keeps it: Unity's own keys with their tangents (time, value, in and out slopes, × the multiplier;
 * the kit plays them Hermite as Unity does), so the editor shows the keys Unity has; a stepped key (an infinite slope,
 * which the kit does not play) has the whole curve sampled into straight keys as before */
function curveKeys(keys, mult) {
  // a stepped key, or a key before 0 or past 1 (its pull on the curve inside 0..1 would be lost): sampled as before
  if (keys.some((x) => !Number.isFinite(x.inSlope) || !Number.isFinite(x.outSlope) || x.time < 0 || x.time > 1)) return sampleCurve(keys, mult);
  if (keys.some((x) => x.weightedMode) && !weightedSaid.has(curWhere)) { weightedSaid.add(curWhere); warn(curWhere, "a curve with weighted tangents: played without their weights (plain Hermite)"); }
  return keys.filter((x) => x.time >= 0 && x.time <= 1).map((x) => [r4(x.time), r4(x.value * mult), r4(x.inSlope * mult), r4(x.outSlope * mult)]);
}
// Unity's weighted tangents (their weights not kept: played as plain Hermite), said once a system (the one being read)
let curWhere = ""; const weightedSaid = new Set();
/** a MinMaxCurve over the particle's life (kit modes: constant, two, curve, twoCurves) */
function lifeCurve(c, mult = 1) {
  const st = c.minMaxState, k = c.scalar * mult;
  if (st === 0) return r4(k);
  if (st === 3) return { mode: "two", min: r4(c.minScalar * mult), max: r4(k) };
  const max = c.maxCurve?.m_Curve ?? [], min = c.minCurve?.m_Curve ?? [];
  if (st === 1) return flat(max) ? r4(max[0].value * k) : { mode: "curve", curve: curveKeys(max, k) };
  return { mode: "twoCurves", min: curveKeys(min, k), max: curveKeys(max, k) };
}
/** a MinMaxCurve as a start value (kit modes: constant, two): a curve over the duration becomes its range */
function startValue(c, where, mult = 1) {
  const st = c.minMaxState, k = c.scalar * mult;
  if (st === 0) return r4(k);
  if (st === 3) return c.minScalar === c.scalar ? r4(k) : { mode: "two", min: r4(c.minScalar * mult), max: r4(k) };
  const vals = [...(c.maxCurve?.m_Curve ?? []), ...(st === 2 ? c.minCurve?.m_Curve ?? [] : [])].map((x) => x.value * k);
  warn(where, "a curve over the duration, played as the range of its values");
  const lo = Math.min(...vals), hi = Math.max(...vals);
  return lo === hi ? r4(lo) : { mode: "two", min: r4(lo), max: r4(hi) };
}
const constant = (c) => c.scalar; // a MinMaxCurve's constant part (gravity, forces, dampen)
/** Rate over Time: a constant; one that varies is played at its middle */
function rateOf(c, where) {
  if (c.minMaxState === 0) return r4(c.scalar);
  const v = startValue(c, where), [lo, hi] = typeof v === "number" ? [v, v] : [v.min, v.max];
  warn(where, "a rate that varies, played at its middle");
  return r4((lo + hi) / 2);
}
const rgba = (c) => [r4(c.r), r4(c.g), r4(c.b), r4(c.a)];
/** a Unity Gradient as (t, rgba) keys: its colour and alpha keys merged */
function gradient(g) {
  const nc = g.m_NumColorKeys ?? 2, na = g.m_NumAlphaKeys ?? 2;
  const ck = Array.from({ length: nc }, (_, i) => [g[`ctime${i}`] / 65535, g[`key${i}`]]), ak = Array.from({ length: na }, (_, i) => [g[`atime${i}`] / 65535, g[`key${i}`].a]);
  const at = (keys, t, pick) => { if (t <= keys[0][0]) return pick(keys[0][1]); for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [t0, a] = keys[i - 1], [t1, b] = keys[i], f = (t - t0) / (t1 - t0 || 1e-6); return pick(a).map((v, j) => v + (pick(b)[j] - v) * f); } return pick(keys[keys.length - 1][1]); };
  const ts = [...new Set([...ck.map((k) => k[0]), ...ak.map((k) => k[0])])].sort((a, b) => a - b);
  return ts.map((t) => { const [r, gg, b] = at(ck, t, (c) => [c.r, c.g, c.b]), [a] = at(ak, t, (x) => [x]); return [r4(t), [r4(r), r4(gg), r4(b), r4(a)]]; });
}
/** a MinMaxGradient (kit modes: color, two, gradient, twoGradients) */
function colors(c, start, where) {
  switch (c.minMaxState) {
    case 0: return rgba(c.maxColor);
    case 2: return { mode: "two", min: rgba(c.minColor), max: rgba(c.maxColor) };
    case 1: return start ? (warn(where, "a start colour gradient over the duration, played as its first colour"), rgba(c.maxGradient.key0)) : { mode: "gradient", gradient: gradient(c.maxGradient) };
    case 3: return start ? (warn(where, "two start colour gradients, played as their first colours"), { mode: "two", min: rgba(c.minGradient.key0), max: rgba(c.maxGradient.key0) }) : { mode: "twoGradients", min: gradient(c.minGradient), max: gradient(c.maxGradient) };
    default: warn(where, "Random Color (a colour picked from the gradient), played as the gradient's two ends"); return { mode: "two", min: rgba(c.maxGradient.key0), max: rgba(c.maxGradient.key1 ?? c.maxGradient.key0) };
  }
}
/** a MinMaxGradient that is one plain white colour (Unity's default: nothing to keep) */
const white = (c) => c.minMaxState === 0 && ["r", "g", "b", "a"].every((k) => c.maxColor[k] === 1);
const times = (c, t) => (Array.isArray(c) ? c.map((v, j) => r4(v * t[j])) : c.mode === "two" ? { mode: "two", min: times(c.min, t), max: times(c.max, t) } : c);

// --- quaternions (Hamilton; Unity and the kit's Babylon share the axes and the Euler order Z, X, Y) ---------------------
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qaxis = (ax, deg) => { const h = (deg * Math.PI) / 360, s = Math.sin(h); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)]; };
const qeuler = ([x, y, z]) => qmul(qmul(qaxis([0, 1, 0], y), qaxis([1, 0, 0], x)), qaxis([0, 0, 1], z));
function eulerOf(q) {
  const [x, y, z, w] = q;
  const m02 = 2 * (x * z + w * y), m12 = 2 * (y * z - w * x), m22 = 1 - 2 * (x * x + y * y), m10 = 2 * (x * y + w * z), m11 = 1 - 2 * (x * x + z * z);
  const d = (v) => r4((v * 180) / Math.PI);
  return [d(Math.asin(Math.max(-1, Math.min(1, -m12)))), d(Math.atan2(m02, m22)), d(Math.atan2(m10, m11))];
}

// --- the prefab ----------------------------------------------------------------------------------------------------
const docs = parseUnityYaml(show(prefab).toString());
const byId = new Map(docs.map((d) => [d.fileId, d]));
const ofGo = (go, type) => go.body.m_Component.map((c) => byId.get(String(c.component.fileID))).find((d) => d?.type === type);
const materials = new Map(); // guid → { texture, blend, tint }
const sprites = new Map(); // a Sprites-mode sheet's texture: path → { name, texture }
// the asset's own .meta (its guid on a line of its own: other .meta files name it too, as a reference)
const guidPath = (guid) => { try { return git("grep", "-l", `^guid: ${guid}`, commit, "--", "*.meta").toString().split("\n")[0].replace(`${commit}:`, "").replace(/\.meta$/, ""); } catch { return null; } };
function material(guid, where) {
  if (materials.has(guid)) return materials.get(guid);
  const p = guidPath(guid);
  if (!p) { warn(where, `material ${guid} not found`); return null; }
  const m = parseUnityYaml(show(p).toString()).find((d) => d.type === "Material")?.body;
  if (!m?.m_SavedProperties || !m.m_Shader) { warn(where, `material ${path.basename(p)}: not read (no Material properties in it): played untextured, alpha blended`); materials.set(guid, null); return null; }
  const props = (list) => Object.assign({}, ...(list ?? []).map((x) => x));
  const tex = props(m.m_SavedProperties.m_TexEnvs), fl = props(m.m_SavedProperties.m_Floats), co = props(m.m_SavedProperties.m_Colors);
  const tref = (tex._MainTex ?? tex._BaseMap)?.m_Texture, tguid = tref?.guid, tpath = tguid && !BUILTIN_GUID.test(String(tguid)) ? guidPath(tguid) : null;
  // Unity's built-in Default-Particle (a soft round dot): the kit makes it; no texture, or one the repo does not hold:
  // Unity draws the material plain white, and so does the kit ("Default-White")
  const dot = tguid && BUILTIN_GUID.test(String(tguid)) && tref.fileID === 10300;
  const missing = !!tguid && !BUILTIN_GUID.test(String(tguid)) && !tpath;
  if (missing) warn(where, `material ${path.basename(p)}: its texture ${tguid} is not in the repo at this commit: drawn plain white, as Unity draws it`);
  // the blend: a built-in Mobile or Legacy particle shader says it by its id (its _SrcBlend / _DstBlend are leftovers; the
  // ids as Unity 2022.3 gives them, read from Unity, 2026-10-30); the standard particle shaders by _SrcBlend / _DstBlend;
  // else alpha blended, or additive when the material's name says Add
  const builtin = BUILTIN_GUID.test(String(m.m_Shader.guid ?? "")), sid = m.m_Shader.fileID;
  // a shader of the project's own (an Amplify or hand-written one): played as a particle shader, which can look quite
  // different (FX_Rock_Hit_01's debris: its HDR _Emissive × the particle's colour draws white in Unity)
  if (!builtin && m.m_Shader.guid) {
    const sp = guidPath(m.m_Shader.guid), sname = sp ? (/Shader\s+"([^"]+)"/.exec(show(sp).toString())?.[1] ?? path.basename(sp)) : m.m_Shader.guid;
    warn(where, `material ${path.basename(p)}: a shader of the project's own (${sname}), played as a particle shader: its look may differ, check it against Unity`);
  }
  const MOBILE = { 10720: "additive", 10721: "alpha", 10722: "alpha", 10723: "multiply" };
  const LEGACY = { 200: "additive", 202: "additive", 203: "alpha", 205: "multiply", 207: "alpha" };
  if (builtin && sid === 10722) warn(where, `material ${path.basename(p)}: Mobile/Particles/VertexLit Blended, played unlit, alpha blended`);
  if (builtin && sid === 207) warn(where, `material ${path.basename(p)}: Alpha Blended Premultiply, played as alpha blended`);
  const src = fl._SrcBlend, dst = fl._DstBlend;
  let blend;
  if (builtin && (MOBILE[sid] || LEGACY[sid])) blend = MOBILE[sid] ?? LEGACY[sid];
  else if (src !== undefined && dst !== undefined && !(src === 1 && dst === 0)) blend = dst === 1 ? "additive" : (src === 2 && dst === 0) || (src === 0 && dst === 3) ? "multiply" : "alpha";
  else if (builtin && (sid === 45 || sid === 46)) blend = "alpha"; // Standard: lit, its Rendering Mode read below (opaque)
  else { blend = /add/i.test(m.m_Name) ? "additive" : "alpha"; warn(where, `material ${path.basename(p)}: shader ${sid} ${builtin ? "(built-in)" : m.m_Shader.guid} without blend settings, played as ${blend}${blend === "additive" ? " (its name)" : ""}`); }
  // the Mobile particle shaders have no tint; the legacy ones take 2 × _TintColor (alpha too); the others multiply by _Color
  let tint = builtin && MOBILE[sid] ? [1, 1, 1, 1] : co._TintColor ? rgba(co._TintColor).map((v) => r4(v * 2)) : co._Color ? rgba(co._Color) : [1, 1, 1, 1];
  // the standard particle shaders' Emission (its keyword on): + _EmissionColor × its map, which Bulldozer Master's give the
  // main texture: folded into the tint, exact then (tex × colour + tex × emission); another map, the main one's look
  const keywords = [...(m.m_ValidKeywords ?? []), ...String(m.m_ShaderKeywords ?? "").split(" ")];
  if (builtin && (sid === 210 || sid === 211) && keywords.includes("_EMISSION") && co._EmissionColor) {
    const e = rgba(co._EmissionColor), eguid = tex._EmissionMap?.m_Texture?.guid;
    if (eguid && eguid !== "0" && eguid !== tguid) warn(where, `material ${path.basename(p)}: Emission through a map of its own, played through the main texture`);
    tint = [r4(tint[0] + e[0]), r4(tint[1] + e[1]), r4(tint[2] + e[2]), tint[3]];
  }
  // the standard particle shaders' Color Mode: the particle's colour × the texture (Multiply) is all the kit plays
  const CMODES = ["Multiply", "Additive", "Subtractive", "Overlay", "Color", "Difference"];
  if (builtin && (sid === 210 || sid === 211) && fl._ColorMode) warn(where, `material ${path.basename(p)}: Color Mode ${CMODES[fl._ColorMode] ?? fl._ColorMode} (the particle's colour ${fl._ColorMode === 1 ? "added to" : "mixed with"} the texture), played as Multiply: it can look much darker, check it against Unity`);
  // a lit shader (Standard, Standard Specular, Particles/Standard Surface): mesh particles lit by the scene; opaque when
  // its Rendering Mode (_Mode) is Opaque
  const lit = builtin && [45, 46, 210].includes(sid), opaque = lit && (fl._Mode ?? 0) === 0;
  // Soft Particles (URP's particle shaders: the toggle and its Near / Far fade distances); played whether or not the
  // project's URP draws a Depth Texture (Unity fades only when it does)
  const soft = fl._SoftParticlesEnabled ? { near: r4(fl._SoftParticlesNearFadeDistance ?? 0), far: r4(fl._SoftParticlesFarFadeDistance ?? 1) } : null;
  const out = { soft, lit, opaque, path: p, name: tpath ? path.basename(tpath).replace(/\.[^.]+$/, "") : dot ? "Default-Particle" : !tguid || tguid === "0" || missing ? "Default-White" : "", texture: tpath, blend, tint };
  materials.set(guid, out);
  return out;
}
const BUILTIN_GUID = /^0{16}[ef]0{15}$/;
/** a renderer's material: one of the project's, or Unity's built-in particle materials (Default-Particle, 10301; the
 * Default-ParticleSystem one, 10308: alpha blended, its Default-Particle texture) */
function rendererMaterial(ref, where) {
  if (!BUILTIN_GUID.test(String(ref.guid))) return material(ref.guid, where);
  if (ref.fileID === 10301 || ref.fileID === 10308) return { path: null, name: "Default-Particle", texture: null, blend: "alpha", tint: [1, 1, 1, 1] };
  warn(where, `Unity's built-in material ${ref.fileID}: played untextured, alpha blended`);
  return null;
}
/** the mesh names an FBX holds (its Models of type Mesh; binary or ASCII FBX) */
function fbxMeshes(p) {
  const s = show(p).toString("latin1");
  return [...s.matchAll(/([\x20-\x7e]{1,200})\x00\x01ModelS\x04\x00\x00\x00Mesh/g), ...s.matchAll(/Model: [-\d]+, "Model::([^"]+)", "Mesh"/g)].map((m) => m[1]);
}

/** a mesh reference's name: Unity's built-in meshes by id, else the model's .meta names its sub-assets (Unity 2019+:
 * internalIDToNameTable; older: fileIDToRecycleName) */
function meshName(ref, where) {
  if (!ref?.fileID) { warn(where, "mesh particles without a mesh: played as billboards"); return null; }
  const BUILTIN = { 10202: "Cube", 10206: "Cylinder", 10207: "Sphere", 10208: "Capsule", 10209: "Plane", 10210: "Quad" };
  if (!ref.guid || ref.guid === "0" || /^0{16}e0{15}$/.test(String(ref.guid))) { const n = BUILTIN[ref.fileID] ?? `built-in mesh ${ref.fileID}`; warn(where, `mesh particles of Unity's built-in ${n}: the project needs a mesh named ${n} in the scene`); return n; }
  const p = guidPath(ref.guid);
  if (!p) { warn(where, `mesh ${ref.guid} not found: played as billboards`); return null; }
  const meta = show(p + ".meta").toString(), id = String(ref.fileID);
  const m = new RegExp(`- first:\\s*\\n\\s*43: ${id}\\s*\\n\\s*second: (.+)`).exec(meta) ?? new RegExp(`\\n\\s*${id}: (.+)`).exec(meta);
  // an empty table (Unity's hashed ids): the FBX's own mesh when it holds one (its name, as Unity names the mesh), else
  // the model's file name
  const inFbx = m || !/\.fbx$/i.test(p) ? [] : fbxMeshes(p);
  // several (Unity's hashed id names none of them): the FBX's first, a mesh the project has, rather than none
  if (inFbx.length > 1) warn(where, `${path.basename(p)} holds ${inFbx.length} meshes (${inFbx.join(", ")}): the one used not known, played as its first, ${inFbx[0]}`);
  const name = m ? m[1].trim() : inFbx.length ? inFbx[0] : path.basename(p).replace(/\.[^.]+$/, "");
  warn(where, `mesh particles of ${name} (${path.basename(p)}): the project needs that mesh in the scene, by that name (export it with the kit's fbx2glb: its family "colors": true, the file "keepNode": true, as Unity's Mesh asset holds it; check its bounds against Unity's)`);
  return name;
}

const SHAPES = { 0: "sphere", 1: "sphere", 2: "hemisphere", 3: "hemisphere", 4: "cone", 7: "cone", 8: "cone", 9: "cone", 5: "box", 15: "box", 16: "box", 10: "circle", 11: "circle", 12: "edge", 17: "circle", 18: "box" };
function particles(ps, rnd, where) {
  curWhere = where;
  const b = ps.body, im = b.InitialModule, sh = b.ShapeModule, em = b.EmissionModule;
  const on = (m) => m && m.enabled === 1;
  for (const [mod, name] of [[b.LightsModule, "Lights"], [b.ExternalForcesModule, "External Forces"], [b.CustomDataModule, "Custom Data"]])
    if (on(mod)) warn(where, `${name} is on: not played by the kit`);
  if (b.ShapeModule && on(sh) && !(sh.type in SHAPES)) warn(where, `shape type ${sh.type} (a mesh, sprite or renderer shape): played as a sphere`);
  const type = on(sh) ? SHAPES[sh.type] ?? "sphere" : "sphere";
  const thickness = on(sh) && sh.radiusThickness !== undefined && sh.radiusThickness < 1 && ["sphere", "hemisphere", "cone", "circle"].includes(type) ? { radiusThickness: r4(Math.max(0, sh.radiusThickness)) } : {};
  // the shape's rotation turned so its Z (Unity's axis) is the kit's Y
  const shapeRot = eulerOf(qmul(qeuler([sh.m_Rotation.x, sh.m_Rotation.y, sh.m_Rotation.z]), qaxis([1, 0, 0], 90)));
  const sc = sh.m_Scale ?? { x: 1, y: 1, z: 1 };
  // a renderer turned off draws nothing (a parent that only groups its children); its material is not looked up
  const drawn = rnd?.body?.m_Enabled !== 0, renderMode = rnd?.body?.m_RenderMode ?? 0;
  const mat = drawn && rnd?.body?.m_Materials?.[0]?.guid ? rendererMaterial(rnd.body.m_Materials[0], where) : null;
  const mesh = drawn && renderMode === 4;
  // Render Alignment (a billboard's and a mesh's): View, World, Local; Facing is View under the kit's orthographic
  // camera; Velocity is not played
  if (drawn && rnd?.body?.m_SortingLayerID) warn(where, "a Sorting Layer of its own: not played (its Order in Layer is)");
  const ra = rnd?.body?.m_RenderAlignment ?? 0, alignable = drawn && (renderMode === 0 || mesh);
  const alignment = alignable ? { 1: "world", 2: "local", 4: "velocity" }[ra] : undefined;
  if (alignable && ra === 3) warn(where, "Render Alignment Facing: played as View (the same under an orthographic camera)");
  if (mesh && ra === 0) warn(where, "mesh particles with Render Alignment View: played in the world's axes");
  const meshRef = mesh ? meshName(rnd.body.m_Mesh, where) : null;
  if (mesh && rnd.body.m_Mesh1?.fileID) warn(where, "mesh particles from several meshes: played with the first");
  // Noise, Trails, Sub Emitters (resolved to paths once the hierarchy is walked)
  const nz = b.NoiseModule, tr = b.TrailModule, sm = b.SubModule;
  // Noise moves positions by Strength × Position Amount (× Frequency with Damping, Unity's "strength proportional to
  // frequency"); its Rotation Amount turns (degrees a second) and Size Amount sizes (× 1 ± it), at their constants
  const amount = (c, what) => { if (!c || (c.minMaxState === 0 && !c.scalar)) return 0; if (c.minMaxState !== 0) warn(where, `Noise: a ${what} that varies, played at its constant`); return r4(constant(c)); };
  const noiseTurn = on(nz) ? amount(nz.rotationAmount, "Rotation Amount") * (180 / Math.PI) : 0, noiseSize = on(nz) ? amount(nz.sizeAmount, "Size Amount") : 0;
  if (on(nz) && nz.strength?.minMaxState !== 0) warn(where, "Noise: a strength that varies, played at its largest");
  const noiseK = on(nz) ? (nz.positionAmount ? constant(nz.positionAmount) : 1) * (nz.damping === 1 ? nz.frequency ?? 0.5 : 1) : 0;
  const noiseStrength = on(nz) ? constant(nz.strength) * noiseK : 0;
  // Separate Axes: Strength is X's, strengthY and strengthZ the others'
  const noiseXYZ = on(nz) && nz.separateAxes === 1 ? [nz.strength, nz.strengthY, nz.strengthZ].map((c) => r4((c ? constant(c) : 0) * noiseK)) : null;
  // the trail material: the Renderer's second (none: Unity draws no trail)
  const tref = drawn && on(tr) ? rnd.body.m_Materials?.[1] : null, tmat = tref?.guid && tref.guid !== "0" ? rendererMaterial(tref, `${where} trail material`) : null;
  if (drawn && on(tr) && !tref?.guid) warn(where, "Trails without a trail material: Unity draws no trail, nor does the kit");
  if (on(tr) && tr.generateLightingData === 1) warn(where, "Trails: Generate Lighting Data, not played");
  // Collision: Planes (their Transforms resolved to paths once the hierarchy is walked) or World (the ground, y = 0)
  const cm = b.CollisionModule, collide = on(cm);
  if (collide && cm.type !== 1 && !(cm.m_Planes ?? []).some((q) => q.fileID)) warn(where, "Collision Planes without a plane: nothing to hit (as in Unity)");
  if (collide && cm.m_ColliderForce) warn(where, "Collision's Collider Force: not played");
  const collision = collide ? { enabled: true, type: cm.type === 1 ? "world" : "planes", ...(cm.type !== 1 ? { planeTs: (cm.m_Planes ?? []).filter((q) => q.fileID).map((q) => String(q.fileID)) } : {}),
    bounce: cm.m_Bounce ? lifeCurve(cm.m_Bounce) : 1, dampen: cm.m_Dampen ? lifeCurve(cm.m_Dampen) : 0, lifetimeLoss: cm.m_EnergyLossOnCollision ? lifeCurve(cm.m_EnergyLossOnCollision) : 0,
    minKillSpeed: r4(cm.minKillSpeed ?? 0), maxKillSpeed: r4(cm.maxKillSpeed ?? 10000), radiusScale: r4(cm.radiusScale ?? 1), ...(cm.type === 1 ? { sceneColliders: true } : {}),
    // Collides With (a layer mask): written only when it leaves some layer out
    ...(cm.type === 1 && cm.collidesWith?.m_Bits !== undefined && (cm.collidesWith.m_Bits >>> 0) !== 0xffffffff ? { collidesWith: cm.collidesWith.m_Bits >>> 0 } : {}) } : null;
  // Trigger: its actions (Unity's 0 Ignore, 1 Kill, 2 Callback) and its colliders (resolved to paths once the hierarchy is walked)
  const tm = b.TriggerModule, act = (v) => ["ignore", "kill", "callback"][v ?? 0] ?? "ignore";
  const trigger = on(tm) ? { enabled: true, colliderTs: (tm.primitives ?? []).filter((q) => q.fileID).map((q) => String(q.fileID)),
    ...Object.fromEntries([["inside", tm.inside], ["outside", tm.outside], ["enter", tm.enter], ["exit", tm.exit]].filter(([, v]) => (v ?? 0) !== 0).map(([k, v]) => [k, act(v)])),
    ...(tm.radiusScale !== undefined && tm.radiusScale !== 1 ? { radiusScale: r4(tm.radiusScale) } : {}) } : null;
  const subs = on(sm) ? (sm.subEmitters ?? []).flatMap((e) => {
    const t = { 0: "birth", 1: "collision", 2: "death", 3: "trigger", 4: "manual" }[e.type];
    if (!t) { warn(where, `a sub emitter of type ${e.type}: not played`); return []; }
    // Inherit (Unity's flags): Color 1, Size 2, Rotation 4, Lifetime 8, Duration 16
    const bits = (e.properties ?? 0) >>> 0, inherit = [[1, "color"], [2, "size"], [4, "rotation"], [8, "lifetime"], [16, "duration"]].filter(([b]) => bits & b).map(([, n]) => n);
    const sys = byId.get(String(e.emitter?.fileID));
    // a Birth one whose system does not loop and does not inherit Duration emits for its own Duration (Unity's)
    const own = t === "birth" && !(bits & 16) && sys?.body?.looping === 0;
    return sys ? [{ type: t, go: String(sys.body.m_GameObject.fileID), ...(inherit.length ? { inherit } : {}), ...(own ? { ownDuration: true } : {}),
      ...(e.emitProbability !== undefined && e.emitProbability < 1 ? { probability: r4(e.emitProbability) } : {}) }] : [];
  }) : [];
  const tint = mat?.tint ?? [1, 1, 1, 1];
  const vel = b.VelocityModule, clamp = b.ClampVelocityModule, uv = b.UVModule, force = b.ForceModule;
  if (on(clamp) && clamp.drag && clamp.drag.minMaxState !== 0) warn(where, "Limit Velocity's Drag: a drag that varies, played at its constant");
  // Texture Sheet Animation in Sprites mode draws its sprites' texture instead of the material's: one sprite of a whole
  // texture (Single) is that texture, no sheet; more sprites, or one cut from a sheet, are played as the first's texture
  let sheet = on(uv), sprite = null;
  if (sheet && uv.mode === 1) {
    const list = (uv.sprites ?? []).map((x) => x.sprite).filter((x) => x?.guid);
    if (list.length > 1) warn(where, `Texture Sheet Animation of ${list.length} sprites: played with the first's texture`);
    if (list[0] && list[0].fileID !== 21300000) warn(where, "Texture Sheet Animation: a sprite cut from a texture, played as the whole texture");
    const p = list[0] ? guidPath(list[0].guid) : null;
    if (p) { sprite = sprites.get(p) ?? { name: path.basename(p).replace(/\.[^.]+$/, ""), texture: p }; sprites.set(p, sprite); }
    sheet = false;
  }
  // a MinMaxCurve that does something (not a constant 0); three of them as an axis each, when one does
  const some = (c) => c && (c.minMaxState !== 0 || c.scalar !== 0);
  const xyz = (cs, mult = 1) => (cs.some(some) ? cs.map((c) => (c ? lifeCurve(c, mult) : 0)) : undefined);
  const linear = on(vel) ? xyz([vel.x, vel.y, vel.z]) : undefined, orbital = on(vel) ? xyz([vel.orbitalX, vel.orbitalY, vel.orbitalZ]) : undefined;
  const radial = on(vel) && some(vel.radial) ? lifeCurve(vel.radial) : undefined;
  // the orbit's centre moved (Unity's Offset), at its constants
  const oOff = on(vel) && [vel.orbitalOffsetX, vel.orbitalOffsetY, vel.orbitalOffsetZ].some(some) ? [vel.orbitalOffsetX, vel.orbitalOffsetY, vel.orbitalOffsetZ].map((c) => r4(c ? constant(c) : 0)) : null;
  if (oOff && [vel.orbitalOffsetX, vel.orbitalOffsetY, vel.orbitalOffsetZ].some((c) => c && c.minMaxState !== 0)) warn(where, "Velocity over Lifetime: an Offset that varies, played at its constants");
  // Inherit Velocity, the by-Speed modules (Unity keeps a turn in radians: degrees here)
  const iv = b.InheritVelocityModule, cbs = b.ColorBySpeedModule, sbs = b.SizeBySpeedModule, rbs = b.RotationBySpeedModule, D = 180 / Math.PI;
  const rangeOf = (m) => [r4(m.range?.x ?? 0), r4(m.range?.y ?? 1)];
  const bySpeed = {
    ...(on(iv) ? { inheritVelocity: { enabled: true, mode: iv.m_Mode === 1 ? "current" : "initial", multiplier: lifeCurve(iv.m_Curve) } } : {}),
    ...(on(cbs) ? { colorBySpeed: { enabled: true, range: rangeOf(cbs), value: colors(cbs.gradient, false, where) } } : {}),
    ...(on(sbs) ? { sizeBySpeed: { enabled: true, range: rangeOf(sbs), value: lifeCurve(sbs.curve), ...(sbs.separateAxes === 1 ? { separate: [lifeCurve(sbs.curve), lifeCurve(sbs.y), lifeCurve(sbs.z)] } : {}) } } : {}),
    ...(on(rbs) ? { rotationBySpeed: { enabled: true, range: rangeOf(rbs), value: lifeCurve(rbs.curve, D), ...(rbs.separateAxes === 1 ? { separate: [lifeCurve(rbs.x, D), lifeCurve(rbs.y, D), lifeCurve(rbs.curve, D)] } : {}) } } : {}),
  };
  if (on(iv) && b.moveWithTransform === 0) warn(where, "Inherit Velocity in Local simulation space: no effect (as in Unity)");
  // 3D Start Size / Rotation, Separate Axes of Size / Rotation over Lifetime
  const sm3 = b.SizeModule, rm3 = b.RotationModule;
  const size3D = im.size3D === 1 ? { startSize3D: [startValue(im.startSize, `${where} Start Size X`), startValue(im.startSizeY, `${where} Start Size Y`), startValue(im.startSizeZ, `${where} Start Size Z`)] } : {};
  const rot3D = im.rotation3D === 1 ? { startRotation3D: [startValue(im.startRotationX, `${where} Start Rotation X`, D), startValue(im.startRotationY, `${where} Start Rotation Y`, D), startValue(im.startRotation, `${where} Start Rotation Z`, D)] } : {};
  const startColor = times(colors(im.startColor, true, where), tint);
  return {
    main: {
      duration: r4(b.lengthInSec), looping: b.looping === 1, startDelay: r4(constant(b.startDelay)),
      startLifetime: startValue(im.startLifetime, `${where} Start Lifetime`), startSpeed: startValue(im.startSpeed, `${where} Start Speed`),
      startSize: startValue(im.startSize, `${where} Start Size`), startRotation: startValue(im.startRotation, `${where} Start Rotation`, 180 / Math.PI),
      startColor, gravityModifier: r4(constant(im.gravityModifier)), simulationSpace: b.moveWithTransform === 0 ? "local" : "world", ...(b.scalingMode === 0 ? { scalingMode: "hierarchy" } : b.scalingMode === 1 ? { scalingMode: "local" } : {}),
      simulationSpeed: r4(b.simulationSpeed), playOnAwake: b.playOnAwake === 1, maxParticles: im.maxNumParticles,
      ...(b.prewarm === 1 && b.looping === 1 ? { prewarm: true } : {}), ...size3D, ...rot3D,
    },
    emission: {
      enabled: on(em) && drawn, rateOverTime: rateOf(em.rateOverTime, `${where} Rate over Time`),
      bursts: (em.m_Bursts ?? []).map((x) => ({ time: r4(x.time), count: startValue(x.countCurve, `${where} burst count`), cycles: x.cycleCount, interval: r4(x.repeatInterval),
        ...(x.probability !== undefined && x.probability < 1 ? { probability: r4(x.probability) } : {}) })),
    },
    shape: { enabled: on(sh), type, radius: r4(sh.radius?.value ?? 1), angle: r4(sh.angle ?? 25), arc: r4(sh.arc?.value ?? 360), box: [r4(sc.x), r4(sc.z), r4(sc.y)],
      position: [r4(sh.m_Position.x), r4(sh.m_Position.y), r4(sh.m_Position.z)], rotation: shapeRot, randomizeDirection: r4(sh.randomDirectionAmount ?? 0), ...thickness },
    velocityOverLifetime: { enabled: on(vel), speedModifier: vel?.speedModifier ? lifeCurve(vel.speedModifier) : 1,
      ...(linear ? { linear } : {}), ...(orbital ? { orbital } : {}), ...(radial !== undefined ? { radial } : {}), ...((linear || orbital) && vel.inWorldSpace === 1 ? { space: "world" } : {}), ...(oOff ? { orbitalOffset: oOff } : {}) },
    limitVelocityOverLifetime: { enabled: on(clamp), speed: clamp ? lifeCurve(clamp.magnitude) : 1, dampen: r4(clamp?.dampen ?? 0), drag: r4(clamp?.drag ? constant(clamp.drag) : 0),
      ...(on(clamp) && clamp.separateAxis === 1 ? { separate: [lifeCurve(clamp.x), lifeCurve(clamp.y), lifeCurve(clamp.z)], ...(clamp.inWorldSpace === 1 ? { space: "world" } : {}) } : {}),
      ...(clamp?.drag && constant(clamp.drag) ? { dragBySize: clamp.multiplyDragByParticleSize !== 0, dragByVelocity: clamp.multiplyDragByParticleVelocity !== 0 } : {}) },
    forceOverLifetime: { enabled: on(force), force: force ? [r4(constant(force.x)), r4(constant(force.y)), r4(constant(force.z))] : [0, 0, 0] },
    colorOverLifetime: { enabled: on(b.ColorModule), color: colors(b.ColorModule.gradient, false, where) },
    sizeOverLifetime: { enabled: on(sm3), size: lifeCurve(sm3.curve), ...(on(sm3) && sm3.separateAxes === 1 ? { separate: [lifeCurve(sm3.curve), lifeCurve(sm3.y), lifeCurve(sm3.z)] } : {}) },
    rotationOverLifetime: { enabled: on(rm3), angularVelocity: lifeCurve(rm3.curve, D), ...(on(rm3) && rm3.separateAxes === 1 ? { separate: [lifeCurve(rm3.x, D), lifeCurve(rm3.y, D), lifeCurve(rm3.curve, D)] } : {}) },
    textureSheetAnimation: { enabled: sheet, tiles: [uv?.tilesX ?? 1, uv?.tilesY ?? 1],
      animation: uv && uv.startFrame?.minMaxState === 3 && uv.frameOverTime?.minMaxState === 0 ? "randomFrame" : "wholeSheet", cycles: uv?.cycles ?? 1 },
    ...(on(nz) ? { noise: { enabled: true, strength: r4(noiseStrength), frequency: r4(nz.frequency ?? 0.5), scrollSpeed: r4(nz.scrollSpeed ? constant(nz.scrollSpeed) : 0),
      ...(noiseTurn ? { rotationAmount: r4(noiseTurn) } : {}), ...(noiseSize ? { sizeAmount: noiseSize } : {}), ...(noiseXYZ ? { strengthXYZ: noiseXYZ } : {}) } } : {}),
    ...bySpeed,
    ...(on(tr) ? { trails: { enabled: true, ratio: r4(tr.ratio ?? 1), lifetime: r4(tr.lifetime ? constant(tr.lifetime) : 1), minVertexDistance: r4(tr.minVertexDistance ?? 0.2),
      widthOverTrail: tr.widthOverTrail ? lifeCurve(tr.widthOverTrail) : 1, inheritParticleColor: tr.inheritParticleColor !== 0,
      ...(tr.sizeAffectsWidth === 0 ? { sizeAffectsWidth: false } : {}), ...(tr.sizeAffectsLifetime === 1 ? { sizeAffectsLifetime: true } : {}),
      ...(tr.mode === 1 ? { mode: "ribbon", ...((tr.ribbonCount ?? 1) > 1 ? { ribbonCount: tr.ribbonCount } : {}), ...(tr.attachRibbonsToTransform === 1 ? { attachRibbonsToTransform: true } : {}), ...(tr.splitSubEmitterRibbons === 1 ? { splitSubEmitterRibbons: true } : {}) } : {}),
      ...(tr.colorOverLifetime && !white(tr.colorOverLifetime) ? { colorOverLifetime: colors(tr.colorOverLifetime, false, `${where} trail`) } : {}),
      ...(tr.colorOverTrail && !white(tr.colorOverTrail) ? { colorOverTrail: colors(tr.colorOverTrail, false, `${where} trail`) } : {}),
      ...(tr.textureMode ? { textureMode: { 1: "tile", 2: "distribute", 3: "repeat" }[tr.textureMode] ?? "stretch" } : {}),
      texture: tref?.guid ? tmat?.name ?? "Default-White" : "", ...(tmat && tmat.blend !== (mat?.blend ?? "alpha") ? { blend: tmat.blend } : {}),
      ...(tmat?.tint && tmat.tint.some((v) => v !== 1) ? { tint: tmat.tint } : {}) } } : {}),
    ...(subs.length ? { subEmitters: { enabled: true, emitters: subs } } : {}),
    ...(collision ? { collision } : {}), ...(trigger ? { trigger } : {}),
    renderer: { renderMode: mesh ? "mesh" : renderMode === 1 ? "stretched" : renderMode === 2 ? "horizontal" : renderMode === 3 ? "vertical" : "billboard", ...(alignment ? { alignment } : {}), ...(drawn && renderMode === 0 && rnd.body.m_MaxParticleSize !== undefined ? { maxSize: r4(rnd.body.m_MaxParticleSize) } : {}), ...(drawn && rnd.body.m_SortingOrder ? { order: rnd.body.m_SortingOrder } : {}), ...(drawn && rnd.body.m_SortingFudge ? { fudge: r4(rnd.body.m_SortingFudge) } : {}), texture: sprite?.name ?? mat?.name ?? "", blend: mat?.blend ?? "alpha", ...(meshRef ? { mesh: meshRef } : {}), ...(mat?.soft && !mesh && renderMode !== 2 ? { soft: mat.soft } : {}), ...(meshRef && mat?.lit ? { lit: true, ...(mat.opaque ? { opaque: true } : {}) } : {}),
      ...(renderMode === 1 && !mesh ? { lengthScale: r4(rnd.body.m_LengthScale ?? 2), speedScale: r4(rnd.body.m_VelocityScale ?? 0), ...(rnd.body.m_CameraVelocityScale ? { cameraScale: r4(rnd.body.m_CameraVelocityScale) } : {}) } : {}) },
  };
}

/** what a nested prefab instance changes here (its m_Modifications): importing its source alone gives the source's own
 *  values, not these (Suzy 014's Wheat.prefab gives eat_fx_white its wheat material and white start colour, 2026-11-06) */
function nestedNote(piId) {
  const pi = piId ? byId.get(String(piId)) : null;
  if (!pi) return "a prefab nested in it (a missing transform): not brought over";
  const mods = pi.body.m_Modification?.m_Modifications ?? [];
  const STOP = /^(Array|data\[\d+\]|maxColor|minColor|scalar|minScalar|r|g|b|a|x|y|z|w)$/;
  const keys = [...new Set(mods.map((m) => { const out = []; for (const k of String(m.propertyPath ?? "").split(".")) { if (STOP.test(k)) break; out.push(k); } return out.join("."); }).filter((k) => k && !/^m_(LocalPosition|LocalRotation|LocalEulerAnglesHint|LocalScale|Name|RootOrder)$/.test(k)))];
  const src = pi.body.m_SourcePrefab?.guid ? guidPath(pi.body.m_SourcePrefab.guid) : null, name = src ? path.basename(src) : "its source prefab";
  return `a prefab nested in it (${name}): not brought over; import ${name} on its own${keys.length ? `, but this prefab overrides ${keys.length} of its properties (${keys.slice(0, 6).join(", ")}${keys.length > 6 ? ", …" : ""}), which that import does not have: take those values from this prefab's m_Modifications` : ""}`;
}

// the hierarchy from the root Transform down, a node per GameObject
const transforms = docs.filter((d) => d.type === "Transform");
const root = transforms.find((t) => !t.body.m_Father?.fileID);
const under = flag("--under") ?? null, at = (flag("--at") ?? "0,0,0").split(",").map(Number);
const nodes = [], goPath = new Map(), taken = new Map(); // taken: a parent's path → its children's names
(function walk(t, parentPath) {
  // a prefab placed inside this one (its Transform kept only as a stub): not brought over
  if (!t?.body?.m_GameObject) { warn(parentPath ?? "(root)", nestedNote(t?.body?.m_PrefabInstance?.fileID)); return; }
  const go = byId.get(String(t.body.m_GameObject.fileID)), given = go.body.m_Name || "GameObject";
  // a name a sibling has already: "Name (2)" (Unity's own way), as a layout's paths must tell siblings apart (the edit mode
  // would keep both from being renamed, moved or deleted, and the code could reach only the first)
  const names = taken.get(parentPath) ?? new Set(); taken.set(parentPath, names);
  let name = given;
  for (let k = 2; names.has(name); k++) name = `${given} (${k})`;
  names.add(name);
  const p = (parentPath ? parentPath + "/" : "") + name;
  if (name !== given) warn(p, `a sibling is named ${given} too: named ${name}`);
  const ps = ofGo(go, "ParticleSystem"), rnd = ofGo(go, "ParticleSystemRenderer");
  if (go.body.m_Component.some((c) => byId.get(String(c.component.fileID))?.type === "MonoBehaviour")) warn(p, "a script on it (MonoBehaviour): not brought over");
  const lp = t === root ? { x: at[0], y: at[1], z: at[2] } : t.body.m_LocalPosition, lr = t.body.m_LocalRotation, ls = t.body.m_LocalScale;
  const node = { path: p, parent: parentPath, pos: [r4(lp.x), r4(lp.y), r4(lp.z)], rot: [r4(lr.x), r4(lr.y), r4(lr.z), r4(lr.w)], scl: [r4(ls.x), r4(ls.y), r4(ls.z)] };
  if (go.body.m_IsActive === 0) node.active = false;
  if (ps) node.particles = particles(ps, rnd, p);
  goPath.set(String(go.fileId), p);
  nodes.push(node);
  for (const c of t.body.m_Children ?? []) walk(byId.get(String(c.fileID)), p);
})(root, under);
// a sub emitter's system as the kit names it: its FX object's path from the parent's (one outside the parent: dropped)
for (const n of nodes) {
  const se = n.particles?.subEmitters;
  if (!se) continue;
  se.emitters = se.emitters.flatMap((e) => {
    const p = goPath.get(e.go);
    if (p && p.startsWith(n.path + "/")) return [{ type: e.type, path: p.slice(n.path.length + 1), ...(e.inherit ? { inherit: e.inherit } : {}), ...(e.ownDuration ? { ownDuration: true } : {}), ...(e.probability !== undefined ? { probability: e.probability } : {}) }];
    warn(n.path, `a sub emitter ${p ?? e.go} not under it: not played (the kit's sub emitters are FX objects under their parent)`);
    return [];
  });
  if (!se.emitters.length) delete n.particles.subEmitters;
}

// Collision's planes: each Transform's GameObject as the kit names it (one outside the prefab: dropped)
for (const n of nodes) {
  const c = n.particles?.collision;
  if (!c?.planeTs) continue;
  const planes = c.planeTs.flatMap((tid) => {
    const p = goPath.get(String(byId.get(tid)?.body?.m_GameObject?.fileID));
    if (!p) warn(n.path, `a Collision plane ${tid} not in this prefab: not played`);
    return p ? [p] : [];
  });
  delete c.planeTs;
  const { enabled, type, ...rest } = c;
  n.particles.collision = { enabled, type, ...(planes.length ? { planes } : {}), ...rest };
}

// the Trigger module's colliders: each Collider's GameObject as the kit names it (its zones; one outside the prefab: dropped,
// set its path in the editor's Trigger module)
for (const n of nodes) {
  const tg = n.particles?.trigger;
  if (!tg?.colliderTs) continue;
  const colliders = tg.colliderTs.flatMap((cid) => {
    const p = goPath.get(String(byId.get(cid)?.body?.m_GameObject?.fileID));
    if (!p) warn(n.path, `a Trigger collider ${cid} not in this prefab: give it its scene path in the editor's Trigger module`);
    return p ? [p] : [];
  });
  delete tg.colliderTs;
  const { enabled, ...rest } = tg;
  n.particles.trigger = { enabled, colliders, ...rest };
}

// the textures: exported once, ≤ 256 px, lossy WebP (the kit's D-028 encode is ship-images.py; this is the first pass)
const texDir = flag("--textures");
const exported = [];
if (texDir) for (const m of [...materials.values(), ...sprites.values()]) {
  if (!m?.texture) continue;
  const out = path.join(texDir, m.name + ".webp");
  if (fs.existsSync(out)) continue;
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pk-tex-")), path.basename(m.texture));
  fs.writeFileSync(tmp, show(m.texture));
  execFileSync("python3", ["-c", "import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert('RGBA')\nim.thumbnail((256,256))\nim.save(sys.argv[2],'WEBP',quality=90)", tmp, out]);
  exported.push(`${out} ← ${m.texture}`);
}

const into = flag("--into");
if (into) {
  const layout = JSON.parse(fs.readFileSync(into, "utf8"));
  if (layout.nodes.some((n) => n.path === nodes[0].path)) { console.error(`unity-particles: ${nodes[0].path} is in the layout already`); process.exit(1); }
  let i = under ? layout.nodes.findIndex((n) => n.path === under) : layout.nodes.length - 1;
  if (under && i < 0) { console.error(`unity-particles: no node ${under} in the layout`); process.exit(1); }
  if (under) for (let j = i + 1; j < layout.nodes.length; j++) if (layout.nodes[j].path.startsWith(under + "/")) i = j;
  layout.nodes.splice(i + 1, 0, ...nodes);
  fs.writeFileSync(into, formatLayout(layout));
}
if (flag("--json")) fs.writeFileSync(flag("--json"), JSON.stringify(nodes, null, 1) + "\n");
console.log(`${nodes.length} node(s), ${nodes.filter((n) => n.particles).length} particle system(s): ${nodes.map((n) => n.path.split("/").pop()).join(", ")}${into ? ` → ${into}` : ""}`);
for (const e of exported) console.log(`texture ${e}`);
console.log(`provenance: ${prefab} @ ${commit} (${path.basename(repo)}), converted by kit/ship/unity-particles.mjs; materials ${[...materials.values()].filter((m) => m?.path).map((m) => path.basename(m.path)).join(", ") || "none"}; textures ${[...materials.values(), ...sprites.values()].filter((m) => m?.texture).map((m) => m.texture).join(", ") || "none"}`);
for (const w of warnings) console.log(`warning: ${w}`);
