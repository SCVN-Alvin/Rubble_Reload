// Kit. ProBuilder's shapes for blocking out a playable without a modelling tool: a box, a ramp, stairs, a column (a
// cylinder, a cone, a cup: its top radius is its own) and a pipe (a ring with a hole, a pot), each made from its numbers.
// The numbers are in the mesh's name, so the layout needs no new field and objects with the same shape share one master
// (instanced as any model): `Stairs(w=2,h=1,d=3,n=5)` on a node with `fbx: "builtin"` (scene/world.ts makes it). Every
// shape stands on its pivot (the bottom's centre, as a prop is placed), faces flat-shaded, and its UVs are in metres
// (1 texture repeat per unit on every face whatever the size), so a texture is not stretched when the shape is resized.
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";

/** a shape's numbers (the editor's words for them are dev only: editor/shapetext.ts; Codex's audit of SK, D-040) */
export interface ShapeParam { key: string; min: number; max: number; step: number; def: number; int?: boolean }
export interface ShapeSpec { type: string; params: ShapeParam[] }

const size = (k: "w" | "h" | "d", def: number): ShapeParam => ({ key: k, min: 0.01, max: 200, step: 0.05, def });
/** the shapes the editor offers (GameObject › Shape), with their numbers */
export const SHAPES: ShapeSpec[] = [
  { type: "Box", params: [size("w", 1), size("h", 1), size("d", 1)] },
  { type: "Ramp", params: [size("w", 1), size("h", 1), size("d", 2)] },
  { type: "Stairs", params: [size("w", 1), size("h", 1), size("d", 2), { key: "n", min: 1, max: 64, step: 1, def: 4, int: true }] },
  { type: "Column", params: [{ key: "r", min: 0, max: 100, step: 0.05, def: 0.5 }, { key: "t", min: 0, max: 100, step: 0.05, def: 0.5 }, size("h", 1), { key: "n", min: 3, max: 64, step: 1, def: 16, int: true }] },
  { type: "Pipe", params: [{ key: "r", min: 0.02, max: 100, step: 0.05, def: 0.5 }, { key: "k", min: 0.01, max: 100, step: 0.01, def: 0.1 }, size("h", 0.5), { key: "n", min: 3, max: 64, step: 1, def: 16, int: true }] },
];
export const shapeSpec = (type: string) => SHAPES.find((s) => s.type === type);

/** a shape's mesh name from its numbers (the defaults left out: `Box()` is the 1 u box) */
export function shapeName(type: string, v: Record<string, number>): string {
  const spec = shapeSpec(type); if (!spec) return type;
  const parts = spec.params.filter((p) => v[p.key] !== undefined && v[p.key] !== p.def).map((p) => `${p.key}=${+v[p.key].toFixed(4)}`);
  return `${type}(${parts.join(",")})`;
}
/** a mesh name read back: its shape and every number (the defaults filled in), or null when it names no shape */
export function parseShape(name: string): { type: string; v: Record<string, number> } | null {
  const m = /^([A-Za-z]+)\(([^)]*)\)$/.exec(name); if (!m) return null;
  const spec = shapeSpec(m[1]); if (!spec) return null;
  const v: Record<string, number> = Object.fromEntries(spec.params.map((p) => [p.key, p.def]));
  for (const kv of m[2].split(",").filter(Boolean)) {
    const [k, raw] = kv.split("="), p = spec.params.find((x) => x.key === k?.trim()), n = Number(raw);
    if (p && Number.isFinite(n)) v[p.key] = Math.min(p.max, Math.max(p.min, p.int ? Math.round(n) : n));
  }
  return { type: spec.type, v };
}

type V3 = [number, number, number];
class Builder {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; idx: number[] = [];
  /** a flat polygon (3 or 4 corners, either order): its normal toward `out`, its UVs the face's plane in metres */
  face(c: V3[], out: V3) {
    const a = c[0], b = c[1], d = c[2];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n) || 1; n = [n[0] / len, n[1] / len, n[2] / len];
    // Babylon's front faces run clockwise seen from outside (its own box: cross(B − A, C − A) · normal < 0)
    const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    const N: V3 = [-n[0], -n[1], -n[2]]; // the outward normal
    const ax = Math.abs(N[0]), ay = Math.abs(N[1]), az = Math.abs(N[2]);
    const base = this.pos.length / 3;
    for (const p of c) {
      this.pos.push(...p); this.nrm.push(...N);
      // planar UVs in metres by the face's main axis (Unity's cube maps its top u along x, v along z)
      if (ay >= ax && ay >= az) this.uv.push(p[0], p[2]); else if (ax >= az) this.uv.push(p[2] * Math.sign(N[0] || 1), p[1]); else this.uv.push(-p[0] * Math.sign(N[2] || 1), p[1]);
    }
    const tri = (i: number, j: number, k: number) => (flip ? this.idx.push(base + i, base + k, base + j) : this.idx.push(base + i, base + j, base + k));
    tri(0, 1, 2); if (c.length === 4) tri(0, 2, 3);
  }
  /** a strip of quads with smooth normals around an axis (a column's or pipe's side): each quad its own UVs, arc in metres */
  side(ring0: V3[], ring1: V3[], outward: (i: number) => V3) {
    let arc = 0;
    for (let i = 0; i < ring0.length; i++) {
      const j = (i + 1) % ring0.length, a = ring0[i], b = ring0[j], c = ring1[j], d = ring1[i];
      const seg = Math.hypot(b[0] - a[0], b[2] - a[2]), base = this.pos.length / 3, na = outward(i), nb = outward(j);
      for (const [p, n, u] of [[a, na, arc], [b, nb, arc + seg], [c, nb, arc + seg], [d, na, arc]] as [V3, V3, number][]) { this.pos.push(...p); this.nrm.push(...n); this.uv.push(u, p[1]); }
      arc += seg;
      // winding by the first corner's outward normal (as face())
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const flip = cr[0] * na[0] + cr[1] * na[1] + cr[2] * na[2] > 0;
      if (flip) this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2); else this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  data(): VertexData { const v = new VertexData(); v.positions = this.pos; v.normals = this.nrm; v.uvs = this.uv; v.indices = this.idx; return v; }
}

const box = (B: Builder, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skip: { bottom?: boolean } = {}) => {
  B.face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
  if (!skip.bottom) B.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
  B.face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
  B.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  B.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
  B.face([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]);
};
const ring = (r: number, y: number, n: number): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r] as V3; });

/** the vertex data of a shape */
export function shapeData(type: string, v: Record<string, number>): VertexData | null {
  const B = new Builder();
  if (type === "Box") { const w = v.w / 2, d = v.d / 2; box(B, -w, w, 0, v.h, -d, d); }
  else if (type === "Ramp") {
    const w = v.w / 2, d = v.d / 2, h = v.h;
    B.face([[-w, 0, -d], [w, 0, -d], [w, h, d], [-w, h, d]], [0, d, -h]); // the slope
    B.face([[-w, 0, -d], [w, 0, -d], [w, 0, d], [-w, 0, d]], [0, -1, 0]);
    B.face([[-w, 0, d], [w, 0, d], [w, h, d], [-w, h, d]], [0, 0, 1]);
    B.face([[-w, 0, -d], [-w, 0, d], [-w, h, d]], [-1, 0, 0]);
    B.face([[w, 0, -d], [w, 0, d], [w, h, d]], [1, 0, 0]);
  } else if (type === "Stairs") {
    const w = v.w / 2, n = Math.max(1, Math.round(v.n)), sd = v.d / n, sh = v.h / n;
    // each step a solid block from the ground to its tread (the faces inside the run kept: a few triangles, no gaps)
    for (let i = 0; i < n; i++) box(B, -w, w, 0, sh * (i + 1), -v.d / 2 + sd * i, -v.d / 2 + sd * (i + 1), { bottom: false });
  } else if (type === "Column") {
    const n = Math.max(3, Math.round(v.n)), r0 = ring(v.r, 0, n), r1 = ring(v.t, v.h, n), slope = (v.r - v.t) / Math.max(1e-6, v.h);
    B.side(r0, r1, (i) => { const a = (i / n) * Math.PI * 2, l = Math.hypot(1, slope); return [Math.cos(a) / l, slope / l, Math.sin(a) / l]; });
    if (v.r > 0) for (let i = 0; i < n; i++) B.face([[0, 0, 0], r0[i], r0[(i + 1) % n]], [0, -1, 0]);
    if (v.t > 0) for (let i = 0; i < n; i++) B.face([[0, v.h, 0], r1[i], r1[(i + 1) % n]], [0, 1, 0]);
  } else if (type === "Pipe") {
    const n = Math.max(3, Math.round(v.n)), ri = Math.max(0.001, v.r - Math.min(v.k, v.r - 0.001));
    const o0 = ring(v.r, 0, n), o1 = ring(v.r, v.h, n), i0 = ring(ri, 0, n), i1 = ring(ri, v.h, n);
    const dir = (i: number, s: number): V3 => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * s, 0, Math.sin(a) * s]; };
    B.side(o0, o1, (i) => dir(i, 1)); B.side(i0, i1, (i) => dir(i, -1));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; B.face([o1[i], o1[j], i1[j], i1[i]], [0, 1, 0]); B.face([o0[i], o0[j], i0[j], i0[i]], [0, -1, 0]); }
  } else return null;
  return B.data();
}

/** a shape's mesh from its name (null: the name is no shape), made once per name by World */
export function shapeMesh(name: string, scene: Scene): Mesh | null {
  const s = parseShape(name); if (!s) return null;
  const vd = shapeData(s.type, s.v); if (!vd) return null;
  const m = new Mesh(name, scene); vd.applyToMesh(m, false);
  return m;
}
