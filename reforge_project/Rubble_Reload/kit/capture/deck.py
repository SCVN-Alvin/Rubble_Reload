"""deck.py — a planning deck (PowerPoint .pptx, or a Google Slides deck downloaded as .pptx) read as text the AI can
fill the brief from (D-183, B4): every slide in order with its title, its text boxes, its tables, the short labels on
its drawings (a map's zones, a flow's arrows), its speaker notes and comments, its links, and the pictures and videos
on it. With --images the slide pictures are saved too (s04-1.png …), so the map and play slides can be looked at.
What it cannot keep is said on the slide: a picture of a kind it cannot save (EMF, WMF, TIFF, SVG), merged table cells.
A PDF needs no tool: the Read tool reads it page by page. Python's standard library only.

Audit 2026-11-19 (findings 15, 21): a relationship written from the package root ("/ppt/slides/slide1.xml"), a hidden
slide written show="false", a speaker note that is only a number, a classic comment, a shape inside a group (placed by
the group's own frame), merged table cells and pictures it cannot save are all read or said; it writes only new files
inside the folders it is given, never through a link.

usage: node kit/ship/py.mjs deck.py references/<deck>.pptx evidence/deck/<name>.md [--images evidence/deck/<name>]
"""
import io
import json
import os
import posixpath
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = {
    'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
    'p': 'http://schemas.openxmlformats.org/presentationml/2006/main',
    'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
}
A, P, R = ('{%s}' % NS[k] for k in ('a', 'p', 'r'))
PICTURES = ('png', 'jpg', 'jpeg', 'gif', 'webp')
VIDEOS = ('mp4', 'mov', 'm4v', 'avi', 'webm')
# the placeholders of a notes page that are not the speaker's words
NOT_NOTES = ('sldNum', 'sldImg', 'hdr', 'ftr', 'dt')


def para_text(p):
    out = []
    for el in p.iter():
        if el.tag == A + 't':
            out.append(el.text or '')
        elif el.tag == A + 'br':
            out.append(' / ')
    return ''.join(out).strip()


def frame(el, path):
    """(y, x, height, width) of a shape's frame, or zeros"""
    xf = el.find(path, NS)
    if xf is None:
        return (0, 0, 0, 0)
    off, ext = xf.find('a:off', NS), xf.find('a:ext', NS)
    y, x = (int(off.get('y')), int(off.get('x'))) if off is not None else (0, 0)
    h, w = (int(ext.get('cy')), int(ext.get('cx'))) if ext is not None else (0, 0)
    return (y, x, h, w)


def group_map(g):
    """a group's frame maps its children's own coordinates (chOff, chExt) onto the slide's (off, ext)"""
    xf = g.find('p:grpSpPr/a:xfrm', NS)
    if xf is None:
        return lambda y, x: (y, x)
    get = lambda tag, a, b: (int(xf.find(tag, NS).get(a)), int(xf.find(tag, NS).get(b))) if xf.find(tag, NS) is not None else None
    off, ext, coff, cext = get('a:off', 'y', 'x'), get('a:ext', 'cy', 'cx'), get('a:chOff', 'y', 'x'), get('a:chExt', 'cy', 'cx')
    if not off:
        return lambda y, x: (y, x)
    if not (ext and coff and cext and cext[0] and cext[1]):
        return lambda y, x: (off[0] + y - (coff[0] if coff else 0), off[1] + x - (coff[1] if coff else 0))
    return lambda y, x: (off[0] + (y - coff[0]) * ext[0] // cext[0], off[1] + (x - coff[1]) * ext[1] // cext[1])


def cell_text(tc):
    t = ' / '.join(t for t in (para_text(p) for p in tc.findall('a:txBody/a:p', NS)) if t)
    span = int(tc.get('gridSpan', '1') or 1)
    rows = int(tc.get('rowSpan', '1') or 1)
    if tc.get('hMerge') in ('1', 'true') or tc.get('vMerge') in ('1', 'true'):
        return '(merged)', True
    extra = []
    if span > 1:
        extra.append('across %d columns' % span)
    if rows > 1:
        extra.append('down %d rows' % rows)
    return (t + (' (%s)' % ', '.join(extra) if extra else '')), bool(extra)


def shape_items(el, rels, place=lambda y, x: (y, x)):
    """(y, x, kind, text) for every shape of a slide, groups opened and their shapes placed on the slide"""
    for ch in el:
        if ch.tag == P + 'grpSp':
            inner = group_map(ch)
            yield from shape_items(ch, rels, lambda y, x, inner=inner: place(*inner(y, x)))
        elif ch.tag in (P + 'sp', P + 'cxnSp'):
            y, x = place(*frame(ch, 'p:spPr/a:xfrm')[:2])
            ph = ch.find('p:nvSpPr/p:nvPr/p:ph', NS)
            paras = [t for t in (para_text(p) for p in ch.findall('p:txBody/a:p', NS)) if t]
            if paras:
                kind = 'title' if ph is not None and ph.get('type') in ('title', 'ctrTitle') else 'text'
                yield (y, x, kind, '\n'.join(paras))
        elif ch.tag == P + 'pic':
            y, x = place(*frame(ch, 'p:spPr/a:xfrm')[:2])
            vid = ch.find('p:nvPicPr/p:nvPr/a:videoFile', NS)
            blip = ch.find('p:blipFill/a:blip', NS)
            target = rels.get(blip.get(R + 'embed'), '') if blip is not None else ''
            if vid is not None:
                yield (y, x, 'video', rels.get(vid.get(R + 'link'), '') or target)
            else:
                yield (y, x, 'pic', target)
        elif ch.tag == P + 'graphicFrame':
            y, x = place(*frame(ch, 'p:xfrm')[:2])
            tbl = ch.find('.//a:tbl', NS)
            if tbl is not None:
                rows, merged = [], False
                for tr in tbl.findall('a:tr', NS):
                    cells = [cell_text(tc) for tc in tr.findall('a:tc', NS)]
                    merged = merged or any(m for _, m in cells)
                    rows.append('| ' + ' | '.join(t for t, _ in cells) + ' |')
                yield (y, x, 'table', '\n'.join(rows) + ('\n(some cells are merged: the table may read differently on the slide)' if merged else ''))


def target_of(part, tgt):
    """a relationship's target as a member of the package: relative to the part's folder, or from the package's root"""
    if tgt.startswith('/'):
        return posixpath.normpath(tgt.lstrip('/'))
    return posixpath.normpath(posixpath.join(posixpath.dirname(part), tgt))


def read_rels(z, part):
    d, b = posixpath.split(part)
    try:
        root = ET.fromstring(z.read(posixpath.join(d, '_rels', b + '.rels')))
    except KeyError:
        return {}
    return {rel.get('Id'): rel.get('Target') for rel in root}


def notes_text(z, part):
    """the speaker's words on a notes page: its text shapes, never its slide number, picture, header or footer"""
    try:
        root = ET.fromstring(z.read(part))
    except (KeyError, ET.ParseError):
        return []
    out = []
    for sp in root.iter(P + 'sp'):
        ph = sp.find('p:nvSpPr/p:nvPr/p:ph', NS)
        if ph is not None and ph.get('type') in NOT_NOTES:
            continue
        out += [t for t in (para_text(p) for p in sp.findall('p:txBody/a:p', NS)) if t]
    return out


def comments_text(z, part):
    """a comment's words: a classic comment's <p:text>, a modern comment's paragraphs"""
    try:
        root = ET.fromstring(z.read(part))
    except (KeyError, ET.ParseError):
        return []
    out = []
    for el in root.iter():
        if el.tag == P + 'text' and (el.text or '').strip():
            out.append(el.text.strip())
        elif el.tag == A + 'p':
            t = para_text(el)
            if t:
                out.append(t)
    return out


def hidden(root):
    return root.get('show') in ('0', 'false')


def write_new(folder, name, data):
    """a file written only inside `folder` (already checked to be a real folder), never through a link already there"""
    p = os.path.join(folder, name)
    if os.path.islink(p):
        raise OSError('%s is a link: not written through' % p)
    fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | getattr(os, 'O_NOFOLLOW', 0), 0o644)
    with os.fdopen(fd, 'wb') as f:
        f.write(data)


def read_deck(data, title, images=None):
    """the deck as text; with `images` (a folder), each slide's pictures saved there and named in its section"""
    z = zipfile.ZipFile(io.BytesIO(data))
    names = set(z.namelist())
    pres = ET.fromstring(z.read('ppt/presentation.xml'))
    prels = read_rels(z, 'ppt/presentation.xml')
    order = [target_of('ppt/presentation.xml', prels[s.get(R + 'id')]) for s in pres.findall('p:sldIdLst/p:sldId', NS)]
    out, words, saved = [], 0, 0
    for i, part in enumerate(order, 1):
        root = ET.fromstring(z.read(part))
        rels = read_rels(z, part)
        items = sorted(shape_items(root.find('p:cSld/p:spTree', NS), rels), key=lambda t: (t[0] // 250000, t[1]))
        pics = [t[3] for t in items if t[2] == 'pic']
        vids = [t[3] for t in items if t[2] == 'video']
        out.append('\n## Slide %d%s · %d picture%s%s' % (i, ' (hidden)' if hidden(root) else '', len(pics), '' if len(pics) == 1 else 's', ' · %d video%s' % (len(vids), '' if len(vids) == 1 else 's') if vids else ''))
        labels = []
        for _, _, k, t in items:
            if k in ('pic', 'video'):
                continue
            words += len(t.split())
            if k == 'title':
                out.append('TITLE: ' + t.replace('\n', ' / '))
            elif k == 'table':
                out.append('TABLE:\n' + t)
            elif len(t) <= 16 and '\n' not in t:
                labels.append(t)
            else:
                out.append('- ' + t.replace('\n', '\n  '))
        if labels:
            out.append('  labels on the drawing: ' + ' ; '.join(labels))
        for link in sorted(set(v for v in rels.values() if v.startswith('http'))):
            out.append('  link: ' + link)
        for rid, tgt in rels.items():
            if tgt.startswith('http'):
                continue
            other = target_of(part, tgt)
            if 'notesSlide' in tgt:
                notes = notes_text(z, other)
                if notes:
                    out.append('  speaker notes: ' + ' / '.join(notes))
            elif 'comment' in tgt.lower() and 'author' not in tgt.lower():
                for c in comments_text(z, other):
                    out.append('  comment: ' + c)
        kept, cannot = [], []
        for j, tgt in enumerate(pics, 1):
            member = target_of(part, tgt) if tgt else ''
            ext = member.rsplit('.', 1)[-1].lower() if '.' in member else '?'
            if ext not in PICTURES:
                cannot.append(posixpath.basename(member) or 'a picture with no file')
                continue
            if images and member in names:
                name = 's%02d-%d.%s' % (i, j, ext)
                write_new(images, name, z.read(member))
                kept.append(name)
                saved += 1
        if kept:
            out.append('  pictures: ' + ', '.join(kept))
        if cannot:
            out.append('  pictures not saved (a kind the reader cannot keep; open the deck to see them): ' + ', '.join(cannot))
    head = ['# %s' % title, '', '%d slides, about %d words%s. Pictures and videos are listed per slide%s.' % (
        len(order), words, '', '; saved in ' + images if images else '; run with --images to save them')]
    return '\n'.join(head + out) + '\n', {'slides': len(order), 'words': words, 'pictures': saved}


def real_folder(d):
    """a folder made if missing, refused when it is (or ends in) a link"""
    if os.path.islink(d):
        raise OSError('%s is a link: give a real folder' % d)
    os.makedirs(d, exist_ok=True)
    if not os.path.isdir(d):
        raise OSError('%s is not a folder' % d)
    return d


def main(argv):
    args = [a for a in argv if not a.startswith('--')]
    images = argv[argv.index('--images') + 1] if '--images' in argv else None
    if images:
        args.remove(images)
    if len(args) != 2:
        print(__doc__.strip().split('usage: ')[-1])
        return 2
    src, out = args
    if not src.lower().endswith('.pptx'):
        print('deck: %s is not a .pptx; a PDF is read with the Read tool, a Google Slides deck is downloaded as .pptx first' % src)
        return 2
    with open(src, 'rb') as f:
        data = f.read()
    try:
        if images:
            real_folder(images)
        real_folder(os.path.dirname(out) or '.')
        text, stats = read_deck(data, os.path.basename(src), images)
        write_new(os.path.dirname(out) or '.', os.path.basename(out), text.encode('utf-8'))
    except (zipfile.BadZipFile, KeyError, ET.ParseError) as e:
        print('deck: %s could not be read as a PowerPoint deck (%s)' % (src, e))
        return 1
    except OSError as e:
        print('deck: not written: %s' % e)
        return 1
    print('[deck] %s: %s' % (out, json.dumps(stats)))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
