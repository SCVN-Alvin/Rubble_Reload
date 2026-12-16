// prefabs.mjs — a layout's nodes with its prefab instances opened, for the checks that read a layout as JSON (open-sides:
// the review of 2026-11-27 found every model placed through a prefab instance unseen by it). Only what places a model:
// path, parent, place, turn, scale, active, mesh, rig, skinned. The same rules as src/scene/layout.ts expandLayout (its
// resolvePrefab, prefixOverrides, mergeOverrides): a variant's changes over its base's, an outer prefab's over a nested
// one's, the instance's own over both, by path inside the instance; a prefab inside itself is not opened again. Same-named
// siblings' "#k" paths, components and materials are left to expandLayout: the checks don't read them.
// usage: import { expandPrefabs } from "./prefabs.mjs"; expandPrefabs(layout) → nodes (parents before children)

const KEYS = ["pos", "rot", "scl", "active"];

/** a prefab or variant: its base's nodes and the overrides the variant chain makes; null when it is not in the layout */
export function resolvePrefab(layout, id, seen = new Set()) {
  if (seen.has(id)) return null;
  seen.add(id);
  const own = layout.prefabs?.[id];
  if (own) return { list: own, ov: {}, base: id };
  const v = layout.prefabVariants?.[id];
  if (!v) return null;
  const b = resolvePrefab(layout, v.base, seen);
  return b ? { list: b.list, base: b.base, ov: merge(b.ov, v.overrides ?? {}) } : null;
}
const merge = (a, b) => { const out = {}; for (const [k, v] of Object.entries(a)) out[k] = { ...v }; for (const [k, v] of Object.entries(b)) out[k] = { ...out[k], ...v }; return out; };
const prefix = (ov, pre) => (pre ? Object.fromEntries(Object.entries(ov).map(([k, v]) => [k ? pre + k : pre.slice(0, -1), v])) : ov);
const apply = (n, o) => { if (!o) return n; const out = { ...n }; for (const k of KEYS) if (o[k] !== undefined) out[k] = o[k]; return out; };

/** the layout's nodes, each prefab instance followed by the nodes inside it at their paths under it */
export function expandPrefabs(layout) {
  const out = [];
  const open = (id, rootPath, instanceRoot, iov, outer, stack) => {
    const r = resolvePrefab(layout, id);
    if (!r || stack.includes(r.base)) return;
    const rel = rootPath === instanceRoot ? "" : rootPath.slice(instanceRoot.length + 1) + "/";
    const vov = merge(prefix(r.ov, rel), outer);
    for (const p of r.list) {
      const path = rootPath + "/" + p.path, parent = p.parent === "" ? rootPath : rootPath + "/" + p.parent;
      const key = path.slice(instanceRoot.length + 1);
      const n = apply(apply(p, vov[key]), iov?.[key]);
      out.push({ ...n, path, parent, prefab: undefined, overrides: undefined });
      if (p.prefab) open(p.prefab, path, instanceRoot, iov, merge(prefix(p.overrides ?? {}, key + "/"), vov), [...stack, r.base]);
    }
  };
  for (const src of layout.nodes ?? []) {
    out.push(src);
    if (src.prefab) open(src.prefab, src.path, src.path, src.overrides, {}, []);
  }
  return out;
}
