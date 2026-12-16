// Kit. Planar shadows for moving things, as Lumber Chopper 006 / XP Hero 008 draw them (their `Shader/Planar Shadow`,
// read-only): each mover is drawn once more, flattened onto a ground plane along the sun, in one translucent colour,
// with a stencil so that no pixel darkens twice (Unity's Ref 0 / Comp Equal / Pass IncrWrap). Drawn every frame, they
// never lag their mover, which lets the shadow map hold only the still scenery (and be drawn at half rate, 009 D-071).
// The twin is a child of its mover (a clone sharing the geometry and skeleton, or an instance of a flattened copy of
// the mover's source), so it follows the mover's transform, skinning and enable state and is disposed with it.
// Unlike the shadow map, a planar shadow falls on the plane only (not on other objects, not on the mover itself).
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Material } from "@babylonjs/core/Materials/material";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Constants } from "@babylonjs/core/Engines/constants";
/** the stencil bit a planar shadow marks (its "no pixel twice") */
const PLANAR_BIT = 0x40;
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import type { Scene } from "@babylonjs/core/scene";

class PlanarPlugin extends MaterialPluginBase {
  constructor(material: Material, private owner: PlanarShadows) {
    super(material, "Planar", 300, { PLANAR: false });
    this._enable(true);
  }
  override getClassName() { return "PlanarPlugin"; }
  override prepareDefines(defines: Record<string, unknown>) { defines["PLANAR"] = true; }
  override getUniforms() {
    return { ubo: [{ name: "planarDir", size: 3, type: "vec3" }, { name: "planarY", size: 1, type: "float" }], vertex: "#ifdef PLANAR\nuniform vec3 planarDir; uniform float planarY;\n#endif" };
  }
  override bindForSubMesh(ubo: UniformBuffer) {
    const d = this.owner.light.direction;
    ubo.updateFloat3("planarDir", d.x, d.y, d.z);
    ubo.updateFloat("planarY", this.owner.planeY);
  }
  override getCustomCode(shaderType: string) {
    // after skinning and instancing (worldPos is final): slide each vertex along the sun onto the plane
    return shaderType === "vertex" ? { CUSTOM_VERTEX_UPDATE_WORLDPOS: "#ifdef PLANAR\nworldPos.xyz -= planarDir * ((worldPos.y - planarY) / min(planarDir.y, -0.05));\n#endif" } : null;
  }
}

const IDENTITY = (n: { position: Vector3; rotationQuaternion: Quaternion | null; scaling: Vector3 }) => {
  n.position.setAll(0); n.rotationQuaternion = Quaternion.Identity(); n.scaling.setAll(1);
};

export class PlanarShadows {
  readonly material: StandardMaterial;
  private enabled = false;
  /** the movers and their twins (a mover's instances get theirs as they appear) */
  private movers = new Map<AbstractMesh, AbstractMesh | null>();
  private instanceTwins = new Map<InstancedMesh, InstancedMesh>();
  /** a flattened copy per instanced source, never drawn itself: its instances are the twins */
  private sourceTwins = new Map<Mesh, Mesh>();

  /** `planeY`: the ground's height (the twins sit a hair above it); `color` / `alpha`: the shadow's tone, matched to
   * the shadow map's darkening of the ground */
  constructor(scene: Scene, readonly light: DirectionalLight, color: Color3, alpha: number, public planeY = 0.02) {
    const m = new StandardMaterial("planarShadow", scene);
    m.disableLighting = true;
    m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black(); m.emissiveColor = color;
    m.alpha = alpha;
    m.backFaceCulling = false; // flattened, front and back faces cover the same area: the stencil keeps one
    m.disableDepthWrite = true;
    m.zOffset = -2;
    // its own stencil bit (PLANAR_BIT): drawn where the bit is clear, the bit then set (INVERT within the bit), so a pixel
    // darkens once; the other bits are the Sprite Masks' count and the outlines' OUTER_BIT (world.ts), left alone
    m.stencil.enabled = true;
    m.stencil.func = Constants.EQUAL; m.stencil.funcRef = 0; m.stencil.funcMask = PLANAR_BIT; m.stencil.mask = PLANAR_BIT;
    m.stencil.opStencilFail = Constants.KEEP; m.stencil.opDepthFail = Constants.KEEP; m.stencil.opStencilDepthPass = Constants.INVERT;
    // without culling, back faces use the back state (Babylon's default: always pass, keep): the same rule for them
    m.stencil.backFunc = Constants.EQUAL;
    m.stencil.backOpStencilFail = Constants.KEEP; m.stencil.backOpDepthFail = Constants.KEEP; m.stencil.backOpStencilDepthPass = Constants.INVERT;
    new PlanarPlugin(m, this);
    this.material = m;
  }

  get on() { return this.enabled; }
  setEnabled(on: boolean) { this.enabled = on; }

  /** a moving shadow caster; its twin is made on the first frame the mover (or one of its instances) shows */
  add(m: AbstractMesh) { if (!this.movers.has(m)) this.movers.set(m, null); }
  has(m: AbstractMesh) { return this.movers.has(m); }
  /** a caster that stops casting (Cast Shadows Off): its twin goes */
  remove(m: AbstractMesh) { const t = this.movers.get(m); t?.dispose(); this.movers.delete(m); }

  /** each frame, before rendering: twins for new movers and instances, visibility mirrored, disposed movers dropped */
  update() {
    for (const [m, twin] of this.movers) {
      if (m.isDisposed()) { this.movers.delete(m); continue; }
      if (m instanceof InstancedMesh) { this.syncInstance(m); continue; }
      if (!(m instanceof Mesh)) continue;
      // a mesh drawn itself gets a clone; a hidden master (a pool, a template) only casts through its instances
      if (m.isVisible && !twin && this.enabled) this.movers.set(m, this.cloneTwin(m));
      const t = this.movers.get(m);
      if (t) t.isVisible = this.enabled && m.isVisible && m.visibility > 0;
      for (const inst of m.instances) this.syncInstance(inst);
    }
    for (const [inst, t] of this.instanceTwins) if (inst.isDisposed() || t.isDisposed()) this.instanceTwins.delete(inst);
  }

  private syncInstance(inst: InstancedMesh) {
    if (inst.name.endsWith(":planar")) return;
    let t = this.instanceTwins.get(inst);
    if (!t && this.enabled && inst.isVisible) {
      t = this.sourceTwin(inst.sourceMesh).createInstance(inst.name + ":planar");
      t.parent = inst; IDENTITY(t); t.isPickable = false;
      this.instanceTwins.set(inst, t);
    }
    if (t) t.isVisible = this.enabled && inst.isVisible;
  }

  private cloneTwin(m: Mesh): Mesh {
    const t = m.clone(m.name + ":planar", m, true)!; // shares the geometry and the skeleton
    t.parent = m; IDENTITY(t);
    this.dress(t);
    return t;
  }

  private sourceTwin(src: Mesh): Mesh {
    let t = this.sourceTwins.get(src);
    if (!t) {
      t = src.clone(src.name + ":planar", null, true)!;
      t.isVisible = false; // its instances draw
      this.dress(t);
      this.sourceTwins.set(src, t);
      src.onDisposeObservable.addOnce(() => { t!.dispose(); this.sourceTwins.delete(src); });
    }
    return t;
  }

  private dress(t: Mesh) {
    t.material = this.material;
    t.isPickable = false;
    t.receiveShadows = false;
    t.renderOutline = false;
    t.alphaIndex = 3001; // after the ground's decals (Unity queue 3000), before the world UI
    t.renderingGroupId = 0;
  }
}
