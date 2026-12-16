// Kit. Unity's LOD Group: an object drawn by one of its levels at a time, chosen by how tall it stands on the screen.
// LOD 0 (the full model) while its height is at least `h0` % of the screen's, LOD 1 down to `h1` %, LOD 2 down to `h2` %,
// then nothing (Culled) or LOD 2 still. Each level is an object under it (its renderers); a level left empty is skipped
// (the one before it goes on). Its height on the screen: the largest side of its bounds as they stood at the start
// (times how much bigger it is scaled now) over the camera's view height at its distance (an orthographic camera's: its
// own height). Used by the LODGroup component in the game and by the edit mode's Scene view, as Unity's Scene view shows
// the level its camera sees.
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

export interface LodDef {
  /** the objects under it holding each level's renderers (paths); empty: no such level */
  lod0: string; lod1: string; lod2: string;
  /** where each level ends: its height on the screen in % of the screen's (Unity's LOD Group bar: 60, 30, 10) */
  h0: number; h1: number; h2: number;
  /** below the last level: nothing drawn (Unity's Culled); off: the last level stays */
  culled: boolean;
}
export const LOD_DEFAULTS: LodDef = { lod0: "", lod1: "", lod2: "", h0: 60, h1: 30, h2: 10, culled: true };

const scaleOf = (n: TransformNode) => { const s = n.absoluteScaling; return Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)) || 1; };

export class Lod {
  /** the level drawn now (0, 1, 2; -1: none, Culled) and its height on the screen (0 … 1) when last seen */
  level = -2; height = 0;
  private size = 1; private scale0 = 1; private center = Vector3.Zero();
  /** `active`: whether a level's object is active in the data (a level saved inactive is never turned on by its distance:
   * the second review of 2026-12-03, the edit view showed it and the Animation window recorded it on); none: every one */
  constructor(readonly node: TransformNode, public d: LodDef, private find: (path: string) => TransformNode | null, private active: (path: string) => boolean = () => true) { this.measure(); }
  /** its bounds' largest side and centre (from its origin), as it stands now (each level turned on to be measured, then
   * put back as it was) */
  measure() {
    this.node.computeWorldMatrix(true);
    const was = this.levels().map((n) => n?.isEnabled(false) ?? false);
    for (const n of this.levels()) { if (!n) continue; n.setEnabled(true); }
    const { min, max } = this.node.getHierarchyBoundingVectors(true);
    this.levels().forEach((n, i) => n?.setEnabled(was[i]));
    const ok = Number.isFinite(min.x) && Number.isFinite(max.x);
    this.size = ok ? Math.max(max.x - min.x, max.y - min.y, max.z - min.z, 1e-3) : 1;
    this.center = ok ? min.add(max).scale(0.5).subtract(this.node.getAbsolutePosition()) : Vector3.Zero();
    this.scale0 = scaleOf(this.node);
    this.level = -2;
  }
  levels(): (TransformNode | null)[] { return [this.d.lod0, this.d.lod1, this.d.lod2].map((p) => (p ? this.find(p) : null)); }
  /** its height on the screen from this camera (0 … 1 of the view's height) */
  heightFrom(cam: Camera): number {
    const size = this.size * (scaleOf(this.node) / this.scale0);
    if (cam.mode === 1) { const h = Math.abs((cam.orthoTop ?? 1) - (cam.orthoBottom ?? -1)); return size / Math.max(1e-6, h); }
    const c = this.node.getAbsolutePosition().add(this.center), d = Math.max(1e-3, Vector3.Distance(cam.globalPosition, c));
    return size / Math.max(1e-6, 2 * d * Math.tan(cam.fov / 2));
  }
  /** the level for this camera drawn (the others off); returns it */
  update(cam: Camera | null | undefined): number {
    if (!cam) return this.level;
    const h = this.height = this.heightFrom(cam), d = this.d;
    let want = h >= d.h0 / 100 ? 0 : h >= d.h1 / 100 ? 1 : h >= d.h2 / 100 ? 2 : d.culled ? -1 : 2;
    const lv = this.levels();
    // (an empty level: the one before it goes on; none before it: the next one that is there)
    if (want >= 0 && !lv[want]) { let k = want; while (k > 0 && !lv[k]) k--; if (!lv[k]) { k = want; while (k < 2 && !lv[k]) k++; } want = lv[k] ? k : -1; }
    if (want === this.level) return want;
    this.level = want;
    const paths = [d.lod0, d.lod1, d.lod2];
    lv.forEach((n, i) => n?.setEnabled(i === want && this.active(paths[i])));
    return want;
  }
  /** every level as the data has it again (the component taken off) */
  release() { const paths = [this.d.lod0, this.d.lod1, this.d.lod2]; this.levels().forEach((n, i) => n?.setEnabled(this.active(paths[i]))); this.level = -2; }
}
