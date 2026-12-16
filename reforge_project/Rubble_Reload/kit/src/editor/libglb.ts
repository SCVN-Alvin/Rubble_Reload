// libglb.ts — H3 (D-179): the Asset Library's GLB, as it hands one over when run from packs (inside the Playable Studio):
// no images, its materials named as in the FBX ("Vehicle"), each standing for a Unity material (its info.glb_materials).
// Each is renamed to that Unity material's name ("M_Vehicle_Yellow"), the name its entry in materials.json gets, so a
// mesh placed from the model draws with it (the editor takes a mesh's own material name when materials.json has it).
// Only the JSON chunk changes; the BIN chunk is kept byte for byte.
const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a;

export function renameGlbMaterials(glb: ArrayBuffer, names: Record<string, string>): ArrayBuffer {
  const v = new DataView(glb);
  if (glb.byteLength < 20 || v.getUint32(0, true) !== MAGIC || v.getUint32(16, true) !== JSON_CHUNK) throw new Error("not a GLB");
  const n = v.getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, n))) as { materials?: { name?: unknown }[] };
  let changed = 0;
  for (const m of j.materials ?? []) {
    const to = typeof m.name === "string" ? names[m.name] : undefined;
    if (to && to !== m.name) { m.name = to; changed++; }
  }
  if (!changed) return glb;
  const text = new TextEncoder().encode(JSON.stringify(j)), pad = (4 - (text.length % 4)) % 4;
  const json = new Uint8Array(text.length + pad); json.set(text); json.fill(0x20, text.length);
  const rest = new Uint8Array(glb, 20 + n);
  const out = new Uint8Array(20 + json.length + rest.length), o = new DataView(out.buffer);
  o.setUint32(0, MAGIC, true); o.setUint32(4, v.getUint32(4, true), true); o.setUint32(8, out.length, true);
  o.setUint32(12, json.length, true); o.setUint32(16, JSON_CHUNK, true);
  out.set(json, 20); out.set(rest, 20 + json.length);
  return out.buffer;
}

/** a GLB's material names (its JSON chunk); [] when it is not one */
export function glbMaterialNames(glb: ArrayBuffer): string[] {
  try {
    const v = new DataView(glb);
    if (v.getUint32(0, true) !== MAGIC || v.getUint32(16, true) !== JSON_CHUNK) return [];
    const j = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, v.getUint32(12, true)))) as { materials?: { name?: unknown }[] };
    return (j.materials ?? []).map((m) => String(m.name ?? ""));
  } catch { return []; }
}

// A GLB the library converted in the browser (run from its clone, an FBX with no Unity material read: three.js's
// exporter) carries its materials' pictures inside it and no Unity material to stand for them. Its own materials are
// read here, each one's base-colour picture lifted out to be imported as a texture, and the pictures stripped from the
// file: inside a model they would ship at full size (1.8 MB for one counter) where a texture ships at 256 px (D-028).
type GView = { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number; extensions?: unknown };
type GTex = { index: number };
type GMat = { name?: string; pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: GTex; metallicRoughnessTexture?: GTex }; normalTexture?: GTex; occlusionTexture?: GTex; emissiveTexture?: GTex; extensions?: Record<string, unknown> };
type GJson = {
  materials?: GMat[]; images?: { bufferView?: number; mimeType?: string; uri?: string }[]; textures?: { source?: number }[]; samplers?: unknown[];
  accessors?: { bufferView?: number; sparse?: { indices: { bufferView: number }; values: { bufferView: number } } }[];
  bufferViews?: GView[]; buffers?: { byteLength: number; uri?: string }[]; meshes?: { primitives: { extensions?: Record<string, { bufferView?: number }> }[] }[];
  extensionsUsed?: string[]; extensionsRequired?: string[];
};
const BIN_CHUNK = 0x004e4942;
const readGlb = (glb: ArrayBuffer): { j: GJson; bin: Uint8Array | null; version: number } | null => {
  const v = new DataView(glb);
  if (glb.byteLength < 20 || v.getUint32(0, true) !== MAGIC || v.getUint32(16, true) !== JSON_CHUNK) return null;
  const n = v.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, n))) as GJson;
  const at = 20 + n, bin = at + 8 <= glb.byteLength && v.getUint32(at + 4, true) === BIN_CHUNK ? new Uint8Array(glb, at + 8, v.getUint32(at, true)) : null;
  return { j, bin, version: v.getUint32(4, true) };
};
const writeGlb = (j: GJson, bin: Uint8Array | null, version: number): ArrayBuffer => {
  const text = new TextEncoder().encode(JSON.stringify(j)), jl = text.length + ((4 - (text.length % 4)) % 4);
  const bl = bin ? bin.length + ((4 - (bin.length % 4)) % 4) : 0;
  const out = new Uint8Array(12 + 8 + jl + (bin ? 8 + bl : 0)), o = new DataView(out.buffer);
  o.setUint32(0, MAGIC, true); o.setUint32(4, version, true); o.setUint32(8, out.length, true);
  o.setUint32(12, jl, true); o.setUint32(16, JSON_CHUNK, true); out.set(text, 20); out.fill(0x20, 20 + text.length, 20 + jl);
  if (bin) { o.setUint32(20 + jl, bl, true); o.setUint32(24 + jl, BIN_CHUNK, true); out.set(bin, 28 + jl); }
  return out.buffer;
};

export interface GlbOwnMaterial { name: string; color: [number, number, number]; image?: { data: ArrayBuffer; ext: string } }
/** a GLB's materials by name (once each): the base colour and, when it is inside the file, the base-colour picture */
export function glbOwnMaterials(glb: ArrayBuffer): GlbOwnMaterial[] {
  const g = readGlb(glb); if (!g) return [];
  const { j, bin } = g, out = new Map<string, GlbOwnMaterial>();
  for (const m of j.materials ?? []) {
    const name = String(m.name ?? "").trim(); if (!name || out.has(name)) continue;
    const f = m.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
    const own: GlbOwnMaterial = { name, color: [0, 1, 2].map((i) => Math.round((f[i] ?? 1) * 1e4) / 1e4) as [number, number, number] };
    const t = m.pbrMetallicRoughness?.baseColorTexture, img = t ? j.images?.[j.textures?.[t.index]?.source ?? -1] : undefined;
    const bv = img?.bufferView !== undefined ? j.bufferViews?.[img.bufferView] : undefined;
    if (bin && bv && bv.buffer === 0) {
      const ext = /jpe?g/i.test(img!.mimeType ?? "") ? ".jpg" : /webp/i.test(img!.mimeType ?? "") ? ".webp" : ".png";
      own.image = { data: bin.slice(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength).buffer as ArrayBuffer, ext };
    }
    out.set(name, own);
  }
  return [...out.values()];
}

/** the GLB without its pictures (images, textures, samplers and the materials' references to them), its BIN chunk
 * rewritten with only the bytes the accessors still read; the GLB as it is when it has none, or when its buffer
 * views are not plain enough to move (a compression extension on them, more than one buffer) */
export function stripGlbImages(glb: ArrayBuffer): ArrayBuffer {
  const g = readGlb(glb); if (!g || !g.j.images?.length || !g.bin) return glb;
  const { j, bin, version } = g;
  if ((j.buffers?.length ?? 0) !== 1 || (j.bufferViews ?? []).some((b) => b.extensions || b.buffer !== 0)) return glb;
  delete j.images; delete j.textures; delete j.samplers;
  for (const m of j.materials ?? []) {
    if (m.pbrMetallicRoughness) { delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
    delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture;
    if (m.extensions) { delete m.extensions.KHR_materials_pbrSpecularGlossiness; if (!Object.keys(m.extensions).length) delete m.extensions; }
  }
  for (const key of ["extensionsUsed", "extensionsRequired"] as const) {
    const l = j[key]?.filter((e) => !/^KHR_texture_(transform|basisu)$|^EXT_texture_webp$/.test(e));
    if (l?.length) j[key] = l; else delete j[key];
  }
  // the views still read: the accessors' (and their sparse parts'), a compressed primitive's
  const used = new Set<number>();
  for (const a of j.accessors ?? []) { if (a.bufferView !== undefined) used.add(a.bufferView); if (a.sparse) { used.add(a.sparse.indices.bufferView); used.add(a.sparse.values.bufferView); } }
  for (const m of j.meshes ?? []) for (const p of m.primitives) for (const e of Object.values(p.extensions ?? {})) if (typeof e?.bufferView === "number") used.add(e.bufferView);
  const views = j.bufferViews ?? [], remap = new Map<number, number>(), kept: GView[] = [], parts: [number, Uint8Array][] = [];
  let len = 0;
  views.forEach((b, i) => {
    if (!used.has(i)) return;
    len += (4 - (len % 4)) % 4; // each view on a 4-byte boundary, as the accessors' component types need
    parts.push([len, bin.subarray(b.byteOffset ?? 0, (b.byteOffset ?? 0) + b.byteLength)]);
    remap.set(i, kept.length); kept.push({ ...b, byteOffset: len }); len += b.byteLength;
  });
  const out = new Uint8Array(len);
  for (const [at, d] of parts) out.set(d, at);
  for (const a of j.accessors ?? []) { if (a.bufferView !== undefined) a.bufferView = remap.get(a.bufferView)!; if (a.sparse) { a.sparse.indices.bufferView = remap.get(a.sparse.indices.bufferView)!; a.sparse.values.bufferView = remap.get(a.sparse.values.bufferView)!; } }
  for (const m of j.meshes ?? []) for (const p of m.primitives) for (const e of Object.values(p.extensions ?? {})) if (typeof e?.bufferView === "number") e.bufferView = remap.get(e.bufferView)!;
  j.bufferViews = kept; j.buffers = [{ byteLength: len }];
  return writeGlb(j, out, version);
}
