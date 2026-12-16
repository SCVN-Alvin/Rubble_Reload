// Kit. A material's outline in screen space (`outline.screen`): an even line all round the silhouette, whatever the view
// angle (the hull's width follows its normals, so it reached past the crate's top-left edge and hardly past its right).
// Cheap by construction: the outlined materials mark their pixels in the colour target's alpha in the normal render
// (toon.ts, with the depth test, so a nearer object hides the mark: no mask render, no extra draw of the scene), and one
// full-screen pass draws the line where an unmarked pixel has a marked one within the width. Off (no pass at all) while
// no material asks for it. One colour and width for the screen: the pass sees the mark, not which material made it.
// Each character's mark carries its own number (toon.ts outlineId), so it is outlined where it meets another object too.
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Scene } from "@babylonjs/core/scene";
import type { Effect } from "@babylonjs/core/Materials/effect";
import "@babylonjs/core/Shaders/postprocess.vertex";
import type { Materials } from "./materials";

ShaderStore.ShadersStore["pkScreenOutlineFragmentShader"] = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 reach;
uniform vec3 lineColor;
// a pixel's object number: unmarked (alpha 1) is -1, a skipped part (0.5 … 0.97: whiskers, the UI drawn over the scene)
// -2, a marked one its number (toon.ts: alpha = number / 32)
float idOf(float a) { return a > 0.97 ? -1. : a > 0.5 ? -2. : floor(a * 32. + 0.5); }
float idAt(vec2 d) { return idOf(texture2D(textureSampler, vUV + d * reach).a); }
// the line falls on this pixel where a neighbour is marked with a higher number than this one's: round an outlined
// object on the unmarked ground (-1, as before), and round a character where it meets another object (the lower number's side)
float mark(vec2 d, float own) { return step(own + 0.5, idAt(d)); }
void main(void) {
  vec4 base = texture2D(textureSampler, vUV);
  float own = idOf(base.a);
  // 8 directions at the full width and 4 at half: a round line with no gap at a thin corner, 12 reads a pixel
  float a = max(max(max(mark(vec2(1., 0.), own), mark(vec2(-1., 0.), own)), max(mark(vec2(0., 1.), own), mark(vec2(0., -1.), own))),
            max(max(mark(vec2(.707, .707), own), mark(vec2(-.707, .707), own)), max(mark(vec2(.707, -.707), own), mark(vec2(-.707, -.707), own))));
  a = max(a, max(max(mark(vec2(.5, 0.), own), mark(vec2(-.5, 0.), own)), max(mark(vec2(0., .5), own), mark(vec2(0., -.5), own))));
  if (own < -1.5) a = 0.; // (a skipped part: no line drawn on it, and as a neighbour it raises none)
  gl_FragColor = vec4(mix(base.rgb, lineColor, a), 1.);
}`;

/** the alpha the UI layer leaves where it draws: in the skipped band (0.5 … 0.97) */
const UI_ALPHA = 0.94;

/** the width in device pixels: `width` 1 is 1.5 px on a 1280 px tall view, scaled with the view so a rotation keeps the look */
const PX_PER_WIDTH = 1.5 / 1280;

export class ScreenOutline {
  private cameras = new Set<Camera>();
  private passes = new Map<Camera, PostProcess>();
  private look: { width: number; color: number[] } | null = null;

  constructor(private materials: Materials) {}

  /** a camera that shows the game (the game camera; the edit mode's Scene view) */
  attach(camera: Camera) { this.cameras.add(camera); this.hook(camera.getScene()); this.update(); }

  /** the mark lives in the colour target's alpha, and a particle, a sprite or any blended mesh drawn after the opaque ones
   * adds to it (Babylon's blending adds the source alpha there): the mark under an effect changed, and the pass drew a
   * line round the effect's stars over an outlined counter (found 2026-12-11). While the pass is on, each rendering
   * group's particles and transparent meshes write colour only, the alpha left as the opaque draw marked it */
  private hooked = new Set<Scene>();
  private hook(scene: Scene) {
    if (this.hooked.has(scene)) return; this.hooked.add(scene);
    const engine = scene.getEngine() as unknown as { _gl?: WebGLRenderingContext | null; _colorWrite?: boolean };
    const gl = engine._gl;
    if (!gl) return;
    let masked = false;
    // (the engine applies its own colour write again mid-way, a cache reset among the effects' draws: so while masked,
    // every colour mask it sets keeps the alpha off)
    const raw = gl.colorMask.bind(gl);
    gl.colorMask = (r: boolean, g: boolean, b: boolean, a: boolean) => raw(r, g, b, masked ? false : a);
    const cw = () => engine._colorWrite !== false;
    // only the scene's own group (0): a later group (the UI layer's, drawn over everything) writes its alpha, so a bubble
    // over a cat clears the cat's mark under it and the cat's line is not drawn over the bubble (found 2026-12-11)
    let group = 0;
    const off = () => { if (!this.passes.size || masked || group !== 0) return; masked = true; raw(cw(), cw(), cw(), false); };
    const on = () => { if (!masked) return; masked = false; raw(cw(), cw(), cw(), cw()); };
    // and what it writes there is "skipped" (UI_ALPHA), not unmarked: an unmarked pixel beside a character takes the
    // character's line, so an emoji over a cat had the cat's line round its edge (found 2026-12-11). Its blended pixels
    // mix towards it (CONSTANT_ALPHA × their alpha + the old × (1 − their alpha)): a clear pixel (a text's box, round its
    // letters) leaves the mark under it as it was, a solid one is skipped; a UI image leaves out its nearly clear ones
    // (world.ts, an alpha test at 0.55), so over a character its edge lands in the skipped band too
    const st = (engine as unknown as { _alphaState?: { _blendFunctionParameters: (number | null)[]; _blendConstants: (number | null)[] } })._alphaState;
    const rawFunc = gl.blendFuncSeparate.bind(gl), rawColor = gl.blendColor.bind(gl);
    let ui = false;
    gl.blendFuncSeparate = (sr: number, dr: number, sa: number, da: number) => rawFunc(sr, dr, ui ? gl.CONSTANT_ALPHA : sa, ui ? gl.ONE_MINUS_SRC_ALPHA : da);
    gl.blendColor = (r: number, g: number, b: number, a: number) => rawColor(r, g, b, ui ? UI_ALPHA : a);
    const now = () => { const f = st?._blendFunctionParameters ?? [], c = st?._blendConstants ?? []; return { f: [f[0] ?? gl.ONE, f[1] ?? gl.ZERO, f[2] ?? gl.ONE, f[3] ?? gl.ZERO], c: [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0, c[3] ?? 0] }; };
    const uiOn = () => { if (ui || !this.passes.size) return; ui = true; const { f, c } = now(); gl.blendFuncSeparate(f[0], f[1], f[2], f[3]); gl.blendColor(c[0], c[1], c[2], c[3]); };
    const uiOff = () => { if (!ui) return; ui = false; const { f, c } = now(); rawFunc(f[0], f[1], f[2], f[3]); rawColor(c[0], c[1], c[2], c[3]); };
    scene.onBeforeParticlesRenderingObservable.add(off);
    scene.onBeforeRenderingGroupObservable.add((info) => {
      // (each group starts writing its alpha: its opaque meshes mark, a clear clears it)
      on(); uiOff(); group = info.renderingGroupId; if (group > 0) uiOn();
      const g = scene.renderingManager.getRenderingGroup(info.renderingGroupId) as { onBeforeTransparentRendering?: (() => void) & { pkOutline?: boolean } } | undefined;
      if (!g || g.onBeforeTransparentRendering?.pkOutline) return;
      const before = g.onBeforeTransparentRendering;
      const f = Object.assign(() => { before?.(); off(); }, { pkOutline: true });
      g.onBeforeTransparentRendering = f;
    });
    const back = () => { on(); uiOff(); };
    scene.onAfterRenderingGroupObservable.add(back);
    scene.onAfterRenderObservable.add(back);
    scene.onBeforeRenderObservable.add(back);
    scene.onBeforeCameraRenderObservable.add(back);
  }

  /** read the materials again (the edit mode changed one): the pass comes, goes, or takes the new colour and width */
  update() {
    this.look = this.materials.screenOutline();
    for (const cam of this.cameras) {
      const pp = this.passes.get(cam);
      if (this.look && !pp) this.passes.set(cam, this.pass(cam));
      else if (!this.look && pp) { pp.dispose(cam); this.passes.delete(cam); }
    }
  }

  /** draws with it (the budget's count): one full-screen pass per camera that has one */
  get active() { return this.passes.size > 0; }

  private pass(cam: Camera) {
    const pp = new PostProcess("pk:screenOutline", "pkScreenOutline", ["reach", "lineColor"], null, 1, cam);
    pp.onApplyObservable.add((e: Effect) => {
      const look = this.look ?? { width: 1, color: [0, 0, 0] };
      const px = Math.max(1, look.width * PX_PER_WIDTH * pp.height);
      e.setFloat2("reach", px / pp.width, px / pp.height);
      e.setFloat3("lineColor", look.color[0], look.color[1], look.color[2]);
    });
    return pp;
  }
}
