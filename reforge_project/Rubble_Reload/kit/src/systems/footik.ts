// Kit. Foot IK on the ground (Unity: a Humanoid's IK pass, OnAnimatorIK, setting each foot where a ray down finds the
// ground and lowering the body so the lower foot reaches: the usual "foot placement"; the bones turned by the rig's Two
// Bone IK, scene/ik.ts, as Animation Rigging's Two Bone IK Constraint). Each frame, after the animation, each foot of a
// character is lifted onto what is under it (a stair, a ramp's slope, a block) or let down to it, the hips lowered when a
// foot must reach down, the knee bent the way it already bends; the foot keeps the animation's turn. The animation's
// feet stand on the character's own height (its object's place): a foot is moved by how far the ground under its heel
// or its toe is from there, so on flat ground nothing moves (a stride, a step's lift, an idle stay as animated), and on
// stairs eased by the Ground's Step Smoothing the feet stay on the steps while the body glides. On a slope (given the
// surface's normal, `surfaceAt`) the foot is turned about its ankle to lie along it, at most `maxTilt` (Tyler,
// 2026-12-04: the heel no longer floats on the ramp); a stair's tread is level, so a foot on stairs is never tilted. In
// the air (a jump, a fall) it fades out over 0.15 s.
// The legs are the rig's (scene/humanoid.ts): its rig file's IK feet when it has one, else read by the bones' names.
import type { Scene } from "@babylonjs/core/scene";
import type { Observer } from "@babylonjs/core/Misc/observable";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { solveTwoBone, turnToward } from "../scene/ik";
import { IK_LIMBS, mapHumanoid, mergedRoles, type RigFile } from "../scene/humanoid";
import { smoothDamp } from "./vcam";

export interface FootIKOptions {
  /** the height of the surface under (x, z) at most `below` high (the kit's Ground.heightAt) */
  heightAt(x: number, z: number, below: number): number;
  /** the surface under (x, z), its height and its normal (the kit's Ground.surfaceAt): the feet turned to a slope; none:
   * kept level as animated */
  surfaceAt?(x: number, z: number, below: number): { y: number; normal: { x: number; y: number; z: number } };
  /** the most a foot is turned to a slope (degrees, default 30) */
  maxTilt?: number;
  /** on the ground (the kit's Ground.grounded); in the air the IK fades out. Default: always */
  grounded?: () => boolean;
  /** the character's rig file (its Avatar's parts, its IK limbs: a foot not among them is left alone); none: the legs
   * read by the bones' names, both feet */
  rig?: RigFile | null;
  /** 0…1 (default 1) */
  weight?: number;
  /** the most a foot is lifted (default 0.6 u: above a Ground's 0.45 step) and let down (0.5 u) */
  maxUp?: number; maxDown?: number;
  /** how fast a foot follows the ground let down (s, SmoothDamp; default 0.07); up it follows at once, so a toe never
   * sinks into a riser it swings over */
  downTime?: number;
}

interface Leg { side: string; up: TransformNode; mid: TransformNode; foot: TransformNode; toe: TransformNode | null; lift: number; liftV: { v: number }; at: Vector3; tilt: Vector3 }
interface Wrote { n: TransformNode; r: Quaternion | null; p: Vector3 | null; postR: Quaternion | null; postP: Vector3 | null }

const UP = new Vector3(0, 1, 0);

export class FootIK {
  readonly legs: Leg[] = [];
  readonly hips: TransformNode | null = null;
  /** 0…1, read each frame */
  weight: number;
  /** off: the animation as it is (fading out as in the air) */
  enabled = true;
  /** what the last frame did (tests, the Inspector): each foot's lift (u, by side), the hips' drop, the fade */
  readonly last = { lifts: {} as Record<string, number>, tilts: {} as Record<string, number>, drop: 0, fade: 0 };
  private fade = 0;
  private wrote: Wrote[] = [];
  private obs: Observer<Scene> | null = null;
  private readonly m1 = new Matrix(); private readonly m2 = new Matrix(); private readonly q = new Quaternion();
  private readonly s = new Vector3(); private readonly t = new Vector3();

  /** `model`: the character's object (its bones under it: the starter's Player/Mannequin) */
  constructor(readonly model: TransformNode, private o: FootIKOptions) {
    this.weight = o.weight ?? 1;
    const nodes = model.getDescendants(false, (n) => n instanceof TransformNode) as TransformNode[];
    const idx = new Map<TransformNode, number>(nodes.map((n, i) => [n, i]));
    const byName = new Map<string, TransformNode>();
    for (const n of nodes) if (!byName.has(n.name)) byName.set(n.name, n);
    const roles = mergedRoles(mapHumanoid(nodes.map((n) => ({ name: n.name, parent: idx.get(n.parent as TransformNode) ?? -1 }))), o.rig?.humanoid).roles;
    const feet = o.rig ? new Set<string>(o.rig.ik) : null;
    for (const L of IK_LIMBS) {
      if (!L.foot || (feet && !feet.has(L.end))) continue;
      const up = byName.get(roles[L.up] ?? ""), mid = byName.get(roles[L.mid] ?? ""), foot = byName.get(roles[L.end] ?? "");
      if (!up || !mid || !foot) continue;
      const toe = L.toe ? byName.get(roles[L.toe] ?? "") ?? null : null;
      this.legs.push({ side: L.end.startsWith("Left") ? "left" : "right", up, mid, foot, toe, lift: 0, liftV: { v: 0 }, at: new Vector3(), tilt: new Vector3(0, 1, 0) });
    }
    this.hips = byName.get(roles.Hips ?? "") ?? null;
  }

  /** run after each frame's animations of the scene (after the Animator's own late update); the returned call stops it */
  attach(scene: Scene): () => void {
    this.obs = scene.onAfterAnimationsObservable.add(() => this.update(Math.min(0.1, scene.getEngine().getDeltaTime() / 1000)));
    return () => { if (this.obs) scene.onAfterAnimationsObservable.remove(this.obs); this.obs = null; this.restore(); };
  }

  /** one frame, the animation's pose already on the bones */
  update(dt: number) {
    this.restore();
    if (!this.legs.length) return;
    const on = this.enabled && this.weight > 0 && (this.o.grounded?.() ?? true);
    this.fade = dt > 0 ? Math.min(1, Math.max(0, this.fade + (on ? dt : -dt) / 0.15)) : on ? 1 : this.fade;
    this.last.fade = this.fade;
    const w = Math.min(1, Math.max(0, this.weight)) * this.fade;
    if (w <= 1e-4) { for (const l of this.legs) { l.lift = 0; l.liftV.v = 0; l.tilt.copyFrom(UP); this.last.lifts[l.side] = 0; this.last.tilts[l.side] = 0; } this.last.drop = 0; return; }
    const maxUp = this.o.maxUp ?? 0.6, maxDown = this.o.maxDown ?? 0.5;
    fresh(this.model);
    const baseY = this.model.getAbsolutePosition().y, below = baseY + maxUp + 0.05;
    const maxTilt = ((this.o.maxTilt ?? 30) * Math.PI) / 180, k = dt > 0 ? 1 - Math.exp(-dt / 0.06) : 1;
    // each foot: how far the ground under its heel or its toe (the higher) is from the character's own height; on a
    // slope the toe's ground is read against the slope's own plane (a riser ahead still lifts it, the slope does not)
    let drop = 0;
    for (const l of this.legs) {
      fresh(l.toe ?? l.foot);
      l.at.copyFrom(l.foot.getAbsolutePosition());
      const sf = this.o.surfaceAt?.(l.at.x, l.at.z, below), n = sf?.normal;
      let g = sf ? sf.y : this.o.heightAt(l.at.x, l.at.z, below);
      if (l.toe) {
        const tp = l.toe.getAbsolutePosition();
        const along = n && n.y > 1e-3 ? (-n.x * (tp.x - l.at.x) - n.z * (tp.z - l.at.z)) / n.y : 0;
        g = Math.max(g, this.o.heightAt(tp.x, tp.z, below) - along);
      }
      // the turn to the slope: its normal, at most maxTilt from straight up, eased over about 0.06 s
      const want = this.t.set(0, 1, 0);
      if (n && n.y > 1e-3) {
        want.set(n.x, n.y, n.z).normalize();
        const a = Math.acos(Math.min(1, want.y));
        if (a > maxTilt) { const hx = want.x, hz = want.z, hl = Math.hypot(hx, hz) || 1; want.set((hx / hl) * Math.sin(maxTilt), Math.cos(maxTilt), (hz / hl) * Math.sin(maxTilt)); }
      }
      l.tilt.addInPlace(want.subtract(l.tilt).scaleInPlace(k)).normalize();
      const goal = Math.min(maxUp, Math.max(-maxDown, g - baseY));
      if (goal >= l.lift || dt <= 0) { l.lift = goal; l.liftV.v = 0; } else l.lift = smoothDamp(l.lift, goal, l.liftV, this.o.downTime ?? 0.07, dt);
      drop = Math.min(drop, l.lift * w);
    }
    // the hips lowered as far as the lower foot must go down (its foot then lands where the animation put it, relative)
    if (this.hips && drop < -1e-5) {
      const h = this.hips, par = h.parent as TransformNode | null;
      this.note(h, false);
      const d = par ? Vector3.TransformNormal(UP.scale(drop), par.computeWorldMatrix(true).invertToRef(this.m1)) : UP.scale(drop);
      h.position.addInPlace(d);
    }
    this.last.drop = drop;
    // each leg reaches its foot's place on the ground; the knee bends the way it bends now; the foot keeps its turn
    for (const l of this.legs) {
      const lift = l.lift * w; this.last.lifts[l.side] = lift;
      const tilt = Vector3.Lerp(UP, l.tilt, w).normalize(), tilting = tilt.y < 1 - 1e-7;
      this.last.tilts[l.side] = (Math.acos(Math.min(1, tilt.y)) * 180) / Math.PI;
      const reach = Math.abs(lift - drop) >= 1e-4;
      if (!reach && !tilting) continue;
      fresh(l.foot);
      if (reach) this.reach(l, lift);
      if (tilting) { this.note(l.foot, true); const p = l.foot.getAbsolutePosition().clone(); turnToward(l.foot, p.add(UP), p.add(tilt)); }
    }
    for (const x of this.wrote) { x.postR = x.r ? (x.n.rotationQuaternion ?? Quaternion.FromEulerVector(x.n.rotation)).clone() : null; x.postP = x.p ? x.n.position.clone() : null; }
  }

  /** a leg reaching its foot's place `lift` above the animation's (the hips already lowered): the knee bent the way
   * it bends now, the foot keeping the turn the animation gave it */
  private reach(l: Leg, lift: number) {
    const footW = l.foot.getWorldMatrix().clone();
    const pa = l.up.getAbsolutePosition(), pb = l.mid.getAbsolutePosition(), pc = l.foot.getAbsolutePosition();
    const bend = pb.subtract(pa.add(pc).scale(0.5));
    const pole = bend.lengthSquared() > 1e-8 ? pb.add(bend.normalize().scale(0.5)) : pb.add(this.model.getDirection(new Vector3(0, 0, 1)).scale(0.5));
    this.note(l.up, true); this.note(l.mid, true); this.note(l.foot, true);
    solveTwoBone(l.up, l.mid, l.foot, l.at.add(UP.scale(lift)), pole);
    const par = l.foot.parent as TransformNode | null;
    if (par) {
      par.computeWorldMatrix(true).invertToRef(this.m1);
      footW.multiplyToRef(this.m1, this.m2);
      this.m2.decompose(this.s, this.q, this.t);
      (l.foot.rotationQuaternion ??= new Quaternion()).copyFrom(this.q);
      l.foot.computeWorldMatrix(true);
    }
  }

  /** a node about to be changed: what it was, given back next frame if the animation did not write it again */
  private note(n: TransformNode, rot: boolean) {
    let x = this.wrote.find((w) => w.n === n);
    if (!x) { x = { n, r: null, p: null, postR: null, postP: null }; this.wrote.push(x); }
    if (rot && !x.r) x.r = (n.rotationQuaternion ?? Quaternion.FromEulerVector(n.rotation)).clone();
    if (!rot && !x.p) x.p = n.position.clone();
  }

  /** last frame's changes taken back where the animation left them (a pose no clip writes each frame: not turned twice) */
  private restore() {
    for (const x of this.wrote) {
      if (x.r && x.postR && x.n.rotationQuaternion && x.n.rotationQuaternion.equalsWithEpsilon(x.postR, 1e-7)) x.n.rotationQuaternion.copyFrom(x.r);
      if (x.p && x.postP && x.n.position.equalsWithEpsilon(x.postP, 1e-7)) x.n.position.copyFrom(x.p);
    }
    this.wrote.length = 0;
  }
}

/** a node's world matrix made again from the top down (its ancestors moved this frame: the player walked) */
function fresh(n: TransformNode) {
  const chain: TransformNode[] = [];
  for (let p: TransformNode | null = n; p; p = p.parent as TransformNode | null) chain.push(p);
  for (let i = chain.length - 1; i >= 0; i--) chain[i].computeWorldMatrix(true);
}
