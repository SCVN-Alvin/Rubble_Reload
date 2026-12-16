// Kit (lifted from v2's editor/serialize.ts). Edit mode → data files. Only edited values are written, rounded like the exported data (4 decimals, no -0), into the
// existing objects so key order stays: a save without edits leaves layout.json byte-identical.
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Layout, LayoutNode, PlacedNode, Zone } from "../scene/layout";
import type { World } from "../scene/world";

export const r4 = (v: number) => { const r = Math.round(v * 1e4) / 1e4; return Object.is(r, -0) ? 0 : r; };
const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
/** q and −q are the same rotation */
const sameRot = (a: number[], b: number[]) => same(a, b) || same(a.map((v) => r4(-v)), b);

export interface TRS { pos: number[]; rot: number[]; scl: number[] }

export function readTRS(t: TransformNode): TRS {
  const q = t.rotationQuaternion ?? Quaternion.FromEulerVector(t.rotation);
  return { pos: t.position.asArray(), rot: [q.x, q.y, q.z, q.w], scl: t.scaling.asArray() };
}

export function applyTRS(t: TransformNode, v: TRS) {
  t.position.set(v.pos[0], v.pos[1], v.pos[2]);
  t.rotationQuaternion = new Quaternion(v.rot[0], v.rot[1], v.rot[2], v.rot[3]);
  t.scaling.set(v.scl[0], v.scl[1], v.scl[2]);
}

/** write a node's local transform into its layout entry; false when nothing changed at the stored precision */
export function writeNode(src: LayoutNode, t: TransformNode): boolean {
  const v = readTRS(t);
  const pos = v.pos.map(r4), rot = v.rot.map(r4), scl = v.scl.map(r4);
  const changed = !same(pos, src.pos) || !sameRot(rot, src.rot) || !same(scl, src.scl);
  if (!changed) return false;
  src.pos = pos as LayoutNode["pos"];
  if (!sameRot(rot, src.rot)) src.rot = rot as LayoutNode["rot"];
  src.scl = scl as LayoutNode["scl"];
  return true;
}

// the stored quaternions are rounded (0.7071, not unit length): normalise, or a decompose reads scale 20 back as 19.9996
export const zoneMatrix = (z: Zone) => Matrix.Compose(new Vector3(...z.scl), new Quaternion(...z.rot).normalize(), new Vector3(...z.pos));

function zoneBounds(z: Zone, pos: number[], rot: number[], scl: number[]) {
  return boundsOf(z, Matrix.Compose(new Vector3(...scl), new Quaternion(...rot).normalize(), new Vector3(...pos)));
}

/** a collider's centre or size changed (the Collider section): its stored world bounds follow */
export function refreshBounds(z: Zone) { z.bounds = zoneBounds(z, z.pos, z.rot, z.scl); }

/** the world axis-aligned bounds of a zone's collider under world matrix `m` (what systems/zones.ts tests a trigger with) */
export function boundsOf(z: Zone, m: Matrix) {
  const pts: Vector3[] = [];
  // (a Mesh Collider: the bounds of its meshes, kept as a box's centre and size)
  if (z.type === "box" || z.type === "mesh") {
    const h = z.size!.map((v) => v / 2);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1])
      pts.push(Vector3.TransformCoordinates(new Vector3(z.center[0] + sx * h[0], z.center[1] + sy * h[1], z.center[2] + sz * h[2]), m));
  } else if (z.type === "capsule") {
    // its two round ends' centres, each widened by its radius (scaled as Unity's: the larger of its other axes' scale)
    const s = new Vector3(); m.decompose(s);
    const dir = z.direction ?? 1, sc = [Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)], r = z.radius ?? 0.5, rad = r * Math.max(...sc.filter((_, i) => i !== dir));
    const half = Math.max(0, (z.height ?? 2) / 2 - r), ax = [0, 0, 0]; ax[dir] = half;
    for (const k of [1, -1]) {
      const c = Vector3.TransformCoordinates(new Vector3(z.center[0] + k * ax[0], z.center[1] + k * ax[1], z.center[2] + k * ax[2]), m);
      pts.push(c.add(new Vector3(rad, rad, rad)), c.subtract(new Vector3(rad, rad, rad)));
    }
  } else {
    const s = new Vector3(); m.decompose(s);
    const c = Vector3.TransformCoordinates(new Vector3(...z.center), m), rad = z.radius! * Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z));
    pts.push(c.add(new Vector3(rad, rad, rad)), c.subtract(new Vector3(rad, rad, rad)));
  }
  const min = [0, 1, 2].map((i) => r4(Math.min(...pts.map((p) => p.asArray()[i]))));
  const max = [0, 1, 2].map((i) => r4(Math.max(...pts.map((p) => p.asArray()[i]))));
  return { min, max };
}

/**
 * write a zone's new world transform (pos/rot/scl, as stored); bounds follow: shifted when the zone only moved (six
 * zones of objects that start hidden carry Unity's bounds from another state, so a move keeps them as they are),
 * recomputed from the collider when it turned or scaled. `loaded` is the zone's world matrix as built at load: an
 * unchanged matrix is never written (the decompose of a rounded transform would not round-trip). false when unchanged.
 */
export function writeZone(z: Zone, world: Matrix, loaded: Matrix): boolean {
  if (world.asArray().every((v, i) => Math.abs(v - loaded.asArray()[i]) < 1e-5)) return false;
  const s = new Vector3(), q = new Quaternion(), p = new Vector3();
  world.decompose(s, q, p);
  const pos = p.asArray().map(r4), rot = [q.x, q.y, q.z, q.w].map(r4), scl = s.asArray().map(r4);
  const turned = !sameRot(rot, z.rot) || !same(scl, z.scl);
  if (!turned && same(pos, z.pos)) return false;
  if (turned) z.bounds = zoneBounds(z, pos, rot, scl);
  else { const d = pos.map((v, i) => v - z.pos[i]); z.bounds = { min: z.bounds.min.map((v, i) => r4(v + d[i])), max: z.bounds.max.map((v, i) => r4(v + d[i])) }; }
  z.pos = pos;
  if (!sameRot(rot, z.rot)) z.rot = rot;
  z.scl = scl;
  return true;
}

// ---- duplicate / delete (data operations on layout.nodes and layout.zones; the page reloads and builds the result) ----

/** the layout.nodes entries of a node's subtree as the runtime expanded it (exact objects, in layout order) */
export function subtreeEntries(layout: Layout, world: World, root: PlacedNode): LayoutNode[] {
  const set = new Set<LayoutNode>();
  for (const n of world.placed) if (n.source && (n.path === root.path || n.path.startsWith(root.path + "/"))) set.add(n.source);
  return layout.nodes.filter((e) => set.has(e));
}

/** the zones of an object and its subtree (what a delete takes with it) */
export const zonesUnder = (layout: Layout, srcPath: string) => layout.zones.filter((z) => z.path === srcPath || z.path.startsWith(srcPath + "/"));
/** zones are keyed by source path: two same-named siblings would share theirs, so those are not duplicated or deleted */
export const ambiguous = (layout: Layout, src: LayoutNode) => layout.nodes.filter((e) => e.path === src.path).length > 1;
/** a same-named sibling with zones under its path (they and its sibling's could not be told apart): not renamed either */
export const sharesZones = (layout: Layout, src: LayoutNode) => ambiguous(layout, src) && zonesUnder(layout, src.path).length > 0;
const rebase = (p: string, from: string, to: string) => (p === from ? to : p.startsWith(from + "/") ? to + p.slice(from.length) : p);

/** copy a node, its subtree and its zones as the next free "Name (k)" under the same parent, 1 u along world +x */
/** a copy of an object (its subtree, its zones) beside it: `offset` u in the world (default 1 u along +x), named "Name (n)" */
export function duplicateNode(layout: Layout, world: World, root: PlacedNode, offset = new Vector3(1, 0, 0)): string {
  const src = root.source!;
  const names = new Set(layout.nodes.filter((e) => e.parent === src.parent).map((e) => e.path.split("/").pop()!));
  const base = src.path.split("/").pop()!.replace(/ \(\d+\)$/, "");
  let k = 1;
  while (names.has(`${base} (${k})`)) k++;
  const newPath = (src.parent ? src.parent + "/" : "") + `${base} (${k})`;
  const entries = subtreeEntries(layout, world, root);
  const copies = entries.map((e) => {
    const c = structuredClone(e);
    c.path = rebase(e.path, src.path, newPath);
    if (e !== src && c.parent) c.parent = rebase(c.parent, src.path, newPath);
    return c;
  });
  // the offset in the parent's space, so the copy lands `offset` away in the world
  const parentWorld = root.parentNode?.world ?? Matrix.Identity();
  const d = Vector3.TransformNormal(offset, parentWorld.clone().invert());
  copies[0].pos = [r4(copies[0].pos[0] + d.x), r4(copies[0].pos[1] + d.y), r4(copies[0].pos[2] + d.z)];
  layout.nodes.splice(layout.nodes.indexOf(entries[entries.length - 1]) + 1, 0, ...copies);
  const zs = zonesUnder(layout, src.path);
  if (zs.length) {
    const zc = zs.map((z) => {
      const c = structuredClone(z);
      c.path = rebase(z.path, src.path, newPath);
      c.pos = [r4(c.pos[0] + offset.x), r4(c.pos[1] + offset.y), r4(c.pos[2] + offset.z)];
      c.bounds = { min: [r4(c.bounds.min[0] + offset.x), r4(c.bounds.min[1] + offset.y), r4(c.bounds.min[2] + offset.z)], max: [r4(c.bounds.max[0] + offset.x), r4(c.bounds.max[1] + offset.y), r4(c.bounds.max[2] + offset.z)] };
      return c;
    });
    layout.zones.splice(layout.zones.indexOf(zs[zs.length - 1]) + 1, 0, ...zc);
  }
  return newPath;
}

/** a new empty node (an FX object: `extra` holds its particles) named `name` under `parent`, at the world point `at`, after
 * the parent's subtree; a name already used there gets " (k)". Its path */
export function addNode(layout: Layout, world: World, parent: string | null, name: string, at: Vector3, extra: Partial<LayoutNode>, before: string | null = null): string {
  const names = new Set(layout.nodes.filter((e) => e.parent === parent).map((e) => e.path.split("/").pop()!));
  let n = name, k = 1;
  while (names.has(n)) n = `${name} (${k++})`;
  const path = (parent ? parent + "/" : "") + n;
  const parentWorld = (parent && world.nodes.get(parent)?.computeWorldMatrix(true)) || Matrix.Identity(); // as it is now, moved or not
  const p = Vector3.TransformCoordinates(at, parentWorld.clone().invert());
  const node: LayoutNode = { path, parent, pos: [r4(p.x), r4(p.y), r4(p.z)], rot: [0, 0, 0, 1], scl: [1, 1, 1], ...extra };
  // before a sibling (a drop between two rows of the hierarchy), else after the parent's last descendant, so the hierarchy
  // lists it last under its parent
  const b = before ? layout.nodes.findIndex((e) => e.path === before && e.parent === parent) : -1;
  if (b >= 0) { layout.nodes.splice(b, 0, node); return path; }
  let i = parent ? layout.nodes.findIndex((e) => e.path === parent) : layout.nodes.length - 1;
  if (parent) for (let j = i + 1; j < layout.nodes.length; j++) if (layout.nodes[j].path.startsWith(parent + "/")) i = j;
  layout.nodes.splice(i + 1, 0, node);
  return path;
}

/** what a name may be: not empty, no "/" (the path's separator) or "#" (the edit mode's mark for a same-named sibling),
 * not used by a sibling. Null when it may, else why not */
export function badName(layout: Layout, src: LayoutNode, name: string): string | null {
  if (!name) return "a name is needed";
  if (/[/#]/.test(name)) return "a name has no / or #";
  if (name.length > 64) return "64 characters at most";
  if (layout.nodes.some((e) => e !== src && e.parent === src.parent && e.path.split("/").pop() === name)) return `${src.parent ?? "the top level"} already has a ${name}`;
  return null;
}

/** rename a node: its path, its subtree's paths and parents, its zones' paths. The new path */
export function renameNode(layout: Layout, world: World, root: PlacedNode, name: string): string {
  const src = root.source!, from = src.path, to = (src.parent ? src.parent + "/" : "") + name;
  for (const e of subtreeEntries(layout, world, root)) { e.path = rebase(e.path, from, to); if (e !== src && e.parent) e.parent = rebase(e.parent, from, to); }
  for (const z of zonesUnder(layout, from)) z.path = rebase(z.path, from, to);
  return to;
}
export { rebase };

/** move a node (its subtree and zones with it) under `parent` (null: the top level), before the sibling `before` (null:
 * last), keeping where it is in the world (Unity's drag in the hierarchy): its local transform recomputed under the new
 * parent, its paths rebased when the parent changes. The new path */
export function moveNode(layout: Layout, world: World, root: PlacedNode, parent: string | null, before: string | null, parentWorld?: Matrix): string {
  const src = root.source!, from = src.path, name = from.split("/").pop()!, to = (parent ? parent + "/" : "") + name;
  const entries = subtreeEntries(layout, world, root);
  if (src.parent !== parent) {
    // the world matrix as it is now, brought into the new parent's frame
    const w = world.nodes.get(root.path)!.computeWorldMatrix(true);
    // (a parent made in this same change has no node yet: its world matrix is given)
    const pw = parentWorld ?? (parent ? world.nodes.get(parent)!.computeWorldMatrix(true) : Matrix.Identity());
    const local = w.multiply(pw.clone().invert()), sc = new Vector3(), q = new Quaternion(), p = new Vector3();
    local.decompose(sc, q, p);
    src.pos = [r4(p.x), r4(p.y), r4(p.z)]; src.rot = [r4(q.x), r4(q.y), r4(q.z), r4(q.w)]; src.scl = [r4(sc.x), r4(sc.y), r4(sc.z)];
    src.parent = parent;
    for (const e of entries) { e.path = rebase(e.path, from, to); if (e !== src && e.parent) e.parent = rebase(e.parent, from, to); }
    for (const z of zonesUnder(layout, from)) z.path = rebase(z.path, from, to);
  }
  // the block of entries taken out and put back where the hierarchy lists it: before the sibling, or after the parent's
  // last descendant
  const set = new Set(entries);
  layout.nodes = layout.nodes.filter((e) => !set.has(e));
  let at = before ? layout.nodes.findIndex((e) => e.path === before) : -1;
  if (at < 0) {
    if (parent) { at = layout.nodes.findIndex((e) => e.path === parent) + 1; while (at < layout.nodes.length && layout.nodes[at].path.startsWith(parent + "/")) at++; }
    else at = layout.nodes.length;
  }
  layout.nodes.splice(at, 0, ...entries);
  return to;
}

/** objects copied (Unity's Copy): each root's subtree entries (root first), its zones, its world matrix then */
export interface CopiedObject { entries: LayoutNode[]; zones: Zone[]; world: number[] }
export function copyNode(layout: Layout, world: World, root: PlacedNode): CopiedObject {
  return { entries: structuredClone(subtreeEntries(layout, world, root)), zones: structuredClone(zonesUnder(layout, root.source!.path)), world: world.nodes.get(root.path)!.computeWorldMatrix(true).asArray().slice() };
}
/** paste a copy under `parent` (null: the top level), last among its children, with its local transform (Unity's
 * Paste keeps the local values); named as it was, "Name (k)" when the parent has that name already; its zones moved
 * with it in the world. The new root's path */
export function pasteNode(layout: Layout, world: World, c: CopiedObject, parent: string | null): string {
  const src = c.entries[0], from = src.path;
  const names = new Set(layout.nodes.filter((e) => e.parent === parent).map((e) => e.path.split("/").pop()!));
  const name0 = from.split("/").pop()!, base = name0.replace(/ \(\d+\)$/, "");
  let name = name0, k = 1;
  while (names.has(name)) name = `${base} (${k++})`;
  const to = (parent ? parent + "/" : "") + name;
  const copies = c.entries.map((e) => { const x = structuredClone(e); x.path = rebase(e.path, from, to); x.parent = e === src ? parent : x.parent && rebase(x.parent, from, to); return x; });
  // after the parent's last descendant (the top level: last)
  let at = parent ? layout.nodes.findIndex((e) => e.path === parent) + 1 : layout.nodes.length;
  if (parent) while (at < layout.nodes.length && layout.nodes[at].path.startsWith(parent + "/")) at++;
  layout.nodes.splice(at, 0, ...copies);
  // the zones: where the copied root was in the world, to where its local transform puts it under the new parent
  const pw = parent && world.nodes.get(parent) ? world.nodes.get(parent)!.computeWorldMatrix(true) : Matrix.Identity();
  const now = Matrix.Compose(new Vector3(...src.scl), new Quaternion(...src.rot).normalize(), new Vector3(...src.pos)).multiply(pw);
  const move = Matrix.FromArray(c.world).invert().multiply(now);
  for (const z of c.zones) {
    const nz = structuredClone(z), sc = new Vector3(), q = new Quaternion(), p = new Vector3();
    zoneMatrix(z).multiply(move).decompose(sc, q, p);
    nz.path = rebase(z.path, from, to); nz.pos = [r4(p.x), r4(p.y), r4(p.z)]; nz.rot = [r4(q.x), r4(q.y), r4(q.z), r4(q.w)]; nz.scl = [r4(sc.x), r4(sc.y), r4(sc.z)];
    refreshBounds(nz); layout.zones.push(nz);
  }
  return to;
}

/** remove a node, its subtree and its zones */
export function deleteNode(layout: Layout, world: World, root: PlacedNode): { nodes: number; zones: number } {
  const entries = new Set(subtreeEntries(layout, world, root));
  const zs = new Set(zonesUnder(layout, root.source!.path));
  layout.nodes = layout.nodes.filter((e) => !entries.has(e));
  layout.zones = layout.zones.filter((z) => !zs.has(z));
  return { nodes: entries.size, zones: zs.size };
}

/** the default active state of a layout entry, as the export writes it: `"active": false` right after scl, absent when on */
export function setActive(src: LayoutNode, on: boolean) {
  const o = src as unknown as Record<string, unknown>;
  if (on) { delete o.active; return; }
  if (o.active === false) return;
  const keys = Object.keys(o), at = keys.indexOf("scl") + 1, rest = keys.slice(at).map((k) => [k, o[k]] as const);
  for (const [k] of rest) delete o[k];
  o.active = false;
  for (const [k, v] of rest) o[k] = v;
}
