// The crystals' look (NV3D/SS_Minerals/MineralNode, read at bf94ef9 to understand it) on Babylon's PBRMaterial (D-036):
//   n        = noise(uv + depthOffset · viewDir_tangent.xy, panned by noiseSpeed · t)   (the parallax marbling)
//   crystal  = lerp(tintBase · (1 − (1.5n)^1.5), sat(1.5n) · tintNoise, sat(1.5n))
//   albedo   = lerp(texture · rockTint, crystal, crystalMask)
//   emission = sat(emissive + n) · glowTint · texture · crystalMask · glowStrength
// PBRMaterial does the lighting, the environment and the occlusion/roughness/metallic from its own metallic texture
// (the masks' ORM export); this plugin only replaces the surface albedo and adds the glow. The tints are the
// material's (Gamma-space) colours: the formula runs on the Gamma texture value and the result goes to linear.
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { Material } from "@babylonjs/core/Materials/material";
import type { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

export class MineralPlugin extends MaterialPluginBase {
  tintBase = new Color3(0.41, 0, 0.016);
  tintNoise = new Color3(1, 0.85, 0);
  glowTint = new Color3(0.57, 0.23, 0);
  rockTint = new Color3(0.7075, 0.6067, 0.5785);
  glowStrength = 5;
  noiseSpeed = 0.005;
  depthOffset = -0.1;
  time = 0;
  private fwd = new Vector3(0, 0, 1);

  constructor(material: Material, private noise: Texture | null, private crystal: Texture | null, private emissive: Texture | null) {
    super(material, "Mineral", 210, { MINERAL: false });
    this._enable(true);
  }

  override getClassName() { return "MineralPlugin"; }
  override prepareDefines(defines: MaterialDefines) { defines["MINERAL"] = true; }
  override getSamplers(samplers: string[]) { samplers.push("mineralNoise", "mineralCrystal", "mineralEmissive"); }

  override getUniforms() {
    return {
      ubo: [
        { name: "mineralBase", size: 3, type: "vec3" },
        { name: "mineralNoiseTint", size: 3, type: "vec3" },
        { name: "mineralRock", size: 3, type: "vec3" },
        { name: "mineralGlow", size: 4, type: "vec4" },
        { name: "mineralParams", size: 4, type: "vec4" },
        { name: "mineralViewDir", size: 3, type: "vec3" },
      ],
      // the non-UBO declaration path only; the samplers are declared in CUSTOM_FRAGMENT_DEFINITIONS, which every path
      // injects (declared here they were missing from the UBO path on the Galaxy S21+'s Mali-G78: compile error)
      fragment: `#ifdef MINERAL
uniform vec3 mineralBase; uniform vec3 mineralNoiseTint; uniform vec3 mineralRock; uniform vec4 mineralGlow; uniform vec4 mineralParams; uniform vec3 mineralViewDir;
#endif`,
    };
  }

  override bindForSubMesh(ubo: UniformBuffer, scene: Scene, _engine: AbstractEngine, subMesh: SubMesh) {
    // the orthographic camera's view direction (toward the camera), the same for every pixel
    const cam = scene.activeCamera;
    if (cam) { const f = cam.getDirection(this.fwd); ubo.updateFloat3("mineralViewDir", -f.x, -f.y, -f.z); }
    ubo.updateColor3("mineralBase", this.tintBase);
    ubo.updateColor3("mineralNoiseTint", this.tintNoise);
    ubo.updateColor3("mineralRock", this.rockTint);
    ubo.updateFloat4("mineralGlow", this.glowTint.r, this.glowTint.g, this.glowTint.b, this.glowStrength);
    ubo.updateFloat4("mineralParams", this.time * this.noiseSpeed, this.depthOffset, 0, 0);
    const e = subMesh.effect;
    if (this.noise) e?.setTexture("mineralNoise", this.noise);
    if (this.crystal) e?.setTexture("mineralCrystal", this.crystal);
    if (this.emissive) e?.setTexture("mineralEmissive", this.emissive);
  }

  override getCustomCode(shaderType: string) {
    if (shaderType !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
#ifdef MINERAL
uniform sampler2D mineralNoise; uniform sampler2D mineralCrystal; uniform sampler2D mineralEmissive;
vec3 mineralEmission;
#endif`,
      // right after the albedo block: surfaceAlbedo is still the (linear) texture × albedoColor, before reflectivity
      CUSTOM_FRAGMENT_UPDATE_ALPHA: `
#if defined(MINERAL) && defined(ALBEDO)
{
  vec2 uv = vAlbedoUV;
  // tangent frame from screen derivatives (the mesh has no tangents), for the parallax view direction
  vec3 dp1 = dFdx(vPositionW), dp2 = dFdy(vPositionW); vec2 du1 = dFdx(uv), du2 = dFdy(uv);
  vec3 nrm = normalize(cross(dp1, dp2)); // the face normal: a frame constant per face, like the mesh tangents in Unity
  vec3 dp2perp = cross(dp2, nrm), dp1perp = cross(nrm, dp1);
  vec3 T = dp2perp * du1.x + dp1perp * du2.x, B = dp2perp * du1.y + dp1perp * du2.y;
  float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
  vec2 vt = vec2(dot(mineralViewDir, T * invmax), dot(mineralViewDir, B * invmax));
  float n = texture2D(mineralNoise, uv + mineralParams.y * vt + vec2(mineralParams.x)).r;
  float mask = texture2D(mineralCrystal, uv).r;
  float n15 = n * 1.5, ns = clamp(n15, 0.0, 1.0);
  vec3 crystal = mix(mineralBase * (1.0 - pow(abs(n15), 1.5)), ns * mineralNoiseTint, ns);
  vec3 tex = texture2D(albedoSampler, uv).rgb; // the Gamma-space texture, as the formula expects
  surfaceAlbedo = toLinearSpace(mix(tex * mineralRock, crystal, mask));
  mineralEmission = toLinearSpace(clamp(texture2D(mineralEmissive, uv).rgb + vec3(n), 0.0, 1.0) * mineralGlow.rgb * tex * mask * mineralGlow.a);
}
#endif`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
#if defined(MINERAL) && defined(ALBEDO)
finalEmissive += mineralEmission;
#endif`,
    };
  }
}
