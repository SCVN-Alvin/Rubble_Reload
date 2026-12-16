// The scene's brightness as the When → Do list sets it (found 2026-12-11: an abandoned shop dark and grey at the start,
// lighter with each thing cleaned, as made once repaired). A last pass over the finished picture: every material, toon or
// not, the particles and the sky alike (a material's own exposure left the toon ones as they were). Under 1 the picture is
// darker and a little greyer, 1 is as made, and at 1 the pass is taken away (no cost once the place is bright).
// Unity: the lights' and the ambient's intensity (or a Volume's exposure) a script or a timeline changes.
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Scene } from "@babylonjs/core/scene";
import type { Observer } from "@babylonjs/core/Misc/observable";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import { Effect } from "@babylonjs/core/Materials/effect";
import "@babylonjs/core/Shaders/postprocess.vertex";

const SHADER = "pkBrightness";
Effect.ShadersStore[SHADER + "FragmentShader"] = `precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform float bright;
void main(void) {
  vec4 c = texture2D(textureSampler, vUV);
  float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  vec3 g = mix(c.rgb, vec3(l), clamp((1.0 - bright) * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(g * bright, 1.0);
}`;

/** the picture's brightness, eased to a value over seconds; 1 (as made) takes the pass away */
export class Brightness {
  private pass: PostProcess | null = null;
  private value = 1;
  private ease: Observer<Scene> | null = null;
  constructor(private scene: Scene, private camera: () => Camera) {}

  get now(): number { return this.value; }

  to(v: number, over: number): void {
    const target = Math.max(0, v), from = this.value;
    if (this.ease) { this.scene.onBeforeRenderObservable.remove(this.ease); this.ease = null; }
    if (over <= 0) { this.set(target); return; }
    let t = 0;
    this.ease = this.scene.onBeforeRenderObservable.add(() => {
      t = Math.min(1, t + this.scene.getEngine().getDeltaTime() / 1000 / over);
      const k = t * t * (3 - 2 * t);
      this.set(from + (target - from) * k);
      if (t >= 1 && this.ease) { this.scene.onBeforeRenderObservable.remove(this.ease); this.ease = null; }
    });
  }

  private set(v: number): void {
    this.value = v;
    if (Math.abs(v - 1) < 0.001) { this.value = 1; this.pass?.dispose(this.camera()); this.pass = null; return; }
    if (!this.pass) {
      this.pass = new PostProcess("pkBrightness", SHADER, ["bright"], null, 1, this.camera());
      this.pass.onApply = (e) => e.setFloat("bright", this.value);
    }
  }
}
