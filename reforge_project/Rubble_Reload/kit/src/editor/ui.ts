// Kit (lifted from v2's editor/ui.ts). Edit mode panels (DOM): toolbar, hierarchy with search, inspector (Transform, Material, Lighting, Config). Plain DOM
// like the game's UI.
import { markSvg, wordmark, NAME, showAbout } from "./splash";
import { editHeaders } from "./editpage";
import type { PhysMat } from "../systems/physmat";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { World } from "../scene/world";
import type { Layout, PlacedNode, TextDef } from "../scene/layout";
import { textBox } from "../scene/layout";
import { readTRS, type TRS } from "./serialize";
import type { DockApi } from "./floatwin";
import { changedLeaves, type LeafChange } from "./leafdiff";
import { FOG_DEFAULTS } from "../scene/fog";
import { SHAPES } from "../scene/shapes";
import { buildFields, curveGraph, dashMixed, fieldRow, humanize, sectionHead, sliderRow, someNames, type FieldSchema } from "./fields";
import type { Curve } from "../fx/particledef";
import { LIGHT, MOVE, WIND } from "./schemas";
import { particlesForm } from "./particlesform";
import { range, type ParticleDef } from "../fx/particledef";
import { buildMaterialForm, buildGridForm } from "./materialform";
import { pausedAtStart, playButtons, togglePausedAtStart } from "./playbar";
import { askText } from "./ask";
import type { SceneCameraSettings } from "./sceneview";
import { FX_ICON } from "./fxicons";
import { draggedAsset, dragName, dragChip } from "./assetdrag";
import { installNumberScrub } from "./scrub";
import { GIZMO_ROWS, gizmoOwn, gizmosAll, setGizmo, setGizmosAll, iconSize, setIconSize, onGizmos } from "./gizmos";
import { consoleButton } from "./console";
import { WHEN, DO, IF, uiActionOf, type ComponentSpec, type FieldSpec } from "./componentspec";

/** Unity's GameObject › 3D Object list (the kit's built-in meshes, scene/world.ts) */
const PRIMITIVES = ["Cube", "Sphere", "Capsule", "Cylinder", "Plane"] as const;
/** ProBuilder's shapes (scene/shapes.ts): sized by their numbers, standing on their pivot, textures tiled by the metre */
const SHAPE_KINDS = SHAPES.map((s) => s.type);
// the hierarchy gutter's icons (Unity's scene visibility and pickability)
const gutterSvg = (d: string) => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const EYE = gutterSvg('<path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>');
const EYE_OFF = gutterSvg('<path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><path d="M2.5 13.5l11-11"/>');
const HAND = gutterSvg('<path d="M5.5 8V3.5a1 1 0 012 0V7m0-1V2.5a1 1 0 012 0V7m0-.5V3.5a1 1 0 012 0V9c0 3-1.8 5-4.5 5S4 12.5 3 10.5L2 8.5a1 1 0 011.7-1L5.5 9.5"/>');
const HAND_OFF = gutterSvg('<path d="M5.5 8V3.5a1 1 0 012 0V7m0-1V2.5a1 1 0 012 0V7m0-.5V3.5a1 1 0 012 0V9c0 3-1.8 5-4.5 5S4 12.5 3 10.5L2 8.5a1 1 0 011.7-1L5.5 9.5"/><path d="M2.5 13.5l11-11"/>');

export type Mode = "hand" | "move" | "rotate" | "scale" | "rect" | "all";
/** Unity's Sprite Renderer of the selected sprite(s) (null: the sprites differ there); `why` locks it (a prefab's part).
 * Each change is drawn at once: `live` while a number is typed or a colour dragged, one undo step when it ends */
/** the Inspector's TextMeshPro - Text: the words and their look; `why` set when it cannot change here */
export interface TextView {
  def: TextDef; count: number; why: string | null; fonts: string[];
  /** a change: drawn at once; `live` while typing (one undo step when the field is left) */
  onEdit(patch: Partial<TextDef>, live: boolean, what: string): void;
  onCancel(): void; onRemove(): void;
}
export interface SpriteView {
  count: number; why: string | null;
  /** Unity's UI Image (a world-space Canvas's) rather than a Sprite Renderer: Source Image, Color, Image Type, Width and
   * Height; no Flip, Mask Interaction, flipbook, Sorting Layer or Order (it draws in its Canvas's hierarchy order) */
  uiImage?: boolean;
  sprite: string | null; color: number[] | null; flipX: boolean | null; flipY: boolean | null;
  drawMode: string | null; size: number[] | null; border: number[] | null; pixels: number[];
  layer: string | null; layers: string[]; order: number | null; enabled: boolean | null;
  onImage(name: string): void; onEnabled(on: boolean): void; onColor(rgba: number[], live: boolean): void;
  onFlip(axis: "x" | "y", on: boolean): void; onDrawMode(mode: string): void;
  onSize(axis: 0 | 1, v: number, live: boolean): void; onBorder(i: number, v: number, live: boolean): void;
  onLayer(name: string): void; onAddLayer(): void; onEditLayers(): void; onCancelEdit(): void;
  onOrder(n: number, live: boolean): void; onCancel(): void;
  /** Unity's Sprite Editor on this sprite's image (its pivot and border) */
  onSpriteEditor?(): void;
  /** Unity's Mask Interaction: "none", "inside" (Visible Inside Mask), "outside" (Visible Outside Mask) */
  maskInteraction: string | null; onMaskInteraction(v: string): void;
  /** its flipbook as JSON ("" none; null: the chosen ones differ), and setting it (null: none) */
  flipbook?: string | null; onFlipbook?(fb: { cols: number; rows: number; count?: number; fps: number; loop?: false } | null): void;
  /** Remove Component */
  onRemove(): void;
}
/** Unity's Sprite Mask of the selected object(s): the image whose shape it is, its Alpha Cutoff (null: they differ) */
export interface SpriteMaskView {
  count: number; why: string | null; sprite: string | null; cutoff: number | null;
  onImage(name: string): void; onCutoff(v: number, live: boolean): void; onRemove(): void; onCancelEdit(): void;
  /** Unity's Custom Range (null: the masks differ): its Front and Back, each a Sorting Layer (absent: Default) and Order */
  rangeOn: boolean | null; range: { frontLayer?: string; front: number; backLayer?: string; back: number } | null; layers: string[];
  onRange(on: boolean): void; onRangeField(key: "frontLayer" | "front" | "backLayer" | "back", v: string | number, live: boolean): void;
}

/** Unity's Grid and Snap settings: the Increment Snap steps (move u, rotate °, scale) and the Grid Size (u): one for every
 * axis (`grid`), or one per axis (`gridXYZ`, Unity's X, Y, Z with the link off) */
export interface SnapSteps { move: number; rotate: number; scale: number; grid: number; gridXYZ?: [number, number, number] }
/** the Grid Size along X, Y and Z */
export const gridSizes = (s: SnapSteps): [number, number, number] => s.gridXYZ ?? [s.grid, s.grid, s.grid];
export interface PanelHandlers {
  world: World; layout: Layout; config: Record<string, unknown>; light: Record<string, unknown>;
  /** `add`: Shift / ⌘ / Ctrl held, the row is added to or taken out of the selection */
  onSelectPath(path: string, add?: boolean): void; onMode(m: Mode): void; onToggleLocal(): void; onToggleSnap(): void; onToggleZones(): void;
  /** Shift + click in the hierarchy: these rows (as listed) selected, `active` the one clicked; Unity's Pivot / Center */
  onSelectPaths(paths: string[], active: string): void; onToggleCenter(): void;
  /** Unity's increment snap: the steps a move (u), a turn (°) and a scale take with Snap on or ⌘ / Ctrl held */
  snapSteps(): SnapSteps; onSnapSteps(s: SnapSteps): void;
  /** Unity's Layer Collision Matrix (Project Settings › Physics): the pairs of layers that do not meet, and a change */
  physicsIgnore?(): [number, number][]; onPhysicsIgnore?(pairs: [number, number][]): void;
  /** a Canvas element dropped on an object's row: set on it (World Space's way into the Hierarchy) */
  onUiOnto?(id: string, path: string): void;
  /** Unity's Grid Snapping (the toolbar's grid magnet): on now, the switch, and Push to Grid (the selection put on it) */
  gridSnap?(): boolean; onToggleGridSnap?(): void; onPushToGrid?(): void;
  /** Unity's component menu (the ⋮ at a component's heading): Copy, Paste values, Reset… for the Transform, the
   * Particle System or a material (`name`) */
  componentMenu(kind: "transform" | "particles" | "material", name?: string): { label: string; run(): void; off: string | null }[];
  /** several materials edited as one (their form shows the first's values): the changes written into each */
  onMaterialsAll(names: string[], changes: LeafChange[], live: boolean): void;
  /** `live`: a number still being typed, the object moved with no undo step yet (one step when the field is left) */
  onTransform(v: TRS, live?: boolean): void; onSelectParent(): void;
  /** several objects selected: one typed number (Position, Rotation ° or Scale, axis 0–2) for all of them */
  onTransformAll(k: "pos" | "rot" | "scl", axis: number, value: number, live?: boolean): void;
  /** Escape in a Transform field: the objects back where they were before the typing */
  onTransformCancel?(): void; onConfig(key: string, value: unknown, live?: boolean): void;
  onMaterial(name: string, live: boolean): void; onLight(live: boolean): void;
  /** the toon look (layout.render.toon: ambient, tone groups), made when `create` and absent; the tone groups the
   * materials name (materials.json `tone`) or the look has, each with how many materials are in it; an edit applied live */
  toonLook?(create: boolean): { ambient?: Record<string, unknown>; tones?: Record<string, Record<string, unknown>> } | null;
  toneGroups?(): [string, number][]; onToon?(live: boolean): void;
  /** the fog (layout.render.fog, scene/fog.ts): the object (made when `create`), and a change to it */
  fog?(create: boolean): Record<string, unknown> | null; onFog?(live: boolean): void;
  /** Unity's Navigation bake settings (layout.render.nav): the walkers' Agent Radius, Agent Height, Step Height */
  navSettings?(): { radius: number; height: number; step: number }; onNav?(v: { radius?: number; height?: number; step?: number }, live: boolean): void;
  /** the post-processing (Unity's Volume: Bloom, Color Adjustments, Vignette) as flat fields, and a change to them */
  post?(): Record<string, unknown>; onPost?(v: Record<string, unknown>, live: boolean): void;
  /** Unity's Lighting window's Lightmapping Settings (scene/lightmap.ts) and its Generate Lighting row (the editor's own) */
  lightmapping?(): Record<string, unknown>; onLightmapping?(v: Record<string, unknown>, live: boolean): void; bakeBox?: HTMLElement;
  /** Unity's own ambient colours (layout.render.ambient: sky, equator, ground), a new Gradient's start */
  unityAmbient?(): { sky: number[]; equator: number[]; ground: number[] } | undefined;
  /** a new fog's Start, End and Color for this scene (around the game camera's distance; the background's colour) */
  fogDefaults?(): { start: number; end: number; color: number[] };
  /** the scene's wind (layout.render.wind, its defaults filled in) and its edits (live: a slider still moving) */
  wind: Record<string, unknown>; onWind(live: boolean): void;
  /** Unity's URP Additional Lights: its Per Object Limit (a fresh box each time; `onLights` writes it back) */
  lights?(): Record<string, unknown>; onLights?(v: Record<string, unknown>, live: boolean): void;
  /** Unity's Color Space (Project Settings › Player; layout.render.colorSpace): a fresh box each time, `onColorSpace` writes it */
  colorSpace?(): Record<string, unknown>; onColorSpace?(v: Record<string, unknown>, live: boolean): void;
  onUndo(): void; onRedo(): void; onSave(): void; onPlay(): void; onFrame(): void;
  /** Unity's Lock View to Selected (Shift+F) and whether it is on */
  onLockView?(): void; viewLocked?(): boolean;
  /** Help: the ⌘K search, the Shortcuts table, the Quick tour (help.ts); Select Children (an object's whole subtree) */
  onSearch?(): void; onShortcuts?(): void; onTour?(): void; onSelectChildren?(path: string): void;
  /** Unity's Find References In Scene: what names the object or something under it (`holder` the object holding it; null:
   * a camera move, a UI element) */
  references?(path: string): { holder: string | null; what: string }[];
  onDuplicate(): void; onDelete(): void; onUndoSave(): void; onToggleView(): void;
  /** Unity's 2D mode of the Scene view: on now, and the switch */
  is2D?(): boolean; on2D?(): void;
  /** Unity's Scene Camera settings (the camera button of the Scene view's bar); `null` puts them back as they start */
  sceneCamera?(): SceneCameraSettings; onSceneCamera?(p: Partial<SceneCameraSettings> | null): void;
  /** Move to FX Pool: the selected FX objects into the scene's FX Pool (made when there is none) */
  onMoveToPool?(): void;
  /** Replace with Prefab…: the selected objects made instances of a prefab where they stand (editor.ts) */
  onReplaceWithPrefab?(): void;
  /** the hierarchy's "prefab" tag clicked: that prefab shown in the Project panel's Prefabs folder */
  onShowPrefab?(id: string): void;
  /** Duplicate Array: the selection copied into a grid (columns × rows, spacing) */
  onDuplicateArray?(): void;
  /** Unity's Rename: true when it was renamed (it saves at once); why an object keeps its name, or null when it may change */
  onRename(path: string, name: string): Promise<boolean>; keepsName(path: string): string | null;
  /** a row dragged onto another (into it, before or after it) or onto the empty space under the rows (the top level) */
  onMove(path: string | string[], target: string | null, where: "into" | "before" | "after" | "root"): Promise<boolean>;
  /** a mesh dragged from the Project panel dropped on a hierarchy row (under it) or under the rows (the top level) */
  /** an asset dropped on the hierarchy: under a row, or (a prefab) before or after it, or at the top level */
  onAssetDrop(under: string | null, where?: "into" | "before" | "after" | "root"): void;
  /** Unity's GameObject › 3D Object (the kit's built-in meshes) */
  onCreatePrimitive(kind: string, under: string | null): void;
  /** GameObject › 3D Object › Text - TextMeshPro */
  onCreateText?(under: string | null): void;
  /** GameObject › UI › Image / Text / Button / Panel: an element on the screen UI's Canvas */
  onCreateUi?(kind: "image" | "text" | "button" | "panel" | "hand" | "slider" | "toggle" | "scroll" | "input" | "dropdown" | "rawimage"): void;
  /** Unity's GameObject › 2D Object › Sprite: a sprite of the built-in Square, at the view's centre or under a row */
  onCreateSprite(under: string | null, mask?: boolean): void;
  /** GameObject › Light › Point Light / Spot Light: an object with a Light component */
  onCreateLight?(kind: "point" | "spot"): void;
  /** colliders whose path names no object (an export that left out their empty GameObject): how many, and made objects */
  colliderOrphans?(): number; onMakeColliderObjects?(): void;
  /** the scene's Sorting Layers (a Particle System's Renderer picks one) */
  sortingLayers?(): string[];
  /** a character's rig (Unity's Avatar and Rig Builder): its skeleton read as a humanoid (the parts found of Unity's 15
   * required), the IK its saved rig gives (null: no rig, IK by its bones' names); a rig set up, FK only, or removed */
  /** the selected object's Transform fields tinted as Unity's while the Animation window is open: "anim" (blue) a value
   * its clip keys, "edit" (yellow) one changed from the clip (or by Adjust); null: no tint */
  fieldTint?(): Record<"pos" | "rot" | "scl", ("anim" | "rec" | "edit" | null)[]> | null;
  rigInfo?(path: string): { rig: string; humanoid: boolean; found: number; of: number; missing: string[]; ik: string[] | null; tpose?: boolean } | null;
  onRig?(path: string, mode: "ikfk" | "fk" | "remove"): void;
  /** Configure Avatar: each part's bone (as set now, as the names read, set by hand), the character's bones */
  avatarInfo?(path: string): { rig: string; roles: { role: string; required: boolean; bone: string | null; auto: string | null; byHand: boolean }[]; bones: { name: string; depth: number }[] } | null;
  onAvatar?(path: string, roles: Record<string, string | null>): Promise<boolean>;
  selectBoneNamed?(path: string, name: string): void;
  /** Stand Pose (the arms down) or Make Stand Clip (that pose kept as a clip, the Animator's default when it has none) */
  onPose?(path: string, what: "stand" | "clip"): void;
  /** Stand Pose's arms: their angle out from the body (degrees) */
  armsOut?(): number; setArmsOut?(deg: number): void;
  /** the animation preview: the clips that fit the object (nodes of the clip found under it), Play / Stop / seek */
  animClips(path: string): { name: string; matched: number; of: number; seconds: number }[];
  /** a character's start clip (layout `clip`): null for an object without a rig */
  /** a character's start clip; `animator`: an Animator plays it instead (its controller and default state) */
  startClip(path: string): { clips: string[]; value: string | null; animator?: { controller: string; default: string | null } | null } | null; onStartClip(path: string, clip: string | null): void;
  onAnimPlay(name: string, loop: boolean, speed: number): void; onAnimStop(): void;
  animState(): { name: string; path: string; t: number; length: number; playing: boolean } | null; onAnimSeek(seconds: number): void;
  /** prefabs (Unity's, no overrides): what the row is and what can be done with it */
  prefabInfo(path: string): { id: string | null; editing: string | null; instances: number; createWhy: string | null; variant: string | null; pinnedFrom?: string | null };
  /** an instance kept on an older copy of a prefab put back on it (the whole selection's instances of that copy) */
  onUpdatePrefab?(path: string): void;
  /** Unity's Create Prefab Variant: a new prefab made from this instance's prefab, this instance's overrides its changes */
  onCreateVariant(path: string): void;
  /** Unity's overrides: an object inside an instance selected for itself; whether a row (a part, or an instance: any of
   * its parts) holds overrides; the Revert / Apply to Prefab items for it */
  onSelectPart(path: string): void; isOverridden(path: string): boolean;
  /** Unity's Animation window: open or close it, and whether it is open */
  onAnimWindow(): void; animWindowOn(): boolean;
  /** the menu bar's items the toolbar and the panels do not hold: Import…, Save Scene As…, new folder and material
   * (the Project panel's), Select All */
  menuExtra?: { importAssets(): void; openLibrary(): void; saveSceneAs(): void; newFolder(): void; newMaterial(): void; selectAll(): void;
    /** Assets › Convert Standard Materials to Toony Colors, and how many Standard ones the project has */
    standardToToon?(): void; standardCount?(): number };
  /** Unity's Animator window: the selected object's controller as a graph */
  onAnimatorWindow(): void; animatorWindowOn(): boolean;
  /** the Live Inspector (Animancer's): the object's clips, their weights, a click plays one */
  onLiveWindow(): void; liveWindowOn(): boolean;
  /** the Scene Assets window: the assets the scene uses, each with Replace Asset… */
  onSceneAssets(): void; sceneAssetsOn(): boolean;
  /** the Undo History window */
  onUndoHistory(): void; undoHistoryOn(): boolean;
  /** Window › Audio Mixer */
  onMixer?(): void; mixerOn?(): boolean;
  /** Window › Localization */
  onLocale?(): void; localeOn?(): boolean;
  /** Window › Shader Graph (graphwindow.ts) */
  onShaderGraph?(): void; shaderGraphOn?(): boolean;
  /** Edit › Preferences… */
  onPrefs?(): void;
  /** Unity's Sprite Editor window (spriteeditor.ts) */
  onSpriteEditor?(): void; spriteEditorOn?(): boolean;
  onInspector(): void; inspectorOn(): boolean;
  /** Window › Brush: the Brush window (brush.ts) shown or closed */
  onBrush(): void; brushOn(): boolean;
  /** Window › Timeline: the Timeline window (timelinewindow.ts) shown or closed */
  onTimeline(): void; timelineOn(): boolean;
  /** Window › Layout: the layouts (ready and saved), one put back, the one now kept under a name, a saved one deleted */
  layouts(): { name: string; builtIn: boolean }[]; onLayout(name: string): void; onSaveLayout(): void; onDeleteLayout(name: string): void;
  /** Basic ⇄ Advanced (basic.ts): Basic is the view and the scene's assets, for the people who are not developers */
  editMode?(): "basic" | "advanced"; onEditMode?(): void;
  /** Replace Asset… on an object (the Asset Library: a model, a material or a texture), and why it cannot be */
  onReplaceAsset(path: string): void;
  /** the Project panel's Models opened to pick what the selection should draw (right-click a mesh › Put on the Selection) */
  onReplaceModel?(path: string): void; replaceAssetWhy(path: string): string | null;
  overrideMenu(path: string): { label: string; run: () => void; off: string | null }[];
  /** Unity's Overrides dropdown: what this instance changes on its prefab, object by object, the prefab's value beside
   * its own; each row's Revert and Apply are overrideMenu(row.path) */
  overridesList?(path: string): { path: string; name: string; items: { key: string; label: string; was: string; now: string }[] }[];
  onCreatePrefab(): void; onUnpackPrefab(path: string): void; onOpenPrefab(path: string): void;
  onApplyPrefab(): void; onCancelPrefab(): void; onSelectInstances(path: string): void;
  /** Unity's Create Empty (under a row, or at the top level: null) and Create Empty Parent (the selection grouped) */
  onCreateEmpty(under: string | null): void; onCreateEmptyParent(): void;
  /** Unity's Copy / Paste of objects: how many are copied; paste beside the row (or under it), or at the top level (null) */
  onCopy(): void; canPaste(): number; onPaste(at: string | null, asChild: boolean): void;
  /** Cut (⌘X, Unity's): the chosen UI elements copied and taken off; scene objects marked, moved where Paste puts them */
  onCut?(): void;
  /** a scene object cut and waiting for its Paste (its row drawn faint) */
  isCut?(path: string): boolean;
  /** what Paste holds is UI elements (pasted on the Canvas, no file written) */
  uiClip?(): boolean;
  /** where a new FX object goes from under the rows: the project's first root (Map in the starter) */
  firstRoot?: string | null;
  /** the Game view's screen shapes (value, label) and a pick from them */
  gameShapes: [string, string][]; onGameShape(shape: string): void;
  /** Unity's Draw Mode (drawmode.ts): the Scene view's Shaded / Wireframe / Shaded Wireframe */
  drawModes: [string, string][]; drawMode(): string; onDrawMode(mode: string): void;
  /** the Scene view's Lighting toggle and Effects (drawmode.ts) */
  sceneLighting(): boolean; onSceneLighting(on: boolean): void;
  sceneEffects(): { fog: boolean; particles: boolean }; onSceneEffects(e: { fog: boolean; particles: boolean }): void;
  /** the Scene view's saved views (bookmarks, slots 1 … 5): what each holds, saving the view now to one, going to one */
  views?: { list(): ({ label: string } | null)[]; save(slot: number): void; go(slot: number): void; clear(slot: number): void };
  /** the Bones menu: a character's skeleton as joints, Unity's bone shapes, or off */
  boneStyles: [string, string][]; boneStyle(): string; onBoneStyle(style: string): void;
  onActive(on: boolean): void; onPreview(path: string, inside?: boolean): void;
  /** Unity's Static box (Contribute GI: lit by the baked lightmap, casts the baked shadows; scene/lightmap.ts) */
  onStatic?(on: boolean): void; isPreviewed(path: string): boolean;
  /** how many inactive objects are under an object (Show Inactive Inside: its menu item says it) */
  inactiveInside?(path: string): number;
  /** the Inspector's Tag (Unity's): the tags in use and the usual ones; one put on the selected objects (null: Untagged) */
  tags(): string[]; onTag(tag: string | null): void;
  /** Unity's Layer select: the selection's objects put on a layer (their children asked about, as Unity does) */
  onObjectLayer?(n: number): void;
  /** Unity's scene visibility (the eye) and pickability (the hand), the edit view only: "self" for the row itself,
   * "parent" when a row above it holds it */
  viewHidden(path: string): "self" | "parent" | null; onToggleViewHidden(path: string): void;
  pickLocked(path: string): "self" | "parent" | null; onTogglePickLock(path: string): void;
  /** the Scene view's grid */
  gridOn(): boolean; onToggleGrid(): void;
  /** Unity's Stats overlay (stats.ts) */
  statsOn(): boolean; onToggleStats(): void; onStatsChange?(f: (on: boolean) => void): void;
  /** Isolate (Unity's Shift+H): the Scene view shows only the selection and what is under it */
  isolateOn?(): boolean; onIsolate?(): void;
  /** Unity's Layers menu: the layers in use or named, each shown in the Scene view or hidden, pickable or locked */
  layers?(): { n: number; name: string; count: number; hidden: boolean; locked: boolean }[];
  onLayerShown?(n: number | "all" | "none", on: boolean): void; onLayerLocked?(n: number, on: boolean): void;
  /** Unity's Move To View, Align With View, Align View to Selected */
  onMoveToView(): void; onMoveToGround(): void; onAlignWithView(): void; onAlignViewToSelected(): void;
  /** Align & Distribute: the selection lined up on the active object along an axis (its min, centre or max), or spread
   * evenly between the two outermost (centres, or equal gaps) */
  onAlign?(axis: 0 | 1 | 2, edge: "min" | "center" | "max"): void; onDistribute?(axis: 0 | 1 | 2, gaps: boolean): void;
  /** `form`: the kit's data format the fields are in (effects.json's bursts and camera moves), for readable names */
  /** the camera moves (effects.json), under the Main Camera: Play one, a field changed */
  effects: { name: string; kind: "move"; note: string; fields?: Record<string, unknown>; form?: "move" }[]; onEffect(i: number): boolean | null; onEffectEdit(i: number, live: boolean): void;
  /** an FX object's particles (the layout node's own, edited in place), or null; Play / Start / Stop it (true: a loop
   * running, false: stopped, null: a one-shot played); a field changed; a new FX object */
  fxFields(path: string): Record<string, unknown> | null; fxRunning(path: string): boolean; onFxPlay(path: string): boolean | null;
  /** how many of its particles are alive now, its clock (s), and how fast they age (1: a lifetime in seconds) */
  fxStats(path: string): { alive: number; time: number; ageRate: number };
  /** the FX objects under one (their paths from it, for Sub Emitters) and the scene's mesh names (mesh particles) */
  fxChildren(path: string): string[]; meshNames(): string[]; nodePaths(): string[]; colliderPaths(): string[];
  /** several FX objects selected: the key paths whose values differ from this one's in any of the others */
  fxMixed(path: string): Set<string>;
  /** a new FX object: under the row right-clicked, or (null) under the project's first root */
  onFxEdit(path: string, live: boolean): void; onNewFx(under: string | null): void;
  /** effects.json's effects not yet FX objects (fired by the code at a point), and making them FX objects */
  strayEffects(): string[]; onMakeFx(): void;
  shots: { name: string; color: string }[]; onCameraSize(): void; onToggleShots(): void;
  /** the project's textures (name → URL): the Material tab's texture slots pick from them */
  textures?: Record<string, string>;
  /** the images a Sprite field picks from: the textures and the UI images (assets/ui) */
  spriteUrls?: Record<string, string>;
  /** open notes on a layout path (a badge on its hierarchy row) */
  noteBadge?(path: string): number;
  /** an object's component types, its prefab's included (the hierarchy's "t:" search, Unity's) */
  componentTypes?(path: string): string[];
  /** more inspector tabs (label, content), after Config */
  extraTabs?: [string, HTMLElement][];
  /** the config keys that size the game camera, with their labels (Unity's camera Size is the half height) */
  cameraKeys: [string, string][];
  /** optional: Config panel headings, each before the key it names; and hover hints (meaning, unit) per key */
  configSections?: [string, string][]; configHints?: Record<string, string>;
  /** optional: Config labels (default: the key made readable, "moveSpeed" → "Move Speed") and slider ranges per number key */
  configLabels?: Record<string, string>; configRanges?: Record<string, [number, number]>;
  /** optional, from the config's spec (editor/configspec.ts): slider steps per key, and the keys' display order (the
   * config's other keys after them) */
  configSteps?: Record<string, number>; configOrder?: string[];
}
/** a zone of the selected object as the Collider section shows it (Unity's Box / Sphere Collider) and its edits */
export interface ColliderView {
  title: string; does: string; layer: number; layers: [number, string][]; trigger: boolean;
  center: number[]; size: number[] | null; radius?: number;
  /** `live`: while typed or dragged (shown at once, no undo step); the last call without it is the one undo step */
  onLayer(layer: number): void; onCenter(v: number[], live?: boolean): void; onSize(v: number[], live?: boolean): void;
  /** a sphere's radius; Remove Component (null: why not now); Unity's Edit Collider (its handles in the view) on or off */
  onRadius(r: number, live?: boolean): void; onRemove(): void; removeWhy: string | null; editing: boolean; onEdit(): void;
  /** a Mesh Collider (its object's meshes its shape: no Center or Size, no handles) and its Convex */
  mesh?: boolean; convex?: boolean; onConvex?(v: boolean): void;
  /** a Capsule Collider's Height and Direction (0 X, 1 Y, 2 Z) */
  height?: number; direction?: number; onHeight?(h: number, live?: boolean): void; onDirection?(d: number): void;
  /** its Physic Material (Unity's Material field: "" none), the scene's to pick from, the picked one's numbers (null: none;
   * `matMissing`: named, not in the scene), a pick, a new one, a number changed */
  material: string; materials: string[]; matValues: PhysMat | null; matMissing: boolean;
  onMaterial(name: string): void; onNewMaterial(): void; onMatField(key: keyof PhysMat, v: number | string, live?: boolean): void;
}
/** Unity's Mesh Renderer for the selected object with a mesh: its mesh, its materials (Element i for sub-mesh i; a mesh of
 * one sub-mesh draws with the first), the project's materials to pick from; `override`: a prefab part's (the pick is this instance's own) */
export interface RendererView {
  mesh: string; mats: string[]; options: string[]; override: boolean; overridden: boolean; why: string | null;
  /** a material put in Element `element` (0 when omitted): sub-mesh `element`'s */
  onSet(name: string, element?: number): void; onOpen(name: string): void;
  /** its mesh's sub-meshes (a model's material slots): one Element row each */
  subMeshes?: number;
  /** Unity's object field: a click on the material's name shows it in the Project panel */
  onPing(name: string): void;
  /** Unity's Mesh Filter field: a click on the mesh's name shows it in the Project panel (its model's folder); ▾ picks
   * another (the Object Picker: the project's meshes with their pictures), as a mesh dropped from the Project panel does;
   * `meshWhy`: why another cannot be put on (null: it can) */
  meshWhy: string | null; onPingMesh(): void; onPickMesh(): void; onDropMesh(a: { name: string; family?: string }): void;
  /** a ProBuilder shape (scene/shapes.ts): its numbers, each change made at once (one undo step) */
  /** Unity's Lightmapping section, for a Static object: Scale In Lightmap (a change is one undo step) and what the last bake
   * gave it ("61 × 61 px, 2.4 texels/unit", "not baked yet") */
  lightmap?: { scale: number; why: string | null; baked: string; onScale(v: number): void };
  /** Unity's Mesh Renderer › Lighting › Cast Shadows, On or Off (a change is one undo step; `why`: why it cannot change) */
  cast?: { on: boolean; why: string | null; onSet(on: boolean): void };
  shape?: { label: string; about: string; why: string | null; params: { key: string; label: string; min: number; max: number; step: number; value: number; hint: string; int?: boolean }[]; onSet(key: string, value: number, live?: boolean): void };
}
/** Unity's Animator for the selected object: its Animator Controller (assets/animations/<controller>.controller), the
 * clips it holds (its states) and the default one, played from the game's start */
export interface AnimatorView {
  controller: string; missing: boolean;
  /** every controller in assets/animations: another one picked for this object */
  controllers: string[]; onPick(name: string): void;
  /** each state: its clip's length, the default, missing (no clip of that name), a model's (its glb's) clip */
  states: { name: string; seconds: number; isDefault: boolean; missing: boolean; model?: boolean; blend?: boolean }[];
  why: string | null;
  /** the controller's file shown in the Project panel */
  onPing(): void;
  /** the Animation window on that clip (none: the controller's default) */
  onOpen(state?: string): void;
  /** the Animator window (the controller's graph, parameters, transitions) */
  onGraph(): void;
  onDefault(state: string | null): void;
  onRemove(): void;
  /** Unity's Animator Override Controller (the controller picked is one): the controller it is of, and each of that one's
   * clips (Original) with the clip played in its place (Override; null: the original plays) */
  override?: { base: string; missing: boolean; onPingBase(): void;
    rows: { original: string; clip: string | null; seconds: number | null; missing: boolean }[];
    /** the clips that can go in a row: assets/animations', then the object's model's */
    clips: string[]; onSet(original: string, clip: string | null): void };
  /** a new Override Controller of this object's controller, played by this object (Unity's Create › Animator Override
   * Controller, then dragged on the Animator) */
  onMakeOverride?(): void;
}
/** Unity's Audio Source on the selected object (layout `audio`, fx/audiosource.ts): its values edited in place */
export interface AudioView {
  /** the layout's own object: clip, volume, pitch, loop, playOnAwake */
  def: Record<string, unknown>;
  /** the project's sounds (assets/audio) by name; `missing`: the clip names none of them */
  clips: string[]; missing: boolean;
  pitchRange: [number, number];
  why: string | null;
  /** the preview in the editor plays now */
  previewing: boolean;
  /** the Audio Mixer's groups (its Output picks one; none: the Master) */
  groups?: string[];
  /** a value changed in place (`live`: a slider being dragged: heard in the preview, recorded when let go) */
  onChanged(live: boolean): void;
  onClip(name: string): void;
  onPreview(): void;
  /** Unity's ping: the clip's file shown in the Project panel */
  onPing(): void;
  onRemove(): void;
}
/** Animancer's layers on the selected object (layout `animLayers`, KeyClips.addLayer): made for the game's code to play
 * clips on, each with its weight, blending and Avatar Mask, no Animator state machine needed */
export interface CodeLayersView {
  /** the layout's own list, edited in place (`onChanged` after each change) */
  layers: { name: string; weight?: number; blending?: "override" | "additive"; mask?: { parts?: string[]; include: string[] } }[];
  /** an Avatar Mask's choices: a humanoid's body parts (each its nodes), else every node under the object */
  choices: { parts: { id: string; label: string; include: string[] }[] | null; nodes: { rel: string; depth: number }[] };
  /** the object's path and a clip of it, for the code line shown */
  path: string; clip: string;
  /** the names its controller's layers take already (a code layer cannot have one of them) */
  taken: string[];
  why: string | null;
  /** after an edit (`live`: a slider being dragged, recorded when let go) */
  onChanged(what: string, live?: boolean): void;
}
/** the gameplay components on the selected object (D-177, layout `components`): each drawn from its spec, edited in place */
export interface ComponentsView {
  /** each component: `mixed` the fields whose values differ between the selected objects (taken out once set), `over`
   * the fields a prefab's instance sets its own way (Unity's blue), `from` whose it is ("the prefab X", "this instance"),
   * `removeWhy` why Remove Component cannot, `menu` its ⋮ */
  list: { spec: ComponentSpec; def: Record<string, unknown>; mixed?: string[]; over?: string[]; from?: string; removeWhy?: string | null; menu?: () => { label: string; run(): void; off: string | null }[];
    /** what looks wrong in its data (componentchecks.ts): a line each, shown at the top of its card */
    problems?: string[];
    /** the values the game uses for the fields its data leaves out (shown in their place) */
    defaults?: Record<string, unknown> | null;
    /** the fields one of the object's own sprites draws now (FieldSpec.ownSprite: a pad's Icon): that sprite and its image */
    own?: Record<string, { path: string; image: string }> }[];
  /** the object's path (the code line), how many objects are selected, and the scene's paths (a node field's choices) */
  path: string; many?: number; nodes: string[];
  /** every object's path (`nodes` is the first 400, a field's suggestions): Unity's Select Object window lists them all */
  allNodes?(): string[];
  /** the characters' bones (a field that takes them: a Constraint's sources) and whether a path is one */
  bones?: string[]; isBone?(path: string): boolean;
  /** the project's UI images and fonts (a sprite or font field's choices) */
  sprites: string[]; fonts: string[];
  /** the scene's Sorting Layers (a Sorting Group's menu) */
  sortingLayers?: string[];
  /** the scene's Layers by number and name (a Culling Mask's menu: Unity's built-in ones and the game's layerNames) */
  layers?: [number, string][];
  /** a When → Do list's choices by source: zones, pads, timelines, moves, fx, sounds, clips, signals, nodes */
  choices: Record<string, string[]>;
  why: string | null;
  /** after an edit of the i-th (`live`: a value being dragged or typed: recorded when let go) */
  onChanged(i: number, what: string, live?: boolean): void;
  /** a value typed live and then left empty or invalid: every selected object put back as it was before the typing, each
   * its own value (the second review of 2026-12-03: the typed value was committed to all of them) */
  onRevert?(): void;
  onRemove(i: number): void;
  /** the section drawn again (a list's row added or taken out) */
  onRedraw?(): void;
  /** a field's choices by its kind for the object at `path`: "fx" effects and FX objects, "clip" its own clips, "param"
   * Animator parameters (its own first), "kind" the item kinds the scene names, "material" the layout's materials,
   * "set" the "Component.field" names of the components on `path` */
  pick?(kind: string, path: string): string[];
  /** a path is an object of the scene (a row dragged from the hierarchy onto a field) */
  isNode?(path: string): boolean;
  /** + New point on a route field (`path`): an empty object made under this one, a step past the route's last point (or
   * at this object), named after the field ("Way in 3"), added to the end of the field's list and selected to be moved */
  onNewPoint?(type: string, key: string, label: string, after: string | null): void;
  /** ▶ beside an FX, clip or sound field: shown in the edit view now (the FX at the object, the clip on it, the sound) */
  previewField?(kind: "fx" | "clip" | "sound", value: string, path: string): void;
  /** ▶ on a When → Do rule: its actions in the edit view, each at its time (what needs the game is named, not done) */
  previewRule?(rule: { on: string; do: { do: string; target?: string; value?: string | number | boolean; name?: string; after?: number }[] }): void;
}
/** Unity's Add Component menu for the selected object: each item and why it cannot be added now (null: it can) */
export interface ComponentAdd { items: { label: string; why: string | null; run(): void }[] }
export interface Panels {
  /** the right panel's place where a window docks beside the Inspector (floatwin.ts dockHub) */
  rightDock: DockApi;
  /** the active object (its node) and the whole selection it belongs to */
  showSelection(pn: PlacedNode | null, t: TransformNode | null, all: PlacedNode[]): void;
  /** the selection's zones (none: the section hides) */
  showColliders(list: ColliderView[], add?: ComponentAdd | null): void;
  /** the Mesh Renderer section (null: the selection has no mesh, or is several objects) */
  showRenderer(v: RendererView | null): void;
  /** Unity's Sprite Renderer of the selected sprite(s): its image, its Order in Layer (null: they differ); null hides it */
  showSprite(v: SpriteView | null): void;
  showText(v: TextView | null): void;
  /** the screen UI's Canvas (uicanvas.ts): its section under the Hierarchy and its Inspector block */
  mountCanvas(list: HTMLElement, inspector: HTMLElement): void;
  /** a right-click menu at a point (the Canvas rows'): "-" a line between groups */
  popMenu(items: { label: string; key?: string; run?: () => void; off?: string | null }[], x: number, y: number): void;
  /** a screen UI element chosen: the Inspector shows its block, not "Nothing selected" */
  setUiChosen(on: boolean): void;
  showSpriteMask(v: SpriteMaskView | null): void;
  /** the World Grid section: a floor selected (its materials that take a grid; `others` the ones that do not), else null */
  showGrid(v: { materials: { name: string; def: Record<string, unknown>; users: number }[]; others: string[] } | null): void;
  /** the Animator section (null: no Animator on the selection, or several objects) */
  showAnimator(v: AnimatorView | null): void;
  /** the Audio Source section (null: none on the selection, or several objects) */
  showAudio(v: AudioView | null): void;
  /** the gameplay components' sections (none: hidden) */
  showComponents(v: ComponentsView | null): void;
  /** the Animation Layers section (Animancer's: layers for the code, null: none on the selection, or several objects) */
  showCodeLayers(v: CodeLayersView | null): void;
  /** the selection's materials (definition objects from materials.json, edited in place) */
  /** `objects`: how many objects are selected (several: a form for all their materials of one kind first, Unity's
   * multi-object editing); `owner`: the one object's name, when one is */
  showMaterials(list: { name: string; def: Record<string, unknown>; users: number }[], o?: { objects?: number; owner?: string }): void;
  /** the inspector tab of that name in front (Transform, Material, Lighting, Config…) */
  showTab(name: string): void;
  setMode(m: Mode, local: boolean, snap: boolean, center: boolean): void;
  setView(game: boolean): void;
  /** Prefab Mode: the prefab open for editing (null: none) and how many instances follow an Apply */
  setPrefabMode(id: string | null, instances: number, keptBack?: number): void;
  /** the Isolate button follows ⇧H and whatever else turns isolation on or off */
  setIsolate(on: boolean): void;
  /** the Game view's screen shape (the menu beside the view switch, shown in the Game view) */
  setGameShape(shape: string): void;
  /** the selection's saved default active state (null: not editable) and a warning when the game drives it */
  /** `mixed`: the selected objects differ (the box shows a dash) */
  showActive(active: boolean | null, warn: string, mixed?: boolean): void;
  /** the Tag and Layer row: the selection's tag (mixed: several), its layer, why the tag cannot change (null: it can) */
  showTag(tag: string | null | undefined, layer: number | null, mixed: boolean, off: string | null, layerMixed?: boolean): void;
  /** the Static box for the selection (null: none shown), mixed, why it cannot change */
  showStatic(on: boolean | null, mixed: boolean, off: string | null): void;
  refreshTree(): void;
  /** F2 (or a double-click on its row): the object's name in the hierarchy becomes a field (Enter or a click away renames, Esc keeps the name) */
  startRename(path: string): void;
  showCamera(on: boolean): void;
  showNote(text: string): void;
  refreshLight(): void;
  /** the config values changed under the form (an undo): show them again */
  refreshConfig(): void;
  /** an effect's numbers changed under its form (an undo): show them again */
  refreshEffect(i: number): void;
  /** the selected FX object's particles changed (an undo): its form again */
  refreshFx(): void;
  refresh(): void;
  status(text: string): void;
  /** what is waiting for Save, every kind at once ("Not saved: 2 objects · material M_A · config"), or that all is saved */
  setPending(text: string, saved: boolean): void;
  /** the menu bar's commands, each with its menu path ("Edit › Undo"), key and why it is off now (the ⌘K search) */
  commands(): { path: string; key: string; off: string | null; run(): void }[];
  /** the keyboard shortcuts, shown on hover at the right of the status bar */
  setHelp(text: string): void;
  /** the Pause toggle changed from a key (playbar.ts) */
  refreshPlay(): void;
  /** the agent is working (D-097), or another editor page took over (Q-E-9, `label` "Open in another editor"): every
   * button that writes greyed, a badge in the status bar; edits stay possible */
  setLocked(locked: boolean, why: string, label?: string): void;
}

// the layout's sizes as CSS variables on <html>, so the view (editor.ts), the scene gizmo and the compare overlay follow
// them: --ed-top is the toolbar's real height (it wraps on a narrow window), --ed-left / --ed-right the panels' widths
// (dragged at their inner edge, kept per browser)
const CSS = `
:root { --ed-top: 34px; --ed-left: 270px; --ed-right: 300px; --ed-vbar: 30px; }
.ed { position: fixed; z-index: 10; font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; background: rgba(22, 26, 30, .92); }
.ed button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 3px 8px; cursor: pointer; }
.ed button.on { background: #b07d10; border-color: #d39a1c; color: #111; }
.ed input { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 4px; width: 100%; box-sizing: border-box; }
.ed-bar { top: 0; left: 0; right: 0; min-height: 34px; box-sizing: border-box; display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: center; padding: 4px 8px; border-bottom: 1px solid #3d464f; }
.ed-bar button, .ed-bar .title { white-space: nowrap; }
/* the Scene view's own bar (Unity's): its camera, draw mode and bones, the handle's Pivot / Local and snap, its overlays;
   the toolbar above keeps the scene, Play and Save (the rest is in the menus and their keys) */
.ed-viewbar { top: var(--ed-top); left: var(--ed-left); right: var(--ed-right); min-height: 0; height: var(--ed-vbar); flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; padding: 2px 8px; z-index: 11; background: rgba(28, 33, 38, .96); }
.ed-viewbar::-webkit-scrollbar { display: none; }
.ed-viewbar .group { flex: none; }
.ed-viewbar .group + .group { padding-left: 6px; }
.ed-off { display: none !important; }
.ed-bar button.dirty { border-color: #d39a1c; color: #f0c65a; }
.ed-bar .sep { width: 1px; height: 20px; background: #3d464f; margin: 0 4px; }
.ed-bar .title { font-weight: 600; margin-right: 6px; color: #f0c65a; }
.ed-bar .title.brand { display: inline-flex; align-items: center; gap: 5px; color: #e8ecef; font-weight: 800; font-size: 13px; letter-spacing: -.2px; }
.ed-bar .title.brand svg { flex: none; }
.ed-bar .ed-prefab { display: flex; align-items: center; gap: 6px; padding: 2px 6px; border: 1px solid #d39a1c; border-radius: 4px; background: #332a12; color: #f0c65a; }
.ed-bar .ed-prefab b { color: #fff; }
.ed-bar .ed-prefab .what { color: #c9a24a; font-size: 11px; }
.ed-bar .group { display: flex; gap: 6px; align-items: center; }
.ed-bar .group + .group { padding-left: 6px; border-left: 1px solid #3d464f; }
.ed-bar .play, .ed-bar .save { margin-left: auto; }
.ed-bar .group.play { border-left: 0; }
.ed-menubar { flex-basis: 100%; display: flex; gap: 1px; margin: -2px -4px 1px; padding-bottom: 3px; border-bottom: 1px solid #2c333a; }
.ed-menubar > button { background: none; border: 0; border-radius: 3px; padding: 2px 9px; color: #d6dde3; }
.ed-menubar > button:hover, .ed-menubar > button.open { background: #2f5d9a; color: #fff; }
.ed-menu .note { padding: 3px 8px; color: #8a96a3; white-space: pre; font-size: 11px; }
.ed-bar select.shape { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 2px 4px; cursor: pointer; }
.ed-left { top: var(--ed-top); left: 0; bottom: 24px; width: var(--ed-left); display: flex; flex-direction: column; border-right: 1px solid #3d464f; }
.ed-left .tree { overflow: auto; flex: 1; padding: 4px 0; user-select: none; } /* no text range on Shift + click */
.ed-row { white-space: nowrap; cursor: pointer; padding: 1px 6px; position: relative; }
.ed-row .vg { position: absolute; left: 4px; top: 0; bottom: 0; display: flex; gap: 2px; align-items: center; }
.ed-row .vis { display: inline-flex; width: 13px; height: 13px; color: #8a96a3; opacity: 0; cursor: pointer; }
.ed-row .vis svg { width: 13px; height: 13px; } .ed-row:hover .vis, .ed-row.sel .vis { opacity: .55; } .ed-row .vis:hover { opacity: 1 !important; color: #e8ecef; }
.ed-row .vis.on { opacity: 1; color: #c9d1d8; } .ed-row .vis.on.parent { opacity: .45; }
.ed-row:hover { background: #2c333a; } .ed-row.sel { background: #5a4510; }
.ed-row .tw { display: inline-block; width: 14px; color: #8a96a3; }
.ed-row .pf { color: #4fb3bd; margin-left: 4px; font-size: 10px; }
.ed-row.bone { color: #9aa5b0; font-style: italic; } .ed-row.bone .bn { color: #6f7b86; margin-right: 3px; font-style: normal; font-size: 10px; }
.ed-row.inst { color: #7fb7ff; } .ed-row.inst:hover { background: #24303d; }
.ed-row.ovr { box-shadow: inset 2px 0 0 #3b8eea; font-weight: 600; } /* Unity's blue bar: an override */
.ed-row .fxi { display: inline-flex; vertical-align: -3px; margin-right: 4px; color: #ffb347; }
.ed-row .fxi svg { width: 14px; height: 14px; }
.ed-row .whose { color: #6f7b86; font-style: normal; margin-left: 2px; }
.ed-row .aui { display: inline-flex; vertical-align: -2px; margin-right: 4px; color: #7fb8e0; }
.ed-row .aui svg { width: 13px; height: 13px; }
.ed-row input.rn { font: inherit; color: inherit; background: #12161a; border: 1px solid #d39a1c; border-radius: 3px; padding: 0 3px; width: calc(100% - 40px); box-sizing: border-box; }
.ed-name { font: inherit; font-weight: 600; color: inherit; background: transparent; border: 1px solid transparent; border-radius: 3px; padding: 1px 3px; margin-left: -4px; width: 100%; box-sizing: border-box; }
.ed-name:hover:not([readonly]), .ed-name:focus { background: #12161a; border-color: #3d464f; } .ed-name[readonly] { cursor: default; color: #8a96a3; background: transparent; border-color: transparent; } /* kept: greyed, as Unity greys a field it will not change */
.ed-row.drop-into { outline: 1px solid #d39a1c; outline-offset: -1px; background: #3a3014; }
.ed-row.drop-before { box-shadow: inset 0 2px 0 #d39a1c; } .ed-row.drop-after { box-shadow: inset 0 -2px 0 #d39a1c; }
.ed-left .tree.drop-root { box-shadow: inset 0 -2px 0 #d39a1c; }
.ed-row .eye { float: right; color: #8a96a3; padding: 0 4px; } .ed-row .eye.on { color: #f0c65a; }
.ed-warn { color: #f0a050; font-size: 11px; margin: 4px 0; }
.ed-right .ed-rtabs { display: none; position: sticky; top: 0; z-index: 3; align-items: stretch; gap: 1px; height: 26px; margin: 0 -8px 6px; padding: 0 8px; background: #161a1e; border-bottom: 1px solid #3d464f; }
.ed-right.rtabs-on .ed-rtabs { display: flex; }
.ed-right .ed-rtabs > span { display: flex; align-items: center; gap: 5px; padding: 0 9px; cursor: pointer; color: #9aa5b0; font-weight: 600; border-bottom: 2px solid transparent; user-select: none; white-space: nowrap; }
.ed-right .ed-rtabs > span:hover { color: #e8ecef; background: #232a31; } .ed-right .ed-rtabs > span.on { color: #f0c65a; border-bottom-color: #f0c65a; }
.ed-right .ed-rtabs .dx { color: #6f7b86; font-weight: 400; padding: 0 2px; border-radius: 2px; } .ed-right .ed-rtabs .dx:hover { color: #e8ecef; background: #3d464f; }
.ed-right .ed-rarea { display: none; }
.ed-right.rwin { overflow: hidden; padding: 0; }
.ed-right.rwin > *:not(.ed-rtabs):not(.ed-rarea) { display: none !important; }
.ed-right.rwin .ed-rtabs { margin: 0; }
.ed-right.rwin .ed-rarea { display: flex; flex-direction: column; position: absolute; top: 27px; left: 0; right: 0; bottom: 0; }
.ed-right .ed-rarea > * { flex: 1; min-height: 0; }
.ed-right.dock-target { box-shadow: inset 0 0 0 2px #4fa3ff; }
.ed-right { top: var(--ed-top); right: 0; bottom: calc(24px + var(--ed-pv, 0px)); width: var(--ed-right); overflow: auto; scrollbar-gutter: stable; border-left: 1px solid #3d464f; padding: 0 8px 8px; box-sizing: border-box; }
.ed-tools { top: calc(var(--ed-top) + var(--ed-vbar) + 8px); left: calc(var(--ed-left) + 8px); display: flex; flex-direction: column; gap: 2px; padding: 3px; border: 1px solid #3d464f; border-radius: 6px; background: rgba(22, 26, 30, .85); }
.ed-tools button { width: 30px; height: 28px; padding: 0; display: flex; align-items: center; justify-content: center; }
.ed-tools button:hover:not(.on) { background: #3a434c; border-color: #56616c; }
.ed-tools .sep { height: 1px; background: #3d464f; margin: 3px 2px; }
.ed-tools svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.ed-menu { display: none; z-index: 14; min-width: 170px; padding: 4px; border: 1px solid #4a545e; border-radius: 5px; background: #1b2025; box-shadow: 0 4px 14px rgba(0, 0, 0, .45); }
.ed-menu button { display: flex; justify-content: space-between; gap: 16px; width: 100%; background: none; border: 0; border-radius: 3px; padding: 4px 8px; text-align: left; }
.ed-menu button:hover:not(:disabled) { background: #2f5d9a; } .ed-menu button:disabled { opacity: .4; cursor: default; }
.ed-menu kbd { color: #8a96a3; font: inherit; }
.ed-menu hr { border: 0; border-top: 1px solid #3d464f; margin: 4px 2px; }
.ed h4.ed-head { display: flex; align-items: center; gap: 6px; }
.ed-tip { display: none; z-index: 13; transform: translateY(-50%); padding: 6px 9px; background: #0e1114; border: 1px solid #4a545e; border-radius: 5px; box-shadow: 0 4px 14px rgba(0, 0, 0, .45); white-space: nowrap; pointer-events: none; }
.ed-tip .head { display: flex; gap: 8px; align-items: center; }
.ed-tip b { color: #f0c65a; }
.ed-tip kbd { font: 11px/1 ui-monospace, monospace; padding: 2px 5px; border: 1px solid #4a545e; border-bottom-width: 2px; border-radius: 3px; color: #e8ecef; }
.ed-tip .what { margin-top: 3px; color: #9aa5b0; font-size: 11px; }
.ed-split { position: fixed; z-index: 12; top: var(--ed-top); bottom: 24px; width: 6px; cursor: col-resize; }
.ed-split:hover, .ed-split.drag { background: rgba(240, 198, 90, .35); }
.ed-right h4 { margin: 10px 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #8a96a3; }
.ed-right h4 .pk-fold { flex: none; display: inline-block; width: 12px; color: #8a96a3; cursor: pointer; user-select: none; font-size: 9px; }
.ed-right h4 .pk-fold::before { content: attr(data-arrow); }
.ed-right h4.pk-foldable { cursor: pointer; } .ed-right .pk-folded { display: none !important; }
.ed-right .path { word-break: break-all; color: #9aa5b0; font-size: 11px; }
.ed-grid { display: grid; grid-template-columns: 54px 1fr 1fr 1fr; gap: 4px; align-items: center; }
.ed-cfg { display: grid; grid-template-columns: 1fr 90px; gap: 4px 6px; align-items: center; }
.ed-cfg > div > select { min-width: 0; max-width: 100%; } /* a choice's long name never widens the Inspector */
.ed-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin: 0 -8px 6px; padding: 8px 8px 6px; position: sticky; top: 0; z-index: 1; background: rgb(22, 26, 30); border-bottom: 1px solid #2c333a; }
.ed-status { left: 0; right: 0; bottom: 0; height: 24px; padding: 0 10px; display: flex; gap: 12px; align-items: center; border-top: 1px solid #3d464f; color: #c9d1d8; }
.ed-status .msg { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ed-status .det { font: inherit; font-size: 11px; color: #9ad0ff; background: none; border: 0; padding: 0 2px; cursor: pointer; text-decoration: underline; }
.ed-status-det { position: fixed; z-index: 30; left: 10px; bottom: 30px; max-width: min(720px, calc(100vw - 20px)); max-height: 40vh; overflow: auto; padding: 8px 10px; background: #1b2025; border: 1px solid #4a545e; border-radius: 6px; box-shadow: 0 8px 24px rgba(0,0,0,.5); font: 12px/1.5 system-ui, sans-serif; color: #e8ecef; }
.ed-status-det .t { white-space: pre-wrap; overflow-wrap: anywhere; margin-bottom: 6px; }
.ed-status-det button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 2px 10px; cursor: pointer; }
.ed-status .pend { flex: none; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #f0a050; }
.ed-status .pend.saved { color: #6fbf73; }
.ed-status .keys { flex: none; color: #8a96a3; cursor: help; text-decoration: underline dotted; }
.ed-status .lock { flex: none; padding: 1px 8px; border-radius: 3px; background: #6b4a12; color: #ffd27a; font-weight: 600; }
.ed-bar button:disabled { opacity: .4; cursor: not-allowed; }
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const DEG = 180 / Math.PI;
const fmt = (v: number) => String(Math.round(v * 1e4) / 1e4);
/** a typed number, or null for an empty or invalid entry (which is not saved: the field shows its value again) */
const num = (s: string) => { const n = Number(s); return s.trim() !== "" && Number.isFinite(n) ? n : null; };
/** a number box applied as it is typed (`apply(n, true)`), one step when let go (`apply(n, false)`); typed then left empty or
 * not a number, the value from before the typing is put back as that step (the final review since 0.5.36: the Config,
 * Camera and Nav boxes kept the last half-typed value, saved by ⌘S with no undo step; the collider's liveNum did it right) */
const liveField = (i: HTMLInputElement, get: () => number, apply: (n: number, live: boolean) => void, ok: (n: number) => boolean = () => true) => {
  let was: number | null = null;
  i.oninput = () => { const n = num(i.value); if (n === null || !ok(n)) return; was ??= get(); apply(n, true); };
  i.onchange = () => {
    const n = num(i.value), back = was; was = null;
    if (n === null || !ok(n)) { if (back !== null) apply(back, false); i.value = String(get()); return; }
    apply(n, false);
  };
};

/** the tool column's icons, after Unity's (24 × 24, stroked in the button's colour) */
const svg = (body: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
export const TOOL_ICONS: Record<Mode, string> = {
  hand: svg(`<path d="M7.5 13V7.2a1.4 1.4 0 0 1 2.8 0V11M10.3 11V5.2a1.4 1.4 0 0 1 2.8 0V11M13.1 11V6.2a1.4 1.4 0 0 1 2.8 0V12M15.9 12V9.2a1.4 1.4 0 0 1 2.8 0v4.8a7 7 0 0 1-7 7h-.6a6 6 0 0 1-4.9-2.5l-2.6-3.7a1.4 1.4 0 0 1 2.2-1.7L7.5 15"/>`),
  move: svg(`<path d="M12 3v18M3 12h18M9.5 5.5 12 3l2.5 2.5M9.5 18.5 12 21l2.5-2.5M5.5 9.5 3 12l2.5 2.5M18.5 9.5 21 12l-2.5 2.5"/>`),
  rotate: svg(`<path d="M19.5 12a7.5 7.5 0 0 1-13 5.1M4.5 12a7.5 7.5 0 0 1 13-5.1M17.8 3.3v3.9h-3.9M6.2 20.7v-3.9h3.9"/>`),
  scale: svg(`<rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><rect x="6.5" y="11.5" width="6" height="6"/><path d="M12.5 11.5l5-5M13.5 6.5h4v4"/>`),
  rect: svg(`<rect x="5" y="5" width="14" height="14" rx="1"/><circle cx="5" cy="5" r="1.6"/><circle cx="19" cy="5" r="1.6"/><circle cx="5" cy="19" r="1.6"/><circle cx="19" cy="19" r="1.6"/>`),
  all: svg(`<circle cx="12" cy="12" r="8.5"/><path d="M12 6.5v11M6.5 12h11M10.3 8.2 12 6.5l1.7 1.7M10.3 15.8 12 17.5l1.7-1.7M8.2 10.3 6.5 12l1.7 1.7M15.8 10.3l1.7 1.7-1.7 1.7"/>`),
};

/** each tool's tooltip: its name (Unity's) and what a drag does with it */
export const TOOL_TIPS: Record<Mode, [string, string]> = {
  hand: ["Hand Tool", "Drag to pan the view"],
  move: ["Move Tool", "Drag an arrow or a square to move the selection"],
  rotate: ["Rotate Tool", "Drag a ring to turn the selection"],
  scale: ["Scale Tool", "Drag a handle to resize the selection"],
  rect: ["Rect Tool", "Drag a corner or a side to resize the selection in the plane facing the view (Shift keeps its shape, Alt from the middle); drag inside to move it"],
  all: ["Transform Tool", "Move, rotate and scale handles together"],
};
/** the same five in Basic's words: no "pan", no "Transform", no "the selection" — the column is the first thing a
 * newcomer hovers, and these were the last Unity words left on that screen (Tyler, 2026-11-19) */
export const TOOL_TIPS_BASIC: Record<Mode, [string, string]> = {
  hand: ["Hand", "Drag to move your view, not the thing"],
  move: ["Move", "Drag an arrow or the square to slide the thing about"],
  rotate: ["Turn", "Drag the ring to turn the thing"],
  scale: ["Resize", "Drag the white handle to make the thing bigger or smaller"],
  rect: ["Stretch", "Drag a corner or a side to stretch the thing; drag inside to slide it"],
  all: ["Everything", "Move, turn and resize, all the handles at once"],
};

/** the panels' widths, kept per browser (a convenience: none saved is the default layout) */
const WIDTHS_KEY = "pk-edit-panels";
const MIN_PANEL = 180, MIN_VIEW = 240;

/** a status message as the status line shows it (the Studio's rule for a message, V4: one short sentence in plain words,
 * the technical rest in Details): its first part (before " · ", its first sentence), no parentheses (the why and the
 * how), a file path as its file's name, no decision numbers, a capital first, about a line long. The whole text stays
 * in the line's Details (and its tooltip) */
export function plainStatus(text: string): string {
  let t = text.trim().split(" · ")[0];
  for (let k = 0; k < 3; k++) t = t.replace(/\s*\([^()]*\)/g, "");
  const first = /^(.{20,}?[.!?])\s+(?=[A-Z⌘])/.exec(t); if (first) t = first[1];
  t = t.replace(/\b(?:assets|src|kit|packages|build|tools|starter|dist)\/(?:[^\s,;:/]+\/)*([^\s,;:/]+)/g, "$1");
  t = t.replace(/[,;]?\s*\bD-\d{3}\b/g, "").replace(/^saved: .*$/i, "Saved");
  t = t.replace(/\s+/g, " ").replace(/\s+([,.:;])/g, "$1").replace(/[,:;]\s*$/, "").trim();
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length > 110) t = `${t.slice(0, Math.max(60, t.lastIndexOf(" ", 106)))}…`;
  return t;
}
/** a drag handle on the hierarchy's right edge and one on the inspector's left edge; double-click puts the default back */
function splitters() {
  const root = document.documentElement.style;
  const widths = { left: 270, right: 300 };
  try { Object.assign(widths, JSON.parse(localStorage.getItem(WIDTHS_KEY) ?? "{}")); } catch { /* private window or bad JSON: the defaults */ }
  // `widths` are the ones chosen (a drag, or the default), `shown` what fits now: a narrow moment (the Studio's side panel
  // opened, a smaller window) shrinks the panels, and the chosen widths come back when the room does
  const shown = { ...widths };
  const apply = () => {
    // the view keeps MIN_VIEW px: a window narrower than that shrinks both panels to their minimum
    Object.assign(shown, widths);
    for (const side of ["left", "right"] as const) {
      const other = shown[side === "left" ? "right" : "left"];
      shown[side] = Math.round(Math.max(MIN_PANEL, Math.min(widths[side], innerWidth - other - MIN_VIEW)));
    }
    root.setProperty("--ed-left", `${shown.left}px`); root.setProperty("--ed-right", `${shown.right}px`);
  };
  const keep = () => { try { localStorage.setItem(WIDTHS_KEY, JSON.stringify(widths)); } catch { /* not kept */ } };
  apply();
  window.addEventListener("resize", apply);
  return (["left", "right"] as const).map((side) => {
    const s = el("div", "ed-split");
    s.style[side] = `calc(var(--ed-${side}) - 3px)`;
    s.title = "drag to resize the panel · double-click for the default width";
    s.onpointerdown = (e) => {
      e.preventDefault(); s.setPointerCapture(e.pointerId); s.classList.add("drag");
      // a drag chooses what it shows (dragged past the room, the panel stops where it fits)
      s.onpointermove = (m) => { widths[side] = side === "left" ? m.clientX : innerWidth - m.clientX; apply(); widths[side] = shown[side]; };
      s.onpointerup = () => { s.onpointermove = null; s.classList.remove("drag"); keep(); };
    };
    s.ondblclick = () => { widths[side] = side === "left" ? 270 : 300; apply(); keep(); };
    return s;
  });
}

export function buildPanels(h: PanelHandlers): Panels {
  const style = el("style"); style.textContent = CSS; document.head.appendChild(style);

  // toolbar
  const bar = el("div", "ed ed-bar");
  // the editor's name (Re:Forge, editor/splash.ts) with its mark
  const brand = el("span", "title brand"); brand.innerHTML = `${markSvg(16)}<span>${wordmark()}</span>`; brand.title = `${NAME}: the playable editor (edit mode)`; brand.setAttribute("aria-label", NAME);
  bar.append(brand);
  // Prefab Mode (Unity's): while a prefab is open for editing, the toolbar says which one and holds the way out
  const pfBar = el("span", "ed-prefab"); pfBar.style.display = "none";
  const pfName = el("b", "", ""), pfWhat = el("span", "what", ""), pfApply = el("button", "", "Apply"), pfCancel = el("button", "", "Cancel");
  pfApply.title = "save what you changed into the prefab; it asks whether every instance follows or only this one";
  pfCancel.title = "leave the prefab as it was: nothing of this edit is kept";
  pfApply.onclick = () => h.onApplyPrefab(); pfCancel.onclick = () => h.onCancelPrefab();
  pfBar.append(el("span", "", "Prefab:"), pfName, pfWhat, pfApply, pfCancel);
  bar.append(pfBar);
  // Unity's Q W E R T Y (Basic without the Rect Tool: its resize box does that there)
  const MODES: [Mode, string][] = ([["hand", "Hand (Q)"], ["move", "Move (W)"], ["rotate", "Rotate (E)"], ["scale", "Scale (R)"], ["rect", "Rect (T)"], ["all", "All (Y)"]] as [Mode, string][]).filter(([m]) => m !== "rect" || h.editMode?.() !== "basic");
  const viewBtn = el("button", "", "Scene"); viewBtn.onclick = () => h.onToggleView(); viewBtn.title = "Scene view (free camera) / Game view (the player's camera)";
  // the Game view's screen shape, as Unity's aspect menu: the game camera on a phone-shaped frame, sized as on the phone
  const shapeSel = el("select", "shape");
  // the phones in two groups (held upright, sideways), the plain ratios and Free after them
  const groupOf = (v: string, label: string) => (v === "free" || v === "9:16" || v === "16:9" ? "Aspect" : / Portrait$/.test(label) ? "Portrait" : "Landscape");
  for (const g of ["Portrait", "Landscape", "Aspect"]) {
    const og = el("optgroup") as HTMLOptGroupElement; og.label = g;
    for (const [v, label] of h.gameShapes) if (groupOf(v, label) === g) og.append(new Option(g === "Aspect" ? label : label.replace(/ (Portrait|Landscape)$/, ""), v));
    shapeSel.append(og);
  }
  shapeSel.title = "the screen the Game view shows: the framing and camera size of a phone held this way (Free: the whole view)";
  shapeSel.onchange = () => { h.onGameShape(shapeSel.value); shapeSel.blur(); };
  // Unity's Draw Mode menu, the Scene view's own (the Game view always draws as the game)
  const drawSel = el("select", "shape");
  for (const [v, label] of h.drawModes) drawSel.append(new Option(label, v));
  drawSel.value = h.drawMode();
  drawSel.title = "Draw Mode: Shaded (as the game), Wireframe (the triangles only), Shaded Wireframe (both); the Scene view only, kept in this browser";
  drawSel.onchange = () => { h.onDrawMode(drawSel.value); drawSel.blur(); };
  // Unity's Scene view Lighting and Effects toggles (drawmode.ts): the Scene view only, kept in this browser
  const litBtn = el("button", h.sceneLighting() ? "on" : "", "Lighting");
  litBtn.title = "Lighting (Unity's): on, the Scene view lit by the scene's lights as the game is; off, by one light from the Scene view's camera, the sun, its shadows and the Point and Spot lights off (Draw Mode › Unlit has no light at all). The Game view stays lit";
  litBtn.onclick = () => { h.onSceneLighting(!h.sceneLighting()); litBtn.classList.toggle("on", h.sceneLighting()); };
  const fxOn = () => { const e = h.sceneEffects(); return e.fog || e.particles; };
  const fxBtn = el("button", fxOn() ? "on" : "", "Effects");
  fxBtn.title = "Effects: the fog and the particle systems in the Scene view, on or off (▾ one by one); the post-processing shows in the Game view only; the Game view and the play-test show them all";
  fxBtn.onclick = () => { const on = !fxOn(); h.onSceneEffects({ fog: on, particles: on }); fxBtn.classList.toggle("on", fxOn()); };
  const fxArrow = el("button", "", "▾"); fxArrow.style.padding = "3px 5px"; fxArrow.title = "the effects one by one"; fxArrow.setAttribute("aria-label", "Effects list");
  fxArrow.onclick = () => {
    const box = el("div", "ed-cfg"); box.style.cssText = "display:flex;flex-direction:column;align-items:stretch;gap:2px;padding:4px 6px;min-width:200px";
    for (const [k, label, tip] of [["fog", "Fog", "the Lighting tab's fog"], ["particles", "Particle Systems", "the particles of the FX objects (they keep playing in the Game view)"]] as const) {
      const l = el("label"); l.title = tip; l.style.cssText = "display:flex;align-items:center;gap:8px;cursor:pointer;white-space:nowrap;padding:2px";
      const c = el("input"); c.type = "checkbox"; c.checked = h.sceneEffects()[k]; c.style.cssText = "flex:none;width:auto;margin:0";
      c.onchange = () => { h.onSceneEffects({ ...h.sceneEffects(), [k]: c.checked }); fxBtn.classList.toggle("on", fxOn()); };
      l.append(c, el("span", "", label)); box.append(l);
    }
    const note = el("div", "", "Post-processing: the Game view only"); note.style.cssText = "color:#8a96a3;font-size:11px;padding:2px";
    box.append(note);
    const r = fxArrow.getBoundingClientRect(); popup([box], r.left, r.bottom + 4);
  };
  // the Bones menu (Unity's Bone Renderer): a selected character's skeleton as joints or bone shapes, with IK handles; off
  const boneSel = el("select", "shape");
  for (const [v, label] of h.boneStyles) boneSel.append(new Option(label, v));
  boneSel.value = h.boneStyle();
  boneSel.title = "Bones: a selected character's skeleton in the Scene view, as joints or Unity's bone shapes (a joint clicked selects its bone; the yellow IK handles on the hands and feet move the limb), or off; kept in this browser";
  boneSel.onchange = () => { h.onBoneStyle(boneSel.value); boneSel.blur(); };
  // the buttons in groups: a narrow window wraps the toolbar between groups (never inside one), Save stays at the right
  const group = (...xs: HTMLElement[]) => { const g = el("span", "group"); g.append(...xs); return g; };
  // the tools as Unity's tool column: icons over the top left of the view, the name and key on hover
  const tools = el("div", "ed ed-tools");
  // its tooltip beside the column, at once on hover (the browser's own title waits about a second and is easy to miss)
  const tip = el("div", "ed ed-tip");
  const modeBtns = MODES.map(([m, label]) => {
    const b = el("button"); b.innerHTML = TOOL_ICONS[m]; b.setAttribute("aria-label", label); b.onclick = () => h.onMode(m);
    const tips = h.editMode?.() === "basic" ? TOOL_TIPS_BASIC : TOOL_TIPS;
    const [name, key] = [tips[m][0], label.slice(-2, -1)];
    b.onmouseenter = () => {
      const head = el("div", "head"); head.append(el("b", "", name), el("kbd", "", key));
      tip.replaceChildren(head, el("div", "what", tips[m][1]));
      const r = b.getBoundingClientRect();
      tip.style.left = `${r.right + 10}px`; tip.style.top = `${r.top + r.height / 2}px`; tip.style.display = "block";
    };
    b.onmouseleave = () => { tip.style.display = "none"; };
    tools.append(b); return b;
  });
  // Isolate at the foot of the tool column, where Unity keeps Scene visibility (the eye at the left of its Scene view
  // toolbar): the same toggle as the toolbar's Isolate button and ⇧H, by the hand that is already in the view
  const isoTool = el("button");
  isoTool.innerHTML = `<svg viewBox="0 0 24 24"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.6"/></svg>`;
  isoTool.setAttribute("aria-label", "Isolate (⇧H)");
  isoTool.onmouseenter = () => {
    const head = el("div", "head"); head.append(el("b", "", "Isolate"), el("kbd", "", "⇧H"));
    tip.replaceChildren(head, el("div", "what", "the Scene view shows only the selected object and what is under it; the Game view and the play-test still show everything"));
    const r = isoTool.getBoundingClientRect();
    tip.style.left = `${r.right + 10}px`; tip.style.top = `${r.top + r.height / 2}px`; tip.style.display = "block";
  };
  isoTool.onmouseleave = () => { tip.style.display = "none"; };
  tools.append(el("div", "sep"), isoTool);

  // Unity's two handle buttons: Pivot / Center (Z) and Local / Global (X)
  const centerBtn = el("button", "", "Pivot"); centerBtn.onclick = h.onToggleCenter;
  const localBtn = el("button", "", "Local"); localBtn.onclick = h.onToggleLocal;
  const snapBtn = el("button", "", "Snap"); snapBtn.onclick = h.onToggleSnap;
  snapBtn.title = "Unity's Increment Snap: a move, a turn or a scale goes in steps (or hold ⌘ / Ctrl); ▾ sets the steps";
  // Unity's Grid Snapping: a Move drag puts the object on the world grid's points (Grid Size apart), not in steps from where
  // it was; with Global handles only, as Unity's (Local greys it)
  // (an icon, as Unity's toolbar has it: a grid with a magnet; the bar has little room)
  const gridSnapBtn = el("button", "ed-gridsnap"); gridSnapBtn.onclick = () => h.onToggleGridSnap?.();
  gridSnapBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 8h11M3 14h8M8 3v14M14 3v6M3 3h11v5"/><path d="M15 13v4a3 3 0 0 0 6 0v-4M15 15h2M19 15h2" stroke-width="1.8"/></svg>`;
  gridSnapBtn.style.cssText = "padding:2px 6px;line-height:0"; gridSnapBtn.setAttribute("aria-label", "Grid Snapping");
  // the steps, as Unity's Increment Snap settings: a field each, applied as typed
  const stepsBtn = el("button", "", "▾"); stepsBtn.style.padding = "3px 5px";
  stepsBtn.title = "Unity's Grid and Snap settings: the Grid Size and the Increment Snap steps";
  stepsBtn.onclick = () => {
    const st = h.snapSteps(), grid = el("div", "ed-cfg ed-gridsnap-menu"); grid.style.cssText = "display:grid;grid-template-columns:90px 70px;gap:4px 6px;align-items:center;padding:4px";
    const head = (t: string) => { const d = el("div", "", t); d.style.cssText = "grid-column:1 / -1;font-weight:600;margin-top:2px"; return d; };
    const row = (k: keyof SnapSteps, label: string) => {
      const i = el("input"); i.type = "number"; i.step = "any"; i.min = "0"; i.value = String(st[k]); i.setAttribute("aria-label", label);
      i.onchange = () => { const n = num(i.value); if (n === null || n <= 0) { i.value = String(h.snapSteps()[k]); return; } h.onSnapSteps({ ...h.snapSteps(), [k]: n }); };
      grid.append(el("span", "", label), i);
    };
    grid.append(head("Grid"));
    // Unity's Grid Size: X, Y and Z, linked (one value for the three) or each its own
    {
      const lab = el("span", "", "Grid Size (u)"), wrap = el("div"); wrap.style.cssText = "display:flex;gap:3px;align-items:center;grid-column:1 / -1";
      const linked = !st.gridXYZ, link = el("button", linked ? "on" : "", "🔗"); link.style.cssText = "padding:1px 4px"; link.setAttribute("aria-label", "Link the three axes");
      link.title = linked ? "linked: one Grid Size for X, Y and Z (click to give each axis its own)" : "each axis its own Grid Size (click to link them: X's for all three)";
      const xyz = gridSizes(st).map((v, i) => {
        const inp = el("input"); inp.type = "number"; inp.step = "any"; inp.min = "0"; inp.value = String(v); inp.style.width = "52px"; inp.setAttribute("aria-label", `Grid Size ${"XYZ"[i]}`);
        inp.onchange = () => {
          const n = num(inp.value), now = h.snapSteps(), g = gridSizes(now);
          if (n === null || n <= 0) { inp.value = String(g[i]); return; }
          if (!now.gridXYZ) { h.onSnapSteps({ ...now, grid: n }); for (const o of xyz) o.value = String(n); return; }
          const next = [...g] as [number, number, number]; next[i] = n; h.onSnapSteps({ ...now, gridXYZ: next });
        };
        return inp;
      });
      link.onclick = () => {
        const now = h.snapSteps(), g = gridSizes(now);
        if (now.gridXYZ) { const { gridXYZ: _drop, ...rest } = now; void _drop; h.onSnapSteps({ ...rest, grid: g[0] }); for (const o of xyz) o.value = String(g[0]); link.classList.add("on"); }
        else { h.onSnapSteps({ ...now, gridXYZ: [now.grid, now.grid, now.grid] }); link.classList.remove("on"); }
        link.title = h.snapSteps().gridXYZ ? "each axis its own Grid Size (click to link them: X's for all three)" : "linked: one Grid Size for X, Y and Z (click to give each axis its own)";
      };
      for (const [i, inp] of xyz.entries()) { const l = el("span", "", "XYZ"[i]); l.style.cssText = "color:#8a96a3;font-size:11px"; wrap.append(l, inp); }
      wrap.append(link);
      grid.append(lab, el("span"), wrap);
    }
    if (h.onPushToGrid) {
      const push = el("button", "", "Push to Grid"); push.title = "Unity's Push to Grid: the selected objects' positions put on the nearest grid points (one undo step)";
      push.style.cssText = "grid-column:1 / -1;justify-self:start;padding:3px 10px"; push.onclick = () => h.onPushToGrid!();
      grid.append(push);
    }
    grid.append(head("Increment Snap"));
    for (const [k, label] of [["move", "Move (u)"], ["rotate", "Rotate (°)"], ["scale", "Scale"]] as const) row(k, label);
    const note = el("div", "", "Grid Snap: a Move drag lands on the grid (Global handles); Snap or ⌘ / Ctrl held: in steps; kept in this browser"); note.style.cssText = "grid-column:1 / -1;color:#8a96a3;font-size:11px;max-width:170px";
    grid.append(note);
    const r = stepsBtn.getBoundingClientRect(); popup([grid], r.left, r.bottom + 4);
  };
  const zonesBtn = el("button", "on", "Zones"); zonesBtn.onclick = () => { zonesBtn.classList.toggle("on"); h.onToggleZones(); };
  const gridBtn = el("button", h.gridOn() ? "on" : "", "Grid"); gridBtn.title = "the Scene view's grid (the edit view only)";
  gridBtn.onclick = () => { h.onToggleGrid(); gridBtn.classList.toggle("on", h.gridOn()); };
  // Unity's Gizmos menu (gizmos.ts): the button switches every helper the Scene view draws, its ▾ lists them one by one
  // with the FX icons' size; kept in this browser
  const gizmosBtn = el("button", gizmosAll() ? "on" : "", "Gizmos");
  gizmosBtn.title = "Unity's Gizmos: the Scene view's helpers (the selection outline, colliders, FX icons, routes, camera footprints) on or off; ▾ picks them one by one";
  gizmosBtn.onclick = () => setGizmosAll(!gizmosAll());
  const gizmosArrow = el("button", "", "▾"); gizmosArrow.style.padding = "3px 5px"; gizmosArrow.title = "the gizmos one by one, and the FX icons' size";
  gizmosArrow.setAttribute("aria-label", "Gizmos list");
  gizmosArrow.onclick = () => {
    const box = el("div", "ed-cfg ed-gizmos"); box.style.cssText = "display:flex;flex-direction:column;align-items:stretch;gap:2px;padding:4px 6px;min-width:220px";
    const check = (label: string, on: boolean, tip: string, set: (v: boolean) => void, strong = false) => {
      const l = el("label"); l.title = tip; l.style.cssText = `display:flex;align-items:center;gap:8px;cursor:pointer;white-space:nowrap;padding:2px 2px;${strong ? "font-weight:600;" : ""}`;
      const c = el("input"); c.type = "checkbox"; c.checked = on; c.onchange = () => set(c.checked); c.style.cssText = "flex:none;width:auto;margin:0";
      l.append(c, el("span", "", label)); return l;
    };
    const draw = () => {
      const rows: HTMLElement[] = [check("Gizmos (all)", gizmosAll(), "every helper below at once (the toolbar's Gizmos)", setGizmosAll, true), el("hr")];
      for (const [k, label, tip] of GIZMO_ROWS) {
        // the colliders are the toolbar's Zones: one switch, two places
        if (k === "colliders") rows.push(check(label, zonesBtn.classList.contains("on"), tip, () => zonesBtn.click()));
        else rows.push(check(label, gizmoOwn(k), tip, (v) => setGizmo(k, v)));
        // under Nav Grid: Unity's Navigation bake settings, the scene's (saved with it: the game's walkers go by them)
        if (k === "navgrid" && h.navSettings && h.onNav) {
          const ns = h.navSettings(), nb = el("div"); nb.style.cssText = "display:grid;grid-template-columns:auto 64px;gap:2px 8px;align-items:center;margin:0 0 4px 22px";
          for (const [key, lab, hint] of [["radius", "Agent Radius", "how far a walker keeps from a wall or a block (u)"], ["height", "Agent Height", "a walker passes under what starts higher than this (u)"], ["step", "Step Height", "what is lower than this is walked over, not round (u)"]] as const) {
            const i = el("input") as HTMLInputElement; i.type = "number"; i.step = "0.05"; i.min = "0.05"; i.value = String(ns[key]); i.setAttribute("aria-label", lab); i.title = `Unity's ${lab}: ${hint}; saved with the scene`;
            liveField(i, () => h.navSettings!()[key], (n, live) => h.onNav!({ [key]: n }, live), (n) => n > 0);
            const l = el("span", "", lab); l.title = i.title; l.style.cssText = "color:#c9d1d8;font-size:12px";
            nb.append(l, i);
          }
          rows.push(nb);
        }
      }
      const size = el("input"); size.type = "range"; size.min = "12"; size.max = "40"; size.step = "1"; size.value = String(iconSize());
      size.setAttribute("aria-label", "Icon size"); size.style.cssText = "flex:1;min-width:90px;width:auto"; size.oninput = () => { setIconSize(Number(size.value)); out.textContent = `${iconSize()} px`; };
      const out = el("span", "", `${iconSize()} px`); out.style.cssText = "width:40px;text-align:right;color:#8a96a3";
      const sz = el("div"); sz.style.cssText = "display:flex;align-items:center;gap:6px;margin-top:4px"; sz.title = "Unity's Icon size: the FX icons' size in the Scene view";
      sz.append(el("span", "", "Icon size"), size, out);
      const note = el("div", "", "the Scene view only; kept in this browser"); note.style.cssText = "color:#8a96a3;font-size:11px;margin-top:2px";
      box.replaceChildren(...rows, el("hr"), sz, note);
    };
    draw();
    const r = gizmosArrow.getBoundingClientRect(); popup([box], r.left, r.bottom + 4);
  };
  onGizmos(() => gizmosBtn.classList.toggle("on", gizmosAll()));
  // Unity's Layers menu (the right of its toolbar): an eye and a lock per layer, Everything / Nothing; lit while a layer is
  // hidden or locked, so a scene that looks half empty says why
  const layersBtn = el("button", "", "Layers ▾");
  layersBtn.title = "Unity's Layers: each layer shown or hidden in the Scene view (the eye) and pickable or locked (the lock); the Game view and the play-test draw every layer; kept in this browser";
  const layersSync = () => { const rs = h.layers?.() ?? []; const n = rs.filter((r) => r.hidden || r.locked).length; layersBtn.classList.toggle("on", n > 0); layersBtn.textContent = n ? `Layers (${n}) ▾` : "Layers ▾"; };
  const LOCK = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;
  const UNLOCK = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>`;
  layersBtn.onclick = () => {
    const box = el("div", "ed-cfg ed-layers"); box.style.cssText = "display:flex;flex-direction:column;align-items:stretch;gap:1px;padding:4px 6px;min-width:250px";
    const draw = () => {
      const rs = h.layers?.() ?? [];
      const all = el("div"); all.style.cssText = "display:flex;gap:6px;margin-bottom:4px";
      const every = el("button", "", "Everything"), none = el("button", "", "Nothing");
      every.title = "every layer shown in the Scene view"; none.title = "every layer hidden in the Scene view (the Game view still draws them)";
      every.onclick = () => { h.onLayerShown?.("all", true); draw(); layersSync(); }; none.onclick = () => { h.onLayerShown?.("none", false); draw(); layersSync(); };
      for (const b of [every, none]) b.style.cssText = "flex:1;padding:3px 6px";
      all.append(every, none);
      const rows = rs.map((r) => {
        const row = el("div", "ed-layer-row"); row.style.cssText = `display:grid;grid-template-columns:26px 26px 1fr 34px;align-items:center;gap:4px;padding:1px 2px;${r.count ? "" : "opacity:.55;"}`;
        const label = el("span", "", `${r.n}${r.name ? `  ${r.name}` : ""}`); label.style.cssText = "white-space:pre;text-align:left;justify-self:start";
        const cnt = el("span", "", r.count ? `${r.count}` : "–"); cnt.style.cssText = "color:#8a96a3;font-size:11px;min-width:28px;text-align:right"; cnt.title = `${r.count} object(s) on it`;
        const icon = (html: string, lit: boolean, tip: string, run: () => void) => { const b = el("button"); b.innerHTML = html; const sv = b.querySelector("svg"); sv?.setAttribute("width", "15"); sv?.setAttribute("height", "15"); b.title = tip; b.setAttribute("aria-label", tip); b.style.cssText = `width:26px;height:22px;padding:0;display:grid;place-items:center;line-height:0;${lit ? "color:#ffcf5a;" : "color:#c9d1d8;"}`; b.onclick = () => { run(); draw(); layersSync(); }; return b; };
        const eye = icon(r.hidden ? EYE_OFF : EYE, r.hidden, r.hidden ? `layer ${r.n} hidden in the Scene view: click to show it` : `layer ${r.n} shown: click to hide it in the Scene view`, () => h.onLayerShown?.(r.n, r.hidden));
        const lock = icon(r.locked ? LOCK : UNLOCK, r.locked, r.locked ? `layer ${r.n} locked: click so a click in the view picks its objects again` : `layer ${r.n} pickable: click to lock it (a click in the view goes through its objects)`, () => h.onLayerLocked?.(r.n, !r.locked));
        row.append(eye, lock, label, cnt); return row;
      });
      const note = el("div", "", "the Scene view only; the names are the game's (its start call's layerNames); kept in this browser"); note.style.cssText = "color:#8a96a3;font-size:11px;margin-top:4px;max-width:250px;white-space:normal";
      box.replaceChildren(all, el("hr"), ...rows, el("hr"), note);
    };
    draw();
    const r = layersBtn.getBoundingClientRect(); popup([box], r.left, r.bottom + 4);
  };
  layersSync();
  const statsBtn = el("button", h.statsOn() ? "on" : "", "Stats"); statsBtn.title = "Unity's Stats: frames per second, draw calls, triangles";
  statsBtn.onclick = () => { h.onToggleStats(); statsBtn.classList.toggle("on", h.statsOn()); };
  h.onStatsChange?.((on) => statsBtn.classList.toggle("on", on)); // its ✕ hides it: the button follows
  const isoBtn = el("button", h.isolateOn?.() ? "on" : "", "Isolate");
  isoBtn.title = "Unity's Isolate (⇧H): the Scene view shows only the selected object and what is under it; the Game view and the play-test still show everything";
  const isoSync = () => { const on = !!h.isolateOn?.(); isoBtn.classList.toggle("on", on); isoTool.classList.toggle("on", on); };
  isoBtn.onclick = () => { h.onIsolate?.(); isoSync(); };
  isoTool.onclick = () => { h.onIsolate?.(); isoSync(); };
  const animBtn = el("button", "", "Animation"); animBtn.title = "Unity's Animation window: the selected object's clips on a timeline, their keys, a playhead to drag";
  animBtn.onclick = () => { h.onAnimWindow(); animBtn.classList.toggle("on", h.animWindowOn()); };
  const animatorBtn = el("button", "", "Animator"); animatorBtn.title = "Unity's Animator window: the selected object's controller as a graph of states, its parameters and transitions, a preview";
  animatorBtn.onclick = () => { h.onAnimatorWindow(); animatorBtn.classList.toggle("on", h.animatorWindowOn()); };
  const liveBtn = el("button", "", "Live"); liveBtn.title = "the Live Inspector (Animancer's): the selected object's clips with their weights and time, a click plays one (as keyClips.play does in the game's code)";
  liveBtn.onclick = () => { h.onLiveWindow(); liveBtn.classList.toggle("on", h.liveWindowOn()); };
  // the two buttons follow their windows however they open or close (a tab's ×, a reload that reopens them)
  // (a start that failed before the windows were made leaves them unmade: the buttons then stay as they are, rather than
  // throwing every 400 ms over the first error in the console)
  setInterval(() => { try { animBtn.classList.toggle("on", h.animWindowOn()); animatorBtn.classList.toggle("on", h.animatorWindowOn()); liveBtn.classList.toggle("on", h.liveWindowOn()); } catch { /* not made */ } }, 400);
  const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";
  const undoBtn = el("button", "", `Undo (${MOD}Z)`); undoBtn.onclick = h.onUndo; undoBtn.title = "undo the last change: a transform, a material, the config or the sun";
  const redoBtn = el("button", "", `Redo (${MOD}⇧Z)`); redoBtn.onclick = h.onRedo; redoBtn.title = `redo (also ${MOD}Y)`;
  const dupBtn = el("button", "", "Duplicate"); dupBtn.onclick = h.onDuplicate; dupBtn.title = `${MOD}D: copy as "Name (n)", 1 u along +x, in the scene at once (${MOD}S saves it; a prefab instance or a character is saved at once, asked first); ${MOD}Z undoes it`;
  const delBtn = el("button", "", "Delete"); delBtn.onclick = h.onDelete; delBtn.title = `Del: remove with its zones (asked first); objects the game needs are protected; saves at once, ${MOD}Z undoes it`;
  const undoSaveBtn = el("button", "", "Undo save"); undoSaveBtn.onclick = h.onUndoSave; undoSaveBtn.title = "put back the files as they were before the last save";
  const saveBtn = el("button", "", `Save (${MOD}S)`); saveBtn.onclick = h.onSave;
  // Play / Pause / Step in the middle, as Unity's (playbar.ts): Play saves, then opens the play-test
  const play = playButtons({ playing: false, onPlay: h.onPlay, paused: pausedAtStart, onPause: () => { togglePausedAtStart(); play.refresh(); }, onStep: () => {} });
  const playBtn = play.play;
  const playGroup = group(play.root); playGroup.classList.add("play");
  const saveGroup = group(saveBtn, undoSaveBtn); saveGroup.classList.add("save");
  // one toolbar row (Tyler, 2026-11-10: the menus hold the rest): the scene, Play / Pause / Step, Save (lit while something
  // is unsaved). Undo / Redo, Duplicate / Delete, the Animation, Animator and Live windows and Undo save stay on as the menu
  // bar's and the keys' targets, not shown; the Scene view's own controls go to its bar (viewBar)
  const offBox = el("span", "ed-off"); offBox.append(undoBtn, redoBtn, dupBtn, delBtn, animBtn, animatorBtn, liveBtn, undoSaveBtn);
  const viewBar = el("div", "ed ed-bar ed-viewbar");
  // narrower than its buttons (the Scene view between wide panels): it slides sideways under the wheel, nothing out of reach
  viewBar.addEventListener("wheel", (e) => { if (viewBar.scrollWidth <= viewBar.clientWidth) return; viewBar.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; e.preventDefault(); }, { passive: false });
  const ALT2 = MOD === "⌘" ? "⌥" : "Alt+";
  // Unity's 2D button: the Scene view flat, looking at the XY plane, turned no more (2 on the keyboard)
  const twoDBtn = el("button", h.is2D?.() ? "on" : "", "2D");
  twoDBtn.title = "Unity's 2D mode (2): the Scene view looks straight at the XY plane, flat, and does not turn (a drag pans); off: back to where it looked";
  twoDBtn.onclick = () => { h.on2D?.(); twoDBtn.classList.toggle("on", !!h.is2D?.()); twoDBtn.blur(); };
  setInterval(() => twoDBtn.classList.toggle("on", !!h.is2D?.()), 500); // the key and a reload switch it too
  // saved views (Unity's Scene view bookmarks): the camera's place kept in a slot, gone back to with a click or Alt + its number
  const viewsBtn = el("button", "", "Views ▾");
  viewsBtn.title = "saved Scene views: Alt + Shift + 1 … 5 keeps the view in that slot, Alt + 1 … 5 goes back to it";
  viewsBtn.onclick = () => {
    const v = h.views; if (!v) return; const L = v.list(), r = viewsBtn.getBoundingClientRect();
    const items: HTMLElement[] = [];
    L.forEach((x, i) => items.push(menuItem(x ? `${i + 1}  ${x.label}` : `${i + 1}  (empty)`, `${ALT2}${i + 1}`, () => v.go(i + 1), x ? null : `nothing kept in ${i + 1} yet`)));
    items.push(el("hr"));
    L.forEach((_, i) => items.push(menuItem(`Save the view in ${i + 1}`, `${ALT2}⇧${i + 1}`, () => v.save(i + 1))));
    if (L.some(Boolean)) { items.push(el("hr")); L.forEach((x, i) => { if (x) items.push(menuItem(`Clear ${i + 1}`, "", () => v.clear(i + 1))); }); }
    popup(items, r.left, r.bottom + 2);
  };
  // Unity's Scene Camera (the camera button of its Scene view bar): Field of View, Dynamic Clipping or the Near / Far planes,
  // the fly speed (also the wheel while right-dragging); kept in this browser
  const camBtn = el("button", "ed-scenecam");
  camBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="2.5" y="7" width="13" height="10" rx="2"/><path d="M15.5 10.5 21.5 7v10l-6-3.5z"/></svg>`;
  camBtn.style.cssText = "padding:2px 6px;line-height:0"; camBtn.setAttribute("aria-label", "Scene Camera");
  camBtn.title = "Unity's Scene Camera: the Scene view's Field of View, its clipping planes and fly speed (the Game view keeps the game's camera)";
  camBtn.onclick = () => {
    if (!h.sceneCamera || !h.onSceneCamera) return;
    const box = el("div", "ed-cfg ed-scenecam-menu"); box.style.cssText = "display:grid;grid-template-columns:110px 1fr 64px;gap:5px 8px;align-items:center;padding:6px 8px;min-width:300px";
    const draw = () => {
      const c = h.sceneCamera!();
      const head = el("div", "", "Scene Camera"); head.style.cssText = "grid-column:1 / -1;font-weight:600";
      const lab = (t: string, tip: string) => { const l = el("span", "", t); l.title = tip; l.style.cssText = "color:#c9d1d8;font-size:12px"; return l; };
      const numIn = (v: number, label: string, set: (n: number) => void, off = false) => {
        const i = el("input") as HTMLInputElement; i.type = "number"; i.step = "any"; i.value = String(v); i.disabled = off; i.setAttribute("aria-label", label);
        i.onchange = () => { const n = Number(i.value); if (!(n > 0)) { draw(); return; } set(n); draw(); }; return i;
      };
      const fovTip = "Unity's Field of View: how wide the Scene view sees (4°–120°); the camera moves so what is in the middle stays framed the same";
      const fov = el("input") as HTMLInputElement; fov.type = "range"; fov.min = "4"; fov.max = "120"; fov.step = "1"; fov.value = String(c.fov); fov.setAttribute("aria-label", "Field of View"); fov.style.cssText = "width:auto;min-width:0";
      const fovN = numIn(c.fov, "Field of View (degrees)", (n) => h.onSceneCamera!({ fov: n }));
      fov.oninput = () => { h.onSceneCamera!({ fov: Number(fov.value) }); fovN.value = fov.value; };
      fov.onchange = () => draw();
      const dyn = el("input") as HTMLInputElement; dyn.type = "checkbox"; dyn.checked = c.dynamicClip; dyn.setAttribute("aria-label", "Dynamic Clipping"); dyn.style.cssText = "width:auto;margin:0;justify-self:start";
      dyn.onchange = () => { h.onSceneCamera!({ dynamicClip: dyn.checked }); draw(); };
      const clipTip = "Unity's Clipping Planes: nothing nearer than Near or farther than Far is drawn in the Scene view";
      const near = numIn(c.near, "Near clipping plane", (n) => h.onSceneCamera!({ near: n }), c.dynamicClip);
      const far = numIn(c.far, "Far clipping plane", (n) => h.onSceneCamera!({ far: n }), c.dynamicClip);
      const speed = numIn(c.speed, "Camera Speed", (n) => h.onSceneCamera!({ speed: n }));
      const reset = el("button", "", "Reset"); reset.title = "Unity's Reset: Field of View 60, Dynamic Clipping on, speed 10"; reset.onclick = () => { h.onSceneCamera!(null); draw(); };
      reset.style.cssText = "grid-column:1 / -1;justify-self:end;padding:3px 10px";
      const blank = () => el("span");
      const note = el("div", "", c.dynamicClip ? "Dynamic Clipping: Near and Far follow how far the view is" : "the Scene view only; kept in this browser");
      note.style.cssText = "grid-column:1 / -1;color:#8a96a3;font-size:11px";
      box.replaceChildren(head,
        lab("Field of View", fovTip), fov, fovN,
        lab("Dynamic Clipping", "Unity's Dynamic Clipping: the clipping planes follow how far the view is (near when close, far when far)"), dyn, blank(),
        lab("Clipping Near", clipTip), blank(), near,
        lab("Clipping Far", clipTip), blank(), far,
        lab("Camera Speed", "Unity's Camera Speed: how fast the view flies with the right button held and W A S D / Q E (the wheel while flying changes it too; Shift ×4)"), blank(), speed,
        note, reset);
    };
    draw();
    const r = camBtn.getBoundingClientRect(); popup([box], r.left, r.bottom + 4);
  };
  viewBar.append(group(viewBtn, ...(h.on2D ? [twoDBtn] : []), ...(h.views ? [viewsBtn] : []), ...(h.sceneCamera ? [camBtn] : []), shapeSel, drawSel, boneSel), group(litBtn, fxBtn, fxArrow), group(centerBtn, localBtn, ...(h.onToggleGridSnap ? [gridSnapBtn] : []), snapBtn, stepsBtn), group(gizmosBtn, gizmosArrow, zonesBtn, gridBtn, isoBtn, statsBtn));
  const searchBtn = el("button", "search", "Search"); searchBtn.title = `Search commands, objects and assets (${MOD}K)`; searchBtn.onclick = () => h.onSearch?.();
  const searchGroup = group(searchBtn); searchGroup.classList.add("searchg");
  // Basic ⇄ Advanced (basic.ts): the way into the Basic editor, kept where the eye ends up (Unity has no such thing: the
  // Studio's users are not developers, and the Advanced editor is everything Unity has here)
  const modeBtn = el("button", "", "Basic ▸");
  modeBtn.title = "the Basic editor: the view and the scene's assets, nothing else (the page reloads to show it)";
  modeBtn.onclick = () => h.onEditMode?.();
  const modeGroup = group(modeBtn); modeGroup.classList.add("mode");
  // Layers at the right of the main toolbar, where Unity keeps it (the Scene view's own bar is full)
  const layersGroup = group(layersBtn); layersGroup.classList.add("layersg");
  bar.append(playGroup, searchGroup, ...(h.layers ? [layersGroup] : []), saveGroup, ...(h.onEditMode ? [modeGroup] : []), offBox);
  // Unity's menu bar over the toolbar (Tyler, with a shot of Unity's: "tôi cũng cần các tab phía trên như file, edit…";
  // chose the menu bar alone, the toolbar kept): each item an action the toolbar, a key or a panel already has, its key
  // at the right; a menu open, the pointer on another name opens that one
  const menuBar = el("div", "ed-menubar");
  const selNow = () => [...selPaths].pop() ?? null;
  const on = (label: string, yes: boolean) => (yes ? `✓ ${label}` : `   ${label}`);
  const ALT = MOD === "⌘" ? "⌥" : "Alt+";
  const MENUS: [string, () => HTMLElement[]][] = [
    ["File", () => [
      menuItem("Save", `${MOD}S`, h.onSave, busy()),
      menuItem("Save Scene As…", "", () => h.menuExtra?.saveSceneAs(), busy() ?? (h.menuExtra ? null : "no scenes here")),
      el("hr"),
      menuItem("Undo Save", "", h.onUndoSave, busy()),
      el("hr"),
      menuItem("Play", `${MOD}P`, h.onPlay, busy()),
    ]],
    ["Edit", () => {
      // (a UI element of the Canvas chosen: Copy, Paste, Duplicate and Delete act on it; the rest are the scene's)
      const nc = h.canPaste(), sel = selNow(), one = sel ?? (uiChosen ? "ui" : null);
      return [
        menuItem("Undo", `${MOD}Z`, h.onUndo), menuItem("Redo", `${MOD}⇧Z`, h.onRedo), menuItem(on("Undo History", h.undoHistoryOn()), "", () => h.onUndoHistory()),
        el("hr"),
        menuItem("Search…", `${MOD}K`, () => h.onSearch?.()),
        el("hr"),
        menuItem("Cut", `${MOD}X`, () => h.onCut?.(), one ? null : "nothing selected"),
        menuItem("Copy", `${MOD}C`, h.onCopy, one ? null : "nothing selected"),
        menuItem(nc > 1 ? `Paste (${nc})` : "Paste", `${MOD}V`, () => h.onPaste(sel, false), (h.uiClip?.() ? null : busy()) ?? (nc ? null : `nothing copied (${MOD}C copies the selection)`)),
        menuItem("Duplicate", `${MOD}D`, h.onDuplicate, one === "ui" ? null : busy() ?? (sel ? null : "nothing selected")),
        menuItem("Duplicate Array…", `${MOD}⇧D`, () => h.onDuplicateArray?.(), busy() ?? (sel ? null : one ? "scene objects only" : "nothing selected")),
        menuItem("Move to FX Pool", "", () => h.onMoveToPool?.(), busy() ?? (sel ? null : one ? "scene objects only" : "nothing selected")),
        menuItem("Delete", "Del", h.onDelete, one === "ui" ? null : busy() ?? (sel ? null : "nothing selected")),
        el("hr"),
        menuItem("Select All", `${MOD}A`, () => h.menuExtra?.selectAll()),
        menuItem("Frame Selected", "F", h.onFrame, sel ? null : "nothing selected"),
        ...(h.onLockView ? [menuItem(on("Lock View to Selected", !!h.viewLocked?.()), "⇧F", () => h.onLockView!(), sel || h.viewLocked?.() ? null : "nothing selected")] : []),
        menuItem(h.isolateOn?.() ? "Exit Isolation" : "Isolate", "⇧H", () => isoBtn.click(), h.isolateOn?.() || sel ? null : "nothing selected"),
        el("hr"),
        menuItem(on("Snap", snapBtn.classList.contains("on")), `${MOD} held`, () => snapBtn.click()),
        ...(h.onToggleGridSnap ? [menuItem(on("Grid Snapping", !!h.gridSnap?.()), "", () => gridSnapBtn.click())] : []),
        ...(h.onPushToGrid ? [menuItem("Push to Grid", "", () => h.onPushToGrid!(), sel ? null : "nothing selected")] : []),
        menuItem("Grid and Snap Settings…", "", () => stepsBtn.click()),
        menuItem(centerBtn.textContent === "Center" ? "Handle: Center (Pivot)" : "Handle: Pivot (Center)", "Z", () => centerBtn.click()),
        menuItem(localBtn.textContent === "Local" ? "Handle: Local (Global)" : "Handle: Global (Local)", "X", () => localBtn.click()),
        ...(h.onPhysicsIgnore ? [el("hr"), menuItem("Physics: Layer Collision Matrix…", "", () => layerMatrix())] : []),
        ...(h.onPrefs ? [el("hr"), menuItem("Preferences…", "", () => h.onPrefs!())] : []),
      ];
    }],
    ["Assets", () => [
      menuItem("Import…", "", () => h.menuExtra?.importAssets(), busy()),
      menuItem("Asset Library…", "", () => h.menuExtra?.openLibrary(), busy()),
      menuItem(on("Scene Assets", h.sceneAssetsOn()), "", () => h.onSceneAssets()),
      el("hr"),
      menuItem("Create Folder", "", () => h.menuExtra?.newFolder(), busy()),
      menuItem("Create Material", "", () => h.menuExtra?.newMaterial(), busy()),
      menuItem("Convert Standard Materials to Toony Colors", "", () => h.menuExtra?.standardToToon?.(), busy() ?? (h.menuExtra?.standardCount?.() ? null : "no material of Unity's Standard in this project")),
    ]],
    ["GameObject", () => {
      const sel = selNow(), n = selPaths.size;
      return [
        menuItem("Create Empty", "", () => h.onCreateEmpty(null), busy()),
        menuItem("Create Empty Child", `${ALT}⇧N`, () => h.onCreateEmpty(sel), busy() ?? (sel ? null : "nothing selected")),
        menuItem(n > 1 ? `Create Empty Parent (${n} objects)` : "Create Empty Parent", `${MOD}⇧G`, h.onCreateEmptyParent, busy() ?? (sel ? null : "nothing selected")),
        el("hr"),
        subMenu("3D Object", [...PRIMITIVES.map((k) => menuItem(k, "", () => h.onCreatePrimitive(k, null), busy())), menuItem("Text - TextMeshPro", "", () => h.onCreateText?.(null), busy() ?? (h.onCreateText ? null : "not here"))]),
        subMenu("UI", ([["Image", "image"], ["Text", "text"], ["Button", "button"], ["Panel", "panel"], ["Tutorial Hand", "hand"], ["Slider", "slider"], ["Toggle", "toggle"], ["Scroll View", "scroll"], ["Input Field", "input"], ["Dropdown", "dropdown"], ["Raw Image", "rawimage"]] as const).map(([k, v]) => menuItem(k, "", () => h.onCreateUi?.(v), busy() ?? (h.onCreateUi ? null : "not here")))),
        subMenu("Light", [menuItem("Point Light", "", () => h.onCreateLight?.("point"), busy() ?? (h.onCreateLight ? null : "not here")), menuItem("Spot Light", "", () => h.onCreateLight?.("spot"), busy() ?? (h.onCreateLight ? null : "not here"))]),
        subMenu("2D Object", [menuItem("Sprite", "", () => h.onCreateSprite(null), busy()), menuItem("Sprite Mask", "", () => h.onCreateSprite(null, true), busy())]),
        subMenu("Shape (blockout)", SHAPE_KINDS.map((k) => menuItem(k, "", () => h.onCreatePrimitive(k, null), busy()))),
        menuItem("Create FX (Particle System)", "", () => h.onNewFx(null), busy()),
        (() => { const n = h.colliderOrphans?.() ?? 0; const it = menuItem(n ? `Make Collider Objects (${n})` : "Make Collider Objects", "", () => h.onMakeColliderObjects?.(), busy() ?? (n ? null : "every collider has its object"));
          it.title = "colliders whose object is not in the scene (an export left out their empty GameObject): a click goes through them and the Hierarchy has no row; each made an empty object where its collider is, one undo step"; return it; })(),
        el("hr"),
        menuItem("Create Prefab", "", h.onCreatePrefab, busy() ?? (sel ? null : "nothing selected")),
        el("hr"),
        menuItem("Select Parent", "↑", h.onSelectParent, sel ? null : "nothing selected"),
        menuItem("Move to View", "", h.onMoveToView, busy() ?? (sel ? null : "nothing selected")),
        menuItem("Move to Ground", "End", h.onMoveToGround, busy() ?? (sel ? null : "nothing selected")),
        subMenu("Align & Distribute", alignItems(selPaths.size)),
        menuItem("Align with View", `${MOD}⇧F`, h.onAlignWithView, busy() ?? (sel ? null : "nothing selected")),
        menuItem("Align View to Selected", "", h.onAlignViewToSelected, sel ? null : "nothing selected"),
      ];
    }],
    ["Component", () => {
      const sel = selNow(), rig = sel && h.rigInfo ? h.rigInfo(sel) : null;
      const add = [...document.querySelectorAll<HTMLButtonElement>(".ed-right button")].find((b) => b.textContent === "Add Component" && b.offsetParent);
      return [
        menuItem("Add Component…", "", () => add?.click(), busy() ?? (add ? null : "select an object (the Inspector's Add Component)")),
        el("hr"),
        subMenu("Rig", [
          menuItem("Set up IK + FK", "", () => h.onRig?.(sel!, "ikfk"), rig?.humanoid ? busy() : "select a humanoid character"),
          menuItem("FK only", "", () => h.onRig?.(sel!, "fk"), rig?.humanoid ? busy() : "select a humanoid character"),
          menuItem("Remove", "", () => h.onRig?.(sel!, "remove"), rig && rig.ik !== null ? busy() : "no rig set up"),
          el("hr"),
          menuItem("Stand Pose", "", () => h.onPose?.(sel!, "stand"), rig?.humanoid ? busy() : "select a humanoid character"),
          menuItem("Make Stand Clip", "", () => h.onPose?.(sel!, "clip"), rig?.humanoid ? busy() : "select a humanoid character"),
        ]),
      ];
    }],
    ["Window", () => [
      menuItem(on("Animation", h.animWindowOn()), "", () => animBtn.click()),
      menuItem(on("Animator", h.animatorWindowOn()), "", () => animatorBtn.click()),
      menuItem(on("Live Inspector", h.liveWindowOn()), "", () => liveBtn.click()),
      menuItem(on("Undo History", h.undoHistoryOn()), "", () => h.onUndoHistory()),
      ...(h.onMixer ? [menuItem(on("Audio Mixer", !!h.mixerOn?.()), "", () => h.onMixer!())] : []),
      ...(h.onLocale ? [menuItem(on("Localization", !!h.localeOn?.()), "", () => h.onLocale!())] : []),
      ...(h.onShaderGraph ? [menuItem(on("Shader Graph", !!h.shaderGraphOn?.()), "", () => h.onShaderGraph!())] : []),
      ...(h.onSpriteEditor ? [menuItem(on("Sprite Editor", !!h.spriteEditorOn?.()), "", () => h.onSpriteEditor!())] : []),
      menuItem(on("Inspector", h.inspectorOn()), "", () => h.onInspector()),
      menuItem(on("Brush", h.brushOn()), "B", () => h.onBrush()),
      menuItem(on("Timeline", h.timelineOn()), "", () => h.onTimeline()),
      el("hr"),
      subMenu("Layout", [
        ...h.layouts().filter((l) => l.builtIn).map((l) => menuItem(l.name, "", () => h.onLayout(l.name))),
        ...(h.layouts().some((l) => !l.builtIn) ? [el("hr"), ...h.layouts().filter((l) => !l.builtIn).map((l) => menuItem(l.name, "", () => h.onLayout(l.name)))] : []),
        el("hr"),
        menuItem("Save Layout…", "", () => h.onSaveLayout()),
        ...(h.layouts().some((l) => !l.builtIn) ? [subMenu("Delete Layout", h.layouts().filter((l) => !l.builtIn).map((l) => menuItem(l.name, "", () => h.onDeleteLayout(l.name))))] : []),
      ]),
      menuItem(on("Scene Assets", h.sceneAssetsOn()), "", () => h.onSceneAssets()),
      el("hr"),
      menuItem("   Console", "", () => conBtn.click()),
      menuItem(on("Stats", statsBtn.classList.contains("on")), "", () => statsBtn.click()),
      menuItem(on("Grid", gridBtn.classList.contains("on")), "", () => gridBtn.click()),
      menuItem(on("Zones", zonesBtn.classList.contains("on")), "", () => zonesBtn.click()),
      menuItem(on("Isolate", isoBtn.classList.contains("on")), "⇧H", () => isoBtn.click()),
      el("hr"),
      menuItem(`   ${viewBtn.textContent?.startsWith("Game") ? "Scene view" : "Game view"}`, "", () => viewBtn.click()),
    ]],
    ["Help", () => [
      menuItem("Quick tour", "", () => h.onTour?.()),
      menuItem("Shortcuts", "", () => h.onShortcuts?.()),
      menuItem("Search…", `${MOD}K`, () => h.onSearch?.()),
      el("hr"),
      menuItem(`About ${NAME}`, "", () => void showAbout(editHeaders())),
    ]],
  ];
  let openTop: HTMLButtonElement | null = null;
  const openMenuBar = (b: HTMLButtonElement, items: () => HTMLElement[]) => {
    for (const x of menuBar.children) x.classList.remove("open");
    const r = b.getBoundingClientRect(); popup(items(), r.left, r.bottom + 2); b.classList.add("open"); openTop = b;
  };
  for (const [name, items] of MENUS) {
    const b = el("button", "", name) as HTMLButtonElement;
    b.onclick = (e) => { e.stopPropagation(); if (openTop === b && menu.style.display === "block") { closeMenu(); return; } openMenuBar(b, items); };
    b.onmouseenter = () => { if (openTop && openTop !== b && menu.style.display === "block") openMenuBar(b, items); };
    menuBar.append(b);
  }
  // the bar's name lit only while its menu is open
  queueMicrotask(() => new MutationObserver(() => { if (menu.style.display !== "block") { for (const x of menuBar.children) x.classList.remove("open"); openTop = null; } }).observe(menu, { attributes: true, attributeFilter: ["style"] }));
  bar.prepend(menuBar);
  // the toolbar's real height (one row or more) moves the panels and the view below it
  new ResizeObserver(() => document.documentElement.style.setProperty("--ed-top", `${bar.offsetHeight}px`)).observe(bar);

  // hierarchy: the layout's own nodes (a prefab instance is one item), built lazily as rows open
  const left = el("div", "ed ed-left");
  const search = el("input"); search.placeholder = "Search objects";
  // (Unity keeps its field plain and its filters in the tooltip: the name is what people type most)
  search.title = "a name, or \"t:\" and a component type (Unity's): t:Mineable, t:unlock, t:helper, t:fx, t:audio, t:anim, t:prefab; or \"ref:\" and a name: what names that object (right-click › Find References In Scene)"; search.style.flex = "1"; search.style.minWidth = "0";
  // (a new FX object is the hierarchy's right-click, Unity's Effects > Particle System: no button of its own)
  const leftTop = el("div"); leftTop.style.cssText = "display:flex;gap:4px;margin:6px"; leftTop.append(search);
  const tree = el("div", "tree");
  // effects.json's effects have no place without the Effects tab: they become FX objects (one click, saved at once)
  const stray = h.strayEffects();
  const strayEl = el("div");
  if (stray.length) {
    strayEl.style.cssText = "margin:0 6px 6px;padding:6px;border:1px solid #6b5520;border-radius:4px;background:#2a2414;color:#f0c65a;font-size:11px;display:flex;flex-direction:column;gap:4px";
    const mk = el("button", "", "Make FX objects"); mk.onclick = h.onMakeFx; mk.style.alignSelf = "flex-start";
    strayEl.append(el("span", "", `effects.json has ${stray.length} effect(s) not on the map (${stray.join(", ")}): make them FX objects to see and edit them here; the code still fires them by name`), mk);
  }
  const canvasSlot = el("div");
  // Find References In Scene (Unity's "ref:" search): the objects that name the one right-clicked, its path kept here
  // (the field shows "ref:Name"); what no object holds (a camera move, a UI element) said in the line above the rows
  let refTo: string | null = null;
  const refInfo = el("div", "ed-refinfo"); refInfo.style.cssText = "display:none;margin:0 6px 6px;padding:5px 6px;border:1px solid #3d464f;border-radius:4px;background:#1b2026;color:#c9d1d8;font-size:11px;line-height:1.4";
  left.append(leftTop, strayEl, refInfo, tree, canvasSlot);
  // the layout's own nodes, and what a prefab instance holds (Unity shows those blue: seen here, edited through Open Prefab)
  // and a character's bones (its glb's skeleton, grey: the model's, posed by its clips)
  // read again at each drawing of the tree: objects placed or taken away live (a model dropped, the Brush) show at once
  let nodes: PlacedNode[] = [];
  /** what "t:" matches on an object: its components, and the editor's own parts (an FX object, an Audio Source, an Animator) */
  const typesOf = (n: PlacedNode): string[] => [
    ...(h.componentTypes?.(n.path) ?? []),
    ...(n.source?.particles || n.particles ? ["FX", "ParticleSystem"] : []),
    ...(n.source?.audio || n.audio ? ["AudioSource"] : []),
    ...(n.source?.anim || n.anim?.controller ? ["Animator"] : []),
    ...(n.source?.prefab || n.variant ? ["Prefab"] : []),
  ];
  const kids = new Map<string | null, PlacedNode[]>();
  const readNodes = () => { nodes = h.world.placed.filter((n) => n.source || n.instanceRoot || n.bone); kids.clear(); for (const n of nodes) (kids.get(n.parent) ?? kids.set(n.parent, []).get(n.parent)!).push(n); };
  readNodes();
  const open = new Set<string>();
  const rows = new Map<string, HTMLElement>();
  let selPaths = new Set<string>(); // the selection's rows
  const name = (n: PlacedNode) => n.path.split("/").pop()!;
  let anchor: string | null = null; // the row a Shift + click counts from: the last one clicked without Shift
  let renaming: string | null = null, draft = "", building = false; // the row whose name is a field (F2), what is typed in it
  const notesInside = (path: string): number => (kids.get(path) ?? []).reduce((k, c) => k + (h.noteBadge?.(c.path) ?? 0) + notesInside(c.path), 0);
  const renderTree = () => {
    building = true; readNodes();
    tree.textContent = ""; rows.clear();
    const q = search.value.trim().toLowerCase();
    const add = (n: PlacedNode, depth: number) => {
      const ch = kids.get(n.path) ?? [];
      const row = el("div", "ed-row" + (selPaths.has(n.path) ? " sel" : ""));
      row.style.paddingLeft = `${34 + depth * 12}px`;
      // the gutter (Unity's): the eye hides it in the view, the hand stops a click in the view selecting it
      const vh = h.viewHidden(n.path), pl = h.pickLocked(n.path), vg = el("span", "vg");
      const vEye = el("span", "vis" + (vh ? ` on ${vh}` : "")), vHand = el("span", "vis" + (pl ? ` on ${pl}` : ""));
      vEye.innerHTML = vh ? EYE_OFF : EYE; vHand.innerHTML = pl ? HAND_OFF : HAND;
      vEye.title = vh === "self" ? "hidden in the view: click to show (not saved)" : vh ? "hidden with the row above it" : "click: hide in the view, with what is under it (not saved)";
      vHand.title = pl === "self" ? "a click in the view does not select it: click to allow" : pl ? "locked with the row above it" : "click: a click in the view does not select it (not saved)";
      vEye.onclick = (e) => { e.stopPropagation(); if (vh !== "parent") h.onToggleViewHidden(n.path); };
      vHand.onclick = (e) => { e.stopPropagation(); if (pl !== "parent") h.onTogglePickLock(n.path); };
      vg.append(vEye, vHand); row.append(vg);
      const tw = el("span", "tw", ch.length ? (open.has(n.path) ? "▾" : "▸") : "");
      tw.onclick = (e) => { e.stopPropagation(); if (open.has(n.path)) open.delete(n.path); else open.add(n.path); renderTree(); };
      row.append(tw);
      // an FX object (a Particle System) carries the effect's icon before its name, as Unity's hierarchy does
      if (n.bone) { row.classList.add("bone"); row.title = `a bone of the model ${n.bone.split("/").pop()} (its glb): posed by its clips; with Record on in the Animation window, the gizmo keys it`; row.append(el("span", "bn", "🦴")); }
      if (n.source?.particles || n.prefabSource?.particles) { const fx = el("span", "fxi"); fx.innerHTML = FX_ICON; fx.title = "FX object (Particle System)"; row.append(fx); }
      // an Audio Source: a small speaker after it (the project panel's sound icon)
      if (n.source?.audio ?? n.audio) { const au = el("span", "aui"); au.innerHTML = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M3 6h2l3-3v10l-3-3H3z M10.5 5.5a3 3 0 010 5"/></svg>`; au.title = `Audio Source: ${(n.source?.audio ?? n.audio)!.clip || "no sound"}`; row.append(au); }
      if (renaming === n.path) {
        const i = el("input", "rn"); i.value = draft; i.oninput = () => { draft = i.value; };
        let done = false;
        const end = (keep: boolean) => { if (done) return; done = true; renaming = null; if (!keep && i.value.trim() !== name(n)) void h.onRename(n.path, i.value); renderTree(); };
        i.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") end(false); else if (e.key === "Escape") end(true); };
        // Unity renames on a click away too; a field taken out by the tree being built again is not a click away
        i.onblur = () => { if (!building) end(false); };
        i.onclick = i.ondblclick = (e) => e.stopPropagation();
        row.append(i);
      } else {
        row.append(document.createTextNode(name(n)));
        // a search lists rows out of their tree: each says whose it is (a bone its character, else its parent), as two
        // characters' RightArm read the same otherwise
        if (search.value.trim()) { const whose = n.bone ? n.bone.split("/").pop()! : n.parent ? n.parent.split("/").pop()! : ""; if (whose) { const w = el("span", "whose", ` · ${whose}`); w.title = n.path; row.append(w); } }
      }
      // preview eye (Unity's inactive objects are hidden; this shows one in the edit view only, nothing saved)
      const t = h.world.nodes.get(n.path);
      if (t && (!t.isEnabled(false) || h.isPreviewed(n.path))) {
        const eye = el("span", "eye" + (h.isPreviewed(n.path) ? " on" : ""), h.isPreviewed(n.path) ? "◉" : "○");
        eye.title = h.isPreviewed(n.path) ? "previewing: click to hide again" : "inactive: click to preview it here (not saved) · Alt+click: with every inactive object under it";
        eye.onclick = (e) => { e.stopPropagation(); h.onPreview(n.path, e.altKey); };
        row.prepend(eye);
      }
      // (read from the layout itself: the tree is drawn while the editor starts, before its prefab state exists)
      // the tag is a button: it shows the prefab in the Project panel's Prefabs folder (Tyler: "khi click vào thì nhảy
      // đến vị trí folder"; a prefab is no file: it lives in assets/layout.json, as a material does in materials.json)
      const pfTag = (id: string, label: string, title: string) => {
        const b = el("span", "pf", label); b.title = `${title}${h.onShowPrefab ? " · click: show it in the Project panel (Prefabs)" : ""}`;
        if (h.onShowPrefab) { b.style.cursor = "pointer"; b.onclick = (e) => { e.stopPropagation(); h.onShowPrefab!(id); }; }
        return b;
      };
      if (n.source?.prefab) { const id = n.source.prefab, v = h.layout.prefabVariants?.[id]?.base; row.append(pfTag(id, v ? "variant" : "prefab", v ? `${id}, a variant of ${v}` : id)); }
      // a prefab inside a prefab: its instance in the outer one, marked dimmer (changed through the outer prefab)
      else if (n.prefabNode?.prefab) { const id = n.prefabNode.prefab, v = h.layout.prefabVariants?.[id]?.base; const b = pfTag(id, v ? "variant" : "prefab", `${id}${v ? `, a variant of ${v}` : ""}, inside the prefab ${n.instanceRoot?.split("/").pop()}`); b.style.opacity = "0.6"; row.append(b); }
      const nb = h.noteBadge?.(n.path) ?? 0;
      if (nb) { const b = el("span", "pf", `✎${nb > 1 ? nb : ""}`); b.title = `${nb} open note(s) for the agent`; b.style.color = "#f0c65a"; row.append(b); }
      // a collapsed row: the open notes on the objects inside it (else they are hidden until it is opened)
      const inside = ch.length && !open.has(n.path) && h.noteBadge ? notesInside(n.path) : 0;
      if (inside) { const b = el("span", "pf", `✎${inside} inside`); b.title = `${inside} open note(s) on objects inside: open the row to see them`; b.style.color = "#a08a4a"; row.append(b); }
      if (n.active === false) row.style.opacity = "0.55";
      if (h.isCut?.(n.path)) { row.style.opacity = "0.4"; row.style.fontStyle = "italic"; row.title = `${row.title ? row.title + " · " : ""}cut: ${MOD}V moves it where you paste`; }
      // ⌘ / Ctrl + click adds or takes out one; Shift + click takes the rows from the last one clicked to this one (Unity)
      row.onclick = (e) => {
        const keys = [...rows.keys()], a = anchor ? keys.indexOf(anchor) : -1, b = keys.indexOf(n.path);
        if (e.shiftKey && a >= 0) { h.onSelectPaths(keys.slice(Math.min(a, b), Math.max(a, b) + 1), n.path); return; }
        anchor = n.path; h.onSelectPath(n.path, e.shiftKey || e.metaKey || e.ctrlKey);
      };
      row.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); openMenu(n.path, e.clientX, e.clientY); };
      // Unity's drag in the hierarchy: the middle of a row puts it under that row, its top or bottom edge before or after
      row.draggable = renaming !== n.path && !n.bone;
      // a selected row takes the whole selection with it (Unity's), another row only itself
      row.ondragstart = (e) => { dragging = selPaths.has(n.path) && selPaths.size > 1 ? [...selPaths] : [n.path]; e.dataTransfer?.setData("text/plain", n.path); if (e.dataTransfer) e.dataTransfer.effectAllowed = "move"; };
      row.ondragend = () => { dragging = null; clearDrop(); };
      row.ondragover = (e) => {
        // a Canvas element (its row in the Canvas list): set on this object, as a Canvas made its child in Unity
        if (!dragging && e.dataTransfer?.types.includes("text/x-pk-ui") && h.onUiOnto) {
          e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "move";
          if (dropAt?.row !== row) { clearDrop(); row.classList.add("drop-into"); dropAt = { row, path: n.path, where: "into" }; }
          return;
        }
        // an asset from the Project panel: a mesh or a model placed under this row, a material or a sound put on it, a
        // texture a sprite under it; a prefab (Unity's) under it, or before or after it by the row's top or bottom
        // quarter; the label by the pointer says what and where
        const ak = draggedAsset()?.kind ?? "";
        if (!dragging && /^(mesh|model|material|audio|texture|prefab)$/.test(ak)) {
          e.preventDefault(); e.stopPropagation();
          const r = row.getBoundingClientRect(), y = (e.clientY - r.top) / r.height;
          const w = ak === "prefab" && n.source ? (y < 0.25 ? "before" : y > 0.75 ? "after" : "into") : "into";
          if (dropAt?.row !== row || dropAt.where !== w) { clearDrop(); row.classList.add("drop-" + w); dropAt = { row, path: n.path, where: w }; }
          const nm = name(n), hint = ak === "material" || ak === "audio" ? `onto ${nm}` : w === "before" ? `before ${nm}` : w === "after" ? `after ${nm}` : `into ${nm}`;
          dragChip(`${dragName()} → ${hint}`, e.clientX, e.clientY);
          return;
        }
        if (!dragging || dragging.some((d) => d === n.path || n.path.startsWith(d + "/"))) return;
        e.preventDefault(); e.stopPropagation();
        const r = row.getBoundingClientRect(), y = (e.clientY - r.top) / r.height;
        const w = y < 0.25 ? "before" : y > 0.75 ? "after" : "into";
        if (dropAt?.row !== row || dropAt.where !== w) { clearDrop(); row.classList.add("drop-" + w); dropAt = { row, path: n.path, where: w }; }
      };
      row.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); const d = dropAt, from = dragging; clearDrop();
        const uiId = e.dataTransfer?.getData("text/x-pk-ui"); if (uiId && !from && h.onUiOnto) { h.onUiOnto(uiId, n.path); return; } dragging = null; dragChip(null); if (d && from) void h.onMove(from, d.path, d.where); else if (!from && draggedAsset()) h.onAssetDrop(n.path, d?.where ?? "into"); };
      // a double-click renames (F2 too); one that keeps its name frames it, as Unity's double-click does (F frames any)
      row.ondblclick = () => { h.onSelectPath(n.path); if (!h.keepsName(n.path)) startRename(n.path); else { h.onFrame(); showMsg(`${name(n)} keeps its name: ${h.keepsName(n.path)} (framed it; F frames, a double-click renames)`); } };
      if (!n.source && n.instanceRoot) {
        // inside a prefab instance: selected for itself, its changes this instance's overrides (Unity's), a blue bar on
        // the rows that hold some; its menu: Revert, Apply to Prefab (the instance's menu has the rest)
        const root = n.instanceRoot, rootName = root.split("/").pop();
        row.classList.add("inst"); row.draggable = false;
        row.title = `part of the prefab instance ${rootName}: its changes are this instance's overrides (blue bar); right-click: Revert or Apply to Prefab`;
        row.onclick = () => { h.onSelectPart(n.path); };
        row.ondblclick = () => { h.onSelectPart(n.path); h.onFrame(); };
        row.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); h.onSelectPart(n.path); popup(h.overrideMenu(n.path).map((x) => menuItem(x.label, "", x.run, x.off)), e.clientX, e.clientY); };
      }
      if (h.isOverridden(n.path)) row.classList.add("ovr"); // an instance with overrides, or a part that holds some
      tree.append(row); rows.set(n.path, row);
      if (open.has(n.path)) for (const c of ch) add(c, depth + 1);
    };
    // "t:<type>": the objects with that component (Unity's t: filter), the type matched loosely — t:mine finds Mineable,
    // t:unlock Unlock Pad; t:fx an FX object, t:audio an Audio Source, t:anim an Animator
    refInfo.style.display = "none";
    if (!refTo && q.startsWith("ref:")) { const want = q.slice(4).trim(); refTo = (want && nodes.find((m) => !m.bone && name(m).toLowerCase() === want)?.path) || null; }
    if (refTo && q.startsWith("ref:")) {
      const r = h.references?.(refTo) ?? [], who = refTo.split("/").pop()!, held = new Map<string, string[]>(), loose: string[] = [];
      for (const x of r) if (x.holder) (held.get(x.holder) ?? held.set(x.holder, []).get(x.holder)!).push(x.what); else loose.push(x.what);
      for (const [p, what] of held) { const n = nodes.find((m) => m.path === p); if (!n) { loose.push(`${p.split("/").pop()}: ${what.join(", ")}`); continue; } add(n, 0); const row = rows.get(p); if (row) row.title = `${p}\nnames ${who}: ${what.join(", ")}`; }
      refInfo.textContent = "";
      const head = el("div", "", r.length ? `${r.length === 1 ? "1 reference" : `${r.length} references`} to ${who}${held.size ? ` on ${held.size} object${held.size === 1 ? "" : "s"}` : ""}` : `Nothing in the scene names ${who}`);
      head.style.cssText = "display:flex;gap:6px;align-items:center;font-weight:600";
      const x = el("button", "", "✕"); x.title = "clear the search"; x.setAttribute("aria-label", "Clear the references search"); x.style.cssText = "margin-left:auto;padding:0 5px;font-size:11px";
      x.onclick = () => { refTo = null; search.value = ""; renderTree(); };
      head.append(x); refInfo.append(head);
      for (const w of loose) refInfo.append(el("div", "", w));
      if (held.size) { const tip = el("div", "", "hover a row: which of its fields"); tip.style.color = "#8a96a3"; refInfo.append(tip); }
      refInfo.style.display = "block";
    }
    else if (q.startsWith("ref:")) { const typed = search.value.trim().slice(4).trim(); refInfo.textContent = typed ? `No object named ${typed}` : "ref: and an object's name: what names it"; refInfo.style.display = "block"; }
    else if (q.startsWith("t:")) {
      const want = q.slice(2).replace(/\s+/g, "");
      for (const n of nodes) if (want && typesOf(n).some((t) => t.toLowerCase().includes(want))) add(n, 0);
    }
    else if (q) { for (const n of nodes) if (name(n).toLowerCase().includes(q)) add(n, 0); }
    else for (const n of kids.get(null) ?? []) add(n, 0);
    // the tree built again while a name is typed (a note's badge, a selection): the field keeps the text and the focus
    const rn = renaming ? rows.get(renaming)?.querySelector("input.rn") as HTMLInputElement | null : null;
    if (rn && document.activeElement !== rn) rn.focus();
    building = false;
  };
  // (typing is a new search: "ref:" typed finds the object by its name, the first of that name)
  search.oninput = () => { refTo = null; renderTree(); };
  // a drag of a row: what is dragged and where it would land (the row and how, shown on the row)
  let dragging: string[] | null = null, dropAt: { row: HTMLElement | null; path: string | null; where: "into" | "before" | "after" | "root" } | null = null;
  const clearDrop = () => { dropAt?.row?.classList.remove("drop-into", "drop-before", "drop-after"); tree.classList.remove("drop-root"); dropAt = null; };
  // under the last row: to the top level, last
  tree.ondragover = (e) => {
    if (!dragging && !/^(mesh|model|prefab)$/.test(draggedAsset()?.kind ?? "")) return; e.preventDefault();
    if (dropAt?.where !== "root") { clearDrop(); tree.classList.add("drop-root"); dropAt = { row: null, path: null, where: "root" }; }
    if (!dragging) { e.stopPropagation(); dragChip(`${dragName()} → at the top level`, e.clientX, e.clientY); }
  };
  tree.ondragleave = (e) => { if (!tree.contains(e.relatedTarget as Node)) clearDrop(); };
  tree.ondrop = (e) => { e.preventDefault(); const d = dropAt, from = dragging; clearDrop(); dragging = null; dragChip(null); if (d && from) void h.onMove(from, d.path, d.where); else if (!from && draggedAsset()) h.onAssetDrop(null, "root"); };
  // Unity's hierarchy menu on a right-click: the row joins the selection first (a selected row keeps the whole selection),
  // then Rename (one object), Duplicate and Delete (the selection, as their buttons and keys)
  // one pop-up for every menu (the hierarchy's, a component's ⋮, the snap steps): at a point, kept inside the window
  const menu = el("div", "ed ed-menu");
  const closeMenu = () => { menu.style.display = "none"; };
  /** Unity's Layer Collision Matrix (Edit › Project Settings › Physics): a tick where two layers' colliders meet, as Unity's
   * triangle (each pair once); the layers named or in use; kept with the scene, one undo step a tick */
  const layerMatrix = () => {
    const box = el("div", "ed-cfg ed-layermatrix"); box.style.cssText = "display:block;padding:8px 10px;max-width:min(92vw,720px);max-height:80vh;overflow:auto"; // (not .ed-cfg's two columns)
    const draw = () => {
      const rows = (h.layers?.() ?? Object.entries(LAYER_NAMES).map(([n, name]) => ({ n: Number(n), name, count: 0 }))).filter((r) => r.name || r.count).map((r) => ({ n: r.n, name: r.name || `Layer ${r.n}` }));
      const off = new Set((h.physicsIgnore?.() ?? []).map(([a, b]) => `${Math.min(a, b)},${Math.max(a, b)}`));
      const head = el("div", "", "Layer Collision Matrix"); head.style.cssText = "font-weight:600;margin-bottom:6px";
      const g = el("div"); g.style.cssText = `display:grid;grid-template-columns:auto repeat(${rows.length}, 22px);gap:2px 2px;align-items:center`;
      // the columns, last layer first (Unity's), their names turned up
      g.append(el("span"));
      const cols = [...rows].reverse();
      for (const c of cols) { const t = el("span", "", `${c.n} ${c.name}`); t.title = `layer ${c.n}: ${c.name}`; t.style.cssText = "writing-mode:vertical-rl;transform:rotate(180deg);font-size:11px;color:#c9d1d8;justify-self:center;white-space:nowrap;padding-bottom:2px"; g.append(t); }
      for (const r of rows) {
        const lab = el("span", "", `${r.n} ${r.name}`); lab.style.cssText = "font-size:12px;color:#c9d1d8;white-space:nowrap;padding-right:6px;text-align:right"; g.append(lab);
        for (const c of cols) {
          // each pair once: a row meets the columns up to its own layer (Unity's triangle)
          if (c.n < r.n) { g.append(el("span")); continue; }
          const k = `${Math.min(r.n, c.n)},${Math.max(r.n, c.n)}`, cb = el("input") as HTMLInputElement;
          cb.type = "checkbox"; cb.checked = !off.has(k); cb.style.cssText = "width:auto;margin:0;justify-self:center";
          cb.title = `${r.name} and ${c.name}: ${cb.checked ? "meet (bodies push, walls stop)" : "pass through each other"}`; cb.setAttribute("aria-label", `${r.name} × ${c.name}`);
          cb.onchange = () => { if (cb.checked) off.delete(k); else off.add(k); h.onPhysicsIgnore!([...off].map((x) => x.split(",").map(Number) as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1])); draw(); };
          g.append(cb);
        }
      }
      const note = el("div", "", "Unticked: those layers' colliders pass through each other (Rigidbodies, the walls of the Wall layer, the Player Controller). The layers named or in use; saved with the scene (Unity keeps it for the project).");
      note.style.cssText = "color:#8a96a3;font-size:11px;margin-top:8px;max-width:420px";
      box.replaceChildren(head, g, note);
    };
    draw();
    popup([box], Math.max(8, innerWidth / 2 - 220), 90);
  };
  const popup = (items: HTMLElement[], x: number, y: number) => {
    menu.replaceChildren(...items);
    menu.style.display = "block";
    const r = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(x, innerWidth - r.width - 4))}px`; menu.style.top = `${Math.max(4, Math.min(y, innerHeight - r.height - 4))}px`;
  };
  const menuItem = (label: string, key: string, run: () => void, off: string | null = null) => {
    const b = el("button"); b.append(el("span", "", label), el("kbd", "", key)); b.disabled = !!off; b.title = off ? `not now: ${off}` : "";
    b.onclick = () => { closeMenu(); run(); }; return b;
  };
  /** Align & Distribute's items, greyed under two (three) objects with why */
  const alignItems = (n: number) => {
    const two = n >= 2 ? null : "select two objects or more (the last one selected stays)", three = n >= 3 ? null : "select three objects or more (the two outermost stay)";
    const A = [["X", ["Left", "Centre", "Right"]], ["Y", ["Bottom", "Middle", "Top"]], ["Z", ["Back", "Centre", "Front"]]] as const, E = ["min", "center", "max"] as const;
    return [
      ...A.map(([ax, words], i) => subMenu(`Align ${ax}`, words.map((w, j) => menuItem(`${w} (${ax})`, "", () => h.onAlign?.(i as 0 | 1 | 2, E[j]), two)))),
      el("hr"),
      ...[0, 1, 2].map((i) => menuItem(`Distribute ${"XYZ"[i]} (centres)`, "", () => h.onDistribute?.(i as 0 | 1 | 2, false), three)),
      ...[0, 1, 2].map((i) => menuItem(`Distribute ${"XYZ"[i]} (equal gaps)`, "", () => h.onDistribute?.(i as 0 | 1 | 2, true), three)),
    ];
  };
  /** a menu entry that opens its own list beside it on hover (Unity's GameObject › 3D Object ›) */
  const subMenu = (label: string, items: HTMLElement[]) => {
    const wrap = el("div"); wrap.style.position = "relative";
    const b = el("button"); b.append(el("span", "", label), el("kbd", "", "▸"));
    const sub = el("div", "ed-menu"); sub.style.cssText = "position:absolute;left:100%;top:-5px;margin-left:2px;display:none";
    sub.append(...items);
    const show = () => { for (const s of menu.querySelectorAll<HTMLElement>(".ed-menu")) if (s !== sub) s.style.display = "none"; sub.style.display = "block"; sub.style.top = "-5px"; const r = sub.getBoundingClientRect(); if (r.right > innerWidth - 4) { sub.style.left = "auto"; sub.style.right = "100%"; } if (r.bottom > innerHeight - 4) sub.style.top = `${-5 - (r.bottom - innerHeight + 8)}px`; };
    b.onmouseenter = show; b.onclick = (e) => { e.stopPropagation(); show(); };
    wrap.append(b, sub);
    return wrap;
  };
  // hovering another entry closes an open list
  menu.addEventListener("mouseover", (e) => { const t = (e.target as Element).closest("button"); if (t && t.parentElement === menu) for (const s of menu.querySelectorAll<HTMLElement>(".ed-menu")) s.style.display = "none"; });
  /** a component's ⋮: its menu (Unity's Copy Component, Paste Component Values, Reset) */
  const dots = (kind: "transform" | "particles" | "material", name?: string) => {
    const b = el("button", "", "⋮"); b.title = "Copy, Paste values, Reset"; b.style.cssText = "padding:0 6px;margin-left:auto;font-weight:600";
    b.onclick = (e) => { e.stopPropagation(); const r = b.getBoundingClientRect(); popup(h.componentMenu(kind, name).map((x) => menuItem(x.label, "", x.run, x.off)), r.right - 180, r.bottom + 2); };
    return b;
  };
  /** a component's heading with its ⋮ at the right */
  /** a material's section folded (true) or opened (false) by a click on its name, kept while the page lives */
  const matFold = new Map<string, boolean>();
  const heading = (text: string, kind: "transform" | "particles" | "material", name?: string) => { const hd = el("h4", "ed-head", text); hd.append(dots(kind, name)); return hd; };
  /** while the AI works what writes at once waits (the buttons are greyed then too: setLocked) */
  const busy = () => (saveBtn.disabled ? lockEl.title : null);
  /** Replace with Prefab… (Unity's Replace Prefab Asset; a plain object takes it too) */
  const replaceItem = (b: string | null) => menuItem(selPaths.size > 1 ? `Replace with Prefab… (${selPaths.size} objects)` : "Replace with Prefab…", "", () => h.onReplaceWithPrefab?.(), b ?? (h.onReplaceWithPrefab ? null : "not here"));
  /** the prefab part of the row's menu */
  const prefabItems = (path: string): HTMLElement[] => {
    const p = h.prefabInfo(path), b = busy();
    if (p.editing) return [menuItem(`Apply to Prefab (${p.instances} other instance(s))`, "", h.onApplyPrefab, b), menuItem("Cancel Prefab Edit", "", h.onCancelPrefab, b)];
    if (p.id) return [menuItem(`Open ${p.variant ? "Prefab Variant" : "Prefab"} (edit every instance)`, "", () => h.onOpenPrefab(path), b), menuItem("Unpack Prefab", "", () => h.onUnpackPrefab(path), b),
      menuItem("Create Prefab Variant", "", () => h.onCreateVariant(path), b),
      menuItem(`Select All Instances (${p.instances})`, "", () => h.onSelectInstances(path)),
      ...(p.pinnedFrom ? [menuItem(`Update from ${p.pinnedFrom}`, "", () => h.onUpdatePrefab?.(path), b)] : []),
      ...h.overrideMenu(path).map((x) => menuItem(x.label, "", x.run, b ?? x.off)), replaceItem(b)];
    return [menuItem("Create Prefab", "", h.onCreatePrefab, b ?? (selPaths.size > 1 ? "select one object" : p.createWhy)), replaceItem(b)];
  };
  const openMenu = (path: string, x: number, y: number) => {
    if (!selPaths.has(path)) h.onSelectPath(path);
    const one = selPaths.size <= 1, why = busy() ?? (one ? h.keepsName(path) : "select one object to rename it");
    const n = selPaths.size, ALT = MOD === "⌘" ? "⌥" : "Alt+";
    const nc = h.canPaste(), pasteWhy = busy() ?? (nc ? null : `nothing copied (${MOD}C copies the selection)`);
    popup([menuItem("Rename", "F2", () => startRename(path), why), menuItem(n > 1 ? `Cut (${n} objects)` : "Cut", `${MOD}X`, () => h.onCut?.(), busy()), menuItem(n > 1 ? `Copy (${n} objects)` : "Copy", `${MOD}C`, h.onCopy), menuItem(nc > 1 ? `Paste (${nc})` : "Paste", `${MOD}V`, () => h.onPaste(path, false), pasteWhy), menuItem("Paste As Child", `${MOD}⇧V`, () => h.onPaste(path, true), pasteWhy),
      menuItem("Duplicate", `${MOD}D`, h.onDuplicate, busy()), menuItem("Duplicate Array…", `${MOD}⇧D`, () => h.onDuplicateArray?.(), busy()), menuItem("Move to FX Pool", "", () => h.onMoveToPool?.(), busy()), menuItem("Delete", "Del", h.onDelete, busy()),
      el("hr"),
      menuItem("Frame", "F", h.onFrame), menuItem("Select Children", "", () => h.onSelectChildren?.(path), h.onSelectChildren ? null : "not here"),
      menuItem("Find References In Scene", "", () => { refTo = path; search.value = `ref:${path.split("/").pop()}`; renderTree(); }, h.references ? null : "not here"),
      ...(() => { const k = h.inactiveInside?.(path) ?? 0, on = h.isPreviewed(path);
        return k || on ? [menuItem(on ? "Hide Inactive Again" : `Show Inactive Inside (${k})`, "⌥ eye", () => h.onPreview(path, !on), null)] : []; })(),
      menuItem(h.isolateOn?.() ? "Exit Isolation" : n > 1 ? `Isolate (${n} objects)` : "Isolate", "⇧H", () => { h.onIsolate?.(); isoBtn.classList.toggle("on", !!h.isolateOn?.()); }, h.onIsolate ? null : "not here"),
      el("hr"),
      menuItem(n > 1 ? `Replace Asset… (${n} objects)` : "Replace Asset…", "", () => h.onReplaceAsset(path), busy() ?? h.replaceAssetWhy(path)),
      menuItem("Replace Model (a model of this project)…", "", () => h.onReplaceModel?.(path), busy() ?? (h.onReplaceModel ? null : "not here")),
      el("hr"),
      ...prefabItems(path),
      el("hr"),
      menuItem("Create Empty Child", `${ALT}⇧N`, () => h.onCreateEmpty(path), busy()),
      menuItem(n > 1 ? `Create Empty Parent (${n} objects)` : "Create Empty Parent", `${MOD}⇧G`, h.onCreateEmptyParent, busy()),
      el("hr"),
      menuItem("Create FX (Particle System)", "", () => h.onNewFx(path), busy()),
      subMenu("3D Object", [...PRIMITIVES.map((k) => menuItem(k, "", () => h.onCreatePrimitive(k, path), busy())), menuItem("Text - TextMeshPro", "", () => h.onCreateText?.(path), busy() ?? (h.onCreateText ? null : "not here"))]),
      subMenu("2D Object", [menuItem("Sprite", "", () => h.onCreateSprite(path), busy()), menuItem("Sprite Mask", "", () => h.onCreateSprite(path, true), busy())]),
      subMenu("Shape (blockout)", SHAPE_KINDS.map((k) => menuItem(k, "", () => h.onCreatePrimitive(k, path), busy()))),
      el("hr"),
      menuItem("Move to View", "", h.onMoveToView, busy()), menuItem("Move to Ground", "End", h.onMoveToGround, busy()), ...(n > 1 ? [subMenu("Align & Distribute", alignItems(n))] : []), menuItem("Align with View", `${MOD}⇧F`, h.onAlignWithView, busy()),
      menuItem("Align View to Selected", "", h.onAlignViewToSelected)], x, y);
  };
  // a right-click under the rows: an empty group at the top level
  tree.oncontextmenu = (e) => { e.preventDefault(); const nc = h.canPaste(); popup([menuItem(nc > 1 ? `Paste (${nc})` : "Paste", "", () => h.onPaste(null, false), busy() ?? (nc ? null : "nothing copied")), menuItem("Create Empty", "", () => h.onCreateEmpty(null), busy()), menuItem(`Create FX (Particle System)${h.firstRoot ? ` under ${h.firstRoot}` : ""}`, "", () => h.onNewFx(null), busy()), subMenu("3D Object", PRIMITIVES.map((k) => menuItem(k, "", () => h.onCreatePrimitive(k, null), busy()))), subMenu("2D Object", [menuItem("Sprite", "", () => h.onCreateSprite(null), busy()), menuItem("Sprite Mask", "", () => h.onCreateSprite(null, true), busy())])], e.clientX, e.clientY); };
  window.addEventListener("pointerdown", (e) => { if (!menu.contains(e.target as Node)) closeMenu(); }, true);
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && menu.style.display === "block") { e.stopImmediatePropagation(); closeMenu(); } }, true); // the menu only, not the selection
  window.addEventListener("blur", closeMenu);
  tree.addEventListener("scroll", closeMenu);
  /** F2, a double-click or the menu's Rename: the row's name becomes a field, its text selected */
  function startRename(path: string) {
    const why = h.keepsName(path);
    if (why) { showMsg(`not renamed: ${why}`); return; }
    for (let p = h.world.byPath.get(path)?.parent ?? null, k = h.world.placed.length; p && k-- > 0; p = h.world.byPath.get(p)?.parent ?? null) open.add(p);
    search.value = ""; renaming = path; draft = path.split("/").pop()!; renderTree();
    const i = rows.get(path)?.querySelector("input.rn") as HTMLInputElement | null;
    if (i) { i.focus(); i.select(); rows.get(path)!.scrollIntoView({ block: "nearest" }); }
  }

  // inspector
  const right = el("div", "ed ed-right");
  const tabs = el("div", "ed-tabs");
  const paneT = el("div"), paneM = el("div"), paneL = el("div"), paneC = el("div");
  installNumberScrub(); // Unity's drag on a number field or its label (editor/scrub.ts)
  // Unity's fold on each component (Tyler, 2026-11-26: the Inspector grew long once an object had a Sprite Renderer, a
  // Sprite Mask and more): a heading's arrow (or the heading itself) folds what is under it, up to the next heading; the
  // fold is per kind of component (as Unity keeps it), remembered in this browser. Headings are made again whenever a
  // part of the Inspector is drawn, so each is fitted with its arrow as it appears
  {
    const KEY = "pk-ed-folds";
    let folds: Record<string, boolean> = {};
    try { folds = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, boolean>; } catch { /* none kept */ }
    const nameOf = (hd: HTMLElement) => (hd.dataset.fold ??= (hd.textContent ?? "").replace(/[▾▸⋮●]/g, "").trim().toLowerCase());
    /** what a heading folds: its siblings up to the next heading, or a block that holds one (the Transform's heading
     * folds its fields, not the components below them) */
    const under = (hd: HTMLElement) => { const out: HTMLElement[] = []; for (let n = hd.nextElementSibling; n && n.tagName !== "H4" && !n.querySelector("h4"); n = n.nextElementSibling) out.push(n as HTMLElement); return out; };
    // (each write only when it changes something: the arrow's text set again is a new text node, which this very observer
    // saw and answered by setting it again, for ever: the page froze on its first Inspector). The arrow is drawn by CSS from
    // an attribute, not text: the header's text stays the component's name (code and edit-check find headers by it; "▾"
    // in it hid the Animator from E7, E11, E18)
    const apply = (hd: HTMLElement) => {
      const f = !!folds[nameOf(hd)];
      for (const n of under(hd)) if (n.classList.contains("pk-folded") !== f) n.classList.toggle("pk-folded", f);
      const a = hd.querySelector(":scope > .pk-fold"), arrow = f ? "▸" : "▾", tip = f ? "folded: click to open" : "click to fold";
      if (a && a.getAttribute("data-arrow") !== arrow) a.setAttribute("data-arrow", arrow);
      if (hd.title !== tip) hd.title = tip;
    };
    const fit = (hd: HTMLElement) => {
      if (!hd.classList.contains("pk-foldable")) {
        hd.classList.add("pk-foldable");
        const a = el("span", "pk-fold"); a.setAttribute("data-arrow", "▾"); a.setAttribute("aria-hidden", "true"); hd.prepend(a);
        hd.addEventListener("click", (e) => {
          if ((e.target as Element).closest("button, input, select, label, a")) return; // its own controls keep their clicks
          const k = nameOf(hd); folds[k] = !folds[k];
          try { localStorage.setItem(KEY, JSON.stringify(folds)); } catch { /* this page only */ }
          for (const other of paneT.querySelectorAll<HTMLElement>("h4.pk-foldable")) if (nameOf(other) === k) apply(other);
        });
      }
      apply(hd);
    };
    new MutationObserver(() => { for (const hd of paneT.querySelectorAll<HTMLElement>("h4")) fit(hd); }).observe(paneT, { childList: true, subtree: true });
  }
  // no Effects tab: the particles are FX objects in the hierarchy (their Particle System under the Transform), the camera
  // moves sit under the Main Camera
  const tabList: [HTMLButtonElement, HTMLElement][] = ([["Transform", paneT], ["Material", paneM], ["Lighting", paneL], ["Config", paneC], ...(h.extraTabs ?? [])] as [string, HTMLElement][]).map(([label, pane]) => [el("button", "", label), pane]);
  const showTab = (i: number) => tabList.forEach(([b, pane], j) => { b.classList.toggle("on", i === j); pane.style.display = i === j ? "" : "none"; });
  tabList.forEach(([b], i) => { b.onclick = () => showTab(i); tabs.append(b); });
  showTab(0);
  right.append(tabs, paneT, paneM, paneL, paneC, ...(h.extraTabs ?? []).map(([, p]) => p));
  // the right panel's dock (floatwin.ts dockHub): a window let go over the Inspector docks as a tab beside it (Unity's tab
  // group); the tab strip shows while one is docked, the Inspector's tab gives the Inspector back
  const rtabs = el("div", "ed-rtabs"), inspTab = el("span", "on", "Inspector"), rarea = el("div", "ed-rarea");
  inspTab.title = "the Inspector"; rtabs.append(inspTab); right.prepend(rtabs); right.append(rarea);
  const rdocks = new Map<string, { tab: HTMLElement; win: HTMLElement }>(); let ractive = "";
  // the tab shown, kept for a reload (the windows dock again as the page starts: the Inspector stays in front unless a
  // window's tab was)
  const RKEY = "pk-rdock-active", loaded = performance.now();
  let rkept = ""; try { rkept = sessionStorage.getItem(RKEY) ?? ""; } catch { /* the Inspector */ }
  const rshow = (id: string) => {
    ractive = rdocks.has(id) ? id : "";
    try { sessionStorage.setItem(RKEY, ractive); } catch { /* this page only */ }
    right.classList.toggle("rwin", !!ractive); right.classList.toggle("rtabs-on", rdocks.size > 0); inspTab.classList.toggle("on", !ractive);
    for (const [k, d] of rdocks) { d.win.style.display = k === ractive ? "" : "none"; d.tab.classList.toggle("on", k === ractive); }
  };
  inspTab.onclick = () => rshow("");
  const rightDock: DockApi = {
    add(id, label, win, onTabDown, onClose) {
      rightDock.remove(id);
      const tab = el("span", "", label), x = el("span", "dx", "×");
      x.title = `close the ${label} window`; tab.title = `${label}: drag the tab out of the panel to float the window`;
      tab.append(x);
      x.onpointerdown = (e) => e.stopPropagation(); x.onclick = (e) => { e.stopPropagation(); onClose(); };
      tab.onpointerdown = (e) => { rshow(id); onTabDown(e); };
      rtabs.append(tab); rarea.append(win); rdocks.set(id, { tab, win }); rshow(ractive);
    },
    remove(id) {
      const d = rdocks.get(id); if (!d) return;
      d.tab.remove(); d.win.remove(); d.win.style.display = ""; rdocks.delete(id);
      rshow(ractive === id ? "" : ractive);
    },
    show: (id) => { if (performance.now() - loaded < 4000 && id !== rkept) return; rshow(id); },
    over(x, y) { const r = right.getBoundingClientRect(); return r.width > 0 && x >= r.left - 4 && x <= r.right && y >= r.top && y <= r.bottom; },
    mark(on) { right.classList.toggle("dock-target", on); },
  };

  // the title: Unity's name field at the top of the Inspector (one object; read only, with why, when it keeps its name)
  const title = el("div"); const pathEl = el("div", "path");
  const nameIn = el("input", "ed-name"), titleNote = el("span", "pf");
  let namePath = "";
  nameIn.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") nameIn.blur(); else if (e.key === "Escape") { nameIn.value = namePath.split("/").pop()!; nameIn.blur(); } };
  nameIn.onchange = () => { const path = namePath; void h.onRename(path, nameIn.value).then((ok) => { if (!ok && namePath === path) nameIn.value = path.split("/").pop()!; }); };
  const grid = el("div", "ed-grid");
  const fields: Record<string, HTMLInputElement[]> = {};
  for (const [k, label] of [["pos", "Position"], ["rot", "Rotation °"], ["scl", "Scale"]]) {
    grid.append(el("span", "", label));
    // (finding cf, 2026-12-08: each field named as Unity's, "Position X"…, for a screen reader and a test)
    fields[k] = [0, 1, 2].map((ax) => { const i = el("input"); i.type = "number"; i.step = k === "rot" ? "1" : "0.1"; i.setAttribute("aria-label", `${label.replace(" °", "")} ${"XYZ"[ax]}`); grid.append(i); return i; });
  }
  // Unity's tints on the Transform fields while the Animation window is open: blue a value the clip keys (red while Record
  // is on), yellow one changed from the clip at the playhead or by Adjust; none with the window closed (a few times a second)
  const TINT = { anim: "rgba(70, 135, 230, .38)", rec: "rgba(225, 70, 70, .42)", edit: "rgba(232, 178, 40, .42)" } as const;
  const tintNow: Record<string, string> = {};
  window.setInterval(() => {
    const t = h.fieldTint?.() ?? null;
    for (const k of ["pos", "rot", "scl"] as const) fields[k].forEach((i, ax) => {
      const v = t?.[k][ax] ?? null, key = `${k}${ax}`, bg = v ? TINT[v] : "";
      if (tintNow[key] === bg) return;
      tintNow[key] = bg; i.style.background = bg; i.dataset.tint = v ?? "";
      i.title = v === "anim" ? "animated: the clip in the Animation window keys this value" : v === "rec" ? "recording: the clip keys this value, a change is keyed at the playhead" : v === "edit" ? "changed: differs from the clip at the playhead (or Adjust's change), not keyed" : "";
    });
  }, 120);
  const parentBtn = el("button", "", "Select parent (↑)"); parentBtn.onclick = h.onSelectParent;
  const frameBtn = el("button", "", "Frame (F)"); frameBtn.onclick = h.onFrame;
  // an instance left on an older copy of its prefab (an Apply given to one instance only): the way to take the newer one
  const updBtn = el("button", "", "Update from prefab"); updBtn.style.display = "none";
  // Unity's Overrides dropdown: everything this instance changes on its prefab, with Revert and Apply per object
  const ovBtn = el("button", "", "Overrides"); ovBtn.style.display = "none";
  ovBtn.title = "what this instance changes on its prefab: the prefab's value beside this instance's, Revert or Apply each";
  const btns = el("div"); btns.style.display = "flex"; btns.style.gap = "6px"; btns.style.marginTop = "8px"; btns.append(parentBtn, frameBtn, updBtn, ovBtn);
  const showOverrides = (path: string) => {
    const rows = h.overridesList?.(path) ?? [];
    const box = el("div"); box.style.cssText = "min-width:380px;max-width:560px;max-height:60vh;overflow:auto;padding:4px 2px";
    if (!rows.length) box.append(el("div", "", "Nothing of this instance differs from its prefab."));
    for (const r of rows) {
      const head = el("div"); head.style.cssText = "display:flex;align-items:center;gap:8px;padding:4px 8px 2px;border-top:1px solid #2c333a";
      const name = el("b", "", r.name); name.style.cssText = "flex:1 1 auto;min-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#e8ecef";
      head.append(name);
      for (const a of h.overrideMenu(r.path)) {
        const b = el("button", "small", a.label.replace(/ .*/, "")); // Revert / Apply
        b.style.cssText = "width:auto;flex:none;justify-content:center;border:1px solid #3d464f;padding:2px 10px";
        b.title = a.label; b.disabled = !!a.off; if (a.off) b.title = `not now: ${a.off}`;
        b.onclick = () => { closeMenu(); a.run(); };
        head.append(b);
      }
      box.append(head);
      for (const it of r.items) {
        const line = el("div"); line.style.cssText = "display:grid;grid-template-columns:130px 1fr 12px 1fr;gap:6px;align-items:center;padding:1px 8px 1px 18px;font-size:11px";
        const was = el("span", "", it.was), now = el("span", "", it.now);
        was.style.cssText = "color:#8a96a3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"; was.title = it.was;
        now.style.cssText = "color:#8ab4e8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"; now.title = it.now;
        line.append(el("span", "", it.label), was, el("span", "", "\u2192"), now);
        box.append(line);
      }
    }
    const foot = el("div"); foot.style.cssText = "display:flex;gap:6px;justify-content:flex-end;padding:8px 8px 2px;border-top:1px solid #2c333a";
    for (const a of h.overrideMenu(path)) { const b = el("button", "small", a.label); b.style.cssText = "width:auto;flex:none;justify-content:center;border:1px solid #3d464f;padding:3px 10px"; b.disabled = !!a.off; if (a.off) b.title = `not now: ${a.off}`; b.onclick = () => { closeMenu(); a.run(); }; foot.append(b); }
    box.append(foot);
    const r = ovBtn.getBoundingClientRect(); popup([box], Math.max(8, r.right - 520), r.bottom + 4);
  };
  // several objects selected: Align (on the active one) and Distribute (between the two outermost), a row each axis
  const alignBox = el("div", "ed-align"); alignBox.style.cssText = "display:none;margin-top:8px;border-top:1px solid #2c333a;padding-top:6px";
  {
    const g = el("div"); g.style.cssText = "display:grid;grid-template-columns:18px repeat(3, minmax(0,1fr)) minmax(0,1.2fr);gap:4px;align-items:center";
    const words = [["Left", "Centre", "Right"], ["Bottom", "Middle", "Top"], ["Back", "Centre", "Front"]], E = ["min", "center", "max"] as const;
    for (const i of [0, 1, 2] as const) {
      g.append(el("span", "", "XYZ"[i]));
      words[i].forEach((w, j) => { const b = el("button", "", w); b.className = `al-${"xyz"[i]}${E[j]}`; b.title = `Align ${"XYZ"[i]}: the selection's ${w.toLowerCase()} on the active object's (the one selected last)`; b.onclick = () => h.onAlign?.(i, E[j]); g.append(b); });
      const d = el("button", "", "Distribute"); d.className = `di-${"xyz"[i]}`; d.title = `Distribute along ${"XYZ"[i]}: the objects between the two outermost spread out, their centres the same distance apart (three or more; Alt-click: the gaps the same)`;
      d.onclick = (e) => h.onDistribute?.(i, e.altKey); g.append(d);
    }
    alignBox.append(el("h4", "", "Align & Distribute"), g);
  }
  const empty = el("div", "", "Nothing selected. Click an object in the view or the hierarchy.");
  const uiSlot = el("div"); let uiChosen = false;
  empty.style.color = "#9aa5b0";
  const activeRow = el("div"); activeRow.style.display = "flex"; activeRow.style.gap = "6px"; activeRow.style.alignItems = "center"; activeRow.style.marginTop = "6px";
  const activeBox = el("input"); activeBox.type = "checkbox"; activeBox.style.width = "auto";
  activeBox.onchange = () => h.onActive(activeBox.checked);
  { const l = el("label"); l.style.cssText = "display:flex;gap:6px;align-items:center"; l.append(activeBox, document.createTextNode("Active (saved default)")); activeRow.append(l); }
  // Unity's Static box, at the right of the same row
  const staticLabel = el("label"); staticLabel.style.cssText = "display:flex;gap:6px;align-items:center;margin-left:auto";
  const staticBox = el("input"); staticBox.type = "checkbox"; staticBox.style.width = "auto"; staticBox.dataset.field = "static";
  staticLabel.title = "Unity's Static (Contribute GI): lit by the baked lightmap and part of what the bake sees (its shadows, its occlusion). Generate Lighting in the Lighting tab bakes it";
  staticBox.onchange = () => h.onStatic?.(staticBox.checked);
  staticLabel.append(staticBox, document.createTextNode("Static"));
  activeRow.append(staticLabel);
  const activeWarn = el("div", "ed-warn");
  const noteEl = el("div"); noteEl.style.color = "#9aa5b0"; noteEl.style.fontSize = "11px"; noteEl.style.margin = "4px 0";
  // the game camera's sizes (the config values; Unity's camera Size is the half height) and the shots legend
  const camBlock = el("div");
  camBlock.append(el("h4", "", "Game camera"));
  const camGrid = el("div", "ed-cfg");
  // the same config values as the Config tab: an edit here shows there, and one there (or an undo) shows here
  const camInputs: [string, HTMLInputElement][] = [];
  const refreshCam = () => { for (const [k, i] of camInputs) if (document.activeElement !== i) i.value = String(h.config[k]); };
  for (const [k, label] of h.cameraKeys) {
    const i = el("input"); i.type = "number"; i.step = "any"; i.value = String(h.config[k]);
    // (the game frame resized as it is typed or dragged; one undo step when let go)
    liveField(i, () => h.config[k] as number, (n, live) => { h.onConfig(k, n, live); h.onCameraSize(); if (!live) buildConfig(); });
    camGrid.append(el("span", "", label), i); camInputs.push([k, i]);
  }
  camBlock.append(camGrid, el("h4", "", "Shots (footprints on the ground)"));
  for (const sh of h.shots) { const r = el("div"); r.innerHTML = `<span style="display:inline-block;width:10px;height:10px;background:${sh.color};margin-right:6px"></span>`; r.append(document.createTextNode(sh.name)); camBlock.append(r); }
  const shotsBtn = el("button", "", "Show / hide footprints"); shotsBtn.style.marginTop = "6px"; shotsBtn.onclick = h.onToggleShots;
  camBlock.append(shotsBtn);
  camBlock.style.display = "none";
  // the selection's colliders (its zones): what the game does with each, its layer, Unity's Is Trigger, centre and size
  const colBlock = el("div"); colBlock.style.display = "none";
  // a character's Rig (Unity's Avatar: Humanoid or Generic; Rig Builder: IK on the hands and feet): set up, FK only, removed
  const rigBlock = el("div"); rigBlock.style.display = "none";
  let avatarOpen: string | null = null; // the object whose Configure Avatar table is open
  /** the parts' table: a part (a click selects its bone), its bone to choose (or none); required parts starred and
   * marked when empty, a bone given to two parts marked; Auto (the names' reading), Apply (saved), Cancel */
  const avatarTable = (path: string): HTMLElement | null => {
    const info = h.avatarInfo!(path); if (!info) return null;
    const box = el("div", "ed-avatar"); box.style.cssText = "border:1px solid #3d464f;border-radius:4px;padding:6px;margin-top:4px;display:flex;flex-direction:column;gap:3px";
    const words = (r: string) => r.replace(/([a-z])([A-Z])/g, "$1 $2");
    const sels = new Map<string, HTMLSelectElement>(), rows = new Map<string, HTMLElement>();
    const note = el("div", "", ""); note.style.cssText = "font-size:11px;color:#9aa5b0";
    const check = () => {
      const used = new Map<string, number>(); for (const sl of sels.values()) if (sl.value) used.set(sl.value, (used.get(sl.value) ?? 0) + 1);
      let missing = 0, twice = 0;
      for (const r of info.roles) {
        const sl = sels.get(r.role)!, row = rows.get(r.role)!, empty = r.required && !sl.value, dup = !!sl.value && (used.get(sl.value) ?? 0) > 1;
        if (empty) missing++; if (dup) twice++;
        row.style.background = empty ? "rgba(224,160,80,.18)" : dup ? "rgba(224,80,80,.18)" : sl.value !== (r.auto ?? "") ? "rgba(79,134,192,.16)" : "";
      }
      note.textContent = missing ? `${missing} required part${missing === 1 ? "" : "s"} without a bone: not a humanoid yet` : twice ? `${twice} parts share a bone: give each its own` : "Every required part has its bone";
      note.style.color = missing || twice ? "#e0a050" : "#8fd08f";
    };
    for (const r of info.roles) {
      const row = el("div"); row.style.cssText = "display:grid;grid-template-columns:104px minmax(0,1fr);gap:4px;align-items:center;border-radius:3px;padding:0 2px";
      const lab = el("span", "", words(r.role) + (r.required ? " *" : "")); lab.style.cssText = "cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
      lab.title = `${words(r.role)}${r.required ? " (required)" : ""}: click to select its bone in the scene${r.auto ? ` · its name reads as ${r.auto}` : ""}`;
      const sl = el("select") as HTMLSelectElement; sl.className = `av-${r.role}`; sl.style.cssText = "min-width:0;width:100%;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px";
      sl.append(new Option("— None —", ""));
      for (const b of info.bones) sl.append(new Option(`${"\u00a0\u00a0".repeat(Math.min(b.depth, 12))}${b.name}`, b.name));
      sl.value = r.bone ?? "";
      sl.onchange = check; lab.onclick = () => { if (sl.value) h.selectBoneNamed?.(path, sl.value); };
      row.append(lab, sl); box.append(row); sels.set(r.role, sl); rows.set(r.role, row);
    }
    const bar = el("div"); bar.style.cssText = "display:flex;gap:6px;justify-content:flex-end;margin-top:4px";
    const auto = el("button", "", "Auto"), cancel = el("button", "", "Cancel"), apply = el("button", "on", "Apply");
    auto.title = "every part as the bones' names read (what is set by hand dropped; Apply saves it)";
    auto.onclick = () => { for (const r of info.roles) sels.get(r.role)!.value = r.auto ?? ""; check(); };
    cancel.onclick = () => { avatarOpen = null; renderRig(path); };
    apply.onclick = async () => {
      const roles: Record<string, string | null> = {}; for (const [k, sl] of sels) roles[k] = sl.value || null;
      apply.disabled = true; const ok = await h.onAvatar!(path, roles); apply.disabled = false;
      if (ok) { avatarOpen = null; renderRig(path); }
    };
    bar.append(auto, cancel, apply);
    box.append(note, bar); check();
    return box;
  };
  const renderRig = (path: string | null) => {
    rigBlock.textContent = "";
    const r = path && h.rigInfo ? h.rigInfo(path) : null;
    rigBlock.style.display = r ? "" : "none";
    if (!r || !path) return;
    rigBlock.append(el("h4", "", "Rig"));
    const g = el("div", "ed-grid"), wide = (x: HTMLElement) => { x.style.gridColumn = "2 / -1"; return x; };
    const kind = wide(el("span", "", r.humanoid ? `Humanoid (${r.found} of ${r.of} parts)` : `Generic (not a humanoid: no ${r.missing.slice(0, 3).join(", ")}${r.missing.length > 3 ? "…" : ""})`));
    kind.title = r.humanoid ? "its bones read as Unity's humanoid parts (hips, spine, head, arms, hands, legs, feet)" : `missing: ${r.missing.join(", ")}`;
    const state = wide(el("span", "", r.ik === null ? "no rig: IK on the bones named hand / foot" : r.ik.length ? `IK on ${r.ik.join(", ")}; FK on the rest` : "FK only (no IK)"));
    state.style.color = r.ik === null ? "#9aa5b0" : "#c9d1d8";
    const btns = wide(el("div")); btns.style.cssText += ";display:flex;gap:6px;flex-wrap:wrap";
    if (r.humanoid) {
      const a = el("button", "", "Set up IK + FK"), b = el("button", "", "FK only");
      a.classList.toggle("on", !!r.ik?.length); b.classList.toggle("on", r.ik !== null && !r.ik.length);
      a.title = "a Target and a Hint on each hand and foot, the feet planted while the body moves; the other bones turned (FK); saved at once";
      b.title = "the bones turned one by one, no IK handles; saved at once";
      a.onclick = () => h.onRig!(path, "ikfk"); b.onclick = () => h.onRig!(path, "fk");
      btns.append(a, b);
    }
    if (r.ik !== null) { const c = el("button", "", "Remove"); c.title = "the rig file deleted (saved at once): IK by the bones' names again"; c.onclick = () => h.onRig!(path, "remove"); btns.append(c); }
    // Configure Avatar (Unity's): the parts and their bones, chosen by hand where the names say nothing (or say wrong)
    if (h.avatarInfo && h.onAvatar) {
      const cfg = el("button", "cfg", avatarOpen === path ? "Close Avatar" : "Configure Avatar…");
      cfg.title = "each body part's bone (hips, spine, head, arms, hands, legs, feet): read from the bones' names, set by hand where they are wrong or say nothing; Apply saves them in the rig file";
      cfg.onclick = () => { avatarOpen = avatarOpen === path ? null : path; renderRig(path); };
      const k2 = el("div"); k2.style.cssText = "display:flex;gap:6px;align-items:center;flex-wrap:wrap"; k2.append(kind, cfg);
      g.append(el("span", "", "Avatar"), wide(k2), el("span", "", "Rig"), state);
    } else g.append(el("span", "", "Avatar"), kind, el("span", "", "Rig"), state);
    if (btns.childElementCount) g.append(el("span", "", ""), btns);
    if (avatarOpen === path && h.avatarInfo) { const box = avatarTable(path); if (box) g.append(wide(box)); }
    // a humanoid's pose: its arms down from a T-pose (a T-posed character is said so)
    if (r.humanoid && h.onPose) {
      const pb = wide(el("div")); pb.style.cssText += ";display:flex;gap:6px;flex-wrap:wrap";
      const sp = el("button", "", "Stand Pose"), sc = el("button", "", "Make Stand Clip");
      sp.title = "the arms down at its sides, the elbows a little bent (with Record on in the Animation window: keyed at the playhead); ⌘Z takes it back";
      sc.title = "a clip of its own with the arms down from its rest pose (one key), the Animator's default when it has none: the game shows it standing";
      sp.onclick = () => h.onPose!(path, "stand"); sc.onclick = () => h.onPose!(path, "clip");
      pb.append(sp, sc);
      g.append(el("span", "", "Pose"), pb);
      // how far the arms stand out from the body (Stand Pose and its clip; a click on Stand Pose again shows a new angle)
      if (h.armsOut && h.setArmsOut) {
        const row = wide(el("div")); row.style.cssText += ";display:flex;gap:6px;align-items:center";
        const sl = el("input") as HTMLInputElement, val = el("span", "", `${h.armsOut()}°`);
        sl.type = "range"; sl.min = "0"; sl.max = "45"; sl.step = "1"; sl.value = String(h.armsOut()); sl.className = "arms"; sl.style.flex = "1";
        sl.title = "the arms' angle out from the body for Stand Pose and Make Stand Clip: 0 along the body, 45 well apart";
        sl.oninput = () => { h.setArmsOut!(Number(sl.value)); val.textContent = `${sl.value}°`; };
        sl.onchange = () => { if (h.onPose) h.onPose(path, "stand"); }; // let go: the pose shown at that angle (⌘Z takes it back)
        row.append(sl, val);
        g.append(el("span", "", "Arms out"), row);
      }
      if (r.tpose) { const t = wide(el("span", "tpose", "It stands in a T-pose (arms out): Stand Pose brings the arms down, Make Stand Clip keeps it for the game")); t.style.color = "#e0a050"; g.append(el("span", "", ""), t); }
    }
    rigBlock.append(g);
  };
  // Unity's animation preview for the object: its clips, Play / Stop, loop, speed, a time bar (nothing saved)
  const animBlock = el("div"); animBlock.style.display = "none";
  let animFor = "";
  const renderAnim = (path: string | null) => {
    const list = path ? h.animClips(path) : [];
    animFor = path ?? ""; animBlock.textContent = ""; animBlock.style.display = list.length ? "" : "none";
    if (!list.length) return;
    animBlock.append(el("h4", "", "Animation"));
    const note = el("div", "", "a preview of its clips, in the edit view only: Stop, another object or Save put the pose back"); note.style.cssText = "color:#9aa5b0;font-size:11px;margin-bottom:4px";
    const g = el("div", "ed-grid");
    // a character: the clip it plays from the game's start (saved; Unity's Animator default state)
    const sc = path ? h.startClip(path) : null;
    if (sc?.animator) {
      // the Animator plays it (Unity's: an Animator's default state, not a start clip)
      const note = el("span", "", `the Animator: ${sc.animator.default ?? "no default state"} (${sc.animator.controller}.controller)`);
      note.style.cssText = "grid-column:2 / -1;color:#c9d1d8"; note.title = "an Animator plays this character: its default state from the game's start (Inspector › Animator, the Animator window); the start clip below is not used";
      g.append(el("span", "", "Plays at start"), note);
    } else if (sc) {
      const pick = el("select") as HTMLSelectElement; pick.style.cssText = "grid-column:2 / -1;font:inherit;background:#12161a;color:inherit;border:1px solid #3d464f;border-radius:3px";
      pick.append(new Option("(none: the game's code plays one)", ""), ...sc.clips.map((c) => new Option(c, c)));
      pick.value = sc.value ?? ""; pick.title = "looped from the game's start; the edit view shows its first frame (saved at once)";
      pick.onchange = () => h.onStartClip(path!, pick.value || null);
      g.append(el("span", "", "Plays at start"), pick);
    }
    const clip = el("select"); clip.style.cssText = "grid-column:2 / -1;font:inherit;background:#12161a;color:inherit;border:1px solid #3d464f;border-radius:3px";
    for (const c of list) clip.append(new Option(`${c.name}  (${c.seconds.toFixed(2)} s${c.matched < c.of ? `, ${c.matched} of ${c.of} nodes` : ""})`, c.name));
    const play = el("button", "", "▶ Play"), stop = el("button", "", "■ Stop");
    const loop = el("input") as HTMLInputElement; loop.type = "checkbox"; loop.checked = true; loop.style.width = "auto";
    const loopWrap = el("label"); loopWrap.style.cssText = "display:flex;gap:6px;align-items:center;color:#9aa5b0"; loopWrap.append(loop, "Loop");
    const speed = el("input") as HTMLInputElement; speed.type = "number"; speed.step = "0.1"; speed.min = "0.1"; speed.value = "1"; speed.style.gridColumn = "2 / -1"; speed.title = "1 = the clip's own speed";
    const bar = el("input") as HTMLInputElement; bar.type = "range"; bar.min = "0"; bar.step = "0.01"; bar.style.cssText = "grid-column:2 / -1;width:100%";
    const time = el("span", "", "—"); time.style.cssText = "grid-column:2 / -1;color:#9aa5b0;font-size:11px";
    const btns = el("div"); btns.style.cssText = "grid-column:2 / -1;display:flex;gap:6px;align-items:center"; btns.append(play, stop, loopWrap);
    g.append(el("span", "", "Clip"), clip, el("span", "", ""), btns, el("span", "", "Speed"), speed, el("span", "", "Time"), bar, el("span", "", ""), time);
    play.onclick = () => h.onAnimPlay(clip.value, loop.checked, Math.max(0.1, Number(speed.value) || 1));
    stop.onclick = () => h.onAnimStop();
    bar.oninput = () => h.onAnimSeek(Number(bar.value));
    animBlock.append(note, g);
    const tick = () => {
      if (!animBlock.isConnected || animFor !== path) return;
      const s = h.animState();
      if (s && s.path === path) { bar.max = String(s.length); if (document.activeElement !== bar) bar.value = String(s.t); time.textContent = `${s.name}: ${s.t.toFixed(2)} / ${s.length.toFixed(2)} s${s.playing ? "" : " (paused)"}`; stop.disabled = false; }
      else { time.textContent = "stopped"; stop.disabled = true; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  // an FX object: Unity's Particle System component under its Transform: Play / Stop and the particles' modules
  const fxBlock = el("div"); fxBlock.style.display = "none";
  let fxPath: string | null = null, fxOthers = 0;
  // Unity's Particle Effect overlay: the particles alive now against what the numbers ask for, four times a second
  let fxStat: (() => void) | null = null;
  window.setInterval(() => fxStat?.(), 250);
  const buildFx = () => {
    fxBlock.textContent = ""; fxStat = null;
    const f = fxPath ? h.fxFields(fxPath) : null;
    fxBlock.style.display = f ? "" : "none";
    if (!f || !fxPath) return;
    const path = fxPath, name = path.split("/").pop()!;
    const def = f as unknown as ParticleDef, m = def.main;
    const head = el("div"); head.style.cssText = "display:flex;gap:8px;align-items:center;margin-top:12px;padding-top:8px;border-top:2px solid #3d464f";
    const t = el("span", "", "Particle System"); t.style.cssText = "font-weight:600;flex:1;color:#ffb347";
    const b = el("button");
    const label = () => { const on = h.fxRunning(path); b.textContent = on ? "Stop" : "Play"; b.classList.toggle("on", on); b.title = on ? "Unity's Stop: no new particles" : "Unity's Restart: from the start"; };
    b.onclick = () => { h.onFxPlay(path); label(); };
    head.append(t, b, dots("particles")); fxBlock.append(head);
    // several FX objects selected: this form is the active one's, and an edit goes to each (Unity's multi-object editing)
    if (fxOthers > 0) { const n = el("div", "", `Editing ${fxOthers + 1} FX objects: the values shown are ${name}'s; a change goes to all of them`); n.style.cssText = "color:#f0c65a;font-size:11px;margin-top:4px"; fxBlock.append(n); }
    const note = el("div", "", m.playOnAwake ? "Selected, it plays here; Play On Awake starts it with the game." : "Selected, it plays here; the game's code plays it (by its path or name).");
    note.style.cssText = "color:#8a96a3;font-size:11px;margin:4px 0 6px";
    fxBlock.append(note);
    // Unity's Particle Effect overlay, in words: the particles alive and the clock against what the numbers ask for
    const stat = el("div", "ed-fxstat"); stat.style.cssText = "font-size:11px;margin:0 0 6px;padding:4px 6px;border-radius:3px;background:#12161a";
    fxStat = () => {
      const { alive: n, time } = h.fxStats(path), max = m.maxParticles, [l0, l1] = range(m.startLifetime), life = (l0 + l1) / 2;
      const rate = def.emission.enabled ? def.emission.rateOverTime : 0, burst = def.emission.enabled ? def.emission.bursts.reduce((s, x) => s + range(x.count)[1] * Math.max(1, x.cycles), 0) : 0;
      const want = [rate && `about ${Math.round(rate * Math.min(life, m.looping ? life : m.duration))} at once (Rate ${rate}/s × ${Math.round(life * 10) / 10} s)`, burst && `bursts ${burst}`].filter(Boolean).join(" + ") || "no emission";
      const full = max > 0 && n >= max;
      stat.textContent = `Particles: ${n} · Playback Time ${Math.max(0, Math.round(time * 10) / 10)} s · ${want} · Max Particles ${max}${full ? " · at the limit: no more are born until some die (raise Max Particles)" : ""}`;
      stat.style.color = full ? "#f0a050" : "#c9d1d8";
      label(); // a one-shot that finished says Play again
    };
    fxStat();
    fxBlock.append(stat);
    // the effect's name (its topmost FX object) says FX_…; the systems under it keep their own (Smoke, Fire)
    let underFx = false;
    for (let q = h.world.byPath.get(path)?.parent ?? null; q; q = h.world.byPath.get(q)?.parent ?? null) { const w = h.world.byPath.get(q); if (w?.source?.particles || w?.prefabSource?.particles) underFx = true; }
    if (!underFx && !name.startsWith("FX_")) { const w = el("div", "", `Name FX objects FX_… (FX_Cloud, FX_Smoke) so they read as effects; this one is ${name}.`); w.style.cssText = "color:#f0a050;font-size:11px;margin-bottom:6px"; fxBlock.append(w); }
    const g = el("div");
    particlesForm(g, def, name, { textures: h.textures, sortingLayers: h.sortingLayers?.(), children: h.fxChildren(path), meshes: h.meshNames(), nodes: h.nodePaths(), colliders: h.colliderPaths(), mixed: fxOthers ? h.fxMixed(path) : undefined, changed: (live) => { h.onFxEdit(path, live); label(); } });
    fxBlock.append(g);
    label();
  };
  // Unity's Mesh Renderer: the object's mesh and its material, picked here or dropped from the Project panel
  const rendBlock = el("div"); rendBlock.style.display = "none";
  const spriteBlock = el("div"); spriteBlock.style.display = "none";
  const textBlock = el("div", "ed-text"); textBlock.style.display = "none";
  const maskBlock = el("div"); maskBlock.style.display = "none";
  /** Unity's Sprite field (a Sprite Renderer's, a Sprite Mask's): a small picture of the image, a menu of the project's
   * textures and the built-in Square, a drop target for a texture dragged from the Project panel */
  const spriteField = (cur: string | null, locked: boolean, title: string, pickIt: (name: string) => void) => {
    const row = el("div"); row.style.cssText = "grid-column:2 / -1;display:flex;gap:4px;align-items:center;min-width:0";
    const urls = h.spriteUrls ?? h.textures ?? {}, names = Object.keys(urls).sort((a, b) => a.localeCompare(b));
    const pic = el("span"); pic.style.cssText = "flex:none;width:22px;height:22px;border:1px solid #3d464f;border-radius:3px;background:#12161a center/contain no-repeat";
    if (cur && urls[cur]) pic.style.backgroundImage = `url("${urls[cur]}")`; else if (cur === "Square") pic.style.background = "#fff";
    const pick = el("select") as HTMLSelectElement; pick.style.cssText = "flex:1;min-width:0;font:inherit;background:#12161a;color:#e8ecef;border:1px solid #3d464f;border-radius:3px";
    if (cur === null) pick.append(new Option("— (they differ)", ""));
    else if (!urls[cur] && cur !== "Square") pick.append(new Option(`${cur} (not in assets/textures or assets/ui)`, cur));
    if (!urls.Square) pick.append(new Option("Square (built in)", "Square"));
    for (const n of names) pick.append(new Option(n, n));
    pick.value = cur ?? ""; pick.disabled = locked; pick.title = title;
    pick.onchange = () => { if (pick.value) pickIt(pick.value); };
    row.append(pic, pick);
    // a texture dragged from the Project panel and dropped on the row (the Inspector's own drop, before the window's)
    const takes = () => draggedAsset()?.kind === "texture" && !locked;
    row.addEventListener("dragenter", (e) => { if (takes()) { e.preventDefault(); row.style.outline = "1px solid #3b8eea"; } });
    row.addEventListener("dragover", (e) => { if (takes()) { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; row.style.outline = "1px solid #3b8eea"; } });
    row.addEventListener("dragleave", () => { row.style.outline = ""; });
    row.addEventListener("drop", (e) => { row.style.outline = ""; const a = draggedAsset(); if (a?.kind === "texture" && !locked) { e.preventDefault(); e.stopPropagation(); pickIt(a.name); } });
    return { row, pick };
  };
  /** a component's heading with Unity's Remove Component (its ⋮ menu here: one item) */
  const compHead = (text: string, locked: boolean, remove: () => void, lead?: HTMLElement) => {
    const head = el("h4", ""); head.style.cssText = "display:flex;align-items:center;gap:6px";
    if (lead) head.append(lead);
    const t = el("span", "", text); t.style.flex = "1"; head.append(t);
    const dots = el("button", "", "⋮"); dots.style.cssText = "flex:none;width:auto;padding:0 6px"; dots.title = `${text}: Remove Component`; dots.disabled = locked;
    dots.onclick = () => { const r = dots.getBoundingClientRect(); popup([menuItem("Remove Component", "", remove, null)], r.left, r.bottom + 2); };
    head.append(dots); return head;
  };
  const animatorBlock = el("div"); animatorBlock.style.display = "none";
  const gridBlock = el("div", "ed-worldgrid"); gridBlock.style.display = "none";
  const audioBlock = el("div", "ed-audio"); audioBlock.style.display = "none";
  const codeLayersBlock = el("div", "ed-codelayers"); codeLayersBlock.style.display = "none";
  const compBlock = el("div", "ed-components"); compBlock.style.display = "none";
  // Unity's Inspector keeps its place when it is drawn again (finding bn: a field set drew the components again, a
  // warning line came or went above, every row moved under the pointer, the focus was lost and the next click or
  // typing went to another field). The field in use, or the one just clicked or tabbed to, is found again by its
  // component and key: it stays where it was on screen and keeps the focus and the caret
  type FieldId = { b: number; field: string; k: number };
  const FOCUSABLE = "input,select,textarea,button";
  const fieldId = (e: EventTarget | Element | null): FieldId | null => {
    if (!(e instanceof Element) || !compBlock.contains(e)) return null;
    const boxes = [...compBlock.children], b = boxes.indexOf(e.closest(".comp") as Element), fe = e.closest("[data-field]") as HTMLElement | null;
    if (b < 0 || !fe) return null;
    return { b, field: fe.dataset.field!, k: fe === e ? -1 : [...fe.querySelectorAll(FOCUSABLE)].indexOf(e) };
  };
  const fieldEl = (id: FieldId): HTMLElement | null => {
    const fe = [...(compBlock.children[id.b]?.querySelectorAll<HTMLElement>("[data-field]") ?? [])].find((x) => x.dataset.field === id.field) ?? null;
    return !fe || id.k < 0 ? fe : fe.querySelectorAll<HTMLElement>(FOCUSABLE)[id.k] ?? fe;
  };
  // (a press or a Tab starts before the field it leaves commits: what it goes to is kept while the button or the key is
  // down; on the window, first of all, as the number fields' drag (scrub.ts) lets the typed field go on its own press)
  let pressed: FieldId | null = null, tabbed: { id: FieldId; back: boolean } | null = null, repress: HTMLElement | null = null;
  addEventListener("pointerdown", (e) => { pressed = fieldId(e.target); repress = null; }, true);
  addEventListener("pointerup", (e) => {
    pressed = null;
    // pressed on a button or a box that was drawn again before it was let go: its click (the browser drops it)
    const r = repress; repress = null;
    if (r && r.isConnected && e.target instanceof Node && r.contains(e.target) && (r instanceof HTMLButtonElement || (r instanceof HTMLInputElement && (r.type === "checkbox" || r.type === "radio")))) r.click();
  }, true);
  addEventListener("pointercancel", () => { pressed = null; repress = null; }, true);
  addEventListener("keydown", (e) => { if (e.key === "Tab") { const id = fieldId(e.target); tabbed = id ? { id, back: e.shiftKey } : null; } }, true);
  addEventListener("keyup", (e) => { if (e.key === "Tab") tabbed = null; }, true);
  const keepPlace = (scroller: HTMLElement | null): (() => void) => {
    const act = document.activeElement, actId = fieldId(act);
    const how = pressed ? "press" : tabbed ? "tab" : actId ? "stay" : null;
    const id = how === "press" ? pressed : how === "tab" ? tabbed!.id : actId, tabBack = how === "tab" && tabbed!.back;
    if (how === "tab") tabbed = null;
    const old = id ? fieldEl(id) : null; if (!id || !old) return () => {};
    const top = old.getBoundingClientRect().top;
    const sel = how === "stay" && act instanceof HTMLInputElement && act.selectionStart !== null ? [act.selectionStart, act.selectionEnd ?? act.selectionStart] as const : null;
    return () => {
      const now = fieldEl(id); if (!now) return;
      if (scroller) scroller.scrollTop += now.getBoundingClientRect().top - top;
      if (how === "stay") {
        now.focus({ preventScroll: true });
        if (sel && now instanceof HTMLInputElement) try { now.setSelectionRange(sel[0], sel[1]); } catch { /* (a number field has no caret) */ }
      } else if (how === "press") {
        // (its counterpart is what the pointer is on now; a number field's press ends as typing in it, all of it chosen)
        if (now.matches(FOCUSABLE)) { now.focus({ preventScroll: true }); repress = now; if (now instanceof HTMLInputElement && now.type === "number") now.select(); }
        pressed = fieldId(now);
      } else {
        // the field after (or before, Shift+Tab) the one left, in the Inspector's order
        const all = [...compBlock.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => !(x as HTMLInputElement).disabled && x.tabIndex >= 0 && x.offsetParent !== null);
        const next = all[all.indexOf(now) + (tabBack ? -1 : 1)];
        next?.focus({ preventScroll: true });
        if (next instanceof HTMLInputElement && /^(text|search|number)$/.test(next.type)) try { next.select(); } catch { /* */ }
      }
    };
  };
  // Unity's Tag and Layer under the name, side by side: the tag a select (Add Tag… names a new one), the layer a select of
  // the named layers and the ones the scene uses (Other layer… any of the 32); the kit's layers are Unity's: 0 Default,
  // 5 UI (drawn over the scene), a collider's own; the Layers menu hides and locks them in the Scene view
  const tagRow = el("div"); tagRow.style.cssText = "display:none;gap:6px;align-items:center;margin-top:6px";
  const tagSel = el("select", "shape") as HTMLSelectElement; tagSel.style.cssText = "flex:1;min-width:0";
  const layerSel = el("select", "shape") as HTMLSelectElement; layerSel.style.cssText = "flex:1;min-width:0";
  layerSel.setAttribute("aria-label", "Layer"); tagSel.setAttribute("aria-label", "Tag");
  tagRow.append(el("span", "", "Tag"), tagSel, el("span", "", "Layer"), layerSel);
  const LAYER_NAMES: Record<number, string> = { 0: "Default", 1: "TransparentFX", 2: "Ignore Raycast", 4: "Water", 5: "UI" };
  layerSel.onchange = async () => {
    let v = layerSel.value;
    if (v === "+") {
      const t = (await askText("A layer number (0 to 31):", "", "Use"))?.trim(), n = Number(t);
      if (!t || !Number.isInteger(n) || n < 0 || n > 31) { layerSel.value = layerSel.dataset.now ?? "0"; return; }
      v = String(n);
    }
    if (v === "~") return;
    h.onObjectLayer?.(Number(v));
  };
  tagSel.onchange = async () => {
    let v: string | null = tagSel.value;
    if (v === "+") { const t = (await askText("A new tag:", "", "Add"))?.trim(); if (!t) { tagSel.value = tagSel.dataset.now ?? ""; return; } v = t; }
    h.onTag(v === "" ? null : v);
  };
  // a parent's scale (A3): an object under a scaled parent moves and sizes that many times over in the world (009's light
  // wall under the ×2 padlock showed twice as far out)
  const scaleNote = el("div", "scalenote"); scaleNote.style.cssText = "display:none;color:#f0c674;font-size:11px;margin:2px 0 4px";
  paneT.append(empty, uiSlot, title, pathEl, scaleNote, noteEl, activeRow, activeWarn, tagRow, heading("Local transform", "transform"), grid, btns, alignBox, rendBlock, gridBlock, spriteBlock, textBlock, maskBlock, compBlock, animatorBlock, codeLayersBlock, audioBlock, rigBlock, fxBlock, colBlock, animBlock, camBlock);
  let current: TransformNode | null = null, chosen: TransformNode[] = []; // the active object's node, the selection's
  const commit = (live = false) => {
    if (!current) return;
    const v = (k: string) => fields[k].map((i) => Number(i.value));
    const e = v("rot").map((d) => d / DEG);
    const q = Quaternion.FromEulerAngles(e[0], e[1], e[2]);
    h.onTransform({ pos: v("pos"), rot: [q.x, q.y, q.z, q.w], scl: v("scl") }, live);
  };
  // several selected: only the typed number, on each of them (an emptied field is not a value: it shows the dash again)
  // each key moves the object(s) at once (Tyler, 2026-11-25: "update khi nhập số liệu … không nên nhập rồi phải click chuột
  // hoặc enter"); leaving the field or Enter makes it one undo step, Escape puts them back
  let cancelling = false;
  for (const [k, list] of Object.entries(fields)) list.forEach((i, j) => {
    i.onchange = () => {
      if (cancelling) return;
      if (chosen.length < 2) { commit(); return; }
      const n = num(i.value);
      if (n === null) refresh(); else h.onTransformAll(k as "pos" | "rot" | "scl", j, n);
    };
    i.addEventListener("input", () => {
      const n = num(i.value);
      if (!current || n === null) return; // "-" or an emptied field: not a number yet
      if (chosen.length < 2) commit(true); else h.onTransformAll(k as "pos" | "rot" | "scl", j, n, true);
    });
    i.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !h.onTransformCancel) return;
      e.preventDefault(); e.stopPropagation();
      h.onTransformCancel(); cancelling = true; i.blur(); cancelling = false; refresh();
    });
  });

  // config: the project's config fields, applied on the play-test (the game reads most at start)
  const cfg = el("div", "ed-cfg"); cfg.style.gridTemplateColumns = "110px 1fr"; // as the Material tab
  const heads = new Map(h.configSections ?? []);
  // a Config edit also shows in the game camera's sizes (Transform tab), and resizes the camera when it is one of them
  const setCfg = (k: string, v: unknown, live = false) => { h.onConfig(k, v, live); refreshCam(); if (h.cameraKeys.some(([c]) => c === k)) h.onCameraSize(); };
  // the spec's order first (keys the config has), then the config's other keys as they come
  const cfgKeys = () => { const first = (h.configOrder ?? []).filter((k) => k in h.config); return [...first, ...Object.keys(h.config).filter((k) => !first.includes(k))]; };
  const buildConfig = () => { cfg.textContent = ""; for (const k of cfgKeys()) {
    const v = h.config[k];
    const head = heads.get(k);
    if (head) sectionHead(cfg, head);
    const label = h.configLabels?.[k] ?? humanize(k), hint = h.configHints?.[k];
    const tip = hint ? `${hint} (${k})` : k;
    // a number with a range: Unity's slider and the exact value (it is applied on the play-test, so a drag records once, at the end)
    const range = h.configRanges?.[k];
    if (typeof v === "number" && range) {
      const box: Record<string, unknown> = { [k]: v };
      sliderRow(cfg, box, k, label, range[0], range[1], (live) => setCfg(k, box[k], live), tip, h.configSteps?.[k]);
      continue;
    }
    const name = el("span", "", label); name.title = tip;
    if (hint) name.style.textDecoration = "underline dotted";
    cfg.append(name);
    const i = el("input"); i.title = tip;
    if (typeof v === "boolean") { i.type = "checkbox"; i.checked = v; i.style.width = "auto"; i.onchange = () => setCfg(k, i.checked); }
    else if (typeof v === "number") { i.type = "number"; i.value = String(v); i.step = String(h.configSteps?.[k] ?? "any"); liveField(i, () => h.config[k] as number, (n, live) => setCfg(k, n, live)); }
    // a list of numbers (prices per unlock): edited as "3, 6, 9" and saved back as numbers, not as one string
    else if (Array.isArray(v)) { i.value = v.join(", "); i.onchange = () => {
      const parts = i.value.split(",").map((x) => x.trim()).filter(Boolean);
      const out = typeof v[0] === "number" ? parts.map(num) : parts;
      if (out.some((x) => x === null)) { i.value = (h.config[k] as unknown[]).join(", "); return; } // one bad entry: nothing saved
      setCfg(k, out);
    }; }
    else { i.value = String(v); i.onchange = () => setCfg(k, i.value); }
    cfg.append(i);
  } };
  buildConfig();
  paneC.append(el("h4", "", "Config (applies on play-test)"), cfg);

  // lighting: the sun as layout.render.light stores it (the game reads euler, colour, intensity, shadow strength; the
  // ambient probe and reflections are Unity's bake, not edited here)
  const lightGrid = el("div", "ed-cfg");
  lightGrid.style.gridTemplateColumns = "110px 1fr";
  // the wind every swaying material shares (a material sways when its Material tab says so: Wind › Sways in Wind)
  const windGrid = el("div", "ed-cfg");
  windGrid.style.gridTemplateColumns = "110px 1fr";
  const buildLight = () => {
    lightGrid.textContent = ""; buildFields(lightGrid, h.light, (live) => h.onLight(live), "", { schema: LIGHT, swatchOnly: true });
    windGrid.textContent = ""; buildFields(windGrid, h.wind, (live) => h.onWind(live), "", { schema: WIND });
  };
  buildLight();
  const lightNote = el("div", "", "Rotation turns the sun as in Unity (degrees); turning the Sun object in the view does the same. Applied live.");
  lightNote.style.color = "#8a96a3"; lightNote.style.marginTop = "8px";
  const windNote = el("div", "", "Moves every material with Sways in Wind on (Material tab › Wind); each sets its own height, root and amount. Applied live.");
  windNote.style.color = "#8a96a3"; windNote.style.marginTop = "8px";
  // Unity's Color Space (Project Settings › Player › Other Settings): how the toon materials add their light (toon.ts)
  const csGrid = el("div", "ed-cfg"); csGrid.style.gridTemplateColumns = "110px 1fr";
  const CS: FieldSchema = { colorSpace: { label: "Color Space", options: [["Gamma", "Gamma"], ["Linear", "Linear"]],
    hint: "as the Unity project's Player setting: Linear adds the sun, the shade and the sky's ambient before the Gamma, as a Linear Unity game does (its sunlit ground no longer washed out); Gamma: every playable made before this setting" } };
  const buildCs = () => {
    csGrid.textContent = "";
    if (!h.colorSpace || !h.onColorSpace) return;
    const v = h.colorSpace();
    buildFields(csGrid, v, (live) => h.onColorSpace!(v, live), "", { schema: CS });
  };
  buildCs();
  if (h.colorSpace && h.onColorSpace) paneL.append(el("h4", "", "Color Space (live)"), csGrid);
  paneL.append(el("h4", "", "Sun (live)"), lightGrid, lightNote);

  // the toon look (layout.render.toon): the toon materials' ambient and the tone groups. Shown with what renders when
  // nothing is set (Unity's probe as it is, every group at 0 / 0); the data is written only when a value is edited
  const ambientGrid = el("div", "ed-cfg"); ambientGrid.style.gridTemplateColumns = "110px 1fr";
  const toneGrid = el("div", "ed-cfg"); toneGrid.style.gridTemplateColumns = "110px 1fr";
  const AMBIENT: FieldSchema = {
    // a new source starts from what it shows as it is: the probe untinted (white), one colour at a mid grey
    // a Gradient starts from Unity's own three colours (the scene's RenderSettings), or a sky over a darker ground
    source: { label: "Source", options: [["probe", "Unity's sky probe"], ["flat", "One colour"], ["gradient", "Gradient"]], set: (o, v) => {
      if (v === "gradient") { const u = h.unityAmbient?.(); o.sky = [...(u?.sky ?? [0.62, 0.68, 0.75])]; o.equator = [...(u?.equator ?? [0.5, 0.5, 0.5])]; o.ground = [...(u?.ground ?? [0.32, 0.3, 0.28])]; delete o.color; return; }
      delete o.sky; delete o.equator; delete o.ground; o.color = v === "probe" ? [1, 1, 1] : [0.5, 0.5, 0.5];
    }, hint: "Unity's sky probe: the light the sky gives from every side, as Unity baked it; One colour: the same colour from every side (Unity's Ambient Source: Color); Gradient: Sky from above, Equator from the sides, Ground from below (Unity's Ambient Source: Gradient)" },
    color: { label: "Color", hint: "with the probe: a tint over it (white leaves it as it is); with One colour: that colour", when: (o) => o.source !== "gradient" },
    sky: { label: "Sky Color", hint: "the light from above (tops of things)", when: (o) => o.source === "gradient" },
    equator: { label: "Equator Color", hint: "the light from the sides", when: (o) => o.source === "gradient" },
    ground: { label: "Ground Color", hint: "the light from below (undersides)", when: (o) => o.source === "gradient" },
    intensity: { label: "Intensity", min: 0, max: 3, hint: "how strong the ambient is (1 as it is)" },
  };
  const TONE: FieldSchema = {
    saturation: { label: "Saturation", min: -1, max: 1, hint: "−1 grey … 0 as it is … 1 more vivid" },
    lift: { label: "Lift", min: 0, max: 1, hint: "toward white: 0 as it is … 1 white (a calm background is often 0.03–0.06)" },
  };
  const buildToon = () => {
    ambientGrid.textContent = ""; toneGrid.textContent = "";
    if (!h.toonLook || !h.onToon) return;
    const look = h.toonLook(false);
    // the ambient: its own object once edited; before that a holder with the defaults, copied in at the first edit
    const amb: Record<string, unknown> = look?.ambient ?? { source: "probe", color: [1, 1, 1], intensity: 1 };
    buildFields(ambientGrid, amb, (live) => { const t = h.toonLook!(true)!; if (t.ambient !== amb) t.ambient = amb; h.onToon!(live); }, "", { schema: AMBIENT, swatchOnly: true });
    const groups = h.toneGroups?.() ?? [];
    if (!groups.length) { const n = el("div", "", "No tone groups yet: give materials a Tone group in the Material tab (ground, decor, interactive…), then set each group's look here."); n.style.cssText = "grid-column:1/-1;color:#8a96a3"; toneGrid.append(n); return; }
    for (const [g, n] of groups) {
      const head = el("div", "", `${g} · ${n} material${n === 1 ? "" : "s"}`); head.style.cssText = "grid-column:1/-1;color:#c9a64a;margin-top:6px";
      toneGrid.append(head);
      const cur = look?.tones?.[g];
      const holder: Record<string, unknown> = cur ?? { saturation: 0, lift: 0 };
      buildFields(toneGrid, holder, (live) => { const t = h.toonLook!(true)!; const tones = (t.tones ??= {}); if (tones[g] !== holder) tones[g] = holder; h.onToon!(live); }, "", { schema: TONE });
    }
  };
  buildToon();
  const toonNote = el("div", "", "The toon materials only (sprites and unlit ones keep their colours). Applied live; saved with the scene.");
  toonNote.style.color = "#8a96a3"; toonNote.style.marginTop = "8px";
  if (h.toonLook && h.onToon) paneL.append(el("h4", "", "Ambient (live)"), ambientGrid, el("h4", "", "Tone groups (live)"), toneGrid, toonNote);

  // the fog (layout.render.fog, scene/fog.ts): Unity's Lighting › Environment › Fog. Shown as none until a mode is picked
  const fogGrid = el("div", "ed-cfg"); fogGrid.style.gridTemplateColumns = "110px 1fr";
  const lin = (o: Record<string, unknown>) => o.mode === "linear", ex = (o: Record<string, unknown>) => o.mode === "exp" || o.mode === "exp2";
  const FOG: FieldSchema = {
    mode: { label: "Mode", options: [["off", "Off"], ["linear", "Linear"], ["exp", "Exponential"], ["exp2", "Exponential Squared"]], set: (o, v) => {
      if (v === "off") { for (const k of ["color", "start", "end", "density"]) delete o[k]; return; }
      const d = h.fogDefaults?.() ?? { start: FOG_DEFAULTS.start, end: FOG_DEFAULTS.end, color: FOG_DEFAULTS.color };
      o.color ??= [...d.color]; o.start ??= d.start; o.end ??= d.end; o.density ??= +(0.5 / Math.max(1, d.end)).toFixed(4);
    }, hint: "Linear: from Start to End (the distance from the camera); Exponential: thicker with the distance by Density; Squared: clear near, then fast" },
    color: { label: "Color", hint: "what the far away fades into (often the sky's or the background's colour)", when: (o) => o.mode !== "off" },
    start: { label: "Start", min: 0, max: 500, hint: "no fog nearer than this (units from the camera)", when: lin },
    end: { label: "End", min: 0, max: 1000, hint: "all fog from this distance on", when: lin },
    density: { label: "Density", min: 0, max: 0.2, hint: "how fast it thickens with the distance", when: ex },
  };
  const buildFog = () => {
    fogGrid.textContent = "";
    if (!h.fog || !h.onFog) return;
    const f: Record<string, unknown> = h.fog(false) ?? { mode: "off" };
    buildFields(fogGrid, f, (live) => { const t = h.fog!(true)!; if (t !== f) { for (const k of Object.keys(t)) delete t[k]; Object.assign(t, f); } h.onFog!(live); }, "", { schema: FOG, swatchOnly: true });
  };
  buildFog();
  const fogNote = el("div", "", "The distance is the camera's: the Game view shows the game's camera, the Scene view its own. Applied live; saved with the scene.");
  fogNote.style.color = "#8a96a3"; fogNote.style.marginTop = "8px";
  if (h.fog && h.onFog) paneL.append(el("h4", "", "Fog (live)"), fogGrid, fogNote);
  // Unity's Volume on the camera: Bloom, Color Adjustments (exposure, contrast, saturation, white balance, lift), Vignette
  // (assets/render.json's playable profile; the Game view and the game show it, the Scene view does not)
  const postGrid = el("div", "ed-cfg"); postGrid.style.gridTemplateColumns = "110px 1fr";
  const POST: FieldSchema = {
    bloom: { label: "Bloom", hint: "a glow round what is brighter than the threshold (it costs a few passes on a phone: check yarn budget)" },
    threshold: { label: "Threshold", min: 0, max: 1, hint: "how bright a part glows from", when: (o) => !!o.bloom },
    weight: { label: "Intensity", min: 0, max: 1.5, hint: "how strong the glow is", when: (o) => !!o.bloom },
    exposure: { label: "Exposure", min: 0.2, max: 3, hint: "brighter or darker (1: as it is)" },
    contrast: { label: "Contrast", min: 0, max: 2, hint: "1: as it is" },
    saturation: { label: "Saturation", min: 0, max: 2, hint: "0: grey, 1: as it is" },
    temperature: { label: "Temperature", min: -1, max: 1, hint: "warmer (+) or cooler (−)" },
    tint: { label: "Tint", min: -1, max: 1, hint: "toward magenta (+) or green (−)" },
    lift: { label: "Lift", min: -0.5, max: 0.5, hint: "the shadows raised (+) or crushed (−)" },
    vignette: { label: "Vignette", min: 0, max: 1, hint: "the corners darkened" },
  };
  const buildPost = () => {
    postGrid.textContent = "";
    if (!h.post || !h.onPost) return;
    const v = h.post();
    buildFields(postGrid, v, (live) => h.onPost!(v, live), "", { schema: POST });
  };
  buildPost();
  const postNote = el("div", "", "Shown in the Game view and the game (not the Scene view). Saved in assets/render.json; a playable's budget counts its passes.");
  postNote.style.color = "#8a96a3"; postNote.style.marginTop = "8px";
  if (h.post && h.onPost) paneL.append(el("h4", "", "Post-processing (live)"), postGrid, postNote);
  // Unity's URP Additional Lights: the Per Object Limit (the Point and Spot lights each object is lit by)
  const addGrid = el("div", "ed-cfg"); addGrid.style.gridTemplateColumns = "110px 1fr";
  const ADD: FieldSchema = { perObject: { label: "Per Object Limit", options: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [String(n), String(n)] as [string, string]),
    hint: "how many of the Point and Spot lights reaching an object light it: those that matter most to it (Unity's URP Additional Lights › Per Object Limit; fewer: less work for the phone on each object)" } };
  const buildAdd = () => {
    addGrid.textContent = "";
    if (!h.lights || !h.onLights) return;
    const v = h.lights();
    buildFields(addGrid, v, (live) => h.onLights!(v, live), "", { schema: ADD });
  };
  buildAdd();
  const addNote = el("div", "", "The lights an object is lit by are its brightest where each reaches it. Applied live; saved with the scene.");
  addNote.style.color = "#8a96a3"; addNote.style.marginTop = "8px";
  if (h.lights && h.onLights) paneL.append(el("h4", "", "Additional Lights (live)"), addGrid, addNote);
  // Unity's Lighting window: the Lightmapping Settings and Generate Lighting (scene/lightmap.ts, editor/lightbake.ts)
  const lmGrid = el("div", "ed-cfg"); lmGrid.style.gridTemplateColumns = "130px 1fr";
  const LM: FieldSchema = {
    maxSize: { label: "Max Lightmap Size", options: [["32", "32"], ["64", "64"], ["128", "128"], ["256", "256"], ["512", "512 (Will's OK)"], ["1024", "1024 (Will's OK)"], ["2048", "2048 (Will's OK)"]], hint: "the lightmap picture's side in pixels (Unity's list; 4096 not offered: a bake of 16 M texels in the page, a picture of several MB). Each step up doubles the texels per unit, takes about four times as long to bake and adds about four times the bytes (the bake says how many). 256 at most for a playable (D-028); larger needs Will's OK" },
    texels: { label: "Lightmap Resolution", min: 0.5, max: 40, hint: "texels per unit (all the static objects are scaled down together when they do not fit the picture)" },
    padding: { label: "Lightmap Padding", min: 1, max: 8, hint: "pixels between two parts in the picture (fewer: a part's colour can bleed into its neighbour's)" },
    ao: { label: "Ambient Occlusion", hint: "the corners and the ground under things darkened (the toon ambient light)" },
    aoDistance: { label: "AO Max Distance", min: 0.1, max: 10, hint: "how far a surface looks for what darkens it (units)" },
    shadowAngle: { label: "Baked Shadow Angle", min: 0, max: 45, hint: "soft shadow edges (degrees; 0 hard)" },
    directSamples: { label: "Direct Samples", min: 1, max: 128, hint: "rays toward the sun per texel (more: smoother shadow edges, a longer bake)" },
    aoSamples: { label: "AO Samples", min: 4, max: 256, hint: "rays per texel for the occlusion (more: less noise, a longer bake)" },
    mode: { label: "Shadowmask Mode", options: [["distance", "Distance Shadowmask"], ["shadowmask", "Shadowmask"]], hint: "Distance Shadowmask: the static objects still cast their live shadows too (crisp); Shadowmask: only baked (fewer draws a frame)" },
  };
  const buildLm = () => {
    lmGrid.textContent = "";
    if (!h.lightmapping || !h.onLightmapping) return;
    const v = h.lightmapping();
    buildFields(lmGrid, v, (live) => h.onLightmapping!(v, live), "", { schema: LM });
  };
  buildLm();
  if (h.lightmapping && h.onLightmapping) paneL.append(el("h4", "", "Lightmapping (Generate Lighting)"), lmGrid, ...(h.bakeBox ? [h.bakeBox] : []));
  // the wind last: Sun, Ambient, Tone groups, Fog, then what moves in the scene (merged in between Sun and Ambient)
  paneL.append(el("h4", "", "Wind (live)"), windGrid, windNote);

  // the camera moves (effects.json's moves) under the Main Camera's Game camera: each plays in the Game view
  const effectForms: (() => void)[] = []; // each move's form, built again after an undo
  if (h.effects.length) camBlock.append(el("h4", "", "Camera moves"));
  h.effects.forEach((e, i) => {
    const row = el("div"); row.style.display = "grid"; row.style.gridTemplateColumns = "1fr auto"; row.style.gap = "2px 8px"; row.style.marginBottom = "8px";
    const b = el("button", "", "Play"); b.title = "plays in the Game view";
    b.onclick = () => h.onEffect(i);
    const note = el("div", "", e.note); note.style.color = "#8a96a3"; note.style.fontSize = "11px"; note.style.gridColumn = "1 / -1";
    // each move its own block: a line above it and its name in bold (two moves' fields read as one form otherwise)
    if (i) { row.style.borderTop = "2px solid #3d464f"; row.style.paddingTop = "10px"; row.style.marginTop = "6px"; }
    const title = el("span", "", e.name); title.style.cssText = "font-weight:600;align-self:center";
    row.append(title, b, note);
    // the move's numbers: edits go into the data, the next play uses them
    if (e.fields) {
      const g = el("div", "ed-cfg"); g.style.gridColumn = "1 / -1"; g.style.gridTemplateColumns = "110px 1fr";
      const build = () => { g.textContent = ""; buildFields(g, e.fields!, (live) => h.onEffectEdit(i, live), "", { schema: MOVE }); };
      build(); effectForms[i] = build;
      row.append(g);
    }
    camBlock.append(row);
  });

  // materials of the selection, live
  const matEmpty = el("div", "", "Select an object to edit its materials.");
  matEmpty.style.color = "#9aa5b0";
  paneM.append(matEmpty);

  // the status bar: the last message at the left, the keyboard shortcuts at the right (a message never covers them)
  const statusEl = el("div", "ed ed-status");
  const msgEl = el("span", "msg"), pendEl = el("span", "pend"), keysEl = el("span", "keys", "Shortcuts");
  keysEl.style.cursor = "pointer"; keysEl.onclick = () => h.onShortcuts?.(); // the table (Help › Shortcuts); its tooltip the keys too
  const lockEl = el("span", "lock", "AI is working"); lockEl.style.display = "none";
  const conBtn = consoleButton();
  // Details beside a shortened message: the whole text, to read and copy (the Studio's Details)
  const detBtn = el("button", "det", "Details"), detBox = el("div", "ed-status-det");
  detBtn.style.display = "none"; detBtn.title = "the whole message";
  const detText = el("div", "t"), detCopy = el("button", "", "Copy");
  detBox.append(detText, detCopy); detBox.style.display = "none";
  detBtn.onclick = (e) => { e.stopPropagation(); const on = detBox.style.display === "none"; detBox.style.display = on ? "block" : "none"; detText.textContent = msgEl.dataset.full ?? ""; };
  detCopy.onclick = () => { void navigator.clipboard?.writeText(msgEl.dataset.full ?? ""); detCopy.textContent = "Copied"; setTimeout(() => (detCopy.textContent = "Copy"), 1200); };
  document.addEventListener("pointerdown", (e) => { if (!detBox.contains(e.target as Node) && e.target !== detBtn) detBox.style.display = "none"; }, true);
  const showMsg = (text: string) => {
    const line = plainStatus(text);
    msgEl.textContent = line; msgEl.title = text; msgEl.dataset.full = text;
    detBtn.style.display = line !== text.trim() ? "" : "none";
    if (detBox.style.display !== "none") detText.textContent = text;
  };
  statusEl.append(msgEl, detBtn, lockEl, pendEl, conBtn, keysEl);
  document.body.append(detBox);
  const writers = [saveBtn, undoSaveBtn, playBtn, dupBtn, delBtn], titles = writers.map((b) => b.title);
  document.body.append(bar, viewBar, left, right, statusEl, tools, tip, menu, ...splitters());
  renderTree();

  const shown = (t: TransformNode): Record<string, number[]> => {
    const v = readTRS(t), e = new Quaternion(v.rot[0], v.rot[1], v.rot[2], v.rot[3]).toEulerAngles();
    return { pos: v.pos, rot: [e.x * DEG, e.y * DEG, e.z * DEG], scl: v.scl };
  };
  // several objects selected: a number they share is shown, one they differ in shows a dash (Unity's mixed value)
  const refresh = () => {
    if (!current) return;
    const all = (chosen.length > 1 ? chosen : [current]).map(shown);
    for (const k of Object.keys(fields)) fields[k].forEach((i, j) => {
      if (document.activeElement === i) return;
      const vs = new Set(all.map((x) => fmt(x[k][j])));
      i.value = vs.size === 1 ? [...vs][0] : ""; i.placeholder = vs.size === 1 ? "" : "—";
    });
  };

  // every menu bar entry as a command: built as the menu builds it (its enabled state now), run by its own click
  const menuCommands = () => {
    const out: { path: string; key: string; off: string | null; run(): void }[] = [];
    const walk = (els: Element[], at: string) => {
      for (const e of els) {
        if (e instanceof HTMLButtonElement) { const label = e.querySelector("span")?.textContent?.trim().replace(/^✓\s*/, "") ?? ""; if (label) out.push({ path: `${at} › ${label}`, key: e.querySelector("kbd")?.textContent ?? "", off: e.disabled ? e.title.replace(/^not now: /, "") || "not now" : null, run: () => e.click() }); }
        else if (e instanceof HTMLDivElement && e.querySelector(":scope > .ed-menu")) { const head = e.querySelector(":scope > button span")?.textContent?.trim() ?? ""; walk([...e.querySelector(":scope > .ed-menu")!.children], `${at} › ${head}`); }
      }
    };
    for (const [name, build] of MENUS) walk(build(), name);
    return out;
  };
  return {
    rightDock,
    commands: menuCommands,
    showTab(name) { const i = tabList.findIndex(([b]) => b.textContent === name); if (i >= 0) showTab(i); },
    showMaterials(list, o) {
      paneM.textContent = "";
      if (!list.length) { matEmpty.textContent = current ? "This object has no editable material (sprites and game-made objects are not in materials.json)." : "Select an object to edit its materials."; paneM.append(matEmpty); return; }
      // several objects selected: a form for all their materials of one kind first, Unity's multi-object editing. One
      // object with several materials (Pizza's Deck: M_Deck and M_Deck_Rim) is not that: each material its own, as Unity's
      // Inspector stacks an object's materials; a form for both on top edited both at once (Tyler, 2026-11-21, the Studio
      // test: "selecting Deck picked two materials at once, mixed values")
      const multi = (o?.objects ?? 1) > 1;
      const kinds = new Map<string, typeof list>();
      for (const m of list) { const k = String(m.def.kind ?? ""); (kinds.get(k) ?? kinds.set(k, []).get(k)!).push(m); }
      if (!multi && list.length > 1) {
        const sum = el("div", "", `${o?.owner ?? "This object"} uses ${list.length} materials: each below is its own (a click on its name folds it; select a part in the hierarchy to see only that part's)`);
        sum.style.cssText = "color:#8a96a3;margin:2px 0 6px;overflow-wrap:anywhere";
        paneM.append(sum);
      }
      for (const [kind, group] of multi ? kinds : new Map<string, typeof list>()) {
        if (group.length < 2) continue;
        const names = group.map((g) => g.name), proxy = structuredClone(group[0].def);
        let snap = structuredClone(proxy);
        const hd = el("h4", "", `All ${group.length} ${kind} materials`); hd.style.color = "#f0c65a";
        const note = el("div", "", `${someNames(names)}: a value they differ in shows —; a change goes to all of them`); note.style.cssText = "color:#8a96a3;margin-bottom:4px;overflow-wrap:anywhere";
        const grid = el("div", "ed-cfg"); grid.style.gridTemplateColumns = "110px 1fr";
        // the keys the materials differ in (read again each time the form is built: a change goes to all of them)
        const mixed = () => new Set(group.slice(1).flatMap((g) => changedLeaves(group[0].def, g.def).map(([k]) => k.join("."))));
        buildMaterialForm(grid, proxy, (live) => { const ch = changedLeaves(snap, proxy); snap = structuredClone(proxy); if (ch.length || !live) h.onMaterialsAll(names, ch, live); }, { textures: h.textures, swatchOnly: true, toneGroups: h.toneGroups?.().map(([g]) => g), after: (c) => dashMixed(c, mixed()) });
        paneM.append(hd, note, grid);
      }
      // each material: its heading folds and opens it (kept per material while the page lives); with more than two, the
      // first open and the rest folded until opened, so the list reads at a glance
      list.forEach(({ name, def, users }, i) => {
        const hd = heading(name, "material", name), caret = el("span", "", "▾"), body = el("div");
        caret.style.cssText = "display:inline-block;width:12px;color:#8a96a3;cursor:pointer"; hd.prepend(caret);
        hd.style.cursor = "pointer"; hd.title = "click: fold or open this material";
        const note = el("div", "", `${def.kind} · used by ${users} mesh${users === 1 ? "" : "es"} (a change applies to all of them)`);
        note.style.color = "#8a96a3"; note.style.marginBottom = "4px";
        const grid = el("div", "ed-cfg"); grid.style.gridTemplateColumns = "110px 1fr";
        buildMaterialForm(grid, def, (live) => h.onMaterial(name, live), { textures: h.textures, swatchOnly: true, toneGroups: h.toneGroups?.().map(([g]) => g) });
        body.append(note, grid);
        const shut = matFold.get(name) ?? (!multi && list.length > 2 && i > 0);
        const show = (open: boolean) => { body.style.display = open ? "" : "none"; caret.textContent = open ? "▾" : "▸"; };
        show(!shut);
        hd.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("button, .dots, .ed-dots")) return; const open = body.style.display === "none"; matFold.set(name, !open); show(open); });
        paneM.append(hd, body);
      });
    },
    showGrid(v) {
      gridBlock.textContent = "";
      gridBlock.style.display = v ? "" : "none";
      if (!v) return;
      const hd = el("h4", "", "World Grid");
      hd.title = "lines every Cell Size in world space on the floor (a gray-box's metre grid), whatever its UVs: a setting of its material";
      gridBlock.append(hd);
      for (const { name, def, users } of v.materials) {
        const note = el("div", "", `on its material ${name} · ${users} mesh${users === 1 ? "" : "es"} drawn with it get${users === 1 ? "s" : ""} it`);
        note.style.cssText = "color:#8a96a3;margin:0 0 4px;overflow-wrap:anywhere";
        const grid = el("div", "ed-cfg"); grid.style.gridTemplateColumns = "110px 1fr";
        buildGridForm(grid, def, (live) => h.onMaterial(name, live));
        gridBlock.append(note, grid);
      }
      if (v.others.length) {
        const no = el("div", "", `${v.others.join(", ")}: a standard material, which draws no grid (a toon one does)`);
        no.style.cssText = "color:#6f7b86;font-size:11px;margin:2px 0 4px;overflow-wrap:anywhere";
        gridBlock.append(no);
      }
    },
    showAnimator(v) {
      animatorBlock.textContent = "";
      animatorBlock.style.display = v ? "" : "none";
      if (!v) return;
      const head = el("div"); head.style.cssText = "display:flex;align-items:center;gap:6px";
      const h4 = el("h4", "", "Animator"); h4.style.flex = "1";
      const rm = el("button", "", "Remove Component"); rm.style.cssText = "font-size:11px;padding:1px 6px"; rm.disabled = !!v.why;
      rm.title = v.why ?? "take the Animator off this object (its controller's file stays in assets/animations); kept for Save, and Undo save puts it back after one";
      rm.onclick = () => v.onRemove();
      head.append(h4, rm); animatorBlock.append(head);
      const g = el("div", "ed-grid");
      const row = el("div"); row.style.cssText = "grid-column:2 / -1;display:flex;gap:3px;align-items:center;min-width:0";
      const none = !v.controller; // (Unity's None: an Animator with no controller, as Add Component leaves it)
      const field = el("button", "", none ? "None (Animator Controller)" : v.controller + (v.missing ? " (missing)" : ""));
      field.style.cssText = `flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:inherit;background:#12161a;color:${v.missing ? "#e0a050" : "inherit"};border:1px solid #3d464f;border-radius:3px;padding:1px 6px;cursor:pointer`;
      field.title = none ? "no controller: pick one with ▾, or Create New Clip in the Animation window (↗) makes one named after the object" : v.missing ? `no ${v.controller}.controller in assets/animations` : `${v.controller}.controller: click to show it in the Project panel`;
      field.onclick = () => { if (!none) v.onPing(); };
      if (none) field.style.color = "#8a96a3";
      const pick = el("select") as HTMLSelectElement; pick.style.cssText = "flex:none;width:22px;padding:0;font:inherit;background:#2c333a;color:#8a96a3;border:1px solid #3d464f;border-radius:3px;cursor:pointer";
      pick.append(new Option("None", ""));
      for (const c of new Set([...v.controllers, v.controller])) if (c) pick.append(new Option(c + (v.controllers.includes(c) ? "" : " (missing)"), c));
      pick.value = v.controller; pick.disabled = !!v.why; pick.title = v.why ?? "pick another Animator Controller of assets/animations for this object (kept for Save)";
      pick.onchange = () => { if (pick.value !== v.controller) v.onPick(pick.value); };
      const open = el("button", "", "↗"); open.title = "open the Animation window on this object's clips"; open.style.cssText = "flex:none;width:24px;padding:0"; open.onclick = () => v.onOpen();
      const graph = el("button", "", "Animator"); graph.title = "open the Animator window: the controller's states, transitions and parameters"; graph.style.cssText = "flex:none;padding:0 5px"; graph.onclick = () => v.onGraph();
      row.append(field, pick, open, graph);
      g.append(el("span", "", "Controller"), row);
      const ov = v.override;
      if (ov) {
        // Unity's Override Controller Inspector: the Controller it is of, and its clips each with one in its place
        const b = el("button", "", ov.base + (ov.missing ? " (missing)" : ""));
        b.style.cssText = `grid-column:2 / -1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:inherit;background:#12161a;color:${ov.missing ? "#e0a050" : "inherit"};border:1px solid #3d464f;border-radius:3px;padding:1px 6px;cursor:pointer`;
        b.title = `${v.controller} is an Override Controller: it plays ${ov.base}'s states, parameters and transitions (the Animator window edits them, for every object playing it) with the clips below swapped. Click to show ${ov.base}.controller`;
        b.className = "ed-ov-base"; b.onclick = () => ov.onPingBase();
        g.append(el("span", "", "Base"), b);
      }
      const count = el("span", "", ov ? `${v.states.length} of ${ov.base}'s` : v.states.length ? `${v.states.length} state${v.states.length === 1 ? "" : "s"}` : none ? "no controller" : "no clip yet: Create New Clip in the Animation window");
      count.style.cssText = "grid-column:2 / -1;color:#9aa5b0";
      g.append(el("span", "", "States"), count);
      animatorBlock.append(g);
      if (ov) {
        const t = el("div", "ed-overrides"); t.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr) auto;gap:2px 6px;align-items:center;margin:3px 0 6px";
        for (const hd of ["Original", "Override", ""]) { const x = el("span", "", hd); x.style.cssText = "color:#8a96a3;font-size:11px"; t.append(x); }
        for (const r of ov.rows) {
          const o = el("span", "", r.original); o.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap"; o.title = r.original;
          const sel = el("select") as HTMLSelectElement; sel.setAttribute("aria-label", `Override for ${r.original}`);
          sel.style.cssText = `min-width:0;font:inherit;background:#12161a;color:${r.clip ? (r.missing ? "#e0a050" : "#e8ecef") : "#8a96a3"};border:1px solid #3d464f;border-radius:3px;padding:1px 2px`;
          sel.append(new Option("None", "")); // (Unity's None: the original plays)
          for (const c of new Set([...ov.clips, ...(r.clip ? [r.clip] : [])])) if (c !== r.original) sel.append(new Option(c + (r.clip === c && r.missing ? " (missing)" : ""), c));
          sel.value = r.clip ?? ""; sel.disabled = !!v.why;
          sel.title = v.why ?? `the clip played in place of ${r.original} (its state, its transitions and its Blend Tree's place kept)`;
          sel.onchange = () => ov.onSet(r.original, sel.value || null);
          const len = el("span", "", r.seconds === null ? "" : `${r.seconds.toFixed(2)} s`); len.style.cssText = "color:#8a96a3;font-size:11px";
          t.append(o, sel, len);
        }
        if (!ov.rows.length) { const n = el("span", "", `${ov.base} has no clip yet`); n.style.cssText = "grid-column:1 / -1;color:#9aa5b0"; t.append(n); }
        animatorBlock.append(t);
        return;
      }
      // its states, as Unity's Animator window lists them: the default (orange there) marked, a click opens the clip
      const list = el("div"); list.style.cssText = "display:flex;flex-direction:column;gap:2px;margin:3px 0 6px";
      for (const st of v.states) {
        const r = el("div"); r.style.cssText = "display:flex;align-items:center;gap:6px;padding:2px 6px;border-radius:3px;background:#1f252b;cursor:pointer";
        r.title = `${st.name}: click to open it in the Animation window`;
        r.onclick = () => v.onOpen(st.name);
        const mark = el("span", "", "◆"); mark.style.cssText = `color:${st.isDefault ? "#e08a3a" : "#7f8b96"};font-size:10px`;
        const nm = el("span", "", st.name); nm.style.cssText = `flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;${st.missing ? "color:#e0a050" : ""}`;
        const len = el("span", "", st.missing ? "missing" : st.blend ? "Blend Tree" : `${st.model ? "model · " : ""}${st.seconds.toFixed(2)} s`); len.style.cssText = "color:#8a96a3;font-size:11px";
        if (st.model) len.title = "a clip of the character's model (its glb): read only, played by the Animator";
        const def = el("input") as HTMLInputElement; def.type = "radio"; def.name = "pk-animator-default"; def.checked = st.isDefault; def.disabled = !!v.why; def.style.width = "auto";
        def.title = "the default state: played, looped, from the game's start";
        def.onclick = (e) => { e.stopPropagation(); if (!st.isDefault) v.onDefault(st.name); };
        r.append(mark, nm, len, def); list.append(r);
      }
      if (v.states.length) { const n = el("div", "", "◆ orange: the default, played from the game's start (the radio picks it)"); n.style.cssText = "color:#6f7b86;font-size:11px"; list.append(n); }
      animatorBlock.append(list);
      if (v.onMakeOverride && v.states.length) {
        const mk = el("button", "ed-make-override", "Create Override Controller…"); mk.style.cssText = "font-size:11px;padding:1px 6px;margin-bottom:6px"; mk.disabled = !!v.why;
        mk.title = v.why ?? `Unity's Animator Override Controller: a new controller that plays ${v.controller}'s states and transitions with clips of this object's own in their place (another character on the same state machine); this object plays it`;
        mk.onclick = () => v.onMakeOverride!(); animatorBlock.append(mk);
      }
    },
    showComponents(v) {
      // a field's ▾ (a list to pick from beside the text: the text can still be typed) and a row of the hierarchy dropped
      // on it; `many`: a pick or a drop adds to a list with commas (FX layers fired together, kinds) instead of replacing
      const V = v as ComponentsView; // (used only once v is there)
      const put = (t: HTMLInputElement, x: string, many: boolean) => {
        const have = t.value.split(",").map((y) => y.trim()).filter(Boolean);
        t.value = many && have.length ? (have.includes(x) ? have.join(", ") : [...have, x].join(", ")) : x;
        t.dispatchEvent(new Event("change"));
      };
      const pickBeside = (t: HTMLInputElement, names: string[], many: boolean, what: string, id: string): HTMLElement[] => {
        const dl = el("datalist"); dl.id = id; for (const n of names) dl.append(new Option(n)); t.setAttribute("list", id);
        const pick = el("select", "pick") as HTMLSelectElement; pick.style.cssText = "flex:none;width:22px;padding:0;font:inherit;background:#2c333a;color:#8a96a3;border:1px solid #3d464f;border-radius:3px;cursor:pointer";
        pick.append(new Option("", ""), new Option("(none)", "\u0000none")); for (const n of names) pick.append(new Option(n, n));
        pick.value = ""; pick.disabled = !!V.why || !names.length;
        pick.title = V.why ?? (names.length ? `pick ${what}${many ? " (adds to the list; (none) clears it)" : ""}` : `no ${what} here yet`);
        pick.onchange = () => { const x = pick.value; pick.value = ""; if (!x) return; if (x === "\u0000none") { t.value = ""; t.dispatchEvent(new Event("change")); } else put(t, x, many); };
        return [dl, pick];
      };
      const playBtn = (title: string, run: () => void) => {
        const b = el("button", "play", "▶"); b.style.cssText = "flex:none;width:22px;padding:0;font-size:10px;color:#7bd88f"; b.title = title; b.onclick = (e) => { e.stopPropagation(); run(); }; return b;
      };
      const takesDrop = (t: HTMLInputElement, many = false, bones = false) => {
        if (!V.isNode) return;
        const off = () => { t.style.outline = ""; };
        t.addEventListener("dragover", (e) => { if (V.why || !e.dataTransfer?.types.includes("text/plain")) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; t.style.outline = "1px solid #3b8eea"; });
        t.addEventListener("dragleave", off);
        t.addEventListener("drop", (e) => { off(); const q = e.dataTransfer?.getData("text/plain") ?? ""; if (!q || !(V.isNode!(q) || (bones && V.isBone?.(q)))) return; e.preventDefault(); e.stopPropagation(); put(t, q, many); });
        if (!t.title.includes("drag")) t.title = (t.title ? t.title + " · " : "") + "drag an object here from the Hierarchy";
      };
      // ---- Unity's Object Field: ◉ opens its Select Object window (a search over the scene's objects: the words typed
      // match the object's name or path; Enter or a click picks, Esc closes), and a path no object has is marked Missing
      // (a game trial: 17 long paths typed in full, a Tab typed into one, nothing said it named no object)
      const objectPicker = (anchor: HTMLElement, bones: boolean, onPick: (path: string) => void) => {
        const all = [...(V.allNodes?.() ?? V.nodes), ...(bones ? V.bones ?? [] : [])];
        const q = el("input"); q.type = "search"; q.placeholder = `Search ${all.length} objects`; q.setAttribute("aria-label", "Search objects");
        q.style.cssText = "display:block;width:100%;box-sizing:border-box;margin:0 0 4px;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:3px 6px";
        const list = el("section"); list.style.cssText = "max-height:min(60vh,420px);width:min(460px,80vw);overflow:auto;display:flex;flex-direction:column";
        const row = (p: string) => {
          const b = el("button", "objpick"), cut = p.lastIndexOf("/");
          const nm = el("span", "", p.slice(cut + 1) || p), at = el("span", "", cut > 0 ? p.slice(0, cut) : "");
          nm.style.cssText = "flex:none;font-weight:600"; at.style.cssText = "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:rtl;text-align:left;color:#6f7b86;font-size:11px";
          b.style.cssText = "display:flex;gap:8px;align-items:baseline;text-align:left"; b.title = p; b.append(nm, at);
          b.onclick = () => { closeMenu(); onPick(p); }; return b;
        };
        const MAX = 200, name = (p: string) => p.slice(p.lastIndexOf("/") + 1).toLowerCase();
        const show = () => {
          const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
          // (the objects whose own name has a word first: "door pad" finds …/Door/Pad before a path
          // that only passes by)
          const hits = all.filter((p) => words.every((w) => p.toLowerCase().includes(w)));
          const score = (p: string) => words.filter((w) => name(p).includes(w)).length;
          hits.sort((a, b) => score(b) - score(a));
          list.replaceChildren(...hits.slice(0, MAX).map(row));
          if (!hits.length) list.append(el("div", "note", "No object has those words in its name or path"));
          else if (hits.length > MAX) list.append(el("div", "note", `${hits.length - MAX} more: type more of the name`));
        };
        q.oninput = show;
        q.onkeydown = (e) => {
          e.stopPropagation();
          const items = [...list.querySelectorAll<HTMLButtonElement>("button")];
          if (e.key === "Enter") { e.preventDefault(); items[0]?.click(); }
          else if (e.key === "ArrowDown") { e.preventDefault(); items[0]?.focus(); }
          else if (e.key === "Escape") closeMenu();
        };
        list.onkeydown = (e) => {
          const items = [...list.querySelectorAll<HTMLButtonElement>("button")], i = items.indexOf(document.activeElement as HTMLButtonElement);
          if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(items.length - 1, i + 1)]?.focus(); }
          else if (e.key === "ArrowUp") { e.preventDefault(); if (i <= 0) q.focus(); else items[i - 1]?.focus(); }
          else if (e.key === "Escape") closeMenu();
        };
        show();
        const r = anchor.getBoundingClientRect();
        popup([q, list], r.right - 460, r.bottom + 2);
        q.focus();
      };
      /** ◉ beside an object field: Unity's object picker */
      const pickObjBtn = (bones: boolean, onPick: (path: string) => void) => {
        const b = el("button", "objpicker", "◉"); b.style.cssText = "flex:none;width:22px;padding:0;font-size:11px;color:#8a96a3";
        b.title = V.why ?? "Select Object: search the scene's objects and pick one (or drag one here from the Hierarchy)"; b.setAttribute("aria-label", "Select Object"); b.disabled = !!V.why;
        b.onclick = (e) => { e.stopPropagation(); objectPicker(b, bones, onPick); }; return b;
      };
      /** a path (paths, with commas) no object has: the field marked Missing, as Unity's Object Field says it */
      // (a path as the component reads it: "." this object, "./x" under it, as the Problems list resolves it)
      const absP = (q: string) => (q === "." ? V.path : q.startsWith("./") ? `${V.path}/${q.slice(2)}` : q);
      /** a typed path as the object's own (found 2026-12-12: a Unity name ending in a space, "_DryerSupply ", was trimmed
       *  away to a path no object has): kept whole when an object has it, else trimmed */
      const keepPath = (x: string) => (V.isNode?.(absP(x)) ? x : x.trim());
      const gone = (s: string, bones: boolean) => s.split(",").map((x) => keepPath(x.replace(/^\s+/, ""))).filter((x) => x && !V.isNode!(absP(x)) && !(bones && V.isBone?.(absP(x))));
      /** a path typed that no object has is not saved (Unity's Object Field takes only an object that is there): the value
       *  before put back and the reason said under the field for a few seconds. A path already there, missing, may stay
       *  (it shows Missing; the Problems list names it), so another part of a list can still be changed. Empty clears it */
      const refused = (t: HTMLInputElement, was: string, bones: boolean): boolean => {
        if (!V.isNode) return false;
        const had = new Set(was.split(",").map((x) => x.trim())), bad = gone(t.value, bones).filter((x) => !had.has(x));
        if (!bad.length) return false;
        t.value = was; markMissing(t, bones);
        const row = t.parentElement; row?.parentElement?.querySelector(":scope > .pk-refused")?.remove();
        const n = el("div", "pk-refused", `Not saved: no object has the path ${bad.map((x) => `"${x}"`).join(", ")}. Pick one with ◉, drag one from the Hierarchy, or type a path the list offers.`);
        n.style.cssText = "grid-column:1/-1;color:#d39a1c;font-size:11px;margin:1px 0 3px;white-space:normal";
        n.setAttribute("role", "alert"); row?.after(n); setTimeout(() => n.remove(), 6000);
        return true;
      };
      const markMissing = (t: HTMLInputElement, bones: boolean) => {
        if (!V.isNode) return;
        const tip = t.title.replace(/^Missing: [^·]*· /, "");
        const bad = gone(t.value, bones);
        t.style.borderColor = bad.length ? "#d39a1c" : ""; t.classList.toggle("missing", bad.length > 0);
        t.title = bad.length ? `Missing: no object has the path ${bad.join(", ")} · ${tip}` : tip;
      };
      // ---- Unity's Animation Curve in the Inspector: the curve as the kit plays it (fields.ts curveGraph: drag a key,
      // double-click to add one, right-click for tangents), Unity's presets under it; an optional one (a Width curve):
      // + Curve to add it, ✕ to take it off. A drag shows at once and is one undo step when let go
      const CURVE_PRESETS: [string, Curve][] = [
        ["Linear", [[0, 0, 1, 1], [1, 1, 1, 1]]], ["Ease In Out", [[0, 0, 0, 0], [1, 1, 0, 0]]], ["Ease In", [[0, 0, 0, 0], [1, 1, 2, 2]]],
        ["Ease Out", [[0, 0, 2, 2], [1, 1, 0, 0]]], ["Up and back", [[0, 0, 0, 0], [0.5, 1, 0, 0], [1, 0, 0, 0]]], ["Constant 1", [[0, 1, 0, 0], [1, 1, 0, 0]]],
        ["Taper", [[0, 1, 0, 0], [1, 0, -2, -2]]],
      ];
      // ---- Unity's Custom Blends (a Cinemachine Brain's): a block a pair, From → To (the scene's Cinemachine Cameras by
      // name, or Any camera: Unity's **ANY CAMERA**; one dropped from the Hierarchy), its Style and Time; + Add, ✕ a pair.
      // The whole width of the card; a Time typed shows at once and is one undo step when it is left
      function blendsField(f: FieldSpec, lab: HTMLElement, val: unknown, def: Record<string, unknown>, done: (what: string, live?: boolean) => void, V2: ComponentsView): HTMLElement {
        const ANY = "**ANY CAMERA**";
        type Row = { from: string; to: string; blend: string; time: number };
        const rows: Row[] = (Array.isArray(val) ? val : []).map((r: Partial<Row>) => ({ from: String(r?.from ?? ANY), to: String(r?.to ?? ""), blend: String(r?.blend ?? "easeInOut"), time: Number.isFinite(Number(r?.time)) ? Number(r?.time) : 2 }));
        const cell = el("div", "blendsfield"); cell.style.cssText = "grid-column:1 / -1;display:flex;flex-direction:column;gap:3px;min-width:0;margin-top:4px"; cell.dataset.field = f.key;
        const commit = (what: string, live = false) => { def[f.key] = rows.map((r) => ({ ...r })); done(what, live); };
        const cams = V2.pick?.("vcam", V2.path) ?? [];
        cell.append(lab);
        const short = (p: string) => (p === ANY ? "any camera" : p.split("/").pop() || "(none)");
        // (a block a pair, as Unity's list: From → To on its first line, as dropdowns of the scene's Cinemachine Cameras by
        // name (the full path on hover; one no longer there kept and marked); its Style, Time and ✕ under them)
        rows.forEach((r, k) => {
          const end = (key: "from" | "to") => {
            const t = el("select") as HTMLSelectElement; t.style.cssText = "min-width:0;flex:1 1 0"; t.disabled = !!V2.why; t.dataset.item = `${k}-${key}`;
            const opt = (v: string, l: string) => { const o = new Option(l, v); o.title = v === ANY ? "Unity's **ANY CAMERA**" : v; t.append(o); };
            if (!r[key]) opt("", "(choose a camera)");
            opt(ANY, "Any camera");
            for (const c of cams) opt(c, short(c));
            if (r[key] && r[key] !== ANY && !cams.includes(r[key])) opt(r[key], short(r[key]) + " (missing)");
            t.value = r[key]; t.title = r[key] === ANY ? "any camera (Unity's **ANY CAMERA**)" : r[key] || "choose a Cinemachine Camera";
            t.onchange = () => { r[key] = t.value; commit(`custom blend ${k + 1}: ${key} ${short(r[key])}`); };
            // (a camera dragged here from the Hierarchy)
            t.addEventListener("dragover", (e) => { if (V2.why || !e.dataTransfer?.types.includes("text/plain")) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; t.style.outline = "1px solid #3b8eea"; });
            t.addEventListener("dragleave", () => { t.style.outline = ""; });
            t.addEventListener("drop", (e) => { t.style.outline = ""; const q = e.dataTransfer?.getData("text/plain") ?? ""; if (!q || !cams.includes(q)) return; e.preventDefault(); e.stopPropagation(); r[key] = q; commit(`custom blend ${k + 1}: ${key} ${short(q)}`); V2.onRedraw?.(); });
            return t;
          };
          const sel = el("select") as HTMLSelectElement; for (const [ov, ol] of f.choices ?? []) sel.append(new Option(ol, ov)); sel.value = r.blend; sel.disabled = !!V2.why; sel.dataset.item = `${k}-blend`; sel.style.cssText = "min-width:0;flex:1 1 0"; sel.title = "the blend's style";
          sel.onchange = () => { r.blend = sel.value; commit(`custom blend ${k + 1}: ${sel.selectedOptions[0]?.text ?? sel.value}`); };
          const tm = el("input") as HTMLInputElement; tm.type = "number"; tm.min = "0"; tm.max = "20"; tm.step = "0.1"; tm.value = String(r.time); tm.disabled = !!V2.why; tm.dataset.item = `${k}-time`; tm.title = "its time, in seconds"; tm.style.cssText = "width:52px";
          tm.oninput = () => { const n = Number(tm.value); if (tm.value === "" || !Number.isFinite(n)) return; r.time = Math.max(0, Math.min(20, n)); commit(`custom blend ${k + 1}: ${r.time} s`, true); };
          tm.onchange = () => { const n = Number(tm.value); r.time = Number.isFinite(n) ? Math.max(0, Math.min(20, n)) : 2; tm.value = String(r.time); commit(`custom blend ${k + 1}: ${r.time} s`); };
          const x = el("button", "", "✕"); x.style.cssText = "width:22px;padding:0"; x.title = "take this blend out"; x.setAttribute("aria-label", "Remove this custom blend"); x.disabled = !!V2.why;
          x.onclick = () => { rows.splice(k, 1); commit(`custom blend ${k + 1} taken out`); V2.onRedraw?.(); };
          const box = el("div", "blendrow"); box.style.cssText = "display:flex;flex-direction:column;gap:2px;padding:3px 4px;border:1px solid #2c3238;border-radius:6px"; box.dataset.row = String(k);
          const l1 = el("div"); l1.style.cssText = "display:flex;align-items:center;gap:4px;min-width:0";
          const arrow = el("span", "", "→"); arrow.style.cssText = "color:#8a96a0;font-size:11px";
          l1.append(end("from"), arrow, end("to"));
          const l2 = el("div"); l2.style.cssText = "display:flex;align-items:center;gap:4px;min-width:0";
          const sx = el("span", "", "s"); sx.style.cssText = "color:#8a96a0;font-size:11px";
          l2.append(sel, tm, sx, x);
          box.append(l1, l2); cell.append(box);
        });
        const add = el("button", "add", "+ Add"); add.style.cssText = "align-self:flex-start;font-size:11px;padding:0 6px"; add.disabled = !!V2.why;
        add.title = "a pair's own blend: From and To a Cinemachine Camera (or any camera), its style and time";
        add.onclick = () => { rows.push({ from: ANY, to: "", blend: "easeInOut", time: 2 }); commit("custom blend added"); V2.onRedraw?.(); };
        if (!rows.length) { const none = el("span", "", "none: every change takes the Default Blend"); none.style.cssText = "font-size:11px;color:#6f7b86"; cell.append(none); }
        cell.append(add);
        return cell;
      }
      // ---- a Quest List's steps: a block a step, its words on the first line; its When, what it names (an object for a
      // pad, a place or on / off; an item kind for sold and collected; a counter's name), how many, ↑ and ✕ on the second;
      // the object the arrow goes to (none: what it names) on the third. + Add a step
      function stepsField(f: FieldSpec, lab: HTMLElement, val: unknown, def: Record<string, unknown>, done: (what: string, live?: boolean) => void, V2: ComponentsView): HTMLElement {
        type Step = { text: string; when: string; target?: string; count?: number; guide?: string; fromStart?: boolean };
        const WHENS: [string, string][] = [["padPaid", "A pad is paid"], ["served", "Customers served"], ["sold", "Items sold"], ["collected", "Items collected"], ["processed", "A machine finishes"], ["counter", "A counter reaches"], ["money", "Money reaches"], ["reached", "The player reaches"], ["on", "An object turns on"], ["off", "An object turns off"]];
        const OBJ = new Set(["padPaid", "processed", "reached", "on", "off"]), KINDS = new Set(["sold", "collected"]), COUNTS = new Set(["served", "sold", "collected", "processed", "counter", "money"]);
        const rows: Step[] = (Array.isArray(val) ? val : []).map((r: Partial<Step>) => ({ text: String(r?.text ?? ""), when: String(r?.when ?? "padPaid"), target: r?.target ? String(r.target) : "", count: Number(r?.count) || 1, guide: r?.guide ? String(r.guide) : "" , fromStart: !!r?.fromStart}));
        const cell = el("div", "stepsfield"); cell.style.cssText = "grid-column:1 / -1;display:flex;flex-direction:column;gap:3px;min-width:0;margin-top:4px"; cell.dataset.field = f.key;
        const clean = (r: Step) => { const o: Record<string, unknown> = { text: r.text, when: r.when }; if (r.target && !(r.when === "served" || r.when === "money")) o.target = r.target; if (COUNTS.has(r.when)) o.count = r.count ?? 1; if (COUNTS.has(r.when) && r.when !== "money" && r.fromStart) o.fromStart = true; if (r.guide) o.guide = r.guide; return o; };
        const commit = (what: string, live = false) => { def[f.key] = rows.map(clean); done(what, live); };
        const kinds = V2.pick?.("kind", V2.path) ?? [];
        cell.append(lab);
        const objInput = (r: Step, key: "target" | "guide", k: number, ph: string) => {
          const t = el("input") as HTMLInputElement; t.value = r[key] ?? ""; t.placeholder = ph; t.style.cssText = "flex:1;min-width:0"; t.disabled = !!V2.why; t.dataset.item = `${k}-${key}`;
          const id = `pk-steps-${key}-${k}`, dl = el("datalist"); dl.id = id; for (const n of V2.nodes) dl.append(new Option(n)); t.setAttribute("list", id);
          t.onchange = () => { if (refused(t, r[key] ?? "", false)) return; r[key] = t.value.trim(); commit(`step ${k + 1}: ${key === "guide" ? "arrow at" : "names"} ${r[key]?.split("/").pop() || "(none)"}`); };
          t.addEventListener("input", () => markMissing(t, false)); requestAnimationFrame(() => markMissing(t, false)); takesDrop(t, false, false);
          const pk = pickObjBtn(false, (q) => { r[key] = q; t.value = q; commit(`step ${k + 1}: ${q.split("/").pop()}`); V2.onRedraw?.(); });
          return [dl, t, pk];
        };
        rows.forEach((r, k) => {
          const box = el("div", "steprow"); box.style.cssText = "display:flex;flex-direction:column;gap:2px;padding:3px 4px;border:1px solid #2c3238;border-radius:6px"; box.dataset.row = String(k);
          const num = el("span", "", `${k + 1}`); num.style.cssText = "flex:none;width:14px;color:#8a96a0;font-size:11px;text-align:right";
          const tx = el("input") as HTMLInputElement; tx.value = r.text; tx.placeholder = "what the player reads (Buy the counter)"; tx.style.cssText = "flex:1;min-width:0"; tx.disabled = !!V2.why; tx.dataset.item = `${k}-text`;
          tx.title = "the step's words on the Canvas Text; {n} and {count} put the count in them (else n/count goes after)";
          tx.onchange = () => { r.text = tx.value; commit(`step ${k + 1}: "${r.text}"`); };
          const l1 = el("div"); l1.style.cssText = "display:flex;align-items:center;gap:4px;min-width:0"; l1.append(num, tx);
          const wh = el("select") as HTMLSelectElement; for (const [ov, ol] of WHENS) wh.append(new Option(ol, ov)); wh.value = r.when; wh.disabled = !!V2.why; wh.dataset.item = `${k}-when`; wh.style.cssText = "min-width:0;flex:0 1 auto;max-width:42%"; wh.title = "when the step is done";
          wh.onchange = () => { r.when = wh.value; commit(`step ${k + 1}: ${wh.selectedOptions[0]?.text ?? wh.value}`); V2.onRedraw?.(); };
          const l2 = el("div"); l2.style.cssText = "display:flex;align-items:center;gap:4px;min-width:0"; l2.append(wh);
          if (OBJ.has(r.when)) l2.append(...objInput(r, "target", k, r.when === "padPaid" ? "the pad" : r.when === "processed" ? "the machine (none: any)" : "the object"));
          else if (KINDS.has(r.when) || r.when === "counter") {
            const t = el("input") as HTMLInputElement; t.value = r.target ?? ""; t.placeholder = r.when === "counter" ? "the counter's name" : "an item kind (none: any)"; t.style.cssText = "flex:1;min-width:0"; t.disabled = !!V2.why; t.dataset.item = `${k}-target`;
            if (KINDS.has(r.when)) { const id = `pk-steps-kind-${k}`, dl = el("datalist"); dl.id = id; for (const x of kinds) dl.append(new Option(x)); t.setAttribute("list", id); l2.append(dl); }
            t.onchange = () => { r.target = t.value.trim(); commit(`step ${k + 1}: ${r.target || "any"}`); };
            l2.append(t);
          } else { const sp = el("span"); sp.style.flex = "1"; l2.append(sp); }
          if (COUNTS.has(r.when)) {
            const c = el("input") as HTMLInputElement; c.type = "number"; c.min = "1"; c.step = "1"; c.value = String(r.count ?? 1); c.style.cssText = "width:52px"; c.disabled = !!V2.why; c.dataset.item = `${k}-count`;
            c.title = r.when === "money" ? "the amount the money must reach" : "how many more from when the step shows";
            c.onchange = () => { const n = Math.round(Number(c.value)); r.count = Number.isFinite(n) && n >= 1 ? n : r.count ?? 1; c.value = String(r.count); commit(`step ${k + 1}: ${r.count}`); };
            l2.append(c);
            if (r.when !== "money") {
              // counted from the game's start (a fixed set of things: 9 pieces of rubbish, some cleared before the step shows)
              const fs = el("label"); fs.style.cssText = "display:flex;align-items:center;gap:2px;flex:none;font-size:11px;color:#8a96a0";
              fs.title = "counted from the game's start, not from when the step shows (a fixed set: every piece of rubbish, some maybe cleared before)";
              const cb = el("input") as HTMLInputElement; cb.type = "checkbox"; cb.checked = !!r.fromStart; cb.disabled = !!V2.why; cb.dataset.item = `${k}-fromStart`; cb.style.cssText = "width:auto;margin:0";
              cb.onchange = () => { r.fromStart = cb.checked; commit(`step ${k + 1}: ${cb.checked ? "from the start" : "from when it shows"}`); };
              fs.append(cb, document.createTextNode("all")); l2.append(fs);
            }
          }
          const up = el("button", "", "↑"); up.style.cssText = "flex:none;width:22px;padding:0"; up.title = "move this step one place earlier"; up.setAttribute("aria-label", "Move step earlier"); up.disabled = !!V2.why || k === 0;
          up.onclick = () => { [rows[k - 1], rows[k]] = [rows[k], rows[k - 1]]; commit(`step ${k + 1} moved earlier`); V2.onRedraw?.(); };
          const x = el("button", "", "✕"); x.style.cssText = "flex:none;width:22px;padding:0"; x.title = "take this step out"; x.setAttribute("aria-label", "Remove this step"); x.disabled = !!V2.why;
          x.onclick = () => { rows.splice(k, 1); commit(`step ${k + 1} taken out`); V2.onRedraw?.(); };
          l2.append(up, x);
          const l3 = el("div"); l3.style.cssText = "display:flex;align-items:center;gap:4px;min-width:0";
          const al = el("span", "", "Arrow at"); al.style.cssText = "flex:none;color:#8a96a0;font-size:11px"; al.title = "the object the Guide Arrow points at during this step (none: what the step names)";
          l3.append(al, ...objInput(r, "guide", k, OBJ.has(r.when) ? "(what it names)" : "(none)"));
          box.append(l1, l2, l3); cell.append(box);
        });
        const add = el("button", "add", "+ Add step"); add.style.cssText = "align-self:flex-start;font-size:11px;padding:0 6px"; add.disabled = !!V2.why;
        add.title = "a step: its words, when it is done, what it names";
        add.onclick = () => { rows.push({ text: "", when: "padPaid", target: "", count: 1, guide: "" }); commit("step added"); V2.onRedraw?.(); };
        if (!rows.length) { const none = el("span", "", "none yet: + Add step"); none.style.cssText = "font-size:11px;color:#6f7b86"; cell.append(none); }
        cell.append(add);
        return cell;
      }
      function curveField(f: FieldSpec, val: unknown, def: Record<string, unknown>, done: (what: string) => void, V2: ComponentsView): HTMLElement {
        const cell = el("div", "curvefield"); cell.style.cssText = "display:flex;flex-direction:column;gap:3px;min-width:0"; cell.dataset.field = f.key;
        const has = Array.isArray(val) && val.length > 0;
        if (!has && f.optional) {
          const add = el("button", "addcurve", "+ Curve"); add.style.cssText = "align-self:flex-start;font-size:11px;padding:0 6px"; add.disabled = !!V2.why;
          add.title = (f.hint ? f.hint + " · " : "") + "add one (flat at 1: change it by its keys or a preset)";
          add.onclick = () => { def[f.key] = structuredClone(CURVE_PRESETS.find(([n]) => n === "Constant 1")![1]); done("added"); V2.onRedraw?.(); };
          cell.append(add); return cell;
        }
        // (a copy of the keys, edited in place and written to the field when let go: the value shown may be the component's
        // default, the kit's own constant, which a drag changed for the whole session and Add Component then wrote out:
        // the second review of 2026-12-03)
        const keys = structuredClone(has ? val : CURVE_PRESETS[0][1]) as Curve;
        let graph: SVGSVGElement;
        const changed = (live: boolean) => { if (live) return; def[f.key] = keys; done("curve"); };
        const redraw = () => { const g2 = curveGraph(keys, changed, redraw, f.label.toLowerCase()); graph.replaceWith(g2); graph = g2; };
        graph = curveGraph(keys, changed, redraw, f.label.toLowerCase()); graph.style.height = "84px";
        if (V2.why) graph.style.pointerEvents = "none";
        const row = el("div"); row.style.cssText = "display:flex;gap:4px;align-items:center";
        const pre = el("select", "preset") as HTMLSelectElement; pre.style.cssText = "flex:1;min-width:0;font-size:11px"; pre.disabled = !!V2.why;
        pre.append(new Option("Presets…", "")); for (const [n] of CURVE_PRESETS) pre.append(new Option(n, n));
        pre.title = "Unity's curve presets: the keys replaced by one of these";
        pre.onchange = () => { const p = CURVE_PRESETS.find(([n]) => n === pre.value); pre.value = ""; if (!p) return; keys.length = 0; keys.push(...structuredClone(p[1])); def[f.key] = keys; done(p[0]); redraw(); };
        row.append(pre);
        if (f.optional) {
          const x = el("button", "nocurve", "✕"); x.style.cssText = "flex:none;width:22px;padding:0"; x.title = "take the curve off (the widths alone)"; x.disabled = !!V2.why;
          x.onclick = () => { delete def[f.key]; done("removed"); V2.onRedraw?.(); }; row.append(x);
        }
        cell.append(graph, row);
        return cell;
      }
      // ---- the When → Do list: each rule a "When" line and its "Do" lines; every change recorded at once
      function rulesEditor(def: Record<string, unknown>, key: string, i: number, v: ComponentsView) {
        type Act = { do: string; target?: string; value?: string | number | boolean; name?: string; after?: number };
        const rules = (Array.isArray(def[key]) ? def[key] : (def[key] = [])) as { on: string; target?: string; value?: number; once?: boolean; if?: { if: string; target?: string; op?: string; value?: number | string | boolean }[]; any?: boolean; do: Act[]; else?: Act[] }[];
        const wrap = el("div", "rules"); wrap.style.cssText = "grid-column:1 / -1;display:flex;flex-direction:column;gap:6px;margin-top:2px";
        const lists = new Set<string>();
        const listOf = (from: string) => { const id = `pk-rules-${i}-${from}`; if (!lists.has(from)) { lists.add(from); const dl = el("datalist"); dl.id = id; for (const n of v.choices[from] ?? []) dl.append(new Option(n)); wrap.append(dl); } return id; };
        const changed = (what: string) => { const m = v.list[i].mixed, k = m?.indexOf(key) ?? -1; if (k >= 0) m!.splice(k, 1); v.onChanged(i, what); };
        const redraw = () => v.onRedraw?.();
        const small = "font:inherit;font-size:11px;background:#12161a;color:inherit;border:1px solid #3d464f;border-radius:3px;padding:1px 4px;min-width:0";
        const textIn = (val: unknown, ph: string, from: string | undefined, set: (s: string) => void, w = "") => {
          const t = el("input") as HTMLInputElement; t.value = val === undefined ? "" : String(val); t.placeholder = ph; t.style.cssText = small + (w ? `;width:${w};flex:none` : ";flex:1"); t.title = ph; if (from) t.setAttribute("list", listOf(from)); t.disabled = !!v.why;
          t.onchange = () => set(t.value.trim()); t.onkeydown = (e) => { if (e.key === "Enter") t.blur(); }; return t;
        };
        const sel = (opts: [string, string][], val: string, set: (s: string) => void) => { const s2 = el("select") as HTMLSelectElement; s2.style.cssText = small; for (const [a, b] of opts) s2.append(new Option(b, a)); s2.value = val; s2.disabled = !!v.why; s2.onchange = () => set(s2.value); return s2; };
        const x = (title: string, f: () => void) => { const b = el("button", "", "✕"); b.title = title; b.style.cssText = "flex:none;width:20px;padding:0;font-size:11px"; b.disabled = !!v.why; b.onclick = f; return b; };
        rules.forEach((r, k) => {
          const box = el("div", "rule"); box.dataset.rule = String(k); box.style.cssText = "border:1px solid #2c333a;border-radius:4px;padding:4px 5px;background:#181c20;display:flex;flex-direction:column;gap:3px";
          const w = WHEN.find((z) => z.kind === r.on) ?? WHEN[0];
          const line = el("div"); line.style.cssText = "display:flex;gap:3px;align-items:center";
          const pline = el("div"); pline.style.cssText = "display:flex;gap:3px;align-items:center;padding-left:37px"; // its fields, full width
          const lw = el("b", "", "When"); lw.style.cssText = "font-size:11px;color:#c9a64a;width:34px";
          const when = sel(WHEN.map((z) => [z.kind, z.label]), r.on, (s2) => { r.on = s2; delete r.target; delete r.value; changed(`rule ${k + 1}: when ${WHEN.find((z) => z.kind === s2)?.label}`); redraw(); }); when.className = "when";
          when.style.flex = "1";
          line.append(lw, when);
          if (v.previewRule) { const pb = playBtn("preview its actions now, each at its time (camera moves in the Game view; what needs the game is only named)", () => v.previewRule!(r)); pb.className = "playrule"; line.append(pb); }
          if (w.target) { const t = textIn(r.target, w.target.label, w.target.from, (s2) => { if (s2) r.target = s2; else delete r.target; changed(`rule ${k + 1}: ${w.target!.label} ${s2 || "(none)"}`); }); t.className = "wtarget"; pline.append(t); }
          if (w.value) { pline.append(el("span", "", w.value.label)); const t = textIn(r.value, "0", undefined, (s2) => { const n = Number(s2); if (s2 === "" || !Number.isFinite(n)) delete r.value; else r.value = n; changed(`rule ${k + 1}: ${w.value!.label} ${r.value ?? "0"}`); }, "64px"); t.type = "number"; t.className = "wvalue"; pline.append(t); if (w.value.unit) pline.append(el("span", "", w.value.unit)); }
          const once = el("label"); once.style.cssText = "display:flex;gap:3px;align-items:center;font-size:11px;color:#9aa5b0"; const oc = el("input") as HTMLInputElement; oc.type = "checkbox"; const onceBy = r.on !== "button"; oc.checked = r.once ?? onceBy; oc.style.width = "auto"; oc.disabled = !!v.why;
          // (stored only when it differs from its kind's way: a UI button's rule runs on each press, the others the first time)
          oc.onchange = () => { if (oc.checked === onceBy) delete r.once; else r.once = oc.checked; changed(`rule ${k + 1}: ${oc.checked ? "once" : "every time"}`); }; once.append(oc, "once");
          once.title = onceBy ? "ticked: the first time only; off: each time it happens again" : "off: on each press (a button's way); ticked: the first press only";
          line.append(once, x("take this rule away", () => { rules.splice(k, 1); changed(`rule ${k + 1} removed`); redraw(); }));
          box.append(line); if (pline.childElementCount) box.append(pline);
          // If: its conditions, all of them or any one (Unity's Visual Scripting If)
          const conds = r.if ?? [];
          if (conds.length > 1) {
            const mode = el("div", "ifmode"); mode.style.cssText = "display:flex;gap:3px;align-items:center;padding-left:10px;font-size:11px;color:#9aa5b0";
            const ms = sel([["all", "all of these"], ["any", "any one of these"]], r.any ? "any" : "all", (s2) => { if (s2 === "any") r.any = true; else delete r.any; changed(`rule ${k + 1}: if ${s2 === "any" ? "any one" : "all"}`); });
            ms.className = "ifany"; mode.append(el("span", "", "If"), ms, el("span", "", "hold:")); box.append(mode);
          }
          conds.forEach((c, j) => {
            const spec = IF.find((z) => z.kind === c.if) ?? IF[0];
            const row = el("div", "cond"); row.style.cssText = "display:flex;gap:3px;align-items:center;padding-left:10px;flex-wrap:wrap";
            const li = el("b", "", j ? (r.any ? "or" : "and") : "If"); li.style.cssText = "font-size:11px;color:#6fb3ff;width:24px";
            const what = sel(IF.map((z) => [z.kind, z.label]), spec.kind, (s2) => { c.if = s2; delete c.target; delete c.op; delete c.value; if (s2 === "chance") c.value = 0.5; changed(`rule ${k + 1}: if ${IF.find((z) => z.kind === s2)?.label}`); redraw(); });
            what.className = "ifkind"; what.style.flex = "1"; what.style.minWidth = "96px";
            row.append(li, what);
            if (spec.target) { const t = textIn(c.target, spec.target.label, spec.target.from, (s2) => { if (s2) c.target = s2; else delete c.target; changed(`rule ${k + 1}: if ${spec.label} ${s2 || "(none)"}`); }); t.className = "iftarget"; t.style.minWidth = "80px"; if (spec.target.from === "nodes") takesDrop(t); row.append(t); }
            if (spec.value === "number") {
              const op = sel([[">=", "≥"], [">", ">"], ["==", "="], ["!=", "≠"], ["<=", "≤"], ["<", "<"]], c.op ?? ">=", (s2) => { if (s2 === ">=") delete c.op; else c.op = s2; changed(`rule ${k + 1}: if ${spec.label} ${s2}`); });
              op.className = "ifop"; op.style.flex = "none"; op.style.width = "44px";
              const t = textIn(c.value, "0", undefined, (s2) => { const n = Number(s2); c.value = Number.isFinite(n) ? n : 0; changed(`rule ${k + 1}: if ${spec.label} ${c.op ?? ">="} ${c.value}`); }, "52px"); t.type = "number"; t.className = "ifvalue";
              row.append(op, t);
            } else if (spec.value === "onoff") {
              const yes = spec.kind === "inZone" ? "inside" : "on", no = spec.kind === "inZone" ? "outside" : "off";
              const o = sel([["true", yes], ["false", no]], c.value === false || c.value === "false" ? "false" : "true", (s2) => { if (s2 === "true") delete c.value; else c.value = false; changed(`rule ${k + 1}: if ${spec.label} ${s2 === "true" ? yes : no}`); });
              o.className = "ifvalue"; o.style.flex = "none"; row.append(o);
            } else {
              const t = textIn(c.value ?? 0.5, "0.5", undefined, (s2) => { const n = Number(s2); c.value = Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5; changed(`rule ${k + 1}: a chance of ${c.value}`); }, "52px");
              t.type = "number"; t.step = "0.05"; t.min = "0"; t.max = "1"; t.className = "ifvalue"; t.title = "0 … 1 (0.25: one time in four), drawn each time the rule happens"; row.append(t);
            }
            row.append(x("take this condition away", () => { conds.splice(j, 1); if (!conds.length) { delete r.if; delete r.any; } changed(`rule ${k + 1}: a condition removed`); redraw(); }));
            box.append(row);
          });
          const actRow = (list: Act[], a: Act, j: number, tag: "Do" | "Else") => {
            // (an action in the form before "ui": shown, and saved, as one)
            const was = uiActionOf(a); if (was) { a.do = "ui"; a.name = was.name; if (was.value === undefined) delete a.value; else a.value = was.value; }
            const dd = DO.find((z) => z.kind === a.do) ?? DO[0];
            const row = el("div", "act"); row.style.cssText = "display:flex;flex-direction:column;gap:2px;padding-left:10px";
            const head = el("div"), prow = el("div"); head.style.cssText = "display:flex;gap:3px;align-items:center"; prow.style.cssText = "display:flex;gap:3px;align-items:center;padding-left:27px";
            const ld = el("b", "", tag); ld.style.cssText = `font-size:11px;color:${tag === "Do" ? "#7bd88f" : "#e8a05a"};width:${tag === "Do" ? 24 : 30}px`;
            if (tag === "Else") row.classList.add("else");
            const what = sel(DO.map((z) => [z.kind, z.label]), a.do, (s2) => { a.do = s2; delete a.target; delete a.value; delete a.name; changed(`rule ${k + 1}: do ${DO.find((z) => z.kind === s2)?.label}`); redraw(); }); what.className = "do";
            what.style.flex = "1"; head.append(ld, what);
            if (dd.target) { const t = textIn(a.target, dd.target.label, dd.target.from, (s2) => { if (s2) a.target = s2; else delete a.target; changed(`rule ${k + 1}: ${dd.label} ${s2 || "(none)"}`); }); t.className = "dtarget"; if (dd.target.from === "nodes") takesDrop(t); prow.append(t); }
            if (a.do === "ui") {
              // a UI element: what it does (show, hide, fill, an animation), and a fill's amount
              const DOES: [string, string][] = [["show", "Show"], ["hide", "Hide"], ["fill", "Fill"], ["punch", "Punch"], ["shake", "Shake"], ["in", "Replay"], ["loop", "Loop"], ["stop", "Stop"]];
              const cs = sel(DOES, DOES.some(([o]) => o === a.name) ? String(a.name) : "show", (s2) => { a.name = s2; if (s2 !== "fill") delete a.value; else a.value ??= 1; changed(`rule ${k + 1}: UI ${a.target ?? ""} ${s2}`); redraw(); });
              cs.style.flex = "none"; cs.style.width = "68px";
              cs.title = "Show / Hide (its On show / On hide plays); Fill: a Filled image to an amount; Punch: bigger and back, once; Shake: a wiggle, once; Replay: its On show, then its Loop; Loop: its loop from now; Stop: it stands still";
              prow.append(cs);
              if (a.name === "fill") { prow.style.flexWrap = "wrap"; (prow.querySelector(".dtarget") as HTMLElement | null)?.style.setProperty("min-width", "96px"); const fv = textIn(a.value, "0 … 1", undefined, (s2) => { const n = Number(s2); a.value = Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0; changed(`rule ${k + 1}: fill ${a.value}`); }, "38px"); fv.type = "number"; fv.step = "0.1"; fv.min = "0"; fv.max = "1"; fv.title = "the fill amount (0 … 1) of a Filled image"; prow.append(fv); }
            }
            if (a.do === "shake") {
              // the camera shaken: how hard (u) for how long (s), each with its word (no target)
              const num = (v: unknown, ph: string, f: (n: number | undefined) => void) => { const t = textIn(v as string | number | undefined, ph, undefined, (s2) => { const n = Number(s2); f(s2 === "" || !Number.isFinite(n) ? undefined : n); }, "48px"); t.type = "number"; t.step = "0.05"; t.min = "0"; return t; };
              const sv = num(a.value, "0.3", (n) => { if (n === undefined) delete a.value; else a.value = n; changed(`rule ${k + 1}: shake ${a.value ?? 0.3} u`); }); sv.className = "dvalue"; sv.title = "how far the camera is thrown about (u)";
              const sn = num(a.name, "0.3", (n) => { if (n === undefined) delete a.name; else a.name = String(n); changed(`rule ${k + 1}: shake for ${a.name ?? 0.3} s`); }); sn.className = "dname"; sn.title = "how long it shakes, easing out (s)";
              prow.style.flexWrap = "wrap"; prow.append(el("span", "", "strength"), sv, el("span", "", "u, for"), sn, el("span", "", "s,"));
            }
            if (dd.name && a.do !== "shake" && a.do !== "ui") {
              // (set: the target's components' fields; param: its Animator's parameters)
              const nm = textIn(a.name, dd.name.label, undefined, (s2) => { if (s2) a.name = s2; else delete a.name; changed(`rule ${k + 1}: ${a.do === "set" ? "field" : a.do === "fx" ? "at" : a.do === "move" ? "to" : "parameter"} ${s2}`); }, a.do === "set" ? "120px" : "80px");
              nm.className = "dname"; prow.append(nm);
              if (a.do === "fx" || a.do === "move") { nm.setAttribute("list", listOf("nodes")); nm.style.width = "120px"; takesDrop(nm); }
              const pk = a.do === "set" ? "set" : a.do === "param" ? "param" : "";
              if (pk && a.target) prow.append(...pickBeside(nm, v.pick?.(pk, a.target) ?? [], false, pk === "set" ? "a field of its components" : "an Animator parameter", `pk-rules-${i}-${k}-${j}-name`));
            }
            if (dd.value && a.do !== "shake" && a.do !== "ui") {
              const vk = dd.value.kind, set = (val: string | number | boolean) => { a.value = val; changed(`rule ${k + 1}: ${dd.label} ${val}`); };
              if (vk === "onoff") prow.append(sel([["true", "on"], ["false", "off"]], a.value === false || a.value === "false" ? "false" : "true", (s2) => set(s2 === "true")));
              else if (vk === "winfail") prow.append(sel([["win", "win"], ["fail", "fail"]], a.value === "fail" ? "fail" : "win", (s2) => set(s2)));
              else if (vk === "choice") { const os = dd.value.options ?? [], cs = sel(os, os.some(([o]) => o === a.value) ? String(a.value) : os[0]?.[0] ?? "", (s2) => set(s2)); cs.style.flex = "none"; cs.style.width = "auto"; cs.style.maxWidth = "40%"; if (a.do === "uianim") cs.title = "Punch: bigger and back, once; Shake: a wiggle, once; Replay: its On show, then its Loop; Loop: its loop from now; Stop: it stands still"; prow.append(cs); }
              else { const t = textIn(a.value, dd.value.label, dd.value.from, (s2) => { if (vk === "number") { const n = Number(s2); set(Number.isFinite(n) ? n : 0); } else if (s2) set(s2); else { delete a.value; changed(`rule ${k + 1}: ${dd.label}`); } }, vk === "number" ? "64px" : ""); if (vk === "number") t.type = "number"; t.className = "dvalue"; prow.append(t); if (a.do === "clip" && a.target) prow.append(...pickBeside(t, v.pick?.("clip", a.target) ?? [], false, "a clip of its", `pk-rules-${i}-${k}-${j}-clip`)); }
            }
            const af = textIn(a.after, "0", undefined, (s2) => { const n = Number(s2); if (!s2 || !Number.isFinite(n) || n <= 0) delete a.after; else a.after = n; changed(`rule ${k + 1}: after ${a.after ?? 0} s`); }, "40px");
            af.type = "number"; af.step = "0.1"; af.min = "0"; af.title = "seconds after the rule fires"; af.className = "after";
            prow.append(el("span", "", "after"), af, el("span", "", "s"));
            head.append(x("take this away", () => { list.splice(j, 1); if (tag === "Else" && !list.length) delete r.else; changed(`rule ${k + 1}: an action removed`); redraw(); }));
            row.append(head, prow); box.append(row);
          };
          r.do.forEach((a, j) => actRow(r.do, a, j, "Do"));
          if (r.else?.length) { const sep = el("div", "", r.if?.length ? "Else (the conditions not met):" : "Else (runs when an If is added and not met):"); sep.style.cssText = "font-size:10px;color:#8a7356;padding-left:10px;margin-top:2px"; box.append(sep); r.else.forEach((a, j) => actRow(r.else!, a, j, "Else")); }
          const btns = el("div"); btns.style.cssText = "display:flex;gap:4px;margin-left:10px";
          const addIf = el("button", "addif", "+ If"); addIf.style.cssText = "font-size:11px;padding:0 6px"; addIf.disabled = !!v.why; addIf.title = "a condition checked as it happens (a counter, money, an object on, the player in a zone, a chance…)";
          addIf.onclick = () => { (r.if ??= []).push({ if: "counter", target: "", value: 1 }); changed(`rule ${k + 1}: a condition added`); redraw(); };
          const addDo = el("button", "adddo", "+ Do"); addDo.style.cssText = "font-size:11px;padding:0 6px"; addDo.disabled = !!v.why;
          addDo.onclick = () => { r.do.push({ do: "active", target: "", value: true }); changed(`rule ${k + 1}: an action added`); redraw(); };
          const addElse = el("button", "addelse", "+ Else"); addElse.style.cssText = "font-size:11px;padding:0 6px"; addElse.disabled = !!v.why; addElse.title = "what it does when its conditions are not met";
          addElse.onclick = () => { (r.else ??= []).push({ do: "active", target: "", value: true }); changed(`rule ${k + 1}: an Else action added`); redraw(); };
          btns.append(addIf, addDo, addElse); box.append(btns); wrap.append(box);
        });
        const addRule = el("button", "addrule", "+ Add Rule"); addRule.style.cssText = "align-self:flex-start;font-size:11px;padding:1px 8px"; addRule.disabled = !!v.why;
        addRule.onclick = () => { rules.push({ on: "start", do: [] }); changed("a rule added"); redraw(); };
        if (!rules.length) { const n = el("div", "", "No rule yet: + Add Rule, pick When, then + Do."); n.style.cssText = "color:#6f7b86;font-size:11px"; wrap.append(n); }
        wrap.append(addRule);
        return wrap;
      }
      // (the pane that scrolls: the field in use is put back where it was on screen once drawn)
      let scroller = compBlock.parentElement; while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
      const putBack = keepPlace(scroller);
      compBlock.textContent = "";
      compBlock.style.display = v && v.list.length ? "" : "none";
      if (!v) return;
      v.list.forEach((item, i) => {
        const { spec, def } = item, mixed = item.mixed ?? [], over = item.over ?? [];
        // a field set: then it is set on every selected object (no longer mixed)
        // (`live`: typed or dragged: shown at once, the undo step when it is let go)
        const fchanged = (key: string, what: string, live = false) => { const k = mixed.indexOf(key); if (k >= 0) mixed.splice(k, 1); v.onChanged(i, what, live); };
        const box = el("div", "comp"); box.dataset.type = spec.type;
        const head = el("div"); head.style.cssText = "display:flex;align-items:center;gap:6px";
        const h4 = el("h4", "", spec.label); h4.style.flex = "1"; h4.title = spec.about;
        if (item.from) { const t = el("span", "from", item.from === "this instance" ? "added on this instance" : item.from); t.style.cssText = "font:500 10px Inter,system-ui,sans-serif;color:#8ab4e8;margin-left:6px;text-transform:none;letter-spacing:0"; h4.append(t); }
        const rmWhy = item.removeWhy ?? v.why;
        const rm = el("button", "remove", "Remove Component"); rm.style.cssText = "font-size:11px;padding:1px 6px"; rm.disabled = !!rmWhy;
        rm.title = rmWhy ?? `take the ${spec.label} off ${v.many && v.many > 1 ? `the ${v.many} objects` : "this object"} (⌘Z puts it back)`; rm.onclick = () => v.onRemove(i);
        head.append(h4, rm);
        if (item.menu) { const b = el("button", "dots", "⋮"); b.title = "Move Up / Down, Copy, Paste values, Reset, Revert, Apply to Prefab"; b.style.cssText = "padding:0 6px;font-weight:600"; b.onclick = (e) => { e.stopPropagation(); const r = b.getBoundingClientRect(); popup(item.menu!().map((x) => menuItem(x.label, "", x.run, x.off)), r.right - 220, r.bottom + 2); }; head.append(b); }
        box.append(head);
        const about = el("div", "", spec.about); about.style.cssText = "color:#6f7b86;font-size:11px;margin:0 0 4px"; box.append(about);
        if (item.problems?.length) {
          const pb = el("div", "problems"); pb.style.cssText = "border:1px solid #6b5520;background:#2a2210;border-radius:4px;padding:4px 6px;margin:0 0 6px;font-size:11px;color:#f0c674;display:flex;flex-direction:column;gap:2px";
          for (const t of item.problems) pb.append(el("div", "", "⚠ " + t));
          box.append(pb);
        }
        const notes = [
          item.from && item.from !== "this instance" ? `From ${item.from}: a field in blue is this instance's own value; ⋮ › Revert or Apply to Prefab.` : "",
          item.from === "this instance" ? "Added on this instance only: ⋮ › Apply to Prefab gives it to every instance." : "",
          v.many && v.many > 1 ? `${v.many} objects selected: a change is made on all of them; a field shown — differs between them.` : "",
        ].filter(Boolean);
        if (notes.length) { const n = el("div", "compnote", notes.join(" ")); n.style.cssText = "color:#8ab4e8;font-size:11px;margin:0 0 4px"; box.append(n); }
        const g = el("div", "ed-cfg"); g.style.gridTemplateColumns = "118px 1fr";
        let group = "";
        for (const f of spec.fields) {
          // (a field that does nothing while another has a value: hidden then, Tyler, 2026-11-30, a Patrol's At the end with Loop on)
          if (f.hideIf && (def[f.hideIf.key] ?? item.defaults?.[f.hideIf.key]) === f.hideIf.is) continue;
          if (f.showIf) { const now = def[f.showIf.key] ?? item.defaults?.[f.showIf.key], is = f.showIf.is; if (Array.isArray(is) ? !is.includes(now) : now !== is) continue; }
          // (a field others show or hide by: the section drawn again when it changes)
          const steers = spec.fields.some((x) => x.hideIf?.key === f.key || x.showIf?.key === f.key || x.ownSprite?.when.key === f.key);
          if ((f.group ?? "") !== group) { group = f.group ?? ""; if (group) { const gh = el("div", "", group); gh.style.cssText = "grid-column:1 / -1;color:#c9a64a;font-size:10px;text-transform:uppercase;letter-spacing:.05em;margin-top:6px"; g.append(gh); } }
          const lab = el("span", "", f.label); if (f.hint) lab.title = f.hint;
          const isMixed = mixed.includes(f.key);
          if (over.includes(f.key)) { lab.className = "over"; lab.style.cssText = "font-weight:600;color:#cfe3ff;border-left:2px solid #3d8fe0;padding-left:4px;margin-left:-6px"; lab.title = `${f.hint ? f.hint + " · " : ""}this instance's own value (⋮ › Revert: the prefab's)`; }
          if (isMixed) lab.append(el("span", "", " —"));
          let input: HTMLInputElement | HTMLSelectElement;
          // (a field one of the object's own sprites draws: that sprite's image, what the view shows)
          const own = item.own?.[f.key];
          if (own) lab.title = `${f.hint ? f.hint + " · " : ""}drawn by its own sprite ${own.path.slice(v.path.length + 1)}: a new image goes into it`;
          const val = own ? own.image : def[f.key] ?? item.defaults?.[f.key], beside: HTMLElement[] = []; // (a field left out: the game's default)
          if (f.kind === "bool") {
            const cb = el("input") as HTMLInputElement; cb.type = "checkbox"; cb.checked = !!val; cb.indeterminate = isMixed; cb.style.cssText = "width:auto;justify-self:start";
            cb.onchange = () => { def[f.key] = cb.checked; fchanged(f.key, `${f.label} ${cb.checked ? "on" : "off"}`); if (steers) v.onRedraw?.(); }; input = cb;
          } else if (f.kind === "rules") {
            g.append(rulesEditor(def, f.key, i, v));
            continue;
          } else if (f.kind === "curve") {
            g.append(lab, curveField(f, val, def, (what) => fchanged(f.key, what), v));
            continue;
          } else if (f.kind === "steps") {
            g.append(stepsField(f, lab, val, def, (what, live) => fchanged(f.key, what, live), v));
            continue;
          } else if (f.kind === "blends") {
            g.append(blendsField(f, lab, val, def, (what, live) => fchanged(f.key, what, live), v));
            continue;
          } else if (f.kind === "nodes") {
            // a list of objects: a row each (its path, picked from the scene's), ✕, + Add
            const list = (Array.isArray(val) ? [...val] : []) as string[], wrap = el("div"); wrap.style.cssText = "display:flex;flex-direction:column;gap:2px;min-width:0;flex:1";
            const id = `pk-comp-nodes-${i}-${f.key}`, dl = el("datalist"); dl.id = id; for (const n of [...v.nodes, ...(f.bones ? v.bones ?? [] : [])]) dl.append(new Option(n)); wrap.append(dl);
            // (Unity's Sources: a weight beside each object, kept in step with the list in `f.weights`)
            const wk = f.weights, wts = wk ? list.map((_, k) => { const x = Number(((def[wk] ?? item.defaults?.[wk]) as unknown[] | undefined)?.[k] ?? 1); return Number.isFinite(x) ? x : 1; }) : [];
            const commit = (what: string, live = false) => {
              if (wk) { const keep = list.map((x, k) => [x, wts[k] ?? 1] as const).filter(([x]) => x); def[f.key] = keep.map(([x]) => x); def[wk] = keep.map(([, w]) => w); }
              else def[f.key] = list.filter((x) => x);
              fchanged(f.key, `${f.label} ${what}`, live);
            };
            const okDrop = (q: string) => !!v.isNode?.(q) || (!!f.bones && !!v.isBone?.(q));
            list.forEach((pth, k) => {
              const r = el("div"); r.style.cssText = "display:flex;gap:3px;min-width:0";
              const t = el("input") as HTMLInputElement; t.setAttribute("list", id); t.value = pth; t.style.cssText = "flex:1;min-width:0"; t.dataset.item = String(k); if (v.why) t.disabled = true;
              t.onchange = () => { if (refused(t, list[k] ?? "", !!f.bones)) return; const q = keepPath(t.value.replace(/^\s+/, "")); list[k] = q; commit(q || "(empty)"); }; takesDrop(t, false, f.bones);
              t.addEventListener("input", () => markMissing(t, !!f.bones));
              const pk = pickObjBtn(!!f.bones, (q) => { list[k] = q; t.value = q; commit(`+ ${q}`); v.onRedraw?.(); });
              // a long path cut at its end said nothing ("Map/Pads/H…" four times): its end shows, the object's name; the
              // whole path in the tooltip
              t.title = pth; markMissing(t, !!f.bones); const toEnd = () => { if (document.activeElement !== t) t.scrollLeft = t.scrollWidth; };
              requestAnimationFrame(toEnd); t.addEventListener("blur", toEnd);
              const x = el("button", "", "✕"); x.style.cssText = "flex:none;width:22px;padding:0"; x.title = "take it out of the list"; x.disabled = !!v.why;
              x.onclick = () => { const was = list.splice(k, 1)[0]; wts.splice(k, 1); commit(`without ${was}`); v.onRedraw?.(); };
              // ↑ one place earlier (a list in order: an unlock order, a guide arrow's targets, a route's points)
              const up = el("button", "", "↑"); up.style.cssText = "flex:none;width:22px;padding:0"; up.title = "move it one place earlier in the list";
              up.setAttribute("aria-label", "Move earlier"); up.disabled = !!v.why || k === 0;
              up.onclick = () => { [list[k - 1], list[k]] = [list[k], list[k - 1]]; [wts[k - 1], wts[k]] = [wts[k], wts[k - 1]]; commit(`${list[k - 1].split("/").pop()} moved earlier`); v.onRedraw?.(); };
              if (wk) {
                const w = el("input") as HTMLInputElement; w.type = "number"; w.min = "0"; w.max = "1"; w.step = "0.05"; w.value = String(wts[k] ?? 1); w.className = "weight";
                w.style.cssText = "flex:none;width:48px"; w.title = "this source's weight (0 … 1): how much it counts in the target"; w.disabled = !!v.why; w.dataset.item = String(k);
                w.oninput = () => { const n = Number(w.value); if (w.value === "" || !Number.isFinite(n)) return; wts[k] = Math.max(0, Math.min(1, n)); commit(`${(pth || "").split("/").pop()} weight ${wts[k]}`, true); };
                // (left empty or not a number: the weight before the typing put back, never 0: Number("") is 0, and the source
                // was silently turned off, the final review since 0.5.36)
                let wasW: number | null = null; w.onfocus = () => { wasW = wts[k] ?? 1; };
                w.onchange = () => { const n = num(w.value); wts[k] = n !== null ? Math.max(0, Math.min(1, n)) : (wasW ?? wts[k] ?? 1); wasW = null; w.value = String(wts[k]); commit(`${(pth || "").split("/").pop()} weight ${wts[k]}`); };
                r.append(t, pk, w, up, x);
              } else r.append(t, pk, up, x);
              wrap.append(r);
            });
            const add = el("button", "add", "+ Add"); add.style.cssText = "align-self:flex-start;font-size:11px;padding:0 6px"; add.disabled = !!v.why;
            add.title = `add an object (its path; the field offers the scene's${f.bones ? " and the characters' bones" : ""}), or drop one here from the Hierarchy`; add.onclick = () => { list.push(""); def[f.key] = list; if (wk) { wts.push(1); def[wk] = [...wts]; } v.onRedraw?.(); };
            add.addEventListener("dragover", (e) => { if (!v.why && v.isNode && e.dataTransfer?.types.includes("text/plain")) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } });
            add.addEventListener("drop", (e) => { const q = e.dataTransfer?.getData("text/plain") ?? ""; if (!q || !okDrop(q)) return; e.preventDefault(); if (!list.includes(q)) { list.push(q); wts.push(1); commit(`+ ${q}`); v.onRedraw?.(); } });
            if (f.path && v.onNewPoint) {
              // a route: a new point made in the scene a step past the last, added to the list (then moved with the Move tool)
              const np = el("button", "add", "+ New point"); np.style.cssText = "align-self:flex-start;font-size:11px;padding:0 6px"; np.disabled = !!v.why;
              np.title = "make an empty object a step past the route's last point and add it here; move it with the Move tool (the route shows in the Scene view while this object or a point is selected)";
              np.onclick = () => v.onNewPoint!(spec.type, f.key, f.label, [...list].reverse().find((x) => x) ?? null);
              const row = el("div"); row.style.cssText = "display:flex;gap:4px"; add.remove(); row.append(add, np); wrap.append(row);
            } else wrap.append(add);
            wrap.dataset.field = f.key;
            g.append(lab, wrap);
            continue;
          } else if (f.kind === "layermask") {
            g.append(lab, layerMaskField(f, Number(val ?? -1) | 0, v.layers ?? [[0, "Default"]], isMixed, !!v.why, (mask, what) => { def[f.key] = mask; fchanged(f.key, `${f.label} ${what}`); }));
            continue;
          } else if (f.kind === "choice" || f.kind === "sprite" || f.kind === "font" || f.kind === "sortinglayer" || f.kind === "rendertexture") {
            const sel = el("select") as HTMLSelectElement;
            const opts: [string, string][] = f.kind === "sprite" ? [["", "(none)"], ...v.sprites.map((x): [string, string] => [x, x])] : f.kind === "font" ? [["", "(the system's)"], ...v.fonts.map((x): [string, string] => [x, x])]
              : f.kind === "rendertexture" ? [["", "None (the screen)"], ...(v.pick?.("rendertexture", v.path) ?? []).map((x): [string, string] => [x, x])]
              : f.kind === "sortinglayer" ? (v.sortingLayers?.length ? v.sortingLayers : ["Default"]).map((x): [string, string] => [x, x]) : f.choices ?? [];
            for (const [ov, ol] of opts) sel.append(new Option(ol, ov));
            if (val !== undefined && !opts.some(([ov]) => ov === String(val))) sel.append(new Option(`${val} (missing)`, String(val)));
            if (isMixed) sel.append(new Option("—", "\u0000mixed"));
            sel.value = isMixed ? "\u0000mixed" : String(val ?? ""); sel.onchange = () => { if (sel.value === "\u0000mixed") return; def[f.key] = sel.value; fchanged(f.key, `${f.label} ${sel.value || "none"}`); if (steers) v.onRedraw?.(); }; input = sel;
          } else {
            const t = el("input") as HTMLInputElement;
            if (f.kind === "number") { t.type = "number"; if (f.min !== undefined) t.min = String(f.min); if (f.max !== undefined) t.max = String(f.max); t.step = String(f.step ?? 0.1); }
            if (f.kind === "node") { const id = `pk-comp-nodes-${i}-${f.key}`; t.setAttribute("list", id); const dl = el("datalist"); dl.id = id; for (const n of [...v.nodes, ...(f.bones ? v.bones ?? [] : [])]) dl.append(new Option(n)); g.append(dl); t.placeholder = f.many ? "objects' paths, with commas" : f.bones ? "an object's or a bone's path" : "an object's path"; takesDrop(t, !!f.many, f.bones);
              beside.push(pickObjBtn(!!f.bones, (q) => put(t, q, !!f.many))); t.addEventListener("input", () => markMissing(t, !!f.bones)); requestAnimationFrame(() => markMissing(t, !!f.bones)); }
            const PICK: Record<string, string> = { fx: "an effect or FX object", clip: "a clip of this object's", param: "an Animator parameter", kind: "an item kind", material: "a material", uitext: "a Text on the Canvas", uiel: "an element of the Canvas" };
            if (PICK[f.kind]) {
              const many = f.kind === "fx" || !!f.many || f.key === "kinds" || f.key === "topKinds";
              beside.push(...pickBeside(t, v.pick?.(f.kind, v.path) ?? [], many, PICK[f.kind], `pk-comp-${f.kind}-${i}-${f.key}`));
              t.placeholder = f.kind === "fx" ? "effects or FX objects (▾ or drag)" : `${PICK[f.kind]} (▾)`;
              if (f.kind === "fx") takesDrop(t, true);
            }
            const pv = f.kind === "fx" ? "fx" : f.kind === "clip" ? "clip" : f.kind === "node" && /[sS]ound$/.test(f.key) ? "sound" : null;
            if (pv && v.previewField) beside.push(playBtn(pv === "fx" ? "play it here now (the edit view)" : pv === "clip" ? "play the clip on this object now (the pose comes back after)" : "hear it now", () => v.previewField!(pv, t.value.trim(), v.path)));
            if (f.kind === "color") {
              const sw = el("input") as HTMLInputElement; sw.type = "color"; sw.style.cssText = "flex:none;width:26px;height:20px;padding:0;border:1px solid #3d464f;border-radius:3px;background:none;cursor:pointer";
              const hex = (x: unknown) => (typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x) ? x : "#ffffff");
              sw.value = hex(val); sw.disabled = !!v.why; sw.title = "pick the colour";
              // (dragged in the picker: the colour shows at once; the undo step when the picker lets go)
              sw.oninput = () => { t.value = sw.value; def[f.key] = sw.value; fchanged(f.key, `${f.label} ${sw.value}`, true); };
              sw.onchange = () => { t.value = sw.value; t.dispatchEvent(new Event("change")); };
              t.addEventListener("change", () => { sw.value = hex(t.value.trim()); });
              t.placeholder = "#rrggbb"; beside.push(sw);
            }
            t.value = val === undefined || isMixed ? "" : String(val); if (isMixed) t.placeholder = "—";
            // a number typed or dragged shows at once (its undo step on change); a colour typed in full too
            let moved = false;
            t.oninput = () => {
              if (f.kind === "number") {
                let n = Number(t.value); if (t.value === "" || !Number.isFinite(n)) return;
                if (f.min !== undefined) n = Math.max(f.min, n); if (f.max !== undefined) n = Math.min(f.max, n);
                def[f.key] = n;
              } else if (f.kind === "color" && /^#[0-9a-f]{6}$/i.test(t.value.trim())) def[f.key] = t.value.trim();
              else return;
              moved = true; fchanged(f.key, `${f.label} ${def[f.key]}${f.unit && f.kind === "number" ? ` ${f.unit}` : ""}`, true);
            };
            t.onchange = () => {
              if (f.kind === "number") {
                let n = Number(t.value); if (t.value === "" || !Number.isFinite(n)) {
                  // (typed live, then emptied: put back as it was, never the typed value committed; the second review of 2026-12-03)
                  if (moved) { moved = false; if (v.onRevert) { v.onRevert(); return; } fchanged(f.key, `${f.label} ${def[f.key]}`); }
                  t.value = isMixed && mixed.includes(f.key) ? "" : String(def[f.key] ?? ""); return;
                }
                if (f.min !== undefined) n = Math.max(f.min, n); if (f.max !== undefined) n = Math.min(f.max, n);
                def[f.key] = n; t.value = String(n);
              } else if (f.kind === "node" && refused(t, isMixed ? "" : String(def[f.key] ?? ""), !!f.bones)) return;
              else def[f.key] = t.value.trim();
              moved = false;
              fchanged(f.key, `${f.label} ${def[f.key]}${f.unit && f.kind === "number" ? ` ${f.unit}` : ""}`);
            };
            t.onkeydown = (e) => { if (e.key === "Enter") t.blur(); };
            input = t;
          }
          input.dataset.field = f.key; if (f.hint) input.title = f.hint; if (v.why) input.disabled = true;
          const cell = el("div"); cell.style.cssText = "display:flex;gap:4px;align-items:center;min-width:0"; cell.append(input, ...beside);
          if (f.unit && f.kind === "number") { const u = el("span", "", f.unit); u.style.cssText = "color:#8a96a3;font-size:11px"; cell.append(u); }
          g.append(lab, cell);
        }
        box.append(g);
        if (spec.code) { const c = el("div", "code", spec.code.replace("{path}", v.path)); c.style.cssText = "font:11px ui-monospace,Menlo,monospace;color:#b8e0b8;margin:4px 0 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"; c.title = "the game's code reaches it so"; box.append(c); }
        compBlock.append(box);
      });
      putBack();
    },
    showCodeLayers(v) {
      codeLayersBlock.textContent = "";
      codeLayersBlock.style.display = v ? "" : "none";
      if (!v) return;
      const head = el("div"); head.style.cssText = "display:flex;align-items:center;gap:6px";
      const h4 = el("h4", "", "Animation Layers"); h4.style.flex = "1";
      h4.title = "Animancer's layers: the game's code plays a clip on one (the Base Layer is the object's own), no state machine";
      const add = el("button", "add", "+ Add Layer"); add.style.cssText = "font-size:11px;padding:1px 6px"; add.disabled = !!v.why;
      add.title = v.why ?? "a layer over the Base Layer: a clip played on it shows over the one below (by its weight), only on the parts its mask keeps";
      add.onclick = () => {
        const names = new Set([...v.taken, ...v.layers.map((l) => l.name)]);
        let n = v.choices.parts ? "Upper Body" : "Layer 1"; for (let i = 2; names.has(n); i++) n = v.choices.parts ? `Upper Body ${i}` : `Layer ${i}`;
        v.layers.push({ name: n }); v.onChanged(`layer ${n} added`);
      };
      head.append(h4, add); codeLayersBlock.append(head);
      if (!v.layers.length) {
        const n = el("div", "", "None yet: + Add Layer, then the code plays a clip on it (an arm waving while the legs walk)."); n.style.cssText = "color:#6f7b86;font-size:11px;margin:3px 0 6px"; codeLayersBlock.append(n);
        return;
      }
      v.layers.forEach((l, i) => {
        const box = el("div", "layer"); box.dataset.layer = l.name; box.style.cssText = "border:1px solid #2c333a;border-radius:4px;padding:5px 6px;margin:4px 0;background:#181c20";
        const g = el("div", "ed-cfg"); g.style.gridTemplateColumns = "78px 1fr";
        // its name (the code plays on it by this name), ✕ takes it away
        const nr = el("div"); nr.style.cssText = "display:flex;gap:3px;align-items:center;min-width:0";
        const name = el("input", "lname") as HTMLInputElement; name.value = l.name; name.style.cssText = "flex:1;min-width:0";
        name.title = "the code plays on the layer by this name: { layer: \"" + l.name + "\" }";
        name.onchange = () => {
          const to = name.value.trim();
          if (!to || to === "Base Layer" || v.taken.includes(to) || v.layers.some((x) => x !== l && x.name === to)) { name.value = l.name; return; }
          const was = l.name; l.name = to; v.onChanged(`layer ${was} renamed ${to}`);
        };
        name.onkeydown = (e) => { if (e.key === "Enter") name.blur(); };
        const rm = el("button", "lremove", "✕"); rm.style.cssText = "flex:none;width:22px;padding:0"; rm.title = "take this layer away (a clip the code plays on it then warns)";
        rm.onclick = () => { v.layers.splice(i, 1); v.onChanged(`layer ${l.name} removed`); };
        nr.append(name, rm); g.append(el("span", "", "Name"), nr);
        const wr = el("div"); wr.style.cssText = "display:flex;gap:4px;align-items:center;min-width:0";
        const w = el("input", "lweight") as HTMLInputElement, wn = el("input") as HTMLInputElement;
        w.type = "range"; w.min = "0"; w.max = "1"; w.step = "0.01"; w.value = String(l.weight ?? 1); w.style.cssText = "flex:1;min-width:0";
        wn.type = "number"; wn.step = "0.01"; wn.value = String(l.weight ?? 1); wn.style.cssText = "width:50px;flex:none";
        const setW = (x: number, live: boolean) => { const k = Math.round(Math.min(1, Math.max(0, x)) * 100) / 100; if (k === 1) delete l.weight; else l.weight = k; w.value = wn.value = String(k); v.onChanged(`layer ${l.name}: weight ${k}`, live); };
        w.oninput = () => setW(Number(w.value), true); w.onchange = () => setW(Number(w.value), false); wn.onchange = () => setW(Number(wn.value), false);
        w.title = `how much the layer shows over the one below (0 none, 1 all); the code changes it: keyClips.setLayerWeight("${v.path}", "${l.name}", w)`;
        wr.append(w, wn); g.append(el("span", "", "Weight"), wr);
        const bl = el("select", "lblend") as HTMLSelectElement;
        for (const [val, t] of [["override", "Override"], ["additive", "Additive"]]) bl.append(new Option(t, val));
        bl.value = l.blending ?? "override"; bl.title = "Override: its clip's values replace the ones under it (by its weight); Additive: its clip's moves from its first frame are added";
        bl.onchange = () => { if (bl.value === "additive") l.blending = "additive"; else delete l.blending; v.onChanged(`layer ${l.name}: ${bl.value}`); };
        g.append(el("span", "", "Blending"), bl);
        // Unity's Avatar Mask: a humanoid's body parts ticked, else the object's nodes
        const mr = el("div"); mr.style.cssText = "display:flex;gap:4px;align-items:center";
        const ms = el("span", "", !l.mask ? "None: every node" : l.mask.parts ? (l.mask.parts.length ? `${l.mask.parts.length} part${l.mask.parts.length === 1 ? "" : "s"}` : "nothing ticked") : `${l.mask.include.length} node${l.mask.include.length === 1 ? "" : "s"}`);
        ms.style.cssText = `flex:1;color:${l.mask && !l.mask.include.length ? "#e0a050" : "#9aa5b0"}`;
        const mb = el("button", "lmask", l.mask ? "Remove" : "Add Mask"); mb.style.cssText = "font-size:11px;padding:1px 6px";
        mb.title = l.mask ? "no mask: the layer moves every node its clip keys" : "keep this layer to some parts of the object (the upper body, an arm)";
        mb.onclick = () => { if (l.mask) delete l.mask; else l.mask = { ...(v.choices.parts ? { parts: [] } : {}), include: [] }; v.onChanged(`layer ${l.name}: ${l.mask ? "mask added" : "mask removed"}`); };
        mr.append(ms, mb); g.append(el("span", "", "Avatar Mask"), mr);
        box.append(g);
        if (l.mask) {
          const m = l.mask, list = el("div", "mask"); list.style.cssText = "display:flex;flex-direction:column;gap:1px;margin:3px 0 0 78px;max-height:180px;overflow:auto";
          const tick = (label: string, on: boolean, title: string, change: (on: boolean) => void, pad = 0, off = false) => {
            const lb = el("label"); lb.style.cssText = `display:flex;gap:5px;align-items:center;padding-left:${pad}px;cursor:pointer`; lb.title = title;
            const cb = el("input") as HTMLInputElement; cb.type = "checkbox"; cb.checked = on; cb.disabled = off || !!v.why; cb.style.width = "auto"; cb.onchange = () => change(cb.checked);
            lb.append(cb, document.createTextNode(label)); list.append(lb); return cb;
          };
          if (v.choices.parts) {
            const parts = v.choices.parts;
            for (const p of parts) tick(p.label, !!m.parts?.includes(p.id), p.include.length ? p.include.join(", ") : "the avatar has no bone for this part (Configure Avatar)", (on) => {
              const set = new Set(m.parts ?? []); if (on) set.add(p.id); else set.delete(p.id);
              m.parts = parts.filter((x) => set.has(x.id)).map((x) => x.id);
              m.include = [...new Set(parts.filter((x) => set.has(x.id)).flatMap((x) => x.include))];
              v.onChanged(`layer ${l.name}: mask ${m.parts.join(", ") || "empty"}`);
            }, 0, !p.include.length).dataset.part = p.id;
          } else {
            for (const n of v.choices.nodes) {
              const key = `${n.rel}/**`;
              tick(n.rel.split("/").pop()!, m.include.includes(key), `${n.rel} and everything under it`, (on) => { m.include = on ? [...m.include, key] : m.include.filter((x) => x !== key); v.onChanged(`layer ${l.name}: mask ${m.include.length} node(s)`); }, n.depth * 10).dataset.node = n.rel;
            }
            if (!v.choices.nodes.length) list.append(el("div", "", "The object has no nodes under it to keep."));
          }
          box.append(list);
        }
        codeLayersBlock.append(box);
      });
      // the line the game's code writes, as the Live window's: copied with a click
      const code = `keyClips.play("${v.path}", "${v.clip}", { layer: "${v.layers[0].name}" });`;
      const line = el("div", "code", code); line.style.cssText = "font:11px ui-monospace,Menlo,monospace;color:#b8e0b8;background:#101316;border:1px solid #2c333a;border-radius:3px;padding:3px 6px;margin:4px 0 2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:copy";
      line.title = "the game's code plays a clip on the layer (click to copy); hide the layer again with keyClips.setLayerWeight(…, 0)";
      line.onclick = () => { void navigator.clipboard?.writeText(code).catch(() => {}); line.style.borderColor = "#7bd88f"; setTimeout(() => (line.style.borderColor = "#2c333a"), 600); };
      const n = el("div", "", "Try it in Window › Live Inspector: pick the layer, click a clip."); n.style.cssText = "color:#6f7b86;font-size:11px;margin:0 0 6px";
      codeLayersBlock.append(line, n);
      if (v.why) for (const i of codeLayersBlock.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>("input,button,select")) if (!i.classList.contains("code")) i.disabled = true;
    },
    showAudio(v) {
      audioBlock.textContent = "";
      audioBlock.style.display = v ? "" : "none";
      if (!v) return;
      const head = el("div"); head.style.cssText = "display:flex;align-items:center;gap:6px";
      const h4 = el("h4", "", "Audio Source"); h4.style.flex = "1";
      const rm = el("button", "", "Remove Component"); rm.style.cssText = "font-size:11px;padding:1px 6px"; rm.disabled = !!v.why;
      rm.title = v.why ?? "take the Audio Source off this object (its sound stays in assets/audio); saved at once, ⌘Z puts it back";
      rm.onclick = () => v.onRemove();
      head.append(h4, rm); audioBlock.append(head);
      const g = el("div", "ed-cfg"); g.style.gridTemplateColumns = "90px 1fr";
      // Unity's AudioClip field: the sound's name (a click shows it in the Project panel), ▾ another, ▶ to hear it here
      const clip = String(v.def.clip ?? "");
      const row = el("div"); row.style.cssText = "display:flex;gap:3px;align-items:center;min-width:0";
      const field = el("button", "", clip ? clip + (v.missing ? " (missing)" : "") : "None (Audio Clip)");
      field.className = "clip";
      field.style.cssText = `flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:inherit;background:#12161a;color:${v.missing ? "#e0a050" : clip ? "inherit" : "#8a96a3"};border:1px solid #3d464f;border-radius:3px;padding:1px 6px;cursor:pointer`;
      field.title = v.missing ? `no ${clip}.mp3 in assets/audio: the game plays nothing here` : clip ? `${clip}.mp3: click to show it in the Project panel` : "no sound yet: pick one with ▾ or drop one from the Project panel's Audio";
      field.disabled = !clip; field.onclick = () => v.onPing();
      const pick = el("select", "pick") as HTMLSelectElement; pick.style.cssText = "flex:none;width:22px;padding:0;font:inherit;background:#2c333a;color:#8a96a3;border:1px solid #3d464f;border-radius:3px;cursor:pointer";
      pick.append(new Option("None", ""));
      for (const c of new Set([...v.clips, ...(clip ? [clip] : [])])) pick.append(new Option(c + (v.clips.includes(c) ? "" : " (missing)"), c));
      pick.value = clip; pick.disabled = !!v.why;
      pick.title = v.why ?? "pick another sound of assets/audio (or drop one from the Project panel on this row)";
      pick.onchange = () => { if (pick.value !== clip) v.onClip(pick.value); };
      const play = el("button", "preview", v.previewing ? "■" : "▶"); play.style.cssText = `flex:none;width:24px;padding:0;${v.previewing ? "background:#d39a1c;color:#111;border-color:#d39a1c" : ""}`;
      play.disabled = !clip || v.missing;
      play.title = v.previewing ? "stop the preview" : "hear it here with this Volume, Pitch and Loop (the game plays it by itself only in the play-test)";
      play.onclick = () => v.onPreview();
      row.append(field, pick, play);
      row.addEventListener("dragover", (e) => { if (draggedAsset()?.kind === "audio" && !v.why) { e.preventDefault(); row.style.outline = "1px solid #3b8eea"; } });
      row.addEventListener("dragleave", () => { row.style.outline = ""; });
      row.addEventListener("drop", (e) => { row.style.outline = ""; const a = draggedAsset(); if (a?.kind === "audio" && !v.why) { e.preventDefault(); v.onClip(a.name); } });
      g.append(el("span", "", "AudioClip"), row);
      const t = { volume: "how loud: 0 silent … 1 as recorded", pitch: `the playback rate: 1 as recorded, 2 an octave up and twice as fast (${v.pitchRange[0]}–${v.pitchRange[1]})`, loop: "plays again from the start when it ends, until stopped or its object turns off", playOnAwake: "plays when the object is active at the start, and each time it turns on (the code plays it otherwise)" };
      sliderRow(g, v.def, "volume", "Volume", 0, 1, v.onChanged, t.volume, 0.01);
      sliderRow(g, v.def, "pitch", "Pitch", v.pitchRange[0], v.pitchRange[1], v.onChanged, t.pitch, 0.01);
      // Unity's Output: the Audio Mixer group it plays through (Window › Audio Mixer makes them)
      {
        const os = el("select") as HTMLSelectElement; os.style.cssText = "grid-column:2 / -1;font:inherit;background:#12161a;color:#e8ecef;border:1px solid #3d464f;border-radius:3px"; os.setAttribute("aria-label", "Output");
        os.append(new Option("Master (no group)", ""));
        const cur = typeof v.def.output === "string" ? v.def.output : "";
        for (const n of v.groups ?? []) os.append(new Option(n, n));
        if (cur && !(v.groups ?? []).includes(cur)) os.append(new Option(`${cur} (no such group)`, cur));
        os.value = cur; os.disabled = !!v.why;
        os.title = "the Audio Mixer group it plays through (Window › Audio Mixer: its volume, mute and ducking)";
        os.onchange = () => { if (os.value) v.def.output = os.value; else delete v.def.output; v.onChanged(false); };
        g.append(el("span", "", "Output"), os);
      }
      // (each play's spread and a run's steps up: the kit's, beside Unity's fields)
      const def = v.def as typeof v.def & { pitchRandom?: number; pitchStep?: number; stepReset?: number; delayMin?: number; delayMax?: number; onScreen?: boolean };
      def.pitchRandom ??= 0; def.pitchStep ??= 0; def.stepReset ??= 0.5; def.delayMin ??= 0; def.delayMax ??= 0; def.onScreen ??= false;
      sliderRow(g, def, "pitchRandom", "Pitch random ±", 0, 0.5, v.onChanged, "each play's pitch varied by up to this (009's gun: 0.06)", 0.01);
      sliderRow(g, def, "pitchStep", "Pitch step", 0, 0.2, v.onChanged, "each play soon after the last a step higher, to 2 (009's stack and pad trill: 0.05)", 0.01);
      sliderRow(g, def, "stepReset", "Step reset", 0.05, 3, v.onChanged, "after this long without a play the steps start again (s)", 0.05);
      sliderRow(g, def, "delayMin", "Wait at least", 0, 2, v.onChanged, "each play waits this long first (s): 009's fence blows wait 0.2…0.8, so a wave is heard one blow at a time", 0.05);
      sliderRow(g, def, "delayMax", "Wait at most", 0, 2, v.onChanged, "the longest it waits (s); 0 with Wait at least: no wait", 0.05);
      fieldRow(g, v.def, "loop", "Loop", v.onChanged, {}, t.loop);
      fieldRow(g, v.def, "playOnAwake", "Play On Awake", v.onChanged, {}, t.playOnAwake);
      // (after Loop and Play On Awake: those two are Unity's own, and the checks click them by their place)
      fieldRow(g, def as unknown as Record<string, unknown>, "onScreen", "On screen only", v.onChanged, {}, "heard only while what makes the sound is on screen (009's counter and money)");
      // Unity's 3D Sound Settings (fx/audiosource.ts): written only when edited, so a 2D source keeps its data as it was
      const d3 = v.def as Record<string, unknown>;
      const h3: Record<string, unknown> = { spatial: d3.spatial ?? 0, minDistance: d3.minDistance ?? 1, maxDistance: d3.maxDistance ?? 20 };
      const put = (k: string) => (live: boolean) => { d3[k] = h3[k]; v.onChanged(live); };
      const sp = el("span", "", "3D Sound"); sp.style.cssText = "grid-column:1 / -1;color:#f0c65a;margin-top:6px;font-weight:600";
      g.append(sp);
      sliderRow(g, h3, "spatial", "Spatial Blend", 0, 1, put("spatial"), "0: 2D, as loud wherever it is (the studio's playables); 1: 3D, quieter the farther it is from the Audio Listener and panned to its side (Unity's Spatial Blend)", 0.01);
      sliderRow(g, h3, "minDistance", "Min Distance", 0.1, 50, put("minDistance"), "full volume within this distance of the Audio Listener (u)", 0.1);
      sliderRow(g, h3, "maxDistance", "Max Distance", 0.5, 200, put("maxDistance"), "Logarithmic: no quieter past it; Linear: silent at it (u)", 0.5);
      const ro = el("select") as HTMLSelectElement; ro.style.cssText = "grid-column:2 / -1;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:2px";
      ro.append(new Option("Logarithmic Rolloff", "log"), new Option("Linear Rolloff", "linear"));
      ro.value = d3.rolloff === "linear" ? "linear" : "log"; ro.title = "Unity's Volume Rolloff: Logarithmic (Min Distance ÷ distance: loud near, a long quiet tail) or Linear (straight down to silent at Max Distance)";
      ro.onchange = () => { if (ro.value === "linear") d3.rolloff = "linear"; else delete d3.rolloff; v.onChanged(false); };
      g.append(el("span", "", "Volume Rolloff"), ro);
      audioBlock.append(g);
      const is3d = typeof d3.spatial === "number" && d3.spatial > 0;
      const note = el("div", "", v.clips.length ? (is3d ? "3D: heard from the Audio Listener (an object with that component, else the Main Camera, as Unity): quieter with distance, panned to its side. Its Min and Max Distance show as spheres in the Scene view." : "2D, as the studio's playables: as loud wherever the object is.") + " The game's code plays it by its object's name: sounds.play(\"name\")" : "No sound in assets/audio yet: Assets › Import… an mp3 (or the Asset Library), then pick it here.");
      note.style.cssText = "color:#6f7b86;font-size:11px;margin:3px 0 6px";
      audioBlock.append(note);
      if (v.why) for (const i of g.querySelectorAll<HTMLInputElement>("input")) i.disabled = true;
    },
    // Unity's TextMeshPro - Text (3D): Text, Font, Font Size, Color, Alignment, and the box it is drawn in (Width, Height;
    // empty: fitted to the words)
    mountCanvas(list, inspector) { canvasSlot.replaceChildren(list); uiSlot.replaceChildren(inspector); },
    popMenu(items, x, y) { popup(items.map((i) => (i.label === "-" ? el("hr") : menuItem(i.label, i.key ?? "", i.run ?? (() => {}), i.off ?? null))), x, y); },
    setUiChosen(on) { uiChosen = on; if (on) empty.style.display = "none"; },
    showText(v) {
      textBlock.textContent = "";
      textBlock.style.display = v ? "" : "none";
      if (!v) return;
      const locked = !!v.why, d = v.def, many = v.count > 1 ? ` (${v.count} texts)` : "";
      textBlock.append(compHead("TextMeshPro - Text", locked, v.onRemove));
      const g = el("div", "ed-grid");
      const label = (text: string, title: string) => { const l = el("span", "", text); l.title = title; return l; };
      const wide = (x: HTMLElement) => { x.style.gridColumn = "2 / -1"; x.style.minWidth = "0"; return x; };
      const esc = (i: HTMLInputElement | HTMLTextAreaElement) => i.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key !== "Escape") return; e.preventDefault(); e.stopPropagation(); v.onCancel(); (i as HTMLElement).blur(); });
      // Text: the words (Enter a new line); drawn at each key
      const ta = el("textarea") as HTMLTextAreaElement; ta.rows = 2; ta.value = d.value; ta.disabled = locked; ta.setAttribute("aria-label", "Text");
      ta.title = v.why ?? `the words it shows${many}; the game's code may write others (World.setText)`; ta.style.cssText = "resize:vertical;font:inherit";
      ta.addEventListener("input", () => v.onEdit({ value: ta.value }, true, "Text"));
      ta.onchange = () => v.onEdit({ value: ta.value }, false, `Text "${ta.value.slice(0, 20)}"`); esc(ta);
      g.append(label("Text", ta.title), wide(ta));
      // Font: a family the page knows (the project's fonts listed)
      const fi = el("input") as HTMLInputElement, dl = el("datalist"); dl.id = "pk-text-fonts";
      for (const f of [...v.fonts, "Arial Black", "Arial", "Helvetica", "Georgia", "Impact"]) dl.append(new Option(f));
      fi.setAttribute("list", dl.id); fi.value = d.font ?? ""; fi.placeholder = "the kit's font"; fi.disabled = locked; fi.setAttribute("aria-label", "Font");
      fi.title = v.why ?? "the font: one of assets/fonts, or one the system has; empty: the kit's";
      fi.onchange = () => v.onEdit({ font: fi.value.trim() || undefined }, false, `font ${fi.value.trim() || "the kit's"}`); esc(fi);
      g.append(label("Font", fi.title), wide(fi), dl);
      // Font Style: TextMeshPro's B and I buttons, each a toggle
      const srow = el("div"); srow.style.cssText = "display:flex;gap:4px";
      const styleBtn = (key: "bold" | "italic", text: string, css: string, title: string) => {
        const btn = el("button", "", text) as HTMLButtonElement; btn.disabled = locked; btn.style.cssText = `min-width:28px;${css}`;
        btn.title = v.why ?? title; btn.setAttribute("aria-label", title.split(":")[0]); btn.setAttribute("aria-pressed", String(!!d[key]));
        if (d[key]) btn.classList.add("on");
        btn.onclick = () => v.onEdit({ [key]: d[key] ? undefined : true }, false, `${key} ${d[key] ? "off" : "on"}`);
        return btn;
      };
      srow.append(styleBtn("bold", "B", "font-weight:700", "Bold: the letters thicker (the font's bold, else drawn bolder)"), styleBtn("italic", "I", "font-style:italic", "Italic: the letters slanted"));
      g.append(label("Font Style", "TextMeshPro's Font Style: B bold, I italic"), wide(srow));
      // numbers: drawn at each key, one undo step when left
      const num = (val: number | undefined, step: string, title: string, aria: string, set: (n: number | undefined, live: boolean) => void) => {
        const i = el("input") as HTMLInputElement; i.type = "number"; i.step = step; i.min = "0"; i.value = val === undefined ? "" : String(+val.toFixed(3)); i.disabled = locked; i.title = v.why ?? title; i.setAttribute("aria-label", aria);
        const read = () => { const n = Number(i.value); return i.value.trim() === "" || !Number.isFinite(n) ? undefined : Math.max(0, n); };
        i.addEventListener("input", () => set(read(), true)); i.onchange = () => set(read(), false); esc(i);
        return i;
      };
      const size = num(d.size, "0.05", "Font Size: the letters' size in world units", "Font Size", (n, live) => { if (n) v.onEdit({ size: n }, live, `font size ${n}`); });
      g.append(label("Font Size", size.title), wide(size));
      // Color: the words' colour and alpha
      const hex = (c: number[]) => "#" + c.slice(0, 3).map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, "0")).join("");
      const rgb = (t: string) => [1, 3, 5].map((k) => parseInt(t.slice(k, k + 2), 16) / 255);
      const c0 = d.color ?? [1, 1, 1, 1];
      const crow = el("div"); crow.style.cssText = "display:flex;gap:4px;align-items:center";
      const col = el("input") as HTMLInputElement; col.type = "color"; col.value = hex(c0); col.disabled = locked; col.style.cssText = "flex:1;min-width:0;height:22px"; col.setAttribute("aria-label", "Text color");
      col.title = v.why ?? "Color: the words' colour";
      const alpha = num(c0[3] ?? 1, "0.05", "Alpha: 1 opaque, 0 not seen", "Text alpha", (n, live) => v.onEdit({ color: [...rgb(col.value), Math.min(1, n ?? 1)] as [number, number, number, number] }, live, "colour"));
      alpha.max = "1"; alpha.style.cssText = "flex:none;width:58px";
      // the alpha typed (0 kept: a text made unseen stays so when its colour changes); empty or not a number: 1
      const alphaNow = () => { const n = Number(alpha.value); return alpha.value.trim() === "" || !Number.isFinite(n) ? 1 : Math.min(1, Math.max(0, n)); };
      col.addEventListener("input", () => v.onEdit({ color: [...rgb(col.value), alphaNow()] as [number, number, number, number] }, true, "colour"));
      col.onchange = () => v.onEdit({ color: [...rgb(col.value), alphaNow()] as [number, number, number, number] }, false, "colour");
      crow.append(col, alpha); g.append(label("Color", col.title), wide(crow));
      // Outline: TextMeshPro's material Outline (Color, Thickness 0–1): a line round each letter; Thickness 0 or empty: none
      const ol = d.outline, orow = el("div"); orow.style.cssText = "display:flex;gap:4px;align-items:center";
      const ocol = el("input") as HTMLInputElement; ocol.type = "color"; ocol.value = hex(ol?.color ?? [0, 0, 0, 1]); ocol.disabled = locked; ocol.style.cssText = "flex:1;min-width:0;height:22px"; ocol.setAttribute("aria-label", "Outline color");
      ocol.title = v.why ?? "Outline Color: the line round each letter";
      const othick = (): number => { const n = Number(oth.value); return oth.value.trim() === "" || !Number.isFinite(n) ? 0 : Math.min(1, Math.max(0, n)); };
      const oset = (live: boolean) => { const w = othick(); v.onEdit({ outline: w > 0 ? { color: [...rgb(ocol.value), 1] as [number, number, number, number], width: w } : undefined }, live, w > 0 ? `outline ${w}` : "no outline"); };
      const oth = num(ol?.width, "0.05", "Outline Thickness: 0 none … 1 the edge a quarter of the font size wide (Unity's TextMeshPro Outline material: 0.1)", "Outline thickness", (_n, live) => oset(live));
      oth.max = "1"; oth.placeholder = "0"; oth.style.cssText = "flex:none;width:58px";
      ocol.addEventListener("input", () => { if (othick() > 0) oset(true); });
      ocol.onchange = () => { if (othick() > 0) oset(false); };
      orow.append(ocol, oth); g.append(label("Outline", "TextMeshPro's Outline: its colour and Thickness (0 none)"), wide(orow));
      // Alignment in the box
      const al = el("select") as HTMLSelectElement; al.disabled = locked; al.setAttribute("aria-label", "Alignment");
      for (const [k, t] of [["left", "Left"], ["center", "Center"], ["right", "Right"]]) al.append(new Option(t, k));
      al.value = d.align ?? "center"; al.title = v.why ?? "where the words sit in the box";
      al.onchange = () => v.onEdit({ align: al.value as TextDef["align"] }, false, `aligned ${al.value}`);
      g.append(label("Alignment", al.title), wide(al));
      // the box: Width, Height (empty: fitted to the words)
      const brow = el("div"); brow.style.cssText = "display:flex;gap:4px";
      const box = d.box;
      // (one typed while the other is empty: the other takes the fitted size, as Unity's RectTransform always has both)
      const fit = textBox({ ...d, box: undefined });
      const bw = num(box?.[0], "0.1", "Width of the box the words are drawn in (world units); empty: fitted to the words", "Box width", (n, live) => v.onEdit({ box: n ? [n, Number(bh.value) || fit[1]] : undefined }, live, "box"));
      const bh = num(box?.[1], "0.1", "Height of the box (world units); empty: fitted to the words", "Box height", (n, live) => v.onEdit({ box: n ? [Number(bw.value) || fit[0], n] : undefined }, live, "box"));
      bw.placeholder = bh.placeholder = "auto"; bw.style.cssText = bh.style.cssText = "flex:1;min-width:0";
      brow.append(bw, bh); g.append(label("Box W × H", bw.title), wide(brow));
      textBlock.append(g);
      const note = el("div", "", "The game's code may write other words in it (a price counting down): World.setText(path, text)."); note.style.cssText = "color:#6f7b86;font-size:11px;margin:3px 0 6px";
      textBlock.append(note);
    },
    showSprite(v) {
      spriteBlock.textContent = "";
      spriteBlock.style.display = v ? "" : "none";
      if (!v) return;
      const locked = !!v.why, many = v.count > 1 ? ` (${v.count} sprites)` : "";
      // its heading with Unity's enabled box (off: the sprite is not drawn, its object and children stay) and its ⋮
      const on = el("input"); on.type = "checkbox"; on.style.cssText = "width:auto;flex:none;margin:0"; on.checked = v.enabled !== false; on.indeterminate = v.enabled === null; on.disabled = locked;
      on.title = v.why ?? "drawn or not (Unity's Sprite Renderer enabled box): the object and its children stay as they are";
      on.onchange = () => v.onEnabled(on.checked);
      const ui = !!v.uiImage, what = ui ? "Image" : "Sprite Renderer";
      if (ui) on.title = v.why ?? "drawn or not (Unity's Image enabled box): the object and its children stay as they are";
      spriteBlock.append(compHead(what, locked, v.onRemove, on));
      const g = el("div", "ed-grid");
      const label = (text: string, title: string) => { const l = el("span", "", text); l.title = title; return l; };
      /** a number drawn at each key, one undo step when left, Escape puts it back (the Transform fields' way) */
      const numField = (val: number | null, step: string, title: string, set: (n: number, live: boolean) => void, cancel: () => void) => {
        const i = el("input"); i.type = "number"; i.step = step; i.value = val === null ? "" : String(+val.toFixed(4)); i.placeholder = val === null ? "—" : ""; i.disabled = locked; i.title = v.why ?? title;
        let cancelled = false;
        i.addEventListener("input", () => { const n = num(i.value); if (n !== null) set(n, true); });
        i.onchange = () => { if (cancelled) return; const n = num(i.value); if (n === null) { cancel(); return; } set(n, false); };
        i.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; e.preventDefault(); e.stopPropagation(); cancelled = true; cancel(); i.blur(); cancelled = false; });
        return i;
      };
      // Sprite: the image; the sprite keeps its height and takes the new image's shape
      const { row, pick } = spriteField(v.sprite, locked, v.why ?? (ui ? `the picture it draws${many}: pick another, or drop an image from the Project panel here; the Image keeps its Width and Height` : `the image it draws${many}: pick another, or drop a texture from the Project panel here; the sprite keeps its height and takes the image's shape`), v.onImage);
      g.append(label(ui ? "Source Image" : "Sprite", pick.title), row);
      // Color: the tint (the image times it) and its alpha
      const hex = (c: number[]) => "#" + c.slice(0, 3).map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, "0")).join("");
      const rgb = (t: string) => [1, 3, 5].map((k) => parseInt(t.slice(k, k + 2), 16) / 255);
      const crow = el("div"); crow.style.cssText = "grid-column:2 / -1;display:flex;gap:4px;align-items:center;min-width:0";
      const col = el("input"); col.type = "color"; col.value = hex(v.color ?? [1, 1, 1, 1]); col.disabled = locked; col.style.cssText = "flex:1;min-width:0;height:22px";
      col.title = v.why ?? `Color${many}: multiplies the image (white: the image as it is)`;
      const alpha = numField(v.color ? v.color[3] ?? 1 : null, "0.05", "Alpha: 1 opaque, 0 not seen", (n, live) => v.onColor([...rgb(col.value), Math.min(1, Math.max(0, n))], live), v.onCancelEdit);
      alpha.min = "0"; alpha.max = "1"; alpha.style.cssText = "flex:none;width:58px";
      const a0 = () => { const n = num(alpha.value); return n === null ? v.color?.[3] ?? 1 : Math.min(1, Math.max(0, n)); };
      col.addEventListener("input", () => v.onColor([...rgb(col.value), a0()], true));
      col.onchange = () => v.onColor([...rgb(col.value), a0()], false);
      crow.append(col, el("span", "", "A"), alpha);
      g.append(label("Color", col.title), crow);
      // Flip: X Y
      const frow = el("div"); frow.style.cssText = "grid-column:2 / -1;display:flex;gap:10px;align-items:center";
      for (const [ax, val] of [["x", v.flipX], ["y", v.flipY]] as const) {
        const l = el("label"); l.style.cssText = "display:flex;gap:3px;align-items:center";
        const c = el("input"); c.type = "checkbox"; c.style.cssText = "width:auto;flex:none;margin:0"; c.checked = !!val; c.indeterminate = val === null; c.disabled = locked;
        c.title = v.why ?? `mirrored across its pivot, ${ax === "x" ? "left to right" : "top to bottom"}`;
        c.onchange = () => v.onFlip(ax, c.checked);
        l.append(c, document.createTextNode(ax.toUpperCase())); frow.append(l);
      }
      if (!ui) g.append(label("Flip", "mirrored across its pivot"), frow);
      // Draw Mode: Simple, Sliced (nine parts by its Border), Tiled (repeated); Size for the last two
      const dm = el("select") as HTMLSelectElement; dm.style.cssText = "grid-column:2 / -1;font:inherit;background:#12161a;color:#e8ecef;border:1px solid #3d464f;border-radius:3px";
      if (v.drawMode === null) dm.append(new Option("—", ""));
      for (const [k, t] of [["simple", "Simple"], ["sliced", "Sliced"], ["tiled", "Tiled"]]) dm.append(new Option(t, k));
      dm.value = v.drawMode ?? ""; dm.disabled = locked;
      dm.title = v.why ?? (ui ? "Simple: the picture stretched to Width × Height. Sliced: its corners kept, its edges and middle stretched (the Border says where). Tiled: the picture repeated over it"
        : "Simple: the image at its own size. Sliced: its corners kept, its edges and middle stretched to Size (the Border says where). Tiled: the image repeated over Size");
      dm.onchange = () => { if (dm.value) v.onDrawMode(dm.value); };
      g.append(label(ui ? "Image Type" : "Draw Mode", dm.title), dm);
      if (ui || v.drawMode === "sliced" || v.drawMode === "tiled") {
        // a UI Image: its Rect Transform's Width and Height (in the Canvas's units: world units at the Canvas's scale)
        g.append(label(ui ? "Width · Height" : "Size", ui ? "its Rect Transform's width and height (the Canvas's units)" : "its width and height in units"));
        for (const ax of [0, 1] as const) g.append(numField(v.size ? v.size[ax] : null, "0.1", ax ? (ui ? "Height" : "height (units)") : (ui ? "Width" : "width (units)"), (n, live) => v.onSize(ax, n, live), v.onCancelEdit));
        g.append(el("span"));
      }
      if (v.drawMode === "sliced") {
        // Unity sets the border in its Sprite Editor; here beside the size: pixels of the image kept unstretched from each edge
        const brow = el("div"); brow.style.cssText = "grid-column:2 / -1;display:grid;grid-template-columns:repeat(4,1fr);gap:3px";
        ["L", "B", "R", "T"].forEach((k, i) => { const f = numField(v.border ? v.border[i] : null, "1", `${["left", "bottom", "right", "top"][i]} border: pixels of the image (${v.pixels[i % 2 ? 1 : 0]} in all) kept as they are`, (n, live) => v.onBorder(i, Math.round(n), live), v.onCancelEdit); f.placeholder = v.border ? "" : k; f.min = "0"; brow.append(f); });
        g.append(label("Border (px)", "left, bottom, right, top: the image's corners kept unstretched (Unity's Sprite Editor border)"), brow);
      }
      // Mask Interaction: drawn everywhere, only inside the Sprite Masks or only outside them
      const mi = el("select") as HTMLSelectElement; mi.style.cssText = "grid-column:2 / -1;font:inherit;background:#12161a;color:#e8ecef;border:1px solid #3d464f;border-radius:3px";
      if (v.maskInteraction === null) mi.append(new Option("—", ""));
      for (const [k, t] of [["none", "None"], ["inside", "Visible Inside Mask"], ["outside", "Visible Outside Mask"]]) mi.append(new Option(t, k));
      mi.value = v.maskInteraction ?? ""; mi.disabled = locked;
      mi.title = v.why ?? "with a Sprite Mask in the scene (Add Component › Sprite Mask): None draws it everywhere, Visible Inside Mask only where a mask is, Visible Outside Mask only where none is";
      mi.onchange = () => { if (mi.value) v.onMaskInteraction(mi.value); };
      if (!ui) g.append(label("Mask Interaction", mi.title), mi);
      // Unity's sprite animation from a sheet: its image cut into a grid of cells, played at a speed in the game
      if (v.onFlipbook && !ui) {
        const fb = v.flipbook ? JSON.parse(v.flipbook) as { cols: number; rows: number; count?: number; fps: number; loop?: false } : null;
        const on = el("input") as HTMLInputElement; on.type = "checkbox"; on.checked = !!fb; on.disabled = locked || v.flipbook === null; on.style.cssText = "justify-self:start;width:auto";
        on.title = "its image a sheet of frames: cut into columns × rows, played in the game (here its first cell)"; on.setAttribute("aria-label", "Flipbook");
        on.onchange = () => v.onFlipbook!(on.checked ? { cols: 4, rows: 1, fps: 12 } : null);
        g.append(label("Flipbook", on.title), on);
        if (fb) {
          const box = el("div"); box.style.cssText = "grid-column:1 / -1;display:grid;grid-template-columns:repeat(4, 1fr) auto;gap:3px;align-items:center";
          const n = (val: number | undefined, aria: string, ph: string, set: (x: number | undefined) => void) => { const i = el("input") as HTMLInputElement; i.type = "number"; i.min = "0"; i.value = val === undefined ? "" : String(val); i.placeholder = ph; i.setAttribute("aria-label", aria); i.title = aria; i.disabled = locked; i.onchange = () => { const x = Number(i.value); set(i.value === "" || !Number.isFinite(x) ? undefined : x); v.onFlipbook!({ ...fb }); }; return i; };
          const lp = el("input") as HTMLInputElement; lp.type = "checkbox"; lp.checked = fb.loop !== false; lp.title = "Loop: played again from its first frame"; lp.setAttribute("aria-label", "Flipbook loop"); lp.style.width = "auto"; lp.disabled = locked;
          lp.onchange = () => { if (lp.checked) delete fb.loop; else fb.loop = false; v.onFlipbook!({ ...fb }); };
          box.append(n(fb.cols, "Columns", "cols", (x) => { fb.cols = Math.max(1, Math.round(x ?? 1)); }), n(fb.rows, "Rows", "rows", (x) => { fb.rows = Math.max(1, Math.round(x ?? 1)); }),
            n(fb.count, "Frames (empty: every cell)", "all", (x) => { if (x && x > 0) fb.count = Math.round(x); else delete fb.count; }), n(fb.fps, "Frames per second", "fps", (x) => { fb.fps = Math.max(0, x ?? 12); }), lp);
          g.append(label("Cols · Rows · Frames · FPS · Loop", "the sheet's grid, how many of its cells play (left to right, top to bottom), their speed, looped"), box);
        }
      }
      // Additional Settings: Sorting Layer (Add Sorting Layer… at the end of its menu) and Order in Layer
      const ls = el("select") as HTMLSelectElement; ls.style.cssText = "grid-column:2 / -1;font:inherit;background:#12161a;color:#e8ecef;border:1px solid #3d464f;border-radius:3px";
      if (v.layer === null) ls.append(new Option("—", ""));
      for (const n of v.layers) ls.append(new Option(n, n));
      ls.append(new Option("Add Sorting Layer…", "\u0000add"), new Option("Edit Sorting Layers…", "\u0000edit"));
      ls.value = v.layer ?? ""; ls.disabled = locked;
      ls.title = v.why ?? `Sorting Layer${many}: a later layer draws on top of an earlier one, before the Order in Layer is looked at (the list's order: first drawn first)`;
      ls.onchange = () => { if (ls.value === "\u0000add") v.onAddLayer(); else if (ls.value === "\u0000edit") v.onEditLayers(); else if (ls.value) v.onLayer(ls.value); };
      if (!ui) g.append(label("Sorting Layer", ls.title), ls);
      const ord = numField(v.order, "1", `Order in Layer${many}: within its Sorting Layer, a sprite with a higher number draws on top of one with a lower number, wherever the camera is; 0 is the default`, (n, live) => v.onOrder(Math.round(n), live), v.onCancel);
      ord.style.gridColumn = "2 / 3";
      if (!ui) g.append(label("Order in Layer", ord.title), ord);
      spriteBlock.append(g);
      // Unity's Sprite Editor button under the Sprite Renderer: the image large, its pivot and border to drag
      if (v.onSpriteEditor) {
        const se = el("button", "", "Sprite Editor"); se.style.cssText = "display:block;width:100%;margin-top:6px;padding:3px";
        se.disabled = locked; se.title = v.why ?? "Unity's Sprite Editor: this sprite's image large, its pivot and its border (the Sliced draw mode's) to drag or type";
        se.onclick = () => v.onSpriteEditor!(); spriteBlock.append(se);
      }
    },
    showSpriteMask(v) {
      maskBlock.textContent = "";
      maskBlock.style.display = v ? "" : "none";
      if (!v) return;
      const locked = !!v.why, many = v.count > 1 ? ` (${v.count} masks)` : "";
      maskBlock.append(compHead("Sprite Mask", locked, v.onRemove));
      const g = el("div", "ed-grid");
      const { row, pick } = spriteField(v.sprite, locked, v.why ?? `the image whose shape the mask is${many} (at the image's own size): the sprites set to Visible Inside / Outside Mask show or hide there`, v.onImage);
      const l1 = el("span", "", "Sprite"); l1.title = pick.title; g.append(l1, row);
      const cut = el("input"); cut.type = "number"; cut.step = "0.05"; cut.min = "0"; cut.max = "1"; cut.style.gridColumn = "2 / 3";
      cut.value = v.cutoff === null ? "" : String(v.cutoff); cut.placeholder = v.cutoff === null ? "—" : ""; cut.disabled = locked;
      cut.title = v.why ?? "Alpha Cutoff: the image's pixels more opaque than this are the mask (0.2 by default)";
      let cancelled = false;
      cut.addEventListener("input", () => { const n = num(cut.value); if (n !== null) v.onCutoff(n, true); });
      cut.onchange = () => { if (cancelled) return; const n = num(cut.value); if (n === null) { v.onCancelEdit(); return; } v.onCutoff(n, false); };
      cut.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; e.preventDefault(); e.stopPropagation(); cancelled = true; v.onCancelEdit(); cut.blur(); cancelled = false; });
      const l2 = el("span", "", "Alpha Cutoff"); l2.title = cut.title; const rest = el("span"); rest.style.gridColumn = "3 / -1"; g.append(l2, cut, rest);
      // Custom Range: the mask reaches only the sprites above its Back and up to its Front (Sorting Layer, then Order)
      const rr = el("label"); rr.style.cssText = "grid-column:2 / -1;display:flex;gap:4px;align-items:center";
      const rc = el("input"); rc.type = "checkbox"; rc.style.cssText = "width:auto;flex:none;margin:0"; rc.checked = !!v.rangeOn; rc.indeterminate = v.rangeOn === null; rc.disabled = locked;
      rc.title = v.why ?? "off: the mask reaches every sprite with a Mask Interaction. On: only those above its Back and up to its Front (several masks kept apart)";
      rc.onchange = () => v.onRange(rc.checked);
      rr.append(rc); const l3 = el("span", "", "Custom Range"); l3.title = rc.title; g.append(l3, rr);
      if (v.rangeOn && v.range) {
        const r = v.range;
        for (const [end, lk, ok, title] of [["Front", "frontLayer", "front", "Front: the sprites up to this Sorting Layer and Order (those here too) are reached"], ["Back", "backLayer", "back", "Back: only the sprites above this Sorting Layer and Order are reached (those here are not)"]] as const) {
          const cell = el("div"); cell.style.cssText = "grid-column:2 / -1;display:flex;gap:4px;align-items:center;min-width:0";
          const ls = el("select") as HTMLSelectElement; ls.style.cssText = "flex:1;min-width:0;font:inherit;background:#12161a;color:#e8ecef;border:1px solid #3d464f;border-radius:3px";
          for (const n of v.layers) ls.append(new Option(n, n));
          ls.value = (r[lk] as string | undefined) ?? "Default"; ls.disabled = locked; ls.title = v.why ?? `${title}: its Sorting Layer`;
          ls.onchange = () => v.onRangeField(lk, ls.value, false);
          const o = el("input"); o.type = "number"; o.step = "1"; o.style.cssText = "flex:none;width:64px"; o.value = String(r[ok]); o.disabled = locked; o.title = v.why ?? `${title}: its Order in Layer`;
          let cancelled = false;
          o.addEventListener("input", () => { const n = num(o.value); if (n !== null) v.onRangeField(ok, n, true); });
          o.onchange = () => { if (cancelled) return; const n = num(o.value); if (n === null) { v.onCancelEdit(); return; } v.onRangeField(ok, n, false); };
          o.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; e.preventDefault(); e.stopPropagation(); cancelled = true; v.onCancelEdit(); o.blur(); cancelled = false; });
          cell.append(ls, o);
          const lab = el("span", "", end); lab.title = title; g.append(lab, cell);
        }
      }
      const note = el("div", "", "Unseen in the game: its shape shows as the selection's outline. A sprite shows only inside (or outside) it when its Sprite Renderer's Mask Interaction says so.");
      note.style.cssText = "grid-column:1 / -1;color:#6f7b86;font-size:11px;margin-top:2px";
      g.append(note);
      maskBlock.append(g);
    },
    showRenderer(v) {
      rendBlock.textContent = "";
      rendBlock.style.display = v ? "" : "none";
      if (!v) return;
      rendBlock.append(el("h4", "", "Mesh Renderer"));
      const g = el("div", "ed-grid");
      // Unity's Mesh Filter field: the mesh's name (a click shows it in the Project panel), ▾ the Object Picker, a drop
      // target for a mesh from the Project panel
      const meshRow = el("div"); meshRow.style.cssText = "grid-column:2 / -1;display:flex;gap:3px;align-items:center;min-width:0";
      const mesh = el("button", "", v.mesh);
      mesh.style.cssText = "flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:inherit;background:#12161a;color:#c9d1d8;border:1px solid #3d464f;border-radius:3px;padding:1px 6px;cursor:pointer";
      mesh.title = `${v.mesh}: click to show it in the Project panel (its model)`; mesh.onclick = () => v.onPingMesh();
      const meshPick = el("button", "", "▾"); meshPick.style.cssText = "flex:none;width:22px;padding:0;background:#2c333a;color:#8a96a3;border:1px solid #3d464f;border-radius:3px";
      meshPick.disabled = !!v.meshWhy; meshPick.title = v.meshWhy ?? "pick another mesh (the project's models); or drop one from the Project panel on this row. Its name, place, children and components stay";
      meshPick.onclick = () => v.onPickMesh();
      meshRow.append(mesh, meshPick);
      meshRow.addEventListener("dragover", (e) => { if (draggedAsset()?.kind === "mesh" && !v.meshWhy) { e.preventDefault(); meshRow.style.outline = "1px solid #3b8eea"; } });
      meshRow.addEventListener("dragleave", () => { meshRow.style.outline = ""; });
      meshRow.addEventListener("drop", (e) => { meshRow.style.outline = ""; const a = draggedAsset(); if (a?.kind === "mesh" && !v.meshWhy) { e.preventDefault(); e.stopPropagation(); v.onDropMesh(a); } });
      g.append(el("span", "", "Mesh"), meshRow);
      // Unity's Materials list: Element i, the material sub-mesh i is drawn with (a model's material slots: a machine's body,
      // its glass); one sub-mesh: one row, "Material". Each a menu of the project's materials, a drop target for one from the
      // Project panel
      const subs = Math.max(1, v.subMeshes ?? 1), rows = subs > 1 ? subs : 1;
      for (let i = 0; i < rows; i++) {
        const row = el("div"); row.style.cssText = "grid-column:2 / -1;display:flex;gap:3px;align-items:center;min-width:0";
        const cur = v.mats[i] ?? "";
        // Unity's object field: the material's name (a click shows it in the Project panel, where its folder is), a ▾ to pick
        // another, Open (the Material tab)
        const field = el("button", "", cur || (i ? "None (not drawn)" : "(the model's own)"));
        field.style.cssText = `flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:inherit;background:#12161a;color:inherit;border:1px solid ${v.overridden ? "#3b8eea" : "#3d464f"};border-radius:3px;padding:1px 6px;cursor:pointer`;
        field.title = cur ? `${cur}: click to show it in the Project panel (its folder)` : i ? `no material for sub-mesh ${i}: it is not drawn (as Unity's); pick one` : "the model's own material (none of materials.json)";
        field.disabled = !cur; field.onclick = () => v.onPing(cur);
        const pick = el("select") as HTMLSelectElement; pick.style.cssText = "flex:none;width:22px;padding:0;font:inherit;background:#2c333a;color:#8a96a3;border:1px solid #3d464f;border-radius:3px;cursor:pointer";
        if (!cur) pick.append(new Option(i ? "None" : "(the model's own)", ""));
        for (const m of new Set([...v.options, ...(cur ? [cur] : [])])) pick.append(new Option(m + (v.options.includes(m) ? "" : " (not in materials.json)"), m));
        pick.value = cur; pick.disabled = !!v.why;
        pick.setAttribute("aria-label", rows > 1 ? `Element ${i}` : "Material");
        pick.title = v.why ?? `pick another material${rows > 1 ? ` for Element ${i} (sub-mesh ${i})` : ""}${v.override ? " (a part of a prefab instance: the pick is this instance's override)" : ""}; or drop one from the Project panel on this row (kept for the next Save)`;
        pick.onchange = () => { if (pick.value) v.onSet(pick.value, i); };
        const open = el("button", "", "↗"); open.title = "open this material in the Material tab"; open.style.cssText = "flex:none;width:24px;padding:0"; open.disabled = !cur; open.onclick = () => v.onOpen(cur);
        row.append(field, pick, open);
        // a material dragged from the Project panel and dropped on the row
        row.addEventListener("dragover", (e) => { if (draggedAsset()?.kind === "material" && !v.why) { e.preventDefault(); row.style.outline = "1px solid #3b8eea"; } });
        row.addEventListener("dragleave", () => { row.style.outline = ""; });
        row.addEventListener("drop", (e) => { row.style.outline = ""; const a = draggedAsset(); if (a?.kind === "material" && !v.why) { e.preventDefault(); v.onSet(a.name, i); } });
        const lab = rows > 1 ? `Element ${i}` : "Material";
        g.append(el("span", "", v.overridden ? `${lab} ●` : lab), row);
      }
      // names past the sub-meshes (a layout's list longer than the model's slots): kept, not drawn
      if (v.mats.length > rows) { const more = el("span", "", `+ ${v.mats.length - rows} more (${v.mats.slice(rows).join(", ")}): ${rows > 1 ? "past the mesh's sub-meshes, not drawn" : "the mesh has one sub-mesh: drawn with the first"}`); more.style.cssText = "grid-column:1 / -1;color:#8a96a3;font-size:11px"; g.append(more); }
      // ProBuilder's shape: its numbers (the mesh is made again at each change; the Mesh row above shows its new name)
      if (v.shape) {
        const sh = v.shape, head = el("span", "", `Shape · ${sh.label}`); head.title = sh.about; head.style.cssText = "grid-column:1 / -1;color:#c9a64a;margin-top:4px";
        g.append(head);
        for (const p of sh.params) {
          const cell = el("div"); cell.style.cssText = "grid-column:2 / -1;display:flex;gap:6px;align-items:center;min-width:0";
          const range = el("input") as HTMLInputElement, num = el("input") as HTMLInputElement;
          range.type = "range"; range.min = String(p.min); range.max = String(Math.min(p.max, p.int ? p.max : Math.max(p.value * 3, p.min + 10))); range.step = String(p.step); range.value = String(p.value); range.style.cssText = "flex:1;min-width:0;width:auto;accent-color:#c9a54a";
          num.type = "number"; num.step = String(p.step); num.min = String(p.min); num.max = String(p.max); num.value = String(p.value); num.style.cssText = "flex:none;width:64px";
          range.disabled = num.disabled = !!sh.why; range.title = num.title = sh.why ?? p.hint;
          const set = (raw: string, live = false) => { const n = Number(raw); if (raw.trim() === "" || !Number.isFinite(n)) { if (!live) { num.value = String(p.value); sh.onSet(p.key, p.value); } return; } sh.onSet(p.key, Math.min(p.max, Math.max(p.min, p.int ? Math.round(n) : n)), live); };
          // (the mesh made again as it is dragged or typed; one undo step when let go)
          range.oninput = () => { num.value = range.value; set(range.value, true); }; num.oninput = () => set(num.value, true);
          range.onchange = () => set(range.value); num.onchange = () => set(num.value);
          cell.append(range, num);
          const l = el("span", "", p.label); l.title = p.hint; g.append(l, cell);
        }
      }
      // Unity's Lighting: Cast Shadows, On or Off (a guide arrow floating over the ground, a glow: none on the floor)
      if (v.cast) {
        const c = v.cast, head = el("span", "", "Lighting"); head.style.cssText = "grid-column:1 / -1;color:#c9a64a;margin-top:4px";
        head.title = "Unity's Mesh Renderer › Lighting";
        const s = el("select") as HTMLSelectElement; s.dataset.field = "castShadows"; s.setAttribute("aria-label", "Cast Shadows"); s.style.cssText = "grid-column:2 / -1";
        s.append(new Option("On", "on"), new Option("Off", "off")); s.value = c.on ? "on" : "off"; s.disabled = !!c.why;
        s.title = c.why ?? "Cast Shadows: On, it casts its shadow on the ground and the others (the scene's light); Off, none (a floating guide arrow, a glow, a decal). Unity's Two Sided and Shadows Only are not in the kit";
        s.onchange = () => c.onSet(s.value === "on");
        const l = el("span", "", "Cast Shadows"); l.title = s.title;
        g.append(head, l, s);
      }
      // Unity's Lightmapping (a Static object): Scale In Lightmap, and its Baked Lightmap as the last bake left it
      if (v.lightmap) {
        const lm = v.lightmap, head = el("span", "", "Lightmapping"); head.style.cssText = "grid-column:1 / -1;color:#c9a64a;margin-top:4px";
        head.title = "Unity's Mesh Renderer › Lightmapping: this Static object in the baked lightmap (Generate Lighting, Lighting tab)";
        const n = el("input") as HTMLInputElement; n.type = "number"; n.min = "0"; n.step = "0.1"; n.value = String(lm.scale); n.dataset.field = "lightmapScale";
        n.style.cssText = "grid-column:2 / -1"; n.disabled = !!lm.why;
        n.title = lm.why ?? "Scale In Lightmap: its texels per unit against the other static objects' (2: twice as sharp, 0.5: half, so the others get more of the picture; 0: not lightmapped, it still casts the baked shadows). Generate Lighting bakes it";
        n.onchange = () => { const x = Number(n.value); if (n.value.trim() === "" || !Number.isFinite(x) || x < 0) { n.value = String(lm.scale); return; } lm.onScale(Math.round(x * 1000) / 1000); };
        const l = el("span", "", "Scale In Lightmap"); l.title = n.title;
        const info = el("span", "", lm.baked); info.dataset.part = "lightmap-baked"; info.style.cssText = "grid-column:2 / -1;color:#8a96a3;font-size:11px";
        g.append(head, l, n, el("span", "", "Baked Lightmap"), info);
      }
      rendBlock.append(g);
    },
    showColliders(list, add) {
      colBlock.textContent = "";
      colBlock.style.display = list.length || add ? "" : "none";
      for (const c of list) {
        // its heading: Unity's Edit Collider button and Remove Component
        const hd = el("h4", "ed-head", c.title);
        const ed = el("button", "", "Edit Collider"); ed.style.cssText = `margin-left:auto;padding:1px 6px;${c.editing ? "background:#d39a1c;color:#111;border-color:#d39a1c" : ""}`;
        ed.title = c.editing ? "stop editing: the handles go" : "drag its faces in the view (a box's six, a sphere's radius); the opposite face stays"; ed.onclick = c.onEdit;
        const rm = el("button", "", "Remove"); rm.style.cssText = "padding:1px 6px"; rm.disabled = !!c.removeWhy; rm.title = c.removeWhy ?? "Remove Component: this collider goes (saved at once; ⌘Z or Undo save takes it back)"; rm.onclick = c.onRemove;
        if (c.mesh) { ed.disabled = true; ed.title = "a Mesh Collider's shape is its object's meshes: nothing to drag (as Unity's)"; }
        hd.append(ed, rm);
        colBlock.append(hd);
        const does = el("div", "", c.does); does.style.cssText = "color:#9aa5b0;font-size:11px;margin-bottom:4px";
        const g = el("div", "ed-grid");
        const layer = el("select"); layer.style.cssText = "grid-column:2 / -1;font:inherit;background:#12161a;color:inherit;border:1px solid #3d464f;border-radius:3px";
        for (const [n, name] of c.layers) layer.append(new Option(`${n}${name ? "  " + name : ""}`, String(n)));
        layer.value = String(c.layer); layer.onchange = () => c.onLayer(Number(layer.value));
        const trig = el("input"); trig.type = "checkbox"; trig.checked = c.trigger; trig.disabled = true; trig.style.width = "auto";
        const trigWrap = el("label"); trigWrap.style.cssText = "grid-column:2 / -1;display:flex;gap:6px;align-items:center;color:#9aa5b0";
        trigWrap.title = "Unity's Is Trigger, kept as exported: a box on the Wall layer blocks whatever it says (walls are trigger colliders too); a capsule or a Mesh Collider with it on is an area the game tests, on any layer";
        trigWrap.append(trig, document.createTextNode("as exported from Unity"));
        g.append(el("span", "", "Layer"), layer, el("span", "", "Is Trigger"), trigWrap);
        // a number shown in the view as it is typed or dragged (`live`), one undo step when it is let go (change); a value left
        // invalid puts the one before back (the live one taken back too)
        const liveNum = (i: HTMLInputElement, was: number, ok: (v: number) => boolean, set: (v: number, live: boolean) => void) => {
          let moved = false;
          i.oninput = () => { const v = num(i.value); if (v === null || !ok(v)) return; moved = true; set(v, true); };
          i.onchange = () => { const v = num(i.value); if (v === null || !ok(v)) { i.value = fmt(was); if (moved) set(was, false); moved = false; return; } moved = false; set(v, false); };
        };
        const vec = (label: string, v: number[], set: (v: number[], live?: boolean) => void) => {
          g.append(el("span", "", label));
          const ins = v.map((x) => { const i = el("input"); i.type = "number"; i.step = "0.1"; i.value = fmt(x); g.append(i); return i; });
          ins.forEach((i, j) => liveNum(i, v[j], (x) => label !== "Size" || x > 0, (x, live) => set(ins.map((o, k) => k === j ? x : num(o.value) ?? v[k]), live)));
        };
        // Unity's Material field: a Physic Material (kept with the scene), its numbers under it (as Unity's inline asset)
        const selCss = "grid-column:2 / -1;font:inherit;background:#12161a;color:inherit;border:1px solid #3d464f;border-radius:3px";
        const ms = el("select"); ms.style.cssText = selCss; ms.setAttribute("aria-label", "Material (Physic Material)"); ms.className = "physmat";
        ms.append(new Option("None (Physic Material)", ""), ...c.materials.map((n) => new Option(n, n)));
        if (c.matMissing) ms.append(new Option(`${c.material} (missing)`, c.material));
        ms.append(new Option("New Physic Material…", "\u0000new"));
        ms.value = c.material;
        ms.title = "Unity's Physic Material: the friction and bounce of this collider where it meets another (the Rigidbody's bounces, its slide on the ground); None: Unity's default (0.6, 0.6, 0)";
        ms.onchange = () => { if (ms.value === "\u0000new") c.onNewMaterial(); else c.onMaterial(ms.value); };
        g.append(el("span", "", "Material"), ms);
        if (c.mesh) {
          // Unity's Mesh Collider: Convex, and its Mesh (the object's own)
          const cv = el("input"); cv.type = "checkbox"; cv.checked = !!c.convex; cv.style.width = "auto"; cv.className = "meshconvex";
          const cw = el("label"); cw.style.cssText = "grid-column:2 / -1;display:flex;gap:6px;align-items:center";
          cw.title = "Unity's Convex: the outline's convex hull blocks (a rock, a barrel: one closed shape) instead of every steep face";
          cw.append(cv); cv.onchange = () => c.onConvex?.(cv.checked);
          const me = el("span", "", "its object's meshes"); me.style.cssText = "grid-column:2 / -1;color:#9aa5b0";
          g.append(el("span", "", "Convex"), cw, el("span", "", "Mesh"), me);
        } else vec("Center", c.center, c.onCenter);
        if (c.size) vec("Size", c.size, c.onSize);
        else if (c.radius !== undefined) {
          const r = el("input"); r.type = "number"; r.step = "0.1"; r.value = fmt(c.radius); r.style.gridColumn = "2 / -1";
          liveNum(r, c.radius, (v) => v > 0, (v, live) => c.onRadius(v, live));
          g.append(el("span", "", "Radius"), r);
        }
        if (c.height !== undefined && c.onHeight) {
          const hi = el("input"); hi.type = "number"; hi.step = "0.1"; hi.value = fmt(c.height); hi.style.gridColumn = "2 / -1"; hi.className = "capheight";
          hi.title = "end to end, its round ends included (under twice its radius: a sphere, as Unity's)";
          liveNum(hi, c.height, (v) => v > 0, (v, live) => c.onHeight!(v, live));
          const dir = el("select"); dir.style.cssText = selCss; dir.className = "capdir";
          dir.append(new Option("X-Axis", "0"), new Option("Y-Axis", "1"), new Option("Z-Axis", "2")); dir.value = String(c.direction ?? 1);
          dir.title = "the axis of its own it lies along"; dir.onchange = () => c.onDirection?.(Number(dir.value));
          g.append(el("span", "", "Height"), hi, el("span", "", "Direction"), dir);
        }
        colBlock.append(does, g);
        if (c.matValues) {
          const m = c.matValues, mg = el("div", "ed-grid physmatfields"); mg.style.cssText = "margin:4px 0 0 10px;padding-left:8px;border-left:2px solid #3d464f;grid-template-columns:112px 1fr";
          const hd2 = el("div", "", c.material); hd2.style.cssText = "color:#c9d1d8;font-size:11px;margin:6px 0 2px 10px"; hd2.title = "this Physic Material is shared: a change is every collider's that has it (as Unity's asset)";
          const numRow = (label: string, key: keyof PhysMat, hint: string) => {
            const i = el("input"); i.type = "number"; i.step = "0.05"; i.min = "0"; i.value = fmt(m[key] as number); i.style.gridColumn = "2 / -1"; i.title = hint; i.dataset.key = key;
            liveNum(i, m[key] as number, (v) => v >= 0, (v, live) => c.onMatField(key, key === "bounciness" ? Math.min(1, v) : v, live));
            mg.append(el("span", "", label), i);
          };
          const modeRow = (label: string, key: keyof PhysMat, hint: string) => {
            const sel = el("select"); sel.style.cssText = selCss; sel.title = hint; sel.dataset.key = key;
            for (const [v, t] of [["average", "Average"], ["minimum", "Minimum"], ["multiply", "Multiply"], ["maximum", "Maximum"]]) sel.append(new Option(t, v));
            sel.value = String(m[key]); sel.onchange = () => c.onMatField(key, sel.value);
            mg.append(el("span", "", label), sel);
          };
          numRow("Dynamic Friction", "dynamicFriction", "slows a box sliding on the ground or on another body (× 9.81 u/s² each second); a sphere rolls and is not slowed by it, as Unity's");
          numRow("Static Friction", "staticFriction", "kept as Unity's: the kit's bodies do not use it (nothing rests on a slope here)");
          numRow("Bounciness", "bounciness", "0: no bounce, 1: as fast back (off a wall, another body, the ground it lands on)");
          modeRow("Friction Combine", "frictionCombine", "how two colliders' frictions meet (the higher of the two modes wins: Maximum, Multiply, Minimum, Average)");
          modeRow("Bounce Combine", "bounceCombine", "how two colliders' bounces meet (the ground: Unity's default material, bounce 0, Average)");
          colBlock.append(hd2, mg);
        }
      }
      // Unity's Add Component: one button under the components, its menu what the kit has for this object
      if (add) {
        const b = el("button", "", "Add Component"); b.style.cssText = "display:block;width:100%;margin-top:10px;padding:4px";
        b.title = "add a component to this object (saved at once)";
        // Unity's Add Component: a search box over the list (typed: only the components whose name has the words;
        // Enter adds the first that can be added; ↓ goes into the list)
        b.onclick = () => {
          const r = b.getBoundingClientRect();
          const q = el("input"); q.type = "search"; q.placeholder = "Search components"; q.setAttribute("aria-label", "Search components");
          q.style.cssText = "display:block;width:100%;box-sizing:border-box;margin:0 0 4px;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:3px 6px";
          // (A to Z, Tyler, 2026-11-30: "sắp xếp các component theo thứ tự từ A-Z cho gọn gàng"; Paste Component As New
          // stays last, apart from the components)
          const paste = (x: { label: string }) => x.label.startsWith("Paste Component");
          const sorted = [...add.items.filter((x) => !paste(x)).sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" })), ...add.items.filter(paste)];
          const items = sorted.map((x) => menuItem(x.label, "", x.run, x.why));
          // the list a <section>, not a <div>: a menu's divs are its own rows and notes (edit-check E81 reads them so; a div
          // round the rows read as one more row holding every name)
          const list = el("section"); list.style.cssText = "max-height:min(60vh,420px);overflow:auto;display:flex;flex-direction:column";
          const none = el("div", "note", "No component has that name"); none.style.display = "none";
          list.append(...items, none);
          const show = () => {
            const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
            let n = 0;
            items.forEach((it, i) => { const ok = words.every((w) => sorted[i].label.toLowerCase().includes(w)); it.style.display = ok ? "" : "none"; if (ok) n++; });
            none.style.display = n ? "none" : "";
          };
          q.oninput = show;
          q.onkeydown = (e) => {
            e.stopPropagation();
            const shown = items.filter((it) => it.style.display !== "none" && !it.disabled);
            if (e.key === "Enter") { e.preventDefault(); shown[0]?.click(); }
            else if (e.key === "ArrowDown") { e.preventDefault(); shown[0]?.focus(); }
          };
          list.onkeydown = (e) => {
            const shown = items.filter((it) => it.style.display !== "none" && !it.disabled), i = shown.indexOf(document.activeElement as HTMLButtonElement);
            if (e.key === "ArrowDown") { e.preventDefault(); shown[Math.min(shown.length - 1, i + 1)]?.focus(); }
            else if (e.key === "ArrowUp") { e.preventDefault(); if (i <= 0) q.focus(); else shown[i - 1]?.focus(); }
          };
          popup([q, list], r.left, r.bottom + 2);
          q.focus();
        };
        colBlock.append(b);
      }
    },
    showSelection(pn, t, all) {
      current = t;
      if ((pn?.path ?? "") !== animFor) renderAnim(pn?.path ?? null);
      renderRig(pn?.path ?? null);
      chosen = all.map((x) => h.world.nodes.get(x.path)).filter((n): n is TransformNode => !!n);
      empty.style.display = pn || uiChosen ? "none" : "";
      for (const x of [title, pathEl, grid, btns]) x.style.display = pn ? "" : "none";
      if (!pn) scaleNote.style.display = "none";
      alignBox.style.display = pn && all.length > 1 ? "" : "none";
      paneT.querySelectorAll("h4").forEach((x) => ((x as HTMLElement).style.display = pn || uiSlot.contains(x) ? "" : "none"));
      if (pn) {
        const one = pn.path.split("/").pop()!;
        if (all.length > 1) title.textContent = `${all.length} objects`;
        else {
          if (!(document.activeElement === nameIn && namePath === pn.path)) nameIn.value = one; // not while it is typed in
          namePath = pn.path;
          const why = h.keepsName(pn.path);
          nameIn.readOnly = !!why; nameIn.title = why ? `keeps its name: ${why}` : "the object's name: type to rename it (F2 in the hierarchy too); saves at once";
          titleNote.textContent = pn.source?.prefab ? "prefab instance" : "";
          // kept on an older copy of its prefab: the button that takes the newer one (this instance and any other
          // selected instance of the same copy)
          const ovRows = (pn.source?.prefab || pn.instanceRoot) && h.overridesList ? h.overridesList(pn.path) : [];
          const ovCount = ovRows.reduce((a, r) => a + r.items.length, 0);
          ovBtn.style.display = pn.source?.prefab || pn.instanceRoot ? "" : "none";
          ovBtn.textContent = ovCount ? `Overrides (${ovCount})` : "Overrides";
          ovBtn.onclick = () => { const n = (h.overridesList?.(pn.path) ?? []).reduce((a, r) => a + r.items.length, 0); ovBtn.textContent = n ? `Overrides (${n})` : "Overrides"; showOverrides(pn.path); };
          const pin = pn.source?.prefab ? h.prefabInfo(pn.path).pinnedFrom ?? null : null;
          updBtn.style.display = pin && h.onUpdatePrefab ? "" : "none";
          if (pin) {
            updBtn.textContent = `Update from ${pin}`;
            updBtn.title = `this instance was left as it was when ${pin} was changed: take that change now (every selected instance kept the same way follows)`;
            updBtn.onclick = () => h.onUpdatePrefab?.(pn.path);
          }
          title.replaceChildren(nameIn, titleNote); title.style.cssText = "display:flex;align-items:center;gap:4px";
        }
        // several: their names, and which one the other tabs show (Unity shows the common values; this editor the active one's)
        pathEl.textContent = all.length > 1 ? `${someNames(all.map((x) => x.path.split("/").pop()!))} · Material, Collider and Notes show ${one} (the last clicked)` : pn.path;
        {
          // the scaled parents above it, nearest first, and what that does to it
          const ups: { name: string; s: number[] }[] = [];
          for (let q = t?.parent as TransformNode | null; q; q = q.parent as TransformNode | null) { const sc = q.scaling; if (sc && [sc.x, sc.y, sc.z].some((v) => Math.abs(v - 1) > 0.01)) ups.push({ name: q.name.split("/").pop()!, s: [sc.x, sc.y, sc.z] }); }
          const f = (v: number) => +v.toFixed(2), tw = t?.parent as TransformNode | null;
          if (all.length === 1 && t && ups.length && tw) {
            tw.computeWorldMatrix(true); const ws = tw.absoluteScaling, wp = t.getAbsolutePosition();
            const k = Math.abs(ws.x - ws.y) < 0.01 && Math.abs(ws.y - ws.z) < 0.01 ? `×${f(ws.x)}` : `×(${f(ws.x)}, ${f(ws.y)}, ${f(ws.z)})`;
            scaleNote.textContent = `⚠ Under ${ups.map((u) => u.name).join(" › ")} (scaled): a move of 1 here goes ${k} as far in the world, and it shows ${k} its size. In the world it is at (${f(wp.x)}, ${f(wp.y)}, ${f(wp.z)}).`;
            scaleNote.title = "Unity's: a child's Transform is in its parent's space. Put it under an unscaled parent (drag it in the hierarchy: it keeps its place in the world) if its numbers should be world units";
            scaleNote.style.display = "";
          } else scaleNote.style.display = "none";
        }
        // open the hierarchy down to the selection
        for (const x of all) for (let p = x.parent, k = h.world.placed.length; p && k-- > 0; p = h.world.byPath.get(p)?.parent ?? null) open.add(p);
      }
      selPaths = new Set(all.map((x) => x.path));
      if (all.length === 1 && pn) anchor = pn.path; // one picked anywhere (the view, an icon): a range counts from it
      fxPath = pn && h.fxFields(pn.path) ? pn.path : null;
      fxOthers = fxPath ? all.filter((x) => x.path !== fxPath && h.fxFields(x.path)).length : 0;
      buildFx();
      renderTree();
      rows.get(pn?.path ?? "")?.scrollIntoView({ block: "nearest" });
      refresh();
    },
    setMode(m, local, snap, center) {
      modeBtns.forEach((b, i) => b.classList.toggle("on", MODES[i][0] === m));
      centerBtn.textContent = center ? "Center" : "Pivot";
      centerBtn.title = center ? "Z: Center: the handle at the selection's centre; turns and scales go around it (click for Pivot)" : "Z: Pivot: the handle on the active object's pivot; each object turns and scales around its own (click for Center)";
      localBtn.classList.toggle("on", local); localBtn.textContent = local ? "Local" : "Global";
      localBtn.title = local ? "X: Local: the handle turned as the active object (click for Global)" : "X: Global: the handle square to the world (click for Local)";
      snapBtn.classList.toggle("on", snap);
      const gs = !!h.gridSnap?.();
      gridSnapBtn.classList.toggle("on", gs); gridSnapBtn.style.opacity = gs && local ? ".55" : "";
      gridSnapBtn.title = gs && local
        ? "Grid Snap is on but waits: it works with Global handles, as Unity's (X, or the Local button, switches)"
        : "Unity's Grid Snapping: a Move drag puts the object on the world grid's points (Grid Size apart, ▾), not in steps from where it was; Global handles only";
    },
    refresh,
    showTag(tag, layer, mixed, off, layerMixed = false) {
      if (tag === undefined) { tagRow.style.display = "none"; return; }
      tagRow.style.display = "flex";
      const now = mixed ? "~" : tag ?? "";
      const opts: [string, string][] = [...(mixed ? [["~", "— (mixed)"] as [string, string]] : []), ["", "Untagged"], ...h.tags().map((t) => [t, t] as [string, string]), ["+", "Add Tag…"]];
      if (now && now !== "~" && !h.tags().includes(now)) opts.splice(mixed ? 2 : 1, 0, [now, now]);
      tagSel.replaceChildren(...opts.map(([v, l]) => new Option(l, v)));
      tagSel.value = now; tagSel.dataset.now = now; tagSel.disabled = !!off; tagSel.title = off ? `not now: ${off}` : "Unity's tag: a name the game's code finds objects by (World.byTag)";
      // the layers offered: the named ones and those in use (the Layers menu's rows), this one, Other layer…
      const rows = h.layers?.() ?? Object.entries(LAYER_NAMES).map(([n, name]) => ({ n: Number(n), name, count: 0 }));
      const nowL = layerMixed ? "~" : String(layer ?? 0);
      const lopts: [string, string][] = rows.filter((r) => r.name || r.count).map((r) => [String(r.n), `${r.n}: ${r.name || `Layer ${r.n}`}`]);
      if (layer !== null && !lopts.some(([v]) => v === String(layer))) lopts.push([String(layer), `${layer}: Layer ${layer}`]);
      lopts.sort((a, b) => Number(a[0]) - Number(b[0]));
      if (layerMixed) lopts.unshift(["~", "— (mixed)"]);
      lopts.push(["+", "Other layer…"]);
      layerSel.replaceChildren(...lopts.map(([v, l]) => new Option(l, v)));
      layerSel.value = nowL; layerSel.dataset.now = nowL; layerSel.disabled = !!off || !h.onObjectLayer;
      layerSel.title = off ? `not now: ${off.replace("its tag", "its layer")}` : "Unity's layer: the Layers menu (top bar) hides or locks a layer in the Scene view; layer 5 (UI) draws over the scene in the game";
    },
    showStatic(on, mixed, off) {
      staticLabel.style.display = on === null ? "none" : "flex";
      staticBox.checked = !!on; staticBox.indeterminate = mixed; staticBox.disabled = !!off || !h.onStatic;
      if (off) staticLabel.title = `not now: ${off}`;
    },
    showActive(active, warn, mixed = false) {
      activeRow.style.display = active === null ? "none" : "flex";
      activeBox.checked = !!active; activeBox.indeterminate = mixed;
      activeWarn.textContent = warn; activeWarn.style.display = warn ? "" : "none";
    },
    refreshTree: () => renderTree(),
    startRename,
    showCamera(on) { camBlock.style.display = on ? "" : "none"; },
    showNote(text) { noteEl.textContent = text; noteEl.style.display = text ? "" : "none"; },
    refreshLight: () => { buildCs(); buildLight(); buildToon(); buildFog(); buildPost(); buildAdd(); buildLm(); },
    refreshConfig: () => { buildConfig(); refreshCam(); },
    refreshEffect: (i) => effectForms[i]?.(),
    refreshFx: () => buildFx(),
    setIsolate(on: boolean) { isoBtn.classList.toggle("on", on); isoTool.classList.toggle("on", on); },
    setPrefabMode(id, instances, keptBack = 0) {
      pfBar.style.display = id ? "" : "none";
      if (!id) return;
      pfName.textContent = id;
      pfWhat.textContent = `${instances} instance${instances === 1 ? "" : "s"} follow${keptBack ? ` · ${keptBack} kept back` : ""}`;
      pfBar.title = `editing the prefab ${id}: the Scene view shows only it · Apply asks who follows${keptBack ? ` (${keptBack} instance(s) were kept back on an older copy: Apply can take them along)` : ""}, Cancel leaves it as it was`;
    },
    setView(game) { viewBtn.textContent = game ? "Game view" : "Scene view"; viewBtn.classList.toggle("on", game); shapeSel.style.display = game ? "" : "none"; drawSel.style.display = game ? "none" : ""; boneSel.style.display = game ? "none" : "";
      // the Scene view's tool column (Q W E R T Y, Isolate): not in the Game view, as Unity's Game view has none; it lay
      // over the game's left edge there (Tyler, 2026-11-30, the UI at Free Aspect)
      tools.style.display = game ? "none" : ""; tip.style.display = "none"; },
    setGameShape(shape) { shapeSel.value = shape; },
    status(text) { showMsg(text); }, // one short line; the whole text in Details and on hover
    setPending(text, saved) { if (pendEl.textContent !== text) { pendEl.textContent = text; pendEl.title = text; pendEl.classList.toggle("saved", saved); saveBtn.classList.toggle("dirty", !saved); saveBtn.title = `${text} · ${MOD}S`; } },
    setHelp(text) { keysEl.title = text; keysEl.textContent = "Shortcuts"; },
    refreshPlay: () => play.refresh(),
    setLocked(locked, why, label = "AI is working") {
      writers.forEach((b, i) => { b.disabled = locked; b.title = locked ? why : titles[i]; });
      nameIn.disabled = locked; // a rename saves at once
      lockEl.style.display = locked ? "" : "none"; lockEl.title = why; lockEl.textContent = label;
      // another editor page took the project (a second tab, a check's page): one click reloads this one, which takes it
      // back (Tyler, 2026-11-30: the Play button greyed after the checks opened the scene, "nút play tối màu")
      const other = locked && label === "Open in another editor";
      if (other) { lockEl.textContent = "Open in another editor · Reload to edit here"; lockEl.style.cursor = "pointer"; lockEl.style.textDecoration = "underline"; }
      else { lockEl.style.cursor = ""; lockEl.style.textDecoration = ""; }
      lockEl.onclick = other ? () => location.reload() : null;
    },
  };
}

/** Unity's layer mask field: a button saying what it draws (Everything, Nothing, Mixed…, one layer's name) that opens a
 * menu of Nothing, Everything and each Layer, ticked (a number with a bit per layer; -1 Everything) */
function layerMaskField(f: FieldSpec, mask: number, layers: [number, string][], mixed: boolean, off: boolean, set: (mask: number, what: string) => void): HTMLElement {
  const wrap = el("div"); wrap.dataset.field = f.key; wrap.style.cssText = "position:relative;min-width:0;flex:1";
  const b = el("button", "", "") as HTMLButtonElement; b.type = "button"; b.disabled = off; b.style.cssText = "width:100%;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  b.setAttribute("aria-haspopup", "true");
  const on = (n: number) => mask === -1 || ((mask >>> n) & 1) === 1;
  const word = () => { if (mixed) return "—"; if (mask === -1) return "Everything"; const l = layers.filter(([n]) => on(n)); return l.length === 0 ? "Nothing" : l.length === 1 ? l[0][1] : "Mixed…"; };
  b.textContent = `${word()} ▾`;
  let open: HTMLElement | null = null;
  b.onclick = () => {
    if (open?.isConnected) { open.remove(); open = null; return; }
    // (on the page, over every panel: inside the Inspector it went under the Project panel and widened the Inspector)
    const m = open = el("div", "ed-layermask"); m.setAttribute("role", "menu");
    const br = b.getBoundingClientRect();
    m.style.cssText = `position:fixed;left:${Math.round(Math.min(br.left, innerWidth - 200))}px;top:${Math.round(br.bottom + 2)}px;z-index:1000;max-height:${Math.max(120, innerHeight - br.bottom - 12)}px;overflow:auto;background:#22272d;border:1px solid #3d464f;border-radius:4px;padding:4px 0;min-width:160px;box-shadow:0 4px 12px rgba(0,0,0,.4);font:12px system-ui,sans-serif;color:#e8ecef`;
    for (const t of ["pointerdown", "pointerup", "wheel", "keydown"]) m.addEventListener(t, (e) => e.stopPropagation());
    const row = (text: string, ticked: boolean, pick: () => void) => {
      const r = el("div", "", `${ticked ? "✓" : "\u2003"} ${text}`); r.setAttribute("role", "menuitemcheckbox"); r.setAttribute("aria-checked", String(ticked)); r.tabIndex = 0;
      r.style.cssText = "padding:2px 10px;cursor:pointer;white-space:nowrap"; r.onmouseenter = () => (r.style.background = "#2f6db5"); r.onmouseleave = () => (r.style.background = "");
      r.onclick = (e) => { e.stopPropagation(); pick(); m.remove(); b.textContent = `${word()} ▾`; };
      r.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); r.click(); } };
      m.append(r);
    };
    row("Nothing", mask === 0, () => { mask = 0; set(0, "Nothing"); });
    row("Everything", mask === -1, () => { mask = -1; set(-1, "Everything"); });
    for (const [n, name] of layers) row(`${n}: ${name}`, on(n), () => {
      // (from Everything: every layer but this one, as Unity's; every named one ticked again: Everything)
      const next0 = (mask ^ (1 << n)) | 0, all = layers.reduce((a, [k]) => a | (1 << k), 0);
      const next = (next0 & all) === all ? -1 : next0;
      mask = next; set(next, `${on(n) ? "+" : "−"} ${name}`);
    });
    document.body.append(m);
    const away = (e: PointerEvent) => { if (!wrap.contains(e.target as Node) && !m.contains(e.target as Node)) { m.remove(); removeEventListener("pointerdown", away, true); } };
    addEventListener("pointerdown", away, true);
  };
  wrap.append(b);
  return wrap;
}
