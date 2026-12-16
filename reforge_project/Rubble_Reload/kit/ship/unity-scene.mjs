// unity-scene.mjs — what a Unity scene or prefab holds, read from Git as text (D-110 P1, D-111; D-035: read Unity to
// understand it, never port it): the hierarchy with every prefab placed in it opened (the scene's overrides applied),
// each object's world position, mesh, materials, lights, cameras, colliders, animators and scripts with their saved
// values; the scene's RenderSettings (ambient, fog, skybox); every material used (shader, colours, textures, values);
// every Animator controller's states and clips. Nothing is checked out or written in the Unity repo. Writes <out>/scene.md
// (to read: the study's source for layout, look, motion and each system's values) and <out>/scene.json (all of it).
// scene.json also keeps each object's own transform as Unity stores it (`local`: position, rotation as a quaternion x y z w,
// scale; unrounded) and each renderer's material files (`paths`, beside the names): what a converter into a layout needs.
// usage: node kit/ship/unity-scene.mjs --repo <unity repo> --ref <branch|commit> --path <.unity or .prefab in repo>
//          --out <dir> [--depth 10] [--layout <the playable's layout.json>] [--jump <u/s>] [--step <u>]
//   --depth: how many prefabs deep to open (a prefab in a prefab in a prefab…); deeper ones are named, not opened
//   --layout: the playable's own player for the walls' "low" marks (its first Player Controller's Jump speed, Step height
//     and Walk on what is drawn); --jump, --step: those numbers by hand. None: the starter's player (jump 9 u/s, step 0.45)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parseUnityYaml } from "./unity-yaml.mjs";

const argv = process.argv.slice(2), flag = (n) => { const i = argv.indexOf(n); return i < 0 ? undefined : argv[i + 1]; };
const repo = flag("--repo"), ref = flag("--ref"), file0 = flag("--path"), outDir = flag("--out"), maxDepth = +(flag("--depth") ?? 10);
if (!repo || !ref || !file0 || !outDir) { console.error("usage: node kit/ship/unity-scene.mjs --repo <repo> --ref <branch|commit> --path <.unity|.prefab> --out <dir> [--depth 10] [--layout <layout.json>] [--jump <u/s>] [--step <u>]"); process.exit(2); }
// the player the walls' "low" marks are for (Tyler 2026-12-04: the Player Controller's real jump): its jump's take-off speed
// (u/s; 0 none), its step, and whether it keeps to the ground's heights at all (without Ground a wall stops it at any height)
const mover = { jump: 9, step: 0.45, ground: true, from: "the starter's player" };
{
  const lf = flag("--layout");
  if (lf) {
    let pc = null;
    try { pc = JSON.parse(fs.readFileSync(lf, "utf8")).nodes?.flatMap((n) => (n.components ?? []).filter((c) => c.type === "PlayerController").map((c) => ({ ...c, at: n.path })))[0] ?? null; }
    catch (e) { console.error(`unity-scene: could not read --layout ${lf}: ${e.message}`); process.exit(2); }
    if (pc) Object.assign(mover, { jump: Number(pc.jump ?? 0), step: Number(pc.maxStep ?? 0.45), ground: !!pc.ground || Number(pc.jump ?? 0) > 0, from: `${pc.at}'s Player Controller in ${path.basename(lf)}` });
    else mover.from = `the starter's player (no Player Controller in ${path.basename(lf)})`;
  }
  if (flag("--jump") !== undefined) Object.assign(mover, { jump: Number(flag("--jump")), ground: true, from: "--jump" });
  if (flag("--step") !== undefined) Object.assign(mover, { step: Number(flag("--step")), ground: true, from: mover.from === "--jump" ? "--jump, --step" : `${mover.from}, --step` });
}
const allowed = (process.env.PK_UNITY_REPOS ?? "").split(":").filter(Boolean).map((p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } });
const real = fs.realpathSync(repo);
if (allowed.length && !allowed.some((a) => real === a || real.startsWith(a + path.sep))) { console.error(`unity-scene: refused: ${repo} is not one of the Unity repos the Studio lists (PK_UNITY_REPOS)`); process.exit(3); }
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { maxBuffer: 1 << 30 });
const commit = git("rev-parse", "--short=9", `${ref}^{commit}`).toString().trim();
const show = (p) => git("show", `${commit}:${p}`);
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const warnings = [];

// every asset's guid, from its .meta, once (a guid on a line of its own)
const guids = new Map();
for (const line of git("grep", "-e", "^guid: ", commit, "--", "*.meta").toString().split("\n")) {
  const m = /^[^:]+:(.+)\.meta:guid: ([0-9a-f]{32})/.exec(line);
  if (m) guids.set(m[2], m[1]);
}
const BUILTIN = /^0{16}[ef]0{15}$/;
const assetPath = (ref) => (ref && ref.guid && !BUILTIN.test(String(ref.guid)) ? guids.get(String(ref.guid)) ?? null : null);
const short = (p) => (p ? p.replace(/^.*\/Assets\//, "Assets/") : p);

const files = new Map();
function load(p) {
  if (!files.has(p)) {
    const docs = parseUnityYaml(show(p).toString());
    files.set(p, { docs, byId: new Map(docs.map((d) => [String(d.fileId), d])) });
  }
  return files.get(p);
}

// ── values ──
const quatMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const rotate = (q, v) => { const [x, y, z, w] = q, [vx, vy, vz] = v; const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz; return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; };
const euler = (q) => { const [x, y, z, w] = q; const d = (v) => r2((v * 180) / Math.PI); return [d(Math.asin(Math.max(-1, Math.min(1, 2 * (w * x - y * z))))), d(Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y))), d(Math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z)))]; };
const v3 = (o, d = 0) => [o?.x ?? d, o?.y ?? d, o?.z ?? d].map(Number);
const color = (c) => (c ? `#${[c.r, c.g, c.b].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("")}${c.a !== undefined && c.a !== 1 ? ` a${r2(c.a)}` : ""}${Math.max(c.r, c.g, c.b) > 1 ? ` (HDR ×${r2(Math.max(c.r, c.g, c.b))})` : ""}` : null);

/** an override's value onto a body: "m_LocalPosition.x", "m_Materials.Array.data[0]", "_speed" */
function setPath(body, p, value, objRef) {
  const parts = p.replace(/\.Array\.data\[(\d+)\]/g, ".$1").split(".");
  if (parts.includes("Array")) return;
  let o = body;
  for (let i = 0; i < parts.length - 1; i++) { if (o[parts[i]] == null || typeof o[parts[i]] !== "object") o[parts[i]] = /^\d+$/.test(parts[i + 1]) ? [] : {}; o = o[parts[i]]; }
  o[parts[parts.length - 1]] = objRef && objRef.fileID && String(objRef.fileID) !== "0" ? objRef : value;
}
const bodyOf = (doc, mods) => { const b = structuredClone(doc.body), list = mods?.get(String(doc.fileId)); if (list) mods.used?.add(String(doc.fileId)); for (const m of list ?? []) setPath(b, m.propertyPath, m.value, m.objectReference); return b; };

// Unity names an object inside a placed prefab by the placement's id XOR the object's own id (63 bits): an override a
// scene makes on a part of a prefab variant, or of a prefab nested in another, reaches that part through this (the
// reader dropped them: A-S6a-09). Each override map remembers which keys it used and which it passed on, so an override
// that reaches no object is reported instead of silently leaving the prefab's own value.
const overrideMaps = [];
function overrideMap() { const m = new Map(); m.used = new Set(); m.passed = []; overrideMaps.push(m); return m; }
function passOn(mods, placement) {
  const inner = overrideMap(), from = new Map();
  if (mods) for (const [k, list] of mods) {
    let id; try { id = (BigInt(k) ^ BigInt(placement)) & 0x7fffffffffffffffn; } catch { continue; }
    // the object's own id may be a negative one (Unity keeps them as signed 64-bit): its twin with the top bit set
    for (const v of [String(id), String(BigInt.asIntN(64, id | (1n << 63n)))]) { inner.set(v, list); from.set(v, k); }
  }
  mods?.passed.push({ inner, from });
  return inner;
}
const resolvedKeys = (m) => { const r = new Set(m.used); for (const { inner, from } of m.passed) for (const k of resolvedKeys(inner)) r.add(from.get(k)); return r; };

// ── meshes, materials, controllers ──
function meshName(ref) {
  if (!ref?.fileID || String(ref.fileID) === "0") return null;
  const BI = { 10202: "Cube", 10206: "Cylinder", 10207: "Sphere", 10208: "Capsule", 10209: "Plane", 10210: "Quad" };
  if (BUILTIN.test(String(ref.guid ?? ""))) return `built-in ${BI[ref.fileID] ?? ref.fileID}`;
  const p = assetPath(ref);
  if (!p) return `missing mesh ${ref.guid}`;
  let name = null;
  try { const meta = show(p + ".meta").toString(), id = String(ref.fileID); name = (new RegExp(`- first:\\s*\\n\\s*43: ${id}\\s*\\n\\s*second: (.+)`).exec(meta) ?? new RegExp(`\\n\\s*${id}: (.+)`).exec(meta))?.[1]?.trim() ?? null; } catch {}
  return `${name ?? "?"} in ${short(p)}`;
}
const materials = new Map();
function material(ref) {
  const p = assetPath(ref);
  if (!p) return ref?.fileID && String(ref.fileID) !== "0" ? `built-in material ${ref.fileID}` : null;
  if (!materials.has(p)) {
    try {
      const m = parseUnityYaml(show(p).toString()).find((d) => d.type === "Material")?.body;
      const props = (list) => Object.assign({}, ...(list ?? []).map((x) => x));
      const sp = m.m_SavedProperties ?? {};
      const tex = Object.entries(props(sp.m_TexEnvs)).filter(([, t]) => t?.m_Texture?.guid).map(([k, t]) => ({ prop: k, texture: short(assetPath(t.m_Texture)) ?? (BUILTIN.test(String(t.m_Texture.guid)) ? `built-in ${t.m_Texture.fileID}` : null), scale: v3(t.m_Scale, 1).slice(0, 2), offset: v3(t.m_Offset).slice(0, 2) })).filter((t) => t.texture);
      const shader = BUILTIN.test(String(m.m_Shader?.guid ?? "")) ? `built-in ${m.m_Shader.fileID}` : short(assetPath(m.m_Shader)) ?? `missing ${m.m_Shader?.guid}`;
      materials.set(p, { path: short(p), name: m.m_Name, shader, keywords: (Array.isArray(m.m_ValidKeywords) ? m.m_ValidKeywords.join(",") : m.m_ShaderKeywords) || null, colors: Object.fromEntries(Object.entries(props(sp.m_Colors)).map(([k, c]) => [k, color(c)])), floats: props(sp.m_Floats), textures: tex });
    } catch (e) { materials.set(p, { path: short(p), error: String(e.message).slice(0, 120) }); }
  }
  return materials.get(p).name ?? short(p);
}
/** a material's file in the repo (scene.json: the name `renderer` gives may be two files'), or null */
const matPath = (ref) => short(assetPath(ref)) ?? null;
const controllers = new Map();
function clipName(ref) {
  const p = assetPath(ref);
  if (!p) return ref?.fileID ? `built-in ${ref.fileID}` : null;
  if (/\.anim$/i.test(p)) {
    try { const a = parseUnityYaml(show(p).toString()).find((d) => d.type === "AnimationClip")?.body; const s = a?.m_AnimationClipSettings ?? {}; return `${a?.m_Name} (${r2((s.m_StopTime ?? 0) - (s.m_StartTime ?? 0))} s${s.m_LoopTime ? ", loops" : ""}) ${short(p)}`; } catch { return short(p); }
  }
  let name = null;
  try { const meta = show(p + ".meta").toString(); name = (new RegExp(`- first:\\s*\\n\\s*74: ${ref.fileID}\\s*\\n\\s*second: (.+)`).exec(meta) ?? new RegExp(`\\n\\s*${ref.fileID}: (.+)`).exec(meta))?.[1]?.trim() ?? null; } catch {}
  return `${name ?? `clip ${ref.fileID}`} in ${short(p)}`;
}
function controller(ref) {
  const p = assetPath(ref);
  if (!p) return null;
  if (!controllers.has(p)) {
    try {
      const docs = parseUnityYaml(show(p).toString());
      const params = docs.find((d) => d.type === "AnimatorController")?.body?.m_AnimatorParameters?.map((x) => `${x.m_Name} (${{ 1: "float", 3: "int", 4: "bool", 9: "trigger" }[x.m_Type] ?? x.m_Type})`) ?? [];
      const trees = new Map(docs.filter((d) => d.type === "BlendTree").map((d) => [String(d.fileId), d.body]));
      const states = docs.filter((d) => d.type === "AnimatorState").map((d) => {
        const m = d.body.m_Motion, tree = m && trees.get(String(m.fileID));
        const motion = tree ? `blend tree on ${tree.m_BlendParameter}: ${(tree.m_Childs ?? []).map((c) => `${clipName(c.m_Motion)} @${c.m_Threshold}`).join("; ")}` : clipName(m);
        return { state: d.body.m_Name, speed: d.body.m_Speed, motion };
      });
      controllers.set(p, { path: short(p), parameters: params, states });
    } catch (e) { controllers.set(p, { path: short(p), error: String(e.message).slice(0, 120) }); }
  }
  return short(p);
}

// ── components ──
const scripts = [];
function value(v, file) {
  if (v && typeof v === "object" && !Array.isArray(v) && "fileID" in v) {
    if (String(v.fileID) === "0") return null;
    const p = assetPath(v);
    if (p) return short(p);
    const d = files.get(file)?.byId.get(String(v.fileID));
    const go = d && (d.type === "GameObject" ? d : files.get(file).byId.get(String(d.body?.m_GameObject?.fileID)));
    return go ? `→ ${go.body.m_Name ?? "?"}${d.type !== "GameObject" ? ` (${d.type})` : ""}` : `→ object ${v.fileID}`;
  }
  if (Array.isArray(v)) return v.length > 8 ? [...v.slice(0, 8).map((x) => value(x, file)), `… ${v.length} in all`] : v.map((x) => value(x, file));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x, file)]));
  return v;
}
function describe(doc, file, mods, where) {
  const b = bodyOf(doc, mods);
  switch (doc.type) {
    case "MeshFilter": return { mesh: meshName(b.m_Mesh) };
    case "MeshRenderer": return { renderer: (b.m_Materials ?? []).map(material), paths: (b.m_Materials ?? []).map(matPath), ...(b.m_Enabled === 0 ? { enabled: false } : {}), ...(b.m_CastShadows === 0 ? { castShadows: false } : {}) };
    case "SkinnedMeshRenderer": return { skinned: meshName(b.m_Mesh), renderer: (b.m_Materials ?? []).map(material), paths: (b.m_Materials ?? []).map(matPath) };
    case "SpriteRenderer": return { sprite: short(assetPath(b.m_Sprite)), color: color(b.m_Color) };
    case "Light": return { light: { type: ["spot", "directional", "point", "area"][b.m_Type] ?? b.m_Type, color: color(b.m_Color), intensity: b.m_Intensity, shadows: ["none", "hard", "soft"][b.m_Shadows?.m_Type] ?? b.m_Shadows?.m_Type, shadowStrength: b.m_Shadows?.m_Strength } };
    case "Camera": return { camera: { orthographic: !!b.orthographic, size: b["orthographic size"], fov: b["field of view"], near: b["near clip plane"], far: b["far clip plane"], clear: { 1: "skybox", 2: "colour", 3: "depth", 4: "nothing" }[b.m_ClearFlags] ?? b.m_ClearFlags, background: color(b.m_BackGroundColor), depth: b.m_Depth } };
    case "Animator": return { animator: controller(b.m_Controller), ...(b.m_ApplyRootMotion ? { rootMotion: true } : {}) };
    case "Animation": return { animation: (b.m_Animations ?? []).map(clipName) };
    case "ParticleSystem": return { particles: "a Particle System (import it with kit/ship/unity-particles.mjs)" };
    case "BoxCollider": return { box: { size: v3(b.m_Size).map(r2), center: v3(b.m_Center).map(r2), trigger: !!b.m_IsTrigger } };
    case "SphereCollider": return { sphere: { radius: b.m_Radius, center: v3(b.m_Center).map(r2), trigger: !!b.m_IsTrigger } };
    case "CapsuleCollider": return { capsule: { radius: b.m_Radius, height: b.m_Height, direction: Number(b.m_Direction ?? 1), center: v3(b.m_Center).map(r2), trigger: !!b.m_IsTrigger } };
    // the kit's Mesh Collider (a zone `type: "mesh"`, `convex`): its shape is the object's own meshes, so the mesh named
    // here is only a check (a collider mesh other than the object's, a simplified one, is said so in scene.md)
    case "MeshCollider": return { meshCollider: { mesh: meshName(b.m_Mesh), convex: !!b.m_Convex, trigger: !!b.m_IsTrigger, ...(b.m_Enabled === 0 ? { enabled: false } : {}) } };
    case "AudioSource": return { audio: { clip: short(assetPath(b.m_audioClip)), volume: b.m_Volume, loop: !!b.Loop } };
    case "MonoBehaviour": {
      const sp = assetPath(b.m_Script), cls = sp ? path.basename(sp).replace(/\.cs$/, "") : `script ${b.m_Script?.guid ?? "?"}`;
      const fields = Object.fromEntries(Object.entries(b).filter(([k]) => !/^m_(ObjectHideFlags|CorrespondingSourceObject|PrefabInstance|PrefabAsset|GameObject|Enabled|EditorHideFlags|Script|Name|EditorClassIdentifier)$/.test(k)).map(([k, v]) => [k, value(v, file)]));
      if (/^(UnityEngine|TMPro)\b/.test(cls) || /^(Image|Text|CanvasScaler|GraphicRaycaster|EventSystem|StandaloneInputModule|TextMeshProUGUI|RectMask2D|Button|LayoutElement|ContentSizeFitter)$/.test(cls)) return { ui: cls };
      scripts.push({ class: cls, script: short(sp), on: where, fields });
      return { script: cls };
    }
    default: return null;
  }
}

// ── the hierarchy ──
const TRS = (p, q, s) => ({ p, q, s });
const compose = (parent, local) => ({ p: parent.p.map((v, i) => v + rotate(parent.q, local.p.map((x, j) => x * parent.s[j]))[i]), q: quatMul(parent.q, local.q), s: parent.s.map((v, i) => v * local.s[i]) });
const ID = TRS([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]);
const counts = { objects: 0, prefabs: 0, notOpened: 0 };

function walk(file, t, parentPath, parentW, depth, mods, bySrc, ctx = "0") {
  const { byId } = load(file);
  const tb = bodyOf(t, mods);
  const goDoc = byId.get(String(tb.m_GameObject?.fileID));
  if (!goDoc) return null;
  const gb = bodyOf(goDoc, mods);
  const name = gb.m_Name || "GameObject", p = (parentPath ? parentPath + "/" : "") + name;
  const local = TRS(v3(tb.m_LocalPosition), [tb.m_LocalRotation?.x ?? 0, tb.m_LocalRotation?.y ?? 0, tb.m_LocalRotation?.z ?? 0, tb.m_LocalRotation?.w ?? 1].map(Number), v3(tb.m_LocalScale, 1));
  const w = compose(parentW, local);
  const node = { name, path: p, pos: w.p.map(r2), rot: euler(w.q), scale: w.s.map(r3), local: { pos: local.p, rot: local.q, scale: local.s }, ...(gb.m_IsActive === 0 ? { active: false } : {}), ...(Number(gb.m_Layer) ? { layer: Number(gb.m_Layer) } : {}), comps: [], children: [] };
  counts.objects++;
  bySrc?.set(String(t.fileId), node); bySrc?.set(String(goDoc.fileId), node);
  for (const c of gb.m_Component ?? []) { const d = byId.get(String(c.component?.fileID)); if (d && d.type !== "Transform" && d.type !== "RectTransform") { const x = describe(d, file, mods, p); if (x) node.comps.push(x); } }
  node._w = w;
  for (const c of tb.m_Children ?? []) {
    const d = byId.get(String(c.fileID));
    if (!d) continue;
    if (d.body.m_PrefabInstance && !d.body.m_GameObject) { const inst = byId.get(String(d.body.m_PrefabInstance.fileID)); if (inst && !done.has(`${ctx}|${file}|${inst.fileId}`)) node.children.push(...instance(file, inst, p, w, depth, ctx, mods && passOn(mods, inst.fileId))); }
    else { const n = walk(file, d, p, w, depth, mods, bySrc, ctx); if (n) node.children.push(n); }
  }
  // prefabs placed under this object whose parent's child list does not name them
  for (const inst of load(file).docs.filter((d) => d.type === "PrefabInstance" && String(d.body.m_Modification?.m_TransformParent?.fileID) === String(t.fileId) && !done.has(`${ctx}|${file}|${d.fileId}`))) node.children.push(...instance(file, inst, p, w, depth, ctx, mods && passOn(mods, inst.fileId)));
  return node;
}

const done = new Set();
// each placement of a prefab opens its own copy: `ctx` names the placement being opened, so a prefab placed 98 times
// with a prefab inside it opens that inner prefab 98 times (the done-set was per file: 002's stones lost their models)
let placements = 0;
function instance(file, inst, parentPath, parentW, depth, ctx = "0", around = null) {
  done.add(`${ctx}|${file}|${inst.fileId}`);
  const inner = String(++placements);
  counts.prefabs++;
  const src = assetPath(inst.body.m_SourcePrefab);
  const mods = overrideMap();
  for (const m of inst.body.m_Modification?.m_Modifications ?? []) { const k = String(m.target?.fileID); if (!mods.has(k)) mods.set(k, []); mods.get(k).push(m); }
  // the overrides of the placements around this one come after its own, so the outermost wins, as in Unity
  if (around) { for (const [k, list] of around) { if (!mods.has(k)) mods.set(k, []); mods.get(k).push(...list); } around.passed.push({ inner: mods, from: new Map([...around.keys()].map((k) => [k, k])) }); }
  const nameMod = [...mods.values()].flat().find((m) => m.propertyPath === "m_Name")?.value;
  if (!src || depth >= maxDepth) {
    counts.notOpened++;
    if (!src) counts.missing = (counts.missing ?? 0) + 1;
    const pos = ["x", "y", "z"].map((a) => Number([...mods.values()].flat().find((m) => m.propertyPath === `m_LocalPosition.${a}`)?.value ?? 0));
    return [{ name: `${nameMod ?? path.basename(src ?? "?", ".prefab")}`, path: `${parentPath ? parentPath + "/" : ""}${nameMod ?? "?"}`, pos: compose(parentW, TRS(pos, [0, 0, 0, 1], [1, 1, 1])).p.map(r2), prefab: short(src) ?? `missing prefab ${inst.body.m_SourcePrefab?.guid}`, note: src ? `deeper than --depth ${maxDepth}: not opened` : "prefab not found", comps: [], children: [] }];
  }
  // a model file placed as it is (an FBX dragged into the scene): its mesh, where the scene puts it and the materials it
  // overrides; the model's own parts are inside the FBX (fbx2glb reads them), not in text
  if (/\.(fbx|obj|blend|dae|3ds|max)$/i.test(src)) {
    // the overrides on the model's own parts are read here, the model not being opened: they count as reached
    for (const k of mods.keys()) mods.used.add(k);
    const all = [...mods.values()].flat(), num = (p, d) => Number(all.find((x) => x.propertyPath === p)?.value ?? d);
    const local = TRS(["x", "y", "z"].map((a) => num(`m_LocalPosition.${a}`, 0)), ["x", "y", "z", "w"].map((a) => num(`m_LocalRotation.${a}`, a === "w" ? 1 : 0)), ["x", "y", "z"].map((a) => num(`m_LocalScale.${a}`, 1)));
    const w = compose(parentW, local), name = nameMod ?? path.basename(src).replace(/\.[^.]+$/, "");
    const matRefs = all.filter((x) => /^m_Materials\.Array\.data\[\d+\]$/.test(x.propertyPath)), mats = matRefs.map((x) => material(x.objectReference));
    counts.objects++;
    return [{ name, path: `${parentPath ? parentPath + "/" : ""}${name}`, pos: w.p.map(r2), rot: euler(w.q), scale: w.s.map(r3), local: { pos: local.p, rot: local.q, scale: local.s }, comps: [{ mesh: `model ${short(src)}` }, ...(mats.length ? [{ renderer: mats, paths: matRefs.map((x) => matPath(x.objectReference)) }] : [])], children: [], _w: w }];
  }
  const { docs } = load(src);
  const bySrc = new Map();
  let roots = docs.filter((d) => (d.type === "Transform" || d.type === "RectTransform") && d.body.m_GameObject && !(d.body.m_Father?.fileID && String(d.body.m_Father.fileID) !== "0"));
  let nodes;
  if (roots.length) nodes = roots.map((r) => walk(src, r, parentPath, parentW, depth + 1, mods, bySrc, inner)).filter(Boolean);
  else {
    // a prefab variant: its root is a prefab instance of the base; the outer overrides on the root's position and name kept
    nodes = docs.filter((d) => d.type === "PrefabInstance" && String(d.body.m_Modification?.m_TransformParent?.fileID ?? "0") === "0").flatMap((d) => instance(src, d, parentPath, parentW, depth + 1, inner, passOn(mods, d.fileId)));
    if (nameMod && nodes[0]) nodes[0].name = nameMod;
  }
  for (const n of nodes) { n.prefab = short(src); }
  // objects the scene adds under the prefab's parts (their parent a stripped stand-in for a part of this prefab)
  const { byId, docs: outer } = load(file);
  const stand = new Map(outer.filter((d) => d.body.m_PrefabInstance && String(d.body.m_PrefabInstance.fileID) === String(inst.fileId)).map((d) => [String(d.fileId), String(d.body.m_CorrespondingSourceObject?.fileID)]));
  for (const d of outer) {
    // components the scene adds to the prefab's objects (m_AddedComponents: hung on a stripped stand-in GameObject)
    if (d.type !== "Transform" && d.type !== "RectTransform" && d.type !== "GameObject" && !d.body.m_PrefabInstance?.fileID && stand.has(String(d.body.m_GameObject?.fileID))) {
      const host = bySrc.get(stand.get(String(d.body.m_GameObject.fileID)));
      if (host) { const x = describe(d, file, null, host.path); if (x) host.comps.push(x); }
    }
    if ((d.type === "Transform" || d.type === "RectTransform") && d.body.m_GameObject && stand.has(String(d.body.m_Father?.fileID))) {
      const host = bySrc.get(stand.get(String(d.body.m_Father.fileID)));
      if (host) { const n = walk(file, d, host.path, host._w, depth, null, null, ctx); if (n) host.children.push(n); }
    }
    if (d.type === "PrefabInstance" && stand.has(String(d.body.m_Modification?.m_TransformParent?.fileID)) && !done.has(`${ctx}|${file}|${d.fileId}`)) {
      const host = bySrc.get(stand.get(String(d.body.m_Modification.m_TransformParent.fileID)));
      if (host) host.children.push(...instance(file, d, host.path, host._w, depth, ctx));
    }
  }
  void byId;
  return nodes;
}

const { docs } = load(file0);
const tree = [];
for (const t of docs.filter((d) => (d.type === "Transform" || d.type === "RectTransform") && d.body.m_GameObject && !(d.body.m_Father?.fileID && String(d.body.m_Father.fileID) !== "0"))) { const n = walk(file0, t, "", ID, 0, null, null); if (n) tree.push(n); }
for (const inst of docs.filter((d) => d.type === "PrefabInstance" && String(d.body.m_Modification?.m_TransformParent?.fileID ?? "0") === "0" && !done.has(`0|${file0}|${d.fileId}`))) tree.push(...instance(file0, inst, "", ID, 0, "0"));
const rs = docs.find((d) => d.type === "RenderSettings")?.body;
const render = rs ? {
  ambient: { mode: { 0: "skybox", 1: "gradient (trilight)", 3: "colour (flat)", 4: "custom" }[rs.m_AmbientMode] ?? rs.m_AmbientMode, sky: color(rs.m_AmbientSkyColor), equator: color(rs.m_AmbientEquatorColor), ground: color(rs.m_AmbientGroundColor), intensity: rs.m_AmbientIntensity },
  fog: rs.m_Fog ? { colour: color(rs.m_FogColor), mode: { 1: "linear", 2: "exp", 3: "exp2" }[rs.m_FogMode], density: rs.m_FogDensity, start: rs.m_LinearFogStart, end: rs.m_LinearFogEnd } : "off",
  skybox: BUILTIN.test(String(rs.m_SkyboxMaterial?.guid ?? "")) ? `built-in ${rs.m_SkyboxMaterial.fileID}` : short(assetPath(rs.m_SkyboxMaterial)),
  reflectionIntensity: rs.m_ReflectionIntensity, subtractiveShadow: color(rs.m_SubtractiveShadowColor),
} : null;

// the scene's own overrides that reached no object (a prefab not opened, a structure the reader does not resolve): the
// values there may be the prefab's, not the scene's
{
  const top = overrideMaps.filter((m) => !overrideMaps.some((o) => o.passed.some((x) => x.inner === m)));
  let missed = 0; const examples = [];
  const EDITOR_ONLY = /^(m_LocalEulerAnglesHint|m_RootOrder|m_ConstrainProportionsScale)/;
  for (const m of top) { const r = resolvedKeys(m); for (const [k, list] of m) if (!r.has(k)) { const real = list.filter((x) => !EDITOR_ONLY.test(String(x.propertyPath))); missed += real.length; if (real.length && examples.length < 5) examples.push(`${real[0].propertyPath} on object ${k}`); } }
  if (missed) warnings.push(`${missed} scene override(s) did not reach an object (a prefab not opened, or a structure this reader does not resolve): there the prefab's own values are shown, e.g. ${examples.join("; ")}`);
}

// ── output ──
// each box and capsule collider's heights in the world (y0, y1: its bottom and top as it stands, turned or not, as the
// kit's walls keep them, systems/zones.ts): a low wall is jumped over in the kit (Tyler 2026-12-04), so scene.md says so
const heightsOf = (n) => {
  const w = n._w; if (!w) return;
  const up = (v) => rotate(w.q, v)[1];
  for (const c of n.comps) {
    if (c.box) {
      const cy = w.p[1] + up(c.box.center.map((v, i) => v * w.s[i]));
      const ey = [0, 1, 2].reduce((e, i) => e + Math.abs(up([0, 1, 2].map((j) => (j === i ? 1 : 0)))) * Math.abs(c.box.size[i] * w.s[i]) / 2, 0);
      c.box.y = [r2(cy - ey), r2(cy + ey)];
    } else if (c.capsule) {
      const d = c.capsule.direction ?? 1, sc = w.s.map(Math.abs), r = (c.capsule.radius ?? 0.5) * Math.max(...sc.filter((_, i) => i !== d));
      const half = Math.max(0, ((c.capsule.height ?? 2) / 2) * sc[d] - r), cy = w.p[1] + up((c.capsule.center ?? [0, 0, 0]).map((v, i) => v * w.s[i]));
      const ey = Math.abs(up([0, 1, 2].map((i) => (i === d ? 1 : 0)))) * half + r;
      c.capsule.y = [r2(cy - ey), r2(cy + ey)];
    }
  }
  n.children.forEach(heightsOf);
};
tree.forEach(heightsOf);
const strip = (n) => { delete n._w; n.children.forEach(strip); return n; };
tree.forEach(strip);
const live = (n) => n.comps.length > 0 || n.prefab || n.children.some(live);
const md = [`# ${path.basename(file0)} @ ${commit}`, "", `Read from \`${path.basename(real)}\` ${ref} @ ${commit}, \`${short(file0)}\`, by kit/ship/unity-scene.mjs (prefabs opened ${maxDepth} deep). Positions are world positions in Unity's axes (x right, y up, z forward), rounded to 0.01.`, "",
  `${counts.objects} objects, ${counts.prefabs} prefabs placed${counts.notOpened ? ` (${counts.notOpened} not opened${counts.missing ? `: ${counts.missing} missing from the branch` : ""})` : ""}, ${materials.size} materials, ${controllers.size} animator controllers, ${scripts.length} scripts.`, ""];
if (warnings.length) md.push("## Warnings", "", ...warnings.map((w) => `- ${w}`), "");
if (render) md.push("## Render settings", "", `- Ambient: ${render.ambient.mode}; sky ${render.ambient.sky}, equator ${render.ambient.equator}, ground ${render.ambient.ground}, intensity ${render.ambient.intensity}`, `- Fog: ${typeof render.fog === "string" ? render.fog : `${render.fog.mode} ${render.fog.colour}, density ${render.fog.density}, ${render.fog.start}–${render.fog.end}`}`, `- Skybox: ${render.skybox}; reflection intensity ${render.reflectionIntensity}`, "");
const lights = [], cams = [];
const visit = (n, f) => { f(n); n.children.forEach((c) => visit(c, f)); };
tree.forEach((t) => visit(t, (n) => { for (const c of n.comps) { if (c.light) lights.push({ n, c }); if (c.camera) cams.push({ n, c }); } }));
md.push("## Lights", "", ...(lights.length ? lights.map(({ n, c }) => `- ${n.path}: ${c.light.type}, ${c.light.color}, intensity ${c.light.intensity}, shadows ${c.light.shadows}${c.light.shadowStrength !== undefined ? ` (strength ${c.light.shadowStrength})` : ""}, rotation ${n.rot.join(", ")}${n.active === false ? " (inactive)" : ""}`) : ["- none in the scene (check the prefabs not opened)"]), "");
md.push("## Cameras", "", ...(cams.length ? cams.map(({ n, c }) => `- ${n.path}: ${c.camera.orthographic ? `orthographic, size ${c.camera.size}` : `perspective, fov ${c.camera.fov}`}, at ${n.pos.join(", ")}, rotation ${n.rot.join(", ")}, clear ${c.camera.clear} ${c.camera.background ?? ""}${n.active === false ? " (inactive)" : ""}`) : ["- none"]), "");
let meshOf = null; // the MeshFilter's mesh of the object being printed (a Mesh Collider names its mesh only when it differs)
let onWall = false; // the object being printed is on the Wall layer (6): its box and capsule colliders' heights are shown
/** a wall's heights, and what the kit's player (`mover`) does at it: a wall up to its step over the floor stepped over; one
 * up to its jump's height plus a step (the step over its feet at the top of the jump: Ground's gravity 30, v²/2g) cleared
 * by a jump; neither when it does not keep to the ground (no Ground: a wall stops it at any height) */
const GRAVITY = 30, r2b = (v) => Math.round(v * 100) / 100;
const WALL_STEP = mover.ground ? mover.step : 0, JUMP_UP = mover.ground && mover.jump > 0 ? r2b(mover.jump ** 2 / (2 * GRAVITY)) : 0;
const WALL_JUMP = JUMP_UP > 0 ? r2b(JUMP_UP + WALL_STEP) : 0;
const heightText = (y, notWall = false) => {
  if (!onWall || !y || notWall) return "";
  // (how high it stands over the floor: 0, or its bottom when it stands higher; a wall sunk below the floor counts from 0)
  const h = r2(y[1] - Math.max(y[0], 0));
  return ` · y ${y[0]}–${y[1]}${!mover.ground ? "" : h <= WALL_STEP ? ` (low, ${h} u: stepped over)` : h <= WALL_JUMP ? ` (low, ${h} u: a jump clears it)` : ""}`;
};
const compText = (c) => c.mesh ? `mesh ${c.mesh}` : c.skinned ? `skinned ${c.skinned} [${c.renderer.join(", ")}]` : c.renderer ? `materials [${c.renderer.join(", ")}]${c.enabled === false ? " (off)" : ""}` : c.sprite ? `sprite ${c.sprite}` : c.light ? `light ${c.light.type}` : c.camera ? "camera" : c.animator ? `animator ${c.animator}` : c.animation ? `animation ${c.animation.join(", ")}` : c.particles ? "particle system" : c.box ? `box collider ${c.box.size.join("×")}${c.box.trigger ? " trigger" : ""}${heightText(c.box.y)}` : c.sphere ? `sphere collider r ${c.sphere.radius}${c.sphere.trigger ? " trigger" : ""}` : c.capsule ? `capsule collider r ${c.capsule.radius} h ${c.capsule.height}${c.capsule.direction !== 1 ? ` along ${"xyz"[c.capsule.direction] ?? c.capsule.direction}` : ""}${c.capsule.trigger ? " trigger" : ""}${heightText(c.capsule.y, c.capsule.trigger)}` : c.meshCollider ? `mesh collider${c.meshCollider.convex ? " convex" : ""}${c.meshCollider.trigger ? " trigger" : ""}${c.meshCollider.enabled === false ? " (off)" : ""}${c.meshCollider.mesh && c.meshCollider.mesh !== meshOf ? ` (its mesh ${c.meshCollider.mesh}, not the object's)` : ""}` : c.audio ? `audio ${c.audio.clip}` : c.script ? `script ${c.script}` : c.ui ? c.ui : JSON.stringify(c);
md.push("## Hierarchy", "", "Each line: name · world position · rotation and scale when not 0 / 1 · its layer when not 0 (the kit's walls are on layer 6, Wall) · what it has. A Unity collider is the kit's zone of the same type on that object: box, sphere, capsule, mesh (`type: \"mesh\"`, `convex` when it says convex). " + `On layer 6 a box or capsule collider (not a trigger capsule) shows its heights in the world, \`y bottom–top\`, and "low" when the kit's player passes it, by its height over the floor (0, or its bottom when higher). The player: ${mover.from}, ${!mover.ground ? "which does not walk on what is drawn (no Ground): every wall stops it at any height, so none is marked" : `step ${WALL_STEP} u, ${JUMP_UP > 0 ? `jump ${mover.jump} u/s (${JUMP_UP} u up)` : "no jump"}: no taller than ${WALL_STEP} u, stepped over${JUMP_UP > 0 ? `; up to ${WALL_JUMP} u, a jump clears it` : ""}`} (--layout reads the playable's own Player Controller; --jump, --step set them). A wall meant to keep the player in needs a taller collider (an invisible one over a low wall, as Unity's).` + " A branch with nothing but empty objects (a rig's bones) is folded.", "");
const line = (n, d) => {
  if (!live(n)) { let k = 0; visit(n, () => k++); md.push(`${"  ".repeat(d)}- ${n.name} … ${k} empty object${k > 1 ? "s" : ""}`); return; }
  const rot = n.rot?.some((v) => Math.abs(v) > 0.05) ? ` rot ${n.rot.join(",")}` : "", sc = n.scale?.some((v) => Math.abs(v - 1) > 0.001) ? ` scale ${n.scale.join(",")}` : "";
  meshOf = n.comps.find((c) => c.mesh)?.mesh ?? null; onWall = n.layer === 6;
  md.push(`${"  ".repeat(d)}- **${n.name}** · ${n.pos.join(", ")}${rot}${sc}${n.active === false ? " · inactive" : ""}${n.layer ? ` · layer ${n.layer}` : ""}${n.prefab ? ` · prefab ${path.basename(n.prefab)}` : ""}${n.note ? ` (${n.note})` : ""}${n.comps.length ? ` · ${n.comps.map(compText).join(" · ")}` : ""}`);
  n.children.forEach((c) => line(c, d + 1));
};
tree.forEach((t) => line(t, 0));
md.push("", "## Materials", "");
for (const m of materials.values()) {
  if (m.error) { md.push(`- ${m.path}: could not read (${m.error})`); continue; }
  md.push(`- **${m.name}** (${m.path}) · shader ${m.shader}${m.keywords ? ` · keywords ${m.keywords}` : ""}`);
  const cols = Object.entries(m.colors).filter(([, c]) => c);
  if (cols.length) md.push(`  - colours: ${cols.map(([k, c]) => `${k} ${c}`).join(", ")}`);
  for (const t of m.textures) md.push(`  - ${t.prop}: ${t.texture}${t.scale.join() !== "1,1" ? ` tiling ${t.scale.join("×")}` : ""}${t.offset.join() !== "0,0" ? ` offset ${t.offset.join(",")}` : ""}`);
  const fl = Object.entries(m.floats).filter(([k]) => !/^(_SrcBlend|_DstBlend|_ZWrite|_Cull|_QueueOffset|_ReceiveShadows|_SpecularHighlights|_EnvironmentReflections|_GlossyReflections|_Mode|_UVSec|_DstBlendAlpha|_SrcBlendAlpha|_AlphaToMask|_BlendOp|_XRMotionVectorsPass|_AddPrecomputedVelocity)$/.test(k));
  if (fl.length) md.push(`  - values: ${fl.map(([k, v]) => `${k} ${r3(Number(v))}`).join(", ")}`);
}
md.push("", "## Animator controllers", "");
for (const c of controllers.values()) {
  if (c.error) { md.push(`- ${c.path}: could not read (${c.error})`); continue; }
  md.push(`- **${path.basename(c.path)}** (${c.path})${c.parameters.length ? ` · parameters ${c.parameters.join(", ")}` : ""}`);
  for (const s of c.states) md.push(`  - ${s.state}${s.speed !== undefined && s.speed !== 1 ? ` (speed ${s.speed})` : ""}: ${s.motion ?? "no motion"}`);
}
md.push("", "## Scripts and their saved values", "", "The values each script's object holds in this scene (a field a prefab sets and the scene overrides shows the scene's value). Read the class in the branch for what each does.", "");
const fmt = (v) => (v === null ? "none" : typeof v === "object" ? JSON.stringify(v) : String(v));
for (const s of scripts) {
  md.push(`- **${s.class}** on ${s.on}${s.script ? ` (${s.script})` : ""}`);
  for (const [k, v] of Object.entries(s.fields)) md.push(`  - ${k}: ${fmt(v).slice(0, 300)}`);
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "scene.md"), md.join("\n") + "\n");
fs.writeFileSync(path.join(outDir, "scene.json"), JSON.stringify({ repo: path.basename(real), ref, commit, path: file0, render, tree, materials: [...materials.values()], controllers: [...controllers.values()], scripts, warnings }, null, 1));
console.log(`${path.join(outDir, "scene.md")}: ${counts.objects} objects, ${counts.prefabs} prefabs placed${counts.notOpened ? ` (${counts.notOpened} not opened)` : ""}, ${materials.size} materials, ${controllers.size} animator controllers, ${scripts.length} scripts, ${lights.length} lights, ${cams.length} cameras`);
console.log(`provenance: ${file0} @ ${commit} (${path.basename(real)}), read by kit/ship/unity-scene.mjs`);
for (const w of warnings) console.log(`warning: ${w}`);
