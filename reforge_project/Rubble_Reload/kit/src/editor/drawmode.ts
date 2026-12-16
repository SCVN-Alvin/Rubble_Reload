// Kit. Unity's Draw Mode for the edit mode's Scene view: Shaded (as the game draws it), Wireframe (every triangle's
// edges, no faces), Shaded Wireframe (the faces with their triangles drawn over them), Unlit (every toon material its own
// colour, no light or shade; Unity's nearest is the Albedo view) and Overdraw (every object drawn additively in a dim orange over
// black, through each other: where many layers pile up, the bright places, a weak phone's fill rate goes). And the Scene
// view toolbar's Lighting and Effects toggles (Tyler, 2026-11-30: "Tắt ánh sáng để xem màu gốc; tắt fog, post và
// particle cho nhẹ khi dựng cảnh"): Lighting off is Unity's (Tyler, 2026-12-01: "so sánh các tính năng trên Unity"): the
// scene's own lights off (the sun, its shadows, the Point and Spot lights) and one light from the Scene view's camera in
// their place, shining where it looks, the ambient kept; it differs from Unlit, which has no light at all. Effects off hides the fog
// and the particle systems (the post-processing is the game camera's alone: the Scene view never shows it). The Scene
// view only: the Game view, the play-test and the shipped game always draw shaded, lit, with their effects. Dev only.
//
// Wireframe is Babylon's scene.forceWireframe, on while the Scene view's camera draws. Shaded Wireframe is an edges
// renderer on each mesh, every edge kept (epsilon over 1), shared with its instances (one per master); a skinned mesh
// (a character) gets a copy of itself instead, sharing its geometry and skeleton, drawn as a wireframe a little nearer
// the camera: its lines follow the pose (an edges renderer's would stay in the bind pose while it moves).
import type { Scene } from "@babylonjs/core/scene";
import { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";
import type { Material } from "@babylonjs/core/Materials/material";
import "@babylonjs/core/Rendering/edgesRenderer"; // Mesh.enableEdgesRendering, edgesShareWithInstances (side effect)
import { setToonFlat } from "../scene/toon";
import { applyFog, type FogDef } from "../scene/fog";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { Light } from "@babylonjs/core/Lights/light";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

export type DrawMode = "shaded" | "wire" | "shadedwire" | "unlit" | "overdraw";
export const DRAW_MODES: [DrawMode, string][] = [["shaded", "Shaded"], ["wire", "Wireframe"], ["shadedwire", "Shaded Wireframe"], ["unlit", "Unlit"], ["overdraw", "Overdraw"]];

const KEY = "pk-edit-draw", LIT_KEY = "pk-edit-lighting", FX_KEY = "pk-edit-effects";
const EDGE = new Color4(0.08, 0.1, 0.12, 0.85);

/** the Effects menu's switches: the fog, the particle systems */
export interface SceneEffects { fog: boolean; particles: boolean }

export interface DrawModes {
  mode(): DrawMode; set(m: DrawMode): void;
  /** the Scene view's Lighting toggle (off: a light from the Scene view's camera, the scene's own off) */ lighting(): boolean; setLighting(on: boolean): void;
  /** the Scene view's Effects: on as a whole, and each one */ effects(): SceneEffects; setEffects(e: SceneEffects): void;
}

export function drawModes(scene: Scene, o: {
  /** the Scene view's camera */ camera: () => Camera;
  /** true while the Game view shows (the draw mode is off there) */ game: () => boolean;
  /** a mesh of the scene's content (not a helper, a gizmo, a ghost, the grid) */ content: (m: AbstractMesh) => boolean;
  /** the Scene view camera's distance to its pivot (the lines are kept about a pixel wide there) */ distance: () => number;
  /** the scene's fog as the Lighting tab has it (put back when the Effects' fog is on again) */ fog: () => FogDef | null | undefined;
}): DrawModes {
  let mode: DrawMode = "shaded", lit = true, fx: SceneEffects = { fog: true, particles: true };
  try {
    const v = localStorage.getItem(KEY); if (v && DRAW_MODES.some(([k]) => k === v)) mode = v as DrawMode;
    lit = localStorage.getItem(LIT_KEY) !== "0";
    const e = JSON.parse(localStorage.getItem(FX_KEY) ?? "null") as Partial<SceneEffects> | null;
    if (e) fx = { fog: e.fog !== false, particles: e.particles !== false };
  } catch { /* defaults */ }

  // Lighting off, Unlit, the fog and the particles: the whole scene's while the Scene view shows (the game camera's
  // preview in its corner too), the game's own as soon as the Game view does. Each changes the shaders' defines, so it is
  // set when it changes, never camera by camera
  let fogHidden = false;
  // Lighting off: each light of the scene that lights directly (not the ambient, a hemispheric light) turned off while it
  // is, a light added meanwhile too (a Light component's), each put back as it was; the headlight follows the camera
  const dimmed = new Map<Light, boolean>();
  let head: DirectionalLight | null = null;
  const fwd = new Vector3();
  const headlight = (on: boolean) => {
    if (on) {
      if (!head) {
        head = new DirectionalLight("edit:headlight", Vector3.Down(), scene);
        head.intensity = 1; head.specular = Color3.White(); // (the toon plugin reads N·H from the specular term)
        head.metadata = { editorOnly: true };
      }
      for (const l of scene.lights) {
        if (l === head || l.getTypeID() === Light.LIGHTTYPEID_HEMISPHERICLIGHT || dimmed.has(l)) continue;
        dimmed.set(l, l.isEnabled()); l.setEnabled(false);
        l.onDisposeObservable.addOnce(() => dimmed.delete(l));
      }
      o.camera().getDirectionToRef(Vector3.Forward(), fwd); head.direction.copyFrom(fwd);
    } else if (head) {
      head.dispose(); head = null;
      for (const [l, was] of dimmed) l.setEnabled(was);
      dimmed.clear();
    }
  };
  scene.onBeforeRenderObservable.add(() => {
    const sceneView = !o.game();
    headlight(sceneView && !lit);
    setToonFlat(scene, sceneView && mode === "unlit");
    const hideFog = sceneView && !fx.fog;
    if (hideFog && scene.fogMode !== 0) { scene.fogMode = 0; fogHidden = true; }
    else if (!hideFog && fogHidden) { fogHidden = false; applyFog(scene, o.fog()); }
    const parts = !(sceneView && !fx.particles);
    if (scene.particlesEnabled !== parts) scene.particlesEnabled = parts;
  });

  // Overdraw: while the Scene view's camera draws, every object of the scene's content with one material, additive, a dim
  // orange, no depth test or write, over black; their own materials back after it
  let odMat: StandardMaterial | null = null;
  const swapped = new Map<AbstractMesh, Material | null>();
  let clear: Color4 | null = null;
  scene.onBeforeCameraRenderObservable.add((cam) => {
    if (mode !== "overdraw" || cam !== o.camera() || o.game()) return;
    odMat ??= (() => {
      const m = new StandardMaterial("edit:overdraw", scene);
      m.disableLighting = true; m.emissiveColor = new Color3(0.16, 0.07, 0.02); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
      m.fogEnabled = false; m.alpha = 0.999; m.alphaMode = Constants.ALPHA_ADD; m.disableDepthWrite = true; m.depthFunction = Constants.ALWAYS; m.backFaceCulling = false;
      return m;
    })();
    for (const m of scene.meshes) {
      if (m instanceof InstancedMesh || !m.material || !m.isEnabled() || !m.isVisible || !o.content(m)) continue;
      swapped.set(m, m.material); m.material = odMat;
    }
    clear = scene.clearColor.clone(); scene.clearColor.set(0, 0, 0, 1);
  });
  scene.onAfterCameraRenderObservable.add(() => {
    for (const [m, mat] of swapped) m.material = mat;
    swapped.clear();
    if (clear) { scene.clearColor.copyFrom(clear); clear = null; }
  });

  // Wireframe: only while the Scene view's camera draws (another camera, the Game view: shaded)
  scene.onBeforeCameraRenderObservable.add((cam) => {
    const want = mode === "wire" && cam === o.camera() && !o.game();
    if (scene.forceWireframe !== want) scene.forceWireframe = want;
  });

  // Shaded Wireframe: the edges renderers, made for the meshes there are and for any added later (a drop, a rebuild)
  const edged = new Set<Mesh>();
  const wants = (m: AbstractMesh): m is Mesh =>
    m instanceof Mesh && !(m instanceof InstancedMesh) && m.getTotalVertices() > 0 && !!m.getIndices()?.length && o.content(m);
  // a skinned mesh's wireframe: a copy sharing its geometry and skeleton (skinned as it is), lines only, pulled toward the
  // camera so the faces under them do not hide them; never picked, cast or lit
  const skinWires = new Map<Mesh, Mesh>();
  let wireMat: StandardMaterial | null = null;
  const skinWire = (m: Mesh) => {
    if (skinWires.has(m)) return;
    wireMat ??= (() => { const w = new StandardMaterial("edit:skin-wire", scene); w.wireframe = true; w.disableLighting = true; w.emissiveColor = new Color3(EDGE.r, EDGE.g, EDGE.b); w.diffuseColor = Color3.Black(); w.specularColor = Color3.Black(); w.zOffset = -2; w.backFaceCulling = true; return w; })();
    const w = m.clone(`edit:wire:${m.name}`, m.parent, true, false)!;
    w.material = wireMat; w.isPickable = false; w.receiveShadows = false; w.renderingGroupId = m.renderingGroupId; w.layerMask = m.layerMask;
    w.skeleton = m.skeleton; w.metadata = null;
    skinWires.set(m, w);
    m.onDisposeObservable.addOnce(() => { w.dispose(); skinWires.delete(m); });
  };
  const edge = (m: Mesh) => {
    if (edged.has(m) || !wants(m)) return;
    if (m.skeleton) { skinWire(m); return; }
    m.edgesShareWithInstances = true;
    m.enableEdgesRendering(1.01, false, { useAlternateEdgeFinder: false }); // every edge: coplanar faces' too
    m.edgesColor = EDGE;
    edged.add(m);
    m.onDisposeObservable.addOnce(() => edged.delete(m));
  };
  const pending: AbstractMesh[] = [];
  scene.onNewMeshAddedObservable.add((m) => pending.push(m));
  let shown = false;
  const showEdges = (on: boolean) => {
    if (on === shown) return; shown = on;
    if (on) { for (const m of scene.meshes) edge(m as Mesh); return; }
    for (const m of edged) m.disableEdgesRendering();
    edged.clear();
    for (const w of skinWires.values()) w.dispose();
    skinWires.clear();
  };
  scene.onBeforeRenderObservable.add(() => {
    const on = mode === "shadedwire" && !o.game();
    showEdges(on);
    if (on) {
      // Babylon's edge lines are wide in clip space: a perspective line thins with distance (÷ w, ×50), an orthographic one
      // does not (×1000); kept near 1.2 screen pixels at the pivot
      const cam = o.camera(), px = (1.2 * (window.devicePixelRatio || 1) * 2) / Math.max(1, scene.getEngine().getRenderHeight());
      const w = cam.mode === Camera.ORTHOGRAPHIC_CAMERA ? 1000 * px : 50 * px * Math.max(0.01, o.distance());
      for (const m of edged) m.edgesWidth = w;
    }
    const added = pending.splice(0); // a mesh is added before its geometry: looked at a frame later
    if (on) for (const m of added) if (!m.isDisposed()) edge(m as Mesh);
    // the copy follows its mesh's visibility (a renderer turned off, the object made inactive)
    for (const [m, w] of skinWires) { w.isVisible = m.isVisible; w.setEnabled(m.isEnabled()); }
  });

  return {
    mode: () => mode,
    set(m) { mode = m; try { localStorage.setItem(KEY, m); } catch { /* this page only */ } },
    lighting: () => lit,
    setLighting(on) { lit = on; try { localStorage.setItem(LIT_KEY, on ? "1" : "0"); } catch { /* this page only */ } },
    effects: () => ({ ...fx }),
    setEffects(e) { fx = { ...e }; try { localStorage.setItem(FX_KEY, JSON.stringify(fx)); } catch { /* this page only */ } },
  };
}
