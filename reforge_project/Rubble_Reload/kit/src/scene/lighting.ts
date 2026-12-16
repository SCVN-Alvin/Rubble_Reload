// Kit (lifted from v2's world/lighting.ts). One directional light (the layout's sun: Unity euler, colour, intensity,
// shadow strength), the environment's background colour, and a shadow map whose frustum follows the camera's view.
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ShadowGeneratorSceneComponent } from "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { SceneComponentConstants } from "@babylonjs/core/sceneComponent";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Frustum } from "@babylonjs/core/Maths/math.frustum";
import type { Plane } from "@babylonjs/core/Maths/math.plane";
import type { Scene } from "@babylonjs/core/scene";
import type { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Layout } from "./layout";
import type { PlanarShadows } from "./planar";
import { environment } from "./environment";

const DEG = Math.PI / 180;
/** the camera distance the shadow fit was tuned at (v2: LC006's / 001's follow distance) */
const SHADOW_ANCHOR = 20;
const SHADOW_MARGIN = 2; // world units added around the camera's ground footprint in the shadow map

export class Lighting {
  readonly light: DirectionalLight;
  readonly shadows: ShadowGenerator;
  private lightView = new Matrix();
  private footDepth = Infinity; // the view footprint's farthest point along the light (world units, dot with direction)
  private tmpO = new Vector3(); private tmpP = new Vector3(); private tmpC = new Vector3(); private tmpD = new Vector3();

  constructor(scene: Scene, render: Layout["render"]) {
    this.light = new DirectionalLight("sun", Vector3.Down(), scene); // direction, colour, intensity: apply() below
    this.light.specular = Color3.White(); // the toon plugin reads N·H from the specular term (toon.ts)
    this.light.autoUpdateExtends = false;
    this.light.shadowMinZ = -60;
    this.light.shadowMaxZ = 120;

    // @babylonjs/core is marked side-effect free, so a bare import of the scene component is dropped
    // by bundlers and the shadow map would never render: register it explicitly.
    if (!scene._getComponent(SceneComponentConstants.NAME_SHADOWGENERATOR)) scene._addComponent(new ShadowGeneratorSceneComponent(scene));
    this.shadows = new ShadowGenerator(2048, this.light);
    this.shadows.usePercentageCloserFiltering = true;
    this.shadows.filteringQuality = ShadowGenerator.QUALITY_MEDIUM; // softer edges, closer to the original's (QUALITY_LOW read crisp)
    this.shadows.bias = 0.0015;
    this.shadows.normalBias = 0.03;
    // Babylon draws a shadow map's whole render list every frame (no frustum culling): 64 draws, the crystal field,
    // the far rocks and every truck included. Keep the casters inside the shadow camera's frustum, i.e. the box
    // update() fits around the view (x/y) and the light's depth range, and that start in front of the visible ground
    // along the light (a caster wholly beyond the footprint throws its shadow away from the view): nothing else can
    // reach the visible shadows.
    const planes: Plane[] = Frustum.GetPlanes(Matrix.Identity());
    const visible: AbstractMesh[] = [];
    this.shadows.getShadowMap()!.getCustomRenderList = (_layer, list, n) => {
      Frustum.GetPlanesToRef(this.shadows.getTransformMatrix(), planes);
      const d = this.light.direction;
      visible.length = 0;
      const planarOn = !!this.planar?.on;
      for (let i = 0; i < n; i++) {
        const m = list![i];
        if (planarOn && this.planar!.has(m)) continue; // its planar twin draws its shadow
        if (!m.isInFrustum(planes)) continue;
        let near = Infinity;
        for (const c of m.getBoundingInfo().boundingBox.vectorsWorld) near = Math.min(near, Vector3.Dot(c, d));
        if (near <= this.footDepth + SHADOW_MARGIN) visible.push(m);
      }
      return visible;
    };

    // ambient and reflections come from the Unity project's own environment (environment.ts), added by the material
    // plugins; StandardMaterial's flat scene ambient is not used
    scene.ambientColor = new Color3(0, 0, 0);
    // the camera clears to the skybox: for an orthographic camera that is one colour, the sky along its view (setEnvironment)
    const bg = environment.background;
    scene.clearColor = new Color4(bg[0], bg[1], bg[2], 1);
    this.apply(render.light);
  }

  /** the sun from layout.render.light: Unity euler (degrees), colour, intensity, shadow strength (the source's 0.695,
   * checked on pixel-aligned frames in M5); also called by the edit mode while you change them */
  apply(l: Layout["render"]["light"]) {
    const q = Quaternion.FromEulerAngles(l.euler[0] * DEG, l.euler[1] * DEG, l.euler[2] * DEG);
    const dir = Vector3.Forward().applyRotationQuaternion(q).normalize();
    this.light.direction = dir;
    this.light.diffuse = new Color3(l.color[0], l.color[1], l.color[2]);
    this.light.intensity = l.intensity;
    this.shadows.setDarkness(1 - l.shadowStrength);
    Matrix.LookAtLHToRef(Vector3.Zero(), dir, Vector3.Up(), this.lightView);
  }

  /** planar shadows for moving casters (kit planar.ts), when the project sets them up */
  planar: PlanarShadows | null = null;
  /** which casters move (the project's rule); with planar shadows on they leave the shadow map */
  isMover: (m: AbstractMesh) => boolean = () => false;

  addCaster(m: AbstractMesh) {
    this.shadows.addShadowCaster(m, false);
    if (this.planar && this.isMover(m)) this.planar.add(m);
  }
  /** a caster no more (Cast Shadows turned Off in the edit mode) */
  removeCaster(m: AbstractMesh) {
    this.shadows.removeShadowCaster(m, false);
    this.planar?.remove(m);
  }

  /** planar shadows for the movers and the shadow map for the still scenery only, drawn every `staticEvery` frames
   * (still shadows cannot lag), or back to one shadow map for everything every frame */
  setPlanar(on: boolean, staticEvery = 2) {
    if (!this.planar) return;
    this.planar.setEnabled(on);
    this.setShadowRate(on ? staticEvery : 1);
  }

  private shadowEvery = 1;
  private frameNo = 0;
  /** how often the shadow map is drawn: every frame (1) or every nth (a device over its frame budget, 009 D-068). In
   * between, update() leaves the frustum as it was, so the receivers sample the map with the matrix it was drawn with
   * (a frustum that kept following the camera would make the still shadows swim); moving casters' shadows are a frame
   * behind. */
  get shadowRate() { return this.shadowEvery; }
  setShadowRate(every: number) {
    this.shadowEvery = Math.max(1, Math.round(every));
    this.frameNo = 0;
    const map = this.shadows.getShadowMap()!;
    map.refreshRate = this.shadowEvery > 1 ? RenderTargetTexture.REFRESHRATE_RENDER_ONCE : 1;
    map.resetRefreshCounter();
  }

  /**
   * Fit the ortho shadow frustum to what the camera sees: the four corners of the ortho view, cast along the
   * view direction onto the ground band (y −1…2), in light space, plus a margin. A fixed square around the
   * target left the long, tilted footprint's ends without shadows while moving. Casters outside the view need
   * no room in x/y: along the light they project onto the shadows they throw.
   */
  update(camera: FreeCamera, reach?: number) {
    if (this.shadowEvery > 1) {
      if (this.frameNo++ % this.shadowEvery !== 0) return; // the map is not drawn this frame: keep its frustum
      this.shadows.getShadowMap()!.resetRefreshCounter();
    }
    camera.computeWorldMatrix();
    const w = camera.getWorldMatrix(), fwd = camera.getDirection(Vector3.Forward());
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    this.footDepth = -Infinity;
    // a perspective camera (D-127): rays from its position through the view's corners, each as far as the ground band
    // or twice its distance to the target (`reach`), whichever is nearer; a level view's upper rays never meet the ground
    const persp = camera.mode === Camera.PERSPECTIVE_CAMERA, ty = Math.tan(camera.fov / 2), tx = ty * camera.getEngine().getAspectRatio(camera);
    const far = 2 * (reach ?? 20), right = camera.getDirection(Vector3.Right()), up = camera.getDirection(Vector3.Up());
    for (const cx of [-1, 1]) for (const cy of [-1, 1]) {
      if (persp) {
        this.tmpO.copyFrom(camera.position);
        this.tmpD.copyFrom(fwd).addInPlace(right.scale(cx * tx)).addInPlace(up.scale(cy * ty)).normalize();
      } else {
        Vector3.TransformCoordinatesFromFloatsToRef(cx < 0 ? camera.orthoLeft! : camera.orthoRight!, cy < 0 ? camera.orthoBottom! : camera.orthoTop!, 0, w, this.tmpO);
        this.tmpD.copyFrom(fwd);
      }
      for (const gy of [-1, 2]) {
        let t = (gy - this.tmpO.y) / this.tmpD.y;
        if (persp && !(t > 0 && t < far)) t = far;
        this.tmpP.set(this.tmpO.x + this.tmpD.x * t, persp && t === far ? this.tmpO.y + this.tmpD.y * t : gy, this.tmpO.z + this.tmpD.z * t);
        this.footDepth = Math.max(this.footDepth, Vector3.Dot(this.tmpP, this.light.direction));
        Vector3.TransformCoordinatesToRef(this.tmpP, this.lightView, this.tmpC);
        x0 = Math.min(x0, this.tmpC.x); x1 = Math.max(x1, this.tmpC.x); y0 = Math.min(y0, this.tmpC.y); y1 = Math.max(y1, this.tmpC.y);
      }
    }
    // the shadow camera looks from light.position, so the bounds are relative to its light-space x/y
    // (they were taken from the origin before, which shifted the map off-screen far from the origin)
    // anchored where a camera at the follow distance the fit was tuned at (20 u) would stand, whatever its clearance:
    // the ground point it looks at, back along the view
    const tg = -camera.position.y / fwd.y;
    this.tmpO.set(camera.position.x + fwd.x * tg, 0, camera.position.z + fwd.z * tg).subtractInPlace(fwd.scale(SHADOW_ANCHOR));
    this.light.position.copyFrom(this.tmpO).subtractInPlace(this.light.direction.scale(60));
    Vector3.TransformCoordinatesToRef(this.light.position, this.lightView, this.tmpC);
    const m = SHADOW_MARGIN;
    this.light.orthoLeft = x0 - m - this.tmpC.x; this.light.orthoRight = x1 + m - this.tmpC.x;
    this.light.orthoBottom = y0 - m - this.tmpC.y; this.light.orthoTop = y1 + m - this.tmpC.y;
  }
}
