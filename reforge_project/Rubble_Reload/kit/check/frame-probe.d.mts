// frame-probe.d.mts — the types of frame-probe.mjs for the Studio's TypeScript (server/workflow/cover.ts)
export type Grid = number[][][];
export function flatShare(grid: Grid): number;
export function tiled(grid: Grid): boolean;
export function sheetLike(grid: Grid): boolean;
export function sheetReason(grid: Grid): "thirds" | "cuts" | "panels" | "gutter" | null;
export function contact(objs: { name: string; min: number[]; max: number[]; ground: number | null }[], o?: { floatTol?: number; overlapShare?: number; top?: number }): { floating: { name: string; gap: number }[]; overlaps: { a: string; b: string; share: number }[] };
export const PROBE: string;
