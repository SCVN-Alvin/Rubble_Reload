// Kit. Unity's Rigidbody as a playable needs it, without a physics engine (CLAUDE.md: no engine outside the Smash Down
// family): a crate, a barrel, a ball, a stack of boxes the player pushes about. Each body is a box (its meshes' bounds) or
// a sphere; the player pushes it (as the Ball: out of its way, sent on a little faster, `kick`); bodies push each other,
// the heavier (`mass`) moving less, with a bounce between them; walls (the Wall layer) and anything drawn too high to
// slide onto stop it, bouncing (`bounce`); `drag` slows it. With `gravity` it keeps to what is drawn under it, or to the
// top of a body under it (a box on a box: it rides along on it), falls off an edge or when the body under it is pushed
// away, and lands bouncing a little (`restitution`). A box falling with some speed tumbles over its leading edge and
// lands on a face (`tumble`); a sphere rolls. `kinematic`: moved by an animation or the code, it pushes the others and
// is not pushed. Its object stands in world space (under a root that does not move).
// A box pushed or hit hard enough tips over on the ground (`topple`): it turns about its bottom edge, gravity pulling it
// back or over its balance point, and either rocks back upright or comes down on its side (a tall barrel, a sign; any box
// with "any"). Joints (Unity's Hinge Joint and a rope, `joint`): a hinged body (a door, a gate) only turns about an
// upright axis at its pivot or one of its edges, pushed round by the player and the other bodies, between its limits,
// sprung back to where it stood if `spring`; a body on a rope keeps within `length` of what it is tied to (`connected`,
// which may move: dragged behind the player) or of where it stood, hanging and swinging from it in the air. A box pushed
// slowly off an edge (its middle past it, part of it still on) tips over the edge, turning about it as gravity pulls, and
// leaves it falling and turning (`tumble`). A rope between two bodies pulls both, by their weights. Unity's Fixed Joint
// (`joint` "fixed"): it keeps where it stood and its turn against what it is tied to (`connected`: another body, the two
// then moving as one, each pushed as the pair's weight; an object it is carried with; nothing: where it stood), until a
// push or a pull past its Break Force breaks it ("jointBreak"). Its collider's Physic Material (systems/physmat.ts): its
// Bounciness off walls, bodies and the ground, its Dynamic Friction slowing it on what it slides on. A Capsule Collider
// is its box (its radius round, its height along its Direction). Not simulated: friction between stacked boxes beyond
// riding along; a hinge's axis on another moving body; Static Friction; a Fixed Joint's Break Torque.
import { Quaternion, Vector3, Matrix } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Zones } from "./zones";
import type { Zone } from "../scene/layout";
import type { Ground } from "./ground";
import type { Pusher } from "./ball";
import { bounceOf, frictionOf, type PhysMat } from "./physmat";

export interface BodyDef {
  /** without a collider of its own (Unity's Rigidbody always takes its colliders' shape: a Box or Sphere Collider on its
   * object, not Is Trigger, wins): "auto" (a sphere when its bounds are about as wide as high and deep and its name says
   * ball, else a box), "box", "sphere" */
  shape: string;
  /** its weight against another body's (1: a crate) */
  mass: number;
  /** the share of its speed lost each second (0.9: most of it gone after a second; Unity's Drag) */
  drag: number;
  /** the share of its speed kept off a wall or another body */
  bounce: number;
  /** the share of its fall kept as it lands (0: it stops dead) */
  restitution: number;
  /** it falls (Unity's Use Gravity) */
  gravity: boolean;
  /** moved by an animation or the code: it pushes, it is not pushed (Unity's Is Kinematic) */
  kinematic: boolean;
  /** the player pushes it */
  pushable: boolean;
  /** its push over the player's speed (1.1: a tenth faster) */
  kick: number;
  /** a box falling with speed tumbles and lands on a face */
  tumble: boolean;
  /** the fastest it goes (u/s) */
  maxSpeed: number;
  /** a box pushed or hit hard tips over: "tall" (one at least 1.5× as high as it is wide: a barrel, a sign), "any", "never" */
  topple: string;
  /** "none", "hinge" (turns about an upright axis: a door), "rope" (kept within a length of what it is tied to), "spring"
   * (Unity's Spring Joint: pulled back toward a distance from what it is tied to, bouncing, then settling), "fixed"
   * (Unity's Fixed Joint: held where it stands against what it is tied to) */
  joint: string;
  /** a Fixed Joint's Break Force (Unity's: the push or pull, mass × u/s², that breaks it; 0: Unity's Infinity, never) */
  breakForce?: number;
  /** a rope's, a spring's or a Fixed Joint's other end: an object (it may move; a body is pulled too, by weight); empty: where the body stood */
  connected: string;
  /** a rope's length (u); 0: as far as it stood from its other end */
  length: number;
  /** where a hinge's axis stands: "pivot" (its object's own), "left" or "right" (an edge of its bounds along its own X) */
  hingeAt: string;
  /** a hinge's limits (°, from where it stood) */
  minAngle: number; maxAngle: number;
  /** a hinge sprung back to where it stood (0: it stays where it was pushed) */
  spring: number;
  /** a Spring Joint's (Unity's): its Spring (how hard it pulls back, per unit it is stretched past its range), its Damper
   * (how fast the bouncing dies), and its Min and Max Distance (u) from its other end, within which it does not pull
   * (both 0: the distance it stood at) */
  stiffness?: number; damper?: number; minDistance?: number; maxDistance?: number;
  /** a sphere rolling on the ground slowed steadily as well (u/s lost each second; 0: by its drag alone). Not Unity's (its
   * physics has no rolling friction): the Ball component's, which a Rigidbody with a Sphere Collider now does (Tyler,
   * 2026-12-01: Unity has no Ball, a ball is a Sphere Collider and a Rigidbody) */
  roll?: number;
}
export const BODY_DEFAULTS: BodyDef = { shape: "auto", mass: 1, drag: 0.85, bounce: 0.3, restitution: 0.25, gravity: true, kinematic: false, pushable: true, kick: 1.1, tumble: true, maxSpeed: 14, topple: "tall", joint: "none", connected: "", length: 0, hingeAt: "pivot", minAngle: -90, maxAngle: 90, spring: 0, stiffness: 10, damper: 0.2, minDistance: 0, maxDistance: 0, breakForce: 0 };
const G = 30;
/** the fall that friction presses with (Unity's gravity, 9.81: G above is the kit's quicker fall) */
const G_FRICTION = 9.81;
/** Unity's Fixed Timestep: a Fixed Joint's force is the speed it takes off a body, times its weight, over this */
const FIXED_STEP = 0.02;
/** a box leaves the edge it tips over once turned this far (rad), falling on */
const LEDGE_LET_GO = 1.0;
/** faster than this (u/s) a box goes off an edge flying (and tumbling), not tipping over it */
const LEDGE_MAX_SPEED = 3;

export class Body {
  readonly vel = new Vector3();
  vy = 0; air = false;
  /** its centre (world), its rotation, its half size in its own axes, its centre from its pivot in its own space */
  readonly c = new Vector3(); readonly q: Quaternion; readonly ext: Vector3; private co: Vector3;
  readonly sphere: boolean;
  /** its half size in the world now (x, y, z) and its radius across (for pushes) */
  readonly h = new Vector3(); r = 0.5;
  /** what it stands on (another body), and how far it moved last frame */
  under: Body | null = null; readonly moved = new Vector3();
  /** what the Ball and the others see of it */
  readonly pusher: Pusher & { own: Body };
  private settle: Quaternion | null = null;
  /** its turn kept up in the air after it left a ledge (about `axis`, rad/s), till it lands */
  spin: { axis: Vector3; w: number } | null = null;
  private last = new Vector3();
  /** tipping over: about the bottom edge `edge`, along `axis`; `phi` the edge-to-centre line's lean from upright (−`phi0` as
   * it stood), `w` its speed; from the turn and centre it had (`q0`, `c0`) */
  tip: { axis: Vector3; edge: Vector3; phi: number; w: number; phi0: number; L: number; q0: Quaternion; c0: Vector3; ledge?: boolean } | null = null;
  /** a hinge: its axis's point, its turn from where it stood, the turn's speed; the turn and centre it stood with */
  hinge: { at: Vector3; ang: number; w: number; q0: Quaternion; c0: Vector3 } | null = null;
  /** a rope: its other end (an object's, or where it stood) and its length */
  rope: { to: TransformNode | null; at: Vector3; len: number } | null = null;
  /** a Spring Joint: its other end (an object's, or where it stood) and the distances it rests between */
  springJ: { to: TransformNode | null; at: Vector3; min: number; max: number } | null = null;
  /** a Fixed Joint: its other end (nothing: the world), its centre in that object's space (the world's: where it stood),
   * its turn against that object's; `body` the body there, once looked for (null: none) */
  fixed: { to: TransformNode | null; local: Vector3; qOff: Quaternion; body?: Body | null } | null = null;
  constructor(readonly node: TransformNode, public d: BodyDef, readonly path: string, col: Zone | null = null, readonly layer = 0, readonly mat: PhysMat | null = null) {
    node.rotationQuaternion ??= Quaternion.FromEulerVector(node.rotation);
    this.q = node.rotationQuaternion;
    // its size in its own axes: its collider's (Unity's way), else its meshes' measured with its turn taken off
    const keep = this.q.clone(); this.q.copyFrom(Quaternion.Identity()); node.computeWorldMatrix(true);
    if (col) {
      const sc = node.absoluteScaling, k = Math.max(Math.abs(sc.x), Math.abs(sc.y), Math.abs(sc.z));
      this.co = new Vector3(col.center[0] * sc.x, col.center[1] * sc.y, col.center[2] * sc.z);
      if ((col.type === "box" || col.type === "mesh") && col.size) this.ext = new Vector3(Math.abs(col.size[0] * sc.x) / 2, Math.abs(col.size[1] * sc.y) / 2, Math.abs(col.size[2] * sc.z) / 2);
      else if (col.type === "capsule") {
        // (Unity's: its radius by the larger of its other two axes' scale, its height by its own axis's; a box round it)
        const dir = col.direction ?? 1, s = [Math.abs(sc.x), Math.abs(sc.y), Math.abs(sc.z)], r = (col.radius ?? 0.5) * Math.max(...s.filter((_, i) => i !== dir));
        const e = [r, r, r]; e[dir] = Math.max(r, ((col.height ?? 2) / 2) * s[dir]); this.ext = new Vector3(e[0], e[1], e[2]);
      }
      else { const r = (col.radius ?? 0.5) * k; this.ext = new Vector3(r, r, r); }
      this.ext.set(Math.max(0.05, this.ext.x), Math.max(0.05, this.ext.y), Math.max(0.05, this.ext.z));
    } else {
      const b = node.getHierarchyBoundingVectors(true), mid = b.min.add(b.max).scale(0.5);
      this.ext = b.max.subtract(b.min).scale(0.5); this.ext.set(Math.max(0.05, this.ext.x), Math.max(0.05, this.ext.y), Math.max(0.05, this.ext.z));
      this.co = mid.subtract(node.getAbsolutePosition());
    }
    this.q.copyFrom(keep); node.computeWorldMatrix(true);
    const e = this.ext, round = Math.max(e.x, e.y, e.z) / Math.min(e.x, e.y, e.z) < 1.2;
    this.sphere = col ? col.type === "sphere" : d.shape === "sphere" || (d.shape !== "box" && round && /ball|sphere|orb/i.test(node.name));
    this.place();
    this.c.copyFrom(node.position.add(this.co.applyRotationQuaternion(this.q)));
    this.last.copyFrom(this.c);
    this.pusher = { pos: new Vector3(), vx: 0, vz: 0, radius: this.r, own: this, layer };
  }
  /** its half size in the world for its turn now */
  private place() {
    const m = new Matrix(); this.q.toRotationMatrix(m); const a = m.m, e = this.ext;
    if (this.sphere) { const s = Math.max(e.x, e.y, e.z); this.h.set(s, s, s); this.r = s; return; }
    // (|R| · ext: the box's bounds turned)
    this.h.set(Math.abs(a[0]) * e.x + Math.abs(a[4]) * e.y + Math.abs(a[8]) * e.z, Math.abs(a[1]) * e.x + Math.abs(a[5]) * e.y + Math.abs(a[9]) * e.z, Math.abs(a[2]) * e.x + Math.abs(a[6]) * e.y + Math.abs(a[10]) * e.z);
    this.r = (this.h.x + this.h.z) / 2;
  }
  get bottom() { return this.c.y - this.h.y; }
  get top() { return this.c.y + this.h.y; }
  /** the node put where its centre and turn say */
  write() { this.node.position.copyFrom(this.c.subtract(this.co.applyRotationQuaternion(this.q))); }
  /** turned by `dq` round its centre */
  turn(dq: Quaternion) { dq.multiplyToRef(this.q, this.q); this.q.normalize(); this.place(); }
  /** a box's turn put on its nearest face, its heading kept (after a tumble) */
  faceDown(): Quaternion {
    const m = new Matrix(); this.q.toRotationMatrix(m); const a = m.m;
    const axes = [new Vector3(a[0], a[1], a[2]), new Vector3(a[4], a[5], a[6]), new Vector3(a[8], a[9], a[10])];
    let best = axes[0]; for (const v of axes) if (Math.abs(v.y) > Math.abs(best.y)) best = v;
    const to = new Vector3(0, Math.sign(best.y) || 1, 0), axis = Vector3.Cross(best, to), s = axis.length();
    const fix = s < 1e-6 ? Quaternion.Identity() : Quaternion.RotationAxis(axis.scale(1 / s), Math.asin(Math.min(1, s)));
    return fix.multiply(this.q);
  }
  /** a step toward its settled turn */
  settleStep(dt: number) {
    if (!this.settle) return;
    Quaternion.SlerpToRef(this.q, this.settle, Math.min(1, dt / 0.08), this.q); this.place();
    if (Quaternion.AreClose(this.q, this.settle, 0.002)) { this.q.copyFrom(this.settle); this.settle = null; this.place(); }
  }
  landed() { this.spin = null; if (!this.sphere && this.d.tumble) this.settle = this.faceDown(); }
  /** pushed slowly off an edge: its middle past it and part of it still on (`sup(x, z)` whether what is there holds it
   * up): it turns about the edge, toward its overhanging side; false when it is not so (it falls straight). `drop`: how far
   * the ground under its middle is below it: a step too low for its overhang to turn to the let-go before that corner
   * reaches the lower ground is not a ledge to tip over (the final review since 0.5.36: off a 10 cm curb a crate turned 57°
   * through the floor and landed on its side) */
  tryLedge(sup: (x: number, z: number) => boolean, drop = Infinity): boolean {
    if (this.tip || this.hinge || this.rope || this.fixed || this.sphere || !this.d.tumble || this.d.topple === "never") return false;
    if (Math.hypot(this.vel.x, this.vel.z) > LEDGE_MAX_SPEED) return false; // (fast: it flies off, tumbling)
    const ax = this.axes();
    let up = 0; for (let i = 1; i < 3; i++) if (Math.abs(ax[i].y) > Math.abs(ax[up].y)) up = i;
    if (Math.abs(ax[up].y) < 0.9) return false; // not standing on a face
    const e = [this.ext.x, this.ext.y, this.ext.z];
    // its sides on the ground: which still stand on something; the overhang the side that does not, its opposite that does
    let best: { u: Vector3; reach: number } | null = null;
    for (let i = 0; i < 3; i++) {
      if (i === up) continue;
      for (const sgn of [1, -1]) {
        const u = ax[i].scale(sgn); u.y = 0; const l = u.length(); if (l < 1e-6) continue; u.scaleInPlace(1 / l);
        const r = e[i] * 0.9, out = !sup(this.c.x + u.x * r, this.c.z + u.z * r), back = sup(this.c.x - u.x * r, this.c.z - u.z * r);
        if (out && back && (!best || r > best.reach)) best = { u, reach: e[i] };
      }
    }
    if (!best) return false;
    // the edge: where it stops being held up, between its held side and its middle
    const u = best.u; let lo = -best.reach * 0.95, hi = 0;
    for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (sup(this.c.x + u.x * m, this.c.z + u.z * m)) lo = m; else hi = m; }
    const s = -lo, hh = this.h.y, L = Math.hypot(s, hh), start = Math.atan2(s, hh);
    // its overhang (edge to its far side) turned to the let-go reaches down (s + reach) · sin(let-go): a lower drop is met first
    if (drop < (s + best.reach) * Math.sin(LEDGE_LET_GO)) return false;
    // its slide over the edge carried into the turn (as a push at its middle's height: tryTip's), not a stop on the brink
    const along = Math.max(0, this.vel.x * u.x + this.vel.z * u.z), w0 = (3 * along * hh) / (4 * L * L);
    this.tip = { axis: Vector3.Cross(Vector3.Up(), u).normalize(), edge: new Vector3(this.c.x + u.x * lo, this.bottom, this.c.z + u.z * lo), phi: start, w: w0, phi0: -start, L, q0: this.q.clone(), c0: this.c.clone(), ledge: true };
    this.vel.set(0, 0, 0); this.vy = 0;
    return true;
  }
  /** its own axes in the world (X, Y, Z) */
  axes(): Vector3[] { const m = new Matrix(); this.q.toRotationMatrix(m); const a = m.m; return [new Vector3(a[0], a[1], a[2]), new Vector3(a[4], a[5], a[6]), new Vector3(a[8], a[9], a[10])]; }
  /** a push of `dv` (u/s) along (dx, dz): over its bottom edge if that is enough to lift its centre over the edge
   * (its turning energy about the edge, a push at its centre's height: 3/8 · v² · h² / L², against G · (L − h)) */
  tryTip(dx: number, dz: number, dv: number): boolean {
    if (this.tip || this.hinge || this.fixed || this.sphere || this.air || this.d.topple === "never" || dv <= 0) return false;
    const ax = this.axes(), e = [this.ext.x, this.ext.y, this.ext.z];
    let up = 0; for (let i = 1; i < 3; i++) if (Math.abs(ax[i].y) > Math.abs(ax[up].y)) up = i;
    if (Math.abs(ax[up].y) < 0.9) return false; // not standing on a face
    const len = Math.hypot(dx, dz); if (len < 1e-6) return false;
    const ux = dx / len, uz = dz / len;
    let side = -1, best = 0;
    for (let i = 0; i < 3; i++) { if (i === up) continue; const d = ax[i].x * ux + ax[i].z * uz; if (Math.abs(d) > Math.abs(best)) { best = d; side = i; } }
    if (side < 0) return false;
    const hh = e[up], w = e[side];
    if (this.d.topple !== "any" && hh < w * 1.5) return false;
    const L = Math.hypot(w, hh);
    if (0.375 * dv * dv * (hh * hh) / (L * L) < G * (L - hh)) return false;
    const f = ax[side].scale(Math.sign(best)); f.y = 0; f.normalize();
    const phi0 = Math.atan2(w, hh);
    this.tip = { axis: Vector3.Cross(Vector3.Up(), f).normalize(), edge: new Vector3(this.c.x + f.x * w, this.bottom, this.c.z + f.z * w), phi: -phi0, w: (3 * dv * hh) / (4 * L * L), phi0, L, q0: this.q.clone(), c0: this.c.clone() };
    this.vel.set(0, 0, 0);
    return true;
  }
  /** a step of its tipping: gravity's pull about the edge (φ'' = 3G sin φ / 4L); back upright, or down on its side */
  tipStep(dt: number) {
    const t = this.tip!; const turn = (a: number) => {
      const r = Quaternion.RotationAxis(t.axis, a);
      r.multiplyToRef(t.q0, this.q); this.q.normalize();
      this.c.copyFrom(t.edge.add(t.c0.subtract(t.edge).applyRotationQuaternion(r)));
      this.place();
    };
    t.w += ((3 * G * Math.sin(t.phi)) / (4 * t.L)) * dt; t.phi += t.w * dt;
    // over a ledge: turned far enough, it leaves the edge falling, its turn going on (its speed where it was)
    if (t.ledge) {
      const a = t.phi + t.phi0;
      turn(Math.min(a, LEDGE_LET_GO));
      if (a >= LEDGE_LET_GO) {
        const v = Vector3.Cross(t.axis.scale(t.w), this.c.subtract(t.edge));
        this.vel.set(v.x, 0, v.z); this.vy = v.y; this.air = true; this.under = null; this.spin = { axis: t.axis.clone(), w: t.w };
        this.tip = null;
      }
      return;
    }
    if (t.phi <= -t.phi0) { turn(0); this.tip = null; return; } // it did not make it over: back on its base
    if (t.phi + t.phi0 >= Math.PI / 2) { turn(Math.PI / 2); this.tip = null; this.q.copyFrom(this.faceDown()); this.place(); return; } // on its side
    turn(t.phi + t.phi0);
  }
  /** a hinge's set up: its axis's point from where it stands */
  makeHinge() {
    const ax = this.axes(), side = this.d.hingeAt === "left" ? -1 : this.d.hingeAt === "right" ? 1 : 0;
    const at = side === 0 ? this.node.getAbsolutePosition().clone() : this.c.add(ax[0].scale(side * this.ext.x));
    this.hinge = { at, ang: 0, w: 0, q0: this.q.clone(), c0: this.c.clone() };
  }
  /** turned to `ang` about its hinge */
  hingeTo(ang: number) {
    const h = this.hinge!; h.ang = ang;
    const r = Quaternion.RotationAxis(Vector3.Up(), ang);
    r.multiplyToRef(h.q0, this.q); this.q.normalize();
    const d = h.c0.subtract(h.at).applyRotationQuaternion(r); this.c.set(h.at.x + d.x, h.c0.y, h.at.z + d.z);
    this.place();
  }
  /** whether (x, z) is over its turned footprint, widened by `margin` */
  covers(x: number, z: number, margin = 0): boolean {
    const ax = this.axes(), X = ax[0], Z = ax[2], dx = x - this.c.x, dz = z - this.c.z;
    return Math.abs(dx * X.x + dz * X.z) <= this.ext.x + margin && Math.abs(dx * Z.x + dz * Z.z) <= this.ext.z + margin;
  }
  /** a pusher (a circle on the ground) against its turned footprint: how far in, and the way out of it (world) */
  overlapOf(px: number, pz: number, pr: number): { pen: number; nx: number; nz: number; cx: number; cz: number } | null {
    const ax = this.axes(), X = ax[0], Z = ax[2];
    const dx = px - this.c.x, dz = pz - this.c.z;
    const lx = dx * X.x + dz * X.z, lz = dx * Z.x + dz * Z.z;
    const qx = Math.max(-this.ext.x, Math.min(this.ext.x, lx)), qz = Math.max(-this.ext.z, Math.min(this.ext.z, lz));
    const cx = this.c.x + X.x * qx + Z.x * qz, cz = this.c.z + X.z * qx + Z.z * qz;
    let nx = cx - px, nz = cz - pz; const d = Math.hypot(nx, nz);
    if (d >= pr) return null;
    if (d < 1e-6) { nx = cx - this.c.x; nz = cz - this.c.z; const k = Math.hypot(nx, nz) || 1; nx /= k; nz /= k; } else { nx /= d; nz /= d; }
    return { pen: pr - d, nx, nz, cx, cz };
  }
  /** the kinematic body's speed from how it was moved (by an animation, the code) */
  follow(dt: number) {
    this.node.computeWorldMatrix(true);
    this.c.copyFrom(this.node.position.add(this.co.applyRotationQuaternion(this.q))); this.place();
    if (dt > 0) { this.vel.set((this.c.x - this.last.x) / dt, 0, (this.c.z - this.last.z) / dt); }
    this.moved.copyFrom(this.c).subtractInPlace(this.last); this.last.copyFrom(this.c);
  }
  /** its push for the Ball and the others */
  share() { this.pusher.pos.set(this.c.x, this.bottom, this.c.z); this.pusher.vx = this.vel.x; this.pusher.vz = this.vel.z; this.pusher.radius = this.r; }
  /** moved by `d` after its step was done (a Fixed Joint's pair shares a pull): kept as this frame's move */
  shift(d: Vector3) { this.c.addInPlace(d); this.moved.addInPlace(d); this.last.addInPlace(d); this.write(); this.share(); }
  /** the end of its step: how far it moved */
  done() { this.moved.copyFrom(this.c).subtractInPlace(this.last); this.last.copyFrom(this.c); this.write(); this.share(); }
}

/** the scene's bodies, stepped together once a frame */
export class BodyWorld {
  readonly bodies: Body[] = [];
  private frame = -1;
  /** a Fixed Joint broke (Unity's OnJointBreak): the body it held */
  onBreak: ((b: Body) => void) | null = null;
  constructor(readonly zones: Zones, private ground: Ground | null) {}
  add(node: TransformNode, d: BodyDef, path: string, find?: (path: string) => TransformNode | null) {
    const col = this.zones.take(path);
    const b = new Body(node, d, path, col, this.zones.layerOf(path), this.zones.material(col?.material)); this.bodies.push(b); b.share();
    if (d.joint === "hinge") b.makeHinge();
    else if (d.joint === "fixed" && !d.kinematic) {
      const to = d.connected ? find?.(d.connected) ?? null : null;
      if (to) {
        const m = to.computeWorldMatrix(true), q = new Quaternion(); m.decompose(undefined, q);
        b.fixed = { to, local: Vector3.TransformCoordinates(b.c, m.clone().invert()), qOff: Quaternion.Inverse(q).multiply(b.q) };
      } else b.fixed = { to: null, local: b.c.clone(), qOff: b.q.clone() };
    }
    else if (d.joint === "rope") {
      const to = d.connected ? find?.(d.connected) ?? null : null;
      const at = to ? to.getAbsolutePosition().clone() : b.c.clone();
      b.rope = { to, at, len: d.length > 0 ? d.length : Math.max(0.1, Vector3.Distance(at, b.c)) };
      if (!to && d.length <= 0) b.rope.len = 0.1; // (tied where it stands, nothing to hang from: it stays there)
    } else if (d.joint === "spring") {
      const to = d.connected ? find?.(d.connected) ?? null : null;
      const at = to ? to.getAbsolutePosition().clone() : b.c.clone(), d0 = Vector3.Distance(at, b.c);
      const lo = Math.max(0, d.minDistance ?? 0), hi = Math.max(lo, d.maxDistance ?? 0);
      // (Unity's 0 and 0 with its anchor where it stood: at rest at the distance it starts at)
      b.springJ = lo === 0 && hi === 0 ? { to, at, min: d0, max: d0 } : { to, at, min: lo, max: hi };
    }
    return b;
  }
  remove(b: Body) { const i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); }

  /** what a mover (the player, the starter's Ball) stands and lands on besides what is drawn (Tyler 2026-12-04: a still
   * Rigidbody as a platform to jump onto): the top of the highest box body whose footprint is under (x, z), at most `below`
   * high (a crate within a step, one jumped onto; not one over its head); -Infinity when none. A sphere rolls: never stood
   * on. `layer`: the mover's (a body on a layer it does not meet is not stood on) */
  topAt(x: number, z: number, below = Infinity, layer?: number): number {
    let y = -Infinity;
    for (const b of this.bodies) {
      if (b.sphere || !b.node.isEnabled() || (layer !== undefined && !this.zones.collides(b.layer, layer))) continue;
      if (b.top <= below + 1e-6 && b.top > y && b.covers(x, z)) y = b.top;
    }
    return y;
  }
  /** the box body a mover with its feet at `y` stands on at (x, z) (its top within 0.02 of the feet), as a handle whose
   * `at()` is where the body is now: the mover rides it as it moves (a Kinematic lift, a crate pushed along); null none */
  bodyAt(x: number, z: number, y: number, layer?: number): { ref: Body; at(): { x: number; y: number; z: number } } | null {
    for (const b of this.bodies) {
      if (b.sphere || !b.node.isEnabled() || (layer !== undefined && !this.zones.collides(b.layer, layer))) continue;
      if (Math.abs(b.top - y) < 0.02 && b.covers(x, z)) return { ref: b, at: () => ({ x: b.c.x, y: b.c.y, z: b.c.z }) };
    }
    return null;
  }
  /** a body the mover cannot push standing at (x, z) (Kinematic, or not Pushable; not a hinge, which it turns): its top
   * and bottom, the highest one; null when none. The player is stopped by it as by a block (systems/ground.ts) */
  solidAt(x: number, z: number, layer?: number): { top: number; bottom: number } | null {
    let out: { top: number; bottom: number } | null = null;
    for (const b of this.bodies) {
      if (b.sphere || b.hinge || (b.d.pushable && !b.d.kinematic) || !b.node.isEnabled() || (layer !== undefined && !this.zones.collides(b.layer, layer))) continue;
      if ((!out || b.top > out.top) && b.covers(x, z)) out = { top: b.top, bottom: b.bottom };
    }
    return out;
  }
  /** called by each body's component; the world steps on the first call of a frame */
  tick(frame: number, dt: number, pushers: Pusher[]) { if (frame === this.frame) return; this.frame = frame; this.step(Math.min(0.05, dt), pushers); }
  /** the bodies whose centre is in a box (a trigger zone's) */
  countIn(inside: (p: Vector3) => boolean) { return this.bodies.filter((b) => b.node.isEnabled() && inside(b.c)).length; }

  step(dt: number, pushers: Pusher[]) {
    if (dt <= 0) return;
    const live = this.bodies.filter((b) => b.node.isEnabled());
    for (const b of live) if (b.d.kinematic) b.follow(dt);
    // a hinge: turned out of the way of what presses on it (the player, the other bodies), swinging on, slowed by its drag,
    // sprung back if it is, stopped at its limits
    for (const b of live) {
      const h = b.hinge; if (!h || b.d.kinematic) continue;
      for (const p of pushers) {
        if ((p as { own?: Body }).own === b) continue;
        if ((p as { own?: unknown }).own === undefined && !b.d.pushable) continue;
        if (p.layer !== undefined && !this.zones.collides(b.layer, p.layer)) continue; // (the Layer Collision Matrix)
        if (p.pos.y > b.top - 0.05 || p.pos.y + 1.8 < b.bottom) continue;
        const o = b.overlapOf(p.pos.x, p.pos.z, p.radius); if (!o) continue;
        // turning by dθ moves the touched point by dθ · (rz, −rx) (rz, rx: from the axis): enough of it along the push
        const rx = o.cx - h.at.x, rz = o.cz - h.at.z, k = rz * o.nx - rx * o.nz;
        if (Math.abs(k) < 0.05) continue; // pressed straight at the axis: it does not turn
        const da = o.pen / k;
        b.hingeTo(h.ang + da);
        const w = (da / dt) * Math.min(1, b.d.kick) / Math.sqrt(Math.max(0.05, b.d.mass));
        if (Math.sign(w) !== Math.sign(h.w) || Math.abs(w) > Math.abs(h.w)) h.w = w;
      }
      if (b.d.spring > 0) h.w -= b.d.spring * h.ang * dt * 10;
      h.w *= Math.pow(Math.max(0, 1 - Math.min(0.999, b.d.drag)), dt);
      let a = h.ang + h.w * dt;
      const lo = (Math.min(b.d.minAngle, b.d.maxAngle) * Math.PI) / 180, hi = (Math.max(b.d.minAngle, b.d.maxAngle) * Math.PI) / 180;
      if (a < lo) { a = lo; h.w = -h.w * b.d.bounce; } else if (a > hi) { a = hi; h.w = -h.w * b.d.bounce; }
      if (Math.abs(h.w) < 0.01 && b.d.spring <= 0) h.w = 0;
      b.hingeTo(a);
    }
    // the player (and any pusher that is not a body): out of its way, sent on
    for (const b of live) {
      if (b.d.kinematic || !b.d.pushable || b.hinge || b.tip) continue;
      for (const p of pushers) {
        if ((p as { own?: unknown }).own) continue;
        if (p.layer !== undefined && !this.zones.collides(b.layer, p.layer)) continue; // (layers that do not meet)
        if (p.pos.y > b.top - 0.05 || p.pos.y + 1.8 < b.bottom) continue; // over it, or under it
        let nx = b.c.x - p.pos.x, nz = b.c.z - p.pos.z; const dd = Math.hypot(nx, nz), min = b.r + p.radius;
        if (dd >= min) continue;
        if (dd < 1e-6) { nx = 1; nz = 0; } else { nx /= dd; nz /= dd; }
        b.c.x += nx * (min - dd); b.c.z += nz * (min - dd);
        const along = p.vx * nx + p.vz * nz, mine = b.vel.x * nx + b.vel.z * nz, want = Math.max(0, along) * b.d.kick / Math.max(1, Math.sqrt(Math.max(0.05, b.d.mass)));
        if (mine < want) {
          if (b.tryTip(nx, nz, want - mine)) break;
          b.vel.x += nx * (want - mine); b.vel.z += nz * (want - mine);
          // a sphere pushed hard: a little hop off the ground (as the Ball's)
          if (b.sphere && b.d.gravity && !b.air && want - mine > 3) { b.vy = Math.min(4, (want - mine) * 0.18); b.air = true; }
        }
      }
    }
    // the bodies against each other (side by side, not one on the other): apart by their weights, a bounce between them
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      if (a.d.kinematic && b.d.kinematic) continue;
      if (a.hinge || b.hinge || a.tip || b.tip) continue; // (a hinge is turned by them above; a tipping box goes its own way)
      if (a.fixed?.body === b || b.fixed?.body === a) continue; // (a Fixed Joint's pair: Unity's Enable Collision off)
      if (!this.zones.collides(a.layer, b.layer)) continue; // (Unity's Layer Collision Matrix: they pass through each other)
      if (a.bottom >= b.top - 0.05 || b.bottom >= a.top - 0.05) continue;
      let nx = b.c.x - a.c.x, nz = b.c.z - a.c.z; const dd = Math.hypot(nx, nz), min = a.r + b.r;
      if (dd >= min) continue;
      if (dd < 1e-6) { nx = 1; nz = 0; } else { nx /= dd; nz /= dd; }
      const ia = a.d.kinematic ? 0 : 1 / Math.max(0.05, a.d.mass), ib = b.d.kinematic ? 0 : 1 / Math.max(0.05, b.d.mass), sum = ia + ib; if (sum <= 0) continue;
      const over = min - dd;
      a.c.x -= nx * over * ia / sum; a.c.z -= nz * over * ia / sum; b.c.x += nx * over * ib / sum; b.c.z += nz * over * ib / sum;
      const vn = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
      if (vn < 0) {
        const e = a.mat || b.mat ? bounceOf(a.mat, b.mat) : Math.min(a.d.bounce, b.d.bounce), imp = -(1 + e) * vn / sum;
        // a hard hit may tip either over (the one struck, along the blow)
        if (ib > 0 && b.tryTip(nx, nz, imp * ib)) { /* tipping */ } else { b.vel.x += imp * ib * nx; b.vel.z += imp * ib * nz; }
        if (ia > 0 && a.tryTip(-nx, -nz, imp * ia)) { /* tipping */ } else { a.vel.x -= imp * ia * nx; a.vel.z -= imp * ia * nz; }
      }
    }
    // each one moved: walls, what is drawn too high, drag, what it stands on, its fall, its turn
    for (const b of live) {
      if (b.d.kinematic) { b.share(); continue; }
      if (b.hinge) { b.done(); continue; }
      if (b.tip) { b.tipStep(dt); b.done(); continue; }
      const sp = Math.hypot(b.vel.x, b.vel.z);
      if (sp > b.d.maxSpeed) { b.vel.x *= b.d.maxSpeed / sp; b.vel.z *= b.d.maxSpeed / sp; }
      const speed = Math.hypot(b.vel.x, b.vel.z);
      if (speed > 1e-4) {
        const ux = b.vel.x / speed, uz = b.vel.z / speed, hit = this.zones.rayWall(b.c.x, b.c.z, ux, uz, speed * dt + b.r, b.layer, this.ground ? { lo: b.bottom + this.ground.maxStep, hi: b.top } : undefined);
        if (hit) { const e = b.mat || hit.mat ? bounceOf(b.mat, hit.mat ?? null) : b.d.bounce, vn = b.vel.x * hit.nx + b.vel.z * hit.nz; if (vn < 0) { b.vel.x -= (1 + e) * vn * hit.nx; b.vel.z -= (1 + e) * vn * hit.nz; } }
        if (this.ground) {
          // (more than a step up and not over its top: an arm or a bridge it passes under does not stop it)
          const high = (x: number, z: number) => this.ground!.blocked(x, z, b.bottom, b.top - b.bottom);
          const e = b.mat ? bounceOf(b.mat, null) : b.d.bounce; // (the drawn ground: Unity's default material)
          if (high(b.c.x + Math.sign(b.vel.x) * (b.r + Math.abs(b.vel.x) * dt), b.c.z)) b.vel.x *= -e;
          if (high(b.c.x, b.c.z + Math.sign(b.vel.z) * (b.r + Math.abs(b.vel.z) * dt))) b.vel.z *= -e;
        }
        // a sphere on a slope rolls down it
        const mx = b.vel.x * dt, mz = b.vel.z * dt;
        b.c.x += mx; b.c.z += mz;
        const dist = Math.hypot(mx, mz);
        if (b.sphere && dist > 1e-6 && !b.air) b.turn(Quaternion.RotationAxis(new Vector3(mz / dist, 0, -mx / dist), dist / b.r));
        // a box off the ground with speed: over its leading edge
        if (!b.sphere && b.d.tumble && b.air && speed > 0.6 && !b.spin) b.turn(Quaternion.RotationAxis(new Vector3(uz, 0, -ux), speed / Math.max(0.25, b.h.y * 2) * 0.9 * dt));
      }
      // (off a ledge: the turn it left with, kept up till it lands)
      if (b.spin && b.air) b.turn(Quaternion.RotationAxis(b.spin.axis, b.spin.w * dt));
      const k = Math.pow(Math.max(0, 1 - Math.min(0.999, b.d.drag)), dt); b.vel.x *= k; b.vel.z *= k;
      // its Physic Material's Dynamic Friction against what it slides on (the drawn ground: Unity's default; a body under
      // it: that one's); a sphere rolls and is not slowed by it (as Unity's)
      if (!b.sphere && !b.air && (b.mat || b.under?.mat)) {
        const sp = Math.hypot(b.vel.x, b.vel.z), mu = frictionOf(b.mat, b.under?.mat ?? null);
        if (sp > 1e-6) { const f = Math.max(0, sp - mu * G_FRICTION * dt) / sp; b.vel.x *= f; b.vel.z *= f; }
      }
      if (b.sphere && !b.air && (b.d.roll ?? 0) > 0) { const sp = Math.hypot(b.vel.x, b.vel.z); if (sp > 1e-6) { const f = Math.max(0, sp - b.d.roll! * dt) / sp; b.vel.x *= f; b.vel.z *= f; } }
      if (speed < 0.02) { b.vel.x = 0; b.vel.z = 0; }
      // (held by a Fixed Joint: where it is put after every body has moved, weld())
      if (b.fixed) continue;
      // riding on the body under it
      if (b.under && !b.air) { b.c.x += b.under.moved.x; b.c.z += b.under.moved.z; }
      if (b.d.gravity) this.fall(b, live, dt);
      if (b.rope) this.tie(b, dt, live);
      if (b.springJ) this.sprung(b, dt, live);
      b.settleStep(dt);
      b.done();
    }
    for (const b of live) if (b.fixed && !b.d.kinematic) this.weld(b, live, dt);
  }

  /** Unity's Fixed Joint: put back where it stands against its other end (that object's place and turn now). Its other end
   * a free body: the gap shared by their weights (the lighter moves more) and their speeds made one, so a push on either
   * moves both; else it goes where its other end carries it. The force that took (the speed taken off it, times the
   * pair's weight, over Unity's step) past its Break Force: the joint breaks, the body going on as it was pushed */
  private weld(b: Body, live: Body[], dt: number) {
    const f = b.fixed!;
    if (f.to && f.body === undefined) f.body = this.bodies.find((x) => x !== b && x.node === f.to) ?? null;
    const o = f.body && live.includes(f.body) && !f.body.d.kinematic && !f.body.hinge && !f.body.fixed ? f.body : null;
    const target = () => {
      if (!f.to) return { c: f.local.clone(), q: f.qOff.clone() };
      const m = f.to.computeWorldMatrix(true), q = new Quaternion(); m.decompose(undefined, q);
      return { c: Vector3.TransformCoordinates(f.local, m), q: q.multiply(f.qOff) };
    };
    const t = target(), e = b.c.subtract(t.c);
    const ib = 1 / Math.max(0.05, b.d.mass), io = o ? 1 / Math.max(0.05, o.d.mass) : 0;
    const force = e.length() / Math.max(1e-4, dt) / FIXED_STEP / (ib + io);
    if ((b.d.breakForce ?? 0) > 0 && force > b.d.breakForce!) {
      b.fixed = null;
      // (it goes on as pushed: off the ground it falls from where it is)
      b.done(); this.onBreak?.(b);
      return;
    }
    if (o) {
      const ko = io / (ib + io), mb = 1 / ib, mo = 1 / io;
      o.shift(new Vector3(e.x * ko, o.air ? e.y * ko : 0, e.z * ko));
      const vx = (mb * b.vel.x + mo * o.vel.x) / (mb + mo), vz = (mb * b.vel.z + mo * o.vel.z) / (mb + mo);
      o.vel.x = vx; o.vel.z = vz; o.share();
      const t2 = target(); b.c.copyFrom(t2.c); b.q.copyFrom(t2.q);
      b.vel.x = vx; b.vel.z = vz; b.vy = o.vy; b.air = o.air;
    } else {
      b.c.copyFrom(t.c); b.q.copyFrom(t.q);
      b.vy = 0; b.air = false;
    }
    b.under = null;
    b.turn(Quaternion.Identity());
    b.done();
    // (carried: its speed is how its other end moved it, for what it pushes)
    if (!o) { b.vel.x = b.moved.x / Math.max(1e-4, dt); b.vel.z = b.moved.z / Math.max(1e-4, dt); b.share(); }
  }

  /** a rope: back within its length of its other end, its speed away from it taken off (what is left swings it round).
   * Its other end another body (not kinematic, its rope's not the same pair twice): the two pulled toward each other by
   * their weights, as Unity's joint between two Rigidbodies (the lighter one moves more); else the end holds */
  private tie(b: Body, dt: number, live: Body[]) {
    const r = b.rope!;
    if (r.to) r.at.copyFrom(r.to.getAbsolutePosition());
    const dx = b.c.x - r.at.x, dy = b.c.y - r.at.y, dz = b.c.z - r.at.z, d = Math.hypot(dx, dy, dz);
    if (d <= r.len || d < 1e-6) return;
    const ux = dx / d, uy = dy / d, uz = dz / d;
    const o = r.to ? live.find((x) => x !== b && x.node === r.to && !x.d.kinematic && !x.hinge) : undefined;
    if (o) {
      const ib = 1 / Math.max(0.05, b.d.mass), io = 1 / Math.max(0.05, o.d.mass), kb = ib / (ib + io), ko = io / (ib + io), over = d - r.len;
      b.c.x -= ux * over * kb; b.c.y -= uy * over * kb; b.c.z -= uz * over * kb;
      o.c.x += ux * over * ko; o.c.z += uz * over * ko; if (o.air || uy > 0.05) o.c.y += uy * over * ko;
      // their speeds apart along the rope taken off, shared by weight: the one pulled gets what the other loses
      const rel = (b.vel.x - o.vel.x) * ux + (b.vy - o.vy) * uy + (b.vel.z - o.vel.z) * uz;
      if (rel > 0) { b.vel.x -= ux * rel * kb; b.vy -= uy * rel * kb; b.vel.z -= uz * rel * kb; o.vel.x += ux * rel * ko; o.vel.z += uz * rel * ko; if (o.air) o.vy += uy * rel * ko; }
      // (lifted off its ground by the pull: in the air, it swings)
      if (uy > 0.05 && o.bottom > (this.ground ? this.ground.heightAt(o.c.x, o.c.z, o.bottom + this.ground.maxStep) : 0) + 0.05) { o.air = true; o.under = null; }
      o.write(); o.share(); r.at.copyFrom(r.to!.getAbsolutePosition());
      return;
    }
    b.c.set(r.at.x + ux * r.len, r.at.y + uy * r.len, r.at.z + uz * r.len);
    // pulled along by a moving end: on the ground it slides after it, in the air it is lifted off and swings
    const out = b.vel.x * ux + b.vy * uy + b.vel.z * uz;
    if (out > 0) { b.vel.x -= ux * out; b.vy -= uy * out; b.vel.z -= uz * out; }
    const pull = (d - r.len) / Math.max(1e-3, dt);
    b.vel.x -= ux * pull * 0.5; b.vel.z -= uz * pull * 0.5;
    if (uy < -0.05 && b.bottom > (this.ground ? this.ground.heightAt(b.c.x, b.c.z, b.bottom + this.ground.maxStep) : 0) + 0.05) { b.air = true; b.under = null; }
  }

  /** Unity's Spring Joint: past its Max Distance (or inside its Min) it is pulled back by its Spring, times how far, less
   * its Damper times how fast the two ends part; a body at the other end pulled the other way, each by its weight. It
   * leaves the ground when pulled up harder than it falls */
  private sprung(b: Body, dt: number, live: Body[]) {
    const s = b.springJ!;
    if (s.to) s.at.copyFrom(s.to.getAbsolutePosition());
    const dx = b.c.x - s.at.x, dy = b.c.y - s.at.y, dz = b.c.z - s.at.z, d = Math.hypot(dx, dy, dz);
    if (d < 1e-6) return;
    const ux = dx / d, uy = dy / d, uz = dz / d, o = s.to ? live.find((x) => x !== b && x.node === s.to && !x.d.kinematic && !x.hinge) : undefined;
    const stretch = d > s.max ? d - s.max : d < s.min ? d - s.min : 0;
    const rel = (b.vel.x - (o?.vel.x ?? 0)) * ux + (b.vy - (o?.vy ?? 0)) * uy + (b.vel.z - (o?.vel.z ?? 0)) * uz;
    const f = -(b.d.stiffness ?? 10) * stretch - (b.d.damper ?? 0.2) * rel; // (along the spring, from its other end out)
    if (Math.abs(f) < 1e-6) return;
    const ab = (f / Math.max(0.05, b.d.mass)) * dt;
    b.vel.x += ux * ab; b.vel.z += uz * ab;
    // up or down only off the ground, or when it lifts it off (pulled up harder than its weight)
    const up = (f * uy) / Math.max(0.05, b.d.mass);
    if (b.air || up > 9.81) { b.vy += uy * ab; if (!b.air && up > 9.81) { b.air = true; b.under = null; } }
    if (o) {
      const ao = (f / Math.max(0.05, o.d.mass)) * dt;
      o.vel.x -= ux * ao; o.vel.z -= uz * ao;
      const upo = (-f * uy) / Math.max(0.05, o.d.mass);
      if (o.air || upo < -9.81) { o.vy -= uy * ao; if (!o.air && upo < -9.81) { o.air = true; o.under = null; } }
    }
  }

  /** what it stands on: the drawn ground or the top of a body under it (its footprint over that body's) */
  private support(b: Body, live: Body[]): { y: number; on: Body | null } {
    // (what is within a step of its bottom: not an arm, a bridge or a sign over it, which it would have been put on top of)
    let y = this.ground ? this.ground.heightAt(b.c.x, b.c.z, b.bottom + this.ground.maxStep) : 0, on: Body | null = null;
    for (const o of live) {
      if (o === b || !this.zones.collides(o.layer, b.layer)) continue; // (not on one it passes through)
      if (Math.abs(o.c.x - b.c.x) >= o.h.x + b.h.x - 0.05 || Math.abs(o.c.z - b.c.z) >= o.h.z + b.h.z - 0.05) continue;
      if (o.top <= b.bottom + 0.3 && o.top > y) { y = o.top; on = o; }
    }
    return { y, on };
  }
  /** how high what is under a point stands (the drawn ground, or the top of a body there), for a body's footprint */
  private heightUnder(b: Body, live: Body[], x: number, z: number) {
    let y = this.ground ? this.ground.heightAt(x, z, b.bottom + this.ground.maxStep) : 0;
    for (const o of live) {
      if (o === b || !this.zones.collides(o.layer, b.layer)) continue;
      if (Math.abs(o.c.x - x) < o.h.x && Math.abs(o.c.z - z) < o.h.z && o.top <= b.bottom + 0.3 && o.top > y) y = o.top;
    }
    return y;
  }
  private fall(b: Body, live: Body[], dt: number) {
    const s = this.support(b, live);
    if (!b.air) {
      if (b.bottom - s.y > 0.05) {
        // (the ground went from under its middle: an edge, the box under it pushed away). Part of it still on: over the edge
        const held = (x: number, z: number) => this.heightUnder(b, live, x, z) >= b.bottom - 0.05;
        if (b.tryLedge(held, b.bottom - s.y)) return;
        b.air = true; b.under = null;
      }
      else { b.c.y = s.y + b.h.y; b.vy = 0; b.under = s.on; return; }
    }
    b.vy -= G * dt; b.c.y += b.vy * dt;
    if (b.bottom <= s.y) {
      b.c.y = s.y + b.h.y;
      if (b.vy < -2.5) b.vy = -b.vy * (b.mat || s.on?.mat ? bounceOf(b.mat, s.on?.mat ?? null) : b.d.restitution); else { b.vy = 0; b.air = false; b.under = s.on; b.landed(); }
    }
  }
}
