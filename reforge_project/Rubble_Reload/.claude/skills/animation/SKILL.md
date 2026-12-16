---
name: animation
description: Use when something in this playable moves or changes on its own over time and the director should see and tune it in the editor — a door opening, a pad bouncing, a crate popping or flashing, a character switching or blending between Idle, Walk and Run — by writing clips (assets/animations/<name>.anim), Animator Controllers (assets/animations/<name>.controller), an object's Animator in assets/layout.json, and the game code that sets the controller's parameters (keyClips). Not for particles and bursts (effects), camera moves (effects.json moves) or a one-off motion the code alone owns (kit/src/systems/tween.ts).
---

# Animation clips and Animator Controllers (the kit's `kit/src/scene/keyclips.ts`)

**Paths are relative to the project root** (the folder holding `PLAN.md`). The director edits the same files in the editor (`?edit`): the Animation window (Dope Sheet, Curves, Record), the Animator window (states, transitions, parameters, Preview) and the Inspector's Animator section. Write what they read; never a format of your own.

## What goes where

- **A clip** is a file `assets/animations/<Name>.anim` (folders inside allowed). Its name is its file's; one name once in `assets/animations` (the game looks clips up by name). Letters, digits, `_ - . ( )` and spaces.
- **An Animator Controller** is a file `assets/animations/<Name>.controller`: its states, the default state, its parameters and transitions.
- **An object may play one controller** (optional: the code can play clips by name without one, below): its node in `assets/layout.json` gets `"anim": { "controller": "<Name>" }` (Unity's Animator). Its clips move that object and the nodes under it.
- **A character's own clips** (the clips in its glb, e.g. `Bear_Idle`, `Bear_Run`) are states too: a state named after one of them plays it on the character's skeleton. The Animator goes on the character's object (the parent of its skinned mesh); its layout `clip` (the start clip) is then left to the Animator in the game.

## The clip file

```json
{
 "name": "Lift",
 "tracks": [
  { "path": "", "prop": "pos", "axis": 1, "keys": [[0,0,0,0,1],[0.5,2,0,0,1],[1,0,0,0,1]] },
  { "path": "Lid", "prop": "rot", "axis": 0, "keys": [[0,0,0,0,1],[0.4,-90,0,0,1]] },
  { "path": "Glow", "prop": "active", "keys": [[0,0],[0.5,1]] },
  { "path": "Lid", "prop": "color", "axis": 1, "keys": [[0,1,0,0,1],[0.2,0.3,0,0,1]] }
 ],
 "events": [{ "t": 0.5, "name": "Land", "arg": "dust" }]
}
```

- `path`: the node under the object (`""` the object itself, `"Lid"` its child, `"Arm/Hand"` deeper).
- `prop`: `pos`, `rot` (degrees, as the Inspector shows them), `scl`, or `active` (0 / 1, held until the next key; no `axis`). The look of a node with its own mesh (Unity's renderer and material properties): `color` and `emission` (r, g, b in 0…1 on axes 0, 1, 2), `alpha` (0…1, no `axis`), `visible` (the renderer on or off, 0 / 1, held; no `axis`), `uv` (its main texture's offset, u and v on axes 0 and 1: a belt's or an arrow's scroll; that node gets its own copy of the texture and of its material). A `color` key on one of several copies of a mesh tints that copy only and keeps it in its batch (no draw call more; a channel its material has at 0 cannot be raised that way); an `emission` or `alpha` key gives that node its own material copy (it leaves its batch: one more draw call each), so key those only where they are asked for; `visible` and `active` cost nothing.
- `axis`: 0, 1, 2 for x, y, z (r, g, b for a colour). Keys in time order: `[time in seconds, value, inSlope, outSlope, auto]`; `auto` 1 is Clamped Auto (the editor's default: write `[t, v, 0, 0, 1]` unless a shape is asked for); `[t, v]` alone is a straight line to the next key.
- The clip is as long as its last key. It loops unless `"loop": false` (played once, its last frame held).
- `events` (Animation Events): at a time `t` of the clip, a `name` and an optional text `arg` handed to the game's `onEvent` as the clip passes it (each loop again). For a sound or a burst at a moment of the motion; the game decides what each name does. In a Blend Tree only the heaviest motion's events fire (one footstep, not one per blended clip).

## The controller file

```json
{
 "states": ["Idle", "Run", "Jump"],
 "default": "Idle",
 "parameters": [
  {"name":"speed","type":"float","value":0},
  {"name":"jump","type":"trigger"}
 ],
 "transitions": [
  {"from":"Idle","to":"Run","conditions":[{"param":"speed","mode":"greater","threshold":0.1}],"duration":0.2},
  {"from":"Run","to":"Idle","conditions":[{"param":"speed","mode":"less","threshold":0.1}],"duration":0.2},
  {"from":"*","to":"Jump","conditions":[{"param":"jump","mode":"if"}],"duration":0.1},
  {"from":"Jump","to":"Idle","exitTime":1,"duration":0.15}
 ],
 "info": {
  "Run": { "speedParam": "runRate" },
  "Locomotion": { "blend": { "param": "speed", "motions": [{"clip":"Idle","at":0},{"clip":"Walk","at":0.5},{"clip":"Run","at":1}] } }
 }
}
```

- `states`: clip names (a clip of `assets/animations`, or one of the character's glb clips; a `.anim` of the same name wins). `default` plays from the game's start.
- `parameters`: `float`, `int`, `bool` (with their start `value`) and `trigger` (starts unset; used up by the transition it opens).
- `transitions`: `from` a state or `"*"` (Any State: from whatever plays, never back into the state it goes to unless `"toSelf": true`, which restarts it); `conditions` all true (`if` / `ifNot` for a bool or a trigger; `greater` / `less` for a float; also `equals` / `notEqual` for an int; `threshold`); `exitTime` (Has Exit Time) in the state's normalized time, 1 = its clip's end (under 1: checked each loop as the time passes it, as Unity's); `duration` the cross-fade in seconds; `"interrupt": true` lets a transition out of the state it goes to cut its cross-fade (Unity's Interruption Source: Next State). A transition with neither a condition nor an exit time is never taken. The first ready one in the list goes.
- `clipEvents`: the events of the character's glb clips, by clip name (`{ "Bear_Run": [{ "t": 0.1, "name": "Step" }] }`; the glb itself is not changed), as on a clip file.
- `info` (a state's own settings, by state name): `speed` (1 when absent) times a float parameter's value `speedParam` (Unity's Multiplier); `blend` makes the state a 1D Blend Tree: its `motions` (clips of `assets/animations` or the glb's) each at a value of the float `param`, the two around the parameter's value weighed, their times kept in step. A Blend Tree's state name is its own (no clip of that name); its motions need not be states.
- `graph` (where the Animator window draws each box) is the editor's: keep it when you edit a file, never write it.
- `machines` and `groups` (Unity's Sub-State Machines: each machine's path, "Combat" or "Combat/Air"; each state's machine by its name) only group the states in the Animator window: the game plays `states` as one list, so a transition, `default` and `play()` name a state as always. Keep them when you edit a file; a new state goes in no machine unless the director put the others in one (then add it to `groups` beside them).
- `layers` (Unity's Animator layers past the Base Layer, which is the controller's own `states` / `default` / `transitions`): each `{ "name", "weight": 0…1, "blending": "override" | "additive", "mask": { "parts": [...], "include": ["Armature/Hips/Spine/**", ...] }, "states", "default", "transitions", "info" }`, its own state machine on the controller's parameters, laid over the layers before it on the nodes its mask keeps (`include`: paths under the Animator's object, `x/**` with everything under it; no mask: every node its clips key). For a character that attacks while it walks (Lumber Chopper 006's Top Layer: weight 0 until it attacks), an upper-body layer over the legs' locomotion, a wave on one arm. Override puts the layer's values by its weight; Additive adds its clips' moves from their first frame (a breath, a recoil over any pose). The director ticks the mask's body parts in the Animator window (from the character's avatar); write `include` yourself only from the object's real node paths. In the code: `s.keyClips.setLayerWeight(path, "Upper Body", 1)` (Unity's SetLayerWeight), `getLayerWeight`, `layerState(path, layer)`, and `play(path, state, { layer: "Upper Body", fade })`. Animancer's way, with no controller (or beside its layers): `s.keyClips.addLayer(path, { name: "Arms", weight, blending, mask: { include: ["Armature/Hips/Spine/**"] } })` makes a layer the code plays on by name, `setLayerMask(path, layer, mask | null)` changes its mask (neither touches the controller's file); parameters set with `set` / `setTrigger` reach every layer, whether or not the Base Layer plays.

**An Override Controller** (Unity's Animator Override Controller) when characters share one state machine with clips of their own (a zombie and a farmer on the hero's Idle / Run / Jump logic): a `.controller` with `base` and `overrides` instead of states, played by an object's Animator like any controller (`"anim": { "controller": "Zombie" }`):

```json
{ "states": [], "base": "Hero", "overrides": { "Hero_Run": "Zombie_Run", "Hero_Idle": "Zombie_Idle" } }
```

- Its states, parameters, transitions, Blend Trees and layers are the base's; each original clip named in `overrides` plays the other clip in its place (a clip of `assets/animations` or one of the object's glb's). The state keeps its name: the code's `set`, `setTrigger`, `state` and `onState` see the base's state names. A clip not named plays as itself. An override may name another override as its `base` (the nearest swap wins).
- In the editor: the object's Inspector › Animator › Create Override Controller… makes one of its controller and puts it on the object; its rows (Original → Override) pick the clips. The Animator window shows and edits the base's graph (every object on it changes). Renaming a clip or the base controller in the Project window follows into its overrides.

**A Timeline** (`assets/animations/<name>.timeline`, the editor's Window › Timeline; Unity's Timeline) when a moment is a sequence the director should see and time: an intro that pans to the objective while the hero waves, an end card's build-up. `{ "duration": 5, "playOnAwake": true, "wrap": "none" | "hold" | "loop", "tracks": [...] }`, each track `{ "kind", "object"?, "muted"?, "items": [{ "t", "d"?, ... }] }`: `animation` (its object plays `clip` at `t`, `fade`, `speed`, `layer`), `activation` (its object active from `t` for `d` s, inactive outside them while it plays), `audio` (an object's Audio Source plays at `t`, stopped after `d` when given), `camera` (an effects.json camera `move` at `t`), `effect` (an FX `object` played at `t`, stopped after `d`), `signal` (`name`, `arg`: the game's `s.timelines.onSignal = (timeline, name, arg) => …`, for what code does: the CTA, the end card). In the code: `s.timelines.play("Intro")`, `stop`, `pause`, `time`, `onEnd`. The game logic stays in code; a timeline only says when.

## The game's code

`startProject(...)` resolves to `s`; `s.keyClips` is the player. Two ways, by the object's layout path:

**Direct (Animancer's way; the simplest, use it unless the director asks for a state machine).** The code plays a clip by name, a clip of `assets/animations` or one of a character's own (its glb's); no Animator Controller is needed:

```ts
const run = s.keyClips.play("Player/Hero", "Run", { fade: 0.25 });   // a 0.25 s cross-fade; null: no clip of that name
run.speed = stick.magnitude;                                          // its state: time, normalizedTime, speed, weight, isPlaying
s.keyClips.play("Player/Hero", "Run", { fade: 0.25 });                // the clip that plays goes on (restart: true starts it again)
const hit = s.keyClips.play("Player/Hero", "Hit", { fade: 0.1 });
if (hit) hit.onEnd = () => s.keyClips.play("Player/Hero", "Idle", { fade: 0.2 });   // each time it reaches its end
s.keyClips.current("Player/Hero");                                    // the state playing, or null
s.keyClips.play("Player/Hero", "Wave", { layer: "Upper Body" });      // on a layer: the arm waves, the legs keep walking
```

A clip's own **Fade** and **Speed** (Animancer's ClipTransition; the Animation window's "Play: Fade · Speed", `"fade"` / `"speed"` in its `.anim`) are what `play(path, clip)` uses when the code gives none, so the director tunes the feel in the editor and the code stays `play("Player/Hero", "Walk")`; `{ fade, speed }` given in the code win, and an Animator's transitions keep their own. Write them in the clip rather than repeating the same numbers at every `play` call.

**Animation Layers on the object** (layout `"animLayers": [{ "name": "Upper Body", "weight"?, "blending"?, "mask"?: { "parts", "include" } }]`, the Inspector's Animation Layers section, Add Component › Animation Layers): Animancer's layers with no state machine, made by the game's start (`addLayer`) after its controller's own, so the code plays on them by name. The director adds them and ticks the mask's body parts there; prefer them to an `addLayer` call in the code, so the mask stays visible and tunable.

**An Animator Controller** (states, parameters, transitions; Blend Trees), when the director wants the logic in the editor's Animator window:

```ts
s.keyClips.set("Player/Hero", "speed", stick.magnitude);   // Unity's SetFloat / SetInteger / SetBool
s.keyClips.setTrigger("Map/Door", "open");                  // SetTrigger
s.keyClips.state("Map/Door");                               // { name, normalized, fading } | null
s.keyClips.onState = (path, from, to) => { /* a sound, a step of the tutorial */ };
```

An object with an Animator follows its transitions: a clip the code plays on it is left again when a transition is ready. Either way, `s.keyClips.onEvent = (path, name, arg, state) => { … }` receives the Animation Events (e.g. "Land" → a dust burst). Set a value where the game's state changes (each frame for one that follows the stick is fine); never move a node yourself that a clip also moves. Tests and bots reach the same player as `window.pk.keyClips`; the editor's **Live** window (and the play-test's) shows each clip's weight and time and plays one on a click, printing the `keyClips.play(…)` line.

## Check

1. `yarn dev`, open `?edit`, select the object: the Inspector's Animator section names the controller and lists its clips (none "missing"); the Animator window's Preview plays it, its Parameters set the live values.
2. The game page: `pk.keyClips.state("<path>")` is the default state; set the parameters as the game will; the state follows.
3. `yarn build` and `yarn budget`: the files are inlined in the build (0 requests).
4. Log the clips and the controller in `PLAN.md` (what each state is for, the parameters the code sets). A clip written here needs no provenance line (it is data, as the layout); a glb clip comes with its model's.

## What failure looks like

- A state named after no clip: the Inspector shows "missing", the console says `[keyclips] … no state`. A Blend Tree with no motion or a `param` that is not a float.
- A colour or alpha key on many repeated objects (each one its own draw call), or on a node without its own mesh (it does nothing).
- A transition with no condition and no exit time (the Animator window warns "Never taken").
- Rotation keys in radians, keys out of time order, two files of one name in different folders.
- A clip that also moves a node the game's code moves (the two fight every frame).
- Writing these files while the director has unsaved edits in the editor: the editor's Save would write its own copy over yours. The Studio holds the editor while you work; say in your turn which files you wrote.
