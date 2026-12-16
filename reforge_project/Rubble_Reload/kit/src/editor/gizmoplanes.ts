// gizmoplanes.ts — Unity's plane handles on the move gizmo: a small square between each two axes drags the selection in
// that plane (XY, XZ, YZ), the third axis held. Babylon has them (PositionGizmo.planarGizmoEnabled) but draws all three
// at the gizmo's centre, on top of each other; here each sits in the corner between its two axes, on the camera's side
// of them (Unity flips them as the view turns), every frame. Their drags are the position gizmo's, so undo, snapping
// and the group pivot work as for the arrows. Dev only (src/editor).
import type { Scene } from "@babylonjs/core/scene";
import type { IPositionGizmo } from "@babylonjs/core/Gizmos/positionGizmo";
import type { IPlaneDragGizmo } from "@babylonjs/core/Gizmos/planeDragGizmo";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";

/** where a square's centre sits along each of its two axes, in the gizmo's own units (an arrow's tip is at ~0.11), and
 * its size against Babylon's (~0.046 a side): about a quarter of an arrow, close to the centre, as in Unity */
const OFFSET = 0.025, SIZE = 0.6;

export function planeHandles(scene: Scene, gizmo: IPositionGizmo, camera: () => Camera) {
  gizmo.planarGizmoEnabled = true;
  // each square's node (turned to face its normal by Babylon) and the two axes it spans, in the gizmo's frame
  const planes: [IPlaneDragGizmo, number, number][] = [[gizmo.xPlaneGizmo, 1, 2], [gizmo.yPlaneGizmo, 0, 2], [gizmo.zPlaneGizmo, 0, 1]];
  const nodeOf = (p: IPlaneDragGizmo) => (p as unknown as { _gizmoMesh: TransformNode })._gizmoMesh;
  const axes = [Vector3.Right(), Vector3.Up(), Vector3.Forward()];
  const axis = new Vector3(), toCam = new Vector3(), at = new Vector3(), inv = new Matrix();
  let side = [1, 1, 1];
  scene.onBeforeRenderObservable.add(() => {
    if (!gizmo.attachedNode) return;
    // only the squares that are switched on: a plane gizmo that is off has no attached node, so Babylon stops placing its
    // root at the selection and it keeps the frame it last had. Reading the frame from such a root put every square at a
    // stale place (Tyler, 2026-11-18: in Basic, where two of the three are off, the green square sat away from the arrows).
    const live = planes.filter(([p]) => p.isEnabled);
    if (!live.length) return;
    const root = nodeOf(live[0][0]).parent as TransformNode | null; // a live gizmo's root: placed and turned as the target
    if (!root) return;
    const frame = root.computeWorldMatrix(true), centre = root.getAbsolutePosition();
    const cam = camera();
    // which way the camera looks at the gizmo: an orthographic view along its forward axis, a perspective one from its eye
    if (cam.mode === Camera.ORTHOGRAPHIC_CAMERA) { cam.getDirectionToRef(Vector3.Forward(), toCam); toCam.scaleInPlace(-1); }
    else cam.globalPosition.subtractToRef(centre, toCam);
    // Unity's octant: the positive side unless the camera is clearly on the other one, and held during a drag (a square
    // that flipped under the mouse would jump)
    toCam.normalize();
    if (!gizmo.isDragging) side = axes.map((a) => (Vector3.Dot(Vector3.TransformNormalToRef(a, frame, axis).normalize(), toCam) < -0.01 ? -1 : 1));
    for (const [p, i, j] of live) {
      const node = nodeOf(p), square = node.getChildMeshes()[0];
      if (!square) continue;
      square.scaling.setAll(SIZE);
      const local = [0, 0, 0];
      local[i] = side[i] * OFFSET; local[j] = side[j] * OFFSET;
      // the square's position in its node, whose frame Babylon turned and scaled: the gizmo-frame point brought into it
      Vector3.TransformCoordinatesFromFloatsToRef(local[0], local[1], local[2], frame, at);
      node.computeWorldMatrix(true).invertToRef(inv);
      Vector3.TransformCoordinatesToRef(at, inv, square.position);
    }
  });
  /** for the checks: each square, whether it is switched on, and how far its centre sits from the gizmo's centre, in the
   * gizmo's own units (a corner square is ~0.035 from it, an arrow's tip 0.11). A square left behind by a gizmo that was
   * switched off, as two of the three are in Basic, showed up here as a distance of many units. */
  return {
    probe: () => planes.map(([p], k) => {
      const node = nodeOf(p), square = node.getChildMeshes()[0], root = node.parent as TransformNode | null;
      const centre = (gizmo.attachedNode as TransformNode | null)?.getAbsolutePosition();
      const unit = root ? root.absoluteScaling.x : 0;
      return {
        // drawn: the square itself and every node above it switched on (Babylon leaves a switched-off plane's own
        // mesh visible and hides its root, so `isVisible` alone says nothing)
        plane: ["x", "y", "z"][k], on: p.isEnabled, shown: !!square?.isVisible && !!square?.isEnabled(),
        away: square && centre && unit ? Math.round(Vector3.Distance(square.getAbsolutePosition(), centre) / unit * 1e3) / 1e3 : null,
        // where the square is drawn, in the world (the checks grab it there: the gizmo's centre is the arrows')
        at: square?.isEnabled() ? square.getAbsolutePosition().asArray() : null,
      };
    }),
  };
}
