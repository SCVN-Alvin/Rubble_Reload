// Kit. Ground navigation for the gameplay components (D-177 item 6: helpers, enemies): a grid of `cell` u over the
// walls' extent, a cell blocked when a circle of the walker's radius around it touches an enabled wall (the layout's
// Wall-layer boxes and the components' own: a block until it breaks, a counter) or one of the bodies given; A* with eight
// neighbours, then the path shortened to the corners that matter (line of sight on the grid). The walls are read on
// each query, so a path goes around what stands at that moment. With `obstacles` (meshObstacles: Unity's NavMesh bake)
// the drawn meshes in a walker's way block too (a platform, a block, a post), read once at the first path (rebake()).
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { inSpan, segsDist, type Zones, type Obb } from "./zones";

/** Unity's NavMesh bake, as far as a flat grid goes: the drawn meshes that stand in a walker's way (their top more than a
 * step over the floor, their bottom under a walker's head: a platform, a block, a post, a counter; not the floor, a low
 * step, a pad, an arm or a sign over its head; a ramp or a platform's top under 45° neither) as small squares along their
 * footprint on the ground. `skip`: the moving ones (the
 * player, a ball, a Rigidbody, the editor's helpers); a skinned mesh (a character), an effect's or a line's are never in */
/** Unity's Navigation bake settings as the layout keeps them (layout.render.nav), with their defaults */
export interface NavSettings { radius: number; height: number; step: number }
export const NAV_DEFAULTS: NavSettings = { radius: 0.45, height: 1.8, step: 0.45 };
export const navSettings = (n?: Partial<NavSettings> | null): NavSettings => ({ radius: n?.radius ?? NAV_DEFAULTS.radius, height: n?.height ?? NAV_DEFAULTS.height, step: n?.step ?? NAV_DEFAULTS.step });

export function meshObstacles(scene: Scene, skip: (m: AbstractMesh) => boolean, o: { floor?: number; step?: number; height?: number } = {}): Obb[] {
  // triangle by triangle (the game merges its static scenery into one mesh: its box would be the whole map): each steep
  // triangle in a walker's band (its top over a step, its bottom under a walker's head) as its footprint, cell by cell
  const floor = o.floor ?? 0, step = o.step ?? 0.45, height = o.height ?? 1.8, out: Obb[] = [], seen = new Set<string>();
  for (const m of scene.meshes) {
    if (!m.isEnabled() || !m.isVisible || m.skeleton || m.getTotalVertices() <= 0 || m.name.startsWith("fx:") || m.name.startsWith("edit:")) continue;
    if ((m.metadata as { notGround?: boolean } | null)?.notGround || skip(m)) continue;
    const bb = m.getBoundingInfo().boundingBox;
    if (bb.maximumWorld.y <= floor + step || bb.minimumWorld.y >= floor + height) continue;
    const pos = m.getVerticesData("position"), idx = m.getIndices();
    if (!pos || !idx || !idx.length) continue;
    const w = m.computeWorldMatrix(true).m, X = new Float32Array(pos.length / 3), Y = new Float32Array(pos.length / 3), Z = new Float32Array(pos.length / 3);
    for (let v = 0, k = 0; v < pos.length; v += 3, k++) {
      const x = pos[v], y = pos[v + 1], z = pos[v + 2];
      X[k] = x * w[0] + y * w[4] + z * w[8] + w[12]; Y[k] = x * w[1] + y * w[5] + z * w[9] + w[13]; Z[k] = x * w[2] + y * w[6] + z * w[10] + w[14];
    }
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      const y0 = Math.min(Y[a], Y[b], Y[c]), y1 = Math.max(Y[a], Y[b], Y[c]);
      if (y1 <= floor + step || y0 >= floor + height) continue;
      // a surface a walker can walk on (a ramp, a platform's top: under 45°, Unity's Max Slope) is not in its way; only
      // the steep ones are (a wall, a block's side, a post)
      const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[c] - X[a], vy = Y[c] - Y[a], vz = Z[c] - Z[a];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-9 || Math.abs(ny) / nl >= MAX_SLOPE_COS) continue;
      footprint(X[a], Z[a], X[b], Z[b], X[c], Z[c], m.name, out, seen);
    }
  }
  return out;
}
/** Unity's Max Slope (45°) as the cosine of a surface's tilt: steeper than this, a walker cannot walk on it */
const MAX_SLOPE_COS = Math.cos(Math.PI / 4);
/** the obstacles' sample step (u): half a NavGrid cell */
const FOOT = 0.25;
/** a steep triangle's footprint on the ground as small squares, cell by cell (its edges, and its inside when it has one
 * seen from above), each square once: a diagonal wall blocks along its line, not the whole square round it */
function footprint(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, path: string, out: Obb[], seen: Set<string>) {
  const put = (x: number, z: number) => {
    const i = Math.round(x / FOOT), j = Math.round(z / FOOT), k = `${i},${j}`;
    if (seen.has(k)) return; seen.add(k);
    out.push({ cx: i * FOOT, cz: j * FOOT, hx: FOOT / 2, hz: FOOT / 2, cos: 1, sin: 0, path, enabled: true, layer: 0 });
  };
  const edge = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (FOOT / 2)));
    for (let s = 0; s <= n; s++) put(x0 + ((x1 - x0) * s) / n, z0 + ((z1 - z0) * s) / n);
  };
  edge(ax, az, bx, bz); edge(bx, bz, cx, cz); edge(cx, cz, ax, az);
  // its inside seen from above (a slanted wall's), sampled on the same step
  const area = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
  if (area <= FOOT * FOOT) return;
  const n = Math.ceil(Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - ax, cz - az)) / (FOOT / 2));
  for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) put(ax + ((bx - ax) * u + (cx - ax) * v) / n, az + ((bz - az) * u + (cz - az) * v) / n);
}

export interface Body { x: number; z: number; r: number }

export class NavGrid {
  private x0 = -20; private z0 = -20; private nx = 80; private nz = 80;
  /** the static obstacles (meshObstacles), read once: their blocked cells by walker radius */
  private statics: Obb[] | null = null;
  private staticMaps = new Map<number, Uint8Array>();
  /** the walkers' floor (their feet's height): where the first path starts, read once; the obstacles are judged from it */
  private floorY: number | null = null;
  /** `band`: a walker's step and height (NavSettings), the heights a wall stops it in (from the floor): a Mesh Collider's
   * faces, a Box or Capsule Collider */
  constructor(private zones: Zones, private cell = 0.5, private obstacles: ((floor: number) => Obb[]) | null = null, private band: { step: number; height: number } = NAV_DEFAULTS) {
    // the extent: the walls' (the yard's edges), else 40 × 40 around the origin
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const w of zones.walls) { const r = Math.hypot(w.hx, w.hz); minX = Math.min(minX, w.cx - r); maxX = Math.max(maxX, w.cx + r); minZ = Math.min(minZ, w.cz - r); maxZ = Math.max(maxZ, w.cz + r); }
    if (!isFinite(minX) || maxX - minX > 400 || maxZ - minZ > 400) { minX = -20; maxX = 20; minZ = -20; maxZ = 20; }
    this.x0 = minX; this.z0 = minZ;
    this.nx = Math.max(2, Math.ceil((maxX - minX) / cell)); this.nz = Math.max(2, Math.ceil((maxZ - minZ) / cell));
  }

  /** the static obstacles read again (a level changed, something placed): the next path sees them */
  rebake() { this.statics = null; this.staticMaps.clear(); this.wallMaps.clear(); }
  /** the cells a walker of `radius` cannot stand on for the static obstacles (read and kept on first use) */
  private staticMap(radius: number) {
    const k = Math.round(radius * 1000) / 1000, had = this.staticMaps.get(k); if (had) return had;
    this.statics ??= this.obstacles?.(this.floorY ?? 0) ?? [];
    const m = new Uint8Array(this.nx * this.nz);
    // each obstacle onto the cells near it only (its box grown by the radius), each of those tested against it
    for (const o of this.statics) {
      const ext = Math.hypot(o.hx, o.hz) + radius;
      const i0 = Math.max(0, Math.floor((o.cx - ext - this.x0) / this.cell)), i1 = Math.min(this.nx - 1, Math.floor((o.cx + ext - this.x0) / this.cell));
      const j0 = Math.max(0, Math.floor((o.cz - ext - this.z0) / this.cell)), j1 = Math.min(this.nz - 1, Math.floor((o.cz + ext - this.z0) / this.cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * this.nx + i; if (m[k]) continue;
        const x = this.x0 + (i + 0.5) * this.cell, z = this.z0 + (j + 0.5) * this.cell, px = x - o.cx, pz = z - o.cz;
        const lx = px * o.cos - pz * o.sin, lz = px * o.sin + pz * o.cos;
        if (Math.hypot(Math.max(0, Math.abs(lx) - o.hx), Math.max(0, Math.abs(lz) - o.hz)) <= radius) m[k] = 1;
      }
    }
    this.staticMaps.set(k, m); return m;
  }
  /** the distance from (x, z) to the nearest enabled wall (or of `list`), at most `cap` */
  private clearance(x: number, z: number, cap: number, list: Obb[] = this.zones.walls) {
    let best = cap;
    const f = this.floorY ?? 0, band = { lo: f + this.band.step, hi: f + this.band.height };
    for (const w of list) {
      if (!w.enabled) continue;
      // (a Mesh Collider's: from its faces in a walker's band, a low one stepped over, one over its head walked under)
      // (a Box or Capsule Collider's too: one wholly under a step or over a walker's head left out)
      if (w.segs) { best = segsDist(x, z, w.segs, best, band); continue; }
      if (!inSpan(w, band)) continue;
      const px = x - w.cx, pz = z - w.cz;
      const lx = px * w.cos - pz * w.sin, lz = px * w.sin + pz * w.cos;
      // (a Capsule Collider's: from its segment, less its radius)
      const d = w.cap !== undefined ? Math.max(0, Math.hypot(Math.max(0, Math.abs(lx) - (w.hx - w.cap)), lz) - w.cap) : Math.hypot(Math.max(0, Math.abs(lx) - w.hx), Math.max(0, Math.abs(lz) - w.hz));
      if (d < best) best = d;
    }
    return best;
  }

  /** the walls' blocked cells by walker radius, kept while no wall moves, turns on or off (each wall measured from
   * every cell on each path took ~200 ms a path with a scene's mesh walls: the staff's paths froze the game for a fifth of a
   * second, MasterCat found 2026-12-11) */
  private wallMaps = new Map<number, { sig: number; m: Uint8Array }>();
  private wallsSig() {
    let h = this.zones.walls.length;
    for (const w of this.zones.walls) h = (h * 31 + (w.enabled ? 1 : 2) + Math.round(w.cx * 100) * 7 + Math.round(w.cz * 100) * 13 + (w.segs?.length ?? 0)) % 2147483647;
    return h;
  }
  private wallsMap(radius: number) {
    const k = Math.round(radius * 1000) / 1000, sig = this.wallsSig(), had = this.wallMaps.get(k);
    if (had && had.sig === sig) return had.m;
    const m = new Uint8Array(this.nx * this.nz), st = this.staticMap(radius);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const x = this.x0 + (i + 0.5) * this.cell, z = this.z0 + (j + 0.5) * this.cell;
      if (st[j * this.nx + i] === 1 || this.clearance(x, z, radius + 0.01) <= radius) m[j * this.nx + i] = 1;
    }
    this.wallMaps.set(k, { sig, m }); return m;
  }
  private blockedMap(radius: number, bodies: Body[]) {
    const m = this.wallsMap(radius).slice();
    // the bodies: only the cells round each
    for (const o of bodies) {
      const ext = radius + o.r;
      const i0 = Math.max(0, Math.floor((o.x - ext - this.x0) / this.cell)), i1 = Math.min(this.nx - 1, Math.floor((o.x + ext - this.x0) / this.cell));
      const j0 = Math.max(0, Math.floor((o.z - ext - this.z0) / this.cell)), j1 = Math.min(this.nz - 1, Math.floor((o.z + ext - this.z0) / this.cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = this.x0 + (i + 0.5) * this.cell, z = this.z0 + (j + 0.5) * this.cell;
        if (Math.hypot(x - o.x, z - o.z) <= ext) m[j * this.nx + i] = 1;
      }
    }
    return m;
  }

  /** the grid as a walker of `radius` sees it now: its corner, size, cell and blocked cells (1), row by row along x (the
   * edit mode's Nav Grid view draws it) */
  grid(radius: number, bodies: Body[] = []) { return { x0: this.x0, z0: this.z0, nx: this.nx, nz: this.nz, cell: this.cell, blocked: this.blockedMap(radius, bodies) }; }
  private cellOf(x: number, z: number): [number, number] {
    return [Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.x0) / this.cell))), Math.max(0, Math.min(this.nz - 1, Math.floor((z - this.z0) / this.cell)))];
  }
  private centre(i: number, j: number) { return [this.x0 + (i + 0.5) * this.cell, this.z0 + (j + 0.5) * this.cell]; }

  /** the free cell nearest to (x, z) (a goal inside a block: the place beside it) */
  private nearestFree(m: Uint8Array, i: number, j: number): [number, number] | null {
    if (!m[j * this.nx + i]) return [i, j];
    for (let r = 1; r < Math.max(this.nx, this.nz); r++) {
      let best: [number, number] | null = null, bd = Infinity;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= this.nx || b >= this.nz || m[b * this.nx + a]) continue;
        const d = di * di + dj * dj; if (d < bd) { bd = d; best = [a, b]; }
      }
      if (best) return best;
    }
    return null;
  }

  /** a path from `from` to `to` (or to the free place nearest it) for a walker of `radius`, around the walls and the
   * `bodies`: its corners, `to`'s place last; null when there is none */
  path(from: Vector3, to: Vector3, radius: number, bodies: Body[] = []): Vector3[] | null {
    this.floorY ??= from.y; // (the grid is one level: the walkers' floor where the first of them starts)
    const m = this.blockedMap(radius, bodies);
    let [si, sj] = this.cellOf(from.x, from.z); const s = this.nearestFree(m, si, sj); if (!s) return null; [si, sj] = s;
    const g0 = this.cellOf(to.x, to.z), g = this.nearestFree(m, g0[0], g0[1]); if (!g) return null;
    const [gi, gj] = g, N = this.nx * this.nz, start = sj * this.nx + si, goal = gj * this.nx + gi;
    const cost = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap: [number, number][] = []; // [f, index]
    const push = (f: number, k: number) => { heap.push([f, k]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = c * 2 + 1, r = l + 1; let s2 = c; if (l < heap.length && heap[l][0] < heap[s2][0]) s2 = l; if (r < heap.length && heap[r][0] < heap[s2][0]) s2 = r; if (s2 === c) break; [heap[s2], heap[c]] = [heap[c], heap[s2]]; c = s2; } } return top; };
    const h = (k: number) => { const i = k % this.nx, j = (k / this.nx) | 0, dx = Math.abs(i - gi), dz = Math.abs(j - gj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    cost[start] = 0; push(h(start), start);
    while (heap.length) {
      const [, k] = pop(); if (closed[k]) continue; closed[k] = 1;
      if (k === goal) break;
      const i = k % this.nx, j = (k / this.nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= this.nx || b >= this.nz) continue;
        const n = b * this.nx + a; if (m[n] || closed[n]) continue;
        if (di && dj && (m[j * this.nx + a] || m[b * this.nx + i])) continue; // no corner cutting
        const c = cost[k] + (di && dj ? 1.414 : 1);
        if (c < cost[n]) { cost[n] = c; came[n] = k; push(c + h(n), n); }
      }
    }
    if (came[goal] < 0 && goal !== start) return null;
    const cells: number[] = []; for (let k = goal; k >= 0; k = came[k]) { cells.push(k); if (k === start) break; }
    cells.reverse();
    // the corners that matter: from each kept cell, as far along as the grid sees straight; each point on the way kept a
    // walker's radius from the walls, the obstacles and the bodies, not only its cell free (a cell is judged by its centre:
    // a line through a free cell's corner clipped a thin wall's end, and the player walked into it, MasterCat 2026-12-07)
    const st = this.statics ?? [];
    const clear = (x: number, z: number) => {
      if (this.clearance(x, z, radius) < radius || (st.length && this.clearance(x, z, radius, st) < radius)) return false;
      for (const o of bodies) if (Math.hypot(x - o.x, z - o.z) < radius + o.r) return false;
      return true;
    };
    const seen = (a: number, b: number) => {
      const [ax, az] = this.centre(a % this.nx, (a / this.nx) | 0), [bx, bz] = this.centre(b % this.nx, (b / this.nx) | 0);
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / Math.min(this.cell * 0.5, Math.max(0.05, radius * 0.5)));
      for (let s2 = 1; s2 < steps; s2++) {
        const x = ax + ((bx - ax) * s2) / steps, z = az + ((bz - az) * s2) / steps, [ci, cj] = this.cellOf(x, z);
        if (m[cj * this.nx + ci] || !clear(x, z)) return false;
      }
      return true;
    };
    const keep: number[] = []; let at = 0;
    while (at < cells.length - 1) { let far = at + 1; for (let k = cells.length - 1; k > at + 1; k--) if (seen(cells[at], cells[k])) { far = k; break; } keep.push(cells[far]); at = far; }
    const out = keep.map((k) => { const [x, z] = this.centre(k % this.nx, (k / this.nx) | 0); return new Vector3(x, from.y, z); });
    // the goal itself when it is free (a cell's centre otherwise)
    if (out.length && !m[g0[1] * this.nx + g0[0]]) out[out.length - 1] = new Vector3(to.x, from.y, to.z);
    return out;
  }
}
