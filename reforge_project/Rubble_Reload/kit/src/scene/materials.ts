// Kit (lifted from v2's world/materials.ts). Babylon materials from a project's materials.json (the original materials'
// colours, textures and ramp values): the TCP2 toon ones are StandardMaterial + the ToonPlugin; Unity's Standard-shader
// ones (ground, road, stones, trucks, gold, crystals) are Babylon's PBRMaterial lit by an environment Babylon built from
// Unity's sky (D-036). v2's custom river and bubble shaders stay in v2 (001-only); a def with an unknown kind renders
// as an invisible placeholder.
import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { ToonPlugin } from "./toon";
import { MineralPlugin } from "./mineral";
import { WindPlugin, wind, tessellateWindMeshes, type WindDef } from "./wind";
import { GridPlugin, type GridDef } from "./grid";
import { GraphPlugin, graphClock, type ShaderGraph } from "./shadergraph";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";
import "@babylonjs/core/Materials/Textures/Loaders/envTextureLoader";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { ColorCurves } from "@babylonjs/core/Materials/colorCurves";

export interface MaterialDef {
  kind: "toon" | "toon-outline" | "standard" | "crystal" | "river" | "water" | "sprite" | "sprite-mask" | "particle";
  shader: string;
  color?: number[];
  tex?: string | null;
  st?: number[];
  /** alpha test: the texture's alpha below this is not drawn (a plant's cut-out sprite; pizza-ready-popcorn M2) */
  cutoff?: number;
  /** it sways in the wind (wind.ts: a toon or sprite material; the plant's height, its root, the still share, its amount) */
  wind?: WindDef;
  /** a world grid drawn on it (grid.ts: a toon material; lines every `size` units, their width, shade, major) */
  grid?: GridDef;
  /** made of nodes (shadergraph.ts: Unity's Shader Graph; a toon or standard material): its Color, Emission, Alpha, Clip
   * and vertex Offset from the editor's Shader Graph window */
  graph?: ShaderGraph;
  shadowColor?: number[];
  highlightColor?: number[];
  ramp?: { threshold: number; smoothing: number };
  specular?: { color?: number[]; size: number; smoothness: number; roughness: number; stylized: boolean };
  emissive?: number[];
  emissiveTex?: string | null;
  noiseTex?: string | null;
  bump?: { tex: string; scale: number } | string;
  /** TCP2's outline; `outer`: only the object's outer edge (no line where the outline shows over the object itself);
   * `screen`: drawn in screen space instead (screenoutline.ts: an even line all round, the silhouette only) */
  outline?: { width: number; color?: number[]; outer?: boolean; screen?: boolean;
    /** a screen outline's parts drawn with no line, by their texture coordinates [u0, v0, u1, v1] (the mesh's own UV, as the
     * glb has it): thin strands that a line would thicken, a pet's whiskers (found 2026-12-11) */
    skipUv?: number[] };
  glossiness?: number;
  metallic?: number;
  /** a toon material's share of the nearest Reflection Probe's picture added to it (0 … 1; TCP2's Reflection Probes) */
  reflection?: number;
  alpha?: number;
  speed?: number;
  flow?: number[];
  glowTint?: number[];
  glowStrength?: number;
  tintBase?: number[];
  tintNoise?: number[];
  noiseSpeed?: number;
  rockTint?: number[];
  noiseSt?: number[];
  distort?: number;
  normalStrength?: number;
  normalSpeed?: number[];
  normals?: string[];
  spec?: { power: number; intensity: number };
  fresnel?: number;
  zwrite?: boolean;
  edgeColor?: number[];
  blend?: string;
  /** Render Face (TCP2's on a toon material, the Standard shader's Cull on a standard one): which side is drawn; absent =
   * front (the default culling) */
  face?: "back" | "both";
  queue?: number;
  /** PBR only: this material's own image processing (exposure, colour-curve saturation) and environment intensity,
   * measured against Unity frames (v2's stones, Q-M5-5); without it the scene-wide PBR exposure applies */
  grade?: { exposure: number; saturation?: number; environment?: number };
  /** a toon material's tone (ToonPlugin.tone): a group's name ("ground", "decor", "interactive"…), whose look in
   * layout.render.toon.tones (saturation, lift) applies to every material of the group; or this material's own
   * [saturation, lift] (as a project's agent first wrote it, pizza-ready-popcorn M2) */
  tone?: string | number[];
  /** crystal only: the ORM mask and crystal textures (v2: T_Mineral_2_ORM, T_Mineral_2_Crystal) */
  ormTex?: string;
  crystalTex?: string;
}

export type TextureUrls = Record<string, string>;
/** a tone group's look (layout.render.toon.tones[group]): saturation change (−1 … 1, 0 as it is) and lift toward white (0 … 1) */
export interface ToneLook { saturation?: number; lift?: number }

const c3 = (v?: number[] | null, d = 1) => (v ? new Color3(v[0], v[1], v[2]) : new Color3(d, d, d));

export class Materials {
  readonly byName = new Map<string, Material>();
  readonly toons: ToonPlugin[] = [];
  /** the sun's colour (_LightColor0), applied to materials as they are created */
  private lightColor = new Color3(1, 1, 1);
  readonly minerals: MineralPlugin[] = [];
  /** the tone groups' looks (layout.render.toon.tones): setTones() */
  private tones: Record<string, ToneLook> = {};
  private textures = new Map<string, Texture>();
  readonly animated: { mat: StandardMaterial; tex: Texture; du: number; dv: number }[] = [];

  /** the PBR materials' own image processing (Q-M5-5): an exposure measured against Unity's frames lifts the
   * physically based (linear) result toward the Gamma-space look the art was authored for; the toon materials keep
   * the scene's */
  private pbrImage = new ImageProcessingConfiguration();

  /** `pbrExposure`: MEASURED in v2, not derived (Q-M5-5): the PBR exposure that best matched Unity's frames (2.1) */
  constructor(private scene: Scene, private defs: Record<string, MaterialDef>, private urls: TextureUrls, envUrl?: string, pbrExposure = 2.1) {
    this.pbrImage.exposure = pbrExposure;
    // Unity's sky, prefiltered and turned into harmonics by Babylon's own tools (tools/unity-ref/make-env): the PBR
    // materials' ambient and reflections
    if (envUrl) scene.environmentTexture = CubeTexture.CreateFromPrefilteredData(envUrl, scene, ".env");
  }

  /** the tone groups' looks (layout.render.toon.tones): applied to the toon materials made so far and to those made later */
  setTones(tones: Record<string, ToneLook> | null | undefined) {
    this.tones = tones ?? {};
    for (const t of this.toons) this.toneOf(t);
  }
  private toneOf(t: ToonPlugin) {
    if (!t.toneGroup) return; // no group: none, or the material's own numbers (set in get())
    const l = this.tones[t.toneGroup];
    t.tone[0] = l?.saturation ?? 0; t.tone[1] = l?.lift ?? 0;
  }

  /** glb meshes use glTF UV convention (origin top-left): load with invertY = false */
  /** whether the project has an image of this name (assets/textures) */
  hasTexture(name: string) { return !!this.urls[name] || !!this.renderTexture(name); }
  /** a project's Render Texture by name (scene/rendertex.ts): a material naming one shows what its camera sees */
  renderTexture: (name: string) => Texture | null = () => null;
  texture(name: string, forMesh = true): Texture | null {
    const rt = this.renderTexture(name); if (rt) return rt;
    const url = this.urls[name];
    if (!url) { console.warn("[materials] missing texture", name); return null; }
    const key = name + (forMesh ? ":m" : ":s");
    let t = this.textures.get(key);
    if (!t) {
      t = new Texture(url, this.scene, false, !forMesh, Texture.TRILINEAR_SAMPLINGMODE);
      t.name = name;
      this.textures.set(key, t);
    }
    return t;
  }

  /** how much a material reflects a Reflection Probe (scene/reflprobe.ts): a physically based one fully (Unity's Standard
   * shader), a toon one by its Reflections (TCP2's Reflection Probes), the others not */
  /** a toon material (the baked lightmaps are on these only, scene/lightmap.ts) */
  isToon(name: string): boolean { const k = this.defs[name]?.kind; return k === "toon" || k === "toon-outline"; }
  reflects(name: string): number { const d = this.defs[name]; if (!d) return 0; if (d.kind === "standard" || d.kind === "crystal") return 1; return d.kind === "toon" || d.kind === "toon-outline" ? Math.max(0, Math.min(1, d.reflection ?? 0)) : 0; }
  /** the custom water shaders (River_BuiltIn_Simple, Bubble) never sample shadows: their meshes do not receive them */
  receivesShadows(name: string) { const k = this.defs[name]?.kind; return k !== "river" && k !== "water"; }

  /** a transparent material's Unity render queue, for the meshes' alphaIndex (Babylon then draws them in Unity's order:
   * 008's yard floor at 2010 before its decals at 3000, whatever their distance); undefined for opaque ones */
  alphaOrder(name: string): number | undefined { const d = this.defs[name]; return d?.blend === "alpha" || d?.blend === "fade" ? d.queue : undefined; }

  /** the TCP2 outline pass of a "(Outline)" material, if any */
  outline(name: string) { const d = this.defs[name]; return d?.kind === "toon-outline" ? d.outline ?? null : null; }
  /** the screen-space outline's look (screenoutline.ts): the first material that asks for one; null when none does. One line
   * colour and width for the whole screen (the pass sees the mark, not which material made it) */
  screenOutline(): { width: number; color: number[] } | null {
    for (const d of Object.values(this.defs)) if (d.kind === "toon-outline" && d.outline?.screen && d.blend !== "alpha" && d.blend !== "fade") return { width: d.outline.width, color: d.outline.color ?? [0, 0, 0] };
    return null;
  }

  get(name: string): Material {
    const known = this.byName.get(name);
    if (known) { if (this.defs[name]?.wind) this.windMeshes(); return known; }
    const d = this.defs[name];
    if (d && (d.kind === "standard" || d.kind === "crystal")) { const p = this.pbr(name, d); this.byName.set(name, p); return p; }
    const m = new StandardMaterial(name, this.scene);
    m.specularColor = Color3.Black();
    m.ambientColor = Color3.White();
    if (!d) { console.warn("[materials] unknown material", name); m.diffuseColor = new Color3(1, 0, 1); this.byName.set(name, m); return m; }
    switch (d.kind) {
      case "toon":
      case "toon-outline": {
        m.diffuseColor = c3(d.color);
        if (d.tex) { const t = this.mapped(d.tex, d.st); if (t) m.diffuseTexture = t; }
        if (d.cutoff !== undefined && m.diffuseTexture) { m.diffuseTexture.hasAlpha = true; m.useAlphaFromDiffuseTexture = true; m.transparencyMode = Material.MATERIAL_ALPHATEST; m.alphaCutOff = d.cutoff; }
        // TCP2 transparent materials (premultiplied One/OneMinusSrcAlpha = alpha blending, no depth write; material-blend.py):
        // the river's tint plane (alpha 0.14), the shore glow strip and the chain-link fence (their texture alpha too).
        // Rendering Mode: "alpha" is TCP2's Transparent (the specular stays visible over the alpha), "fade" its Fade (all of
        // it fades with the alpha); absent = Opaque
        if (d.blend === "alpha" || d.blend === "fade") {
          m.useSpecularOverAlpha = d.blend === "alpha";
          m.transparencyMode = Material.MATERIAL_ALPHABLEND;
          m.alpha = d.alpha ?? 1;
          if (m.diffuseTexture) { m.diffuseTexture.hasAlpha = true; m.useAlphaFromDiffuseTexture = true; }
          m.disableDepthWrite = !d.zwrite;
        }
        // Render Face: Back culls the front faces instead; Both draws the two sides, lit from the side seen
        if (d.face === "back") m.cullBackFaces = false;
        else if (d.face === "both") { m.backFaceCulling = false; m.twoSidedLighting = true; }
        if (d.emissive) m.emissiveColor = c3(d.emissive);
        if (d.bump && typeof d.bump === "object") { const t = this.bumped(d.bump.tex, d.bump.scale); if (t) m.bumpTexture = t; }
        m.invertNormalMapX = true; // see the Standard case
        const toon = new ToonPlugin(m);
        toon.lightColor.copyFrom(this.lightColor);
        toon.shadowColor = c3(d.shadowColor, 0.3);
        toon.highlightColor = c3(d.highlightColor);
        toon.threshold = d.ramp?.threshold ?? 0.75;
        toon.smoothing = d.ramp?.smoothing ?? 0.4;
        if (d.specular) {
          m.specularColor = c3(d.specular.color); m.specularPower = 1;
          toon.specMode = d.specular.stylized ? 1 : 2; toon.specSize = d.specular.size; toon.specSmoothness = d.specular.smoothness; toon.specRoughness = d.specular.roughness;
        }
        // a screen-space outline: the pixels carry its mark (an opaque material only: a blended one writes its own alpha)
        if (d.kind === "toon-outline" && d.outline?.screen && d.blend !== "alpha" && d.blend !== "fade") {
          toon.outlineMark = true;
          const k = d.outline.skipUv; if (Array.isArray(k) && k.length === 4 && k.every((x) => typeof x === "number")) toon.skipUv = [k[0], k[1], k[2], k[3]];
        }
        // (an opaque one without: it may carry an outlined object's mark, as a pet's eyes do: toon.ts partOfOutlined)
        else if (d.blend !== "alpha" && d.blend !== "fade" && d.cutoff === undefined) toon.markable = true;
        if (Array.isArray(d.tone)) { toon.tone[0] = d.tone[0] ?? 0; toon.tone[1] = d.tone[1] ?? 0; }
        else { toon.toneGroup = d.tone || null; this.toneOf(toon); }
        this.toons.push(toon);
        break;
      }
      case "sprite": {
        // an unlit sprite: its colour tints the texture (the emissive colour, lights off); with a `cutoff`, alpha-tested
        m.disableLighting = true;
        m.emissiveColor = d.color ? c3(d.color) : Color3.White();
        m.backFaceCulling = false;
        if (d.tex) {
          const t = this.mapped(d.tex, d.st);
          if (t) { m.diffuseTexture = t; if (d.cutoff !== undefined) { t.hasAlpha = true; m.useAlphaFromDiffuseTexture = true; m.transparencyMode = Material.MATERIAL_ALPHATEST; m.alphaCutOff = d.cutoff; } }
        }
        break;
      }
      default: {
        // particles / masks are not world materials in this build
        m.disableLighting = true;
        m.emissiveColor = c3(d.color);
        m.alpha = 0;
      }
    }
    // Unity tints ambient by the albedo; StandardMaterial adds scene.ambientColor × ambientColor untinted, which
    // washed untextured colours toward the bluish sky (gold ore read cream, blue ingots lavender)
    // the toon plugin adds Unity's ambient probe × albedo itself; StandardMaterial's flat ambient stays off
    if (d.kind === "toon" || d.kind === "toon-outline") m.ambientColor = Color3.Black();
    // a plant that sways (wind.ts)
    if (d.wind && (d.kind === "toon" || d.kind === "toon-outline" || d.kind === "sprite")) { new WindPlugin(m, d.wind); this.windMeshes(); }
    // a world grid (grid.ts: a gray-box floor; a toon material: a standard one is Babylon's PBR, built before this)
    if (d.grid && (d.kind === "toon" || d.kind === "toon-outline")) new GridPlugin(m, d.grid);
    // made of nodes (shadergraph.ts); its Alpha wired: blended
    // (a toon material: a standard one is Babylon's PBRMaterial, whose shader the graph's code does not fit)
    if (d.graph?.nodes?.length && (d.kind === "toon" || d.kind === "toon-outline") && m instanceof StandardMaterial) {
      const gp = new GraphPlugin(m, d.graph, (n) => this.texture(n));
      if (gp.c.errors.length) console.warn(`[materials] ${name}: its graph: ${gp.c.errors.join("; ")}`);
      if (gp.c.ports.has("alpha")) { m.transparencyMode = Material.MATERIAL_ALPHABLEND; }
    }
    this.byName.set(name, m);
    return m;
  }

  /**
   * Unity's Standard shader values on Babylon's PBRMaterial (metallic/roughness): _Color (Gamma) → albedoColor (linear),
   * _Glossiness → roughness = 1 − smoothness, _Metallic, _BumpScale; the crystals add their ORM masks and the
   * MineralNode look (mineral.ts). Lighting, environment, Fresnel and shadows are Babylon's.
   */
  private pbr(name: string, d: MaterialDef): PBRMaterial {
    const p = new PBRMaterial(name, this.scene);
    p.imageProcessingConfiguration = this.pbrImage;
    const grade = d.grade;
    if (grade) {
      const ip = new ImageProcessingConfiguration();
      ip.exposure = grade.exposure;
      if (grade.saturation) { ip.colorCurvesEnabled = true; ip.colorCurves = new ColorCurves(); ip.colorCurves.globalSaturation = grade.saturation; }
      p.imageProcessingConfiguration = ip;
      if (grade.environment !== undefined) p.environmentIntensity = grade.environment;
    }
    p.albedoColor = c3(d.color).toLinearSpace();
    // light units: Unity's built-in pipeline folds π into the light (intensity 1 = albedo × N·L), Babylon's PBR divides
    // the diffuse by π and expects physical units; the sun is shared with the toon materials, so the conversion is the
    // material's direct-light factor
    p.directIntensity = Math.PI;
    if (d.tex) { const t = this.mapped(d.tex, d.st); if (t) p.albedoTexture = t; }
    p.metallic = d.metallic ?? 0;
    p.roughness = 1 - (d.glossiness ?? 0);
    if (d.bump && typeof d.bump === "object") { const t = this.bumped(d.bump.tex, d.bump.scale); if (t) p.bumpTexture = t; }
    // Unity's (OpenGL-style) normal maps on glTF-convention UVs in a left-handed scene: X inverted, as Babylon's glTF
    // loader does (checked against Unity frames of the stones and ground: correlation 0.77/0.80 vs 0.70/0.71)
    p.invertNormalMapX = true;
    if (d.emissive) p.emissiveColor = c3(d.emissive).toLinearSpace();
    // Render Face (Unity's Standard shader's Cull: Front, Back, Both), as on a toon material
    if (d.face === "back") p.cullBackFaces = false;
    else if (d.face === "both") { p.backFaceCulling = false; p.twoSidedLighting = true; }
    if (d.kind === "crystal") {
      p.albedoColor = Color3.White();
      p.metallic = 1; p.roughness = 1; // multipliers of the ORM texture
      p.metallicTexture = this.texture(d.ormTex ?? "T_Mineral_2_ORM");
      p.useAmbientOcclusionFromMetallicTextureRed = true; p.useRoughnessFromMetallicTextureGreen = true;
      p.useMetallnessFromMetallicTextureBlue = true; p.useRoughnessFromMetallicTextureAlpha = false;
      const mp = new MineralPlugin(p, d.noiseTex ? this.texture(d.noiseTex) : null, this.texture(d.crystalTex ?? "T_Mineral_2_Crystal"), d.emissiveTex ? this.texture(d.emissiveTex) : null);
      if (d.tintBase) mp.tintBase = c3(d.tintBase);
      if (d.tintNoise) mp.tintNoise = c3(d.tintNoise);
      if (d.glowTint) mp.glowTint = c3(d.glowTint);
      if (d.rockTint) mp.rockTint = c3(d.rockTint);
      if (d.glowStrength !== undefined) mp.glowStrength = d.glowStrength;
      if (d.noiseSpeed !== undefined) mp.noiseSpeed = d.noiseSpeed;
      this.minerals.push(mp);
    }
    return p;
  }

  /** a separate copy of a layout material with its own diffuse texture (e.g. the scrolling belt) */
  copy(name: string, key: string): StandardMaterial {
    const m = this.own(name, key) as StandardMaterial;
    if (m.diffuseTexture) m.diffuseTexture = (m.diffuseTexture as Texture).clone();
    return m;
  }
  /** a separate material of a layout material's kind and values (its textures shared), not the one its meshes share */
  /** a layout material of that name (materials.json) */
  has(name: string): boolean { return !!this.defs[name]; }
  own(name: string, key: string): Material {
    const shared = this.byName.get(name);
    this.byName.delete(name);
    const m = this.get(name);
    m.name = key;
    this.byName.delete(name);
    if (shared) this.byName.set(name, shared);
    return m;
  }

  /** Unlit alpha-blended material for a SpriteRenderer quad (one per sprite texture and tint) */
  sprite(spriteName: string, tint?: number[]): StandardMaterial {
    const key = "SPRITE:" + spriteName + (tint ? ":" + tint.map((v) => v.toFixed(3)).join(",") : "");
    const known = this.byName.get(key);
    if (known) return known as StandardMaterial;
    // the built-in "Square" (Unity's 2D Object › Sprites › Square): no image, its tint drawn flat
    const tex = spriteName === BUILTIN_SPRITE && !this.urls[spriteName] ? null : this.texture(spriteName, false);
    const m = unlitSprite(key, this.scene, tex, tint ? c3(tint) : Color3.White(), tint?.[3] ?? 1);
    this.byName.set(key, m);
    return m;
  }

  /**
   * a mesh texture with a material's own tiling and offset (Unity's _ST belongs to the material, not the texture): a
   * material with other values than (1, 1, 0, 0) gets its own Texture object for them, so two materials tiling one image
   * differently no longer share (and overwrite) one setting, and an edit of one material's Tiling stays on it. The image is
   * loaded once: Babylon shares it between Texture objects of the same URL. Without st, the one shared texture.
   */
  private mapped(name: string, st?: number[]): Texture | null {
    if (!st || (st[0] === 1 && st[1] === 1 && st[2] === 0 && st[3] === 0)) return this.texture(name);
    return this.variant(`${name}:st=${st.join(",")}`, name, (t) => { t.uScale = st[0]; t.vScale = st[1]; t.uOffset = st[2]; t.vOffset = st[3]; });
  }

  /** a normal map at a material's own bump scale (the level is on the texture: shared, one material's value set it for all) */
  private bumped(name: string, level: number): Texture | null {
    return this.variant(`${name}:bump=${level}`, name, (t) => { t.level = level; });
  }

  private variant(key: string, name: string, set: (t: Texture) => void): Texture | null {
    let t = this.textures.get(key);
    if (!t) {
      // (a Render Texture is one texture its camera draws into: shown untiled, not as Unity, which tiles it too)
      const rt = this.renderTexture(name); if (rt) return rt;
      if (!this.texture(name)) return null;
      t = new Texture(this.urls[name], this.scene, false, false, Texture.TRILINEAR_SAMPLINGMODE); // as texture(name): glTF UVs
      t.name = name; set(t); this.textures.set(key, t);
    }
    return t;
  }

  /** the meshes a swaying material is put on are made fine enough to bend (wind.ts), once, before the next frame is drawn
   * (a material is asked for before it is put on its meshes) */
  private windScan = false;
  private windMeshes() {
    if (this.windScan) return;
    this.windScan = true;
    this.scene.onBeforeRenderObservable.addOnce(() => { this.windScan = false; tessellateWindMeshes(this.scene); });
  }

  update(dt: number) {
    wind.time += dt; graphClock.time += dt;
    for (const mp of this.minerals) mp.time += dt;
    for (const a of this.animated) { a.tex.uOffset = (a.tex.uOffset + a.du * dt) % 1; a.tex.vOffset = (a.tex.vOffset + a.dv * dt) % 1; }
  }

  /** edit mode: rebuild a material after its definition changed and put the new one on every mesh that used it */
  rebuild(name: string): number {
    const old = this.byName.get(name);
    if (!old || !this.defs[name]) return 0;
    this.byName.delete(name);
    const fresh = this.get(name);
    let n = 0;
    for (const m of this.scene.meshes) if (m.material === old && m.getClassName() !== "InstancedMesh") { m.material = fresh; n++; }
    const owner = (p: object) => (p as unknown as { _material: Material })._material;
    for (const list of [this.toons, this.minerals] as object[][]) for (let i = list.length - 1; i >= 0; i--) if (owner(list[i]) === old) list.splice(i, 1);
    old.dispose(false, false); // the textures are shared through this.textures
    return n;
  }

  setLightColor(c: Color3) {
    this.lightColor.copyFrom(c);
    for (const t of this.toons) t.lightColor.copyFrom(c);
  }
}

/** a sprite with no image of the project's: a square of its tint (Unity's built-in Square sprite), 1 unit wide */
export const BUILTIN_SPRITE = "Square";

/**
 * Unlit sprite, Unity's Sprite Renderer: the image times its tint (Color). StandardMaterial with lighting off adds nothing
 * from lights, and its emissive colour times the diffuse texture is what it draws, so the image sits in the diffuse slot
 * and the tint in the emissive colour: white shows the image as it is, a tint colours it (a white shape takes the tint
 * flat: pad fills, the bay's dark BG, the shallow water). Without an image (the built-in Square): the tint, flat.
 */
export function unlitSprite(name: string, scene: Scene, tex: Texture | null, tint = Color3.White(), alpha = 1): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true;
  m.diffuseColor = Color3.Black();
  m.specularColor = Color3.Black();
  m.emissiveColor = tint;
  m.backFaceCulling = false;
  if (tex) { tex.hasAlpha = true; m.opacityTexture = tex; m.diffuseTexture = tex; }
  m.transparencyMode = Material.MATERIAL_ALPHABLEND;
  m.alpha = alpha;
  return m;
}
