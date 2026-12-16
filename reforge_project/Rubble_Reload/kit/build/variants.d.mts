// types for variants.mjs (the Studio's server imports it)
export type Variant = { id: string; name: string; tests: string; values: Record<string, unknown>; suggested: boolean };
export type VariantProblem = { key: string | null; kind: "gone" | "not-tunable" | "not-number" | "range" | "value" | "file"; message: string };
export type SpecEntryLike = { label: string; min?: number; max?: number; unit?: string; tune?: boolean; type?: string; options?: unknown[] };
export type SpecLike = Record<string, SpecEntryLike>;
export type Kind = "number" | "toggle" | "choice" | "color";
// REQ-67: settings that are not numbers
export const COLOR: RegExp;
export function optionsOf(entry: SpecEntryLike | undefined): { value: string | number; label: string }[];
export function kindOf(entry: SpecEntryLike | undefined, current: unknown): Kind;
export function sameValue(a: unknown, b: unknown): boolean;
export function holds(entry: SpecEntryLike | undefined, current: unknown): boolean;
export function valueWords(entry: SpecEntryLike | undefined, current: unknown, v: unknown): string;
export function valueProblem(entry: SpecEntryLike | undefined, current: unknown, v: unknown): { kind: "not-number" | "range" | "value"; message: string } | null;
export const VARIANT_ID: RegExp;
export function variantsDirOf(configRel?: string): string;
export function variantPath(configRel: string, id: string): string;
export function slugOf(name: string, taken?: string[]): string;
export function readVariant(projectDir: string, id: string, configRel?: string): Variant | null;
export function variantProblems(spec: SpecLike, config: Record<string, unknown>, variant: { values?: Record<string, unknown> }): VariantProblem[];
export function listVariants(projectDir: string, configRel?: string): (Variant & { problems: VariantProblem[] })[];
export function applyVariant<T extends Record<string, unknown>>(config: T, variant: { values?: Record<string, unknown> } | null): T;
export function variantText(variant: { name: string; tests?: string; suggested?: boolean; values: Record<string, unknown> }, spec: Record<string, unknown>, config: Record<string, unknown>): string;
export function fileNameOf(o: { playable: string; variant: string | null; network: string | null }): string;
export function wordsOf(key: string): string;
