// Kit. Dev only: a character's skeleton in the Scene view (Unity's Bone Renderer) and its IK handles.
// - The Bones menu: Off, Joints (a line from each bone to the bones under it, a ball at each joint) or Bones (Unity's
//   octahedral bones from each joint to the next, small joints); kept in this browser. Shown while the character's object,
//   its skinned mesh or one of its bones is selected, following a clip's pose; the chosen bone's joint orange. A click on a
//   joint selects that bone (FK: the editor gives it the rotate tool).
// - IK, as Unity's Animation Rigging (Two Bone IK Constraint): on each hand and foot (each limb's end: two bones above
//   it) a yellow Target, before its elbow or knee a violet Hint. A click selects one: the Move gizmo on it (its arrows and
//   planes); dragged (the gizmo, or the Target or Hint itself), the limb follows at once: the upper and middle bones turn
//   so the end reaches the Target, the middle joint bending toward the Hint. At the drag's end the bones it turned are
//   handed to the editor as one move: keyed with Record in the Animation window, else a pose in the edit view only.
//   The Targets stay where they are while the body moves (Unity's: they are objects of their own): a bone above a limb
//   turned or moved by the editor's gizmo (the hips lowered), the feet keep their place and their turn, the knees bend;
//   a Target the director has dragged holds too; the hands otherwise follow the body (their Targets on the chest).
// Scene view only (the helper layer, drawn last over the model), never in the game.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { LinesMesh } from "@babylonjs/core/Meshes/linesMesh";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateLineSystem } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PositionGizmo } from "@babylonjs/core/Gizmos/positionGizmo";
import type { UtilityLayerRenderer } from "@babylonjs/core/Rendering/utilityLayerRenderer";
import { readTRS, type TRS } from "./serialize";
import { IK_LIMBS, type RigFile } from "./humanoid";
import { solveTwoBone, turnToward } from "../scene/ik";

/** drawn after everything else, the depth cleared first: the skeleton shows through the model */
const GROUP = 3;
const KEY = "pk-edit-bones";

export type BoneStyle = "joints" | "bones" | "off";
export const BONE_STYLES: [BoneStyle, string][] = [["joints", "Bones: Joints"], ["bones", "Bones: Shapes"], ["off", "Bones: Off"]];

export interface BonesView {
  /** the character whose skeleton shows (its skinned node's path), or none; `chosen`: the bone lit */
  show(character: string | null, chosen: string | null): void;
  style(): BoneStyle;
  setStyle(s: BoneStyle): void;
  /** an IK drag is going on */
  busy(): boolean;
  /** hidden while a clip plays in a preview (the Animation window's ▶, the Animator's or the Live window's Preview, a
   * timeline): the skeleton drawn over the moving character hid the motion (the workflow recording); back when it stops */
  quiet(on: boolean): void;
  /** a limb's bones by its end's path (the character shown): its upper and middle bones */
  limbPaths(end: string): { up: string; mid: string } | null;
  /** drawn again from the character's rig (a rig set up, changed or removed) */
  reset(): void;
  /** test hook: a limb's end dragged to a world point (as a handle's drag does); the moves handed to `onIk` */
  dragIk(endPath: string, to: Vector3): boolean;
  /** the ends with an IK handle now */
  ikEnds(): string[];
  /** a Target or a Hint is selected (its own Move gizmo: the editor's stays off) */
  ikActive(): boolean;
  /** the pointer is on the IK gizmo, or the last press was a Target's or Hint's (the edit mode's click and box leave
   * it alone: Babylon still reports that press's tap) */
  ikHovered(): boolean;
  /** a bone of the character shown is about to be moved by the editor's gizmo: the limbs that hold their Targets
   * (the feet, and any Target dragged) noted; `hold` each frame of the drag re-solves them, `holdEnd` hands their moves */
  holdStart(path: string): void;
  hold(): void;
  holdEnd(): { path: string; before: TRS; after: TRS }[];
  /** test hook: the IK object selected (its limb's end bone, which) */
  ikSelected(): { end: string; kind: "target" | "hint" } | null;
}

// (Two Bone IK and its turn: scene/ik.ts, the game's Foot IK uses them too)
export { solveTwoBone } from "../scene/ik";

export function bonesView(scene: Scene, bones: () => Map<string, { node: TransformNode; character: string }>, layer: number, o: {
  canvas: HTMLCanvasElement; camera: () => Camera; game: () => boolean;
  /** a drag of an IK handle ended: the bones it turned, before and after */
  onIk: (moves: { path: string; before: TRS; after: TRS }[], info?: { end: string; kind: "target" | "hint" }) => void;
  /** a Target or Hint selected or let go (the editor's own gizmo off while one is; its line in the status bar); the
   * editor's selection is left as it is: a bone selected would start its clip's preview, whose end puts the pose back */
  ikChanged?: (sel: { end: string; kind: "target" | "hint" } | null) => void;
  /** the gizmos' layer (the editor's, made after this view: asked for at the first IK selection) */
  gizmoLayer: () => UtilityLayerRenderer;
  /** the gizmos' size (the editor's: a fixed size on screen) */
  gizmoScale?: () => number;
  /** an IK drag begins or ends (the editor holds the clip still meanwhile: Adjust) */
  dragState?: (on: boolean) => void;
  /** the character's rig (assets/models/<rig>.rig.json), if it has one: its IK limbs by their humanoid parts */
  rigOf?: (character: string) => RigFile | null;
}): BonesView {
  let style: BoneStyle = "joints";
  try { const v = localStorage.getItem(KEY); if (v === "bones" || v === "off") style = v; } catch { /* default */ }
  scene.setRenderingAutoClearDepthStencil(GROUP, true, true, false);
  const mat = (name: string, c: Color3) => { const m = new StandardMaterial(name, scene); m.disableLighting = true; m.emissiveColor = c; m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black(); return m; };
  const BLUE = new Color3(0.35, 0.75, 1), WHITE = new Color3(0.92, 0.94, 0.96);
  const jointMat = mat("edit:bone-joint", BLUE), chosenMat = mat("edit:bone-chosen", new Color3(1, 0.62, 0.15)), ikMat = mat("edit:ik", new Color3(1, 0.85, 0.15)), ikChosenMat = mat("edit:ik-chosen", new Color3(1, 0.45, 0.1)), hintMat = mat("edit:ik-hint", new Color3(0.72, 0.45, 1));
  const helper = (m: Mesh, pickable: boolean) => { m.layerMask = layer; m.renderingGroupId = GROUP; m.isPickable = pickable; return m; };
  const master = helper(CreateSphere("edit:bone-joint", { diameter: 1, segments: 8 }, scene), false);
  master.material = jointMat; master.setEnabled(false); master.scaling.setAll(0); // drawn too (enabled for its instances): at no size
  const lit = helper(CreateSphere("edit:bone-joint-lit", { diameter: 1, segments: 8 }, scene), true);
  lit.material = chosenMat; lit.setEnabled(false);
  type Limb = { end: number; mid: number; up: number; handle: Mesh; hint: Mesh; bend: Vector3 | null; foot: boolean; pinned: Vector3 | null };
  type IkKind = "target" | "hint";
  let cur: { forward: Vector3 | null; character: string; list: { path: string; node: TransformNode; parent: number }[]; joints: InstancedMesh[]; lines: LinesMesh | null; lineStyle: BoneStyle; size: number; chosen: number; limbs: Limb[] } | null = null;
  let dragging: { limb: Limb; kind: IkKind; pole: Vector3; target: Vector3; before: { path: string; node: TransformNode; before: TRS }[]; plane: { p: Vector3; n: Vector3 } } | null = null;
  /** the Target or Hint selected */
  let ikSel: { limb: Limb; kind: IkKind } | null = null, gizmo: PositionGizmo | null = null, tookPress = false;
  /** the limbs holding their Targets while a bone above them is dragged */
  let held: { limb: Limb; target: Vector3; toe: { i: number; off: Vector3 } | null; before: { path: string; node: TransformNode; before: TRS }[] }[] = [];

  const clear = () => {
    if (!cur) return;
    for (const j of cur.joints) j.dispose();
    for (const l of cur.limbs) { l.handle.dispose(); l.hint.dispose(); }
    unselectIk();
    cur.lines?.dispose();
    lit.setEnabled(false); master.setEnabled(false);
    cur = null;
  };
  const pos = (i: number) => cur!.list[i].node.getAbsolutePosition();
  const pos2 = (list: { node: TransformNode }[], i: number) => list[i].node.getAbsolutePosition();
  /** Joints: a line per bone; Bones: Unity's octahedron from the joint to the next (a ring a sixth of the way along) */
  const segments = (): Vector3[][] => {
    const out: Vector3[][] = [];
    cur!.list.forEach((b, i) => {
      if (b.parent < 0) return;
      const p = pos(b.parent).clone(), c = pos(i).clone();
      if (cur!.lineStyle !== "bones") { out.push([p, c]); return; }
      const d = c.subtract(p), len = d.length(); if (len < 1e-6) return;
      const dir = d.scale(1 / len), e1 = Vector3.Cross(dir, Math.abs(dir.y) < 0.9 ? Vector3.Up() : Vector3.Right()).normalize(), e2 = Vector3.Cross(dir, e1).normalize();
      const w = len * 0.1, mid = p.add(dir.scale(len * 0.16));
      const ring = [e1, e2, e1.scale(-1), e2.scale(-1)].map((e) => mid.add(e.scale(w)));
      for (let k = 0; k < 4; k++) out.push([p, ring[k]], [ring[k], c], [ring[k], ring[(k + 1) % 4]]);
    });
    return out;
  };
  const makeLines = () => {
    cur!.lines?.dispose();
    cur!.lineStyle = style;
    const l = CreateLineSystem("edit:bones", { lines: segments(), updatable: true }, scene);
    l.color = style === "bones" ? WHITE : BLUE; helper(l as unknown as Mesh, false);
    cur!.lines = l;
  };
  let hushed = false, shownHushed: boolean | null = null;
  scene.onBeforeRenderObservable.add(() => {
    if (!cur) { shownHushed = null; return; }
    if (cur.lineStyle !== style) { makeLines(); shownHushed = null; } // the style changed: another shape
    if (shownHushed !== hushed) {
      shownHushed = hushed;
      for (const j of cur.joints) j.isVisible = !hushed;
      for (const l of cur.limbs) { l.handle.isVisible = !hushed; l.hint.isVisible = !hushed; }
      if (cur.lines) cur.lines.isVisible = !hushed;
      lit.isVisible = !hushed;
    }
    if (hushed) return;
    const js = style === "bones" ? cur.size * 0.55 : cur.size;
    cur.list.forEach((b, i) => {
      const p = b.node.getAbsolutePosition();
      if (i === cur!.chosen) { lit.position.copyFrom(p); lit.scaling.setAll(js * 1.4); }
      const j = cur!.joints[i]; j.position.copyFrom(p); j.scaling.setAll(js);
    });
    if (gizmo && o.gizmoScale) gizmo.scaleRatio = o.gizmoScale();
    for (const l of cur.limbs) {
      if (!dragging || dragging.limb !== l) { l.handle.position.copyFrom(pos(l.end)); l.hint.position.copyFrom(hintPoint(l)); }
      l.handle.scaling.setAll(cur.size * 1.7); l.hint.scaling.setAll(cur.size * 1.3);
      l.handle.material = ikSel?.limb === l && ikSel.kind === "target" ? ikChosenMat : ikMat;
      l.hint.material = ikSel?.limb === l && ikSel.kind === "hint" ? ikChosenMat : hintMat;
    }
    if (cur.lines) CreateLineSystem("edit:bones", { lines: segments(), instance: cur.lines }, scene);
  });

  // ---- IK: a handle dragged on the plane through it facing the camera
  const ray = (e: PointerEvent) => { const r = o.canvas.getBoundingClientRect(); return scene.createPickingRay(e.clientX - r.left, e.clientY - r.top, Matrix.Identity(), o.camera()); };
  const onPlane = (e: PointerEvent, pl: { p: Vector3; n: Vector3 }) => {
    const rr = ray(e), den = Vector3.Dot(rr.direction, pl.n); if (Math.abs(den) < 1e-6) return null;
    const t = Vector3.Dot(pl.p.subtract(rr.origin), pl.n) / den; return t > 0 ? rr.origin.add(rr.direction.scale(t)) : null;
  };
  /** where a limb's Hint sits: before its middle joint, on the side it bends (straight: the side it bent last) */
  const hintPoint = (l: Limb) => {
    const a = pos(l.up), b = pos(l.mid), c = pos(l.end), len = Vector3.Distance(a, b) + Vector3.Distance(b, c);
    const ac = c.subtract(a), dir = ac.length() > 1e-9 ? ac.normalize() : Vector3.Up();
    let off = b.subtract(a); off = off.subtract(dir.scale(Vector3.Dot(off, dir)));
    if (off.length() > len * 0.02) l.bend = off.normalize();
    // a straight limb never bent yet: a knee forward (where the toes point), an elbow back; else any side
    const fw = cur!.forward ? cur!.forward.subtract(dir.scale(Vector3.Dot(cur!.forward, dir))) : null;
    const side = l.bend ?? (fw && fw.length() > 0.1 ? fw.normalize().scale(l.foot ? 1 : -1) : Vector3.Cross(dir, Math.abs(dir.y) < 0.9 ? Vector3.Up() : Vector3.Right()).normalize());
    return b.add(side.scale(len * 0.4));
  };
  const startIk = (limb: Limb, kind: IkKind, at: Vector3) => {
    const c = cur!;
    o.dragState?.(true);
    dragging = { limb, kind, pole: hintPoint(limb).clone(), target: pos(limb.end).clone(), before: [limb.up, limb.mid, limb.end].map((i) => ({ path: c.list[i].path, node: c.list[i].node, before: readTRS(c.list[i].node) })), plane: { p: at.clone(), n: o.camera().getForwardRay().direction.clone() } };
  };
  /** the Target dragged to `to` (the limb reaches it, bending toward the Hint), or the Hint (the limb's end kept) */
  const moveIk = (to: Vector3) => {
    if (!dragging || !cur) return;
    const { limb } = dragging, [a, b, c] = [limb.up, limb.mid, limb.end].map((i) => cur!.list[i].node);
    if (dragging.kind === "target") { solveTwoBone(a, b, c, to, dragging.pole); limb.handle.position.copyFrom(to); }
    else { solveTwoBone(a, b, c, dragging.target, to); limb.hint.position.copyFrom(to); }
  };
  const endIk = () => {
    if (!dragging) return;
    o.dragState?.(false);
    if (dragging.kind === "target") dragging.limb.pinned = pos(dragging.limb.end).clone(); // its Target stays there now
    const moves = dragging.before.map((b) => ({ path: b.path, before: b.before, after: readTRS(b.node) }))
      .filter((m) => m.before.rot.some((v, i) => Math.abs(v - m.after.rot[i]) > 1e-6));
    const info = { end: cur!.list[dragging.limb.end].path, kind: dragging.kind };
    dragging = null;
    if (moves.length) o.onIk(moves, info);
  };
  // the selected Target's or Hint's own Move gizmo (Unity's W on an IK target): arrows and planes; its drag poses the limb
  const ikGizmo = () => {
    if (gizmo) return gizmo;
    const g = new PositionGizmo(o.gizmoLayer());
    g.planarGizmoEnabled = true; g.updateGizmoRotationToMatchAttachedMesh = false;
    const held = () => (ikSel ? (ikSel.kind === "target" ? ikSel.limb.handle : ikSel.limb.hint) : null);
    g.onDragStartObservable.add(() => { const m = held(); if (ikSel && m) startIk(ikSel.limb, ikSel.kind, m.position); });
    g.onDragObservable.add(() => { const m = held(); if (m) moveIk(m.position.clone()); });
    g.onDragEndObservable.add(() => endIk());
    return (gizmo = g);
  };
  function unselectIk() { if (!ikSel) return; ikSel = null; if (gizmo) gizmo.attachedNode = null; o.ikChanged?.(null); }
  const selectIk = (limb: Limb, kind: IkKind) => {
    ikSel = { limb, kind };
    ikGizmo().attachedNode = kind === "target" ? limb.handle : limb.hint;
    o.ikChanged?.({ end: cur!.list[limb.end].path, kind });
  };
  /** the press is on the IK gizmo (picked here: Babylon's hover is not always set yet at the press) */
  const onGizmo = (x: number, y: number) => {
    if (!gizmo?.attachedNode) return false;
    if (gizmo.isHovered) return true;
    const parts = [gizmo.xGizmo, gizmo.yGizmo, gizmo.zGizmo, gizmo.xPlaneGizmo, gizmo.yPlaneGizmo, gizmo.zPlaneGizmo].map((g) => (g as unknown as { _rootMesh: TransformNode })._rootMesh);
    const ul = o.gizmoLayer().utilityLayerScene;
    return !!ul.pick(x, y, (m) => m.isEnabled() && parts.some((p) => m.isDescendantOf(p)), false, o.camera())?.hit;
  };
  o.canvas.addEventListener("pointerdown", (e) => {
    tookPress = false;
    if (e.button !== 0 || !cur || style === "off" || o.game() || !cur.limbs.length) return;
    const r = o.canvas.getBoundingClientRect();
    // a Target or Hint under the pointer first (small, picked exactly), else the selected one's gizmo (Babylon drags it)
    const hit = scene.pick(e.clientX - r.left, e.clientY - r.top, (m) => (m.name.startsWith("edit:ik:") || m.name.startsWith("edit:ikhint:")) && m.isEnabled(), false, o.camera());
    if (!hit?.hit || !hit.pickedMesh) { if (onGizmo(e.clientX - r.left, e.clientY - r.top)) tookPress = true; return; } // the gizmo's drag: no box, no click
    const limb = cur.limbs.find((l) => l.handle === hit.pickedMesh || l.hint === hit.pickedMesh); if (!limb) return;
    const kind: IkKind = limb.hint === hit.pickedMesh ? "hint" : "target";
    e.stopImmediatePropagation(); e.preventDefault(); tookPress = true; // the Target's or Hint's: not a click through it, a box or the camera's
    // pressed: selected (its gizmo); dragged as it is too, the limb following
    selectIk(limb, kind);
    startIk(limb, kind, hit.pickedPoint ?? (kind === "target" ? limb.handle.position : limb.hint.position));
    const mv = (m: PointerEvent) => { const to = dragging && onPlane(m, dragging.plane); if (to) moveIk(to); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); endIk(); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  }, true);

  const view: BonesView = {
    show(character, chosen) {
      if (!character || style === "off") { clear(); return; }
      if (cur?.character !== character) {
        clear();
        const all = [...bones()].filter(([, b]) => b.character === character);
        if (!all.length) return;
        const idx = new Map(all.map(([, b], i) => [b.node, i]));
        const list = all.map(([path, b]) => {
          let up = b.node.parent as TransformNode | null, parent = -1;
          for (; up; up = up.parent as TransformNode | null) if (idx.has(up)) { parent = idx.get(up)!; break; }
          return { path, node: b.node, parent };
        });
        // the joints' size: a fortieth of the skeleton's size
        const ps = list.map((b) => b.node.getAbsolutePosition()), span = (k: "x" | "y" | "z") => Math.max(...ps.map((p) => p[k])) - Math.min(...ps.map((p) => p[k]));
        const size = Math.max(0.01, Math.max(span("x"), span("y"), span("z")) / 40);
        master.setEnabled(true);
        const joints = list.map((b) => {
          const j = master.createInstance(`edit:bone:${b.path}`);
          j.layerMask = layer; j.renderingGroupId = GROUP; j.isPickable = true; j.metadata = { path: b.path };
          return j;
        });
        // the limbs: the rig's (its humanoid parts, the limbs it gives IK: none with FK only); without a rig, a hand or a
        // foot (by name) with two bones above it, else the skeleton's ends (a bear's paws), at most 8
        const kids = list.map((_, i) => list.filter((b) => b.parent === i).length);
        const name = (i: number) => list[i].path.split("/").pop()!;
        const chain = (i: number) => (list[i].parent >= 0 && list[list[i].parent].parent >= 0 ? { end: i, mid: list[i].parent, up: list[list[i].parent].parent } : null);
        const ys = list.map((_, i) => pos2(list, i).y), low = Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * 0.25;
        const rig = o.rigOf?.(character) ?? null;
        let chains: { end: number; mid: number; up: number; foot: boolean }[];
        if (rig) {
          const at = (n?: string) => (n === undefined ? -1 : list.findIndex((b) => b.node.name === n));
          chains = rig.ik.flatMap((end) => { const L = IK_LIMBS.find((x) => x.end === end); return L ? [{ end: at(rig.humanoid[L.end]), mid: at(rig.humanoid[L.mid]), up: at(rig.humanoid[L.up]), foot: L.foot }] : []; })
            .filter((c) => c.end >= 0 && c.mid >= 0 && c.up >= 0);
        } else {
          let ends = list.map((_, i) => i).filter((i) => /(hand|foot|wrist|ankle|paw)$/i.test(name(i)) && chain(i));
          if (!ends.length) ends = list.map((_, i) => i).filter((i) => kids[i] === 0 && chain(i)).slice(0, 8);
          // the feet: by name, else (a bear's paws) the ends in the skeleton's lowest quarter
          chains = ends.map((i) => ({ ...chain(i)!, foot: /(foot|ankle|toe)/i.test(name(i)) || (!/(hand|wrist)/i.test(name(i)) && ys[i] <= low) }));
        }
        const limbs = chains.map((c) => {
          const i = c.end;
          const h = helper(CreateBox(`edit:ik:${list[i].path}`, { size: 1 }, scene), true);
          h.material = ikMat; h.metadata = { path: list[i].path };
          const hn = helper(CreateSphere(`edit:ikhint:${list[i].path}`, { diameter: 1, segments: 8 }, scene), true);
          hn.material = hintMat; hn.metadata = { path: list[i].path };
          return { ...c, handle: h, hint: hn, bend: null, pinned: null } as Limb;
        });
        // the character's forward: where its toes point (a foot's bone to the one under it), level
        let fwd: Vector3 | null = null;
        for (const l of limbs.filter((x) => x.foot)) {
          const toe = list.findIndex((b) => b.parent === l.end); if (toe < 0) continue;
          const d = pos2(list, toe).subtract(pos2(list, l.end)); d.y = 0;
          if (d.length() > 1e-6) fwd = (fwd ?? Vector3.Zero()).add(d.normalize());
        }
        cur = { forward: fwd && fwd.length() > 1e-6 ? fwd.normalize() : null, character, list, joints, lines: null, lineStyle: style, size, chosen: -1, limbs };
        makeLines();
      }
      const c = cur!;
      c.chosen = chosen ? c.list.findIndex((b) => b.path === chosen) : -1;
      lit.setEnabled(c.chosen >= 0); lit.metadata = c.chosen >= 0 ? { path: c.list[c.chosen].path } : null;
      unselectIk(); // a selection (a joint, an object, none): the Target or Hint is let go
    },
    reset: () => clear(),
    busy: () => !!dragging,
    quiet(on) { hushed = on; },
    limbPaths(end) { const l = cur?.limbs.find((x) => cur!.list[x.end].path === end); return l ? { up: cur!.list[l.up].path, mid: cur!.list[l.mid].path } : null; },
    style: () => style,
    setStyle(s) { style = s; try { localStorage.setItem(KEY, s); } catch { /* this page only */ } if (s === "off") clear(); },
    dragIk(endPath, to) {
      const limb = cur?.limbs.find((l) => cur!.list[l.end].path === endPath); if (!limb) return false;
      startIk(limb, "target", pos(limb.end).clone()); moveIk(to); endIk(); return true;
    },
    ikEnds: () => (cur ? cur.limbs.map((l) => cur!.list[l.end].path) : []),
    ikActive: () => !!ikSel,
    ikHovered: () => tookPress || !!gizmo?.isHovered,
    holdStart(path) {
      held = [];
      if (!cur) return;
      const moved = cur.list.find((b) => b.path === path)?.node; if (!moved) return;
      for (const l of cur.limbs) {
        const [a, b, c] = [l.up, l.mid, l.end].map((i) => cur!.list[i].node);
        // a limb holds when the bone moved is above it (not one of its own: that is the director turning the leg)
        if (moved === a || moved === b || moved === c || !a.isDescendantOf(moved)) continue;
        if (!l.foot && !l.pinned) continue;
        // its toe (the bone under the foot) keeps pointing where it points: the foot keeps its turn
        const toe = cur.list.findIndex((x) => x.parent === l.end);
        held.push({ limb: l, target: (l.pinned ?? pos(l.end)).clone(), toe: toe >= 0 ? { i: toe, off: pos(toe).subtract(pos(l.end)) } : null, before: [l.up, l.mid, l.end].map((i) => ({ path: cur!.list[i].path, node: cur!.list[i].node, before: readTRS(cur!.list[i].node) })) });
      }
    },
    hold() {
      for (const h of held) {
        const [a, b, c] = [h.limb.up, h.limb.mid, h.limb.end].map((i) => cur!.list[i].node);
        solveTwoBone(a, b, c, h.target, hintPoint(h.limb));
        if (h.toe) { cur!.list[h.toe.i].node.computeWorldMatrix(true); turnToward(c, pos(h.toe.i).clone(), pos(h.limb.end).add(h.toe.off)); }
      }
    },
    holdEnd() {
      // a turn too small to see (the solver re-reaching where the end already is) is not a move
      const out = held.flatMap((h) => h.before.map((b) => ({ path: b.path, before: b.before, after: readTRS(b.node) })))
        .filter((m) => m.before.rot.some((v, i) => Math.abs(v - m.after.rot[i]) > 1e-4));
      held = [];
      return out;
    },
    ikSelected: () => (ikSel && cur ? { end: cur.list[ikSel.limb.end].path, kind: ikSel.kind } : null),
  };
  return view;
}

/** the character a selection shows the skeleton of: a bone's, a skinned node's, or the object holding one */
export function characterOf(pn: { path: string; bone?: string; skinned?: true; source?: { skinned?: true }; children: { path: string; skinned?: true; source?: { skinned?: true } }[] } | null): string | null {
  if (!pn) return null;
  if (pn.bone) return pn.bone;
  if (pn.skinned || pn.source?.skinned) return pn.path;
  return pn.children.find((c) => c.skinned || c.source?.skinned)?.path ?? null;
}
