// Kit (lifted from v2's game/guide.ts). Guidance: the bobbing 3D arrow over the current target (Arrow_Appear → Idle
// loop, Arrow_Disppear; waits 0.4 s for the hide before moving; follows a stack's height with a 0.2 s lerp), and the flat
// 2D ground arrow at the player that points at the target (alpha 0 while the 3D arrow is on screen, otherwise ramping
// with its viewport distance −0.1 → 0.4; or always opaque when the step asks for it), Bulldozer Master's rule
// (ArrowController / CameraController, read at bf94ef9). The project names the layout nodes and passes, every frame,
// the target (or null) and how it shows; footholds turn a sprite green while it is occupied.
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import type { World } from "../scene/world";
import type { Materials } from "../scene/materials";
import { Animator, type Clips } from "./anim";

const HIDE = 0.383, WAIT = 0.4, APPEAR = 0.383, FOLLOW = 0.2;

/** the guide's layout nodes: the 3D arrow's root and mesh, the 2D arrow's pivot (under the player) and sprite */
export interface GuideNodes { root: string; arrow: string; arrow2d: string; arrow2dSprite: string }
/** a frame's guidance: where (null: nothing), the extra height of a stack at it, and whether the 2D arrow stays opaque */
export interface GuideTarget { at: Vector3 | null; stackHeight?: number; arrow2dAlways?: boolean }

const ARROW2D_IN = 0.25, ARROW2D_OUT = 0.18;
const backOut = (k: number) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;

export class Guide {
  private root: TransformNode;
  private arrow: AbstractMesh;
  private anim: Animator;
  private phase: "hidden" | "hiding" | "waiting" | "appearing" | "shown" = "hidden";
  private t = 0;
  private key: unknown = null;
  private height = 0;
  private arrow2d: TransformNode; private arrow2dMat: StandardMaterial; private arrow2dMesh: AbstractMesh;
  private tmp = new Vector3();

  constructor(private scene: Scene, world: World, clips: Clips, n: GuideNodes) {
    this.root = world.nodes.get(n.root)!;
    this.arrow = world.meshes.get(n.arrow)!;
    const groups = new Map();
    for (const [k, c] of [["appear", "Arrow_Appear"], ["idle", "Arrow_Idle"], ["hide", "Arrow_Disppear"]] as const) { const g = clips.retarget(c, this.root, true); if (g) groups.set(k, g); }
    this.anim = new Animator(groups);
    this.root.setEnabled(false);
    // drawn on its own layer after the scene, depth cleared: never cut or hidden by scenery (its glow sprite reaches 3.6 u
    // below the arrow, into a block's top); the playable guidelines' known fix for arrows sinking into objects
    // every mesh under the arrow's root: the glow hangs under a transform node ("Light"), not under the arrow mesh
    for (const m of this.root.getChildMeshes(false)) m.renderingGroupId = 1;
    this.arrow2d = world.nodes.get(n.arrow2d)!;
    const m = world.meshes.get(n.arrow2dSprite)!;
    this.arrow2dMesh = m;
    this.arrow2dMat = m.material as StandardMaterial;
    this.arrow2dMat.alpha = 0;
    m.setEnabled(false);
  }

  /** `key` names the step: a new key hides the arrow, waits 0.4 s and brings it up at the new target */
  update(dt: number, key: unknown, g: GuideTarget, playerPos: Vector3) {
    if (key !== this.key) {
      this.key = key;
      if (this.phase !== "hidden") { this.anim.play("hide", 0, false); this.phase = "hiding"; this.t = 0; }
    }
    const target = g.at, want = !!target;
    this.t += dt;
    switch (this.phase) {
      case "hidden": if (want) { this.place(target!, g.stackHeight ?? 0, true); this.root.setEnabled(true); this.anim.play("appear", 0, false); this.phase = "appearing"; this.t = 0; } break;
      case "appearing": if (this.t >= APPEAR) { this.anim.play("idle", 0); this.phase = "shown"; } break;
      case "shown": if (!want) { this.anim.play("hide", 0, false); this.phase = "hiding"; this.t = 0; } break;
      case "hiding": if (this.t >= HIDE) { this.phase = "waiting"; this.t = 0; } break;
      case "waiting": if (this.t >= WAIT - HIDE) { this.root.setEnabled(false); this.phase = "hidden"; } break;
    }
    if (target && this.phase !== "hidden" && this.phase !== "waiting") this.place(target, g.stackHeight ?? 0, false, dt);
    this.anim.update(dt);
    this.update2d(target, !!g.arrow2dAlways, playerPos, dt);
    this.arrow2dMesh.setEnabled(this.scale2d > 0.01); // no draw while invisible
  }

  /** the 2D arrow appears and goes by scaling from its base (the end nearest the player), not by fading (Will, 009 M4a):
   * 0 → 1 with a slight overshoot in ARROW2D_IN, back to 0 in ARROW2D_OUT */
  private scale2d = 0; private shown2d = false; private t2d = 1;
  private base2d: Vector3 | null = null;
  private animate2d(show: boolean, dt: number) {
    if (show !== this.shown2d) { this.shown2d = show; this.t2d = 0; this.from2d = this.scale2d; }
    this.t2d = Math.min(1, this.t2d + dt / (show ? ARROW2D_IN : ARROW2D_OUT));
    const k = this.t2d;
    this.scale2d = show ? this.from2d + (1 - this.from2d) * backOut(k) : this.from2d * (1 - k * k);
    const node = this.arrow2dMesh as unknown as TransformNode;
    if (!this.base2d) this.base2d = node.position.clone();
    const s0 = this.size2d ?? (this.size2d = node.scaling.y);
    node.scaling.set(s0 * this.scale2d, s0 * this.scale2d, s0 * this.scale2d);
    // keep the base where it is: the sprite (lying flat, its +y along the parent's +z) scales about its centre
    node.position.z = this.base2d.z - this.half2d * s0 * (1 - this.scale2d);
    this.arrow2dMat.alpha = 1;
  }
  private from2d = 0; private size2d: number | null = null;
  /** half the sprite's length at scale 1 (its 245 px at 100 ppu) */
  private half2d = 1.225;

  private place(target: Vector3, stackHeight: number, snap: boolean, dt = 0) {
    this.height = snap ? stackHeight : this.height + (stackHeight - this.height) * Math.min(1, dt / FOLLOW);
    this.root.position.set(target.x, target.y + this.height, target.z);
  }

  private update2d(target: Vector3 | null, always: boolean, playerPos: Vector3, dt: number) {
    if (!target) { this.animate2d(false, dt); return; }
    // point the arrow's local +z at the target, under whatever the player is parented to
    const parent = this.arrow2d.parent as TransformNode;
    const pf = parent.forward;
    const yaw = Math.atan2(target.x - playerPos.x, target.z - playerPos.z) - Math.atan2(pf.x, pf.z);
    this.arrow2d.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, 0);
    if (always) { this.animate2d(true, dt); return; }
    const p = this.root.isEnabled() ? this.arrow.getAbsolutePosition() : target;
    Vector3.TransformCoordinatesToRef(p, this.scene.getTransformMatrix(), this.tmp);
    const vx = this.tmp.x * 0.5 + 0.5, vy = this.tmp.y * 0.5 + 0.5;
    const dx = vx < 0 ? -vx : vx > 1 ? vx - 1 : 0, dy = vy < 0 ? -vy : vy > 1 ? vy - 1 : 0;
    // shown while the target is off screen (a little past the edge, so it does not flicker at it)
    const off = Math.hypot(dx, dy);
    this.animate2d(this.shown2d ? off > 0 : off > 0.03, dt);
  }
}

/** footholds: sprites that turn pure green (Color.green) while occupied, white otherwise */
export class Footholds {
  private sets = new Map<string, { mesh: AbstractMesh; white: StandardMaterial; green: StandardMaterial }[]>();
  private state = new Map<string, boolean>();

  constructor(world: World, materials: Materials, groups: Record<string, string[]>) {
    for (const [id, paths] of Object.entries(groups)) {
      this.sets.set(id, paths.flatMap((p) => {
        const mesh = world.meshes.get(p), n = world.byPath.get(p);
        if (!mesh || !n?.sprite) return [];
        return [{ mesh, white: mesh.material as StandardMaterial, green: materials.sprite(n.sprite, [0, 1, 0, 1]) }];
      }));
    }
  }

  set(id: string, on: boolean) {
    if (this.state.get(id) === on) return;
    this.state.set(id, on);
    for (const s of this.sets.get(id) ?? []) s.mesh.material = on ? s.green : s.white;
  }
}
