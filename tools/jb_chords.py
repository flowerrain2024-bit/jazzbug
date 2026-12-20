"""Chord parsing and the Jazzbug structure tagger, shared by the data tools.

A chord becomes (root pitch class, quality) where quality is one of
maj, min, dom, sus, hd (half-diminished), dim.
"""
import re

PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
RX = re.compile(r'^([A-G])([b#]?)([^/]*)(?:/([A-G][b#]?))?$')


def quality(q):
    # WJD spelling: '-' minor, 'j' major seventh, '-7b5' half-diminished
    if q.startswith('j'):
        return 'maj'
    if q.startswith('-') and 'b5' in q:
        return 'hd'
    if 'm7b5' in q or q.startswith('h') or q.startswith('m9b5') or q.startswith('m11b5'):
        return 'hd'
    if q.startswith('o') or q.startswith('dim') or q.startswith('0'):
        return 'dim'
    if q.startswith('mmaj') or q.startswith('m^') or q.startswith('m6') or q == 'mb6':
        return 'min'
    if q.startswith('maj') or q.startswith('^') or q in ('', '6', '69', 'add9', '2') or q.startswith('6'):
        return 'maj'
    if q.startswith('m') or q.startswith('-'):
        return 'min'
    if 'sus' in q:
        return 'sus'
    if re.match(r'^(7|9|11|13|alt)', q) or q.startswith('+') or q == 'aug':
        return 'dom'
    return None


def parse(tok):
    """'Dm7' -> (2, 'min'); returns None for anything unreadable."""
    m = RX.match(tok.strip())
    if not m:
        return None
    pc = (PC[m.group(1)] + (1 if m.group(2) == '#' else -1 if m.group(2) == 'b' else 0)) % 12
    q = quality(m.group(3))
    return (pc, q) if q else None


def iv(a, b):
    """interval from root a up to root b, 0..11"""
    return (b - a) % 12


# ---------------------------------------------------------------------------
# The approved structures: 5 families. Static chord has four kinds.
STRUCTURES = [
    # id, family, English name, Chinese name
    ('ii-V-I', 'iiV', 'Major ii–V–I', '大调 ii–V–I'),
    ('ii-V-i', 'iiV', 'Minor ii–V–i', '小调 ii–V–i'),
    ('iiV-chain', 'iiV', 'ii–V chain', 'ii–V 连锁'),
    ('iiV-shift', 'iiV', 'Chromatic ii–V shift', '半音平移 ii–V'),
    ('sec-dom', 'dom', 'Secondary dominant', '副属和弦'),
    ('dom-chain', 'dom', 'Dominant chain', '属七连锁'),
    ('tritone', 'dom', 'Tritone substitution', '三全音替代'),
    ('turnaround', 'turn', 'I–vi–ii–V turnaround', 'I–vi–ii–V 回转'),
    ('pass-dim', 'turn', 'Passing diminished', '经过减七'),
    ('iv-motion', 'turn', 'IV motion', '四级运动'),
    ('borrowed', 'borrow', 'Borrowed chords', '借用和弦'),
    ('key-shift', 'borrow', 'Key-centre shift', '调中心转移'),
    ('static', 'form', 'Static chord', '长和弦'),
    ('blues', 'form', '12-bar blues', '12 小节布鲁斯'),
]
FAMILIES = [
    ('iiV', 'ii–V family', 'ii–V 家族', '#B3261E'),
    ('dom', 'Dominant family', '属和弦家族', '#2F5D9E'),
    ('turn', 'Turnaround & connection', '回转与连接', '#C8962A'),
    ('borrow', 'Borrowing & modulation', '借用与转调', '#2E7D74'),
    ('form', 'Static & form', '静态与形式', '#6B7A2E'),
]

D = ('dom', 'sus')
MINLIKE = ('min', 'hd')


def _m(w, *qs):
    return all(w[i][1] in (q if isinstance(q, tuple) else (q,)) for i, q in enumerate(qs))


# Patterns over chord events w[i] = (root, quality, ...). Order = priority: earlier wins.
# Each: (id, length, test, variant, resolution index or None) — resolution index = chord whose root is the key centre.
PATTERNS = [
    ('iiV-chain', 4, lambda w: _m(w, MINLIKE, D, MINLIKE, D) and iv(w[0][0], w[1][0]) == 5 and iv(w[2][0], w[3][0]) == 5 and iv(w[1][0], w[2][0]) in (5, 10, 11, 1, 2), 'chain', None),
    ('ii-V-I', 3, lambda w: _m(w, 'min', D, 'maj') and iv(w[0][0], w[1][0]) == 5 and iv(w[1][0], w[2][0]) == 5, 'full', 2),
    ('ii-V-i', 3, lambda w: _m(w, MINLIKE, D, 'min') and iv(w[0][0], w[1][0]) == 5 and iv(w[1][0], w[2][0]) == 5, 'full', 2),
    ('ii-V-I', 3, lambda w: _m(w, 'hd', D, 'maj') and iv(w[0][0], w[1][0]) == 5 and iv(w[1][0], w[2][0]) == 5, 'minor ii', 2),
    ('turnaround', 4, lambda w: _m(w, ('maj', 'min', 'dom'), ('min', 'dom', 'dim', 'hd'), ('min', 'dom', 'hd'), D) and iv(w[1][0], w[2][0]) == 5 and iv(w[2][0], w[3][0]) == 5 and iv(w[0][0], w[1][0]) in (9, 1, 3), 'I-vi-ii-V', 0),
    ('iiV-shift', 4, lambda w: _m(w, MINLIKE, D, MINLIKE, D) and iv(w[0][0], w[1][0]) == 5 and iv(w[2][0], w[3][0]) == 5 and iv(w[0][0], w[2][0]) in (1, 11), 'ii-V a half step away', None),
    ('iiV-shift', 2, lambda w: _m(w, ('min', 'dom'), ('min', 'dom')) and w[0][1] == w[1][1] == 'min' and iv(w[0][0], w[1][0]) == 11, 'descending m7', None),
    ('tritone', 2, lambda w: _m(w, 'dom', ('maj', 'min', 'dom')) and iv(w[1][0], w[0][0]) == 1, 'subV', 1),
    ('dom-chain', 3, lambda w: _m(w, D, D, D) and iv(w[0][0], w[1][0]) == 5 and iv(w[1][0], w[2][0]) == 5, 'chain', None),
    ('borrowed', 2, lambda w: _m(w, 'dom', 'maj') and iv(w[0][0], w[1][0]) == 2, 'backdoor bVII7', 1),
    ('borrowed', 3, lambda w: _m(w, 'min', D, 'maj') and iv(w[0][0], w[1][0]) == 5 and iv(w[1][0], w[2][0]) == 2, 'backdoor ii–V', 2),
    ('borrowed', 2, lambda w: _m(w, 'maj', 'min') and w[0][0] == w[1][0], 'IV → iv', None),
    # bVI7 → V (Ab7 → G7) or bVI7 → I (Ab7 → Cmaj7)
    ('borrowed', 2, lambda w: (_m(w, 'dom', D) and iv(w[1][0], w[0][0]) == 1) or (_m(w, 'dom', 'maj') and iv(w[1][0], w[0][0]) == 8), 'bVI7', None),
    ('dom-chain', 2, lambda w: _m(w, D, D) and iv(w[0][0], w[1][0]) == 5, 'V/V → V', None),
    ('sec-dom', 2, lambda w: _m(w, 'dom', MINLIKE) and iv(w[0][0], w[1][0]) == 5, 'V/ii', 1),
    ('pass-dim', 2, lambda w: w[0][1] == 'dim' and iv(w[0][0], w[1][0]) in (1, 11, 0), 'passing', None),
    ('iv-motion', 2, lambda w: _m(w, ('maj', 'dom'), ('maj', 'dom')) and iv(w[0][0], w[1][0]) == 5, 'I → IV', 0),
    ('iv-motion', 2, lambda w: _m(w, 'min', 'min') and iv(w[0][0], w[1][0]) == 5, 'i → iv', 0),
    ('key-shift', 2, lambda w: _m(w, ('maj', 'min'), ('maj', 'min')) and iv(w[0][0], w[1][0]) in (3, 4, 8, 9), 'third relation', 1),
    ('ii-V-I', 2, lambda w: _m(w, 'min', D) and iv(w[0][0], w[1][0]) == 5, 'unresolved ii–V', None),
    ('ii-V-i', 2, lambda w: _m(w, 'hd', D) and iv(w[0][0], w[1][0]) == 5, 'unresolved ii–V', None),
    ('ii-V-I', 2, lambda w: _m(w, D, 'maj') and iv(w[0][0], w[1][0]) == 5, 'V–I', 1),
    ('ii-V-i', 2, lambda w: _m(w, D, 'min') and iv(w[0][0], w[1][0]) == 5, 'V–i', 1),
]
STATIC_KIND = {'maj': 'maj7', 'min': 'm7', 'hd': 'm7', 'dim': 'm7', 'dom': 'dom7', 'sus': 'sus'}
# A resolution chord of up to 2 bars belongs to its cadence (licks resolve and ring on).
# Held 3 bars or more: the cadence keeps the first bar and the rest is a static-chord area.
CADENCE_BEATS = 4
STATIC_MIN = 8      # a chord held 2+ bars on its own is a static chord
LONG_RES = 12       # resolution chords this long are split


def tag(events):
    """events: list of dicts {root, q, start, beats}. Returns segments
    [{id, variant, start, end, key}] on the beat timeline, plus per-event owner list."""
    n = len(events)
    owner = [None] * n
    segs = []
    w = [(e['root'], e['q']) for e in events]
    for sid, ln, test, variant, res in PATTERNS:
        for i in range(n - ln + 1):
            if any(owner[j] is not None for j in range(i, i + ln)):
                continue
            try:
                ok = test(w[i:i + ln])
            except Exception:
                ok = False
            if not ok:
                continue
            seg = {'id': sid, 'variant': variant, 'ev': list(range(i, i + ln)),
                   'key': w[i + res][0] if res is not None else w[i + ln - 1][0]}
            for j in range(i, i + ln):
                owner[j] = seg
            segs.append(seg)
    # turn event spans into beat spans; long chords: static after the first bar
    out = []
    for seg in segs:
        a, b = seg['ev'][0], seg['ev'][-1]
        start = events[a]['start']
        last = events[b]
        end = last['start'] + (CADENCE_BEATS if last['beats'] >= LONG_RES else last['beats'])
        first = events[a]
        if first['beats'] >= STATIC_MIN and len(seg['ev']) > 1:  # long chord leading into the pattern: static first
            start = first['start'] + first['beats'] - CADENCE_BEATS
        out.append({'id': seg['id'], 'variant': seg['variant'], 'start': start, 'end': end, 'key': NAMES[seg['key']]})
    covered = []
    for s in out:
        covered.append((s['start'], s['end']))
    for e in events:
        if e['beats'] < STATIC_MIN:
            continue
        s0, s1 = e['start'], e['start'] + e['beats']
        # remove parts already covered by a cadence
        free = [(s0, s1)]
        for c0, c1 in covered:
            nf = []
            for f0, f1 in free:
                if c1 <= f0 or c0 >= f1:
                    nf.append((f0, f1))
                else:
                    if f0 < c0: nf.append((f0, c0))
                    if c1 < f1: nf.append((c1, f1))
            free = nf
        for f0, f1 in free:
            if f1 - f0 >= CADENCE_BEATS * 2 or (f1 - f0 >= CADENCE_BEATS and e['beats'] >= LONG_RES):
                out.append({'id': 'static', 'variant': STATIC_KIND[e['q']], 'start': f0, 'end': f1, 'key': NAMES[e['root']]})
    out.sort(key=lambda s: s['start'])
    return out
