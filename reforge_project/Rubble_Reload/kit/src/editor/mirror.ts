// Kit. Dev only: a character's pose mirrored left ↔ right (the Animation window's Mirror Pose; Unity mirrors a humanoid's
// pose the same way). Each bone takes its partner's turn away from the bind pose (the same name on the other side:
// LeftArm ↔ RightArm, hand.L ↔ hand.R, any naming humanoid.ts reads), reflected across the skeleton's middle plane, on its
// own bind pose; a middle bone (the hips, the spine, the head) its own turn reflected, the hips' move too. Worked in the
// skeleton's own space (its top bone's parent: glTF's mirrored root stays out of it), so any bone's local axes do.
// A pose already symmetric is left as it is.
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { readName } from "./humanoid";
import { readTRS, type TRS } from "./serialize";

export interface MirrorBone { path: string; node: TransformNode; rest: TRS }

/** the moves that mirror the pose (only the bones it changes), or why it cannot (no left and right bones) */
export function mirrorPose(bones: MirrorBone[]): { path: string; before: TRS; after: TRS }[] | string {
  const at = new Map(bones.map((b, i) => [b.node as unknown, i]));
  const parent = bones.map((b) => { for (let p = b.node.parent; p; p = p.parent) if (at.has(p)) return at.get(p)!; return -1; });
  const read = bones.map((b) => readName(b.node.name));
  const partner = read.map((r, i) => (r.side ? read.findIndex((x) => x.side !== null && x.side !== r.side && x.body === r.body) : i));
  if (!read.some((r, i) => r.side === "Left" && partner[i] >= 0)) return "no left and right bones to mirror (names with Left / Right, .L / .R, _l / _r …)";
  // the bones' places and turns in the skeleton's space, from their local ones (parents before children)
  const local = (t: TRS) => Matrix.Compose(Vector3.FromArray(t.scl), Quaternion.FromArray(t.rot), Vector3.FromArray(t.pos));
  const order = bones.map((_, i) => i).sort((a, b) => depth(a) - depth(b));
  function depth(i: number): number { let d = 0; for (let p = parent[i]; p >= 0; p = parent[p]) d++; return d; }
  const space = (trs: TRS[]) => { const m: Matrix[] = []; for (const i of order) m[i] = parent[i] >= 0 ? local(trs[i]).multiply(m[parent[i]]) : local(trs[i]); return m; };
  const restT = bones.map((b) => b.rest), nowT = bones.map((b) => readTRS(b.node));
  const restS = space(restT), nowS = space(nowT);
  const turn = (m: Matrix) => m.getRotationMatrix();
  // the middle plane's normal: from each left bone to its right partner, at the bind pose
  const n = Vector3.Zero();
  read.forEach((r, i) => { if (r.side === "Left" && partner[i] >= 0) n.addInPlace(restS[partner[i]].getTranslation().subtract(restS[i].getTranslation())); });
  if (n.length() < 1e-9) return "the left and right bones are at one place: no side to mirror across";
  n.normalize();
  const R = Matrix.FromValues(
    1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.z, 0,
    -2 * n.y * n.x, 1 - 2 * n.y * n.y, -2 * n.y * n.z, 0,
    -2 * n.z * n.x, -2 * n.z * n.y, 1 - 2 * n.z * n.z, 0,
    0, 0, 0, 1);
  // each bone's new turn in the skeleton's space: its bind turn, then its partner's change from the bind turn reflected
  const newTurn: Matrix[] = [];
  bones.forEach((_, i) => {
    const j = partner[i];
    if (j < 0) { newTurn[i] = turn(nowS[i]); return; } // a side bone with no partner: as it is
    const change = Matrix.Invert(turn(restS[j])).multiply(turn(nowS[j]));
    newTurn[i] = turn(restS[i]).multiply(R.multiply(change).multiply(R));
  });
  const out: { path: string; before: TRS; after: TRS }[] = [];
  bones.forEach((b, i) => {
    const j = partner[i], p = parent[i];
    const parentTurn = p >= 0 ? newTurn[p] : Matrix.Identity();
    const q = Quaternion.FromRotationMatrix(newTurn[i].multiply(Matrix.Invert(parentTurn)));
    // a move away from the bind place (the hips'): its partner's, reflected, in this bone's parent's new space
    let pos = nowT[i].pos;
    if (j >= 0) {
      const d = Vector3.FromArray(nowT[j].pos).subtract(Vector3.FromArray(restT[j].pos));
      if (d.lengthSquared() > 1e-12) {
        const ds = Vector3.TransformNormal(d, parent[j] >= 0 ? turn(nowS[parent[j]]) : Matrix.Identity()), dr = Vector3.TransformNormal(ds, R);
        pos = Vector3.FromArray(restT[i].pos).add(Vector3.TransformNormal(dr, Matrix.Invert(parentTurn))).asArray();
      } else pos = restT[i].pos.slice();
    }
    const after: TRS = { pos: pos.map((v) => Math.round(v * 1e6) / 1e6), rot: [q.x, q.y, q.z, q.w], scl: nowT[i].scl };
    const changed = after.pos.some((v, k) => Math.abs(v - nowT[i].pos[k]) > 1e-5) || Math.abs(Quaternion.Dot(q, Quaternion.FromArray(nowT[i].rot))) < 1 - 1e-8;
    if (changed) out.push({ path: b.path, before: nowT[i], after });
  });
  return out;
}
