// Kit. Shots' tracers as XP Hero 008's / 009's guided bullets draw them: behind each shot an additive wedge (its head
// `width` u across the view, fading to the tail along `gradient_vertical`), and around it an additive glow card (`glowW`
// across the view, `glowL` along the flight, a little ahead of the shot). Thin instances: one draw each for every shot
// of a colour in flight. The Turret component fills one per colour every frame (systems/components.ts).
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";

export interface TracerLook { trailColor: Color3; width: number; glowColor: Color3; glowW: number; glowL: number }
/** one shot this frame: where it is, the way it flies (unit), how long its trail is (u) */
export interface TracerShot { p: Vector3; dir: Vector3; trail: number }

const MAX = 128, TMP = new Matrix();

export class Tracers {
  private trail: Mesh; private glow: Mesh | null = null;
  private tm = new Float32Array(16 * MAX); private gm = new Float32Array(16 * MAX);
  readonly shots: TracerShot[] = [];

  constructor(private scene: Scene, name: string, private look: TracerLook, gradient: Texture | null, glowTex: Texture | null) {
    // the wedge along local −z (length 1), 1 u wide at the head, 0 at the tail; v runs head → tail
    this.trail = new Mesh(`${name}:trails`, scene);
    const vd = new VertexData();
    vd.positions = [-0.5, 0, 0, 0.5, 0, 0, 0, 0, -1]; vd.indices = [0, 1, 2, 2, 1, 0]; vd.uvs = [0, 0, 1, 0, 0.5, 1];
    vd.applyToMesh(this.trail);
    const tmat = new StandardMaterial(`${name}:trail`, scene);
    tmat.disableLighting = true; tmat.emissiveColor = look.trailColor; tmat.alphaMode = Constants.ALPHA_ADD;
    if (gradient) { gradient.hasAlpha = true; tmat.opacityTexture = gradient; } tmat.backFaceCulling = false; tmat.disableDepthWrite = true;
    this.trail.material = tmat; this.trail.isPickable = false; this.trail.alwaysSelectAsActiveMesh = true;
    this.trail.thinInstanceSetBuffer("matrix", this.tm, 16, false); this.trail.thinInstanceCount = 0; this.trail.setEnabled(false);
    if (look.glowW > 0 && glowTex) {
      // the glow: a card across the view, its length along the flight
      this.glow = new Mesh(`${name}:glows`, scene);
      const gd = new VertexData();
      gd.positions = [-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5]; gd.indices = [0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0]; gd.uvs = [0, 0, 1, 0, 1, 1, 0, 1];
      gd.applyToMesh(this.glow);
      const gmat = new StandardMaterial(`${name}:glow`, scene);
      gmat.disableLighting = true; gmat.emissiveColor = look.glowColor; gmat.alphaMode = Constants.ALPHA_ADD;
      glowTex.hasAlpha = true; gmat.opacityTexture = glowTex; gmat.backFaceCulling = false; gmat.disableDepthWrite = true;
      this.glow.material = gmat; this.glow.isPickable = false; this.glow.alwaysSelectAsActiveMesh = true;
      this.glow.thinInstanceSetBuffer("matrix", this.gm, 16, false); this.glow.thinInstanceCount = 0; this.glow.setEnabled(false);
    }
  }

  /** draw this frame's shots (then cleared for the next frame's) */
  flush() {
    const cam = this.scene.activeCamera; if (!cam) return;
    const view = cam.getDirection(Vector3.Forward()), L = this.look;
    let n = 0;
    for (const s of this.shots) {
      if (n >= MAX) break;
      const side = Vector3.Cross(s.dir, view); if (side.lengthSquared() < 1e-8) continue; side.normalize();
      const sw = side.scale(L.width), up = Vector3.Cross(sw, s.dir).normalize(), back = s.dir.scale(-Math.max(0.01, s.trail));
      // columns: x = across, y = up, z = toward the head (local −z runs to the tail), then the shot's place
      Matrix.FromValuesToRef(sw.x, sw.y, sw.z, 0, up.x, up.y, up.z, 0, -back.x, -back.y, -back.z, 0, s.p.x, s.p.y, s.p.z, 1, TMP);
      TMP.copyToArray(this.tm, n * 16);
      if (this.glow) {
        const gs = side.scale(L.glowW), gl = s.dir.scale(L.glowL), gn = Vector3.Cross(gs, gl).normalize(), gc = s.p.add(s.dir.scale(0.216));
        Matrix.FromValuesToRef(gs.x, gs.y, gs.z, 0, gn.x, gn.y, gn.z, 0, gl.x, gl.y, gl.z, 0, gc.x, gc.y, gc.z, 1, TMP);
        TMP.copyToArray(this.gm, n * 16);
      }
      n++;
    }
    this.shots.length = 0;
    this.trail.thinInstanceCount = n; this.trail.setEnabled(n > 0); if (n) this.trail.thinInstanceBufferUpdated("matrix");
    if (this.glow) { this.glow.thinInstanceCount = n; this.glow.setEnabled(n > 0); if (n) this.glow.thinInstanceBufferUpdated("matrix"); }
  }
}
