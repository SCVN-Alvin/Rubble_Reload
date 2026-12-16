// uicanvasdata.test.mjs — the Canvas's rules on the screen UI's data (editor/uicanvasdata.ts), from the review of
// 2026-11-30: a panel and its child chosen together moved the child twice; the Parent dropdown dropped the size, scale and
// hidden; a new element could take a name the game's code registers ("Panel"); W / H % below 0 mirrored an element and a
// Scale of 0 made its children's places Infinity (saved as null); Cut then Paste of the money pill left Show the pill off.
// usage: node --test kit/src/editor/uicanvasdata.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { topmost, freeName, reparented, atLeast, sharePct, scaleOf, pillHud } from "./uicanvasdata.ts";

test("topmost: a chosen element whose panel (at any depth) is chosen too is left out", () => {
  const parents = { Child: "Panel", Grand: "Child", Panel: undefined, Other: undefined, Lone: "Unchosen" };
  const of = (id) => parents[id];
  assert.deepEqual(topmost(["Panel", "Child", "Other"], of), ["Panel", "Other"]);
  assert.deepEqual(topmost(["Grand", "Panel"], of), ["Panel"]); // (its panel's panel chosen)
  assert.deepEqual(topmost(["Child", "Grand", "Lone"], of), ["Child", "Lone"]); // (a panel not chosen: the child moves itself)
  assert.deepEqual(topmost([], of), []);
  // a loop in bad data ends
  const loop = { A: "B", B: "A" };
  assert.deepEqual(topmost(["A"], (id) => loop[id]), ["A"]);
});

test("freeName: the data's names and the game's registered ones are both taken", () => {
  const taken = new Set(["Panel", "Panel 2", "Button"]);
  assert.equal(freeName("Panel", (n) => taken.has(n)), "Panel 3");
  assert.equal(freeName("Text", (n) => taken.has(n)), "Text");
  // a name only the game's code registers (screenUi.regs), not in the data
  const regs = new Set(["Image"]);
  assert.equal(freeName("Image", (n) => taken.has(n) || regs.has(n)), "Image 2");
});

test("reparented: the size, scale and hidden kept, the place the one given or the panel's middle", () => {
  const p = { ax: 0, ay: 1, dx: 40, dy: -20, w: 0.3, h: 0.1, scale: 1.2, hidden: true };
  assert.deepEqual(reparented(p), { w: 0.3, h: 0.1, scale: 1.2, hidden: true, ax: 0.5, ay: 0.5 });
  assert.deepEqual(reparented(p, { ax: 0, ay: 1, dx: 12, dy: 7 }), { w: 0.3, h: 0.1, scale: 1.2, hidden: true, ax: 0, ay: 1, dx: 12, dy: 7 });
  assert.deepEqual(reparented(undefined), { ax: 0.5, ay: 0.5 });
  // an offset that is not a number is never kept
  assert.deepEqual(reparented({ w: 0.2 }, { ax: 0.5, ay: 0.5, dx: Infinity, dy: NaN }), { w: 0.2, ax: 0.5, ay: 0.5 });
  // the place given is a new object: the old one is not changed
  assert.equal(p.dx, 40);
});

test("number fields: never below their minimum, never NaN or Infinity", () => {
  assert.equal(atLeast(-50, 1), 1);
  assert.equal(atLeast(0, 1), 1);
  assert.equal(atLeast(300, 1), 300);
  assert.equal(atLeast(undefined, 1), undefined);
  assert.equal(atLeast(Infinity, 1), undefined);
  assert.equal(atLeast(NaN, 1), undefined);
  assert.equal(sharePct(-40), 0.01);
  assert.equal(sharePct(0), undefined);
  assert.equal(sharePct(25), 0.25);
  assert.equal(sharePct(undefined), undefined);
  assert.equal(scaleOf(0), 0.01);
  assert.equal(scaleOf(-2), 0.01);
  assert.equal(scaleOf(1), undefined);
  assert.equal(scaleOf(1.5), 1.5);
  assert.equal(scaleOf(Infinity), undefined);
});

test("pillHud: Show the pill follows the pill's presence both ways, the director's own choice otherwise", () => {
  assert.equal(pillHud(true, false, true), "off"); // cut or deleted
  assert.equal(pillHud(false, true, false), "on"); // a cut pill pasted back
  assert.equal(pillHud(true, true, false), null); // turned off in the component: a move of the pill leaves it off
  assert.equal(pillHud(false, false, true), null); // turned on in the component with no pill: the game makes one
  assert.equal(pillHud(true, false, false), null);
  assert.equal(pillHud(false, true, true), null);
});
