// Kit. Dev only: Unity's Humanoid retargeting, baked into a clip (the Animation window's "Retarget from another
// character…"): a clip of one humanoid character played on another of other proportions, other bone names, another rest
// pose (a T-pose against an A-pose) or another facing, and written as the keys of a clip of its own, which the game plays
// as any other (no retargeting at run time, as IK stays an editing tool baked into keys).
//
// Bones are paired by their part (humanoid.ts: the 22 parts, whatever the naming) and, for the rest (fingers), by their
// name read the same way. Each frame of the source clip:
//   - a bone with a paired child points where the source's does (in the characters' own space: their object's turn and
//     their facing taken out), so a T-posed character takes an A-posed one's arms right;
//   - its turn about that direction, and the turn of a bone without a paired child, is the source bone's turn from its
//     own rest pose, put on this bone's rest pose;
//   - the hips move as the source's do from their rest place, scaled by the legs' length (Unity's human scale);
//   - "keep the feet on the ground": the hips' height so that the lowest foot is as far over the ground as the source's
//     is, scaled (a planted foot stays planted; nothing sinks, nothing floats).
// Unity's Humanoid does more (muscle limits, a foot IK pass that also pins a planted foot in place): not here.
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";
import type { KeyTrack } from "../scene/keyclips";

/** a bone of the character the clip is made for (`dst`, its track's path below the clip's object) and the source's */
export interface RetargetPair { src: TransformNode; dst: TransformNode; path: string; child?: { src: TransformNode; dst: TransformNode } }
export interface RetargetInput {
  /** each character's object: its own space (its place and turn in the scene taken out) */
  srcRoot: TransformNode; dstRoot: TransformNode;
  /** the bones, the destination's parents before their children; the hips among them */
  pairs: RetargetPair[];
  hips: RetargetPair;
  /** each leg's upper leg, lower leg and foot: the legs' length, their ratio the scale of the hips' moves */
  legs: { src: TransformNode[]; dst: TransformNode[] }[];
  /** each foot's points that touch the ground (the foot, its toes): its facing and its height over the ground */
  feet: { src: TransformNode[]; dst: TransformNode[] }[];
  /** the source posed at a time of its clip (seconds) */
  pose(t: number): void;
  length: number; fps: number;
  keepFeet: boolean;
  /** each foot put where the source's is, its offset from the hips scaled by the legs' length (two-bone IK on the leg;
   * Unity's Foot IK): its stride and its stance as the source's, whatever the thigh and shin are like (with the angles
   * alone a longer thigh steps further and the foot slides); the hips go down where a foot cannot reach */
  feetIK?: boolean;
}
export interface RetargetResult { tracks: KeyTrack[]; frames: number; scale: number; turned: number }

const fresh = (n: TransformNode) => { const up: TransformNode[] = []; for (let x: Node | null = n; x; x = x.parent) up.unshift(x as TransformNode); for (const x of up) x.computeWorldMatrix?.(true); return n.getWorldMatrix(); };
const at = (n: TransformNode) => { fresh(n); return n.getAbsolutePosition().clone(); };
/** turn a node so that a direction of its own (world, `from`) goes to `to`, in its parent's space (a mirrored parent, as
 * glTF's root is, kept right), as the bones view's IK does */
export function aim(n: TransformNode, from: Vector3, to: Vector3) {
  const inv = n.parent ? Matrix.Invert(fresh(n.parent as TransformNode)) : Matrix.Identity();
  const u = Vector3.TransformNormal(from, inv), v = Vector3.TransformNormal(to, inv);
  if (u.lengthSquared() < 1e-12 || v.lengthSquared() < 1e-12) return;
  u.normalize(); v.normalize();
  const q = new Quaternion(); Quaternion.FromUnitVectorsToRef(u, v, q);
  n.rotationQuaternion = q.multiply(n.rotationQuaternion ?? Quaternion.FromEulerVector(n.rotation));
  n.computeWorldMatrix(true);
}
const flat = (v: Vector3, axis: Vector3) => v.subtract(axis.scale(Vector3.Dot(v, axis)));
/** a two-bone limb (upper, middle, end) reaching `target`, bending toward `pole`; the end's own turn in the world kept */
function twoBone(up: TransformNode, mid: TransformNode, end: TransformNode, target: Vector3, pole: Vector3) {
  const pos = (n: TransformNode) => { fresh(n); return n.getAbsolutePosition().clone(); };
  const endW = fresh(end).clone();
  const H = pos(up), K = pos(mid), A = pos(end), l1 = K.subtract(H).length(), l2 = A.subtract(K).length();
  const toT = target.subtract(H), dist = toT.length(); if (dist < 1e-6 || l1 < 1e-6 || l2 < 1e-6) return;
  const n = toT.scale(1 / dist), d = Math.min(l1 + l2 - 1e-5, Math.max(Math.abs(l1 - l2) + 1e-5, dist));
  const p = flat(pole.subtract(H), n); if (p.lengthSquared() < 1e-12) return; p.normalize();
  const c = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), k2 = H.add(n.scale(l1 * c)).add(p.scale(l1 * Math.sqrt(1 - c * c)));
  aim(up, K.subtract(H), k2.subtract(H));
  const K3 = pos(mid); aim(mid, pos(end).subtract(K3), H.add(n.scale(d)).subtract(K3));
  // the end (the foot) turned back to how it was in the world (its parent moved under it)
  const local = endW.multiply(Matrix.Invert(fresh(end.parent as TransformNode))), sc = new Vector3(), q = new Quaternion(), tr = new Vector3();
  local.decompose(sc, q, tr); end.rotationQuaternion = q; end.computeWorldMatrix(true);
}

/** the keys left out where a straight line between the kept ones is this close (degrees, the hips' units): a tenth of a
 * degree and half a millimetre, below what a playable's camera shows */
const ROT_EPS = 0.1, POS_EPS = 5e-4;
export function retarget(o: RetargetInput): RetargetResult {
  const srcRootM = fresh(o.srcRoot).clone(), srcRootInv = Matrix.Invert(srcRootM), dstRootM = fresh(o.dstRoot).clone(), dstRootInv = Matrix.Invert(dstRootM);
  const inS = (p: Vector3) => Vector3.TransformCoordinates(p, srcRootInv), inD = (p: Vector3) => Vector3.TransformCoordinates(p, dstRootInv);
  // the characters' facings in their own space (heel to toe, both feet), and the turn about up from the source's to this
  // one's (a model made facing −Z against one facing +Z)
  const facing = (side: "src" | "dst") => {
    const v = new Vector3(0, 0, 0), to = side === "src" ? inS : inD;
    for (const f of o.feet) { const [a, b] = f[side]; if (a && b) v.addInPlace(to(at(b)).subtract(to(at(a)))); }
    v.y = 0; return v.lengthSquared() > 1e-10 ? v.normalize() : new Vector3(0, 0, 1);
  };
  const fs = facing("src"), fd = facing("dst"), turn = Math.atan2(fd.x, fd.z) - Math.atan2(fs.x, fs.z), c = Math.cos(turn), s = Math.sin(turn);
  const s2d = (v: Vector3) => new Vector3(v.x * c + v.z * s, v.y, v.z * c - v.x * s), d2s = (v: Vector3) => new Vector3(v.x * c - v.z * s, v.y, v.z * c + v.x * s);
  // a direction of the source's world in this character's world, and back
  const dirToD = (w: Vector3) => Vector3.TransformNormal(s2d(Vector3.TransformNormal(w, srcRootInv)), dstRootM);
  const dirToS = (w: Vector3) => Vector3.TransformNormal(d2s(Vector3.TransformNormal(w, dstRootInv)), srcRootM);
  // the rest poses (both characters are at rest when this is called)
  const rest = o.pairs.map((p) => {
    const sW = fresh(p.src).clone(), dW = fresh(p.dst).clone(), dInv = Matrix.Invert(dW);
    // this bone's two directions: to its paired child (else its own y) and one across it (its own z, else x)
    const a0 = p.child ? at(p.child.dst).subtract(at(p.dst)) : Vector3.TransformNormal(Vector3.Up(), dW);
    a0.normalize();
    let b0 = flat(Vector3.TransformNormal(new Vector3(0, 0, 1), dW).normalize(), a0);
    if (b0.lengthSquared() < 1e-6) b0 = flat(Vector3.TransformNormal(new Vector3(1, 0, 0), dW).normalize(), a0);
    b0.normalize();
    return { sInv: Matrix.Invert(sW), a0, b0, aL: Vector3.TransformNormal(a0, dInv), bL: Vector3.TransformNormal(b0, dInv), local: { pos: p.dst.position.clone(), rot: (p.dst.rotationQuaternion ?? Quaternion.FromEulerVector(p.dst.rotation)).clone() } };
  });
  // the legs' length in each character's own space (an object scaled up in the scene is already bigger: not scaled twice)
  const len = (side: "src" | "dst") => { const to = side === "src" ? inS : inD; let sum = 0, n = 0; for (const l of o.legs) { const b = l[side]; for (let i = 0; i + 1 < b.length; i++) { sum += to(at(b[i + 1])).subtract(to(at(b[i]))).length(); } n++; } return n ? sum / n : 0; };
  const lenS = len("src"), lenD = len("dst"), scale = lenS > 1e-6 && lenD > 1e-6 ? lenD / lenS : 1;
  const hipsS0 = inS(at(o.hips.src)), hipsD0 = inD(at(o.hips.dst));
  const groundY = (side: "src" | "dst") => o.feet.map((f) => f[side].map((n) => (side === "src" ? inS : inD)(at(n)).y));
  const feetS0 = groundY("src"), feetD0 = groundY("dst");
  const over = (side: "src" | "dst", base: number[][]) => { const now = groundY(side); let m = Infinity; now.forEach((f, i) => f.forEach((y, j) => { m = Math.min(m, y - base[i][j]); })); return m === Infinity ? 0 : m; };
  const upD = Vector3.TransformNormal(Vector3.Up(), dstRootM).normalize(), fwdD = Vector3.TransformNormal(fd, dstRootM).normalize();
  const legLen = (b: TransformNode[]) => { let n = 0; for (let i = 0; i + 1 < b.length; i++) n += at(b[i + 1]).subtract(at(b[i])).length(); return n; };
  const legFootS0 = o.legs.map((l) => inS(at(l.src[2])).y), legFootD0 = o.legs.map((l) => inD(at(l.dst[2])).y);

  const frames = Math.max(1, Math.round(o.length * o.fps)), rows: { rot: number[][]; pos: number[] }[] = [];
  for (let f = 0; f <= frames; f++) {
    const t = Math.min(o.length, f / o.fps);
    o.pose(t);
    o.pairs.forEach((p, i) => { p.dst.position.copyFrom(rest[i].local.pos); p.dst.rotationQuaternion = rest[i].local.rot.clone(); });
    o.pairs.forEach((p, i) => {
      const r = rest[i], sNow = fresh(p.src);
      // the source bone's turn from its rest, on a direction of this character's
      const delta = (v: Vector3) => dirToD(Vector3.TransformNormal(Vector3.TransformNormal(dirToS(v), r.sInv), sNow));
      const a = (p.child ? dirToD(at(p.child.src).subtract(at(p.src))) : delta(r.a0)).normalize();
      const b = flat(delta(r.b0).normalize(), a);
      const dNow = fresh(p.dst);
      aim(p.dst, Vector3.TransformNormal(r.aL, dNow), a);
      if (b.lengthSquared() > 1e-8) {
        const bNow = flat(Vector3.TransformNormal(r.bL, fresh(p.dst)).normalize(), a);
        if (bNow.lengthSquared() > 1e-8) aim(p.dst, bNow, b);
      }
    });
    // the hips' place: the source's move from its rest, in this character's space, scaled
    const move = s2d(inS(at(o.hips.src)).subtract(hipsS0)).scale(scale);
    o.hips.dst.setAbsolutePosition(Vector3.TransformCoordinates(hipsD0.add(move), dstRootM)); fresh(o.hips.dst);
    if (o.feetIK) {
      // each foot where the source's is: across and along from the hips, scaled; up from its own rest height, scaled
      const goals = o.legs.map((l, i) => {
        const sF = l.src[2], sH = inS(at(o.hips.src)), off = s2d(inS(at(sF)).subtract(sH)).scale(scale);
        const up = (inS(at(sF)).y - legFootS0[i]) * scale, hd = inD(at(o.hips.dst));
        return new Vector3(hd.x + off.x, legFootD0[i] + up, hd.z + off.z);
      });
      const solve = () => o.legs.forEach((l, i) => {
        const [u, m, e] = l.dst, knee = at(m);
        twoBone(u, m, e, Vector3.TransformCoordinates(goals[i], dstRootM), knee.add(fwdD.scale(0.05 * legLen(l.dst))));
      });
      solve();
      // a foot short of its goal (the legs too short for the hips' height): the hips down by the most, solved again
      const short = Math.max(0, ...o.legs.map((l, i) => inD(at(l.dst[2])).y - goals[i].y));
      if (short > 1e-4) { o.hips.dst.setAbsolutePosition(at(o.hips.dst).subtract(upD.scale(short))); fresh(o.hips.dst); solve(); }
    } else if (o.keepFeet && o.feet.length) {
      const dy = over("src", feetS0) * scale - over("dst", feetD0);
      o.hips.dst.setAbsolutePosition(at(o.hips.dst).add(upD.scale(dy))); fresh(o.hips.dst);
    }
    rows.push({
      rot: o.pairs.map((p) => { const e = p.dst.rotationQuaternion!.toEulerAngles(); return [e.x, e.y, e.z].map((x) => (x * 180) / Math.PI); }),
      pos: o.hips.dst.position.asArray(),
    });
  }
  // the keys: every frame, straight between them (as a model's baked clip), the ones a straight line passes through left
  // out; Rotation unwrapped (no jump of 360°)
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
  const unwrap = (ref: number, v: number) => { let d = (v - ref) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return ref + d; };
  const tracks: KeyTrack[] = [];
  const track = (path: string, prop: "rot" | "pos", axis: 0 | 1 | 2, vals: number[], eps: number) => {
    const k: [number, number][] = vals.map((v, f) => [r4(Math.min(o.length, f / o.fps)), r4(v)]);
    tracks.push({ path, prop, axis, keys: reduce(k, eps) as KeyTrack["keys"] });
  };
  o.pairs.forEach((p, i) => {
    const v = rows.map((r) => r.rot[i].slice());
    for (let f = 1; f < v.length; f++) for (const ax of [0, 1, 2]) v[f][ax] = unwrap(v[f - 1][ax], v[f][ax]);
    for (const ax of [0, 1, 2] as const) track(p.path, "rot", ax, v.map((x) => x[ax]), ROT_EPS);
  });
  for (const ax of [0, 1, 2] as const) track(o.hips.path, "pos", ax, rows.map((r) => r.pos[ax]), POS_EPS);
  return { tracks, frames: frames + 1, scale, turned: Math.round((turn * 180) / Math.PI) };
}

/** the keys a straight line between those kept passes through (within eps) left out; the first and the last kept */
export function reduce(k: [number, number][], eps: number): [number, number][] {
  if (k.length <= 2) return k;
  const out: [number, number][] = [k[0]]; let a = 0;
  for (let i = 1; i < k.length - 1; i++) {
    const n = k[i + 1];
    const fits = (j: number) => { const s0 = (k[j][0] - k[a][0]) / Math.max(1e-9, n[0] - k[a][0]); return Math.abs(k[a][1] + (n[1] - k[a][1]) * s0 - k[j][1]) <= eps; };
    let ok = true; for (let j = a + 1; j <= i && ok; j++) ok = fits(j);
    if (!ok) { out.push(k[i]); a = i; }
  }
  out.push(k[k.length - 1]);
  return out;
}

/** a character's bones paired with another's: by their part (humanoid roles), then the rest by their name read the same
 * way (side and what it is: "mixamorig:LeftHandIndex1" and "LeftHandIndex1"); the destination's parents first */
export function pairBones<B extends { name: string; parent: number }>(src: B[], dst: B[], srcRoles: Record<string, string | undefined>, dstRoles: Record<string, string | undefined>, read: (name: string) => string): { pairs: [number, number][]; child: Map<number, number>; copied: number[] } {
  const sIdx = new Map(src.map((b, i) => [b.name, i])), dIdx = new Map(dst.map((b, i) => [b.name, i]));
  const map = new Map<number, number>(); // dst → src
  for (const [role, dn] of Object.entries(dstRoles)) { const sn = srcRoles[role]; if (!dn || !sn) continue; const d = dIdx.get(dn), s = sIdx.get(sn); if (d !== undefined && s !== undefined) map.set(d, s); }
  const used = new Set(map.values()), sByRead = new Map<string, number>();
  src.forEach((b, i) => { const k = read(b.name); if (!used.has(i) && !sByRead.has(k)) sByRead.set(k, i); });
  dst.forEach((b, i) => { if (map.has(i)) return; const s = sByRead.get(read(b.name)); if (s !== undefined && !used.has(s)) { map.set(i, s); used.add(s); } });
  // a finger the source lacks (Customer's hand: thumb and index only) turns as its neighbour does: middle as the index,
  // ring as the middle, little as the ring, joint by joint
  const dByRead = new Map(dst.map((b, i) => [read(b.name), i])), copied: number[] = [];
  const NEXT: Record<string, string[]> = { middle: ["index"], ring: ["middle", "index"], pinky: ["ring", "middle", "index"], little: ["ring", "middle", "index"] };
  dst.forEach((b, i) => {
    if (map.has(i)) return;
    const m = /^(.*:)hand(middle|ring|pinky|little)(\d)$/.exec(read(b.name)); if (!m) return;
    for (const f of NEXT[m[2]]) { const d = dByRead.get(`${m[1]}hand${f}${m[3]}`); const s = d !== undefined ? map.get(d) : undefined; if (s !== undefined) { map.set(i, s); copied.push(i); break; } }
  });
  const pairs = [...map].sort((a, b) => a[0] - b[0]);
  // a paired bone's paired child: the one the next part is (the hips' spine, the arm's forearm), else the first
  const roleOf = new Map(Object.entries(dstRoles).filter(([, n]) => n).map(([r, n]) => [dIdx.get(n!)!, r]));
  const next: Record<string, string> = { Hips: "Spine", Spine: "Chest", Chest: "UpperChest", UpperChest: "Neck", Neck: "Head" };
  const child = new Map<number, number>();
  for (const [d] of pairs) {
    const kids = pairs.filter(([k]) => dst[k].parent === d).map(([k]) => k);
    if (!kids.length) continue;
    // a hand points to its index finger's first joint (its own pair), else the middle's
    const finger = /Hand$/.test(roleOf.get(d) ?? "") ? kids.find((k) => /handindex1$/.test(read(dst[k].name)) && !copied.includes(k)) ?? kids.find((k) => /handmiddle1$/.test(read(dst[k].name))) : undefined;
    const want = next[roleOf.get(d) ?? ""], pick = finger ?? (want ? kids.find((k) => roleOf.get(k) === want) : undefined)
      ?? kids.find((k) => roleOf.has(k) && !/Shoulder|UpperLeg/.test(roleOf.get(k)!)) ?? kids[0];
    child.set(d, pick);
  }
  return { pairs, child, copied };
}
