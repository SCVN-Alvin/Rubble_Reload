// Kit (lifted from v2's world/build.ts). Builds the Babylon scene graph from the layout: a TransformNode per layout node that something
// hangs from, mesh placements as thin instances (repeated static meshes: ore pieces, stones,
// crystals, tiles, fences…) or as instances under their node (everything that can move or toggle),
// sprite quads for the floor markings and signs, built-in box/plane meshes, and the characters.
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Material } from "@babylonjs/core/Materials/material";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { EDIT } from "./editmode";
import { unlitSprite } from "./materials";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import { shapeMesh } from "./shapes";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { RegisterOutlineRenderer } from "@babylonjs/core/Rendering/outlineRenderer.pure";
import type { Scene } from "@babylonjs/core/scene";
import type { MeshLibrary, CharacterRig, RigInstance } from "./assets";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";

/** a character placed (World.placeCharacter): the rig itself (`self`) or a copy of its template, its meshes and clips */
type RigPlacement = { self: boolean; root: TransformNode; meshes: AbstractMesh[]; clips: AnimationGroup[]; dispose?: () => void;
  /** the objects standing for it, each by its own mesh of the rig (a second object of a mesh taken is another character) */
  parts: Map<string, string> };
import type { Layout, LayoutNode, PlacedNode } from "./layout";
import { textBox } from "./layout";
import { TextPlane } from "../ui/textplane";
import { layerRank, setSortingLayers } from "./sorting";
import { expandLayout, resolvePrefab } from "./layout";
import type { Materials } from "./materials";
import type { Lighting } from "./lighting";
import type { KeyProp, LookTarget } from "./keyclips";
import { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { SubMesh } from "@babylonjs/core/Meshes/subMesh";

// mesh.renderOutline and scene.getOutlineRenderer() (side-effect free core: register explicitly)
RegisterOutlineRenderer();

/**
 * Outer Edge Only (a material's `outline.outer`): the object marks the pixels it draws in the stencil's top bit (the planar
 * shadows and sprite masks use the low bits), and its hull draws only where that bit is clear, so the outline is the
 * silhouette alone: no line where the hull shows over the object itself, as at the seams of a model made of parts (the
 * crate's six planks) or around a recess. Off: TCP2's look, the hull wherever the object does not hide it. The hull draws
 * after the opaque objects it outlines (it is made after them, and Babylon draws opaque meshes in the scene's order).
 */
const OUTER_BIT = 0x80;
/** the stencil bits the Sprite Masks count in (placeSpriteMask: up to 7 masks over one pixel); the outlines keep
 * OUTER_BIT, the planar shadows their own bit (planar.ts) */
const MASK_BITS = 0x07;
function outerOnly(obj: Material | null, hull: StandardMaterial, on: boolean) {
  if (obj) {
    const s = obj.stencil;
    s.enabled = on;
    if (on) {
      s.funcRef = OUTER_BIT; s.mask = OUTER_BIT; s.func = s.backFunc = Constants.ALWAYS;
      s.opStencilFail = s.opDepthFail = s.backOpStencilFail = s.backOpDepthFail = Constants.KEEP;
      s.opStencilDepthPass = s.backOpStencilDepthPass = Constants.REPLACE;
    }
  }
  const t = hull.stencil;
  t.enabled = on;
  if (on) {
    t.funcRef = OUTER_BIT; t.funcMask = OUTER_BIT; t.mask = 0x00; t.func = t.backFunc = Constants.NOTEQUAL;
    t.opStencilFail = t.opDepthFail = t.opStencilDepthPass = t.backOpStencilFail = t.backOpDepthFail = t.backOpStencilDepthPass = Constants.KEEP;
  }
}

/** Node families whose meshes are static scenery: placed as thin instances when repeated */
// (the edit mode places every mesh on its own so each one can be picked and moved)
const THIN_MIN = EDIT ? 1e9 : Number(new URLSearchParams(location.search).get("thin") ?? 6) || 1e9;
const UI_LAYER = 5;
/** a placement's materials in a master's key: its first, or the whole list when it names several (sub-meshes, World.materialFor) */
const matsKey = (mats: string[] | undefined) => (mats && mats.length > 1 ? mats.join("+") : mats?.[0] ?? "");
/** Unity's Sprite Renderer order as Babylon's alphaIndex: the Order in Layer first (a higher one draws on top, whatever the
 * distance), then the render queue (a sprite's is 3000: the ground's decals, before the pads' 3100), as the particles'
 * (fx/particles.ts) and the transparent materials' (Materials.alphaOrder) are; Babylon sorts by distance only within one */
export const spriteQueue = (order: number | undefined, rank = 0) => 3000 + rank * 1e9 + (order ?? 0) * 10000;

/** a sprite's quad as Unity's Sprite Renderer draws it, around its pivot (the origin), facing -Z: Simple (the image at
 * rect/ppu), Sliced (nine parts: the corners kept, the edges and middle stretched to `spriteSize`) or Tiled (the image
 * repeated over `spriteSize` from its middle) */
export function spriteGeometry(n: LayoutNode): VertexData {
  const [, , rw, rh] = n.spriteRect ?? [0, 0, 100, 100];
  const ppu = n.ppu ?? 100, iw = rw / ppu, ih = rh / ppu;
  const mode = n.drawMode === "sliced" || n.drawMode === "tiled" ? n.drawMode : "simple";
  // (a UI Image: its Rect Transform's size whatever its type, a Simple one stretched to it)
  const [w, h] = (mode === "simple" && !n.uiImage) || !n.spriteSize ? [iw, ih] : n.spriteSize;
  const pv = n.pivot ?? [rw / 2, rh / 2], x0 = -(pv[0] / rw) * w, y0 = -(pv[1] / rh) * h;
  let xs: number[], ys: number[], us: number[], vs: number[];
  if (mode === "sliced") {
    const [bl, bb, br, bt] = n.spriteBorder ?? [0, 0, 0, 0];
    // the borders in world units, shrunk together when the size is smaller than both (Unity's way)
    const fx = Math.min(1, w / Math.max(1e-6, (bl + br) / ppu)), fy = Math.min(1, h / Math.max(1e-6, (bb + bt) / ppu));
    xs = [0, (bl / ppu) * fx, w - (br / ppu) * fx, w]; ys = [0, (bb / ppu) * fy, h - (bt / ppu) * fy, h];
    us = [0, bl / rw, 1 - br / rw, 1]; vs = [0, bb / rh, 1 - bt / rh, 1];
  } else if (mode === "tiled") {
    const ru = w / iw, rv = h / ih;
    xs = [0, w]; ys = [0, h]; us = [0.5 - ru / 2, 0.5 + ru / 2]; vs = [0.5 - rv / 2, 0.5 + rv / 2];
  } else { xs = [0, w]; ys = [0, h]; us = [0, 1]; vs = [0, 1]; }
  const positions: number[] = [], uvs: number[] = [], normals: number[] = [], indices: number[] = [];
  for (let j = 0; j < ys.length; j++) for (let i = 0; i < xs.length; i++) { positions.push(x0 + xs[i], y0 + ys[j], 0); uvs.push(us[i], vs[j]); normals.push(0, 0, -1); }
  const nx = xs.length;
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; indices.push(a, c, b, b, c, d); }
  const vd = new VertexData(); vd.positions = positions; vd.uvs = uvs; vd.normals = normals; vd.indices = indices;
  return vd;
}

/**
 * Options a project passes to World. `spriteMasks`: sprites drawn against a SpriteMask (path → the mask quad's size on the
 * sprite's parent's parent, and whether the sprite shows outside it), rebuilt with Babylon's stencil: the mask quad (no
 * colour, no depth write) marks stencil 1 where it passes the depth test, the sprite draws where the stencil is (not) 1.
 * `billboardSprites`: sprite names that always face the camera (as a node's `billboard` flag).
 */
export interface WorldOptions {
  spriteMasks?: Record<string, { maskSize: number; outside: boolean }>;
  billboardSprites?: string[];
  /** a character the layout places more than once: its file loaded as a template (scene/assets.ts loadRigTemplate), by
   * rig key; each placement after the first is a copy of its own (its own skeleton and clips) */
  rigTemplates?: Map<string, { instantiate(name: string): RigInstance }>;
  /** an object that needs a mesh of its own (Unity's Static with a lightmap: its second UVs are its own, scene/lightmap.ts):
   * never an instance or a thin instance of a shared one */
  ownGeometry?: (n: PlacedNode) => boolean;
  /** the edit mode: sprites can be clicked in the view (the game never picks them: a tap rule under one still fires) */
  pickSprites?: boolean;
}

export interface ThinRef { master: Mesh; index: number }

/** a sprite's flipbook as it plays: its quad, its UVs as made and their bounds, its time in cells, the cell shown */
interface Flip { quad: Mesh; base: Float32Array; box: [number, number, number, number]; def: NonNullable<LayoutNode["flipbook"]>; t: number; shown: number }
/** a value's strings that name `from` or something under it, named under `to` (a copy: the layout's own arrays are the
 * editor's to rebase) */
function rebaseStrings<T>(v: T, from: string, to: string): T {
  if (typeof v === "string") return (v === from ? to : v.startsWith(from + "/") ? to + v.slice(from.length) : v) as T;
  if (Array.isArray(v)) return v.map((x) => rebaseStrings(x, from, to)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rebaseStrings(x, from, to)])) as T;
  return v;
}

export class World {
  readonly nodes = new Map<string, TransformNode>();
  readonly placed: PlacedNode[];
  readonly byPath: Map<string, PlacedNode>;
  readonly thin = new Map<string, ThinRef>();
  readonly meshes = new Map<string, AbstractMesh>();
  readonly masters = new Map<string, Mesh>();
  private builtin = new Map<string, Mesh>();
  /** each master's node scale, which the outline width undoes (the width is local) */
  private outlineScale = new Map<Mesh, number>();
  /** each instanced master's material and placements (the master itself when it is placed alone, or its instances) */
  private masterMat = new Map<Mesh, string>();
  private placements = new Map<Mesh, AbstractMesh[]>();
  /** each outlined master's hull: its geometry pushed out along smoothed normals, one instance per placement */
  private hulls = new Map<Mesh, { hull: Mesh; base: Float32Array; dir: Float32Array; insts: AbstractMesh[]; mat: StandardMaterial }>();
  /** a thin master's hull: it moves its thin instances with the master's (setThinMatrix, scaleThinUnder) */
  private thinHull = new Map<Mesh, Mesh>();

  /** the looks the clips keyed: each object's mesh made its own (an instance swapped for a copy of its master) with its own
   * material, and the values it had before (`resetLooks` puts them back) */
  private looks = new Map<string, { target: LookTarget; mesh: AbstractMesh; shared: Material | null; own: Material | null; ownTex: BaseTexture | null; base: { color: Color3; emission: Color3; alpha: number; visible: boolean; uv: number[] } }>();

  /** an object's look as an animation clip keys it (Unity's renderer and material properties): its mesh on or off, its
   * material's colour, emission and alpha. The first colour, emission or alpha set gives the object its own mesh and
   * material (it leaves its instanced batch). None for an object without its own mesh (thin instances, characters) */
  look(path: string): LookTarget | undefined {
    const had = this.looks.get(path); if (had) return had.target;
    const mesh0 = this.meshes.get(path); if (!mesh0) return undefined;
    // a material's colour: a StandardMaterial's diffuse (the toon ones too), a PBRMaterial's albedo; both have emissive. A
    // sprite's (Materials.sprite, unlit: its image times its emissive colour) is its tint, Unity's SpriteRenderer Color
    const sprite = (m: Material | null) => !!m?.name.startsWith("SPRITE");
    const colorOf = (m: Material | null) => sprite(m) ? (m as { emissiveColor?: Color3 }).emissiveColor : (m as { diffuseColor?: Color3; albedoColor?: Color3 } | null)?.diffuseColor ?? (m as { albedoColor?: Color3 } | null)?.albedoColor;
    const emissionOf = (m: Material | null) => (m as { emissiveColor?: Color3 } | null)?.emissiveColor;
    // the main texture (a StandardMaterial's diffuse, a PBR's albedo): its offset is the `uv` keys'
    const texOf = (m: Material | null) => ((m as { diffuseTexture?: Texture | null } | null)?.diffuseTexture ?? (m as { albedoTexture?: Texture | null } | null)?.albedoTexture ?? null) as Texture | null;
    const m0 = mesh0.material;
    const base = {
      color: colorOf(m0)?.clone() ?? new Color3(1, 1, 1), emission: emissionOf(m0)?.clone() ?? new Color3(0, 0, 0),
      alpha: m0?.alpha ?? 1, visible: mesh0.isVisible, uv: [texOf(m0)?.uOffset ?? 0, texOf(m0)?.vOffset ?? 0],
    };
    const entry = { target: null as unknown as LookTarget, mesh: mesh0, shared: mesh0.material, own: null as Material | null, ownTex: null as BaseTexture | null, base };
    const ownMaterial = (): Material | null => {
      if (entry.own) return entry.own;
      let mesh = entry.mesh;
      // its colour now (its instance colour times the shared one): the own material starts from it
      const now = entry.target ? ([0, 1, 2] as const).map((a) => entry.target.get("color", a)) : null;
      if (mesh instanceof InstancedMesh) {
        // an instance cannot have a material of its own: a copy of its master in its place
        const own = mesh.sourceMesh.clone(`${mesh.name}:look`, mesh.parent, true) as Mesh;
        own.position.copyFrom(mesh.position); own.scaling.copyFrom(mesh.scaling);
        if (mesh.rotationQuaternion) own.rotationQuaternion = mesh.rotationQuaternion.clone(); else own.rotation.copyFrom(mesh.rotation);
        own.metadata = mesh.metadata; own.isPickable = mesh.isPickable; own.receiveShadows = mesh.sourceMesh.receiveShadows;
        own.setEnabled(mesh.isEnabled(false)); own.isVisible = mesh.isVisible;
        this.lighting.addCaster(own);
        const list = this.placements.get(mesh.sourceMesh); if (list) list.splice(list.indexOf(mesh), 1);
        mesh.dispose(); mesh = own; entry.mesh = own; this.meshes.set(path, own);
      }
      const name = this.byPath.get(path)?.mats?.[0], shared = mesh.material;
      if (!shared || !colorOf(shared)) return null;
      // a layout material: a fresh one of its kind (its toon plugin too); any other (a sprite's): a clone
      entry.own = name && shared.name === name ? this.materials.own(name, `${name}@${path}`) : shared.clone(`${shared.name}@${path}`);
      if (!entry.own) return null;
      const oc = colorOf(entry.own); if (oc && now) now.forEach((v, a) => { if (v !== undefined) setCh(oc, a as 0 | 1 | 2, v); });
      mesh.material = entry.own;
      return entry.own;
    };
    const ch = (c: Color3 | Color4, axis: 0 | 1 | 2) => (axis === 0 ? c.r : axis === 1 ? c.g : c.b);
    const setCh = (c: Color3 | Color4, axis: 0 | 1 | 2, v: number) => { if (axis === 0) c.r = v; else if (axis === 1) c.g = v; else c.b = v; };
    // the colour of an instance (one of a master's copies) as its own instance colour, multiplied with the shared
    // material's (Babylon's instancedBuffers.color): it stays in its master's batch, no draw call more; a channel the
    // material has at 0 cannot be raised by a factor: then it gets its own material as the others do
    const tint = (): Color4 | null => {
      const im = entry.mesh; if (!(im instanceof InstancedMesh) || entry.own) return null;
      const src = im.sourceMesh;
      if (!src.instancedBuffers?.color) { src.registerInstancedBuffer("color", 4); src.instancedBuffers.color = new Color4(1, 1, 1, 1); for (const x of src.instances) x.instancedBuffers.color ??= new Color4(1, 1, 1, 1); }
      return (im.instancedBuffers.color ??= new Color4(1, 1, 1, 1)) as Color4;
    };
    entry.target = {
      get: (prop: KeyProp, axis: 0 | 1 | 2) => {
        if (prop === "visible") return entry.mesh.isVisible ? 1 : 0;
        const m = entry.mesh.material; if (!m) return undefined;
        if (prop === "color") {
          const c = colorOf(m); if (!c) return undefined;
          const f = entry.mesh instanceof InstancedMesh ? (entry.mesh.instancedBuffers?.color as Color4 | undefined) : undefined;
          return ch(c, axis) * (f ? ch(f, axis) : 1);
        }
        if (prop === "emission") { const c = emissionOf(m); return c ? ch(c, axis) : undefined; }
        if (prop === "alpha") return m.alpha;
        if (prop === "uv") { const t = texOf(m); return t ? (axis === 0 ? t.uOffset : t.vOffset) : undefined; }
        return undefined;
      },
      set: (prop: KeyProp, axis: 0 | 1 | 2, v: number) => {
        if (prop === "visible") { entry.mesh.isVisible = v >= 0.5; return; }
        const cur = entry.target.get(prop, axis);
        if (cur !== undefined && Math.abs(cur - v) < 1e-6) return; // nothing to change: the mesh stays in its batch
        if (prop === "color") {
          const shared = colorOf(entry.mesh.material), b = shared ? ch(shared, axis) : 0, f = shared && b > 1e-4 ? tint() : null;
          if (f) { setCh(f, axis, v / b); return; }
        }
        const m = ownMaterial(); if (!m) return;
        if (prop === "color") {
          // leaving its batch (emission or alpha keyed too): its instance colour taken into its own material
          const c = colorOf(m); if (c) setCh(c, axis, v);
        }
        else if (prop === "emission") { const c = emissionOf(m); if (c) setCh(c, axis, v); }
        else if (prop === "alpha") m.alpha = Math.max(0, Math.min(1, v));
        else if (prop === "uv") {
          // its own copy of the main texture (the shared one scrolls every object that uses it)
          let t = texOf(m); if (!t) return;
          if (!entry.ownTex) {
            t = t.clone(); entry.ownTex = t;
            const slots = m as unknown as { diffuseTexture?: Texture | null; albedoTexture?: Texture | null };
            if (slots.diffuseTexture) slots.diffuseTexture = t; else slots.albedoTexture = t;
          }
          if (axis === 0) t.uOffset = v; else t.vOffset = v;
        }
      },
      base: (prop: KeyProp, axis: 0 | 1 | 2) => prop === "visible" ? (base.visible ? 1 : 0) : prop === "color" ? ch(base.color, axis) : prop === "emission" ? ch(base.emission, axis) : prop === "alpha" ? base.alpha : prop === "uv" ? base.uv[axis] : undefined,
    };
    this.looks.set(path, entry);
    return entry.target;
  }
  /** edit mode: every look a clip keyed back as it was (its shared material, its renderer on as before); the own meshes
   * stay (they draw the same) */
  resetLooks() {
    for (const [path, e] of this.looks) {
      e.mesh.isVisible = e.base.visible;
      if (e.own) { const name = this.byPath.get(path)?.mats?.[0]; e.mesh.material = name ? this.materials.get(name) : e.shared; e.own.dispose(); }
      e.ownTex?.dispose();
      const f = e.mesh instanceof InstancedMesh ? (e.mesh.instancedBuffers?.color as Color4 | undefined) : undefined;
      if (f) f.set(1, 1, 1, 1);
    }
    this.looks.clear();
  }

  /** the loaded mesh libraries, a model family each (the edit mode's Project panel lists a glb's meshes) */
  get libraries(): ReadonlyMap<string, MeshLibrary> { return this.libs; }

  constructor(
    private scene: Scene,
    readonly layout: Layout,
    private libs: Map<string, MeshLibrary>,
    readonly rigs: Map<string, CharacterRig>,
    private materials: Materials,
    private lighting: Lighting,
    private options: WorldOptions = {},
  ) {
    setSortingLayers(layout.render.sortingLayers); // before anything is put in order (sprites here, particles later)
    for (const g of [0, 1]) scene.setRenderingOrder(g, null, null, this.transparentOrder); // (world-space Canvases whole, far to near)
    const { nodes, byPath } = expandLayout(layout);
    this.placed = nodes;
    this.byPath = byPath;
    this.build();
  }

  /**
   * TCP2's outline pass (arrow, padlock): a dark hull ~3 device px wide at the REF zoom; off when the material has none.
   * The hull is the master's geometry pushed out along normals averaged over every vertex at one position, so a hard edge
   * (where a model splits its vertices) does not open a crack: Babylon's own outline pushes along each vertex's normal and
   * drew a dashed line on the bulldozer. Inverted (winding flipped, front faces culled), unlit, no shadows; one instance
   * per placement, so it batches like the object.
   */
  private applyOutline(master: Mesh, matName: string) {
    // a screen-space outline (`outline.screen`, screenoutline.ts) needs no hull: the material marks its pixels instead
    const o = this.materials.outline(matName), ol = o && !o.screen ? o : null;
    master.renderOutline = false;
    let h = this.hulls.get(master);
    if (!ol) { if (h) { h.hull.setEnabled(false); for (const i of h.insts) i.setEnabled(false); outerOnly(master.material, h.mat, false); } return; }
    if (!h) {
      const built = this.makeHull(master);
      if (!built) return;
      h = built;
      this.hulls.set(master, h);
    }
    h.mat.emissiveColor = new Color3(...(ol.color ?? [0, 0, 0]) as [number, number, number]);
    outerOnly(master.material, h.mat, !!ol.outer);
    const w = 0.06 * ol.width / (this.outlineScale.get(master) ?? 1);
    const p = new Float32Array(h.base.length);
    for (let i = 0; i < p.length; i++) p[i] = h.base[i] + h.dir[i] * w;
    h.hull.updateVerticesData(VertexBuffer.PositionKind, p);
    h.hull.refreshBoundingInfo();
    if (h.hull.thinInstanceCount > 0) h.hull.thinInstanceRefreshBoundingInfo(false);
    const alone = h.insts.length === 0; // the master is placed itself: the hull is its child
    h.hull.setEnabled(alone);
    for (const i of h.insts) i.setEnabled(true);
  }

  private makeHull(master: Mesh) {
    const pos = master.getVerticesData(VertexBuffer.PositionKind), nor = master.getVerticesData(VertexBuffer.NormalKind), idx = master.getIndices();
    if (!pos || !nor || !idx) return null;
    const key = (i: number) => `${Math.round(pos[3 * i] * 1e4)}_${Math.round(pos[3 * i + 1] * 1e4)}_${Math.round(pos[3 * i + 2] * 1e4)}`;
    const sums = new Map<string, number[]>();
    const n = pos.length / 3;
    for (let i = 0; i < n; i++) { const k = key(i), s = sums.get(k) ?? sums.set(k, [0, 0, 0]).get(k)!; s[0] += nor[3 * i]; s[1] += nor[3 * i + 1]; s[2] += nor[3 * i + 2]; }
    const dir = new Float32Array(pos.length);
    for (let i = 0; i < n; i++) { const s = sums.get(key(i))!, l = Math.hypot(s[0], s[1], s[2]) || 1; dir[3 * i] = s[0] / l; dir[3 * i + 1] = s[1] / l; dir[3 * i + 2] = s[2] / l; }
    const flipped = Uint32Array.from(idx as ArrayLike<number>);
    for (let i = 0; i + 2 < flipped.length; i += 3) { const t = flipped[i + 1]; flipped[i + 1] = flipped[i + 2]; flipped[i + 2] = t; }
    const hull = new Mesh(master.name + ":outline", this.scene);
    const vd = new VertexData(); vd.positions = Float32Array.from(pos); vd.indices = flipped; vd.normals = Float32Array.from(nor);
    vd.applyToMesh(hull, true);
    const mat = new StandardMaterial("outline:" + master.name, this.scene);
    mat.disableLighting = true; mat.backFaceCulling = true; mat.cullBackFaces = false; mat.specularColor = Color3.Black();
    hull.material = mat; hull.isPickable = false; hull.receiveShadows = false;
    hull.renderingGroupId = master.renderingGroupId;
    const places = this.placements.get(master) ?? [];
    const insts: AbstractMesh[] = [];
    // a thin master (6+ static placements in the game; the edit mode has none, so the outline showed there and not in the
    // game, E-14): the hull draws the same thin instances, one more draw for the whole group
    if (master.thinInstanceCount > 0) {
      const mats = master.thinInstanceGetWorldMatrices(), buf = new Float32Array(16 * mats.length);
      mats.forEach((m, i) => m.copyToArray(buf, i * 16));
      hull.parent = master; hull.thinInstanceSetBuffer("matrix", buf, 16, false);
      this.thinHull.set(master, hull);
    } else if (places.length === 1 && places[0] === master) hull.parent = master;
    else {
      hull.isVisible = false; // the template: its instances draw, one per placement
      for (const p of places) { const i = hull.createInstance(p.name + ":outline"); i.parent = p; i.isPickable = false; insts.push(i); }
    }
    return { hull, base: Float32Array.from(pos), dir, insts, mat };
  }

  /** an outlined master (its hull follows it: static merging leaves it alone) */
  hasOutline(master: Mesh) { const h = this.hulls.get(master); return !!h && (h.hull.isEnabled() || h.insts.some((i) => i.isEnabled())); }

  /** edit mode: a material's outline changed (turned on or off, its width or colour): apply it to the meshes that use it */
  refreshOutlines(matName: string) {
    for (const master of this.masters.values()) if (master.material?.name === matName) this.applyOutline(master, matName);
  }

  /** edit mode: a material's Rendering Mode or Render Queue changed: draw its meshes in the new transparent order now (it was
   * only set when the world was built); a mesh that turns opaque goes back to Babylon's default order */
  refreshAlphaOrder(matName: string) {
    const q = this.materials.alphaOrder(matName);
    for (const m of this.scene.meshes) {
      if (m.material?.name !== matName || m.getClassName() === "InstancedMesh") continue;
      if (q !== undefined) { m.alphaIndex = q; this.ordered.add(m); }
      else if (this.ordered.delete(m)) m.alphaIndex = Number.MAX_VALUE;
    }
  }
  /** edit mode: Cast Shadows changed on an object: its own mesh (not its children's) in or out of the shadow map */
  setCasting(path: string, on: boolean) {
    const m = this.meshes.get(path); if (!m) return; // (the mesh it was put in the shadow map as: placeInstance)
    if (on) this.lighting.addCaster(m); else this.lighting.removeCaster(m);
  }
  /** the meshes this edit mode gave a transparent order (so turning one opaque resets only those) */
  private ordered = new Set<AbstractMesh>();

  private build() {
    // 1. group mesh placements by (fbx, mesh, material) to decide thin-instancing
    const groups = new Map<string, PlacedNode[]>();
    // mirrored placements (negative determinant) need their own master with flipped faces: Babylon
    // culls an instanced batch by the master's orientation, not per instance
    // the gameplay components' objects (D-177) are never thin: an object with components or under one (a block that
    // wobbles and goes, a pad), or one a component names (what a pad opens, a turret's barrel), keeps its own node
    const named = new Set<string>();
    const strings = (v: unknown) => { if (typeof v === "string") named.add(v); else if (Array.isArray(v)) v.forEach(strings); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (k !== "type") strings(x); };
    // (a component that moves, hides or shows its object: Money, End Card, Events… on Map leave Map's ground thin)
    const ACTS = new Set(["PlayerController", "UnlockPad", "Stack", "ItemSource", "SellPoint", "GuideArrow", "Mineable", "Counter", "MoneyPile", "Health", "Turret", "Helper",
      "PositionConstraint", "RotationConstraint", "ScaleConstraint", "ParentConstraint", "AimConstraint", "LookAtConstraint"]);
    for (const n of this.placed) if (n.components?.length) { if (n.components.some((c) => ACTS.has(c.type))) named.add(n.path); strings(n.components); }
    const fixed = (n: PlacedNode) => { for (let x: PlacedNode | null = n; x; x = x.parentNode) if (named.has(x.path)) return true; return false; };
    const keyOf = (n: PlacedNode) => `${n.fbx}|${n.mesh}|${matsKey(n.mats)}|${n.layer ?? 0}|${n.noReceive ? "nr" : ""}${n.world.determinant() < 0 ? "|m" : ""}${fixed(n) ? "|c" : ""}${this.options.ownGeometry?.(n) ? `|own:${n.path}` : ""}`;
    for (const n of this.placed) {
      if (!n.mesh || n.skinned || n.rendererOff) continue;
      if (n.path.includes("/Armature")) continue;
      (groups.get(keyOf(n)) ?? groups.set(keyOf(n), []).get(keyOf(n))!).push(n);
    }
    const thinKeys = new Set([...groups.entries()].filter(([k, v]) => !k.endsWith("|c") && v.filter((n) => n.activeInHierarchy && !n.animator).length >= THIN_MIN).map(([k]) => k));

    // 2. TransformNodes for every node that is not a thin-instanced leaf or a bone
    for (const n of this.placed) {
      if (n.path.includes("/Armature")) continue;
      const isThinLeaf = n.mesh && !n.skinned && thinKeys.has(keyOf(n)) && n.activeInHierarchy && n.children.length === 0;
      if (isThinLeaf) continue;
      const t = new TransformNode(n.path.split("/").pop()!, this.scene);
      t.position.set(...n.pos);
      t.rotationQuaternion = new Quaternion(...n.rot);
      t.scaling.set(...n.scl);
      t.parent = n.parent ? this.nodes.get(n.parent) ?? null : null;
      if (n.active === false) t.setEnabled(false);
      t.metadata = { path: n.path, layer: n.layer ?? 0 };
      this.nodes.set(n.path, t);
    }

    // 3. placements
    for (const [key, list] of groups) if (!thinKeys.has(key)) for (const n of list) { const k = this.masterKey(n); this.masterUses.set(k, (this.masterUses.get(k) ?? 0) + 1); }
    for (const [key, list] of groups) {
      if (thinKeys.has(key)) this.placeThin(key, list);
      else for (const n of list) this.placeInstance(n, list.length === 1);
    }
    // the TCP2 outlines, now that every placement of an outlined master exists
    for (const [master, mat] of this.masterMat) this.applyOutline(master, mat);
    // 4. sprites, characters
    for (const n of this.placed) {
      if (n.sprite) this.placeSprite(n);
      if (n.spriteMask) this.placeSpriteMask(n);
      if (n.text) this.placeText(n);
      if (n.skinned) this.placeCharacter(n);
    }
    console.log(`[world] nodes ${this.nodes.size}, thin groups ${thinKeys.size} (${[...thinKeys].reduce((a, k) => a + groups.get(k)!.length, 0)} placements), instances ${this.meshes.size}`);
  }

  /** edit mode: a node the editor added to the layout, built at once (its TransformNode, its mesh as a copy of a master,
   * a new master's outline), so a placement needs no reload; null for what this cannot build (a character already placed,
   * a path already there, a prefab that is not in the layout or holds a character). A prefab instance is opened as the
   * page opens it (expandLayout: its parts, the variant chain's and the instance's overrides), under its parent. Its parent
   * must be placed already (parents first) */
  /** whether addLive can build it: not there yet; a character only while its rig is unplaced; a prefab instance whose
   * prefab opens and holds no character */
  canAddLive(src: LayoutNode): boolean {
    if (this.byPath.has(src.path)) return false;
    if (src.prefab) return this.prefabLive(src.prefab, new Set());
    if (src.skinned) { const r = this.rigs.get(src.rig ?? src.mesh ?? ""); return !!r && !this.rigPlaced.get(r)?.size; }
    return true;
  }
  /** a prefab (and the prefabs inside it) the World can open live: in the layout, no character in it (a rig is one per
   * scene: the reload places it) */
  private prefabLive(id: string, seen: Set<string>): boolean {
    const r = resolvePrefab(this.layout, id);
    if (!r || seen.has(r.base)) return false;
    seen.add(r.base);
    return r.list.every((p) => !p.skinned && !p.rig && (!p.prefab || this.prefabLive(p.prefab, new Set(seen))));
  }
  addLive(src: LayoutNode): PlacedNode | null {
    if (!this.canAddLive(src)) return null;
    const parentNode = src.parent ? this.byPath.get(src.parent) ?? null : null;
    if (src.parent && !parentNode) return null;
    // the node (a prefab instance with its parts) as the page opens it, at the top level of a layout of its own; then
    // hung under its parent: world matrices, depth and active state through the parent
    const opened = src.prefab ? expandLayout({ ...this.layout, nodes: [{ ...src, parent: null }] }).nodes : null;
    const list: PlacedNode[] = opened ?? [{ ...src, local: Matrix.Compose(new Vector3(...src.scl), new Quaternion(...src.rot), new Vector3(...src.pos)), world: Matrix.Identity(), activeInHierarchy: true, depth: 0, children: [], parentNode: null }];
    const root = list[0];
    root.source = src; root.parent = src.parent; root.parentNode = parentNode;
    const hang = (n: PlacedNode) => {
      const up = n.parentNode;
      n.world = up ? n.local.multiply(up.world) : n.local.clone();
      n.depth = up ? up.depth + 1 : 0;
      n.activeInHierarchy = n.active !== false && (up ? up.activeInHierarchy : true);
      for (const c of n.children) hang(c);
    };
    hang(root);
    parentNode?.children.push(root);
    for (const n of list) { this.byPath.set(n.path, n); this.placed.push(n); }
    for (const n of list) this.buildLive(n);
    return root;
  }
  /** a placed node's scene objects built (addLive): its TransformNode under its parent's, its mesh, sprite, text or character */
  private buildLive(n: PlacedNode) {
    const t = new TransformNode(n.path.split("/").pop()!, this.scene);
    t.position.set(...n.pos); t.rotationQuaternion = new Quaternion(...n.rot); t.scaling.set(...n.scl);
    t.parent = n.parent ? this.nodes.get(n.parent) ?? null : null;
    if (n.active === false) t.setEnabled(false);
    t.metadata = { path: n.path, layer: n.layer ?? 0 };
    this.nodes.set(n.path, t);
    if (n.skinned) this.placeCharacter(n);
    else if (n.sprite || n.spriteMask) { if (n.sprite) this.placeSprite(n); if (n.spriteMask) this.placeSpriteMask(n); }
    else if (n.mesh && !n.rendererOff) {
      const had = new Set(this.masterMat.keys());
      this.placeInstance(n, false);
      for (const [master, mat] of this.masterMat) if (!had.has(master)) this.applyOutline(master, mat); // a new master's hull
    }
    if (n.text) this.placeText(n);
  }
  /** the objects with this tag (Unity's GameObject.FindGameObjectsWithTag), in the layout's order */
  byTag(tag: string): PlacedNode[] { return this.placed.filter((n) => n.tag === tag); }
  /** edit mode: a node's own mesh changed (the editor's Replace Asset): its drawn copy taken away and the new mesh placed
   * with its materials, the node, its children and its place kept; false when it cannot (no such mesh loaded, a character,
   * a prefab instance) */
  swapMesh(path: string, mesh: string, fbx: string | undefined, mats?: string[]): boolean {
    const n = this.byPath.get(path);
    if (!n || n.skinned || n.prefab || n.sprite) return false;
    if (fbx !== "builtin" && ![...this.libs.values()].some((l) => l.meshes.has(mesh) && l.family !== "fx")) return false;
    const old = this.meshes.get(path);
    if (old) {
      for (const [master, list] of this.placements) { const i = list.indexOf(old); if (i >= 0) list.splice(i, 1); if (master === old) this.placements.delete(master); }
      for (const [k, m] of this.masters) if (m === old) { this.masters.delete(k); this.masterMat.delete(m); this.outlineScale.delete(m); this.ordered.delete(m); }
      old.dispose();
      this.meshes.delete(path);
    }
    n.mesh = mesh; n.fbx = fbx; if (mats) n.mats = mats;
    if (n.rendererOff) return true; // its Mesh Renderer is off: nothing drawn, as before
    const had = new Set(this.masterMat.keys());
    this.placeInstance(n, false);
    for (const [master, mat] of this.masterMat) if (!had.has(master)) this.applyOutline(master, mat);
    return this.meshes.has(path);
  }
  /** edit mode: a placed node moved under another (or to the top level), keeping where it is in the world, so a
   * reparent needs no reload. The layout entries are the editor's to fix (serialize.moveNode does that); this brings the
   * World in line: the paths of it and everything under it, its parent, its matrices and depth, and the Babylon node's
   * parent. False when a path is not placed, or the new parent is inside it */
  moveLive(from: string, to: string, parent: string | null): boolean {
    const n = this.byPath.get(from), t = this.nodes.get(from);
    if (!n || !t) return false;
    if (parent && (parent === from || parent.startsWith(from + "/"))) return false;
    const parentNode = parent ? this.byPath.get(parent) ?? null : null;
    if (parent && !parentNode) return false;
    const under = this.placed.filter((x) => x.path === from || x.path.startsWith(from + "/"));
    // the Babylon node keeps its place in the world (Unity's drag in the hierarchy)
    const pt = parent ? this.nodes.get(parent) ?? null : null;
    // (a rename keeps the parent: the node's values stay as they are, not read back through its world matrix)
    if (t.parent !== pt) t.setParent(pt, true);
    // the paths of it and everything under it
    for (const x of under) {
      const was = x.path, now = was === from ? to : to + was.slice(from.length);
      if (was === now) continue;
      this.byPath.delete(was); this.byPath.set(now, x);
      const node = this.nodes.get(was); if (node) { this.nodes.delete(was); this.nodes.set(now, node); if (node.metadata) (node.metadata as { path: string }).path = now; }
      const mesh = this.meshes.get(was); if (mesh !== undefined) { this.meshes.delete(was); this.meshes.set(now, mesh); }
      // its Text's plane too (2026-11-30 (review): left under the old path, the next edit of the words drew a second plane)
      const text = this.texts.get(was); if (text) { this.texts.delete(was); this.texts.set(now, text); }
      const clips = this.characterClips.get(was); if (clips) { this.characterClips.delete(was); this.characterClips.set(now, clips); }
      for (const [, b] of [...this.bones]) if (b.character === was) b.character = now;
      // the other tables by path (2026-12-06: a rename built live, a game trial's finding): a part's own look, a
      // Sprite Mask's quads, a flipbook, a thin placement
      for (const m of [this.looks, this.maskMeshes, this.flips, this.thin] as Map<string, unknown>[]) { const v = m.get(was); if (v !== undefined) { m.delete(was); m.set(now, v); } }
      x.path = now;
      if (x !== n && x.parent) x.parent = to + x.parent.slice(from.length);
      // a prefab's part names its instance's root; the components the page opened name objects by whole paths (a pad's
      // Opens inside its prefab): those under it follow, as the layout's own references do (the editor's rebaseRefs)
      if (x.instanceRoot && (x.instanceRoot === from || x.instanceRoot.startsWith(from + "/"))) x.instanceRoot = to + x.instanceRoot.slice(from.length);
      for (const k of ["components", "prefabComps"] as const) if (x[k] && x[k] !== x.source?.components) x[k] = rebaseStrings(x[k], from, to);
    }
    this.partsCache.clear();
    // the Babylon node carries the object's name (the Inspector's debug layer, a pick's name)
    if (from.split("/").pop() !== to.split("/").pop()) { t.name = to.split("/").pop()!; const m = this.meshes.get(to); if (m && m.parent === t) m.name = t.name; }
    n.parentNode?.children.splice(n.parentNode.children.indexOf(n), 1);
    n.parent = parent; n.parentNode = parentNode; parentNode?.children.push(n);
    // its own local and world matrices from the Babylon node, then the subtree's
    const fix = (x: PlacedNode) => {
      const node = this.nodes.get(x.path); if (!node) return;
      node.computeWorldMatrix(true);
      x.local = Matrix.Compose(node.scaling.clone(), node.rotationQuaternion?.clone() ?? Quaternion.FromEulerAngles(node.rotation.x, node.rotation.y, node.rotation.z), node.position.clone());
      x.world = node.getWorldMatrix().clone();
      x.pos = [node.position.x, node.position.y, node.position.z];
      const q = node.rotationQuaternion ?? Quaternion.FromEulerAngles(node.rotation.x, node.rotation.y, node.rotation.z);
      x.rot = [q.x, q.y, q.z, q.w]; x.scl = [node.scaling.x, node.scaling.y, node.scaling.z];
      x.depth = x.parentNode ? x.parentNode.depth + 1 : 0;
      x.activeInHierarchy = x.active !== false && (x.parentNode ? x.parentNode.activeInHierarchy : true);
      for (const c of x.children) fix(c);
    };
    fix(n);
    return true;
  }
  /** edit mode: a node added live taken away again (its descendants too): its TransformNode and meshes, its entries */
  removeLive(path: string) {
    const gone = this.placed.filter((x) => x.path === path || x.path.startsWith(path + "/"));
    const t = this.nodes.get(path);
    // a character's rig is the World's (placed again later): taken out from under the node before it goes
    for (const x of gone) if (x.skinned) {
      const r = this.rigs.get(x.rig ?? x.mesh ?? ""), byParent = r && this.rigPlaced.get(r), list = byParent?.get(x.parent ?? "");
      const at = list?.find((pl) => pl.parts.has(x.path));
      this.characterClips.delete(x.path);
      if (!r || !byParent || !list || !at) continue;
      at.parts.delete(x.path);
      // once none of its character's objects is left: the rig itself taken back (placed again later), a copy disposed
      if ([...at.parts.keys()].some((q) => !gone.some((o) => o.path === q))) continue;
      if (at.self) { r.root.parent = null; r.root.setEnabled(false); } else at.dispose?.();
      list.splice(list.indexOf(at), 1);
      if (!list.length) byParent.delete(x.parent ?? "");
    }
    // its bones go with it
    for (const x of [...gone]) if (x.skinned) for (const [bp, b] of this.bones) if (b.character === x.path) { this.bones.delete(bp); const pn = this.byPath.get(bp); if (pn?.bone && !gone.includes(pn)) gone.push(pn); }
    // a Text's texture and material go with it (2026-11-30 (review): the node's dispose below keeps materials, so each undone
    // Create Text left its DynamicTexture and its entry behind)
    for (const x of gone) { const tp = this.texts.get(x.path); if (tp) { tp.mesh.material?.dispose(true, true); this.texts.delete(x.path); } }
    // a Sprite Mask's quads, a flipbook, a part's own look go with it (its material too)
    for (const x of gone) {
      for (const q of this.maskMeshes.get(x.path) ?? []) q.dispose(false, false);
      this.maskMeshes.delete(x.path); this.flips.delete(x.path);
      const lk = this.looks.get(x.path); if (lk) { lk.own?.dispose(); this.looks.delete(x.path); }
    }
    for (const x of gone) { this.meshes.delete(x.path); this.nodes.delete(x.path); this.byPath.delete(x.path); x.parentNode?.children.splice(x.parentNode.children.indexOf(x), 1); }
    for (const x of gone) { const i = this.placed.indexOf(x); if (i >= 0) this.placed.splice(i, 1); }
    for (const list of this.placements.values()) for (let i = list.length - 1; i >= 0; i--) if (list[i].isDisposed() || gone.some((x) => list[i].metadata?.path === x.path)) list.splice(i, 1);
    t?.dispose(false, false);
    // a mesh drawn once is its master itself (placeInstance): gone with the node, so the master is no one's now; the next
    // placement of that mesh makes a new one (2026-12-06: a delete built live)
    for (const [k, m] of [...this.masters]) if (m.isDisposed()) { this.masters.delete(k); this.masterMat.delete(m); this.outlineScale.delete(m); this.ordered.delete(m); this.placements.delete(m); }
  }

  /** one MultiMaterial per list of names (World.materialFor) */
  private multis = new Map<string, MultiMaterial>();
  /**
   * The material a placed mesh is drawn with: its first (mats[0]); a mesh of several sub-meshes (a model's material slots,
   * Unity's sub-meshes: a machine's body and its glass) named several: sub-mesh i with mats[i], as Unity's renderer (one
   * MultiMaterial per list, its materials the shared ones, so a change in the Material tab shows on it). A sub-mesh past the
   * list is not drawn, as Unity's; a mesh named one material draws every sub-mesh with it (as before)
   */
  materialFor(mats: string[] | undefined, mesh: Mesh): Material | null {
    const first = mats?.[0] ?? "", subs = mesh.subMeshes?.length ?? 0;
    if (subs < 2 || !mats || mats.length < 2) return this.materials.get(first);
    // (a sub-mesh without a name gets none: Babylon draws a sub-mesh of a null material not at all; past the list it would
    // draw the scene's default grey)
    const names = Array.from({ length: subs }, (_, i) => mats[i] ?? ""), key = names.join("+");
    let mm = this.multis.get(key);
    if (!mm) { mm = new MultiMaterial(`multi:${key}`, this.scene); mm.subMaterials = names.map((x) => (x ? this.materials.get(x) : null)); this.multis.set(key, mm); }
    return mm;
  }

  private source(n: PlacedNode): Mesh | null {
    if (n.fbx === "builtin") return this.builtinMesh(n.mesh!);
    // the node's own model first: two files can hold a mesh of one name (a hedge "Bush" and a bush "Bush" in a vegetation
    // file; two machines' "SubTable"), and the first library that has the name drew the other file's mesh
    const own = n.fbx ? [...this.libs.values()].find((l) => l.family === n.fbx && l.meshes.has(n.mesh!)) : undefined;
    const lib = own ?? [...this.libs.values()].find((l) => l.meshes.has(n.mesh!) && (l.family !== "fx"));
    const m = lib?.meshes.get(n.mesh!) ?? null;
    if (!m) console.warn("[world] no mesh", n.mesh, "for", n.path);
    return m;
  }

  private builtinMesh(name: string): Mesh {
    let m = this.builtin.get(name);
    if (m) return m;
    // ProBuilder's shapes, made from the numbers in their name (scene/shapes.ts: `Stairs(w=2,h=1,d=3,n=5)`)
    const shape = shapeMesh(name, this.scene);
    if (shape) { shape.setEnabled(false); shape.isVisible = false; this.builtin.set(name, shape); return shape; }
    // Unity's built-in meshes and sizes: Cube 1 u, Plane 10 × 10 u, Sphere 1 u across, Cylinder and Capsule 2 u tall, 1 u across
    m = name === "Plane" ? CreateGround("Plane", { width: 10, height: 10, subdivisions: 1 }, this.scene)
      : name === "Sphere" ? CreateSphere("Sphere", { diameter: 1, segments: 12 }, this.scene)
      : name === "Cylinder" ? CreateCylinder("Cylinder", { height: 2, diameter: 1, tessellation: 20 }, this.scene)
      : name === "Capsule" ? CreateCapsule("Capsule", { height: 2, radius: 0.5, tessellation: 16, capSubdivisions: 6 }, this.scene)
      : CreateBox("Cube", { size: 1 }, this.scene);
    if (name === "Cube") {
      // Unity's cube maps its top and bottom faces u along x, v along z; Babylon's box is turned 90° there,
      // which ran the road texture's edge lines across the road instead of along it
      const pos = m.getVerticesData(VertexBuffer.PositionKind)!, nrm = m.getVerticesData(VertexBuffer.NormalKind)!, uv = m.getVerticesData(VertexBuffer.UVKind)!;
      for (let i = 0; i < uv.length / 2; i++) if (Math.abs(nrm[i * 3 + 1]) > 0.5) { uv[i * 2] = pos[i * 3] + 0.5; uv[i * 2 + 1] = pos[i * 3 + 2] + 0.5; }
      m.setVerticesData(VertexBuffer.UVKind, uv);
    }
    m.setEnabled(false); m.isVisible = false;
    this.builtin.set(name, m);
    return m;
  }

  /** one master per (mesh, material) with every placement as a thin instance; no scene nodes for the leaves */
  private placeThin(key: string, list: PlacedNode[]) {
    const first = list[0];
    const src = this.source(first);
    if (!src) return;
    const master = src.clone(key, null, true);
    master.makeGeometryUnique(); // instance buffers live on the Geometry: masters must not share one
    if (key.endsWith("|m")) master.flipFaces(true);
    master.setEnabled(true); master.isVisible = true;
    master.material = this.materialFor(first.mats, master);
    { const q = this.materials.alphaOrder(first.mats![0]); if (q !== undefined) { master.alphaIndex = q; this.ordered.add(master); } }
    master.receiveShadows = !first.noReceive && this.materials.receivesShadows(first.mats![0]);
    if ((first.layer ?? 0) === UI_LAYER) master.renderingGroupId = 1;
    const active = list.filter((n) => n.activeInHierarchy);
    const buf = new Float32Array(16 * active.length);
    active.forEach((n, i) => { n.world.copyToArray(buf, i * 16); this.thin.set(n.path, { master, index: i }); });
    master.thinInstanceSetBuffer("matrix", buf, 16, false);
    master.thinInstanceRefreshBoundingInfo(false);
    // its outline (applied with the others after every placement exists): the width undoes the first placement's scale,
    // as for an instanced master
    const sc = new Vector3(); first.world.decompose(sc);
    this.outlineScale.set(master, Math.max(sc.x, sc.y, sc.z));
    this.masterMat.set(master, first.mats![0]);
    if (!first.noCast) this.lighting.addCaster(master);
    this.masters.set(key, master);
    // inactive placements of a thin group still get a normal instance so they can be enabled later
    for (const n of list) if (!n.activeInHierarchy) this.placeInstance(n);
  }

  /**
   * A placement under its node. Repeated meshes are instances of one master; a mesh placed once is the master itself:
   * Babylon refills and uploads an instance buffer per master in every pass (shadow map + main), and 52 single-use
   * masters did that for nothing (≈ 15 % of the frame's CPU on the Galaxy S21+).
   */
  /** the master a placement is an instance of (its model, materials, layer, shadows, mirroring) */
  private masterKey(n: PlacedNode) {
    const mirrored = n.world.determinant() < 0;
    return `${n.fbx}|${n.mesh}|${matsKey(n.mats)}|${n.layer ?? 0}|${n.noReceive ? "nr" : ""}${mirrored ? "|m" : ""}${this.options.ownGeometry?.(n) ? `|own:${n.path}` : ""}|i`;
  }
  /** how many placements share each master (filled before the placements: a master placed once is the mesh itself) */
  private masterUses = new Map<string, number>();
  private placeInstance(n: PlacedNode, single = false) {
    const src = this.source(n);
    if (!src) return;
    const matName = n.mats?.[0] ?? "";
    const mirrored = n.world.determinant() < 0;
    const mkey = this.masterKey(n);
    // (one placement in its group but not alone on its master: an object with components and a plain copy of the same
    // model are two groups and one master; the second took the master itself from the first, found 2026-12-11: a garden
    // toy vanished once an inactive copy of it was added)
    if (single && ((this.masterUses.get(mkey) ?? 0) > 1 || this.masters.has(mkey))) single = false;
    let master = this.masters.get(mkey);
    if (!master) {
      master = src.clone(mkey, null, true);
      master.makeGeometryUnique();
      if (mirrored) master.flipFaces(true);
      master.setEnabled(false); master.isVisible = false;
      master.material = this.materialFor(n.mats, master);
      { const q = this.materials.alphaOrder(matName); if (q !== undefined) { master.alphaIndex = q; this.ordered.add(master); } }
      const sc = new Vector3(); n.world.decompose(sc);
      this.outlineScale.set(master, Math.max(sc.x, sc.y, sc.z));
      this.masterMat.set(master, matName);
      this.masters.set(mkey, master);
    }
    // (a mirrored master stays instanced: its faces are pre-flipped for the instanced path, and a plain mesh with a
    // mirrored world matrix would be flipped a second time by Babylon)
    if (mirrored) single = false;
    const inst: AbstractMesh = single ? master : master.createInstance(n.path.split("/").pop()!);
    if (single) { master.name = n.path.split("/").pop()!; master.setEnabled(true); master.isVisible = true; }
    inst.parent = this.nodes.get(n.path) ?? null;
    master.receiveShadows = !n.noReceive && this.materials.receivesShadows(n.mats?.[0] ?? "");
    if (!n.noCast) this.lighting.addCaster(inst);
    if ((n.layer ?? 0) === UI_LAYER) master.renderingGroupId = 1;
    inst.metadata = { path: n.path };
    this.meshes.set(n.path, inst);
    (this.placements.get(master) ?? this.placements.set(master, []).get(master)!).push(inst);
  }

  /** a Sorting Layer's place against "Default" (an earlier one below 0); an unknown name is Default's */
  layerRank(name: string | undefined): number { return layerRank(name); }
  /** Unity's Sorting Group: the nearest object above (or this one) with one, its layer and order */
  private sortGroupOf(n: PlacedNode): { path: string; layer?: string; order?: number } | null {
    for (let p: PlacedNode | undefined = n; p; p = p.parent ? this.byPath.get(p.parent) : undefined) {
      const g = (p.source?.components ?? p.components ?? []).find((c) => c.type === "SortingGroup") as { sortingLayer?: string; order?: number } | undefined;
      if (g) return { path: p.path, layer: g.sortingLayer, order: g.order };
    }
    return null;
  }
  /** a UI Image's Canvas (the importer marks none): the top of the run of objects above it that hold UI only (Images,
   * Texts, empty objects: a Panel, the Canvas itself), as Unity draws a whole Canvas in its hierarchy's order (a Panel's
   * icons over the Canvas's backgrounds before it); the parent that draws a model, a Sprite Renderer or particles is
   * not part of it (the pet the Canvas rides on). Worked out once a frame per object */
  private canvasCache = new Map<string, string>();
  private canvasAt = { frame: -1, placed: -1 };
  private canvasRoot(n: PlacedNode): string {
    const frame = this.scene.getFrameId();
    if (frame !== this.canvasAt.frame || this.placed.length !== this.canvasAt.placed) { this.canvasCache.clear(); this.canvasAt = { frame, placed: this.placed.length }; }
    const had = this.canvasCache.get(n.parent!); if (had) return had;
    const drawsOther = (x: PlacedNode) => !!(x.mesh || x.skinned || x.particles || (x.sprite && !x.uiImage));
    const uiOnly = (p: PlacedNode) => !drawsOther(p) && !this.placed.some((x) => x.path.startsWith(p.path + "/") && drawsOther(x));
    let root = n.parent!;
    for (let p = this.byPath.get(n.parent!); p && uiOnly(p); p = p.parent ? this.byPath.get(p.parent) : undefined) root = p.path;
    this.canvasCache.set(n.parent!, root);
    return root;
  }
  /** a sprite's (or a text's) place in the transparent order: its Sorting Layer and Order in Layer, or, under a Sorting
   * Group, the group's place among everything else, its parts after it in their own layers' and orders' order (each one
   * a step past the group's, within the group's own Order in Layer) */
  /** a UI image's material with its alpha test (one per material; a mask's copy, its own already, set as it is) */
  private uiCuts = new Map<StandardMaterial, StandardMaterial>();
  private uiCut(m: StandardMaterial, own: boolean): StandardMaterial {
    const set = (x: StandardMaterial) => { x.transparencyMode = Material.MATERIAL_ALPHATESTANDBLEND; x.alphaCutOff = 0.55; return x; };
    if (own) return set(m);
    let c = this.uiCuts.get(m);
    if (!c) { c = set(m.clone("UI-cut:" + m.name) as StandardMaterial); this.uiCuts.set(m, c); }
    return c;
  }
  spriteSort(n: PlacedNode): number {
    // a UI Image: the whole Canvas in one place, the Default layer's order 0 or its Sorting Group's; within that place
    // Canvases far to near and each Canvas's Images in its hierarchy's order (canvasSlot, World.transparentOrder)
    if (n.uiImage && n.parent) {
      const g = this.sortGroupOf(n);
      return (g ? spriteQueue(g.order, this.layerRank(g.layer)) : spriteQueue(n.order, this.layerRank(n.sortingLayer))) + 1;
    }
    const g = this.sortGroupOf(n);
    if (!g) return spriteQueue(n.order, this.layerRank(n.sortingLayer));
    const at = Math.max(0, this.groupParts(g.path).indexOf(n.path));
    return spriteQueue(g.order, this.layerRank(g.layer)) + 1 + Math.min(at, 9998);
  }
  /** a UI Image's Canvas and its place in it: over the Images before it under its Canvas (the nearest object above it
   * that is not an Image), in the hierarchy's order, as Unity draws a Canvas */
  private canvasSlot(n: PlacedNode): { root: string; at: number } {
    const root = this.canvasRoot(n), under = (x: PlacedNode) => x.path.startsWith(root + "/");
    return { root, at: Math.max(0, this.placed.filter((x) => x.uiImage && x.sprite && under(x)).indexOf(n)) };
  }
  /** the UI Images' quads with their Canvas and place (World.transparentOrder) */
  private uiSlots = new WeakMap<AbstractMesh, { root: string; at: number }>();
  private putUiSlot(m: AbstractMesh, n: PlacedNode) {
    if (n.uiImage && n.sprite && n.parent) this.uiSlots.set(m, this.canvasSlot(n)); else this.uiSlots.delete(m);
  }
  /** Unity's order for world-space Canvases (2026-12-09: two pets' order bubbles side by side drew the far one's icons
   * over the near one's background, every Canvas's backgrounds first, then every Canvas's icons): Babylon's
   * transparent order (the alphaIndex, then far to near) with a Canvas's Images all at their Canvas's distance, so one
   * whole Canvas draws before a nearer one, and within one Canvas in its hierarchy's order */
  private rootFar = new Map<string, number>();
  private rootFarAt = -1;
  private transparentOrder = (a: SubMesh, b: SubMesh): number => {
    if (a._alphaIndex !== b._alphaIndex) return a._alphaIndex - b._alphaIndex;
    const sa = this.uiSlots.get(a.getMesh()), sb = this.uiSlots.get(b.getMesh());
    if (sa && sb && sa.root === sb.root) return sa.at - sb.at;
    const da = sa ? this.canvasFar(sa.root, a) : a._distanceToCamera, db = sb ? this.canvasFar(sb.root, b) : b._distanceToCamera;
    return db - da;
  };
  private canvasFar(root: string, sm: SubMesh): number {
    const frame = this.scene.getFrameId();
    if (frame !== this.rootFarAt) { this.rootFar.clear(); this.rootFarAt = frame; }
    let d = this.rootFar.get(root);
    if (d === undefined) {
      const t = this.nodes.get(root), cam = this.scene.activeCamera;
      d = t && cam ? Vector3.Distance(t.getAbsolutePosition(), cam.globalPosition) : sm._distanceToCamera;
      this.rootFar.set(root, d);
    }
    return d;
  }

  /** a Sorting Group's sprites and texts in their order, worked out once a frame per group (the review of 2026-12-03:
   * worked out again for each of its sprites, a big group cost its size squared at start); a new object or a new frame
   * works it out again */
  private partsCache = new Map<string, string[]>();
  private partsAt = { frame: -1, placed: -1 };
  private groupParts(group: string): string[] {
    const frame = this.scene.getFrameId();
    if (frame !== this.partsAt.frame || this.placed.length !== this.partsAt.placed) { this.partsCache.clear(); this.partsAt = { frame, placed: this.placed.length }; }
    const had = this.partsCache.get(group); if (had) return had;
    const parts = this.placed.filter((x) => (x.sprite || x.text) && (x.path === group || x.path.startsWith(group + "/")) && this.sortGroupOf(x)?.path === group)
      .map((x, i) => ({ x, i, k: this.layerRank(x.sortingLayer) * 1e6 + (x.order ?? 0) }))
      .sort((a, b) => a.k - b.k || a.i - b.i).map((q) => q.x.path);
    this.partsCache.set(group, parts);
    return parts;
  }
  /** edit mode: a sprite's Sorting Layer or Order in Layer changed (or the layers' order): drawn in its place now */
  spriteOrder(path: string) {
    const n = this.byPath.get(path); if (!n) return;
    if (this.sortGroupOf(n)) this.partsCache.clear(); // (one sprite's order changed: its group's order worked out again)
    this.orderOne(n);
  }
  private orderOne(n: PlacedNode) {
    const q = this.meshes.get(n.path); if (q && n.sprite) { q.alphaIndex = this.spriteSort(n); this.putUiSlot(q, n); }
    const t = this.texts.get(n.path); if (t && n.text) t.mesh.alphaIndex = this.spriteSort(n);
  }
  /** edit mode: every sprite's order again (the Sorting Layers' list changed) */
  spriteOrders() {
    this.partsCache.clear(); // (a change was made: the groups' orders worked out again, even within this frame)
    setSortingLayers(this.layout.render.sortingLayers); // the particles (scene/sorting.ts) take their places too
    for (const n of this.placed) {
      if (n.sprite || n.text) this.orderOne(n);
      // a mask's Custom Range is told by layers too: its quads placed again in the new order
      if (n.spriteMask?.range) { for (const q of this.maskMeshes.get(n.path) ?? []) q.dispose(false, false); this.placeSpriteMask(n); }
    }
  }

  /** edit mode: an image's size in pixels ([100, 100] when it cannot be read), once it has loaded */
  imageSize(name: string): Promise<[number, number]> {
    const t = this.materials.hasTexture(name) ? this.materials.texture(name, false) : null;
    if (!t) return Promise.resolve([100, 100]); // the built-in Square: 1 unit at 100 pixels a unit
    const of = (): [number, number] => { const z = t.getBaseSize(); return z.width > 0 && z.height > 0 ? [z.width, z.height] : [100, 100]; };
    return t.isReady() ? Promise.resolve(of()) : new Promise((ok) => { t.onLoadObservable.addOnce(() => ok(of())); setTimeout(() => ok(of()), 3000); });
  }
  /** edit mode: a sprite drawn again from its node (its image, rect and pivot changed): the old quad gone, a new one made;
   * a sprite under a Sprite Mask only takes the new image (its mask stays as it was made) */
  replaceSprite(path: string) {
    const n = this.byPath.get(path), had = this.meshes.get(path), old = had && this.spriteQuads.has(had) ? had : undefined;
    if (!n) return;
    if (old && n.sprite && this.options.spriteMasks?.[path]) {
      const m = old.material as StandardMaterial | null, t = this.materials.texture(n.sprite, false);
      if (m && t) { t.hasAlpha = true; m.opacityTexture = t; m.diffuseTexture = t; }
      return;
    }
    if (old?.material?.name.startsWith("SPRITE-maskInteraction:")) old.material.dispose(); // its own copy, not the shared one
    if (old) { this.spriteQuads.delete(old); old.dispose(false, false); this.meshes.delete(path); }
    if (n.sprite) this.placeSprite(n);
    for (const q of this.maskMeshes.get(path) ?? []) q.dispose(false, false);
    this.maskMeshes.delete(path);
    this.placeSpriteMask(n);
  }
  /** the quads placeSprite made (a node's mesh entry may be a model's instead) */
  private spriteQuads = new Set<AbstractMesh>();
  /** the sprite quads placed (the game's sprite batch draws the plain ones: spritebatch.ts) */
  sprites(): Set<AbstractMesh> { return this.spriteQuads; }
  /** each object's Sprite Mask quad, by path */
  readonly maskMeshes = new Map<string, Mesh[]>();
  private maskMats = new Map<string, StandardMaterial>();
  /** Unity's Sprite Mask: an unseen quad of its image's shape (alpha-tested at its Alpha Cutoff) that counts itself into the
   * stencil (MASK_BITS) where it is; a sprite with a Mask Interaction then draws only where the count is not 0 (inside)
   * or is 0 (outside). Without a Custom Range it counts before every transparent thing (alpha test), so it reaches every
   * such sprite (Unity's default). With one, Unity's way: it counts itself in just after its Back (a Sorting Layer and
   * Order: the sprites there and below are not reached) and out again just after its Front (those there are), two quads
   * in the transparent order, so other sprites and masks are left alone */
  private placeSpriteMask(n: PlacedNode) {
    const parent = this.nodes.get(n.path), m = n.spriteMask;
    if (!parent || !m) return;
    const has = this.materials.hasTexture(m.sprite), cut = m.cutoff ?? 0.2;
    const mat = (kind: "all" | "in" | "out") => {
      const key = `${has ? m.sprite : ""}:${cut}:${kind}`;
      let x = this.maskMats.get(key);
      if (x) return x;
      x = new StandardMaterial("SpriteMask:" + key, this.scene);
      x.disableColorWrite = true; x.disableDepthWrite = true; x.disableLighting = true; x.backFaceCulling = false;
      const t = has ? this.materials.texture(m.sprite, false) : null;
      if (t) { t.hasAlpha = true; x.diffuseTexture = t; x.useAlphaFromDiffuseTexture = true; }
      x.alphaCutOff = cut;
      // the whole mask: tested with the opaque objects' alpha-tested ones; a range's in / out: in the transparent order
      x.transparencyMode = kind === "all" ? Material.MATERIAL_ALPHATEST : Material.MATERIAL_ALPHATESTANDBLEND;
      const st = x.stencil; st.enabled = true; st.func = st.backFunc = Constants.ALWAYS; st.funcRef = 0; st.mask = MASK_BITS;
      st.opStencilFail = st.opDepthFail = st.backOpStencilFail = st.backOpDepthFail = Constants.KEEP;
      st.opStencilDepthPass = st.backOpStencilDepthPass = kind === "out" ? Constants.DECR : Constants.INCR;
      this.maskMats.set(key, x);
      return x;
    };
    const quad = (name: string, material: StandardMaterial, alphaIndex?: number) => {
      const q = new Mesh(name + n.path.split("/").pop(), this.scene);
      spriteGeometry({ path: n.path, pos: [0, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1], spriteRect: m.rect ?? [0, 0, 100, 100], ppu: m.ppu ?? 100 } as LayoutNode).applyToMesh(q);
      q.scaling.z = -1; q.parent = parent; q.material = material; q.isPickable = false; q.receiveShadows = false;
      if (alphaIndex !== undefined) q.alphaIndex = alphaIndex;
      if ((n.layer ?? 0) === UI_LAYER) q.renderingGroupId = 1;
      return q;
    };
    const r = m.range;
    // half an Order step past each end: after every sprite of that layer and order, before the next order's; counted out
    // never before it is counted in (a Front at or below the Back: it reaches nothing)
    const inAt = r ? spriteQueue(r.back, this.layerRank(r.backLayer)) + 5000 : 0, outAt = r ? Math.max(spriteQueue(r.front, this.layerRank(r.frontLayer)) + 5000, inAt + 1) : 0;
    this.maskMeshes.set(n.path, r ? [quad("SpriteMask in@", mat("in"), inAt), quad("SpriteMask out@", mat("out"), outAt)] : [quad("SpriteMask@", mat("all"))]);
  }

  /** SpriteRenderer → unlit quad sized rect/ppu, pivot-corrected, facing -Z like Unity's sprite quad */
  /** the Text objects' planes, by path */
  readonly texts = new Map<string, TextPlane>();
  /** Unity's TextMeshPro: the words on a plane in the node's place (facing -Z, as Unity's), drawn with the sprites (its
   * Sorting Layer and Order in Layer), pickable where the sprites are */
  private placeText(n: PlacedNode) {
    const parent = this.nodes.get(n.path), d = n.text;
    if (!parent || !d || n.rendererOff) return;
    const [w, h] = textBox(d), c = d.color ?? [1, 1, 1, 1];
    const css = `rgba(${c.slice(0, 3).map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255)).join(",")},${c[3] ?? 1})`;
    const rgba = (k: number[]) => `rgba(${k.slice(0, 3).map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255)).join(",")},${k[3] ?? 1})`;
    const t = new TextPlane(this.scene, "Text@" + n.path.split("/").pop(), parent, w, h, { em: d.size, align: d.align ?? "center", color: css, ...(d.font ? { font: d.font } : {}),
      ...(d.bold ? { bold: true } : {}), ...(d.italic ? { italic: true } : {}), ...(d.outline && d.outline.width > 0 ? { outline: { color: rgba(d.outline.color), em: d.outline.width * 0.25 } } : {}) });
    t.mesh.alphaIndex = this.spriteSort(n);
    t.mesh.isPickable = !!this.options.pickSprites;
    if ((n.layer ?? 0) === UI_LAYER) t.mesh.renderingGroupId = 1;
    if (n.billboard) t.mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    t.set(d.value);
    this.texts.set(n.path, t);
    if (!this.meshes.has(n.path)) this.meshes.set(n.path, t.mesh);
  }
  /** edit mode: a Text object's words or look changed (or its Text taken away or added): drawn again in its place */
  replaceText(path: string) {
    const old = this.texts.get(path), n = this.byPath.get(path);
    if (old) { if (this.meshes.get(path) === old.mesh) this.meshes.delete(path); old.mesh.material?.dispose(true, true); old.mesh.dispose(false, false); this.texts.delete(path); }
    if (n?.text) this.placeText(n);
  }
  /** other words on a Text object (a price counting down), its look kept; nothing when it has no Text */
  setText(path: string, value: string) { this.texts.get(path)?.set(value); }
  /** Unity's UI Outline on an Image (found 2026-12-14: a pet's order icons asked a thin line round them): four copies of its
   * quad in `color` (CSS, #rrggbb or #rrggbbaa), `dx`/`dy` u off to the four corners (Unity's Effect Distance), drawn just
   * before it in its Canvas; a function that takes them away. None: the object draws no sprite */
  outline(path: string, color: string, dx: number, dy: number): (() => void) | null {
    const quad = this.meshes.get(path), n = this.byPath.get(path);
    if (!quad || !n?.sprite || !(quad instanceof Mesh)) return null;
    const hex = (color || "#000000").trim(), rgb = Color3.FromHexString(hex.slice(0, 7)), a = hex.length >= 9 ? parseInt(hex.slice(7, 9), 16) / 255 : 1;
    const src = quad.material as StandardMaterial, m = unlitSprite(`OUTLINE:${path}`, this.scene, null, rgb, a * (src.alpha ?? 1));
    if (src.opacityTexture) m.opacityTexture = src.opacityTexture;
    if ((n.layer ?? 0) === UI_LAYER) { m.transparencyMode = Material.MATERIAL_ALPHATESTANDBLEND; m.alphaCutOff = 0.55; }
    const slot = this.uiSlots.get(quad), made: Mesh[] = [];
    for (const [x, y] of [[dx, dy], [dx, -dy], [-dx, dy], [-dx, -dy]]) {
      const c = quad.clone(`${quad.name}:outline`, quad.parent, true); c.material = m;
      c.position.set(quad.position.x + x, quad.position.y + y, quad.position.z);
      c.alphaIndex = quad.alphaIndex; c.renderingGroupId = quad.renderingGroupId; c.isPickable = false; c.receiveShadows = false;
      if (slot) this.uiSlots.set(c, { root: slot.root, at: slot.at - 0.5 });
      made.push(c);
    }
    return () => { for (const c of made) c.dispose(); m.dispose(); };
  }

  private placeSprite(n: PlacedNode) {
    const parent = this.nodes.get(n.path);
    if (!parent || n.rendererOff) return;
    const masked = this.options.spriteMasks?.[n.path];
    const quad = new Mesh(n.sprite + "@" + n.path.split("/").pop(), this.scene);
    spriteGeometry(n).applyToMesh(quad);
    // Flip X / Y mirror it across its pivot (the origin); Unity's sprite faces the camera looking down +Z, the quad -Z
    quad.scaling.set(n.flipX ? -1 : 1, n.flipY ? -1 : 1, -1);
    quad.parent = parent;
    quad.material = this.materials.sprite(n.sprite!, n.color);
    if (masked) {
      const maskNode = parent.parent as TransformNode;
      const mask = CreatePlane("SpriteMask@" + maskNode.name, { size: masked.maskSize, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
      mask.parent = maskNode; mask.scaling.z = -1; mask.isPickable = false;
      const mm = new StandardMaterial("SpriteMask", this.scene);
      mm.disableColorWrite = true; mm.disableDepthWrite = true; mm.disableLighting = true;
      mm.stencil.enabled = true; mm.stencil.func = Constants.ALWAYS; mm.stencil.funcRef = 1; mm.stencil.opStencilDepthPass = Constants.REPLACE;
      mask.material = mm;
      const sm = (quad.material as StandardMaterial).clone("SPRITE-masked:" + n.path) as StandardMaterial;
      sm.stencil.enabled = true; sm.stencil.func = masked.outside ? Constants.NOTEQUAL : Constants.EQUAL; sm.stencil.funcRef = 1; sm.stencil.mask = 0;
      quad.material = sm;
    }
    // Mask Interaction: a copy of its material that draws only where a Sprite Mask counted itself in (inside) or none (outside)
    if (!masked && (n.maskInteraction === "inside" || n.maskInteraction === "outside")) {
      const sm = (quad.material as StandardMaterial).clone("SPRITE-maskInteraction:" + n.path) as StandardMaterial, st = sm.stencil;
      st.enabled = true; st.func = st.backFunc = n.maskInteraction === "inside" ? Constants.NOTEQUAL : Constants.EQUAL; // a count, 0 outside every mask
      st.funcRef = 0; st.funcMask = MASK_BITS; st.mask = 0x00;
      st.opStencilFail = st.opDepthFail = st.opStencilDepthPass = st.backOpStencilFail = st.backOpDepthFail = st.backOpStencilDepthPass = Constants.KEEP;
      quad.material = sm;
    }
    // a Canvas image (the UI layer): its nearly clear pixels left out (an alpha test at 0.55), so the screen outline reads
    // it as one solid piece over the scene and draws no line on it or round it (screenoutline.ts; an emoji over a
    // character had the character's line on its edge, found 2026-12-11)
    if ((n.layer ?? 0) === UI_LAYER) quad.material = this.uiCut(quad.material as StandardMaterial, !!masked || n.maskInteraction === "inside" || n.maskInteraction === "outside");
    // Sorting Layer, then Order in Layer (or its Sorting Group's): −1 draws before the river surface, which draws over it
    quad.alphaIndex = this.spriteSort(n); this.putUiSlot(quad, n);
    quad.receiveShadows = false;
    quad.isPickable = !!this.options.pickSprites;
    if ((n.layer ?? 0) === UI_LAYER) quad.renderingGroupId = 1;
    if (n.billboard || this.options.billboardSprites?.includes(n.sprite!)) quad.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.meshes.set(n.path, quad); this.spriteQuads.add(quad);
    // a flipbook: its cells cut from its UVs as made (its rect), the first shown; the game plays the rest
    const fb = n.flipbook;
    if (fb && fb.cols > 0 && fb.rows > 0) {
      const uv = quad.getVerticesData(VertexBuffer.UVKind); if (!uv) return;
      // (its own UVs, updatable: a sprite quad's buffer is made static, and a static buffer ignores an update)
      if (quad.geometry && quad.geometry.meshes.length > 1) quad.makeGeometryUnique();
      quad.setVerticesData(VertexBuffer.UVKind, Float32Array.from(uv), true);
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (let i = 0; i < uv.length; i += 2) { u0 = Math.min(u0, uv[i]); u1 = Math.max(u1, uv[i]); v0 = Math.min(v0, uv[i + 1]); v1 = Math.max(v1, uv[i + 1]); }
      const f: Flip = { quad, base: Float32Array.from(uv), box: [u0, u1, v0, v1], def: fb, t: 0, shown: -1 };
      this.flips.set(n.path, f); this.flipTo(f, 0);
      if (!this.flipObs) this.flipObs = this.scene.onBeforeRenderObservable.add(() => this.flipStep(this.scene.getEngine().getDeltaTime() / 1000));
    } else this.flips.delete(n.path);
  }
  /** the sprites playing a flipbook (Unity's sprite animation), stepped before each frame in the game */
  private flips = new Map<string, Flip>();
  private flipObs: unknown = null;
  private flipStep(dt: number) {
    if (this.options.pickSprites) return; // (the edit mode shows the first cell)
    for (const [path, f] of this.flips) {
      if (f.quad.isDisposed()) { this.flips.delete(path); continue; }
      const n = Math.max(1, Math.min(f.def.count ?? f.def.cols * f.def.rows, f.def.cols * f.def.rows));
      f.t += Math.min(0.1, Math.max(0, dt)) * Math.max(0, f.def.fps);
      const k = f.def.loop === false ? Math.min(n - 1, Math.floor(f.t)) : Math.floor(f.t) % n;
      if (k !== f.shown) this.flipTo(f, k);
    }
  }
  /** a flipbook's cell `k` on its quad: each vertex's UV moved from the whole rect into the cell, as a share of it */
  private flipTo(f: Flip, k: number) {
    const [u0, u1, v0, v1] = f.box, { cols, rows } = f.def, c = k % cols, r = Math.floor(k / cols);
    const cu0 = u0 + ((u1 - u0) * c) / cols, cv1 = v1 - ((v1 - v0) * r) / rows, cw = (u1 - u0) / cols, ch = (v1 - v0) / rows;
    const out = new Float32Array(f.base.length);
    for (let i = 0; i < f.base.length; i += 2) {
      const su = u1 > u0 ? (f.base[i] - u0) / (u1 - u0) : 0, sv = v1 > v0 ? (f.base[i + 1] - v0) / (v1 - v0) : 0;
      out[i] = cu0 + su * cw; out[i + 1] = cv1 - ch + sv * ch;
    }
    f.quad.updateVerticesData(VertexBuffer.UVKind, out); f.shown = k;
  }

  /** each placed character's bones (its glb's skeleton: Unity's Armature/Hips/…), by path under the character's parent
   * (where the model's root hangs, as Unity's prefab of the model holds them): a clip keys them by that path; their place
   * as loaded is their own value (Write Defaults). The edit mode lists them read only (PlacedNode.bone) */
  readonly bones = new Map<string, { node: TransformNode; character: string; pos: number[]; rot: number[]; scl: number[] }>();
  private placeBones(n: PlacedNode, root: TransformNode, meshes: AbstractMesh[]) {
    // the skeleton's nodes and the ones above them (Armature); a skinned mesh's place-holder node (the glTF loader keeps
    // one where the mesh was) is not a bone
    const boneNodes = new Set<TransformNode>();
    for (const m of meshes) for (const b of m.skeleton?.bones ?? []) { const t = b.getTransformNode(); if (t) boneNodes.add(t); }
    const keep = (c: TransformNode) => !boneNodes.size || boneNodes.has(c) || [...boneNodes].some((b) => b.isDescendantOf(c));
    // under the character's parent (Unity's model root holds its Armature); a second character there with the same bone
    // names: under its own node instead, so both are keyed
    const firsts = (root.getChildren((x) => x.getClassName() === "TransformNode", true) as TransformNode[]).filter(keep);
    const clash = firsts.some((c) => this.nodes.has(`${n.parent ? `${n.parent}/` : ""}${c.name}`));
    const base = clash ? `${n.path}/` : n.parent ? `${n.parent}/` : "";
    const under = clash ? n.path : n.parent ?? null;
    const walk = (t: TransformNode, parentPath: string | null, parentNode: PlacedNode | null, depth: number) => {
      for (const c of (t.getChildren((x) => x.getClassName() === "TransformNode", true) as TransformNode[]).filter(keep)) {
        const path = `${parentPath ? `${parentPath}/` : base}${c.name}`;
        if (this.nodes.has(path) || this.byPath.has(path)) continue; // a name the layout has, or a second character's
        const q = c.rotationQuaternion ?? Quaternion.FromEulerVector(c.rotation);
        const v = { node: c, character: n.path, pos: c.position.asArray(), rot: [q.x, q.y, q.z, q.w], scl: c.scaling.asArray() };
        this.bones.set(path, v); this.nodes.set(path, c);
        let pn: PlacedNode | null = null;
        if (EDIT) {
          const parent = parentPath ?? under, up = parentNode ?? (parent ? this.byPath.get(parent) ?? null : null);
          const bn = { path, parent, pos: v.pos, rot: v.rot, scl: v.scl, local: Matrix.Identity(), world: Matrix.Identity(), activeInHierarchy: true, depth, children: [], parentNode: up, bone: n.path } as unknown as PlacedNode;
          this.byPath.set(path, bn); this.placed.push(bn); up?.children.push(bn); pn = bn;
          c.metadata = { ...(c.metadata ?? {}), path };
        }
        walk(c, path, pn, depth + 1);
      }
    };
    walk(root, null, null, clash ? n.depth + 1 : n.depth);
  }
  /** each placed character's clips (its rig's for the first placement, its copy's own for the others), by node path */
  readonly characterClips = new Map<string, AnimationGroup[]>();
  /** each placed character's armature (its skeleton's top node: its bones are under it), by node path */
  readonly characterArmatures = new Map<string, TransformNode>();
  /** each rig's characters placed, by the parent they stand under: the rig itself (`self`) or a copy of its template, its
   * skinned meshes and clips. One character is the rig's meshes under one parent (Unity's prefab of a body, its eyes and its
   * outfit: one object each, naming the rig by its file and mesh, "Hero/Eye"): the second of them is not a copy. A second
   * object of a mesh already standing there is another character (two bears of one file under one object): a copy */
  private rigPlaced = new Map<CharacterRig, Map<string, RigPlacement[]>>();
  private placeCharacter(n: PlacedNode) {
    const key = n.rig ?? n.mesh ?? "", rig = this.rigs.get(key);
    const parent = this.nodes.get(n.parent ?? "");
    if (!rig || !parent) return;
    const byParent = this.rigPlaced.get(rig) ?? new Map<string, RigPlacement[]>(), under = n.parent ?? "";
    this.rigPlaced.set(rig, byParent);
    // this object's own mesh of the character (its rig's name after the file, else its mesh's)
    const own = key.includes("/") ? key.slice(key.indexOf("/") + 1) : n.mesh ?? key;
    const list = byParent.get(under) ?? [];
    let at = list.find((pl) => ![...pl.parts.values()].includes(own));
    if (!at) {
      // the rig itself the first time; a copy of its template after (no template: the rig moves, as before, with a word)
      if (byParent.size) {
        const tpl = this.options.rigTemplates?.get(key);
        if (!tpl) { console.warn(`[world] ${n.path}: ${key} is placed more than once and has no template (the start call loads one when the layout asks)`); return; }
        const inst = tpl.instantiate(`${key}:${n.path}`);
        inst.root.parent = parent;
        inst.root.setEnabled(true);
        // the copy is the whole file: its other characters (characters.glb's Player_2 beside its Staff) stay hidden
        const mine = new Set(rig.meshes.map((m) => m.name));
        let meshes = inst.meshes.filter((m) => m.skeleton && mine.has(m.name));
        if (!meshes.length) meshes = inst.meshes.filter((m) => m.skeleton);
        else for (const m of inst.meshes) if (m.skeleton && !meshes.includes(m)) m.setEnabled(false);
        at = { self: false, root: inst.root, meshes, clips: inst.clips, dispose: () => inst.dispose(), parts: new Map() };
      } else {
        rig.root.parent = parent;
        rig.root.setEnabled(true);
        at = { self: true, root: rig.root, meshes: rig.meshes, clips: rig.clips ?? [], parts: new Map() };
      }
      list.push(at); byParent.set(under, list);
      this.placeBones(n, at.root, at.meshes);
    }
    at.parts.set(n.path, own);
    this.characterClips.set(n.path, at.clips);
    // its own mesh of the character; none of that name: all
    const named = at.meshes.filter((m) => m.name === own), meshes = named.length ? named : at.meshes;
    const arm = meshes[0]?.skeleton?.bones[0]?.getTransformNode()?.parent;
    if (arm) this.characterArmatures.set(n.path, arm as TransformNode);
    for (const m of meshes) {
      if (n.mats?.length) m.material = this.materials.get(n.mats[0]); // none named: the glb's own material
      m.receiveShadows = true;
      this.lighting.addCaster(m);
      this.meshes.set(n.path, m);
    }
  }

  /** world position of a layout node (from the static layout, not the live scene) */
  worldPos(path: string): Vector3 {
    const n = this.byPath.get(path);
    return n ? n.world.getTranslation() : Vector3.Zero();
  }

  /**
   * World-axis scale of every thin-instanced placement under a node, about that node's pivot: thin
   * leaves have no scene node, so a clip that scales their parent (Expand_Appear squashes the
   * Disappear group in y) needs this.
   */
  scaleThinUnder(path: string, k: Vector3) {
    const pivot = this.byPath.get(path)!.world.getTranslation();
    const about = Matrix.Translation(-pivot.x, -pivot.y, -pivot.z).multiply(Matrix.Scaling(k.x, k.y, k.z)).multiply(Matrix.Translation(pivot.x, pivot.y, pivot.z));
    const touched = new Set<Mesh>();
    for (const n of this.placed) {
      const r = n.path.startsWith(path + "/") ? this.thin.get(n.path) : undefined;
      if (!r) continue;
      const m = n.world.multiply(about);
      r.master.thinInstanceSetMatrixAt(r.index, m, false);
      this.thinHull.get(r.master)?.thinInstanceSetMatrixAt(r.index, m, false);
      touched.add(r.master);
    }
    for (const m of touched) { m.thinInstanceBufferUpdated("matrix"); this.thinHull.get(m)?.thinInstanceBufferUpdated("matrix"); }
  }

  setThinMatrix(path: string, m: Matrix) {
    const r = this.thin.get(path);
    if (!r) return;
    r.master.thinInstanceSetMatrixAt(r.index, m, true);
    this.thinHull.get(r.master)?.thinInstanceSetMatrixAt(r.index, m, true);
  }
}
