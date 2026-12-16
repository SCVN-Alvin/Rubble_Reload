// humanoid.test.mjs — a skeleton read as a humanoid (scene/humanoid.ts) across the namings studios meet: Mixamo,
// Unreal, Blender (Rigify's deform bones), 3ds Max's Biped, VRM, and a bear that is not one.
// usage: node --test kit/src/scene/humanoid.test.mjs (Node strips the module's types)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { mapHumanoid, mergedRoles, readName, defaultRig, skeletonsOfGlb, REQUIRED, ROLES } from "./humanoid.ts";

/** a skeleton from an indented list: two spaces a level */
const tree = (text) => {
  const out = [], stack = [];
  for (const line of text.split("\n").filter((l) => l.trim())) {
    const d = (line.length - line.trimStart().length) / 2;
    stack.length = d;
    out.push({ name: line.trim(), parent: d ? stack[d - 1] : -1 });
    stack[d] = out.length - 1;
  }
  return out;
};

test("names read: their side and their part", () => {
  assert.deepEqual(readName("mixamorig:LeftForeArm"), { side: "Left", body: "forearm" });
  assert.deepEqual(readName("hand.L"), { side: "Left", body: "hand" });
  assert.deepEqual(readName("upperarm_r"), { side: "Right", body: "upperarm" });
  assert.deepEqual(readName("Bip01 L Calf"), { side: "Left", body: "calf" });
  assert.deepEqual(readName("J_Bip_R_UpperLeg"), { side: "Right", body: "upperleg" });
  assert.deepEqual(readName("DEF-thigh.L"), { side: "Left", body: "thigh" });
  assert.deepEqual(readName("LeftHandIndex1"), { side: "Left", body: "handindex1" });
  assert.deepEqual(readName("Spine1"), { side: null, body: "spine1" });
});

test("Mixamo: every part by name", () => {
  const h = mapHumanoid(tree(`
Armature
  Hips
    Spine
      Spine1
        Spine2
          Neck
            Head
              HeadTop_End
          LeftShoulder
            LeftArm
              LeftForeArm
                LeftHand
                  LeftHandIndex1
          RightShoulder
            RightArm
              RightForeArm
                RightHand
    LeftUpLeg
      LeftLeg
        LeftFoot
          LeftToeBase
            LeftToe_End
    RightUpLeg
      RightLeg
        RightFoot
          RightToeBase`.replace(/^\n/, "")));
  assert.equal(h.humanoid, true, `missing ${h.missing}`);
  assert.equal(h.roles.LeftUpperArm, "LeftArm"); assert.equal(h.roles.LeftLowerArm, "LeftForeArm"); assert.equal(h.roles.LeftHand, "LeftHand");
  assert.equal(h.roles.LeftUpperLeg, "LeftUpLeg"); assert.equal(h.roles.LeftLowerLeg, "LeftLeg"); assert.equal(h.roles.LeftToes, "LeftToeBase");
  assert.equal(h.roles.Spine, "Spine"); assert.equal(h.roles.Chest, "Spine1"); assert.equal(h.roles.UpperChest, "Spine2"); assert.equal(h.roles.Head, "Head");
  assert.deepEqual(defaultRig(h).ik, ["LeftHand", "RightHand", "LeftFoot", "RightFoot"]);
  assert.deepEqual(defaultRig(h, false).ik, []);
});

test("Unreal (_l / _r, thigh, calf, ball, spine_01) with twist bones between", () => {
  const h = mapHumanoid(tree(`
root
  pelvis
    spine_01
      spine_02
        neck_01
          head
        clavicle_l
          upperarm_l
            upperarm_twist_01_l
            lowerarm_l
              lowerarm_twist_01_l
              hand_l
        clavicle_r
          upperarm_r
            lowerarm_r
              hand_r
    thigh_l
      calf_l
        foot_l
          ball_l
    thigh_r
      calf_r
        foot_r`.replace(/^\n/, "")));
  assert.equal(h.humanoid, true, `missing ${h.missing}`);
  assert.equal(h.roles.Hips, "pelvis"); assert.equal(h.roles.LeftLowerArm, "lowerarm_l"); assert.equal(h.roles.LeftToes, "ball_l");
});

test("Blender Rigify (DEF-, .L / .R) and 3ds Max Biped (Bip01 L …)", () => {
  const rigify = mapHumanoid(tree(`
DEF-spine
  DEF-spine.001
    DEF-spine.003
      DEF-neck
        DEF-head
      DEF-shoulder.L
        DEF-upper_arm.L
          DEF-forearm.L
            DEF-hand.L
      DEF-shoulder.R
        DEF-upper_arm.R
          DEF-forearm.R
            DEF-hand.R
  DEF-thigh.L
    DEF-shin.L
      DEF-foot.L
        DEF-toe.L
  DEF-thigh.R
    DEF-shin.R
      DEF-foot.R`.replace(/^\n/, "")));
  // Rigify's root deform bone is a spine: the hips are the thighs' common parent
  assert.equal(rigify.roles.LeftUpperArm, "DEF-upper_arm.L"); assert.equal(rigify.roles.LeftLowerLeg, "DEF-shin.L");
  assert.equal(rigify.roles.Hips, "DEF-spine");
  const biped = mapHumanoid(tree(`
Bip01
  Bip01 Pelvis
    Bip01 Spine
      Bip01 Spine1
        Bip01 Neck
          Bip01 Head
          Bip01 L Clavicle
            Bip01 L UpperArm
              Bip01 L Forearm
                Bip01 L Hand
          Bip01 R Clavicle
            Bip01 R UpperArm
              Bip01 R Forearm
                Bip01 R Hand
      Bip01 L Thigh
        Bip01 L Calf
          Bip01 L Foot
            Bip01 L Toe0
      Bip01 R Thigh
        Bip01 R Calf
          Bip01 R Foot`.replace(/^\n/, "")));
  assert.equal(biped.humanoid, true, `missing ${biped.missing}`);
  assert.equal(biped.roles.Hips, "Bip01 Pelvis"); assert.equal(biped.roles.RightLowerArm, "Bip01 R Forearm"); assert.equal(biped.roles.LeftToes, "Bip01 L Toe0");
});

test("VRM (J_Bip_C_ / _L_ / _R_)", () => {
  const h = mapHumanoid(tree(`
Root
  J_Bip_C_Hips
    J_Bip_C_Spine
      J_Bip_C_Chest
        J_Bip_C_UpperChest
          J_Bip_C_Neck
            J_Bip_C_Head
          J_Bip_L_Shoulder
            J_Bip_L_UpperArm
              J_Bip_L_LowerArm
                J_Bip_L_Hand
          J_Bip_R_Shoulder
            J_Bip_R_UpperArm
              J_Bip_R_LowerArm
                J_Bip_R_Hand
    J_Bip_L_UpperLeg
      J_Bip_L_LowerLeg
        J_Bip_L_Foot
          J_Bip_L_ToeBase
    J_Bip_R_UpperLeg
      J_Bip_R_LowerLeg
        J_Bip_R_Foot`.replace(/^\n/, "")));
  assert.equal(h.humanoid, true, `missing ${h.missing}`);
  assert.equal(h.roles.Hips, "J_Bip_C_Hips"); assert.equal(h.roles.UpperChest, "J_Bip_C_UpperChest");
});

test("a hand and a foot found by name, the arm and leg above them by the skeleton's shape", () => {
  const h = mapHumanoid(tree(`
Hips
  Spine
    Head
    L_Clav
      L_Bone1
        L_Bone2
          L_Hand
    R_Clav
      R_Bone1
        R_Bone2
          R_Hand
  L_Top
    L_Bottom
      L_Foot
  R_Top
    R_Bottom
      R_Foot`.replace(/^\n/, "")));
  assert.equal(h.humanoid, true, `missing ${h.missing}`);
  assert.equal(h.roles.LeftLowerArm, "L_Bone2"); assert.equal(h.roles.LeftUpperArm, "L_Bone1"); assert.equal(h.roles.RightUpperLeg, "R_Top");
});

test("a bear is not a humanoid: what is missing said", () => {
  const h = mapHumanoid(tree(`
root
  body_bot0
    body_top0
      neck0
        neck1
      leg_front_left_top0
        leg_front_left_bot0
    leg_hind_left_top0
      leg_hind_left_bot0
        leg_hind_left_bot1`.replace(/^\n/, "")));
  assert.equal(h.humanoid, false);
  assert.ok(h.missing.includes("Head") && h.missing.includes("LeftHand"));
  assert.equal(REQUIRED.length, 15);
});

test("a glb's skeletons read from its JSON chunk: 003's Customer (a humanoid) and its bear (not one)", () => {
  const dir = path.resolve(import.meta.dirname, "../../../../experiments/bulldozer-master-003/assets/models");
  const read = (f) => { const b = fs.readFileSync(path.join(dir, f)); return skeletonsOfGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
  if (!fs.existsSync(dir)) return; // the frozen experiment is not in this checkout
  const [c] = read("customers.glb");
  assert.equal(c.rig, "Customer_Human"); assert.equal(c.bones.length, 34); assert.equal(c.bones[0].parent, -1);
  assert.ok(c.bones.every((b, i) => b.parent < i), "parents first");
  assert.equal(mapHumanoid(c.bones).humanoid, true);
  const [bear] = read("bear.glb");
  assert.equal(mapHumanoid(bear.bones).humanoid, false);
  assert.deepEqual(skeletonsOfGlb(new ArrayBuffer(8)), []);
});

test("Configure Avatar: parts set by hand over the names' reading (a bone named nothing like a hand, a part taken off)", () => {
  // a rig whose left hand is "Bone_017": the names leave it out (not a humanoid), set by hand it is one
  const sk = tree(`
Hips
  Spine
    Chest
      Neck
        Head
      LeftUpperArm
        LeftLowerArm
          Bone_017
      RightUpperArm
        RightLowerArm
          RightHand
  LeftUpperLeg
    LeftLowerLeg
      LeftFoot
  RightUpperLeg
    RightLowerLeg
      RightFoot`);
  const auto = mapHumanoid(sk);
  assert.equal(auto.roles.LeftHand, undefined);
  assert.equal(mergedRoles(auto, null).humanoid, false);
  const set = mergedRoles(auto, { LeftHand: "Bone_017" });
  assert.equal(set.humanoid, true); assert.equal(set.roles.LeftHand, "Bone_017"); assert.deepEqual(set.missing, []);
  // a part taken off by hand ("") is none, whatever the names say
  const off = mergedRoles(auto, { LeftHand: "Bone_017", Head: "" });
  assert.equal(off.roles.Head, undefined); assert.deepEqual(off.missing, ["Head"]); assert.equal(off.humanoid, false);
  // the rig made from it: IK on the limbs whose three parts are there
  assert.deepEqual(defaultRig({ roles: set.roles, missing: set.missing, humanoid: set.humanoid }).ik, ["LeftHand", "RightHand", "LeftFoot", "RightFoot"]);
  assert.equal(ROLES.length, 22); for (const r of REQUIRED) assert.ok(ROLES.includes(r));
});
