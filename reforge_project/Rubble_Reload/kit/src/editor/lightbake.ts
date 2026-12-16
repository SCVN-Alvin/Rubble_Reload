// Kit. Dev only: Unity's Generate Lighting (Lighting window) for the kit's baked lighting (scene/lightmap.ts), done in the
// editor page on the CPU: no Blender, no server. The objects ticked Static are the scene the bake sees (Unity bakes with the
// static ones only); the toon ones among them get a rectangle of the picture (Max Lightmap Size, every object at Lightmap
// Resolution texels per unit, all scaled down together when they do not fit), are unwrapped (scene/lightmap.ts `unwrap`),
// and each texel is traced: rays toward the sun through the static scenery (its shadow, soft by the Baked Shadow Angle) and
// rays over its hemisphere (Ambient Occlusion within Max Distance). The Light Probes get the same two numbers at their
// points. Deterministic: the same scene gives the same picture. The faces turned down get no room (scene/lightmap.ts,
// version 2: Unity unwraps every face): a floor box's bottom no longer takes half its rectangle; they still cast.
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { applyUv2, downFaces, lightmapKey, lightmapSig, LIGHTMAP_DEFAULTS, type LightingData, type LightmapSettings, type BakedProbe } from "../scene/lightmap";

/** `scale`: Unity's Scale In Lightmap (its texels per unit against the others'; none: 1) */
export interface BakeObject { path: string; mesh: AbstractMesh; lit: boolean; scale?: number }
export interface BakeInput {
  objects: BakeObject[];
  /** the Directional Light's direction (where its light goes) */
  sunDir: Vector3;
  settings: Partial<LightmapSettings>;
  probes: [number, number, number][];
  progress?: (done: number, what: string) => void;
  cancelled?: () => boolean;
}
export interface BakeResult { data: LightingData; pixels: Uint8ClampedArray; size: [number, number]; texels: number; ms: number; covered: number; rays: number }

// ---- a bounding volume hierarchy over the static triangles (world space), for any-hit rays
class Bvh {
  readonly tri: Float32Array;
  private box: Float32Array; private left: Int32Array; private right: Int32Array; private first: Int32Array; private count: Int32Array; private order: Uint32Array;
  private nodes = 0;
  constructor(tri: Float32Array) {
    this.tri = tri;
    const n = tri.length / 9;
    this.order = new Uint32Array(n); for (let i = 0; i < n; i++) this.order[i] = i;
    const cap = Math.max(1, 2 * n);
    this.box = new Float32Array(cap * 6); this.left = new Int32Array(cap); this.right = new Int32Array(cap); this.first = new Int32Array(cap); this.count = new Int32Array(cap);
    const cen = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) cen[i * 3 + k] = (tri[i * 9 + k] + tri[i * 9 + 3 + k] + tri[i * 9 + 6 + k]) / 3;
    if (n) this.build(0, n, cen);
  }
  private build(start: number, end: number, cen: Float32Array): number {
    const id = this.nodes++, b = id * 6;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    let c0x = Infinity, c0y = Infinity, c0z = Infinity, c1x = -Infinity, c1y = -Infinity, c1z = -Infinity;
    for (let i = start; i < end; i++) {
      const t = this.order[i] * 9;
      for (let v = 0; v < 9; v += 3) {
        const x = this.tri[t + v], y = this.tri[t + v + 1], z = this.tri[t + v + 2];
        if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z; if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z;
      }
      const c = this.order[i] * 3;
      if (cen[c] < c0x) c0x = cen[c]; if (cen[c + 1] < c0y) c0y = cen[c + 1]; if (cen[c + 2] < c0z) c0z = cen[c + 2];
      if (cen[c] > c1x) c1x = cen[c]; if (cen[c + 1] > c1y) c1y = cen[c + 1]; if (cen[c + 2] > c1z) c1z = cen[c + 2];
    }
    this.box.set([x0, y0, z0, x1, y1, z1], b);
    if (end - start <= 4) { this.left[id] = -1; this.first[id] = start; this.count[id] = end - start; return id; }
    const ex = c1x - c0x, ey = c1y - c0y, ez = c1z - c0z, axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
    const part = Array.from(this.order.subarray(start, end)).sort((a, b2) => cen[a * 3 + axis] - cen[b2 * 3 + axis] || a - b2);
    this.order.set(part, start);
    const mid = (start + end) >> 1;
    this.count[id] = 0;
    this.left[id] = this.build(start, mid, cen);
    this.right[id] = this.build(mid, end, cen);
    return id;
  }
  private stack = new Int32Array(256); // (a median split keeps the depth near log2 of the triangles: 256 is far past it)
  /** whether anything is hit within `tmax` along the ray (either side of a triangle) */
  hit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tmax: number): boolean {
    if (!this.nodes) return false;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz, T = this.tri, B = this.box, st = this.stack;
    let sp = 0; st[sp++] = 0;
    while (sp) {
      const id = st[--sp], b = id * 6;
      let t0 = (B[b] - ox) * ix, t1 = (B[b + 3] - ox) * ix; if (t0 > t1) { const s = t0; t0 = t1; t1 = s; }
      let u0 = (B[b + 1] - oy) * iy, u1 = (B[b + 4] - oy) * iy; if (u0 > u1) { const s = u0; u0 = u1; u1 = s; }
      if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1;
      let w0 = (B[b + 2] - oz) * iz, w1 = (B[b + 5] - oz) * iz; if (w0 > w1) { const s = w0; w0 = w1; w1 = s; }
      if (w0 > t0) t0 = w0; if (w1 < t1) t1 = w1;
      if (t1 < 0 || t0 > tmax || t0 > t1) continue;
      const l = this.left[id];
      if (l >= 0) { st[sp++] = l; st[sp++] = this.right[id]; continue; }
      for (let i = this.first[id], e = i + this.count[id]; i < e; i++) {
        const t = this.order[i] * 9;
        const ax = T[t], ay = T[t + 1], az = T[t + 2];
        const e1x = T[t + 3] - ax, e1y = T[t + 4] - ay, e1z = T[t + 5] - az, e2x = T[t + 6] - ax, e2y = T[t + 7] - ay, e2z = T[t + 8] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-10 && det < 1e-10) continue;
        const inv = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az;
        const u = (sx * px + sy * py + sz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (d > 1e-5 && d < tmax) return true;
      }
    }
    return false;
  }
}

/** a small deterministic random sequence (mulberry32) */
const rng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** an object's world vertices and triangles (its own geometry, or its instance's source) */
function worldTris(m: AbstractMesh): { pos: Float32Array; ind: ArrayLike<number>; nrm: Float32Array | null } | null {
  const src = ((m as AbstractMesh & { sourceMesh?: Mesh }).sourceMesh ?? m) as Mesh;
  const p = src.getVerticesData(VertexBuffer.PositionKind), ind = src.getIndices(), n = src.getVerticesData(VertexBuffer.NormalKind);
  if (!p || !ind) return null;
  const w = m.computeWorldMatrix(true), out = new Float32Array(p.length), nrm = n ? new Float32Array(n.length) : null;
  const v = new Vector3();
  for (let i = 0; i < p.length; i += 3) { Vector3.TransformCoordinatesFromFloatsToRef(p[i], p[i + 1], p[i + 2], w, v); out[i] = v.x; out[i + 1] = v.y; out[i + 2] = v.z; }
  if (n && nrm) for (let i = 0; i < n.length; i += 3) { Vector3.TransformNormalFromFloatsToRef(n[i], n[i + 1], n[i + 2], w, v); v.normalize(); nrm[i] = v.x; nrm[i + 1] = v.y; nrm[i + 2] = v.z; }
  // a mirrored object's triangles wind the other way: the face normal below turns with it
  if (w.determinant() < 0) { const flip = Array.from(ind); for (let i = 0; i < flip.length; i += 3) { const t = flip[i + 1]; flip[i + 1] = flip[i + 2]; flip[i + 2] = t; } return { pos: out, ind: flip, nrm }; }
  return { pos: out, ind, nrm };
}
/** the surface the picture holds: every face but the ones turned down (when the mesh has normals) */
const areaOf = (pos: Float32Array, ind: ArrayLike<number>, nrm: Float32Array | null) => {
  let a = 0;
  const down = nrm ? downFaces(nrm, ind) : null;
  for (let t = 0; t < ind.length; t += 3) {
    if (down?.[t / 3]) continue;
    const i = ind[t] * 3, j = ind[t + 1] * 3, k = ind[t + 2] * 3;
    const ux = pos[j] - pos[i], uy = pos[j + 1] - pos[i + 1], uz = pos[j + 2] - pos[i + 2], vx = pos[k] - pos[i], vy = pos[k + 1] - pos[i + 1], vz = pos[k + 2] - pos[i + 2];
    a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return a;
};

/** the rectangles packed in rows into a square of `size` (tallest first); null when they do not fit */
function packRects(sides: number[], size: number, gap: number): [number, number][] | null {
  const order = sides.map((_, i) => i).sort((a, b) => sides[b] - sides[a] || a - b), at: [number, number][] = new Array(sides.length);
  let x = gap, y = gap, rowH = 0;
  for (const i of order) {
    const s = sides[i];
    if (x + s + gap > size) { x = gap; y += rowH + gap; rowH = 0; }
    if (s + 2 * gap > size || y + s + gap > size) return null;
    at[i] = [x, y]; x += s + gap; rowH = Math.max(rowH, s);
  }
  return at;
}

export async function bakeLighting(i: BakeInput): Promise<BakeResult> {
  const t0 = performance.now();
  const s = { ...LIGHTMAP_DEFAULTS, ...i.settings };
  let size = Math.max(32, Math.min(2048, s.maxSize | 0));
  const tick = async (done: number, what: string) => { i.progress?.(done, what); await new Promise((r) => setTimeout(r, 0)); if (i.cancelled?.()) throw new Error("cancelled"); };
  await tick(0, "Preparing");
  // 1. the rectangles: each lit object's side from its surface at Lightmap Resolution, all scaled down until they fit
  // (Scale In Lightmap 0: not lightmapped, as Unity's; it still casts)
  const lit = i.objects.filter((o) => o.lit && (o.scale ?? 1) > 0);
  const areas = lit.map((o) => { const w = worldTris(o.mesh); return w ? areaOf(w.pos, w.ind, w.nrm) : 0; });
  let texels = Math.max(0.05, s.texels), at: [number, number][] | null = null, sides: number[] = [];
  for (let k = 0; k < 80 && lit.length; k++, texels *= 0.92) {
    sides = areas.map((a, k) => Math.max(8, Math.min(size - 2 * s.padding, Math.ceil(Math.sqrt(a) * texels * (lit[k].scale ?? 1) * 1.35))));
    at = packRects(sides, size, s.padding);
    if (at) break;
  }
  // Max Lightmap Size is a most, as Unity's: when everything fits at Lightmap Resolution itself, the picture is the
  // smallest power of two that still holds it (no empty pixels shipped)
  if (at && texels === Math.max(0.05, s.texels)) {
    while (size > 32) {
      const half = size / 2;
      if (sides.some((x) => x > half - 2 * s.padding)) break;
      const a2 = packRects(sides, half, s.padding);
      if (!a2) break;
      size = half; at = a2;
    }
  }
  if (lit.length && !at) throw new Error(`the static objects do not fit a ${size} px lightmap: fewer objects, or a larger Max Lightmap Size`);
  const objects: LightingData["objects"] = {};
  lit.forEach((o, k) => {
    const src = ((o.mesh as AbstractMesh & { sourceMesh?: Mesh }).sourceMesh ?? o.mesh) as Mesh;
    const rect: [number, number, number, number] = [at![k][0], at![k][1], sides[k], sides[k]];
    if (applyUv2(src, rect, [size, size], s.padding, true)) { src.metadata = { ...(src.metadata ?? {}), lightmapRect: lightmapKey(rect, [size, size], s.padding, 2) }; objects[o.path] = { rect, sig: lightmapSig(o.mesh, 2), t: areas[k] > 0 ? Math.round((sides[k] / (Math.sqrt(areas[k]) * 1.35)) * 100) / 100 : 0 }; }
  });
  await tick(0.05, "Building the scene");
  // 2. every static triangle, for the rays
  const all: number[] = [];
  for (const o of i.objects) {
    const w = worldTris(o.mesh); if (!w) continue;
    for (let t = 0; t < w.ind.length; t += 3) for (let e = 0; e < 3; e++) { const v = w.ind[t + e] * 3; all.push(w.pos[v], w.pos[v + 1], w.pos[v + 2]); }
  }
  const bvh = new Bvh(new Float32Array(all));
  // 3. each texel's surface point: the lit objects' triangles drawn in their second UVs
  const N = size * size, P = new Float32Array(N * 3), F = new Float32Array(N * 3), S = new Float32Array(N), cover = new Uint8Array(N);
  for (const o of lit) {
    if (!objects[o.path]) continue;
    const src = ((o.mesh as AbstractMesh & { sourceMesh?: Mesh }).sourceMesh ?? o.mesh) as Mesh;
    const w = worldTris(o.mesh), uv = src.getVerticesData(VertexBuffer.UV2Kind);
    if (!w || !uv) continue;
    for (let t = 0; t < w.ind.length; t += 3) {
      const a = w.ind[t], b = w.ind[t + 1], c = w.ind[t + 2];
      const ax = uv[a * 2] * size, ay = uv[a * 2 + 1] * size, bx = uv[b * 2] * size, by = uv[b * 2 + 1] * size, cx = uv[c * 2] * size, cy = uv[c * 2 + 1] * size;
      const area2 = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area2) < 1e-9) continue;
      // its face normal and its texel's size in the world
      const pa = a * 3, pb = b * 3, pc = c * 3, Q = w.pos;
      const ux = Q[pb] - Q[pa], uy = Q[pb + 1] - Q[pa + 1], uz = Q[pb + 2] - Q[pa + 2], vx = Q[pc] - Q[pa], vy = Q[pc + 1] - Q[pa + 1], vz = Q[pc + 2] - Q[pa + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      // facing out: as the mesh's own normals say (Babylon's winding gives the cross product either way round)
      if (w.nrm) { const M = w.nrm, sx = M[pa] + M[pb] + M[pc], sy = M[pa + 1] + M[pb + 1] + M[pc + 1], sz = M[pa + 2] + M[pb + 2] + M[pc + 2]; if (sx * nx + sy * ny + sz * nz < 0) { nx = -nx; ny = -ny; nz = -nz; } }
      const texel = Math.sqrt(nl / 2 / (Math.abs(area2) / 2));
      const e = [Math.hypot(cx - bx, cy - by), Math.hypot(ax - cx, ay - cy), Math.hypot(bx - ax, by - ay)];
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 1)), x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx) + 1));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 1)), y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy) + 1));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        let l0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area2, l1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area2, l2 = 1 - l0 - l1;
        // inside (2), or within ¾ texel of an edge (1: the texels a part's border half covers, filled where nothing else is)
        const d = Math.min(l0 * Math.abs(area2) / e[0], l1 * Math.abs(area2) / e[1], l2 * Math.abs(area2) / e[2]);
        const kind = d >= 0 ? 2 : d >= -0.75 ? 1 : 0;
        const k = y * size + x;
        if (!kind || cover[k] >= kind) continue;
        l0 = Math.max(0, l0); l1 = Math.max(0, l1); l2 = Math.max(0, l2); const sum = l0 + l1 + l2; l0 /= sum; l1 /= sum; l2 /= sum;
        for (let j = 0; j < 3; j++) P[k * 3 + j] = Q[pa + j] * l0 + Q[pb + j] * l1 + Q[pc + j] * l2;
        F[k * 3] = nx; F[k * 3 + 1] = ny; F[k * 3 + 2] = nz; S[k] = texel; cover[k] = kind;
      }
    }
  }
  // 4. the rays: the sun's (soft by the Baked Shadow Angle, spread over the texel) and the hemisphere's (Ambient Occlusion)
  const L = i.sunDir.scale(-1).normalize(), out = new Uint8ClampedArray(N * 4), sun = new Float32Array(N).fill(1), occ = new Float32Array(N).fill(1);
  const cone = (Math.max(0, s.shadowAngle) * Math.PI) / 360;
  // a frame around the sun's direction, for the cone's samples
  const ta = Math.abs(L.y) < 0.99 ? Vector3.Cross(L, Vector3.Up()).normalize() : Vector3.Cross(L, Vector3.Right()).normalize(), tb = Vector3.Cross(L, ta);
  const ds = Math.max(1, s.directSamples | 0), as = Math.max(1, s.aoSamples | 0), far = 1e4;
  let rays = 0, covered = 0, last = performance.now();
  for (let k = 0; k < N; k++) {
    if (!cover[k]) continue;
    covered++;
    const r = rng(k * 2654435761 + 1);
    const px = P[k * 3], py = P[k * 3 + 1], pz = P[k * 3 + 2], nx = F[k * 3], ny = F[k * 3 + 1], nz = F[k * 3 + 2], tx = S[k];
    // a frame on the surface, for the spread over the texel and the hemisphere
    let ux: number, uy: number, uz: number;
    if (Math.abs(ny) < 0.99) { ux = nz; uy = 0; uz = -nx; } else { ux = 0; uy = -nz; uz = ny; }
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const lift = Math.max(0.004, tx * 0.05);
    let lit2 = 0;
    for (let j = 0; j < ds; j++) {
      const ja = (r() - 0.5) * tx, jb = (r() - 0.5) * tx;
      const ox = px + nx * lift + ux * ja + vx * jb, oy = py + ny * lift + uy * ja + vy * jb, oz = pz + nz * lift + uz * ja + vz * jb;
      let dx = L.x, dy = L.y, dz = L.z;
      if (cone > 0) { const a = r() * Math.PI * 2, rad = Math.tan(cone) * Math.sqrt(r()); dx += (ta.x * Math.cos(a) + tb.x * Math.sin(a)) * rad; dy += (ta.y * Math.cos(a) + tb.y * Math.sin(a)) * rad; dz += (ta.z * Math.cos(a) + tb.z * Math.sin(a)) * rad; const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl; }
      if (!bvh.hit(ox, oy, oz, dx, dy, dz, far)) lit2++;
      rays++;
    }
    sun[k] = lit2 / ds;
    if (s.ao) {
      let open = 0;
      for (let j = 0; j < as; j++) {
        // cosine-weighted over the hemisphere
        const a = r() * Math.PI * 2, rr = Math.sqrt(r()), h = Math.sqrt(Math.max(0, 1 - rr * rr));
        const dx = ux * Math.cos(a) * rr + vx * Math.sin(a) * rr + nx * h, dy = uy * Math.cos(a) * rr + vy * Math.sin(a) * rr + ny * h, dz = uz * Math.cos(a) * rr + vz * Math.sin(a) * rr + nz * h;
        if (!bvh.hit(px + nx * lift, py + ny * lift, pz + nz * lift, dx, dy, dz, s.aoDistance)) open++;
        rays++;
      }
      occ[k] = open / as;
    }
    if (performance.now() - last > 40) { await tick(0.1 + 0.8 * (k / N), "Baking lightmaps"); last = performance.now(); }
  }
  // 5. the empty texels around each part take their neighbours' values (no dark seams where the picture is filtered)
  const fill = new Uint8Array(cover);
  for (let pass = 0; pass < Math.max(2, s.padding + 1); pass++) {
    const add: [number, number, number][] = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const k = y * size + x; if (fill[k]) continue;
      let n = 0, a = 0, b = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const xx = x + ox, yy = y + oy; if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue; const q = yy * size + xx; if (fill[q]) { n++; a += sun[q]; b += occ[q]; } }
      if (n) add.push([k, a / n, b / n]);
    }
    for (const [k, a, b] of add) { sun[k] = a; occ[k] = b; fill[k] = 1; }
  }
  for (let k = 0; k < N; k++) { out[k * 4] = Math.round(sun[k] * 255); out[k * 4 + 1] = Math.round(occ[k] * 255); out[k * 4 + 2] = 0; out[k * 4 + 3] = 255; }
  // 6. the Light Probes
  await tick(0.92, "Baking Light Probes");
  const probes: BakedProbe[] = i.probes.map((p, n) => {
    const r = rng(n * 2246822519 + 7);
    let lit2 = 0, open = 0;
    for (let j = 0; j < ds; j++) {
      let dx = L.x, dy = L.y, dz = L.z;
      if (cone > 0) { const a = r() * Math.PI * 2, rad = Math.tan(cone) * Math.sqrt(r()); dx += (ta.x * Math.cos(a) + tb.x * Math.sin(a)) * rad; dy += (ta.y * Math.cos(a) + tb.y * Math.sin(a)) * rad; dz += (ta.z * Math.cos(a) + tb.z * Math.sin(a)) * rad; const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl; }
      if (!bvh.hit(p[0], p[1], p[2], dx, dy, dz, far)) lit2++;
    }
    for (let j = 0; j < as; j++) {
      const a = r() * Math.PI * 2, rr = Math.sqrt(r()), h = Math.sqrt(Math.max(0, 1 - rr * rr));
      if (!bvh.hit(p[0], p[1], p[2], Math.cos(a) * rr, h, Math.sin(a) * rr, Math.max(s.aoDistance, 0.01))) open++;
    }
    rays += ds + as;
    return { p: [p[0], p[1], p[2]], sun: Math.round((lit2 / ds) * 1000) / 1000, ao: s.ao ? Math.round((open / as) * 1000) / 1000 : 1 };
  });
  const ms = Math.round(performance.now() - t0);
  const data: LightingData = {
    version: 2, size: [size, size], padding: s.padding, objects, probes: probes.length ? probes : undefined,
    baked: { at: new Date().toISOString(), ms, texels: Math.round(texels * 1000) / 1000, settings: { maxSize: s.maxSize, texels: s.texels, padding: s.padding, ao: s.ao, aoDistance: s.aoDistance, shadowAngle: s.shadowAngle, directSamples: s.directSamples, aoSamples: s.aoSamples } },
  };
  await tick(1, "Done");
  return { data, pixels: out, size: [size, size], texels, ms, covered, rays };
}
