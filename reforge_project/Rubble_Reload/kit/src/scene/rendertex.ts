// Kit. Unity's Render Texture and a second Camera (a Camera component): a camera on an object draws what it sees, each
// frame, into a Render Texture (an asset: assets/textures/<name>.renderTexture, its size and Filter Mode), which a material
// shows (a TV screen, a mirror) and a Raw Image shows on the screen UI (a minimap, a character's portrait). A camera with
// no Target Texture draws onto the screen in its Viewport Rect (Unity's: shares of the screen from its bottom left), over
// the game's view and under its UI. Its Culling Mask picks the layers it draws (an object's Layer; Unity's Everything:
// all), its Clear Flags the background (Skybox: the game's own background colour; Solid Color: its Background).
// Both modes run it: the edit mode's Game view and Raw Images show it too (Unity's cameras draw in the editor).
// Not as Unity: every camera is drawn through a texture (one with no Target Texture its own, copied onto the screen), so
// the screen ones cost a copy; no Depth, no Depth Only / Don't Clear; merged and thin-instanced objects keep layer 0; an
// object showing a camera's own texture is not in that camera's picture (Unity shows it a frame late).
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

/** a Render Texture asset (Unity's: Size, Filter Mode) */
export interface RenderTextureDef { width: number; height: number; filter?: "point" | "bilinear" | "trilinear" }
export const RENDER_TEXTURE_DEFAULTS: RenderTextureDef = { width: 256, height: 256, filter: "bilinear" };
/** the sizes Unity's Size menu offers */
export const RENDER_TEXTURE_SIZES = [32, 64, 128, 256, 512, 1024];

/** Unity's Camera component (a second camera) */
export interface CameraDef {
  clear: "skybox" | "solid"; background: string; cullingMask: number;
  projection: "perspective" | "orthographic"; fov: number; size: number; near: number; far: number;
  /** Viewport Rect: x, y from the screen's bottom left, w, h; shares of the screen (a camera with no Target Texture) */
  vx: number; vy: number; vw: number; vh: number;
  /** a Render Texture's name; "": the screen */
  targetTexture: string;
}
export const CAMERA_DEFAULTS: CameraDef = { clear: "skybox", background: "#314d79", cullingMask: -1, projection: "perspective", fov: 60, size: 5, near: 0.3, far: 200, vx: 0, vy: 0, vw: 1, vh: 1, targetTexture: "" };

/** the project's .renderTexture files (path → text, the start call's `renderTextures`) by name */
export function readRenderTextures(files: Record<string, string> | undefined): Record<string, RenderTextureDef> {
  const out: Record<string, RenderTextureDef> = {};
  for (const [p, text] of Object.entries(files ?? {})) {
    const name = p.replace(/^.*\//, "").replace(/\.renderTexture$/, "");
    try { out[name] = { ...RENDER_TEXTURE_DEFAULTS, ...(JSON.parse(text) as Partial<RenderTextureDef>) }; } catch { out[name] = { ...RENDER_TEXTURE_DEFAULTS }; }
  }
  return out;
}

const SAMPLING = { point: Texture.NEAREST_SAMPLINGMODE, bilinear: Texture.BILINEAR_SAMPLINGMODE, trilinear: Texture.TRILINEAR_SAMPLINGMODE };
/** the editor's own layers (helpers, previews): never drawn by a camera */
const CONTENT_MASK = 0x0fffffff;
const colorOf = (css: string, a = 1) => { try { const c = Color3.FromHexString(/^#[0-9a-f]{6}$/i.test(css) ? css : "#314d79"); return new Color4(c.r, c.g, c.b, a); } catch { return new Color4(0.19, 0.3, 0.47, a); } };

interface Live { path: string; cam: FreeCamera; rt: RenderTargetTexture; own: boolean; def: CameraDef; screen?: HTMLCanvasElement; pending?: boolean }

export class RenderTextures {
  private rts = new Map<string, RenderTargetTexture>();
  private live = new Map<string, Live>();
  private reading = new Set<string>();
  private images = new Map<string, { w: number; h: number; data: Uint8Array; frame: number }>();
  private frame = 0;
  /** the Camera components now (the game's; the editor's own in the edit mode) and whether each is on */
  cameras: () => { path: string; def: CameraDef; on: boolean }[] = () => [];
  /** an object's Layer (0 … 31) for a mesh (its nearest placed object's) */
  layerOf: (mesh: AbstractMesh) => number = () => 0;
  /** where the screen is (CSS px: left, top, width, height) for the cameras with no Target Texture; null: not drawn now */
  screenRect: () => [number, number, number, number] | null = () => null;
  /** the game's own background (Unity's Skybox) */
  background: () => Color4 = () => this.scene.clearColor;

  /** each Render Texture's file (assets/textures/…/<name>.renderTexture) by name */
  readonly paths: Record<string, string> = {};
  readonly defs: Record<string, RenderTextureDef>;
  /** `files`: the project's .renderTexture files by path, as the start call's `renderTextures` */
  constructor(private scene: Scene, files: Record<string, string> | undefined, private node: (p: string) => TransformNode | undefined, private host: HTMLElement | null = null) {
    this.defs = readRenderTextures(files);
    for (const p of Object.keys(files ?? {})) this.paths[p.replace(/^.*\//, "").replace(/\.renderTexture$/, "")] = p.replace(/^(\.\.\/)+/, "");
  }
  /** the editor: a Render Texture made (its file written) */
  add(name: string, d: RenderTextureDef, path: string) { this.defs[name] = { ...RENDER_TEXTURE_DEFAULTS, ...d }; this.paths[name] = path; }
  /** the editor: one deleted (a material or a Raw Image naming it shows nothing; a Camera aiming at it draws to the screen) */
  remove(name: string) {
    for (const l of [...this.live.values()]) if (!l.own && l.def.targetTexture === name) this.drop(l);
    const rt = this.rts.get(name); if (rt) { const i = this.scene.customRenderTargets.indexOf(rt); if (i >= 0) this.scene.customRenderTargets.splice(i, 1); rt.dispose(); }
    this.rts.delete(name); this.images.delete(name); delete this.defs[name]; delete this.paths[name];
  }

  /** the project's Render Textures by name */
  names() { return Object.keys(this.defs).sort(); }
  has(name: string) { return !!this.defs[name]; }
  /** a Render Texture (made the first time it is asked for: a material or a Raw Image may ask before its camera is on) */
  get(name: string): RenderTargetTexture {
    let rt = this.rts.get(name);
    if (!rt) {
      const d = { ...RENDER_TEXTURE_DEFAULTS, ...this.defs[name] };
      rt = new RenderTargetTexture(`rt:${name}`, { width: d.width, height: d.height }, this.scene, false, true, undefined, false, SAMPLING[d.filter ?? "bilinear"]);
      rt.name = name; rt.wrapU = rt.wrapV = Texture.CLAMP_ADDRESSMODE;
      rt.clearColor = new Color4(0, 0, 0, 1);
      this.rts.set(name, rt);
    }
    return rt;
  }
  /** a Render Texture's Size or Filter Mode changed (the editor) */
  setDef(name: string, d: RenderTextureDef) {
    this.defs[name] = { ...RENDER_TEXTURE_DEFAULTS, ...d };
    const rt = this.rts.get(name); if (!rt) return;
    const s = rt.getSize(); if (s.width !== d.width || s.height !== d.height) rt.resize({ width: d.width, height: d.height });
    rt.updateSamplingMode(SAMPLING[d.filter ?? "bilinear"]);
  }

  /** each frame before the scene is drawn: the cameras placed and pointed at their textures */
  update() {
    this.frame++;
    const now = new Set<string>();
    for (const c of this.cameras()) {
      if (!c.on) continue;
      const n = this.node(c.path); if (!n) continue;
      now.add(c.path);
      const d = { ...CAMERA_DEFAULTS, ...c.def };
      let l = this.live.get(c.path);
      const target = d.targetTexture && this.has(d.targetTexture) ? d.targetTexture : "";
      // (its texture: the named Render Texture, else its own at its share of the screen)
      const sr = target ? null : this.screenRect();
      const ownW = Math.max(8, Math.round((sr?.[2] ?? 256) * Math.max(0.01, d.vw) * Math.min(2, devicePixelRatio || 1)));
      const ownH = Math.max(8, Math.round((sr?.[3] ?? 256) * Math.max(0.01, d.vh) * Math.min(2, devicePixelRatio || 1)));
      if (l && (target ? l.own || l.rt !== this.get(target) : !l.own)) { this.drop(l); l = undefined; }
      if (!l) {
        const cam = new FreeCamera(`camera:${c.path}`, Vector3.Zero(), this.scene, false);
        // (its up turned with it: Babylon keeps +Y up otherwise, and a camera looking straight down saw the map turned round)
        cam.inputs.clear(); cam.layerMask = CONTENT_MASK; cam.updateUpVectorFromRotation = true;
        const rt = target ? this.get(target) : new RenderTargetTexture(`camera:${c.path}`, { width: ownW, height: ownH }, this.scene, false, true);
        l = { path: c.path, cam, rt, own: !target, def: d };
        this.live.set(c.path, l);
      }
      l.def = d;
      if (l.own) { const s = l.rt.getSize(); if (s.width !== ownW || s.height !== ownH) l.rt.resize({ width: ownW, height: ownH }); }
      // placed as its object: Unity's camera looks along the object's blue Z axis
      n.computeWorldMatrix(true);
      const cam = l.cam, sz = l.rt.getSize(), aspect = sz.width / Math.max(1, sz.height);
      cam.position.copyFrom(n.getAbsolutePosition());
      (cam.rotationQuaternion ??= new Quaternion()).copyFrom(n.absoluteRotationQuaternion);
      cam.minZ = Math.max(0.01, d.near); cam.maxZ = Math.max(cam.minZ + 0.1, d.far);
      if (d.projection === "orthographic") {
        cam.mode = Camera.ORTHOGRAPHIC_CAMERA;
        const s = Math.max(0.01, d.size); cam.orthoTop = s; cam.orthoBottom = -s; cam.orthoLeft = -s * aspect; cam.orthoRight = s * aspect;
      } else { cam.mode = Camera.PERSPECTIVE_CAMERA; cam.fov = (Math.min(179, Math.max(1, d.fov)) * Math.PI) / 180; cam.fovMode = Camera.FOVMODE_VERTICAL_FIXED; }
      const rt = l.rt;
      rt.activeCamera = cam;
      rt.clearColor = d.clear === "solid" ? colorOf(d.background) : this.background().clone();
      const mask = d.cullingMask | 0;
      // (a mesh showing this very texture, a TV in the camera's own view, is left out of its picture: WebGL cannot read a
      // texture while drawing into it, and the whole frame failed; Unity shows it the frame before)
      rt.renderListPredicate = (m) => (mask === -1 || ((mask >>> this.layerOf(m)) & 1) === 1) && !shows(m, rt);
      rt.forceLayerMaskCheck = true; // (the editor's helpers: never in a camera's picture)
      rt.refreshRate = 1;
      if (!this.scene.customRenderTargets.includes(rt)) this.scene.customRenderTargets.push(rt);
    }
    for (const l of [...this.live.values()]) if (!now.has(l.path)) this.drop(l);
    // (a Render Texture no camera draws keeps its last picture, and costs nothing)
    const driven = new Set([...this.live.values()].map((l) => l.rt));
    for (const rt of this.rts.values()) if (!driven.has(rt)) { const i = this.scene.customRenderTargets.indexOf(rt); if (i >= 0) this.scene.customRenderTargets.splice(i, 1); }
  }

  private drop(l: Live) {
    const i = this.scene.customRenderTargets.indexOf(l.rt); if (i >= 0 && l.own) this.scene.customRenderTargets.splice(i, 1);
    if (l.own) l.rt.dispose();
    l.screen?.remove();
    l.cam.dispose();
    this.live.delete(l.path);
  }

  /** a Render Texture's last picture (rows bottom first, RGBA), for a Raw Image; read after the scene is drawn */
  picture(name: string): { w: number; h: number; data: Uint8Array } | null {
    if (!this.has(name)) return null;
    this.want(name, this.get(name));
    return this.images.get(name) ?? null;
  }
  private want(key: string, rt: RenderTargetTexture) {
    if (this.reading.has(key)) return;
    const got = this.images.get(key); if (got && got.frame === this.frame) return;
    this.reading.add(key);
    const s = rt.getSize();
    let p: Promise<ArrayBufferView> | null = null;
    try { p = rt.readPixels(0, 0, null, false); } catch { p = null; }
    if (!p) { this.reading.delete(key); return; }
    // (shown opaque: the toon materials leave alpha below 1 where they draw, and the picture showed the page through it)
    p.then((v) => { const data = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); for (let i = 3; i < data.length; i += 4) data[i] = 255; this.images.set(key, { w: s.width, h: s.height, data, frame: this.frame }); })
      .catch(() => {}).finally(() => this.reading.delete(key));
  }

  /** after the scene is drawn: the cameras with no Target Texture copied onto the screen in their Viewport Rect */
  afterRender() {
    const sr = this.screenRect();
    for (const l of this.live.values()) {
      if (!l.own) continue;
      if (!sr) { if (l.screen) l.screen.style.display = "none"; continue; }
      const key = `camera:${l.path}`;
      this.want(key, l.rt);
      const img = this.images.get(key);
      let c = l.screen;
      if (!c) {
        c = l.screen = document.createElement("canvas");
        c.dataset.camera = l.path;
        // (rows come bottom first: turned over by CSS; under the screen UI, over the game's view; no pointer)
        c.style.cssText = "position:fixed;pointer-events:none;z-index:5;transform:scaleY(-1)";
        (this.host ?? document.body).append(c);
      }
      const d = l.def, [L, T, W, H] = sr;
      Object.assign(c.style, { display: "", left: `${L + d.vx * W}px`, top: `${T + (1 - d.vy - d.vh) * H}px`, width: `${d.vw * W}px`, height: `${d.vh * H}px` });
      if (img) paint(c, img);
    }
  }

  /** a camera's picture now, drawn on a canvas (the editor's Camera Preview) */
  previewOf(path: string, c: HTMLCanvasElement): boolean {
    const l = this.live.get(path); if (!l) return false;
    const key = l.own ? `camera:${path}` : l.def.targetTexture;
    this.want(key, l.rt);
    const img = this.images.get(key); if (img) paint(c, img);
    return true;
  }
  /** the cameras drawing now (the checks read them) */
  get drawing() { return [...this.live.values()].map((l) => ({ path: l.path, target: l.own ? "" : l.def.targetTexture, size: [l.rt.getSize().width, l.rt.getSize().height] })); }

  dispose() { for (const l of [...this.live.values()]) this.drop(l); for (const rt of this.rts.values()) rt.dispose(); this.rts.clear(); }
}

/** whether a mesh's material samples this texture (its own or a sub-material's) */
function shows(m: AbstractMesh, rt: RenderTargetTexture): boolean {
  const mat = m.material as (AbstractMesh["material"] & { subMaterials?: { hasTexture?(t: unknown): boolean }[] }) | null;
  if (!mat) return false;
  if (mat.hasTexture?.(rt)) return true;
  return !!mat.subMaterials?.some((x) => x?.hasTexture?.(rt));
}

/** a picture (rows bottom first) put on a canvas of its size */
export function paint(c: HTMLCanvasElement, img: { w: number; h: number; data: Uint8Array }) {
  if (c.width !== img.w || c.height !== img.h) { c.width = img.w; c.height = img.h; }
  const g = c.getContext("2d"); if (!g) return;
  const n = img.w * img.h * 4; if (img.data.length < n) return;
  g.putImageData(new ImageData(new Uint8ClampedArray(img.data.buffer as ArrayBuffer, img.data.byteOffset, n), img.w, img.h), 0, 0);
}
