// Kit. The Project panel's preview (editor/project.ts), Unity's preview under the Inspector: the selected asset, at the
// bottom of the Inspector's column (its height dragged at its top edge, folded to its header). A mesh turns in a small view of its own (drag to turn it, the wheel to zoom; its own engine and scene on
// its own canvas, so the edit mode's scene is untouched), with its vertices, triangles, size and material; a texture or
// UI image shown whole on a checkerboard with its pixels and file size; a sound plays; any other file gives its size.
// A material (the materials folder) turns on a sphere drawn with the game's own material (its toon or PBR shader, the
// scene's lights): a small render target of the edit mode's scene, on a layer and a camera of its own, the sphere far
// below the map and on only while it is drawn, read back a few times a second so the Material tab's changes show; drag
// to turn it. A prefab shows one instance of it: its meshes, and its FX objects' particles playing (a VFX prefab is only
// these; a one-shot again once its particles are gone), framed on where the particles go. Dev only, as the whole edit mode.
import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import "@babylonjs/core/Cameras/Inputs/arcRotateCameraPointersInput";
import "@babylonjs/core/Cameras/Inputs/arcRotateCameraMouseWheelInput";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Material } from "@babylonjs/core/Materials/material";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Asset } from "./assetdrag";
import { paintOf } from "./meshthumb";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Observer } from "@babylonjs/core/Misc/observable";
import { Particles, linkSubEmitters } from "../fx/particles";
import type { ParticleDef } from "../fx/particledef";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export const PREVIEW_CSS = `
.ed-pvdock { right: 0; width: var(--ed-right); bottom: 24px; height: var(--ed-pv); display: flex; flex-direction: column; border-top: 1px solid #3d464f; border-left: 1px solid #3d464f; box-sizing: border-box; z-index: 11; }
.ed-pvdock .pvh { flex: none; height: 24px; display: flex; align-items: center; gap: 6px; padding: 0 6px; border-bottom: 1px solid #3d464f; color: #c9d1d8; font-weight: 600; cursor: pointer; user-select: none; }
.ed-pvdock .pv { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.ed-pvdock.folded .pv { display: none; }
.ed-pv-split { position: fixed; z-index: 12; right: 0; width: var(--ed-right); height: 6px; bottom: calc(24px + var(--ed-pv) - 3px); cursor: row-resize; }
.ed-pv-split:hover, .ed-pv-split.drag { background: rgba(211, 154, 28, .35); }
.ed-pvdock .pv .stage { flex: 1; min-height: 0; position: relative; background: #12161a; }
.ed-pvdock .pv .stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; outline: none; touch-action: none; }
.ed-pvdock .pv .stage .img { position: absolute; inset: 6px; background: center/contain no-repeat, repeating-conic-gradient(#2a3036 0 25%, #20252a 0 50%) 0 0/12px 12px; image-rendering: auto; }
.ed-pvdock .pv .stage .none { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; color: #8a96a3; padding: 10px; }
.ed-pvdock .pv .stage audio { position: absolute; left: 8px; right: 8px; top: 50%; transform: translateY(-50%); width: calc(100% - 16px); }
.ed-pvdock .pv .info { flex: none; padding: 4px 8px; border-top: 1px solid #3d464f; font-size: 11px; color: #9aa5b0; line-height: 1.5; }
.ed-pvdock .pv .info b { color: #e8ecef; font-weight: 600; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;

const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`);
/** a file's size from the dev server (HEAD), or null */
async function sizeOf(url: string | undefined): Promise<number | null> {
  if (!url) return null;
  try { const r = await fetch(url, { method: "HEAD" }); const n = +(r.headers.get("content-length") ?? 0); return n || null; } catch { return null; }
}

/** the edit mode's scene and its materials, for a material's sphere; `info` its lines (kind, texture…) */
export interface MaterialSource { scene: Scene; material(name: string): Material | null; info?(name: string): string[] }
/** a prefab's preview (editor.ts gives it): the objects of one instance of it, each with its place inside the instance
 * (the instance's root at the origin) and the material the game draws it with */
export interface PrefabView {
  parts: { mesh: AbstractMesh; material: Material | null; matrix: Matrix }[];
  /** its FX objects: each Particle System where it sits in the instance; `texture` a particle texture's URL */
  fx?: { name: string; path?: string; def: ParticleDef; matrix: Matrix }[]; texture?(name: string): string | undefined;
  lines: string[];
}

/** the preview's background, and a prefab with particles' (Unity's preview grey) */
const BACK = new Color4(0.07, 0.086, 0.1, 1), FX_BACK = new Color4(0.28, 0.3, 0.32, 1);

/** a particle seen in the preview: where it was (world) and how big it was drawn */
type Seen = { p: Vector3; size: number };
/** a system's live particles, where they are in the world (a Local system's are in its emitter's frame) and their size */
function particlePoints(ps: Particles): Seen[] {
  const s = ps.sys, local = s.isLocal && s.emitter instanceof TransformNode ? s.emitter.getWorldMatrix() : null;
  return s.particles.map((q) => ({ p: local ? Vector3.TransformCoordinates(q.position, local) : q.position.clone(), size: q.size * Math.max(Math.abs(q.scale.x), Math.abs(q.scale.y)) }));
}

/** the layer only the material sphere and its camera share (the editor's helpers have 0x10000000) */
const PREVIEW_LAYER = 0x20000000, BALL_PX = 256;

export class AssetPreview {
  readonly el = el("div", "pv");
  private stage = el("div", "stage");
  private info = el("div", "info");
  private canvas: HTMLCanvasElement | null = null;
  private engine: Engine | null = null;
  private scene: Scene | null = null;
  private cam: ArcRotateCamera | null = null;
  private shown: Mesh | null = null;
  /** the prefab's particles playing in the preview, and what advances them each frame */
  private fx: { list: Particles[]; tick: Observer<Scene>; textures: Map<string, Texture> } | null = null;
  private token = 0;

  private ball: { rtt: RenderTargetTexture; cam: ArcRotateCamera; mesh: Mesh; box: HTMLElement; c2d: HTMLCanvasElement; timer: number; name: string; busy: boolean; img: ImageData } | null = null;

  /** `mesh`: the loaded mesh of a mesh asset (its family's library); `mats`: the scene a material's sphere is drawn in */
  constructor(private mesh: (family: string, name: string) => { mesh: Mesh; material: Material | null } | null, private mats?: MaterialSource, private describe?: (file: string) => string[], private prefab?: (name: string) => PrefabView | null) {
    this.el.append(this.stage, this.info);
    this.clear();
  }

  clear(text = "Select an asset to preview it") {
    this.token++;
    this.stopMesh();
    this.stage.replaceChildren(el("div", "none", text)); this.info.replaceChildren();
  }

  async show(a: Asset | null) {
    if (!a || a.kind === "folder") { this.clear(a ? `${a.name}/` : undefined); return; }
    const token = ++this.token, line = (t: string) => this.info.append(el("span", "", t), el("br"));
    this.info.replaceChildren(el("b", "", a.kind === "mesh" ? a.name : a.file.split("/").pop()!));
    if (a.kind === "mesh") { this.showMesh(a); return; }
    if (a.kind === "material") { this.showMaterial(a.name); return; }
    if (a.kind === "prefab") { this.showPrefab(a.name); return; }
    this.stopMesh();
    // an Animation window's file: what it holds (a controller's clips and its default, a clip's length and properties)
    if (a.kind === "anim" || a.kind === "controller") {
      const lines = this.describe?.(a.file) ?? [];
      const box = el("div", "none"); box.style.cssText = "text-align:left;padding:8px 10px;line-height:1.55;white-space:pre-wrap;overflow:auto;color:#c9d1d8";
      box.textContent = lines.join("\n"); this.stage.replaceChildren(box);
      line(a.kind === "controller" ? "Animator Controller · double-click: the object playing it, in the Animation window" : "Animation clip · double-click: open it in the Animation window");
      return;
    }
    if ((a.kind === "texture" || a.kind === "ui") && a.url) {
      const box = el("div", "img"); box.style.backgroundImage = `url("${a.url}"), repeating-conic-gradient(#2a3036 0 25%, #20252a 0 50%)`;
      this.stage.replaceChildren(box);
      const [im, n] = await Promise.all([new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = a.url!; }), sizeOf(a.url)]);
      if (token !== this.token) return;
      if (im) line(`${im.naturalWidth} × ${im.naturalHeight} px${a.kind === "texture" && Math.max(im.naturalWidth, im.naturalHeight) > 256 ? " (over 256: D-028)" : ""}`);
      if (n) line(`${kb(n)} · ${a.file.split(".").pop()!.toUpperCase()}`);
      return;
    }
    if (a.kind === "audio" && a.url) { const au = el("audio") as HTMLAudioElement; au.controls = true; au.src = a.url; this.stage.replaceChildren(au); }
    else this.stage.replaceChildren(el("div", "none", a.kind === "model" ? "a model: open it for its meshes" : a.file.split(".").pop()!.toUpperCase()));
    const n = await sizeOf(a.url);
    if (token !== this.token) return;
    if (n) line(kb(n));
  }

  // a mesh: its geometry copied into the preview's own scene (vertex colours too), its material's colour texture
  private showMesh(a: Asset) {
    const got = a.family ? this.mesh(a.family, a.name) : null, src = got?.mesh ?? null;
    if (!src || !src.getTotalVertices()) { this.stopMesh(); this.stage.replaceChildren(el("div", "none", "not loaded: its model's family is not in the start call")); return; }
    this.ensure3D();
    this.stopFx(); this.shown?.dispose(false, true);
    // the scene's material for it (a copy's: the glb's own is not what the game draws), else the glb's
    const from = got?.material ?? src.material;
    const m = (this.shown = this.copyMesh(src, from)); m.name = "pv-mesh";
    m.scaling.copyFrom(src.scaling); m.rotationQuaternion = src.rotationQuaternion?.clone() ?? null; if (!m.rotationQuaternion) m.rotation.copyFrom(src.rotation);
    // framed: centred, the camera's distance from its size
    m.computeWorldMatrix(true); m.refreshBoundingInfo();
    const bb = m.getBoundingInfo().boundingBox, size = bb.maximumWorld.subtract(bb.minimumWorld), r = Math.max(1e-3, size.length() / 2);
    this.cam!.setTarget(bb.centerWorld.clone()); this.cam!.radius = r * 2.6; this.cam!.lowerRadiusLimit = r * 0.5; this.cam!.upperRadiusLimit = r * 10;
    this.cam!.alpha = -Math.PI * 0.75; this.cam!.beta = Math.PI * 0.36;
    if (!this.engine!.activeRenderLoops.length) this.engine!.runRenderLoop(() => this.scene!.render());
    const f = (v: number) => (Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
    const line = (t: string) => this.info.append(el("span", "", t), el("br"));
    line(`${src.getTotalVertices().toLocaleString()} vertices · ${((src.getIndices()?.length ?? 0) / 3).toLocaleString()} triangles`);
    line(`${f(size.x)} × ${f(size.y)} × ${f(size.z)} units`);
    line(`${a.family}.glb${from ? ` · ${from.name}` : ""}${src.getVerticesData(VertexBuffer.ColorKind) ? " · vertex colours" : ""}`);
  }

  /** the preview's own engine, scene, camera and lights (the edit mode's scene is never touched), on its canvas */
  private ensure3D() {
    if (!this.canvas) {
      this.canvas = el("canvas") as HTMLCanvasElement;
      this.engine = new Engine(this.canvas, true, { preserveDrawingBuffer: false, adaptToDeviceRatio: true });
      const sc = (this.scene = new Scene(this.engine));
      sc.clearColor = BACK.clone();
      const cam = (this.cam = new ArcRotateCamera("pv", -Math.PI * 0.75, Math.PI * 0.36, 3, Vector3.Zero(), sc));
      cam.attachControl(this.canvas, true); cam.wheelPrecision = 40; cam.minZ = 0.01; cam.panningSensibility = 0;
      const sky = new HemisphericLight("pv-sky", new Vector3(0.2, 1, 0.1), sc); sky.intensity = 1.1; sky.groundColor = new Color3(0.45, 0.45, 0.5);
      const sun = new DirectionalLight("pv-sun", new Vector3(-0.5, -1, 0.6), sc); sun.intensity = 0.9;
      new ResizeObserver(() => this.engine?.resize()).observe(this.stage);
    }
    if (this.canvas.parentElement !== this.stage) this.stage.replaceChildren(this.canvas);
  }

  /** a mesh of the game's scene copied into the preview's own (its geometry, vertex colours and a flat stand-in of the
   * material the game draws it with): the preview never holds a node of the real scene */
  private copyMesh(src: AbstractMesh, from: Material | null): Mesh {
    const m = new Mesh("pv-part", this.scene!), vd = new VertexData();
    vd.positions = src.getVerticesData(VertexBuffer.PositionKind); vd.indices = src.getIndices();
    vd.normals = src.getVerticesData(VertexBuffer.NormalKind); vd.uvs = src.getVerticesData(VertexBuffer.UVKind);
    vd.colors = src.getVerticesData(VertexBuffer.ColorKind);
    if (!vd.normals && vd.positions && vd.indices) { const n: number[] = []; VertexData.ComputeNormals(vd.positions, vd.indices, n); vd.normals = n; }
    vd.applyToMesh(m);
    const mat = new StandardMaterial("pv-mat", this.scene!), paint = paintOf(from);
    mat.specularColor = new Color3(0.15, 0.15, 0.15); mat.backFaceCulling = false; // both sides: a plane seen from under, a mirrored copy
    const tex = paint.tex;
    if (tex?.url) { const t = new Texture(tex.url, this.scene!, undefined, tex.invertY); t.uScale = tex.uScale; t.vScale = tex.vScale; t.hasAlpha = tex.hasAlpha; mat.diffuseTexture = t; mat.useAlphaFromDiffuseTexture = tex.hasAlpha; }
    // the colour too, not only the texture: a material multiplies them (without it a tinted block came out white)
    if (paint.color) mat.diffuseColor = paint.color.clone();
    if (paint.emissive) mat.emissiveColor = paint.emissive.clone();
    m.material = mat;
    return m;
  }

  // a prefab (the Prefabs folder; Tyler: "tôi cần 1 cái nơi để preview cho prefab"): Unity's prefab preview — the whole
  // thing turning, the objects of one of its instances copied into the preview's own scene where they stand inside it
  private showPrefab(name: string) {
    const view = this.prefab?.(name) ?? null;
    const line = (t: string) => this.info.append(el("span", "", t), el("br"));
    const fxList = view?.fx ?? [];
    if (!view || (!view.parts.length && !fxList.length)) {
      this.stopMesh();
      this.stage.replaceChildren(el("div", "none", view ? "nothing to draw in it: its objects have no mesh and no Particle System" : "no instance of it in the scene: place one to see it"));
      for (const t of view?.lines ?? []) line(t);
      return;
    }
    this.ensure3D();
    this.stopFx();
    this.shown?.dispose(false, true);
    const root = (this.shown = new Mesh("pv-prefab", this.scene!));
    const pos = new Vector3(), scl = new Vector3(), rot = new Quaternion();
    let tris = 0;
    for (const p of view.parts) {
      const m = this.copyMesh(p.mesh, p.material ?? p.mesh.material);
      p.matrix.decompose(scl, rot, pos);
      m.position.copyFrom(pos); m.scaling.copyFrom(scl); m.rotationQuaternion = rot.clone();
      m.parent = root;
      tris += (p.mesh.getIndices()?.length ?? 0) / 3;
    }
    // its particles: each system at its place under the root, playing; a one-shot plays again a moment after its last
    // particle is gone, so the preview always shows it
    const nodes: TransformNode[] = [];
    if (fxList.length) {
      const sc = this.scene!, textures = new Map<string, Texture>();
      const tex = (n: string) => {
        let t = textures.get(n);
        if (!t) { const url = view.texture?.(n); t = url ? new Texture(url, sc, false, true, Texture.TRILINEAR_SAMPLINGMODE) : new Texture(null, sc); t.name = n; textures.set(n, t); }
        return t;
      };
      const list: Particles[] = [], byPath = new Map<string, { def: ParticleDef; ps: Particles }>();
      for (const [i, o] of fxList.entries()) {
        const node = new TransformNode(`pv-fx-${i}`, sc); o.matrix.decompose(scl, rot, pos);
        node.position.copyFrom(pos); node.scaling.copyFrom(scl); node.rotationQuaternion = rot.clone(); node.parent = root; nodes.push(node);
        try { const ps = new Particles(sc, `pv-fx:${o.name}`, o.def, tex, node); ps.restart(); list.push(ps); if (o.path) byPath.set(o.path, { def: o.def, ps }); } catch (e) { console.warn("[preview] particles of", o.name, e); }
      }
      // Sub Emitters as the game links them: a sub emitter emits only where its parent's particles are born, die, hit or
      // trigger, not on its own from where it stands
      linkSubEmitters(byPath);
      // what the checks read (edit-check E139): each system, whether it emits only as a sub emitter, its live particles
      (this.stage as HTMLElement & { pkFx?: unknown }).pkFx = () => list.map((ps) => ({ name: ps.sys.name, sub: ps.triggered, subs: ps.subs.length, alive: ps.alive }));
      // a VFX prefab has no mesh to frame on: where its particles go over its first 1.5 s (or its first play, when shorter)
      // is gathered, then framed once
      let idle = 0, clock = 0, fit: Seen[] | null = view.parts.length ? null : [];
      const done = () => { if (fit) { this.fitParticles(fit.length ? fit : nodes.map((n) => ({ p: n.getAbsolutePosition().clone(), size: 1 }))); fit = null; } };
      const tick = sc.onBeforeRenderObservable.add(() => {
        const dt = Math.min(0.05, sc.getEngine().getDeltaTime() / 1000); clock += dt;
        for (const ps of list) ps.update(dt);
        if (fit) {
          for (const ps of list) fit.push(...particlePoints(ps));
          if (clock > 1.5) done();
        }
        if (list.every((ps) => (ps.triggered || !ps.playing) && ps.alive === 0)) { done(); idle += dt; if (idle > 0.3) { idle = 0; for (const ps of list) ps.restart(); } } else idle = 0;
      });
      this.fx = { list, tick: tick!, textures };
      // on Unity's mid grey, as its particle previews are: a dark smoke or blood would not show on the near-black
      sc.clearColor = FX_BACK.clone();
    }
    // framed on everything in it (only the systems' places, until their particles are out)
    root.computeWorldMatrix(true);
    let { min, max } = root.getHierarchyBoundingVectors(true);
    if (!view.parts.length) {
      min = new Vector3(Infinity, Infinity, Infinity); max = min.negate();
      for (const n of nodes) { const p = n.getAbsolutePosition(); min.minimizeInPlace(p); max.maximizeInPlace(p); }
      min.subtractInPlace(new Vector3(1, 1, 1)); max.addInPlace(new Vector3(1, 1, 1));
    }
    const size = max.subtract(min);
    this.frame(min, max);
    this.cam!.alpha = -Math.PI * 0.75; this.cam!.beta = Math.PI * 0.36;
    if (!this.engine!.activeRenderLoops.length) this.engine!.runRenderLoop(() => this.scene!.render());
    const f = (v: number) => (Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
    for (const t of view.lines) line(t);
    if (view.parts.length) line(`${view.parts.length} mesh${view.parts.length === 1 ? "" : "es"} · ${tris.toLocaleString()} triangles · ${f(size.x)} × ${f(size.y)} × ${f(size.z)} units`);
    if (fxList.length) line(`${fxList.length} Particle System${fxList.length === 1 ? "" : "s"}, playing${fxList.some((o) => o.def.main.looping) ? "" : " (again when it ends)"}`);
    line("drag to turn it · the wheel to zoom");
  }
  /** the camera on a box: looking at its centre, far enough to see it whole */
  private frame(min: Vector3, max: Vector3) {
    const r = Math.max(1e-3, max.subtract(min).length() / 2);
    this.cam!.setTarget(min.add(max).scale(0.5)); this.cam!.radius = r * 2.6; this.cam!.lowerRadiusLimit = r * 0.5; this.cam!.upperRadiusLimit = r * 10;
  }
  /** framed on where the particles went, each counted by how much of the view it fills (its size squared): the body of
   * the effect, its big flashes and smoke, fills the view; a burst's small fast drops flying far are let go (seen when
   * zoomed out). The edge where 9 in 10 of that weight is inside, each particle with its half size */
  private fitParticles(seen: Seen[]) {
    let sw = 0; const c = new Vector3();
    for (const s of seen) { const w = Math.max(1e-4, s.size * s.size); c.addInPlace(s.p.scale(w)); sw += w; }
    c.scaleInPlace(1 / sw);
    const d = seen.map((s) => ({ d: Vector3.Distance(s.p, c) + s.size / 2, w: Math.max(1e-4, s.size * s.size) })).sort((a, b) => a.d - b.d);
    let acc = 0, r = d[d.length - 1].d;
    for (const x of d) { acc += x.w; if (acc >= sw * 0.9) { r = x.d; break; } }
    r = Math.max(0.3, r);
    this.cam!.setTarget(c); this.cam!.radius = r * 3.4; this.cam!.lowerRadiusLimit = r * 0.3; this.cam!.upperRadiusLimit = r * 15;
  }
  private stopFx() {
    if (!this.fx) return;
    delete (this.stage as HTMLElement & { pkFx?: unknown }).pkFx;
    this.scene?.onBeforeRenderObservable.remove(this.fx.tick);
    if (this.scene) this.scene.clearColor = BACK.clone();
    for (const ps of this.fx.list) ps.dispose();
    for (const t of this.fx.textures.values()) t.dispose();
    this.fx = null;
  }

  private stopMesh() { this.engine?.stopRenderLoop(); this.stopFx(); this.shown?.dispose(false, true); this.shown = null; if (this.ball) { clearInterval(this.ball.timer); this.ball.timer = 0; } }

  // a material: a sphere in it, drawn by the edit mode's own scene into a render target and copied onto a 2D canvas
  private showMaterial(name: string) {
    this.stopMesh();
    const src = this.mats, mat = src?.material(name);
    if (!src || !mat) { this.stage.replaceChildren(el("div", "none", src ? "not a material of materials.json" : "no scene to draw it in")); return; }
    if (!this.ball) {
      const sc = src.scene, at = new Vector3(0, -5000, 0);
      const mesh = CreateSphere("pv-ball", { diameter: 2, segments: 48 }, sc);
      mesh.position.copyFrom(at); mesh.layerMask = PREVIEW_LAYER; mesh.isPickable = false; mesh.doNotSerialize = true; mesh.setEnabled(false);
      const cam = new ArcRotateCamera("pv-ball-cam", -Math.PI * 0.62, Math.PI * 0.4, 5.2, at.clone(), sc);
      cam.layerMask = PREVIEW_LAYER; cam.fov = 0.5; cam.minZ = 0.1; cam.maxZ = 50; cam.doNotSerialize = true;
      const rtt = new RenderTargetTexture("pv-ball-rtt", BALL_PX, sc, false);
      rtt.activeCamera = cam; rtt.renderList = [mesh]; rtt.clearColor = new Color4(0.07, 0.086, 0.1, 1);
      // on only while drawn: no other camera (the Scene view sees every layer) ever finds it
      // (its own square projection: the camera's would take the edit view's shape, the main canvas's, and draw the ball as
      // an oval in the square target: Tyler, 2026-11-30, "bảng review bị stretch")
      const proj = new Matrix();
      rtt.onBeforeRenderObservable.add(() => {
        mesh.setEnabled(true); mesh.computeWorldMatrix(true);
        const e = sc.getEngine();
        Matrix.PerspectiveFovLHToRef(cam.fov, 1, cam.minZ, cam.maxZ, proj, true, e.isNDCHalfZRange, 0, e.useReverseDepthBuffer);
        sc.setTransformMatrix(cam.getViewMatrix(), proj);
      });
      rtt.onAfterRenderObservable.add(() => mesh.setEnabled(false));
      const box = el("div", "img"); box.style.cssText = "background:none;display:flex;align-items:center;justify-content:center;cursor:grab";
      const c2d = el("canvas") as HTMLCanvasElement; c2d.width = c2d.height = BALL_PX; c2d.style.cssText = "position:static;max-width:100%;max-height:100%;width:auto;height:auto;aspect-ratio:1";
      box.append(c2d);
      let drag: { x: number; y: number } | null = null;
      box.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY }; box.setPointerCapture(e.pointerId); box.style.cursor = "grabbing"; };
      box.onpointermove = (e) => { if (!drag) return; mesh.rotation.y -= (e.clientX - drag.x) * 0.012; mesh.rotation.x = Math.max(-1.2, Math.min(1.2, mesh.rotation.x - (e.clientY - drag.y) * 0.012)); drag = { x: e.clientX, y: e.clientY }; };
      box.onpointerup = () => { drag = null; box.style.cursor = "grab"; };
      this.ball = { rtt, cam, mesh, box, c2d, timer: 0, name, busy: false, img: new ImageData(BALL_PX, BALL_PX) };
    }
    const b = this.ball;
    b.name = name;
    if (b.box.parentElement !== this.stage) this.stage.replaceChildren(b.box);
    const draw = async () => {
      if (b.busy || !b.timer && b.timer !== -1) return;
      const m = src.material(b.name); if (!m) return;
      b.busy = true;
      try {
        b.mesh.material = m;
        b.rtt.render();
        const px = await b.rtt.readPixels();
        if (px) {
          // the render target's rows bottom first: flipped into the canvas's
          const from = new Uint8Array(px.buffer, px.byteOffset, px.byteLength), to = b.img.data, row = BALL_PX * 4;
          for (let y = 0; y < BALL_PX; y++) to.set(from.subarray((BALL_PX - 1 - y) * row, (BALL_PX - y) * row), y * row);
          b.c2d.getContext("2d")!.putImageData(b.img, 0, 0);
        }
      } finally { b.busy = false; }
    };
    b.timer = -1; void draw();
    b.timer = window.setInterval(() => void draw(), 200);
    for (const t of src.info?.(name) ?? []) this.info.append(el("span", "", t), el("br"));
  }
}
