// Unity's Soft Particles (the URP particle shaders' Near / Far fade, a material setting): a billboard fades out as it
// nears what is behind it, so a cloud or a glow on the floor does not show the floor's straight cut (found 2026-12-13:
// a poof's clouds and glow cut flat where they met the floor). Babylon's particle shader has nothing like it: its
// fragment shader gets a few lines under PK_SOFT (only the systems that ask compile them), and the scene's depth
// (camera-space z, Babylon's depth renderer) is drawn only on the frames a soft system has particles alive.
// Where the kit differs from Unity: URP fades only when its Depth Texture is on (the pipeline asset or the camera);
// the kit draws the depth itself whenever a soft system plays. Billboards only (the Babylon-drawn kinds: View,
// Velocity, Stretched, Vertical); the kit's mesh and flat (World, Local, Horizontal) particles are drawn hard.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Effect } from "@babylonjs/core/Materials/effect";
import type { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import type { DepthRenderer } from "@babylonjs/core/Rendering/depthRenderer";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Constants } from "@babylonjs/core/Engines/constants";
import "@babylonjs/core/Shaders/particles.fragment"; // its source registered now, so it is changed before any particle shader is made
import "@babylonjs/core/Rendering/depthRendererSceneComponent";

const MARK = "#define CUSTOM_FRAGMENT_DEFINITIONS", AT = "#ifdef BLENDMULTIPLYMODE";
let patched: boolean | null = null;
/** Babylon's particle fragment shader with the fade (URP's: (scene z − Near − this z) / (Far − Near), clamped), the
 * alpha × it; z from the depth map (0: nothing drawn there, no fade) and from gl_FragCoord through the projection */
function patch() {
  if (patched !== null) return patched;
  const k = "particlesPixelShader", src = ShaderStore.ShadersStore[k];
  if (!src || !src.includes(MARK) || !src.includes(AT)) { console.warn("[fx] Soft Particles: Babylon's particle shader is not the one the kit knows: drawn hard"); return (patched = false); }
  ShaderStore.ShadersStore[k] = src
    .replace(MARK, `${MARK}\n#ifdef PK_SOFT\nuniform sampler2D pkDepth;uniform vec4 pkSoft;uniform vec4 pkProj;\n#endif`)
    .replace(AT, `#ifdef PK_SOFT\n{float pkS=texture2D(pkDepth,gl_FragCoord.xy*pkSoft.zw).r;if(pkS!=0.0){float pkN=gl_FragCoord.z*2.0-1.0;float pkT=abs((pkProj.y-pkN*pkProj.w)/(pkN*pkProj.z-pkProj.x));baseColor.a*=clamp((abs(pkS)-pkSoft.x-pkT)*pkSoft.y,0.0,1.0);}}\n#endif\n${AT}`);
  return (patched = true);
}

type Kept = { _depthRenderer?: Record<number, DepthRenderer> };
/** one a scene: the soft systems, the depth renderers made for them (a camera each) and the frame each last drew */
class SoftDepth {
  private readonly systems = new Set<ParticleSystem>();
  private readonly mine = new Map<number, DepthRenderer>();
  private readonly drawn = new Map<number, number>();
  private warm = 2; // the depth shaders made on the first frames (not on the frame a soft effect first plays: a hitch)
  constructor(private readonly scene: Scene) {
    scene.onBeforeRenderObservable.add(() => this.step());
    scene.getEngine().onResizeObservable.add(() => { const e = scene.getEngine(); for (const d of this.mine.values()) d.getDepthMap().resize({ width: e.getRenderWidth(true), height: e.getRenderHeight(true) }); });
  }
  add(s: ParticleSystem) { this.systems.add(s); }
  remove(s: ParticleSystem) { this.systems.delete(s); }
  private renderer(cam: Camera) {
    let d = this.mine.get(cam.uniqueId);
    if (!d) {
      const had = (this.scene as unknown as Kept)._depthRenderer?.[cam.uniqueId];
      // 32-bit float where the GPU draws it (half float, Babylon's default, banded the fade: steps of ≈ 1.5 cm at 15 m
      // against a 0.25 m fade, stripes along the floor; found 2026-12-13), else half float
      d = this.scene.enableDepthRenderer(cam, false, true, Constants.TEXTURE_NEAREST_SAMPLINGMODE, true);
      if (!had) d.enabled = false;
      d.getDepthMap().onAfterRenderObservable.add(() => this.drawn.set(cam.uniqueId, this.scene.getFrameId()));
      this.mine.set(cam.uniqueId, d);
    }
    return d;
  }
  /** the depth drawn this frame only while a soft system has particles (or for the first frames) */
  private step() {
    let live = this.warm > 0; if (this.warm > 0) this.warm--;
    if (!live) for (const s of this.systems) if (s.particles.length) { live = true; break; }
    const cams = this.scene.activeCameras?.length ? this.scene.activeCameras : this.scene.activeCamera ? [this.scene.activeCamera] : [];
    for (const d of this.mine.values()) d.enabled = false;
    if (live) for (const c of cams) this.renderer(c).enabled = true;
  }
  /** the fade's values for the system about to draw (its Near and Far): no depth drawn this frame for this camera, no fade */
  bind(effect: Effect, near: number, far: number, proj: Float32Array | number[]) {
    const cam = this.scene.activeCamera, e = this.scene.getEngine();
    if (!cam) return;
    const d = this.renderer(cam), fresh = this.drawn.get(cam.uniqueId) === this.scene.getFrameId();
    effect.setTexture("pkDepth", d.getDepthMap());
    effect.setFloat4("pkSoft", fresh ? near : -1e6, 1 / Math.max(1e-4, far - near), 1 / e.getRenderWidth(), 1 / e.getRenderHeight());
    effect.setFloat4("pkProj", proj[10], proj[14], proj[11], proj[15]);
  }
}
const depths = new WeakMap<Scene, SoftDepth>();

/** a Babylon-drawn particle system made soft (Unity's Near and Far, in units); undone by the returned call */
export function makeSoft(s: ParticleSystem, scene: Scene, near: number, far: number): () => void {
  if (!patch()) return () => {};
  let d = depths.get(scene); if (!d) depths.set(scene, (d = new SoftDepth(scene)));
  const sd = d, sys = s as unknown as {
    fillDefines(defines: string[], blendMode: number, ip?: boolean): void;
    fillUniformsAttributesAndSamplerNames(u: string[], a: string[], sm: string[]): void;
    defaultProjectionMatrix?: { m: Float32Array };
  };
  const defs = sys.fillDefines.bind(s), names = sys.fillUniformsAttributesAndSamplerNames.bind(s);
  sys.fillDefines = (defines, blendMode, ip) => { defs(defines, blendMode, ip); defines.push("#define PK_SOFT"); };
  sys.fillUniformsAttributesAndSamplerNames = (u, a, sm) => { names(u, a, sm); u.push("pkSoft", "pkProj"); sm.push("pkDepth"); };
  const o = s.onBeforeDrawParticlesObservable.add((effect) => { if (effect) sd.bind(effect, near, far, (sys.defaultProjectionMatrix ?? scene.getProjectionMatrix()).m as Float32Array); });
  sd.add(s);
  return () => { sd.remove(s); s.onBeforeDrawParticlesObservable.remove(o); };
}
