// prefabs.d.mts — the types of prefabs.mjs for the Studio's TypeScript (server/workflow/evidence.ts)
export type LayoutLike = { nodes?: Record<string, unknown>[]; prefabs?: Record<string, Record<string, unknown>[]>; prefabVariants?: Record<string, { base: string; overrides?: Record<string, Record<string, unknown>> }> };
export type PlacedLike = { path: string; parent?: string | null; mesh?: string; rig?: unknown; skinned?: unknown; pos?: number[]; rot?: number[]; scl?: number[]; active?: boolean; [k: string]: unknown };
export function resolvePrefab(layout: LayoutLike, id: string, seen?: Set<string>): { list: Record<string, unknown>[]; ov: Record<string, Record<string, unknown>>; base: string } | null;
export function expandPrefabs(layout: LayoutLike): PlacedLike[];
