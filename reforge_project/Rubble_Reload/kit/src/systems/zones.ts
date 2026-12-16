// Kit (lifted from v2's game/zones.ts). Gameplay geometry from the layout's zones: wall boxes (Unity's layer 6 by
// default) as oriented boxes in the ground plane for the movement rays, and trigger boxes (pads, bays, sensors) as
// ground-plane AABBs. A Mesh Collider (Unity's, Tyler 2026-12-04) on the Wall layer blocks by its meshes' own shape:
// the start call reads each one's meshes once (systems/meshcollider.ts) into `meshShapes`, segments on the ground that
// the movement rays stop at, inside their bounds' box; with none read (a Zones made before the World, a test) its bounds'
// box stands in. Each segment keeps the heights it spans: a ray given the mover's own span (`span`, from a step above its
// feet to its headroom) passes a segment wholly below or above it (a low wall jumped over, a bridge walked under). A Box
// and a Capsule Collider keep the heights they span too (y0…y1, from their transform as they stand at the start, Tyler
// 2026-12-04), passed the same way; a wall the game adds itself (addWall) stands at any height, as before.
import type { Layout, Zone } from "../scene/layout";
import { physMat, type PhysMat } from "./physmat";

/** a wall's footprint: an oriented box; a Capsule Collider's (`cap`, its radius): the box's long axis (its own x) a segment
 * with round ends, hx its half-length round ends included, hz its radius; `mat` its Physic Material (none: Unity's default);
 * `layer` the wall's layer (the Layer Collision Matrix), absent: the Wall layer's (a playable's own code may make walls
 * without it: optional, so its code builds after a kit update; the review of 2026-12-03) */
export interface Obb { /** when it last turned on (performance.now(), ms; a Mesh Collider's push-out) */ onAt?: number; /** a Mesh Collider's faces' hull on the ground, counter-clockwise (x, z, …), made when first needed */ hull?: number[]; cx: number; cz: number; hx: number; hz: number; cos: number; sin: number; path: string; enabled: boolean; /** the collider's own Enabled (its object's activity aside; absent: on) */ own?: boolean; layer?: number; cap?: number; mat?: PhysMat | null; /** a Mesh Collider's segments on the ground (x0, z0, x1, z1, y0, y1, …, world, with the heights each spans), inside the box (cx, cz, hx, hz, unturned) */ segs?: ArrayLike<number>; /** the heights a Box or Capsule Collider spans (world; none: any height) */ y0?: number; y1?: number }

/** each Mesh Collider's shape on the ground, as the start call read it from its object's meshes (segments x0, z0, x1, z1,
 * y0, y1, …, world units): the Zones made after it use it (kept off the zone itself, so a save never writes it) */
export const meshShapes = new WeakMap<Zone, ArrayLike<number>>();
export interface Aabb { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number; path: string }
export interface WallHit { dist: number; nx: number; nz: number; mat?: PhysMat | null }

export class Zones {
  readonly walls: Obb[] = [];
  readonly triggers = new Map<string, Aabb>();

  /** the layout's colliders (a Rigidbody takes its object's own: take()) */
  private readonly all: readonly Zone[];
  /** Unity's Layer Collision Matrix (layout.render.physics): the pairs of layers that do not meet ("a,b", a ≤ b) */
  readonly ignore = new Set<string>();
  /** each object's layer (the layout's) */
  private readonly layers = new Map<string, number>();
  /** the scene's Physic Materials (layout.render.physics.materials), by name, each with Unity's defaults filled in */
  readonly materials = new Map<string, PhysMat>();
  constructor(layout: Layout, private wallLayer = 6) {
    this.all = layout.zones;
    for (const [a, b] of layout.render?.physics?.ignore ?? []) this.ignore.add(Zones.pair(a, b));
    for (const n of layout.nodes) this.layers.set(n.path, n.layer ?? 0);
    for (const [name, m] of Object.entries(layout.render?.physics?.materials ?? {})) this.materials.set(name, physMat(m));
    // a Rigidbody's own colliders are its shape, moving with it (take()): never a still wall, in any Zones made from this
    // layout (a project's code may make its own for its player, as the starter's main.ts)
    const bodies = new Set(layout.nodes.filter((n) => n.components?.some((c) => c.type === "Rigidbody")).map((n) => n.path));
    // what the gameplay components move about (a character: a Patrol, a Helper, the customers, the player): a capsule on it,
    // or under it, is its shape, never a still wall where it stood (the review of 2026-12-03)
    const MOVERS = new Set(["Patrol", "Helper", "Customers", "PlayerController", "EnemySpawner"]);
    const movers = layout.nodes.filter((n) => n.components?.some((c) => MOVERS.has(c.type))).map((n) => n.path);
    const moving = (p: string) => movers.some((m) => p === m || p.startsWith(m + "/"));
    for (const z of layout.zones) {
      // a capsule (new with Unity's Capsule Collider, the review of 2026-12-03): a trigger only when Is Trigger, a wall only
      // on the Wall layer and on nothing that moves; never a trigger zone by default as the earlier boxes are
      if (z.type === "capsule") {
        if (z.trigger) this.triggers.set(z.path, { minX: z.bounds.min[0], maxX: z.bounds.max[0], minZ: z.bounds.min[2], maxZ: z.bounds.max[2], minY: z.bounds.min[1], maxY: z.bounds.max[1], path: z.path });
        else if (z.layer === wallLayer && !bodies.has(z.path) && !moving(z.path)) this.walls.push({ ...Zones.capsule(z, wallLayer), mat: this.material(z.material) });
        continue;
      }
      // a Mesh Collider: a wall of its meshes' shape on the Wall layer (not a Rigidbody's, not on what moves), else an area
      // by its bounds as a box's
      if (z.type === "mesh") {
        const shape = meshShapes.get(z);
        if (z.layer === wallLayer && !bodies.has(z.path) && !moving(z.path) && !z.trigger) this.walls.push({ ...(shape ? Zones.segments(z, shape, wallLayer) : Zones.obb(z, wallLayer)), mat: this.material(z.material) });
        else if (z.layer !== wallLayer || z.trigger) this.triggers.set(z.path, { minX: z.bounds.min[0], maxX: z.bounds.max[0], minZ: z.bounds.min[2], maxZ: z.bounds.max[2], minY: z.bounds.min[1], maxY: z.bounds.max[1], path: z.path });
        continue;
      }
      // (a box: a sphere is a Rigidbody's shape only, as it was)
      const solid = z.type === "box";
      if (z.layer === wallLayer && solid && bodies.has(z.path) && !z.trigger) continue;
      if (z.layer === wallLayer && solid) this.walls.push({ ...Zones.obb(z, wallLayer), mat: this.material(z.material) });
      else if (solid) this.triggers.set(z.path, { minX: z.bounds.min[0], maxX: z.bounds.max[0], minZ: z.bounds.min[2], maxZ: z.bounds.max[2], minY: z.bounds.min[1], maxY: z.bounds.max[1], path: z.path });
    }
    // a wall under an object switched off in the layout is off too (Unity's activeInHierarchy), whatever the zone's own
    // flag says: a parent turned off after its zones were written left them blocking (a starter arena's walls, off under
    // its turned-off root, still stopped the player in the scene built over it)
    const off = new Set(layout.nodes.filter((n) => n.active === false).map((n) => n.path));
    if (off.size) for (const w of this.walls) for (let q: string | null = w.path; q; q = q.includes("/") ? q.slice(0, q.lastIndexOf("/")) : null) if (off.has(q)) { this.offAtStart.push({ w, own: w.own ?? true }); w.enabled = false; break; }
    // (found 2026-12-12: boards nailed across a doorway, faded when a pad was paid, still stopped the player: only a wall
    // off at the start followed its object) the others go off while their object is off, and come back with it
    const atStart = new Set(this.offAtStart.map((f) => f.w));
    for (const w of this.walls) if (!atStart.has(w)) this.onAtStart.push({ w, offed: false });
  }
  /** the walls on at the start: turned off by `follow` while their object is off (only those it turned off it turns back
   * on, so a wall a component switches itself, a Station's or the player's own, is left to it) */
  private readonly onAtStart: { w: Obb; offed: boolean }[] = [];
  /** the walls under an object off at the start, each with its collider's own Enabled (the zone's `active` was its
   * object's as it was saved, off then): they follow the object (`follow`) */
  private readonly offAtStart: { w: Obb; own: boolean }[] = [];
  /** the walls under objects off at the start on while their object is on (Unity's: a collider works while its object is
   * active in the hierarchy; a bin a pad turns on stops the player from then on, Master Cat 2026-12-10); `on`: whether the
   * object at a path is on now (with its parents) */
  follow(on: (path: string) => boolean | null) {
    const now = performance.now();
    for (const f of this.offAtStart) { const was = f.w.enabled; f.w.enabled = f.own && !!on(f.w.path); if (f.w.enabled && !was) f.w.onAt = now; }
    // (`on` null: no object at that path, a zone of its own: left as it is)
    for (const f of this.onAtStart) { const o = on(f.w.path); if (o === false && f.w.enabled) { f.w.enabled = false; f.offed = true; } else if (o && f.offed) { f.w.enabled = true; f.offed = false; f.w.onAt = now; } }
  }

  private static pair(a: number, b: number) { return a <= b ? `${a},${b}` : `${b},${a}`; }
  /** whether colliders on these two layers meet (Unity's Layer Collision Matrix) */
  collides(a: number, b: number) { return !this.ignore.size || !this.ignore.has(Zones.pair(a, b)); }
  /** a Physic Material by name (null: none, Unity's default) */
  material(name: string | undefined): PhysMat | null { return name ? this.materials.get(name) ?? null : null; }
  /** an object's layer (the layout's; 0: Default) */
  layerOf(path: string) { return this.layers.get(path) ?? 0; }

  private static obb(z: Zone, layer: number): Obb {
    // yaw from the quaternion (these boxes only turn about Y)
    const [qx, qy, qz, qw] = z.rot;
    const yaw = Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qy * qy + qz * qz));
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const lx = z.center[0] * z.scl[0], lz = z.center[2] * z.scl[2];
    // its heights: the box as it truly stands (tilted too), its centre's height plus its half extents along world up
    const h = [0, 1, 2].map((i) => Math.abs(z.size![i] * z.scl[i]) / 2), cy = z.pos[1] + turn(z.rot, z.center.map((v, i) => v * z.scl[i]))[1];
    const ey = [0, 1, 2].reduce((e, i) => e + Math.abs(turn(z.rot, [0, 1, 2].map((j) => (j === i ? 1 : 0)))[1]) * h[i], 0);
    return { cx: z.pos[0] + lx * cos + lz * sin, cz: z.pos[2] - lx * sin + lz * cos, hx: (z.size![0] * z.scl[0]) / 2, hz: (z.size![2] * z.scl[2]) / 2, cos, sin, path: z.path, enabled: z.active && z.enabled, own: z.enabled, layer, y0: cy - ey, y1: cy + ey };
  }

  /** a Mesh Collider's segments as a wall: the box round them (unturned) for a quick miss */
  private static segments(z: Zone, segs: ArrayLike<number>, layer: number): Obb {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i + 5 < segs.length; i += 6) for (const j of [i, i + 2]) { x0 = Math.min(x0, segs[j]); x1 = Math.max(x1, segs[j]); z0 = Math.min(z0, segs[j + 1]); z1 = Math.max(z1, segs[j + 1]); }
    if (x0 > x1) { x0 = x1 = z.pos[0]; z0 = z1 = z.pos[2]; }
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2 + 1e-3, hz: (z1 - z0) / 2 + 1e-3, cos: 1, sin: 0, path: z.path, enabled: z.active && z.enabled, own: z.enabled, layer, segs };
  }

  /** a Capsule Collider's footprint on the ground: its segment (between its round ends' centres) seen from above, widened
   * by its radius, whatever way it lies (upright: a circle). Unity's scaling: its radius by the larger of its other two
   * axes' scale, its height by its own axis's */
  private static capsule(z: Zone, layer: number): Obb {
    const dir = z.direction ?? 1, sc = z.scl.map(Math.abs), r = (z.radius ?? 0.5) * Math.max(...sc.filter((_, i) => i !== dir));
    const half = Math.max(0, ((z.height ?? 2) / 2) * sc[dir] - r);
    const rot = (v: number[]) => turn(z.rot, v);
    const c = rot(z.center.map((v, i) => v * z.scl[i])), a = rot([0, 1, 2].map((i) => (i === dir ? 1 : 0)));
    const len = Math.hypot(a[0], a[2]), s = half * len;
    const cos = len > 1e-6 ? a[0] / len : 1, sin = len > 1e-6 ? -a[2] / len : 0;
    // its heights: its segment's ends along world up, widened by its radius (upright: its whole height)
    const cy = z.pos[1] + c[1], ey = Math.abs(a[1]) * half + r;
    return { cx: z.pos[0] + c[0], cz: z.pos[2] + c[2], hx: s + r, hz: r, cos, sin, path: z.path, enabled: z.active && z.enabled, own: z.enabled, layer, cap: r, y0: cy - ey, y1: cy + ey };
  }

  /** a Rigidbody's object's own collider, as Unity's Rigidbody uses its colliders (Tyler, 2026-12-01): its first box or
   * sphere that is on and not Is Trigger, or null; its walls (the Wall layer's) leave the still walls, the body moving
   * with them now (the player pushes it instead of walking into where it stood) */
  take(path: string): Zone | null {
    for (let i = this.walls.length - 1; i >= 0; i--) if (this.walls[i].path === path) this.walls.splice(i, 1);
    return this.all.find((z) => z.path === path && !z.trigger && z.enabled) ?? null;
  }

  /** a wall the game adds itself (a block until it breaks): an oriented box in the ground plane, yaw in radians */
  addWall(path: string, cx: number, cz: number, hx: number, hz: number, yaw = 0): Obb {
    const w: Obb = { cx, cz, hx, hz, cos: Math.cos(yaw), sin: Math.sin(yaw), path, enabled: true, layer: this.wallLayer };
    this.walls.push(w);
    return w;
  }

  setWallEnabled(pathSuffix: string, enabled: boolean) { for (const w of this.walls) if (w.path.endsWith(pathSuffix)) w.enabled = enabled; }

  /** nearest enabled wall hit along the ray (ground plane), or null; `layer`: the mover's, a wall on a layer it does not
   * meet (the Layer Collision Matrix) let through; `span`: the heights the mover stands in (its feet plus a step to its
   * headroom), a wall (a Mesh Collider's segment, a Box or Capsule Collider) wholly below or above them let through (none:
   * every wall at any height) */
  rayWall(ox: number, oz: number, dx: number, dz: number, len: number, layer?: number, span?: Span): WallHit | null {
    let best: WallHit | null = null;
    for (const w of this.walls) {
      if (!w.enabled) continue;
      if (layer !== undefined && !this.collides(layer, w.layer ?? this.wallLayer)) continue;
      if (span && !inSpan(w, span)) continue;
      // to box space (rotate by -yaw about the centre); Unity's yaw turns +Z toward +X for positive angles
      const px = ox - w.cx, pz = oz - w.cz;
      const lx = px * w.cos - pz * w.sin, lz = px * w.sin + pz * w.cos;
      const ldx = dx * w.cos - dz * w.sin, ldz = dx * w.sin + dz * w.cos;
      // (a Mesh Collider's segments: only when the ray meets their box, in world space as they are)
      const hit = w.segs ? (slab(lx, lz, ldx, ldz, w.hx, w.hz, len) ? segsHit(ox, oz, dx, dz, len, w.segs, span) : null)
        : w.cap !== undefined ? capsuleHit(lx, lz, ldx, ldz, w.hx - w.cap, w.cap, len) : slab(lx, lz, ldx, ldz, w.hx, w.hz, len, true);
      if (hit && (!best || hit.dist < best.dist)) {
        // normal back to world space
        best = { dist: hit.dist, nx: hit.nx * w.cos + hit.nz * w.sin, nz: -hit.nx * w.sin + hit.nz * w.cos, mat: w.mat ?? null };
      }
    }
    return best;
  }

  /** found 2026-12-14 (a counter bought with the player standing where its Mesh Collider appears: every ray from inside
   * met one of its faces, so the player could not walk out; the 2026-12-11 escape covers boxes only): for a moment after
   * a Mesh Collider turns on, a mover standing in its outline (the hull of its faces on the ground) is slid out to the
   * hull's nearest edge and `gap` past it (Unity's character controller pushes itself out of a collider it is in).
   * Returns the way out, or null. (Only then: its faces are loose edges, not closed shapes, so "inside" is the hull's.) */
  pushOut(x: number, z: number, gap: number, layer?: number): { x: number; z: number } | null {
    const now = performance.now();
    for (const w of this.walls) {
      if (!w.enabled || !w.segs || w.onAt === undefined || now - w.onAt > 1500) continue;
      if (layer !== undefined && !this.collides(layer, w.layer ?? this.wallLayer)) continue;
      if (Math.abs(x - w.cx) > w.hx + gap || Math.abs(z - w.cz) > w.hz + gap) continue;
      const h = (w.hull ??= hull(w.segs));
      let inside = h.length >= 6, best = Infinity, bx = 0, bz = 0;
      for (let i = 0; i < h.length; i += 2) {
        const ax = h[i], az = h[i + 1], cx = h[(i + 2) % h.length], cz = h[(i + 3) % h.length];
        const ex = cx - ax, ez = cz - az, l2 = ex * ex + ez * ez;
        if (ex * (z - az) - ez * (x - ax) < 0) { inside = false; break; } // (the hull runs counter-clockwise)
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0, qx = ax + ex * t, qz = az + ez * t, d = Math.hypot(qx - x, qz - z);
        if (d < best) { best = d; bx = qx; bz = qz; }
      }
      if (!inside || best === Infinity) continue;
      const dx = bx - x, dz = bz - z, l = Math.hypot(dx, dz);
      // (on the edge itself: out along its outward normal)
      const ux = l > 1e-6 ? dx / l : 0, uz = l > 1e-6 ? dz / l : 0;
      return { x: ux * (l + gap), z: uz * (l + gap) };
    }
    return null;
  }

  /** ground-plane overlap of an oriented box (centre, half extents, yaw) with a trigger box (separating axes) */
  overlapsObb(path: string, cx: number, cz: number, hx: number, hz: number, yaw: number): boolean {
    const b = this.triggers.get(path);
    if (!b) return false;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const bx = (b.minX + b.maxX) / 2, bz = (b.minZ + b.maxZ) / 2, bhx = (b.maxX - b.minX) / 2, bhz = (b.maxZ - b.minZ) / 2;
    const dx = bx - cx, dz = bz - cz;
    const axes: [number, number, number, number][] = [[1, 0, bhx, Math.abs(c) * hx + Math.abs(s) * hz], [0, 1, bhz, Math.abs(s) * hx + Math.abs(c) * hz], [c, s, Math.abs(c) * bhx + Math.abs(s) * bhz, hx], [-s, c, Math.abs(s) * bhx + Math.abs(c) * bhz, hz]];
    for (const [ax, az, ra, rb] of axes) if (Math.abs(dx * ax + dz * az) > ra + rb) return false;
    return true;
  }

  /** ground-plane overlap of a circle with a trigger box */
  overlaps(path: string, x: number, z: number, r: number): boolean {
    const b = this.triggers.get(path);
    if (!b) return false;
    const cx = Math.max(b.minX, Math.min(x, b.maxX)), cz = Math.max(b.minZ, Math.min(z, b.maxZ));
    return (cx - x) ** 2 + (cz - z) ** 2 <= r * r;
  }
}

/** whether a Box or Capsule Collider's wall reaches into `span` (one with no heights, a Mesh Collider's box: yes; its
 * segments are checked one by one) */
export function inSpan(w: Obb, span: Span): boolean {
  return w.y0 === undefined || w.y1 === undefined || (w.y1 > span.lo && w.y0 < span.hi);
}

/** a vector turned by a quaternion (x, y, z, w): v + 2w(q×v) + 2q×(q×v) */
function turn(q: ArrayLike<number>, v: number[]): number[] {
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const tx = 2 * (qy * v[2] - qz * v[1]), ty = 2 * (qz * v[0] - qx * v[2]), tz = 2 * (qx * v[1] - qy * v[0]);
  return [v[0] + qw * tx + (qy * tz - qz * ty), v[1] + qw * ty + (qz * tx - qx * tz), v[2] + qw * tz + (qx * ty - qy * tx)];
}

/** the heights a mover stands in: from `lo` (its feet and the step it climbs) to `hi` (its headroom) */
export interface Span { lo: number; hi: number }

/** ray vs segments (x0, z0, x1, z1, y0, y1, …) on the ground: the nearest crossing within `len`, its normal the segment's
 * side the ray comes from (already in world space: a Mesh Collider's box is unturned); with `span`, only the segments
 * reaching into it */
export function segsHit(ox: number, oz: number, dx: number, dz: number, len: number, segs: ArrayLike<number>, span?: Span): WallHit | null {
  let best: WallHit | null = null;
  for (let i = 0; i + 5 < segs.length; i += 6) {
    if (span && (segs[i + 5] <= span.lo || segs[i + 4] >= span.hi)) continue;
    const ax = segs[i], az = segs[i + 1], ex = segs[i + 2] - ax, ez = segs[i + 3] - az;
    const den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue;
    const wx = ax - ox, wz = az - oz, t = (wx * ez - wz * ex) / den, u = (wx * dz - wz * dx) / den;
    if (t < 0 || t > len || u < 0 || u > 1 || (best && t >= best.dist)) continue;
    const el = Math.hypot(ex, ez); let nx = -ez / el, nz = ex / el;
    if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; }
    best = { dist: t, nx, nz };
  }
  return best;
}

/** the distance from (x, z) to the nearest of the segments (x0, z0, x1, z1, y0, y1, …) reaching into `span` (all, with
 * none), at most `cap` (the walkers' grid: how near a Mesh Collider's faces a cell is) */
export function segsDist(x: number, z: number, segs: ArrayLike<number>, cap: number, span?: Span): number {
  let best = cap;
  for (let i = 0; i + 5 < segs.length; i += 6) {
    if (span && (segs[i + 5] <= span.lo || segs[i + 4] >= span.hi)) continue;
    const ax = segs[i], az = segs[i + 1], ex = segs[i + 2] - ax, ez = segs[i + 3] - az, l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t); if (d < best) best = d;
  }
  return best;
}

/** ray vs a capsule seen from above, centred at the origin: the segment (−s, 0)…(s, 0) widened by r; inside: pushed out
 * the nearest way */
export function capsuleHit(ox: number, oz: number, dx: number, dz: number, s: number, r: number, len: number): WallHit | null {
  const qx = Math.max(-s, Math.min(s, ox)), ex = ox - qx, d = Math.hypot(ex, oz);
  if (d <= r) return d > 1e-6 ? { dist: 0, nx: ex / d, nz: oz / d } : { dist: 0, nx: 0, nz: Math.sign(oz) || 1 };
  let best: WallHit | null = null;
  // its flat sides (z = ±r between the ends)
  if (Math.abs(dz) > 1e-8) for (const side of [r, -r]) {
    const t = (side - oz) / dz;
    if (t < 0 || t > len || Math.sign(side - oz) !== Math.sign(dz)) continue;
    const x = ox + dx * t; if (Math.abs(x) > s) continue;
    if (!best || t < best.dist) best = { dist: t, nx: 0, nz: Math.sign(side) };
  }
  // its round ends
  for (const cx of s > 0 ? [s, -s] : [0]) {
    const px = ox - cx, b = px * dx + oz * dz, c = px * px + oz * oz - r * r, a = dx * dx + dz * dz;
    const disc = b * b - a * c; if (disc < 0 || a < 1e-12) continue;
    const t = (-b - Math.sqrt(disc)) / a; if (t < 0 || t > len) continue;
    if (!best || t < best.dist) { const hx = px + dx * t, hz = oz + dz * t; best = { dist: t, nx: hx / r, nz: hz / r }; }
  }
  return best;
}

/** ray vs axis-aligned box centred at the origin, in 2D; returns the entry distance and face normal */
function slab(ox: number, oz: number, dx: number, dz: number, hx: number, hz: number, len: number, escape = false): WallHit | null {
  // inside (found 2026-12-11: a counter bought with the player standing where its box appears; Unity's character controller
  // gets out of a collider it is in): free to move out through its nearest face, held on it otherwise
  if (escape && Math.abs(ox) <= hx && Math.abs(oz) <= hz) {
    const fx = hx - Math.abs(ox), fz = hz - Math.abs(oz), nx = fx <= fz ? Math.sign(ox) || 1 : 0, nz = fx <= fz ? 0 : Math.sign(oz) || 1;
    return dx * nx + dz * nz > 0 ? null : { dist: 0, nx, nz };
  }
  if (Math.abs(ox) <= hx && Math.abs(oz) <= hz) return { dist: 0, nx: -Math.sign(dx) || 1, nz: 0 }; // inside: push back
  let tmin = 0, tmax = len, nx = 0, nz = 0;
  for (const [o, d, h, axis] of [[ox, dx, hx, 0], [oz, dz, hz, 1]] as const) {
    if (Math.abs(d) < 1e-8) { if (Math.abs(o) > h) return null; continue; }
    let t1 = (-h - o) / d, t2 = (h - o) / d;
    let n = -Math.sign(d);
    if (t1 > t2) { [t1, t2] = [t2, t1]; }
    if (t1 > tmin) { tmin = t1; if (axis === 0) { nx = n; nz = 0; } else { nx = 0; nz = n; } }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (tmin > len || tmin < 0) return null;
  return { dist: tmin, nx, nz };
}

/** the convex hull (counter-clockwise, x, z, …) of the segments' ends (x0, z0, x1, z1, y0, y1, …): Andrew's monotone chain */
function hull(segs: ArrayLike<number>): number[] {
  const pts: [number, number][] = [];
  for (let i = 0; i + 5 < segs.length; i += 6) pts.push([segs[i], segs[i + 1]], [segs[i + 2], segs[i + 3]]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1)).flat();
}
