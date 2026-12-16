// Kit. Unity's baked lighting for the toon playables: lightmaps on the objects ticked Static (Unity's Contribute GI) and
// Light Probes for the ones that move, made by the editor's Generate Lighting (editor/lightbake.ts) and shipped as one
// picture and one data file per scene (assets/lightmaps/<scene>/Lightmap-0_comp_shadowmask.png, LightingData.json).
// What is baked is Unity's Mixed light in Shadowmask mode, the way a toon playable keeps its look: the Directional Light
// stays live (its colour, the toon ramp, the moving objects' shadows), and the bake holds what costs most and changes
// never: each texel's view of the sun through the static scenery (its shadow, red) and its view of the sky (ambient
// occlusion, green). The toon shader takes the darker of the live and the baked shadow, and lays the occlusion on its
// ambient light (toon.ts). Light Probes hold the same two numbers at points in the air, for the moving objects.
// The second UVs are not stored: each static object's mesh is unwrapped at load (`unwrap`, the same steps the bake took,
// so the same mesh gives the same UVs), and placed in its rectangle of the picture. An object whose mesh, place or size
// changed since the bake keeps no lightmap (its signature differs) until Generate Lighting runs again.
// Not as Unity: one picture per scene (Max Lightmap Size, every object scaled to fit), no baked light colour or bounce
// (the live light gives the colour), toon materials only (a Standard one keeps its live light), and (version 2) the faces
// turned down (within 25° of straight down: a floor box's bottom, a block's underside) get no room in the picture, where
// Unity unwraps every face: no camera of a top-down playable sees them and the sun never reaches them; they keep their live
// light and take one texel of padding.
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Vector3, Matrix, Quaternion } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Light } from "@babylonjs/core/Lights/light";
import type { Material } from "@babylonjs/core/Materials/material";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

/** the Lighting window's Lightmapping Settings (layout.render.lightmapping) */
export interface LightmapSettings {
  /** Unity's Max Lightmap Size: the picture's side in pixels, 32 … 2048 (256 by default, D-028; larger needs Will's OK) */
  maxSize: number;
  /** Unity's Lightmap Resolution: texels per unit (the objects are scaled down together when they do not fit) */
  texels: number;
  /** Unity's Lightmap Padding: pixels between two objects' parts */
  padding: number;
  /** Unity's Ambient Occlusion and its Max Distance (units) */
  ao: boolean; aoDistance: number;
  /** Unity's Baked Shadow Angle (degrees): soft edges */
  shadowAngle: number;
  /** samples per texel (Unity's Direct Samples, Indirect Samples) */
  directSamples: number; aoSamples: number;
  /** Unity's Shadowmask Mode: "distance" (Distance Shadowmask: the static objects still cast their live shadows too, crisp
   * near the camera), "shadowmask" (their shadows are only baked: fewer draws in the shadow pass) */
  mode: "distance" | "shadowmask";
  /** the folder of assets/lightmaps the scene's baked data is in (set by Generate Lighting; none: not baked) */
  data?: string;
}
export const LIGHTMAP_DEFAULTS: LightmapSettings = { maxSize: 256, texels: 4, padding: 2, ao: true, aoDistance: 1, shadowAngle: 2, directSamples: 16, aoSamples: 48, mode: "distance" };

/** one Light Probe as baked: its place, its view of the sun (0 in shadow … 1) and of the sky (ambient occlusion) */
export interface BakedProbe { p: [number, number, number]; sun: number; ao: number }
/** LightingData.json */
export interface LightingData {
  /** 1: every face unwrapped; 2: the faces turned down left out (`downFaces`), the rotation in each signature */
  version: 1 | 2;
  /** the picture's size, and the padding its objects were unwrapped with */
  size: [number, number];
  padding: number;
  /** each static object's rectangle in the picture (pixels: x, y from the top, width, height) and its signature */
  objects: Record<string, { rect: [number, number, number, number]; sig: string; /** its texels per unit as baked */ t?: number }>;
  probes?: BakedProbe[];
  /** when and with what (shown in the Lighting window) */
  baked?: { at: string; ms: number; texels: number; settings: Partial<LightmapSettings>; /** the picture's PNG bytes */ bytes?: number };
}

// ---- the unwrap (Unity's Generate Lightmap UVs; Blender's Smart UV Project): the mesh cut into flat-enough parts, each
// laid flat on its own plane and packed into a square. Deterministic: the same mesh, scale and size give the same UVs.
export interface Unwrapped { remap: Uint32Array; indices: Uint32Array; uv: Float32Array; charts: number }
const COS_LIMIT = Math.cos((66 * Math.PI) / 180);
/** a face's world normal below this y: turned down (within ≈ 25° of straight down) */
export const DOWN_Y = -0.9;

/** the faces turned down (1), from the mesh's normals in world space: each face's three vertex normals averaged */
export function downFaces(nrm: ArrayLike<number>, idx: ArrayLike<number>): Uint8Array {
  const nt = Math.floor(idx.length / 3), out = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    let x = 0, y = 0, z = 0;
    for (let e = 0; e < 3; e++) { const v = idx[t * 3 + e] * 3; x += nrm[v]; y += nrm[v + 1]; z += nrm[v + 2]; }
    const l = Math.hypot(x, y, z);
    if (l > 1e-9 && y / l < DOWN_Y) out[t] = 1;
  }
  return out;
}

/** `pos` the mesh's vertices, `scale` its object's size (its world scale, so a stretched box gets square texels), `px`
 * the side of its rectangle in pixels (the padding is in pixels); `skip` the faces given no room (`downFaces`): all their
 * vertices on one point in the padding's corner */
export function unwrap(pos: ArrayLike<number>, idx: ArrayLike<number>, scale: [number, number, number], px: number, padPx = 2, skip?: Uint8Array): Unwrapped {
  const nv = pos.length / 3, nt = Math.floor(idx.length / 3);
  const P = new Float64Array(nv * 3);
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = pos[i * 3 + k] * Math.abs(scale[k] || 1);
  // the faces' normals and areas
  const fn = new Float64Array(nt * 3), area = new Float64Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    area[t] = l / 2;
    if (l > 1e-12) { fn[t * 3] = x / l; fn[t * 3 + 1] = y / l; fn[t * 3 + 2] = z / l; }
  }
  // neighbours across an edge (vertices welded by place: a mesh split for its hard edges still holds together)
  const weld = new Uint32Array(nv), seen = new Map<string, number>();
  for (let i = 0; i < nv; i++) { const k = `${Math.round(P[i * 3] * 1e4)},${Math.round(P[i * 3 + 1] * 1e4)},${Math.round(P[i * 3 + 2] * 1e4)}`; let w = seen.get(k); if (w === undefined) seen.set(k, (w = i)); weld[i] = w; }
  const edges = new Map<string, number[]>();
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) {
    const a = weld[idx[t * 3 + e]], b = weld[idx[t * 3 + ((e + 1) % 3)]];
    const k = a < b ? `${a},${b}` : `${b},${a}`;
    (edges.get(k) ?? edges.set(k, []).get(k)!).push(t);
  }
  // the parts: grown from a face over its neighbours while they face within 66° of it
  const chartOf = new Int32Array(nt).fill(-1), charts: number[][] = [];
  for (let s = 0; s < nt; s++) {
    if (chartOf[s] >= 0 || skip?.[s]) continue;
    const id = charts.length, list = [s]; chartOf[s] = id;
    const sx = fn[s * 3], sy = fn[s * 3 + 1], sz = fn[s * 3 + 2], flat = area[s] <= 1e-12;
    for (let q = 0; q < list.length; q++) {
      const t = list[q];
      if (flat) break;
      for (let e = 0; e < 3; e++) {
        const a = weld[idx[t * 3 + e]], b = weld[idx[t * 3 + ((e + 1) % 3)]];
        for (const o of edges.get(a < b ? `${a},${b}` : `${b},${a}`)!) {
          if (chartOf[o] >= 0 || skip?.[o] || area[o] <= 1e-12) continue;
          if (fn[o * 3] * sx + fn[o * 3 + 1] * sy + fn[o * 3 + 2] * sz < COS_LIMIT) continue;
          chartOf[o] = id; list.push(o);
        }
      }
    }
    charts.push(list);
  }
  // each part flat on the plane of its faces' average normal; its own copy of each vertex it uses
  interface Chart { verts: number[]; uv: number[]; w: number; h: number; x: number; y: number }
  const out: Chart[] = [], newIdx = new Uint32Array(nt * 3), remap: number[] = [];
  for (const list of charts) {
    let nx = 0, ny = 0, nz = 0;
    for (const t of list) { nx += fn[t * 3] * area[t]; ny += fn[t * 3 + 1] * area[t]; nz += fn[t * 3 + 2] * area[t]; }
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) { const t = list[0]; nx = fn[t * 3]; ny = fn[t * 3 + 1]; nz = fn[t * 3 + 2]; l = Math.hypot(nx, ny, nz) || 1; if (l < 1e-12) { nx = 0; ny = 1; nz = 0; l = 1; } }
    nx /= l; ny /= l; nz /= l;
    // a tangent square to it: from the world's up, or its x where it faces up or down
    let tx: number, ty: number, tz: number;
    if (Math.abs(ny) < 0.99) { tx = nz; ty = 0; tz = -nx; } else { tx = 0; ty = -nz; tz = ny; }
    const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const local = new Map<number, number>(), c: Chart = { verts: [], uv: [], w: 0, h: 0, x: 0, y: 0 };
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (const t of list) for (let e = 0; e < 3; e++) {
      const vi = idx[t * 3 + e];
      let li = local.get(vi);
      if (li === undefined) {
        li = c.verts.length; local.set(vi, li); c.verts.push(vi);
        const u = P[vi * 3] * tx + P[vi * 3 + 1] * ty + P[vi * 3 + 2] * tz, v = P[vi * 3] * bx + P[vi * 3 + 1] * by + P[vi * 3 + 2] * bz;
        c.uv.push(u, v); u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v);
      }
      newIdx[t * 3 + e] = remap.length + li; // (made final below, once the part's vertices are numbered)
    }
    for (let i = 0; i < c.uv.length; i += 2) { c.uv[i] -= u0; c.uv[i + 1] -= v0; }
    c.w = Math.max(u1 - u0, 1e-6); c.h = Math.max(v1 - v0, 1e-6);
    // lying down (wider than tall) packs tighter
    if (c.h > c.w) { for (let i = 0; i < c.uv.length; i += 2) { const u = c.uv[i]; c.uv[i] = c.uv[i + 1]; c.uv[i + 1] = c.w - u; } const w = c.w; c.w = c.h; c.h = w; }
    for (const v of c.verts) remap.push(v);
    out.push(c);
  }
  // packed in rows (tallest first) into the smallest square that holds them with the padding (in pixels of `px`)
  const order = out.map((_, i) => i).sort((a, b) => out[b].h - out[a].h || a - b);
  const total = out.reduce((s, c) => s + c.w * c.h, 0);
  let side = Math.sqrt(total) * 1.05 || 1;
  for (let tries = 0; tries < 60; tries++, side *= 1.06) {
    const pad = (padPx / Math.max(px, 4)) * side;
    let x = pad, y = pad, rowH = 0, ok = true;
    for (const i of order) {
      const c = out[i];
      if (x + c.w + pad > side) { x = pad; y += rowH + pad; rowH = 0; }
      if (c.w + 2 * pad > side || y + c.h + pad > side) { ok = false; break; }
      c.x = x; c.y = y; x += c.w + pad; rowH = Math.max(rowH, c.h);
    }
    if (ok) break;
  }
  // the skipped faces: their own copies of their vertices, all on one point half the padding in from the corner
  const skipped: number[] = [];
  if (skip) {
    const local = new Map<number, number>(), base = remap.length;
    for (let t = 0; t < nt; t++) if (skip[t]) for (let e = 0; e < 3; e++) {
      const vi = idx[t * 3 + e];
      let li = local.get(vi);
      if (li === undefined) { li = skipped.length; local.set(vi, li); skipped.push(vi); }
      newIdx[t * 3 + e] = base + li;
    }
  }
  const uv = new Float32Array((remap.length + skipped.length) * 2);
  let at = 0;
  for (const c of out) { for (let i = 0; i < c.verts.length; i++) { uv[(at + i) * 2] = (c.x + c.uv[i * 2]) / side; uv[(at + i) * 2 + 1] = (c.y + c.uv[i * 2 + 1]) / side; } at += c.verts.length; }
  const corner = Math.min(0.5, padPx / Math.max(px, 4) / 2);
  for (let i = 0; i < skipped.length; i++) { uv[(at + i) * 2] = corner; uv[(at + i) * 2 + 1] = corner; }
  return { remap: Uint32Array.from([...remap, ...skipped]), indices: newIdx, uv, charts: out.length };
}

/** the unwrap a mesh holds (kept on it: the same one is not done again) */
export const lightmapKey = (rect: [number, number, number, number], size: [number, number], padding: number, version = 1) => `${rect.join(",")}|${size.join(",")}|${padding}${version >= 2 ? "|v2" : ""}`;

/** an object's signature: its mesh's size and its place and scale, and from version 2 its turn (which faces are turned
 * down depends on it); a lightmap is kept only while it matches */
export function lightmapSig(mesh: AbstractMesh, version = 1): string {
  const src = ((mesh as AbstractMesh & { sourceMesh?: Mesh }).sourceMesh ?? mesh) as Mesh;
  const was = src.metadata?.lmOriginal as { v: number; i: number } | undefined;
  const m = mesh.computeWorldMatrix(true), s = new Vector3(), p = new Vector3(), q = new Quaternion();
  m.decompose(s, q, p);
  const r = (v: number) => Math.round(v * 100) / 100 + 0; // (+ 0: no "-0")
  if (q.w < 0) q.scaleInPlace(-1); // (one of the two quaternions of a turn)
  const turn = version >= 2 ? `r${r(q.x)},${r(q.y)},${r(q.z)},${r(q.w)}` : "";
  return `v${was?.v ?? src.getTotalVertices()}i${was?.i ?? src.getTotalIndices()}p${r(p.x)},${r(p.y)},${r(p.z)}s${r(s.x)},${r(s.y)},${r(s.z)}${turn}`;
}

/** the mesh given its own copy of its vertices with second UVs in its rectangle of a picture `size` big (UV 0,0 at the
 * picture's top left: the picture is loaded without turning over); `skipDown` (version 2): its faces turned down in the
 * world given no room */
export function applyUv2(mesh: Mesh, rect: [number, number, number, number], size: [number, number], padding: number, skipDown = false): boolean {
  // always from the mesh as it was made (a second bake in the edit mode unwraps the same vertices again)
  let was = mesh.metadata?.lmOriginal as { v: number; i: number; data: Map<string, Float32Array>; ind: Uint32Array } | undefined;
  if (!was) {
    const ind0 = mesh.getIndices(); if (!ind0 || !mesh.getVerticesData(VertexBuffer.PositionKind)) return false;
    const data = new Map<string, Float32Array>();
    // the per-vertex buffers only (a mesh with instances also holds theirs, world0…3 and their colours: not per vertex,
    // some without data here; found by E195 on the crates' shared parts)
    const nv = mesh.getTotalVertices();
    for (const k of mesh.getVerticesDataKinds()) {
      const d = k === VertexBuffer.UV2Kind || mesh.getVertexBuffer(k)?.getIsInstanced() ? null : mesh.getVerticesData(k);
      if (d && nv && d.length % nv === 0) data.set(k, Float32Array.from(d));
    }
    was = { v: mesh.getTotalVertices(), i: ind0.length, data, ind: Uint32Array.from(ind0) };
    mesh.metadata = { ...(mesh.metadata ?? {}), lmOriginal: was };
  }
  const pos = was.data.get(VertexBuffer.PositionKind)!, ind = was.ind;
  const w = mesh.computeWorldMatrix(true), s = new Vector3(); w.decompose(s);
  let skip: Uint8Array | undefined;
  const n0 = skipDown ? was.data.get(VertexBuffer.NormalKind) : undefined;
  if (n0 && n0.length === pos.length) {
    const wn = new Float32Array(n0.length), v = new Vector3();
    for (let i = 0; i < n0.length; i += 3) { Vector3.TransformNormalFromFloatsToRef(n0[i], n0[i + 1], n0[i + 2], w, v); v.normalize(); wn[i] = v.x; wn[i + 1] = v.y; wn[i + 2] = v.z; }
    skip = downFaces(wn, ind);
  }
  const u = unwrap(pos, ind, [s.x, s.y, s.z], Math.min(rect[2], rect[3]), padding, skip);
  // every vertex buffer copied to the new vertices (a vertex on a cut between two parts now has one per part)
  for (const [kind, data] of was.data) {
    const n = data.length / (pos.length / 3);
    const next = new Float32Array(u.remap.length * n);
    for (let i = 0; i < u.remap.length; i++) for (let k = 0; k < n; k++) next[i * n + k] = data[u.remap[i] * n + k];
    mesh.setVerticesData(kind, next, false, n);
  }
  const uv2 = new Float32Array(u.uv.length);
  for (let i = 0; i < u.uv.length; i += 2) { uv2[i] = (rect[0] + u.uv[i] * rect[2]) / size[0]; uv2[i + 1] = (rect[1] + u.uv[i + 1] * rect[3]) / size[1]; }
  mesh.setVerticesData(VertexBuffer.UV2Kind, uv2, false, 2);
  mesh.setIndices(u.indices);
  return true;
}

/** the baked lighting on the scene: each static object's lightmap (a toon material's copy holding the picture), the probes
 * for the others (toon.ts reads them per object) */
export class Lightmaps {
  private texture: Texture | null = null;
  /** each object's material before its lightmap copy, to give back */
  private lmMeshes = new Map<Mesh, string>();
  private copies = new Map<string, Material>();
  data: LightingData | null = null;
  /** the objects that took a lightmap, and the ones whose signature no longer matched (moved or changed since the bake) */
  readonly lit = new Set<string>();
  readonly stale = new Set<string>();
  /** the material copy (Materials.own), the shared one, and whether a material (by name) is a toon one */
  copy: (name: string, key: string) => Material | null = () => null;
  shared: (name: string) => Material | null = () => null;
  isToon: (name: string) => boolean = () => false;

  constructor(private scene: Scene) {}

  /** the scene's data and its picture (a URL); the meshes by path; the Directional Light (left live: its lightmap mode
   * keeps Babylon from laying the picture over the whole colour) */
  apply(data: LightingData | null, picture: string | null, meshOf: (path: string) => AbstractMesh | undefined, matOf: (path: string) => string | undefined) {
    this.clear();
    this.data = data;
    if (!data || !picture) return;
    this.texture = new Texture(picture, this.scene, { noMipmap: true, invertY: false, samplingMode: Texture.BILINEAR_SAMPLINGMODE });
    this.texture.coordinatesIndex = 1; this.texture.gammaSpace = false;
    this.texture.wrapU = this.texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.texture.name = "Lightmap-0";
    for (const l of this.scene.lights) if (l.getClassName() === "DirectionalLight") l.lightmapMode = Light.LIGHTMAP_SPECULAR;
    for (const [path, o] of Object.entries(data.objects)) {
      const m = meshOf(path);
      if (!m) continue;
      if (lightmapSig(m, data.version) !== o.sig) { this.stale.add(path); continue; }
      const mesh = ((m as AbstractMesh & { sourceMesh?: Mesh }).sourceMesh ?? m) as Mesh;
      const name = matOf(path);
      if (!name || !this.isToon(name)) continue;
      const key = lightmapKey(o.rect, data.size, data.padding, data.version);
      if (mesh.metadata?.lightmapRect !== key) {
        if (!applyUv2(mesh, o.rect, data.size, data.padding, data.version >= 2)) continue;
        mesh.metadata = { ...(mesh.metadata ?? {}), lightmapRect: key };
      }
      const c = this.copyOf(name);
      if (!c) continue;
      mesh.material = c;
      this.lmMeshes.set(mesh, name);
      this.lit.add(path);
    }
  }
  private copyOf(name: string): Material | null {
    let c = this.copies.get(name);
    if (!c) {
      c = this.copy(name, `${name} (lightmap)`) ?? undefined;
      if (!c) return null;
      (c as StandardMaterial).lightmapTexture = this.texture;
      this.copies.set(name, c);
    }
    return c;
  }
  /** the edit mode rebuilt a material (its values changed): its lightmap copy made again from it */
  rebuilt(name: string) {
    const old = this.copies.get(name); if (!old) return;
    this.copies.delete(name);
    const c = this.copyOf(name); if (!c) return;
    for (const [mesh, n] of this.lmMeshes) if (n === name && !mesh.isDisposed()) mesh.material = c;
    old.dispose(false, false);
  }

  /** the probes' two numbers at a point: the nearest four, by inverse distance (Unity weighs a tetrahedron's corners) */
  probeAt(p: Vector3, out: [number, number]): [number, number] {
    const list = this.data?.probes;
    if (!list?.length) { out[0] = 1; out[1] = 1; return out; }
    const best: [number, number][] = [];
    for (let i = 0; i < list.length; i++) {
      const q = list[i].p, d = (q[0] - p.x) ** 2 + (q[1] - p.y) ** 2 + (q[2] - p.z) ** 2;
      if (best.length < 4) { best.push([d, i]); best.sort((a, b) => a[0] - b[0]); }
      else if (d < best[3][0]) { best[3] = [d, i]; best.sort((a, b) => a[0] - b[0]); }
    }
    let w = 0, s = 0, a = 0;
    for (const [d, i] of best) { const k = 1 / Math.max(d, 1e-4); w += k; s += list[i].sun * k; a += list[i].ao * k; }
    out[0] = s / w; out[1] = a / w;
    return out;
  }

  clear() {
    for (const [m, name] of this.lmMeshes) if (!m.isDisposed()) m.material = this.shared(name);
    // (and whatever else wears a copy: the game merges the static scenery after the lightmaps are on, scene/start.ts)
    for (const m of this.scene.meshes) for (const [name, c] of this.copies) if (m.material === c) m.material = this.shared(name);
    this.lmMeshes.clear();
    for (const c of this.copies.values()) c.dispose(false, false);
    this.copies.clear();
    this.texture?.dispose(); this.texture = null;
    this.lit.clear(); this.stale.clear(); this.data = null;
    for (const l of this.scene.lights) if (l.lightmapMode === Light.LIGHTMAP_SPECULAR) l.lightmapMode = Light.LIGHTMAP_DEFAULT;
  }
}

/** an object's world matrix (the bake reads the meshes' world vertices through it) */
export const worldOf = (m: AbstractMesh): Matrix => m.computeWorldMatrix(true);
