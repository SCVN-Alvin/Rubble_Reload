// selection.ts — the gizmo's handle when it is not the object's own pivot, Unity's Pivot / Center: in Center the handle
// sits at the centre of the selection's bounds (one object or several) and a drag turns and scales them around that
// centre; in Pivot, with several selected, it sits on the active object's pivot and each object turns and scales around
// its own pivot (a move moves them all the same). Turned as the active object in Local mode, square to the world in
// Global mode. The editor passes the objects that move themselves (a selected child moves with its selected parent).
// Dev only.
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

export class GroupPivot {
  readonly node: TransformNode;
  private from = Matrix.Identity();
  private start: { t: TransformNode; world: Matrix }[] = [];
  /** Pivot with several: each object turns and scales around its own pivot */
  private own = false;

  constructor(scene: Scene) {
    this.node = new TransformNode("edit:pivot", scene);
    this.node.rotationQuaternion = Quaternion.Identity();
  }

  private min = new Vector3(); private max = new Vector3();
  /** an object's colliders as the editor draws them (its zones' wire boxes, and those of what it holds): Center's bounds
   * for an object with no mesh to show (Tyler, 2026-12-01: the handle stood on a collider object's pivot, away from its
   * box). Unity's Center reads the renderers only and stands on the pivot then; the kit takes the collider instead */
  colliders: ((t: TransformNode) => AbstractMesh[]) | null = null;

  get dragging() { return this.start.length > 0; }

  /** at the centre of these objects' visible bounds (their positions when they have no mesh), or on the active object's
   * pivot (`center` false); turned as `active` or not */
  place(nodes: TransformNode[], active: TransformNode | null, local: boolean, center = true) {
    // in place, no vector made per object (it runs every frame, for thousands of objects at times)
    const min = this.min.setAll(Infinity), max = this.max.setAll(-Infinity);
    for (const t of nodes) {
      let any = false;
      for (const m of t.getChildMeshes(false)) {
        if (m.name.startsWith("edit:") || !m.isVisible || !m.isEnabled() || !m.getTotalVertices()) continue;
        const b = m.getBoundingInfo().boundingBox; min.minimizeInPlace(b.minimumWorld); max.maximizeInPlace(b.maximumWorld); any = true;
      }
      if (!any && this.colliders) for (const m of this.colliders(t)) {
        m.computeWorldMatrix(true); const b = m.getBoundingInfo().boundingBox; min.minimizeInPlace(b.minimumWorld); max.maximizeInPlace(b.maximumWorld); any = true;
      }
      if (!any) { const p = t.getAbsolutePosition(); min.minimizeInPlace(p); max.maximizeInPlace(p); }
    }
    if (!isFinite(min.x)) return;
    if (!center && active) this.node.position.copyFrom(active.getAbsolutePosition());
    else min.addToRef(max, this.node.position).scaleInPlace(0.5);
    const q = this.node.rotationQuaternion!;
    if (local && active) active.absoluteRotationQuaternion.normalizeToRef(q); else q.copyFromFloats(0, 0, 0, 1);
    this.node.scaling.setAll(1);
    this.node.computeWorldMatrix(true);
  }

  /** a drag starts: the pivot's and each object's world matrix as they are; `own`: each around its own pivot */
  begin(nodes: TransformNode[], own = false) {
    this.own = own;
    this.from = this.node.computeWorldMatrix(true).clone();
    this.start = nodes.map((t) => ({ t, world: t.computeWorldMatrix(true).clone() }));
  }

  /** the pivot moved: each object gets the same change (world = start × pivot⁻¹ × pivot now), written as its local TRS;
   * around its own pivot, the pivot's frame is moved onto the object first (its turn and scale then happen there) */
  follow() {
    const now = this.node.computeWorldMatrix(true), shift = now.getTranslation().subtract(this.from.getTranslation());
    const d = this.from.clone().invert().multiply(now);
    const s = new Vector3(), q = new Quaternion(), p = new Vector3();
    for (const { t, world: w } of this.start) {
      let world: Matrix;
      if (this.own) {
        const at = w.getTranslation(), f = this.from.clone(), n = now.clone();
        f.setTranslation(at); n.setTranslation(at.add(shift));
        world = w.multiply(f.invert().multiply(n));
      } else world = w.multiply(d);
      const parent = t.parent instanceof TransformNode ? t.parent.computeWorldMatrix(true).clone().invert() : Matrix.Identity();
      world.multiply(parent).decompose(s, q, p);
      t.position.copyFrom(p); t.scaling.copyFrom(s); t.rotationQuaternion = q.clone();
      t.computeWorldMatrix(true);
    }
  }

  end() { this.start = []; }
}
