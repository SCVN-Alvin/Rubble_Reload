// The starter playable: the kit's start call builds the scene from assets/layout.json; the game (game.ts) is the
// joystick moving the mannequin inside the gray-box arena. ?edit on the dev server opens the edit mode (the same call wires it;
// no joystick and no game there).
import { startProject } from "@pk/scene/start";
import { Joystick } from "@pk/systems/joystick";
import { Zones } from "@pk/systems/zones";
import { Ground } from "@pk/systems/ground";
import { FootIK } from "@pk/systems/footik";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Ball } from "@pk/systems/ball";
import { addDriver } from "@pk/systems/testhandle";
import { config } from "./config";
import { layout, materialDefs, effectsFile, animationFiles, modelsUrls, texturesUrls, envUrls, uiUrls, audioUrls, fontsUrls, riggedModels, screenUiFile, renderFile, scenariosFile, shotsFile } from "./assets";
import { ENV_SH, ENV_BACKGROUND } from "./env-data";
import { renderTextureFiles } from "./rendertextures";
import { lightmapFiles } from "./lightmaps";
import { BALL, CAMERA_TARGET, Game, MANNEQUIN } from "./game";

let game: Game | null = null;
const canvas = document.getElementById("game") as HTMLCanvasElement;
// no top-level await in a project (kit build/vite.mjs): the start call is a promise
void startProject({
  canvas, layout, materialDefs, config, effects: effectsFile, animations: animationFiles, screenUi: screenUiFile, render: renderFile, scenarios: scenariosFile, shots: shotsFile,
  renderTextures: renderTextureFiles,
  lightmaps: lightmapFiles,
  urls: { models: modelsUrls, textures: texturesUrls, env: envUrls["unity-sky"], audio: audioUrls, ui: uiUrls, fonts: fontsUrls },
  // characters: every model with a skin (an FBX imported as a character in the editor included), and the files named so
  families: "all", characters: [...new Set([...riggedModels, ...Object.keys(modelsUrls).filter((f) => /character|rig/i.test(f))])],
  environment: { sh: ENV_SH, background: ENV_BACKGROUND },
  followPath: CAMERA_TARGET,
  staticPaths: ["Map/Ground/", "Map/Walls/", "Map/Blocks/"],
  // (a project may ask for its sprites through an atlas, `batchSprites: true`: kit scene/start.ts. The camera is eased up
  // and down stairs by the Ground's Step Smoothing (below) and the CM Follow's Height Damping, 0.08 s, in assets/layout.json; `followYDamp` does the same for a
  // project without a CM Follow)
  onUpdate: (dt) => game?.update(dt),
  edit: import.meta.env.DEV ? {
    cameraPath: "CameraController/Main Camera", sunPath: "Static/Directional Light", followPath: CAMERA_TARGET,
    cameraKeys: [["portraitDistance", "Size (portrait)"], ["landscapeDistance", "Size (landscape)"], ["cameraDistance", "Follow distance"]],
    configHints: { moveSpeed: "player speed (units per second)", portraitDistance: "camera size in portrait (half the view height, units)", landscapeDistance: "camera size in landscape (half the view height, units)", cameraDistance: "how far back the camera follows (units)", maxFps: "frame cap (frames per second)", maxPixelRatio: "the most device pixels per CSS pixel (sharper costs more)", timeScale: "game speed (1 = normal)" },
    configLabels: { maxFps: "Max FPS", portraitDistance: "Size (portrait)", landscapeDistance: "Size (landscape)", cameraDistance: "Follow Distance" },
    configRanges: { moveSpeed: [1, 20], portraitDistance: [4, 30], landscapeDistance: [4, 30], cameraDistance: [5, 50], maxFps: [30, 60], maxPixelRatio: [1, 3], timeScale: [0, 2] },
    sources: import.meta.glob("./game.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>,
    rootNames: ["Map", "Player", "Static", "CameraController"],
    // Bulldozer Master's Unity layers (ProjectSettings/TagManager.asset); boxes on Wall (6) block the player
    layerNames: { 0: "Default", 1: "TransparentFX", 2: "Ignore Raycast", 4: "Water", 5: "UI", 6: "Wall", 7: "Player", 8: "Interactable" },
  } : undefined,
}).then((s) => {
  if (s.mode !== "game") return; // the edit mode, or the parts viewer (?parts)
  const stick = new Joystick(document.getElementById("ui")!, { ring: uiUrls["Handle_Outline_Arrows"], knob: uiUrls["Handle_Plain"] });
  // the drive helpers for the kit's tools and bots: pk.goTo(x, z), pk.push(dx, dz, ms), pk.advance(s)
  // a Player Controller in the layout (the editor's gameplay components, D-177) drives the player: this game steps aside
  const pc = s.components?.all().find((c) => c.type === "PlayerController");
  if (pc) { const root = s.world.nodes.get(pc.path)!; addDriver(s.camera, { stick, root, update: (dt) => s.components!.update(dt) }, { player: root }); }
  else {
    // the ground under the player and the ball: whatever is drawn, the ball itself left out (it is pushed, not stood on)
    const zones = new Zones(layout), ballNode = s.world.nodes.get(BALL);
    // (and the layout's Rigidbodies' meshes: pushed from the side; their tops are stood on through `others` below)
    // (a loop, not a copy of the set: asked for each mesh every frame; the final review before 0.5.30)
    const notGround = (m: AbstractMesh) => { for (const n of s.components?.notGround ?? []) if (m === n || m.isDescendantOf(n)) return true; return false; };
    // (each stair's step shown eased over 0.08 s: up and down the stairs as a glide, the CM Follow's Height Damping small)
    const ground = new Ground(s.scene, { ignore: (m) => (!!ballNode && m.isDescendantOf(ballNode)) || notGround(m), stepSmooth: 0.08 });
    // (the layout's Rigidbodies as ground too: a crate's top stood and landed on, one the player cannot push a block)
    ground.others = { topAt: (x, z, below) => s.components?.bodies?.topAt(x, z, below) ?? -Infinity, solidAt: (x, z) => s.components?.bodies?.solidAt(x, z) ?? null, bodyAt: (x, z, y) => s.components?.bodies?.bodyAt(x, z, y) ?? null };
    const ball = ballNode ? new Ball(ballNode, zones, ground, { radius: 0.75 }) : null;
    const g = new Game(s.world.nodes, zones, stick, s.effects, layout.render.camera.euler[1], s.keyClips, ground, ball);
    game = g;
    // the player pushes the layout's Rigidbodies (and is the player its When → Do zones look for)
    if (s.components) { s.components.pushers.push(g.pusher); g.others = s.components.pushers; s.components.player ??= g.root; }
    // the feet on the steps and the ramp, turned to its slope (Foot IK: the rig's Two Bone IK on each leg, after the animation,
    // kit systems/footik.ts)
    const body = s.world.nodes.get(MANNEQUIN), footIK = body ? new FootIK(body, { heightAt: (x, z, below) => ground.heightAt(x, z, below), surfaceAt: (x, z, below) => ground.surfaceAt(x, z, below), grounded: () => ground.grounded }) : null;
    footIK?.attach(s.scene);
    addDriver(s.camera, { stick, root: g.root, update: (dt) => g.update(dt) }, { game: g, player: g.root, ball, footIK });
  }
  // the play-test's Jump menu (kit systems/stages.ts): each camera move of effects.json as a stage; a playable adds its
  // own (a tutorial step, the win and fail end cards) the same way, in dev only when it is a cheat
  if (import.meta.env.DEV) for (const m of (effectsFile as { moves?: { name: string }[] }).moves ?? []) s.stages.add(`Camera: ${m.name}`, () => { s.effects?.move(m.name); });
});
