// Kit (lifted from v2's world/merge.ts). Static scenery merged into one mesh per material. On Android, Chrome's GPU process replays every WebGL call, and
// ~130 draws a frame (main + shadow pass) left digging at 56–58 fps on the Galaxy S21+. The ground tiles, rocks and
// the foot bridge never move, toggle or animate (no clip root or game code reaches them), so each family's
// placements (plain meshes, instances, thin instances) are baked with their world matrices into one mesh per
// material: the same geometry and transform they rendered with, in one draw per pass.
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Matrix } from "@babylonjs/core/Maths/math.vector";
import type { World } from "./world";
import type { Lighting } from "./lighting";

interface Item { geometry: Mesh; world: Matrix; cast: boolean; remove: () => void }

/** `families`: layout path prefixes whose placements never move, toggle or animate */
export function mergeStatic(world: World, lighting: Lighting, families: string[]): { draws: number; merged: number } {
  // (what is under a LOD Group stays its own: its levels are switched on and off one at a time, scene/lod.ts; so does
  // what is under a Constraint: it moves, systems/constraints.ts)
  const lodRoots = world.placed.filter((n) => (n.components ?? []).some((c) => c.type === "LODGroup" || c.type.endsWith("Constraint"))).map((n) => n.path);
  const inFamily = (p: string) => families.some((f) => p.startsWith(f)) && !lodRoots.some((r) => p === r || p.startsWith(r + "/"));
  const casters = new Set(lighting.shadows.getShadowMap()!.renderList);
  // thin masters qualify only when every one of their placements is in a family
  const thinPaths = new Map<Mesh, string[]>();
  for (const [p, r] of world.thin) (thinPaths.get(r.master) ?? thinPaths.set(r.master, []).get(r.master)!).push(p);
  const groups = new Map<string, Item[]>();
  const add = (geometry: Mesh, wm: Matrix, cast: boolean, remove: () => void) => {
    const mat = geometry.material;
    if (!mat || geometry.renderOutline || world.hasOutline(geometry) || !geometry.getTotalVertices()) return;
    // a mesh of several sub-meshes drawn with a material each (a body and its glass: World.materialFor) stays its own
    if ((geometry.subMeshes?.length ?? 0) > 1 && mat.getClassName() === "MultiMaterial") return;
    // a swaying material stays out (wind.ts): its bend reads each plant's own place and its vertices' height above its
    // foot, which a merge bakes away (Codex's audit of SK: merged plants swayed as one and bent at their roots)
    if (mat.pluginManager?.getPlugin("Wind")) return;
    const kinds = geometry.getVerticesDataKinds().filter((k) => k !== "color").sort().join(",");
    const key = `${mat.uniqueId}|${geometry.receiveShadows}|${cast}|${geometry.renderingGroupId}|${geometry.alphaIndex}|${kinds}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push({ geometry, world: wm, cast, remove });
  };
  for (const [master, paths] of thinPaths) {
    if (!master.isEnabled() || !paths.every(inFamily)) continue;
    const base = master.computeWorldMatrix(true);
    const mats = master.thinInstanceGetWorldMatrices();
    mats.forEach((m, i) => add(master, m.multiply(base), casters.has(master), i === 0 ? () => { lighting.shadows.removeShadowCaster(master, false); master.dispose(); } : () => {}));
  }
  for (const [p, m] of world.meshes) {
    if (!inFamily(p) || !m.isEnabled()) continue;
    const geometry = ((m as AbstractMesh & { sourceMesh?: Mesh }).sourceMesh ?? m) as Mesh;
    add(geometry, m.computeWorldMatrix(true).clone(), casters.has(m), () => { lighting.shadows.removeShadowCaster(m, false); m.dispose(); world.meshes.delete(p); });
  }
  let draws = 0, merged = 0;
  for (const items of groups.values()) {
    if (items.length < 2) continue;
    const first = items[0].geometry;
    const parts = items.map((it) => {
      const vd = VertexData.ExtractFromMesh(it.geometry, true, true);
      vd.colors = null;
      vd.transform(it.world);
      // transform() reverses the winding for a mirrored matrix; mirrored placements already use pre-flipped geometry
      // (World keeps a flipped master for them), so undo that second flip
      if (it.world.determinant() < 0 && vd.indices) for (let i = 0; i < vd.indices.length; i += 3) { const t = vd.indices[i + 1]; vd.indices[i + 1] = vd.indices[i + 2]; vd.indices[i + 2] = t; }
      return vd;
    });
    const vertices = parts.reduce((n, p) => n + p.positions!.length / 3, 0);
    const vd = parts[0].merge(parts.slice(1), vertices > 65535); // 16-bit indices when they fit (no extra shader variant)
    const mesh = new Mesh(`static:${first.material!.name}`, first.getScene());
    vd.applyToMesh(mesh, false);
    // applyToMesh takes a side orientation from the extracted data (1 here); keep the source's (0), or every face culls inside out
    mesh.sideOrientation = first.sideOrientation;
    mesh.overrideMaterialSideOrientation = first.overrideMaterialSideOrientation;
    mesh.material = first.material;
    mesh.receiveShadows = first.receiveShadows;
    mesh.renderingGroupId = first.renderingGroupId;
    mesh.alphaIndex = first.alphaIndex;
    mesh.hasVertexAlpha = false;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    if (items[0].cast) lighting.addCaster(mesh);
    draws += new Set(items.map((it) => it.geometry)).size; merged++; // draws before: one per master (thin or instanced batch)
    for (const it of items) it.remove();
  }
  return { draws, merged };
}
