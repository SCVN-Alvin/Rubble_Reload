// Kit. An FX object's particles as Unity's Particle System lays them out: the Main module, then modules each with
// `enabled`, the values as Unity's MinMaxCurve / MinMaxGradient (a constant, two constants to pick between, a curve or two
// curves over the particle's life; a colour, two colours, a gradient or two). Times are seconds and speeds units per
// second, as in Unity. fx/particles.ts plays it on Babylon's own ParticleSystem; the edit mode's Inspector edits it
// (editor/particlesform.ts). `fromBurst` turns the older burst format (fx/effectdata.ts BurstDef) into this one, the way
// it looked: that format ran Babylon's particles at 0.6 × real time (its default updateSpeed), so its times are longer and
// its speeds slower here.
import type { BurstDef } from "./effectdata";

/** a curve's key: time 0..1 over the particle's life and its value; with its tangents (Unity's AnimationCurve: the
 * slopes in and out, value a unit of time) the curve is Hermite between keys, as Unity's; `auto` 1: Clamped Auto (the
 * editor works the slopes out again as keys move: smooth, flat at a peak, no overshoot). A key without slopes meets its
 * neighbour in a straight line (as every curve was before the tangents were kept) */
/** a curve key: time, value, its slopes, and its mode: 1 Clamped Auto (the slopes computed), 2 Broken (the two sides
 * edited apart, editor only), 3 Constant (the value held until the next key); none: its own slopes, or a straight line */
export type CurveKey = [t: number, v: number, inSlope?: number, outSlope?: number, auto?: number];
export type Curve = CurveKey[];
/** Unity's MinMaxCurve: a number is a constant */
export type MinMax =
  | number
  | { mode: "two"; min: number; max: number }
  | { mode: "curve"; curve: Curve }
  | { mode: "twoCurves"; min: Curve; max: Curve };
export type RGBA = [number, number, number, number];
/** (time 0..1 over the particle's life, colour) keys */
export type Gradient = [number, RGBA][];
/** Unity's MinMaxGradient: a colour is a constant */
export type MinMaxColor =
  | RGBA
  | { mode: "two"; min: RGBA; max: RGBA }
  | { mode: "gradient"; gradient: Gradient }
  | { mode: "twoGradients"; min: Gradient; max: Gradient };

export type ShapeKind = "sphere" | "hemisphere" | "cone" | "box" | "circle" | "edge";
/** `probability`: the chance (0..1) each burst goes off (absent: always) */
export interface Burst { time: number; count: MinMax; cycles: number; interval: number; probability?: number }
/** three values, one an axis (x, y, z) */
export type XYZ = [MinMax, MinMax, MinMax];
/** a Unity "by Speed" module: its value at the particle's speed, `range` (u/s) mapped to the curve's 0..1 */
export interface BySpeed<T> { enabled: boolean; range: [number, number]; value: T;
  /** Unity's Separate Axes (Size and Rotation by Speed): a curve an axis (x, y, z; a billboard turns about z only) */
  separate?: XYZ }
/** Unity's Noise: a turbulence moving each particle, `strength` units a second at most, `frequency` features per unit,
 * the field drifting `scrollSpeed` a second */
export interface NoiseDef { enabled: boolean; strength: number; frequency: number; scrollSpeed: number;
  /** what the noise turns (degrees a second at most) and scales (× 1 ± the amount) besides moving them */
  rotationAmount?: number; sizeAmount?: number;
  /** Unity's Separate Axes: a strength an axis (x, y, z; `strength` is then x's) */
  strengthXYZ?: [number, number, number] }
/** Unity's Trails (Particle mode): a ribbon behind `ratio` of the particles, as long as `lifetime` × a particle's life,
 * a point every `minVertexDistance` units, `widthOverTrail` × the particle's size wide (`sizeAffectsWidth` false: × 1; a
 * curve: over the trail, 0 at the particle, 1 at its tail), in the particle's colour (`inheritParticleColor`, else white)
 * × `colorOverLifetime` (over the particle's life) × `colorOverTrail` (over the trail). The trail material (the
 * Renderer's second): `texture` (as the Renderer's: "" draws no trail; absent: untextured), `blend` (absent: the
 * Renderer's), `tint` × the colour; `textureMode` how the texture runs along: `stretch` (absent) once over the trail's
 * length, `tile` once a unit, `distribute` once over its points evenly, `repeat` once a point. The colours absent: white
 * (Unity's; the kit faded the trail to its tail before they were kept) */
export interface TrailsDef { enabled: boolean; ratio: number; lifetime: number; minVertexDistance: number; widthOverTrail: MinMax; inheritParticleColor: boolean;
  sizeAffectsWidth?: boolean; colorOverLifetime?: MinMaxColor; colorOverTrail?: MinMaxColor;
  /** Unity's Size affects Lifetime: the trail's lifetime × the particle's size */
  sizeAffectsLifetime?: boolean;
  /** Unity's Mode: `ribbon` joins the live particles, newest first, into `ribbonCount` ribbons (absent: 1), from the FX
   * object when `attachRibbonsToTransform` (Ratio, Lifetime, Minimum Vertex Distance and Size affects Lifetime unused);
   * absent: `particle`, a trail behind each */
  mode?: "particle" | "ribbon"; ribbonCount?: number; attachRibbonsToTransform?: boolean;
  /** Unity's Split Sub Emitter Ribbons (a sub emitter's ribbons): the particles from one parent particle a ribbon of their own */
  splitSubEmitterRibbons?: boolean;
  texture?: string; blend?: "alpha" | "additive" | "multiply"; tint?: RGBA; textureMode?: "stretch" | "tile" | "distribute" | "repeat" }
/** Unity's Sub Emitters: FX objects under this one (`path` relative to it) that emit where its particles are born (and
 * along their life, by their Rate over Time), where they hit something (Collision) or where they die (their bursts); they
 * emit only so, not by themselves */
/** `inherit`: what its particles take from the parent's particle they start from (Unity's Inherit: its colour × theirs,
 * its size × theirs, its rotation + theirs) */
/** `lifetime`: their start lifetime × the parent particle's remaining lifetime (seconds; Unity's Inherit Lifetime);
 * `duration` (a Birth one): it emits along the parent's whole remaining life (Unity's Inherit Duration). `ownDuration` (a
 * Birth one): it emits only for its own Duration from each parent's birth (Unity's rule when its system does not loop and
 * does not inherit Duration; absent: along the parent's whole life, as the kit played it before). `trigger`: where a
 * particle sets off the Trigger module's Callback; `manual`: when the game's code asks (Particles.triggerSubEmitter).
 * `probability`: the chance each start emits (Unity's Emit Probability; absent: 1) */
export interface SubEmitterDef { type: "birth" | "death" | "collision" | "trigger" | "manual"; path: string; inherit?: ("color" | "size" | "rotation" | "lifetime" | "duration")[];
  ownDuration?: boolean; probability?: number }
/** Unity's Trigger module: what happens to a particle against `colliders` (layout paths: their zones, triggers or not) as
 * it is inside or outside one, or enters or leaves it this step: `kill` it, set off a `callback` (the trigger sub emitters
 * and Particles.onTrigger), or nothing (absent: `ignore`; Unity's defaults: Inside Kill, the rest Ignore). A particle is
 * `radiusScale` × half its size round */
export type TriggerAction = "ignore" | "kill" | "callback";
export interface TriggerDef { enabled: boolean; colliders: string[]; inside?: TriggerAction; outside?: TriggerAction; enter?: TriggerAction; exit?: TriggerAction; radiusScale?: number }
/** Unity's Collision (as measured in Unity 2022.3): a particle `radiusScale` × half its size round meets `planes` (the
 * layout nodes of those paths, each the plane through its position facing its up; Unity's Planes) or the ground, y = 0
 * facing up (`world`: Unity's World: that ground, and with `sceneColliders` the scene's colliders too, the layout's zones
 * that are not triggers, box or sphere, on a layer in `collidesWith`, a bit a layer, absent: every layer; data from before
 * the colliders were played has no `sceneColliders` and keeps the ground only). It stops at the plane (or the collider's face), its velocity's part
 * into the plane turned back × `bounce` and the whole × (1 − `dampen`), the rest of the step at that; `lifetimeLoss` of its
 * lifetime gone a hit; killed when its speed then is under `minKillSpeed` or over `maxKillSpeed`. The values over its life */
export interface CollisionDef { enabled: boolean; type: "planes" | "world"; planes?: string[]; bounce: MinMax; dampen: MinMax; lifetimeLoss: MinMax;
  minKillSpeed: number; maxKillSpeed: number; radiusScale: number; collidesWith?: number; sceneColliders?: boolean }

export interface ParticleDef {
  main: {
    duration: number; looping: boolean; startDelay: number;
    startLifetime: MinMax; startSpeed: MinMax; startSize: MinMax; startRotation: MinMax; startColor: MinMaxColor;
    gravityModifier: number; simulationSpace: "local" | "world"; simulationSpeed: number; playOnAwake: boolean; maxParticles: number;
    /** a loop starts as if one Duration had played already (Unity's Prewarm; its bursts are counted too) */
    prewarm?: boolean;
    /** Unity's Scaling Mode: the particles sized by the FX object's world scale (`hierarchy`) or its own (`local`); absent,
     * Unity's Shape: the scale moves the shape only */
    scalingMode?: "hierarchy" | "local";
    /** Unity's 3D Start Size and 3D Start Rotation (degrees): one value an axis, in place of Start Size / Rotation */
    startSize3D?: XYZ; startRotation3D?: XYZ;
  };
  emission: { enabled: boolean; rateOverTime: number; bursts: Burst[] };
  /** Y is the shape's axis (Unity's Cone points along its Z; here it points up unless turned) */
  /** `radiusThickness`: the share of the radius particles start in, from the edge in (1, absent: the whole volume; 0: the
   * surface only), for the sphere, hemisphere, cone and circle */
  shape: { enabled: boolean; type: ShapeKind; radius: number; angle: number; arc: number; box: [number, number, number];
    position: [number, number, number]; rotation: [number, number, number]; randomizeDirection: number; radiusThickness?: number };
  /** Unity's Linear (u/s, added to the particle's own), Orbital (radians a second about the object's axes) and Radial (u/s
   * away from it), in the object's frame (`space` local, absent) or the world's */
  velocityOverLifetime: { enabled: boolean; speedModifier: MinMax; linear?: XYZ; orbital?: XYZ; radial?: MinMax; space?: "local" | "world";
    /** Unity's Offset: the centre Orbital and Radial go about, this far from the object (units, in its axes) */
    orbitalOffset?: [number, number, number] };
  /** `dampen`: the speed above the limit lost every 1/30 s; `drag`: a deceleration (units a second²), × the particle's
   * cross-section π (size / 2)² when `dragBySize`, × its speed² when `dragByVelocity` (Unity's; absent: on, its default) */
  limitVelocityOverLifetime: { enabled: boolean; speed: MinMax; dampen: number; drag: number; dragBySize?: boolean; dragByVelocity?: boolean;
    /** Unity's Separate Axes: a limit an axis (x, y, z), in the object's axes (`space` local, absent) or the world's */
    separate?: XYZ; space?: "local" | "world" };
  forceOverLifetime: { enabled: boolean; force: [number, number, number] };
  colorOverLifetime: { enabled: boolean; color: MinMaxColor };
  /** `separate`: Unity's Separate Axes, a curve an axis (billboards take x and y; mesh particles all three) */
  sizeOverLifetime: { enabled: boolean; size: MinMax; separate?: XYZ };
  /** `separate` (degrees a second an axis; billboards turn about z only) */
  rotationOverLifetime: { enabled: boolean; angularVelocity: MinMax; separate?: XYZ };
  textureSheetAnimation: { enabled: boolean; tiles: [number, number]; animation: "wholeSheet" | "randomFrame"; cycles: number };
  /** the modules the older data has not: absent is off */
  noise?: NoiseDef; trails?: TrailsDef; subEmitters?: { enabled: boolean; emitters: SubEmitterDef[] }; collision?: CollisionDef; trigger?: TriggerDef;
  /** Unity's Inherit Velocity: the object's velocity × `multiplier` given to particles at birth (initial) or all along (current) */
  inheritVelocity?: { enabled: boolean; mode: "initial" | "current"; multiplier: MinMax };
  /** Unity's Color / Size / Rotation by Speed (rotation: degrees a second) */
  colorBySpeed?: BySpeed<MinMaxColor>; sizeBySpeed?: BySpeed<MinMax>; rotationBySpeed?: BySpeed<MinMax>;
  /** `mesh`: each particle a copy of the scene's mesh of that name (`mesh`), sized and turned as the particle;
   * `stretched`: along its velocity, Length Scale × its width long plus Speed Scale × its speed (Unity's; absent: 1 and 0,
   * as the kit drew it before these were kept; Unity's defaults are 2 and 0); `horizontal`: flat, facing up.
   * `alignment` (Unity's Render Alignment, a billboard's or a mesh's): `view` (absent) faces the camera; `world` lies in the
   * world's XY plane (a mesh: the world's axes); `local` in the FX object's own (turned as it is).
   * `texture` "Default-Particle": Unity's built-in soft round dot, made by the kit; "Default-White": plain white (a material
   * whose texture is missing, as Unity draws it); "": nothing drawn. `maxSize` (Unity's Max Particle Size,
   * a Billboard's): no wider than this share of the viewport's width (absent: no limit). `lit` (a mesh's): the material is
   * one of Unity's lit ones (Standard): the copies are lit by the scene, `opaque` too when its Rendering Mode is Opaque.
   * `order` (Unity's Order in Layer: higher draws later, on top) and `fudge` (Sorting Fudge: added to the distance, lower
   * draws later) order the FX objects' particles as Unity does; absent: 0 (and no sorting where no FX object sets them) */
  renderer: { renderMode: "billboard" | "stretched" | "vertical" | "horizontal" | "mesh"; /** `velocity`: along the particle's velocity (a billboard turned; a mesh's forward) */ alignment?: "view" | "world" | "local" | "velocity"; maxSize?: number; lit?: boolean; opaque?: boolean; order?: number; fudge?: number; /** Unity's Sorting Layer (layout.render.sortingLayers; absent: Default): before the Order in Layer, among the sprites too */ sortingLayer?: string; texture: string; blend: "alpha" | "additive" | "multiply"; mesh?: string; lengthScale?: number; speedScale?: number; cameraScale?: number; /** Unity's Soft Particles (the material's, URP's Near and Far, in units): faded out where it is less than Far in front of the scene behind it (none within Near); billboards only */ soft?: { near: number; far: number } };
}

/** the keys a MinMax may take for each kind of value (Babylon plays a start value as two constants, a value over the
 * particle's life as curves too) */
export const START_MODES = ["constant", "two"] as const;
export const LIFE_MODES = ["constant", "curve", "twoCurves"] as const;

export const isParticleDef = (x: unknown): x is ParticleDef => !!x && typeof x === "object" && "main" in (x as object);

/** a MinMax as two numbers (constant: twice the same; curves: their first keys) */
export function range(v: MinMax): [number, number] {
  if (typeof v === "number") return [v, v];
  if (v.mode === "two") return [v.min, v.max];
  if (v.mode === "curve") return [v.curve[0]?.[1] ?? 0, v.curve[0]?.[1] ?? 0];
  return [v.min[0]?.[1] ?? 0, v.max[0]?.[1] ?? 0];
}
/** a MinMax over the particle's life as Babylon's two-factor gradient keys: (t, low, high) */
export function lifeKeys(v: MinMax): [number, number, number][] {
  if (typeof v === "number") return [[0, v, v], [1, v, v]];
  if (v.mode === "two") return [[0, v.min, v.max], [1, v.min, v.max]];
  // Babylon's gradients are straight between keys: a curve with tangents goes in sampled (its keys and 24 steps between)
  const times = (...cs: Curve[]) => [...new Set([...cs.flatMap((c) => c.map((k) => k[0])), ...(cs.some(curved) ? Array.from({ length: 25 }, (_, i) => i / 24) : [])])].sort((a, b) => a - b);
  if (v.mode === "curve") return curved(v.curve) ? times(v.curve).map((t) => [t, at(v.curve, t), at(v.curve, t)]) : [...v.curve].sort((a, b) => a[0] - b[0]).map(([t, y]) => [t, y, y]);
  return times(v.min, v.max).map((t) => [t, at(v.min, t), at(v.max, t)]);
}
/** a MinMax for one particle at `t` (0..1 of its life, or of a speed range), `r` its own random 0..1 */
export function valueAt(v: MinMax, t: number, r: number): number {
  if (typeof v === "number") return v;
  if (v.mode === "two") return v.min + (v.max - v.min) * r;
  if (v.mode === "curve") return at(v.curve, t);
  const a = at(v.min, t); return a + (at(v.max, t) - a) * r;
}
/** a MinMaxColor for one particle at `t` */
export function colorValueAt(c: MinMaxColor, t: number, r: number): RGBA {
  if (Array.isArray(c)) return c;
  const mix = (a: RGBA, b: RGBA) => a.map((x, i) => x + (b[i] - x) * r) as RGBA;
  if (c.mode === "two") return mix(c.min, c.max);
  if (c.mode === "gradient") return colorAt(c.gradient, t);
  return mix(colorAt(c.min, t), colorAt(c.max, t));
}
/** a curve keeps tangents on some key (Hermite between those) */
export const curved = (c: Curve) => c.some((k) => k[2] !== undefined || k[3] !== undefined);
/** a curve's value at t, held at its ends: Hermite between two keys by their slopes (a key without one: the straight
 * line's slope there), straight between two keys without any (as before the tangents were kept) */
export function at(c: Curve, t: number): number {
  // in time order already (as the editors keep them): read as they are; else a sorted copy (called each frame for each
  // track and curve: a copy and a sort every call were most of a clip's cost)
  let k = c;
  for (let i = 1; i < c.length; i++) if (c[i][0] < c[i - 1][0]) { k = [...c].sort((x, y) => x[0] - y[0]); break; }
  if (!k.length) return 0;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) {
    const a = k[i - 1], b = k[i], dt = Math.max(1e-6, b[0] - a[0]), s = (t - a[0]) / dt, line = (b[1] - a[1]) / dt;
    if (a[4] === 3) return t >= b[0] ? b[1] : a[1]; // Constant: the key's value held until the next key, whose own it takes there
    if (a[3] === undefined && b[2] === undefined) return a[1] + (b[1] - a[1]) * s;
    const m0 = (a[3] ?? line) * dt, m1 = (b[2] ?? line) * dt, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * a[1] + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * b[1] + (s3 - s2) * m1;
  }
  return k[k.length - 1][1];
}
/** Unity's Clamped Auto, for the keys marked auto (their 5th value 1): the slope through the neighbours (one-sided at the
 * ends), 0 at a peak or a dip, and no steeper than keeps the curve from overshooting either neighbour. The keys are
 * changed in place, in time order */
export function autoTangents(c: Curve) {
  c.sort((a, b) => a[0] - b[0]);
  const r = (x: number) => Math.round(x * 1e4) / 1e4;
  for (let i = 0; i < c.length; i++) {
    const k = c[i]; if (k[4] !== 1) continue;
    const p = c[i - 1], n = c[i + 1];
    const dl = p ? (k[1] - p[1]) / Math.max(1e-6, k[0] - p[0]) : null, dr = n ? (n[1] - k[1]) / Math.max(1e-6, n[0] - k[0]) : null;
    let m = dl === null ? dr ?? 0 : dr === null ? dl : (n![1] - p![1]) / Math.max(1e-6, n![0] - p![0]);
    if (dl !== null && dr !== null) { if (dl * dr <= 0) m = 0; else m = Math.sign(m) * Math.min(Math.abs(m), 3 * Math.abs(dl), 3 * Math.abs(dr)); }
    k[2] = r(m); k[3] = r(m);
  }
}
/** a colour gradient's value at t */
export function colorAt(g: Gradient, t: number): RGBA {
  const k = [...g].sort((a, b) => a[0] - b[0]);
  if (!k.length) return [1, 1, 1, 1];
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) { const [t0, a] = k[i - 1], [t1, b] = k[i], f = (t - t0) / Math.max(1e-6, t1 - t0); return a.map((v, j) => v + (b[j] - v) * f) as RGBA; }
  return k[k.length - 1][1];
}
/** a MinMaxColor as its two colours (constant: twice the same; gradients: their first keys) */
export function colorRange(c: MinMaxColor): [RGBA, RGBA] {
  if (Array.isArray(c)) return [c, c];
  if (c.mode === "two") return [c.min, c.max];
  if (c.mode === "gradient") return [colorAt(c.gradient, 0), colorAt(c.gradient, 0)];
  return [colorAt(c.min, 0), colorAt(c.max, 0)];
}
/** a MinMaxColor over the particle's life as keys (t, low, high) */
export function colorKeys(c: MinMaxColor): [number, RGBA, RGBA][] {
  if (Array.isArray(c)) return [[0, c, c], [1, c, c]];
  if (c.mode === "two") return [[0, c.min, c.max], [1, c.min, c.max]];
  // (Unity's gradient holds its first key's colour before it and its last key's after it; Babylon's colour gradients
  // leave a particle unset there: a first key at 0.6 drew nothing for 60 % of the life, found 2026-12-11)
  const ends = (ks: [number, RGBA, RGBA][]) => {
    if (!ks.length) return ks;
    if (ks[0][0] > 0) ks.unshift([0, ks[0][1], ks[0][2]]);
    const z = ks[ks.length - 1]; if (z[0] < 1) ks.push([1, z[1], z[2]]);
    return ks;
  };
  if (c.mode === "gradient") return ends([...c.gradient].sort((a, b) => a[0] - b[0]).map(([t, k]) => [t, k, k] as [number, RGBA, RGBA]));
  const ts = [...new Set([...c.min.map((k) => k[0]), ...c.max.map((k) => k[0])])].sort((a, b) => a - b);
  return ends(ts.map((t) => [t, colorAt(c.min, t), colorAt(c.max, t)] as [number, RGBA, RGBA]));
}

/** a new FX object's particles: Unity's defaults (a 5 s loop of 10 a second, white, a 25° cone), the given texture */
export function defaultParticles(texture: string): ParticleDef {
  return {
    main: { duration: 5, looping: true, startDelay: 0, startLifetime: 5, startSpeed: 5, startSize: 1, startRotation: 0, startColor: [1, 1, 1, 1],
      gravityModifier: 0, simulationSpace: "world", simulationSpeed: 1, playOnAwake: true, maxParticles: 1000 },
    emission: { enabled: true, rateOverTime: 10, bursts: [] },
    shape: { enabled: true, type: "cone", radius: 1, angle: 25, arc: 360, box: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], randomizeDirection: 0 },
    velocityOverLifetime: { enabled: false, speedModifier: 1 },
    limitVelocityOverLifetime: { enabled: false, speed: 1, dampen: 0, drag: 0 },
    forceOverLifetime: { enabled: false, force: [0, 0, 0] },
    colorOverLifetime: { enabled: false, color: { mode: "gradient", gradient: [[0, [1, 1, 1, 1]], [1, [1, 1, 1, 0]]] } },
    sizeOverLifetime: { enabled: false, size: { mode: "curve", curve: [[0, 0], [1, 1]] } },
    rotationOverLifetime: { enabled: false, angularVelocity: 45 },
    textureSheetAnimation: { enabled: false, tiles: [1, 1], animation: "wholeSheet", cycles: 1 },
    renderer: { renderMode: "billboard", texture, blend: "alpha" },
  };
}

/** Unity's degrees (x y z) that turn the Y axis onto `d` (about X, then Z: Babylon's FromEulerAngles order YXZ) */
function eulerFor(d: [number, number, number]): [number, number, number] {
  const [x, y, z] = d, l = Math.hypot(x, y, z) || 1, nx = x / l, ny = y / l, nz = z / l;
  const pitch = Math.atan2(nz, ny), roll = -Math.atan2(nx, Math.hypot(ny, nz));
  const r = (v: number) => Math.round(v * 180 / Math.PI * 100) / 100;
  return [r(pitch), 0, r(roll)];
}

/** the older burst format as Unity's layout, looking as it did: its age ran at 0.6 a second, so lifetimes are ÷ 0.6,
 * speeds and turns × 0.6, gravity × 0.36; its colour faded to `dead` (or to transparent) unless a gradient replaced it */
export function fromBurst(b: BurstDef): ParticleDef {
  const K = 0.6, r2 = (v: number) => Math.round(v * 1000) / 1000, two = (a: number, c: number): MinMax => (a === c ? r2(a) : { mode: "two", min: r2(a), max: r2(c) });
  const life: [number, number] = [b.life[0] / K, b.life[1] / K];
  const type = b.shape ?? (b.cone !== undefined ? "cone" : b.up ? "hemisphere" : "sphere");
  const d = defaultParticles(b.tex);
  const fade: Gradient = [[0, [1, 1, 1, 1]], [1, [1, 1, 1, 0]]];
  const dead = b.dead;
  const color: MinMaxColor = b.colorGrad
    ? { mode: "twoGradients", min: b.colorGrad.map(([t, a]) => [t, a]), max: b.colorGrad.map(([t, , c]) => [t, c]) }
    : dead ? { mode: "twoGradients", min: [[0, b.color1], [1, dead]], max: [[0, b.color2], [1, dead]] } : { mode: "gradient", gradient: fade };
  return {
    main: { ...d.main, duration: b.rate ? 5 : r2(life[1]), looping: !!b.rate, startLifetime: two(life[0], life[1]), startSpeed: two(b.power[0] * K, b.power[1] * K),
      startSize: two(b.size[0], b.size[1]), startRotation: b.spin ? { mode: "two", min: 0, max: 360 } : 0,
      // a gradient replaced the start colour (Babylon's), so it is white then; without one the colours are kept and faded
      startColor: b.colorGrad || dead ? [1, 1, 1, 1] : (b.color1.join() === b.color2.join() ? b.color1 : { mode: "two", min: b.color1, max: b.color2 }),
      gravityModifier: r2((b.gravity ?? 0) * K * K), playOnAwake: !!b.rate && b.awake !== false, maxParticles: b.capacity },
    emission: { enabled: true, rateOverTime: b.rate ?? 0, bursts: b.rate ? [] : [{ time: 0, count: b.count, cycles: 1, interval: 0.01 }] },
    shape: { ...d.shape, type, radius: b.radius, angle: b.cone ?? 25, arc: b.arc ?? 360, box: b.box ?? [1, 1, 1], position: [0, b.height, 0],
      rotation: b.dir ? eulerFor(b.dir) : [0, 0, 0], randomizeDirection: type === "sphere" || type === "hemisphere" ? 1 : 0 },
    velocityOverLifetime: d.velocityOverLifetime,
    limitVelocityOverLifetime: b.limit ? { enabled: true, speed: two(b.limit[0] * K, b.limit[1] * K), dampen: b.damp ?? 0, drag: 0 } : d.limitVelocityOverLifetime,
    forceOverLifetime: d.forceOverLifetime,
    colorOverLifetime: { enabled: true, color },
    sizeOverLifetime: b.sizeCurve ? { enabled: true, size: { mode: "curve", curve: b.sizeCurve.map(([t, k]) => [t, k]) } } : d.sizeOverLifetime,
    rotationOverLifetime: b.spin ? { enabled: true, angularVelocity: two(b.spin[0] * K, b.spin[1] * K) } : d.rotationOverLifetime,
    textureSheetAnimation: b.sheet ? { enabled: true, tiles: [b.sheet.cols, b.sheet.rows], animation: b.sheet.animate ? "wholeSheet" : "randomFrame", cycles: 1 } : d.textureSheetAnimation,
    renderer: { renderMode: b.stretch ? "stretched" : "billboard", texture: b.tex, blend: b.add ? "additive" : "alpha" },
  };
}
