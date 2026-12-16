// glb-check.mjs — a glb read and checked (D-088): the Khronos glTF validator's report and what the file holds (node
// names, meshes, triangles, materials, skins, clips, bounds). Used by validate-glb.mjs (the CLI, before and after a
// conversion) and by the edit mode's import (build/assets-edit.mjs, H3: Will 2026-11-16, "Add the automatic check at
// import"): importVerdict says whether an imported model is refused (the validator's errors, or unreadable) and what
// makes it odd for a playable (large, heavy, a size off by a unit; a glb without materials is usual: the kit gives them from materials.json), said without refusing it; the
// validator's warnings stay in the CLI's report.
import fs from "node:fs";
import path from "node:path";
import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

let validator;
const loadValidator = async () => { if (validator === undefined) { try { validator = (await import("gltf-validator")).default; } catch { validator = null; } } return validator; };

/** the Khronos validator's report, or a note that it is not installed */
export async function validateGlb(f) {
  const v = await loadValidator();
  if (!v) return { validator: "none", note: "gltf-validator is not installed (yarn --cwd kit install): only gltf-transform's read below checked the file" };
  const bytes = new Uint8Array(fs.readFileSync(f));
  let r;
  try { r = await v.validateBytes(bytes, { uri: path.basename(f), maxIssues: 200, externalResourceFunction: () => Promise.reject(new Error("external resources are not allowed in a playable glb")) }); }
  catch (e) { return { validator: `gltf-validator ${v.version()}`, errors: 1, warnings: 0, infos: 0, hints: 0, messages: [{ severity: "error", code: "UNREADABLE", message: String(e?.message ?? e).slice(0, 200), pointer: null }], generator: null }; }
  const msgs = r.issues.messages.map((m) => ({ severity: ["error", "warning", "info", "hint"][m.severity] ?? String(m.severity), code: m.code, message: m.message, pointer: m.pointer ?? null }));
  return { validator: `gltf-validator ${v.version()}`, errors: r.issues.numErrors, warnings: r.issues.numWarnings, infos: r.issues.numInfos, hints: r.issues.numHints, messages: msgs, generator: r.info?.generator ?? null };
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const r4 = (v) => Math.round(v * 1e4) / 1e4;
/** what the file holds, or why it cannot be read */
export async function inspectGlb(f) {
  await MeshoptDecoder.ready;
  let doc;
  try { doc = await io.read(f); } catch (e) { return { readError: String(e.message ?? e) }; }
  const g = doc.getRoot();
  const names = {};
  for (const n of g.listNodes()) { const k = n.getName() || "(unnamed)"; names[k] = (names[k] ?? 0) + 1; }
  let triangles = 0;
  for (const m of g.listMeshes()) for (const p of m.listPrimitives()) {
    if (p.getMode() !== 4) continue;
    const idx = p.getIndices(), pos = p.getAttribute("POSITION");
    triangles += Math.floor((idx ? idx.getCount() : pos ? pos.getCount() : 0) / 3);
  }
  const clips = {};
  for (const a of g.listAnimations()) {
    let len = 0;
    for (const s of a.listSamplers()) { const inp = s.getInput(); if (inp) len = Math.max(len, inp.getMax([])[0] ?? 0); }
    clips[a.getName() || "(unnamed)"] = { seconds: r4(len), channels: a.listChannels().length };
  }
  const box = (b) => ({ min: b.min.map(r4), max: b.max.map(r4), size: b.max.map((v, i) => r4(v - b.min[i])) });
  const scene = g.getDefaultScene() ?? g.listScenes()[0];
  const meshBounds = {}, seen = {};
  for (const n of g.listNodes()) {
    if (!n.getMesh()) continue;
    const base = n.getName() || "(unnamed)"; seen[base] = (seen[base] ?? 0) + 1;
    meshBounds[seen[base] > 1 ? `${base}#${seen[base]}` : base] = box(getBounds(n));
  }
  return {
    bytes: fs.statSync(f).size, extensions: g.listExtensionsUsed().map((e) => e.extensionName),
    nodes: g.listNodes().length, meshes: g.listMeshes().length, triangles, skins: g.listSkins().length,
    materials: g.listMaterials().length, textures: g.listTextures().length,
    sceneBounds: scene ? box(getBounds(scene)) : null, names, clips, meshBounds,
  };
}

/** both: { validation, contents } */
export async function checkGlbFile(f) { return { validation: await validateGlb(f), contents: await inspectGlb(f) }; }

/** what is odd for a playable (D-051: the whole build < 3 MB; a phone's draw budget) */
export const ODD = { bytes: 1_000_000, triangles: 30_000, largest: 100, smallest: 0.05 };
const num = (v) => (v >= 10 ? String(Math.round(v)) : String(Math.round(v * 100) / 100));
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

/** an import's verdict: refuse (why) or null, the flags to say, a one-line summary */
export function importVerdict({ validation: v, contents: c }) {
  if (c.readError || (v.validator !== "none" && v.errors > 0)) {
    const first = v.messages?.find((m) => m.severity === "error");
    const why = first ? `${first.code}: ${first.message}` : c.readError;
    return { refuse: `not a valid model file (${v.errors ? `${plural(v.errors, "error")}; ` : ""}${String(why ?? "unreadable").slice(0, 160)})`, flags: [], summary: "" };
  }
  const size = c.sceneBounds?.size ?? [0, 0, 0], largest = Math.max(...size), flags = [];
  if (c.bytes > ODD.bytes) flags.push(`${(c.bytes / 1e6).toFixed(1)} MB: large for a playable (the whole build stays under 3 MB)`);
  if (c.triangles > ODD.triangles) flags.push(`${plural(c.triangles, "triangle")}: heavy for a phone`);
  if (largest > ODD.largest) flags.push(`${num(largest)} m across: made in centimetres? (scale it down)`);
  else if (c.meshes && largest < ODD.smallest) flags.push(`${num(largest)} m across: too small to see? (scale it up)`);
  // the validator's warnings are left to validate-glb's report: common ones are harmless here (a skinned mesh not at the
  // root, on most characters) and would only worry the person importing
  const clips = Object.keys(c.clips ?? {}).length;
  const summary = `${plural(c.meshes, "mesh", "meshes")}, ${plural(c.triangles, "triangle")}${c.materials ? `, ${plural(c.materials, "material")}` : ""}${c.skins ? ", a skeleton" : ""}${clips ? `, ${plural(clips, "clip")}` : ""}; ${size.map(num).join(" × ")} m`;
  return { refuse: null, flags, summary };
}
