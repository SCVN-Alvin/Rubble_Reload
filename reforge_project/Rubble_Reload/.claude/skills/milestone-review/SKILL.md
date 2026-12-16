---
name: milestone-review
description: Use for a playable milestone's round zero and hand-over — when the Studio's [Studio] line names the round-zero or review phase, or a milestone of this playable is built and must go to the director — and for a request's (E1, E2…) checks scoped to its change. Captures the evidence manifest (each viewport × game state, pass/fail, not blank), records a playthrough with sound and measures it, runs the Babylon.js gotchas pass over the diff and the qa-repeat-checklist, fixes clear defects, then posts the review card with stills, clip, scorecard and readiness. Not for general code review or verifying non-playable work.
---

# Milestone review (round zero and the hand-over)

**Paths are relative to the project root** (the folder holding `PLAN.md`), never to this Skill's folder. `<M>` is the milestone (`M3`); evidence goes to `evidence/<M>/`; `<preview>` is the preview address in the Studio's note.

**Commands:** every path written out; no `X=…` variables, `$…` or `$(…)`, no `node -e` or `python3 -c` (write a script in `tools/` instead: it runs without asking); `&&`, `;` and pipes into `head` or `grep` are fine when every part stays in the project or a folder the director handed over. Read files with the Read, Glob and Grep tools. Anything else stops for the director's permission (the Studio's S4 walk-through).

Follows `docs/PLAYABLE_GUIDELINES.md` §2C (round zero, G-13), §4 (self-validation, G-8 … G-11, G-18, G-27), §5 (scorecard and severity), §8 (checklist) and `docs/VISUAL_GUIDELINES.md` §9 (B stills G-23, C motion and audio G-29, D self-correction), §10, §12. Point to them; do not copy them.

`mcp__studio__report_step` at the start: Evidence · Playthrough and sound · Code pass · Common QA issues · Fixes · Hand over. Report the whole list again at every step's start and end, and with every finished step `done` before posting any card (Q-S4-16: the director reads it as the AI's progress).

## 1. The evidence manifest

**Stages:** add each game state the director checks by itself (a tutorial step, the win and the fail end card, the CTA) as a stage in `main.ts` (`if (import.meta.env.DEV) s.stages.add("Win card", () => game.win())`, kit `systems/stages.ts`): the play-test's **Jump** menu and the device page (Device: the phones, both sides) then reach it without playing up to it, and a manifest entry's `"stage"` is `await pk.stages.go("Win card")`.

Write `evidence/<M>/manifest.json` first: what this milestone must show, as viewport × game-state pairs. Viewports: portrait `576×1024`, landscape `1024×576`, plus a tall phone `390×844` when the HUD or end card is in scope. States: those the milestone touches (VISUAL §9B: first frame, the main interaction and its impact, the reward, an unlock, a reveal, the end card), each with the expression that stages it through `pk` (`pk.goTo(x, z)`, `pk.push(dx, dz, ms)`, `pk.advance(s)`, the project's own handle) and an `expect` expression that is true when the state is right.

```json
{ "milestone": "M3", "url": "<preview>", "pairs": [
  { "id": "sell-portrait", "size": [576, 1024], "stage": "await pk.goTo(4, 2); await pk.advance(3)", "expect": "pk.game.money > 0",
    "file": "evidence/M3/sell-portrait.png", "pass": null, "colours": null } ] }
```

Capture **all pairs in one run** with `node kit/capture/evidence-run.mjs evidence/<M>/manifest.json` (D-217): one page, live rotations between the pairs; each pair's `pass` (its `expect` true and the canvas not blank: 8 colours or more on a 12 × 12 grid) and `colours` are filled into the manifest, and it prints a line per pair. `--only id,id` captures only the pairs a round of changes can affect (the others keep their earlier results). Never write a steps file, a manifest-fill script or a sleep loop of your own: the command waits for itself. **A failed or blank pair is a defect, not a gap in the evidence.** Read every still yourself: covered, clipped, soft (G-23). **What a director should never have to point out (D-230: 27 % of their notes were defects like these):** the same run measures each state (`kit/check/frame-probe.mjs`): a debug overlay on screen (the fps counter, Babylon's inspector) fails the pair; each `LOOK` line names a frame that repeats side by side, a view mostly one flat colour (an empty plane), an object floating above what is under it, or two solid objects inside each other. Open the still for every `LOOK` line: a real one is fixed before the review (a landscape that shows the portrait game twice is a layout bug; an empty view needs its ground and decor), one on purpose (a sign on a wall, a bridge over a road) is named in the scorecard with why. Never hand over a still, a cover or a build with a debug overlay on it.

Same-state before/after pairs for anything a reviewer reported (G-13): `node kit/capture/freeze.mjs <preview> evidence/<M>/<id>-after --setup "<stage>" --sizes 576x1024,1024x576` against the earlier round's `-before` frames, compared with `node kit/ship/py.mjs imgdiff.py <before.png> <after.png> --sheet evidence/<M>/<id>-sheet.png`.

**A note that names a reference** ("like the older playables", "check with 008's crates", "same as Playable 003"): judge the fix against that reference, not against your previous round. Show a side-by-side: the reference rendered the same way (its Unity asset exported with `unity-asset-export` and put in the same view, or a frame of that playable from `references/` or the library note's playable) next to the build's still, as `evidence/<M>/<id>-vs-ref.png` (`imgdiff.py <ref.png> <build.png> --sheet …`); it is the first still on the card (Q-S4-15).

**A note that comes back** (the director sends back something you reported fixed): never a third patch. Use the original asset as it was in the playable it comes from (D-041: the Unity asset as exported, with its own material and texture), or, when the original cannot be used, post an `mcp__studio__ask_decision` with the options (the original as is · your change, shown · the director hands one over) and end the turn. A patch the director did not ask for is how one crate took four rounds (S4 walk-through).

## 2. Playthrough with sound

In the same run (D-217): add a `clip` to the manifest (`{ "seconds": 60, "size": [540, 960], "setup"?: "<js>", "during"?: "<js>" | "bot": "tools/autoplay.js", "botArgs"?: {…}, "baseline"?: "evidence/<previous M>/play" }`) and run `node kit/capture/evidence-run.mjs evidence/<M>/manifest.json --clip` (`--no-stills` for the clip alone): it records, measures and cuts the frames below, one after another, each waited for. By hand, the same three:

```
node kit/capture/av-clip.mjs <preview> evidence/<M>/play --seconds 60 --size 540x960 [--setup "<js>"] [--during "<js>" | --bot tools/autoplay.js --bot-args '<json>']
node kit/check/audio.mjs evidence/<M>/play [--baseline evidence/<previous M>/play] [--late 50] [--json evidence/<M>/audio.json]
node kit/capture/scene-frames.mjs evidence/<M>/play/clip.mp4 --out evidence/<M>/play-frames --every 1
```

A playable with no sound yet: record the clip with `node kit/capture/clip.mjs <preview> evidence/<M>/play/clip.mp4 15 540 960 1 --setup evidence/<M>/setup.js --during evidence/<M>/during.js` (the staging and the drive written to those files, never as `SETUP=` / `DURING=` variables). The clip (`evidence/<M>/play/clip.mp4`) goes on the card; read its frames for motion (VISUAL §9C), the audio report for dropped, late, clipped or overloud sounds (D-085). Whether a sound *fits* stays the director's: if a judgment hangs on it, offer `mcp__studio__ask_video_review` (D-087: the clip, a ready `mm:ss | …` prompt) and end the turn; otherwise the category says "measured, not judged by ear". Long runs: state the expected time first, watch the output, stop when stuck (G-27). Where the milestone has them: the out-of-order bot (G-8, `node kit/capture/run.mjs <preview> --bot <bot.js> --bot-args '<json>' --out evidence/<M>/run.json`), a long session (G-9, `node kit/capture/session.mjs <preview> --minutes 7 --out evidence/<M>/session.json`), the camera sweep (G-11, `node kit/check/camera-sweep.mjs <preview> --size 576x1024`).

## 3. The packed build

**The Studio builds and measures the packed file itself (D-217):** when the build step ends, beside round zero, and again at the hand-over only if you changed the game since. Its measure is the budget (size < 3.5 MB, ideally < 3 MB; 0 requests; 0 editor strings; draws against the baseline), the phone check in portrait and landscape (start, errors, requests, fps, a still and a clip each), the look against the reference and every rule of the rules bot. In round zero, do not run `yarn build`, `yarn budget` or the rules on the packed file: run `node kit/capture/wait-measure.mjs evidence/<M>/measured.json` when you reach this step (it waits for the Studio and prints the result), read its stills yourself (G-23), and take a failing rule, an error, a request or a size problem as one of your findings. Build yourself only when the Studio's build failed (to see why) or when the command says there is no measure. `yarn play-check` when `package.json` has it, `node kit/check/asset-audit.mjs` before a size pass.

## 4. Babylon.js gotchas pass over the diff

`git diff -- src assets` and `git status --short` (read the new files too). Look for:

- a node turned through `rotation` that also has a `rotationQuaternion` (glTF loads set it; `rotation` is then ignored);
- a shared material, texture or mesh library changed for one object (every user changes; clone first);
- observers, `registerBeforeRender`, timers and DOM listeners added per object or per event and never removed;
- meshes, materials, textures, particle systems, clips and skeletons made per event and never disposed (a rig instance owns its clips and skeleton: 003 lesson 32); `dispose()` without its material when the material is the object's own;
- per-frame allocations or `getMeshByName` in an `update(dt)`; thin-instance matrices changed without `thinInstanceBufferUpdated`;
- camera overrides in `onBeforeCameraRender` (after culling: 003 lesson 13); editor code reachable from the shipped game.

Each hit: fix it (one clear answer) or score it. Never edit `kit/capture/`, `kit/check/` or `kit/ship/` to make a check pass; the review flags such edits.

## 5. Round zero, fixes, the card

**The approved board first (M1B, D-230).** When `evidence/M1B/board.json` exists, every part its plan labels (`plan.labels`, each with `at` and `size` in layout units) stands at that place in `assets/layout.json` within half a unit, and every surface this milestone shows looks like its frame: add the board's plan and each surface's frame to `compare.json` beside the reference and the build, and list in the card's `changed` any part away from its place or surface unlike its frame, with the director's note that changed it; one with no such note is a defect to fix in round zero.

**Side by side with the reference first (D-110 P4).** When the playable has a reference study (`PLAN.md` → Reference
study, `references/study/<ref>/`), every state this milestone shows is compared with the reference at the same moment
and orientation: write `evidence/<M>/compare.json` (pairs: the reference's still from `references/study/<ref>/play/shots/`
or the game pack's `studies/<ref>/stills/`, then the build's still of the same state), make
`node kit/capture/sheet.mjs evidence/<M>/compare.json --out evidence/<M>/compare.webp --title "<M> · reference | build"`,
and read it; motion the same way (a short clip of the build beside the same moment of the reference's recording),
timed by measurement (S9, D-124): `node kit/ship/py.mjs align.py <reference clip> <build clip> evidence/<M>/align`
lines both up by their sound starts and motion and lists each beat (cut, sound start, motion peak) with its time in
both and how far it is off beyond the clips' offset, plus a sheet of both at the matched moments. A beat missing in the
build, or off by more than 150 ms, is a difference you list (a hit that lands late, a reward that comes early). List
every difference you see: each one is fixed, or scored with its severity and named in the hand-over. **A difference you
listed is never `ok`,** and creative quality is scored apart from the technical checks: a build that runs and measures
well but looks below its reference is a creative P1.

**The brief, line by line (D-183).** The Studio's message lists the brief's lines this milestone delivers, as they read
now (the director may have changed one since M1: the words in the message win over the done-when). Check each in the
build. A line a bot can play (a rule, a number, an order of steps, a win or fail condition) goes into
`tools/brief-rules.json` as `{ rules: [{ id, line, rule, expect }] }`, `line` its id, beside the reference's rules
below; the Studio plays both on every build. The hand-over reports **every one** of these lines (below).

**The rules, played (S8).** When `references/study/rules.json` or `tools/brief-rules.json` exists, write or extend
`tools/rules-bot.mjs` with a check for every rule this milestone's scope can show, one function per rule id:
```js
export default {
  "unlock-20": async (g) => { await g.eval("pk.goTo(4, 2)"); await g.until("pk.game.state().paid", 15000); return { ok: true, observed: "paid at $" + await g.eval("pk.game.state().price") }; },
};
```
`g.eval(expr)` runs in the page (the kit's test handle `pk`: `pk.goTo`, `pk.push`, `pk.advance`, `pk.stages.go(name)`, the project's own
`pk.game`), `g.until(expr, ms)` waits for it, `g.sleep(ms)`. Each rule ids once across both sheets. Each rule runs in a
fresh page from the first frame. Run `node kit/check/rules.mjs dist/index.html <sheets> tools/rules-bot.mjs
evidence/<M>/rules.json` after `yarn build`, where `<sheets>` is the sheets that exist: `references/study/rules.json`
alone, `tools/brief-rules.json` alone, or both joined by a comma
(`references/study/rules.json,tools/brief-rules.json`). Two sheets need the kit's `check/rules.mjs` of 2026-11-19 or
later (it says "several sheets" in its first lines): with an older kit, run it once per sheet, each to its own
`evidence/<M>/rules-<sheet>.json`, or ask the director to update the kit. A failing rule in scope is fixed, or asked with `ask_decision` when the brief and the reference
disagree; never handed over failing in silence. The Studio plays them again on the card ("1 of 3 pass · 1 fails").

**The look in numbers (S8).** For each orientation, measure the build's first frame against the reference's
(`references/study/<ref>/stills/` or `play/shots/`, the still named `…first-frame…`, `…landscape…` for sideways):
`node kit/ship/py.mjs look.py <reference still> <build first frame> evidence/<M>/look-<side>.png`. It prints brightness,
contrast, colour, warmth and palette changes and flags the large ones in plain words ("darker than the reference by
22 %", "more colourful by 30 %"). Fix each flag, or name it with its reason in the hand-over (a night scene the brief
asks for). The Studio measures the packed build again and shows it on the card.

**Open backs:** `node kit/check/open-sides.mjs --json evidence/<M>/open-sides.json` passes (the Studio reads this file
before the director can approve; a failure is a visual P1: the camera sees into a model's cut-away back or a fence run's
open end, now or when a hidden placement appears). Exit 2 means it could not check: fix that, never hand it over as a
pass. It is a check over the layout, not proof: the compare sheet and the clip still show what the player sees.

**The intro** (G-16, D-128), when the build has one: both settings run (on and off), it ends on the playing view
within about 3 s, and a tap during it skips to play; a failing one is a P1 on the opening.

Run the `qa-repeat-checklist` Skill. Then round zero over the reviewers' categories (§2C: opening, guidance, feel, pacing, audio, visuals, UI, end card), only those in scope. **Fix what you find here, in round zero's own conversation, then hand over (D-217): there is no separate fix step.** Fix every clear in-scope defect with one intended answer and capture again only what the fix can change, by the "Checks for a round of changes" table (VISUAL §9D), **polish (P3) too** when it is inside this milestone and has one intended answer (a missing sound, a quiet one, a bob, a per-frame allocation): never hand it to the director to send back, a round for one polish item is what made the gate's M2 six rounds (D-117); a choice goes to one `mcp__studio__ask_decision`. **Polish carried here** from an earlier milestone (the Studio's message lists it) is part of this milestone's plan and done-when: show each one fixed in the evidence and name it in `changed`. Then `mcp__studio__request_review`:

- **The card is read by game artists and producers, not developers (2026-11-27):** plain words, no code words (draw calls, budget, evidence, commit, file names), and short: the Studio shows its own measure (size, phone check, look, rules) beside your words, so never repeat its numbers;
- `title` "M<n> · <name>"; `summary`: what the playable does now, in one or two sentences (at most 40 words), then one line with technical, creative and release readiness apart, a few plain words each (§8 final rule), e.g. "Technical: runs, within the limits · Creative: 1 issue open · Release: phone not tested";
- `changed`: what changed, in the director's words, the most important first: at most 5 lines, each under 15 words; `playtest`: 3–5 things to try by hand, written as instructions with what should happen ("Drive into a fence: the bulldozer stops"), never questions. **A choice is not a review item:** a value you set on your own judgement that the director may want otherwise (a camera size, a speed, a layout) goes on an `mcp__studio__ask_decision` card before the review, or is stated plainly in `changed` as done; the review card has only Approve and Request changes;
- `stills`: `evidence/<M>/compare.webp` first when the playable has a reference, then portrait and landscape of the main state, then the other passing pairs; `clip`: `evidence/<M>/play/clip.mp4`;
- `lines` (D-183): one entry for **every** brief line the Studio's message listed for this milestone: `{ line: "L08", status, evidence }`, status `built` (evidence: the still, the clip, the passing rule or the number that shows it), `changed` (on purpose: whose decision, e.g. "the director's note in round 2"), `missing` (why, and where it goes now), `not-checked` (why). A line left out shows on the card as missing evidence, and a `built` line is never claimed without its evidence. Each line once, and only this milestone's (the Studio refuses another). A line the director changes after you report it is out of date until you build and report it again. A note that contradicts a line, adds one or drops one goes to `mcp__studio__propose_brief_change` (`{ line, text, why }`, `{ add: <section>, text, why }`, `{ drop: <line>, why }`) before you build it; a line added there joins this milestone's lines;
- `scorecard`: one entry per category in scope (PLAYABLE §5 and VISUAL §10 names) and per common QA item checked, severity P0–P3 or `ok` with the evidence (a file, a number), **`not-verified`** for anything not observed (the phone, sound by ear, a first-time player). Never average away a P0/P1. **The scorecard is the director's:** each open issue is shown on the card with two answers, a defect (P0–P2) "Fix in the next round" or "Fine for now", polish (P3) "Carry to the next milestone" or "Fine for now", so the P3 lines left are only polish outside this milestone or needing a choice; write its evidence as what the player sees and what fixing it would change, in plain words. Notes about the kit or the Studio's tools (a kit bug fixed, a flag for the Studio) go into `PLAN.md`'s log, never into the scorecard. **An issue you cannot fix without the director's choice** (moving the map, changing the guide) is not a scorecard line that says "it needs a decision": put it on one `mcp__studio__ask_decision` card with the options and your recommendation before the review, then fix it and hand over.

Log line in `PLAN.md`: time, what was checked, what is Not Verified. End the turn.

## Checks for a request (E1, E2…)

A request outside the plan (Ask the AI to fix, a director's request) has no round zero (D-159): its Build phase checks **only what the change can affect**, then hands over. Always: the check that failed, run again and now passing; `yarn build` and `yarn budget`; the first frame in portrait and landscape (`evidence/<E>/first-portrait.png`, `first-landscape.png`). Then the rows the changed files call for:

| The change touches | Also check |
|---|---|
| Start-up, the ad hand-off, MRAID ready / viewable, the end card's store button (`kit/src/ad/`, `kit/src/scene/start.ts`, lifecycle) | the network check for the networks it fails on (`node kit/check/network.mjs dist/index.html evidence/<E>/networks.json --only=<ids>`); the end card in both orientations |
| Gameplay rules, systems, numbers, input | one bot run to the end card in portrait; the states it changes, staged, in both orientations |
| Look: models, materials, lighting, camera, FX, UI | the stills of the states it changes, both orientations, beside the approved milestone's same stills (`compare.webp` when the playable has a reference) |
| Sound | a clip with sound of the moments it changes, measured |
| Size only (textures, compression) | the budget, and the stills of what was recompressed |

Do not re-run the whole milestone's evidence (every still, both bot runs, the long clip) for a change that cannot affect it: E1's round zero did, for a start-up wiring change, and took 26 minutes and $4.98. The review card's `scorecard` names what you checked with the evidence, and **`not-verified`** for what the change cannot affect and you did not run, with the reason in a few words; `clip` is `null` unless the change touches motion or sound. The full set stays for milestones and before a Release.

## Checks for a round of changes (round 2 on, D-183 B7, D-217)

From a milestone's second round there is **no round zero** (D-217): the build step makes the director's notes, checks what its changes can affect, and hands over itself. Name the kinds of file you changed, in the editor's words: **map** (`layout.json`), **look** (materials, animations), **settings** (`config.json`, its spec, options), **FX** (`effects.json`), **screen UI**, **assets** (models, textures), **sound**, **code** (the project's `src/` systems). Check **only what those can affect**, by this table; every other piece of the milestone's evidence stands from its earlier round, and the review card says which (`not-verified` with "unchanged since round <n>" where you did not run it). Round zero's own fixes in a first round capture again by the same table.

The approved board (§5) stays in `compare.json` for every state the round's changes can touch. **Every earlier note of this milestone still holds** (D-230: 12–18 % of the notes repeated one already given): capture again the after pair of every note answered in an earlier round of this milestone (`--only` with their pair ids: cheap), beside its approved after still; a note whose fix has gone back is a defect to fix now, and the card's `changed` gives one short line per earlier note ("round 2's taller stack: still as you asked"). Always: the first frame in portrait and landscape; every note of the director's answered in `changed`, each with its before-and-after pair in the orientation it was reported in (G-13). The packed build is the Studio's: it builds and measures it when you hand over (budget, both orientations, every rule), so do not run `yarn build` or `yarn budget` for the check. Play a rule you changed on the preview (`node kit/check/rules.mjs <preview> tools/brief-rules.json tools/rules-bot.mjs evidence/<M>/rules.json`).

| The round touched | Also check | Leave as it stands |
|---|---|---|
| **settings** | one bot run to the end card in portrait; the rules bot (`kit/check/rules.mjs`) when the playable has rules; the states whose numbers changed, staged, both orientations. A camera key changed (size, angle, follow): treat it as **map** too | the compare sheet, the look in numbers, the sound clip, the code pass |
| **map** | the open-backs check; the first frames beside the reference (`compare.webp`) and the look in numbers; the camera sweep; one bot run to the end card (a moved pad or zone can break the loop) | the sound clip, the code pass |
| **look**, **FX** | the stills of the states they show, both orientations, beside the reference (`compare.webp`) and the look in numbers; a short clip when they move (an effect, an animation) | the bot runs, the rules, the sound clip, the open-backs check |
| **screen UI** | the HUD and end-card stills in portrait, landscape and the tall phone (390×844); nothing the UI covers; the store button's network check when the button changed | the bot runs, the rules, the open-backs check, the camera sweep |
| **assets** | the budget; the glb check (`node kit/ship/validate-glb.mjs`) and the parts viewer; the stills beside the reference; the open-backs check for models; the code that looks objects up by name | the rules, the bot runs (unless a renamed node broke a lookup) |
| **sound** | a clip with sound of the moments it changes, measured (`kit/check/audio.mjs`) | everything visual |
| **code** | the code pass (§4) on the round's diff; the rules bot; one bot run to the end card; the states the system shows, staged, both orientations | the compare sheet, the look in numbers, the open-backs check (unless the code places objects) |

Run the milestone's **full set** when the kit or the start-up changed, a file of no known kind changed, three kinds or more changed, or the milestone makes the playable release-ready. The Studio's own measure at the hand-over (build, budget, both orientations, every rule) runs in every round regardless, and the Studio names on the card what the round changed. When you are unsure whether a kind can affect a check, run the check: a missed side effect costs a round, an extra check minutes.

## What failure looks like

- Stills only in portrait, a blank or failed pair handed over, or a state staged by teleport called "played".
- "Fixed" with no before/after pair; a category scored that was never observed.
- A note sent back a second time answered with another patch; a reference the director named never shown beside the build.
- A milestone of a playable with a reference handed over with no `compare.webp` made this round, no
  `open-sides.json`, or a difference it shows scored `ok` (the Studio lists what is missing on the card, and the
  director can approve without it only by recording why).
- A step list left "now" after you handed over.
- A scorecard line that says it needs the director's decision (it belonged on a decision card before the review), or a note about the kit or the Studio on the director's card.
- A milestone's review with no clip, or sound called fine without the measurement (a request's needs a clip only when it touches motion or sound).
- A request that re-ran the whole milestone's evidence for a change it cannot affect, or skipped the check that failed.
- Clear in-scope polish left on the card for the director to send back, or carried polish not shown fixed.
