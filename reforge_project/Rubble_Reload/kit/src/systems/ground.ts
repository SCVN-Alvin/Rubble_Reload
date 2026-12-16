// Kit. Walking on what is there instead of a flat ground (a navmesh's effect without baking one): the height under a
// point is the top of whatever drawn mesh a ray straight down from above the map meets first, so a ramp, stairs, a
// platform and the floor need no data of their own, and the editor's moved or resized block is walked on as it is drawn.
// A step up of at most `maxStep` is climbed (a stair's riser, a ramp's slope a frame at a time); a higher one stops the
// mover like a wall, sliding along it on the free axis; a step down is a fall, eased by `gravity`; `jump(speed)` throws
// the mover up from where it stands (in the air it lands on whatever it comes down on: a jump onto a low block). Walls on
// the Wall layer still come first (systems/mover.ts); this runs on the mover's result.
// `stepSmooth` (Tyler, 2026-12-04: "xem xét làm mượt các bước chân"): a step up or down is still taken at once for what
// it stands on and what stops it, but the mover is shown rising or sinking to it over about that many seconds (the step
// kept as an offset that eases to nothing as Unity's Mathf.SmoothDamp does), so a flight of stairs is climbed as a glide
// and a camera following it needs little easing of its own; a jump's arc and a landing are shown as they are. Not as
// Unity: its CharacterController takes a step at once, with no easing.
// `slopeLimit` (degrees, Unity's CharacterController Slope Limit, 45 by default): a surface steeper than that is not
// climbed: the step's uphill part is taken off (it slides along the slope's contour, as Unity's), walking down it or
// across it is free; a stair's tread is level, so stairs are climbed by the step height as before. As Unity's Step Offset
// comes before it, a steep face that ends within `maxStep` of the feet (a kerb's bevel, a small wedge) is climbed as a step.
// `others` (Tyler, 2026-12-04: a still Rigidbody as a platform): the layout's Rigidbodies, whose meshes are not ground (the
// player pushes them), are stood and landed on by their tops (a jump onto a crate), and one the player cannot push
// (Kinematic, or not Pushable) stops it as a drawn block does. Not as Unity: a CharacterController pushes no Rigidbody;
// here the player pushes a Pushable one from the side and stands on it from above. Standing on one that moves (a Kinematic
// platform or lift moved by its animation, a crate pushed along), it is carried by how far the body moved each step
// (not turned with it), stopped by a drawn block and, through `clipCarry`, by the Wall layer's walls as its walk is;
// Unity's CharacterController rides nothing by itself (a game parents it to the platform).
import { Ray } from "@babylonjs/core/Culling/ray";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Scene } from "@babylonjs/core/scene";
import { smoothDamp } from "./vcam";

export interface GroundOptions {
  /** meshes that are not ground (the player's own, effects): true leaves the mesh out */
  ignore?: (m: AbstractMesh) => boolean;
  /** the highest step climbed without a ramp (units) */
  maxStep?: number;
  /** the fall's acceleration (units/s²) */
  gravity?: number;
  /** the ray's start, above every walkable top (units) */
  top?: number;
  /** how high above its feet something stops the mover (units): higher passes over its head (a bridge, a bill flying by) */
  headroom?: number;
  /** a step up or down shown eased over about this many seconds (0, the default: at once) */
  stepSmooth?: number;
  /** the steepest slope climbed (degrees, Unity's Slope Limit; default 45; 90: any) */
  slopeLimit?: number;
}

/** what a mover stands on besides what is drawn (the layout's Rigidbodies, systems/body.ts): their tops under a point (at
 * most `below`; -Infinity none), and one it cannot push standing there */
export interface GroundOthers {
  topAt(x: number, z: number, below: number): number;
  solidAt?(x: number, z: number): { top: number; bottom: number } | null;
  /** what it stands on with its feet at `y`, as a handle whose `at()` is where that thing is now: it is carried along */
  bodyAt?(x: number, z: number, y: number): { ref: unknown; at(): { x: number; y: number; z: number } } | null;
}

export class Ground {
  readonly maxStep: number;
  private gravity: number; private top: number;
  /** the vertical speed (units/s, up positive): 0 on the ground */
  private vy = 0; private air = false;
  private ray = new Ray(new Vector3(), new Vector3(0, -1, 0), 1);
  private headroom: number;
  /** the step easing: its time, the offset still to ease away and its speed, the height last shown and the true one */
  stepSmooth: number;
  /** the steepest slope climbed (degrees; read each step) */
  slopeLimit: number;
  private off = 0; private offV = { v: 0 }; private shownY: number | null = null; private trueY = 0;
  private pred: (m: AbstractMesh) => boolean;
  // 2026-11-30 (review): the game's "not ground" test walks the player's and effects' nodes for every mesh, every pick:
  // asked once a frame per mesh
  private ignored = new Map<AbstractMesh, boolean>(); private frame = -1;
  /** what it stands on besides what is drawn: the Rigidbodies' tops (a still crate is a platform to jump onto; one it pushes
   * is pushed from the side, stood on from above), set by the game or the Player Controller; null: what is drawn only */
  others: GroundOthers | null = null;
  /** the body it stood on at the end of the last step and where that body was then: carried by how far it moved since */
  private ride: { ref: unknown; at(): { x: number; y: number; z: number }; x: number; y: number; z: number } | null = null;
  /** the walls' say over a carry (the mover's rays, systems/mover.ts `clipMove`): `pos` moved by (dx, dz) as far as the Wall
   * layer's walls let it; null: carried through them (only a drawn block stops it) */
  clipCarry: ((pos: Vector3, dx: number, dz: number) => void) | null = null;

  constructor(private scene: Scene, o: GroundOptions = {}) {
    this.maxStep = o.maxStep ?? 0.45; this.gravity = o.gravity ?? 30; this.top = o.top ?? 50; this.headroom = o.headroom ?? 1.8;
    this.stepSmooth = Math.max(0, o.stepSmooth ?? 0);
    this.slopeLimit = o.slopeLimit ?? 45;
    this.ray.length = this.top + 10;
    const ignore = o.ignore ?? (() => false);
    // not isPickable: the start call turns picking off on the merged static scenery (no pointer picks it), which is the
    // ground here; with a predicate Babylon's pick asks only it
    this.pred = (m) => {
      if (!m.isEnabled() || !m.isVisible || m.skeleton || m.getTotalVertices() <= 0) return false;
      // (an effect's mesh marked `notGround`, a trail's ribbon, a line, the sprite batch, is never stood on)
      if ((m.metadata as { notGround?: boolean } | null)?.notGround) return false;
      let out = this.ignored.get(m);
      if (out === undefined) { out = ignore(m); this.ignored.set(m, out); }
      return !out;
    };
  }

  /** the nearest drawn surface a ray straight down from (x, from, z) meets within `len`: its height and its mesh's lowest
   * point; null when none */
  private down(x: number, from: number, z: number, len: number): { y: number; bottom: number; normal: Vector3 } | null {
    const f = this.scene.getFrameId();
    if (f !== this.frame) { this.frame = f; this.ignored.clear(); }
    this.ray.origin.set(x, from, z); this.ray.length = len;
    const hit = this.scene.pickWithRay(this.ray, this.pred);
    if (!hit?.hit) return null;
    // the face's own normal (not the vertices': a ramp's slope as it is drawn), turned up; none known: straight up
    const n = hit.getNormal?.(true, false) ?? null;
    const normal = n && n.lengthSquared() > 1e-12 ? (n.y < 0 ? n.scaleInPlace(-1) : n).normalize() : new Vector3(0, 1, 0);
    return { y: hit.pickedPoint ? hit.pickedPoint.y : from - hit.distance, bottom: hit.pickedMesh ? hit.pickedMesh.getBoundingInfo().boundingBox.minimumWorld.y : -Infinity, normal };
  }

  /** the surface under (x, z) at most `below` high: its height (0 when none, as heightAt) and its normal (up when none):
   * a stair's tread straight up, a ramp's slope tilted (Foot IK turns the feet to it, Slope Limit reads its steepness) */
  /** Unity's Step Offset over its Slope Limit: whether the steep face at (x, z), walked along (mx, mz), ends within a step
   * of the feet `y` (its top a walkable surface no higher than y + maxStep, reached rising all the way: a ray from inside a
   * taller ramp meets the floor under it, lower, and is not taken for its top) */
  private shortRise(x: number, z: number, mx: number, mz: number, y: number, cosLim: number): boolean {
    const ml = Math.hypot(mx, mz); if (ml < 1e-9) return false;
    const ux = mx / ml, uz = mz / ml, tan = Math.tan((Math.max(0, this.slopeLimit) * Math.PI) / 180);
    const far = Math.min(1, tan > 1e-6 ? this.maxStep / tan + 0.05 : 1); // (a steeper face than the limit rises a step within this)
    let prev = this.surfaceAt(x, z, y + this.maxStep).y;
    for (let d = 0.04; d <= far + 1e-9; d += 0.04) {
      const s = this.surfaceAt(x + ux * d, z + uz * d, y + this.maxStep);
      if (s.y < prev - 1e-3) return false;
      if (s.normal.y >= cosLim) return s.y <= y + this.maxStep + 1e-4;
      prev = s.y;
    }
    return false;
  }

  surfaceAt(x: number, z: number, below = Infinity): { y: number; normal: Vector3 } {
    const from = Math.min(this.top, below + 1e-3), d = this.down(x, from, z, from + 10);
    const o = this.others?.topAt(x, z, below) ?? -Infinity; // (a body's top: level)
    if (o > (d ? d.y : 0)) return { y: o, normal: new Vector3(0, 1, 0) };
    return d ? { y: d.y, normal: d.normal } : { y: 0, normal: new Vector3(0, 1, 0) };
  }

  /** the top of the highest drawn surface under (x, z) at most `below` high (default: any), 0 when none. A mover asks for
   * what is within a step of its feet, so something passing over it (a bill flying to it, an item, a shot, a bridge) is
   * never stood on (2026-11-30 (review): the player was lifted onto every bill and bounced at each payment) */
  heightAt(x: number, z: number, below = Infinity): number {
    const from = Math.min(this.top, below + 1e-3), y = this.down(x, from, z, from + 10)?.y ?? 0;
    return this.others ? Math.max(y, this.others.topAt(x, z, below)) : y;
  }

  /** something at (x, z) a mover with its feet at `y` cannot step onto or pass under: the highest surface there more than a
   * step up, unless it is higher than its head on something that starts above its head too (a bridge, a bill flying over).
   * A wall taller than the head, and the merged static scenery, still stop it as before. `head`: the mover's height (a
   * Rigidbody's own; default the player's headroom) */
  blocked(x: number, z: number, y: number, head = this.headroom): boolean {
    // (a body it cannot push: a block of its own, as a drawn one)
    const s = this.others?.solidAt?.(x, z);
    if (s && s.top - y > this.maxStep && (s.top - y <= head || s.bottom < y + head)) return true;
    const t = this.down(x, this.top, z, this.top + 10);
    if (!t || t.y - y <= this.maxStep) return false;
    return t.y - y <= head || t.bottom < y + head;
  }

  /** on the ground (not jumping or falling) */
  get grounded(): boolean { return !this.air; }

  /** a jump: up at `speed` (units/s; the height reached is speed² / 2·gravity), only from the ground; false in the air */
  jump(speed: number): boolean {
    if (this.air) return false;
    this.vy = speed; this.air = true;
    return true;
  }

  /**
   * Keeps a mover's step (`pos` moved this frame from `fromX`, `fromZ`, at height `pos.y`) on what it can stand on:
   * where something ahead stands more than a step high it slides on the free axis or stays; then its height goes to the
   * ground's (up at once, down as a fall). `probe`: how far ahead of the pivot the body reaches (its radius), checked too.
   * Returns whether the step was stopped (all or part).
   */
  /** the heights the mover at `pos` stands in, for the walls that have a height (a Mesh Collider's faces, systems/zones.ts):
   * from its true feet (the step being eased away left out) and the step it climbs to its headroom */
  span(pos: Vector3): { lo: number; hi: number } {
    const feet = this.stepSmooth > 0 && this.shownY !== null && Math.abs(pos.y - this.shownY) < 1e-6 ? this.trueY : pos.y;
    return { lo: feet + this.maxStep, hi: feet + this.headroom };
  }

  follow(pos: Vector3, fromX: number, fromZ: number, dt: number, probe = 0.3): boolean {
    // (the true height under the eased one shown; moved by anything else since: as it is now, nothing left to ease)
    const easing = this.stepSmooth > 0 && this.shownY !== null && Math.abs(pos.y - this.shownY) < 1e-6;
    if (!easing) { this.off = 0; this.offV.v = 0; }
    let y = easing ? this.trueY : pos.y;
    // carried by the body it stands on (a moving platform, a lift): by how far that body moved since the last step, added
    // to this frame's walk and stopped with it by a block in the way (carried into a pillar, it is scraped off, as Unity's
    // CharacterController.Move with the platform's motion); a Wall-layer wall by the mover's rays (`clipCarry`), the part into
    // it taken off
    if (this.ride && !this.air) {
      const now = this.ride.at(), cx = now.x - this.ride.x, cy = now.y - this.ride.y, cz = now.z - this.ride.z;
      if (cx || cz) { if (this.clipCarry) this.clipCarry(pos, cx, cz); else { pos.x += cx; pos.z += cz; } }
      if (cy) { y += cy; pos.y += cy; if (this.shownY !== null) this.shownY += cy; }
    }
    this.ride = null;
    const wasAir = this.air, dx = pos.x - fromX, dz = pos.z - fromZ, d = Math.hypot(dx, dz);
    const ok = (x: number, z: number, ux: number, uz: number) => !this.blocked(x, z, y) && (probe <= 0 || !this.blocked(x + ux * probe, z + uz * probe, y));
    let stopped = false;
    if (d > 1e-6 && !ok(pos.x, pos.z, dx / d, dz / d)) {
      stopped = true;
      if (Math.abs(dx) > 1e-6 && ok(fromX + dx, fromZ, Math.sign(dx), 0)) pos.z = fromZ;
      else if (Math.abs(dz) > 1e-6 && ok(fromX, fromZ + dz, 0, Math.sign(dz))) pos.x = fromX;
      else { pos.x = fromX; pos.z = fromZ; }
    }
    // too steep to climb (Slope Limit): the uphill part of the step taken off, sliding along the slope; still climbing
    // a steep face after that: stopped
    if (!this.air && this.slopeLimit < 90 && (pos.x !== fromX || pos.z !== fromZ)) {
      const cosLim = Math.cos((Math.max(0, this.slopeLimit) * Math.PI) / 180);
      const steepUp = (x: number, z: number) => { const s = this.surfaceAt(x, z, y + this.maxStep); return s.y > y + 1e-4 && s.normal.y < cosLim ? s.normal : null; };
      // (Unity's Step Offset first: a steep face no taller than a step, a kerb's bevel, a wedge, is climbed as a step)
      const n = steepUp(pos.x, pos.z);
      if (n && !this.shortRise(pos.x, pos.z, pos.x - fromX, pos.z - fromZ, y, cosLim)) {
        stopped = true;
        let mx = pos.x - fromX, mz = pos.z - fromZ;
        const gl = Math.hypot(n.x, n.z); // (the normal's level part points downhill)
        if (gl > 1e-6) { const ux = n.x / gl, uz = n.z / gl, dot = mx * ux + mz * uz; if (dot < 0) { mx -= dot * ux; mz -= dot * uz; } }
        pos.x = fromX + mx; pos.z = fromZ + mz;
        if (steepUp(pos.x, pos.z)) { pos.x = fromX; pos.z = fromZ; }
      }
    }
    const h = this.heightAt(pos.x, pos.z, y + this.maxStep);
    let ny = y;
    // on the ground: a step up taken at once, a step down (a stair, down a ramp) followed, not fallen
    if (!this.air && h >= y - this.maxStep) { ny = h; this.vy = 0; }
    else {
      // in the air (a jump, or walked off an edge): up and down under gravity, landing on what it comes down on
      this.air = true; this.vy -= this.gravity * dt; ny += this.vy * dt;
      if (ny <= h) { ny = h; this.vy = 0; this.air = false; }
    }
    if (this.stepSmooth > 0) {
      // a change on the ground (a step, a stair, a ramp) kept as an offset eased away; in the air it is shown as it is
      if (!wasAir && !this.air) this.off -= ny - y;
      if (Math.abs(this.off) > 2) { this.off = 0; this.offV.v = 0; }
      this.off = dt > 0 ? smoothDamp(this.off, 0, this.offV, this.stepSmooth, dt) : this.off;
      this.trueY = ny; pos.y = ny + this.off; this.shownY = pos.y;
    } else pos.y = ny;
    // standing on a body: ridden next step
    if (!this.air && this.others?.bodyAt) { const b = this.others.bodyAt(pos.x, pos.z, ny); if (b) { const p = b.at(); this.ride = { ref: b.ref, at: b.at, x: p.x, y: p.y, z: p.z }; } }
    return stopped;
  }
}
