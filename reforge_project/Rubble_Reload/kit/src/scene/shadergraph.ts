// Kit. A material made of nodes (Unity's Shader Graph, as a playable needs it): materials.json `graph` on a toon material, nodes wired into its Output: Color (the material's colour, its texture still over it), Emission
// (added light: a glow, a rim), Alpha, Clip (a cut-out: below 0.5 not drawn, a dissolve) and Offset (each vertex moved in
// the world: a wobble, a wave). Compiled to GLSL and put into the StandardMaterial by a small plugin (D-129: the
// StandardMaterial and kit plugins, not Babylon's NodeMaterial, which the game would carry whole). The editor's Shader
// Graph window edits the nodes and wires; NODE_KINDS is what both read.
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { Material } from "@babylonjs/core/Materials/material";
import type { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { SubMesh } from "@babylonjs/core/Meshes/subMesh";

export interface GraphNode { id: string; type: string; x: number; y: number; p?: Record<string, unknown> }
export interface GraphLink { from: string; out: string; to: string; in: string }
export interface ShaderGraph { nodes: GraphNode[]; links: GraphLink[] }

type PT = "float" | "vec2" | "vec3" | "vec4";
const DIM: Record<PT, number> = { float: 1, vec2: 2, vec3: 3, vec4: 4 };
const OF: PT[] = ["float", "float", "vec2", "vec3", "vec4"];
export type ParamKind = "float" | "color" | "vec2" | "vec3" | "texture" | "choice";
export interface NodeKind {
  type: string; label: string; group: "Input" | "Math" | "UV" | "Output";
  /** its inputs: name, type ("auto": the widest wired in), the value when nothing is wired (GLSL; "@uv" the mesh's UV) */
  ins: [string, PT | "auto", string][];
  /** its outputs: name and type ("auto": the widest of its inputs) */
  outs: [string, PT | "auto"][];
  params?: { key: string; label: string; kind: ParamKind; def: unknown; choices?: string[] }[];
  /** the fragment shader only (a texture, the view, the material's colour) */
  frag?: boolean;
  hint: string;
  /** its outputs' GLSL from its inputs' (already of the input's type) and its params */
  code(i: Record<string, string>, p: Record<string, unknown>, s: StageCtx): Record<string, string>;
}
interface StageCtx { stage: "vertex" | "fragment"; tex(name: string): string }
/** the textures one graph may sample (Tyler, 2026-12-01: two were too few). A phone gives a material 16 (WebGL 2's least;
 * the arena's materials use 1–3: the texture, a shadow map, a skin's bones), so eight leave room for the material's own
 * maps and four lights' shadows; Unity's Shader Graph runs out near 16 samplers too */
export const GRAPH_MAX_TEXTURES = 8;
const f = (v: unknown, d = 0) => { const n = Number(v); return (Number.isFinite(n) ? n : d).toFixed(4); };
const v3 = (v: unknown, d = [1, 1, 1]) => { const a = Array.isArray(v) ? v : d; return `vec3(${f(a[0], d[0])}, ${f(a[1], d[1])}, ${f(a[2], d[2])})`; };
const v2 = (v: unknown, d = [0, 0]) => { const a = Array.isArray(v) ? v : d; return `vec2(${f(a[0], d[0])}, ${f(a[1], d[1])})`; };

export const NODE_KINDS: NodeKind[] = [
  // ---- inputs
  { type: "Color", label: "Color", group: "Input", ins: [], outs: [["rgb", "vec3"]], params: [{ key: "c", label: "Color", kind: "color", def: [1, 0.6, 0.2] }], hint: "a colour", code: (_i, p) => ({ rgb: v3(p.c, [1, 0.6, 0.2]) }) },
  { type: "Float", label: "Float", group: "Input", ins: [], outs: [["x", "float"]], params: [{ key: "v", label: "Value", kind: "float", def: 1 }], hint: "a number", code: (_i, p) => ({ x: f(p.v, 1) }) },
  { type: "Vector3", label: "Vector 3", group: "Input", ins: [], outs: [["v", "vec3"]], params: [{ key: "v", label: "X Y Z", kind: "vec3", def: [0, 1, 0] }], hint: "three numbers (a direction, an offset)", code: (_i, p) => ({ v: v3(p.v, [0, 1, 0]) }) },
  { type: "Time", label: "Time", group: "Input", ins: [], outs: [["t", "float"], ["sin", "float"], ["cos", "float"]], params: [{ key: "speed", label: "Speed", kind: "float", def: 1 }], hint: "seconds since the start (× Speed), and its sine and cosine (−1 … 1)", code: (_i, p) => { const t = `(pkgTime * ${f(p.speed, 1)})`; return { t, sin: `sin(${t})`, cos: `cos(${t})` }; } },
  { type: "UV", label: "UV", group: "UV", ins: [], outs: [["uv", "vec2"]], hint: "the mesh's texture coordinates (0 … 1 across a texture)", code: (_i, _p, s) => ({ uv: s.stage === "vertex" ? "pkgUVv" : "pkgUV" }) },
  { type: "Tiling", label: "Tiling And Offset", group: "UV", ins: [["uv", "vec2", "@uv"]], outs: [["uv", "vec2"]], params: [{ key: "tile", label: "Tiling", kind: "vec2", def: [1, 1] }, { key: "offset", label: "Offset", kind: "vec2", def: [0, 0] }, { key: "speed", label: "Scroll / s", kind: "vec2", def: [0, 0] }], hint: "UV × Tiling + Offset, scrolling at Scroll per second (a flowing texture)", code: (i, p) => ({ uv: `(${i.uv} * ${v2(p.tile, [1, 1])} + ${v2(p.offset)} + ${v2(p.speed)} * pkgTime)` }) },
  { type: "Position", label: "Position (world)", group: "Input", ins: [], outs: [["xyz", "vec3"], ["y", "float"]], hint: "where the point is in the world (and its height)", code: (_i, _p, s) => { const w = s.stage === "vertex" ? "worldPos.xyz" : "vPositionW"; return { xyz: w, y: `${w}.y` }; } },
  { type: "Normal", label: "Normal (world)", group: "Input", ins: [], outs: [["n", "vec3"]], hint: "the way the surface faces", code: (_i, _p, s) => ({ n: s.stage === "vertex" ? "pkgNormalV" : "normalW" }) },
  { type: "Fresnel", label: "Fresnel (rim)", group: "Input", ins: [], outs: [["x", "float"]], frag: true, params: [{ key: "power", label: "Power", kind: "float", def: 3 }], hint: "0 facing the camera … 1 at the edges (a rim light, a shield)", code: (_i, p) => ({ x: `pow(1. - clamp(dot(normalW, viewDirectionW), 0., 1.), ${f(p.power, 3)})` }) },
  { type: "MaterialColor", label: "Material Color", group: "Input", ins: [], outs: [["rgb", "vec3"]], frag: true, hint: "the material's own colour (its Color field)", code: () => ({ rgb: "vDiffuseColor.rgb" }) },
  { type: "Texture", label: "Sample Texture", group: "Input", ins: [["uv", "vec2", "@uv"]], outs: [["rgb", "vec3"], ["a", "float"], ["r", "float"]], frag: true, params: [{ key: "tex", label: "Texture", kind: "texture", def: "" }], hint: `a texture of the project at a UV (up to ${GRAPH_MAX_TEXTURES} per material)`, code: (i, p, s) => { const t = s.tex(String(p.tex ?? "")); const c = `texture2D(${t}, ${i.uv})`; return { rgb: `${c}.rgb`, a: `${c}.a`, r: `${c}.r` }; } },
  { type: "Noise", label: "Noise", group: "Input", ins: [["p", "vec3", "@pos"]], outs: [["x", "float"]], params: [{ key: "scale", label: "Scale", kind: "float", def: 2 }], hint: "a smooth random value 0 … 1 at a point (a dissolve, clouds, a wobble); its point: the world position unless wired", code: (i, p) => ({ x: `pkgNoise(${i.p} * ${f(p.scale, 2)})` }) },
  // ---- math (widest type of what is wired in)
  ...([["Add", "+", "a + b"], ["Subtract", "−", "a − b"], ["Multiply", "×", "a × b (a colour by a number, two colours)"], ["Divide", "÷", "a ÷ b"]] as const).map(([type, op, hint]): NodeKind => ({ type, label: type, group: "Math", ins: [["a", "auto", "0."], ["b", "auto", type === "Multiply" || type === "Divide" ? "1." : "0."]], outs: [["out", "auto"]], hint, code: (i) => ({ out: `(${i.a} ${op === "−" ? "-" : op === "×" ? "*" : op === "÷" ? "/" : "+"} ${i.b})` }) })),
  { type: "Lerp", label: "Lerp", group: "Math", ins: [["a", "auto", "0."], ["b", "auto", "1."], ["t", "float", "0.5"]], outs: [["out", "auto"]], hint: "from a (t 0) to b (t 1)", code: (i) => ({ out: `mix(${i.a}, ${i.b}, ${i.t})` }) },
  { type: "OneMinus", label: "One Minus", group: "Math", ins: [["x", "auto", "0."]], outs: [["out", "auto"]], hint: "1 − x", code: (i) => ({ out: `(1. - ${i.x})` }) },
  { type: "Power", label: "Power", group: "Math", ins: [["x", "auto", "0."], ["p", "float", "2."]], outs: [["out", "auto"]], hint: "x to the power p", code: (i) => ({ out: `pow(max(${i.x}, 0.), ${i.p} + 0. * ${i.x})` }) },
  { type: "Sine", label: "Sine", group: "Math", ins: [["x", "auto", "0."]], outs: [["out", "auto"]], hint: "sin x (−1 … 1)", code: (i) => ({ out: `sin(${i.x})` }) },
  { type: "Absolute", label: "Absolute", group: "Math", ins: [["x", "auto", "0."]], outs: [["out", "auto"]], hint: "|x|", code: (i) => ({ out: `abs(${i.x})` }) },
  { type: "Fraction", label: "Fraction", group: "Math", ins: [["x", "auto", "0."]], outs: [["out", "auto"]], hint: "x's part after the point (a repeating ramp)", code: (i) => ({ out: `fract(${i.x})` }) },
  { type: "Saturate", label: "Saturate", group: "Math", ins: [["x", "auto", "0."]], outs: [["out", "auto"]], hint: "x kept within 0 … 1", code: (i) => ({ out: `clamp(${i.x}, 0., 1.)` }) },
  { type: "Step", label: "Step", group: "Math", ins: [["edge", "auto", "0.5"], ["x", "auto", "0."]], outs: [["out", "auto"]], hint: "0 below edge, 1 from it", code: (i) => ({ out: `step(${i.edge}, ${i.x})` }) },
  { type: "Smoothstep", label: "Smoothstep", group: "Math", ins: [["e0", "float", "0."], ["e1", "float", "1."], ["x", "auto", "0."]], outs: [["out", "auto"]], hint: "0 at e0 … 1 at e1, eased", code: (i) => ({ out: `smoothstep(${i.e0}, ${i.e1}, ${i.x})` }) },
  { type: "Min", label: "Minimum", group: "Math", ins: [["a", "auto", "0."], ["b", "auto", "0."]], outs: [["out", "auto"]], hint: "the smaller", code: (i) => ({ out: `min(${i.a}, ${i.b})` }) },
  { type: "Max", label: "Maximum", group: "Math", ins: [["a", "auto", "0."], ["b", "auto", "0."]], outs: [["out", "auto"]], hint: "the larger", code: (i) => ({ out: `max(${i.a}, ${i.b})` }) },
  { type: "Split", label: "Split", group: "Math", ins: [["v", "vec4", "vec4(0.)"]], outs: [["x", "float"], ["y", "float"], ["z", "float"], ["w", "float"]], hint: "a vector's parts (R G B A)", code: (i) => ({ x: `${i.v}.x`, y: `${i.v}.y`, z: `${i.v}.z`, w: `${i.v}.w` }) },
  { type: "Combine", label: "Combine", group: "Math", ins: [["x", "float", "0."], ["y", "float", "0."], ["z", "float", "0."]], outs: [["v", "vec3"]], hint: "three numbers as a vector (a colour)", code: (i) => ({ v: `vec3(${i.x}, ${i.y}, ${i.z})` }) },
  // ---- the output
  { type: "Output", label: "Output", group: "Output", ins: [["color", "vec3", ""], ["emission", "vec3", ""], ["alpha", "float", ""], ["clip", "float", ""], ["offset", "vec3", ""]], outs: [], hint: "Color: the material's colour (its texture over it); Emission: light added; Alpha: its see-through (the material set to blend); Clip: not drawn below 0.5; Offset: each vertex moved (world units)", code: () => ({}) },
];
export const kindOf = (t: string) => NODE_KINDS.find((k) => k.type === t) ?? null;
export const OUTPUT_PORTS = ["color", "emission", "alpha", "clip", "offset"] as const;

function conv(e: string, from: PT, to: PT): string {
  if (from === to) return e;
  const a = DIM[from], b = DIM[to];
  if (a === 1) return `${to}(${e})`;
  if (b === 1) return `(${e}).x`;
  if (b < a) return `(${e}).${"xyzw".slice(0, b)}`;
  return `${to}(${e}${", 0.".repeat(b - a - (to === "vec4" && b - a >= 1 ? 1 : 0))}${to === "vec4" ? ", 1." : ""})`;
}

export interface Compiled { vertex: string; fragment: string; textures: string[]; ports: Set<string>; errors: string[]; hash: number }
/** the graph as GLSL: the fragment part (its Color, Alpha, Clip; `pkgEmission` for later), the vertex part (its Offset) */
export function compileGraph(g: ShaderGraph | null | undefined): Compiled {
  const errors: string[] = [], textures: string[] = [], ports = new Set<string>();
  if (!g || !Array.isArray(g.nodes)) return { vertex: "", fragment: "", textures, ports, errors, hash: 0 };
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const out = g.nodes.find((n) => n.type === "Output");
  const stage = (st: "vertex" | "fragment", wanted: string[]) => {
    const lines: string[] = [], done = new Map<string, Record<string, { e: string; t: PT }>>(), busy = new Set<string>();
    const ctx: StageCtx = { stage: st, tex: (name) => { let k = textures.indexOf(name); if (k < 0) { if (textures.length >= GRAPH_MAX_TEXTURES) { errors.push(`more than ${GRAPH_MAX_TEXTURES} textures: ${name} left out`); return "pkgTex0"; } textures.push(name); k = textures.length - 1; } return `pkgTex${k}`; } };
    const input = (n: GraphNode, name: string, t: PT | "auto", def: string): { e: string; t: PT } | null => {
      const l = g.links.find((x) => x.to === n.id && x.in === name);
      if (l) { const src = visit(l.from); const o = src?.[l.out]; if (o) return o; }
      if (!def) return null;
      if (def === "@uv") return { e: st === "vertex" ? "pkgUVv" : "pkgUV", t: "vec2" };
      if (def === "@pos") return { e: st === "vertex" ? "worldPos.xyz" : "vPositionW", t: "vec3" };
      return { e: def, t: t === "auto" ? "float" : t };
    };
    const visit = (id: string): Record<string, { e: string; t: PT }> | null => {
      if (done.has(id)) return done.get(id)!;
      const n = byId.get(id), k = n ? kindOf(n.type) : null;
      if (!n || !k) { errors.push(`a wire from a missing node (${id})`); return null; }
      if (busy.has(id)) { errors.push(`a loop through ${k.label}`); return null; }
      if (k.frag && st === "vertex") { errors.push(`${k.label} works in the colour only, not in Offset`); return null; }
      busy.add(id);
      const got: Record<string, { e: string; t: PT }> = {};
      for (const [name, t, def] of k.ins) { const v = input(n, name, t, def); if (v) got[name] = v; }
      // "auto": the widest type wired in
      const wide = OF[Math.max(1, ...k.ins.filter(([, t]) => t === "auto").map(([name]) => DIM[got[name]?.t ?? "float"]))];
      const ins: Record<string, string> = {};
      for (const [name, t] of k.ins) if (got[name]) ins[name] = conv(got[name].e, got[name].t, t === "auto" ? wide : t);
      const code = k.code(ins, { ...Object.fromEntries((k.params ?? []).map((q) => [q.key, q.def])), ...(n.p ?? {}) }, ctx);
      const res: Record<string, { e: string; t: PT }> = {};
      for (const [name, t] of k.outs) {
        const tt = t === "auto" ? wide : t, v = `pkg_${id.replace(/\W/g, "")}_${name}`;
        if (code[name] === undefined) continue;
        lines.push(`${tt} ${v} = ${code[name]};`); res[name] = { e: v, t: tt };
      }
      busy.delete(id); done.set(id, res); return res;
    };
    const res: Record<string, string> = {};
    if (out) for (const port of wanted) {
      const [, t] = kindOf("Output")!.ins.find(([n]) => n === port)!;
      const v = input(out, port, t, ""); if (v) { res[port] = conv(v.e, v.t, t as PT); ports.add(port); }
    }
    return { lines, res };
  };
  const fr = stage("fragment", ["color", "emission", "alpha", "clip"]), vx = stage("vertex", ["offset"]);
  const fragment = [
    ...fr.lines,
    fr.res.color ? `diffuseColor = ${fr.res.color};` : "",
    fr.res.alpha ? `alpha *= ${fr.res.alpha};` : "",
    fr.res.clip ? `if (${fr.res.clip} < 0.5) discard;` : "",
    `vec3 pkgEmission = ${fr.res.emission ?? "vec3(0.)"};`,
  ].filter(Boolean).join("\n");
  const vertex = vx.res.offset ? [...vx.lines, `worldPos.xyz += ${vx.res.offset};`].join("\n") : "";
  let hash = 7; for (const ch of fragment + "|" + vertex) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return { vertex, fragment, textures, ports, errors, hash: Math.abs(hash) % 1000000007 || 1 };
}

const NOISE_GLSL = `
float pkgHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float pkgNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(pkgHash(i), pkgHash(i + vec3(1, 0, 0)), f.x), mix(pkgHash(i + vec3(0, 1, 0)), pkgHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(pkgHash(i + vec3(0, 0, 1)), pkgHash(i + vec3(1, 0, 1)), f.x), mix(pkgHash(i + vec3(0, 1, 1)), pkgHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

/** the time every graph reads (Time), advanced by the Materials' update */
export const graphClock = { time: 0 };

/** the graph being made into a plugin (Babylon asks the plugin's code inside its base constructor, before its own fields) */
let making: Compiled | null = null;
export class GraphPlugin extends MaterialPluginBase {
  private compiled: Compiled | null = null;
  get c(): Compiled { return this.compiled ?? making!; }
  constructor(material: Material, graph: ShaderGraph, private textureOf: (name: string) => BaseTexture | null) {
    making = compileGraph(graph);
    // after the toon plugin (200): its ambient reads the colour the graph sets; before the grid (300)
    super(material, "ShaderGraph", 250, { PKGRAPH: false, PKGRAPH_ID: 0, PKGRAPH_VERTEX: false, PKGRAPH_TEX: 0 });
    this.compiled = making; making = null;
    this._enable(true);
  }
  override getClassName() { return "GraphPlugin"; }
  // the mesh's UVs asked for when the graph reads them (a Texture, UV, Tiling): the StandardMaterial passes them only for its
  // own textures, so a material with no texture of its own read every pixel at UV (0, 0), one texel across the whole face
  // (2026-12-01: a graph of four textures drew a black cube, the corner of each picture being clear)
  override prepareDefinesBeforeAttributes(defines: MaterialDefines) { if (/pkgUV/.test(this.c.fragment + this.c.vertex)) (defines as unknown as { _needUVs: boolean })._needUVs = true; }
  override prepareDefines(defines: MaterialDefines) {
    defines.PKGRAPH = true; defines.PKGRAPH_ID = this.c.hash; defines.PKGRAPH_VERTEX = !!this.c.vertex; defines.PKGRAPH_TEX = this.c.textures.length;
  }
  override getSamplers(samplers: string[]) { for (let k = 0; k < GRAPH_MAX_TEXTURES; k++) samplers.push(`pkgTex${k}`); }
  override getActiveTextures(list: BaseTexture[]) { for (const t of this.c.textures) { const x = this.textureOf(t); if (x) list.push(x); } }
  override getUniforms() {
    return {
      ubo: [{ name: "pkgTime", size: 1, type: "float" }],
      vertex: "#ifdef PKGRAPH\nuniform float pkgTime;\n#endif",
      fragment: "#ifdef PKGRAPH\nuniform float pkgTime;\n#endif\n" + Array.from({ length: GRAPH_MAX_TEXTURES }, (_, k) => `#if PKGRAPH_TEX > ${k}\nuniform sampler2D pkgTex${k};\n#endif`).join("\n"),
    };
  }
  override bindForSubMesh(ubo: UniformBuffer, _scene: Scene, _engine: AbstractEngine, subMesh: SubMesh) {
    ubo.updateFloat("pkgTime", graphClock.time);
    const eff = subMesh.effect; if (!eff) return;
    this.c.textures.forEach((t, k) => { const x = this.textureOf(t); if (x) eff.setTexture(`pkgTex${k}`, x); });
  }
  override getCustomCode(shaderType: string): Record<string, string> | null {
    if (shaderType === "vertex") return {
      CUSTOM_VERTEX_DEFINITIONS: `#ifdef PKGRAPH\nvarying vec2 pkgUV;\n${NOISE_GLSL}\n#endif`,
      CUSTOM_VERTEX_MAIN_BEGIN: `#ifdef PKGRAPH\n#ifdef UV1\nvec2 pkgUVv = uv;\n#else\nvec2 pkgUVv = vec2(0.);\n#endif\n#endif`,
      CUSTOM_VERTEX_UPDATE_WORLDPOS: `#ifdef PKGRAPH_VERTEX\n{\n#ifdef NORMAL\nvec3 pkgNormalV = vNormalW;\n#else\nvec3 pkgNormalV = vec3(0., 1., 0.);\n#endif\n${this.c.vertex}\n}\n#endif`,
      CUSTOM_VERTEX_MAIN_END: `#ifdef PKGRAPH\npkgUV = pkgUVv;\n#endif`,
    };
    if (shaderType !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef PKGRAPH\nvarying vec2 pkgUV;\n${NOISE_GLSL}\n#endif`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `#ifdef PKGRAPH\n${this.c.fragment}\n#endif`,
      CUSTOM_FRAGMENT_BEFORE_FOG: `#ifdef PKGRAPH\ncolor.rgb += pkgEmission;\n#endif`,
    };
  }
}

/** a new graph: an Output with the material's colour wired into Color */
export function starterGraph(): ShaderGraph {
  return { nodes: [{ id: "mc", type: "MaterialColor", x: 40, y: 60 }, { id: "out", type: "Output", x: 360, y: 40 }], links: [{ from: "mc", out: "rgb", to: "out", in: "color" }] };
}
