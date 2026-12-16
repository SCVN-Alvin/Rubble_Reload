// The kit's scene format (lifted from v2's assets/layout.json): the placed scene (names, transforms, mesh / material /
// sprite references, flags) plus the gameplay zones and the render settings. Prefabs are repeated subtrees stored once;
// expandLayout() turns the whole thing into a flat list with absolute paths and world matrices, which is all the
// runtime ever looks at. A project writes it however it likes (v2 exported it from Unity, 003 seeds it with a script)
// and edits it in the edit mode (src/editor), which writes it back in the same shape.
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { BurstDef } from "../fx/effectdata";
import type { ParticleDef } from "../fx/particledef";
import type { AnimatorRef, CodeLayer } from "./keyclips";
import type { AudioSourceDef } from "../fx/audiosource";
import type { FogDef } from "./fog";
import type { ComponentDef } from "../systems/components";
import type { ToonAmbient } from "./environment";
import type { ToneLook } from "./materials";

export interface LayoutNode {
  path: string;
  parent: string | null;
  pos: [number, number, number];
  rot: [number, number, number, number];
  scl: [number, number, number];
  active?: false;
  /** Unity's Static (Contribute GI): its mesh is lit by the baked lightmap and casts the baked shadows (scene/lightmap.ts) */
  static?: true;
  /** Unity's Scale In Lightmap (Mesh Renderer › Lightmapping): its share of the lightmap's texels against the others'
   * (2: twice as sharp, 0.5: half; 0: not lightmapped, it still casts the baked shadows); none: 1 */
  lightmapScale?: number;
  /** Unity's tag (the Inspector's Tag): a name the game's code finds objects by (World.byTag); none: Untagged */
  tag?: string;
  layer?: number;
  mesh?: string;
  fbx?: string;
  mats?: string[];
  skinned?: true;
  noCast?: true;
  noReceive?: true;
  rendererOff?: true;
  /** Unity's Sprite Renderer: the image (assets/textures), its rect and pivot in pixels, pixels per unit, its tint (RGBA) */
  sprite?: string;
  spriteRect?: [number, number, number, number];
  /** Unity's sprite animation from a sheet: its rect cut into `cols` × `rows` cells (left to right, top to bottom), `count`
   * of them played at `fps` (all of them by default), looped unless `loop` is false; the game plays it, the editor shows
   * its first cell */
  flipbook?: { cols: number; rows: number; count?: number; fps: number; loop?: false };
  ppu?: number;
  pivot?: [number, number];
  color?: [number, number, number, number];
  /** "simple" (absent), "sliced" (nine parts by `spriteBorder`, the middle stretched) or "tiled" (the image repeated),
   * the last two drawn at `spriteSize` (world units, width and height) */
  drawMode?: string;
  spriteSize?: [number, number];
  /** Unity's UI Image on a world-space Canvas (not a Sprite Renderer): drawn at `spriteSize` (its Rect Transform's Width and
   * Height) whatever its Image Type, a Simple one stretched to it, its `pivot` the Rect Transform's; it draws over the
   * Images before it in the Canvas's hierarchy (no Sorting Layer or Order of its own) */
  uiImage?: true;
  /** the image's border for Sliced, in pixels: left, bottom, right, top (Unity's Sprite Editor border) */
  spriteBorder?: [number, number, number, number];
  /** mirrored across its pivot */
  flipX?: true;
  flipY?: true;
  /** its Sorting Layer (layout.render.sortingLayers; absent: "Default") and its Order in Layer: a later layer draws on top
   * of an earlier one, a higher order on top within a layer, whatever the distance */
  sortingLayer?: string;
  order?: number;
  /** Unity's Mask Interaction: drawn only inside the Sprite Masks ("inside") or only outside them ("outside"); absent: None */
  maskInteraction?: "inside" | "outside";
  /** Unity's Sprite Mask on this object: its image's shape (alpha over `cutoff`, Unity's Alpha Cutoff, 0.2 by default) at its
   * rect / ppu (pixels; the built-in Square without an image) is where the sprites that interact show or hide */
  spriteMask?: { sprite: string; rect?: [number, number, number, number]; ppu?: number; cutoff?: number;
    /** Unity's Custom Range: it reaches only the sprites above its Back (a Sorting Layer and Order, those there left
     * out) up to its Front (those there in); absent: every sprite with a Mask Interaction */
    range?: { frontLayer?: string; front: number; backLayer?: string; back: number } };
  /** Unity's TextMeshPro (the 3D Text component): words drawn flat in a box facing -Z as a sprite does (a pad's price, a
   * sign); the game's code may write other words (World.setText) */
  text?: TextDef;
  canvas?: true;
  ui?: { name: string; pos: number[]; scl: number[]; active: boolean; comps: string[] }[];
  fx?: true;
  /** an FX object (Unity's GameObject with a Particle System): its particles as Unity lays them out (fx/particledef.ts),
   * played where the node is; Play On Awake starts it with the game, the code fires it by path or name. Older data holds
   * a burst (fx/effectdata.ts BurstDef), turned into this on load */
  particles?: ParticleDef | BurstDef;
  light?: unknown;
  camera?: unknown;
  animator?: true;
  animation?: true;
  prefab?: string;
  /** a prefab instance's own values for the objects inside it (Unity's overrides), by their path inside the instance:
   * their place, turn, scale, active flag and materials; what is not here is the prefab's */
  overrides?: Record<string, PrefabOverride>;
  /** a skinned character: the key of the rig in the characters library (World places that rig here) */
  rig?: string;
  /** a character's clip played, looped, from the game's start (Unity's Animator default state); the game's code may play
   * another. In the edit mode the character shows the clip's first frame */
  clip?: string;
  /** a sprite that always faces the camera */
  billboard?: true;
  /** Unity's Animator: the Animator Controller this object plays (assets/animations/<controller>.controller, scene/
   * keyclips.ts), its default state from the start; its clips move this object and its children */
  anim?: AnimatorRef;
  /** Animancer's layers for this object (Inspector › Layers (for code)): names, weights, blending and Avatar Masks the
   * game's code plays clips on (`keyClips.play(path, clip, { layer })`), no state machine */
  animLayers?: CodeLayer[];
  /** Unity's Audio Source: a sound on this object (fx/audiosource.ts): its clip in assets/audio, volume, pitch, loop, Play
   * On Awake (plays when the object is active from the start or becomes active) */
  audio?: AudioSourceDef;
  /** gameplay components (D-177, systems/components.ts): the kit's systems on this object as data, built in the game */
  components?: ComponentDef[];
}

export interface Zone {
  path: string; layer: number; trigger: boolean; enabled: boolean; active: boolean;
  type: "box" | "sphere" | "capsule" | "mesh"; pos: number[]; rot: number[]; scl: number[]; center: number[];
  size?: number[]; radius?: number; bounds: { min: number[]; max: number[] };
  /** a Capsule Collider's (Unity's): its Height end to end, round ends included (under twice its radius: a sphere), and its
   * Direction, the axis of its own it lies along (0 X, 1 Y, 2 Z; none: Y) */
  height?: number; direction?: number;
  /** a Mesh Collider's (Unity's): its object's own meshes are its shape (`center` and `size` keep their bounds, the box a
   * Rigidbody or a trigger area uses); Convex: their outline's convex hull instead of every steep face */
  convex?: boolean;
  /** its Physic Material (Unity's, systems/physmat.ts): a name in layout.render.physics.materials; none: Unity's default */
  material?: string;
}

export interface Layout {
  source?: Record<string, string>;
  render: {
    colorSpace: string;
    ambient: { sky: number[]; equator: number[]; ground: number[]; intensity: number };
    sky: { tint: number[]; ground: number[]; exposure: number; atmosphere: number };
    light: { euler: number[]; color: number[]; intensity: number; shadowStrength: number; shadowBias: number; shadowNormalBias: number };
    /** `fov` (Unity's vertical field of view, degrees) makes the game camera perspective (D-127), `fovLandscape` if
     * landscape differs; without it the camera is orthographic */
    camera: { euler: number[]; pos: number[]; bg: number[]; near: number; far: number; fov?: number; fovLandscape?: number };
    /** the toon look tuned in the edit mode's Lighting tab (absent: Unity's probe, no tone groups): the toon materials'
     * ambient (environment.ts ToonAmbient) and each tone group's saturation and lift (materials.json `tone`, ToonPlugin) */
    toon?: { ambient?: ToonAmbient; tones?: Record<string, ToneLook> };
    /** Unity's Lighting window's Lightmapping Settings and the baked data's folder (scene/lightmap.ts) */
    lightmapping?: Partial<import("./lightmap").LightmapSettings>;
    /** Unity's fog (scene/fog.ts): absent or mode "off": none */
    fog?: FogDef;
    /** Unity's Navigation bake settings (systems/navgrid.ts): the walkers' Agent Radius, Agent Height and Step Height (u);
     * none: 0.45, 1.8, 0.45 */
    nav?: { radius?: number; height?: number; step?: number };
    /** Unity's Layer Collision Matrix (Project Settings › Physics; the kit keeps it with the scene): the pairs of layers
     * whose colliders do not meet, each [lower, higher]; absent: every layer meets every other (systems/zones.ts); the
     * Physic Materials the colliders name (systems/physmat.ts), by name */
    physics?: { ignore?: [number, number][]; materials?: Record<string, Partial<import("../systems/physmat").PhysMat>> };
    /** Unity's Audio Mixer (fx/audio.ts MixerDef): the Master, the groups Audio Sources play through, Ducking */
    mixer?: import("../fx/audio").MixerDef;
    /** the wind the swaying materials share (wind.ts; materials.json `wind` says which sway): missing = the defaults */
    wind?: { strength?: number; gust?: number; speed?: number; direction?: number };
    /** Unity's URP Additional Lights: `perObject` the Per Object Limit (1 … 8; absent: 8), the lights each object is lit
     * by, those that matter most to it (scene/lights.ts) */
    lights?: { perObject?: number };
    /** Unity's Sorting Layers, first drawn first (absent: just "Default"); a sprite's `sortingLayer` names one */
    sortingLayers?: string[];
  };
  nodes: LayoutNode[];
  prefabs: Record<string, LayoutNode[]>;
  /** Unity's Prefab Variants: a prefab made from another (its base, itself a prefab or a variant) and what it changes on
   * the base's objects (by their path inside it); an instance names a variant as it names a prefab (`prefab: id`) */
  prefabVariants?: Record<string, PrefabVariant>;
  /** a copy of a prefab kept when an Apply was given to one instance only (Tyler, 2026-11-16: an edit that must not
   * reach the scene as it stands): the copy's id → the prefab it was kept from. Its instances stay as they were and
   * follow that prefab again when the user asks (the Inspector's "Update from <prefab>"). */
  prefabPinned?: Record<string, string>;
  /** the gameplay components on a prefab's root (by prefab id; a variant has its base's, its changes in its overrides[""]):
   * every instance has them, each changing a field as its own (overrides[""].comps); an object path inside the instance
   * is written "./<path inside it>" */
  prefabComponents?: Record<string, ComponentDef[]>;
  /** Unity's Preset Manager default presets (the kit keeps them with the scene): by gameplay component type, the field
   * values a new one starts with (Add Component, Reset), set from a component's ⋮ › Set as Default; the objects it names
   * are never kept (each new one picks its own). The game never reads it */
  presets?: Record<string, Record<string, unknown>>;
  zones: Zone[];
}

export interface PrefabVariant { base: string; overrides?: Record<string, PrefabOverride> }

/** what an instance may change on an object inside it (by its path inside the instance; "" the instance's root, for its
 * components only): its place, turn, scale, active flag, materials, and its gameplay components' fields (`comps`: by
 * component type, the fields the instance sets its own way; an object path inside the instance written "./<path>") */
export interface PrefabOverride { pos?: number[]; rot?: number[]; scl?: number[]; active?: boolean; mats?: string[]; comps?: CompOverrides;
  /** its Sprite Renderer's and Text's values set its own way (Unity's property overrides): a key the prefab has and the
   * instance takes away is null here (absent on the object) */
  [look: string]: unknown }
/** a Sprite Renderer's keys on its node (each one an override of its own on a prefab's part) */
export const SPRITE_OVERRIDE_KEYS = ["sprite", "spriteRect", "pivot", "color", "flipX", "flipY", "drawMode", "spriteSize", "uiImage", "spriteBorder", "sortingLayer", "order", "rendererOff", "maskInteraction", "spriteMask", "flipbook"] as const;
export const OVERRIDE_KEYS = ["pos", "rot", "scl", "active", "mats", ...SPRITE_OVERRIDE_KEYS, "text"] as const;
/** a prefab instance's own values for its components' fields: by component type, field → value */
export type CompOverrides = Record<string, Record<string, unknown>>;

export interface PlacedNode extends LayoutNode {
  /** inside a prefab instance: the node as its prefab gives it (a variant's and an outer prefab's changes on it: what the
   * instance's own overrides are compared with), and its path inside the instance (its overrides' key) */
  prefabNode?: LayoutNode;
  /** that node as stored in its prefab's list (what Apply to Prefab writes into, when no variant holds the change) */
  prefabSource?: LayoutNode;
  /** a prefab's part or an instance's root: the gameplay components its prefab gives it (paths made whole), before the
   * instance's own field values (what those are compared with); `components` holds them with the instance's values (and
   * on a root, its own added ones after them) */
  prefabComps?: ComponentDef[];
  /** the variant the instance is of (Apply to Prefab writes the change into the variant's overrides) */
  variant?: string;
  partKey?: string;
  /** the layout.nodes entry this node came from (what the edit mode writes back); absent inside a prefab */
  source?: LayoutNode;
  /** for nodes expanded from a prefab: the unique path of the top-level instance root */
  instanceRoot?: string;
  local: Matrix;
  world: Matrix;
  /** this node and every ancestor active */
  activeInHierarchy: boolean;
  depth: number;
  children: PlacedNode[];
  parentNode: PlacedNode | null;
  /** edit mode: a bone of the character at this path (its glb's skeleton, World.bones): shown and keyed, never saved */
  bone?: string;
}

const localMatrix = (n: LayoutNode): Matrix =>
  Matrix.Compose(new Vector3(...n.scl), new Quaternion(...n.rot), new Vector3(...n.pos));

/** Flat list in parent-before-child order, with absolute paths, world matrices and hierarchy links. */
export function expandLayout(layout: Layout): { nodes: PlacedNode[]; byPath: Map<string, PlacedNode> } {
  const byPath = new Map<string, PlacedNode>();
  const nodes: PlacedNode[] = [];

  // same-named siblings get a #k suffix so every path is unique; `latest` maps a source path to the unique path of
  // its most recent node, so the children that follow a duplicate attach to it and not to its first namesake (the
  // second "Object" under Crystal (3), holding the big red crystal, was being placed on the first one)
  const latest = new Map<string, string>();
  const add = (src: LayoutNode, srcPath: string, srcParent: string | null): PlacedNode => {
    const parent = srcParent ? latest.get(srcParent) ?? srcParent : null;
    let path = parent && srcParent && parent !== srcParent ? parent + srcPath.slice(srcParent.length) : srcPath;
    if (byPath.has(path)) { let k = 2; while (byPath.has(`${path}#${k}`)) k++; path = `${path}#${k}`; }
    latest.set(srcPath, path);
    const parentNode = parent ? byPath.get(parent) ?? null : null;
    // a parent that is no node placed before it (the node itself, a loop, a path that is not there): the node stands at
    // the top level, as the scene already placed it, and says so (a walk up its parents would never end otherwise)
    const orphan = !!parent && !parentNode;
    if (orphan) console.warn(`[layout] ${srcPath}: its parent "${parent}" ${parent === srcPath ? "is itself" : "is no node placed before it"}: placed at the top level (set its parent in layout.json)`);
    const local = localMatrix(src);
    const n: PlacedNode = {
      ...src,
      path,
      parent: orphan ? null : parent,
      local,
      world: parentNode ? local.multiply(parentNode.world) : local,
      activeInHierarchy: src.active !== false && (parentNode ? parentNode.activeInHierarchy : true),
      depth: parentNode ? parentNode.depth + 1 : 0,
      children: [],
      parentNode,
    };
    delete (n as LayoutNode).prefab;
    byPath.set(path, n);
    nodes.push(n);
    parentNode?.children.push(n);
    return n;
  };

  // `iov`: the top instance's own overrides, `vov` the changes its prefab chain makes (a variant's, an outer prefab's on a
  // prefab inside it), both by path inside the top instance; nested prefabs and variants opened as Unity does: the inner
  // prefab's values < an outer prefab's change on it < a variant's < the instance's own. A prefab inside itself (a loop)
  // is not opened again
  const expandPrefab = (id: string, rootPath: string, instanceRoot: string, iov: Record<string, PrefabOverride> | undefined, outer: Record<string, PrefabOverride>, stack: string[]) => {
    const r = resolvePrefab(layout, id);
    if (!r) { console.warn(`[layout] ${rootPath}: its prefab "${id}" is not in the layout`); return; }
    if (stack.includes(r.base)) { console.warn(`[layout] ${rootPath}: the prefab "${id}" holds itself: not opened again`); return; }
    const rel = rootPath === instanceRoot ? "" : rootPath.slice(instanceRoot.length + 1) + "/";
    const vov = mergeOverrides(prefixOverrides(r.ov, rel), outer);
    const top = rootPath === instanceRoot && id !== r.base ? id : undefined;
    for (const p of r.list) {
      const path = rootPath + "/" + p.path;
      const parent = p.parent === "" ? rootPath : rootPath + "/" + p.parent;
      const key = path.slice(instanceRoot.length + 1), v = vov[key], o = iov?.[key];
      const shown = v ? withOverride(p, v) : p;
      const n = add(o ? withOverride(shown, o) : shown, path, parent);
      n.instanceRoot = instanceRoot; n.prefabNode = shown; n.prefabSource = p; n.partKey = key;
      // its components: the prefab's (paths inside it from its root), a nested prefab's root's own, then the changes the
      // chain and the instance make (paths inside from the instance's root)
      const inner = p.prefab ? rootComps(p.prefab, path) : [];
      if (p.components?.length || inner.length) {
        const base = withCompOverrides([...resolveRefs(p.components ?? [], rootPath), ...inner], resolveRefs(v?.comps, instanceRoot));
        n.prefabComps = base; n.components = withCompOverrides(base, resolveRefs(o?.comps, instanceRoot));
      } else delete n.components;
      if (top) n.variant = top;
      if (p.prefab) expandPrefab(p.prefab, path, instanceRoot, iov, mergeOverrides(prefixOverrides(p.overrides ?? {}, key + "/"), vov), [...stack, r.base]);
    }
  };

  /** a prefab's root's components (its base's, with a variant chain's changes), paths made whole at `root` */
  const rootComps = (id: string, root: string): ComponentDef[] => {
    const r = resolvePrefab(layout, id);
    return r ? withCompOverrides(resolveRefs(layout.prefabComponents?.[r.base] ?? [], root), resolveRefs(r.ov[""]?.comps, root)) : [];
  };

  // layout.nodes is already in parent-before-child order (Unity hierarchy order)
  for (const src of layout.nodes) {
    const n = add(src, src.path, src.parent);
    n.source = src;
    if (src.prefab) {
      // the root's components: its prefab's (with this instance's field values), then the ones added on this instance
      const base = rootComps(src.prefab, n.path);
      if (base.length) {
        const own = resolveRefs(src.components ?? [], n.path), dup = own.filter((c) => base.some((b) => b.type === c.type));
        if (dup.length) console.warn(`[layout] ${src.path}: its prefab has a ${dup.map((c) => c.type).join(", ")} already: the one added on the instance is left out`);
        n.prefabComps = base;
        n.components = [...withCompOverrides(base, resolveRefs(src.overrides?.[""]?.comps, n.path)), ...own.filter((c) => !dup.includes(c))];
      } else if (src.components) n.components = resolveRefs(src.components, n.path);
      expandPrefab(src.prefab, src.path, n.path, src.overrides, {}, []); const r = resolvePrefab(layout, src.prefab); if (r && r.base !== src.prefab) n.variant = src.prefab;
    }
  }
  return { nodes, byPath };
}

/** a prefab's own objects and the changes its variant chain makes on them (base first, the variant's last), by path inside
 * it; `base` the prefab at the chain's end. Null: no such prefab, or a variant whose chain loops or ends nowhere */
export function resolvePrefab(layout: Layout, id: string, seen = new Set<string>()): { list: LayoutNode[]; ov: Record<string, PrefabOverride>; base: string } | null {
  if (seen.has(id)) return null;
  seen.add(id);
  const own = layout.prefabs?.[id];
  if (own) return { list: own, ov: {}, base: id };
  const v = layout.prefabVariants?.[id];
  if (!v) return null;
  const b = resolvePrefab(layout, v.base, seen);
  return b ? { list: b.list, base: b.base, ov: mergeOverrides(b.ov, v.overrides ?? {}) } : null;
}
/** two sets of overrides by path: the second's values win, key by key */
export function mergeOverrides(a: Record<string, PrefabOverride>, b: Record<string, PrefabOverride>): Record<string, PrefabOverride> {
  const out: Record<string, PrefabOverride> = {};
  for (const [k, v] of Object.entries(a)) out[k] = { ...v, ...(v.comps ? { comps: mergeComps(v.comps, {}) } : {}) };
  for (const [k, v] of Object.entries(b)) { const c = out[k]?.comps; out[k] = { ...out[k], ...v }; if (c || v.comps) out[k].comps = mergeComps(c ?? {}, v.comps ?? {}); }
  return out;
}
/** two sets of component field values: the second's win, field by field */
export function mergeComps(a: CompOverrides, b: CompOverrides): CompOverrides {
  const out: CompOverrides = {};
  for (const [t, f] of Object.entries(a)) out[t] = { ...f };
  for (const [t, f] of Object.entries(b)) out[t] = { ...out[t], ...f };
  return out;
}
// the root's own key ("") inside a nested instance is that instance's path, not "<path>/"
const prefixOverrides = (ov: Record<string, PrefabOverride>, pre: string): Record<string, PrefabOverride> =>
  pre ? Object.fromEntries(Object.entries(ov).map(([k, v]) => [k ? pre + k : pre.slice(0, -1), v])) : ov;
/** a node with an override's values on it (its component fields go to its components) */
export function withOverride(n: LayoutNode, o: PrefabOverride): LayoutNode {
  const { comps, ...rest } = o;
  const out = { ...n, ...rest } as LayoutNode;
  // a key the instance takes away (null): absent on it, as on an object that never had it
  for (const [k, v] of Object.entries(rest)) if (v === null) delete (out as unknown as Record<string, unknown>)[k];
  if (comps && n.components) out.components = withCompOverrides(n.components, comps);
  return out;
}
/** components with an instance's field values on them (copies; a type it does not have is left out) */
export function withCompOverrides(list: ComponentDef[], ov: CompOverrides | undefined): ComponentDef[] {
  return list.map((c) => (ov?.[c.type] ? { ...structuredClone(c), ...structuredClone(ov[c.type]), type: c.type } : c));
}

// ---- object paths inside a prefab (D-177): a component field naming an object inside the same instance writes it
// "./<path inside>", so every instance names its own; anything else is a whole path
const walkStrings = <T>(v: T, f: (s: string) => string): T => {
  if (typeof v === "string") return f(v) as T;
  if (Array.isArray(v)) return v.map((x) => walkStrings(x, f)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "type" ? x : walkStrings(x, f)])) as T;
  return v;
};
/** "./x" made whole at `root` (`root/x`; "." the root itself), deep through a value (a component's `type` kept) */
export function resolveRefs<T>(v: T, root: string): T {
  return v === undefined ? v : walkStrings(v, (s) => (s === "." ? root : s.startsWith("./") ? `${root}/${s.slice(2)}` : s));
}
/** whole paths at or under `root` written "./x" (the root itself "."), deep through a value (a component's `type` kept) */
export function relativeRefs<T>(v: T, root: string): T {
  return v === undefined ? v : walkStrings(v, (s) => (s === root ? "." : s.startsWith(root + "/") ? `./${s.slice(root.length + 1)}` : s));
}

/** a Text object's words and look: `size` the font size (world units), `box` the box it is drawn in (width, height in
 * world units; absent: fitted to the words), its colour (RGBA, white), font (a family the page knows: one of assets/fonts
 * or the system's; absent: the kit's), alignment in the box (centre) */
export interface TextDef { value: string; size: number; color?: [number, number, number, number]; font?: string; align?: "left" | "center" | "right"; box?: [number, number];
  /** TextMeshPro's Font Style buttons B and I */
  bold?: boolean; italic?: boolean;
  /** TextMeshPro's Outline (its material's Outline: Color and Thickness 0–1): the edge grows outward by a quarter of the font
   * size at Thickness 1 (0.1, the LiberationSans SDF - Outline material's, a thin dark line round each letter) */
  outline?: { color: [number, number, number, number]; width: number } }
/** the box a text is drawn in: its own, else fitted to its words (a font's average width, about 0.62 of its size, a line high) */
export const textBox = (d: TextDef): [number, number] => d.box ?? [Math.max(d.size, d.size * 0.62 * Math.max(1, ...d.value.split("\n").map((l) => l.length)) + d.size * 0.4), d.size * 1.4 * Math.max(1, d.value.split("\n").length)];
