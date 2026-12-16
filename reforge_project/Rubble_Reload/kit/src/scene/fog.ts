// Kit. Unity's fog (Lighting › Environment › Fog, RenderSettings.fog) as layout data (layout.render.fog): the scene fades
// into one colour with the distance from the camera, linearly between `start` and `end`, or exponentially by `density`
// (Exponential, Exponential Squared). Babylon's own scene fog: every StandardMaterial takes it after its own colour (the
// toon plugin's ambient included, toon.ts adds it before the fog), ShaderMaterials and the DOM UI do not. Absent or "off":
// no fog, as every project before this setting. The distances are the camera's: an orthographic camera counts them from
// where it stands, along its view.
import type { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";

export type FogMode = "off" | "linear" | "exp" | "exp2";
export interface FogDef { mode: FogMode; color?: number[]; start?: number; end?: number; density?: number }
/** a new fog's values: Unity's own defaults (linear 0 – 300, density 0.01), in a light grey */
export const FOG_DEFAULTS: Required<FogDef> = { mode: "linear", color: [0.75, 0.8, 0.85], start: 0, end: 300, density: 0.01 };

export function applyFog(scene: Scene, f: FogDef | null | undefined) {
  const mode = f?.mode ?? "off";
  scene.fogMode = mode === "linear" ? 3 : mode === "exp" ? 1 : mode === "exp2" ? 2 : 0; // Scene.FOGMODE_LINEAR / EXP / EXP2 / NONE
  if (!f || mode === "off") return;
  const c = f.color ?? FOG_DEFAULTS.color;
  scene.fogColor = new Color3(c[0], c[1], c[2]);
  scene.fogStart = f.start ?? FOG_DEFAULTS.start;
  scene.fogEnd = Math.max(scene.fogStart + 0.001, f.end ?? FOG_DEFAULTS.end);
  scene.fogDensity = f.density ?? FOG_DEFAULTS.density;
}
