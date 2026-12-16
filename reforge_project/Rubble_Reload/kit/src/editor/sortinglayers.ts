// Editor (dev only). The Sorting Layers window's edit (editor/ask.ts askSortingLayers) applied to what names a layer: a
// renamed layer's things follow it, a removed layer's go to Default (null), as in Unity. Everything that names one is in
// the state: the sprites' layers, the FX objects' particles (renderer.sortingLayer) and the Sprite Masks' Custom Range
// (front and back). The review of 2026-11-26: a rename moved the sprites only, and the particles and mask ranges were left
// on a name no longer in the list, drawn as Default's.

/** what names a Sorting Layer, by node key (a layout node's path, a prefab part's "<prefab>\0<path>"); null: Default */
export interface LayersState {
  layers: string[] | null;
  by: Record<string, string | null>;
  fx?: Record<string, string | null>;
  masks?: Record<string, [front: string | null, back: string | null]>;
}
export interface LayersEdit { layers: string[]; renamed: Record<string, string>; removed: string[] }

/** one name after the edit: removed → Default (null), renamed → its new name (Default: null), else as it was */
export function remapLayer(v: string | null, e: LayersEdit): string | null {
  if (!v) return null;
  if (e.removed.includes(v)) return null;
  const to = e.renamed[v];
  return to === undefined ? v : to === "Default" ? null : to;
}

/** the state after the edit: the list as the window left it, every name that pointed at a renamed or removed layer moved */
export function layersAfter(before: LayersState, e: LayersEdit): LayersState {
  const map = <T>(o: Record<string, T> | undefined, f: (v: T) => T) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)])) : undefined);
  return {
    layers: e.layers,
    by: map(before.by, (v) => remapLayer(v, e))!,
    ...(before.fx ? { fx: map(before.fx, (v) => remapLayer(v, e)) } : {}),
    ...(before.masks ? { masks: map(before.masks, ([f, b]) => [remapLayer(f, e), remapLayer(b, e)] as [string | null, string | null]) } : {}),
  };
}
