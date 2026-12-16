// Kit. Unity's Reflection Probe: a box in the scene whose objects reflect what the probe sees from its centre (a cubemap of
// the scene around it) instead of the sky: a shiny floor showing the walls, a car's paint the street. Type Baked draws the
// cubemap once as the scene starts (and again in the edit mode when the probe or its box changes); Realtime draws it every
// frame (six more views of the scene a frame: one or two at most on a phone). Box Projection makes the reflection line up
// with the box's walls (a room's floor). Its Culling Mask picks the layers it sees (as a Camera's).
// Who reflects it: the physically based materials (Standard, as Unity's Standard shader), and the toon materials whose
// Reflections value is above 0 (TCP2's Reflection Probes feature), each object by the probe whose box holds its centre (the
// smallest when boxes overlap; Unity's Importance and blending between two probes are not done).
// Not as Unity: no baked cubemap file (a playable ships none: it is drawn at the start, a few milliseconds); a copied object
// (an instance) reflects as the one it is copied from; an object never sees itself in its own probe.
import { ReflectionProbe as BabylonProbe } from "@babylonjs/core/Probes/reflectionProbe";
import { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Material } from "@babylonjs/core/Materials/material";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/core/Probes/reflectionProbe"; // (its scene component)
import type { ToonPlugin } from "./toon";

export interface ReflectionProbeDef {
  mode: "baked" | "realtime";
  /** each face's pixels (Unity's Resolution) */
  resolution: number;
  /** the box: its size and its centre's offset from the object (Unity's Box Size, Box Offset), in the object's axes */
  sizeX: number; sizeY: number; sizeZ: number; offsetX: number; offsetY: number; offsetZ: number;
  intensity: number; boxProjection: boolean; cullingMask: number; near: number; far: number;
  clear: "skybox" | "solid"; background: string;
}
export const REFLECTION_PROBE_DEFAULTS: ReflectionProbeDef = { mode: "baked", resolution: 128, sizeX: 10, sizeY: 10, sizeZ: 10, offsetX: 0, offsetY: 0, offsetZ: 0, intensity: 1, boxProjection: false, cullingMask: -1, near: 0.3, far: 1000, clear: "skybox", background: "#314d79" };

interface Live { path: string; probe: BabylonProbe; def: ReflectionProbeDef; key: string; age: number; min: Vector3; max: Vector3; centre: Vector3; wraps: Map<string, BaseTexture> }

export class ReflectionProbes {
  private live = new Map<string, Live>();
  /** each mesh's own material before a probe's copy took its place */
  private original = new WeakMap<AbstractMesh, Material>();
  /** the copy each mesh was given (a mesh whose material changed since, by a lightmap or the game, takes that one as its own) */
  private given = new WeakMap<AbstractMesh, Material>();
  /** a material's copy for a probe and an amount, by its key (the shared material it copies: made again when that changes) */
  private copies = new Map<string, { from: Material; m: Material; probe: string; amount: number; w: BaseTexture; toon?: ToonPlugin; lm: unknown }>();
  /** the meshes a probe's copy was given, by probe path (never drawn into that probe) */
  private users = new Map<string, Set<AbstractMesh>>();
  private wait = 0;
  /** the Reflection Probe components now and whether each is on */
  probes: () => { path: string; def: ReflectionProbeDef; on: boolean }[] = () => [];
  /** an object's Layer for a mesh (its Culling Mask) */
  layerOf: (mesh: AbstractMesh) => number = () => 0;
  /** how much a material reflects a probe: 0 none; its shared material by name */
  reflects: (name: string) => number = () => 0;
  shared: (name: string) => Material | null = () => null;
  /** the material copy for a probe (Materials.own) */
  copy: (name: string, key: string) => Material | null = () => null;

  constructor(private scene: Scene, private node: (p: string) => TransformNode | undefined) {}

  /** each frame before the scene is drawn (the meshes looked at again every quarter second) */
  update(dt: number) {
    const now = new Set<string>();
    for (const p of this.probes()) {
      if (!p.on) continue;
      const n = this.node(p.path); if (!n) continue;
      now.add(p.path);
      const d = { ...REFLECTION_PROBE_DEFAULTS, ...p.def };
      n.computeWorldMatrix(true);
      const s = n.absoluteScaling, at = n.getAbsolutePosition();
      const off = Vector3.TransformNormal(new Vector3(d.offsetX, d.offsetY, d.offsetZ), n.getWorldMatrix());
      const centre = at.add(off), half = new Vector3(Math.abs(d.sizeX * s.x), Math.abs(d.sizeY * s.y), Math.abs(d.sizeZ * s.z)).scale(0.5);
      const res = [32, 64, 128, 256, 512].includes(d.resolution) ? d.resolution : 128;
      const key = JSON.stringify([res, d.mode, d.cullingMask, d.near, d.far, d.clear, d.background, centre.asArray().map((v) => +v.toFixed(3))]);
      let l = this.live.get(p.path);
      if (l && l.probe.cubeTexture.getSize().width !== res) { this.drop(l); l = undefined; }
      if (!l) {
        const probe = new BabylonProbe(`probe:${p.path}`, res, this.scene, true);
        // drawn by the scene itself: Babylon draws a probe only for a material holding its own texture, and each copy holds a
        // texture of its own (its level) that shares the picture
        this.scene.customRenderTargets.push(probe.cubeTexture);
        l = { path: p.path, probe, def: d, key: "", age: 0, min: Vector3.Zero(), max: Vector3.Zero(), centre: Vector3.Zero(), wraps: new Map() };
        this.live.set(p.path, l);
      }
      const probe = l.probe, mask = d.cullingMask | 0, mine = () => this.users.get(p.path);
      probe.position.copyFrom(centre);
      probe.cubeTexture.activeCamera = null;
      probe.cubeTexture.clearColor = d.clear === "solid" ? colorOf(d.background) : this.scene.clearColor.clone();
      const rt = probe.cubeTexture;
      // (never what shows this probe: its users, and their instances, which draw with their source's material)
      rt.renderListPredicate = (m) => m.isEnabled() && (mask === -1 || ((mask >>> this.layerOf(m)) & 1) === 1) && !mine()?.has((m as AbstractMesh & { sourceMesh?: AbstractMesh }).sourceMesh ?? m) && !m.name.startsWith("edit:");
      // Baked: drawn once, again when it changed (its place, its settings); Realtime: every frame
      // (and again half a second and two seconds in: the first time, objects whose shaders were still compiling were missing)
      const was = l.age; l.age += dt;
      if (d.mode === "realtime") probe.refreshRate = 1;
      else if (l.key !== key || (was < 0.5 && l.age >= 0.5) || (was < 2 && l.age >= 2)) { probe.refreshRate = 0; rt.resetRefreshCounter(); }
      l.key = key; l.def = d; l.centre = centre; l.min = centre.subtract(half); l.max = centre.add(half);
      // the box for Box Projection on every copy's texture
      for (const w of l.wraps.values()) this.boxOf(w, l);
      for (const c of this.copies.values()) if (c.probe === p.path) this.tune(c, d);
    }
    for (const l of [...this.live.values()]) if (!now.has(l.path)) this.drop(l);
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.25;
    this.assign();
  }

  /** each mesh given the copy of its material for the probe whose box holds its centre, or its own back */
  private assign() {
    const list = [...this.live.values()];
    const seen = new Map<string, Set<AbstractMesh>>();
    for (const m of this.scene.meshes) {
      if (!(m instanceof Mesh) || m.name.startsWith("edit:") || !m.material && !this.original.has(m)) continue;
      let own = this.original.get(m) ?? m.material!;
      if (this.original.has(m) && m.material && m.material !== this.given.get(m)) { own = m.material; this.original.set(m, own); }
      // (a lightmap's copy, scene/lightmap.ts, reflects as the material it copies, and keeps its lightmap)
      const name = own.name.replace(/ \(lightmap\)$/, ""), amount = this.reflects(name);
      let best: Live | null = null;
      if (amount > 0 && list.length) {
        // where it is drawn: its own centre, or a shared mesh's copies' (its instances draw with its material, and the mesh
        // itself may stand anywhere): the box holding most of them, the smallest of those
        const at = m.instances.length ? m.instances.map((i) => i.getBoundingInfo().boundingSphere.centerWorld) : [m.getBoundingInfo().boundingSphere.centerWorld];
        let most = 0, vol = Infinity;
        for (const l of list) {
          const k = at.filter((c) => c.x >= l.min.x && c.y >= l.min.y && c.z >= l.min.z && c.x <= l.max.x && c.y <= l.max.y && c.z <= l.max.z).length;
          if (!k) continue;
          const v = (l.max.x - l.min.x) * (l.max.y - l.min.y) * (l.max.z - l.min.z);
          if (k > most || (k === most && v < vol)) { most = k; vol = v; best = l; }
        }
      }
      if (!best) { if (this.original.has(m)) { m.material = own; this.original.delete(m); } continue; }
      const mat = this.copyFor(name, best, amount, own);
      if (!mat) continue;
      if (!this.original.has(m)) this.original.set(m, own);
      if (m.material !== mat) m.material = mat;
      this.given.set(m, mat);
      (seen.get(best.path) ?? seen.set(best.path, new Set()).get(best.path)!).add(m);
    }
    this.users = seen;
  }

  private copyFor(name: string, l: Live, amount: number, own: Material): Material | null {
    const from = this.shared(name); if (!from) return null;
    const lm = (own as Material & { lightmapTexture?: unknown }).lightmapTexture ?? null;
    const k = `${own.name}|${l.path}|${amount}`;
    const got = this.copies.get(k);
    if (got && got.from === from && got.lm === lm) return got.m;
    got?.m.dispose(false, false);
    const m = this.copy(name, `${name} (probe ${l.path.split("/").pop()})`); if (!m) return null;
    const toon = (m as Material & { pluginManager?: { getPlugin(n: string): unknown } }).pluginManager?.getPlugin("Toon") as ToonPlugin | undefined;
    const wrapKey = m instanceof PBRMaterial ? "pbr" : `${toon ? "toon" : "std"}:${amount}`;
    let w = l.wraps.get(wrapKey);
    if (!w) {
      // the probe's cubemap as a texture of its own per amount (its level), the picture shared
      w = new BaseTexture(this.scene, l.probe.cubeTexture.getInternalTexture());
      w.coordinatesMode = Texture.CUBIC_MODE; w.name = `probe:${l.path}`;
      l.wraps.set(wrapKey, w);
    }
    // (the PBR's ambient light stays the sky's: the probe gives its reflections only)
    if (m instanceof PBRMaterial && this.scene.environmentTexture?.sphericalPolynomial) w.sphericalPolynomial = this.scene.environmentTexture.sphericalPolynomial;
    this.boxOf(w, l);
    if (m instanceof PBRMaterial || m instanceof StandardMaterial) m.reflectionTexture = w;
    if (lm && m instanceof StandardMaterial) m.lightmapTexture = lm as StandardMaterial["lightmapTexture"];
    const c = { from, m, probe: l.path, amount, w, toon, lm };
    this.tune(c, l.def);
    this.copies.set(k, c);
    return m;
  }
  /** its reflection's strength: a toon material mixes toward the reflection by its amount (the level) and takes the probe's
   *  Intensity on its own (toon.ts); the others add it, amount × Intensity */
  private tune(c: { m: Material; amount: number; w: BaseTexture; toon?: ToonPlugin }, d: ReflectionProbeDef) {
    if (c.toon) c.toon.reflectIntensity = d.intensity;
    c.w.level = c.m instanceof PBRMaterial ? d.intensity : c.toon ? c.amount : c.amount * d.intensity;
  }
  private boxOf(w: BaseTexture, l: Live) {
    const t = w as BaseTexture & { boundingBoxSize?: Vector3; boundingBoxPosition?: Vector3 };
    if (l.def.boxProjection) { t.boundingBoxSize = l.max.subtract(l.min); t.boundingBoxPosition = l.centre.clone(); }
    else { delete t.boundingBoxSize; delete t.boundingBoxPosition; }
  }

  private drop(l: Live) {
    for (const m of this.scene.meshes) { const o = this.original.get(m); if (o && this.users.get(l.path)?.has(m)) { m.material = o; this.original.delete(m); } }
    for (const [k, c] of [...this.copies]) if (c.probe === l.path) { c.m.dispose(false, false); this.copies.delete(k); }
    for (const w of l.wraps.values()) { (w as unknown as { _texture: unknown })._texture = null; w.dispose(); }
    const at = this.scene.customRenderTargets.indexOf(l.probe.cubeTexture); if (at >= 0) this.scene.customRenderTargets.splice(at, 1);
    l.probe.dispose();
    this.live.delete(l.path); this.users.delete(l.path);
  }
  /** the probes drawing now (the checks read them) */
  get drawing() { return [...this.live.values()].map((l) => ({ path: l.path, size: l.probe.cubeTexture.getSize().width, mode: l.def.mode, users: [...(this.users.get(l.path) ?? [])].map((m) => m.name) })); }
  dispose() { for (const l of [...this.live.values()]) this.drop(l); }
}

const colorOf = (css: string) => { const m = /^#([0-9a-f]{6})$/i.exec(css); const n = m ? parseInt(m[1], 16) : 0x314d79; return new Color4(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1); };
