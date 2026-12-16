// Kit. Two Bone IK on a limb of TransformNodes (Unity's Animation Rigging Two Bone IK Constraint): the upper and middle
// bones turned so the end reaches a target, the middle joint bending toward a hint. Used by the editor's IK handles
// (editor/bonesview.ts) and the game's Foot IK (systems/footik.ts).
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

/** turn a node so that a point of its subtree at `from` (world) goes toward `to` (world), about the node's own place; the
 * turn is made in its parent's space (a mirrored parent, as glTF's root, kept right) */
export function turnToward(n: TransformNode, from: Vector3, to: Vector3) {
  const p = n.getAbsolutePosition().clone();
  const inv = n.parent ? Matrix.Invert((n.parent as TransformNode).computeWorldMatrix(true)) : Matrix.Identity();
  const u = Vector3.TransformNormal(from.subtract(p), inv), v = Vector3.TransformNormal(to.subtract(p), inv);
  if (u.length() < 1e-9 || v.length() < 1e-9) return;
  u.normalize(); v.normalize();
  const q = new Quaternion(); Quaternion.FromUnitVectorsToRef(u, v, q);
  const r = n.rotationQuaternion ?? Quaternion.FromEulerVector(n.rotation);
  n.rotationQuaternion = q.multiply(r);
  n.computeWorldMatrix(true);
}
/** Two Bone IK: `a` the upper bone, `b` the middle one, `c` the end; `target` where `c` goes, `pole` a point the limb
 * bends toward (the middle joint's place as the drag began) */
export function solveTwoBone(a: TransformNode, b: TransformNode, c: TransformNode, target: Vector3, pole: Vector3) {
  for (const n of [a, b, c]) n.computeWorldMatrix(true);
  const pa = a.getAbsolutePosition().clone(), pb = b.getAbsolutePosition().clone(), pc = c.getAbsolutePosition().clone();
  const l1 = Vector3.Distance(pa, pb), l2 = Vector3.Distance(pb, pc);
  if (l1 < 1e-6 || l2 < 1e-6) return;
  const toT = target.subtract(pa), d = Math.min(Math.max(toT.length(), Math.abs(l1 - l2) + 1e-4), (l1 + l2) * 0.9999);
  const dir = toT.length() > 1e-9 ? toT.normalizeToNew() : pc.subtract(pa).normalize();
  // the bend: the pole's side of the line from the upper joint to the target
  let bend = pole.subtract(pa); bend = bend.subtract(dir.scale(Vector3.Dot(bend, dir)));
  if (bend.length() < 1e-6) { bend = pb.subtract(pa); bend = bend.subtract(dir.scale(Vector3.Dot(bend, dir))); }
  if (bend.length() < 1e-6) bend = Vector3.Cross(dir, Math.abs(dir.y) < 0.9 ? Vector3.Up() : Vector3.Right());
  bend.normalize();
  const cosA = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), sinA = Math.sqrt(1 - cosA * cosA);
  const pbNew = pa.add(dir.scale(cosA * l1)).add(bend.scale(sinA * l1));
  turnToward(a, pb, pbNew);
  b.computeWorldMatrix(true); c.computeWorldMatrix(true);
  turnToward(b, c.getAbsolutePosition().clone(), pa.add(dir.scale(d)));
  c.computeWorldMatrix(true);
}

