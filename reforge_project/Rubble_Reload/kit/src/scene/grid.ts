// Kit. A world grid drawn on a material (a gray-box's floor, Unreal's prototype grid): lines every `size` units in world
// space, so a block resized or moved in the editor keeps a true grid and every cell is a metre (size 1) whatever the mesh's
// UVs. Drawn on the face's own plane (the floor's top on x–z, a wall facing x on z–y, one facing z on x–y), `width` units
// wide, darkening the colour to `shade` of it; every `major`-th line twice as wide (0: none). No texture: the lines are
// computed per pixel and kept a pixel wide at least when far, faded instead of flickering. A material has it when its
// definition has `grid` (materials.json): `{ "size": 1, "width": 0.02, "shade": 0.8, "major": 5 }`.
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { Material } from "@babylonjs/core/Materials/material";
import type { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";

/** a material's grid (materials.json `grid`) */
export interface GridDef { size?: number; width?: number; shade?: number; major?: number }

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

export class GridPlugin extends MaterialPluginBase {
  size = 1; width = 0.02; shade = 0.8; major = 0;

  constructor(material: Material, def: GridDef) {
    // after the toon plugin (200): the lines darken the lit colour, ambient included
    super(material, "Grid", 300, { PKGRID: false });
    this.set(def);
    this._enable(true);
  }
  set(def: GridDef) {
    this.size = Math.max(0.01, num(def.size, 1)); this.width = Math.max(0, num(def.width, 0.02));
    this.shade = Math.min(1, Math.max(0, num(def.shade, 0.8))); this.major = Math.max(0, Math.round(num(def.major, 0)));
  }

  override getClassName() { return "GridPlugin"; }
  override prepareDefines(defines: MaterialDefines) { defines.PKGRID = true; }

  override getUniforms() {
    return { ubo: [{ name: "pkGrid", size: 4, type: "vec4" }], fragment: "#ifdef PKGRID\nuniform vec4 pkGrid;\n#endif" };
  }
  override bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat4("pkGrid", this.size, this.width, this.shade, this.major); }

  override getCustomCode(shaderType: string) {
    if (shaderType !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
#ifdef PKGRID
// how much of a line covers this pixel along one axis: lines at every multiple of the cell, w units wide, at least a
// pixel wide (fwidth), fading where a pixel is wider than the line so far lines do not flicker
float pkGridLine(float v, float w) {
  float d = abs(fract(v / pkGrid.x - 0.5) - 0.5) * pkGrid.x, px = max(fwidth(v), 1e-4);
  float lw = max(w * 0.5, px * 0.5);
  return (1. - smoothstep(lw - px * 0.5, lw + px * 0.5, d)) * min(1., w / px);
}
float pkGridAt(vec2 p, float w) { return max(pkGridLine(p.x, w), pkGridLine(p.y, w)); }
#endif`,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
#ifdef PKGRID
{
  vec3 an = abs(normalW);
  vec2 gp = an.y >= max(an.x, an.z) ? vPositionW.xz : (an.x >= an.z ? vPositionW.zy : vPositionW.xy);
  float line = pkGridAt(gp, pkGrid.y);
  if (pkGrid.w > 0.5) line = max(line, pkGridAt(gp / pkGrid.w, pkGrid.y * 2. / pkGrid.w));
  color.rgb *= mix(1., pkGrid.z, line);
}
#endif`,
    };
  }
}
