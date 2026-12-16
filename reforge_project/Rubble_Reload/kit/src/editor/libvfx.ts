// Kit. Dev only: a VFX from the Asset Library (Supercent-Vietnam/asset_library: a Unity particle prefab, read by the
// library as JSON: `particle_prefab` in its library.py) turned into the kit's FX objects (fx/particledef.ts), one a
// particle system, placed as Unity places them under the prefab's root. The same rules as ship/unity-particles.mjs, which
// reads the Unity YAML itself; the library's reading is an approximation (its own word: `approximate`): its curves keep
// their keys without their slopes (played as straight lines between keys), and it keeps only the modules a VFX mostly
// uses (Main, Emission, Shape, Velocity, Force, Color, Size and Rotation over Lifetime, Texture Sheet, the Renderer's mode
// and its material). What is left out is said in `notes`.
import type { Burst, Curve, Gradient, MinMax, MinMaxColor, ParticleDef, RGBA, ShapeKind } from "../fx/particledef";

/** the library's MinMaxCurve: mode (0 constant, 1 curve, 2 two curves, 3 two constants), scalar, min scalar, curves */
interface LibCurve { m: number; s: number; n: number; c?: [number, number][]; d?: [number, number][] }
/** a plain Gradient: colour keys (t, r, g, b) and alpha keys (t, a) */
interface LibGradient { c: [number, number, number, number][]; a: [number, number][] }
/** the library's MinMaxGradient: mode (0 colour, 1 gradient, 2 two colours, 3 two gradients, 4 random colour) */
interface LibColor { m: number; a: number[]; b: number[]; g?: LibGradient | null; h?: LibGradient | null }
export interface LibSystem {
  name: string; active: boolean; position: number[]; rotation: number[]; scale: number[];
  duration: number; looping: boolean; delay?: LibCurve | null; prewarm?: boolean; simulationSpeed?: number;
  lifetime?: LibCurve | null; speed?: LibCurve | null; size?: LibCurve | null; rotation0?: LibCurve | null; color?: LibColor | null;
  gravity?: LibCurve | null; maxParticles?: number; world?: boolean;
  shape?: { enabled: boolean; type: number; angle: number; radius: number; radiusThickness?: number; arc: number; position: number[]; rotation: number[]; scale: number[] } | null;
  emission?: { enabled: boolean; rate?: LibCurve | null; distance?: LibCurve | null; bursts?: { time: number; count?: LibCurve | null; cycles: number; interval: number }[] } | null;
  sizeOverLifetime?: LibCurve | null; colorOverLifetime?: LibColor | null; rotationOverLifetime?: LibCurve | null;
  velocity?: { x?: LibCurve | null; y?: LibCurve | null; z?: LibCurve | null; world?: boolean } | null;
  force?: { x?: LibCurve | null; y?: LibCurve | null; z?: LibCurve | null } | null;
  sheet?: { x: number; y: number; frame?: LibCurve | null; cycles: number } | null;
  renderMode?: number;
  material?: { id?: string; name?: string; texture?: string | null; color?: number[] | null; additive?: boolean } | null;
}
/** one FX object of the prefab: its name, place (Unity's, under the prefab's root) and particles */
export interface VfxObject { name: string; pos: [number, number, number]; rot: [number, number, number, number]; scl: [number, number, number]; active: boolean; particles: ParticleDef }

const r4 = (x: number) => Math.round((Number.isFinite(x) ? x : 0) * 1e4) / 1e4;
const D = 180 / Math.PI;
/** Unity's ParticleSystemShapeType → the kit's shape (as ship/unity-particles.mjs) */
const SHAPES: Record<number, ShapeKind> = { 0: "sphere", 1: "sphere", 2: "hemisphere", 3: "hemisphere", 4: "cone", 7: "cone", 8: "cone", 9: "cone", 5: "box", 15: "box", 16: "box", 10: "circle", 11: "circle", 12: "edge", 17: "circle", 18: "box" };

const keys = (k: [number, number][] | undefined, mult: number): Curve => (k?.length ? k : [[0, 1], [1, 1]]).filter(([t]) => t >= 0 && t <= 1).map(([t, v]) => [r4(t), r4(v * mult)]);
const flat = (k: [number, number][] | undefined) => !k?.length || k.every(([, v]) => Math.abs(v - k[0][1]) < 1e-6);
/** a value over the particle's life (constant, two, curve, two curves) */
function life(c: LibCurve | null | undefined, mult = 1, dflt = 0): MinMax {
  if (!c) return dflt;
  if (c.m === 0) return r4(c.s * mult);
  if (c.m === 3) return { mode: "two", min: r4(c.n * mult), max: r4(c.s * mult) };
  if (c.m === 1) return flat(c.c) ? r4((c.c?.[0]?.[1] ?? 1) * c.s * mult) : { mode: "curve", curve: keys(c.c, c.s * mult) };
  return { mode: "twoCurves", min: keys(c.d, c.s * mult), max: keys(c.c, c.s * mult) };
}
/** a start value (constant or two): a curve over the duration becomes the range of its values */
function start(c: LibCurve | null | undefined, notes: string[], what: string, mult = 1, dflt = 0): MinMax {
  if (!c) return dflt;
  if (c.m === 0) return r4(c.s * mult);
  if (c.m === 3) return c.n === c.s ? r4(c.s * mult) : { mode: "two", min: r4(c.n * mult), max: r4(c.s * mult) };
  const vals = [...(c.c ?? []), ...(c.m === 2 ? c.d ?? [] : [])].map(([, v]) => v * c.s * mult);
  notes.push(`${what}: a curve over the duration, played as the range of its values`);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  return lo === hi ? r4(lo) : { mode: "two", min: r4(lo), max: r4(hi) };
}
const constant = (c: LibCurve | null | undefined) => r4(c ? c.s : 0);
const rgba = (c: number[] | undefined): RGBA => [r4(c?.[0] ?? 1), r4(c?.[1] ?? 1), r4(c?.[2] ?? 1), r4(c?.[3] ?? 1)];
/** a Gradient as (t, rgba) keys: its colour and alpha keys merged */
function gradient(g: LibGradient | null | undefined): Gradient {
  const ck = g?.c?.length ? g.c : [[0, 1, 1, 1], [1, 1, 1, 1]], ak = g?.a?.length ? g.a : [[0, 1], [1, 1]];
  const lerp = (ks: number[][], t: number): number[] => {
    if (t <= ks[0][0]) return ks[0].slice(1);
    for (let i = 1; i < ks.length; i++) if (t <= ks[i][0]) { const a = ks[i - 1], b = ks[i], f = (t - a[0]) / ((b[0] - a[0]) || 1); return a.slice(1).map((v, j) => v + (b[j + 1] - v) * f); }
    return ks[ks.length - 1].slice(1);
  };
  const ts = [...new Set([...ck.map((k) => k[0]), ...ak.map((k) => k[0])])].sort((a, b) => a - b);
  return ts.map((t) => { const [r, gg, b] = lerp(ck as number[][], t), [a] = lerp(ak as number[][], t); return [r4(t), [r4(r), r4(gg), r4(b), r4(a)]]; });
}
/** a MinMaxGradient: as a start colour (a gradient over the duration: its first colour) or over the particle's life */
function colors(c: LibColor | null | undefined, isStart: boolean, notes: string[], what: string): MinMaxColor {
  if (!c) return [1, 1, 1, 1];
  switch (c.m) {
    case 0: return rgba(c.a);
    case 2: return { mode: "two", min: rgba(c.b), max: rgba(c.a) };
    case 1: { const g = gradient(c.g); if (isStart) { notes.push(`${what}: a gradient over the duration, played as its first colour`); return g[0][1]; } return { mode: "gradient", gradient: g }; }
    case 3: { const g = gradient(c.g), h = gradient(c.h); if (isStart) { notes.push(`${what}: two gradients over the duration, played as their first colours`); return { mode: "two", min: h[0][1], max: g[0][1] }; } return { mode: "twoGradients", min: h, max: g }; }
    default: { const g = gradient(c.g); notes.push(`${what}: Random Color, played as the gradient's two ends`); return { mode: "two", min: g[0][1], max: g[g.length - 1][1] }; }
  }
}
const times = (c: MinMaxColor, t: RGBA): MinMaxColor => (Array.isArray(c) ? (c.map((v, j) => r4(v * t[j])) as RGBA) : c.mode === "two" ? { mode: "two", min: times(c.min, t) as RGBA, max: times(c.max, t) as RGBA } : c);

// quaternions (Unity and the kit share the axes and the Euler order Z, X, Y)
type Q = [number, number, number, number];
const qmul = (a: Q, b: Q): Q => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qaxis = (ax: number[], deg: number): Q => { const h = (deg * Math.PI) / 360, s = Math.sin(h); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)]; };
const qeuler = ([x, y, z]: number[]): Q => qmul(qmul(qaxis([0, 1, 0], y), qaxis([1, 0, 0], x)), qaxis([0, 0, 1], z));
function eulerOf(q: Q): [number, number, number] {
  const [x, y, z, w] = q;
  const m02 = 2 * (x * z + w * y), m12 = 2 * (y * z - w * x), m22 = 1 - 2 * (x * x + y * y), m10 = 2 * (x * y + w * z), m11 = 1 - 2 * (x * x + z * z);
  return [r4(Math.asin(Math.max(-1, Math.min(1, -m12))) * D), r4(Math.atan2(m02, m22) * D), r4(Math.atan2(m10, m11) * D)];
}

/** one of the library's particle systems as the kit's particles; `texture` names the kit texture its material's picture
 * was imported as (null: none came) */
export function vfxParticles(s: LibSystem, texture: string | null, notes: string[]): ParticleDef {
  const w = s.name, sh = s.shape, em = s.emission, mat = s.material;
  const type: ShapeKind = sh?.enabled ? SHAPES[sh.type] ?? "sphere" : "sphere";
  if (sh?.enabled && !(sh.type in SHAPES)) notes.push(`${w}: shape type ${sh.type} (a mesh, sprite or renderer shape), played as a sphere`);
  // the shape's rotation turned so its Z (Unity's axis) is the kit's Y
  const shapeRot = eulerOf(qmul(qeuler(sh?.rotation ?? [0, 0, 0]), qaxis([1, 0, 0], 90)));
  const sc = sh?.scale ?? [1, 1, 1];
  const thick = sh?.enabled && sh.radiusThickness !== undefined && sh.radiusThickness < 1 && ["sphere", "hemisphere", "cone", "circle"].includes(type) ? { radiusThickness: r4(Math.max(0, sh.radiusThickness)) } : {};
  const tint = rgba(mat?.color ?? undefined);
  const rate = em?.rate ? (em.rate.m === 0 ? r4(em.rate.s) : (() => { const v = start(em.rate, notes, `${w} Rate over Time`); return typeof v === "number" ? v : r4((v as { min: number; max: number }).min / 2 + (v as { min: number; max: number }).max / 2); })()) : 0;
  if (em?.distance && em.distance.s) notes.push(`${w}: Rate over Distance, not played`);
  const bursts: Burst[] = (em?.bursts ?? []).map((b) => ({ time: r4(b.time), count: start(b.count, notes, `${w} burst count`, 1, 0), cycles: b.cycles || 1, interval: r4(b.interval || 0.01) }));
  const v = s.velocity, f = s.force;
  const some = (c: LibCurve | null | undefined) => !!c && (c.m !== 0 || c.s !== 0);
  const linear = v && [v.x, v.y, v.z].some(some) ? ([life(v.x), life(v.y), life(v.z)] as [MinMax, MinMax, MinMax]) : undefined;
  const mode = s.renderMode ?? 0;
  if (mode === 4) notes.push(`${w}: mesh particles (the library sends no mesh), played as billboards`);
  // the material: its picture (Unity draws plain white where a material has none), additive or alpha blended
  const tex = mat ? texture ?? "Default-White" : "Default-White";
  if (mat?.texture && !texture) notes.push(`${w}: its texture did not come with it, drawn plain white`);
  return {
    main: {
      duration: r4(s.duration || 5), looping: !!s.looping, startDelay: constant(s.delay),
      startLifetime: start(s.lifetime, notes, `${w} Start Lifetime`, 1, 5), startSpeed: start(s.speed, notes, `${w} Start Speed`, 1, 5),
      startSize: start(s.size, notes, `${w} Start Size`, 1, 1), startRotation: start(s.rotation0, notes, `${w} Start Rotation`, D, 0),
      startColor: times(colors(s.color, true, notes, `${w} Start Color`), tint), gravityModifier: constant(s.gravity),
      simulationSpace: s.world ? "world" : "local", simulationSpeed: r4(s.simulationSpeed ?? 1), playOnAwake: true, maxParticles: s.maxParticles ?? 1000,
      ...(s.prewarm && s.looping ? { prewarm: true } : {}),
    },
    emission: { enabled: !!em?.enabled, rateOverTime: rate, bursts },
    shape: { enabled: !!sh?.enabled, type, radius: r4(sh?.radius ?? 1), angle: r4(sh?.angle ?? 25), arc: r4(sh?.arc ?? 360), box: [r4(sc[0]), r4(sc[2]), r4(sc[1])],
      position: (sh?.position ?? [0, 0, 0]).map(r4) as [number, number, number], rotation: shapeRot, randomizeDirection: 0, ...thick },
    velocityOverLifetime: { enabled: !!linear, speedModifier: 1, ...(linear ? { linear, ...(v?.world ? { space: "world" as const } : {}) } : {}) },
    limitVelocityOverLifetime: { enabled: false, speed: 1, dampen: 0, drag: 0 },
    forceOverLifetime: { enabled: !!f, force: f ? [constant(f.x), constant(f.y), constant(f.z)] : [0, 0, 0] },
    colorOverLifetime: { enabled: !!s.colorOverLifetime, color: s.colorOverLifetime ? colors(s.colorOverLifetime, false, notes, `${w} Color over Lifetime`) : [1, 1, 1, 1] },
    sizeOverLifetime: { enabled: !!s.sizeOverLifetime, size: s.sizeOverLifetime ? life(s.sizeOverLifetime) : 1 },
    rotationOverLifetime: { enabled: !!s.rotationOverLifetime, angularVelocity: s.rotationOverLifetime ? life(s.rotationOverLifetime, D) : 0 },
    textureSheetAnimation: { enabled: !!s.sheet, tiles: [s.sheet?.x ?? 1, s.sheet?.y ?? 1], animation: "wholeSheet", cycles: s.sheet?.cycles ?? 1 },
    renderer: { renderMode: mode === 1 ? "stretched" : mode === 2 ? "horizontal" : mode === 3 ? "vertical" : "billboard", texture: tex, blend: mat?.additive ? "additive" : "alpha",
      ...(mode === 1 ? { lengthScale: 2, speedScale: 0 } : {}) },
  };
}

/** a VFX's systems as FX objects under the prefab's root, each named once (Unity lets two share a name, a path may not);
 * `texOf(id)`: the kit texture a library texture was imported as */
export function vfxObjects(json: { systems?: LibSystem[] }, texOf: (id: string | null | undefined) => string | null, notes: string[]): VfxObject[] {
  const taken = new Set<string>();
  return (json.systems ?? []).map((s) => {
    const base = (s.name || "Particle System").replace(/[/\\]/g, "_");
    let name = base; for (let k = 2; taken.has(name); k++) name = `${base} ${k}`; taken.add(name);
    const p = s.position ?? [0, 0, 0], q = s.rotation ?? [0, 0, 0, 1], sc = s.scale ?? [1, 1, 1];
    return { name, pos: [r4(p[0]), r4(p[1]), r4(p[2])], rot: [r4(q[0]), r4(q[1]), r4(q[2]), r4(q[3])], scl: [r4(sc[0]), r4(sc[1]), r4(sc[2])], active: s.active !== false,
      particles: vfxParticles(s, texOf(s.material?.texture), notes) };
  });
}
