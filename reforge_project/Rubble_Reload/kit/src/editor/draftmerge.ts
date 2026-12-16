// Kit. Dev only: the three-way merge that puts an editor's kept edits back over a file someone else changed since
// (editor.ts: the draft kept while the page was open; the agent, or another page, wrote the same file after it).
// `base` is the file as the page opened it, `ours` what the page would have saved, `theirs` the file now. A part only
// one side changed takes that side's; a part both changed the same way is that; a part both changed differently is
// ours (the director's edit wins, counted as a conflict). Objects merge key by key; a list of objects that carry a
// `path`, `id` or `name` (the layout's nodes, a prefab's, the zones, the effects' moves) merges item by item, so an object
// the agent added and one the director moved both land; any other list (a position, a colour) is one value.

export interface MergeResult<T> { value: T; conflicts: string[] }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const keyOf = (v: unknown): string | null => {
  if (!isObj(v)) return null;
  for (const k of ["path", "id", "name"]) if (typeof v[k] === "string") return `${k}:${v[k]}`;
  return null;
};
/** a list's items by their key, the n-th of a repeated key (two zones on one object) told apart */
const keyed = (list: unknown[]) => {
  const seen = new Map<string, number>(), out = new Map<string, unknown>(), order: string[] = [];
  for (const v of list) { const k0 = keyOf(v)!, n = seen.get(k0) ?? 0; seen.set(k0, n + 1); const k = `${k0}#${n}`; out.set(k, v); order.push(k); }
  return { out, order };
};
const MISSING = Symbol("missing");

function merge(base: unknown, ours: unknown, theirs: unknown, at: string, conflicts: string[]): unknown {
  if (same(ours, base)) return theirs;
  if (same(theirs, base) || same(ours, theirs)) return ours;
  // both changed it, differently
  if (isObj(ours) && isObj(theirs)) {
    const b = isObj(base) ? base : {}, out: Record<string, unknown> = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(ours)])) {
      const v = merge(k in b ? b[k] : MISSING, k in ours ? ours[k] : MISSING, k in theirs ? theirs[k] : MISSING, `${at}.${k}`, conflicts);
      if (v !== MISSING) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(ours) && Array.isArray(theirs) && [...ours, ...theirs].every((v) => keyOf(v))) {
    const B = keyed(Array.isArray(base) && base.every((v) => keyOf(v)) ? base : []), O = keyed(ours), T = keyed(theirs);
    // theirs' order, then every item of ours theirs doesn't have (where it stood after the item before it in ours): one
    // only ours added, and one theirs deleted, which merge() keeps as a conflict when ours changed it and drops when ours
    // left it as it was (Codex's audit of SK, finding 3: an item the director moved and the agent deleted was never visited
    // and vanished with no conflict)
    const order = [...T.order];
    O.order.forEach((k, i) => { if (!T.out.has(k)) { const prev = O.order[i - 1], at2 = prev ? order.indexOf(prev) : -1; order.splice(at2 + 1, 0, k); } });
    const out: unknown[] = [];
    for (const k of order) {
      const v = merge(B.out.has(k) ? B.out.get(k) : MISSING, O.out.has(k) ? O.out.get(k) : MISSING, T.out.has(k) ? T.out.get(k) : MISSING, `${at}[${k.replace(/#0$/, "")}]`, conflicts);
      if (v !== MISSING) out.push(v);
    }
    return out;
  }
  conflicts.push(at || "(the whole file)");
  return ours;
}

type Node = Record<string, unknown> & { path: string };
const PLACE = new Set(["path", "parent", "pos", "rot", "scl"]);
/** what an object is apart from where it is: its name and every key but its place (a prefab instance: its name and prefab) */
const what = (n: Node) => `${n.path.split("/").pop()}|${JSON.stringify(Object.keys(n).filter((k) => !PLACE.has(k)).sort().map((k) => [k, n[k]]))}`;
const nodesOf = (v: unknown): Node[] | null => isObj(v) && Array.isArray(v.nodes) && v.nodes.every((n) => isObj(n) && typeof n.path === "string") ? v.nodes as Node[] : null;
/** a layout's objects moved on both sides to different places (the kept edits grouped them under a new GameObject, the
 * file has them grouped under another, as a page that lost its edits and the director made them again): a list merged by
 * path kept both, each object twice (found 2026-12-10: eight objects under GameObject and under the group they were
 * renamed into). The kept edits are put where the file has them: their paths (and their children's, their zones') moved
 * there, the moved objects at the file's place, and an empty group the kept edits made for them and that holds nothing
 * now dropped. Each move is one conflict */
function alignMoves<T>(base: T, ours: T, theirs: T, conflicts: string[]): T {
  const bn = nodesOf(base), on = nodesOf(ours), tn = nodesOf(theirs);
  if (!bn || !on || !tn) return ours;
  const inB = new Set(bn.map((n) => n.path)), inO = new Set(on.map((n) => n.path)), inT = new Set(tn.map((n) => n.path));
  const addO = on.filter((n) => !inB.has(n.path)), addT = tn.filter((n) => !inB.has(n.path));
  const map = new Map<string, string>(), roots: string[] = [];
  const under = (p: string, r: string) => p === r || p.startsWith(r + "/");
  // the objects both sides took away from where they were, parents first (an object moved with its parent is not one more move)
  for (const b of bn.filter((n) => !inO.has(n.path) && !inT.has(n.path)).sort((a, c) => a.path.split("/").length - c.path.split("/").length)) {
    if (roots.some((r) => under(b.path, r))) continue;
    const w = what(b), o = addO.filter((n) => what(n) === w), t = addT.filter((n) => what(n) === w);
    if (o.length !== 1 || t.length !== 1 || o[0].path === t[0].path) continue;
    map.set(o[0].path, t[0].path); roots.push(b.path);
    conflicts.push(`.nodes[${b.path}] (moved on both sides: kept at ${t[0].path})`);
  }
  if (!map.size) return ours;
  const re = (p: string) => { for (const [f, t] of map) if (under(p, f)) return t + p.slice(f.length); return p; };
  const walk = (v: unknown): unknown => Array.isArray(v) ? v.map(walk) : isObj(v)
    ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, (k === "path" || k === "parent") && typeof x === "string" ? re(x) : walk(x)])) : v;
  const out = walk(ours) as Record<string, unknown>, nodes = out.nodes as Node[];
  const tBy = new Map(tn.map((n) => [n.path, n]));
  for (const t of map.values()) { const n = nodes.find((x) => x.path === t), f = tBy.get(t)!; if (n) for (const k of ["parent", "pos", "rot", "scl"]) if (k in f) n[k] = structuredClone(f[k]); }
  // the group the kept edits made for them: only its place, nothing in it now, in neither the file nor the base
  const held = new Set(on.filter((n) => [...map.keys()].includes(n.path)).map((n) => n.parent as string));
  out.nodes = nodes.filter((n) => !(held.has(n.path) && !inB.has(n.path) && !inT.has(n.path) && Object.keys(n).every((k) => PLACE.has(k))
    && !nodes.some((c) => c.parent === n.path)));
  return out as T;
}

/** the kept edits (`ours`, from `base`) put over the file as it is now (`theirs`) */
export function merge3<T>(base: T, ours: T, theirs: T): MergeResult<T> {
  const conflicts: string[] = [];
  ours = alignMoves(base, ours, theirs, conflicts);
  const value = merge(base, ours, theirs, "", conflicts) as T;
  return { value, conflicts };
}
