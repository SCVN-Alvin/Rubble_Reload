// Kit (lifted from v2's game/anim.ts). Animation clips (assets/anim/clips.glb, see tools/anim-extract.mjs) retargeted by node name onto
// the scene's own nodes, and a small weight-based cross-fader on top of Babylon's AnimationGroups.
import { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { Animation } from "@babylonjs/core/Animations/animation";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Node } from "@babylonjs/core/node";

export class Clips {
  private groups = new Map<string, AnimationGroup>();
  /** the clips' own targets' rest rotations (read before anything plays), for borrowed retargets */
  private rest = new Map<Node, Quaternion>();
  constructor(groups: AnimationGroup[]) {
    for (const g of groups) {
      g.stop(); this.groups.set(g.name, g);
      for (const ta of g.targetedAnimations) { const t = ta.target as { rotationQuaternion?: Quaternion | null } & Node; if (t.rotationQuaternion && !this.rest.has(t)) this.rest.set(t, t.rotationQuaternion.clone()); }
    }
  }

  get names(): string[] { return [...this.groups.keys()]; }

  /**
   * Clone a clip onto the nodes under `root` that carry the same names as the clip's targets.
   * `mirror` converts the keys from the glTF loader's mirrored convention into plain scene space
   * (x negated, rotation (x, -y, -z, w)); nodes that live under a loader root need no conversion. `borrowed` for a
   * clip taken from another rig of the same bone names (rotations only, minus the `exclude` nodes).
   */
  retarget(name: string, root: Node, mirror: boolean, borrowed?: { exclude?: string[] }): AnimationGroup | null {
    const src = this.groups.get(name);
    if (!src) { console.warn("[anim] no clip", name); return null; }
    const byName = new Map<string, Node>();
    for (const n of root.getDescendants(false)) if (!byName.has(n.name)) byName.set(n.name, n);
    byName.set(root.name, root);
    let missing = 0;
    const pairs = new Map<Node, Node>(); // new target → the clip's original target
    const g = src.clone(`${name}@${root.name}`, (old) => { const t = byName.get((old as Node).name); if (!t) missing++; else pairs.set(t, old as Node); return t ?? null; }, true);
    // bones this rig does not have (a 34-bone customer under the 65-bone player's clip) are dropped, not left targetless;
    // `borrowed`: another rig's clip of the same bone names keeps only its bone rotations: its positions are in that
    // rig's units, and its armature-node keys (`exclude`) would replace this rig's own armature transform (the player's
    // clips on 008's customers tipped their skeleton 90° into the ground)
    for (const ta of g.targetedAnimations.slice()) {
      const keep = ta.target && (!borrowed || (ta.animation.targetProperty === "rotationQuaternion" && !borrowed.exclude?.includes((ta.target as Node).name)));
      if (!keep) g.removeTargetedAnimation(ta.animation);
    }
    if (missing && missing === src.targetedAnimations.length) console.warn(`[anim] ${name}: no target under ${root.name}`);
    // a borrowed clip moves each bone by its offset from the source rig's rest pose, applied to this rig's rest pose
    // (the two rigs' bones point the same way only up to their rest rotations): key' = restDst · restSrc⁻¹ · key
    if (borrowed) for (const ta of g.targetedAnimations) {
      const dst = ta.target as Node & { rotationQuaternion?: Quaternion | null }, srcRest = this.rest.get(pairs.get(dst)!);
      if (!srcRest || !dst.rotationQuaternion) continue;
      const a = ownKeys(ta);
      const fix = dst.rotationQuaternion.multiply(Quaternion.Inverse(srcRest));
      for (const k of a.getKeys()) k.value = fix.multiply(k.value as Quaternion);
    }
    if (mirror) for (const ta of g.targetedAnimations) mirrorKeys(ownKeys(ta));
    g.stop();
    return g;
  }
}

/** the clone's animation with keys of its own: Babylon's clone (of the group, of an animation) shares the source's key
 * objects, so changing them changed the source clip too: each retarget of one clip with `mirror` flipped it back and
 * forth (a second pad played the first's mirrored keys mirrored again; the editor's preview turned the character's own
 * clip upside down for the game's player) */
function ownKeys(ta: { animation: Animation }): Animation {
  const copy = <T,>(v: T): T => { const c = v as unknown as { clone?: () => T } | null; return c && typeof c.clone === "function" ? c.clone() : v; };
  const a = ta.animation.clone();
  a.setKeys(a.getKeys().map((k) => ({ ...k, value: copy(k.value), inTangent: copy(k.inTangent), outTangent: copy(k.outTangent) })));
  ta.animation = a;
  return a;
}

function mirrorKeys(a: Animation) {
  const keys = a.getKeys();
  if (a.targetProperty === "position") for (const k of keys) { const v = k.value as Vector3; v.x = -v.x; if (k.inTangent) (k.inTangent as Vector3).x *= -1; if (k.outTangent) (k.outTangent as Vector3).x *= -1; }
  else if (a.targetProperty === "rotationQuaternion") for (const k of keys) { const q = k.value as Quaternion; q.y = -q.y; q.z = -q.z; if (k.inTangent) { (k.inTangent as Quaternion).y *= -1; (k.inTangent as Quaternion).z *= -1; } if (k.outTangent) { (k.outTangent as Quaternion).y *= -1; (k.outTangent as Quaternion).z *= -1; } }
}

/**
 * Cross-fades between named AnimationGroups by weight. Every group that still has weight keeps playing; a new
 * play() fades all of them out proportionally while the target fades in, so weights always sum to 1 (an earlier
 * version only faded the last state: a state change mid-fade left the older one playing with leftover weight,
 * e.g. the run's legs under the carry idle).
 */
export class Animator {
  private current: string | null = null;
  private weights = new Map<string, number>();
  private from = new Map<string, number>();
  private t = 1; private dur = 0;

  constructor(private groups: Map<string, AnimationGroup>) { writeDefaults([...groups.values()]); }

  get state() { return this.current; }

  play(name: string, fade = 0.15, loop = true) {
    if (this.current === name) return;
    const to = this.groups.get(name);
    if (!to) { console.warn("[anim] unknown state", name); return; }
    const was = this.weights.get(name) ?? 0; // a state coming back mid-fade-out keeps its weight
    // start(loop, speedRatio): pass the group's own speed (a clip set to 1.5× must not restart at 1×; AUDIT A-04)
    if (!to.isPlaying || was === 0) { to.reset(); to.start(loop, to.speedRatio); }
    to.setWeightForAllAnimatables(was);
    this.weights.set(name, was);
    this.current = name;
    if (fade <= 0) { for (const [k, g] of this.groups) if (k !== name) { g.stop(); this.weights.delete(k); } this.weights.set(name, 1); to.setWeightForAllAnimatables(1); this.t = 1; return; }
    this.from = new Map(this.weights); this.from.set(name, this.weights.get(name) ?? 0);
    this.t = 0; this.dur = fade;
    this.apply();
  }

  stop() {
    for (const g of this.groups.values()) g.stop();
    this.current = null; this.weights.clear(); this.t = 1;
  }

  update(dt: number) {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / this.dur);
    this.apply();
  }

  private apply() {
    const k = this.t;
    for (const [name, w0] of this.from) {
      const w = name === this.current ? w0 + (1 - w0) * k : w0 * (1 - k);
      const g = this.groups.get(name)!;
      if (w <= 1e-4 && name !== this.current) { g.stop(); this.weights.delete(name); continue; }
      this.weights.set(name, w);
      g.setWeightForAllAnimatables(w);
    }
    if (k >= 1) for (const name of [...this.from.keys()]) if (name !== this.current) { this.groups.get(name)!.stop(); this.weights.delete(name); }
  }
}

/**
 * Unity's Animator writes the rest value of every property some state animates but the current one does not
 * (write defaults); Babylon leaves it at whatever the last clip set. Without this the idle player kept the run
 * clip's lower hips and stood in the ground. Each group gets constant keys at the rest value (read now, before
 * any clip has played) for the channels only other groups animate.
 */
function writeDefaults(groups: AnimationGroup[]) {
  const channels = new Map<string, { target: any; property: string; type: number }>();
  for (const g of groups) for (const ta of g.targetedAnimations) channels.set(`${ta.target.uniqueId}|${ta.animation.targetProperty}`, { target: ta.target, property: ta.animation.targetProperty, type: ta.animation.dataType });
  const rest = new Map<string, unknown>();
  for (const [k, c] of channels) { const v = c.target[c.property]; if (v != null) rest.set(k, typeof v === "object" ? v.clone() : v); }
  for (const g of groups) {
    const have = new Set(g.targetedAnimations.map((ta) => `${ta.target.uniqueId}|${ta.animation.targetProperty}`));
    const fps = g.targetedAnimations[0]?.animation.framePerSecond ?? 30;
    const end = Math.max(1, g.to);
    for (const [k, c] of channels) {
      if (have.has(k) || !rest.has(k)) continue;
      const a = new Animation(`rest:${c.property}`, c.property, fps, c.type, Animation.ANIMATIONLOOPMODE_CYCLE);
      a.setKeys([{ frame: 0, value: rest.get(k) }, { frame: end, value: rest.get(k) }]);
      g.addTargetedAnimation(a, c.target);
    }
    g.normalize(g.from, g.to);
  }
}
