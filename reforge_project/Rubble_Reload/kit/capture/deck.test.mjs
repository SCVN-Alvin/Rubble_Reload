// deck.test.mjs — the planning deck read as text (D-183, B4): a small .pptx written here (two slides: a title, a bullet,
// map labels, a table, a picture, speaker notes, a link) is read in slide order; the picture is saved with --images; a
// file that is not a deck says so. usage: node --test kit/capture/deck.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const DECK = path.join(import.meta.dirname, "deck.py");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kit-deck-"));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const sp = (text, y, title = false) => `<p:sp><p:nvSpPr><p:cNvPr id="1" name="s"/><p:cNvSpPr/><p:nvPr>${title ? '<p:ph type="title"/>' : ""}</p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="${y}"/><a:ext cx="1" cy="1"/></a:xfrm></p:spPr><p:txBody>${text.split("\n").map((t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp>`;
const slide = (shapes) => `<?xml version="1.0"?><p:sld ${NS}><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`;
const rels = (list) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, t, ext]) => `<Relationship Id="${id}" Type="x" Target="${t}"${ext ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`;
const pic = `<p:pic><p:nvPicPr><p:cNvPr id="9" name="p"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImg"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="900000"/><a:ext cx="1" cy="1"/></a:xfrm></p:spPr></p:pic>`;
const table = `<p:graphicFrame><p:xfrm><a:off x="0" y="2000000"/></p:xfrm><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody><a:p><a:r><a:t>Unlock</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>Price</a:t></a:r></a:p></a:txBody></a:tc></a:tr><a:tr><a:tc><a:txBody><a:p><a:r><a:t>Gem worker</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>$10</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
const FILES = {
  "ppt/presentation.xml": `<?xml version="1.0"?><p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>`,
  "ppt/_rels/presentation.xml.rels": rels([["rId1", "slides/slide1.xml"], ["rId2", "slides/slide2.xml"]]),
  "ppt/slides/slide1.xml": slide(sp("Gem Rush / Playable 010", 0, true) + sp("Intent: show growth fast\nBulldoze gems, then sell", 500000) + sp("Gem field", 800000) + sp("Counter", 800000) + pic),
  "ppt/slides/_rels/slide1.xml.rels": rels([["rIdImg", "../media/image1.png"], ["rIdN", "../notesSlides/notesSlide1.xml"], ["rIdL", "https://example.com/reference", true]]),
  "ppt/notesSlides/notesSlide1.xml": `<?xml version="1.0"?><p:notes ${NS}><p:cSld><p:spTree>${sp("Take the map from 006", 0)}</p:spTree></p:cSld></p:notes>`,
  "ppt/slides/slide2.xml": slide(sp("Settings", 0, true) + table),
  "ppt/slides/_rels/slide2.xml.rels": rels([]),
  "ppt/media/image1.png": "PNGDATA",
};
const pptx = path.join(tmp, "deck.pptx");
const made = spawnSync("python3", ["-I", "-c", "import sys, json, zipfile\nz = zipfile.ZipFile(sys.argv[1], 'w')\nfor k, v in json.loads(sys.argv[2]).items(): z.writestr(k, v)\nz.close()", pptx, JSON.stringify(FILES)], { encoding: "utf8" });
const run = (args) => spawnSync("python3", ["-I", DECK, ...args], { encoding: "utf8", timeout: 30000 });

test("a deck read in slide order: titles, text, drawing labels, a table, notes, a link, its picture saved", () => {
  assert.equal(made.status, 0, made.stderr);
  const out = path.join(tmp, "out", "deck.md"), pics = path.join(tmp, "out", "deck");
  const r = run([pptx, out, "--images", pics]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /\[deck\] .*"slides": 2.*"pictures": 1/);
  const md = fs.readFileSync(out, "utf8");
  assert.match(md, /^# deck\.pptx\n\n2 slides, about \d+ words\./);
  assert.match(md, /## Slide 1 · 1 picture\nTITLE: Gem Rush \/ Playable 010\n- Intent: show growth fast\n  Bulldoze gems, then sell\n  labels on the drawing: Gem field ; Counter\n  link: https:\/\/example.com\/reference\n  speaker notes: Take the map from 006\n  pictures: s01-1\.png/);
  assert.match(md, /## Slide 2 · 0 pictures\nTITLE: Settings\nTABLE:\n\| Unlock \| Price \|\n\| Gem worker \| \$10 \|/);
  assert.equal(fs.readFileSync(path.join(pics, "s01-1.png"), "utf8"), "PNGDATA");
});

// audit 2026-11-19 finding 21: ordinary PowerPoint encodings the first reader lost
const ph = (type) => `<p:nvSpPr><p:cNvPr id="2" name="n"/><p:cNvSpPr/><p:nvPr><p:ph type="${type}"/></p:nvPr></p:nvSpPr>`;
const noteSp = (text, type) => `<p:sp>${type ? ph(type) : '<p:nvSpPr><p:cNvPr id="3" name="b"/><p:cNvSpPr/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>'}<p:spPr/><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;
// a group whose children are drawn in their own coordinates: chOff 0,0 chExt 100,100 mapped onto off 0,4000000 ext 1000000,1000000
const group = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="5" name="g"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="4000000"/><a:ext cx="1000000" cy="1000000"/><a:chOff x="0" y="0"/><a:chExt cx="100" cy="100"/></a:xfrm></p:grpSpPr>${sp("Bottom zone with words", 90)}${sp("Top zone with words", 0)}</p:grpSp>`;
const merged = `<p:graphicFrame><p:xfrm><a:off x="0" y="6000000"/></p:xfrm><a:graphic><a:graphicData><a:tbl><a:tr><a:tc gridSpan="2"><a:txBody><a:p><a:r><a:t>Prices</a:t></a:r></a:p></a:txBody></a:tc><a:tc hMerge="1"><a:txBody><a:p/></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
const emf = pic.replace('y="900000"', 'y="7000000"');
const ODD = {
  "ppt/presentation.xml": `<?xml version="1.0"?><p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>`,
  // from the package's root, as some exporters write it
  "ppt/_rels/presentation.xml.rels": rels([["rId1", "/ppt/slides/slide1.xml"], ["rId2", "/ppt/slides/slide2.xml"]]),
  "ppt/slides/slide1.xml": slide(sp("Odd slide", 0, true) + group + merged + emf),
  "ppt/slides/_rels/slide1.xml.rels": rels([["rIdImg", "/ppt/media/image9.emf"], ["rIdN", "../notesSlides/notesSlide1.xml"], ["rIdC", "../comments/comment1.xml"]]),
  "ppt/notesSlides/notesSlide1.xml": `<?xml version="1.0"?><p:notes ${NS}><p:cSld><p:spTree>${noteSp("250")}${noteSp("3", "sldNum")}</p:spTree></p:cSld></p:notes>`,
  "ppt/comments/comment1.xml": `<?xml version="1.0"?><p:cmLst ${NS}><p:cm authorId="0"><p:text>Check the price with the planner</p:text></p:cm></p:cmLst>`,
  "ppt/slides/slide2.xml": slide(sp("A hidden slide", 0, true)).replace("<p:sld ", '<p:sld show="false" '),
  "ppt/slides/_rels/slide2.xml.rels": rels([]),
  "ppt/media/image9.emf": "EMFDATA",
};
const odd = path.join(tmp, "odd.pptx");
const madeOdd = spawnSync("python3", ["-I", "-c", "import sys, json, zipfile\nz = zipfile.ZipFile(sys.argv[1], 'w')\nfor k, v in json.loads(sys.argv[2]).items(): z.writestr(k, v)\nz.close()", odd, JSON.stringify(ODD)], { encoding: "utf8" });
test("reads what the first reader lost: root targets, show=\"false\", a number as the note, a classic comment, a group's places, merged cells, a picture it cannot save", () => {
  assert.equal(madeOdd.status, 0, madeOdd.stderr);
  const out = path.join(tmp, "odd", "odd.md"), pics = path.join(tmp, "odd", "pics");
  const r = run([odd, out, "--images", pics]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const md = fs.readFileSync(out, "utf8");
  assert.match(md, /## Slide 1 · 1 picture\nTITLE: Odd slide/);
  assert.match(md, /- Top zone with words\n- Bottom zone with words/, "a group's shapes in the group's own order of place");
  assert.match(md, /TABLE:\n\| Prices \(across 2 columns\) \| \(merged\) \|\n\(some cells are merged/);
  assert.match(md, /speaker notes: 250\n/);
  assert.doesNotMatch(md, /speaker notes: 250 \/ 3/, "the slide number is not a note");
  assert.match(md, /comment: Check the price with the planner/);
  assert.match(md, /pictures not saved \(a kind the reader cannot keep; open the deck to see them\): image9\.emf/);
  assert.match(md, /## Slide 2 \(hidden\)/);
});
// audit 2026-11-19 finding 15: a link where a picture or the text goes is not written through
test("never writes through a link: a planted link in the pictures folder or as the text file is refused", () => {
  const pics = path.join(tmp, "linked", "pics"), outside = path.join(tmp, "outside.png"), out = path.join(tmp, "linked", "deck.md");
  fs.mkdirSync(pics, { recursive: true });
  fs.writeFileSync(outside, "KEEP");
  fs.symlinkSync(outside, path.join(pics, "s01-1.png"));
  let r = run([pptx, out, "--images", pics]);
  assert.equal(r.status, 1); assert.match(r.stdout, /not written: .*s01-1\.png is a link/);
  assert.equal(fs.readFileSync(outside, "utf8"), "KEEP");
  fs.rmSync(path.join(pics, "s01-1.png"));
  fs.symlinkSync(outside, out);
  r = run([pptx, out]);
  assert.equal(r.status, 1); assert.match(r.stdout, /deck\.md is a link/);
  assert.equal(fs.readFileSync(outside, "utf8"), "KEEP");
});

test("without --images nothing is saved; a PDF, a missing argument or a broken file says what to do", () => {
  const out = path.join(tmp, "plain.md");
  assert.equal(run([pptx, out]).status, 0);
  assert.match(fs.readFileSync(out, "utf8"), /run with --images to save them/);
  assert.match(run([path.join(tmp, "concept.pdf"), out]).stdout, /a PDF is read with the Read tool/);
  assert.equal(run([pptx]).status, 2);
  fs.writeFileSync(path.join(tmp, "broken.pptx"), "not a zip");
  const bad = run([path.join(tmp, "broken.pptx"), out]);
  assert.equal(bad.status, 1); assert.match(bad.stdout, /could not be read as a PowerPoint deck/);
});
