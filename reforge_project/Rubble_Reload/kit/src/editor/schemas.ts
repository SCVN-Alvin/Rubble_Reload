// Kit. How the Effects and Lighting tabs show the kit's own data formats (fields.ts's FieldSchema): Unity's inspector names,
// sections, slider ranges and hints. The data keeps its keys; a range only guides the slider (a value outside it widens it).
import type { FieldSchema } from "./fields";
import { shapeOf, type BurstDef } from "../fx/effectdata";

const is = (o: Record<string, unknown>, ...types: string[]) => types.includes(shapeOf(o as unknown as BurstDef));
/** a shape picked: the keys it needs filled (from Unity's defaults), the others' taken out */
function setShape(o: Record<string, unknown>, v: string) {
  delete o.up; // older data's Hemisphere: the dropdown says it now
  if (v === "cone") o.cone ??= 25; else delete o.cone;
  if (v === "box") o.box ??= [2, 1, 2]; else delete o.box;
  if (v === "circle") o.arc ??= 360; else delete o.arc;
  if (v === "sphere" || v === "hemisphere") delete o.dir; else o.dir ??= [0, 1, 0];
}

/** a burst of effects.json (fx/effectdata.ts BurstDef, the older format): its names when options are compared (diffview.ts) */
export const BURST: FieldSchema = {
  count: { section: "Emission", label: "Count", min: 1, max: 100, hint: "particles per burst" },
  height: { label: "Height", min: 0, max: 5, hint: "the burst starts this far above the point it is fired at (units)" },
  capacity: { label: "Max Particles", min: 1, max: 500, hint: "the most alive at once" },
  // Unity's Shape module, always shown: the dropdown says which one, its own rows follow (older data: shapeOf)
  shape: {
    section: "Shape", label: "Shape", fallback: (o) => shapeOf(o as unknown as BurstDef), set: setShape,
    options: [["sphere", "Sphere"], ["hemisphere", "Hemisphere"], ["cone", "Cone"], ["box", "Box"], ["circle", "Circle"], ["edge", "Edge"]],
    hint: "where particles start and which way they go; the yellow wire in the view shows it",
  },
  radius: { label: "Radius", min: 0, max: 5, when: (o) => is(o, "sphere", "hemisphere", "cone", "circle", "edge"), hint: "Sphere / Hemisphere / Cone: the ball they start in; Circle: the disc; Edge: half the line (units)" },
  cone: { label: "Angle (°)", min: 0, max: 90, when: (o) => is(o, "cone"), hint: "the cone's half angle around the axis: 0 a straight jet, 90 a flat fan" },
  box: { label: "Box Size", when: (o) => is(o, "box"), hint: "x y z (units): they start anywhere inside it and go along the axis" },
  arc: { label: "Arc (°)", min: 0, max: 360, when: (o) => is(o, "circle"), hint: "how much of the circle: 360 a full ring, 180 half; they go outward" },
  dir: { label: "Axis", when: (o) => is(o, "cone", "box", "circle", "edge"), hint: "the shape's axis, x y z (0 1 0 straight up), turned with the FX object" },
  up: { hide: true },
  life: { section: "Particles", label: "Lifetime (s)", hint: "random between the two (seconds)" },
  size: { label: "Size", hint: "random between the two (units)" },
  power: { label: "Speed", hint: "random between the two (units per second)" },
  gravity: { label: "Gravity", min: -2, max: 2, hint: "a multiple of g; negative rises" },
  tex: { section: "Look", label: "Texture" },
  color1: { label: "Color A", hint: "each particle's colour is picked between A and B; the number is alpha (Color over Lifetime replaces them)" },
  color2: { label: "Color B", hint: "each particle's colour is picked between A and B; the number is alpha (Color over Lifetime replaces them)" },
  add: { label: "Additive", hint: "adds light (glows) instead of covering what is behind" },
  // the older format's module keys (effects.json's effects, compared side by side)
  awake: { label: "Play On Awake", hint: "an FX object's loop starts with the game; unticked, the game's code starts it" },
  rate: { label: "Rate over Time", min: 0, max: 100, hint: "particles per second while the effect is started: it loops (Start / Stop) instead of bursting once" },
  scaleY: { label: "Height ×", hint: "each particle's height as a multiple of its size, random between the two" },
  spin: { label: "Angular Velocity (°/s)", hint: "each particle starts at a random angle and turns at a speed between the two (degrees per second)" },
  sizeCurve: { label: "Size", kind: "curve", hint: "a multiple of the start size over the particle's life" },
  colorGrad: { label: "Color", kind: "gradient", hint: "the colour over the particle's life: each particle is picked between A and B at every key; replaces Color A / B" },
  dead: { label: "End Color", hint: "the colour a particle fades to by the end of its life (without Color over Lifetime)" },
  limit: { label: "Speed Limit", hint: "the speed particles are slowed toward (min, max; units per second)" },
  damp: { label: "Dampen", min: 0, max: 1, hint: "the share of the speed over the limit taken away each frame" },
  sheet: { flat: true },
  "sheet.cols": { label: "Columns", min: 1, max: 8, hint: "cells across the texture" },
  "sheet.rows": { label: "Rows", min: 1, max: 8, hint: "cells down the texture" },
  "sheet.animate": { label: "Animate", hint: "ticked: each particle plays the cells over its life; unticked: it shows one cell picked at random" },
  stretch: { label: "Stretched Billboard", hint: "each particle is stretched along its velocity (sparks, streaks)" },
};


/** a camera move of effects.json (MoveDef): its timing and zoom */
export const MOVE: FieldSchema = {
  wait: { section: "Timing", label: "Delay (s)", min: 0, max: 3, hint: "before the camera leaves the player" },
  move: { label: "Move (s)", min: 0, max: 3, hint: "travel to the target" },
  hold: { label: "Hold (s)", min: 0, max: 5, hint: "time spent looking at the target" },
  back: { label: "Return (s)", min: 0, max: 3, hint: "travel back to the player" },
  zoom: { section: "View", label: "Zoom Out", min: 0, max: 10, hint: "how much wider the view gets at the target (camera size units)" },
};

/** the sun, layout.render.light: what the game reads; Unity's shadow biases are kept in the data but not used, so hidden */
/** the scene's wind (layout.render.wind, scene/wind.ts): what every swaying material bends in */
export const WIND: FieldSchema = {
  strength: { label: "Strength", min: 0, max: 0.5, hint: "the steady bend at a plant's top (a share of its height, about)" },
  gust: { label: "Gust", min: 0, max: 0.5, hint: "what a gust adds; gusts come and go across the field" },
  speed: { label: "Speed", min: 0, max: 5, hint: "how fast the plants sway" },
  direction: { label: "Direction (°)", min: 0, max: 360, hint: "the way it blows over the ground, as Unity turns an object about y (0 toward +z, 90 toward +x)" },
};
export const LIGHT: FieldSchema = {
  euler: { label: "Rotation (°)", hint: "the sun's direction, x y z in degrees as in Unity" },
  color: { label: "Color" },
  intensity: { label: "Intensity", min: 0, max: 3 },
  shadowStrength: { label: "Shadow Strength", min: 0, max: 1, hint: "0 no shadow … 1 full" },
  shadowBias: { hide: true },
  shadowNormalBias: { hide: true },
};
