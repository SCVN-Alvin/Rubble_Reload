// Kit (lifted from v2's world/camera.ts). Orthographic follow camera: the rotation as Unity euler angles (the layout's
// render.camera.euler; the edit mode can change it), the size from Unity's portrait/landscape rule (the playables'
// AspectRatioManager: the size at the reference aspect or wider, a literal atan formula beyond it), hard follow of a
// target at a fixed distance along -forward. Perspective where the reference playable is (D-127): its vertical field of
// view (portrait, and landscape if it differs), standing back so the view's half height at the target is the same size,
// so the sizes, zooms and camera shots keep their meaning.
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";

const DEG = Math.PI / 180;
/** extra distance behind the follow distance: an orthographic view is the same from any distance, but at Unity's 20 u
 * the camera stood ≈ 14 u above the ground and tall scenery near the map's edge (009's rock walls) crossed its near
 * plane and was cut open (Will). The shadow fit keeps its anchor (Lighting.update) */
export const CLEARANCE = 60;

/** the sizes (Unity's orthographic size: the half height) and the follow distance */
export interface CameraSizes { portrait: number; landscape: number; follow: number }

/** a perspective camera: Unity's vertical field of view in degrees, in portrait and (if it differs) in landscape */
export interface Perspective { fov: number; fovLandscape?: number }

export class GameCamera {
  readonly camera: FreeCamera;
  /** extra size on top of the base (zooms, shots) */
  zoomOffset = 0;
  baseSize = 12;
  aspect = 9 / 16;
  target = new Vector3();
  private forward = new Vector3();

  /** how far back the camera stands from the target (a perspective camera's, from its size and field of view) */
  distance = 0;

  constructor(scene: Scene, euler: number[], readonly sizes: CameraSizes, readonly perspective?: Perspective) {
    this.camera = new FreeCamera("camera", new Vector3(0, 0, 0), scene);
    this.camera.mode = perspective ? Camera.PERSPECTIVE_CAMERA : Camera.ORTHOGRAPHIC_CAMERA;
    this.camera.minZ = 0.3;
    this.camera.maxZ = 200 + CLEARANCE;
    this.camera.inputs.clear();
    this.setAngle(euler);
  }

  /** the camera's rotation as Unity's euler angles in degrees (x down, y around, z roll) */
  setAngle(euler: number[]) {
    this.camera.rotation.set(euler[0] * DEG, euler[1] * DEG, euler[2] * DEG);
    if (!this.camera.rotationQuaternion) this.forward = this.camera.getDirection(Vector3.Forward());
  }
  /** the angle as a rotation (a Cinemachine Camera's, systems/vcam.ts); null: back to the euler angle */
  setRotation(q: Quaternion | null) {
    if (q) (this.camera.rotationQuaternion ??= new Quaternion()).copyFrom(q);
    else this.camera.rotationQuaternion = null;
    // (the forward from the rotation itself, and the view matrix made again: Babylon's cache compares only the euler
    // angle once the quaternion is gone, so a cut back to it kept the last quaternion's forward and stood the camera
    // off along it, the view empty)
    this.forward = Vector3.Forward().applyRotationQuaternion(q ?? this.angleRotation());
    this.camera.getViewMatrix(true);
  }
  /** the euler angle as a rotation (the Brain's base view) */
  angleRotation(): Quaternion { const r = this.camera.rotation; return Quaternion.FromEulerAngles(r.x, r.y, r.z); }
  /** a size in place of the orientation's (a Cinemachine Camera's lens; the zooms still go on top); null: the game's */
  sizeOverride: number | null = null;
  setSizeOverride(size: number | null) { if (size === this.sizeOverride) return; this.sizeOverride = size; this.applySize(); }

  /** Unity's narrow-aspect rule: the size at the reference aspect (9:16 / 16:9) or wider; a literal atan formula beyond it */
  static sizeFor(width: number, height: number, sizes: Pick<CameraSizes, "portrait" | "landscape">): number {
    const aspect = width / height;
    if (width <= height) {
      const ref = 9 / 16, size = sizes.portrait;
      return aspect >= ref ? size : (2 * Math.atan((ref / aspect) * Math.tan((size / 2) * DEG))) / DEG;
    }
    const ref = 16 / 9, size = sizes.landscape;
    return aspect >= ref ? size : (2 * Math.atan((ref / aspect) * Math.tan((size / 2) * DEG))) / DEG;
  }

  resize(width: number, height: number) {
    this.baseSize = GameCamera.sizeFor(width, height, this.sizes);
    this.aspect = width / height;
    this.applySize();
  }

  private applySize() {
    const size = (this.sizeOverride ?? this.baseSize) + this.zoomOffset;
    this.camera.orthoTop = size;
    this.camera.orthoBottom = -size;
    this.camera.orthoLeft = -size * this.aspect;
    this.camera.orthoRight = size * this.aspect;
    if (this.perspective) {
      const fov = (this.aspect > 1 ? this.perspective.fovLandscape ?? this.perspective.fov : this.perspective.fov) * DEG;
      this.camera.fov = fov;
      this.distance = size / Math.tan(fov / 2);
    }
  }

  setZoom(offset: number) { this.zoomOffset = offset; this.applySize(); }

  update() {
    this.camera.position.copyFrom(this.target).subtractInPlace(this.forward.scale(this.perspective ? this.distance : this.sizes.follow + CLEARANCE));
  }
}
