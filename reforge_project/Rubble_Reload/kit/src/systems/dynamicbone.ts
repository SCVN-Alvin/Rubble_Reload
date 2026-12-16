// Dynamic Bone (Will Hong's Unity asset, the common jiggle for chubby bellies, cheeks, tails, hair): each root's chain of
// bones is a chain of particles; the root follows the animation, each further one keeps its world place from the last
// frame (so it lags when the body moves), slowed by Damping, pulled back to its animated place by Elasticity, kept
// within a cone of it by Stiffness and at its bone's length; then each bone is turned to point at its child's particle.
// Unity's UpdateParticles1 / UpdateParticles2 / ApplyParticlesToTransforms at Update Rate steps a second (found
// 2026-12-14: the game's chubby cats jiggle their L/R_Belly and L/R_Cheek this way). Where the kit differs: no colliders
// (Radius, Friction, Colliders), no distribution curves (the values are the same along a chain), Gravity is added as a
// force (Unity takes out the part the rest pose already points along it), Freeze Axis and Distant Disable left out.
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Observer } from "@babylonjs/core/Misc/observable";

export interface DynamicBoneDef {
  /** Unity's Roots: each the first bone of a chain (a path, or a bone's name found under this object) */
  roots: string[];
  /** steps a second (Unity's Update Rate, 60) */
  updateRate: number;
  damping: number; elasticity: number; stiffness: number;
  /** how much of the whole object's own move the particles take with them (0: they lag behind it all) */
  inert: number;
  /** a virtual bone this long past each chain's last (0: none), along its last bone */
  endLength: number;
  /** a virtual end bone at this place in the last bone's own frame and units, when it has no child (the model lost its
   * end bones: their Position as Unity has it); Unity's End Offset is in the component object's frame (the kit differs) */
  endOffsetX: number; endOffsetY: number; endOffsetZ: number;
  gravityX: number; gravityY: number; gravityZ: number;
  forceX: number; forceY: number; forceZ: number;
  /** 0 … 1: how much of the jiggle shows (Unity's Blend Weight) */
  blendWeight: number;
}

export const DYNAMIC_BONE_DEFAULTS: DynamicBoneDef = {
  roots: [], updateRate: 60, damping: 0.1, elasticity: 0.1, stiffness: 0.1, inert: 0, endLength: 0, endOffsetX: 0, endOffsetY: 0, endOffsetZ: 0,
  gravityX: 0, gravityY: 0, gravityZ: 0, forceX: 0, forceY: 0, forceZ: 0, blendWeight: 1,
};

interface Particle {
  node: TransformNode | null; // null: the virtual end
  parent: number;
  children: number;
  pos: Vector3; prev: Vector3;
  /** the node's rest local place and turn, put back before each frame's animation */
  restPos: Vector3; restRot: Quaternion | null;
  /** its animated world place this frame (a virtual end: along its parent's bone) */
  at: Vector3;
  endOffset: Vector3; // a virtual end: its offset in its parent's frame
}

const tmpM = new Matrix();

export class DynamicBone {
  private ps: Particle[] = [];
  private time = 0;
  private objPrev = new Vector3();
  private fresh = true;
  private before: Observer<Scene> | null = null;
  private after: Observer<Scene> | null = null;

  constructor(private scene: Scene, private owner: TransformNode, roots: TransformNode[], private d: DynamicBoneDef) {
    for (const r of roots) this.add(r, -1);
    this.before = scene.onBeforeAnimationsObservable.add(() => this.restore());
    // after the frame's animations and the Animator's layers (attached when the scene started, so run before this)
    this.after = scene.onAfterAnimationsObservable.add(() => this.step(scene.getEngine().getDeltaTime() / 1000));
  }

  get particles(): number { return this.ps.length; }

  private add(n: TransformNode, parent: number) {
    const i = this.ps.length;
    const rot = n.rotationQuaternion ? n.rotationQuaternion.clone() : null;
    this.ps.push({ node: n, parent, children: 0, pos: new Vector3(), prev: new Vector3(), restPos: n.position.clone(), restRot: rot, at: new Vector3(), endOffset: Vector3.Zero() });
    if (parent >= 0) this.ps[parent].children++;
    const kids = n.getChildTransformNodes(true);
    if (kids.length) for (const k of kids) this.add(k, i);
    else if (this.d.endLength > 0 || this.d.endOffsetX || this.d.endOffsetY || this.d.endOffsetZ) {
      // Unity's: End Length goes on past the bone, that many times its length from its parent; else End Offset
      let off: Vector3;
      if (this.d.endLength > 0) {
        const pp = n.parent as TransformNode | null; n.computeWorldMatrix(true);
        const b = n.getAbsolutePosition(), a = pp ? (pp.computeWorldMatrix(true), pp.getAbsolutePosition()) : b.subtract(Vector3.Right());
        off = Vector3.TransformCoordinates(b.scale(2).subtract(a), n.getWorldMatrix().clone().invert()).scale(this.d.endLength);
      } else off = new Vector3(this.d.endOffsetX, this.d.endOffsetY, this.d.endOffsetZ);
      this.ps.push({ node: null, parent: i, children: 0, pos: new Vector3(), prev: new Vector3(), restPos: Vector3.Zero(), restRot: null, at: new Vector3(), endOffset: off });
      this.ps[i].children++;
    }
  }

  /** each bone back to its rest pose, so the animation (or nothing) poses it afresh and the jiggle never builds up */
  private restore() {
    if (!this.owner.isEnabled()) { this.fresh = true; return; }
    for (const p of this.ps) if (p.node) {
      p.node.position.copyFrom(p.restPos);
      if (p.restRot) (p.node.rotationQuaternion ??= new Quaternion()).copyFrom(p.restRot);
    }
  }

  private fetch() {
    for (const p of this.ps) {
      if (p.node) { p.node.computeWorldMatrix(true); p.at.copyFrom(p.node.getAbsolutePosition()); }
      else { const q = this.ps[p.parent].node!; Vector3.TransformCoordinatesToRef(p.endOffset, q.getWorldMatrix(), p.at); }
    }
  }

  private reset() {
    this.fetch();
    for (const p of this.ps) { p.pos.copyFrom(p.at); p.prev.copyFrom(p.at); }
    this.objPrev.copyFrom(this.owner.getAbsolutePosition()); this.time = 0; this.fresh = false;
  }

  step(dt: number) {
    if (!this.ps.length || !this.owner.isEnabled()) { this.fresh = true; return; }
    this.owner.computeWorldMatrix(true);
    if (this.fresh) { this.reset(); return; }
    const objNow = this.owner.getAbsolutePosition(), move = objNow.subtract(this.objPrev);
    this.objPrev.copyFrom(objNow);
    // a jump across the map (put somewhere, turned on again): start again, no whip
    if (move.length() > 2) { this.reset(); return; }
    this.fetch();
    const rate = this.d.updateRate > 0 ? this.d.updateRate : 60, ts = 1 / rate;
    this.time += Math.min(dt, 0.1);
    let loops = 0;
    while (this.time >= ts) { this.time -= ts; if (++loops >= 3) { this.time = 0; break; } }
    if (loops > 0) for (let i = 0; i < loops; i++) { this.update1(move.scale(1 / loops), i); this.update2(); }
    else this.skip(move);
    this.apply();
  }

  private update1(move: Vector3, loop: number) {
    const d = this.d, force = new Vector3(d.gravityX + d.forceX, d.gravityY + d.forceY, d.gravityZ + d.forceZ);
    const rmove = move.scale(d.inert);
    for (const p of this.ps) {
      if (p.parent >= 0) {
        const v = p.pos.subtract(p.prev);
        p.prev.copyFrom(p.pos).addInPlace(rmove);
        p.pos.addInPlace(v.scaleInPlace(1 - d.damping)).addInPlace(force).addInPlace(rmove);
      } else { p.prev.copyFrom(p.pos); p.pos.copyFrom(p.at); }
    }
    void loop;
  }

  /** Unity's UpdateParticles2: back toward the animated pose (Elasticity), within Stiffness of it, at the bone's length */
  private update2() {
    const d = this.d, stiff = 1 + (d.stiffness - 1) * d.blendWeight;
    for (let i = 1; i < this.ps.length; i++) {
      const p = this.ps[i]; if (p.parent < 0) continue; const p0 = this.ps[p.parent];
      const restLen = Vector3.Distance(p0.at, p.at);
      if (stiff > 0 || d.elasticity > 0) {
        // the parent bone's animated frame moved to its particle: where this one would rest
        const restPos = this.restAt(p, p0);
        const dd = restPos.subtract(p.pos); p.pos.addInPlace(dd.scale(d.elasticity));
        if (stiff > 0) {
          const d2 = restPos.subtract(p.pos), len = d2.length(), max = restLen * (1 - stiff) * 2;
          if (len > max && len > 0) p.pos.addInPlace(d2.scale((len - max) / len));
        }
      }
      this.keepLength(p, p0, restLen);
    }
  }

  private restAt(p: Particle, p0: Particle): Vector3 {
    // p0's world matrix with its place swapped for its particle: p's animated offset from p0, put at p0's particle
    return p0.pos.add(p.at.subtract(p0.at));
  }

  private keepLength(p: Particle, p0: Particle, restLen: number) {
    const dd = p0.pos.subtract(p.pos), l = dd.length();
    if (l > 0) p.pos.addInPlace(dd.scale((l - restLen) / l));
  }

  /** a frame with no step: carried along with the object, still kept in shape */
  private skip(move: Vector3) {
    for (const p of this.ps) {
      if (p.parent >= 0) { p.prev.addInPlace(move); p.pos.addInPlace(move); }
      else { p.prev.copyFrom(p.pos); p.pos.copyFrom(p.at); }
    }
    for (let i = 1; i < this.ps.length; i++) {
      const p = this.ps[i]; if (p.parent < 0) continue; const p0 = this.ps[p.parent];
      this.keepLength(p, p0, Vector3.Distance(p0.at, p.at));
    }
  }

  /** Unity's ApplyParticlesToTransforms: each bone with one child turned so its child points at the child's particle */
  private apply() {
    const w = Math.max(0, Math.min(1, this.d.blendWeight));
    for (let i = 1; i < this.ps.length; i++) {
      const p = this.ps[i]; if (p.parent < 0) continue; const p0 = this.ps[p.parent]; const b = p0.node!;
      if (p0.children <= 1) {
        const par = b.parent as TransformNode | null;
        const want = Vector3.Lerp(p.at, p.pos, w);
        const v = p.at.subtract(p0.at), v2 = want.subtract(p0.pos);
        if (v.lengthSquared() > 1e-12 && v2.lengthSquared() > 1e-12) {
          // both ways in the parent's own frame (its scale and any mirror taken out), then the turn added to the local turn
          let a = v, c = v2;
          if (par) { par.getWorldMatrix().invertToRef(tmpM); a = Vector3.TransformNormal(v, tmpM); c = Vector3.TransformNormal(v2, tmpM); }
          a.normalize(); c.normalize();
          const q = new Quaternion(); Quaternion.FromUnitVectorsToRef(a, c, q);
          const local = b.rotationQuaternion ?? Quaternion.FromEulerVector(b.rotation);
          b.rotationQuaternion = q.multiply(local);
          b.computeWorldMatrix(true);
        }
      }
      if (p.node) { p.node.computeWorldMatrix(true); }
    }
  }

  dispose() {
    this.restore();
    if (this.before) this.scene.onBeforeAnimationsObservable.remove(this.before);
    if (this.after) this.scene.onAfterAnimationsObservable.remove(this.after);
    this.before = this.after = null;
  }
}

/** the chains' first bones: each entry a path (`node`), else a bone's name found under the owner */
export function findRoots(owner: TransformNode, entries: string[], node: (p: string) => TransformNode | null | undefined): TransformNode[] {
  const all = owner.getChildTransformNodes(false), out: TransformNode[] = [];
  for (const e of entries) {
    const s = (e ?? "").trim(); if (!s) continue;
    const n = node(s) ?? all.find((t) => t.name === s || t.name.endsWith("/" + s)) ?? all.find((t) => t.name.split(/[:|]/).pop() === s);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}
