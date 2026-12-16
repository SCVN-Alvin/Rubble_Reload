// Kit. Unity's Point and Spot lights as a playable needs them, lit on the toon materials in their own two-tone way (the
// material's ramp and highlight, × the light's colour and intensity, fading to nothing at its `range`), added over the
// sun and the ambient. A spot lights a cone along its object's forward (+Z: the editor makes one pointing down), `angle` °
// across, its edge softened by `soft`. Babylon's PointLight is not used for the light itself: the toon ramp would treat it
// as a second sun and add the shadow colour once per light. The lights are a "Light" component (systems/components.ts);
// the editor shows them live.
// - As many lights as the scene wants (Tyler, 2026-12-01: "more than 4 lights"), each object lit by the MAX_LIGHTS that
//   matter most to it (Unity URP's Per Object Limit, at its highest, 8): the brightest where its light reaches the
//   object's box, chosen each draw (a street of 20 lamps lights each house with its own few). One big mesh (a floor, the
//   merged ground) takes its 8 brightest; a light past them does not light it (Unity's Forward path does the same). A
//   slot left empty costs a skipped branch in the shader.
// - A Spot casts shadows when its `shadows` says so (Unity's Shadow Type: Hard or Soft, with a Strength), up to
//   MAX_SHADOWED at once: each a 512 px shadow map of the sun's shadow casters drawn every frame from the spot (a hidden
//   Babylon SpotLight that lights nothing, its ShadowGenerator's depth map read by the toon shader). A Point light casts
//   none (a cube of six maps: too much for a phone).
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Scene } from "@babylonjs/core/scene";
import type { Effect } from "@babylonjs/core/Materials/effect";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";

/** the lights one object is lit by (Unity URP's Per Object Limit, its highest) */
export const MAX_LIGHTS = 8;
/** the Spot lights casting shadows at once (a shadow map each, drawn every frame) */
export const MAX_SHADOWED = 2;
/** Unity's URP Per Object Limit (the pipeline asset's Additional Lights): how many of the lights that reach an object it
 * is lit by, the ones that matter most (1 … MAX_LIGHTS; the layout's render.lights.perObject, MAX_LIGHTS when absent: a
 * phone's cost per object goes with it) */
let perObject = MAX_LIGHTS;
export function setPerObjectLimit(n?: number) { perObject = Math.max(1, Math.min(MAX_LIGHTS, Math.round(Number.isFinite(n) ? n! : MAX_LIGHTS))); }
export const perObjectLimit = () => perObject;
const SHADOW_SIZE = 512;
export interface LightDef {
  /** "point" (all round) or "spot" (a cone along its forward) */
  kind: string;
  /** its colour (CSS or #rrggbb) */
  color: string;
  /** how bright (1: as bright as a white sun on a white face) */
  intensity: number;
  /** how far it reaches (units); it fades to nothing there */
  range: number;
  /** a spot's cone, ° across (Unity's Spot Angle) */
  angle: number;
  /** a spot's edge: the share of the cone that fades (0: hard, 1: all of it) */
  soft: number;
  /** on (a When → Do "set Light.on" switches it) */
  on: boolean;
  /** Unity's Shadow Type: "none", "hard" or "soft" (a Spot's; a Point casts none) */
  shadows?: string;
  /** Unity's Shadow Strength: 0 no shadow … 1 the light fully blocked */
  shadowStrength?: number;
}
export const LIGHT_DEFAULTS: LightDef = { kind: "point", color: "#ffb35c", intensity: 0.8, range: 5, angle: 60, soft: 0.3, on: true, shadows: "none", shadowStrength: 1 };

interface Lamp { node: TransformNode; d: LightDef; c: [number, number, number]; css: string; sh: SpotShadow | null }
/** a Spot's shadow: its hidden Babylon light and generator */
interface SpotShadow { light: SpotLight; gen: ShadowGenerator; slot: number; /** the casters within its reach, when they were chosen, and from which list */ near?: AbstractMesh[]; nearAt?: number; from?: AbstractMesh[] }
/** the lights in the scene now (each object lit by its MAX_LIGHTS that matter most) */
const lights = new Set<Lamp>();
let version = 0;
const lit = (l: Lamp) => l.d.on && l.node.isEnabled() && l.d.intensity > 0;
export function addLight(node: TransformNode, d: LightDef) {
  const l: Lamp = { node, d, c: rgb(d.color), css: d.color, sh: null }; lights.add(l); version++;
  return { set: (nd: LightDef) => { l.d = nd; }, remove: () => { lights.delete(l); dropShadow(l); version++; } };
}
/** how many are lit now, at most MAX_LIGHTS (a toon material's shader is made with them, or without when none) */
export function litCount() { let n = 0; for (const l of lights) if (lit(l)) n++; return Math.min(MAX_LIGHTS, n); }
/** how many Spot shadows are drawn now (a toon material's shader reads their maps, or none) */
export function shadowCount() { let n = 0; for (const l of lights) if (l.sh) n++; return n; }
export const lightsVersion = () => version;

function rgb(css: string): [number, number, number] {
  const h = /^#?([0-9a-f]{6})$/i.exec(String(css).trim()), x = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(css));
  if (h) return [parseInt(h[1].slice(0, 2), 16) / 255, parseInt(h[1].slice(2, 4), 16) / 255, parseInt(h[1].slice(4, 6), 16) / 255];
  if (x) return [Number(x[1]) / 255, Number(x[2]) / 255, Number(x[3]) / 255];
  return [1, 1, 1];
}

const NAMES = Array.from({ length: MAX_LIGHTS }, (_, i) => [`tlP${i}`, `tlC${i}`, `tlD${i}`, `tlS${i}`]).flat();
const MAPS = Array.from({ length: MAX_SHADOWED }, (_, i) => `tlSM${i}`);
export const LIGHT_UNIFORMS = [...NAMES.map((name) => ({ name, size: 4, type: "vec4" })), ...MAPS.map((name) => ({ name, size: 16, type: "mat4" }))];
/** the shadow maps' samplers (declared and bound only while a Spot casts shadows: TOON_LIGHT_SHADOWS) */
export const LIGHT_SAMPLERS = Array.from({ length: MAX_SHADOWED }, (_, i) => `tlSh${i}`);
export const LIGHT_DECL = `uniform vec4 ${NAMES.join("; uniform vec4 ")}; uniform mat4 ${MAPS.join("; uniform mat4 ")};
#ifdef TOON_LIGHT_SHADOWS
${LIGHT_SAMPLERS.map((s) => `uniform highp sampler2DShadow ${s};`).join(" ")}
#endif`;
/** toonLights(p, n, ramp): the lights' sum at a world point with its normal, each through the material's ramp
 * (rampAt(ndl) the toon's smoothstep); tlP: position, range; tlC: colour × intensity, kind (0 off, 1 point, 2 spot);
 * tlD: forward, cos of the half angle; the spot's soft edge in tlC's sign-free w above 2 (2 + soft); tlS: its shadow map
 * (0 none, 1 the first, 2 the second), Strength, a soft shadow's texel (0: hard) */
export const LIGHT_GLSL = `
#ifndef TOON_LIGHT_FUNCS
#define TOON_LIGHT_FUNCS
#ifdef TOON_LIGHT_SHADOWS
float toonShadowAt(highp sampler2DShadow s, mat4 M, vec3 p, float texel) {
  vec4 q = M * vec4(p, 1.); if (q.w <= 0.) return 1.;
  vec3 u = 0.5 * (q.xyz / q.w) + 0.5;
  if (u.x <= 0. || u.x >= 1. || u.y <= 0. || u.y >= 1. || u.z >= 1.) return 1.;
  if (texel <= 0.) return texture(s, u);
  // Soft: four comparing taps 1.5 texels round (each filtered by the hardware: a blur about four texels across)
  float h = texel * 1.5;
  return 0.25 * (texture(s, vec3(u.xy + vec2(-h, -h), u.z)) + texture(s, vec3(u.xy + vec2(h, -h), u.z))
               + texture(s, vec3(u.xy + vec2(-h, h), u.z)) + texture(s, vec3(u.xy + vec2(h, h), u.z)));
}
float toonLightShadow(vec4 S, vec3 p) {
  if (S.x < 0.5) return 1.;
  float v = S.x < 1.5 ? toonShadowAt(tlSh0, tlSM0, p, S.z) : toonShadowAt(tlSh1, tlSM1, p, S.z);
  return mix(1., v, S.y);
}
#endif
vec3 toonOneLight(vec4 P, vec4 C, vec4 D, vec4 S, vec3 p, vec3 n, vec2 ramp) {
  if (C.w < 0.5) return vec3(0.);
  vec3 L = P.xyz - p; float d = length(L); L /= max(d, 1e-4);
  float f = clamp(1. - (d * d) / (P.w * P.w), 0., 1.); f *= f;
  if (C.w > 1.5) { float c = dot(-L, D.xyz), soft = C.w - 2.; f *= smoothstep(D.w, mix(D.w, 1., max(soft, 0.01)), c); }
  float ndl = dot(n, L), s = max(ramp.y, 0.002);
#ifdef TOON_LIGHT_SHADOWS
  if (f > 0.) f *= toonLightShadow(S, p);
#endif
  return C.rgb * f * smoothstep(ramp.x - s * 0.5, ramp.x + s * 0.5, ndl * 0.5 + 0.5);
}
vec3 toonLights(vec3 p, vec3 n, vec2 ramp) {
  return ${Array.from({ length: MAX_LIGHTS }, (_, i) => `toonOneLight(tlP${i}, tlC${i}, tlD${i}, tlS${i}, p, n, ramp)`).join("\n       + ")};
}
#endif
`;

// ---- the Spot shadows: kept in step with their lights before each frame (the shadow maps draw before the scene)
let host: { scene: Scene; casters: () => AbstractMesh[] | null } | null = null;
/** where the Spot shadows are made: the scene, and the sun's shadow casters (the same objects cast them) */
export function setLightShadowHost(scene: Scene, casters: () => AbstractMesh[] | null) {
  host = { scene, casters };
  scene.onBeforeRenderObservable.add(syncShadows);
  scene.onDisposeObservable.add(() => { for (const l of lights) dropShadow(l); host = null; });
}
function dropShadow(l: Lamp) {
  if (!l.sh) return;
  l.sh.gen.dispose(); l.sh.light.dispose(); l.sh = null; version++;
}
const fwd = new Vector3();
function syncShadows() {
  if (!host) return;
  const gl = (host.scene.getEngine() as { webGLVersion?: number }).webGLVersion, can = gl === undefined || gl >= 2; // (a depth map compared in the shader: WebGL 2)
  let slot = 0;
  const frame = host.scene.getFrameId();
  for (const l of lights) {
    // (a shadowed Spot switched off keeps its map, not drawn: dropping and making it again flipped TOON_LIGHT_SHADOWS and
    // compiled every toon material again mid-game; its samplers stay bound; the second review of 2026-12-03)
    const want = can && slot < MAX_SHADOWED && l.d.kind === "spot" && (l.d.shadows === "hard" || l.d.shadows === "soft") && (l.d.shadowStrength ?? 1) > 0;
    if (!want) { dropShadow(l); continue; }
    const on = lit(l);
    if (!l.sh) {
      const sl = new SpotLight(`pk-spotshadow:${l.node.name}`, Vector3.Zero(), Vector3.Down(), 1, 1, host.scene);
      sl.intensity = 0; sl.includeOnlyWithLayerMask = 0x40000000; // (lights no mesh: the toon shader lights with the Light component; only its shadow map is used)
      const gen = new ShadowGenerator(SHADOW_SIZE, sl);
      gen.usePercentageCloserFiltering = true; gen.filteringQuality = ShadowGenerator.QUALITY_LOW; gen.bias = 0.0008; gen.normalBias = 0.01;
      l.sh = { light: sl, gen, slot }; version++;
    }
    l.sh.slot = slot++;
    const m = l.node.getWorldMatrix(), sl = l.sh.light;
    sl.position.copyFrom(l.node.getAbsolutePosition()); sl.direction.set(m.m[8], m.m[9], m.m[10]).normalize();
    sl.angle = Math.max(1, Math.min(179, l.d.angle)) * Math.PI / 180; sl.shadowMinZ = 0.05; sl.shadowMaxZ = Math.max(0.2, l.d.range);
    // (its map drawn every other frame, of the casters within its reach only, chosen again twice a second: a map of the
    // sun's whole caster list every frame for each spot was a phone's frame budget; the second review of 2026-12-03)
    const rl = l.sh.gen.getShadowMap(), cs = host.casters();
    if (rl) {
      // (0: drawn once, then left: an unlit spot's map is never read). Set only when it changes: Babylon's setter restarts
      // its count, and set every frame the map was drawn every frame (the final review since 0.5.36)
      const rate = on ? 2 : 0; if (rl.refreshRate !== rate) rl.refreshRate = rate;
      if (!on) continue;
      if (cs && (l.sh.near === undefined || frame - (l.sh.nearAt ?? -1e9) >= 30 || l.sh.from !== cs)) {
        const p = sl.position, r = Math.max(0.2, l.d.range);
        l.sh.near = cs.filter((c) => { if (c.isDisposed()) return false; const b = c.getBoundingInfo().boundingBox; return toBox(p, b.minimumWorld, b.maximumWorld) < r; });
        l.sh.nearAt = frame; l.sh.from = cs;
      }
      if (l.sh.near && rl.renderList !== l.sh.near) rl.renderList = l.sh.near;
    }
  }
}

/** the distance from a point to a box (0 inside it) */
const toBox = (p: Vector3, lo: Vector3, hi: Vector3) => Math.hypot(Math.max(lo.x - p.x, 0, p.x - hi.x), Math.max(lo.y - p.y, 0, p.y - hi.y), Math.max(lo.z - p.z, 0, p.z - hi.z));
const pick: { l: Lamp; k: number; i: number }[] = [];
/** the lights one mesh is drawn with (its MAX_LIGHTS that matter most: the brightest where each reaches its box; no mesh
 * given, the first lit), their values in the material's uniforms; the Spots' shadow maps bound on `effect` */
export function bindLights(ubo: UniformBuffer, mesh?: AbstractMesh | null, effect?: Effect | null) {
  choose(mesh);
  const shadows = shadowCount() > 0, receives = mesh ? mesh.receiveShadows !== false : true;
  let n = 0;
  for (const { l } of pick) {
    if (n >= perObject) break;
    if (l.css !== l.d.color) { l.c = rgb(l.d.color); l.css = l.d.color; }
    const m = l.node.getWorldMatrix(), p = l.node.getAbsolutePosition(), c = l.c, k = l.d.intensity;
    fwd.set(m.m[8], m.m[9], m.m[10]).normalize();
    const spot = l.d.kind === "spot", half = Math.max(1, Math.min(179, l.d.angle)) / 2 * Math.PI / 180;
    ubo.updateFloat4(`tlP${n}`, p.x, p.y, p.z, Math.max(0.1, l.d.range));
    ubo.updateFloat4(`tlC${n}`, c[0] * k, c[1] * k, c[2] * k, spot ? 2 + Math.min(1, Math.max(0, l.d.soft)) : 1);
    ubo.updateFloat4(`tlD${n}`, fwd.x, fwd.y, fwd.z, Math.cos(half));
    const sh = shadows && receives ? l.sh : null;
    ubo.updateFloat4(`tlS${n}`, sh ? sh.slot + 1 : 0, Math.min(1, Math.max(0, l.d.shadowStrength ?? 1)), sh && l.d.shadows === "soft" ? 1 / SHADOW_SIZE : 0, 0);
    n++;
  }
  for (; n < MAX_LIGHTS; n++) { ubo.updateFloat4(`tlC${n}`, 0, 0, 0, 0); ubo.updateFloat4(`tlS${n}`, 0, 0, 0, 0); }
  if (!shadows) return;
  // the shadow maps (every slot bound: the second the first's when one Spot casts)
  const gens: ShadowGenerator[] = []; for (const l of lights) if (l.sh) gens[l.sh.slot] = l.sh.gen;
  for (let s = 0; s < MAX_SHADOWED; s++) {
    const g = gens[s] ?? gens[0]; if (!g) continue;
    ubo.updateMatrix(`tlSM${s}`, g.getTransformMatrix());
    const tex = g.getShadowMapForRendering(); if (effect && tex) effect.setDepthStencilTexture(`tlSh${s}`, tex);
  }
}
/** the lights a mesh is lit by now, the brightest first (its MAX_LIGHTS at most) */
export function lightsOn(mesh: AbstractMesh): TransformNode[] { choose(mesh); return pick.slice(0, perObject).map((x) => x.l.node); }
/** a mesh drawn as several copies (Babylon's instances or thin instances), or a hidden master standing in for them */
function drawsCopies(m: AbstractMesh): boolean {
  const x = m as AbstractMesh & { hasInstances?: boolean; hasThinInstances?: boolean; instances?: unknown[] };
  return !!x.hasInstances || !!x.hasThinInstances || (x.instances?.length ?? 0) > 0 || !m.isEnabled(false);
}
/** `pick`: the lit lights reaching the mesh's box, the brightest there first (no mesh: every lit one, in order) */
function choose(mesh?: AbstractMesh | null) {
  pick.length = 0;
  // a mesh that draws copies of itself (instances, thin instances: the World's masters, an item stack's) is bound once for
  // all its copies, its own box a hidden master's somewhere else: every lit light ranked by its brightness instead (the
  // review of 2026-12-03: a lamp beside repeated crates lit none of them)
  const bb = mesh && !drawsCopies(mesh) ? mesh.getBoundingInfo?.().boundingBox : undefined;
  let i = 0;
  for (const l of lights) {
    i++;
    if (!lit(l)) continue;
    const p = l.node.getAbsolutePosition(), r = Math.max(0.1, l.d.range);
    let k = l.d.intensity;
    if (bb) { const d = toBox(p, bb.minimumWorld, bb.maximumWorld); if (d >= r) continue; const f = 1 - (d * d) / (r * r); k *= f * f; }
    pick.push({ l, k, i });
  }
  // (the brightest there first when there are more than it is lit by: the Per Object Limit's, at most MAX_LIGHTS)
  if (pick.length > perObject) pick.sort((a, b) => b.k - a.k || a.i - b.i);
}
