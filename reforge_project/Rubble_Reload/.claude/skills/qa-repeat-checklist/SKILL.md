---
name: qa-repeat-checklist
description: Use before every review of this playable (from milestone-review, or when the director asks whether the build has Supercent's usual QA problems) — checks the build against the studio's most repeated QA items from 58 released playables (kit/check/qa-repeat.json), each with evidence, and reports them into the review's scorecard. Not a general code or accessibility review.
---

# Common QA issues at Supercent (before every review)

**Paths are relative to the project root** (the folder holding `PLAN.md`), never to this Skill's folder. `<M>` is the milestone; evidence goes to `evidence/<M>/`.

**Commands:** every path written out; no `X=…` variables, `$…` or `$(…)`, no `node -e` or `python3 -c` (write a script in `tools/` instead: it runs without asking); `&&`, `;` and pipes into `head` or `grep` are fine when every part stays in the project or a folder the director handed over. Read files with the Read, Glob and Grep tools. Anything else stops for the director's permission (the Studio's S4 walk-through).

The list is `kit/check/qa-repeat.json`: the items that came back most often in the studio's QA history (8,366 items over 58 playables; one in five repeated an earlier item of the same playable). Each item has `id`, `title` (what the director sees on the review card as "Common QA issues at Supercent"), `count`, `check` (how to check it) and `guideline` (the rule it comes from: read that section, do not copy it). The arcade idle family's four (stack response, selling, machines, pads; from Ryan's Benchmark Gallery) also have `appliesTo` and `benchmark`: the playable QA holds that area to. Do not edit the file; propose a change to the director instead.

## Steps

1. Read `kit/check/qa-repeat.json`.
2. For each item, decide **in scope**: does this milestone build or change what the item is about? (The end card only once it exists; sound once there is sound; feel values from the first milestone with movement; variants and tunables from the first build.) An item whose subject exists in the build and was touched by this milestone is in scope; when unsure, it is in scope. **In a round of changes** (round 2 on, the Studio's message names what the round touched): only the items those kinds can affect are checked again; the others keep their earlier grade, marked "unchanged since round <n>" (the `milestone-review` Skill's "Checks for a round of changes").
3. Check each in-scope item as its `check` says, against the **build**, with evidence you can point to: a still or clip from `evidence/<M>/` (the `milestone-review` Skill's manifest and playthrough), a number from `evidence/<M>/audio.json` or `yarn budget --json`, a line in `PLAN.md` (feel values, tunables, scale ratios). Reuse evidence already captured; capture more only where it is missing (`node kit/capture/freeze.mjs <preview> evidence/<M>/<id> --setup "<stage>" --sizes 576x1024,1024x576`).
4. Grade each in-scope item with `docs/PLAYABLE_GUIDELINES.md` §5's severities: **ok** (checked, nothing found), **P0–P3** (found: what the player sees, where, the file), **not-verified** (in scope but not observable here: the phone, sound by ear). Fix a finding with one clear answer before the review and check it again; the grade is then the state after the fix, with both files as evidence.
5. Write `evidence/<M>/qa-repeat.json`:

```json
{ "milestone": "M3", "items": [
  { "id": "guide-arrows", "inScope": true, "severity": "ok", "evidence": "one arrow per step, gone on completion; evidence/M3/sell-portrait.png, evidence/M3/sell-landscape.png" },
  { "id": "end-card", "inScope": false } ] }
```

6. Hand the in-scope items to the review card's `scorecard` (in `mcp__studio__request_review`, posted by `milestone-review`): `category` = the item's `title` exactly as in the file, `severity`, `evidence` (what was checked and the file). Out-of-scope items are left off the card and named in one line of the `PLAN.md` log entry.

## What failure looks like

- `ok` with no file or number behind it; a still offered as evidence of motion or sound (feel, camera moves and sound need a clip or the measurement).
- An item marked out of scope although the milestone changed what it covers (a camera move added, a new effect, a new sound).
- A repeat: an item the director raised before showing up again. Say so in the item's evidence and in `PLAN.md` → Lessons, with its cause.

**Measured by the evidence run (D-230):** a debug overlay on a still (the fps counter, the inspector) fails its pair; a frame repeated side by side, a view mostly one flat colour, an object floating above what is under it and two solid objects inside each other are `LOOK` lines (`kit/check/frame-probe.mjs`). Report each item they cover from those results, with the still, as "measured"; never mark one of them checked by eye alone.
