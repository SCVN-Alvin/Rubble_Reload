// Kit. A Mesh Collider's shape on the ground (Unity's MeshCollider, Tyler 2026-12-04): the movement here is in the ground
// plane (walls as shapes seen from above, systems/zones.ts), so a mesh blocks by what it shows from above where it stands
// in the way: each steep face of its object's meshes (steeper than 45°, Unity's walkable slope: a wall, a block's side,
// a post; not a top, a floor or a ramp's slope) seen from above, as segments; a face standing straight up is one segment
// along its foot, a slanted one its outline. Convex (Unity's Convex): the convex hull of all its points seen from above
// instead (a rock, a barrel: one closed outline, fewer segments). Read once, in world units, as the object stands at the
// start (as Unity bakes it); an object that moves later keeps the shape where it was, as a Mesh Collider without a
// Rigidbody is static in Unity too. Each segment keeps the heights its faces span (y0…y1): a mover that passes its own
// span (systems/ground.ts: from a step above its feet to its headroom) is stopped only by what stands in it, so it jumps
// over a low wall, steps over a curb and walks under a bridge (a ball and a Rigidbody pass their own bottom to top, a walker
// its NavMesh band, systems/navgrid.ts); one that passes none (no Ground) is stopped at any height.
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

/** Unity's walkable slope (45°) as the cosine of a face's tilt: a face steeper than this stands in the way */
const STEEP_COS = Math.cos(Math.PI / 4);

/** the segments (x0, z0, x1, z1, y0, y1, …: its two ends on the ground, the heights it spans) of the meshes under `node`
 * (itself included); none: an empty list */
export function meshColliderShape(node: TransformNode, o: { convex?: boolean; saved?: { pos: number[]; rot: number[]; scl: number[] } } = {}): number[] {
  // (read with the object as it was saved, `saved` its own transform: an object popped in by its animator stands at
  // scale 0 at the start, all its faces on one point and nothing stopped; found 2026-12-11)
  if (o.saved) {
    const was = { p: node.position.clone(), s: node.scaling.clone(), q: node.rotationQuaternion?.clone() ?? null };
    const [px, py, pz] = o.saved.pos, [qx, qy, qz, qw] = o.saved.rot, [sx, sy, sz] = o.saved.scl;
    node.position.set(px, py, pz); node.scaling.set(sx, sy, sz);
    if (node.rotationQuaternion) node.rotationQuaternion.set(qx, qy, qz, qw);
    try { return meshColliderShape(node, { convex: o.convex }); } finally {
      node.position.copyFrom(was.p); node.scaling.copyFrom(was.s); if (was.q && node.rotationQuaternion) node.rotationQuaternion.copyFrom(was.q);
      node.computeWorldMatrix(true);
    }
  }
  const meshes: AbstractMesh[] = [];
  const own = node as unknown as AbstractMesh;
  if (typeof own.getTotalVertices === "function") meshes.push(own);
  meshes.push(...node.getChildMeshes(false));
  const out: number[] = [], seen = new Map<string, number>(), hull: number[] = [];
  let hy0 = Infinity, hy1 = -Infinity;
  const key = (a: number, b: number, c: number, d: number) => {
    const r = (v: number) => Math.round(v * 1000);
    const p = `${r(a)},${r(b)}`, q = `${r(c)},${r(d)}`;
    return p < q ? `${p}|${q}` : `${q}|${p}`;
  };
  // (one segment seen from above twice, a wall's two triangles: one segment spanning both's heights)
  const put = (ax: number, az: number, bx: number, bz: number, y0: number, y1: number) => {
    if (Math.hypot(bx - ax, bz - az) < 1e-4) return;
    const k = key(ax, az, bx, bz), at = seen.get(k);
    if (at !== undefined) { out[at + 4] = Math.min(out[at + 4], y0); out[at + 5] = Math.max(out[at + 5], y1); return; }
    seen.set(k, out.length); out.push(ax, az, bx, bz, y0, y1);
  };
  for (const m of meshes) {
    if (m.name.startsWith("edit:") || m.name.startsWith("fx:") || m.skeleton || m.getTotalVertices() <= 0) continue;
    // (a part turned off under the object has no collider, as an inactive child in Unity: a model's hidden second half
    // stopped the player on bare floor, found 2026-12-11; the object itself may be off at the start, bought later)
    if (offBelow(m, node)) continue;
    const pos = m.getVerticesData("position"), idx = m.getIndices();
    if (!pos) continue;
    // (each node from the object down to the mesh worked out again, the top first: a parent's cached matrix may be stale)
    const chain: TransformNode[] = [];
    for (let q: TransformNode | null = m as unknown as TransformNode; q && q !== node; q = q.parent as TransformNode | null) chain.unshift(q);
    node.computeWorldMatrix(true); for (const q of chain) q.computeWorldMatrix(true);
    const w = m.getWorldMatrix().m, n = pos.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
    for (let v = 0, k = 0; k < n; v += 3, k++) {
      const x = pos[v], y = pos[v + 1], z = pos[v + 2];
      X[k] = x * w[0] + y * w[4] + z * w[8] + w[12]; Y[k] = x * w[1] + y * w[5] + z * w[9] + w[13]; Z[k] = x * w[2] + y * w[6] + z * w[10] + w[14];
    }
    if (o.convex) { for (let k = 0; k < n; k++) { hull.push(X[k], Z[k]); hy0 = Math.min(hy0, Y[k]); hy1 = Math.max(hy1, Y[k]); } continue; }
    const tri = idx && idx.length ? idx : Array.from({ length: n - (n % 3) }, (_, i) => i);
    for (let t = 0; t + 2 < tri.length; t += 3) {
      const a = tri[t], b = tri[t + 1], c = tri[t + 2];
      const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[c] - X[a], vy = Y[c] - Y[a], vz = Z[c] - Z[a];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-12 || Math.abs(ny) / nl >= STEEP_COS) continue;
      // seen from above: standing straight up, a line (its longest side, the others on it); slanted, its three sides
      const area = Math.abs(ux * vz - uz * vx) / 2;
      const sides: [number, number][] = [[a, b], [b, c], [c, a]], y0 = Math.min(Y[a], Y[b], Y[c]), y1 = Math.max(Y[a], Y[b], Y[c]);
      if (area < 1e-6) {
        let best = sides[0], bl = -1;
        for (const sd of sides) { const l = Math.hypot(X[sd[1]] - X[sd[0]], Z[sd[1]] - Z[sd[0]]); if (l > bl) { bl = l; best = sd; } }
        put(X[best[0]], Z[best[0]], X[best[1]], Z[best[1]], y0, y1);
      } else for (const [p, q] of sides) put(X[p], Z[p], X[q], Z[q], y0, y1);
    }
  }
  if (o.convex) {
    const h = convexHull(hull);
    for (let i = 0; i < h.length; i += 2) { const j = (i + 2) % h.length; put(h[i], h[i + 1], h[j], h[j + 1], hy0, hy1); }
  }
  return out;
}

/** the convex hull of points (x, z, …) on the ground, as its corners in order (x, z, …): Andrew's monotone chain */
export function convexHull(pts: number[]): number[] {
  const p: [number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) p.push([pts[i], pts[i + 1]]);
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p.flat();
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [], upper: [number, number][] = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 1e-12) lower.pop(); lower.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 1e-12) upper.pop(); upper.push(q); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)].flat();
}

/** a mesh, or a node between it and `top` (not `top` itself), turned off */
function offBelow(m: AbstractMesh, top: TransformNode): boolean {
  for (let n: TransformNode | null = m as unknown as TransformNode; n && n !== top; n = n.parent as TransformNode | null) if (!n.isEnabled(false)) return true;
  return false;
}
