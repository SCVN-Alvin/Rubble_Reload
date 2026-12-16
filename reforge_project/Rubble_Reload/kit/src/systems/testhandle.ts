// Kit (lifted from 009's main.ts). The test handle: `window.pk`, the page side of every kit tool (check/budget,
// capture/run, startup, ab-probe, session, freeze, camera-sweep). It is kept in the shipped file on purpose (a few
// hundred bytes). The contract the tools rely on:
//   pk.scene, pk.engine        Babylon's
//   pk.camera                  the follow camera: { target: Vector3, update(), camera } (kit GameCamera)
//   pk.frames()                frames rendered so far; the first frame also sets the performance mark "pk-first-frame"
//   pk.tick(dt)  (optional)    one frame of the project's loop without rAF (update, camera, lighting, render): freeze.js
//   pk.sleep(ms), pk.goTo(x, z), pk.push(dx, dz, ms), pk.advance(s)   drive a player through its stick, skip time
// Anything else the project adds (its game, player, stick, config) rides along for its own bots.
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

export const FIRST_FRAME_MARK = "pk-first-frame";

export interface TestHandleBase {
  scene: Scene;
  engine: AbstractEngine;
  camera: { target: Vector3; update(): void; camera: Camera };
  tick?: (dt: number) => void;
  [extra: string]: unknown;
}

/** the player's stick and body, for the drive helpers; `update(dt)` steps the game (advance) */
export interface TestDriver {
  stick: { simulate(v: { x: number; y: number } | null): void };
  root: TransformNode;
  update(dt: number): void;
}

/** counts rendered frames and marks the first (the startup tool's zero); returns the counter */
export function countFrames(scene: Scene): () => number {
  let n = 0;
  scene.onAfterRenderObservable.add(() => { if (n++ === 0) performance.mark(FIRST_FRAME_MARK); });
  return () => n;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function installTestHandle(base: TestHandleBase, driver?: TestDriver, frames = countFrames(base.scene)) {
  const pk = { ...base, frames, sleep, ...(driver ? driveHelpers(base.camera, driver) : {}) };
  (window as unknown as { pk: unknown }).pk = pk;
  return pk;
}

/** adds the player's drive helpers (goTo, push, advance) and the project's extras to the installed `window.pk`: for a
 * project whose game is built after the start call (scene/start.ts installs the handle without a driver) */
export function addDriver(camera: TestHandleBase["camera"], driver: TestDriver, extras: Record<string, unknown> = {}) {
  const pk = (window as unknown as { pk: Record<string, unknown> }).pk;
  Object.assign(pk, driveHelpers(camera, driver), extras);
  return pk;
}

function driveHelpers(camera: TestHandleBase["camera"], driver: TestDriver) {
  // a ground direction as stick input, in the camera's frame (screen-up = the camera's forward on the ground)
  const stickFor = (dx: number, dz: number) => {
    const f = camera.camera.getDirection(Vector3.Forward()); f.y = 0; f.normalize();
    const l = Math.hypot(dx, dz) || 1, x = dx / l, z = dz / l;
    return { x: x * f.z - z * f.x, y: x * f.x + z * f.z };
  };
  return {
    /** steer the player to (x, z) through its stick, within `tol`, for at most `timeout` ms */
    goTo: async (x: number, z: number, tol = 0.4, timeout = 8000) => {
      const ts = performance.now();
      while (performance.now() - ts < timeout) {
        const p = driver.root.position, dx = x - p.x, dz = z - p.z;
        if (Math.hypot(dx, dz) < tol) break;
        driver.stick.simulate(stickFor(dx, dz));
        await sleep(16);
      }
      driver.stick.simulate(null);
    },
    /** hold the stick toward a ground direction for `ms` (push into something) */
    push: async (dx: number, dz: number, ms: number) => { driver.stick.simulate(stickFor(dx, dz)); await sleep(ms); driver.stick.simulate(null); },
    /** run the game `sec` seconds ahead at once (30 steps a second) */
    advance: (sec: number) => { for (let i = 0; i < sec * 30; i++) driver.update(1 / 30); },
  };
}
