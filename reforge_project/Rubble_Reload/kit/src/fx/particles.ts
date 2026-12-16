// Kit. An FX object's Particle System (fx/particledef.ts, Unity's layout) played on Babylon's own ParticleSystem, in real
// seconds (updateSpeed 1/60 a 60 Hz frame × Simulation Speed). Babylon does the particles: lifetimes, speeds, gravity and
// force, the over-lifetime gradients (two-factor keys are Unity's two curves / two gradients), limit velocity and drag,
// angular speed, the texture sheet, billboards, blending and Local space. This class does what Babylon has no setting for:
// the system's clock (Duration, Looping, Start Delay, Play / Stop / Restart), Emission (Rate over Time and the Bursts,
// counted out through manualEmitCount, which turns Babylon's own rate off), Unity's Shapes (start points and directions
// through Babylon's start position / direction hooks, in the frame of an empty emitter mesh under the FX object: the
// shape's position and rotation), and two Unity rules Babylon does not follow, stamped on each particle before it is first
// drawn: the size is Start Size × Size over Lifetime (Babylon's size gradient is the size itself), and the colour stays the
// start colour without Color over Lifetime (Babylon fades it to colorDead). And the modules Babylon has no form of:
// Prewarm (one Duration played through at start, in steps), Noise (a smooth value-noise field moving each particle),
// Trails (fx/trails.ts, drawn just before the particles), Collision (planes or the ground, as Unity's, measured), Sub
// Emitters (the FX objects under it emit where its particles are born, hit something or die, with what they inherit:
// Effects links them), gravity stepped as Unity's (the velocity before the move), mesh particles (a thin instance of a scene mesh for each particle, the billboards not drawn) and flat particles
// (Horizontal Billboards, Render Alignment World or Local: a thin instance of a square each), both drawn with the
// Renderer's material as Unity draws them, and Unity's built-in Default-Particle texture.
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import "@babylonjs/core/Particles/particleSystemComponent";
import "@babylonjs/core/Shaders/particles.vertex";
import "@babylonjs/core/Shaders/particles.fragment";
import type { Particle } from "@babylonjs/core/Particles/particle";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Material } from "@babylonjs/core/Materials/material";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { Constants } from "@babylonjs/core/Engines/constants";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Observer } from "@babylonjs/core/Misc/observable";
import { colorKeys, colorRange, colorValueAt, lifeKeys, range, valueAt, type MinMax, type ParticleDef, type RGBA } from "./particledef";
import { ParticleTrails } from "./trails";
import { makeSoft } from "./softparticles";
import { onSortingLayers, sortQueue } from "../scene/sorting";

const G = 9.81, D2R = Math.PI / 180;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = (v: MinMax) => { const [a, b] = range(v); return rnd(a, b); };
const c4 = (c: RGBA) => new Color4(c[0], c[1], c[2], c[3]);
const mul = (a: RGBA, b: RGBA): RGBA => [a[0] * b[0], a[1] * b[1], a[2] * b[2], a[3] * b[3]];
/** smooth value noise in 0..1 (a hash on the unit lattice, eased between) */
const hash = (x: number, y: number, z: number) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
function vnoise(x: number, y: number, z: number) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), e = (t: number) => t * t * (3 - 2 * t);
  const fx = e(x - ix), fy = e(y - iy), fz = e(z - iz), l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(ix + dx, iy + dy, iz + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy), l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
}
/** a particle's own random 0..1 (its id hashed: the same each frame), `k` a second one */
const own = (id: number, k = 0) => { const h = Math.sin((id + 1) * 12.9898 + k * 78.233) * 43758.5453; return h - Math.floor(h); };
/** a particle the kit keeps a little of its own on: born (its id when stamped), its start sizes, its 3D turn, its colour */
type Kept = Particle & { pkParent?: number; pkIn?: boolean; pkBorn?: number; pkS?: [number, number, number]; pkZ?: number; pkRot?: [number, number]; pkC?: Color4; pkFrom?: From; pkTint?: Color4; pkPrev?: Vector3 };
/** what a sub emitter's particle takes from the parent's it starts from (Unity's Inherit), each when asked */
type From = { color?: Color4; size?: number; angle?: number; life?: number };
/** a sub emitter's start: a world point, and what it inherits */
type Start = { at: Vector3; from?: From; parent?: number };
/** a live particle as its sub emitters see it: where it is, its colour, size and rotation */
type Seen = { id: number; age: number; at: Vector3; color: Color4; size: number; angle: number; life: number };
/** a collider in the particles' space: its frame `m` (and inverse), its scale, its box (centre, half size) or sphere */
type Solid = { m: Matrix; inv: Matrix; s: Vector3; c: Vector3; h: Vector3 | null; radius: number };
/** a particle `rad` round at `p` overlaps the collider */
function insideSolid(s: Solid, p: Vector3, rad: number): boolean {
  if (!s.h) { const c = Vector3.TransformCoordinates(s.c, s.m), R = s.radius * Math.max(s.s.x, s.s.y, s.s.z) + rad; return Vector3.DistanceSquared(p, c) <= R * R; }
  const l = Vector3.TransformCoordinates(p, s.inv);
  return Math.abs(l.x - s.c.x) <= s.h.x + rad / s.s.x && Math.abs(l.y - s.c.y) <= s.h.y + rad / s.s.y && Math.abs(l.z - s.c.z) <= s.h.z + rad / s.s.z;
}
/** where a particle `rad` round going from `a` to `b` first meets a collider (a share of the way) and the face's normal
 * there; null when it misses it or starts inside it */
function hitSolid(s: Solid, a: Vector3, b: Vector3, rad: number): { f: number; n: Vector3 } | null {
  if (!s.h) {
    // a sphere: its centre and radius in the particles' space (the largest scale's)
    const c = Vector3.TransformCoordinates(s.c, s.m), R = s.radius * Math.max(s.s.x, s.s.y, s.s.z) + rad;
    const d = b.subtract(a), o = a.subtract(c), A = d.lengthSquared(), B = 2 * Vector3.Dot(o, d), C = o.lengthSquared() - R * R;
    if (C < 0 || A < 1e-12) return null;
    const disc = B * B - 4 * A * C; if (disc < 0) return null;
    const f = (-B - Math.sqrt(disc)) / (2 * A); if (f < 0 || f > 1) return null;
    return { f, n: a.add(d.scale(f)).subtractInPlace(c).normalize() };
  }
  // a box: the way in its own frame, against the box grown by the particle's radius (in that frame's units)
  const la = Vector3.TransformCoordinates(a, s.inv), lb = Vector3.TransformCoordinates(b, s.inv), d = lb.subtract(la);
  const lo = [s.c.x - s.h.x - rad / s.s.x, s.c.y - s.h.y - rad / s.s.y, s.c.z - s.h.z - rad / s.s.z], hi = [s.c.x + s.h.x + rad / s.s.x, s.c.y + s.h.y + rad / s.s.y, s.c.z + s.h.z + rad / s.s.z];
  const o = [la.x, la.y, la.z], dv = [d.x, d.y, d.z];
  if (o.every((v, i) => v > lo[i] && v < hi[i])) return null; // inside already
  // (a particle resting on a face starts on it: met at 0 there, not let through)
  let t0 = -Infinity, t1 = 1, axis = -1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dv[i]) < 1e-12) { if (o[i] < lo[i] || o[i] > hi[i]) return null; continue; }
    let u = (lo[i] - o[i]) / dv[i], w = (hi[i] - o[i]) / dv[i]; if (u > w) [u, w] = [w, u];
    if (u > t0) { t0 = u; axis = i; }
    t1 = Math.min(t1, w); if (t0 > t1) return null;
  }
  if (axis < 0 || t0 < -1e-6 || t0 > 1) return null;
  t0 = Math.max(0, t0);
  const ln = new Vector3(0, 0, 0); ln.set(axis === 0 ? -Math.sign(dv[0]) : 0, axis === 1 ? -Math.sign(dv[1]) : 0, axis === 2 ? -Math.sign(dv[2]) : 0);
  // the normal back in the particles' space (the inverse transpose: right under a scale that is not even)
  return { f: t0, n: Vector3.TransformNormal(ln, s.inv.transpose()).normalize() };
}
/** a Horizontal Billboard's square laid flat, facing up */
const LAY = Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI / 2);
/** Unity's built-in Default-Particle (made once a scene, 64 px): a round Gaussian dot, σ 0.36 of its radius, its colour
 * falling with its alpha (as Unity's: read from Unity 2022.3, 2026-10-30) */
const dots = new WeakMap<Scene, Texture>();
function defaultDot(scene: Scene): Texture {
  let t = dots.get(scene);
  if (!t) {
    const n = 64, px = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const r = Math.min(1, Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2));
      const v = Math.round(Math.max(0, (Math.exp((-r * r) / 0.26) - 0.021) / 0.979) * 255);
      px.set([v, v, v, v], (y * n + x) * 4);
    }
    t = RawTexture.CreateRGBATexture(px, n, n, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
    t.name = "Default-Particle"; t.hasAlpha = true; dots.set(scene, t);
  }
  return t;
}
/** plain white, for a material whose texture is missing (Unity draws it so; made once a scene) */
const whites = new WeakMap<Scene, Texture>();
function white(scene: Scene): Texture {
  let t = whites.get(scene);
  if (!t) { t = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene, false); t.name = "Default-White"; whites.set(scene, t); }
  return t;
}
/** Texture Sheet Animation on thin-instanced copies: each copy's cell (its uv × xy + zw) */
class CellPlugin extends MaterialPluginBase {
  constructor(material: Material) { super(material, "PkCell", 200, { PKCELL: false }); this._enable(true); }
  override getClassName() { return "PkCellPlugin"; }
  override prepareDefines(defines: Record<string, unknown>) { defines["PKCELL"] = true; }
  override getAttributes(attributes: string[]) { attributes.push("pkCell"); }
  override getCustomCode(shaderType: string) {
    return shaderType === "vertex" ? { CUSTOM_VERTEX_DEFINITIONS: "#ifdef PKCELL\nattribute vec4 pkCell;\n#endif", CUSTOM_VERTEX_UPDATE_POSITION: "#if defined(PKCELL) && defined(UV1)\nuvUpdated = uvUpdated * pkCell.xy + pkCell.zw;\n#endif" } : null;
  }
}
/** the Renderer's material on mesh and flat particles: its texture × each copy's colour, unlit, both sides, blended as the
 * billboards are, no depth written (Unity's particle shaders). `gltf`: the mesh's UVs start at the top (a glb's) */
function rendererMaterial(scene: Scene, name: string, tex: Texture | null, rd: ParticleDef["renderer"], gltf: boolean, sheet: boolean) {
  const m = new StandardMaterial(`fx:mat:${name}`, scene), blend = rd.blend;
  if (rd.lit) {
    // a lit one (Unity's Standard): the scene's lights on the texture × the copy's colour; opaque as Unity's Opaque mode
    m.diffuseColor = Color3.White(); m.specularColor = new Color3(0.2, 0.2, 0.2); m.emissiveColor = Color3.Black();
    if (tex) { const t = gltf && !/^Default-/.test(tex.name) ? tex.clone() : tex; if (t !== tex) t.vScale = -1; m.diffuseTexture = t; }
    if (rd.opaque) { if (sheet) new CellPlugin(m); return m; }
    m.disableDepthWrite = true;
  } else {
    // unlit: Babylon then keeps the emissive part only, times the texture and the copy's colour
    m.disableLighting = true; m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black(); m.emissiveColor = Color3.White(); m.ambientColor = Color3.Black();
    m.backFaceCulling = false; m.disableDepthWrite = true;
  }
  if (tex) { const t = (m.diffuseTexture as Texture | null) ?? (gltf && !/^Default-/.test(tex.name) ? tex.clone() : tex); if (t !== tex) t.vScale = -1; t.hasAlpha = true; m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; }
  m.transparencyMode = Material.MATERIAL_ALPHABLEND;
  m.alphaMode = blend === "additive" ? Constants.ALPHA_ADD : blend === "multiply" ? Constants.ALPHA_MULTIPLY : Constants.ALPHA_COMBINE;
  if (sheet) new CellPlugin(m);
  return m;
}
function randomUnit(up = false) { const z = up ? Math.random() : rnd(-1, 1), a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - z * z); return new Vector3(r * Math.cos(a), z, r * Math.sin(a)); }

/** one start point and direction of Unity's shape, in the shape's own frame (Y its axis) */
function sample(sh: ParticleDef["shape"]): { p: Vector3; d: Vector3 } {
  const r = sh.radius, th = Math.min(1, Math.max(0, sh.radiusThickness ?? 1));
  /** a random u^n between (1 - thickness)^n and 1: its root is a radius share spread evenly over the shell's area / volume */
  const shell = (n: number) => { const lo = (1 - th) ** n; return lo + (1 - lo) * Math.random(); };
  let p: Vector3, d: Vector3;
  switch (sh.type) {
    case "sphere": case "hemisphere": {
      // Radius Thickness: from the shell (1 - thickness … 1 of the radius), even in volume
      p = randomUnit(sh.type === "hemisphere").scaleInPlace(Math.cbrt(shell(3)) * r);
      d = p.lengthSquared() > 1e-8 ? p.normalizeToNew() : randomUnit(sh.type === "hemisphere"); // outward from the centre
      break;
    }
    case "cone": { // the base disc; each goes away from the cone's apex below it, the rim at Angle
      const a = Math.random() * Math.PI * 2, q = Math.sqrt(shell(2)) * r, t = Math.tan(Math.min(89.9, sh.angle) * D2R);
      p = new Vector3(Math.cos(a) * q, 0, Math.sin(a) * q);
      d = r > 1e-6 ? new Vector3(p.x * t, r, p.z * t).normalize() : new Vector3(Math.cos(a) * Math.sin(sh.angle * D2R), Math.cos(sh.angle * D2R), Math.sin(a) * Math.sin(sh.angle * D2R));
      break;
    }
    case "box": { const [x, y, z] = sh.box; p = new Vector3(rnd(-0.5, 0.5) * x, rnd(-0.5, 0.5) * y, rnd(-0.5, 0.5) * z); d = new Vector3(0, 1, 0); break; }
    case "circle": { const a = Math.random() * sh.arc * D2R, q = Math.sqrt(shell(2)) * r; d = new Vector3(Math.cos(a), 0, Math.sin(a)); p = d.scale(q); break; }
    case "edge": p = new Vector3(rnd(-r, r), 0, 0); d = new Vector3(0, 1, 0); break;
  }
  // toward a random direction (a Hemisphere's stays in its upper half)
  if (sh.randomizeDirection > 0) d = Vector3.Lerp(d, randomUnit(sh.type === "hemisphere"), Math.min(1, sh.randomizeDirection)).normalize();
  return { p, d };
}

export class Particles {
  readonly sys: ParticleSystem;
  /** the shape's frame: under the FX object at the shape's position and rotation (loose for an effect at a point) */
  readonly emitter: Mesh;
  /** the system's clock (s; below 0 during Start Delay), and whether it runs / emits */
  time = 0; playing = false; emitting = false;
  /** the edit mode's Particle Effect panel: paused (frozen where it is) and its Playback Speed (× Simulation Speed) */
  paused = false; private speed = 1;
  private carry = 0;
  /** Sub Emitters: the FX objects it starts (Effects links them by path), and whether this one is such (it emits only so) */
  subs: { type: "birth" | "death" | "collision" | "trigger" | "manual"; ps: Particles; inherit?: ("color" | "size" | "rotation" | "lifetime" | "duration")[]; ownDuration?: boolean; probability?: number; index?: number }[] = [];
  /** the Trigger module's colliders (Effects finds them): as Collision World's */
  triggerColliders: { node: TransformNode; rel: Matrix; center: number[]; size?: number[]; radius?: number }[] = [];
  /** the game's hook on the Trigger module's Callback: the world points of the particles that set it off this step */
  onTrigger?: (points: Vector3[]) => void;
  /** the particles that set off a Callback this step, and the manual sub emitters asked for (their indices) */
  private calls = new Set<number>(); private manual: number[] = [];
  /** Collision's planes (Effects finds the layout nodes) */
  planes: TransformNode[] = [];
  /** Collision World's colliders: the scene's solid zones (Effects finds them), each its node, the collider's frame from that
   * node's (`rel`: the zone's own place, scale and turn, kept as the node moves) and its box or sphere there */
  colliders: { node: TransformNode; rel: Matrix; center: number[]; size?: number[]; radius?: number }[] = [];
  /** the particles that hit something this step (Collision's sub emitters) */
  private hits = new Set<number>();
  triggered = false;
  /** where a sub emitter's next particles start (world points), and the live particles last frame: id → world point */
  private queue: Start[] = [];
  private seen = new Map<number, Seen>();
  private birthCarry = 0;
  private trails: ParticleTrails | null = null;
  private instances: { mesh: Mesh; buf: Float32Array; col: Float32Array | null; cells: Float32Array | null; flat: boolean; shown: boolean; sent: number; bound: boolean } | null = null;
  /** the FX object's world position last frame, its velocity (u/s), and the camera's speed (u/s) */
  private lastAt: Vector3 | null = null; private vel = new Vector3(); private lastCam: Vector3 | null = null; private camSpeed = 0;
  private drawing: Observer<Scene> | null = null;

  constructor(scene: Scene, name: string, readonly def: ParticleDef, textures: (n: string) => Texture, parent?: TransformNode, meshes?: (n: string) => AbstractMesh | null) {
    const m = def.main, sh = def.shape;
    const e = (this.emitter = new Mesh(`fx:emitter:${name}`, scene));
    e.isPickable = false; e.isVisible = false;
    this.owner = parent ?? null;
    if (parent) e.parent = parent;
    e.position.set(sh.position[0], sh.position[1], sh.position[2]);
    e.rotationQuaternion = Quaternion.FromEulerAngles(sh.rotation[0] * D2R, sh.rotation[1] * D2R, sh.rotation[2] * D2R);
    const s = (this.sys = new ParticleSystem(`fx:${name}`, Math.max(1, m.maxParticles), scene));
    s.emitter = e;
    const tn = def.renderer.texture;
    s.particleTexture = tn === "Default-Particle" ? defaultDot(scene) : tn === "Default-White" ? white(scene) : textures(tn);
    s.updateSpeed = m.simulationSpeed / 60; // real seconds (Babylon's default 0.01 runs at 0.6 ×)
    s.isLocal = m.simulationSpace === "local";
    s.blendMode = def.renderer.blend === "additive" ? ParticleSystem.BLENDMODE_ADD : def.renderer.blend === "multiply" ? ParticleSystem.BLENDMODE_MULTIPLY : ParticleSystem.BLENDMODE_STANDARD;
    // Render Alignment Velocity: a billboard turned along its velocity (Babylon's stretched mode, at its own length)
    s.billboardMode = def.renderer.renderMode === "stretched" || (def.renderer.renderMode === "billboard" && def.renderer.alignment === "velocity") ? ParticleSystem.BILLBOARDMODE_STRETCHED : def.renderer.renderMode === "vertical" ? ParticleSystem.BILLBOARDMODE_Y : ParticleSystem.BILLBOARDMODE_ALL;
    // Main
    [s.minLifeTime, s.maxLifeTime] = range(m.startLifetime);
    [s.minEmitPower, s.maxEmitPower] = range(m.startSpeed);
    // a Stretched Billboard lies along its velocity, unturned (Unity ignores its rotation; Babylon would turn the long quad)
    const stretched = def.renderer.renderMode === "stretched";
    const [r0, r1] = stretched ? [0, 0] : range(m.startRotation3D ? m.startRotation3D[2] : m.startRotation); s.minInitialRotation = r0 * D2R; s.maxInitialRotation = r1 * D2R;
    const f = def.forceOverLifetime.enabled ? def.forceOverLifetime.force : [0, 0, 0];
    s.gravity = new Vector3(f[0], f[1] - m.gravityModifier * G, f[2]);
    // the size: Babylon's own curve when it can (one curve); the start size, 3D Start Size, Separate Axes and the sizes
    // Noise and Size by Speed give as each particle's scale (set here once, or each frame)
    const sizeLife = def.sizeOverLifetime.enabled, sep = sizeLife ? def.sizeOverLifetime.separate : undefined;
    const ownScale = sizeLife || !!m.startSize3D || !!(def.noise?.enabled && def.noise.sizeAmount) || !!def.sizeBySpeed?.enabled;
    if (sizeLife && !sep) { s.minSize = s.maxSize = 1; for (const [t, a, b] of lifeKeys(def.sizeOverLifetime.size)) s.addSizeGradient(t, a, b); }
    else if (ownScale) s.minSize = s.maxSize = 1;
    else [s.minSize, s.maxSize] = range(m.startSize);
    // colour: the start colour, times Color over Lifetime when on (Babylon's gradient is the colour itself)
    const [ca, cb] = colorRange(m.startColor), colorLife = def.colorOverLifetime.enabled;
    s.color1 = c4(ca); s.color2 = c4(cb); s.colorDead = c4(ca);
    if (colorLife) for (const [t, a, b] of colorKeys(def.colorOverLifetime.color)) s.addColorGradient(t, c4(mul(a, ca)), c4(mul(b, cb)));
    // the over-lifetime modules
    if (def.velocityOverLifetime.enabled) for (const [t, a, b] of lifeKeys(def.velocityOverLifetime.speedModifier)) s.addVelocityGradient(t, a, b);
    // (Limit Velocity's speed limit, Dampen and Drag are the kit's, perParticle: Babylon's take the whole speed down every frame)
    const rl = def.rotationOverLifetime;
    if (rl.enabled && !stretched) {
      const v = rl.separate ? rl.separate[2] : rl.angularVelocity; // a billboard turns about z
      if (typeof v === "object" && (v.mode === "curve" || v.mode === "twoCurves")) for (const [t, a, b] of lifeKeys(v)) s.addAngularSpeedGradient(t, a * D2R, b * D2R);
      else { const [a, b] = range(v); s.minAngularSpeed = a * D2R; s.maxAngularSpeed = b * D2R; }
    }
    const ts = def.textureSheetAnimation;
    if (ts.enabled && s.particleTexture) { // a sheet needs its texture (one missing from the project draws untextured)
      const [cx, cy] = ts.tiles, t = s.particleTexture as Texture;
      s.isAnimationSheetEnabled = true; s.startSpriteCellID = 0; s.endSpriteCellID = cx * cy - 1;
      s.spriteRandomStartCell = ts.animation === "randomFrame";
      s.spriteCellChangeSpeed = ts.animation === "randomFrame" ? 0 : ts.cycles; s.spriteCellLoop = ts.animation === "wholeSheet" && ts.cycles > 1;
      const cells = () => { const z = t.getSize(); s.spriteCellWidth = z.width / cx; s.spriteCellHeight = z.height / cy; };
      if (t.isReady()) cells(); else t.onLoadObservable.addOnce(cells);
    }
    // Shape, in the emitter's frame (Babylon hands its world matrix over; Local space keeps the shape's own); a sub
    // emitter's particle starts around the point its parent's particle was born or died at, the shape turned as its emitter
    const sampled: Vector3[] = [];
    s.startPositionFunction = (world: Matrix, pos: Vector3, made: Particle, local: boolean) => {
      const { p, d } = sh.enabled ? sample(sh) : { p: Vector3.Zero(), d: randomUnit() };
      const start = this.queue.shift(), from = start?.at;
      (made as Kept).pkFrom = start?.from; // applied once Babylon has made it (perParticle)
      (made as Kept).pkParent = start?.parent; (made as Kept).pkIn = undefined; // its parent particle (Split Sub Emitter Ribbons); not yet in a trigger
      if (from) { const w = from.add(Vector3.TransformNormal(p, world)); if (local) Vector3.TransformCoordinatesToRef(w, world.clone().invert(), pos); else pos.copyFrom(w); }
      else if (local) pos.copyFrom(p); else Vector3.TransformCoordinatesToRef(p, world, pos);
      sampled[0] = local ? d : Vector3.TransformNormal(d, world).normalize();
    };
    s.startDirectionFunction = (_w: Matrix, dir: Vector3) => dir.copyFrom(sampled[0] ?? Vector3.Up());
    // what Babylon has no setting for, done on each particle at the end of Babylon's own update (once it has moved them
    // and made the new ones, before it writes them for the draw; in Prewarm's steps too): Unity's size and colour rules
    // on a new one (a particle Babylon reuses gets a new id), then the modules (perParticle)
    const bs = s as unknown as { _update(n: number): void; _scaledUpdateSpeed: number }, babylon = bs._update.bind(s);
    // the trails then (their heads where the particles now are, not a frame behind)
    bs._update = (n: number) => { const st = bs._scaledUpdateSpeed ?? 0; babylon(n); this.perParticle(s.particles, st, sizeLife, colorLife, ownScale); this.fireSubs(st); this.live(st); };
    s.emitRate = 0; s.manualEmitCount = 0; // the emission is counted out here (update)
    const rd = def.renderer;
    if (rd.renderMode === "stretched" && (rd.lengthScale !== undefined || rd.speedScale !== undefined || rd.cameraScale !== undefined)) {
      const L = rd.lengthScale ?? 1, S = rd.speedScale ?? 0, C = rd.cameraScale ?? 0;
      this.stretch = (p: Particle) => { const w = p.size * p.scale.x, v = S * p.direction.length() + C * this.camSpeed; p.scale.y = p.scale.x * (L + (v && w > 1e-4 ? v / w : 0)); };
    }
    const tr = def.trails;
    if (tr?.enabled && tr.texture !== "") {
      // the trail material (the Renderer's second): its texture, blend and tint (none kept: untextured, the Renderer's blend)
      const tt = tr.texture, tex = tt === undefined ? null : tt === "Default-Particle" ? defaultDot(scene) : tt === "Default-White" ? white(scene) : textures(tt);
      const mat = rendererMaterial(scene, `${name}:trail`, tex, { ...def.renderer, blend: tr.blend ?? def.renderer.blend, lit: false, opaque: false }, false, false);
      this.trails = new ParticleTrails(scene, name, tr, Math.min(m.maxParticles, 2000), mat);
      const draw = s.render.bind(s), trails = this.trails;
      s.render = () => { trails.draw(); return draw(); };
    }
    // mesh particles: the mesh drawn once per particle (thin instances of a copy); flat ones (Horizontal, or aligned to
    // the world or the FX object) a square drawn so; both with the Renderer's material, the billboards not drawn
    const flat = rd.renderMode === "horizontal" || (rd.renderMode === "billboard" && (rd.alignment === "world" || rd.alignment === "local"));
    const src = rd.renderMode === "mesh" && rd.mesh ? meshes?.(rd.mesh) : null;
    const base = flat ? CreatePlane(`fx:quad:${name}`, { size: 1 }, scene) : src && ((src as AbstractMesh & { sourceMesh?: Mesh }).sourceMesh ?? src);
    if (base instanceof Mesh) {
      const mesh = flat ? base : base.clone(`fx:mesh:${name}`, null, true, false), sheet = ts.enabled && !!s.particleTexture;
      mesh.material = rendererMaterial(scene, name, s.particleTexture as Texture | null, rd, !flat, sheet);
      mesh.position.setAll(0); mesh.rotationQuaternion = Quaternion.Identity(); mesh.scaling.setAll(1);
      mesh.setEnabled(true); mesh.isVisible = true; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true;
      // Order in Layer before the render queue, as Unity sorts transparent things (the scene's transparent meshes hold their
      // queue as their alphaIndex: World.refreshAlphaOrder); Babylon then sorts the copies far to near within one
      // (and its Sorting Layer before both: scene/sorting.ts, the sprites' order)
      if (rd.order !== undefined || rd.fudge !== undefined || rd.sortingLayer !== undefined) {
        const put = () => { mesh.alphaIndex = sortQueue(rd.order, rd.sortingLayer); }; put();
        this.unsort = onSortingLayers(put);
      }
      // each copy in its particle's colour when that is not plain white; a sheet's cell
      const sc = m.startColor, white = Array.isArray(sc) && sc.every((v) => Math.abs(v - 1) < 1e-4);
      const tinted = !white || def.colorOverLifetime.enabled || !!def.colorBySpeed?.enabled;
      const buf = new Float32Array(16 * Math.max(1, m.maxParticles)), col = tinted ? new Float32Array(4 * Math.max(1, m.maxParticles)).fill(1) : null;
      const cells = sheet ? new Float32Array(4 * Math.max(1, m.maxParticles)) : null;
      mesh.thinInstanceSetBuffer("matrix", buf, 16, false); if (col) mesh.thinInstanceSetBuffer("color", col, 4, false); if (cells) mesh.thinInstanceSetBuffer("pkCell", cells, 4, false);
      // one copy (all zero: drawn nowhere) and the mesh hidden while there are none: the material compiled now for the
      // copies' own shader (thin instances, their colour and cells), not on the frame the effect first plays (a hitch)
      mesh.thinInstanceCount = 1; mesh.isVisible = false; mesh.material.forceCompilation(mesh, undefined, { useInstances: true });
      this.instances = { mesh, buf, col, cells, flat, shown: true, sent: 0, bound: false };
      s.layerMask = 0;
      // the copies follow the particles once Babylon has moved them this frame (after the meshes are chosen, before drawing)
      this.drawing = scene.onAfterParticlesRenderingObservable.add(() => this.place());
    }
    // billboards with a Sorting Layer or an Order in Layer (Unity's Renderer): drawn among the scene's transparent things in
    // that order, sprites included. Babylon draws every particle system before the transparent meshes, so a sprite always
    // covered them; an unseen anchor in the transparent list (at the system's place, its alphaIndex the order) draws the
    // particles when its turn comes. Without either they are drawn as before
    if (!this.instances && (rd.order !== undefined || rd.sortingLayer !== undefined)) this.sortAmong(scene, name);
    // a sheet Babylon draws counts its rows from the top of a texture loaded unflipped (its shader turns the quad over):
    // its own copy loaded so (the shared one is flipped, for plain billboards; the squares pick their cells themselves)
    if (s.isAnimationSheetEnabled && !this.instances) {
      const t = s.particleTexture as Texture | null;
      if (t?.url) { const own = new Texture(t.url, scene, false, false, t.samplingMode); own.hasAlpha = t.hasAlpha; own.name = t.name; s.particleTexture = this.ownTexture = own; }
    }
    // Scaling Mode and Max Particle Size (a Billboard no wider than its share of the viewport): Babylon's particles sized as
    // it writes them, the kept size untouched
    const fits = rd.maxSize !== undefined && rd.renderMode === "billboard";
    if ((fits || m.scalingMode) && !this.instances) {
      const bp = s as unknown as { _appendParticleVertices(offset: number, p: Particle): void }, write = bp._appendParticleVertices.bind(s);
      bp._appendParticleVertices = (offset: number, p: Particle) => {
        const g = this.sizeK(), k = g * (fits ? this.fit(p, p.position, null, g) : 1); // (Babylon keeps a Local particle's position in the world too)
        if (k === 1) return write(offset, p);
        p.scale.x *= k; p.scale.y *= k; write(offset, p); p.scale.x /= k; p.scale.y /= k;
      };
    }
    // Soft Particles (Unity's, the material's Near and Far): the billboards Babylon draws fade out near the scene behind
    // them (fx/softparticles.ts; set before the shader is made just below)
    if (rd.soft && !this.instances) this.unsoft = makeSoft(s, scene, rd.soft.near, rd.soft.far);
    // Babylon's own shader for these particles made now (it is otherwise made on their first frame: a hitch at a hit)
    (s as unknown as { _getWrapper?(blend: number): unknown })._getWrapper?.(s.blendMode);
    s.start();
  }

  /** Soft Particles undone (fx/softparticles.ts) */
  private unsoft: (() => void) | null = null;
  /** the sorted billboards' anchor (sortAmong) and the removal of the layers' listener */
  private anchor: Mesh | null = null; private unsort: (() => void) | null = null;
  private sortAmong(scene: Scene, name: string) {
    const s = this.sys, rd = this.def.renderer, draw = s.render.bind(s);
    s.render = () => 0; // Babylon's own turn for particles: nothing (the anchor draws them)
    const a = (this.anchor = CreatePlane(`fx:order:${name}`, { size: 0.001 }, scene));
    a.parent = this.emitter; a.isPickable = false; a.alwaysSelectAsActiveMesh = true; a.receiveShadows = false;
    const mat = new StandardMaterial(`fx:order:${name}`, scene);
    mat.disableColorWrite = true; mat.disableDepthWrite = true; mat.backFaceCulling = false; mat.alpha = 0.5; // transparent: sorted with them
    a.material = mat;
    // its turn without a draw of its own: Mesh.render tells onBeforeRender before it draws, and the anchor's draw is
    // nothing (a draw call per sorted system counted against the milestone's draws: the final review of 2026-11-26)
    (a as unknown as { _draw: () => Mesh })._draw = () => a;
    const put = () => { a.alphaIndex = sortQueue(rd.order, rd.sortingLayer); }; put();
    this.unsort = onSortingLayers(put);
    // drawn when the camera's own pass reaches it: to the screen, or into its first post-process's input (the screen
    // outline, the edit mode's selection outline); a render target drawing the scene for itself (a shadow map, a mask)
    // leaves them out
    const eng = scene.getEngine() as unknown as { _currentRenderTarget: unknown };
    const own = () => {
      const rt = eng._currentRenderTarget; if (!rt) return true;
      const first = (scene.activeCamera as unknown as { _postProcesses?: ({ inputTexture?: unknown } | null)[] } | null)?._postProcesses?.find((x) => !!x);
      return !!first && first.inputTexture === rt;
    };
    a.onBeforeRenderObservable.add(() => { if (own()) draw(); });
  }

  /** Unity's Play: from where the clock is (from the start if it had finished) */
  play() { if (this.paused) this.setPlayback(false); if (!this.playing) { const fresh = !this.emitting; if (fresh) this.time = -this.def.main.startDelay; this.playing = this.emitting = true; this.carry = 0; if (fresh) this.prewarm(); } }
  /** Unity's Stop: no new particles, the live ones finish */
  stop() { this.emitting = false; }
  /** Unity's Restart: cleared, the clock at the start, playing */
  restart() { if (this.paused) this.setPlayback(false); this.sys.reset(); this.seen.clear(); this.queue.length = 0; this.time = -this.def.main.startDelay; this.playing = this.emitting = true; this.carry = 0; this.prewarm(); }
  /** Unity's Prewarm: a loop played through one Duration before it is seen (in tenth-second steps) */
  private prewarm() {
    const m = this.def.main;
    if (!m.prewarm || !m.looping || this.triggered) return;
    this.time = 0;
    for (let t = 0; t < m.duration; t += 0.1) this.advance(0.1);
  }
  /** the clock and the particles `dt` seconds on, without a frame (Prewarm; the edit mode's Resimulate) */
  advance(dt: number) {
    this.update(dt);
    const s = this.sys, k = s.preWarmStepOffset;
    s.preWarmStepOffset = dt * 60; s.animate(true); s.preWarmStepOffset = k; // its updateSpeed holds the speeds
  }
  /** a sub emitter: `n` particles from each of these starts (a world point, what they inherit) */
  emitAt(points: Start[], n: number) {
    if (n <= 0 || !points.length) return;
    const room = Math.max(0, this.def.main.maxParticles - this.queue.length);
    for (const p of points) for (let i = 0; i < n && this.queue.length < room; i++) this.queue.push(p);
    this.sys.manualEmitCount = Math.max(0, this.sys.manualEmitCount) + Math.min(points.length * n, room);
  }
  /** what one start of it emits as a sub emitter: its bursts (each picked), none when it has none */
  burstCount() { return this.def.emission.enabled ? this.def.emission.bursts.reduce((k, b) => k + Math.round(pick(b.count)) * Math.max(1, b.cycles), 0) : 0; }
  get alive() { return this.sys.getActiveCount(); }
  /** the edit mode's Pause and Playback Speed (Babylon's clock frozen at 0) */
  setPlayback(paused: boolean, speed = this.speed) {
    this.paused = paused; this.speed = speed;
    this.sys.updateSpeed = paused ? 0 : (this.def.main.simulationSpeed * speed) / 60;
  }

  /** the clock and the emission for this frame (dt in game seconds); then what its live particles do (Noise, Sub
   * Emitters, Trails, mesh particles), which a sub emitter's particles do too */
  update(dt: number) {
    if (this.paused) return;
    const step = dt * this.def.main.simulationSpeed * this.speed;
    if (this.playing && !this.triggered) this.emit(dt);
    if (!this.sys.particles.length && this.trails?.drawn) this.live(step); // the last ribbons cleared (Babylon's update may not run)
  }

  private emit(dt: number) {
    const m = this.def.main, em = this.def.emission, step = dt * m.simulationSpeed * this.speed, t0 = this.time;
    this.time += step;
    let n = 0;
    if (this.emitting && em.enabled) {
      const from = Math.max(0, t0), to = this.time;
      if (to > 0) {
        this.carry += em.rateOverTime * (to - from);
        n += Math.floor(this.carry); this.carry -= Math.floor(this.carry);
        // the bursts whose time (each cycle's) falls in this frame, the clock wrapped at Duration when looping
        const due = (a: number, b: number) => { for (const bu of em.bursts) for (let c = 0; c < Math.max(1, bu.cycles); c++) { const at = bu.time + c * bu.interval; if (at >= a && at < b && (bu.probability === undefined || Math.random() < bu.probability)) n += Math.round(pick(bu.count)); } };
        if (t0 <= 0) due(-1e-9, Math.min(to, m.duration)); else due(from, Math.min(to, m.duration));
        if (to >= m.duration) {
          if (m.looping) { this.time -= m.duration; due(0, this.time); }
          else this.emitting = false;
        }
      }
    } else if (this.emitting && this.time >= m.duration && !m.looping) this.emitting = false;
    if (n > 0) this.sys.manualEmitCount = Math.max(0, this.sys.manualEmitCount) + n;
    if (!this.emitting && this.sys.getActiveCount() === 0 && this.sys.manualEmitCount <= 0) this.playing = false;
  }

  private live(step: number) {
    const ps = this.sys.particles;
    if (!ps.length && !this.trails?.drawn) return; // (the last ribbons are cleared once their particles go)
    // (a particle's position is in the world in Local space too: Babylon keeps the local one apart and moves this with the emitter)
    const at = (p: Particle) => p.position;
    if (this.trails) { const cam = this.sys.getScene()?.activeCamera, node = (this.emitter.parent as TransformNode | null) ?? this.emitter; this.trails.update(ps, at, step, cam ? cam.globalPosition : null, node.getAbsolutePosition()); }
  }

  /** Sub Emitters, as Babylon's update of this system ends (the particles it made and the ones it let go in this step): the
   * sub emitters' particles start in the same step, as Unity's do (the sub's own update follows its parent's), not a
   * frame later */
  private fireSubs(step: number) {
    const ps = this.sys.particles;
    if (!this.subs.length || (!ps.length && !this.seen.size)) { this.manual.length = 0; return; }
    const at = (p: Particle) => p.position; // (in the world in Local space too)
    {
      // each live particle: where it is and what a sub emitter may inherit from it (kept for when it is gone)
      const now = new Map<number, Seen>(), seen = (p: Particle): Seen => ({ id: p.id, age: p.age, at: at(p).clone(), color: p.color.clone(), size: p.size * Math.max(Math.abs(p.scale.x), Math.abs(p.scale.y)), angle: p.angle, life: Math.max(0, p.lifeTime - p.age) });
      for (const p of ps) now.set(p.id, seen(p));
      const born = [...now].filter(([id]) => !this.seen.has(id)).map(([, v]) => v), died = [...this.seen].filter(([id]) => !now.has(id)).map(([, v]) => v);
      for (const sub of this.subs) {
        const inh = sub.inherit, start = (v: Seen): Start => (inh?.length ? { at: v.at, parent: v.id, from: { ...(inh.includes("color") ? { color: v.color } : {}), ...(inh.includes("size") ? { size: v.size } : {}), ...(inh.includes("rotation") ? { angle: v.angle } : {}), ...(inh.includes("lifetime") ? { life: v.life } : {}) } } : { at: v.at, parent: v.id });
        // Emit Probability: each start emits by its chance
        const pr = sub.probability, chance = <T,>(l: T[]) => (pr === undefined || pr >= 1 ? l : l.filter(() => Math.random() < pr));
        if (sub.type === "death") { sub.ps.emitAt(chance(died).map(start), sub.ps.burstCount()); continue; }
        // Trigger: its bursts where each particle that set off the Callback is; Manual: at every live particle when asked
        if (sub.type === "trigger") { sub.ps.emitAt(chance([...this.calls].flatMap((id) => { const h = now.get(id); return h ? [h] : []; })).map(start), sub.ps.burstCount()); continue; }
        if (sub.type === "manual") { if (this.manual.includes(sub.index ?? this.subs.indexOf(sub))) sub.ps.emitAt(chance([...now.values()]).map(start), sub.ps.burstCount()); continue; }
        // Collision: its bursts where each particle that hit something is as the step ends (Unity's)
        if (sub.type === "collision") { sub.ps.emitAt(chance([...this.hits].flatMap((id) => { const h = now.get(id); return h ? [h] : []; })).map(start), sub.ps.burstCount()); continue; }
        // Birth: its bursts where each particle starts, then its Rate over Time from the live ones (with its own Duration:
        // only those born less than its Duration ago)
        sub.ps.emitAt(chance(born).map(start), sub.ps.burstCount());
        const rate = sub.ps.def.emission.enabled ? sub.ps.def.emission.rateOverTime : 0;
        const dur = sub.ownDuration && !inh?.includes("duration") ? sub.ps.def.main.duration : Infinity;
        const src = dur === Infinity ? ps : ps.filter((q) => q.age < dur);
        this.birthCarry += rate * step * src.length;
        const n = Math.floor(this.birthCarry); this.birthCarry -= n;
        if (n > 0 && src.length) sub.ps.emitAt(chance(Array.from({ length: n }, () => seen(src[Math.floor(Math.random() * src.length)]))).map(start), 1);
      }
      this.seen = now;
    }
    this.manual.length = 0;
  }

  /** Unity's TriggerSubEmitter: the manual sub emitter of that index (in Sub Emitters' list) emits its bursts at every live
   * particle, as this system's next step ends */
  triggerSubEmitter(index: number) { this.manual.push(index); }

  /** Stretched Billboard, Unity's length: Length Scale × the width, plus Speed Scale × the speed (Babylon draws the quad's
   * height along the velocity, the size × scale.y); null when it is not stretched or keeps the kit's older square */
  private stretch: ((p: Particle) => void) | null = null;

  /** each particle this frame (`step` simulated seconds): a new one stamped; then what moves and turns it (Velocity over
   * Lifetime's Linear, Orbital, Radial, Inherit Velocity, Noise, Rotation by Speed, Separate Axes' turn; not on a new one,
   * which Babylon has not moved yet either), then how it looks (Noise's and Separate Axes' size, Size and Color by Speed,
   * the stretch) */
  private perParticle(ps: Particle[], step: number, sizeLife: boolean, colorLife: boolean, ownScale: boolean) {
    const def = this.def, m = def.main, vo = def.velocityOverLifetime, iv = def.inheritVelocity, nz = def.noise;
    const sep = sizeLife ? def.sizeOverLifetime.separate : undefined, rsep = def.rotationOverLifetime.enabled ? def.rotationOverLifetime.separate : undefined;
    const cbs = def.colorBySpeed?.enabled ? def.colorBySpeed : undefined, sbs = def.sizeBySpeed?.enabled ? def.sizeBySpeed : undefined, rbs = def.rotationBySpeed?.enabled ? def.rotationBySpeed : undefined;
    const lin = vo.enabled ? vo.linear : undefined, orb = vo.enabled ? vo.orbital : undefined, rad = vo.enabled ? vo.radial : undefined;
    const ivOn = iv?.enabled, noiseOn = !!nz?.enabled, mesh = !!this.instances, sizing = !!sbs || !!(noiseOn && nz!.sizeAmount);
    const lv = def.limitVelocityOverLifetime, damp = lv.enabled ? Math.pow(1 - Math.min(1, Math.max(0, lv.dampen)), 30 * step) : 1;
    // the FX object's place and velocity, the camera's speed (the stretch's Camera Scale)
    const node = (this.emitter.parent as TransformNode | null) ?? this.emitter, here = node.getAbsolutePosition().clone();
    const delta = this.lastAt ? here.subtract(this.lastAt) : Vector3.Zero();
    if (step > 0) { this.vel = delta.scale(1 / step); this.lastAt = here; } else if (!this.lastAt) this.lastAt = here;
    const cam = this.sys.getScene()?.activeCamera?.globalPosition;
    if (cam && step > 0) { this.camSpeed = this.lastCam ? Vector3.Distance(cam, this.lastCam) / step : 0; this.lastCam = cam.clone(); }
    // Velocity over Lifetime's centre and axes: the FX object's (Local) or the world's, in the space the particles are in
    // (the emitter's frame when Local)
    const local = this.sys.isLocal, e = this.emitter;
    let centre = here, turn = Quaternion.Identity(), axes: Vector3[] = [];
    if (lin || orb || rad) {
      e.computeWorldMatrix(true);
      if (local) centre = Vector3.TransformCoordinates(here, e.getWorldMatrix().clone().invert());
      turn = local ? Quaternion.Inverse(vo.space === "world" ? e.absoluteRotationQuaternion : (e.rotationQuaternion ?? Quaternion.Identity()))
        : vo.space === "world" ? turn : node.absoluteRotationQuaternion.clone();
      axes = [Vector3.Right(), Vector3.Up(), Vector3.Forward()].map((a) => a.rotateByQuaternionToRef(turn, new Vector3()));
      // Unity's Offset: the orbit's centre moved along the object's axes
      const oo = vo.orbitalOffset;
      if (oo && (oo[0] || oo[1] || oo[2])) centre = centre.add(axes[0].scale(oo[0])).addInPlace(axes[1].scale(oo[1])).addInPlace(axes[2].scale(oo[2]));
    }
    // Collision's planes (a point, its normal) in the space the particles are in
    const col = def.collision?.enabled ? def.collision : undefined;
    this.hits.clear();
    let planes: [Vector3, Vector3][] = [];
    if (col) {
      planes = col.type === "world" ? [[Vector3.Zero(), Vector3.Up()]]
        : this.planes.map((n) => [n.getAbsolutePosition().clone(), Vector3.TransformNormal(Vector3.Up(), n.computeWorldMatrix(true)).normalize()] as [Vector3, Vector3]);
      if (local) { const inv = e.computeWorldMatrix(true).clone().invert(); planes = planes.map(([o, nn]) => [Vector3.TransformCoordinates(o, inv), Vector3.TransformNormal(nn, inv).normalize()]); }
    }
    // Collision World's colliders, each its frame in the space the particles are in (its node's, × the emitter's inverse
    // when Local), a disabled node's left out
    const solids: Solid[] = [];
    if (col?.type === "world") {
      const toLocal = local ? e.computeWorldMatrix(true).clone().invert() : null;
      for (const c of this.colliders) {
        if (!c.node.isEnabled()) continue;
        const w = c.rel.multiply(c.node.computeWorldMatrix(true)), m = toLocal ? w.multiply(toLocal) : w;
        const inv = m.clone().invert(), sc = new Vector3(), rq = new Quaternion(); m.decompose(sc, rq);
        solids.push({ m, inv, s: new Vector3(Math.abs(sc.x) || 1e-6, Math.abs(sc.y) || 1e-6, Math.abs(sc.z) || 1e-6), c: Vector3.FromArray(c.center), h: c.size ? Vector3.FromArray(c.size).scaleInPlace(0.5) : null, radius: c.radius ?? 0 });
      }
    }
    // the Trigger module's colliders, as Collision World's
    const trg = def.trigger?.enabled ? def.trigger : undefined, trgSolids: Solid[] = [];
    this.calls.clear();
    if (trg) {
      const toLocal = local ? e.computeWorldMatrix(true).clone().invert() : null;
      for (const c of this.triggerColliders) {
        if (!c.node.isEnabled()) continue;
        const w = c.rel.multiply(c.node.computeWorldMatrix(true)), m = toLocal ? w.multiply(toLocal) : w, inv = m.clone().invert(), sc = new Vector3(), rq = new Quaternion(); m.decompose(sc, rq);
        trgSolids.push({ m, inv, s: new Vector3(Math.abs(sc.x) || 1e-6, Math.abs(sc.y) || 1e-6, Math.abs(sc.z) || 1e-6), c: Vector3.FromArray(c.center), h: c.size ? Vector3.FromArray(c.size).scaleInPlace(0.5) : null, radius: c.radius ?? 0 });
      }
    }
    const v = new Vector3(), q = new Quaternion(), off = new Vector3(), g = this.sys.gravity, grav = g.lengthSquared() > 0 ? g : null;
    for (const p0 of ps) {
      const p = p0 as Kept, r = own(p.id), t = Math.min(1, p.age / Math.max(1e-6, p.lifeTime));
      const fresh = p.pkBorn !== p.id, moving = step > 0 && !fresh;
      if (fresh) {
        p.pkBorn = p.id;
        // Unity's size rule (start size × the curve) and colour rule (no fade without Color over Lifetime)
        if (ownScale) { const s3 = m.startSize3D, k = s3 ? 0 : pick(m.startSize); p.pkS = s3 ? [pick(s3[0]), pick(s3[1]), pick(s3[2])] : [k, k, k]; p.scale.set(p.pkS[0], p.pkS[1]); p.pkZ = p.pkS[2]; }
        if (!colorLife) { p.colorStep.set(0, 0, 0, 0); if (cbs) p.pkC = p.color.clone(); }
        if (mesh) { const r3 = m.startRotation3D; p.pkRot = r3 ? [pick(r3[0]) * D2R, pick(r3[1]) * D2R] : [0, 0]; }
        if (ivOn && iv!.mode === "initial" && !local) p.direction.addInPlace(this.vel.scale(valueAt(iv!.multiplier, 0, r)));
        // a sub emitter's particle: what it inherits from its parent's (Unity's Inherit): size × it, rotation + it, colour ×
        // it (with Color over Lifetime, every frame: Babylon's gradient sets the colour anew each step)
        const f = p.pkFrom; p.pkTint = undefined; p.pkFrom = undefined;
        if (f) {
          if (f.size !== undefined) { if (ownScale && p.pkS) { p.pkS = [p.pkS[0] * f.size, p.pkS[1] * f.size, p.pkS[2] * f.size]; p.scale.set(p.pkS[0], p.pkS[1]); p.pkZ = p.pkS[2]; } else p.size *= f.size; }
          if (f.angle !== undefined) p.angle += f.angle;
          if (f.life !== undefined) p.lifeTime *= f.life;
          if (f.color) { if (colorLife) p.pkTint = f.color; else { p.color.multiplyToRef(f.color, p.color); p.pkC?.multiplyToRef(f.color, p.pkC); } }
        }
      }
      // gravity and Force over Lifetime as Unity steps them (measured): the velocity first, then the move at it (Babylon
      // moved it before adding them: the step's g × step² put right)
      if (moving && grav) p.position.addInPlace(grav.scale(step * step));
      // Velocity over Lifetime: Linear added, Orbital about the object, Radial away from it
      if (lin && moving) { v.set(valueAt(lin[0], t, r), valueAt(lin[1], t, own(p.id, 5)), valueAt(lin[2], t, own(p.id, 6))).rotateByQuaternionToRef(turn, v); p.position.addInPlace(v.scaleInPlace(step)); }
      if ((orb || rad) && moving) {
        p.position.subtractToRef(centre, off);
        if (orb) for (let i = 0; i < 3; i++) { const w = valueAt(orb[i], t, own(p.id, 7 + i)); if (w) { Quaternion.RotationAxisToRef(axes[i], w * step, q); off.rotateByQuaternionToRef(q, off); } }
        if (rad) { const k = valueAt(rad, t, own(p.id, 10)), l = off.length(); if (k && l > 1e-6) off.scaleInPlace((l + k * step) / l); }
        centre.addToRef(off, p.position);
      }
      if (ivOn && moving && iv!.mode === "current" && !local) p.position.addInPlace(delta.scale(valueAt(iv!.multiplier, t, r)));
      // Limit Velocity as Unity damps it (measured in Unity 2022.3): the speed above the limit falls by Dampen every 1/30 s,
      // whatever the frame rate
      if (lv.enabled && moving && lv.separate) {
        // Separate Axes: each axis of the velocity (in the object's axes or the world's) damped toward its own limit
        const qa = lv.space === "world" || local ? null : node.absoluteRotationQuaternion;
        if (qa) p.direction.rotateByQuaternionToRef(Quaternion.Inverse(qa), v); else v.copyFrom(p.direction);
        const was = v.clone(), c3 = [v.x, v.y, v.z];
        for (let i = 0; i < 3; i++) { const lim = Math.abs(valueAt(lv.separate[i], t, own(p.id, 17 + i))), a = Math.abs(c3[i]); if (a > lim) c3[i] = Math.sign(c3[i]) * (lim + (a - lim) * damp); }
        v.set(c3[0], c3[1], c3[2]);
        // Drag as with one limit (Unity applies it either way)
        if (lv.drag > 0) { const sp = v.length(), w = p.size * p.scale.x, to = Math.max(0, sp - lv.drag * (lv.dragBySize !== false ? (Math.PI * w * w) / 4 : 1) * (lv.dragByVelocity !== false ? sp * sp : 1) * step); if (sp > 1e-6) v.scaleInPlace(to / sp); }
        if (!v.equalsWithEpsilon(was, 1e-9)) {
          if (qa) v.rotateByQuaternionToRef(qa, v);
          p.position.addInPlace(v.subtract(p.direction).scaleInPlace(step)); // moved at the new velocity (Babylon moved it at the old one)
          p.direction.copyFrom(v);
        }
      } else if (lv.enabled && moving) {
        const lim = valueAt(lv.speed, t, own(p.id, 11)), sp = p.direction.length();
        let to = sp > lim ? lim + (sp - lim) * damp : sp;
        // Drag as Unity's (measured): a deceleration × the cross-section π (size / 2)² × the speed², each when asked
        if (lv.drag > 0) { const w = p.size * p.scale.x; to = Math.max(0, to - lv.drag * (lv.dragBySize !== false ? (Math.PI * w * w) / 4 : 1) * (lv.dragByVelocity !== false ? to * to : 1) * step); }
        if (to < sp && sp > 1e-6) {
          // slowed first, then moved at the new speed, as Unity steps it (Babylon moved it at the old one: put right)
          const k = to / sp;
          p.position.addInPlace(p.direction.scale((k - 1) * step));
          p.direction.scaleInPlace(k);
        }
      }
      // Noise: a smooth field moving each particle, turning it and sizing it
      let size = 1;
      if (noiseOn) {
        const f = nz!.frequency, o = this.time * nz!.scrollSpeed, k = moving ? nz!.strength * step : 0, s3 = nz!.strengthXYZ;
        const x = p.position.x * f + o, y = p.position.y * f, z = p.position.z * f;
        const n0 = vnoise(x, y, z) * 2 - 1;
        // Separate Axes: a strength an axis
        const kx = s3 && moving ? s3[0] * step : k, ky = s3 && moving ? s3[1] * step : k, kz = s3 && moving ? s3[2] * step : k;
        p.position.x += n0 * kx; p.position.y += (vnoise(x + 31.4, y + o, z + 17.3) * 2 - 1) * ky; p.position.z += (vnoise(x + 47.2, y + 9.1, z + o) * 2 - 1) * kz;
        if (nz!.rotationAmount && moving) p.angle += n0 * nz!.rotationAmount * D2R * step;
        if (nz!.sizeAmount) size *= Math.max(0, 1 + (vnoise(x + 13.7, y + 61.1, z + o) * 2 - 1) * nz!.sizeAmount);
      }
      // Collision, on its way from where the last step left it (as Unity's, measured): met at radius × half its size from
      // the plane, the rest of the step at its new velocity
      if (col) {
        if (moving && p.pkPrev && (planes.length || solids.length)) this.collide(p, col, planes, solids, t, r, step);
        (p.pkPrev ??= new Vector3()).copyFrom(p.position);
      }
      // the Trigger module: inside any of its colliders or not, against the last step's
      if (trg && !fresh) {
        const rad = (p.size * Math.max(Math.abs(p.scale.x), Math.abs(p.scale.y)) * (trg.radiusScale ?? 1)) / 2, inn = trgSolids.some((s) => insideSolid(s, p.position, rad));
        const was = p.pkIn ?? inn; p.pkIn = inn;
        const acts = [inn ? trg.inside ?? "ignore" : trg.outside ?? "ignore", inn && !was ? trg.enter ?? "ignore" : "ignore", !inn && was ? trg.exit ?? "ignore" : "ignore"];
        if (acts.includes("callback")) this.calls.add(p.id);
        if (acts.includes("kill")) p.age = p.lifeTime;
      }
      // the by-Speed modules: the speed in the module's range as the curve's 0..1
      const speed = cbs || sbs || rbs ? p.direction.length() : 0;
      const f01 = (rng: [number, number]) => Math.min(1, Math.max(0, (speed - rng[0]) / Math.max(1e-6, rng[1] - rng[0])));
      if (rbs && moving) {
        const k = f01(rbs.range), rs3 = rbs.separate;
        // Separate Axes: x and y turn a mesh particle (its own turn), z the billboard's angle
        if (rs3) { p.angle += valueAt(rs3[2], k, r) * D2R * step; if (mesh && p.pkRot) { p.pkRot[0] += valueAt(rs3[0], k, own(p.id, 20)) * D2R * step; p.pkRot[1] += valueAt(rs3[1], k, own(p.id, 21)) * D2R * step; } }
        else p.angle += valueAt(rbs.value, k, r) * D2R * step;
      }
      // Size by Speed: one factor, or one an axis (Separate Axes)
      const ax3 = sbs?.separate ? [0, 1, 2].map((i) => valueAt(sbs.separate![i], f01(sbs.range), own(p.id, 22 + i))) : null;
      if (sbs && !ax3) size *= valueAt(sbs.value, f01(sbs.range), r);
      if (cbs) { const c = colorValueAt(cbs.value, f01(cbs.range), r); if (p.pkC) p.color.copyFrom(p.pkC); p.color.r *= c[0]; p.color.g *= c[1]; p.color.b *= c[2]; p.color.a *= c[3]; }
      // the size an axis (its start size × its own curve), times what the noise and the speed give
      if (ownScale && (sep || sizing)) {
        const s3 = p.pkS ?? [1, 1, 1];
        p.scale.set(s3[0] * (sep ? valueAt(sep[0], t, r) : 1) * size * (ax3 ? ax3[0] : 1), s3[1] * (sep ? valueAt(sep[1], t, own(p.id, 11)) : 1) * size * (ax3 ? ax3[1] : 1));
        p.pkZ = s3[2] * (sep ? valueAt(sep[2], t, own(p.id, 12)) : 1) * size * (ax3 ? ax3[2] : 1);
      }
      // a mesh particle's turn about x and y (Separate Axes, degrees a second); z is Babylon's own (the billboard's)
      if (mesh && moving && rsep && p.pkRot) { p.pkRot[0] += valueAt(rsep[0], t, own(p.id, 13)) * D2R * step; p.pkRot[1] += valueAt(rsep[1], t, own(p.id, 14)) * D2R * step; }
      if (p.pkTint) p.color.multiplyToRef(p.pkTint, p.color);
      this.stretch?.(p);
    }
    if (this.calls.size && this.onTrigger) {
      this.onTrigger(ps.filter((p) => this.calls.has(p.id)).map((p) => p.position.clone())); // (in the world in Local space too)
    }
  }

  /** a particle against Collision's planes and colliders (in its own space): the one it met first this step */
  private collide(p: Kept, col: NonNullable<ParticleDef["collision"]>, planes: [Vector3, Vector3][], solids: Solid[], t: number, r: number, step: number) {
    const rad = (p.size * Math.max(Math.abs(p.scale.x), Math.abs(p.scale.y)) * col.radiusScale) / 2, from = p.pkPrev!;
    let f = Infinity; const n = new Vector3();
    for (const [o, pn] of planes) {
      const d0 = (from.x - o.x) * pn.x + (from.y - o.y) * pn.y + (from.z - o.z) * pn.z - rad;
      const d1 = (p.position.x - o.x) * pn.x + (p.position.y - o.y) * pn.y + (p.position.z - o.z) * pn.z - rad;
      if (d0 < 0 || d1 >= 0) continue;
      const k = d0 / (d0 - d1); if (k < f) { f = k; n.copyFrom(pn); }
    }
    for (const s of solids) { const h = hitSolid(s, from, p.position, rad); if (h && h.f < f) { f = h.f; n.copyFrom(h.n); } }
    if (f !== Infinity) {
      const at = Vector3.Lerp(from, p.position, f), vn = Vector3.Dot(p.direction, n);
      const bounce = valueAt(col.bounce, t, own(p.id, 15)), keep = 1 - Math.min(1, Math.max(0, valueAt(col.dampen, t, own(p.id, 16))));
      p.direction.subtractInPlace(n.scale(vn * (1 + bounce))).scaleInPlace(keep);
      p.position.copyFrom(at.addInPlace(p.direction.scale(step * (1 - f))));
      p.age += Math.max(0, valueAt(col.lifetimeLoss, t, r)) * p.lifeTime;
      const sp = p.direction.length();
      if (sp < col.minKillSpeed || sp > col.maxKillSpeed) p.age = p.lifeTime; // gone as Babylon's update next looks
      this.hits.add(p.id);
    }
  }

  /** Max Particle Size: the factor (≤ 1) that keeps a particle at `at` (world) within its share of the viewport's width
   * (Unity measures it on the width: a portrait screen holds them smaller) */
  private fit(p: Particle, at: Vector3, local: Matrix | null, grow = 1) {
    const max = this.def.renderer.maxSize, v = this.viewNow();
    if (max === undefined || !v) return 1;
    const w = p.size * Math.max(Math.abs(p.scale.x), Math.abs(p.scale.y)) * grow;
    let view = v.w;
    if (!v.ortho) { // the width at the particle's depth (its world point: Local space through the emitter)
      if (local) at = Vector3.TransformCoordinatesToRef(at, local, this.tmp);
      view *= Math.max(v.near, (at.x - v.p.x) * v.f.x + (at.y - v.p.y) * v.f.y + (at.z - v.p.z) * v.f.z);
    }
    return w > max * view && w > 0 ? (max * view) / w : 1;
  }
  /** Scaling Mode: the factor the FX object's scale gives the particles' size (Hierarchy: its world scale; Local: its own;
   * absent, Unity's Shape: 1), read once a frame */
  private grown = { frame: -1, k: 1, v: new Vector3(1, 1, 1), r: new Quaternion() };
  /** the FX object it was made for: its scale still counts when the emitter is moved off it to a point (found 2026-12-12:
   * an FX fired at a machine kept its full size whatever its object's scale; Unity moves the object, its scale with it) */
  readonly owner: TransformNode | null;
  /** the emitter moved off its object to a world point, its object's world scale kept (the shape's spread and the
   * particles' start speed scale as they do on the object) */
  detachAt(x: number, y: number, z: number) {
    const e = this.emitter; e.parent = null; e.position.set(x, y, z);
    if (this.owner) { this.owner.computeWorldMatrix(true); e.scaling.copyFrom(this.owner.absoluteScaling); }
  }
  /** back on its object (its own scale then comes through the parent) */
  attach() { const e = this.emitter; if (this.owner && e.parent !== this.owner) { e.parent = this.owner; e.scaling.set(1, 1, 1); } }
  private sizeK() {
    const mode = this.def.main.scalingMode, node = (this.emitter.parent as TransformNode | null) ?? this.owner;
    if (!mode || !node) return 1;
    const sc = this.emitter.getScene(), c = this.grown;
    if (c.frame !== sc.getFrameId()) {
      c.frame = sc.getFrameId();
      const v = mode === "hierarchy" ? (node.computeWorldMatrix(), node.absoluteScaling) : node.scaling;
      c.k = (Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z)) / 3;
      // the scale an axis too, and the frame it is in (the FX object's turn in the world): a mesh particle takes it whole
      c.v.copyFrom(v); node.computeWorldMatrix(); c.r.copyFrom(node.absoluteRotationQuaternion);
    }
    return c.k;
  }
  private ownTexture: Texture | null = null;
  /** the camera as Max Particle Size needs it, once a frame: the orthographic width, or the width per unit of depth, its
   * place and forward axis (no allocation per particle) */
  private view = { frame: -1, ortho: true, w: 0, near: 0, p: new Vector3(), f: new Vector3() };
  private tmp = new Vector3();
  private viewNow() {
    const sc = this.emitter.getScene(), cam = sc.activeCamera, v = this.view;
    if (!cam) return null;
    if (v.frame !== sc.getFrameId()) {
      const eng = cam.getEngine(); v.frame = sc.getFrameId(); v.ortho = cam.mode === 1; v.near = cam.minZ;
      if (v.ortho) v.w = (cam.orthoRight ?? eng.getRenderWidth() / 2) - (cam.orthoLeft ?? -eng.getRenderWidth() / 2);
      else { v.w = 2 * Math.tan(cam.fov / 2) * eng.getAspectRatio(cam); v.p.copyFrom(cam.globalPosition); cam.getDirectionToRef(Vector3.Forward(), v.f); }
    }
    return v;
  }

  /** mesh and flat particles: a copy where each particle is, its size and turn (and its cell) */
  private place() {
    const mi = this.instances, ps = this.sys.particles;
    if (mi) {
      // Local alignment: turned with the FX object; a Horizontal Billboard: the square laid flat, facing up
      // (fired at a point the emitter has no parent: its FX object's turn still counts, found 2026-12-12: a flat Local ring
      // fired at a point stood upright)
      const rd = this.def.renderer, node = (this.emitter.parent as TransformNode | null) ?? this.owner;
      // (drawn after the frame's meshes are evaluated: the world matrices are this frame's, not computed again)
      const by = rd.alignment === "local" && node ? (node.computeWorldMatrix(), node.absoluteRotationQuaternion) : null;
      // Velocity alignment (Unity's, a mesh's): its forward along the particle's velocity, its own 3D turn on top (the drill
      // car's footprints: a tiny start speed ahead of the car lays each along the way it drove)
      const byVel = rd.alignment === "velocity", look = new Quaternion(), dir = new Vector3(), ax = new Vector3(), ay = new Vector3(), worldDir = this.sys.isLocal ? this.emitter.computeWorldMatrix() : null;
      const lay = rd.renderMode === "horizontal" ? LAY : null;
      const [cx, cy] = this.def.textureSheetAnimation.tiles, fits = mi.flat && rd.renderMode === "billboard" && rd.maxSize !== undefined, g = this.sizeK();
      // where each copy is drawn: the particle's position, in the world in Local space too (Babylon keeps the local one apart
      // and moves this with the emitter; turned through the emitter again, a Local mesh particle fired away from the origin
      // was drawn twice as far out and turned)
      const at = (p: Particle) => p.position;
      const n = Math.min(ps.length, mi.buf.length / 16), q = new Quaternion(), sc = new Vector3(), m = new Matrix(), turn3 = !!this.def.main.startRotation3D || !!this.def.rotationOverLifetime.separate;
      // Unity's Scaling Mode on a mesh particle: the FX object's scale an axis, along its own axes (a box scaled 1, 1, 3
      // is three times as long that way), not the three averaged as a billboard takes it
      const gv = this.grown.v, uneven = !mi.flat && (Math.abs(gv.x - gv.y) > 1e-4 || Math.abs(gv.y - gv.z) > 1e-4);
      const stretch = uneven ? (() => { const r = Matrix.Identity(), ri = Matrix.Identity(), k = Matrix.Scaling(Math.abs(gv.x), Math.abs(gv.y), Math.abs(gv.z)); this.grown.r.toRotationMatrix(r); r.transposeToRef(ri); return ri.multiply(k).multiply(r); })() : null, mt = new Matrix();
      for (let i = 0; i < n; i++) {
        const p = ps[i] as Kept;
        // its turn: Unity's 3D (x, y kept here, z Babylon's angle), else about the vertical as before; its size an axis
        if (turn3 && p.pkRot) Quaternion.FromEulerAnglesToRef(p.pkRot[0], p.pkRot[1], p.angle, q);
        else if (mi.flat) Quaternion.FromEulerAnglesToRef(0, 0, p.angle, q); else Quaternion.RotationYawPitchRollToRef(p.angle, 0, 0, q);
        if (lay) lay.multiplyToRef(q, q);
        if (by) by.multiplyToRef(q, q);
        if (byVel) {
          if (worldDir) Vector3.TransformNormalToRef(p.direction, worldDir, dir); else dir.copyFrom(p.direction);
          // the basis: z along the velocity, x = up × z, y = z × x (Babylon's left-handed axes, as Unity's LookRotation)
          if (dir.lengthSquared() > 1e-16) {
            dir.normalize(); Vector3.CrossToRef(Math.abs(dir.y) > 0.999 ? Vector3.Forward() : Vector3.Up(), dir, ax).normalize(); Vector3.CrossToRef(dir, ax, ay);
            Quaternion.RotationQuaternionFromAxisToRef(ax, ay, dir, look); look.multiplyToRef(q, q);
          }
        }
        const gk = stretch ? 1 : g;
        sc.set(p.size * p.scale.x * gk, p.size * p.scale.y * gk, p.size * (p.pkZ ?? p.scale.x) * gk);
        const w = at(p);
        if (fits) { const k = this.fit(p, w, null, g); sc.x *= k; sc.y *= k; }
        if (stretch) { Matrix.ComposeToRef(sc, q, Vector3.ZeroReadOnly, mt); mt.multiplyToRef(stretch, m); m.setTranslation(w); }
        else Matrix.ComposeToRef(sc, q, w, m);
        m.copyToArray(mi.buf, i * 16);
        if (mi.col) { mi.col[i * 4] = p.color.r; mi.col[i * 4 + 1] = p.color.g; mi.col[i * 4 + 2] = p.color.b; mi.col[i * 4 + 3] = p.color.a; }
        // a sheet's cell, its rows from the top (Unity's and Babylon's order): the square's UVs start at the bottom, a glb
        // mesh's at the top (its texture turned over, vScale −1)
        if (mi.cells) { const k = Math.floor(p.cellIndex ?? 0), c = k % cx, r = Math.floor(k / cx) % cy; mi.cells[i * 4] = 1 / cx; mi.cells[i * 4 + 1] = 1 / cy; mi.cells[i * 4 + 2] = c / cx; mi.cells[i * 4 + 3] = mi.flat ? (cy - 1 - r) / cy : r / cy; }
      }
      // the first frame with copies: the buffers set again (a new GPU buffer). The one made with the scene, before the
      // shader warm-up and the first frames, was drawn from no more by then: an FX object's mesh particles built with
      // the scene showed nothing on their first plays (009's stone chunks), one built later did. Was: built again whole
      // on the first fire (Effects.fire)
      if (n && !mi.bound) {
        mi.bound = true;
        mi.mesh.thinInstanceSetBuffer("matrix", mi.buf, 16, false);
        if (mi.col) mi.mesh.thinInstanceSetBuffer("color", mi.col, 4, false);
        if (mi.cells) mi.mesh.thinInstanceSetBuffer("pkCell", mi.cells, 4, false);
      }
      // only the live copies sent to the GPU (the buffers hold Max Particles), nothing while there are none
      if (n || mi.sent) {
        mi.mesh.thinInstancePartialBufferUpdate("matrix", Math.max(1, n), 0);
        if (n) { if (mi.col) mi.mesh.thinInstancePartialBufferUpdate("color", n, 0); if (mi.cells) mi.mesh.thinInstancePartialBufferUpdate("pkCell", n, 0); }
        mi.sent = n;
      }
      // none: the mesh hidden (a thin-instanced mesh with no instances draws itself once), one copy kept, drawn nowhere, so
      // its shader stays the thin-instanced one compiled at the start (with none it would be made again on the next hit)
      if (!n && mi.sent) mi.buf.fill(0, 0, 16);
      mi.mesh.thinInstanceCount = Math.max(1, n); mi.mesh.isVisible = n > 0;
      // the material's shader chosen again once there are copies (chosen with none, it left the colour and cells out)
      if (n && (mi.col || mi.cells) && !mi.shown) { mi.shown = true; (mi.mesh as unknown as { _markSubMeshesAsAttributesDirty(): void })._markSubMeshesAsAttributesDirty(); }
    }
  }

  dispose() { this.unsoft?.(); this.sys.dispose(false); this.anchor?.material?.dispose(); this.anchor?.dispose(); this.unsort?.(); this.emitter.dispose(); this.trails?.dispose(); this.drawing?.remove(); this.disposeCopies(); this.ownTexture?.dispose(); }
  private disposeCopies() {
    const mi = this.instances; if (!mi) return;
    const mt = mi.mesh.material as StandardMaterial | null, t = mt?.diffuseTexture;
    mi.mesh.dispose(false, false); mt?.dispose(false, false);
    if (t && t !== this.sys.particleTexture) t.dispose(); // its own clone (a glb mesh's UVs), the shared texture kept
  }
}

/** Sub Emitters linked by path (Effects, and the edit mode's prefab preview): each system's sub emitters, the systems under
 * it at their paths from it, told to it, and told they emit only so. Its `subs` are added to (Effects empties them first) */
export function linkSubEmitters(objects: Map<string, { def: ParticleDef; ps: Particles }>) {
  for (const [path, o] of objects) {
    const se = o.def.subEmitters;
    if (!se?.enabled) continue;
    se.emitters.forEach((e, index) => {
      const sub = objects.get(`${path}/${e.path}`);
      if (!sub || sub === o) return;
      o.ps.subs.push({ type: e.type, ps: sub.ps, inherit: e.inherit, ownDuration: e.ownDuration, probability: e.probability, index }); sub.ps.triggered = true;
    });
  }
}
