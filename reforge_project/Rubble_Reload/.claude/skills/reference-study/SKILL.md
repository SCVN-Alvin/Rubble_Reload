---
name: reference-study
description: Use for a playable's M0 "Reference study" — when the Studio starts the reference study, or the director names a released playable (a library reference note in references/, a Luna preview link) this playable must match. Gathers the references quickly and builds nothing: reuses the game pack's study when the pack has one, plays and captures every named playable the pack lacks to its end card (D-230), copies only the values a reference is named for, records how each one was seen (references/study/sources.json), then writes the key numbers and an asset table (each asset the brief needs and where it comes from) and hands them over as M0's review. Also for a competitor's playable named only by its link (studied from the build alone). Not for converting or building parts, planning milestones or game code.
---

# Reference study (M0 · Reference study, D-110, light since D-116, every named playable seen since D-230)

M0 gathers what the next milestones build from, quickly, as Experiment 003 did before its first build: the references
played and captured, the numbers that matter, and where each asset comes from. **It converts nothing, places nothing
and builds nothing:** each part is converted and checked in the milestone that first uses it (`unity-asset-export`),
against the stills gathered here. A study of a reference the game's pack already holds takes minutes; a reference the
pack lacks, one playthrough.

**Paths are relative to the project root** (the folder holding `PLAN.md`, named in full in the Studio's message), never to
this Skill's folder. Each reference gets `references/study/<ref>/` (`<ref>`: short, lower case, like `bm001`).

**Commands:** every path written out; no `X=…` variables, `$…` or `$(…)`, no `node -e` or `python3 -c` (write a script in
`tools/` instead); `&&`, `;` and pipes into `head` or `grep` are fine inside the project. Read files with the Read, Glob
and Grep tools.

**M0 writes only `references/study/`, the "Reference study" section of `PLAN.md` and its review card:** no `assets/`,
no `src/`, no milestone plan (M1 plans from this study).

## 1. What to gather

`mcp__studio__report_step` with: Find the references · Read the pack's studies · Read QA's standards · Capture what the pack lacks · The asset table · Write the study (first one `now`).

- Every reference note in `references/` (`# Reference: …`, written by "Use as reference"), every Luna preview link and
  every "like Playable NNN" in the brief, and every `playable_link` a Planning plan cites
  (`references/planning-plan.json` → `references`; its `refs/…` frames are what the planner saw, not a playthrough). One
  the plan holds as frames only (no Luna link): find its build in `references/planning-notes.md` → "The playables the
  plan cites", the game pack's `studies/versions.md` or the Studio's library, and play it; none found: the ask card
  below, never its frames alone.
  Say which **version** each one is (the same build with other Luna fields); a playable named without its version is
  the one that spent the most (`references/planning-notes.md`, else the pack's `studies/versions.md`).
- **Every named playable is seen** (D-230): the pack's study when it has one (§2), otherwise played once to its end card
  here (§3). The director judges look and feel from the playable, never from a few frames: the deep dive found 87 of
  282 named playables never opened, and those milestones ran 10 to 89 rounds.
- **A reference named for one thing** ("the grind feel from 009", "009's prices") gives **its values** for that thing
  only (from the pack, the frozen experiment's tracker, `docs/archive/003/PLAN.md` for 009, or its Luna fields), but it
  is still seen as every named playable is.
- **Never a stand-in on your own** (D-230): the named playable is the one studied and compared. When it cannot be
  opened (a dead link, a build that never starts, no Luna link anywhere), ask one `mcp__studio__ask_decision`: the
  nearest playable a pack studied (named), the director attaches a video, or go on from its frames only. Write the
  answer's card id in its row (§5); the Studio refuses M0's review without it.
- **A competitor's playable** (a link only): played and captured from the build alone (§3), every value marked "from
  the build, no source". **Never take a part from it** (D-041): it guides the look and feel of our own parts.
- No reference at all: hand over at once with that said.

## 2. Read the pack's studies first

The game's pack (the Studio's note names it) holds `shared.md` (the game's look and loop) and studies of its top-ranked
playables (`studies/versions.md` maps each playable and version to its folder, e.g. 001 → `studies/p001nointro/`). For
each reference the pack has studied:

1. Read `shared.md`, the study's `study.md`, its `sheet.webp`, its `map/map-view.webp` and `map/map.md`, and the stills
   in `stills/` the brief needs. The study's clip comes with the game pack (`study.md` links it).
   Where `shared.md` says creative groups hold most of the game's spend, say in the study's Sources that the pack
   covers the game's single playables only (D-130).
2. Copy what the director and the later reviews compare with into `references/study/<ref>/`: `sheet.webp`, the `map/`
   images and `map.md`, the `stills/` the brief needs. Say "from the game pack, studied <date>".
3. **Do not play, record or read it again.** A version the pack has not studied (`versions.md` lists what it changes):
   read its fields with `node kit/capture/luna.mjs <preview link> --out references/study/<ref>` and note the
   differences; play it only when a field changes what the player sees (an intro, a flow).

## 2b. Read QA's standards (the benchmarks)

The reference sets what the brief copies; **QA reviews the build against its own standards**: the playables reviewers
name in their fixes ("match 026's selling speed"), which are often another game's. Read them every time:

1. `node kit/report/benchmarks.mjs --packs <game packs folder> --game <the pack's folder name> --ref <each number the
   brief names, e.g. 002> --out references/study/benchmarks.md`, then read that file. It lists the game's gold and title
   standards, the playables QA held this game's playables to, the genre's gold standards, each named reference's own
   record (what QA copies from it, what it was built from), and the pack study of each one, if any.
2. For each **feel area** of the brief's loop (movement, stacking, selling, pads and money, machines, camera, sound,
   end card), find the benchmark QA holds it to: a record whose "QA copies" or quotes name that area. A benchmark a
   pack studied: read that area's values from its study (no playthrough). One not studied: its value is **not
   studied**; read its Luna fields only when the brief turns on that area.
3. A reference **built from** another playable (its record says so): name the source; read the source's study for an
   area the reference does not set.

## 3. Capture what the pack lacks

For every named playable no study covers, once (a competitor's link too):

1. Its values: `node kit/capture/luna.mjs <preview link> --out references/study/<ref>` (a Luna build).
2. Our own game's: its scene as text, `node kit/ship/unity-scene.mjs --repo <repo> --ref <branch> --path <scene>
   --out references/study/<ref>/unity`, and its plan, `node kit/ship/unity-map.mjs --scene
   references/study/<ref>/unity/scene.json --repo <repo> --out references/study/<ref>/map --portrait <size>
   --landscape <size> --camera-euler <x,y,z> --title "<playable>"` (sizes and angle from its Luna fields or the scene).
3. Play it to its end card **in the background** (`run_in_background`), a still and a mark at each key moment, the first
   frame in portrait and in landscape:
   ```
   node kit/capture/play.mjs start <luna.json or link> --out references/study/<ref>/play
   node kit/capture/play.mjs wait 15
   node kit/capture/play.mjs shot first-frame
   node kit/capture/play.mjs mark <what the player sees>
   node kit/capture/play.mjs drive <deg> <seconds>
   node kit/capture/play.mjs rotate
   node kit/capture/play.mjs shot first-frame-landscape
   node kit/capture/play.mjs stop
   ```
   The two first frames keep these names (`first-frame`, `first-frame-landscape`): the Studio compares every built
   milestone's first frames with them by light and colour (S8, its look check), and finds them by name.
4. **The recording measured, not watched** (S9, D-124: you take no video or sound). `stop` also writes
   `play/sounds.md`: every sound by its own id, how many times and how regularly it plays, and the action it follows
   ("s3, 0.15 s, after a tap +20 ms"; "s1 every 0.4 s, by itself"). Then
   `node kit/ship/py.mjs clip-events.py references/study/<ref>/play/clip.mp4 references/study/<ref>/play/events`:
   cuts, holds, motion peaks and sound starts on one timeline (`events.md`), a chart, and a sheet of the frames at
   those moments. A director's clip the same way. Write the study's timings from these numbers (time to the first
   input, the first reward, each step's rhythm, which sound goes with which action), never by eye.
   Wait for the loading screen to go and the sound to run (`play.mjs status`); after a move that did nothing, wait 5 s
   and try again; stuck after three tries: one `ask_decision` card with the still, then end your turn.
5. The sheet: `references/study/<ref>/sheet.json` (the plan first, then the stills in play order) →
   `node kit/capture/sheet.mjs references/study/<ref>/sheet.json --out references/study/<ref>/sheet.webp --title
   "<playable> · reference sheet"`.

Gather plenty of stills; analyse only what the brief needs. Sound by ear and motion detail are written as not studied
unless the brief turns on them; QA's standards are always read (§2b).

## 4. The asset table

One row per thing the brief needs (the vehicle, the driver, each block and ore, pads, machines, ground, decor, effects,
sounds, UI images), each with **where it comes from**, in this order (D-041, D-112):

1. **kept**: the game's kept parts (`<shared Studio folder>/game-packs/<game>/parts/parts.json`), with its approval date;
2. **frozen playable**: `experiments/bulldozer-master-002/assets/…` (001's models, clips, textures, sounds) or `-003/`;
3. **Unity**: repo, branch, path (found with `node kit/ship/unity-export.mjs --repo <repo> --ref <branch> --list <dir>
   -r --grep <regex>`; listing only, nothing exported), and for anything Unity animates, its clips' names;
4. **missing**: easy or difficult model, for a gap card in the milestone that needs it.

Add the reference still that shows it. Nothing the brief needs is left out.

## 5. Write the study into `PLAN.md`

Under `## Reference study` (never between the Studio's markers):

1. **Sources:** one row per reference, as a table: the reference, its version and link, **how it was seen**
   (`pack study` with the study's folder · `played` here to its end card · `frames only` · `video`), the stand-in if the
   director chose one, and what a reference named for one thing gave. The same rows go in
   `references/study/sources.json`, which the Studio checks before it takes M0's review (D-230):
   ```json
   { "references": [
     { "name": "Bulldozer Master · Playable 002", "note": "references/Bulldozer Master Playable 002.md", "luna": "403259/545019", "seen": "pack-study", "folder": "bm002" },
     { "name": "Rush Attack · Playable 001", "luna": "493743/681915", "seen": "played", "folder": "ra001" },
     { "name": "XP Hero 042", "luna": "<042's two numbers>", "seen": "pack-study", "folder": "xh020", "standIn": "XP Hero 020", "card": "c-9" },
     { "name": "Bulldozer Master 006", "seen": "frames-only", "card": "c-7" }
   ] }
   ```
   A stand-in's row is the **named** reference's (its `note` or `luna`, the name the director used), with the stand-in
   in `standIn`, its study in `folder` and the director's card; never a row under the stand-in's own link.
   `note`: the reference note's path, when it has one; `luna`: its preview's two numbers; `seen`: `pack-study` (the
   pack's `sheet.webp` copied into `references/study/<folder>/`), `played` (a `first-frame…` still under
   `references/study/<folder>/`), `frames-only` or `video` (both with `card`); `standIn` and `card` when the director
   chose another playable. One row for every reference note, every Luna link in the brief and every playable the
   brief names in words.
2. **Key numbers**, each with its source (the pack's study, a Luna field, a scene line): the camera (projection, size in
   portrait and landscape, angle), the light and ambient, the play area and what the first frame shows in each
   orientation (from `map.md`), the values the brief uses (speeds, prices, stack sizes, timings).
   **The intro** (D-128): whether the reference opens on anything before the first move (a camera tour, a boss, a
   reveal), how long, what it shows and whether input waits for it; and, when the game's pack lists versions with and
   without it, which one spent more (`studies/versions.md`).
3. `### Feel standards` (from §2b), one row per feel area of the loop:
   | Feel area | Reference (value, source) | QA's standard (benchmark, value, source) | Same? |
   |---|---|---|---|
   | Selling speed | 002: a bag every 0.07 s (`Counter._delayThrowItem`) | Pizza Ready 026 (gold; "adjust the selling speed to match 026"): its value from `pizza-ready/studies/p026long/` | differs |
   A row where the two differ is **open** for M1 (which one this playable follows). A benchmark's value is copied from
   its study with the study's own source; a value its study does not give is **not studied**, never worked out from
   another value ("its stack tick is 0.1 s, so it sells about every 0.1 s").
4. **What to match and what the brief changes:** each point where the brief's words and the reference differ (the
   loop and its steps, the start, controls, selling, what the map holds, feel values), the reference's way beside the
   brief's; mark one **on purpose** only where the brief says so in words, the rest **open** (M1 asks each one, D-117).
5. `### Assets`: the table of §4.
6. `### Coverage` (S8): does the study hold enough? One row per beat of the brief: the first frame (portrait and
   landscape), each step of the loop, each reward and unlock, each reveal, the end card (both orientations), the sound
   of each action; beside it the reference frame or clip that shows it (`stills/…`, `play/shots/…`, a time in the
   recording) or **missing**.
   | Beat | Reference | Covered |
   |---|---|---|
   | First frame, landscape | `bm001/play/shots/01m30s-first-frame-landscape.png` | yes |
   | End card, landscape | — | **missing** |
   Before handing over, ask each **missing** beat with one `mcp__studio__ask_decision` (options: the director adds a
   reference; the closest one we have, named; build it from the brief and the game's style; recommend one). A beat
   asked stays in the table with the answer.
7. **The rules as checks** (S8): every rule of the reference's loop that a player can see happen, written in
   `references/study/rules.json` so a bot can play each one on every later build (Will's notes in the gate's M2 and M3
   were mostly 001's rules the build had dropped):
   ```json
   { "rules": [
     { "id": "unlock-20", "rule": "The unlock pad opens at $20", "source": "Luna field _Unlock_Price = 20", "expect": "after 4 silver sold the pad takes $20 and opens" },
     { "id": "drill-gold", "rule": "The drill breaks gold whatever it carries", "source": "001 played, 08m09s", "expect": "a gold block breaks with silver in the bed" }
   ] }
   ```
   One rule per observable behaviour: prices, capacities, what breaks what, what unlocks what, when the guide arrow
   moves, how it ends. Each has its `source` (a Luna field, a scene line, a still's time) and `expect` in words a bot can
   check. A rule the brief changes on purpose is written the brief's way, with the reference's in `source`.

## 6. Hand it over

`mcp__studio__request_review` titled `M0 · Reference study`:
- `summary`: the references in two sentences and what they mean for this playable.
- `changed`: the key numbers, the feel standards (each area: the reference's way or QA's benchmark, and every one that
  differs), then the asset table in counts (kept, frozen, Unity, missing) and every missing one.
- `stills`: each reference's sheet first, then the first frames in both orientations, then the stills the brief needs.
- `playtest`: what the director can check ("Open the sheet beside the Luna build in Home").
- `scorecard`: one line per area gathered (sources, numbers, assets) with its source, `ok`; anything not studied
  `not-verified`, with why.

Then end your turn. M1 (the concept reading and the milestone plan) starts from this study once the director approves it.

## What failure looks like

- Anything converted, placed or built in M0; a file written in `assets/` or `src/`.
- A reference the pack already studied, played or read again; a named playable the pack lacks not played to its end
  card; values copied from a reference named for one thing beyond that thing.
- Another playable studied or compared instead of the named one without the director's answer (055: 042 named, 020
  compared, 89 rounds); a named reference missing from `references/study/sources.json`.
- A number with no source, or a colour picked by eye.
- An asset table that misses something the brief needs, or a Unity row with no path.
- A part taken from a competitor's build.
- A study with no `### Feel standards`, or a feel area with no benchmark looked up (`references/study/benchmarks.md`).
