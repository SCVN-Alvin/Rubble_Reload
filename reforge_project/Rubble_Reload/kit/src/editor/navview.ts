// Kit. Dev only: the Nav Grid in the edit mode's Scene view, as Unity shows a NavMesh (Tyler, 2026-11-30: "Xem vùng đi
// được (NavGrid) trong Scene view"): the cells a walker of the scene's Navigation settings (layout.render.nav: Agent
// Radius, Height, Step Height; a helper's own radius aside) can stand on, blue over the floor; the walls (the Wall layer's boxes), the drawn meshes in a walker's way
// (Unity's NavMesh bake: a platform, a block, a post; navgrid.ts' meshObstacles) and a walker's width round them left
// out. What systems/navgrid.ts finds its paths through, so a wall or a block moved or switched off shows at once (checked
// twice a second). The game's own walls added at play (a counter, a block until it breaks) do not show; the grid is flat:
// a platform's top is not part of it.
import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Layout } from "../scene/layout";
import { Zones } from "../systems/zones";
import { NavGrid, meshObstacles, navSettings } from "../systems/navgrid";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Obb } from "../systems/zones";


export function navView(o: { scene: Scene; layout: () => Layout; wallLayer: number; layerMask: number; on: () => boolean;
  /** the meshes that move in the game (the player, a ball, a Rigidbody): never obstacles */ moving: (m: AbstractMesh) => boolean }) {
  const nav = () => navSettings(o.layout().render.nav);
  let mesh: Mesh | null = null, sig = "", last = 0, cells = 0, free = 0;
  const mat = new StandardMaterial("edit:navgrid", o.scene);
  mat.disableLighting = true; mat.emissiveColor = new Color3(0.25, 0.6, 1); mat.diffuseColor = Color3.Black(); mat.specularColor = Color3.Black();
  mat.alpha = 0.32; mat.backFaceCulling = false; mat.disableDepthWrite = true; mat.zOffset = -2; mat.fogEnabled = false;
  const build = (zones: Zones, statics: Obb[]) => {
    const g = new NavGrid(zones, 0.5, () => statics).grid(nav().radius), inset = g.cell * 0.08, y = 0.03;
    const pos: number[] = [], idx: number[] = [];
    cells = g.nx * g.nz; free = 0;
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
      if (g.blocked[j * g.nx + i]) continue;
      free++;
      const x0 = g.x0 + i * g.cell + inset, x1 = g.x0 + (i + 1) * g.cell - inset, z0 = g.z0 + j * g.cell + inset, z1 = g.z0 + (j + 1) * g.cell - inset, k = pos.length / 3;
      pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
      idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
    mesh?.dispose(); mesh = null;
    if (!idx.length) return;
    mesh = new Mesh("edit:navgrid", o.scene);
    const vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.normals = pos.map((_, n) => (n % 3 === 1 ? 1 : 0)); vd.applyToMesh(mesh);
    mesh.material = mat; mesh.isPickable = false; mesh.layerMask = o.layerMask; mesh.renderingGroupId = 1; mesh.alwaysSelectAsActiveMesh = true;
    mesh.metadata = { notGround: true };
  };
  o.scene.onBeforeRenderObservable.add(() => {
    const on = o.on();
    if (!on) { if (mesh) mesh.setEnabled(false); return; }
    const now = performance.now();
    if (mesh && now - last < 500) { mesh.setEnabled(true); return; }
    last = now;
    const ns = nav(), zones = new Zones(o.layout(), o.wallLayer), statics = meshObstacles(o.scene, (m) => (m.layerMask & o.layerMask) !== 0 || o.moving(m), { step: ns.step, height: ns.height });
    // (a cheap fingerprint of the walls and the obstacles' triangles: a big map has thousands of them, read twice a second)
    let f = 0; for (const w of [...zones.walls, ...statics]) f = (f * 31 + Math.round(w.cx * 97) + Math.round(w.cz * 89) * 7 + Math.round(w.hx * 83) * 13 + Math.round(w.hz * 79) * 17 + (w.enabled ? 1 : 0)) % 2147483647;
    const s = `${ns.radius}|${ns.height}|${ns.step}|${zones.walls.length}|${statics.length}|${f}`;
    if (s !== sig || !mesh) { sig = s; build(zones, statics); }
    mesh?.setEnabled(true);
  });
  /** dev / tests: the grid's cells and the free ones last built, and whether it shows */
  return { counts: () => ({ cells, free, shown: !!mesh?.isEnabled() }) };
}
