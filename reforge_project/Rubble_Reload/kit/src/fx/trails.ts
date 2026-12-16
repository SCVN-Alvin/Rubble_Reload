// Kit. Unity's Trails module (Particle mode) for an FX object's particles (fx/particles.ts): a ribbon behind each trailed
// particle through the points it passed (one every Minimum Vertex Distance, kept for Lifetime × the particle's life),
// Width over Trail × its size wide, turned to the camera, in its colour (or white) × Color over Lifetime × Color over Trail,
// the trail material's texture along it (particles.ts makes the material). All the system's ribbons are one mesh, its
// vertices written each step of the system (capacity fixed: the unused ones collapse to a point), drawn under its particles.
// Ribbon mode (Unity's): no trail a particle; the live particles joined in the order they were born, newest first (Width
// and Color over Trail from 0 there to 1 at the oldest), each point as wide and coloured as its particle, into `ribbonCount`
// ribbons (a particle to ribbon id % count, round the ribbons as they are born), from the FX object itself when attached.
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Material } from "@babylonjs/core/Materials/material";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Particle } from "@babylonjs/core/Particles/particle";
import type { Scene } from "@babylonjs/core/scene";
import { colorValueAt, valueAt, type RGBA, type TrailsDef } from "./particledef";

/** points kept per ribbon (a longer path drops the point nearest its neighbours: the trail keeps its length) */
const MAX = 24;
const WHITE: RGBA = [1, 1, 1, 1];
/** the same particle picked each frame for the ratio: a hash of its id */
const chosen = (id: number, ratio: number) => ratio >= 1 || ((Math.sin(id * 12.9898) * 43758.5453) % 1 + 1) % 1 < ratio;

export class ParticleTrails {
  readonly mesh: Mesh;
  private pos: Float32Array; private col: Float32Array; private uv: Float32Array;
  /** each trail's points (head first), when they were laid, its own random 0..1 (a value between two) */
  private paths = new Map<number, { pts: Vector3[]; ts: number[]; r: number }>();
  private clock = 0; private used = 0;
  /** ribbons (slots) and points a slot: a trail a particle (Particle mode, `capacity` × MAX), or `ribbonCount` ribbons as
   * long as the particles can be (Ribbon mode) */
  private slots: number; private per: number;
  /** each slot's points written last frame (a ribbon writes only those and its own: the rest are collapsed already) */
  private lens: Int32Array;

  constructor(scene: Scene, name: string, private def: TrailsDef, capacity: number, material: Material) {
    const ribbon = def.mode === "ribbon", count = Math.max(1, Math.round(def.ribbonCount ?? 1));
    // split by parent: a ribbon for each of up to 64 parent particles, up to 256 points each
    this.slots = ribbon ? (def.splitSubEmitterRibbons ? Math.min(64, capacity) : count) : capacity;
    this.per = ribbon ? (def.splitSubEmitterRibbons ? Math.min(capacity, 256) + 1 : Math.max(2, Math.ceil(capacity / count) + 1)) : MAX;
    const verts = this.slots * this.per * 2, per = this.per;
    this.lens = new Int32Array(this.slots).fill(per);
    this.pos = new Float32Array(verts * 3); this.col = new Float32Array(verts * 4); this.uv = new Float32Array(verts * 2);
    const idx: number[] = [];
    for (let t = 0; t < this.slots; t++) for (let i = 0; i < per - 1; i++) { const a = (t * per + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const m = (this.mesh = new Mesh(`fx:trails:${name}`, scene));
    m.setVerticesData(VertexBuffer.PositionKind, this.pos, true);
    m.setVerticesData(VertexBuffer.ColorKind, this.col, true, 4);
    m.setVerticesData(VertexBuffer.UVKind, this.uv, true, 2);
    m.setIndices(idx);
    m.hasVertexAlpha = true; m.isPickable = false;
    // drawn by its system just before its particles (draw), as Unity draws a system's trails under its particles: not by the
    // scene's own pass of see-through meshes, which comes after the particles
    m.layerMask = 0; m.computeWorldMatrix(true);
    m.material = material;
    material.forceCompilation(m); // its shader made now, not on the effect's first frame
  }

  /** some ribbon is drawn */
  get drawn() { return this.used > 0; }

  /** the ribbons, drawn now (their system's draw calls it before its particles') */
  draw() {
    const sm = this.mesh.subMeshes?.[0];
    if (this.used > 0 && sm && this.mesh.material?.isReadyForSubMesh(this.mesh, sm, false)) this.mesh.render(sm, true);
  }

  /** the particles as they are now (`at`: a particle's world position), `step` seconds of the system's clock since the last;
   * `origin`: the FX object's world position (a ribbon attached to it starts there) */
  update(particles: Particle[], at: (p: Particle) => Vector3, step: number, eye: Vector3 | null, origin?: Vector3) {
    const d = this.def;
    this.clock += step;
    if (d.mode === "ribbon") { this.ribbons(particles, at, eye, origin); return; }
    const live = new Set<number>();
    let n = 0;
    for (const p of particles) {
      if (n >= this.slots) break;
      if (!chosen(p.id, d.ratio)) continue;
      live.add(p.id);
      const w = at(p).clone();
      let path = this.paths.get(p.id);
      if (!path) { path = { pts: [w.clone()], ts: [this.clock], r: Math.random() }; this.paths.set(p.id, path); }
      // the head follows the particle; a new point when it is far enough from the last one kept
      if (path.pts.length < 2 || Vector3.Distance(path.pts[1], w) >= d.minVertexDistance) { path.pts.unshift(w); path.ts.unshift(this.clock); }
      else { path.pts[0] = w; path.ts[0] = this.clock; }
      // Size affects Lifetime: × the particle's size (Unity's)
      const keep = d.lifetime * p.lifeTime * (d.sizeAffectsLifetime ? p.size * Math.abs(p.scale.x) : 1);
      while (path.pts.length > 2 && this.clock - path.ts[path.ts.length - 1] > keep) { path.pts.pop(); path.ts.pop(); }
      if (path.pts.length > MAX) { // the point nearest its neighbours goes (never the head or the tail)
        let best = 1, bd = Infinity;
        for (let i = 1; i < path.pts.length - 1; i++) { const dd = Vector3.DistanceSquared(path.pts[i - 1], path.pts[i + 1]); if (dd < bd) { bd = dd; best = i; } }
        path.pts.splice(best, 1); path.ts.splice(best, 1);
      }
      this.write(n++, path.pts, path.r, () => p, eye);
    }
    for (const id of this.paths.keys()) if (!live.has(id)) this.paths.delete(id); // died with its particle
    this.flush(n);
  }

  /** Ribbon mode: the live particles, newest first, into their ribbons (a ribbon with fewer than two points draws nothing) */
  private ribbons(particles: Particle[], at: (p: Particle) => Vector3, eye: Vector3 | null, origin?: Vector3) {
    const d = this.def, count = this.slots, room = this.per - (d.attachRibbonsToTransform ? 1 : 0);
    const lists: Particle[][] = Array.from({ length: count }, () => []);
    // Split Sub Emitter Ribbons: a ribbon for each parent particle (the particles carry it: fx/particles.ts), in turn as
    // the parents come; else the particle's id round the ribbons
    const slotOf = new Map<number, number>();
    const pick = (p: Particle) => { if (!d.splitSubEmitterRibbons) return p.id % count; const par = (p as Particle & { pkParent?: number }).pkParent ?? -1; let k = slotOf.get(par); if (k === undefined && slotOf.size < count) { k = slotOf.size; slotOf.set(par, k); } return k ?? -1; };
    for (const p of [...particles].sort((a, b) => b.id - a.id)) { const k = pick(p); if (k < 0) continue; const l = lists[k]; if (l.length < room) l.push(p); }
    let n = 0;
    for (let k = 0; k < count; k++) {
      const l = lists[k], pts = l.map((p) => at(p).clone());
      // attached: from the FX object, as the newest particle there
      if (d.attachRibbonsToTransform && origin && l.length) { pts.unshift(origin.clone()); l.unshift(l[0]); }
      if (pts.length < 2) continue;
      this.write(n++, pts, ((k + 1) * 0.618034) % 1, (i) => l[i], eye);
    }
    this.flush(n);
  }

  /** `n` ribbons written this frame: what the last frame drew past them collapsed, the buffers sent */
  private flush(n: number) {
    const per = this.per;
    if (n < this.used) { this.pos.fill(0, n * per * 6, this.used * per * 6); this.col.fill(0, n * per * 8, this.used * per * 8); this.lens.fill(per, n, this.used); }
    this.used = n;
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.pos);
    this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.col);
    this.mesh.updateVerticesData(VertexBuffer.UVKind, this.uv);
  }

  /** ribbon `slot`: two vertices a point, across the trail and the view; its unused points on its last one. `of(k)`: the
   * particle point k takes its width and colour from (a trail's: its one particle; a ribbon's: each point's own) */
  private write(slot: number, pts: Vector3[], seed: number, of: (k: number) => Particle, eye: Vector3 | null) {
    const d = this.def, n = pts.length, per = this.per, tint = d.tint ?? WHITE;
    // a point's width (× the particle's size) and colour: the particle's (or white) × Color over Lifetime (at its age) ×
    // the material's tint; × Color over Trail along it
    const sizeOf = (p: Particle) => (d.sizeAffectsWidth === false ? 1 : p.size * Math.abs(p.scale.x));
    const baseOf = (p: Particle): RGBA => {
      const c = p.color, own: RGBA = d.inheritParticleColor ? [c.r, c.g, c.b, c.a] : WHITE;
      const life = d.colorOverLifetime ? colorValueAt(d.colorOverLifetime, p.lifeTime > 0 ? Math.min(1, p.age / p.lifeTime) : 0, seed) : WHITE;
      return [own[0] * life[0] * tint[0], own[1] * life[1] * tint[1], own[2] * life[2] * tint[2], own[3] * life[3] * tint[3]];
    };
    const one = d.mode !== "ribbon", p0 = one ? of(0) : null, size0 = p0 ? sizeOf(p0) : 0, base0 = p0 ? baseOf(p0) : WHITE;
    // the length up to each point (Color and Width over Trail, Stretch's texture: a share of the whole)
    const run = [0]; for (let i = 1; i < n; i++) run.push(run[i - 1] + Vector3.Distance(pts[i - 1], pts[i]));
    const total = run[n - 1] || 1, mode = d.textureMode ?? "stretch";
    const side = new Vector3(), along = new Vector3(), view = new Vector3();
    // its points and one past them (collapsed onto its last: no sliver toward a stale point), and last frame's
    const upto = Math.min(per, Math.max(n + 1, this.lens[slot])); this.lens[slot] = Math.min(per, n + 1);
    for (let i = 0; i < upto; i++) {
      const k = Math.min(i, n - 1), q = pts[k], v = (slot * per + i) * 2, t = run[k] / total;
      const pk = one ? null : of(k), size = pk ? sizeOf(pk) : size0, base = pk ? baseOf(pk) : base0;
      const prev = pts[Math.max(0, k - 1)], next = pts[Math.min(n - 1, k + 1)];
      next.subtractToRef(prev, along);
      if (eye) eye.subtractToRef(q, view); else view.set(0, 1, 0);
      Vector3.CrossToRef(along, view, side);
      const half = (size * valueAt(d.widthOverTrail, t, seed)) / 2, l = side.length(), s = i < n && l > 1e-6 ? half / l : 0;
      this.pos.set([q.x + side.x * s, q.y + side.y * s, q.z + side.z * s, q.x - side.x * s, q.y - side.y * s, q.z - side.z * s], v * 3);
      const tc = d.colorOverTrail ? colorValueAt(d.colorOverTrail, t, seed) : WHITE;
      const [r, g, b, a] = [base[0] * tc[0], base[1] * tc[1], base[2] * tc[2], base[3] * tc[3]];
      this.col.set([r, g, b, a, r, g, b, a], v * 4);
      const u = mode === "tile" ? run[k] : mode === "distribute" ? (n > 1 ? k / (n - 1) : 0) : mode === "repeat" ? k : t;
      this.uv.set([u, 1, u, 0], v * 2);
    }
  }

  dispose() { this.mesh.material?.dispose(); this.mesh.dispose(); }
}
