// Rubble Reload's game: a port of v0.6 (references/v06_build.html) with the same rules, numbers, physics and bot.
// Physics is cannon-es 0.20, as in v0.6. Coordinates are v0.6's (right-handed, castle at negative z). view.ts mirrors
// them once for the kit's left-handed scene. Tuning values come from assets/config.json (each new level reads them).
import * as CANNON from "cannon-es";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { config } from "../config";
import { LEVELS, type Builder, type GoblinKind, type ShotKey } from "./levels";
import { COL, PC, lin, mulberry, type View } from "./view";

// ---------- 2D screen layout (v0.6 logical pixels, 405 × 720)
export const W = 405, H = 720, FIELD = 470;
export const MET_X = 96, MET_Y = FIELD + 30, MET_W = W - MET_X - 16, MET_H = 26, NUM_X = 52, NUM_Y = MET_Y + MET_H / 2;
export const CARD_Y = FIELD + 92, CARD_H = H - CARD_Y - 14, CARD_GAP = 10, CARD_W = (W - 32 - CARD_GAP * 3) / 4;
export const cardX = (i: number) => 16 + i * (CARD_W + CARD_GAP);

// ---------- cannon (v0.6: MUZ is the v0.5 launch point; the drawn ball starts at the barrel tip and blends onto it)
export const MUZ = new Vector3(0, 1.6, -0.6);
export const CZ = -0.2, CS = 1.45, TIP = 2 * CS, PIVOT_Y = 1.2 * CS, BLEND_T = 0.3;
export const blendK = (t: number) => { const k = Math.max(0, 1 - t / BLEND_T); return k * k * (3 - 2 * k); };

export interface Shot { k: ShotKey; name: string; cost: number; tier: number }
export const ARMOR: Record<2 | 3, { name: string; need: string }> = { 2: { name: "Iron bunker", need: "Heavy" }, 3: { name: "Steel vault", need: "Bomb" } };

export interface Obj { b: CANNON.Body; m: Mesh | null; g?: TransformNode; shell?: TransformNode | null; alive?: boolean; goblin?: boolean; armor?: 2 | 3;
  fz?: number; gold?: boolean; keg?: boolean; lit?: boolean; out?: boolean; gone?: boolean; peak?: number; cracked?: boolean }
export interface Proj { b: CANNON.Body; c: ShotKey; r: number; life: number; boom: boolean; off: Vector3; m?: Mesh; dead?: boolean }
export interface Floater { txt: string; pos: Vector3; col: string; t: number }
export interface Aim { yaw: number; speed: number }

export interface State {
  lv: number; fuse: number; sel: ShotKey; unlock: Set<ShotKey>; wasted: number; gained: number; chainN: number; chainT: number; bestChain: number;
  chainFx: { m: number; t: number } | null; kegs: number; lit: { o: Obj; t: number }[]; clangT: number; rmQ: CANNON.Body[];
  proj: Proj[]; state: "play" | "win" | "lose"; t: number; endT: number; fireT: number; shotsFired: number; toast: { t: string; life: number } | null;
  aim: Aim | null; fuseFx: { x: number; y: number; t: number }[]; log: { fired: ShotKey[] }; botT: number; rng: () => number; noise: number;
  cardFx: Partial<Record<ShotKey, number>>; step: number; stepT: number; mercy?: number;
}

const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const v3 = (p: CANNON.Vec3) => new Vector3(p.x, p.y, p.z);

export class Game {
  LV: number;
  S!: State;
  world!: CANNON.World;
  dyn: Obj[] = [];
  bot = false;
  SIM = false;
  S0: { seed?: number; noise?: number; noRubble?: boolean } = {};
  readonly floaters: Floater[] = [];
  readonly V = { shake: 0, flash: 0, recoil: 0 };
  readonly HAND: { x: number; y: number; act: (() => void) | null; t: number; press: number; kind: "card" | "aim" | null; arg?: ShotKey | Aim; ripple?: number } = { x: W * 0.8, y: H * 0.9, act: null, t: 0, press: 0, kind: null };
  private gobN = 0;
  private acc = 0;
  /** world point (v0.6 coordinates) to logical screen pixels; main.ts sets it from the camera */
  project: (p: Vector3) => [number, number] = () => [0, 0];
  /** the HUD reacts to a new level (main.ts: the ui.json texts) */
  onNewGame: () => void = () => {};

  constructor(readonly view: View | null, level: number) {
    this.LV = Math.max(0, Math.min(LEVELS.length - 1, level));
  }

  // ---------- tuning (assets/config.json)
  get G() { return config.gravity; }
  get PITCH() { return config.pitchDeg * Math.PI / 180; }
  get SHOTS(): Shot[] { return [{ k: "G", name: "Cannonball", cost: config.costCannonball, tier: 1 }, { k: "Y", name: "Split ×3", cost: config.costSplit, tier: 1 }, { k: "B", name: "Heavy", cost: config.costHeavy, tier: 2 }, { k: "R", name: "Bomb", cost: config.costBomb, tier: 3 }]; }
  SH(k: ShotKey): Shot { return this.SHOTS.find((s) => s.k === k)!; }
  chainMult(n: number) { return n >= config.chainX3At ? 3 : n >= config.chainX2At ? 2 : 1; }
  stars() { return this.S.fuse >= config.stars3At ? 3 : this.S.fuse >= config.stars2At ? 2 : 1; }

  // ---------- physics objects
  private addBox(hx: number, hy: number, hz: number, x: number, y: number, z: number, mass: number, mesh: Mesh | null): Obj {
    const b = new CANNON.Body({ mass, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)), position: new CANNON.Vec3(x, y, z) });
    b.sleepSpeedLimit = 0.15; b.sleepTimeLimit = 0.5; b.linearDamping = 0.05; b.angularDamping = 0.1; this.world.addBody(b);
    const o: Obj = { b, m: mesh }; this.dyn.push(o); return o;
  }
  private goblin(x: number, y: number, z: number, kind?: GoblinKind) {
    const k = kind ?? (["mid", "small", "mid", "small"] as GoblinKind[])[this.gobN++ % 4];
    const o = this.addBox(0.3, 0.42, 0.3, x, y, z, config.goblinMass, null);
    if (this.view && !this.SIM) o.g = this.view.goblinMesh(k);
    o.alive = true; o.goblin = true; return o;
  }
  /** armored goblin: a static shell around a goblin. Only a shot of tier >= armor breaks it, and that knocks the goblin out */
  private bunker(x: number, z: number, tier: 2 | 3) {
    const y = 2.75, o = this.addBox(0.62, 0.75, 0.62, x, y, z, 0, null);
    if (this.view && !this.SIM) { const v = this.view.bunkerMesh(x, y, z, tier); o.g = v.g; o.shell = v.shell; }
    o.alive = true; o.goblin = true; o.armor = tier; (o.b as unknown as { userData: unknown }).userData = { armored: o }; return o;
  }
  private breakArmor(o: Obj) {
    if (!o.alive) return; o.alive = false; o.cracked = true; this.S.rmQ.push(o.b);
    if (!this.SIM && this.view) {
      const v = v3(o.b.position); o.shell?.dispose(); o.shell = null; this.view.glow(v, 0xffffff, 6, 0.45);
      for (let k = 0; k < 22; k++) this.view.shard(v, o.armor === 3 ? PC.steel : PC.iron); for (let k = 0; k < 10; k++) this.view.shard(v, PC.skin);
      this.floater(o.armor === 3 ? "VAULT CRACKED!" : "BUNKER SMASHED!", v.add(new Vector3(0, 1.3, 0)), "#ffe066"); this.V.shake = Math.max(this.V.shake, 0.5);
    }
  }
  private clang(o: Obj) {
    const S = this.S; if (this.SIM || S.clangT > S.t) return; S.clangT = S.t + 0.8;
    const v = v3(o.b.position); v.y += 1.2;
    this.floater("CLANG!", v, "#cbd5e1"); this.toast(`${ARMOR[o.armor!].name}: needs ${ARMOR[o.armor!].need}`);
  }
  private buildLevel() {
    for (const o of this.dyn) { o.m?.dispose(); o.g?.dispose(); }
    this.dyn = [];
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -this.G, 0) });
    world.allowSleep = true; world.broadphase = new CANNON.SAPBroadphase(world); (world.solver as CANNON.GSSolver).iterations = config.solverIterations;
    world.defaultContactMaterial.friction = config.friction; world.defaultContactMaterial.restitution = config.restitution;
    world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0) }));
    world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(6, 1, 3.5)), position: new CANNON.Vec3(0, 1, -14) }));
    this.world = world;
    const vis = !this.SIM && this.view ? this.view : null;
    const A: Builder = {
      blk: (x, k, z, t, y0 = 2) => {
        const y = y0 + 0.5 + k; let o: Obj;
        if (t === "s") { o = this.addBox(0.5, 0.5, 0.5, x, y, z, config.stoneMass, vis?.blockMesh("s") ?? null); o.fz = config.blockValue; return; }
        if (t === "g") { o = this.addBox(0.5, 0.5, 0.5, x, y, z, config.goldMass, vis?.blockMesh("g") ?? null); o.fz = config.goldValue; o.gold = true; return; }
        if (t === "k") { o = this.addBox(0.4, 0.5, 0.4, x, y, z, config.kegMass, vis?.blockMesh("k") ?? null); o.keg = true; (o.b as unknown as { userData: unknown }).userData = { keg: o }; return; }
        o = this.addBox(0.5, 0.5, 0.5, x, y, z, config.blockMass, vis?.blockMesh("w") ?? null); o.fz = config.blockValue;
      },
      tower: (x, z, spec, y0 = 2) => { [...spec].forEach((t, k) => A.blk(x, k, z, t, y0)); return y0 + spec.length; },
      plank: (x, yTop, z, half) => { this.addBox(half, 0.2, 0.6, x, yTop + 0.2, z, 2, vis?.blockMesh("plank", half, 0.2, 0.6) ?? null); },
      gob: (x, yTop, z, kind) => { this.goblin(x, yTop + 0.45, z, kind); },
      bunker: (x, z, tier) => { this.bunker(x, z, tier); },
    };
    LEVELS[this.LV].build(A);
    for (const o of this.dyn) { if (o.b.mass) o.b.sleep(); if (o.goblin) o.peak = o.b.position.y; }
  }

  // ---------- game state
  newGame() {
    if (this.S?.proj) for (const p of this.S.proj) p.m?.dispose();
    this.gobN = 0; this.acc = 0;
    this.buildLevel();
    const L = LEVELS[this.LV];
    this.S = { lv: this.LV, fuse: L.fuse, sel: "G", unlock: new Set(L.unlock), wasted: 0, gained: 0, chainN: 0, chainT: -9, bestChain: 0, chainFx: null, kegs: 0, lit: [], clangT: 0, rmQ: [],
      proj: [], state: "play", t: 0, endT: 0, fireT: -9, shotsFired: 0, toast: null, aim: null, fuseFx: [], log: { fired: [] }, botT: 0.8, rng: mulberry(this.S0.seed || 1), noise: this.S0.noise || 0, cardFx: {},
      step: 0, stepT: 0 };
    if (!this.SIM) { this.S.toast = { t: `Level ${this.LV + 1}: ${L.name}`, life: 2.2 }; this.HAND.act = null; this.view?.clearFx(); this.floaters.length = 0; this.onNewGame(); }
  }
  goblins() { return this.dyn.filter((o) => o.goblin); }
  toast(t: string) { if (!this.SIM) this.S.toast = { t, life: 2 }; }
  unlocked(k: ShotKey) { return this.S.unlock.has(k); }
  canAfford(k: ShotKey) { return this.unlocked(k) && this.S.fuse >= this.SH(k).cost; }
  fixSel() { if (this.canAfford(this.S.sel)) return; const ok = this.SHOTS.filter((s) => this.canAfford(s.k)); this.S.sel = ok.length ? ok[ok.length - 1].k : "G"; }
  pick(k: ShotKey) {
    const S = this.S; if (S.state !== "play") return;
    if (!this.unlocked(k)) { const at = LEVELS.findIndex((L) => L.unlock.includes(k)); this.toast(`${this.SH(k).name} unlocks in level ${at + 1}`); S.cardFx[k] = 0.35; return; }
    if (!this.canAfford(k)) { this.toast(`Need ${this.SH(k).cost} Fuse`); S.cardFx[k] = 0.35; return; }
    S.sel = k;
  }
  floater(txt: string, pos: Vector3, col: string) { this.floaters.push({ txt, pos, col, t: 0 }); }
  /** block off the cliff: Fuse = base × chain multiplier, capped */
  private addFuse(o: Obj) {
    const S = this.S; if (this.S0.noRubble) return;
    S.chainN = S.t - S.chainT <= config.chainWindow ? S.chainN + 1 : 1; S.chainT = S.t; S.bestChain = Math.max(S.bestChain, S.chainN);
    const mult = this.chainMult(S.chainN), v = o.fz! * mult, got = Math.min(v, config.fuseCap - S.fuse), lost = v - got;
    S.fuse += got; S.gained += got; S.wasted += lost;
    if (this.SIM) return;
    if (mult > 1 && mult !== this.chainMult(S.chainN - 1)) S.chainFx = { m: mult, t: 0 };
    const p = v3(o.b.position); const [x, y] = this.project(p);
    if (got > 0) S.fuseFx.push({ x, y, t: 0 });
    if (o.gold || mult > 1 || lost) this.floater(lost && !got ? "FULL" : `+${got}${mult > 1 ? " ×" + mult : ""}`, new Vector3(p.x, Math.max(3, p.y), p.z), lost && !got ? "#fca5a5" : "#ffd23f");
  }
  settled() {
    const S = this.S;
    return S.proj.length === 0 && !S.lit.length && S.t - S.fireT > 1.2 && this.dyn.every((o) => o.gone || o.b.mass === 0 || o.b.sleepState === CANNON.Body.SLEEPING || o.b.velocity.length() < 0.25 || o.b.position.y < -5);
  }
  tipAt(yaw: number, pitch = this.PITCH) { const h = Math.cos(pitch) * TIP; return new Vector3(Math.sin(yaw) * h, PIVOT_Y + Math.sin(pitch) * TIP, CZ - Math.cos(yaw) * h); }
  aimVel(yaw: number, speed: number) { const P = this.PITCH; return new Vector3(Math.sin(yaw) * Math.cos(P), Math.sin(P), -Math.cos(yaw) * Math.cos(P)).scale(speed); }
  fire(yaw: number, speed: number) {
    const S = this.S, c = S.sel; if (!this.canAfford(c) || S.state !== "play") return;
    S.fuse -= this.SH(c).cost; S.fireT = S.t; S.shotsFired++; S.log.fired.push(c);
    const sp = config.splitYaw, yaws = c === "Y" ? [yaw - sp, yaw, yaw + sp] : [yaw], tip = this.tipAt(yaw), off = tip.subtract(MUZ);
    for (const yw of yaws) {
      const r = c === "B" ? config.heavyRadius : config.ballRadius, mass = c === "B" ? config.heavyMass : config.ballMass;
      const b = new CANNON.Body({ mass, shape: new CANNON.Sphere(r), position: new CANNON.Vec3(MUZ.x, MUZ.y, MUZ.z) }); const v = this.aimVel(yw, speed); b.velocity.set(v.x, v.y, v.z); b.linearDamping = 0.01;
      b.allowSleep = false; this.world.addBody(b); const p: Proj = { b, c, r, life: 0, boom: false, off };
      b.addEventListener("collide", (e: { body: CANNON.Body }) => {
        const u = (e.body as unknown as { userData?: { keg?: Obj; armored?: Obj } }).userData || {};
        if (u.keg) this.lightKeg(u.keg, 0);
        if (c === "R") { p.boom = true; return; }
        if (u.armored && u.armored.alive) { if (this.SH(c).tier >= u.armored.armor!) this.breakArmor(u.armored); else this.clang(u.armored); }
      });
      if (!this.SIM && this.view) p.m = this.view.projectile(c, r);
      S.proj.push(p);
    }
    this.fixSel();
    if (!this.SIM && this.view) { this.V.shake = 0.25; this.view.glow(tip.clone(), 0xffd27a, 4, 0.25); this.view.puff(tip.clone(), 10); this.V.recoil = 0.25; }
  }
  /** blast: pushes bodies; a Bomb (breaks = true) also cracks armor in range; kegs in range light up */
  private explode(at: CANNON.Vec3, { r = config.bombRadius, k = config.bombForce, breaks = true } = {}) {
    at = at.clone();
    for (const o of this.dyn) {
      if (o.b.mass === 0) { if (breaks && o.armor && o.alive && o.b.position.distanceTo(at) < config.armorBreakRadius) this.breakArmor(o); continue; }
      const d = o.b.position.vsub(at), L = d.length();
      if (o.keg && !o.lit && L < r * 0.9) this.lightKeg(o, config.kegDelay);
      if (L < r) { const f = (1 - L / r) * k * Math.max(0.6, o.b.mass); d.normalize(); o.b.wakeUp(); o.b.applyImpulse(new CANNON.Vec3(d.x * f, d.y * f + f * 0.5, d.z * f)); }
    }
    if (!this.SIM && this.view) {
      const v = v3(at), vw = this.view; vw.glow(v, 0xff7a1a, 9, 0.5); vw.glow(v, 0xffffff, 4, 0.25); vw.ring(new Vector3(v.x, Math.max(0.3, v.y - 0.3), v.z), 0xffb26b, 7);
      for (let q = 0; q < 26; q++) vw.shard(v, q % 2 ? 0xff9a3c : 0x555555); this.V.shake = 0.7; this.V.flash = 0.5;
    }
  }
  private lightKeg(o: Obj, delay: number) { if (o.lit || o.out) return; o.lit = true; this.S.lit.push({ o, t: delay }); }

  /** one frame of game time (kit onUpdate; dt already has the time scale): fixed 1/60 s steps, then the draw sync */
  frame(dt: number) {
    this.acc += dt; let n = 0;
    while (this.acc >= 1 / 60 && n < 6) { this.update(1 / 60); this.acc -= 1 / 60; n++; }
    this.render(dt);
  }
  update(dt: number) {
    const S = this.S;
    S.t += dt; if (S.toast) { S.toast.life -= dt; if (S.toast.life <= 0) S.toast = null; }
    this.world.step(1 / 60);
    // bodies removed during collision callbacks are removed here, after the step
    for (const b of S.rmQ) this.world.removeBody(b); S.rmQ.length = 0;
    for (const p of S.proj) {
      p.life += dt; if (p.c === "R" && (p.boom || p.life > 4)) { this.explode(p.b.position); p.dead = true; }
      if (p.life > 6 || p.b.position.y < -3) p.dead = true;
      if (p.life > 0.4 && (p.b.position.y < 1.4 || Math.abs(p.b.position.x) > 6.4 || p.b.position.z < -17.9)) p.dead = true;
      if (p.c !== "R" && p.b.velocity.length() < 0.4 && p.life > 1) p.dead = true;
    }
    for (const p of S.proj.filter((q) => q.dead)) { this.world.removeBody(p.b); if (p.m) { if (p.c !== "R") this.view?.puff(p.m.position.clone(), 5); p.m.dispose(); } }
    S.proj = S.proj.filter((p) => !p.dead);
    // powder kegs
    for (const l of S.lit) { l.t -= dt; if (l.t <= 0) { const o = l.o; o.out = true; o.gone = true; S.kegs++; this.world.removeBody(o.b); o.m?.setEnabled(false); this.explode(o.b.position, { r: config.kegRadius, k: config.kegForce, breaks: false }); } }
    S.lit = S.lit.filter((l) => l.t > 0);
    const off = (o: Obj) => o.b.position.y < 1.4 || Math.abs(o.b.position.x) > 6.2 || o.b.position.z > -10.3 || o.b.position.z < -17.7;
    for (const o of this.dyn) if (o.fz && !o.out && off(o)) { o.out = true; this.addFuse(o); }
    for (const o of this.dyn) if (o.keg && !o.out && off(o)) o.out = true;
    for (const o of this.goblins()) {
      if (!o.alive || o.armor) continue; const y = o.b.position.y;
      if (o.b.velocity.y >= 0 && y > o.peak!) o.peak = y; const resting = o.b.velocity.length() < 0.6;
      if (off(o) || (resting && o.peak! - y > config.koDrop)) {
        o.alive = false;
        if (!this.SIM && this.view) { const v = v3(o.b.position); this.view.glow(v, 0xffffff, 4, 0.4); for (let k = 0; k < 12; k++) this.view.shard(v, PC.skin); this.floater("POW!", v.add(new Vector3(0, 1, 0)), "#ffe066"); }
      } else if (resting) o.peak = y;
    }
    const left = this.goblins().filter((o) => o.alive).length;
    if (S.state === "play") {
      if (!left && S.t - S.fireT > 0.8) { S.state = "win"; S.endT = S.t; }
      else if (left && !this.SHOTS.some((s) => this.canAfford(s.k)) && this.settled() && S.t - S.fireT > 2.5) {
        // early tutorial levels never fail: give 1 Fuse and point at the crates
        if (LEVELS[this.LV].mercy) { S.fuse = 1; S.fireT = S.t; S.mercy = (S.mercy || 0) + 1; this.toast("Free Fuse! Hit the gold crates."); }
        else { S.state = "lose"; S.endT = S.t; }
      }
    }
    // tutorial steps
    const tut = LEVELS[this.LV].tut || []; S.stepT += dt;
    while (S.step < tut.length && tut[S.step].u(S)) { S.step++; S.stepT = 0; }
    if (!this.SIM) this.fixSel();
    if (this.bot && S.state === "play" && !this.HAND.act) { S.botT -= dt; if (S.botT <= 0) { S.botT = 0.5; this.botStep(); } }
    this.updateHand(dt);
  }

  // ---------- bot (v0.6)
  aimAtPos(T: Vector3, c: ShotKey): Aim {
    const dx = T.x - MUZ.x, dz = T.z - MUZ.z, R = Math.hypot(dx, dz), dy = T.y - MUZ.y, P = this.PITCH;
    const yaw = Math.atan2(dx, -dz), den = 2 * Math.cos(P) ** 2 * (R * Math.tan(P) - dy), v = Math.sqrt(this.G * R * R / Math.max(0.5, den));
    return { yaw, speed: Math.min(32, v * (c === "B" ? 1.0 : 1.01)) };
  }
  /** bot policy: plain goblins first (Split if 2+), then crack armor when it can pay, else farm with a Cannonball (keg first, then the lowest gold crate) */
  botPlan(): { k: ShotKey; T: Vector3 } | null {
    const alive = this.goblins().filter((o) => o.alive), plain = alive.filter((o) => !o.armor), arm = alive.filter((o) => o.armor).sort((a, b) => a.armor! - b.armor!);
    const P = (o: Obj) => v3(o.b.position), S = this.S;
    const farmable = this.dyn.some((o) => (o.gold || o.keg) && !o.out && !o.lit);
    if (plain.length && (S.fuse >= plain.length || !farmable || this.canAfford("Y") && plain.length >= 2)) {
      const tg = plain.slice().sort((a, b) => b.b.position.y - a.b.position.y)[0], T = P(tg); T.y += 0.2;
      if (plain.length >= 2 && this.canAfford("Y")) { const mx = plain.reduce((s, o) => s + o.b.position.x, 0) / plain.length; T.x = mx; return { k: "Y", T }; }
      if (this.canAfford("G")) return { k: "G", T };
    }
    for (const a of arm) { const k: ShotKey | null = a.armor === 2 && this.canAfford("B") ? "B" : this.canAfford("R") ? "R" : null; if (k) { const T = P(a); T.y += k === "R" ? 0.3 : 0; return { k, T }; } }
    if (!this.canAfford("G")) return null;
    const keg = this.dyn.find((o) => o.keg && !o.out && !o.lit); if (keg) return { k: "G", T: P(keg) };
    const gold = this.dyn.filter((o) => o.gold && !o.out).sort((a, b) => a.b.position.y - b.b.position.y || Math.abs(a.b.position.x) - Math.abs(b.b.position.x));
    if (gold.length) return { k: "G", T: P(gold[0]) };
    const any = this.dyn.filter((o) => o.fz && !o.out); if (any.length) return { k: "G", T: P(any[0]) };
    if (arm.length) return { k: "G", T: P(arm[0]) }; return null;
  }
  private botStep() {
    if (!this.goblins().some((o) => o.alive) || !this.settled()) return;
    const plan = this.botPlan(); if (!plan) return;
    if (this.S.sel !== plan.k) { this.botDo(() => this.pick(plan.k), "card", plan.k); return; }
    const a = this.aimAtPos(plan.T, plan.k);
    if (this.S.noise) { a.yaw += gauss(this.S.rng) * 0.03 * this.S.noise; a.speed *= 1 + gauss(this.S.rng) * 0.03 * this.S.noise; }
    this.botDo(() => this.fire(a.yaw, a.speed), "aim", a);
  }
  // ---------- hand (bot demo + tutorial pointer)
  private botDo(fn: () => void, kind: "card" | "aim", arg: ShotKey | Aim) { const h = this.HAND; h.act = fn; h.kind = kind; h.arg = arg; h.t = 0; h.press = 0; }
  private updateHand(dt: number) {
    const h = this.HAND, S = this.S;
    if (!h.act) return;
    h.t += dt; let tx: number, ty: number;
    if (h.kind === "card") { const i = this.SHOTS.findIndex((s) => s.k === h.arg); tx = cardX(i) + CARD_W / 2 + 4; ty = CARD_Y + CARD_H * 0.45; }
    else {
      const a = h.arg as Aim, sx = W / 2, sy = 330, ex = sx + a.yaw / 0.0042, ey = sy + (a.speed - 14) / 0.075; const k = Math.min(1, Math.max(0, (h.t - 0.45) / 0.7)); tx = sx + (ex - sx) * k; ty = sy + (ey - sy) * k;
      if (h.t > 0.45) S.aim = { yaw: a.yaw * k, speed: 14 + (a.speed - 14) * k };
    }
    const kk = 1 - Math.exp(-dt * (h.kind === "aim" && h.t > 0.45 ? 30 : 10)); h.x += (tx - h.x) * kk; h.y += (ty - h.y) * kk;
    const fireAt = h.kind === "aim" ? 1.3 : 0.45;
    if (h.t > fireAt && h.act) { const f = h.act; h.act = null; f(); h.press = 0.2; S.aim = null; h.ripple = 0; }
    if (h.press > 0) h.press = Math.max(0, h.press - dt); if (h.ripple !== undefined) { h.ripple += dt; if (h.ripple > 0.5) h.ripple = undefined; }
  }

  // ---------- draw sync (meshes follow bodies; v0.6 render())
  private render(dt: number) {
    const vw = this.view, S = this.S; if (!vw || this.SIM) return;
    for (const o of this.dyn) {
      if (o.m) { o.m.position.set(o.b.position.x, o.b.position.y, o.b.position.z); const q = o.b.quaternion; o.m.rotationQuaternion!.set(q.x, q.y, q.z, q.w); }
      if (o.g) {
        if (!o.armor) { o.g.position.set(o.b.position.x, o.b.position.y - 0.05, o.b.position.z); const q = o.b.quaternion; o.g.rotationQuaternion!.set(q.x, q.y, q.z, q.w); }
        if (!o.alive) o.g.scaling.setAll(Math.max(0.01, o.g.scaling.x - dt * 1.5));
      }
      if (o.out && o.m) o.m.scaling.setAll(Math.max(0.01, o.m.scaling.x - dt * 2));
      if (o.lit && o.m) o.m.material = o.m.material === vw.M.keg && Math.sin(S.t * 40) > 0 ? vw.M.gold : vw.M.keg;
    }
    for (const p of S.proj) if (p.m) {
      p.m.position.set(p.b.position.x, p.b.position.y, p.b.position.z).addInPlace(p.off.scale(blendK(p.life))); const q = p.b.quaternion; p.m.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
      if (p.b.velocity.length() > 6 && Math.random() < 0.5) vw.glow(p.m.position.clone(), COL[p.c], 0.7, 0.2);
    }
    vw.stepFx(dt);
    vw.M.gold.emissiveIntensity = 0.45 + 0.2 * Math.sin(S.t * 4);
    const aim = S.aim || { yaw: 0, speed: 20 };
    const cy = vw.cannonG.rotation.y; vw.cannonG.rotation.y = cy + ((-aim.yaw) - cy) * Math.min(1, dt * 12);
    vw.barrelPivot.rotation.x = this.PITCH;
    this.V.recoil = Math.max(0, this.V.recoil - dt); vw.barrelPivot.position.z = this.V.recoil * 1.2;
    const ready = this.canAfford(S.sel); vw.loaded.setEnabled(ready);
    if (ready) { const m = vw.loadedM, cc = lin(COL[S.sel]); m.albedoColor = cc; m.emissiveColor = cc; m.emissiveIntensity = (S.sel === "G" ? 0.15 : 0.5) + 0.3 * Math.sin(S.t * 6); }
    if (S.aim) vw.showArc(this.arcPoints(S.aim.yaw, S.aim.speed)); else vw.hideArc();
    this.V.shake = Math.max(0, this.V.shake - dt);
  }
  /** the aim arc's points (v0.6 showArc) */
  arcPoints(yaw: number, speed: number): Vector3[] {
    const v = this.aimVel(yaw, speed), M = MUZ, off = this.tipAt(yaw).subtract(MUZ), pts: Vector3[] = [];
    for (let t = 0.06; pts.length < 34; t += 0.06) { const q = new Vector3(M.x + v.x * t, M.y + v.y * t - 0.5 * this.G * t * t, M.z + v.z * t).addInPlace(off.scale(blendK(t))); if (q.y < 0) break; pts.push(q); }
    return pts;
  }
  /** the camera shake offset this frame (v0.6: x and half y, random each frame) */
  shakeOffset(): [number, number] { const sh = this.V.shake * this.V.shake * 1.5; return [(Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh * 0.5]; }

  // ---------- headless bot run (v0.6 window.__try)
  tryLevel(o: { level?: number; noise?: number; seed?: number; noRubble?: boolean } = {}) {
    const ob = this.bot, ol = this.LV; this.SIM = true; this.bot = true; if (o.level) this.LV = o.level - 1;
    this.S0 = { noise: o.noise || 0, seed: o.seed || 1, noRubble: !!o.noRubble }; this.newGame();
    for (let i = 0; i < 60 * 150 && this.S.state === "play"; i++) this.update(1 / 60);
    const S = this.S;
    const r = { level: this.LV + 1, state: S.state, shots: S.shotsFired, fired: S.log.fired.join(""), fuseLeft: S.fuse, mercy: S.mercy || 0, gained: S.gained, wasted: S.wasted, bestChain: S.bestChain, kegs: S.kegs, left: this.goblins().filter((g) => g.alive).length, stars: S.state === "win" ? this.stars() : 0 };
    this.SIM = false; this.bot = ob; this.S0 = {}; this.LV = ol; this.newGame(); return r;
  }
}
