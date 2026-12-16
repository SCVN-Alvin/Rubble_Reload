---
name: layout-from-reference
description: Use when laying out or re-laying out this playable's map, camera and opening view (usually M2 "Map and player", or any milestone that moves counters, fields, nodes or the camera) — measuring the earlier playables it follows top-down, scaling their numbers to this game's actors, writing the plan into PLAN.md and assets/layout.json, and capturing the first frame in 9:16 portrait and landscape beside the reference frames. Not for UI-only or visual-polish changes.
---

# Layout from reference (D-047, D-043)

**Paths are relative to the project root** (the folder holding `PLAN.md`), never to this Skill's folder. Evidence goes to `evidence/<milestone>/` (e.g. `evidence/M2/`). `<preview>` is the preview address in the Studio's note.

**Commands:** every path written out; no `X=…` variables, `$…` or `$(…)`, no `node -e` or `python3 -c` (write a script in `tools/` instead: it runs without asking); `&&`, `;` and pipes into `head` or `grep` are fine when every part stays in the project or a folder the director handed over. Read files with the Read, Glob and Grep tools. Anything else stops for the director's permission (the Studio's S4 walk-through).

Follows `docs/VISUAL_GUIDELINES.md` §3.1 (top-down plan; G-7 borrowed numbers scaled, then measured), §3.2 (through the game camera), §3.3 (attention order), §9A (plan and opening-frame review), §12 (G-24 first screen) and `docs/PLAYABLE_GUIDELINES.md` §2A (space reserved for later unlocks), §3 (opening hook, first five seconds).

## 1. Which playables, which scene

**The approved board comes first** (M1B, D-230). When `evidence/M1B/board.json` exists, it is the layout's source:
every part its plan labels stands at its `at` (and `size`), in layout units, and the surfaces look as its frames show.
Measure the reference only for what the board does not place. A place you must move (it does not fit, a lane is blocked)
is said on the card with the board's place beside the new one, never moved silently.

From the brief, `PLAN.md` → Reading and the reference notes: the playables this one follows ("like LC006", "Playable003's look") and, when the concept shows a look, **the branch and scene that look comes from** (find it; match that one, not the nearest you know). Write them down: repo, branch @ commit, scene path.

## 2. Measure the reference top-down

**Start from the reference's plan.** The reference study (M0) drew it: `references/study/<ref>/map/` (or the game pack's
`studies/<ref>/map/`): `map-view.png` turned to the camera (the first frame upright), `map.png` in world axes, and
`map.md` with every group's extent, the labelled objects' centres and footprints, and the ground each first frame
covers. No plan yet (a reference the study did not cover)? Draw it:

```
node kit/ship/unity-scene.mjs --repo <repo> --ref <branch> --path <scene>.unity --out references/study/<ref>/unity --layout assets/layout.json
node kit/ship/unity-map.mjs --scene references/study/<ref>/unity/scene.json --repo <repo> --out references/study/<ref>/map --portrait <size> --landscape <size>
```

A footprint `map.md` lists as not trusted is checked against the stills. For a value the plan does not give (a script's
lane width, a queue's spacing), read the scene text: a GameObject's `Transform` holds `m_LocalPosition`,
`m_LocalRotation`, `m_LocalScale` and its parent (`m_Father`); a placed prefab's position is in its `PrefabInstance` →
`m_Modifications`; the camera's rig, `orthographic size` and follow distance are in `unity/scene.md` → Cameras. Its colliders are on the Hierarchy lines (box, sphere, capsule, mesh collider; `layer 6` the Wall layer): each becomes the kit's zone of the same type on that object (a mesh collider `type: "mesh"`, `convex` when it says so; a capsule with its `direction` and `center`). A wall's box or capsule line ends with its heights (`y bottom–top`) and "low" when this playable's player would pass it (stepped over, or cleared by a jump, which the Unity game may never have had), measured by its own Player Controller in `--layout` (its Max Step and Jump; none marked when it has no Ground, as walls then stop it at any height; `--jump`/`--step` to try other values; `scene.md` names the player it used); re-run it when the jump changes: a wall meant to keep the player in gets a taller collider, an invisible one over the low wall drawn. Our layout
uses Unity's units and axes (the starter's `assets/layout.json` camera is Unity's `[45, 45, 0]`). **No study of this
game to measure** (its pack has none, and the brief names no playable of it): start the camera from
`references/planning-notes.md` → "The top playables' cameras" (this game's own line, else the kind the brief's
genre is closest to): its pitch and yaw as `render.camera.euler` `[pitch, yaw, 0]`; a perspective kind its field of view as
`render.camera.fov`; an orthographic camera's size framed so the board's first-frame outline fills the portrait frame
(the size is half the outline's height in units); say so in `## Layout`, and never borrow another game's playable as
the reference (D-230: Rush Attack was compared with Bulldozer Master 006). A reference with a
**perspective** camera (its Cameras line says so, with a field of view): set `render.camera.fov` (and `fovLandscape` if
landscape differs) in the layout to its vertical field of view, and the sizes to the view's half height at the target
(its distance × tan(fov / 2)); the kit's camera then stands where the reference's does (D-127).

Measure, as a table in `PLAN.md` → `## Layout`: player start and facing; each counter, field, node, machine and queue (centre, size); travel lanes and the routes between them; where each later unlock appears; the camera (angle, sizes, distance); **the reference's player size** (a human's height, a vehicle's length). **And what surrounds the play area** (the plan's walls, fences, rocks, cliffs, water, road and decor): the play area never ends at an empty edge, and the decor is placed as the reference places it, by kind and distance, not invented.

**Read the plan with the reference's landscape stills open beside it** (`references/study/<ref>/play/shots/` or the
pack's `studies/<ref>/stills/`). The plan is drawn, not captured: it gives where things stand and how big they are, the
landscape stills (the widest view) show what that layout looks like through the game camera: the composition, how
the rocks, cliffs and fences frame the play area, what the player sees at the edges. Plan the layout from both.

**One-sided models keep their turn to the camera** (Will, S6: rocks made for one camera angle, their backs cut away,
were placed in our view and showed the hole, "a lot of times"). The plan's `map.md` → "One-sided models" lists every
rock, cliff, fence and prop whose faces leave a side open, the turn it is placed at **relative to the camera**, and
the turns each model is used at. Place each such model at one of the turns the reference uses it at, relative to *our*
camera (our camera's yaw plus the reference's turn vs camera), never with its open back toward the camera; a fence
segment open at both ends always meets the next one. A model the reference never uses one-sided is placed as freely as
the look allows. After every change to the layout:

```
node kit/check/open-sides.mjs
```

It frames the game's own camera: `render.camera.euler`, the sizes in `assets/config.json`, centred on the object the
camera follows. Exit 2 means it could not check (a placed model in no `.glb`, no camera): fix that, never read it as a
pass.

It reads `assets/layout.json` and the `.glb` files, and fails on an open back the camera looks into in the first frame
or when the camera follows the player near any pad, field, machine or vehicle; a back covered by another rock or a
back-to-back twin, or hung below the floor's edge, passes. A failure is fixed (turn the model as the reference does,
add the twin behind it, or move it out of view) before the milestone is handed over. Then look: stills of the build in
**landscape** as well as portrait, at the map's edges, beside the reference's.

When the new map is laid out, compare it with the reference **in numbers**: each object's centre and footprint in your
table beside the reference's in `map.md` (scaled as §3 says), and the ground the first frame covers. A top-down still of
the build (the kit's camera turned straight down through `pk.camera.camera`) beside `map-view.png` helps; it is not yet
tried on a kit build, so say Not Verified when you skip it.

## 3. Scale to our actors, then plan

Every borrowed distance, radius, spacing and free area is converted by the size of the actors here and there (ours ÷ theirs), never copied in world units (G-7; 003 lessons 25, 28, 30). In the table: reference value · ratio to its player · our value · our ratio. Reserve the space later unlocks need now (003 lesson 24), keep related elements together (a counter, its drop zone, queue, money pickup and path move as a group, §3.1), and say what the first frame must hold: the player, the current objective and its reward (D-047), at least two background objects (G-24).

## 4. Build the layout

Edit `assets/layout.json` (one node per line, as `kit/src/scene/layout-format.mjs` writes it); the director edits it in the editor too, so read `git diff assets/layout.json` first and never rewrite it whole. For many nodes, a project script `tools/layout-<name>.mjs` using `formatLayout` (run with `node tools/…`). Camera sizes in `assets/config.json`: `portraitDistance`, `landscapeDistance`, `cameraDistance`. Walls and triggers as zones (no physics).

## 5. Capture the first frame (9:16, both orientations)

Game time held at 0 so the opening is the opening (`?timeScale=0`, as `yarn budget` does):

```
node kit/capture/shot.mjs "<preview>?timeScale=0" evidence/<M>/first-portrait.png 3000 576 1024 2
node kit/capture/shot.mjs "<preview>?timeScale=0" evidence/<M>/first-landscape.png 3000 1024 576 2
node kit/capture/shot.mjs "<preview>?timeScale=0" evidence/<M>/first-tall.png 3000 390 844 2
node kit/capture/freeze.mjs <preview> evidence/<M>/rotate --sizes 576x1024,1024x576 --wait 2500
node kit/check/camera-sweep.mjs <preview> --size 576x1024
```

(`shot.mjs <url> <out.png> [waitMs] [cssW cssH dpr]`; freeze turns the same page from portrait to landscape, a live rotation; the sweep must report 0 near- or far-plane cuts, G-11.) Read every still. Check through the game camera (§3.2): the player identifiable, the current objective on screen or clearly guided, sizes and spacing right against the player (G-20), nothing important behind scenery, labels or the HUD (G-23), the attention order player → interaction → reward → next (§3.3).

## 6. Compare side by side with the reference

**The board first** (M1B): its plan (`evidence/M1B/plan.svg`) beside our first frames and a table in `evidence/<M>/board-check.md`, one row per label of `board.json` (name, the board's `at`, the layout's position, the distance): a part more than half a unit away is a gap, kept only with the director's note that moved it. Reference frames: the concept's images in `references/`, frames of a reference video (`node kit/capture/scene-frames.mjs references/<clip>.mp4 --out evidence/<M>/ref-frames`), stills of the playable it follows. Read ours and theirs at the same orientation and state. **List every gap** (layout, camera angle and size, ground and colours, scale, what the first frame holds); fix each one with one clear answer; raise the others as one `mcp__studio__ask_decision` with 2–3 options and a recommendation (stills of each option in `evidence/<M>/`). Never call a visible gap minor (D-043). Same-size before/after stills of a change: `node kit/ship/py.mjs imgdiff.py <before.png> <after.png> --sheet evidence/<M>/<name>-sheet.png`.

## 7. Record

`PLAN.md` → Layout: the approved board it builds to (each part at the board's place, or moved and why), the reference (repo, branch @ commit, scene), the measured table with the scaling, the plan, the stills' paths, every gap and what happened to it, anything Not Verified. The stills go into the milestone's review through the `milestone-review` Skill.

## What failure looks like

- A map placed by eye in the game view, or numbers copied from a playable whose player is a different size.
- A first frame that does not show the objective, or only a portrait still.
- A later unlock with no room left for it; a moved counter whose queue and drop zone stayed behind.
- Gaps against the reference not listed, or listed as "minor".
- A part away from its place on the approved board, or a surface unlike its frame, with no director's note behind it.
