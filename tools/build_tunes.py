"""Build data/tunes.json: the 100 approved tunes as bar-by-bar charts with structure segments.

Usage: python -I tools/build_tunes.py <JazzStandards.json> <tunes100_final.json> <out tunes.json>
Chord source: JazzStandards (chords from the iReal Pro public playlists).
"""
import json, re, sys, collections, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import jb_chords as jc

sys.stdout.reconfigure(encoding='utf-8')
SRC, LIST, OUT = sys.argv[1:4]
data = {t['Title']: t for t in json.load(open(SRC, encoding='utf-8'))}
chosen = json.load(open(LIST, encoding='utf-8'))


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def beats_per_bar(ts):
    try:
        n, d = ts.split('/')
        return int(n) * 4 // int(d) if d in ('4', '8', '2') else int(n)
    except Exception:
        return 4


def bars_of(chords, bpb, prev):
    """'Dm7,G7|C^7' -> list of bars, each a list of [chord, beats]. Empty slot holds the previous chord."""
    chords = re.sub(r'\([^)]*\)', '', chords or '')  # (alternate chords) are optional: drop
    out = []
    for raw in chords.split('|'):
        slots = raw.split(',')
        if not raw.strip():
            out.append([[prev, bpb]] if prev else [])
            continue
        each = bpb / len(slots)
        bar = []
        for s in slots:
            s = s.strip()
            if not s:
                if bar: bar[-1][1] += each
                elif prev: bar.append([prev, each])
                continue
            bar.append([s, each])
            prev = s
        out.append(bar)
    return out, prev


# The source drops "D.C. / D.S." jumps, so these forms lack a section. Rebuilt from the sections that are there, as
# (section, first bar, last bar), in the order played; checked against the choruses of the Weimar recordings
# (I'll Remember April 48 bars, Cherokee 64, Caravan 64, Just One Of Those Things 64) or the standard form.
FORM = {
    "I'll Remember April": [(0,), (1,), (0,)],
    'Cherokee': [(0,), (1,), (2,), (1,)],
    'Caravan': [(0,), (1,), (2,), (0,)],
    'Love For Sale': [(0,), (1,), (2,), (0,)],
    'Just One Of Those Things': [(0,), (1,), (2, 0, 16), [(0, 0, 12), (2, 16, 20)]],
    'Like Someone In Love': [(0,), (1, 1, 9), (0,), (2, 1, 9)],      # its endings begin with a doubled bar
    'Round Midnight': [(0,), (1,), (2,), (3,), (2,), (4,)],
}
# bars at the end that are played once (tag, coda, interlude), not in every chorus
TAIL = {'I Got Rhythm': 4, 'A Night In Tunisia': 16, 'Daahoud': 4, 'Manha De Carnaval (Black Orpheus)': 5, 'Round Midnight': 9, 'Corcovado': 1}


def reform(sections, bars, order):
    new, out = [], []
    for part in order:
        parts = part if isinstance(part, list) else [part]
        s0, start = sections[parts[0][0]], len(out)
        for i, *cut in parts:
            s = sections[i]
            a, b = cut or (0, s['bars'])
            out += [[list(c) for c in bar] for bar in bars[s['bar'] + a:s['bar'] + b]]
        new.append({'label': s0['label'], 'bar': start, 'bars': len(out) - start, 'ending': None})
    return new, out


tunes, missing = [], []
fam_beats = collections.Counter(); all_beats = 0; covered_beats = 0
for meta in chosen:
    t = data.get(meta['title'])
    if not t:
        missing.append(meta['title']); continue
    bpb = beats_per_bar(t.get('TimeSignature', '4/4'))
    sections, bars, prev = [], [], None
    for sec in t.get('Sections', []):
        main = sec.get('MainSegment', {}).get('Chords', '')
        ends = [e.get('Chords', '') for e in (sec.get('Endings') or [])] or [None]
        if ends == [None]:
            ends *= 1 + int(sec.get('Repeats') or 0)          # a plain repeat, without endings
        for k, end in enumerate(ends):
            mb, prev = bars_of(main, bpb, prev)
            eb = []
            if end is not None:
                eb, prev = bars_of(end, bpb, prev)
            sections.append({'label': sec.get('Label', ''), 'bar': len(bars), 'bars': len(mb) + len(eb),
                             'ending': k + 1 if end is not None and len(ends) > 1 else None})
            bars.extend(mb + eb)
    if meta['title'] in FORM:
        sections, bars = reform(sections, bars, FORM[meta['title']])
    first = next((s['bar'] for s in sections if s['label'].lower() not in ('i', 'v')), 0)
    loop = [first, len(bars) - TAIL.get(meta['title'], 0)]          # what repeats every chorus
    # chord events on the beat timeline (same chord across bars merged)
    events = []
    for i, bar in enumerate(bars):
        pos = i * bpb
        for c, b in bar:
            p = jc.parse(c)
            if p and events and (events[-1]['root'], events[-1]['q']) == p and events[-1]['start'] + events[-1]['beats'] == pos:
                events[-1]['beats'] += b
            elif p:
                events.append({'root': p[0], 'q': p[1], 'start': pos, 'beats': b, 'sym': c})
            pos += b
    segs = jc.tag(events)
    total = len(bars) * bpb
    # blues: a 12-bar form whose bar 5 sits a fourth above bar 1
    is_blues = False
    if len(bars) == 12 and events:
        b5 = [e for e in events if e['start'] <= 4 * bpb < e['start'] + e['beats']]
        is_blues = bool(b5) and jc.iv(events[0]['root'], b5[0]['root']) == 5
    if is_blues:
        segs.insert(0, {'id': 'blues', 'variant': 'form', 'start': 0, 'end': total, 'key': jc.NAMES[events[0]['root']]})
    # coverage (blues counts as covering its form)
    cov = [False] * int(total * 2)
    for s in segs:
        if s['id'] == 'blues':
            continue
        for k in range(int(s['start'] * 2), int(s['end'] * 2)):
            if k < len(cov): cov[k] = True
        fam_beats[s['id']] += s['end'] - s['start']
    pct = sum(cov) / len(cov) if cov else 0
    if is_blues:
        pct = 1.0
    all_beats += total; covered_beats += pct * total
    tunes.append({
        'id': slug(meta['title']), 'title': meta['title'], 'composer': t.get('Composer', meta.get('composer', '')),
        'key': t.get('Key', meta.get('key', '')), 'style': t.get('Rhythm', meta.get('style', '')),
        'time': t.get('TimeSignature', '4/4'), 'beatsPerBar': bpb, 'category': meta.get('cat', ''),
        'rank': meta.get('rank'), 'jam': meta.get('jam', False),
        'wjdSolos': meta.get('wjd_who', []),
        'sections': sections, 'loop': loop,
        'bars': [[[c, round(b, 3)] for c, b in bar] for bar in bars],
        'structures': segs, 'coverage': round(pct, 3),
    })

out = {'format': 1, 'source': 'Chords: JazzStandards dataset (github.com/mikeoliphant/JazzStandards, from the iReal Pro public playlists).',
       'structures': [{'id': a, 'family': b, 'name': c, 'zh': d} for a, b, c, d in jc.STRUCTURES],
       'families': [{'id': a, 'name': b, 'zh': c, 'color': d} for a, b, c, d in jc.FAMILIES],
       'tunes': tunes}
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(out, f, ensure_ascii=False, separators=(',', ':'))

print('tunes', len(tunes), 'missing', missing)
print(f'coverage {covered_beats / all_beats * 100:.1f}% of all beats')
for k, v in fam_beats.most_common():
    print(f'  {k:12s} {v / all_beats * 100:5.1f}%')
low = sorted(tunes, key=lambda t: t['coverage'])[:10]
print('lowest:', ', '.join(f"{t['title']} {t['coverage'] * 100:.0f}%" for t in low))
print('bars per tune: min', min(len(t['bars']) for t in tunes), 'max', max(len(t['bars']) for t in tunes))
print('size', os.path.getsize(OUT) // 1024, 'KB')
