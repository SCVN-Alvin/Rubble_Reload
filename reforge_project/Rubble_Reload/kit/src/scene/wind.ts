// Kit. Wind: a plant, a flag, a 2D sprite of a tree sways in the wind, bent in the vertex shader (no animation, no
// bones; the earlier Pizza build's corn field, the look approved there). A material sways when its definition has
// `wind` (materials.json): the plant's height (where the bend is full, in the mesh's own units), and optionally `root`
// (the mesh's own y of its foot: a quad centred on its origin has it at −height/2), `hold` (the share of the height from
// the root that stays still: 0 the bend starts at the root, 0.3 the lowest third does not move) and `amount` (this
// material's share of the scene's wind: 0.5 a stiffer plant, 2 a looser one). The bend grows with the square of the
// height above the hold, so the root never moves and the top moves most. The scene's wind, one for every material, is
// the layout's `render.wind` (strength, gust, speed, direction), tuned live in the edit mode's Lighting tab.
// The sway is in the drawn shape only: a shadow, a click on the object and a toon outline's hull keep its still shape (a
// small difference at these sizes); the scene's time is the materials' clock, so a paused game holds the plants where
// they are. A sprite's quad (four corners) is made finer once it sways (tessellateForWind), so it bends instead of leaning.
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { Material } from "@babylonjs/core/Materials/material";
import type { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { Scene } from "@babylonjs/core/scene";

/** the scene's wind (layout `render.wind`): `strength` the steady bend at the top of a plant (in its own units per
 * unit of height, about), `gust` what a gust adds, `speed` how fast it sways, `direction` the way it blows over the ground
 * in degrees as Unity turns an object about y (0 toward +z, 90 toward +x; the waves run across the field that way) */
export interface WindSettings { strength: number; gust: number; speed: number; direction: number }
/** a material's sway (materials.json `wind`) */
export interface WindDef { height: number; root?: number; hold?: number; amount?: number }

/** the earlier Pizza build's wind (mat.js WIND: strength 0.11, gust 0.16, speed 1.6, dir (0.55, 0.35) on x, z = 57.5°),
 * the approved look */
export const WIND_DEFAULTS: WindSettings = { strength: 0.11, gust: 0.16, speed: 1.6, direction: 57.5 };
/** how far apart the waves run over the field: the earlier build's direction was not a unit vector (length 0.652), and its
 * length set this spacing */
const WAVE = 0.652;

/** the scene's wind now and its clock (one for every material; materials.ts advances the clock) */
export const wind = { ...structuredClone(WIND_DEFAULTS), time: 0 };

/** the layout's wind (missing keys at the defaults) */
export function setWind(w?: Partial<WindSettings> | null) {
  const d = WIND_DEFAULTS;
  wind.strength = num(w?.strength, d.strength); wind.gust = num(w?.gust, d.gust); wind.speed = num(w?.speed, d.speed);
  wind.direction = num(w?.direction, d.direction);
}
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

export class WindPlugin extends MaterialPluginBase {
  height = 1; root = 0; hold = 0; amount = 1;

  constructor(material: Material, def: WindDef) {
    super(material, "Wind", 150, { PKWIND: false });
    this.set(def);
    this._enable(true);
  }
  set(def: WindDef) {
    this.height = Math.max(1e-3, num(def.height, 1)); this.root = num(def.root, 0);
    this.hold = Math.min(0.95, Math.max(0, num(def.hold, 0))); this.amount = Math.max(0, num(def.amount, 1));
  }

  override getClassName() { return "WindPlugin"; }
  override prepareDefines(defines: MaterialDefines) { defines.PKWIND = true; }

  override getUniforms() {
    return {
      ubo: [
        { name: "pkWindA", size: 4, type: "vec4" },
        { name: "pkWindB", size: 4, type: "vec4" },
        { name: "pkWindT", size: 1, type: "float" },
      ],
      vertex: `#ifdef PKWIND
uniform vec4 pkWindA; uniform vec4 pkWindB; uniform float pkWindT;
#endif`,
    };
  }

  override bindForSubMesh(ubo: UniformBuffer) {
    const a = (wind.direction * Math.PI) / 180;
    ubo.updateFloat4("pkWindA", wind.strength * this.amount, wind.gust * this.amount, wind.speed, this.height);
    ubo.updateFloat4("pkWindB", Math.sin(a) * WAVE, Math.cos(a) * WAVE, this.root, this.hold);
    ubo.updateFloat("pkWindT", wind.time);
  }

  override getCustomCode(shaderType: string) {
    if (shaderType !== "vertex") return null;
    // the earlier build's bend: two waves across the field (by the object's place, so neighbours move out of step) and a
    // gust that comes and goes, along the object's own x (a sprite bends sideways, as it faces) with a small dip so the
    // top keeps its length; × the height above the held part, squared
    return {
      CUSTOM_VERTEX_UPDATE_WORLDPOS: `#ifdef PKWIND
{
  vec3 wRoot = finalWorld[3].xyz;
  float wH = clamp((positionUpdated.y - pkWindB.z) / pkWindA.w, 0.0, 1.0);
  wH = clamp((wH - pkWindB.w) / (1.0 - pkWindB.w), 0.0, 1.0); wH *= wH;
  float wPhase = dot(wRoot.xz, pkWindB.xy);
  float wWave = sin(pkWindT * pkWindA.z - wPhase * 1.1) * 0.7 + sin(pkWindT * pkWindA.z * 1.7 + wRoot.x * 1.9 + wRoot.z * 1.3) * 0.3;
  float wGust = smoothstep(0.55, 1.0, sin(pkWindT * pkWindA.z * 0.45 - wPhase * 0.5) * 0.5 + 0.5);
  float wBend = (pkWindA.x + pkWindA.y * wGust) * (wWave * 0.6 + 0.4 * wGust) * wH;
  worldPos.xyz += finalWorld[0].xyz * wBend - finalWorld[1].xyz * (abs(wBend) * 0.18);
}
#endif`,
    };
  }
}

/** a mesh too coarse to bend (a sprite's quad has its four corners only: it would lean as one flat piece, its foot and its
 * held part moving with the rest) gets more vertices: each triangle split in four, again until it has 128 or more, every
 * vertex attribute interpolated (normals renormalised); the shape and the picture stay the same. Its geometry is shared, so
 * every mesh drawing it (instances, thin instances, clones) gets it once. A skinned or already detailed mesh is left. */
const MIN_TRIS = 128, MAX_VERTS = 64;
const done = new WeakSet<object>();
export function tessellateForWind(mesh: Mesh) {
  const g = mesh.geometry;
  if (!g || done.has(g) || mesh.skeleton) return;
  done.add(g);
  let idx = Array.from(mesh.getIndices() ?? []);
  const n0 = mesh.getTotalVertices();
  if (!idx.length || n0 > MAX_VERTS || idx.length / 3 >= MIN_TRIS) return;
  const kinds = mesh.getVerticesDataKinds().filter((k) => !/matrices/i.test(k));
  const data = new Map<string, { v: number[]; s: number }>();
  for (const k of kinds) { const v = mesh.getVerticesData(k); const b = mesh.getVertexBuffer(k); if (v && b) data.set(k, { v: Array.from(v), s: b.getSize() }); }
  let count = n0;
  while (idx.length / 3 < MIN_TRIS) {
    const mid = new Map<string, number>(), next: number[] = [];
    const midOf = (a: number, b: number) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`; let m = mid.get(key);
      if (m === undefined) {
        m = count++; mid.set(key, m);
        for (const [k, d] of data) {
          const p: number[] = [];
          for (let i = 0; i < d.s; i++) p.push((d.v[a * d.s + i] + d.v[b * d.s + i]) / 2);
          if (k === "normal") { const l = Math.hypot(p[0], p[1], p[2]) || 1; p[0] /= l; p[1] /= l; p[2] /= l; }
          d.v.push(...p);
        }
      }
      return m;
    };
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], ab = midOf(a, b), bc = midOf(b, c), ca = midOf(c, a);
      next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    idx = next;
  }
  for (const [k, d] of data) mesh.setVerticesData(k, d.v, mesh.getVertexBuffer(k)?.isUpdatable() ?? false, d.s);
  mesh.setIndices(idx, count);
  mesh.refreshBoundingInfo();
}

/** every mesh drawing with a swaying material, made fine enough to bend (above); run before a frame is drawn */
export function tessellateWindMeshes(scene: Scene) {
  for (const m of scene.meshes) {
    const src = (m as InstancedMesh).sourceMesh ?? (m as Mesh);
    const mat = src.material as Material | null;
    if (mat && mat.pluginManager?.getPlugin("Wind") && src.getClassName() === "Mesh") tessellateForWind(src);
  }
}
