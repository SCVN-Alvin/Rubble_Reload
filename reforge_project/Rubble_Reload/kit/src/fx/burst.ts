// Kit (lifted from v2's fx/particles.ts). Billboard bursts on Babylon's ParticleSystem that can be fired at any world
// point (one system, many places in a frame: each burst queues its centre, the start-position hook hands them out), the
// option set that maps Unity's particle modules (life, size, speed, gravity, colour and size over lifetime, limit
// velocity, texture sheets), and mesh chunks on a SolidParticleSystem (v2's FX_Rock_Hit "Stone" behaviour). The
// project's effects (which textures, which values) build on these.
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import "@babylonjs/core/Particles/particleSystemComponent";
import "@babylonjs/core/Shaders/particles.vertex";
import "@babylonjs/core/Shaders/particles.fragment";
import { SolidParticleSystem } from "@babylonjs/core/Particles/solidParticleSystem";
import type { SolidParticle } from "@babylonjs/core/Particles/solidParticle";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Material } from "@babylonjs/core/Materials/material";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";

export const G = 9.81;
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export interface PsOptions {
  tex: string; capacity: number; add?: boolean; sheet?: [cols: number, rows: number, animate: boolean];
  life: [number, number]; size: [number, number]; power: [number, number]; gravity?: number;
  colors: [Color4, Color4]; dead?: Color4; sizeCurve?: [number, number][]; spin?: [number, number]; stretch?: boolean; rate?: number;
  /** colour over lifetime as (t, colour for colors[0], colour for colors[1]) — Unity multiplies start colour × gradient */
  colorGrad?: [number, Color4, Color4][];
  /** Unity's Limit Velocity: speed limit (min, max) and dampen (fraction of the excess removed per frame) */
  limit?: [number, number]; damp?: number;
  /** Unity's 3D start size: the height as a multiple of the size (min, max) */
  scaleY?: [number, number];
}

/** Unity's Shape module: where particles start and which way they go, in a frame whose Y is the shape's axis (`frame`, a
 * rotation local → world; none: the world's). Sphere, Hemisphere and Cone start in a ball of `radius` (Sphere and
 * Hemisphere send them any way / any way up, Cone within `angle` degrees of the axis); Box starts them in a box of `box`
 * (x y z) and sends them along the axis; Circle on a disc of `radius` across the axis, over `arc` degrees, outward; Edge
 * on a line 2 × `radius` long across the axis, along the axis */
export type ShapeType = "sphere" | "hemisphere" | "cone" | "box" | "circle" | "edge";
export interface EmitShape { type: ShapeType; radius: number; angle?: number; box?: [number, number, number]; arc?: number; frame?: Matrix }

/** one start point (an offset from the shape's centre) and direction of a shape, in world axes */
export function sampleShape(sh: EmitShape): { off: Vector3; dir: Vector3 } {
  let off: Vector3, dir: Vector3;
  const ball = () => randomUnit(false).scaleInPlace(Math.cbrt(Math.random()) * sh.radius);
  switch (sh.type) {
    case "box": { const b = sh.box ?? [1, 1, 1]; off = new Vector3(rnd(-0.5, 0.5) * b[0], rnd(-0.5, 0.5) * b[1], rnd(-0.5, 0.5) * b[2]); dir = new Vector3(0, 1, 0); break; }
    case "circle": { const a = Math.random() * ((sh.arc ?? 360) * Math.PI / 180), r = Math.sqrt(Math.random()) * sh.radius; dir = new Vector3(Math.cos(a), 0, Math.sin(a)); off = dir.scale(r); break; }
    case "edge": off = new Vector3(rnd(-1, 1) * sh.radius, 0, 0); dir = new Vector3(0, 1, 0); break;
    case "cone": off = ball(); dir = inCone(new Vector3(0, 1, 0), sh.angle ?? 25); break;
    default: off = ball(); dir = randomUnit(sh.type === "hemisphere");
  }
  if (sh.frame) { off = Vector3.TransformNormal(off, sh.frame); dir = Vector3.TransformNormal(dir, sh.frame).normalize(); }
  return { off, dir };
}

/** a ParticleSystem whose bursts can be fired at any world point */
export class Burst {
  readonly sys: ParticleSystem;
  private queue: { p: Vector3; n: number; r: number; up: boolean; dir?: Vector3; cone?: number; tag?: unknown; shape?: EmitShape }[] = [];
  private next: Vector3 | null = null; // a shape's direction for the particle just placed
  private up = false;
  private dir: Vector3 | undefined; private cone = 0;

  constructor(scene: Scene, name: string, textures: (n: string) => Texture, o: PsOptions) {
    const s = new ParticleSystem(name, o.capacity, scene);
    s.particleTexture = textures(o.tex);
    s.blendMode = o.add ? ParticleSystem.BLENDMODE_ADD : ParticleSystem.BLENDMODE_STANDARD;
    s.emitter = Vector3.Zero();
    s.minLifeTime = o.life[0]; s.maxLifeTime = o.life[1];
    s.minSize = o.size[0]; s.maxSize = o.size[1];
    s.minEmitPower = o.power[0]; s.maxEmitPower = o.power[1];
    s.gravity = new Vector3(0, -(o.gravity ?? 0) * G, 0);
    s.color1 = o.colors[0]; s.color2 = o.colors[1]; s.colorDead = o.dead ?? new Color4(o.colors[0].r, o.colors[0].g, o.colors[0].b, 0);
    if (o.sizeCurve) for (const [t, k] of o.sizeCurve) s.addSizeGradient(t, k * o.size[0], k * o.size[1]);
    if (o.colorGrad) for (const [t, a, b] of o.colorGrad) s.addColorGradient(t, a, b);
    if (o.limit) { s.addLimitVelocityGradient(0, o.limit[0], o.limit[1]); s.addLimitVelocityGradient(1, o.limit[0], o.limit[1]); s.limitVelocityDamping = 1 - (o.damp ?? 0); }
    if (o.spin) { s.minInitialRotation = 0; s.maxInitialRotation = Math.PI * 2; s.minAngularSpeed = o.spin[0]; s.maxAngularSpeed = o.spin[1]; }
    if (o.sheet) sheet(s, o.sheet, true);
    if (o.stretch) s.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
    if (o.scaleY) { s.minScaleY = o.scaleY[0]; s.maxScaleY = o.scaleY[1]; }
    s.emitRate = o.rate ?? 0;
    s.manualEmitCount = o.rate ? -1 : 0;
    s.startPositionFunction = (_m, pos, particle) => {
      const b = this.queue[0];
      if (!b) return;
      (particle as unknown as { pkTag?: unknown }).pkTag = b.tag;
      if (b.shape) { const { off, dir } = sampleShape(b.shape); pos.set(b.p.x + off.x, b.p.y + off.y, b.p.z + off.z); this.next = dir; }
      else {
        const v = randomUnit(false).scaleInPlace(Math.cbrt(Math.random()) * b.r);
        pos.set(b.p.x + v.x, b.p.y + v.y, b.p.z + v.z);
        this.up = b.up; this.dir = b.dir; this.cone = b.cone ?? 0; this.next = null;
      }
      if (--b.n <= 0) this.queue.shift();
    };
    s.startDirectionFunction = (_m, dir) => { const v = this.next ?? (this.dir ? inCone(this.dir, this.cone) : randomUnit(this.up)); dir.set(v.x, v.y, v.z); };
    s.start();
    this.sys = s;
  }

  /** n particles from p (sphere radius r); `up` restricts directions to the upper hemisphere; `dir` with `cone` (half
   * angle, degrees) sends them out in a cone around a direction instead (Unity's Cone shape: a muzzle's fire); `tag` is
   * kept on each particle (pkTag), so a project can find and move the particles of one source (Unity's Local space) */
  emit(p: Vector3, n: number, r = 0, up = false, dir?: Vector3, cone = 0, tag?: unknown) {
    if (n <= 0) return;
    this.queue.push({ p: p.clone(), n, r, up, dir: dir?.clone(), cone, tag });
    this.sys.manualEmitCount = Math.max(0, this.sys.manualEmitCount) + n;
  }

  /** n particles from p through a shape (Unity's Shape module) */
  emitShape(p: Vector3, n: number, shape: EmitShape, tag?: unknown) {
    if (n <= 0) return;
    this.queue.push({ p: p.clone(), n, r: 0, up: false, tag, shape });
    this.sys.manualEmitCount = Math.max(0, this.sys.manualEmitCount) + n;
  }
}

/** a texture-sheet animation; the cell size is known only once the texture has loaded */
function sheet(s: ParticleSystem, [c, r, animate]: [number, number, boolean], loop: boolean) {
  s.isAnimationSheetEnabled = true;
  s.startSpriteCellID = 0; s.endSpriteCellID = c * r - 1; s.spriteRandomStartCell = !animate; s.spriteCellChangeSpeed = animate ? 1 : 0; s.spriteCellLoop = animate && loop;
  const t = s.particleTexture as Texture;
  const apply = () => { const z = t.getSize(); s.spriteCellWidth = z.width / c; s.spriteCellHeight = z.height / r; };
  if (t.isReady()) apply(); else t.onLoadObservable.addOnce(apply);
}

/** a random unit vector within `deg` degrees of the unit vector d */
export function inCone(d: Vector3, deg: number): Vector3 {
  const c = Math.cos((deg * Math.PI) / 180), z = rnd(c, 1), a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - z * z);
  // a frame around d
  const t = Math.abs(d.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u = Vector3.Cross(d, t).normalize(), w = Vector3.Cross(d, u);
  return d.scale(z).addInPlace(u.scale(r * Math.cos(a))).addInPlace(w.scale(r * Math.sin(a)));
}

export function randomUnit(up: boolean): Vector3 {
  const z = up ? Math.random() : rnd(-1, 1), a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - z * z);
  return new Vector3(r * Math.cos(a), z, r * Math.sin(a));
}

/** FX_Rock_Hit's "Stone" system: SM_Stone4_Pieces mesh particles (lookup in the prefab at bf94ef9): burst 15 from a
 * sphere r 0.49, speed 20–30, gravity ×7, limit velocity 1 with dampen 0.2 (they burst ~2 u out and then sink
 * slowly), life 0.6 s, random start rotation spinning 2π/s → 0, size held then shrunk (silver 0.62→0.81, gold 0.5→1).
 * Sizes 1.5–2 / 2–2.5 at 0.75 scale: at full scale our piece meshes read larger than the Playworks build's shards */
export interface ChunkSpec { scale: [number, number]; shrink: [number, number] }
const CHUNK_LIFE = 0.6, CHUNK_GRAVITY = 7 * G, CHUNK_LIMIT = 1, CHUNK_DAMP = 0.2;
export class Chunks {
  readonly sps: SolidParticleSystem;
  private vel: Vector3[] = [];
  private spin: Vector3[] = [];
  private life: number[] = [];
  private base: number[] = [];
  private next = 0;
  private live = 0;

  constructor(scene: Scene, pieces: Mesh[], material: Material, count: number, private spec: ChunkSpec) {
    this.sps = new SolidParticleSystem("chunks:" + material.name, scene, { updatable: true, isPickable: false });
    const per = Math.ceil(count / pieces.length);
    for (const m of pieces) this.sps.addShape(m, per);
    const mesh = this.sps.buildMesh();
    mesh.flipFaces(false); // the FX library's piece meshes come in with reversed winding (their inside faces showed, dark)
    mesh.material = material;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.setEnabled(false); // drawn only while chunks fly (a draw a frame per system otherwise)
    for (const p of this.sps.particles) { p.isVisible = false; this.vel.push(new Vector3()); this.spin.push(new Vector3()); this.life.push(0); this.base.push(1); }
    this.sps.setParticles();
  }

  emit(at: Vector3, n: number) {
    const ps = this.sps.particles;
    this.sps.mesh.setEnabled(true);
    for (let i = 0; i < n; i++) {
      const k = (this.next = (this.next + 7) % ps.length); // hop through the shapes
      const p = ps[k];
      p.isVisible = true;
      const d = randomUnit(false);
      p.position.set(at.x + d.x * 0.49 * Math.random(), at.y + d.y * 0.49 * Math.random(), at.z + d.z * 0.49 * Math.random());
      this.vel[k].copyFrom(d).scaleInPlace(rnd(20, 30));
      p.rotation.set(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28));
      this.spin[k].copyFrom(randomUnit(false)).scaleInPlace(Math.PI * 2);
      this.base[k] = rnd(this.spec.scale[0], this.spec.scale[1]);
      p.scaling.setAll(this.base[k]);
      if (this.life[k] <= 0) this.live++;
      this.life[k] = CHUNK_LIFE;
    }
  }

  update(dt: number) {
    if (this.live === 0) return;
    const [s0, s1] = this.spec.shrink;
    const keep = Math.pow(1 - CHUNK_DAMP, dt * 60); // dampen per 60 Hz frame
    this.sps.particles.forEach((p: SolidParticle, k) => {
      if (!p.isVisible) return;
      this.life[k] -= dt;
      if (this.life[k] <= 0) { p.isVisible = false; if (--this.live === 0) this.sps.mesh.setEnabled(false); return; }
      const v = this.vel[k];
      v.y -= CHUNK_GRAVITY * dt;
      const sp = v.length();
      if (sp > CHUNK_LIMIT) v.scaleInPlace((CHUNK_LIMIT + (sp - CHUNK_LIMIT) * keep) / sp);
      p.position.addInPlace(v.scale(dt));
      const age = 1 - this.life[k] / CHUNK_LIFE;
      const w = 1 - age; // angular velocity 2π → 0 over the life
      p.rotation.addInPlace(this.spin[k].scale(dt * w));
      const sz = age <= s0 ? 1 : age >= s1 ? 0.017 : 1 - (1 - 0.017) * (age - s0) / (s1 - s0);
      p.scaling.setAll(this.base[k] * sz);
    });
    this.sps.setParticles();
  }
}

