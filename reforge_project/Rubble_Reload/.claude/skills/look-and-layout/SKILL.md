---
name: look-and-layout
description: Use for a playable's "M1B · Look and layout" — when the Studio's [Studio] line names the Look and layout step or its board, after M1's brief and plan are approved and before M2 builds anything. Draws one board the director approves: the plan top-down with every stack, counter, pad, tray, rail and the player's start labelled with its brief line, one reference frame for each surface (ground, water or terrain, characters and vehicles, props, HUD, end card) with its source, the reference's colours, and each difference the brief makes on purpose. Builds nothing. Not for building the map (that is M2's layout-from-reference) or for the reference study itself.
---

# Look and layout (M1B, D-230)

**Why this step exists.** The pilot's directors asked for 3 changes for every approval of a build milestone, and 62 % of
their notes were preferences nobody had written down before the build: where the stacks, counters, pads and trays go
(a third of all rounds), the ground and water (a quarter), the colour and light (a quarter). One picture the director
approves before anything is built settles them for the price of one review instead of five rounds.

**M1B builds nothing:** no file in `assets/` or `src/`. It writes `evidence/M1B/` and its review card only. Paths are
relative to the project root (the folder holding `PLAN.md`).

**Commands:** every path written out; no `X=…` variables, `$…` or `$(…)`, no `node -e` or `python3 -c` (write a script in
`tools/` instead).

## 1. Read first

`mcp__studio__report_step` with: Read the brief and the study · Draw the plan · Pick the frames · The colours · Make the board (first one `now`).

1. The approved brief (`PLAN.md`, its lines L01…) and the plan (`evidence/M1/plan.json`: which milestone delivers which line).
2. The reference study: `PLAN.md` → `## Reference study` (Sources, Key numbers, Assets, Coverage) and
   `references/study/<ref>/` (`sheet.webp`, `map/map-view.webp` and `map/map.md`, `stills/`, `play/shots/`).
   **No `references/study/`** (the playable named no reference): the game pack's studies instead, in the pack folder
   the Studio's note names (`<pack>/shared.md`, `<pack>/studies/<study>/map/`, `stills/`), the one its
   `studies/versions.md` ranks first unless the brief says otherwise. **No pack study either** (a game with no pack): the
   plan from the brief's Map and Flow lines and the title rules in `references/planning-notes.md`, every surface
   `"still": "none"` with why, and one `ask_decision` before the hand-over: the director attaches a picture of the look
   they want, or you draw from the brief alone (recommend the first).
3. `## Interview`: what the director said to take from each reference and what to leave.

## 2. The plan, top-down and labelled

Draw `evidence/M1B/plan.svg` (an SVG written by a small script in `tools/`, read by the sheet like any picture) and write
each part's place into `board.json` (`plan.labels`: `"at": [x, z]` its centre and `"size": [w, d]` its footprint, in
layout units, the same scaled numbers the SVG draws): M2 builds every part at that place. The play area to scale, from the reference's `map.md` (its footprints, the player's start, the camera's first frame in portrait
and in landscape as two outlines), scaled to this game's actors as `layout-from-reference` does (G-7), with:

- every stack, counter, field, pad, tray, machine, rail or conveyor, queue and the player's start, each a shape with a
  short label and its **brief line** ("Counter · L05");
- where each later unlock appears (dashed), in the order the brief unlocks them;
- what surrounds the play area (walls, fences, water, road, decor), as the reference places it;
- each place where the brief differs from the reference, marked ("two counters, the reference has one · L07").

Every part the brief's Map, Flow and Rules lines place is on the plan, or written in `board.json` with why it is not.

## 3. One reference frame per surface

For each area, the still that shows how it will look, from the study (never one taken by eye from memory), cut to the
area when the whole frame would hide it (a crop saved in `evidence/M1B/`):

| Area | What the frame shows |
|---|---|
| ground | the floor, grass, sand or terrain, its texture and its edges |
| water or terrain | sea, river, cliffs, hills, when the playable has them (else not in the list) |
| characters | the player, the helpers, the customers or enemies, at their size on screen |
| props | the stacks and the items in them, the counters, pads and machines |
| hud | the money pill, counters, the guide arrow and hand, in portrait and in landscape |
| end card | the end card in portrait and in landscape |

A surface the brief changes ("a snowy ground instead of 001's grass") shows the reference's frame **and** what changes, in
words on the label; a new look with no frame anywhere is asked with one `ask_decision` before the board is handed over.

## 4. The colours

Each area's colour as the study measured it: `study.md` §2 (Visual profile, measured) or the pack's `shared.md` look
table, as `#rrggbb` with that source (the ground, the sky or background, the light, the props' main colours). An area the
study did not measure: a small script in `tools/` that reads the mean colour of that area of the still (a crop of the
first frame) and prints `#rrggbb`, its source "sampled from <still>, x–y". Never a colour by eye; `look.py` compares two
frames' light (brightness, warmth) and gives no colour of an area. Draw them as swatches in `evidence/M1B/palette.svg`,
each named ("ground · #7fa34c · study.md §2").

## 5. The board

1. `evidence/M1B/board.json` (the Studio checks it):
   ```json
   { "plan": { "image": "evidence/M1B/plan.svg", "labels": [{ "name": "Counter", "line": "L05", "at": [4.5, -2], "size": [3, 1.2] }, { "name": "Player start", "line": "L03", "at": [0, 0] }] },
     "surfaces": [{ "area": "ground", "still": "references/study/bm001/stills/00m26s-first-frame.webp", "source": "BM 001 played, 00:26" }],
     "palette": [{ "area": "ground", "hex": "#7fa34c", "source": "study.md §2, BM 001's ground" }],
     "differences": [{ "text": "Two counters; the reference has one", "line": "L07" }] }
   ```
   Every area of §3 is in `surfaces` (`ground`, `characters`, `props`, `hud`, `end card`, and `water or terrain` when there
   is any); one the playable does not have has `"still": "none"` and why in `source`.
2. `evidence/M1B/board-sheet.json` for the sheet tool, a JSON list `[{ "file": "plan.svg", "label": "Plan" }, …]`
   with each path **relative to that file** (`plan.svg`, `../../references/study/bm001/stills/…`): the plan first, then
   each surface's frame labelled "<Area> · <source>", then the palette:
   `node kit/capture/sheet.mjs evidence/M1B/board-sheet.json --out evidence/M1B/board.webp --title "<playable> · look and layout" --height 520`.
3. Read the board yourself: every label readable, nothing cut off, each frame the area it names.

## 6. Hand it over

`mcp__studio__request_review` titled `M1B · Look and layout`:
- `summary`: in two sentences, how the playable will look and how its map is laid out, and the reference it follows.
- `changed`: at most 5 lines (the card rule): each difference from the reference first ("Counters: two, side by side,
  L07"), then the areas the director should look at ("Ground: 001's grass, as its first frame").
- `stills`: `evidence/M1B/board.webp` first, then the plan, then the frames the director will want large.
- `playtest`: what to check ("Is everything where you want it? Is this the ground and the colour you want?").
- `scorecard`: one line per area with its source, `ok`; anything with no reference frame `not-verified`, with why.

The director's notes come back as a round of changes: answer each one on the board; a note that changes, adds or drops a
line of the brief goes to `mcp__studio__propose_brief_change` first. M2 then builds to the approved board
(`layout-from-reference` compares its first frames with the plan).

## What failure looks like

- Anything built: a file in `assets/` or `src/`.
- A frame with no source, a colour picked by eye, a surface left out without why.
- A plan with a part no brief line names, or a brief line of the Map or Flow with no place on the plan.
- A board that copies a reference the brief changes on purpose, or changes one it asks to match, without saying so.
