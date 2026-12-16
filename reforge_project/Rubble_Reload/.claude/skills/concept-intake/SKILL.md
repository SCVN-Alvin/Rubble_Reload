---
name: concept-intake
description: Use for a playable's interview and its M1 "Concept & plan" — when the Studio starts the interview before the reference study, or concept intake, or the director hands over a new brief and references and asks what the AI understood. Interviews the director in one round from drafts (what to take from each reference before the study; the flow, the numbers, the end and the versions after it), then proposes the one-page brief in the planners' sheet and the milestone plan, every milestone naming the brief's lines it delivers, as M1's review. Not for general design or research work outside this playable.
---

# Concept intake: the interview and the brief (M1 · Concept & plan)

**Paths are relative to the project root** (the folder holding `PLAN.md`, named in full in the Studio's message), never to this Skill's folder. Evidence goes to `evidence/M1/`.

**Commands:** every path written out; no `X=…` variables, `$…` or `$(…)`, no `node -e` or `python3 -c` (write a script in `tools/` instead: it runs without asking); `&&`, `;` and pipes into `head` or `grep` are fine when every part stays in the project or a folder the director handed over. Read files with the Read, Glob and Grep tools. Anything else stops for the director's permission (the Studio's S4 walk-through).

Follows `docs/PLAYABLE_GUIDELINES.md` §2A (understand and plan, G-17 variants) and `docs/VISUAL_GUIDELINES.md` §2 (visual profile). Read those sections; do not copy them into `PLAN.md`.

**Nothing in `src/` or `assets/` changes here.** Only `PLAN.md` (outside the Studio's markers), `references/` (downloads) and `evidence/M1/`.

## Why this Skill asks before it plans

The director knows what they want to make and has usually written less than a planner's deck. On six real planning decks, an intake that asked only what blocked and assumed the rest recovered a third of what the planner meant and guessed wrong 46 times; one round of drafted questions recovered 60 % and guessed wrong 21 times (D-183). The biggest losses were the order of the flow, what to take from each reference, the end, and the versions. So: **draft everything you can, then let the director correct the drafts in one round.** A draft they can fix beats an empty question.

## The brief sheet

The planners write every playable on the same sheet. The interview fills it; the brief you propose is it.

| Section | What goes in it |
|---|---|
| `base` · Starts from | the game; the earlier playable this one starts from; what changes against it |
| `intent` · Why it should work | the hook, and the hypothesis the playable tests |
| `references` · References | each reference: what to **take** from it and what to **leave** |
| `flow` · Flow | the beats from the first touch to the end card, in order (planners write 7 to 12) |
| `map` · Map and first screen | the zones, where the player starts, what the first screen shows |
| `rules` · Rules and numbers | what is collected, sold, unlocked or cleared; prices, levels, lives, timers, limits; win and fail conditions |
| `guidance` · Guidance, camera, UI and effects | only where this playable differs from the game's usual answers |
| `end` · End | what triggers the end card; the win card and any fail card |
| `versions` · Versions | the variants to ship and the hypothesis each tests; what stays tunable (G-17) |

Every line carries a **mark**: `said` (the director's words: the brief, an answer, a slide of a deck they attached; `source` says which) · `from` (a named earlier playable or reference; `source` names it) · `usual` (the game's usual answers, below) · `guessed` (your own guess: the director sees it highlighted and checks it). At most 40 lines, each under 240 characters; a list of numbers of one kind is one line. Write each line as one concrete statement ("the bulldozer starts at the edge of the gem field"), never a topic ("start position").

**A planning deck among the references** (B4): the director's own planning document, the richest brief there is. A
`.pptx` (or a Google Slides deck downloaded as `.pptx`): `node kit/ship/py.mjs deck.py references/<deck>.pptx
evidence/deck/<name>.md --images evidence/deck/<name>`, then Read the text and the pictures of its map and play slides
(it flags what it could not keep: a picture of a kind it cannot save, merged table cells, grouped shapes); a
PDF: the Read tool, page by page. A playable made before the kit had `kit/capture/deck.py` has no reader: ask the
director (`ask_decision`) to attach the deck as a PDF, or to update the kit. Fill the sheet from it, each line marked `said` with its slide as the source ("slide
6"). **With a deck, the interview's list below changes: a question is asked only for what the deck leaves out, and for
the deck's own contradictions**; the flow, the numbers, the first screen and the end are never put back to the director
for confirmation when the deck states them (the brief shows them, marked said, and the director checks them there).
Contradictions (a settings slide and a
play slide that give different prices, a flow list and a play slide that disagree): planners' decks often hold both,
and the build must not pick one silently. A deck that hands a point to an earlier playable ("same as 039") makes that
line `from` 039. Planners write the base playable, the flow and the end; they rarely write the camera, the networks or
the orientation: those come from the usual answers, not from questions.

**The game's usual answers:** `usual.md` in the game's pack (the Studio's note names the pack folder) and the shared `usual.md` beside the packs. **Never ask what they settle**; write it as a `usual` line so the director can still overrule it.

## Part 1 — before the study (the Studio's message names "Interview, part 1")

Runs when the playable has references, before the reference study. Its answers tell the study what to look at.

1. `mcp__studio__report_step` with: Read the brief · Read the references' names · Ask before the study (first one `now`).
2. Read `PLAN.md` (the brief, the references list) and the names and notes of every file in `references/`. Read the brief's words, any planning deck (above) and any concept document or picture now (the Read tool; PDF: `pages`). **Do not play, record or study a playable or video yet**: that is the study's job.
   - **A plan from Planning** (`references/planning-plan.json`, D-230): the planner's whole plan, read in full: `flows` (each step, its camera and arrows), `map` (areas, objects, unlock pads and prices), `endCard`, `winFail`, and `references` (each with its `role` and `use`). Its values are brief lines marked `from` with the plan as their `source`, never guessed over. Every `playable_link` it cites is a reference like any other: the study plays it (its `refs/…` frames are what the planner saw, not a playthrough), and the `references` question asks what to take from it, its `role` as your draft.
   - **The planning notes** (`references/planning-notes.md`, written by the Studio from Bomi's planning library, D-230): the game's versions by share of spend with their Luna previews, the top playables' cameras, the planners' title rules. A playable named without its version is the version that spent the most; where the brief and the game's pack are silent, the title rules' flow, map and rules are your drafts (marked `from`, source "title rules"), never over the brief or a reference.
3. Find what the brief builds on: the game, the earlier playables it names ("like Playable 003"), the reference notes the Studio wrote.
4. Ask with ONE `mcp__studio__ask_interview` card, only:
   - **What to take from each reference** (one `references` question): every reference the brief or `references/` names, each with your drafted take and leave lines. A reference the brief names for one thing ("XP Hero 008's map") is taken for that thing.
   - **Where the brief and its references contradict each other** (a `choice` each), e.g. the brief names one playable's map and the concept's sketch shows another's.
   - **When the brief is too vague to name a base or a loop:** the first question offers 2 or 3 one-line pitches, each anchored on a named earlier playable of the game (a `choice`).
   Then end the turn.
5. **After the answers** (`[Studio] The director answered …`): write each into `PLAN.md` under `## Interview` (the question, the answer, "director, <date>"; "You pick" means your draft stands). The study reads them. End the turn.

## Part 2 — M1, turn 1: read, then ask

1. `mcp__studio__report_step` with: Read the brief and the study · Draft the sheet · Ask before the plan (first one `now`).
2. Read `PLAN.md` (the brief, `## Interview`, the references list, targets) and every file in `references/`. **When M0 was approved, read its study first** (`PLAN.md` → `## Reference study`, `references/study/<ref>/`: the sheet, the plan, the stills; the game pack's study it names): the key numbers, the flow and the asset table come from it, not from a fresh look; the plan converts each asset in the milestone that first uses it, from the source its row names (D-116).
   - images and PDFs: the Read tool (PDF: `pages`); a planning deck: `deck.py` (above), unless part 1 read it already (`evidence/deck/`);
   - a video: `node kit/capture/scene-frames.mjs references/<file>.mp4 --out evidence/M1/frames/<name> [--threshold 0.3] [--max 40] [--every 2] [--dedupe 0.04]`, then Read `evidence/M1/frames/<name>/index.json` and the frames in time order. Its sound is not read here: if the sound matters, add the D-087 choice to the card (step 5);
   - a link in the brief: first `node kit/capture/fetch-video.mjs <url> --out references/links --check`. Download only footage that is public (availability `public` or `unlisted`) or a Google Drive link of the Workspace account (D-087); otherwise ask the director to attach the file. Then `node kit/capture/fetch-video.mjs <url> --out references/links [--max-minutes 10]` and read it as a video.
3. **A playable no study covers** (no M0 ran): never play, record or study a playable yourself in M1. When the brief names none, the base playable is a question on this card (a `choice` of the game's earlier playables that fit, the one you recommend first); once the answers settle one, turn 2 asks the Studio to study it.
4. **Draft the whole sheet** for yourself: every section, every line marked. Where the brief names a reference and is silent on a point, the reference's way is the line (`from`, D-117: the gate's M2 spent two rounds bringing 001's loop back). Where the brief's words differ from the reference and the brief does not say it is on purpose, that difference is a question.
5. Ask with ONE `mcp__studio__ask_interview` card (the Studio takes one card per part). **At most 8 questions across part 1 and part 2 together, any `ask_decision` during the interview included**, the ones that change the build most first. Each carries your draft; the director answers any, skips any, or says "You pick" (your draft stands). In this order of value:
   1. **The flow** (a `list`): your drafted beats from the first touch to the end card, for the director to reorder, edit, add to or remove from. Write each row as the planners write a play slide: **the beat; what appears or changes when it happens** (an unlock's machine, helpers, a new counter, a new resource); **where the guide points next and on what condition** ("at 10 wood, to the counter"); **any camera move** ("the camera shows the new area, then returns"). Say where each row came from.
   2. **The progression and its numbers** (a `list`): the unlocks in order with their prices, or the levels, lives and timers, from the study or the reference; carrying limits and what a customer or an order asks for; the director may say "tune later".
   3. **The first screen and the screen's UI** (a `list`, always asked unless a deck states them): what the first screen must hold (the first target, what the player is told to do) and every on-screen element (counters, bars, timers, the store button, the sound button), each a row to fix; where things stand and how they look is the board's (M1B), never drafted here.
   4. **The end** (a `choice`): what triggers the end card, and whether there is a fail; what the win card and any fail card show.
   5. **The versions to ship** (a `choice`): one, or which two, and what each tests.
   6. **Every difference between the brief and its reference** that is not on purpose (a `choice` each, or one question for several small ones: "all the reference's way / all the brief's / say which"); the reference's way first and recommended when the brief asks to match it.
   7. **Feel values that differ from QA's standard** (one `choice`, "Where <reference> and QA's standards differ"): recommend the reference's way for the areas the brief names the reference for, QA's standard for the others; options as recommended / all the reference's way / all QA's standards. The values and their benchmarks are in the Reading (step 6).
   8. **How to read a clip** when its sound matters: **Internal: frames and sound measurement (recommended)** / **Gemini Pro by hand**.
   **Never ask** what the brief or an answer says, what the usual answers settle, or what the study measured. Never a blank question: a `words` question carries your draft too. Write for a non-developer in the games industry: portrait, landscape, end card, unlock, variant; no developer words.
6. Write the technical **Reading** into `PLAN.md` under `## Reading` (never between the Studio's markers), the detail the director does not need to read:
   - the visual profile draft (VISUAL §2 table, one line per area, the reference image for each): the board (M1B) settles the look with the director, so draft it from the study and leave the choices to the board;
   - the feel values to baseline later (G-12) as a table, **Feel value · Value · Source · QA's standard**: the last column names the benchmark QA reviews that value against and its value (from the study's `### Feel standards` and `references/study/benchmarks.md`; when either is missing, run `node kit/report/benchmarks.mjs --packs <game packs folder> --game <the pack's folder name> --ref <the numbers the brief names> --out references/study/benchmarks.md` first), or "none found". A benchmark value comes from its study with the study's source; one its study does not give is "not studied", never worked out from another value;
   - the tunables (G-17); **an intro before the first move is always one of them** (G-16, D-128): on or off as the reference's best-spending version has it, about 3 s at most, ending on the playing view, a tap skips it;
   - the assets table (D-041 order, the `unity-asset-export` Skill's step 1 only: list, do not export): asset · needed for · Unity source (repo, branch, path) or missing (easy / difficult). No gap cards here: the missing ones go in the plan.
7. End the turn. If nothing is open (rare: a deck attached that answers everything and contradicts nothing), skip the card and go to turn 2.

## M1, turn 2 — after the answers: the brief and the plan

0. **A playable to study first** (Will, 2026-11-19: "study it first"): when no reference study ran and the answers (or "You pick" on your own draft) settled a playable to start from or to take from, write the answers under `## Interview` in `PLAN.md`, call `mcp__studio__request_study` once with its name and which answer chose it, and end the turn: no brief, no plan and no `request_review` in that turn (the Studio refuses M1's review while the study waits). The Studio runs the reference study as M0, the director approves it, and M1 comes back to this turn with the study and the answers: do not ask them again.
1. **A contradiction in the answers** (an answer that conflicts with another, with the brief, or with the study): ONE follow-up `ask_interview` card with `followUp: true`, `contradiction` naming the answers that conflict, and only those questions (at most 3), then end the turn. A conflict is raised, never settled silently. After the follow-up the interview is closed: there is no other second round.
2. If Gemini Pro was chosen for a clip, post `mcp__studio__ask_video_review` (clip under 10 MB with a neutral name, a prompt asking for `mm:ss | …` lines) and end the turn; carry on when its answer comes (evidence, never acceptance).
3. **Propose the brief** with `mcp__studio__propose_brief`: `{ lines: [{ section, text, mark, source? }] }`, the whole sheet, the answers folded in (an answer is `said`; "You pick" keeps your draft's mark). The Studio checks it, numbers the lines and shows it to the director; if it refuses, fix what it names and send it again. Its reply lists the lines with their ids (L01…). **Sending it again** (a refusal, or the director's notes on M1 before they approve it): give each line you keep its `id`; a line the director changed or kept on the brief stays in their words, and stays on the sheet (the Studio refuses otherwise); a new line has no id.
4. **Plan the milestones: at most 4 build milestones (D-217; the Studio refuses more).** The Studio adds **M1B · Look and layout** (the board of how it will look and where everything goes, the `look-and-layout` Skill, D-230) between M1 and M2 by itself: never plan it. Leave to it what only a picture settles (the ground, the colours, the exact places): the brief's Map lines say what the map holds, and M2, which builds them, places them where the board shows; M1B delivers no line of its own. M1 is this one; then, by default, **M2 · Map, player and the core loop** (layout first, D-047; the first frame shows the objective; the loop's first beat playable) · **M3 · The rest of the flow** (the other beats, unlocks, helpers, new areas) · **M4 · End card, sound and feel** · **M5 · Polish and release** (small: the whole-playable pass, §2D, lifecycle, the end card's store button, the device; the size, the requests and the ad networks are the Studio's Release build's, never re-measured by hand). No separate QA-and-polish milestone: round zero does QA and fixes polish in every milestone (D-117). Every milestone costs a plan, round zero, the Studio's build check and a review, so fewer, fuller milestones finish sooner; a playable with a short flow may need only 3. A brief too big for 4 says why in the summary, and what a later version could add. Each milestone: title, goal (one sentence a director understands), done-when (2–5 checks you can show with evidence), `estimateMin`, and **`lines`: the ids of the brief's lines it delivers**. Every line of Flow, Map, Rules, Guidance, End and Versions belongs to exactly one milestone, or is listed in `notInThisBuild` (never both); every milestone names at least one of those lines (Starts from, Why and References alone are not enough). The Studio refuses a plan where one does not.
5. **Estimates** come from the Studio pilot's measured AI time per approved milestone (D-217; 55 people, 17–25 Nov 2026, review rounds included, medians): map and player ≈ 70 min · one group of flow beats (a loop, a helper, an unlock chain) ≈ 100 · end card, sound and feel ≈ 160 · polish and release ≈ 300 (measured on few playables yet). So M2 ≈ 150–170, M3 ≈ 100 per group of beats it carries, M4 ≈ 160, M5 ≈ 300; a large new system (defense waves, a boss) adds ≈ 200. Scale by how much of the brief each milestone carries; the total is usually 10–15 hours, not days.
6. **Usage:** `weekShareEstimate` is the plan's share of a week of Claude usage, **estimated**. Use the basis the Studio's message gives (e.g. "1 h of agent work ≈ n % of a week"); if it gives none, write `null` and say "week share: not estimated (no basis yet)". Never present it as measured.
7. Write `evidence/M1/plan.json` (the Studio reads it when the director approves M1 and writes the milestones from it):

```json
{ "milestones": [{ "title": "M2 · Map and player", "goal": "…", "doneWhen": ["…", "…"], "estimateMin": 60, "lines": ["L08", "L09"] }],
  "notInThisBuild": [],
  "assetsMissing": ["Rotary cannon (difficult model): not in luna_bulldozermaster playable001–008"],
  "weekShareEstimate": 12 }
```

   `milestones` starts at M2 (M1 is this review). Titles as `M<n> · <name>`.
8. Post `mcp__studio__request_review`: `title` **"M1 · Concept & plan"**; `summary` = the core loop in one sentence, the number of guesses left on the brief, the total estimate in hours and "≈ x % of a week (estimated)"; `changed` = one line per milestone: "M3 · Core loop — <goal> — ≈ 300 min", then one line per missing asset; `playtest` empty; no stills unless you made an image worth showing; no scorecard (nothing is built). The director reads the brief beside the plan, keeps or changes each guess, and approves. End the turn.

## What failure looks like

- A question in plain text instead of the card, a second card in the same turn or part, more than 8 questions in all (decisions during the interview included), a follow-up before the answers or without its contradiction, or a second round that is not about a contradiction.
- A brief sent again without its lines' ids, or with the director's words changed.
- A question with no draft, or one the brief, an answer, the usual answers or the study already settle.
- A brief line that is a topic, not a statement; a guess marked `said`; a `from` line that names no playable.
- A plan whose milestones a director cannot check ("refactor systems"), a milestone that names no line, or a line no milestone delivers.
- Anything in `src/` or `assets/` changed before M1 is approved.
- A playable played, recorded or studied inside M1 instead of through `request_study`.
- A brief's video read from its first frame only, or a private link downloaded.
- A plan that takes the brief's way where it differs from the reference it names, without the question or the brief saying it is on purpose.
- A feel value with no "QA's standard" (a benchmark or "none found"), or one that differs from its benchmark and is not asked.
- Guideline text pasted into `PLAN.md` instead of the section number.
