// Rubble Reload (M2: a 1:1 port of v0.6, references/v06_build.html). The kit's start call builds the scene from
// assets/layout.json (ground, cliff, camera, sun, fog). In the game, setup() adds the v0.6 look (src/rr/view.ts), the
// physics game (src/rr/game.ts) and the HUD (src/rr/hud.ts + assets/ui.json). ?edit on the dev server opens the editor
// (no game there). ?level=N opens level N. ?bot runs the auto-play bot.
import { startProject } from "@pk/scene/start";
import { screenUi, setUiFrame } from "@pk/ui/screenui";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Shaders/extractHighlights.fragment";
import "@babylonjs/core/Shaders/kernelBlur.fragment";
import "@babylonjs/core/Shaders/kernelBlur.vertex";
import "@babylonjs/core/Shaders/bloomMerge.fragment";
import "@babylonjs/core/Shaders/imageProcessing.fragment";
import "@babylonjs/core/Shaders/fxaa.fragment";
import "@babylonjs/core/Shaders/fxaa.vertex";
import "@babylonjs/core/Shaders/pass.fragment";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import "@babylonjs/core/Shaders/ShadersInclude/fogFragmentDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/fogFragment";
import { config } from "./config";
import { layout, materialDefs, effectsFile, animationFiles, modelsUrls, texturesUrls, envUrls, uiUrls, audioUrls, fontsUrls, riggedModels, screenUiFile, renderFile, scenariosFile, shotsFile } from "./assets";
import { ENV_SH, ENV_BACKGROUND } from "./env-data";
import { renderTextureFiles } from "./rendertextures";
import { lightmapFiles } from "./lightmaps";
import { View, lin } from "./rr/view";
import { Game, H, W } from "./rr/game";
import { Hud } from "./rr/hud";
import { LEVELS } from "./rr/levels";

export const CAMERA_TARGET = "CameraController/CameraTarget";
/** v0.6 camera.setViewOffset(…, cssH × 0.14, …): the view moved down by 14 % of its height (the scene shows higher) */
const VIEW_OFFSET = 0.14;
/** v0.6's colour lift on the 3D view only (the HUD is not filtered) */
const FILTER = "saturate(1.06) contrast(.92) brightness(1.04)";

// three.js fog (v0.6) counts the view depth; Babylon counts the distance from the camera, which fogged the far side
// hills away, and three.js eases linear fog with smoothstep. The fog include is changed to both, for every material.
{ const inc = ShaderStore.IncludesShadersStore; const k = "fogFragmentDeclaration"; if (inc[k]) inc[k] = inc[k].replace("float fogDistance=length(vFogDistance);", "float fogDistance=abs(vFogDistance.z);").replace("fogCoeff=(fogEnd-fogDistance)/(fogEnd-fogStart);", "fogCoeff=1.0-smoothstep(fogStart,fogEnd,fogDistance);");
  // (and Babylon's PBR raises the fog factor to the power 2.2; three.js mixes with the factor as it is)
  if (inc.fogFragment) inc.fogFragment = inc.fogFragment.replace("fog=toLinearSpace(fog);", ""); }

const params = new URLSearchParams(location.search);
const EDITING = import.meta.env.DEV && params.has("edit");
let game: Game | null = null, hud: Hud | null = null;
/** test hook (v0.6 window.__pause / __step): frozen, the game moves only by __rr.step(n) */
const testFreeze = { on: false };
const canvas = document.getElementById("game") as HTMLCanvasElement;
if (!EDITING) { document.body.classList.add("rr-box"); canvas.style.filter = FILTER; setUiFrame(() => canvas.getBoundingClientRect()); }

void startProject({
  canvas, layout, materialDefs, config, effects: effectsFile, animations: animationFiles, screenUi: screenUiFile, render: renderFile, scenarios: scenariosFile, shots: shotsFile,
  renderTextures: renderTextureFiles,
  lightmaps: lightmapFiles,
  urls: { models: modelsUrls, textures: texturesUrls, env: envUrls["unity-sky"], audio: audioUrls, ui: uiUrls, fonts: fontsUrls },
  families: "all", characters: [...new Set([...riggedModels, ...Object.keys(modelsUrls).filter((f) => /character|rig/i.test(f))])],
  environment: { sh: ENV_SH, background: ENV_BACKGROUND },
  followPath: CAMERA_TARGET,
  onUpdate: (dt) => { if (!game) return; if (testFreeze.on) { hud?.draw(0); return; } game.frame(dt); hud?.draw(dt); },
  // the camera shake (v0.6: the camera moved by a random x and half y each frame)
  onAim: () => { if (!game || !s0) return; const [sx, sy] = game.shakeOffset(); s0.camera.target.x += sx; s0.camera.target.y += sy; },
  setup: (s) => {
    if (s.mode !== "game") return;
    s0 = s;
    const scene = s.scene, cam = s.camera.camera;
    // ---- lights: v0.6 hemisphere (sky #fff8ee, ground #9fbf7a, 1.05) and sun (#ffeccc, 2.25) in physical units, as three.js r160
    const sun = s.lighting.light; sun.diffuse = lin(0xffeccc); sun.intensity = 2.25; sun.specular = lin(0xffeccc);
    const hemi = new HemisphericLight("Hemisphere", new Vector3(0, 1, 0), scene); hemi.diffuse = lin(0xfff8ee); hemi.groundColor = lin(0x9fbf7a); hemi.intensity = 1.05; hemi.specular = Color3.Black();
    // (the post-process converts the frame from linear: the sky and fog colours are given linear)
    { const c = lin(0x4fc3ff); scene.clearColor = new Color4(c.r, c.g, c.b, 1); } // (the fog colour stays sRGB: Babylon converts it itself)
    // ---- the view offset (v0.6 setViewOffset): NDC y moved up by 2 × 0.14 in the projection matrix
    const offset = () => { const m = cam.getProjectionMatrix(); const a = m.asArray() as unknown as Float32Array; if (a[9] !== 2 * VIEW_OFFSET) { a[9] = 2 * VIEW_OFFSET; m.markAsUpdated(); } };
    cam.onProjectionMatrixChangedObservable.add(offset);
    cam.minZ = 0.5; cam.maxZ = 220;
    // ---- glossy post: bloom (v0.6 UnrealBloomPass strength .35, radius .4, threshold .95), FXAA
    const pipe = new DefaultRenderingPipeline("Glossy", true, scene, [cam]);
    pipe.bloomEnabled = true; pipe.bloomThreshold = 0.95; pipe.bloomWeight = 0.35; pipe.bloomKernel = 64; pipe.bloomScale = 0.5;
    pipe.fxaaEnabled = true; pipe.samples = 4;
    pipe.imageProcessing.toneMappingEnabled = false; pipe.imageProcessing.contrast = 1; pipe.imageProcessing.exposure = 1;
    // ---- the static layout: our own grass plane (v0.6 texture, 28 repeats) over the editor's ground box; v0.6 materials on the cliff
    const view = new View(scene, s.lighting.shadows);
    view.buildScenery();
    s.world.nodes.get("Map/Ground")?.setEnabled(false);
    const paint = (path: string, mat: keyof View["M"], cast: boolean) => {
      const n = s.world.nodes.get(path); if (!n) return;
      const ms = [...(n instanceof Mesh ? [n] : []), ...n.getChildMeshes(false)];
      for (const m of ms) { m.material = view.M[mat]; m.receiveShadows = true; if (cast) s.lighting.shadows.addShadowCaster(m, false); }
    };
    paint("Map/Cliff", "cliff", true); paint("Map/Cliff Top", "cliffTop", false);
    // ---- the game
    const level = Math.max(1, Math.min(LEVELS.length, Number(params.get("level")) || 1));
    const g = new Game(view, level - 1);
    g.project = (p) => {
      const t = cam.getViewMatrix().multiply(cam.getProjectionMatrix()), v = Vector3.TransformCoordinates(new Vector3(p.x, p.y, -p.z), t);
      return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H];
    };
    g.bot = params.has("bot");
    g.newGame();
    game = g;
    hud = new Hud(g, canvas);
  },
  edit: import.meta.env.DEV ? {
    cameraPath: "CameraController/Main Camera", sunPath: "Static/Directional Light", followPath: CAMERA_TARGET,
    cameraKeys: [["portraitDistance", "Camera size"], ["landscapeDistance", "Camera size (landscape)"]],
    sources: import.meta.glob("./rr/*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>,
    rootNames: ["Map", "Static", "CameraController"],
  } : undefined,
}).then((s) => {
  if (s.mode !== "game" || !game) return;
  const g = game;
  // keys (v0.6 had page buttons outside the game view): R restart, N / P next / previous level, B auto demo
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "KeyR") g.newGame();
    else if (e.code === "KeyN") { g.LV = (g.LV + 1) % LEVELS.length; g.newGame(); }
    else if (e.code === "KeyP") { g.LV = (g.LV + LEVELS.length - 1) % LEVELS.length; g.newGame(); }
    else if (e.code === "KeyB") { g.bot = !g.bot; if (g.bot) g.newGame(); }
  });
  // the play-test's Jump menu: each level
  LEVELS.forEach((L, i) => s.stages.add(`Level ${i + 1}: ${L.name}`, () => { g.LV = i; g.newGame(); }));
  // test handles (v0.6 window.__S, __try, __go)
  Object.assign(window, { __rr: { game: g, hud, S: () => g.S, try: (o: object) => g.tryLevel(o), go: (l: number, b?: boolean) => { g.LV = l - 1; g.bot = !!b; g.newGame(); }, screenUi,
    freeze: (on: boolean) => { testFreeze.on = on; }, step: (n: number) => { for (let i = 0; i < n; i++) { g.frame(1 / 60); hud?.draw(1 / 60); } } } });
});
let s0: import("@pk/scene/start").Started | null = null;
