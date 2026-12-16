// Kit. Unity's Physic Material (a collider's Material): its Dynamic and Static Friction, its Bounciness and how two
// colliders' values are combined where they meet (Friction Combine, Bounce Combine: Average, Minimum, Multiply, Maximum;
// when the two say differently, Maximum wins over Multiply, Multiply over Minimum, Minimum over Average, as Unity's). The
// materials are kept with the scene (layout.render.physics.materials, by name), a collider names its own (Zone.material).
// What the kit's bodies (systems/body.ts) do with them: Bounciness off a wall, another body and the ground it lands on;
// Dynamic Friction slows a box sliding on the ground or on a body (a sphere rolls: friction does not slow it, as Unity's).
// A body none of whose meetings has a material keeps the Rigidbody's own Bounciness and Landing bounce (the kit's, from
// before), so a scene without Physic Materials plays as it did.
export type Combine = "average" | "minimum" | "multiply" | "maximum";
export interface PhysMat {
  dynamicFriction: number; staticFriction: number; bounciness: number;
  frictionCombine: Combine; bounceCombine: Combine;
}
/** Unity's default material (a collider with none, the drawn ground): 0.6, 0.6, 0, Average, Average */
export const PHYS_MAT_DEFAULTS: PhysMat = { dynamicFriction: 0.6, staticFriction: 0.6, bounciness: 0, frictionCombine: "average", bounceCombine: "average" };
const RANK: Record<Combine, number> = { average: 0, minimum: 1, multiply: 2, maximum: 3 };
/** a material's values, the defaults for what it leaves out */
export const physMat = (m: Partial<PhysMat> | null | undefined): PhysMat => ({ ...PHYS_MAT_DEFAULTS, ...(m ?? {}) });
/** two values met with the two modes (the higher-ranked mode wins) */
export function combine(a: number, b: number, ma: Combine, mb: Combine): number {
  const m = RANK[ma] >= RANK[mb] ? ma : mb;
  return m === "minimum" ? Math.min(a, b) : m === "multiply" ? a * b : m === "maximum" ? Math.max(a, b) : (a + b) / 2;
}
/** the bounciness where two materials meet (null: the default) */
export const bounceOf = (a: PhysMat | null, b: PhysMat | null) => { const x = a ?? PHYS_MAT_DEFAULTS, y = b ?? PHYS_MAT_DEFAULTS; return combine(x.bounciness, y.bounciness, x.bounceCombine, y.bounceCombine); };
/** the dynamic friction where two materials meet */
export const frictionOf = (a: PhysMat | null, b: PhysMat | null) => { const x = a ?? PHYS_MAT_DEFAULTS, y = b ?? PHYS_MAT_DEFAULTS; return combine(x.dynamicFriction, y.dynamicFriction, x.frictionCombine, y.frictionCombine); };
