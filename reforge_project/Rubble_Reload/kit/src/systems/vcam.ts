// Kit (Tyler, 2026-12-03: item 4 of the Unity list, "Virtual Camera kiểu Cinemachine"). Unity's Cinemachine without its
// package: a Cinemachine Camera component on an object is one shot of the game camera (what it looks at, its angle, its
// lens size), and the Brain picks the live one as Unity's does: the highest Priority of those whose object is on, the
// latest turned on among equals; a change of the live one blends the game camera from where it was to the new one (the
// Brain's Default Blend: Ease In Out, 2 s, as Unity's; a Cinemachine Brain component on any object sets it). None live:
// the game's own follow camera (the player), blended back to the same way. A scene without one plays as before.
// Where the kit differs from Unity: a shot's object is the point the view centres on (the camera stands back from it
// along its angle, as the kit's follow camera does), not where the camera stands; its angle is the game camera's unless
// "Use its rotation" is on; Position Damping is one time for all axes, in world space.
// Then (Tyler, 2026-12-03: "Look At, Noise (rung tay máy), blend riêng cho từng cặp camera"): a Look At Target turns the
// camera toward that object from where it stands (its Tracking Target, or its own object: Unity's Rotation Composer), the
// view centred on what it looks at; Noise is Unity's Basic Multi Channel Perlin with its stock profiles (Handheld normal
// mild / strong, 6D Shake) scaled by Amplitude and Frequency Gain, a turn of the camera (and for 6D Shake a small move)
// made of smooth waves; the Brain's Custom Blends are Unity's From / To / Style / Time list (**ANY CAMERA** for any),
// looked up as Unity's: the exact pair, then any camera to this one, then this one to any, else the Default Blend. The
// game's own follow has no name: only **ANY CAMERA** matches it.
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

export type NoiseProfile = "none" | "handheldMild" | "handheldStrong" | "shake6D";
export interface VirtualCameraDef {
  /** Unity's Priority: the highest of the cameras that are on is live */
  priority: number;
  /** Unity's Tracking Target (Follow): the object the view centres on; empty: this camera's own object (a still shot) */
  follow: string;
  /** Unity's Position Damping: about the seconds the view takes to catch its target up (99 % of the way); 0: none */
  damping: number;
  /** the camera turned as this object is (its forward the camera's), not at the game camera's angle */
  useRotation: boolean;
  /** Unity's Lens Orthographic Size in portrait and in landscape (the half height, as the game camera's sizes); 0: the
   * game camera's own */
  sizePortrait: number; sizeLandscape: number;
  /** the height's own smoothing (s; 0: none): a step, a stair or a jump eased instead of jolting the view, a change of 3 u
   * or more taken at once (Unity's Position Composer Damping Y; the game follow's followYDamp), eased as Unity's
   * Mathf.SmoothDamp (`smoothDamp` below) */
  heightDamping: number;
  /** Unity's Screen Position (Position Composer): where on the screen the target sits, as shares of its width and height
   * from the centre (0: the centre; −0.5 … 0.5 the edges; a negative Y shows more of what lies ahead, as the follow's lift) */
  screenX: number; screenY: number;
  /** Unity's Look At Target: the object it turns toward (from its Tracking Target, or its own object); empty: none */
  lookAt: string;
  /** Unity's Rotation Composer: the Dead Zone (the target moves freely inside it: the camera does not turn) and the Soft
   * Zone (the camera turns, with Look Damping, to bring the target back to the Dead Zone's edge; it never leaves it), as
   * shares of the screen's width and height (0 … 1, centred), and the Damping (s) of that turn; 0: at once */
  deadWidth: number; deadHeight: number; softWidth: number; softHeight: number; lookDamping: number;
  /** Unity's Noise (Basic Multi Channel Perlin): its profile, Amplitude Gain and Frequency Gain */
  noise: NoiseProfile; amplitude: number; frequency: number;
}
export const VCAM_DEFAULTS: VirtualCameraDef = { priority: 10, follow: "", damping: 1, heightDamping: 0, screenX: 0, screenY: 0, useRotation: false, sizePortrait: 0, sizeLandscape: 0, lookAt: "", deadWidth: 0, deadHeight: 0, softWidth: 0.8, softHeight: 0.8, lookDamping: 0.5, noise: "none", amplitude: 1, frequency: 1 };

/** Unity's Mathf.SmoothDamp: `cur` moved toward `goal` as a critically damped spring over about `time` s, its speed kept
 * in `vel`. Its speed changes smoothly where the goal jumps (a stair's riser, a step): a plain ease (Cinemachine's
 * Damper) starts at full speed on each and the view stutters up a flight of stairs (Tyler, 2026-12-04: "camera đang bị
 * giật khi nhân vật lên xuống cầu thang") */
export function smoothDamp(cur: number, goal: number, vel: { v: number }, time: number, dt: number): number {
  const w = 2 / Math.max(1e-4, time), x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const c = cur - goal, tmp = (vel.v + w * c) * dt;
  vel.v = (vel.v - w * tmp) * e;
  const out = goal + (c + tmp) * e;
  // (never past the goal, as Unity's)
  if (goal - cur > 0 === out > goal) { vel.v = 0; return goal; }
  return out;
}

/** Unity's name for any camera in a Custom Blend's From or To */
export const ANY_CAMERA = "**ANY CAMERA**";
export interface CustomBlend { from: string; to: string; blend: BlendStyle; time: number }

export type BlendStyle = "cut" | "easeInOut" | "easeIn" | "easeOut" | "hardIn" | "hardOut" | "linear";
export interface BrainDef {
  /** Unity's Default Blend: its style and time (s) */
  blend: BlendStyle; time: number;
  /** Unity's Custom Blends: a pair's own blend (From / To a camera's path, or ANY_CAMERA) */
  custom: CustomBlend[];
}
export const BRAIN_DEFAULTS: BrainDef = { blend: "easeInOut", time: 2, custom: [] };

/** the blend from one camera to another (paths; "" the game's own follow), as Unity's CinemachineBlenderSettings finds
 * it: the exact pair, then any camera to `to`, then `from` to any camera, then any to any, else the Default Blend */
export const blendFor = (def: BrainDef, from: string, to: string): { blend: BlendStyle; time: number } => {
  let anyTo: CustomBlend | null = null, fromAny: CustomBlend | null = null, anyAny: CustomBlend | null = null;
  for (const c of Array.isArray(def.custom) ? def.custom : []) {
    if (!c || typeof c.from !== "string" || typeof c.to !== "string") continue;
    if (from && to && c.from === from && c.to === to) return c;
    if (c.from === ANY_CAMERA) { if (c.to === ANY_CAMERA) anyAny ??= c; else if (to && c.to === to) anyTo ??= c; }
    else if (c.to === ANY_CAMERA && from && c.from === from) fromAny ??= c;
  }
  return anyTo ?? fromAny ?? anyAny ?? def;
};

/** the rotation of a camera at `from` looking at `at` (Babylon's: +Z forward, a positive pitch looking down); null when
 * they are the same point */
export const lookRotation = (from: Vector3, at: Vector3): Quaternion | null => {
  const d = at.subtract(from), flat = Math.hypot(d.x, d.z);
  if (flat + Math.abs(d.y) < 1e-4) return null;
  return Quaternion.RotationYawPitchRoll(Math.atan2(d.x, d.z), Math.atan2(-d.y, flat), 0);
};

/** Unity's stock noise profiles as smooth waves: each channel's [amplitude, frequency (Hz)] pairs; rotations in degrees
 * (pitch, yaw, roll), moves in units along the camera's right, up and forward */
type Waves = [number, number][];
const PROFILES: Record<Exclude<NoiseProfile, "none">, { rot: [Waves, Waves, Waves]; pos?: [Waves, Waves, Waves] }> = {
  handheldMild: { rot: [[[0.45, 0.21], [0.2, 0.77]], [[0.45, 0.17], [0.2, 0.63]], [[0.15, 0.3], [0.06, 1.1]]] },
  handheldStrong: { rot: [[[1.1, 0.27], [0.5, 0.97]], [[1.1, 0.22], [0.5, 0.81]], [[0.4, 0.37], [0.15, 1.4]]] },
  shake6D: { rot: [[[0.6, 6.3], [0.3, 11.7]], [[0.6, 5.7], [0.3, 12.9]], [[0.4, 7.1], [0.2, 13.3]]], pos: [[[0.05, 7.1], [0.03, 13.3]], [[0.05, 6.1], [0.03, 12.1]], [[0.03, 8.3], [0.02, 14.9]]] },
};
const DEG = Math.PI / 180;

/** a view of the game camera: the point it centres on, its rotation, its size (the orthographic half height) */
export interface CamState { target: Vector3; rot: Quaternion; size: number }

/** Unity's blend curves over the blend's share of its time: Ease In (into the new shot slowly), Ease Out (out of the old
 * one slowly), Hard In / Hard Out (the same, sharper) */
export const blendCurve = (style: BlendStyle, k: number): number => {
  k = Math.min(1, Math.max(0, k));
  switch (style) {
    case "cut": return 1;
    case "linear": return k;
    case "easeIn": return 1 - (1 - k) * (1 - k);
    case "easeOut": return k * k;
    case "hardIn": return 1 - (1 - k) ** 3;
    case "hardOut": return k ** 3;
    default: return k * k * (3 - 2 * k);
  }
};

const lerpState = (a: CamState, b: CamState, w: number): CamState => ({
  target: Vector3.Lerp(a.target, b.target, w), rot: Quaternion.Slerp(a.rot, b.rot, w), size: a.size + (b.size - a.size) * w,
});
const copyState = (s: CamState): CamState => ({ target: s.target.clone(), rot: s.rot.clone(), size: s.size });

/** one Cinemachine Camera: its object, its fields (read live: Events' "set a component's field" changes its Priority) */
export class VirtualCamera {
  /** when it last turned on (the latest wins among equal priorities) */
  since = 0;
  wasOn = false;
  private damped: Vector3 | null = null;
  private lookDamped: Vector3 | null = null;
  private heightY: number | null = null;
  private readonly heightV = { v: 0 };
  /** the noise's own clock (its Frequency Gain speeds it) and each wave's phase, this camera's own */
  private noiseT = 0;
  private readonly phase = Array.from({ length: 24 }, () => Math.random() * Math.PI * 2);
  constructor(readonly path: string, readonly node: TransformNode, readonly def: VirtualCameraDef, private find: (p: string) => TransformNode | undefined) {}

  get on() { return this.node.isEnabled(); }

  /** its view this frame; `base` the game camera's own (its angle), `size` the lens size for these two sizes */
  view(dt: number, base: CamState, size: (portrait: number, landscape: number) => number, aspect = 9 / 16, followPath = ""): CamState {
    const d = this.def, t = (d.follow ? this.find(d.follow) : null) ?? this.node;
    // (a Tracking Target that is the project's follow point stands for the game's own follow: what it follows, a Player
    // Controller with Camera follows on, its lift and its height easing, so the starter's CM Follow shows what the follow did)
    const goal = followPath && d.follow === followPath ? base.target : t.getAbsolutePosition();
    // (damped toward it, as Unity's Damper: 99 % of the way in `damping` s; a jump of 30 u or more taken at once)
    const damp = (was: Vector3 | null, goal: Vector3) => {
      if (!was || !(d.damping > 0) || !(dt > 0) || Vector3.DistanceSquared(was, goal) > 900) return goal.clone();
      return was.addInPlace(goal.subtract(was).scale(1 - Math.exp((-4.605 * dt) / d.damping)));
    };
    this.damped = damp(this.damped, goal);
    // (its height eased on its own: the game follow's rule, a step up or down eased, 3 u or more at once)
    const hd = d.heightDamping, y = this.damped.y;
    if (hd > 0 && dt > 0 && this.heightY !== null && Math.abs(y - this.heightY) < 3) this.heightY = smoothDamp(this.heightY, y, this.heightV, hd, dt);
    else { this.heightY = y; this.heightV.v = 0; }
    const stand = new Vector3(this.damped.x, this.heightY, this.damped.z);
    let rot = base.rot, target = stand.clone();
    if (d.useRotation) { this.node.computeWorldMatrix(true); rot = this.node.absoluteRotationQuaternion.clone(); }
    // Look At: turned toward it from where it stands, the view centred on it (the same point: the angle as it was)
    const s = d.sizePortrait > 0 || d.sizeLandscape > 0 ? size(d.sizePortrait, d.sizeLandscape) : base.size;
    const look = d.lookAt ? this.find(d.lookAt) : undefined;
    if (look) {
      this.lookDamped = this.compose(this.lookDamped, look.getAbsolutePosition(), dt, s, aspect);
      const q = lookRotation(stand, this.lookDamped);
      target = this.lookDamped.clone(); if (q) rot = q;
    } else this.lookDamped = null;
    // Screen Position: the view moved so the target sits there, not at the centre
    const share = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-1.5, Math.min(1.5, v)) : 0), sx = share(d.screenX), sy = share(d.screenY);
    if ((sx || sy) && s > 0) {
      const m = new Matrix(); rot.toRotationMatrix(m);
      target.subtractInPlace(Vector3.TransformNormal(Vector3.Right(), m).scale(sx * 2 * s * aspect)).subtractInPlace(Vector3.TransformNormal(Vector3.Up(), m).scale(sy * 2 * s));
    }
    // Noise: a small turn (and for 6D Shake a small move) made of smooth waves, on top of the shot
    const prof = d.noise && d.noise !== "none" ? PROFILES[d.noise] : undefined, amp = Number.isFinite(d.amplitude) ? d.amplitude : 1;
    if (prof && amp !== 0) {
      this.noiseT += (dt > 0 ? dt : 0) * (Number.isFinite(d.frequency) ? Math.max(0, d.frequency) : 1);
      let k = 0;
      const ch = (w: Waves) => w.reduce((sum, [a, f]) => sum + a * Math.sin(this.noiseT * f * Math.PI * 2 + this.phase[k++ % this.phase.length]), 0) * amp;
      const [pw, yw, rw] = prof.rot;
      rot = rot.multiply(Quaternion.RotationYawPitchRoll(ch(yw) * DEG, ch(pw) * DEG, ch(rw) * DEG));
      if (prof.pos) {
        const m = new Matrix(); rot.toRotationMatrix(m);
        const [xw, uw, zw] = prof.pos;
        target.addInPlace(Vector3.TransformNormal(Vector3.Right(), m).scale(ch(xw))).addInPlace(Vector3.TransformNormal(Vector3.Up(), m).scale(ch(uw))).addInPlace(Vector3.TransformNormal(Vector3.Forward(), m).scale(ch(zw)));
      }
    }
    return { target, rot, size: s };
  }
  /** Unity's Rotation Composer: the point the view centres on (`aim`) moved toward the Look At Target (`goal`) on the
   * screen, each axis apart: not at all while the target is inside the Dead Zone, by Look Damping toward the Dead Zone's
   * edge while it is in the Soft Zone, and at once to the Soft Zone's edge past it (the target never leaves it). The
   * screen is the view's (its half height `size`, `aspect` width / height); a jump of 30 u or more is taken at once */
  private compose(aim: Vector3 | null, goal: Vector3, dt: number, size: number, aspect: number): Vector3 {
    const d = this.def;
    if (!aim || Vector3.DistanceSquared(aim, goal) > 900 || !(size > 0)) return goal.clone();
    const q = lookRotation(this.damped ?? aim, aim); if (!q) return goal.clone(); // (from where it stands, near enough)
    const m = new Matrix(); q.toRotationMatrix(m);
    const right = Vector3.TransformNormal(Vector3.Right(), m), up = Vector3.TransformNormal(Vector3.Up(), m), fwd = Vector3.TransformNormal(Vector3.Forward(), m);
    const W = 2 * size * aspect, H = 2 * size, off = goal.subtract(aim);
    const k = d.lookDamping > 0 && dt > 0 ? 1 - Math.exp((-4.605 * dt) / d.lookDamping) : 1;
    const num = (v: unknown, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : or);
    // (x: where the target is, as a share of the screen from its centre; the share the view moves by)
    const step = (x: number, dead: number, soft: number) => {
      const dz = dead / 2, sz = Math.max(dz, soft / 2), a = Math.abs(x);
      if (a <= dz) return 0;
      let mv = (a - dz) * k; if (a - mv > sz) mv = a - sz;
      return Math.sign(x) * mv;
    };
    const mx = step(Vector3.Dot(off, right) / W, num(d.deadWidth, 0), num(d.softWidth, 0.8));
    const my = step(Vector3.Dot(off, up) / H, num(d.deadHeight, 0), num(d.softHeight, 0.8));
    // (and at the target's depth along the view: a turn is on the screen only, the point keeps up with it in depth)
    return aim.add(right.scale(mx * W)).addInPlace(up.scale(my * H)).addInPlace(fwd.scale(Vector3.Dot(off, fwd)));
  }
  /** off: its damping starts again from its target when it is on again */
  rest() { this.damped = null; this.lookDamped = null; this.heightY = null; this.heightV.v = 0; }
}

/** the Brain (Unity's CinemachineBrain on the game camera): the live camera and the blends between them */
export class CineBrain {
  readonly cams: VirtualCamera[] = [];
  def: BrainDef = { ...BRAIN_DEFAULTS };
  /** the live camera (null: the game's own follow) */
  live: VirtualCamera | null = null;
  private stamp = 0;
  private started = false;
  private blend: { from: CamState | null; fromCam: VirtualCamera | null | "base"; t: number; dur: number; style: BlendStyle } | null = null;
  private last: CamState | null = null;
  /** the project's follow point (the start call's followPath): a Tracking Target naming it is the game's own follow */
  followPath = "";
  /** the last change of live camera and the blend it took (the checks read it) */
  lastBlend: CustomBlend | null = null;

  add(c: VirtualCamera) { this.cams.push(c); }
  remove(c: VirtualCamera) { const i = this.cams.indexOf(c); if (i >= 0) this.cams.splice(i, 1); if (this.live === c) this.live = null; }

  /** the blend's progress (0 … 1; null: none running) */
  get blending(): number | null { return this.blend ? Math.min(1, this.blend.t / Math.max(1e-6, this.blend.dur)) : null; }

  private pick(): VirtualCamera | null {
    let best: VirtualCamera | null = null;
    for (const c of this.cams) {
      const on = c.on;
      if (on && !c.wasOn) c.since = ++this.stamp; // (turned on now: the latest)
      if (!on && c.wasOn) c.rest();
      c.wasOn = on;
      if (!on) continue;
      if (!best || c.def.priority > best.def.priority || (c.def.priority === best.def.priority && c.since > best.since)) best = c;
    }
    return best;
  }

  /** the game camera's view this frame, or null when the Brain has nothing to do (no camera live, no blend running: the
   * game's own follow as it is) */
  update(dt: number, base: CamState, size: (portrait: number, landscape: number) => number, aspect = 9 / 16): CamState | null {
    if (!this.cams.length && !this.blend) return null;
    const next = this.pick();
    const views = new Map<VirtualCamera, CamState>();
    const viewOf = (c: VirtualCamera | null | "base") => { if (!c || c === "base") return base; let v = views.get(c); if (!v) { v = c.view(dt, base, size, aspect, this.followPath); views.set(c, v); } return v; };
    // (each camera on updates every frame, live or not: Unity's Standby Update Always, so a blend to it starts where it is)
    for (const c of this.cams) if (c.on) viewOf(c);
    if (next !== this.live || !this.started) {
      const was = this.live;
      this.live = next;
      // (the opening frame starts on the live one at once; later changes blend from what the camera shows now)
      // (its blend: the pair's own (the Brain's Custom Blends), else the Default Blend)
      const b = blendFor(this.def, was?.path ?? "", next?.path ?? "");
      this.lastBlend = { from: was?.path ?? "", to: next?.path ?? "", blend: b.blend, time: b.time };
      if (this.started && b.blend !== "cut" && b.time > 0) {
        this.blend = { from: this.blend && this.last ? copyState(this.last) : null, fromCam: this.blend ? null : was ?? "base", t: 0, dur: b.time, style: b.blend };
      } else this.blend = null;
      this.started = true;
    }
    const to = viewOf(this.live);
    let out = to;
    if (this.blend) {
      const b = this.blend; b.t += dt;
      // (from what it showed when the blend began: the old camera as it goes on moving, the game's follow, or, a camera
      // turned off or a blend cut short, its last picture held)
      let from: CamState;
      if (b.from) from = b.from;
      else if (b.fromCam === "base") from = base;
      else if (b.fromCam && b.fromCam.on) from = viewOf(b.fromCam);
      else from = b.from = copyState(this.last ?? base);
      out = lerpState(from, to, blendCurve(b.style, b.t / b.dur));
      if (b.t >= b.dur) this.blend = null;
    }
    this.last = copyState(out);
    if (!this.live && !this.blend) return null; // (back on the game's own follow)
    return out;
  }
}
