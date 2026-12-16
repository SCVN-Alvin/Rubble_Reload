// Kit (VID, D-200, D-201). Render quality from assets/render.json: a video build's look (Hero: what Creative Studio records,
// live, so it must run smoothly on the team's Macs; Draft: a lighter look while building, by ?pkQuality=draft), and the
// single effects a playable turns on within its budget (VID §2b; the budget check measures them). Imported only where it can run: a video build, the dev server, or a playable whose render.json turns
// an effect on (build/vite.mjs sets __PK_QUALITY__), so a playable without effects carries none of this.
// S0's lessons, as rules: the post pipeline's image processing stays OFF (it washed out the kit's toon colours, and
// telling it the input is display colour did not help: D-200 Q2 → B); the look is changed by the grade, our own last pass,
// which is exactly no change when neutral; SSAO and motion blur share the prepass (a forced geometry buffer with motion
// blur gave block noise); motion blur stays light (0.6 smeared the ground on camera pans).
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import { SSAO2RenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline";
import { MotionBlurPostProcess } from "@babylonjs/core/PostProcesses/motionBlurPostProcess";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import { Effect } from "@babylonjs/core/Materials/effect";
import { DepthOfFieldEffectBlurLevel } from "@babylonjs/core/PostProcesses/depthOfFieldEffect";
import "@babylonjs/core/Rendering/prePassRendererSceneComponent";
import "@babylonjs/core/Rendering/geometryBufferRendererSceneComponent";
import "@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent";
import "@babylonjs/core/Engines/Extensions/engine.multiRender";

/** the grade: a change of the finished picture (1 / 0 = no change) */
export interface GradeSpec { exposure?: number; contrast?: number; saturation?: number; temperature?: number; tint?: number; vignette?: number; lift?: number }
export interface QualitySpec {
  /** render at this many times the screen's pixels, shown downsampled (2 = 4× the pixels; heavy: Creative Studio records live) */
  supersample?: number;
  shadowMap?: number;
  shadowQuality?: "low" | "medium" | "high";
  ssao?: false | { radius?: number; strength?: number; samples?: number };
  bloom?: false | { threshold?: number; weight?: number; kernel?: number };
  /** strength, 0 = off (the camera's own moves blur too: keep it light) */
  motionBlur?: number;
  msaa?: number;
  sharpen?: number;
  chromatic?: number;
  grain?: number;
  anisotropy?: number;
  grade?: GradeSpec | null;
  /** depth of field: the distance in focus (units) and how strong (f-stop, smaller is blurrier) */
  dof?: null | { focus: number; fStop?: number; focalLength?: number };
}
/** assets/render.json: `kind` "video" has draft and hero; a playable may have a "playable" profile (its shipped look) */
export interface RenderFile { kind?: "video" | "playable"; playable?: QualitySpec; draft?: QualitySpec; hero?: QualitySpec }
export type QualityName = "playable" | "draft" | "hero";

/** which profile this page runs: a video build's Hero (its look; ?pkQuality=draft for the lighter one); a playable's
 * own; the dev server may try any by ?pkQuality */
export function pickQuality(file: RenderFile | undefined, search: string, dev: boolean): { name: QualityName; spec: QualitySpec } | null {
  if (!file) return null;
  const asked = new URLSearchParams(search).get("pkQuality") as QualityName | null;
  if (file.kind === "video") { const name = asked === "draft" ? "draft" : "hero"; return file[name] ? { name, spec: file[name]! } : null; }
  if (dev && asked && file[asked]) return { name: asked, spec: file[asked]! };
  return file.playable ? { name: "playable", spec: file.playable } : null;
}

const GRADE_SHADER = "pkGradeFragmentShader";
Effect.ShadersStore[GRADE_SHADER] = `precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform float exposure, contrast, saturation, temperature, tint, vignette, lift;
void main(void) {
  vec4 c = texture2D(textureSampler, vUV);
  vec3 col = c.rgb * exposure;
  col = (col - 0.5) * contrast + 0.5;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, saturation);
  col += vec3(temperature, tint, -temperature) * 0.1 + lift;
  vec2 d = vUV - 0.5;
  col *= 1.0 - vignette * dot(d, d) * 2.0;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
}`;
/** neutral: no pass at all (a pass adds an 8-bit round trip) */
export const gradeIsNeutral = (g: GradeSpec | null | undefined) => !g || ((g.exposure ?? 1) === 1 && (g.contrast ?? 1) === 1 && (g.saturation ?? 1) === 1 && !g.temperature && !g.tint && !g.vignette && !g.lift);

export interface QualityTarget { scene: Scene; engine: AbstractEngine; camera: Camera; shadows: ShadowGenerator | null }
export interface AppliedQuality { name: QualityName; parts: string[]; dispose(): void }

export function applyQuality(t: QualityTarget, name: QualityName, q: QualitySpec): AppliedQuality {
  const { scene, engine, camera, shadows } = t;
  const parts: string[] = [], undo: (() => void)[] = [];
  if (q.supersample && q.supersample > 1) {
    const before = engine.getHardwareScalingLevel();
    engine.setHardwareScalingLevel(before / q.supersample); engine.resize();
    undo.push(() => { engine.setHardwareScalingLevel(before); engine.resize(); });
    parts.push(`supersample ${q.supersample}× (${engine.getRenderWidth()}×${engine.getRenderHeight()})`);
  }
  if (shadows && (q.shadowMap || q.shadowQuality)) {
    if (q.shadowMap) shadows.getShadowMap()?.resize(q.shadowMap);
    if (q.shadowQuality) shadows.filteringQuality = q.shadowQuality === "high" ? 0 : q.shadowQuality === "medium" ? 1 : 2; // ShadowGenerator.QUALITY_*
    parts.push(`shadows ${q.shadowMap ?? "same size"} ${q.shadowQuality ?? ""}`.trim());
  }
  if (q.anisotropy) for (const tex of scene.textures) tex.anisotropicFilteringLevel = q.anisotropy;
  if (q.ssao) {
    const ssao = new SSAO2RenderingPipeline("pkSSAO", scene, { ssaoRatio: 1, blurRatio: 1 }, [camera], false); // the prepass, shared with motion blur
    ssao.radius = q.ssao.radius ?? 1.2; ssao.totalStrength = q.ssao.strength ?? 1; ssao.base = 0.15; ssao.samples = q.ssao.samples ?? 16; ssao.maxZ = 250; ssao.expensiveBlur = true;
    undo.push(() => ssao.dispose()); parts.push("SSAO");
  }
  if (q.motionBlur && q.motionBlur > 0) {
    const mb = new MotionBlurPostProcess("pkMotionBlur", scene, 1, camera);
    mb.motionStrength = q.motionBlur; mb.motionBlurSamples = 24; mb.isObjectBased = true;
    undo.push(() => mb.dispose(camera)); parts.push(`motion blur ${q.motionBlur}`);
  }
  const wantsPipeline = (q.msaa ?? 0) > 1 || !!q.bloom || !!q.sharpen || !!q.chromatic || !!q.grain || !!q.dof;
  if (wantsPipeline) {
    const p = new DefaultRenderingPipeline("pkQuality", true, scene, [camera]);
    p.imageProcessingEnabled = false; // S0: it re-did the kit's colour and washed it out; the grade below changes the look
    p.samples = q.msaa ?? 1; p.fxaaEnabled = false;
    if (q.bloom) { p.bloomEnabled = true; p.bloomThreshold = q.bloom.threshold ?? 0.82; p.bloomWeight = q.bloom.weight ?? 0.28; p.bloomKernel = q.bloom.kernel ?? 96; p.bloomScale = 0.5; }
    if (q.sharpen) { p.sharpenEnabled = true; p.sharpen.edgeAmount = q.sharpen; }
    if (q.chromatic) { p.chromaticAberrationEnabled = true; p.chromaticAberration.aberrationAmount = q.chromatic; p.chromaticAberration.radialIntensity = 0.8; }
    if (q.grain) { p.grainEnabled = true; p.grain.intensity = q.grain; p.grain.animated = true; }
    if (q.dof) { p.depthOfFieldEnabled = true; p.depthOfFieldBlurLevel = DepthOfFieldEffectBlurLevel.Medium; p.depthOfField.focusDistance = q.dof.focus * 1000; p.depthOfField.fStop = q.dof.fStop ?? 1.6; p.depthOfField.focalLength = q.dof.focalLength ?? 120; }
    undo.push(() => p.dispose());
    parts.push(["post", q.msaa ? `MSAA ${q.msaa}` : "", q.bloom ? "bloom" : "", q.sharpen ? "sharpen" : "", q.chromatic ? "chromatic" : "", q.grain ? "grain" : "", q.dof ? "depth of field" : ""].filter(Boolean).join(" "));
  }
  if (!gradeIsNeutral(q.grade)) {
    const g = q.grade!;
    const pp = new PostProcess("pkGrade", "pkGrade", ["exposure", "contrast", "saturation", "temperature", "tint", "vignette", "lift"], null, 1, camera);
    pp.onApply = (e) => { e.setFloat("exposure", g.exposure ?? 1); e.setFloat("contrast", g.contrast ?? 1); e.setFloat("saturation", g.saturation ?? 1); e.setFloat("temperature", g.temperature ?? 0); e.setFloat("tint", g.tint ?? 0); e.setFloat("vignette", g.vignette ?? 0); e.setFloat("lift", g.lift ?? 0); };
    undo.push(() => pp.dispose(camera)); parts.push("grade");
  }
  console.log(`[quality] ${name}: ${parts.join("; ") || "as the game draws"}`);
  return { name, parts, dispose: () => { for (const u of undo.reverse()) u(); } };
}
