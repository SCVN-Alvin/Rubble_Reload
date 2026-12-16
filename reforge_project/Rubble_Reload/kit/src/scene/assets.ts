// Kit (lifted from v2's assets.ts). The glb loaders: a family glb as a mesh library, the characters glb as rigs and
// clips. The project passes the URLs (its generated asset manifest); in the packed single HTML (build/pack.mjs) every
// URL is a blob: URL over bytes embedded in the page, so nothing is fetched from the network.
import { ImportMeshAsync, LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
// The glTF 2.0 loader alone: the package index also registers every extension (KHR_interactivity pulls in
// FlowGraph, KHR_gaussian_splatting the splat meshes). Our glbs use only KHR_mesh_quantization.
import "@babylonjs/loaders/glTF/2.0/glTFLoader";
// its animation support registered up front, in the loader's own copy: imported lazily, Vite's dependency bundle can give
// it a copy of its own and the loader then knows no animated property (Ore Grind Gate 2's live preview, 2026-11-10)
import "@babylonjs/loaders/glTF/2.0/glTFLoaderAnimation";
import "@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization";
import type { Scene } from "@babylonjs/core/scene";
import { EDIT } from "./editmode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Skeleton } from "@babylonjs/core/Bones/skeleton";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

// The glbs carry no materials (assets/materials.json drives the look); skipMaterials keeps the loader
// from creating default PBR materials, which would pull in the BRDF lookup texture and its decode pass.
export const GLB_OPTIONS = { pluginExtension: ".glb", pluginOptions: { gltf: { skipMaterials: true } } } as const;

/** A COLOR_0 attribute with alpha 0 makes the shadow depth pass alpha-test the whole mesh away: such colours (Unity's
 * exports) are removed. Opaque ones (alpha 1 throughout, e.g. 009's mine tunnel darkening with depth) are kept. */
function stripVertexColor(m: AbstractMesh) {
  if (!m.isVerticesDataPresent("color")) return;
  const c = m.getVerticesData("color");
  if (c && c.length % 4 === 0) { let opaque = true; for (let i = 3; i < c.length; i += 4) if (c[i] < 0.99) { opaque = false; break; } if (opaque) return; }
  (m as Mesh).removeVerticesData("color");
  m.hasVertexAlpha = false;
}

/** The glb bytes (the loader takes bytes; the production URLs are blob: URLs without a file extension). */
export async function glbBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  return new Uint8Array(await res.arrayBuffer());
}

/** A family glb as a library: mesh name → disabled source Mesh with the handedness conversion baked in. */
export interface MeshLibrary { meshes: Map<string, Mesh>; family: string;
  /** each mesh's material name in the glb (the loader skips the materials themselves): what the editor gives a mesh it
   * places from the model when materials.json has a material of that name */
  materials?: Map<string, string>;
  /** each mesh's place in its model, as Unity builds the model's prefab (ship/fbx2glb.py's node extras "place": its own
   * pivot, the file's top node folded into the root; Unity's axes, the layout's): where the editor puts a part of a model
   * placed whole. Read in edit mode, as the materials; a mesh without one is at the model's origin */
  places?: Map<string, { pos: [number, number, number]; rot: [number, number, number, number]; scl: [number, number, number] }> }

/** each mesh's glTF material name, by the name the loader gives the mesh: its node's, "<node>_primitive<i>" for one of
 * several primitives */
function glbMaterialNames(bytes: Uint8Array, places?: NonNullable<MeshLibrary["places"]>): Map<string, string> {
  const out = new Map<string, string>();
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (v.getUint32(0, true) !== 0x46546c67) return out;
    const j = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + v.getUint32(12, true)))) as {
      nodes?: { name?: string; mesh?: number; extras?: { place?: { pos: [number, number, number]; rot: [number, number, number, number]; scl: [number, number, number] } } }[]; meshes?: { primitives: { material?: number }[] }[]; materials?: { name?: string }[] };
    for (const n of j.nodes ?? []) {
      const mesh = n.mesh !== undefined ? j.meshes?.[n.mesh] : undefined;
      if (!mesh || !n.name) continue;
      if (places && n.extras?.place) places.set(n.name, n.extras.place);
      mesh.primitives.forEach((p, i) => { const name = p.material !== undefined ? j.materials?.[p.material]?.name : undefined; if (name) out.set(mesh.primitives.length > 1 ? `${n.name}_primitive${i}` : n.name!, name); });
    }
  } catch { /* not a glb: no names */ }
  return out;
}

export interface CharacterRig { root: TransformNode; meshes: AbstractMesh[]; skeleton: Skeleton | null;
  /** the model file it came from and that file's clips (a layout node's `clip` plays one of them) */
  family?: string; clips?: AnimationGroup[] }

export async function loadLibrary(scene: Scene, family: string, url: string): Promise<MeshLibrary> {
  // the material names are the editor's (placing a model's mesh): read only in edit mode, never in a packed game, which
  // otherwise parsed each glb's JSON a second time at start and kept the maps (Codex's audit of SK, an iPhone start-up cost)
  const places: NonNullable<MeshLibrary["places"]> = new Map();
  const bytes = await glbBytes(url), names = EDIT ? glbMaterialNames(bytes, places) : new Map<string, string>();
  const r = await ImportMeshAsync(bytes, scene, GLB_OPTIONS);
  const lib: MeshLibrary = { meshes: new Map(), family, ...(EDIT ? { materials: new Map<string, string>(), places } : {}) };
  for (const m of r.meshes) {
    if (!(m instanceof Mesh) || !m.geometry) continue;
    if (lib.meshes.has(m.name)) { m.dispose(); continue; }
    // The glTF loader gives meshes with identical accessors (mirrored pairs, wheel sets) the same
    // typed arrays. Copy before baking, or one mesh's face flip is undone by its twin's.
    for (const kind of ["position", "normal", "uv", "tangent"]) {
      const d = m.getVerticesData(kind, false, true);
      if (d) m.setVerticesData(kind, d, false);
    }
    // its sub-meshes (a glTF mesh of several primitives, one per material slot: Unity's sub-meshes, a machine's body and its
    // glass; the loader joins them into one mesh with a sub-mesh each): kept, as setIndices below makes one of the whole
    const subs = m.subMeshes && m.subMeshes.length > 1 ? m.subMeshes.map((x) => [x.materialIndex, x.verticesStart, x.verticesCount, x.indexStart, x.indexCount] as const) : null;
    const idx = m.getIndices(false, true);
    if (idx?.length) m.setIndices(idx, null, false);
    else {
      // a glb written without indices (three.js's exporter: the Asset Library's FBX converted in the browser). The face
      // flip of the bake below turns the index list around, so with none the faces stayed inside out: a model seen
      // from outside showed only its far walls, hollow and dark. One index per vertex, in order, gives it a list to turn.
      const seq = new Uint32Array(m.getTotalVertices());
      for (let i = 0; i < seq.length; i++) seq[i] = i;
      m.isUnIndexed = false;
      m.setIndices(seq, null, false);
    }
    stripVertexColor(m);
    m.computeWorldMatrix(true);
    m.bakeCurrentTransformIntoVertices(); // the loader's __root__ flip (glTF → left-handed) into the vertices
    // (the flip turns each triangle round in place: the sub-meshes' index ranges stay)
    if (subs) { m.subMeshes = []; for (const [mi, vs, vc, is, ic] of subs) new SubMesh(mi, vs, vc, is, ic, m); }
    m.parent = null;
    m.setEnabled(false);
    m.isVisible = false;
    lib.meshes.set(m.name, m); // Blender's .001 suffixes are distinct meshes and stay in the name
    const mat = names.get(m.name); if (mat) lib.materials?.set(m.name, mat);
  }
  // a node of several primitives (one per material slot, ship/fbx2glb.py: Unity's sub-meshes, a machine's body and its
  // glass) comes from the loader as "<node>_primitive<i>" under an empty mesh of the node's name: joined back into one mesh
  // of that name with a sub-mesh each, in order (sub-mesh i draws with the layout node's mats[i], as Unity's renderer)
  const parts = new Map<string, Mesh[]>();
  for (const [name, m] of lib.meshes) { const k = /^(.+)_primitive(\d+)$/.exec(name); if (k) (parts.get(k[1]) ?? parts.set(k[1], []).get(k[1])!)[Number(k[2])] = m; }
  for (const [base, sparse] of parts) {
    const list = sparse.filter(Boolean);
    if (lib.meshes.has(base) || list.length < 2) continue;
    const joined = Mesh.MergeMeshes(list, true, true, undefined, true, false); // (subdivideWithSubMeshes: one sub-mesh each, materialIndex i)
    if (!joined) continue;
    // (Babylon numbers the sub-meshes by their material, all none here: each its own index, the primitive's)
    joined.subMeshes.forEach((sm, i) => { sm.materialIndex = i; });
    joined.name = base; joined.material = null; joined.setEnabled(false); joined.isVisible = false;
    for (const m of list) { lib.meshes.delete(m.name); lib.materials?.delete(m.name); }
    lib.meshes.set(base, joined);
    const mat = names.get(`${base}_primitive0`); if (mat) lib.materials?.set(base, mat);
  }
  for (const m of r.meshes) if (m.name === "__root__" || (parts.has(m.name) && !m.isDisposed() && !(m as Mesh).geometry)) m.dispose(true);
  return lib;
}

/**
 * Skinned characters and their clips from one glb (v2: tools/anim-extract.mjs). Each rig (an armature and the skinned
 * meshes it moves) is lifted under its own root that carries the loader's handedness flip, keyed by `rigKey(meshName)` of
 * each of its meshes (default: the mesh name); the clips are returned as stopped AnimationGroups for retargeting by name.
 */
export async function loadCharacters(scene: Scene, url: string, rigKey: (mesh: string) => string = (m) => m): Promise<{ rigs: Map<string, CharacterRig>; clips: AnimationGroup[] }> {
  const r = await ImportMeshAsync(await glbBytes(url), scene, { ...GLB_OPTIONS, pluginOptions: { gltf: { ...GLB_OPTIONS.pluginOptions.gltf, animationStartMode: 0 } } });
  const rigs = new Map<string, CharacterRig>();
  const root = r.meshes.find((m) => m.name === "__root__")!;
  // one rig per skeleton: a character of several skinned meshes on one armature (Unity's prefab of a body, its eyes and its
  // outfit, each a Skinned Mesh Renderer, 2026-12-05) is one character, each mesh's name a key to it;
  // lifted one root per mesh, the shared armature went with the last and the others' bodies stood apart from their bones
  // (by armature: a mesh bound in a pose of its own has a skin, so a skeleton, of its own on the same bones, fbx2glb-rig)
  const bySkeleton = new Map<Skeleton | TransformNode, CharacterRig>();
  for (const m of r.meshes) {
    if (!m.skeleton) continue;
    stripVertexColor(m);
    const key = rigKey(m.name);
    const armature = m.skeleton.bones[0].getTransformNode()?.parent as TransformNode | null;
    const group = armature ?? m.skeleton;
    // a mesh that sits under its armature stays there: the armature's turn (Blender's export puts the Z-up → Y-up 90° on it,
    // fbx2glb-rig / bake-clips-rig) is the mesh's too, and the bones' matrices leave it out (taken out, it lay on its back)
    const underArmature = !!armature && m.parent === armature;
    let rig = bySkeleton.get(group);
    if (!rig) {
      const rigRoot = root.clone(key, null, true) as TransformNode; // same rotation/scale as __root__, no children
      rigRoot.name = key;
      if (armature) armature.parent = rigRoot;
      rigRoot.setEnabled(false);
      rig = { root: rigRoot, meshes: [], skeleton: m.skeleton };
      bySkeleton.set(group, rig);
    }
    if (!underArmature) m.parent = rig.root;
    rig.meshes.push(m);
    rigs.set(key, rig);
  }
  const clips = r.animationGroups;
  for (const g of clips) g.stop();
  for (const rig of rigs.values()) rig.clips = clips;
  // the rest of the imported hierarchy (clip target nodes for vehicles and props) stays, disabled
  for (const t of r.transformNodes) if (t.parent === root) t.setEnabled(false);
  root.setEnabled(false);
  return { rigs, clips };
}

/**
 * The character files' rigs by name, for the layout's `rig`: each by its file and mesh ("Hero/Eye", a name no other file
 * has: a game's characters often share a mesh name, every one an "Eye" or a "Shirt", 2026-12-05), and by its mesh alone as before.
 * Two files with a mesh of one name: the later one's rig has it (009's rebuild had to leave driver.glb out, unseen until
 * the driver stood in a T-pose); `clashes` names those whose bones differ (the same skeleton, bone for bone, is harmless:
 * one file's characters share the other's), so the start call can say so when the layout names one by that name.
 */
export function characterRigNames(files: { rigs: Map<string, CharacterRig> }[]): { rigs: Map<string, CharacterRig>; clashes: Map<string, string[]> } {
  const rigs = new Map<string, CharacterRig>(), clashes = new Map<string, string[]>();
  const bonesOf = (r: CharacterRig) => (r.skeleton?.bones ?? []).map((b) => b.name).sort().join("|");
  for (const f of files) for (const [k, r] of f.rigs) rigs.set(`${r.family}/${k}`, r);
  for (const f of files) for (const [k, r] of f.rigs) {
    const was = rigs.get(k);
    if (was && was !== r && bonesOf(was) !== bonesOf(r)) clashes.set(k, [...new Set([...(clashes.get(k) ?? [String(was.family)]), String(r.family)])]);
    rigs.set(k, r);
  }
  return { rigs, clashes };
}

/** one instance of a rig template: its root (carrying the loader's handedness flip), skinned meshes and clips */
/** `dispose()` removes the instance with its own clips and skeleton (disposing the root alone leaves both in the scene:
 * 003's bears leaked 5 clips and a bone texture each, the tab slowed and froze after a few hundred, Will) */
export interface RigInstance { root: TransformNode; meshes: AbstractMesh[]; clips: AnimationGroup[]; dispose(): void }

/**
 * A skinned character glb loaded once (kit ship/fbx2glb-rig.py) and instantiated as often as needed: each instance
 * gets its own skeleton and clips (AssetContainer.instantiateModelsToScene), so several walk out of step. Every
 * instance is its own draw; fine for a handful of customers.
 */
export async function loadRigTemplate(scene: Scene, url: string): Promise<{ instantiate(name: string): RigInstance }> {
  const c = await LoadAssetContainerAsync(await glbBytes(url), scene, { ...GLB_OPTIONS, pluginOptions: { gltf: { ...GLB_OPTIONS.pluginOptions.gltf, animationStartMode: 0 } } });
  for (const m of c.meshes) stripVertexColor(m);
  return {
    instantiate(name: string): RigInstance {
      // node names stay as they are (clips retarget by name within the instance's own subtree)
      const e = c.instantiateModelsToScene((n) => n, false, { doNotInstantiate: true });
      const root = e.rootNodes[0] as TransformNode;
      root.name = name;
      for (const g of e.animationGroups) g.stop();
      return {
        root, meshes: root.getChildMeshes(false), clips: e.animationGroups,
        dispose() { for (const g of e.animationGroups) g.dispose(); for (const s of e.skeletons) s.dispose(); root.dispose(); },
      };
    },
  };
}
