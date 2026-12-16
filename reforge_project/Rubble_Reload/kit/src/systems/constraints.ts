// Kit. Unity's Constraints (Position, Rotation, Scale, Parent, Aim and Look At Constraint): an object made to follow,
// turn with, scale with, ride on or point at its Sources, each source by its own weight, the whole by the Weight
// (0: where it stands at rest, its place as laid out). Applied every frame after the animations have moved everything
// (Unity evaluates them after the Animator), so an object can ride a character's hand bone or a head can turn to the
// player. As Unity's:
// - Sources: objects (or bones) with a weight each; the target is their weighted mean;
// - Maintain Offset (Animation Rigging's word; Unity's Constraint components do it with Activate): the offset it stands
//   at from its sources at the start is kept; off, the offset fields are used (Unity's Position / Rotation Offset);
// - the axes (Unity's Freeze Position / Rotation / Scaling Axes): a ticked axis follows, an unticked one stays at rest;
// - Aim: its Aim Vector pointed at the sources, its Up Vector toward the World Up (the scene's up, an object, an
//   object's own up, or none); Look At: its forward (+Z) at the sources, a Roll about it, and an up object if wanted.
// Not Unity's: the At Rest values are the object's own as laid out (not fields of their own), and there is no Lock
// (Unity's Lock lets its offsets be edited by moving the object; here they are fields, or Maintain Offset).
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";

export type ConstraintKind = "position" | "rotation" | "scale" | "parent" | "aim" | "lookat";
export interface ConstraintDef {
  /** Unity's Constraint Active: off, it does nothing (the object stays where it was last put) */
  active: boolean;
  /** 0 … 1: how far from its rest toward the target */
  weight: number;
  /** the objects it follows (paths; a character's bones too) and each one's weight (missing: 1) */
  sources: string[]; weights: number[];
  /** the offset it stands at from its sources at the start kept; off: the offset fields */
  keepOffset: boolean;
  /** Position / Parent: a translation offset (u; Position: in the world, Parent: in the source's space) */
  offsetX: number; offsetY: number; offsetZ: number;
  /** Rotation / Parent / Aim / Look At: a rotation offset (degrees, in its own space) */
  rotX: number; rotY: number; rotZ: number;
  /** Scale: the scale offset (times the sources') */
  sclX: number; sclY: number; sclZ: number;
  /** Position / Scale / Parent: the axes of the position (or scale) it follows (Unity's Freeze Position Axes) */
  x: boolean; y: boolean; z: boolean;
  /** Rotation / Parent / Aim: the axes of its rotation (Unity's Freeze Rotation Axes) */
  rx: boolean; ry: boolean; rz: boolean;
  /** Aim: its own axis pointed at the sources and the one kept up ("+x", "-x", "+y", "-y", "+z", "-z") */
  aim: string; up: string;
  /** Aim: the world's up for its Up Vector: "scene" (+Y), "object" (toward the up object), "objectRotation" (the up
   * object's own Up Vector axis), "none" (it keeps its own up as near as it can); Look At: "scene" or "object" */
  worldUp: string;
  /** the World Up Object (Aim's Object Up and Object Rotation Up; Look At's Use Up Object) */
  upObject: string;
  /** Look At: the roll about its forward (degrees) */
  roll: number;
}

export const CONSTRAINT_DEFAULTS: ConstraintDef = {
  active: true, weight: 1, sources: [], weights: [], keepOffset: false,
  offsetX: 0, offsetY: 0, offsetZ: 0, rotX: 0, rotY: 0, rotZ: 0, sclX: 1, sclY: 1, sclZ: 1,
  x: true, y: true, z: true, rx: true, ry: true, rz: true,
  aim: "+z", up: "+y", worldUp: "scene", upObject: "", roll: 0,
};

const D2R = Math.PI / 180;
const AXES: Record<string, Vector3> = { "+x": new Vector3(1, 0, 0), "-x": new Vector3(-1, 0, 0), "+y": new Vector3(0, 1, 0), "-y": new Vector3(0, -1, 0), "+z": new Vector3(0, 0, 1), "-z": new Vector3(0, 0, -1) };
const axis = (s: string, fb: string) => AXES[s] ?? AXES[fb];

/** a node's world matrix now: its parents' worked out first, top down (after the animations moved them this frame) */
export function worldNow(n: Node): Matrix {
  const chain: Node[] = [];
  for (let x: Node | null = n; x; x = x.parent) chain.push(x);
  for (let i = chain.length - 1; i >= 0; i--) (chain[i] as TransformNode).computeWorldMatrix?.(true);
  return (n as TransformNode).getWorldMatrix?.() ?? Matrix.Identity();
}
const rotM = (q: Quaternion) => Matrix.Compose(Vector3.One(), q, Vector3.Zero());
const trs = (m: Matrix) => { const s = new Vector3(), q = new Quaternion(), p = new Vector3(); m.decompose(s, q, p); return { s, q, p }; };
/** the rotation turning `a` (local aim) onto `f` and `b` (local up) as near onto `u` as it can: rows of the two frames */
function frame(a: Vector3, b: Vector3, f: Vector3, u: Vector3): Quaternion | null {
  const fa = a.normalizeToNew(), fb = b.subtract(fa.scale(Vector3.Dot(b, fa)));
  if (fb.lengthSquared() < 1e-10) return null; fb.normalize();
  const ff = f.normalizeToNew();
  let fu = u.subtract(ff.scale(Vector3.Dot(u, ff)));
  // (the up along the aim: any up across it, the nearest of the world's axes)
  if (fu.lengthSquared() < 1e-8) { const alt = Math.abs(ff.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1); fu = alt.subtract(ff.scale(Vector3.Dot(alt, ff))); }
  fu.normalize();
  const c = Vector3.Cross(fa, fb), w = Vector3.Cross(ff, fu);
  const L = Matrix.FromValues(fa.x, fa.y, fa.z, 0, fb.x, fb.y, fb.z, 0, c.x, c.y, c.z, 0, 0, 0, 0, 1);
  const W = Matrix.FromValues(ff.x, ff.y, ff.z, 0, fu.x, fu.y, fu.z, 0, w.x, w.y, w.z, 0, 0, 0, 0, 1);
  return Quaternion.FromRotationMatrix(L.transpose().multiply(W));
}
/** the weighted mean of rotations (each turned to the first's side: a quaternion and its negative are the same turn) */
function meanRot(qs: Quaternion[], ws: number[]): Quaternion {
  const out = new Quaternion(0, 0, 0, 0), q0 = qs[0];
  qs.forEach((q, i) => { const s = Quaternion.Dot(q0, q) < 0 ? -ws[i] : ws[i]; out.x += q.x * s; out.y += q.y * s; out.z += q.z * s; out.w += q.w * s; });
  return out.length() < 1e-9 ? q0.clone() : out.normalize();
}
const lerpAngle = (a: number, b: number, w: number) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * w; };

export class Constraint {
  /** at rest: its own place, turn and size as laid out (Unity's At Rest) */
  private p0: Vector3; private q0: Quaternion; private s0: Vector3;
  /** Maintain Offset's offsets, measured at the start: Position's (world), Rotation's and Aim's (a rotation in its own
   * space), Scale's (a ratio), Parent's (each source's: its matrix in the source's space) */
  private posOff = Vector3.Zero(); private rotOff = Matrix.Identity(); private sclOff = Vector3.One(); private parOff: Matrix[] = [];
  /** the sources' paths it measured the offsets for (a source changed in the play-test: measured again) */
  private measured = "";
  constructor(readonly kind: ConstraintKind, readonly node: TransformNode, public d: ConstraintDef, private find: (path: string) => TransformNode | null | undefined) {
    this.p0 = node.position.clone(); this.q0 = (node.rotationQuaternion ?? Quaternion.FromEulerVector(node.rotation)).clone(); this.s0 = node.scaling.clone();
    if (d.keepOffset) this.measure();
  }
  /** the sources found, with their weights (a weight of 0 or less, or a path not found: left out) */
  private sources(): { n: TransformNode; w: number; i: number }[] {
    const out: { n: TransformNode; w: number; i: number }[] = [];
    (this.d.sources ?? []).forEach((p, i) => { const n = p ? this.find(p) : null, w = Number(this.d.weights?.[i] ?? 1); if (n && n !== this.node && Number.isFinite(w) && w > 0) out.push({ n, w, i }); });
    return out;
  }
  /** the target's world rotation for Aim and Look At (no offset), from where the object stands now */
  private aimRot(at: Vector3, me: { q: Quaternion; p: Vector3 }, src: { n: TransformNode; w: number }[]): Quaternion | null {
    const look = this.kind === "lookat", tw = src.reduce((a, s) => a + s.w, 0);
    const target = src.reduce((a, s) => a.addInPlace(worldNow(s.n).getTranslation().scale(s.w / tw)), Vector3.Zero());
    const dir = target.subtract(at); if (dir.lengthSquared() < 1e-10) return null;
    const aimL = look ? AXES["+z"] : axis(this.d.aim, "+z"), upL0 = look ? AXES["+y"] : axis(this.d.up, "+y");
    const upObj = this.d.upObject ? this.find(this.d.upObject) : null, how = look ? (upObj && this.d.worldUp === "object" ? "object" : "scene") : this.d.worldUp;
    let up = new Vector3(0, 1, 0);
    if (how === "object" && upObj) up = worldNow(upObj).getTranslation().subtract(at);
    else if (how === "objectRotation" && upObj) up = Vector3.TransformNormal(upL0, rotM(trs(worldNow(upObj)).q));
    else if (how === "none") up = Vector3.TransformNormal(upL0, rotM(me.q));
    const q = frame(aimL, upL0, dir, up); if (!q) return null;
    // Look At's Roll: about its own forward, before it is pointed
    return look && this.d.roll ? Quaternion.FromRotationMatrix(rotM(Quaternion.RotationAxis(AXES["+z"], this.d.roll * D2R)).multiply(rotM(q))) : q;
  }
  /** Maintain Offset: how it stands against its sources now (called at the start, with everything at rest) */
  measure() {
    const src = this.sources(); this.measured = src.map((s) => s.i + ":" + this.d.sources[s.i]).join("|");
    if (!src.length) return;
    const W = worldNow(this.node), me = trs(W), tw = src.reduce((a, s) => a + s.w, 0);
    const ws = src.map((s) => trs(worldNow(s.n)));
    switch (this.kind) {
      case "position": this.posOff = me.p.subtract(ws.reduce((a, t, i) => a.addInPlace(t.p.scale(src[i].w / tw)), Vector3.Zero())); break;
      case "rotation": { const m = meanRot(ws.map((t) => t.q), src.map((s) => s.w)); this.rotOff = rotM(me.q).multiply(rotM(m).invert()); break; }
      case "scale": { const s = ws.reduce((a, t, i) => a.addInPlace(t.s.scale(src[i].w / tw)), Vector3.Zero()); this.sclOff = new Vector3(me.s.x / (s.x || 1), me.s.y / (s.y || 1), me.s.z / (s.z || 1)); break; }
      case "parent": { const mine = Matrix.Compose(Vector3.One(), me.q, me.p); this.parOff = []; src.forEach((s, i) => { this.parOff[s.i] = mine.multiply(Matrix.Compose(Vector3.One(), ws[i].q, ws[i].p).invert()); }); break; }
      case "aim": case "lookat": { const q = this.aimRot(me.p, me, src); this.rotOff = q ? rotM(me.q).multiply(rotM(q).invert()) : Matrix.Identity(); break; }
    }
  }
  /** the object put where its sources say, this frame */
  apply() {
    const d = this.d, n = this.node;
    if (!d.active) return;
    const src = this.sources(), w = Math.max(0, Math.min(1, Number(d.weight) || 0));
    const posK = this.kind === "position" || this.kind === "parent", rotK = this.kind !== "position" && this.kind !== "scale", sclK = this.kind === "scale";
    // no source (or none weighs anything) or no weight: at rest, as Unity's
    if (!src.length || w <= 0) { this.put(posK ? this.p0 : null, rotK ? this.q0 : null, sclK ? this.s0 : null, 1); return; }
    if (d.keepOffset && this.measured !== src.map((s) => s.i + ":" + d.sources[s.i]).join("|")) {
      // (a source changed while playing: measured from its rest, as the start does)
      this.put(posK ? this.p0 : null, rotK ? this.q0 : null, sclK ? this.s0 : null, 1); this.measure();
    }
    const tw = src.reduce((a, s) => a + s.w, 0);
    const me = trs(worldNow(n)), ws = src.map((s) => trs(worldNow(s.n)));
    let pT = me.p, qT = me.q, sT = me.s;
    const offR = () => (d.keepOffset ? this.rotOff : rotM(Quaternion.FromEulerAngles(d.rotX * D2R, d.rotY * D2R, d.rotZ * D2R)));
    switch (this.kind) {
      case "position": pT = ws.reduce((a, t, i) => a.addInPlace(t.p.scale(src[i].w / tw)), Vector3.Zero()).addInPlace(d.keepOffset ? this.posOff : new Vector3(d.offsetX, d.offsetY, d.offsetZ)); break;
      case "rotation": qT = Quaternion.FromRotationMatrix(offR().multiply(rotM(meanRot(ws.map((t) => t.q), src.map((s) => s.w))))); break;
      case "scale": { const s = ws.reduce((a, t, i) => a.addInPlace(t.s.scale(src[i].w / tw)), Vector3.Zero()), o = d.keepOffset ? this.sclOff : new Vector3(d.sclX, d.sclY, d.sclZ); sT = new Vector3(s.x * o.x, s.y * o.y, s.z * o.z); break; }
      case "parent": {
        // each source's own: the offset in its space, carried by it; then their weighted mean
        const ps: Vector3[] = [], qs: Quaternion[] = [];
        const fixed = Matrix.Compose(Vector3.One(), Quaternion.FromEulerAngles(d.rotX * D2R, d.rotY * D2R, d.rotZ * D2R), new Vector3(d.offsetX, d.offsetY, d.offsetZ));
        src.forEach((s, i) => { const m = (d.keepOffset ? this.parOff[s.i] ?? Matrix.Identity() : fixed).multiply(Matrix.Compose(Vector3.One(), ws[i].q, ws[i].p)), t = trs(m); ps.push(t.p); qs.push(t.q); });
        pT = ps.reduce((a, p, i) => a.addInPlace(p.scale(src[i].w / tw)), Vector3.Zero()); qT = meanRot(qs, src.map((s) => s.w));
        break;
      }
      case "aim": case "lookat": { const q = this.aimRot(me.p, me, src); if (!q) return; qT = Quaternion.FromRotationMatrix(offR().multiply(rotM(q))); break; }
    }
    // the world target in its parent's space (its own place, turn and size)
    const P = n.parent ? worldNow(n.parent) : Matrix.Identity(), L = trs(Matrix.Compose(sT, qT, pT).multiply(P.clone().invert()));
    this.put(posK ? L.p : null, rotK ? L.q : null, sclK ? L.s : null, w);
  }
  /** its own place, turn and size set toward these by the weight, on the axes it follows (the others at rest) */
  private put(p: Vector3 | null, q: Quaternion | null, s: Vector3 | null, w: number) {
    const d = this.d, n = this.node, p0 = this.p0, s0 = this.s0, q0 = this.q0;
    const mix = (a: number, b: number, on: boolean) => (on ? a + (b - a) * w : a);
    if (p) n.position.set(mix(p0.x, p.x, d.x !== false), mix(p0.y, p.y, d.y !== false), mix(p0.z, p.z, d.z !== false));
    if (s) n.scaling.set(mix(s0.x, s.x, d.x !== false), mix(s0.y, s.y, d.y !== false), mix(s0.z, s.z, d.z !== false));
    if (q) {
      const all = this.kind === "lookat" || (d.rx !== false && d.ry !== false && d.rz !== false);
      n.rotationQuaternion ??= new Quaternion();
      if (all) Quaternion.SlerpToRef(q0, q, w, n.rotationQuaternion);
      else {
        // (an axis left out: its angle at rest, the others turned toward the target's, as Unity's Freeze Rotation Axes)
        const e0 = q0.toEulerAngles(), e = q.toEulerAngles();
        Quaternion.FromEulerAnglesToRef(d.rx !== false ? lerpAngle(e0.x, e.x, w) : e0.x, d.ry !== false ? lerpAngle(e0.y, e.y, w) : e0.y, d.rz !== false ? lerpAngle(e0.z, e.z, w) : e0.z, n.rotationQuaternion);
      }
    }
    n.computeWorldMatrix(true);
  }
  /** back at rest (the component taken off) */
  release() { const n = this.node; n.position.copyFrom(this.p0); n.scaling.copyFrom(this.s0); n.rotationQuaternion ??= new Quaternion(); n.rotationQuaternion.copyFrom(this.q0); }
}
