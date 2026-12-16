// Rubble Reload's 3D look: the v0.6 glossy toy art (references/v06_build.html) in Babylon.js. Every object the game
// builds sits under one root node with scale z = -1. So all positions and rotations stay in v0.6's right-handed
// three.js coordinates, and the kit's left-handed scene shows them the same way as v0.6.
import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreatePolyhedron } from "@babylonjs/core/Meshes/Builders/polyhedronBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Engine } from "@babylonjs/core/Engines/engine";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { GoblinKind, ShotKey } from "./levels";

export const lin = (hex: number) => new Color3((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255).toLinearSpace();

/** v0.6's seeded random (mulberry32) */
export function mulberry(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** three.js Euler (order XYZ) as a quaternion */
export function quatXYZ(x: number, y: number, z: number): Quaternion {
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return new Quaternion(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3);
}
/** three.js Quaternion.setFromUnitVectors */
function fromUnitVectors(f: Vector3, t: Vector3): Quaternion {
  let r = Vector3.Dot(f, t) + 1, x: number, y: number, z: number;
  if (r < 1e-8) { r = 0; if (Math.abs(f.x) > Math.abs(f.z)) { x = -f.y; y = f.x; z = 0; } else { x = 0; y = -f.z; z = f.y; } }
  else { x = f.y * t.z - f.z * t.y; y = f.z * t.x - f.x * t.z; z = f.x * t.y - f.y * t.x; }
  return new Quaternion(x, y, z, r).normalize();
}

// ---- v0.6 palette
export const PC = { ground: 0x6c9b4e, wood: 0xcf6c22, stone: 0x93a0b4, gold: 0xffcc00, keg: 0xff1a1a, iron: 0x343944, ironBand: 0x596171, steel: 0x2a7cf2, steelRim: 0x6fb4ff,
  skin: 0x94d82a, skinDark: 0x5fae18, skinLight: 0xc8f25c, cloth: 0xc8231a, bone: 0xfff1d0, eye: 0xffe14d, trunk: 0x8b5527, tree: 0x3fb02a, hill: 0x45a82a, hill2: 0x2f9020, cliffSide: 0xd39a62, cliffTop: 0xf3c77a, rock: 0xc08a58 };
export const COL: Record<ShotKey, number> = { R: 0x8e2430, B: 0x3b82f6, Y: 0xfacc15, G: 0x5b616b };

interface StdOpts { map?: Texture; roughness?: number; clearcoat?: number; metalness?: number; emissive?: number; emissiveIntensity?: number; double?: boolean }

/** a v0.6 rounded box (RoundedBoxGeometry(1,1,1,3,.09)): each face a grid, pushed out from an inner box by the radius */
function roundedBox(scene: Scene, r: number, n: number): Mesh {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const faces: [Vector3, Vector3, Vector3][] = [ // normal, u axis, v axis
    [new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0)], [new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0)],
    [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1)], [new Vector3(0, -1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, 1)],
    [new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0)], [new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 1, 0)]];
  const k = 0.5 - r, cl = (v: number) => Math.max(-k, Math.min(k, v));
  for (const [N, U, V] of faces) {
    const base = pos.length / 3;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const a = i / n - 0.5, b = j / n - 0.5;
      const p = N.scale(0.5).add(U.scale(a)).add(V.scale(b));
      const inner = new Vector3(cl(p.x), cl(p.y), cl(p.z)), d = p.subtract(inner);
      const nn = d.length() > 1e-6 ? d.normalize() : N.clone();
      const q = inner.add(nn.scale(r));
      pos.push(q.x, q.y, q.z); nor.push(nn.x, nn.y, nn.z); uv.push(i / n, j / n);
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = base + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const m = new Mesh("roundedBox", scene), vd = new VertexData();
  vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.indices = idx; vd.applyToMesh(m);
  return m;
}
/** v0.6's RingGeometry(.7, 1, 40), flat in x/y */
function ringMesh(scene: Scene): Mesh {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], n = 40;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push(c * 0.7, s * 0.7, 0, c, s, 0); nor.push(0, 0, 1, 0, 0, 1); }
  for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const m = new Mesh("ring", scene), vd = new VertexData(); vd.positions = pos; vd.normals = nor; vd.indices = idx; vd.applyToMesh(m); return m;
}

export interface Fx { t: number; life: number; step(dt: number): void; kill(): void }

export class View {
  readonly root: TransformNode;
  private bases: Record<string, Mesh> = {};
  readonly M: Record<string, PBRMaterial> = {};
  readonly fx: Fx[] = [];
  readonly cannonG: TransformNode; readonly barrelPivot: TransformNode; readonly loaded: Mesh; readonly loadedM: PBRMaterial;
  private dots: Mesh[] = [];
  private trng = mulberry(7);
  private glowTex: DynamicTexture;
  private glowMats = new Map<number, StandardMaterial>(); private shardMats = new Map<number, PBRMaterial>(); private ringMats = new Map<number, StandardMaterial>();
  private smokeM: StandardMaterial;

  constructor(readonly scene: Scene, private shadows: ShadowGenerator) {
    this.root = new TransformNode("Rubble Reload", scene);
    this.root.scaling.z = -1; // v0.6's right-handed coordinates in the left-handed scene
    const hide = (m: Mesh) => { m.setEnabled(false); m.parent = this.root; return m; };
    this.bases = {
      sph: hide(CreateSphere("sph", { diameter: 2, segments: 10 }, scene)),
      cone: hide(CreateCylinder("cone", { height: 1, diameterTop: 0, diameterBottom: 2, tessellation: 10 }, scene)),
      cyl: hide(CreateCylinder("cyl", { height: 1, diameter: 2, tessellation: 12 }, scene)),
      cube: hide(CreateBox("cube", { size: 1 }, scene)),
      cloth: hide(CreateCylinder("cloth", { height: 0.17, diameterTop: 0.8, diameterBottom: 0.94, tessellation: 16, cap: Mesh.NO_CAP }, scene)),
      keg: hide(CreateLathe("keg", { shape: [[0, -0.5], [0.34, -0.5], [0.41, -0.3], [0.45, 0], [0.41, 0.3], [0.34, 0.5], [0, 0.5]].map((p) => new Vector3(p[0], p[1], 0)), tessellation: 24, sideOrientation: Mesh.DOUBLESIDE }, scene)),
      shackle: hide(CreateTube("shackle", { path: Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * Math.PI; return new Vector3(Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0); }), radius: 0.035, tessellation: 8 }, scene)),
      block: hide(roundedBox(scene, 0.09, 6)),
      shard: hide(CreateBox("shard", { size: 0.16 }, scene)),
      ring: hide(ringMesh(scene)),
      puff: hide(CreateSphere("puff", { diameter: 0.6, segments: 4 }, scene)),
      dot: hide(CreateSphere("dot", { diameter: 0.18, segments: 4 }, scene)),
      glow: hide(CreatePlane("glow", { size: 1 }, scene)),
    };
    // ---- painted canvas textures (v0.6 TX)
    const tex = (w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
      const t = new DynamicTexture("tx", { width: w, height: h }, scene, true);
      draw(t.getContext() as unknown as CanvasRenderingContext2D, w, h); t.update(true); t.anisotropicFilteringLevel = 4; return t;
    };
    const rgb = (n: number, f = 1) => { const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${c(n >> 16 & 255)},${c(n >> 8 & 255)},${c(n & 255)})`; };
    const trng = this.trng;
    const blob = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, col: string) => { g.fillStyle = col; g.beginPath(); const n = 11; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, k = 0.78 + trng() * 0.36; const px = x + Math.cos(a) * rx * k, py = y + Math.sin(a) * ry * k; if (i) g.lineTo(px, py); else g.moveTo(px, py); } g.closePath(); g.fill(); };
    const tline = (g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w: number, col: string) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    const frame = (g: CanvasRenderingContext2D, s: number, col: string, w: number) => { const h = w / 2; g.strokeStyle = col; g.lineWidth = w; g.strokeRect(h, h, s - w, s - w); };
    const shine = (g: CanvasRenderingContext2D, s: number) => { const gr = g.createLinearGradient(0, 0, s, s); gr.addColorStop(0, "rgba(255,255,255,.35)"); gr.addColorStop(0.5, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, s, s); };
    const tstar = (g: CanvasRenderingContext2D, cx: number, cy: number, R: number, r2: number, n: number, col: string) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r2 : R; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.closePath(); g.fill(); };
    const circ = (g: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
    const TX = {
      wood: tex(128, 128, (g, s) => { g.fillStyle = rgb(PC.wood); g.fillRect(0, 0, s, s); [s / 3, 2 * s / 3].forEach((y) => tline(g, 8, y, s - 8, y, 3, rgb(PC.wood, 0.8))); shine(g, s); frame(g, s, rgb(PC.wood, 0.82), 5); }),
      stone: tex(128, 128, (g, s) => { g.fillStyle = rgb(PC.stone); g.fillRect(0, 0, s, s); tline(g, 8, s / 2, s - 8, s / 2, 3, rgb(PC.stone, 0.85)); tline(g, s / 2, 8, s / 2, s / 2, 3, rgb(PC.stone, 0.85)); shine(g, s); frame(g, s, rgb(PC.stone, 0.82), 5); }),
      gold: tex(128, 128, (g, s) => { g.fillStyle = rgb(PC.gold); g.fillRect(0, 0, s, s); shine(g, s); circ(g, 64, 64, 36, rgb(PC.gold, 0.7)); circ(g, 64, 64, 28, "#fff0b8"); tstar(g, 64, 65, 20, 8, 5, rgb(PC.gold, 0.72)); frame(g, s, rgb(PC.gold, 0.62), 6); }),
      keg: tex(256, 128, (g, w, h) => {
        g.fillStyle = rgb(PC.keg); g.fillRect(0, 0, w, h); for (let x = 16; x < w; x += 32) tline(g, x, h * 0.2, x, h * 0.8, 2, rgb(PC.keg, 0.8));
        for (const y of [h * 0.25, h * 0.75]) { g.fillStyle = rgb(PC.keg, 0.42); g.fillRect(0, y - 7, w, 14); }
        for (const cx of [0, 128, 256]) { circ(g, cx, h * 0.5, 19, "#fff3d6"); g.fillStyle = rgb(PC.keg, 0.55); g.beginPath(); g.moveTo(cx, h * 0.5 - 14); g.quadraticCurveTo(cx + 13, h * 0.5 + 2, cx + 8, h * 0.5 + 10); g.quadraticCurveTo(cx, h * 0.5 + 16, cx - 8, h * 0.5 + 10); g.quadraticCurveTo(cx - 13, h * 0.5 + 2, cx, h * 0.5 - 14); g.fill(); }
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "rgba(255,255,255,.25)"); gr.addColorStop(0.5, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }),
      bunker: tex(128, 128, (g, s) => {
        g.fillStyle = rgb(PC.iron); g.fillRect(0, 0, s, s); for (const y of [20, 108]) for (const x of [20, 44, 84, 108]) circ(g, x, y, 6, "#c9ccd2");
        g.fillStyle = "#c9ccd2"; g.beginPath(); g.moveTo(64, 40); g.lineTo(88, 48); g.lineTo(86, 72); g.quadraticCurveTo(80, 88, 64, 96); g.quadraticCurveTo(48, 88, 42, 72); g.lineTo(40, 48); g.closePath(); g.fill();
        g.fillStyle = rgb(PC.iron, 1.5); g.fillRect(60, 48, 8, 40); shine(g, s); frame(g, s, rgb(PC.iron, 0.6), 6);
      }),
      vault: tex(128, 128, (g, s) => {
        g.fillStyle = rgb(PC.steel); g.fillRect(0, 0, s, s); g.strokeStyle = "#fff3d6"; g.lineWidth = 9; g.beginPath(); g.arc(64, 56, 16, Math.PI, 0); g.stroke();
        g.fillStyle = "#fff3d6"; g.fillRect(40, 56, 48, 36); circ(g, 64, 70, 6, rgb(PC.steel, 0.55)); g.fillStyle = rgb(PC.steel, 0.55); g.fillRect(61, 72, 6, 12); shine(g, s); frame(g, s, rgb(PC.steel, 1.35), 8);
      }),
      grass: tex(256, 256, (g, w, h) => { g.fillStyle = rgb(PC.ground); g.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) blob(g, trng() * w, trng() * h, 20 + trng() * 26, 14 + trng() * 18, rgb(PC.ground, i % 3 ? 1.05 : 0.94)); for (let i = 0; i < 60; i++) blob(g, trng() * w, trng() * h, 3, 6, rgb(PC.ground, 1.1)); }),
    };
    TX.grass.wrapU = TX.grass.wrapV = Texture.WRAP_ADDRESSMODE; TX.grass.uScale = TX.grass.vScale = 28;
    const std = (c: number, o: StdOpts = {}) => this.std(c, o);
    Object.assign(this.M, {
      skin: std(PC.skin), skinDark: std(PC.skinDark), skinLight: std(PC.skinLight), cloth: std(PC.cloth, { double: true }), bone: std(PC.bone), white: std(0xffffff), pupil: std(0x1d1a16), eye: std(PC.eye), club: std(PC.trunk),
      ironBand: std(PC.ironBand, { metalness: 0.5 }), steelRim: std(PC.steelRim, { metalness: 0.4 }), rivet: std(0xc9ccd2, { metalness: 0.5 }),
      wood: std(0xffffff, { map: TX.wood }), stone: std(0xffffff, { map: TX.stone, roughness: 0.5 }), plank: std(0xb8642a),
      gold: std(0xffffff, { map: TX.gold, emissive: PC.gold, emissiveIntensity: 0.4, metalness: 0.3, roughness: 0.25 }),
      keg: std(0xffffff, { map: TX.keg }), band: std(0x2b2b2b, { metalness: 0.5, roughness: 0.4 }),
      bunker: std(0xffffff, { map: TX.bunker, metalness: 0.4, roughness: 0.35 }), vault: std(0xffffff, { map: TX.vault, metalness: 0.3, roughness: 0.3 }),
      ground: std(0xffffff, { map: TX.grass, clearcoat: 0, roughness: 0.9 }), cliff: std(PC.cliffSide, { clearcoat: 0, roughness: 0.9 }), cliffTop: std(PC.cliffTop, { clearcoat: 0.1, roughness: 0.8 }),
    });
    // gold's map is multiplied by the emissive in three.js too (emissive adds to the lit colour)
    // ---- glow sprite texture
    this.glowTex = new DynamicTexture("glow", { width: 64, height: 64 }, scene, false);
    { const x = this.glowTex.getContext() as unknown as CanvasRenderingContext2D, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "#fff"); g.addColorStop(0.35, "rgba(255,255,255,.7)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); this.glowTex.hasAlpha = true; this.glowTex.update(); }
    this.smokeM = new StandardMaterial("smoke", scene); this.smokeM.diffuseColor = lin(0xfaf6ee); this.smokeM.specularColor = Color3.Black(); this.smokeM.alpha = 0.75;
    // ---- aim dots
    const dotM = new StandardMaterial("dot", scene); dotM.disableLighting = true; dotM.emissiveColor = new Color3(1, 1, 1); dotM.alpha = 0.85; dotM.fogEnabled = false;
    for (let i = 0; i < 34; i++) { const d = this.part("dot", dotM, this.root); d.setEnabled(false); this.dots.push(d); }
    // ---- cannon (v0.6: close to the camera and bigger)
    this.cannonG = new TransformNode("Cannon", scene); this.cannonG.parent = this.root;
    this.barrelPivot = new TransformNode("Barrel Pivot", scene); this.barrelPivot.parent = this.cannonG;
    const wheelM = std(PC.trunk, { clearcoat: 0.2 }), ironM = std(0x30343c, { metalness: 0.6, roughness: 0.3 });
    for (const sx of [-0.7, 0.7]) { const w = CreateCylinder("wheel", { height: 0.2, diameter: 1.1, tessellation: 20 }, scene); w.material = wheelM; w.parent = this.cannonG; w.rotationQuaternion = quatXYZ(0, 0, Math.PI / 2); w.position.set(sx, 0.55, 0); this.cast(w); }
    const base = roundedBox(scene, 0.08 / 1.1, 4); base.scaling.set(1.1, 0.45, 1.4); base.material = wheelM; base.parent = this.cannonG; base.position.y = 0.75; this.cast(base);
    const barrel = CreateCylinder("barrel", { height: 2.2, diameterTop: 0.68, diameterBottom: 0.8, tessellation: 24 }, scene); barrel.material = ironM; barrel.parent = this.barrelPivot; barrel.rotationQuaternion = quatXYZ(Math.PI / 2, 0, 0); barrel.position.z = -0.9; this.cast(barrel);
    const lip = CreateTorus("lip", { diameter: 0.72, thickness: 0.18, tessellation: 24 }, scene); lip.material = std(PC.ironBand, { metalness: 0.5 }); lip.parent = this.barrelPivot; lip.rotationQuaternion = quatXYZ(Math.PI / 2, 0, 0); lip.position.z = -2; this.cast(lip);
    const breech = CreateSphere("breech", { diameter: 0.88, segments: 10 }, scene); breech.material = ironM; breech.parent = this.barrelPivot; breech.position.z = 0.2; this.cast(breech);
    this.barrelPivot.position.y = 1.2;
    this.cannonG.position.set(0, 0, -0.2); this.cannonG.scaling.setAll(1.45); // v0.6 CZ, CS
    this.loadedM = std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 });
    this.loaded = CreateSphere("loaded", { diameter: 0.72, segments: 10 }, scene); this.loaded.material = this.loadedM; this.loaded.parent = this.barrelPivot; this.loaded.position.set(0, 0, -2.15);
  }

  /** v0.6's std(): a glossy clear-coat PBR material (roughness .32, clear coat .75 at roughness .12, environment .35) */
  std(c: number, o: StdOpts = {}): PBRMaterial {
    const p = new PBRMaterial("std", this.scene);
    p.albedoColor = lin(c); p.metallic = o.metalness ?? 0; p.roughness = o.roughness ?? 0.32;
    const cc = o.clearcoat ?? 0.75;
    if (cc > 0) { p.clearCoat.isEnabled = true; p.clearCoat.intensity = cc; p.clearCoat.roughness = 0.12; }
    p.environmentIntensity = 0.35;
    if (o.map) p.albedoTexture = o.map;
    if (o.emissive !== undefined) { p.emissiveColor = lin(o.emissive); p.emissiveIntensity = o.emissiveIntensity ?? 1; }
    if (o.double) { p.backFaceCulling = false; p.twoSidedLighting = true; }
    return p;
  }
  cast(m: Mesh) { this.shadows.addShadowCaster(m, false); m.receiveShadows = true; }
  /** a copy of a base shape (shared geometry) with its own material */
  part(base: string, mat: StandardMaterial | PBRMaterial, parent: TransformNode | null): Mesh {
    const m = this.bases[base].clone(base, parent ?? this.root, true)!; m.setEnabled(true); m.material = mat; return m;
  }

  /** the ground plane, the rocks along the cliff, the hills, trees and clouds (v0.6 scenery, same seed) */
  buildScenery() {
    const scene = this.scene, std = (c: number, o: StdOpts = {}) => this.std(c, o);
    const ground = CreateGround("Grass", { width: 260, height: 260 }, scene); ground.parent = this.root; ground.material = this.M.ground; ground.receiveShadows = true;
    const rk = std(PC.rock, { clearcoat: 0, roughness: 0.8 }), r = mulberry(11);
    const dode = CreatePolyhedron("rock", { type: 2, size: 1 }, scene); dode.convertToFlatShadedMesh(); dode.setEnabled(false); dode.parent = this.root;
    // (Babylon's dodecahedron has radius ≈ 1.26 at size 1; three's DodecahedronGeometry(1) has radius 1)
    for (let i = 0; i < 9; i++) {
      const m = dode.clone("rock", this.root, true)!; m.setEnabled(true); m.material = rk;
      m.position.set(-5.6 + i * 1.4 + r() * 0.4, 0.5 + r(), -10.5 + r() * 0.2);
      const sx = 0.5 + r() * 0.3, sy = 0.45 + r() * 0.3; m.scaling.set(sx / 1.26, sy / 1.26, 0.35 / 1.26);
      m.rotationQuaternion = quatXYZ(r() * 3, r() * 3, r() * 3); this.cast(m);
    }
    for (let i = 0; i < 7; i++) { const m = this.part("sph", std(i % 2 ? PC.hill : PC.hill2, { clearcoat: 0, roughness: 0.9 }), this.root); m.position.set(-70 + i * 24 + r() * 8, -4, -75 - r() * 20); m.scaling.set(22 + r() * 10, 14 + r() * 8, 12); }
    const trM = std(PC.tree, { clearcoat: 0.3 }), tkM = std(PC.trunk, { clearcoat: 0 });
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1, x = side * (8 + r() * 14), z = -30 + r() * 34, s = 0.9 + r() * 0.8;
      const tk = this.part("cyl", tkM, this.root); tk.position.set(x, 0.6 * s, z); tk.scaling.set(0.18 * s, 1.2 * s, 0.18 * s);
      const cr = this.part("sph", trM, this.root); cr.position.set(x, 1.7 * s, z); cr.scaling.set(0.9 * s, 1 * s, 0.9 * s); this.cast(tk); this.cast(cr);
    }
    const cl = std(0xffffff, { clearcoat: 0, emissive: 0xffffff, emissiveIntensity: 0.2 });
    for (let i = 0; i < 5; i++) { const x = -30 + i * 15 + r() * 6, y = 22 + r() * 8; for (let k = 0; k < 3; k++) { const m = this.part("sph", cl, this.root); m.position.set(x + k * 2.6 - 2.6, y + (k === 1 ? 1 : 0), -70); m.scaling.set(2.6, 1.6, 1.4); } }
  }

  // ---------- level objects
  /** a block mesh: wood, stone, gold, keg (v0.6 addBox meshes) */
  blockMesh(t: "w" | "s" | "g" | "k" | "plank", hx = 0.5, hy = 0.5, hz = 0.5): Mesh {
    let m: Mesh;
    if (t === "k") m = this.part("keg", this.M.keg, this.root);
    else if (t === "plank") { m = this.part("cube", this.M.plank, this.root); m.scaling.set(hx * 2, hy * 2, hz * 2); }
    else m = this.part("block", t === "s" ? this.M.stone : t === "g" ? this.M.gold : this.M.wood, this.root);
    this.cast(m); m.rotationQuaternion = new Quaternion(); return m;
  }
  /** v0.6 goblinMesh(): stand-in goblin from spheres, cones, cylinders and boxes */
  goblinMesh(kind: GoblinKind): TransformNode {
    const scene = this.scene, s = (kind === "small" ? 0.7 : kind === "chief" ? 1.28 : 0.95) * 0.82, small = kind === "small", chief = kind === "chief";
    const g = new TransformNode("goblin", scene), i = new TransformNode("inner", scene); g.parent = this.root; i.parent = g; i.scaling.setAll(s); i.position.y = -0.42;
    g.rotationQuaternion = new Quaternion();
    const m = this.M, up = new Vector3(0, 1, 0);
    const add = (geo: string, mat: PBRMaterial, p: number[], sc: number[], r: number[] = [0, 0, 0]) => { const o = this.part(geo, mat, i); o.position.set(p[0], p[1], p[2]); o.scaling.set(sc[0], sc[1], sc[2]); o.rotationQuaternion = quatXYZ(r[0], r[1], r[2]); this.shadows.addShadowCaster(o, false); return o; };
    add("sph", m.skinDark, [-0.17, 0.1, 0], [0.13, 0.12, 0.14]); add("sph", m.skinDark, [0.17, 0.1, 0], [0.13, 0.12, 0.14]);
    add("sph", m.skin, [0, 0.45, 0], chief ? [0.5, 0.4, 0.42] : [0.44, 0.38, 0.38]); add("sph", m.skinLight, [0, 0.4, chief ? 0.2 : 0.17], [0.28, 0.23, 0.22]);
    add("cloth", m.cloth, [0, 0.26, 0], chief ? [1.15, 1, 1.1] : [1, 1, 1]);
    add("sph", m.skin, [-0.45, 0.46, 0.06], [0.13, 0.18, 0.13], [0, 0, 0.35]); add("sph", m.skin, [0.45, 0.46, 0.06], [0.13, 0.18, 0.13], [0, 0, -0.35]);
    const hy = small ? 0.92 : 0.86, hr = small ? 0.37 : 0.31, fz = 0.04 + hr * 0.84;
    add("sph", m.skin, [0, hy, 0.04], [hr, hr * 0.92, hr * 0.9]);
    for (const d of [-1, 1]) { add("cone", m.skin, [d * (hr + 0.1), hy + 0.04, 0], [0.075, 0.26, 0.05], [0, 0, -d * 1.4]); if (!small) add("cone", m.bone, [d * hr * 0.55, hy + hr * 0.82, 0], [0.055, 0.15, 0.055], [0, 0, -d * 0.35]); add("cone", m.bone, [d * 0.1, hy - hr * 0.45, fz - 0.03], [0.03, 0.08, 0.03]); }
    if (kind === "mid") { add("sph", m.eye, [0, hy + 0.03, fz], [0.13, 0.13, 0.06]); add("sph", m.pupil, [0, hy + 0.02, fz + 0.05], [0.055, 0.06, 0.03]); add("cube", m.skinDark, [0, hy + 0.17, fz], [0.3, 0.06, 0.08]); }
    else { const e = small ? 0.1 : 0.07; for (const d of [-1, 1]) { add("sph", m.white, [d * 0.12, hy + 0.03, fz], [e, e, e * 0.55]); add("sph", m.pupil, [d * 0.12, hy + 0.02, fz + e * 0.45], [e * 0.5, e * 0.55, e * 0.3]); add("cube", m.skinDark, [d * 0.12, hy + e + 0.07, fz], [0.16, 0.045, 0.07], [0, 0, d * 0.35]); } }
    add("cyl", m.club, [0.55, 0.5, 0.12], chief ? [0.1, 0.95, 0.1] : [0.065, 0.75, 0.065], [0.15, 0, -0.2]);
    if (chief) {
      for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, y = 0.72 + (k % 2) * 0.2, dir = new Vector3(Math.cos(a), 0, Math.sin(a)); const o = add("cone", m.bone, [0.6 + dir.x * 0.11 + (y - 0.5) * 0.2, y, 0.12 + dir.z * 0.11], [0.035, 0.12, 0.035]); o.rotationQuaternion = fromUnitVectors(up, dir); }
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, dir = new Vector3(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize(); const o = add("cyl", m.club, [Math.cos(a) * hr * 0.55, hy + hr * 0.95, 0.04 + Math.sin(a) * hr * 0.55], [0.025, 0.3, 0.025]); o.rotationQuaternion = fromUnitVectors(up, dir); }
      for (let k = 0; k < 7; k++) { const t = -1.1 + k * 2.2 / 6; add("cube", m.bone, [Math.sin(t) * 0.34, hy - hr * 0.98, 0.04 + Math.cos(t) * 0.3], [0.06, 0.12, 0.04], [0, t, 0]); }
    }
    return g;
  }
  /** v0.6 bunker(): goblin inside an iron (tier 2) or steel (tier 3) shell; returns the group and the shell */
  bunkerMesh(x: number, y: number, z: number, tier: 2 | 3): { g: TransformNode; shell: TransformNode } {
    const g = new TransformNode("bunker", this.scene); g.parent = this.root; g.position.set(x, y, z);
    const gob = this.goblinMesh("mid"); gob.parent = g; gob.position.set(0, 0.35, 0);
    const shell = new TransformNode("shell", this.scene); shell.parent = g;
    const box = this.part("block", tier === 3 ? this.M.vault : this.M.bunker, shell); box.scaling.set(1.24, 1.2, 1.24); box.position.y = -0.15; this.cast(box);
    const part = (geo: string, mat: PBRMaterial, p: number[], sc: number[]) => { const o = this.part(geo, mat, shell); o.position.set(p[0], p[1], p[2]); o.scaling.set(sc[0], sc[1], sc[2]); this.shadows.addShadowCaster(o, false); return o; };
    const M = this.M;
    if (tier === 3) { part("cube", M.steelRim, [0, 0.4, 0], [1.36, 0.16, 1.36]); part("cube", M.steelRim, [0, -0.7, 0], [1.36, 0.16, 1.36]); part("cube", M.bone, [0, -0.2, 0.66], [0.32, 0.26, 0.09]); part("shackle", M.bone, [0, -0.07, 0.66], [1.15, 1.15, 1.15]); }
    else { for (const yy of [-0.5, 0.2]) part("cube", M.ironBand, [0, yy, 0], [1.32, 0.13, 1.32]); for (const xx of [-0.5, 0.5]) for (const yy of [-0.5, 0.2]) part("sph", M.rivet, [xx, yy, 0.67], [0.07, 0.07, 0.07]); part("sph", M.ironBand, [0, 0.98, 0.05], [0.25, 0.16, 0.25]); }
    return { g, shell };
  }
  projectile(c: ShotKey, r: number): Mesh {
    const m = CreateSphere("ball", { diameter: r * 2, segments: 10 }, this.scene); m.parent = this.root;
    m.material = this.std(COL[c], { emissive: COL[c], emissiveIntensity: c === "G" ? 0.1 : 0.5 }); this.shadows.addShadowCaster(m, false); m.rotationQuaternion = new Quaternion(); return m;
  }

  // ---------- VFX (v0.6)
  shard(p: Vector3, c: number) {
    let mat = this.shardMats.get(c); if (!mat) { mat = this.std(c); this.shardMats.set(c, mat); }
    const m = this.part("shard", mat, this.root); m.position.copyFrom(p); this.shadows.addShadowCaster(m, false);
    const v = new Vector3((Math.random() - 0.5) * 9, 3 + Math.random() * 7, (Math.random() - 0.5) * 9);
    const sg = this.shadows;
    this.fx.push({ t: 0, life: 1.1, kill() { sg.removeShadowCaster(m, false); m.dispose(); }, step(dt) {
      v.y -= 20 * dt; m.position.addInPlace(v.scale(dt)); if (m.position.y < 0.08) { m.position.y = 0.08; v.scaleInPlace(0.5); v.y = Math.abs(v.y) * 0.3; }
      m.rotation.x += dt * 8; m.rotation.y += dt * 6; m.scaling.setAll(Math.max(0.01, 1 - Math.max(0, (this.t - 0.7) / 0.4)));
    } });
  }
  glow(p: Vector3, c: number, size: number, life: number) {
    let mat = this.glowMats.get(c);
    if (!mat) { mat = new StandardMaterial("glow", this.scene); mat.disableLighting = true; mat.emissiveColor = lin(c).scale(2); mat.opacityTexture = this.glowTex; mat.alphaMode = Engine.ALPHA_ADD; mat.disableDepthWrite = true; mat.fogEnabled = false; mat.backFaceCulling = false; this.glowMats.set(c, mat); }
    const s = this.part("glow", mat, this.root); s.position.copyFrom(p); s.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.fx.push({ t: 0, life, kill() { s.dispose(); }, step() { const k = this.t / life; s.scaling.setAll(size * (0.4 + k)); s.visibility = 1 - k; } });
  }
  ring(p: Vector3, c: number, size: number) {
    let mat = this.ringMats.get(c);
    if (!mat) { mat = new StandardMaterial("ring", this.scene); mat.disableLighting = true; mat.emissiveColor = lin(c); mat.disableDepthWrite = true; mat.backFaceCulling = false; this.ringMats.set(c, mat); }
    const m = this.part("ring", mat, this.root); m.rotationQuaternion = quatXYZ(-Math.PI / 2, 0, 0); m.position.copyFrom(p);
    this.fx.push({ t: 0, life: 0.5, kill() { m.dispose(); }, step() { const k = this.t / 0.5; m.scaling.setAll(1 + k * size); m.visibility = 0.8 * (1 - k); } });
  }
  puff(p: Vector3, n: number) {
    for (let i = 0; i < n; i++) {
      const m = this.part("puff", this.smokeM, this.root); m.position.copyFrom(p);
      const v = new Vector3((Math.random() - 0.5) * 2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 2);
      this.fx.push({ t: 0, life: 0.9, kill() { m.dispose(); }, step(dt) { m.position.addInPlace(v.scale(dt)); const k = this.t / 0.9; m.scaling.setAll(1 + k * 2.5); m.visibility = 0.7 * (1 - k) / 0.75; } });
    }
  }
  stepFx(dt: number) { for (let i = this.fx.length - 1; i >= 0; i--) { const f = this.fx[i]; f.t += dt; f.step(dt); if (f.t >= f.life) { f.kill(); this.fx.splice(i, 1); } } }
  clearFx() { for (const f of this.fx) f.kill(); this.fx.length = 0; }
  /** the aim arc: the drawn ball's path (physics path plus the barrel-tip blend) */
  showArc(pts: Vector3[]) { let i = 0; for (; i < this.dots.length && i < pts.length; i++) { const d = this.dots[i]; d.position.copyFrom(pts[i]); d.setEnabled(true); d.scaling.setAll(1 - i / this.dots.length * 0.5); } for (; i < this.dots.length; i++) this.dots[i].setEnabled(false); }
  hideArc() { for (const d of this.dots) d.setEnabled(false); }
}
