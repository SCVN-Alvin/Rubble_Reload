// Kit (lifted from v2's game/mover.ts). Ground movement with the original's wall rule: three rays ahead (centre, ±0.15 sideways), length
// speed·dt + 0.5; a hit blocks forward motion and the mover slides along the wall at 2 u/s. `clipMove`: a move that is not its
// own walk (a platform carrying it) by the same rays, scraped along the wall at once.
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Span, Zones } from "./zones";

const SLIDE_SPEED = 2;
const SIDE = 0.15;
const PROBE = 0.5;

export interface MoveResult { blocked: boolean; moved: boolean }

/** the mover's footprint for the rays: `reach` from the pivot to its front (0: a character), `side` the outer rays' offset */
export interface MoverShape { reach: number; side: number; /** its layer: walls it does not meet let it through (the Layer Collision Matrix) */ layer?: number;
  /** the heights it stands in (systems/ground.ts `span`): a Mesh Collider's faces wholly below or above let it through */ span?: Span }
const CHARACTER: MoverShape = { reach: 0, side: SIDE };

/**
 * Moves `pos` (in place, ground plane) toward (dx, dz) (unit) at `speed`; returns whether a wall blocked it. A vehicle
 * passes its shape: the rays run from the pivot `reach` further, and the outer ones sit at its half width.
 */
export function moveOnGround(pos: Vector3, dx: number, dz: number, speed: number, dt: number, zones: Zones, shape: MoverShape = CHARACTER): MoveResult {
  // in a Mesh Collider that has just turned on around it: slid out of its outline, quickly but not at once
  const out = zones.pushOut(pos.x, pos.z, shape.side + shape.reach + 0.3, shape.layer);
  if (out) { const l = Math.hypot(out.x, out.z), k = Math.min(1, Math.max(8 * dt, 0.02) / Math.max(1e-6, l - (shape.side + shape.reach + 0.3))); pos.x += out.x * k; pos.z += out.z * k; return { blocked: true, moved: true }; }
  const len = speed * dt + PROBE + shape.reach;
  const px = -dz, pz = dx; // sideways
  let hit = null;
  for (const s of [0, shape.side, -shape.side]) {
    const h = zones.rayWall(pos.x + px * s, pos.z + pz * s, dx, dz, len, shape.layer, shape.span);
    if (h && (!hit || h.dist < hit.dist)) hit = h;
  }
  if (!hit) { pos.x += dx * speed * dt; pos.z += dz * speed * dt; return { blocked: false, moved: true }; }
  // slide: project the direction on the wall plane; if nearly head-on take the tangent that agrees best
  const dot = dx * hit.nx + dz * hit.nz;
  let sx = dx - hit.nx * dot, sz = dz - hit.nz * dot;
  const sl = Math.hypot(sx, sz);
  if (sl < Math.sin(15 * Math.PI / 180)) {
    const tx = -hit.nz, tz = hit.nx;
    const sign = dx * tx + dz * tz >= 0 ? 1 : -1;
    sx = tx * sign; sz = tz * sign;
  } else { sx /= sl; sz /= sl; }
  const step = SLIDE_SPEED * dt;
  const spx = -sz, spz = sx;
  for (const s of [0, shape.side, -shape.side]) if (zones.rayWall(pos.x + spx * s, pos.z + spz * s, sx, sz, step + PROBE + shape.reach, shape.layer, shape.span)) return { blocked: true, moved: false };
  pos.x += sx * step; pos.z += sz * step;
  return { blocked: true, moved: true };
}

/**
 * A move that is not the mover's own walk (a platform carrying it, systems/ground.ts): `pos` moved by (dx, dz), units, as far
 * as the walls let it (Tyler 2026-12-04). The same three rays and the same distance from a wall as a walk; the part into the
 * wall is taken off and the part along it kept (carried into a wall, it is scraped along it), at once rather than at the
 * walk's slide speed. Returns how far it moved.
 */
export function clipMove(pos: Vector3, dx: number, dz: number, zones: Zones, shape: MoverShape = CHARACTER): { dx: number; dz: number } {
  const ray = (ox: number, oz: number, mx: number, mz: number) => {
    const l = Math.hypot(mx, mz); if (l < 1e-9) return null;
    const ux = mx / l, uz = mz / l, px = -uz, pz = ux;
    let hit = null;
    for (const s of [0, shape.side, -shape.side]) {
      const h = zones.rayWall(ox + px * s, oz + pz * s, ux, uz, l + PROBE + shape.reach, shape.layer, shape.span);
      if (h && (!hit || h.dist < hit.dist)) hit = h;
    }
    return hit ? { hit, l, ux, uz } : null;
  };
  const r = ray(pos.x, pos.z, dx, dz);
  if (!r) { pos.x += dx; pos.z += dz; return { dx, dz }; }
  // up to the walk's distance from the wall, then what is left along the wall
  const go = Math.max(0, Math.min(r.l, r.hit.dist - PROBE - shape.reach)), rest = r.l - go;
  let mx = r.ux * go, mz = r.uz * go;
  const dot = r.ux * r.hit.nx + r.uz * r.hit.nz;
  let tx = (r.ux - r.hit.nx * dot) * rest, tz = (r.uz - r.hit.nz * dot) * rest;
  if (ray(pos.x + mx, pos.z + mz, tx, tz)) { tx = 0; tz = 0; }
  mx += tx; mz += tz;
  pos.x += mx; pos.z += mz;
  return { dx: mx, dz: mz };
}
