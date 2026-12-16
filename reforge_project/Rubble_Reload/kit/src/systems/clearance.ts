// Kit (lifted from 009's game.ts, M7a A-75 / G-6). A vehicle or character's footprint on the ground (an oriented box:
// `back` / `front` along its facing, `half` to each side) and what an unlock or a spawn needs from it: the distance from
// a point to the footprint, its overlap with an axis-aligned rectangle (a pad, a drop square), and a clear spot to ease
// it to when something appears where it stands (the shortest way among `dirs` directions, straight away first, landing
// outside `radius`, off the given rectangles and short of the walls, preferring spots away from `avoid` points).
// 009: a cannon bought from its pad eased the bulldozer 4.2–8.4 u clear in 0.35 s, the cannon rising 0.2 s in.
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Tweens } from "./tween";
import type { Zones } from "./zones";

export interface Footprint { back: number; front: number; half: number }

/** the footprint's facing angle (atan2 of its forward x and z) */
export const yawOf = (root: TransformNode) => Math.atan2(root.forward.x, root.forward.z);

/** distance from point `at` to the footprint standing at `pos` facing `yaw` (0 inside) */
export function footprintDistance(pos: Vector3, yaw: number, fp: Footprint, at: Vector3): number {
  const vx = at.x - pos.x, vz = at.z - pos.z, c = Math.cos(yaw), s = Math.sin(yaw);
  const lx = vx * c - vz * s, lz = vx * s + vz * c;
  return Math.hypot(Math.max(Math.abs(lx) - fp.half, 0), Math.max(lz - fp.front, -fp.back - lz, 0));
}

/** does the footprint overlap an axis-aligned rectangle (centre, half sizes)? (separating axes) */
export function footprintOverlapsRect(pos: Vector3, yaw: number, fp: Footprint, at: Vector3, h: number | { x: number; z: number }): boolean {
  const half = typeof h === "number" ? { x: h, z: h } : h;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const mid = (fp.front - fp.back) / 2, hz = (fp.front + fp.back) / 2, hx = fp.half;
  const cx = pos.x + s * mid, cz = pos.z + c * mid;
  const dx = at.x - cx, dz = at.z - cz;
  const axes: [number, number, number, number][] = [[1, 0, half.x, Math.abs(c) * hx + Math.abs(s) * hz], [0, 1, half.z, Math.abs(s) * hx + Math.abs(c) * hz], [c, -s, Math.abs(c) * half.x + Math.abs(s) * half.z, hx], [s, c, Math.abs(s) * half.x + Math.abs(c) * half.z, hz]];
  return !axes.some(([ax, az, ra, rb]) => Math.abs(dx * ax + dz * az) > ra + rb);
}

export interface ClearOptions {
  /** what appears, and how far the footprint must stay from its centre */
  centre: Vector3; radius: number;
  /** rectangles to land off (open pads: standing on one would start paying it) */
  rects?: { at: Vector3; half: number | { x: number; z: number } }[];
  /** other things to keep `radius` from if possible (other cannons): a spot near one costs `avoidCost` */
  avoid?: Vector3[]; avoidCost?: number;
  /** walls: the move must not cross one (a ray along it, plus the footprint's front) */
  zones?: Zones;
  dirs?: number; step?: number; maxDist?: number;
}

/** a spot clear of `centre` for the footprint now at `pos`, or null when it is clear already or nothing fits */
export function findClearSpot(pos: Vector3, yaw: number, fp: Footprint, o: ClearOptions): Vector3 | null {
  if (footprintDistance(pos, yaw, fp, o.centre) > o.radius) return null;
  const dirs = o.dirs ?? 16, step = o.step ?? 0.2, maxDist = o.maxDist ?? 9, avoidCost = o.avoidCost ?? 6;
  const away = Math.atan2(pos.x - o.centre.x, pos.z - o.centre.z);
  let best: Vector3 | null = null, bestCost = Infinity;
  for (let k = 0; k < dirs; k++) {
    const a = away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((2 * Math.PI) / dirs), dx = Math.sin(a), dz = Math.cos(a);
    for (let d = step; d <= maxDist; d += step) {
      const p = new Vector3(pos.x + dx * d, pos.y, pos.z + dz * d);
      if (footprintDistance(p, yaw, fp, o.centre) <= o.radius) continue;
      const free = !(o.rects ?? []).some((r) => footprintOverlapsRect(p, yaw, fp, r.at, r.half)) && !o.zones?.rayWall(pos.x, pos.z, dx, dz, d + fp.front);
      const cost = d + 0.3 * Math.ceil(k / 2) + ((o.avoid ?? []).some((q) => footprintDistance(p, yaw, fp, q) <= o.radius) ? avoidCost : 0);
      if (free && cost < bestCost) { bestCost = cost; best = p; }
      break;
    }
  }
  return best;
}

/** ease `root` to `to` over `dur` s (ease-out), then `done` */
export function easeTo(tweens: Tweens, root: TransformNode, to: Vector3, dur = 0.35, done?: () => void) {
  const from = root.position.clone();
  tweens.add(dur, (k) => k * (2 - k), (k) => Vector3.LerpToRef(from, to, k, root.position), done);
}
