// Kit. Unity's Sorting Layers and Order in Layer for everything transparent that is put in order: sprites (world.ts),
// particles (fx/particles.ts) and the Sprite Masks' ranges. The scene's layers (layout.render.sortingLayers, first drawn
// first; absent: just "Default") are held here, so a particle system finds a layer's place without the World; a change of
// the list (the editor's Sorting Layers window) tells whoever listens, who puts itself in its new place.

let layers: string[] = ["Default"];
const listeners = new Set<() => void>();

/** the scene's Sorting Layers (the layout's list): every listener told */
export function setSortingLayers(list: string[] | undefined) {
  layers = list?.length ? [...list] : ["Default"];
  for (const f of listeners) f();
}
/** told when the layers change; returns its own removal */
export function onSortingLayers(f: () => void): () => void { listeners.add(f); return () => listeners.delete(f); }
/** a Sorting Layer's place against "Default" (an earlier one below 0); an unknown name is Default's */
export function layerRank(name: string | undefined): number {
  const i = layers.indexOf(name ?? "Default"), d = Math.max(0, layers.indexOf("Default"));
  return i < 0 ? 0 : i - d;
}
/** Unity's transparent order as Babylon's alphaIndex: the Sorting Layer first, then the Order in Layer, then the render
 * queue (3000: the ground's decals, before the pads' 3100), as the transparent materials' (Materials.alphaOrder); Babylon
 * sorts by distance only within one */
export const sortQueue = (order: number | undefined, layer?: string) => 3000 + layerRank(layer) * 1e9 + (order ?? 0) * 10000;
