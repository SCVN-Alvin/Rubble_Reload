// Kit. One object walking a route on the ground, the way the kit's walkers share (Tyler, 2026-12-01: the Helper and the
// Patrol each had their own copy of it): corner to corner on the ground plane (its height kept), placed through its
// parent; turned toward where it goes, at once (the Helper's) or at an Angular Speed (Unity's NavMesh Agent, the
// Patrol's); moving at its speed at once, or reaching it by an Acceleration; its Animator's walk parameter set as it
// starts and stops (once each, and never again once the object turns out to have no Animator).
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

export interface WalkStep {
  /** units per second */
  speed: number;
  /** degrees per second it turns toward its way (absent: at once) */
  angularSpeed?: number;
  /** units per second² its speed rises by up to `speed` (absent: at once) */
  acceleration?: number;
  /** false: it moves without turning (backing out of a block, facing it) */
  turn?: boolean;
}

export class Walker {
  /** the corners still to walk to (world), the first next */
  route: Vector3[] = [];
  /** its speed now (u/s; with an acceleration, rising toward the step's speed) */
  v = 0;
  private walking: boolean | null = null;
  private params = true;
  constructor(readonly node: TransformNode, private setParam?: (name: string, v: number) => boolean) {}

  here() { return this.node.getAbsolutePosition(); }
  /** put at a world point (through its parent's frame) */
  place(w: Vector3) {
    const par = this.node.parent as TransformNode | null;
    if (par) this.node.position.copyFrom(Vector3.TransformCoordinates(w, par.computeWorldMatrix(true).clone().invert())); else this.node.position.copyFrom(w);
  }
  /** its heading (radians about Y) */
  yaw() { return this.node.rotationQuaternion ? this.node.rotationQuaternion.toEulerAngles().y : this.node.rotation.y; }
  /** turned at once to face a world point (on the ground plane) */
  face(to: Vector3) {
    const p = this.here(), dx = to.x - p.x, dz = to.z - p.z;
    if (dx * dx + dz * dz > 1e-4) this.node.rotationQuaternion = Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0);
  }
  /** one frame along the route: false when there is none; `corner` true when it reached the next corner this frame */
  step(dt: number, o: WalkStep): { moved: boolean; corner: boolean } {
    if (!this.route.length) return { moved: false, corner: false };
    const to = this.route[0], p = this.here(), dx = to.x - p.x, dz = to.z - p.z, l = Math.hypot(dx, dz);
    if (o.turn !== false) {
      if (o.angularSpeed === undefined) this.face(to);
      else {
        const want = Math.atan2(dx, dz), cur = this.yaw(); let dA = want - cur;
        while (dA > Math.PI) dA -= Math.PI * 2; while (dA < -Math.PI) dA += Math.PI * 2;
        const maxA = (o.angularSpeed * Math.PI / 180) * dt;
        this.node.rotationQuaternion = Quaternion.FromEulerAngles(0, cur + Math.max(-maxA, Math.min(maxA, dA)), 0);
      }
    }
    this.v = o.acceleration === undefined ? o.speed : Math.min(o.speed, this.v + o.acceleration * dt);
    const s = this.v * dt;
    if (l <= s) { this.place(new Vector3(to.x, p.y, to.z)); this.route.shift(); return { moved: true, corner: true }; }
    this.place(new Vector3(p.x + (dx / l) * s, p.y, p.z + (dz / l) * s));
    return { moved: true, corner: false };
  }
  /** its Animator's walk parameter (`name` empty: none) set to 1 as it starts walking, 0 as it stops */
  animate(on: boolean, name: string) {
    if (on === this.walking) return;
    this.walking = on;
    if (name && this.params && this.setParam) this.params = this.setParam(name, on ? 1 : 0);
  }
}
