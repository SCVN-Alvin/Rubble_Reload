// Kit. Gameplay components (D-177): the kit's systems put on a layout object as data (`components: [{ type, …fields }]`,
// the editor's Add Component › Gameplay), built by the start call in the game and the play-test (never in the edit mode)
// and updated every frame after the project's own update. A project's code reads them (`s.components.get(path, type)`)
// and the agent reads and writes the same data. A layout without components plays as before. Each type here is the
// runtime only: its fields' defaults and what it does; the editor's labels and hints are editor/componentspec.ts (dev
// only, never shipped).
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Viewport } from "@babylonjs/core/Maths/math.viewport";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import type { Material } from "@babylonjs/core/Materials/material";
import type { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { ColorCurves } from "@babylonjs/core/Materials/colorCurves";
import "@babylonjs/core/Culling/ray"; // scene.pick: an Events rule's tap
import { Joystick } from "./joystick";
import { clipMove, moveOnGround } from "./mover";
import { Ground } from "./ground";
import { FootIK } from "./footik";
import { Ball, type Pusher } from "./ball";
import { Walker } from "./walker";
import { Belt, Path, Rider, railPoints, type P3 } from "./conveyor";
import type { Zones } from "./zones";
import { IdleTimer } from "./idle";
import { DynamicBone, DYNAMIC_BONE_DEFAULTS, findRoots, type DynamicBoneDef } from "./dynamicbone";
import type { Stages } from "./stages";
import { EndCard, type CardSpec } from "../ui/endcard";
import { Lod, LOD_DEFAULTS, type LodDef } from "../scene/lod";
import { Constraint, CONSTRAINT_DEFAULTS, type ConstraintDef, type ConstraintKind } from "./constraints";
import { at as curveAt, type Curve } from "../fx/particledef";
import { canvasScale } from "../ui/labels";
import { TextPlane } from "../ui/textplane";
import { PadPlate } from "../ui/padplate";
import { PadSprite } from "../ui/padsprite";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { unlitSprite } from "../scene/materials";
import { haptic } from "../fx/haptics";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { NavGrid, meshObstacles, navSettings, type Body } from "./navgrid";
import { Tracers, type TracerLook } from "../fx/tracers";
import { screenUi, type UiFollow, type UiEntry } from "../ui/screenui";
import { Trail, TRAIL_DEFAULTS, type TrailDef } from "../fx/trail";
import { Line, LINE_DEFAULTS, type LineDef } from "../fx/line";
import { BodyWorld, BODY_DEFAULTS, type BodyDef } from "./body";
import { CineBrain, VirtualCamera, VCAM_DEFAULTS, BRAIN_DEFAULTS, type VirtualCameraDef, type BrainDef } from "./vcam";
import { addLight, LIGHT_DEFAULTS, type LightDef } from "../scene/lights";
import { CAMERA_DEFAULTS, type CameraDef } from "../scene/rendertex";
import { REFLECTION_PROBE_DEFAULTS, type ReflectionProbeDef } from "../scene/reflprobe";
import { install, track } from "../ad/network";

/** a component on a layout object: its type and its fields (a field left out takes its type's default) */
export interface ComponentDef { type: string; [field: string]: unknown }

/** what a component reaches in the game */
/** a press that is not a tap on the game: on a control, or inside what is marked `data-pk-notap` */
const notTap = (t: EventTarget | null) => t instanceof Element && !!t.closest("[data-pk-notap], button, a[href], input, select, textarea, label");

export interface ComponentContext {
  node(path: string): TransformNode | undefined;
  zones: Zones;
  /** the camera's yaw in degrees (the layout's render.camera.euler[1]): "up" on the stick is the camera's forward */
  cameraYaw: number;
  /** Unity's Navigation bake settings (layout.render.nav): the walkers' radius, height and step (navgrid.ts) */
  nav?: { radius?: number; height?: number; step?: number };
  /** the screen UI's root (the page's #ui) */
  ui: HTMLElement;
  /** the project's UI images by name (assets/ui) */
  uiUrls: Record<string, string>;
  /** a camera move plays (the stick is locked while one does) */
  cameraBusy(): boolean;
  /** an Animator parameter set on an object (KeyClips.set): false when it has none of that name */
  setParam(path: string, name: string, value: number | boolean): boolean;
  scene: Scene;
  /** the play-test's Jump menu and the review's states (dev only) */
  stages: Stages | null;
  /** the project's fonts by name (assets/fonts) */
  fontUrls: Record<string, string>;
  /** the Texts (Unity's TextMeshPro) under an object, by path; and other words written on one (World.setText) */
  texts?(under: string): string[];
  setText?(path: string, value: string): void;
  /** Unity's UI Outline drawn round an Image (World.outline): a function that takes it away */
  outline?(path: string, color: string, dx: number, dy: number): (() => void) | null;
  /** a texture of assets/textures by name (a tracer's gradient and glow), null when the project has none */
  texture?(name: string): Texture | null;
  /** a layout material by name (shared), null when the layout has none */
  layoutMaterial?(name: string): Material | null;
  /** a fresh copy of a layout material (its toon plugin too) under `key`, to change for one object; none: a clone */
  material?(name: string, key: string): Material | null;
  /** what a When → Do list does (each a no-op where the game has none) */
  act: {
    /** an FX object played (at `at` when given, else where it is) */
    timeline(name: string): void; move(name: string): void; fire(path: string, at?: Vector3, by?: TransformNode): void;
    /** a sound played; `at` where it happens (an Audio Source marked "on screen only" is quiet when that is off screen) */
    sound(pathOrName: string, at?: Vector3): void; stopSound?(pathOrName: string): void;
    /** Unity's ParticleSystem.Stop on an FX object (its path or name): no new particles, the live ones finish */
    stopFx?(pathOrName: string): void;
    /** `loop`: false plays it once (an appear), true loops it; unset: as the clip says */
    clip(path: string, clip: string, loop?: boolean, fade?: number): void; param(path: string, name: string, value: number | boolean | "trigger"): void;
    /** the scene's brightness (1: as made) eased there over `over` seconds */
    brightness?(value: number, over: number): void;
  };
  /** a timeline's signals and ends (Timelines.listeners) */
  onSignal(f: (timeline: string, name: string) => void): void;
  onTimelineEnd(f: (timeline: string) => void): void;
  /** every object (its mesh) under a screen point, the nearest first: a tap counts for an object behind another (the
   * player in front of a crate the camera sees past it) */
  pick(x: number, y: number): TransformNode[];
}

/** a built component: its frame, and what the game asks of it */
export interface Component { readonly type: string; readonly path: string; update?(dt: number): void; dispose?(): void }

export interface ComponentType<D> { defaults: D; create(path: string, def: D, ctx: ComponentContext, all: Components): Component | null }

// ---- Player Controller: the joystick drives the object on the ground, inside the walls (Bulldozer Master's rule: it
// faces the way it moves at once, three rays ahead, sliding along a wall: the kit's mover)
export interface PlayerControllerDef {
  /** units a second */
  speed: number;
  /** from the pivot to the front (a vehicle's length past its pivot; 0 for a character) and the outer rays' half width */
  reach: number; side: number;
  /** turns to face the way it moves */
  face: boolean;
  /** stick-up is the camera's forward (else the world's +z) */
  cameraRelative: boolean;
  /** the follow camera follows this object */
  cameraFollows: boolean;
  /** the follow point moved this many u toward the top of the screen (on the ground), in portrait and in landscape: a
   * landscape view shows less depth, so a lift keeps what lies ahead (the queues, their requests) in the opening frame */
  portraitLift: number; landscapeLift: number;
  /** the stick's first-touch hint at the start */
  hint: boolean;
  /** feel (pizza-ready-popcorn M2): `accel` / `decel` are exponential rates (1/s) the speed eases toward the stick's target
   * (accelerating / slowing down), `turn` the rate it turns to face the way it moves; 0 each: instant, as Bulldozer Master */
  accel: number; decel: number; turn: number;
  /** an Animator parameter set to how far the stick is pushed (0…1) each frame; empty: none */
  speedParam: string;
  /** the object whose Animator takes the parameters (a model under the player: the starter's Player/Mannequin); empty: this one */
  animator: string;
  /** the stick's images (assets/ui) */
  ring: string; knob: string;
  /** Audio Sources' objects: `startSound` once at its first move (an engine starting), `moveSound` / `idleSound` looped
   * while it moves / stands (Loop on) */
  startSound: string; moveSound: string; idleSound: string;
  /** its push's hits on a Mineable punch `kickPart` (empty: its first child, the body) back this many u (a breaking hit
   * two thirds of it): out in 0.05 s, back by 0.18 s */
  hitKick: number; kickPart: string;
  /** it walks on what is drawn (systems/ground.ts): up a ramp and stairs, onto a step of at most `maxStep` u, stopped by
   * anything higher, falling off an edge; off: the ground plane, as before. `stepSmooth` (s): a step up or down shown
   * eased over about that time, a flight of stairs climbed as a glide (0: at once, Unity's CharacterController) */
  ground: boolean; maxStep: number; stepSmooth: number;
  /** the steepest slope it climbs (degrees, Unity's CharacterController Slope Limit: 45): steeper, it slides along the
   * slope's contour instead; down and across it, free */
  slopeLimit: number;
  /** Foot IK (systems/footik.ts): each foot of its character (the `animator` object's rig) put on what is under it after
   * the animation, the hips lowered, the knees bent (the rig's Two Bone IK); needs `ground` (or a jump) */
  footIK: boolean;
  /** a jump's take-off speed (u/s, the height reached speed² / 60), on Space and the on-screen button; 0: no jump (a jump
   * walks on what is drawn, `ground` or not) */
  jump: number; jumpButton: boolean;
  /** Animator parameters: a Bool true while it stands on the ground, a Trigger set as it jumps; empty: none */
  groundedParam: string; jumpParam: string;
}
const PLAYER: ComponentType<PlayerControllerDef> = {
  defaults: { speed: 8, reach: 0, side: 0.15, face: true, cameraRelative: true, cameraFollows: true, portraitLift: 0, landscapeLift: 0, hint: true, accel: 0, decel: 0, turn: 0, speedParam: "", animator: "", ring: "Handle_Outline_Arrows", knob: "Handle_Plain", startSound: "", moveSound: "", idleSound: "", hitKick: 0, kickPart: "", ground: false, maxStep: 0.45, stepSmooth: 0, slopeLimit: 45, footIK: false, jump: 0, jumpButton: true, groundedParam: "", jumpParam: "" },
  create(path, d, ctx, all) {
    const root = ctx.node(path); if (!root) return null;
    if (d.cameraFollows) { all.follow = root; all.followLift = { portrait: d.portraitLift, landscape: d.landscapeLift }; }
    if (!all.player) { all.player = root; all.playerShape = { reach: d.reach, side: d.side }; }
    // its own colliders on the Wall layer (a crate made the player) do not stop it: they would from its first step
    for (const w of ctx.zones.walls) if (w.path === path || w.path.startsWith(path + "/")) w.enabled = false;
    let stick: Joystick | null = null, locked = false, touched = false;
    // the project's stick when it made one (the starter's), else one of its own on the screen UI
    const stickNow = () => (stick ??= Joystick.current ?? new Joystick(ctx.ui, { ring: ctx.uiUrls[d.ring] ?? "", knob: ctx.uiUrls[d.knob] ?? "" }));
    const animPath = d.animator || path;
    let hinted = false, param = !!d.speedParam; // (no such parameter: said once, then left alone)
    let vx = 0, vz = 0, yaw = root.rotationQuaternion ? root.rotationQuaternion.toEulerAngles().y : root.rotation.y; // the eased velocity and the facing (accel / decel / turn)
    // the engine's sounds: which loop plays (null: none yet)
    let started = false, loop: string | null = null;
    const sound = (moving: boolean) => {
      if (all.ended) { if (loop) { ctx.act.stopSound?.(loop); loop = null; } return; }
      if (moving && !started) { started = true; if (d.startSound) ctx.act.sound(d.startSound); }
      const want = (moving ? d.moveSound : started ? d.idleSound : "") || null;
      if (want === loop) return;
      if (loop) ctx.act.stopSound?.(loop);
      loop = want; if (want) ctx.act.sound(want);
    };
    // the kick: the body pushed back along its facing and eased home
    const body = d.hitKick > 0 ? (d.kickPart ? ctx.node(d.kickPart) : (root.getChildren((n) => n instanceof TransformNode, true)[0] as TransformNode | undefined)) ?? null : null;
    const home = body?.position.clone() ?? null;
    let kick: { t: number; dist: number } | null = null;
    if (body) all.onPush = (broke) => { kick = { t: 0, dist: d.hitKick * (broke ? 2 / 3 : 1) }; };
    // walking on what is drawn and jumping (systems/ground.ts): its own meshes are not ground; Space and the button jump
    const ground = d.ground || d.jump > 0 ? all.groundFor(ctx.scene, d.maxStep) : null;
    all.notGround.add(root);
    let jumpAsked = false, grounded = true, gParam = !!d.groundedParam, jParam = !!d.jumpParam;
    // Foot IK: made the first frame it is on (read live: ticked in the Inspector while it plays), run after the animation
    let footIK: FootIK | null = null, unIK: (() => void) | null = null;
    const onKey = (e: KeyboardEvent) => { if (e.code === "Space" && !e.repeat) { jumpAsked = true; e.preventDefault(); } };
    let button: { dispose(): void } | null = null;
    if (d.jump > 0) {
      addEventListener("keydown", onKey);
      if (d.jumpButton) button = jumpButton(ctx.ui, () => { jumpAsked = true; });
    }
    // what it pushes (a Ball): its feet, this frame's speed, its body's radius
    // (its layer: the Layer Collision Matrix lets it through walls and past bodies on layers it does not meet)
    const myLayer = ctx.zones.layerOf(path);
    const pusher: Pusher = { pos: root.position, vx: 0, vz: 0, radius: Math.max(0.3, d.side + 0.1), layer: myLayer };
    all.pushers.push(pusher);
    // the Rigidbodies as ground too: a crate's top stood and landed on, one it cannot push a block (systems/body.ts)
    if (ground) ground.others = { topAt: (x, z, below) => all.bodies?.topAt(x, z, below, myLayer) ?? -Infinity, solidAt: (x, z) => all.bodies?.solidAt(x, z, myLayer) ?? null, bodyAt: (x, z, y) => all.bodies?.bodyAt(x, z, y, myLayer) ?? null };
    // (carried by a platform: the Wall layer's walls stop it as they stop its walk)
    if (ground) ground.clipCarry = (p, dx, dz) => { clipMove(p, dx, dz, ctx.zones, { reach: d.reach, side: d.side, layer: myLayer, span: ground.span(p) }); };
    return {
      type: "PlayerController", path,
      dispose() { removeEventListener("keydown", onKey); button?.dispose(); unIK?.(); },
      update(dt) {
        if (body && home && kick) {
          kick.t += dt; const k = kick.t < 0.05 ? kick.t / 0.05 : Math.max(0, 1 - (kick.t - 0.05) / 0.13);
          body.position.copyFrom(home).addInPlace(new Vector3(0, 0, -kick.dist * k)); // (local −z: behind it)
          if (kick.t >= 0.18) { kick = null; body.position.copyFrom(home); }
        }
        const s = stickNow();
        if (d.hint && !hinted) { hinted = true; s.showHint(); }
        // a camera move locks the stick (its hint too); the hint comes back after it until the first touch
        const busy = ctx.cameraBusy();
        const p = root.position, fromX = p.x, fromZ = p.z;
        // a walk of its own (Events › walk the player to): toward the spot at its speed, the stick held until it is there
        let walk: { dx: number; dz: number; push: number } | null = null;
        const to = all.walkTo && root === all.player && !busy ? all.walkTo : null;
        if (to) {
          const ex = to.x - p.x, ez = to.z - p.z, dist = Math.hypot(ex, ez), sp = to.speed > 0 ? Math.min(to.speed, d.speed) : d.speed;
          if (dist <= Math.max(0.05, sp * dt)) { p.x = to.x; p.z = to.z; all.walkTo = null; }
          else walk = { dx: ex / dist, dz: ez / dist, push: sp / Math.max(d.speed, 1e-3) };
        }
        const hold = busy || !!all.walkTo;
        if (hold !== locked) { locked = hold; s.setLocked(hold); if (!hold && !touched && d.hint) s.showHint(); }
        const moving = walk ? true : s.moving && !all.walkTo;
        const push = walk ? walk.push : moving ? Math.min(1, Math.hypot(s.x, s.y)) : 0;
        sound(moving && !busy);
        const eased = d.accel > 0 || d.decel > 0;
        if (s.moving && !walk) touched = true;
        let dx = 0, dz = 0;
        if (walk) {
          dx = walk.dx; dz = walk.dz;
          if (d.face) { yaw = Math.atan2(dx, dz); root.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, 0); }
        } else if (moving) {
          dx = s.x; dz = s.y;
          if (d.cameraRelative) {
            // the layout's yaw, or while a Cinemachine Camera is live or blending, the yaw the game camera stands at now (a
            // shot turned another way kept stick-up off screen-up: the second review of 2026-12-03)
            let yaw = (ctx.cameraYaw * Math.PI) / 180;
            const cam = ctx.scene?.activeCamera;
            if (cam && (all.cine.live || all.cine.blending !== null)) { const f = cam.getDirection(Vector3.Forward()); if (Math.hypot(f.x, f.z) > 1e-3) yaw = Math.atan2(f.x, f.z); }
            const sn = Math.sin(yaw), c = Math.cos(yaw); dx = s.y * sn + s.x * c; dz = s.y * c - s.x * sn;
          }
          const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
          if (d.face) {
            if (d.turn > 0) { // turn toward the way it moves (the shorter way round)
              const want = Math.atan2(dx, dz); let dy = want - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
              yaw += dy * Math.min(1, dt * d.turn);
            } else yaw = Math.atan2(dx, dz);
            root.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, 0);
          }
        }
        // standing still in a Mesh Collider that has just turned on around it (a counter bought from beside it): slid out
        // all the same, as Unity's character controller is (found 2026-12-14)
        if (!moving) { const out = ctx.zones.pushOut(p.x, p.z, d.side + d.reach + 0.3, myLayer); if (out) { const l = Math.hypot(out.x, out.z), k = Math.min(1, Math.max(8 * dt, 0.02) / Math.max(1e-6, l - (d.side + d.reach + 0.3))); p.x += out.x * k; p.z += out.z * k; } }
        if (!eased) {
          if (param) param = ctx.setParam(animPath, d.speedParam, push);
          if (moving) moveOnGround(p, dx, dz, walk ? d.speed * walk.push : d.speed, dt, ctx.zones, { reach: d.reach, side: d.side, layer: myLayer, span: ground?.span(p) });
        } else {
          // eased: the velocity goes toward the stick's target (accelerating at `accel`, slowing at `decel`), the walls as before
          const tx = dx * d.speed * push, tz = dz * d.speed * push;
          const accelerating = tx * tx + tz * tz > (vx * vx + vz * vz) * 0.98;
          // (a rate of 0 is "at once", as its field says: the speed reached this frame)
          const rate = accelerating ? d.accel : d.decel, k = rate > 0 ? 1 - Math.exp(-rate * dt) : 1;
          vx += (tx - vx) * k; vz += (tz - vz) * k;
          const sp = Math.hypot(vx, vz);
          if (sp < 0.02 && !moving) { vx = vz = 0; }
          else if (sp > 1e-3) {
            const r = moveOnGround(p, vx / sp, vz / sp, sp, dt, ctx.zones, { reach: d.reach, side: d.side, layer: myLayer, span: ground?.span(p) });
            if (r.blocked) { vx *= 0.5; vz *= 0.5; }
          }
          // the Animator's speed parameter follows the real speed
          if (param) param = ctx.setParam(animPath, d.speedParam, Math.min(1, sp / Math.max(d.speed, 1e-3)));
        }
        if (ground) {
          // a jump asked (not while a camera move holds the stick, not at an end card), then onto what is under it
          if (jumpAsked) { jumpAsked = false; if (!busy && !all.ended && ground.jump(d.jump) && jParam) jParam = ctx.setParam(animPath, d.jumpParam, true); }
          ground.stepSmooth = Math.max(0, Number(d.stepSmooth) || 0); // (read live: tuned in the Inspector while it plays)
          ground.slopeLimit = Number.isFinite(Number(d.slopeLimit)) ? Number(d.slopeLimit) : 45;
          ground.follow(p, fromX, fromZ, dt, Math.max(d.side, d.reach));
          if (ground.grounded !== grounded) { grounded = ground.grounded; if (gParam) gParam = ctx.setParam(animPath, d.groundedParam, grounded); }
          if (d.footIK && !footIK && ctx.scene) { const g = ground; footIK = new FootIK(ctx.node(animPath) ?? root, { heightAt: (x, z, below) => g.heightAt(x, z, below), surfaceAt: (x, z, below) => g.surfaceAt(x, z, below), grounded: () => g.grounded }); unIK = footIK.attach(ctx.scene); }
          if (footIK) footIK.enabled = !!d.footIK;
        }
        pusher.vx = dt > 0 ? (p.x - fromX) / dt : 0; pusher.vz = dt > 0 ? (p.z - fromZ) / dt : 0;
      },
    };
  },
};

/** the jump button (a Player Controller's `jumpButton`): a round button at the bottom right, inside the safe area, sized in
 * canvas units (150 across, 70 from the right edge, 230 from the bottom); a press on it is not the stick's (data-pk-notap);
 * tuned as "jump" in the play-test's UI (assets/ui.json) */
function jumpButton(ui: HTMLElement, press: () => void): { el: HTMLDivElement; dispose(): void } {
  const el = document.createElement("div"); el.className = "pk-jump"; el.setAttribute("data-pk-notap", "");
  el.style.cssText = "position:absolute;pointer-events:auto;touch-action:none;display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(31,31,31,.55);border:3px solid rgba(255,255,255,.9);box-sizing:border-box;color:#fff;font:700 0/1 system-ui,-apple-system,sans-serif;user-select:none;-webkit-user-select:none";
  const label = document.createElement("span"); label.textContent = "JUMP"; el.append(label);
  const layout = () => {
    const s = canvasScale();
    Object.assign(el.style, { width: `${150 * s}px`, height: `${150 * s}px`, fontSize: `${34 * s}px`,
      right: `calc(${70 * s}px + max(env(safe-area-inset-right, 0px), var(--pk-safe-right, 0px)))`,
      bottom: `calc(${230 * s}px + max(env(safe-area-inset-bottom, 0px), var(--pk-safe-bottom, 0px)))` });
  };
  el.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); press(); el.animate([{ transform: "scale(0.9)" }, { transform: "scale(1)" }], { duration: 160 }); });
  ui.append(el); addEventListener("resize", layout); layout();
  screenUi.register("jump", el, { label: "Jump button", textEl: label, colorEl: label });
  return { el, dispose: () => { removeEventListener("resize", layout); screenUi.unregister("jump"); el.remove(); } };
}

// ---- Ball: a ball the player pushes about (systems/ball.ts, no physics engine): a Player Controller touching it sends it
// away at least at its own speed (× kick), it rolls, slowed by friction, off the walls (the Wall layer) and off anything
// drawn too high to roll onto, on the ground's height. Its object is placed in world space (under the scene's roots)
export interface BallDef { radius: number; friction: number; bounce: number; kick: number; maxSpeed: number; restitution: number; roll: number }
const BALL: ComponentType<BallDef> = {
  defaults: { radius: 0, friction: 0.7, bounce: 0.6, kick: 1.25, maxSpeed: 14, restitution: 0.45, roll: 1 },
  create(path, d, ctx, all) {
    const node = ctx.node(path); if (!node) return null;
    // its size: the field, else half the width of its meshes
    let radius = d.radius;
    if (!(radius > 0)) { const b = node.getHierarchyBoundingVectors(true); radius = Math.max(0.05, (b.max.x - b.min.x) / 2); }
    all.notGround.add(node);
    const ball = new Ball(node, ctx.zones, all.groundFor(ctx.scene, 0.45), { radius, friction: d.friction, bounce: d.bounce, kick: d.kick, maxSpeed: d.maxSpeed, restitution: d.restitution, roll: d.roll });
    return { type: "Ball", path, update(dt) { ball.update(dt, all.pushers); } };
  },
};

// a font of the project's (assets/fonts) for the screen UI: its face declared once, else the system's bold sans-serif
export const fontFace = (name: string, urls: Record<string, string>) => {
  if (!name || !urls[name]) return "system-ui, -apple-system, sans-serif";
  const id = `pk-font-${name}`;
  if (!document.getElementById(id)) { const st = document.createElement("style"); st.id = id; st.textContent = `@font-face{font-family:"${name}";src:url(${urls[name]})}`; document.head.append(st); }
  return `"${name}", system-ui, sans-serif`;
};

// ---- Money: the playable's wallet (one per game) and its pill at the top right, inside the safe area (the kit's money
// pill's place: 189.5 × 66.8 canvas units, 57 + 87.6 from the right edge, 102.4 from the top). The pill is the screen UI's
// own elements (Tyler, 2026-11-30: one kind of number on the screen): a Panel "Money Pill", its icon and a number Text
// following the money (UiCount: counting up over 0.3 s with a punch), made into assets/ui.json's data when it has no
// number following the money yet, so the Canvas lays them out, restyles or deletes them as any other element. A project
// whose ui.json tunes the old pill (an entry "money") keeps that one
export interface MoneyDef { start: number; hud: boolean; icon: string; font: string; bill: string;
  /** a pad's payment as the bills fly in (found 2026-12-14: one straight line of bills into the pad, stiff): `payTime` s
   *  each (empty: 0.25), `payHop` u of arc (empty: 1), `paySpins` / `payFlips` whole turns on the way, `paySpread` u
   *  each leaves off the player's chest at random, `payShrink` each shrinks into the pad as it lands */
  payTime?: number; payHop?: number; paySpins?: number; payFlips?: number; paySpread?: number; payShrink?: boolean }
/** the pill's elements as data: the Panel, its icon (the image of assets/ui named, else a green disc with a $) and its
 * number; each id the first one free ("Money Pill 2" …) */
export function moneyPill(icon: string, font: string): [string, UiEntry][] {
  const taken = new Set(Object.keys(screenUi.data.elements)), free = (b: string) => { let id = b; for (let k = 2; taken.has(id); k++) id = `${b} ${k}`; taken.add(id); return id; };
  const pill = free("Money Pill"), ic = free("Money Icon"), num = free("Money Text");
  const out: [string, UiEntry][] = [
    [pill, { make: { kind: "panel", box: [189.5, 66.8], fill: "rgba(31,31,31,.753)", radius: 33.4 }, place: { ax: 1, ay: 0, dx: -144.6, dy: 102.4 }, pill: true }],
    icon ? [ic, { make: { kind: "image", image: icon, size: 50 }, parent: pill, place: { ax: 0, ay: 0.5, dx: 33 } }]
      : [ic, { make: { kind: "panel", box: [50, 50], fill: "#5bcc2a", radius: 25 }, parent: pill, place: { ax: 0, ay: 0.5, dx: 33 } }],
  ];
  if (!icon) out.push([free("Money $"), { make: { kind: "text", text: "$", size: 36, ...(font ? { font } : {}) }, parent: ic, place: { ax: 0.5, ay: 0.5 } }]);
  out.push([num, { make: { kind: "text", text: "0", size: 42, ...(font ? { font } : {}), count: { to: "money", time: 0.3, punch: true } }, parent: pill, place: { ax: 0, ay: 0.5, dx: 124 } }]);
  return out;
}
/** a number on the screen already follows the money (the pill made before, or the director's own) */
/** the Money component's pill on the screen UI (its root panels, marked `pill`) */
export const pillIds = () => Object.entries(screenUi.data.elements).filter(([, e]) => e.pill).map(([id]) => id);
export const moneyShown = () => Object.values(screenUi.data.elements).some((e) => e.make?.kind === "text" && e.make.count?.to === "money");
export class Wallet {
  value: number;
  private el: HTMLDivElement | null = null; private num: HTMLSpanElement | null = null;
  private shown: number; private from = 0; private t = 1;
  /** called after each change (the When → Do list's money conditions) */
  onChange: ((value: number) => void) | null = null;
  /** `icon` / `font`: names in assets/ui and assets/fonts (the screen UI's data names them); `iconUrl` / `face` for the old pill */
  constructor(start: number, hud: { parent: HTMLElement; icon: string; font: string; iconUrl: string; face: string } | null) {
    this.value = this.shown = start;
    // Show the pill off: the pill the data holds (saved with the project) hidden
    if (!hud) { for (const id of pillIds()) screenUi.show(id, false); return; }
    const d = screenUi.data.elements;
    if (!(d.money && !d.money.make)) {
      // made once: none yet, and no number of the director's own following the money
      if (!pillIds().length && !moneyShown()) for (const [id, e] of moneyPill(hud.icon, hud.font)) { d[id] = e; screenUi.make(id); }
      for (const [id, e] of Object.entries(d)) if (e.make?.kind === "text" && e.make.count?.to === "money") screenUi.setCount(id, start);
      screenUi.applyAll();
      return;
    }
    // the old pill, its place tuned by the entry "money"
    const el = this.el = document.createElement("div"); el.className = "pk-money";
    el.style.cssText = `position:absolute;pointer-events:none;display:flex;align-items:center;background:rgba(31,31,31,.753);border-radius:999px;color:#fff;font-family:${hud.face};font-weight:700;box-sizing:border-box`;
    const icon = hud.iconUrl ? Object.assign(new Image(), { src: hud.iconUrl }) : Object.assign(document.createElement("span"), { textContent: "$" });
    (icon as HTMLElement).className = "icon";
    if (!hud.iconUrl) (icon as HTMLElement).style.cssText = "display:flex;align-items:center;justify-content:center;border-radius:50%;background:#5bcc2a;color:#fff";
    this.num = document.createElement("span"); this.num.className = "num"; this.num.style.cssText = "display:inline-block;text-align:center"; this.num.textContent = String(start);
    el.append(icon, this.num); hud.parent.append(el);
    addEventListener("resize", () => this.layout()); this.layout();
    screenUi.register("money", el, { label: "Money pill", colorEl: this.num });
  }
  private layout() {
    const el = this.el; if (!el) return;
    const s = canvasScale(), cx = (57 + 87.6) * s, cy = 102.4 * s, icon = el.querySelector(".icon") as HTMLElement;
    Object.assign(el.style, { width: `${189.5 * s}px`, height: `${66.8 * s}px`, paddingLeft: `${8 * s}px`, gap: `${6 * s}px`,
      right: `calc(${cx - (189.5 * s) / 2}px + max(env(safe-area-inset-right, 0px), var(--pk-safe-right, 0px)))`,
      top: `calc(${cy - (66.8 * s) / 2}px + max(env(safe-area-inset-top, 0px), var(--pk-safe-top, 0px)))` });
    Object.assign(icon.style, { width: `${50 * s}px`, height: `${50 * s}px`, fontSize: `${36 * s}px` });
    Object.assign(this.num!.style, { width: `${120 * s}px`, fontSize: `${42 * s}px` });
  }
  /** money added (or taken, a negative amount): never below 0 */
  add(n: number) { this.set(this.value + n); }
  set(v: number) {
    v = Math.max(0, Math.round(v)); if (v === this.value) return;
    this.from = this.shown; this.value = v; this.t = 0;
    this.num?.animate([{ transform: "scale(1.1)" }, { transform: "scale(1)" }], { duration: 120 });
    this.onChange?.(v);
  }
  update(dt: number) {
    if (this.t >= 1 || !this.num) return;
    this.t = Math.min(1, this.t + dt / 0.3);
    this.shown = Math.round(this.from + (this.value - this.from) * this.t);
    this.num.textContent = String(this.shown);
  }
  /** the old pill hidden (under an end card); the screen UI's elements hide there by themselves */
  hide(on: boolean) { if (this.el) this.el.style.display = on ? "none" : "flex"; }
}
const MONEY: ComponentType<MoneyDef> = {
  defaults: { start: 0, hud: true, icon: "", font: "", bill: "" },
  create(path, d, ctx, all) {
    if (all.money) { console.warn(`[components] ${path}: a second Money (the first one counts)`); return null; }
    if (d.bill) all.billTemplate = ctx.node(d.bill) ?? null; // pads show their payment as these flying in
    all.payLook = { time: d.payTime || 0.25, hop: d.payHop ?? 1, spread: d.paySpread ?? 0, look: d.paySpins || d.payFlips || d.payShrink ? { spins: d.paySpins, flips: d.payFlips, ease: true, shrink: d.payShrink } : undefined };
    if (all.billTemplate) all.billTemplate.setEnabled(false);
    const w = all.money = new Wallet(d.start, d.hud ? { parent: ctx.ui, icon: ctx.uiUrls[d.icon] ? d.icon : "", font: ctx.fontUrls[d.font] ? d.font : "", iconUrl: ctx.uiUrls[d.icon] ?? "", face: fontFace(d.font, ctx.fontUrls) } : null);
    return { type: "Money", path, update: (dt) => w.update(dt) };
  },
};

// ---- Unlock Pad: the object is the pad; while the player (a Player Controller's object) stands within its radius,
// the wallet pays its price over `unlockTime` s; paid, the objects it opens turn on (off until then), the pad hides,
// and the win card shows when it is the last thing to buy. Its price shows above it, counting down
// `look` "object": the object itself is the pad, as Unity's prefab draws it (its Canvas's Sprite Renderers); a Text under
// it (named Price, else the first) shows the price counting down, as Unity's pad script writes it; without one the
// price floats above it
// `look` "plate": Bulldozer Master 001's pad drawn on the ground under it (`size` u, filling with `color` as it is paid),
// its `icon` (an image of assets/ui) floating over it with the price under it; `pop`: it pops up when it turns on (a
// When → Do list showing it for the next step)
// `look` "sprite": 009's pad, its UI sprites flat on the ground (Node_Fill, Node_Outline, the icon, ICN_Money and the
// price in `font`: ui/padsprite.ts), without those sprites the drawn plate
// `appearClip` / `paidClip`: clips of its model played once as it shows and when it is paid (009's Node_Appear 1 /
// Node_Disappear 1 on its Canvas), in place of the pop; paid, it hides once its clip is over
export interface UnlockPadDef { price: number; radius: number; unlockTime: number; opens: string[]; hideWhenPaid: boolean; winWhenPaid: boolean; showPrice: boolean; look: string; size: number; color: string; icon: string; font: string; pop: boolean; sound: string; paidSound: string; paidFx: string; appearClip: string; paidClip: string }
const PAD: ComponentType<UnlockPadDef> = {
  defaults: { price: 10, radius: 1.5, unlockTime: 1, opens: [], hideWhenPaid: true, winWhenPaid: false, showPrice: true, look: "object", size: 2.4, color: "#5bcc2a", icon: "", font: "", pop: true, sound: "", paidSound: "", paidFx: "", appearClip: "", paidClip: "" },
  create(path, d, ctx, all) {
    const node = ctx.node(path); if (!node) return null;
    const opens = d.opens.map((p) => ctx.node(p)).filter((n): n is TransformNode => !!n);
    for (const n of opens) n.setEnabled(false);
    let paid = 0, carry = 0, done = false, pulse = 0, popT = 1, wasOn = node.isEnabled();
    const u = ctx.uiUrls, spriteLook = d.look === "sprite" && !!u.Node_Outline && !!u.Node_Fill, base = node.scaling.clone(), plateLook = d.look === "plate" || (d.look === "sprite" && !spriteLook);
    node.computeWorldMatrix(true); const sc = node.absoluteScaling, sy = Math.max(1e-3, sc.y), sx = Math.max(1e-3, sc.x);
    const plate = plateLook ? new PadPlate(ctx.scene, `${path}:plate`, node, d.size, d.color || "#5bcc2a") : null;
    // (009's pad: its sprites on its Canvas, so the Canvas's clips scale them; the Canvas's own turn taken back)
    const canvas = node.getChildren((x) => x instanceof TransformNode && x.name === "Canvas", true)[0] as TransformNode | undefined;
    let spriteParent = node;
    if (spriteLook && canvas && (d.appearClip || d.paidClip)) { spriteParent = new TransformNode(`${path}:onCanvas`, ctx.scene); spriteParent.parent = canvas; const q = canvas.rotationQuaternion ?? Quaternion.FromEulerAngles(canvas.rotation.x, canvas.rotation.y, canvas.rotation.z); spriteParent.rotationQuaternion = Quaternion.Inverse(q); spriteParent.position.set(0, 0, 0); }
    const sprite = spriteLook ? new PadSprite(ctx.scene, `${path}:sprite`, spriteParent, d.size, d.color || "#5bcc2a", { outline: u.Node_Outline, fill: u.Node_Fill, money: u.ICN_Money, icon: d.icon ? u[d.icon] : undefined }, d.price, d.font || undefined) : null;
    // the icon over a plate, facing the camera
    if (plateLook && d.icon && ctx.uiUrls[d.icon]) {
      const tex = new Texture(ctx.uiUrls[d.icon], ctx.scene, true, true);
      const ic = CreatePlane(`${path}:icon`, { size: 1.1 }, ctx.scene); ic.parent = node; ic.scaling.set(1 / sx, 1 / sy, 1 / Math.max(1e-3, sc.z)); ic.position.y = 2.05 / sy;
      ic.material = unlitSprite(`${path}:icon`, ctx.scene, tex); ic.billboardMode = Mesh.BILLBOARDMODE_ALL; ic.isPickable = false;
    }
    // the price: the pad's own Text (Unity's way), else world text above the pad (under its icon on a plate), facing the camera
    const own = d.showPrice && !sprite && !plateLook ? (ctx.texts?.(path) ?? []) : [];
    const ownText = own.find((t) => /price/i.test(t.slice(t.lastIndexOf("/") + 1))) ?? own[0];
    if (ownText) ctx.setText?.(ownText, String(d.price));
    let text: TextPlane | null = null;
    if (d.showPrice && !sprite && !ownText) {
      const holder = new TransformNode(`${path}:price`, ctx.scene); holder.parent = node; holder.position.y = (plateLook ? (d.icon ? 0.95 : 0.9) : 1.4) / sy; holder.scaling.setAll(0.02 / sx);
      text = new TextPlane(ctx.scene, `${path}:price`, holder, 120, 48, { em: 40, align: "center", color: "#fff", font: "system-ui" });
      text.mesh.billboardMode = Mesh.BILLBOARDMODE_ALL; text.set(String(d.price));
    }
    const at = new Vector3();
    let hideT = -1;
    if (d.appearClip && node.isEnabled()) ctx.act.clip(path, d.appearClip, false);
    return {
      type: "UnlockPad", path,
      get paid() { return done; },
      /** what is left to pay */
      get left() { return d.price - paid; },
      update(dt) {
        const on = node.isEnabled();
        // (a paid pad another pad turns on again, two pads opening it, stays gone, as a bought Unity unlocker; found 2026-12-11)
        if (on && done && d.hideWhenPaid && hideT < 0) { node.setEnabled(false); wasOn = false; return; }
        if (on && !wasOn) { if (d.appearClip) ctx.act.clip(path, d.appearClip, false); else if (d.pop) popT = 0; } // shown: its clip, else it pops up
        wasOn = on;
        if (hideT >= 0 && (hideT -= dt) < 0) node.setEnabled(false);
        if (done || !on) return;
        const p = all.player, w = all.money;
        if (popT < 1 || pulse > 0) {
          popT = Math.min(1, popT + dt / 0.35); pulse = Math.max(0, pulse - dt * 4);
          const k = popT < 1 ? popT * (1 + 0.25 * Math.sin(popT * Math.PI)) : 1;
          node.scaling.copyFrom(base).scaleInPlace(Math.max(0.001, k) * (1 + 0.08 * Math.sin(pulse * Math.PI)));
        }
        if (!p || !w || w.value <= 0) return;
        node.getAbsolutePosition().subtractToRef(p.getAbsolutePosition(), at);
        if (Math.hypot(at.x, at.z) > d.radius) { carry = 0; return; }
        carry += (d.price / Math.max(0.05, d.unlockTime)) * dt;
        const n = Math.min(Math.floor(carry), d.price - paid, w.value);
        if (n <= 0) return;
        carry -= n; paid += n; w.add(-n); pulse = 1;
        if (all.billTemplate) {
          const L = all.payLook, sp = L.spread, from = p.getAbsolutePosition().add(new Vector3((Math.random() - 0.5) * sp, 1.2 + (Math.random() - 0.5) * sp * 0.5, (Math.random() - 0.5) * sp));
          all.flyCopy(all.billTemplate, from, () => node.getAbsolutePosition(), L.time, L.hop, undefined, false, L.look);
        }
        text?.set(String(d.price - paid)); if (ownText) ctx.setText?.(ownText, String(d.price - paid)); plate?.draw(paid / d.price); sprite?.draw(paid / d.price); sprite?.price(d.price - paid);
        if (d.sound) all.sound(d.sound, node.getAbsolutePosition());
        all.emit("paying", path); // (each pay into it: Lumber Chopper's Light vibrate with its Pay sound, the Haptics component)
        if (paid < d.price) return;
        done = true;
        for (const o of opens) o.setEnabled(true);
        if (d.paidFx) ctx.act.fire(d.paidFx, node.getAbsolutePosition().clone()); if (d.paidSound) ctx.act.sound(d.paidSound, node.getAbsolutePosition());
        if (d.paidClip) { ctx.act.clip(path, d.paidClip, false); if (d.hideWhenPaid) hideT = 0.36; } // (009's Node_Disappear: 0.333 s)
        else if (d.hideWhenPaid) node.setEnabled(false);
        all.emit("padPaid", path);
        if (d.winWhenPaid) setTimeout(() => all.endCard("win"), 500);
      },
    } as Component & { readonly paid: boolean };
  },
};

// ---- End Card: the win and fail cards (the kit's EndCard, Bulldozer Master 001's keys): a title (an image, or text),
// the app's icon, a button with its label; the button (and the icon) opens the store. One per game; shown by a pad's
// "win when paid", the idle timer's fail, the When → Do list, the code (`s.components.endCard("win")`) or Jump
export interface EndCardDef { title: string; titleImage: string; failTitle: string; icon: string; button: string; buttonLabel: string; failButtonLabel: string; dim: number; font: string; iosUrl: string; androidUrl: string }
/** a plain button plate when the project has no image for it: a rounded, shaded rectangle (drawn, not an asset) */
const plate = (top: string, bottom: string) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="452" height="168" viewBox="0 0 452 168"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect x="4" y="4" width="444" height="160" rx="36" fill="url(#g)" stroke="#fff" stroke-opacity=".85" stroke-width="6"/></svg>`);
const NOTHING = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
/** the End Card component's card for a win or a fail (the game's, and the edit mode's preview: the same card) */
export function endCardSpec(d: EndCardDef, kind: "win" | "fail", uiUrls: Record<string, string>, fontUrls: Record<string, string>): CardSpec {
  const win = kind === "win", font = fontFace(d.font, fontUrls);
  // a word left empty: the card's own (an empty title, an empty button)
  const titleText = win ? d.title || "YOU WIN" : d.failTitle || "GAME OVER", img = win ? uiUrls[d.titleImage] : undefined;
  // The layout (Tyler, 2026-12-02, Pizza Ready's end card): portrait one column, the title over the icon over the button;
  // landscape the icon large on the left, the title over the button on the right. Without an icon, the column in both.
  // The screen UI switches between them by the screen's shape, live as the phone turns; the Canvas Scaler's Expand keeps
  // all of it on any shape (a tablet, a fold, a long phone)
  const icon = !!uiUrls[d.icon];
  return {
    dim: d.dim,
    title: img ? { src: img, x: 0, y: 320, w: 520, h: 360 } : { text: titleText, css: `color:#fff;font-weight:800;-webkit-text-stroke:6px #0006;paint-order:stroke;font-family:${font}`, size: 120, x: 0, y: 330, w: 0, h: 0 },
    icon: { src: uiUrls[d.icon] ?? NOTHING, x: 0, y: -91, w: icon ? 362 : 1, h: icon ? 362 : 1 },
    cta: { src: uiUrls[d.button] ?? (win ? plate("#7be04a", "#3c9a1c") : plate("#ff5a6e", "#c41c34")), label: win ? d.buttonLabel || "PLAY NOW" : d.failButtonLabel || "RETRY", size: 76, css: `color:#fff;font-weight:800;font-family:${font};-webkit-text-stroke:4px #0005;paint-order:stroke`, x: 0, y: -407, w: 460, h: 170.4 },
    ...(icon ? { landscape: {
      title: img ? { x: 334, y: 126, w: 412, h: 285 } : { x: 334, y: 110, w: 0, h: 0, size: 90 },
      icon: { x: -316, y: -6, w: 448, h: 448 },
      cta: { x: 334, y: -129, w: 298, h: 110.4 },
    } } : {}),
    clickable: uiUrls[d.icon] ? ["icon"] : [],
    onCta: () => install({ ios: d.iosUrl, android: d.androidUrl }), uiId: kind,
  };
}
const END: ComponentType<EndCardDef> = {
  defaults: { title: "", titleImage: "", failTitle: "GAME OVER", icon: "", button: "", buttonLabel: "PLAY NOW", failButtonLabel: "RETRY", dim: 0.6, font: "", iosUrl: "", androidUrl: "" },
  create(path, d, ctx, all) {
    const font = fontFace(d.font, ctx.fontUrls), card = new EndCard(ctx.ui, font.split(",")[0].replace(/"/g, ""));
    // its store links are the screen UI's too (a Button whose click opens the store)
    if (d.iosUrl || d.androidUrl) screenUi.store = { ios: d.iosUrl, android: d.androidUrl };
    all.endCardHook = (kind) => {
      if (card.shown) return;
      const win = kind === "win";
      Joystick.current?.setLocked(true); all.money?.hide(true); all.ended = kind;
      track("gameEnd", kind); all.emit(win ? "win" : "fail", path);
      card.show(endCardSpec(d, kind, ctx.uiUrls, ctx.fontUrls));
    };
    if (import.meta.env.DEV && ctx.stages) { ctx.stages.add("Win card", () => { all.endCard("win"); }); ctx.stages.add("Fail card", () => { all.endCard("fail"); }); }
    return { type: "EndCard", path };
  },
};

// ---- Idle Timer: no touch for `seconds` s (not while a camera move locks the stick) → the fail card; stopped once
// the game has ended
export interface IdleTimerDef { seconds: number }
// ---- Tween (DOTween's loops on an object, as a playable needs them): it spins, bobs, pulses, sways or moves to an offset
// and back, round its place at the start, one round each `period` s; `play` off pauses it (When → Do "set Tween.play")
export interface TweenDef {
  /** spin: round its axis (`amount` turns a round, −1 the other way); bob: up `amount` u and down; pulse: its size up by
   * `amount` (0.1: 10 %) and back; sway: rocked `amount`° each way round its axis; move: to `offset` and back */
  motion: "spin" | "bob" | "pulse" | "sway" | "move";
  axis: "x" | "y" | "z"; amount: number; period: number;
  offsetX: number; offsetY: number; offsetZ: number;
  /** smooth (eased at both ends), linear (a steady speed; spin is always) or curve (`curve` over one round) */
  ease: "smooth" | "linear" | "curve";
  /** Unity's AnimationCurve over one round (time 0 … 1): spin the share of a round turned, the others the share of
   * `amount` (or of the Move offset) at that point of the round */
  curve: Curve;
  /** s before it starts; `random`: each copy starts at its own point of the round (coins not in step) */
  delay: number; random: boolean;
  play: boolean;
}
// ---- Trail Renderer (Unity's): a ribbon behind this object as it moves (fx/trail.ts), facing the camera, fading over
// `time` seconds; on a ball, a thrown item, a flying coin, the player's dash
const TRAIL: ComponentType<TrailDef> = {
  defaults: TRAIL_DEFAULTS,
  create(path, d, ctx) {
    const n = ctx.node(path); if (!n) return null;
    const t = new Trail(ctx.scene, n, d, path);
    return { type: "TrailRenderer", path, update: (dt) => t.update(dt), dispose: () => t.dispose() };
  },
};
// ---- Line Renderer (Unity's): a line through objects (a rope, a guide path, an aim line) or through points of its own
// (fx/line.ts), facing the camera or lying flat, dashed and flowing if asked
const LINE: ComponentType<LineDef> = {
  defaults: LINE_DEFAULTS,
  create(path, d, ctx) {
    const n = ctx.node(path); if (!n) return null;
    const l = new Line(ctx.scene, n, d, (q) => ctx.node(q) ?? null, path);
    return { type: "LineRenderer", path, update: (dt) => { l.style(); l.update(dt); }, dispose: () => l.dispose() };
  },
};
// ---- Rigidbody (Unity's, without an engine: systems/body.ts): a crate, a barrel, a box on a box the player pushes about;
// the bodies of a scene stepped together once a frame. Each also pushes a Ball (a pusher of its own)
const BODY: ComponentType<BodyDef> = {
  defaults: BODY_DEFAULTS,
  create(path, d, ctx, all) {
    const node = ctx.node(path); if (!node) return null;
    all.notGround.add(node); // (the player walks into it, and pushes it, rather than climbing it)
    if (!all.bodies) { all.bodies = new BodyWorld(ctx.zones, all.groundFor(ctx.scene, 0.45)); all.bodies.onBreak = (b) => all.emit("jointBreak", b.path); }
    const b = all.bodies.add(node, d, path, (q) => ctx.node(q) ?? null);
    all.pushers.push(b.pusher);
    return {
      type: "Rigidbody", path,
      update(dt) { b.d = d; all.bodies!.tick(ctx.scene.getFrameId(), dt, all.pushers); },
      dispose() { all.bodies?.remove(b); const i = all.pushers.indexOf(b.pusher); if (i >= 0) all.pushers.splice(i, 1); },
    };
  },
};
// ---- Patrol (Unity's NavMesh Agent sent from waypoint to waypoint): A → B → C → D round the walls and the drawn meshes in
// its way (the Nav Grid, the scene's Navigation settings), its way found again when the point it walks to moves (or
// twice a second, a wall turned on or off), Loop back to the first or Ping-pong / Stop at the last; Unity's Speed,
// Angular Speed, Acceleration and Stopping Distance
export interface PatrolDef {
  points: string[]; loop: boolean; atEnd: string; speed: number; angularSpeed: number; acceleration: number;
  stoppingDistance: number; wait: number; radius: number; avoid: boolean; play: boolean; walkParam: string;
}
export const PATROL_DEFAULTS: PatrolDef = { points: [], loop: false, atEnd: "pingpong", speed: 3.5, angularSpeed: 120, acceleration: 8, stoppingDistance: 0.1, wait: 0, radius: 0, avoid: true, play: true, walkParam: "" };
const PATROL: ComponentType<PatrolDef> = {
  defaults: PATROL_DEFAULTS,
  create(path, d, ctx, all) {
    const node = ctx.node(path); if (!node) return null;
    // (its walking, turning and Animator parameter: systems/walker.ts, the Helper's too)
    const w = new Walker(node, (name, v) => ctx.setParam(path, name, v));
    let i = 0, dir = 1, planned: Vector3 | null = null, again = 0, waitT = 0, done = false;
    const pts = () => d.points.map((q) => ctx.node(q)).filter((n): n is TransformNode => !!n);
    const walk = (on: boolean) => w.animate(on, d.walkParam);
    const next = (n: number) => {
      if (d.loop) { i = (i + 1) % n; return; }
      if (d.atEnd === "stop") { if (i >= n - 1) done = true; else i++; return; }
      if (n < 2) return;
      if (i + dir < 0 || i + dir >= n) dir = -dir;
      i += dir;
    };
    return {
      type: "Patrol", path,
      get index() { return i; }, get route() { return w.route; }, get done() { return done; },
      update(dt: number) {
        const list = pts();
        if (all.ended || !node.isEnabled() || !d.play || done || !list.length) { walk(false); w.v = 0; return; }
        if (i >= list.length) i = list.length - 1;
        const goal = list[i].getAbsolutePosition();
        // its way: found again when the point has moved off where it was planned to, and twice a second
        again -= dt;
        if (!planned || Math.hypot(goal.x - planned.x, goal.z - planned.z) > 0.25 || again <= 0) {
          const r = d.radius > 0 ? d.radius : navSettings(ctx.nav).radius;
          w.route = d.avoid ? all.navGrid(ctx.zones, ctx.scene, ctx.nav).path(w.here(), goal, r) ?? [goal.clone()] : [goal.clone()];
          planned = goal.clone(); again = 0.5;
        }
        if (waitT > 0) { waitT -= dt; walk(false); w.v = 0; return; }
        const p = w.here(), stop = Math.max(0.02, d.stoppingDistance);
        // reached: the point within its stopping distance, or the end of its way (a point inside a block: beside it)
        if (Math.hypot(goal.x - p.x, goal.z - p.z) <= stop || !w.route.length) { next(list.length); planned = null; waitT = d.wait; walk(false); if (d.wait > 0) w.v = 0; return; }
        // turned toward its way at Angular Speed (Unity's), moving at Speed reached by Acceleration
        w.step(dt, { speed: d.speed, angularSpeed: d.angularSpeed, acceleration: d.acceleration });
        walk(true);
      },
    };
  },
};
// ---- Audio Listener (Unity's): where a 3D Audio Source is heard from (fx/audiosource.ts); none: the Main Camera
// ---- LOD Group (Unity's, scene/lod.ts): one level of the object drawn at a time, by its height on the game's screen
const LODGROUP: ComponentType<LodDef> = {
  defaults: LOD_DEFAULTS,
  create(path, d, ctx) {
    const n = ctx.node(path); if (!n) return null;
    // (each level's object active as the game started it: its layout's Active, before the LOD Group turns it on or off)
    const startOn = new Map([d.lod0, d.lod1, d.lod2].filter(Boolean).map((q) => [q, ctx.node(q)?.isEnabled(false) ?? true] as const));
    const lod = new Lod(n, d, (q) => ctx.node(q) ?? null, (q) => startOn.get(q) ?? true);
    return { type: "LODGroup", path, update() { lod.d = d; lod.update(ctx.scene.activeCamera); }, dispose() { lod.release(); },
      /** the level drawn now (-1: Culled) and its height on the screen (the checks read them) */
      get level() { return lod.level; }, get height() { return lod.height; } } as Component & { level: number; height: number };
  },
};
// ---- Constraints (Unity's Position, Rotation, Scale, Parent, Aim and Look At Constraint, systems/constraints.ts): the
// object put where its sources say each frame after the animations (a sword on a hand bone, a head turned to the player)
const constraint = (kind: ConstraintKind, type: string): ComponentType<ConstraintDef> => ({
  defaults: CONSTRAINT_DEFAULTS,
  create(path, d, ctx) {
    const n = ctx.node(path); if (!n) return null;
    const c = new Constraint(kind, n, d, (q) => ctx.node(q));
    const obs = ctx.scene.onAfterAnimationsObservable.add(() => c.apply());
    return { type, path, update() { c.d = d; }, dispose() { ctx.scene.onAfterAnimationsObservable.remove(obs); c.release(); } };
  },
});
const CONSTRAINTS = { PositionConstraint: constraint("position", "PositionConstraint"), RotationConstraint: constraint("rotation", "RotationConstraint"),
  ScaleConstraint: constraint("scale", "ScaleConstraint"), ParentConstraint: constraint("parent", "ParentConstraint"),
  AimConstraint: constraint("aim", "AimConstraint"), LookAtConstraint: constraint("lookat", "LookAtConstraint") };
// ---- Sorting Group (Unity's): the World puts the sprites and texts under it in order as one (scene/world.ts spriteSort);
// nothing of its own while playing
export interface SortingGroupDef { sortingLayer: string; order: number }
const SORTGROUP: ComponentType<SortingGroupDef> = {
  defaults: { sortingLayer: "Default", order: 0 },
  create(path) { return { type: "SortingGroup", path, update() {}, dispose() {} }; },
};
// ---- Cinemachine Camera and Brain (Unity's, systems/vcam.ts): each a shot of the game camera; the live one the highest
// Priority of those on, a change blended (the Brain's Default Blend); the game camera's aim reads it (scene/start.ts)
const VCAM: ComponentType<VirtualCameraDef> = {
  defaults: VCAM_DEFAULTS,
  create(path, d, ctx, all) {
    const n = ctx.node(path); if (!n) return null;
    const c = new VirtualCamera(path, n, d, (q) => ctx.node(q));
    all.cine.add(c);
    return { type: "CinemachineCamera", path, update() {}, dispose() { all.cine.remove(c); } };
  },
};
const BRAIN: ComponentType<BrainDef> = {
  defaults: BRAIN_DEFAULTS,
  create(path, d, _ctx, all) {
    all.cine.def = d; // (read live: its blend as it is when a change happens)
    return { type: "CinemachineBrain", path, update() {} };
  },
};
const LISTENER: ComponentType<Record<string, never>> = {
  defaults: {},
  create(path, _d, ctx, all) {
    const n = ctx.node(path); if (!n) return null;
    all.listener = n;
    return { type: "AudioListener", path, update() {}, dispose() { if (all.listener === n) all.listener = null; } };
  },
};
// ---- Light (Unity's Point and Spot lights, scene/lights.ts): lit on the toon materials, each object by its eight nearest
// and brightest; a Spot's shadows (Shadow Type, Strength)
const LIGHT: ComponentType<LightDef> = {
  defaults: LIGHT_DEFAULTS,
  create(path, d, ctx) {
    const n = ctx.node(path); if (!n) return null;
    const l = addLight(n, d);
    return { type: "Light", path, update() { l.set(d); }, dispose: () => l.remove() };
  },
};
// ---- Camera (Unity's: a second camera into a Render Texture or a part of the screen): drawn by the scene's Render
// Textures (scene/rendertex.ts), in the edit mode too; nothing to do here
const CAMERA: ComponentType<CameraDef> = { defaults: CAMERA_DEFAULTS, create: () => null };
// ---- Light Probe Group (Unity's): its probes' places, a grid of Count X × Y × Z over Size around the object (Unity's
// default: 8 probes on a 1 u cube). Baked by Generate Lighting (editor/lightbake.ts) into the scene's lighting data; the game
// reads the baked values (scene/lightmap.ts), not this component
export interface LightProbeGroupDef { sizeX: number; sizeY: number; sizeZ: number; countX: number; countY: number; countZ: number }
export const LIGHT_PROBE_GROUP_DEFAULTS: LightProbeGroupDef = { sizeX: 1, sizeY: 1, sizeZ: 1, countX: 2, countY: 2, countZ: 2 };
const PROBE_GROUP: ComponentType<LightProbeGroupDef> = { defaults: LIGHT_PROBE_GROUP_DEFAULTS, create: () => null };
/** a Light Probe Group's probes in the world (its object's place, turn and size) */
export function probeGroupPoints(node: TransformNode | undefined, def: Partial<LightProbeGroupDef> | Record<string, unknown>): Vector3[] {
  if (!node) return [];
  const d = { ...LIGHT_PROBE_GROUP_DEFAULTS, ...(def as Partial<LightProbeGroupDef>) }, m = node.computeWorldMatrix(true), out: Vector3[] = [];
  const n = (v: number) => Math.max(1, Math.min(32, Math.round(v))), at = (i: number, c: number, s: number) => (c === 1 ? 0 : (i / (c - 1) - 0.5) * s);
  const cx = n(d.countX), cy = n(d.countY), cz = n(d.countZ);
  for (let z = 0; z < cz; z++) for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++) out.push(Vector3.TransformCoordinates(new Vector3(at(x, cx, d.sizeX), at(y, cy, d.sizeY), at(z, cz, d.sizeZ)), m));
  return out;
}
// ---- Reflection Probe (Unity's): drawn by the scene's Reflection Probes (scene/reflprobe.ts), in the edit mode too
const PROBE: ComponentType<ReflectionProbeDef> = { defaults: REFLECTION_PROBE_DEFAULTS, create: () => null };
/** a Tween's curve until one is drawn: up and back down over the round, eased at both ends (Unity's Ease In Out twice) */
export const TWEEN_CURVE: Curve = [[0, 0, 0, 0], [0.5, 1, 0, 0], [1, 0, 0, 0]];
const TWEEN: ComponentType<TweenDef> = {
  defaults: { motion: "spin", axis: "y", amount: 1, period: 2, offsetX: 0, offsetY: 1, offsetZ: 0, ease: "smooth", curve: TWEEN_CURVE, delay: 0, random: false, play: true },
  create(path, d, ctx) {
    const n = ctx.node(path); if (!n) return null;
    // its place, turn and size as laid out: the loop is counted from them
    const p0 = n.position.clone(), s0 = n.scaling.clone(), q0 = (n.rotationQuaternion ?? Quaternion.FromEulerVector(n.rotation)).clone();
    let t = d.random ? Math.random() * Math.max(0.1, d.period) : 0;
    // reused every frame (2026-11-30 (review): a Vector3 and two Quaternions a frame per tweened object)
    const AXES = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) }, turn = new Quaternion();
    const ax = () => (d.axis === "x" ? AXES.x : d.axis === "z" ? AXES.z : AXES.y);
    const rotate = (angle: number) => { Quaternion.RotationAxisToRef(ax(), angle, turn); n.rotationQuaternion ??= new Quaternion(); q0.multiplyToRef(turn, n.rotationQuaternion); };
    return {
      type: "Tween", path,
      update(dt) {
        if (!d.play) return;
        t += dt; const run = t - Math.max(0, d.delay); if (run < 0) return;
        const per = Math.max(0.05, d.period), f = (run / per) % 1;
        // 0 → 1 → 0 over a round: eased (a cosine), at a steady speed (a triangle), or as its curve says
        const curved = d.ease === "curve" && Array.isArray(d.curve) && d.curve.length > 0, k = curved ? curveAt(d.curve, f) : 0;
        const wave = curved ? k : d.ease === "linear" ? 1 - Math.abs(2 * f - 1) : (1 - Math.cos(2 * Math.PI * f)) / 2;
        switch (d.motion) {
          case "spin": rotate(2 * Math.PI * (curved ? k : f) * (d.amount < 0 ? -1 : 1)); break;
          case "sway": rotate((d.amount * Math.PI / 180) * (curved ? k : d.ease === "linear" ? 2 * wave - 1 : Math.sin(2 * Math.PI * f))); break;
          case "bob": { const a = ax(), k = d.amount * wave; n.position.set(p0.x + a.x * k, p0.y + a.y * k, p0.z + a.z * k); break; }
          case "pulse": n.scaling.copyFrom(s0).scaleInPlace(1 + d.amount * wave); break;
          case "move": n.position.set(p0.x + d.offsetX * wave, p0.y + d.offsetY * wave, p0.z + d.offsetZ * wave); break;
        }
      },
    };
  },
};

const IDLE: ComponentType<IdleTimerDef> = {
  defaults: { seconds: 15 },
  create(path, d, ctx, all) {
    const t = new IdleTimer(Math.max(1, d.seconds), () => ctx.cameraBusy(), () => { if (!all.ended) all.endCard("fail"); });
    // a finger held still on the stick (or a scripted push) sends no event, yet the player is playing
    return { type: "IdleTimer", path, update: (dt) => { if (all.ended) { t.stop(); return; } if (Joystick.current?.moving) t.poke(); t.update(dt); }, dispose: () => t.stop() };
  },
};

// ---- Stack: the items the player carries at `offset` (local to the object, behind it), up to `capacity`: `columns` ×
// `rows` a layer (`gap` apart; 1 × 1 a column), layers `spacing` high; `kinds` the item kinds it takes (empty: any);
// `max` a "MAX" over it while it is full. One per game: the Item Sources and Mineables fill it, the Counters and Sell
// Points empty it
// `heights`: a layer's height by the kinds in it ("meat 0.24, gem 0.65": 009's thin meat on its tall ore), else `spacing`
// `sound`: an Audio Source's object played as each item lands on it (009's item-stack, a step higher each: its pitch step)
// `topKinds` (with commas) pile on top of the rest, `topCapacity` of them at most (009's meat: 80 on the ore's 30)
export interface StackDef {
  capacity: number; offsetX: number; offsetY: number; offsetZ: number; spacing: number; heights?: string; kinds: string; columns: number; rows: number; gap: number; max: boolean; sound?: string; topKinds?: string; topCapacity?: number;
  /** Unity's slots (a PlayerInventory's): item i sits on the i-th of these objects, at its origin and turned as it is
   * (a slot following a hand: a Parent Constraint on it); the items past them pile on as before */
  slots?: string[];
  /** the object whose Animator takes the parameters below (empty: this object) */
  animator?: string;
  /** Animator parameters: on while it holds one item or more (`carryParam`), two or more (`carry2Param`); an item's own
   * Animator parameter on while it is held (`itemParam`) */
  carryParam?: string; carry2Param?: string; itemParam?: string;
  /** Carried as (found 2026-12-11: a mess picked up shows as a bag): "kind=object" pairs, with commas; an item of that
   *  kind picked up from the ground turns into a copy of that object (hidden from the start) as it flies onto the Stack */
  carriedAs?: string;
  /** Top pile offset (found 2026-12-14: rubbish carried out in front on the forearms, a pet held against the chest): the
   *  top pile (`topKinds`) moved this far from the holder's place, in the owner's space */
  topOffsetX?: number; topOffsetY?: number; topOffsetZ?: number;
  /** Kind params (found 2026-12-11: a bag carried in both arms in front, not as a cat): "kind=parameter" pairs, with
   *  commas; that Animator bool is on while everything it holds (one item or more) is of that kind. Several kinds for one
   *  parameter with "|" (found 2026-12-14: rubbish and the storeroom's supplies carried one way, the pets another:
   *  "mess|food|soap=isGrabbedBag"); while one of these is on, Carry param and Carry 2 param are off (its own pose, not
   *  the pets') */
  kindParams?: string;
}
export class ItemStack {
  /** each kind's look while carried (`carriedAs`) */
  readonly looks = new Map<string, TransformNode>();
  readonly items: { kind: string; node: TransformNode }[] = [];
  /** items on their way to it (their slots kept): the base pile's, the top pile's */
  incoming = 0; incomingTop = 0;
  readonly holder: TransformNode;
  /** the base pile's first items' places (`slots`): an item there is its child */
  slotNodes: (TransformNode | null)[] = [];
  /** each item's own scale under the holder (kept as it sits on a slot of another scale) */
  private own = new Map<TransformNode, Vector3>();
  /** the kinds piled on top of the rest, with their own capacity (`topKinds`, `topCapacity`: 009's meat on the ore) */
  private topSet: Set<string>;
  constructor(owner: TransformNode, scene: Scene, readonly d: StackDef) {
    this.holder = new TransformNode(`${owner.name}:stack`, scene); this.holder.parent = owner;
    this.holder.position.set(d.offsetX, d.offsetY, d.offsetZ);
    this.topSet = new Set((d.topKinds ?? "").split(",").map((x) => x.trim()).filter(Boolean));
  }
  takes(kind: string) { const k = this.d.kinds.split(",").map((x) => x.trim()).filter(Boolean); return !k.length || k.includes(kind) || this.topSet.has(kind); }
  isTop(kind: string) { return this.topSet.has(kind); }
  /** `kind` piled on top from now on, `cap` of them at most (a Helper fetching a machine's supply; found 2026-12-12) */
  addTop(kind: string, cap: number) { this.topSet.add(kind); this.d.topCapacity = cap; }
  private group(top: boolean) { return this.items.filter((x) => this.topSet.has(x.kind) === top); }
  /** room in the base pile (any kind but the top ones) */
  get room() { return this.d.capacity - this.group(false).length - this.incoming; }
  /** room for an item of `kind` (its pile's) */
  roomFor(kind: string) { return this.isTop(kind) ? (this.d.topCapacity ?? 0) - this.group(true).length - this.incomingTop : this.room; }
  private kindH: Map<string, number> | null = null;
  private hOf(kind: string) {
    this.kindH ??= new Map((this.d.heights ?? "").split(",").map((x) => x.trim().split(/\s+/)).filter((x) => x.length === 2 && isFinite(+x[1])).map(([k, v]) => [k, +v] as [string, number]));
    return this.kindH.get(kind) ?? this.d.spacing;
  }
  private get per() { return Math.max(1, Math.round(this.d.columns || 1)) * Math.max(1, Math.round(this.d.rows || 1)); }
  /** a pile's layer height: the tallest kind in it (`heights`), else the spacing */
  private layerH(list: { kind: string }[], l: number, fallback = this.d.spacing) {
    let h = 0;
    for (let j = l * this.per; j < Math.min(list.length, (l + 1) * this.per); j++) h = Math.max(h, this.hOf(list[j].kind));
    return h || fallback;
  }
  private pileHeight(list: { kind: string }[]) { let y = 0; for (let k = 0; k < Math.ceil(list.length / this.per); k++) y += this.layerH(list, k); return y; }
  /** slot i of a pile on the holder: across the layer's grid, then up (the top pile from the base pile's top) */
  private slotOf(i: number, top: boolean) {
    const cols = Math.max(1, Math.round(this.d.columns || 1)), rows = Math.max(1, Math.round(this.d.rows || 1)), gap = this.d.gap ?? 0.45;
    const list = this.group(top), l = Math.floor(i / this.per), r = i % this.per, c = r % cols, w = Math.floor(r / cols);
    let y = top ? this.pileHeight(this.group(false)) : 0;
    for (let k = 0; k < l; k++) y += this.layerH(list, k, top ? this.hOf([...this.topSet][0] ?? "") : this.d.spacing);
    const o = top ? [this.d.topOffsetX ?? 0, this.d.topOffsetY ?? 0, this.d.topOffsetZ ?? 0] : [0, 0, 0];
    return new Vector3((c - (cols - 1) / 2) * gap + o[0], y + o[1], (w - (rows - 1) / 2) * gap + o[2]);
  }
  /** the base pile's slot i (its place on the holder) */
  local(i: number) { return this.slotOf(i, false); }
  /** the world point of the base pile's next free slot */
  slotWorld(i = this.group(false).length + this.incoming) { return this.worldOf(i, false); }
  /** the world point of a slot: a slot object's, else the pile's place on the holder */
  private worldOf(i: number, top: boolean) {
    const sn = top ? null : this.slotNodes[i];
    if (sn) return sn.computeWorldMatrix(true).getTranslation();
    return Vector3.TransformCoordinates(this.slotOf(top ? i : i - this.slotNodes.length, top), this.holder.computeWorldMatrix(true));
  }
  /** a slot kept for an item of `kind` on its way: where it lands (followed as the pile changes) */
  reserve(kind: string): () => Vector3 {
    const top = this.isTop(kind), i = top ? this.group(true).length + this.incomingTop++ : this.group(false).length + this.incoming++;
    return () => this.worldOf(i, top);
  }
  /** a reserved item arrived */
  land(kind: string, node: TransformNode) { if (this.isTop(kind)) this.incomingTop--; else this.incoming--; this.push(kind, node); }
  /** every item at its place (after one comes or goes) */
  private placeAll() {
    for (const top of [false, true]) this.group(top).forEach((x, j) => {
      const sn = top ? null : this.slotNodes[j], n = x.node, own = this.own.get(n) ?? n.scaling.clone();
      if (sn) {
        // on the slot, at its origin, turned as it is, its size in the world as it would be on the holder
        const h = this.holder.computeWorldMatrix(true) && this.holder.absoluteScaling, k = sn.computeWorldMatrix(true) && sn.absoluteScaling;
        n.parent = sn; n.position.setAll(0); n.rotationQuaternion = Quaternion.Identity();
        n.scaling.set((own.x * h.x) / (k.x || 1), (own.y * h.y) / (k.y || 1), (own.z * h.z) / (k.z || 1));
      } else { if (n.parent !== this.holder) { n.parent = this.holder; n.rotationQuaternion = Quaternion.Identity(); n.scaling.copyFrom(own); } n.position.copyFrom(this.slotOf(top ? j : j - this.slotNodes.length, top)); }
    });
  }
  /** an item taken off: back on the holder where it is now (its own scale), for whoever takes it */
  private release(n: TransformNode) {
    const own = this.own.get(n); this.own.delete(n);
    if (n.parent === this.holder || !own) return;
    const at = n.computeWorldMatrix(true).getTranslation(), inv = this.holder.computeWorldMatrix(true).clone().invert();
    n.parent = this.holder; n.scaling.copyFrom(own); n.position.copyFrom(Vector3.TransformCoordinates(at, inv));
  }
  /** an item landed (the Stack component's sound) */
  onPush: (() => void) | null = null;
  push(kind: string, node: TransformNode) { this.onPush?.(); node.parent = this.holder; node.rotationQuaternion = Quaternion.Identity(); this.own.set(node, node.scaling.clone()); this.items.push({ kind, node }); this.placeAll(); }
  /** the top item of a kind (any: the top one), taken off */
  /** the last item `ok` takes (its kind and node), taken off */
  popWhere(ok: (kind: string, node: TransformNode) => boolean) { for (let i = this.items.length - 1; i >= 0; i--) if (ok(this.items[i].kind, this.items[i].node)) { const it = this.items.splice(i, 1)[0]; this.release(it.node); this.placeAll(); return it; } return null; }
  pop(kind = "") { for (let i = this.items.length - 1; i >= 0; i--) if (!kind || this.items[i].kind === kind) { const it = this.items.splice(i, 1)[0]; this.release(it.node); this.placeAll(); return it; } return null; }
  /** the top of what it holds (local), for a label over it */
  get top() { return Math.max(this.d.spacing, this.pileHeight(this.group(false)) + this.pileHeight(this.group(true))); }
  /** everything full: the base pile, and the top pile when it has kinds */
  get full() { return this.room <= 0 && (!this.topSet.size || this.roomFor([...this.topSet][0]) <= 0); }
}
const STACK: ComponentType<StackDef> = {
  defaults: { capacity: 10, offsetX: 0, offsetY: 1.5, offsetZ: -1.2, spacing: 0.35, heights: "", kinds: "", columns: 1, rows: 1, gap: 0.45, max: true },
  create(path, d, ctx, all) {
    const n = ctx.node(path); if (!n) return null;
    if (all.stack) { console.warn(`[components] ${path}: a second Stack (the first one counts)`); return null; }
    const st = all.stack = new ItemStack(n, ctx.scene, d);
    if (d.sound) st.onPush = () => all.sound(d.sound!);
    for (const pr of (d.carriedAs ?? "").split(",")) { const [k, q] = pr.split("=").map((x) => x.trim()); if (!k || !q) continue; const t = ctx.node(q); if (t) st.looks.set(k, t); else console.warn(`[components] ${path}: no object ${q} to carry ${k} as`); }
    st.slotNodes = (d.slots ?? []).map((q) => { const sn = q ? ctx.node(q) : null; if (q && !sn) console.warn(`[components] ${path}: no slot object ${q}`); return sn ?? null; });
    const anim = d.animator || path;
    let one = false, two = false, held = new Set<TransformNode>();
    const kindOn = (d.kindParams ?? "").split(",").map((pr) => pr.split("=").map((x) => x.trim())).filter(([k, q]) => k && q).map(([kind, param]) => ({ kinds: kind.split("|").map((x) => x.trim()).filter(Boolean), param, on: false }));
    // "MAX" over it while full (the world text, facing the camera, its owner's scale left out)
    let label: TextPlane | null = null, holder: TransformNode | null = null;
    if (d.max) {
      n.computeWorldMatrix(true); const sc = n.absoluteScaling;
      holder = new TransformNode(`${path}:max`, ctx.scene); holder.parent = st.holder; holder.scaling.set(0.02 / (sc.x || 1), 0.02 / (sc.y || 1), 0.02 / (sc.z || 1));
      label = new TextPlane(ctx.scene, `${path}:max`, holder, 120, 48, { em: 40, align: "center", color: "#fff", font: "system-ui", background: "rgba(214,48,49,.92)" });
      label.mesh.billboardMode = Mesh.BILLBOARDMODE_ALL; label.set("MAX"); label.mesh.setEnabled(false);
    }
    let full = false;
    return { type: "Stack", path, update() {
      // the carrier's Animator: one item or more, two or more (those on their way count: the arms open as one comes)
      let own = false;
      for (const kp of kindOn) {
        const on = st.items.length > 0 && st.items.every((x) => kp.kinds.includes(x.kind));
        if (on) own = true;
        if (on !== kp.on) { kp.on = on; ctx.setParam(anim, kp.param, on); }
      }
      // (held all of a kind with its own pose: the pets' carry off)
      const count = own ? 0 : st.items.length + st.incoming;
      if (d.carryParam && count > 0 !== one) { one = count > 0; ctx.setParam(anim, d.carryParam, one); }
      if (d.carry2Param && count > 1 !== two) { two = count > 1; ctx.setParam(anim, d.carry2Param, two); }
      if (d.itemParam) {
        const now = new Set(st.items.map((x) => x.node));
        for (const it of now) if (!held.has(it)) { const q = all.itemPaths.get(it); if (q) ctx.setParam(q, d.itemParam, true); }
        for (const it of held) if (!now.has(it)) { const q = all.itemPaths.get(it); if (q) ctx.setParam(q, d.itemParam, false); }
        held = now;
      }
      const now = st.room + st.incoming <= 0; // (the base pile full: the top pile has its own room)
      if (now !== full) { full = now; if (now) all.emit("full", path); }
      if (label && holder) { label.mesh.setEnabled(now && !all.ended); if (now) holder.position.y = (st.top + 0.5) / (n.absoluteScaling.y || 1); }
    } };
  },
};

// ---- Item Source: while the player stands within `radius`, a copy of the `item` object (its template, hidden from the
// start) flies from here onto the player's Stack every `interval` s, while it has room; `total` items at most (0: no end)
export interface ItemSourceDef { item: string; kind: string; radius: number; interval: number; total: number; sound: string }
type SourceC = { give(st: ItemStack, quiet?: boolean, want?: (n: TransformNode, kind: string) => boolean, from?: Vector3): boolean; readonly spot: Vector3; readonly left: boolean; readonly radius: number; readonly interval: number };
const SOURCE: ComponentType<ItemSourceDef> = {
  defaults: { item: "", kind: "", radius: 2, interval: 0.25, total: 0, sound: "" },
  create(path, d, ctx, all) {
    const here = ctx.node(path), tpl = d.item ? ctx.node(d.item) : null; if (!here || !tpl) { console.warn(`[components] ${path}: an Item Source needs its item object`); return null; }
    tpl.setEnabled(false);
    const kind = d.kind || tpl.name; let t = 0, given = 0;
    const at = new Vector3();
    /** one item flown onto `st` (a Helper's too, which takes from here as the player does); false: none left or no room */
    const give = (st: ItemStack, quiet = false) => {
      if (!here.isEnabled() || (d.total > 0 && given >= d.total) || st.roomFor(kind) <= 0 || !st.takes(kind)) return false;
      const to = st.reserve(kind); given++;
      all.flyCopy(tpl, here.getAbsolutePosition().add(new Vector3(0, 0.8, 0)), to, 0.37, 2, (copy) => { st.land(kind, copy); all.count("collected", kind); all.emit("collected", path); if (d.sound && !quiet) all.sound(d.sound); });
      return true;
    };
    return {
      type: "ItemSource", path, give, kind,
      get radius() { return d.radius; }, get interval() { return d.interval; },
      get spot() { return here.getAbsolutePosition(); },
      get left() { return here.isEnabled() && (d.total <= 0 || given < d.total); },
      update(dt) {
        const p = all.player, st = all.stack; if (!p || !st || all.ended || !here.isEnabled()) return;
        if (d.total > 0 && given >= d.total) return;
        here.getAbsolutePosition().subtractToRef(p.getAbsolutePosition(), at);
        if (Math.hypot(at.x, at.z) > d.radius || st.roomFor(kind) <= 0 || !st.takes(kind)) { t = Math.min(t, 0); return; }
        t += dt; if (t < d.interval) return; t -= d.interval;
        give(st);
      },
    } as Component & SourceC;
  },
};

// ---- Sell Point: while the player stands within `radius`, the Stack's items (of `kind`, empty: any) fly here one by one
// every `interval` s, each adding `price` to the money; `pile`: they stay here in a column, else they vanish
export interface SellPointDef { radius: number; interval: number; price: number; kind: string; pile: boolean; sound: string;
  /** a squash and stretch where it stands as each item lands (found 2026-12-11: the bin taking a bag), `bounce` of its
   *  height (0: none) over `bounceTime` s */
  bounce?: number; bounceTime?: number }
const SELL: ComponentType<SellPointDef> = {
  defaults: { radius: 2, interval: 0.12, price: 5, kind: "", pile: false, sound: "", bounce: 0, bounceTime: 0.3 },
  create(path, d, ctx, all) {
    const here = ctx.node(path); if (!here) return null;
    let t = 0, piled = 0, bt = -1, base: Vector3 | null = null; const at = new Vector3();
    return {
      type: "SellPoint", path,
      update(dt) {
        if (bt >= 0 && base) {
          bt = Math.min(1, bt + dt / Math.max(0.05, d.bounceTime ?? 0.3)); const b = d.bounce ?? 0;
          const sq = 1 + b * Math.sin(Math.PI * bt) * Math.cos(Math.PI * bt * 1.5);
          here.scaling.set(base.x / Math.sqrt(sq), base.y * sq, base.z / Math.sqrt(sq));
          if (bt >= 1) { here.scaling.copyFrom(base); bt = -1; }
        }
        const p = all.player, st = all.stack; if (!p || !st || all.ended || !here.isEnabled()) return;
        here.getAbsolutePosition().subtractToRef(p.getAbsolutePosition(), at);
        if (Math.hypot(at.x, at.z) > d.radius) { t = 0; return; }
        t += dt; if (t < d.interval) return; t -= d.interval;
        const it = st.pop(d.kind); if (!it) return;
        const from = it.node.getAbsolutePosition().clone(), slot = piled++;
        it.node.parent = null; it.node.position.copyFrom(from);
        all.fly(it.node, from, () => here.getAbsolutePosition().add(new Vector3(0, 0.3 + (d.pile ? slot * st.d.spacing : 0), 0)), 0.3, 1.5, () => {
          if (!d.pile) it.node.dispose(); all.money?.add(d.price);
          if ((d.bounce ?? 0) > 0) { base ??= here.scaling.clone(); bt = 0; } all.count("sold", it.kind); all.emit("sold", path); if (d.sound) all.sound(d.sound, here.getAbsolutePosition());
        });
      },
    };
  },
};

// ---- Conveyor (D-230 Q4): a belt from this object through the `via` corners to `to`, carrying copies of `item` at `speed`
// u/s, `spacing` u apart (systems/conveyor.ts: never closer, the first waiting at a full end and the rest backing up).
// Items come on at the start from a machine (`interval` s; 0: none) and/or from the player's Stack while the player stands
// within `takeRadius` of the start (one every `takeInterval` s, flown on, never jumped). At the end they pile up to
// `endPile` (0: they vanish there; each emits "conveyed"), and the player within `giveRadius` of the end takes the pile onto
// the Stack. `scroll`: a belt mesh whose texture moves with the items (Unity's scrolling-UV belt), still when the belt is
// blocked. `mode: "rail"`: the `rider` object (a cart) runs along the same path instead, waiting `wait` s at each end, there
// and back or round (`loop`); "arrived" is emitted at each end. Tunes in the editor like every component.
export interface ConveyorDef { mode: "items" | "rail"; via: string[]; to: string; speed: number; spacing: number; capacity: number; height: number;
  item: string; kind: string; interval: number; takeRadius: number; takeInterval: number; endPile: number; pileSpacing: number; giveRadius: number; giveInterval: number;
  scroll: string; scrollSpeed: number; rider: string; wait: number; loop: boolean; sound: string }
const CONVEYOR: ComponentType<ConveyorDef> = {
  defaults: { mode: "items", via: [], to: "", speed: 2, spacing: 0.6, capacity: 0, height: 0.3, item: "", kind: "", interval: 0, takeRadius: 0, takeInterval: 0.15, endPile: 0, pileSpacing: 0.3, giveRadius: 0, giveInterval: 0.12, scroll: "", scrollSpeed: 0.25, rider: "", wait: 1, loop: false, sound: "" },
  create(path, d, ctx, all) {
    const here = ctx.node(path), end = d.to ? ctx.node(d.to) : null;
    if (!here || !end) { console.warn(`[components] ${path}: a Conveyor needs its end object (to)`); return null; }
    const corners = (d.via ?? []).map((v) => ctx.node(v)).filter((n): n is TransformNode => !!n);
    const pts = [here, ...corners, end].map((n) => { const p = n.getAbsolutePosition(); return { x: p.x, y: p.y, z: p.z }; });
    let line: Path;
    try { line = new Path(pts); } catch (e) { console.warn(`[components] ${path}: ${(e as Error).message}`); return null; }
    const place = (node: TransformNode, p: P3, dir: P3, up = d.height) => {
      node.setAbsolutePosition(new Vector3(p.x, p.y + up, p.z));
      node.rotationQuaternion = Quaternion.FromEulerAngles(0, Math.atan2(dir.x, dir.z), 0);
    };
    if (d.mode === "rail") {
      const cart = d.rider ? ctx.node(d.rider) : null; if (!cart) { console.warn(`[components] ${path}: a rail Conveyor needs its rider object`); return null; }
      const r = new Rider(d.loop ? new Path(railPoints(pts, true)) : line, d.speed, d.wait, d.loop); // a loop closed back to its start
      return { type: "Conveyor", path, update(dt) {
        if (all.ended) return;
        const s = r.step(dt); place(cart, s.at, s.dir, 0);
        if (s.arrived) { all.emit("arrived", path); if (d.sound) all.sound(d.sound, cart.getAbsolutePosition()); }
      } };
    }
    const tpl = d.item ? ctx.node(d.item) : null; if (tpl) tpl.setEnabled(false);
    const kind = d.kind || tpl?.name || "";
    const belt = new Belt<TransformNode>(line, d.speed, d.spacing, d.capacity > 0 ? d.capacity : Infinity);
    const pile: TransformNode[] = [], waiting: TransformNode[] = []; // flown onto the start, waiting for room
    let made = 0, took = 0, gave = 0, flying = 0;
    const copy = () => {
      const c = tpl!.instantiateHierarchy(null, undefined, (src, n) => { n.name = src === tpl ? `${tpl!.name}:conveyed` : src.name; }) as TransformNode | null;
      if (!c) return null;
      c.setEnabled(true); for (const k of c.getDescendants(false)) { k.setEnabled(true); if ("isPickable" in k) (k as { isPickable: boolean }).isPickable = false; }
      return c;
    };
    const start = () => { const a = line.at(0); return new Vector3(a.p.x, a.p.y + d.height, a.p.z); };
    const endAt = () => { const a = line.at(line.length); return new Vector3(a.p.x, a.p.y + d.height, a.p.z); };
    const near = (p: Vector3, r: number) => { const pl = all.player?.getAbsolutePosition(); return !!pl && r > 0 && Math.hypot(pl.x - p.x, pl.z - p.z) <= r; };
    const tex = (() => { const m = d.scroll ? ctx.node(d.scroll) : null, mat = (m as unknown as { material?: { diffuseTexture?: { uOffset: number; vOffset: number } } } | null)?.material; return mat?.diffuseTexture ?? null; })();
    return { type: "Conveyor", path, update(dt) {
      if (all.ended) return;
      // on at the start: what is waiting there first, then the machine, then the player's Stack
      while (waiting.length && belt.room) belt.put(waiting.shift()!);
      if (d.interval > 0 && tpl) { made += dt; if (made >= d.interval && belt.room && !waiting.length) { made = 0; const c = copy(); if (c) { c.position.copyFrom(start()); belt.put(c); } } }
      const st = all.stack;
      if (st && d.takeRadius > 0 && near(start(), d.takeRadius) && (belt.room || waiting.length + flying < 1)) {
        took += dt;
        if (took >= d.takeInterval) {
          took = 0;
          const it = st.pop(kind);
          if (it) { const from = it.node.getAbsolutePosition().clone(); it.node.parent = null; it.node.position.copyFrom(from); flying++; all.fly(it.node, from, start, 0.25, 1, () => { flying--; waiting.push(it.node); }); }
        }
      } else took = 0;
      // along, and off at the end
      const before = belt.items.reduce((a, x) => a + x.s, 0);
      for (const n of belt.step(dt, () => d.endPile <= 0 || pile.length < d.endPile)) {
        all.emit("conveyed", path); if (d.sound) all.sound(d.sound, end.getAbsolutePosition());
        if (d.endPile > 0) { pile.push(n); n.setAbsolutePosition(endAt().add(new Vector3(0, (pile.length - 1) * d.pileSpacing, 0))); } else n.dispose();
      }
      for (const x of belt.places()) place(x.item, x.p, x.dir);
      const moved = belt.items.reduce((a, x) => a + x.s, 0) !== before || belt.items.length === 0;
      if (tex && moved) tex.vOffset = (tex.vOffset - d.speed * d.scrollSpeed * dt) % 1;
      // the pile onto the player's Stack
      if (st && pile.length && near(endAt(), d.giveRadius) && st.roomFor(kind) > 0 && st.takes(kind)) {
        gave += dt;
        if (gave >= d.giveInterval) { gave = 0; const n = pile.pop()!, to = st.reserve(kind); all.fly(n, n.getAbsolutePosition().clone(), to, 0.3, 1.5, () => { st.land(kind, n); all.emit("collected", path); }); }
      } else gave = 0;
    } };
  },
};

// ---- Guide Arrow: this object (an arrow model) hovers `height` u above the first of its `targets` not done yet,
// bobbing; a target is done when it is a pad that is paid, an object that is off, or (with `doneWhenReached`) a place
// the player has come within `reach` of. The When → Do list points it elsewhere (`guide`). `pointer`: an object (a flat
// arrow) kept at the player's feet, turned toward the target, hidden within `reach`
// `appearClip` / `idleClip` / `hideClip`: its model's clips (009's Arrow_Appear / Arrow_Idle / Arrow_Disppear) in place of
// the bob and spin: a new target hides it, 0.4 s later it appears there and idles; `pointerOffScreen`: the pointer only
// while the target is off screen; `shortToMoney`: a pad the money cannot pay points at the fullest Money Pile instead
export interface GuideArrowDef { targets: string[]; height: number; bob: number; spin: boolean; doneWhenReached: boolean; reach: number; pointer: string;
  appearClip: string; idleClip: string; hideClip: string; pointerOffScreen: boolean; shortToMoney: boolean;
  /** Supplies first (found 2026-12-12: a machine out of its supply, the player did not know where it comes from): while a
   *  Station with a Supply has none left, it points at the Item Source giving that kind (the shelf), then, that kind
   *  carried, at the machine, before any quest's target */
  supplies?: boolean;
  /** Over its top (found 2026-12-14: on a flat pad the arrow stood on the pad's icon and price): Height counts from the
   *  top of the target's own meshes (its highest, measured as it becomes the goal), not from its pivot */
  overTop?: boolean }
const GUIDE: ComponentType<GuideArrowDef> = {
  defaults: { targets: [], height: 2.5, bob: 0.3, spin: true, doneWhenReached: false, reach: 2, pointer: "", appearClip: "", idleClip: "", hideClip: "", pointerOffScreen: false, shortToMoney: false, supplies: false },
  create(path, d, ctx, all) {
    const arrow = ctx.node(path); if (!arrow) return null;
    // Supplies first: the shelf of a machine out of supply, or the machine once its kind is carried ("" none out)
    const supplyGoal = () => {
      const out = all.ofType<StationC>("Station").filter((x) => !!x.supplyKind && (x.supplyLeft ?? 1) <= 0 && !!ctx.node(x.path)?.isEnabled());
      if (!out.length) return "";
      const carried = out.find((x) => !!all.stack?.items.some((i) => i.kind === x.supplyKind)); if (carried) return carried.path;
      for (const m of out) { const src = all.ofType<Component & { kind?: string }>("ItemSource").find((x) => x.kind === m.supplyKind && !!ctx.node(x.path)?.isEnabled()); if (src) return src.path; }
      return "";
    };
    const pointer = d.pointer ? ctx.node(d.pointer) ?? null : null;
    const reached = new Set<string>();
    let t = 0;
    // a pad is done once paid (one still off waits for its step: the arrow waits with it); anything else once it is off
    // (a block mined) or, with doneWhenReached, reached
    const done = (pth: string) => {
      const pad = all.get<Component & { paid?: boolean }>(pth, "UnlockPad"); if (pad) return !!pad.paid;
      const n = ctx.node(pth); if (!n || !n.isEnabled()) return true;
      return d.doneWhenReached && reached.has(pth);
    };
    // its clips: the goal shown now, a change under way (hidden at the old place until `wait` runs out), the idle started
    const clips = !!d.idleClip;
    let shown = "", wait = 0, idleIn = -1;
    // Over its top: the goal's top above its pivot (its enabled, visible scene meshes; a label or bar drawn over the scene left out)
    let topOf = "", top = 0;
    const topAbove = (goal: string, g: TransformNode) => {
      if (goal === topOf) return top;
      topOf = goal; top = 0; const y0 = g.getAbsolutePosition().y; let hi = -Infinity;
      const ms: Mesh[] = [...(g instanceof Mesh ? [g] : []), ...g.getChildMeshes(false).filter((x): x is Mesh => x instanceof Mesh)];
      for (const m of ms) {
        if (!m.isEnabled() || !m.isVisible || m.visibility <= 0 || m.renderingGroupId > 0 || m.billboardMode !== 0 || m.getTotalVertices() === 0) continue;
        m.computeWorldMatrix(true); hi = Math.max(hi, m.getBoundingInfo().boundingBox.maximumWorld.y);
      }
      if (hi > -Infinity) top = Math.max(0, hi - y0);
      return top;
    };
    return {
      type: "GuideArrow", path,
      update(dt) {
        t += dt;
        const p = all.player?.getAbsolutePosition();
        let goal = all.guideTarget !== null ? all.guideTarget : d.targets.find((x) => x && !done(x)) ?? "";
        if (d.supplies && !all.ended) { const sg = supplyGoal(); if (sg) goal = sg; }
        // a pad the money cannot pay yet: the fullest Money Pile instead (009: "collect your money first")
        if (d.shortToMoney && goal && all.money) {
          const pad = all.get<Component & { left?: number }>(goal, "UnlockPad");
          if (pad && (pad.left ?? 0) > all.money.value) { let best = "", most = 0; for (const [q, pile] of all.piles) { const n = pile.grid.items.length; if (n > most && ctx.node(q)?.isEnabled()) { most = n; best = q; } } if (best) goal = best; }
        }
        const g = goal ? ctx.node(goal) : null;
        const on = !!g && g.isEnabled() && !all.ended; // (a pad not shown yet: no arrow until it is)
        if (clips) {
          // a new goal: hidden where it was, 0.4 s, then it appears at the new one and idles
          // (the first goal, or one after a time with none: it appears at once)
          if (!on && wait <= 0) shown = "";
          else if (on && goal !== shown) {
            if (shown && d.hideClip) { ctx.act.clip(path, d.hideClip, false); wait = 0.4; idleIn = -1; }
            else { if (d.appearClip) ctx.act.clip(path, d.appearClip, false); idleIn = 0.45; }
            shown = goal;
          }
          if (wait > 0) { wait -= dt; if (wait > 0) return; if (d.appearClip) ctx.act.clip(path, d.appearClip, false); idleIn = 0.45; }
          if (idleIn >= 0 && (idleIn -= dt) < 0) ctx.act.clip(path, d.idleClip, true);
        }
        if (arrow.isEnabled() !== on) arrow.setEnabled(on);
        if (pointer && pointer.isEnabled() !== on) pointer.setEnabled(on);
        if (!g || !on) return;
        const at = g.getAbsolutePosition();
        if (p && d.doneWhenReached && Math.hypot(at.x - p.x, at.z - p.z) <= d.reach) reached.add(goal);
        arrow.setAbsolutePosition(new Vector3(at.x, at.y + (d.overTop ? topAbove(goal, g) : 0) + d.height + (clips ? 0 : Math.sin(t * 4) * d.bob), at.z));
        if (d.spin && !clips) arrow.rotationQuaternion = Quaternion.FromEulerAngles(0, t * 2, 0);
        if (pointer && p) {
          const dx = at.x - p.x, dz = at.z - p.z, l = Math.hypot(dx, dz);
          pointer.setEnabled(l > d.reach && (!d.pointerOffScreen || !all.seen(at)));
          if (l > 1e-3) { pointer.setAbsolutePosition(new Vector3(p.x + (dx / l) * 1.8, p.y + 0.05, p.z + (dz / l) * 1.8)); pointer.rotationQuaternion = Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0); }
        }
      },
    };
  },
};

// ---- Quest List: the player's next task, one at a time, in order (a mission list: buy the counter, serve a cat, buy the
// feeder…). Each step is done when its `when` is met (a pad paid, customers served, items sold or collected, items a
// Station finished (`processed`, its `target` the Station), a When → Do
// counter, the money, a place reached, an object turned on or off); a count counts from when the step is shown (Serve 3
// cats: three more), the money and a pad as they are. The step shows on a Canvas Text (`text`: its id in ui.json, the
// words with {n} and {count} for the count, else "n/count" after them), done: the text punches and the `tick` (a Canvas
// element) shows, `doneSound` and `doneFx` play,
// `doneTime` s later the next one shows. `guide`: the Guide Arrow points at the step's `guide` object (else its target),
// as the When → Do "guide" does. All done: `doneText` shows for `doneTime` s, then the `panel` (a UI element: the list's
// box) hides. `doneSound` / `doneFx` play as a step is done. the genre's mission list (a quest button in a game's Unity project is not ported)
export type QuestWhen = "padPaid" | "served" | "sold" | "collected" | "processed" | "counter" | "money" | "reached" | "on" | "off";
export interface QuestStep { text: string; when: QuestWhen; target?: string; count?: number; guide?: string;
  /** a count from the game's start, not from when the step shows (found 2026-12-14: 9 pieces of rubbish, one sold into a
   *  bin beside it before "clean up 9" showed, and the step stuck at 8/9) */
  fromStart?: boolean }
export interface QuestListDef { steps: QuestStep[]; text: string; panel: string; tick: string; doneText: string; doneTime: number; guide: boolean; reach: number; doneSound: string; doneFx: string;
  /** the list's end (found 2026-12-10, the genre's end-of-day sheet): `endPanel` (a UI element) shown, and `endText` (a UI
   *  text) set to `endWords` with {served} customers served, {earned} money from them, {tips} tips, {time} the game time m:ss */
  endPanel?: string; endText?: string; endWords?: string;
  /** a refill tutorial (found 2026-12-14): while a machine (a Station with a Supply) has no uses left, the list shows
   *  `refillText` in place of its step ({kind}: the supply's kind), then `refillCarryText` once that kind is carried, the
   *  panel punching as it appears; its step comes back once the machine has uses again. Empty: none */
  refillText?: string; refillCarryText?: string }
const QUEST: ComponentType<QuestListDef> = {
  defaults: { steps: [], text: "", panel: "", tick: "", doneText: "", doneTime: 1, guide: true, reach: 2, doneSound: "", doneFx: "", endPanel: "", endText: "", endWords: "" },
  create(path, d, ctx, all) {
    const steps = (d.steps ?? []).filter((x) => x && x.when);
    if (!steps.length) return null;
    // the items each Station has finished since the start (a Processed step: "feed a cat" at the food machine)
    const made = new Map<unknown, number>(); let alive = true;
    all.on((name, from) => { if (!alive || name !== "processed") return; const n = ctx.node(from) ?? from; made.set(n, (made.get(n) ?? 0) + 1); });
    // a step's number now (what its count compares), and whether it is done
    const value = (q: QuestStep): number => {
      switch (q.when) {
        case "served": return all.served;
        case "sold": return all.counted("sold", q.target || undefined);
        case "collected": return all.counted("collected", q.target || undefined);
        case "processed": return q.target ? made.get(ctx.node(q.target) ?? q.target) ?? 0 : [...made.values()].reduce((x, y) => x + y, 0);
        case "counter": return q.target ? all.vars.get(q.target) ?? 0 : 0;
        case "money": return all.money?.value ?? 0;
        default: return 0;
      }
    };
    const need = (q: QuestStep) => Math.max(1, Math.round(Number(q.count) || 1));
    const counts = (q: QuestStep) => q.when === "served" || q.when === "sold" || q.when === "collected" || q.when === "processed" || q.when === "counter" || q.when === "money";
    let k = 0, base = 0, wait = -1, finished = false, said = "";
    const start = () => { const q = steps[k]; base = q && q.when !== "money" && !q.fromStart ? value(q) : 0; };
    const progress = (q: QuestStep) => (counts(q) ? Math.min(need(q), Math.max(0, value(q) - base)) : 0);
    const done = (q: QuestStep): boolean => {
      if (counts(q)) return progress(q) >= need(q);
      const n = q.target ? ctx.node(q.target) : undefined;
      if (q.when === "padPaid") { const pad = q.target ? all.get<Component & { paid?: boolean }>(q.target, "UnlockPad") : null; return !!pad?.paid; }
      if (q.when === "on" || q.when === "off") return !!n && n.isEnabled() === (q.when === "on");
      if (q.when === "reached") { const p = all.player?.getAbsolutePosition(), at = n?.getAbsolutePosition(); return !!p && !!at && Math.hypot(at.x - p.x, at.z - p.z) <= d.reach; }
      return false;
    };
    const words = (q: QuestStep) => {
      const n = progress(q), of = need(q), t = q.text || "";
      if (!counts(q)) return t;
      if (/\{n\}|\{count\}/.test(t)) return t.replace(/\{n\}/g, String(n)).replace(/\{count\}/g, String(of));
      return of > 1 || q.when === "money" ? `${t} ${n}/${of}` : t;
    };
    const say = (s: string) => { if (d.text && s !== said) { said = s; screenUi.setText(d.text, s); } };
    const point = () => { if (!d.guide) return; const q = steps[k]; all.guideTarget = q ? q.guide || q.target || "" : null; };
    // the tick (a Canvas element: a green check) shows while a step is done, until the next one shows
    const tick = (on: boolean) => { if (!d.tick) return; screenUi.show(d.tick, on); if (on) screenUi.animate(d.tick, "punch"); };
    start(); point(); tick(false);
    // the refill tutorial: the first machine out of uses, and what it said last
    let refilling = "";
    const refill = (): string => {
      if (!d.refillText || all.ended) return "";
      const out = all.ofType<StationC>("Station").find((x) => !!x.supplyKind && (x.supplyLeft ?? 1) <= 0 && !!ctx.node(x.path)?.isEnabled()); if (!out) return "";
      const kind = out.supplyKind!, carried = !!all.stack?.items.some((i) => i.kind === kind);
      return ((carried && d.refillCarryText) || d.refillText).replace(/\{kind\}/g, kind);
    };
    return {
      type: "QuestList", path,
      update(dt) {
        const rf = refill();
        if (rf) {
          if (!refilling) { if (d.panel) screenUi.show(d.panel, true); else if (d.text) screenUi.show(d.text, true); tick(false); }
          if (rf !== refilling && d.text) { screenUi.setText(d.text, rf); said = rf; screenUi.animate(d.text, "punch"); }
          refilling = rf; return;
        }
        if (refilling) { refilling = ""; said = ""; if (finished) { if (d.panel) screenUi.show(d.panel, false); else if (d.text) screenUi.show(d.text, false); } }
        if (finished) return;
        if (wait >= 0) {
          if ((wait -= dt) >= 0) return;
          if (k >= steps.length) {
            finished = true; if (d.panel) screenUi.show(d.panel, false); else if (d.text) screenUi.show(d.text, false); if (d.guide) all.guideTarget = null;
            const t = Math.round(all.clock), mmss = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
            if (d.endText && d.endWords) screenUi.setText(d.endText, d.endWords.replace(/\{served\}/g, String(all.served)).replace(/\{earned\}/g, String(all.earned)).replace(/\{tips\}/g, String(all.tips)).replace(/\{time\}/g, mmss).replace(/\\n/g, "\n"));
            if (d.endPanel) { screenUi.show(d.endPanel, true); screenUi.animate(d.endPanel, "punch"); }
            all.emit("questsDone", path);
            return;
          }
          start(); point(); tick(false);
        }
        const q = steps[k];
        say(words(q));
        if (!done(q)) return;
        // done: the text says so, then the next step (or the list's end) after doneTime
        say(counts(q) ? words(q) : q.text);
        if (d.text) screenUi.animate(d.text, "punch");
        tick(true);
        if (d.doneSound) ctx.act.sound(d.doneSound);
        if (d.doneFx) for (const x of d.doneFx.split(",").map((y) => y.trim()).filter(Boolean)) ctx.act.fire(x);
        all.emit("questStep", path);
        k++; wait = Math.max(0, d.doneTime);
        if (d.guide) all.guideTarget = "";
        if (k >= steps.length && d.doneText) say(d.doneText);
      },
      dispose() { alive = false; if (d.guide) all.guideTarget = null; },
    };
  },
};

/** a locked object's look: its meshes drawn with copies of their materials, darker (× `dim`) and greyer (`sat` added to
 * a graded material's saturation: 009's −60; a material without a grade only darkens). Placed copies of one model are
 * instances of one mesh (one draw), so the copy goes on that mesh: every locked object of that model darkens together,
 * and comes back together (over 0.6 s) when the first of them opens, as one locked field does. Returns how to start
 * that; null when it changes nothing */
function lockLook(node: TransformNode, dim: number, sat: number, ctx: ComponentContext, all: Components): (() => void) | null {
  if (dim >= 1 && !sat) return null;
  const mine: LockedLook[] = [];
  for (const m of node.getChildMeshes(false) as unknown as MeshLike[]) {
    const target = m.sourceMesh ?? m, mat = target.material; if (!mat) continue;
    let look = all.lockedLooks.get(target);
    if (!look) {
      const key = `${mat.name}@locked`;
      const copy = (ctx.material?.(mat.name, key) ?? mat.clone(key) ?? mat) as unknown as LockMat;
      // its own grade (a graded PBR material's image processing, not the scene's shared one): exposure and saturation there
      const ip = copy.imageProcessingConfiguration && copy.imageProcessingConfiguration !== (mat as unknown as LockMat).imageProcessingConfiguration ? copy.imageProcessingConfiguration : null;
      const col = copy.diffuseColor ?? copy.albedoColor;
      const base = { exp: ip?.exposure ?? 1, sat: ip?.colorCurves?.globalSaturation ?? 0, col: col?.clone() ?? null, em: copy.emissiveColor?.clone() ?? null };
      if (ip && sat && !ip.colorCurves) { ip.colorCurvesEnabled = true; ip.colorCurves = new ColorCurves(); }
      const apply = (f: number) => { // f: 1 locked … 0 open
        const k = 1 + (dim - 1) * f;
        if (ip) { ip.exposure = base.exp * k; if (ip.colorCurves) ip.colorCurves.globalSaturation = base.sat + sat * f; }
        else { if (base.col) col!.copyFrom(base.col.scale(k)); if (base.em) copy.emissiveColor!.copyFrom(base.em.scale(k)); }
      };
      apply(1);
      look = { target, own: mat, apply, open: false };
      all.lockedLooks.set(target, look); target.material = copy as unknown as Material;
    }
    mine.push(look);
  }
  return () => {
    const go = mine.filter((l) => !l.open); if (!go.length) return;
    for (const l of go) l.open = true;
    let t = 0;
    const obs = ctx.scene.onBeforeRenderObservable.add(() => {
      t = Math.min(1, t + ctx.scene.getEngine().getDeltaTime() / 600);
      for (const l of go) { l.apply(1 - t); if (t >= 1) l.target.material = l.own; }
      if (t >= 1) ctx.scene.onBeforeRenderObservable.remove(obs);
    });
  };
}
type MeshLike = { material: Material | null; sourceMesh?: MeshLike };
type LockMat = { diffuseColor?: Color3; albedoColor?: Color3; emissiveColor?: Color3; imageProcessingConfiguration?: ImageProcessingConfiguration };
type LockedLook = { target: MeshLike; own: Material; apply(f: number): void; open: boolean };

/** an object's footprint on the ground (world, axis-aligned: the meshes under it) and its walls: its own colliders on the
 * Wall layer, else (`solid`) one the size of the footprint; `setSolid` turns them on and off */
function footprint(path: string, node: TransformNode, ctx: ComponentContext, solid: boolean) {
  node.computeWorldMatrix(true);
  const { min, max } = node.getHierarchyBoundingVectors(true);
  const cx = (min.x + max.x) / 2, cz = (min.z + max.z) / 2, hx = Math.max(0.2, (max.x - min.x) / 2), hz = Math.max(0.2, (max.z - min.z) / 2);
  let walls = ctx.zones.walls.filter((w) => w.path === path || w.path.startsWith(path + "/"));
  if (!walls.length && solid) walls = [ctx.zones.addWall(`${path}:solid`, cx, cz, hx, hz)];
  const setSolid = (on: boolean) => { for (const w of walls) w.enabled = on && solid; };
  setSolid(true);
  return { cx, cz, hx, hz, center: new Vector3(cx, (min.y + max.y) / 2, cz), setSolid };
}

// ---- Mineable: a block the player breaks by pushing into it (the stick held toward it, its front against it): a hit
// every `interval` s, each a wobble, its hit FX and sound; from the first hit `cracked` shows (and `whole` hides); on
// the last of `hits` it goes, its break FX and sound play, and `count` copies of `item` jump out onto the ground around
// it and fly onto the player's Stack while it has room (else they wait there until it does, within `pickup`). It is
// solid until it breaks (its own wall colliders, else a wall from its meshes' footprint). It comes back after `respawn`
// s (0: never) with a pop, once the player is clear of it. `locked`: solid but not mined until a When → Do list's
// "unlock" opens it (or the field holding it), with a pop wave
export interface MineableDef {
  hits: number; interval: number; item: string; kind: string; count: number; pickup: number; solid: boolean;
  wobble: number; cracked: string; whole: string; hitFx: string; breakFx: string; hitSound: string; breakSound: string; respawn: number; locked: boolean;
  /** while locked, darker (× `lockedDim`: 009's 0.45) and greyer (`lockedSaturation` added: 009's −60; a graded material
   * only): "not yet". Every locked copy of its model shares the look and gets its colours back (over 0.6 s) as the first
   * of them opens */
  lockedDim: number; lockedSaturation: number;
  /** between hits while the player pushes into it: a grind every `grindEvery` s (0: none), `grindFx` / `grindSound` off
   * its top edge on the player's side */
  grindEvery: number; grindFx: string; grindSound: string;
  /** its items burst out up to `spread` u (from 40 % of it), `hop` u high, over `flight` s, growing from a fifth of their
   * size, then fly onto the Stack (no room: they wait there) */
  spread: number; hop: number; flight: number;
}
const MINE: ComponentType<MineableDef> = {
  defaults: { hits: 3, interval: 0.3, item: "", kind: "", count: 3, pickup: 3, solid: true, wobble: 10, cracked: "", whole: "", hitFx: "", breakFx: "", hitSound: "", breakSound: "", respawn: 0, locked: false, lockedDim: 1, lockedSaturation: 0, grindEvery: 0, grindFx: "", grindSound: "", spread: 1.7, hop: 1.2, flight: 0.35 },
  create(path, d, ctx, all) {
    const node = ctx.node(path); if (!node) return null;
    let lockedLook = d.locked ? lockLook(node, d.lockedDim, d.lockedSaturation, ctx, all) : null;
    const tpl = d.item ? ctx.node(d.item) ?? null : null; tpl?.setEnabled(false);
    const kind = d.kind || tpl?.name || "item";
    const cracked = d.cracked ? ctx.node(d.cracked) ?? null : null, whole = d.whole ? ctx.node(d.whole) ?? null : null;
    cracked?.setEnabled(false);
    const { cx, cz, hx, hz, center, setSolid } = footprint(path, node, ctx, d.solid);
    const base = (node.rotationQuaternion ?? Quaternion.FromEulerAngles(node.rotation.x, node.rotation.y, node.rotation.z)).clone();
    const scale = node.scaling.clone();
    // pop: coming back (0 → 1 from nothing); bounce: opened (a small swell after its turn in the wave)
    let g = 0, left = Math.max(1, Math.round(d.hits)), t = 0, wob = 1, gone = false, away = 0, pop = 1, bounce = 1, locked = d.locked, delay = 0;
    const touching = () => {
      const p = all.player; if (!p || !Joystick.current?.moving) return false;
      const q = p.getAbsolutePosition(), r = p.rotationQuaternion?.toEulerAngles().y ?? p.rotation.y, sh = all.playerShape;
      const reach = (sh?.reach ?? 0) + 0.35, m = (sh?.side ?? 0.15) + 0.25;
      const fx = q.x + Math.sin(r) * reach, fz = q.z + Math.cos(r) * reach;
      return Math.abs(fx - cx) <= hx + m && Math.abs(fz - cz) <= hz + m;
    };
    // one hit (the player's push, or a helper's `by`: its items then fly onto its own stack); true when it broke
    const doHit = (by: ItemStack | null, quiet = false) => {
      left--; wob = 0;
      if (left > 0) {
        cracked?.setEnabled(true); whole?.setEnabled(!cracked);
        if (d.hitFx) ctx.act.fire(d.hitFx, center); if (d.hitSound && !quiet) ctx.act.sound(d.hitSound, center);
        all.emit("mineHit", path); return false;
      }
      gone = true; away = 0; node.setEnabled(false); setSolid(false); comp.claimedBy = null;
      if (node.rotationQuaternion) node.rotationQuaternion.copyFrom(base);
      if (d.breakFx) ctx.act.fire(d.breakFx, center); if (d.breakSound && !quiet) ctx.act.sound(d.breakSound, center);
      if (tpl) for (let i = 0; i < d.count; i++) {
        if (by && by.room > 0 && by.takes(kind)) { const slot = by.items.length + by.incoming; by.incoming++; all.flyCopy(tpl, center.add(new Vector3(0, 0.4, 0)), () => by.slotWorld(slot), 0.4, 1.5, (copy) => { by.incoming--; by.push(kind, copy); }); }
        else all.drop(tpl, kind, center, d.pickup, { spread: d.spread, hop: d.hop, flight: d.flight });
      }
      all.mined++; all.emit("mined", path);
      return true;
    };
    const comp = {
      type: "Mineable", path,
      /** its footprint (world, axis-aligned): where a helper stands to mine it */
      foot: { cx, cz, hx, hz },
      /** the helper working it (none: free) */
      claimedBy: null as string | null,
      /** a helper's hit (its stack gets the items); false when it cannot be hit now */
      hit(by: ItemStack | null, quiet = false) { if (gone || locked || delay > 0 || !node.isEnabled()) return false; doHit(by, quiet); return true; },
      get mineable() { return !gone && !locked && delay <= 0 && node.isEnabled(); },
      get broken() { return gone; },
      get locked() { return locked; },
      /** opened by an "unlock" action: after `wait` s, with a pop */
      unlock(wait = 0) { if (!locked) return; locked = false; delay = wait; bounce = -wait / 0.3; all.emit("unlocked", path); },
      update(dt: number) {
        if (lockedLook && !locked) { lockedLook(); lockedLook = null; } // opened: the colours come back
        if (gone) {
          if (d.respawn <= 0) return;
          away += dt;
          const p = all.player?.getAbsolutePosition();
          const clear = !p || Math.abs(p.x - cx) > hx + 1.2 + (all.playerShape?.reach ?? 0) || Math.abs(p.z - cz) > hz + 1.2 + (all.playerShape?.reach ?? 0);
          if (away < d.respawn || !clear) return;
          gone = false; left = Math.max(1, Math.round(d.hits)); pop = 0;
          node.setEnabled(true); cracked?.setEnabled(false); whole?.setEnabled(true); setSolid(true);
          return;
        }
        // the pop (coming back, or opened): 0 → 1 over 0.25 s with a small overshoot
        if (pop < 1) { pop = Math.min(1, pop + dt / 0.25); const e = pop < 1 ? 1 + 0.15 * Math.sin(pop * Math.PI) : 1; node.scaling.copyFrom(scale).scaleInPlace(Math.max(0.001, pop * e)); }
        else if (bounce < 1) { bounce = Math.min(1, bounce + dt / 0.3); node.scaling.copyFrom(scale).scaleInPlace(1 + 0.2 * Math.sin(Math.max(0, bounce) * Math.PI)); }
        if (wob < 1) { wob = Math.min(1, wob + dt / 0.4); const a = ((d.wobble * Math.PI) / 180) * Math.sin(wob * 0.4 * 20) * (1 - wob); node.rotationQuaternion = base.multiply(Quaternion.RotationAxis(Vector3.Forward(), a)); }
        else if (node.rotationQuaternion && wob === 1) { node.rotationQuaternion.copyFrom(base); wob = 2; }
        if (locked || delay > 0 || all.ended || !node.isEnabled()) { delay = Math.max(0, delay - dt); return; }
        if (!touching()) { t = Math.min(t, d.interval * 0.6); g = 0; return; } // (pushing again hits soon)
        t += dt;
        if (d.grindEvery > 0 && (g += dt) >= d.grindEvery && t < d.interval) {
          g = 0; const p = all.player!.getAbsolutePosition(), dx = p.x - cx, dz = p.z - cz, l = Math.hypot(dx, dz) || 1;
          const at = new Vector3(cx + (dx / l) * Math.min(hx, hz), center.y * 2 - 0.1, cz + (dz / l) * Math.min(hx, hz));
          if (d.grindFx) ctx.act.fire(d.grindFx, at); if (d.grindSound) all.sound(d.grindSound, at);
        }
        if (t < d.interval) return; t = 0; g = 0;
        const broke = doHit(null); all.onPush?.(broke); // (not onPush?.(doHit()): without a kick the hit itself was skipped)
      },
    };
    all.mineables.set(path, comp);
    return comp;
  },
};

// ---- a grid of things on an object (a counter's items, a pile's bills): `columns` × `rows` a layer, layers upward,
// `spacing` apart (`rowSpacing` between rows when set: 009's bill pile is 1.15 × 0.7), `layer` high, from a point
// `offsetY` above the object, turned with it (its own scale left out)
export interface GridDef { columns: number; rows: number; spacing: number; rowSpacing?: number; layer: number; offsetY: number }
class Grid {
  readonly holder: TransformNode;
  readonly items: TransformNode[] = [];
  /** each item's kind (a counter's: what customers buy, for the counts by kind) */
  readonly kinds: string[] = [];
  incoming = 0;
  constructor(owner: TransformNode, scene: Scene, readonly g: GridDef, name: string) {
    owner.computeWorldMatrix(true);
    this.holder = new TransformNode(name, scene);
    const at = owner.getAbsolutePosition(), q = owner.absoluteRotationQuaternion;
    this.holder.position.set(at.x, at.y + g.offsetY, at.z);
    this.holder.rotationQuaternion = Quaternion.FromEulerAngles(0, q.toEulerAngles().y, 0);
  }
  local(i: number) {
    const per = Math.max(1, this.g.columns * this.g.rows), l = Math.floor(i / per), r = i % per, c = r % Math.max(1, this.g.columns), w = Math.floor(r / Math.max(1, this.g.columns));
    return new Vector3((c - (this.g.columns - 1) / 2) * this.g.spacing, l * this.g.layer, (w - (this.g.rows - 1) / 2) * (this.g.rowSpacing || this.g.spacing));
  }
  world(i = this.items.length + this.incoming) { return Vector3.TransformCoordinates(this.local(i), this.holder.computeWorldMatrix(true)); }
  put(n: TransformNode, kind = "") { n.parent = this.holder; n.position.copyFrom(this.local(this.items.length)); n.rotationQuaternion = Quaternion.Identity(); this.items.push(n); this.kinds.push(kind); }
  /** the top one taken off (its world place kept); `lastKind` its kind */
  lastKind = "";
  take(): TransformNode | null { const n = this.items.pop() ?? null; this.lastKind = this.kinds.pop() ?? ""; if (n) { const w = n.getAbsolutePosition().clone(); n.parent = null; n.position.copyFrom(w); } return n; }
}

// ---- Counter: while the player stands within `radius` of it (or of `dropAt`), the Stack's items (of `kind`, empty: any)
// fly onto it one every `interval` s, up to `capacity`, laid in a grid on it; Customers take them from here. `solid`: a
// wall (its own colliders, else its footprint)
// `onColor`: the drop spot's sprites in that colour while the player stands on it (009's squares turn green); empty: as they are
export interface CounterDef extends GridDef { kind: string; capacity: number; radius: number; interval: number; dropAt: string; solid: boolean; sound: string; onColor?: string }
const COUNTER: ComponentType<CounterDef> = {
  defaults: { kind: "", capacity: 24, radius: 2.5, interval: 0.08, dropAt: "", columns: 2, rows: 2, spacing: 0.5, rowSpacing: 0, layer: 0.35, offsetY: 1, solid: true, sound: "", onColor: "" },
  create(path, d, ctx, all) {
    const here = ctx.node(path); if (!here) return null;
    footprint(path, here, ctx, d.solid); // (a wall: the player stops at it)
    const drop = (d.dropAt ? ctx.node(d.dropAt) : null) ?? here, grid = new Grid(here, ctx.scene, d, `${path}:counter`);
    let t = 0; const at = new Vector3();
    // the drop spot's sprites (unlit, their image as opacity) and copies in `onColor`, swapped while the player is on it
    const tint = /^#[0-9a-f]{6}$/i.test(d.onColor ?? "") ? Color3.FromHexString(d.onColor!) : null;
    const marks = tint && d.dropAt ? drop.getChildMeshes(false).filter((m) => m.material instanceof StandardMaterial && (m.material as StandardMaterial).opacityTexture).map((m) => {
      const own = m.material as StandardMaterial, on = own.clone(`${own.name}:on`) as StandardMaterial; on.emissiveTexture = null; on.diffuseTexture = null; on.emissiveColor = tint.clone(); // flat (unlitSprite: tint × image)
      return { m, own, on };
    }) : [];
    let onIt = false;
    return {
      type: "Counter", path, grid,
      get count() { return grid.items.length; },
      /** where a helper stands to unload, and how near */
      get spot() { return drop.getAbsolutePosition(); }, radius: d.radius,
      /** an item a helper brings (from its stack): false when it is full */
      receive(n: TransformNode, kind: string) {
        if (grid.items.length + grid.incoming >= d.capacity) return false;
        const from = n.getAbsolutePosition().clone(), slot = grid.items.length + grid.incoming; grid.incoming++;
        n.parent = null; n.position.copyFrom(from);
        all.fly(n, from, () => grid.world(slot), 0.25, 1.2, () => { grid.incoming--; grid.put(n, kind); all.emit("delivered", path); if (d.sound) all.sound(d.sound, here.getAbsolutePosition()); });
        return true;
      },
      update(dt: number) {
        const p = all.player, st = all.stack; if (!p || !st || all.ended || !here.isEnabled()) return;
        drop.getAbsolutePosition().subtractToRef(p.getAbsolutePosition(), at);
        const near = Math.hypot(at.x, at.z) <= d.radius;
        if (near !== onIt) { onIt = near; for (const k of marks) k.m.material = near ? k.on : k.own; }
        if (!near || grid.items.length + grid.incoming >= d.capacity) { t = 0; return; }
        t += dt; if (t < d.interval) return; t = 0;
        const it = st.pop(d.kind); if (!it) return;
        const from = it.node.getAbsolutePosition().clone(), slot = grid.items.length + grid.incoming; grid.incoming++;
        it.node.parent = null; it.node.position.copyFrom(from);
        all.fly(it.node, from, () => grid.world(slot), 0.25, 1.2, () => { grid.incoming--; grid.put(it.node, it.kind); all.emit("delivered", path); if (d.sound) all.sound(d.sound, here.getAbsolutePosition()); });
      },
    } as Component & { grid: Grid; readonly count: number; readonly spot: Vector3; radius: number; receive(n: TransformNode, kind: string): boolean };
  },
};

// ---- Station: a place that works on items one at a time per slot (a feeder, a shower, a dryer, an oven): an item of
// `takes` put in (from the player's Stack within `radius`, by a Helper, or handed over by Customers) lies on one of its
// `spots` (else in a row on it) for `time` s, then waits there as `gives` until it is taken: by the player (`toPlayer`,
// its Stack taking that kind), a Helper fetching from it, or its owner (Customers' drop-off). While it works: its `fx`
// objects on, its Animator (`animator`, empty: its own) `busyParam` true or its `busyState` playing (`idleState` after),
// the item's own Animator `itemParam` true (an item that is a scene object: Customers' pets), and a bar filling over it.
// A drop place (time 0, `gives` empty): `takeAfter` s of standing in its radius before it takes off the player, and
// `backAfterLeave` so what it took is not handed straight back (nor what it gave taken again) until the player has left
export interface StationDef {
  /** the items on its spots this far up from each spot (a cushion's top; 0: on the spot) */
  spotY?: number;
  takes: string; gives: string; time: number; slots: number; spots: string[]; radius: number; interval: number;
  fromPlayer: boolean; toPlayer: boolean; animator: string; busyParam: string; busyState: string; idleState: string;
  itemParam: string; fx: string[]; sound: string; doneSound: string; spacing: number; offsetY: number; bar: boolean; barHeight: number;
  /** slots without spots in a grid `columns` across (X), its rows `rowGap` apart along Z (0: `spacing`); 0: one row */
  columns?: number; rowGap?: number;
  /** the bar's fill picture (assets/ui; empty: a flat colour by how far it is) */
  /** an FX object or effects fired at the item as its work is finished; the item hops `doneHop` u then (0: no hop) */
  doneFx: string; doneHop: number;
  /** an effect fired at each finished item lying here every `lyingFxEvery` s, `lyingFxHeight` u over it (a sleeping
   *  pet's Zzz, found 2026-12-10); empty: none */
  lyingFx?: string; lyingFxEvery?: number; lyingFxHeight?: number;
  /** as an item's work is finished, a copy of `leaveItem` (hidden from the start) is left on the ground (a pet's mess
   * after its meal): by chance `leaveChance` (0–1), at `leaveAt` (empty: under the item) `leaveSpread` u around, of
   * kind `leaveKind` (empty: the object's name); it lies there until the player comes within `leavePickup` with it on
   * screen, then flies onto the Stack (a Sell Point taking its kind pays for it). None is left while `leaveMax` of its
   * kind lie about already */
  leaveItem?: string; leaveKind?: string; leaveChance?: number; leaveAt?: string; leaveSpread?: number; leavePickup?: number; leaveMax?: number;
  barImage: string;
  /** the bar's width in u (its height a seventh of it); found 2026-12-14: 1.2 was wider than a pet's request bubble the bar sits in */
  barWidth?: number;
  /** the bar over the item lying here (its place across), not over the object's centre (found 2026-12-14: a pet seated
   *  off the machine's centre had its request bubble beside the bar) */
  barOverItem?: boolean;
  /** the Supply bar's width in u (empty: 1), a small gauge on the machine's body with a low Supply height (found 2026-12-14) */
  supplyWidth?: number;
  /** s the player stands within `radius` before it takes off the player's Stack (0: at once) */
  takeAfter: number;
  /** after it takes from the player it gives nothing back to them (after it gives, takes nothing) until they leave its radius */
  backAfterLeave: boolean;
  /** the service it does, by its name in Customers' Services (Unity's MachineConfig service): it takes a pet only while
   * the pet's order wants it, its prerequisites started; done, it is crossed off the order (empty: no orders) */
  service?: string;
  /** it takes a pet only when everything its order wants is done (the pickup) */
  orderDone?: boolean;
  /** Only finished pets (found 2026-12-11: a pet still waiting for a service would not go to the playground): it takes
   *  a pet only once its order is done, an asked-for one too (that one goes to the pickup) */
  finishedOnly?: boolean;
  /** Only unfinished pets (found 2026-12-11: a waiting spot for pets with services still to do): it takes a pet only while
   *  its order still wants something */
  unfinishedOnly?: boolean;
  /** closed (a broken toy, a machine out of order; set by When → Do while it plays): it takes nothing, pulls nothing,
   * and what plays on it leaves now */
  closed?: boolean;
  /** when the work runs: "always" (put in, it works), "attended" (only while the player stands within its radius, or a
   * Helper unloading to it is hired: Unity's machine performs when someone is at it) */
  workWhen?: "always" | "attended";
  /** the work's time × this while the player stands within its radius (Unity's speed multiplier: 0.25 four times as fast) */
  playerSpeed?: number;
  /** Stations whose finished items it takes into a free slot on its own (Unity's playground: a pet left at the drop
   *  place goes to a free toy) */
  pullFrom?: string[];
  /** the item's `itemParam` and this object's busy state last until the item is taken, not only while it works (a toy:
   *  the pet plays on it until it is fetched) */
  playUntilTaken?: boolean;
  /** Roam (Unity's playground, its pets' WanderBehaviour): its finished items do not lie on their slots but walk about
   *  inside the Box Collider of the object `roamArea` (an area: off the Wall layer), to a new spot every `roamEvery` s or so at `roamSpeed`
   *  u/s, round walls and obstacles (the walkers' grid); the player takes one within `radius` of it, a Helper walks to the
   *  one it fetches (empty: they lie on their slots) */
  roamArea?: string; roamSpeed?: number; roamEvery?: number;
  /** Quarrel (the reference's garden: patients quarrel; found 2026-12-11): every `quarrelEvery` s or so (0: never) two
   *  roaming items near each other stop and face each other, `quarrelParam` on their Animator, `quarrelFx` above them each
   *  second; the player within `quarrelCalm` m ends it (`calmFx` over them), else it ends after `quarrelFor` s and each loses
   *  `quarrelLoss` of the Station's Meter. The Meter does not fill while they quarrel */
  quarrelEvery?: number; quarrelFor?: number; quarrelParam?: string; quarrelFx?: string; calmFx?: string; quarrelCalm?: number; quarrelLoss?: number;
  /** only items whose order is finished roam (a pet waiting for its owner); one still wanting a service lies on its slot,
   *  where the player and the staff find it at once */
  roamFinished?: boolean;
  /** pulls only items whose order is finished (a toy plays with pets waiting for their owner, not one still to serve) */
  pullFinished?: boolean;
  /** an item's Animator parameter while it walks (roaming, walking in) and its value then (Unity's cat Blend Tree's
   *  moveAmount: 1 walk, 2 run); 0 when it stops */
  moveParam?: string; moveValue?: number;
  /** Walk in (Unity's toy: the pet walks up, then jumps on): an item pulled from another Station walks to `jumpFrom` u
   *  short of its slot at `walkSpeed` u/s, then jumps on in an arc `jumpHeight` high over `jumpTime` s, its Animator's
   *  `jumpParam` on meanwhile (0 speed: it flies straight there) */
  walkSpeed?: number; jumpFrom?: number; jumpHeight?: number; jumpTime?: number; jumpParam?: string;
  /** Play for (Unity's: a pet plays until it tires): s a finished item pulled here stays before it jumps down `jumpFrom` u
   *  off and goes back to the Station it came from (roaming there again); no Station pulls it for `restFor` s after
   *  (0: it stays until taken) */
  playFor?: number; restFor?: number;
  /** Need (Unity's cat stats: a pet plays until it tires, rests until it is fresh): an item's meter by name ("tired", 0 …
   *  1, 0 for one never set) changed by `needRate` a second while it is done here (+ on a play toy, − on a rest toy, −
   *  while it roams here). This Station pulls only items whose meter is `needMin` … `needMax`; an item it pulled leaves as
   *  Play for does once the meter reaches `needLeave` (rising: at or over it, falling: at or under it), Play for's timer
   *  not used then. `together`: the meter moves only while every slot holds one (Unity's seesaw waits for its second cat) */
  need?: string; needRate?: number; needMin?: number; needMax?: number; needLeave?: number; together?: boolean;
  /** a meter of the item's (by name: "joy") filling while it lies here, from empty to full in `meterTime` s, kept with the
   *  item from one Station to the next (a pet playing on one toy, then another); a bar `meterHeight` u over each slot's
   *  item shows it (`meterColor`, else `meterImage`; `meterLabel` across it once full), `meterFx` played at the item as it
   *  fills. Customers' Tip reads it */
  meter?: string; meterTime?: number; meterHeight?: number; meterColor?: string; meterImage?: string; meterLabel?: string; meterFx?: string;
  /** the meter's bar over each slot (off: the meter fills unseen here, a Meter Bar on the item shows it) */
  meterBar?: boolean;
  /** the meter fills only while the item roams here (its Roam Area: a pet running about the playground), not while it
   *  sits waiting (found 2026-12-11) */
  meterRoaming?: boolean;
  /** Supply (Unity's machine supplies and its SupplyLoadZone, found 2026-12-12): the kind of item it uses up, one for each
   *  item it takes (empty: none). It holds `supplyMax` uses, `supplyStart` at the start; each `supply` item the player brings
   *  within its radius adds `supplyPer` (while there is room), the item flying in. Out of uses it takes nothing; a bar
   *  `supplyHeight` u over it shows what is left (`supplyColor`, "EMPTY" across it at none), the object `supplyOut` shown
   *  while it is out */
  supply?: string; supplyMax?: number; supplyStart?: number; supplyPer?: number; supplyHeight?: number; supplyColor?: string; supplyOut?: string;
  /** the Supply bar in steps, one per use (its Max), each one lit or not (found 2026-12-14: easier to read when to refill) */
  supplySteps?: boolean;
  /** the Supply bar lying flat on the machine's top at its Bar height, `supplyForward` u toward the camera's side
   *  (found 2026-12-14: a gauge printed on the lid; off: standing, facing the camera) */
  supplyFlat?: boolean; supplyForward?: number; supplyAcross?: number;
  /** the Supply bar upright on one side of the machine ("+x", "-x", "+z", "-z", its own axes), Bar toward front u out
   *  from its centre, Bar sideways u along it (found 2026-12-14: the gauge on the machine's body); "": not on a side */
  supplySide?: string;
  /** a picture (assets/ui) in a white bubble over it, pulsing, while it is out (found 2026-12-12: the EMPTY bar alone hid
   *  under the pets' names); empty: none */
  supplyIcon?: string;
  /** Show bar: the supply's bar over it (found 2026-12-12: a bar always over a machine read as an odd gauge; off, only
   *  the Out icon tells, at none) */
  supplyBar?: boolean;
  /** Jump on from the hand (found 2026-12-12: a pet handed over flew 0.3 s, sitting, onto the machine): an item the player
   *  hands over jumps on as one walking in does: `jumpParam` on, `jumpTime` s, `jumpHeight` u, turned to where it lands */
  handJump?: boolean;
  /** Item state: the state of the item's own Animator played as its work starts (Unity's Animator.CrossFade from a
   *  script, 0.2 s), with `itemParam` still on (found 2026-12-12: the pet's Eating waited for its idle's exit time, 4.5 s,
   *  before it ate); empty: the parameter alone */
  itemState?: string;
}
/** a pet's order (Customers with Services): what it wants, what is done, what it costs */
export interface PetOrder { wants: string[]; started: Set<string>; done: Set<string>; total: number; after: Map<string, string[]> }
/** the order `n` carries wants `service` not yet started, its prerequisites started (no order: any) */
export const orderWants = (all: Components, n: TransformNode, service: string) => {
  const o = all.orders.get(n); if (!o) return true;
  return o.wants.includes(service) && !o.started.has(service) && (o.after.get(service) ?? []).every((x) => !o.wants.includes(x) || o.started.has(x));
};
/** everything the order `n` carries wants is done (no order: done) */
export const orderFinished = (all: Components, n: TransformNode) => { const o = all.orders.get(n); return !o || o.wants.every((x) => o.done.has(x)); };
/** an item's own world size, kept from the first time a Station takes it: a slot under a stretched, turned object (a scale of 1, 1, 2)
 *  would otherwise leave it stretched for good (setParent keeps the world matrix, the stretch included) */
const itemScale = new WeakMap<TransformNode, Vector3>();
const ownScale = (nd: TransformNode) => { let v = itemScale.get(nd); if (!v) { nd.computeWorldMatrix(true); v = nd.absoluteScaling.clone(); itemScale.set(nd, v); } return v; };
/** `nd` taken out of its parent at its world place and turn, at its own size */
const detachItem = (nd: TransformNode) => {
  const sc = ownScale(nd); nd.computeWorldMatrix(true);
  const w = nd.getAbsolutePosition().clone(), r = nd.absoluteRotationQuaternion.clone();
  nd.parent = null; nd.position.copyFrom(w); nd.rotationQuaternion = r; nd.scaling.copyFrom(sc); return w;
};
/** `nd` put on `place`, unturned, at its own world size */
const layItem = (nd: TransformNode, place: TransformNode) => {
  const sc = ownScale(nd); nd.parent = place; place.computeWorldMatrix(true); const ps = place.absoluteScaling;
  nd.position.setAll(0); nd.rotationQuaternion = Quaternion.Identity(); nd.scaling.set(sc.x / (ps.x || 1), sc.y / (ps.y || 1), sc.z / (ps.z || 1));
};
/** a Station as others use it: Helpers (fetch / unload), Customers (hand over, collect) */
export type StationC = Component & {
  readonly spot: Vector3; readonly radius: number; readonly interval: number; readonly left: boolean; readonly free: number;
  /** the kind it takes (empty: any; kinds with commas: the first is what Customers hand over) */
  readonly takes: string;
  accepts(kind: string): boolean;
  receive(n: TransformNode, kind: string): boolean;
  /** Supply: the kind it uses up ("" none), the uses left (Infinity: none set); `supplyIn` takes one supply item in
   *  (false: not its kind, or full) */
  readonly supplyKind?: string; readonly supplyLeft?: number; supplyIn?(n: TransformNode, kind: string): boolean;
  /** (`from`: a roaming Station hands over the finished item nearest there) */
  give(st: ItemStack, quiet?: boolean, want?: (n: TransformNode, kind: string) => boolean, from?: Vector3): boolean;
  /** where a taker goes for a finished item that `want` takes, coming from `from` (a roaming one's place; else `spot`) */
  spotFor(want: ((n: TransformNode, kind: string) => boolean) | undefined, from: Vector3): Vector3;
  /** `n` (of `kind`) taken in finished where it stands, roaming from there (false: it does not roam, or no free slot) */
  adopt(n: TransformNode, kind: string): boolean;
  /** `n` finished and lying here */
  ready(n: TransformNode): boolean;
  /** the service it does ("": none) */
  readonly service: string;
  /** it takes `n` (of `kind`) now: its kind, a free slot, the pet's order */
  acceptsItem(n: TransformNode, kind: string): boolean;
  /** a finished item lies here that `want` takes */
  leftFor(want: (n: TransformNode, kind: string) => boolean): boolean;
  /** the kind `n` is here ("": not here) */
  kindOf(n: TransformNode): string;
  /** `n` (finished) taken off, its world place kept; false when it is not here or not finished */
  release(n: TransformNode): boolean;
  /** a finished item that `want` takes, taken off (its world place kept) and handed over; null when none */
  pass(want: (n: TransformNode, kind: string) => boolean): { node: TransformNode; kind: string } | null;
};
/** an item's rest after it played (Play for): no Station pulls it before this time (game s, `Components.clock`) */
const restUntil = new WeakMap<TransformNode, number>();
/** the Station an item was pulled from (it goes back there after it played) */
const pulledFrom = new WeakMap<TransformNode, string>();
const STATION: ComponentType<StationDef> = {
  defaults: { takes: "", gives: "", time: 5, slots: 1, spots: [], radius: 2, interval: 0.2, fromPlayer: true, toPlayer: true, animator: "", busyParam: "", busyState: "", idleState: "", itemParam: "", fx: [], sound: "", doneSound: "", spacing: 0.7, offsetY: 1, columns: 0, rowGap: 0, bar: true, barHeight: 2.2, barImage: "", takeAfter: 0, backAfterLeave: false, service: "", orderDone: false, workWhen: "always", playerSpeed: 1, doneFx: "", doneHop: 0, pullFrom: [], playUntilTaken: false, meter: "", meterTime: 10, meterHeight: 1, meterColor: "", meterImage: "", meterLabel: "MAX", meterFx: "", leaveItem: "", leaveKind: "", leaveChance: 1, leaveAt: "", leaveSpread: 0.8, leavePickup: 1, leaveMax: 3, roamArea: "", roamSpeed: 2, roamEvery: 5, moveParam: "", moveValue: 1, walkSpeed: 0, jumpFrom: 1, jumpHeight: 1.5, jumpTime: 0.5, jumpParam: "", playFor: 0, restFor: 10, roamFinished: false, pullFinished: false, meterBar: true, meterRoaming: false, need: "", needRate: 0, needMin: 0, needMax: 1, needLeave: 1, together: false, quarrelEvery: 0, quarrelFor: 8, quarrelParam: "", quarrelFx: "", calmFx: "", quarrelCalm: 1.5, quarrelLoss: 0.2, supply: "", supplyMax: 10, supplyStart: 10, supplyPer: 2, supplyHeight: 2.6, supplyColor: "#3fb4ff", supplyOut: "", supplyIcon: "", supplyBar: true, handJump: false, itemState: "" },
  create(path, d, ctx, all) {
    const here = ctx.node(path); if (!here) return null;
    // what a finished item leaves behind (a template, hidden)
    const leaveTpl = d.leaveItem ? ctx.node(d.leaveItem) ?? null : null; leaveTpl?.setEnabled(false);
    if (d.leaveItem && !leaveTpl) console.warn(`[components] ${path}: no object ${d.leaveItem} to leave behind`);
    const leaveKind = d.leaveKind || leaveTpl?.name || "item", leaveAt = d.leaveAt ? ctx.node(d.leaveAt) ?? null : null;
    const n = Math.max(1, Math.round(d.slots) || 1), spots = (d.spots ?? []).map((q) => (q ? ctx.node(q) : null));
    // a slot's place: its spot (else a row across the object, `spacing` apart, `offsetY` up; with `columns`, a grid of
    // that many across and its rows `rowGap` apart along Z, the first row in front)
    const row = new TransformNode(`${path}:station`, ctx.scene); row.parent = here;
    const cols = Math.max(0, Math.round(d.columns ?? 0)), across = cols > 0 ? Math.min(cols, n) : n, deep = Math.ceil(n / across);
    const places = Array.from({ length: n }, (_, i) => {
      const s = spots[i];
      // (on a spot, `spotY` up from it: a cushion's top, found 2026-12-14: pets sat inside the waiting poufs)
      if (s && d.spotY) { const k = new TransformNode(`${path}:spot${i}`, ctx.scene); k.parent = s; k.position.y = d.spotY / (s.absoluteScaling.y || 1); return k; }
      if (s) return s;
      const c = i % across, r = Math.floor(i / across);
      const k = new TransformNode(`${path}:slot${i}`, ctx.scene); k.parent = row;
      k.position.set((c - (across - 1) / 2) * d.spacing, d.offsetY, ((deep - 1) / 2 - r) * (d.rowGap || d.spacing)); return k;
    });
    // (a slot's item on the move: `w` its walk (roaming, walking in), `next` s to its next roam, `moving` its move
    // parameter set, `then` what follows its walk in, `walkT` s it has walked in, `play` s it has played)
    type Slot = { node: TransformNode | null; kind: string; t: number; state: "empty" | "in" | "work" | "done"; fight?: boolean; hop?: number; base?: Vector3; w?: Walker; next?: number; moving?: boolean; then?: () => void; walkT?: number; play?: number; fxT?: number };
    const slots: Slot[] = places.map(() => ({ node: null, kind: "", t: 0, state: "empty" }));
    const anim = d.animator || path;
    let busy: boolean | null = null, t = 0, bar: HpBar | null = null;
    // the player's visit: how long they have stood in its radius, and which way the last hand-over went ("" since they came)
    let stay = 0, last: "" | "took" | "gave" = "", pullT = 0, roamT = 0;
    if (d.bar && d.time > 0) bar = new HpBar(ctx.scene, `${path}:bar`, here, d.barHeight, d.barWidth || 1.2, d.barImage ? ctx.uiUrls[d.barImage] : undefined);
    // the meter: a bar over each slot's item
    const need = (d.need ?? "").trim();
    const meter = (d.meter ?? "").trim(), meterBars = places.map((pl, i) => {
      if (!meter || d.meterBar === false) return null;
      const b = new HpBar(ctx.scene, `${path}:meter${i}`, pl, d.meterHeight ?? 1, 0.9, d.meterImage ? ctx.uiUrls[d.meterImage] : undefined); b.color = d.meterColor ?? ""; return b;
    });
    // (`takes` may list kinds with commas: a pickup taking a pet at any stage)
    const kinds = (d.takes ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const takesKind = (k: string) => !kinds.length || kinds.includes(k);
    // the pet's order: this service wanted, or (the pickup) all of it done
    const service = (d.service ?? "").trim();
    // Supply: the uses it has left (none set: no end), its bar, the object shown while it is out
    const supply = (d.supply ?? "").trim(), supMax = Math.max(1, d.supplyMax ?? 10);
    let stock = supply ? Math.min(supMax, Math.max(0, d.supplyStart ?? supMax)) : Infinity;
    const supBar = supply && d.supplyBar !== false ? new HpBar(ctx.scene, `${path}:supply`, here, d.supplyHeight ?? 2.6, d.supplyWidth || 1.0) : null; if (supBar) { supBar.color = d.supplyColor ?? ""; supBar.steps = d.supplySteps ? Math.max(1, Math.round(d.supplyMax ?? 10)) : 0;  if (d.supplyFlat || d.supplySide) { supBar.flat = d.supplyForward ?? 0; supBar.flatAcross = d.supplyAcross ?? 0; supBar.side = d.supplySide ?? ""; }}
    const supOut = supply && d.supplyOut ? ctx.node(d.supplyOut) : null; supOut?.setEnabled(false);
    // (its bubble: a white rounded square with the picture, over the bar)
    // (`supFit` again each frame it shows: a machine bought pops up from a scale of 0, which put it out of sight)
    let supIc: Mesh | null = null, supPulse = 0, supFit = () => {};
    const supUrl = supply && d.supplyIcon ? ctx.uiUrls[d.supplyIcon] : undefined;
    if (supUrl) {
      const tex = new DynamicTexture(`${path}:supplyIcon`, { width: 128, height: 128 }, ctx.scene, false), g = tex.getContext() as CanvasRenderingContext2D;
      const draw = (im?: HTMLImageElement) => {
        g.clearRect(0, 0, 128, 128); g.beginPath(); g.roundRect(4, 4, 120, 120, 26); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 5; g.strokeStyle = "rgba(43,29,18,.85)"; g.stroke();
        if (im) g.drawImage(im, 22, 22, 84, 84); tex.update(true);
      };
      draw(); const im = new Image(); im.onload = () => draw(im); im.src = supUrl;
      const hold = new TransformNode(`${path}:supplyIconAt`, ctx.scene); hold.parent = here;
      supIc = CreatePlane(`${path}:supplyIcon`, { size: 0.75 }, ctx.scene); supIc.parent = hold;
      supIc.material = unlitSprite(`${path}:supplyIcon`, ctx.scene, tex); supIc.billboardMode = Mesh.BILLBOARDMODE_ALL; supIc.isPickable = false; supIc.renderingGroupId = 1; supIc.setEnabled(false);
      // (its owner's scale left out, as the bars)
      const fit = () => { here.computeWorldMatrix(true); const sc = here.absoluteScaling; hold.position.y = ((d.supplyHeight ?? 2.6) + 0.6) / (sc.y || 1); hold.scaling.set(1 / (sc.x || 1), 1 / (sc.y || 1), 1 / (sc.z || 1)); };
      supFit = fit;
    }
    const supplyIn = (nd: TransformNode, kind: string) => {
      if (!supply || kind !== supply || stock >= supMax || !here.isEnabled()) return false;
      stock = Math.min(supMax, stock + Math.max(1, d.supplyPer ?? 2)); const from = detachItem(nd);
      all.fly(nd, from, () => here.getAbsolutePosition().add(new Vector3(0, 0.8, 0)), 0.3, 1.2, () => nd.dispose());
      all.emit("supplied", path); return true;
    };
    const takesItem = (nd: TransformNode, k: string) => !d.closed && stock > 0 && takesKind(k) && (!service || orderWants(all, nd, service)) && (!d.orderDone || orderFinished(all, nd) || all.demanded.has(nd)) && (!d.finishedOnly || orderFinished(all, nd)) && (!d.unfinishedOnly || !orderFinished(all, nd));
    const mark = (nd: TransformNode, done: boolean) => { const o = service ? all.orders.get(nd) : undefined; if (!o || !o.wants.includes(service)) return; o.started.add(service); if (done) o.done.add(service); };
    const lay = (s: Slot, i: number) => layItem(s.node!, places[i]);
    const itemParam = (nd: TransformNode, v: boolean) => { const q = all.itemPaths.get(nd); if (d.itemParam && q) ctx.setParam(q, d.itemParam, v); };
    const itemSet = (nd: TransformNode, name: string | undefined, v: number | boolean) => { const q = all.itemPaths.get(nd); if (name && q) ctx.setParam(q, name, v); };
    // Roam: the area (its object's trigger box), a walk there round walls and obstacles
    const area = () => (d.roamArea ? ctx.zones.triggers.get(d.roamArea) ?? null : null);
    const roams = () => !!area();
    // (this item roams: Roam Finished keeps one still to serve on its slot)
    const roamsItem = (nd: TransformNode | null) => roams() && !!nd && (!d.roamFinished || orderFinished(all, nd));
    const routeTo = (nd: TransformNode, to: Vector3) => all.navGrid(ctx.zones, ctx.scene, ctx.nav).path(nd.getAbsolutePosition(), to, 0.3, []);
    const moving = (s: Slot, on: boolean) => { if (s.moving === on || !s.node) return; s.moving = on; itemSet(s.node, d.moveParam, on ? (d.moveValue ?? 1) : 0); };
    let fight: { a: Slot; b: Slot; an: TransformNode; bn: TransformNode; t: number; fx: number } | null = null;
    const endFight = (calm: boolean, lose = false) => {
      if (!fight) return; const f = fight; fight = null;
      for (const [x, n] of [[f.a, f.an], [f.b, f.bn]] as [Slot, TransformNode][]) {
        itemSet(n, d.quarrelParam, false); x.fight = false; if (x.node === n) x.next = 0.4 + Math.random() * 0.6;
        if (calm && d.calmFx) ctx.act.fire(d.calmFx, n.getAbsolutePosition().add(new Vector3(0, d.lyingFxHeight ?? 1, 0)));
        if (lose && d.meter && (d.quarrelLoss ?? 0) > 0) all.setMeter(n, d.meter, Math.max(0, all.meter(n, d.meter) - (d.quarrelLoss ?? 0)));
      }
    };
    const roamStep = (s: Slot, dt: number) => {
      const nd = s.node!, a = area()!;
      if (!s.w) { detachItem(nd); s.w = new Walker(nd); s.next ??= 0.6 + Math.random(); }
      if (!s.w.route.length) {
        moving(s, false);
        if ((s.next = (s.next ?? 0) - dt) > 0) return;
        s.next = (d.roamEvery ?? 5) * (0.6 + Math.random() * 0.8);
        const y = nd.getAbsolutePosition().y, m = 0.4;
        for (let k = 0; k < 4 && !s.w.route.length; k++) {
          const to = new Vector3(a.minX + m + Math.random() * Math.max(0, a.maxX - a.minX - 2 * m), y, a.minZ + m + Math.random() * Math.max(0, a.maxZ - a.minZ - 2 * m));
          s.w.route = routeTo(nd, to) ?? [];
        }
        return;
      }
      moving(s, true); s.w.step(dt, { speed: d.roamSpeed ?? 2, angularSpeed: 540 });
    };
    // the finished roaming item nearest `from` that `want` takes (within `r`)
    const nearestDone = (from: Vector3, r: number, want?: (n: TransformNode, kind: string) => boolean) => {
      let best: Slot | null = null, bd = r;
      for (const s of slots) {
        if (s.state !== "done" || !s.node || (d.gives && s.kind !== d.gives) || (want && !want(s.node, s.kind))) continue;
        const q = s.node.getAbsolutePosition(), dd = Math.hypot(q.x - from.x, q.z - from.z); if (dd <= bd) { bd = dd; best = s; }
      }
      return best;
    };
    // Walk in: to `jumpFrom` short of slot i, then the jump on
    const jump = (nd: TransformNode, to: () => Vector3, done: () => void) => {
      itemSet(nd, d.jumpParam, true);
      const w = new Walker(nd); w.face(to());
      all.fly(nd, nd.getAbsolutePosition().clone(), to, Math.max(0.05, d.jumpTime ?? 0.5), d.jumpHeight ?? 1.5, () => { itemSet(nd, d.jumpParam, false); done(); });
    };
    const walkStep = (s: Slot, i: number, dt: number) => {
      const nd = s.node!; s.walkT = (s.walkT ?? 0) + dt;
      if (s.w!.route.length && s.walkT < 20) { moving(s, true); s.w!.step(dt, { speed: d.walkSpeed ?? 1, angularSpeed: 540 }); return; }
      moving(s, false); s.w = undefined; s.walkT = undefined; const then = s.then; s.then = undefined;
      jump(nd, () => places[i].getAbsolutePosition(), () => then?.());
    };
    const start = (s: Slot, i: number) => {
      lay(s, i); s.t = 0; mark(s.node!, d.time <= 0);
      if (d.time <= 0) { s.state = "done"; s.kind = d.gives || s.kind; all.emit("processed", path); return; }
      s.state = "work"; itemParam(s.node!, true);
      if (d.itemState) { const q = all.itemPaths.get(s.node!); if (q) ctx.act.clip(q, d.itemState, undefined, 0.2); }
    };
    const put = (nd: TransformNode, kind: string, walk = false) => {
      const i = slots.findIndex((s) => s.state === "empty"); if (i < 0 || !takesItem(nd, kind)) return false;
      const s = slots[i]; s.node = nd; s.kind = kind; s.state = "in"; if (supply) stock--;
      const from = detachItem(nd);
      const landed = () => { start(s, i); if (d.sound) all.sound(d.sound, here.getAbsolutePosition()); all.emit("delivered", path); };
      if (walk && (d.walkSpeed ?? 0) > 0) {
        // (walked in on the ground: to `jumpFrom` short of the slot, on the item's side, at its own height)
        const pl = places[i].getAbsolutePosition(), dx = from.x - pl.x, dz = from.z - pl.z, l = Math.hypot(dx, dz) || 1, j = Math.min(d.jumpFrom ?? 1, l);
        const to = new Vector3(pl.x + (dx / l) * j, from.y, pl.z + (dz / l) * j);
        s.w = new Walker(nd); s.w.route = routeTo(nd, to) ?? [to]; s.walkT = 0; s.then = landed;
      } else if (d.handJump) jump(nd, () => places[i].getAbsolutePosition(), landed);
      else all.fly(nd, from, () => places[i].getAbsolutePosition(), 0.3, 1.2, landed);
      return true;
    };
    // the work finished: its FX at the item, and the item's hop (a parabola over HOP s, squashed as it lands)
    const HOP = 0.4;
    const finished = (s: Slot) => {
      const nd = s.node; if (!nd) return;
      if (d.doneFx) ctx.act.fire(d.doneFx, nd.getAbsolutePosition().clone());
      if (d.doneHop > 0) { s.hop = 0; s.base = nd.scaling.clone(); }
      if (leaveTpl && Math.random() < (d.leaveChance ?? 1) && all.lyingOf(leaveKind) < (d.leaveMax ?? 3)) {
        // from just above the ground there (the Station's own height: its object stands on the floor), out `leaveSpread`
        const at = (leaveAt ?? nd).getAbsolutePosition(), y = leaveAt ? at.y : here.getAbsolutePosition().y;
        all.drop(leaveTpl, leaveKind, new Vector3(at.x, y + 0.3, at.z), d.leavePickup ?? 1, { spread: d.leaveSpread ?? 0.8, hop: 0.8, flight: 0.45, wait: true });
        all.emit("leftBehind", path);
      }
    };
    const hopping = (s: Slot, dt: number) => {
      if (s.hop === undefined || !s.node || !s.base) return;
      s.hop = Math.min(1, s.hop + dt / HOP); const k = s.hop, nd = s.node, ps = nd.parent instanceof TransformNode ? nd.parent.absoluteScaling.y || 1 : 1;
      nd.position.y = (4 * d.doneHop * k * (1 - k)) / ps;
      const sq = 1 + 0.18 * Math.sin(Math.PI * Math.min(1, k * 1.25)) * (k < 0.5 ? 1 : -1);
      nd.scaling.set(s.base.x / Math.sqrt(sq), s.base.y * sq, s.base.z / Math.sqrt(sq));
      if (k >= 1) { nd.position.y = 0; nd.scaling.copyFrom(s.base); s.hop = undefined; s.base = undefined; }
    };
    const takeOut = (s: Slot) => { const nd = s.node!; if (d.playUntilTaken) itemParam(nd, false); moving(s, false); s.w = undefined; s.next = undefined; s.then = undefined; s.walkT = undefined; s.play = undefined; if (s.base) nd.scaling.copyFrom(s.base); s.hop = undefined; s.base = undefined; detachItem(nd); s.node = null; s.state = "empty"; s.kind = ""; return nd; };
    const firstDone = (want?: (n: TransformNode, kind: string) => boolean) => slots.find((s) => s.state === "done" && (!d.gives || s.kind === d.gives) && (!want || want(s.node!, s.kind))) ?? null;
    const give = (st: ItemStack, quiet = false, want?: (n: TransformNode, kind: string) => boolean, from?: Vector3, slot?: Slot | null) => {
      const s = slot ?? (from && roams() ? nearestDone(from, Infinity, want) : firstDone(want)); if (!s || !here.isEnabled() || st.roomFor(s.kind) <= 0 || !st.takes(s.kind)) return false;
      const kind = s.kind, nd = takeOut(s), to = st.reserve(kind);
      all.fly(nd, nd.position.clone(), to, 0.3, 1.2, () => { st.land(kind, nd); all.count("collected", kind); all.emit("collected", path); if (d.doneSound && !quiet) all.sound(d.doneSound); });
      return true;
    };
    const at = new Vector3();
    return {
      type: "Station", path, takes: d.takes, service,
      get spot() { return here.getAbsolutePosition(); }, radius: d.radius, interval: d.interval,
      get left() { return !!firstDone(); },
      get free() { return slots.filter((s) => s.state === "empty").length; },
      get supplyLeft() { return stock; },
      supplyKind: supply,
      supplyIn: (nd: TransformNode, kind: string) => supplyIn(nd, kind),
      accepts: (kind: string) => takesKind(kind) && slots.some((s) => s.state === "empty"),
      acceptsItem: (nd: TransformNode, kind: string) => here.isEnabled() && takesItem(nd, kind) && slots.some((s) => s.state === "empty"),
      leftFor: (want: (n: TransformNode, kind: string) => boolean) => !!firstDone(want),
      receive: (nd: TransformNode, kind: string) => here.isEnabled() && put(nd, kind),
      give,
      ready: (nd: TransformNode) => slots.some((s) => s.node === nd && s.state === "done"),
      kindOf: (nd: TransformNode) => slots.find((s) => s.node === nd)?.kind ?? "",
      release: (nd: TransformNode) => { const s = slots.find((x) => x.node === nd && x.state === "done"); if (!s) return false; takeOut(s); return true; },
      spotFor: (want: ((n: TransformNode, kind: string) => boolean) | undefined, from: Vector3) => (roams() ? nearestDone(from, Infinity, want)?.node?.getAbsolutePosition() : null) ?? here.getAbsolutePosition(),
      adopt: (nd: TransformNode, kind: string) => {
        const s = here.isEnabled() && roamsItem(nd) ? slots.find((x) => x.state === "empty") : undefined; if (!s) return false;
        s.node = nd; s.kind = kind; s.state = "done"; s.next = 0.3 + Math.random() * 0.5; return true;
      },
      pass: (want: (n: TransformNode, kind: string) => boolean) => { if (!here.isEnabled()) return null; const s = firstDone(want); if (!s) return null; const kind = s.kind; return { node: takeOut(s), kind }; },
      update(dt: number) {
        if (!here.isEnabled()) return;
        // a free slot: a finished item from a Station it pulls from (each `interval`)
        if (!d.closed && d.pullFrom?.length && slots.some((s) => s.state === "empty") && (pullT += dt) >= d.interval) {
          pullT = 0;
          // (not one resting after it played)
          const rested = (nd: TransformNode) => (restUntil.get(nd) ?? 0) <= all.clock;
          // (and, with a Need, one whose meter is in this Station's range: a fresh pet to a play toy, a tired one to a rest toy)
          const needs = (nd: TransformNode) => { if (!need) return true; const v = all.meter(nd, need); return v >= (d.needMin ?? 0) - 1e-6 && v <= (d.needMax ?? 1) + 1e-6; };
          for (const q of d.pullFrom) {
            const src = q ? all.get<StationC>(q, "Station") : null; const it = src?.pass((nd, k) => takesItem(nd, k) && rested(nd) && needs(nd) && (!d.pullFinished || orderFinished(all, nd)));
            if (it) { pulledFrom.set(it.node, q); if (!put(it.node, it.kind, true)) { if (!src!.adopt(it.node, it.kind)) src!.receive(it.node, it.kind); } break; }
          }
        }
        // items on the move: walking in, roaming
        slots.forEach((s, i) => { if (!s.node) return; if (s.state === "in" && s.w) walkStep(s, i, dt); else if (s.state === "done" && s.hop === undefined && !s.fight && roamsItem(s.node)) roamStep(s, dt); });
        // Quarrel: two roaming items near each other, now and then
        if ((d.quarrelEvery ?? 0) > 0 && roams()) {
          const pos = (x: Slot) => x.node!.getAbsolutePosition();
          if (fight && (!fight.a.node || !fight.b.node || fight.a.state !== "done" || fight.b.state !== "done" || fight.a.node !== fight.an || fight.b.node !== fight.bn || all.ended)) endFight(false);
          if (fight) {
            fight.t += dt; fight.fx -= dt;
            const m = pos(fight.a).add(pos(fight.b)).scale(0.5), pl = all.player;
            const calm = !!pl && Math.hypot(pl.getAbsolutePosition().x - m.x, pl.getAbsolutePosition().z - m.z) <= (d.quarrelCalm ?? 1.5);
            if (calm) endFight(true);
            else if (fight.t >= (d.quarrelFor ?? 8)) endFight(false, true);
            else if (fight.fx <= 0 && d.quarrelFx) { fight.fx = 1; for (const x of [fight.a, fight.b]) ctx.act.fire(d.quarrelFx, pos(x).add(new Vector3(0, d.lyingFxHeight ?? 1, 0))); }
          } else if (!all.ended && Math.random() < dt / (d.quarrelEvery ?? 30)) {
            const free = slots.filter((x) => x.state === "done" && !!x.node && x.hop === undefined && !!x.w && roamsItem(x.node));
            let pair: [Slot, Slot] | null = null;
            for (let i = 0; i < free.length && !pair; i++) for (let j = i + 1; j < free.length && !pair; j++) if (pos(free[i]).subtract(pos(free[j])).length() < 2.5) pair = [free[i], free[j]];
            if (pair) {
              const [a, b] = pair; fight = { a, b, an: a.node!, bn: b.node!, t: 0, fx: 0 };
              for (const [x, y] of [[a, b], [b, a]] as [Slot, Slot][]) {
                x.fight = true; x.w!.route = []; moving(x, false); itemSet(x.node!, d.quarrelParam, true);
                const p = pos(x), q = pos(y); x.node!.rotationQuaternion = Quaternion.FromEulerAngles(0, Math.atan2(q.x - p.x, q.z - p.z), 0);
              }
            }
          }
        }
        // Need: each item done here (playing, resting, roaming) moves its meter; `together`, only with every slot taken
        const rateN = need && !all.ended ? d.needRate ?? 0 : 0, settled = (s: Slot) => s.state === "done" && !!s.node && s.hop === undefined;
        if (d.lyingFx && !all.ended) for (const s of slots) {
          if (!settled(s) || s.w) { s.fxT = undefined; continue; }
          s.fxT = (s.fxT ?? Math.random() * (d.lyingFxEvery ?? 1)) + dt; if (s.fxT < (d.lyingFxEvery ?? 1)) continue; s.fxT = 0;
          for (const x of d.lyingFx.split(",").map((y) => y.trim()).filter(Boolean)) ctx.act.fire(x, s.node!.getAbsolutePosition().add(new Vector3(0, d.lyingFxHeight ?? 1, 0)));
        }
        if (rateN && (!d.together || slots.every(settled))) for (const s of slots) if (settled(s)) all.setMeter(s.node!, need, all.meter(s.node!, need) + rateN * dt);
        // Play for: an item pulled here, played long enough (or its Need's meter at `needLeave`), jumps down and goes back
        // to where it came from
        const byNeed = !!need && (d.needRate ?? 0) !== 0;
        // (Closed: each one leaves now)
        if ((d.playFor ?? 0) > 0 || byNeed || d.closed) for (const s of slots) {
          if (s.state !== "done" || !s.node || s.hop !== undefined) continue;
          const q = pulledFrom.get(s.node), src = q ? all.get<StationC>(q, "Station") : null; if (!src) continue;
          if (d.closed) { /* it leaves */ }
          else if (byNeed) { const v = all.meter(s.node, need), at = d.needLeave ?? 1; if ((d.needRate ?? 0) > 0 ? v < at - 1e-6 : v > at + 1e-6) continue; }
          else if ((s.play = (s.play ?? 0) + dt) < (d.playFor ?? 0)) continue;
          const kind = s.kind, from = here.getAbsolutePosition(), sp = src.spot, nd = takeOut(s), p0 = nd.getAbsolutePosition();
          const dx = sp.x - p0.x, dz = sp.z - p0.z, l = Math.hypot(dx, dz) || 1, j = d.jumpFrom ?? 1, g = new Vector3(p0.x + (dx / l) * j, Math.min(sp.y, from.y), p0.z + (dz / l) * j);
          pulledFrom.delete(nd);
          jump(nd, () => g, () => { restUntil.set(nd, all.clock + (d.restFor ?? 10)); if (!src.adopt(nd, kind) && !src.receive(nd, kind)) put(nd, kind); });
        }
        // the work: each item's time; done, it becomes `gives` and waits. Attended: it runs only while the player stands
        // here or a Helper unloading here is hired; the player here: `playerSpeed` × the time
        const pl = all.player, near = !!pl && !all.ended && Math.hypot(here.getAbsolutePosition().x - pl.getAbsolutePosition().x, here.getAbsolutePosition().z - pl.getAbsolutePosition().z) <= d.radius;
        const staffed = d.workWhen === "attended" && !near && all.ofType<Component & { counter?: string }>("Helper").some((c) => c.counter === path && !!ctx.node(c.path)?.isEnabled());
        const rate = d.workWhen === "attended" && !near && !staffed ? 0 : near ? 1 / Math.max(0.01, d.playerSpeed || 1) : 1;
        let working = 0, most = 0;
        for (const s of slots) if (s.state === "work") {
          s.t += dt * rate; if (rate > 0) working++; most = Math.max(most, Math.min(1, s.t / Math.max(0.01, d.time)));
          if (s.t >= d.time) { s.state = "done"; s.kind = d.gives || s.kind; if (!d.playUntilTaken) itemParam(s.node!, false); mark(s.node!, true); all.emit("processed", path); if (d.doneSound) all.sound(d.doneSound, here.getAbsolutePosition()); finished(s); }
        }
        for (const s of slots) hopping(s, dt);
        // the meter: each item lying here fills its own (paused in a game over)
        if (meter) slots.forEach((s, i) => {
          const b = meterBars[i], on = !!s.node && (s.state === "work" || s.state === "done") && !all.ended && (!d.meterRoaming || (s.state === "done" && roamsItem(s.node) && !s.fight));
          b?.mesh.setEnabled(on); if (!on) return;
          const was = all.meter(s.node!, meter), v = Math.min(1, was + dt / Math.max(0.05, d.meterTime ?? 10));
          if (v !== was) all.setMeter(s.node!, meter, v);
          if (v >= 1 && was < 1 && d.meterFx) ctx.act.fire(d.meterFx, s.node!.getAbsolutePosition().clone());
          b?.draw(v, false, v >= 1 ? (d.meterLabel ?? "MAX") : "");
        });
        const now = working > 0 || (!!d.playUntilTaken && slots.some((s) => s.state === "done"));
        if (now !== busy) {
          // (its idle state only after its work, not on its first frame on: that cut its Animator's default state, a
          // machine's appear pop, as it was unlocked; found 2026-12-11)
          const was = busy; busy = now;
          if (d.busyParam) ctx.setParam(anim, d.busyParam, now);
          if (now && d.busyState) ctx.act.clip(anim, d.busyState); else if (!now && was !== null && d.idleState) ctx.act.clip(anim, d.idleState);
          for (const q of d.fx ?? []) { const f = q ? ctx.node(q) : null; f?.setEnabled(now); }
        }
        // (paused, attended and no one there: the bar stays, its fill kept)
        const lying = slots.some((s) => s.state === "work");
        if (bar && lying && d.barOverItem) {
          const it = slots.find((s) => s.state === "work" && s.node)?.node;
          if (it) { here.computeWorldMatrix(true); const l = Vector3.TransformCoordinates(it.getAbsolutePosition(), here.getWorldMatrix().clone().invert()); bar.across(l.x, l.z); }
        }
        if (bar) { bar.mesh.setEnabled(lying && !all.ended); if (lying) bar.draw(Math.max(most, ...slots.filter((s) => s.state === "work").map((s) => Math.min(1, s.t / Math.max(0.01, d.time))))); }
        // Supply: its bar, the object shown while it is out
        if (supBar) { supBar.mesh.setEnabled(!all.ended); if (!all.ended) supBar.draw(stock / supMax, false, stock <= 0 ? "EMPTY" : ""); }
        supOut?.setEnabled(stock <= 0 && !all.ended);
        if (supIc) { const on = stock <= 0 && !all.ended; supIc.setEnabled(on); if (on) { supFit(); supPulse += dt; supIc.scaling.setAll(1 + 0.12 * Math.abs(Math.sin(supPulse * 4))); } else supPulse = 0; }
        // the player at it: hands over what it takes, takes what is done
        const p = all.player, st = all.stack; if (!p || !st || all.ended) { t = 0; stay = 0; last = ""; return; }
        here.getAbsolutePosition().subtractToRef(p.getAbsolutePosition(), at);
        const nearHere = Math.hypot(at.x, at.z) <= d.radius, back = !!d.backAfterLeave;
        // (roaming: a finished item within its radius of the player comes to them, wherever it is; not back to someone
        // who has just left one here)
        if (roams() && d.toPlayer && !(nearHere && back && last === "took") && (roamT += dt) >= d.interval) {
          roamT = 0; const s = nearestDone(p.getAbsolutePosition(), d.radius);
          if (s && give(st, false, undefined, undefined, s)) { if (nearHere) last = "gave"; return; }
        }
        if (!nearHere) { t = 0; stay = 0; last = ""; return; }
        stay += dt; t += dt; if (t < d.interval) return; t = 0;
        // (its supply first: one item a beat while it has room, flown in and gone)
        if (supply && stock < supMax) {
          const it = st.popWhere((k) => k === supply);
          if (it) { supplyIn(it.node, it.kind); return; }
        }
        if (d.toPlayer && !roams() && !(back && last === "took") && give(st)) { last = "gave"; return; }
        if (d.fromPlayer && !(back && last === "gave") && stay >= (d.takeAfter || 0) && slots.some((s) => s.state === "empty") && kinds.length) {
          const it = st.popWhere((k, nd) => takesItem(nd, k));
          if (it) { if (put(it.node, it.kind)) last = "took"; else st.push(it.kind, it.node); }
        }
      },
      dispose() { bar?.mesh.dispose(); supBar?.mesh.dispose(); supIc?.dispose(); for (const b of meterBars) b?.mesh.dispose(); },
    } as StationC;
  },
};

// ---- Service Icon (Unity's ServiceIconUI with its CatUI): an object under a pet (an Image on its world-space Canvas)
// shown by the pet's order: "wanted" while the order wants its `service` not done yet (Unity's icons), "waiting" while
// any of the order is not done, "finished" once all of it is (no order: hidden)
/** show "ordered": while the pet has an order at all (its bubble, Tyler 2026-12-09: a bubble with nothing in it, on a pet
 * not handed over yet, cluttered the shop) */
/** `meter` (a pet's meter by name, "joy") with `meterIs`: shown only while it is full or not full yet ("any": either);
 * `area` (a trigger zone, the playground) with `hideInArea`: hidden while the pet is in it, until that meter is full
 * (found 2026-12-11: a pet's bubble gave way to its joy bar in the playground, its smile shown once the bar was full) */
export interface ServiceIconDef { service: string; show: "wanted" | "waiting" | "finished" | "ordered"; meter?: string; meterIs?: "any" | "full" | "notFull" | "range";
  /** Meter Is Between: shown while meterMin ≤ the meter < meterMax (a sad face under 0.5, an angry one under 0.2; found 2026-12-11) */
  meterMin?: number; meterMax?: number; area?: string; hideInArea?: boolean }
/** a pet's object: the nearest one above `here` that is an item (a pet under its Canvas) */
const petOf = (here: TransformNode, all: Components) => { for (let q = here.parent; q; q = q.parent) if (q instanceof TransformNode && all.itemPaths.has(q)) return q; return null; };
/** inside a trigger zone's box (x and z) */
const inZone = (z: { minX: number; maxX: number; minZ: number; maxZ: number } | null | undefined, n: TransformNode) => { if (!z) return false; const a = n.getAbsolutePosition(); return a.x >= z.minX && a.x <= z.maxX && a.z >= z.minZ && a.z <= z.maxZ; };
const SERVICE_ICON: ComponentType<ServiceIconDef> = {
  defaults: { service: "", show: "wanted", meter: "", meterIs: "any", meterMin: 0, meterMax: 1, area: "", hideInArea: false },
  create(path, d, ctx, all) {
    const here = ctx.node(path); if (!here) return null;
    let pet: TransformNode | null = null;
    return {
      type: "ServiceIcon", path,
      update() {
        if (!pet) pet = petOf(here, all);
        const o = pet ? all.orders.get(pet) : undefined, finished = !!o && o.wants.every((x) => o.done.has(x));
        const m = (d.meter ?? "").trim(), full = !!pet && !!m && all.meter(pet, m) >= 1 - 1e-6;
        const meterOk = !m || !d.meterIs || d.meterIs === "any" || (d.meterIs === "range" ? !!pet && all.meter(pet, m) >= (d.meterMin ?? 0) && all.meter(pet, m) < (d.meterMax ?? 1) : d.meterIs === "full" ? full : !full);
        const areaOk = !d.hideInArea || !d.area || !pet || !inZone(ctx.zones.triggers.get(d.area), pet) || full;
        const on = !!o && meterOk && areaOk && (d.show === "ordered" ? true : d.show === "finished" ? finished : d.show === "waiting" ? !finished : o.wants.includes(d.service) && !o.done.has(d.service));
        if (here.isEnabled(false) !== on) here.setEnabled(on);
      },
    };
  },
};

// ---- Pickup (no Unity equivalent: a trigger and a script in a Unity game): an object of the scene lying about that the
// player picks up by walking near it, as a dropped item: onto the Stack as `kind`, then taken where that kind goes (a Sell
// Point that takes it: a toy shelf, a bin). For clutter to tidy up (found 2026-12-11: the garden's scattered toys)
export interface PickupDef { kind: string; radius: number }
const PICKUP: ComponentType<PickupDef> = {
  defaults: { kind: "toy", radius: 1 },
  create(path, d, ctx, all) {
    const here = ctx.node(path); if (!here) return null;
    let laid = false;
    // (found 2026-12-11: a box lying about, 0.48 m tall, was a walker's obstacle in the nav grid, read once, kept after it
    // was picked up: the bot went round the shop behind a wall) a thing to pick up is no obstacle and no ground
    all.notGround.add(here);
    return {
      type: "Pickup", path,
      update() { if (laid || !here.isEnabled()) return; laid = true; all.lay(here, (d.kind ?? "").trim() || "item", d.radius ?? 1); },
    };
  },
};

// ---- Meter Bar (no Unity equivalent here: a Filled Image driven by a script there): a pet's meter ("joy") as a bar at
// this object (under the pet), `label` across it once full; with `area`: shown only while the pet is in that trigger zone
// (the playground); `hideWhenFull`: gone once full (its smile shows instead). Found 2026-12-11
// `upright`: its object kept straight above its parent's origin as the parent leans (a carried pet; found 2026-12-14)
export interface MeterBarDef { meter: string; area: string; hideWhenFull: boolean; color: string; image: string; label: string; width: number; onlyOrdered: boolean; upright?: boolean }
const METER_BAR: ComponentType<MeterBarDef> = {
  defaults: { meter: "joy", area: "", hideWhenFull: true, color: "#ff5fa2", image: "", label: "MAX", width: 0.9, onlyOrdered: true, upright: false },
  create(path, d, ctx, all) {
    const here = ctx.node(path); if (!here) return null;
    const rest = here.position.clone(), par = here.parent as TransformNode | null;
    // (straight above, just before the draw: the parents as they are now, from the top down)
    const late = d.upright && par ? ctx.scene.onBeforeCameraRenderObservable.add(() => {
      if (!here.isEnabled()) return; const chain: TransformNode[] = []; for (let n: TransformNode | null = par; n; n = n.parent as TransformNode | null) chain.unshift(n);
      for (const n of chain) n.computeWorldMatrix(true); uprightAt(par, rest, here.position);
    }) : null;
    const bar = new HpBar(ctx.scene, `${path}:meterBar`, here, 0, d.width || 0.9, d.image ? ctx.uiUrls[d.image] : undefined); bar.color = d.color ?? "";
    let pet: TransformNode | null = null;
    return {
      type: "MeterBar", path,
      update() {
        if (!pet) pet = petOf(here, all);
        const m = (d.meter ?? "").trim(), v = pet && m ? all.meter(pet, m) : 0;
        // (a pet in someone's arms is not in the area, found 2026-12-14: the player carrying a cat by the playground showed its
        // empty bar on the player's head)
        const carried = !!pet && !!all.player && pet.isDescendantOf(all.player);
        const on = !!pet && !!m && here.isEnabled() && !all.ended && (!d.onlyOrdered || all.orders.has(pet)) && (!d.area || !carried)
          && (!d.area || inZone(ctx.zones.triggers.get(d.area), pet)) && !(d.hideWhenFull && v >= 1 - 1e-6);
        bar.mesh.setEnabled(on); if (on) bar.draw(v, false, v >= 1 - 1e-6 ? (d.label ?? "") : "");
      },
      dispose() { bar.mesh.dispose(); if (late) ctx.scene.onBeforeCameraRenderObservable.remove(late); },
    };
  },
};

// ---- Random Text (no Unity equivalent: a script picking from a list in Start is the usual way): its object's Text shows one
// of `values` (comma-separated), picked once at the start; `unique`: none twice among the objects sharing the same list
// while the list lasts (a pet's name over its bubble, found 2026-12-10: the shop's pets read as one and the same)
export interface RandomTextDef { values: string; unique: boolean; prefix: string }
const randomTaken = new WeakMap<Components, Map<string, Set<string>>>();
const RANDOM_TEXT: ComponentType<RandomTextDef> = {
  defaults: { values: "", unique: true, prefix: "" },
  create(path, d, ctx, all) {
    const list = (d.values ?? "").split(",").map((x) => x.trim()).filter(Boolean); if (!list.length) return null;
    let byList = randomTaken.get(all); if (!byList) randomTaken.set(all, (byList = new Map()));
    let taken = byList.get(d.values); if (!taken) byList.set(d.values, (taken = new Set()));
    let pool = d.unique ? list.filter((x) => !taken!.has(x)) : list; if (!pool.length) { taken.clear(); pool = list; }
    const value = pool[Math.floor(Math.random() * pool.length)]; taken.add(value);
    ctx.setText?.(path, (d.prefix ?? "") + value);
    return { type: "RandomText", path, value } as Component & { value: string };
  },
};

// ---- Label Spread (no Unity equivalent; found 2026-12-11: two pets side by side showed their names and badges over each
// other): each item's world-space label objects (its children named in `canvas`, with commas: its Canvas, a bar beside
// it) lifted together, smoothly, while they would cover another item's on the screen; the lower one on the screen keeps
// its place, the next one goes over it. The first named is where the label is; it counts while anything under them shows. `width` × `height`: the room one label takes, in units across the screen and up it
export interface LabelSpreadDef { canvas: string; width: number; height: number; speed: number }
const LABEL_SPREAD: ComponentType<LabelSpreadDef> = {
  defaults: { canvas: "Canvas", width: 1.6, height: 0.6, speed: 10 },
  create(path, d, ctx, all) {
    type Lab = { cv: TransformNode | null; parts: { n: TransformNode; y: number }[]; lift: number };
    const base = new Map<TransformNode, Lab>(), names = () => (d.canvas || "Canvas").split(",").map((x) => x.trim()).filter(Boolean);
    const right = new Vector3(), up = new Vector3(), w = new Vector3();
    return {
      type: "LabelSpread", path,
      update(dt: number) {
        const cam = ctx.scene.activeCamera; if (!cam) return;
        cam.getDirectionToRef(Vector3.Right(), right); cam.getDirectionToRef(Vector3.Up(), up);
        const upY = Math.max(0.2, up.y), list: { e: Lab; sx: number; sy: number; want: number }[] = [];
        for (const nd of all.itemPaths.keys()) {
          let e = base.get(nd);
          if (!e) { const kids = nd.getChildTransformNodes(true), parts = names().map((x) => kids.find((k) => k.name === x)).filter((k): k is TransformNode => !!k).map((n) => ({ n, y: n.position.y })); e = { cv: parts[0]?.n ?? null, parts, lift: 0 }; base.set(nd, e); }
          const cv = e.cv; if (!cv) continue;
          const shows = nd.isEnabled() && e.parts.some((x) => x.n.isEnabled() && x.n.getChildMeshes(false).some((m) => m.isEnabled() && m.isVisible && m.visibility > 0));
          if (!shows) { if (e.lift) { e.lift = 0; for (const x of e.parts) x.n.position.y = x.y; } continue; }
          nd.computeWorldMatrix(); Vector3.TransformCoordinatesToRef(new Vector3(cv.position.x, e.parts[0].y, cv.position.z), (cv.parent as TransformNode).getWorldMatrix(), w);
          list.push({ e, sx: Vector3.Dot(w, right), sy: Vector3.Dot(w, up), want: 0 });
        }
        list.sort((a, b) => a.sy - b.sy);
        const W = d.width ?? 1.6, H = d.height ?? 0.6;
        list.forEach((x, i) => {
          for (let k = 0; k < 8; k++) {
            let moved = false;
            for (let j = 0; j < i; j++) { const q = list[j]; if (Math.abs(x.sx - q.sx) < W && Math.abs(x.sy + x.want - (q.sy + q.want)) < H) { x.want = q.sy + q.want + H - x.sy; moved = true; } }
            if (!moved) break;
          }
        });
        const t = Math.min(1, dt * (d.speed ?? 10));
        for (const x of list) {
          x.e.lift += (x.want / upY - x.e.lift) * t;
          for (const q of x.e.parts) q.n.position.y = q.y + x.e.lift / ((q.n.parent as TransformNode | null)?.absoluteScaling.y || 1);
        }
      },
    };
  },
};

// ---- Dynamic Bone (Unity's asset of that name, systems/dynamicbone.ts): its Roots' bone chains jiggle as the object
// moves and animates (a chubby cat's belly and cheeks); found 2026-12-14
const DYNAMIC_BONE: ComponentType<DynamicBoneDef> = {
  defaults: { ...DYNAMIC_BONE_DEFAULTS },
  create(path, d, ctx) {
    const here = ctx.node(path); if (!here) return null;
    const roots = findRoots(here, d.roots ?? [], (p) => ctx.node(p));
    if (!roots.length) return null;
    const db = new DynamicBone(ctx.scene, here, roots, { ...DYNAMIC_BONE_DEFAULTS, ...d });
    return { type: "DynamicBone", path, particles: () => db.particles, dispose: () => db.dispose() } as never;
  },
};

// ---- Outline (Unity's UI Outline on an Image): its image again in Effect Color, Effect Distance off to the four corners,
// behind it in its Canvas: a thin line round an icon (found 2026-12-14: a pet's order icons). Effect Distance in u
export interface OutlineDef { color: string; distanceX: number; distanceY: number }
const OUTLINE: ComponentType<OutlineDef> = {
  defaults: { color: "#000000", distanceX: 0.01, distanceY: 0.01 },
  create(path, d, ctx) {
    const off = ctx.outline?.(path, d.color, d.distanceX ?? 0.01, d.distanceY ?? 0.01) ?? null; if (!off) return null;
    return { type: "Outline", path, dispose() { off(); } };
  },
};

// ---- Haptics (Supercent's Unity playables' vibrations, fx/haptics.ts): the phone taps the hand at the game's moments,
// Light or Medium, each moment its own field (None: nothing). The project has it or not (D-224: a feel change is the
// project's to ask for): put on one object, it hears every component's events. Its defaults are Lumber Chopper 005's
// and XP Hero 001's: Light on an item picked or stacked, each pay into an Unlock Pad and a hit; Medium on an unlock.
export type HapticChoice = "none" | "light" | "medium";
export interface HapticsDef {
  on: boolean;
  /** an item landed on a stack (picked up, a source's, a machine's) */ collected: HapticChoice;
  /** an item put down on a counter or a station */ delivered: HapticChoice;
  /** money picked up */ cashed: HapticChoice;
  /** each pay into an Unlock Pad */ paying: HapticChoice;
  /** an Unlock Pad paid */ padPaid: HapticChoice;
  /** an Unlock Block opened */ unlocked: HapticChoice;
  /** an item sold */ sold: HapticChoice;
  /** a Health hit */ hit: HapticChoice;
  /** a hit on a mineable (a tree's chop) */ mineHit: HapticChoice;
  /** a mineable broken */ mined: HapticChoice;
  /** a Health gone */ destroyed: HapticChoice;
}
export const HAPTIC_MOMENTS = ["collected", "delivered", "cashed", "paying", "padPaid", "unlocked", "sold", "hit", "mineHit", "mined", "destroyed"] as const;
const HAPTICS: ComponentType<HapticsDef> = {
  defaults: { on: true, collected: "light", delivered: "light", cashed: "light", paying: "light", padPaid: "medium", unlocked: "medium", sold: "none", hit: "light", mineHit: "light", mined: "none", destroyed: "none" },
  create(path, d, _ctx, all) {
    let live = true;
    // (a listener cannot be taken off: a disposed one stays quiet)
    all.on((name) => {
      if (!live || !d.on || !(HAPTIC_MOMENTS as readonly string[]).includes(name)) return;
      const k = (d as unknown as Record<string, string>)[name];
      if (k === "light" || k === "medium") haptic(k);
    });
    return { type: "Haptics", path, dispose() { live = false; } };
  },
};

// ---- Face Camera (the common Unity billboard script, `transform.LookAt(transform.position + cam.forward)` in LateUpdate):
// the object turned every frame to the camera's own turn, so a world-space Image or Text is seen flat whatever its
// parent does (a pet's service icons while it is carried). Turned just before the camera draws (Unity's LateUpdate), after
// every component and the camera have moved: turned in its update, a parent turned later in the frame (the player turning
// with a pet in its arms) left it up to 178° off, its icons swinging round the pet's head (found 2026-12-14)
// `upright`: also kept straight above its parent's origin (its place there turned only about the vertical), as the
// parent leans: a pet carried on a slot that follows the arm swung its icons ±20 px round its head (found 2026-12-14)
export interface FaceCameraDef { on: boolean; upright?: boolean }
/** a child's place `rest` (its own local place) under `par`, straight above par's origin: par's lean taken out */
function uprightAt(par: TransformNode, rest: Vector3, out: Vector3) {
  const m = par.getWorldMatrix(), sc = new Vector3(), q = new Quaternion(), t = new Vector3(); m.decompose(sc, q, t);
  const f = new Vector3(0, 0, 1).rotateByQuaternionToRef(q, new Vector3()), yaw = Math.atan2(f.x, f.z);
  const w = new Vector3(rest.x * sc.x, rest.y * sc.y, rest.z * sc.z).rotateByQuaternionToRef(Quaternion.RotationYawPitchRoll(yaw, 0, 0), new Vector3()).addInPlace(t);
  return Vector3.TransformCoordinatesToRef(w, Matrix.Invert(m), out);
}
const FACE_CAMERA: ComponentType<FaceCameraDef> = {
  defaults: { on: true, upright: false },
  create(path, d, ctx) {
    const here = ctx.node(path); if (!here) return null;
    const rest = here.position.clone();
    const inv = new Quaternion(), pq = new Quaternion(), sc = new Vector3(), chain: TransformNode[] = [];
    const face = () => {
      const cam = ctx.scene.activeCamera; if (!d.on || !cam || !here.isEnabled()) return;
      const q = cam.absoluteRotation, par = here.parent as TransformNode | null;
      // (the parents' turns as they are now, from the top down: before the draw, a parent's matrix is still last frame's;
      // its turn read from that matrix: `absoluteRotationQuaternion` stayed at its first value on a pet carried on a
      // Stack slot, so its icons turned with the player)
      if (par && "absoluteRotationQuaternion" in par) { chain.length = 0; for (let n: TransformNode | null = par; n; n = n.parent as TransformNode | null) chain.unshift(n); for (const n of chain) n.computeWorldMatrix?.(true); par.getWorldMatrix().decompose(sc, pq); Quaternion.InverseToRef(pq, inv); here.rotationQuaternion = inv.multiply(q); if (d.upright) uprightAt(par, rest, here.position); }
      else here.rotationQuaternion = q.clone();
    };
    const late = ctx.scene.onBeforeCameraRenderObservable.add(() => face());
    return {
      type: "FaceCamera", path,
      update() { face(); },
      dispose() { ctx.scene.onBeforeCameraRenderObservable.remove(late); },
    };
  },
};

// ---- Grid Layout Group (Unity's): its children that are on, laid out in a grid of `cellX` × `cellY` cells `spacingX` /
// `spacingY` apart (Unity's Constraint: a fixed column or row count, else as many as fit the rect), the block put in the
// rect (`width` × `height` around its pivot, Unity's RectTransform) by `align`; children turned on or off move up; each
// child with an image is the cell's size (Unity's Grid Layout sets its children's size)
export interface GridLayoutGroupDef { cellX: number; cellY: number; spacingX: number; spacingY: number; constraint: "flexible" | "columns" | "rows"; count: number; align: string; width: number; height: number }
const GRID_LAYOUT: ComponentType<GridLayoutGroupDef> = {
  defaults: { cellX: 100, cellY: 100, spacingX: 0, spacingY: 0, constraint: "flexible", count: 2, align: "upper left", width: 100, height: 100 },
  create(path, d, ctx) {
    const here = ctx.node(path); if (!here) return null;
    const sized = new WeakMap<TransformNode, { w: number; h: number; base: Vector3 }>();
    return {
      type: "GridLayoutGroup", path,
      update() {
        const kids = here.getChildren((n) => n instanceof TransformNode && n.isEnabled(false), true) as TransformNode[]; if (!kids.length) return;
        const fit = Math.max(1, Math.floor((d.width + d.spacingX) / Math.max(1e-4, d.cellX + d.spacingX)));
        const k = Math.max(1, Math.round(d.count) || 1);
        const cols = Math.min(kids.length, d.constraint === "columns" ? k : d.constraint === "rows" ? Math.ceil(kids.length / k) : fit), rows = Math.ceil(kids.length / cols);
        const bw = cols * d.cellX + (cols - 1) * d.spacingX, bh = rows * d.cellY + (rows - 1) * d.spacingY;
        const [v, h] = (d.align || "upper left").split(" ");
        const left = h === "center" ? -bw / 2 : h === "right" ? d.width / 2 - bw : -d.width / 2;
        const top = v === "middle" ? bh / 2 : v === "lower" ? -d.height / 2 + bh : d.height / 2;
        kids.forEach((n, i) => {
          const c = i % cols, r = Math.floor(i / cols); n.position.x = left + d.cellX / 2 + c * (d.cellX + d.spacingX); n.position.y = top - d.cellY / 2 - r * (d.cellY + d.spacingY);
          // each child the cell's size, as Unity's (its RectTransform's size set to Cell Size; 2026-12-09, Tyler: a pet's
          // order icons at Cell Size 0.38 stayed 0.3): its image's own size measured once, its scale set to fit the cell
          let z = sized.get(n);
          if (z === undefined) {
            const m = n instanceof Mesh && n.getTotalVertices() ? n : (n.getChildMeshes(true).find((x) => x.getTotalVertices() > 0) ?? null);
            let w = 0, h = 0;
            if (m) { const e = m.getBoundingInfo().boundingBox.extendSize, ms = m === n ? Vector3.One() : m.scaling; w = 2 * e.x * Math.abs(ms.x); h = 2 * e.y * Math.abs(ms.y); }
            // (none yet, its image not built: measured again next frame)
            z = w > 1e-6 && h > 1e-6 ? { w, h, base: n.scaling.clone() } : undefined; if (z) sized.set(n, z);
          }
          if (z) { n.scaling.x = z.base.x * d.cellX / z.w; n.scaling.y = z.base.y * d.cellY / z.h; }
        });
      },
    };
  },
};

// ---- Money Pile: money paid to it (Customers' payment) lies here as bills in a grid; the player within `radius`
// collects them, each flying into the wallet with its `value`. Its bill: `bill` (hidden from the start), else the
// Money component's, else a plain green note
/** a flight's look: `delay` s before it leaves, `spins` / `flips` whole turns about its up axis / end over end on the way,
 *  `ease` slowing into its place, `squash` (0–1) as it lands */
export interface FlyLook { delay?: number; spins?: number; flips?: number; ease?: boolean; squash?: number; shrink?: boolean }
// Found 2026-12-14 (a payment's bills all left the customer in the same frame and dropped flat onto the pile, stiff; Unity's
// MoneySpotHandler only Instantiates them in place, so this is the kit's own): `stagger` s between bills, `hop` and
// `flyTime` the arc, `spins` / `flips` turns on the way, `squash` as each lands and the pile's top one squashed again
export interface MoneyPileDef extends GridDef { bill: string; value: number; radius: number; max: number; sound: string;
  stagger?: number; hop?: number; flyTime?: number; spins?: number; flips?: number; squash?: number; landSound?: string }
export class MoneyPile {
  readonly grid: Grid; readonly values: number[] = [];
  private tpl: TransformNode;
  constructor(owner: TransformNode, scene: Scene, readonly d: MoneyPileDef, tpl: TransformNode | null, name: string) {
    this.grid = new Grid(owner, scene, d, `${name}:pile`);
    if (!tpl) {
      const m = CreateBox(`${name}:bill`, { width: 0.5, height: 0.06, depth: 0.28 }, scene), mat = new StandardMaterial(`${name}:bill`, scene);
      mat.diffuseColor = new Color3(0.36, 0.8, 0.3); mat.specularColor = Color3.Black(); m.material = mat; m.isPickable = false; tpl = m;
    }
    this.tpl = tpl; tpl.setEnabled(false);
  }
  get total() { return this.values.reduce((a, b) => a + b, 0); }
  /** `amount` paid from `from`: bills (one per `value`, at most `max` lying here: the rest adds to the top ones) */
  pay(all: Components, from: Vector3, amount: number) {
    let left = Math.round(amount), k = 0; const v = Math.max(1, this.d.value);
    while (left > 0) {
      const one = Math.min(v, left); left -= one;
      if (this.grid.items.length + this.grid.incoming >= this.d.max && this.values.length) { this.values[this.values.length - 1] += one; continue; }
      const slot = this.grid.items.length + this.grid.incoming; this.grid.incoming++; const d = this.d;
      // (each its own little spread off the hand)
      const at = k++ && d.stagger ? from.add(new Vector3((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3)) : from;
      all.flyCopy(this.tpl, at, () => this.grid.world(slot), d.flyTime || 0.3, d.hop ?? 1.2, (copy) => {
        this.grid.incoming--; this.grid.put(copy); this.values.push(one);
        if (d.landSound) all.sound(d.landSound, copy.getAbsolutePosition());
      }, false, d.stagger || d.spins || d.flips || d.squash ? { delay: (k - 1) * (d.stagger ?? 0), spins: d.spins, flips: d.flips, ease: true, squash: d.squash } : undefined);
    }
  }
}
const PILE: ComponentType<MoneyPileDef> = {
  defaults: { bill: "", value: 1, radius: 2, max: 40, columns: 2, rows: 3, spacing: 0.55, rowSpacing: 0, layer: 0.08, offsetY: 0.05, sound: "" },
  create(path, d, ctx, all) {
    const here = ctx.node(path); if (!here) return null;
    const pile = new MoneyPile(here, ctx.scene, d, (d.bill ? ctx.node(d.bill) : null) ?? all.billTemplate, path);
    all.piles.set(path, pile);
    let t = 0; const at = new Vector3();
    return {
      type: "MoneyPile", path, pile,
      update(dt: number) {
        const p = all.player; if (!p || all.ended || !pile.grid.items.length || !here.isEnabled()) return;
        here.getAbsolutePosition().subtractToRef(p.getAbsolutePosition(), at);
        if (Math.hypot(at.x, at.z) > d.radius) { t = 0; return; }
        t += dt; if (t < 0.03) return; t = 0;
        const n = pile.grid.take(), v = pile.values.pop() ?? 0; if (!n) return;
        all.fly(n, n.position.clone(), () => p.getAbsolutePosition().add(new Vector3(0, 1, 0)), 0.25, 1, () => { n.dispose(); all.money?.add(v); all.emit("cashed", path); if (d.sound) all.sound(d.sound); });
      },
    } as Component & { pile: MoneyPile };
  },
};

// ---- Customers: characters placed in the scene (each with its own Animator) come in one after another along `entry`
// (from its first point), queue behind `queueAt` (`spacing` apart, back toward the way they came), and the one at the
// front takes an order of `orderMin`…`orderMax` items from the `counter` one every `interval` s (its "n / N" bubble
// above it), pays `price` each into the `pile` (a Money Pile; none: straight to the money) and leaves along `exit`, to
// come back later. `walkParam` / `carryParam`: Animator parameters set while it walks (1 / 0) and while it carries
export interface CustomersDef {
  customers: string[]; entry: string[]; queueAt: string; exit: string[]; counter: string; pile: string;
  speed: number; spacing: number; orderMin: number; orderMax: number; interval: number; price: number; gap: number; bubble: boolean;
  walkParam: string; carryParam: string; bubbleHeight: number;
  /** an Audio Source's object played as one pays */
  sound: string;
  /** how many already stand in the queue when it opens: the game's start, or its object turning on (the rest come in one
   * by one) */
  queued: number;
  /** the most in the queue at once, those walking up included (0: no limit) */
  maxQueue: number;
  /** the next one in picked at random among those not about (Unity's spawner picks a customer by weight), not in the
   * list's order (found 2026-12-11) */
  pickRandom?: boolean;
  /** each visit brings a pet picked at random among the pets not about (Unity's: a cat of the customer's profile at
   * random), not always its own (found 2026-12-11) */
  randomPets?: boolean;
  /** the most customers in the game at once, from walking in to leaving (a pet care: the pets in the shop); 0: all of
   * them. When → Do's Set can raise it as the place grows (a pad paid: one more) */
  atOnce?: number;
  /** the bubble's image before "n / N" (assets/ui: what they want) and its font (assets/fonts; empty: the system's) */
  icon: string; font: string;
  /** the front one is served only while one of these objects (the player, a hired worker) is on and stands within the
   * counter's radius (empty: always, the counter serving itself) */
  attendants?: string[];
  /** drop-off (a pet care, a laundry): each customer's own object it brings (in the customers' order: a scene object with
   * its own Animator); set, it hands it to the `dropAt` Station at the front (instead of taking an order), waits at one
   * of `waitAt` (`sitParam` true there), and when the `collectAt` Station has it finished, fetches it, pays `price` and
   * leaves with it */
  pets?: string[];
  dropAt?: string; collectAt?: string; waitAt?: string[]; sitParam?: string;
  /** where one fetching its pet stands (an object; a second one at the same time a `spacing` along its right): empty,
   * the collect Station's own spot. Found 2026-12-14: with the queue's front as the collect Station, one fetching its
   * pet stood inside the one handing its pet over */
  collectStand?: string;
  /** no `waitAt`: wait away (Unity's pet care: off along the exit path to its end, back along the entry path to the
   * collect Station when its pet is ready) instead of beside the queue */
  waitAway?: boolean;
  /** where a pet's Animator is, under the pet (e.g. Graphics/Cat): the Stations' `itemParam` is set there */
  petAnimator?: string;
  /** what one pays by the kind its pet is collected as ("fed 100, washed 120, done 150": the more done, the more);
   * a kind not listed (or empty): `price` */
  petPrices?: string;
  /** where each holds its pet or what it carries, in its own space (Unity's mount point: in front, at the belly) */
  holdX?: number; holdY?: number; holdZ?: number;
  /** a bone under each (by name, e.g. Hips) the hold point moves with, as a child of it (Unity's mount point under the
   * hips bobs with the walk); empty: the character itself */
  holdBone?: string;
  /** the hold turned this many degrees about its up axis (a pet lying across the arms: 90) */
  holdTurn?: number;
  /** an Animator parameter set on its pet while it holds it (the pet's Animator, `petAnimator`): a pose of the pet in its
   * arms */
  petHoldParam?: string;
  /** a second way to hold the pet, picked at random for each visit with this chance (0–1; 0: never), as Unity's
   * CustomerAnimation picks the head or the right arm for each customer: its own place (`hold2X/Y/Z`, `hold2Bone`,
   * `hold2Turn`), the pet's parameter (`pet2HoldParam`) and its own while it holds the pet that way (`carry2Param`, in
   * place of `carryParam`) */
  hold2Chance?: number;
  hold2X?: number; hold2Y?: number; hold2Z?: number; hold2Bone?: string; hold2Turn?: number;
  pet2HoldParam?: string; carry2Param?: string;
  /** a third and a fourth way to hold, each for the pets listed (`hold3Pets`, `hold4Pets`: always that way for them, in
   * place of the first two; e.g. a big pet in both arms, a small one a little higher in one), each with its own place,
   * bone, turn, the pet's parameter and its own carry parameter (as the second's) */
  hold3Pets?: string[]; hold3X?: number; hold3Y?: number; hold3Z?: number; hold3Bone?: string; hold3Turn?: number;
  pet3HoldParam?: string; carry3Param?: string;
  hold4Pets?: string[]; hold4X?: number; hold4Y?: number; hold4Z?: number; hold4Bone?: string; hold4Turn?: number;
  pet4HoldParam?: string; carry4Param?: string;
  /** drop-off with orders (Unity's ServiceSO list): the services a pet may want, each its name, price and the ones it needs
   * first ("Dine 100, Bath 20, Groom 30 after Bath"); a service is on offer while a Station doing it is on. Set, each pet
   * gets an order as it is handed over, the Stations with a Service work only on what it wants, and it pays its order's
   * sum (Price by kind is not used) */
  services?: string;
  /** how big an order is, by chance (Unity's customer weights): "all" every service on offer, a number that many picked
   * at random (with what they need first); "all 55, 2 9, 1 36" (empty: all) */
  orderChances?: string;
  /** a service that comes on offer (its Station turned on) joins every order in the shop not done yet, with what it needs
   * first, and the order's sum grows; a finished one too while its pet is not back at the collect Station (Tyler, 2026-12-09, Master Cat: "Dry a cat" waited ~30 s for the next customer,
   * the cats in the shop ordered before the Dryer was built). Unity has no such rule: its orders are made once, as the
   * pet is handed over */
  joinOrders?: boolean;
  /** a tip on top of what one pays when its pet comes back with this meter full (a Station's Meter: "joy"), `tipText`
   *  floated up as it pays ({tip}: the amount; empty: no text) */
  tipMeter?: string; tip?: number; tipText?: string;
  /** a pet's mood (the reference's patients' mood bar, found 2026-12-11): this meter starts full as its order is made,
   * falls by `moodLoss` a second while the order waits, rises by `moodPerService` as each service is done; it pays
   * `moodPayLow` of its order at a mood of 0 (more as the mood is higher, all of it when full). Empty: no mood */
  moodMeter?: string; moodLoss?: number; moodPerService?: number; moodPayLow?: number;
  /** Come back after (found 2026-12-11): each comes back for its pet `demandMin` … `demandMax` s (at random) after handing
   *  it over, done or not (0: only when it is done); the collect Station then takes it as it is, it is outlined
   *  `demandColor` (`demandWidth` u) until handed back, and it pays only the services done (and its mood's share) */
  demandMin?: number; demandMax?: number; demandColor?: string; demandWidth?: number;
}
const CUSTOMERS: ComponentType<CustomersDef> = {
  defaults: { customers: [], entry: [], queueAt: "", exit: [], counter: "", pile: "", speed: 3, spacing: 1.4, orderMin: 2, orderMax: 4, interval: 0.25, price: 5, gap: 1.5, bubble: true, walkParam: "", carryParam: "", bubbleHeight: 2.6, sound: "", queued: 0, maxQueue: 0, pickRandom: false, randomPets: false, moodMeter: "", moodLoss: 0.01, moodPerService: 0.25, moodPayLow: 0.5, demandMin: 0, demandMax: 0, demandColor: "#ffe066", demandWidth: 0.025, atOnce: 0, icon: "", font: "", attendants: [], pets: [], dropAt: "", collectAt: "", waitAt: [], sitParam: "", waitAway: false, petAnimator: "", petPrices: "", holdX: 0, holdY: 1.1, holdZ: 0.55, holdBone: "", holdTurn: 0, petHoldParam: "", services: "", orderChances: "", tipMeter: "", tip: 0, tipText: "TIP +{tip}" },
  create(path, d, ctx, all) {
    const self = ctx.node(path);
    const drop = !!d.pets?.some(Boolean);
    // someone at the counter: an attendant on and within the counter's radius
    // (drop-off: the player too, as Unity's counter waits for whoever stands at it)
    const attended = () => {
      if (!d.attendants?.length && !drop) return true;
      const q0 = (drop ? d.dropAt || d.counter : d.counter) || path;
      const c = all.get<Component & { readonly spot: Vector3; radius: number }>(q0, "Counter") ?? all.get<Component & { readonly spot: Vector3; radius: number }>(q0, "Station"); if (!c) return true;
      const at = c.spot, near = (m: TransformNode | null | undefined) => { if (!m?.isEnabled()) return false; const p = m.getAbsolutePosition(); return Math.hypot(p.x - at.x, p.z - at.z) <= c.radius; };
      return (drop && near(all.player)) || (d.attendants ?? []).some((q) => near(q ? ctx.node(q) : null));
    };
    const pt = (q: string) => ctx.node(q)?.getAbsolutePosition().clone() ?? null;
    const entry = d.entry.map(pt).filter((v): v is Vector3 => !!v), exit = d.exit.map(pt).filter((v): v is Vector3 => !!v), front = d.queueAt ? pt(d.queueAt) : null;
    if (!front || !entry.length) { console.warn(`[components] ${path}: Customers need a queue point and an entry path`); return null; }
    const back = entry[entry.length - 1].subtract(front); back.y = 0; if (back.lengthSquared() < 1e-6) back.set(0, 0, -1); back.normalize();
    const slot = (k: number) => front.add(back.scale(k * d.spacing));
    type C = { path: string; node: TransformNode; state: "off" | "walk" | "wait" | "order" | "pay" | "out" | "drop" | "seat" | "sit" | "fetch" | "collect"; route: Vector3[];
      pet: TransformNode | null; petHeld: boolean; seat: number; sitting: boolean | null; paid: number; tipped?: boolean; due?: number; want: number; got: number; carry: TransformNode[]; hold: TransformNode; holds: (TransformNode | null)[]; way: number; own: number; bubble: TextPlane | null; walking: boolean | null; carrying: boolean | null; t: number; params: boolean };
    const people: C[] = [];
    for (const q of d.customers) {
      const node = ctx.node(q); if (!node) continue;
      node.setEnabled(false);
      const s = node.absoluteScaling;
      const makeHold = (name: string, x: number, y: number, z: number, turn: number, boneName: string) => {
        const hold = new TransformNode(`${q}:${name}`, ctx.scene); hold.parent = node;
        hold.scaling.set(1 / (s.x || 1), 1 / (s.y || 1), 1 / (s.z || 1)); hold.position.set(x / (s.x || 1), y / (s.y || 1), z / (s.z || 1));
        if (turn) hold.rotationQuaternion = Quaternion.FromEulerAngles(0, (turn * Math.PI) / 180, 0);
        if (boneName) {
          // put there at the rest pose, then a child of the bone (its place kept), so it moves as the bone moves
          // (the skinned bone first: a model's own node of the same name, not driven by its clips, would hold still)
          const named = node.getDescendants(false).filter((n): n is TransformNode => n instanceof TransformNode && n.name === boneName);
          const bone = named.find((n) => ctx.scene.skeletons.some((sk) => sk.bones.some((b) => b.getTransformNode() === n))) ?? named[0];
          if (bone) { const chain: TransformNode[] = []; for (let n: TransformNode | null = bone; n; n = n.parent instanceof TransformNode ? n.parent : null) chain.unshift(n); for (const n of chain) n.computeWorldMatrix(true); hold.computeWorldMatrix(true); hold.setParent(bone); }
          else console.warn(`[components] ${path}: ${q} has no bone ${boneName} to hold with`);
        }
        return hold;
      };
      const hold = makeHold("hold", d.holdX ?? 0, d.holdY ?? 1.1, d.holdZ ?? 0.55, d.holdTurn ?? 0, d.holdBone ?? "");
      const hold2 = (d.hold2Chance ?? 0) > 0 ? makeHold("hold2", d.hold2X ?? 0, d.hold2Y ?? 1.1, d.hold2Z ?? 0.55, d.hold2Turn ?? 0, d.hold2Bone ?? "") : null;
      const hold3 = d.hold3Pets?.length ? makeHold("hold3", d.hold3X ?? 0, d.hold3Y ?? 1.1, d.hold3Z ?? 0.55, d.hold3Turn ?? 0, d.hold3Bone ?? "") : null;
      const hold4 = d.hold4Pets?.length ? makeHold("hold4", d.hold4X ?? 0, d.hold4Y ?? 1.1, d.hold4Z ?? 0.55, d.hold4Turn ?? 0, d.hold4Bone ?? "") : null;
      let bubble: TextPlane | null = null;
      if (d.bubble) {
        const b = new TransformNode(`${q}:bubble`, ctx.scene); b.parent = node; b.position.y = d.bubbleHeight / (s.y || 1); b.scaling.setAll(0.02 / (s.x || 1));
        bubble = new TextPlane(ctx.scene, `${q}:bubble`, b, 140, 56, { em: 40, align: "center", color: "#fff", font: d.font || "system-ui", background: "rgba(20,20,20,.75)", icon: d.icon ? ctx.uiUrls[d.icon] : undefined });
        bubble.mesh.billboardMode = Mesh.BILLBOARDMODE_ALL; bubble.mesh.setEnabled(false);
      }
      const pq = d.pets?.[people.length] ?? "", pet = (pq ? ctx.node(pq) : null) ?? null;
      if (pet) { all.itemPaths.set(pet, d.petAnimator ? `${pq}/${d.petAnimator.replace(/^\/+/, "")}` : pq); pet.setEnabled(false); }
      people.push({ path: q, node, state: "off", route: [], want: 0, got: 0, carry: [], hold, holds: [hold, hold2, hold3, hold4], way: 0, own: hold3 && d.hold3Pets?.includes(pq) ? 2 : hold4 && d.hold4Pets?.includes(pq) ? 3 : -1, bubble, walking: null, carrying: null, t: 0, params: true, pet, petHeld: false, seat: -1, sitting: null, paid: 0 });
    }
    const line: C[] = [];
    let spawn = 0.3;
    const counter = () => all.get<Component & { grid: Grid }>(d.counter || path, "Counter")?.grid ?? null;
    const setParam = (c: C, name: string, v: number | boolean) => { if (name && c.params) c.params = ctx.setParam(c.path, name, v); };
    const face = (c: C, to: Vector3) => { const p = c.node.getAbsolutePosition(), dx = to.x - p.x, dz = to.z - p.z; if (dx * dx + dz * dz > 1e-4) c.node.rotationQuaternion = Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0); };
    const place = (c: C, w: Vector3) => { const par = c.node.parent as TransformNode | null; if (par) { c.node.position.copyFrom(Vector3.TransformCoordinates(w, par.computeWorldMatrix(true).clone().invert())); } else c.node.position.copyFrom(w); };
    // drop-off: the pet in its arms (on the customer's hold), the stations, the waiting places
    const petParams = [d.petHoldParam, d.pet2HoldParam, d.pet3HoldParam, d.pet4HoldParam], carryParams = [d.carryParam, d.carry2Param, d.carry3Param, d.carry4Param];
    const petParam = (c: C) => petParams[c.way] ?? "", carryParam = (c: C) => carryParams[c.way] ?? "";
    const petPose = (c: C, v: boolean) => { const n = petParam(c), q = c.pet && n ? all.itemPaths.get(c.pet) : undefined; if (q) ctx.setParam(q, n, v); };
    // a visit's way to hold its pet (Unity: the head or the right arm, picked as the customer comes)
    const pickHold = (c: C) => {
      if (c.carrying) setParam(c, carryParam(c), false); c.carrying = null;
      // its pet's own way (the third or the fourth), else the first or the second at random
      c.way = c.own >= 0 ? c.own : c.holds[1] && Math.random() < (d.hold2Chance ?? 0) ? 1 : 0;
      c.hold = c.holds[c.way] ?? c.holds[0]!;
    };
    const hug = (c: C) => { if (!c.pet) return; c.pet.setEnabled(true); c.pet.setParent(c.hold); c.pet.position.setAll(0); c.pet.rotationQuaternion = Quaternion.Identity(); c.petHeld = true; petPose(c, true); };
    const station = (q: string) => (q ? all.get<StationC>(q, "Station") : null);
    const dropSt = () => station(d.dropAt || d.counter), collectSt = () => station(d.collectAt || d.dropAt || d.counter);
    // (where one fetching its pet stands: the stand, the next one along its right)
    const standAt = (spot: Vector3) => {
      const st = d.collectStand ? ctx.node(d.collectStand) : null; if (!st) return spot.clone();
      st.computeWorldMatrix(true); const k = people.filter((o) => o.state === "fetch" || o.state === "collect").length;
      return st.getAbsolutePosition().add(st.right.scale(k * (d.spacing || 1.4)));
    };
    const seats = (d.waitAt ?? []).map(pt).filter((v): v is Vector3 => !!v);
    const seatAt = (c: C) => seats.length ? seats[c.seat % seats.length] : front.add(new Vector3(back.z, 0, -back.x).scale(d.spacing * (1 + c.seat)));
    // waiting away: to the exit path's end (side by side, `spacing` apart) and back by the entry path
    const away = !!d.waitAway && !seats.length && exit.length > 0;
    const waitRoute = (c: C) => away ? [...exit.slice(0, -1), exit[exit.length - 1].add(new Vector3(back.z, 0, -back.x).scale(d.spacing * c.seat))] : [seatAt(c)];
    const prices = new Map((d.petPrices ?? "").split(",").map((x) => x.trim().split(/\s+/)).filter((x) => x.length === 2 && isFinite(+x[1])).map(([k, v]) => [k, +v] as [string, number]));
    const priceOf = (kind: string) => prices.get(kind) ?? d.price;
    // orders: the services ("Dine 100, Bath 20, Groom 30 after Bath") and the chances of an order's size
    const menu = (d.services ?? "").split(",").map((x) => x.trim().split(/\s+/)).filter((x) => x[0]).map((x) => {
      const i = x.indexOf("after"); return { name: x[0], cost: isFinite(+x[1]) ? +x[1] : 0, after: i > 0 ? x.slice(i + 1) : [] };
    });
    const chances = (d.orderChances ?? "").split(",").map((x) => x.trim().split(/\s+/)).filter((x) => x.length === 2 && isFinite(+x[1]) && +x[1] > 0).map(([k, v]) => ({ size: k === "all" ? 0 : Math.max(1, Math.round(+k) || 1), w: +v }));
    const offered = () => menu.filter((m) => all.ofType<StationC>("Station").some((st) => st.service === m.name && !!ctx.node(st.path)?.isEnabled()));
    const moodDone = new Map<TransformNode, number>();
    // Come back after: the pet asked for outlined (Babylon's outline on its meshes), until handed back
    const demandCol = Color3.FromHexString(/^#[0-9a-f]{6}$/i.test(d.demandColor ?? "") ? d.demandColor! : "#ffe066");
    const outline = (pet: TransformNode, on: boolean) => {
      for (const m of pet.getChildMeshes(false)) {
        if (!m.getTotalVertices()) continue; m.renderOutline = on;
        // (a skinned mesh's bones carry its model's scale already: its node's would count it twice)
        if (on) { m.outlineColor = demandCol; m.outlineWidth = (d.demandWidth ?? 0.025) / (m.skeleton ? 1 : m.absoluteScaling.x || 1); }
      }
    };
    const demand = (pet: TransformNode, on: boolean) => { if (on) all.demanded.add(pet); else all.demanded.delete(pet); outline(pet, on); };
    const makeOrder = (pet: TransformNode) => {
      if (!menu.length) return;
      const on = offered(), byName = new Map(on.map((m) => [m.name, m]));
      let size = 0; // (0: all)
      if (chances.length) { let r = Math.random() * chances.reduce((a, c) => a + c.w, 0); for (const c of chances) { r -= c.w; if (r < 0) { size = c.size; break; } } }
      let wants: string[];
      if (!size || size >= on.length) wants = on.map((m) => m.name);
      else { // that many picked at random, each with what it needs first (Unity's RandomServicesWithPrerequisites)
        const pool = on.slice(), got = new Set<string>(); let picked = 0;
        while (picked < size && pool.length) {
          const m = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; if (got.has(m.name)) continue;
          const add = (x: typeof m) => { if (got.has(x.name)) return; got.add(x.name); for (const a of x.after) { const y = byName.get(a); if (y) add(y); } };
          add(m); picked++;
        }
        wants = on.map((m) => m.name).filter((x) => got.has(x));
      }
      const mm = (d.moodMeter ?? "").trim(); if (mm) { all.setMeter(pet, mm, 1); moodDone.set(pet, 0); }
      all.orders.set(pet, { wants, started: new Set(), done: new Set(), total: wants.reduce((a, x) => a + (byName.get(x)?.cost ?? 0), 0), after: new Map(menu.map((m) => [m.name, m.after])) });
    };
    // (joinOrders: the services on offer at the last look; null until the first, so the ones on at the start join nothing)
    let offeredWas: Set<string> | null = null, offerT = 0;
    const joinNew = () => {
      const now = new Set(offered().map((m) => m.name)), was = offeredWas; offeredWas = now;
      if (!was) return;
      const fresh = [...now].filter((x) => !was.has(x)); if (!fresh.length) return;
      const byName = new Map(menu.map((m) => [m.name, m]));
      for (const c of people) {
        const o = c.pet ? all.orders.get(c.pet) : undefined; if (!o) continue;
        // (a finished one too while its owner still waits and it is not back at the collect Station: in the first
        // measures nearly every pet in the shop had finished as the Dryer opened, so nothing joined)
        if (o.wants.every((x) => o.done.has(x)) && ((c.state !== "sit" && c.state !== "seat") || !!collectSt()?.kindOf(c.pet!))) continue;
        const got = new Set(o.wants);
        const add = (n: string) => { if (got.has(n) || !now.has(n)) return; got.add(n); for (const a of byName.get(n)?.after ?? []) add(a); };
        for (const f of fresh) add(f);
        if (got.size === o.wants.length) continue;
        o.wants = menu.map((m) => m.name).filter((x) => got.has(x));
        o.total = o.wants.reduce((a, x) => a + (byName.get(x)?.cost ?? 0), 0);
      }
    };
    const takeSeat = (c: C) => { const used = new Set(people.filter((o) => o !== c && o.seat >= 0).map((o) => o.seat)); let k = 0; while (used.has(k) && k < 99) k++; c.seat = k; };
    // the ones standing in the queue when it opens (the game's start, or its object turning on), each facing the one ahead
    let seeded = false;
    const seed = () => {
      seeded = true;
      for (const c of people.slice(0, Math.max(0, Math.min(people.length, Math.round(d.queued), d.atOnce ? Math.round(d.atOnce) : Infinity)))) {
        const k = line.length, at = slot(k); c.node.setEnabled(true); place(c, at); c.node.computeWorldMatrix(true); line.push(c); c.state = "wait";
        c.got = 0; c.want = d.orderMin + Math.floor(Math.random() * (Math.max(d.orderMin, d.orderMax) - d.orderMin + 1));
        if (drop) { c.want = 1; pickHold(c); hug(c); }
        face(c, k > 0 ? slot(k - 1) : front.add(back.scale(-1)));
      }
    };
    if (self?.isEnabled()) seed();
    return {
      type: "Customers", path,
      get served() { return all.served; },
      update(dt: number) {
        if (all.ended || !self?.isEnabled()) return; // (its object off: a counter not open yet)
        if (!seeded) seed();
        if (d.joinOrders && menu.length && (offerT -= dt) <= 0) { offerT = 0.25; joinNew(); }
        // one more comes in while someone is free
        spawn -= dt;
        const offs = people.filter((c) => c.state === "off"), free = d.pickRandom ? offs[Math.floor(Math.random() * offs.length)] : offs[0];
        // (and while fewer than `atOnce` are about)
        const about = d.atOnce ? people.filter((c) => c.state !== "off").length : 0;
        if (free && spawn <= 0 && (!d.maxQueue || line.length < d.maxQueue) && (!d.atOnce || about < d.atOnce)) {
          spawn = d.gap; free.node.setEnabled(true); place(free, entry[0]); line.push(free);
          free.state = "walk"; free.route = [...entry.slice(1), slot(line.length - 1)]; free.got = 0; free.want = d.orderMin + Math.floor(Math.random() * (Math.max(d.orderMin, d.orderMax) - d.orderMin + 1));
          if (drop && d.randomPets) { // (its pet swapped with one of those not about: theirs are put away with them)
            const o = offs.filter((x) => x.pet)[Math.floor(Math.random() * offs.filter((x) => x.pet).length)];
            if (o && o !== free) { const p = free.pet, w = free.own; free.pet = o.pet; free.own = o.own; o.pet = p; o.own = w; }
          }
          if (drop) { free.want = 1; pickHold(free); hug(free); }
        }
        // the pets' mood: down while their order waits, up as each service is done
        const mm = (d.moodMeter ?? "").trim();
        if (mm) for (const c of people) {
          const pet = c.pet, o = pet && c.state !== "off" ? all.orders.get(pet) : undefined; if (!pet || !o) continue;
          let v = all.meter(pet, mm); const n = o.done.size, was = moodDone.get(pet) ?? 0;
          if (n > was) { v += (d.moodPerService ?? 0) * (n - was); moodDone.set(pet, n); }
          if (!o.wants.every((x) => o.done.has(x))) v -= (d.moodLoss ?? 0) * dt;
          all.setMeter(pet, mm, Math.max(0, Math.min(1, v)));
        }
        for (const c of people) {
          if (c.state === "off") continue;
          let moving = false;
          if (c.state === "walk" || c.state === "out" || c.state === "seat" || c.state === "fetch") {
            const to = c.route[0];
            if (to) {
              const p = c.node.getAbsolutePosition(), dx = to.x - p.x, dz = to.z - p.z, l = Math.hypot(dx, dz), step = d.speed * dt;
              face(c, to); moving = true;
              if (l <= step) { place(c, new Vector3(to.x, p.y, to.z)); c.route.shift(); } else place(c, new Vector3(p.x + (dx / l) * step, p.y, p.z + (dz / l) * step));
            } else if (c.state === "walk") { c.state = "wait"; face(c, line.indexOf(c) > 0 ? slot(line.indexOf(c) - 1) : front.add(back.scale(-1))); }
            else if (c.state === "seat") { c.state = "sit"; const s = dropSt(); if (s) face(c, s.spot); }
            else if (c.state === "fetch") { c.state = "collect"; c.t = 0; }
            else { // gone: its items with it, back later
              c.state = "off"; c.node.setEnabled(false); for (const n of c.carry) n.dispose(); c.carry = []; c.bubble?.mesh.setEnabled(false);
              if (c.pet) { c.pet.setParent(c.hold); c.pet.setEnabled(false); c.petHeld = false; petPose(c, false); }
            }
          }
          if (c.state === "wait" && line[0] === c) {
            if (drop) { c.state = "drop"; c.t = 0; }
            else { c.state = "order"; c.t = 0; c.bubble?.mesh.setEnabled(true); c.bubble?.set(`${c.got} / ${c.want}`); }
          }
          // drop-off: the pet handed over at the front (someone there, a free place), then off to wait
          if (c.state === "drop") {
            const s = dropSt(); c.t += dt;
            if (s && c.pet && c.t >= d.interval && attended() && (all.orders.has(c.pet) || makeOrder(c.pet), s.receive(c.pet, s.takes.split(",")[0].trim()))) {
              c.petHeld = false; petPose(c, false); takeSeat(c); c.state = "seat"; c.route = waitRoute(c);
              const dm = d.demandMin ?? 0, dx = Math.max(dm, d.demandMax ?? 0); c.due = dx > 0 ? dm + Math.random() * (dx - dm) : undefined;
              line.shift(); line.forEach((o, k) => { if (o.state === "wait" || o.state === "walk") { o.state = "walk"; o.route = [slot(k)]; } });
            }
          }
          // waiting: its pet finished at the collect station, it goes for it
          if (c.state === "sit") {
            const s = collectSt();
            if (c.due !== undefined) c.due -= dt;
            const due = c.due !== undefined && c.due <= 0 && !!c.pet && !orderFinished(all, c.pet);
            if (s && c.pet && (s.ready(c.pet) || due)) { if (due) demand(c.pet, true); c.state = "fetch"; const at = standAt(s.spot); c.route = away ? [...entry, at] : [at]; c.seat = -1; }
          }
          if (c.state === "collect") {
            const s = collectSt(); c.t += dt;
            const kind = s && c.pet ? s.kindOf(c.pet) : "";
            if (s && c.pet && c.t >= d.interval && s.release(c.pet)) {
              const pet = c.pet; c.state = "pay"; c.t = 0; const o = all.orders.get(pet); c.due = undefined; if (all.demanded.has(pet)) demand(pet, false);
              // (what is done of its order: all of it, or the services done when it was asked for before)
              const doneCost = o ? o.wants.filter((x) => o.done.has(x)).reduce((a, x) => a + (menu.find((m) => m.name === x)?.cost ?? 0), 0) : 0;
              c.paid = o ? (o.wants.every((x) => o.done.has(x)) ? o.total : doneCost) : priceOf(kind); all.orders.delete(pet);
              if (o && mm) { const lo = Math.max(0, Math.min(1, d.moodPayLow ?? 0.5)); c.paid = Math.round(c.paid * (lo + (1 - lo) * all.meter(pet, mm))); }
              // the tip: its meter full (then emptied for its next visit)
              const tm = (d.tipMeter ?? "").trim(); c.tipped = !!tm && (d.tip ?? 0) > 0 && all.meter(pet, tm) >= 1; if (c.tipped) c.paid += d.tip ?? 0; all.meters.delete(pet);
              all.fly(pet, pet.getAbsolutePosition().clone(), () => c.hold.getAbsolutePosition(), 0.25, 1, () => hug(c));
            }
          }
          if (c.state === "order") {
            const g = counter(); c.t += dt;
            if (g && c.t >= d.interval && g.items.length && attended()) {
              c.t = 0; const n = g.take()!, k = c.carry.length; c.got++; c.bubble?.set(`${c.got} / ${c.want}`);
              all.fly(n, n.position.clone(), () => Vector3.TransformCoordinates(new Vector3(0, k * 0.3, 0), c.hold.computeWorldMatrix(true)), 0.25, 1, () => { n.parent = c.hold; n.position.set(0, k * 0.3, 0); n.rotationQuaternion = Quaternion.Identity(); });
              c.carry.push(n); all.count("sold", g.lastKind); all.emit("sold", path);
              if (c.got >= c.want) { c.state = "pay"; c.t = 0; }
            }
          }
          if (c.state === "pay") {
            c.t += dt; if (c.t < 0.35) continue;
            const amount = drop ? c.paid : c.want * d.price, pile = d.pile ? all.piles.get(d.pile) : null, from = c.node.getAbsolutePosition().add(new Vector3(0, 1.2, 0));
            if (pile) pile.pay(all, from, amount); else all.money?.add(amount);
            all.earned += amount; if (c.tipped) all.tips += d.tip ?? 0;
            if (c.tipped && d.tipText) floatText(ctx.scene, from, d.tipText.replace("{tip}", String(d.tip ?? 0)), ctx.fontUrls[d.font] ? d.font : "");
            c.tipped = false;
            if (d.sound) all.sound(d.sound, from);
            all.served++; all.emit("served", path);
            c.bubble?.mesh.setEnabled(false);
            c.state = "out"; c.route = exit.length ? [...exit] : [entry[0]];
            if (!drop) { // (drop-off: it left the line when it handed its pet over)
              line.shift();
              // the rest move up
              line.forEach((o, k) => { if (o.state === "wait" || o.state === "walk") { o.state = "walk"; o.route = [slot(k)]; } });
            }
          }
          const carrying = c.carry.length > 0 || c.petHeld;
          const sitting = c.state === "sit";
          if (d.sitParam && sitting !== c.sitting) { c.sitting = sitting; setParam(c, d.sitParam, sitting); }
          if (moving !== c.walking) { c.walking = moving; setParam(c, d.walkParam, moving ? 1 : 0); }
          if (carrying !== c.carrying) { c.carrying = carrying; setParam(c, carryParam(c), carrying); }
        }
      },
    } as Component & { readonly served: number };
  },
};


// ---- Health (defense, D-177 item 5): this object's hit points, on its `team` ("enemy": what turrets shoot; "ally": what
// enemies attack). A hit flashes it (`flash`), pushes it back (`knockback` u along the shot), shows its bar for a while
// (`bar`: "hit" while hit, "always", "none") `barHeight` u over it, plays `hitSound` / `hitFx`; at 0 it dies (`dieSound`,
// `dieFx`, `dieParam` its Animator's trigger), drops `drop` copies of `item` (kind `kind`) that fly onto the Stack within
// `pickup`, and goes after `hideAfter` s. `floor`: the share of its hit points it never goes under (a fence that holds)
export interface HealthDef {
  hp: number; team: string; bar: string; barHeight: number; flash: boolean; knockback: number; floor: number;
  /** layout materials its meshes wear for the flash (twice, 0.05 s: 009's M_bear_Hit) and once dead (M_bear_Die); empty:
   * a red tint flashes, the death keeps its own */
  hitMaterial: string; dieMaterial: string;
  /** a hit leans the part (a child) nearest the blow `lean` ° about its own length and back (009's Fence_Hit: out over
   * 0.2 s, past the other way, home by 0.43 s; negative: the other way), tinted `tint` from 0.13 to 0.33 s (empty: none) */
  lean: number; tint: string;
  /** its bar's width (u) and fill picture (assets/ui: 009's Gauge_Hp_Full_Player, Gauge_Cargo_Full); `barFlash`: red and
   * larger for 0.18 s on each hit (009's fence) */
  barWidth: number; barImage: string; barFlash: boolean;
  /** its drops lie this long (s) where they land, collected only with the player within `pickup` and them on screen (009's
   * meat: 5 s, 12 u); 0: they fly onto the Stack at once */
  dropLife: number;
  hitSound: string; hitFx: string; dieSound: string; dieFx: string; dieParam: string; hideAfter: number;
  item: string; kind: string; drop: number; pickup: number;
}
export interface Health extends Component {
  readonly node: TransformNode; readonly team: string; hp: number; readonly max: number; readonly alive: boolean;
  /** a hit of `n` (from the point `from`: the knockback's direction) */
  damage(n: number, from?: Vector3): void;
  /** whole again and shown (a spawner reusing it) */
  revive(): void;
  /** where a shot aims: its middle */
  aim(): Vector3;
}
class HpBar {
  readonly mesh: Mesh; private tex: DynamicTexture; private last = -1; private lastHit = false; private img: HTMLImageElement | null = null;
  /** `width` u across (its height a seventh of it), `image` the fill's picture (009's gauges; none: a flat colour by level) */
  private holder: TransformNode; private sy = NaN; private lastLabel = "";
  /** the fill's flat colour (empty: by level, red → yellow → green) */
  color = "";
  /** drawn in this many steps (pills with gaps, each one full or empty: a machine's uses left, found 2026-12-14); 0: smooth */
  steps = 0;
  /** lying flat on its owner's top, `flat` u in from the centre toward the side the camera looks at (found 2026-12-14:
   *  a machine's uses read as a gauge printed on its lid); NaN: standing, facing the camera */
  flat = NaN;
  /** flat: this far along that side, to the right as read (to clear what stands on the lid) */
  flatAcross = 0;
  /** on one of its owner's sides, upright against it ("+x", "-x", "+z", "-z": that side of the owner's own axes, found
   *  2026-12-14: a gauge on a machine's body), `flat` u out from the centre, `flatAcross` u along it; "": not on a side */
  side = "";
  constructor(scene: Scene, name: string, parent: TransformNode, private y: number, width = 1.4, image?: string) {
    const h = this.holder = new TransformNode(name, scene); h.parent = parent; this.fit();
    this.tex = new DynamicTexture(name, { width: 256, height: 36 }, scene, false);
    this.mesh = CreatePlane(name, { width, height: width / 7 }, scene); this.mesh.parent = h;
    this.mesh.material = unlitSprite(name, scene, this.tex); this.mesh.billboardMode = Mesh.BILLBOARDMODE_ALL; this.mesh.isPickable = false;
    this.mesh.renderingGroupId = 1; // over the scene, as 009's bars on the screen (a crowd of bears hid them)
    this.mesh.setEnabled(false);
    if (image) { const im = new Image(); im.onload = () => { this.img = im; this.last = -1; }; im.src = image; }
  }
  /** its owner's scale left out, `y` u over it: again whenever that scale changed (a machine popping up from 0 when
   * bought: the scale it was made at put the bar 1000 times too high) */
  private fit() {
    const parent = this.holder.parent as TransformNode; parent.computeWorldMatrix(true); const s = parent.absoluteScaling;
    if (s.y === this.sy) return; this.sy = s.y;
    this.holder.position.y = this.y / (s.y || 1); this.holder.scaling.set(1 / (s.x || 1), 1 / (s.y || 1), 1 / (s.z || 1));
  }
  /** flat on the owner's top: face up, read from the camera (its text along the owner's side nearest the camera's view,
   *  so it lines up with the lid's edges), `flat` u toward that side */
  private lay() {
    const cam = this.mesh.getScene().activeCamera, parent = this.holder.parent as TransformNode; if (!cam) return;
    this.mesh.billboardMode = Mesh.BILLBOARDMODE_NONE; this.mesh.renderingGroupId = 0; // (printed on the lid: what stands before it hides it)
    const inv = parent.getWorldMatrix().clone().invert(), fw = cam.getForwardRay(1).direction;
    const l = Vector3.TransformNormal(fw, inv); // the camera's look in the owner's space
    // the owner's side the camera faces: the axis (±x / ±z) closest to its look on the ground, reversed
    const yaw = Math.abs(l.x) > Math.abs(l.z) ? (l.x > 0 ? -Math.PI / 2 : Math.PI / 2) : (l.z > 0 ? 0 : Math.PI);
    this.mesh.rotation.set(Math.PI / 2, yaw, 0);
    const toward = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)); // the side nearest the camera
    const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)); // its text's way, as read
    this.holder.position.x = toward.x * this.flat + right.x * this.flatAcross; this.holder.position.z = toward.z * this.flat + right.z * this.flatAcross;
  }
  /** upright on a side of its owner, facing out of it */
  private onSide() {
    this.mesh.billboardMode = Mesh.BILLBOARDMODE_NONE; this.mesh.renderingGroupId = 0; // (part of the machine: a wall before it hides it)
    const yaw = this.side === "+x" ? -Math.PI / 2 : this.side === "-x" ? Math.PI / 2 : this.side === "+z" ? Math.PI : 0;
    this.mesh.rotation.set(0, yaw, 0); // the plane's face (its −z) turned out of that side
    const out = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), f = isNaN(this.flat) ? 0 : this.flat;
    this.holder.position.x = out.x * f + right.x * this.flatAcross; this.holder.position.z = out.z * f + right.z * this.flatAcross;
  }
  /** its place across its owner (the owner's own space; the height stays `y` over it) */
  across(x: number, z: number) { this.holder.position.x = x; this.holder.position.z = z; }
  /** `hit`: red, a little larger (009's fence bar on a blow) */
  /** `label`: a word written across it (a meter's "MAX" once full) */
  draw(f: number, hit = false, label = "") {
    this.fit(); if (this.side) this.onSide(); else if (!isNaN(this.flat)) this.lay();
    f = Math.max(0, Math.min(1, f)); if (Math.abs(f - this.last) < 0.005 && hit === this.lastHit && label === this.lastLabel) return; this.last = f; this.lastHit = hit; this.lastLabel = label;
    const c = this.tex.getContext() as CanvasRenderingContext2D, W = 256, H = 36, r = 12;
    const round = (x0: number, y0: number, x1: number, y1: number, rr: number) => { c.beginPath(); c.moveTo(x0 + rr, y0); c.arcTo(x1, y0, x1, y1, rr); c.arcTo(x1, y1, x0, y1, rr); c.arcTo(x0, y1, x0, y0, rr); c.arcTo(x0, y0, x1, y0, rr); c.closePath(); };
    c.clearRect(0, 0, W, H); round(1, 1, W - 1, H - 1, r); c.fillStyle = hit ? "rgba(235,30,20,.9)" : "rgba(0,0,0,.55)"; c.fill();
    const n = Math.round(this.steps);
    if (n > 1) {
      // (each step a pill: lit while what is left reaches into it, the last one lit until nothing is left)
      const gap = 4, w = (W - 12 - gap * (n - 1)) / n, lit = Math.ceil(f * n - 1e-6), col = this.color || (f > 0.5 ? "#5bcc2a" : f > 0.25 ? "#f0c020" : "#e04040");
      for (let i = 0; i < n; i++) {
        const x0 = 6 + i * (w + gap); round(x0, 6, x0 + w, H - 6, Math.min(r - 4, w / 2));
        c.fillStyle = i < lit ? col : "rgba(255,255,255,.12)"; c.fill();
        if (i < lit) { c.save(); round(x0 + 2, 8, x0 + w - 2, 14, 3); c.fillStyle = "rgba(255,255,255,.35)"; c.fill(); c.restore(); } // (a shine along its top)
      }
    } else if (f > 0) {
      c.save(); round(6, 6, 6 + (W - 12) * f, H - 6, r - 4); c.clip();
      if (this.img) c.drawImage(this.img, 6, 6, W - 12, H - 12); else { c.fillStyle = this.color || (f > 0.5 ? "#5bcc2a" : f > 0.25 ? "#f0c020" : "#e04040"); c.fillRect(6, 6, (W - 12) * f, H - 12); }
      c.restore();
    }
    if (label) { c.font = "900 26px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 6; c.strokeStyle = "rgba(43,29,18,.9)"; c.strokeText(label, W / 2, H / 2 + 1); c.fillStyle = "#fff"; c.fillText(label, W / 2, H / 2 + 1); }
    this.mesh.scaling.setAll(hit ? 1.15 : 1);
    this.tex.update(true);
  }
}
const HEALTH: ComponentType<HealthDef> = {
  defaults: { hp: 100, team: "enemy", bar: "hit", barHeight: 2.4, flash: true, knockback: 0.6, floor: 0, hitMaterial: "", dieMaterial: "", lean: 0, tint: "", barWidth: 1.4, barImage: "", barFlash: false, dropLife: 0, hitSound: "", hitFx: "", dieSound: "", dieFx: "", dieParam: "", hideAfter: 1, item: "", kind: "", drop: 0, pickup: 3 },
  create(path, d, ctx, all) {
    const node = ctx.node(path); if (!node) return null;
    const tpl = d.item ? ctx.node(d.item) ?? null : null; tpl?.setEnabled(false);
    const bar = d.bar === "none" ? null : new HpBar(ctx.scene, `${path}:hp`, node, d.barHeight, d.barWidth || 1.4, d.barImage ? ctx.uiUrls[d.barImage] : undefined);
    let barHitT = 0;
    let barT = 0, flashT = 0, gone = 0, push: Vector3 | null = null, pushT = 1, dropped = 0;
    const hitMat = d.hitMaterial ? ctx.layoutMaterial?.(d.hitMaterial) ?? null : null, dieMat = d.dieMaterial ? ctx.layoutMaterial?.(d.dieMaterial) ?? null : null;
    const own = new Map<{ material: Material | null }, Material | null>();
    const meshes = () => node.getChildMeshes(false).filter((m): m is Mesh => m instanceof Mesh);
    // the parts leaning (Fence_Hit's curve as a share of `lean`) and their rest
    const tintC = /^#[0-9a-f]{6}$/i.test(d.tint) ? Color3.FromHexString(d.tint) : null;
    const leans = new Map<TransformNode, { t: number; rest: Quaternion }>();
    const leanAt = (t: number) => (t < 0.2 ? -(t / 0.2) : t < 0.383 ? -1 + 1.303 * ((t - 0.2) / 0.183) : t < 0.433 ? 0.303 * (1 - (t - 0.383) / 0.05) : 0);
    const h: Health = {
      type: "Health", path, node, team: d.team || "enemy", hp: Math.max(1, d.hp), max: Math.max(1, d.hp),
      get alive() { return this.hp > 0; },
      aim() { node.computeWorldMatrix(true); const { min, max } = node.getHierarchyBoundingVectors(true); return isFinite(min.y) ? new Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2) : node.getAbsolutePosition().clone(); },
      damage(n, from) {
        if (this.hp <= 0 || !node.isEnabled()) return;
        this.hp = Math.max(d.floor > 0 ? this.max * d.floor : 0, this.hp - n);
        barT = 1.5; flashT = d.flash ? 0.2 : 0; if (d.barFlash) barHitT = 0.18;
        if ((d.lean || tintC) && from) {
          let part: TransformNode | null = null, bd = Infinity;
          for (const c of node.getChildren((x) => x instanceof TransformNode, true) as TransformNode[]) { const q = c.getAbsolutePosition(), dd = Math.hypot(q.x - from.x, q.z - from.z); if (dd < bd) { bd = dd; part = c; } }
          if (part) { const was = leans.get(part); leans.set(part, { t: 0, rest: was?.rest ?? (part.rotationQuaternion ?? Quaternion.FromEulerAngles(part.rotation.x, part.rotation.y, part.rotation.z)).clone() }); }
        }
        if (from && d.knockback > 0) { const dir = node.getAbsolutePosition().subtract(from); dir.y = 0; if (dir.lengthSquared() > 1e-6) { push = dir.normalize().scale(d.knockback); pushT = 0; } }
        // its drops come out as the damage adds up (Lumber Chopper's meat), the last with its death
        if (tpl && d.drop > 0) { const due = Math.floor(((this.max - this.hp) / this.max) * d.drop); while (dropped < due) { dropped++; all.drop(tpl, d.kind || tpl.name, this.aim(), d.pickup, d.dropLife > 0 ? { spread: 2, hop: 1, flight: 1, grow: false, wait: true, life: d.dropLife } : {}); } }
        if (d.hitFx) ctx.act.fire(d.hitFx, this.aim()); if (d.hitSound) all.sound(d.hitSound, this.aim());
        all.emit("hit", path);
        if (this.hp > 0) return;
        if (d.dieParam) ctx.setParam(path, d.dieParam, true);
        if (d.dieFx) ctx.act.fire(d.dieFx, this.aim()); if (d.dieSound) ctx.act.sound(d.dieSound, this.aim());
        if (dieMat) for (const m of meshes()) { own.has(m) || own.set(m, m.material); m.material = dieMat; }
        gone = d.hideAfter; all.destroyed.push(path); all.emit("destroyed", path);
      },
      revive() { for (const [m, mat] of own) m.material = mat; this.hp = this.max; dropped = 0; gone = 0; barT = 0; node.setEnabled(true); if (d.dieParam) ctx.setParam(path, d.dieParam, false); },
      update(dt) {
        if (gone > 0) { gone -= dt; if (gone <= 0) { node.setEnabled(false); bar?.mesh.setEnabled(false); } }
        if (flashT > 0) {
          flashT -= dt; const on = flashT > 0 && Math.floor(flashT / 0.05) % 2 === 1;
          if (hitMat) { if (this.hp > 0) for (const m of meshes()) { own.has(m) || own.set(m, m.material); m.material = on ? hitMat : own.get(m)!; } }
          else for (const m of meshes()) { m.renderOverlay = on; m.overlayColor = new Color3(1, 0.15, 0.1); m.overlayAlpha = 0.6; }
        }
        for (const [part, l] of leans) {
          l.t += dt; const t = l.t;
          part.rotationQuaternion = l.rest.multiply(Quaternion.RotationAxis(Vector3.Forward(), (leanAt(t) * d.lean * Math.PI) / 180));
          if (tintC) for (const m of part.getChildMeshes(false).concat(part instanceof Mesh ? [part] : [])) { m.renderOverlay = t >= 0.133 && t < 0.333; m.overlayColor = tintC; m.overlayAlpha = 0.55; }
          if (t >= 0.433) { part.rotationQuaternion = l.rest.clone(); leans.delete(part); }
        }
        if (push && pushT < 1) { const step = Math.min(dt / 0.15, 1 - pushT); pushT += step; node.position.addInPlace(push.scale(step)); }
        if (bar) { barT -= dt; const show = this.hp > 0 && (d.bar === "always" || barT > 0); bar.mesh.setEnabled(show && node.isEnabled()); if (show) bar.draw(this.hp / this.max, (barHitT -= dt) > 0); }
      },
    };
    all.healths.set(path, h);
    return h;
  },
};

// ---- Enemy Spawner: characters placed in the scene (each with its own Animator; a Health each, else one of `hp`) come
// in groups of `group` every `interval` s, at most `alive` at once (`total` in all, 0: no end), from one of `spawns` to a
// free one of `stops` (in order: the places to attack from), and attack `target` (an object with a Health) every
// `attackEvery` s for `damage`. Dead, they go and come back later. `walkParam` (1 / 0) and `attackParam` (a trigger) are
// their Animator's. Do "spawn" sends a wave now; Do "stop" ends the spawning
export interface SpawnerDef {
  enemies: string[]; spawns: string[]; stops: string[]; target: string; group: number; interval: number; alive: number; total: number; start: number;
  speed: number; damage: number; attackEvery: number; hp: number; walkParam: string; attackParam: string;
  /** around the walls (systems/navgrid.ts), else straight */
  navigate: boolean;
  /** the first group runs this many times faster (009's intro rush: 1.8); a place freed in front is taken by the nearest
   * one behind (`moveUp`: 009's back rows stepping up); walking ones keep `apart` u from each other (0: they pass through) */
  firstRush: number; moveUp: boolean; apart: number;
}
const SPAWNER: ComponentType<SpawnerDef> = {
  defaults: { enemies: [], spawns: [], stops: [], target: "", group: 2, interval: 4, alive: 6, total: 0, start: 1, speed: 2.5, damage: 10, attackEvery: 1.2, hp: 100, walkParam: "", attackParam: "", navigate: true, firstRush: 1, moveUp: false, apart: 0 },
  create(path, d, ctx, all) {
    const self = ctx.node(path);
    const pt = (q: string) => ctx.node(q)?.getAbsolutePosition().clone() ?? null;
    const spawns = d.spawns.map(pt).filter((v): v is Vector3 => !!v), stops = d.stops.map(pt).filter((v): v is Vector3 => !!v);
    if (!spawns.length || !d.enemies.length) { console.warn(`[components] ${path}: an Enemy Spawner needs its enemies and a spawn point`); return null; }
    type E = { path: string; node: TransformNode; h: Health; state: "off" | "walk" | "fight" | "dead"; stop: number; t: number; walking: boolean | null; params: boolean; route: Vector3[]; rush?: number };
    const list: E[] = [];
    // (gathered on the first frame: the enemies' own Healths are built by then, whatever the layout's order)
    let ready = false;
    const gather = () => {
      ready = true;
      for (const q of d.enemies) {
        const node = ctx.node(q); if (!node) continue;
        let h = all.healths.get(q) ?? null;
        if (!h) { h = HEALTH.create(q, { ...(HEALTH.defaults), hp: d.hp }, ctx, all) as Health | null; if (h) all.extra.push(h); }
        if (!h) continue;
        node.setEnabled(false);
        list.push({ path: q, node, h, state: "off", stop: -1, t: 0, walking: null, params: true, route: [] });
      }
    };
    for (const q of d.enemies) ctx.node(q)?.setEnabled(false);
    let clock = d.start, sent = 0, stopped = false, wave = 0, groupsSent = 0;
    const taken = new Set<number>();
    const place = (n: TransformNode, w: Vector3) => { const par = n.parent as TransformNode | null; if (par) n.position.copyFrom(Vector3.TransformCoordinates(w, par.computeWorldMatrix(true).clone().invert())); else n.position.copyFrom(w); };
    const face = (n: TransformNode, to: Vector3) => { const p = n.getAbsolutePosition(), dx = to.x - p.x, dz = to.z - p.z; if (dx * dx + dz * dz > 1e-4) n.rotationQuaternion = Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0); };
    const param = (e: E, name: string, v: number | boolean) => { if (name && e.params) e.params = ctx.setParam(e.path, name, v); };
    // the target: its Health, or (an object holding several: a fence's sections) the one under it nearest `at`
    const boxes = new Map<Health, { min: Vector3; max: Vector3 }>();
    const target = (at?: Vector3): Health | null => {
      if (!d.target) return null;
      const own = all.healths.get(d.target); if (own) return own;
      let best: Health | null = null, bd = Infinity;
      for (const h of all.healths.values()) if (h.path.startsWith(d.target + "/") && h.alive && h.node.isEnabled()) { const q = h.node.getAbsolutePosition(), dd = at ? Math.hypot(q.x - at.x, q.z - at.z) : 0; if (dd < bd) { bd = dd; best = h; } }
      return best;
    };
    // the point of a target nearest a place (its meshes' box): where an enemy faces and walks to
    const near = (h: Health, p: Vector3) => {
      let b = boxes.get(h); if (!b) { h.node.computeWorldMatrix(true); b = h.node.getHierarchyBoundingVectors(true); boxes.set(h, b); }
      return isFinite(b.min.x) ? new Vector3(Math.max(b.min.x, Math.min(b.max.x, p.x)), p.y, Math.max(b.min.z, Math.min(b.max.z, p.z))) : h.node.getAbsolutePosition();
    };
    const send = (n: number) => {
      const first = groupsSent++ === 0;
      for (let i = 0; i < n; i++) {
        if (d.total > 0 && sent >= d.total) return;
        if (list.filter((e) => e.state === "walk" || e.state === "fight").length >= d.alive) return;
        const e = list.find((x) => x.state === "off"); if (!e) return;
        const at = spawns[(sent + i) % spawns.length].add(new Vector3((Math.random() - 0.5) * 1.5, 0, (Math.random() - 0.5) * 1.5));
        let s = -1; for (let k = 0; k < stops.length; k++) if (!taken.has(k)) { s = k; break; }
        if (s >= 0) taken.add(s);
        e.h.revive(); place(e.node, at); e.state = "walk"; e.stop = s; e.t = Math.random() * d.attackEvery; e.rush = first ? Math.max(1, d.firstRush) : 1; sent++;
        // its way there, around the walls (its last corner its place, or beside the target)
        const t0 = s >= 0 ? null : target(at), goal = s >= 0 ? stops[s] : t0 ? near(t0, at) : null;
        e.route = d.navigate && goal ? all.navGrid(ctx.zones, ctx.scene, ctx.nav).path(at, goal, navSettings(ctx.nav).radius) ?? [] : [];
        if (e.route.length && s >= 0) e.route[e.route.length - 1] = goal!.clone();
      }
    };
    const comp = {
      type: "EnemySpawner", path,
      get alive() { return list.filter((e) => e.state === "walk" || e.state === "fight").length; },
      get cleared() { return (stopped || (d.total > 0 && sent >= d.total)) && this.alive === 0; },
      /** a wave of `n` now (Do "spawn"); the regular ones go on */
      wave(n: number) { if (!ready) gather(); send(n); wave++; },
      stop() { stopped = true; },
      update(dt: number) {
        if (!ready) gather();
        if (all.ended || !self?.isEnabled()) return; // (its object off: no enemies until it turns on, an expansion bought)
        if (!stopped) { clock -= dt; if (clock <= 0) { clock = d.interval; send(d.group); } }
        for (const e of list) {
          if (e.state === "off") continue;
          const tgt = target(e.stop >= 0 ? stops[e.stop] : e.node.getAbsolutePosition());
          if (!e.h.alive) {
            if (e.state !== "dead") {
              const freed = e.stop;
              e.state = "dead"; if (e.stop >= 0) taken.delete(e.stop); e.stop = -1; param(e, d.walkParam, 0);
              // its place taken by the nearest one behind (a later place, or none), which walks up to it
              if (d.moveUp && freed >= 0) {
                let best: E | null = null, bd = Infinity;
                for (const o of list) { if (o === e || !o.h.alive || (o.state !== "walk" && o.state !== "fight") || (o.stop >= 0 && o.stop < freed)) continue; const q = o.node.getAbsolutePosition(), dd = Math.hypot(q.x - stops[freed].x, q.z - stops[freed].z); if (dd < bd) { bd = dd; best = o; } }
                if (best) { if (best.stop >= 0) taken.delete(best.stop); best.stop = freed; taken.add(freed); best.state = "walk"; best.route = []; }
              }
            }
            if (!e.node.isEnabled()) e.state = "off";
            continue;
          }
          let moving = false;
          if (e.state === "walk") {
            const end = e.stop >= 0 ? stops[e.stop] : tgt ? near(tgt, e.node.getAbsolutePosition()) : spawns[0];
            // along its route's corners, then straight to its place
            const goal = e.route.length > 1 ? e.route[0] : end;
            const p = e.node.getAbsolutePosition(), dx = goal.x - p.x, dz = goal.z - p.z, l = Math.hypot(dx, dz), step = d.speed * (e.rush ?? 1) * dt;
            face(e.node, goal); moving = true;
            const corner = e.route.length > 1;
            if (corner && l <= step) { place(e.node, new Vector3(goal.x, p.y, goal.z)); e.route.shift(); }
            else if (!corner && l <= Math.max(step, e.stop >= 0 ? 0.05 : 1.6)) { e.state = "fight"; e.rush = 1; moving = false; }
            else {
              const to = new Vector3(p.x + (dx / l) * step, p.y, p.z + (dz / l) * step);
              // (kept `apart` from the others: stepped aside from any too near, as 009's bears pass each other)
              if (d.apart > 0) for (const o of list) {
                if (o === e || (o.state !== "walk" && o.state !== "fight")) continue;
                const q = o.node.getAbsolutePosition(), ox = to.x - q.x, oz = to.z - q.z, ol = Math.hypot(ox, oz);
                if (ol > 1e-3 && ol < d.apart) { const k = Math.min(step, (d.apart - ol) * 0.5); to.x += (ox / ol) * k; to.z += (oz / ol) * k; }
              }
              place(e.node, to);
            }
          } else if (e.state === "fight" && tgt && tgt.alive) {
            // knocked more than 2 u off its place (hits' knockback): it walks back; else hits push it, wave after wave, out of
            // the turrets' range, and the wave is never cleared
            const p = e.node.getAbsolutePosition(), end = e.stop >= 0 ? stops[e.stop] : near(tgt, p);
            if (Math.hypot(end.x - p.x, end.z - p.z) > (e.stop >= 0 ? 2 : 3.6)) { e.state = "walk"; e.route = []; continue; }
            face(e.node, near(tgt, p));
            e.t += dt;
            if (e.t >= d.attackEvery) { e.t = 0; if (d.attackParam) { if (e.params) e.params = ctx.setParam(e.path, d.attackParam, true); } tgt.damage(d.damage, e.node.getAbsolutePosition()); all.emit("attack", e.path); }
          }
          if (moving !== e.walking) { e.walking = moving; param(e, d.walkParam, moving ? 1 : 0); }
        }
      },
    };
    all.spawners.set(path, comp);
    return comp;
  },
};

// ---- Turret: while its object is on (bought: a pad's Opens), it turns `yaw` (a part of it; empty: itself) toward the
// nearest enemy (a Health on the enemy team) within `range` at `turn` °/s, and within `aimAngle` of it fires every
// `interval` s: a copy of `bullet` (empty: a small glowing ball) from `muzzle` (a point on it; empty: its middle) homing in
// for `flight` s, hitting for `damage`; `recoil` (a part) kicks back, `muzzleFx` / `fireSound` play
export interface TurretDef { range: number; interval: number; damage: number; turn: number; aimAngle: number; yaw: string; muzzle: string; recoil: string; bullet: string; flight: number; muzzleFx: string; fireSound: string;
  /** a shot flies at `speed` u/s (0: in `flight` s), its nose along the flight; `trail` u of tracer behind it at most (0:
   * none; 009's 5, 0.15 s of flight) in `trailColor`, a glow card `glow` u across it (0: none; 009's 3) in `glowColor`
   * (fx/tracers.ts) */
  speed: number; trail: number; trailColor: string; glow: number; glowColor: string;
  /** `volley` shots each time, `volleyGap` s apart (009's twin: 2, 0.12); a shot's blast hits up to `splashMax` enemies
   * within `splash` u of where it lands (0: none; 009's twin 2, 3); `spin` a part turned about its middle at `spinSpeed`
   * rad/s while it has a target (009's rotary: 18); `shake` u of camera shake for `shakeTime` s on each blast and on
   * opening fire after a pause (009's twin 0.04 / 0.12, rotary 0.3 / 0.45); `appear`: it pops in when it turns on
   * (009's squash, 0.62 s) */
  volley: number; volleyGap: number; splash: number; splashMax: number; spin: string; spinSpeed: number; shake: number; shakeTime: number; appear: boolean;
  /** a smaller muzzle FX for the shots between the full ones, and how often the full `muzzleFx` plays instead (009's
   * rotary: every third shot); `clear` u: the player standing this near is pushed out as it appears under them */
  smallFx: string; fullEvery: number; clear: number;
  /** holds its fire (still aiming): an Events "set" Turret.hold false lets it go (009's finale: the rotary waits for the
   * camera, the other cannons fall silent) */
  hold: boolean }
const TURRET: ComponentType<TurretDef> = {
  defaults: { smallFx: "", fullEvery: 1, clear: 0, range: 10, interval: 0.6, damage: 25, turn: 540, aimAngle: 12, yaw: "", muzzle: "", recoil: "", bullet: "", flight: 0.25, muzzleFx: "", fireSound: "", speed: 0, trail: 0, trailColor: "#ffc740", glow: 0, glowColor: "#593a05", volley: 1, volleyGap: 0.12, splash: 0, splashMax: 3, spin: "", spinSpeed: 18, shake: 0, shakeTime: 0.3, appear: false, hold: false },
  create(path, d, ctx, all) {
    const node = ctx.node(path); if (!node) return null;
    const yaw = (d.yaw ? ctx.node(d.yaw) : null) ?? node, recoil = d.recoil ? ctx.node(d.recoil) ?? null : null;
    // the barrel tips a shot leaves from: several (commas) are taken in turn, as 009's twin fires its two barrels
    const muzzles = d.muzzle.split(",").map((x) => x.trim()).filter(Boolean).map((x) => ctx.node(x)).filter((x): x is TransformNode => !!x);

    let tpl = d.bullet ? ctx.node(d.bullet) ?? null : null;
    // (none: 009's shot core, a pale gold slug 0.3 × 0.3 × 0.95 along its flight, unlit)
    if (!tpl) { const m = CreateBox(`${path}:bullet`, { width: 0.3, height: 0.3, depth: 0.95 }, ctx.scene), mat = new StandardMaterial(`${path}:bullet`, ctx.scene); mat.emissiveColor = new Color3(1, 0.97, 0.62); mat.disableLighting = true; m.material = mat; m.isPickable = false; tpl = m; }
    tpl.setEnabled(false);
    const hex = (c: string, f: string) => Color3.FromHexString(/^#[0-9a-f]{6}$/i.test(c) ? c : f);
    const tracers = d.speed > 0 && (d.trail > 0 || d.glow > 0) ? all.tracers(ctx, { trailColor: hex(d.trailColor, "#ffc740"), width: 0.45, glowColor: hex(d.glowColor, "#593a05"), glowW: d.glow, glowL: (d.glow * 4) / 3 }) : null;
    const shots: { from: Vector3; hit: Health; t: number; dur: number; node: TransformNode }[] = [];
    const r0 = recoil?.position.clone() ?? null;
    let t = d.interval, kick = 1, aim: Health | null = null, pick = 0, shotN = 0;
    // the spinning part on a pivot at its middle (its own axis: a Gatling's barrel cluster), the volley's later shots, the
    // pop-in's state, how long it has been idle (opening fire after a pause shakes the camera)
    let spinNode: TransformNode | null = null, spinNow = 0, volleyLeft = 0, volleyT = 0, idle = 99, wasOn = false, appearT = 1;
    const spinPart = d.spin ? ctx.node(d.spin) ?? null : null;
    if (spinPart && spinPart.parent) {
      spinPart.computeWorldMatrix(true); const { min, max } = spinPart.getHierarchyBoundingVectors(true), c = min.add(max).scale(0.5);
      const par = spinPart.parent as TransformNode, inv = par.computeWorldMatrix(true).clone().invert(), local = Vector3.TransformCoordinates(c, inv);
      spinNode = new TransformNode(`${path}:spin`, ctx.scene); spinNode.parent = par; spinNode.position.set(local.x, local.y, spinPart.position.z);
      spinPart.parent = spinNode; spinPart.position.subtractInPlace(new Vector3(local.x, local.y, spinPart.position.z));
    }
    const base = node.scaling.clone();
    const enemies = () => [...all.healths.values()].filter((h) => h.team === "enemy" && h.alive && h.node.isEnabled());
    const shoot = (hit: Health) => {
      const tip = muzzles.length ? muzzles[shotN % muzzles.length] : null;
      const from = tip?.getAbsolutePosition().clone() ?? node.getAbsolutePosition().add(new Vector3(0, 1, 0));
      // the full FX every `fullEvery` shots, the smaller one between (009's rotary: a shot every 0.08 s, the full fire every third)
      const full = !d.smallFx || Math.round(d.fullEvery) <= 1 || shotN % Math.round(d.fullEvery) === 0;
      const fx = full ? d.muzzleFx : d.smallFx;
      shotN++;
      if (fx) ctx.act.fire(fx, from, tip ?? yaw); if (d.fireSound) all.sound(d.fireSound, from);
      if (d.speed > 0) {
        const copy = tpl!.instantiateHierarchy(null, undefined, (_src, c) => { c.name = `${path}:shot`; }) as TransformNode | null;
        if (copy) { copy.setEnabled(true); for (const k of copy.getDescendants(false)) k.setEnabled(true); copy.position.copyFrom(from); shots.push({ from, hit, t: 0, dur: Math.max(0.08, Vector3.Distance(from, hit.aim()) / d.speed), node: copy }); }
      } else all.flyCopy(tpl!, from, () => hit.aim(), d.flight, 0, (b) => { b.dispose(); land(hit, from, b.position); });
      kick = 0; all.emit("fire", path);
    };
    // a shot arrives: its target, and with a blast the nearest others within `splash` (to their middles, a body's reach
    // added), up to `splashMax` in all
    const land = (hit: Health, from: Vector3, at: Vector3) => {
      if (hit.alive) hit.damage(d.damage, from);
      if (d.splash > 0) {
        const near = enemies().filter((h) => h !== hit && Vector3.Distance(h.aim(), at) <= d.splash + 1).sort((a, b) => Vector3.Distance(a.aim(), at) - Vector3.Distance(b.aim(), at)).slice(0, Math.max(0, d.splashMax - 1));
        for (const h of near) h.damage(d.damage, from);
        if (d.shake > 0) all.shake(d.shake, d.shakeTime);
      }
    };
    const yawOf = () => (yaw.rotationQuaternion ?? Quaternion.FromEulerAngles(yaw.rotation.x, yaw.rotation.y, yaw.rotation.z)).toEulerAngles().y;
    const parentYaw = () => { const par = yaw.parent as TransformNode | null; return par ? par.absoluteRotationQuaternion.toEulerAngles().y : 0; };
    return {
      type: "Turret", path,
      update(dt: number) {
        if (recoil && r0 && kick < 1) { kick = Math.min(1, kick + dt / 0.15); const k = kick < 0.3 ? kick / 0.3 : 1 - (kick - 0.3) / 0.7; recoil.position.copyFrom(r0).addInPlace(new Vector3(0, 0, -0.15 * k)); }
        // the shots in flight: homing on their target while it lives (dropped when it dies), the tracer behind each
        for (let i = shots.length - 1; i >= 0; i--) {
          const s = shots[i]; s.t += dt;
          if (!s.hit.alive) { s.node.dispose(); shots.splice(i, 1); continue; }
          const to = s.hit.aim(), k = Math.min(1, s.t / s.dur), p = Vector3.Lerp(s.from, to, k);
          if (k >= 1) { s.node.dispose(); shots.splice(i, 1); land(s.hit, s.from, p); continue; }
          const dir = to.subtract(s.from), len = dir.length(); if (len < 1e-4) continue; dir.scaleInPlace(1 / len);
          s.node.position.copyFrom(p); s.node.rotationQuaternion = Quaternion.FromEulerAngles(-Math.asin(dir.y), Math.atan2(dir.x, dir.z), 0);
          tracers?.shots.push({ p, dir, trail: Math.min(len * k, d.speed * 0.15, d.trail) });
        }
        // turned on: it pops in (009's Appear: 0 → 1 → (1.2, 0.8) → (0.8, 1.2) → (1.1, 0.9) → 1 over 0.62 s, xz and y)
        const on = node.isEnabled();
        if (on && !wasOn && d.appear) appearT = 0;
        // appearing under the player: they are pushed out to its edge (009: the cannon's own body moves them off it)
        if (on && !wasOn && d.clear > 0 && all.player) {
          const p = all.player.getAbsolutePosition(), c = node.getAbsolutePosition(), dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz);
          if (l < d.clear) { const a = l > 1e-3 ? Math.atan2(dx, dz) : yawOf(); all.slide(all.player, new Vector3(c.x + Math.sin(a) * d.clear, p.y, c.z + Math.cos(a) * d.clear), 0.3); }
        }
        wasOn = on;
        if (appearT < 0.62) {
          appearT += dt; const keys: [number, number, number][] = [[0, 0, 0], [0.167, 1, 1], [0.28, 1.2, 0.8], [0.4, 0.8, 1.2], [0.51, 1.1, 0.9], [0.62, 1, 1]];
          let i = 1; while (i < keys.length - 1 && keys[i][0] < appearT) i++;
          const [t0, a0, b0] = keys[i - 1], [t1, a1, b1] = keys[i], k = Math.min(1, Math.max(0, (appearT - t0) / (t1 - t0))), xz = a0 + (a1 - a0) * k, y = b0 + (b1 - b0) * k;
          node.scaling.set(base.x * Math.max(0.001, xz), base.y * Math.max(0.001, y), base.z * Math.max(0.001, xz));
          if (appearT < 0.62) return;
        }
        if (spinNode) { const firing = !!aim?.alive && !d.hold; spinNow += ((firing ? d.spinSpeed : 0) - spinNow) * Math.min(1, dt * (firing ? 6 : 1.5)); spinNode.rotation.z += spinNow * dt; }
        if (volleyLeft > 0 && aim?.alive && !d.hold && (volleyT -= dt) <= 0) { volleyLeft--; volleyT = d.volleyGap; shoot(aim); }
        if (all.ended || !node.isEnabled()) return;
        const at = node.getAbsolutePosition();
        // the nearest live enemy in range, chosen again every 0.4 s (or when it dies)
        pick -= dt;
        if (pick <= 0 || !aim || !aim.alive || !aim.node.isEnabled()) {
          pick = 0.4; aim = null; let best = d.range;
          for (const h of all.healths.values()) { if (h.team !== "enemy" || !h.alive || !h.node.isEnabled()) continue; const q = h.node.getAbsolutePosition(), l = Math.hypot(q.x - at.x, q.z - at.z); if (l <= best) { best = l; aim = h; } }
        }
        t += dt;
        if (!aim) { idle += dt; return; }
        const q = aim.node.getAbsolutePosition(), want = Math.atan2(q.x - at.x, q.z - at.z) - parentYaw();
        let cur = yawOf(), diff = ((want - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        const max = (d.turn * Math.PI / 180) * dt; cur += Math.max(-max, Math.min(max, diff)); diff -= Math.max(-max, Math.min(max, diff));
        yaw.rotationQuaternion = Quaternion.FromEulerAngles(0, cur, 0);
        if (d.hold || Math.abs(diff) > (d.aimAngle * Math.PI) / 180 || t < d.interval) return;
        t = 0;
        if (idle > 1 && d.shake > 0 && d.splash <= 0) all.shake(d.shake, d.shakeTime); // (opening fire after a pause)
        idle = 0;
        shoot(aim); volleyLeft = Math.max(0, Math.round(d.volley) - 1); volleyT = d.volleyGap;
      },
    };
  },
};


// ---- Helper (D-177 item 6): a worker placed in the scene (a helper bulldozer, a miner; often off until a pad's Opens
// hires it) that works on its own: the nearest free Mineable of its `blocks` (a field, or blocks; empty: any), found
// around the walls (systems/navgrid.ts), mined from beside it every `interval` s, its items onto its own stack; full, or
// nothing left to mine, it takes them to its `counter` and unloads them there one every `unloadEvery` s; again.
// `reach` from its pivot to its front, `radius` its body for the paths; `walkParam` its Animator's (1 walking, 0 not)
// With `sources` (Item Sources) it fetches instead of mining: it walks to the nearest one that has items left, stands
// within its radius while the items fly onto its stack (one every source's interval), and takes them to the counter
// when full or when none is left (a hired worker carrying from a shelf to a counter)
export interface HelperDef {
  blocks: string[]; counter: string; capacity: number; speed: number; reach: number; radius: number; interval: number; unloadEvery: number;
  offsetY: number; offsetZ: number; spacing: number; columns: number; rows: number; gap: number; walkParam: string;
  /** after a block: reverse this far (facing it, like a dump truck backing out of its column) before the next way */
  backOut: number;
  /** its own lane: a block whose column (world X, this wide) another helper works is left to it, while others are free */
  lane: number;
  /** blocks this near the player are left to the player, while others are free; its way goes round the player */
  playerClear: number;
  /** its hits and breaks are heard only while on screen */
  quietOffScreen: boolean;
  /** Item Sources (or Stations: their finished items) it fetches from instead of mining (empty: it mines its `blocks`) */
  sources?: string[];
  /** the object whose Animator its parameters set (empty: its own; a character model under it) */
  animator?: string;
  /** an Animator parameter set while it carries anything (true / false) */
  carryParam?: string;
  /** an Animator parameter set on each item it carries, while it carries it (a pet lying in its arms; the item's Animator
   * as the Customers' `petAnimator` names it) */
  itemParam?: string;
  /** its load turned this many degrees about its up axis (a pet lying across the arms: 90) */
  loadTurn?: number;
  /** more machines (Stations) it serves as well as its Counter: it fetches what any of them takes while it has room, takes
   * it to the nearest one that takes it, and clears the finished items of each (Unity's staff working every machine, not
   * standing at one; found 2026-12-11) */
  counters?: string[];
  /** a Station its Counter's finished items go to: with nothing in its hands it first takes what its Counter (a Station)
   * has finished there (that one takes), then fetches again (Unity's staff: a cat done on its machine goes back to the
   * playground, so no machine keeps a finished pet the next one waits for; empty: off) */
  clearTo?: string;
  /** Clears to, else (found 2026-12-11: a pet with services still to do waits on its own spot, not the playground): a
   *  second Station for its Counter's finished items that `clearTo` does not take; each goes to the first that takes it */
  clearAlso?: string;
  /** an object it walks back to and waits at, facing its way, with nothing to fetch and empty hands (Unity's staff
   * going back to their machine's place: MoveToTargetCommand; empty: it waits where it last unloaded) */
  waitAt?: string;
  /** Supplies (Unity's staff restocking their machine, found 2026-12-12): Item Sources of its machines' supplies. With
   *  empty hands, a machine of its (Counter or More machines) down to `supplyAt` uses: it fetches `supplyCarry` of that
   *  machine's supply from the source giving that kind and brings them in, before anything else (empty: never) */
  supplyFrom?: string[]; supplyAt?: number; supplyCarry?: number;
}
type Mine = Component & { foot: { cx: number; cz: number; hx: number; hz: number }; claimedBy: string | null; hit(by: ItemStack | null, quiet?: boolean): boolean; readonly mineable: boolean };
type CounterC = Component & { readonly spot: Vector3; radius: number; receive(n: TransformNode, kind: string): boolean };
const HELPER: ComponentType<HelperDef> = {
  defaults: { blocks: [], counter: "", capacity: 6, speed: 4, reach: 1.6, radius: 0.9, interval: 0.35, unloadEvery: 0.1, offsetY: 1.4, offsetZ: -1.2, spacing: 0.32, columns: 2, rows: 2, gap: 0.42, walkParam: "", backOut: 0, lane: 0, playerClear: 0, quietOffScreen: false, sources: [], animator: "", carryParam: "", clearTo: "", waitAt: "", supplyFrom: [], supplyAt: 3, supplyCarry: 3 },
  create(path, d, ctx, all) {
    const node = ctx.node(path); if (!node) return null;
    const st = new ItemStack(node, ctx.scene, { capacity: d.capacity, offsetX: 0, offsetY: d.offsetY, offsetZ: d.offsetZ, spacing: d.spacing, kinds: "", columns: d.columns, rows: d.rows, gap: d.gap, max: false });
    if (d.loadTurn) st.holder.rotationQuaternion = Quaternion.FromEulerAngles(0, (d.loadTurn * Math.PI) / 180, 0);
    // (its walking and Animator parameter: systems/walker.ts, the Patrol's too)
    const w = new Walker(node, (name, v) => ctx.setParam(d.animator || path, name, v));
    let state: "think" | "go" | "mine" | "fetch" | "unload" = "think", job: Mine | null = null, t = 0, stuck = 0, backing = false;
    let src: (Component & SourceC) | null = null, carrying: boolean | null = null, held = new Set<TransformNode>();
    // (Supplies: the machine it fetches for, while it does)
    let supFor: StationC | null = null;
    const startSupply = () => {
      if (!d.supplyFrom?.length || st.items.length || st.incoming) return false;
      const m = machines().find((x) => !!x.supplyKind && !!ctx.node(x.path)?.isEnabled() && (x.supplyLeft ?? Infinity) <= (d.supplyAt ?? 3));
      const s = m ? d.supplyFrom.map((q) => all.get<Component & SourceC & { kind: string }>(q, "ItemSource")).find((x) => !!x && x.kind === m.supplyKind && x.left) : null;
      if (!m || !s) return false;
      st.addTop(m.supplyKind!, Math.max(1, d.supplyCarry ?? 3)); supFor = m; src = s; state = "fetch"; stuck = 0; t = 0; goTo(s.spot); return true;
    };
    // (unloading to a Station: only what it takes, the pets' orders too)
    const machinePaths = () => [d.counter, ...(d.counters ?? [])].filter((q, i, a) => !!q && a.indexOf(q) === i);
    const machines = () => machinePaths().map((q) => all.get<StationC>(q, "Station")).filter((x): x is StationC => !!x);
    const fits = (n: TransformNode, kind: string) => { const ms = machines(); return !machinePaths().length || (!ms.length && !!d.counter) || ms.some((c) => c.acceptsItem(n, kind)); };
    // (clearing: its Counter's finished items to `clearTo`, what that one takes; `dest` where its load goes)
    let dest: "counter" | "clear" = "counter";
    // (`clearTo`, else `clearAlso`: the one that takes what it holds, the first otherwise)
    const clearSts = () => [d.clearTo, d.clearAlso].filter((q): q is string => !!q).map((q) => all.get<StationC>(q, "Station")).filter((x): x is StationC => !!x);
    const clearTo = () => { const ss = clearSts(), top = st.items[st.items.length - 1]; return (top ? ss.find((x) => x.acceptsItem(top.node, top.kind)) : undefined) ?? ss[0] ?? null; };
    const clears = (n: TransformNode, kind: string) => clearSts().some((x) => x.acceptsItem(n, kind));
    const want = () => (dest === "clear" ? clears : fits);
    const hasFor = (x: Component & SourceC) => ("leftFor" in x ? (x as unknown as StationC).leftFor(want()) : x.left);
    const sources = () => (d.sources ?? []).map((q) => all.get<Component & SourceC>(q, "ItemSource") ?? all.get<Component & SourceC>(q, "Station")).filter((x): x is Component & SourceC => !!x && hasFor(x));
    // (a roaming Station's: the place of the item it would hand over, nearest the Helper)
    const spotOf = (s: SourceC) => ("spotFor" in s ? (s as unknown as StationC).spotFor(want(), here()) : s.spot);
    const near = (s: SourceC) => { const q = spotOf(s); return Math.hypot(here().x - q.x, here().z - q.z); };
    const mine = (m: Mine) => !d.blocks.length || d.blocks.some((r) => m.path === r || m.path.startsWith(r + "/"));
    const here = () => w.here();
    const edge = (m: Mine) => { const p = here(), dx = Math.max(0, Math.abs(p.x - m.foot.cx) - m.foot.hx), dz = Math.max(0, Math.abs(p.z - m.foot.cz) - m.foot.hz); return Math.hypot(dx, dz); };
    // (its way keeps around the other helpers and, with "Leave to the player", the player's bulldozer too)
    const others = (): Body[] => {
      const out = [...all.helpers].filter((h) => h !== node && h.isEnabled()).map((h) => { const q = h.getAbsolutePosition(); return { x: q.x, z: q.z, r: d.radius }; });
      const pl = d.playerClear > 0 ? all.player?.getAbsolutePosition() : undefined; if (pl) out.push({ x: pl.x, z: pl.z, r: d.radius + (all.playerShape?.side ?? 1) });
      return out;
    };
    const goTo = (to: Vector3) => { w.route = all.navGrid(ctx.zones, ctx.scene, ctx.nav).path(here(), to, d.radius, others()) ?? [to.clone()]; };
    const face = (to: Vector3) => w.face(to);
    const counter = () => {
      // (more machines: the nearest that takes what it holds)
      const top = st.items[st.items.length - 1], ms = d.counters?.length && top ? machines().filter((c) => c.acceptsItem(top.node, top.kind)) : [];
      if (ms.length) { const p = here(); return ms.sort((a, b) => Math.hypot(a.spot.x - p.x, a.spot.z - p.z) - Math.hypot(b.spot.x - p.x, b.spot.z - p.z))[0] as unknown as CounterC; }
      return d.counter ? all.get<CounterC>(d.counter, "Counter") ?? all.get<CounterC>(d.counter, "Station") : null; // (a Station: it takes what it works on)
    };
    // reverse straight back from the block it finished (still facing it), then think from there
    const backOff = () => {
      if (d.backOut <= 0) return;
      const r = node.rotationQuaternion?.toEulerAngles().y ?? node.rotation.y, p = here();
      w.route = [new Vector3(p.x - Math.sin(r) * d.backOut, 0, p.z - Math.cos(r) * d.backOut)]; backing = true;
    };
    // the block to take: the nearest free one, leaving the player's and the other helpers' lanes while others are free
    const choose = (free: Mine[]): Mine => {
      let pool = free;
      const pl = all.player?.getAbsolutePosition();
      if (d.playerClear > 0 && pl) { const far = pool.filter((m) => Math.hypot(m.foot.cx - pl.x, m.foot.cz - pl.z) > d.playerClear); if (far.length) pool = far; }
      if (d.lane > 0) {
        const taken = [...all.mineables.values()].filter((m) => (m as Mine).claimedBy && (m as Mine).claimedBy !== path).map((m) => (m as Mine).foot.cx);
        const own = pool.filter((m) => !taken.some((x) => Math.abs(x - m.foot.cx) < d.lane / 2)); if (own.length) pool = own;
      }
      const p = here(); return pool.slice().sort((a, b) => Math.hypot(a.foot.cx - p.x, a.foot.cz - p.z) - Math.hypot(b.foot.cx - p.x, b.foot.cz - p.z))[0];
    };
    all.helpers.add(node);
    return {
      type: "Helper", path, stack: st, counter: d.counter,
      get state() { return state; },
      update(dt: number) {
        if (all.ended || !node.isEnabled()) return;
        let moving = false;
        // walking a route
        if (w.route.length) {
          // facing its way at once, at its speed at once; backing out still facing the block
          moving = true;
          if (w.step(dt, { speed: d.speed, turn: !backing }).corner && backing) backing = false;
        } else if (supFor && state === "fetch") {
          // Supplies: fetch them, then bring them in
          const k = supFor.supplyKind!;
          if (!src || !src.left || st.roomFor(k) <= 0 || !ctx.node(supFor.path)?.isEnabled()) { state = "unload"; t = 0; goTo(supFor.spot); }
          else if (near(src) <= src.radius) { t += dt; if (t >= src.interval) { t = 0; if (!src.give(st, d.quietOffScreen && !all.seen(here()))) { state = "unload"; goTo(supFor.spot); } } }
          else if (++stuck > 3) { state = st.items.length ? "unload" : "think"; if (!st.items.length) { supFor = null; src = null; } }
          else goTo(spotOf(src));
        } else if (supFor && state === "unload") {
          const m = supFor;
          if (Math.hypot(here().x - m.spot.x, here().z - m.spot.z) > m.radius) goTo(m.spot);
          else { t += dt; if (t >= d.unloadEvery) { t = 0; const it = st.popWhere((k) => k === m.supplyKind); if (!it) { supFor = null; src = null; state = "think"; } else if (!m.supplyIn?.(it.node, it.kind)) it.node.dispose(); } }
        } else if (state === "think" && startSupply()) {
          // (on its way to a machine's supplies)
        } else if (state === "think" && (d.sources?.length || d.clearTo)) {
          // (its machine with something finished for `clearTo`, the first of them; held items no machine takes now: full)
          const ms = machines(), own = (clearTo() ? ms.find((m) => m.leftFor(clears)) : null) ?? ms[0] ?? null;
          const full = !!own && !ms.some((m) => m.free && st.items.every((x) => m.acceptsItem(x.node, x.kind)));
          if (!st.items.length && !st.incoming) dest = "counter";
          // (its hands full for a Counter that is full and has finished: what it holds goes to `clearTo` first, then it
          // clears: Unity's staff drop the held cat at the playground before taking the done one off their machine)
          else if (dest === "counter" && own && clearTo() && full && own.leftFor(clears) && st.items.every((x) => clears(x.node, x.kind))) dest = "clear";
          if (!st.items.length && !st.incoming && own && clearTo() && own.leftFor(clears)) { dest = "clear"; src = own as unknown as Component & SourceC; state = "fetch"; stuck = 0; t = 0; goTo(own.spot); }
          else {
            const list = dest === "clear" ? [] : sources();
            if (st.room <= 0 || (!list.length && st.items.length)) { const c = dest === "clear" ? clearTo() : counter(); if (c) { state = "unload"; goTo(c.spot); } }
            else if (list.length) { src = list.sort((a, b) => near(a) - near(b))[0]; state = "fetch"; stuck = 0; t = 0; goTo(spotOf(src)); }
            else if (!st.items.length && !st.incoming && d.waitAt) {
              // nothing to do: back to its place, then facing the way that object faces
              const h = ctx.node(d.waitAt), at = h?.getAbsolutePosition();
              if (h && at) { if (Math.hypot(here().x - at.x, here().z - at.z) > 0.4) goTo(at); else face(at.add(h.forward)); }
            }
          }
        } else if (state === "fetch") {
          if (!src || !hasFor(src) || st.room <= 0) { src = null; state = "think"; }
          else if (near(src) <= src.radius) { t += dt; if (t >= src.interval) { t = 0; if (!src.give(st, d.quietOffScreen && !all.seen(here()), want(), here())) { src = null; state = "think"; } } }
          else if (++stuck > 3) { src = null; state = "think"; } // (no way there: think again)
          else goTo(spotOf(src));
        } else if (state === "think") {
          const free = [...all.mineables.values()].filter((m) => mine(m as Mine) && (m as Mine).mineable && !(m as Mine).claimedBy) as Mine[];
          if (st.room <= 0 || (!free.length && st.items.length)) { const c = counter(); if (c) { state = "unload"; goTo(c.spot); } }
          else if (free.length) {
            job = choose(free); job.claimedBy = path; state = "go"; goTo(new Vector3(job.foot.cx, 0, job.foot.cz));
          }
        } else if (state === "go") {
          if (!job || !job.mineable) { if (job) job.claimedBy = null; job = null; state = "think"; }
          else if (edge(job) <= d.reach + 0.8) { state = "mine"; t = 0; stuck = 0; }
          else if (++stuck > 3) { job.claimedBy = null; job = null; state = "think"; } // (no way there: another one)
          else goTo(new Vector3(job.foot.cx, 0, job.foot.cz));
        } else if (state === "mine") {
          if (!job || !job.mineable) { if (job) job.claimedBy = null; job = null; state = "think"; }
          else {
            face(new Vector3(job.foot.cx, 0, job.foot.cz)); t += dt;
            if (t >= d.interval) {
              t = 0; job.hit(st, d.quietOffScreen && !all.seen(new Vector3(job.foot.cx, 0, job.foot.cz)));
              if (!job.mineable) { job.claimedBy = null; job = null; state = "think"; backOff(); }
            }
          }
        } else if (state === "unload") {
          const c = dest === "clear" ? clearTo() : counter();
          if (!c) state = "think";
          else if (Math.hypot(here().x - c.spot.x, here().z - c.spot.z) > c.radius) goTo(c.spot);
          else { t += dt; if (t >= d.unloadEvery) { t = 0; const it = st.pop(); if (!it) state = "think"; else if (!c.receive(it.node, it.kind)) { st.push(it.kind, it.node); state = "think"; } } }
        }
        w.animate(moving, d.walkParam);
        const holds = st.items.length + st.incoming > 0;
        if (d.carryParam && holds !== carrying) { carrying = holds; ctx.setParam(d.animator || path, d.carryParam, holds); }
        if (d.itemParam) {
          const now = new Set(st.items.map((x) => x.node));
          for (const n of now) if (!held.has(n)) { const q = all.itemPaths.get(n); if (q) ctx.setParam(q, d.itemParam, true); }
          for (const n of held) if (!now.has(n)) { const q = all.itemPaths.get(n); if (q) ctx.setParam(q, d.itemParam, false); }
          held = now;
        }
      },
    } as Component & { stack: ItemStack; readonly state: string };
  },
};

// ---- Events (When → Do): an object's rules, each a "when" and a list of things to do, in game time (an action's
// `after` s from its rule's firing). A rule fires once unless `once` is false (then each time its condition starts
// again: entering the zone again, money reaching the value again after it fell). The same data the agent writes.
/** a rule runs the first time only, unless `once` is false; a UI button's rule each press unless `once` is true (Unity's
 * Button: its On Click runs on every click) */
export const ruleOnce = (r: { on: string; once?: boolean }) => r.once ?? r.on !== "button";
export type WhenKind = "cond" | "bodyIn" | "jointBreak" | "start" | "enter" | "exit" | "padPaid" | "money" | "sold" | "collected" | "mined" | "served" | "counter" | "destroyed" | "cleared" | "tap" | "signal" | "timelineEnd" | "win" | "fail" | "button";
export type DoKind = "timeline" | "camera" | "fx" | "sound" | "active" | "fade" | "money" | "endcard" | "clip" | "param" | "guide" | "unlock" | "count" | "spawn" | "stopSpawn" | "set" | "ui" | "uifill" | "uishow" | "uianim" | "shake" | "vibrate" | "haptic" | "setcount" | "text" | "brightness" | "walk" | "move" | "turn" | "stopfx";
export interface EventAction { do: DoKind; target?: string; value?: string | number | boolean; name?: string; after?: number }
export interface EventRule {
  on: WhenKind;
  /** enter / exit: a trigger zone's path (the player inside it); padPaid: the pad; tap: the object ("": this one);
   * signal: the signal's name; timelineEnd: the timeline; jointBreak: the Rigidbody whose Fixed Joint broke ("": any) */
  target?: string;
  /** start: seconds after the start; money: the amount reached */
  value?: number;
  once?: boolean;
  /** conditions checked as it happens (all of them; `any`: one is enough): met, `do` runs, else `else` (none: it waits to
   * happen again). When "cond" is these conditions becoming true */
  if?: EventCond[];
  any?: boolean;
  do: EventAction[];
  else?: EventAction[];
}
/** a condition (Unity's Visual Scripting If): a number compared (`op`, ">=" by default) with `value`, an object on or off,
 * the player in a zone or not, a chance (0 … 1) */
export type CondKind = "counter" | "money" | "collected" | "sold" | "mined" | "served" | "destroyed" | "bodiesIn" | "active" | "inZone" | "chance";
export type CondOp = ">=" | ">" | "<=" | "<" | "==" | "!=";
export interface EventCond { if: CondKind; target?: string; op?: CondOp; value?: number | string | boolean }
export const COND_OPS: CondOp[] = [">=", ">", "==", "!=", "<=", "<"];
export function compare(a: number, op: CondOp | undefined, b: number) {
  switch (op ?? ">=") { case ">": return a > b; case "<=": return a <= b; case "<": return a < b; case "==": return a === b; case "!=": return a !== b; default: return a >= b; }
}
export interface EventsDef { rules: EventRule[] }
/** what a When → Do "UI element" action does to it */
export const UI_DOES = ["show", "hide", "fill", "punch", "shake", "in", "loop", "stop"] as const;
// a text floated up from a point and faded (a pad's "+1 customer", a "Level up!"): over the game's canvas (DOM), from the
// point 1 u up to 2.2 u over 1.2 s, a quick grow at first, white with a thick dark edge, 56 canvas units high, in `font`
// (assets/fonts)
function floatText(scene: Scene, at: Vector3, text: string, font: string) {
  const eng = scene.getEngine(), cv = eng.getRenderingCanvas(); if (!cv || !scene.activeCamera || typeof document === "undefined") return;
  const el = document.createElement("div"); el.className = "pk-float-text"; el.textContent = text;
  Object.assign(el.style, { position: "fixed", left: "0", top: "0", pointerEvents: "none", zIndex: "40", whiteSpace: "nowrap", color: "#fff", fontWeight: "800",
    fontFamily: font ? `"${font}", system-ui, sans-serif` : "system-ui, sans-serif", textShadow: "0 4px 0 rgba(0,0,0,.45)", WebkitTextStroke: "0.16em #2b1d12", paintOrder: "stroke fill" });
  document.body.append(el);
  const t0 = performance.now(), life = 1200;
  const step = () => {
    const k = (performance.now() - t0) / life; if (k >= 1 || !el.isConnected || !scene.activeCamera) { el.remove(); return; }
    const r = cv.getBoundingClientRect(), w = eng.getRenderWidth(), hh = eng.getRenderHeight();
    const p = Vector3.Project(at.add(new Vector3(0, 1 + 1.2 * k, 0)), Matrix.IdentityReadOnly, scene.getTransformMatrix(), new Viewport(0, 0, w, hh));
    const grow = k < 0.12 ? 0.6 + (k / 0.12) * 0.5 : k < 0.2 ? 1.1 - ((k - 0.12) / 0.08) * 0.1 : 1;
    el.style.fontSize = `${Math.round(56 * canvasScale())}px`;
    // kept whole inside the canvas: a point near the screen's edge (a pad at the side) moves the text in, not off
    const m = 12 * canvasScale(), hw = (el.offsetWidth * grow) / 2, th = el.offsetHeight * grow;
    const x = Math.min(Math.max(r.left + (p.x / w) * r.width, r.left + m + hw), r.right - m - hw);
    const y = Math.min(Math.max(r.top + (p.y / hh) * r.height, r.top + m + th), r.bottom - m);
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%) scale(${grow})`;
    el.style.opacity = String(k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3);
    requestAnimationFrame(step);
  };
  step();
}
function uiAction(id: string, what: string, value: unknown) {
  if (what === "show" || what === "hide") screenUi.show(id, what === "show");
  else if (what === "fill") screenUi.setFill(id, Number(value) || 0);
  else if ((UI_DOES as readonly string[]).includes(what)) screenUi.animate(id, what as "punch" | "shake" | "in" | "loop" | "stop");
}
const EVENTS: ComponentType<EventsDef> = {
  defaults: { rules: [] },
  create(path, d, ctx, all) {
    const self = ctx.node(path);
    let time = 0;
    const queue: { at: number; a: EventAction }[] = [];
    const run = (a: EventAction) => {
      switch (a.do) {
        case "timeline": if (a.target) ctx.act.timeline(a.target); break;
        case "camera": if (a.target) ctx.act.move(a.target); break;
        // (at an object when the rule names one: an FX of the FX Pool plays there, not in the pool)
        case "fx": if (a.target) { const at = a.name ? ctx.node(a.name)?.getAbsolutePosition() : undefined; ctx.act.fire(a.target, at); } break;
        // an FX object stopped as Unity's ParticleSystem.Stop does: no new particles, the ones alive finish (found 2026-12-12:
        // the opening's rain ends as the shop opens, the drops still falling, not cut off)
        case "stopfx": if (a.target) for (const n of a.target.split(",")) if (n.trim()) ctx.act.stopFx?.(n.trim()); break;
        case "sound": if (a.target) ctx.act.sound(a.target); break;
        case "active": { const n = a.target ? ctx.node(a.target) : self; n?.setEnabled(a.value !== false && a.value !== "false"); break; }
        // (faded out over `value` s and then switched off: 009's light wall over its locked field goes, it does not blink out)
        case "fade": { const n = a.target ? ctx.node(a.target) : self; if (n) all.fadeOut(n, Math.max(0.05, Number(a.value) || 0.5)); break; }
        case "money": all.money?.add(Number(a.value) || 0); break;
        // the phone's haptics (the Vibration API: Android's browsers and ad views; iOS's Safari has none, so it does nothing there)
        case "vibrate": try { navigator.vibrate?.(Math.min(1000, Math.max(5, Number(a.value) || 40))); } catch { /* not allowed here */ } break;
        // Supercent's playables' haptic (fx/haptics.ts): Light or Medium, through the app's channel, Android's Vibration API
        // or an iPhone's switch tap
        case "haptic": haptic(String(a.value || "light")); break;
        // the screen UI (ui.json's elements, by id): a Filled image's amount, an element shown or hidden
        // a UI element (ui.json's, by id): `name` what it does: show, hide, fill (to `value`, 0 … 1), or an animation (punch,
        // shake, in, loop, stop). (uifill / uishow / uianim: the three it was before, still read)
        case "ui": if (a.target) uiAction(a.target, a.name || "show", a.value); break;
        case "text": { const n = a.target ? ctx.node(a.target) : self; if (n && a.value !== undefined && a.value !== "") floatText(ctx.scene, n.getAbsolutePosition().clone(), String(a.value), a.name ?? ""); break; }
        case "uifill": if (a.target) screenUi.setFill(a.target, Number(a.value) || 0); break;
        case "uishow": if (a.target) screenUi.show(a.target, a.value !== false && a.value !== "false"); break;
        // a UI element's animation: a punch or a shake once (any element), its entrance and loop again, its loop, or still
        case "uianim": if (a.target) screenUi.animate(a.target, (a.value || "punch") as "punch" | "shake" | "in" | "loop" | "stop"); break;
        // the camera shaken (the Turret's): `value` u for `name` s
        // the scene's brightness (found 2026-12-11: an abandoned shop dark at the start, lighter with each thing cleaned):
        // 1 as made, under 1 darker, eased over the name's seconds (Unity: the lights' and the ambient's intensity a
        // script or a timeline changes)
        case "brightness": ctx.act.brightness?.(Math.max(0, Number(a.value) || 0), Math.max(0, Number(a.name) || 0)); break;
        // the player walks there by itself, the stick held (a story's walk: Unity's NavMeshAgent.SetDestination on it)
        // an object sent to another's place over seconds (a second number: a jump that high), turned toward its way
        case "move": {
          const n = a.target ? ctx.node(a.target) : self, to = a.name ? ctx.node(a.name) : null; if (!n || !to) break;
          const [secs, high] = String(a.value ?? "").split(/[\s,]+/).map(Number);
          const from = n.getAbsolutePosition().clone(), goal = to.getAbsolutePosition().clone();
          const dx = goal.x - from.x, dz = goal.z - from.z;
          if (Math.hypot(dx, dz) > 0.05) {
            // its world turn: the yaw of its way, its parent's turn taken out
            const yaw = Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0), par = n.parent as TransformNode | null;
            const inv = par ? Quaternion.FromRotationMatrix(par.getWorldMatrix().getRotationMatrix()).invert() : Quaternion.Identity();
            n.rotationQuaternion = inv.multiply(yaw);
          }
          all.moving.set(n, { a: from, b: goal, t: 0, d: Math.max(0.05, secs || 1), h: Math.max(0, high || 0) });
          break;
        }
        case "turn": {
          // DOTween's DOLookAt (AxisConstraint.Y): turned on the ground to face the other object over seconds (0: at once);
          // found 2026-12-14: a "move" turns it toward its way, so a pet jumping onto a seat faced away from the bowl
          const n = a.target ? ctx.node(a.target) : self, to = a.name ? ctx.node(a.name) : null; if (!n || !to) break;
          const from = n.getAbsolutePosition(), goal = to.getAbsolutePosition(), dx = goal.x - from.x, dz = goal.z - from.z;
          if (Math.hypot(dx, dz) < 1e-4) break;
          const par = n.parent as TransformNode | null;
          const inv = par ? Quaternion.FromRotationMatrix(par.getWorldMatrix().getRotationMatrix()).invert() : Quaternion.Identity();
          const b = inv.multiply(Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0));
          const a0 = n.rotationQuaternion?.clone() ?? Quaternion.FromEulerVector(n.rotation);
          all.turning.set(n, { a: a0, b, t: 0, d: Math.max(0, Number(a.value) || 0) });
          break;
        }
        case "walk": { const n = a.target ? ctx.node(a.target) : null; if (n) { const q = n.getAbsolutePosition(); all.walkTo = { x: q.x, z: q.z, speed: Math.max(0, Number(a.value) || 0) }; } break; }
        case "shake": all.shake(Math.max(0, Number(a.value) || 0.3), Math.max(0.05, Number(a.name) || 0.3)); break;
        case "endcard": all.endCard(a.value === "fail" ? "fail" : "win"); break;
        case "clip": if (a.target && a.value) ctx.act.clip(a.target, String(a.value)); break;
        case "guide": all.guideTarget = a.target ? a.target : null; break;
        // a wave from an Enemy Spawner now (its value: how many), or the spawning ended
        case "spawn": { const sp = a.target ? all.spawners.get(a.target) : undefined; sp?.wave(Math.max(1, Number(a.value) || 1)); break; }
        case "stopSpawn": { const sp = a.target ? all.spawners.get(a.target) : undefined; sp?.stop(); break; }
        // a component's field set while the game runs (`name` "Type.field", or "field" on the first of the object's that has
        // it): a spawner's `alive` raised for a later stage, a turret's `hold` while the camera flies there
        case "set": {
          if (!a.target || !a.name) break;
          const [t1, f1] = a.name.includes(".") ? a.name.split(".", 2) : ["", a.name];
          const comp = t1 ? all.get(a.target, t1) : all.all().find((c) => c.path === a.target && f1 in (all.defs.get(c) ?? {})) ?? null;
          const def = comp ? all.defs.get(comp) : undefined;
          if (!def) { console.warn(`[components] set: no ${a.name} on ${a.target}`); break; }
          const v = a.value, cur = def[f1];
          def[f1] = typeof cur === "boolean" ? v === true || v === "true" : typeof cur === "number" ? Number(v) || 0 : v === "true" ? true : v === "false" ? false : v;
          break;
        }
        // a named counter (a step's number, things done): added to (by its value, else 1)
        case "count": if (a.target) all.vars.set(a.target, (all.vars.get(a.target) ?? 0) + (a.value === undefined || a.value === "" ? 1 : Number(a.value) || 0)); break;
        // a named counter set to a number (a variable: the stage, a choice made)
        case "setcount": if (a.target) all.vars.set(a.target, Number(a.value) || 0); break;
        // the Mineables at or under the object, opened in a wave from the one nearest the player
        case "unlock": {
          const root = a.target || path, list = all.all().filter((c): c is Component & { locked: boolean; unlock(w: number): void } => c.type === "Mineable" && (c.path === root || c.path.startsWith(root + "/")) && (c as unknown as { locked: boolean }).locked);
          const p = all.player?.getAbsolutePosition() ?? Vector3.Zero(), dist = (c: Component) => { const n = ctx.node(c.path); return n ? Vector3.Distance(n.getAbsolutePosition(), p) : 0; };
          list.sort((x, y) => dist(x) - dist(y)).forEach((c, i) => c.unlock(i * 0.04));
          break;
        }
        case "param": if (a.target && a.name) ctx.act.param(a.target, a.name, a.value === "trigger" || a.value === undefined ? "trigger" : typeof a.value === "string" ? (a.value === "true" ? true : a.value === "false" ? false : Number(a.value)) : a.value); break;
      }
    };
    const fired = new Set<EventRule>();
    // a condition now
    const on = (v: unknown) => v !== false && v !== "false" && v !== 0;
    const holds = (c: EventCond): boolean => {
      const n = Number(c.value) || 0;
      switch (c.if) {
        case "counter": return !!c.target && compare(all.vars.get(c.target) ?? 0, c.op, n);
        case "money": return compare(all.money?.value ?? 0, c.op, n);
        case "collected": return compare(all.counted("collected", c.target), c.op, n);
        case "sold": return compare(all.counted("sold", c.target), c.op, n);
        case "mined": return compare(c.target ? all.minedUnder(c.target) : all.mined, c.op, n);
        case "served": return compare(all.served, c.op, n);
        case "destroyed": return compare(c.target ? all.destroyed.filter((q) => q === c.target || q.startsWith(c.target + "/")).length : all.destroyed.length, c.op, n);
        case "bodiesIn": return !!c.target && compare(bodiesIn(c.target), c.op, n);
        case "active": { const nd = c.target ? ctx.node(c.target) : self; return !!nd && nd.isEnabled() === on(c.value ?? true); }
        case "inZone": return !!c.target && inZone(c.target) === on(c.value ?? true);
        case "chance": return Math.random() < (c.value === undefined || c.value === "" ? 0.5 : n);
      }
      return true;
    };
    const met = (r: EventRule) => !r.if?.length || (r.any ? r.if.some(holds) : r.if.every(holds));
    const fire = (r: EventRule) => {
      if (ruleOnce(r) && fired.has(r)) return;
      const list = met(r) ? r.do : r.else ?? [];
      if (list !== r.do && !list.length) return; // (not met, nothing else to do: it may happen again)
      fired.add(r); all.emit("rule", path);
      for (const a of list) { const after = Math.max(0, Number(a.after) || 0); if (after <= 0) run(a); else queue.push({ at: time + after, a }); }
    };
    // what the rules wait for: the components' events, the timelines', a tap
    all.on((name, from) => { for (const r of d.rules) if ((r.on === "padPaid" && r.target === from && name === "padPaid") || (r.on === "jointBreak" && name === "jointBreak" && (!r.target || r.target === from)) || (r.on === name && (name === "win" || name === "fail"))) fire(r); });
    ctx.onSignal((_t, name) => { for (const r of d.rules) if (r.on === "signal" && r.target === name) fire(r); });
    // a UI button pressed (ui.json's, by its id: the editor's Canvas makes them)
    if (d.rules.some((r) => r.on === "button")) screenUi.onPress.push((id) => { for (const r of d.rules) if (r.on === "button" && r.target === id) fire(r); });
    ctx.onTimelineEnd((t) => { for (const r of d.rules) if (r.on === "timelineEnd" && r.target === t) fire(r); });
    if (d.rules.some((r) => r.on === "tap")) {
      let down: { x: number; y: number; t: number } | null = null;
      // a press on a control (a screen button, a field) or on what says it is not the game's (`data-pk-notap`: the
      // play-test's own bar and windows, the Inspector's Pick, which takes the press itself) is not a tap on an object
      // under it; any other press is (a picture over the scene that lets no click through still passes it on)
      addEventListener("pointerdown", (e) => { down = notTap(e.target) ? null : { x: e.clientX, y: e.clientY, t: performance.now() }; }, { capture: true });
      addEventListener("pointerup", (e) => {
        const dn = down; down = null; if (!dn || Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 12 || performance.now() - dn.t > 400) return;
        const hits = ctx.pick(e.clientX, e.clientY); if (!hits.length) return;
        for (const r of d.rules) if (r.on === "tap") { const n = r.target ? ctx.node(r.target) : self; if (n && hits.some((hit) => hit === n || hit.isDescendantOf(n))) fire(r); }
      }, { capture: true });
    }
    // edge conditions: in a zone or not, money at the value or not
    const was = new Map<EventRule, boolean>();
    const within = (zone: string, p: Vector3) => {
      const b = ctx.zones.triggers.get(zone);
      if (b) return p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ;
      const n = ctx.node(zone); if (!n) return false; // an object without a trigger box: within 1.5 u of it
      const q = n.getAbsolutePosition(); return Math.hypot(p.x - q.x, p.z - q.z) <= 1.5;
    };
    const inZone = (zone: string) => { const p = all.player?.getAbsolutePosition(); return !!p && within(zone, p); };
    // the Rigidbodies in a zone (a crate pushed onto its spot)
    const bodiesIn = (zone: string) => all.bodies?.countIn((p) => within(zone, p)) ?? 0;
    return {
      type: "Events", path,
      update(dt) {
        time += dt;
        for (const r of d.rules) {
          let now: boolean | null = null;
          if (r.on === "start") now = time >= (Number(r.value) || 0);
          // the rule's conditions becoming true (no other "when")
          else if (r.on === "cond") now = !!r.if?.length && (r.any ? r.if.filter((c) => c.if !== "chance").some(holds) : r.if.filter((c) => c.if !== "chance").every(holds));
          else if (r.on === "bodyIn" && r.target) now = bodiesIn(r.target) >= (Number(r.value) || 1);
          else if (r.on === "enter" && r.target) now = inZone(r.target);
          else if (r.on === "exit" && r.target) now = !inZone(r.target);
          else if (r.on === "money") now = !!all.money && all.money.value >= (Number(r.value) || 0);
          // (by kind when the rule names one: "gold sold reach 1")
          else if (r.on === "sold") now = all.counted("sold", r.target) >= (Number(r.value) || 1);
          else if (r.on === "collected") now = all.counted("collected", r.target) >= (Number(r.value) || 1);
          else if (r.on === "counter") now = !!r.target && (all.vars.get(r.target) ?? 0) >= (Number(r.value) || 1);
          // destroyed: of all, or those at or under the target (a group of enemies); cleared: a spawner done and none left
          else if (r.on === "destroyed") now = (r.target ? all.destroyed.filter((q) => q === r.target || q.startsWith(r.target + "/")).length : all.destroyed.length) >= (Number(r.value) || 1);
          else if (r.on === "cleared") { const sp = r.target ? all.spawners.get(r.target) : [...all.spawners.values()][0]; now = !!sp?.cleared; }
          else if (r.on === "served") now = all.served >= (Number(r.value) || 1);
          // blocks broken: all of them, or those at or under the target (a field)
          else if (r.on === "mined") now = (r.target ? all.minedUnder(r.target) : all.mined) >= (Number(r.value) || 1);
          if (now === null) continue;
          const before = was.get(r) ?? (r.on === "exit" ? true : false); // (exit: only after having been inside)
          was.set(r, now);
          if (now && !before) { if (!ruleOnce(r)) fired.delete(r); fire(r); }
        }
        for (let i = queue.length - 1; i >= 0; i--) if (queue[i].at <= time) { const q = queue.splice(i, 1)[0]; run(q.a); }
      },
    };
  },
};

/** the component types by name: their defaults (the editor's spec, editor/componentspec.ts, describes their fields) */
export const COMPONENT_TYPES: Record<string, ComponentType<never>> = Object.fromEntries(Object.entries({ PlayerController: PLAYER, Money: MONEY, UnlockPad: PAD, EndCard: END, Ball: BALL, IdleTimer: IDLE, Events: EVENTS, Stack: STACK, ItemSource: SOURCE, SellPoint: SELL, Conveyor: CONVEYOR, GuideArrow: GUIDE, QuestList: QUEST, Mineable: MINE, Counter: COUNTER, Station: STATION, MoneyPile: PILE, Customers: CUSTOMERS, ServiceIcon: SERVICE_ICON, RandomText: RANDOM_TEXT, Pickup: PICKUP, MeterBar: METER_BAR, GridLayoutGroup: GRID_LAYOUT, FaceCamera: FACE_CAMERA, Outline: OUTLINE, Haptics: HAPTICS, DynamicBone: DYNAMIC_BONE, LabelSpread: LABEL_SPREAD, Health: HEALTH, EnemySpawner: SPAWNER, Turret: TURRET, Helper: HELPER, Tween: TWEEN, TrailRenderer: TRAIL, LineRenderer: LINE, Rigidbody: BODY, Light: LIGHT, AudioListener: LISTENER, SortingGroup: SORTGROUP, LODGroup: LODGROUP, Patrol: PATROL, CinemachineCamera: VCAM, CinemachineBrain: BRAIN, Camera: CAMERA, ReflectionProbe: PROBE, LightProbeGroup: PROBE_GROUP, ...CONSTRAINTS }).map(([k, v]) => [k, v as unknown as ComponentType<never>]));
/** a component the project itself defines (its own gameplay: a machine, a staff job, a counter of its own), put on layout
 * objects like the kit's and read the same way (`s.components.get(path, type)`): the project's file calls this once, at
 * import (src/components/<Name>.ts, imported by src/main.ts before the start call). Without `create` it is a data
 * component: its object carries the fields (the Inspector shows them through the project's src/components/<Name>.spec.ts,
 * dev only) and the project's code reads them from `get(path, type).def`, every frame if it likes, so an edit in the
 * editor or a variant needs no code change. A kit type's name cannot be taken. */
export function defineComponent<D extends object>(type: string, t: { defaults: D; create?: ComponentType<D>["create"] }): void {
  if (!/^[A-Z][A-Za-z0-9]{1,40}$/.test(type)) throw new Error(`component type "${type}": a capitalised name, letters and digits`);
  if (COMPONENT_TYPES[type] && !PROJECT_TYPES.has(type)) throw new Error(`component type "${type}" is the kit's: choose another name`);
  PROJECT_TYPES.add(type);
  const create: ComponentType<D>["create"] = t.create ?? ((path, def) => ({ type, path, def } as Component & { def: D }));
  COMPONENT_TYPES[type] = { defaults: t.defaults, create } as unknown as ComponentType<never>;
}
/** the types the project defined (defineComponent), for the editor's Add Component list */
export const PROJECT_TYPES = new Set<string>();
/** a component's defaults, a deep copy: a nested default (a Tween's curve, a list) is the kit's constant, never to be
 * changed through the copy (the second review of 2026-12-03) */
export const componentDefaults = (type: string): Record<string, unknown> | null => (COMPONENT_TYPES[type] ? structuredClone(COMPONENT_TYPES[type].defaults as Record<string, unknown>) : null);
export const isComponentDef = (c: unknown): c is ComponentDef => !!c && typeof c === "object" && typeof (c as ComponentDef).type === "string";

/** the layout's components, built for the game */
export class Components {
  private list: Component[] = [];
  /** the walls and triggers the components move in (the play-test's Physics Debugger draws them) */
  readonly zones: Zones;
  /** the object the follow camera follows instead of the project's follow point (a Player Controller's) */
  follow: TransformNode | null = null;
  /** the Cinemachine Cameras and their Brain (systems/vcam.ts): the game camera's aim asks it each frame */
  readonly cine = new CineBrain();
  /** the locked looks (Mineable `lockedColor`), by the mesh drawn with the copy */
  readonly lockedLooks = new Map<unknown, LockedLook>();
  /** the camera shake (009's): the strongest running one wins, easing out over its time */
  private shakeAmp = 0; private shakeDur = 1; private shakeT = 1;
  shake(amp: number, dur: number) { const now = Math.max(0, 1 - this.shakeT / this.shakeDur) * this.shakeAmp; if (amp >= now) { this.shakeAmp = amp; this.shakeDur = Math.max(0.01, dur); this.shakeT = 0; } }
  /** this frame's shake offset for the camera's target (scene/start.ts) */
  shakeOffset(dt: number): Vector3 { this.shakeT += dt; const k = Math.max(0, 1 - this.shakeT / this.shakeDur) * this.shakeAmp; return k > 0 ? new Vector3((Math.random() * 2 - 1) * k, 0, (Math.random() * 2 - 1) * k) : Vector3.Zero(); }
  /** an object slid to a world point over `dur` s (the Turret pushing the player off the spot it appears on): its own
   * update is left alone, so a player who drives meanwhile wins the next frame */
  private slides: { node: TransformNode; to: Vector3; t: number; dur: number }[] = [];
  /** an object faded out over `dur` s and then switched off (its meshes' own materials are left alone: each gets a copy) */
  private fades: { node: TransformNode; t: number; dur: number; mats: { m: MeshLike; was: Material | null; copy: Material }[]; seen: { m: MeshLike; was: number }[] }[] = [];
  fadeOut(node: TransformNode, dur: number) {
    if (this.fades.some((f) => f.node === node) || !node.isEnabled()) return;
    const mats: { m: MeshLike; was: Material | null; copy: Material }[] = [], seen: { m: MeshLike; was: number }[] = [];
    for (const m of node.getChildMeshes(false) as unknown as MeshLike[]) {
      const src = m.material as Material | null; if (!src) continue;
      // a material whose plugin cannot be made again by its name alone (a shader graph's, the wind's: they take more than
      // the material) is not copied: the mesh's own visibility fades instead
      let copy: Material | null = null;
      try { copy = src.clone(`${src.name}:fade`) as Material | null; } catch { copy = null; }
      if (!copy) { const v = m as unknown as { visibility: number }; seen.push({ m, was: v.visibility }); continue; }
      copy.alpha = src.alpha; copy.transparencyMode = 2; m.material = copy; mats.push({ m, was: src, copy });
    }
    this.fades.push({ node, t: 0, dur, mats, seen });
  }
  private runFades(dt: number) {
    for (let i = this.fades.length - 1; i >= 0; i--) {
      const f = this.fades[i]; f.t += dt;
      const k = Math.max(0, 1 - f.t / f.dur);
      for (const x of f.mats) x.copy.alpha = k;
      for (const x of f.seen) (x.m as unknown as { visibility: number }).visibility = x.was * k;
      if (f.t < f.dur) continue;
      f.node.setEnabled(false);
      for (const x of f.mats) { x.m.material = x.was; x.copy.dispose(); }
      for (const x of f.seen) (x.m as unknown as { visibility: number }).visibility = x.was;
      this.fades.splice(i, 1);
    }
  }
  /** the screen UI's fills bound to the game (UiFillBind): each eased toward its value over its full (the first frame: at
   * once, so a bar starts where the game does) */
  private filling = new Set<string>();
  /** the value a screen UI element follows (UiFollow: a fill's, a number's) */
  private followed(f: UiFollow): number { return f.to === "money" ? this.money?.value ?? 0 : f.to === "counter" ? this.vars.get(f.name ?? "") ?? 0 : this.counted(f.to, f.name || undefined); }
  /** the screen UI's elements, listed once in the shipped game (they never change there) and each frame in the edit mode
   * (where they do): 2026-11-30 (review), an Object.entries each frame for the fills and again for the counts */
  private uiListed: [string, typeof screenUi.data.elements[string]][] | null = null; private uiOf: unknown = null;
  private uiList() {
    if (import.meta.env.DEV || !this.uiListed || this.uiOf !== screenUi.data.elements) { this.uiListed = Object.entries(screenUi.data.elements); this.uiOf = screenUi.data.elements; }
    return this.uiListed;
  }
  private runFills(dt: number) {
    for (const [id, e] of this.uiList()) {
      const f = e.make?.filled, b = f?.bind; if (!f || !b || !(b.max > 0)) continue;
      const v = this.followed(b);
      const goal = Math.min(1, Math.max(0, v / b.max)), first = !this.filling.has(id); this.filling.add(id);
      if (Math.abs(goal - f.amount) < 0.002) { if (goal !== f.amount) screenUi.setFill(id, goal); continue; }
      screenUi.setFill(id, first ? goal : f.amount + (goal - f.amount) * Math.min(1, dt * 8));
    }
  }
  /** the screen UI's number texts bound to the game (UiCount): rolled to a new value over its time, a punch and the change
   * floating up as it starts (the first frame: at once) */
  private rolls = new Map<string, { from: number; to: number; t: number; shown: number }>();
  private runCounts(dt: number) {
    for (const [id, e] of this.uiList()) {
      const c = e.make?.kind === "text" ? e.make.count : undefined; if (!c) continue;
      const v = this.followed(c);
      let r = this.rolls.get(id);
      if (!r) { r = { from: v, to: v, t: 1, shown: v }; this.rolls.set(id, r); screenUi.setCount(id, v); continue; }
      if (v !== r.to) {
        if (c.float) screenUi.floatChange(id, v - r.to);
        if (c.punch) screenUi.animate(id, "punch");
        r.from = r.shown; r.to = v; r.t = 0;
      }
      if (r.t >= 1) continue;
      r.t = Math.min(1, r.t + dt / Math.max(0.01, c.time ?? 0.5));
      const k = 1 - (1 - r.t) * (1 - r.t); // (eased out: fast, then settling)
      r.shown = r.from + (r.to - r.from) * k;
      screenUi.setCount(id, Math.round(r.shown));
    }
  }
  slide(node: TransformNode, to: Vector3, dur: number) { this.slides = this.slides.filter((s) => s.node !== node); this.slides.push({ node, to, t: 0, dur: Math.max(0.05, dur) }); }
  private runSlides(dt: number) {
    for (let i = this.slides.length - 1; i >= 0; i--) {
      const s = this.slides[i]; s.t += dt;
      const p = s.node.getAbsolutePosition(), k = Math.min(1, dt / Math.max(dt, s.dur - s.t + dt));
      const x = p.x + (s.to.x - p.x) * k, z = p.z + (s.to.z - p.z) * k;
      const par = s.node.parent as TransformNode | null, w = new Vector3(x, p.y, z);
      if (par) s.node.position.copyFrom(Vector3.TransformCoordinates(w, par.computeWorldMatrix(true).clone().invert())); else s.node.position.copyFrom(w);
      if (s.t >= s.dur) this.slides.splice(i, 1);
    }
  }
  /** the objects whose meshes are not ground (systems/ground.ts): the players, the balls */
  readonly notGround = new Set<TransformNode>();
  /** where the player walks by itself (Events › walk the player to), at `speed` (0: its own); null when it is there */
  walkTo: { x: number; z: number; speed: number } | null = null;
  /** objects on their way (Events › move an object to, found 2026-12-12: a story's cat walking in, jumping up and away) */
  readonly moving = new Map<TransformNode, { a: Vector3; b: Vector3; t: number; d: number; h: number }>();
  /** the turns ("turn": DOLookAt on the ground), eased over d seconds */
  readonly turning = new Map<TransformNode, { a: Quaternion; b: Quaternion; t: number; d: number }>();
  /** a Ground for one body (its own jump and fall), every one leaving out the objects above */
  groundFor(scene: Scene, maxStep: number) { return new Ground(scene, { maxStep, ignore: (m) => { for (const n of this.notGround) if (m === n || m.isDescendantOf(n)) return true; return false; } }); }
  /** what pushes a Ball: the Player Controllers' feet, speeds and radii */
  readonly pushers: Pusher[] = [];
  /** the Rigidbodies, stepped together (made by the first) */
  bodies: BodyWorld | null = null;
  /** Unity's Audio Listener: the object a 3D Audio Source is heard from (the last one made; none: the Main Camera) */
  listener: TransformNode | null = null;
  /** a Mineable hit by the player's push (true: it broke): the Player Controller's kick */
  onPush: ((broke: boolean) => void) | null = null;
  /** the follow point's lift toward screen-up (u), by orientation (the Player Controller's) */
  followLift = { portrait: 0, landscape: 0 };
  /** the player: a Player Controller's object (who stands on a pad) */
  player: TransformNode | null = null;
  /** the wallet (a Money component's), or null */
  money: Wallet | null = null;
  /** the game has ended with this card */
  ended: "win" | "fail" | null = null;
  /** the End Card component's (set when there is one) */
  endCardHook: ((kind: "win" | "fail") => void) | null = null;
  /** the player's Stack (a Stack component's), the item template a pad's bills copy, the items collected and sold */
  stack: ItemStack | null = null;
  billTemplate: TransformNode | null = null;
  /** how a pad's payment flies in (the Money component's Pay fields) */
  payLook: { time: number; hop: number; spread: number; look?: FlyLook } = { time: 0.25, hop: 1, spread: 0 };
  collected = 0; sold = 0;
  private byKind = { collected: new Map<string, number>(), sold: new Map<string, number>() };
  /** an item collected or sold (of `kind`): the totals and the kind's */
  count(what: "collected" | "sold", kind: string) { this[what]++; const m = this.byKind[what]; m.set(kind, (m.get(kind) ?? 0) + 1); }
  /** items collected or sold, of `kind` (empty: all) */
  counted(what: "collected" | "sold", kind?: string) { return kind ? this.byKind[what].get(kind) ?? 0 : this[what]; }
  /** the When → Do lists' named counters */
  readonly vars = new Map<string, number>();
  /** a component's sound (an Audio Source's object), at most every 60 ms each (a pad paying, items streaming) */
  private heard = new Map<string, number>();
  sound(path: string, at?: Vector3) { const t = performance.now(); if (t - (this.heard.get(path) ?? -1e9) < 60) return; this.heard.set(path, t); this.act?.sound(path, at); }
  act: ComponentContext["act"] | null = null;
  /** the player's footprint (its Player Controller's reach and half width) */
  playerShape: { reach: number; side: number } | null = null;
  /** the Healths by their object's path (what turrets shoot, what enemies attack), the Enemy Spawners, what has been
   * destroyed (in order), and Healths a spawner made itself */
  readonly healths = new Map<string, Health>();
  readonly spawners = new Map<string, { wave(n: number): void; stop(): void; readonly cleared: boolean; readonly alive: number }>();
  readonly destroyed: string[] = [];
  readonly extra: Component[] = [];
  /** the Mineables by path (what helpers mine), the helpers' objects (they keep out of each other's way), the ground's
   * navigation (made on first use) */
  readonly mineables = new Map<string, Component>();
  readonly helpers = new Set<TransformNode>();
  /** items that are scene objects (Customers' pets), by their node: their path, for their own Animator (a Station's
   * item parameter) */
  readonly itemPaths = new Map<TransformNode, string>();
  /** the pets' orders (Customers with Services), by the pet's node */
  readonly orders = new Map<TransformNode, PetOrder>();
  /** pets whose owners came back for them before their order was done (Customers' Come back after): a Station that takes
   *  only finished orders takes these too */
  readonly demanded = new Set<TransformNode>();
  /** each item's meters (0 … 1) by name, by its node: a pet's joy filled on a Station with a Meter, read by Customers' Tip */
  readonly meters = new Map<TransformNode, Map<string, number>>();
  meter(nd: TransformNode, name: string) { return this.meters.get(nd)?.get(name) ?? 0; }
  setMeter(nd: TransformNode, name: string, v: number) { let m = this.meters.get(nd); if (!m) this.meters.set(nd, (m = new Map())); m.set(name, Math.max(0, Math.min(1, v))); }
  private nav: NavGrid | null = null;
  /** the walkers' grid (navgrid.ts): the walls, and the drawn meshes in a walker's way as Unity's NavMesh bake has them,
   * the moving ones left out (the player, a ball, a Rigidbody: what the ground leaves out too) */
  navGrid(zones: Zones, scene?: Scene, nav?: { radius?: number; height?: number; step?: number }) {
    const ns = navSettings(nav);
    return (this.nav ??= new NavGrid(zones, 0.5, scene ? (floor) => meshObstacles(scene, (m) => { for (const n of this.notGround) if (m === n || m.isDescendantOf(n)) return true; return false; }, { floor, step: ns.step, height: ns.height }) : null, ns));
  }
  /** customers who have paid, what they paid in all and in tips; the Money Piles by their object's path */
  served = 0; earned = 0; tips = 0;
  readonly piles = new Map<string, MoneyPile>();
  /** blocks broken (Mineables), and by whom (a field's count) */
  mined = 0;
  private minedPaths: string[] = [];
  minedUnder(root: string) { return this.minedPaths.filter((p) => p === root || p.startsWith(root + "/")).length; }
  /** items lying on the ground, waiting for room on the Stack (a broken block's) */
  /** (`fresh`: just landed, flies on at once when the Stack has room; once it has waited, only within `pickup`) */
  private loose: { node: TransformNode; kind: string; pickup: number; fresh: boolean; life: number }[] = [];
  /** how many items lie on the ground now (009's meat carpet during a wave: a check, and the editor's Stats) */
  get lying() { return this.loose.length; }
  /** how many of `kind` lie on the ground (or are falling there) */
  lyingOf(kind: string) { return this.loose.filter((x) => x.kind === kind).length + (this.falling.get(kind) ?? 0); }
  /** an object of the scene laid down as a loose item where it stands (a Pickup's): out of its parent, its world place kept,
   * collected as a dropped one is (the player within `pickup` u, it on screen, the Stack with room) */
  lay(node: TransformNode, kind: string, pickup: number) {
    if (this.loose.some((x) => x.node === node)) return;
    node.computeWorldMatrix(true); node.setParent(null);
    this.loose.push({ node, kind, pickup, fresh: false, life: 0 });
  }
  private falling = new Map<string, number>();
  /** a copy of `tpl` jumped out from `from` onto the ground nearby; it flies onto the Stack once the player is within
   * `pickup` and the Stack has room */
  /** an item bursting out of `from` onto the ground (`spread` u at most, from 40 % of it; `hop` high; over `flight` s,
   * growing from a fifth of its size), then loose: onto the Stack at once when it has room; `wait`: it lies there until
   * the player comes within `pickup` with it on screen (009's meat by the fence), gone after `life` s (0: never) */
  drop(tpl: TransformNode, kind: string, from: Vector3, pickup: number, o: { spread?: number; hop?: number; flight?: number; grow?: boolean; wait?: boolean; life?: number } = {}) {
    const sp = o.spread ?? 1.7, a = Math.random() * Math.PI * 2, r = sp * (0.4 + Math.random() * 0.6), ground = from.y - 0.3;
    const to = new Vector3(from.x + Math.cos(a) * r, Math.max(0.05, ground), from.z + Math.sin(a) * r);
    const hop = (o.hop ?? 1.2) * (0.82 + Math.random() * 0.36), grow = o.grow ?? o.flight !== undefined;
    this.falling.set(kind, (this.falling.get(kind) ?? 0) + 1);
    this.flyCopy(tpl, from.add(new Vector3(0, 0.4, 0)), () => to, o.flight ?? 0.35, hop, (copy) => { this.falling.set(kind, (this.falling.get(kind) ?? 1) - 1); this.loose.push({ node: copy, kind, pickup, fresh: !o.wait, life: o.life ?? 0 }); }, grow);
  }
  /** the guide's target set by a When → Do list (null: its own list's) */
  guideTarget: string | null = null;
  private flights: { node: TransformNode; from: Vector3; to: () => Vector3; t: number; dur: number; hop: number; done: () => void; grow?: Vector3; look?: FlyLook; base?: Quaternion; shrinkFrom?: Vector3 }[] = [];
  /** squash-and-stretch after a landing: `a` its size, fading over `d` s */
  private squashes: { node: TransformNode; base: Vector3; t: number; d: number; a: number }[] = [];
  /** a squash and stretch of `node` where it is (a landing): `amount` 0–1 of its size, over `time` s */
  squash(node: TransformNode, amount: number, time = 0.35) {
    const had = this.squashes.find((x) => x.node === node); if (had) { had.t = 0; had.a = amount; return; }
    this.squashes.push({ node, base: node.scaling.clone(), t: 0, d: time, a: amount });
  }
  /** a world point on screen (the guide's pointer shows only while its target is not) */
  seen(q: Vector3) { return this.onScreen(q); }
  /** a world point on screen (the active camera's view, a 4 % margin): a lying item is never collected out of sight */
  private onScreen(q: Vector3) {
    const sc = this.scene, cam = sc?.activeCamera; if (!sc || !cam) return true;
    const e = sc.getEngine(), w = e.getRenderWidth(), h = e.getRenderHeight();
    const v = Vector3.Project(q, Matrix.IdentityReadOnly, sc.getTransformMatrix(), cam.viewport.toGlobal(w, h));
    return v.x > w * 0.04 && v.x < w * 0.96 && v.y > h * 0.04 && v.y < h * 0.96 && v.z > 0 && v.z < 1;
  }
  /** a node flown in world space from `from` to a moving point over `dur` s with a hop (Bulldozer Master's) */
  fly(node: TransformNode, from: Vector3, to: () => Vector3, dur: number, hop: number, done: () => void, look?: FlyLook) {
    const f: (typeof this.flights)[number] = { node, from: from.clone(), to, t: -(look?.delay ?? 0), dur, hop, done, look };
    if (look && (look.spins || look.flips)) f.base = (node.rotationQuaternion ?? Quaternion.FromEulerVector(node.rotation)).clone();
    if (f.t < 0) node.setEnabled(false);
    this.flights.push(f);
  }
  /** a copy of a template object (its meshes as instances), flown; `arrived` gets the copy (else it is disposed) */
  flyCopy(tpl: TransformNode, from: Vector3, to: () => Vector3, dur: number, hop: number, arrived?: (copy: TransformNode) => void, grow = false, look?: FlyLook) {
    const copy = tpl.instantiateHierarchy(null, undefined, (_src, c) => { c.name = `${tpl.name}:copy`; }) as TransformNode | null;
    if (!copy) return;
    copy.setEnabled(true); for (const k of copy.getDescendants(false)) { k.setEnabled(true); if ("isPickable" in k) (k as { isPickable: boolean }).isPickable = false; }
    copy.position.copyFrom(from);
    this.fly(copy, from, to, dur, hop, () => { if (arrived) arrived(copy); else copy.dispose(); }, look);
    if (grow) { const f = this.flights[this.flights.length - 1]; f.grow = copy.scaling.clone(); copy.scaling.scaleInPlace(0.2); }
  }
  private listeners: ((name: string, path: string) => void)[] = [];
  /** the win or fail card (an End Card component's); false without one */
  endCard(kind: "win" | "fail"): boolean { if (!this.endCardHook) { console.warn("[components] no End Card component to show"); return false; } this.endCardHook(kind); return true; }
  /** a component's event (a pad paid, the win, the fail): to the When → Do lists and the code (`on`) */
  emit(name: string, path: string) {
    if (name === "mined") this.minedPaths.push(path);
    // (a listener that throws is said once a kind and the others still hear it)
    for (const f of this.listeners) try { f(name, path); } catch (e) { const k = `${name}:${String(e)}`; if (!this.saidOnce.has(k)) { this.saidOnce.add(k); this.fail(path, "listener", `"${name}"`, e); } }
  }
  private saidOnce = new Set<string>();
  on(f: (name: string, path: string) => void) { this.listeners.push(f); }

  private scene: Scene | null = null;
  private tracerSets = new Map<string, Tracers>();
  /** each component's fields as it reads them (Events' Do "set" changes them while the game runs) */
  readonly defs = new Map<Component, Record<string, unknown>>();
  /** the shared tracers of a look (one draw for every shot in flight drawn so) */
  tracers(ctx: ComponentContext, look: TracerLook): Tracers {
    const key = [look.trailColor.toHexString(), look.width, look.glowColor.toHexString(), look.glowW, look.glowL].join("|");
    let t = this.tracerSets.get(key);
    if (!t) { t = new Tracers(ctx.scene, `tracers${this.tracerSets.size}`, look, ctx.texture?.("gradient_vertical") ?? null, ctx.texture?.("FX_glow_circle") ?? null); this.tracerSets.set(key, t); }
    return t;
  }
  constructor(objects: { path: string; components: ComponentDef[] }[], ctx: ComponentContext) {
    this.act = ctx.act; this.scene = ctx.scene; this.zones = ctx.zones; this.nodeAt = (p) => ctx.node(p);
    // the screen UI's controls (a slider, a toggle, a dropdown) set their counters: at the start and as they change
    for (const [id, e] of Object.entries(screenUi.data.elements)) { const m = e.make; if (m?.counter && ["slider", "toggle", "dropdown"].includes(m.kind)) this.vars.set(m.counter, Number(screenUi.values.get(id) ?? screenUi.startValue(m)) || 0); }
    screenUi.onValue.push((_id, v, counter) => { if (counter && typeof v === "number") this.vars.set(counter, v); });
    for (const o of objects) for (const c of o.components) {
      const t = COMPONENT_TYPES[c.type];
      if (!t) { console.warn(`[components] ${o.path}: no component type ${c.type}`); continue; }
      const def = { ...(t.defaults as object), ...c } as never;
      // (one that throws as it starts is left out and said; the others still start)
      let built: Component | null = null;
      try { built = t.create(o.path, def, ctx, this); } catch (e) { this.fail(o.path, c.type, "start", e); continue; }
      if (built) { this.list.push(built); this.defs.set(built, def as unknown as Record<string, unknown>); }
    }
  }
  get size() { return this.list.length; }
  /** the components that threw (as they started, or in a frame): each stopped alone, the game goes on without it */
  readonly failed: { path: string; type: string; when: string; error: string }[] = [];
  private stopped = new Set<Component>();
  private fail(path: string, type: string, when: string, e: unknown) {
    const error = e instanceof Error ? e.message : String(e);
    this.failed.push({ path, type, when, error });
    console.error(`[components] ${path}: its ${type} stopped (it threw ${when === "start" ? "as it started" : `in ${when}`}: ${error}); the rest of the game goes on`, e);
  }
  /** an object by its path (the walls under objects off at the start follow them) */
  private nodeAt: (path: string) => TransformNode | undefined = () => undefined;
  /** game seconds since the start (its time scale included) */
  clock = 0;
  update(dt: number) {
    this.clock += dt;
    // (a wall under an object off at the start: on once a pad or a When → Do turns its object on, Unity's activeInHierarchy)
    this.zones.follow((p) => { const n = this.nodeAt(p); return n ? n.isEnabled() : null; });
    // the moves (DOTween's DOMove / DOJump): from where it was to its goal over d seconds, eased at both ends, in an arc h
    // high, turned toward its way on the ground
    for (const [n, m] of this.moving) {
      if (n.isDisposed()) { this.moving.delete(n); continue; }
      m.t = Math.min(m.d, m.t + dt); const u = m.t / m.d, e = u * u * (3 - 2 * u);
      const p = Vector3.Lerp(m.a, m.b, m.h > 0 ? u : e); p.y += m.h * 4 * u * (1 - u);
      n.setAbsolutePosition(p);
      if (m.t >= m.d) this.moving.delete(n);
    }
    for (const [n, m] of this.turning) {
      if (n.isDisposed()) { this.turning.delete(n); continue; }
      m.t = Math.min(m.d, m.t + dt); const u = m.d > 0 ? m.t / m.d : 1;
      n.rotationQuaternion = Quaternion.Slerp(m.a, m.b, u * u * (3 - 2 * u));
      if (m.t >= m.d) this.turning.delete(n);
    }
    for (const c of this.list) if (c.update && !this.stopped.has(c)) try { c.update(dt); } catch (e) { this.stopped.add(c); this.fail(c.path, c.type, "a frame", e); }
    for (const c of this.extra) if (c.update && !this.stopped.has(c)) try { c.update(dt); } catch (e) { this.stopped.add(c); this.fail(c.path, c.type, "a frame", e); }
    this.runSlides(dt); this.runFades(dt); this.runFills(dt); this.runCounts(dt);
    for (const t of this.tracerSets.values()) t.flush();
    // loose items: onto the Stack, one a frame, while it has room (one that had to wait: when the player is near again)
    const st = this.stack, p = this.player?.getAbsolutePosition();
    // (lying ones with a life: gone when it runs out)
    for (let i = this.loose.length - 1; i >= 0; i--) { const it = this.loose[i]; if (it.life > 0 && (it.life -= dt) <= 0) { it.node.dispose(); this.loose.splice(i, 1); } }
    if (st && p && !this.ended) for (let i = 0; i < this.loose.length; i++) {
      const it = this.loose[i], q = it.node.position;
      if (st.roomFor(it.kind) <= 0 || !st.takes(it.kind)) { it.fresh = false; continue; }
      if (!it.fresh && (Math.hypot(q.x - p.x, q.z - p.z) > it.pickup || !this.onScreen(q))) continue;
      this.loose.splice(i, 1); const to = st.reserve(it.kind);
      // (its look while carried, if the Stack has one for its kind: a copy of that object in its place)
      const look = st.looks.get(it.kind);
      if (look) { const c = look.instantiateHierarchy(null, undefined, (_s, x) => { x.name = `${look.name}:copy`; }) as TransformNode | null;
        if (c) { c.setEnabled(true); for (const k of c.getDescendants(false)) { k.setEnabled(true); if ("isPickable" in k) (k as { isPickable: boolean }).isPickable = false; } c.position.copyFrom(q); it.node.dispose(); it.node = c; } }
      this.fly(it.node, q.clone(), to, 0.3, 1.5, () => { st.land(it.kind, it.node); this.count("collected", it.kind); this.emit("collected", "loose"); });
      break;
    }
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i]; const was = f.t; f.t += dt;
      if (f.t < 0) continue; // (waiting its turn: one after another)
      if (was < 0) f.node.setEnabled(true);
      const r = Math.min(1, f.t / f.dur), to = f.to(), L = f.look;
      // (eased in: quick off the hand, slowing into its place)
      const e = L?.ease ? 1 - (1 - r) * (1 - r) : r;
      f.node.position.set(f.from.x + (to.x - f.from.x) * e, f.from.y + (to.y - f.from.y) * e + f.hop * 4 * r * (1 - r), f.from.z + (to.z - f.from.z) * e);
      if (f.grow) f.node.scaling.copyFrom(f.grow).scaleInPlace(0.2 + 0.8 * r);
      // (shrinking into its place over the last third: swallowed by a pad)
      if (L?.shrink) { f.shrinkFrom ??= f.node.scaling.clone(); f.node.scaling.copyFrom(f.shrinkFrom).scaleInPlace(1 - 0.85 * Math.max(0, (r - 0.66) / 0.34)); }
      // (whole turns about its up axis and end over end: back to its own turn as it lands)
      if (f.base && L) f.node.rotationQuaternion = f.base.multiply(Quaternion.RotationYawPitchRoll(Math.PI * 2 * (L.spins ?? 0) * e, Math.PI * 2 * (L.flips ?? 0) * e, 0));
      if (r >= 1) { this.flights.splice(i, 1); if (f.base) f.node.rotationQuaternion = f.base; f.done(); if (L?.squash) this.squash(f.node, L.squash); }
    }
    for (let i = this.squashes.length - 1; i >= 0; i--) {
      const q = this.squashes[i]; q.t += dt; if (q.node.isDisposed()) { this.squashes.splice(i, 1); continue; }
      const k = Math.min(1, q.t / q.d), w = q.a * (1 - k) * Math.cos(k * Math.PI * 2.5);
      // (flattened then up, the stretch kept to its volume)
      q.node.scaling.set(q.base.x * (1 + w * 0.5), q.base.y * (1 - w), q.base.z * (1 + w * 0.5));
      if (k >= 1) { q.node.scaling.copyFrom(q.base); this.squashes.splice(i, 1); }
    }
  }
  /** an object's component of that type (the first), or null */
  /** every component of a type */
  ofType<T extends Component = Component>(type: string): T[] { return this.list.filter((c) => c.type === type) as T[]; }
  get<T extends Component = Component>(path: string, type: string): T | null { return (this.list.find((c) => c.path === path && c.type === type) as T | undefined) ?? null; }
  all(): readonly Component[] { return this.list; }
  dispose() { for (const c of this.list) c.dispose?.(); this.list = []; }
}

/** the follow camera's point: a Player Controller's object when there is one (kit start.ts's aim) */
export const followOf = (c: Components | null, fallback: TransformNode | undefined): TransformNode | undefined => c?.follow ?? fallback;
