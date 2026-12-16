// Kit. The one call that starts a playable (D-081 step 2): engine, scene, environment, lighting, materials, the follow
// camera, the mesh libraries, the World, the render loop and the test handle `window.pk`, and, in the edit mode (?edit
// on the dev server), the edit mode wired the way a project used to do by hand: static scenery not merged, no
// warm-up, no game update, then the editor started with the project's EditSpec. The editor is a dynamic import behind
// EDIT (a build-time false in production), so it never reaches the shipped file.
import { Brightness } from "./brightness";
import { Engine } from "@babylonjs/core/Engines/engine";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Stages } from "../systems/stages";
import { screenUi, unitPx, type UiFile } from "../ui/screenui";
import { Components, followOf, isComponentDef, fontFace } from "../systems/components";
import { smoothDamp } from "../systems/vcam";
import { Zones, meshShapes } from "../systems/zones";
import { meshColliderShape } from "../systems/meshcollider";
import { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Ray } from "@babylonjs/core/Culling/ray"; // (and scene.pickWithRay: a World Space UI element hidden behind something)
import "@babylonjs/core/Materials/standardMaterial";
// Shader sources imported statically: Babylon loads them lazily otherwise, which races the first compile in dev and
// breaks module order in the single-file bundle (v2).
import "@babylonjs/core/Shaders/default.vertex";
import "@babylonjs/core/Shaders/default.fragment";
import "@babylonjs/core/Shaders/shadowMap.vertex";
import "@babylonjs/core/Shaders/shadowMap.fragment";
import "@babylonjs/core/Shaders/outline.vertex";
import "@babylonjs/core/Shaders/outline.fragment";
import "@babylonjs/core/Shaders/pbr.vertex";
import "@babylonjs/core/Shaders/pbr.fragment";
import "@babylonjs/core/Shaders/postprocess.vertex";
import "@babylonjs/core/Shaders/rgbdDecode.fragment";
import { expandLayout, type Layout, type PlacedNode } from "./layout";
import type { MaterialDef, TextureUrls } from "./materials";
import { Materials } from "./materials";
import { setWind } from "./wind";
import { Lighting } from "./lighting";
import { setLightShadowHost, setPerObjectLimit } from "./lights";
import { GameCamera } from "./camera";
import { World, type WorldOptions } from "./world";
import { CAMERA_DEFAULTS, RenderTextures, type CameraDef } from "./rendertex";
import { REFLECTION_PROBE_DEFAULTS, ReflectionProbes, type ReflectionProbeDef } from "./reflprobe";
import { Lightmaps, type LightingData } from "./lightmap";
import { setToonProbes, setToonLinear } from "./toon";
import type { Node } from "@babylonjs/core/node";
import { FrameBudget } from "./budget";
import { mergeStatic } from "./merge";
import { SpriteBatch, type SpriteQuad } from "./spritebatch";
import { warmUp, precompileView } from "./warmup";
import { loadLibrary, loadCharacters, characterRigNames, loadRigTemplate, type MeshLibrary, type CharacterRig, type RigInstance } from "./assets";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { applyFog } from "./fog";
import { setEnvironment, setToonAmbient, type EnvironmentData } from "./environment";
import { capFrameRate } from "./framecap";
import type { RenderFile, AppliedQuality } from "./quality";
import { pickScenario, applyScenario, type Scenario, type ScenarioFile } from "./scenarios";
import type { Shots, ShotsFile } from "../systems/shots";
/** build/vite.mjs: whether the video tools (quality, shots) may be in this build, and the scenario a build is for (VID, D-200);
 * read through typeof, so a page built without the kit's Vite plugin starts without them instead of throwing (review finding 6) */
declare const __PK_QUALITY__: boolean | undefined;
declare const __PK_SCENARIO__: string | undefined;
const VIDEO_TOOLS = typeof __PK_QUALITY__ !== "undefined" && __PK_QUALITY__;
const BUILT_SCENARIO = typeof __PK_SCENARIO__ !== "undefined" ? __PK_SCENARIO__ : "";
// REQ-81: a Development build asked for with its FPS counter (build/vite.mjs __PK_FPS__); off, the counter's code is dropped
declare const __PK_FPS__: boolean | undefined;
const FPS_COUNTER = typeof __PK_FPS__ !== "undefined" && __PK_FPS__;
import { Effects, type EffectFile } from "../fx/effectdata";
import { serialShadersOnIOS } from "./ios";
import { EDIT, OPTION, VARIANT } from "./editmode";
import { installTestHandle } from "../systems/testhandle";
import { Lifecycle } from "../systems/lifecycle";
import { whenReady } from "../ad/network";
import { Audio } from "../fx/audio";
import { AudioSources, isAudioSource } from "../fx/audiosource";
import { Timelines } from "./timeline";
import { ScreenOutline } from "./screenoutline";
import { KeyClips, clipOfState, controllerClips, controllerClipNames, isLookProp, resolveController, readAnimations, rigClipsOf, type AnimLibrary, type KeyProp, type NodeAnim } from "./keyclips";
import { Clips } from "../systems/anim";
import type { EditContext, EditEffect } from "../editor/editor";
import type { Shot } from "../editor/cameratools";

/** what the edit mode needs beyond what the start call already has (the project's own knowledge of its data) */
export interface EditSpec {
  /** layout nodes: the game camera, the sun, the object the game camera follows */
  cameraPath: string; sunPath: string; followPath: string;
  /** the first shot is the follow view; more shots show as footprints on the ground (cameratools.ts) */
  shots?: Shot[];
  /** the config keys that size the game camera, with labels */
  cameraKeys: [string, string][];
  configSections?: [string, string][]; configHints?: Record<string, string>;
  /** Config labels (default: the key made readable) and slider ranges per number key */
  configLabels?: Record<string, string>; configRanges?: Record<string, [number, number]>;
  /** the project's game sources (import.meta.glob(..., { query: "?raw" })): paths its code names are protected from delete */
  sources: Record<string, string>;
  /** the first path segments of the layout (rootNames in EditContext) */
  rootNames: string[];
  /** the layer whose boxes block the player (default 6) and the project's layer names (Unity's Tags and Layers): the
   * Collider section shows a zone's layer by name */
  wallLayer?: number; layerNames?: Record<number, string>;
  /** inactive objects the editor shows from the start, each with every inactive object under it (its Show Inactive
   * Inside): what the game turns on as it plays (unlock pads and what they open), laid out where it shows; saved inactive */
  showInactive?: string[];
}

/** the config fields the start call reads (a project's config.json has these and anything else it needs) */
/** MRAID's ready: `cb` at once without a container or once it is ready; `hold` first while it is still loading */
function whenReadyAd(cb: () => void, hold: () => void) {
  const m = (window as unknown as { mraid?: { getState?(): string } }).mraid;
  if (m && m.getState?.() === "loading") { hold(); whenReady(cb); }
}

export interface StartConfig { maxFps: number; maxPixelRatio: number; portraitDistance: number; landscapeDistance: number; cameraDistance: number; timeScale?: number }

export interface StartOptions {
  canvas: HTMLCanvasElement;
  layout: Layout;
  materialDefs: Record<string, MaterialDef>;
  config: StartConfig;
  /** `audio`: assets/audio by name (the manifest's audioUrls): the clips the layout's Audio Sources name */
  urls: { models: Record<string, string>; textures: TextureUrls; env?: string; audio?: Record<string, string>;
    /** assets/ui by name (the manifest's uiUrls): the gameplay components' images (a Player Controller's stick) */
    ui?: Record<string, string>;
    /** assets/fonts by name (the manifest's fontsUrls): the gameplay components' screen text */
    fonts?: Record<string, string> };
  /** the glb files that hold the layout's meshes: names under assets/models without ".glb", or "all" (every model file
   * the project has: a part added as data then shows without a code change, A-S6a-02) */
  families: string[] | "all";
  /** the glb files that hold skinned rigs and their clips (a character, an animated vehicle): placed by the layout's
   * `rig` / `mesh` names, their clips in `Started.clips` */
  characters?: string[];
  environment: EnvironmentData;
  /** the layout node the game camera follows (the player's camera target) */
  followPath: string;
  /** path prefixes of scenery that never moves: merged into one mesh per material outside the edit mode */
  staticPaths?: string[];
  /** the plain 3D sprites drawn through an atlas in a few draws (spritebatch.ts); absent or false: each on its own (asked
   * for per project: Will, 2026-12-01, until a pad-heavy playable is checked with it) */
  batchSprites?: boolean;
  /** the follow camera's height eased over this many seconds (Cinemachine's Y Damping: a stair or a step does not jolt
   * it; a jump of more than 3 u taken at once); absent or 0: it follows the height exactly, as before */
  followYDamp?: number;
  /** the project's game: called every frame with game time passed, never in the edit mode */
  onUpdate?: (dt: number) => void;
  /** dev only: how the edit mode is wired (a project without it has no editor) */
  edit?: EditSpec;
  /** the project's extras for `window.pk` (its game, player, config) */
  handle?: Record<string, unknown>;
  /** effects and camera moves as data (assets/effects.json): the game plays them through `Started.effects`, the edit mode previews and tunes them */
  effects?: EffectFile;
  /** the Animation window's files by path (assets/animations: <clip>.anim, <controller>.controller), as
   * import.meta.glob("../assets/animations/**\/*.{anim,controller}", { query: "?raw", import: "default", eager: true })
   * gives them (scene/keyclips.ts) */
  animations?: Record<string, string>;
  /** the node names the opening view also compiles (hidden guide arrows and the like) */
  precompileUnder?: string[];
  /** the Render Textures (assets/textures/<name>.renderTexture, scene/rendertex.ts) by path, as
   * import.meta.glob("../assets/textures/**\/*.renderTexture", { query: "?raw", import: "default", eager: true }) gives them */
  renderTextures?: Record<string, string>;
  /** the baked lighting (assets/lightmaps/<scene>/, scene/lightmap.ts) by path: each LightingData.json's data and each
   * picture's URL, as import.meta.glob gives them (the scene's folder is layout.render.lightmapping.data) */
  lightmaps?: { data: Record<string, unknown>; pictures: Record<string, string> };
  /** assets/ui.json: the screen UI's placement per orientation (ui/screenui.ts), tuned in the play-test's UI */
  screenUi?: UiFile;
  /** the World's options (sprites that face the camera…); its rig templates are the start call's own */
  world?: Omit<WorldOptions, "rigTemplates">;
  /** the game's own camera aim, each frame after the kit's (the follow target and a camera move's look): it may set
   * `camera.target` and `camera.setZoom` (a lift in landscape, a look toward a fight, a shake); never in the edit mode */
  onAim?: (dt: number) => void;
  /** D-068: frames over `ms` on average for 2 s, once the warm-up is done, run `onOver` once (the shadow map drawn every
   * 2nd frame when left out) */
  frameBudget?: { ms: number; onOver?: (avgMs: number) => void };
  /** model files loaded as rig templates (scene/assets.ts loadRigTemplate), beside the libraries: the game spawns copies
   * (customers, helpers) from `Started.templates` */
  templates?: string[];
  /** the game built before the opening view's shaders compile and the first frame draws (what it adds is compiled
   * with the rest: an iPhone XS froze ≈ 2 s compiling what the first frame showed, Q-003-23); every mode: check `s.mode` */
  setup?: (s: Started) => void | Promise<void>;
  /** assets/render.json (VID, D-200): a video's Draft / Hero, or a playable's own effects, applied after `setup` */
  render?: RenderFile;
  /** assets/scenarios.json (VID): a video's flows on one map (a playable's A/B variants are D-198's assets/variants), applied to the config first */
  scenarios?: ScenarioFile;
  /** assets/shots.json (VID): shots and event keys, in builds that carry the video tools */
  shots?: ShotsFile;
}

export interface Started { engine: Engine; scene: Scene; world: World; camera: GameCamera; lighting: Lighting; materials: Materials; effects: Effects | null; screenOutline: ScreenOutline; frames: () => number;
  /** the mesh libraries and the rigs loaded, and the rigs' clips (stopped) */
  libraries: Map<string, MeshLibrary>; rigs: Map<string, CharacterRig>; clips: AnimationGroup[];
  /** the edit mode's characters' first frames (their start clip, their Animator's default state): the Scene view's pose */
  editPoses?: AnimationGroup[];
  /** what the page is: the game, the edit mode, or the parts viewer (dev only; a project's game starts only in "game") */
  mode: "game" | "edit" | "parts";
  /** the quality profile applied (VID, D-200), when the build carries one */
  quality?: AppliedQuality;
  /** the shots and event keys (VID), in builds that carry them; the game subscribes with `shots?.onEvent(name, fn)` */
  shots?: Shots | null;
  /** the scenario this page runs (VID), or null */
  scenario?: Scenario | null;
  /** the clips' player (Animancer's way: `keyClips.play("Player/Hero", "Run", { fade: 0.25 })` plays any clip of
   * assets/animations or a character's own by name, no controller needed; an object's Animator runs on it too) */
  keyClips: KeyClips;
  /** the project's animation clips and controllers (assets/animations) */
  animations: AnimLibrary;
  /** the layout's Audio Sources (Unity's: `audio` on an object, fx/audiosource.ts), in the game; Play On Awake runs by
   * itself, the code plays any by its object's path or name (`sounds.play("Coin")`) and mutes them all at the end card.
   * Null in the edit mode and without any */
  sounds: AudioSources | null;
  /** the Timeline window's sequences (assets/animations/<name>.timeline, scene/timeline.ts): Play On Awake ones start
   * with the game; the code plays one by name (`timelines.play("Intro")`) and hears its signals (`timelines.onSignal`).
   * Null in the edit mode */
  timelines: Timelines | null;
  /** the playable's stages (systems/stages.ts): the play-test's Jump menu and the review's states reach one by name;
   * the project adds them after its start (`s.stages.add("Win card", () => game.win())`) */
  stages: Stages;
  /** the layout's gameplay components (D-177, systems/components.ts), in the game; null in the edit mode and without any */
  components: Components | null;
  /** the Render Textures and the Cameras that draw them (scene/rendertex.ts) */
  renderTextures: RenderTextures;
  /** the Reflection Probes (scene/reflprobe.ts) */
  reflectionProbes: ReflectionProbes;
  /** the baked lightmaps and Light Probes (scene/lightmap.ts); `apply` lays new ones on (the editor's Generate Lighting) */
  lightmaps: Lightmaps;
  applyLightmaps: (data: LightingData | null, picture: string | null) => void;
  /** the rig templates `templates` named, by model name */
  templates: Map<string, { instantiate(name: string): RigInstance }> }

/** a placed node's own value of a property, as a clip keys it (Write Defaults: what a state leaves goes back to it) */
function restOf(n: { pos: number[]; rot: number[]; scl: number[]; active?: boolean } | undefined, prop: KeyProp, axis: 0 | 1 | 2): number | undefined {
  if (!n) return undefined;
  if (prop === "pos") return n.pos[axis];
  if (prop === "scl") return n.scl[axis];
  if (prop === "active") return n.active === false ? 0 : 1;
  if (prop !== "rot") return undefined; // the look's: its base (World.look)
  const e = new Quaternion(n.rot[0], n.rot[1], n.rot[2], n.rot[3]).toEulerAngles();
  return ([e.x, e.y, e.z][axis] * 180) / Math.PI;
}

/** dev only: ?parts shows the project's parts instead of the game (scene/partsview.ts) */
const PARTS = import.meta.env.DEV && typeof location !== "undefined" && new URLSearchParams(location.search).has("parts");

export async function startProject(o: StartOptions): Promise<Started> {
  // the play-test on a phone (editor/devicehost.ts): this page shows the play-test in phone-sized frames and runs no game
  // itself; the project's start waits for ever (its game runs in the frames)
  if (import.meta.env.DEV) { const q = new URLSearchParams(location.search); if (q.has("play") && q.has("device") && !q.has("framed")) { void import("../editor/devicehost").then((m) => m.deviceHost()); return new Promise<Started>(() => {}); } }
  // dev only, the edit mode: Re:Forge's loading screen (editor/splash.ts) over the scene being built, gone when the editor is ready
  if (import.meta.env.DEV && EDIT) void import("../editor/splash").then((m) => m.showSplash(document.title));
  const { config, layout } = o;
  // VID: the scenario first, so its config overrides are what everything below reads
  // never in the edit mode or the parts viewer: their config saves would write the scenario's values (review finding 4)
  const scenario = !EDIT && !PARTS ? pickScenario(o.scenarios, location.search, BUILT_SCENARIO) : null;
  if (scenario) console.log(`[start] scenario ${scenario.id}: ${applyScenario(config as unknown as Record<string, unknown>, scenario).join(", ") || "no config change"}`);
  screenUi.load(o.screenUi, o.urls.ui, o.urls.fonts); // (the project's UI images and fonts: the elements ui.json makes itself)
  // dev only, in the edit mode and the play-test page: the Console (editor/console.ts) keeps the page's lines from here on
  if (import.meta.env.DEV && (EDIT || PARTS || new URLSearchParams(location.search).has("play"))) void import("../editor/console").then((m) => m.capture());
  // dev only, there too: every colour field opens the editor's picker (hex, RGB, HSV, an eyedropper on the screen or a
  // reference image; editor/colorpicker.ts) instead of the system's
  if (import.meta.env.DEV && (EDIT || PARTS || new URLSearchParams(location.search).has("play"))) void import("../editor/colorpicker").then((m) => m.installColorPicker());
  // dev only: the editor saved quietly (build/vite.mjs): the page that saved shows it already; every other page (the game,
  // the Studio's preview, another editor page) reloads as Vite would have
  if (import.meta.env.DEV) import.meta.hot?.on("pk-edit:data", (d: { page: string | null }) => {
    let mine = false; try { mine = !!EDIT && sessionStorage.getItem("pk-edit-page") === d.page; } catch { /* not this page's */ }
    // marked as editpage.ts's own Vite reloads are: an editor page reloaded by another page's save keeps its id and does
    // not take the editor over (else every save handed the editor to the other tab, which a reload then took back)
    if (!mine) { try { sessionStorage.setItem("pk-edit-page-vite", String(Date.now())); } catch { /* it takes over */ } location.reload(); }
  });
  // dev only: ?option=<name> replaces the loaded data with a saved copy before anything is built from it
  if (OPTION) await (await import("./options")).applyOption(OPTION, { layout: layout as never, materials: o.materialDefs as never, config: config as never, effects: o.effects as never });
  // dev only: ?variant=<id> plays an A/B variant: its values on the config before anything reads them (not in the edit mode,
  // which edits the approved playable)
  if (VARIANT && !EDIT) await (await import("./variant")).applyVariant(VARIANT, config as unknown as Record<string, unknown>).catch((err) => console.error("[variant] not applied:", err));
  if (serialShadersOnIOS()) console.log("[start] iOS: shader programs compile one by one");
  const engine = new Engine(o.canvas, false, { preserveDrawingBuffer: false, stencil: true, antialias: false, adaptToDeviceRatio: true, limitDeviceRatio: config.maxPixelRatio, powerPreference: "high-performance" });
  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;

  setEnvironment(o.environment);
  setToonAmbient(layout.render.toon?.ambient);
  setToonLinear(scene, layout.render.colorSpace === "Linear"); // Unity's Color Space (the Lighting tab; toon.ts)
  applyFog(scene, layout.render.fog); // Unity's fog (scene/fog.ts), none when the layout has none
  const lighting = new Lighting(scene, layout.render);
  // the Spot lights' shadows (scene/lights.ts): the sun's shadow casters cast them too
  setLightShadowHost(scene, () => lighting.shadows.getShadowMap()?.renderList ?? null);
  // (a Sprite Renderer draws a UI image too, as Unity's Sprite is any image imported as one: assets/ui by name, a texture
  // of the same name first)
  const spriteUrls = { ...(o.urls.ui ?? {}), ...o.urls.textures };
  const materials = new Materials(scene, o.materialDefs, spriteUrls, o.urls.env);
  materials.setLightColor(new Color3(...(layout.render.light.color as [number, number, number])));
  materials.setTones(layout.render.toon?.tones);
  // Unity's Render Textures and Cameras (scene/rendertex.ts): a material or a Raw Image naming one shows what its camera sees
  const renderTextures = new RenderTextures(scene, o.renderTextures, (p) => world.nodes.get(p)); // (asked only once the World below is made)
  materials.renderTexture = (n) => (renderTextures.has(n) ? renderTextures.get(n) : null);
  setWind(layout.render.wind);
  setPerObjectLimit(layout.render.lights?.perObject);
  const camera = new GameCamera(scene, layout.render.camera.euler, {
    get portrait() { return config.portraitDistance; },
    get landscape() { return config.landscapeDistance; },
    get follow() { return config.cameraDistance; },
  }, layout.render.camera.fov ? { fov: layout.render.camera.fov, fovLandscape: layout.render.camera.fovLandscape } : undefined);
  scene.activeCamera = camera.camera;

  const charFamilies = (o.characters ?? []).filter((f) => o.urls.models[f]);
  const families = o.families === "all" ? Object.keys(o.urls.models).filter((f) => !charFamilies.includes(f)) : o.families;
  const tplP = Promise.all((o.templates ?? []).filter((f) => o.urls.models[f]).map(async (f) => [f, await loadRigTemplate(scene, o.urls.models[f])] as const));
  const libs = new Map((await Promise.all(families.map((f) => loadLibrary(scene, f, o.urls.models[f])))).map((l) => [l.family, l]));
  const chars = await Promise.all(charFamilies.map(async (f) => { const c = await loadCharacters(scene, o.urls.models[f]); for (const r of c.rigs.values()) r.family = f; return c; }));
  const { rigs, clashes } = characterRigNames(chars), clips = chars.flatMap((c) => c.clips);
  // the character files' clips by name, for a machine's Animator (below); made before anything plays (it stops them)
  const fileClips = new Clips(clips);
  // a character the layout places more than once: its file loaded again as a template, each later placement a copy
  // (one character: the skinned meshes of one rig under one parent, Unity's prefab of a body and its eyes; placed under a
  // second parent, a copy)
  const uses = new Map<(typeof rigs) extends Map<string, infer R> ? R : never, Set<string>>(), told = new Set<string>();
  for (const n of expandLayout(layout).nodes) if (n.skinned) {
    const k = n.rig ?? n.mesh ?? "", r = rigs.get(k);
    if (clashes.has(k) && !told.has(k)) { told.add(k); const f = clashes.get(k)!; console.error(`[start] ${n.path} names the rig "${k}", which ${f.length} character files have with different bones (${f.join(", ")}): ${f[f.length - 1]}'s is used; name it by its file, as "${f[0]}/${k}"`); }
    if (r) { const s = uses.get(r) ?? new Set<string>(); s.add(n.parent ?? ""); uses.set(r, s); }
  }
  const tplOf = new Map(await Promise.all([...uses].filter(([r, at]) => at.size > 1 && r.family).map(async ([r]) => [r, await loadRigTemplate(scene, o.urls.models[r.family!])] as const)));
  const rigTemplates = new Map([...rigs].filter(([, r]) => tplOf.has(r)).map(([k, r]) => [k, tplOf.get(r)!] as const));
  // the scene's baked lighting (scene/lightmap.ts): its static objects with a lightmap get meshes of their own
  const lmFolder = layout.render.lightmapping?.data;
  const lmKey = (file: string) => Object.keys({ ...o.lightmaps?.data, ...o.lightmaps?.pictures }).find((k) => lmFolder && k.endsWith(`/${lmFolder}/${file}`));
  const lmData = (() => { const k = lmKey("LightingData.json"); const d = k ? o.lightmaps?.data[k] : null; return d && typeof d === "object" && (d as LightingData).objects ? (d as LightingData) : null; })();
  const lmPicture = (() => { const k = lmKey("Lightmap-0_comp_shadowmask.png"); return k ? o.lightmaps?.pictures[k] ?? null : null; })();
  const ownGeometry = EDIT ? (n: { static?: true }) => !!n.static : (n: { static?: true; path: string }) => !!(n.static && lmData?.objects[n.path]);
  // the project's fonts (assets/fonts) declared before the Texts draw, so a Text naming one finds it (they knew the kit's only)
  for (const f of Object.keys(o.urls.fonts ?? {})) fontFace(f, o.urls.fonts ?? {});
  const world = new World(scene, layout, libs, rigs, materials, lighting, { ...o.world, rigTemplates, pickSprites: EDIT, ownGeometry });
  // (a mesh's Layer: its nearest placed object's, for a camera's Culling Mask)
  renderTextures.layerOf = (m) => { for (let n: Node | null = m; n; n = n.parent) { const md = n.metadata as { path?: string; layer?: number } | null; if (md?.path) return md.layer ?? world.byPath.get(md.path)?.layer ?? 0; } return 0; };
  // the game's Cameras (the edit mode's are the editor's own: its components as they are edited)
  const gameCams = world.placed.flatMap((p) => (p.components ?? []).filter((c) => isComponentDef(c) && c.type === "Camera").map((c) => ({ path: p.path, def: { ...CAMERA_DEFAULTS, ...(c as unknown as Partial<CameraDef>) } })));
  renderTextures.cameras = () => gameCams.map((c) => ({ ...c, on: world.nodes.get(c.path)?.isEnabled() ?? false }));
  screenUi.rawSource = (n) => renderTextures.picture(n);
  // Unity's Reflection Probes (scene/reflprobe.ts): the game's, or the editor's own as edited
  const reflectionProbes = new ReflectionProbes(scene, (p) => world.nodes.get(p));
  reflectionProbes.layerOf = renderTextures.layerOf; reflectionProbes.reflects = (n) => materials.reflects(n);
  reflectionProbes.shared = (n) => (materials.has(n) ? materials.get(n) : null); reflectionProbes.copy = (n, k) => (materials.has(n) ? materials.own(n, k) : null);
  const gameProbes = world.placed.flatMap((p) => (p.components ?? []).filter((c) => isComponentDef(c) && c.type === "ReflectionProbe").map((c) => ({ path: p.path, def: { ...REFLECTION_PROBE_DEFAULTS, ...(c as unknown as Partial<ReflectionProbeDef>) } })));
  reflectionProbes.probes = () => gameProbes.map((c) => ({ ...c, on: world.nodes.get(c.path)?.isEnabled() ?? false }));
  renderTextures.screenRect = () => { const r = o.canvas.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
  // the lightmaps on the static objects, before the static scenery is merged (the merge keeps their second UVs)
  const lightmaps = new Lightmaps(scene);
  lightmaps.copy = (n, k) => (materials.has(n) ? materials.own(n, k) : null);
  lightmaps.shared = (n) => (materials.has(n) ? materials.get(n) : null);
  lightmaps.isToon = (n) => materials.isToon(n);
  const applyLightmaps = (data: LightingData | null, picture: string | null) => {
    lightmaps.apply(data, picture, (p) => world.meshes.get(p), (p) => world.byPath.get(p)?.mats?.[0]);
    // Shadowmask (not Distance Shadowmask): a lightmapped object's shadow is the baked one only (fewer draws in the shadow pass)
    if ((layout.render.lightmapping?.mode ?? "distance") === "shadowmask") for (const p of lightmaps.lit) { const m = world.meshes.get(p); if (m) lighting.shadows.removeShadowCaster(m, false); }
    setToonProbes(scene, data?.probes?.length ? (m, out) => lightmaps.probeAt(m.getBoundingInfo().boundingSphere.centerWorld, out) : null);
  };
  applyLightmaps(lmData, lmPicture);
  if (lightmaps.stale.size) console.warn(`[start] lightmaps: ${lightmaps.stale.size} static object(s) moved or changed since the bake keep no lightmap (${[...lightmaps.stale].slice(0, 5).join(", ")}): Generate Lighting again`);
  // a character's start clip (layout `clip`): looped in the game; its first frame in the edit mode (Unity's edit mode does
  // not play an Animator)
  // an object whose Animator plays its rig's clips (the object or its parent has one) starts in the controller's default
  // state instead, in the game
  const byAnimator = (n: PlacedNode) => !!(n.anim?.controller || n.parentNode?.anim?.controller);
  const animLib = readAnimations(o.animations);
  // a character's clips (rigClipsOf), each on its own skeleton: a file of several characters keys a clip to one of them (009's
  // Player_Tractor_Sit to another armature than the player's), so a clip that moves bones outside this one's is copied onto
  // its own bones by name (once per character and clip; `names`: only those)
  const ownRigClips = new Map<string, AnimationGroup>();
  const rigClips = (pn: PlacedNode, names?: string[]): AnimationGroup[] | undefined => {
    const groups = rigClipsOf(world.characterClips, rigs, pn); if (!groups) return undefined;
    const r = pn.skinned ? pn : pn.children.find((c) => c.skinned), node = r ? world.characterArmatures.get(r.path) : undefined;
    if (!r || !node) return groups;
    const mine = groups.map((g) => {
      if ((names && !names.includes(g.name)) || g.targetedAnimations.every((ta) => ta.target === node || (ta.target as TransformNode).isDescendantOf?.(node))) return g;
      const key = `${r.path}|${g.name}`; let own = ownRigClips.get(key);
      if (!own) { own = fileClips.retarget(g.name, node, false) ?? g; own.name = g.name; ownRigClips.set(key, own); }
      return own;
    });
    // a state's clip from another character file (Unity's clip in an FBX of its own, A_Character_Idle.fbx, as a controller
    // names it): put on this character's bones by name, as Unity's Animator plays it on any rig of the same bones (2026-12-05)
    for (const nm of names ?? []) {
      if (mine.some((g) => g.name === nm) || !fileClips.names.includes(nm)) continue;
      const key = `${r.path}|${nm}`; let own = ownRigClips.get(key);
      if (!own) { const g = fileClips.retarget(nm, node, false); if (!g) continue; own = g; own.name = nm; ownRigClips.set(key, own); }
      mine.push(own);
    }
    return mine;
  };
  // under an Animator, the edit view shows its default state's first frame: one of the rig's clips, or a clip of another
  // character file put on its bones by name as the game plays it (rigClips; an Idle in an FBX of its own: a character
  // bound in two poses stood at the FBX's own pose otherwise, its hands bent at the wrists, 2026-12-09)
  const animatorDefault = (n: PlacedNode) => { const c = n.anim?.controller ?? n.parentNode?.anim?.controller; if (!c) return undefined; const k = resolveController(animLib, c); return k?.default ? clipOfState(k, k.default) : undefined; };
  const posed = new Set<string>(), editPoses: AnimationGroup[] = [];
  for (const n of world.placed) {
    if ((!n.clip && !(n.skinned && byAnimator(n))) || (!EDIT && !PARTS && byAnimator(n))) continue;
    const def = byAnimator(n) ? animatorDefault(n) : undefined;
    const groups = (def ? rigClips(n, [def]) : undefined) ?? world.characterClips.get(n.path) ?? rigs.get(n.rig ?? n.mesh ?? "")?.clips;
    const g = (def ? groups?.find((x) => x.name === def) : undefined) ?? groups?.find((x) => x.name === n.clip);
    if (!g) { if (n.clip) console.warn(`[start] ${n.path}: no clip ${n.clip} on its rig`); continue; }
    if (EDIT || PARTS) {
      // (a character's meshes share its bones: posed once)
      const arm = world.characterArmatures.get(n.path), key = `${arm?.uniqueId ?? n.path}|${g.name}`;
      if (posed.has(key)) continue; posed.add(key);
      g.start(false, 1, g.from, g.from); g.goToFrame(g.from); g.pause(); editPoses.push(g);
    } else g.start(true);
  }
  // a machine's clips (no rig: a vehicle's roller, a padlock): the character files' node clips its controller names (and
  // assets/animations has not), copied onto the object's own nodes by name, as Unity's Animator plays a model's clips
  const machineClips = (path: string, controller: string): AnimationGroup[] | undefined => {
    const node = world.nodes.get(path), c = resolveController(animLib, controller); if (!node || !c) return undefined;
    const have = new Set(fileClips.names), out: AnimationGroup[] = [];
    for (const name of controllerClipNames(c)) {
      if (animLib.clips[name] || !have.has(name)) continue;
      const g = fileClips.retarget(name, node, true); if (!g || !g.targetedAnimations.length) continue;
      g.name = name; out.push(g);
    }
    return out.length ? out : undefined;
  };
  // a machine's clips by name for the code and the components (no Animator: a pad's Node_Appear, the guide's Arrow_Idle):
  // every clip of the character files whose targets are under it by name, copied once
  const machineAll = new Map<string, AnimationGroup[]>();
  const machineByName = (path: string): AnimationGroup[] | undefined => {
    if (machineAll.has(path)) return machineAll.get(path);
    const node = world.nodes.get(path); if (!node) return undefined;
    const names = new Set([node.name, ...node.getDescendants(false).map((n) => n.name)]), out: AnimationGroup[] = [];
    for (const g of clips) {
      // (one target of it under the object is enough: Node_Appear scales a pad's Canvas and Lock, a pad may have only the first)
      if (out.some((x) => x.name === g.name) || !g.targetedAnimations.some((ta) => names.has((ta.target as { name: string }).name))) continue;
      const c = fileClips.retarget(g.name, node, true); if (!c || !c.targetedAnimations.length) continue;
      c.name = g.name; out.push(c);
    }
    machineAll.set(path, out);
    return out;
  };
  // the Animation window's clips (layout `anim`, scene/keyclips.ts): each object's `play` clip from the start; the edit
  // mode poses them only in its Animation window
  const anims = new Map<string, NodeAnim>();
  for (const p of world.placed) {
    if (!p.anim?.controller) continue;
    const a = controllerClips(animLib, p.anim.controller, rigClips(p, controllerClipNames(resolveController(animLib, p.anim.controller) ?? { states: [] })) ?? machineClips(p.path, p.anim.controller));
    if (!a) { console.warn(`[start] ${p.path}: no Animator Controller ${p.anim.controller} in assets/animations`); continue; }
    if (a.clips.length || a.models?.size) anims.set(p.path, a);
  }
  // the player: each Animator's object, and (Animancer's way) any object the code plays a clip on by name, no controller
  // needed: the project's clips and a character's own (its glb's)
  const keyClips = new KeyClips(anims, (p) => world.nodes.get(p), (p) => (world.byPath.get(p) ?? world.bones.get(p))?.rot, (p, prop, axis) => isLookProp(prop) ? world.look(p)?.base(prop, axis) : restOf(world.byPath.get(p) ?? world.bones.get(p), prop, axis), (p) => world.look(p),
    { lib: animLib, models: (p) => { const pn = world.byPath.get(p); return (pn ? rigClips(pn) : undefined) ?? machineByName(p); } });
  // each object's layers for the code (layout `animLayers`, Animancer's): made before anything plays on them
  for (const p of world.placed) for (const l of p.source?.animLayers ?? p.animLayers ?? []) keyClips.addLayer(p.path, l);
  if (!EDIT && !PARTS) { keyClips.attach(scene); keyClips.awake(); } // its layers laid over after each frame's animations
  // materials with a screen-space outline (`outline.screen`): one full-screen pass on the game camera, none without them
  const screenOutline = new ScreenOutline(materials);
  screenOutline.attach(camera.camera);
  // the edit mode edits the scenery as separate nodes; the game merges it
  // (dev only: ?nomerge keeps it as separate nodes, to inspect or hide one piece in the game view)
  // screen UI set on a 3D object (ui.json `follow`): where the object is through the game camera, in the page's pixels; the
  // elements placed again after each frame is drawn (the edit mode's Game view too: the same camera)
  {
    const up = new Vector3(), tmp = new Vector3(), ray = new Ray(Vector3.Zero(), Vector3.Up()), fwdV = new Vector3();
    // each World Space element's hidden-behind answer, kept a tenth of a second (a scene pick per element every frame was a
    // phone's cost; the second review of 2026-12-03; by time, not frames: the edit mode's Scene view draws only when
    // something changes, and a frame count left the answer stale there)
    const occluded = new Map<string, { at: number; hidden: boolean }>();
    screenUi.projector = (path, upBy, wm) => {
      const n = world.nodes.get(path), canvasEl = engine.getRenderingCanvas(); if (!n || !n.isEnabled() || !canvasEl) return null;
      // (the camera drawing now: the game's; the edit mode's Scene view's own while it is up, for its World Space elements)
      const cam = scene.activeCamera ?? camera.camera, t = cam.getTransformationMatrix().m, vp = cam.viewport, r = canvasEl.getBoundingClientRect();
      // a world point on the page (CSS px), or null behind the camera
      const page = (w: Vector3): [number, number] | null => {
        const x = w.x * t[0] + w.y * t[4] + w.z * t[8] + t[12], y = w.x * t[1] + w.y * t[5] + w.z * t[9] + t[13], q = w.x * t[3] + w.y * t[7] + w.z * t[11] + t[15];
        if (q <= 0) return null;
        return [r.left + (vp.x + (x / q + 1) / 2 * vp.width) * r.width, r.top + (1 - vp.y - vp.height + (1 - y / q) / 2 * vp.height) * r.height];
      };
      const w = n.getAbsolutePosition().addToRef(up.set(0, upBy, 0), up);
      const at = page(w); if (!at) return null; // (behind the camera)
      const nx = ((at[0] - r.left) / r.width - vp.x) / vp.width * 2 - 1, ny = 1 - ((at[1] - r.top) / r.height - (1 - vp.y - vp.height)) / vp.height * 2;
      if (Math.abs(nx) > 1.05 || Math.abs(ny) > 1.05) return null; // (out of its view)
      if (!wm) return { x: at[0], y: at[1] };
      // World Space: hidden while something stands between it and the camera (not its own object, nor what it holds)
      if (wm.occlude) {
        const now = performance.now(), had = occluded.get(path);
        let hidden = had && now - had.at < 100 ? had.hidden : null;
        if (hidden === null) {
          // the ray the camera sees along: from the eye under a perspective camera; under an orthographic one parallel to
          // its forward, from its near plane over this point (from the eye, an element off the middle tested the wrong
          // objects; the second review of 2026-12-03)
          const eye = cam.globalPosition;
          if (cam.mode === 1) { // (Camera.ORTHOGRAPHIC_CAMERA)
            cam.getDirectionToRef(Vector3.Forward(), fwdV);
            const back = Vector3.Dot(w.subtract(eye), fwdV);
            ray.direction.copyFrom(fwdV); ray.origin.copyFrom(w).subtractInPlace(fwdV.scale(back)); ray.length = back - 0.05;
          } else {
            const d = w.subtract(eye), dist = d.length();
            ray.origin.copyFrom(eye); ray.direction.copyFrom(d.scaleInPlace(1 / Math.max(dist, 1e-6))); ray.length = dist - 0.05;
          }
          hidden = ray.length > 1e-3 && !!scene.pickWithRay(ray, (m) => m.isEnabled() && m.isVisible && m.visibility > 0.01 && m.getTotalVertices() > 0 && !m.name.startsWith("edit:") && m !== n && !m.isDescendantOf(n) && !!m.material && !(m.material.alpha < 0.99), true)?.hit;
          occluded.set(path, { at: now, hidden });
        }
        if (hidden) return null;
      }
      // its frame: page px per world unit there (one unit along the camera's up), its object's right and up on the page
      const camUp = cam.getDirection(Vector3.Up()), u1 = page(tmp.copyFrom(w).addInPlace(camUp)), ppu = u1 ? Math.hypot(u1[0] - at[0], u1[1] - at[1]) : 0;
      const wmx = n.getWorldMatrix(), right = Vector3.TransformNormal(Vector3.Right(), wmx).normalize(), upN = Vector3.TransformNormal(Vector3.Up(), wmx).normalize();
      const pr = page(tmp.copyFrom(w).addInPlace(right)), pu = page(w.add(upN));
      return { x: at[0], y: at[1], ppu, ex: pr ? [pr[0] - at[0], pr[1] - at[1]] : [ppu, 0], ey: pu ? [pu[0] - at[0], pu[1] - at[1]] : [0, -ppu] };
    };
    scene.onAfterRenderObservable.add(() => screenUi.followTick());
  }
  // each Mesh Collider's shape read from its object's meshes as they stand, before the static scenery is merged (its meshes
  // are gone then): the Zones made from here on block by it (systems/meshcollider.ts)
  if (!EDIT && !PARTS) for (const z of layout.zones) if (z.type === "mesh") {
    const n = world.nodes.get(z.path), ln = layout.nodes.find((q) => q.path === z.path);
    if (n) meshShapes.set(z, meshColliderShape(n, { convex: !!z.convex, saved: ln?.pos && ln.rot && ln.scl ? { pos: ln.pos, rot: ln.rot, scl: ln.scl } : undefined }));
  }
  if (!EDIT && !PARTS && o.staticPaths?.length && !(import.meta.env.DEV && new URLSearchParams(location.search).has("nomerge"))) { const ms = mergeStatic(world, lighting, o.staticPaths); console.log(`[start] static scenery: ${ms.draws} meshes merged into ${ms.merged}`); }
  // the plain 3D sprites through an atlas, a few draws (spritebatch.ts; dev only: ?nobatch draws each on its own)
  let spriteBatch: SpriteBatch | null = null;
  if (!EDIT && !PARTS && o.batchSprites === true && !(import.meta.env.DEV && new URLSearchParams(location.search).has("nobatch"))) {
    const sb = spriteBatch = new SpriteBatch(scene, world.sprites() as Set<SpriteQuad>, new Set(lighting.shadows.getShadowMap()?.renderList ?? []));
    void sb.start().then((r) => { if (r.sprites) console.log(`[start] sprites: ${r.sprites} drawn in ${r.draws} batches`); }).catch((e) => console.warn("[start] sprite batch off:", e));
  }

  // effects.json's effects and the layout's FX objects (nodes with `particles`); the objects' loops start with the game
  const effects = o.effects || world.placed.some((p) => p.source?.particles || p.particles) ? new Effects(scene, (n) => materials.texture(n, false)!, o.effects ?? { effects: [], moves: [] }, world) : null;
  if (!EDIT) effects?.awake();
  // the objects' Audio Sources: loaded and run in the game (and the play-test) only; the edit mode previews one in the Inspector
  const audioDefs = world.placed.filter((p) => isAudioSource(p.source?.audio)).map((p) => ({ path: p.path, def: p.source!.audio! }));
  const sounds = !EDIT && !PARTS && audioDefs.length ? new AudioSources(audioDefs, world.nodes, o.urls.audio ?? {}, layout.render.mixer ?? null) : null;
  if (sounds?.size) void sounds.init();
  // the Animator a component's parameter goes to: the object's own, else the first under it (Unity's scripts take
  // GetComponentInChildren<Animator>(): a prefab's instance whose Animator is on its root part, as the spawned customers')
  const animatorAt = new Map<string, string>();
  const animatorFor = (p: string): string => {
    const had = animatorAt.get(p); if (had !== undefined) return had;
    const find = (n: PlacedNode): string | null => { if (anims.has(n.path)) return n.path; for (const c of n.children) { const f = find(c); if (f) return f; } return null; };
    const pn = world.byPath.get(p), a = (pn && find(pn)) ?? p;
    animatorAt.set(p, a); return a;
  };
  // an Audio Source marked "on screen only" asks the game's camera (009's counter and money, quiet while the shop is out of sight)
  if (sounds) sounds.onScreenAt = (q) => components?.seen(q) ?? true;
  // the timelines: in the game (and the play-test) only; the edit mode previews one in its Timeline window
  const timelines = !EDIT && !PARTS ? new Timelines(animLib.timelines ?? {}, { keyClips, effects, sounds, node: (p) => world.nodes.get(p) }) : null;
  timelines?.awake();
  const stages = new Stages();
  // the layout's gameplay components (D-177): in the game and the play-test, never in the edit mode
  const compObjs = world.placed.map((p) => ({ path: p.path, components: (p.components ?? []).filter(isComponentDef) })).filter((x) => x.components.length);
  let brightness: Brightness | null = null; // (the Events "brightness" pass, made the first time it is asked for)
  const components = !EDIT && !PARTS && compObjs.length ? new Components(compObjs, {
    node: (p) => world.nodes.get(p), zones: new Zones(layout), cameraYaw: layout.render.camera.euler[1] ?? 0, nav: layout.render.nav,
    ui: document.getElementById("ui") ?? document.body, uiUrls: o.urls.ui ?? {}, cameraBusy: () => !!effects?.focus(),
    setParam: (p, n, v) => keyClips.set(animatorFor(p), n, v), scene, stages, fontUrls: o.urls.fonts ?? {},
    texts: (under) => [...world.texts.keys()].filter((p) => p.startsWith(under + "/")), setText: (p, v) => world.setText(p, v), outline: (p, c, x, y) => world.outline(p, c, x, y), material: (n, k) => (materials.has(n) ? materials.own(n, k) : null), layoutMaterial: (n) => (materials.has(n) ? materials.get(n) : null), texture: (n) => (o.urls.textures?.[n] ? materials.texture(n, false) : null),
    act: {
      timeline: (n) => { if (!timelines?.play(n)) console.warn(`[components] no timeline ${n}`); },
      move: (n) => { if (!effects?.move(n)) console.warn(`[components] no camera move ${n}`); },
      // (several, with commas: an effect made of layers, debris, sparks and smoke, fired together)
      fire: (p, at, by) => { for (const n of p.split(",")) if (n.trim()) effects?.fire(n.trim(), at, by); }, sound: (p, at) => { if (!sounds?.play(p, at)) console.warn(`[components] no Audio Source ${p}`); }, stopSound: (p) => { sounds?.stop(p); }, stopFx: (p) => { effects?.stop(p); },
      // (the object's Animator, else the first under it, as setParam's: an item's state played on its model, found 2026-12-12)
      clip: (p, c, loop, fade) => { keyClips.play(animatorFor(p), c, { ...(loop === undefined ? {} : { loop }), ...(fade ? { fade } : {}) }); },
      param: (p, n, v) => { if (v === "trigger") keyClips.setTrigger(p, n); else keyClips.set(p, n, v); },
      // the scene's brightness (scene/brightness.ts: a last pass over the picture, darker and greyer under 1), eased
      brightness: (v, over) => { (brightness ??= new Brightness(scene, () => camera.camera)).to(v, over); },
    },
    onSignal: (f) => timelines?.listeners.signal.push(f), onTimelineEnd: (f) => timelines?.listeners.end.push(f),
    pick: (x, y) => { const r = o.canvas.getBoundingClientRect(); return (scene.multiPick(x - r.left, y - r.top, (m) => m.isEnabled() && m.isVisible, camera.camera) ?? []).filter((h) => h.hit && h.pickedMesh).sort((a, b) => a.distance - b.distance).map((h) => h.pickedMesh as unknown as TransformNode); },
  }) : null;
  const followPoint = world.nodes.get(o.followPath);
  if (components) components.cine.followPath = followPoint ? o.followPath : ""; // (no follow point: no game follow to stand for)
  // a 3D Audio Source is heard from Unity's Audio Listener: the object with the component, else the Main Camera
  if (sounds) sounds.listenerAt = () => {
    const n = components?.listener ?? null, c = camera.camera;
    return n ? { pos: n.getAbsolutePosition(), right: n.getDirection(Vector3.Right()) } : { pos: c.globalPosition, right: c.getDirection(Vector3.Right()) };
  };
  // VID: shots and event keys (systems/shots.ts), only in builds that carry the video tools
  const shots = VIDEO_TOOLS && !EDIT && !PARTS && o.shots ? new (await import("../systems/shots")).Shots(o.shots, {
    move: (n) => effects?.move(n) ?? false, fire: (n, at) => effects?.fire(n, at), node: (p) => world.nodes.get(p),
    aspect: () => { const w = engine.getRenderWidth(), h = engine.getRenderHeight(); return Math.abs(w / h - 1) < 0.12 ? "square" : w > h ? "landscape" : "portrait"; },
  }).listen() : null;
  // the follow target, blended toward a camera move's look (the move's weight) and widened by its zoom
  // the follow's height eased when the project asks (o.followYDamp; Cinemachine's Y Damping, Tyler: "camera lúc di chuyển
  // lên xuống các bậc thang thì bị giật"): a stair or a step lifts the player at once; the camera rises over about that many
  // seconds instead of jolting with each, across the ground it follows as tight as before; a jump of more than 3 u (a
  // teleport) taken at once; eased as Unity's Mathf.SmoothDamp (systems/vcam.ts `smoothDamp`: no stutter up a flight)
  let followY: number | null = null;
  const followV = { v: 0 };
  const FOLLOW_Y_DAMP = Math.max(0, o.followYDamp ?? 0);
  const aim = (dt = 0) => {
    const follow = followOf(components, followPoint); // a Player Controller's object, else the project's follow point
    if (follow) {
      camera.target.copyFrom(follow.getAbsolutePosition());
      const y = camera.target.y;
      if (FOLLOW_Y_DAMP > 0 && dt > 0 && followY !== null && Math.abs(y - followY) < 3) { followY = smoothDamp(followY, y, followV, FOLLOW_Y_DAMP, dt); camera.target.y = followY; }
      else { followY = y; followV.v = 0; }
    }
    // the Player Controller's lift toward screen-up (the camera's yaw on the ground), by orientation
    const lift = components ? (engine.getRenderWidth() > engine.getRenderHeight() ? components.followLift.landscape : components.followLift.portrait) : 0;
    if (follow && lift) { const yaw = ((layout.render.camera.euler[1] ?? 0) * Math.PI) / 180; camera.target.addInPlace(new Vector3(Math.sin(yaw) * lift, 0, Math.cos(yaw) * lift)); }
    // the Cinemachine Cameras (systems/vcam.ts): the live one's view, blended, in place of the follow (none: as it was)
    const cine = components?.cine.update(dt, { target: camera.target.clone(), rot: camera.angleRotation(), size: camera.baseSize },
      (sp, sl) => GameCamera.sizeFor(engine.getRenderWidth(), engine.getRenderHeight(), { portrait: sp || camera.sizes.portrait, landscape: sl || camera.sizes.landscape }),
      engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()));
    if (cine) { camera.target.copyFrom(cine.target); camera.setRotation(cine.rot); camera.setSizeOverride(cine.size); }
    else if (camera.sizeOverride !== null || camera.camera.rotationQuaternion) { camera.setRotation(null); camera.setSizeOverride(null); }
    const f = effects?.focus();
    if (f) Vector3.LerpToRef(camera.target, f.at, f.w, camera.target);
    const sf = shots?.focus(dt); // a held shot (VID), blended over its ease
    if (sf) Vector3.LerpToRef(camera.target, sf.at, sf.w, camera.target);
    if (components) camera.target.addInPlace(components.shakeOffset(dt)); // (a Turret's blast, opening fire)
    camera.setZoom((f ? f.zoom * f.w : 0) + (sf ? sf.zoom * sf.w : 0));
    if (!EDIT && !PARTS) o.onAim?.(dt); // the game's own look, over the kit's
  };
  aim();
  // dev only: the game paused on its last frame, by the Studio's preview frame (comment mode, S4) or the play-test's
  // Pause (editor/playbar.ts); `step` plays one frame and stays paused
  const studio = { paused: false, step: false, speed: 1 }; // speed: the Studio's toolbar (pk-speed), on top of config.timeScale
  // a resize clears the canvas: a paused game draws its frame again
  const resize = () => { engine.resize(); camera.resize(engine.getRenderWidth(), engine.getRenderHeight()); if (studio.paused) { camera.update(); scene.render(); } };
  window.addEventListener("resize", resize);
  resize();

  let frame = 0;
  const templates = new Map(await tplP);
  const started: Started = { engine, scene, world, camera, lighting, materials, effects, screenOutline, frames: () => frame, libraries: libs, rigs, clips, editPoses, mode: PARTS ? "parts" : EDIT ? "edit" : "game", shots, scenario, keyClips, animations: animLib, sounds, timelines, stages, templates, components, renderTextures, reflectionProbes, lightmaps, applyLightmaps };
  // the game's own setup, before the opening view compiles (its objects with it)
  if (o.setup) { await o.setup(started); aim(); }
  // VID (D-200): the quality profile (scene/quality.ts), only in builds allowed to carry it
  if (VIDEO_TOOLS && !EDIT && !PARTS && o.render) {
    const qm = await import("./quality");
    const pick = qm.pickQuality(o.render, location.search, import.meta.env.DEV);
    if (pick) started.quality = qm.applyQuality({ scene, engine, camera: camera.camera, shadows: lighting.shadows }, pick.name, pick.spec);
  }
  if (scenario?.opening && timelines) timelines.play(scenario.opening); // the scenario's opening, before control

  if (!EDIT) {
    camera.update(); lighting.update(camera.camera, camera.distance || undefined);
    await precompileView(scene, camera.camera, lighting.shadows, (o.precompileUnder ?? []).map((p) => world.nodes.get(p)));
  }

  capFrameRate(engine, config.maxFps);
  if (FPS_COUNTER) void import("../ui/fps").then((m) => m.showFps(engine));
  let last = performance.now(), wasMoving = false;
  // the ad container (S8, found by check/network.mjs on every Studio playable): nothing runs before MRAID's `ready`, and
  // while the ad is not viewable or the page is hidden no game time passes, no frame is drawn and no sound plays
  // (Unity: "start only after ready and when viewable"; systems/lifecycle.ts, ad/network.ts, until now left to each
  // project and wired by none)
  const ad = { ready: true, background: false };
  // D-068: a device whose frames run over budget gets the lighter shadow (armed after the warm-up below)
  const budget = !EDIT && !PARTS && o.frameBudget ? new FrameBudget(o.frameBudget.ms, 2000, o.frameBudget.onOver ?? ((avg) => { lighting.setShadowRate(2); console.log(`[start] over the frame budget (${avg.toFixed(1)} ms average): shadow map every 2nd frame`); })) : null;
  if (!EDIT && !PARTS) {
    whenReadyAd(() => { ad.ready = true; last = performance.now(); }, () => { ad.ready = false; });
    new Lifecycle((paused) => { ad.background = paused; if (!paused) { last = performance.now(); budget?.restart(); } for (const a of Audio.all) a.setPaused(paused); });
  }
  // a throw in the game's frame must not stop the ad (009 M5: one in the guide every frame froze it): each new message
  // logged once, the next frame goes on
  const seenErrors = new Set<string>();
  const update = (dt: number) => { try { o.onUpdate?.(dt); } catch (e) { const m = String((e as Error)?.stack ?? e); if (!seenErrors.has(m)) { seenErrors.add(m); console.error("[start] the game's update", e); } } };
  engine.runRenderLoop(() => {
    const now = performance.now();
    if (!ad.ready || ad.background) { last = now; return; }
    if (studio.paused && !studio.step) { last = now; return; }
    const dt = (studio.step ? 1 / 60 : Math.min(0.05, (now - last) / 1000)) * (config.timeScale ?? 1) * studio.speed; // a step: one frame at the 60 fps cap
    last = now; studio.step = false;
    if (!EDIT && !PARTS) { update(dt); components?.update(dt); timelines?.update(dt); keyClips?.update(dt); sounds?.update(dt); }
    effects?.update(dt); // the edit mode previews effects and moves while the game is paused
    const moving = !!effects?.focus();
    if (!PARTS && (!EDIT || moving || wasMoving)) aim(dt); // in the edit mode the camera is left alone unless a move runs (or just ended)
    wasMoving = moving;
    materials.update(dt);
    camera.update();
    lighting.update(camera.camera, camera.distance || undefined);
    renderTextures.update(); reflectionProbes.update(dt || 1 / 60);
    scene.render();
    renderTextures.afterRender(); screenUi.drawRaw();
    budget?.frame(now);
    if (frame++ === 0) performance.mark("pk-first-frame");
  });

  if (PARTS) void import("./partsview").then((m) => m.partsView(started, { defs: o.materialDefs, layout: o.layout, sizes: { portrait: config.portraitDistance, landscape: config.landscapeDistance } })).catch((err) => console.error("[parts] failed", err));
  else if (EDIT && o.edit) startEdit(o, started);
  else if (import.meta.env.DEV && new URLSearchParams(location.search).has("play") && !new URLSearchParams(location.search).has("framed")) void import("../editor/playbar").then((m) => m.playBar(studio, { engine, scene, config: config as unknown as Record<string, unknown>, changed: () => resize(), stages,
    world, components })); // Play / Pause / Step
  // dev only: a phone of the Device page (?play&framed, editor/devicehost.ts) paused, resumed and stepped by that page
  // (P, ⌘⌥P, its Pause and Step buttons), and those keys pressed in the phone (the game clicked last) handed to it, so
  // every phone pauses and steps together
  if (import.meta.env.DEV && !EDIT && new URLSearchParams(location.search).has("play") && new URLSearchParams(location.search).has("framed")) {
    (window as unknown as { pkPlay: unknown }).pkPlay = { paused: () => studio.paused, pause: (on: boolean) => { studio.paused = on; if (on) scene.render(); },
      step: () => { studio.paused = true; studio.step = true; } }; // one frame at the 60 fps cap, then paused (the loop's)
    addEventListener("keydown", (e) => {
      if (e.code !== "KeyP" || e.repeat) return;
      const mod = e.metaKey || e.ctrlKey, stepKey = mod && e.altKey && !e.shiftKey, pauseKey = !mod && !e.altKey && !e.shiftKey;
      if (!stepKey && !pauseKey) return;
      if (pauseKey && (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
      const host = (() => { try { return (window.parent as unknown as { pkDevice?: { togglePause?: () => void; step?: () => void } }).pkDevice; } catch { return undefined; } })();
      const run = stepKey ? host?.step : host?.togglePause;
      if (run) { e.preventDefault(); run(); }
    });
  }
  if (!EDIT) void warmUp(scene, lighting.shadows).then((n) => { console.log(`[start] warm-up: ${n} shader programs after the first frame`); budget?.arm(); });

  // the kit's test handle (systems/testhandle.ts): the contract budget and capture rely on (frames, sleep, …)
  installTestHandle({ scene, engine, camera, world, screenUi, unitPx, materials, lighting, config: config as unknown as Record<string, unknown>, effects, screenOutline, keyClips, sounds, timelines, stages, components, shots, scenario, shadowMap: lighting.shadows.getShadowMap(), spriteBatch, renderTextures, reflectionProbes, lightmaps, ...o.handle }, undefined, () => frame);
  // dev only, in the Studio's preview frame: capture, pause, mute, Tune's live values (scene/studioframe.ts; never in the
  // shipped file). A tuned value is set on the config the game reads; the camera's sizes are computed on resize, so every
  // tune resizes (cheap; a paused game draws its frame again). The import can fail when the frame reloads or the dev
  // server restarts while it is in flight (Vite then reloads the page, which imports it again): tried once more after
  // 0.5 s, then a warning, never an uncaught rejection
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("studio")) {
    const load = () => import("./studioframe");
    void load().catch(() => new Promise((r) => setTimeout(r, 500)).then(load)).then((m) => {
      const origin = m.studioOrigin();
      const tune = EDIT ? null : { config: config as unknown as Record<string, unknown>, changed: () => resize() };
      if (origin) m.attachStudioFrame({ scene, canvas: o.canvas, frames: () => frame, origin, state: studio, tune, world });
    }).catch((err) => console.warn("[start] the Studio's frame handler did not load (a reload of the frame brings it back)", err));
  }
  console.log("[start] scene ready");
  return started;
}

/** dev only (a dynamic import behind EDIT): the editor with the project's spec, its Config form described by the config's
 * spec file when the project has one (assets/config.spec.json, Q-E-7; the four config options fill its gaps) */
function startEdit(o: StartOptions, s: Started) {
  const e = o.edit!;
  const form = import("../editor/configspec").then(async (c) => c.withSpec(await c.loadConfigSpec(), { configSections: e.configSections, configHints: e.configHints, configLabels: e.configLabels, configRanges: e.configRanges }));
  void Promise.all([import("../editor/editor"), form]).then(([m, f]) => m.startEditor({
    scene: s.scene, engine: s.engine, canvas: o.canvas, world: s.world, layout: o.layout, camera: s.camera, lighting: s.lighting, materials: s.materials,
    materialDefs: o.materialDefs, config: o.config as unknown as Record<string, unknown>,
    cameraPath: e.cameraPath, sunPath: e.sunPath, followPath: e.followPath,
    shots: e.shots ?? [{ name: "Follow", path: e.followPath, offset: 0, color: new Color3(1, 1, 1) }],
    cameraKeys: e.cameraKeys, ...f,
    sources: e.sources, rootNames: e.rootNames, staticPaths: o.staticPaths, option: OPTION, textureUrls: o.urls.textures, spriteUrls: { ...(o.urls.ui ?? {}), ...o.urls.textures }, wallLayer: e.wallLayer, layerNames: e.layerNames, showInactive: e.showInactive,
    effects: dataEffects(s), effectsFile: s.effects?.file, fx: s.effects ?? undefined, screenOutline: s.screenOutline,
    clips: s.clips, rigs: s.rigs, editPoses: s.editPoses, animations: s.animations, render: o.render, renderTextures: s.renderTextures, reflectionProbes: s.reflectionProbes, lightmaps: s.lightmaps, applyLightmaps: s.applyLightmaps,
  } satisfies EditContext)).catch((err) => console.error("[edit] failed", err)); // a throw inside startEditor too (else unseen)
}

/** the camera moves of the project's effects.json, shown under the Main Camera: each plays in the Game view */
function dataEffects(s: Started): EditEffect[] {
  const fx = s.effects;
  if (!fx) return [];
  return fx.file.moves.map((m): EditEffect => {
    const f: Record<string, unknown> = { wait: m.wait, move: m.move, hold: m.hold, back: m.back, zoom: m.zoom };
    return { name: m.name, kind: "move", note: `${m.note} (looks at ${m.target})`, run: () => { fx.move(m.name); }, fields: f, changed: () => Object.assign(m, f), form: "move" };
  });
}
