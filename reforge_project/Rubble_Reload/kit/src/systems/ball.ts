// Kit. A ball the player pushes about (no physics engine): a body touching it pushes it away along the line between their
// centres at least as fast as the body moves that way, a little faster (a kick); it rolls on, slowed by `friction`, turning
// as a ball rolls (its distance over its radius about the axis across its way), bouncing off walls on the Wall layer
// (systems/zones.ts) and off anything drawn too high to roll onto (systems/ground.ts: a block, the platform's side), and
// keeps to the ground (up a ramp). More of a ball's ways (Tyler, 2026-11-30: "hơi thiếu tính physic"): off an edge or a
// step it falls under gravity and bounces where it lands, each bounce lower (`restitution`); on a slope it rolls down it
// (a rolling sphere's 5/7 of the slope's pull); it slows by a rolling resistance (`roll`, steady) as well as `friction`; a
// hard push makes it hop a little. One ball per object; the game calls update every frame.
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Zones } from "./zones";
import type { Ground } from "./ground";

export interface BallOptions {
  /** the ball's radius (units; default: half the node's x scale, a 1 u sphere scaled) */
  radius?: number;
  /** how much speed it loses per second (0..1 of it: 0.8 = 80 % gone after a second) */
  friction?: number;
  /** the share of its speed kept off a wall */
  bounce?: number;
  /** its push over the body's speed (1.2: a fifth faster than the body) */
  kick?: number;
  /** the fastest it goes (units/s) */
  maxSpeed?: number;
  /** its fall (units/s², the Ground's 30 by default) */
  gravity?: number;
  /** the share of its fall's speed it bounces back up with where it lands (0: it stops dead) */
  restitution?: number;
  /** its rolling resistance (units/s lost each second, steady, on the ground) */
  roll?: number;
}

/** what pushes it: a body's place (its feet), its speed this frame (units/s), its radius */
export interface Pusher { pos: Vector3; vx: number; vz: number; radius: number; /** its layer (the Layer Collision Matrix: a body on a layer it does not meet is not pushed) */ layer?: number }

export class Ball {
  readonly radius: number;
  readonly vel = new Vector3();
  private friction: number; private bounce: number; private kick: number; private maxSpeed: number;
  private gravity: number; private restitution: number; private roll: number;
  private spin = new Quaternion(); private axis = new Vector3();
  /** its fall's speed (units/s, up +), and whether it is off the ground */
  vy = 0; air = false;

  constructor(readonly node: TransformNode, private zones: Zones, private ground: Ground | null, o: BallOptions = {}) {
    this.radius = o.radius ?? node.scaling.x / 2;
    this.friction = o.friction ?? 0.7; this.bounce = o.bounce ?? 0.6; this.kick = o.kick ?? 1.25; this.maxSpeed = o.maxSpeed ?? 14;
    this.gravity = o.gravity ?? 30; this.restitution = o.restitution ?? 0.45; this.roll = o.roll ?? 1;
    node.rotationQuaternion ??= Quaternion.FromEulerVector(node.rotation);
  }

  /** the heights it rolls in, for the walls that have one (a Mesh Collider's faces): from a step over its bottom to its
   * top, with a Ground (it rolls up a step, under a bridge); none without (stopped at any height) */
  private span() { const p = this.node.position, r = this.radius; return this.ground ? { lo: p.y - r + this.ground.maxStep, hi: p.y + r } : undefined; }

  update(dt: number, pushers: Pusher[] = []) {
    const p = this.node.position, r = this.radius;
    // pushed: overlapping a body, moved out to touching and sent away at least as fast as the body comes on
    for (const b of pushers) {
      if (b.pos.y > p.y + r || b.pos.y + 2 * r < p.y - r) continue; // over it or under it
      let nx = p.x - b.pos.x, nz = p.z - b.pos.z; const d = Math.hypot(nx, nz), min = r + b.radius;
      if (d >= min) continue;
      if (d < 1e-6) { nx = 1; nz = 0; } else { nx /= d; nz /= d; }
      // moved out to touching, never through a wall or into a block too high to roll onto (2026-11-30 (review): a ball
      // pressed against a wall was put inside it and rolled out of the arena)
      let out = min - d;
      const wall = this.zones.rayWall(p.x, p.z, nx, nz, out + r, undefined, this.span());
      if (wall) out = Math.max(0, wall.dist - r);
      if (this.ground && out > 0 && this.ground.blocked(p.x + nx * (out + r), p.z + nz * (out + r), p.y - r)) out = 0;
      p.x += nx * out; p.z += nz * out;
      const along = b.vx * nx + b.vz * nz, mine = this.vel.x * nx + this.vel.z * nz, want = Math.max(0, along) * this.kick;
      if (mine < want) {
        this.vel.x += nx * (want - mine); this.vel.z += nz * (want - mine);
        // a hard push: a little hop off the ground
        const dv = want - mine; if (!this.air && dv > 3) { this.vy = Math.min(4, dv * 0.18); this.air = true; }
      }
    }
    // on a slope: pulled down it (a rolling ball's share of gravity along the ground's gradient)
    if (this.ground && !this.air) {
      const e = 0.15, gh = (x: number, z: number) => this.ground!.heightAt(x, z);
      let gx = (gh(p.x + e, p.z) - gh(p.x - e, p.z)) / (2 * e), gz = (gh(p.x, p.z + e) - gh(p.x, p.z - e)) / (2 * e);
      const gm = Math.hypot(gx, gz); if (gm > 1) { gx /= gm; gz /= gm; } // (a stair's edge: no steeper than 45°)
      if (gm > 0.02) { const a = (5 / 7) * this.gravity / Math.sqrt(1 + Math.min(1, gm) ** 2); this.vel.x -= gx * a * dt; this.vel.z -= gz * a * dt; }
    }
    let speed = Math.hypot(this.vel.x, this.vel.z);
    if (speed > this.maxSpeed) { this.vel.x *= this.maxSpeed / speed; this.vel.z *= this.maxSpeed / speed; speed = this.maxSpeed; }
    if (speed < 0.02 && !this.air) { this.vel.x = this.vel.z = 0; this.rest(dt); return; }
    const ux = speed > 1e-6 ? this.vel.x / speed : 0, uz = speed > 1e-6 ? this.vel.z / speed : 0, step = speed * dt;
    // a wall ahead: bounce off it (the velocity mirrored in its plane, slowed)
    const hit = this.zones.rayWall(p.x, p.z, ux, uz, step + r, undefined, this.span());
    if (hit) {
      const vn = this.vel.x * hit.nx + this.vel.z * hit.nz;
      if (vn < 0) { this.vel.x -= (1 + this.bounce) * vn * hit.nx; this.vel.z -= (1 + this.bounce) * vn * hit.nz; }
    }
    // something drawn too high to roll onto: bounce off it on the axis it blocks
    if (this.ground) {
      const here = p.y - r, high = (x: number, z: number) => this.ground!.blocked(x, z, here);
      if (high(p.x + Math.sign(this.vel.x) * (r + Math.abs(this.vel.x) * dt), p.z)) this.vel.x *= -this.bounce;
      if (high(p.x, p.z + Math.sign(this.vel.z) * (r + Math.abs(this.vel.z) * dt))) this.vel.z *= -this.bounce;
    }
    const mx = this.vel.x * dt, mz = this.vel.z * dt;
    p.x += mx; p.z += mz;
    // rolling: about the axis across its way, its distance over its radius
    const dist = Math.hypot(mx, mz);
    if (dist > 1e-6) { Quaternion.RotationAxisToRef(this.axis.set(mz / dist, 0, -mx / dist), dist / r, this.spin); this.spin.multiplyToRef(this.node.rotationQuaternion!, this.node.rotationQuaternion!); }
    // slowed: its friction (a share each second) and, on the ground, its rolling resistance (steady)
    const k = Math.pow(1 - this.friction, dt);
    this.vel.x *= k; this.vel.z *= k;
    if (!this.air) { const sp = Math.hypot(this.vel.x, this.vel.z), lose = this.roll * dt; if (sp > 1e-6) { const f = Math.max(0, sp - lose) / sp; this.vel.x *= f; this.vel.z *= f; } }
    this.rest(dt);
  }

  /** on the ground, its centre a radius over it; off an edge or a step, falling under gravity and bouncing where it lands */
  private rest(dt: number) {
    if (!this.ground) return;
    const p = this.node.position, g = this.ground.heightAt(p.x, p.z, p.y - this.radius + this.ground.maxStep) + this.radius; // (what is within a step of its bottom: not a bill flying over it)
    if (!this.air) {
      if (p.y - g > 0.05) this.air = true; // (the ground dropped away under it: a step, the platform's edge)
      else { p.y = g; this.vy = 0; return; }
    }
    this.vy -= this.gravity * dt; p.y += this.vy * dt;
    if (p.y <= g) {
      p.y = g;
      // landed: bounced back up by a share of its fall, until the bounce is too small to see
      if (this.vy < -2) this.vy = -this.vy * this.restitution; else { this.vy = 0; this.air = false; }
    }
  }
}
