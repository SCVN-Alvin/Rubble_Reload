// A toon-ramp lighting plugin for StandardMaterial: the diffuse term becomes
// mix(shadowColor, highlightColor * lightColor, smoothstep(threshold ± smoothing/2, N·L * 0.5 + 0.5) * shadow),
// the two-tone ramp of the original materials on the wrapped (half-Lambert) N·L they ramp on
// (threshold ~0.75, per-material smoothing and shadow colour). Ambient, textures, emissive and
// alpha stay StandardMaterial's. Babylon hands over N·L clamped at 0, so back faces ramp from 0.5.
// TCP2's specular, where the material has one: stylized (a soft disc, size/smoothness) or GGX (roughness,
// in its Gamma-space form), × N·L × light × specularColor. Babylon only passes the Blinn-Phong term, so the
// sun's specular is white and the material's specularPower 1: that term is then N·H.
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { Material } from "@babylonjs/core/Materials/material";
import type { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { RegisterClass } from "@babylonjs/core/Misc/typeStore";
import { ENV_GLSL, ENV_UNIFORMS, ENV_UNIFORM_DECL, bindEnvironment } from "./environment";
import { LIGHT_GLSL, LIGHT_UNIFORMS, LIGHT_DECL, LIGHT_SAMPLERS, bindLights, litCount, shadowCount } from "./lights";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

/** the screen outline's object number (0 … 15, written as alpha / 32 under the outline's 0.5 mark): every skinned object
 * (a character, a pet: its skinned meshes under one parent together, its eyes with its body) its own, 1 … 15 in the order
 * first drawn; anything else 0, together, as before. The pass draws a line where two numbers meet, so a pet on a counter or
 * in a character's arms is outlined against it (found 2026-12-11: a cat on the counter blended into the counter's line) */
const outlineIds = new WeakMap<object, number>();
let outlineNext = 0;
export const outlineId = (m: AbstractMesh) => {
  if (!m.skeleton) return 0;
  const key = m.parent ?? m.skeleton;
  let v = outlineIds.get(key); if (v === undefined) { v = 1 + (outlineNext++ % 15); outlineIds.set(key, v); }
  return v;
};
const outlinedMat = (mat: Material | null | undefined): boolean => {
  if (!mat) return false;
  const subs = (mat as Material & { subMaterials?: (Material | null)[] }).subMaterials;
  if (subs) return subs.some((x) => outlinedMat(x));
  return !!(mat.pluginManager?.getPlugin("Toon") as ToonPlugin | null)?.outlineMark;
};
/** a skinned mesh without an outline of its own drawn on an outlined one's object (a pet's eyes beside its outlined body):
 * it carries the object's mark too, so the line goes round the object, not round its eyes (found 2026-12-11) */
const partCache = new WeakMap<AbstractMesh, { mat: Material | null; on: boolean }>();
const partOfOutlined = (m: AbstractMesh) => {
  if (!m.skeleton || !m.parent) return false;
  const c = partCache.get(m); if (c && c.mat === m.material) return c.on;
  const on = m.parent.getChildMeshes(true).some((x) => x !== m && outlinedMat(x.material));
  partCache.set(m, { mat: m.material, on });
  return on;
};

/** a flat view (the edit mode's Scene view: its Lighting off, the Unlit draw mode): every toon material draws its own colour
 * (texture × colour), no light, shade, shadow or specular; off in the game. Changed through setToonFlat */
let flat = false;
/** the baked Light Probes (scene/lightmap.ts): an object's view of the sun and the sky where it stands; none: no probes */
let probes: ((m: AbstractMesh, out: [number, number]) => [number, number]) | null = null;
export function setToonProbes(scene: { materials: Material[] }, at: typeof probes) {
  if (!!at !== !!probes) { probes = at; for (const m of scene.materials) (m.pluginManager?.getPlugin("Toon") as ToonPlugin | null)?.refreshDefines(); }
  probes = at;
}
const probeOut: [number, number] = [1, 1];
/** Unity's Color Space (layout.render.colorSpace, Project Settings › Player): "Linear" lights the toon materials as a Linear
 * project does: the shadow, highlight and sun colours and the sky's ambient added in linear, the sum turned to Gamma once.
 * Gamma (every playable before this setting) adds the ambient after the Gamma, which a Linear game's colours do not
 * survive: its sunlit ground came out ~1.3× brighter and paler (a game trial's first stage). Changed through setToonLinear */
let linear = false;
export function setToonLinear(scene: { materials: Material[] }, on: boolean) {
  if (linear === on) return;
  linear = on;
  for (const m of scene.materials) (m.pluginManager?.getPlugin("Toon") as ToonPlugin | null | undefined)?.refreshDefines();
}
export function setToonFlat(scene: { materials: Material[] }, on: boolean) {
  if (flat === on) return;
  flat = on;
  for (const m of scene.materials) (m.pluginManager?.getPlugin("Toon") as ToonPlugin | null | undefined)?.refreshDefines();
}

export class ToonPlugin extends MaterialPluginBase {
  shadowColor = new Color3(0.3, 0.3, 0.3);
  highlightColor = new Color3(1, 1, 1);
  lightColor = new Color3(1, 1, 1);
  threshold = 0.75;
  smoothing = 0.4;
  /** 0 none, 1 stylized, 2 GGX */
  specMode = 0; specSize = 0.25; specSmoothness = 0.05; specRoughness = 0.5;
  /** a screen-space outline (screenoutline.ts): the material's pixels carry the mark in the colour target's alpha, which
   * the outline pass reads (an opaque toon material writes 1 there otherwise); set before the material is first used */
  outlineMark = false;
  /** opaque: may carry the mark for an outlined object it is part of (partOfOutlined), mesh by mesh */
  markable = false;
  /** outlined: the parts inside this UV box [u0, v0, u1, v1] get no line (screenoutline.ts reads them as "skip") */
  skipUv: [number, number, number, number] | null = null;
  /** the material's tone group (materials.json `tone`) and that group's look (layout.render.toon.tones, Materials.setTones):
   * x = saturation change (−1 grey … 0 as it is … + more vivid), y = lift toward white (0 … 1). The visual hierarchy of
   * the earlier hand-made builds (TONE: calm ground and decor, brighter interactive things), the same formula, so their
   * numbers carry over. (0, 0) leaves the colour as it is */
  toneGroup: string | null = null;
  tone = [0, 0];
  /** a Reflection Probe's Intensity on this material's copy for it (scene/reflprobe.ts; its amount is the reflection's level) */
  reflectIntensity = 1;

  constructor(material: Material) {
    super(material, "Toon", 200, { TOON: false, CUSTOMUSERLIGHTING: false, NDOTL: false, TOON_OUTLINE_MARK: false, TOON_OUTLINE_SKIP: false, TOON_TONE: false, TOON_LIGHTS: false, TOON_LIGHT_SHADOWS: false, TOON_FLAT: false, TOON_PROBE: false, TOON_LINEAR: false });
    this.registerForExtraEvents = true; // (hardBindForSubMesh, called for each mesh: Babylon calls it only on plugins that ask, before they are enabled)
    this._enable(true);
  }

  override getClassName() { return "ToonPlugin"; }

  // a material's copy (Material.clone: a fade's, an Unlock Pad's lock) carries its toon look: Babylon serializes the
  // plugin and makes it again by its class name (registered below), and only decorated fields travel by default
  // (2026-12-01, edit-check E101: a toon material's clone threw "reading 'ToonPlugin'" and stopped the Events)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  override serialize(): any {
    const o = super.serialize();
    Object.assign(o, { shadowColor: this.shadowColor.asArray(), highlightColor: this.highlightColor.asArray(), lightColor: this.lightColor.asArray(),
      threshold: this.threshold, smoothing: this.smoothing, specMode: this.specMode, specSize: this.specSize, specSmoothness: this.specSmoothness,
      specRoughness: this.specRoughness, outlineMark: this.outlineMark, markable: this.markable, skipUv: this.skipUv, toneGroup: this.toneGroup, tone: [...this.tone] });
    return o;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  override parse(src: any, scene: Parameters<MaterialPluginBase["parse"]>[1], rootUrl: string) {
    super.parse(src, scene, rootUrl);
    const col = (v: unknown, to: Color3) => { if (Array.isArray(v) && v.length >= 3) to.set(v[0], v[1], v[2]); };
    col(src.shadowColor, this.shadowColor); col(src.highlightColor, this.highlightColor); col(src.lightColor, this.lightColor);
    for (const k of ["threshold", "smoothing", "specMode", "specSize", "specSmoothness", "specRoughness"] as const) if (typeof src[k] === "number") this[k] = src[k];
    if (typeof src.outlineMark === "boolean") this.outlineMark = src.outlineMark;
    if (typeof src.markable === "boolean") this.markable = src.markable;
    if (Array.isArray(src.skipUv) && src.skipUv.length === 4) this.skipUv = [src.skipUv[0], src.skipUv[1], src.skipUv[2], src.skipUv[3]];
    if (src.toneGroup !== undefined) this.toneGroup = src.toneGroup;
    if (Array.isArray(src.tone)) this.tone = [Number(src.tone[0]) || 0, Number(src.tone[1]) || 0];
    this.markAllDefinesAsDirty();
  }

  override prepareDefines(defines: MaterialDefines) {
    defines["TOON"] = true;
    defines["CUSTOMUSERLIGHTING"] = true;
    defines["NDOTL"] = true;
    defines["TOON_OUTLINE_MARK"] = this.outlineMark || this.markable;
    defines["TOON_OUTLINE_SKIP"] = this.outlineMark && !!this.skipUv;
    // the tone's math only where a tone is set (Codex's audit of SK: every toon pixel paid for it at (0, 0))
    defines["TOON_TONE"] = this.toneCompiled = this.toneOn();
    // the Point / Spot lights' math only while the scene has one lit (scene/lights.ts)
    defines["TOON_LIGHTS"] = this.lightsCompiled = litCount() > 0;
    // a Spot's shadow maps read only while one casts (scene/lights.ts)
    defines["TOON_LIGHT_SHADOWS"] = this.shadowsCompiled = this.lightsCompiled && shadowCount() > 0;
    defines["TOON_FLAT"] = flat;
    defines["TOON_LINEAR"] = linear;
    // the Light Probes on a material without a lightmap, while the scene has baked ones (scene/lightmap.ts)
    defines["TOON_PROBE"] = this.probeCompiled = !!probes && !(this._material as Material & { lightmapTexture?: unknown }).lightmapTexture;
  }
  private probeCompiled = false;
  /** the shader made again (the flat view turned on or off) */
  refreshDefines() { this.markAllDefinesAsDirty(); }
  private lightsCompiled = false;
  private shadowsCompiled = false;
  private toneCompiled = false;
  private toneOn() { return this.tone[0] !== 0 || this.tone[1] !== 0; }

  override getUniforms() {
    return {
      ubo: [
        { name: "toonShadowColor", size: 3, type: "vec3" },
        { name: "toonHighlightColor", size: 3, type: "vec3" },
        { name: "toonLightColor", size: 3, type: "vec3" },
        { name: "toonRamp", size: 2, type: "vec2" },
        { name: "toonSpec", size: 4, type: "vec4" },
        { name: "toonTone", size: 2, type: "vec2" },
        { name: "toonReflect", size: 1, type: "float" },
        { name: "toonProbe", size: 2, type: "vec2" },
        { name: "toonOutlineId", size: 1, type: "float" },
        { name: "toonSkipUv", size: 4, type: "vec4" },
        ...ENV_UNIFORMS,
        ...LIGHT_UNIFORMS,
      ],
      fragment: `#ifdef TOON
uniform vec3 toonShadowColor; uniform vec3 toonHighlightColor; uniform vec3 toonLightColor; uniform vec2 toonRamp; uniform vec4 toonSpec; uniform vec2 toonTone; uniform float toonReflect; uniform vec2 toonProbe; uniform float toonOutlineId; uniform vec4 toonSkipUv;
${ENV_UNIFORM_DECL}
${LIGHT_DECL}
#endif`,
    };
  }

  override getSamplers(samplers: string[]) { samplers.push(...LIGHT_SAMPLERS); }

  override bindForSubMesh(ubo: UniformBuffer) {
    ubo.updateColor3("toonShadowColor", this.shadowColor);
    ubo.updateColor3("toonHighlightColor", this.highlightColor);
    ubo.updateColor3("toonLightColor", this.lightColor);
    ubo.updateFloat2("toonRamp", this.threshold, this.smoothing);
    ubo.updateFloat4("toonSpec", this.specMode, this.specSize, this.specSmoothness, this.specRoughness);
    // a tone turned on or off since the shader was made (a tone group set live): made again with or without it
    if (this.toneOn() !== this.toneCompiled) this.markAllDefinesAsDirty();
    ubo.updateFloat2("toonTone", this.tone[0], this.tone[1]);
    ubo.updateFloat("toonReflect", this.reflectIntensity);
    bindEnvironment(ubo);
  }
  // the Point and Spot lights per mesh, every draw (each object its own nearest and brightest, scene/lights.ts): Babylon
  // calls this one for each mesh, the one above only when the material changes
  override hardBindForSubMesh(ubo: UniformBuffer, _scene: Scene, _engine: AbstractEngine, subMesh: SubMesh) {
    // the screen outline's object number (outlineId): a character's own, so its line shows against what it stands on
    if (this.outlineMark || this.markable) {
      const m = subMesh.getMesh() as AbstractMesh;
      ubo.updateFloat("toonOutlineId", this.outlineMark || partOfOutlined(m) ? outlineId(m) / 32 : 1);
      if (this.skipUv) ubo.updateFloat4("toonSkipUv", this.skipUv[0], this.skipUv[1], this.skipUv[2], this.skipUv[3]);
    }
    // the Light Probes where this object stands (its bounds' centre)
    if (this.probeCompiled !== (!!probes && !(this._material as Material & { lightmapTexture?: unknown }).lightmapTexture)) this.markAllDefinesAsDirty();
    if (this.probeCompiled && probes) { const p = probes(subMesh.getMesh() as AbstractMesh, probeOut); ubo.updateFloat2("toonProbe", p[0], p[1]); }
    // a light turned on or the last one off (a Spot's shadow too) since the shader was made: made again with or without them
    const on = litCount() > 0;
    if (on !== this.lightsCompiled || (on && shadowCount() > 0) !== this.shadowsCompiled) this.markAllDefinesAsDirty();
    // no Point or Spot light lit, and a shader made without them: nothing to send for this mesh (the review of 2026-12-03:
    // every toon draw zero-filled the eight slots and sent the material's buffer again, the usual playable having none)
    if (!on && !this.lightsCompiled) return;
    bindLights(ubo, subMesh.getMesh() as never, subMesh.effect);
  }

  override getCustomCode(shaderType: string) {
    if (shaderType !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_BEFORE_FOG: `
#ifdef TOON
// TCP2 (built-in pipeline): indirect diffuse = ShadeSH9(normal) × albedo × _IndirectIntensity (1 on every material here)
// (the baked ambient occlusion on it: a lightmap's green, or the Light Probes' where the object stands, scene/lightmap.ts)
float toonOcc = 1.;
#ifdef LIGHTMAP
toonOcc = lightmapColor.g;
#endif
#ifdef TOON_PROBE
toonOcc = toonProbe.y;
#endif
#ifndef TOON_LINEAR
color.rgb += baseColor.rgb * diffuseColor * envAmbient(normalW) * toonOcc;
#endif
// (a Linear project: the ambient is in the sun's diffuse term below, added before the Gamma)
// the Point and Spot lights (scene/lights.ts), through this material's ramp and highlight
#ifdef TOON_LIGHTS
color.rgb += baseColor.rgb * diffuseColor * toonHighlightColor * toonLights(vPositionW, normalW, toonRamp);
#endif
// a Reflection Probe (scene/reflprobe.ts): the material mixed toward what the probe sees by its Reflections amount (the
// reflection's level), as a smooth surface's colour gives way to its reflection; not added on top as Babylon does (a bright
// scene washed the floor out to white)
#ifdef REFLECTION
{ float k = vReflectionInfos.x; vec3 r = reflectionColor.rgb;
  color.rgb = mix(color.rgb - r, r / max(k, 1e-4) * toonReflect, clamp(k, 0., 1.)); }
#endif
// the tone group (toneGroup above): saturation around the luminance, then a lift toward white; before the fog, so the
// fog's colour (scene/fog.ts) is not toned with the object; only where a tone is set (TOON_TONE)
#ifdef TOON_TONE
{ float toneLum = dot(color.rgb, vec3(0.299, 0.587, 0.114));
  color.rgb = mix(max(mix(vec3(toneLum), color.rgb, 1. + toonTone.x), 0.), vec3(1.), toonTone.y); }
#endif
#ifdef TOON_FLAT
color.rgb = baseColor.rgb * diffuseColor; // the flat view: its own colour only
#endif
#endif`,
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
#ifdef TOON_OUTLINE_MARK
if (toonOutlineId < 0.75) color.a = toonOutlineId;
#if defined(TOON_OUTLINE_SKIP) && defined(MAINUV1)
if (vMainUV1.x >= toonSkipUv.x && vMainUV1.y >= toonSkipUv.y && vMainUV1.x <= toonSkipUv.z && vMainUV1.y <= toonSkipUv.w) color.a = 0.625; // skip: no line on it or round it
#endif // the screen-space outline's mark (screenoutline.ts): written with the depth test, so a nearer object hides it (under 0.5: the object's number in 1/32 steps). 1: not marked, the alpha kept
#endif`,
      CUSTOM_FRAGMENT_DEFINITIONS: `
#ifdef TOON
${ENV_GLSL}
#endif
#ifdef TOON_LIGHTS
${LIGHT_GLSL}
#endif
vec3 computeCustomDiffuseLighting(lightingInfo info, vec3 diffuseBase, float shadow) {
  // the baked shadow (Unity's Shadowmask: the darker of the live and the baked one): the lightmap's red, or the Light Probes'
#ifdef LIGHTMAP
  shadow = min(shadow, texture2D(lightmapSampler, vLightmapUV).r);
#endif
#ifdef TOON_PROBE
  shadow = min(shadow, toonProbe.x);
#endif
  float s = max(toonRamp.y, 0.002);
  float ramp = smoothstep(toonRamp.x - s * 0.5, toonRamp.x + s * 0.5, info.ndl * 0.5 + 0.5) * shadow;
#ifdef TOON_LINEAR
  // Unity's Linear space: the colours made linear, the ramp and the sky's ambient added there, the sum back to Gamma;
  // Babylon then multiplies it by the albedo (texture × colour), which is the albedo's own Gamma times the sum's, as the
  // Linear frame buffer gives (the shadow colour 0.2 is 0.03 there, the ambient no longer lifts sunlit faces to white)
  float occ = 1.;
#ifdef LIGHTMAP
  occ = texture2D(lightmapSampler, vLightmapUV).g;
#endif
#ifdef TOON_PROBE
  occ = toonProbe.y;
#endif
  vec3 lit = mix(pow(toonShadowColor, vec3(2.2)), pow(toonHighlightColor * toonLightColor, vec3(2.2)), ramp);
  return envLinearToGamma(lit + envAmbientLinear(normalize(vNormalW)) * occ);
#else
  return mix(toonShadowColor, toonHighlightColor * toonLightColor, ramp);
#endif
}
#ifdef SPECULARTERM
vec3 computeCustomSpecularLighting(lightingInfo info, vec3 specularBase, float shadow) {
#ifdef LIGHTMAP
  shadow = min(shadow, texture2D(lightmapSampler, vLightmapUV).r);
#endif
#ifdef TOON_PROBE
  shadow = min(shadow, toonProbe.x);
#endif
  float nh = info.specular.r, spec = 0.;
  if (toonSpec.x > 1.5) {
    float r = toonSpec.w * toonSpec.w, a2 = r * r, d = (nh * a2 - nh) * nh + 1.;
    spec = sqrt(max(1e-4, 0.3183 * a2 / (d * d + 1e-4) * 3.14159 * 0.05)) * (1. - 0.28 * r * toonSpec.w);
  } else if (toonSpec.x > 0.5) {
    float ss = 1. - toonSpec.y;
    spec = smoothstep(0., toonSpec.z, (nh - ss) / (1. - ss));
  }
  return vec3(spec * info.ndl * shadow) * toonLightColor;
}
#endif`,
    };
  }
}

// Material.clone makes a plugin again by "BABYLON." + its class name
RegisterClass("BABYLON.ToonPlugin", ToonPlugin);
