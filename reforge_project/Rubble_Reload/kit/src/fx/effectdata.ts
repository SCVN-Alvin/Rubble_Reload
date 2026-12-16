// Kit (D-081 step 3). Effects and camera moves as data, so the game plays them and the edit mode previews and tunes the
// same numbers: a burst of billboard particles, and a staged camera look at a layout node (wait, move there, hold, move
// back; the kit's CameraShot). A burst is either an FX object, a layout node with `particles` (Unity's GameObject with a
// Particle System: it plays where the node is, or where the code says, its cone turned with it; named FX_…), or an
// effect of the project's assets/effects.json fired at a point the code gives (the edit mode turns those into objects). The game calls fire() / move(), or start() / stop() for a burst
// with a rate (a loop); awake() starts the FX objects' loops (Unity's Play On Awake); the render loop calls update() and
// reads focus() to blend the follow target toward the look (scene/start.ts does all three).
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Burst, type EmitShape, type ShapeType } from "./burst";
import { Particles, linkSubEmitters } from "./particles";
import { fromBurst, isParticleDef, type ParticleDef } from "./particledef";
import type { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import { CameraShot } from "../systems/camshot";
import type { World } from "../scene/world";
import { Particle } from "@babylonjs/core/Particles/particle";
import { layerRank } from "../scene/sorting";

/** `run` with the same random numbers every time for this name (Math.random a seeded generator, the particles' ids
 * from a fixed start: the kit hashes a particle's id for its own randoms), then both as they were: the edit mode's
 * Resimulate and Playback Time drag draw the same effect each time, as Unity's Random Seed does */
function seeded(name: string, run: () => void) {
  let a = 2166136261;
  for (let i = 0; i < name.length; i++) a = Math.imul(a ^ name.charCodeAt(i), 16777619);
  const random = Math.random, P = Particle as unknown as { _Count: number }, count = P._Count;
  Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  P._Count = 1e9;
  try { run(); } finally { Math.random = random; P._Count = count; }
}

type RGBA = [number, number, number, number];
/** one burst: Unity's particle values (life and size in s and u, power in u/s, gravity as a multiple of g, colours r g b a).
 * The optional keys are Unity's modules, each off when absent (fx/burst.ts PsOptions does the work) */
export interface BurstDef {
  tex: string; capacity: number; add?: boolean;
  life: [number, number]; size: [number, number]; power: [number, number]; gravity?: number;
  color1: RGBA; color2: RGBA;
  count: number; radius: number;
  /** Unity's Shape (fx/burst.ts EmitShape); absent: Cone when `cone` is set, Hemisphere when `up`, else Sphere (older data) */
  shape?: ShapeType;
  /** Hemisphere without `shape` (older data) */
  up?: boolean;
  /** the burst starts this far above the point it is fired at (a burst inside the ground is hidden by it) */
  height: number;
  /** Emission, Rate over Time: particles per second while the effect is started (a loop) */
  rate?: number;
  /** the shape's axis, x y z (default straight up), turned with the FX object; Cone: the half angle in degrees; Box: its
   * size; Circle: the arc in degrees */
  cone?: number; dir?: [number, number, number]; box?: [number, number, number]; arc?: number;
  /** 3D Start Size: the height as a multiple of the size (min, max) */
  scaleY?: [number, number];
  /** Rotation: a random start angle and an angular velocity in degrees per second (min, max) */
  spin?: [number, number];
  /** Size over Lifetime: (time 0..1, multiple of the start size) keys */
  sizeCurve?: [number, number][];
  /** Color over Lifetime: (time 0..1, colour A, colour B) keys, in place of Color A / B; `dead` the colour a particle
   * fades to without it (default: colour A, transparent) */
  colorGrad?: [number, RGBA, RGBA][]; dead?: RGBA;
  /** Limit Velocity over Lifetime: the speed limit (min, max) and the dampen (the share of the excess removed a frame) */
  limit?: [number, number]; damp?: number;
  /** Texture Sheet Animation: the texture as a grid of cells, played through or one picked at random */
  sheet?: { cols: number; rows: number; animate: boolean };
  /** Renderer, Stretched Billboard: stretched along the velocity */
  stretch?: boolean;
  /** an FX object's loop starts with the game (Unity's Play On Awake); false: the code starts it */
  awake?: boolean;
}
export interface EffectDef { name: string; note: string; burst: BurstDef }
/** a staged camera look at a layout node; `zoom` widens the view at full weight (ortho size units) */
export interface MoveDef { name: string; note: string; target: string; wait: number; move: number; hold: number; back: number; zoom: number }
export interface EffectFile { effects: EffectDef[]; moves: MoveDef[] }

const c4 = (c: number[]) => new Color4(c[0], c[1], c[2], c[3] ?? 1);
const D2R = Math.PI / 180;
const byTime = <T extends [number, ...unknown[]]>(keys: T[]) => [...keys].sort((a, b) => a[0] - b[0]);

/** a burst's shape, older data read as it played (`cone` set: Cone, `up`: Hemisphere, else Sphere) */
export const shapeOf = (b: BurstDef): ShapeType => b.shape ?? (b.cone !== undefined ? "cone" : b.up ? "hemisphere" : "sphere");
/** the burst's shape in world axes: its axis (`dir`) turned by the node it sits on (an FX object) */
export function shapeIn(b: BurstDef, node?: TransformNode): EmitShape {
  const d = b.dir ?? [0, 1, 0], axis = new Vector3(d[0], d[1], d[2]).normalize();
  // the rotation that takes Y to the axis (about Y × axis), then the node's turn
  const c = Vector3.Cross(Vector3.Up(), axis), dot = Vector3.Dot(Vector3.Up(), axis);
  const align = c.lengthSquared() < 1e-8 ? (dot > 0 ? Quaternion.Identity() : Quaternion.RotationAxis(Vector3.Right(), Math.PI)) : Quaternion.RotationAxis(c.normalize(), Math.acos(Math.max(-1, Math.min(1, dot))));
  const q = node ? (node.absoluteRotationQuaternion ?? Quaternion.Identity()).multiply(align) : align;
  const frame = new Matrix(); q.toRotationMatrix(frame);
  return { type: shapeOf(b), radius: b.radius, angle: b.cone, box: b.box, arc: b.arc, frame };
}

export class Effects {
  private bursts = new Map<string, Burst>();
  private shot: CameraShot | null = null;
  /** the FX objects by path: their node, their particles (the layout's own object, edited in place) and the system playing them */
  private objects = new Map<string, { node: TransformNode; def: ParticleDef; ps: Particles; follow?: () => Vector3; on?: boolean }>();
  /** the game has started (awake): from then on an FX object that becomes active plays (Play On Awake), one turned off stops */
  private awoken = false;
  /** a pool (Unity's): an FX object fired while its particles still live plays a copy of it instead (it and the FX objects
   * under it, each built again on its node), at most COPIES of them by its root's path; past that the oldest plays again.
   * Without them a second fire wiped the first (Particles.restart resets its system): three blocks breaking within a
   * burst's life showed one */
  static readonly COPIES = 4;
  private copies = new Map<string, { at: number; members: Map<string, Particles> }[]>();
  private clock = 0;
  /** effects.json's started loops by name: from where, the share of a particle carried */
  private loops = new Map<string, { def: BurstDef; at: () => Vector3; carry: number }>();

  constructor(private scene: Scene, private textures: (name: string) => Texture, readonly file: EffectFile, private world: World) {
    for (const e of file.effects) this.build(e.name, e.burst);
    for (const p of world.placed) {
      // an FX object of the layout, or one inside a prefab's instance (its node as the prefab gives it: a VFX from the
      // Asset Library is a prefab of FX objects; before, an FX object put into a prefab stopped playing)
      const node = world.nodes.get(p.path), src = p.source ?? (p.prefabNode && p.particles ? p : undefined);
      if (!src?.particles || !node) continue;
      // the older burst format becomes Unity's layout here, in the layout's own object (the edit mode saves it so)
      if (!isParticleDef(src.particles)) src.particles = fromBurst(src.particles);
      this.objects.set(p.path, { node, def: src.particles, ps: new Particles(scene, p.path, src.particles, textures, node, this.mesh) });
    }
    this.link();
  }

  /** a mesh particle's mesh: the scene's mesh of that name (not the edit mode's, nor another effect's) */
  // of the meshes of that name, one shown with a material first (a hidden template a glb's copies come from may have none)
  private mesh = (name: string) => {
    const all = this.scene.meshes.filter((m) => m.name === name && !/^(fx|edit):/.test(m.name));
    return all.find((m) => m.material && m.isEnabled()) ?? all.find((m) => m.material) ?? all[0] ?? null;
  };
  /** Sub Emitters: each FX object's sub emitters (FX objects under it, by their path from it) told to it, and told they
   * emit only so; Collision's planes (layout nodes by path) told to it */
  private link() {
    for (const [, o] of this.objects) { o.ps.subs = []; o.ps.triggered = false; o.ps.planes = (o.def.collision?.planes ?? []).flatMap((q) => this.world.nodes.get(q) ?? []);
      // Collision World: the scene's solid colliders on its layers (Unity leaves triggers out)
      const c = o.def.collision, mask = c?.collidesWith ?? -1;
      o.ps.colliders = c?.enabled && c.type === "world" && c.sceneColliders ? this.world.layout.zones.flatMap((z) => {
        const node = this.world.nodes.get(z.path), placed = this.world.byPath.get(z.path);
        if (z.trigger || !z.enabled || !node || !placed || ((mask >>> 0) & (1 << z.layer)) === 0) return [];
        // the zone's own frame (pos, rot, scl as the layout keeps it) relative to its node's place in the layout
        const rel = Matrix.Compose(new Vector3(z.scl[0], z.scl[1], z.scl[2]), new Quaternion(z.rot[0], z.rot[1], z.rot[2], z.rot[3]), new Vector3(z.pos[0], z.pos[1], z.pos[2])).multiply(placed.world.clone().invert());
        return [{ node, rel, center: z.center, ...(z.size ? { size: z.size } : {}), ...(z.radius !== undefined ? { radius: z.radius } : {}) }];
      }) : [];
      // the Trigger module's colliders: every zone of those paths (triggers or not)
      const tg = o.def.trigger;
      o.ps.triggerColliders = tg?.enabled ? tg.colliders.flatMap((path) => this.world.layout.zones.filter((z) => z.path === path).flatMap((z) => {
        const node = this.world.nodes.get(z.path), placed = this.world.byPath.get(z.path);
        if (!node || !placed) return [];
        const rel = Matrix.Compose(new Vector3(z.scl[0], z.scl[1], z.scl[2]), new Quaternion(z.rot[0], z.rot[1], z.rot[2], z.rot[3]), new Vector3(z.pos[0], z.pos[1], z.pos[2])).multiply(placed.world.clone().invert());
        return [{ node, rel, center: z.center, ...(z.size ? { size: z.size } : {}), ...(z.radius !== undefined ? { radius: z.radius } : {}) }];
      })) : []; }
    linkSubEmitters(this.objects);
  }

  private build(key: string, b: BurstDef) {
    this.bursts.get(key)?.sys.dispose(false); // the texture is shared through Materials (disposing it blanked every rebuilt effect)
    this.bursts.set(key, new Burst(this.scene, "fx:" + key, this.textures, {
      tex: b.tex, capacity: b.capacity, add: b.add, life: b.life, size: b.size, power: b.power, gravity: b.gravity, colors: [c4(b.color1), c4(b.color2)],
      scaleY: b.scaleY, spin: b.spin && [b.spin[0] * D2R, b.spin[1] * D2R], sizeCurve: b.sizeCurve && byTime(b.sizeCurve),
      colorGrad: b.colorGrad && byTime(b.colorGrad).map(([t, a, c]) => [t, c4(a), c4(c)]), dead: b.dead && c4(b.dead),
      limit: b.limit, damp: b.damp, sheet: b.sheet && [b.sheet.cols, b.sheet.rows, b.sheet.animate], stretch: b.stretch,
    }));
  }

  /** an FX object by path or by its name (the last part of the path) */
  private object(name: string) {
    const o = this.objects.get(name);
    if (o) return { path: name, ...o, o };
    const e = [...this.objects.entries()].find(([p]) => p.slice(p.lastIndexOf("/") + 1) === name);
    return e ? { path: e[0], ...e[1], o: e[1] } : null;
  }
  private effect(name: string) { return this.file.effects.find((x) => x.name === name) ?? null; }
  /** what a name plays: an FX object (by path or name), an effect of effects.json, or nothing */
  has(name: string): "object" | "effect" | null { return this.object(name) ? "object" : this.effect(name) ? "effect" : null; }

  /** the FX objects' paths (the edit mode lists and previews them) */
  get objectPaths() { return [...this.objects.keys()]; }
  /** an FX object and the FX objects under it (Unity's Play / Stop with its children), by path */
  family(name: string): string[] { const f = this.object(name); return f ? [...this.objects.keys()].filter((p) => p === f.path || p.startsWith(f.path + "/")) : []; }
  private each(name: string, fn: (o: { node: TransformNode; def: ParticleDef; ps: Particles; follow?: () => Vector3 }) => void) { for (const p of this.family(name)) fn(this.objects.get(p)!); }

  /** the numbers of an effect or an FX object changed (the edit mode): build it again (an FX object keeps playing) */
  rebuild(name: string) {
    const f = this.object(name);
    if (f) {
      this.dropCopies(f.path);
      const was = f.ps.playing, ps = new Particles(this.scene, f.path, f.def, this.textures, f.node, this.mesh);
      if (f.ps.emitter.parent !== f.node) { const q = f.ps.emitter.position; ps.detachAt(q.x, q.y, q.z); }
      f.ps.dispose(); f.o.ps = ps;
      this.link();
      if (was) ps.restart();
      return;
    }
    const e = this.effect(name);
    if (e) this.build(e.name, e.burst);
  }

  /** an FX object's emitter where the code says (`at`: there, its shape's offset kept), or back on the object */
  private place(o: { node: TransformNode; def: ParticleDef; ps: Particles }, at?: Vector3) {
    const e = o.ps.emitter, sp = o.def.shape.position;
    if (at) o.ps.detachAt(at.x + sp[0], at.y + sp[1], at.z + sp[2]);
    else if (e.parent !== o.node) { o.ps.attach(); e.position.set(sp[0], sp[1], sp[2]); }
  }

  private emit(key: string, b: BurstDef, at: Vector3, n: number, by?: TransformNode) {
    this.bursts.get(key)?.emitShape(at.add(new Vector3(0, b.height, 0)), n, shapeIn(b, by));
  }

  /** Unity's TriggerSubEmitter for an FX object (its path): that manual sub emitter (its index in Sub Emitters' list) emits
   * at every live particle as the object's next step ends; false when there is no such object */
  triggerSubEmitter(path: string, index: number): boolean { const o = this.objects.get(path); if (!o) return false; o.ps.triggerSubEmitter(index); return true; }
  /** play an FX object from its start (a one-shot's bursts go off), at `at` when the code gives a point, else where it is;
   * an effect of effects.json: one burst at `at`, its shape's axis turned with `by` when given (a muzzle: the shot goes
   * the barrel's way) */
  fire(name: string, at?: Vector3, by?: TransformNode) {
    const f = this.object(name);
    if (f) {
      // with its children (each where it sits from the root: at the point when one is given); a copy when it is still busy
      const fam = this.family(f.path), own = new Map(fam.map((q) => [q, this.objects.get(q)!.ps] as const));
      const set = this.busy(own) ? this.copyFor(f.path, fam) : own, root = f.o.node.getAbsolutePosition();
      for (const q of fam) {
        const o = this.objects.get(q)!, ps = set.get(q)!, e = ps.emitter, sp = o.def.shape.position;
        if (ps === o.ps) o.follow = undefined;
        if (at) { const off = o === f.o ? Vector3.Zero() : o.node.getAbsolutePosition().subtract(root); ps.detachAt(at.x + off.x + sp[0], at.y + off.y + sp[1], at.z + off.z + sp[2]); }
        else if (e.parent !== o.node) { e.parent = o.node; e.scaling.set(1, 1, 1); e.position.set(sp[0], sp[1], sp[2]); }
        ps.restart();
      }
      return;
    }
    const e = this.effect(name);
    if (e && at) this.emit(e.name, e.burst, at, e.burst.count, by);
  }

  /** any of them playing (emitting, its delay running, or particles alive) */
  private busy(m: Map<string, Particles>) { for (const ps of m.values()) if (ps.playing || ps.alive > 0) return true; return false; }
  /** a free copy of the family under `root` (made when there are fewer than COPIES; else the one played longest ago) */
  private copyFor(root: string, fam: string[]): Map<string, Particles> {
    const list = this.copies.get(root) ?? []; this.copies.set(root, list);
    const free = list.find((c) => !this.busy(c.members));
    if (free) { free.at = this.clock; return free.members; }
    if (list.length >= Effects.COPIES) { const old = list.reduce((a, b) => (b.at < a.at ? b : a)); old.at = this.clock; return old.members; }
    const members = new Map<string, Particles>(), pathOf = new Map([...this.objects].map(([q, o]) => [o.ps, q] as const));
    for (const q of fam) { const o = this.objects.get(q)!; members.set(q, new Particles(this.scene, `${q}#${list.length + 1}`, o.def, this.textures, o.node, this.mesh)); }
    // its colliders and planes as the original's; its sub emitters its own copies
    for (const [q, ps] of members) {
      const o = this.objects.get(q)!.ps;
      ps.planes = o.planes; ps.colliders = o.colliders; ps.triggerColliders = o.triggerColliders; ps.triggered = o.triggered;
      ps.subs = o.subs.map((x) => ({ ...x, ps: members.get(pathOf.get(x.ps) ?? "") ?? x.ps }));
    }
    list.push({ at: this.clock, members });
    return members;
  }
  /** the copies of the families an FX object belongs to, thrown away (its numbers changed: the next fire makes them anew) */
  private dropCopies(path: string) {
    for (const [root, list] of this.copies) if (path === root || path.startsWith(root + "/") || root.startsWith(path + "/")) { for (const c of list) for (const ps of c.members.values()) ps.dispose(); this.copies.delete(root); }
  }
  /** how many copies an FX object's family has now (the pool's size: a test, the edit mode) */
  copiesOf(name: string) { const f = this.object(name); return f ? this.copies.get(f.path)?.length ?? 0 : 0; }

  /** play (an FX object: Unity's Play, following `at` when it is a function; an effect: its rate until stop(), from `at`);
   * false when there is nothing to play (an effect without a rate) */
  start(name: string, at?: Vector3 | (() => Vector3)): boolean {
    const f = this.object(name);
    if (f) { f.o.follow = typeof at === "function" ? at : undefined; this.place(f.o, typeof at === "function" ? at() : at); this.each(name, (o) => o.ps.play()); return true; }
    const e = this.effect(name);
    if (!e?.burst.rate || !at) return false;
    const p = typeof at === "function" ? at : (() => { const c = at.clone(); return () => c; })();
    this.loops.set(e.name, { def: e.burst, at: p, carry: 0 });
    return true;
  }
  /** an FX object from its start, playing (the edit mode's selection) */
  restart(name: string) { const f = this.object(name); if (f) { this.place(f.o); this.each(name, (o) => o.ps.restart()); } }
  /** Unity's Stop: no new particles, the live ones finish (its children too) */
  stop(name: string) { const f = this.object(name); if (f) { this.each(name, (o) => o.ps.stop()); for (const c of this.copies.get(f.path) ?? []) for (const ps of c.members.values()) ps.stop(); } else this.loops.delete(name); }
  /** playing: it or one of its children */
  started(name: string) { const f = this.object(name); return f ? this.family(name).some((p) => this.objects.get(p)!.ps.playing) : this.loops.has(name); }
  /** the edit mode's Resimulate: it and its children from the start, played through to `time` s at once (capped at 5 s).
   * A hair of a step first emits the start's bursts (Babylon makes new particles at a step's end), then `time` in steps of
   * up to 0.02 s (Unity's Simulate steps so: what depends on the step, a speed-squared drag, comes out as Unity's), the last
   * one cut to fit: the start's particles are `time` old, as Unity's Simulate leaves them */
  resimulate(name: string, time: number, cap = 5) {
    const f = this.object(name); if (!f) return;
    seeded(name, () => {
      this.restart(name);
      const all = this.family(name).map((p) => this.objects.get(p)!.ps), end = Math.min(cap, time);
      for (const ps of all) ps.advance(1e-4);
      for (let t = 0; t < end - 1e-6; ) { const dt = Math.min(0.02, end - t); for (const ps of all) ps.advance(dt); t += dt; }
    });
  }
  /** the edit mode's Playback Time dragged: it and its children played through again to where its clock (the panel's
   * Playback Time, after its Start Delay) reads `time` s, up to 10 s; held there (paused). Every run from the start draws
   * the same particles (resimulate's fixed seed), so a drag back and forth scrubs one effect, as Unity's does */
  seek(name: string, time: number, speed: number) {
    const f = this.object(name); if (!f) return;
    const delay = Math.max(0, f.o.def.main.startDelay);
    this.resimulate(name, Math.max(0, time) + delay, 10 + delay);
    this.playback(name, true, speed);
  }
  /** the edit mode's Particle Effect panel: pause / go on and the Playback Speed, for it and its children */
  playback(name: string, paused: boolean, speed: number) { this.each(name, (o) => o.ps.setPlayback(paused, speed)); }
  /** the particle system an effect or FX object draws with (the edit mode outlines its particles), or null */
  system(name: string): ParticleSystem | null { const f = this.object(name); return f ? f.ps.sys : this.bursts.get(name)?.sys ?? null; }
  /** the particles alive in it and its children */
  aliveIn(name: string) { return this.family(name).reduce((n, p) => n + this.objects.get(p)!.ps.alive, 0); }
  /** an FX object's emitter (its shape's frame), or null */
  emitterOf(name: string) { return this.object(name)?.ps.emitter ?? null; }
  /** how many particles are alive now, the system's clock (s), and how fast particles age (1: lifetimes in seconds;
   * effects.json's older bursts run at Babylon's default 0.6) */
  stats(name: string) {
    const f = this.object(name);
    if (f) return { alive: f.ps.alive, time: f.ps.time, ageRate: 1 };
    const sys = this.bursts.get(name)?.sys;
    return { alive: sys ? sys.getActiveCount() : 0, time: 0, ageRate: sys ? sys.updateSpeed * 60 : 1 };
  }

  /** the game starts: every active FX object with Play On Awake plays */
  awake() { this.awoken = true; for (const [, o] of this.objects) { o.on = o.node.isEnabled(); if (o.def.main.playOnAwake && o.on) o.ps.restart(); } }
  /** Unity's OnEnable / OnDisable: an FX object turned on in play (a machine's soap while it works) plays when it has Play
   * On Awake; turned off, its particles go with it */
  private follows() {
    for (const [, o] of this.objects) {
      const on = o.node.isEnabled(); if (on === o.on) continue; o.on = on;
      if (on) { if (o.def.main.playOnAwake) o.ps.restart(); } else { o.ps.stop(); o.ps.sys.reset(); }
    }
  }

  /** start a camera move (the numbers are read now, so a tuned value applies to the next play); false when the target is missing */
  move(name: string): boolean {
    const m = this.file.moves.find((x) => x.name === name), node = m && this.world.nodes.get(m.target);
    if (!m || !node) return false;
    this.shot = new CameraShot(node.getAbsolutePosition().clone(), { wait: m.wait, move: m.move, hold: m.hold, back: m.back }, {}, m.zoom);
    return true;
  }

  update(dt: number) {
    this.clock += dt;
    if (this.awoken) this.follows();
    for (const [, o] of this.objects) { if (o.follow) this.place(o, o.follow()); o.ps.update(dt); }
    for (const list of this.copies.values()) for (const c of list) for (const ps of c.members.values()) ps.update(dt);
    for (const [key, l] of this.loops) {
      const rate = l.def.rate ?? 0;
      if (rate <= 0) { this.loops.delete(key); continue; }
      l.carry += rate * dt;
      const n = Math.floor(l.carry);
      if (n > 0) { l.carry -= n; this.emit(key, l.def, l.at(), n); }
    }
    this.sortDraws();
    if (!this.shot) return;
    this.shot.update(dt);
    if (!this.shot.active) this.shot = null;
  }

  /** Unity's draw order among the FX objects' particles when any of them sets one (Order in Layer first, then far before
   * near, Sorting Fudge added to the depth): their systems put in that order in the scene's list, in the places they hold
   * there, as Babylon draws particles in that list's order (every other system keeps its place) */
  private sortDraws() {
    const sc = this.scene, cam = sc.activeCamera, list = sc.particleSystems;
    if (!cam) return;
    const by = new Map<unknown, { def: ParticleDef; ps: Particles }>();
    let any = false;
    for (const [, o] of this.objects) { by.set(o.ps.sys, o); if (o.def.renderer.order !== undefined || o.def.renderer.fudge !== undefined || o.def.renderer.sortingLayer !== undefined) any = true; }
    for (const list of this.copies.values()) for (const c of list) for (const ps of c.members.values()) by.set(ps.sys, { def: ps.def, ps });
    if (!any) return;
    const at: number[] = [], mine: { s: (typeof list)[number]; k: number; d: number }[] = [], c = cam.globalPosition, f = cam.getDirection(Vector3.Forward());
    for (let i = 0; i < list.length; i++) {
      const o = by.get(list[i]); if (!o) continue;
      const p = o.ps.emitter.getAbsolutePosition(), rd = o.def.renderer;
      at.push(i); mine.push({ s: list[i], k: layerRank(rd.sortingLayer) * 1e6 + (rd.order ?? 0), d: (p.x - c.x) * f.x + (p.y - c.y) * f.y + (p.z - c.z) * f.z + (rd.fudge ?? 0) });
    }
    mine.sort((a, b) => a.k - b.k || b.d - a.d);
    at.forEach((i, j) => (list[i] = mine[j].s));
  }

  /** where the camera looks now, how far from the follow target (0..1) and the zoom at full weight; null when no move runs */
  focus(): { at: Vector3; w: number; zoom: number } | null {
    return this.shot ? { at: this.shot.at, w: this.shot.weight(), zoom: this.shot.zoom } : null;
  }
}
