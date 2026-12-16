// The starter's game: the joystick moves the mannequin (instant facing, three wall rays, slide along walls: the kit's
// mover) inside the gray-box arena, up the ramp and the stairs onto the platform and off it again (the kit's Ground: the
// height of whatever is drawn under it, a step of at most 0.45 u climbed, a higher one a wall), running while it moves and
// standing idle when it stops (its Animator's Float "speed"), jumping on Space (onto a low block too; the Animator's
// Jump on the trigger "jump", back down on the Bool "grounded"); it pushes the ball
// about (the kit's Ball: rolling, bouncing off walls and blocks); two seconds in the camera looks at the blocks once (the
// stick is locked while it does); stepping onto the red pad puffs dust. The layout paths the game names (the edit mode
// protects these from delete).
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { Effects } from "@pk/fx/effectdata";
import type { Joystick } from "@pk/systems/joystick";
import type { KeyClips } from "@pk/scene/keyclips";
import type { Zones } from "@pk/systems/zones";
import { clipMove, moveOnGround } from "@pk/systems/mover";
import type { Ground } from "@pk/systems/ground";
import type { Ball, Pusher } from "@pk/systems/ball";
import { config } from "./config";

export const PLAYER = "Player";
export const CAMERA_TARGET = "Player/CameraTarget";
export const MANNEQUIN = "Player/Mannequin", BALL = "Map/Ball";
/** the jump's take-off speed (m/s): about 1.35 m high at the Ground's gravity 30, onto the 1 m cube */
const JUMP = 9;
const PUFF = "Player/FX_DustPuff", LOOK = "Look at the blocks", TRIGGER = "Map/Pad";
/** the mannequin's footprint for the wall rays */
const SHAPE = { reach: 0.4, side: 0.3 };

export class Game {
  readonly root: TransformNode;
  /** what the player pushes with (the ball, the layout's Rigidbodies: main.ts puts it in the components' list), and the
   * other pushers the ball feels (the Rigidbodies') */
  readonly pusher: Pusher;
  others: Pusher[] = [];
  private t = 0; private looked = false; private inside = false; private locked = false; private touched = false; private running = false; private jumpAsked = false; private grounded = true;

  /** `yaw`: the camera's yaw in degrees (layout render.camera.euler[1]): stick-up drives toward the camera's forward */
  constructor(nodes: Map<string, TransformNode>, private zones: Zones, readonly stick: Joystick, private fx: Effects | null, private yaw: number, private clips: KeyClips | null = null, private ground: Ground | null = null, private ball: Ball | null = null) {
    this.root = nodes.get(PLAYER)!;
    this.pusher = { pos: this.root.position, vx: 0, vz: 0, radius: SHAPE.side + 0.1 };
    // carried by a platform (a Kinematic crate, a lift): the walls stop it as they stop the walk
    if (ground) ground.clipCarry = (p, dx, dz) => { clipMove(p, dx, dz, zones, { ...SHAPE, span: ground.span(p) }); };
    stick.showHint();
    // Space jumps (a keyboard: the desktop test; a phone has no jump)
    window.addEventListener("keydown", (e) => { if (e.code === "Space" && !e.repeat) { this.jumpAsked = true; e.preventDefault(); } });
  }

  update(dt: number) {
    this.t += dt;
    if (!this.looked && this.t > 2) { this.looked = true; this.fx?.move(LOOK); }
    // locking hides the stick, its first-touch hint included: the hint comes back after the move until the first touch
    const locked = !!this.fx?.focus();
    if (locked !== this.locked) { this.locked = locked; this.stick.setLocked(locked); if (!locked && !this.touched) this.stick.showHint(); }
    const p = this.root.position, fromX = p.x, fromZ = p.z;
    if (this.stick.moving) {
      this.touched = true;
      const [dx, dz] = this.stickToWorld(this.stick.x, this.stick.y);
      this.root.rotationQuaternion = Quaternion.FromEulerAngles(0, Math.atan2(dx, dz), 0);
      moveOnGround(p, dx, dz, config.moveSpeed, dt, this.zones, this.ground ? { ...SHAPE, span: this.ground.span(p) } : SHAPE);
    }
    if (this.jumpAsked) { this.jumpAsked = false; if (!locked && this.ground?.jump(JUMP)) this.clips?.setTrigger(MANNEQUIN, "jump"); }
    // on what is under it: up a ramp or a stair, stopped by a block too high to step on, falling off an edge, a jump
    this.ground?.follow(p, fromX, fromZ, dt, SHAPE.side);
    // the ball, pushed by the mannequin at its speed this frame
    this.pusher.vx = dt > 0 ? (p.x - fromX) / dt : 0; this.pusher.vz = dt > 0 ? (p.z - fromZ) / dt : 0;
    if (dt > 0) this.ball?.update(dt, [this.pusher, ...this.others.filter((q) => q !== this.pusher)]);
    // run while the stick moves, idle when it stops (the Animator's transitions on "speed", assets/animations/Mannequin.controller)
    const running = this.stick.moving && !locked;
    if (running !== this.running) { this.running = running; this.clips?.set(MANNEQUIN, "speed", running ? 1 : 0); }
    const grounded = this.ground?.grounded ?? true;
    if (grounded !== this.grounded) { this.grounded = grounded; this.clips?.set(MANNEQUIN, "grounded", grounded); }
    const b = this.zones.triggers.get(TRIGGER);
    const inside = !!b && p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ;
    // the dust puff, an FX object at the mannequin's heels
    if (inside && !this.inside) this.fx?.fire(PUFF);
    this.inside = inside;
  }

  /** stick direction (screen: x right, y up) to the ground: stick-up = the camera's forward, stick-right its right */
  private stickToWorld(sx: number, sy: number): [number, number] {
    const a = this.yaw * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
    const dx = sy * s + sx * c, dz = sy * c - sx * s;
    const n = Math.hypot(dx, dz) || 1;
    return [dx / n, dz / n];
  }
}
