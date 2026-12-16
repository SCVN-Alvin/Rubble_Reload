// Kit. Dev only: a glb file's animation clips read straight from it (its JSON chunk and its binary buffer), as clips of
// the editor's own (.anim, scene/keyclips.ts) to edit: Unity's "extract the animation clips" of an imported model. Each
// channel of a bone becomes Position / Rotation (degrees, unwrapped, as Babylon reads a turn) / Scale per axis, its keys
// as the glb has them (straight between them), the ones a straight line already passes through left out: the same keys
// the Animation window's Editable copy makes from the loaded model (editor.ts, modelClipKeys). A track's path is the
// bone's below the character's object: its glb node path from the scene's top-level node (World places a model's bones
// so: "Customer/Armature/Hips" for the object "Customer").
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { KeyClip, KeyProp, KeyTrack } from "../scene/keyclips";

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const unwrap = (ref: number, v: number) => { let d = (v - ref) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return ref + d; };
/** the keys a straight line between those kept passes through (within eps) left out; the first and the last kept */
function reduce(k: [number, number][], eps: number): [number, number][] {
  if (k.length <= 2) return k;
  const out: [number, number][] = [k[0]]; let a = 0;
  for (let i = 1; i < k.length - 1; i++) {
    const n = k[i + 1];
    const fits = (j: number) => { const s0 = (k[j][0] - k[a][0]) / Math.max(1e-9, n[0] - k[a][0]); return Math.abs(k[a][1] + (n[1] - k[a][1]) * s0 - k[j][1]) <= eps; };
    let ok = true; for (let j = a + 1; j <= i && ok; j++) ok = fits(j);
    if (!ok) { out.push(k[i]); a = i; }
  }
  out.push(k[k.length - 1]);
  return out;
}

type Accessor = { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean };
type Gltf = {
  nodes?: { name?: string; children?: number[] }[];
  animations?: { name?: string; channels: { sampler: number; target: { node?: number; path: string } }[]; samplers: { input: number; output: number; interpolation?: string }[] }[];
  accessors?: Accessor[]; bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
};

/** the clips of a glb file (its name for each, from the file's animations); a clip whose keys cannot be read is left out
 * and named in `skipped` (a sparse or compressed accessor) */
export function clipsOfGlb(buf: ArrayBuffer): { clips: (KeyClip & { seconds: number })[]; skipped: string[] } {
  const dv = new DataView(buf), out: (KeyClip & { seconds: number })[] = [], skipped: string[] = [];
  if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(16, true) !== 0x4e4f534a) return { clips: out, skipped };
  const jsonLen = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen))) as Gltf;
  // the binary chunk (BIN) after the JSON one
  const binAt = 20 + jsonLen, bin = binAt + 8 <= buf.byteLength && dv.getUint32(binAt + 4, true) === 0x004e4942 ? binAt + 8 : -1;
  const nodes = json.nodes ?? [], up = new Map<number, number>();
  nodes.forEach((n, i) => (n.children ?? []).forEach((c) => up.set(c, i)));
  const pathOf = (i: number) => { const names: string[] = []; for (let p: number | undefined = i; p !== undefined; p = up.get(p)) names.unshift(nodes[p].name ?? `node${p}`); return names.join("/"); };
  const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const read = (ai: number): number[][] | null => {
    const a = json.accessors?.[ai], bv = a?.bufferView !== undefined ? json.bufferViews?.[a.bufferView] : undefined;
    if (!a || !bv || bin < 0 || (a as { sparse?: unknown }).sparse) return null;
    const n = SIZE[a.type] ?? 1, comp: Record<number, [number, (o: number) => number, number]> = {
      5126: [4, (o) => dv.getFloat32(o, true), 1], 5120: [1, (o) => dv.getInt8(o), 127], 5121: [1, (o) => dv.getUint8(o), 255], 5122: [2, (o) => dv.getInt16(o, true), 32767], 5123: [2, (o) => dv.getUint16(o, true), 65535],
    };
    const c = comp[a.componentType]; if (!c) return null;
    const stride = bv.byteStride || c[0] * n, base = bin + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0), rows: number[][] = [];
    for (let i = 0; i < a.count; i++) { const row: number[] = []; for (let k = 0; k < n; k++) { const v = c[1](base + i * stride + k * c[0]); row.push(a.componentType === 5126 || !a.normalized ? v : Math.max(v / c[2], -1)); } rows.push(row); }
    return rows;
  };
  (json.animations ?? []).forEach((an, ai) => {
    const name = an.name || `Clip${ai}`, tracks: KeyTrack[] = [];
    let seconds = 0, bad = false;
    // the clip's time from its first key (Babylon's AnimationGroup starts there: a glb's clips may share one timeline)
    const t0 = Math.min(...an.channels.map((ch) => read(an.samplers[ch.sampler].input)?.[0]?.[0] ?? Infinity));
    for (const ch of an.channels) {
      if (ch.target.node === undefined) continue;
      const prop: KeyProp | null = ch.target.path === "translation" ? "pos" : ch.target.path === "rotation" ? "rot" : ch.target.path === "scale" ? "scl" : null;
      if (!prop) continue; // morph weights: not a clip's property here
      const s = an.samplers[ch.sampler], times = read(s.input), raw = read(s.output);
      if (!times || !raw) { bad = true; continue; }
      // CUBICSPLINE: each key's in-tangent, value, out-tangent: its value kept (the editor's keys are straight between)
      const vals = s.interpolation === "CUBICSPLINE" ? raw.filter((_, i) => i % 3 === 1) : raw;
      const t = times.map((x) => x[0]);
      seconds = Math.max(seconds, (t[t.length - 1] ?? 0) - t0);
      const per = vals.map((v) => {
        if (prop === "rot") { const e = new Quaternion(v[0], v[1], v[2], v[3]).toEulerAngles(); return [e.x, e.y, e.z].map((x) => (x * 180) / Math.PI); }
        return [v[0], v[1], v[2]];
      });
      if (prop === "rot") for (let i = 1; i < per.length; i++) for (const ax of [0, 1, 2]) per[i][ax] = unwrap(per[i - 1][ax], per[i][ax]);
      const path = pathOf(ch.target.node);
      for (const ax of [0, 1, 2] as const) {
        const pts = t.map((x, i) => [r4(x - t0), r4(per[i]?.[ax] ?? 0)] as [number, number]);
        // STEP: each value held to the next key (a key just before it)
        const held = s.interpolation === "STEP" ? pts.flatMap((p, i) => (i ? [[r4(p[0] - 1e-4), pts[i - 1][1]] as [number, number], p] : [p])) : pts;
        tracks.push({ path, prop, axis: ax, keys: reduce(held, prop === "rot" ? 0.01 : 1e-4) });
      }
    }
    if (bad || !tracks.length) { skipped.push(name); return; }
    out.push({ name, tracks, seconds });
  });
  return { clips: out, skipped };
}
