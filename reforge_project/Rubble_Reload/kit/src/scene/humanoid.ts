// Kit. A skeleton read as a humanoid, as Unity's Avatar maps one (Rig › Animation Type: Humanoid): each body
// part's bone found by its name, whatever the naming (Mixamo's "mixamorig:LeftHand", Blender's "hand.L", Unreal's
// "hand_l", 3ds Max's "Bip01 L Hand", "L_Hand", "LeftHand"), then by the skeleton's shape where a name says nothing (a
// hand's forearm is the bone above it, a twist bone between them skipped by its name). A skeleton with Unity's 15
// required parts is a humanoid: the editor offers it a rig (IK on hands and feet, FK on the rest), and the game's Foot
// IK (systems/footik.ts) finds its legs by the same reading (or by its rig file).
// No Babylon here: the bones come as names and parents (tested in humanoid.test.mjs).

export type HumanRole =
  | "Hips" | "Spine" | "Chest" | "UpperChest" | "Neck" | "Head"
  | "LeftShoulder" | "LeftUpperArm" | "LeftLowerArm" | "LeftHand"
  | "RightShoulder" | "RightUpperArm" | "RightLowerArm" | "RightHand"
  | "LeftUpperLeg" | "LeftLowerLeg" | "LeftFoot" | "LeftToes"
  | "RightUpperLeg" | "RightLowerLeg" | "RightFoot" | "RightToes";

/** every part, in Unity's Avatar order (body, head, arms, legs) */
export const ROLES: HumanRole[] = [
  "Hips", "Spine", "Chest", "UpperChest", "Neck", "Head",
  "LeftShoulder", "LeftUpperArm", "LeftLowerArm", "LeftHand", "RightShoulder", "RightUpperArm", "RightLowerArm", "RightHand",
  "LeftUpperLeg", "LeftLowerLeg", "LeftFoot", "LeftToes", "RightUpperLeg", "RightLowerLeg", "RightFoot", "RightToes",
];
/** a character's parts: what its bones' names read as, with what its rig file sets by hand (Configure Avatar) over them
 * (a part set to "" there is taken off: none) */
export function mergedRoles(h: Humanoid, saved?: Partial<Record<HumanRole, string>> | null): { roles: Partial<Record<HumanRole, string>>; missing: HumanRole[]; humanoid: boolean } {
  const roles: Partial<Record<HumanRole, string>> = { ...h.roles };
  for (const [r, n] of Object.entries(saved ?? {}) as [HumanRole, string][]) { if (n) roles[r] = n; else delete roles[r]; }
  const missing = REQUIRED.filter((r) => !roles[r]);
  return { roles, missing, humanoid: !missing.length };
}

/** Unity's required bones: without one of these a skeleton is not a humanoid */
export const REQUIRED: HumanRole[] = [
  "Hips", "Spine", "Head",
  "LeftUpperArm", "LeftLowerArm", "LeftHand", "RightUpperArm", "RightLowerArm", "RightHand",
  "LeftUpperLeg", "LeftLowerLeg", "LeftFoot", "RightUpperLeg", "RightLowerLeg", "RightFoot",
];

/** the limbs IK can drive: their end's role, and the two above it */
export const IK_LIMBS: { end: HumanRole; mid: HumanRole; up: HumanRole; foot: boolean; toe?: HumanRole }[] = [
  { end: "LeftHand", mid: "LeftLowerArm", up: "LeftUpperArm", foot: false },
  { end: "RightHand", mid: "RightLowerArm", up: "RightUpperArm", foot: false },
  { end: "LeftFoot", mid: "LeftLowerLeg", up: "LeftUpperLeg", foot: true, toe: "LeftToes" },
  { end: "RightFoot", mid: "RightLowerLeg", up: "RightUpperLeg", foot: true, toe: "RightToes" },
];

export interface Humanoid {
  /** each part found: its bone's name */
  roles: Partial<Record<HumanRole, string>>;
  /** required parts not found */
  missing: HumanRole[];
  humanoid: boolean;
}

/** a character's rig, saved next to its model (assets/models/<rig>.rig.json): its parts, and the limbs IK drives */
export interface RigFile {
  version: 1;
  humanoid: Partial<Record<HumanRole, string>>;
  /** the limb ends with IK (none: FK only) */
  ik: HumanRole[];
}

type Side = "Left" | "Right" | null;
type Part = "hips" | "spine" | "neck" | "head" | "shoulder" | "upperarm" | "lowerarm" | "hand" | "upperleg" | "lowerleg" | "foot" | "toes";

/** a bone's name split into its side and what it is ("mixamorig:LeftForeArm" → Left, "forearm") */
export function readName(raw: string): { side: Side; body: string } {
  let n = raw.replace(/^.*[:|]/, ""); // a namespace (Mixamo's "mixamorig:", FBX's "Armature|")
  // a rig's prefixes, as many as there are (VRM's "J_Bip_C_Hips", 3ds Max's "Bip01 ", Rigify's "DEF-")
  for (let k = n; ; k = n) { n = n.replace(/^(?:bip0*1|bip|def|org|mch|jnt|j|bn|bone|b|cc_base)[ _.-]+/i, ""); if (n === k) break; }
  // its words: "LeftForeArm" → Left Fore Arm, "hand.L" → hand L, "upperarm_l" → upperarm l, "L_Hand" → L Hand
  const words = n.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[ _.\-]+/).filter(Boolean);
  let side: Side = null;
  const body = words.filter((w) => {
    const l = w.toLowerCase();
    if (!side && /^(l|lf|lft|left)$/.test(l)) { side = "Left"; return false; }
    if (!side && /^(r|rt|rgt|right)$/.test(l)) { side = "Right"; return false; }
    return !/^(c|m|mid|center)$/.test(l); // VRM's "C" (centre)
  });
  return { side, body: body.join("").toLowerCase().replace(/[^a-z0-9]/g, "") };
}

const PARTS: [Part, RegExp][] = [
  ["hand", /^(hand|wrist|palm)$/],
  ["lowerarm", /^(forearm|lowerarm|lowarm|elbow|arm(lower|low|2))$/],
  ["upperarm", /^(upperarm|uparm|arm|arm(upper|up|1))$/],
  ["shoulder", /^(shoulder|clavicle|collar|collarbone|clav)$/],
  ["upperleg", /^(upleg|upperleg|thigh|leg(upper|up|1))$/],
  ["lowerleg", /^(leg|lowerleg|lowleg|calf|shin|knee|leg(lower|low|2))$/],
  ["foot", /^(foot|ankle)$/],
  ["toes", /^(toe|toes|toebase|ball|toe0)$/],
  ["hips", /^(hips?|pelvis)$/],
  ["neck", /^neck0?1?$/],
  ["head", /^head$/],
  ["spine", /^(spine\d*|chest|upperchest|torso|abdomen|waist)$/],
];

/** the skeleton's bones (name, index of the parent or -1, in the glb's order: parents first) read as a humanoid */
export function mapHumanoid(bones: { name: string; parent: number }[]): Humanoid {
  const roles: Partial<Record<HumanRole, string>> = {};
  const depth = (i: number) => { let d = 0; for (let p = bones[i].parent; p >= 0; p = bones[p].parent) d++; return d; };
  const idx = new Map(bones.map((b, i) => [b.name, i]));
  const parentOf = (name?: string) => { const i = name === undefined ? -1 : idx.get(name) ?? -1; return i >= 0 && bones[i].parent >= 0 ? bones[bones[i].parent].name : undefined; };
  const read = bones.map((b, i) => ({ i, ...readName(b.name), part: null as Part | null }));
  for (const r of read) r.part = PARTS.find(([, re]) => re.test(r.body))?.[0] ?? null;
  // the closest to the root wins (a "hand" end bone or a duplicate lower down is not the hand)
  const byPart = (part: Part, side: Side) => read.filter((r) => r.part === part && r.side === side).sort((a, b) => depth(a.i) - depth(b.i));
  const one = (role: HumanRole, part: Part, side: Side) => { const r = byPart(part, side)[0]; if (r) roles[role] = bones[r.i].name; };
  one("Hips", "hips", null);
  for (const s of ["Left", "Right"] as const) {
    one(`${s}Shoulder`, "shoulder", s); one(`${s}UpperArm`, "upperarm", s); one(`${s}LowerArm`, "lowerarm", s); one(`${s}Hand`, "hand", s);
    one(`${s}UpperLeg`, "upperleg", s); one(`${s}LowerLeg`, "lowerleg", s); one(`${s}Foot`, "foot", s); one(`${s}Toes`, "toes", s);
    // "Leg" names both the thigh's and the shin's bone in some rigs ("LeftUpLeg" / "LeftLeg" is Mixamo's): the shin is
    // the one under the thigh
    if (roles[`${s}UpperLeg`] === roles[`${s}LowerLeg`]) delete roles[`${s}LowerLeg`];
    // by the skeleton's shape where the names say nothing: a hand's lower arm is the bone above it (a twist bone named so
    // skipped), its upper arm the one above that; a foot's the same
    const above = (name?: string) => { let p = parentOf(name); while (p && /twist|roll|bend/i.test(p)) p = parentOf(p); return p; };
    if (roles[`${s}Hand`] && !roles[`${s}LowerArm`]) roles[`${s}LowerArm`] = above(roles[`${s}Hand`]);
    if (roles[`${s}LowerArm`] && !roles[`${s}UpperArm`]) roles[`${s}UpperArm`] = above(roles[`${s}LowerArm`]);
    if (roles[`${s}Foot`] && !roles[`${s}LowerLeg`]) roles[`${s}LowerLeg`] = above(roles[`${s}Foot`]);
    if (roles[`${s}LowerLeg`] && !roles[`${s}UpperLeg`]) roles[`${s}UpperLeg`] = above(roles[`${s}LowerLeg`]);
    if (roles[`${s}LowerLeg`] && !roles[`${s}Foot`]) { const i = idx.get(roles[`${s}LowerLeg`]!)!, c = bones.findIndex((b) => b.parent === i); if (c >= 0) roles[`${s}Foot`] = bones[c].name; }
  }
  // the spine: its bones from the hips up, the lowest Spine, then Chest, then Upper Chest
  const spine = byPart("spine", null).filter((r) => !roles.Hips || isUnder(bones, r.i, idx.get(roles.Hips)!));
  ([["Spine", 0], ["Chest", 1], ["UpperChest", 2]] as const).forEach(([role, k]) => { if (spine[k]) roles[role] = bones[spine[k].i].name; });
  one("Neck", "neck", null); one("Head", "head", null);
  if (!roles.Hips && roles.LeftUpperLeg && roles.RightUpperLeg) { const a = parentOf(roles.LeftUpperLeg); if (a && a === parentOf(roles.RightUpperLeg)) roles.Hips = a; }
  for (const k of Object.keys(roles) as HumanRole[]) if (!roles[k]) delete roles[k];
  const missing = REQUIRED.filter((r) => !roles[r]);
  return { roles, missing, humanoid: missing.length === 0 };
}

function isUnder(bones: { parent: number }[], i: number, root: number) {
  for (let p = bones[i].parent; p >= 0; p = bones[p].parent) if (p === root) return true;
  return false;
}

/** the rig the editor offers a humanoid: its parts, IK on the hands and feet */
export function defaultRig(h: Humanoid, withIk = true): RigFile {
  return { version: 1, humanoid: h.roles, ik: withIk ? IK_LIMBS.filter((l) => h.roles[l.end] && h.roles[l.mid] && h.roles[l.up]).map((l) => l.end) : [] };
}

/** the skeletons in a glb file (its JSON chunk only): each skinned node (its name: the layout's `rig`) and its skin's
 * bones, parents first, each one's parent the nearest bone above it */
export function skeletonsOfGlb(buf: ArrayBuffer): { rig: string; bones: { name: string; parent: number }[] }[] {
  const dv = new DataView(buf);
  if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(16, true) !== 0x4e4f534a) return [];
  type GNode = { name?: string; children?: number[]; skin?: number };
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, dv.getUint32(12, true)))) as { nodes?: GNode[]; skins?: { joints: number[] }[] };
  const nodes = json.nodes ?? [], up = new Map<number, number>();
  nodes.forEach((n, i) => (n.children ?? []).forEach((c) => up.set(c, i)));
  const depth = (i: number) => { let d = 0; for (let p = up.get(i); p !== undefined; p = up.get(p)) d++; return d; };
  const seen = new Set<number>(), out: { rig: string; bones: { name: string; parent: number }[] }[] = [];
  nodes.forEach((n) => {
    if (n.skin === undefined || !json.skins?.[n.skin]) return;
    const joints = json.skins[n.skin].joints, set = new Set(joints), order = [...joints].sort((a, b) => depth(a) - depth(b)), at = new Map(order.map((j, k) => [j, k]));
    out.push({ rig: n.name ?? `skin${n.skin}`, bones: order.map((j) => { let p = up.get(j); while (p !== undefined && !set.has(p)) p = up.get(p); return { name: nodes[j].name ?? `node${j}`, parent: p === undefined ? -1 : at.get(p)! }; }) });
    seen.add(n.skin);
  });
  return out;
}
