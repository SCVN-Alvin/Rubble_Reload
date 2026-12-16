// The 7 FTUE levels of v0.6 (references/v06_build.html), unchanged. Coordinates are v0.6's (three.js, right-handed):
// the castle is at negative z. The view mirrors z once (view.ts), so the numbers stay the same as v0.6.
//
// tower(x,z,spec): bottom to top. w = wood, s = stone, g = gold crate (+3), k = powder keg.
// bunker(x,z,tier): armored goblin on the cliff. Tier 2 = iron bunker (Heavy+), tier 3 = steel vault (Bomb).
// unlock: loadout cards open in this level. tut: tutorial steps. Each step shows until its condition is true.
// Tutorial pointers: 'aim' (drag on the castle), 'card:K', 'meter', or [x, y, z] in the world.

export type ShotKey = "G" | "Y" | "B" | "R";

/** what a level's build() can call (Game.builder) */
export interface Builder {
  blk(x: number, k: number, z: number, t: string, y0?: number): void;
  tower(x: number, z: number, spec: string, y0?: number): number;
  plank(x: number, yTop: number, z: number, half: number): void;
  gob(x: number, yTop: number, z: number, kind?: GoblinKind): void;
  bunker(x: number, z: number, tier: 2 | 3): void;
}
export type GoblinKind = "small" | "mid" | "chief";

/** the state fields the tutorial conditions read */
export interface TutState { shotsFired: number; gained: number; stepT: number; sel: ShotKey; fuse: number; bestChain: number; kegs: number }
export type Pointer = "aim" | "meter" | `card:${ShotKey}` | [number, number, number] | null;
export interface TutStep { t: string; p: Pointer; u: (s: TutState) => boolean }

export interface Level { name: string; fuse: number; mercy?: boolean; unlock: ShotKey[]; tut: TutStep[]; build(a: Builder): void }

export const LEVELS: Level[] = [
  { name: "First Shot", fuse: 3, mercy: true, unlock: ["G"],
    tut: [{ t: "Drag on the castle to aim. Release to fire.", p: "aim", u: (S) => S.shotsFired > 0 }],
    build(A) { A.tower(0, -15, "ww"); A.gob(0, 4, -15); } },
  { name: "Gold Crates", fuse: 1, mercy: true, unlock: ["G"],
    tut: [{ t: "Gold crates = +3 Fuse. Knock them off the cliff.", p: [0, 3, -16.9], u: (S) => S.gained > 0 },
      { t: "Every shot costs Fuse. Now take out the goblins!", p: null, u: (S) => S.stepT > 5 }],
    build(A) { A.tower(-2.4, -14, "ww"); A.gob(-2.4, 4, -14); A.tower(2.4, -14, "ww"); A.gob(2.4, 4, -14); A.tower(0, -16.9, "gg"); } },
  { name: "Split Shot", fuse: 3, mercy: true, unlock: ["G", "Y"],
    tut: [{ t: "NEW: Split ×3. Tap it to load.", p: "card:Y", u: (S) => S.sel === "Y" },
      { t: "Split fires three balls. Hit all three towers.", p: "aim", u: (S) => S.shotsFired > 0 }],
    build(A) { for (const x of [-2.2, 0, 2.2]) { const top = A.tower(x, -16.8, "gw"); A.gob(x, top, -16.8); } } },
  { name: "Iron Bunker", fuse: 1, mercy: true, unlock: ["G", "Y", "B"],
    tut: [{ t: "Iron bunker! Cannonballs bounce off it.", p: [0, 3, -14.5], u: (S) => S.stepT > 3.5 || S.shotsFired > 0 },
      { t: "Farm Fuse first: hit the gold crates.", p: [-3, 3, -16.8], u: (S) => S.fuse >= 3 },
      { t: "NEW: Heavy (3 Fuse) cracks the bunker. Load it.", p: "card:B", u: (S) => S.sel === "B" },
      { t: "Fire the Heavy at the bunker!", p: "aim", u: (S) => S.shotsFired > 0 && S.sel !== "B" }],
    build(A) { A.bunker(0, -14.5, 2); A.tower(-3, -16.8, "wgg"); A.tower(3, -16.8, "wgg"); } },
  { name: "Chain Reaction", fuse: 1, unlock: ["G", "Y", "B", "R"],
    tut: [{ t: "Steel vault! Only a Bomb (5 Fuse) cracks it.", p: [0, 3, -13.6], u: (S) => S.stepT > 3.5 || S.shotsFired > 0 },
      { t: "Crates that fall together CHAIN: ×2, then ×3 Fuse. Topple the tall tower.", p: [-2.4, 4, -16.8], u: (S) => S.bestChain >= 3 },
      { t: "NEW: Bomb. Load it and crack the vault.", p: "card:R", u: (S) => S.sel === "R" || S.shotsFired > 2 }],
    build(A) { A.bunker(0, -13.6, 3); A.tower(-2.4, -16.8, "wggggg"); A.tower(2.4, -16.8, "wgg"); } },
  { name: "Powder Keg", fuse: 1, unlock: ["G", "Y", "B", "R"],
    tut: [{ t: "Powder keg! Hit it to blast crates off the cliff.", p: [0, 2.5, -16.2], u: (S) => S.kegs > 0 },
      { t: "Bunker needs Heavy. Vault needs Bomb. Farm, then finish.", p: null, u: (S) => S.stepT > 6 }],
    build(A) {
      A.bunker(-3.4, -13.2, 2); A.bunker(3.4, -13.2, 3);
      A.blk(0, 0, -16.2, "k"); for (const [x, z] of [[-1, -16.2], [1, -16.2], [-1, -17.1], [0, -17.1], [1, -17.1]]) A.tower(x, z, "g");
    } },
  { name: "Big Keep", fuse: 2, unlock: ["G", "Y", "B", "R"],
    tut: [{ t: "Fuse caps at 10. Spend it before it overflows!", p: "meter", u: (S) => S.stepT > 5 }],
    build(A) {
      for (const x of [-3, -1, 1, 3]) A.tower(x, -15.2, "wsg"); A.plank(0, 5, -15.2, 3.7);
      A.gob(-2, 5.4, -15.2, "small"); A.gob(2, 5.4, -15.2, "mid"); A.gob(0, 5.4, -15.2, "chief");
      A.bunker(-4.6, -12.6, 2); A.bunker(4.6, -12.6, 3);
      A.blk(4.6, 0, -16.6, "k"); A.tower(3.7, -16.9, "gg"); A.tower(5.4, -16.9, "gg"); A.tower(-4.6, -16.9, "wggg");
    } },
];
