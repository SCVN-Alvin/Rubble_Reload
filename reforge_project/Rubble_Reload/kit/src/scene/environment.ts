// Kit (lifted from v2's world/environment.ts). Unity's ambient probe as data for the TCP2 toon materials: TCP2 lights
// its indirect diffuse with ShadeSH9(normal) × albedo, evaluated in Gamma space (linear SH, then LinearToGammaSpace).
// The PBR materials use Babylon's own environment instead (D-036). The project sets the probe (and the background
// colour, the sky along the orthographic view) with setEnvironment() before the first frame; v2 dumped both from a
// disposable Unity copy (tools/unity-ref/env.py).
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";

export interface EnvironmentData {
  /** linear SH per channel [r, g, b], basis [1, y, z, x, xy, yz, 3z²−1, xz, x²−y²] */
  sh: number[][];
  /** the skybox seen along the orthographic camera's view */
  background: number[];
}
export const environment: EnvironmentData = { sh: [Array(9).fill(0), Array(9).fill(0), Array(9).fill(0)], background: [0.4, 0.4, 0.4] };
export function setEnvironment(d: EnvironmentData) { environment.sh = d.sh; environment.background = d.background; }

/** the toon materials' ambient as the layout tunes it (layout.render.toon.ambient; the Lighting tab): `source` "probe" keeps
 * Unity's probe (the sky's light from every side, as above) scaled by `intensity` and tinted by `color`; "flat" replaces it
 * by one colour from every side (Unity's Ambient Source: Color; the earlier hand-made builds' `light.ambient`), `color` ×
 * `intensity`; "gradient" by three colours (Unity's Ambient Source: Gradient): `sky` from above, `equator` from the
 * sides, `ground` from below, blended between, × `intensity`. Absent: Unity's probe as it is (every project before this
 * setting looks the same). */
export interface ToonAmbient { source?: "probe" | "flat" | "gradient"; color?: number[]; intensity?: number; sky?: number[]; equator?: number[]; ground?: number[] }
let ambient: ToonAmbient | null = null;
export function setToonAmbient(a: ToonAmbient | null | undefined) { ambient = a ?? null; }
/** a Gamma-space colour as the linear value the SH holds (envAmbient turns the sum back to Gamma) */
const toLinear = (c: number) => Math.pow(Math.max(c, 0), 2.2);

export const ENV_UNIFORMS = Array.from({ length: 9 }, (_, k) => ({ name: "envSH" + k, size: 3, type: "vec3" }));
export const ENV_UNIFORM_DECL = `uniform vec3 envSH0; uniform vec3 envSH1; uniform vec3 envSH2; uniform vec3 envSH3; uniform vec3 envSH4;
uniform vec3 envSH5; uniform vec3 envSH6; uniform vec3 envSH7; uniform vec3 envSH8;`;

/** envAmbient(n): ShadeSH9 in Gamma space (basis [1, y, z, x, xy, yz, 3z²−1, xz, x²−y²], tools/unity-ref/env.py);
 * envAmbientLinear(n): the same sum left linear (a Linear-space project's toon light adds it before the Gamma, toon.ts) */
export const ENV_GLSL = `
#ifndef ENV_FUNCS
#define ENV_FUNCS
vec3 envLinearToGamma(vec3 l) { l = max(l, vec3(0.)); return max(1.055 * pow(l, vec3(0.416666667)) - 0.055, vec3(0.)); }
vec3 envAmbientLinear(vec3 n) {
  return max(envSH0 + envSH1 * n.y + envSH2 * n.z + envSH3 * n.x + envSH4 * (n.x * n.y)
         + envSH5 * (n.y * n.z) + envSH6 * (3. * n.z * n.z - 1.) + envSH7 * (n.x * n.z) + envSH8 * (n.x * n.x - n.y * n.y), vec3(0.));
}
vec3 envAmbient(vec3 n) { return envLinearToGamma(envAmbientLinear(n)); }
#endif
`;

export function bindEnvironment(ubo: UniformBuffer) {
  const sh = environment.sh;
  if (!ambient) { for (let k = 0; k < 9; k++) ubo.updateFloat3("envSH" + k, sh[0][k], sh[1][k], sh[2][k]); return; }
  const i = ambient.intensity ?? 1, c = ambient.color ?? [1, 1, 1];
  if (ambient.source === "gradient") {
    // f(y) = e + d·y + q·y² through sky (y = 1), equator (y = 0) and ground (y = −1), in linear; y² written in the basis:
    // x² + y² + z² = 1 gives y² = 1/3 − (x² − y²)/2 − (3z² − 1)/6, so only bands 0, 1, 6 and 8 carry it
    const sky = ambient.sky ?? [1, 1, 1], eq = ambient.equator ?? sky, gr = ambient.ground ?? eq;
    const ch = (j: number) => { const s = toLinear(sky[j]) * i, e = toLinear(eq[j]) * i, g = toLinear(gr[j]) * i, d = (s - g) / 2, q = (s + g) / 2 - e; return { c0: e + q / 3, c1: d, c6: -q / 6, c8: -q / 2 }; };
    const r = ch(0), g = ch(1), b = ch(2);
    for (let k = 0; k < 9; k++) ubo.updateFloat3("envSH" + k, 0, 0, 0);
    ubo.updateFloat3("envSH0", r.c0, g.c0, b.c0); ubo.updateFloat3("envSH1", r.c1, g.c1, b.c1);
    ubo.updateFloat3("envSH6", r.c6, g.c6, b.c6); ubo.updateFloat3("envSH8", r.c8, g.c8, b.c8);
    return;
  }
  if (ambient.source === "flat") {
    // one colour from every side: the constant band only (its basis value is 1 in envAmbient)
    ubo.updateFloat3("envSH0", toLinear(c[0]) * i, toLinear(c[1]) * i, toLinear(c[2]) * i);
    for (let k = 1; k < 9; k++) ubo.updateFloat3("envSH" + k, 0, 0, 0);
    return;
  }
  // the probe scaled and tinted (in linear, where the probe is; a white tint and intensity 1 leave it as it is)
  const r = toLinear(c[0]) * i, g = toLinear(c[1]) * i, b = toLinear(c[2]) * i;
  for (let k = 0; k < 9; k++) ubo.updateFloat3("envSH" + k, sh[0][k] * r, sh[1][k] * g, sh[2][k] * b);
}
