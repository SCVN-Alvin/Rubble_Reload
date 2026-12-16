// keyclips.test.mjs — the Animation window's clips as the game plays them (scene/keyclips.ts): a track sampled through its
// keys, the active flag held, a node posed (Rotation's unkeyed axes kept from its own turn), a clip looped or played once.
// The module is bundled with esbuild and run on Babylon's NullEngine.
// usage: node --test kit/src/scene/keyclips.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const HERE = import.meta.dirname;
const KIT = path.resolve(HERE, "../..");
const nodePaths = [path.join(KIT, "starter/node_modules"), path.join(KIT, "../node_modules"), path.join(KIT, "node_modules")].filter((p) => fs.existsSync(path.join(p, "@babylonjs/core")));
const esbuild = createRequire(path.join(KIT, "package.json"))("esbuild");

const entry = `
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Animation } from "@babylonjs/core/Animations/animation";
import { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import "@babylonjs/core/Animations/animatable";
import { Clips } from "${path.join(KIT, "src/systems/anim.ts")}";
import { KeyClips, clipLength, controllerClipNames, controllerClips, originalClipNames, poseClip, readAnimations, resolveController, sampleTrack } from "${path.join(KIT, "src/scene/keyclips.ts")}";
export function run() {
  const scene = new Scene(new NullEngine());
  const root = new TransformNode("Door", scene), leaf = new TransformNode("Leaf", scene); leaf.parent = root;
  const restTurn = Quaternion.FromEulerAngles(0, Math.PI / 2, 0); // the leaf's own turn: 90° about y
  leaf.rotationQuaternion = restTurn.clone(); root.rotationQuaternion = Quaternion.Identity();
  const nodes = new Map([["Door", root], ["Door/Leaf", leaf]]);
  const rest = (p) => (p === "Door/Leaf" ? [restTurn.x, restTurn.y, restTurn.z, restTurn.w] : [0, 0, 0, 1]);
  const bounce = { name: "Bounce", tracks: [
    { path: "", prop: "pos", axis: 1, keys: [[0, 0], [0.5, 2], [1, 0]] },
    { path: "Leaf", prop: "rot", axis: 0, keys: [[0, 0], [1, 90]] },
    { path: "Leaf", prop: "active", keys: [[0, 1], [0.6, 0], [0.8, 1]] },
  ] };
  const once = { name: "Once", loop: false, tracks: [{ path: "", prop: "scl", axis: 0, keys: [[0, 1], [0.4, 3]] }] };
  const out = {};
  out.len = clipLength(bounce);
  out.mid = sampleTrack(bounce.tracks[0], 0.5);
  out.quarter = sampleTrack(bounce.tracks[0], 0.25);
  out.after = sampleTrack(bounce.tracks[0], 5);
  out.activeAt = [0, 0.59, 0.6, 0.7, 0.8, 0.95].map((t) => sampleTrack(bounce.tracks[2], t));
  // a Constant key (mode 3) holds its value until the next key; a Broken one (2) is sampled by its own slopes
  const stepped = { path: "", prop: "pos", axis: 0, keys: [[0, 1, 0, 0, 3], [1, 5, 0, 0, 3], [2, 2]] };
  out.constant = [0, 0.5, 0.999, 1, 1.5, 2].map((t) => sampleTrack(stepped, t));
  poseClip(bounce, "Door", 0.5, (p) => nodes.get(p), rest);
  const e = leaf.rotationQuaternion.toEulerAngles();
  out.pose = { y: root.position.y, rx: (e.x * 180) / Math.PI, ry: (e.y * 180) / Math.PI, leafOn: leaf.isEnabled(false) };
  poseClip(bounce, "Door", 0.7, (p) => nodes.get(p), rest);
  out.leafOff = leaf.isEnabled(false);
  const player = new KeyClips(new Map([["Door", { clips: [bounce, once], play: "Bounce" }]]), (p) => nodes.get(p), rest);
  player.awake();
  out.awake = player.isPlaying("Door");
  player.update(1.25); // looped: 0.25 s into the second time
  out.looped = root.position.y;
  out.unknown = player.play("Door", "Nope") === null;
  player.play("Door", "Once");
  player.update(1);
  out.once = { scale: root.scaling.x, playing: player.isPlaying("Door") };
  // an Animator: Idle → Jump on the trigger "go" (cross-faded 0.5 s), Jump → Idle at its end (exit time 1), Any State →
  // Hurt while the bool "hit" is on, Hurt → Idle when the float "hp" is over 0.5
  const idle = { name: "Idle", tracks: [{ path: "", prop: "pos", axis: 1, keys: [[0, 0], [1, 0]] }] };
  const jump = { name: "Jump", loop: false, tracks: [{ path: "", prop: "pos", axis: 1, keys: [[0, 4], [1, 4]] }] };
  const hurt = { name: "Hurt", tracks: [{ path: "", prop: "scl", axis: 0, keys: [[0, 2], [1, 2]] }] };
  const ctrl = { states: ["Idle", "Jump", "Hurt"], default: "Idle",
    parameters: [{ name: "go", type: "trigger" }, { name: "hit", type: "bool", value: false }, { name: "hp", type: "float", value: 1 }],
    transitions: [
      { from: "Idle", to: "Jump", conditions: [{ param: "go", mode: "if" }], duration: 0.5 },
      { from: "Jump", to: "Idle", exitTime: 1 },
      { from: "*", to: "Hurt", conditions: [{ param: "hit", mode: "if" }] },
      { from: "Hurt", to: "Idle", conditions: [{ param: "hp", mode: "greater", threshold: 0.5 }, { param: "hit", mode: "ifNot" }] },
      { from: "Idle", to: "Hurt" },
    ] };
  const bot = new TransformNode("Bot", scene); bot.rotationQuaternion = Quaternion.Identity();
  const bnodes = new Map([["Bot", bot]]);
  const anim = new KeyClips(new Map([["Bot", { clips: [idle, jump, hurt], play: "Idle", ctrl }]]), (p) => bnodes.get(p), () => [0, 0, 0, 1]);
  const states = [];
  anim.onState = (_p, from, to) => states.push(from + ">" + to);
  anim.awake();
  anim.update(0.1);
  out.a = { state: anim.state("Bot").name, noCondNoExit: anim.state("Bot").name === "Idle" };
  anim.setTrigger("Bot", "go"); anim.update(0.1);
  out.a.afterTrigger = anim.state("Bot").name; out.a.triggerUsed = anim.get("Bot", "go");
  anim.update(0.25); out.a.midFade = bot.position.y; // half way through the 0.5 s cross-fade from 0 to 4
  anim.update(0.3); out.a.endFade = bot.position.y;
  anim.update(0.6); out.a.afterExit = anim.state("Bot").name; // Jump's end passed: back to Idle
  anim.set("Bot", "hit", true); anim.update(0.05); out.a.any = anim.state("Bot").name;
  anim.update(0.05); out.a.anyNotToSelf = anim.state("Bot").name;
  anim.set("Bot", "hit", false); anim.set("Bot", "hp", 0.2); anim.update(0.05); out.a.lowHp = anim.state("Bot").name;
  anim.set("Bot", "hp", 0.9); anim.update(0.05); out.a.healed = anim.state("Bot").name;
  out.a.unknownParam = anim.set("Bot", "nope", 1);
  out.a.states = states;
  // Write Defaults: Lift keys y (held at 2), Spin keys only the turn; the state change puts y back to the box's own (0),
  // at once without a cross-fade, over it with one; without restValue y stays as before (the old behaviour)
  const wd = (fade, withRest = true) => {
    const box = new TransformNode("Box" + fade + withRest, scene); box.rotationQuaternion = Quaternion.Identity();
    const lift = { name: "Lift", tracks: [{ path: "", prop: "pos", axis: 1, keys: [[0, 2], [1, 2]] }] }, turn = { name: "Spin", tracks: [{ path: "", prop: "rot", axis: 1, keys: [[0, 0], [1, 90]] }] };
    const c = { states: ["Lift", "Spin"], default: "Lift", parameters: [{ name: "go", type: "trigger" }], transitions: [{ from: "Lift", to: "Spin", conditions: [{ param: "go", mode: "if" }], duration: fade }] };
    const kp = new KeyClips(new Map([["B", { clips: [lift, turn], play: "Lift", ctrl: c }]]), () => box, () => [0, 0, 0, 1], withRest ? (p, prop, axis) => (prop === "pos" ? [0, 0, 0][axis] : prop === "active" ? 1 : 0) : undefined);
    kp.awake(); kp.update(0.1); const lifted = box.position.y;
    kp.setTrigger("B", "go"); kp.update(0.05); const at = box.position.y;
    kp.update(fade / 2); const mid = box.position.y; kp.update(fade); return { lifted, at, mid, end: box.position.y };
  };
  out.wd = { cut: wd(0), fade: wd(0.4), off: wd(0, false) };
  // a character's model clips (its glb's AnimationGroups) as states: Idle (y 0) ⇄ Run (y 0 → 3 over 1 s) on a Float "speed",
  // cross-faded 0.4 s; a clip of assets/animations named as a model clip wins
  const hero = new TransformNode("Hero", scene); hero.rotationQuaternion = Quaternion.Identity();
  const group = (name, keys) => { const a = new Animation(name + "Y", "position.y", 30, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys(keys); const g = new AnimationGroup(name, scene); g.addTargetedAnimation(a, hero); g.normalize(0, 30); return g; };
  const idleG = group("Idle", [{ frame: 0, value: 0 }, { frame: 30, value: 0 }]), runG = group("Run", [{ frame: 0, value: 0 }, { frame: 30, value: 3 }]);
  const heroLib = { clips: {}, controllers: { Hero: { states: ["Idle", "Run"], default: "Idle", parameters: [{ name: "speed", type: "float", value: 0 }],
    transitions: [{ from: "Idle", to: "Run", conditions: [{ param: "speed", mode: "greater", threshold: 0.1 }], duration: 0.4 }, { from: "Run", to: "Idle", conditions: [{ param: "speed", mode: "less", threshold: 0.1 }], duration: 0.4 }] } }, files: {} };
  const heroAnim = controllerClips(heroLib, "Hero", [idleG, runG]);
  const hp = new KeyClips(new Map([["Hero", heroAnim]]), () => hero, () => [0, 0, 0, 1]);
  const step = (dt) => { hp.update(dt); scene.animate(); }; // the weights blended as the game's frame does (no camera here)
  hp.awake(); step(0.1);
  out.m = { models: [...heroAnim.models.keys()], state: hp.state("Hero").name, idleY: hero.position.y };
  hp.set("Hero", "speed", 1); step(0.05); out.m.run = hp.state("Hero").name;
  step(0.15); out.m.midFade = hero.position.y;  // 0.15 s of 0.4: Run at 0.15 s (y 0.45) weighed 0.375, Idle (0) 0.625
  step(0.25); out.m.afterFade = hero.position.y; out.m.idleStopped = !idleG.isStarted;
  hp.set("Hero", "speed", 0); step(0.05); out.m.back = hp.state("Hero").name;
  hp.stopAll(); out.m.allStopped = !idleG.isStarted && !runG.isStarted;
  const both = controllerClips({ ...heroLib, clips: { Run: { name: "Run", tracks: [] } } }, "Hero", [idleG, runG]);
  out.m.keyWins = { keyClips: both.clips.map((c) => c.name), models: [...both.models.keys()] };
  // the files as the project's import.meta.glob gives them: a clip's name is its file's, a controller's states by name
  const lib = readAnimations({
    "../assets/animations/Door Open.anim": JSON.stringify({ name: "old", tracks: [{ path: "", prop: "pos", axis: 1, keys: [[0, 0], [1, 2]] }] }),
    "../assets/animations/Props/Spin.anim": JSON.stringify({ tracks: [] }),
    "../assets/animations/Door.controller": JSON.stringify({ states: ["Door Open", "Missing"], default: "Door Open" }),
    "../assets/animations/Bad.anim": "{ not json",
    "../assets/other.json": "{}",
  });
  // Animation Events: at the clip's start, mid-way, again as it loops; a clip played once: its end's once
  {
    const n = new TransformNode("Ev", scene); n.rotationQuaternion = Quaternion.Identity();
    const stepC = { name: "Step", tracks: [{ path: "", prop: "pos", axis: 0, keys: [[0, 0], [1, 1]] }], events: [{ t: 0, name: "start" }, { t: 0.5, name: "foot", arg: "L" }] };
    const endC = { name: "End", loop: false, tracks: [{ path: "", prop: "pos", axis: 0, keys: [[0, 0], [1, 1]] }], events: [{ t: 1, name: "done" }] };
    const kp = new KeyClips(new Map([["Ev", { clips: [stepC, endC], play: "Step" }]]), () => n, () => [0, 0, 0, 1]);
    const got = []; kp.onEvent = (p, name, arg, st) => got.push(st + ":" + name + (arg ? "=" + arg : ""));
    kp.awake(); kp.update(0.3); const a = got.length; kp.update(0.3); const b = got.length; kp.update(0.5); const c = got.length;
    kp.play("Ev", "End"); kp.update(0.6); kp.update(0.6); kp.update(0.6);
    out.ev = { got, a, b, c };
  }
  // exit time under 1 checked every loop; Any State into the state that plays (to self); a cross-fade cut by the next
  // state's transition (interruption); a 1D Blend Tree; a state's speed times its parameter; the look's keys
  {
    const n = new TransformNode("R3", scene); n.rotationQuaternion = Quaternion.Identity();
    const flat = (name, x, len = 1) => ({ name, tracks: [{ path: "", prop: "pos", axis: 0, keys: [[0, x], [len, x]] }] });
    const ctrl3 = { states: ["Walk", "Stop", "Hit", "A", "B", "C", "Blend"], default: "Walk",
      parameters: [{ name: "stop", type: "bool", value: false }, { name: "hit", type: "trigger" }, { name: "c", type: "bool", value: false }, { name: "speed", type: "float", value: 0 }, { name: "mult", type: "float", value: 1.5 }],
      transitions: [
        { from: "Walk", to: "Stop", exitTime: 0.5, conditions: [{ param: "stop", mode: "if" }] },
        { from: "*", to: "Hit", toSelf: true, conditions: [{ param: "hit", mode: "if" }] },
        { from: "A", to: "B", exitTime: 0.1, duration: 1, interrupt: true },
        { from: "B", to: "C", conditions: [{ param: "c", mode: "if" }] },
      ],
      info: { Walk: { speed: 2, speedParam: "mult" }, Blend: { blend: { param: "speed", motions: [{ clip: "Run", at: 2 }, { clip: "Idle", at: 0 }, { clip: "Walk", at: 1 }] } } } };
    const lib3 = { clips: { Walk: flat("Walk", 1), Stop: flat("Stop", 0), Hit: flat("Hit", 9), A: flat("A", 0), B: flat("B", 10), C: flat("C", 20), Idle: flat("Idle", 0), Run: flat("Run", 3, 0.5) }, controllers: { R: ctrl3 }, files: {} };
    const na = controllerClips(lib3, "R");
    const kp = new KeyClips(new Map([["R3", na]]), () => n, () => [0, 0, 0, 1]);
    kp.awake();
    kp.update(0.1); const speedN = kp.state("R3").normalized; // speed 2 × 1.5 over a 1 s clip: 0.3
    kp.update(0.15); // 0.75: past 0.5 with stop off
    kp.set("R3", "stop", true); kp.update(0.05); const notYet = kp.state("R3").name; // 0.9: 0.5 passed before, not in this step
    kp.update(0.1); const stillNot = kp.state("R3").name; // 1.2
    kp.update(0.1); const exitLoop = kp.state("R3").name; // 1.5: the next loop's 0.5 passed
    kp.update(0.3); kp.setTrigger("R3", "hit"); kp.update(0.1); const hit1 = kp.state("R3");
    kp.update(0.4); kp.setTrigger("R3", "hit"); kp.update(0.05); const hit2 = kp.state("R3");
    kp.play("R3", "A"); kp.update(0.2); const toB = kp.state("R3").name; // A → B over 1 s
    kp.set("R3", "c", true); kp.update(0.1); const interrupted = kp.state("R3").name;
    kp.play("R3", "Blend"); kp.set("R3", "speed", 1.5); kp.update(0.1); const blendX = n.position.x; // Walk 1 and Run 3 by halves: 2
    kp.set("R3", "speed", -1); kp.update(0.1); const blendLow = n.position.x;
    kp.set("R3", "speed", 5); kp.update(0.1); const blendHigh = n.position.x;
    // a tree whose motions key different properties: the one a motion leaves is the object's own value there (x 0)
    const n2 = new TransformNode("R3b", scene); n2.rotationQuaternion = Quaternion.Identity();
    const lib4 = { clips: { Up: { name: "Up", tracks: [{ path: "", prop: "pos", axis: 0, keys: [[0, 4], [1, 4]] }] }, Side: { name: "Side", tracks: [{ path: "", prop: "pos", axis: 2, keys: [[0, 6], [1, 6]] }] } },
      controllers: { T: { states: ["Tree"], default: "Tree", parameters: [{ name: "b", type: "float", value: 0.5 }], info: { Tree: { blend: { param: "b", motions: [{ clip: "Up", at: 0 }, { clip: "Side", at: 1 }] } } } } }, files: {} };
    const kt = new KeyClips(new Map([["T", controllerClips(lib4, "T")]]), () => n2, () => [0, 0, 0, 1], (p, prop) => (prop === "pos" ? 0 : undefined));
    kt.awake(); kt.update(0.1); const unkeyed = [n2.position.x, n2.position.z];
    out.r3 = { unkeyed, models: na.clips.map((c) => c.name).sort(), speedN, notYet, stillNot, exitLoop, hit1, hit2, toB, interrupted, blendX, blendLow, blendHigh };
    // a look: a clip's colour and visible keys set through the World's look; the state left puts them back to its base
    const look = { r: 1, g: 1, b: 1, alpha: 1, visible: 1 };
    const target = { get: (prop, axis) => prop === "color" ? look["rgb"[axis]] : look[prop], set: (prop, axis, v) => { if (prop === "color") look["rgb"[axis]] = v; else look[prop] = v; }, base: (prop) => prop === "visible" || prop === "alpha" || prop === "color" ? 1 : 0 };
    const flash = { name: "Flash", tracks: [{ path: "", prop: "color", axis: 1, keys: [[0, 0], [1, 0]] }, { path: "", prop: "visible", keys: [[0, 1], [0.5, 0]] }, { path: "", prop: "alpha", keys: [[0, 0.2], [1, 0.2]] }] };
    const lc = { states: ["Flash", "Rest"], default: "Flash", parameters: [{ name: "go", type: "trigger" }], transitions: [{ from: "Flash", to: "Rest", conditions: [{ param: "go", mode: "if" }] }] };
    const lk = new KeyClips(new Map([["L", { clips: [flash, flat("Rest", 0)], play: "Flash", ctrl: lc }]]), () => n, () => [0, 0, 0, 1], (p, prop, axis) => (prop === "pos" ? 0 : target.base(prop, axis)), () => target);
    lk.awake(); lk.update(0.1); const on = { ...look }; lk.update(0.5); const off = { ...look };
    lk.setTrigger("L", "go"); lk.update(0.05);
    out.look = { on, off, back: { ...look } };
  }
  // events in a Blend Tree (the heaviest motion's only) and on a model clip (kept in the controller)
  {
    const n3 = new TransformNode("Ev3", scene); n3.rotationQuaternion = Quaternion.Identity();
    const mk = (name, ev) => ({ name, tracks: [{ path: "", prop: "pos", axis: 0, keys: [[0, 0], [1, 0]] }], events: [{ t: 0.5, name: ev }] });
    const lib5 = { clips: { W: mk("W", "stepW"), R: mk("R", "stepR") }, controllers: { E: { states: ["Tree"], default: "Tree", parameters: [{ name: "b", type: "float", value: 0.7 }], info: { Tree: { blend: { param: "b", motions: [{ clip: "W", at: 0 }, { clip: "R", at: 1 }] } } } } }, files: {} };
    const ke = new KeyClips(new Map([["E", controllerClips(lib5, "E")]]), () => n3, () => [0, 0, 0, 1]);
    const got = []; ke.onEvent = (p, name) => got.push(name);
    ke.awake(); ke.update(0.6);
    const grp = new AnimationGroup("Walk", scene); { const a = new Animation("wy", "position.y", 30, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys([{ frame: 0, value: 0 }, { frame: 30, value: 0 }]); grp.addTargetedAnimation(a, n3); grp.normalize(0, 30); }
    const lib6 = { clips: {}, controllers: { M: { states: ["Walk"], default: "Walk", clipEvents: { Walk: [{ t: 0.25, name: "foot", arg: "L" }, { t: 0.75, name: "foot", arg: "R" }] } } }, files: {} };
    const km = new KeyClips(new Map([["M", controllerClips(lib6, "M", [grp])]]), () => n3, () => [0, 0, 0, 1]);
    const gotM = []; km.onEvent = (p, name, arg) => gotM.push(name + arg);
    km.awake(); km.update(0.5); km.update(0.5); km.update(0.3); km.stopAll();
    out.ev2 = { tree: got, model: gotM };
  }
  // a Blend Tree motion's Time Scale: the tree's length its motions' lengths over their scales, weighed
  {
    const n4 = new TransformNode("Ts", scene); n4.rotationQuaternion = Quaternion.Identity();
    const mk = (name) => ({ name, tracks: [{ path: "", prop: "pos", axis: 0, keys: [[0, 0], [2, 0]] }] });
    const lib7 = { clips: { W: mk("W"), R: mk("R") }, controllers: { T: { states: ["Tree"], default: "Tree", parameters: [{ name: "b", type: "float", value: 0 }], info: { Tree: { blend: { param: "b", motions: [{ clip: "W", at: 0, speed: 2 }, { clip: "R", at: 1 }] } } } } }, files: {} };
    const kt = new KeyClips(new Map([["T", controllerClips(lib7, "T")]]), () => n4, () => [0, 0, 0, 1]);
    kt.awake(); kt.update(0.01); const walk = kt.live("T")?.length;
    kt.set("T", "b", 1); kt.update(0.01); const run = kt.live("T")?.length;
    kt.set("T", "b", 0.5); kt.update(0.01); const half = kt.live("T")?.length;
    out.scale = { walk, run, half };
  }
  // Clips.retarget with mirror: the clone's keys flipped, the source clip's left as they were (twice too)
  {
    const src = new TransformNode("Pad", scene); src.rotationQuaternion = Quaternion.Identity();
    const a = new Animation("pr", "rotationQuaternion", 30, Animation.ANIMATIONTYPE_QUATERNION, Animation.ANIMATIONLOOPMODE_CYCLE);
    a.setKeys([{ frame: 0, value: new Quaternion(0.1, 0.2, 0.3, 0.927) }, { frame: 30, value: new Quaternion(0.1, 0.2, 0.3, 0.927) }]);
    const grp = new AnimationGroup("Appear", scene); grp.addTargetedAnimation(a, src);
    const clips = new Clips([grp]);
    const n1 = new TransformNode("A", scene), n2 = new TransformNode("B", scene); const c1 = new TransformNode("Pad", scene); c1.parent = n1; const c2 = new TransformNode("Pad", scene); c2.parent = n2;
    const g1 = clips.retarget("Appear", n1, true), g2 = clips.retarget("Appear", n2, true);
    const v = (g) => g.targetedAnimations[0].animation.getKeys()[0].value.asArray().map((x) => +x.toFixed(3));
    out.mirror = { src: a.getKeys()[0].value.asArray().map((x) => +x.toFixed(3)), g1: v(g1), g2: v(g2) };
  }
  // Animancer's way: no controller; a model clip and a project clip played by name from the code, a state to read and set
  {
    const n4 = new TransformNode("Code", scene); n4.rotationQuaternion = Quaternion.Identity();
    const mk = (name, x) => { const a = new Animation(name + "x", "position.x", 30, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CYCLE); a.setKeys([{ frame: 0, value: x }, { frame: 30, value: x }]); const g = new AnimationGroup(name, scene); g.addTargetedAnimation(a, n4); g.normalize(0, 30); return g; };
    const walk = mk("Walk", 1), idleG = mk("Idle", 0);
    const libC = { clips: { Hop: { name: "Hop", loop: false, tracks: [{ path: "", prop: "pos", axis: 1, keys: [[0, 0], [0.5, 1]] }] } }, controllers: {}, files: {} };
    const kc = new KeyClips(new Map(), () => n4, () => [0, 0, 0, 1], (p, prop) => (prop === "pos" ? 0 : undefined), undefined, { lib: libC, models: (p) => (p === "Code" ? [walk, idleG] : undefined) });
    const st = (dt) => { kc.update(dt); scene.animate(); };
    const names = kc.names("Code");
    const s1 = kc.play("Code", "Idle"); st(0.1);
    const s2 = kc.play("Code", "Walk", { fade: 0.4 }); st(0.1);
    const mid = kc.live("Code");
    st(0.4); const after = { w1: s1.weight, w2: s2.weight, playing1: s1.isPlaying };
    const again = kc.play("Code", "Walk", { speed: 2 }); const sameState = again === s2, t0 = s2.time;
    s2.isPlaying = false; st(0.3); const held = Math.abs(s2.time - t0) < 1e-9; s2.isPlaying = true;
    let ends = 0; const hop = kc.play("Code", "Hop", { fade: 0 }); hop.onEnd = () => ends++; st(0.3); st(0.3);
    const y = +n4.position.y.toFixed(3);
    out.code = { names, mid: { name: mid.name, from: mid.from?.name, w: +mid.weight.toFixed(2) }, after, sameState, speed: s2.speed, held, ends, y, unknown: kc.play("Code", "Nope") === null };
    kc.stopAll();
  }
  // Rotation interpolated as a quaternion (the clip's "rotation": "quaternion"): a turn halfway between two keys of three
  // axes is the slerp's (half the angle between them), where the axes' own curves give another turn
  {
    const tracks = [0, 1, 2].map((ax) => ({ path: "Leaf", prop: "rot", axis: ax, keys: [[0, 0], [1, [80, 80, 0][ax]]] }));
    const d2r = Math.PI / 180, q0 = Quaternion.FromEulerAngles(0, 0, 0), q1 = Quaternion.FromEulerAngles(80 * d2r, 80 * d2r, 0);
    const ang = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(a, b)))) / d2r;
    poseClip({ name: "Q", rotation: "quaternion", tracks }, "Door", 0.5, (p) => nodes.get(p), rest);
    const q = leaf.rotationQuaternion.clone();
    poseClip({ name: "E", tracks }, "Door", 0.5, (p) => nodes.get(p), rest);
    const e = leaf.rotationQuaternion.clone();
    out.quat = { total: ang(q0, q1), fromStart: ang(q0, q), toEnd: ang(q, q1), slerpVsEuler: ang(q, e) };
  }
  // ---- layers (Unity's Animator layers): a Base Layer clip (Upper x 2, Lower x 3), a Top layer (Override) masked to
  // Upper and below, waving (Upper x 10, Lower x 20, Arm y 4), on a bool to Hold (Upper x -1); an Additive layer nodding
  // (Upper z 0 → 1 over 1 s, from its first frame)
  {
    const body = new TransformNode("Body", scene), up = new TransformNode("Upper", scene), low = new TransformNode("Lower", scene), arm = new TransformNode("Arm", scene);
    up.parent = body; low.parent = body; arm.parent = up;
    for (const n of [body, up, low, arm]) n.rotationQuaternion = Quaternion.Identity();
    const map = new Map([["Body", body], ["Body/Upper", up], ["Body/Lower", low], ["Body/Upper/Arm", arm]]);
    const flat = (pathRel, axis, v) => ({ path: pathRel, prop: "pos", axis, keys: [[0, v], [1, v]] });
    const walk = { name: "Walk", tracks: [flat("Upper", 0, 2), flat("Lower", 0, 3)] };
    const wave = { name: "Wave", tracks: [flat("Upper", 0, 10), flat("Lower", 0, 20), flat("Upper/Arm", 1, 4)] };
    const hold = { name: "Hold", tracks: [flat("Upper", 0, -1)] };
    const nod = { name: "Nod", tracks: [{ path: "Upper", prop: "pos", axis: 2, keys: [[0, 0], [1, 1]] }] };
    const ctrl = { states: ["Walk"], default: "Walk", parameters: [{ name: "hold", type: "bool", value: false }],
      layers: [
        { name: "Top", weight: 1, blending: "override", mask: { parts: ["body"], include: ["Upper/**"] }, states: ["Wave", "Hold"], default: "Wave", transitions: [{ from: "Wave", to: "Hold", conditions: [{ param: "hold", mode: "if" }] }] },
        { name: "Add", weight: 1, blending: "additive", states: ["Nod"], default: "Nod" },
      ] };
    const kc = new KeyClips(new Map([["Body", { clips: [walk, wave, hold, nod], play: "Walk", ctrl }]]), (p) => map.get(p), () => [0, 0, 0, 1]);
    const frame = (dt) => { kc.update(dt); kc.lateUpdate(); };
    kc.awake(); frame(0.5);
    out.layers = { names: kc.layerNames("Body"), full: [up.position.x, low.position.x, arm.position.y, +up.position.z.toFixed(4)] };
    kc.setLayerWeight("Body", "Top", 0.5); frame(0); frame(0); frame(0);
    out.layers.half = [up.position.x, arm.position.y];
    kc.set("Body", "hold", true); frame(0.1);
    out.layers.state = kc.layerState("Body", "Top")?.name; out.layers.hold = up.position.x;
    out.layers.weight = kc.getLayerWeight("Body", 1); out.layers.bad = kc.setLayerWeight("Body", "Nope", 1);
    out.layers.played = kc.play("Body", "Wave", { layer: "Top" })?.name; out.layers.state2 = kc.layerState("Body", "Top")?.name;
    out.layers.clipNames = controllerClipNames(ctrl);
  }
  // Animancer's way with layers: no controller, a layer made by the code with a mask, a clip of the project played on
  // it by name; stop keeps the layer; a controller whose Base Layer has no default: its parameters still set, its layer's
  // transition taken; a Blend Tree that is a layer's own state plays there
  {
    const body = new TransformNode("Kid", scene), up = new TransformNode("Upper", scene), low = new TransformNode("Lower", scene);
    up.parent = body; low.parent = body; for (const n of [body, up, low]) n.rotationQuaternion = Quaternion.Identity();
    const map = new Map([["Kid", body], ["Kid/Upper", up], ["Kid/Lower", low]]);
    const flat = (pathRel, v) => ({ path: pathRel, prop: "pos", axis: 0, keys: [[0, v], [1, v]] });
    const lib = { clips: { Wave: { name: "Wave", tracks: [flat("Upper", 7), flat("Lower", 9)] }, Lean: { name: "Lean", tracks: [flat("Upper", 1)] }, Bend: { name: "Bend", tracks: [flat("Upper", 3)] } }, controllers: {}, files: {} };
    const kc = new KeyClips(new Map(), (p) => map.get(p), () => [0, 0, 0, 1], undefined, undefined, { lib });
    const L = kc.addLayer("Kid", { name: "Arms", mask: { include: ["Upper/**"] } });
    const again = kc.addLayer("Kid", { name: "Arms" });
    const h = kc.play("Kid", "Wave", { layer: "Arms" }); kc.update(0.2); kc.lateUpdate();
    out.codeLayers = { L, again, names: kc.layerNames("Kid"), handle: h?.name, up: up.position.x, low: low.position.x, live: kc.live("Kid", "Arms")?.name, time: +(kc.current("Kid", 1)?.time ?? -1).toFixed(2) };
    kc.stop("Kid"); out.codeLayers.afterStop = kc.layerNames("Kid"); out.codeLayers.state = kc.layerState("Kid", "Arms");
    out.codeLayers.replay = kc.play("Kid", "Wave", { layer: 1 })?.name;
    out.codeLayers.masked = kc.setLayerMask("Kid", "Arms", null) && kc.setLayerMask("Kid", 0, null) === false;
    // the controller: no Base default; the layer Lean ⇄ Bend on a bool; a layer's own Blend Tree
    const ctrl = { states: [], parameters: [{ name: "bend", type: "bool", value: false }, { name: "mix", type: "float", value: 0.5 }],
      layers: [{ name: "Top", states: ["Lean", "Bend", "Mixed"], default: "Lean", transitions: [{ from: "Lean", to: "Bend", conditions: [{ param: "bend", mode: "if" }] }], info: { Mixed: { blend: { param: "mix", motions: [{ clip: "Lean", at: 0 }, { clip: "Bend", at: 1 }] } } } }] };
    up.position.x = 0;
    const k2 = new KeyClips(new Map([["Kid", { clips: [lib.clips.Lean, lib.clips.Bend], ctrl }]]), (p) => map.get(p), () => [0, 0, 0, 1]);
    k2.awake(); k2.update(0.1); k2.lateUpdate();
    out.codeLayers.noBase = { set: k2.set("Kid", "bend", true), got: k2.get("Kid", "bend") };
    k2.update(0.1); k2.lateUpdate(); out.codeLayers.noBase.state = k2.layerState("Kid", "Top")?.name; out.codeLayers.noBase.up = up.position.x;
    out.codeLayers.blend = k2.play("Kid", "Mixed", { layer: "Top" })?.name; k2.update(0.1); k2.lateUpdate(); out.codeLayers.blendUp = +up.position.x.toFixed(3);
  }
  // a clip's own fade and speed (Animancer's ClipTransition): used by the code's play when it gives none; options win; the
  // Animator's default state keeps its own speed
  {
    const n = new TransformNode("Dog", scene); n.rotationQuaternion = Quaternion.Identity();
    const flat = (v) => ({ path: "", prop: "pos", axis: 0, keys: [[0, v], [1, v]] });
    const sit = { name: "Sit", tracks: [flat(0)] }, run = { name: "Run", fade: 0.4, speed: 2, tracks: [flat(4)] };
    const kc = new KeyClips(new Map([["Dog", { clips: [sit, run], play: "Run", ctrl: { states: ["Sit", "Run"], default: "Run" } }]]), () => n, () => [0, 0, 0, 1]);
    kc.awake(); const awakeSpeed = kc.current("Dog").speed;
    kc.play("Dog", "Sit"); kc.update(0.1);
    const h = kc.play("Dog", "Run"); kc.update(0.1); const w = +h.weight.toFixed(2), sp = h.speed;
    const h2 = kc.play("Dog", "Run", { fade: 0, speed: 1, restart: true }); kc.update(0.05); const w2 = h2.weight, sp2 = h2.speed;
    // on a layer where nothing plays: the clip's fade fades the layer in (no cut)
    kc.play("Dog", "Sit", { restart: true }); kc.update(0.1); kc.lateUpdate();
    kc.addLayer("Dog", { name: "Top" }); const hl = kc.play("Dog", "Run", { layer: "Top" });
    kc.update(0.1); kc.lateUpdate(); const x1 = +n.position.x.toFixed(2);
    kc.update(0.4); kc.lateUpdate(); const x2 = +n.position.x.toFixed(2);
    out.defaults = { awakeSpeed, w, sp, w2, sp2, lw: +hl.weight.toFixed(2), x1, x2 };
  }
  // a model clip (a glb's) on a masked layer: Chop turns A and B 90° about y, the mask keeps A: B keeps the Base Layer's Idle
  {
    const rig = new TransformNode("Rig", scene), a = new TransformNode("A", scene), b = new TransformNode("B", scene); a.parent = rig; b.parent = rig;
    a.rotationQuaternion = Quaternion.Identity(); b.rotationQuaternion = Quaternion.Identity();
    const mk = (name, ang) => { const g = new AnimationGroup(name, scene); for (const t of [a, b]) { const an = new Animation(name + t.name, "rotationQuaternion", 30, Animation.ANIMATIONTYPE_QUATERNION, Animation.ANIMATIONLOOPMODE_CYCLE); an.setKeys([{ frame: 0, value: Quaternion.RotationAxis(Vector3.Up(), ang) }, { frame: 30, value: Quaternion.RotationAxis(Vector3.Up(), ang) }]); g.addTargetedAnimation(an, t); } g.normalize(0, 30); return g; };
    const idle = mk("Idle", 0), chop = mk("Chop", Math.PI / 2), map2 = new Map([["Rig", rig], ["Rig/A", a], ["Rig/B", b]]);
    const ctrl = { states: ["Idle"], default: "Idle", layers: [{ name: "Top", weight: 1, mask: { include: ["A"] }, states: ["Chop"], default: "Chop" }] };
    const kc = new KeyClips(new Map([["Rig", { clips: [], models: new Map([["Idle", idle], ["Chop", chop]]), play: "Idle", ctrl }]]), (p) => map2.get(p), () => [0, 0, 0, 1]);
    kc.awake(); kc.update(0.1); scene.animate(); kc.lateUpdate();
    const yaw = (n) => +((n.rotationQuaternion.toEulerAngles().y * 180) / Math.PI).toFixed(2);
    out.modelLayer = { a: yaw(a), b: yaw(b) };
    kc.setLayerWeight("Rig", "Top", 0.5); kc.update(0.1); scene.animate(); kc.lateUpdate();
    out.modelLayer.half = yaw(a);
    kc.stopAll(); idle.stop(); chop.stop();
  }
  // Unity's Animator Override Controller: Zombie plays Base's states and transitions with ZWalk in place of Walk; Z2 (an
  // override of Zombie) swaps Idle too; a controller that is its own base plays nothing
  {
    const flat = (v) => JSON.stringify({ tracks: [{ path: "", prop: "pos", axis: 1, keys: [[0, v], [1, v]] }] });
    const olib = readAnimations({
      "assets/animations/Idle.anim": flat(1), "assets/animations/Walk.anim": flat(2), "assets/animations/ZWalk.anim": flat(5), "assets/animations/ZIdle.anim": flat(7),
      "assets/animations/Base.controller": JSON.stringify({ states: ["Idle", "Walk"], default: "Idle", parameters: [{ name: "go", type: "bool" }], transitions: [{ from: "Idle", to: "Walk", conditions: [{ param: "go", mode: "if" }] }] }),
      "assets/animations/Zombie.controller": JSON.stringify({ states: [], base: "Base", overrides: { Walk: "ZWalk" } }),
      "assets/animations/Z2.controller": JSON.stringify({ states: [], base: "Zombie", overrides: { Idle: "ZIdle", Walk: "Walk" } }),
      "assets/animations/Loop.controller": JSON.stringify({ states: [], base: "Loop" }),
      // Unity's Motion: a state named after an FBX take ("Take 001") playing another clip, in a layer too; an override swaps the clip it plays
      "assets/animations/Take.controller": JSON.stringify({ states: ["Idle", "Take 001"], default: "Idle", parameters: [{ name: "go", type: "bool" }], transitions: [{ from: "Idle", to: "Take 001", conditions: [{ param: "go", mode: "if" }] }], info: { "Take 001": { motion: "Walk" } }, layers: [{ name: "L", states: ["Hold"], info: { Hold: { motion: "ZIdle" } } }] }),
      "assets/animations/TakeZ.controller": JSON.stringify({ states: [], base: "Take", overrides: { Walk: "ZWalk" } }),
    });
    const z = new TransformNode("Z", scene); z.rotationQuaternion = Quaternion.Identity();
    const play = (name) => {
      const a = controllerClips(olib, name), kc = new KeyClips(new Map([["Z", a]]), () => z, () => [0, 0, 0, 1]);
      kc.awake(); kc.update(0.1); const idle = +z.position.y.toFixed(2);
      kc.set("Z", "go", true); kc.update(0.1); kc.update(0.1);
      const r = { idle, state: kc.state("Z").name, walk: +z.position.y.toFixed(2), clips: a.clips.map((c) => c.name).sort() }; kc.stopAll(); return r;
    };
    const zr = resolveController(olib, "Zombie");
    out.motion = { plays: play("Take"), names: controllerClipNames(resolveController(olib, "Take")), swapped: play("TakeZ") };
    out.override = { base: play("Base"), zombie: play("Zombie"), z2: play("Z2"), loop: controllerClips(olib, "Loop"), params: zr.parameters.map((p) => p.name), originals: originalClipNames(zr), names: controllerClipNames(zr), z2swap: resolveController(olib, "Z2").overrides };
  }
  {
    // a state of no length (a clip of one key, a pose) still meets an exit time under 1: its time runs as if 1 s long
    // (Unity's; a toy's one-key Idle that went to its Active only after its 0.75 exit time stood still for ever)
    const still = { name: "WheelIdle", tracks: [{ path: "", prop: "pos", axis: 1, keys: [[0, 0]] }] };
    const spin = { name: "WheelSpin", tracks: [{ path: "", prop: "pos", axis: 1, keys: [[0, 3], [1, 3]] }] };
    const wctrl = { states: ["WheelIdle", "WheelSpin"], default: "WheelIdle", parameters: [{ name: "on", type: "bool", value: false }],
      transitions: [{ from: "WheelIdle", to: "WheelSpin", conditions: [{ param: "on", mode: "if" }], exitTime: 0.75, duration: 0 }] };
    const w = new TransformNode("Wheel", scene); w.rotationQuaternion = Quaternion.Identity();
    const wk = new KeyClips(new Map([["Wheel", { clips: [still, spin], play: "WheelIdle", ctrl: wctrl }]]), (p) => (p === "Wheel" ? w : undefined), () => [0, 0, 0, 1]);
    wk.awake(); wk.update(0.5); wk.set("Wheel", "on", true);
    wk.update(0.2); const early = wk.state("Wheel").name; wk.update(0.4); wk.update(0.05);
    out.zeroLen = { early, after: wk.state("Wheel").name, y: +w.position.y.toFixed(2) };
  }
  {
    // Unity's empty state (Motion None): a layer waits in it posing nothing, then goes on its condition (a grab layer's
    // "New State" → its carry clip on isGrabbed; it was "no state" and the layer never ran)
    const idle = { name: "Idle", tracks: [{ path: "", prop: "pos", axis: 0, keys: [[0, 1], [1, 1]] }] };
    const hold = { name: "Hold", tracks: [{ path: "", prop: "pos", axis: 0, keys: [[0, 5], [1, 5]] }] };
    const gctrl = { states: ["Idle"], default: "Idle", parameters: [{ name: "grab", type: "bool", value: false }],
      layers: [{ name: "Grab", weight: 1, blending: "override", states: ["New State", "Hold"], default: "New State",
        transitions: [{ from: "New State", to: "Hold", conditions: [{ param: "grab", mode: "if" }], exitTime: 0.75, duration: 0 }] }] };
    const g = new TransformNode("Carrier", scene); g.rotationQuaternion = Quaternion.Identity();
    const gk = new KeyClips(new Map([["Carrier", { clips: [idle, hold], play: "Idle", ctrl: gctrl }]]), (p) => (p === "Carrier" ? g : undefined), () => [0, 0, 0, 1]);
    gk.awake(); gk.update(0.1); gk.lateUpdate();
    const waiting = gk.layerState("Carrier", "Grab")?.name, x0 = +g.position.x.toFixed(2);
    gk.set("Carrier", "grab", true); gk.update(1); gk.update(0.05); gk.lateUpdate();
    out.emptyState = { waiting, x0, after: gk.layerState("Carrier", "Grab")?.name, x1: +g.position.x.toFixed(2), clipless: gk.play("Carrier", "Nope") };
  }
  out.lib = { clips: Object.keys(lib.clips).sort(), names: Object.values(lib.clips).map((c) => c.name).sort(), files: lib.files, ctrl: controllerClips(lib, "Door"), none: controllerClips(lib, "Nope") };
  return out;
}`;

let r;
test("bundles the clips on Babylon's NullEngine", async () => {
  assert.ok(nodePaths.length, "Babylon is installed (the starter's yarn install)");
  const dir = mkTemp(path.join(os.tmpdir(), "pk-keyclips-"));
  const file = path.join(dir, "bundle.mjs");
  await esbuild.build({ stdin: { contents: entry, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  const warn = console.warn; console.warn = () => {}; // the unknown clip's and the bad file's warnings
  try { r = (await import(file)).run(); } finally { console.warn = warn; }
});

test("a track passes through its keys and holds its ends; the clip is as long as its last key", () => {
  assert.equal(r.len, 1);
  assert.ok(Math.abs(r.mid - 2) < 1e-9, `mid ${r.mid}`);
  assert.ok(Math.abs(r.quarter - 1) < 1e-9, `straight between keys without slopes ${r.quarter}`);
  assert.equal(r.after, 0);
});

test("a Constant key holds its value until the next key (a step)", () => {
  assert.deepEqual(r.constant, [1, 1, 1, 5, 5, 2]);
});

test("the active flag holds each key's value until the next", () => {
  assert.deepEqual(r.activeAt, [1, 1, 0, 0, 1, 1]);
});

test("a pose: the object's place, a child's keyed axis of turn with its other axes kept, its active flag", () => {
  assert.ok(Math.abs(r.pose.y - 2) < 1e-9);
  assert.ok(Math.abs(r.pose.rx - 45) < 1e-6, `x turn ${r.pose.rx}`);
  assert.ok(Math.abs(r.pose.ry - 90) < 1e-6, `y turn kept ${r.pose.ry}`);
  assert.equal(r.pose.leafOn, true);
  assert.equal(r.leafOff, false);
});

test("Write Defaults: what the state left goes back to the object's own value, at once or over the cross-fade", () => {
  const { cut, fade, off } = r.wd;
  assert.equal(cut.lifted, 2);
  assert.equal(cut.at, 0, "no cross-fade: back at once");
  assert.ok(Math.abs(fade.mid - 1) < 1e-6, `half way through the cross-fade: ${fade.mid}`);
  assert.equal(fade.end, 0);
  assert.equal(off.at, 2, "no restValue: left as it was (as before)");
});

test("a character's model clips as states: a float parameter's transitions, a weighted cross-fade, stopped after", () => {
  const m = r.m;
  assert.deepEqual(m.models, ["Idle", "Run"]);
  assert.equal(m.state, "Idle");
  assert.equal(m.idleY, 0);
  assert.equal(m.run, "Run");
  assert.ok(Math.abs(m.midFade - 0.16875) < 0.01, `0.375 of the way through the cross-fade: ${m.midFade}`);
  assert.ok(Math.abs(m.afterFade - 1.2) < 0.05, `Run alone at 0.4 s: ${m.afterFade}`);
  assert.equal(m.idleStopped, true, "the state faded out is stopped");
  assert.equal(m.back, "Idle");
  assert.equal(m.allStopped, true);
  assert.deepEqual(m.keyWins, { keyClips: ["Run"], models: ["Idle"] }, "a clip of assets/animations named as a model clip wins");
});

test("the animation files: clips and controllers by their files' names at any depth; a bad file skipped", () => {
  assert.deepEqual(r.lib.clips, ["Door Open", "Spin"]);
  assert.deepEqual(r.lib.names, ["Door Open", "Spin"], "a clip's name is its file's");
  assert.equal(r.lib.files["Spin.anim"], "assets/animations/Props/Spin.anim");
  assert.equal(r.lib.files["Door.controller"], "assets/animations/Door.controller");
  assert.equal(r.lib.ctrl.play, "Door Open");
  assert.deepEqual(r.lib.ctrl.clips.map((c) => c.name), ["Door Open"], "a state whose clip is missing is left out");
  assert.equal(r.lib.none, null);
});

test("an Animator: a trigger's transition used once and cross-faded, exit time, Any State, bool and float conditions", () => {
  const a = r.a;
  assert.equal(a.state, "Idle");
  assert.equal(a.noCondNoExit, true, "a transition with no condition and no exit time is never taken");
  assert.equal(a.afterTrigger, "Jump");
  assert.equal(a.triggerUsed, false, "the trigger is used up");
  assert.ok(Math.abs(a.midFade - 2) < 1e-6, `half way through the cross-fade: ${a.midFade}`);
  assert.equal(a.endFade, 4);
  assert.equal(a.afterExit, "Idle");
  assert.equal(a.any, "Hurt");
  assert.equal(a.anyNotToSelf, "Hurt", "Any State does not restart the state it goes to");
  assert.equal(a.lowHp, "Hurt", "hp 0.2 is not over 0.5");
  assert.equal(a.healed, "Idle");
  assert.equal(a.unknownParam, false);
  assert.deepEqual(a.states, ["Idle>Jump", "Jump>Idle", "Idle>Hurt", "Hurt>Idle"]);
});

test("the game: the start clip plays and loops; an unknown clip is refused; a clip without loop stops at its end", () => {
  assert.equal(r.awake, true);
  assert.ok(Math.abs(r.looped - 1) < 1e-9, `looped ${r.looped}`);
  assert.equal(r.unknown, true, "an unknown clip: null");
  assert.equal(r.once.scale, 3);
  assert.equal(r.once.playing, false);
});

test("Animation Events: at the clip's start, mid-way with their text, again each loop; a clip played once: at its end once", () => {
  assert.deepEqual(r.ev.got, ["Step:start", "Step:foot=L", "Step:start", "End:done"]);
  assert.deepEqual([r.ev.a, r.ev.b, r.ev.c], [1, 2, 3]);
});
test("exit time under 1 is checked every loop: a condition met after it waits for the next loop's", () => {
  assert.ok(Math.abs(r.r3.speedN - 0.3) < 1e-6, `speed × parameter: ${r.r3.speedN}`);
  assert.equal(r.r3.notYet, "Walk"); assert.equal(r.r3.stillNot, "Walk"); assert.equal(r.r3.exitLoop, "Stop");
});
test("Any State to self restarts the state; an interruptible cross-fade is cut by the next state's transition", () => {
  assert.equal(r.r3.hit1.name, "Hit"); assert.equal(r.r3.hit2.name, "Hit");
  assert.ok(r.r3.hit2.normalized < 0.1, `restarted: ${r.r3.hit2.normalized}`);
  assert.equal(r.r3.toB, "B"); assert.equal(r.r3.interrupted, "C");
});
test("a 1D Blend Tree: its motions by their values (sorted), its two neighbours weighed, clamped at its ends", () => {
  assert.deepEqual(r.r3.unkeyed, [2, 3], "a property one motion leaves: the object's own value weighed in");
  assert.ok(r.r3.models.includes("Run") && r.r3.models.includes("Idle"), "the tree's motions are loaded");
  assert.ok(Math.abs(r.r3.blendX - 2) < 1e-6, `${r.r3.blendX}`);
  assert.ok(Math.abs(r.r3.blendLow) < 1e-6 && Math.abs(r.r3.blendHigh - 3) < 1e-6, `${r.r3.blendLow} ${r.r3.blendHigh}`);
});
test("a Blend Tree motion's Time Scale: a 2 s clip at 2 lasts 1 s, the tree's length weighed between its motions", () => {
  assert.ok(Math.abs(r.scale.walk - 1) < 1e-6 && Math.abs(r.scale.run - 2) < 1e-6 && Math.abs(r.scale.half - 1.5) < 1e-6, JSON.stringify(r.scale));
});
test("the look: a clip's colour, alpha and visible keys set; the state left puts them back to the object's own", () => {
  assert.deepEqual(r.look.on, { r: 1, g: 0, b: 1, alpha: 0.2, visible: 1 });
  assert.equal(r.look.off.visible, 0);
  assert.deepEqual(r.look.back, { r: 1, g: 1, b: 1, alpha: 1, visible: 1 });
});

test("events in a Blend Tree from its heaviest motion only; a model clip's events from its controller, each loop", () => {
  assert.deepEqual(r.ev2.tree, ["stepR"]);
  assert.deepEqual(r.ev2.model, ["footL", "footR", "footL"]);
});

test("Clips.retarget with mirror flips the copy's keys only: the source clip and a second retarget keep theirs", () => {
  assert.deepEqual(r.mirror.src, [0.1, 0.2, 0.3, 0.927]);
  assert.deepEqual(r.mirror.g1, [0.1, -0.2, -0.3, 0.927]);
  assert.deepEqual(r.mirror.g2, [0.1, -0.2, -0.3, 0.927]);
});

test("Animancer's way: clips played by name from the code with no controller, a state's weight, speed, pause and onEnd", () => {
  const c = r.code;
  assert.deepEqual(c.names.sort(), ["Hop", "Idle", "Walk"]);
  assert.deepEqual(c.mid, { name: "Walk", from: "Idle", w: 0.25 });
  assert.deepEqual(c.after, { w1: 0, w2: 1, playing1: false });
  assert.ok(c.sameState && c.speed === 2 && c.held, "the clip that plays goes on: its speed set, paused holds its time");
  assert.equal(c.ends, 1); assert.equal(c.y, 1); assert.ok(c.unknown);
});

test("a clip's Rotation as a quaternion: halfway between two keys is the slerp's turn, not the axes' curves'", () => {
  const { total, fromStart, toEnd, slerpVsEuler } = r.quat;
  assert.ok(Math.abs(fromStart - total / 2) < 0.1 && Math.abs(toEnd - total / 2) < 0.1, `${fromStart} + ${toEnd} of ${total}`);
  assert.ok(slerpVsEuler > 1, `the Euler curves' turn differs (${slerpVsEuler}°)`);
});

test("Animator layers: Override on its mask's nodes by its weight, Additive from its clip's first frame, its own transitions", () => {
  const l = r.layers;
  assert.deepEqual(l.names, ["Base Layer", "Top", "Add"]);
  assert.deepEqual(l.full, [10, 3, 4, 0.5], "Upper and its Arm the Top layer's, Lower the Base Layer's (masked out), Upper z nodded +0.5");
  assert.deepEqual(l.half, [6, 2], "weight 0.5: halfway from the Base Layer's 2 to 10; the Arm (no Base key) halfway from its own 0, frame after frame");
  assert.equal(l.state, "Hold"); assert.equal(l.hold, 0.5, "Hold's -1 halfway over the Base Layer's 2");
  assert.equal(l.weight, 0.5); assert.equal(l.bad, false);
  assert.equal(l.played, "Wave"); assert.equal(l.state2, "Wave");
  assert.deepEqual(l.clipNames.sort(), ["Hold", "Nod", "Walk", "Wave"]);
});

test("a model clip on a masked layer turns only the bones the mask keeps; its weight blends with the Base Layer's", () => {
  assert.deepEqual(r.modelLayer, { a: 90, b: 0, half: 45 });
});

test("Animancer's way with layers: a layer the code adds (masked), a clip played on it by name, kept over stop; parameters without a Base state; a layer's own Blend Tree", () => {
  const c = r.codeLayers;
  assert.equal(c.L, 1); assert.equal(c.again, 1, "a second addLayer of that name: the same layer");
  assert.deepEqual(c.names, ["Base Layer", "Arms"]);
  assert.equal(c.handle, "Wave"); assert.equal(c.up, 7, "Upper (in the mask) the layer's"); assert.equal(c.low, 0, "Lower (out of it) untouched");
  assert.equal(c.live, "Wave"); assert.equal(c.time, 0.2);
  assert.deepEqual(c.afterStop, ["Base Layer", "Arms"]); assert.equal(c.state, null, "stopped: no state, the layer kept");
  assert.equal(c.replay, "Wave"); assert.equal(c.masked, true);
  assert.deepEqual(c.noBase, { set: true, got: true, state: "Bend", up: 3 });
  assert.equal(c.blend, "Mixed"); assert.equal(c.blendUp, 2, "halfway between Lean's 1 and Bend's 3");
});

test("a clip's own fade and speed when the code's play gives none (Animancer's ClipTransition); options win; the Animator's default keeps its speed", () => {
  assert.deepEqual(r.defaults, { awakeSpeed: 1, w: 0.25, sp: 2, w2: 1, sp2: 1, lw: 1, x1: 1, x2: 4 });
});

test("Unity's Animator Override Controller: its base's states, parameters and transitions with its clips swapped (an override of an override too); a loop plays nothing", () => {
  const o = r.override;
  assert.deepEqual(o.base, { idle: 1, state: "Walk", walk: 2, clips: ["Idle", "Walk"] });
  assert.deepEqual(o.zombie, { idle: 1, state: "Walk", walk: 5, clips: ["Idle", "ZWalk"] }, "Walk's state plays ZWalk");
  assert.deepEqual(o.z2, { idle: 7, state: "Walk", walk: 2, clips: ["Walk", "ZIdle"] }, "the nearest override wins: Z2's Walk → Walk over Zombie's ZWalk");
  assert.equal(o.loop, null);
  assert.deepEqual(o.params, ["go"]); assert.deepEqual(o.originals, ["Idle", "Walk"]); assert.deepEqual(o.names, ["Idle", "ZWalk"]);
  assert.deepEqual(o.z2swap, { Idle: "ZIdle", Walk: "Walk" });
});

test("Unity's Motion: a state plays the clip it names (an FBX's Take 001 state), a layer's state too; an Override Controller swaps that clip", () => {
  const m = r.motion;
  assert.deepEqual(m.plays, { idle: 1, state: "Take 001", walk: 2, clips: ["Idle", "Walk", "ZIdle"] }, "Take 001 plays Walk");
  assert.deepEqual(m.names.sort(), ["Idle", "Walk", "ZIdle"], "the clips it needs: the motions, not the state names");
  assert.equal(m.swapped.walk, 5, "the override of its motion's clip");
});

test("Unity's empty state (Motion None): a layer waits in it posing nothing, then goes to its clip on its condition", () => {
  assert.deepEqual(r.emptyState, { waiting: "New State", x0: 1, after: "Hold", x1: 5, clipless: null }, "the Base Layer shows under the empty state; Hold over it once grab is on; a name no state has still plays nothing");
});
test("a state of no length (a one-key clip) runs its time as if 1 s long: a condition with an exit time under 1 still goes", () => {
  assert.deepEqual(r.zeroLen, { early: "WheelIdle", after: "WheelSpin", y: 3 }, "waits for 0.75 s, then goes (it stood at its end before)");
});
