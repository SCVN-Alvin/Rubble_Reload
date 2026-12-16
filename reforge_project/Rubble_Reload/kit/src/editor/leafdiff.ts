// leafdiff.ts — what an edit changed in a data object (a material, an FX object's particles), as the key paths of its
// changed values, and those values written into another object of the same shape: how one form edits several objects
// at once (Unity's multi-object editing). Arrays are one value (a colour, a curve, the bursts). Dev only (src/editor).
type Obj = Record<string, unknown>;
export type LeafChange = [string[], unknown];

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the values that differ between `a` (before) and `b` (after), by key path; a key gone has `undefined` */
export function changedLeaves(a: unknown, b: unknown, at: string[] = [], out: LeafChange[] = []): LeafChange[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  if (isObj(a) && isObj(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) changedLeaves(a[k], b[k], [...at, k], out); return out; }
  out.push([at, b === undefined ? undefined : structuredClone(b)]);
  return out;
}

/** write the changes into `o` (the objects on the way made as needed; `undefined` removes the key) */
export function applyLeaves(o: Obj, changes: LeafChange[]) {
  for (const [keys, v] of changes) {
    let t: Obj = o;
    for (const k of keys.slice(0, -1)) { if (!isObj(t[k])) t[k] = {}; t = t[k] as Obj; }
    const last = keys[keys.length - 1];
    if (v === undefined) delete t[last]; else t[last] = structuredClone(v);
  }
}

/** replace an object's contents in place (the game and the panels hold the object itself) */
export function replaceIn(o: Obj, v: Obj) { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, structuredClone(v)); }
