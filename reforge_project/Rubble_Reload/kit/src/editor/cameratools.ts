// Kit (lifted from v2's editor/cameratools.ts). The game camera in the edit mode, the Unity way: a layout node (the
// project's `cameraPath`) is the camera object (rotate it = the
// game's angle, layout.render.camera.euler), each camera shot is drawn as its ground footprint (what that shot shows,
// for a 9:16 portrait screen), and selecting the camera or a shot anchor shows a live picture-in-picture of the game
// view (Unity's camera preview). The `sunPath` node drives the sun (layout.render.light.euler) the same way.
// Dev only (src/editor).
import type { Scene } from "@babylonjs/core/scene";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Viewport } from "@babylonjs/core/Maths/math.viewport";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { LinesMesh } from "@babylonjs/core/Meshes/linesMesh";
// the lines' shader sources, imported statically (Babylon loads them lazily otherwise, which races in dev)
import "@babylonjs/core/Shaders/color.vertex";
import "@babylonjs/core/Shaders/color.fragment";
import { CreateLineSystem } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import type { World } from "../scene/world";
import type { Layout } from "../scene/layout";
import { GameCamera } from "../scene/camera";
import type { Lighting } from "../scene/lighting";
import type { Materials } from "../scene/materials";

const DEG = Math.PI / 180;
const PORTRAIT = 9 / 16;
/** editor helpers (zones, footprints) live on this layer, outside a camera's default mask (0x0FFFFFFF): only the Scene
 *  camera, which sees every layer, draws them; the game view and the preview do not (Unity's Game view: no gizmos) */
export const HELPER_LAYER = 0x10000000;
/** a shot the game frames: its anchor node, the extra size on top of the base, the footprint colour; the first is the follow view */
export interface Shot { name: string; path: string; offset: number; color: Color3 }
/** a Cinemachine Camera's view as the editor works it out (systems/vcam.ts): the point it centres on, its rotation, its
 * portrait size */
/** a Cinemachine Camera's still view; with a Look At Target, where it stands (`from`) and the target (`look`) */
export interface VcamView { target: Vector3; rot: Quaternion; size: number; from?: Vector3; look?: Vector3 }
/** the layout nodes that stand for the game camera and the sun, and the shots */
export interface CameraToolsOptions { cameraPath: string; sunPath: string; shots: Shot[] }

const eulerOf = (q: Quaternion) => { const e = q.toEulerAngles(); return [e.x, e.y, e.z].map((v) => Math.round((v / DEG) * 100) / 100); };
/** the same stored rotation (q or −q); component-wise, since the stored quaternions are rounded and not unit length */
const sameQ = (a: Quaternion, b: Quaternion) => {
  const x = a.asArray(), y = b.asArray();
  return x.every((v, i) => Math.abs(v - y[i]) < 1e-9) || x.every((v, i) => Math.abs(v + y[i]) < 1e-9);
};

export class CameraTools {
  private lines: LinesMesh;
  private preview: FreeCamera;
  private previewShot: Shot | null = null;
  /** the selected Cinemachine Camera (its view in the preview) */
  private previewVcam: string | null = null;
  /** a Cinemachine Camera's view by its object's path (null: none there), and the scene's (their footprints, cyan) */
  /** its view (`aspect`: the screen's width / height, 9:16 portrait when not said, as the corner preview is) */
  vcamView: (path: string, aspect?: number) => VcamView | null = () => null;
  vcamPaths: () => string[] = () => [];
  private vcamLines: LinesMesh | null = null; private vcamShape = "";
  private shots: Shot[]; private cameraPath: string; private sunPath: string;
  private lastCam: Quaternion; private lastSun: Quaternion;
  shotsVisible = true;
  /** the Gizmos menu's say on the footprints (gizmos.ts: Camera shots) */
  shotsGizmo: () => boolean = () => true;
  /** a value the game reads changed (the layout must be saved) */
  onDirty: (what: "camera" | "sun") => void = () => {};

  constructor(private scene: Scene, private world: World, private layout: Layout, private game: GameCamera, private lighting: Lighting, private materials: Materials, private sceneCam: () => Camera, opts: CameraToolsOptions) {
    this.shots = opts.shots; this.cameraPath = opts.cameraPath; this.sunPath = opts.sunPath;
    this.lines = CreateLineSystem("edit:shots", { lines: this.footprints(), colors: this.colors(), updatable: true }, scene);
    this.lines.isPickable = false; this.lines.renderingGroupId = 1; this.lines.layerMask = HELPER_LAYER;
    this.preview = new FreeCamera("edit:preview", new Vector3(), scene);
    this.preview.inputs.clear(); this.preview.mode = Camera.ORTHOGRAPHIC_CAMERA; this.preview.minZ = 0.3; this.preview.maxZ = 200;
    this.lastCam = this.node(this.cameraPath)?.rotationQuaternion?.clone() ?? Quaternion.Identity();
    this.lastSun = this.node(this.sunPath)?.rotationQuaternion?.clone() ?? Quaternion.Identity();
    scene.onBeforeRenderObservable.add(() => this.update());
  }

  private node(p: string): TransformNode | undefined { return this.world.nodes.get(p); }
  private size(shot: Shot) { return GameCamera.sizeFor(9, 16, this.game.sizes) + shot.offset; }
  private angle() { return this.layout.render.camera.euler; }

  /** each shot's ground footprint (y ≈ 0): the view rectangle at the anchor cast along the view direction */
  private footprints(): Vector3[][] {
    const e = this.angle();
    const q = Quaternion.FromEulerAngles(e[0] * DEG, e[1] * DEG, e[2] * DEG);
    const right = Vector3.Right().applyRotationQuaternion(q), up = Vector3.Up().applyRotationQuaternion(q), fwd = Vector3.Forward().applyRotationQuaternion(q);
    return this.shots.map((s) => {
      const c = this.node(s.path)?.getAbsolutePosition() ?? Vector3.Zero(), h = this.size(s), w = h * PORTRAIT;
      const corner = (sx: number, sy: number) => { const p = c.add(right.scale(sx * w)).add(up.scale(sy * h)); const t = (0.05 - p.y) / fwd.y; return p.add(fwd.scale(t)); };
      const pts = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      return [...pts, pts[0]];
    });
  }
  private colors() { return this.shots.map((s) => Array.from({ length: 5 }, () => s.color.toColor4(1))); }

  /** the shot a selected path previews: the camera itself (the follow view) or one of the anchors */
  select(path: string | null) {
    this.previewShot = path === this.cameraPath ? this.shots[0] : this.shots.find((s) => s.path === path) ?? null;
    this.previewVcam = !this.previewShot && path && this.vcamView(path) ? path : null;
  }

  /** a view's ground footprint (a 9:16 portrait screen's), as the shots' */
  private footprint(v: VcamView): Vector3[] | null {
    const right = Vector3.Right().applyRotationQuaternion(v.rot), up = Vector3.Up().applyRotationQuaternion(v.rot), fwd = Vector3.Forward().applyRotationQuaternion(v.rot);
    if (fwd.y > -0.05) return null; // (looking level or up: it meets no ground)
    const h = v.size, w = h * PORTRAIT;
    const corner = (sx: number, sy: number) => { const p = v.target.add(right.scale(sx * w)).add(up.scale(sy * h)); const t = (0.05 - p.y) / fwd.y; return p.add(fwd.scale(t)); };
    const pts = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    return [...pts, pts[0]];
  }
  private drawVcams() {
    const views = this.vcamPaths().map((p) => this.vcamView(p)).filter((v): v is VcamView => !!v);
    const lines = views.map((v) => this.footprint(v)).filter((x): x is Vector3[] => !!x);
    // (Unity's Look At guide: a line from where the camera stands to its Look At Target, a small cross on the target; yellow,
    // apart from the footprints' cyan and the walls' orange)
    const looks: Vector3[][] = [];
    for (const v of views) if (v.from && v.look && Vector3.DistanceSquared(v.from, v.look) > 1e-6) {
      const c = v.look, r = 0.5; looks.push([v.from, c], [c.add(new Vector3(-r, 0, 0)), c.add(new Vector3(r, 0, 0))], [c.add(new Vector3(0, -r, 0)), c.add(new Vector3(0, r, 0))], [c.add(new Vector3(0, 0, -r)), c.add(new Vector3(0, 0, r))]);
    }
    const all = [...lines, ...looks], shape = `${lines.length}:${looks.length}`;
    if (shape !== this.vcamShape) {
      this.vcamLines?.dispose(); this.vcamLines = null; this.vcamShape = shape;
      if (all.length) {
        const cyan = new Color3(0.3, 0.85, 1).toColor4(1), guide = new Color3(1, 0.93, 0.05).toColor4(1);
        this.vcamLines = CreateLineSystem("edit:vcams", { lines: all, colors: all.map((l, i) => l.map(() => (i < lines.length ? cyan : guide))), updatable: true }, this.scene);
        this.vcamLines.isPickable = false; this.vcamLines.renderingGroupId = 1; this.vcamLines.layerMask = HELPER_LAYER;
      }
    } else if (this.vcamLines) CreateLineSystem("edit:vcams", { lines: all, instance: this.vcamLines });
    this.vcamLines?.setEnabled(this.shotsVisible && this.shotsGizmo());
  }

  update() {
    // the Main Camera node → the game angle; the light node → the sun (gizmo drags, typed values, undo alike)
    const cam = this.node(this.cameraPath)?.rotationQuaternion;
    if (cam && !sameQ(cam, this.lastCam)) { this.lastCam = cam.clone(); this.layout.render.camera.euler = eulerOf(cam); this.game.setAngle(this.layout.render.camera.euler); this.onDirty("camera"); }
    const sun = this.node(this.sunPath)?.rotationQuaternion;
    if (sun && !sameQ(sun, this.lastSun)) {
      this.lastSun = sun.clone();
      const l = this.layout.render.light; l.euler = eulerOf(sun);
      this.lighting.apply(l); this.materials.setLightColor(new Color3(l.color[0], l.color[1], l.color[2])); this.onDirty("sun");
    }
    CreateLineSystem("edit:shots", { lines: this.footprints(), instance: this.lines });
    this.lines.setEnabled(this.shotsVisible && this.shotsGizmo());
    this.drawVcams();

    // picture-in-picture of the game view for the selected shot, bottom right, 9:16
    const sc = this.sceneCam(), vc = this.previewVcam ? this.vcamView(this.previewVcam) : null;
    if ((this.previewShot || vc) && sc !== this.game.camera) {
      const engine = this.scene.getEngine(), w = engine.getRenderWidth(), h = engine.getRenderHeight();
      const vh = 0.42, vw = (vh * PORTRAIT * h) / w;
      this.preview.viewport = new Viewport(1 - vw - 0.012, 0.015, vw, vh);
      const e = this.angle(), size = vc ? vc.size : this.size(this.previewShot!);
      if (vc) (this.preview.rotationQuaternion ??= new Quaternion()).copyFrom(vc.rot);
      else { this.preview.rotationQuaternion = null; this.preview.rotation.set(e[0] * DEG, e[1] * DEG, e[2] * DEG); }
      this.preview.computeWorldMatrix();
      const target = vc ? vc.target : this.node(this.previewShot!.path)?.getAbsolutePosition() ?? Vector3.Zero();
      this.preview.position.copyFrom(target.subtract(this.preview.getDirection(Vector3.Forward()).scale(this.game.sizes.follow)));
      this.preview.orthoTop = size; this.preview.orthoBottom = -size; this.preview.orthoLeft = -size * PORTRAIT; this.preview.orthoRight = size * PORTRAIT;
      if (this.scene.activeCameras?.length !== 2 || this.scene.activeCameras[0] !== sc) this.scene.activeCameras = [sc, this.preview];
    } else if (this.scene.activeCameras?.length) this.scene.activeCameras = [];
  }

  /** the Lighting tab changed the sun's euler: turn the light node to match (it then saves with the layout) */
  sunFromEuler(): boolean {
    const n = this.node(this.sunPath), e = this.layout.render.light.euler;
    if (!n || (n.rotationQuaternion && eulerOf(n.rotationQuaternion).every((v, i) => Math.abs(v - e[i]) < 0.005))) return false;
    n.rotationQuaternion = Quaternion.FromEulerAngles(e[0] * DEG, e[1] * DEG, e[2] * DEG);
    this.lastSun = n.rotationQuaternion.clone(); // already applied by the Lighting tab
    return true;
  }
}
