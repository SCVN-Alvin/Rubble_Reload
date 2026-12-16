// Kit (lifted from v2's editor/editor.ts). Edit mode (dev only: `yarn dev`, then ?edit). The same data builds the scene
// in an editable form (the project's main.ts: no thin instances, no static merge, game paused, intro off); this module
// adds selection, gizmos, the hierarchy, an inspector (transform, materials and the sun live, config) and saving back to
// the project's layout.json, materials.json and config.json through the dev server (build/vite.mjs, /__edit/save).
// The project says which layout nodes are the game camera, the sun and the camera shots, which effects to preview and
// which paths its code looks up (EditContext). Nothing here reaches the shipped build: the project imports it behind
// import.meta.env.DEV.
import { navSettings } from "../systems/navgrid";
import { navView } from "./navview";
import { setToonAmbient } from "../scene/environment";
import { setToonLinear } from "../scene/toon";
import { applyFog } from "../scene/fog";
import { someNames } from "./fields";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Node } from "@babylonjs/core/node";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Ray } from "@babylonjs/core/Culling/ray";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { gridKind, newToon, standardToToon } from "./materialform";
import { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Material } from "@babylonjs/core/Materials/material";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateCapsuleVertexData } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateLineSystem } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { Clips } from "../systems/anim";
import { parseShape, shapeName, shapeSpec } from "../scene/shapes";
import { SHAPE_TEXT } from "./shapetext";
import { stats } from "./stats";
import { drawProfiler, type DrawProfiler } from "./drawprofiler";
import { GizmoManager } from "@babylonjs/core/Gizmos/gizmoManager";
import { mapHumanoid, mergedRoles, defaultRig, readName, IK_LIMBS, REQUIRED, ROLES, type HumanRole, type RigFile } from "./humanoid";
import { mirrorPose } from "./mirror";
import type { LinesMesh } from "@babylonjs/core/Meshes/linesMesh";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import "@babylonjs/core/Culling/ray"; // scene.pick (side-effect module; the game itself never picks)
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import type { Effect } from "@babylonjs/core/Materials/effect";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import "@babylonjs/core/Shaders/postprocess.vertex";
import type { CharacterRig } from "../scene/assets";
import type { World } from "../scene/world";
import { OVERRIDE_KEYS, resolvePrefab, mergeOverrides, withOverride, withCompOverrides, resolveRefs, relativeRefs, type CompOverrides, type Layout, type LayoutNode, type TextDef, type PlacedNode, type PrefabOverride } from "../scene/layout";
import { GameCamera } from "../scene/camera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import type { Lighting } from "../scene/lighting";
import { WIND_DEFAULTS, setWind } from "../scene/wind";
import type { ScreenOutline } from "../scene/screenoutline";
import { BUILTIN_SPRITE, type Materials, type MaterialDef } from "../scene/materials";
import { addNode, ambiguous, sharesZones, applyTRS, badName, boundsOf, copyNode, deleteNode, duplicateNode, moveNode, pasteNode, type CopiedObject, readTRS, rebase, refreshBounds, renameNode, setActive, subtreeEntries, writeNode, zonesUnder, writeZone, zoneMatrix, type TRS } from "./serialize";
import { readKept, KEPT_KEY } from "./playinspector";
import { buildPanels, gridSizes, type ColliderView, type Panels, type RendererView, type SnapSteps } from "./ui";
import { formatLayout } from "../scene/layout-format.mjs";
import { SceneView, type SceneViewState } from "./sceneview";
import { GameFrame, GAME_SHAPES, type GameShape } from "./gameframe";
import { COMPONENT_SPECS, specOf, type FieldSpec } from "./componentspec";
import { physMat, PHYS_MAT_DEFAULTS } from "../systems/physmat";
import { lookRotation, type VirtualCameraDef } from "../systems/vcam";
import { VcamGuides } from "./vcamguides";
import { uiCanvas, type UiCanvas } from "./uicanvas";
import { pillHud } from "./uicanvasdata";
import { uiFileText, CANVAS_KEY } from "./uitune";
import { screenUi, type UiFile } from "../ui/screenui";
import { hideSplash, setTabIcon, NAME } from "./splash";
import { Wallet, fontFace, endCardSpec, pillIds, type EndCardDef, type MoneyDef } from "../systems/components";
import { EndCard } from "../ui/endcard";
// the project's own components' Inspector forms (src/components/<Name>.spec.ts, each calling defineComponentSpec): loaded
// here, in the edit mode only, so none of their words reaches the shipped game
import.meta.glob("/src/components/*.spec.ts", { eager: true });
import { componentDefaults, type ComponentDef } from "../systems/components";
import { CameraTools, HELPER_LAYER, type Shot } from "./cameratools";
import { BONE_STYLES, bonesView, characterOf, solveTwoBone, type BoneStyle } from "./bonesview";
import { aim, pairBones, retarget, type RetargetPair } from "./retarget";
import { liveWindow } from "./livewindow";
import { sceneAssetsWindow, type SceneAsset, type ThingValue, type ThingValues } from "./sceneassets";
import { meshThumb } from "./meshthumb";
import { palette } from "./palette";
import { installShortcuts, preferencesWindow } from "./preferences";
import { localeWindow } from "./localewindow";
import { strings as localeStrings, setStrings } from "../ui/locale";
import { mixerWindow } from "./mixerwindow";
import { undoHistoryWindow } from "./undohistory";
import { inspectorWindow, type PinInfo } from "./inspectorwindow";
import { editorBrush, type Brush } from "./brush";
import { timelineWindow } from "./timelinewindow";
import { Timelines, timelineLength, isTimeline } from "../scene/timeline";
import { editorHelp } from "./help";
import { dockHub, type DockApi } from "./floatwin";
import { BUILT_IN, currentLayout, writeLayout, savedLayouts, saveLayout, deleteLayout, layoutByName } from "./layouts";
import { editMode, setEditMode, basicShell, enterBasicLayout, leaveBasicLayout, seenSides, type ReadyItem } from "./basic";
import { loadConfigSpec, withSpec, type ConfigSpec } from "./configspec";
import type { LibReplace, LibReplaced } from "./project";
import { DRAW_MODES, drawModes, type DrawMode } from "./drawmode";
import { buildOptionsPane } from "./options";
import { buildNotesPane } from "./notes";
import { merge3 } from "./draftmerge";
import { ask, askChoice, askNumbers } from "./ask";
import { componentProblems, type CheckEnv } from "./componentchecks";
import { problemsButton, type Problem } from "./problems";
import { fromStudio, resendLost, saveDone, saveStarted, toStudio } from "./studio";
import { editHeaders, helloEditPage } from "./editpage";
import { vertexSnap, screenPoint } from "./vertexsnap";
import { surfaceDrag } from "./surfacedrag";
import { GroupPivot } from "./selection";
import { applyLeaves, changedLeaves, replaceIn } from "./leafdiff";
import { screenHandle } from "./screenhandle";
import { planeHandles } from "./gizmoplanes";
import { pauseKey, playKey, togglePausedAtStart } from "./playbar";
import { rotateRings } from "./playhandles";
import { effectIcons } from "./fxicons";
import { particleOutlines } from "./fxoutline";
import { pathGizmos, type RouteGizmo } from "./pathgizmo";
import { compGizmos, wireSphere, wireCone, wireBox, wireBoxTurned, wireFrustum, LIGHT_COLOR, BODY_COLOR, AUDIO_COLOR, CAMERA_COLOR, PROBE_COLOR, type WireLine } from "./compgizmo";
import { BODY_DEFAULTS, type BodyDef } from "../systems/body";
import { Line, parseShape as linePoints, type LineDef } from "../fx/line";
import { graphWindow } from "./graphwindow";
import { starterGraph, type ShaderGraph } from "../scene/shadergraph";
import { addLight, LIGHT_DEFAULTS, setPerObjectLimit, type LightDef } from "../scene/lights";
import { CAMERA_DEFAULTS, RENDER_TEXTURE_DEFAULTS, paint as paintPicture, type CameraDef, type RenderTextureDef } from "../scene/rendertex";
import { rtSettings } from "./rtsettings";
import { REFLECTION_PROBE_DEFAULTS, type ReflectionProbeDef } from "../scene/reflprobe";
import { LIGHTMAP_DEFAULTS, type LightingData } from "../scene/lightmap";
import { bakeLighting } from "./lightbake";
import { probeGroupPoints } from "../systems/components";
import { meshColliderShape } from "../systems/meshcollider";
import { Lod, LOD_DEFAULTS, type LodDef } from "../scene/lod";
import { gizmoOn, onGizmos, iconSize } from "./gizmos";
import { rectTool } from "./recttool";
import { spriteEditor } from "./spriteeditor";
import { fxOverlay } from "./fxoverlay";
import type { Effects, BurstDef } from "../fx/effectdata";
import { defaultParticles, fromBurst, isParticleDef, type ParticleDef } from "../fx/particledef";
import { defaultAudioSource, isAudioSource, PITCH_RANGE, type AudioSourceDef } from "../fx/audiosource";
import { askText, askSortingLayers } from "./ask";
import { layersAfter, type LayersState } from "./sortinglayers";
import { buildProject } from "./project";
import { draggedAsset, draggedAssets, dragChip, type Asset } from "./assetdrag";
import { animationWindow } from "./animwindow";
import { animatorWindow } from "./animatorwindow";
import { installHapticFlash } from "./hapticflash";
import { KeyClips, clipLength, controllerClipNames, controllerClips, originalClipNames, resolveController, groupLength, isLookProp, poseClip, rigClipsOf, type AnimatorRef, type AnimController, type AnimLibrary, type CodeLayer, type KeyClip, type KeyProp, type KeyTrack } from "../scene/keyclips";

/** a camera move of effects.json, shown under the Main Camera (the particles are FX objects in the hierarchy): it plays in
 * the Game view. `fields` (a plain object of numbers) shows as a form under it; every edit runs `changed` and marks the
 * project's effects file for saving (EditContext.effectsFile). */
export interface EditEffect { name: string; kind: "move"; note: string; run: (at: Vector3) => boolean | void; fields?: Record<string, unknown>; changed?: () => void; form?: "move" }

export interface EditContext {
  scene: Scene; engine: AbstractEngine; canvas: HTMLCanvasElement; world: World; layout: Layout;
  /** assets/render.json as loaded (its playable profile's bloom and grade: the Lighting tab's Post-processing) */
  render?: import("../scene/quality").RenderFile;
  /** the Render Textures and the Cameras that draw them (scene/rendertex.ts): the editor feeds its Cameras as edited */
  renderTextures?: import("../scene/rendertex").RenderTextures;
  /** the Reflection Probes (scene/reflprobe.ts): the editor feeds its own as edited */
  reflectionProbes?: import("../scene/reflprobe").ReflectionProbes;
  /** the baked lighting (scene/lightmap.ts) and laying new data on (Generate Lighting) */
  lightmaps?: import("../scene/lightmap").Lightmaps;
  applyLightmaps?: (data: import("../scene/lightmap").LightingData | null, picture: string | null) => void;
  /** the rigs' clips (stopped) and the rigs (the start call's `characters`): the Inspector's animation preview */
  clips?: AnimationGroup[]; rigs?: Map<string, CharacterRig>;
  /** the characters' first frames (start.ts: a start clip, an Animator's default state), posed in the Scene view */
  editPoses?: AnimationGroup[];
  camera: GameCamera; lighting: Lighting; materials: Materials;
  /** the screen-space outline pass (scene/screenoutline.ts): the Scene view shows it too, and a material edit updates it */
  screenOutline?: ScreenOutline;
  /** the objects the edit mode writes back (the same objects the game read: materials.json and config.json) */
  materialDefs: Record<string, MaterialDef>; config: Record<string, unknown>;
  /** layout nodes: the game camera, the sun, the follow target (Game view), the shots (the first is the follow view) */
  cameraPath: string; sunPath: string; followPath: string; shots: Shot[];
  /** config keys that size the game camera, with labels */
  cameraKeys: [string, string][];
  /** optional Config panel headings (before the key named) and hover hints per key (meaning, unit) */
  configSections?: [string, string][]; configHints?: Record<string, string>;
  /** Config labels (default: the key made readable) and slider ranges per number key */
  configLabels?: Record<string, string>; configRanges?: Record<string, [number, number]>;
  /** from the config's spec (assets/config.spec.json, configspec.ts): slider steps per key and the keys' display order */
  configSteps?: Record<string, number>; configOrder?: string[];
  /** the project's game sources (path → text, e.g. import.meta.glob(..., { query: "?raw" })) and the root names its
   * layout paths start with: string literals naming layout paths are protected from delete */
  sources: Record<string, string>; rootNames: string[];
  effects?: EditEffect[];
  /** the effects data the `fields` of the effects edit (assets/effects.json): written back on save */
  effectsFile?: object;
  /** the effects themselves: the layout's FX objects (nodes with `particles`) play from here when selected */
  fx?: Effects;
  /** the Animation window's clips and Animator Controllers (assets/animations, scene/keyclips.ts), edited in place */
  animations?: AnimLibrary;
  /** the project's textures (name → URL): the Material tab's texture slots pick from them */
  textureUrls?: Record<string, string>;
  /** the images a Sprite Renderer may draw (name → URL): the textures and the UI images (assets/ui), as Unity's Sprites */
  spriteUrls?: Record<string, string>;
  /** the option being edited (?option=): saves go into it, not into the project's files */
  option?: string | null;
  /** advances the effects while the game is paused */
  fxUpdate?: (dt: number) => void;
  /** the layer whose boxes block the player (systems/zones.ts; Bulldozer Master's "Wall", 6) and the project's layer
   * names (Unity's Tags and Layers), for the Collider section */
  wallLayer?: number; layerNames?: Record<number, string>;
  /** inactive objects shown from the start (the start call's edit.showInactive) */
  showInactive?: string[];
  /** the start call's static scenery (StartOptions.staticPaths, "Map/Ground/"): the game merges what lies under each into
   * one mesh by that path, so the objects they name keep their names (optional: without it they are not guarded) */
  staticPaths?: string[];
}

type Mode = "hand" | "move" | "rotate" | "scale" | "rect" | "all";
/** one undo step: an object's transform, or a data object's values (a material, the config, the sun) before and after */
/** what an object draws: its mesh, the model (glb) it comes from, its materials */
type MeshUse = { mesh?: string; fbx?: string; mats?: string[] };
type Edit = { path: string; before: TRS; after: TRS } | { data: DataKey; before: unknown; after: unknown }
  /** a change saved at once with the layout file (a duplicate, a delete, a rename): the file's text before and after it;
   * a rename's paths, so the camera moves and notes that name the object follow it back and forth */
  | { file: "layout"; before: string; after: string; label: string; rename?: PathChange | PathChange[] }
  /** one change to several selected objects at once (a drag of the group, a typed value, Active): undone together */
  | { many: ({ path: string; before: TRS; after: TRS } | { data: DataKey; before: unknown; after: unknown })[] }
  /** objects placed live (a model dropped in the view): their layout nodes and where they went in the list; undone by
   * taking them away, redone by placing them again, both at once without a save */
  | { placed: { nodes: LayoutNode[]; index: number }; label: string }
  /** objects taken away live (the Brush's erase): each one's layout nodes and where they were, in the order taken; undone
   * by putting them back (last first), redone by taking them again */
  | { unplaced: { nodes: LayoutNode[]; index: number }[]; label: string }
  /** Replace Asset (the Asset Library): objects' mesh, model and materials before and after, put on live, undone together */
  | { swap: { path: string; before: MeshUse; after: MeshUse }[]; label: string }
  /** a material put on an object live (dropped, or picked in its Mesh Renderer): its materials before and after */
  | { mats: { path: string; before?: string[]; after: string[] }; label: string }
  /** a pose in the edit view only (a model's bones moved with Record off: FK, IK, the feet held): never saved, not kept
   * over a reload (the bones are posed again then) */
  | { pose: { path: string; before: TRS; after: TRS }[]; label: string }
  /** Adjust's layer changed (an offset, a Target pinned, Discard): its offsets and pins before and after */
  | { adjust: { before: AdjustSnap; after: AdjustSnap }; label: string };
/** Adjust's layer as data: its offsets (a turn, a move) by node, its pinned IK limbs (their bones, the Target and the
 * Hint in the character's own space) */
type AdjustSnap = { offs: [string, { rot?: number[]; pos?: number[] }][]; pins: [string, { up: string; mid: string; target: number[]; pole?: number[] }][] };
/** the undo and redo stacks across the page reload a save causes (Vite reloads on a data file change), per tab */
const UNDO_KEY = "pk-edit-undo";
/** a message for the status bar after that reload (what was just duplicated, deleted, undone) */
const MSG_KEY = "pk-edit-msg";
// (with its time: a save that wrote nothing the game imports reloads nothing, and its message must not turn up at a later reload)
const carry = (text: string) => { try { sessionStorage.setItem(MSG_KEY, JSON.stringify({ text, at: Date.now() })); } catch { /* not kept */ } };
/** a layout path that became another (a rename, a move under a new parent): what names it follows it, both ways */
type PathChange = { from: string; to: string };
/** a data object the edit mode changes in place: "material:<name>", "config", "light" */
type DataKey = string;
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";
const STATE_KEY = "pk-edit-state";
/** the rotate rings' radius on screen, in CSS px (Unity's rotate tool is about this size at any window size) */
const RING_PX = 60;

export function startEditor(ctx: EditContext) {
  installHapticFlash(); // (a haptic shown in the Game view while the game plays: hapticflash.ts)
  installShortcuts(); // (Preferences › Shortcuts: keys set again turned into the commands' own, before any listener below)
  // the browser's tab says which page it is: this project's editor, beside its play-test and its game
  if (!/ · Re:Forge$/.test(document.title)) document.title = `${document.title || "Playable"} · ${NAME}`;
  setTabIcon(); // (its mark on the tab: told apart from the game's and the play-test's tabs)
  const { scene, canvas, world, layout, camera } = ctx;
  const materialDefs = ctx.materialDefs, configDefaults = ctx.config;
  const { cameraPath: MAIN_CAMERA, sunPath: SUN, shots: SHOTS } = ctx;
  const ui = document.getElementById("ui");
  if (ui) ui.style.display = "none"; // the game's DOM (joystick, money pill, labels) is not edited here
  // the view fills the space between the panels (ui.ts: the toolbar's height and the panels' widths as CSS variables;
  // project.ts: the status bar and the Project panel under it, --ed-bottom); it follows a panel drag or a toolbar that
  // wraps, not only a window resize
  const L = "var(--ed-left, 270px)", R = "var(--ed-right, 300px)", T = "calc(var(--ed-top, 34px) + var(--ed-vbar, 0px))", B = "var(--ed-bottom, 24px)";
  Object.assign(canvas.style, { position: "fixed", left: L, right: R, top: T, bottom: B, width: `calc(100% - ${L} - ${R})`, height: `calc(100% - ${T} - ${B})` });
  ctx.engine.resize();
  // Unity's Scene view (sceneview.ts): free camera, scene gizmo, Scene / Game switch
  const view = new SceneView(scene, canvas, camera, { top: T, right: R });
  // Unity's Stats, over the view's top left beside the tool column (stats.ts)
  // the Draw calls window (drawprofiler.ts), from the Stats list: a click on a name selects that object
  let drawsWin: DrawProfiler | null = null;
  const statsBox = stats(ctx.engine, scene, { top: `calc(${T} + 6px)`, left: `calc(${L} + 44px)` }, "edit view: the editor's helpers count too; the game's own numbers: Play",
    () => { drawsWin ??= drawProfiler({ engine: ctx.engine, scene, world, select: (p) => { const pn = world.byPath.get(p); if (pn) select(pn); },
      note: "One frame of the edit view: the editor's helpers (zones, grid, outlines, the gizmo) draw too; the game's own draws: Play › Stats. Click a name to select it." }); drawsWin.open(); });
  ctx.screenOutline?.attach(view.camera);
  // the Game view's screen shape (gameframe.ts): the game camera on a phone-shaped part of the view, sized as on the phone
  const gameFrame = new GameFrame(ctx.engine, canvas, camera, { left: L, right: R, top: T, bottom: B });
  const fitGame = () => gameFrame.fit(view.game);
  const fit = () => { ctx.engine.resize(); fitGame(); };
  fit();
  new ResizeObserver(fit).observe(canvas);
  // a window "resize" (a real one, or the Canvas layer's as a phone shape shows) lets the start call size the game camera
  // to the whole canvas: the phone's own size put back after it, so the Game view is not stretched (Tyler, 2026-11-30:
  // "bị lỗi stretch màn hình khi chuyển sang gameview"; heard after the start call's listener, set up before this one)
  addEventListener("resize", () => fitGame());
  // every view change, whoever makes it (the switch, F leaving the Game view, a camera move entering it): the frame and the
  // switch's label follow
  view.onChange = () => { fitGame(); panels?.setView(view.game); saveState(); };
  const playerTarget = () => world.nodes.get(ctx.followPath)?.getAbsolutePosition() ?? camera.target;
  const viewCam = () => (view.game ? camera.camera : view.camera);
  // Unity's Draw Mode (drawmode.ts): the Scene view's Shaded / Wireframe / Shaded Wireframe; the editor's helpers,
  // the effects' own meshes and the drag ghosts keep their look
  const draw = drawModes(scene, {
    camera: () => view.camera, game: () => view.game, distance: () => view.dist, fog: () => layout.render.fog,
    content: (m) => !(m.layerMask & HELPER_LAYER) && !/^(edit:|fx:|chunks:)/.test(m.name),
  });
  // the game camera as an object, its shots and preview; the light node as the sun (cameratools.ts)
  const cams = new CameraTools(scene, world, layout, camera, ctx.lighting, ctx.materials, viewCam, { cameraPath: MAIN_CAMERA, sunPath: SUN, shots: SHOTS });
  cams.shotsGizmo = () => gizmoOn("shots"); // the Gizmos menu (gizmos.ts)
  // the Cinemachine Cameras (systems/vcam.ts): a selected one's view in the corner, their footprints with the shots'
  // (as the game works them out: its Tracking Target or its own object, its rotation or the game's angle, its lens)
  const vcamDef = (path: string) => {
    try { const pn = world.byPath.get(path), s = pn && slotsOf(pn).find((x) => x.def.type === "CinemachineCamera"); return s ? { ...(componentDefaults("CinemachineCamera") as object), ...s.def } as unknown as VirtualCameraDef : null; }
    catch { return null; } // (asked before the components are read: none yet)
  };
  cams.vcamView = (path, aspect = 9 / 16) => {
    const d = vcamDef(path), n = world.nodes.get(path); if (!d || !n) return null;
    const t = (d.follow ? world.nodes.get(d.follow) : null) ?? n, e = layout.render.camera.euler;
    n.computeWorldMatrix(true);
    let rot = d.useRotation ? n.absoluteRotationQuaternion.clone() : Quaternion.FromEulerAngles(e[0] * Math.PI / 180, e[1] * Math.PI / 180, e[2] * Math.PI / 180);
    let target = t.getAbsolutePosition().clone();
    // (a Look At Target: turned toward it from where it stands, centred on it; the noise is the game's alone)
    const look = d.lookAt ? world.nodes.get(d.lookAt) : undefined;
    let from: Vector3 | undefined, at: Vector3 | undefined;
    if (look) { at = look.getAbsolutePosition().clone(); from = target; const q = lookRotation(from, at); target = at.clone(); if (q) rot = q; }
    // (its lens and Screen Position on a screen of this shape: the game's rule, a 9:16 portrait one for the corner preview)
    const size = GameCamera.sizeFor(aspect * 1000, 1000, { portrait: d.sizePortrait > 0 ? d.sizePortrait : camera.sizes.portrait, landscape: d.sizeLandscape > 0 ? d.sizeLandscape : camera.sizes.landscape });
    const sx = Number(d.screenX) || 0, sy = Number(d.screenY) || 0;
    if (sx || sy) target.subtractInPlace(Vector3.Right().applyRotationQuaternion(rot).scale(sx * 2 * size * aspect)).subtractInPlace(Vector3.Up().applyRotationQuaternion(rot).scale(sy * 2 * size));
    return look ? { target, rot, size, from, look: at } : { target, rot, size };
  };
  // (looked for twice a second, not each frame: a big scene's every object's components)
  let vcamList: string[] = [], vcamAt = -1e9;
  cams.vcamPaths = () => {
    const now = performance.now(); if (now - vcamAt < 500) return vcamList; vcamAt = now;
    try { vcamList = world.placed.filter((x) => !x.bone && slotsOf(x).some((c) => c.def.type === "CinemachineCamera")).map((x) => x.path); } catch { vcamList = []; }
    return vcamList;
  };
  // Unity's Cinemachine Game View Guides (vcamguides.ts): a Cinemachine Camera selected in the Game view shows its own view
  // (Unity's Solo: the edit mode runs no Brain to pick a live one) with its Screen Position, its target and, with a Look At
  // Target, its Dead and Soft Zones over the frame; a drag there sets the fields as the Inspector does (one undo step)
  const guides = new VcamGuides((e, done, what) => {
    setCompFields("CinemachineCamera", () => e as Record<string, unknown>, what, () => Object.keys(e), !done);
    if (done) showComponents();
  });
  let soloOf: string | null = null, soloWas: Vector3 | null = null;
  const share = (v: unknown, or: number) => (typeof v === "number" && Number.isFinite(v) ? v : or);
  scene.onBeforeRenderObservable.add(() => {
    const p = view.game && selected && !selected.bone && selection.length <= 1 ? selected.path : null;
    const d = p ? vcamDef(p) : null, v = p && d ? cams.vcamView(p, camera.aspect) : null;
    if (!p || !d || !v) {
      if (soloOf !== null) { camera.setRotation(null); camera.setSizeOverride(null); if (view.game && soloWas) camera.target.copyFrom(soloWas); camera.update(); }
      const was = soloOf; soloOf = null; soloWas = null; guides.show(null, null);
      if (was !== null) gizmos.attachToNode(gizmoTarget());
      return;
    }
    if (soloOf === null) soloWas = camera.target.clone();
    if (soloOf !== p) { soloOf = p; gizmos.attachToNode(null); }
    camera.target.copyFrom(v.target); camera.setRotation(v.rot); camera.setSizeOverride(v.size); camera.update();
    // (its target where this camera sees it: the Look At Target, else the Tracking Target, else its own object)
    const tn = (d.lookAt ? world.nodes.get(d.lookAt) : undefined) ?? (d.follow ? world.nodes.get(d.follow) : undefined) ?? world.nodes.get(p);
    let target: [number, number] | null = null;
    if (tn) {
      const c = camera.camera; c.computeWorldMatrix();
      const at = tn.getAbsolutePosition(), ahead = Vector3.Dot(at.subtract(c.position), c.getDirection(Vector3.Forward())) > 0;
      const q = Vector3.TransformCoordinates(at, c.getViewMatrix(true).multiply(c.getProjectionMatrix(true)));
      if (ahead && Number.isFinite(q.x) && Number.isFinite(q.y)) target = [q.x / 2, q.y / 2];
    }
    const cr = canvas.getBoundingClientRect(), fr = gameFrame.rect ?? [0, 0, canvas.clientWidth, canvas.clientHeight];
    guides.show([cr.left + fr[0], cr.top + fr[1], fr[2], fr[3]], {
      name: p, screenX: share(d.screenX, 0), screenY: share(d.screenY, 0), target,
      zones: d.lookAt ? { deadWidth: share(d.deadWidth, 0), deadHeight: share(d.deadHeight, 0), softWidth: share(d.softWidth, 0.8), softHeight: share(d.softHeight, 0.8) } : null,
    });
  });

  // 1. the authored pose: stop every clip and put every node back at its layout transform
  for (const g of scene.animationGroups) g.stop();
  for (const n of world.placed) { const t = world.nodes.get(n.path); if (t) applyTRS(t, { pos: n.pos, rot: n.rot, scl: n.scl }); }
  for (const m of scene.meshes) m.isPickable = true;
  // 1b. a character stands in its first frame (its start clip, or its Animator's default state, as the game starts it): its
  // layout pose (the rig's own, a model bound in two poses bent at the wrists) comes back while one of its bones is
  // selected or a rig tool works on it, so what is edited and saved is that pose (Tyler, 2026-12-09: the hands "gãy")
  const shownPose = new Map<string, AnimationGroup>(), resting = new Map<string, AnimationGroup>();
  /** its first frame on its nodes, each value worked out from its keys (a group started and stopped again gives another) */
  /** each character's own pose, kept as it stood before its first frame was put on (a bone posed in the edit view, Record
   * off, is never saved: the node is all there is of it) */
  const ownPose = new Map<string, Map<TransformNode, TRS>>();
  const poseAt = (g: AnimationGroup, character: string) => {
    const keep = new Map<TransformNode, TRS>(); for (const b of world.bones.values()) if (b.character === character) keep.set(b.node, readTRS(b.node));
    ownPose.set(character, keep);
    for (const ta of g.targetedAnimations) {
      const v = ta.animation.evaluate(g.from), path = ta.animation.targetPropertyPath; let o = ta.target as Record<string, unknown>;
      for (let i = 0; i < path.length - 1 && o; i++) o = o[path[i]] as Record<string, unknown>;
      if (!o) continue;
      const k = path[path.length - 1], cur = o[k] as { copyFrom?: (x: unknown) => void } | undefined;
      if (cur && typeof cur.copyFrom === "function" && v && typeof v === "object") cur.copyFrom(v); else o[k] = v;
    }
  };
  {
    const charOf = new Map<unknown, string>(); for (const b of world.bones.values()) charOf.set(b.node, b.character);
    for (const g of ctx.editPoses ?? []) {
      const ch = g.targetedAnimations.map((ta) => charOf.get(ta.target)).find((c) => !!c); if (!ch || shownPose.has(ch)) continue;
      shownPose.set(ch, g); poseAt(g, ch);
    }
  }
  /** the character's own pose back (its first frame let go); true when it stood in one */
  const restPose = (character: string | null | undefined) => {
    const g = character ? shownPose.get(character) : undefined; if (!g || !character) return false;
    shownPose.delete(character); resting.set(character, g);
    for (const [node, trs] of ownPose.get(character) ?? []) applyTRS(node, trs);
    return true;
  };
  /** the Animation window shows a clip (its playhead owns the pose; the window is made further down) */
  const windowClip = () => { try { return !!animWin.objectPath() && !!animWin.clipInfo(); } catch { return false; } };
  /** its first frame again (none of its bones selected now) */
  const standAgain = (keep: string | null | undefined) => {
    for (const [ch, g] of [...resting]) { if (ch === keep) continue; resting.delete(ch); shownPose.set(ch, g); poseAt(g, ch); }
  };

  // 2. zones as wireframes, parented to their node so they follow a move (zones are stored in world space), each drawn as
  // its own shape (a box, a capsule, a sphere), as Unity's. The colour says what the game does with it (systems/zones.ts):
  // Unity's collider green (a Rigidbody's shape, an area the game tests), orange where it blocks the player (a box or a
  // capsule on the Wall layer, whatever its Is Trigger: in Bulldozer Master every wall is a trigger collider), grey off or
  // not used (a sphere without a Rigidbody). An area is tested by its world-aligned bounds: where those are not its shape
  // (a capsule, a turned box) they show too, faint (Tyler, 2026-12-03: "màu sắc của các khối collider có đang đồng nhất
  // với nhau không?" → Unity's green, the walls orange)
  const WALL = ctx.wallLayer ?? 6;
  // the Nav Grid (navview.ts): where the components' walkers can go, in the Scene view when the Gizmos menu has it on
  // (what moves in the game is never an obstacle: the player, a ball, a Rigidbody, a walker; the game leaves them out too)
  const MOVERS = new Set(["PlayerController", "Ball", "Rigidbody", "Helper", "Patrol", "Customers", "EnemySpawner", "Tween"]);
  const movingRoots = () => [world.nodes.get(ctx.followPath), ...world.placed.filter((pn) => (pn.source?.components ?? pn.components ?? []).some((c) => MOVERS.has((c as { type: string }).type))).map((pn) => world.nodes.get(pn.path))].filter((n): n is TransformNode => !!n);
  const nav = navView({ scene, layout: () => layout, wallLayer: WALL, layerMask: HELPER_LAYER, on: () => !view.game && gizmoOn("navgrid"),
    moving: (() => { let roots: TransformNode[] = [], at = -1; return (m: AbstractMesh) => { const f = scene.getFrameId(); if (f !== at) { at = f; roots = movingRoots(); } return roots.some((n) => m === n || m.isDescendantOf(n)); }; })() });
  type Zone = Layout["zones"][number];
  // (a Rigidbody's: read from the layout as the game reads it, zones.ts)
  // (worked out once a frame: zoneBody and zoneChosen run for every zone every frame, and searched every object or every
  // selected one for each, its count squared on a big scene: the second review of 2026-12-03)
  let bodyPaths = new Set<string>(), bodyAt = -1, chosenPaths = new Set<string>(), chosenAt = -1;
  const bodiesNow = () => { const f = scene.getFrameId(); if (f !== bodyAt) { bodyAt = f; bodyPaths = new Set(layout.nodes.filter((n) => n.components?.some((c) => c.type === "Rigidbody")).map((n) => n.path)); } return bodyPaths; };
  const zoneBody = (z: Zone) => !z.trigger && bodiesNow().has(z.path);
  const zoneUse = (z: Zone): "blocks" | "area" | "body" | "off" => {
    if (!(z.enabled && z.active)) return "off";
    if (zoneBody(z)) return "body";
    // (as systems/zones.ts reads them: a box on the Wall layer blocks whatever Is Trigger says; a capsule is an area when Is
    // Trigger, else blocks on the Wall layer and is nothing elsewhere; a Mesh Collider blocks on the Wall layer unless Is Trigger)
    if (z.type === "sphere") return "off";
    if (z.type === "capsule") return z.trigger ? "area" : z.layer === WALL ? "blocks" : "off";
    if (z.type === "mesh") return z.layer === WALL && !z.trigger ? "blocks" : "area";
    return z.layer === WALL ? "blocks" : "area";
  };
  /** a Capsule Collider's wireframe in its own frame (Unity's: its Height end to end, round ends included; along its
   * Direction), made again when its numbers change */
  const capsuleGeometry = (shape: Mesh, z: Zone) => {
    const r = Math.max(0.005, z.radius ?? 0.5), h = Math.max(2 * r, z.height ?? 2), dir = z.direction ?? 1, key = `${r}|${h}|${dir}`, md = shape.metadata as { cap?: string };
    if (md.cap === key) return false;
    CreateCapsuleVertexData({ radius: r, height: h, tessellation: 12, capSubdivisions: 4, subdivisions: 1, orientation: [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)][dir] }).applyToMesh(shape);
    md.cap = key; return true;
  };
  /** a Mesh Collider's gizmo in the zone's own frame. Blocking (the Wall layer, not a trigger): what the game stops movers
   * by (systems/meshcollider.ts, the same reading): each segment a frame standing from the lowest to the highest point its
   * faces reach, so the heights a player jumps over or walks under show (Tyler, 2026-12-04), Convex its hull; otherwise
   * (an area, a body's) its object's meshes as a wireframe, Unity's look. Made again when that choice or Convex changes;
   * true when it was */
  const meshColliderGeometry = (shape: Mesh, z: Zone, root: TransformNode): boolean => {
    const node = world.nodes.get(z.path); if (!node) return false;
    const segsMode = zoneUse(z) === "blocks" && !z.trigger, key = segsMode ? `segs:${!!z.convex}` : "mesh", md = shape.metadata as { mc?: string };
    if (md.mc === key) return false;
    md.mc = key;
    const inv = root.computeWorldMatrix(true).clone().invert(), P: number[] = [], I: number[] = [];
    const put = (x: number, y: number, z2: number) => { const v = Vector3.TransformCoordinates(new Vector3(x, y, z2), inv); P.push(v.x, v.y, v.z); return P.length / 3 - 1; };
    if (segsMode) {
      // (each frame two triangles, its diagonal drawn too, as Unity's collider wireframe: a triangle folded flat onto one
      // edge is not drawn by Babylon's wireframe)
      const segs = meshColliderShape(node, { convex: !!z.convex });
      for (let i = 0; i + 5 < segs.length; i += 6) {
        const [ax, az, bx, bz, y0, y1] = [segs[i], segs[i + 1], segs[i + 2], segs[i + 3], segs[i + 4], segs[i + 5]];
        const a0 = put(ax, y0, az), b0 = put(bx, y0, bz), b1 = put(bx, y1, bz), a1 = put(ax, y1, az);
        I.push(a0, b0, b1, a0, b1, a1);
      }
    } else {
      const own = node as unknown as AbstractMesh, list = [...(typeof own.getTotalVertices === "function" ? [own] : []), ...node.getChildMeshes(false)];
      for (const me of list) {
        if (me.name.startsWith("edit:") || me.skeleton || !me.getTotalVertices()) continue;
        const pos = me.getVerticesData("position"); if (!pos) continue;
        const idx = me.getIndices(), m = me.computeWorldMatrix(true), base = P.length / 3, n = pos.length / 3;
        for (let k = 0; k < n; k++) { const v = Vector3.TransformCoordinates(new Vector3(pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]), m); put(v.x, v.y, v.z); }
        if (idx && idx.length) for (const i of idx) I.push(base + i); else for (let k = 0; k + 2 < n; k += 3) I.push(base + k, base + k + 1, base + k + 2);
      }
    }
    if (!P.length) return false; // (nothing drawn to show: left as it was)
    const vd = new VertexData(); vd.positions = P; vd.indices = I; vd.applyToMesh(shape, true);
    return true;
  };
  const zoneMat = (c: Color3) => { const m = new StandardMaterial("edit:zone", scene); m.wireframe = true; m.emissiveColor = c; m.disableLighting = true; return m; };
  const GREEN = new Color3(0.569, 0.957, 0.545); // Unity's collider gizmo (145, 244, 139)
  const mats = { area: zoneMat(GREEN), body: zoneMat(GREEN), blocks: zoneMat(new Color3(1, 0.55, 0.1)), off: zoneMat(new Color3(0.5, 0.5, 0.5)) };
  const boundsMat = zoneMat(GREEN); boundsMat.alpha = 0.3;
  // a selected object's colliders (its own and those of what it holds), Unity's way of showing what is chosen when there
  // is no mesh to outline: the same hue, its edges drawn thick (Tyler, 2026-12-01: "mấy cái ô wireframe này cũng nên có
  // outline để mình biết mình đang chọn cái gì"). The hue at full saturation and a little darker (2026-12-04: lightened, a
  // chosen collider all but vanished on a white block); grey (off) a dark grey: seen on the white blocks and on a dark floor
  const vivid = (c: Color3) => { const h = c.toHSV(); return h.g < 0.05 ? new Color3(0.32, 0.32, 0.32) : Color3.FromHSV(h.r, 1, 0.88); };
  const chosenGreen = zoneMat(vivid(GREEN));
  const chosenMats = { area: chosenGreen, body: chosenGreen, blocks: zoneMat(vivid(mats.blocks.emissiveColor)), off: zoneMat(vivid(mats.off.emissiveColor)) };
  /** `bounds`: an area's world-aligned bounds where they are not its shape (made when first needed) */
  const zoneRoots: { z: Zone; root: TransformNode; shape: Mesh; loaded: ReturnType<TransformNode["computeWorldMatrix"]>; bounds?: Mesh }[] = [];
  let editingIndex = -1; // the zone Edit Collider is on (set with its handles)
  const editingZone = (zr: (typeof zoneRoots)[number]) => editingIndex >= 0 && zoneRoots[editingIndex] === zr;
  /** a zone of a selected object, or of one under it (drawn bright; read before the selection exists: none) */
  const zoneChosen = (z: Zone) => {
    try {
      const f = scene.getFrameId(); if (f !== chosenAt) { chosenAt = f; chosenPaths = new Set(selection.map((s) => s.path)); }
      if (!chosenPaths.size) return false;
      // (the zone's object or one above it selected)
      for (let p = z.path; p; p = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "") if (chosenPaths.has(p)) return true;
      return false;
    } catch { return false; }
  };
  // painted again as the selection changes (the zones chosen before and now)
  let zonesChosen = new Set<number>();
  scene.onBeforeRenderObservable.add(() => {
    if (!zonesChosen.size && !(() => { try { return selection.length; } catch { return 0; } })()) return;
    const now = new Set<number>(); zoneRoots.forEach((zr, i) => { if (zoneChosen(zr.z)) now.add(i); });
    if (now.size === zonesChosen.size && [...now].every((i) => zonesChosen.has(i))) return;
    for (const i of new Set([...now, ...zonesChosen])) paintZone(zoneRoots[i]);
    zonesChosen = now;
  });
  /** show a zone as the game will use it: its colour, and an area as its world bounds (followed every frame while it moves) */
  const paintZone = (zr: (typeof zoneRoots)[number]) => {
    const { z, root, shape } = zr, use = zoneUse(z), chosen = zoneChosen(z);
    shape.material = (chosen ? chosenMats : mats)[use];
    shape.parent = root; shape.rotationQuaternion = null; shape.rotation.setAll(0);
    let remade = false;
    if (z.type === "box") shape.scaling.set(z.size![0], z.size![1], z.size![2]);
    else if (z.type === "mesh") { remade = meshColliderGeometry(shape, z, root); shape.scaling.setAll(1); } // (its own meshes, as they are)
    else if (z.type === "capsule") { remade = capsuleGeometry(shape, z); shape.scaling.setAll(1); }
    else shape.scaling.setAll((z.radius ?? 0.5) / ((shape.metadata as { r0?: number }).r0 || 0.5)); // made at its loaded radius
    if (z.type === "mesh") shape.position.setAll(0); else shape.position.set(z.center[0], z.center[1], z.center[2]);
    // chosen: its edges thick (a box's twelve; a capsule's or a sphere's every line, made again with a new capsule)
    if (chosen) {
      if (remade && shape.edgesRenderer) shape.disableEdgesRendering();
      // (a Mesh Collider's frames: each one's outline, its diagonal left thin, two faces of one plane)
      if (!shape.edgesRenderer) shape.enableEdgesRendering(0.95);
      shape.edgesWidth = z.type === "box" ? 6 : 4; const c = chosenMats[use].emissiveColor; shape.edgesColor.set(c.r, c.g, c.b, 1);
    } else if (shape.edgesRenderer) shape.disableEdgesRendering();
  };
  /** an object's colliders painted again (a Rigidbody added or taken off: its shape's colour) */
  const repaintZonesOf = (path: string) => { for (const zr of zoneRoots) if (zr.z.path === path) paintZone(zr); };
  /** an area's world-aligned bounds are not its shape: a capsule, a sphere, a box turned off the world's axes */
  const offAxis = (zr: (typeof zoneRoots)[number]) => {
    if (zr.z.type !== "box") return true;
    const m = zr.root.computeWorldMatrix(true).m;
    return [0, 4, 8].some((r) => [m[r], m[r + 1], m[r + 2]].filter((x) => Math.abs(x) > 1e-4).length !== 1);
  };
  // an area's bounds (what the game tests) followed every frame while it moves, faint, where they are not its shape
  scene.onBeforeRenderObservable.add(() => {
    zoneRoots.forEach((zr, i) => {
      const want = zoneUse(zr.z) === "area" && zr.root.isEnabled() && zr.shape.isEnabled() && zr.shape.isVisible && !editingZone(zr) && offAxis(zr);
      if (!want) { if (zr.bounds?.isEnabled()) zr.bounds.setEnabled(false); return; }
      if (!zr.bounds) {
        const b = CreateBox(`edit:areabounds:${i}`, { size: 1 }, scene);
        b.material = boundsMat; b.isPickable = false; b.layerMask = HELPER_LAYER; b.renderingGroupId = 1; b.metadata = { path: zr.z.path, bounds: i };
        zr.bounds = b;
      }
      zr.bounds.setEnabled(true);
      const b = boundsOf(zr.z, zr.root.computeWorldMatrix(true));
      zr.bounds.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
      zr.bounds.scaling.set(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
    });
  });
  layout.zones.forEach((z, i) => {
    const root = new TransformNode(`edit:zone:${i}`, scene);
    const zw = zoneMatrix(z);
    const node = world.nodes.get(z.path);
    const local = node ? zw.multiply(node.computeWorldMatrix(true).clone().invert()) : zw;
    const s = new Vector3(), q = new Quaternion(), p = new Vector3();
    local.decompose(s, q, p);
    root.position.copyFrom(p); root.rotationQuaternion = q; root.scaling.copyFrom(s);
    root.parent = node ?? null;
    const shape = z.type === "box" ? CreateBox(`edit:zonebox:${i}`, { size: 1 }, scene) : z.type === "mesh" ? new Mesh(`edit:zonemesh:${i}`, scene) : z.type === "capsule" ? new Mesh(`edit:zonecapsule:${i}`, scene) : CreateSphere(`edit:zonesphere:${i}`, { diameter: 2 * z.radius!, segments: 8 }, scene);
    shape.metadata = { path: z.path, zone: i, r0: z.radius };
    if (z.type === "capsule") capsuleGeometry(shape, z);
    shape.layerMask = HELPER_LAYER; // Scene view only
    shape.renderingGroupId = 1;
    const zr = { z, root, shape, loaded: root.computeWorldMatrix(true).clone() };
    zoneRoots.push(zr);
    paintZone(zr);
  });
  const setZonesVisible = (v: boolean) => { for (const { root, shape } of zoneRoots) { root.setEnabled(v); shape.setEnabled(v); } };
  // a zone is on when its object and every parent are active (Unity's activeInHierarchy, as the export wrote it); what the
  // export says beyond that (a collider switched off on its own) is kept
  const chainActive = (p: string) => { for (let q: string | null = p; q; q = q.includes("/") ? q.slice(0, q.lastIndexOf("/")) : null) { const x = world.byPath.get(q); if ((x?.source ?? x)?.active === false) return false; } return true; }; // a part's own flag (its override) too
  const zoneOwnActive = new Map(layout.zones.map((z) => [z, z.active || !chainActive(z.path)]));

  // 3. selection: a click selects the clicked object's node; inside a prefab, its instance root
  let panels: Panels | null = null; // built in step 8, after the gizmos exist
  let notesRefresh: () => void = () => {}; // the Notes tab shows the selection's notes (set once it exists)
  let selected: PlacedNode | null = null;
  // the whole selection (Shift / ⌘ + click adds or removes one, Unity's way); `selected` is its active object, the last
  // clicked: the Material, Collider and Notes tabs, the camera preview, Select parent and vertex snap's grab use it
  let selection: PlacedNode[] = [];
  const editable = (pn: PlacedNode | undefined) => (pn?.instanceRoot ? world.byPath.get(pn.instanceRoot) : pn) ?? null;
  const resolve = (mesh: AbstractMesh | null): PlacedNode | null => {
    for (let n: Node | null = mesh; n; n = n.parent) {
      const p = (n.metadata as { path?: string } | null)?.path;
      const pn = p ? editable(world.byPath.get(p)) : null;
      if (pn && world.nodes.get(pn.path)) return pn;
    }
    return null;
  };
  // the selection's orange outline, Unity's way: the selected meshes are drawn white into a mask texture (from the Scene camera),
  // and a post-process on the Scene camera only paints a thin orange line on the pixels just outside the mask. So it is the
  // outer edge of the whole selection (no lines between its parts), a constant width on screen at any zoom, and the Game view
  // (a different camera) never has it. A mesh that is an instance (a crate) is drawn through a helper under it that shares its
  // geometry, since the mask would draw every instance of the source otherwise.
  const OUTLINE = new Color3(1, 0.55, 0.05);
  const OUTLINE_PX = 2; // CSS pixels
  ShaderStore.ShadersStore["editOutlineFragmentShader"] = `
    precision highp float;
    varying vec2 vUV;
    uniform sampler2D textureSampler;
    uniform sampler2D maskSampler;
    uniform vec2 texel;
    uniform float radius;
    uniform vec3 lineColor;
    void main(void) {
      vec4 base = texture2D(textureSampler, vUV);
      float a = 0.0;
      if (texture2D(maskSampler, vUV).r < 0.5) {
        for (int i = 0; i < 16; i++) {
          float t = 6.2831853 * float(i) / 16.0;
          vec2 d = vec2(cos(t), sin(t)) * texel;
          a = max(a, texture2D(maskSampler, vUV + d * radius).r);
          a = max(a, texture2D(maskSampler, vUV + d * radius * 0.5).r);
        }
      }
      gl_FragColor = vec4(mix(base.rgb, lineColor, a), base.a);
    }`;
  let maskMat: StandardMaterial | null = null, hiddenMat: StandardMaterial | null = null, maskRT: RenderTargetTexture | null = null, outlinePP: PostProcess | null = null;
  const helpers: Mesh[] = [];
  // the mask target and the outline pass are made once and kept (on the Scene view's camera): a new selection only gives
  // the mask its meshes. Made again at every selection, the pass was disposed and remade inside the camera's chain of
  // post-processes (after the screen outline's) in one frame, and now and then the frame never reached the screen: the
  // Scene view showed only its clear colour (Tyler's "Scene trống" after a click on a Hierarchy row, 2026-11-25)
  const clearOutline = () => {
    if (maskRT) { maskRT.renderList = []; maskRT.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE; maskRT.resetRefreshCounter(); } // cleared once, then left
    for (const h of helpers) h.dispose(); helpers.length = 0;
  };
  const outlineMeshes = (meshes: AbstractMesh[]) => {
    const list: Mesh[] = [];
    if (!maskMat) { maskMat = new StandardMaterial("edit:outlinemask", scene); maskMat.emissiveColor = Color3.White(); maskMat.disableLighting = true; maskMat.backFaceCulling = false; }
    if (!hiddenMat) { hiddenMat = new StandardMaterial("edit:outlinehidden", scene); hiddenMat.disableColorWrite = true; hiddenMat.disableDepthWrite = true; }
    for (const m of meshes) {
      if (m instanceof InstancedMesh) {
        const g = m.sourceMesh.geometry; if (!g) continue;
        const h = new Mesh("edit:outline", scene); g.applyToMesh(h);
        h.parent = m; h.isPickable = false;
        h.material = hiddenMat; // in the main pass it draws nothing (no colour, no depth); the mask draws it white
        helpers.push(h); list.push(h);
      } else if (m instanceof Mesh && m.getTotalVertices()) list.push(m);
    }
    if (!list.length) return;
    if (!maskRT) {
      const rt = (maskRT = new RenderTargetTexture("edit:selmask", { ratio: 1 }, scene, false));
      rt.clearColor = new Color4(0, 0, 0, 1);
      rt.renderParticles = rt.renderSprites = false; // Babylon draws every particle system into a target: the dust drew as selected
      // never the camera's post-processes on the mask: Babylon runs them on a target whose camera is not the scene's active
      // one (the Scene view's never is: the game's camera is), and the outline's reads this very mask. While anything was
      // selected, WebGL said "Feedback loop formed between Framebuffer and active Texture" on every frame (found on a real
      // playable in Basic, 2026-11-24; the outline looked the same, as the driver let the read go)
      rt.useCameraPostProcesses = false;
      scene.customRenderTargets.push(rt);
    }
    const rt = maskRT;
    rt.activeCamera = view.camera; rt.renderList = list; rt.refreshRate = 1;
    rt.setMaterialForRendering(list, maskMat);
    // the pass on the Scene view's camera, made again only if that camera is another one
    if (outlinePP && outlinePP.getCamera() !== view.camera) { outlinePP.dispose(); outlinePP = null; }
    if (!outlinePP) {
      const pp = (outlinePP = new PostProcess("edit:outline", "editOutline", ["texel", "radius", "lineColor"], ["maskSampler"], 1, view.camera));
      pp.onApplyObservable.add((effect: Effect) => {
        effect.setTexture("maskSampler", maskRT!);
        effect.setFloat2("texel", 1 / pp.width, 1 / pp.height);
        effect.setFloat("radius", OUTLINE_PX / scene.getEngine().getHardwareScalingLevel());
        effect.setColor3("lineColor", OUTLINE);
      });
    }
  };
  // the selection is marked by the outline alone, as in Unity (the white bounding boxes this set never drew: Babylon's
  // bounding box renderer was not loaded, and Tyler asked for the outer outline only)
  const nodesOf = (list: PlacedNode[]) => list.map((x) => world.nodes.get(x.path)).filter((t): t is TransformNode => !!t);
  /** the objects that move themselves: a selected object inside another selected one moves with it (each path's
   * parents looked up in a set: 3,000 selected objects were 9 million comparisons, run every frame by the pivot) */
  const movers = () => { const set = new Set(selection.map((x) => x.path)); return selection.filter((x) => { for (let i = x.path.lastIndexOf("/"); i > 0; i = x.path.lastIndexOf("/", i - 1)) if (set.has(x.path.slice(0, i))) return false; return true; }); };
  /** the selection's active flags differ (the Active box shows a dash, as Unity's mixed value) */
  const mixedActive = () => new Set(selection.filter((x) => x.source || x.prefabNode).map((x) => (x.source ?? x).active !== false)).size > 1;
  // a character's skeleton in the Scene view while it (or one of its bones) is selected; a joint clicked selects its bone
  // (the Bones menu: Joints, Bones' shapes or Off; IK handles on the hands and feet, their drag one move of the bones it
  // turned: keyed with Record, else put back as a bone's move is)
  // the characters' rigs (Unity's Avatar and Rig Builder, scene/humanoid.ts): assets/models/<rig>.rig.json, read at the
  // start; a character without one keeps the IK found by its bones' names
  const rigFiles = new Map<string, RigFile | null>();
  const rigOf = (character: string) => { const r = world.byPath.get(character)?.rig; return r ? rigFiles.get(r) ?? null : null; };
  /** a character's skeleton as names and parents (its bones in the world, parents first) */
  const skeletonOf = (character: string) => {
    const list = [...world.bones.values()].filter((b) => b.character === character), at = new Map(list.map((b, i) => [b.node as Node, i]));
    return list.map((b) => { let k = -1; for (let p = b.node.parent; p; p = p.parent) if (at.has(p)) { k = at.get(p)!; break; } return { name: b.node.name, parent: k }; });
  };
  // ---- Adjust (Tyler: "edit tạm … xem kết quả realtime"; chose a layer over the clip that plays): bones turned or moved
  // (the gizmo, IK) while Adjust is on become offsets put on every frame of whatever poses them (a model clip's preview,
  // a clip of the object's own, the Inspector's preview), in the bone's own space; nothing written until Apply bakes them
  // into the clip (animwindow.ts), Discard drops them. The clip is held still while a drag goes on.
  const adjust = {
    on: false, offs: new Map<string, { rot?: Quaternion; pos?: Vector3 }>(), shown: new Map<string, { rot: Quaternion; pos: Vector3 }>(),
    /** IK limbs pinned (by their end bone): their Target (and Hint) in the character's own space, reached on every frame */
    pins: new Map<string, { up: string; mid: string; target: Vector3; pole?: Vector3 }>(),
  };
  let adjustBusy = false;
  const turnOfNode = (n: TransformNode) => n.rotationQuaternion ?? Quaternion.FromEulerVector(n.rotation);
  scene.onAfterAnimationsObservable.add(() => {
    if (!adjust.on || adjustBusy || (!adjust.offs.size && !adjust.pins.size)) return;
    for (const [p, off] of adjust.offs) {
      const n = world.nodes.get(p); if (!n) continue;
      const q = turnOfNode(n), last = adjust.shown.get(p);
      // a node no clip wrote since the last frame still shows its offset: not put on again
      if (last && Math.abs(Quaternion.Dot(q, last.rot)) > 1 - 1e-9 && n.position.subtract(last.pos).lengthSquared() < 1e-12) continue;
      const rot = off.rot ? q.multiply(off.rot) : q.clone(), pos = off.pos ? n.position.add(off.pos) : n.position.clone();
      n.rotationQuaternion = rot; n.position.copyFrom(pos);
      adjust.shown.set(p, { rot: rot.clone(), pos: pos.clone() });
    }
    solvePins();
  });
  /** the character's own space a pin is kept in: its skinned node (it moves with the object) */
  const pinSpace = (end: string) => { const ch = world.bones.get(end)?.character, n = ch ? world.nodes.get(ch) : undefined; return n ? n.computeWorldMatrix(true) : null; };
  /** each pinned limb reaching its Target (bending toward its Hint, else the way it bends now) */
  const solvePins = () => {
    for (const [end, pin] of adjust.pins) {
      const m = pinSpace(end), [a, b, c] = [pin.up, pin.mid, end].map((p) => world.nodes.get(p));
      if (!m || !a || !b || !c) continue;
      solveTwoBone(a, b, c, Vector3.TransformCoordinates(pin.target, m), pin.pole ? Vector3.TransformCoordinates(pin.pole, m) : b.getAbsolutePosition().clone());
      // (a bone with an offset as well: what it shows now is the layer's, not a clip's new value)
      for (const [p, n] of [[pin.up, a], [pin.mid, b], [end, c]] as const) if (adjust.offs.has(p)) adjust.shown.set(p, { rot: turnOfNode(n).clone(), pos: n.position.clone() });
    }
  };
  /** an IK Target let go under Adjust: the limb pinned where its end is now */
  const pinLimb = (end: string) => {
    const lp = bonesV.limbPaths(end), m = pinSpace(end), e = world.nodes.get(end); if (!lp || !m || !e) return;
    adjust.pins.set(end, { up: lp.up, mid: lp.mid, target: Vector3.TransformCoordinates(e.getAbsolutePosition(), Matrix.Invert(m)), pole: adjust.pins.get(end)?.pole });
  };
  /** a pinned limb's Hint let go: the way it bends from now on (where its middle joint is) */
  const poleOf = (end: string) => {
    const pin = adjust.pins.get(end), m = pinSpace(end), mid = pin ? world.nodes.get(pin.mid) : undefined; if (!pin || !m || !mid) return;
    pin.pole = Vector3.TransformCoordinates(mid.getAbsolutePosition(), Matrix.Invert(m));
  };
  /** Adjust's layer as data, and back (the clip posed again at the playhead, the layer put on at the next frame) */
  const snapAdjust = (): AdjustSnap => ({
    offs: [...adjust.offs].map(([p, o]) => [p, { rot: o.rot?.asArray(), pos: o.pos?.asArray() }]),
    pins: [...adjust.pins].map(([p, x]) => [p, { up: x.up, mid: x.mid, target: x.target.asArray(), pole: x.pole?.asArray() }]),
  });
  const setAdjust = (sn: AdjustSnap) => {
    adjust.offs = new Map(sn.offs.map(([p, o]) => [p, { rot: o.rot ? Quaternion.FromArray(o.rot) : undefined, pos: o.pos ? Vector3.FromArray(o.pos) : undefined }]));
    adjust.pins = new Map(sn.pins.map(([p, x]) => [p, { up: x.up, mid: x.mid, target: Vector3.FromArray(x.target), pole: x.pole ? Vector3.FromArray(x.pole) : undefined }]));
    adjust.shown.clear(); animWin.refresh(); panels?.refresh();
  };
  /** a change of Adjust's layer: one undo step */
  const adjustStep = (label: string, change: () => void) => {
    const before = snapAdjust(); change();
    undo.push({ adjust: { before, after: snapAdjust() }, label }); redo.length = 0;
  };
  /** a node's change while Adjust is on (`before`: as it showed, its offset on): its offset now gives `after` */
  const adjustBy = (path: string, before: TRS, after: TRS) => {
    const old = adjust.offs.get(path), oq = old?.rot ?? Quaternion.Identity(), op = old?.pos ?? Vector3.Zero();
    const bq = Quaternion.FromArray(before.rot), aq = Quaternion.FromArray(after.rot);
    const raw = bq.multiply(Quaternion.Inverse(oq)), rawPos = Vector3.FromArray(before.pos).subtract(op);
    const rot = Quaternion.Inverse(raw).multiply(aq), pos = Vector3.FromArray(after.pos).subtract(rawPos);
    adjust.offs.set(path, { rot: Math.abs(rot.w) > 1 - 1e-10 ? undefined : rot, pos: pos.lengthSquared() < 1e-12 ? undefined : pos });
    if (!adjust.offs.get(path)!.rot && !adjust.offs.get(path)!.pos) adjust.offs.delete(path);
    adjust.shown.set(path, { rot: aq.clone(), pos: Vector3.FromArray(after.pos) });
  };
  /** Adjust takes this node's change: Adjust on, a bone or a node under the Animation window's object */
  const adjustTakes = (path: string) => adjust.on && (!!world.byPath.get(path)?.bone || (!!animWin.objectPath() && (path === animWin.objectPath() || path.startsWith(animWin.objectPath() + "/"))));
  const adjustSay = () => panels?.status(`Adjust: ${[adjust.offs.size ? `${adjust.offs.size} part(s) turned or moved` : "", adjust.pins.size ? `${adjust.pins.size} IK Target(s) pinned` : ""].filter(Boolean).join(", ") || "no change"} on every frame of the clip (not saved; ⌘Z takes a change back): Apply writes them into the clip, Discard drops them`);
  /** a drag of Adjust begins or ends: every clip held still meanwhile (Babylon's and the window's own), then on */
  const adjustHold = (on: boolean) => {
    if (!adjust.on) return;
    adjustBusy = on; scene.animationsEnabled = !on; animWin.hold(on);
  };
  const bonesV = bonesView(scene, () => world.bones, HELPER_LAYER, {
    rigOf, dragState: (on) => adjustHold(on),
    canvas, camera: () => view.camera, game: () => view.game,
    onIk: (moves, info) => {
      if (moves.every((m) => adjustTakes(m.path))) {
        const end = info?.end, name = end?.split("/").pop() ?? "IK";
        // a Target dragged: pinned there (the limb reaches it on every frame of the clip); its Hint on a pinned limb: the
        // way it bends; else (a Hint of a limb not pinned) the bones' turns as offsets
        adjustStep(info?.kind === "target" ? `IK Target of ${name} pinned` : `IK of ${name}`, () => {
          if (info && end && info.kind === "target") pinLimb(end);
          else if (info && end && info.kind === "hint" && adjust.pins.has(end)) poleOf(end);
          else for (const m of moves) adjustBy(m.path, m.before, m.after);
        });
        adjustSay(); return;
      }
      // a model's bones with Record off: the pose stays in the edit view only (Unity's preview), one undo step
      const bn = world.byPath.get(moves[0].path);
      if (bn?.bone && !animWin.willRecord(moves[0].path)) { posed(moves, `IK: ${moves.map((m) => m.path.split("/").pop()).join(", ")}`); return; }
      if (moves.length === 1) record(moves[0].path, moves[0].before, moves[0].after); else recordMany(moves);
    },
    ikChanged: (sel) => {
      gizmos.attachToNode(gizmoTarget());
      if (sel) panels?.status(`IK ${sel.kind === "target" ? "Target" : "Hint"} of ${sel.end.split("/").pop()}: drag it or its arrows and planes, the limb follows${animWin.willRecord(sel.end) ? " (Record on: keyed at the playhead)" : " (Record off: a pose in the edit view only)"}`);
    },
    gizmoLayer: () => gizmos.utilityLayer, gizmoScale: () => gizmoScale,
  });
  const typing = new Map<string, TRS>(); // a Transform field's typing, before its first key (settleTyping below)
  const orderTyping = new Map<string, number | undefined>(); // the same for a sprite's Order in Layer (settleOrder below)
  const spriteTyping = new Map<string, Partial<LayoutNode>>(); // and its other Sprite Renderer fields (settleSprite below)
  let canvasUi: UiCanvas | null = null; // the screen UI's Canvas (uicanvas.ts), made with the panels
  let pillMade = false; // the Money component's pill is on the Canvas (its elements made at load)
  /** the End Card component's card shown still in the Game view's phone (the Canvas's End Card preview), its title, icon
   * and button placed there as in the game; null: none in the scene (the card off either way) */
  let cardPreview: EndCard | null = null, cardPlay = 0;
  /** `play`: its entrance played as in the game, and two of its button's pulses, then it stands still again */
  const previewCard = (kind: "win" | "fail" | null | "ask", play = false): boolean => {
    let def: EndCardDef | null = null;
    for (const pn of world.placed) for (const sl of slotsOf(pn)) if (!def && sl.def.type === "EndCard") def = { ...(componentDefaults("EndCard") as unknown as EndCardDef), ...(sl.def as unknown as Partial<EndCardDef>) };
    if (kind === "ask") return !!def;
    const turn = ++cardPlay; // (a play's end left alone when the card has changed since)
    cardPreview?.hide();
    // (the money pill hides under the card in the game: here too)
    const pill = screenUi.regs.get("money")?.el; if (pill) pill.style.opacity = def && kind ? "0" : "";
    if (!def || !kind) return !!def;
    const host = document.getElementById("ui"); if (!host) return false;
    cardPreview ??= new EndCard(host, fontFace(def.font, screenUi.fonts).split(",")[0].replace(/"/g, ""));
    const spec = endCardSpec(def, kind, screenUi.images, screenUi.fonts);
    cardPreview.show({ ...spec, still: !play, onCta: () => {} });
    if (play) setTimeout(() => { if (turn !== cardPlay) return; cardPreview?.hide(); cardPreview?.show({ ...spec, still: true, onCta: () => {} }); }, 2400);
    return true;
  };
  /** the item kinds the components name, and the When → Do lists' counters */
  const eventNames = () => ({
    kinds: [...new Set(world.placed.flatMap((x) => slotsOf(x).map((c) => c.def as Record<string, unknown>)).flatMap((c) => [c.type === "ItemSource" || c.type === "Mineable" ? String(c.kind || (c.item ? String(c.item).split("/").pop() : "")) : "", c.type === "Counter" || c.type === "SellPoint" ? String(c.kind ?? "") : "", c.type === "Station" && c.leaveItem ? String(c.leaveKind || String(c.leaveItem).split("/").pop()) : ""]).filter(Boolean))].sort(),
    vars: [...new Set([...Object.values(screenUi.data.elements).map((e) => e.make?.counter ?? ""), ...world.placed.flatMap((x) => slotsOf(x).filter((c) => c.def.type === "Events").flatMap((c) => ((c.def as { rules?: { on: string; target?: string; if?: { if: string; target?: string }[]; do: { do: string; target?: string }[]; else?: { do: string; target?: string }[] }[] }).rules ?? []).flatMap((r) => [r.on === "counter" ? r.target ?? "" : "", ...(r.if ?? []).map((c) => (c.if === "counter" ? c.target ?? "" : "")), ...[...r.do, ...(r.else ?? [])].map((d) => (d.do === "count" || d.do === "setcount" ? d.target ?? "" : ""))])))].filter(Boolean))].sort(),
  });
  const setSelection = (list: PlacedNode[], pn: PlacedNode | null) => {
    if (list.length && (canvasUi?.selected() || canvasUi?.rootChosen())) canvasUi.select(null); // an object chosen: the UI element (or the Canvas) let go
    if (typing.size) settleTyping(); // a number typed and the field not left: its move is an undo step before the selection changes
    if (orderTyping.size) settleOrder();
    if (spriteTyping.size) settleSprite();
    // another object: the preview stops, the pose comes back; a bone or a part of the object it plays on keeps it (Unity's
    // Animation window keeps its preview while one of the object's bones is selected: their fields show the clip's values)
    if (animPreview && animPreview.path !== pn?.path && !pn?.path.startsWith(animPreview.path + "/")) stopAnim();
    if (colEdit && zoneRoots[colEdit.i]?.z.path !== pn?.path) stopColEdit(); // another object: Edit Collider ends
    if (viewLock && !list.some((x) => viewLock!.paths.includes(x.path))) unlockView(); // another object: the view lets go
    if (pn || list.length) focusedMaterial = null; // an object selected: the Material tab shows its materials again
    clearOutline();
    selection = list; selected = pn;
    const boneOf = pn?.bone ? world.bones.get(pn.path)?.character : undefined;
    if (!animPreview && !windowClip()) standAgain(boneOf);
    // (a clip previewed owns the pose: the Animation window's playhead, its fields' tints)
    if (pn && boneOf && !animPreview && !windowClip() && restPose(boneOf)) panels?.status(`${short(pn)}: its character stands in its own pose while a bone is edited (not its first frame)`);
    bonesV.show(list.length === 1 ? characterOf(pn) : null, pn?.bone ? pn.path : null);
    // FK: a bone is turned, not moved: the rotate tool when the move tool was on (Unity's rig controls)
    if (pn?.bone && list.length === 1) queueMicrotask(() => { if (mode === "move" && !bonesV.ikActive()) { setMode("rotate"); panels?.status(`${short(pn)}: a bone turns (the rotate tool); with Record on in the Animation window a turn is keyed`); } });
    const t = pn ? world.nodes.get(pn.path) ?? null : null;
    placePivot();
    gizmos.attachToNode(gizmoTarget());
    if (gizmoOn("outline")) outlineMeshes([...new Set(nodesOf(list).flatMap((n) => n.getChildMeshes(false)))].filter((m) => !m.name.startsWith("edit:")));
    sceneAssets?.pickChanged(); // the Replace row: what is chosen now
    previewFx(list.length === 1 ? pn : null); // before the panel, so its Particle System shows it playing
    panels?.showSelection(pn, t, list);
    showColliders();
    showMats();
    panels?.showActive(pn?.source || pn?.prefabNode ? (pn.source ?? pn).active !== false : null, pn ? gameDriven(pn) : "", mixedActive());
    showTag();
    cams.select(pn?.path ?? null);
    notesRefresh();
    panels?.showCamera(pn?.path === MAIN_CAMERA);
    panels?.showNote(pn?.path === MAIN_CAMERA ? `The game camera: its rotation is the game's angle (saved as render.camera.euler). Its position is unused: the game follows ${ctx.followPath} from ${camera.sizes.follow} u back.` : pn?.path === SUN ? "The sun: rotating this light turns the sun (the same value as the Lighting tab)." : SHOTS.some((s) => s.path === pn?.path) ? "A camera shot anchor: move it to change what the shot frames (preview bottom right, footprint on the ground)." : list.length === 1 ? (pn?.prefabNode ? partNote(pn) : twinNote(pn)) : "");
    if (list.length > 1) panels?.status(`${list.length} objects selected (${MOD === "⌘" ? "⌘" : "Ctrl"} + click adds or removes one; Shift + click in the hierarchy takes a range; Esc selects none)`);
    saveState();
  };
  /** Basic's own words for what every message here ends with. It has no menus and no shortcut table to point at, so a
   * message that names ⌘Z or ⌘S sends the reader looking for something that is not on their screen (Tyler, 2026-11-18). */
  const plainMode = () => editMode() === "basic";
  const backSays = (what = "it") => (plainMode() ? `Undo puts ${what} back` : `${MOD}Z puts ${what} back`);
  const unsaidSave = (back: string) => (plainMode() ? "not kept yet" : `not saved: ${MOD}S or Save; ${MOD}Z ${back}`);
  /** what to call an object to the reader: Basic the name alone, the Advanced editor the path it files it under */
  const callIt = (pn: PlacedNode) => (plainMode() ? short(pn) : pn.path);
  const select = (pn: PlacedNode | null) => {
    setSelection(pn ? [pn] : [], pn);
    // Basic says what is in hand now. Its only other sign is a thin outline, and the next button the reader presses may
    // be Delete (Tyler, 2026-11-18: choosing a thing said nothing at all).
    if (plainMode()) panels?.status(pn ? `${short(pn)} — drag it to move it, or use the buttons at the top`
      : "nothing chosen · click a thing in the scene to choose it");
  };
  /** Shift / ⌘ + click: add an object to the selection (it becomes the active one), or take it out */
  const toggleSelect = (pn: PlacedNode | null) => {
    if (!pn) return;
    if (!selection.some((x) => x.path === pn.path)) { setSelection([...selection, pn], pn); return; }
    const rest = selection.filter((x) => x.path !== pn.path);
    setSelection(rest, selected?.path === pn.path ? rest[rest.length - 1] ?? null : selected);
  };
  // the selection's materials that materials.json defines (sprites and game-made materials are not editable here)
  const defs = materialDefs as unknown as Record<string, Record<string, unknown>>;
  /** each material's tone group as the Lighting tab last listed it (a change rebuilds that list) */
  const lastToneOf = new Map<string, string | undefined>(Object.entries(defs).map(([n, d]) => [n, typeof d.tone === "string" ? d.tone : undefined]));
  const materialsOf = (t: TransformNode) => {
    const names = new Map<string, number>();
    for (const m of t.getChildMeshes(false)) { const n = m.material?.name; if (n && defs[n] && !m.name.startsWith("edit:")) names.set(n, 0); }
    // (the meshes drawn with it: not a hidden master its copies are instances of, which the world keeps off and
    // counted a second mesh for a material used once, Tyler: "used by 2 meshes" beside the Preview's "1 object")
    const masters = new Set<unknown>(world.masters.values());
    for (const m of scene.meshes) { const n = m.material?.name; if (n && names.has(n) && !(masters.has(m) && !m.isEnabled()) && !m.name.startsWith("edit:")) names.set(n, names.get(n)! + 1); }
    return [...names].map(([name, users]) => ({ name, def: defs[name], users }));
  };
  /** the material the Project panel shows in the Material tab (a click on it), until an object is selected */
  let focusedMaterial: string | null = null;
  const focusedEntry = () => {
    const name = focusedMaterial!; let users = 0;
    const masters = new Set<unknown>(world.masters.values());
    for (const m of scene.meshes) if (m.material?.name === name && !m.name.startsWith("edit:") && !(masters.has(m) && !m.isEnabled())) users++;
    return [{ name, def: defs[name], users }];
  };
  const showMats = () => {
    if (focusedMaterial && defs[focusedMaterial]) { panels?.showMaterials(focusedEntry()); return; }
    const objs = new Set([selected, ...selection].filter((x): x is PlacedNode => !!x).map((x) => x.path));
    panels?.showMaterials(materialsOfSelection(), { objects: objs.size, owner: selected?.path.split("/").pop() });
  };
  /** every material of the selection's objects, each once (the active object's first) */
  const materialsOfSelection = () => {
    const out = new Map<string, ReturnType<typeof materialsOf>[number]>();
    for (const x of [selected, ...selection]) { const t = x && world.nodes.get(x.path); if (t) for (const m of materialsOf(t)) if (!out.has(m.name)) out.set(m.name, m); }
    return [...out.values()];
  };

  // 4. gizmos (Babylon's move / rotate / scale), undo on every drag
  const gizmos = new GizmoManager(scene);
  let gizmoScale = 1;
  gizmos.usePointerToAttachGizmos = false;
  gizmos.clearGizmoOnEmptyPointerEvent = false;
  // Unity's tools: Q hand (left drag pans, no gizmo), W move, E rotate, R scale, Y all three; X local / global;
  // snapping while Ctrl / Cmd is held (Unity's increment snap) or with the Snap button
  // Z: Unity's Pivot / Center (where the handle sits and what a turn or a scale goes around, selection.ts)
  let mode: Mode = "move", local = true, center = false, snap = false, snapHeld = false;
  // the snap steps (Unity's Increment Snap), kept in this browser (a convenience: none kept is Unity's 0.5 u, 15°, 0.1)
  const SNAP_KEY = "pk-edit-snap";
  let steps: SnapSteps = { move: 0.5, rotate: 15, scale: 0.1, grid: 1 };
  // Unity's Grid Snapping (the toolbar's grid magnet): a Move drag lands on the world grid's points, Grid Size apart; with
  // Global handles only, as Unity's; kept in this browser
  const GRIDSNAP_KEY = "pk-edit-gridsnap";
  let gridSnap = false;
  try { gridSnap = localStorage.getItem(GRIDSNAP_KEY) === "1"; } catch { /* off */ }
  // (the Grid Size per axis too, and within 0.01 … 100 u: a typo of 1000 sent Push to Grid's objects far away; it was
  // saved and never read back: the second review of 2026-12-03)
  const GRID_MAX = 100, gridOk = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
  const clampGrid = (v: number) => Math.min(GRID_MAX, Math.max(0.01, v));
  try { const kept = JSON.parse(localStorage.getItem(SNAP_KEY) ?? "{}") as Partial<SnapSteps>; for (const k of ["move", "rotate", "scale", "grid"] as const) if (typeof kept[k] === "number" && kept[k]! > 0) steps[k] = kept[k]!;
    steps.grid = clampGrid(steps.grid);
    if (Array.isArray(kept.gridXYZ) && kept.gridXYZ.length === 3 && kept.gridXYZ.every(gridOk)) steps.gridXYZ = kept.gridXYZ.map(clampGrid) as [number, number, number]; } catch { /* private window: the defaults */ }
  const setMode = (m: Mode) => {
    mode = m;
    view.hand = m === "hand";
    gizmos.positionGizmoEnabled = m === "move" || m === "all";
    gizmos.rotationGizmoEnabled = m === "rotate" || m === "all";
    gizmos.scaleGizmoEnabled = m === "scale" || m === "all";
    applyGizmoOptions();
    panels?.setMode(m, local, snap, center);
  };
  /** the grid now: Advanced holds the modifier to get it, Basic holds it to be let off it (Tyler, 2026-11-18: the builder's
   * game is tidy by default and exact on demand, not the other way round) */
  const snapNow = () => (editMode() === "basic" ? snap !== snapHeld : snap || snapHeld);
  const Y_ARROW_LIFT = 0.045;   // of the gizmo's size; measured on screen as about 30 px of the middle given back
  /** the grid snapping a Move drag now: on, Global handles, the Advanced editor, the increment keys not held (they take
   * Unity's increment snap instead) */
  const gridSnapNow = () => gridSnap && !local && editMode() !== "basic" && !snapHeld;
  const applyGizmoOptions = () => {
    const g = gizmos.gizmos, on = snapNow();
    if (g.positionGizmo) { g.positionGizmo.updateGizmoRotationToMatchAttachedMesh = local; g.positionGizmo.snapDistance = on && !gridSnapNow() ? steps.move : 0; }
    if (g.rotationGizmo) { g.rotationGizmo.updateGizmoRotationToMatchAttachedMesh = local; g.rotationGizmo.snapDistance = on ? (steps.rotate * Math.PI) / 180 : 0; }
    if (g.scaleGizmo) g.scaleGizmo.snapDistance = on ? steps.scale : 0;
    // Basic: a scene is built on the ground, so the ground's handles lead — the two arrows and the square of the X/Z
    // plane, the ring around the upright axis, and the whole-object scale box. A squashed object is the Advanced
    // editor's (the tool column still says which tool is in hand, Tyler's own ask).
    // The up arrow is there too. It was not at first, and once something sat on top of something else there was no way
    // to lift it again (Tyler, 2026-11-19: "sau khi đặt lên trên object khác thì không điều chỉnh độ cao được nữa").
    // Dragging over the ground still does the common thing; the arrow is for the other one.
    const flat = editMode() === "basic";
    if (g.positionGizmo) {
      g.positionGizmo.yGizmo.isEnabled = true; g.positionGizmo.xPlaneGizmo.isEnabled = !flat; g.positionGizmo.zPlaneGizmo.isEnabled = !flat;
      // and in Basic it starts a little above the object instead of at its middle. Babylon draws every arrow from the
      // gizmo's centre, so on a small thing the up arrow covered the very place a person grabs to slide it over the
      // ground, and the drag lifted it into the air instead (Tyler, 2026-11-19, on a walk through Basic). The lift is
      // in the gizmo's own units, which hold their size on screen: about 30 px of the object's middle given back.
      const arrow = (g.positionGizmo.yGizmo as unknown as { _gizmoMesh?: TransformNode })._gizmoMesh;
      // the arrow mesh is turned to face the axis, but its position is read in the gizmo's own frame, where up is +Y
      if (arrow) arrow.position.set(0, flat ? Y_ARROW_LIFT : 0, 0);
    }
    if (g.rotationGizmo) { g.rotationGizmo.xGizmo.isEnabled = !flat; g.rotationGizmo.zGizmo.isEnabled = !flat; }
    if (g.scaleGizmo) {
      g.scaleGizmo.xGizmo.isEnabled = !flat; g.scaleGizmo.yGizmo.isEnabled = !flat; g.scaleGizmo.zGizmo.isEnabled = !flat;
      // with the three axes off, all Basic's Scale tool has left is Babylon's whole-object handle, an octahedron drawn
      // at 0.007 of the gizmo's size: invisible beside a 0.11 arrow, so the tool looked like one that does nothing
      // (Tyler, 2026-11-18, on what a newcomer meets). Basic draws it at a size that can be seen and aimed at.
      const box = (g.scaleGizmo as unknown as { _uniformScalingMesh?: TransformNode })._uniformScalingMesh;
      if (box) box.scaling.setAll(flat ? 0.035 : 0.01);
    }
  };
  for (const m of ["scale", "rotate", "move"] as Mode[]) setMode(m); // create all three once so their observables exist
  const planes = planeHandles(scene, gizmos.gizmos.positionGizmo!, viewCam); // the XY / XZ / YZ squares (gizmoplanes.ts)
  applyGizmoOptions(); // and, in Basic, only the ground's handles of them
  // the square at the move gizmo's centre: a drag in the plane facing the camera (screenhandle.ts)
  const screen = screenHandle({
    scene, canvas, layer: gizmos.utilityLayer, camera: viewCam,
    target: () => (gizmos.positionGizmoEnabled && editMode() !== "basic" ? gizmos.gizmos.positionGizmo?.attachedNode as TransformNode | null ?? null : null),
    gizmoRoot: () => (gizmos.gizmos.positionGizmo?.xGizmo as unknown as { _rootMesh?: TransformNode } | undefined)?._rootMesh ?? null,
    snap: () => (snapNow() ? steps.move : 0),
    start: () => { startMove(); if (grouped()) pivot.begin(nodesOf(selection.length > 1 ? movers() : [selected!]), !center); },
    moved: () => { if (pivot.dragging) pivot.follow(); panels?.refresh(); },
    end: () => { pivot.end(); endMove(); },
  });
  scene.onBeforeRenderObservable.add(() => {
    gizmos.utilityLayer.setRenderCamera(viewCam()); // not the preview camera
    // the rotate rings and the move arrows a fixed size on screen, as Unity's (the rings about 60 px across their radius,
    // whatever the window): Babylon's are a share of the view's height (a ring 7.4 % at 1), 31 px in a small window, too
    // thin a target on a bone; the IK Target's and Hint's Move gizmo the same (bonesview.ts)
    const h = canvas.clientHeight;
    if (h > 0) {
      gizmoScale = Math.min(3, Math.max(0.6, RING_PX / (0.074 * h)));
      if (gizmos.gizmos.rotationGizmo) gizmos.gizmos.rotationGizmo.scaleRatio = gizmoScale;
      if (gizmos.gizmos.positionGizmo) gizmos.gizmos.positionGizmo.scaleRatio = gizmoScale;
    }
    // a turn of an object whose world scale is uneven (a fence 0.55 × 0.45 × 0.5): Babylon's Local rings refuse it, said
    // only in the console (Tyler, 2026-11-26: "rotate không được"); its rings stand square to the world (playhandles.ts)
    const rg = gizmos.gizmos.rotationGizmo;
    if (rg?.attachedNode) rotateRings(rg, rg.attachedNode as TransformNode, local);
  });
  const selNode = () => (selected ? world.nodes.get(selected.path) ?? null : null);
  // the gizmo on a handle of its own (selection.ts) with several objects selected, or in Center: a drag moves them all;
  // it follows them between drags (an undo, a typed value, vertex snap), turned as the active one in Local mode. One
  // object in Pivot mode: the gizmo is on the object itself
  const pivot = new GroupPivot(scene);
  // Center on an object with no mesh: its colliders' boxes (selection.ts)
  // (each object's colliders remembered for the frame: the pivot asks every frame; the second review of 2026-12-03)
  const collidersAt = { frame: -1, of: new Map<TransformNode, AbstractMesh[]>() };
  pivot.colliders = (t) => {
    const f = scene.getFrameId(); if (f !== collidersAt.frame) { collidersAt.frame = f; collidersAt.of.clear(); }
    let got = collidersAt.of.get(t);
    if (!got) { got = zoneRoots.filter((zr) => { const n = world.nodes.get(zr.z.path); return !!n && zr.shape.isEnabled() && (n === t || n.isDescendantOf(t)); }).map((zr) => zr.shape); collidersAt.of.set(t, got); }
    return got;
  };
  const grouped = () => selection.length > 1 || (center && selection.length === 1 && !!selNode());
  // the nodes the pivot frames, found again only when the selection (or the scene's nodes) changed: placePivot runs
  // every frame, and finding them took 95 ms a frame with 3,000 objects selected (7 fps)
  let pivotNodes: { sel: PlacedNode[]; one: PlacedNode | null; size: number; list: TransformNode[] } | null = null;
  const placePivot = () => {
    if (!grouped() || pivot.dragging) return;
    let c = pivotNodes;
    if (!c || c.sel !== selection || c.one !== selected || c.size !== world.nodes.size || c.list.some((t) => t.isDisposed())) c = pivotNodes = { sel: selection, one: selected, size: world.nodes.size, list: nodesOf(selection.length > 1 ? movers() : [selected!]) };
    pivot.place(c.list, selNode(), local, center);
  };
  scene.onBeforeRenderObservable.add(placePivot);
  // an IK Target or Hint selected: its own Move gizmo (bonesview.ts), not the bone's
  // (none on a Cinemachine Camera shown as its own view in the Game view: it stands on its own view's centre, over the guides)
  const gizmoTarget = () => (soloOf ? null : grouped() ? pivot.node : bonesV.ikActive() ? null : selNode());
  const setCenter = (on: boolean) => { center = on; placePivot(); gizmos.attachToNode(gizmoTarget()); panels?.setMode(mode, local, snap, center); saveState(); panels?.status(on ? "Center: the handle at the selection's centre; turns and scales go around it (Z: Pivot)" : "Pivot: the handle on the active object's pivot; each object turns and scales around its own (Z: Center)"); };
  const setLocal = (on: boolean) => { local = on; applyGizmoOptions(); panels?.setMode(mode, local, snap, center); saveState(); };
  // a move of the selection (a gizmo drag, vertex snap) is one undo step, whatever it moved
  let moving: { path: string; before: TRS }[] | null = null;
  const startMove = () => {
    adjustHold(true);
    moving = (selection.length > 1 ? movers() : selected ? [selected] : []).filter((x) => world.nodes.get(x.path)).map((x) => ({ path: x.path, before: readTRS(world.nodes.get(x.path)!) }));
    if (selection.length === 1 && selected?.bone) bonesV.holdStart(selected.path); // the feet keep their Targets (IK)
  };
  /** two places the same to a ten-thousandth (a gizmo's touch re-reads a turn from its matrix: the same turn, its last
   * digits not; edit-check E123's crate, turned 10°, read as "changed" after a drag that moved it nowhere) */
  const near = (a: number[], b: number[], sign = 1) => a.every((v, i) => Math.abs(v - sign * b[i]) < 1e-4);
  // (a quaternion and its negative are one turn)
  const sameTRS = (a: TRS, b: TRS) => near(a.pos, b.pos) && near(a.scl, b.scl) && (near(a.rot, b.rot) || near(a.rot, b.rot, -1));
  const endMove = () => {
    adjustHold(false);
    const legs = bonesV.holdEnd(); // the limbs that bent to keep their Targets: one move with the bone's (keyed, or put back)
    if (!moving?.length) { moving = null; return; }
    // only what really moved: a drag shorter than a step of the grid leaves the thing where it was, and it was recorded
    // as a change all the same ("1 object(s) changed", an undo step that undid nothing; Basic's grid is on by default, so
    // a short drag there did that every time; edit-check E123 took it for a drag that slid nothing)
    const done = [...moving.map(({ path, before }) => ({ path, before, after: readTRS(world.nodes.get(path)!) })), ...legs]
      .filter((x) => !sameTRS(x.before, x.after));
    moving = null;
    if (!done.length) {
      if (snapNow()) panels?.status(editMode() === "basic"
        ? `not moved: on the grid it goes in steps of ${steps.move} m; drag a little further, or hold ${MOD === "⌘" ? "⌘" : "Ctrl"} to place it freely`
        : `not moved: less than one step of the grid (${steps.move})`);
      return;
    }
    if (done.length === 1) record(done[0].path, done[0].before, done[0].after); else recordMany(done);
  };
  // The last press in the view, and what took it: a gizmo, a surface drag, a selection box, a click — or nothing. Read
  // by the checks (pkEdit.lastPress). A drag that "did nothing" had no way to say why: Will saw E123's drag from the
  // crate's middle move it once in three tries, and neither of us could tell which of five paths the other two took
  // (2026-11-20). Recorded on the window in the capture phase, so a handler that stops the press cannot hide it.
  const press = { at: [0, 0] as number[], under: null as string | null, gizmo: false, took: "nothing", sel: [] as string[] };
  window.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target !== canvas) return;
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    press.at = [Math.round(e.clientX), Math.round(e.clientY)];
    press.under = resolve(scene.pick(x, y, (m) => m.isEnabled() && m.isVisible && m.isPickable && !layerBlocked(m), false, viewCam())?.pickedMesh ?? null)?.path ?? null;
    press.gizmo = gizmos.isHovered || !!gizmos.utilityLayer.utilityLayerScene.pick(x, y)?.hit;
    press.took = "nothing"; press.sel = selection.map((q) => q.path);
  }, true);
  const tookBy: [unknown, string][] = [[gizmos.gizmos.positionGizmo, "move gizmo"], [gizmos.gizmos.rotationGizmo, "turn gizmo"], [gizmos.gizmos.scaleGizmo, "resize gizmo"]];
  for (const [g, name] of tookBy) (g as typeof gizmos.gizmos.positionGizmo)?.onDragStartObservable.add(() => { press.took = name; });
  // Grid Snapping: the handle's object goes where the drag would take it (kept unsnapped, `free`), shown on the nearest
  // grid point along the axes the handle moves (an arrow one, a square two); the rest of a selection follows it
  {
    const pg = gizmos.gizmos.positionGizmo;
    let free: Vector3 | null = null, shown: Vector3 | null = null;
    pg?.onDragStartObservable.add(() => { const n = pg.attachedNode as TransformNode | null; free = shown = null; if (n && gridSnapNow()) { free = n.getWorldMatrix().getTranslation(); shown = free.clone(); } });
    pg?.onDragObservable.add(() => {
      const n = pg.attachedNode as TransformNode | null; if (!n || !free || !shown || !gridSnapNow()) return;
      const on = (d: { dragBehavior?: { dragging?: boolean } } | null | undefined) => !!d?.dragBehavior?.dragging;
      const ax = { x: on(pg.xGizmo) || on(pg.yPlaneGizmo) || on(pg.zPlaneGizmo), y: on(pg.yGizmo) || on(pg.xPlaneGizmo) || on(pg.zPlaneGizmo), z: on(pg.zGizmo) || on(pg.xPlaneGizmo) || on(pg.yPlaneGizmo) };
      // (the world matrix itself: Babylon's drag writes it, and the node's absolute position is read from it later)
      free.addInPlace(n.getWorldMatrix().getTranslation().subtract(shown));
      const gs = gridSizes(steps), at = free.clone(), axes = ["x", "y", "z"] as const;
      for (let i = 0; i < 3; i++) { const k = axes[i]; if (ax[k]) at[k] = +(Math.round(free[k] / gs[i]) * gs[i]).toFixed(6); }
      n.setAbsolutePosition(at); n.computeWorldMatrix(true); shown = at;
    });
    pg?.onDragEndObservable.add(() => { free = shown = null; });
  }
  for (const g of [gizmos.gizmos.positionGizmo, gizmos.gizmos.rotationGizmo, gizmos.gizmos.scaleGizmo]) {
    g?.onDragStartObservable.add(() => { startMove(); if (grouped()) pivot.begin(nodesOf(selection.length > 1 ? movers() : [selected!]), !center); });
    // the Transform fields follow the drag (nine numbers, cheap); the undo step is still the whole drag, at its end
    g?.onDragObservable.add(() => { if (pivot.dragging) pivot.follow(); bonesV.hold(); panels?.refresh(); });
    g?.onDragEndObservable.add(() => { pivot.end(); endMove(); });
  }
  // V held: Unity's vertex snapping (vertexsnap.ts); the gizmos step aside meanwhile, one drag is one undo step; the whole
  // selection moves with the corner grabbed, of whichever selected object it belongs to
  let snapping = false; // V held: a left drag is the vertex snap's, not a selection box
  vertexSnap({
    scene, canvas, camera: viewCam, selection: selNode, group: () => nodesOf(selection.length > 1 ? movers() : selected ? [selected] : []),
    holding: (on) => { snapping = on; if (on) dropBox?.(); gizmos.attachToNode(on ? null : gizmoTarget()); },
    start: startMove,
    moved: () => panels?.refresh(),
    end: endMove,
    status: (text) => panels?.status(text),
  });

  // Unity's surface snapping (Shift + ⌘ / Ctrl held, then drag): the selection sits on whatever is under the mouse
  let dropBox: (() => void) | null = null; // set by the rectangle selection below
  /** the last click's spot and what was under it, nearest first (a click there again picks the next one down) */
  let cycle: { x: number; y: number; paths: string } | null = null;
  let staleTap: { x: number; y: number } | null = null; // where the press a surface drag took began (the tap below)
  let lastDown: { x: number; y: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => { lastDown = { x: e.clientX, y: e.clientY }; }, true);
  surfaceDrag({
    scene, canvas, camera: viewCam, selection: selNode, group: () => nodesOf(selection.length > 1 ? movers() : selected ? [selected] : []),
    // the press that became the drag (Tyler's timed test, 2026-11-24: a click on Turn after a drag chose "Tile 0 20").
    // Babylon and the rectangle selection both saw it go down and never saw it move or come up (the drag holds them):
    // Babylon made a click of it where it began, at the next pointer up anywhere (the tap handler drops it), and the
    // rectangle selection drew a box from there when the pointer next crossed the view, emptying the selection at the
    // next click (edit-check E149) — the box is let go here
    holding: (on) => { snapping = on; if (on) dropBox?.(); gizmos.attachToNode(on ? null : gizmoTarget()); },
    start: () => { press.took = "surface drag"; staleTap = lastDown; startMove(); },
    moved: () => panels?.refresh(),
    end: endMove,
    status: (text) => panels?.status(text),
    name: (t) => t.name.split("/").pop() ?? t.name,
    // what can be stood on: a real object of the layout, never a sprite, a billboard or an FX quad
    target: (m) => { const pn = resolve(m); if (!pn) return null; const n = pn.source ?? pn; return n.sprite || n.billboard || n.particles || n.fx ? null : pn.path.split("/").pop() ?? pn.path; },
    // the Basic editor: no keys. A drag of what is already selected slides it over the scene; a press on anything else —
    // the ground, another object, a gizmo, empty space — is not ours, so the view turns and the gizmos drag as ever and
    // nothing moves by accident. Click to choose, then drag: the two gestures a non-developer already knows.
    always: () => editMode() === "basic",
    grab: (x, y) => {
      // a handle under the pointer keeps its own press (the rectangle selection reads the same), and so does the hand tool
      if (gizmos.isHovered || screen.hovered() || view.hand || snapping) return null;
      const hit = scene.pick(x, y, (m) => m.isEnabled() && m.isVisible && m.isPickable && !m.name.startsWith("edit:") && !layerBlocked(m), false, viewCam());
      const pn = resolve(hit?.pickedMesh ?? null); if (!pn) return null;
      const chosen = selection.length ? selection : selected ? [selected] : [];
      return chosen.some((c) => c.path === pn.path || pn.path.startsWith(`${c.path}/`)) ? selNode() : null;
    },
    busy: () => !!(gizmos.gizmos.positionGizmo?.isDragging || gizmos.gizmos.rotationGizmo?.isDragging || gizmos.gizmos.scaleGizmo?.isDragging),
    snap: () => (snapNow() ? steps.move : 0),
  });

  // 5. undo / redo; a changed node is dirty until saved
  const undo: Edit[] = [], redo: Edit[] = [];
  // every step pushed (an edit, an undo, a redo) moves this: the draft kept for unsaved edits follows it
  let editSerial = 0;
  for (const l of [undo, redo]) { const push = l.push.bind(l); l.push = (...e: Edit[]) => { editSerial++; return push(...e); }; }
  // the layout file as it is on disk (as data, so formatting does not count): a duplicate or delete is undone only from the
  // state it left, never over a change made since (an agent's, or Undo save's)
  const norm = (text: string) => JSON.stringify(JSON.parse(text));
  let diskLayout = norm(formatLayout(layout));
  // the data files as this page opened them: what a kept draft is merged from when it is put back (draftmerge.ts)
  const baseText: Partial<Record<DataFile, string>> = { layout: formatLayout(layout), materials: JSON.stringify(materialDefs, null, 1) + "\n", config: JSON.stringify(configDefaults, null, 1) + "\n", ...(ctx.effectsFile ? { effects: JSON.stringify(ctx.effectsFile, null, 1) + "\n" } : {}) };
  // the stacks of this tab before the reload (the save that reloaded it is part of them); the notes' entries are not kept:
  // a save renumbers the notes it adds, so an old snapshot would not match the file
  try {
    const kept = JSON.parse(sessionStorage.getItem(UNDO_KEY) ?? "null") as { option: string | null; undo: Edit[]; redo: Edit[] } | null;
    sessionStorage.removeItem(UNDO_KEY);
    if (kept && kept.option === (ctx.option ?? null)) for (const [to, from] of [[undo, kept.undo], [redo, kept.redo]] as const) to.push(...from.filter((e) => !("data" in e && e.data === "notes")));
  } catch { /* storage off or bad: a fresh stack */ }
  // (a pose of the edit view or Adjust's layer does not outlive the page: their steps are not kept)
  const lasting = (l: Edit[]) => l.filter((x) => !("pose" in x) && !("adjust" in x));
  window.addEventListener("pagehide", () => { try { sessionStorage.setItem(UNDO_KEY, JSON.stringify({ option: ctx.option ?? null, undo: lasting(undo), redo: lasting(redo) })); } catch { /* not kept */ } });
  const dirty = new Set<string>();
  let configDirty = false, materialsDirty = false, lightDirty = false, effectsDirty = false, notesDirty = false, uiDirty = false, renderDirty = false, stringsDirty = false;
  // Unity's Volume (post-processing): assets/render.json's playable profile, its Bloom and its grade (Color Adjustments,
  // Vignette), applied live to the game's camera (the Game view and the play-test show it; the Scene view does not)
  let renderFile: import("../scene/quality").RenderFile = structuredClone(ctx.render ?? {});
  let postApplied: { dispose(): void } | null = null, postTurn = 0;
  const applyPost = () => {
    const turn = ++postTurn, p = renderFile.playable, spec = { bloom: p?.bloom, grade: p?.grade };
    void import("../scene/quality").then((q) => {
      if (turn !== postTurn) return;
      postApplied?.dispose(); postApplied = null;
      if (spec.bloom || !q.gradeIsNeutral(spec.grade)) postApplied = q.applyQuality({ scene, engine: ctx.engine, camera: ctx.camera.camera, shadows: null }, "playable", spec);
    });
  };
  /** the light edits not saved yet include the ambient or the tone groups (the unsaved list names them) */
  let toonEdited = false;
  /** the light edits not saved yet include the fog (layout.render.fog) */
  let fogEdited = false;
  /** the light edits not saved yet include the Navigation settings (layout.render.nav) */
  let navEdited = false, physEdited = false;
  /** the scene's wind as the Lighting tab edits it: the layout's, its missing keys at the defaults (written into the layout
   * at the first edit; a layout without wind saves none until then) */
  const windBox: Record<string, unknown> = { ...WIND_DEFAULTS, ...(layout.render.wind ?? {}) };
  let windEdited = false;
  const changedFxObjects = new Set<string>(); // FX objects whose particles changed (they save with the layout)
  // the Animation window's files (assets/animations: Unity's .anim clips and .controller Animator Controllers), edited in
  // place: "clip:<name>" / "ctrl:<name>" on the undo stack; the files waiting for Save ("<name>.anim" / "<name>.controller")
  // and, of those, the ones not on disk yet (their save reloads the page: the game's list of files changes)
  const animLib: AnimLibrary = ctx.animations ?? { clips: {}, controllers: {}, files: {} };
  const changedAnim = new Set<string>(), newAnim = new Set<string>();
  // the files on disk (as loaded, then as each save left them), the ones an undo took out (the next save removes them; Undo
  // save brings them back) and the paths of files taken out, for a redo
  const onDisk = new Set(Object.keys(animLib.files)), goneAnim = new Set<string>(), animPaths = new Map<string, string>();
  // each clip's and controller's content as on disk (loaded, then each save's): one undone back to it waits for nothing
  const diskAnim = new Map<string, string>([...Object.entries(animLib.clips).map(([n, c]) => [`${n}.anim`, JSON.stringify(c)] as [string, string]), ...Object.entries(animLib.controllers).map(([n, c]) => [`${n}.controller`, JSON.stringify(c)] as [string, string]), ...Object.entries(animLib.timelines ?? {}).map(([n, c]) => [`${n}.timeline`, JSON.stringify(c)] as [string, string])]);
  // the animation files by undo key and file name: a clip ("clip:<name>", .anim), a controller ("ctrl:", .controller), a
  // timeline ("tl:", .timeline)
  type AnimExt = "anim" | "controller" | "timeline";
  const keyOfExt = (ext: AnimExt, name: string) => `${ext === "anim" ? "clip" : ext === "timeline" ? "tl" : "ctrl"}:${name}`;
  const libOfExt = (ext: AnimExt) => (ext === "anim" ? animLib.clips : ext === "timeline" ? (animLib.timelines ??= {}) : animLib.controllers) as Record<string, unknown>;
  const animFileOf = (k: string) => k.startsWith("ctrl:") ? `${k.slice(5)}.controller` : k.startsWith("tl:") ? `${k.slice(3)}.timeline` : `${k.slice(5)}.anim`;
  const animObjOf = (f: string): object | undefined => { const n = f.slice(0, f.lastIndexOf(".")); return f.endsWith(".anim") ? animLib.clips[n] : f.endsWith(".timeline") ? animLib.timelines?.[n] : animLib.controllers[n]; };
  // which materials and effects wait for Save (the status bar names them)
  const changedMats = new Set<string>(), changedFx = new Set<string>();
  // live material edits: rebuild once per frame at most while a colour picker drags
  const pendingRebuild = new Set<string>();
  scene.onBeforeRenderObservable.add(() => { for (const n of pendingRebuild) { ctx.materials.rebuild(n); ctx.lightmaps?.rebuilt(n); world.refreshOutlines(n); world.refreshAlphaOrder(n); ctx.screenOutline?.update(); } pendingRebuild.clear(); });
  /** a model's bones moved with Record off: the pose kept in the edit view only (as Unity's preview: not saved; a clip's
   * preview or Stop poses them again), one undo step (Tyler: FK as IK, 2026-11-09; before, the bone sprang back) */
  const posed = (moves: { path: string; before: TRS; after: TRS }[], what: string) => {
    undo.push({ pose: moves.map((m) => ({ path: m.path, before: m.before, after: m.after })), label: `${what} posed` }); redo.length = 0;
    (document.activeElement as HTMLElement | null)?.blur?.(); panels?.refresh();
    panels?.status(`${what}: posed in the edit view only (a model's bones are not saved; a clip's preview or Stop poses them again; ⌘Z takes it back): turn Record on in the Animation window to key it`);
  };
  const record = (path: string, before: TRS, after: TRS) => {
    if (adjustTakes(path)) { adjustStep(`Adjust: ${path.split("/").pop()}`, () => adjustBy(path, before, after)); panels?.refresh(); adjustSay(); return; } // Adjust's layer
    if (animWin.recordTRS(path, before, after)) return; // Record on in the Animation window: keyed there, not moved
    // a bone of a model is the model's (never saved): posed only by a clip, keyed with Record
    const bn = world.byPath.get(path);
    if (bn?.bone) { posed([{ path, before, after }], short(bn)); return; } // Record off: a pose in the edit view only
    movedUnderPose(path, after);
    undo.push({ path, before, after }); redo.length = 0; dirty.add(path);
    panels?.refresh(); panels?.status(`${dirty.size} object(s) changed, not saved`);
  };
  // a number being typed in the Transform fields moves its objects at each key (Tyler, 2026-11-25): each one's state before
  // the first key is kept here, and the typing is one undo step when the field is left (or another object is selected, the
  // scene saved, an undo made); Escape puts them back
  const settleTyping = () => {
    if (!typing.size) return;
    const all = [...typing].flatMap(([path, before]) => { const t = world.nodes.get(path); return t ? [{ path, before, after: readTRS(t) }] : []; });
    typing.clear();
    if (all.length === 1) record(all[0].path, all[0].before, all[0].after); else if (all.length) recordMany(all);
  };
  const cancelTyping = () => { for (const [path, before] of typing) { const t = world.nodes.get(path); if (t) applyTRS(t, before); } typing.clear(); };
  const recordMany = (all: { path: string; before: TRS; after: TRS }[]) => {
    if (all.length && all.every((s) => adjustTakes(s.path))) { adjustStep(`Adjust: ${all.length} parts`, () => { for (const s of all) adjustBy(s.path, s.before, s.after); }); panels?.refresh(); adjustSay(); return; }
    const left = all.filter((s) => !animWin.recordTRS(s.path, s.before, s.after)), bones = left.filter((s) => world.byPath.get(s.path)?.bone);
    if (bones.length) posed(bones, bones.length > 1 ? `${bones.length} bones` : short(world.byPath.get(bones[0].path)!)); // Record off: the edit view
    const steps = left.filter((s) => !world.byPath.get(s.path)?.bone);
    if (!steps.length) return;
    for (const s of steps) movedUnderPose(s.path, s.after);
    undo.push({ many: steps }); redo.length = 0; for (const s of steps) dirty.add(s.path);
    panels?.refresh(); panels?.status(`${steps.length} objects changed together, not saved (${dirty.size} object(s) in all)`);
  };
  // data edits (Material, Config, Lighting tabs) go on the same stack: each object's last recorded state is kept, so an edit
  // is (that state → now); a colour picker being dragged records once, when it is let go
  // (also an effect's numbers, "effect:<i>"; the notes, "notes", through their own snapshot; an object's active flag,
  // "active:<path>", recorded as the two booleans)
  /** an FX object's particles (the layout node's own object, edited in place), or null */
  // an FX object of the layout, or one inside a prefab's instance: its Particle System is the prefab's (a VFX from the Asset
  // Library is a prefab of FX objects; Tyler, 2026-11-23: "đang chọn particle nhưng không cho chỉnh sửa"), so the Inspector
  // edits the prefab's own and every instance of it follows (Unity's prefab mode, without opening it); the layout saves it
  const particlesOf = (path: string): ParticleDef | null => {
    const pn = world.byPath.get(path), p = pn?.source ? pn.source.particles : pn?.prefabSource?.particles;
    return isParticleDef(p) ? p : null;
  };
  /** a Particle System's FX objects built again: its own, and where it is a prefab's, every instance's of that part */
  const rebuildFx = (path: string) => {
    const src = world.byPath.get(path)?.prefabSource;
    for (const x of src ? world.placed.filter((q) => q.prefabSource === src) : [{ path }]) ctx.fx?.rebuild(x.path);
  };
  const dataObj = (k: DataKey): Record<string, unknown> | null => k === "strings" ? localeStrings() as unknown as Record<string, unknown> : k === "mixer" ? (layout.render.mixer as unknown as Record<string, unknown> | undefined) ?? null : k === "render" ? renderFile as unknown as Record<string, unknown> : k === "ui" ? screenUi.data as unknown as Record<string, unknown> : k === "prefabcomps" ? (layout.prefabComponents as Record<string, unknown> | undefined) ?? null : k === "presets" ? (layout.presets as Record<string, unknown> | undefined) ?? null : k === "config" ? configDefaults : k === "light" ? layout.render.light as unknown as Record<string, unknown> : k === "wind" ? windBox : k === "toon" ? (layout.render.toon as Record<string, unknown> | undefined) ?? null : k === "fog" ? (layout.render.fog as unknown as Record<string, unknown> | undefined) ?? null : k === "nav" ? (layout.render.nav as unknown as Record<string, unknown> | undefined) ?? null : k === "physics" ? (layout.render.physics as unknown as Record<string, unknown> | undefined) ?? null : k === "lights" ? (layout.render.lights as unknown as Record<string, unknown> | undefined) ?? null : k === "lightmapping" ? (layout.render.lightmapping as unknown as Record<string, unknown> | undefined) ?? null : k.startsWith("material:") ? defs[k.slice(9)] ?? null : k.startsWith("zone:") ? zoneRoots[Number(k.slice(5))]?.z as unknown as Record<string, unknown> ?? null : k.startsWith("effect:") ? effects[Number(k.slice(7))]?.fields ?? null : k.startsWith("fx:") ? particlesOf(k.slice(3)) as Record<string, unknown> | null : k.startsWith("audio:") ? (world.byPath.get(k.slice(6))?.source?.audio as unknown as Record<string, unknown> | undefined) ?? null : k.startsWith("alayers:") ? (world.byPath.get(k.slice(8))?.source?.animLayers as unknown as Record<string, unknown> | undefined) ?? null : k.startsWith("comps:") ? (world.byPath.get(k.slice(6))?.source?.components as unknown as Record<string, unknown> | undefined) ?? null : k.startsWith("clip:") ? (animLib.clips[k.slice(5)] as unknown as Record<string, unknown> | undefined) ?? null : k.startsWith("ctrl:") ? (animLib.controllers[k.slice(5)] as unknown as Record<string, unknown> | undefined) ?? null : k.startsWith("tl:") ? (animLib.timelines?.[k.slice(3)] as unknown as Record<string, unknown> | undefined) ?? null : null;
  /** an instance's component field values by key ("compov:<root path>" on the undo stack) */
  const compOvNow = (root: string) => {
    const o = world.byPath.get(root)?.source?.overrides; if (!o) return null;
    const out = Object.fromEntries(Object.entries(o).filter(([, v]) => v.comps).map(([k, v]) => [k, structuredClone(v.comps)]));
    return Object.keys(out).length ? out : null;
  };
  // the component clipboard (Copy Component; the ⋮ menus), kept across the reload a save makes
  const CLIP_KEY = "pk-edit-clip";
  /** `root`: a component copied from a prefab's instance: that instance's root (its "./" paths name objects in it) */
  type Clip = { kind: "transform" | "particles" | "material" | "component"; value: unknown; from: string; root?: string };
  let clip: Clip | null = null;
  try { clip = JSON.parse(sessionStorage.getItem(CLIP_KEY) ?? "null") as Clip | null; } catch { /* none */ }
  const lastData = new Map<DataKey, unknown>();
  const dataNow = (k: DataKey) => k === "notes" ? notes.snapshot() : k.startsWith("compov:") ? compOvNow(k.slice(7)) : structuredClone(dataObj(k));
  for (const k of ["strings", "mixer", "render", "ui", "prefabcomps", "presets", "config", "light", "toon", "fog", "nav", "physics", "lights", "lightmapping", "wind", ...Object.keys(defs).map((n) => "material:" + n), ...zoneRoots.map((_, i) => "zone:" + i), ...world.placed.filter((x) => particlesOf(x.path)).map((x) => "fx:" + x.path), ...world.placed.filter((x) => x.source?.audio).map((x) => "audio:" + x.path), ...world.placed.filter((x) => x.source?.animLayers).map((x) => "alayers:" + x.path), ...world.placed.filter((x) => x.source?.components).map((x) => "comps:" + x.path), ...world.placed.filter((x) => x.source?.prefab).map((x) => "compov:" + x.path), ...Object.keys(animLib.clips).map((n) => "clip:" + n), ...Object.keys(animLib.controllers).map((n) => "ctrl:" + n), ...Object.keys(animLib.timelines ?? {}).map((n) => "tl:" + n)]) lastData.set(k, dataNow(k));
  const recordData = (k: DataKey) => {
    const before = lastData.get(k), after = dataNow(k);
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    undo.push({ data: k, before, after }); redo.length = 0; lastData.set(k, after);
  };
  /** several data objects changed by one edit (several selected): one undo step for all of them */
  const recordDataMany = (keys: DataKey[]) => {
    const steps = keys.flatMap((k) => { const before = lastData.get(k), after = dataNow(k); if (JSON.stringify(before) === JSON.stringify(after)) return []; lastData.set(k, after); return [{ data: k, before, after }]; });
    if (!steps.length) return;
    undo.push(steps.length === 1 ? steps[0] : { many: steps }); redo.length = 0;
  };
  // Assets › Convert Standard Materials to Toony Colors (Tyler, 2026-11-30: "vui lòng chuyển tất cả standard material sang
  // toony color"): the project's materials of Unity's Standard shader turned into Toony Colors, one undo step, saved with
  // the next Save. Asked for, never on opening (Will, 2026-12-01: a playable's Standard materials match its Unity
  // reference; turning them all at once changes its look)
  const standardMats = () => Object.keys(defs).filter((n) => defs[n]?.kind === "standard");
  const convertStandardToToon = () => {
    if (refuse()) return;
    const list = standardMats();
    if (!list.length) { panels?.status("no material of Unity's Standard in this project"); return; }
    for (const n of list) { standardToToon(defs[n]); pendingRebuild.add(n); materialsDirty = true; changedMats.add(n); }
    recordDataMany(list.map((n) => `material:${n}` as DataKey));
    showMats();
    panels?.status(`${list.length} material${list.length === 1 ? "" : "s"} of Unity's Standard turned into Toony Colors (${list.slice(0, 4).join(", ")}${list.length > 4 ? "…" : ""}), not saved: Save keeps ${list.length === 1 ? "it" : "them"}, ${MOD}Z puts ${list.length === 1 ? "it" : "them"} back`);
  };
  /** put a data object back to a recorded state, in place (the game and the panels hold this object), and show it */
  const applyData = (k: DataKey, state: unknown) => {
    if (k.startsWith("active:")) { setActivePath(k.slice(7), state as boolean); return; }
    if (k.startsWith("static:")) { setStaticPath(k.slice(7), state === true); showTag(); return; }
    if (k.startsWith("cast:")) { setCastPath(k.slice(5), state !== false); showRenderer(); return; }
    if (k.startsWith("lmscale:")) { setLmScalePath(k.slice(8), typeof state === "number" ? state : 1); showRenderer(); bakeUi.show(); return; }
    if (k.startsWith("tag:")) { setTagPath(k.slice(4), (state as string | null) ?? null); showTag(); return; }
    if (k.startsWith("layer:")) { setLayerPath(k.slice(6), (state as number) ?? 0); showTag(); return; }
    if (k === "sortlayers") { applyLayers(state as LayersState); return; }
    // (showComponents too: a component field drawn by this sprite, a pad's Icon, reads it back)
    if (k.startsWith("sprite:")) { setSpritePath(k.slice(7), state as SpriteLook); showSprite(); showComponents(); return; }
    if (k.startsWith("text:")) { setTextPath(k.slice(5), (state as TextDef | null) ?? null); showText(); return; }
    // (its last state kept too: the next edit's undo step starts from what this one put back, not from before it)
    if (k === "ui") { screenUi.data = structuredClone(state as UiFile); lastData.set(k, structuredClone(state)); uiDirty = true; canvasUi?.refresh(); return; }
    if (k.startsWith("order:")) { setOrderPath(k.slice(6), (state as number | null) ?? undefined); showSprite(); return; }
    if (k.startsWith("audio:")) { applyAudio(k.slice(6), state as AudioSourceDef | null); return; }
    if (k.startsWith("alayers:")) { applyCodeLayers(k.slice(8), state as CodeLayer[] | null); return; }
    // undefined: nothing was recorded before (a key never seen), not "no components" (2026-11-30 (review): undoing the first
    // edit on a live copy took every component away)
    if (k.startsWith("comps:")) { if (state !== undefined) applyComponents(k.slice(6), state as ComponentDef[] | null); return; }
    if (k.startsWith("compov:")) { applyCompOv(k.slice(7), state as Record<string, CompOverrides> | null); return; }
    if (k.startsWith("animref:") || ((k.startsWith("clip:") || k.startsWith("ctrl:") || k.startsWith("tl:")) && (state == null || !dataObj(k)))) { applyAnim(k, state); return; }
    if (k === "notes") { notes.restore(state as ReturnType<typeof notes.snapshot>); lastData.set(k, notes.snapshot()); notesDirty = true; panels?.refreshTree(); return; }
    if (k === "toon") layout.render.toon ??= {};
    if (k === "fog") layout.render.fog ??= { mode: "off" };
    if (k === "nav") layout.render.nav ??= {};
    if (k === "physics") layout.render.physics ??= {};
    if (k === "lights") layout.render.lights ??= {};
    if (k === "lightmapping") layout.render.lightmapping ??= {};
    if (k === "strings") { setStrings(structuredClone(state) as ReturnType<typeof localeStrings>); lastData.set(k, structuredClone(state)); stringsDirty = true; localeWin?.refresh(); canvasUi?.refresh(); return; }
    // (the default presets: absent when none is set, so put back whole, as the mixer is)
    if (k === "presets") { if (state) layout.presets = structuredClone(state) as NonNullable<typeof layout.presets>; else delete layout.presets; lastData.set(k, structuredClone(state)); structural = true; layoutBack(); showComponents(); return; }
    if (k === "mixer") { layout.render.mixer = structuredClone(state ?? {}) as NonNullable<typeof layout.render.mixer>; lastData.set(k, structuredClone(state)); structural = true; mixerWin?.refresh(); showAudio(); return; }
    if (k === "render") { renderFile = structuredClone(state ?? {}) as typeof renderFile; lastData.set(k, structuredClone(state)); renderDirty = true; applyPost(); panels?.refreshLight(); return; }
    const o = dataObj(k); if (!o) return;
    for (const key of Object.keys(o)) delete o[key];
    Object.assign(o, structuredClone(state));
    lastData.set(k, structuredClone(state));
    if (k === "config") { configDirty = true; fitGame(); panels?.refreshConfig(); }
    else if (k === "light") { lightChanged(); panels?.refreshLight(); }
    else if (k === "toon") { toonChanged(); panels?.refreshLight(); }
    else if (k === "fog") { fogChanged(); panels?.refreshLight(); }
    else if (k === "nav") navChanged();
    else if (k === "physics") { physicsChanged(); showColliders(); } // (a Physic Material's numbers shown again)
    else if (k === "lights") { lightsChanged(); panels?.refreshLight(); }
    else if (k === "lightmapping") { panels?.refreshLight(); bakeUi.show(); }
    else if (k === "wind") { windChanged(); panels?.refreshLight(); }
    else if (k.startsWith("zone:")) { paintZone(zoneRoots[Number(k.slice(5))]); structural = true; showColliders(); }
    else if (k.startsWith("fx:")) { const path = k.slice(3); rebuildFx(path); changedFxObjects.add(path); fxSnap.delete(path); panels?.refreshFx(); }
    else if (k.startsWith("clip:") || k.startsWith("ctrl:")) { markAnimOrBack(k); animWin.refresh(); animatorWin.refresh(); showAnimator(); }
    else if (k.startsWith("tl:")) { markAnimOrBack(k); timelineWin.refresh(); }
    else if (k.startsWith("effect:")) { const i = Number(k.slice(7)); effects[i].changed?.(); effectsDirty = true; changedFx.add(effects[i].name); panels?.refreshEffect(i); }
    // the prefabs' root components (a UI rename's rules, 2026-11-30 (review)): the layout saved, the World built again from
    // it by the save's reload (its instances hold their prefab's components as they were opened)
    else if (k === "prefabcomps") { structural = true; rebuild = true; showComponents(); }
    else { const name = k.slice(9); pendingRebuild.add(name); materialsDirty = true; changedMats.add(name); showMats(); showGrid(); graphWin?.refresh(); lastToneOf.set(name, typeof defs[name]?.tone === "string" ? defs[name].tone as string : undefined); panels?.refreshLight(); }
  };
  const step = (from: Edit[], to: Edit[], key: "before" | "after") => {
    settleTyping(); settleOrder(); settleSprite(); // a typed number not yet left: its own step first, so an undo takes it back
    const e = from.pop(); if (!e) { panels?.status(key === "before" ? "nothing to undo" : "nothing to redo"); return; }
    if ("file" in e) { from.push(e); void stepFile(from, to, e, key); return; }
    if ("mats" in e) {
      const pn = world.byPath.get(e.mats.path), v = key === "before" ? e.mats.before : e.mats.after;
      if (pn) { setMats(pn, v); if (v?.[0]) showMaterialLive(pn, v[0]); }
      structural = true; to.push(e); showRenderer();
      panels?.status(`${key === "before" ? "undone" : "redone"}: ${e.label}${v?.[0] ? "" : " (its own material shows after the next reload)"}, not saved`); layoutBack(); return;
    }
    if ("swap" in e) {
      for (const x of e.swap) applySwap(x.path, x[key]);
      structural = true; to.push(e); setSelection(selection, selected); showRenderer();
      panels?.status(`${key === "before" ? "undone" : "redone"}: ${e.label}, not saved`); layoutBack(); return;
    }
    if ("placed" in e) { if (key === "before") unplaceLive(e.placed); else replaceLive(e.placed); to.push(e); panels?.status(`${key === "before" ? "undone" : "redone"}: ${e.label}, not saved`); return; }
    if ("unplaced" in e) { if (key === "before") for (const x of [...e.unplaced].reverse()) replaceLive(x); else for (const x of e.unplaced) unplaceLive(x); to.push(e); panels?.status(`${key === "before" ? "undone" : "redone"}: ${e.label}, not saved`); layoutBack(); return; }
    if ("pose" in e) { if (!animPreview && !windowClip()) for (const x of e.pose) restPose(world.bones.get(x.path)?.character); for (const x of e.pose) { const t = world.nodes.get(x.path); if (t) applyTRS(t, x[key]); } to.push(e); panels?.refresh(); panels?.status(`${key === "before" ? "undone" : "redone"}: ${e.label} (the edit view only)`); return; }
    if ("adjust" in e) { setAdjust(e.adjust[key]); to.push(e); panels?.status(`${key === "before" ? "undone" : "redone"}: ${e.label} (Adjust: ${adjust.offs.size + adjust.pins.size} change(s))`); return; }
    for (const x of "many" in e ? e.many : [e]) {
      if ("data" in x) applyData(x.data, x[key]);
      else { const t = world.nodes.get(x.path); if (t) applyTRS(t, x[key]); dirty.add(x.path); }
    }
    panels?.refresh();
    if ("many" in e && e.many.some((x) => "data" in x && x.data.startsWith("active:"))) panels?.showActive(selected?.source ? selected.source.active !== false : null, selected ? gameDriven(selected) : "", mixedActive());
    to.push(e);
    const d = "data" in e ? e.data : "";
    const animWord = (k: string) => k.startsWith("tl:") ? `timeline ${k.slice(3)}` : k.startsWith("ctrl:") ? `controller ${k.slice(5)}` : k.startsWith("clip:") ? `clip ${k.slice(5)}` : k.startsWith("animref:") ? `the Animator of ${k.split("/").pop()}` : null;
    const manyAnim = "many" in e && e.many.every((x) => "data" in x && animWord(x.data));
    const what = manyAnim ? (e as { many: { data: string }[] }).many.map((x) => animWord(x.data)).join(", ") : "many" in e ? `${e.many.length} objects` : animWord(d) ? animWord(d)! : !d ? (e as { path: string }).path.split("/").pop()
      : d === "toon" ? "ambient and tone groups"
      : d === "fog" ? "fog"
      : d === "presets" ? "default presets"
      : d.startsWith("zone:") ? `collider of ${zoneRoots[Number(d.slice(5))]?.z.path.split("/").pop()}`
      : d.startsWith("effect:") ? `effect ${effects[Number(d.slice(7))]?.name}`
      : d.startsWith("active:") ? `active flag of ${d.split("/").pop()}`
      : d.startsWith("static:") ? `Static of ${d.split("/").pop()}`
      : d.startsWith("lmscale:") ? `Scale In Lightmap of ${d.split("/").pop()}`
      : d.startsWith("cast:") ? `Cast Shadows of ${d.split("/").pop()}`
      : d.startsWith("order:") ? `Order in Layer of ${d.split("/").pop()}`
      : d.startsWith("sprite:") ? `Sprite Renderer of ${d.split("/").pop()}`
      : d.startsWith("text:") ? `Text of ${d.split("/").pop()}`
      : d === "ui" ? "screen UI"
      : d.startsWith("layer:") ? `Layer of ${d.split("/").pop()}`
      : d.startsWith("tag:") ? `Tag of ${d.split("/").pop()}`
      : d.startsWith("audio:") ? `Audio Source of ${d.split("/").pop()}`
      : d.startsWith("alayers:") ? `Animation Layers of ${d.split("/").pop()}`
      : d.startsWith("comps:") ? `gameplay components of ${d.split("/").pop()}`
      : d.replace("material:", "material ");
    panels?.status(`${key === "before" ? "undone" : "redone"}: ${what}${plainMode() ? "" : ` (${undo.length} to undo, ${redo.length} to redo)`}`);
    sceneAssets?.pickChanged(); // a colour taken back: the ring on the swatches follows it
    layoutBack();
  };
  /** the layout as it is on disk again (an Animator, an active flag, a collider undone): nothing of it waits for Save */
  const layoutBack = () => { if (structural && norm(formatLayout(layout)) === diskLayout) structural = false; };
  /** undo / redo a duplicate or a delete: write the layout file back as it was (or again as it became); the page reloads
   * with the stacks kept (pagehide above). Refused when the file has changed since: that state is not this entry's */
  let stepping = false;
  const stepFile = async (from: Edit[], to: Edit[], e: Extract<Edit, { file: "layout" }>, key: "before" | "after") => {
    if (stepping || refuse()) return; // the file is written at once
    const word = key === "before" ? "undo" : "redo";
    if (norm(key === "before" ? e.after : e.before) !== diskLayout) { panels?.status(`cannot ${word} the ${e.label}: the layout file has changed since (Undo save puts back the last save)`); return; }
    if (unsaved() && !await ask(`To ${word} the ${e.label} the layout file is written and the page reloads.\n\nThere are unsaved edits: lose them?`, "Lose them", true)) return;
    stepping = true;
    from.pop(); to.push(e);
    panels?.status(`${word === "undo" ? "undoing" : "redoing"} the ${e.label}…`);
    carry(`${word === "undo" ? "undone" : "redone"}: ${e.label}${plainMode() ? "" : ` (${undo.length} to undo, ${redo.length} to redo)`}`);
    leaving = true;
    const writes: { file: DataFile; text: string }[] = [{ file: "layout", text: e[key] }];
    if (e.rename) {
      // several (a new parent for several objects): undone last first
      const list = ([] as PathChange[]).concat(e.rename), order = key === "before" ? [...list].reverse() : list;
      let moves = 0, notesN = 0;
      for (const r of order) {
        const [a, b] = key === "before" ? [r.to, r.from] : [r.from, r.to];
        const refs = rebaseRefs(a, b); moves += refs.moves; notesN += refs.notes;
        followRename(a, b);
      }
      if (moves && ctx.effectsFile) writes.push({ file: "effects", text: JSON.stringify(ctx.effectsFile, null, 1) + "\n" });
      if (notesN) writes.push({ file: "notes", text: await notes.merged() });
    }
    try { await post(writes); }
    catch (err) { to.pop(); from.push(e); leaving = false; stepping = false; panels?.status(`${word} failed: ${err}`); return; }
    if (ctx.option) location.reload(); // an option's files are not imported by the game: no reload comes by itself
  };
  /** a duplicate, a delete or a rename goes on the stack; zone entries before it go (their indices may shift with the zones) */
  // a file-level step changes what the World built (an object made, gone, moved in the tree): the save after it reloads
  // the page to build it again; any other save is quiet (build/vite.mjs: the page shows it already), unless a step that
  // applied itself live sets it back
  let rebuild = false;
  const recordFile = (before: string, after: string, label: string, rename?: PathChange | PathChange[]) => {
    rebuild = true;
    for (const s of [undo, redo]) for (let i = s.length - 1; i >= 0; i--) { const x = s[i]; if ("data" in x && x.data.startsWith("zone:")) s.splice(i, 1); }
    undo.push({ file: "layout", before, after, label, ...(rename ? { rename } : {}) }); redo.length = 0;
  };
  /** an object renamed (or back): the stacks' steps on it and under it, and the selection the reload restores, follow */
  const followRename = (from: string, to: string) => {
    const fix = (x: { path?: string; data?: string }) => {
      if (typeof x.path === "string") x.path = rebase(x.path, from, to);
      for (const k of ["active:", "static:", "lmscale:", "cast:", "fx:", "order:", "sprite:", "text:", "layer:", "tag:"]) if (x.data?.startsWith(k)) x.data = k + rebase(x.data.slice(k.length), from, to);
    };
    for (const s of [undo, redo]) for (const e of s) for (const x of "many" in e ? e.many : [e]) fix(x as { path?: string; data?: string });
    selection = selection.map((x) => ({ path: rebase(x.path, from, to) }) as PlacedNode);
    selected = selected ? selection.find((x) => x.path === rebase(selected!.path, from, to)) ?? null : null;
    saveState();
  };

  // the Collider section (ui.ts): the selection's zones, what the game does with each, and their edits (layer, centre,
  // size; Is Trigger is shown as exported). An edit recomputes the stored bounds, redraws the zone and goes on the undo stack
  const layerName = (n: number) => ctx.layerNames?.[n] ?? "";
  const zoneDoes = (z: Zone) => {
    const owner = world.placed.find((p) => p.path === z.path), body = !!owner && slotsOf(owner).some((x) => x.def.type === "Rigidbody");
    if (body && !z.trigger) return z.enabled ? "The Rigidbody's shape: it moves, falls and is pushed with its object (as Unity's), the Wall layer or not." : "Off: the Rigidbody measures its meshes instead.";
    if (z.type === "sphere") return "A sphere: the game does not use it (on an object with a Rigidbody, its shape).";
    if (!(z.enabled && z.active)) return "Off: the game ignores it until its object is active.";
    const wall = `layer ${WALL}${layerName(WALL) ? " " + layerName(WALL) : ""}`;
    const cap = z.type === "capsule";
    if (z.type === "mesh") return z.layer === WALL ? `Blocks the player by its meshes' own shape seen from above (the ${wall}): ${z.convex ? "their outline's convex hull (Convex)" : "every steep face (a wall, a side, a post; not a top or a ramp)"}, read as the object stands at the start; a player walking on the ground (Ground on) jumps over a low one and walks under one above its head. Is Trigger: an area by its bounds instead.` : `An area the game tests (any layer but ${wall}), by its meshes' bounds.`;
    // (as systems/zones.ts reads them: a box on the Wall layer is a wall whatever Is Trigger says, as v2's walls were trigger
    // colliders; a capsule is an area only when Is Trigger, a wall only on the Wall layer, else nothing the game uses)
    const heights = "within the heights it spans: a player walking on the ground (Ground on) steps over one under its Step height, jumps over a low one and walks under one above its head; to keep it in, make it taller than the jump";
    if (cap) {
      if (z.trigger) return `An area the game tests (Is Trigger on, any layer), by its world-aligned bounds (the faint box round the capsule).`;
      return z.layer === WALL ? `Blocks the player (the ${wall}; seen from above, a capsule is its round-ended footprint) ${heights}.` : `Not used by the game: a capsule blocks only on the ${wall} and is an area only when Is Trigger.`;
    }
    return z.layer === WALL ? `Blocks the player (the ${wall}: a box there blocks whatever Is Trigger says) ${heights}.` : `An area the game tests (any layer but ${wall}), by its world-aligned bounds (a turned box: the faint box round it).`;
  };
  function showColliders() {
    if (!panels) return;
    const list: ColliderView[] = [];
    if (selected) zoneRoots.forEach((zr, i) => {
      if (zr.z.path !== selected!.path) return;
      const z = zr.z, names = new Map<number, string>([[0, layerName(0)], [WALL, layerName(WALL)], ...Object.entries(ctx.layerNames ?? {}).map(([n, v]) => [Number(n), v] as [number, string]), [z.layer, layerName(z.layer)]]);
      // `live`: typed or dragged in the Inspector: shown at once (the wireframe, the handles), the undo step and the panel
      // redrawn when it is let go (the step from before the first live change: lastData is not moved meanwhile)
      const edit = (change: () => void, live = false) => { change(); refreshBounds(z); paintZone(zr); structural = true; if (live) return; recordData("zone:" + i); showColliders(); panels?.status("collider changed, not saved"); };
      // its Physic Material (Unity's, kept with the scene by name): picked, made, its numbers changed, each one undo step
      // with the collider (a material shared by colliders changes for all of them, as Unity's asset)
      const mats = () => (layout.render.physics ??= {}).materials ??= {};
      const matEdit = (change: () => void, what: string, live = false) => { change(); refreshBounds(z); paintZone(zr); structural = true; physicsChanged(); if (live) return; recordDataMany(["physics", `zone:${i}`]); showColliders(); panels?.status(`${what}, not saved`); };
      const mat = z.material ? layout.render.physics?.materials?.[z.material] : undefined;
      list.push({
        title: z.type === "box" ? "Box collider" : z.type === "mesh" ? "Mesh collider" : z.type === "capsule" ? "Capsule collider" : "Sphere collider", does: zoneDoes(z), layer: z.layer, layers: [...names].sort((a, b) => a[0] - b[0]), trigger: z.trigger,
        center: z.center, size: z.type === "box" ? z.size! : null, radius: z.type === "mesh" ? undefined : z.radius,
        ...(z.type === "mesh" ? { mesh: true, convex: !!z.convex, onConvex: (v: boolean) => edit(() => { if (v) z.convex = true; else delete z.convex; }) } : {}),
        ...(z.type === "capsule" ? {
          height: z.height ?? 2, direction: z.direction ?? 1,
          onHeight: (h: number, live?: boolean) => { edit(() => { z.height = Math.round(h * 1e4) / 1e4; }, live); placeHandles(); },
          onDirection: (d: number) => { edit(() => { z.direction = d; }); placeHandles(); },
        } : {}),
        material: z.material ?? "", materials: Object.keys(layout.render.physics?.materials ?? {}).sort(), matValues: z.material ? physMat(mat) : null, matMissing: !!z.material && !mat,
        onMaterial: (name) => matEdit(() => { if (name) z.material = name; else delete z.material; }, name ? `Physic Material ${name} on the collider` : "the collider's Physic Material taken off"),
        onNewMaterial: () => {
          const taken = new Set(Object.keys(layout.render.physics?.materials ?? {}));
          let n = 1, name = "New Physic Material"; while (taken.has(name)) name = `New Physic Material ${++n}`;
          matEdit(() => { mats()[name] = { ...PHYS_MAT_DEFAULTS }; z.material = name; }, `Physic Material ${name} made (Unity's defaults) and put on the collider`);
        },
        onMatField: (key, v, live) => { if (!z.material) return; const name = z.material; matEdit(() => { mats()[name] = { ...physMat(mats()[name]), [key]: v }; }, `Physic Material ${name}: ${key}`, live); },
        onLayer: (n) => edit(() => { z.layer = n; }),
        onCenter: (v, live) => { edit(() => { z.center = v.map((x) => Math.round(x * 1e4) / 1e4); }, live); placeHandles(); },
        onSize: (v, live) => { edit(() => { z.size = v.map((x) => Math.round(x * 1e4) / 1e4); }, live); placeHandles(); },
        onRadius: (r, live) => { edit(() => { z.radius = Math.round(r * 1e4) / 1e4; }, live); placeHandles(); },
        removeWhy: onHold() ? "the AI is working: wait for its turn to end" : null, onRemove: () => void removeCollider(i).catch(failed("remove the collider")),
        editing: colEdit?.i === i, onEdit: () => (colEdit?.i === i ? stopColEdit() : startColEdit(i)),
      });
    });
    // Unity's Add Component: one object selected, its own (not a part of a prefab instance): the colliders (sized to its
    // meshes) and a Particle System (Unity's new one; an object has one at most)
    const one = selection.length === 1 && selected ? selected : null;
    const base = !one ? "" : onHold() ? "the AI is working: wait for its turn to end" : one.bone ? "a bone of the model: its clips pose it" : !one.source || one.instanceRoot ? "a part of a prefab: open the prefab to add one" : "";
    const add = one ? { items: [
      { label: "Box Collider", why: base || null, run: () => void addCollider(one, "box").catch(failed("add the collider")) },
      { label: "Sphere Collider", why: base || null, run: () => void addCollider(one, "sphere").catch(failed("add the collider")) },
      { label: "Capsule Collider", why: base || null, run: () => void addCollider(one, "capsule").catch(failed("add the collider")) },
      { label: "Mesh Collider", why: base || (!hasMeshes(one.path) ? "it has no mesh: a Mesh Collider takes its object's meshes as its shape" : null), run: () => void addCollider(one, "mesh").catch(failed("add the collider")) },
      { label: "Particle System", why: base || (one.source?.particles ? "it has a Particle System already" : null), run: () => void addParticles(one).catch(failed("add the Particle System")) },
      { label: "Animator", why: base || (one.source?.anim ? "it has an Animator already" : null), run: () => { if (addAnimator(one.path) !== null) showAnimator(); } },
      { label: "Audio Source", why: base || (one.source?.audio ? "it has an Audio Source already" : null), run: () => addAudio(one, null) },
      { label: "Sprite Renderer", why: base || (one.source?.sprite ? "it has a Sprite Renderer already" : one.source?.mesh || one.source?.skinned ? "it draws a model (Mesh Renderer): a sprite goes on an object of its own" : null), run: () => addSpriteRenderer(one) },
      { label: "Image (world-space Canvas)", why: base || (one.source?.sprite ? (one.source.uiImage ? "it has an Image already" : "it has a Sprite Renderer already") : one.source?.mesh || one.source?.skinned ? "it draws a model (Mesh Renderer): an Image goes on an object of its own" : null), run: () => addImage(one) },
      { label: "TextMeshPro - Text", why: base || (one.source?.text ? "it has a Text already" : one.source?.mesh || one.source?.skinned || one.source?.sprite ? "it draws a model or a sprite: a text goes on an object of its own (GameObject › 3D Object › Text - TextMeshPro)" : null), run: () => addText(one) },
      { label: "Sprite Mask", why: base || (one.source?.spriteMask ? "it has a Sprite Mask already" : null), run: () => addSpriteMask(one) },
      { label: "Animation Layers", why: base || (one.source?.animLayers ? "it has Animation Layers already" : null), run: () => addCodeLayers(one) },
      // the gameplay components (D-177, systems/components.ts; their fields: componentspec.ts)
      ...COMPONENT_SPECS.filter((c) => !c.hidden).map((c) => ({ label: c.project ? `${c.label} (this playable)` : c.label, why: base || addCompWhy(one) || (slotsOf(one).some((x) => x.def.type === c.type) ? `it has a ${c.label} already` : null), run: () => addComponent(one, c.type) })),
      (() => { const v = clip?.kind === "component" ? clip.value as ComponentDef : null, l = v ? specOf(v.type)?.label ?? v.type : "";
        return { label: v ? `Paste Component As New (${l})` : "Paste Component As New", why: base || addCompWhy(one) || (!v ? "copy a gameplay component first (its ⋮ › Copy Component)" : slotsOf(one).some((x) => x.def.type === v.type) ? `it has a ${l} already` : null), run: () => addComponent(one, v!.type, clipFor(one) as unknown as Record<string, unknown>) }; })(),
    ] } : selection.length > 1 ? (() => {
      // several selected: the colliders on each of them (Unity's Add Component on a multi-selection; 2026-12-05, a store's
      // twenty walls), an Image and the gameplay components too (2026-12-07: eight pets' order badges); the rest
      // stay one object's
      const many = selection.filter((x) => world.nodes.get(x.path));
      const whyMany = onHold() ? "the AI is working: wait for its turn to end" : many.some((x) => x.bone) ? "a bone of a model is selected: its clips pose it"
        : many.some((x) => !x.source || x.instanceRoot) ? "a part of a prefab is selected: open the prefab to add one" : null;
      const col = (label: string, type: "box" | "sphere" | "capsule" | "mesh", why: string | null) => ({ label: `${label} (${many.length} objects)`, why: whyMany || why, run: () => void addColliders(many, type).catch(failed("add the colliders")) });
      const n = many.length;
      const image = { label: `Image (world-space Canvas) (${n} objects)`, why: whyMany || (many.some((x) => x.source?.sprite) ? "one of them has an Image or a Sprite Renderer already" : many.some((x) => x.source?.mesh || x.source?.skinned) ? "one of them draws a model (Mesh Renderer): an Image goes on an object of its own" : null), run: () => addImage(many) };
      const comps = COMPONENT_SPECS.filter((c) => !c.hidden).map((c) => ({ label: `${c.project ? `${c.label} (this playable)` : c.label} (${n} objects)`,
        why: whyMany || many.map((x) => addCompWhy(x)).find(Boolean) || (many.some((x) => slotsOf(x).some((y) => y.def.type === c.type)) ? `one of them has a ${c.label} already` : null),
        run: () => { for (const x of many) addComponent(x, c.type); } }));
      return { items: [col("Box Collider", "box", null), col("Sphere Collider", "sphere", null), col("Capsule Collider", "capsule", null),
        col("Mesh Collider", "mesh", many.some((x) => !hasMeshes(x.path)) ? "one of them has no mesh: a Mesh Collider takes its object's meshes as its shape" : null), image, ...comps] };
    })() : null;
    panels.showColliders(list, add);
    showRenderer(); showGrid(); showSprite(); showText(); showAnimator(); showAudio(); showCodeLayers(); showComponents();
  }
  /** an object drawn with another material at once (the edit mode's copies share their master's material: a copy of the
   * object's own takes its place, put right on the next build); false when it cannot be shown here */
  function showMaterialLive(pn: PlacedNode, name: string): boolean {
    // (its whole list: a mesh of several sub-meshes draws each with its own, World.materialFor)
    const m = world.meshes.get(pn.path), src = m instanceof InstancedMesh ? m.sourceMesh : (m as Mesh | undefined);
    const mat = src ? world.materialFor(pn.mats?.length ? pn.mats : [name], src) : null;
    if (!mat || !m) return false;
    if (m instanceof InstancedMesh) {
      const own = m.sourceMesh.clone(`${m.name}:own`, m.parent, true) as Mesh;
      own.position.copyFrom(m.position); own.scaling.copyFrom(m.scaling);
      if (m.rotationQuaternion) own.rotationQuaternion = m.rotationQuaternion.clone(); else own.rotation.copyFrom(m.rotation);
      own.material = mat; own.metadata = m.metadata; own.isPickable = m.isPickable; own.receiveShadows = m.sourceMesh.receiveShadows; own.setEnabled(m.isEnabled());
      ctx.lighting.addCaster(own); world.meshes.set(pn.path, own); m.dispose();
    } else m.material = mat;
    // the outline and the Inspector follow the new mesh
    setSelection(selection, selected);
    return true;
  }
  /** Unity's Mesh Renderer for one selected object with a mesh (its own, or a part of a prefab instance: an override) */
  /** the World Grid block (Tyler, 2026-11-30: "tách nó ra 1 phần riêng, khi click vào floor của world mới hiện"): one object
   * selected that draws a floor, a mesh of its own (not a child object's) lying flat and wide: its height at most a quarter of
   * its narrower side, that side 2 u at least (a ground plane, a gray-box's floor slab; not a 1.8 u pad), whose material
   * draws a grid already (the basic scene's M_Floor: turned off and on, its lines tuned there; no other scene shows it).
   * Its materials of materials.json are listed; the grid is theirs (scene/grid.ts) */
  function showGrid() {
    if (!panels) return;
    const pn = selection.length === 1 ? selected : null, t = pn ? world.nodes.get(pn.path) : undefined;
    if (!pn || !t) { panels.showGrid(null); return; }
    const placed = new Set<unknown>(world.nodes.values()), names = new Set<string>();
    for (const m of [...(t instanceof Mesh ? [t] : []), ...t.getChildMeshes(false)]) {
      const n = m.material?.name;
      if (!n || !defs[n] || m.name.startsWith("edit:") || !m.isEnabled() || m.getTotalVertices() <= 0) continue;
      let up = m as TransformNode | null; while (up && up !== t && !placed.has(up)) up = up.parent as TransformNode | null;
      if (up !== t) continue; // a child object's mesh: that object's floor
      const e = m.getBoundingInfo().boundingBox.extendSizeWorld, side = Math.min(e.x, e.z) * 2;
      // (only where its material draws a grid already: the basic test scene's floor; a playable's own floors never show
      // the block, Tyler, 2026-11-30: "chỉ hiện world grid trên scene test, các scene khác ko cần")
      if (side >= 2 && e.y * 2 <= side * 0.25 && defs[n].grid) names.add(n);
    }
    if (!names.size) { panels.showGrid(null); return; }
    const masters = new Set<unknown>(world.masters.values());
    const users = (n: string) => scene.meshes.filter((m) => m.material?.name === n && !m.name.startsWith("edit:") && !(masters.has(m) && !m.isEnabled())).length;
    const list = [...names];
    panels.showGrid({ materials: list.filter((n) => gridKind(defs[n])).map((n) => ({ name: n, def: defs[n], users: users(n) })), others: list.filter((n) => !gridKind(defs[n])) });
  }
  function showRenderer() {
    if (!panels) return;
    const pn = selection.length === 1 ? selected : null, own = pn ? (pn.source ?? (pn.prefabNode ? pn : null)) : null;
    if (!pn || !(own?.mesh || own?.rig)) { panels.showRenderer(null); return; }
    const part = !pn.source, mats = own.mats ?? [];
    panels.showRenderer({
      mesh: own.mesh ?? `${own.rig} (a character's skinned mesh)`, mats, options: Object.keys(materialDefs).sort(), override: part, overridden: part && !!overridesOf(pn)?.mats,
      why: onHold() ? "the AI is working: wait for its turn to end" : null,
      onSet: (name, element) => void assignMaterial(name, pn, element ?? 0).catch(failed("put the material on")),
      // its mesh's sub-meshes (a model's material slots: one Element each, as Unity's Materials list)
      subMeshes: (() => { const m = world.meshes.get(pn.path), src = m instanceof InstancedMesh ? m.sourceMesh : (m as Mesh | undefined); return src?.subMeshes?.length ?? 1; })(),
      onOpen: (name) => { if (!(name in materialDefs)) return; focusedMaterial = name; showMats(); panels?.showTab("Material"); },
      onPing: (name) => { if (!project.pingMaterial(name)) panels?.status(`${name}: not in the Project panel's materials`); },
      meshWhy: onHold() ? "the AI is working: wait for its turn to end" : meshSwapWhy(pn),
      onPingMesh: () => {
        if (!own.mesh) { panels?.status(`${short(pn)}: a character's mesh, with its model (${own.rig})`); return; }
        if (own.fbx === "builtin") { panels?.status(`${own.mesh}: a built-in shape (ProBuilder's, its numbers below): it has no file in the Project panel`); return; }
        if (!project.pingMesh(meshFamily(own.mesh, own.fbx), own.mesh)) panels?.status(`${own.mesh}: not in the Project panel's models`);
      },
      onPickMesh: () => void pickMesh(pn).catch(failed("pick the mesh")),
      onDropMesh: (a) => void putOnSelection({ kind: "mesh", name: a.name, family: a.family }, [pn]).catch(failed("put the mesh on")),
      shape: shapeView(pn),
      // Unity's Mesh Renderer › Lighting › Cast Shadows, on its own object (a prefab's part: in the prefab)
      cast: own.mesh ? {
        on: !own.noCast,
        why: onHold() ? "the AI is working: wait for its turn to end" : !pn.source ? "a part of a prefab: open the prefab to change it" : null,
        onSet: (on: boolean) => {
          const src = pn.source; if (!src || on === !src.noCast) return;
          undo.push({ data: "cast:" + pn.path, before: !src.noCast, after: on }); redo.length = 0;
          setCastPath(pn.path, on); showRenderer();
          panels?.status(`${short(pn)}: Cast Shadows ${on ? "On" : "Off"}, not saved`);
        },
      } : undefined,
      // Unity's Mesh Renderer › Lightmapping, for a Static object of its own: Scale In Lightmap (one undo step a change) and
      // what the last bake gave it
      lightmap: own.static && pn.source ? (() => {
        const src = pn.source!, o = ctx.lightmaps?.data?.objects[pn.path], toon = ctx.materials.isToon(own.mats?.[0] ?? "");
        return {
          scale: src.lightmapScale ?? 1,
          why: onHold() ? "the AI is working: wait for its turn to end" : null,
          baked: !toon ? "casts the baked shadows only (a toon material gets a lightmap)" : ctx.lightmaps?.stale.has(pn.path) ? "moved or changed since the bake: Generate Lighting again"
            : o ? `${o.rect[2]} × ${o.rect[3]} px${o.t ? `, ${o.t} texels/unit` : ""}` : (src.lightmapScale ?? 1) === 0 ? "not lightmapped (Scale 0)" : "not baked yet",
          onScale: (v: number) => {
            const was = src.lightmapScale ?? 1; if (v === was) return;
            undo.push({ data: "lmscale:" + pn.path, before: was, after: v }); redo.length = 0;
            setLmScalePath(pn.path, v); showRenderer(); bakeUi.show();
            panels?.status(`${short(pn)}: Scale In Lightmap ${v}, not saved; Generate Lighting (Lighting tab) bakes it`);
          },
        };
      })() : undefined,
    });
  }
  /** the model (glb) a mesh is drawn from: its `fbx` when that model has it, else the one that has a mesh of that name. A
   * layout exported from Unity names its FBX there (ProductBox), its mesh drawn from another glb (props), so `fbx` alone
   * found nothing (E150, 2026-12-01: the ping and the picker's "now" missed Lamp/Box) */
  function meshFamily(mesh: string | undefined, fbx: string | undefined): string {
    if (!mesh) return fbx ?? "";
    if (fbx && world.libraries.get(fbx)?.meshes.has(mesh)) return fbx;
    for (const [f, l] of world.libraries) if (l.meshes.has(mesh)) return f;
    return fbx ?? "";
  }
  /** Unity's Object Picker for a Mesh Filter: the project's meshes (each model's), their pictures, a search; the one it
   * draws first. The pick is put on as a drop from the Project panel is (its material kept; one undo step) */
  async function pickMesh(pn: PlacedNode) {
    // (a character's model left out, as Replace's: it comes with its rig and clips, and a still object would stand in its
    // bind pose)
    const rigFams = new Set([...(ctx.rigs ?? new Map<string, CharacterRig>()).values()].map((r) => r.family));
    const own = pn.source ?? pn, list = project.placeables().filter((p) => p.kind === "mesh" && !rigFams.has(p.family ?? "") && !world.libraries.get(p.family ?? "")?.meshes.get(p.name)?.skeleton);
    if (!list.length) { panels?.status("no model in the project: import one (Project › Import, or the Asset Library)"); return; }
    const fam = meshFamily(own.mesh, own.fbx), now = (p: { name: string; family?: string }) => p.name === own.mesh && p.family === fam;
    const cur = list.findIndex(now);
    if (cur > 0) list.unshift(...list.splice(cur, 1));
    const pick = await askChoice(`Select Mesh for ${short(pn)}`, list.map((p) => ({ label: p.name, hint: p.family ? `${p.family}.glb${now(p) ? " · now" : ""}` : "", value: p, pic: () => p.thumb() })), [], { search: true });
    if (!pick || now(pick)) return;
    await putOnSelection({ kind: "mesh", name: pick.name, family: pick.family }, [pn]);
  }
  /** ProBuilder's shape numbers for an object drawn with a built-in shape (scene/shapes.ts): each change makes the mesh
   * again at once (its name holds the numbers), one undo step as Replace Asset's; a prefab's part changes in the prefab */
  function shapeView(pn: PlacedNode): RendererView["shape"] {
    const own = pn.source; if (!own || own.fbx !== "builtin" || !own.mesh) return undefined;
    const s = parseShape(own.mesh), spec = s && shapeSpec(s.type); if (!s || !spec) return undefined;
    let shapeFrom: MeshUse | null = null;
    return {
      label: SHAPE_TEXT[spec.type]?.label ?? spec.type, about: SHAPE_TEXT[spec.type]?.about ?? "", why: onHold() ? "the AI is working: wait for its turn to end" : null,
      params: spec.params.map((p) => ({ ...p, label: SHAPE_TEXT[spec.type]?.params[p.key]?.label ?? p.key, hint: SHAPE_TEXT[spec.type]?.params[p.key]?.hint ?? "", value: s.v[p.key] })),
      // (`live`: dragged or typed: made now, the undo step from the shape before the drag when it is let go)
      onSet: (key, value, live) => {
        const now = parseShape(own.mesh!); if (!now) return;
        const name = shapeName(now.type, { ...now.v, [key]: value });
        const cur: MeshUse = { mesh: own.mesh!, fbx: own.fbx, mats: own.mats }, before = shapeFrom ?? cur, after: MeshUse = { ...cur, mesh: name };
        if (live) { if (name === own.mesh) return; shapeFrom ??= cur; if (!applySwap(pn.path, after)) panels?.status(`${short(pn)}: the shape could not be made`); return; }
        shapeFrom = null;
        if (name !== own.mesh && !applySwap(pn.path, after)) { panels?.status(`${short(pn)}: the shape could not be made`); return; }
        if (name === before.mesh) { if (before !== cur) { structural = true; setSelection(selection, selected); showRenderer(); } return; }
        const what = `${SHAPE_TEXT[spec.type]?.params[key]?.label ?? key} ${value}`;
        undo.push({ swap: [{ path: pn.path, before, after }], label: `${short(pn)}: ${what}` }); redo.length = 0;
        structural = true; setSelection(selection, selected); showRenderer();
        panels?.status(`${short(pn)}: ${what}, not saved (⌘Z takes it back)`);
      },
    };
  }

  // Unity's Add Component › Box / Sphere / Capsule Collider: a zone on the object, in its own frame, sized to its meshes (the
  // box round them in its axes; a sphere round that box; a capsule along that box's longest side, as Unity's: its height
  // that side, its radius the larger half of the other two); on layer 0 (Default), not a trigger. Saved at once, as a delete is
  /** an object draws a mesh, itself or under it (what a Mesh Collider takes) */
  const hasMeshes = (path: string) => { const n = world.nodes.get(path); if (!n) return false; const own = n as unknown as AbstractMesh; return (typeof own.getTotalVertices === "function" && own.getTotalVertices() > 0) || n.getChildMeshes(false).some((m) => !m.name.startsWith("edit:") && m.getTotalVertices() > 0); };
  const addCollider = (pn: PlacedNode, type: "box" | "sphere" | "capsule" | "mesh") => addColliders([pn], type);
  /** Add Component › a collider on each selected object (Unity's Add Component on a multi-selection): one undo step, one save */
  const addColliders = async (pns: PlacedNode[], type: "box" | "sphere" | "capsule" | "mesh") => {
    if (refuse()) return;
    pns = pns.filter((pn) => world.nodes.get(pn.path)); if (!pns.length) return;
    flush();
    const before = formatLayout(layout), made = pns.map((pn) => { const z = colliderFor(pn, type); return { pn, z, has: z.has }; });
    for (const { pn, z } of made) {
      // after the object's other zones (the order the layout keeps them in)
      const last = layout.zones.map((x, k) => (x.path === pn.path ? k : -1)).filter((k) => k >= 0).pop();
      if (last === undefined) layout.zones.push(z.zone); else layout.zones.splice(last + 1, 0, z.zone);
    }
    const kind = type === "box" ? "Box" : type === "mesh" ? "Mesh" : type === "capsule" ? "Capsule" : "Sphere", who = pns.length === 1 ? short(pns[0]) : `${pns.length} objects`;
    recordFile(before, formatLayout(layout), `add a ${type} collider to ${who}`);
    structural = true;
    panels?.status(`added a ${kind} Collider to ${who}${pns.length > 1 ? "" : made[0].has ? " round its meshes" : " (no mesh: 1 unit)"}; saving…`);
    const layers = [...new Set(made.map((x) => x.z.zone.layer))].join(", ");
    carryForSave(`${who}: a ${type} collider added (layer ${layers}, its object's; Edit Collider to drag its faces)`);
    await save();
  };
  /** a new collider on an object, sized round its meshes, on its object's layer (Unity's: a collider is on its object's layer) */
  const colliderFor = (pn: PlacedNode, type: "box" | "sphere" | "capsule" | "mesh"): { zone: Zone; has: boolean } => {
    const node = world.nodes.get(pn.path)!;
    const m = node.computeWorldMatrix(true), inv = m.clone().invert(), lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
    // Unity's: round the object's own mesh, not its children's (a wall with a low wall under it: the wall's box); an
    // object that draws nothing itself, round the meshes under it (2026-12-05, a game trial's store walls)
    const nodes = new Set<Node>(world.nodes.values()), drawn = (me: AbstractMesh) => !me.name.startsWith("edit:") && me.getTotalVertices() > 0;
    const self = node as unknown as AbstractMesh, own = (typeof self.getTotalVertices === "function" && drawn(self) ? [self] : []).concat(node.getChildMeshes(false, (x) => { for (let up: Node | null = x.parent; up && up !== node; up = up.parent) if (nodes.has(up)) return false; return !nodes.has(x); }).filter(drawn));
    for (const me of own.length ? own : node.getChildMeshes(false)) {
      if (me.name.startsWith("edit:") || !me.getTotalVertices()) continue;
      me.computeWorldMatrix(true);
      for (const c of me.getBoundingInfo().boundingBox.vectorsWorld) { const l = Vector3.TransformCoordinates(c, inv); lo.minimizeInPlace(l); hi.maximizeInPlace(l); }
    }
    const has = lo.x !== Infinity, c = has ? lo.add(hi).scaleInPlace(0.5) : Vector3.Zero(), size = has ? hi.subtract(lo) : new Vector3(1, 1, 1);
    const r4 = (x: number) => Math.round(x * 1e4) / 1e4, s = new Vector3(), q = new Quaternion(), p = new Vector3();
    m.decompose(s, q, p);
    const z: Zone = { path: pn.path, layer: layerOfNode(pn), trigger: false, enabled: true, active: pn.activeInHierarchy, type, pos: [r4(p.x), r4(p.y), r4(p.z)], rot: [r4(q.x), r4(q.y), r4(q.z), r4(q.w)], scl: [r4(s.x), r4(s.y), r4(s.z)],
      center: [r4(c.x), r4(c.y), r4(c.z)], ...(type === "box" || type === "mesh" ? { size: [r4(Math.max(0.01, size.x)), r4(Math.max(0.01, size.y)), r4(Math.max(0.01, size.z))] } : type === "capsule" ? (() => {
        // (a tie: Y, Unity's default Direction)
        const e = [size.x, size.y, size.z], top = Math.max(...e), dir = e[1] >= top - 1e-6 ? 1 : e.indexOf(top), r = Math.max(...e.filter((_, k) => k !== dir)) / 2;
        return { radius: r4(Math.max(0.01, r)), height: r4(Math.max(0.01, e[dir])), direction: dir };
      })() : { radius: r4(Math.max(0.01, Math.max(size.x, size.y, size.z) / 2)) }), bounds: { min: [0, 0, 0], max: [0, 0, 0] } };
    refreshBounds(z);
    return { zone: z, has };
  };
  /** Add Component › Particle System: Unity's new one on the object (an FX object now), the texture the other FX use */
  const addParticles = async (pn: PlacedNode) => {
    if (refuse() || !pn.source || pn.source.particles) return;
    flush();
    const before = formatLayout(layout);
    const other = world.placed.map((x) => x.source?.particles).find(isParticleDef);
    const tex = other?.renderer.texture ?? Object.keys(ctx.textureUrls ?? {})[0] ?? "";
    pn.source.particles = defaultParticles(tex);
    recordFile(before, formatLayout(layout), `a Particle System on ${short(pn)}`);
    structural = true;
    carryForSave(`${short(pn)}: a Particle System added (Unity's new one: tune it under Particle System; its ⋮ › Remove Component takes it away)`);
    await save();
  };
  /** Remove Component on a Particle System: the object keeps everything else */
  const removeParticles = async (pn: PlacedNode) => {
    if (refuse() || !pn.source?.particles) return;
    flush();
    const before = formatLayout(layout);
    delete pn.source.particles;
    recordFile(before, formatLayout(layout), `the Particle System of ${short(pn)} removed`);
    structural = true;
    carryForSave(`${short(pn)}: its Particle System removed`);
    await save();
  };
  // Unity's Audio Source (layout `audio`, fx/audiosource.ts): added, changed and removed as data (one undo step each, kept
  // for Save, as the Animator); the Inspector plays it here (an <audio> element: the game's own engine is not started in
  // the edit mode); the play-test plays it as the game does
  /** the project's sounds: assets/audio by name, the file each is */
  const audioClips = () => project.allAssets().filter((a) => a.kind === "audio");
  /** why the object cannot take or change an Audio Source (null: it can) */
  const audioWhy = (pn: PlacedNode): string | null => onHold() ? "the AI is working: wait for its turn to end" : pn.bone ? "a bone of the model: put the sound on the object" : !pn.source || pn.instanceRoot ? "a part of a prefab: open the prefab to change it" : null;
  /** an Audio Source put back to a recorded state (null: none), in place when it has one (the Inspector edits that object) */
  const applyAudio = (path: string, state: AudioSourceDef | null) => {
    const src = world.byPath.get(path)?.source;
    if (src) {
      if (!state) delete src.audio;
      else if (src.audio) { for (const key of Object.keys(src.audio)) delete (src.audio as unknown as Record<string, unknown>)[key]; Object.assign(src.audio, structuredClone(state)); }
      else src.audio = structuredClone(state);
    }
    lastData.set(`audio:${path}`, state ? structuredClone(state) : null);
    if (preview?.path === path && (!state || state.clip !== preview.clip)) stopPreview(); else if (state) tunePreview(state);
    structural = true; showColliders(); panels?.refreshTree();
  };
  /** one undo step over an object's Audio Source (its state before, the change, after) */
  const audioStep = (pn: PlacedNode, change: () => void, said: string) => {
    const k = `audio:${pn.path}`, before = lastData.get(k) ?? null;
    change();
    const after = pn.source?.audio ? structuredClone(pn.source.audio) : null;
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    undo.push({ data: k, before, after }); redo.length = 0; lastData.set(k, after);
    structural = true; layoutBack(); if (!before !== !after) panels?.refreshTree();
    panels?.status(`${short(pn)}: ${said}, not saved (⌘Z takes it back)`);
  };
  /** Add Component › Audio Source (or a sound dropped on an object without one): Unity's new one, on `clip` or the first sound */
  const addAudio = (pn: PlacedNode, clip: string | null) => {
    const why = audioWhy(pn); if (why) { panels?.status(`${short(pn)}: no Audio Source: ${why}`); return; }
    if (pn.source!.audio) { if (clip) setAudioClip(pn, clip); return; }
    const first = clip ?? audioClips()[0]?.name ?? "";
    audioStep(pn, () => { pn.source!.audio = defaultAudioSource(first); }, `an Audio Source added${first ? ` (${first})` : " (no sound in assets/audio yet: import an mp3)"}`);
    if (selected?.path !== pn.path) select(pn); else showColliders();
    panels?.showTab("Transform");
  };
  const setAudioClip = (pn: PlacedNode, clip: string) => {
    const a = pn.source?.audio, why = audioWhy(pn); if (!a || why) { if (why) panels?.status(`${short(pn)}: ${why}`); return; }
    if (preview?.path === pn.path) stopPreview();
    audioStep(pn, () => { a.clip = clip; }, clip ? `plays ${clip}` : "its Audio Source plays nothing (None)");
    showColliders();
  };
  const removeAudio = (pn: PlacedNode) => {
    const why = audioWhy(pn); if (why || !pn.source?.audio) return;
    if (preview?.path === pn.path) stopPreview();
    audioStep(pn, () => { delete pn.source!.audio; }, "Audio Source removed (its sound stays in assets/audio)");
    showColliders();
  };
  /** a sound dropped on an object: its Audio Source plays it (one added when it has none), as Unity's drop */
  const dropAudio = (name: string, pn: PlacedNode | null) => {
    if (!pn) { panels?.status(`${name}: drop it on an object (in the hierarchy or the view): it gets an Audio Source with this sound`); return; }
    const target = editable(pn) ?? pn;
    if (target.source?.audio) setAudioClip(target, name); else addAudio(target, name);
  };
  // the Inspector's ▶: the sound with its Volume, Pitch (the playback rate, the pitch going with it as Unity's) and Loop
  let preview: { path: string; clip: string; el: HTMLAudioElement } | null = null;
  const stopPreview = () => { if (!preview) return; preview.el.pause(); preview.el.removeAttribute("src"); preview = null; };
  const tunePreview = (a: AudioSourceDef) => {
    if (!preview) return;
    preview.el.volume = Math.min(1, Math.max(0, a.volume)); preview.el.playbackRate = Math.min(PITCH_RANGE[1], Math.max(PITCH_RANGE[0], a.pitch)); preview.el.loop = a.loop;
  };
  const startPreview = (pn: PlacedNode, a: AudioSourceDef) => {
    stopPreview();
    const f = audioClips().find((c) => c.name === a.clip); if (!f) return;
    const el = document.createElement("audio"); el.preservesPitch = false; el.src = `/${f.file}`;
    preview = { path: pn.path, clip: a.clip, el }; tunePreview(a);
    el.onended = () => { if (preview?.el === el) { preview = null; showAudio(); } };
    el.play().catch((err) => { if (preview?.el === el) { preview = null; showAudio(); } panels?.status(`${a.clip}: the browser did not play it (${err instanceof Error ? err.message : err})`); });
    panels?.status(`${short(pn)}: ${a.clip}${a.loop ? " (looping: ■ stops it)" : ""}`);
  };
  /** Unity's Audio Source section in the Inspector: its clip, Volume, Pitch, Loop and Play On Awake */
  function showAudio() {
    if (!panels) return;
    const pn = selection.length === 1 ? selected : null, a = pn?.source?.audio ?? pn?.audio;
    if (!pn || !isAudioSource(a)) { stopPreview(); panels.showAudio(null); return; }
    if (preview && preview.path !== pn.path) stopPreview();
    const clips = audioClips();
    panels.showAudio({
      def: a as unknown as Record<string, unknown>, clips: clips.map((c) => c.name), missing: !!a.clip && !clips.some((c) => c.name === a.clip),
      pitchRange: PITCH_RANGE, why: audioWhy(pn), previewing: preview?.path === pn.path, groups: (layout.render.mixer?.groups ?? []).map((g) => g.name),
      onChanged: (live) => {
        // a typed value outside the range is brought into it
        const v = Math.min(1, Math.max(0, Number(a.volume) || 0)), p = Math.min(PITCH_RANGE[1], Math.max(PITCH_RANGE[0], Number(a.pitch) || 1));
        const clamped = v !== a.volume || p !== a.pitch; a.volume = v; a.pitch = p;
        tunePreview(a);
        if (live) return;
        audioStep(pn, () => {}, `Audio Source: Volume ${a.volume}, Pitch ${a.pitch}${a.loop ? ", Loop" : ""}${a.playOnAwake ? ", Play On Awake" : ""}`);
        if (clamped) showAudio();
      },
      onClip: (name) => setAudioClip(pn, name),
      onPreview: () => { if (preview?.path === pn.path) stopPreview(); else startPreview(pn, a); showAudio(); },
      onPing: () => { const f = clips.find((c) => c.name === a.clip)?.file; if (f) project.reveal(f); },
      onRemove: () => removeAudio(pn),
    });
  }
  // ---- Animation Layers (Animancer's: layout `animLayers`, KeyClips.addLayer at the game's start): layers the game's code
  // plays clips on, each with its weight, blending and Avatar Mask, no Animator state machine
  const codeLayersWhy = (pn: PlacedNode): string | null => onHold() ? "the AI is working: wait for its turn to end" : pn.bone ? "a bone of the model: put the layers on the character" : !pn.source || pn.instanceRoot ? "a part of a prefab: open the prefab to change it" : null;
  /** the layers as the game makes them (its controller's first, then these), in the Live window's preview when it shows this object */
  const syncLiveLayers = (path: string) => {
    const kc = livePreview?.path === path ? livePreview.kc : null; if (!kc) return;
    for (const l of world.byPath.get(path)?.source?.animLayers ?? []) { kc.addLayer(path, l); kc.setLayerMask(path, l.name, l.mask ?? null); kc.setLayerWeight(path, l.name, l.weight ?? 1); }
  };
  const applyCodeLayers = (path: string, state: CodeLayer[] | null) => {
    const src = world.byPath.get(path)?.source;
    if (src) { if (!state?.length) delete src.animLayers; else src.animLayers = structuredClone(state); }
    lastData.set(`alayers:${path}`, state?.length ? structuredClone(state) : null);
    structural = true; syncLiveLayers(path); showColliders();
  };
  /** one undo step over an object's Animation Layers (`list`: the edited list, none left takes the section's data away) */
  const codeLayersStep = (pn: PlacedNode, list: CodeLayer[], said: string) => {
    const k = `alayers:${pn.path}`, before = lastData.get(k) ?? null;
    if (list.length) pn.source!.animLayers = list; else delete pn.source!.animLayers;
    const after = list.length ? structuredClone(list) : null;
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    undo.push({ data: k, before, after }); redo.length = 0; lastData.set(k, after);
    structural = true; layoutBack(); syncLiveLayers(pn.path);
    panels?.status(`${short(pn)}: ${said}, not saved (⌘Z takes it back)`);
  };
  /** Add Component › Animation Layers: the section with its first layer */
  const addCodeLayers = (pn: PlacedNode) => {
    const why = codeLayersWhy(pn); if (why) { panels?.status(`${short(pn)}: no Animation Layers: ${why}`); return; }
    if (pn.source!.animLayers?.length) return;
    codeLayersStep(pn, [{ name: humanOf(pn.path) ? "Upper Body" : "Layer 1" }], "Animation Layers added (the code plays a clip on a layer by its name)");
    if (selected?.path !== pn.path) select(pn); else showColliders();
    panels?.showTab("Transform");
  };
  /** an Avatar Mask's choices on an object: a humanoid's body parts (from its avatar, Configure Avatar's), by the bones'
   * paths under it; and every node under it (the Animator window's layers and the Inspector's Animation Layers) */
  function maskChoicesOf(p: string) {
    const under = (q: string) => q.startsWith(p + "/"), relOf = (q: string) => q.slice(p.length + 1);
    const nodes = world.placed.filter((n) => under(n.path)).slice(0, 300).map((n) => ({ rel: relOf(n.path), depth: relOf(n.path).split("/").length - 1 }));
    const hu = humanOf(p); if (!hu) return { parts: null, nodes };
    const byName = new Map(hu.list.map((b) => [b.path.split("/").pop()!, b.path] as const));
    const rel = (role: string) => { const bn = hu.roles[role], ap = bn ? byName.get(bn) : undefined; return ap && under(ap) ? relOf(ap) : null; };
    const one = (...roles: string[]) => roles.map(rel).filter((x): x is string => !!x), sub = (role: string) => one(role).map((x) => `${x}/**`);
    return { nodes, parts: [
      { id: "head", label: "Head (neck and head)", include: sub("Neck").length ? sub("Neck") : sub("Head") },
      { id: "body", label: "Body (hips and spine)", include: one("Hips", "Spine", "Chest", "UpperChest") },
      { id: "leftArm", label: "Left Arm", include: [...one("LeftShoulder"), ...sub("LeftUpperArm")] },
      { id: "rightArm", label: "Right Arm", include: [...one("RightShoulder"), ...sub("RightUpperArm")] },
      { id: "leftLeg", label: "Left Leg", include: sub("LeftUpperLeg") },
      { id: "rightLeg", label: "Right Leg", include: sub("RightUpperLeg") },
    ] };
  }
  /** the object's layers by name, as the game's player has them: the Base Layer, its controller's, then its own (code's) */
  const layerNamesOf = (p: string) => [...new Set(["Base Layer", ...(c0(p)?.layers ?? []).map((l) => l.name), ...(world.byPath.get(p)?.source?.animLayers ?? []).map((l) => l.name)])];
  /** Animancer's layers in the Inspector: shown on an object with an Animator, a character's clips, or layers already */
  function showCodeLayers() {
    if (!panels) return;
    const pn = selection.length === 1 ? selected : null, src = pn?.source;
    if (!pn || !src || pn.bone || !(src.animLayers || src.anim || modelsOf(pn.path).length)) { panels.showCodeLayers(null); return; }
    const list: CodeLayer[] = structuredClone(src.animLayers ?? []), c = c0(pn.path);
    const names = [...(c?.states ?? []), ...modelsOf(pn.path).map((g) => g.name), ...Object.keys(animLib.clips)];
    panels.showCodeLayers({
      layers: list, choices: maskChoicesOf(pn.path), path: pn.path,
      clip: names.find((n) => n !== c?.default && n !== "Stand") ?? names[0] ?? "Clip",
      taken: (c?.layers ?? []).map((l) => l.name), why: codeLayersWhy(pn),
      onChanged: (what, live) => {
        if (live) { const kc = livePreview?.path === pn.path ? livePreview.kc : null; for (const l of list) kc?.setLayerWeight(pn.path, l.name, l.weight ?? 1); return; }
        codeLayersStep(pn, list, `Animation Layers: ${what}`); showCodeLayers();
      },
    });
  }
  // ---- gameplay components (D-177, layout `components`, systems/components.ts): the kit's systems on an object as data,
  // built by the start call in the game and the play-test; edited in place, one undo step per change. On a prefab's
  // instance (its root or a part inside it) the prefab's components show with this instance's values: a field changed is
  // the instance's own (`overrides[<path inside>].comps`, "" its root; its ⋮: Revert or Apply to Prefab); one added on an
  // instance's root is that instance's own (Apply to Prefab gives it to every instance). Several objects selected: the
  // components they all have, a field set on every one of them
  const componentsWhy = (pn: PlacedNode): string | null => onHold() ? "the AI is working: wait for its turn to end" : pn.bone ? "a bone of the model: put it on the object" : null;
  /** why no component can be added to `pn` (a part of a prefab: its prefab says what it has) */
  const addCompWhy = (pn: PlacedNode): string | null => componentsWhy(pn) ?? (!pn.source || pn.instanceRoot ? "a part of a prefab: open the prefab to add one (or add it on the instance's root)" : null);
  const sameJ = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  /** the instance `pn` is of or in: its root's layout node, `pn`'s key in its overrides ("" the root) and the root's path */
  const instOf = (pn: PlacedNode): { src: LayoutNode; key: string; root: string } | null => {
    if (pn.source?.prefab) return { src: pn.source, key: "", root: pn.path };
    const s = pn.instanceRoot ? world.byPath.get(pn.instanceRoot)?.source : null;
    return s?.prefab && pn.partKey ? { src: s, key: pn.partKey, root: pn.instanceRoot! } : null;
  };
  /** a component as the Inspector shows it: `held` its prefab's (`base` the prefab's values, `over` the fields this
   * instance sets its own way), else the object's own (`def` then the layout's object itself) */
  type Slot = { pn: PlacedNode; def: ComponentDef; held: boolean; base?: ComponentDef; over: string[] };
  const slotsOf = (pn: PlacedNode): Slot[] => {
    const i = instOf(pn), ov = i ? resolveRefs(i.src.overrides?.[i.key]?.comps, i.root) : undefined;
    const held = (pn.prefabComps ?? []).map((b): Slot => ({ pn, base: b, held: true, def: withCompOverrides([b], ov)[0], over: Object.keys(ov?.[b.type] ?? {}) }));
    const own = (pn.source?.components ?? []).filter((c) => !held.some((h) => h.def.type === c.type)).map((c): Slot => ({ pn, def: c, held: false, over: [] }));
    return [...held, ...own];
  };
  const compSel = () => (selected ? [selected, ...selection.filter((x) => x !== selected)] : selection).filter((x) => !x.bone);
  const tidyOv = (src: LayoutNode) => {
    for (const [k, o] of Object.entries(src.overrides ?? {})) {
      if (o.comps) { for (const [t, f] of Object.entries(o.comps)) if (!Object.keys(f).length) delete o.comps[t]; if (!Object.keys(o.comps).length) delete o.comps; }
      if (!Object.keys(o).length) delete src.overrides![k];
    }
    if (src.overrides && !Object.keys(src.overrides).length) delete src.overrides;
  };
  const applyCompOv = (root: string, state: Record<string, CompOverrides> | null) => {
    const src = world.byPath.get(root)?.source; if (!src) return;
    for (const o of Object.values(src.overrides ?? {})) delete o.comps;
    for (const [k, c] of Object.entries(state ?? {})) ((src.overrides ??= {})[k] ??= {}).comps = structuredClone(c);
    tidyOv(src);
    lastData.set(`compov:${root}`, state ? structuredClone(state) : null);
    structural = true; panels?.refreshTree(); showComponents();
  };
  const applyComponents = (path: string, state: ComponentDef[] | null) => {
    const src = world.byPath.get(path)?.source;
    if (src) { if (!state?.length) delete src.components; else src.components = structuredClone(state); }
    lastData.set(`comps:${path}`, state?.length ? structuredClone(state) : null);
    repaintZonesOf(path);
    structural = true; showColliders(); panels?.refreshTree(); canvasUi?.relist(); world.spriteOrders();
  };
  /** one field of a shown component set (the object's own, or this instance's value over its prefab's); the undo key */
  const setCompField = (s: Slot, key: string, value: unknown): DataKey => {
    if (!s.held) {
      const c = s.pn.source!.components!.find((x) => x.type === s.def.type)! as Record<string, unknown>;
      if (value === undefined) delete c[key]; else c[key] = structuredClone(value);
      return `comps:${s.pn.path}`;
    }
    const i = instOf(s.pn)!, f = ((((i.src.overrides ??= {})[i.key] ??= {}).comps ??= {})[s.def.type] ??= {});
    if (sameJ(value, (s.base as Record<string, unknown>)[key])) delete f[key]; else f[key] = relativeRefs(structuredClone(value), i.root);
    tidyOv(i.src);
    return `compov:${i.root}`;
  };
  /** the undo keys a field typed or dragged in the Inspector changed (live), not recorded yet: its step when it is let go */
  const compLive = new Set<DataKey>();
  /** the component type those live changes were typed into: its slot ends them, with its own label (not the object's
   * first component's) */
  let compLiveType = "";
  /** `values`' fields set on the component `type` of each selected object that has it (one undo step); `live`: typed or
   * dragged, set now and recorded with the call that ends it (one step from before the first live change) */
  const setCompFields = (type: string, values: (s: Slot) => Record<string, unknown>, what: string, keysOf?: (s: Slot) => string[], live = false) => {
    const keys = new Set<DataKey>(); let n = 0;
    for (const pn of compSel()) {
      const s = slotsOf(pn).find((x) => x.def.type === type); if (!s) continue;
      const v = values(s), d = s.def as Record<string, unknown>; let ch = false;
      for (const k of keysOf?.(s) ?? Object.keys(v)) if (k !== "type" && !sameJ(d[k], v[k])) { keys.add(setCompField(s, k, v[k])); ch = true; }
      if (ch) n++;
    }
    if (live) { for (const k of keys) compLive.add(k); if (keys.size) { structural = true; compLiveType = type; } return keys.size > 0; }
    for (const k of compLive) keys.add(k);
    compLive.clear();
    if (!keys.size) return false;
    recordDataMany([...keys]);
    linkTexts(type);
    linkOwnSprites(type);
    structural = true; layoutBack(); panels?.refreshTree();
    panels?.status(`${n > 1 ? `${n} objects` : short(compSel()[0])}: ${specOf(type)?.label ?? type}: ${what}, not saved (⌘Z takes it back; ▶ plays it)`);
    return true;
  };
  /** a copy's components made a new one's (Duplicate): a counting number (FieldSpec.next: a pad's Step) the next after the
   * highest, a value only one object may hold (FieldSpec.unique: a pad's hire) back to its default */
  const freshCopy = (path: string) => {
    const node = layout.nodes.find((n) => n.path === path); if (!node?.components) return;
    for (const c of node.components as (ComponentDef & Record<string, unknown>)[]) {
      const spec = specOf(c.type), d = componentDefaults(c.type) as Record<string, unknown> | null; if (!spec) continue;
      // (the placed objects', and the layout's not placed yet: the other copies made in the same go)
      const others = [...world.placed.filter((x) => x.path !== path).flatMap((x) => slotsOf(x).filter((s) => s.def.type === c.type).map((s) => s.def as Record<string, unknown>)),
        ...layout.nodes.filter((n) => n.path !== path && !world.byPath.has(n.path)).flatMap((n) => (n.components ?? []).filter((k) => k.type === c.type) as unknown as Record<string, unknown>[])];
      for (const f of spec.fields) {
        if (f.next && f.kind === "number") c[f.key] = Math.max(0, ...others.map((o) => Number(o[f.key]) || 0)) + 1;
        if (f.unique && d && others.some((o) => JSON.stringify(o[f.key]) === JSON.stringify(c[f.key]))) c[f.key] = structuredClone(d[f.key]);
      }
    }
  };
  /** the fields that show in a child's Text (FieldSpec.showsIn: a pad's Price shows its price): each selected object's
   * child Text given the field's value, joined to the undo step just made, so the two go back together */
  const linkTexts = (type: string) => {
    const fields = (specOf(type)?.fields ?? []).filter((f) => f.showsIn);
    if (!fields.length) return;
    const steps: { data: string; before: unknown; after: unknown }[] = [];
    for (const pn of compSel()) {
      const d = slotsOf(pn).find((x) => x.def.type === type)?.def as Record<string, unknown> | undefined; if (!d) continue;
      for (const f of fields) {
        const at = `${pn.path}/${f.showsIn}`, child = world.byPath.get(at)?.source, t = child?.text;
        const value = d[f.key] === undefined || d[f.key] === null ? "" : String(d[f.key]);
        if (!child || !t || t.value === value) continue;
        const before = structuredClone(t), after = { ...structuredClone(t), value };
        setTextPath(at, after);
        steps.push({ data: "text:" + at, before, after });
      }
    }
    if (!steps.length) return;
    const top = undo.pop();
    const mine = top ? ("many" in top ? top.many : [top]) : [];
    undo.push({ many: [...mine, ...steps] } as (typeof undo)[number]);
  };
  /** the sprite of the object's own that draws a field (FieldSpec.ownSprite: a pad's Icon on a pad that is the object
   * itself), while the field's condition holds: its placed node, else null */
  const ownSpriteOf = (pn: PlacedNode, type: string, f: FieldSpec, d: Record<string, unknown>) => {
    const o = f.ownSprite; if (!o) return null;
    const v = d[o.when.key] !== undefined ? d[o.when.key] : componentDefaults(type)?.[o.when.key];
    if (!sameJ(v, o.when.is)) return null;
    const has = (x: PlacedNode) => { const n = x.path.slice(x.path.lastIndexOf("/") + 1).toLowerCase(); return n.includes(o.name) && !(o.not && n.includes(o.not)); };
    return world.placed.find((x) => x.path.startsWith(pn.path + "/") && !!x.sprite && has(x)) ?? null;
  };
  /** the fields a sprite of the object's own draws (FieldSpec.ownSprite): each selected object's sprite given the field's
   * image, joined to the undo step just made (as linkTexts), as tall as it was and as wide as the new image's shape */
  const linkOwnSprites = (type: string) => {
    const fields = (specOf(type)?.fields ?? []).filter((f) => f.ownSprite);
    if (!fields.length) return;
    const steps: { data: string; before: unknown; after: unknown }[] = [];
    for (const pn of compSel()) {
      const d = slotsOf(pn).find((x) => x.def.type === type)?.def as Record<string, unknown> | undefined; if (!d) continue;
      for (const f of fields) {
        const img = typeof d[f.key] === "string" ? (d[f.key] as string) : "", sp = img ? ownSpriteOf(pn, type, f, d) : null;
        if (!sp || sp.sprite === img || !(sp.source || lookOverride(sp))) continue;
        const before = lookOf(sp.source ?? sp), after: SpriteLook = { ...before, sprite: img };
        setSpritePath(sp.path, after);
        const step = { data: "sprite:" + sp.path, before, after };
        steps.push(step);
        // (its shape once the image's size is known: the step's after follows, before anyone can undo it)
        void world.imageSize(img).then(([iw, ih]) => {
          const [rx, ry, rw, rh] = before.spriteRect ?? [0, 0, 100, 100], w = (rh * iw) / (ih || 1), pv = before.pivot;
          if (!iw || !ih || Math.abs(w - rw) < 0.5 || (world.byPath.get(sp.path)?.sprite ?? "") !== img) return;
          Object.assign(after, { spriteRect: [rx, ry, w, rh] }, pv ? { pivot: [(pv[0] / rw) * w, pv[1]] } : {});
          setSpritePath(sp.path, after);
        }).catch(() => { /* its size unknown: the shape kept */ });
      }
    }
    if (!steps.length) return;
    const top = undo.pop();
    const mine = top ? ("many" in top ? top.many : [top]) : [];
    undo.push({ many: [...mine, ...steps] } as (typeof undo)[number]);
  };
  const componentsStep = (pn: PlacedNode, list: ComponentDef[], said: string) => {
    const k = `comps:${pn.path}`, before = lastData.get(k) ?? null;
    if (list.length) pn.source!.components = list; else delete pn.source!.components;
    repaintZonesOf(pn.path);
    const after = list.length ? structuredClone(list) : null;
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    undo.push({ data: k, before, after }); redo.length = 0; lastData.set(k, after);
    structural = true; layoutBack(); if (!before !== !after) panels?.refreshTree();
    panels?.status(`${short(pn)}: ${said}, not saved (⌘Z takes it back; ▶ plays it)`);
  };
  /** a field a default preset keeps (Unity's presets keep a component's values, never the objects it names): not an
   * object or a list of them, not a When → Do list or blends (they name objects too), not a number that counts the
   * objects (a pad's Step) or a value one object holds alone */
  const presetKeeps = (f: FieldSpec) => !["node", "nodes", "rules", "blends"].includes(f.kind) && !f.next && !f.unique;
  /** what a new component of this type starts with: the kit's defaults, then the project's default preset over them
   * (Unity's Preset Manager: Add Component and Reset apply it) */
  const startOf = (type: string) => {
    const d = componentDefaults(type); if (!d) return null;
    const p = layout.presets?.[type], spec = specOf(type);
    if (p && spec) for (const f of spec.fields) if (presetKeeps(f) && p[f.key] !== undefined) d[f.key] = structuredClone(p[f.key]);
    return d;
  };
  /** ⋮ › Set as <Type> Default: this component's values (those a preset keeps) the ones every new one starts with; one
   * undo step, saved with the layout */
  const setPreset = (s: Slot) => {
    const type = s.def.type, spec = specOf(type); if (!spec) return;
    const v = s.def as unknown as Record<string, unknown>, keep: Record<string, unknown> = {};
    for (const f of spec.fields) if (presetKeeps(f) && v[f.key] !== undefined) keep[f.key] = structuredClone(v[f.key]);
    layout.presets = { ...(layout.presets ?? {}), [type]: keep };
    recordData("presets"); structural = true; layoutBack();
    const d = componentDefaults(type) ?? {}, diff = spec.fields.filter((f) => keep[f.key] !== undefined && !sameJ(keep[f.key], d[f.key])).map((f) => `${f.label} ${String(keep[f.key])}`);
    panels?.status(`${spec.label}: a new one starts as this one now (${diff.length ? diff.slice(0, 4).join(", ") + (diff.length > 4 ? "…" : "") : "the kit's values"}; the objects it opens or names are not kept), not saved (⌘Z takes it back)`);
  };
  const clearPreset = (type: string) => {
    if (!layout.presets?.[type]) return;
    const rest = { ...layout.presets }; delete rest[type];
    if (Object.keys(rest).length) layout.presets = rest; else delete layout.presets;
    recordData("presets"); structural = true; layoutBack();
    panels?.status(`${specOf(type)?.label ?? type}: a new one starts with the kit's values again, not saved (⌘Z takes it back)`);
  };
  /** Add Component › a gameplay component: its defaults written out (the agent reads every field), or `values` (Paste
   * Component As New) */
  const addComponent = (pn: PlacedNode, type: string, values?: Record<string, unknown>) => {
    const why = addCompWhy(pn), spec = specOf(type), d = startOf(type);
    if (why || !spec || !d) { panels?.status(`${short(pn)}: no ${spec?.label ?? type}: ${why ?? "no such component"}`); return; }
    if (slotsOf(pn).some((s) => s.def.type === type)) return;
    const list = structuredClone(pn.source!.components ?? []);
    const made = Object.assign({ type }, d, values ? structuredClone(values) : {}, { type }) as ComponentDef & Record<string, unknown>;
    // a number that counts these objects (a pad's Step): the next after the highest the others have
    if (!values) for (const f of spec.fields.filter((x) => x.next && x.kind === "number")) {
      const top = Math.max(0, ...world.placed.filter((x) => x.path !== pn.path).flatMap((x) => slotsOf(x).filter((s) => s.def.type === type).map((s) => Number((s.def as Record<string, unknown>)[f.key]) || 0)));
      made[f.key] = top + 1;
    }
    list.push(made);
    componentsStep(pn, list, `${spec.label} ${values ? "pasted as new" : layout.presets?.[type] ? "added (the project's default preset)" : "added"}`);
    world.spriteOrders(); // (a Sorting Group added: the sprites under it put in order as one)
    // the children it works with, those it lacks made under it in their places (one more undo step: they go first)
    const kids = (spec.children ?? []).filter((c) => !world.byPath.has(`${pn.path}/${c.name}`));
    if (kids.length && pn.source) {
      const at = world.nodes.get(pn.path)!.getAbsolutePosition().clone(), paths: string[] = [], before = formatLayout(layout);
      for (const c of kids) {
        const path = addNode(layout, world, pn.source.path, c.name, at, {});
        const node = layout.nodes.find((x) => x.path === path)!;
        Object.assign(node, structuredClone(c.node), { path, parent: pn.source.path });
        // a Text that shows one of its fields starts with the field's value
        const shown = spec.fields.find((f) => f.showsIn === c.name);
        if (shown && node.text) node.text.value = String(made[shown.key] ?? "");
        paths.push(path);
      }
      const said = `${spec.label} added with ${kids.map((c) => c.name).join(", ")}`;
      // the World cannot build one of them live: the parts recorded as a file step and saved, as a new Text is (they
      // would otherwise sit in the layout undrawn, with no undo step)
      if (!placeLive(paths, `${spec.label}'s parts`, said)) {
        recordFile(before, formatLayout(layout), `${spec.label}'s parts`);
        structural = true; panels?.status(`${said}; saving…`); carryForSave(`${said}; saved (${MOD}Z takes the parts away)`);
        void save().catch(failed("save"));
        return;
      }
    }
    // (one of several selected objects, Add Component on all of them: the selection kept, as Unity's)
    if (selected?.path !== pn.path && !selection.some((x) => x.path === pn.path)) select(pn); else showColliders();
    canvasUi?.relist(); // (an End Card added: its preview offered)
    panels?.showTab("Transform");
  };
  /** Remove Component: off each selected object that has it as its own (a prefab's stays: open the prefab) */
  const removeComponent = (type: string) => {
    const label = specOf(type)?.label ?? type, keys: DataKey[] = [];
    for (const pn of compSel()) { const src = pn.source, l = src?.components; if (!l?.some((c) => c.type === type)) continue; const rest = l.filter((c) => c.type !== type); if (rest.length) src!.components = rest; else delete src!.components; keys.push(`comps:${pn.path}`); }
    if (!keys.length) return;
    recordDataMany(keys); structural = true; layoutBack(); panels?.refreshTree(); canvasUi?.relist(); world.spriteOrders();
    panels?.status(`${keys.length > 1 ? `${keys.length} objects` : short(compSel()[0])}: ${label} removed, not saved (⌘Z puts it back)`);
    showColliders();
  };
  /** Move Up / Move Down (Unity's ⋮ on a component): the component one place up or down among the object's own, on each
   * selected object that has it as its own (a prefab's components keep the prefab's order: open the prefab). The order is
   * the one the Inspector shows and the game sets them up in. One undo step for all of them */
  const moveComponent = (type: string, dir: -1 | 1) => {
    const label = specOf(type)?.label ?? type, keys: DataKey[] = [];
    for (const pn of compSel()) {
      const l = pn.source?.components, i = l ? l.findIndex((c) => c.type === type) : -1, j = i + dir;
      if (!l || i < 0 || j < 0 || j >= l.length) continue;
      [l[i], l[j]] = [l[j], l[i]]; keys.push(`comps:${pn.path}`);
    }
    if (!keys.length) return;
    recordDataMany(keys); structural = true; layoutBack();
    panels?.status(`${keys.length > 1 ? `${keys.length} objects` : short(compSel()[0])}: ${label} moved ${dir < 0 ? "up" : "down"}, not saved (⌘Z puts it back)`);
    showComponents();
  };
  /** why a component cannot move that way on the selection (null: it can) */
  const moveWhy = (type: string, dir: -1 | 1): string | null => {
    const sel = compSel(); if (!sel.length) return "nothing selected";
    if (sel.every((pn) => !pn.source?.components?.some((c) => c.type === type))) return "the prefab's: its order is the prefab's (open the prefab to change it)";
    const can = sel.some((pn) => { const l = pn.source?.components ?? [], i = l.findIndex((c) => c.type === type), j = i + dir; return i >= 0 && j >= 0 && j < l.length; });
    return can ? null : dir < 0 ? "already the first of this object's own components" : "already the last of this object's own components";
  };
  /** what copying a component keeps: an object path inside its instance as "./…" (pasted into another instance it then
   * names that instance's own) */
  const copyComponent = (s: Slot) => { const i = instOf(s.pn); setClip({ kind: "component", value: i ? relativeRefs(s.def, i.root) : structuredClone(s.def), from: short(s.pn), root: i?.root }); };
  /** the copied component for `pn`: a path inside its instance names `pn`'s instance's own object when it has one, else
   * the copied one's */
  const clipFor = (pn: PlacedNode): ComponentDef | null => {
    if (clip?.kind !== "component") return null;
    const own = instOf(pn)?.root, at = (root: string | undefined) => (root ? resolveRefs(clip!.value as ComponentDef, root) : null);
    const a = at(own), b = at(clip.root) ?? (clip.value as ComponentDef);
    if (!a) return b;
    // field by field (deep): the instance's own object where it exists, else the copied one's
    const pick = (x: unknown, y: unknown): unknown => typeof x === "string" ? (x !== y && !world.byPath.has(x) ? y : x) : Array.isArray(x) ? x.map((v, k) => pick(v, (y as unknown[])[k])) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, pick(v, (y as Record<string, unknown>)[k])])) : x;
    return pick(a, b) as ComponentDef;
  };
  /** Revert: the prefab's values again for the component `type` on each selected instance */
  const revertComponent = (type: string) => {
    const keys = new Set<DataKey>();
    for (const pn of compSel()) { const i = instOf(pn), c = i?.src.overrides?.[i.key]?.comps; if (!c?.[type]) continue; delete c[type]; tidyOv(i!.src); keys.add(`compov:${i!.root}`); }
    if (!keys.size) return;
    recordDataMany([...keys]); structural = true; layoutBack(); panels?.refreshTree();
    panels?.status(`${specOf(type)?.label ?? type}: the prefab's values again (${keys.size} instance(s)), not saved`);
  };
  /** component field values (paths inside written from the instance's root) written into the prefab `pn` is of or in:
   * a variant's overrides, else the prefab's own component */
  const compsToPrefab = (pn: PlacedNode, comps: CompOverrides) => {
    const i = instOf(pn); if (!i) return;
    const vid = pn.variant, v = vid ? layout.prefabVariants?.[vid] : undefined;
    if (v) { v.overrides = mergeOverrides(v.overrides ?? {}, { [i.key]: { comps: structuredClone(comps) } }); return; }
    if (!i.key) {
      const base = resolvePrefab(layout, i.src.prefab!)?.base, list = base ? layout.prefabComponents?.[base] : undefined;
      for (const [t, f] of Object.entries(comps)) { const c = list?.find((x) => x.type === t); if (c) Object.assign(c, structuredClone(f)); }
      return;
    }
    const node = pn.prefabSource; if (!node) return;
    // the part's own prefab's root (a nested prefab's, inside the instance)
    const pre = pn.path.slice(0, Math.max(0, pn.path.length - node.path.length - 1)) || i.root;
    for (const [t, f] of Object.entries(comps)) { const c = node.components?.find((x) => x.type === t); if (c) Object.assign(c, relativeRefs(resolveRefs(f, i.root), pre)); }
  };
  /** Apply to Prefab for the component `type` on the selected instances: their own values written into the prefab, and
   * one added on an instance's root becomes the prefab's (an instance that had its own then keeps its values as its
   * own); saved at once (⌘Z / Undo save take it back) */
  const applyComponentToPrefab = async (type: string) => {
    if (refuse()) return;
    const label = specOf(type)?.label ?? type, slots = compSel().map((pn) => slotsOf(pn).find((s) => s.def.type === type)).filter((s): s is Slot => !!s);
    const overs = slots.filter((s) => s.held && s.over.length), adds = slots.filter((s) => !s.held && s.pn.source?.prefab);
    if (!overs.length && !adds.length) return;
    const varAdd = adds.find((s) => s.pn.variant);
    if (varAdd) { panels?.status(`not applied: ${short(varAdd.pn)} is an instance of the variant ${varAdd.pn.variant}, whose components are its base's: add the ${label} on an instance of the base`); return; }
    flush();
    const before = formatLayout(layout), ids = new Set<string>();
    for (const s of overs) { const i = instOf(s.pn)!, c = i.src.overrides?.[i.key]?.comps?.[type]; if (!c) continue; compsToPrefab(s.pn, { [type]: c }); delete i.src.overrides![i.key].comps![type]; tidyOv(i.src); ids.add(s.pn.variant ?? resolvePrefab(layout, i.src.prefab!)?.base ?? ""); }
    for (const s of adds) {
      const src = s.pn.source!, base = resolvePrefab(layout, src.prefab!)?.base; if (!base) continue;
      const list = ((layout.prefabComponents ??= {})[base] ??= []);
      if (list.some((c) => c.type === type)) continue;
      const pc = relativeRefs(s.def, s.pn.path); list.push(pc);
      src.components = (src.components ?? []).filter((c) => c.type !== type); if (!src.components.length) delete src.components;
      ids.add(base);
      // the prefab's other instances with their own: it becomes theirs as values over the prefab's
      for (const x of layout.nodes) {
        if (x === src || !x.prefab || resolvePrefab(layout, x.prefab)?.base !== base) continue;
        const mine = x.components?.find((c) => c.type === type); if (!mine) continue;
        const rel = relativeRefs(mine, x.path) as Record<string, unknown>, f: Record<string, unknown> = {};
        for (const k of Object.keys(rel)) if (k !== "type" && !sameJ(rel[k], (pc as Record<string, unknown>)[k])) f[k] = rel[k];
        if (Object.keys(f).length) (((x.overrides ??= {})[""] ??= {}).comps ??= {})[type] = f;
        x.components = x.components!.filter((c) => c !== mine); if (!x.components.length) delete x.components;
      }
    }
    recordFile(before, formatLayout(layout), `apply ${label} to the prefab`);
    structural = true;
    carryForSave(`applied the ${label} to the prefab ${[...ids].filter(Boolean).join(", ")}: every instance has it now (each instance's own values kept)`);
    await save();
  };
  /** a component's ⋮ (Unity's): Copy Component, Paste Component Values, Reset, and on a prefab's instance Revert and
   * Apply to Prefab */
  const compMenu = (type: string) => {
    const slots = compSel().map((pn) => slotsOf(pn).find((s) => s.def.type === type)).filter((s): s is Slot => !!s);
    const label = specOf(type)?.label ?? type, into = slots.length > 1 ? ` (${slots.length} objects)` : "", hold = onHold() ? "the AI is working: wait for its turn to end" : null;
    const has = clip?.kind === "component" && (clip.value as ComponentDef).type === type ? null : `copy a ${label} first`;
    const overs = slots.filter((s) => s.held && s.over.length), adds = slots.filter((s) => !s.held && s.pn.source?.prefab);
    const d = startOf(type) as Record<string, unknown> | null, preset = !!layout.presets?.[type];
    return [
      { label: "Move Up", off: hold ?? moveWhy(type, -1), run: () => moveComponent(type, -1) },
      { label: "Move Down", off: hold ?? moveWhy(type, 1), run: () => moveComponent(type, 1) },
      { label: "Copy Component", off: slots.length ? null : "nothing selected", run: () => copyComponent(slots[0]) },
      { label: `Paste Component Values${into}`, off: hold ?? has, run: () => { setCompFields(type, (s) => clipFor(s.pn) as unknown as Record<string, unknown>, `pasted the values of ${clip!.from}`); showComponents(); } },
      { label: `Reset${into}`, off: hold ?? (d ? null : "no defaults for it"), run: () => { setCompFields(type, (s) => (s.held ? (s.base as unknown as Record<string, unknown>) : d!), "reset"); showComponents(); } },
      // Unity's Preset Manager default, from the component itself (Unity: a preset of it, then Set as Default)
      { label: `Set as ${label} Default`, off: hold ?? (slots.length === 1 ? null : slots.length ? "select one object: its values become the default" : "nothing selected"), run: () => { setPreset(slots[0]); showComponents(); } },
      { label: `Remove ${label} Default`, off: hold ?? (preset ? null : `no default set: a new ${label} starts with the kit's values`), run: () => { clearPreset(type); showComponents(); } },
      { label: `Revert (the prefab's values)${into}`, off: hold ?? (overs.length ? null : "no field of it is this instance's own"), run: () => { revertComponent(type); showComponents(); } },
      { label: "Apply to Prefab (every instance)", off: hold ?? (overs.length || adds.length ? null : slots.some((s) => s.held || s.pn.source?.prefab) ? "nothing of it is this instance's own" : "not on a prefab's instance"), run: () => void applyComponentToPrefab(type).catch(failed("apply to the prefab")) },
    ];
  };
  // what the components' checks look things up in (componentchecks.ts)
  const checkEnv = (): CheckEnv => {
    const fx = new Set<string>([...((ctx.effectsFile as { effects?: { name: string }[] } | undefined)?.effects ?? []).map((e) => e.name)]);
    for (const x of world.placed) if (x.source?.particles) { fx.add(x.path); fx.add(x.path.split("/").pop()!); }
    const assets = project.allAssets();
    return {
      node: (p) => world.nodes.get(p),
      types: (p) => { const x = world.byPath.get(p); return x ? slotsOf(x).map((c) => c.def.type) : []; },
      hasUnder: (p, t) => world.placed.some((x) => x.path.startsWith(p + "/") && slotsOf(x).some((c) => c.def.type === t)),
      hasAudio: (p) => !!world.byPath.get(p)?.source?.audio,
      ui: new Set(assets.filter((a) => a.kind === "ui").map((a) => a.name)), fonts: new Set(assets.filter((a) => a.kind === "font").map((a) => a.name)), fx,
      pick: (k, p) => fieldPicks(k, p),
    };
  };
  // a component field's choices (the Inspector's ▾ beside it, ui.ts ComponentsView.pick)
  const effectNames = () => ((ctx.effectsFile as { effects?: { name: string }[] } | undefined)?.effects ?? []).map((e) => e.name);
  const fieldPicks = (kind: string, path: string): string[] => {
    const uniq = (l: string[]) => [...new Set(l.filter(Boolean))];
    if (kind === "fx") return uniq([...effectNames(), ...world.placed.filter((x) => isParticleDef(x.particles)).map((x) => x.path)]);
    if (kind === "material") return Object.keys(ctx.materialDefs).sort();
    if (kind === "rendertexture") return ctx.renderTextures?.names() ?? [];
    // (the screen Canvas's elements by id: a Quest List's Text and Panel)
    if (kind === "uitext" || kind === "uiel") return Object.entries(screenUi.data.elements).filter(([, e]) => kind === "uiel" || e.make?.kind === "text").map(([id]) => id).sort();
    if (kind === "vcam") return world.placed.filter((x) => !x.bone && slotsOf(x).some((c) => c.def.type === "CinemachineCamera")).map((x) => x.path);
    if (kind === "kind") return uniq(world.placed.flatMap((x) => slotsOf(x).map((c) => c.def as Record<string, unknown>)).flatMap((c) => [
      c.type === "ItemSource" || c.type === "Mineable" || c.type === "Health" ? String(c.kind || (c.item ? String(c.item).split("/").pop() : "")) : "",
      ...(["Counter", "SellPoint", "Stack"].includes(String(c.type)) ? String(c.kind ?? c.kinds ?? "").split(",").map((y) => y.trim()) : []),
      c.type === "Station" && c.leaveItem ? String(c.leaveKind || String(c.leaveItem).split("/").pop()) : ""])).sort();
    if (kind === "param") {
      const own = ctrlOf(path), ps = (n: string) => (resolveController(animLib, n)?.parameters ?? []).map((q) => q.name);
      return uniq([...(own ? ps(own) : []), ...Object.keys(animLib.controllers).flatMap(ps)]);
    }
    if (kind === "clip") {
      // its rig's clips, its Animator's states, the character files' node clips that move something under it (a pad's
      // Node_Appear scales its Canvas: KeyClips finds them so in the game), then the project's clips
      const node = world.nodes.get(path), names = new Set(node ? [node.name, ...node.getDescendants(false).map((n) => n.name)] : []);
      const own = ctrlOf(path), ctrl = own ? resolveController(animLib, own) ?? null : null;
      return uniq([...modelsOf(path).map((g) => g.name), ...(ctrl ? [...(ctrl as { states?: string[] }).states ?? [], ...controllerClipNames(ctrl)] : []),
        ...(ctx.clips ?? []).filter((g) => g.targetedAnimations.some((ta) => names.has((ta.target as { name?: string }).name ?? ""))).map((g) => g.name),
        ...Object.keys(animLib.clips).sort()]);
    }
    if (kind === "set") {
      const x = world.byPath.get(path); if (!x) return [];
      return slotsOf(x).flatMap((c) => (specOf(c.def.type)?.fields ?? []).filter((f) => ["number", "bool", "text", "fx", "clip", "param", "kind", "material", "color", "node", "choice"].includes(f.kind)).map((f) => `${c.def.type}.${f.key}`));
    }
    return [];
  };
  // ---- A5: ▶ in the Inspector, the edit view only (nothing saved): a component's FX at its object, a clip on it (its pose
  // back after), a sound; a When → Do rule's actions each at its time (what needs the running game is named, not done)
  const centreOf = (path: string) => {
    const n = world.nodes.get(path); if (!n) return Vector3.Zero();
    n.computeWorldMatrix(true); const { min, max } = n.getHierarchyBoundingVectors(true);
    return isFinite(min.x) && isFinite(max.x) ? min.add(max).scale(0.5) : n.getAbsolutePosition().clone();
  };
  const absIn = (base: string, p: string) => (p === "." ? base : p.startsWith("./") ? `${base}/${p.slice(2)}` : p);
  const fxNow = (names: string, at?: Vector3) => {
    const all = names.split(",").map((x) => x.trim()).filter(Boolean), bad = all.filter((n) => !ctx.fx?.has(n));
    for (const n of all) if (ctx.fx?.has(n)) ctx.fx.fire(n, at);
    return { played: all.length - bad.length, bad };
  };
  const soundNow = (path: string) => {
    const pn = world.byPath.get(path), a = pn?.source?.audio ?? pn?.audio;
    if (!pn || !a) return false; startPreview(pn, a); return true;
  };
  const clipNow = (path: string, name: string) => {
    if (!world.nodes.get(path)) return `no object ${path}`;
    playAnim(name, false, 1, path);
    const run = animPreview; if (!run || run.name !== name) return `${name}: no part of it takes that clip`;
    // (its pose back a moment after the end: a Disappear clip leaves it at scale 0)
    run.g.onAnimationGroupEndObservable.addOnce(() => setTimeout(() => { if (animPreview === run) stopAnim(); }, 600));
    return null;
  };
  const previewField = (kind: "fx" | "clip" | "sound", value: string, path: string) => {
    if (!value) { panels?.status(`nothing to play: the field is empty`); return; }
    if (kind === "fx") {
      const r = fxNow(value, centreOf(path));
      panels?.status(r.bad.length ? `${r.played ? `played ${r.played}; ` : ""}no effect or FX object ${r.bad.map((b) => `"${b}"`).join(", ")}` : `playing ${value} at ${path.split("/").pop()} (the edit view only)`);
    } else if (kind === "clip") { const why = clipNow(path, value); panels?.status(why ?? `playing ${value} on ${path.split("/").pop()}: the pose comes back after`); }
    else panels?.status(soundNow(absIn(path, value)) ? `playing the sound of ${value}` : `${value}: no Audio Source there`);
  };
  let ruleTimers: number[] = [];
  const previewRule = (owner: string, rule: { on: string; do: { do: string; target?: string; value?: string | number | boolean; name?: string; after?: number }[] }) => {
    for (const t of ruleTimers) clearTimeout(t); ruleTimers = [];
    const done: string[] = [], skipped: string[] = [];
    for (const a of [...rule.do].sort((x, y) => (x.after ?? 0) - (y.after ?? 0))) {
      const tg = a.target ? absIn(owner, a.target) : owner, when = Math.max(0, a.after ?? 0) * 1000, at = (f: () => void) => ruleTimers.push(window.setTimeout(f, when));
      if (a.do === "fx" && a.target) { at(() => fxNow(a.target!, a.name ? centreOf(absIn(owner, a.name)) : undefined)); done.push(`FX ${a.target}${a.name ? ` at ${a.name.split("/").pop()}` : ""}`); }
      else if (a.do === "sound" && a.target) { at(() => soundNow(tg)); done.push(`sound ${a.target.split("/").pop()}`); }
      else if (a.do === "clip" && a.target && typeof a.value === "string") { at(() => clipNow(tg, String(a.value))); done.push(`clip ${a.value}`); }
      // a UI element's punch or shake played on the Canvas as it is; its own animation once round (▶ Preview's)
      else if ((a.do === "ui" || a.do === "uianim") && a.target && screenUi.regs.has(a.target) && ["punch", "shake", "in", "loop"].includes(String((a.do === "ui" ? a.name : a.value) || "punch"))) { const v = String((a.do === "ui" ? a.name : a.value) || "punch"); at(() => { if (v === "punch" || v === "shake") screenUi.animate(a.target!, v, true); else screenUi.preview(a.target!); }); done.push(`UI ${a.target} ${v}`); }
      else if (a.do === "camera" && a.target) {
        const i = effects.findIndex((e) => e.kind === "move" && e.name === a.target);
        if (i < 0) skipped.push(`camera ${a.target} (no such move)`);
        else { at(() => { if (!view.game) { view.setGame(true, playerTarget()); panels?.setView(true); } effects[i].run(Vector3.Zero()); }); done.push(`camera ${a.target}`); }
      } else skipped.push(a.do + (a.target ? ` ${a.target.split("/").pop()}` : ""));
    }
    const span = Math.max(0, ...rule.do.map((a) => a.after ?? 0));
    panels?.status(`${done.length ? `previewing ${done.join(", ")}${span ? ` over ${span} s` : ""}` : "nothing in it shows in the edit view"}${skipped.length ? `; needs the game (▶ Play): ${skipped.join(", ")}` : ""}`);
  };
  function showComponents() {
    if (!panels) return;
    const sel = compSel();
    if (!sel.length) { panels.showComponents(null); return; }
    const per = sel.map(slotsOf), first = per[0];
    // several objects: the components they all have, a field whose values differ shown as mixed
    const shown = first.filter((s) => per.every((l) => l.some((x) => x.def.type === s.def.type)));
    if (!shown.length) { panels.showComponents(null); return; }
    const others = (t: string) => per.slice(1).map((l) => l.find((x) => x.def.type === t)!);
    const views = shown.map((s) => structuredClone(s.def) as Record<string, unknown>);
    const mixed0 = shown.map((s) => { const out = new Set<string>(), d = s.def as Record<string, unknown>; for (const o of others(s.def.type)) { const e = o.def as Record<string, unknown>; for (const k of new Set([...Object.keys(d), ...Object.keys(e)])) if (k !== "type" && !sameJ(d[k], e[k])) out.add(k); } return [...out]; });
    const mixed = mixed0.map((m) => [...m]); // (the view takes a field out once it is set: then set on every one)
    const pn = sel[0], why = componentsWhy(pn), prefabName = (x: PlacedNode) => x.variant ?? instOf(x)?.src.prefab ?? "";
    // a field edited: every field that changed on the shown copy set on every selected object that has it
    // (`live`: a number typed or dragged: set now, never drawn again (the field is in use), its undo step when let go)
    const commit = (what: string, live = false) => {
      let any = false;
      shown.forEach((s, i) => { const was = s.def as Record<string, unknown>, cur = views[i], keys = [...new Set([...Object.keys(was), ...Object.keys(cur)].filter((k) => k !== "type" && !sameJ(was[k], cur[k])).concat(mixed0[i].filter((k) => !mixed[i].includes(k))))]; if ((keys.length || (!live && compLive.size && (s.def.type === compLiveType || !shown.some((x) => x.def.type === compLiveType)))) && setCompFields(s.def.type, () => cur, what, () => keys, live)) any = true; });
      if (!any) return;
      world.spriteOrders(); // (a Sorting Group's layer or order: its sprites in their new place now)
      if (live) { compSel().map(slotsOf)[0].forEach((s) => { const k = shown.findIndex((x) => x.def.type === s.def.type); if (k >= 0) shown[k] = s; }); return; }
      // drawn again only when what it marks changed (this instance's own fields, mixed values), so a Tab to the next field stays
      const now = compSel().map(slotsOf), sig = (l: Slot[][]) => JSON.stringify(l.map((x) => x.map((y) => [y.def.type, y.over])));
      // (drawn again too when what its checks find changed: a fixed field's warning goes, a new one shows)
      const env = checkEnv(), probs = JSON.stringify(shown.map((s2, i) => componentProblems(specOf(s2.def.type) ?? undefined, views[i], pn.path, env)));
      if (sig(now) !== sig(per) || mixed0.some((m) => m.length) || probs !== probs0) showComponents();
      else now[0].forEach((s) => { const k = shown.findIndex((x) => x.def.type === s.def.type); if (k >= 0) shown[k] = s; });
    };
    const env0 = checkEnv(), problems = shown.map((s, i) => componentProblems(specOf(s.def.type) ?? undefined, views[i], pn.path, env0)), probs0 = JSON.stringify(problems);
    panels.showComponents({
      list: shown.map((s, i) => ({
        spec: specOf(s.def.type) ?? { type: s.def.type, label: s.def.type, about: "a component type this kit does not know (left as it is)", fields: [] },
        def: views[i], mixed: mixed[i],
        over: [...new Set([s, ...others(s.def.type)].flatMap((x) => x.over))],
        from: s.held ? `the prefab ${prefabName(s.pn)}` : s.pn.source?.prefab ? "this instance" : undefined,
        removeWhy: why ?? (sel.every((x) => slotsOf(x).find((y) => y.def.type === s.def.type)?.held) ? `the prefab ${prefabName(s.pn)}'s: open the prefab to take it away` : null),
        menu: () => compMenu(s.def.type),
        problems: problems[i],
        defaults: componentDefaults(s.def.type) as Record<string, unknown> | null,
        own: (() => {
          const out: Record<string, { path: string; image: string }> = {};
          for (const f of specOf(s.def.type)?.fields ?? []) { const sp = ownSpriteOf(s.pn, s.def.type, f, views[i]); if (sp) out[f.key] = { path: sp.path, image: sp.sprite ?? "" }; }
          return Object.keys(out).length ? out : undefined;
        })(),
      })),
      allNodes: () => world.placed.filter((x) => !x.bone).map((x) => x.path),
      path: pn.path, many: sel.length, nodes: world.placed.filter((x) => !x.bone).map((x) => x.path).slice(0, 400),
      sprites: project.allAssets().filter((a) => a.kind === "ui").map((a) => a.name).sort(), fonts: project.allAssets().filter((a) => a.kind === "font").map((a) => a.name).sort(),
      sortingLayers: sortingLayers(),
      layers: Object.entries({ 0: "Default", 1: "TransparentFX", 2: "Ignore Raycast", 4: "Water", 5: "UI", ...(ctx.layerNames ?? {}) } as Record<string, string>).map(([n, x]): [number, string] => [Number(n), x]).sort((a, b) => a[0] - b[0]),
      choices: (() => {
        const tls = animLib.timelines ?? {};
        return {
          zones: layout.zones.filter((z) => z.trigger).map((z) => z.path),
          pads: world.placed.filter((x) => slotsOf(x).some((c) => c.def.type === "UnlockPad")).map((x) => x.path),
          timelines: Object.keys(tls).sort(),
          moves: ((ctx.effectsFile as { moves?: { name: string }[] } | undefined)?.moves ?? []).map((m) => m.name),
          // (an effect of effects.json needs a point: it plays at the rule's "at" object)
          fx: [...world.placed.filter((x) => isParticleDef(x.particles)).map((x) => x.path), ...effectNames()],
          sounds: world.placed.filter((x) => x.source?.audio ?? x.audio).map((x) => x.path),
          clips: Object.keys(animLib.clips).sort(),
          // the buttons ui.json makes (the Canvas's), for "a UI button is pressed"
          buttons: Object.entries(screenUi.data.elements).filter(([, e]) => ["button", "toggle", "slider", "dropdown", "input"].includes(e.make?.kind ?? "")).map(([id]) => id).sort(),
          // the Filled images and every UI element (for "a UI element": show, hide, fill, animate)
          uifills: Object.entries(screenUi.data.elements).filter(([, e]) => e.make?.filled).map(([id]) => id).sort(),
          uiels: [...new Set([...screenUi.regs.keys(), ...Object.keys(screenUi.data.elements)])].sort(),
          signals: [...new Set(Object.values(tls).flatMap((t) => (t as { tracks?: { kind: string; items: { name?: string }[] }[] }).tracks ?? []).filter((k) => k.kind === "signal").flatMap((k) => k.items.map((it) => it.name ?? "")).filter(Boolean))],
          nodes: world.placed.filter((x) => !x.bone).map((x) => x.path).slice(0, 400),
          spawners: world.placed.filter((x) => slotsOf(x).some((c) => c.def.type === "EnemySpawner")).map((x) => x.path),
          // the item kinds the components name, and the When → Do lists' counters
          ...eventNames(),
        };
      })(),
      why,
      onChanged: (_i, what, live) => commit(what, live),
      // a value typed live, then left empty: each selected object's components (or its instance's values) as they were
      // before the typing, from the last recorded state (the second review of 2026-12-03)
      onRevert: () => {
        for (const x of compSel()) {
          const inst = instOf(x);
          if (inst) { const k = `compov:${inst.root}` as DataKey; if (lastData.has(k)) applyCompOv(inst.root, (lastData.get(k) ?? null) as Record<string, CompOverrides> | null); }
          else { const k = `comps:${x.path}` as DataKey; if (lastData.has(k)) applyComponents(x.path, (lastData.get(k) ?? null) as ComponentDef[] | null); }
        }
        world.spriteOrders(); showComponents(); panels?.status("not changed: the field was left empty");
      },
      onRemove: (i) => removeComponent(shown[i].def.type),
      onRedraw: () => { commit("list changed"); showComponents(); }, // (a row added: an empty one to fill in)
      pick: fieldPicks,
      isNode: (q) => !!world.byPath.get(q) && !world.byPath.get(q)!.bone,
      bones: world.placed.filter((x) => x.bone).map((x) => x.path).slice(0, 400), isBone: (q) => !!world.byPath.get(q)?.bone,
      previewField,
      previewRule: (r) => previewRule(pn.path, r),
      onNewPoint: (type, key, label, after) => void newRoutePoint(pn.path, type, key, label, after).catch(failed("make the point")),
    });
  }
  /** Remove Component on a collider: its zone goes (saved at once) */
  const removeCollider = async (i: number) => {
    if (refuse()) return;
    const zr = zoneRoots[i]; if (!zr) return;
    flush();
    const before = formatLayout(layout), k = layout.zones.indexOf(zr.z); if (k < 0) return;
    layout.zones.splice(k, 1);
    stopColEdit();
    recordFile(before, formatLayout(layout), `remove a collider of ${zr.z.path.split("/").pop()}`);
    structural = true;
    panels?.status(`removed a ${zr.z.type} collider of ${zr.z.path.split("/").pop()}; saving…`);
    carryForSave(`${zr.z.path.split("/").pop()}: a collider removed`);
    await save();
  };

  // Unity's Edit Collider: a handle on each face of the box (a sphere: one on its radius), dragged along the face's normal
  // in the view; the opposite face stays where it is. The move handle is put away meanwhile; one undo step a drag
  let colEdit: { i: number; handles: Mesh[]; dragging: Mesh | null } | null = null;
  const handleMat = (() => { const m = new StandardMaterial("edit:colhandle", scene); m.emissiveColor = new Color3(0.2, 0.9, 0.3); m.disableLighting = true; return m; })();
  /** handle k in the zone's own frame: a box's face k (axis k >> 1, the − face for even k), a sphere's radius along x */
  /** a sphere's radius is played × its frame's largest scale (as Unity's): its handle on the frame's x, that much out */
  const sphereK = (zr: (typeof zoneRoots)[number]) => { const s = new Vector3(); zr.root.computeWorldMatrix(true).decompose(s); const ax = Math.abs(s.x) || 1e-6; return Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)) / ax; };
  /** a capsule's handles: 0 its radius (on the next axis round from its Direction), 1 and 2 its two ends */
  const capAxis = (z: Zone, k: number) => { const dir = z.direction ?? 1, a = k === 0 ? (dir + 1) % 3 : dir; return [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)][a]; };
  const handleLocal = (z: Zone, k: number, zr?: (typeof zoneRoots)[number]) => {
    const c = Vector3.FromArray(z.center);
    if (z.type === "capsule") return c.add(capAxis(z, k).scale(k === 0 ? z.radius ?? 0.5 : ((k === 1 ? 1 : -1) * Math.max(2 * (z.radius ?? 0.5), z.height ?? 2)) / 2));
    if (z.type !== "box") return c.add(new Vector3((z.radius ?? 0.5) * (zr ? sphereK(zr) : 1), 0, 0));
    const a = k >> 1, sg = k & 1 ? 1 : -1, v = [c.x, c.y, c.z]; v[a] += (sg * z.size![a]) / 2; return Vector3.FromArray(v);
  };
  // a handle's drag (its own, not Babylon's PointerDragBehavior: that takes a press only when the handle is the nearest mesh
  // there, and a face's handle often sits behind the object): the press picks the handles alone; the pointer's ray is met
  // with the face's axis line, the face put there, the opposite one kept
  let colDrag: { k: number; o: Vector3; d: Vector3; fixed: number } | null = null;
  const pointerRay = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return scene.createPickingRay(e.clientX - r.left, e.clientY - r.top, null, viewCam()); };
  canvas.addEventListener("pointerdown", (e) => {
    if (!colEdit || e.button !== 0) return;
    const r = canvas.getBoundingClientRect(), hit = scene.pick(e.clientX - r.left, e.clientY - r.top, (m) => colEdit!.handles.includes(m as Mesh), false, viewCam());
    if (!hit?.hit || !hit.pickedMesh) return;
    const k = colEdit.handles.indexOf(hit.pickedMesh as Mesh), zr = zoneRoots[colEdit.i], z = zr.z, m = zr.root.computeWorldMatrix(true);
    const axis = z.type === "box" ? [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)][k >> 1] : z.type === "capsule" ? capAxis(z, k) : new Vector3(1, 0, 0);
    const a = k >> 1, dir = z.direction ?? 1, capH = Math.max(2 * (z.radius ?? 0.5), z.height ?? 2);
    const fixed = z.type === "box" ? z.center[a] - ((k & 1 ? 1 : -1) * z.size![a]) / 2 : z.type === "capsule" && k > 0 ? z.center[dir] - ((k === 1 ? 1 : -1) * capH) / 2 : 0;
    colDrag = { k, o: colEdit.handles[k].position.clone(), d: Vector3.TransformNormal(axis, m).normalize(), fixed };
    colEdit.dragging = colEdit.handles[k];
    canvas.setPointerCapture(e.pointerId);
    e.stopImmediatePropagation();
  }, { capture: true });
  window.addEventListener("pointermove", (e) => {
    if (!colDrag || !colEdit) return;
    const ray = pointerRay(e), { o, d } = colDrag, w0 = o.subtract(ray.origin), b = Vector3.Dot(d, ray.direction), c = 1, den = c - b * b;
    if (Math.abs(den) < 1e-6) return; // the axis along the view: no way to tell
    const t = (b * Vector3.Dot(ray.direction, w0) - c * Vector3.Dot(d, w0)) / den, at = o.add(d.scale(t));
    const zr = zoneRoots[colEdit.i], z = zr.z, l = Vector3.TransformCoordinates(at, zr.root.computeWorldMatrix(true).clone().invert()), r4 = (x: number) => Math.round(x * 1e4) / 1e4;
    if (z.type === "box") { const a = colDrag.k >> 1, v = [l.x, l.y, l.z][a]; z.size![a] = r4(Math.max(0.01, Math.abs(v - colDrag.fixed))); z.center[a] = r4((v + colDrag.fixed) / 2); }
    else if (z.type === "capsule") {
      // an end: its height, the other end kept; the radius: the distance off its axis
      const dir = z.direction ?? 1, L = [l.x, l.y, l.z];
      if (colDrag.k > 0) { const v = L[dir]; z.height = r4(Math.max(0.01, Math.abs(v - colDrag.fixed))); z.center[dir] = r4((v + colDrag.fixed) / 2); }
      else { const a = (dir + 1) % 3; z.radius = r4(Math.max(0.01, Math.abs(L[a] - z.center[a]))); }
    }
    else z.radius = r4(Math.max(0.01, Math.abs(l.x - z.center[0]) / sphereK(zr)));
    colEdit.handles[colDrag.k].position.copyFrom(at);
    refreshBounds(z); paintZone(zr); placeHandles();
  });
  window.addEventListener("pointerup", () => {
    if (!colDrag || !colEdit) { colDrag = null; return; }
    const i = colEdit.i; colDrag = null; colEdit.dragging = null; placeHandles();
    structural = true; recordData("zone:" + i); showColliders(); panels?.status("collider changed by its handle, not saved");
  });
  // the handles keep one size on screen, as Unity's: about 3 % of the view's height
  scene.onBeforeRenderObservable.add(() => {
    if (!colEdit) return;
    const cam = view.camera;
    for (const h of colEdit.handles) {
      const k = cam.mode === Camera.ORTHOGRAPHIC_CAMERA ? ((cam.orthoTop ?? 1) - (cam.orthoBottom ?? -1)) * 0.03 : Vector3.Distance(cam.globalPosition, h.position) * 0.03;
      h.scaling.setAll(Math.max(0.02, k));
    }
  });
  function placeHandles() {
    if (!colEdit) return;
    const zr = zoneRoots[colEdit.i], m = zr.root.computeWorldMatrix(true);
    colEdit.handles.forEach((h, k) => { if (h !== colEdit!.dragging) h.position.copyFrom(Vector3.TransformCoordinates(handleLocal(zr.z, k, zr), m)); });
  }
  function stopColEdit() {
    if (!colEdit) return;
    for (const h of colEdit.handles) h.dispose();
    const was = zoneRoots[colEdit.i]; colEdit = null; editingIndex = -1; if (was) paintZone(was);
    gizmos.attachToNode(gizmoTarget());
    showColliders();
  }
  function startColEdit(i: number) {
    stopColEdit();
    const zr = zoneRoots[i]; if (!zr || zr.z.type === "mesh") return; // (a Mesh Collider's shape is its meshes': nothing to drag)
    if (!zonesOn) { zonesOn = true; setZonesVisible(zonesShown()); saveState(); } // the colliders shown while one is edited
    gizmos.attachToNode(null);
    const z = zr.z, n = z.type === "box" ? 6 : z.type === "capsule" ? 3 : 1;
    colEdit = { i, handles: [], dragging: null }; editingIndex = i; paintZone(zr);
    for (let k = 0; k < n; k++) {
      const h = CreateSphere(`edit:colhandle:${k}`, { diameter: 1, segments: 8 }, scene); // sized each frame (handleSize)
      h.material = handleMat; h.layerMask = HELPER_LAYER; h.renderingGroupId = 1; h.metadata = { path: z.path };
      colEdit.handles.push(h);
    }
    placeHandles();
    showColliders();
    panels?.status(`Edit Collider: drag the green handles (${z.type === "box" ? "a face each; the opposite face stays" : z.type === "capsule" ? "its radius, and each end: the other end stays" : "the radius"}); Edit Collider again or another object: done`);
  }

  // 6. camera: Unity's Scene view (sceneview.ts); F frames the selection
  /** the whole scene in view: every top-level object, so a view that has been turned away from everything has a way
   * back (Tyler, 2026-11-18: in Basic a lost camera was a dead end — F did nothing with nothing chosen, and there was
   * no button at all). Basic's "Whole scene" calls it; F does when nothing is chosen. */
  const frameAll = () => {
    const roots: TransformNode[] = [];
    for (const [path, n] of world.nodes) if (!world.byPath.get(path)?.parent) roots.push(n);
    if (roots.length) view.frame(roots);
  };
  // Unity's Lock View to Selected (Edit menu, Shift+F, or F twice): the Scene view frames the selection and then follows
  // it as it moves (an animation previewed, a drag, the play-test's objects), its turn and zoom left to the reader; it lets
  // go at Shift+F again or when another object is selected (Tyler, 2026-11-30: "Shift+F: camera Scene view bám theo vật
  // đang chọn")
  let viewLock: { paths: string[]; at: Vector3 } | null = null, lastF = 0;
  const lockCentre = () => { const ns = viewLock ? viewLock.paths.map((p) => world.nodes.get(p)).filter((n): n is TransformNode => !!n) : []; return ns.length ? ns.reduce((a, n) => a.addInPlace(n.getAbsolutePosition()), new Vector3()).scale(1 / ns.length) : null; };
  function unlockView(say = false) { viewLock = null; if (say) panels?.status("Scene view unlocked from the selection"); }
  const lockView = () => {
    if (viewLock) return unlockView(true);
    const list = selection.length ? selection : selected ? [selected] : [];
    if (!list.length) { panels?.status("Lock View to Selected: select an object first"); return; }
    frame();
    viewLock = { paths: list.map((x) => x.path), at: new Vector3() };
    viewLock.at.copyFrom(lockCentre() ?? Vector3.Zero());
    panels?.status(`Scene view locked to ${list.length === 1 ? short(list[0]) : `${list.length} objects`}: it follows ${list.length === 1 ? "it" : "them"} (Shift+F again, or another selection, lets go)`);
  };
  scene.onBeforeRenderObservable.add(() => {
    if (!viewLock || view.game) return;
    const c = lockCentre(); if (!c) { unlockView(); return; }
    const d = c.subtract(viewLock.at);
    if (d.lengthSquared() > 1e-10) { view.pivot.addInPlace(d); view.apply(); viewLock.at.copyFrom(c); }
  });
  const frame = () => {
    // nothing chosen: Unity's F does nothing, and the Advanced editor keeps that; Basic, which has no other way back,
    // shows the whole scene instead
    const ns = nodesOf(selection); if (!ns.length) return void (editMode() === "basic" && frameAll());
    // bones only: framed by the bones (no mesh of their own: framed 2 units out before, a whole character away),
    // at least a sixth of their skeleton's height across
    if (selection.every((x) => x.bone)) {
      const chars = new Set(selection.map((x) => x.bone!)), ys = [...world.bones.values()].filter((b) => chars.has(b.character)).map((b) => b.node.getAbsolutePosition().y);
      view.frame(ns, { bones: ys.length ? Math.max(0.05, (Math.max(...ys) - Math.min(...ys)) / 6) : 0.3 });
    } else view.frame(ns, { colliders: ns.flatMap((n) => pivot.colliders?.(n) ?? []) }); // (a collider object: its box)
  };
  // the Game view's screen shape (Unity's aspect menu over the Game view); kept with the view across a save's reload
  const setGameShape = (s: GameShape) => { gameFrame.shape = s; fitGame(); panels?.setGameShape(s); saveState(); };

  // In Basic a click picks the thing, not the part it is made of. A click resolves to the mesh it hit, and a model is a
  // tree of meshes — clicking a bulldozer picked Bulldozer_Body four levels down, and the first drag pulled the body off
  // the wheels (Tyler, 2026-11-19). The Advanced editor keeps Unity's rule, and has the hierarchy to climb with.
  /** every part under a node that draws something */
  const drawnParts = (pn: PlacedNode): PlacedNode[] => {
    const out: PlacedNode[] = [], st: PlacedNode[] = [pn];
    for (let g = 0; st.length && g < 8192; g++) { const q = st.pop()!; if (q.mesh || q.rig || q.skinned) out.push(q); st.push(...q.children); }
    return out;
  };
  /** the one model file every part under it came out of, or null where it holds parts of several */
  const familyOf = (pn: PlacedNode): string | null => {
    const fam = new Set(drawnParts(pn).map((x) => (x as { fbx?: string }).fbx ?? x.mesh ?? ""));
    return fam.size === 1 ? [...fam][0] : null;
  };
  /** does it hold two or more children made of the same parts? (Props, with a crate in it twice: the crate is the thing) */
  const holdsCopies = (pn: PlacedNode) => {
    const seen = new Set<string>();
    for (const k of pn.children) {
      const parts = drawnParts(k).map((x) => x.mesh ?? "").sort().join("|");
      if (!parts) continue;
      if (seen.has(parts)) return true;
      seen.add(parts);
    }
    return false;
  };
  /** the part's whole object: up while everything above still comes out of the one model file, stopping below a group
   * that holds several of it and below anything the game reaches by name (Player, Map: not things to drag about) */
  const wholeThing = (pn: PlacedNode): PlacedNode => {
    const fam = familyOf(pn);
    if (!fam) return pn;
    let cur = pn;
    for (let g = 0; g < 32; g++) {
      const par = cur.parentNode;
      // the game naming something *under* a node does not make that node a system — nearly every container holds a path
      // the code reads. What stops the climb is the game naming the node itself (Player, Map), or making its path.
      if (!par || named.has(par.path) || [...stems].some((st) => !st.endsWith("/") && par.path.startsWith(st))) break;
      if (familyOf(par) !== fam || holdsCopies(par)) break;
      cur = par;
    }
    return cur;
  };

  scene.onPointerObservable.add((pi) => {
    const deep = pi.type === PointerEventTypes.POINTERDOUBLETAP;   // Basic: double-click goes inside, to the part itself
    if (pi.type !== PointerEventTypes.POINTERTAP && !deep) return;
    // the click Babylon makes of a press that was a drag (the surface drag's start, above): not a click at all. It can
    // make two of it, a click and then a double-click with the next press (edit-check E149 picked a part of the crate
    // standing where the drag began), so the point is kept until a click lands anywhere else
    const ev = pi.event as PointerEvent;
    if (staleTap && Math.abs(ev.clientX - staleTap.x) < 3 && Math.abs(ev.clientY - staleTap.y) < 3) return;
    staleTap = null;
    if (pi.event.button !== 0 || gizmos.isHovered || bonesV.ikHovered() || screen.hovered() || pi.event.altKey || view.hand) return;
    if (!gameFrame.contains(scene.pointerX, scene.pointerY)) return; // a click on the dark around the phone frame: nothing
    // a joint of the skeleton shown (drawn over the model, inside it): picked before the model's surface
    const joint = scene.pick(scene.pointerX, scene.pointerY, (m) => m.name.startsWith("edit:bone") && m.isEnabled() && m.isPickable, false, viewCam());
    const e = pi.event as PointerEvent, adding = e.shiftKey || (MOD === "⌘" ? e.metaKey : e.ctrlKey);
    const whole = (p: PlacedNode | null) => (p && editMode() === "basic" && !deep ? wholeThing(p) : p);
    let part: PlacedNode | null, pn: PlacedNode | null;
    if (joint?.hit) { part = resolve(joint.pickedMesh); pn = whole(part); cycle = null; }
    else ({ part, pn } = clickThrough(deep, adding));
    if (press.took === "nothing") press.took = deep ? "double-click" : "click";
    if (adding) toggleSelect(pn); else select(pn);
    // said once, where it is useful: the thing picked is made of parts, and there is a way to one of them
    if (pn && !deep && editMode() === "basic" && pn !== part) panels?.status(`${short(pn)} — drag it to move it, or double-click a part of it to pick that alone`);
  });
  /** what a click at the pointer picks: the nearest object under it, or, the same spot clicked again, the next one down */
  function clickThrough(deep: boolean, adding: boolean): { part: PlacedNode | null; pn: PlacedNode | null } {
    const whole = (p: PlacedNode | null) => (p && editMode() === "basic" && !deep ? wholeThing(p) : p);
    let part: PlacedNode | null, pn: PlacedNode | null;
    {
      // Unity's click-through: every object under the pointer, nearest first (a pad's plate, its rim, its icon, the floor);
      // a click on the same spot again picks the next one under the one selected, round to the nearest after the last
      // (Tyler, 2026-11-30: "mỗi lần click vào cùng một chỗ sẽ chọn vật kế tiếp bên dưới"). A double-click in Basic still
      // goes inside to the part; Shift / ⌘ add the nearest as before
      const hits = (scene.multiPick(scene.pointerX, scene.pointerY, (m) => m.isEnabled() && m.isVisible && m.isPickable && !m.name.startsWith("edit:") && !layerBlocked(m), viewCam()) ?? [])
        .filter((h) => h.hit && h.pickedMesh).sort((a, b) => a.distance - b.distance);
      const under: { part: PlacedNode; pn: PlacedNode }[] = [];
      for (const h of hits) { const pt = resolve(h.pickedMesh); const w = whole(pt); if (pt && w && !under.some((u) => u.pn.path === w.path)) under.push({ part: pt, pn: w }); }
      // then the colliders under the pointer (their wire boxes, shown): a collider object has no mesh to click, so it comes
      // after every mesh, the same spot clicked again reaching it (Unity picks renderers only; the kit lets a collider be
      // reached too: Tyler, 2026-12-01, a director's note on objects stacked up)
      if (!deep) {
        const zh = (scene.multiPick(scene.pointerX, scene.pointerY, (m) => /^edit:zone(box|sphere|capsule):/.test(m.name) && m.isEnabled() && m.isVisible, viewCam()) ?? [])
          .filter((h) => h.hit && h.pickedMesh).sort((a, b) => a.distance - b.distance);
        for (const h of zh) { const pt = resolve(h.pickedMesh); if (pt && !under.some((u) => u.pn.path === pt.path)) under.push({ part: pt, pn: pt }); }
      }
      const paths = under.map((u) => u.pn.path).join("|");
      const again = !adding && !(deep && editMode() === "basic") && !!cycle && cycle.paths === paths && Math.abs(scene.pointerX - cycle.x) < 4 && Math.abs(scene.pointerY - cycle.y) < 4;
      const at = again && selected ? under.findIndex((u) => u.pn.path === selected!.path) : -1;
      const pickI = at >= 0 && under.length > 1 ? (at + 1) % under.length : 0;
      part = under[pickI]?.part ?? null; pn = under[pickI]?.pn ?? null;
      cycle = { x: scene.pointerX, y: scene.pointerY, paths };
      if (at >= 0 && under.length > 1) setTimeout(() => panels?.status(`${short(pn!)}: ${pickI + 1} of ${under.length} under the pointer (click the same spot again for the next)`));
    }
    return { part, pn };
  }
  // the same spot clicked again where the first click's gizmo now stands (a pad's middle is its Move handles): Babylon's
  // gizmo layer takes that press and the scene sees no click, so a press and release that did not move, there, goes
  // through to the next object down here
  {
    let down: { x: number; y: number; t: number; handle: boolean } | null = null;
    // (the window's, in the capture phase: a handle's own listener stops the press before the canvas hears it)
    window.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target !== canvas) { down = null; return; }
      // (the plane squares are missed by isHovered: the handles' own layer asked, as the rectangle selection does)
      const r = canvas.getBoundingClientRect();
      const handle = gizmos.isHovered || !!gizmos.utilityLayer.utilityLayerScene.pick(e.clientX - r.left, e.clientY - r.top)?.hit;
      down = { x: e.clientX, y: e.clientY, t: performance.now(), handle };
    }, true);
    window.addEventListener("pointerup", (e) => {
      const d = down; down = null;
      if (!d?.handle || e.button !== 0 || e.altKey || e.shiftKey || e.metaKey || e.ctrlKey || view.hand || view.game) return;
      if (Math.abs(e.clientX - d.x) > 3 || Math.abs(e.clientY - d.y) > 3 || performance.now() - d.t > 500) return; // a drag of the handle
      if (!cycle || Math.abs(scene.pointerX - cycle.x) >= 4 || Math.abs(scene.pointerY - cycle.y) >= 4) return;
      const { pn } = clickThrough(false, false);
      if (pn && pn.path !== selected?.path) { press.took = "click"; select(pn); }
    }, true);
  }

  // Unity's rectangle selection in the Scene view: a left drag from where no handle is draws a box, the objects whose
  // bounds' centre falls in it are selected (⌘ / Ctrl or Shift: added to the selection); hidden and locked ones are not
  {
    const band = document.createElement("div");
    band.style.cssText = "position:fixed;z-index:13;display:none;border:1px solid #6fb3ff;background:rgba(111,179,255,.12);pointer-events:none";
    document.body.append(band);
    let box: { x: number; y: number; add: boolean; on: boolean } | null = null;
    // the press turned out to be a drag of the selection itself (Basic, surfacedrag.ts): no box is being drawn after all
    dropBox = () => { box = null; band.style.display = "none"; };
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.altKey || view.hand || snapping || gizmos.isHovered || bonesV.ikHovered() || screen.hovered()) return;
      if (!gameFrame.contains(scene.pointerX, scene.pointerY)) return;
      // on an Edit Collider handle: its drag, not a box
      if (colEdit && scene.pick(scene.pointerX, scene.pointerY, (m) => colEdit!.handles.includes(m as Mesh), false, viewCam())?.hit) return;
      // on any handle of the gizmo: its drag, not a box. Babylon's own isHovered misses the plane squares — the editor
      // places those itself and their collider is not where the square is drawn — so a drag of the green square that
      // slides a thing over the ground also drew a box and ended with eight things selected (Tyler, 2026-11-19).
      // The layer the handles live in is asked straight out: anything in it under the mouse is a handle.
      if (gizmos.utilityLayer.utilityLayerScene.pick(scene.pointerX, scene.pointerY)?.hit) return;
      box = { x: e.clientX, y: e.clientY, add: e.shiftKey || e.metaKey || e.ctrlKey, on: false };
    });
    window.addEventListener("pointermove", (e) => {
      if (!box) return;
      if (!box.on && Math.hypot(e.clientX - box.x, e.clientY - box.y) < 5) return;
      if ((gizmos.isHovered || bonesV.ikHovered()) && !box.on) { box = null; return; } // a handle dragged after all
      box.on = true;
      Object.assign(band.style, { display: "block", left: `${Math.min(box.x, e.clientX)}px`, top: `${Math.min(box.y, e.clientY)}px`, width: `${Math.abs(e.clientX - box.x)}px`, height: `${Math.abs(e.clientY - box.y)}px` });
    });
    window.addEventListener("pointerup", (e) => {
      const b = box; box = null; band.style.display = "none";
      if (!b?.on) return;
      const x0 = Math.min(b.x, e.clientX), x1 = Math.max(b.x, e.clientX), y0 = Math.min(b.y, e.clientY), y1 = Math.max(b.y, e.clientY);
      const cam = viewCam(), r = canvas.getBoundingClientRect(), w = ctx.engine.getRenderWidth(), h = ctx.engine.getRenderHeight();
      const vp = cam.viewport.toGlobal(w, h), m = cam.getViewMatrix().multiply(cam.getProjectionMatrix());
      const found = new Map<string, PlacedNode>();
      for (const mesh of scene.meshes) {
        if (mesh.name.startsWith("edit:") || !mesh.isEnabled() || !mesh.isVisible || !mesh.isPickable || !mesh.getTotalVertices() || layerBlocked(mesh)) continue;
        const p = Vector3.Project(mesh.getBoundingInfo().boundingBox.centerWorld, Matrix.IdentityReadOnly, m, vp);
        if (p.z < 0 || p.z > 1) continue;
        const sx = r.left + (p.x * r.width) / w, sy = r.top + (p.y * r.height) / h;
        if (sx < x0 || sx > x1 || sy < y0 || sy > y1) continue;
        const pn = resolve(mesh); if (pn) found.set(pn.path, pn);
      }
      press.took = `selection box (${found.size})`;
      const list = b.add ? [...new Map([...selection, ...found.values()].map((x) => [x.path, x])).values()] : [...found.values()];
      setSelection(list, list[list.length - 1] ?? null);
      panels?.status(found.size ? `${list.length} object(s) selected${b.add ? ` (${found.size} in the box)` : ""}` : "no object in the box");
    });
  }

  // 7. save: edited nodes and the zones under them into layout.json, the config panel into config.json
  type DataFile = "layout" | "materials" | "config" | "effects" | "notes" | "anim" | "ui" | "render" | "strings";
  /** one save is one request: the dev server writes its files together (build/vite.mjs), so the page reload a written data
   * file causes comes after all of them, not between two */
  const post = async (writes: { file: DataFile; text: string; path?: string; remove?: boolean }[], quiet = false) => {
    const kind = { option: ctx.option ?? null }, id = saveStarted(kind);
    const r = await fetch("/__edit/save", { method: "POST", headers: editHeaders(), body: JSON.stringify({ id, quiet, writes: writes.map((w) => ({ ...w, option: w.file === "notes" || w.file === "anim" ? undefined : ctx.option ?? undefined })) }) });
    const j = await r.json() as { ok: boolean; error?: string; locked?: boolean; superseded?: boolean; written?: string[] };
    if (!j.ok) { saveDone([], kind); if (j.locked) setLocked(true); if (j.superseded) setSuperseded(true); throw new Error(j.error); }
    const l = writes.find((w) => w.file === "layout"); if (l) diskLayout = norm(l.text);
    saveDone(j.written ?? [], kind); // the Studio commits what was written (D-097, Q-E-3)
  };
  // ---- rigs: read at the start; set up, changed or removed from the Inspector's Rig section or the import's question,
  // saved at once (backed up as an animation file is), the skeleton drawn again from it
  const rigNames = () => [...new Set([...world.byPath.values()].filter((n) => n.skinned && n.rig).map((n) => n.rig!))];
  void Promise.all(rigNames().map(async (r) => {
    try { const res = await fetch(`/assets/models/${encodeURIComponent(r)}.rig.json`, { cache: "no-store" }); rigFiles.set(r, res.ok ? JSON.parse(await res.text()) as RigFile : null); } catch { rigFiles.set(r, null); }
  })).then(() => { bonesV.reset(); setSelection(selection, selected); });
  const saveRig = async (rig: string, file: RigFile | null) => {
    const p = `assets/models/${rig}.rig.json`;
    try { await post([file ? { file: "anim", path: p, text: JSON.stringify(file, null, 2) + "\n" } : { file: "anim", path: p, text: "", remove: true }], true); }
    catch (e) { panels?.status(`${rig}: rig not saved (${(e as Error).message})`); return false; }
    rigFiles.set(rig, file); bonesV.reset(); setSelection(selection, selected);
    return true;
  };
  /** the selected node's Transform fields tinted while the Animation window is open (ui.ts): blue keyed by the clip shown,
   * yellow changed from it or by Adjust */
  const fieldTint = () => {
    if (selection.length !== 1 || !selected || !animWin.isOpen()) return null;
    const n = world.nodes.get(selected.path); if (!n) return null;
    const tint = animWin.fieldTint(selected.path, readTRS(n)); if (!tint) return null;
    // Adjust's change on this node: yellow on its turn or its place
    const off = adjust.on ? adjust.offs.get(selected.path) : undefined;
    if (off?.rot) tint.rot = ["edit", "edit", "edit"]; if (off?.pos) tint.pos = ["edit", "edit", "edit"];
    return tint;
  };
  /** the Inspector's Rig section: the selected character's skeleton read as a humanoid, its rig if it has one */
  const rigInfo = (path: string) => {
    const pn = world.byPath.get(path); if (!pn || pn.bone) return null;
    const ch = characterOf(pn), rig = ch ? world.byPath.get(ch)?.rig : undefined; if (!ch || !rig) return null;
    const saved = rigFiles.get(rig) ?? null, h = mergedRoles(mapHumanoid(skeletonOf(ch)), saved?.humanoid);
    const obj = poseObject(path);
    return { rig, humanoid: h.humanoid, found: REQUIRED.length - h.missing.length, of: REQUIRED.length, missing: h.missing as string[], ik: saved ? saved.ik as string[] : null, tpose: h.humanoid && !!obj && tposed(obj) };
  };
  const onRig = async (path: string, mode: "ikfk" | "fk" | "remove") => {
    const pn = world.byPath.get(path), ch = pn ? characterOf(pn) : null, rig = ch ? world.byPath.get(ch)?.rig : undefined; if (!ch || !rig) return;
    // the parts as Configure Avatar set them (a rig file's), over what the names read as
    const merged = mergedRoles(mapHumanoid(skeletonOf(ch)), rigFiles.get(rig)?.humanoid);
    const file = mode === "remove" ? null : defaultRig({ roles: merged.roles, missing: merged.missing, humanoid: merged.humanoid }, mode === "ikfk");
    if (await saveRig(rig, file)) panels?.status(mode === "remove" ? `${rig}: rig removed (saved): IK by its bones' names again` : `${rig}: rig set up (saved, assets/models/${rig}.rig.json): ${file!.ik.length ? `IK on ${file!.ik.join(", ")}, FK on the rest` : "FK only"}`);
  };
  // Configure Avatar (Unity's): each part's bone, as the names read and as set by hand, the character's bones to choose
  // from (indented by depth); Apply writes them into its rig file (made with IK on the hands and feet when it has none)
  const avatarInfo = (path: string) => {
    const pn = world.byPath.get(path), ch = pn ? characterOf(pn) : null, rig = ch ? world.byPath.get(ch)?.rig : undefined; if (!ch || !rig) return null;
    const sk = skeletonOf(ch), auto = mapHumanoid(sk), saved = rigFiles.get(rig)?.humanoid ?? null, now = mergedRoles(auto, saved);
    const depth = (i: number) => { let d = 0; for (let k = sk[i].parent; k >= 0; k = sk[k].parent) d++; return d; };
    return {
      rig, roles: ROLES.map((r) => ({ role: r as string, required: REQUIRED.includes(r), bone: now.roles[r] ?? null, auto: auto.roles[r] ?? null, byHand: (now.roles[r] ?? null) !== (auto.roles[r] ?? null) })),
      bones: sk.map((b, i) => ({ name: b.name, depth: depth(i) })),
    };
  };
  const onAvatar = async (path: string, roles: Record<string, string | null>) => {
    if (refuse()) return false;
    const pn = world.byPath.get(path), ch = pn ? characterOf(pn) : null, rig = ch ? world.byPath.get(ch)?.rig : undefined; if (!ch || !rig) return false;
    const auto = mapHumanoid(skeletonOf(ch)), had = rigFiles.get(rig) ?? null;
    // what differs from the names' reading is kept as set by hand ("" for a part taken off); the rest follows the names
    const byHand: Partial<Record<HumanRole, string>> = {};
    for (const r of ROLES) { const v = roles[r] ?? null, a = auto.roles[r] ?? null; if (v !== a) byHand[r] = v ?? ""; }
    const merged = mergedRoles(auto, byHand);
    const file: RigFile = had ? { ...had, humanoid: { ...merged.roles, ...Object.fromEntries(Object.entries(byHand).filter(([, v]) => !v)) } } : defaultRig({ roles: merged.roles, missing: merged.missing, humanoid: merged.humanoid }, true);
    if (!had) file.humanoid = { ...file.humanoid, ...Object.fromEntries(Object.entries(byHand).filter(([, v]) => !v)) };
    // IK on every limb whose three parts are there when the rig has IK (a hand given back its bone gets it again); FK
    // only stays FK only
    const withIk = !had || had.ik.length > 0;
    file.ik = withIk ? IK_LIMBS.filter((L) => !!merged.roles[L.end] && !!merged.roles[L.mid] && !!merged.roles[L.up]).map((L) => L.end) : [];
    if (!await saveRig(rig, file)) return false;
    const n = Object.keys(byHand).length;
    panels?.status(`${rig}: Avatar applied (saved, assets/models/${rig}.rig.json): ${merged.humanoid ? `Humanoid (${REQUIRED.length} of ${REQUIRED.length} parts)` : `not a humanoid yet: no ${merged.missing.join(", ")}`}${n ? `, ${n} part${n === 1 ? "" : "s"} set by hand` : ", every part as its bones' names read"}${had ? "" : `; IK on ${file.ik.join(", ") || "no limb"} (Rig › FK only takes it off)`}`);
    return true;
  };
  /** a bone of the character under the object, by its name, selected (Configure Avatar: a part's row clicked) */
  const selectBoneNamed = (path: string, name: string) => {
    const pn = world.byPath.get(path), ch = pn ? characterOf(pn) : null; if (!ch) return;
    const hit = [...world.bones].find(([, b]) => b.character === ch && b.node.name === name);
    if (hit) select(editable(world.byPath.get(hit[0])));
  };
  // one writer (D-097, Q-E-2): while the agent works the dev server refuses every save; it tells this page when the lock
  // comes and goes, and the buttons that write are greyed. Edits stay possible, kept for a save after the turn.
  // One editor page (Q-E-9): another page opened since this one is the one that saves; this one is greyed the same way and
  // keeps its edits on screen (reloading it makes it the newest). Both holds grey the same buttons (`onHold`).
  let locked = false, superseded = false;
  const LOCKED = "AI is working — save after it stops", SUPERSEDED = "This project is open in another editor — reload to edit here";
  const onHold = () => locked || superseded;
  const why = () => superseded ? SUPERSEDED : LOCKED + "; your edits are kept, not saved";
  const showHold = () => panels?.setLocked(onHold(), superseded ? SUPERSEDED : LOCKED + " (your edits stay here until then)", superseded ? "Open in another editor" : "AI is working");
  const setLocked = (on: boolean) => {
    if (on === locked) return;
    locked = on; showHold();
    if (!on && draftWaits) void offerDraft();
    if (!superseded) panels?.status(on ? LOCKED + "; your edits are kept, not saved" : "AI finished: you can save again" + (unsaved() ? " (your edits are still here)" : ""));
  };
  const setSuperseded = (on: boolean) => {
    if (on === superseded) return;
    superseded = on; showHold();
    panels?.status(on ? SUPERSEDED + (unsaved() ? " (your edits stay on screen, not saved)" : "") : "this editor saves again");
  };
  /** a refused save says why; any other failure as before */
  const failed = (what: string) => (e: unknown) => panels?.status(onHold() ? why() : `${what} failed: ${e instanceof Error ? e.message : e}`);
  const refuse = () => { if (onHold()) panels?.status(why()); return onHold(); };
  /** what flush() has written into the layout data and no save has sent yet: an option's snapshot flushes too, and the
   * layout must still be saved after it (before, Save counted 0 changes then and said "nothing to save") */
  const pending = { nodes: new Set<string>(), zones: 0 };
  /** write the pending transform edits (nodes and the zones under them) into the layout data */
  const flush = () => {
    for (const p of dirty) { const pn = world.byPath.get(p), t = world.nodes.get(p); if (pn?.source && t && writeNode(pn.source, t)) pending.nodes.add(p); else if (pn && !pn.source && pn.prefabNode && t && writeOverride(pn, t)) pending.nodes.add(p); }
    for (const { z, root, loaded } of zoneRoots) if (writeZone(z, root.computeWorldMatrix(true), loaded)) pending.zones++;
  };
  let structural = false; // a duplicate, delete, active flag, collider, camera angle or sun change altered the layout
  // Basic's Ready? (the files' last change, the last play-test): kept for the tab, a play-test reloads the page twice
  const SAVED_AT = "pk-basic-saved-at", PLAYED_AT = "pk-basic-played-at", PLAY_SAVED = "pk-play-saved";
  const unsaved = () => stringsDirty || renderDirty || uiDirty || dirty.size > 0 || typing.size > 0 || pending.nodes.size > 0 || pending.zones > 0 || configDirty || materialsDirty || lightDirty || windEdited || effectsDirty || notesDirty || structural || changedFxObjects.size > 0 || changedAnim.size > 0 || goneAnim.size > 0;
  /** what waits for Save, by kind ("2 objects", "material M_A"): set with the status bar's line below */
  let pendingParts: (named?: boolean) => string[] = () => [];
  // leaving the page drops unsaved edits: the browser asks first (a save, a play-test or a switch the director asked for
  // stands the guard down). An agent's write to a data file reloads the page through Vite: this is the question then.
  let leaving = false;
  window.addEventListener("beforeunload", (e) => { if (!leaving && unsaved()) { e.preventDefault(); e.returnValue = ""; } });
  type Saved = { nodes: number; zones: number; config: boolean; materials: boolean; light: boolean; layout: boolean; effects: boolean; notes: boolean; fx: string[] };
  let saving: Promise<Saved> | null = null;
  /** one save at a time: a second Ctrl+S while one runs waits for it instead of saving the same files again */
  /** a change that saves at once says what it did for after the reload (carryForSave), and the save's own message waits */
  let saidForSave = false;
  const carryForSave = (text: string) => { carry(text); saidForSave = true; };
  const save = (): Promise<Saved> => saving ?? (saving = doSave().finally(() => { saving = null; saidForSave = false; }));
  /** the data files a Save writes now (the notes apart: their merge is the save's own), each with its anim name; for
   * Save and for the draft kept while edits wait (flush() first: the moved objects' places written into the layout) */
  function dataWrites(): { file: DataFile; text: string; path?: string; remove?: boolean; name?: string }[] {
    const writes: { file: DataFile; text: string; path?: string; remove?: boolean; name?: string }[] = [];
    // the Animation window's files: each clip and controller changed, at its own path (a new one in assets/animations)
    for (const f of changedAnim) {
      const clip = f.endsWith(".anim"), obj = animObjOf(f), p = animLib.files[f];
      // a clip's keys one per line (a number array on one line: an edit shows as the keys it changed)
      // a controller's states, parameters and transitions one per line
      if (obj && p) writes.push({ file: "anim", path: p, name: f, text: clip ? JSON.stringify(obj, null, 1).replace(/\[[^[\]{}"]*\]/g, (m) => JSON.stringify(JSON.parse(m))) + "\n"
        : "{\n" + Object.entries(obj).map(([k, v]) => ` ${JSON.stringify(k)}: ${Array.isArray(v) && v.some((x) => x && typeof x === "object") ? "[\n" + v.map((x) => "  " + JSON.stringify(x)).join(",\n") + "\n ]" : JSON.stringify(v)}`).join(",\n") + "\n}\n" });
    }
    // the files an undo took out: removed by this save (kept for Undo save)
    for (const f of goneAnim) { const p = animPaths.get(f); if (p) writes.push({ file: "anim", path: p, name: f, text: "", remove: true }); }
    if (materialsDirty) writes.push({ file: "materials", text: JSON.stringify(materialDefs, null, 1) + "\n" });
    if (configDirty) writes.push({ file: "config", text: JSON.stringify(configDefaults, null, 1) + "\n" });
    if (uiDirty) writes.push({ file: "ui", text: uiFileText() });
    if (stringsDirty) writes.push({ file: "strings", text: JSON.stringify(localeStrings(), null, 1) + "\n" });
    if (renderDirty) writes.push({ file: "render", text: JSON.stringify(renderFile, null, 1) + "\n" });
    if (effectsDirty && ctx.effectsFile) writes.push({ file: "effects", text: JSON.stringify(ctx.effectsFile, null, 1) + "\n" });
    if (pending.nodes.size || pending.zones || lightDirty || windEdited || structural || changedFxObjects.size) writes.push({ file: "layout", text: formatLayout(layout) });
    return writes;
  }
  const doSave = async (): Promise<Saved> => {
    if (onHold()) throw new Error(superseded ? SUPERSEDED : LOCKED);
    stopAnim(); // a preview's pose is not the object's: put back before anything is written
    settleTyping(); settleOrder(); settleSprite();
    flush();
    saveState();
    const nodes = pending.nodes.size, zones = pending.zones;
    const writes: { file: DataFile; text: string; path?: string; remove?: boolean; name?: string }[] = [];
    writes.push(...dataWrites());
    if (newAnim.size || goneAnim.size) rebuild = true;
    if (notesDirty) { writes.push({ file: "notes", text: await notes.merged() }); lastData.set("notes", notes.snapshot()); } // the director's notes for the agent (notes.ts): the project's, not an option's
    // an untitled layout saved for the first time is kept as a scene first, as Unity's Save asks for the scene's name
    // (the scene's file is written before the layout, which reloads the page; the dev server then copies the layout in)
    if (!ctx.option && writes.some((w) => w.file === "layout")) await project.beforeSave();
    // quiet: nothing the World built has to change (moves, values, a material, the config, the sun, effects): the page stays
    const quiet = !ctx.option && !rebuild;
    if (writes.length) { leaving = true; try { await post(writes.map(({ name: _n, ...w }) => w), quiet); } finally { leaving = false; } }
    // what a later draft merges from is the file as this save left it (Codex's audit of SK: after a quiet save the base
    // stayed the page's first, so a later draft took the saved edit for a pending one and could undo the agent's since)
    for (const w of writes) if (w.file !== "anim" && !w.remove) baseText[w.file] = w.text;
    void clearDraft(); // saved: nothing is kept any more
    // when the files last changed, for Basic's Ready? (played since then, or not)
    if (writes.length) try { sessionStorage.setItem(SAVED_AT, String(Date.now())); } catch { /* not kept */ }
    if (quiet) rebuild = false;
    const done = { ui: uiDirty, nodes, zones, config: configDirty, materials: materialsDirty, light: lightDirty || windEdited, layout: structural, effects: effectsDirty, notes: notesDirty, fx: [...changedFxObjects].map((x) => x.split("/").pop()!), clips: [...changedAnim] };
    for (const f of changedAnim) { onDisk.add(f); const o = animObjOf(f); if (o) diskAnim.set(f, JSON.stringify(o)); }
    for (const f of goneAnim) onDisk.delete(f);
    dirty.clear(); changedAnim.clear(); newAnim.clear(); goneAnim.clear(); pending.nodes.clear(); pending.zones = 0; stringsDirty = renderDirty = uiDirty = configDirty = materialsDirty = lightDirty = structural = effectsDirty = notesDirty = toonEdited = fogEdited = navEdited = physEdited = windEdited = false;
    changedMats.clear(); changedFx.clear(); changedFxObjects.clear();
    const parts = [done.fx.length && `FX ${done.fx.join(", ")}`, done.clips.length && `animation ${done.clips.join(", ")}`, nodes && `${nodes} object(s)`, zones && `${zones} zone(s)`, done.layout && "hierarchy", done.materials && "materials", done.light && "sun", done.config && "config", done.effects && "effects", done.notes && "notes", done.ui && "screen UI"].filter(Boolean); // (the screen UI too, 2026-11-30 (review): ui.json written, "nothing to save" said)
    panels?.status(parts.length ? `saved: ${parts.join(", ")}` : "nothing to save");
    // the page reloads after a save that wrote a file the game imports (Vite): the message stays for after it
    // (a duplicate, delete, rename or new FX object has said what it did: that message stays)
    if (quiet) {
      // no reload follows: what a change said for after it is said now
      try { const c = JSON.parse(sessionStorage.getItem(MSG_KEY) ?? "null") as { text: string } | null; sessionStorage.removeItem(MSG_KEY); if (c && saidForSave) panels?.status(c.text); } catch { /* none kept */ }
    } else if (parts.length && writes.some((w) => w.file !== "notes") && !saidForSave) carry(`saved: ${parts.join(", ")} (Undo save puts the files back)`);
    // an option's files are not imported by the game, so no reload follows: a duplicate or a delete is built by reloading here
    if (ctx.option && done.layout) { leaving = true; location.reload(); }
    return done;
  };
  // ▶ Play saves first: the game reads the files. Said on the way back, since nobody pressed Save (Tyler's timed test,
  // 2026-11-24: a thing moved, then Play, and it was kept without a Save); the undo history comes back with the editor
  const playTest = async () => {
    const had = unsaved();
    await save();
    try { sessionStorage.setItem(PLAYED_AT, String(Date.now())); if (had) sessionStorage.setItem(PLAY_SAVED, "1"); } catch { /* not kept */ }
    leaving = true; location.search = "?play" + (ctx.option ? `&option=${encodeURIComponent(ctx.option)}` : "");
  };
  /** the Lighting tab changed the toon look (layout.render.toon: ambient, tone groups): apply it to the materials */
  function toonChanged() {
    setToonAmbient(layout.render.toon?.ambient); ctx.materials.setTones(layout.render.toon?.tones);
    lightDirty = true; toonEdited = true; panels?.status(plainMode() ? "the light changed, not kept yet" : "ambient / tones changed, not saved");
  }
  /** the Lighting tab changed the fog (layout.render.fog): the scene's fog at once; an emptied one (an undo back to none)
   * leaves the layout as it was, without the key */
  function fogChanged() {
    const f = layout.render.fog;
    if (f && !f.mode) delete layout.render.fog;
    applyFog(scene, layout.render.fog);
    lightDirty = true; fogEdited = true; panels?.status(plainMode() ? "the light changed, not kept yet" : "fog changed, not saved");
  }
  /** the Navigation settings changed (layout.render.nav, the Gizmos menu's Nav Grid rows): kept with the layout; an
   * emptied one (an undo back to none) leaves the layout without the key */
  function navChanged() {
    const n = layout.render.nav;
    if (n && n.radius === undefined && n.height === undefined && n.step === undefined) delete layout.render.nav;
    lightDirty = true; navEdited = true; panels?.status("Navigation settings changed, not saved");
  }
  /** the Layer Collision Matrix changed (layout.render.physics): kept with the layout; none left unticked, no key */
  function physicsChanged() {
    const p = layout.render.physics;
    // (the Physic Materials too: kept with it; none left, no key)
    if (p?.materials && !Object.keys(p.materials).length) delete p.materials;
    if (p && !p.ignore?.length && !p.materials) delete layout.render.physics;
    lightDirty = true; physEdited = true; panels?.status("Physics settings changed, not saved (the play-test and the game use them)");
  }
  /** the tone groups the materials name, or the look has (a group kept with no material), with how many materials each */
  const toneGroups = (): [string, number][] => {
    const n = new Map<string, number>();
    for (const g of Object.keys(layout.render.toon?.tones ?? {})) n.set(g, 0);
    for (const d of Object.values(defs)) { const g = (d as { tone?: unknown }).tone; if (typeof g === "string" && g) n.set(g, (n.get(g) ?? 0) + 1); } // (own numbers are no group)
    return [...n].sort((a, b) => a[0].localeCompare(b[0]));
  };
  /** the Lighting tab (or a script) changed layout.render.light: apply it, and turn the light node to match */
  function lightChanged() {
    const l = layout.render.light;
    ctx.lighting.apply(l); ctx.materials.setLightColor(new Color3(l.color[0], l.color[1], l.color[2]));
    if (cams.sunFromEuler()) dirty.add(SUN); // the light node follows the euler (it saves with the layout)
    lightDirty = true; panels?.status("sun changed, not saved");
  }
  /** the Lighting tab's Additional Lights changed (or undone): the Per Object Limit at once; 8 (or none) leaves the layout
   * without it */
  function lightsChanged() {
    const n = Number(layout.render.lights?.perObject);
    if (!Number.isFinite(n) || n >= 8) delete layout.render.lights; else layout.render.lights = { perObject: Math.max(1, Math.round(n)) };
    setPerObjectLimit(layout.render.lights?.perObject);
    lightDirty = true; panels?.status(`Per Object Limit ${layout.render.lights?.perObject ?? 8}, not saved`);
  }
  /** the Lighting tab's Wind changed: the swaying materials take it at once; the layout keeps it from then on */
  function windChanged() {
    layout.render.wind = windBox as NonNullable<typeof layout.render.wind>; setWind(layout.render.wind);
    windEdited = true; panels?.status("wind changed, not saved");
  }
  cams.onDirty = (what) => { structural = true; if (what === "sun") { lightDirty = true; panels?.refreshLight(); } panels?.status(what === "camera"
    // the three numbers are for whoever tunes a camera; in Basic the sentence is what changed, not what it is called
    ? (plainMode() ? "the camera turned: this is what the player will see, not kept yet" : `game camera angle ${layout.render.camera.euler.join(" / ")}, not saved`)
    : plainMode() ? "the sun turned, not kept yet" : "sun turned, not saved"); };

  // delete protection: the layout paths the game code names (string literals in the project's sources)
  const named = new Set<string>();
  const literal = new RegExp(`"((?:${ctx.rootNames.join("|")})(?:/[^"]*)?)"`, "g");
  // and the start of the paths the game makes ("Map/Fence/Back " + n in 003, "Map/Ground/" for the static scenery): a
  // literal naming no object but the beginning of some objects' paths
  const stems = new Set<string>();
  const paths = [...world.byPath.keys()];
  for (const text of Object.values(ctx.sources)) for (const m of text.matchAll(literal)) {
    if (!m[1].endsWith("/") && world.byPath.has(m[1])) named.add(m[1]);
    else if (!world.byPath.has(m[1]) && paths.some((q) => q.startsWith(m[1]))) stems.add(m[1]);
  }
  /** refuse: the code names it or something under it, or makes its path (or paths under it) from a start it names;
   * confirm: it sits inside a named system (reached by composed paths) */
  const protection = (pn: PlacedNode): { level: "refuse" | "confirm" | "ok"; why: string } => {
    for (const p of named) if (p === pn.path || p.startsWith(pn.path + "/")) return { level: "refuse", why: `the game looks up ${p}` };
    // a stem ending in "/" is a group the game reads (its parts may be renamed); one ending elsewhere a name it completes
    for (const st of stems) {
      if (!st.endsWith("/") && pn.path.startsWith(st)) return { level: "refuse", why: `the game makes its path from "${st}…"` };
      if (st.startsWith(pn.path + "/")) return { level: "refuse", why: `the game makes paths under it from "${st}…"` };
    }
    for (const p of named) if (pn.path.startsWith(p + "/")) return { level: "confirm", why: `it is inside ${p}, a system the game reaches by path` };
    return { level: "ok", why: "" };
  };
  /** the game switches this object (or parts of it) on and off itself: a saved default is only where it starts */
  const gameDriven = (pn: PlacedNode) => {
    for (const p of named) if (p === pn.path || p.startsWith(pn.path + "/") || pn.path.startsWith(p + "/")) return `the game switches parts of ${p} on and off itself; what you save is only how it starts`;
    return "";
  };
  let saidEye = false;
  /** an object's saved default active flag (the Active box, or an undo of it) */
  const setActivePath = (path: string, on: boolean) => {
    const pn = world.byPath.get(path);
    if (pn && !pn.source && pn.prefabNode) { setOverride(pn, "active", on); if (on) delete pn.active; else pn.active = false; } // a part: the instance's override
    else if (!pn?.source) return;
    else setActive(pn.source, on);
    world.nodes.get(path)?.setEnabled(on);
    // its zones (and its children's) go off and on with it: the game builds walls and areas from the zone's own flag
    for (const zr of zoneRoots) if (zr.z.path === path || zr.z.path.startsWith(path + "/")) { zr.z.active = (zoneOwnActive.get(zr.z) ?? true) && chainActive(zr.z.path); paintZone(zr); }
    structural = true;
    panels?.status(`${path.split("/").pop()} ${on ? "active" : "inactive"} by default, not saved` + (gameDriven(pn) ? " (" + gameDriven(pn) + ")" : "")
      // (said once: an object turned off to reach what is under it is off in the game too; the eye only hides it here)
      + (!on && !saidEye ? ((saidEye = true), " · off in the game too: to hide it in the Scene view only, use the eye on its Hierarchy row or press H") : ""));
    panels?.refreshTree();
    if (selected?.path === path) panels?.showActive((selected.source ?? selected).active !== false, gameDriven(selected), mixedActive());
  };
  /** Record on in the Animation window: a change of the selected object's material colour, emission or alpha keyed at the
   * playhead on that object (its look; Unity's material property recorded on the renderer), the shared material left as
   * it was. Other fields changed with them go to the material as usual */
  const recordLook = (name: string, live: boolean): boolean => {
    const pn = selection.length === 1 ? selected : null; if (!pn) return false;
    const under = [pn, ...world.placed.filter((x) => x.path.startsWith(pn.path + "/"))].filter((x) => x.mats?.[0] === name && world.meshes.has(x.path));
    if (under.length !== 1) return false;
    const before = lastData.get(`material:${name}`) as Record<string, unknown> | undefined, def = defs[name] as unknown as Record<string, unknown> | undefined;
    if (!before || !def) return false;
    const rgb = (c: unknown, d: number) => ((c as number[] | undefined) ?? [d, d, d]).slice(0, 3);
    const tries: [KeyProp, number[], number[], string][] = [
      ["color", rgb(before.color, 1), rgb(def.color, 1), "color"], ["emission", rgb(before.emissive, 0), rgb(def.emissive, 0), "emissive"],
      ["alpha", [(before.alpha as number | undefined) ?? 1], [(def.alpha as number | undefined) ?? 1], "alpha"],
    ];
    let keyed = false;
    for (const [prop, b, a, field] of tries) {
      if (JSON.stringify(b) === JSON.stringify(a)) continue;
      if (!animWin.recordValue(under[0].path, prop, b, a, live)) return false; // Record off (or not this object): an edit of the material
      keyed = true;
      if (before[field] === undefined) delete def[field]; else def[field] = structuredClone(before[field]);
    }
    if (!keyed) return false;
    return JSON.stringify(def) === JSON.stringify(before); // anything else changed too: that part edits the material
  };
  /** Unity's Sprite Renderer: a sprite's Order in Layer (a higher one draws on top of a lower one, whatever the distance;
   * Tyler, 2026-11-25: "sprite phải có thêm order sorting để nhận diện được layer nào nằm trên"), on its own node and the
   * World's copy, drawn in its new place at once; 0, Unity's default, is not written */
  /** a prefab's part whose Sprite Renderer or Text the Inspector changes as the instance's own (Unity's property
   * overrides): selected for itself inside an instance in the scene, not a bone */
  const lookOverride = (pn: PlacedNode) => !pn.source && !!pn.prefabNode && !!pn.partKey && !pn.bone && !!instanceOf2(pn);
  /** those keys written on such a part: each one its override where it differs from the prefab (taken away: null), and on
   * the World's copy, which draws it */
  const writePartKeys = (pn: PlacedNode, vals: Record<string, unknown>, keys: readonly string[]) => {
    const base = pn.prefabNode as unknown as Record<string, unknown>, node = pn as unknown as Record<string, unknown>;
    for (const k of keys) {
      const v = vals[k];
      setOverride(pn, k, v === undefined ? (base[k] !== undefined ? null : undefined) : structuredClone(v));
      if (v === undefined) delete node[k]; else node[k] = structuredClone(v);
    }
  };
  const setOrderPath = (path: string, order: number | undefined) => {
    const pn = world.byPath.get(path); if (!pn) return;
    if (!pn.source) { if (!lookOverride(pn)) return; writePartKeys(pn, { order: order || undefined }, ["order"]); world.spriteOrder(path); structural = true; return; }
    if (order) { pn.source.order = order; pn.order = order; } else { delete pn.source.order; delete pn.order; }
    world.spriteOrder(path); structural = true;
  };
  const spritesChosen = () => selection.filter((x) => x.sprite);
  /** what a Sprite Renderer holds on its node (the layout's keys): its image, rect, pivot, tint, flips, draw mode, size,
   * border, sorting layer, and whether it is drawn (its header's box); the Order in Layer has its own steps ("order:") */
  const SPRITE_KEYS = ["sprite", "spriteRect", "pivot", "color", "flipX", "flipY", "drawMode", "spriteSize", "uiImage", "spriteBorder", "sortingLayer", "rendererOff", "maskInteraction", "spriteMask", "flipbook"] as const;
  type SpriteLook = Partial<Pick<LayoutNode, (typeof SPRITE_KEYS)[number]>>;
  const lookOf = (n: LayoutNode): SpriteLook => { const l: Record<string, unknown> = {}; for (const k of SPRITE_KEYS) if (n[k] !== undefined) l[k] = structuredClone(n[k]); return l as SpriteLook; };
  const setSpritePath = (path: string, l: SpriteLook) => {
    const pn = world.byPath.get(path); if (!pn) return;
    // (a UI Image added, taken away or changed: its Canvas's Images in their hierarchy order again)
    const images = !!l.uiImage || !!(pn.source ?? pn).uiImage;
    if (!pn.source) { if (!lookOverride(pn)) return; writePartKeys(pn, l as Record<string, unknown>, SPRITE_KEYS); world.replaceSprite(path); if (images) world.spriteOrders(); structural = true; return; }
    // each key written in its place (a key kept keeps its place in the file: an undo gives back the very text)
    for (const n of [pn.source, pn] as LayoutNode[]) for (const k of SPRITE_KEYS) { if (l[k] === undefined) delete n[k]; else (n as unknown as Record<string, unknown>)[k] = structuredClone(l[k]); }
    world.replaceSprite(path); if (images) world.spriteOrders(); structural = true;
  };
  /** the selected sprites changed by one edit of the Sprite Renderer: drawn at once; `live` (a field being typed or a
   * colour dragged) keeps each one's look before the first change, and the edit is one undo step when it ends */
  const editSprites = (change: (l: SpriteLook) => SpriteLook, live: boolean, what: string, list = spritesChosen()) => {
    for (const x of list.filter((y) => y.source || lookOverride(y))) {
      if (!spriteTyping.has(x.path)) spriteTyping.set(x.path, lookOf(x.source ?? x));
      setSpritePath(x.path, change(lookOf(x.source ?? x)));
    }
    if (!live) { settleSprite(what); showSprite(); }
  };
  const settleSprite = (what = "Sprite Renderer changed") => {
    const steps = [...spriteTyping].flatMap(([path, before]) => { const pn = world.byPath.get(path), after = pn ? lookOf(pn.source ?? pn) : null; return !after || JSON.stringify(before) === JSON.stringify(after) ? [] : [{ data: "sprite:" + path, before, after }]; });
    spriteTyping.clear();
    if (!steps.length) { layoutBack(); return; }
    undo.push(steps.length === 1 ? steps[0] : { many: steps }); redo.length = 0;
    panels?.status(`${steps.length === 1 ? steps[0].data.split("/").pop() : `${steps.length} sprites`}: ${what}, not saved`);
  };
  const cancelSprite = () => { for (const [path, before] of spriteTyping) setSpritePath(path, before); spriteTyping.clear(); layoutBack(); showSprite(); };
  /** a sprite's size as drawn now (world units): its Draw Mode's size, else its image's at its pixels per unit */
  const spriteSizeOf = (l: SpriteLook & { ppu?: number }) => { const r = l.spriteRect ?? [0, 0, 100, 100], ppu = l.ppu ?? 100; return (l.uiImage || (l.drawMode && l.drawMode !== "simple")) && l.spriteSize ? [...l.spriteSize] : [r[2] / ppu, r[3] / ppu]; };
  /** Unity's Sprite field: every selected sprite drawn with another image (Tyler, 2026-11-25: "sprite không có chỗ thay hình
   * ảnh"), each as tall as it was and as wide as the new image's shape, its pivot at the same share of it; one undo step */
  const setImageSelected = async (name: string) => {
    if (!spritesChosen().some((x) => (x.source || lookOverride(x)) && x.sprite !== name)) return;
    const [iw, ih] = await world.imageSize(name), aspect = iw / ih;
    editSprites((l) => {
      if (l.sprite === name) return l;
      const [rx, ry, rw, rh] = l.spriteRect ?? [0, 0, 100, 100], w = rh * aspect, pv = l.pivot;
      // a UI Image keeps its Rect Transform's size and pivot (Unity's Source Image changes the picture only)
      if (l.uiImage) return { ...l, sprite: name, spriteRect: [0, 0, iw, ih], ...(pv ? { pivot: [(pv[0] / rw) * iw, (pv[1] / rh) * ih] as [number, number] } : {}) };
      return { ...l, sprite: name, spriteRect: [rx, ry, w, rh], ...(pv ? { pivot: [(pv[0] / rw) * w, pv[1]] as [number, number] } : {}) };
    }, false, `drawn with ${name}`);
  };
  /** Unity's Sorting Layers (layout.render.sortingLayers): "Default" and the project's own, first drawn first */
  const sortingLayers = () => layout.render.sortingLayers ?? ["Default"];
  const addSortingLayer = async () => {
    const name = (await askText("A new Sorting Layer (drawn on top of the ones before it):", "", "Add"))?.trim();
    if (!name) { showSprite(); return; }
    if (sortingLayers().includes(name)) { panels?.status(`the Sorting Layer ${name} is there already`); }
    else { layout.render.sortingLayers = [...sortingLayers(), name]; structural = true; world.spriteOrders(); }
    editSprites((l) => ({ ...l, sortingLayer: name }), false, `Sorting Layer ${name}`);
  };
  /** the typing of an Order in Layer made one undo step (each object's number before the first key → now) */
  const settleOrder = () => {
    const steps = [...orderTyping].flatMap(([path, before]) => { const pn = world.byPath.get(path), after = (pn?.source ?? pn)?.order; return (before ?? 0) === (after ?? 0) ? [] : [{ data: "order:" + path, before: before ?? null, after: after ?? null }]; });
    orderTyping.clear();
    if (!steps.length) { layoutBack(); return; } // typed and put back: nothing changed
    undo.push(steps.length === 1 ? steps[0] : { many: steps }); redo.length = 0;
    panels?.status(`${steps.length === 1 ? steps[0].data.slice(6).split("/").pop() : `${steps.length} sprites`}: Order in Layer ${steps[0].after ?? 0}, not saved`);
  };
  /** a typed Order in Layer on every selected sprite: drawn at each key (`live`), one undo step when the field is left */
  const setOrderSelected = (n: number, live: boolean) => {
    const list = spritesChosen().filter((x) => x.source || lookOverride(x));
    for (const x of list) { if (!orderTyping.has(x.path)) orderTyping.set(x.path, (x.source ?? x).order); setOrderPath(x.path, n); }
    if (!live) { settleOrder(); showSprite(); }
  };
  const cancelOrder = () => { for (const [path, before] of orderTyping) setOrderPath(path, before); orderTyping.clear(); layoutBack(); showSprite(); };
  /** Unity's Tags & Layers › Sorting Layers (editor/ask.ts): the layers reordered, renamed, removed or added, every sprite
   * on a renamed layer following it and one on a removed layer going to Default (Unity's way); one undo step ("sortlayers":
   * the list and every node's layer, the prefabs' too) */
  // the sprites' layers, the FX objects' particles and the Sprite Masks' Custom Range (editor/sortinglayers.ts: the review
  // of 2026-11-26, a rename left the particles and the ranges on the old name)
  const eachLayered = (f: (n: LayoutNode, key: string) => void) => { for (const n of layout.nodes) f(n, n.path); for (const [id, list] of Object.entries(layout.prefabs ?? {})) for (const n of list) f(n, `${id}\u0000${n.path}`); };
  const layersNow = (): LayersState => {
    const by: Record<string, string | null> = {}, fx: Record<string, string | null> = {}, masks: Record<string, [string | null, string | null]> = {};
    eachLayered((n, k) => {
      if (n.sprite || n.sortingLayer) by[k] = n.sortingLayer ?? null;
      if (isParticleDef(n.particles)) fx[k] = n.particles.renderer.sortingLayer ?? null;
      const rg = n.spriteMask?.range; if (rg) masks[k] = [rg.frontLayer ?? null, rg.backLayer ?? null];
    });
    return { layers: layout.render.sortingLayers ? [...layout.render.sortingLayers] : null, by, fx, masks };
  };
  const applyLayers = (st: LayersState) => {
    if (st.layers && !(st.layers.length === 1 && st.layers[0] === "Default")) layout.render.sortingLayers = [...st.layers]; else delete layout.render.sortingLayers;
    const fxMoved = new Set<LayoutNode>();
    eachLayered((n, k) => {
      if (k in st.by) { const v = st.by[k]; if (v) n.sortingLayer = v; else delete n.sortingLayer; }
      if (st.fx && k in st.fx && isParticleDef(n.particles)) {
        const v = st.fx[k], rd = n.particles.renderer;
        if ((rd.sortingLayer ?? null) !== v) { if (v) rd.sortingLayer = v; else delete rd.sortingLayer; fxMoved.add(n); }
      }
      const rg = n.spriteMask?.range;
      if (st.masks && k in st.masks && rg) { const [f, b] = st.masks[k]; if (f) rg.frontLayer = f; else delete rg.frontLayer; if (b) rg.backLayer = b; else delete rg.backLayer; }
    });
    // the World's copies of the nodes (an instance's part takes its prefab's); the FX objects whose particles moved are built
    // again in their new place and saved with the layout (their particles are the layout node's own object)
    for (const pn of world.placed) {
      const src = pn.source ?? pn.prefabSource; if (!src) continue;
      if (src.sortingLayer) pn.sortingLayer = src.sortingLayer; else delete pn.sortingLayer;
      if (fxMoved.has(src)) { ctx.fx?.rebuild(pn.path); changedFxObjects.add(pn.path); fxSnap.delete(pn.path); lastData.set("fx:" + pn.path, dataNow("fx:" + pn.path)); }
    }
    world.spriteOrders(); structural = true; layoutBack(); showSprite();
    if (fxMoved.size) panels?.refreshFx();
  };
  const editSortingLayers = async () => {
    const uses: Record<string, number> = {}; eachLayered((n) => { if (n.sprite) { const l = n.sortingLayer ?? "Default"; uses[l] = (uses[l] ?? 0) + 1; } });
    const r = await askSortingLayers(sortingLayers(), uses);
    if (!r) { showSprite(); return; }
    const before = layersNow(), after = layersAfter(before, r);
    if (JSON.stringify(before) === JSON.stringify(after)) { showSprite(); return; }
    applyLayers(after);
    undo.push({ data: "sortlayers", before, after }); redo.length = 0;
    panels?.status(`Sorting Layers: ${r.layers.join(", ")}, not saved`);
  };
  /** Unity's Add Component › Sprite Renderer (the built-in Square to start with) and › Sprite Mask; and their Remove */
  // Unity's TextMeshPro (the 3D Text component): its words, font, size, colour, alignment and box on its node (layout
  // `text`), drawn by the World at once; a typed field is drawn at each key and is one undo step when it is left
  // (Tyler, 2026-11-27: "price có thể để như text mesh pro giống trong Unity")
  const textTyping = new Map<string, TextDef | null>();
  const textsChosen = () => selection.filter((x) => (x.source ?? x).text);
  const setTextPath = (path: string, d: TextDef | null) => {
    const pn = world.byPath.get(path); if (!pn) return;
    if (!pn.source) { if (!lookOverride(pn)) return; writePartKeys(pn, { text: d ?? undefined }, ["text"]); world.replaceText(path); structural = true; return; }
    for (const n of [pn.source, pn] as LayoutNode[]) { if (d) n.text = structuredClone(d); else delete n.text; }
    world.replaceText(path); structural = true;
  };
  const settleText = (what: string) => {
    const steps = [...textTyping].flatMap(([path, before]) => { const pn = world.byPath.get(path), after = (pn?.source ?? pn)?.text ?? null; return JSON.stringify(before) === JSON.stringify(after) ? [] : [{ data: "text:" + path, before: before ? structuredClone(before) : null, after: after ? structuredClone(after) : null }]; });
    textTyping.clear();
    if (!steps.length) { layoutBack(); return; }
    undo.push(steps.length === 1 ? steps[0] : { many: steps }); redo.length = 0;
    panels?.status(`${steps.length === 1 ? steps[0].data.split("/").pop() : `${steps.length} texts`}: ${what}, not saved`);
  };
  const editTexts = (patch: Partial<TextDef>, live: boolean, what: string, list = textsChosen()) => {
    for (const x of list.filter((y) => y.source || lookOverride(y))) {
      const was = (x.source ?? x).text ?? null;
      if (!textTyping.has(x.path)) textTyping.set(x.path, was ? structuredClone(was) : null);
      const next = { ...(was ?? { value: "New Text", size: 0.5 }), ...patch } as TextDef & Record<string, unknown>;
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
      setTextPath(x.path, next);
    }
    if (!live) { settleText(what); showText(); }
  };
  const cancelText = () => { for (const [path, before] of textTyping) setTextPath(path, before); textTyping.clear(); layoutBack(); showText(); };
  const addText = (pn: PlacedNode) => editTexts({ value: "New Text", size: 0.5, color: [1, 1, 1, 1], align: "center" }, false, "Text added", [pn]);
  const removeTexts = () => { const list = textsChosen().filter((x) => x.source || lookOverride(x)); for (const x of list) { textTyping.set(x.path, structuredClone((x.source ?? x).text!)); setTextPath(x.path, null); } settleText("Text removed"); showText(); };
  function showText() {
    if (!panels) return;
    const list = textsChosen();
    if (!list.length || (selected && !(selected.source ?? selected).text)) { panels.showText(null); return; }
    const d = ((selected ? (selected.source ?? selected).text : undefined) ?? (list[0].source ?? list[0]).text)!;
    panels.showText({ def: d, count: list.length, why: list.every((x) => x.source || lookOverride(x)) ? null : "a prefab's part: its Text is the prefab's (Open Prefab)",
      fonts: project.allAssets().filter((a) => a.kind === "font").map((a) => a.name).sort(),
      onEdit: (patch, live, what) => editTexts(patch, live, what), onCancel: () => cancelText(), onRemove: () => removeTexts() });
  }
  /** GameObject › 3D Object › Text - TextMeshPro: an object of its own with a Text, where the view looks (under the one
   * the hierarchy's menu was opened on), placed live as Create Empty */
  const createText = async (under: string | null) => {
    if (refuse()) return;
    const pp = under ? world.byPath.get(under) : null;
    if (under && !pp?.source) { panels?.status(`not made: ${under.split("/").pop()} is part of a prefab`); return; }
    flush();
    const parent = pp ? pp.source!.path : null, before = formatLayout(layout);
    const at = pp ? world.nodes.get(pp.path)!.getAbsolutePosition().clone() : view.pivot.clone();
    const path = addNode(layout, world, parent, "Text (TMP)", at, { text: { value: "New Text", size: 0.5, color: [1, 1, 1, 1], align: "center" } });
    if (placeLive([path], `new ${path.split("/").pop()}`, `made ${path.split("/").pop()}: type its words in the Inspector's Text`)) return;
    recordFile(before, formatLayout(layout), `new ${path.split("/").pop()}`);
    made(path, `made ${path.split("/").pop()}`);
    await save();
  };
  const addSpriteRenderer = (pn: PlacedNode) => editSprites((l) => ({ ...l, sprite: BUILTIN_SPRITE, spriteRect: [0, 0, 100, 100] }), false, "Sprite Renderer added", [pn]);
  const addSpriteMask = (pn: PlacedNode) => editSprites((l) => ({ ...l, spriteMask: { sprite: BUILTIN_SPRITE, rect: [0, 0, 100, 100], ppu: 100 } }), false, "Sprite Mask added", [pn]);
  const removeSpriteRenderer = () => editSprites((l) => ({ ...(l.spriteMask ? { spriteMask: l.spriteMask } : {}) }), false, spritesChosen().some((x) => (x.source ?? x).uiImage) ? "Image removed" : "Sprite Renderer removed");
  /** Unity's Add Component › Image (UI) on an object of a world-space Canvas: the built-in Square at a 1 × 1 Rect, Simple */
  const addImage = (pn: PlacedNode | PlacedNode[]) => editSprites((l) => ({ ...l, sprite: BUILTIN_SPRITE, spriteRect: [0, 0, 100, 100], uiImage: true, spriteSize: [1, 1] }), false, "Image added", Array.isArray(pn) ? pn : [pn]);
  const masksChosen = () => selection.filter((x) => x.spriteMask);
  const editMasks = (change: (m: NonNullable<LayoutNode["spriteMask"]>) => NonNullable<LayoutNode["spriteMask"]> | undefined, live: boolean, what: string) =>
    editSprites((l) => { const x = { ...l }, m = l.spriteMask ? change(structuredClone(l.spriteMask)) : undefined; if (m) x.spriteMask = m; else delete x.spriteMask; return x; }, live, what, masksChosen());
  /** the Sprite Mask's image: its shape at the image's own size, at the mask's pixels per unit */
  const setMaskImage = async (name: string) => {
    const [w, h] = await world.imageSize(name);
    editMasks((m) => ({ ...m, sprite: name, rect: [0, 0, w, h] }), false, `Sprite Mask shape ${name}`);
  };
  function showSpriteMask() {
    if (!panels) return;
    const list = masksChosen();
    if (!selected?.spriteMask || !list.length) { panels.showSpriteMask(null); return; }
    const ms = list.map((x) => ((x.source ?? x) as LayoutNode).spriteMask!), one = <T,>(f: (m: NonNullable<LayoutNode["spriteMask"]>) => T): T | null => { const v = ms.map(f); return new Set(v.map((x) => JSON.stringify(x))).size === 1 ? v[0] : null; };
    panels.showSpriteMask({ count: list.length, why: list.some((x) => !x.source) ? "a prefab's part: its Sprite Mask is the prefab's (Open Prefab)" : null,
      sprite: one((m) => m.sprite), cutoff: one((m) => m.cutoff ?? 0.2),
      rangeOn: one((m) => !!m.range), range: (((selected.source ?? selected) as LayoutNode).spriteMask?.range ?? null), layers: sortingLayers(),
      // Unity's Custom Range: turned on from Default's order −1 (out) to 0 (in): the Default sprites of order 0
      onRange: (on) => editMasks((m) => { const x = { ...m }; if (on) x.range = m.range ?? { front: 0, back: -1 }; else delete x.range; return x; }, false, on ? "Custom Range on" : "Custom Range off"),
      onRangeField: (k, v, live) => editMasks((m) => {
        const r: Record<string, unknown> = { ...(m.range ?? { front: 0, back: -1 }) };
        if (k === "frontLayer" || k === "backLayer") { if (v === "Default") delete r[k]; else r[k] = v; } else r[k] = Math.round(Number(v));
        return { ...m, range: r as unknown as NonNullable<NonNullable<LayoutNode["spriteMask"]>["range"]> };
      }, live, "Custom Range changed"),
      onImage: (n) => void setMaskImage(n),
      onCutoff: (v, live) => editMasks((m) => { const x = { ...m }; if (Math.abs(v - 0.2) < 1e-6) delete x.cutoff; else x.cutoff = Math.min(1, Math.max(0, v)); return x; }, live, "Alpha Cutoff changed"),
      onRemove: () => editMasks(() => undefined, false, "Sprite Mask removed"),
      onCancelEdit: cancelSprite });
  }
  function showSprite() {
    showSpriteMask();
    spriteEd?.refresh();
    if (!panels) return;
    const list = spritesChosen();
    if (!selected?.sprite || !list.length) { panels.showSprite(null); return; }
    const srcs = list.map((x) => (x.source ?? x) as LayoutNode);
    /** the selection's one value, or null when the sprites differ (Unity's mixed value) */
    const one = <T,>(f: (n: LayoutNode) => T): T | null => { const v = srcs.map(f), k = new Set(v.map((x) => JSON.stringify(x))); return k.size === 1 ? v[0] : null; };
    const first = (selected.source ?? selected) as LayoutNode;
    panels.showSprite({
      count: list.length, why: list.some((x) => !x.source && !lookOverride(x)) ? "a prefab's part: its Sprite Renderer is the prefab's (Open Prefab)" : null,
      uiImage: !!first.uiImage,
      sprite: one((n) => n.sprite!), color: one((n) => n.color ?? [1, 1, 1, 1]), flipX: one((n) => !!n.flipX), flipY: one((n) => !!n.flipY),
      drawMode: one((n) => n.drawMode === "sliced" || n.drawMode === "tiled" ? n.drawMode : "simple"), size: one((n) => spriteSizeOf(n)),
      border: one((n) => n.spriteBorder ?? [0, 0, 0, 0]), pixels: first.spriteRect ? [first.spriteRect[2], first.spriteRect[3]] : [100, 100],
      layer: one((n) => n.sortingLayer ?? "Default"), layers: sortingLayers(), order: one((n) => n.order ?? 0), enabled: one((n) => !n.rendererOff),
      onImage: (n) => void setImageSelected(n),
      onEnabled: (on) => editSprites((l) => { const c = { ...l }; if (on) delete c.rendererOff; else c.rendererOff = true; return c; }, false, on ? "drawn again" : "not drawn (Sprite Renderer off)"),
      onColor: (c, live) => editSprites((l) => { const x = { ...l }; if (c.every((v) => v === 1)) delete x.color; else x.color = c as [number, number, number, number]; return x; }, live, "Color changed"),
      onFlip: (axis, on) => editSprites((l) => { const x = { ...l }, k = axis === "x" ? "flipX" : "flipY"; if (on) x[k] = true; else delete x[k]; return x; }, false, `Flip ${axis.toUpperCase()} ${on ? "on" : "off"}`),
      onDrawMode: (m) => editSprites((l) => {
        const x = { ...l };
        if (m === "simple") { delete x.drawMode; if (!x.uiImage) delete x.spriteSize; return x; } // (a UI Image keeps its Rect's size)
        // Sliced or Tiled: drawn at a size of its own, the size it had as Simple to start with (Unity's way)
        x.spriteSize = (x.spriteSize ?? spriteSizeOf({ ...l, ppu: first.ppu })) as [number, number]; x.drawMode = m; return x;
      }, false, `${first.uiImage ? "Image Type" : "Draw Mode"} ${m}`),
      onSize: (axis, v, live) => editSprites((l) => { const x = { ...l }, sz = (x.spriteSize ?? [1, 1]).slice() as [number, number]; sz[axis] = Math.max(0, v); x.spriteSize = sz; return x; }, live, "Size changed"),
      onBorder: (i, v, live) => editSprites((l) => { const x = { ...l }, b = (x.spriteBorder ?? [0, 0, 0, 0]).slice() as [number, number, number, number]; b[i] = Math.max(0, v); if (b.every((y) => y === 0)) delete x.spriteBorder; else x.spriteBorder = b; return x; }, live, "Border changed"),
      onLayer: (name) => editSprites((l) => { const x = { ...l }; if (name === "Default") delete x.sortingLayer; else x.sortingLayer = name; return x; }, false, `Sorting Layer ${name}`),
      onAddLayer: () => void addSortingLayer(),
      onEditLayers: () => void editSortingLayers(),
      // Unity's sprite animation from a sheet: its cells, frames and speed (the game plays it; here its first cell)
      flipbook: one((n) => (n.flipbook ? JSON.stringify(n.flipbook) : "")) ?? null,
      onFlipbook: (fb) => editSprites((l) => { const x = { ...l }; if (fb) x.flipbook = fb; else delete x.flipbook; return x; }, false, fb ? `flipbook ${fb.cols} × ${fb.rows} at ${fb.fps} fps` : "no flipbook"),
      maskInteraction: one((n) => n.maskInteraction ?? "none"),
      onMaskInteraction: (v) => editSprites((l) => { const x = { ...l }; if (v === "inside" || v === "outside") x.maskInteraction = v; else delete x.maskInteraction; return x; }, false, `Mask Interaction ${v === "inside" ? "Visible Inside Mask" : v === "outside" ? "Visible Outside Mask" : "None"}`),
      onRemove: () => removeSpriteRenderer(),
      onCancelEdit: cancelSprite,
      onSpriteEditor: () => spriteEd?.open(),
      onOrder: setOrderSelected, onCancel: cancelOrder });
  }
  // Unity's Sprite Editor (spriteeditor.ts): the first selected sprite's image, its pivot and border dragged or typed; by
  // default every object drawn with that image follows (Unity keeps them on the sprite), each at its own size
  const spriteOf = () => spritesChosen().find((x) => x.source && x.sprite) ?? null;
  const spriteUsers = (image: string) => world.placed.filter((x) => x.source && x.source.sprite === image);
  // (a var: showSprite above is a function declaration, called before this line runs at the start)
  var spriteEd: ReturnType<typeof spriteEditor> | undefined = spriteEditor({
    current: () => {
      const x = spriteOf(); if (!x) return null;
      const l = x.source!, image = l.sprite!, r = l.spriteRect ?? [0, 0, 100, 100];
      return { image, url: (ctx.spriteUrls ?? ctx.textureUrls)?.[image] ?? null, w: r[2], h: r[3], pivot: [...(l.pivot ?? [r[2] / 2, r[3] / 2])] as [number, number],
        border: [...(l.spriteBorder ?? [0, 0, 0, 0])] as [number, number, number, number], drawMode: l.drawMode ?? "simple",
        users: spriteUsers(image).length, selected: spritesChosen().filter((y) => y.source?.sprite === image).length };
    },
    edit: (c, live, all) => {
      const x = spriteOf(); if (!x) return;
      const image = x.source!.sprite!, list = all ? spriteUsers(image) : spritesChosen().filter((y) => y.source?.sprite === image);
      editSprites((l) => {
        const r = l.spriteRect ?? [0, 0, 100, 100], o = { ...l };
        if (c.pivot) { if (Math.abs(c.pivot[0] - 0.5) < 1e-6 && Math.abs(c.pivot[1] - 0.5) < 1e-6) delete o.pivot; else o.pivot = [c.pivot[0] * r[2], c.pivot[1] * r[3]]; }
        if (c.border) { const b = [c.border[0] * r[2], c.border[1] * r[3], c.border[2] * r[2], c.border[3] * r[3]].map((v) => Math.round(v)) as [number, number, number, number]; if (b.every((v) => v === 0)) delete o.spriteBorder; else o.spriteBorder = b; }
        return o;
      }, live, c.pivot ? `Pivot changed in the Sprite Editor${list.length > 1 ? ` (${list.length} sprites drawn with ${image})` : ""}` : `Border changed in the Sprite Editor${list.length > 1 ? ` (${list.length} sprites drawn with ${image})` : ""}`, list);
    },
    cancel: () => cancelSprite(),
  });
  /** Unity's GameObject › 2D Object › Sprite and an image dropped in the Scene view or on a Hierarchy row: a new object
   * with a Sprite Renderer drawing the image (the built-in Square without one) at its own size, 100 pixels a unit, upright
   * facing the camera as Unity makes it, standing on the surface at the drop point, the view's centre or under a row */
  const createSprite = async (image: string | null, at: { x: number; y: number } | null, under: string | null, mask = false) => {
    if (refuse()) return;
    const pp = under ? world.byPath.get(under) : null;
    if (under && !pp?.source) { panels?.status(`not placed: ${under.split("/").pop()} is part of a prefab`); return; }
    if (pp && ambiguous(layout, pp.source!)) { panels?.status(`not placed: ${short(pp)} has a sibling with the same name`); return; }
    flush();
    const name = image ?? BUILTIN_SPRITE, [pw, ph] = await world.imageSize(name);
    let where = pp ? world.nodes.get(pp.path)!.getAbsolutePosition().clone() : view.pivot.clone();
    if (at) where = dropPoint(at) ?? where;
    else if (!pp) where.y = groundUnder(where);
    if (!pp) where.y += ph / 100 / 2; // its pivot (the middle) half its height up: it stands on the surface
    const before = formatLayout(layout);
    // GameObject › 2D Object › Sprite Mask: an object with a Sprite Mask of the Square, nothing drawn
    const path = addNode(layout, world, pp ? pp.source!.path : null, mask ? "Sprite Mask" : image ?? "Square", where, mask ? { spriteMask: { sprite: name, rect: [0, 0, pw, ph], ppu: 100 } } : { sprite: name, spriteRect: [0, 0, pw, ph], ppu: 100 });
    const what = mask ? "the Sprite Mask" : `the sprite ${name}`;
    if (placeLive([path], `place ${what}`, `placed ${what}${pp ? ` under ${short(pp)}` : ""}`)) return;
    recordFile(before, formatLayout(layout), `place ${what}`);
    made(path, `placed ${what}`);
    await save();
  };
  /** Unity's Tag: on the object's own node (a prefab's part has none of its own here), the World's copy too */
  const setTagPath = (path: string, tag: string | null) => {
    const pn = world.byPath.get(path); if (!pn?.source) return;
    if (tag) { pn.source.tag = tag; pn.tag = tag; } else { delete pn.source.tag; delete pn.tag; }
    structural = true; panels?.refreshTree();
  };
  /** the Inspector's Tag row for the selection: its tag (mixed), its layer, why it cannot change */
  const showTag = () => {
    if (!selection.length || !selected) { panels?.showTag(undefined, null, false, null); return; }
    const tags = new Set(selection.map((x) => (x.source ?? x).tag ?? null)), one = selection.length === 1 ? (selected.source ?? selected).tag ?? null : [...tags][0];
    const off = selection.some((x) => !x.source) ? "a prefab's part: its tag is the prefab's (Open Prefab)" : null;
    const lay = new Set(selection.map(layerOfNode));
    panels?.showTag(one, layerOfNode(selected), tags.size > 1, off, lay.size > 1);
    const st = new Set(selection.map((x) => !!(x.source ?? x).static));
    panels?.showStatic(selection.length === 1 ? !!(selected.source ?? selected).static : [...st][0], st.size > 1, selection.some((x) => !x.source) ? "a prefab's part: open the prefab" : null);
  };
  // ---- Unity's Generate Lighting (Lighting tab): the static objects baked (editor/lightbake.ts), the picture and its data
  // written to assets/lightmaps/<the open scene>/ at once, laid on the scene here; the scene names its folder (saved with it)
  const bakeUi = (() => {
    const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", css = "") => { const e = document.createElement(tag); e.textContent = text; if (css) e.style.cssText = css; return e; };
    const box = mk("div", "", "display:grid;gap:6px;margin-top:8px"); box.className = "ed-bake";
    const row = mk("div", "", "display:flex;gap:6px;align-items:center;flex-wrap:wrap");
    const gen = mk("button", "Generate Lighting"); gen.dataset.act = "bake"; gen.className = "primary";
    gen.title = "Unity's Generate Lighting: the objects ticked Static baked into the lightmap (their shadows and occlusion), the Light Probe Groups' probes too; written to assets/lightmaps/<scene> at once";
    const clear = mk("button", "Clear Baked Data"); clear.dataset.act = "bake-clear"; clear.title = "the scene's lightmap and probes taken away (their files to the backups)";
    const stopB = mk("button", "Cancel"); stopB.style.display = "none";
    const bar = mk("progress") as HTMLProgressElement; bar.max = 1; bar.value = 0; bar.style.cssText = "width:100%;display:none";
    const info = mk("div", "", "color:#8a96a3;font-size:11px;white-space:pre-line"); info.dataset.part = "bake-info";
    const msg = mk("div", "", "font-size:11px;white-space:pre-line"); msg.dataset.part = "bake-msg";
    row.append(gen, clear, stopB); box.append(row, bar, info, msg);
    let busy = false, stop = false;
    const statics = () => world.placed.filter((n) => (n.source ?? n).static && n.activeInHierarchy && n.mesh && !n.skinned && !n.rendererOff);
    const probeGroups = () => world.placed.flatMap((n) => (n.source?.components ?? n.components ?? []).filter((c) => (c as { type?: string }).type === "LightProbeGroup").map((c) => ({ path: n.path, def: c as unknown as Record<string, unknown> })));
    const kb = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} MB` : `${Math.round(n / 1000)} KB`);
    const show = () => {
      const st = statics(), lm = ctx.lightmaps, d = lm?.data, set = { ...LIGHTMAP_DEFAULTS, ...layout.render.lightmapping };
      const toon = st.filter((n) => ctx.materials.isToon(n.mats?.[0] ?? "") && ((n.source ?? n).lightmapScale ?? 1) > 0).length;
      const probes = probeGroups().reduce((a, g) => a + probeGroupPoints(world.nodes.get(g.path), g.def).length, 0);
      const lines = [`${st.length} Static object${st.length === 1 ? "" : "s"} (${toon} toon: a lightmap each; the others cast only), ${probes} Light Probe${probes === 1 ? "" : "s"}`];
      if (d?.baked) lines.push(`Baked: ${set.data ?? "?"} · ${d.size[0]} px${d.baked.bytes ? ` (${kb(d.baked.bytes)})` : ""} · ${d.baked.texels} texels/unit · ${Object.keys(d.objects).length} objects · ${d.probes?.length ?? 0} probes · ${(d.baked.ms / 1000).toFixed(1)} s · ${new Date(d.baked.at).toLocaleString()}`);
      else lines.push("Not baked yet.");
      if (lm?.stale.size) lines.push(`⚠ ${lm.stale.size} object${lm.stale.size === 1 ? "" : "s"} moved or changed since the bake (no lightmap until Generate Lighting): ${[...lm.stale].slice(0, 4).map((p) => p.split("/").pop()).join(", ")}`);
      const px = d?.size[0] ?? set.maxSize;
      if (px > 256) lines.push(`⚠ ${d ? `The lightmap is ${px} px` : `Max Lightmap Size ${px}`}: over 256 (D-028) needs Will's OK.`);
      info.textContent = lines.join("\n");
      gen.disabled = busy || !st.length; clear.disabled = busy || !set.data;
      gen.title = !st.length ? "tick Static on the scenery first (Inspector, at the right of Active)" : gen.title;
    };
    const run = async () => {
      if (busy) return;
      if (onHold()) { msg.textContent = "not now: the AI is working, wait for its turn to end"; return; }
      busy = true; stop = false; bar.style.display = ""; stopB.style.display = ""; gen.disabled = true; clear.disabled = true; msg.textContent = "";
      try {
        // each Static object its own mesh (one ticked since the editor opened is still an instance of a shared one)
        const objs = [];
        for (const n of statics()) {
          let m = world.meshes.get(n.path);
          const src = (m as unknown as { sourceMesh?: { name: string } } | undefined)?.sourceMesh;
          if (m && src && !src.name.includes(`|own:${n.path}`)) { world.swapMesh(n.path, n.mesh!, n.fbx, n.mats); m = world.meshes.get(n.path); }
          if (m && m.isEnabled()) objs.push({ path: n.path, mesh: m, lit: ctx.materials.isToon(n.mats?.[0] ?? ""), scale: (n.source ?? n).lightmapScale });
        }
        const set0 = { ...LIGHTMAP_DEFAULTS, ...layout.render.lightmapping };
        const probes = probeGroups().flatMap((g) => probeGroupPoints(world.nodes.get(g.path), g.def).map((v) => [v.x, v.y, v.z] as [number, number, number]));
        const r = await bakeLighting({ objects: objs, sunDir: ctx.lighting.light.direction.clone(), settings: { ...layout.render.lightmapping }, probes,
          progress: (f, what) => { bar.value = f; msg.textContent = `${what}… ${Math.round(f * 100)} %`; }, cancelled: () => stop });
        const cv = document.createElement("canvas"); cv.width = r.size[0]; cv.height = r.size[1];
        cv.getContext("2d")!.putImageData(new ImageData(r.pixels as Uint8ClampedArray<ArrayBuffer>, r.size[0], r.size[1]), 0, 0);
        const url = cv.toDataURL("image/png");
        // the picture's bytes, as the playable carries it (shown in the Lighting tab: a larger Max Lightmap Size costs them)
        const b64 = url.length - url.indexOf(",") - 1;
        if (r.data.baked) r.data.baked.bytes = Math.round((b64 * 3) / 4) - (url.endsWith("==") ? 2 : url.endsWith("=") ? 1 : 0);
        // (the open scene's name, as Unity's folder; a scene not saved yet keeps the folder it already names)
        const folder = (project.openScene() ?? layout.render.lightmapping?.data ?? "Scene").replace(/[^A-Za-z0-9_ .()-]/g, "_").slice(0, 64) || "Scene";
        const res = await fetch("/__edit/lightmap", { method: "POST", headers: editHeaders(), body: JSON.stringify({ folder, png: url.slice(url.indexOf(",") + 1), data: JSON.stringify(r.data, null, 1) }) });
        const j = await res.json().catch(() => ({ ok: false, error: `the server answered ${res.status}` })) as { ok: boolean; error?: string };
        if (!j.ok) throw new Error(j.error ?? "not written");
        ctx.applyLightmaps?.(r.data as LightingData, url);
        const lm = (layout.render.lightmapping ??= {});
        const named = lm.data !== folder;
        if (named) { lm.data = folder; recordData("lightmapping"); }
        msg.textContent = `Baked in ${(r.ms / 1000).toFixed(1)} s: ${Object.keys(r.data.objects).length} objects in a ${r.size[0]} px lightmap (${kb(r.data.baked?.bytes ?? 0)}) at ${r.texels.toFixed(2)} texels/unit${r.size[0] < Math.min(2048, set0.maxSize) ? ` (smaller than Max Lightmap Size ${set0.maxSize}: everything fits at Lightmap Resolution; raise that for more texels)` : ""}, ${r.data.probes?.length ?? 0} probes (${(r.rays / 1e6).toFixed(1)} M rays). Written to assets/lightmaps/${folder}/.${named ? " The scene now names it: Save keeps that." : ""}`;
        panels?.status(`lighting baked: assets/lightmaps/${folder}/ written${named ? ", the scene's reference not saved" : ""}`);
      } catch (e) {
        msg.textContent = String((e as Error).message) === "cancelled" ? "Cancelled: the lighting is as it was." : `Not baked: ${(e as Error).message}`;
      } finally { busy = false; bar.style.display = "none"; stopB.style.display = "none"; show(); showRenderer(); }
    };
    gen.onclick = () => void run();
    stopB.onclick = () => { stop = true; };
    clear.onclick = async () => {
      const folder = layout.render.lightmapping?.data; if (!folder || busy) return;
      if (onHold()) { msg.textContent = "not now: the AI is working, wait for its turn to end"; return; }
      const res = await fetch("/__edit/lightmap", { method: "POST", headers: editHeaders(), body: JSON.stringify({ folder, remove: true }) });
      const j = await res.json().catch(() => ({ ok: false })) as { ok: boolean; error?: string };
      if (!j.ok) { msg.textContent = `Not cleared: ${j.error ?? res.status}`; return; }
      ctx.applyLightmaps?.(null, null); showRenderer();
      delete layout.render.lightmapping!.data; recordData("lightmapping");
      msg.textContent = `Cleared: assets/lightmaps/${folder}/ moved to the backups. Save keeps the scene without it.`;
      show();
    };
    setTimeout(show, 0);
    // (kept current while it is shown: a Light Probe Group added, an object moved since the bake, an undo)
    setInterval(() => { if (!busy && box.offsetParent) show(); }, 1000);
    return { box, show, run };
  })();
  /** Unity's Static (Contribute GI) on the object's own node and the World's copy (scene/lightmap.ts) */
  const setStaticPath = (path: string, on: boolean) => {
    const pn = world.byPath.get(path); if (!pn?.source) return;
    if (on) { pn.source.static = true; pn.static = true; } else { delete pn.source.static; delete pn.static; }
    structural = true;
  };
  /** Unity's Cast Shadows on the object's own node and the World's copy, its meshes in or out of the shadow map at once */
  const setCastPath = (path: string, on: boolean) => {
    const pn = world.byPath.get(path); if (!pn?.source) return;
    if (on) { delete pn.source.noCast; delete pn.noCast; } else { pn.source.noCast = true; pn.noCast = true; }
    world.setCasting(path, on);
    structural = true;
  };
  /** Unity's Scale In Lightmap on the object's own node (1: none written) */
  const setLmScalePath = (path: string, v: number) => {
    const pn = world.byPath.get(path); if (!pn?.source) return;
    if (v === 1) delete pn.source.lightmapScale; else pn.source.lightmapScale = v;
    structural = true;
  };
  /** the Static box: every selected object takes it, its children too when asked (Unity's "Enable static flags for children?") */
  const setStaticSelected = async (on: boolean) => {
    const mine = selection.filter((x) => x.source);
    if (!mine.length) { showTag(); return; }
    const kidsOf = (x: PlacedNode) => world.placed.filter((c) => c.source && c.path.startsWith(x.path + "/"));
    let list = mine;
    if (mine.some((x) => kidsOf(x).some((c) => !!c.source!.static !== on))) {
      const c = await askChoice(`${on ? "Enable" : "Disable"} static flags for all the child objects as well?`, [
        { label: "Yes, change children", hint: "every object under it", value: "all" as const },
        { label: "No, this object only", hint: "the children keep theirs", value: "one" as const },
      ]);
      if (!c) { showTag(); return; }
      if (c === "all") { const seen = new Set<string>(); list = [...mine, ...mine.flatMap(kidsOf)].filter((x) => !seen.has(x.path) && seen.add(x.path)); }
    }
    list = list.filter((x) => !!x.source!.static !== on);
    if (!list.length) { showTag(); return; }
    const steps = list.map((x) => ({ data: "static:" + x.path, before: !!x.source!.static, after: on }));
    undo.push(steps.length === 1 ? steps[0] : { many: steps }); redo.length = 0;
    for (const x of list) setStaticPath(x.path, on);
    showTag(); showRenderer(); bakeUi.show();
    panels?.status(`${list.length === 1 ? list[0].path.split("/").pop() : `${list.length} objects`} ${on ? "Static" : "not Static"}, not saved: Generate Lighting (Lighting tab) bakes ${on ? "it" : "without it"}`);
  };
  /** an object's layer: its own node's (the layout's), else the World's copy (a prefab's part) */
  const layerOfNode = (x: PlacedNode) => (x.source ?? x).layer ?? x.layer ?? 0;
  /** Unity's Layer: on the object's own node and the World's copy; the Layers menu's lists made again */
  const setLayerPath = (path: string, n: number) => {
    const pn = world.byPath.get(path); if (!pn?.source) return;
    if (n) pn.source.layer = n; else delete pn.source.layer;
    pn.layer = n;
    // (found 2026-12-12: a Box Collider kept the layer its object had when it was added: boards put on the Wall layer
    // did not block) its colliders are on its layer, as Unity's are on their GameObject's
    for (const z of layout.zones) if (z.path === path) z.layer = n;
    // the meshes drawn for it carry the layer too (the World's own groups and the UI layer's draw order follow on a reload)
    world.nodes.get(path)?.getChildMeshes(false).forEach((m) => { if (m.metadata?.path === path) m.metadata.layer = n; });
    structural = true; dropLayerList();
  };
  /** the Layer put on every selected object; with children on another layer, asked first, as Unity: "Do you want to set
   * the layer for all child objects as well?" (one undo step either way) */
  const setLayerSelected = async (n: number) => {
    const mine = selection.filter((x) => x.source);
    if (!mine.length) { showTag(); return; }
    const kidsOf = (x: PlacedNode) => world.placed.filter((c) => c.source && c.path.startsWith(x.path + "/"));
    const differ = mine.some((x) => kidsOf(x).some((c) => layerOfNode(c) !== n));
    let list = mine;
    if (differ) {
      const name = (layerLabel(n) || `Layer ${n}`);
      const c = await askChoice(`Change the layer of the children too? ${mine.length === 1 ? mine[0].path.split("/").pop() : `The ${mine.length} objects`} ${mine.length === 1 ? "has" : "have"} children on other layers.`, [
        { label: "Yes, change children", hint: `every child on ${n}: ${name}`, value: "all" as const },
        { label: "No, this object only", hint: "the children keep their layers", value: "one" as const },
      ]);
      if (!c) { showTag(); return; }
      if (c === "all") { const seen = new Set<string>(); list = [...mine, ...mine.flatMap(kidsOf)].filter((x) => !seen.has(x.path) && seen.add(x.path)); }
    }
    list = list.filter((x) => layerOfNode(x) !== n);
    if (!list.length) { showTag(); return; }
    const steps = list.map((x) => ({ data: "layer:" + x.path, before: layerOfNode(x), after: n }));
    undo.push(steps.length === 1 ? steps[0] : { many: steps }); redo.length = 0;
    for (const x of list) setLayerPath(x.path, n);
    showTag(); panels?.status(`${list.length === 1 ? list[0].path.split("/").pop() : `${list.length} objects`} on layer ${n}${layerLabel(n) ? ` (${layerLabel(n)})` : ""}, not saved`);
  };
  /** the Tag put on every selected object (one undo step) */
  const setTagSelected = (tag: string | null) => {
    const list = selection.filter((x) => x.source && ((x.source.tag ?? null) !== tag));
    if (!list.length) { showTag(); return; }
    const steps = list.map((x) => ({ data: "tag:" + x.path, before: x.source!.tag ?? null, after: tag }));
    undo.push(steps.length === 1 ? steps[0] : { many: steps }); redo.length = 0;
    for (const x of list) setTagPath(x.path, tag);
    showTag(); panels?.status(`${list.length === 1 ? list[0].path.split("/").pop() : `${list.length} objects`} tagged ${tag ?? "Untagged"}, not saved`);
  };
  /** the tags to choose from: Unity's usual ones and every tag the scene uses */
  const tagsInUse = () => [...new Set(["Player", "MainCamera", "Finish", ...world.placed.map((n) => n.source?.tag ?? n.tag).filter((t): t is string => !!t)])].sort((a, b) => a.localeCompare(b));
  /** the Active box: every selected object takes it (one undo step) */
  const setActiveSelected = (on: boolean) => {
    // Record on in the Animation window: the object's Active keyed at the playhead, its saved default left as it is
    if (selection.length === 1 && selected) {
      const n = world.nodes.get(selected.path);
      if (n && animWin.recordValue(selected.path, "active", [n.isEnabled(false) ? 1 : 0], [on ? 1 : 0])) { panels?.showActive((selected.source ?? selected).active !== false, gameDriven(selected), mixedActive()); return; }
    }
    const list = selection.filter((x) => (x.source || x.prefabNode) && ((x.source ?? x).active !== false) !== on);
    if (!list.length) return;
    const steps = list.map((x) => ({ data: "active:" + x.path, before: !on, after: on }));
    undo.push(steps.length === 1 ? steps[0] : { many: steps }); redo.length = 0;
    for (const x of list) setActivePath(x.path, on);
    if (list.length > 1) panels?.status(`${list.length} objects ${on ? "active" : "inactive"} by default, not saved`);
  };

  // preview eye: show an inactive object (and its inactive parents) in the edit view only; nothing is saved
  // a preview: an inactive object turned on in the edit view only (its saved Active untouched, so the game still starts
  // it hidden): the object and its inactive parents, and with "inside" (Alt + the eye, Show Inactive Inside) every
  // inactive object under it too, as Unity's Alt + click on a visibility eye takes the children. Kept for the browser
  // tab across the reloads a save makes (Tyler: "tôi cần các node unlock hiện lên trên scene hết để có thể dễ dàng điều
  // chỉnh vị trí": the unlock pads and what they open, laid out while they all show)
  const previews = new Map<string, { inside: boolean; nodes: TransformNode[] }>();
  const previewed = new Set<string>(); // every object a preview turned on (its eye lit; an empty one gets a marker)
  let previewVersion = 0; // bumped at each change of the previews (the empty objects' plates follow)
  const PREVIEW_KEY = "pk-edit-previews";
  const keepPreviews = () => { try { sessionStorage.setItem(PREVIEW_KEY, JSON.stringify([...previews].map(([p, v]) => [p, v.inside]))); } catch { /* not kept */ } };
  const pathOfNode = (t: Node) => world.placed.find((pn) => world.nodes.get(pn.path) === t)?.path;
  const inactiveUnder = (path: string) => world.placed.filter((pn) => pn.path.startsWith(path + "/") && !pn.bone && world.nodes.get(pn.path) && !world.nodes.get(pn.path)!.isEnabled(false) && (pn.source ?? pn).active === false);
  const togglePreview = (path: string, inside = false, quiet = false) => {
    const shown = previews.get(path);
    const t0 = world.nodes.get(path);
    if (shown) { for (const n of shown.nodes) n.setEnabled(false); previews.delete(path); }
    // one object of a group shown (Show Inactive Inside): its eye hides that one alone
    else if (previewed.has(path) && t0) { t0.setEnabled(false); for (const v of previews.values()) v.nodes = v.nodes.filter((n) => n !== t0); }
    else {
      const nodes: TransformNode[] = [];
      for (let t: Node | null = world.nodes.get(path) ?? null; t; t = t.parent) if (t instanceof TransformNode && !t.isEnabled(false)) { t.setEnabled(true); nodes.push(t); }
      if (inside) for (const pn of inactiveUnder(path)) { const t = world.nodes.get(pn.path)!; t.setEnabled(true); nodes.push(t); }
      if (!nodes.length && !inside) return;
      previews.set(path, { inside, nodes });
      if (inside && !quiet) panels?.status(`${nodes.length} inactive objects under ${path.split("/").pop()} shown in the editor only; saved inactive, so the game still hides them; the eye hides them again`);
    }
    previewed.clear();
    for (const v of previews.values()) for (const t of v.nodes) { const p = pathOfNode(t); if (p) previewed.add(p); }
    for (const p of previews.keys()) previewed.add(p);
    previewVersion++; keepPreviews(); panels?.refreshTree();
  };
  // the Texts that show a component's field (FieldSpec.showsIn: a pad's Price) brought in step with it on opening: saved
  // apart, they could differ (a file edited by hand, a project's code that drew one), and the Inspector would show one
  // number and the view another; changed here like an edit (one undo step, so ⌘Z puts the Texts back), so Save writes it
  setTimeout(() => {
    const fixed: string[] = [], steps: { data: string; before: unknown; after: unknown }[] = [];
    for (const pn of world.placed) for (const sl of slotsOf(pn)) for (const f of specOf(sl.def.type)?.fields ?? []) {
      if (!f.showsIn) continue;
      const at = `${pn.path}/${f.showsIn}`, src = world.byPath.get(at)?.source, raw = (sl.def as Record<string, unknown>)[f.key];
      const v = raw === undefined || raw === null ? "" : String(raw);
      if (src?.text && src.text.value !== v) {
        const before = structuredClone(src.text), after = { ...structuredClone(src.text), value: v };
        setTextPath(at, after); steps.push({ data: "text:" + at, before, after }); fixed.push(at.split("/").slice(-2).join("/"));
      }
    }
    if (steps.length) { undo.push((steps.length === 1 ? steps[0] : { many: steps }) as (typeof undo)[number]); redo.length = 0; }
    if (fixed.length) panels?.status(`${fixed.join(", ")}: its Text now shows its ${fixed.length > 1 ? "fields" : "field"} again (they differed), not saved`);
  }, 0);
  // the previews of this tab before the reload (a save's), turned on again once the scene stands; a tab's first opening:
  // the project's own list (its start call's edit.showInactive), each with what is inside it; hidden by the eye, they
  // stay hidden in this tab
  try {
    const kept = sessionStorage.getItem(PREVIEW_KEY);
    const list: [string, boolean][] = kept !== null ? JSON.parse(kept) : (ctx.showInactive ?? []).map((p) => [p, true]);
    for (const [p, inside] of list) if (world.nodes.get(p)) togglePreview(p, inside, true);
    keepPreviews();
  } catch { /* none */ }

  // Unity's Layers menu (the Scene view toolbar's): each layer shown in the Scene view or hidden there, and pickable there or
  // locked (a click, a rectangle and a press go through its objects). View states only, kept in this browser: nothing
  // saved, the Game view and the play-test draw every layer. The names are the game's (its start call's layerNames) over
  // Unity's built-in ones.
  const LAYERS_KEY = "pk-edit-layers";
  const UNITY_LAYERS: Record<number, string> = { 0: "Default", 1: "TransparentFX", 2: "Ignore Raycast", 4: "Water", 5: "UI" };
  const layerLabel = (n: number) => ({ ...UNITY_LAYERS, ...(ctx.layerNames ?? {}) } as Record<number, string>)[n] ?? "";
  let layerHidden = new Set<number>(), layerLocked = new Set<number>();
  try { const s = JSON.parse(localStorage.getItem(LAYERS_KEY) ?? "null") as { hidden?: number[]; locked?: number[] } | null; if (s) { layerHidden = new Set(s.hidden ?? []); layerLocked = new Set(s.locked ?? []); } } catch { /* every layer shown */ }
  const keepLayers = () => { try { localStorage.setItem(LAYERS_KEY, JSON.stringify({ hidden: [...layerHidden], locked: [...layerLocked] })); } catch { /* this page only */ } };
  /** a mesh's layer: its object's (null: not an object of the scene, an editor helper) */
  const meshLayer = (m: AbstractMesh): number | null => { const pn = resolve(m); return pn ? (pn.source ?? pn).layer ?? pn.layer ?? 0 : null; };
  /** a click, a press or the rectangle passes through this mesh: its layer locked, or hidden in the Scene view */
  const layerBlocked = (m: AbstractMesh) => {
    if (!layerHidden.size && !layerLocked.size) return false;
    const L = meshLayer(m); return L !== null && (layerLocked.has(L) || (!view.game && layerHidden.has(L)));
  };
  // the hidden layers' meshes are let off the Scene camera's frame only (made invisible just before it draws and back just
  // after), so no mask or layer bit of the meshes changes: Isolate and the game's own masks stay as they are
  let dropLayerList = () => {};
  {
    const off: AbstractMesh[] = [];
    let list: AbstractMesh[] = [], seen = -1, key = "", meshesNow = 0;
    // made again when a mesh comes or goes, not when their count changes (2026-11-30 (review): a Text's words, a mesh
    // swapped or a sprite drawn again put one mesh in for one taken out, and the new one showed on a hidden layer)
    scene.onNewMeshAddedObservable.add(() => { meshesNow++; });
    scene.onMeshRemovedObservable.add(() => { meshesNow++; });
    scene.onBeforeCameraRenderObservable.add((cam) => {
      if (cam !== view.camera || view.game || !layerHidden.size) return;
      const k = [...layerHidden].sort().join(",");
      if (meshesNow !== seen || k !== key) { seen = meshesNow; key = k; list = scene.meshes.filter((m) => !m.name.startsWith("edit:") && layerHidden.has(meshLayer(m) ?? -1)); }
      for (const m of list) if (m.isVisible && !m.isDisposed()) { m.isVisible = false; off.push(m); }
    });
    scene.onAfterCameraRenderObservable.add(() => { for (const m of off) m.isVisible = true; off.length = 0; });
    // a layer changed: the list made again on the next frame
    dropLayerList = () => { seen = -1; };
  }
  /** the menu's rows: every layer an object of the scene is on, and every named one; how many objects each */
  const layerRows = () => {
    const count = new Map<number, number>();
    for (const pn of world.placed) { if (pn.bone) continue; const L = (pn.source ?? pn).layer ?? pn.layer ?? 0; count.set(L, (count.get(L) ?? 0) + 1); }
    const all = new Set<number>([...count.keys(), ...Object.keys({ ...UNITY_LAYERS, ...(ctx.layerNames ?? {}) }).map(Number), ...layerHidden, ...layerLocked]);
    return [...all].sort((a, b) => a - b).map((n) => ({ n, name: layerLabel(n), count: count.get(n) ?? 0, hidden: layerHidden.has(n), locked: layerLocked.has(n) }));
  };
  const setLayerShown = (n: number | "all" | "none", on: boolean) => {
    if (n === "all") layerHidden.clear(); else if (n === "none") for (const r of layerRows()) layerHidden.add(r.n);
    else if (on) layerHidden.delete(n); else layerHidden.add(n);
    keepLayers(); dropLayerList();
    panels?.status(n === "all" ? "every layer shown in the Scene view" : n === "none" ? "every layer hidden in the Scene view (the Game view still draws them)" : `layer ${n}${layerLabel(n) ? ` ${layerLabel(n)}` : ""} ${on ? "shown" : "hidden"} in the Scene view${on ? "" : " (the Game view and the play-test still draw it)"}`);
  };
  const setLayerLocked = (n: number, on: boolean) => {
    if (on) layerLocked.add(n); else layerLocked.delete(n);
    keepLayers();
    panels?.status(`layer ${n}${layerLabel(n) ? ` ${layerLabel(n)}` : ""} ${on ? "locked: a click in the Scene view goes through its objects (the hierarchy still selects them)" : "pickable again"}`);
  };

  // Isolate (Unity's Shift+H): the Scene view shows only the selection and what is under it. A view state and nothing
  // more — no edit, nothing saved, no undo step: the hidden meshes are put on a layer of their own, which the Scene
  // camera drops and the game camera keeps, so the Game view and the play-test still show the whole scene. New objects
  // made while it is on are hidden too (the mesh count is watched), and a reload leaves it off.
  const ISOLATE_LAYER = 0x08000000;
  let isolated: string[] = [], isolateMeshes = 0;
  const isolateWas = new Map<AbstractMesh, number>();
  const isolateOn = () => isolated.length > 0;
  const applyIsolate = () => {
    for (const [m, mask] of isolateWas) if (!m.isDisposed()) m.layerMask = mask;
    isolateWas.clear();
    if (!isolated.length) {
      // anything left on the isolate layer (a wireframe copy made while it was on) goes back to the usual one
      for (const m of scene.meshes) if (m.layerMask === ISOLATE_LAYER) m.layerMask = 0x0fffffff;
      view.camera.layerMask = 0xffffffff; isolateMeshes = 0; panels?.setIsolate(false); return;
    }
    const keep = new Set<string>();
    const walk = (pn: PlacedNode) => { keep.add(pn.path); for (const c of pn.children) walk(c); };
    for (const p of isolated) { const pn = world.byPath.get(p); if (pn) walk(pn); }
    for (const m of scene.meshes) {
      if (m.layerMask & HELPER_LAYER || m.name.startsWith("edit:")) continue; // the editor's own helpers stay
      const pn = resolve(m);
      if (pn && keep.has(pn.path)) continue;
      isolateWas.set(m, m.layerMask);
      m.layerMask = ISOLATE_LAYER;
    }
    view.camera.layerMask = 0xffffffff & ~ISOLATE_LAYER;
    isolateMeshes = scene.meshes.length;
    panels?.setIsolate(true);
  };
  // Prefab Mode (Unity's, Tyler: "double click vào prefab gốc thì ra 1 scene isolate cho prefab đó … 1 khi update lên
  // prefab đó thì tất cả prefab con trên scene sẽ được cập nhật theo"): the prefab open for editing stands alone in the
  // Scene view, with the toolbar saying which one and holding Apply and Cancel. The isolation is this mode's, so leaving
  // it gives the whole scene back (one the user turned on by hand is left alone).
  let isolateFromPrefab = false;
  const showPrefabMode = (frameIt = false) => {
    panels?.setPrefabMode(editingPrefab?.id ?? null, editingPrefab ? prefabUses(editingPrefab.id) : 0, editingPrefab ? keptOf(editingPrefab.id).count : 0);
    if (editingPrefab) {
      isolated = [editingPrefab.path]; isolateFromPrefab = true; applyIsolate();
      const n = world.nodes.get(editingPrefab.path);
      // the prefab's root selected: the handle and the Inspector are on what is open, not on an object the view no
      // longer shows (Tyler: "tôi đang chọn prefab vàng nhưng … lại chọn 1 khối khác")
      const root = editable(world.byPath.get(editingPrefab.path));
      if (root && !selection.some((x) => x.path === editingPrefab!.path || x.path.startsWith(editingPrefab!.path + "/"))) setSelection([root], root);
      if (frameIt && n) view.frame(n);
    } else if (isolateFromPrefab) { isolated = []; isolateFromPrefab = false; applyIsolate(); }
  };
  /** the prefab open for editing shown again: its root selected and framed (its tile opened once more) */
  const showOpenPrefab = () => { if (!editingPrefab) return; const root = editable(world.byPath.get(editingPrefab.path)); if (root) setSelection([root], root); const n = world.nodes.get(editingPrefab.path); if (n) view.frame(n); panels?.status(`${editingPrefab.id} is open: change what is under it, then Apply or Cancel in the toolbar`); };
  const toggleIsolate = () => {
    isolateFromPrefab = false;
    if (isolateOn()) { isolated = []; applyIsolate(); panels?.status("isolation off: the Scene view shows the whole scene again"); return; }
    if (!selection.length) { panels?.status("select an object first: ⇧H then shows only it in the Scene view"); return; }
    isolated = selection.map((x) => x.path);
    applyIsolate();
    const what = isolated.length === 1 ? isolated[0].split("/").pop() : `${isolated.length} objects`;
    panels?.status(`isolated ${what}: the Scene view shows only it and what is under it (the Game view and the play-test still show everything) · ⇧H to come back`);
  };
  // objects made, deleted or placed while it is on: hidden too
  window.setInterval(() => { if (isolateOn() && scene.meshes.length !== isolateMeshes) applyIsolate(); }, 600);

  // effects: play them where they belong while the game is paused (the project's fx systems need their update)
  if (ctx.fxUpdate) { const up = ctx.fxUpdate; scene.onBeforeRenderObservable.add(() => up(Math.min(0.05, scene.getEngine().getDeltaTime() / 1000))); }
  const at = (): Vector3 => (selected && world.nodes.get(selected.path)?.getAbsolutePosition().clone()) || view.pivot.clone();
  const effects = ctx.effects ?? [];
  // FX objects (layout nodes with `particles`, Unity's GameObjects with a Particle System): the one selected plays in the
  // view from its start with its effect (the topmost FX object above it and the FX objects under that), as Unity plays a
  // selected system's hierarchy; deselected, it stops (its particles finish). The Particle Effect panel drives it.
  let previewing: string | null = null, previewSpeed = 1;
  const fxRoot = (path: string) => { let r = path, k = world.placed.length; for (let p = world.byPath.get(path)?.parent ?? null; p && k-- > 0; p = world.byPath.get(p)?.parent ?? null) if (particlesOf(p)) r = p; return r; };
  // the Particle Effect panel's Resimulate (an edit replays the effect to where it was) and Simulate Layers (Everything:
  // every effect plays in the Scene view, a one-shot again when it ends; Nothing: the selected one only). The edit mode's
  // own, saved nowhere
  let resimulate = true, simulateAll = false;
  const fxRoots = () => (ctx.fx?.objectPaths ?? []).filter((p) => fxRoot(p) === p);
  window.setInterval(() => {
    if (!simulateAll || !ctx.fx || view.game) return;
    for (const r of fxRoots()) if (!ctx.fx.started(r)) { ctx.fx.restart(r); ctx.fx.playback(r, false, previewSpeed); }
  }, 500);
  function previewFx(pn: PlacedNode | null) {
    const root = pn && particlesOf(pn.path) ? fxRoot(pn.path) : null;
    if (previewing && previewing !== root && !simulateAll) ctx.fx?.stop(previewing);
    if (previewing === root || !ctx.fx) return;
    previewing = root;
    if (root) { ctx.fx.restart(root); ctx.fx.playback(root, false, previewSpeed); }
  }
  fxOverlay({
    current: () => (view.game ? null : previewing),
    stats: (path) => { const s = ctx.fx!.stats(path); return { time: s.time, alive: ctx.fx!.aliveIn(path), playing: ctx.fx!.started(path), paused: !!ctx.fx!.system(path) && ctx.fx!.system(path)!.updateSpeed === 0 }; },
    pause: (path, paused) => ctx.fx?.playback(path, paused, previewSpeed),
    restart: (path) => { ctx.fx?.restart(path); ctx.fx?.playback(path, false, previewSpeed); },
    stop: (path) => ctx.fx?.stop(path),
    seek: (path, t) => ctx.fx?.seek(path, t, previewSpeed),
    speed: (v) => { previewSpeed = v; if (previewing) ctx.fx?.playback(previewing, ctx.fx.system(previewing)?.updateSpeed === 0, v); },
    resimulate: () => resimulate, setResimulate: (on) => { resimulate = on; },
    simulateAll: () => simulateAll,
    setSimulateAll: (on) => {
      simulateAll = on;
      if (!on) for (const r of fxRoots()) if (r !== previewing) ctx.fx?.stop(r);
      panels?.status(on ? "Simulate Layers: Everything: every effect plays in the Scene view" : "Simulate Layers: Nothing: only the selected effect plays");
    },
  });
  // ---- Problems (problems.ts): every reference that points at nothing, a row each, its object or material a click away.
  // A prefab's part is told once (at its first instance, "in the prefab …"): every instance has the same part.
  const BUILTIN_TEX = new Set(["", "Default-Particle", "Default-White"]);
  // ---- the pictures nothing uses (Tyler, 2026-11-24, after Basic's Main colour: an undone or replaced one stays in the
  // project, and the build ships every file of assets): a texture whose name no material, layout (prefabs too), effect,
  // timeline, other scene or line of the game's code names, nor the kit's own defaults. The code and the other scenes are
  // the dev server's to read, so the list is made now and then in the background and Problems shows the last one; a
  // name the code builds from parts is not found, which the row says.
  const KIT_TEX = new Set(["T_Mineral_2_ORM", "T_Mineral_2_Crystal"]); // materials.ts' defaults for a mineral
  let unusedTex: { name: string; file: string }[] = [], unusedBusy = false;
  const refreshUnused = async () => {
    if (unusedBusy) return; unusedBusy = true;
    try {
      const urls = ctx.textureUrls ?? {};
      const data = JSON.stringify([materialDefs, layout, ctx.effectsFile ?? null, animLib.timelines ?? null, animLib.clips]);
      let left = Object.keys(urls).filter((n) => !KIT_TEX.has(n) && !data.includes(`"${n}"`));
      if (left.length) {
        const j = await (await fetch("/__assets/list", { headers: editHeaders() })).json() as { files?: string[] };
        for (const f of (j.files ?? []).filter((x) => /^assets\/scenes\/.+\.json$/.test(x))) {
          const text = await (await fetch(`/${f}?t=${Date.now()}`, { cache: "no-store" })).text().catch(() => "");
          left = left.filter((n) => !text.includes(`"${n}"`));
        }
      }
      const out: { name: string; file: string }[] = [];
      for (const n of left) {
        const j = await (await fetch(`/__assets/incode?name=${encodeURIComponent(n)}`, { headers: editHeaders() })).json().catch(() => null) as { files?: string[] } | null;
        if (!j || j.files?.length) continue; // in the code (or not known): used
        out.push({ name: n, file: decodeURI(urls[n].replace(/^\//, "").split("?")[0]) });
      }
      unusedTex = out;
    } catch { /* the last list stays */ } finally { unusedBusy = false; }
  };
  setTimeout(() => void refreshUnused(), 2500); setInterval(() => void refreshUnused(), 20000);
  const listProblems = (): Problem[] => {
    const out: Problem[] = [], seen = new Set<string>(), tex = ctx.textureUrls ?? {};
    // colliders with no object of their own (an export that left out their empty GameObject)
    { const n = orphanZonePaths().length; if (n) out.push({ level: "warn", where: "layout.json › colliders", kind: "file", file: "assets/layout.json", text: `${n} collider${n === 1 ? " has no object of its own" : "s have no object of their own"}: the Hierarchy has no row for ${n === 1 ? "it" : "them"} (GameObject › Make Collider Objects makes them, one undo step)` }); }
    const libs = [...world.libraries.values()], hasMesh = (m: string) => libs.some((l) => l.meshes.has(m));
    const audio = new Set(audioClips().map((a) => a.name)), env = checkEnv();
    for (const pn of world.placed) {
      if (pn.bone) continue;
      const inst = !pn.source ? instOf(pn) : null, inPrefab = inst ? ` (in the prefab ${inst.src.prefab})` : "";
      const add = (level: Problem["level"], text: string) => {
        const k = inst ? `${inst.src.prefab}|${inst.key}|${text}` : `${pn.path}|${text}`;
        if (!seen.has(k)) { seen.add(k); out.push({ level, where: pn.path, kind: "object", text: text + inPrefab }); }
      };
      if (pn.sprite && pn.sprite !== BUILTIN_SPRITE && !(ctx.spriteUrls ?? tex)[pn.sprite]) add("error", `its sprite's image "${pn.sprite}" is not in assets/textures or assets/ui: drawn white`);
      if (pn.mesh && pn.fbx !== "builtin" && !pn.skinned && !hasMesh(pn.mesh)) add("error", `its mesh "${pn.mesh}" is in no model of assets/models: nothing is drawn (Mesh Filter › pick another, or import the model)`);
      for (const m of pn.mats ?? []) if (m && !(m in materialDefs)) add("error", `its material "${m}" is not in materials.json: drawn magenta (pick another in the Material tab)`);
      const id = pn.source?.prefab;
      if (id && !resolvePrefab(layout, id)) add("error", `its prefab "${id}" is gone: the instance is empty (delete it, or place the prefab again)`);
      const ctrl = pn.anim?.controller;
      if (ctrl && !animLib.controllers[ctrl]) add("error", `its Animator Controller "${ctrl}" is not in assets/animations: it does not move`);
      else if (ctrl && !resolveController(animLib, ctrl)) add("error", `its Override Controller "${ctrl}" names a controller that is not in assets/animations (${animLib.controllers[ctrl]?.base}): it does not move`);
      const a = pn.source?.audio ?? pn.audio;
      if (a?.clip && !audio.has(a.clip)) add("error", `its Audio Source's clip "${a.clip}" is not in assets/audio: silent`);
      const ps = particlesOf(pn.path);
      if (ps) {
        const t = ps.renderer?.texture, tr = (ps as { trails?: { enabled?: boolean; texture?: string } }).trails;
        if (typeof t === "string" && !BUILTIN_TEX.has(t) && !tex[t]) add("warn", `its Particle System's texture "${t}" is not in assets/textures: drawn as plain white squares`);
        if (tr?.enabled && typeof tr.texture === "string" && !BUILTIN_TEX.has(tr.texture) && !tex[tr.texture]) add("warn", `its Trails' texture "${tr.texture}" is not in assets/textures`);
      }
      for (const sl of slotsOf(pn)) {
        const spec = specOf(sl.def.type);
        if (!spec) { add("warn", `a component this kit does not know: "${sl.def.type}" (left as it is, does nothing)`); continue; }
        for (const t of componentProblems(spec, sl.def as unknown as Record<string, unknown>, pn.path, env)) add("warn", `${spec.label}: ${t}`);
      }
    }
    // effects.json: a camera move's target (the move does nothing without it), a burst's texture
    const file = (where: string, path: string, level: Problem["level"], text: string) => out.push({ level, where, kind: "file", file: path, text });
    const ef = ctx.effectsFile as { effects?: { name: string; burst?: { tex?: string } }[]; moves?: { name: string; target?: string }[] } | undefined;
    const moves = new Set((ef?.moves ?? []).map((m) => m.name));
    for (const m of ef?.moves ?? []) if (m.target && !world.nodes.get(m.target)) file(`effects.json › camera move "${m.name}"`, "assets/effects.json", "warn", `it looks at "${m.target}", which is not in the scene: the move does nothing`);
    for (const e of ef?.effects ?? []) { const t = e.burst?.tex; if (t && !BUILTIN_TEX.has(t) && !tex[t]) file(`effects.json › effect "${e.name}"`, "assets/effects.json", "warn", `its texture "${t}" is not in assets/textures: drawn as plain white squares`); }
    // a timeline's tracks (muted ones skipped): what each drives must be there
    for (const [name, tl] of Object.entries(animLib.timelines ?? {})) {
      if (!isTimeline(tl)) continue;
      const path = animLib.files[`${name}.timeline`] ?? `assets/animations/${name}.timeline`, where = `timeline ${name}`, seenT = new Set<string>();
      const say = (level: Problem["level"], text: string) => { if (!seenT.has(text)) { seenT.add(text); file(where, path, level, text); } };
      for (const k of tl.tracks) {
        if (k.muted) continue;
        const kind = k.kind[0].toUpperCase() + k.kind.slice(1);
        if ((k.kind === "animation" || k.kind === "activation") && k.object && !world.nodes.get(k.object)) { say("error", `its ${kind} track drives "${k.object}", which is not in the scene: the track does nothing`); continue; }
        for (const it of k.items) {
          if (k.kind === "animation" && it.clip && k.object && !fieldPicks("clip", k.object).includes(it.clip)) say("warn", `its Animation track plays "${it.clip}" on ${k.object.split("/").pop()}, which has no such clip`);
          if (k.kind === "audio" && it.object && !world.byPath.get(it.object)?.source?.audio && !world.byPath.get(it.object)?.audio) say("warn", `its Audio track plays "${it.object}", which is ${world.nodes.get(it.object) ? "no Audio Source" : "not in the scene"}: silent`);
          if (k.kind === "effect" && it.object && !env.fx.has(it.object) && !world.nodes.get(it.object)) say("warn", `its Effect track plays "${it.object}": no FX object or effect by that name`);
          if (k.kind === "camera" && it.move && !moves.has(it.move)) say("warn", `its Camera track plays the move "${it.move}", which effects.json does not have`);
        }
      }
    }
    // a material's textures
    for (const [name, d] of Object.entries(materialDefs)) {
      const bump = typeof d.bump === "string" ? d.bump : d.bump?.tex;
      for (const [what, t] of [["texture", d.tex], ["emission texture", d.emissiveTex], ["noise texture", d.noiseTex], ["normal map", bump], ...(d.normals ?? []).map((x) => ["normal map", x])] as [string, string | null | undefined][])
        if (t && !tex[t]) out.push({ level: "error", where: name, kind: "material", text: `its ${what} "${t}" is not in assets/textures: drawn without it` });
    }
    // the pictures nothing uses (refreshUnused: a name still used since the last look is left out)
    const named = JSON.stringify(materialDefs);
    for (const u of unusedTex) if (tex[u.name] && !named.includes(`"${u.name}"`))
      file(`texture ${u.name}`, u.file, "warn", "nothing uses it (no material, scene, effect or code names it), but the build ships it all the same: delete it in Project if it is not needed (a name the game's code builds from parts is not found)");
    return out;
  };
  const probBtn = problemsButton({
    list: listProblems,
    basic: () => editMode() === "basic",
    go: (p) => {
      // Basic has neither the Project panel nor the Material tab: a file's or a material's row says how it is fixed
      if (editMode() === "basic" && p.kind !== "object") { panels?.status(`${p.where}: ${p.text}. This one is fixed by the AI (Copy for the AI, then paste in the chat) or in the Advanced editor.`); return; }
      if (p.kind === "file") { if (p.file) project.reveal(p.file); panels?.status(`${p.where}: ${p.text}`); return; }
      if (p.kind === "material") { focusedMaterial = p.where; showMats(); panels?.showTab("Material"); project.reveal(`assets/materials/${p.where}`); panels?.status(`material ${p.where}: ${p.text}`); return; }
      const pn = world.byPath.get(p.where); if (!pn) { panels?.status(`${p.where} is not in the scene any more`); return; }
      select(editable(pn)); panels?.status(`${p.where}: ${p.text}`);
    },
  });
  // beside the Console in the status bar (made with the panels)
  const placeProblems = (k = 0) => { const con = document.querySelector(".ed-status .pk-con-btn"); if (con) con.before(probBtn); else if (k < 40) setTimeout(() => placeProblems(k + 1), 250); };
  placeProblems();
  /** a new FX object (the hierarchy's right-click, Unity's Effects > Particle System): a name (FX_ put in front when
   * missing), under the row right-clicked at its place, or (under the rows) under the project's first root (Map in the
   * starter) at the selection or the view's centre; it saves at once and the page reloads with it selected, like a duplicate */
  const newFx = async (under?: string | null) => {
    if (refuse()) return;
    const pp = under ? world.byPath.get(under) : null;
    if (under && !pp?.source) { panels?.status(`not made: ${under.split("/").pop()} is part of a prefab`); return; }
    if (pp && ambiguous(layout, pp.source!)) { panels?.status(`not made: ${short(pp)} has a sibling with the same name`); return; }
    const typed = await askText("A new FX object (a Particle System). Its name starts with FX_ (FX_Cloud, FX_Smoke):", "FX_");
    if (!typed) return;
    const clean = typed.replace(/\s+/g, "_").replace(/[^A-Za-z0-9_()-]/g, "");
    const name = /^fx_/i.test(clean) ? "FX_" + clean.slice(3) : "FX_" + clean;
    if (name === "FX_") { panels?.status("not made: give the FX object a name after FX_"); return; }
    flush();
    const parent = pp ? pp.source!.path : ctx.rootNames.find((r) => world.nodes.has(r)) ?? null;
    const where = pp ? world.nodes.get(pp.path)!.getAbsolutePosition().clone() : at();
    const before = formatLayout(layout);
    // the texture the other FX use (else the project's first): the kit names none
    const other = world.placed.map((x) => x.source?.particles).find(isParticleDef);
    const tex = other?.renderer.texture ?? (ctx.effectsFile as { effects?: { burst: BurstDef }[] } | undefined)?.effects?.[0]?.burst.tex ?? Object.keys(ctx.textureUrls ?? {})[0] ?? "";
    const path = addNode(layout, world, parent, name, where, { particles: defaultParticles(tex) }); // Unity's new Particle System
    recordFile(before, formatLayout(layout), `new ${name}`);
    structural = true;
    selection = [{ path } as PlacedNode]; selected = selection[0];
    saveState();
    panels?.status(`${path} made; saving…`); carryForSave(`${path} made: a dust loop to start from, tune it under Particle System (${MOD}Z undoes it)`);
    await save();
  };

  // ---- the FX Pool: one object off the map holding the FX objects the code fires at a point (effects.json's made into FX
  // objects, and any moved there), a grid cell each; their icons hidden in the Scene view unless it or one of them is
  // selected. The game finds them by name wherever they sit (Effects.fire) and plays a copy when one is still busy
  const FX_POOL = "FX Pool", POOL_COLS = 6, POOL_GAP = 3;
  const inPool = (p: string) => p === FX_POOL || p.startsWith(FX_POOL + "/");
  /** beyond the scene's +X edge, level with its back */
  const poolSpot = () => {
    let maxX = -Infinity, minZ = Infinity;
    for (const x of world.placed) { if (x.bone || inPool(x.path)) continue; const n = world.nodes.get(x.path); if (!n) continue; const q = n.getAbsolutePosition(); if (q.x > maxX) maxX = q.x; if (q.z < minZ) minZ = q.z; }
    return isFinite(maxX) ? new Vector3(Math.ceil(maxX) + 10, 0, Math.floor(minZ)) : new Vector3(20, 0, 0);
  };
  /** the pool's path, made (top level, off the map) when the scene has none */
  const ensurePool = () => (layout.nodes.some((e) => e.path === FX_POOL) ? FX_POOL : addNode(layout, world, null, FX_POOL, poolSpot(), {}));
  /** an object in the pool put in its cell (k: its place among the pool's children) */
  const toCell = (path: string, k: number) => { const e = layout.nodes.find((n) => n.path === path); if (e) e.pos = [(k % POOL_COLS) * POOL_GAP, 0, Math.floor(k / POOL_COLS) * POOL_GAP]; };
  /** Move to FX Pool: the selected FX objects (and those under a selected object) into the pool, their references
   * following; one that plays on awake stays where it is (a loop shown there) */
  const moveToPool = async () => {
    if (canvasUi?.selected()) { panels?.status("Move to FX Pool is for scene objects: a UI element is chosen"); return; }
    if (refuse()) return;
    const roots = new Set<string>();
    for (const x of movers()) for (const q of ctx.fx?.objectPaths ?? []) if ((q === x.path || q.startsWith(x.path + "/")) && fxRoot(q) === q && !inPool(q)) roots.add(q);
    if (!roots.size) { panels?.status("not moved: no FX object in the selection outside the FX Pool"); return; }
    const awake = [...roots].filter((q) => particlesOf(q)?.main.playOnAwake);
    const taken = new Set(layout.nodes.filter((e) => e.parent === FX_POOL).map((e) => e.path.split("/").pop()!));
    const clash = [...roots].filter((q) => !awake.includes(q) && taken.has(q.split("/").pop()!));
    // an FX root that is a prefab instance's part (a VFX prefab holds its own root, as Unity's): its instance moves
    const list = [...new Set([...roots].filter((q) => !awake.includes(q) && !clash.includes(q)).map((q) => { const x = world.byPath.get(q); return x?.source ? x : x?.instanceRoot ? world.byPath.get(x.instanceRoot) : x; }))].filter((x): x is PlacedNode => !!x?.source);
    const why = [awake.length ? `${awake.map((q) => q.split("/").pop()).join(", ")} play${awake.length === 1 ? "s" : ""} on awake where ${awake.length === 1 ? "it is" : "they are"} (turn Play On Awake off first if the code fires ${awake.length === 1 ? "it" : "them"})` : "",
      clash.length ? `the pool has a ${clash.map((q) => q.split("/").pop()).join(", ")} already` : ""].filter(Boolean).join("; ");
    if (!list.length) { panels?.status(`not moved: ${why}`); return; }
    for (const x of list) { const keep = keepsName(x); if (keep) { panels?.status(`not moved: ${short(x)}: ${keep}`); return; } }
    flush();
    const before0 = formatLayout(layout), fresh = !layout.nodes.some((e) => e.path === FX_POOL), spot = fresh ? poolSpot() : null, pool = ensurePool();
    const pw = spot ? Matrix.Translation(spot.x, spot.y, spot.z) : undefined, changes: PathChange[] = [];
    let k = layout.nodes.filter((e) => e.parent === pool).length, refs = { moves: 0, notes: 0, subs: 0, planes: 0, comps: 0 };
    for (const x of list) {
      const from = x.source!.path, to = moveNode(layout, world, x, pool, null, pw), r = rebaseRefs(from, to);
      refs = { moves: refs.moves + r.moves, notes: refs.notes + r.notes, subs: refs.subs + r.subs, planes: refs.planes + r.planes, comps: refs.comps + r.comps };
      toCell(to, k++); changes.push({ from, to }); followRename(from, to);
    }
    // the rules that play one of them where it stands (no "at"): now they play it in the pool
    const names = new Set(list.map((x) => x.path.split("/").pop()!)), still = world.placed.flatMap((x) => slotsOf(x).filter((c) => c.def.type === "Events").flatMap((c) => ((c.def as { rules?: { do: { do: string; target?: string; name?: string }[]; else?: { do: string; target?: string; name?: string }[] }[] }).rules ?? []).flatMap((r) => [...r.do, ...(r.else ?? [])])))
      .filter((a) => a.do === "fx" && !a.name && a.target && [...names].some((n) => a.target === n || a.target!.endsWith("/" + n))).length;
    recordFile(before0, formatLayout(layout), `${list.length} FX object(s) into the FX Pool`, changes);
    structural = true;
    selection = [{ path: pool } as PlacedNode]; selected = selection[0]; saveState();
    const msg = `moved ${list.map(short).join(", ")} into the FX Pool${follows(refs, list.length > 1)}${why ? `; left: ${why}` : ""}${still ? `; ${still} rule action(s) play one where it stands: give each an "at" object` : ""}`;
    panels?.status(msg + "; saving…"); carryForSave(`${msg}; saved (${MOD}Z puts ${list.length === 1 ? "it" : "them"} back)`);
    await save();
  };
  /** Replace with Prefab: each selected object made an instance of a prefab of the layout, where it stands: its name,
   * parent, Transform, active state, tag, layer and gameplay components kept, what it held under it gone (the prefab's
   * own objects in their place, by the same names when it was an unpacked copy of it). Unity's Replace Prefab Asset does
   * this for an instance; here a plain object (an unpacked copy, a placeholder) takes it too */
  const replaceWithPrefab = async () => {
    if (canvasUi?.selected()) { panels?.status("Replace with Prefab is for scene objects: a UI element is chosen"); return; }
    if (refuse()) return;
    if (editingPrefab) { panels?.status(`${editingPrefab.id} is open for editing: Apply or Cancel it in the toolbar first`); return; }
    const picked = selection.length ? selection : selected ? [selected] : [];
    const list = picked.map((x) => x.source).filter((n): n is LayoutNode => !!n);
    // one inside another selected one goes with it
    const roots = list.filter((n) => !list.some((o) => o !== n && n.path.startsWith(o.path + "/")));
    if (!roots.length) { panels?.status(`not replaced: ${picked.length ? "the selection is inside a prefab (Open Prefab or Unpack it first)" : "select the objects to replace first"}`); return; }
    const ids = [...new Set([...Object.keys(layout.prefabs ?? {}), ...Object.keys(layout.prefabVariants ?? {})])].sort();
    if (!ids.length) { panels?.status("not replaced: this layout has no prefab"); return; }
    const label = roots.length === 1 ? roots[0].path.split("/").pop()! : `${roots.length} objects`;
    const guess = roots[0].path.split("/").pop()!;
    const id = await askChoice(`Replace ${label} with an instance of which prefab?`, [...ids.filter((x) => x === guess), ...ids.filter((x) => x !== guess)].map((x) => ({ label: x, hint: `${prefabUses(x)} in the scene${layout.prefabVariants?.[x] ? ` · a variant of ${layout.prefabVariants[x].base}` : ""}`, value: x })), [], { search: true });
    if (!id) return;
    const inside = roots.reduce((k, r) => k + under(r.path).length, 0);
    if (inside && !await ask(`Replace ${label} with ${id}?\n\nThe ${inside} object(s) under ${roots.length === 1 ? "it" : "them"} go; ${id}'s own objects take their place.`, "Replace", true)) return;
    // a prefab that holds its own root (a VFX: its root's Particle System and Transform inside it, as Unity's prefab has
    // them): the instance placed so that root lands where the object stood (the object's Transform × the root's undone)
    // (an instance of such a prefab replaced: its root stood where that inner root stands)
    const innerOf = (pid: string | undefined) => { const t = pid ? resolvePrefab(layout, pid)?.list.filter((p) => !p.parent) ?? [] : []; return t.length === 1 ? Matrix.Compose(new Vector3(...t[0].scl), new Quaternion(...t[0].rot), new Vector3(...t[0].pos)) : null; };
    const inner = innerOf(id);
    // (to 4 places, as the prefab's own values are: an object standing as the root does takes no 1e-5 left over)
    const r4 = (v: number) => Math.round(v * 1e4) / 1e4 + 0;
    const placeAt = (r: LayoutNode): Pick<LayoutNode, "pos" | "rot" | "scl"> => {
      const old = innerOf(r.prefab);
      if (!inner && !old) return { pos: r.pos, rot: r.rot, scl: r.scl };
      const stood = Matrix.Compose(new Vector3(...r.scl), new Quaternion(...r.rot), new Vector3(...r.pos)), root = old ? old.multiply(stood) : stood;
      const m = inner ? inner.clone().invert().multiply(root) : root;
      const sc = new Vector3(), q = new Quaternion(), t = new Vector3(); m.decompose(sc, q, t);
      return { pos: [r4(t.x), r4(t.y), r4(t.z)], rot: [r4(q.x), r4(q.y), r4(q.z), r4(q.w)], scl: [r4(sc.x), r4(sc.y), r4(sc.z)] };
    };
    flush();
    const before = formatLayout(layout);
    for (const r of roots) {
      removeNodes(under(r.path));
      const i = layout.nodes.indexOf(r);
      const n: LayoutNode = { path: r.path, parent: r.parent, ...placeAt(r), prefab: id };
      if (r.active === false) n.active = false;
      for (const k of ["static", "tag", "layer", "components"] as const) if (r[k] !== undefined) (n as unknown as Record<string, unknown>)[k] = r[k];
      layout.nodes[i] = n;
    }
    recordFile(before, formatLayout(layout), `${roots.length} object(s) replaced with ${id}`);
    structural = true;
    const msg = `replaced ${label} with ${roots.length === 1 ? "an instance" : "instances"} of ${id} (${prefabUses(id)} in the scene now)`;
    panels?.status(msg + "; saving…"); carryForSave(`${msg}; saved (${MOD}Z puts ${roots.length === 1 ? "it" : "them"} back)`);
    await save();
  };
  /** effects.json's effects (fired by the code at a point it gives) as FX objects: one node each, named as the effect (so
   * the code's fire(name, at) still finds it), in the FX Pool, the loops with Play On Awake off (the code starts them);
   * taken out of effects.json, both files saved at once (Undo save puts them back) */
  const strayEffects = () => (ctx.effectsFile as { effects?: { name: string }[] } | undefined)?.effects ?? [];
  const makeFxObjects = async () => {
    if (refuse()) return;
    const file = ctx.effectsFile as { effects: { name: string; burst: BurstDef }[] } | undefined;
    if (!file?.effects.length) return;
    flush();
    const before = formatLayout(layout), pool = ensurePool();
    let k = layout.nodes.filter((e) => e.parent === pool).length;
    // (in the FX Pool, a cell each: the code fires them at its own points)
    const made = file.effects.map((e) => { const def = fromBurst(e.burst); def.main.playOnAwake = false; const q = addNode(layout, world, pool, e.name, Vector3.Zero(), { particles: def }); toCell(q, k++); return q; });
    file.effects.length = 0;
    recordFile(before, formatLayout(layout), `${made.length} FX object(s) from effects.json`);
    structural = true; effectsDirty = true;
    selection = made.map((path) => ({ path }) as PlacedNode); selected = selection[0];
    saveState();
    const msg = `made ${made.map((m) => m.split("/").pop()).join(", ")} from effects.json (the code still fires them by name)`;
    panels?.status(msg + "; saving…"); carryForSave(`${msg}; saved (Undo save puts both files back)`);
    await save();
  };

  /** + New point on a route field: an empty object under `owner`, named "<label> <n>", a step past the route's last point
   * (or at the owner), placed live like Create Empty; its path, or null when it could not be made */
  const newRoutePoint = async (owner: string, type: string, key: string, label: string, after: string | null, put?: { index: number; at: Vector3 }): Promise<string | null> => {
    if (refuse()) return null;
    const pp = world.byPath.get(owner);
    if (!pp?.source) { panels?.status(`no point made: ${owner.split("/").pop()} is part of a prefab`); return null; }
    flush();
    const last = after ? world.nodes.get(after)?.getAbsolutePosition() : null;
    const at = put?.at ?? (last ? last.add(new Vector3(1, 0, 0)) : world.nodes.get(owner)!.getAbsolutePosition().clone());
    // named as its route's points are ("Point 3" after "Point 1", "Point 2"), else after the field ("Way in 1")
    const slot0 = slotsOf(pp).find((x) => x.def.type === type), had = (Array.isArray(slot0?.def[key]) ? slot0!.def[key] as string[] : []).filter((x) => x);
    const named = had.map((q) => /^(.*?)\s*\d+$/.exec(q.split("/").pop() ?? "")?.[1]).find((b) => b);
    // (a walker's points made beside it, not in it: in it they would walk along with it, Unity's waypoints are objects of
    // their own; named after it, "Helper Point 1")
    const apart = !!specOf(type)?.fields.find((f) => f.key === key)?.apart, home = apart ? pp.parent ?? null : owner;
    const base = named || (apart ? `${owner.split("/").pop()} Point` : label.replace(/[^\w ()-]+/g, "").trim() || "Point");
    let n = 1; while (world.byPath.get(`${home ? home + "/" : ""}${base} ${n}`)) n++;
    const path = addNode(layout, world, home, `${base} ${n}`, at, {});
    // the point joins the end of the owner's route (its component, whatever is selected after the placing)
    const slot = slotsOf(pp).find((x) => x.def.type === type);
    if (slot) {
      const list = (Array.isArray(slot.def[key]) ? slot.def[key] as string[] : []).filter((x) => x);
      // (the Scene view's + on a leg: between its two points)
      const next = [...list]; if (put) next.splice(Math.max(0, Math.min(next.length, put.index)), 0, path); else next.push(path);
      recordDataMany([setCompField(slot, key, next)]);
    }
    const where = put && put.index < had.length ? `between points ${put.index} and ${put.index + 1} of ${label}` : `at the end of ${label}`;
    if (!placeLive([path], `new ${base} ${n}`, `made ${base} ${n} ${apart ? "beside" : "under"} ${owner.split("/").pop()} ${where}: drag its dot in the view, or the Move tool`)) {
      structural = true; panels?.status(`made ${base} ${n}; saving…`); await save();
    }
    structural = true; layoutBack(); panels?.refreshTree();
    return path;
  };
  // the Line Renderers drawn in the edit mode as in the game (Unity shows a line outside play): each frame, through their
  // points as they are moved; the list of them looked at again every half second (a component added, a field changed)
  {
    const lines = new Map<string, Line>(); let wait = 0;
    // (and the Lights: lit in the edit mode as in the game)
    const lamps = new Map<string, { node: TransformNode; d: LightDef; l: ReturnType<typeof addLight> }>();
    // (and the LOD Groups: the Scene view draws the level its camera sees, as Unity's)
    const lods = new Map<string, Lod>();
    // (and the Cameras: drawn into their Render Textures as in the game, those onto the screen in the Game view's frame;
    // their fields read each frame, so an edit shows at once)
    let editCams: { path: string; def: Partial<CameraDef> }[] = [], editProbes: string[] = [];
    if (ctx.reflectionProbes) ctx.reflectionProbes.probes = () => editProbes.map((path) => {
      const pn = world.byPath.get(path), sl = pn ? slotsOf(pn).find((x) => x.def.type === "ReflectionProbe") : undefined;
      return { path, def: { ...REFLECTION_PROBE_DEFAULTS, ...((sl?.def ?? {}) as unknown as Partial<ReflectionProbeDef>) }, on: !!sl && (world.nodes.get(path)?.isEnabled() ?? false) };
    });
    const rtx = ctx.renderTextures;
    if (rtx) {
      rtx.cameras = () => editCams.map((c) => {
        const pn = world.byPath.get(c.path), sl = pn ? slotsOf(pn).find((x) => x.def.type === "Camera") : undefined;
        return { path: c.path, def: { ...CAMERA_DEFAULTS, ...((sl?.def ?? c.def) as unknown as Partial<CameraDef>) }, on: world.nodes.get(c.path)?.isEnabled() ?? false };
      });
      rtx.screenRect = () => { if (!view.game) return null; const cr = canvas.getBoundingClientRect(), fr = gameFrame.rect ?? [0, 0, canvas.clientWidth, canvas.clientHeight]; return [cr.left + fr[0], cr.top + fr[1], fr[2], fr[3]]; };
    }
    scene.onBeforeRenderObservable.add(() => {
      const dt = scene.getEngine().getDeltaTime() / 1000;
      if ((wait -= dt) <= 0) {
        wait = 0.15;
        const seen = new Set<string>(), seenL = new Set<string>(), camsNow: { path: string; def: Partial<CameraDef> }[] = [], probesNow: string[] = [];
        for (const pn of world.placed) {
          if (!(pn.source?.components || pn.prefabComps)) continue;
          slotsOf(pn).forEach((sl, k) => {
            if (sl.def.type === "LODGroup") {
              const node = world.nodes.get(pn.path); if (!node) return;
              const id = `${pn.path}#${k}`, d = { ...LOD_DEFAULTS, ...(sl.def as unknown as Partial<LodDef>) }; seenL.add(id);
              const was = lods.get(id);
              if (was && was.node === node && JSON.stringify([was.d.lod0, was.d.lod1, was.d.lod2]) === JSON.stringify([d.lod0, d.lod1, d.lod2])) was.d = d;
              else { was?.release(); lods.set(id, new Lod(node, d, (q) => world.nodes.get(q) ?? null, (q) => { const x = world.byPath.get(q); return (x?.source ?? x)?.active !== false; })); }
              lods.get(id)!.update(scene.activeCamera);
              return;
            }
            if (sl.def.type === "Camera") { camsNow.push({ path: pn.path, def: sl.def as unknown as Partial<CameraDef> }); return; }
            if (sl.def.type === "ReflectionProbe") { probesNow.push(pn.path); return; }
            if (sl.def.type === "Light") {
              const node = world.nodes.get(pn.path); if (!node) return;
              const id = `${pn.path}#${k}`, d = { ...LIGHT_DEFAULTS, ...(sl.def as unknown as Partial<LightDef>) }; seenL.add(id);
              const was = lamps.get(id);
              if (was && was.node === node) { was.l.set(d); } else { was?.l.remove(); lamps.set(id, { node, d, l: addLight(node, d) }); }
              return;
            }
            if (sl.def.type !== "LineRenderer") return;
            const node = world.nodes.get(pn.path); if (!node) return;
            const id = `${pn.path}#${k}`, d = { ...(componentDefaults("LineRenderer") as unknown as LineDef), ...(sl.def as unknown as Partial<LineDef>) };
            seen.add(id);
            const l = lines.get(id);
            if (l && l.node === node) { l.d = d; l.style(); } else { l?.dispose(); const nl = new Line(scene, node, d, (q) => world.nodes.get(q) ?? null, `edit:${pn.path}`); lines.set(id, nl); }
          });
        }
        editCams = camsNow; editProbes = probesNow;
        for (const [id, l] of lines) if (!seen.has(id)) { l.dispose(); lines.delete(id); }
        for (const [id, x] of lamps) if (!seenL.has(id)) { x.l.remove(); lamps.delete(id); }
        for (const [id, x] of lods) if (!seenL.has(id)) { x.release(); lods.delete(id); }
      }
      for (const l of lines.values()) l.update(dt);
    });
  }
  // the components' routes (fields marked `path`: a customer's way in, a guide's targets in order) drawn in the Scene view
  // while their object or one of their points is selected (pathgizmo.ts)
  // (a Line Renderer's own points, its Shape: "x y z; …" in its object's space, rounded to a millimetre)
  const shapeText = (pts: Vector3[]) => pts.map((v) => [v.x, v.y, v.z].map((n) => String(+n.toFixed(3))).join(" ")).join("; ");
  let routeDrag: { path?: string; before?: TRS; shape?: string } | null = null;
  const routeSlot = (rt: RouteGizmo) => { const pn = world.byPath.get(rt.owner); return pn ? slotsOf(pn).find((x) => x.def.type === rt.type) ?? null : null; };
  const routeUi = pathGizmos({
    scene, canvas, camera: viewCam,
    routes: () => {
      if (view.game || !selection.length || !gizmoOn("routes")) return [];
      const sel = new Set(selection.map((x) => x.path)), out: RouteGizmo[] = [];
      for (const pn of world.placed) {
        const slots = pn.source?.components || pn.prefabComps ? slotsOf(pn) : [];
        for (const sl of slots) for (const f of specOf(sl.def.type)?.fields ?? []) {
          if (!f.path) continue;
          const label = `${specOf(sl.def.type)?.label ?? sl.def.type} · ${f.label}`;
          const list = ((Array.isArray(sl.def[f.key]) ? sl.def[f.key] : []) as string[]).filter((q) => world.nodes.has(q));
          // a Line Renderer with no points named: its own Shape's points, handled the same way
          if (!list.length && sl.def.type === "LineRenderer" && f.key === "points") {
            if (!sel.has(pn.path)) continue;
            const node = world.nodes.get(pn.path); if (!node) continue;
            const m = node.computeWorldMatrix(true), pts = linePoints(String(sl.def.shape ?? "")).map((v) => Vector3.TransformCoordinates(v, m));
            if (pts.length) out.push({ points: pts, paths: pts.map(() => null), label: `${specOf(sl.def.type)?.label} · Shape`, active: -1, owner: pn.path, type: sl.def.type, key: "shape", locked: !pn.source });
            continue;
          }
          const active = list.findIndex((q) => sel.has(q));
          if (!sel.has(pn.path) && active < 0) continue;
          if (list.length) out.push({ points: list.map((q) => world.nodes.get(q)!.getAbsolutePosition()), paths: list, label, active, owner: pn.path, type: sl.def.type, key: f.key, loop: f.loop ? !!sl.def[f.loop] : undefined,
            locked: !pn.source || list.some((q) => !world.byPath.get(q)?.source) });
        }
      }
      return out;
    },
    pick: (path, add) => { const pn = editable(world.byPath.get(path)); if (!pn) return; if (add) toggleSelect(pn); else select(pn); },
    snap: (at, held) => { if (!(snap || held)) return at; const st = steps.move; return new Vector3(Math.round(at.x / st) * st, at.y, Math.round(at.z / st) * st); },
    drag: (rt, i, at, phase) => {
      if (refuse()) return;
      const path = rt.paths[i];
      if (path) {
        // a point's object moved across the ground at its height: one undo step from the press to the release
        const t = world.nodes.get(path); if (!t) return;
        if (phase === "start") { routeDrag = { path, before: readTRS(t) }; return; }
        if (phase === "move" && at) { t.setAbsolutePosition(at); t.computeWorldMatrix(true); return; }
        if (phase === "end" && routeDrag?.before) { const b = routeDrag.before; routeDrag = null; record(path, b, readTRS(t)); panels?.status(`${short(world.byPath.get(path)!)} moved (${rt.label} ${i + 1})`); }
        return;
      }
      // a Line Renderer's own point: its Shape written again (live), one undo step at the release
      const sl = routeSlot(rt), node = world.nodes.get(rt.owner); if (!sl || !node || sl.held) return;
      const src = sl.pn.source?.components?.find((x) => x.type === rt.type) as Record<string, unknown> | undefined;
      if (phase === "start") { routeDrag = { shape: String(sl.def.shape ?? "") }; return; }
      if (phase === "move" && at) {
        const pts = linePoints(String(sl.def.shape ?? "")); if (!pts[i]) return;
        pts[i] = Vector3.TransformCoordinates(at, node.computeWorldMatrix(true).clone().invert());
        const text = shapeText(pts); sl.def.shape = text; if (src) src.shape = text;
        return;
      }
      if (phase === "end" && routeDrag) { routeDrag = null; recordDataMany([setCompField(sl, "shape", String(sl.def.shape))]); panels?.status(`${short(sl.pn)}: its line's point ${i + 1} moved`); showComponents(); }
    },
    insert: (rt, i, at) => {
      if (refuse()) return;
      if (rt.paths[0] !== null) { void newRoutePoint(rt.owner, rt.type, rt.key, specOf(rt.type)?.fields.find((f) => f.key === rt.key)?.label ?? "Point", null, { index: i, at }).catch(failed("make the point")); return; }
      const sl = routeSlot(rt), node = world.nodes.get(rt.owner); if (!sl || !node || sl.held) return;
      const pts = linePoints(String(sl.def.shape ?? ""));
      pts.splice(i, 0, Vector3.TransformCoordinates(at, node.computeWorldMatrix(true).clone().invert()));
      recordDataMany([setCompField(sl, "shape", shapeText(pts))]); panels?.status(`${short(sl.pn)}: a point added to its line (${pts.length})`); showComponents();
    },
  });

  // the selected FX objects' particles outlined, each one's quad, as Unity outlines a selected Particle System's particles
  const outlines = particleOutlines({
    scene, canvas, camera: viewCam,
    // the selected effect's particles, its other systems' too (they play together): the selected ones marked
    systems: () => ctx.fx && gizmoOn("particles") ? [...new Set(selection.filter((x) => particlesOf(x.path)).flatMap((x) => ctx.fx!.family(fxRoot(x.path))))].flatMap((p) => {
      const sys = ctx.fx!.system(p); return sys ? [{ sys, selected: selection.some((x) => x.path === p) }] : [];
    }) : [],
    // each one's shape where its emitter is (the shape's position and rotation under the object)
    shapes: () => !gizmoOn("particles") ? [] : selection.flatMap((x) => {
      const def = particlesOf(x.path), e = ctx.fx?.emitterOf(x.path);
      if (!def || !e || !def.shape.enabled) return [];
      const w = e.computeWorldMatrix(true), frame = w.getRotationMatrix(), sh = def.shape;
      return [{ at: e.getAbsolutePosition(), shape: { type: sh.type, radius: sh.radius, angle: sh.angle, box: sh.box, arc: sh.arc, frame } }];
    }),
  });

  // the FX objects' icons, always in the Scene view (Unity's gizmo icons): a click selects one (fxicons.ts)
  effectIcons({
    scene, canvas, camera: viewCam,
    // an effect's icon (its topmost FX object; the systems under it share its place, so they show only when selected); a
    // selected one says how many particles are alive: its own for a system of an effect, the whole effect's for the effect
    objects: () => view.game || !gizmoOn("icons") ? [] : (ctx.fx?.objectPaths ?? []).flatMap((path) => {
      const t = world.nodes.get(path), on = selection.some((x) => x.path === path);
      if (!t || (fxRoot(path) !== path && !on)) return [];
      // (the pool's: only while it or one of its FX is selected)
      if (inPool(path) && !selection.some((x) => inPool(x.path))) return [];
      const n = !on || !ctx.fx ? null : fxRoot(path) === path ? ctx.fx.aliveIn(path) : ctx.fx.stats(path).alive;
      return [{ path, name: path.split("/").pop()! + (n === null ? "" : ` · ${n}`), at: t.getAbsolutePosition(), selected: on }];
    }),
    pick: (path, add) => { const pn = editable(world.byPath.get(path)); if (add) toggleSelect(pn); else select(pn); },
    size: iconSize, names: () => gizmoOn("names"),
  });
  // Unity's Camera Preview: a selected Camera's picture in the Scene view's bottom right corner (its Render Texture's, or
  // the one it draws onto the screen)
  {
    const box = document.createElement("div"), cv = document.createElement("canvas"), cap = document.createElement("div");
    box.className = "ed-cam-preview"; box.setAttribute("aria-label", "Camera Preview");
    box.style.cssText = "position:fixed;z-index:4;display:none;pointer-events:none;background:#12161a;border:1px solid #3d464f;border-radius:4px;padding:3px;box-shadow:0 2px 10px rgba(0,0,0,.45)";
    cap.style.cssText = "font:11px system-ui,sans-serif;color:#b9c2ca;padding:0 2px 3px"; cap.textContent = "Camera Preview";
    cv.style.cssText = "display:block;transform:scaleY(-1);background:#000"; box.append(cap, cv); document.body.append(box);
    scene.onAfterRenderObservable.add(() => {
      const p = !view.game && selected && !selected.bone && selection.length === 1 ? selected.path : null;
      const pn = p ? world.byPath.get(p) : undefined, sl = pn ? slotsOf(pn).find((x) => x.def.type === "Camera") : undefined;
      if (!p || !sl || !ctx.renderTextures?.previewOf(p, cv)) { box.style.display = "none"; return; }
      const d = { ...CAMERA_DEFAULTS, ...(sl.def as unknown as Partial<CameraDef>) }, r = canvas.getBoundingClientRect(), W = Math.min(240, r.width * 0.3);
      const aspect = cv.width && cv.height ? cv.width / cv.height : 1, H = W / aspect;
      cap.textContent = `Camera Preview · ${d.targetTexture || "the screen"}`;
      Object.assign(cv.style, { width: `${W}px`, height: `${H}px` });
      Object.assign(box.style, { display: "block", left: `${r.right - W - 16}px`, top: `${r.bottom - H - 36}px` });
    });
  }
  // the selected objects' components drawn as Unity draws them in the Scene view (compgizmo.ts): a Light's range or cone,
  // a Rigidbody's box or sphere
  const compUi = compGizmos({
    scene, canvas, camera: viewCam,
    lines: () => {
      if (view.game || !selection.length) return [];
      const out: WireLine[] = [];
      for (const x of selection) {
        const pn = world.byPath.get(x.path), t = world.nodes.get(x.path); if (!pn || !t || !t.isEnabled()) continue;
        // a 3D Audio Source: its Min and Max Distance as spheres (Unity's)
        const au = (pn.source?.audio ?? pn.audio) as { spatial?: number; minDistance?: number; maxDistance?: number } | undefined;
        if (au && (au.spatial ?? 0) > 0) { const at = t.getAbsolutePosition(); out.push(...wireSphere(at, Math.max(0.1, au.minDistance ?? 1), AUDIO_COLOR), ...wireSphere(at, Math.max(0.5, au.maxDistance ?? 20), AUDIO_COLOR).map((l) => ({ ...l, dash: true }))); }
        for (const sl of slotsOf(pn)) {
          if (sl.def.type === "Light") {
            const d = { ...LIGHT_DEFAULTS, ...(sl.def as unknown as Partial<LightDef>) }, at = t.getAbsolutePosition(), m = t.computeWorldMatrix(true).m;
            if (d.kind === "spot") out.push(...wireCone(at, new Vector3(m[8], m[9], m[10]).normalize(), Math.max(0.1, d.range), (Math.max(1, Math.min(179, d.angle)) / 2) * Math.PI / 180, LIGHT_COLOR));
            else out.push(...wireSphere(at, Math.max(0.1, d.range), LIGHT_COLOR));
          }
          if (sl.def.type === "LightProbeGroup") {
            // its probes, small yellow balls (Unity's)
            for (const q of probeGroupPoints(t, sl.def as unknown as Record<string, unknown>)) out.push(...wireSphere(q, 0.12, PROBE_COLOR));
          }
          if (sl.def.type === "ReflectionProbe") {
            // its box (Box Size about its Box Offset, in its axes' directions; not turned, as Unity's probe box)
            const d = { ...REFLECTION_PROBE_DEFAULTS, ...(sl.def as unknown as Partial<ReflectionProbeDef>) }, s = t.absoluteScaling;
            const c = t.getAbsolutePosition().add(Vector3.TransformNormal(new Vector3(d.offsetX, d.offsetY, d.offsetZ), t.computeWorldMatrix(true)));
            const h = new Vector3(Math.abs(d.sizeX * s.x), Math.abs(d.sizeY * s.y), Math.abs(d.sizeZ * s.z)).scale(0.5);
            out.push(...wireBox(c.subtract(h), c.add(h), PROBE_COLOR), ...wireSphere(c, 0.3, PROBE_COLOR));
          }
          if (sl.def.type === "Camera") {
            // its frustum, its far plane brought in to 30 u at most (a far of 200 drew across the whole view)
            const d = { ...CAMERA_DEFAULTS, ...(sl.def as unknown as Partial<CameraDef>) }, rd = d.targetTexture ? ctx.renderTextures?.defs[d.targetTexture] : undefined;
            const aspect = rd ? rd.width / Math.max(1, rd.height) : (camera.aspect * Math.max(0.01, d.vw)) / Math.max(0.01, d.vh);
            const ortho = d.projection === "orthographic", far = Math.min(Math.max(d.near + 0.1, d.far), 30);
            out.push(...wireFrustum(t.getAbsolutePosition(), t.absoluteRotationQuaternion, ortho, ortho ? Math.max(0.01, d.size) : Math.tan((Math.min(179, Math.max(1, d.fov)) * Math.PI) / 360), aspect, Math.max(0.01, d.near), far, CAMERA_COLOR));
          }
          // (a Rigidbody with a collider of its own takes that one's shape, as Unity's: the collider's wire is its gizmo)
          if (sl.def.type === "Rigidbody" && !layout.zones.some((z) => z.path === pn.path && !z.trigger && z.enabled)) {
            const d = { ...BODY_DEFAULTS, ...(sl.def as unknown as Partial<BodyDef>) };
            // its meshes' box in its own axes (as the game measures it: systems/body.ts), turned with it
            const wm = t.computeWorldMatrix(true), inv = wm.clone().invert();
            let lo: Vector3 | null = null, hi: Vector3 | null = null;
            for (const mm of t.getChildMeshes(false)) {
              if (!mm.isEnabled() || mm.name.startsWith("edit:") || !mm.getTotalVertices()) continue;
              mm.computeWorldMatrix(true);
              for (const v of mm.getBoundingInfo().boundingBox.vectorsWorld) { const q = Vector3.TransformCoordinates(v, inv); lo = lo ? Vector3.Minimize(lo, q) : q.clone(); hi = hi ? Vector3.Maximize(hi, q) : q.clone(); }
            }
            if (!lo || !hi) continue;
            const ctr = lo.add(hi).scale(0.5), half = hi.subtract(lo).scale(0.5), wc = Vector3.TransformCoordinates(ctr, wm);
            const sc = new Vector3(); wm.decompose(sc);
            const round = Math.max(half.x, half.y, half.z) / Math.max(1e-4, Math.min(half.x, half.y, half.z)) < 1.2 && /ball|sphere|orb/i.test(t.name);
            if (d.shape === "sphere" || (d.shape !== "box" && round)) out.push(...wireSphere(wc, Math.max(half.x * Math.abs(sc.x), half.y * Math.abs(sc.y), half.z * Math.abs(sc.z)), BODY_COLOR));
            else out.push(...wireBoxTurned(wm, ctr, half, BODY_COLOR));
          }
        }
      }
      return out;
    },
  });
  // the Audio Sources' icons (Unity's speaker; a 3D one's range is drawn when it is selected, above): a click selects one
  const AUDIO_ICON = `<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="10" cy="10" r="9" fill="#1b2026" stroke="currentColor" stroke-width="1.5"/><path d="M5.2 8.2h2.2l3-2.6v8.8l-3-2.6H5.2z" fill="#7cc4ff"/><path d="M12.4 7.4a3.6 3.6 0 0 1 0 5.2M14 5.8a6 6 0 0 1 0 8.4" fill="none" stroke="#7cc4ff" stroke-width="1.3" stroke-linecap="round"/></svg>`;
  effectIcons({
    scene, canvas, camera: viewCam, svg: AUDIO_ICON,
    objects: () => view.game || !gizmoOn("icons") ? [] : world.placed.filter((pn) => !!(pn.source?.audio ?? pn.audio)).flatMap((pn) => {
      const t = world.nodes.get(pn.path); if (!t || !t.isEnabled()) return [];
      return [{ path: pn.path, name: pn.path.split("/").pop()!, at: t.getAbsolutePosition(), selected: selection.some((x) => x.path === pn.path) }];
    }),
    pick: (path, add) => { const pn = editable(world.byPath.get(path)); if (add) toggleSelect(pn); else select(pn); },
    size: iconSize, names: () => gizmoOn("names"),
  });
  // the Lights' icons (Unity's bulb): a click selects one (a light draws nothing of its own to click)
  const LIGHT_ICON = `<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="10" cy="10" r="9" fill="#1b2026" stroke="currentColor" stroke-width="1.5"/><path d="M10 4.2a4 4 0 0 0-2.4 7.2c.5.4.8.9.8 1.5v.6h3.2v-.6c0-.6.3-1.1.8-1.5A4 4 0 0 0 10 4.2Z" fill="#f0c65a"/><rect x="8.3" y="14.3" width="3.4" height="1.6" rx=".6" fill="currentColor"/></svg>`;
  effectIcons({
    scene, canvas, camera: viewCam, svg: LIGHT_ICON,
    objects: () => view.game || !gizmoOn("icons") ? [] : world.placed.filter((pn) => (pn.source?.components || pn.prefabComps) && slotsOf(pn).some((c) => c.def.type === "Light")).flatMap((pn) => {
      const t = world.nodes.get(pn.path); if (!t) return [];
      return [{ path: pn.path, name: pn.path.split("/").pop()!, at: t.getAbsolutePosition(), selected: selection.some((x) => x.path === pn.path) }];
    }),
    pick: (path, add) => { const pn = editable(world.byPath.get(path)); if (add) toggleSelect(pn); else select(pn); },
    size: iconSize, names: () => gizmoOn("names"),
  });
  // an inactive empty object shown by a preview (an unlock pad whose plate the game's code draws): nothing to see or click
  // in the view, so it gets a marker with its name (Unity's label icon), a click selects it and the move handle takes it
  const EMPTY_ICON = `<svg viewBox="0 0 20 20" width="20" height="20"><rect x="3.5" y="3.5" width="13" height="13" rx="2" transform="rotate(45 10 10)" fill="#1b2026" stroke="currentColor" stroke-width="1.6"/><circle cx="10" cy="10" r="2.4" fill="currentColor"/></svg>`;
  const drawsNothing = (t: TransformNode) => !t.getChildMeshes(false).some((m) => !m.name.startsWith("edit:") && m.getTotalVertices() > 0);
  effectIcons({
    scene, canvas, camera: viewCam, svg: EMPTY_ICON,
    objects: () => view.game || !gizmoOn("icons") || !previewed.size ? [] : [...previewed].flatMap((path) => {
      const t = world.nodes.get(path);
      if (!t || !t.isEnabled() || ctx.fx?.objectPaths?.includes(path) || !drawsNothing(t)) return [];
      return [{ path, name: path.split("/").pop()!, at: t.getAbsolutePosition(), selected: selection.some((x) => x.path === path) }];
    }),
    pick: (path, add) => { const pn = editable(world.byPath.get(path)); if (add) toggleSelect(pn); else select(pn); },
    // (its name always: the marker is all there is of it, and the name says which pad it is)
    size: () => Math.max(24, iconSize()), names: () => true,
  });
  // and a plate on the ground under it, 2 m square, drawn in the Scene view only (a pad's size: Tyler, 2026-11-27, "không
  // thấy được các node trả tiền để unlock nằm ở đâu trên scene": a 20 px diamond among the FX icons was not enough);
  // it follows the object as it moves, goes with its preview, and with the Gizmos menu's Icons
  const plateMat = new StandardMaterial("edit:emptyplate", scene);
  plateMat.diffuseColor = Color3.Black(); plateMat.emissiveColor = new Color3(1, 0.78, 0.25); plateMat.alpha = 0.35; plateMat.disableLighting = true; plateMat.backFaceCulling = false;
  const plates = new Map<string, Mesh>();
  let platesAt = -1;
  scene.onBeforeRenderObservable.add(() => {
    const want = new Set<string>();
    if (previewed.size && gizmoOn("icons")) for (const path of previewed) {
      const t = world.nodes.get(path);
      if (t && t.isEnabled() && !ctx.fx?.objectPaths?.includes(path) && drawsNothing(t)) want.add(path);
    }
    if (platesAt === previewVersion && want.size === plates.size && [...want].every((p) => plates.has(p))) return;
    platesAt = previewVersion;
    for (const [p, m] of plates) if (!want.has(p)) { m.dispose(false, false); plates.delete(p); }
    for (const p of want) {
      if (plates.has(p)) continue;
      const t = world.nodes.get(p)!, S = 1;
      const plate = CreateBox(`edit:emptyplate:${p}`, { width: 2 * S, height: 0.02, depth: 2 * S }, scene);
      plate.material = plateMat; plate.parent = t; plate.position.y = 0.02; plate.isPickable = false; plate.layerMask = HELPER_LAYER; plate.alwaysSelectAsActiveMesh = true;
      const r = S, edge = CreateLineSystem(`edit:emptyplate:edge:${p}`, { lines: [[new Vector3(-r, 0.04, -r), new Vector3(r, 0.04, -r), new Vector3(r, 0.04, r), new Vector3(-r, 0.04, r), new Vector3(-r, 0.04, -r)]] }, scene);
      edge.color = new Color3(1, 0.85, 0.35); edge.parent = plate; edge.isPickable = false; edge.layerMask = HELPER_LAYER; edge.alwaysSelectAsActiveMesh = true;
      plates.set(p, plate);
    }
  });

  const short = (x: PlacedNode) => x.path.split("/").pop()!;
  /** what a duplicate or a delete takes: the selection's objects that are not inside another selected one */
  const structuralTargets = (word: string) => {
    const list = movers().filter((x) => x.source);
    if (!list.length) { panels?.status("select an object first"); return null; }
    const amb = list.find((x) => ambiguous(layout, x.source!));
    if (amb) { panels?.status(`not ${word}: ${short(amb)} has a sibling with the same name: rename it first`); return null; }
    return list;
  };
  const duplicateSelected = async () => {
    if (canvasUi?.selected()) { canvasUi.duplicate(); return; }
    if (refuse()) return;
    const list = structuralTargets("duplicated"); if (!list) return;
    // placed live when the World can build every copy (no prefab instance, no character in it: Unity's ⌘D, nothing saved,
    // ⌘S saves); otherwise it saves at once, and other changes not saved yet go with it (said first, as Delete asks). It
    // asked and then placed live without saving (Tyler, 2026-11-27: "Duplicate and Save" không thực sự lưu)
    const under = (x: PlacedNode) => world.placed.filter((n) => n.path === x.path || n.path.startsWith(x.path + "/"));
    // (a prefab instance too, 2026-12-06: World.addLive opens it)
    const live = list.every((x) => under(x).every((n) => !n.source?.skinned && !n.skinned));
    const waiting = live ? [] : pendingParts(true);
    if (waiting.length && !await ask(plainMode()
      ? `Making a copy keeps the scene first, and with it what is not kept yet: ${waiting.join(", ")}.\n\n(Undo takes the copy away.)`
      : `Duplicate saves the scene now, and with it what is not saved yet: ${waiting.join(", ")}.\n\n(${MOD}Z undoes the duplicate.)`, plainMode() ? "Make a copy" : "Duplicate and Save")) { panels?.status("not duplicated"); return; }
    if (selection.length && list.some((x) => !world.byPath.has(x.path))) return; // the selection changed while asking
    flush();
    const before = formatLayout(layout), label = list.length === 1 ? `duplicate of ${short(list[0])}` : `duplicate of ${list.length} objects`;
    const made = list.map((x) => ({ pr: protection(x), path: duplicateNode(layout, world, x) }));
    for (const m of made) freshCopy(m.path);
    const driven0 = made.filter((m) => m.pr.level !== "ok");
    const say = `duplicated as ${made.map((m) => m.path.split("/").pop()).join(", ")}${driven0.length ? ` (scenery only: ${driven0.map((m) => m.pr.why).join("; ")}, so the game will not drive the ${driven0.length === 1 ? "copy" : "copies"})` : ""}`;
    // live when the World can build every copy (not a prefab instance, not a second character): no save, no reload
    if (placeLive(made.map((m) => m.path), label, say)) return;
    // (thought live, but the World could not build it: it saves now, so the changes not saved yet are asked about first)
    const late = live ? pendingParts(true) : [];
    if (late.length && !await ask(`Duplicate saves the scene now, and with it what is not saved yet: ${late.join(", ")}.\n\n(${MOD}Z undoes the duplicate.)`, "Duplicate and Save")) {
      const gone = new Set(made.map((m) => m.path));
      for (let i = layout.nodes.length - 1; i >= 0; i--) { const q = layout.nodes[i].path; if ([...gone].some((g) => q === g || q.startsWith(g + "/"))) layout.nodes.splice(i, 1); }
      panels?.status("not duplicated"); return;
    }
    recordFile(before, formatLayout(layout), label);
    structural = true;
    // the copies are the selection after the reload, the active object's copy active
    selection = made.map((m) => ({ path: m.path }) as PlacedNode);
    selected = selection[Math.max(0, list.findIndex((x) => x.path === selected?.path))] ?? selection[selection.length - 1];
    saveState();
    const driven = made.filter((m) => m.pr.level !== "ok");
    const msg = `duplicated as ${made.map((m) => m.path.split("/").pop()).join(", ")}${driven.length ? ` (scenery only: ${driven.map((m) => m.pr.why).join("; ")}, so the game will not drive the ${driven.length === 1 ? "copy" : "copies"})` : ""}`;
    panels?.status(msg + "; saving…"); carryForSave(`${msg}; saved (${MOD}Z undoes it)`);
    await save();
  };
  // Duplicate Array: the selection copied into a grid on the ground (columns along world X, rows along Z), `spacing`
  // apart (by default its own size: blocks side by side), the originals in the first cell; it saves at once
  const duplicateArray = async () => {
    if (canvasUi?.selected()) { panels?.status(`Duplicate Array places scene objects on the ground: a UI element is chosen (${MOD}D duplicates it)`); return; }
    if (refuse()) return;
    const list = structuralTargets("duplicated"); if (!list) return;
    const n0 = world.nodes.get(list[0].path); n0?.computeWorldMatrix(true);
    const bb = n0 ? n0.getHierarchyBoundingVectors(true) : null, size = (a: number, b: number) => (isFinite(a) && isFinite(b) && b - a > 0.05 ? Math.round((b - a) * 100) / 100 : 1);
    const v = await askNumbers(`Duplicate Array: ${list.length === 1 ? short(list[0]) : `${list.length} objects`} copied into a grid on the ground, ${list.length === 1 ? "it" : "they"} in the first cell. Columns run along X, rows along Z; the spacing is from one copy to the next (by default its own size).`, [
      { id: "cols", label: "Columns (X)", value: 3, min: 1, max: 50 }, { id: "rows", label: "Rows (Z)", value: 1, min: 1, max: 50 },
      { id: "sx", label: "Spacing X (u)", value: bb ? size(bb.min.x, bb.max.x) : 1, min: -100, max: 100, step: 0.1 }, { id: "sz", label: "Spacing Z (u)", value: bb ? size(bb.min.z, bb.max.z) : 1, min: -100, max: 100, step: 0.1 },
    ], "Duplicate");
    if (!v) { panels?.status("not duplicated"); return; }
    const cols = Math.round(v.cols), rows = Math.round(v.rows), count = list.length * (cols * rows - 1);
    if (count <= 0) { panels?.status("not duplicated: one cell is the original itself"); return; }
    if (count > 400 && !await ask(`That makes ${count} copies. Go on?`, "Duplicate")) { panels?.status("not duplicated"); return; }
    // (live when the World can build every copy: then nothing is saved here and nothing waits on it)
    const live = list.every((x) => !x.source?.skinned && world.placed.every((n) => !n.path.startsWith(x.path + "/") || !n.skinned));
    const waiting = live ? [] : pendingParts(true);
    if (waiting.length && !await ask(`Duplicate Array saves the scene now, and with it what is not saved yet: ${waiting.join(", ")}.\n\n(${backSays()}.)`, "Duplicate and Save")) { panels?.status("not duplicated"); return; }
    flush();
    const before = formatLayout(layout), made: string[] = [];
    for (const x of list) for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (i || j) made.push(duplicateNode(layout, world, x, new Vector3(i * v.sx, 0, j * v.sz)));
    const label0 = `duplicate array of ${list.length === 1 ? short(list[0]) : `${list.length} objects`} (${cols} × ${rows})`;
    if (placeLive(made, label0, `duplicated into ${cols} × ${rows}: ${made.length} cop${made.length === 1 ? "y" : "ies"}, ${v.sx} × ${v.sz} u apart`)) { selection = [...list.map((x) => ({ path: x.path }) as PlacedNode), ...selection]; selected = selection[0]; panels?.refreshTree(); return; }
    recordFile(before, formatLayout(layout), label0);
    structural = true;
    selection = [...list.map((x) => ({ path: x.path }) as PlacedNode), ...made.map((p) => ({ path: p }) as PlacedNode)];
    selected = selection[0];
    saveState();
    const msg = `duplicated into ${cols} × ${rows}: ${made.length} cop${made.length === 1 ? "y" : "ies"}, ${v.sx} × ${v.sz} u apart`;
    panels?.status(msg + "; saving…"); carryForSave(`${msg}; saved (${MOD}Z undoes it)`);
    await save();
  };
  const deleteSelected = async () => {
    if (canvasUi?.selected()) { canvasUi.remove(); return; }
    if (refuse()) return;
    const list = structuralTargets("deleted"); if (!list) return;
    const prs = list.map((x) => ({ x, pr: protection(x) }));
    const refused = prs.find((p) => p.pr.level === "refuse");
    if (refused) { panels?.status(`not deleted: ${list.length > 1 ? short(refused.x) + ": " : ""}${refused.pr.why}`); return; }
    // always asked (Backspace is Delete on a Mac keyboard); the warning when one sits inside a game system
    const target = selection, warn = prs.filter((p) => p.pr.level === "confirm");
    const what = list.length === 1 ? callIt(list[0]) : `${list.length} objects (${someNames(list.map(short))})`;
    // Basic names the thing and nothing else: a path and the word "zones" are the Advanced editor's, and this is the one
    // question here that cannot be taken back by pressing Cancel afterwards
    // what still names it (Unity shows those fields Missing afterwards; said before, so it is no surprise): a route's
    // waypoint closes up below, a single field is left naming it (the Problems panel lists it)
    const gone0 = list.map((x) => x.source?.path ?? x.path), used = referencesOf(gone0, gone0), it = list.length === 1 ? "it" : "them";
    const lost = used.filter((r) => !r.list), routes0 = used.filter((r) => r.list);
    const usedSays = (lost.length ? `\n\n${lost.length === 1 ? "1 reference" : `${lost.length} references`} to ${it} will be missing: ${refsLine(lost)}.` : "")
      + (routes0.length ? `\n\n${it === "it" ? "It leaves" : "They leave"} the list${routes0.length === 1 ? "" : "s"} of ${refsLine(routes0)}.` : "")
      + (used.length && !plainMode() ? " (Right-click › Find References In Scene lists them.)" : "");
    // (the zones named only when there are some: "with its zones?" over an object with none read as if it had them)
    const zones0 = new Set(list.flatMap((x) => zonesUnder(layout, x.source?.path ?? x.path))).size;
    if (!await ask(`Delete ${what}${plainMode() || !zones0 ? "?" : ` with ${zones0 === 1 ? "its zone" : list.length === 1 ? `its ${zones0} zones` : `their ${zones0} zones`}?`}` + warn.map((p) => `\n\n${list.length > 1 ? short(p.x) + " may" : "It may"} break the game: ${p.pr.why}.`).join("") + usedSays + `\n\n(${backSays(it)}.)`, "Delete", true)) { panels?.status("not deleted"); return; }
    if (selection !== target) return; // the selection changed while asking
    flush();
    const parent = list.length === 1 ? list[0].parent : null;
    const before = formatLayout(layout), label = list.length === 1 ? `delete of ${short(list[0])}` : `delete of ${list.length} objects`;
    const gonePaths = list.map((x) => x.source?.path ?? x.path), canLive = list.every(liveTree), r0 = rebuild;
    const n = list.reduce((s, x) => { const k = deleteNode(layout, world, x); return { nodes: s.nodes + k.nodes, zones: s.zones + k.zones }; }, { nodes: 0, zones: 0 });
    // taken out of the scene now (World.removeLive) when no collider went with it (the zones' wire boxes are kept by their
    // place in the list): the save after it is quiet, no reload
    const live = canLive && n.zones === 0;
    if (live) { select(null); for (const x of list) world.removeLive(x.path); }
    // a deleted waypoint leaves its route (a Guide Arrow's targets, a customer's way in, a line's points): the list closes
    // up in the same undo step, rather than naming an object that is gone (Unity's "Missing")
    const isGone = (q: unknown) => typeof q === "string" && gonePaths.some((d) => q === d || q.startsWith(d + "/"));
    let routes = 0;
    for (const nd of layout.nodes) for (const c of (nd.components ?? []) as unknown as Record<string, unknown>[]) for (const f of specOf(String(c.type))?.fields ?? []) {
      if (!f.path || !Array.isArray(c[f.key])) continue;
      const kept = (c[f.key] as unknown[]).filter((q) => !isGone(q)); if (kept.length !== (c[f.key] as unknown[]).length) { c[f.key] = kept; routes++; }
    }
    recordFile(before, formatLayout(layout), label);
    if (live) rebuild = r0;
    structural = true;
    selected = parent ? ({ path: parent } as PlacedNode) : null;
    selection = selected ? [selected] : [];
    saveState();
    if (live) liveDone();
    const gone = list.map(short).join(", "), them = list.length === 1 ? "it" : "them";
    panels?.status(plainMode() ? `taking ${gone} out…` : `deleted ${n.nodes} node(s)${n.zones ? `, ${n.zones} zone(s)` : ""}; saving…`);
    carryForSave(plainMode() ? `${gone} is out of the scene (${backSays(them)})`
      : `deleted ${gone}: ${n.nodes} node(s)${n.zones ? `, ${n.zones} zone(s)` : ""}${routes ? `, taken off ${routes} route(s)` : ""}; saved (${backSays(them)})`);
    await save();
  };
  // Unity's Rename (F2 in the hierarchy, or the name at the top of the Inspector): the object's path, its subtree's and its
  // zones' (layout.json), the camera moves aimed at it (effects.json) and the notes on it (notes.json) follow; saved at
  // once like a duplicate, and ${MOD}Z renames it back. Refused for what the game or the start call finds by path or name
  const startPaths = [ctx.cameraPath, ctx.sunPath, ctx.followPath];
  const literals = new Set<string>();
  for (const text of Object.values(ctx.sources)) for (const m of text.matchAll(/(["'`])([^"'`\\\n]{1,80})\1/g)) literals.add(m[2]);
  /** why this object keeps its name, or null */
  /** the object the Animation window works on: the selection, or the nearest object above it with an Animator (Unity's:
   * a child or a bone chosen, its Animator's clips stay in the window, its properties among theirs) */
  /** the object's Animator (`anim`): a scene object's own entry, a prefab's part's as its prefab gives it (the game's
   * start plays both: a spawned customer's controller lives on its prefab) */
  const animRef = (pn: PlacedNode | null | undefined) => (pn ? (pn.source ?? pn).anim : undefined);
  const animatorOf = (pn: PlacedNode | null): PlacedNode | null => {
    if (!pn) return null;
    for (let x: PlacedNode | null = pn; x; x = x.parentNode) if (animRef(x)?.controller) return x;
    return pn;
  };
  /** why a bone of a model is not edited as an object: its clips pose it */
  const boneWhy = (pn: PlacedNode) => `${short(pn)} is a bone of the model ${pn.bone!.split("/").pop()} (its glb): a clip poses it; turn Record on in the Animation window to key it`;
  const partWhy = (pn: PlacedNode) => (pn.bone ? boneWhy(pn) : "it is part of a prefab");
  const keepsName = (pn: PlacedNode): string | null => {
    if (pn.bone) return boneWhy(pn);
    const pr = protection(pn);
    if (pr.level === "refuse") return pr.why;
    for (const p of startPaths) if (p === pn.path || p.startsWith(pn.path + "/")) return `the game's start names ${p}`;
    if (!pn.parent && ctx.rootNames.includes(short(pn))) return `the game's paths start with ${short(pn)}`;
    for (const p of ctx.staticPaths ?? []) if (p.startsWith(pn.path + "/")) return `the game merges ${p.replace(/\/$/, "")} into one static mesh by its path`;
    if (literals.has(short(pn))) return `the game's code names "${short(pn)}"`;
    if (!pn.source) return "it is part of a prefab (rename the prefab's instance)";
    // a same-named sibling may be renamed (that tells the two apart), unless zones sit under the path they share
    if (sharesZones(layout, pn.source)) return `it and a sibling of the same name have zones under one path (they could not be told apart)`;
    return null;
  };
  /** the references to a renamed object outside layout.json: the camera moves aimed at it, the notes on it */
  /** `one`: a same-named sibling renamed (its place among them, how many keep the name): only its own notes follow, the
   * others renumbered; camera moves and sub emitters naming the shared path stay on the ones that keep it */
  const rebaseRefs = (from: string, to: string, one?: { nth: number; left: number }) => {
    if (one) { const n = notes.rebaseOne(from, to, one.nth, one.left); if (n) notesDirty = true; return { moves: 0, notes: n, subs: 0, planes: 0, comps: 0 }; }
    let moves = 0;
    for (const m of (ctx.effectsFile as { moves?: { target?: string }[] } | undefined)?.moves ?? []) {
      if (m.target && (m.target === from || m.target.startsWith(from + "/"))) { m.target = rebase(m.target, from, to); moves++; }
    }
    if (moves) effectsDirty = true;
    // the screen UI set on it (ui.json `follow`): still on it under its new name
    for (const e of Object.values(screenUi.data.elements)) if (e.follow?.node && (e.follow.node === from || e.follow.node.startsWith(from + "/"))) { e.follow.node = rebase(e.follow.node, from, to); uiDirty = true; }
    const n = notes.rebase(from, to);
    if (n) notesDirty = true;
    // an FX object's Sub Emitters name the FX objects under it by their path from it; its Collision planes, nodes by path
    let subs = 0, planes = 0;
    for (const pn of world.placed) {
      const d = pn.source?.particles;
      if (!isParticleDef(d)) continue;
      const base = pn.source!.path;
      for (const e of d.subEmitters?.emitters ?? []) { const full = `${base}/${e.path}`, moved = rebase(full, from, to); if (moved !== full && moved.startsWith(base + "/")) { e.path = moved.slice(base.length + 1); subs++; } }
      d.collision?.planes?.forEach((q, i, all) => { const moved = rebase(q, from, to); if (moved !== q) { all[i] = moved; planes++; } });
    }
    // the gameplay components name objects by their paths (a pad's Opens, a source's item, a rule's zone and targets, the
    // guide's targets): each one naming the object or something under it follows it (Unity's references hold an object)
    let comps = 0;
    const walk = (v: unknown): unknown => {
      if (typeof v === "string") { const m = v.includes(",") ? v.split(/(\s*,\s*)/).map((x, i) => (i % 2 ? x : rebase(x, from, to))).join("") : rebase(v, from, to); if (m !== v) comps++; return m; }
      if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = walk(v[i]); return v; }
      if (v && typeof v === "object") { for (const k of Object.keys(v)) if (k !== "type") (v as Record<string, unknown>)[k] = walk((v as Record<string, unknown>)[k]); return v; }
      return v;
    };
    for (const node of layout.nodes) if (node.components?.length) { walk(node.components); lastData.set(`comps:${node.path}`, structuredClone(node.components)); }
    // and the prefabs' (a path inside an instance, "./…", stays as it is) and the instances' own values
    for (const list of Object.values(layout.prefabs ?? {})) for (const p of list) if (p.components) walk(p.components);
    for (const list of Object.values(layout.prefabComponents ?? {})) walk(list);
    for (const v of Object.values(layout.prefabVariants ?? {})) for (const o of Object.values(v.overrides ?? {})) if (o.comps) walk(o.comps);
    for (const node of layout.nodes) if (node.overrides) { let any = false; for (const o of Object.values(node.overrides)) if (o.comps) { walk(o.comps); any = true; } if (any) { const pn = world.byPath.get(node.path); if (pn) lastData.set(`compov:${pn.path}`, compOvNow(pn.path)); } }
    if (comps) showComponents();
    return { moves, notes: n, subs, planes, comps };
  };
  const follows = (r: { moves: number; notes: number; subs: number; planes: number; comps?: number }, many = false) => { const also = [r.comps && `${r.comps} component field(s)`, r.moves && `${r.moves} camera move(s)`, r.notes && `${r.notes} note(s)`, r.subs && `${r.subs} sub emitter(s)`, r.planes && `${r.planes} collision plane(s)`].filter(Boolean); return also.length ? ` (${also.join(", ")} follow ${many ? "them" : "it"})` : ""; };
  /** Unity's Find References In Scene: what names these objects or something under them (a component's field, a rule, a
   * timeline track, the Cinemachine Camera's target: whole paths, a "several with commas" field each of its paths; an FX
   * object's Sub Emitters and Collision planes; a camera move aimed at it; a UI element following it). `holder` the object
   * that holds the reference (null: no object holds it, a camera move or a UI element); what is under `skip` is left out
   * (a Delete's: what goes with the deleted ones does not count) */
  const referencesOf = (paths: string[], skip: string[] = []): { holder: string | null; what: string; list?: boolean }[] => {
    const under = (p: string, of: string[]) => of.some((o) => p === o || p.startsWith(o + "/"));
    const hit = (s: string) => s.split(/\s*,\s*/).some((x) => !!x && under(x, paths));
    const any = (v: unknown): boolean => (typeof v === "string" ? hit(v) : Array.isArray(v) ? v.some(any) : v && typeof v === "object" ? Object.entries(v).some(([k, x]) => k !== "type" && any(x)) : false);
    const out: { holder: string | null; what: string; list?: boolean }[] = [], seen = new Set<string>();
    const put = (holder: string | null, what: string, list?: boolean) => { const k = `${holder} ${what}`; if (!seen.has(k)) { seen.add(k); out.push({ holder, what, ...(list ? { list } : {}) }); } };
    for (const pn of world.placed) {
      if (pn.bone || under(pn.path, skip)) continue;
      for (const c of (pn.components ?? []) as unknown as Record<string, unknown>[]) {
        const spec = specOf(String(c.type));
        // (`list`: a route's list of objects, which a Delete closes up rather than leave naming one that is gone)
        for (const [k, x] of Object.entries(c)) { const f = spec?.fields.find((g) => g.key === k); if (k !== "type" && any(x)) put(pn.path, `${spec?.label ?? String(c.type)} › ${f?.label ?? k}`, !!f?.path && Array.isArray(x)); }
      }
      const d = pn.source?.particles;
      if (isParticleDef(d)) {
        if ((d.subEmitters?.emitters ?? []).some((e) => hit(`${pn.path}/${e.path}`))) put(pn.path, "Particle System › Sub Emitters");
        if ((d.collision?.planes ?? []).some((q) => hit(q))) put(pn.path, "Particle System › Collision planes");
      }
    }
    for (const m of (ctx.effectsFile as { moves?: { name?: string; target?: string }[] } | undefined)?.moves ?? []) if (m.target && hit(m.target)) put(null, `camera move ${m.name ?? "(no name)"} aims at it`);
    for (const [k, e] of Object.entries(screenUi.data.elements)) if (e.follow?.node && hit(e.follow.node)) put(null, `UI ${k} follows it`);
    // the game's start call (src/main.ts): the camera it follows, the camera and the sun it finds by path
    const start: [string | undefined, string][] = [[ctx.followPath, "the game camera follows it (the start call)"], [ctx.cameraPath, "the start call's camera"], [ctx.sunPath, "the start call's sun"]];
    for (const [p, what] of start) if (p && hit(p)) put(null, what);
    return out;
  };
  /** the references in a line: "Pad (Unlock Pad › Opens), camera move intro aims at it" */
  const refsLine = (r: { holder: string | null; what: string }[], max = 4) => someNames(r.map((x) => (x.holder ? `${x.holder.split("/").pop()} (${x.what})` : x.what)), max);
  // Unity's drag in the hierarchy: onto a row puts the object under it, onto a row's top or bottom edge before or after
  // it, onto the empty space under the rows at the top level, last. It stays where it is in the world; a new parent
  // changes its path (as a rename: what names it follows; what the game finds by path keeps its place). Saved at once
  // (several rows dragged together: the selection's objects that move themselves, in the hierarchy's order, each where it
  // was in the world, landing together at the drop: one undo step)
  const moveObject = async (path: string | string[], target: string | null, where: "into" | "before" | "after" | "root"): Promise<boolean> => {
    const pns = ([] as string[]).concat(path).map((x) => world.byPath.get(x)).filter((x): x is PlacedNode => !!x);
    const tg = target ? world.byPath.get(target) : null;
    if (!pns.length || (target && !tg)) return false;
    if (refuse()) return false;
    const no = (why: string, x?: PlacedNode) => { panels?.status(`not moved: ${pns.length > 1 && x ? short(x) + ": " : ""}${why}`); return false; };
    // the order they are in the hierarchy (dropped together they keep it)
    const list = pns.filter((x) => !pns.some((y) => y !== x && x.path.startsWith(y.path + "/"))).sort((a, b) => layout.nodes.indexOf(a.source!) - layout.nodes.indexOf(b.source!));
    for (const pn of list) {
      if (!pn.source) return no(partWhy(pn), pn);
      if (ambiguous(layout, pn.source)) return no("it has a sibling with the same name: rename it first", pn);
      if (tg && (tg.path === pn.path || tg.path.startsWith(pn.path + "/"))) return no("not into itself", pn);
    }
    if (tg && !tg.source) return no(`${short(tg)} is part of a prefab`);
    if (tg && ambiguous(layout, tg.source!)) return no(`${short(tg)} has a sibling with the same name`);
    const parent = where === "root" ? null : where === "into" ? tg!.source!.path : tg!.source!.parent;
    // before which sibling: the target (before), the sibling after the target that is not moving (after), none (last)
    const moving = new Set(list.map((x) => x.source!));
    let before: string | null = null;
    if (where === "before") before = tg!.source!.path;
    else if (where === "after") { const sibs = layout.nodes.filter((e) => e.parent === parent && !moving.has(e)); const i = sibs.indexOf(tg!.source!); before = sibs[i + 1]?.path ?? null; }
    if (tg && moving.has(tg.source!)) return no("onto one of the rows being dragged");
    const re = list.filter((x) => x.source!.parent !== parent);
    const names = list.map((x) => x.source!.path.split("/").pop()!);
    if (new Set(names).size < names.length) return no("two of them have the same name");
    const warn: string[] = [];
    for (const pn of re) {
      const keep = keepsName(pn); if (keep) return no(keep, pn);
      const name = pn.source!.path.split("/").pop()!;
      if (layout.nodes.some((e) => !moving.has(e) && e.parent === parent && e.path.split("/").pop() === name)) return no(`${parent ?? "the top level"} already has a ${name}`, pn);
      const pr = protection(pn); if (pr.level !== "ok") warn.push(`${short(pn)} may break the game: ${pr.why}.`);
    }
    const into = parent ? world.byPath.get(parent) : null, pi = into ? protection(into) : { level: "ok" as const, why: "" };
    if (re.length && into && pi.level !== "ok") warn.push(`It goes into ${short(into)}: ${pi.why}.`);
    const what = list.length === 1 ? names[0] : `${list.length} objects`, under = parent ? `under ${parent.split("/").pop()}` : "to the top level";
    if (warn.length && !await ask(`Move ${what} ${under}?\n\n${warn.join("\n")}`, "Move", true)) { panels?.status("not moved"); return false; }
    flush();
    const before0 = formatLayout(layout), changes: PathChange[] = [];
    let refs = { moves: 0, notes: 0, subs: 0, planes: 0, comps: 0 };
    const now: string[] = [];
    // built in the scene as it goes (World.moveLive) when each can be: the save after it is quiet, no reload
    let live = list.every(liveTree);
    const r0 = rebuild;
    for (const pn of list) {
      const from = pn.source!.path, moved = pn.source!.parent !== parent, to = moveNode(layout, world, pn, parent, before);
      if (moved) { const r = rebaseRefs(from, to); refs = { moves: refs.moves + r.moves, notes: refs.notes + r.notes, subs: refs.subs + r.subs, planes: refs.planes + r.planes, comps: refs.comps + r.comps }; changes.push({ from, to }); followRename(from, to); }
      if (moved && live) { if (world.moveLive(from, to, parent)) followData(from, to); else live = false; }
      now.push(moved ? rebase(pn.path, from, to) : pn.path);
    }
    const after = formatLayout(layout);
    if (after === before0) { panels?.status("not moved: it is there already"); return false; }
    const label = re.length ? `move of ${what} ${under}` : `move of ${what} in ${parent?.split("/").pop() ?? "the top level"}`;
    recordFile(before0, after, label, changes.length ? changes : undefined);
    if (live) rebuild = r0;
    structural = true;
    // what was dragged is the selection after it, as Unity selects what it drags (its new parent opened to show it)
    selection = now.map((x) => ({ path: x }) as PlacedNode); selected = selection[selection.length - 1];
    saveState();
    if (live) liveDone();
    const msg = `${re.length ? `moved ${what} ${under}, where ${list.length === 1 ? "it was" : "each was"} in the world` : `moved ${what} ${where === "before" ? "before" : "after"} ${short(tg!)}`}${follows(refs, list.length > 1)}`;
    panels?.status(msg + "; saving…"); carryForSave(`${msg}; saved (${MOD}Z puts ${list.length === 1 ? "it" : "them"} back)`);
    await save();
    return true;
  };
  // Unity's Copy / Paste of objects (⌘C, ⌘V, ⌘⇧V Paste As Child): the selection's objects with their parts, zones and
  // particles; pasted beside the selected object (under its parent) or under it, each with its local values, named
  // "Name (k)" when taken; saved at once, ⌘Z takes them away; the copies selected. The clipboard is this tab's, kept
  // across a save's reload. A copy of what the game looks up is scenery only, as a duplicate is
  const OBJ_KEY = "pk-edit-objects";
  /** Cut (⌘X, Unity's): a UI element chosen, the Canvas's (copied and taken off); scene objects marked (their rows faint)
   * and moved, with their parts, components and what names them, where the next Paste puts them (beside the selected
   * object, under it with Paste As Child, at the top level with nothing selected); nothing changes until then */
  let cutPaths: string[] | null = null;
  const setCut = (paths: string[] | null) => { cutPaths = paths?.length ? paths : null; panels?.refreshTree(); };
  const cutObjects = () => {
    if (canvasUi?.selected()) { canvasUi.cut(); clipUi(canvasUi.held() > 0); return; }
    const list = movers().filter((x) => x.source).filter((x, _i, all) => !all.some((y) => y !== x && x.path.startsWith(y.path + "/")));
    if (!list.length) { panels?.status(selection.length ? `not cut: ${short(selection[0])} is part of a prefab (open the prefab to move it)` : "select the objects to cut first"); return; }
    clipUi(false); setCut(list.map((x) => x.path));
    panels?.status(`cut ${list.length === 1 ? short(list[0]) : `${list.length} objects`}: ${MOD}V moves ${list.length === 1 ? "it" : "them"} beside the selected object, ${MOD}⇧V under it (nothing moves until then)`);
  };
  /** the cut objects moved to where the paste is: true when they moved */
  const pasteCut = async (asChild: boolean, at?: string | null): Promise<boolean> => {
    const paths = (cutPaths ?? []).filter((x) => world.byPath.has(x));
    if (!paths.length) { setCut(null); panels?.status("the cut objects are not in the scene any more"); return false; }
    const target = at !== undefined ? at : selected?.path ?? null;
    if (target && paths.some((x) => target === x || target.startsWith(x + "/"))) { panels?.status(asChild ? "not moved: not into itself (select where it goes)" : "select where the cut objects go (another object), or nothing for the top level"); return false; }
    const ok = await moveObject(paths, target, !target ? "root" : asChild ? "into" : "after");
    if (ok) setCut(null);
    return ok;
  };
  const copyObjects = () => {
    if (canvasUi?.selected()) { canvasUi.copy(); clipUi(canvasUi.held() > 0); return; } // (a UI element chosen: the Canvas's Copy)
    const list = movers().filter((x) => x.source);
    if (!list.length) { panels?.status("select the objects to copy first"); return; }
    const amb = list.find((x) => ambiguous(layout, x.source!));
    if (amb) { panels?.status(`not copied: ${short(amb)} has a sibling with the same name: rename it first`); return; }
    flush();
    const objs = list.sort((a, b) => layout.nodes.indexOf(a.source!) - layout.nodes.indexOf(b.source!)).map((x) => ({ ...copyNode(layout, world, x), driven: protection(x).level !== "ok" }));
    try { sessionStorage.setItem(OBJ_KEY, JSON.stringify(objs)); } catch { /* not kept */ }
    copied = objs; clipUi(false); setCut(null);
    panels?.status(`copied ${list.length === 1 ? short(list[0]) : `${list.length} objects`} (${MOD}V pastes, ${MOD}⇧V as a child)`);
  };
  let copied: (CopiedObject & { driven: boolean })[] | null = null;
  // what ⌘V pastes: the UI elements copied last (the Canvas holds them), else the objects; kept for the session
  let uiClip = false;
  try { uiClip = sessionStorage.getItem("pk-clip-ui") === "1"; } catch { /* none */ }
  const clipUi = (on: boolean) => { uiClip = on; if (on && cutPaths) setCut(null); try { sessionStorage.setItem("pk-clip-ui", on ? "1" : "0"); } catch { /* not kept */ } };
  try { copied = JSON.parse(sessionStorage.getItem(OBJ_KEY) ?? "null"); } catch { /* none */ }
  const pasteObjects = async (asChild: boolean, at?: string | null): Promise<boolean> => {
    if (uiClip && canvasUi) { canvasUi.paste(asChild); return true; } // (UI elements copied last: pasted on the Canvas)
    if (cutPaths) return pasteCut(asChild, at); // (scene objects cut: moved here)
    if (refuse()) return false;
    if (!copied?.length) { panels?.status(`nothing copied: ${MOD}C copies the selected objects`); return false; }
    // beside the selected object (or the row right-clicked), under it as a child; nothing selected: where they came from
    const ref = at !== undefined ? (at ? world.byPath.get(at) ?? null : null) : selected;
    if (ref && !ref.source) { panels?.status(`not pasted: ${short(ref)} is part of a prefab`); return false; }
    const parent = ref ? (asChild ? ref.source!.path : ref.source!.parent) : at === null ? null : copied[0].entries[0].parent ?? null;
    if (parent && !world.byPath.has(parent)) { panels?.status(`not pasted: ${parent} is not in the layout`); return false; }
    flush();
    const before = formatLayout(layout), made = copied.map((c) => pasteNode(layout, world, c, parent));
    for (const m of made) freshCopy(m); // a pasted pad as a duplicated one: the next Step, its hire back to Nothing
    recordFile(before, formatLayout(layout), made.length === 1 ? `paste of ${made[0].split("/").pop()}` : `paste of ${made.length} objects`);
    structural = true;
    selection = made.map((path) => ({ path }) as PlacedNode); selected = selection[selection.length - 1];
    saveState();
    const driven = copied.filter((c) => c.driven).length;
    const msg = `pasted ${made.map((m) => m.split("/").pop()).join(", ")} ${parent ? `under ${parent.split("/").pop()}` : "at the top level"}${driven ? ` (scenery only: the game does not drive ${driven === 1 ? "a copy" : "copies"} of what it looks up)` : ""}`;
    panels?.status(msg + "; saving…"); carryForSave(`${msg}; saved (${MOD}Z takes ${made.length === 1 ? "it" : "them"} away)`);
    await save();
    return true;
  };
  // Unity's Create Empty: a GameObject with nothing on it, a group to drag objects into, named GameObject (… (1) when the
  // name is taken): under the row (Create Empty Child, at its place), or at the top level at the view's centre (Create
  // Empty); Create Empty Parent makes one where the selection is (at the middle of their pivots, under their parent,
  // before the first of them) and moves them into it, each where it was in the world. Saved at once (⌘Z takes it away),
  // the new one selected with its name field open after the reload
  const RENAME_KEY = "pk-edit-rename";
  const made = (path: string, msg: string) => {
    structural = true;
    selection = [{ path } as PlacedNode]; selected = selection[0]; saveState();
    try { sessionStorage.setItem(RENAME_KEY, path); } catch { /* the name field not opened */ }
    panels?.status(msg + "; saving…"); carryForSave(`${msg}; saved (${MOD}Z takes it away)`);
  };
  const createEmpty = async (under: string | null): Promise<boolean> => {
    if (refuse()) return false;
    const pp = under ? world.byPath.get(under) : null;
    if (under && !pp?.source) { panels?.status(`not made: ${under.split("/").pop()} is part of a prefab`); return false; }
    if (pp && ambiguous(layout, pp.source!)) { panels?.status(`not made: ${short(pp)} has a sibling with the same name`); return false; }
    flush();
    const parent = pp ? pp.source!.path : null, before = formatLayout(layout);
    const at = pp ? world.nodes.get(pp.path)!.getAbsolutePosition().clone() : view.pivot.clone();
    const path = addNode(layout, world, parent, "GameObject", at, {});
    const where = `${parent ? ` under ${parent.split("/").pop()}` : plainMode() ? "" : " at the top level"}`;
    // live (Unity's: it is in the scene at once, ⌘S saves it), so five points of a shop are five clicks, not five reloads
    // (A6 measured 8 reloads of ≈ 5 s for one small map); its name field opens at once, to type what it is for
    if (placeLive([path], `new ${path.split("/").pop()}`, `made ${path.split("/").pop()}${where}: type its name, then drag objects into it`)) { panels?.startRename(path); return true; }
    recordFile(before, formatLayout(layout), `new ${path.split("/").pop()}`);
    made(path, `made ${path.split("/").pop()}${where}: an empty group to drag objects into`);
    await save();
    return true;
  };
  /** GameObject › Light: a Point Light 2 u over the view's pivot, or a Spot Light 4 u over it shining down (its forward,
   * +Z, turned to −Y), live as Create Empty is */
  const createLight = (kind: "point" | "spot") => {
    if (refuse()) return false;
    flush();
    const before = formatLayout(layout), at = view.pivot.clone().addInPlace(new Vector3(0, kind === "spot" ? 4 : 2, 0));
    const name = kind === "spot" ? "Spot Light" : "Point Light";
    const path = addNode(layout, world, null, name, at, { ...(kind === "spot" ? { rot: [Math.SQRT1_2, 0, 0, Math.SQRT1_2] } : {}), components: [{ type: "Light", ...LIGHT_DEFAULTS, kind, ...(kind === "spot" ? { range: 9, intensity: 1 } : {}) }] } as never);
    if (placeLive([path], `new ${name}`, `made ${path.split("/").pop()}: its Light in the Inspector (each object lit by its eight nearest and brightest)`)) return true;
    recordFile(before, formatLayout(layout), `new ${name}`); made(path, `made ${name}`); void save();
    return true;
  };
  /** a group's name from the names it will hold: their common first word(s), made plural ("Block 0 0" + "Block 1 0" →
   * "Blocks"); "GameObject" (Unity's) when they share no word */
  const groupName = (names: string[]): string => {
    if (!names.length) return "GameObject";
    const words = names.map((n) => n.trim().split(/\s+/));
    const out: string[] = [];
    for (let i = 0; i < words[0].length; i++) { const w = words[0][i]; if (words.every((x) => x[i] === w)) out.push(w); else break; }
    const base = out.join(" ").replace(/[\s(]+$/, "");
    if (!base || /^\d+$/.test(base)) return "GameObject";
    return names.length > 1 ? `${base}${/s$/i.test(base) ? "" : "s"}` : base;
  };
  const createEmptyParent = async (): Promise<boolean> => {
    if (refuse()) return false;
    const no = (why: string) => { panels?.status(`not grouped: ${why}`); return false; };
    const list = movers().filter((x) => x.source).sort((a, b) => layout.nodes.indexOf(a.source!) - layout.nodes.indexOf(b.source!));
    if (!list.length) return no("select the objects to group first");
    const parent = list[0].source!.parent;
    if (list.some((x) => x.source!.parent !== parent)) return no("the selected objects have different parents (group them under one first)");
    for (const x of list) { if (ambiguous(layout, x.source!)) return no(`${short(x)} has a sibling with the same name: rename it first`); const keep = keepsName(x); if (keep) return no(`${short(x)}: ${keep}`); }
    const warn = list.map((x) => ({ x, pr: protection(x) })).filter((w) => w.pr.level !== "ok");
    if (warn.length && !await ask(`Group ${list.length === 1 ? short(list[0]) : `${list.length} objects`} under a new GameObject?\n\n${warn.map((w) => `${short(w.x)} may break the game: ${w.pr.why}.`).join("\n")}`, "Group", true)) { panels?.status("not grouped"); return false; }
    flush();
    const before0 = formatLayout(layout), first = layout.nodes.indexOf(list[0].source!);
    const c = list.reduce((v, x) => v.addInPlace(world.nodes.get(x.path)!.getAbsolutePosition()), Vector3.Zero()).scaleInPlace(1 / list.length);
    // named after what it holds when their names start alike ("Block 0 0", "Block 0 1" → "Blocks"), else Unity's GameObject
    const path = addNode(layout, world, parent, groupName(list.map((x) => short(x))), c, {});
    // where the first of them was (addNode put it after the parent's last descendant)
    const ne = layout.nodes.find((e) => e.path === path)!;
    layout.nodes.splice(layout.nodes.indexOf(ne), 1); layout.nodes.splice(first, 0, ne);
    // its world matrix (no node yet): its place under the parent, not turned or scaled (Unity's)
    const gp = parent ? world.nodes.get(parent)!.computeWorldMatrix(true) : Matrix.Identity();
    const pw = Matrix.Compose(Vector3.One(), Quaternion.Identity(), Vector3.FromArray(ne.pos)).multiply(gp);
    const changes: PathChange[] = [];
    let refs = { moves: 0, notes: 0, subs: 0, planes: 0, comps: 0 };
    // the group is built in the scene now (World.addLive / moveLive), so the page keeps running; the step itself is a
    // file step, so an undo of it still goes through a reload
    const live = world.canAddLive(ne) && !!world.addLive(ne);
    const names = list.map(short);
    for (const x of list) {
      const from = x.source!.path, to = moveNode(layout, world, x, path, null, pw), r = rebaseRefs(from, to);
      refs = { moves: refs.moves + r.moves, notes: refs.notes + r.notes, subs: refs.subs + r.subs, planes: refs.planes + r.planes, comps: refs.comps + r.comps };
      if (live) world.moveLive(from, to, path);
      changes.push({ from, to }); followRename(from, to);
    }
    recordFile(before0, formatLayout(layout), `group of ${list.length === 1 ? names[0] : `${list.length} objects`}`, changes);
    const msg = `grouped ${names.join(", ")} under ${path.split("/").pop()}, each where it was in the world${follows(refs, list.length > 1)}`;
    if (live) {
      structural = true;
      const made2 = world.byPath.get(path); selection = made2 ? [made2] : []; selected = selection[0] ?? null;
      setSelection(selection, selected); panels?.refreshTree(); panels?.startRename(path);
      panels?.status(`${msg} (not saved: ${MOD}S or Save)`);
      return true;
    }
    made(path, msg);
    await save();
    return true;
  };
  const renameObject = async (path: string, typed: string): Promise<boolean> => {
    const pn = world.byPath.get(path), name = typed.trim();
    if (!pn || name === short(pn)) return false;
    if (refuse()) return false; // a rename saves at once
    const keep = keepsName(pn);
    if (keep) { panels?.status(`not renamed: ${keep}`); return false; }
    const bad = badName(layout, pn.source!, name);
    if (bad) { panels?.status(`not renamed: ${bad}`); return false; }
    const pr = protection(pn);
    if (pr.level === "confirm" && !await ask(`Rename ${short(pn)} to ${name}?\n\nIt may break the game: ${pr.why}.`, "Rename", true)) { panels?.status("not renamed"); return false; }
    flush();
    const was = short(pn), from = pn.source!.path, before = formatLayout(layout);
    const same = layout.nodes.filter((e) => e.path === from), nth = same.length > 1 ? { nth: same.indexOf(pn.source!) + 1, left: same.length - 1 } : undefined;
    const canLive = liveTree(pn), r0 = rebuild;
    const to = renameNode(layout, world, pn, name), refs = rebaseRefs(from, to, nth);
    recordFile(before, formatLayout(layout), `rename of ${was} to ${name}`, { from, to });
    structural = true;
    followRename(from, to);
    // built in the scene now (World.moveLive: the paths under it, its node's name): the save after it is quiet, no reload
    if (canLive && world.moveLive(from, to, pn.parent)) { rebuild = r0; followData(from, to); liveDone(); }
    const msg = `renamed ${was} to ${name}${follows(refs)}`;
    panels?.status(msg + "; saving…"); carryForSave(`${msg}; saved (${MOD}Z renames it back)`);
    await save();
    return true;
  };
  const undoSave = async () => {
    if (refuse()) return;
    if (ctx.option) { panels?.status("Undo save puts back the project's files; this is an option (delete or re-save it instead)"); return; }
    if (unsaved() && !await ask("Undo save reloads the files. There are unsaved edits: lose them?", "Lose them", true)) return;
    leaving = true;
    const kind = { option: null, undo: true }, id = saveStarted(kind);
    const r = await (await fetch("/__edit/undo", { method: "POST", headers: editHeaders(), body: JSON.stringify({ id }) })).json() as { ok: boolean; restored?: string[]; error?: string; locked?: boolean; superseded?: boolean; changed?: string[] };
    saveDone(r.ok ? r.restored! : [], kind);
    if (!r.ok) { leaving = false; if (r.locked) { setLocked(true); refuse(); return; } if (r.superseded) { setSuperseded(true); refuse(); return; } }
    // refused after another writer (Q-S5-1): an AI turn, a Restore or a hand edit changed a file since; nothing was written
    if (!r.ok && r.changed) { panels?.status(`${r.error} (${r.changed.join(", ")})`); return; }
    panels?.status(r.ok ? `restored ${r.restored!.join(", ")} from the last save` : `nothing to undo: ${r.error}`);
  };

  // several FX objects edited as one: what the edit changed in the active one's particles (against the last state seen)
  // written into the others selected
  const fxSnap = new Map<string, unknown>();
  const propagateFx = (path: string): string[] => {
    const def = particlesOf(path); if (!def) return [];
    const changes = changedLeaves(fxSnap.get(path) ?? lastData.get("fx:" + path), def);
    fxSnap.set(path, structuredClone(def));
    const others = selection.map((x) => x.path).filter((p) => p !== path && particlesOf(p));
    if (!changes.length) return others;
    for (const o of others) { applyLeaves(particlesOf(o) as unknown as Record<string, unknown>, changes); fxSnap.set(o, structuredClone(particlesOf(o))); rebuildFx(o); changedFxObjects.add(o); }
    return others;
  };

  // Unity's component menu (the ⋮ at a component's heading): Copy Component, Paste Component Values (into each selected
  // one that has it), Reset; the clipboard is kept across the reload a save makes
  const setClip = (c: Clip) => { clip = c; try { sessionStorage.setItem(CLIP_KEY, JSON.stringify(c)); } catch { /* not kept */ } panels?.status(`copied ${c.kind === "transform" ? "the Transform" : c.kind === "particles" ? "the Particle System" : c.kind === "component" ? `the ${specOf((c.value as ComponentDef).type)?.label ?? "component"}` : "the material"} of ${c.from}`); };
  const savedMaterials = structuredClone(materialDefs) as unknown as Record<string, Record<string, unknown>>;
  /** the selected objects' transforms set to `v` (one undo step) */
  const setTransforms = (v: TRS, what: string) => {
    const steps = selection.filter((x) => world.nodes.get(x.path)).map((x) => { const t = world.nodes.get(x.path)!, before = readTRS(t); applyTRS(t, structuredClone(v)); return { path: x.path, before, after: readTRS(t) }; });
    if (steps.length === 1) record(steps[0].path, steps[0].before, steps[0].after); else if (steps.length) recordMany(steps);
    placePivot(); panels?.refresh(); panels?.status(`${what}: ${steps.length === 1 ? short(selection[0]) : `${steps.length} objects`}, not saved`);
  };
  /** the selected FX objects' particles replaced (one undo step) */
  const setParticles = (make: (p: string) => ParticleDef, what: string) => {
    const paths = selection.map((x) => x.path).filter((p) => particlesOf(p));
    for (const p of paths) { replaceIn(particlesOf(p) as unknown as Record<string, unknown>, make(p) as unknown as Record<string, unknown>); fxSnap.delete(p); rebuildFx(p); changedFxObjects.add(p); }
    recordDataMany(paths.map((p) => "fx:" + p)); panels?.refreshFx();
    panels?.status(`${what}: ${paths.length === 1 ? paths[0].split("/").pop() : `${paths.length} FX objects`}, not saved`);
  };
  /** a material's values replaced, its own name, shader and provenance kept */
  const setMaterial = (name: string, v: Record<string, unknown>, what: string) => {
    // (the other's provenance never comes with its values: one without a `source` stays without)
    const d = defs[name], own = ["shader", "kind", "source"], keep = Object.fromEntries(own.filter((k) => k in d).map((k) => [k, d[k]]));
    replaceIn(d, { ...Object.fromEntries(Object.entries(v).filter(([k]) => !own.includes(k))), ...keep });
    pendingRebuild.add(name); materialsDirty = true; changedMats.add(name); recordData("material:" + name);
    showMats(); panels?.status(`${what}: material ${name}, not saved`);
  };
  const componentMenu = (kind: Exclude<Clip["kind"], "component">, name?: string) => {
    const has = clip?.kind === kind ? null : `copy ${kind === "transform" ? "a Transform" : kind === "particles" ? "a Particle System" : "a material"} first`;
    const n = selection.filter((x) => (kind === "particles" ? particlesOf(x.path) : world.nodes.get(x.path))).length;
    const into = n > 1 ? ` (${n} objects)` : "";
    if (kind === "transform") {
      const t = selNode();
      return [
        { label: "Copy Component", off: t ? null : "nothing selected", run: () => { if (t) setClip({ kind, value: readTRS(t), from: short(selected!) }); } },
        { label: `Paste Component Values${into}`, off: has, run: () => setTransforms(clip!.value as TRS, `pasted the Transform of ${clip!.from}`) },
        { label: `Reset${into}`, off: t ? null : "nothing selected", run: () => setTransforms({ pos: [0, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1] }, "reset the Transform") },
      ];
    }
    if (kind === "particles") {
      const def = selected ? particlesOf(selected.path) : null;
      return [
        { label: "Copy Component", off: def ? null : "no Particle System", run: () => { if (def) setClip({ kind, value: structuredClone(def), from: short(selected!) }); } },
        { label: `Paste Component Values${into}`, off: has, run: () => setParticles(() => structuredClone(clip!.value as ParticleDef), `pasted the Particle System of ${clip!.from}`) },
        { label: `Reset${into}`, off: def ? null : "no Particle System", run: () => setParticles((p) => defaultParticles(particlesOf(p)!.renderer.texture), "reset the Particle System to Unity's defaults") },
        { label: "Remove Component", off: !def ? "no Particle System" : selection.length > 1 ? "select one object" : selected?.source?.particles ? null : "a part of a prefab", run: () => void removeParticles(selected!).catch(failed("remove the Particle System")) },
      ];
    }
    const d = name ? defs[name] : null, kindOf = (v: unknown) => (v as Record<string, unknown> | null)?.kind;
    const fits = has ?? (clip && d && kindOf(clip.value) !== d.kind ? `the copied material is ${kindOf(clip.value)}, this one ${d.kind}` : null);
    return [
      { label: "Copy Material", off: d ? null : "no material", run: () => { if (d && name) setClip({ kind, value: structuredClone(d), from: name }); } },
      { label: "Paste Material Values", off: fits, run: () => setMaterial(name!, structuredClone(clip!.value as Record<string, unknown>), `pasted the values of ${clip!.from}`) },
      { label: "Revert to Saved", off: name && savedMaterials[name] ? null : "not in materials.json", run: () => setMaterial(name!, structuredClone(savedMaterials[name!]), "put back as loaded") },
    ];
  };

  // 8. state that survives the reload after a save: camera, zoom, selection
  function saveState() {
    try { sessionStorage.setItem(STATE_KEY, JSON.stringify({ view: view.state(), selected: selected?.path ?? null, selection: selection.map((x) => x.path), zones: zonesOn, shape: gameFrame.shape, local, center })); } catch { /* storage off */ }
  }
  // `zonesOn` stays the reader's own choice, saved and restored as it always was. Basic simply never draws them: they
  // are a game-maker's view of where a trigger sits, there is no way to edit one there, the word "zones" has been taken
  // out of its messages, and an orange outline on the ground beside a shadow reads as a shadow that came apart (Tyler,
  // 2026-11-19: "shadow bị đứt nét"). Keeping the choice and the drawing apart means Basic does not quietly switch them
  // off for the Advanced editor through the state the two share.
  let zonesOn = true;
  const zonesShown = () => zonesOn && editMode() !== "basic" && gizmoOn("colliders");
  // the Gizmos menu (gizmos.ts): what it switches is drawn again at once (the icons, shapes, routes and footprints read it
  // as they draw; the colliders and the outline are made, so they are shown or made again here)
  onGizmos(() => {
    setZonesVisible(zonesShown());
    clearOutline();
    if (gizmoOn("outline")) outlineMeshes([...new Set(nodesOf(selection).flatMap((n) => n.getChildMeshes(false)))].filter((m) => !m.name.startsWith("edit:")));
  });

  // Unity's scene visibility and pickability (the hierarchy's eye and hand): an object hidden in the edit view, or one a
  // click in the view does not select, with what is under it; the edit mode's own state (kept in this browser), never
  // saved with the data. A mesh belongs to the nearest layout node above it.
  const VIS_KEY = `pk-edit-vis:${location.pathname}`;
  const viewHidden = new Set<string>(), pickLocked = new Set<string>();
  try { const v = JSON.parse(localStorage.getItem(VIS_KEY) ?? "{}") as { hidden?: string[]; locked?: string[] }; for (const p of v.hidden ?? []) viewHidden.add(p); for (const p of v.locked ?? []) pickLocked.add(p); } catch { /* none kept */ }
  const keepVis = () => { try { localStorage.setItem(VIS_KEY, JSON.stringify({ hidden: [...viewHidden], locked: [...pickLocked] })); } catch { /* this page only */ } };
  /** "self": the path itself is in the set; "parent": a row above it is; null: neither */
  const underSet = (set: Set<string>, path: string): "self" | "parent" | null => {
    if (set.has(path)) return "self";
    for (let p = path; p.includes("/"); ) { p = p.slice(0, p.lastIndexOf("/")); if (set.has(p)) return "parent"; }
    return null;
  };
  const wasVisible = new WeakMap<AbstractMesh, boolean>();
  const applyVis = () => {
    const owner = new Map<Node, string>();
    for (const [p, t] of world.nodes) owner.set(t, p);
    for (const m of scene.meshes) {
      if (m.name.startsWith("edit:")) continue;
      let n: Node | null = m, path: string | undefined;
      while (n && !(path = owner.get(n))) n = n.parent;
      if (!path) continue;
      const hide = !!underSet(viewHidden, path);
      if (hide && !wasVisible.has(m)) { wasVisible.set(m, m.isVisible); m.isVisible = false; }
      else if (!hide && wasVisible.has(m)) { m.isVisible = wasVisible.get(m)!; wasVisible.delete(m); }
      m.isPickable = !underSet(pickLocked, path);
    }
  };
  const toggleIn = (set: Set<string>, path: string, what: string) => {
    if (set.has(path)) set.delete(path);
    else { set.add(path); for (const p of [...set]) if (p.startsWith(path + "/")) set.delete(p); } // the row holds its own
    keepVis(); applyVis(); panels?.refreshTree();
    panels?.status(`${path.split("/").pop()}: ${set.has(path) ? what : `no longer ${what}`} (the edit view only, not saved)`);
  };

  // the Scene view's grid (Unity's): 1 u lines, a stronger one each 10 u, on the ground under the view's pivot; the
  // edit view only (the helper layer: the Game view and the game never draw it)
  const GRID_KEY = "pk-edit-grid";
  let gridOn = true;
  try { gridOn = localStorage.getItem(GRID_KEY) !== "0"; } catch { /* default on */ }
  // (its lines Grid Size apart, as Unity's grid is drawn at its Grid Size: made again when that changes)
  const makeGrid = () => {
    // (its lines X's Grid Size apart across, Z's along: the ground's grid as Unity draws it with a size per axis)
    const R = 50, [sx, , sz] = gridSizes(steps), lines: Vector3[][] = [], colors: Color4[][] = [];
    for (let i = -R; i <= R; i++) {
      const major = i % 10 === 0, c = major ? new Color4(0.92, 0.95, 1, 1) : new Color4(0.62, 0.66, 0.7, 1);
      lines.push([new Vector3(i * sx, 0, -R * sz), new Vector3(i * sx, 0, R * sz)], [new Vector3(-R * sx, 0, i * sz), new Vector3(R * sx, 0, i * sz)]);
      colors.push([c, c], [c, c]);
    }
    const g = CreateLineSystem("edit:grid", { lines, colors }, scene);
    g.alpha = 0.5;
    g.layerMask = HELPER_LAYER; g.isPickable = false; g.position.y = 0.01; g.alwaysSelectAsActiveMesh = true;
    if (g.material) g.material.zOffset = -4; // drawn over the ground it lies on, at any distance (no z-fighting)
    g.setEnabled(gridOn);
    return g;
  };
  let grid = makeGrid();
  scene.onBeforeRenderObservable.add(() => { if (grid.isEnabled()) { const [gx, , gz] = gridSizes(steps), mx = gx * 10, mz = gz * 10; grid.position.x = Math.round(view.pivot.x / mx) * mx; grid.position.z = Math.round(view.pivot.z / mz) * mz; } });
  const remakeGrid = () => { grid.dispose(); grid = makeGrid(); };
  const toggleGrid = () => { gridOn = !gridOn; grid.setEnabled(gridOn); try { localStorage.setItem(GRID_KEY, gridOn ? "1" : "0"); } catch { /* this page only */ } panels?.status(gridOn ? "grid shown (the edit view only)" : "grid hidden"); };

  // Unity's 2D mode (the Scene view's 2D button, 2): the view flat on the XY plane; the Rect Tool comes with it, as Unity
  // hands it over in 2D (the tool before it back when the mode ends)
  let toolBefore2d: Mode | null = null;
  const toggle2D = () => {
    if (view.game) { panels?.status("the 2D mode is the Scene view's: switch to the Scene view first"); return; }
    const on = !view.mode2d;
    view.set2D(on);
    if (on && mode !== "rect") { toolBefore2d = mode; setMode("rect"); } else if (!on && toolBefore2d && mode === "rect") { setMode(toolBefore2d); toolBefore2d = null; }
    saveState();
    panels?.status(on ? "2D: the Scene view looks at the XY plane, flat; a drag with the right button or Alt pans; the Rect Tool (T) is in hand" : "3D: the Scene view turns again");
  };
  // Unity's Rect Tool (T, recttool.ts): the selection's bounds as a rectangle facing the view, its corners and sides to
  // resize from the opposite edge, its inside to move; one undo step a drag, as a handle's
  const rect = rectTool({
    scene, canvas, camera: viewCam,
    active: () => mode === "rect" && !view.game && editMode() !== "basic",
    targets: () => nodesOf(selection.length > 1 ? movers() : selected ? [selected] : []).filter(() => !selected?.bone),
    // (2026-11-30 (review): the inside's move now begins from the view's own press, so the selection box that press began
    // is let go, and the click Babylon makes of it where it ends is dropped, as after a surface drag)
    start: () => { press.took = "rect tool"; dropBox?.(); startMove(); }, end: () => endMove(),
    snap: () => (snapNow() ? steps.move : 0),
    takes: () => !snapping,
    dragged: (x, y) => { staleTap = { x, y }; },
  });

  // Unity's GameObject › Move To View, Align With View (⌘⇧F) and Align View to Selected: undoable moves of the selection
  const chosenNodes = () => (selection.length ? selection : selected ? [selected] : []).map((x) => ({ x, t: world.nodes.get(x.path) })).filter((v): v is { x: PlacedNode; t: TransformNode } => !!v.t);
  const moveToView = () => {
    const list = chosenNodes(); if (!list.length) { panels?.status("select an object to move it to the view"); return; }
    const delta = view.pivot.subtract(list[0].t.getAbsolutePosition());
    const steps = list.map(({ x, t }) => { const before = readTRS(t); t.setAbsolutePosition(t.getAbsolutePosition().add(delta)); return { path: x.path, before, after: readTRS(t) }; });
    if (steps.length === 1) record(steps[0].path, steps[0].before, steps[0].after); else recordMany(steps);
    panels?.status(`moved ${steps.length} object(s) to the view's centre`);
  };
  const alignWithView = () => {
    const list = chosenNodes(); if (!list.length) { panels?.status("select an object to align it with the view"); return; }
    const cam = view.camera, camRot = Quaternion.FromEulerAngles(cam.rotation.x, cam.rotation.y, cam.rotation.z);
    const steps = list.map(({ x, t }) => {
      const before = readTRS(t);
      t.setAbsolutePosition(cam.position.clone());
      const pr = (t.parent as TransformNode | null)?.absoluteRotationQuaternion;
      t.rotationQuaternion = pr ? Quaternion.Inverse(pr).multiply(camRot) : camRot.clone();
      t.computeWorldMatrix(true);
      return { path: x.path, before, after: readTRS(t) };
    });
    if (steps.length === 1) record(steps[0].path, steps[0].before, steps[0].after); else recordMany(steps);
    panels?.status(`aligned ${steps.length} object(s) with the view (its position and facing)`);
  };
  // GameObject › Move to Ground (Unity's End key, "drop to floor"): each selected object put down on the first surface
  // under it (another object's mesh: the editor's own, a bone's joint or a handle, left out), its lowest point on it;
  // with nothing under it, on the ground's height (y 0); one undo step
  const moveToGround = () => {
    const list = chosenNodes(); if (!list.length) { panels?.status("select an object to put it on the ground"); return; }
    const mine = new Set<AbstractMesh>(); for (const { t } of list) for (const m of t.getChildMeshes(false)) mine.add(m);
    const steps: { path: string; before: TRS; after: TRS }[] = []; let onSurface = 0;
    for (const { x, t } of list) {
      t.computeWorldMatrix(true);
      const meshes = [...("getTotalVertices" in t ? [t as AbstractMesh] : []), ...t.getChildMeshes(false)].filter((m) => m.isEnabled() && m.isVisible && m.getTotalVertices() > 0);
      let min: Vector3 | null = null, max: Vector3 | null = null;
      for (const m of meshes) { m.computeWorldMatrix(true); const b = m.getBoundingInfo().boundingBox; min = min ? Vector3.Minimize(min, b.minimumWorld) : b.minimumWorld.clone(); max = max ? Vector3.Maximize(max, b.maximumWorld) : b.maximumWorld.clone(); }
      const at = t.getAbsolutePosition(), low = min?.y ?? at.y, top = max?.y ?? at.y;
      const cx = min && max ? (min.x + max.x) / 2 : at.x, cz = min && max ? (min.z + max.z) / 2 : at.z;
      const hit = scene.pickWithRay(new Ray(new Vector3(cx, top + 0.01, cz), new Vector3(0, -1, 0), 1e4), (m) => m.isPickable && m.isEnabled() && m.isVisible && !mine.has(m) && !m.name.startsWith("edit:") && (m.layerMask & 0x0fffffff) !== 0 && !!resolve(m));
      const floor = hit?.hit && hit.pickedPoint ? hit.pickedPoint.y : 0; if (hit?.hit) onSurface++;
      const before = readTRS(t);
      if (Math.abs(floor - low) < 1e-5) continue;
      t.setAbsolutePosition(at.add(new Vector3(0, floor - low, 0))); t.computeWorldMatrix(true);
      steps.push({ path: x.path, before, after: readTRS(t) });
    }
    if (!steps.length) { panels?.status(list.length === 1 ? `${short(list[0].x)} is on the ground already` : "they are on the ground already"); return; }
    if (steps.length === 1) record(steps[0].path, steps[0].before, steps[0].after); else recordMany(steps);
    panels?.status(`${steps.length === 1 ? short(list.find((v) => v.x.path === steps[0].path)!.x) : `${steps.length} objects`} put on the ${onSurface ? "surface under it" : "ground (y 0)"}`);
  };
  // GameObject › Align & Distribute (Blender's and 3ds Max's; Unity has it in ProBuilder): the selected objects lined up on
  // the active one (the one selected last: its left, centre or right edge, bottom, middle or top, back, centre or front),
  // or spread evenly between the two outermost along an axis (their centres the same distance apart, or the gaps between
  // them the same); by their meshes' bounds in the world, a parent and its child both selected moved once; one undo step
  /** an object's bounds in the world: its meshes', else its own place */
  const worldBox = (t: TransformNode) => {
    t.computeWorldMatrix(true);
    let min: Vector3 | null = null, max: Vector3 | null = null;
    for (const m of [...("getTotalVertices" in t ? [t as AbstractMesh] : []), ...t.getChildMeshes(false)]) {
      if (!m.isEnabled() || !m.isVisible || !m.getTotalVertices() || m.name.startsWith("edit:")) continue;
      m.computeWorldMatrix(true); const b = m.getBoundingInfo().boundingBox;
      min = min ? Vector3.Minimize(min, b.minimumWorld) : b.minimumWorld.clone(); max = max ? Vector3.Maximize(max, b.maximumWorld) : b.maximumWorld.clone();
    }
    const at = t.getAbsolutePosition();
    return { min: min ?? at.clone(), max: max ?? at.clone() };
  };
  const AXES = ["X", "Y", "Z"] as const;
  const alignTargets = () => movers().map((x) => ({ x, t: world.nodes.get(x.path) })).filter((v): v is { x: PlacedNode; t: TransformNode } => !!v.t && !!(v.x.source || v.x.prefabNode));
  const shiftAll = (moves: { x: PlacedNode; t: TransformNode; d: Vector3 }[], what: string) => {
    const steps = moves.filter((m) => m.d.lengthSquared() > 1e-10).map(({ x, t, d }) => { const before = readTRS(t); t.setAbsolutePosition(t.getAbsolutePosition().add(d)); t.computeWorldMatrix(true); return { path: x.path, before, after: readTRS(t) }; });
    if (!steps.length) { panels?.status(`${what}: they are there already`); return; }
    if (steps.length === 1) record(steps[0].path, steps[0].before, steps[0].after); else recordMany(steps);
    panels?.status(`${what} (${MOD}Z takes it back)`);
  };
  const alignTo = (axis: 0 | 1 | 2, edge: "min" | "center" | "max") => {
    if (refuse()) return;
    const list = alignTargets(); if (list.length < 2) { panels?.status("Align: select two objects or more (the last one selected stays, the others line up on it)"); return; }
    const ref = list.find((v) => v.x.path === selected?.path) ?? list[list.length - 1], rb = worldBox(ref.t);
    const k = AXES[axis].toLowerCase() as "x" | "y" | "z", at = (b: { min: Vector3; max: Vector3 }) => (edge === "min" ? b.min[k] : edge === "max" ? b.max[k] : (b.min[k] + b.max[k]) / 2), goal = at(rb);
    const moves = list.filter((v) => v !== ref).map((v) => { const d = new Vector3(0, 0, 0); d[k] = goal - at(worldBox(v.t)); return { ...v, d }; });
    const word = axis === 0 ? { min: "left edges", center: "centres", max: "right edges" } : axis === 1 ? { min: "bottoms", center: "middles", max: "tops" } : { min: "backs", center: "centres", max: "fronts" };
    shiftAll(moves, `${moves.length} object(s) lined up on ${short(ref.x)}: their ${word[edge]} along ${AXES[axis]}`);
  };
  const distribute = (axis: 0 | 1 | 2, gaps: boolean) => {
    if (refuse()) return;
    const list = alignTargets(); if (list.length < 3) { panels?.status("Distribute: select three objects or more (the two outermost stay, the others are spread between them)"); return; }
    const k = AXES[axis].toLowerCase() as "x" | "y" | "z";
    const items = list.map((v) => { const b = worldBox(v.t); return { ...v, b, c: (b.min[k] + b.max[k]) / 2, size: b.max[k] - b.min[k] }; }).sort((a, b) => a.c - b.c);
    const first = items[0], last = items[items.length - 1], n = items.length;
    const moves: { x: PlacedNode; t: TransformNode; d: Vector3 }[] = [];
    if (!gaps) {
      const step = (last.c - first.c) / (n - 1);
      items.forEach((it, i) => { const d = new Vector3(0, 0, 0); d[k] = first.c + step * i - it.c; moves.push({ x: it.x, t: it.t, d }); });
    } else {
      const span = last.b.max[k] - first.b.min[k], gap = (span - items.reduce((s, it) => s + it.size, 0)) / (n - 1);
      let edge = first.b.min[k];
      for (const it of items) { const d = new Vector3(0, 0, 0); d[k] = edge - it.b.min[k]; moves.push({ x: it.x, t: it.t, d }); edge += it.size + gap; }
    }
    shiftAll(moves, `${n} objects spread evenly along ${AXES[axis]}: ${gaps ? "the gaps between them" : "their centres"} the same, ${short(first.x)} and ${short(last.x)} where they were`);
  };
  const alignViewToSelected = () => {
    const list = chosenNodes(); if (!list.length) { panels?.status("select an object to look along it"); return; }
    const t = list[0].t, f = t.forward;
    view.pivot.copyFrom(t.getAbsolutePosition());
    view.yaw = Math.atan2(f.x, f.z); view.pitch = Math.asin(Math.max(-1, Math.min(1, -f.y)));
    view.game = false; view.apply(); view.onChange();
    panels?.status(`the view looks along ${list[0].x.path.split("/").pop()}`);
  };

  // the Options tab (options.ts): named copies of the data to try and compare
  const options = buildOptionsPane({
    current: ctx.option ?? null,
    snapshot: () => {
      flush();
      const out: Record<string, string> = { layout: formatLayout(layout), materials: JSON.stringify(materialDefs, null, 1) + "\n", config: JSON.stringify(configDefaults, null, 1) + "\n" };
      if (ctx.effectsFile) out.effects = JSON.stringify(ctx.effectsFile, null, 1) + "\n";
      return out;
    },
    unsaved,
    leaving: () => { leaving = true; },
    status: (t) => panels?.status(t),
    configLabels: { ...Object.fromEntries(ctx.cameraKeys), ...ctx.configLabels },
  });

  // the Notes tab (notes.ts): what the director wants changed, per object, saved for the agent
  const notes = buildNotesPane({
    selected: () => selected?.path ?? null,
    select: (p) => select(editable(world.byPath.get(p))),
    // a note names its object as the layout file does (path, and `nth` among same-named siblings), not by the edit mode's
    // own unique path ("Rock#2"), which the file and the agent do not have
    locate: (p) => {
      const src = world.byPath.get(p)?.source;
      if (!src) return { path: p };
      const same = layout.nodes.filter((e) => e.path === src.path);
      return same.length > 1 ? { path: src.path, nth: same.indexOf(src) + 1 } : { path: src.path };
    },
    resolve: (n) => {
      const src = n.nth ? layout.nodes.filter((e) => e.path === n.path)[n.nth - 1] : undefined;
      if (src) return world.placed.find((pn) => pn.source === src)?.path ?? null;
      if (world.byPath.has(n.path)) return n.path; // also a note written before nth, with the edit mode's "#2"
      return world.placed.find((pn) => pn.source?.path === n.path)?.path ?? null;
    },
    status: (t) => panels?.status(t),
    changed: () => { notesDirty = true; recordData("notes"); panels?.refreshTree(); },
    loaded: () => { lastData.set("notes", notes.snapshot()); panels?.refreshTree(); },
  });
  lastData.set("notes", notes.snapshot());
  effects.forEach((_, i) => lastData.set("effect:" + i, dataNow("effect:" + i)));

  notesRefresh = notes.refresh;
  // the mode's windows before anything reads them: the panels' widths, the Project dock and each window's place are read
  // as they are built, and the address alone (?edit=basic) can be what asks for Basic
  if (editMode() === "basic") enterBasicLayout(); else leaveBasicLayout();
  // Basic <-> Advanced (basic.ts): the same switch as a layout — the mode and its windows written, the page reloaded.
  // Both bars call this one: the Advanced toolbar's "Basic" button and the Basic bar's "Advanced".
  const switchEditMode = async () => {
    const to = editMode() === "basic" ? "advanced" : "basic";
    if (unsaved()) {
      if (!await ask(plainMode()
        ? `Keep what you have changed, then open the Advanced editor?`
        : `Unsaved edits: save them, then open the ${to === "basic" ? "Basic" : "Advanced"} editor? (the page reloads to show it)`, "Save and switch")) return;
      await save(); if (unsaved()) { panels?.status(`the ${to === "basic" ? "Basic" : "Advanced"} editor is not open: some edits are still unsaved (see the line at the bottom right)`); return; }
    }
    setEditMode(to);
    carry(to === "basic"
      ? "the Basic editor: place and replace what the scene uses; Advanced ▸ at the top right has everything else"
      : "the Advanced editor: the hierarchy, the Inspector, components and prefabs are back");
    location.reload();
  };
  const sceneViews = (() => {
      // Unity's Scene view bookmarks: five slots per project in this browser (the camera's pivot, turn, distance, ISO)
      const KEY = `pk-views:${location.host}${location.pathname}`;
      const read = (): (SceneViewState & { label: string } | null)[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.from({ length: 5 }, (_, i) => v[i] ?? null); } catch { return [null, null, null, null, null]; } };
      const write = (v: unknown[]) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* not kept */ } };
      return {
        list: () => read().map((x) => (x ? { label: x.label } : null)),
        save: (slot: number) => {
          if (view.game) { panels?.status("views are the Scene view's: switch to the Scene view first"); return; }
          const v = read(), st = view.state(), what = selected ? `at ${short(selected)}` : `${st.iso ? "ISO" : "Persp"} ${Math.round((st.yaw * 180) / Math.PI)}° · ${Math.round((st.pitch * 180) / Math.PI)}°`;
          v[slot - 1] = { ...st, game: false, label: what }; write(v); panels?.status(`view ${slot} kept (${what}): ${MOD === "⌘" ? "⌥" : "Alt+"}${slot} goes back to it`);
        },
        go: (slot: number) => {
          const x = read()[slot - 1]; if (!x) { panels?.status(`nothing in view ${slot} yet: ${MOD === "⌘" ? "⌥⇧" : "Alt+Shift+"}${slot} keeps the view there`); return; }
          if (view.game) { view.setGame(false, playerTarget()); panels?.setView(false); }
          const { label: _l, ...st } = x; view.restore({ ...st, game: false }); panels?.status(`view ${slot}: ${x.label}`);
        },
        clear: (slot: number) => { const v = read(); v[slot - 1] = null; write(v); panels?.status(`view ${slot} cleared`); },
      };
  })();
  panels = buildPanels({
    textures: ctx.textureUrls, spriteUrls: ctx.spriteUrls ?? ctx.textureUrls,
    noteBadge: (p) => notes.open(p),
    extraTabs: [["Notes", notes.pane], ["Options" + (ctx.option ? ` (${ctx.option})` : ""), options.pane]],
    world, layout, config: configDefaults as Record<string, unknown>, light: layout.render.light as unknown as Record<string, unknown>,
    onMaterial: (name, live) => {
      if (recordLook(name, live)) return;
      // a field's last notice with nothing left to change (a recorded colour put back): not an edit of the material
      if (!live && JSON.stringify(defs[name]) === JSON.stringify(lastData.get(`material:${name}`))) return;
      pendingRebuild.add(name); materialsDirty = true; changedMats.add(name); if (!live) recordData("material:" + name); panels?.status(`material ${name} changed, not saved`);
      // a material's tone group changed: the Lighting tab's list of groups follows
      const tg = typeof defs[name]?.tone === "string" ? defs[name].tone as string : undefined;
      if (!live && tg !== lastToneOf.get(name)) { lastToneOf.set(name, tg); panels?.refreshLight(); } },
    onLight: (live) => { lightChanged(); if (!live) recordData("light"); },
    toonLook: (create) => (create ? (layout.render.toon ??= {}) : layout.render.toon ?? null) as ReturnType<NonNullable<Parameters<typeof buildPanels>[0]["toonLook"]>>,
    toneGroups, onToon: (live) => { toonChanged(); if (!live) recordData("toon"); },
    fog: (create) => (create ? (layout.render.fog ??= { mode: "off" }) : layout.render.fog ?? null) as unknown as Record<string, unknown> | null,
    unityAmbient: () => layout.render.ambient,
    // a new fog: around the game camera's distance to the ground it looks at (0.8× … 1.6×: the far side of the screen hazier
    // than the near; an orthographic view sees the whole scene at much the same distance), fading into the background
    fogDefaults: () => {
      const c = camera.camera, f = c.getDirection(Vector3.Forward()), t = Math.abs(f.y) > 1e-3 ? -c.position.y / f.y : 50, d = Math.max(1, Math.abs(t));
      return { start: Math.round(d * 0.8), end: Math.round(d * 1.6), color: [...(layout.render.camera.bg ?? [0.75, 0.8, 0.85])].slice(0, 3) };
    },
    onFog: (live) => { fogChanged(); if (!live) recordData("fog"); },
    // Unity's Navigation bake settings, in the Gizmos menu under Nav Grid
    navSettings: () => navSettings(layout.render.nav),
    onNav: (v, live) => { layout.render.nav = { ...(layout.render.nav ?? {}), ...v }; navChanged(); if (!live) recordData("nav"); },
    physicsIgnore: () => structuredClone(layout.render.physics?.ignore ?? []),
    onPhysicsIgnore: (pairs) => { layout.render.physics = { ...(layout.render.physics ?? {}), ignore: pairs }; physicsChanged(); recordData("physics"); },
    // Post-processing: a flat view of the playable profile's bloom and grade, written back on each change
    post: () => {
      const p = renderFile.playable ?? {}, g = p.grade ?? {}, b = p.bloom || null;
      return { bloom: !!b, threshold: b ? b.threshold ?? 0.82 : 0.82, weight: b ? b.weight ?? 0.28 : 0.28, exposure: g.exposure ?? 1, contrast: g.contrast ?? 1, saturation: g.saturation ?? 1, temperature: g.temperature ?? 0, tint: g.tint ?? 0, lift: g.lift ?? 0, vignette: g.vignette ?? 0 };
    },
    onPost: (v, live) => {
      renderFile.kind ??= "playable";
      const p = (renderFile.playable ??= {});
      if (v.bloom) p.bloom = { threshold: Number(v.threshold), weight: Number(v.weight) }; else delete p.bloom;
      const NEUTRAL: Record<string, number> = { exposure: 1, contrast: 1, saturation: 1, temperature: 0, tint: 0, lift: 0, vignette: 0 }, g: Record<string, number> = {};
      for (const [k, n] of Object.entries(NEUTRAL)) if (Number(v[k]) !== n) g[k] = Number(v[k]);
      if (Object.keys(g).length) p.grade = g; else delete p.grade;
      renderDirty = true; applyPost();
      if (!live) recordData("render");
    },
    wind: windBox, onWind: (live) => { windChanged(); if (!live) recordData("wind"); },
    lights: () => ({ perObject: String(layout.render.lights?.perObject ?? 8) }),
    // Unity's Color Space: the toon materials made again with it at once; saved with the scene; no undo step (a project
    // setting, picked once: picking the other one takes it back)
    colorSpace: () => ({ colorSpace: layout.render.colorSpace === "Linear" ? "Linear" : "Gamma" }),
    onColorSpace: (v) => { layout.render.colorSpace = v.colorSpace === "Linear" ? "Linear" : "Gamma"; setToonLinear(scene, layout.render.colorSpace === "Linear"); lightDirty = true; panels?.status(`Color Space ${layout.render.colorSpace}, not saved`); },
    lightmapping: () => { const v = { ...LIGHTMAP_DEFAULTS, ...layout.render.lightmapping } as Record<string, unknown>; delete v.data; v.maxSize = String(v.maxSize); return v; },
    onLightmapping: (v, live) => {
      const lm = (layout.render.lightmapping ??= {});
      for (const [key, val] of Object.entries(v)) (lm as Record<string, unknown>)[key] = key === "maxSize" ? Number(val) : val;
      if (!live) { recordData("lightmapping"); bakeUi.show(); }
    },
    bakeBox: bakeUi.box,
    onLights: (v, live) => { layout.render.lights = { perObject: Number(v.perObject) }; lightsChanged(); if (!live) recordData("lights"); },
    shots: SHOTS.map((s) => ({ name: s.name, color: s.color.toHexString() })),
    cameraKeys: ctx.cameraKeys, configSections: ctx.configSections, configHints: ctx.configHints, configLabels: ctx.configLabels, configRanges: ctx.configRanges,
    configSteps: ctx.configSteps, configOrder: ctx.configOrder,
    onCameraSize: fitGame,
    onToggleShots: () => { cams.shotsVisible = !cams.shotsVisible; },
    onSelectPath: (p, add) => (add ? toggleSelect : select)(editable(world.byPath.get(p))),
    // Shift + click in the hierarchy: the rows from the last one clicked to this one (prefab parts as their instance)
    onSelectPaths: (paths, active) => {
      const list = [...new Map(paths.map((p) => editable(world.byPath.get(p))).filter((x): x is PlacedNode => !!x).map((x) => [x.path, x])).values()];
      setSelection(list, editable(world.byPath.get(active)) ?? list[list.length - 1] ?? null);
    },
    onMode: (m) => setMode(m),
    onToggleLocal: () => setLocal(!local),
    onToggleCenter: () => setCenter(!center),
    snapSteps: () => ({ ...steps }),
    onSnapSteps: (st0) => {
      const st: SnapSteps = { ...st0, grid: clampGrid(gridOk(st0.grid) ? st0.grid : steps.grid), ...(st0.gridXYZ ? { gridXYZ: st0.gridXYZ.map((v, i) => clampGrid(gridOk(v) ? v : gridSizes(steps)[i])) as [number, number, number] } : {}) };
      const regrid = JSON.stringify(gridSizes(st)) !== JSON.stringify(gridSizes(steps)); steps = st; try { localStorage.setItem(SNAP_KEY, JSON.stringify(st)); } catch { /* not kept */ } applyGizmoOptions(); if (regrid) remakeGrid(); const g = gridSizes(st); panels?.status(`grid ${g[0] === g[1] && g[1] === g[2] ? g[0] : g.join(" × ")} u; snap steps: move ${st.move} u, rotate ${st.rotate}°, scale ${st.scale}`); },
    onToggleSnap: () => { snap = !snap; applyGizmoOptions(); panels?.setMode(mode, local, snap, center); },
    onUiOnto: (id, path) => { const r = canvasUi?.setOn3D(id, path); if (r === true) panels?.status(`${id} set on ${path.split("/").pop()}: it stands over it (Inspector › Render Mode: World Space puts it in the scene)`); else if (r) panels?.status(r); },
    gridSnap: () => gridSnap,
    onToggleGridSnap: () => {
      gridSnap = !gridSnap; try { localStorage.setItem(GRIDSNAP_KEY, gridSnap ? "1" : "0"); } catch { /* this page only */ }
      applyGizmoOptions(); panels?.setMode(mode, local, snap, center);
      panels?.status(!gridSnap ? "Grid Snapping off" : local ? `Grid Snapping on: it works with Global handles, as Unity's (X switches them)` : `Grid Snapping on: a Move drag lands on the grid, every ${steps.grid} u`);
    },
    onPushToGrid: () => {
      const list = movers().filter((x) => world.nodes.get(x.path)); if (!list.length) { panels?.status("Push to Grid: select an object first"); return; }
      startMove();
      const gs = gridSizes(steps), g = gs.every((v) => v === gs[0]) ? `${gs[0]}` : gs.join(" × ");
      for (const x of list) { const n = world.nodes.get(x.path)!, p = n.getAbsolutePosition(); n.setAbsolutePosition(new Vector3(...([p.x, p.y, p.z].map((v, i) => +(Math.round(v / gs[i]) * gs[i]).toFixed(6)) as [number, number, number]))); n.computeWorldMatrix(true); }
      endMove(); panels?.refresh();
      panels?.status(`Push to Grid: ${list.length} object(s) on the grid (${g} u)`);
    },
    onToggleZones: () => { zonesOn = !zonesOn; setZonesVisible(zonesShown()); saveState(); },
    viewHidden: (p) => underSet(viewHidden, p), onToggleViewHidden: (p) => toggleIn(viewHidden, p, "hidden in the view"),
    pickLocked: (p) => underSet(pickLocked, p), onTogglePickLock: (p) => toggleIn(pickLocked, p, "locked: a click in the view does not select it"),
    gridOn: () => gridOn, onToggleGrid: () => toggleGrid(),
    statsOn: () => statsBox.on(), onToggleStats: () => statsBox.toggle(), onStatsChange: (f) => { statsBox.onToggle = f; },
    onMoveToView: () => moveToView(), onMoveToGround: () => moveToGround(),
    onAlign: (axis, edge) => alignTo(axis, edge), onDistribute: (axis, gaps) => distribute(axis, gaps), onAlignWithView: () => alignWithView(), onAlignViewToSelected: () => alignViewToSelected(),
    onTransform: (v, live) => {
      const p = selected?.path, t = p && world.nodes.get(p); if (!p || !t) return;
      const before = typing.get(p) ?? readTRS(t); applyTRS(t, v);
      if (live) { typing.set(p, before); return; }
      typing.delete(p); record(p, before, readTRS(t));
    },
    onTransformCancel: () => cancelTyping(),
    // a value typed with several objects selected: that one number on every one of them (Unity's multi-object editing)
    onTransformAll: (k, j, value, live) => {
      const steps = selection.filter((x) => world.nodes.get(x.path)).map((x) => {
        const t = world.nodes.get(x.path)!, before = typing.get(x.path) ?? readTRS(t);
        if (k === "rot") {
          const e = (t.rotationQuaternion ?? Quaternion.FromEulerVector(t.rotation)).toEulerAngles().asArray();
          e[j] = (value * Math.PI) / 180;
          t.rotationQuaternion = Quaternion.FromEulerAngles(e[0], e[1], e[2]);
        } else { const v = k === "pos" ? t.position : t.scaling, c = v.asArray(); c[j] = value; v.set(c[0], c[1], c[2]); }
        return { path: x.path, before, after: readTRS(t) };
      });
      if (live) { for (const st of steps) typing.set(st.path, st.before); return; }
      for (const st of steps) typing.delete(st.path);
      if (steps.length) recordMany(steps);
    },
    // (several selected: every one's parent, the active one's last; 2026-12-07, eight pets' Canvases picked from their backgrounds)
    onSelectParent: () => {
      if (selection.length > 1) {
        const ps = [...new Set(selection.map((x) => world.byPath.get(x.path)?.parent).filter((q): q is string => !!q))].map((q) => editable(world.byPath.get(q))).filter((x): x is PlacedNode => !!x);
        const act = selected?.parent ? ps.find((x) => x.path === selected!.parent) ?? null : null;
        if (ps.length) { setSelection(act ? [...ps.filter((x) => x !== act), act] : ps, act ?? ps[ps.length - 1]); return; }
      }
      if (selected?.parent) select(editable(world.byPath.get(selected.parent)));
    },
    // (`live`: typed or dragged: set now, the undo step when it is let go)
    onConfig: (k, v, live) => { (configDefaults as Record<string, unknown>)[k] = v; configDirty = true; if (live) return; recordData("config"); panels?.status("config changed, not saved (applies on play-test)"); },
    onUndo: () => step(undo, redo, "before"),
    onRedo: () => step(redo, undo, "after"),
    onSave: () => void save().catch(failed("save")),
    onPlay: () => void playTest().catch(failed("save")),
    onFrame: frame, onLockView: () => lockView(), viewLocked: () => !!viewLock,
    onActive: (on) => setActiveSelected(on),
    onStatic: (on) => void setStaticSelected(on),
    tags: () => tagsInUse(), onTag: (t) => setTagSelected(t), onObjectLayer: (n) => void setLayerSelected(n).catch(failed("layer")),
    onPreview: (p, inside) => togglePreview(p, inside),
    inactiveInside: (p) => inactiveUnder(p).length,
    isolateOn: () => isolateOn(), onIsolate: () => toggleIsolate(),
    layers: () => layerRows(), onLayerShown: setLayerShown, onLayerLocked: setLayerLocked,
    isPreviewed: (p) => previews.has(p) || previewed.has(p),
    effects: effects.map((e) => ({ name: e.name, kind: e.kind, note: e.note, fields: e.fields, form: e.form })),
    onEffect: (i) => {
      // a camera move shows in the Game view (the game camera): switch to it
      if (effects[i].kind === "move" && !view.game) { view.setGame(true, playerTarget()); panels?.setView(true); }
      return effects[i].run(at()) ?? null;
    },
    onEffectEdit: (i, live) => { effects[i].changed?.(); effectsDirty = true; changedFx.add(effects[i].name); if (!live) recordData("effect:" + i); panels?.status(`camera move ${effects[i].name} changed, not saved`); },
    fxFields: (path) => particlesOf(path) as Record<string, unknown> | null,
    fxRunning: (path) => !!ctx.fx?.started(fxRoot(path)),
    fxStats: (path) => ctx.fx?.stats(path) ?? { alive: 0, time: 0, ageRate: 1 },
    fxMixed: (path) => {
      const def = particlesOf(path), out = new Set<string>();
      for (const x of selection) { const o = x.path !== path ? particlesOf(x.path) : null; if (def && o) for (const [keys] of changedLeaves(def, o)) out.add(keys.join(".")); }
      return out;
    },
    fxChildren: (path) => (ctx.fx?.objectPaths ?? []).filter((p) => p.startsWith(path + "/")).map((p) => p.slice(path.length + 1)),
    meshNames: () => [...new Set(scene.meshes.filter((m) => m.getTotalVertices() > 0 && !/^(fx|edit):/.test(m.name)).map((m) => m.name))].sort(),
    nodePaths: () => world.placed.map((n) => n.path),
    colliderPaths: () => [...new Set(layout.zones.map((z) => z.path))],
    onFxPlay: (path) => { if (!ctx.fx) return null; const root = fxRoot(path); if (ctx.fx.started(root)) { ctx.fx.stop(root); return false; } ctx.fx.restart(root); ctx.fx.playback(root, false, previewSpeed); previewing = root; return true; },
    onFxEdit: (path, live) => {
      // Unity's Resimulate: the effect played through again to where its clock was, the edit applied from the start
      const root = fxRoot(path), was = resimulate && previewing === root && ctx.fx ? ctx.fx.stats(root).time : null;
      rebuildFx(path);
      if (was !== null && was > 0) { ctx.fx!.resimulate(root, was); ctx.fx!.playback(root, false, previewSpeed); }
      changedFxObjects.add(path);
      // several FX objects selected: the same change into each of the others (Unity's multi-object editing)
      const others = propagateFx(path);
      if (!live) recordDataMany(["fx:" + path, ...others.map((o) => "fx:" + o)]);
      panels?.status(`${others.length ? `${others.length + 1} FX objects` : path.split("/").pop()} changed, not saved`); },
    onMaterialsAll: (names, changes, live) => {
      for (const n of names) { if (defs[n]) { applyLeaves(defs[n], changes); pendingRebuild.add(n); changedMats.add(n); } }
      materialsDirty = true;
      if (!live) { recordDataMany(names.map((n) => "material:" + n)); showMats(); }
      panels?.status(`${names.length} materials changed, not saved`);
    },
    componentMenu: (kind, name) => componentMenu(kind, name),
    onNewFx: (under) => void newFx(under).catch(failed("new FX")),
    firstRoot: ctx.rootNames.find((r) => world.nodes.has(r)) ?? null,
    strayEffects: () => strayEffects().map((e) => e.name),
    onMakeFx: () => void makeFxObjects().catch(failed("make FX objects")),
    onToggleView: () => { view.setGame(!view.game, playerTarget()); panels?.setView(view.game); },
    is2D: () => view.mode2d, on2D: () => toggle2D(),
    sceneCamera: () => view.cameraSettings(),
    onSceneCamera: (p) => { if (p) view.setCameraSettings(p); else { view.resetCameraSettings(); panels?.status("Scene Camera reset: Field of View 60, Dynamic Clipping on, speed 10"); } },
    gameShapes: GAME_SHAPES.map(([s, label]) => [s, label]),
    onGameShape: (s) => setGameShape(s as GameShape),
    drawModes: DRAW_MODES, drawMode: () => draw.mode(),
    boneStyles: BONE_STYLES, boneStyle: () => bonesV.style(),
    onBoneStyle: (s) => { bonesV.setStyle(s as BoneStyle); bonesV.show(selection.length === 1 ? characterOf(selected) : null, selected?.bone ? selected.path : null); panels?.status(s === "off" ? "Bones: off (a character's skeleton and IK handles hidden)" : s === "bones" ? "Bones: Unity's bone shapes, IK handles (yellow) on the hands and feet" : "Bones: joints and lines, IK handles (yellow) on the hands and feet"); },
    views: sceneViews,
    onDrawMode: (m) => { draw.set(m as DrawMode); panels?.status(`Draw Mode: ${DRAW_MODES.find(([k]) => k === m)?.[1]} (the Scene view only)${m === "overdraw" ? ": the brighter, the more layers drawn over each other there (the particles not counted)" : ""}`); },
    sceneLighting: () => draw.lighting(),
    onSceneLighting: (on) => { draw.setLighting(on); panels?.status(on ? "Scene view lit as the game" : "Scene view Lighting off: one light from the view, the scene's lights and shadows off (the Game view stays lit)"); },
    sceneEffects: () => draw.effects(),
    onSceneEffects: (e) => { draw.setEffects(e); panels?.status(`Scene view effects: fog ${e.fog ? "on" : "off"}, particles ${e.particles ? "on" : "off"} (the Game view and the play-test show them all)`); },
    onDuplicate: () => void duplicateSelected().catch(failed("duplicate")),
    onDuplicateArray: () => void duplicateArray().catch(failed("duplicate array")),
    onMoveToPool: () => void moveToPool().catch(failed("move to the FX Pool")),
    onReplaceWithPrefab: () => void replaceWithPrefab().catch(failed("replace with a prefab")),
    onShowPrefab: (id) => { if (project.reveal(`assets/prefabs/${id}`)) panels?.status(`${id} in the Project panel (Prefabs): a prefab of this layout, double-click it to select its ${prefabUses(id)} instance(s)`); else panels?.status(`${id} is not in the Project panel`); },
    onDelete: () => void deleteSelected().catch(failed("delete")),
    onRename: (path, name) => renameObject(path, name).catch((e) => { failed("rename")(e); return false; }),
    onMove: (path, target, where) => moveObject(path, target, where).catch((e) => { failed("move")(e); return false; }),
    onCreateEmpty: (under) => void createEmpty(under).catch(failed("create empty")),
    onCut: () => cutObjects(), isCut: (p) => !!cutPaths?.includes(p), onCopy: () => copyObjects(), canPaste: () => (uiClip ? canvasUi?.held() ?? 0 : cutPaths?.length ?? copied?.length ?? 0), uiClip: () => uiClip,
    onPaste: (at, asChild) => void pasteObjects(asChild, at).catch(failed("paste")),
    onCreateEmptyParent: () => void createEmptyParent().catch(failed("create empty parent")),
    keepsName: (path) => { const pn = world.byPath.get(path); return pn ? keepsName(pn) : "not in the layout"; },
    onUndoSave: () => void undoSave(),
    onAssetDrop: (under, where = "into") => { const a = draggedAsset(), meshes = draggedAssets().filter((x) => x.kind === "mesh" || x.kind === "model"); if (a?.kind === "prefab") void placePrefabAt(a.name, under, where).catch(failed("place")); else if (meshes.length) void placeMeshes(meshes, null, under).catch(failed("place")); else if (a?.kind === "material" && under) void assignMaterial(a.name, world.byPath.get(under) ?? null).catch(failed("put the material on")); else if (a?.kind === "audio") dropAudio(a.name, under ? world.byPath.get(under) ?? null : null); else if (a?.kind === "texture") void createSprite(a.name, null, under).catch(failed("place")); },
    sortingLayers: () => sortingLayers(),
    onCreateLight: (kind) => { createLight(kind); },
    colliderOrphans: () => orphanZonePaths().length,
    onMakeColliderObjects: () => makeColliderObjects(),
    onCreateSprite: (under, mask) => void createSprite(null, null, under, !!mask).catch(failed("place")),
    onCreatePrimitive: (kind, under) => void createPrimitive(kind, under).catch(failed("create")),
    onCreateUi: (kind) => { canvasUi?.make(kind); },
    onCreateText: (under) => void createText(under).catch(failed("create the Text")),
    startClip: (p) => startClip(p), onStartClip: (p, c) => void setStartClip(p, c).catch(failed("set the start clip")),
    rigInfo: (p) => rigInfo(p), onRig: (p, m) => void onRig(p, m), avatarInfo: (p) => avatarInfo(p), onAvatar: (p, r) => onAvatar(p, r), selectBoneNamed: (p, n) => selectBoneNamed(p, n), onPose: (p, what) => (what === "stand" ? standPose(p) : standClip(p)),
    armsOut: () => armsOut, setArmsOut: (deg) => { armsOut = Math.max(0, Math.min(60, Math.round(deg))); try { localStorage.setItem("pk-stand-arms", String(armsOut)); } catch { /* this page only */ } },
    fieldTint: () => fieldTint(),
    animClips: (p) => animClips(p), onAnimPlay: (n, loop, speed) => playAnim(n, loop, speed), onAnimStop: () => stopAnim(),
    animState: () => animState(), onAnimSeek: (s) => seekAnim(s),
    prefabInfo: (p) => {
      const pn = world.byPath.get(p) ?? null, id = pn?.source?.prefab ?? null, editing = editingPrefab?.path === p ? editingPrefab.id : null;
      return { id, editing, instances: id ? prefabUses(id) : editing ? prefabUses(editing) : 0, createWhy: id || editing ? "it is a prefab's instance already" : prefabWhy(pn), variant: id ? layout.prefabVariants?.[id]?.base ?? null : null,
        pinnedFrom: id ? layout.prefabPinned?.[id] ?? null : null };
    },
    onCreateVariant: (p) => void createVariant(p).catch(failed("make the prefab variant")),
    onCreatePrefab: () => void createPrefab().catch(failed("make the prefab")),
    onUnpackPrefab: (p) => void unpackPrefab(p).catch(failed("unpack")),
    onOpenPrefab: (p) => void openPrefab(p).catch(failed("open the prefab")),
    onApplyPrefab: () => void applyPrefab().catch(failed("apply the prefab")),
    onCancelPrefab: () => void cancelPrefab().catch(failed("cancel the prefab")),
    onSelectInstances: (p) => selectInstances(p),
    onUpdatePrefab: (p) => void updateFromPrefab(p).catch(failed("update from the prefab")),
    onSelectPart: (p) => select(world.byPath.get(p) ?? null),
    onAnimWindow: () => animWin.toggle(), animWindowOn: () => animWin.isOpen(),
    menuExtra: { importAssets: () => project.importAssets(), openLibrary: () => project.openLibrary(), saveSceneAs: () => project.saveSceneAs(), newFolder: () => project.newFolder(), newMaterial: () => project.newMaterial(), selectAll: () => selectAll(), standardToToon: () => convertStandardToToon(), standardCount: () => standardMats().length },
    onAnimatorWindow: () => animatorWin.toggle(), animatorWindowOn: () => animatorWin.isOpen(),
    onLiveWindow: () => liveWin.toggle(), liveWindowOn: () => liveWin.isOpen(),
    onSceneAssets: () => sceneAssets?.toggle(), sceneAssetsOn: () => !!sceneAssets?.isOpen(),
    onUndoHistory: () => history?.toggle(), undoHistoryOn: () => !!history?.isOpen(),
    onMixer: () => mixerWin?.toggle(), mixerOn: () => !!mixerWin?.isOpen(),
    onLocale: () => localeWin?.toggle(), localeOn: () => !!localeWin?.isOpen(),
    onShaderGraph: () => graphWin?.toggle(), shaderGraphOn: () => !!graphWin?.isOpen(),
    onPrefs: () => prefsWin?.toggle(true),
    onSpriteEditor: () => spriteEd?.toggle(), spriteEditorOn: () => !!spriteEd?.isOpen(),
    componentTypes: (p) => { const x = world.byPath.get(p); return x ? slotsOf(x).map((c) => c.def.type) : []; },
    onSearch: () => search?.open(), onShortcuts: () => help.shortcuts(), onTour: () => help.tour(),
    references: (p) => referencesOf([p]),
    onSelectChildren: (p) => {
      const root = world.byPath.get(p); if (!root) return;
      const list: PlacedNode[] = []; const walk = (n: PlacedNode) => { for (const c of n.children) { const e = editable(c); if (e && !e.bone && !list.includes(e)) list.push(e); walk(c); } };
      walk(root);
      if (!list.length) { panels?.status(`${short(root)} has no children`); return; }
      setSelection(list, list[0]); panels?.status(`selected ${list.length} object(s) under ${short(root)}`);
    },
    onInspector: () => pinWin?.toggle(), inspectorOn: () => !!pinWin?.isOpen(),
    onBrush: () => brush.toggle(), brushOn: () => brush.isOpen(),
    onTimeline: () => timelineWin.toggle(), timelineOn: () => timelineWin.isOpen(),
    // Window › Layout (layouts.ts): a layout is the browser's keys for the panels and windows: written, then the page
    // reloads to show it (unsaved edits saved first, when the director says so)
    layouts: () => [...Object.keys(BUILT_IN).map((name) => ({ name, builtIn: true })), ...Object.keys(savedLayouts()).sort().map((name) => ({ name, builtIn: false }))],
    editMode, onEditMode: () => void switchEditMode().catch(failed("switch the editor")),
    onLayout: (name) => void (async () => {
      const l = layoutByName(name); if (!l) return;
      if (unsaved()) {
        if (!await ask(`Unsaved edits: save them, then switch to the layout ${name}? (the page reloads to show it)`, "Save and switch")) return;
        await save(); if (unsaved()) { panels?.status(`layout ${name} not put back: some edits are still unsaved (see the line at the bottom right)`); return; }
      }
      writeLayout(l); try { sessionStorage.setItem(MSG_KEY, `layout ${name}`); } catch { /* said once */ } location.reload();
    })(),
    onSaveLayout: () => void (async () => {
      const name = (await askText("Save the windows' layout as:", "My layout", "Save"))?.trim();
      if (!name) return;
      if (name in BUILT_IN) { panels?.status(`${name} is a ready layout: choose another name`); return; }
      saveLayout(name, currentLayout()); panels?.status(`layout ${name} saved (Window › Layout)`);
    })(),
    onDeleteLayout: (name) => { deleteLayout(name); panels?.status(`layout ${name} deleted`); },
    onReplaceAsset: (p) => replaceOnSelection(p),
    // the Project panel's Models opened to pick what the selection draws (Tyler: replace one object's model)
    onReplaceModel: (p) => {
      const pn = world.byPath.get(p), why = meshSwapWhy(pn);
      if (why) { panels?.status(`not replaced: ${why}`); return; }
      const fam = pn?.source?.fbx;
      if (fam && project.reveal(`assets/models/${fam}.glb`)) panels?.status(`pick a model in the Project panel, then right-click a mesh of it › Put on the Selection (${selection.length} object${selection.length === 1 ? "" : "s"})`);
      else { project.reveal("assets/models"); panels?.status(`pick a model in the Project panel's Models, then right-click a mesh of it › Put on the Selection`); }
    }, replaceAssetWhy: (p) => replaceWhy(world.byPath.get(p), null),
    isOverridden: (p) => { const pn = world.byPath.get(p); return !!pn && (pn.prefabNode ? !!overridesOf(pn) : !!pn.source?.overrides && Object.keys(pn.source.overrides).length > 0); },
    overrideMenu: (p) => overrideMenu(p),
    overridesList: (p) => overridesList(p),
  });
  /** a UI element the data makes renamed (Unity's: its name is what the rest finds it by): the panel it sits in for what
   * sits in it, and every When → Do rule that names it ("a UI button is pressed", "a UI element",
   * and the older forms of the latter) follow; one undo step for all. Null when done, else why not */
  const renameUi = (from: string, to: string): string | null => {
    to = to.trim();
    const els = screenUi.data.elements;
    if (!els[from]?.make) return "the game's code names this one: it keeps its name";
    if (!to) return "a name is needed";
    if (to === from) return null;
    if (els[to] || screenUi.regs.has(to)) return `${to} is taken`;
    // the entries in their order, this one under its new name; what sits in it, in it still
    const next: typeof els = {};
    for (const [k, e] of Object.entries(els)) { next[k === from ? to : k] = e; if (e.parent === from) e.parent = to; }
    const r = screenUi.regs.get(from);
    screenUi.data.elements = next; // (its place kept: the Canvas list follows this order)
    if (r) { r.el.remove(); screenUi.unregister(from); }
    screenUi.makeAll(); screenUi.applyAll();
    // the rules that name it: the objects' own Events, the prefabs' (their roots' components) and the instances' changes
    // to those
    type Rules = { on: string; target?: string; do?: { do: string; target?: string }[] }[];
    const fixRules = (rules: Rules | undefined) => {
      let hit = false;
      for (const rule of rules ?? []) {
        if (rule.on === "button" && rule.target === from) { rule.target = to; hit = true; }
        for (const a of rule.do ?? []) if ((a.do === "ui" || a.do === "uifill" || a.do === "uishow" || a.do === "uianim") && a.target === from) { a.target = to; hit = true; }
      }
      return hit;
    };
    const fixList = (list: unknown) => { let hit = false; for (const c of (list ?? []) as { type: string; rules?: Rules }[]) if (c.type === "Events" && fixRules(c.rules)) hit = true; return hit; };
    // (the prefabs' rules a data step too, with the rest: 2026-11-30 (review): as a file step of its own, Undo took it first
    // and refused it while the rename was unsaved, and after a Save put the layout's old name back but not ui.json's)
    const keys: DataKey[] = ["ui"];
    lastData.set("prefabcomps", dataNow("prefabcomps")); // (from the prefabs as they are now: other changes to them go by the layout file)
    for (const pn of world.placed) {
      if (fixList(pn.source?.components)) keys.push(`comps:${pn.path}`);
      let ov = false;
      for (const o of Object.values(pn.source?.overrides ?? {})) if (fixRules((o.comps?.Events as { rules?: Rules } | undefined)?.rules)) ov = true;
      if (ov) keys.push(`compov:${pn.path}`);
    }
    let inPrefabs = false;
    for (const list of Object.values(layout.prefabComponents ?? {})) if (fixList(list)) inPrefabs = true;
    if (inPrefabs) { keys.push("prefabcomps"); rebuild = true; }
    uiDirty = true; if (keys.length > 1) { structural = true; layoutBack(); }
    recordDataMany(keys);
    panels?.status(`screen UI: ${from} renamed ${to}${keys.length > 1 ? `, the When → Do rules naming it with it` : ""}, not saved`);
    return null;
  };
  // the screen UI's Canvas (uicanvas.ts): laid out and edited in the Game view's phone frame, saved to assets/ui.json
  canvasUi = uiCanvas({
    nodes: () => world.placed.filter((x) => !x.bone).map((x) => x.path).slice(0, 600),
    // (Free Aspect: the whole view is the screen, as Unity's Game view; it drew no Canvas UI at all, Tyler, 2026-11-30:
    // "UI khi full màn hình không giống với trên device")
    sceneRect: () => (view.game ? null : canvas.getBoundingClientRect()),
    frame: () => { if (!view.game) return null; const c = canvas.getBoundingClientRect(); if (!gameFrame.rect) return gameFrame.shape === "free" && c.width > 40 && c.height > 40 ? new DOMRect(c.left, c.top, c.width, c.height) : null; const [l, t, w, hh] = gameFrame.rect; return new DOMRect(c.left + l, c.top + t, w, hh); },
    safe: () => (view.game && gameFrame.rect ? gameFrame.insets : null),
    toGame: () => { if (!view.game) { view.setGame(true, playerTarget()); panels?.setView(true); } },
    dropWorld: () => { if (selection.length) select(null); },
    images: () => project.allAssets().filter((a) => a.kind === "ui").map((a) => a.name).sort(),
    renderTextures: () => ctx.renderTextures?.names() ?? [],
    fonts: () => project.allAssets().filter((a) => a.kind === "font").map((a) => a.name).sort(),
    changed: (what, live) => {
      uiDirty = true; if (live) return;
      // the money pill deleted or cut (its root panel gone): its Money component's "Show the pill" off with it, in the same
      // undo step, else the game would make the pill again; and on again when it comes back (2026-11-30 (review): a cut
      // pill pasted back kept Show the pill off, and the game hid it). Only as the pill goes or comes: another change (its
      // number following a counter, Show the pill set in the component) leaves the director's choice
      const had = Object.values((lastData.get("ui") as UiFile | undefined)?.elements ?? {}).some((x) => x.pill), money = pillMade ? world.placed.flatMap((x) => slotsOf(x)).find((sl) => sl.def.type === "Money") : undefined;
      const turn = money ? pillHud(had, pillIds().length > 0, (money.def as unknown as MoneyDef).hud !== false) : null;
      if (money && turn) { const k = setCompField(money, "hud", turn === "on"); recordDataMany(["ui", k]); structural = true; layoutBack(); showComponents(); panels?.status(`screen UI: ${what}; the Money component's Show the pill turned ${turn} with it (${MOD}Z brings both back), not saved`); return; }
      recordData("ui"); panels?.status(`screen UI: ${what}, not saved`);
    },
    status: (m) => panels?.status(m),
    chosen: (on) => panels?.setUiChosen(on),
    rename: (from, to) => renameUi(from, to),
    names: eventNames,
    endCard: (kind, play) => previewCard(kind, play),
    hasEndCard: () => previewCard("ask"),
    menu: (items, x, y) => panels?.popMenu(items, x, y),
  });
  panels.mountCanvas(canvasUi.list, canvasUi.inspector);
  applyPost(); // (the saved post-processing on the Game view from the start)
  // the kit's money pill (a Money component's, its pill on): the game makes it as it starts; here it is made too, showing
  // its start, so it is placed on the Canvas with the rest (Pizza draws its own: its pill is off)
  {
    const md = world.placed.flatMap((x) => slotsOf(x)).map((s) => s.def as unknown as Record<string, unknown>).find((d) => d.type === "Money");
    const ui = document.getElementById("ui");
    // Show the pill off: the pill the data holds hidden here too, as the game hides it
    if (md && md.hud === false) for (const id of pillIds()) screenUi.show(id, false);
    if (md && md.hud !== false && ui && !screenUi.regs.has("money")) {
      const icon = String(md.icon ?? ""), font = String(md.font ?? "");
      new Wallet(Number(md.start ?? 0), { parent: ui, icon: screenUi.images[icon] ? icon : "", font: screenUi.fonts[font] ? font : "", iconUrl: screenUi.images[icon] ?? "", face: fontFace(font, screenUi.fonts) });
      // (made into the data now, not by the director: the first undo does not take it away; saved with the next change)
      pillMade = pillIds().length > 0; lastData.set("ui", dataNow("ui")); canvasUi.relist();
    }
  }

  // the Project panel (project.ts): the project's assets; a mesh placed from it, what uses an asset, the writes held
  // while the edit mode may not write (the page reloads after an asset file changes: unsaved edits would go)
  const TEXKEY = /^(tex|texture)$|Tex$/;
  const texturesIn = (v: unknown, out = new Set<string>(), k = ""): Set<string> => {
    if (Array.isArray(v)) v.forEach((x) => texturesIn(x, out, k));
    else if (v && typeof v === "object") for (const [kk, x] of Object.entries(v)) texturesIn(x, out, kk);
    else if (typeof v === "string" && TEXKEY.test(k)) out.add(v);
    return out;
  };
  const familyMeshes = () => new Map([...world.libraries].map(([f, l]) => [f, [...l.meshes.keys()].sort()]));
  const users = (a: Asset): { nodes: PlacedNode[]; lines: string[] } => {
    // a prefab of the layout (the Prefabs folder): its instances, and the variants made from it
    if (a.kind === "prefab") {
      const nodes = world.placed.filter((n) => n.source?.prefab === a.name || n.variant === a.name);
      const vs = Object.entries(layout.prefabVariants ?? {}).filter(([, v]) => v.base === a.name).map(([id]) => `variant ${id}`);
      return { nodes, lines: [...nodes.map((n) => n.path), ...vs] };
    }
    if (a.kind === "mesh" || a.kind === "model") {
      const names = a.kind === "mesh" ? new Set([a.name]) : new Set(familyMeshes().get(a.name) ?? []);
      const nodes = world.placed.filter((n) => n.mesh && names.has(n.mesh) && (a.kind === "model" || !n.fbx || n.fbx === a.family || !world.libraries.has(n.fbx)));
      return { nodes, lines: nodes.map((n) => n.path) };
    }
    if (a.kind === "material") {
      const nodes = world.placed.filter((n) => n.mats?.includes(a.name));
      return { nodes, lines: nodes.map((n) => n.path) };
    }
    if (a.kind !== "texture") return { nodes: [], lines: [] };
    const mats = Object.entries(materialDefs).filter(([, d]) => texturesIn(d).has(a.name)).map(([m]) => m);
    const fx = world.placed.filter((n) => isParticleDef(n.particles) && texturesIn(n.particles).has(a.name));
    const meshes = world.placed.filter((n) => n.mats?.some((m) => mats.includes(m)));
    const bursts = ((ctx.effectsFile as { effects?: { name: string; burst: unknown }[] } | undefined)?.effects ?? []).filter((e) => texturesIn(e.burst).has(a.name)).map((e) => `effect ${e.name}`);
    return { nodes: [...new Set([...meshes, ...fx])], lines: [...mats.map((m) => `material ${m}`), ...fx.map((n) => n.path), ...bursts] };
  };
  // a mesh placed: at the point of the view it was dropped on (what is under it, else the ground y = 0), at the view's
  // pivot (Place in Scene), or under a hierarchy row; its material the one another copy of it has, else the glb's own
  // material's name when the project has it, else the first; saved at once (⌘Z takes it away). A whole model (a glb): a
  // group named after it there, each of its meshes under it at the group's origin (the library's meshes hold where they
  // sat in the file; a converted FBX's sit at their own origin, as Unity's mesh assets do)
  /** several meshes or models dropped together: each placed (side by side, 2 u apart along x), one undo step, one save */
  const placeMeshes = async (list: Asset[], at: { x: number; y: number } | null, under: string | null) => {
    if (list.length === 1) return placeMesh(list[0], at, under);
    if (refuse()) return;
    flush();
    const before = formatLayout(layout), paths: string[] = [];
    for (let i = 0; i < list.length; i++) { const p = await placeMesh(list[i], at, under, (i - (list.length - 1) / 2) * 2); if (p) paths.push(p); }
    if (!paths.length) return;
    if (placeLive(paths, `place ${paths.length} objects`, `placed ${paths.length} objects: ${paths.map((p) => p.split("/").pop()).join(", ")}`)) return;
    recordFile(before, formatLayout(layout), `place ${paths.length} objects`);
    selection = paths.map((path) => ({ path }) as PlacedNode); selected = selection[selection.length - 1];
    made(paths[paths.length - 1], `placed ${paths.length} objects: ${paths.map((p) => p.split("/").pop()).join(", ")}`);
    await save();
  };
  /** zones whose path names no object (an export that left out a collider's empty GameObject: playable 010's 151): drawn,
   * but a click goes through them and the Hierarchy has no row (Tyler, 2026-12-01: a director could not select them) */
  const orphanZonePaths = () => { const have = new Set(layout.nodes.map((n) => n.path)); return [...new Set(layout.zones.map((z) => z.path))].filter((p) => !have.has(p) && !world.byPath.has(p)); };
  /** each zone's wire box on its object (an object made, or one an undo or a redo brought back), else on nothing */
  const reattachZones = () => { for (const zr of zoneRoots) { const t = world.nodes.get(zr.z.path) ?? null; if (zr.root.parent !== t) zr.root.setParent(t); } };
  /** Unity's collider GameObjects made again: for each such zone an empty object at its object's place, turn and scale
   * (the zone's own, in its parent's frame), its missing parents empty objects too; its wire box moved onto it, so a click
   * picks it, the Hierarchy lists it and a move takes the collider along (saved with the zones). One undo step. Not done
   * as the editor opens (kit-wide changes at the opening are the director's choice: Will, bfcf5121) */
  const makeColliderObjects = () => {
    if (refuse()) return;
    // (a collider inside a prefab's part is the prefab's: its object made there would stand in the layout beside the
    // instance's own, a duplicate the World cannot build; left for Open Prefab, said: the second review of 2026-12-03)
    const have = new Set(layout.nodes.map((n) => n.path));
    const inPrefab = (p: string) => { const segs = p.split("/"); for (let k = 1; k < segs.length; k++) { const q = segs.slice(0, k).join("/"); if (!have.has(q) && world.byPath.has(q)) return true; } return false; };
    const all = orphanZonePaths().sort((a, b) => a.split("/").length - b.split("/").length), paths = all.filter((p) => !inPrefab(p)), left = all.length - paths.length;
    if (!paths.length) { panels?.status(left ? `Make Collider Objects: the ${left} collider${left === 1 ? "" : "s"} without an object ${left === 1 ? "is" : "are"} inside a prefab (Open Prefab to make ${left === 1 ? "its" : "their"} objects there)` : "Make Collider Objects: every collider has its object"); return; }
    const made: string[] = [], before = formatLayout(layout);
    for (const p of paths) {
      const segs = p.split("/");
      for (let k = 1; k <= segs.length; k++) {
        const q = segs.slice(0, k).join("/"); if (have.has(q)) continue;
        const parent = k > 1 ? segs.slice(0, k - 1).join("/") : null, z = k === segs.length ? layout.zones.find((x) => x.path === q) : undefined;
        const parentWorld = (parent && world.nodes.get(parent)?.computeWorldMatrix(true)) || Matrix.Identity();
        // the collider's object as the zone keeps it (world), in its parent's frame; a missing parent: at its parent's origin
        const own = z ? Matrix.Compose(new Vector3(...(z.scl as [number, number, number])), new Quaternion(...(z.rot as [number, number, number, number])), new Vector3(...(z.pos as [number, number, number]))) : parentWorld;
        const local = own.multiply(parentWorld.clone().invert()), s = new Vector3(), r = new Quaternion(), t = new Vector3(); local.decompose(s, r, t);
        const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
        const at = Vector3.TransformCoordinates(t, parentWorld);
        const path = addNode(layout, world, parent, segs[k - 1], at, { pos: [r4(t.x), r4(t.y), r4(t.z)], rot: [r4(r.x), r4(r.y), r4(r.z), r4(r.w)], scl: [r4(s.x), r4(s.y), r4(s.z)] });
        have.add(path); made.push(path);
      }
    }
    if (!placeLive(made, `${paths.length} collider object${paths.length === 1 ? "" : "s"} made`, `${paths.length} collider${paths.length === 1 ? "" : "s"} made objects (${made.length - paths.length ? `${made.length - paths.length} empty parent${made.length - paths.length === 1 ? "" : "s"} too; ` : ""}each where its collider is): a click picks them, the Hierarchy lists them`)) {
      // (the World could not build them live: one file step and a save, as a Light made there is; the second review of
      // 2026-12-03: the layout was changed with no undo step and no save)
      recordFile(before, formatLayout(layout), `${paths.length} collider object${paths.length === 1 ? "" : "s"} made`);
      structural = true; carryForSave(`${paths.length} collider${paths.length === 1 ? "" : "s"} made objects; saved (${MOD}Z takes them away)`);
      panels?.status("Make Collider Objects: saving…"); void save().catch(failed("save"));
      return;
    }
    reattachZones();
  };
  // a placement live (Unity's drop: the object is in the scene at once, saved with the next Save): its layout nodes built
  // by the World now, an undo step that takes them away; false when one of them cannot be (a prefab instance, a second
  // copy of a character): that placement saves and reloads as before
  const placeLive = (paths: string[], label: string, msg: string): boolean => {
    const set = new Set(paths), nodes = layout.nodes.filter((n) => [...set].some((p) => n.path === p || n.path.startsWith(p + "/")));
    if (!nodes.length || !nodes.every((n) => world.canAddLive(n))) return false;
    for (const n of nodes) world.addLive(n);
    seedLive(nodes);
    for (const n of nodes) if (n.skinned && n.clip) { const g = world.characterClips.get(n.path)?.find((x) => x.name === n.clip); if (g) { g.start(false, 1, g.from, g.from); g.goToFrame(g.from); g.pause(); } }
    undo.push({ placed: { nodes: structuredClone(nodes), index: layout.nodes.indexOf(nodes[0]) }, label }); redo.length = 0;
    structural = true;
    const list = paths.map((p) => world.byPath.get(p)).filter((x): x is PlacedNode => !!x);
    setSelection(list, list[list.length - 1] ?? null);
    panels?.refreshTree();
    panels?.status(`${msg} (${unsaidSave("takes it away")})`);
    return true;
  };
  /** the recorded state of nodes built live, as the page's own are recorded as it opens (2026-11-30 (review): a live
   * Duplicate's copy had none, so its first component edit recorded nothing before it, and ⌘Z wiped its components) */
  const seedLive = (nodes: LayoutNode[]) => {
    for (const n of nodes) for (const k of [`comps:${n.path}`, `audio:${n.path}`, `alayers:${n.path}`, ...(n.prefab ? [`compov:${n.path}`] : []), ...(particlesOf(n.path) ? [`fx:${n.path}`] : [])] as DataKey[]) lastData.set(k, dataNow(k));
  };
  /** whether a Hierarchy change (a rename, a move, a delete) can be built in the scene as it stands, so it saves quietly
   * instead of reloading the editor: no same-named sibling (its path carries "#k"), nothing under it the page sets up by
   * path as it opens (a character, particles, a light, a camera, an animator, a screen canvas). (2026-12-06, a game
   * trial: each duplicate, rename, delete and prefab drop reloaded the editor, 5–8 s, the tree folded again) */
  const liveTree = (pn: PlacedNode) => !!pn.source && pn.path === pn.source.path && world.placed.every((n) => (n.path !== pn.path && !n.path.startsWith(pn.path + "/"))
    || !(n.skinned || n.bone || n.rig || n.particles || n.fx || n.light || n.camera || n.animator || n.animation || n.canvas || n.ui || particlesOf(n.path)));
  /** the recorded data of an object renamed or moved live, and of those under it, follows its path */
  const followData = (from: string, to: string) => {
    for (const [k, v] of [...lastData]) { const i = k.indexOf(":"), q = k.slice(i + 1); if (i > 0 && (q === from || q.startsWith(from + "/"))) { lastData.delete(k); lastData.set((k.slice(0, i + 1) + to + q.slice(from.length)) as DataKey, v); } }
  };
  /** after a Hierarchy change built live: the selection on the World's nodes again, the zones on their objects, the tree */
  const liveDone = () => {
    const l = selection.map((x) => world.byPath.get(x.path)).filter((x): x is PlacedNode => !!x);
    setSelection(l, l.find((x) => x.path === selected?.path) ?? l[l.length - 1] ?? null);
    reattachZones(); panels?.refreshTree();
  };
  const unplaceLive = (p: { nodes: LayoutNode[] }) => {
    const paths = new Set(p.nodes.map((n) => n.path)), roots = p.nodes.filter((n) => !n.parent || !paths.has(n.parent));
    if (selection.some((x) => paths.has(x.path))) select(null);
    // (a zone's wire box under an object taken away is the zone's: let go of it first, so it is not disposed with the object)
    for (const zr of zoneRoots) { const par = zr.root.parent as TransformNode | null; if (par && [...paths].some((q) => { const t = world.nodes.get(q); return !!t && (par === t || par.isDescendantOf(t)); })) zr.root.setParent(null); }
    for (const r of roots) world.removeLive(r.path);
    for (let i = layout.nodes.length - 1; i >= 0; i--) if (paths.has(layout.nodes[i].path)) layout.nodes.splice(i, 1);
    for (const x of paths) dirty.delete(x);
    structural = true; panels?.refreshTree();
  };
  const replaceLive = (p: { nodes: LayoutNode[]; index: number }) => {
    const copies = structuredClone(p.nodes);
    layout.nodes.splice(Math.min(p.index, layout.nodes.length), 0, ...copies);
    for (const n of copies) world.addLive(n);
    reattachZones();
    seedLive(copies);
    structural = true;
    const roots = copies.filter((n) => !n.parent || !copies.some((m) => m.path === n.parent)).map((n) => world.byPath.get(n.path)).filter((x): x is PlacedNode => !!x);
    setSelection(roots, roots[roots.length - 1] ?? null);
    panels?.refreshTree();
  };
  /** where an object dropped at a point of the window stands: on what is under the pointer, else on the ground (y = 0);
   * null off both (the same for the drag's preview and the drop, so the object lands where it was shown) */
  /** the surface under a point (another object's mesh; the editor's own and the characters' left out), else the ground */
  const groundUnder = (p: Vector3) => {
    const hit = scene.pickWithRay(new Ray(new Vector3(p.x, p.y + 0.01, p.z), new Vector3(0, -1, 0), 1e4), (m) => m.isPickable && m.isEnabled() && m.isVisible && !m.name.startsWith("edit:") && (m.layerMask & 0x0fffffff) !== 0 && !(m as AbstractMesh).skeleton && !!resolve(m));
    return hit?.hit && hit.pickedPoint ? hit.pickedPoint.y : 0;
  };
  // the project's provenance lines (assets/provenance.json), to tell which material an import made for a model
  let provenance: Record<string, string> = {};
  void fetch("/assets/provenance.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : {})).then((j) => { provenance = j as Record<string, string>; }).catch(() => {});
  /** a model's mesh's material name in its glb (the loader leaves the materials out, so a mesh's own .material is empty:
   * the name is read from the file as it loads) */
  const glbMaterial = (family: string, mesh: string): string | undefined => {
    const l = world.libraries.get(family);
    return l?.meshes.get(mesh)?.material?.name ?? l?.materials?.get(mesh);
  };
  /** the material an import made for a model (the Asset Library's: a texture of the same import line, on a material no
   * object uses yet), or none */
  const importedMaterial = (model: string): string | null => {
    const line = provenance[`models/${model}.glb`]; if (!line) return null;
    const texs = new Set(Object.entries(provenance).filter(([k, v]) => v === line && k.startsWith("textures/")).map(([k]) => k.slice(9).replace(/\.[^.]+$/, "").split("/").pop()!));
    if (!texs.size) return null;
    const used = new Set(world.placed.flatMap((n) => n.mats ?? []));
    return Object.entries(materialDefs).find(([n, d]) => !used.has(n) && typeof (d as { tex?: string }).tex === "string" && texs.has((d as { tex?: string }).tex!))?.[0] ?? null;
  };
  /** the nearest spot to `p` (itself, then rings 1.5 m apart, 8 to a ring) where the first surface down is the project's
   * static ground (its staticPaths: Map/Ground…), not an object standing there; null when the project names no static
   * ground, or none is free within 6 m */
  const freeSpot = (p: Vector3): Vector3 | null => {
    const stat = ctx.staticPaths ?? []; if (!stat.length) return null;
    const pickOk = (m: AbstractMesh) => m.isPickable && m.isEnabled() && m.isVisible && !m.name.startsWith("edit:") && (m.layerMask & 0x0fffffff) !== 0;
    for (const r of [0, 1.5, 3, 4.5, 6]) for (let i = 0; i < (r ? 8 : 1); i++) {
      const a = (i / 8) * Math.PI * 2, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      const hit = scene.pickWithRay(new Ray(new Vector3(x, p.y + 60, z), new Vector3(0, -1, 0), 1e4), pickOk);
      if (!hit?.hit || !hit.pickedMesh || !hit.pickedPoint) continue;
      const node = meshNode(hit.pickedMesh), path = node?.path ?? "";
      if (!(hit.pickedMesh as AbstractMesh).skeleton && stat.some((sp) => path.startsWith(sp))) return new Vector3(x, hit.pickedPoint.y, z);
    }
    return null;
  };
  /** the colour texture an import brought with a model (the same import line: its FBX and PNG dropped together), its
   * name, for the material made for it; one named as a colour map first (_D, Diffuse, Albedo, BaseColor) */
  const importedTexture = (model: string): string | null => {
    const line = provenance[`models/${model}.glb`]; if (!line) return null;
    const texs = Object.entries(provenance).filter(([k, v]) => v === line && k.startsWith("textures/")).map(([k]) => k.slice(9).replace(/\.[^.]+$/, "").split("/").pop()!);
    return texs.find((t) => /(_D|_Diffuse|_Albedo|_BaseColor|_Base|_Color)$/i.test(t)) ?? texs.find((t) => !/(_N|_Normal|_M|_R|_AO|_Mask)$/i.test(t)) ?? null;
  };
  const dropPoint = (at: { x: number; y: number }): Vector3 | null => {
    const r = canvas.getBoundingClientRect(), x = at.x - r.left, y = at.y - r.top;
    const hit = scene.pick(x, y, (m) => m.isEnabled() && m.isVisible && m.isPickable, false, viewCam());
    if (hit?.pickedPoint) return hit.pickedPoint.clone();
    const ray = scene.createPickingRay(x, y, null, viewCam());
    if (Math.abs(ray.direction.y) > 1e-6) { const t = -ray.origin.y / ray.direction.y; if (t > 0) return ray.origin.add(ray.direction.scale(t)); }
    return null;
  };
  /** `shift`: a batch's place along x (placeMeshes: the node is made, no undo step or save of its own); its path */
  const placeMesh = async (a: Asset, at: { x: number; y: number } | null, under: string | null, shift?: number): Promise<string | void> => {
    const batch = shift !== undefined;
    if (!batch && refuse()) return;
    const pp = under ? world.byPath.get(under) : null;
    if (under && !pp?.source) { panels?.status(`not placed: ${under.split("/").pop()} is part of a prefab`); return; }
    if (pp && ambiguous(layout, pp.source!)) { panels?.status(`not placed: ${short(pp)} has a sibling with the same name`); return; }
    if (!batch) flush();
    let where = pp ? world.nodes.get(pp.path)!.getAbsolutePosition().clone() : view.pivot.clone();
    if (at) where = dropPoint(at) ?? where;
    // Place in Scene at the view's centre: down on the surface under it (the centre may be a bone's or a hand's height),
    // moved to the nearest free spot of the static ground when something stands there (the player's vehicle, a crate)
    else if (!pp) { const free = freeSpot(where); if (free) where = free; else where.y = groundUnder(where); }
    /** the white material a new object takes when nothing else fits — Unity's Default-Material (Tyler: "các khối default
     * nên có material default màu trắng thay vì gắn material lung tung như này"; it used to take whichever material
     * materials.json happened to list first, so a new Cube came out as a kitchen counter). Made once, M_Default, the
     * project's own kind (toon where the project's materials are toon, so it is lit like the rest), saved with the object. */
    const defaultMaterial = (): string => {
      const had = Object.keys(materialDefs).find((n) => n === "M_Default");
      if (had) return had;
      // a plain white Toony Colors material (the one shader the editor makes, 2026-11-30): a fresh one, never a copy of a
      // toon one without its texture, which went through a path the toon plugin does not take (the game threw "ToonPlugin
      // of undefined" and the fade rule stopped working)
      const def = newToon();
      def.source = "made in the editor: the white material a new object takes (Unity's Default-Material)";
      materialDefs["M_Default"] = def as unknown as (typeof materialDefs)[string]; materialsDirty = true; changedMats.add("M_Default");
      return "M_Default";
    };
    const matsOf = (family: string, mesh: string) => {
      const copy = world.placed.find((n) => n.mesh === mesh && n.mats?.length);
      const own = glbMaterial(family, mesh);
      // its own material, else another copy's, else the white default — never whichever material happens to be first
      return { copied: !!copy, mats: copy?.mats ?? [own && own in materialDefs ? own : defaultMaterial()] };
    };
    if (batch) where = where.add(new Vector3(shift, 0, 0));
    const parent = pp ? pp.source!.path : null, before = formatLayout(layout);
    let path: string, note = "";
    // a character (a model with a skin the start call loads as one): one node naming its rig, its start clip the idle one
    const rigOf = [...(ctx.rigs ?? new Map<string, CharacterRig>())].find(([key, r]) => a.kind === "model" ? r.family === a.name : key === a.name && r.family === a.family);
    if (rigOf) {
      // (its key names it by file and mesh, "Hero/Body", the start call's name no other file has; its object takes the mesh's)
      const [key, r] = rigOf, there = world.placed.filter((n) => n.source?.skinned && ctx.rigs?.get(n.rig ?? n.mesh ?? "") === r).length;
      const keyName = key.includes("/") ? key.slice(key.indexOf("/") + 1) : key;
      // its own material when materials.json has it; else one made for it (M_<name>, white, the project's kind: toon when its
      // materials are, so it is lit as the scene is; a texture picked in the Material tab after), never a ground's
      // its own material when materials.json has it; else the one its import made for it (the Asset Library's material
      // with its texture: a character's glb keeps no material); else one made for it
      const own0 = r.meshes[0]?.material?.name, own = own0 && own0 in materialDefs ? own0 : importedMaterial(r.family ?? key) ?? own0; let made = "";
      if (!(own && own in materialDefs)) {
        // another character's toon material first (its soft ramp and light shadow suit a character: a ground's hard ramp
        // and dark shadow left a dark-clothed Thief black), else the project's first toon one
        const charMat = world.placed.filter((n) => n.skinned).map((n) => n.mats?.[0]).find((m): m is string => !!m && materialDefs[m]?.kind === "toon");
        const toon = (charMat ? materialDefs[charMat] : undefined) ?? Object.values(materialDefs).find((d) => d.kind === "toon"), stem = `M_${key.replace(/[^A-Za-z0-9_]/g, "_")}`;
        made = stem; for (let k = 2; made in materialDefs; k++) made = `${stem} ${k}`;
        const def = (toon ? structuredClone(toon) : newToon()) as Record<string, unknown>;
        // its own texture when the import brought one with it (an FBX and its PNG dropped together), else none (white)
        const tex = importedTexture(r.family ?? key);
        if (tex) def.tex = tex; else delete def.tex;
        def.color = [1, 1, 1]; if (def.st) def.st = [1, 1, 0, 0]; // its own texture's whole, not the copied one's tiling
        def.source = `made in the editor for the character ${key} (its glb holds no material of materials.json)`;
        materialDefs[made] = def as unknown as (typeof materialDefs)[string]; materialsDirty = true; changedMats.add(made);
      }
      const mats = own && own in materialDefs ? [own] : [made];
      const names = (r.clips ?? []).map((g) => g.name), clip = names.find((n) => /idle/i.test(n)) ?? names[0];
      // as Unity's export has it (world.ts placeCharacter): the character's object, its skinned mesh a child naming the rig
      path = addNode(layout, world, parent, a.kind === "model" ? a.name : keyName, where, {});
      addNode(layout, world, path, keyName, Vector3.Zero(), { rig: key, skinned: true, ...(mats.length ? { mats } : {}), ...(clip ? { clip } : {}) });
      note = ` as a character${there ? ` (copy ${there + 1}: each its own skeleton and clips)` : ""}${clip ? `, playing ${clip} from the start (Inspector › Animation: Plays at start)` : ""}${made ? `, with a material made for it, ${made}${materialDefs[made]?.tex ? ` on its texture ${materialDefs[made].tex}` : " (give it a texture in the Material tab)"}` : ""}`;
    } else if (a.kind === "model" && [...(world.libraries.get(a.name)?.meshes.values() ?? [])].some((m) => m.skeleton)) {
      panels?.status(`not placed: ${a.name} has a skin but the start call does not load it as a character (its \`characters\` list; the starter's takes riggedModels from the manifest)`); return;
    } else if (a.kind === "model") {
      const meshes = [...(world.libraries.get(a.name)?.meshes.keys() ?? [])];
      if (!meshes.length) { panels?.status(`not placed: ${a.name}'s meshes are not loaded (the start call's families do not name ${a.name})`); return; }
      path = addNode(layout, world, parent, a.name, where, {});
      // (the group is not in the scene yet: its children's place is given in its own space, its origin)
      // each part at its place in the model (fbx2glb.py: Unity's, on its own pivot; none, an older glb: the origin, its
      // vertices then in the file's space). One mesh is the model itself: Unity folds a lone node into the prefab's root
      const places = world.libraries.get(a.name)?.places;
      for (const m of meshes) {
        const { mats } = matsOf(a.name, m), pl = meshes.length > 1 ? places?.get(m) : undefined;
        addNode(layout, world, path, m, Vector3.Zero(), { mesh: m, fbx: a.name, ...(pl ? { pos: pl.pos, rot: pl.rot, scl: pl.scl } : {}), ...(mats.length ? { mats } : {}) });
      }
      note = ` (${meshes.length} mesh${meshes.length > 1 ? "es" : ""} under it)`;
    } else {
      const { copied, mats } = matsOf(a.family ?? "", a.name);
      // a shape is named by its kind ("Stairs"), not by its numbers ("Stairs(n=5)")
      path = addNode(layout, world, parent, a.family === "builtin" ? parseShape(a.name)?.type ?? a.name : a.name, where, { mesh: a.name, fbx: a.family, ...(mats.length ? { mats } : {}) });
      note = copied || editMode() === "basic" ? "" : mats.length ? ` with ${mats[0]} (no copy of it to take a material from)` : "";
    }
    if (batch) return path;
    if (placeLive([path], `place ${a.name}`, `placed ${a.name}${parent ? ` under ${parent.split("/").pop()}` : plainMode() ? "" : " at the top level"}${note}`)) return path;
    recordFile(before, formatLayout(layout), `place ${a.name}`);
    made(path, `placed ${a.name}${parent ? ` under ${parent.split("/").pop()}` : plainMode() ? "" : " at the top level"}${note}`);
    await save();
    return path;
  };
  // the Project panel's materials (Unity's Create › Material, Duplicate, Rename, Delete, and a material dropped on an
  // object): materials.json and the layout written by one Save, as the material tab's edits are
  const MAT_NAME = /^[A-Za-z0-9_][A-Za-z0-9_ .()-]{0,63}$/;
  const namedInCode = async (name: string): Promise<string[]> => {
    try { const j = await (await fetch(`/__assets/incode?name=${encodeURIComponent(name)}`, { headers: { "x-pk-edit": "1" } })).json() as { files?: string[] }; return j.files ?? []; } catch { return []; }
  };
  const eachNode = (f: (n: LayoutNode) => void) => { for (const n of layout.nodes) f(n); for (const list of Object.values(layout.prefabs ?? {})) for (const n of list) f(n); };
  /** the project's rule for material names: M_<what it is>, the name of its texture when it has one (M_WoodBox) */
  const withPrefix = (n: string) => (/^M_/.test(n) ? n : `M_${n.replace(/^M[_ ]?/i, "")}`);
  /** a texture's material name: M_ and the texture's name without its T_ and its kind (T_WoodBox_D → M_WoodBox; the
   * texture rule: T_<name>_D diffuse, _N normal, _SM smoothness + metallic) */
  const fromTexture = (tex: string) => `M_${tex.replace(/^T_/, "").replace(/_(D|N|SM)$/, "")}`;
  const createMaterial = async (base: string | null, tex: string | null = null, made?: { name: string; def: Record<string, unknown>; exact?: boolean }): Promise<string | null> => {
    if (refuse()) return null;
    const baseTex = base ? (materialDefs[base]?.tex ?? null) : null;
    // exact: the name a model's file gives its meshes (the Asset Library's GLB): kept as it is, or a mesh placed from the
    // model looks for "Counter" and finds only "M_Counter" (M_Default, white, in its place)
    const stem = made ? (made.exact ? made.name : withPrefix(made.name)) : tex ? fromTexture(tex) : base ? withPrefix(base) : baseTex ? fromTexture(baseTex) : "M_New";
    let name = stem; for (let i = 2; name in materialDefs; i++) name = `${stem} ${i}`;
    // made: a definition read elsewhere (the Asset Library's reading of a Unity material), its source line its own
    const def = made ? structuredClone(made.def) : base && materialDefs[base] ? structuredClone(materialDefs[base]) : newToon(tex ? { tex } : {});
    if (!made) (def as Record<string, unknown>).source = base ? `a copy of ${base}, made in the editor` : tex ? `made in the editor from the texture ${tex}` : "made in the editor";
    materialDefs[name] = def as (typeof materialDefs)[string];
    materialsDirty = true; changedMats.add(name);
    // a mesh of that model placed before this material was made takes it now. An import's reload comes first and its
    // materials a moment after, so a pine tree put in in that moment kept M_Default and stayed white for good
    if (made) {
      const before = formatLayout(layout); let moved = 0;
      eachNode((n) => { if (n.mesh && n.fbx && n.mats?.length === 1 && n.mats[0] === "M_Default" && glbMaterial(n.fbx, n.mesh) === made.name) { n.mats = [name]; moved++; } });
      if (moved) { recordFile(before, formatLayout(layout), `${name} put on the ${moved} object${moved === 1 ? "" : "s"} placed before it was made`); structural = true; }
    }
    await save();
    return name;
  };
  const renameMaterial = async (from: string, to: string): Promise<boolean> => {
    to = withPrefix(to.trim());
    if (refuse() || !(from in materialDefs) || to === from) return false;
    if (!MAT_NAME.test(to)) { panels?.status(`not renamed: "${to}": letters, digits, _ - . ( ) and spaces only, 64 at most`); return false; }
    if (to in materialDefs) { panels?.status(`not renamed: a material ${to} is there already`); return false; }
    const code = await namedInCode(from);
    if (code.length) { panels?.status(`not renamed: the code names ${from} (${code.join(", ")}): rename it there, then here`); return false; }
    flush();
    const before = formatLayout(layout);
    const defs2 = Object.fromEntries(Object.entries(materialDefs).map(([k, v]) => [k === from ? to : k, v]));
    for (const k of Object.keys(materialDefs)) delete materialDefs[k];
    Object.assign(materialDefs, defs2);
    eachNode((n) => { if (n.mats?.includes(from)) n.mats = n.mats.map((m) => (m === from ? to : m)); });
    const after = formatLayout(layout);
    if (after !== before) { recordFile(before, after, `material ${from} renamed`); structural = true; }
    materialsDirty = true; changedMats.add(to);
    await save();
    return true;
  };
  const deleteMaterial = async (name: string): Promise<boolean> => {
    if (refuse() || !(name in materialDefs)) return false;
    let used = 0; eachNode((n) => { if (n.mats?.includes(name)) used++; });
    if (used) { panels?.status(`not deleted: ${used} object(s) use ${name}`); return false; }
    const code = await namedInCode(name);
    if (code.length) { panels?.status(`not deleted: the code names ${name} (${code.join(", ")})`); return false; }
    delete materialDefs[name];
    materialsDirty = true;
    await save();
    return true;
  };
  /** the layout node a mesh in the view belongs to (its own node, not a group above it) */
  const meshNode = (m: AbstractMesh | null): PlacedNode | null => {
    const owner = new Map<Node, string>(); for (const [p, t] of world.nodes) owner.set(t, p);
    for (let n: Node | null = m; n; n = n.parent) { const p = owner.get(n); if (p) return world.byPath.get(p) ?? null; }
    return null;
  };
  /** Unity's material dropped on an object: its mesh takes it (every slot of one material; the first of several), or put in
   * one Element of its Mesh Renderer's Materials (`element`: a sub-mesh's, World.materialFor) */
  const assignMaterial = async (name: string, pn: PlacedNode | null, element = 0) => {
    if (refuse()) return;
    if (!pn) { panels?.status(`${name}: drop it on an object with a mesh`); return; }
    // a part of a prefab instance takes it as this instance's override (Unity's); the prefab and its other instances keep theirs
    const part = !pn.source && pn.prefabNode ? pn : null, own = pn.source ?? (part ? pn : null);
    if (!own) { panels?.status(`not put on: ${pn.path.split("/").pop()} is part of a prefab`); return; }
    if (!own.mesh && !own.rig) { panels?.status(`not put on: ${pn.path.split("/").pop()} has no mesh (drop it on one under it)`); return; }
    if (element === 0 && own.mats?.length === 1 && own.mats[0] === name || element > 0 && own.mats?.[element] === name) { panels?.status(`${pn.path.split("/").pop()} has ${name} already`); return; }
    flush();
    const prev = own.mats ? [...own.mats] : undefined;
    let mats = own.mats && own.mats.length > 1 ? [name, ...own.mats.slice(1)] : [name];
    // (an Element past the list: the ones between take the same material)
    if (element > 0) { mats = [...(own.mats ?? [])]; while (mats.length <= element) mats.push(name); mats[element] = name; }
    const label = `material ${name} on ${pn.path.split("/").pop()}${element ? ` (Element ${element})` : ""}${part ? " (an override)" : ""}`;
    // shown at once and kept for the next Save (as a model dropped in), its own undo step; one that cannot be shown here
    // saves and reloads as before
    setMats(pn, mats);
    if (showMaterialLive(pn, name)) {
      undo.push({ mats: { path: pn.path, before: prev, after: mats }, label }); redo.length = 0;
      structural = true;
      panels?.status(`put ${name} on ${pn.path.split("/").pop()}${part ? ` as an override of ${pn.instanceRoot!.split("/").pop()}` : ""} (not saved: ${MOD}S or Save; ${MOD}Z takes it back)`);
      return;
    }
    setMats(pn, prev); const before = formatLayout(layout); setMats(pn, mats);
    recordFile(before, formatLayout(layout), label);
    structural = true;
    carryForSave(`put ${name} on ${pn.path.split("/").pop()}${part ? ` as an override of ${pn.instanceRoot!.split("/").pop()} (the prefab's other instances keep theirs)` : ""}`);
    await save();
  };
  /** an object's materials: its own node's, or a prefab part's override (undefined: none named) */
  const setMats = (pn: PlacedNode, mats: string[] | undefined) => {
    if (!pn.source && pn.prefabNode) setOverride(pn, "mats", mats ?? pn.prefabNode.mats);
    else if (pn.source) { if (mats) pn.source.mats = mats; else delete pn.source.mats; }
    pn.mats = mats;
  };
  // ---- Replace Asset (the Asset Library, D-041's sources): an object's model, material or texture swapped for one chosen
  // in the library, from the hierarchy's right-click or the Scene Assets window (every object using an asset)
  /** an object drawn with another mesh (and materials) at once: its own node's values and the World's copy; a prefab
   * instance's part takes materials only, as an override */
  function applySwap(path: string, v: MeshUse): boolean {
    const pn = world.byPath.get(path); if (!pn) return false;
    if (!pn.source && pn.prefabNode) { setMats(pn, v.mats); if (v.mats?.[0]) showMaterialLive(pn, v.mats[0]); return true; }
    const own = pn.source; if (!own) return false;
    if (v.mesh) own.mesh = v.mesh; else delete own.mesh;
    if (v.fbx) own.fbx = v.fbx; else delete own.fbx;
    if (v.mats) own.mats = v.mats; else delete own.mats;
    pn.mats = v.mats;
    return v.mesh ? world.swapMesh(path, v.mesh, v.fbx, v.mats) : false;
  }
  /** why what an object draws cannot be changed here (null: it can); the Asset Library is not in this (the mesh is the
   * project's own already) */
  const meshSwapWhy = (pn: PlacedNode | undefined): string | null => {
    if (!pn) return "select an object";
    if (pn.skinned || pn.rig) return "a character: its model comes with its rig and its clips";
    if (pn.source?.prefab) return "a prefab instance: open the prefab, or unpack it";
    if (pn.sprite) return "a sprite: change its image in the Sprite Renderer";
    if (!pn.source) return "a prefab's part: open the prefab to change what it draws";
    return null;
  };
  /** how big what an object draws is now: the longest side of its world box (0 when it draws nothing) */
  const spanOf = (path: string): number => {
    const n = world.nodes.get(path); if (!n) return 0;
    n.computeWorldMatrix(true);
    const { min, max } = n.getHierarchyBoundingVectors(true);
    if (!isFinite(min.x) || !isFinite(max.x)) return 0;
    return Math.max(max.x - min.x, max.y - min.y, max.z - min.z);
  };
  /** a mesh or a model of the Project panel put on the selected objects (Tyler, 2026-11-17: "thử replace cục cube đang
   * chọn với Barrel_Auto"): each keeps its name, its place, its children and its components — only what it draws changes.
   * A model of another size is allowed and is said plainly afterwards, not asked about first (Tyler, 2026-11-18, option A:
   * the object keeps its scale, so a new model can come out far bigger or smaller — which is seen at once and undone with
   * one click, where a question before the fact would mean nothing to someone who has not seen it yet). */
  /** the picture of one mesh of a family glb, for a list that asks which mesh to use: the same thumbnail the Project
   * panel and the Scene Assets column draw, so a name that means nothing on its own can be seen (Tyler, 2026-11-18:
   * "do không có hình ảnh nên không biết là model đó ra sao") */
  const meshPic = (family: string, name: string) => async (): Promise<string | null> => {
    const m = world.libraries.get(family)?.meshes.get(name);
    if (!m || !m.getTotalVertices()) return null;
    const mat = world.placed.find((x) => x.mesh === name && x.mats?.length)?.mats?.[0];
    return meshThumb(`pick|${family}|${name}`, m, mat ? ctx.materials.get(mat) ?? null : null);
  };
  /** a whole model's picture: the mesh of it with the most to draw stands for the family */
  const famPic = (family: string) => async (): Promise<string | null> => {
    const ms = [...(world.libraries.get(family)?.meshes.values() ?? [])].filter((m) => m.getTotalVertices() > 0);
    const big = ms.sort((a, b) => b.getTotalVertices() - a.getTotalVertices())[0];
    return big ? meshPic(family, big.name)() : null;
  };
  const putOnSelection = async (a: { kind: string; name: string; family?: string }, onto?: PlacedNode[]) => {
    if (refuse()) return;
    const family = a.kind === "mesh" ? a.family ?? "" : a.name;
    const meshes = a.kind === "mesh" ? [a.name] : familyMeshes().get(family) ?? [];
    if (!meshes.length) { panels?.status(`${family}.glb has no mesh this game loads: add it to the start call's families`); return; }
    let mesh = meshes[0];
    if (meshes.length > 1) {
      const pick = await askChoice(`${family} has ${meshes.length} meshes; an object draws one. Put which on the selection?`, meshes.map((m) => ({ label: m, value: m, pic: meshPic(family, m) })));
      if (!pick) { panels?.status("nothing put on"); return; }
      mesh = pick;
    }
    const all = onto ?? selection;
    const list = all.filter((x) => !meshSwapWhy(x));
    const skipped = all.filter((x) => meshSwapWhy(x)).map((x) => `${short(x)} (${meshSwapWhy(x)})`);
    if (!list.length) { panels?.status(`not put on: ${skipped[0] ?? meshSwapWhy(undefined)}`); return; }
    flush();
    const wasSpan = list.map((pn) => spanOf(pn.path)).find((v) => v > 0.0001) ?? 0;
    // its own material stays; with none, the one another object with this mesh wears
    const spare = world.placed.find((n) => n.mesh === mesh && n.mats?.length)?.mats;
    const steps: { path: string; before: MeshUse; after: MeshUse }[] = [];
    for (const pn of list) {
      const own = pn.source!, before: MeshUse = { mesh: own.mesh, fbx: own.fbx, mats: own.mats ? [...own.mats] : undefined };
      const after: MeshUse = { mesh, fbx: family, mats: before.mats ?? (spare ? [...spare] : undefined) };
      if (applySwap(pn.path, after)) steps.push({ path: pn.path, before, after }); else applySwap(pn.path, before);
    }
    if (steps.length) { undo.push({ swap: steps, label: `${mesh} put on ${steps.length} object(s)` }); redo.length = 0; structural = true; setSelection(onto ?? selection, onto ? onto[0] : selected); showRenderer(); }
    // a model of another size: said, with the way back (the object keeps the scale it had)
    const nowSpan = steps.length ? list.map((pn) => spanOf(pn.path)).find((v) => v > 0.0001) ?? 0 : 0;
    const ratio = wasSpan > 0.0001 && nowSpan > 0.0001 ? nowSpan / wasSpan : 1;
    const plain = editMode() === "basic", back = plain ? "Undo puts it back" : `${MOD}Z puts it back`;
    const size = ratio >= 1.5 ? ` · it is ${ratio.toFixed(1)}× bigger than what was there (${back})`
      : ratio <= 0.67 ? ` · it is ${(1 / ratio).toFixed(1)}× smaller than what was there (${back})` : "";
    panels?.status(`${steps.length ? `put ${mesh}${plain ? "" : ` (${family}.glb)`} on ${steps.length} object${steps.length > 1 ? "s" : ""}` : "nothing put on"}${size}${skipped.length ? ` · left out: ${skipped.slice(0, 3).join(", ")}` : ""}`);
  };
  /** why an object's asset cannot be replaced here (null: it can) */
  const replaceWhy = (pn: PlacedNode | undefined, kind: "model" | "material" | "texture" | null): string | null => {
    const off = project.libraryOff(); if (off) return `the Asset Library cannot bring files into this project: ${off}`;
    if (!pn) return "select an object";
    if (pn.skinned || pn.rig) return "a character: its rig and clips come with its model (import another character instead)";
    if (pn.source?.prefab) return "a prefab instance: replace it on its parts (Open Prefab), or Unpack it";
    if (pn.sprite) return "a sprite: replace its image in its Sprite Renderer";
    if (kind === "model" && !pn.source) return "a prefab's part: open the prefab to change its mesh";
    if (kind !== "model" && !pn.mesh) return "it draws no mesh: no material or texture to replace";
    return null;
  };
  /** Replace Asset… on the selected objects: the Asset Library opened for a model, a material or a texture */
  const replaceOnSelection = (path: string) => {
    const list = selection.length && selection.some((n) => n.path === path) ? selection : [world.byPath.get(path)].filter((x): x is PlacedNode => !!x);
    const why = list.map((n) => replaceWhy(n, null)).find((w) => w) ?? null;
    if (why) { panels?.status(`Replace Asset: ${why}`); return; }
    const name = list.length === 1 ? list[0].path.split("/").pop()! : `${list.length} objects`;
    project.replaceFromLibrary({ kind: null, paths: list.map((n) => n.path), label: name });
  };
  /** the Asset Library's choice put on the objects (after its files are imported and the page has its new glb) */
  const libraryReplace = async (r: LibReplaced) => {
    if (refuse()) return;
    const nodes = r.paths.map((p) => world.byPath.get(p)).filter((x): x is PlacedNode => !!x);
    const said = (t: string) => panels?.status(`${r.said} · ${t}`);
    if (!nodes.length) { said(`the objects of ${r.label} are not in the scene any more: nothing replaced`); return; }
    flush();
    if (r.family) { // a model: one of its meshes on each object, with the model's first Unity material
      const meshes = familyMeshes().get(r.family) ?? [];
      if (!meshes.length) { said(`${r.family}.glb is imported but this game does not load it: add "${r.family}" to the model families its start call loads (src/main.ts), reload, and Replace again; nothing replaced on ${r.label}`); return; }
      let mesh = meshes[0];
      if (meshes.length > 1) {
        const pick = await askChoice(`${r.family} has ${meshes.length} meshes; an object draws one. Put which on ${r.label}?`, meshes.map((m) => ({ label: m, value: m, pic: meshPic(r.family ?? "", m) })));
        if (!pick) { said("nothing replaced"); return; } mesh = pick;
      }
      const steps: { path: string; before: MeshUse; after: MeshUse }[] = [], skipped: string[] = [];
      for (const pn of nodes) {
        const why = replaceWhy(pn, "model"); if (why) { skipped.push(`${pn.path.split("/").pop()} (${why})`); continue; }
        const own = pn.source!, before: MeshUse = { mesh: own.mesh, fbx: own.fbx, mats: own.mats ? [...own.mats] : undefined };
        const after: MeshUse = { mesh, fbx: r.family, mats: r.material ? [r.material] : before.mats };
        if (applySwap(pn.path, after)) steps.push({ path: pn.path, before, after }); else { applySwap(pn.path, before); skipped.push(pn.path.split("/").pop()!); }
      }
      if (steps.length) { undo.push({ swap: steps, label: `${r.label} replaced by ${mesh}` }); redo.length = 0; structural = true; setSelection(selection, selected); showRenderer(); }
      said(`${steps.length ? `put ${mesh} (${r.family}.glb${r.material ? `, ${r.material}` : ""}) on ${steps.length} object${steps.length > 1 ? "s" : ""}` : "nothing replaced"}${meshes.length > 1 ? ` (its other meshes: ${meshes.filter((m) => m !== mesh).join(", ")}, in Models)` : ""}${skipped.length ? ` · skipped: ${skipped.join(", ")}` : ""} (not saved: ${MOD}S or Save; ${MOD}Z takes it back)`);
      return;
    }
    if (r.texture) { // a texture: in place of the old one in the materials (the objects' first material when none is named)
      const mats = [...new Set(r.materials?.length ? r.materials : nodes.map((n) => n.mats?.[0]).filter((m): m is string => !!m))].filter((m) => m in defs);
      if (!mats.length) { said(`no material to put ${r.texture} in: nothing replaced`); return; }
      const keys: DataKey[] = [];
      for (const m of mats) {
        const d = defs[m];
        if (r.old) { const swapIn = (v: unknown): void => { if (v && typeof v === "object") for (const [kk, x] of Object.entries(v as Record<string, unknown>)) { if (typeof x === "string" && TEXKEY.test(kk) && x === r.old) (v as Record<string, unknown>)[kk] = r.texture; else swapIn(x); } }; swapIn(d); }
        else d.tex = r.texture;
        pendingRebuild.add(m); materialsDirty = true; changedMats.add(m); keys.push(`material:${m}`);
      }
      recordDataMany(keys); showMats();
      said(`${r.old ? `${r.texture} in place of ${r.old}` : `${r.texture} as the texture`} in ${mats.join(", ")} (every object using ${mats.length > 1 ? "them" : "it"}; not saved: ${MOD}S or Save; ${MOD}Z takes it back)`);
      return;
    }
    if (r.material) { // a material: on each object (a prefab's part: as its override)
      const steps: { path: string; before: MeshUse; after: MeshUse }[] = [], skipped: string[] = [];
      for (const pn of nodes) {
        const why = replaceWhy(pn, "material"); if (why) { skipped.push(`${pn.path.split("/").pop()} (${why})`); continue; }
        const now = pn.mats ? [...pn.mats] : undefined;
        if (r.old && now && !now.includes(r.old)) continue;
        const mats = r.old && now ? now.map((m) => (m === r.old ? r.material! : m)) : now && now.length > 1 ? [r.material, ...now.slice(1)] : [r.material];
        const before: MeshUse = { mesh: pn.source?.mesh, fbx: pn.source?.fbx, mats: now }, after: MeshUse = { ...before, mats };
        if (applySwap(pn.path, after)) steps.push({ path: pn.path, before, after }); else skipped.push(pn.path.split("/").pop()!);
      }
      if (steps.length) { undo.push({ swap: steps, label: `${r.label} replaced by ${r.material}` }); redo.length = 0; structural = true; setSelection(selection, selected); showRenderer(); }
      said(`${steps.length ? `put ${r.material} on ${steps.length} object${steps.length > 1 ? "s" : ""}` : "nothing replaced"}${skipped.length ? ` · skipped: ${skipped.join(", ")}` : ""} (not saved: ${MOD}S or Save; ${MOD}Z takes it back)`);
      return;
    }
    said("the library sent nothing to put on the objects");
  };
  /** every asset the open scene uses: each mesh the objects draw (a model), their first materials, those materials' textures */
  const scanAssets = (): SceneAsset[] => {
    const models = new Map<string, SceneAsset>(), mats = new Map<string, SceneAsset>(), texs = new Map<string, SceneAsset>();
    const libOff = project.libraryOff() ? `the Asset Library cannot bring files into this project: ${project.libraryOff()}` : null;
    const hex = (c?: unknown) => Array.isArray(c) ? `#${c.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(1, Number(v))) * 255).toString(16).padStart(2, "0")).join("")}` : "#cccccc";
    for (const n of world.placed) {
      if (!n.mesh || n.rendererOff || n.sprite) continue;
      const fam = n.skinned ? (n.rig ?? n.mesh) : n.fbx === "builtin" ? "builtin" : n.fbx && world.libraries.get(n.fbx)?.meshes.has(n.mesh!) ? n.fbx : [...world.libraries].find(([, l]) => l.meshes.has(n.mesh!))?.[0] ?? n.fbx ?? "";
      const key = `${fam}|${n.mesh}`;
      let a = models.get(key);
      if (!a) {
        const m = world.meshes.get(n.path), src = m instanceof InstancedMesh ? m.sourceMesh : m instanceof Mesh ? m : null, mat = n.mats?.[0] ? ctx.materials.get(n.mats[0]) ?? null : null;
        a = { kind: "model", name: n.mesh, family: fam, users: [], thumb: src && !n.skinned ? { later: () => meshThumb(`${key}|${n.mats?.[0] ?? ""}`, src, mat) } : {}, off: replaceWhy(n, "model"),
          // Basic groups a thing's models under its name: the whole object a click picks, its copies' "(2)" left off
          ...(editMode() === "basic" ? { thing: wholeThing(n).path.split("/").pop()!.replace(/\s*\(\d+\)$|#\d+$/, "") } : {}) };
        models.set(key, a);
      }
      a.users.push(n.path);
      const mn = n.mats?.[0];
      if (mn && mn in defs) {
        let b = mats.get(mn);
        if (!b) { const d = defs[mn], t = typeof d.tex === "string" ? ctx.textureUrls?.[d.tex] : undefined; b = { kind: "material", name: mn, users: [], thumb: { color: hex(d.color), tex: t }, off: libOff }; mats.set(mn, b); }
        b.users.push(n.path);
        const data = texturesIn((defs[mn] as { bump?: unknown }).bump ?? {}); // a normal map: not through the import's lossy WebP (D-039)
        for (const t of texturesIn(defs[mn])) {
          let c = texs.get(t);
          if (!c) { c = { kind: "texture", name: t, users: [], materials: [], thumb: { url: ctx.textureUrls?.[t] }, off: libOff ?? (data.has(t) ? "a normal map: the import's WebP is lossy, a normal map's must be near-lossless (D-039)" : null) }; texs.set(t, c); }
          c.users.push(n.path); if (!c.materials!.includes(mn)) c.materials!.push(mn);
        }
      }
    }
    for (const [, a] of models) if (a.off && a.users.some((p) => !replaceWhy(world.byPath.get(p), "model"))) a.off = null; // some of its objects can
    const byName = (x: SceneAsset, y: SceneAsset) => x.name.localeCompare(y.name);
    return [...[...models.values()].sort(byName), ...[...mats.values()].sort(byName), ...[...texs.values()].sort(byName)];
  };
  /** a Scene Assets tile's Replace Asset…: the Asset Library for that kind, put on every object using it */
  /** Scene Assets › From the project…: the objects that use this asset given a model the project already has (Tyler,
   * 2026-11-17: "hiện tại có thể tự replace asset hiện có trên scene hay không?") — the Asset Library is not in this */
  const replaceFromProject = async (a: SceneAsset) => {
    if (refuse()) return;
    const nodes = a.users.map((p) => world.byPath.get(p)).filter((x): x is PlacedNode => !!x);
    if (!nodes.length) { panels?.status(`the objects of ${a.name} are not in the scene any more`); return; }
    const fams = [...world.libraries.keys()].filter((f) => (familyMeshes().get(f) ?? []).length).sort();
    if (!fams.length) { panels?.status("this game loads no model to put on them"); return; }
    const fam = await askChoice(`Put which model of this project on ${a.users.length} object(s) using ${a.name}?`, fams.map((f) => ({ label: f, hint: `${(familyMeshes().get(f) ?? []).length} mesh(es) · assets/models/${f}.glb`, value: f, pic: famPic(f) })));
    if (!fam) { panels?.status("nothing put on"); return; }
    await putOnSelection({ kind: "model", name: fam }, nodes);
  };
  const replaceSceneAsset = (a: SceneAsset) => {
    const r: LibReplace = { kind: a.kind, paths: a.users, label: a.name, old: a.kind === "model" ? undefined : a.name, materials: a.materials };
    project.replaceFromLibrary(r);
  };
  // Unity's prefabs, without per-instance overrides (the kit's layout format: layout.prefabs[id] is a list of nodes with
  // paths inside the instance, an instance is a node with `prefab: id`, every instance the same): Create Prefab from an
  // object and what is under it, Unpack one instance into plain objects, Open Prefab (that instance unpacked to edit,
  // then Apply to Prefab packs it again and every instance shows the change), Select All Instances. Each a saved step
  // (⌘Z / Undo save take it back). Colliders (zones) stay with the instance they were on.
  const PREFAB_EDIT = "pk-edit-prefab";
  /** `own`: the component types the instance had as its own when opened (they stay its own when applied) */
  let editingPrefab: { id: string; path: string; own?: string[] } | null = null;
  // kept in this browser, not in this tab: a prefab left open stays open when the editor is opened again (a
  // closed tab used to leave its instance unpacked with no way back to Apply or Cancel)
  try { editingPrefab = JSON.parse(localStorage.getItem(PREFAB_EDIT) ?? sessionStorage.getItem(PREFAB_EDIT) ?? "null"); } catch { /* none */ }
  if (editingPrefab && !layout.nodes.some((n) => n.path === editingPrefab!.path && !n.prefab)) editingPrefab = null;
  const keepPrefabEdit = () => { try { if (editingPrefab) localStorage.setItem(PREFAB_EDIT, JSON.stringify(editingPrefab)); else { localStorage.removeItem(PREFAB_EDIT); sessionStorage.removeItem(PREFAB_EDIT); } } catch { /* this browser only */ } };
  const prefabUses = (id: string) => { let n = 0; eachNode((x) => { if (x.prefab === id) n++; }); return n; };
  /** instances kept back on copies of this prefab (an Apply given to one instance only): how many, and on which copies */
  const keptOf = (id: string) => {
    const copies = Object.entries(layout.prefabPinned ?? {}).filter(([, base]) => base === id).map(([k]) => k);
    return { copies, count: copies.reduce((a, k) => a + prefabUses(k), 0) };
  };
  const under = (root: string) => layout.nodes.filter((n) => n.path.startsWith(root + "/"));
  /** the nodes under `root` as a prefab's list (paths inside the instance; a component naming an object inside: "./…") */
  const packed = (root: string, list: LayoutNode[]): LayoutNode[] => list.map((n) => ({ ...n, path: n.path.slice(root.length + 1), parent: n.parent === root ? "" : (n.parent ?? "").slice(root.length + 1), ...(n.components ? { components: relativeRefs(n.components, root) } : {}) }));
  const removeNodes = (list: LayoutNode[]) => { const drop = new Set(list); for (let i = layout.nodes.length - 1; i >= 0; i--) if (drop.has(layout.nodes[i])) layout.nodes.splice(i, 1); };
  const prefabWhy = (pn: PlacedNode | null): string | null => {
    if (!pn) return "select an object";
    if (!pn.source) return partWhy(pn);
    if (pn.source.prefab) return "it is a prefab's instance already";
    if (ambiguous(layout, pn.source)) return "a sibling has the same name";
    if (!under(pn.source.path).length) return "a prefab holds the objects under it: group them under one first (Create Empty Parent)";
    return null;
  };
  /** whether the prefab `id` holds `target` (itself or through a prefab inside it, or a variant's base): a loop if put in */
  const holds = (id: string, target: string, seen = new Set<string>()): boolean => {
    if (id === target) return true; if (seen.has(id)) return false; seen.add(id);
    const v = layout.prefabVariants?.[id]; if (v && holds(v.base, target, seen)) return true;
    return (layout.prefabs?.[id] ?? []).some((p) => p.prefab && holds(p.prefab, target, seen));
  };
  /** Unity's Create Prefab Variant on an instance: a new prefab from its prefab (the base), this instance's overrides its
   * changes; the instance now the variant's (one saved step) */
  const createVariant = async (path: string) => {
    if (refuse()) return;
    const src = instanceOf(path);
    if (!src) { panels?.status("no variant made: select a prefab's instance (its row says prefab)"); return; }
    flush();
    const before = formatLayout(layout), baseId = src.prefab!;
    layout.prefabVariants ??= {};
    let id = `${baseId} Variant`; for (let k = 2; id in layout.prefabVariants || id in (layout.prefabs ?? {}); k++) id = `${baseId} Variant ${k}`;
    layout.prefabVariants[id] = { base: baseId, ...(src.overrides ? { overrides: structuredClone(src.overrides) } : {}) };
    src.prefab = id; delete src.overrides;
    recordFile(before, formatLayout(layout), `prefab variant ${id}`);
    structural = true;
    carryForSave(`made the prefab variant ${id} of ${baseId}${layout.prefabVariants[id].overrides ? ` (this instance's ${Object.keys(layout.prefabVariants[id].overrides!).length} override(s) its changes)` : ""}: ${src.path.split("/").pop()} is its instance; a change applied to it goes to the variant, ${baseId}'s own instances keep theirs`);
    await save();
  };
  const createPrefab = async () => {
    if (refuse()) return;
    const pn = selected, why = prefabWhy(pn);
    if (why) { panels?.status(`no prefab made: ${why}`); return; }
    flush();
    const src = pn!.source!, root = src.path, before = formatLayout(layout), stem = root.split("/").pop()!;
    layout.prefabs ??= {};
    let id = stem; for (let k = 2; id in layout.prefabs; k++) id = `${stem} ${k}`;
    const list = under(root);
    layout.prefabs[id] = packed(root, list);
    // the root's gameplay components are the prefab's: every instance has them, each may set a field its own way
    if (src.components?.length) { (layout.prefabComponents ??= {})[id] = relativeRefs(src.components, root); delete src.components; }
    removeNodes(list); src.prefab = id;
    recordFile(before, formatLayout(layout), `prefab ${id}`);
    structural = true;
    carryForSave(`made the prefab ${id} from ${stem} (${list.length} object(s) inside); Duplicate it for more instances`);
    await save();
  };
  /** one instance's objects as plain objects under it (its prefab stays for the other instances) */
  // `keep`: the instance's overrides become the plain objects' values and go (Unpack Prefab); without it they stay on the
  // node for when it is packed again (Open Prefab edits the prefab's own values)
  const unpackInto = (src: LayoutNode, keep = false): number => {
    // a variant opens as its base's objects with its changes as their values (Unity's); a change it or the instance makes
    // on an object inside a nested prefab goes to that nested instance's overrides (by the path inside it)
    const id = src.prefab!, r = resolvePrefab(layout, id), base = r?.list ?? [], at = layout.nodes.indexOf(src), own = keep ? src.overrides ?? {} : {};
    const all = mergeOverrides(r?.ov ?? {}, own), nested = base.filter((p) => p.prefab).map((p) => p.path);
    const list = base.map((p) => {
      const o = all[p.path], c = o ? withOverride(structuredClone(p), structuredClone(o)) : structuredClone(p);
      for (const [k, v] of Object.entries(all)) { const n = nested.find((q) => q === p.path && k.startsWith(q + "/")); if (n) { c.overrides = { ...(c.overrides ?? {}), ...mergeOverrides(c.overrides ?? {}, { [k.slice(n.length + 1)]: v }) }; } }
      // a nested instance's root: the values for its prefab's own components stay that instance's (by "")
      if (p.prefab && o?.comps) c.overrides = mergeOverrides(c.overrides ?? {}, { "": { comps: relativeRefs(resolveRefs(o.comps, src.path), `${src.path}/${p.path}`) } });
      if (c.components) c.components = resolveRefs(c.components, src.path);
      return c;
    });
    // the root: its prefab's components (with this instance's values when kept) before its own
    const rc = resolveRefs(withCompOverrides(r ? layout.prefabComponents?.[r.base] ?? [] : [], all[""]?.comps), src.path);
    if (rc.length) src.components = [...rc, ...(src.components ?? []).filter((c) => !rc.some((b) => b.type === c.type))];
    const ov: Record<string, PrefabOverride> = {};
    const copies = list.map((p) => { const c = { ...structuredClone(p), ...structuredClone(ov[p.path] ?? {}), path: `${src.path}/${p.path}`, parent: p.parent === "" ? src.path : `${src.path}/${p.parent}` } as LayoutNode; if (c.active !== false) delete c.active; return c; });
    layout.nodes.splice(at + 1, 0, ...copies); delete src.prefab; if (keep) delete src.overrides;
    return copies.length;
  };
  const instanceOf = (path: string | null): LayoutNode | null => {
    const pn = path ? world.byPath.get(path) : null;
    return pn?.source?.prefab ? pn.source : null;
  };
  const unpackPrefab = async (path: string) => {
    if (refuse()) return;
    const src = instanceOf(path);
    if (!src) { panels?.status("not unpacked: select a prefab's instance (its row says prefab)"); return; }
    flush();
    const before = formatLayout(layout), id = src.prefab!, n = unpackInto(src, true);
    recordFile(before, formatLayout(layout), `unpack ${id}`);
    structural = true;
    carryForSave(`unpacked ${src.path.split("/").pop()}: ${n} plain object(s), no longer the prefab ${id}'s instance`);
    await save();
  };
  const openPrefab = async (path: string) => {
    if (refuse()) return;
    if (editingPrefab) { panels?.status(`${editingPrefab.id} is open for editing: Apply or Cancel it in the toolbar first`); return; }
    const src = instanceOf(path);
    if (!src) { panels?.status("not opened: select a prefab's instance (its row says prefab)"); return; }
    flush();
    const before = formatLayout(layout), id = src.prefab!, own = (src.components ?? []).map((c) => c.type);
    unpackInto(src);
    editingPrefab = { id, path: src.path, ...(own.length ? { own } : {}) }; keepPrefabEdit();
    recordFile(before, formatLayout(layout), `open prefab ${id}`);
    structural = true;
    carryForSave(`editing the prefab ${id}: the Scene view shows only it · change what is under it, then Apply in the toolbar (${prefabUses(id)} other instance(s) follow)`);
    showPrefabMode(true);
    await save();
  };
  /** Unity's prefab dragged into the scene: another instance of it, where the drop or the view's centre is */
  /** a prefab's instance placed: at a point of the view, or under an object (at its place), or before a sibling there
   * (`before`: a drop between two rows of the hierarchy) */
  const placePrefab = async (id: string, at: { x: number; y: number } | null, under: string | null, beforeRow: string | null = null): Promise<string | void> => {
    if (refuse()) return;
    if (!layout.prefabs?.[id] && !layout.prefabVariants?.[id]) { panels?.status(`not placed: ${id} is not a prefab of this layout`); return; }
    if (editingPrefab) { panels?.status(`${editingPrefab.id} is open for editing: Apply or Cancel it in the toolbar first`); return; }
    const pp = under ? world.byPath.get(under) : null;
    if (under && !pp?.source) { panels?.status(`not placed: ${under.split("/").pop()} is part of a prefab`); return; }
    flush();
    const before = formatLayout(layout);
    let where = pp ? world.nodes.get(pp.path)!.getAbsolutePosition().clone() : view.pivot.clone();
    if (at) where = dropPoint(at) ?? where;
    else if (!pp) { const free = freeSpot(where); if (free) where = free; else where.y = groundUnder(where); }
    const parent = pp?.path ?? null;
    const path = addNode(layout, world, parent, id, where, { prefab: id }, beforeRow);
    // in the scene at once, as a model's drop (World.addLive opens the prefab): saved with the next Save, no reload
    if (placeLive([path], `place ${id}`, `placed an instance of ${id}${parent ? ` under ${parent.split("/").pop()}` : plainMode() ? "" : " at the top level"} (${prefabUses(id)} in the scene now)`)) return path;
    recordFile(before, formatLayout(layout), `place ${id}`);
    structural = true;
    carryForSave(`placed an instance of ${id}${parent ? ` under ${parent.split("/").pop()}` : plainMode() ? "" : " at the top level"} (${prefabUses(id)} in the scene now)`);
    await save();
    return path;
  };
  /** a prefab dropped on the hierarchy: under a row, before or after it (beside it, under its parent), at the top level */
  const placePrefabAt = async (id: string, row: string | null, where: "into" | "before" | "after" | "root") => {
    const t = row ? world.byPath.get(row)?.source : null;
    if (!t || where === "root") return placePrefab(id, null, null);
    if (where === "into") return placePrefab(id, null, t.path);
    // after it: before the next sibling (none: last under the parent)
    const sibs = layout.nodes.filter((e) => e.parent === t.parent), next = where === "after" ? sibs[sibs.indexOf(t) + 1]?.path ?? null : t.path;
    return placePrefab(id, null, t.parent, next);
  };
  /** a prefab renamed in the Project panel: its instances, its variants and the copies kept from it follow */
  const renamePrefab = async (id: string, to: string): Promise<boolean> => {
    if (refuse()) return false;
    const name = to.trim();
    if (!name || name === id) return false;
    // the id names objects' `prefab` and the paths inside it: a / or a leading . would read as a path
    if (!/^[^/\\.][^/\\]*$/.test(name)) { panels?.status(`not renamed: a prefab's name cannot hold / or \\ or start with a dot`); return false; }
    if (layout.prefabs?.[name] || layout.prefabVariants?.[name]) { panels?.status(`not renamed: ${name} is already a prefab`); return false; }
    flush();
    const before = formatLayout(layout);
    const move = <T,>(m: Record<string, T> | undefined) => { if (m && id in m) { m[name] = m[id]; delete m[id]; } };
    move(layout.prefabs); move(layout.prefabVariants); move(layout.prefabComponents); move(layout.prefabPinned);
    for (const v of Object.values(layout.prefabVariants ?? {})) if (v.base === id) v.base = name;
    for (const k of Object.keys(layout.prefabPinned ?? {})) if (layout.prefabPinned![k] === id) layout.prefabPinned![k] = name;
    eachNode((n) => { if (n.prefab === id) n.prefab = name; });
    if (editingPrefab?.id === id) { editingPrefab = { ...editingPrefab, id: name }; keepPrefabEdit(); }
    recordFile(before, formatLayout(layout), `rename prefab ${id}`);
    structural = true;
    carryForSave(`renamed the prefab ${id} to ${name} (its instances follow)`);
    await save();
    return true;
  };
  /** a prefab deleted in the Project panel: only one nothing in the scene stands on */
  const deletePrefab = async (id: string): Promise<void> => {
    if (refuse()) return;
    if (layout.prefabVariants?.[id]) return deleteVariant(id);
    const uses = prefabUses(id);
    if (uses) { panels?.status(`not deleted: ${id} still has ${uses} instance(s) in the scene (delete them, or Unpack them first)`); return; }
    const variant = Object.entries(layout.prefabVariants ?? {}).find(([, v]) => v.base === id);
    if (variant) { panels?.status(`not deleted: ${variant[0]} is a variant of ${id} (delete the variant first: its instances then come from ${id})`); return; }
    const kept = Object.entries(layout.prefabPinned ?? {}).find(([, base]) => base === id);
    if (kept) { panels?.status(`not deleted: ${kept[0]} was kept from ${id} (update or unpack its instances first)`); return; }
    if (!(await ask(`Delete the prefab ${id}? Nothing in the scene stands on it.`, "Delete", true))) return;
    flush();
    const before = formatLayout(layout);
    delete layout.prefabs?.[id]; delete layout.prefabVariants?.[id]; delete layout.prefabComponents?.[id];
    if (layout.prefabPinned) { delete layout.prefabPinned[id]; if (!Object.keys(layout.prefabPinned).length) delete layout.prefabPinned; }
    recordFile(before, formatLayout(layout), `delete prefab ${id}`);
    structural = true;
    carryForSave(`deleted the prefab ${id}`);
    await save();
  };
  /** a prefab variant deleted (Tyler, 2026-11-26): its instances, the variants made from it and the instances nested in
   * other prefabs go back to its base, each keeping the variant's changes as its own overrides (its own values still win),
   * so the scene looks the same; kept copies of it now follow the base. One saved step, undone with ⌘Z */
  const deleteVariant = async (id: string): Promise<void> => {
    const v = layout.prefabVariants![id], base = v.base;
    if (!resolvePrefab(layout, base)) { panels?.status(`not deleted: its base ${base} is no longer in this layout, so its instances would have nothing to stand on`); return; }
    const uses = prefabUses(id), kids = Object.entries(layout.prefabVariants ?? {}).filter(([k, w]) => k !== id && w.base === id).map(([k]) => k);
    const kept = Object.entries(layout.prefabPinned ?? {}).filter(([, b]) => b === id).map(([k]) => k);
    const what = [
      uses ? `Its ${uses} instance(s) become instances of ${base}, each keeping the variant's changes as its own overrides: the scene looks the same.` : "Nothing in the scene stands on it.",
      kids.length ? `${kids.join(", ")} (made from it) now come${kids.length === 1 ? "s" : ""} from ${base}, keeping its changes.` : "",
      kept.length ? `${kept.join(", ")} (kept from it) now follow${kept.length === 1 ? "s" : ""} ${base}.` : "",
    ].filter(Boolean).join("\n\n");
    if (!(await ask(`Delete the prefab variant ${id} (a variant of ${base})?\n\n${what}`, "Delete", true))) return;
    flush();
    const before = formatLayout(layout), ov = v.overrides ?? {};
    const onBase = (own: Record<string, PrefabOverride> | undefined) => { const m = mergeOverrides(ov, own ?? {}); return Object.keys(m).length ? m : undefined; };
    eachNode((n) => { if (n.prefab !== id) return; n.prefab = base; const m = onBase(n.overrides); if (m) n.overrides = m; else delete n.overrides; });
    for (const k of kids) { const w = layout.prefabVariants![k]; w.base = base; const m = onBase(w.overrides); if (m) w.overrides = m; else delete w.overrides; }
    for (const k of kept) layout.prefabPinned![k] = base;
    delete layout.prefabVariants![id]; if (!Object.keys(layout.prefabVariants!).length) delete layout.prefabVariants;
    delete layout.prefabComponents?.[id];
    recordFile(before, formatLayout(layout), `delete prefab variant ${id}`);
    structural = true;
    carryForSave(`deleted the prefab variant ${id}${uses ? `: its ${uses} instance(s) are ${base}'s now, its changes kept on them` : ""}${kids.length ? `; ${kids.join(", ")} now from ${base}` : ""} (${MOD}Z undoes it)`);
    await save();
  };
  /** a free prefab id from a stem ("gold (kept)", "gold (kept 2)"…) */
  const freePrefabId = (stem: string) => { const taken = (n: string) => !!(layout.prefabs?.[n] || layout.prefabVariants?.[n]); let id = stem; for (let k = 2; taken(id); k++) id = `${stem} ${k}`; return id; };
  /** a copy of the prefab as it stands, which the instances that must not change are moved onto (Tyler: an edit that
   * must not reach the scene as it is arranged); they follow the real prefab again through Update from <prefab> */
  const keepOthersOn = (id: string): string => {
    const keptId = freePrefabId(`${id} (kept)`);
    if (layout.prefabs?.[id]) (layout.prefabs ??= {})[keptId] = structuredClone(layout.prefabs[id]);
    if (layout.prefabVariants?.[id]) (layout.prefabVariants ??= {})[keptId] = structuredClone(layout.prefabVariants[id]);
    if (layout.prefabComponents?.[id]) (layout.prefabComponents ??= {})[keptId] = structuredClone(layout.prefabComponents[id]);
    // a kept copy of a kept copy still points at the prefab it all came from
    (layout.prefabPinned ??= {})[keptId] = layout.prefabPinned?.[id] ?? id;
    eachNode((n) => { if (n.prefab === id) n.prefab = keptId; });
    return keptId;
  };
  /** kept copies nothing uses any more */
  const dropUnusedKept = () => {
    for (const keptId of Object.keys(layout.prefabPinned ?? {})) {
      if (prefabUses(keptId)) continue;
      delete layout.prefabPinned![keptId];
      delete layout.prefabs?.[keptId]; delete layout.prefabVariants?.[keptId]; delete layout.prefabComponents?.[keptId];
    }
    if (layout.prefabPinned && !Object.keys(layout.prefabPinned).length) delete layout.prefabPinned;
  };
  /** an instance kept on an older copy put back on the prefab it came from (the Inspector's Update from <prefab>): the
   * whole selection's instances of that copy, so a field of them is not updated one by one */
  const updateFromPrefab = async (path: string) => {
    if (refuse()) return;
    const src = instanceOf(path), keptId = src?.prefab ?? null, base = keptId ? layout.prefabPinned?.[keptId] ?? null : null;
    if (!src || !keptId || !base) { panels?.status("not updated: this object is not an instance kept on an older copy of a prefab"); return; }
    if (!layout.prefabs?.[base] && !layout.prefabVariants?.[base]) { panels?.status(`not updated: the prefab ${base} is no longer in this layout`); return; }
    flush();
    const before = formatLayout(layout);
    const chosen = new Set(selection.map((x) => x.path).concat(path));
    let n = 0;
    for (const node of layout.nodes) if (node.prefab === keptId && chosen.has(node.path)) { node.prefab = base; n++; }
    dropUnusedKept();
    recordFile(before, formatLayout(layout), `update ${n} instance(s) from ${base}`);
    structural = true;
    carryForSave(`${n} instance(s) follow ${base} again`);
    await save();
  };
  /** every instance of a kept copy put back on the prefab it came from (the copy's tile: Update All to <prefab>) */
  const updateKeptAll = async (keptId: string) => {
    if (refuse()) return;
    const base = layout.prefabPinned?.[keptId] ?? null;
    if (!base) { panels?.status(`${keptId} is not a copy kept from a prefab`); return; }
    if (!layout.prefabs?.[base] && !layout.prefabVariants?.[base]) { panels?.status(`not updated: the prefab ${base} is no longer in this layout`); return; }
    const n = prefabUses(keptId);
    if (!n) { panels?.status(`${keptId} has no instance in the scene`); return; }
    if (!(await ask(`Update every instance kept on ${keptId} (${n}) to ${base}?`, "Update"))) return;
    flush();
    const before = formatLayout(layout);
    eachNode((x) => { if (x.prefab === keptId) x.prefab = base; });
    dropUnusedKept();
    recordFile(before, formatLayout(layout), `update ${n} instance(s) from ${base}`);
    structural = true;
    carryForSave(`${n} instance(s) follow ${base} again`);
    await save();
  };
  const applyPrefab = async () => {
    if (refuse() || !editingPrefab) return;
    const { id, path } = editingPrefab, src = layout.nodes.find((n) => n.path === path && !n.prefab);
    if (!src) { editingPrefab = null; keepPrefabEdit(); panels?.status("the prefab's root is gone: nothing to apply"); return; }
    // who follows (Tyler: "sau khi chỉnh sửa prefab thì sẽ có những mong muốn ko thay đổi trên scene"): every instance,
    // as Unity does, or this one alone — the others are then kept on a copy of the prefab as it stands and follow it
    // again whenever the user asks (the Inspector's Update from <prefab>)
    const others = prefabUses(id), back = keptOf(id);
    let keepOthers = false, takeKept = false;
    if (others > 0 || back.count > 0) {
      const c = await askChoice(`Apply ${id}: ${others} other instance(s) of it are in the scene${back.count ? `, and ${back.count} were kept back on an older copy of it` : ""}.`, [
        ...(others > 0 ? [{ label: `Every instance follows (${others})`, hint: back.count ? `the ${back.count} kept back stay as they are` : "the change reaches the whole scene, as Unity does", value: "all" }] : []),
        ...(back.count > 0 ? [{ label: `Every instance, the ${back.count} kept back too (${others + back.count})`, hint: `the ones kept back follow ${id} again, as if each had been updated`, value: "all+kept" }] : []),
        { label: "Only this one", hint: `the others stay exactly as they are, on a copy of the prefab; each follows ${id} again through the Inspector's Update from ${id}`, value: "one" },
      ]);
      if (!c) return;
      keepOthers = c === "one";
      takeKept = c === "all+kept";
    }
    flush();
    // the undo step holds the layout as it was before the kept copy too; the copy itself is made only below, once
    // nothing can refuse the apply any more (a refusal after it would leave every other instance moved onto the copy)
    const before = formatLayout(layout);
    const keepNow = () => {
      if (keepOthers) { keepOthersOn(id); return; }
      // "the kept back too": their copies' instances put back on this prefab, and the copies dropped
      if (takeKept) { for (const k of back.copies) eachNode((n) => { if (n.prefab === k) n.prefab = id; }); dropUnusedKept(); }
    };
    const list = under(path), pack = packed(path, list);
    // a prefab put inside itself (directly, through a prefab inside it, or a variant of it) would never end: refused
    const loop = pack.find((n) => n.prefab && holds(n.prefab, id));
    if (loop) { panels?.status(`not applied: ${loop.path} is an instance of ${loop.prefab}, which holds ${id}: a prefab cannot be inside itself`); return; }
    const variant = layout.prefabVariants?.[id];
    // the root's components: the instance's own (as it had them when opened) stay its own, the rest are the prefab's
    const ownTypes = new Set(editingPrefab.own ?? []), rootList = src.components ?? [];
    const rootPrefab = relativeRefs(rootList.filter((c) => !ownTypes.has(c.type)), path), rootOwn = rootList.filter((c) => ownTypes.has(c.type));
    /** what `cur` changes on `base` (the same types, by field), or null when a type was added or taken away */
    const compDiff = (base: ComponentDef[] = [], cur: ComponentDef[] = []): CompOverrides | null => {
      if (base.map((c) => c.type).sort().join() !== cur.map((c) => c.type).sort().join()) return null;
      const out: CompOverrides = {};
      for (const c of cur) { const b = base.find((x) => x.type === c.type)! as Record<string, unknown>, d = c as Record<string, unknown>, f: Record<string, unknown> = {}; for (const k of new Set([...Object.keys(b), ...Object.keys(d)])) if (k !== "type" && !same(b[k], d[k])) f[k] = d[k]; if (Object.keys(f).length) out[c.type] = f; }
      return out;
    };
    if (variant) {
      // a variant keeps its base's objects: what changed on them (place, turn, scale, active, materials) becomes its overrides;
      // an object added, taken away, renamed or moved to another parent, or another value changed, needs the base (or Unpack)
      const r = resolvePrefab(layout, variant.base);
      if (!r) { panels?.status(`not applied: the variant's base ${variant.base} is not in the layout`); return; }
      const baseList = r.list.map((p) => (r.ov[p.path] ? withOverride(p, r.ov[p.path]) : p)), byKey = new Map(baseList.map((p) => [p.path, p]));
      const odd = pack.filter((n) => !byKey.has(n.path) || byKey.get(n.path)!.parent !== n.parent).map((n) => n.path).concat(baseList.filter((p) => !pack.some((n) => n.path === p.path)).map((p) => `${p.path} (taken away)`));
      const other = pack.filter((n) => byKey.has(n.path)).flatMap((n) => { const b = byKey.get(n.path)! as unknown as Record<string, unknown>, c = n as unknown as Record<string, unknown>; return [...new Set([...Object.keys(b), ...Object.keys(c)])].filter((k) => !["path", "parent", "overrides", "components", ...OVERRIDE_KEYS].includes(k) && !same(b[k], c[k])).map((k) => `${n.path} ${k}`); });
      // a variant changes its base's components' fields only: one added or taken away needs the base
      const rootBase = withCompOverrides(layout.prefabComponents?.[r.base] ?? [], r.ov[""]?.comps), rootDiff = compDiff(rootBase, rootPrefab);
      if (!rootDiff) other.push(`${path.split("/").pop()} components`);
      for (const n of pack) { const b = byKey.get(n.path); if (b && !compDiff(b.components, n.components)) other.push(`${n.path} components`); }
      if (odd.length || other.length) { panels?.status(`not applied: a variant changes its base's objects only (place, turn, scale, active, materials); ${[...odd, ...other].slice(0, 4).join(", ")}${odd.length + other.length > 4 ? "…" : ""} need the base prefab ${variant.base} (Open it) or Unpack`); return; }
      keepNow();
      const ov: Record<string, PrefabOverride> = {};
      for (const n of pack) {
        const b = byKey.get(n.path)! as unknown as Record<string, unknown>, c = n as unknown as Record<string, unknown>, o: Record<string, unknown> = {};
        for (const k of OVERRIDE_KEYS) { const bv = b[k] ?? (k === "active" ? true : undefined), cv = c[k] ?? (k === "active" ? true : undefined); if (!same(bv, cv)) o[k] = cv; }
        const cd = compDiff(b.components as ComponentDef[] | undefined, n.components); if (cd && Object.keys(cd).length) o.comps = cd;
        if (Object.keys(o).length) ov[n.path] = o as PrefabOverride;
        // a nested prefab's objects changed while the variant was open (that nested instance's overrides): kept as the
        // variant's, by their path inside it
        if (n.prefab) { const bo = (b.overrides ?? {}) as Record<string, PrefabOverride>, co = (c.overrides ?? {}) as Record<string, PrefabOverride>; for (const [k, v] of Object.entries(co)) if (!same(bo[k], v)) ov[`${n.path}/${k}`] = structuredClone(v); }
      }
      const rd = compDiff(rootBase, rootPrefab); if (rd && Object.keys(rd).length) ov[""] = { comps: rd };
      if (Object.keys(ov).length) variant.overrides = ov; else delete variant.overrides;
    } else {
      keepNow();
      layout.prefabs ??= {};
      layout.prefabs[id] = pack;
      if (rootPrefab.length) (layout.prefabComponents ??= {})[id] = rootPrefab; else if (layout.prefabComponents) delete layout.prefabComponents[id];
    }
    if (rootOwn.length) src.components = rootOwn; else delete src.components;
    removeNodes(list); src.prefab = id;
    editingPrefab = null; keepPrefabEdit(); showPrefabMode();
    recordFile(before, formatLayout(layout), `apply prefab ${id}`);
    structural = true;
    carryForSave(`applied the prefab ${id}: its ${prefabUses(id)} instance(s) show the change`);
    await save();
  };
  const cancelPrefab = async () => {
    if (!editingPrefab) return;
    const editingPrefab0 = editingPrefab, { id, path } = editingPrefab, src = layout.nodes.find((n) => n.path === path && !n.prefab);
    editingPrefab = null; keepPrefabEdit(); showPrefabMode();
    if (!src || refuse()) return;
    flush();
    const before = formatLayout(layout); removeNodes(under(path)); src.prefab = id;
    const own = (src.components ?? []).filter((c) => (editingPrefab0?.own ?? []).includes(c.type)); if (own.length) src.components = own; else delete src.components;
    recordFile(before, formatLayout(layout), `cancel prefab ${id}`);
    structural = true;
    carryForSave(`left the prefab ${id} as it was`);
    await save();
  };
  // Unity's prefab overrides: an object inside an instance, selected for itself (its hierarchy row), keeps what it changes
  // (place, turn, scale, active) as the instance's own (`overrides` on the instance's node, by the object's path inside
  // it); the prefab's other instances keep the prefab's. Revert drops them; Apply to Prefab writes them into the prefab
  // (every instance follows, saved at once)
  const instanceOf2 = (pn: PlacedNode) => (pn.instanceRoot ? world.byPath.get(pn.instanceRoot)?.source ?? null : null);
  const r4o = (x: number) => Math.round(x * 1e4) / 1e4;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  function setOverride(pn: PlacedNode, k: string, v: unknown) {
    const inst = instanceOf2(pn); if (!inst || !pn.prefabNode || !pn.partKey) return false;
    const base = (pn.prefabNode as unknown as Record<string, unknown>)[k] ?? (k === "active" ? true : undefined);
    const ov = (inst.overrides ??= {}), o = (ov[pn.partKey] ??= {}) as Record<string, unknown>, had = JSON.stringify(o[k]);
    if (same(v, base)) delete o[k]; else o[k] = v;
    if (!Object.keys(o).length) delete ov[pn.partKey];
    if (!Object.keys(ov).length) delete inst.overrides;
    if (had !== JSON.stringify(o[k])) { structural = true; panels?.refreshTree(); if (selected === pn) panels?.showNote(partNote(pn)); return true; }
    return false;
  }
  /** a part's transform as overrides (each axis set only where it differs from the prefab's) */
  function writeOverride(pn: PlacedNode, t: TransformNode): boolean {
    const v = readTRS(t), pos = v.pos.map(r4o), rot = v.rot.map(r4o), scl = v.scl.map(r4o), base = pn.prefabNode!;
    const near = (a: number[], b: number[] | undefined) => !!b && a.every((x, i) => Math.abs(x - b[i]) < 1e-4);
    const nearRot = (a: number[], b: number[] | undefined) => !!b && (near(a, b) || near(a.map((x) => -x), b));
    let ch = false;
    ch = setOverride(pn, "pos", near(pos, base.pos) ? base.pos : pos) || ch;
    ch = setOverride(pn, "rot", nearRot(rot, base.rot) ? base.rot : rot) || ch;
    ch = setOverride(pn, "scl", near(scl, base.scl) ? base.scl : scl) || ch;
    return ch;
  }
  /** a part's overrides, or an instance root's own component values (its "" entry) */
  const overridesOf = (pn: PlacedNode) => { const i = instOf(pn); return i ? i.src.overrides?.[i.key] : undefined; };
  const NAMES: Record<string, string> = { pos: "position", rot: "rotation", scl: "scale", active: "active", mats: "material", comps: "component values",
    sprite: "sprite", spriteRect: "sprite rect", pivot: "pivot", color: "colour", flipX: "flip X", flipY: "flip Y", drawMode: "draw mode", spriteSize: "size", spriteBorder: "border",
    sortingLayer: "sorting layer", order: "order in layer", rendererOff: "renderer off", maskInteraction: "mask interaction", spriteMask: "sprite mask", flipbook: "flipbook", text: "text" };
  const partNote = (pn: PlacedNode) => {
    const o = overridesOf(pn), root = pn.instanceRoot!.split("/").pop();
    // its Particle System is the exception: edited on the prefab itself (particlesOf above)
    const fx = !!pn.prefabSource?.particles, n = fx ? world.placed.filter((q) => q.prefabSource === pn.prefabSource).length : 0;
    return `Part of the prefab instance ${root}: what you change here is this instance's own (an override), the other instances keep the prefab's.${fx ? ` Its Particle System is the prefab's: a change there changes ${n > 1 ? `all ${n} instances` : "the prefab"}.` : ""}${o ? ` Overridden: ${Object.keys(o).map((k) => NAMES[k] ?? k).join(", ")} (right-click its row: Revert or Apply to Prefab).` : ""}`;
  };
  /** the parts an override item acts on: one part, or every part of an instance */
  const partsOf = (path: string): PlacedNode[] => {
    const pn = world.byPath.get(path); if (!pn) return [];
    if (pn.prefabNode) return [pn];
    if (pn.source?.prefab) return [...(overridesOf(pn) ? [pn] : []), ...world.placed.filter((x) => x.instanceRoot === path && x.prefabNode && overridesOf(x))];
    return [];
  };
  /** a value as the Overrides list shows it (a rotation in degrees, a number short, a flag as on / off) */
  const showOverrideValue = (key: string, v: unknown): string => {
    if (v === undefined) return "—";
    if (v === null) return "none";
    const num = (x: number) => (Math.abs(x) >= 100 ? x.toFixed(0) : String(Math.round(x * 1000) / 1000));
    if (key === "rot" && Array.isArray(v) && v.length === 4) {
      const e = new Quaternion(v[0] as number, v[1] as number, v[2] as number, v[3] as number).toEulerAngles();
      return `${[e.x, e.y, e.z].map((a) => ((a * 180) / Math.PI).toFixed(1)).join(", ")}°`;
    }
    if (Array.isArray(v)) return v.map((x) => (typeof x === "number" ? num(x) : String(x))).join(", ");
    if (typeof v === "number") return num(v);
    if (typeof v === "boolean") return v ? "on" : "off";
    if (typeof v === "object") return JSON.stringify(v).slice(0, 40);
    return String(v);
  };
  /** Unity's Overrides dropdown: everything this instance changes on its prefab, object by object, with the prefab's
   * value beside its own (Tyler: "tính năng bảng overrides so sánh thay đổi") */
  const overridesList = (path: string) => {
    const pn = world.byPath.get(path); if (!pn) return [];
    flush(); // a move not saved yet is an override too: written into the layout (not to disk) before the list is read
    const rootPath = pn.source?.prefab ? path : pn.instanceRoot ?? null;
    if (!rootPath) return [];
    const root = world.byPath.get(rootPath);
    return partsOf(rootPath).filter((x) => overridesOf(x)).map((x) => {
      const o = overridesOf(x)!, base = x.prefabNode as unknown as Record<string, unknown> | undefined;
      const items: { key: string; label: string; was: string; now: string }[] = [];
      for (const k of OVERRIDE_KEYS) {
        const now = (o as unknown as Record<string, unknown>)[k];
        if (now === undefined) continue;
        const was = k === "active" ? base?.active !== false : base?.[k];
        items.push({ key: k, label: NAMES[k] ?? k, was: showOverrideValue(k, was), now: showOverrideValue(k, now) });
      }
      // a component's fields: the prefab's value beside this instance's
      for (const [type, fields] of Object.entries(o.comps ?? {})) {
        const b = ((x.prefabComps ?? (x.path === rootPath ? layout.prefabComponents?.[root?.source?.prefab ?? ""] : undefined)) ?? [])
          .find((c) => c.type === type) as unknown as Record<string, unknown> | undefined;
        for (const [f, v] of Object.entries(fields)) items.push({ key: `comps.${type}.${f}`, label: `${type} · ${f}`, was: showOverrideValue(f, b?.[f]), now: showOverrideValue(f, v) });
      }
      return { path: x.path, name: x.path === rootPath ? `${x.path.split("/").pop()} (the instance)` : x.path.slice(rootPath.length + 1), items };
    }).filter((r) => r.items.length);
  };
  const revertOverrides = async (path: string) => {
    if (refuse()) return;
    const parts = partsOf(path).filter((x) => overridesOf(x)); if (!parts.length) return;
    flush();
    const before = formatLayout(layout);
    for (const x of parts) {
      const i = instOf(x)!; delete i.src.overrides![i.key]; if (!Object.keys(i.src.overrides!).length) delete i.src.overrides;
      dirty.delete(x.path);
    }
    recordFile(before, formatLayout(layout), `revert ${parts.length} override(s)`);
    structural = true;
    carryForSave(`reverted the overrides of ${parts.map((x) => x.path.split("/").pop()).join(", ")}: the prefab's values again`);
    await save();
  };
  const applyOverrides = async (path: string) => {
    if (refuse()) return;
    const parts = partsOf(path).filter((x) => overridesOf(x)); if (!parts.length) return;
    flush();
    const before = formatLayout(layout);
    for (const x of parts) {
      const o = overridesOf(x)!, ik = instOf(x)!;
      // an instance's root: its own component values only
      if (!ik.key) { if (o.comps) compsToPrefab(x, o.comps); delete ik.src.overrides![""]; if (!Object.keys(ik.src.overrides!).length) delete ik.src.overrides; continue; }
      // an instance of a variant: the change goes to the variant (its overrides, by the part's path); else into the prefab's
      // own node (a nested prefab's: that prefab, every use of it)
      const v = x.variant ? layout.prefabVariants?.[x.variant] : undefined;
      if (v) { v.overrides = mergeOverrides(v.overrides ?? {}, { [x.partKey!]: structuredClone(o) }); }
      else { const node = (x.prefabSource ?? x.prefabNode) as unknown as Record<string, unknown>; for (const k of OVERRIDE_KEYS) if (k in o) { if ((k === "active" && o.active !== false) || o[k] === null) delete node[k]; else node[k] = (o as Record<string, unknown>)[k]; } if (o.comps) compsToPrefab(x, o.comps); }
      // the part's prefab value now these (what the next save's override check compares with: a variant's or an outer
      // prefab's value is a copy, not the stored node)
      if (x.prefabNode && x.prefabNode !== x.prefabSource) { const pv = x.prefabNode as unknown as Record<string, unknown>; for (const k of OVERRIDE_KEYS) if (k in o) { if ((k === "active" && o.active !== false) || o[k] === null) delete pv[k]; else pv[k] = structuredClone((o as Record<string, unknown>)[k]); } }
      dirty.delete(x.path);
      const inst = instanceOf2(x)!; delete inst.overrides![x.partKey!]; if (!Object.keys(inst.overrides!).length) delete inst.overrides;
    }
    recordFile(before, formatLayout(layout), `apply ${parts.length} override(s) to the prefab`);
    structural = true;
    carryForSave(`applied ${parts.length} override(s) to the prefab: every instance has them now`);
    await save();
  };
  const overrideMenu = (path: string) => {
    const pn = world.byPath.get(path), n = partsOf(path).filter((x) => overridesOf(x)).length, all = !!pn?.source?.prefab;
    const none = n ? null : all ? "no object of this instance is overridden" : "nothing of it is overridden";
    return [
      { label: all ? `Revert All Overrides (${n})` : "Revert (the prefab's values)", run: () => void revertOverrides(path).catch(failed("revert")), off: none },
      { label: all ? `Apply All Overrides to Prefab (${n})` : "Apply to Prefab (every instance)", run: () => void applyOverrides(path).catch(failed("apply to the prefab")), off: none },
    ];
  };
  /** same-named siblings: the layout keeps both, the edit mode tells them apart by a #k suffix on the later ones
   * (`Twin`, `Twin#2`) that is never saved; a path in the game's code (world.byPath) finds the first of them only */
  const twins = () => {
    const groups = new Map<string, number>();
    for (const n of world.placed) { if (!n.source || n.instanceRoot) continue; const m = /#(\d+)$/.exec(n.path); if (m) { const base = n.path.slice(0, m.index); groups.set(base, Math.max(groups.get(base) ?? 1, +m[1])); } }
    return groups;
  };
  const twinNote = (pn: PlacedNode | null): string => {
    if (!pn?.source) return "";
    const base = pn.path.replace(/#\d+$/, ""), n = twins().get(base);
    if (!n) return "";
    const k = pn.path === base ? 1 : +pn.path.slice(base.length + 1);
    return `One of ${n} siblings named ${short(pn).replace(/#\d+$/, "")} (this is #${k}; the #k is the editor's, not saved). A path in the game's code finds the first only: rename one (F2) to tell them apart.`;
  };
  /** Unity's Edit › Select All (⌘A / Ctrl+A): every object of the hierarchy, a prefab instance as its root; the
   * hidden and the locked ones left out, as the box selection leaves them (Unity's pickable rule) */
  const selectAll = () => {
    const list = world.placed.filter((n) => n.source && !n.instanceRoot && !underSet(viewHidden, n.path) && !underSet(pickLocked, n.path));
    const left = world.placed.filter((n) => n.source && !n.instanceRoot).length - list.length;
    setSelection(list, list[list.length - 1] ?? null);
    panels?.status(list.length ? `${list.length.toLocaleString()} object(s) selected${left ? ` (${left.toLocaleString()} hidden or locked left out)` : ""} · Esc: select none` : "nothing to select");
  };
  const selectInstances = (path: string) => {
    const id = instanceOf(path)?.prefab ?? (editingPrefab?.path === path ? editingPrefab.id : null);
    if (!id) { panels?.status("select a prefab's instance"); return; }
    const list = world.placed.filter((n) => n.source?.prefab === id).map((n) => editable(n)).filter((x): x is PlacedNode => !!x);
    setSelection(list, list[0] ?? null); panels?.status(`selected ${list.length} instance(s) of ${id}`);
  };
  // Unity's animation preview (the Inspector's preview of a model's clips): a clip of the rigs' glb retargeted by node
  // name onto the selected object (systems/anim.ts, as the game does), played here only; Stop, another object, a save or
  // Play put every node it moved back as it was. A rig's own nodes take the clip as loaded; the layout's nodes (a
  // vehicle's parts) in the glTF loader's mirrored keys, as the game's code passes `mirror`.
  const clipLib = ctx.clips?.length ? new Clips(ctx.clips) : null;
  let animPreview: { path: string; name: string; g: AnimationGroup; saved: Map<TransformNode, TRS> } | null = null;
  const clipTargets = new Map((ctx.clips ?? []).map((g) => [g.name, new Set(g.targetedAnimations.map((ta) => (ta.target as Node).name))]));
  const animClips = (path: string) => {
    const t = world.nodes.get(path); if (!t || !clipLib) return [];
    const names = new Set([t.name, ...t.getDescendants(false).map((n) => n.name)]);
    return [...clipTargets].map(([name, tg]) => ({ name, matched: [...tg].filter((n) => names.has(n)).length, of: tg.size, seconds: (() => { const g = ctx.clips!.find((x) => x.name === name)!; return (g.to - g.from) / (g.targetedAnimations[0]?.animation.framePerSecond || 30); })() }))
      .filter((c) => c.matched > 0 && c.matched * 2 >= c.of).sort((a, b) => b.matched / b.of - a.matched / a.of);
  };
  const inRig = (t: TransformNode) => [...(ctx.rigs?.values() ?? [])].some((r) => t === r.root || t.isDescendantOf(r.root));
  /** a character's start clip (layout `clip`, Unity's Animator default state): its rig's clips and the one chosen */
  const rigNode = (path: string) => { const pn = world.byPath.get(path); return pn?.source?.skinned ? pn : pn?.children.find((c) => c.source?.skinned) ?? null; };
  const startClip = (path: string) => {
    const rn = rigNode(path), s = rn?.source, r = s && ctx.rigs?.get(s.rig ?? s.mesh ?? "");
    // under an Animator (on the character or its object): the Animator's default state plays, not the start clip
    const c = rn ? rn.anim?.controller ?? rn.parentNode?.anim?.controller : undefined;
    const animator = c ? { controller: c, default: resolveController(animLib, c)?.default ?? null } : null;
    return s && r ? { clips: (r.clips ?? []).map((g) => g.name), value: s.clip ?? null, animator } : null;
  };
  const setStartClip = async (path: string, clip: string | null) => {
    if (refuse()) return;
    const s = rigNode(path)?.source; if (!s || (s.clip ?? null) === clip) return;
    flush();
    const before = formatLayout(layout);
    if (clip) s.clip = clip; else delete s.clip;
    recordFile(before, formatLayout(layout), `start clip of ${path.split("/").pop()}`);
    // shown at once: the clips stopped, the new one's first frame on the character (as the edit mode loads it)
    const rn = rigNode(path), groups = rn ? world.characterClips.get(rn.path) ?? [] : [];
    if (groups.length) { for (const g of groups) g.stop(); const g = clip ? groups.find((x) => x.name === clip) : null; if (g) { g.start(false, 1, g.from, g.from); g.goToFrame(g.from); g.pause(); } rebuild = false; }
    made(path, `${path.split("/").pop()} plays ${clip ?? "no clip"} from the start (saved)`);
    await save();
  };
  const stopAnim = () => {
    stopGlb(); restOwn();
  };
  /** the model's clip preview stopped, its pose put back */
  const stopGlb = () => {
    if (!animPreview) return;
    const p = animPreview; animPreview = null;
    p.g.stop(); p.g.dispose();
    for (const [n, v] of p.saved) applyTRS(n, v);
    panels?.refresh();
  };
  // the object's own clips (layout `anim`, scene/keyclips.ts), edited in place on its layout node as an FX object's
  // particles are: one undo step per edit ("anim:<path>"), saved with the layout. A clip's pose shows in the edit view
  // only: every node under the object is kept as it was first and put back by Stop, another object, a save or Play
  let ownRest: { path: string; nodes: Map<TransformNode, TRS & { on: boolean }> } | null = null;
  const restOwn = () => {
    if (!ownRest) return;
    for (const [n, v] of ownRest.nodes) { applyTRS(n, v); n.setEnabled(v.on); }
    world.resetLooks(); // the looks a clip keyed: their own materials back to the shared ones
    ownRest = null; panels?.refresh();
  };
  /** every node under the object kept as it is (once per object), for a pose to be put back; the nodes and their turns */
  const keepRest = (path: string) => {
    const root = world.nodes.get(path); if (!root) return null;
    stopGlb();
    if (ownRest?.path !== path) {
      restOwn();
      const nodes = new Map<TransformNode, TRS & { on: boolean }>();
      for (const n of [root, ...root.getChildTransformNodes(false)]) nodes.set(n, { ...readTRS(n), on: n.isEnabled(false) });
      ownRest = { path, nodes };
    }
    const rest = ownRest.nodes;
    return {
      node: (p: string) => world.nodes.get(p), rest: (p: string) => { const n = world.nodes.get(p); return n ? rest.get(n)?.rot : undefined; },
      // each node's own value of a property, as kept (Write Defaults in a preview)
      look: (p: string) => world.look(p),
      restValue: (p: string, prop: KeyProp, axis: 0 | 1 | 2) => {
        if (isLookProp(prop)) return world.look(p)?.base(prop, axis);
        const n = world.nodes.get(p), r = n && rest.get(n); if (!r) return undefined;
        if (prop === "pos") return r.pos[axis];
        if (prop === "scl") return r.scl[axis];
        if (prop === "active") return r.on ? 1 : 0;
        const e = new Quaternion(r.rot[0], r.rot[1], r.rot[2], r.rot[3]).toEulerAngles();
        return ([e.x, e.y, e.z][axis] * 180) / Math.PI;
      },
    };
  };
  const poseOwn = (path: string, clip: KeyClip, t: number) => {
    const k = keepRest(path); if (!k) return;
    poseClip(clip, path, t, k.node, k.rest, k.look);
    // the Inspector shows the posed values (as Unity's in the Animation window), a few times a second while it plays
    const now = performance.now(); if (now - poseShown > 150) { poseShown = now; panels?.refresh(); }
  };
  let poseShown = 0;
  /** a node moved by hand while a clip poses it (Record off): its own place is the new one (Stop keeps it) */
  const movedUnderPose = (path: string, after: TRS) => { const n = world.nodes.get(path), r = n && ownRest?.nodes.get(n); if (r) Object.assign(r, after); };
  /** a clip or controller put back by an undo: waiting for Save unless it is as on disk again */
  const markAnimOrBack = (k: string) => {
    const f = animFileOf(k), o = animObjOf(f);
    if (o && onDisk.has(f) && !newAnim.has(f) && diskAnim.get(f) === JSON.stringify(o)) changedAnim.delete(f); else markAnim([k]);
  };
  const markAnim = (keys: string[]) => { for (const k of keys) changedAnim.add(animFileOf(k)); };
  const NAME_OK = /^[A-Za-z0-9_][A-Za-z0-9_ .()-]{0,63}$/;
  /** an animation entry's state for the undo stack: an object's Animator (`animref:<path>`), a controller, a clip; null
   * when there is none */
  const animEntry = (k: string): unknown => structuredClone(k.startsWith("animref:") ? world.byPath.get(k.slice(8))?.source?.anim ?? null : k.startsWith("clip:") ? animLib.clips[k.slice(5)] ?? null : k.startsWith("tl:") ? animLib.timelines?.[k.slice(3)] ?? null : animLib.controllers[k.slice(5)] ?? null);
  /** a state put back by an undo or a redo: an Animator on or off its object; a clip or a controller made again (its file
   * written by the next save) or taken out (a file not saved yet forgotten; one on disk removed by the next save) */
  const applyAnim = (k: string, state: unknown) => {
    if (k.startsWith("animref:")) {
      const src = world.byPath.get(k.slice(8))?.source;
      if (src) { if (state) src.anim = structuredClone(state) as AnimatorRef; else delete src.anim; structural = true; }
    } else {
      const ext: AnimExt = k.startsWith("clip:") ? "anim" : k.startsWith("tl:") ? "timeline" : "controller", name = k.slice(k.indexOf(":") + 1), f = `${name}.${ext}`;
      const lib = libOfExt(ext);
      if (state == null) {
        if (animLib.files[f]) animPaths.set(f, animLib.files[f]);
        delete lib[name]; delete animLib.files[f]; changedAnim.delete(f);
        if (newAnim.has(f)) newAnim.delete(f); else if (onDisk.has(f)) goneAnim.add(f);
      } else {
        if (!lib[name]) lib[name] = structuredClone(state);
        else { const o = lib[name] as Record<string, unknown>; for (const x of Object.keys(o)) delete o[x]; Object.assign(o, structuredClone(state)); }
        animLib.files[f] ??= animPaths.get(f) ?? `assets/animations/${f}`;
        goneAnim.delete(f); if (!onDisk.has(f)) newAnim.add(f);
        if (onDisk.has(f) && diskAnim.get(f) === JSON.stringify(lib[name])) changedAnim.delete(f); else changedAnim.add(f);
      }
    }
    lastData.set(k, structuredClone(state));
    restOwn(); animWin.refresh(); animatorWin.refresh(); showAnimator(); project.refresh(); if (k.startsWith("tl:")) timelineWin.refresh();
  };
  /** one undo step over animation entries: their states before, the change, their states after (a change returning false
   * records nothing) */
  const animStep = (keys: string[], change: () => boolean | void): boolean => {
    const before = keys.map((k) => animEntry(k));
    if (change() === false) return false;
    const steps = keys.map((k, i) => ({ data: k, before: before[i], after: animEntry(k) })).filter((x) => JSON.stringify(x.before) !== JSON.stringify(x.after));
    for (const x of steps) lastData.set(x.data, structuredClone(x.after));
    if (steps.length) { undo.push(steps.length === 1 ? steps[0] : { many: steps }); redo.length = 0; }
    return true;
  };
  /** a character's model clips (its rig's glb clips): the states its Animator may name besides the clips of assets/animations */
  const modelsOf = (path: string) => { const pn = world.byPath.get(path); return pn ? rigClipsOf(world.characterClips, ctx.rigs, pn) ?? [] : []; };
  /** the object's Animator Controller (layout `anim.controller`) when the project has it */
  const ctrlOf = (path: string) => { const n = animRef(world.byPath.get(path))?.controller; return n && animLib.controllers[n] ? n : null; };
  /** the controller whose graph (states, transitions, parameters, layers) the object's Animator plays: its own, or its
   * Override Controller's base (down the line: an override of an override); the Animator window edits that one, as Unity's */
  const graphCtrlOf = (path: string) => {
    let n = ctrlOf(path); const seen = new Set<string>();
    while (n && animLib.controllers[n]?.base && !seen.has(n)) { seen.add(n); n = animLib.controllers[n].base!; }
    return n && animLib.controllers[n] && !animLib.controllers[n].base ? n : null;
  };
  /** the undo keys an edit of the object's clips touches: its controller and its states' clips */
  const animKeys = (path: string) => { const c = ctrlOf(path); return c ? [`ctrl:${c}`, ...controllerClipNames(resolveController(animLib, c) ?? { states: [] }).filter((x) => animLib.clips[x]).map((x) => `clip:${x}`)] : []; };
  const ownAnim = (path: string) => {
    const pn = world.byPath.get(path);
    if (pn?.bone) return { anim: null, controller: null, why: `${short(pn)} is a bone of the model: its clips are on the object with the Animator` };
    if (!pn?.source || pn.prefabNode) return { anim: null, controller: null, why: `${pn ? short(pn) : path} is a part of a prefab's instance: its Animator goes on the instance (or Unpack Prefab first)` };
    const c = ctrlOf(path);
    return { anim: c ? controllerClips(animLib, c, modelsOf(path)) : null, controller: c ?? (pn.source.anim?.controller || null) };
  };
  /** a new file of the Animation window's (kept for Save, a new one in assets/animations) */
  const newAnimFile = (f: string) => { animLib.files[f] = `assets/animations/${f}`; newAnim.add(f); changedAnim.add(f); queueMicrotask(() => project.refresh()); };
  const uniqueCtrl = (base: string) => { const b = base.replace(/[^A-Za-z0-9_ .()-]/g, "_").slice(0, 50) || "Animator"; let n = b; for (let i = 2; animLib.controllers[n] || animLib.files[`${n}.controller`]; i++) n = `${b} ${i}`; return n; };
  /** a new controller named after the object, on it (no undo step of its own: the caller's) */
  const makeAnimator = (path: string, c: string) => {
    animLib.controllers[c] = { states: [] }; newAnimFile(`${c}.controller`);
    world.byPath.get(path)!.source!.anim = { controller: c }; structural = true;
  };
  /** Unity's Add Component › Animator: an Animator whose Controller is None (no file made: pick one with ▾, or the
   * Animation window's Create New Clip makes one named after the object), kept for Save; one undo step. (2026-12-10:
   * it made an empty controller named after the object, left behind when another was picked next) */
  const addAnimator = (path: string): string | null => {
    if (refuse()) return null;
    const pn = world.byPath.get(path), src = pn?.source; if (!pn || !src || ownAnim(path).why) return null;
    const have = ctrlOf(path); if (have) return have;
    if (src.anim) return src.anim.controller;
    animStep([`animref:${path}`], () => { src.anim = { controller: "" }; structural = true; });
    panels?.status(`${short(pn)}: an Animator, Controller None: pick one with ▾, or Create New Clip makes one · not saved`);
    showAnimator(); animatorWin.refresh();
    return "";
  };
  /** Unity's Create New Clip: assets/animations/<name>.anim, a state of the object's controller (made when it has none,
   * Unity's Animator added with it); the first state is the default. Kept for Save, as every edit; one undo step */
  /** a model (glb) clip as the keys of a clip of its own (Unity's ⌘D on an imported clip): each bone it moves under the
   * object, Position / Rotation (degrees, unwrapped) / Scale per axis, its keys as the glb has them (straight between
   * them, as its baked frames are), the ones a straight line already passes through left out; or why it cannot be */
  const modelClipKeys = (path: string, name: string): { tracks: KeyTrack[] } | string => {
    const g = modelsOf(path).find((x) => x.name === name); if (!g) return `${name} is not a clip of this object's model`;
    const pathOf = new Map<unknown, string>(); for (const [p, b] of world.bones) pathOf.set(b.node, p);
    const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
    const unwrap = (ref: number, v: number) => { let d = (v - ref) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return ref + d; };
    // the keys a straight line between those kept passes through (within eps) left out; the first and the last kept
    const reduce = (k: [number, number][], eps: number): [number, number][] => {
      if (k.length <= 2) return k;
      const out: [number, number][] = [k[0]]; let a = 0;
      for (let i = 1; i < k.length - 1; i++) {
        const n = k[i + 1];
        const fits = (j: number) => { const s0 = (k[j][0] - k[a][0]) / Math.max(1e-9, n[0] - k[a][0]); return Math.abs(k[a][1] + (n[1] - k[a][1]) * s0 - k[j][1]) <= eps; };
        let ok = true; for (let j = a + 1; j <= i && ok; j++) ok = fits(j);
        if (!ok) { out.push(k[i]); a = i; }
      }
      out.push(k[k.length - 1]);
      return out;
    };
    const tracks: KeyTrack[] = []; let outside = 0;
    for (const ta of g.targetedAnimations) {
      const p = pathOf.get(ta.target);
      if (!p || !p.startsWith(path + "/")) { outside++; continue; }
      const a = ta.animation, prop: KeyProp | null = a.targetProperty === "position" ? "pos" : a.targetProperty === "rotationQuaternion" ? "rot" : a.targetProperty === "scaling" ? "scl" : null;
      if (!prop) continue;
      const fps = a.framePerSecond || 30, keys = a.getKeys().filter((k) => k.frame >= g.from - 1e-6 && k.frame <= g.to + 1e-6);
      const vals = keys.map((k) => {
        if (prop === "rot") { const e = (k.value as Quaternion).toEulerAngles(); return [e.x, e.y, e.z].map((x) => (x * 180) / Math.PI); }
        const v = k.value as Vector3; return [v.x, v.y, v.z];
      });
      if (prop === "rot") for (let i = 1; i < vals.length; i++) for (const ax of [0, 1, 2]) vals[i][ax] = unwrap(vals[i - 1][ax], vals[i][ax]);
      for (const ax of [0, 1, 2] as const) {
        const pts = keys.map((k, i) => [r4((k.frame - g.from) / fps), r4(vals[i][ax])] as [number, number]);
        tracks.push({ path: p.slice(path.length + 1), prop, axis: ax, keys: reduce(pts, prop === "rot" ? 0.01 : 1e-4) });
      }
    }
    if (!tracks.length) return outside ? `${name} moves bones that are not under ${short(world.byPath.get(path)!)}: put the Animator on the model's object (its bones' parent)` : `${name} has no keys to copy`;
    return { tracks };
  };
  const createOwnClip = (path: string, name: string, fromModel?: string, given?: { tracks: KeyTrack[]; rotation?: "quaternion"; sampleRate?: number; said: string }): KeyClip | null => {
    if (refuse()) return null;
    if (!NAME_OK.test(name)) { panels?.status(`"${name}": letters, digits, _ - . ( ) and spaces only, 64 at most`); return null; }
    if (animLib.clips[name] || animLib.files[`${name}.anim`]) { panels?.status(`assets/animations has a clip ${name} already: another name (or add that one to the controller)`); return null; }
    const pn = world.byPath.get(path); if (!pn?.source || ownAnim(path).why) return null;
    const copy = fromModel ? modelClipKeys(path, fromModel) : null;
    if (typeof copy === "string") { panels?.status(`not copied: ${copy}`); return null; }
    const had = ctrlOf(path), c = had ?? uniqueCtrl(short(pn));
    const clip: KeyClip = { name, tracks: given?.tracks ?? copy?.tracks ?? [] };
    // Quaternion by default (no gimbal flip between two keys: a foot keyed near 90° spun round in Euler); the window's
    // Rotation menu sets Euler back
    clip.rotation = given?.rotation ?? "quaternion"; if (given?.sampleRate && given.sampleRate !== 30) clip.sampleRate = given.sampleRate;
    animStep([`ctrl:${c}`, `animref:${path}`, `clip:${name}`], () => {
      if (!had) makeAnimator(path, c);
      animLib.clips[name] = clip; newAnimFile(`${name}.anim`);
      const ctl = animLib.controllers[c]; ctl.states.push(name); if (!ctl.default) ctl.default = name;
      changedAnim.add(`${c}.controller`);
    });
    panels?.status(given ? `clip ${name} made: ${given.said} (${clip.tracks.length} properties, ${clip.tracks.reduce((n, t) => n + t.keys.length, 0)} keys; assets/animations/${name}.anim, a state of ${c}) · not saved (⌘Z takes it back)`
      : fromModel ? `clip ${name} made from ${fromModel} (${clip.tracks.length} properties, ${clip.tracks.reduce((n, t) => n + t.keys.length, 0)} keys; assets/animations/${name}.anim, a state of ${c}): edit its keys · not saved (⌘Z takes it back)`
      : `clip ${name} made (assets/animations/${name}.anim, a state of ${c}): Add Property, then keys · not saved (⌘Z takes it back)`);
    showAnimator();
    return clip;
  };
  // ---- Retarget from another character (Unity's Humanoid, baked: retarget.ts): another humanoid character's clip made
  // a clip of this one's, its bones paired by their part, the hips' moves scaled by the legs' length
  /** the character under an object: its bones (paths, nodes, rest) in the skeleton's order, its parts */
  const humanOf = (objPath: string) => {
    const pn = world.byPath.get(objPath), ch = pn ? characterOf(pn) : null; if (!ch) return null;
    const list = [...world.bones].filter(([, b]) => b.character === ch).map(([p, b]) => ({ path: p, node: b.node, rest: { pos: b.pos, rot: b.rot, scl: b.scl } as TRS }));
    const sk = skeletonOf(ch), h = mergedRoles(mapHumanoid(sk), rigOf(ch)?.humanoid);
    return h.humanoid ? { ch, list, sk, roles: h.roles as Record<string, string | undefined> } : null;
  };
  /** the project's humanoid models that no placed character uses (their rig as loaded, at rest): a clip of theirs
   * retargets as a placed character's does, without the model in the scene (Unity: any humanoid clip of the project) */
  const tplRest = new Map<string, Map<TransformNode, TRS>>();
  const unplacedHumans = () => {
    // (a rig by each of its names: its meshes', and its file's and mesh's, "Hero/Body"; listed once)
    const used = new Set(world.placed.filter((n) => n.source?.skinned).map((n) => ctx.rigs?.get(n.source!.rig ?? n.source!.mesh ?? ""))), seen = new Set<unknown>();
    const out: { key: string; rig: { root: TransformNode; clips?: AnimationGroup[] }; human: { ch: string; list: { path: string; node: TransformNode; rest: TRS }[]; sk: { name: string; parent: number }[]; roles: Record<string, string | undefined> }; clips: AnimationGroup[] }[] = [];
    for (const [key, r] of ctx.rigs ?? []) {
      if (used.has(r) || seen.has(r)) continue;
      seen.add(r);
      const bones = (r.meshes.find((m) => m.skeleton)?.skeleton?.bones ?? []).map((b) => b.getTransformNode()).filter((t): t is TransformNode => !!t);
      if (!bones.length) continue;
      const at = new Map(bones.map((b, i) => [b as Node, i]));
      const sk = bones.map((b) => { let k = -1; for (let p = b.parent; p; p = p.parent) if (at.has(p)) { k = at.get(p)!; break; } return { name: b.name, parent: k }; });
      const h = mapHumanoid(sk); if (!h.humanoid) continue;
      if (!tplRest.has(key)) tplRest.set(key, new Map(bones.map((b) => [b, readTRS(b)])));
      const rest = tplRest.get(key)!, set = new Set<unknown>(bones);
      // the clips that move this skeleton (a model file holds other objects' clips too: a lock's, an arrow's)
      const clips = (r.clips ?? []).filter((g) => new Set(g.targetedAnimations.map((ta) => ta.target).filter((x) => set.has(x))).size * 3 >= Math.max(3, bones.length));
      out.push({ key, rig: r as unknown as { root: TransformNode; clips?: AnimationGroup[] }, human: { ch: key, list: bones.map((b) => ({ path: b.name, node: b, rest: rest.get(b)! })), sk, roles: h.roles as Record<string, string | undefined> }, clips });
    }
    return out;
  };
  /** the objects of the other humanoid characters and their clips (the model's, their own), then the project's humanoid
   * models not in the scene */
  const retargetSources = (path: string) => {
    const me = humanOf(path)?.ch; if (!me) return [];
    const out: { object: string; name: string; clips: { key: string; name: string; seconds: number }[] }[] = [];
    for (const n of world.placed) {
      if (!n.source?.skinned || n.path === me) continue;
      const obj = n.parentNode && !n.parentNode.bone ? n.parentNode : n;
      if (!humanOf(obj.path) || out.some((o) => o.object === obj.path)) continue;
      const clips = [...modelsOf(obj.path).map((g) => ({ key: `glb:${g.name}`, name: g.name, seconds: groupLength(g) })),
        ...(ownAnim(obj.path).anim?.clips ?? []).map((c) => ({ key: `own:${c.name}`, name: c.name, seconds: Number(clipLengthOf(c.name)) }))].filter((c) => c.seconds > 0);
      if (clips.length) out.push({ object: obj.path, name: short(obj), clips });
    }
    for (const u of unplacedHumans()) if (u.clips.length) out.push({ object: `rig:${u.key}`, name: `${u.key} (a model, not in the scene)`, clips: u.clips.map((g) => ({ key: `glb:${g.name}`, name: g.name, seconds: groupLength(g) })).filter((c) => c.seconds > 0) });
    return out;
  };
  const retargetClip = (path: string, name: string, from: string, key: string, keepFeet: boolean, feetIK = keepFeet): KeyClip | null => {
    if (refuse()) return null;
    // a model not in the scene: its rig as loaded, its clip played on it (an animation group of its file)
    const tpl = from.startsWith("rig:") ? unplacedHumans().find((u) => u.key === from.slice(4)) ?? null : null;
    const dst = humanOf(path), src = tpl ? tpl.human : humanOf(from), srcName = tpl ? tpl.key : short(world.byPath.get(from)!);
    if (!dst || !src) { panels?.status(`not retargeted: ${!dst ? short(world.byPath.get(path)!) : from} has no humanoid skeleton (Rig: Set up IK + FK reads one)`); return null; }
    const clipName = key.slice(4), group = tpl ? tpl.clips.find((g) => g.name === clipName) ?? null : null;
    if (tpl && !group) { panels?.status(`not retargeted: ${clipName} is not a clip of ${tpl.key}`); return null; }
    const got = tpl ? { tracks: [] as KeyTrack[] } : key.startsWith("glb:") ? modelClipKeys(from, clipName) : animLib.clips[clipName] ? { tracks: animLib.clips[clipName].tracks } : `${clipName} is not a clip of ${from}`;
    if (typeof got === "string") { panels?.status(`not retargeted: ${got}`); return null; }
    const srcClip: KeyClip = { name: clipName, tracks: got.tracks, ...(animLib.clips[clipName]?.rotation && key.startsWith("own:") ? { rotation: animLib.clips[clipName].rotation } : {}) };
    const length = group ? groupLength(group) : clipLength(srcClip), fps = group ? group.targetedAnimations[0]?.animation.framePerSecond || 30 : (key.startsWith("own:") ? animLib.clips[clipName]?.sampleRate : undefined) ?? 30;
    if (!(length > 0)) { panels?.status(`not retargeted: ${clipName} has no keys`); return null; }
    if (dst.list.some((b) => !b.path.startsWith(path + "/"))) { panels?.status(`not retargeted: the bones are not under ${short(world.byPath.get(path)!)}: put the Animator on the model's object (its bones' parent)`); return null; }
    const byName = (h: NonNullable<ReturnType<typeof humanOf>>, role: string) => { const n = h.roles[role]; return n ? h.list[h.sk.findIndex((b) => b.name === n)] : undefined; };
    // the skeleton from its hips down (the Armature above them is the model's: its turn is not the clip's)
    const fromHips = (h: NonNullable<ReturnType<typeof humanOf>>) => { const hp = byName(h, "Hips")?.node; return (n: string) => { const b = h.list[h.sk.findIndex((x) => x.name === n)]; return !!hp && !!b && (b.node === hp || b.node.isDescendantOf(hp)); }; };
    const inS = fromHips(src), inD = fromHips(dst);
    const { pairs: all, child, copied } = pairBones(src.sk, dst.sk, src.roles, dst.roles, (n) => { const r = readName(n); return `${r.side ?? ""}:${r.body}`; });
    const pairs = all.filter(([d, s]) => inD(dst.sk[d].name) && inS(src.sk[s].name));
    const pairOf = new Map(pairs.map(([d, s]) => [d, s]));
    const list: RetargetPair[] = pairs.map(([d, s]) => {
      const c = child.get(d);
      return { src: src.list[s].node, dst: dst.list[d].node, path: dst.list[d].path.slice(path.length + 1), ...(c !== undefined ? { child: { src: src.list[pairOf.get(c)!].node, dst: dst.list[c].node } } : {}) };
    });
    const hipsD = byName(dst, "Hips"), hips = list.find((p) => p.dst === hipsD?.node);
    if (!hips) { panels?.status("not retargeted: the hips are not paired"); return null; }
    const sides = ["Left", "Right"], part = (h: NonNullable<ReturnType<typeof humanOf>>, r: string) => byName(h, r)?.node;
    const legs = sides.map((sd) => ({ src: ["UpperLeg", "LowerLeg", "Foot"].map((r) => part(src, sd + r)!), dst: ["UpperLeg", "LowerLeg", "Foot"].map((r) => part(dst, sd + r)!) }));
    const feet = sides.map((sd) => ({ src: [part(src, sd + "Foot"), part(src, sd + "Toes")].filter((x): x is TransformNode => !!x), dst: [part(dst, sd + "Foot"), part(dst, sd + "Toes")].filter((x): x is TransformNode => !!x) }))
      .map((f) => (f.src.length === f.dst.length ? f : { src: f.src.slice(0, 1), dst: f.dst.slice(0, 1) }));
    // both characters at rest, the scene put back as it was after
    stopAnim();
    const srcRoot = tpl ? tpl.rig.root : world.nodes.get(from)!, dstRoot = world.nodes.get(path)!;
    const kept = new Map<TransformNode, TRS>();
    for (const n of [srcRoot, ...srcRoot.getChildTransformNodes(false), dstRoot, ...dstRoot.getChildTransformNodes(false)]) kept.set(n, readTRS(n));
    for (const b of [...src.list, ...dst.list]) applyTRS(b.node, b.rest);
    const restRot = new Map(src.list.map((b) => [b.path, b.rest.rot]));
    let res: ReturnType<typeof retarget>;
    if (group) { group.start(false, 1, group.from, group.to); group.pause(); }
    try {
      res = retarget({ srcRoot, dstRoot, pairs: list, hips, legs, feet, length, fps, keepFeet, feetIK,
        pose: group ? (t) => group.goToFrame(group.from + t * fps)
          : (t) => poseClip(srcClip, from, t, (p) => world.nodes.get(p), (p) => restRot.get(p) ?? (kept.get(world.nodes.get(p)!)?.rot)) });
    } finally { group?.stop(); for (const [n, v] of kept) applyTRS(n, v); }
    const left = dst.list.length - list.length, fingers = copied.filter((d) => pairs.some(([x]) => x === d)).length;
    return createOwnClip(path, name, undefined, { tracks: res.tracks, rotation: "quaternion", sampleRate: fps,
      said: `${clipName} of ${srcName}${tpl ? " (a model not in the scene)" : ""} retargeted, ${list.length} bones paired${fingers ? ` (${fingers} finger joints the source lacks turned as their neighbours)` : ""}${left ? ` (${left} of this character's without a match keep their rest pose)` : ""}, the hips' moves × ${res.scale.toFixed(2)} (the legs' length)${feetIK ? ", the feet where the source's are (IK)" : keepFeet ? ", the feet kept on the ground" : ""}${res.turned ? `, its facing turned ${res.turned}°` : ""}` });
  };
  // ---- Stand Pose (Inspector › Rig): a humanoid's arms brought down from a T-pose (or any pose) to its sides, the elbows
  // a little bent, the hands along the forearms: through the editor's own move path (Record on in the Animation window:
  // keyed at the playhead; off: a pose of the edit view), one step; Make Stand Clip keeps that pose as a clip of its own
  // (one key), the Animator's default when it has none (so the game shows it standing, not in its T-pose)
  /** the arms' bones of a humanoid with their target directions, from its pose now: [bone, from (world), to (world)] */
  /** the arms' angle out from the body for Stand Pose and its clip (the Rig section's slider; kept in this browser) */
  let armsOut = 9; try { const v = Number(localStorage.getItem("pk-stand-arms")); if (v >= 0 && v <= 60 && localStorage.getItem("pk-stand-arms") !== null) armsOut = v; } catch { /* the default */ }
  const standArms = (objPath: string) => {
    const hm = humanOf(objPath), root = world.nodes.get(objPath); if (!hm || !root) return null;
    const node = (role: string) => { const n = hm.roles[role]; const i = n ? hm.sk.findIndex((b) => b.name === n) : -1; return i >= 0 ? hm.list[i].node : null; };
    const m = root.computeWorldMatrix(true), up = Vector3.TransformNormal(Vector3.Up(), m).normalize(), fwd = Vector3.TransformNormal(new Vector3(0, 0, 1), m).normalize(), lat = Vector3.TransformNormal(new Vector3(1, 0, 0), m).normalize();
    const at = (n: TransformNode) => { n.computeWorldMatrix(true); return n.getAbsolutePosition().clone(); };
    const hips = node("Hips"); if (!hips) return null;
    const D = Math.PI / 180, out: { bone: TransformNode; dir: () => Vector3; to: Vector3 }[] = [];
    for (const side of ["Left", "Right"]) {
      const ua = node(side + "UpperArm"), la = node(side + "LowerArm"), hd = node(side + "Hand"); if (!ua || !la || !hd) continue;
      const tip = hd.getChildren((x) => x.getClassName() === "TransformNode", true)[0] as TransformNode | undefined;
      // out to the body's own side (the shoulder's side of the hips), whatever the arm does now (down already, or forward)
      const sideDir = lat.scale(Math.sign(Vector3.Dot(at(ua).subtract(at(hips)), lat)) || (side === "Left" ? -1 : 1));
      const d0 = up.scale(-Math.cos(armsOut * D)).add(sideDir.scale(Math.sin(armsOut * D))).add(fwd.scale(Math.sin(3 * D))).normalize();
      const w = fwd.subtract(d0.scale(Vector3.Dot(fwd, d0))).normalize(), fd = d0.scale(Math.cos(12 * D)).add(w.scale(Math.sin(12 * D))).normalize();
      const inward = sideDir.scale(-1), w2 = inward.subtract(fd.scale(Vector3.Dot(inward, fd))).normalize(), hdDir = fd.scale(Math.cos(6 * D)).add(w2.scale(Math.sin(6 * D))).normalize();
      out.push({ bone: ua, dir: () => at(la).subtract(at(ua)), to: d0 }, { bone: la, dir: () => at(hd).subtract(at(la)), to: fd });
      if (tip) out.push({ bone: hd, dir: () => at(tip).subtract(at(hd)), to: hdDir });
    }
    return out.length ? { hm, arms: out } : null;
  };
  /** the arms of a humanoid posed standing: the moves (each bone's before and after) */
  const standMoves = (objPath: string) => {
    const s = standArms(objPath); if (!s) return null;
    const pathOf = new Map(s.hm.list.map((b) => [b.node, b.path]));
    const before = new Map(s.arms.map((a) => [a.bone, readTRS(a.bone)]));
    for (const a of s.arms) aim(a.bone, a.dir(), a.to);
    return s.arms.map((a) => ({ path: pathOf.get(a.bone)!, before: before.get(a.bone)!, after: readTRS(a.bone) }));
  };
  /** arms out within 25° of level: a T-pose (as the character is shown now) */
  const tposed = (objPath: string) => {
    const hm = humanOf(objPath), root = world.nodes.get(objPath); if (!hm || !root) return false;
    const node = (role: string) => { const n = hm.roles[role]; const i = n ? hm.sk.findIndex((b) => b.name === n) : -1; return i >= 0 ? hm.list[i].node : null; };
    const up = Vector3.TransformNormal(Vector3.Up(), root.computeWorldMatrix(true)).normalize();
    return ["Left", "Right"].every((sd) => { const a = node(sd + "UpperArm"), b = node(sd + "LowerArm"); if (!a || !b) return false; a.computeWorldMatrix(true); b.computeWorldMatrix(true); const v = b.getAbsolutePosition().subtract(a.getAbsolutePosition()).normalize(); return Math.abs(Vector3.Dot(v, up)) < Math.sin(25 * Math.PI / 180); });
  };
  /** the object a character's pose and clips belong to (its Animator's): the object above a skinned node, else itself */
  const poseObject = (path: string) => { const pn = world.byPath.get(path); if (!pn) return null; return pn.source?.skinned && pn.parentNode && !pn.parentNode.bone ? pn.parentNode.path : path; };
  const standPose = (path: string) => {
    if (refuse()) return;
    const obj = poseObject(path), on = obj ? world.nodes.get(obj) : undefined; if (on) for (const ch of new Set([...world.bones.values()].filter((b) => b.node === on || b.node.isDescendantOf(on)).map((b) => b.character))) { restPose(ch); resting.delete(ch); } // (its new pose shown from now on)
    const moves = obj ? standMoves(obj) : null;
    if (!moves) { panels?.status("Stand Pose: select a humanoid character (Rig: its arms and hands found)"); return; }
    recordMany(moves);
    setSelection(selection, selected); // the Rig section drawn again (its T-pose line gone)
    if (!animWin.isOpen() || !document.querySelector(".pk-anim.rec-on")) panels?.status(`${short(world.byPath.get(obj!)!)}: arms down (${moves.length} bones), in the edit view only: with Record on in the Animation window it is keyed; Make Stand Clip keeps it as a clip`);
  };
  const standClip = (path: string) => {
    if (refuse()) return;
    const obj = poseObject(path), hm = obj ? humanOf(obj) : null; if (!obj || !hm) { panels?.status("Make Stand Clip: select a humanoid character"); return; }
    stopAnim();
    const kept = new Map(hm.list.map((b) => [b.node, readTRS(b.node)]));
    for (const b of hm.list) applyTRS(b.node, b.rest);
    const moves = standMoves(obj);
    for (const [n, v] of kept) applyTRS(n, v);
    if (!moves) { panels?.status("Make Stand Clip: its arms and hands were not found"); return; }
    const tracks: KeyTrack[] = [];
    for (const mv of moves) {
      const e = new Quaternion(mv.after.rot[0], mv.after.rot[1], mv.after.rot[2], mv.after.rot[3]).toEulerAngles(), deg = [e.x, e.y, e.z].map((x) => Math.round((x * 180 / Math.PI) * 1e4) / 1e4);
      for (const ax of [0, 1, 2] as const) tracks.push({ path: mv.path.slice(obj.length + 1), prop: "rot", axis: ax, keys: [[0, deg[ax]], [1, deg[ax]]] });
    }
    // "Stand" when the project has none (the graph shows it whole); else the object's name (without a model's "_Tpose")
    const names = new Set(Object.keys(animLib.clips)), taken = (n: string) => names.has(n) || !!animLib.files[`${n}.anim`];
    const base = taken("Stand") ? `${short(world.byPath.get(obj)!).replace(/[ _-]?t[ _-]?pose$/i, "")} Stand`.replace(/[^A-Za-z0-9_ .()-]/g, "_") : "Stand";
    let name = base; for (let i = 2; taken(name); i++) name = `${base} ${i}`;
    const had = ctrlOf(obj) ? resolveController(animLib, ctrlOf(obj)!)?.default ?? null : null;
    const c = createOwnClip(obj, name, undefined, { tracks, rotation: "quaternion", said: `the arms down from its rest pose (${moves.length} bones)${had ? `; the Animator's default stays ${had}` : ", the Animator's default (the game shows it standing)"}` });
    if (c) { animWin.refresh(); animWin.open(name); } // shown on the character at once (the Animation window on it)
  };
  /** the controller's states changed (a clip added or taken out, the default): one undo step */
  const editStates = (path: string, f: (c: AnimController) => void, what: string) => {
    if (refuse()) return;
    const c = graphCtrlOf(path); if (!c) return; // (an Override Controller's states are its base's: edited there, as Unity's)
    f(animLib.controllers[c]);
    markAnim([`ctrl:${c}`]); recordData(`ctrl:${c}`);
    panels?.status(`${c}: ${what}, not saved`); showAnimator(); animWin.refresh(); animatorWin.refresh();
  };
  // the Project panel's work on the Animation window's files (Unity's Create, Duplicate, Rename and Delete of .anim and
  // .controller assets): in the editor's memory, one undo step each, written (or removed) by the next Save
  const animFile = (file: string) => {
    const base = file.split("/").pop()!, dot = base.lastIndexOf("."), name = base.slice(0, dot), ext = base.slice(dot + 1) as AnimExt;
    return { name, ext, f: base, dir: file.slice(0, file.lastIndexOf("/")), key: keyOfExt(ext, name) };
  };
  const animTaken = (name: string, ext: AnimExt) => !!libOfExt(ext)[name] || !!animLib.files[`${name}.${ext}`];
  const animIn = (dir: string) => (dir === "assets/animations" || dir.startsWith("assets/animations/") ? dir : "assets/animations");
  /** a quoted name in the game's code (the code may play a clip or look a controller up by it) */
  const inCode = (name: string) => { const re = new RegExp(`["'\`]${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`); return Object.keys(ctx.sources).filter((k) => re.test(ctx.sources[k])); };
  const animFiles = {
    create(ext: AnimExt, name: string, dir: string): { file?: string; error?: string } {
      if (refuse()) return { error: why() };
      if (!NAME_OK.test(name)) return { error: `"${name}": letters, digits, _ - . ( ) and spaces only, 64 at most` };
      if (animTaken(name, ext)) return { error: `assets/animations has ${ext === "anim" ? "a clip" : ext === "timeline" ? "a timeline" : "a controller"} ${name} already (one name once: the game looks them up by name)` };
      const f = `${name}.${ext}`, file = `${animIn(dir)}/${f}`;
      animPaths.set(f, file);
      animStep([keyOfExt(ext, name)], () => applyAnim(keyOfExt(ext, name), ext === "anim" ? { name, tracks: [] } : ext === "timeline" ? { duration: 5, tracks: [] } : { states: [] }));
      panels?.status(`made ${file}, not saved (the next Save writes it; ⌘Z takes it back)`);
      return { file };
    },
    duplicate(file: string): { file?: string; error?: string } {
      const a = animFile(file), obj = animEntry(a.key) as Record<string, unknown> | null;
      if (!obj) return { error: `${a.name}: not loaded` };
      let n = `${a.name} 1`; for (let i = 2; animTaken(n, a.ext); i++) n = `${a.name} ${i}`;
      const made = animFiles.create(a.ext, n, a.dir); if (made.error) return made;
      const copy = structuredClone(obj); if (a.ext === "anim") copy.name = n;
      applyAnim(keyOfExt(a.ext, n), copy); // the same step: its "after" is the copy
      const top = undo[undo.length - 1]; if (top && "data" in top && top.data === keyOfExt(a.ext, n)) top.after = structuredClone(copy);
      panels?.status(`duplicated ${a.name} as ${n} (${made.file}), not saved (⌘Z takes it back)`);
      return made;
    },
    rename(file: string, to: string): string | null {
      if (refuse()) return why();
      const a = animFile(file);
      if (!NAME_OK.test(to)) return `"${to}": letters, digits, _ - . ( ) and spaces only, 64 at most`;
      if (to === a.name) return null;
      if (animTaken(to, a.ext)) return `${to}: assets/animations has one of that name already`;
      const code = inCode(a.name); if (code.length) return `the game's code names ${a.name} (${code.join(", ")}): rename it there first`;
      const newKey = keyOfExt(a.ext, to), obj = animEntry(a.key) as Record<string, unknown> | null; if (!obj) return `${a.name}: not loaded`;
      // what names it follows: a clip's controllers (their states, their default, their transitions), a controller's objects
      // (an Override Controller follows too: a clip it swaps or swaps in; a controller renamed, the overrides of it)
      const ctrls = a.ext === "anim" ? Object.entries(animLib.controllers).filter(([, c]) => controllerClipNames(c).includes(a.name) || Object.entries(c.overrides ?? {}).some(([o, x]) => o === a.name || x === a.name)).map(([n]) => n)
        : a.ext === "controller" ? Object.entries(animLib.controllers).filter(([, c]) => c.base === a.name).map(([n]) => n) : [];
      const objs = a.ext === "controller" ? world.placed.filter((x) => x.source?.anim?.controller === a.name).map((x) => x.path) : [];
      const inPrefab = a.ext === "controller" ? world.placed.find((x) => !x.source && animRef(x)?.controller === a.name) : undefined;
      if (inPrefab) return `${a.name}: the prefab ${inPrefab.instanceRoot?.split("/").pop() ?? ""}'s ${short(inPrefab)} plays it, and a rename does not follow into prefabs yet`;
      animPaths.set(`${to}.${a.ext}`, `${a.dir}/${to}.${a.ext}`);
      animStep([a.key, newKey, ...ctrls.map((c) => `ctrl:${c}`), ...objs.map((o) => `animref:${o}`)], () => {
        const copy = structuredClone(obj); if (a.ext === "anim") copy.name = to;
        applyAnim(newKey, copy); applyAnim(a.key, null);
        for (const c of ctrls) {
          const ct = animLib.controllers[c];
          if (ct.base === a.name && a.ext === "controller") { ct.base = to; changedAnim.add(`${c}.controller`); continue; }
          if (ct.overrides) ct.overrides = Object.fromEntries(Object.entries(ct.overrides).map(([o, x]) => [o === a.name ? to : o, x === a.name ? to : x]));
          // the controller and each of its layers: states, default, transitions, places, info, and the Sub-State Machine each
          // state sits in (the second review of 2026-12-03: a renamed state fell out of its machine, a stale entry left)
          for (const ly of [ct, ...(ct.layers ?? [])] as { states: string[]; default?: string; transitions?: { from: string; to: string }[]; graph?: Record<string, unknown>; info?: Record<string, { blend?: { motions?: { clip: string }[] } }>; groups?: Record<string, string> }[]) {
            ly.states = ly.states.map((x) => (x === a.name ? to : x)); if (ly.default === a.name) ly.default = to;
            for (const t of ly.transitions ?? []) { if (t.from === a.name) t.from = to; if (t.to === a.name) t.to = to; }
            if (ly.graph?.[a.name]) { ly.graph[to] = ly.graph[a.name]; delete ly.graph[a.name]; }
            if (ly.info?.[a.name]) { ly.info[to] = ly.info[a.name]; delete ly.info[a.name]; }
            for (const i of Object.values(ly.info ?? {})) for (const m of i.blend?.motions ?? []) if (m.clip === a.name) m.clip = to;
            if (ly.groups && a.name in ly.groups) { ly.groups[to] = ly.groups[a.name]; delete ly.groups[a.name]; }
          }
          changedAnim.add(`${c}.controller`);
        }
        for (const o of objs) { const src = world.byPath.get(o)!.source!; src.anim = { controller: to }; structural = true; }
      });
      project.refresh(); animWin.refresh(); animatorWin.refresh(); showAnimator();
      panels?.status(`renamed ${a.name} to ${to}${ctrls.length ? ` (its controllers follow: ${ctrls.join(", ")})` : ""}${objs.length ? ` (its objects follow: ${objs.map((x) => x.split("/").pop()).join(", ")})` : ""}, not saved (⌘Z takes it back)`);
      return null;
    },
    remove(file: string): string | null {
      if (refuse()) return why();
      const a = animFile(file), used = animUsers(file);
      if (used.length) return `${a.name} is used by ${used.slice(0, 3).join(", ")}${used.length > 3 ? ` and ${used.length - 3} more` : ""}`;
      const code = inCode(a.name); if (code.length) return `the game's code names ${a.name} (${code.join(", ")})`;
      animStep([a.key], () => applyAnim(a.key, null));
      panels?.status(`deleted ${file}${onDisk.has(a.f) ? " (the next Save removes the file; Undo save brings it back)" : ""}, not saved (⌘Z puts it back)`);
      return null;
    },
  };
  /** what the Project panel's preview says of an animation file */
  const describeAnim = (file: string): string[] => {
    const base = file.split("/").pop()!, dot = base.lastIndexOf("."), name = base.slice(0, dot);
    if (base.endsWith(".controller")) {
      const c = animLib.controllers[name]; if (!c) return ["not loaded (saved after the page opened?)"];
      const users = world.placed.filter((x) => animRef(x)?.controller === name).map((x) => x.path);
      return [`Animator Controller: ${c.states.length} state${c.states.length === 1 ? "" : "s"}`, ...c.states.map((x) => `${x === c.default ? "▶ " : "· "}${x}${c.info?.[x]?.blend ? ` (Blend Tree: ${c.info[x].blend!.motions.map((m) => m.clip).join(", ") || "no motion"})` : animLib.clips[x] ? ` (${clipLengthOf(x)} s)` : " (the model's clip, or missing)"}${x === c.default ? " · default" : ""}`), users.length ? `on: ${users.join(", ")}` : "on no object"];
    }
    const clip = animLib.clips[name]; if (!clip) return ["not loaded (saved after the page opened?)"];
    const props = [...new Set(clip.tracks.map((t) => `${t.path || "(the object)"} · ${({ pos: "Position", rot: "Rotation", scl: "Scale", active: "Active", visible: "Renderer Enabled", color: "Material Color", emission: "Material Emission", alpha: "Material Alpha", uv: "Texture Offset" } as Record<string, string>)[t.prop]}`))];
    const ctrls = Object.entries(animLib.controllers).filter(([, c]) => controllerClipNames(c).includes(name)).map(([n]) => n);
    return [`Animation clip: ${clipLengthOf(name)} s${clip.loop === false ? ", once" : ", looped"}${clip.events?.length ? `, ${clip.events.length} event${clip.events.length === 1 ? "" : "s"}` : ""}`, ...props, ctrls.length ? `in: ${ctrls.join(", ")}` : "in no controller"];
  };
  /** what uses an animation file: a clip by the controllers holding it, a controller by the objects whose Animator names it */
  const animUsers = (file: string) => {
    const base = file.split("/").pop()!, name = base.slice(0, base.lastIndexOf("."));
    if (base.endsWith(".timeline")) return []; // nothing names a timeline but the game's code (inCode)
    return base.endsWith(".controller") ? world.placed.filter((x) => animRef(x)?.controller === name).map((x) => x.path)
      : Object.entries(animLib.controllers).filter(([, c]) => controllerClipNames(c).includes(name)).map(([n]) => `controller ${n}`);
  };
  const clipLengthOf = (n: string) => { const c = animLib.clips[n]; return c ? c.tracks.reduce((m, t) => Math.max(m, t.keys.length ? t.keys[t.keys.length - 1][0] : 0), 0).toFixed(2) : "0.00"; };
  /** a double-click on an animation file: the first object playing it selected, the Animation window on that clip */
  const openAnimFile = (file: string) => {
    const base = file.split("/").pop()!, name = base.slice(0, base.lastIndexOf("."));
    if (base.endsWith(".timeline")) { timelineWin.open(name); return; }
    const ctl = base.endsWith(".controller") ? name : Object.entries(animLib.controllers).find(([, c]) => controllerClipNames(c).includes(name))?.[0];
    const pn = ctl ? world.placed.find((x) => animRef(x)?.controller === ctl) : null;
    if (!pn) { panels?.status(`${name}: no object in the scene plays it (an object's Animator names its controller)`); return; }
    select(pn); animWin.open(base.endsWith(".anim") ? name : undefined);
  };
  /** Unity's Create › Animator Override Controller, put on the object: a new controller of the object's (beside its file),
   * its states its base's, no clip swapped yet; the object plays it. Two undo steps (the file, the Animator's pick) */
  async function makeOverride(pn: PlacedNode, base: string) {
    if (refuse()) return;
    const n = (await askText(`The Override Controller's name (it plays ${base}'s states with clips of its own):`, uniqueCtrl(`${short(pn)} Override`), "Create"))?.trim();
    if (!n) return;
    const dir = (animLib.files[`${base}.controller`] ?? "assets/animations/x").replace(/\/[^/]+$/, "");
    const r = animFiles.create("controller", n, dir); if (r.error) { panels?.status(`not made: ${r.error}`); return; }
    const k = keyOfExt("controller", n), obj: AnimController = { states: [], base, overrides: {} };
    applyAnim(k, obj); // (the same step as the file: its "after" is the override)
    const top = undo[undo.length - 1]; if (top && "data" in top && top.data === k) top.after = structuredClone(obj);
    restOwn();
    animStep([`animref:${pn.path}`], () => { pn.source!.anim = { controller: n }; structural = true; });
    project.refresh(); animWin.refresh(); animatorWin.refresh(); showAnimator();
    panels?.status(`made ${r.file}: an Override Controller of ${base}; ${short(pn)} plays it. Pick a clip in place of each of ${base}'s in the Inspector, not saved (⌘Z takes it back)`);
  }
  /** Unity's Animator section in the Inspector: the controller, its clips (states) and the default one */
  function showAnimator() {
    if (!panels) return;
    const pn = selection.length === 1 ? selected : null, ref = animRef(pn);
    if (!pn || !ref) { panels.showAnimator(null); return; }
    // a prefab's part: its Animator is the prefab's (shown; its controller's graph is edited in the Animator window)
    const partOf = pn.source ? null : `${short(pn)} is part of a prefab's instance: its Animator is the prefab's (its controller's states and transitions: the Animator button)`;
    const raw = animLib.controllers[ref.controller], c = resolveController(animLib, ref.controller), models = new Map(modelsOf(pn.path).map((g) => [g.name, g] as const));
    const secondsOf = (x: string) => (animLib.clips[x] ? Number(clipLengthOf(x)) : models.has(x) ? groupLength(models.get(x)!) : null);
    // an Override Controller: its base's clips (the first controller down the line's own), each with the one in its place
    const override = raw?.base ? {
      base: raw.base, missing: !animLib.controllers[raw.base],
      onPingBase: () => { const f = animLib.files[`${raw.base}.controller`]; if (!f || !project.reveal(f)) panels?.status(`${raw.base}.controller is not in assets/animations`); },
      rows: (() => { const b = resolveController(animLib, raw.base!); return b ? originalClipNames(b) : []; })().map((o) => {
        const x = raw.overrides?.[o] || null; return { original: o, clip: x, seconds: secondsOf(x ?? o), missing: !!x && secondsOf(x) === null };
      }),
      clips: [...new Set([...Object.keys(animLib.clips).sort(), ...models.keys()])],
      onSet: (o: string, x: string | null) => {
        if (refuse()) return;
        const k = `ctrl:${ref.controller}`, ov = (raw.overrides ??= {});
        if (x) ov[o] = x; else delete ov[o];
        markAnim([k]); recordData(k);
        panels?.status(`${ref.controller}: ${x ? `${x} plays in place of ${o}` : `${o} plays as itself`}, not saved`);
        showAnimator(); animWin.refresh(); animatorWin.refresh();
      },
    } : undefined;
    panels.showAnimator({
      controller: ref.controller, missing: !!ref.controller && !raw, override,
      onMakeOverride: raw && !raw.base && !partOf ? () => void makeOverride(pn, ref.controller) : undefined,
      controllers: Object.keys(animLib.controllers).sort(),
      onPick: (name) => {
        if (partOf || refuse() || (name && !animLib.controllers[name])) return;
        restOwn();
        animStep([`animref:${pn.path}`], () => { pn.source!.anim = { controller: name }; structural = true; });
        panels?.status(name ? `${short(pn)} plays the controller ${name} (${animLib.controllers[name].states.length} clips), not saved` : `${short(pn)}: Controller None (the Animator plays nothing), not saved`);
        animWin.refresh(); showAnimator();
      },
      states: (c?.states ?? []).map((x) => ({ name: x, seconds: animLib.clips[x] ? Number(clipLengthOf(x)) : models.has(x) ? groupLength(models.get(x)!) : 0, isDefault: c?.default === x, missing: !c?.info?.[x]?.blend && !animLib.clips[x] && !models.has(x), model: !animLib.clips[x] && models.has(x), ...(c?.info?.[x]?.blend ? { blend: true } : {}) })),
      why: onHold() ? "the AI is working: wait for its turn to end" : partOf,
      onPing: () => {
        // Unity's ping: the controller's file shown and marked in its folder; not saved yet, its folder (Animations)
        const f = animLib.files[`${ref.controller}.controller`] ?? `assets/animations/${ref.controller}.controller`;
        if (project.reveal(f)) { panels?.status(`${ref.controller}.controller in ${f.slice(0, f.lastIndexOf("/"))}${newAnim.has(`${ref.controller}.controller`) ? " (not saved yet: the next Save, ⌘S, writes it)" : ""}`); return; }
        project.showFolder(f.slice(0, f.lastIndexOf("/")));
        panels?.status(`${ref.controller}.controller is not on disk yet: it is written to ${f.slice(0, f.lastIndexOf("/"))} by the next Save (⌘S), then shows here`);
      },
      onOpen: (state) => animWin.open(state),
      onGraph: () => animatorWin.toggle(true),
      onDefault: (state) => editStates(pn.path, (x) => { if (state) x.default = state; else delete x.default; }, state ? `${state} plays from the start` : "no state plays from the start"),
      onRemove: () => {
        if (partOf || refuse()) return;
        restOwn();
        animStep([`animref:${pn.path}`], () => { delete pn.source!.anim; structural = true; });
        panels?.status(`${short(pn)}: Animator removed (its controller's file stays in assets/animations), not saved (⌘Z puts it back)`);
        animWin.refresh(); showAnimator();
      },
    });
  }
  const ownValue = (path: string, prop: KeyProp, axis: 0 | 1 | 2) => {
    const t = world.nodes.get(path); if (!t) return 0;
    if (isLookProp(prop)) { const v = world.look(path)?.get(prop, axis); return v === undefined ? (prop === "emission" || prop === "uv" ? 0 : 1) : Math.round(v * 1e4) / 1e4; }
    if (prop === "active") return t.isEnabled(false) ? 1 : 0;
    if (prop === "rot") { const v = readTRS(t), e = new Quaternion(v.rot[0], v.rot[1], v.rot[2], v.rot[3]).toEulerAngles(); return Math.round(((([e.x, e.y, e.z][axis]) * 180) / Math.PI) * 1e4) / 1e4; }
    const v = (prop === "pos" ? t.position : t.scaling).asArray()[axis];
    return Math.round(v * 1e4) / 1e4;
  };
  const partsUnder = (path: string) => {
    const root = world.byPath.get(path); if (!root) return [];
    const out: string[] = [""];
    const walk = (n: PlacedNode) => { for (const c of n.children) { out.push(c.path.slice(path.length + 1)); walk(c); } };
    walk(root);
    return out;
  };
  const playAnim = (name: string, loop: boolean, speed: number, path?: string) => {
    const pn = path ? world.byPath.get(path) ?? null : selected, t = pn && world.nodes.get(pn.path);
    if (!pn || !t || !clipLib) return;
    stopAnim(); restOwn();
    const saved = new Map<TransformNode, TRS>();
    for (const n of [t, ...t.getChildTransformNodes(false)]) saved.set(n, readTRS(n));
    // mirrored only onto nodes outside every loader root: a character's object holds its rig (its bones under the
    // loader's root, as the clip's own targets are)
    const g = clipLib.retarget(name, t, !inRig(t) && ![...(ctx.rigs?.values() ?? [])].some((r) => r.root.isDescendantOf(t)));
    if (!g) { panels?.status(`${name}: no node under ${short(pn)} takes it`); return; }
    g.start(loop, speed);
    animPreview = { path: pn.path, name, g, saved };
    panels?.status(`previewing ${name} on ${short(pn)} (the edit view only: Stop puts it back)`);
  };
  // Unity's Animation window (animwindow.ts): the preview above, its clip's nodes and keys on a timeline
  // ---- Mirror Pose and Onion skin (the Animation window's): the character under the window's object, its bones
  const charBones = (objPath: string) => {
    const pn = world.byPath.get(objPath), ch = pn ? characterOf(pn) : null;
    return ch ? [...world.bones].filter(([, b]) => b.character === ch).map(([p, b]) => ({ path: p, node: b.node, rest: { pos: b.pos, rot: b.rot, scl: b.scl } as TRS })) : [];
  };
  const mirrorable = new Map<string, boolean>();
  const onion = { on: false, stamp: "", meshes: [] as LinesMesh[] };
  const onionClear = () => { for (const m of onion.meshes) m.dispose(); onion.meshes = []; };
  /** the poses 2 and 4 frames before (red) and after (green) the playhead, faint, while it is still; the hands' and feet's
   * paths over the whole clip (the pose put back as it was after: a pose of the edit view stays) */
  const onionDraw = () => {
    const obj = animWin.objectPath(), info = animWin.clipInfo(); if (!obj || !info) return;
    const bones = charBones(obj); if (!bones.length) return;
    const at = new Map(bones.map((b, i) => [b.node as unknown, i]));
    const par = bones.map((b) => { for (let p = b.node.parent; p; p = p.parent) if (at.has(p)) return at.get(p)!; return -1; });
    const wrap = (t: number) => (info.loop && info.len > 0 ? ((t % info.len) + info.len) % info.len : Math.min(info.len, Math.max(0, t)));
    const ghosts = info.playing ? [] : [-2, -1, 1, 2].map((k) => ({ k, t: wrap(info.t + (k * 2) / info.fps) }));
    const ends = bones.map((_, i) => i).filter((i) => /^(hand|foot|wrist|ankle|paw)$/.test(readName(bones[i].node.name).body));
    const frames = Math.max(1, Math.round(info.len * info.fps)), trail = Array.from({ length: frames + 1 }, (_, k) => Math.min(info.len, k / info.fps));
    const keep = bones.map((b) => readTRS(b.node)), poses = new Map<number, Vector3[]>();
    animWin.sampleAt([...ghosts.map((g) => g.t), ...trail], (t) => { for (const b of bones) b.node.computeWorldMatrix(true); poses.set(t, bones.map((b) => b.node.getAbsolutePosition().clone())); });
    bones.forEach((b, i) => applyTRS(b.node, keep[i]));
    const line = (lines: Vector3[][], c: Color3, alpha: number) => {
      const m = CreateLineSystem("edit:onion", { lines }, scene); m.color = c; m.alpha = alpha;
      m.layerMask = HELPER_LAYER; m.renderingGroupId = 3; m.isPickable = false; onion.meshes.push(m); // over the model, as the skeleton
    };
    for (const g of ghosts) {
      const pos = poses.get(g.t); if (!pos) continue;
      line(bones.flatMap((_, i) => (par[i] >= 0 ? [[pos[par[i]], pos[i]]] : [])), g.k < 0 ? new Color3(1, 0.35, 0.3) : new Color3(0.35, 1, 0.45), Math.abs(g.k) === 1 ? 0.85 : 0.45);
    }
    for (const e of ends) line([trail.map((t) => poses.get(t)![e])], /foot|ankle/.test(readName(bones[e].node.name).body) ? new Color3(0.3, 0.85, 1) : new Color3(1, 0.85, 0.25), 0.85);
  };
  window.setInterval(() => {
    if (!onion.on) { if (onion.meshes.length) { onionClear(); onion.stamp = ""; } return; }
    const obj = animWin.objectPath(), info = animWin.clipInfo();
    const st = info ? `${obj}|${info.name}|${info.playing ? "playing" : info.t}|${info.edits}|${info.len}` : "";
    if (st === onion.stamp) return;
    onion.stamp = st; onionClear(); if (st) onionDraw();
  }, 150);
  // the places a window docks (floatwin.ts dockHub): the Project panel's tabs and the right panel's beside the Inspector
  let dockAll: DockApi | null = null;
  const docks = () => (dockAll ??= dockHub(() => [{ id: "project", api: project.dock, label: "Dock in the Project panel" }, ...(panels ? [{ id: "right", api: panels.rightDock, label: "Dock beside the Inspector" }] : [])]));
  const animWin = animationWindow({
    mirror: {
      can: (p) => { if (!mirrorable.has(p)) { const bs = charBones(p); mirrorable.set(p, bs.some((b) => readName(b.node.name).side === "Left") && bs.some((b) => readName(b.node.name).side === "Right")); } return mirrorable.get(p)!; },
      run: (p) => {
        const r = mirrorPose(charBones(p));
        if (typeof r === "string") { panels?.status(`Mirror Pose: ${r}`); return; }
        if (!r.length) { panels?.status("Mirror Pose: the pose is symmetric already"); return; }
        // the mirrored pose put on the bones, then recorded as a move of them all (keyed with Record, the edit view, Adjust)
        for (const m of r) { const n = world.nodes.get(m.path); if (n) applyTRS(n, m.after); }
        recordMany(r);
        panels?.status(`Mirror Pose: ${r.length} bones mirrored left ↔ right${animWin.willRecord(r[0].path) ? " (keyed at the playhead)" : adjust.on ? " (Adjust's layer)" : " (the edit view only; Record keys it)"}`);
      },
    },
    onion: { on: () => onion.on, toggle: () => { onion.on = !onion.on; onion.stamp = ""; if (!onion.on) onionClear(); panels?.status(onion.on ? "Onion skin: 2 and 4 frames before (red) and after (green) the playhead, the hands' and feet's paths" : "Onion skin off"); } },
    adjust: {
      on: () => adjust.on,
      toggle: () => { adjust.on = !adjust.on; if (!adjust.on) { adjustBusy = false; scene.animationsEnabled = true; } panels?.status(adjust.on ? "Adjust on: turn or move bones (the gizmo, IK) while the clip plays; the change shows on every frame, nothing written until Apply" : `Adjust off${adjust.offs.size ? `: its ${adjust.offs.size} change(s) kept, hidden (Adjust shows them again; Discard drops them)` : ""}`); },
      count: () => adjust.offs.size + adjust.pins.size,
      apply: () => {
        // the parts it changes: the offsets' nodes, each pinned limb's bones; the layer put on each frame's own pose
        const offs = new Map(adjust.offs), pins = new Map(adjust.pins), parts = new Map<string, { rot: boolean; pos: boolean }>();
        for (const [p, o] of offs) parts.set(p, { rot: !!o.rot, pos: !!o.pos });
        for (const [end, pin] of pins) for (const p of [pin.up, pin.mid, end]) parts.set(p, { rot: true, pos: parts.get(p)?.pos ?? false });
        adjustStep("Adjust applied", () => { adjust.offs.clear(); adjust.pins.clear(); adjust.shown.clear(); });
        const layer = () => {
          for (const [p, o] of offs) { const n = world.nodes.get(p); if (!n) continue; if (o.rot) n.rotationQuaternion = turnOfNode(n).multiply(o.rot); if (o.pos) n.position.addInPlace(o.pos); }
          const keep = adjust.pins; adjust.pins = pins; solvePins(); adjust.pins = keep;
        };
        panels?.status(animWin.applyAdjust(parts, layer, (p) => { const n = world.nodes.get(p); return n ? readTRS(n) : null; }));
      },
      discard: () => {
        const n = adjust.offs.size + adjust.pins.size;
        adjustStep("Adjust discarded", () => { adjust.offs.clear(); adjust.pins.clear(); });
        adjust.shown.clear(); animWin.refresh(); panels?.refresh();
        panels?.status(`Adjust: ${n} change(s) dropped (⌘Z brings them back)`);
      },
    },
    selected: () => { const a = animatorOf(selected); return a ? { path: a.path, name: short(a) } : null; },
    clips: (p) => animClips(p).map((c) => ({ name: c.name, seconds: c.seconds })),
    play: (n, loop, sp, p) => playAnim(n, loop, sp, p),
    stop: () => stopAnim(),
    seek: (t) => seekAnim(t),
    resume: () => { if (animPreview) animPreview.g.play(animPreview.g.loopAnimation); },
    state: () => animState(),
    tracks: () => {
      const g = animPreview?.g; if (!g) return [];
      const fps = g.targetedAnimations[0]?.animation.framePerSecond || 30, by = new Map<string, { props: Set<string>; keys: Set<number> }>();
      for (const ta of g.targetedAnimations) {
        const name = (ta.target as Node).name ?? "?", e = by.get(name) ?? { props: new Set<string>(), keys: new Set<number>() };
        e.props.add(ta.animation.targetProperty);
        for (const k of ta.animation.getKeys()) e.keys.add(Math.round(((k.frame - g.from) / fps) * 1000) / 1000);
        by.set(name, e);
      }
      return [...by].map(([node, e]) => ({ node, props: [...e.props], keys: [...e.keys].sort((a, b) => a - b) }));
    },
    selectNode: (name) => {
      const root = selected ? world.nodes.get(selected.path) : null; if (!root) return;
      const t = [root, ...root.getChildTransformNodes(false)].find((n) => n.name === name);
      const p = t ? [...world.nodes].find(([, n]) => n === t)?.[0] : undefined;
      if (p) select(world.byPath.get(p) ?? null); else panels?.status(`${name}: a node of the model (a bone), not one of the scene's objects`);
    },
    own: (p) => ownAnim(p),
    create: (p, n, from) => createOwnClip(p, n, from),
    retargetSources: (p) => retargetSources(p),
    // a clip of assets/animations offered to the object only when at least half of the nodes it keys are under it (the
    // Customer's clips key "Armature/Hips"…: on another character they move nothing)
    fits: (p, n) => {
      const c = animLib.clips[n]; if (!c) return true;
      const keyed = [...new Set(c.tracks.map((t) => t.path))]; if (!keyed.length) return true;
      return keyed.filter((k) => !k || world.nodes.has(`${p}/${k}`)).length * 2 >= keyed.length;
    },
    retarget: (p, n, from, key, feet, ik) => retargetClip(p, n, from, key, feet, ik),
    modelClip: (p, n) => { const r = modelClipKeys(p, n); return typeof r === "string" ? r : { name: n, tracks: r.tracks }; },
    changed: (p, live, what) => {
      if (refuse()) return;
      const keys = animKeys(p); markAnim(keys);
      if (!live) { recordDataMany(keys); showAnimator(); }
      panels?.status(`${p.split("/").pop()}: ${what}, not saved`);
    },
    library: () => Object.keys(animLib.clips).sort(),
    addState: (p, n) => editStates(p, (c) => { if (!c.states.includes(n)) c.states.push(n); if (!c.default) c.default = n; }, `clip ${n} added`),
    removeState: (p, n) => editStates(p, (c) => {
      c.states = c.states.filter((x) => x !== n); if (c.default === n) { if (c.states[0]) c.default = c.states[0]; else delete c.default; }
      for (const i of Object.values(c.info ?? {})) if (i.blend) i.blend.motions = i.blend.motions.filter((m) => m.clip !== n); // a Blend Tree's motion too
      const g = (c as { groups?: Record<string, string> }).groups; if (g && n in g) delete g[n]; // (its Sub-State Machine's entry: the second review of 2026-12-03)
    }, `clip ${n} taken out (its file stays in assets/animations)`),
    setDefault: (p, n) => editStates(p, (c) => { if (n) c.default = n; else delete c.default; }, n ? `${n} plays from the start` : "no clip plays from the start"),
    pose: (p, c, t) => poseOwn(p, c, t),
    rest: () => restOwn(),
    parts: (p) => partsUnder(p),
    value: (p, prop, axis) => ownValue(p, prop, axis),
    hasLook: (p) => world.meshes.has(p),
    clipEvents: (p, clip) => {
      const c = ctrlOf(p), ctl = c ? animLib.controllers[c] : null;
      if (!ctl) return { why: ownAnim(p).why ?? "add an Animator (Add Component › Animator) to give this clip events" };
      return {
        list: () => ctl.clipEvents?.[clip] ?? [],
        set: (l) => { if (l.length) (ctl.clipEvents ??= {})[clip] = l; else if (ctl.clipEvents) { delete ctl.clipEvents[clip]; if (!Object.keys(ctl.clipEvents).length) delete ctl.clipEvents; } },
      };
    },
    dock: () => docks(),
    status: (m) => panels?.status(m),
  });
  // Unity's Animator window (animatorwindow.ts): the object's controller as a graph, its parameters and transitions, a
  // preview with the game's own player
  const c0 = (p: string) => { const c = ctrlOf(p); return c ? resolveController(animLib, c) ?? null : null; };
  // the Timeline window (timelinewindow.ts): the project's timelines (assets/animations/<name>.timeline) edited in place,
  // one undo step an edit, saved with the animation files; its preview plays one in the edit view with the game's own
  // players (the clips', the effects', the camera moves'), its sounds through the page, and puts the objects back
  let tlPreview: { stop(): void } | null = null;
  const stopTimelinePreview = () => { tlPreview?.stop(); tlPreview = null; };
  const timelineWin = timelineWindow({
    selected: () => (selected ? { path: selected.path, name: short(selected) } : null),
    select: (p) => { const pn = world.byPath.get(p); if (pn) select(editable(pn)); },
    list: () => Object.keys(animLib.timelines ?? {}).sort(),
    get: (n) => animLib.timelines?.[n] ?? null,
    create: async () => {
      if (refuse()) return null;
      const n = (await askText("The new timeline's name:", "Intro", "Create"))?.trim();
      if (!n) return null;
      const r = animFiles.create("timeline", n, "assets/animations");
      if (r.error) { panels?.status(`not made: ${r.error}`); return null; }
      return n;
    },
    changed: (n, live, what) => {
      if (refuse()) return;
      markAnim([`tl:${n}`]);
      if (!live) { recordData(`tl:${n}`); project.refresh(); }
      panels?.status(`timeline ${n}: ${what}, not saved`);
    },
    clipNames: (p) => { const c = ctrlOf(p); return [...new Set([...(c ? controllerClipNames(resolveController(animLib, c) ?? { states: [] }) : []), ...modelsOf(p).map((g) => g.name), ...Object.keys(animLib.clips)])]; },
    layerNames: (p) => layerNamesOf(p),
    audioObjects: () => world.placed.filter((x) => x.source?.audio ?? x.audio).map((x) => x.path),
    fxObjects: () => world.placed.filter((x) => isParticleDef(x.particles)).map((x) => x.path),
    moves: () => ((ctx.effectsFile as { moves?: { name: string }[] } | undefined)?.moves ?? []).map((m) => m.name),
    exists: (p) => world.byPath.has(p),
    itemSeconds: (kind, it, obj) => {
      if (kind === "animation" && it.clip) { if (animLib.clips[it.clip]) return Number(clipLengthOf(it.clip)) / (it.speed ?? 1); const g = obj ? modelsOf(obj).find((x) => x.name === it.clip) : undefined; return g ? groupLength(g) / (it.speed ?? 1) : null; }
      if (kind === "camera" && it.move) { const m = ((ctx.effectsFile as { moves?: { name: string; wait: number; move: number; hold: number; back: number }[] } | undefined)?.moves ?? []).find((x) => x.name === it.move); return m ? m.wait + m.move + m.hold + m.back : null; }
      return null;
    },
    gameView: (on) => { const was = view.game; if (was !== on) { view.setGame(on, playerTarget()); panels?.setView(view.game); } return was; },
    preview: (n) => {
      const def = animLib.timelines?.[n]; if (!def) return null;
      stopTimelinePreview(); stopAnim(); stopLive();
      // the objects it moves (its animation and activation tracks'), each with what is under it, kept to be put back
      const roots = [...new Set(def.tracks.filter((k) => (k.kind === "animation" || k.kind === "activation") && k.object && world.nodes.has(k.object)).map((k) => k.object!))];
      const kept = new Map<TransformNode, TRS & { on: boolean }>();
      for (const r of roots) { const t = world.nodes.get(r)!; for (const x of [t, ...t.getChildTransformNodes(false)]) if (!kept.has(x)) kept.set(x, { ...readTRS(x), on: x.isEnabled(false) }); }
      const keptOf = (p: string) => { const x = world.nodes.get(p); return x ? kept.get(x) : undefined; };
      const anims = new Map<string, ReturnType<typeof controllerClips> & object>();
      for (const r of roots) { const c = ctrlOf(r), a = c ? controllerClips(animLib, c, modelsOf(r)) : null; if (a) anims.set(r, a); }
      const kc = new KeyClips(anims, (p) => world.nodes.get(p), (p) => keptOf(p)?.rot ?? (world.byPath.get(p) ?? world.bones.get(p))?.rot,
        (p, prop, axis) => {
          if (isLookProp(prop)) return world.look(p)?.base(prop, axis);
          const v = keptOf(p); if (!v) return undefined;
          if (prop === "pos") return v.pos[axis]; if (prop === "scl") return v.scl[axis]; if (prop === "active") return v.on ? 1 : 0;
          const e = new Quaternion(v.rot[0], v.rot[1], v.rot[2], v.rot[3]).toEulerAngles(); return ([e.x, e.y, e.z][axis] * 180) / Math.PI;
        }, (p) => world.look(p), { lib: animLib, models: (q) => modelsOf(q) });
      const unlate = kc.attach(scene);
      // its sounds: each object's Audio Source through the page (the game's audio engine does not run in the edit mode)
      const playing = new Map<string, HTMLAudioElement>();
      const sounds = {
        play: (p: string) => {
          const a = (world.byPath.get(p)?.source?.audio ?? world.byPath.get(p)?.audio); const f = a && audioClips().find((c) => c.name === a.clip); if (!a || !f) return false;
          playing.get(p)?.pause(); const el = document.createElement("audio"); el.preservesPitch = false; el.src = `/${f.file}`; el.volume = Math.min(1, Math.max(0, a.volume)); el.playbackRate = a.pitch; el.loop = a.loop;
          playing.set(p, el); void el.play().catch(() => {}); return true;
        },
        stop: (p: string) => { playing.get(p)?.pause(); playing.delete(p); return true; },
      };
      const tl = new Timelines({ [n]: def }, { keyClips: kc, effects: ctx.fx ?? null, sounds, node: (p) => world.nodes.get(p) });
      tl.onSignal = (_t, s, arg) => panels?.status(`timeline ${n}: signal ${s}${arg ? ` ("${arg}")` : ""}`);
      let t = 0, on = false;
      const restore = () => { for (const [x, v] of kept) { applyTRS(x, v); x.setEnabled(v.on); } };
      const seek = (to: number) => {
        kc.stopAll(); tl.stopAll(); for (const el of playing.values()) el.pause(); playing.clear(); restore();
        tl.play(n, { quiet: true }); kc.update(0);
        for (let x = 0; x < to - 1e-6; ) { const dt = Math.min(1 / 60, to - x); tl.update(dt, true); kc.update(dt); x += dt; }
        tl.pause(n); t = Math.max(0, tl.time(n)); on = false;
      };
      const p = {
        seek, time: () => t, playing: () => on,
        play: () => { if (tl.time(n) < 0 || t >= timelineLength(def) - 1e-6) seek(0); tl.pause(n, false); on = true; },
        pause: () => { tl.pause(n); on = false; },
        update: (dt: number) => { if (!on) return; tl.update(dt); kc.update(dt); const now = tl.time(n); if (now < 0 || !tl.isPlaying(n)) { on = false; t = now < 0 ? timelineLength(def) : now; } else t = now; },
        stop: () => { unlate(); kc.stopAll(); tl.stopAll(); for (const el of playing.values()) el.pause(); playing.clear(); restore(); on = false; if (tlPreview === p) tlPreview = null; },
      };
      tlPreview = p;
      return p;
    },
    status: (m) => panels?.status(m),
    dock: () => docks(),
  });
  const animatorWin = animatorWindow({
    selected: () => { const a = animatorOf(selected); return a ? { path: a.path, name: short(a) } : null; },
    exists: (p) => world.byPath.has(p),
    controller: (p) => { const c = graphCtrlOf(p); return c ? { name: c, ctrl: animLib.controllers[c] } : null; },
    clipInfo: (n) => {
      const c = animLib.clips[n]; if (c) return { seconds: Number(clipLengthOf(n)), loop: c.loop !== false };
      const g = selected ? modelsOf(selected.path).find((x) => x.name === n) : undefined;
      if (g) return { seconds: groupLength(g), loop: true, model: true };
      // a clip of another character file that fits its bones (A_Character_Idle.fbx's, as the game plays it on this rig)
      const f = selected ? animClips(selected.path).find((x) => x.name === n) : undefined;
      return f ? { seconds: f.seconds, loop: true, model: true } : null;
    },
    // the clips of assets/animations, then the selected character's own (its glb's), then the character files' clips that
    // fit its bones (Unity's Animator plays a clip of an FBX of its own on any rig of the same bones: a Blend Tree's
    // motion, a state's clip)
    library: () => [...new Set([...Object.keys(animLib.clips).sort(), ...(selected ? modelsOf(selected.path).map((g) => g.name) : []), ...(selected ? animClips(selected.path).map((c) => c.name).sort() : [])])],
    changed: (p, live, what) => {
      if (refuse()) return;
      const c = graphCtrlOf(p); if (!c) return;
      markAnim([`ctrl:${c}`]);
      if (!live) { recordData(`ctrl:${c}`); showAnimator(); animWin.refresh(); }
      panels?.status(`${c}: ${what}, not saved`);
    },
    addState: (p, n, layer = 0) => editStates(p, (c) => { const t = layer > 0 ? c.layers?.[layer - 1] : c; if (!t) return; if (!t.states.includes(n)) t.states.push(n); if (!t.default) t.default = n; }, `state ${n} added${layer > 0 ? ` to layer ${c0(p)?.layers?.[layer - 1]?.name ?? layer}` : ""}`),
    // an Avatar Mask's choices: a humanoid's body parts (from its avatar, Configure Avatar's), by the bones' paths under
    // the Animator's object; and every node under the object
    maskChoices: (p) => maskChoicesOf(p),
    openClip: (st) => animWin.open(st),
    anim: (p) => { const c = ctrlOf(p); return c ? controllerClips(animLib, c, modelsOf(p)) : null; },
    preview: (p) => keepRest(p),
    rest: () => restOwn(),
    late: (kc) => kc.attach(scene),
    status: (m) => panels?.status(m),
    dock: () => docks(),
  });
  // the Live Inspector (livewindow.ts, Animancer's): the selected object's clips with their weights, a click plays one; its
  // preview here plays them as the game's player does (an Animator's states, the character's clips, the project's by name)
  let livePreview: { path: string; kc: KeyClips; unlate: () => void } | null = null;
  const stopLive = () => { if (!livePreview) return; livePreview.unlate(); livePreview.kc.stopAll(); livePreview = null; restOwn(); };
  let sceneAssets: ReturnType<typeof sceneAssetsWindow> | null = null;
  let basic: ReturnType<typeof basicShell> | null = null; // Basic's own bar, when that is the mode
  let search: ReturnType<typeof palette> | null = null;
  // Help › Shortcuts and Quick tour (help.ts); the tour offered once in the status bar, the first time this browser opens it
  const help = editorHelp({ mod: MOD, status: (m) => panels?.status(m) });
  let history: ReturnType<typeof undoHistoryWindow> | null = null;
  let mixerWin: ReturnType<typeof mixerWindow> | null = null;
  let graphWin: ReturnType<typeof graphWindow> | null = null;
  let localeWin: ReturnType<typeof localeWindow> | null = null;
  let prefsWin: ReturnType<typeof preferencesWindow> | null = null;
  let pinWin: ReturnType<typeof inspectorWindow> | null = null;
  const liveWin = liveWindow({
    target: () => { const a = animatorOf(selected); return a ? { path: a.path, name: short(a) } : null; },
    player: () => livePreview?.kc ?? null,
    start: (p) => {
      stopLive(); stopAnim();
      const nodes = keepRest(p); if (!nodes) return null;
      const c = ctrlOf(p), a = c ? controllerClips(animLib, c, modelsOf(p)) : null;
      // direct control (Animancer's): a clip clicked stays; the controller's transitions are the Animator window's preview's
      // (the layers' too: a clip clicked on a layer stays there)
      if (a?.ctrl) a.ctrl = { ...a.ctrl, transitions: [], ...(a.ctrl.layers ? { layers: a.ctrl.layers.map((l) => ({ ...l, transitions: [] })) } : {}) };
      const kc = new KeyClips(new Map(a ? [[p, a]] : []), nodes.node, nodes.rest, nodes.restValue, nodes.look, { lib: animLib, models: (q) => (q === p ? modelsOf(p) : undefined) });
      kc.onEvent = (_q, name, arg, st) => panels?.status(`event ${name}${arg ? `("${arg}")` : ""} in ${st}`);
      if (a?.play) kc.play(p, a.play);
      // the layers' default states too (the Animator's preview's awake does both)
      (a?.ctrl?.layers ?? []).forEach((l, i) => { if (l.default) kc.play(p, l.default, { layer: i + 1 }); });
      // the object's own layers (the Inspector's Animation Layers), as the game's start adds them
      for (const l of world.byPath.get(p)?.source?.animLayers ?? []) kc.addLayer(p, l);
      livePreview = { path: p, kc, unlate: kc.attach(scene) };
      return kc;
    },
    stop: () => stopLive(),
    names: (p) => { const c = ctrlOf(p); return [...new Set([...(c ? resolveController(animLib, c)?.states ?? [] : []), ...modelsOf(p).map((g) => g.name), ...Object.keys(animLib.clips)])]; },
    layers: (p) => layerNamesOf(p),
    status: (m) => panels?.status(m),
    dock: () => docks(),
  });
  const animState = () => {
    if (!animPreview) return null;
    const g = animPreview.g, a = g.animatables[0], fps = g.targetedAnimations[0]?.animation.framePerSecond || 30;
    return { name: animPreview.name, path: animPreview.path, t: ((a?.masterFrame ?? g.from) - g.from) / fps, length: (g.to - g.from) / fps, playing: g.isPlaying };
  };
  const seekAnim = (seconds: number) => {
    if (!animPreview) return;
    const g = animPreview.g, fps = g.targetedAnimations[0]?.animation.framePerSecond || 30;
    if (g.isPlaying) g.pause();
    g.goToFrame(g.from + seconds * fps);
  };
  /** Unity's GameObject › 3D Object: the kit's built-in meshes (world.ts: Cube, a 1 u box; Plane, 10 × 10 u), at the view's
   * centre or under a row */
  const createPrimitive = async (kind: string, under: string | null) => {
    // a ProBuilder shape (scene/shapes.ts) at its default numbers, changed afterwards in its Mesh Renderer's Shape rows
    const name = shapeSpec(kind) ? shapeName(kind, {}) : kind;
    await placeMesh({ kind: "mesh", name, file: "builtin", family: "builtin" }, null, under);
  };
  // ---- Render Textures (scene/rendertex.ts): made, set and deleted from the Project panel, each written at once (as
  // Unity's asset: no undo step), their Inspector a window of its own (rtsettings.ts)
  const rtx = ctx.renderTextures;
  // (written quietly, no page reload for them: unsaved edits may wait)
  const holdWrites = () => (onHold() ? why() : null);
  const rtName = (file: string) => file.replace(/^.*\//, "").replace(/\.renderTexture$/, "");
  const rtText = (d: RenderTextureDef) => JSON.stringify({ width: d.width, height: d.height, filter: d.filter ?? "bilinear" }, null, 1) + "\n";
  const rtUsers = (name: string) => [
    ...world.placed.filter((x) => slotsOf(x).some((c) => c.def.type === "Camera" && (c.def as { targetTexture?: string }).targetTexture === name)).map((x) => `Camera on ${x.path}`),
    ...Object.entries(materialDefs).filter(([, d]) => [d.tex, d.emissiveTex, d.bump].includes(name)).map(([n]) => `material ${n}`),
    ...Object.entries(screenUi.data.elements).filter(([, e]) => e.make?.kind === "rawimage" && e.make.texture === name).map(([id, e]) => `Raw Image ${e.label ?? id}`),
  ];
  const rtWin = rtx ? rtSettings({
    def: (n) => rtx.defs[n] ?? null,
    set: async (n, d) => {
      if (holdWrites()) return holdWrites();
      try { await post([{ file: "anim", path: rtx.paths[n], text: rtText(d) }], true); } catch (e) { return (e as Error).message; }
      rtx.setDef(n, d); panels?.status(`${n}: ${d.width} × ${d.height}, ${d.filter ?? "bilinear"} (saved)`); return null;
    },
    picture: (n, c) => { const img = rtx.picture(n); if (!img || !rtx.drawing.some((x) => x.target === n)) return false; paintPicture(c, img); return true; },
    users: rtUsers,
  }) : null;
  const rtFiles = rtx ? {
    files: () => rtx.names().map((n) => rtx.paths[n]).filter(Boolean),
    create: async (name: string, dir: string) => {
      const hold = holdWrites(); if (hold) return { error: hold };
      if (!/^[A-Za-z0-9_][A-Za-z0-9_ .()-]{0,63}$/.test(name)) return { error: `"${name}": letters, digits, _ - . ( ) and spaces only, 64 at most` };
      if (rtx.has(name) || ctx.textureUrls?.[name]) return { error: `the project has a texture ${name} already (one name once: materials name them)` };
      const file = `${dir.startsWith("assets/textures") ? dir : "assets/textures"}/${name}.renderTexture`, d = { ...RENDER_TEXTURE_DEFAULTS };
      try { await post([{ file: "anim", path: file, text: rtText(d) }], true); } catch (e) { return { error: (e as Error).message }; }
      rtx.add(name, d, file); panels?.status(`made ${file} (256 × 256): give a Camera this Target Texture`); showComponents();
      return { file };
    },
    open: (file: string) => rtWin?.open(rtName(file)),
    remove: async (file: string) => {
      const hold = holdWrites(); if (hold) return hold;
      const n = rtName(file), used = rtUsers(n);
      if (used.length) return `${n} is used by ${used.slice(0, 3).join(", ")}${used.length > 3 ? ` and ${used.length - 3} more` : ""}`;
      try { await post([{ file: "anim", path: file, text: "", remove: true }], true); } catch (e) { return (e as Error).message; }
      rtx.remove(n); if (rtWin?.name === n) rtWin.hide(); showComponents();
      return null;
    },
  } : undefined;
  const project = buildProject({
    renderTextures: rtFiles,
    describeAnim: (f) => describeAnim(f),
    saveRig: (rig, file) => saveRig(rig, file),
    saveClips: async (folder, clips) => {
      // a name of the project's (a clip file anywhere in assets/animations) gets a number: clip names are the files'
      const taken = new Set([...Object.keys(animLib.clips), ...Object.keys(animLib.files).map((f) => f.replace(/\.(anim|controller)$/, ""))]);
      const named = clips.map((c) => { let n = c.name.replace(/[^A-Za-z0-9_ .()-]/g, "_"); const base = n; for (let i = 2; taken.has(n); i++) n = `${base} ${i}`; taken.add(n); return { c, n }; });
      const text = (c: KeyClip) => JSON.stringify(c, null, 1).replace(/\[[^[\]{}"]*\]/g, (m) => JSON.stringify(JSON.parse(m))) + "\n";
      try { await post(named.map(({ c, n }) => ({ file: "anim" as const, path: `assets/animations/${folder}/${n}.anim`, text: text({ name: n, tracks: c.tracks }) })), false); } // (the page reloads: its clips read again with them)
      catch (e) { panels?.status(`clips not exported (${(e as Error).message})`); return null; }
      return named.map(({ c, n }) => ({ name: n, from: c.name, renamed: n !== c.name }));
    },
    // (an object selected before the first listing showed no images in its fields, its own marked missing: drawn again,
    // unless a field is being typed in)
    listed: () => { if (!(document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLSelectElement || document.activeElement instanceof HTMLTextAreaElement)) { showSprite(); showComponents(); } },
    pendingAnim: () => [...newAnim].map((f) => animLib.files[f]).filter((p): p is string => !!p),
    // files taken out in the editor (deleted, renamed) and still on disk until the next Save: not listed
    goneAnim: () => [...goneAnim].map((f) => animPaths.get(f)).filter((p): p is string => !!p),
    animFiles,
    openAnim: (f) => openAnimFile(f),
    materials: () => Object.entries(materialDefs).map(([name, d]) => ({ name, color: d.color, tex: d.tex })),
    hasFamily: (f) => world.libraries.has(f),
    materialFrom: (src) => (src ? Object.keys(defs).find((k) => defs[k].source === src) ?? null : null),
    libraryReplace: (r) => libraryReplace(r).then(() => sceneAssets?.refresh()),
    // a VFX from the Asset Library (editor/libvfx.ts): a prefab of its FX objects, each where Unity puts it under the
    // prefab's root; placed like any prefab, opened (Open Prefab) to change its particles
    makeVfxPrefab: async (name, objects) => {
      if (refuse()) return null;
      flush();
      const before = formatLayout(layout), stem = name.replace(/[/\\]/g, "_") || "VFX";
      layout.prefabs ??= {};
      let id = stem; for (let k = 2; id in layout.prefabs || layout.prefabVariants?.[id]; k++) id = `${stem} ${k}`;
      layout.prefabs[id] = objects.map((o) => ({ path: o.name, parent: "", pos: o.pos, rot: o.rot, scl: o.scl, ...(o.active ? {} : { active: false as const }), particles: o.particles }) as LayoutNode);
      recordFile(before, formatLayout(layout), `VFX ${id}`);
      structural = true;
      await save();
      return id;
    },
    createMaterial: (b, t, m) => createMaterial(b, t ?? null, m).catch((e) => { failed("make the material")(e); return null; }),
    showMaterial: (name) => { if (!(name in materialDefs)) return; focusedMaterial = name; showMats(); panels?.showTab("Material"); panels?.status(`material ${name} in the Material tab (assets/materials.json): its changes save with Save`); },
    renameMaterial: (f, t) => renameMaterial(f, t).catch((e) => { failed("rename the material")(e); return false; }),
    deleteMaterial: (n) => deleteMaterial(n).catch((e) => { failed("delete the material")(e); return false; }),
    // the Project panel's models: each library's meshes, and a character's model its rig's skinned meshes (shown, pictured)
    meshes: () => { const m = familyMeshes(); for (const r of world.rigs.values()) if (r.family && !m.has(r.family)) m.set(r.family, [...new Set(r.meshes.filter((x) => x instanceof Mesh && x.getTotalVertices() > 0).map((x) => x.name))].sort()); return m; },
    materialSource: {
      scene, material: (n) => (n in materialDefs ? ctx.materials.get(n) : null),
      info: (n) => { const d = materialDefs[n] as unknown as Record<string, unknown> | undefined; if (!d) return []; const used = world.placed.filter((x) => x.mats?.includes(n)).length; return [`${d.kind ?? "standard"}${d.tex ? ` · ${String(d.tex)}` : " · no texture"}${d.blend ? ` · ${String(d.blend)}` : ""}`, `used by ${used} object${used === 1 ? "" : "s"} · drag to turn it`]; },
    },
    mesh: (f, n) => {
      const m = world.libraries.get(f)?.meshes.get(n);
      // a character's model (its rig's skinned meshes): the one named, or its biggest (a model's picture asks with no name)
      if (!m) { const rig = [...world.rigs.values()].find((r) => r.family === f), ms = (rig?.meshes ?? []).filter((x): x is Mesh => x instanceof Mesh && x.getTotalVertices() > 0); const c = n ? ms.find((x) => x.name === n) : ms.sort((a, b) => b.getTotalVertices() - a.getTotalVertices())[0]; return c ? { mesh: c, material: c.material } : null; } const mat = world.placed.find((x) => x.mesh === n && x.mats?.length)?.mats?.[0]; return { mesh: m, material: mat ? ctx.materials.get(mat) ?? null : null }; },
    usedBy: (a) => (a.kind === "anim" || a.kind === "controller" ? animUsers(a.file) : users(a).lines),
    // the Project panel's Prefabs folder: the layout's prefabs and variants, each with its instances in the scene
    prefabs: () => [...new Set([...Object.keys(layout.prefabs ?? {}), ...Object.keys(layout.prefabVariants ?? {})])].sort()
      .map((name) => ({ name, uses: prefabUses(name), ...(layout.prefabVariants?.[name]?.base ? { variantOf: layout.prefabVariants[name].base } : {}), ...(layout.prefabPinned?.[name] ? { keptFrom: layout.prefabPinned[name] } : {}),
        // an FX prefab (the VFX folder lists them): one with a Particle System inside
        ...((layout.prefabs?.[name] ?? []).some((n) => !!n.particles) ? { fx: true } : {}) })),
    // a prefab's preview under the Inspector (Tyler: "tôi cần 1 cái nơi để preview cho prefab … click vào cũng không
    // biết nó ra làm sao"): the objects of its first instance, each where it stands inside the instance (its root at
    // the origin), with the material the game draws it with; a thin instance gives the geometry of its master
    prefabView: (name) => {
      const root = world.placed.find((x) => x.source?.prefab === name || x.variant === name) ?? null;
      const parts: { mesh: AbstractMesh; material: Material | null; matrix: Matrix }[] = [];
      // its FX objects (a VFX prefab is only these): each Particle System where it sits in the instance
      const fx: { name: string; path: string; def: ParticleDef; matrix: Matrix }[] = [];
      if (root) {
        const inv = Matrix.Invert(root.world);
        const walk = (n: PlacedNode) => {
          const m = world.meshes.get(n.path) ?? world.thin.get(n.path)?.master ?? null;
          if (m && m.getTotalVertices() > 0) parts.push({ mesh: m, material: (n.mats?.[0] ? ctx.materials.get(n.mats[0]) ?? null : null) ?? m.material, matrix: n.world.multiply(inv) });
          const ps = particlesOf(n.path);
          if (ps && n.active !== false) fx.push({ name: n.path.split("/").pop()!, path: n.path, def: ps, matrix: n.world.multiply(inv) });
          for (const c of n.children) walk(c);
        };
        walk(root);
      }
      const uses = prefabUses(name), base = layout.prefabVariants?.[name]?.base ?? null;
      const def = layout.prefabs?.[name] ?? (base ? layout.prefabs?.[base] : undefined);
      const comps = (layout.prefabComponents?.[name] ?? (base ? layout.prefabComponents?.[base] : undefined) ?? []).map((c) => c.type);
      const lines = [`${base ? `a variant of ${base}` : "Prefab"} · ${uses} instance${uses === 1 ? "" : "s"} in the scene${def ? ` · ${def.length} object${def.length === 1 ? "" : "s"} in it` : ""}`];
      if (comps.length) lines.push(`on its root: ${comps.join(", ")}`);
      if (root) lines.push(`shown: ${root.path}`);
      return { parts, fx, texture: (t: string) => ctx.textureUrls?.[t], lines };
    },
    // Unity's double-click on a prefab: its first instance opened for editing (what is under it becomes editable), the
    // first one drawn in the scene (one under an inactive parent would be edited unseen: Unity's prefab stage always
    // shows the prefab), else the first
    openPrefab: (name) => {
      // the one already open: shown again (its root selected and framed), not refused
      if (editingPrefab?.id === name) { showOpenPrefab(); return editingPrefab.path; }
      const all = world.placed.filter((x) => x.source?.prefab === name || x.variant === name);
      const inst = all.find((x) => world.nodes.get(x.path)?.isEnabled()) ?? all[0]; if (!inst) return null;
      void openPrefab(inst.path).catch(failed("open the prefab")); return inst.path;
    },
    selectPrefab: (id) => { const list = world.placed.filter((x) => x.source?.prefab === id || x.variant === id); setSelection(list, list[0] ?? null); return list.length; },
    selectUsers: (a) => { const list = users(a).nodes.map((n) => editable(n)).filter((x): x is PlacedNode => !!x); const uniq = [...new Map(list.map((x) => [x.path, x])).values()]; setSelection(uniq, uniq[0] ?? null); return uniq.length; },
    place: (a, at, under) => void (a.kind === "prefab" ? placePrefab(a.name, at, under) : placeMesh(a, at, under)).catch(failed("place")),
    putOnSelection: (a) => void putOnSelection(a).catch(failed("put it on the selection")),
    putOnWhy: () => (selection.length ? (selection.every((x) => meshSwapWhy(x)) ? meshSwapWhy(selection[0]) : null) : "select an object in the scene first"),
    updateKept: (id) => void updateKeptAll(id).catch(failed("update from the prefab")),
    renamePrefab: (id, to) => renamePrefab(id, to).catch((e) => { failed("rename the prefab")(e); return false; }),
    deletePrefab: (id) => void deletePrefab(id).catch(failed("delete the prefab")),
    status: (m) => panels?.status(m),
    holdWrites: () => (onHold() ? why() : unsaved() ? "unsaved edits: save first (the page reloads after an asset file changes)" : null),
    unsaved: () => unsaved(),
    save: async () => { if (onHold()) return false; await save(); return !unsaved(); },
  });
  // the Scene Assets window (Window › Scene Assets): the assets the scene uses, each with Replace Asset…
  // ---- Basic's colour row (Tyler, 2026-11-18: "đổi màu"). A material's `color` multiplies its texture, so changing it
  // tints a textured thing and never flattens it (VISUAL_GUIDELINES §Materials: "do not replace a textured material with
  // a flat color and accidentally erase features"); `tex` is never touched here. The colours offered are the project's
  // own, because the palette belongs to each playable's approved profile, not to a list the editor carries (§Shared
  // rules). Changing a material changes every object that draws it, which the row says out loud; "only this one" makes
  // the thing a copy of its material first.
  const pickedMaterial = (): { pn: PlacedNode; name: string; def: Record<string, unknown> } | null => {
    const pn = selection.length === 1 ? selected : null; if (!pn) return null;
    const t = world.nodes.get(pn.path); if (!t) return null;
    const m = materialsOf(t).find((x) => defs[x.name]); if (!m) return null;
    return { pn, name: m.name, def: defs[m.name] };
  };
  const hexOf = (c: unknown): string => {
    const a = (Array.isArray(c) ? c : [1, 1, 1]) as number[];
    return "#" + [0, 1, 2].map((i) => Math.round(Math.max(0, Math.min(1, a[i] ?? 1)) * 255).toString(16).padStart(2, "0")).join("");
  };
  const rgbOf = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const usersOfMaterial = (name: string) => { let n = 0; eachNode((x) => { if (x.mats?.includes(name)) n++; }); return n; };
  const setColour = (hex: string) => {
    const p = pickedMaterial(); if (!p) { panels?.status("click a thing first, then pick a colour"); return; }
    const users = usersOfMaterial(p.name), colour = rgbOf(hex), name = short(p.pn);
    // its own colour again: nothing changes (a click on the ringed swatch said "7 things changed colour", lit Save and
    // made an Undo step for nothing; found on a real playable in Basic, 2026-11-24)
    if (hexOf(p.def.color) === hex.toLowerCase()) { panels?.status(`${name} is already this colour`); return; }
    setMaterial(p.name, { ...structuredClone(p.def), color: colour }, "colour changed");
    // the row draws the chosen swatch when it is built, and a colour change builds nothing: without this the ring stays
    // on the colour that was there before (Tyler, 2026-11-19). It also puts the new colour among the ones offered.
    sceneAssets?.pickChanged();
    panels?.status(users > 1 ? `${users} things changed colour: they all draw with ${p.name}` : `${name} changed colour`);
  };
  // ---- Basic's Numbers (Tyler, 2026-11-24, Basic's first package): the game's values, as Tune shows them while playing
  // (assets/config.spec.json: label, group, range, the two ends, a hint), changed here before playing. The same change
  // as the Advanced editor's Config tab: the config, waiting for Save, one Undo step each.
  let numSpec: ConfigSpec | null | undefined;
  const numbersPage = (body: HTMLElement) => {
    const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    if (numSpec === undefined) { body.append(mk("div", "none", "Reading the game's values…")); void loadConfigSpec().then((sp) => { numSpec = sp; sceneAssets?.refresh(); }); return; }
    const cfg = configDefaults as Record<string, unknown>, spec = numSpec ?? {};
    // in the spec's order with each group's keys together (withSpec's order: Bulldozer 069ai's spec has Ore and Rocks twice)
    const order = withSpec(spec, {}).configOrder ?? Object.keys(spec);
    const keys = order.filter((k) => spec[k] && spec[k].tune !== false && typeof cfg[k] === "number");
    const plain = Object.keys(cfg).filter((k) => typeof cfg[k] === "number" && !(k in spec));
    if (!keys.length && !plain.length) { body.append(mk("div", "none", "This playable has no values to change here yet. Ask the AI to add the ones you want to tune.")); return; }
    body.append(mk("div", "nlead", "The game's values. Try them with ▶ Play; Save keeps them."));
    const camKeys = new Set(ctx.cameraKeys.map(([k]) => k));
    let group = "";
    const rows: (() => void)[] = [];
    for (const k of [...keys, ...plain]) {
      // a key without a group of its own is in the group before it (withSpec's rule)
      const sp = spec[k], g = !keys.includes(k) ? "Other" : sp?.group ?? group;
      if (g && g !== group) { group = g; body.append(mk("div", "grp", g)); }
      const v0 = cfg[k] as number, step = sp?.step ?? (Math.abs(v0) >= 10 ? 1 : 0.1);
      const min = sp?.min ?? Math.min(0, v0 * 2), max = sp?.max ?? Math.max(1, v0 * 2);
      const label = sp?.label ?? k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
      const row = mk("div", "nrow"), top = mk("div", "t"), num = mk("input") as HTMLInputElement, range = mk("input") as HTMLInputElement;
      num.type = "number"; num.step = String(step); range.type = "range"; range.min = String(min); range.max = String(max); range.step = String(step);
      top.append(mk("span", "", label + (sp?.unit ? ` (${sp.unit})` : "")), num); row.append(top, range);
      if (sp?.low || sp?.high) { const lh = mk("div", "lh"); lh.append(mk("span", "", sp.low ?? ""), mk("span", "", sp.high ?? "")); row.append(lh); }
      if (sp?.restart) row.append(mk("div", "rs", "read when the game starts: try it with ▶ Play"));
      if (sp?.hint) row.title = sp.hint;
      const dec = Math.max(0, -Math.floor(Math.log10(step || 1)));
      // marked while it differs from the value this tab opened with (an Undo takes the mark away again)
      const show = () => { const v = cfg[k] as number; if (document.activeElement !== num) num.value = String(+v.toFixed(Math.min(6, dec + 1))); if (document.activeElement !== range) range.value = String(v); row.classList.toggle("moved", v !== v0); };
      // a slider's drag shows as it goes and makes one Undo step when it is let go (recordData makes one per call)
      const set = (raw: string, record = true) => {
        const v = Number(raw); if (raw.trim() === "" || !Number.isFinite(v) || v === cfg[k]) { show(); return; }
        cfg[k] = v; configDirty = true; if (record) recordData("config");
        if (camKeys.has(k)) fitGame();
        panels?.status(`${label}: ${+v.toFixed(Math.min(6, dec + 1))}, not kept yet (▶ Play to try it, Save to keep it)`);
        show();
      };
      range.oninput = () => set(range.value, false); range.onchange = () => recordData("config"); num.onchange = () => set(num.value);
      num.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") num.blur(); };
      show(); rows.push(show); body.append(row);
    }
    // an Undo, a redo or the AI's change shows here as it happens
    const tick = setInterval(() => { if (!body.isConnected) { clearInterval(tick); return; } for (const f of rows) f(); }, 400);
  };
  // ---- Basic's Main colour (Tyler's list, 2026-11-24: an atlas's region recoloured). A playable's models share one painted
  // picture (Bulldozer 069ai's seven parts draw T_Vehicle_Yellow_D: yellow paint, dark tyres, decals), so the material's
  // colour tints all of it. Here the picture's pixels under the thing's own UVs that have the area's main colour (its hue,
  // weighed by how strong it is) take the new hue, their light and dark kept by scaling: the dirt, the tyres, the decals and
  // the other parts' areas stay. The picture is a new file beside the old (the import endpoint: webp, ≤ 256 px, a
  // provenance line), and the material moves onto it after the reload Vite makes for the new file (kept in the tab until
  // then): one Undo step, the old picture left as it was.
  const AREA_KEY = "pk-basic-area-colour";
  const hsv = (r: number, g: number, b: number) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [((h * 60) + 360) % 360, mx ? d / mx : 0, mx]; };
  const rgb = (h: number, sat: number, v: number) => { const c = v * sat, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]; return [r + m, g + m, b + m]; };
  const areaColour = async (hex: string) => {
    const p = pickedMaterial(); if (!p) { panels?.status("click a thing first, then pick a colour"); return; }
    if (onHold()) { panels?.status("the AI is working: wait for its turn to end"); return; }
    const texName = typeof p.def.tex === "string" ? p.def.tex : "", url = texName ? ctx.textureUrls?.[texName] : undefined;
    if (!url) { panels?.status(`${short(p.pn)} has no picture to recolour: Tint changes its colour`); return; }
    const t = world.nodes.get(p.pn.path); if (!t) return;
    // the thing's meshes drawing this material, and the UVs they draw it with (an instance's are its source's)
    const meshes = [t, ...t.getChildMeshes(false)].filter((m): m is AbstractMesh => m instanceof Mesh || m instanceof InstancedMesh).filter((m) => m.material?.name === p.name);
    const st = Array.isArray(p.def.st) ? p.def.st as number[] : [1, 1, 0, 0];
    const img = new Image(); img.src = url; await img.decode().catch(() => null);
    const W = img.naturalWidth, H = img.naturalHeight; if (!W || !H) { panels?.status(`${texName} could not be read`); return; }
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d", { willReadFrequently: true })!; g.drawImage(img, 0, 0);
    const mc = document.createElement("canvas"); mc.width = W; mc.height = H; const mg = mc.getContext("2d", { willReadFrequently: true })!;
    mg.fillStyle = "#fff"; mg.strokeStyle = "#fff"; mg.lineWidth = 1.5; mg.lineJoin = "round";
    let tris = 0;
    for (const m of meshes) {
      const src = m instanceof InstancedMesh ? m.sourceMesh : m as Mesh, uv = src.getVerticesData("uv"), idx = src.getIndices();
      if (!uv || !idx) continue;
      // glTF's UVs (the models are glb): v down from the top, as the picture's rows are
      const at = (i: number) => [((uv[i * 2] * st[0] + st[2]) % 1 + 1) % 1 * W, ((uv[i * 2 + 1] * st[1] + st[3]) % 1 + 1) % 1 * H];
      for (let k = 0; k + 2 < idx.length; k += 3) {
        const [a, b, c] = [at(idx[k]), at(idx[k + 1]), at(idx[k + 2])];
        mg.beginPath(); mg.moveTo(a[0], a[1]); mg.lineTo(b[0], b[1]); mg.lineTo(c[0], c[1]); mg.closePath(); mg.fill(); mg.stroke(); tris++;
      }
    }
    if (!tris) { panels?.status(`${short(p.pn)}'s model has no UVs to find its part of the picture: Tint changes its colour`); return; }
    const px = g.getImageData(0, 0, W, H), mask = mg.getImageData(0, 0, W, H).data, d = px.data;
    // the area's main colour: its hue as an average of directions weighed by how strong each pixel's colour is
    let hx = 0, hy = 0, sw = 0, ss = 0, vs = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (mask[i] < 128) continue;
      const [h, sat, v] = hsv(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
      if (sat < 0.2 || v < 0.2) continue;
      const w = sat * v; hx += Math.cos(h * Math.PI / 180) * w; hy += Math.sin(h * Math.PI / 180) * w; sw += w; ss += sat; vs += v; n++;
    }
    if (n < 8) { panels?.status(`${short(p.pn)}'s part of the picture has no main colour (it is grey or dark): Tint changes its colour`); return; }
    const mh = (Math.atan2(hy, hx) * 180 / Math.PI + 360) % 360, ms = ss / n, mv = vs / n;
    const [th, ts, tv] = hsv(...(rgbOf(hex) as [number, number, number]));
    let changed = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (mask[i] < 128) continue;
      const [h, sat, v] = hsv(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
      const dh = Math.min(Math.abs(h - mh), 360 - Math.abs(h - mh));
      // its main colour fully, a hue nearby partly (a soft edge, no seam), the rest kept
      const w = sat < 0.12 ? 0 : dh <= 25 ? 1 : dh >= 40 ? 0 : (40 - dh) / 15;
      if (!w) continue;
      const [r, gg, b] = rgb(th, Math.min(1, sat * (ms ? ts / ms : 0)), Math.min(1, v * (mv ? tv / mv : 1)));
      d[i] = Math.round(d[i] * (1 - w) + r * 255 * w); d[i + 1] = Math.round(d[i + 1] * (1 - w) + gg * 255 * w); d[i + 2] = Math.round(d[i + 2] * (1 - w) + b * 255 * w);
      changed++;
    }
    if (!changed) { panels?.status(`${short(p.pn)}: nothing of its main colour to change`); return; }
    g.putImageData(px, 0, 0);
    // a new file beside the old one: a name of its own (the old picture stays for Undo and for anything else drawing it)
    const base = texName.replace(/_[0-9a-f]{6}(_[0-9a-z]{3})?$/i, ""), plain = `${base}_${hex.slice(1).toLowerCase()}`;
    const name = ctx.textureUrls?.[plain] ? `${plain}_${Date.now().toString(36).slice(-3)}` : plain;
    const sub = (/\/assets\/textures\/((?:[^/?]+\/)*)[^/?]+(\?|$)/.exec(url)?.[1]) ?? "";
    // what is waiting is kept first: the new file reloads the page
    if (unsaved()) await save();
    try { sessionStorage.setItem(AREA_KEY, JSON.stringify({ mat: p.name, tex: name, label: short(p.pn), at: Date.now() })); } catch { /* applied now or never */ }
    panels?.status(`${short(p.pn)}: its main colour, painting ${name}…`);
    const r = await fetch("/__assets/import", { method: "POST", headers: { ...editHeaders(), "content-type": "application/json" }, body: JSON.stringify({ dir: "textures", sub, name: `${name}.png`, data: cv.toDataURL("image/png").split(",")[1], provenance: `${texName} recoloured in the editor (Basic's Main colour: ${short(p.pn)}'s ${Math.round(mh)}° to ${hex})`, replace: true }) })
      .then((x) => x.json() as Promise<{ ok: boolean; error?: string; file?: string }>).catch((e: Error): { ok: boolean; error?: string; file?: string } => ({ ok: false, error: e.message }));
    if (!r.ok) { try { sessionStorage.removeItem(AREA_KEY); } catch { /* none */ } panels?.status(`not recoloured: ${r.error ?? "the picture was not written"}`); return; }
    panels?.status(`${r.file} written: the page reloads, then ${p.name} draws it`);
  };
  // after the reload the new picture made: the material moved onto it, saved (one Undo step)
  setTimeout(() => void (async () => {
    let a: { mat: string; tex: string; label: string; at: number } | null = null;
    try { a = JSON.parse(sessionStorage.getItem(AREA_KEY) ?? "null"); } catch { /* none */ }
    if (!a) return;
    if (!ctx.textureUrls?.[a.tex] || !defs[a.mat]) { if (Date.now() - a.at > 60000) try { sessionStorage.removeItem(AREA_KEY); } catch { /* left */ } return; }
    try { sessionStorage.removeItem(AREA_KEY); } catch { /* applied again: the same */ }
    if (defs[a.mat].tex !== a.tex) setMaterial(a.mat, { ...structuredClone(defs[a.mat]), tex: a.tex }, "main colour changed");
    await save();
    panels?.status(`${a.label}'s main colour changed (${a.tex}), saved: Undo puts the old picture back`);
  })().catch(failed("change the main colour")), 1500);
  sceneAssets = sceneAssetsWindow({
    // Basic's own tabs and Ask the AI; the Advanced editor's window has the asset tabs alone (its Config tab and Notes)
    ...(editMode() === "basic" ? {
      pages: [{ id: "numbers", label: "Numbers", title: "the game's values: speeds, prices, how many…", render: numbersPage }],
      ask: (text: string) => {
        const pn = selected; if (!pn) { panels?.status("click a thing first, then ask the AI about it"); return; }
        notes.addFor(pn.path, text);
        panels?.status(`a note for the AI on ${short(pn)}: Save keeps it, and the AI reads it the next time you write to it in the chat`);
      },
      // the thing in hand's own values (Tyler, 2026-11-24: "chỉnh các giá trị riêng của vật đang chọn"): its gameplay
      // components' plain fields (a number, a switch, words, a choice, a colour) and its parts', the fields the Inspector
      // shows first (no group heading); references to other objects, sounds and pictures stay the Advanced editor's
      values: (): ThingValues[] => {
        const pn = selected; if (!pn || selection.length > 1) return [];
        const nodes = [pn, ...world.placed.filter((x) => x.path.startsWith(pn.path + "/") && !x.bone)];
        const out: ThingValues[] = [];
        for (const n of nodes) for (const s of slotsOf(n)) {
          const spec = specOf(s.def.type); if (!spec) continue;
          const d = { ...((componentDefaults(s.def.type) as Record<string, unknown> | null) ?? {}), ...(s.def as Record<string, unknown>) };
          const plain = spec.fields.filter((f) => !f.group && !f.many && (["number", "bool", "text", "choice", "color"] as string[]).includes(f.kind));
          if (!plain.length) continue;
          out.push({ path: n.path, type: s.def.type, label: spec.label, part: n === pn ? null : short(n), more: spec.fields.length - plain.length,
            fields: plain.map((f) => ({ key: f.key, label: f.label, kind: f.kind as ThingValue["kind"], value: d[f.key], min: f.min, max: f.max, step: f.step, unit: f.unit, choices: f.choices, hint: f.hint })) });
        }
        return out;
      },
      setValue: (path: string, type: string, key: string, value: unknown) => {
        const pn = world.byPath.get(path); if (!pn) return;
        const s = slotsOf(pn).find((x) => x.def.type === type), spec = specOf(type); if (!s || !spec) return;
        if (sameJ((s.def as Record<string, unknown>)[key], value)) return;
        recordDataMany([setCompField(s, key, value)]);
        structural = true; layoutBack(); panels?.refreshTree();
        const f = spec.fields.find((x) => x.key === key);
        panels?.status(`${short(pn)}: ${spec.label} · ${f?.label ?? key} ${typeof value === "boolean" ? (value ? "on" : "off") : String(value)}, not saved (⌘Z takes it back; ▶ plays it)`);
      },
    } : {}),
    scan: scanAssets, replace: replaceSceneAsset, fromProject: (a) => void replaceFromProject(a).catch(failed("replace from the project")),
    // the Add tab: what the project has to place. A drag is the Project panel's own (assetdrag.ts), so the view's ghost
    // and drop do the placing; a double-click puts it in front of the camera, as a drop with no point does.
    addables: () => project.placeables(),
    // the Add tab lists what this project has; the library is where more comes from (its import lands in assets/models)
    importFromLibrary: () => project.openLibrary(),
    // the Replace row: this one object's model, from the scene, from the project, or from the Asset Library. Unlike a
    // tile's Replace Asset…, which changes every object drawing that model, this changes what is chosen and nothing else.
    picked: () => {
      const list = selection.length ? selection : selected ? [selected] : [];
      if (!list.length) return null;
      return { label: list.length === 1 ? short(list[0]) : `${list.length} objects`, why: list.map((x) => meshSwapWhy(x)).find((w) => w) ?? null };
    },
    // the size of the thing in hand, from the meshes the view draws (the filter frame() uses), a character's with its
    // skeleton applied: its bind-pose box is not its standing height
    size: () => {
      const pn = selected; if (!pn) return null;
      const t = world.nodes.get(pn.path); if (!t) return null;
      const ms = t.getChildMeshes(false).filter((m) => !m.name.startsWith("edit:") && m.getTotalVertices() > 0 && m.isEnabled() && m.isVisible);
      if (!ms.length) return null;
      // measured along the thing's own heading, not the world's: a box around a bulldozer turned 45° is as wide as it is
      // long, and the footprint it reports would be no one's idea of its size. The height does not depend on the turn.
      const yaw = (t.absoluteRotationQuaternion ?? Quaternion.Identity()).toEulerAngles().y;
      const back = Quaternion.RotationAxis(Vector3.Up(), -yaw), at = new Vector3();
      let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
      for (const m of ms) {
        if (m.skeleton) { try { m.refreshBoundingInfo({ applySkeleton: true }); } catch { /* the box it has */ } }
        for (const c of m.getBoundingInfo().boundingBox.vectorsWorld) {
          c.rotateByQuaternionToRef(back, at);
          min = Vector3.Minimize(min, at); max = Vector3.Maximize(max, at);
        }
      }
      const r = (v: number) => Math.round(v * 100) / 100;
      return { w: r(max.x - min.x), d: r(max.z - min.z), h: r(max.y - min.y) };
    },
    colour: () => {
      const p = pickedMaterial(); if (!p) return null;
      return { mat: p.name, hex: hexOf(p.def.color), users: usersOfMaterial(p.name), tinted: !!p.def.tex };
    },
    // the colours this playable already uses, newest-looking first; white is left out (it is the default, not a choice)
    palette: () => [...new Set(Object.values(defs).map((d) => hexOf((d as Record<string, unknown>).color)))].filter((h) => h !== "#ffffff").slice(0, 10),
    setColour: (hex) => setColour(hex),
    ...(editMode() === "basic" ? { areaColour: (hex: string) => void areaColour(hex).catch(failed("change the main colour")) } : {}),
    replacePicked: (from) => void (async () => {
      const list = selection.length ? selection : selected ? [selected] : [];
      if (!list.length) { panels?.status("Replace: click an object first"); return; }
      const label = list.length === 1 ? short(list[0]) : `${list.length} objects`;
      const why = list.map((x) => meshSwapWhy(x)).find((w) => w);
      if (why) { panels?.status(`not replaced: ${why}`); return; }
      if (from === "library") { project.replaceFromLibrary({ kind: "model", paths: list.map((x) => x.path), label }); return; }
      // a character's model is never offered: it comes with its rig and its clips, and on a plain object it would stand
      // still in its bind pose with nothing the Basic editor could do about it (Tyler, 2026-11-18)
      const rigFams = new Set([...(ctx.rigs ?? new Map<string, CharacterRig>()).values()].map((r) => r.family));
      const noChars = " (characters are not offered: a rig and its clips come with them)";
      if (from === "project") {
        const all = [...world.libraries.keys()].filter((f) => (familyMeshes().get(f) ?? []).length).sort();
        const fams = all.filter((f) => !rigFams.has(f));
        if (!fams.length) { panels?.status(`this game loads no model to put on it${all.length ? noChars : ""}`); return; }
        const fam = await askChoice(`Put which model of this project on ${label}?${all.length > fams.length ? noChars : ""}`, fams.map((f) => ({ label: f, hint: `${(familyMeshes().get(f) ?? []).length} mesh(es) · assets/models/${f}.glb`, value: f, pic: famPic(f) })));
        if (!fam) { panels?.status("nothing put on"); return; }
        await putOnSelection({ kind: "model", name: fam }, list);
        return;
      }
      // the models this scene already draws, each with how many objects wear it
      const own = new Set(list.map((x) => `${x.fbx ?? ""}|${x.mesh ?? ""}`));
      const drawn = scanAssets().filter((a) => a.kind === "model" && a.family && !own.has(`${a.family}|${a.name}`));
      const models = drawn.filter((a) => !rigFams.has(a.family!) && !a.users.some((q) => { const n = world.byPath.get(q); return !!(n?.skinned || n?.rig); }));
      if (!models.length) { panels?.status(`this scene draws no other model${drawn.length ? noChars : ""}`); return; }
      const got = await askChoice(`Put which model of this scene on ${label}?${drawn.length > models.length ? noChars : ""}`, models.map((a) => ({ label: a.name, hint: `${a.users.length} object(s) · ${a.family}.glb`, value: `${a.family}|${a.name}`, pic: meshPic(a.family ?? "", a.name) })));
      if (!got) { panels?.status("nothing put on"); return; }
      const [family, name] = got.split("|");
      await putOnSelection({ kind: "mesh", name, family }, list);
    })().catch(failed("replace")),
    place: (a) => {
      if (a.kind === "prefab") void placePrefab(a.name, null, null).catch(failed("place"));
      else void placeMeshes([{ kind: "mesh", name: a.name, file: a.file, family: a.family }], null, null).catch(failed("place"));
    },
    status: (m) => panels?.status(m), dock: () => docks(),
    select: (paths) => { const list = [...new Set(paths.map((p) => editable(world.byPath.get(p))).filter((x): x is PlacedNode => !!x))]; setSelection(list, list[0] ?? null); panels?.status(`selected ${list.length} object${list.length === 1 ? "" : "s"}`); },
    // one of them, and the view brought to it: in Basic there is no hierarchy, so a thing off screen or behind
    // something else has no other way of being reached
    show: (path) => {
      const pn = editable(world.byPath.get(path));
      if (!pn) return;
      setSelection([pn], pn);
      frame();
      panels?.status(plainMode() ? `${short(pn)} — here it is` : `selected ${pn.path}`);
    },
  });
  // Basic: its own bar, and the Advanced chrome off around it (the windows are the layout basic.ts wrote before the reload)
  if (editMode() === "basic") {
    // Basic builds on a grid: half a unit to a step and a quarter turn, so what is put down lines up by itself
    snap = true; steps.move = 0.5; steps.rotate = 45; applyGizmoOptions(); panels?.setMode(mode, local, snap, center);
    const turn = (deg: number) => {
      const list = selection.length ? selection : selected ? [selected] : [];
      if (!list.length) { panels?.status("Turn: click an object in the scene first"); return; }
      startMove();
      for (const pn of list) {
        const t = world.nodes.get(pn.path); if (!t) continue;
        const q = t.rotationQuaternion ?? Quaternion.FromEulerAngles(t.rotation.y, t.rotation.x, t.rotation.z);
        t.rotationQuaternion = q.multiply(Quaternion.RotationAxis(Vector3.Up(), (deg * Math.PI) / 180));
        t.computeWorldMatrix(true);
      }
      endMove();
      panels?.refresh();
      panels?.status(`${list.length === 1 ? short(list[0]) : `${list.length} objects`} turned ${Math.abs(deg)}° ${deg < 0 ? "left" : "right"}`);
    };
    // the phone screen held one way or the other (Basic's two buttons, and Ready?'s Show me)
    const showShape = (sh: string) => {
      setGameShape(sh as GameShape);
      if (!view.game) { view.setGame(true, playerTarget()); panels?.setView(true); }
      basic?.setPhone(view.game, gameFrame.shape);
      panels?.status(`the phone held ${sh === "16:9" ? "sideways" : "upright"}`);
    };
    basic = basicShell({
      turn,
      grid: () => snap,
      onGrid: () => {
        snap = !snap; applyGizmoOptions(); panels?.setMode(mode, local, snap, center); saveState();
        panels?.status(snap ? `Grid on: what you move lands every ${steps.move} and turns ${steps.rotate}° at a time (hold ${MOD} to place one freely)`
          : `Grid off: things go exactly where you let them go (hold ${MOD} for the grid)`);
      },
      whole: () => { frameAll(); panels?.status("the whole scene is in view again"); },
      // the player's own camera inside a phone frame, and which way the phone is held. The shape is forced to a phone
      // one on the way in: a reader who left the Advanced editor on "Free" would otherwise turn the phone view on and
      // see no phone at all.
      phone: () => view.game,
      shape: () => gameFrame.shape,
      onPhone: () => {
        const on = !view.game;
        if (on && gameFrame.shape !== "9:16" && gameFrame.shape !== "16:9") setGameShape("9:16");
        view.setGame(on, playerTarget()); panels?.setView(view.game);
        basic?.setPhone(view.game, gameFrame.shape);
        panels?.status(on ? `the phone screen: what the player sees, held ${gameFrame.shape === "16:9" ? "sideways" : "upright"}`
          : "the free view again: look from anywhere");
        saveState();
      },
      // how much of the scene fits: the camera size the game reads for the way the phone is held (a config field, the
      // same one the Advanced editor's Camera tab shows)
      cameraFit: (by) => {
        const want = gameFrame.shape === "16:9" ? /landscape/i : /portrait/i;
        const key = (ctx.cameraKeys.find(([k]) => want.test(k)) ?? ctx.cameraKeys[0])?.[0];
        const now = Number((configDefaults as Record<string, unknown>)[key] ?? 0);
        if (!key || !now) { panels?.status("this playable has no camera size to change"); return; }
        const next = Math.round(now * by * 100) / 100;
        (configDefaults as Record<string, unknown>)[key] = next;
        configDirty = true; recordData("config"); fitGame();
        panels?.status(`${by > 1 ? "more" : "less"} of the scene fits on the phone (${now} → ${next}), not saved`);
      },
      // the angle it is seen from: the camera object's own turn, which the camera tools read every frame and write
      // into the layout, so this is the same change as turning it by hand in the Advanced editor
      cameraTurn: (deg) => {
        const t = world.nodes.get(MAIN_CAMERA);
        if (!t) { panels?.status("this playable has no camera object to turn"); return; }
        const q = t.rotationQuaternion ?? Quaternion.FromEulerVector(t.rotation);
        t.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), deg * (Math.PI / 180)).multiply(q);
        t.rotation.setAll(0);
        panels?.status(`the camera turned ${Math.abs(deg)}° to the ${deg < 0 ? "left" : "right"}, not saved`);
      },
      onShape: (sh) => showShape(sh),
      // Ready? (Tyler, 2026-11-24): what a playable needs before Export (PLAYABLE_GUIDELINES' release checks a newcomer
      // can see): nothing broken, everything kept, played since the last change, seen both ways round, its size
      ready: async () => {
        const probs = listProblems(), errs = probs.filter((x) => x.level === "error").length, warns = probs.length - errs;
        let savedAt = 0, playedAt = 0;
        try { savedAt = Number(sessionStorage.getItem(SAVED_AT) ?? 0); playedAt = Number(sessionStorage.getItem(PLAYED_AT) ?? 0); } catch { /* none */ }
        const seen = seenSides(), kept = !unsaved();
        let size: ReadyItem;
        try {
          const j = await (await fetch("/__edit/sizes", { headers: editHeaders() })).json() as { ok: boolean; files?: Record<string, number>; build?: { bytes: number } | null };
          const mb = (b: number) => `${(b / 1e6).toFixed(2)} MB`;
          const assets = Object.entries(j.files ?? {}).filter(([f]) => !/^assets\/(scenes|scripts|library)\/|\/(provenance|notes|config\.spec)\.json$|\.md$/.test(f)).reduce((n, [, b]) => n + b, 0);
          size = j.build ? { label: `Small enough: ${mb(j.build.bytes)} of 3 MB`, ok: j.build.bytes <= 3_000_000, how: j.build.bytes <= 3_000_000 ? "the last packed file is under 3 MB" : "over 3 MB: ask the AI to make it smaller" }
            : { label: `Size: about ${mb(assets)} of files`, ok: null, how: "Export packs it into one file and checks it is under 3 MB" };
        } catch { size = { label: "Size", ok: null, how: "Export packs it into one file and checks it is under 3 MB" }; }
        const side = (k: "portrait" | "landscape", sh: string, words: string): ReadyItem => ({ label: `Seen on a phone held ${words}`, ok: seen.includes(k),
          how: seen.includes(k) ? "the first frame shows what to do" : "check the first frame shows what to do", ...(seen.includes(k) ? {} : { go: { label: "Show me", run: () => showShape(sh) } }) });
        return [
          { label: "Nothing missing", ok: errs === 0, how: errs ? `${errs} problem${errs === 1 ? "" : "s"}: open Problems at the bottom, Copy for the AI` : warns ? `${warns} warning${warns === 1 ? "" : "s"} in Problems, nothing missing` : "every model, texture and sound is found" },
          { label: "Everything kept", ok: kept, how: kept ? "all saved" : "Save keeps what you changed", ...(kept ? {} : { go: { label: "Save", run: () => void save().catch(failed("save")) } }) },
          { label: "Played since the last change", ok: kept && playedAt > 0 && playedAt >= savedAt, how: "▶ Play and try it to the end, both ways round", ...(kept && playedAt >= savedAt && playedAt > 0 ? {} : { go: { label: "▶ Play", run: () => void playTest().catch(failed("save")) } }) },
          side("portrait", "9:16", "upright"), side("landscape", "16:9", "sideways"),
          size,
        ];
      },
      tour: () => help.tour(),
      undo: () => step(undo, redo, "before"),
      redo: () => step(redo, undo, "after"),
      save: () => void save().catch(failed("save")),
      play: () => void playTest().catch(failed("save")),
      duplicate: () => void duplicateSelected().catch(failed("duplicate")),
      remove: () => void deleteSelected().catch(failed("delete")),
      advanced: () => void switchEditMode().catch(failed("switch the editor")),
      status: (m) => panels?.status(m),
    });
    sceneAssets.toggle(true);
  }
  search = palette({
    commands: () => panels?.commands() ?? [],
    objects: () => world.placed.filter((n) => !n.bone).map((n) => ({ path: n.path, name: n.path.split("/").pop()!,
      types: [...slotsOf(n).map((c) => c.def.type), ...(n.source?.particles ? ["FX"] : []), ...(n.source?.audio ? ["AudioSource"] : []), ...(animRef(n)?.controller ? ["Animator"] : [])] })),
    assets: () => project.allAssets(),
    selectObject: (p) => { const pn = editable(world.byPath.get(p)); if (pn) { setSelection([pn], pn); panels?.status(`selected ${pn.path}`); } },
    revealAsset: (f) => { if (!project.reveal(f)) panels?.status(`${f} is not in the Project panel`); },
  });
  // the Undo History window (Window › Undo History): each step by its name; a click walks undo or redo to it, a step
  // saved with the layout file (it reloads the page) ending the walk there
  const stepName = (e: Edit): string => {
    if ("label" in e && e.label) return e.label;
    if ("many" in e) return `${e.many.length} changes at once`;
    if ("data" in e) return `${String(e.data).replace(/^toon$/, "ambient and tone groups").replace(/^material:/, "material ").replace(/^effect:/, "effect ").replace(/^(clip|ctrl):/, "$1 ")} changed`;
    if ("path" in e) return `${e.path.split("/").pop()} moved`;
    return "a change";
  };
  prefsWin = preferencesWindow({ status: (m) => panels?.status(m), dock: () => docks() });
  // Window › Localization (localewindow.ts): assets/strings.json, its texts on the Canvas shown again as it changes
  localeWin = localeWindow({
    changed: (what, live) => { stringsDirty = true; screenUi.applyAll(); if (live) return; recordData("strings"); panels?.status(`Localization: ${what}, not saved`); },
    status: (m) => panels?.status(m),
    dock: () => docks(),
  });
  // Window › Shader Graph (graphwindow.ts): a toon or standard material's `graph`, shown on it at once, one undo step per
  // change, saved with materials.json
  graphWin = graphWindow({
    // (toon materials: a standard one is Babylon's PBRMaterial, which the graph's code does not fit)
    materials: () => Object.keys(defs).filter((n) => ["toon", "toon-outline"].includes(String(defs[n]?.kind))).sort(),
    selectedMaterial: () => { const m = (selected?.source ?? selected)?.mats?.[0] ?? null; return m && defs[m] && ["toon", "toon-outline"].includes(String(defs[m].kind)) ? m : null; },
    graph: (name, make) => { const d = defs[name]; if (!d) return null; if (make && !d.graph) d.graph = starterGraph(); return (d.graph as ShaderGraph | undefined) ?? null; },
    removeGraph: (name) => { delete defs[name]?.graph; },
    changed: (name, what, live, rebuild = true) => {
      if (rebuild) pendingRebuild.add(name);
      materialsDirty = true; changedMats.add(name);
      if (!live) { recordData("material:" + name); panels?.status(`${name}'s graph: ${what}, not saved`); }
    },
    textures: () => [...Object.keys(ctx.textureUrls ?? {}), ...(ctx.renderTextures?.names() ?? [])].sort(),
    status: (m) => panels?.status(m),
    dock: () => docks(),
  });
  // Window › Audio Mixer (mixerwindow.ts): layout.json render.mixer, one undo step per change, saved with the scene
  mixerWin = mixerWindow({
    mixer: (create) => (create ? (layout.render.mixer ??= {}) : layout.render.mixer ?? null),
    changed: (what, live) => { structural = true; if (live) return; recordData("mixer"); panels?.status(`Audio Mixer: ${what}, not saved`); },
    dock: () => docks(),
  });
  history = undoHistoryWindow({
    list: () => ({ done: undo.map(stepName), undone: [...redo].reverse().map(stepName) }),
    goTo: (n) => {
      for (let k = 0; k < 500 && undo.length > n; k++) { const file = "file" in undo[undo.length - 1]; if (file && k) { panels?.status("Undo History: stopped at a step saved with the layout file (it reloads the page); click again to go on"); break; } step(undo, redo, "before"); if (file) break; }
      for (let k = 0; k < 500 && undo.length < n && redo.length; k++) { const file = "file" in redo[redo.length - 1]; if (file && k) { panels?.status("Undo History: stopped at a step saved with the layout file (it reloads the page); click again to go on"); break; } step(redo, undo, "after"); if (file) break; }
    },
    dock: () => docks(),
  });
  // Window › Inspector (inspectorwindow.ts): a second Inspector, locked on an object while the selection goes elsewhere;
  // its Transform set here is one undo step, as the Inspector's own
  const pinInfo = (p: string): PinInfo | null => {
    const pn = world.byPath.get(p), t = world.nodes.get(p); if (!pn || !t) return null;
    const s = pn.source, rows: PinInfo["rows"] = [], add = (section: string, label: string, value: string) => rows.push({ section, label, value });
    add("Object", "Tag", s?.tag ?? "Untagged"); add("Object", "Layer", String(s?.layer ?? 0));
    const inst = instanceOf(p); if (inst?.prefab) add("Object", "Prefab", inst.prefab + (layout.prefabVariants?.[inst.prefab] ? ` (a variant of ${layout.prefabVariants[inst.prefab].base})` : ""));
    if (pn.bone) add("Object", "Bone of", pn.bone.split("/").pop()!);
    const mesh = s?.mesh ?? pn.mesh, mats = materialsOf(t).map((m) => m.name);
    if (mesh) add("Mesh Renderer", "Mesh", mesh);
    if (mats.length) add("Mesh Renderer", mats.length === 1 ? "Material" : "Materials", mats.join(", "));
    const c = ctrlOf(p); if (c) { const k = resolveController(animLib, c); add("Animator", "Controller", c + (animLib.controllers[c]?.base ? ` (an Override Controller of ${animLib.controllers[c].base})` : "")); add("Animator", "Default state", k?.default ?? "none"); add("Animator", "States", String(k?.states.length ?? 0)); }
    const ri = rigInfo(p); if (ri) { add("Rig", "Avatar", ri.humanoid ? `Humanoid (${ri.found} of ${ri.of} parts)` : "not a humanoid"); add("Rig", "Rig", ri.ik ? (ri.ik.length ? `IK on ${ri.ik.join(", ")}; FK on the rest` : "FK only") : "none set up"); }
    const own = pn.source ?? (pn.prefabNode ? pn : null), hasMesh = !!(own?.mesh || own?.rig);
    return { name: short(pn), path: p, active: (pn.source ?? pn).active !== false, trs: readTRS(t), rows, ...(hasMesh ? { material: { now: own?.mats?.[0] ?? null, all: Object.keys(materialDefs).sort() } } : {}) };
  };
  pinWin = inspectorWindow({
    selected: () => (selected ? { path: selected.path, name: short(selected) } : null),
    info: (p) => pinInfo(p),
    setTransform: (p, v) => { if (refuse()) return; const t = world.nodes.get(p); if (!t) return; const before = readTRS(t); applyTRS(t, v); t.computeWorldMatrix(true); record(p, before, readTRS(t)); panels?.refresh(); },
    select: (p) => select(editable(world.byPath.get(p))),
    frame: (p) => { const t = world.nodes.get(p); if (t) view.frame([t]); },
    setActive: (p, on) => {
      if (refuse()) return; const pn = world.byPath.get(p); if (!pn || ((pn.source ?? pn).active !== false) === on) return;
      undo.push({ data: "active:" + p, before: !on, after: on }); redo.length = 0; setActivePath(p, on);
      panels?.status(`${short(pn)} ${on ? "active" : "inactive"} by default, not saved`);
    },
    setMaterial: (p, name) => { void assignMaterial(name, world.byPath.get(p) ?? null); },
    status: (m) => panels?.status(m),
    dock: () => docks(),
  });
  // the Brush (brush.ts): copies of plain objects painted live (placed as a dropped model is: World.addLive), one undo step
  // a stroke; what it may paint, where the surface is, which objects are copies like its palette's
  /** an object's look as the meshes in it (the Brush's erase takes only objects made of the same meshes as its palette's) */
  const meshKind = (p: string) => world.placed.filter((n) => (n.path === p || n.path.startsWith(p + "/")) && n.mesh).map((n) => `${n.fbx ?? ""}:${n.mesh}`).sort().join("|");
  const zonedUnder = (p: string) => layout.zones.some((z) => z.path === p || z.path.startsWith(p + "/"));
  const brushPick = (skip: Set<string>) => (m: AbstractMesh) => {
    if (!m.isPickable || !m.isEnabled() || !m.isVisible || m.name.startsWith("edit:") || (m.layerMask & 0x0fffffff) === 0 || (m as AbstractMesh).skeleton) return false;
    const pn = meshNode(m); if (!pn) return false;
    for (const k of skip) if (pn.path === k || pn.path.startsWith(k + "/")) return false;
    return true;
  };
  const hitOf = (hit: { hit: boolean; pickedPoint: Vector3 | null; getNormal(useWorld?: boolean): Vector3 | null } | null) => hit?.hit && hit.pickedPoint ? { point: hit.pickedPoint.clone(), normal: (hit.getNormal(true) ?? Vector3.Up()).normalize() } : null;
  let brushStroke: { added: LayoutNode[]; removed: { nodes: LayoutNode[]; index: number }[]; roots: number } | null = null;
  const brush: Brush = editorBrush({
    scene, canvas, helperLayer: HELPER_LAYER, camera: () => viewCam(),
    blocked: () => onHold() ? "the AI is working: wait for its turn to end" : view.game ? "it paints in the Scene view (switch from the Game view)" : null,
    selection: () => [...selection.filter((x) => x !== selected), ...(selected ? [selected] : [])].map((x) => x.path),
    sourceWhy: (p) => {
      const pn = world.byPath.get(p); if (!pn) return "not in the scene";
      if (pn.bone) return "a bone of a model";
      if (!pn.source || pn.instanceRoot) return "a part of a prefab: the brush paints whole objects";
      const all = world.placed.filter((n) => n.path === p || n.path.startsWith(p + "/"));
      if (all.some((n) => n.prefab || n.prefabNode)) return "a prefab instance: the brush paints plain objects for now (Unpack Prefab first)";
      if (all.some((n) => n.skinned)) return "a character (one copy of each in a scene)";
      if (all.some((n) => n.particles)) return "an FX object (a Particle System)";
      if (all.some((n) => n.sprite || n.canvas || n.light || n.camera)) return "a sprite, UI, light or camera";
      if (!all.some((n) => n.mesh && !n.rendererOff)) return "nothing drawn in it (no mesh)";
      return null;
    },
    sourceNote: (p) => (zonedUnder(p) ? "no collider on copies" : ""),
    exists: (p) => world.byPath.has(p),
    parentOf: (p) => world.byPath.get(p)?.parent ?? null,
    sourceTRS: (p) => { const t = world.nodes.get(p); if (!t) return null; const sc = new Vector3(), q = new Quaternion(); t.computeWorldMatrix(true).decompose(sc, q); return { s: sc, q }; },
    surfaceAt: (x, y, skip) => {
      const r = canvas.getBoundingClientRect(), cam = viewCam(), px = x - r.left, py = y - r.top;
      const h = hitOf(scene.pick(px, py, brushPick(skip), false, cam)); if (h) return h;
      const ray = scene.createPickingRay(px, py, null, cam); if (Math.abs(ray.direction.y) < 1e-6) return null;
      const t = -ray.origin.y / ray.direction.y; return t > 0 ? { point: ray.origin.add(ray.direction.scale(t)), normal: Vector3.Up() } : null;
    },
    surfaceDown: (x, z, from, skip) => hitOf(scene.pickWithRay(new Ray(new Vector3(x, from, z), new Vector3(0, -1, 0), 1e4), brushPick(skip))) ?? (from > 0 ? { point: new Vector3(x, 0, z), normal: Vector3.Up() } : null),
    painted: (parent, palette) => {
      const kinds = new Set(palette.map(meshKind).filter(Boolean)), own = new Set(palette);
      return world.placed.filter((n) => (n.parent ?? null) === parent && !own.has(n.path) && n.source && !n.instanceRoot && !n.prefab && kinds.has(meshKind(n.path)) && !zonedUnder(n.path))
        .map((n) => ({ path: n.path, at: world.nodes.get(n.path)!.getAbsolutePosition().clone() }));
    },
    begin: () => { flush(); brushStroke = { added: [], removed: [], roots: 0 }; },
    place: (source, parent, m) => {
      const pn = world.byPath.get(source); if (!pn?.source || !brushStroke) return null;
      if (parent && !world.byPath.has(parent)) return null;
      const entries = subtreeEntries(layout, world, pn), from = pn.path;
      const names = new Set(layout.nodes.filter((e) => (e.parent ?? null) === parent).map((e) => e.path.split("/").pop()!));
      const base = from.split("/").pop()!.replace(/ \(\d+\)$/, ""); let k = 1; while (names.has(`${base} (${k})`)) k++;
      const to = (parent ? parent + "/" : "") + `${base} (${k})`;
      const copies = entries.map((e) => { const c = structuredClone(e); c.path = rebase(e.path, from, to); c.parent = e === pn.source ? parent : c.parent && rebase(c.parent, from, to); return c; });
      // its world matrix in the parent's space (Babylon: world = local × parent's world)
      const pw = parent ? world.nodes.get(parent)!.computeWorldMatrix(true).clone() : Matrix.Identity(), sc = new Vector3(), q = new Quaternion(), at = new Vector3();
      m.multiply(pw.invert()).decompose(sc, q, at);
      const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
      copies[0].pos = [r4(at.x), r4(at.y), r4(at.z)]; copies[0].rot = [r4(q.x), r4(q.y), r4(q.z), r4(q.w)]; copies[0].scl = [r4(sc.x), r4(sc.y), r4(sc.z)];
      delete copies[0].active;
      if (!copies.every((c) => world.canAddLive(c))) return null;
      layout.nodes.push(...copies);
      for (const c of copies) world.addLive(c);
      brushStroke.added.push(...copies); brushStroke.roots++;
      return to;
    },
    remove: (p) => {
      const pn = world.byPath.get(p); if (!pn?.source || !brushStroke) return;
      const entries = subtreeEntries(layout, world, pn); if (!entries.length) return;
      brushStroke.removed.push({ nodes: structuredClone(entries), index: layout.nodes.indexOf(entries[0]) });
      unplaceLive({ nodes: entries }); brushStroke.roots++;
    },
    end: () => {
      const st = brushStroke; brushStroke = null; if (!st || !st.roots) return 0;
      if (st.added.length) undo.push({ placed: { nodes: structuredClone(st.added), index: layout.nodes.indexOf(st.added[0]) }, label: `Brush: ${st.roots} painted` });
      else undo.push({ unplaced: st.removed, label: `Brush: ${st.roots} erased` });
      redo.length = 0; structural = true; layoutBack(); panels?.refreshTree();
      return st.roots;
    },
    status: (m) => panels?.status(m),
    dock: () => docks(),
  });
  void project;
  // Unity's drag of a model into the Scene view: the model itself under the pointer, standing where the drop will put it
  // (on what is under the pointer, else the ground), not the browser's icon (project.ts hides it); several side by side
  // as they will be placed; a character as a box of a person's size. Off the view a label with its name follows the pointer
  let ghost: { root: TransformNode; key: string } | null = null;
  // (a prefab: the first one dragged, as placePrefab places one)
  const placeable = () => { const all = draggedAssets(), pf = all.find((x) => x.kind === "prefab"); return pf ? [pf] : all.filter((x) => x.kind === "mesh" || x.kind === "model"); };
  /** a prefab's ghost in `holder`: an instance in the scene copied as it is drawn (its materials, sprites, shapes), at a
   * new instance's turn and size; none yet, built from the prefab's objects (its variant's changes, nested prefabs) */
  const prefabGhost = (id: string, holder: TransformNode, depth = 0) => {
    const inst = world.placed.find((x) => x.source?.prefab === id && world.nodes.has(x.path));
    if (inst) {
      const root = world.nodes.get(inst.path)!; root.computeWorldMatrix(true);
      const inv = root.getWorldMatrix().clone().invert();
      // (on inside the instance: the instance itself may sit in a part of the scene that is off now, a later area)
      const onInside = (m: AbstractMesh) => { for (let n: Node | null = m; n && n !== root; n = n.parent) if (!n.isEnabled(false)) return false; return true; };
      for (const [p, m] of world.meshes) {
        if (!(p === inst.path || p.startsWith(inst.path + "/")) || !onInside(m) || !m.isVisible) continue;
        const src = (m instanceof InstancedMesh ? m.sourceMesh : m) as Mesh; if (!(src instanceof Mesh)) continue;
        const c = src.clone(`edit:ghost:${p}`, null, true); if (!c) continue;
        m.computeWorldMatrix(true);
        const pos = new Vector3(), rot = new Quaternion(), scl = new Vector3();
        m.getWorldMatrix().multiply(inv).decompose(scl, rot, pos);
        c.parent = holder; c.position.copyFrom(pos); c.rotationQuaternion = rot; c.scaling.copyFrom(scl);
        c.material = m.material; c.setEnabled(true); c.isVisible = true; c.isPickable = false;
      }
      return;
    }
    const r = resolvePrefab(layout, id); if (!r || depth > 4) return;
    const tns = new Map<string, TransformNode>([["", holder]]);
    for (const n0 of r.list) {
      const n = r.ov[n0.path] ? withOverride(n0, r.ov[n0.path]) : n0;
      const t = new TransformNode(`edit:ghost:${id}/${n.path}`, scene); t.parent = tns.get(n.parent ?? "") ?? holder;
      t.position.fromArray(n.pos); t.rotationQuaternion = Quaternion.FromArray(n.rot); t.scaling.fromArray(n.scl);
      tns.set(n.path, t); if (n.active === false) t.setEnabled(false);
      if (n.prefab) prefabGhost(n.prefab, t, depth + 1);
      const src = n.mesh ? world.libraries.get(n.fbx ?? "")?.meshes.get(n.mesh) : null; if (!src) continue;
      const c = src.clone(`edit:ghost:${id}/${n.path}:mesh`, t, true); if (!c) continue;
      c.position.setAll(0); c.rotationQuaternion = null; c.rotation.setAll(0); c.scaling.setAll(1);
      c.material = (n.mats?.length === 1 ? ctx.materials.get(n.mats[0]) : null) ?? src.material;
      c.setEnabled(true); c.isVisible = true; c.isPickable = false;
    }
  };
  // the selection's outline drawn round the ghost while it is dragged (Tyler, 2026-12-01: "cho thêm outline cho object
  // được kéo vào để user biết vị trí chính xác"), the selection's own back when the drag ends
  const selectionOutline = () => { clearOutline(); if (gizmoOn("outline")) outlineMeshes([...new Set(nodesOf(selection).flatMap((n) => n.getChildMeshes(false)))].filter((m) => !m.name.startsWith("edit:"))); };
  const dropGhost = () => { if (!ghost) return; ghost.root.dispose(false, false); ghost = null; selectionOutline(); };
  const ghostMat = (() => { const m = new StandardMaterial("edit:ghost", scene); m.diffuseColor = new Color3(0.4, 0.8, 1); m.alpha = 0.35; m.wireframe = true; m.disableLighting = true; m.emissiveColor = new Color3(0.4, 0.8, 1); return m; })();
  let ghostWhiteMat: StandardMaterial | null = null;
  const ghostWhite = () => (ghostWhiteMat ??= (() => { const m = new StandardMaterial("edit:ghost-white", scene); m.diffuseColor = new Color3(0.92, 0.92, 0.92); m.specularColor = Color3.Black(); return m; })());
  const makeGhost = (list: Asset[]) => {
    const root = new TransformNode("edit:ghost", scene);
    list.forEach((a, i) => {
      const holder = new TransformNode(`edit:ghost:${i}`, scene); holder.parent = root;
      if (a.kind === "prefab") { prefabGhost(a.name, holder); return; }
      if (list.length > 1) holder.position.x = (i - (list.length - 1) / 2) * 2; // as placeMeshes spreads them
      const rig = [...(ctx.rigs ?? new Map<string, CharacterRig>())].find(([key, r]) => a.kind === "model" ? r.family === a.name : key === a.name && r.family === a.family);
      if (rig) { const b = CreateBox(`edit:ghost:rig:${i}`, { width: 0.7, height: 1.8, depth: 0.5 }, scene); b.position.y = 0.9; b.parent = holder; b.material = ghostMat; b.isPickable = false; return; }
      const fam = a.kind === "model" ? a.name : a.family ?? "", lib = world.libraries.get(fam);
      const names = a.kind === "model" ? [...(lib?.meshes.keys() ?? [])] : [a.name];
      for (const n of names) {
        const src = a.family === "builtin" ? null : lib?.meshes.get(n); if (!src) continue;
        const c = src.clone(`edit:ghost:${n}`, holder, true); if (!c) continue;
        c.position.setAll(0); c.rotationQuaternion = null; c.rotation.setAll(0); c.scaling.setAll(1);
        // the material the object will take, as placeMesh's matsOf picks it: a placed copy's, else its own from
        // materials.json, else the white default (M_Default, Unity's Default-Material; a white stand-in while the project
        // has none yet: one is made only when the object is placed). It took the project's first material before, so a
        // stone came in looking like the floor under it (Tyler, 2026-12-01)
        const copy = world.placed.find((x) => x.mesh === n && x.mats?.length)?.mats?.[0], own = glbMaterial(fam, n);
        // (asked of the materials only when materials.json has it: an unknown name makes and keeps a magenta stand-in under
        // that name, and the M_Default made at the drop then drew magenta, found by the arena's test)
        const mat = copy ?? (own && own in materialDefs ? own : "M_Default");
        c.material = mat in materialDefs ? ctx.materials.get(mat) : ghostWhite();
        c.setEnabled(true); c.isVisible = true; c.isPickable = false;
      }
    });
    return root;
  };
  // a material dragged over the view: the object under the pointer shows it (Unity's), back as it was when the pointer
  // leaves it, the drag leaves the view or ends; the drop puts it on for good (assignMaterial)
  let matPreview: { path: string; mesh: AbstractMesh; old: Material | null; temp: Mesh | null } | null = null;
  const endMatPreview = () => {
    const p = matPreview; matPreview = null; if (!p) return;
    if (p.temp) { p.temp.dispose(); if (!p.mesh.isDisposed()) p.mesh.setEnabled(true); } else if (!p.mesh.isDisposed()) p.mesh.material = p.old;
  };
  const showMatPreview = (name: string, at: { x: number; y: number }) => {
    const r = canvas.getBoundingClientRect(), hit = scene.pick(at.x - r.left, at.y - r.top, (m) => m.isEnabled() && m.isVisible && m.isPickable && !m.name.startsWith("edit:"), false, viewCam());
    const pn = meshNode(hit?.pickedMesh ?? null), m = pn ? world.meshes.get(pn.path) : null, mat = ctx.materials.get(name);
    if (matPreview && matPreview.path === pn?.path) return;
    endMatPreview();
    if (!pn || !m || !mat || !(pn.source?.mesh || pn.prefabNode || pn.source?.rig)) return;
    if (m instanceof InstancedMesh) {
      // a copy shares its master's material: a stand-in of its own shows the material, the copy hidden meanwhile
      const temp = m.sourceMesh.clone(`edit:matpreview`, m.parent, true) as Mesh;
      temp.position.copyFrom(m.position); temp.scaling.copyFrom(m.scaling);
      if (m.rotationQuaternion) temp.rotationQuaternion = m.rotationQuaternion.clone(); else temp.rotation.copyFrom(m.rotation);
      temp.material = mat; temp.isPickable = false; temp.setEnabled(true); m.setEnabled(false);
      matPreview = { path: pn.path, mesh: m, old: null, temp };
    } else { matPreview = { path: pn.path, mesh: m, old: m.material, temp: null }; m.material = mat; }
  };
  canvas.addEventListener("dragover", (e) => {
    const kind = draggedAsset()?.kind ?? "";
    if (kind === "audio" || kind === "texture") { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; return; } // an image: a new sprite there
    if (!/^(mesh|model|material|prefab)$/.test(kind)) return;
    e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    if (kind === "material") { dragChip(null); showMatPreview(draggedAsset()!.name, { x: e.clientX, y: e.clientY }); return; }
    const list = placeable(); if (!list.length) return;
    dragChip(null);
    const key = list.map((x) => `${x.kind}:${x.family ?? ""}:${x.name}`).join("|");
    if (ghost?.key !== key) { dropGhost(); ghost = { root: makeGhost(list), key }; clearOutline(); outlineMeshes(ghost.root.getChildMeshes(false)); }
    const p = dropPoint({ x: e.clientX, y: e.clientY });
    ghost.root.setEnabled(!!p); if (p) ghost.root.position.copyFrom(p);
  });
  canvas.addEventListener("dragleave", (e) => { if (!canvas.contains(e.relatedTarget as Element | null)) { ghost?.root.setEnabled(false); endMatPreview(); } });
  // off the view: the label, and no preview
  document.addEventListener("dragover", (e) => {
    const list = placeable(), mat = draggedAsset()?.kind === "material" ? draggedAsset()!.name : null;
    if ((!list.length && !mat) || e.target === canvas) return;
    ghost?.root.setEnabled(false); endMatPreview();
    dragChip(mat ?? (list.length > 1 ? `${list.length} models` : list[0].name), e.clientX, e.clientY);
  });
  const endDrag = () => { dropGhost(); endMatPreview(); dragChip(null); };
  document.addEventListener("dragend", endDrag); document.addEventListener("drop", () => setTimeout(endDrag));
  canvas.addEventListener("drop", (e) => {
    const a = draggedAsset();
    if (a?.kind === "material") {
      e.preventDefault(); endMatPreview(); // the stand-in goes: the drop puts the material on the object itself
      const r = canvas.getBoundingClientRect(), hit = scene.pick(e.clientX - r.left, e.clientY - r.top, (m) => m.isEnabled() && m.isVisible && m.isPickable && !m.name.startsWith("edit:"), false, viewCam());
      void assignMaterial(a.name, meshNode(hit?.pickedMesh ?? null)).catch(failed("put the material on"));
      return;
    }
    if (a?.kind === "audio") {
      e.preventDefault();
      const r = canvas.getBoundingClientRect(), hit = scene.pick(e.clientX - r.left, e.clientY - r.top, (m) => m.isEnabled() && m.isVisible && m.isPickable && !m.name.startsWith("edit:"), false, viewCam());
      dropAudio(a.name, meshNode(hit?.pickedMesh ?? null));
      return;
    }
    if (a?.kind === "texture") { e.preventDefault(); void createSprite(a.name, { x: e.clientX, y: e.clientY }, null).catch(failed("place")); return; } // Unity's: an image dropped in the Scene is a sprite
    const pf = draggedAssets().find((x) => x.kind === "prefab");
    if (pf) { e.preventDefault(); void placePrefab(pf.name, { x: e.clientX, y: e.clientY }, null).catch(failed("place")); return; }
    const meshes = draggedAssets().filter((x) => x.kind === "mesh" || x.kind === "model"); if (!meshes.length) return; e.preventDefault(); void placeMeshes(meshes, { x: e.clientX, y: e.clientY }, null).catch(failed("place")); });

  // ⌘S / Ctrl+S saves from anywhere, as Unity's: a field being typed in, or a window (Timeline, Animator, Animation) that
  // keeps its keys to itself, left it unheard before (the capture phase hears it first)
  window.addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "s") return;
    e.preventDefault(); e.stopPropagation();
    (document.activeElement as HTMLElement | null)?.blur?.(); // a field's typed value taken (its change) before the save
    void save().catch(failed("save"));
  }, { capture: true });
  const held = (e: KeyboardEvent) => { const v = e.ctrlKey || e.metaKey; if (v !== snapHeld) { snapHeld = v; applyGizmoOptions(); } };
  window.addEventListener("keyup", held);
  window.addEventListener("keydown", (e) => {
    held(e);
    const pk = playKey(e); // Unity's ⌘P play (saves first), ⌘⇧P pause (the play-test starts paused); Step is the play-test's
    if (pk) { e.preventDefault(); if (pk === "play") { if (!onHold()) void playTest().catch(failed("save")); } else if (pk === "pause") { togglePausedAtStart(); panels?.refreshPlay(); } return; }
    // ⌘K / Ctrl+K: the search over commands, objects and assets (palette.ts), from anywhere, a field too
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.code === "KeyK") { e.preventDefault(); if (search?.isOpen()) search.close(); else search?.open(); return; }
    if ((e.target as Element | null)?.closest?.("input, textarea, select")) return;
    if (pauseKey(e)) { e.preventDefault(); togglePausedAtStart(); panels?.refreshPlay(); return; } // P alone: the Pause toggle, as ⌘⇧P
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); } // saved by the capture listener above
    else if (mod && e.shiftKey && e.code === "KeyF") { e.preventDefault(); alignWithView(); }
    else if (e.key === "End" && !mod && !e.shiftKey && !e.altKey) { e.preventDefault(); moveToGround(); }
    else if (mod && e.shiftKey && e.code === "KeyG") { e.preventDefault(); void createEmptyParent().catch(failed("create empty parent")); }
    else if (mod && e.key.toLowerCase() === "c") { e.preventDefault(); copyObjects(); }
    else if (mod && e.key.toLowerCase() === "x") { e.preventDefault(); cutObjects(); }
    else if (mod && e.key.toLowerCase() === "v") { e.preventDefault(); void pasteObjects(e.shiftKey).catch(failed("paste")); }
    else if (mod && e.key.toLowerCase() === "a") { e.preventDefault(); selectAll(); }
    else if (mod && e.shiftKey && e.key.toLowerCase() === "d") { e.preventDefault(); void duplicateArray().catch(failed("duplicate array")); }
    else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); void duplicateSelected().catch(failed("duplicate")); }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); void deleteSelected().catch(failed("delete")); }
    else if (e.altKey && !mod && /^Digit[1-5]$/.test(e.code)) { e.preventDefault(); const n = Number(e.code.slice(5)); if (e.shiftKey) sceneViews.save(n); else sceneViews.go(n); }
    else if (e.altKey && e.shiftKey && e.code === "KeyN") { e.preventDefault(); void createEmpty(selected?.path ?? null).catch(failed("create empty")); }
    else if (e.key === "F2") { e.preventDefault(); if (canvasUi?.selected()) { if (!canvasUi.startRename()) panels?.status(`${canvasUi.selected()} keeps its name: the game's code names it`); } else if (selection.length === 1 && selected) panels?.startRename(selected.path); else panels?.status(selected ? "select one object to rename it" : "select an object to rename it"); }
    else if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) step(redo, undo, "after"); else step(undo, redo, "before"); }
    else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); step(redo, undo, "after"); }
    else if (mod) return;
    else if (e.key === "q") setMode("hand");
    else if (e.key === "w") setMode("move");
    else if (e.key === "e") setMode("rotate");
    else if (e.key === "r") setMode("scale");
    else if (e.key === "t" && editMode() !== "basic") setMode("rect");
    else if (e.key === "2" && editMode() !== "basic") toggle2D();
    else if (e.key === "y") setMode("all");
    else if (e.key === "x") setLocal(!local);
    else if (e.key === "z") setCenter(!center);
    else if (e.shiftKey && e.code === "KeyF") { e.preventDefault(); lockView(); }
    // (F twice within a third of a second: Unity's lock too)
    else if (e.key === "f") { const now = performance.now(); if (now - lastF < 330 && !viewLock) { lastF = 0; lockView(); } else { lastF = now; frame(); } }
    else if (e.shiftKey && e.code === "KeyH") { e.preventDefault(); toggleIsolate(); }
    // Unity's H: the selection hidden in the Scene view or shown again (the eye of its rows; the game and its Active box
    // untouched). Tyler, 2026-12-01: a director turned objects off to reach the ones under them
    else if (!e.shiftKey && !e.altKey && !(e.metaKey || e.ctrlKey) && e.code === "KeyH" && selection.length) {
      e.preventDefault();
      const hide = !selection.every((x) => underSet(viewHidden, x.path));
      // (hiding: each not hidden yet; showing: each hidden on its own row; one hidden through its parent is shown with it)
      for (const x of selection) { const u = underSet(viewHidden, x.path); if (hide ? !u : u === "self") toggleIn(viewHidden, x.path, "hidden in the view"); }
    }
    else if (e.key === "Escape") select(null);
    else if (e.key === "ArrowUp" && selected?.parent) select(editable(world.byPath.get(selected.parent)));
  });

  // restore the view after a save's reload
  try {
    const st = JSON.parse(sessionStorage.getItem(STATE_KEY) ?? "null") as { view?: SceneViewState; selected: string | null; selection?: string[]; zones: boolean; shape?: GameShape; local?: boolean; center?: boolean } | null;
    if (st) {
      // the handle's settings stay across the reload a save makes (as Unity keeps them)
      if (typeof st.local === "boolean") local = st.local;
      if (typeof st.center === "boolean") center = st.center;
      if (st.shape && GAME_SHAPES.some(([s]) => s === st.shape)) gameFrame.shape = st.shape;
      if (st.view) view.restore(st.view);
      fitGame();
      zonesOn = st.zones !== false;
      const list = (st.selection ?? []).map((p) => editable(world.byPath.get(p))).filter((x): x is PlacedNode => !!x);
      if (list.length > 1) setSelection(list, editable(world.byPath.get(st.selected ?? "")) ?? list[list.length - 1]);
      else if (st.selected) select(editable(world.byPath.get(st.selected)));
    }
  } catch { /* storage off */ }
  // drawn once the preference is known, whether or not there was a state to restore: the first opening of Basic has
  // nothing stored, and before this ran only on a restore it drew the zone wireframes there (Tyler, 2026-11-19)
  setZonesVisible(zonesShown());
  // a group just made (Create Empty): its name field open, as Unity opens it
  try { const rn = sessionStorage.getItem(RENAME_KEY); sessionStorage.removeItem(RENAME_KEY); if (rn && world.byPath.has(rn)) panels?.startRename(rn); } catch { /* storage off */ }
  // the play-test's UI button (or the Device page's): back on the Canvas in the Game view, on that phone when one is said
  try {
    const c = JSON.parse(sessionStorage.getItem(CANVAS_KEY) ?? "null") as { shape?: string } | null; sessionStorage.removeItem(CANVAS_KEY);
    if (c) {
      if (c.shape && GAME_SHAPES.some(([s]) => s === c.shape)) gameFrame.shape = c.shape;
      if (!view.game) view.setGame(true, playerTarget());
      fitGame(); setTimeout(() => panels?.status("the Canvas: the screen UI is placed, sized and animated here, in the Game view (Canvas list at the bottom left)"), 800);
    }
  } catch { /* storage off */ }
  setMode("move");
  applyVis(); // the hidden and locked rows kept in this browser
  if (editingPrefab) setTimeout(() => { showPrefabMode(true); panels?.status(`editing the prefab ${editingPrefab!.id}: the Scene view shows only it · Apply in the toolbar gives the change to every instance, Cancel leaves it as it was`); }, 600);
  panels?.setView(view.game);
  panels?.setGameShape(gameFrame.shape);
  basic?.setPhone(view.game, gameFrame.shape);   // the bar says which view came back with the saved state
  panels?.setHelp([`right-drag: look · right + W A S D / Q E: fly`, `Alt + drag: orbit · middle-drag: pan · wheel: zoom · F: frame · End: put on the ground`, `Q W E R Y: tools · X: local / global · Z: pivot / center · centre square: drag facing the view · ${MOD === "⌘" ? "⌘" : "Ctrl"} held: snap`, `V held + drag a corner: vertex snap (onto the nearest corner of another object)`, `⇧${MOD === "⌘" ? "⌘" : "Ctrl"} held + drag: put the selection on the surface under the mouse`, `${MOD === "⌘" ? "⌘" : "Ctrl"} + click: add to or take out of the selection · Shift + click a row: the rows between · ${MOD}A: select all · Esc: select none`, `${MOD}Z: undo · ${MOD}⇧Z / ${MOD}Y: redo`, `${MOD}C / ${MOD}V / ${MOD}⇧V: copy / paste / paste as a child · ${MOD}D: duplicate · Del: delete · ${MOD === "⌘" ? "⌥⇧N / ⌘⇧G" : "Alt+Shift+N / Ctrl+Shift+G"}: an empty child / parent (right-click: Create Empty) · F2 / double-click a name: rename (F frames) · drag a row onto another: under it (its edge: before / after) · ${MOD}S: save`, `${MOD}P: play-test (saves first) · ${MOD}⇧P: pause · ${MOD}${MOD === "⌘" ? "⌥" : "Alt+"}P: step (while playing)`].join("\n"));
  let carried: string | null = null;
  try { const c = JSON.parse(sessionStorage.getItem(MSG_KEY) ?? "null") as { text: string; at: number } | null; sessionStorage.removeItem(MSG_KEY); if (c && Date.now() - c.at < 15000) carried = c.text; } catch { /* none */ }
  // the play-test's Keep (editor/playinspector.ts): what was changed while playing and kept, taken here as one change,
  // not saved (Unity drops Play mode's changes; here the director chose to keep them): an object's place, turn and scale
  // (a prefab's part: the instance's override, as a move here), its Active flag, its components' fields; a screen UI
  // element's entry (the Hierarchy's Canvas while playing: `ui:<id>`), as the Canvas here has it
  {
    const items = readKept();
    if (Object.keys(items).length) {
      try { sessionStorage.removeItem(KEPT_KEY); } catch { /* read once */ }
      type Step = { path: string; before: TRS; after: TRS } | { data: DataKey; before: unknown; after: unknown };
      const steps: Step[] = [], missing: string[] = [], keys = new Set<DataKey>(), objs = new Set<string>();
      let n = 0;
      const plural0 = (x: number, one: string) => `${x} ${one}${x === 1 ? "" : "s"}`;
      let uiTouched = false;
      for (const [path, k] of Object.entries(items)) {
        if (path.startsWith("ui:")) {
          const id = path.slice(3);
          if (!k.ui || !id) continue;
          screenUi.data.elements[id] = structuredClone(k.ui); if (screenUi.regs.has(id)) screenUi.apply(id);
          uiTouched = true; n++; objs.add(`Canvas/${k.ui.label ?? id}`); continue;
        }
        const pn = world.byPath.get(path), t = world.nodes.get(path);
        if (!pn || !t) { missing.push(path); continue; }
        if (k.trs) { const before = readTRS(t); applyTRS(t, k.trs as TRS); const after = readTRS(t); movedUnderPose(path, after); dirty.add(path); steps.push({ path, before, after }); n++; objs.add(path); }
        if (k.active !== undefined && ((pn.source ?? pn).active !== false) !== k.active) { steps.push({ data: `active:${path}`, before: !k.active, after: k.active }); setActivePath(path, k.active); n++; objs.add(path); }
        for (const [type, f] of Object.entries(k.comps ?? {})) {
          const sl = slotsOf(pn).find((x) => x.def.type === type);
          if (!sl) { missing.push(`${path} › ${type}`); continue; }
          for (const [key, v] of Object.entries(f)) { keys.add(setCompField(sl, key, v)); n++; objs.add(path); }
        }
      }
      if (uiTouched) { keys.add("ui"); uiDirty = true; canvasUi?.refresh(); }
      for (const key of keys) { const before = lastData.get(key), after = dataNow(key); if (JSON.stringify(before) !== JSON.stringify(after)) { lastData.set(key, after); steps.push({ data: key, before, after }); } }
      if ([...keys].some((x) => x !== "ui")) { structural = true; layoutBack(); }
      if (steps.length) { undo.push(steps.length === 1 ? steps[0] : { many: steps }); redo.length = 0; }
      panels?.refreshTree(); panels?.refresh();
      carried = (n ? `Kept from the play-test: ${plural0(n, "change")} on ${plural0(objs.size, "object")}, not saved (${MOD}S saves them; ${MOD}Z takes them back)` : "Kept from the play-test: nothing differs from the scene here")
        + (missing.length ? ` · not found here: ${missing.join(", ")}` : "");
    }
  }
  // Basic's tour runs itself the first time this browser opens Basic — there is no menu there to offer it in, and the
  // screen it opens on does not say where to begin (Tyler, 2026-11-18: "hướng dẫn lần đầu"). The ? in the bar replays it.
  const firstBasic = editMode() === "basic" && !carried && help.offerTour();
  let playSaved = false; try { playSaved = sessionStorage.getItem(PLAY_SAVED) === "1"; sessionStorage.removeItem(PLAY_SAVED); } catch { /* none */ }
  if (playSaved && !carried) carried = `▶ Play saved your changes before playing: ${editMode() === "basic" ? "Undo" : `${MOD}Z`} still takes them back (then Save)`;
  panels?.status(carried ?? (editMode() === "basic"
    ? "Click a thing in the scene to choose it, then drag it to move it · Add, at the right, has more to put in"
    : help.offerTour() ? "Ready. New to the editor? Help › Quick tour shows its parts in five steps" : "Ready: click an object in the view or the hierarchy (shortcuts at the right)"));
  if (firstBasic) setTimeout(() => help.tour(), 900); // after the scene has drawn, so the parts it lights are in place
  // same-named siblings, said once at the start (the Console keeps it; the Inspector says it again on each of them)
  { const t = twins(); if (t.size) { const names = [...t].map(([p, n]) => `${p} (${n})`); console.warn(`[edit] ${t.size.toLocaleString()} name(s) used by more than one sibling: ${someNames(names)}. The editor shows the later ones as Name#2, Name#3 (not saved); a path in the game's code finds the first only. Rename one (F2) to tell them apart.`); } }
  // what waits for Save, every kind at once (the message at the left names only the latest change); checked a few
  // times a second rather than at each of the many places a change is made
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const list = (word: string, names: Set<string>) => `${names.size === 1 ? word : word + "s"} ${[...names].join(", ")}`;
  pendingParts = (named = false) => {
    // a number still being typed in a Transform field counts (the review of main, 2026-11-25: a reload lost it unasked)
    const moved = new Set([...dirty, ...pending.nodes, ...typing.keys()]), objs = moved.size;
    const objText = named && objs <= 3 ? [...moved].map((x) => x.split("/").pop()).join(", ") : plural(objs, "object");
    return [changedFxObjects.size && `FX ${[...changedFxObjects].map((x) => x.split("/").pop()).join(", ")}`, objs && objText, pending.zones && plural(pending.zones, "collider"), changedMats.size ? list("material", changedMats) : materialsDirty && "materials",
      stringsDirty && "localization", renderDirty && "post-processing", uiDirty && "screen UI", configDirty && "config", lightDirty && (toonEdited || fogEdited || navEdited || physEdited ? `light (${[toonEdited && "ambient, tones", fogEdited && "fog", navEdited && "navigation", physEdited && "physics"].filter(Boolean).join(", ")})` : "sun"), windEdited && "wind", changedFx.size ? list("camera move", changedFx) : effectsDirty && "effects", notesDirty && "notes", changedAnim.size && `animation ${[...changedAnim].join(", ")}`, structural && !lightDirty && "layout (active, components, hierarchy)"].filter((x): x is string => !!x);
  };
  window.setInterval(() => {
    // a part of a prefab instance moved: its overrides written now, so its row's blue bar and the note show at once
    for (const p of dirty) { const pn = world.byPath.get(p), t = world.nodes.get(p); if (pn && !pn.source && pn.prefabNode && t) writeOverride(pn, t); }
    const parts = pendingParts();
    // Basic says only that something is waiting: "layout (active, components, hierarchy)" is a sentence for the editor's
    // own people, not for the artist it is built for
    const note = parts.length ? (editMode() === "basic" ? "Not kept yet" : `Not saved: ${parts.join(" · ")}`) : "All saved";
    panels?.setPending(note, !parts.length);
    keepDraft();
    basic?.setState({ canUndo: undo.length > 0, canRedo: redo.length > 0, picked: !!(selection.length || selected), saved: !parts.length, note });
    tellDirty(false);
  }, 400);

  // the Studio around the frame (studio.ts, D-097): whether edits wait for Save (Q-E-5), its Save / Discard before a
  // turn, a save's message the reload may have cut off (Q-E-3), and the agent's lock as it is now (Q-E-2)
  let toldDirty: boolean | null = null;
  function tellDirty(always: boolean) { const d = unsaved(); if (always || d !== toldDirty) { toldDirty = d; toStudio({ type: "pk-edit:dirty", dirty: d }); } }
  fromStudio((cmd) => {
    if (cmd === "query") tellDirty(true);
    else if (cmd === "save") void save().catch(failed("save")).finally(() => tellDirty(true));
    else { leaving = true; void clearDraft().finally(() => location.reload()); } // discard: the files as they are on disk (this page's draft too); the next page says dirty: false
  });
  void resendLost().catch(() => { /* the dev server restarted: nothing to resend */ });
  void fetch("/__edit/lock", { headers: editHeaders() }).then((r) => r.json()).then((j: { locked?: boolean }) => { if (j.locked) setLocked(true); }, () => { /* no edit endpoints */ });
  import.meta.hot?.on("pk-edit:lock", (d: { locked: boolean }) => setLocked(d.locked));
  helloEditPage(setSuperseded); // the newest editor page saves (Q-E-9)

  // ---- the edits not saved yet, kept on the dev server as they are made (build/vite.mjs /__edit/draft): a page that
  // closes, crashes or is reloaded by Vite while the agent works (Save waits then) loses nothing. The next page offers
  // them back: written over the files as they are now, merged with what changed there since (draftmerge.ts: a part both
  // changed keeps the director's). Not for an option's page; the notes keep their own merge and are not in it.
  // this page load's own draft (a Vite reload keeps the page's id, so the draft has one of its own)
  const DRAFT_LOAD = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  let draftSig = "", draftSent = 0, draftBusy = false, draftKept = false, draftWaits = false;
  function keepDraft() {
    if (ctx.option || superseded || draftBusy) return;
    const now = Date.now(); if (now - draftSent < 1500) return;
    const named = pendingParts(true), dirtyNow = unsaved();
    const sig = dirtyNow ? JSON.stringify([editSerial, undo.length, redo.length, named]) : "";
    if (sig === draftSig) return;
    draftSent = now;
    if (!dirtyNow) { draftSig = sig; if (draftKept) void clearDraft(); return; }
    flush();
    const writes = dataWrites(); if (!writes.length) return;
    const base = writes.map((w) => ({ file: w.file, path: w.path, text: (w.file === "anim" ? diskAnim.get(w.name ?? "") : baseText[w.file]) ?? "" }));
    draftBusy = true;
    void fetch("/__edit/draft", { method: "POST", headers: editHeaders(), body: JSON.stringify({ load: DRAFT_LOAD, writes: writes.map(({ name: _n, ...w }) => w), base, parts: named }) })
      // the signature only once the server has it: a send that failed is sent again on a later tick, the edit unchanged
      // (Codex's audit of SK: it was marked sent before the answer, so a failed send was never tried again)
      .then((r) => r.json()).then((j: { ok: boolean }) => { if (j.ok) { draftKept = true; draftSig = sig; } }, () => { /* sent again on a later tick */ })
      .finally(() => { draftBusy = false; });
  }
  async function dropDrafts(loads: string[]) {
    try { await fetch("/__edit/draft/clear", { method: "POST", headers: editHeaders(), body: JSON.stringify({ loads }) }); } catch { /* offered again next time: thrown away there */ }
  }
  /** this page's own draft gone (its edits saved, or undone back to the files) */
  async function clearDraft() { draftSig = ""; if (!draftKept) return; draftKept = false; await dropDrafts([DRAFT_LOAD]); }
  type Draft = { at: number; load: string; parts: string[]; writes: { file: DataFile; path?: string; text: string; remove?: boolean }[]; base: { file: DataFile; path?: string; text: string }[] };
  /** the drafts earlier pages left (oldest first), offered back: put over the files as they are now, merged */
  async function offerDraft() {
    if (ctx.option || superseded || unsaved()) return;
    let j: { ok: boolean; drafts?: Draft[]; disk?: { file: DataFile; path?: string; text: string | null }[] };
    try { j = await (await fetch("/__edit/draft", { headers: editHeaders() })).json(); } catch { return; }
    const drafts = (j.drafts ?? []).filter((d) => d.load !== DRAFT_LOAD); if (!drafts.length) return;
    const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const when = drafts.length > 1 ? `${time(drafts[0].at)}–${time(drafts[drafts.length - 1].at)}` : time(drafts[0].at);
    const what = [...new Set(drafts.flatMap((d) => d.parts))].join(" · ") || "edits", loads = drafts.map((d) => d.load);
    // the merge first: each draft in turn (oldest first) over the files as they are now, each over the one before; done
    // again on the files as they are when Put back is chosen (Codex's audit of SK: a file the agent changed while the
    // question was open was written over with a merge made before it)
    const plan = (disk: { file: DataFile; path?: string; text: string | null }[]) => {
    const parse = (t: string | null | undefined) => { if (!t) return null; try { return JSON.parse(t) as unknown; } catch { return null; } };
    const key = (w: { file: DataFile; path?: string }) => `${w.file}|${w.path ?? ""}`;
    const now = new Map<string, unknown>(disk.map((x) => [key(x), parse(x.text)]));
    const disk0 = new Map(now), touched = new Map<string, { file: DataFile; path?: string; remove?: boolean }>(), clashes: string[] = [];
    for (const d of drafts) for (const w of d.writes) {
      const k = key(w); touched.set(k, { file: w.file, path: w.path, remove: w.remove });
      if (w.remove) { now.set(k, null); continue; }
      const ours = parse(w.text), theirs = now.get(k) ?? null, was = parse(d.base.find((x) => key(x) === k)?.text);
      if (theirs !== null && was !== null && ours !== null) { const r = merge3(was, ours, theirs); now.set(k, r.value); clashes.push(...r.conflicts.map((c) => `${w.path ?? w.file}${c}`)); }
      else now.set(k, ours);
    }
    const writes: { file: DataFile; path?: string; text: string; remove?: boolean }[] = [];
    for (const [k, t] of touched) {
      const v = now.get(k) ?? null;
      if (JSON.stringify(v) === JSON.stringify(disk0.get(k) ?? null)) continue; // so already
      if (t.remove || v === null) { if (disk0.get(k) !== null) writes.push({ file: t.file, path: t.path, text: "", remove: true }); continue; }
      writes.push({ file: t.file, path: t.path, text: t.file === "layout" ? formatLayout(v as typeof layout) : JSON.stringify(v, null, 1) + "\n" });
    }
    return { writes, clashes };
    };
    let { writes, clashes } = plan(j.disk ?? []);
    // all of it in the files already (a put-back whose reload came before its drafts were dropped): gone, nothing asked
    // (dropped without a word: a page that saved and reloaded may leave one behind, and a line here took the place of the
    // one the director was reading, the save's or the step's)
    if (!writes.length) { await dropDrafts(loads); return; }
    draftWaits = false;
    const held = onHold(); // the question asked while the agent works has no Put back: asked again if it stops meanwhile
    const pick = await askChoice(`Edits from ${when} were not saved (the page closed or reloaded before Save): ${what}. Put them back?`, [
      ...(onHold() ? [] : [{ label: "Put them back", hint: "written over the files as they are now (merged with what changed there since: where both changed one thing, yours); saved, Undo save takes it back", value: "restore" as const }]),
      { label: onHold() ? "Keep them: put back when the AI stops" : "Keep them for later", hint: "asked again when the AI stops or the editor opens again", value: "later" as const },
      { label: "Throw them away", hint: "the files stay as they are", value: "discard" as const },
    ]);
    // thrown away: the steps the last page kept (sessionStorage, above) end in those edits, which are now in no file, so
    // Undo took back a change that was not there and left the scene "not kept" (found on a real playable in Basic,
    // 2026-11-24): the history starts again from the files
    if (pick === "discard") { await dropDrafts(loads); undo.length = 0; redo.length = 0; editSerial++; panels?.status(`the edits from ${when} were thrown away`); return; }
    if (pick === "later" && held && !onHold()) { void offerDraft(); return; }
    if (pick !== "restore") { draftWaits = onHold(); panels?.status(`the edits from ${when} are kept${onHold() ? ": put back when the AI stops" : ""}`); return; }
    try {
      const again = await (await fetch("/__edit/draft", { headers: editHeaders() })).json() as typeof j;
      if (JSON.stringify(again.disk ?? []) !== JSON.stringify(j.disk ?? [])) ({ writes, clashes } = plan(again.disk ?? []));
    } catch { /* the merge as made */ }
    if (!writes.length) { await dropDrafts(loads); panels?.status(`the edits from ${when} are in the files already`); return; }
    // said for after the reload before the write: the open scene's copy the write makes reloads the page through Vite
    // (an object both sides moved, draftmerge.ts: kept once, where the file has it, not yours)
    const moved = clashes.filter((c) => c.includes("(moved on both sides")).length, kept = clashes.filter((c) => !c.includes("(moved on both sides"));
    carry(`put back the edits from ${when}: ${what}${kept.length ? ` · ${kept.length} place(s) the agent had changed too kept yours (${kept.slice(0, 3).join(", ")}${kept.length > 3 ? "…" : ""})` : ""}${moved ? ` · ${moved} object(s) moved in both kept once, where the files have them` : ""} (saved: Undo save takes it back)`);
    try { leaving = true; await post(writes, true); }
    catch (e) { try { sessionStorage.removeItem(MSG_KEY); } catch { /* none */ } leaving = false; panels?.status(`not put back: ${(e as Error).message} (kept: asked again later)`); draftWaits = onHold(); return; }
    await dropDrafts(loads);
    // the page again for the files written: Vite's reload for the scene's copy comes first most times (one reload, not two:
    // the message said for after it is read once)
    setTimeout(() => location.reload(), 1500);
  }
  setTimeout(() => void offerDraft(), 1200); // after the page has drawn (and the lock is known)

  // scripting handle for checks (capture scripts): pkEdit.select(path), .move(path, trs), .save()
  // the skeleton hidden while a clip plays in a preview (the workflow recording: it hid the motion), back when it stops
  scene.onBeforeRenderObservable.add(() => bonesV.quiet(animWin.playing() || animatorWin.previewing() || !!livePreview || !!timelineWin.previewing()?.playing()));
  hideSplash(); // (the editor is ready: Re:Forge's loading screen goes)
  (window as unknown as { pkEdit: unknown }).pkEdit = {
    /** the snap steps and Grid Size as the editor holds them (edit-check E175: read back after a reload) */
    snapSteps: () => ({ ...steps }),
    select: (p: string) => select(editable(world.byPath.get(p))), toggle: (p: string) => toggleSelect(editable(world.byPath.get(p))), selection: () => selection.map((x) => x.path),
    // a prefab's part selected for itself (its hierarchy row), Open Prefab / Apply on an instance's root
    selectPart: (p: string) => select(world.byPath.get(p) ?? null), openPrefab: (p: string) => openPrefab(p), applyPrefab: () => applyPrefab(),
    // the Asset Library's replacement, as it reaches the editor once the files are in (the checks drive this half without
    // the library and without Blender: the import's own half needs a real FBX)
    libraryReplace: (r: LibReplaced) => libraryReplace(r),
    selected: () => selected?.path ?? null,
    move: (p: string, v: Partial<TRS>) => { const t = world.nodes.get(p); if (!t) return false; const before = readTRS(t); applyTRS(t, { ...before, ...v }); record(p, before, readTRS(t)); return true; },
    setConfig: (k: string, v: unknown) => { (configDefaults as Record<string, unknown>)[k] = v; configDirty = true; },
    // a Canvas element's entry in ui.json as it is now (a copy)
    uiEntry: (id: string) => structuredClone(screenUi.data.elements[id] ?? null),
    // the Layer Collision Matrix's unticked pairs (layout.render.physics)
    physics: () => structuredClone(layout.render.physics ?? null),
    setMaterial: (name: string, key: string, v: unknown) => { defs[name][key] = v; pendingRebuild.add(name); materialsDirty = true; changedMats.add(name); },
    setLight: (key: string, v: unknown) => { (layout.render.light as unknown as Record<string, unknown>)[key] = v; lightChanged(); },
    materialsOf: (p: string) => { const t = world.nodes.get(p); return t ? materialsOf(t).map((m) => m.name) : []; },
    status: (t: string) => panels?.status(t),
    meshOf: (p: string) => { const pn = world.byPath.get(p); return pn ? { mesh: pn.source?.mesh ?? pn.mesh, fbx: pn.source?.fbx ?? pn.fbx, mats: pn.mats, drawn: world.meshes.has(p) } : null; },
    save, undo: () => step(undo, redo, "before"), redo: () => step(redo, undo, "after"),
    duplicate: duplicateSelected, remove: deleteSelected, rename: renameObject,
    // the gizmo's handle (what it is on, where), and a turn of it about the world's up as a rotate drag makes one
    screenHandle: () => ({ shown: screen.shown(), hovered: screen.hovered() }),
    planeHandles: () => planes.probe(), // each plane square: switched on, drawn, how far from the gizmo's centre
    // which arrows the move gizmo offers, and whether the zone wireframes are drawn
    lastPress: () => ({ ...press, at: [...press.at], sel: [...press.sel] }),
    moveAxes: () => { const g = gizmos.gizmos.positionGizmo; return g ? { x: g.xGizmo.isEnabled, y: g.yGizmo.isEnabled, z: g.zGizmo.isEnabled,
      // how far up the arrow starts, in the gizmo's own units: 0 at the object's middle, as Babylon draws it
      yLift: (g.yGizmo as unknown as { _gizmoMesh?: TransformNode })._gizmoMesh?.position.y ?? null } : null; },
    zonesDrawn: () => scene.meshes.filter((m) => /^edit:zone/.test(m.name) && m.isVisible && m.isEnabled()).length,
    rectTool: () => rect.probe(), setTool: (m: Mode) => setMode(m),
    spriteEditor: () => spriteEd?.probe() ?? null, openSpriteEditor: () => spriteEd?.open(),
    // the Scale tool's whole-object handle: drawn, and how wide against an arrow (0.11 of the gizmo's size)
    scaleHandle: () => {
      const g = gizmos.gizmos.scaleGizmo as unknown as { _uniformScalingMesh?: TransformNode } | undefined;
      const box = g?._uniformScalingMesh, root = (gizmos.gizmos.scaleGizmo?.xGizmo as unknown as { _rootMesh?: TransformNode } | undefined)?._rootMesh;
      const m = box as unknown as { isVisible?: boolean; isEnabled?: () => boolean } | undefined;
      return box ? { shown: m?.isVisible !== false && (m?.isEnabled?.() ?? true), wide: Math.round(box.scaling.x * 1e3) / 1e3, rooted: !!root } : null;
    },
    snapping: () => ({ move: gizmos.gizmos.positionGizmo?.snapDistance, rotate: gizmos.gizmos.rotationGizmo?.snapDistance, scale: gizmos.gizmos.scaleGizmo?.snapDistance }),
    moveTo: moveObject, moveToGround, alignTo, distribute, brush: () => brush, timeline: () => timelineWin,
    // the selected object's Audio Source (layout `audio`), the Inspector's preview (which object plays, its element's values)
    audioOf: (p: string) => { const a = world.byPath.get(p)?.source?.audio; return a ? structuredClone(a) : null; },
    addAudio: (p: string, clip?: string) => { const pn = world.byPath.get(p); if (pn) addAudio(pn, clip ?? null); }, dropAudio: (name: string, p: string) => dropAudio(name, world.byPath.get(p) ?? null),
    audioPreview: () => (preview ? { path: preview.path, clip: preview.clip, volume: preview.el.volume, rate: preview.el.playbackRate, loop: preview.el.loop, paused: preview.el.paused } : null), undoDepth: () => undo.length, standPose, standClip, setArmsOut: (d: number) => { armsOut = d; }, tposed: (p: string) => { const o = poseObject(p); return !!o && tposed(o); },
    pinned: () => ({ open: !!pinWin?.isOpen(), shown: pinWin?.shown() ?? null, locked: !!pinWin?.locked() }),
    // the model clip's preview (what poses the object now) and the selected node's tints (Inspector › Transform)
    previewState: () => animState(), fieldTint: () => fieldTint(), modelClip: (p: string, n: string) => modelClipKeys(p, n), clipShown: () => animWin.clipShown(),
    handle: () => { const t = gizmoTarget(); return t ? { name: t.name, pos: t.getAbsolutePosition().asArray().map((v) => Math.round(v * 1e3) / 1e3), center, local } : null; },
    turnHandle: (deg: number) => {
      const t = gizmoTarget(); if (!t) return;
      startMove(); if (grouped()) pivot.begin(nodesOf(selection.length > 1 ? movers() : [selected!]), !center);
      t.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), (deg * Math.PI) / 180).multiply(t.rotationQuaternion ?? Quaternion.Identity());
      t.computeWorldMatrix(true); if (pivot.dragging) pivot.follow(); bonesV.hold(); pivot.end(); endMove();
    },
    // a move drag of the handle by a world offset, in steps as a gizmo drag makes them (the feet holding their Targets)
    // (`probe` called as the drag's last frame shows, before its end keys or puts back the pose)
    moveHandleBy: (x: number, y: number, z: number, probe?: () => void) => {
      const t = gizmoTarget(); if (!t) return;
      startMove();
      for (let i = 0; i < 6; i++) { t.setAbsolutePosition(t.getAbsolutePosition().add(new Vector3(x / 6, y / 6, z / 6))); t.computeWorldMatrix(true); bonesV.hold(); }
      probe?.(); endMove();
    }, undoSave, protection: (p: string) => { const pn = world.byPath.get(p); return pn ? protection(pn) : null; },
    navGrid: () => nav.counts(), viewLock: () => viewLock?.paths ?? null, lockView: () => lockView(), routeHandles: () => routeUi.handles(), compLines: () => compUi.drawn(), routeDragging: () => routeUi.dragging(), toScreen: (x: number, y: number, z: number) => { const v = new Vector3(); screenPoint(new Vector3(x, y, z), viewCam(), canvas, v); return [+v.x.toFixed(1), +v.y.toFixed(1)]; }, layoutNode: (p: string) => layout.nodes.find((n) => n.path === p) ?? null, worldPos: (p: string) => world.nodes.get(p)?.getAbsolutePosition().asArray().map((v) => +v.toFixed(4)) ?? null,
    view: () => ({ ...view.state(), active: scene.activeCamera?.name }), viewAxis: (a: string) => view.view(a as "x"), toggleIso: () => view.toggleIso(), setGame: (on: boolean) => view.setGame(on, playerTarget()), mode: () => mode,
    gameShape: () => gameFrame.shape, setGameShape: (s: GameShape) => setGameShape(s),
    setActive: (on: boolean) => setActiveSelected(on), fxOutlines: () => outlines.count(), preview: togglePreview, playEffect: (name: string) => effects.find((e) => e.name === name)?.run(at()),
    pickAt: (x: number, y: number) => resolve(scene.pick(x, y, undefined, false, viewCam())?.pickedMesh ?? null)?.path ?? null,
    cameraEuler: () => layout.render.camera.euler, sunEuler: () => layout.render.light.euler, activeCameras: () => scene.activeCameras?.map((c) => c.name) ?? [],
  };
}
