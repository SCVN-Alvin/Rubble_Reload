---
name: screen-ui
description: Use for every element of this playable's screen UI (the HUD, buttons, counters, a progress bar, a logo, a tutorial hand, a panel of items, the end card) — each is made, placed and animated in `assets/ui.json`, the file the director's editor edits as Unity's Canvas (its Game view, the Canvas list, the Inspector), never built as HTML and CSS in game code; the code only does what an element does, by its id. Also when a When → Do rule shows, fills or animates a UI element, when an earlier playable's code-built UI is moved into the Canvas, or when a marker the Canvas cannot make (one placed each frame on a moving object) must be placeable in the editor.
---

# Screen UI as data (the kit's `kit/src/ui/screenui.ts`, D-177)

`assets/ui.json` holds the screen UI the director lays out in the editor's Canvas (Unity's Canvas: Rect Transform, Image, Text, Button, Panel with Layout Group, Content Size Fitter, Mask, an Animation). The start call loads it in the game and the play-test. **Every element on the screen is made here, never in game code** (no `createElement`, `innerHTML` or CSS for the HUD, a button, a counter, the tutorial hand or the end card): the director then moves, resizes, rewords and animates it without a review round, and the Canvas's new features reach it. The code only does what an element does, by its id: `screenUi.onPress` for a press, `screenUi.show` to show or hide, `screenUi.setCount` (or `count`) for a number. Code builds an element only when the Canvas cannot make it (a marker placed each frame on a moving object's screen place), and registers it (`screenUi.register`) so the director can still move and hide it. Units are **canvas units**: 720 × 1280 in portrait, 1280 × 720 in landscape (the kit's UI scale), y down.

```json
{ "elements": {
  "Money": { "make": { "kind": "text", "size": 64, "count": { "to": "money", "prefix": "$", "punch": true, "float": true } },
             "place": { "ax": 0.5, "ay": 0.08 } },
  "Bar":   { "make": { "kind": "panel", "box": [440, 70], "radius": 35, "mask": "box" },
             "place": { "ax": 0.5, "ay": 0.16 } },
  "Bar Fill": { "make": { "kind": "image", "image": "Bar_Green", "size": 440,
                          "filled": { "method": "horizontal", "amount": 0, "bind": { "to": "counter", "name": "built", "max": 4 } } },
                "parent": "Bar", "place": { "ax": 0.5, "ay": 0.5 } },
  "Install": { "make": { "kind": "button", "image": "CTA_Download", "text": "PLAY NOW", "click": "store" },
               "portrait": { "ax": 0.5, "ay": 0.94 }, "landscape": { "ax": 0.86, "ay": 0.86 },
               "anim": { "in": { "kind": "pop", "delay": 0.3 }, "loop": { "kind": "pulse" } } },
  "Hand":  { "make": { "kind": "image", "image": "hand2", "size": 140 },
             "place": { "ax": 0.5, "ay": 0.62 },
             "anim": { "in": { "kind": "fade", "time": 0.25 }, "loop": { "kind": "tap" }, "out": { "kind": "fade", "time": 0.2 }, "untilTouch": true, "back": 3 } }
} }
```

The ids are the elements' names: the Canvas list shows them, the When → Do rules find elements by them, and the editor renames the rules with them. Keep them stable and readable ("Install", "Money", not "el3"). Order in the file is the drawing order and the order in a Layout Group.

## An element's place: `place` (both orientations), or `portrait` and `landscape`

`place` is its place held upright and sideways alike (Unity's one Rect Transform): anchor it well and it is right on both. An element laid out apart when the phone is sideways (the CTA in the bottom right corner instead of the bottom middle) has `portrait` and `landscape` instead, each its own (the editor's Rect Transform › Landscape: Its own place). An element with neither shows where its code puts it.

- `ax`, `ay` (0 … 1): the **anchor**, the point of the screen (or of its panel) its centre is pinned to. `dx`, `dy` are canvas units from there. An anchored element keeps its place on every phone shape.
- On the screen (not in a panel), the anchor counts from the phone's **safe area** (Unity's Safe Area: clear of the notch, the Dynamic Island and the home bar), so `ay: 0.06` sits under the notch on no phone. `"safe": false` on the entry counts from the whole screen instead (a backdrop over everything). Check it in the editor's Game view on a phone with a notch (iPhone 15 Pro Max, the Mid-range phone): the dashed line is the safe area.
- `w` / `h` (0 … 1): its width as a share of the screen's width, or its height as a share of the height; replaces `scale`. `scale` (1 by default).
- `pivot: [x, y]` (0 … 1 across and down its own box; its middle by default): the point of it set on the anchor, and the one it turns and scales about. `rot`: degrees, counter-clockwise (Unity's Rotation Z).
- `stretch: "x" | "y" | "xy"` (Unity's stretching anchors) with margins `l`, `r` (across) and `t`, `b` (down), canvas units: as wide and / or as tall as the screen's safe area (or its panel) less them, on every phone; the other axis anchored by `ay` / `ax` and `dy` / `dx` as usual. For an element the data makes: a bar across the top is `{ "ax": 0.5, "ay": 0, "dy": 140, "stretch": "x", "l": 40, "r": 40 }`; a fill inside a framed bar `"stretch": "xy"`.
- `hidden`: not shown in that orientation.
- An element with neither anchor nor size is moved by `dx` / `dy` over where its code puts it (a project's own HTML element, see below).
- Also `text` (its words) and `color` (CSS) on the entry, over the code's.

## Made by the data: `make`

Pictures are the names of `assets/ui` images without extension; fonts are names in `assets/fonts`.

- **image**: `image`, `size` (its width; 160), `radius` (its picture's corners rounded, canvas units: an app icon), `tint` (Unity's Image Color: its colours multiplied by it, CSS; a button's plate too). No `image`: a box of its colour (Unity's Image with Source Image None: a line, a divider, a backing): `box: [w, h]` (160 × 160), `fill` (CSS, white), `radius` (0); Filled works on it too. Image Type: Simple (the default); **Sliced** `slice: [left, bottom, right, top]` (its border in the picture's pixels, as the Sprite Editor's), `box: [w, h]`, `sliceScale` (1); **Filled** `filled: { method: "horizontal" | "vertical" | "radial", origin?: "left" | "right" | "bottom" | "top", amount: 0 … 1, bind? }`.
  - `bind` makes the fill follow the game with no rule: `{ "to": "money" | "counter" | "collected" | "sold", "name"?: counter or item kind, "max": full at }`.
- **text**: `text`, `size` (its letters' height; 48), `font` (a name in assets/fonts; a name with no file there is a font of the phone, e.g. `"Arial Black"`, the kit's heavy sans-serif where the phone has none), `charSpacing` (TextMeshPro's Character Spacing: hundredths of the letters' height, 10 = 0.1 em; a button's label too), `glow` (TextMeshPro's Glow: a colour round the letters, a dark one behind words over a busy scene) with `glowSize` (a share of the letters' height, 0.3), `bold` (false: not), `box: [w, h]` (its box: the words wrap inside `w`, set in the middle of `h`; none: one line), `align` (`left`, `center`, `right`), `autoSize` (its letters made smaller, down to `minSize`, 40 % of `size` by default, until they fit the box: a CTA's words in every language), `outline` (its outline's colour, CSS; a dark brown) and `outlineWidth` (a share of the letters' height, 0.12; 0: none), `shadow` (CSS with alpha; a soft black, alpha 0: none), `shadowOffset: [across, down]` (0, 0.06) and `shadowSoftness` (0), shares of the letters' height too; a button's label takes them all. `count` shows a number the game keeps (no rule needed): `{ "to": "money" | "counter" | "collected" | "sold", "name"?, "prefix"?, "suffix"?, "short"? (1.2K), "time"? (roll seconds, 0.5), "punch"? (pops as it changes), "float"? (the change "+25" floats up) }`.
- **button**: `image` (its plate), `text`, `textSize` (44), `size` (its width; 260), `click: "store"` opens the store (the CTA); every press also fires the When → Do rules `{ "on": "button", "target": "<id>" }`. Sliced like an image. `fit: { "w"?: true, "h"?: true }` sizes a Sliced button by its label, with `fitPad: [across, down]` (48, 24). `autoSize: true` (TextMeshPro's Auto Size on the button's text; the Canvas Inspector's Auto Size box): the label on one line, made smaller (down to `minSize`, 40 % of `textSize`) until it fits the plate less 9 % each side: a long label (DOWNLOAD, a translation) stays inside.
- **panel**: a box other elements sit in (`"parent": "<panel id>"` on them: placed in its box, moved, scaled and hidden with it). `box: [w, h]` (400 × 240), `fill` (CSS, rgba(20,24,30,.72)), `radius` (24), or `image` stretched over it (Sliced too).
  - `layout` (Unity's Layout Groups): `{ "dir": "horizontal" | "vertical" | "grid", "pad"?: [l, r, t, b], "spacing"?, "align"?: [x, y] (Child Alignment, 0.5 0.5), "expand"? }`. Grid also: `"cell": [w, h]` (160), `"spacingY"`, `"corner": [0|1, 0|1]`, `"axis"`, `"fixed": { "by": "columns" | "rows", "count" }`. Its elements' own anchors are not used.
  - `fit: { "w"?: true, "h"?: true }` with a layout: the panel as big as its elements take (Content Size Fitter).
  - `mask: "box" | "picture"` (Unity's Mask): what sits in it is drawn only inside its rounded box, or inside its picture's shape. `maskHide: true` hides the panel's own colour or picture (Show Mask Graphic off). A framed bar is a masked panel with a Filled image in it.

## Controls, a Scroll View, rich text

- **slider** (Unity's Slider): `box: [w, h]` (360 × 36), `min` / `max` (0 / 1), `value` its start, `whole` numbers; `fill` the track, `barColor` its filled part, `knobColor` the handle.
- **toggle**: `text` its label (`size`, font and outline as a text's), `on` its start, `toggleStyle` "check" (a box with a tick) or "switch", `barColor` when on.
- **dropdown**: `options: ["Easy", "Normal", "Hard"]`, `value` the chosen one's index; **input** (Input Field): `text` its start, `placeholder`; both `box`, `size`, `fill`, `radius`, the entry's `color` its words.
- A control's `counter`: a When → Do counter set to its value as it changes (a slider's number, a toggle's 1 / 0, a dropdown's index), so If conditions read it (`{ "if": "counter", "target": "sound", "op": "==", "value": 0 }`); every change also fires `{ "on": "button", "target": "<its id>" }`. The code: `screenUi.values.get(id)`, `screenUi.setValue(id, v)`.
- **scroll** (Scroll View): a panel (`box`, `fill`, `radius`, `image`, a Layout Group) whose elements (`"parent": "<its id>"`) sit on a content `content: [w, h]` dragged in it (`scrollDir` "vertical", "horizontal", "both"), clipped to its box; anchors count from the content's top. A list: a vertical Layout Group with `align: [0.5, 0]`, the content as tall as its rows.
- **Rich text** in any text or button label (TextMeshPro's tags): `<b>`, `<i>`, `<u>`, `<s>`, `<color=#ffd23f>`, `<size=30>` (canvas units) or `<size=120%>`, `<mark=#ffe60066>`, `<sprite=Icon_Money>` (a picture of assets/ui in the line), `<br>`; `"rich": false` shows the tags as written. Example: `"Get <color=#ffd23f>+$25</color> <sprite=Icon_Money>"`.

## Flipbook and localized words

- **Flipbook** on an image (Unity's sprite animation): `frames: ["coin_01", "coin_02", …]` (images of assets/ui, `image` the first), `fps` (12), `loop: false` to stop on the last. The editor finds numbered runs (`name_01`, `name_02`…) for its Flipbook list. In the edit mode it plays on ▶ only.
- **Localized words**: `key: "cta"` on a text or button shows that key's words from `assets/strings.json` (`{ "languages": ["en", "vi"], "strings": { "cta": { "en": "PLAY NOW", "vi": "CHƠI NGAY" } } }`; Window › Localization edits it) in the language played: `?lang=vi`, else the phone's when the table has it, else the first. A missing cell shows the first language's words; no file: the entry's `text`.

## Set on a 3D object: `follow` on the entry

`"follow": { "node": "Map/Pads/Gate", "up": 1.5 }` places an element at the top of the Canvas where that object is on the screen, `up` world units above its pivot, each frame (Unity's World Space canvas the screen-space way: a price over a pad, a bar or a name over a head, a button by a machine); its place's `dx` / `dy` are an offset from there, its anchor is not used; hidden while the object is off, behind the camera or out of the view. Its size stays the screen's (crisp, no smaller far away, not hidden behind walls). The Inspector's Follows (3D) sets it (a path, or an object dragged in from the Hierarchy; or the element's Canvas row dropped on the object's Hierarchy row, Unity's way of making a Canvas its child).

`"space": "world"` (the Inspector's Render Mode: World Space) puts it in the scene instead, as Unity's World Space canvas: `scale` world units to a canvas unit (Unity's 0.01: 100 to a metre; a 460-wide bar at 0.004 is 1.84 m), so it is smaller far away under a perspective camera and keeps its size in the world under an orthographic one; `"face": false` turns it with its object (a sign on a wall; default: it faces the camera, always readable); hidden while something stands between it and the camera (`"occlude": false`: never), the object it is set on and what that object holds not counted. Still DOM over the canvas: a whole element is hidden or shown (not cut by a wall), drawn flat (no perspective across it); buttons and sliders work as on the screen.

## Canvas Scaler: `scaler` at the top of the file

`"scaler": { "ref": [720, 1280], "mode": "match", "match": 0.5 }` is Unity's Canvas Scaler (Scale With Screen Size): `ref` the Reference Resolution held upright (sideways its sides swap; the canvas units of every place and size), `mode` the Screen Match Mode: `"match"` (Match Width Or Height by `match`: 0 the screen's width, 1 its height), `"expand"` (all of the reference shows), `"shrink"` (the reference fills the screen). None: Expand on 720 × 1280. It sizes the whole screen UI (the money pill and the end card too). The editor: a click on the Canvas header.

## Aspect Ratio Fitter: `fitter` on the entry

`{ "mode": "fit", "ratio": 1.778 }` keeps the element at that width ÷ height (Unity's Aspect Ratio Fitter): `"width"` (Width Controls Height), `"height"` (Height Controls Width), `"fit"` (Fit In Parent: as large as fits in the screen or its panel, centred), `"envelope"` (Envelope Parent: covering it, centred: a backdrop). A Simple image may also take `make.rect: [w, h]` (its own Width and Height in canvas units; none: `size` wide, its picture's height) and `make.aspect: true` (Preserve Aspect: the picture kept in its shape inside that box, a stretch or a fitter, not squashed).

## Not active: `active: false` on the entry

Unity's GameObject box unticked: the element (and what sits in it) is hidden from the start, in the game and in the editor, until the code shows it (`screenUi.show("End Card", true)`) or a When → Do rule does (`{ "do": "ui", "name": "show" }`); its `in` plays then. An end card, a second state of a button (Sound Off beside Sound), a panel that comes later. The editor greys its row; its Inspector's box beside the name ticks it to edit it on the screen (untick it again before saving).

## Shadow: `dropShadow` on the entry

Unity's Shadow component: `{ "color": "rgba(0,0,0,0.35)", "distance": [0, 6], "softness": 4 }`, the element's graphic drawn again under it, `distance` canvas units right and down, softened by `softness` canvas units (a button's or an icon's drop shadow; it follows the picture's shape). The Inspector's Shadow section edits it (its colour's alpha 0: none).

## Canvas Group: `group` on the entry

`{ "alpha": 0.5 }` fades the element and what sits in it together, over their own animations; `{ "interactable": false }` keeps its buttons, and those in it, from being pressed (a locked upgrade).

## Animation: `anim` on the entry (made or the code's own elements)

In the game only; the edit mode stands still and plays it on ▶ Preview.

- `in` as it shows (at the start, or when a rule shows it) and `out` as a rule hides it: `{ "kind": "pop" | "fade" | "slide" | "zoom", "from"?: "left" | "right" | "top" | "bottom" (slide; bottom), "time"? (0.35 in, 0.3 out), "delay"? }`.
- `loop` while it shows: `{ "kind": "pulse" | "bob" | "shake" | "spin" | "tap" | "drag", "amount"?, "period"?, "to"?: [x, y], "delay"? }`; `delay` s before its first round (DOTween's SetDelay: two cards pulsing a beat apart).
  - Defaults: pulse 0.08 every 0.8 s (a CTA), bob 12 u / 1 s, shake 8° / 1.6 s, spin 1 / 2 s, tap 0.15 / 1.2 s (a finger pressing), drag to `to` ([200, 0]) / 1.8 s (a finger moving one way).
  - `"kind": "keys"` (Unity's Animation clip on a UI element; the editor's Loop › Keyframes): `keys: [{ "t", "x"?, "y"?, "scale"?, "rot"?, "alpha"? }]`, `t` in s from 0 to `period`, x / y u from its place, rot °, eased between keys; `once: true` plays it once and holds the last key (an entrance of its own).
- `untilTouch: true` hides it at the first touch on the screen and brings it back `back` s after the finger is lifted (0: not again): a tutorial hand. Use the project's hand picture (a name with hand, finger or tap). If there is none, it is an asset gap: ask, do not draw one.

## When → Do and the screen UI (the Events component)

- `{ "on": "button", "target": "<id>" }`: a made button pressed. It runs on each press unless `once` is true.
- `{ "do": "ui", "target": "<id>", "name": "<what>", "value"?: 0 … 1 }`, what it does (`name`):
  - "show" / "hide": shown (its `in` plays) or hidden (its `out`);
  - "fill": a Filled image to `value` (0 … 1), when it is not bound;
  - "punch" (bigger and back) or "shake" (a wiggle), once, on any element;
  - "in" (its entrance and loop again), "loop" (its loop from now), "stop" (it stands still).
  The older `uishow` / `uifill` / `uianim` actions still run; the editor shows and saves them as "ui".
- `{ "do": "shake", "value": 0.3, "name": "0.3" }`: the camera shaken (strength u, for s).

## A project's own HTML element

Register it so the editor can place, hide, reword and animate it like a made one:

```ts
import { screenUi } from "@pk/ui/screenui";
screenUi.register("hud.logo", logoEl, { label: "Logo" });                       // placed by ui.json's "hud.logo"
screenUi.register("hud.score", scoreEl, { label: "Score", textEl: scoreEl });   // its words and colour too
```

The kit's end card (the End Card component's, or the code's `new EndCard(...).show(spec)`) is the Canvas's own elements: `endcard.win` (the backdrop over the whole screen, not active until the game ends) with `endcard.win.title`, `.icon` and `.button` in it (`endcard.fail…` for the fail card; `endcard…` without a name for the code's card without `uiId`), named "Win card: title" … in the editor's lists. The kit makes them from the card's spec the first time it shows (the editor's End Card preview, or the game's end) where ui.json has none, keeping a place ui.json already gave those ids; the editor's next save writes them in, and from then on edit them as any element (their pictures, words, places upright and sideways, their entrance keys and the button's pulse). The code keeps the store hand-off and the tap guard; the HUD hides under it.

Its layout (2026-12-02, Pizza Ready's card): **portrait** one column, the title (its picture's shape kept in a 520 × 360 box, `dy` −320 from the centre, down positive) over the icon (362, `dy` 91) over the button (460, `dy` 407); **landscape** (with an icon) the icon large on the left (448, `dx` −316) and on the right (`dx` 334) the title (412 wide, `dy` −126) over the button (298, `dy` 129); without an icon the portrait column at 720 / 1280 in both. A text title sits in a 640-wide box on Auto Size, the button's label on Auto Size. The screen UI picks the place by the screen's shape as it is (wider than tall: landscape), again on every turn of the phone with the card on show; the Canvas Scaler's Expand keeps all of it on any shape (a tablet, a fold, a long phone). A project's own card (its `portrait` / `landscape` places in ui.json) switches the same way: set both when the director gives a picture per orientation.

## Moving an earlier playable's UI into the Canvas

A playable made before the Canvas builds its HUD and end card in its own code (HTML and CSS in `hud.ts`, `endcard.ts`). Moved into `assets/ui.json`, the director edits all of it in the Canvas; the code keeps only what it does. When the director asks for it ("chuyển UI sang Canvas", "move the UI to the Canvas"):

1. **Pictures before**: the HUD and the end card, portrait and landscape, from the running game (`kit/capture/shot.mjs`, or the in-app browser), the end card shown the way the game shows it.
2. **Capture**: `node kit/capture/ui-to-canvas.mjs http://127.0.0.1:<port>/ --out assets/ui.canvas.json` with `--ids` (the code's `screenUi.register` ids to take; none: all), `--name id=Readable Name` for each, `--root "End Card=#end"` for a part the code does not register (a CSS selector), `--inactive "End Card"` for what starts hidden, `--eval "<js>"` to bring it on screen first (the end card shown). It writes the elements (pictures by their assets/ui names, words, colours, outlines, places upright and sideways, panels with what they hold, the animations it knows) and prints what it left out (`left`: a CSS filter other than a drop-shadow, a third text-shadow, an animation it cannot map; a glow, a picture's rounded corners and a drop-shadow or box-shadow are carried over as `glow`, `radius` and `dropShadow`): say each to the director, nothing is dropped silently. What the code drew rather than showed as a picture (an inline SVG, a box drawn by CSS: a border, a gradient, a `::before` shape; an `<img>` not in assets/ui) it makes a picture of `assets/ui` (`UI_<name>.webp`, see-through, one per look; `--pictures ""` for none): an SVG an image, a drawn box a Sliced plate under what it holds (a button when it takes a press); a `<br>` in words stays a `<br>`. Its report lists them in `pictures`: run `node kit/build/gen-manifest.mjs` so the game knows them, and check each one by eye.
3. **Make it the project's `assets/ui.json`** (merged with any there): readable names for the parts it named by their class; a number that follows the game gets `count` (`{ "to": "money" }` when the game's money is the Money component); a button's second state is a copy with its own picture and `active: false`; a CTA gets `"click": "store"` (and the code sets `screenUi.store = { ios, android }`).
4. **The code**: delete the HTML, the CSS and the layout maths it made; keep what it does, by the elements' ids: `screenUi.onPress.push((id) => …)` for a press, `screenUi.show(id, on)` to show or hide, the money's number by `count` (or `screenUi.setCount(id, n)`), `screenUi.regs.get(id)?.el` for a listener the kit has no word for (a whole end card taking a tap). Something placed by the code every frame (an arrow pinned to the screen's edge toward a target) stays the code's. Keep the class's methods, so the game's other files do not change.
5. **Check**: no old UI left under the new: the play-test's Console says `[ui] the game's code still draws its own UI under … Canvas elements` while any is (the code's picture or words the same size, in the same place, as a Canvas element); then the same pictures again, side by side with step 1 (within a few pixels; differences listed), and the behaviour by real input: each button's press, the hint hiding on the first touch and coming back, the number following, the end card's guard and its store hand-off. Then the editor's Canvas lists every element and its Inspector edits it. `yarn build` and `yarn budget` still pass.

## The money pill

The Money component's pill (`hud` on) is the data's own elements: a panel `Money Pill` (top right, `ax: 1, ay: 0`, 189.5 × 66.8, dark, round) with `Money Icon` and the number `Money Text` (`count: { "to": "money", "time": 0.3, "punch": true }`) in it. The game adds them to the data at the start (the panel marked `"pill": true`) when there is no pill yet and no text follows the money; the editor's next save writes them in. The Money component's `hud` off hides the marked pill; deleting it in the editor turns `hud` off; a copy of it is an ordinary element. Restyle or move them here like any element; a playable's own money number (a Text following the money) stands in for it, and none is made. A file with an entry `money` (the old pill's tuning) keeps the old pill.

## While playing: the Hierarchy's Canvas

In the play-test the director opens Hierarchy: after the scene's objects a **Canvas** row lists every element the game registered (made here or the code's own), each under its panel, dimmed while hidden. One chosen is boxed on the screen; the Inspector while playing shows its Active and Rect Transform (Pos X, Y, Scale, Width) for the orientation the screen has now, and a drag on it in the game moves it. As Unity's Play mode, a change is dropped at the stop unless kept; a kept one comes back to the editor's Canvas as one unsaved change of `assets/ui.json`. Nothing to do in the data for it: an element only has to be registered (made here, or `screenUi.register`).

## Checks

- After writing it, open the editor's Game view on a phone with a notch in portrait and landscape: everything inside the dashed safe line, nothing off the screen, nothing under the joystick's first-touch hint (the bottom middle, about 72–88 % down in portrait), the CTA reachable by a thumb.
- `yarn build` and `yarn budget` still pass. Pictures used here count toward the 3 MB; textures are at most 256 px, with up to four UI pictures at 512 (D-028, D-039).
