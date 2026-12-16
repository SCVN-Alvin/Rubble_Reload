---
name: unity-asset-export
description: Use when this playable needs a model, rig, animation clip, texture, material value or sound and it should come from the studio's Unity projects (Bulldozer Master first, D-041) — finding it on a Unity branch, exporting it read-only, converting it to glb with the kit, validating it and writing its provenance line; or raising an asset gap when neither the team's Asset Library nor a Unity branch has it. Not for generating, downloading or buying assets (never a generator or an asset library).
---

# Unity asset export (D-041, D-042, D-084, D-088)

**Paths are relative to the project root** (the folder holding `PLAN.md`), never to this Skill's folder. The Unity repos are read-only: only `node kit/ship/unity-export.mjs` touches them (it runs `git show`, nothing else). **Never put a Unity repo inside this project** (2026-11-30, REQ-41): no `git clone`, `git worktree add` or copied `.git` folder under `references/` or anywhere here; a repository inside the playable can never be saved with it, and it stopped a director's Approve for two days. Read files out of it with `unity-export.mjs` (`--ref disk` for what is on disk now, uncommitted edits included) into `references/unity/<branch>/`; a whole folder, file by file with `--list`. Evidence goes to `evidence/<milestone>/glb/`.

**Commands:** every path written out; no `X=…` variables, `$…` or `$(…)`, no `node -e` or `python3 -c` (write a script in `tools/` instead: it runs without asking); `&&`, `;` and pipes into `head` or `grep` are fine when every part stays in the project or a folder the director handed over. Read files with the Read, Glob and Grep tools. Anything else stops for the director's permission (the Studio's S4 walk-through).

Follows `docs/VISUAL_GUIDELINES.md` §5 (asset presentation: G-5 one height for people, G-20 scale vs the player, G-26 seen whole) and `docs/PLAYABLE_GUIDELINES.md` §2A (assets, provenance, gaps).

## 1. Find it, in this order (stop at the first that has it)

0. **Already converted** (D-110, D-112, D-116): the parts in this project (an earlier milestone made them; M0's asset
   table in `PLAN.md` says where each one comes from), then the game's kept parts
   (`<shared Studio folder>/game-packs/<game>/parts/parts.json`, the Studio's note names it), then the frozen playables
   built on the kit (`experiments/bulldozer-master-002/assets/` has 001's models, clips, textures and sounds;
   `-003/assets/materials.json` the calibrated toon materials). Copy those files in with their provenance lines; export
   from Unity only what none of them has.
0b. **The team's Asset Library** (2026-11-23, D-208): the game's pack, made from Supercent's own Unity playables of that
   game. `mcp__studio__library_search` (`query` the thing's name, `game` the game, `kind` model / texture / audio / vfx…),
   look at the hits' pictures, then `mcp__studio__library_get` with the closest one's id: a model arrives as
   `assets/library/<name>.glb` with its texture inside, with `<name>.json` beside it (repo, path, playables for the
   provenance line; `info.glb_materials`: the Unity material each of its materials stands for). Ship it like a converted export: keep the library's GLB in `assets/library/` as the
   **before**, then §3's `pick-glb` → `ship-glb` (→ `trim-glb`) into `assets/models/`, textures to WebP ≤ 256 px, §4's
   checks, §5's provenance line (from `<name>.json`). This is the source when the person cannot read the game's Unity repo; when they can, Unity's originals
   still come first only where the pack's copy falls short.
1. **Bulldozer Master** (`luna_bulldozermaster`): `main`, `playable001`, `playable002`, `playable008_oil`, the other `origin/playableNNN` branches (`origin/playable003` …), the `origin/VN/playableNNN` ones (`VN/playable009` is a branch like the others since D-084), the `origin/Art/VN/*` art branches. `…_low` and `creative/…` branches are cut-down or ad-creative variants: use them only when the concept names them.
2. **Only for what Bulldozer Master lacks:** Lumber Chopper 006 (`luna_lumberchopper`, `origin/playable006`), XP Hero 008 (`luna_devilhunter`), restyled with Bulldozer Master materials (D-042).
3. Never a `Playables/…` branch (the Flutter Game Reels port, not the playable) or an `s_playableNNN` branch (the S series). D-041 names XP Hero 008 as `origin/Playables/playable008`: ask the director which branch is 008's own before using it.

The repos' full paths are in the Studio's note or a reference note: those are clones **on this Mac**, read through
`unity-export.mjs`, never fetched one file at a time through GitHub's API. The note names none and the concept needs
Unity's files: ask the director (a decision card) to add the game's Unity project in **Settings › Unity sources › Add a
Unity project…** (they choose its folder on their Mac; the Studio checks it is a copy with a Unity project in it). It
reaches you from the next turn, in the note's list: read it there. Without one, rebuild from the Asset Library and the
Luna preview, and raise what is missing as an asset gap. List and search (no permission asked):

```
node kit/ship/unity-export.mjs --repo <repo> --ref <branch> --list <dir in repo> [-r] [--grep <regex>]
```

**`--ref disk`** reads the repo's files as they are on disk now, the art team's edits not committed yet included (a
prefab or a material changed on the director's Mac): `--list` shows what only the disk has, `--path` writes the disk's
own bytes, and the provenance line says the file's state (`as committed`, `modified, not committed`, `not in Git`). Use
it when the director says the art is on their disk, or a branch's file is older than what they describe; never copy
files from the repo by hand. Keep the provenance line as printed: an uncommitted file is named so.

Typical folders: `unity_project/luna_bulldozermaster/Assets/Supercent/BulldozerMaster/<Playable001>/FBXs/`, `…/Prefabs/`, `…/Materials/`, `…/Texture/`, `…/Animations/`, `…/Sounds/`, `…/Scenes/` (names differ per branch: list first). Decide an asset's role by looking at it (the concept's image beside a render at the game camera), never by its file name alone (003 lesson 20).

## 2. Read what Unity does with it (text, read-only)

```
node kit/ship/unity-export.mjs --repo <repo> --ref <branch> --path <file>.meta --out -
node kit/ship/unity-export.mjs --repo <repo> --ref <branch> --path <prefab or .mat> --out references/unity/<branch>/
```

`--out -` prints a text file; a long scene or prefab goes to `references/unity/<branch>/` (kept out of Git) and is searched with `grep`. Read the FBX `.meta` (`globalScale`, `useFileScale`, `bakeAxisConversion`), the prefab (which FBX node, which material, local scale, renamed nodes) and the material (`_BaseColor`, textures, tiling, toon ramp) — then rebuild the look in `assets/materials.json`, never by porting Unity code (D-035).

**A material on a custom shader** (a height or mask blend, a mask painted at runtime, a dissolve, a gradient; not
Toony Colors Pro 2 or Standard) is rebuilt as a **small plugin on StandardMaterial** in `kit/src/scene/` (D-129),
like `toon.ts`: one job, its values from the `.mat` and the `.shader` read here, no playable-specific names, a test
first, checked on the target phone. Say in `PLAN.md` that the kit gained it, so it can be lifted into the shared kit.
Before writing one, look in `kit/src/scene/` for a plugin that already does it.

## 3. Export and convert

```
node kit/ship/unity-export.mjs --repo <repo> --ref <branch> --path <file.fbx> --out references/unity/<branch>/
```

It prints the commit and a **provenance line**; keep both. Then convert with the kit (each wrapper refuses paths outside the project):

- **Static meshes** (props, buildings, blocks): write `tools/families-<name>.json` — `{ "<family>": { "fbx": ["Box", { "name": "Crate", "rename": { "Cube": "Crate" }, "scale": 1, "bakeAxis": true }] } }` (`bakeAxis` when the `.meta` has `bakeAxisConversion: 1`; `rename` when a node name clashes or differs from Unity's mesh name) — then
  `node kit/ship/blender.mjs fbx2glb.py tools/families-<name>.json references/unity/<branch> evidence/<M>/glb [family …]`
- **A rigged character with its clips:**
  `node kit/ship/blender.mjs fbx2glb-rig.py evidence/<M>/glb/<name>.glb <mesh name> references/unity/<branch>/<character>.fbx [<Clip>=references/unity/<branch>/<clip>.fbx …]`
- Keep the raw glb in `evidence/<M>/glb/` as the **before**; ship from it into `assets/models/`:
  `node kit/ship/pick-glb.mjs evidence/<M>/glb/<f>.glb assets/models/<f>.glb <mesh> [<mesh> …]` (only what the layout places), then
  `node kit/ship/ship-glb.mjs assets/models/<f>.glb` (quantized, in place), and when clips or vertex data go unused
  `node kit/ship/trim-glb.mjs assets/models/<f>.glb assets/models/<f>.glb [--anims "A,B"] [--attrs "TANGENT,TEXCOORD_1"]`.
  `simplify-glb.mjs` only with a close-up check at the game camera against the source (003 lesson 38).
- **Clips baked in Unity** (`inject-clips.mjs`) need a disposable Unity copy: that is the director's step; raise it as a decision.
- **An object's own clip** (a `.anim` an Animator plays on a prop: a door opening, a bridge's upgrade, a lock popping, a
  sprite fading): export it as text, then convert it, never rewrite its keys by hand:
  `node kit/ship/unity-export.mjs --repo <repo> --ref <branch|disk> --path <clip>.anim --out references/unity/<branch>/`
  `node kit/ship/unity-anim.mjs references/unity/<branch>/<clip>.anim --out assets/animations/`
  It keeps the keys and slopes of the position, Euler rotation (a quaternion-only turn in Euler degrees) and scale, the
  active flag, a renderer's enabled box, a material's colour (`_Color`, `_BaseColor`, `_TintColor`) and a SpriteRenderer's
  Color (r, g, b and a: colour and alpha), `_EmissionColor`, the main texture's offset, the Animation Events, the loop and
  the rate. Track paths are Unity's, under the object its Animator sits on: the clip goes to that object's controller
  (`assets/animations/<name>.controller`, the layout's `anim: { controller }`). Every `GAP …` line it prints is a key the
  kit's clips cannot play (a texture's tiling, a sprite swap, a script's value): one held at one value is noted in
  `PLAN.md`; one that changes over the clip is an **asset gap** (§7, `mcp__studio__raise_asset_gap`), never left out unsaid.
- **Textures and UI images** (≤ 256 px, UI ≤ 512, lossy WebP ≥ 32 dB): put them in `assets/textures/` as WebP or `assets/ui/` as PNG, then `node kit/ship/py.mjs ship-images.py [--min-psnr 32] [--dry]`; normal and data maps listed in `assets/ship-images.json` → `node kit/ship/py.mjs ship-images.py --near-lossless [60]`. The kit has no resize-and-convert step for a Unity PNG/TGA yet: write one in `tools/` (it runs without asking) and say so in the log.
- **Particle effects** (an FX prefab: hit sparks, dust, coin bursts; D-108):
  `node kit/ship/unity-particles.mjs --repo <repo> --ref <branch> --path <prefab> --into assets/layout.json --under <parent path> --at x,y,z --textures assets/textures`
  adds the prefab as **FX objects** (a node per GameObject, `particles` per Particle System, in Unity's names and order) and exports the textures its materials use; it prints a provenance line and a warning for each module the kit does not play (Collision, Lights, …): copy both into `PLAN.md`. The code plays it by its path (`fire` / `start`). A mesh drawn by mesh particles: export its FBX with `fbx2glb.py`, the family's `"colors": true` (keeps the mesh's vertex-colour fade) and the entry's `"keepNode": true` (keeps the node's turn baked in, for a mesh no layout node places), and check its bounds against Unity's (the importer warns when they differ). Bulldozer Master's FX materials are Mobile/Particles/Additive: an effect that draws dark and opaque was imported before the D-108 fix, so import it again. Check the effect in a still of the real view at the moment it fires, beside the reference frame (an effect is not done because its particles count).
- **Sound** (96 kbps mono): `sh kit/ship/audio.sh <src dir> <out dir> "<file>:<name>" …` (ffmpeg); group all clips in one call. A sound that belongs to an object (a Unity AudioSource on a prefab: an engine loop, a pad's chime) becomes that object's **Audio Source** in `assets/layout.json` (`"audio": { "clip": "<name in assets/audio>", "volume", "pitch", "loop", "playOnAwake" }`, Unity's values as they are; the director tunes it in the editor's Inspector; a Unity source with Spatial Blend above 0 keeps its 3D Sound Settings: `"spatial"` (0–1), `"minDistance"`, `"maxDistance"`, `"rolloff": "linear"` for Linear Rolloff, and the scene's Audio Listener becomes an `AudioListener` component on its object, the Main Camera listening when none has it): Play On Awake plays it when the object is active or turns on, turning the object off stops it, and the code plays any other by the object's path or name (`started.sounds.play("<name>")`, `.stop`, `.mute()` at the end card). Sounds the code alone owns (a pitch ramp, a throttle) stay in the game's own `Audio` table (`kit/src/fx/audio.ts`).

## 4. Validate: what must not break (D-088)

```
node kit/ship/validate-glb.mjs assets/models/<f>.glb --before evidence/<M>/glb/<f>.glb [--dropped "Mesh,Clip"] [--tolerance 0.01] --json evidence/<M>/glb/<f>.json
```

It runs the Khronos glTF validator (errors fail) and lists node names, bounds and clips before and after. **Fails:** a validator error; a node name or clip missing that you did not list in `--dropped`; a clip whose length changed; bounds moved more than the tolerance. Node names matter: the layout places meshes by name and clips retarget by node name.

Then look at it in the game: placed in `assets/layout.json`, at the game camera, in a still (`node kit/capture/shot.mjs <preview address> evidence/<M>/<f>-portrait.png 3000 576 1024 2`), checked for scale against the player (G-20), humans at one height (G-5), open backs or holes facing the camera (G-26), and that every clip moves (watch a clip, not a still: 003 lesson 21).

## 5. Provenance line in PLAN.md (every asset)

One line per asset in `PLAN.md`'s assets table: **what** · repo, branch @ commit, path (from unity-export's line) · how it was converted (the commands above, the families file) · the shipped file and its size · what was dropped and why. Unity assets restyled from another game say so (D-042).

## 6. Check the part and list it for keeping (D-112, D-116)

A part is converted in the milestone that first uses it, and checked there before the review, in the preview's
**parts viewer** (dev only; capture it headless, never in a pane that may be hidden):

- `<preview>?parts`: every mesh and rig in rows, under the project's materials and lights;
- `<preview>?parts&node=<layout path>&clip=<clip>`: a placed vehicle or machine playing a clip on its nodes, as the
  game plays it; `<preview>?parts&focus=<rig>&clip=<clip>`: a character rig playing one (a clip that does not bind is a
  finding: the node names differ from the clip's targets);
- `node kit/capture/shot.mjs "<preview>?parts&node=…" <file.png> 6000 540 960 2`, `node kit/capture/clip.mjs
  "<preview>?parts&node=…&clip=…" <file.mp4> 4`.

Put each check beside the reference still M0 gathered (`references/study/<ref>/`) in the milestone's `compare.webp`.
Then list the parts that passed in `evidence/<M>/parts.json`: `{ "game": "<pack name, e.g. bulldozer-master>",
"parts": [{ "name": "Roller crusher", "kind": "vehicle", "files": ["assets/models/roller.glb"], "provenance": "<repo,
branch @ commit, path; clips>", "made": "converted", "checked": "evidence/<M>/roller-check.webp" }] }`. `made` is
`"converted"` (exported and converted, as it was), `"edited"` (an existing model changed: recoloured, cut, a new mesh on
its rig) or `"modelled"` (made in Blender here). When the director approves the milestone, the Studio keeps them in the
game's pack, and the next playable reuses them instead of converting again. A user who does not review sends the
team's reviewers only the parts that move (a rig, a skin, clips, Spine) or were edited or modelled; static conversions
stay on their Mac, since the Asset Library already gives every Studio their sources. A part goes with its colour: the
Studio adds the images its models' materials name in `assets/materials.json` (and those entries, as
`materials/<part>.json`); when the game's code gives a model its materials (a glb with no materials of its own), name
them in the part's `"materials": ["M_Customer"]`, and list in `files` any texture the model needs that `materials.json`
does not name. A model that
would arrive grey (no texture, no colour in its materials, no vertex colours) is not sent to anyone.

## 7. Not in the Asset Library or Unity → stop and raise it

`mcp__studio__raise_asset_gap` with `asset`, `why` (what the concept needs it for), `searched` (your Asset Library searches, and every repo and branch you listed, in the order above), `model`: **easy** (simple shapes, low-poly props: you may model it in Blender in the existing style once the director agrees) or **difficult** (characters, vehicles, detailed props: the director hands it over; you clean it up). Missing textures, sprites, sound or fonts: the same card. Then end the turn, or carry on with work that does not need the asset. Never an outside generator (`generate_3d`, Tripo, Meshy), never an asset library (Poly Haven, Sketchfab, Poly Pizza), never a stand-in that changes the art direction. The one exception is ARIA, the company's own asset tool, through the Studio's `mcp__studio__aria_*` tools when the Studio lists them (the director's own ARIA key, D-243): try it before the gap card.

## What failure looks like

- An asset in `assets/` with no provenance line, or exported with plain `git -C … show` instead of the wrapper (which prints the commit and the provenance line).
- A glb shipped without `validate-glb.mjs --before`, or a clip that exists but does not move.
- An asset picked by its file name and never rendered beside the concept image.
- A part converted again that the game's pack already kept; a part kept with no check beside its reference still.
