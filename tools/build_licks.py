"""Build data/licks.json: master licks from the Weimar Jazz Database, one structure each,
with phrase-grammar analysis and a guitar fingering.

Usage: python -I tools/build_licks.py <wjazzd.db> <out licks.json> [report.txt]

How a lick is found:
  1. every WJD solo's chord changes are tagged with the Jazzbug structures (same tagger as the tunes);
  2. a lick is one annotated WJD phrase (or the part of it) that plays through one structure segment;
  3. candidates are scored (fits the segment, lands on chord tones, playable range and speed) and the
     best ones per structure are kept, spread across players.
"""
import sqlite3, sys, os, json, re, collections, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import jb_chords as jc

sys.stdout.reconfigure(encoding='utf-8')
DB, OUT = sys.argv[1], sys.argv[2]
REPORT = sys.argv[3] if len(sys.argv) > 3 else None
con = sqlite3.connect(DB)

# ----------------------------------------------------------------------------- load
solos = {}
for melid, perf, title, ins, style, tempo, feel, key, sig in con.execute(
        "select melid, performer, title, instrument, style, avgtempo, rhythmfeel, key, signature from solo_info"):
    solos[melid] = dict(performer=perf, title=title, instrument=ins, style=style, tempo=tempo or 0,
                        feel=feel, key=key, sig=sig)
for melid, form in con.execute("select s.melid, c.form from solo_info s join composition_info c on s.compid = c.compid"):
    solos[melid]['form'] = form
for melid, date in con.execute("select s.melid, t.recordingdate from solo_info s join track_info t on s.trackid = t.trackid"):
    m = re.search(r'(19|20)\d\d', date or '')
    solos[melid]['year'] = int(m.group(0)) if m else None


def bpb_of(sig):
    try:
        n, d = (sig or '4/4').split('/')
        return int(n) if d == '4' else max(1, int(n) * 4 // int(d))
    except Exception:
        return 4


# chord events per solo on a beat timeline: pos = bar * bpb + (beat - 1)
events = collections.defaultdict(list)
for melid in solos:
    bpb = bpb_of(solos[melid]['sig'])
    cur = None
    for bar, beat, chord in con.execute("select bar, beat, chord from beats where melid = ? order by beatid", (melid,)):
        pos = bar * bpb + beat - 1
        if chord:
            cur = None if chord.startswith('NC') else chord
        p = jc.parse(cur.split('/')[0]) if cur else None
        e = events[melid]
        if p and e and (e[-1]['root'], e[-1]['q'], e[-1]['sym']) == (p[0], p[1], cur) and e[-1]['start'] + e[-1]['beats'] == pos:
            e[-1]['beats'] += 1
        elif p:
            e.append({'root': p[0], 'q': p[1], 'start': pos, 'beats': 1, 'sym': cur})
        elif e and e[-1]['start'] + e[-1]['beats'] == pos and not chord:
            pass

notes = collections.defaultdict(list)
for melid, p, bar, beat, tatum, div, dur, bd in con.execute(
        "select melid, pitch, bar, beat, tatum, division, duration, beatdur from melody order by eventid"):
    bpb = bpb_of(solos[melid]['sig'])
    pos = bar * bpb + (beat - 1) + (tatum - 1) / max(div, 1)
    notes[melid].append({'p': int(round(p)), 'pos': pos, 'dur': (dur / bd) if bd else 0.5, 'div': div})

phrases = collections.defaultdict(list)
for melid, t, a, b, v in con.execute("select melid, type, start, end, value from sections where type in ('PHRASE')"):
    phrases[melid].append((a, b))

# ----------------------------------------------------------------------------- theory helpers
CT = {'maj': {0, 4, 7, 11, 9}, 'min': {0, 3, 7, 10, 9}, 'dom': {0, 4, 7, 10}, 'sus': {0, 5, 7, 10},
      'hd': {0, 3, 6, 10}, 'dim': {0, 3, 6, 9}}
GUIDE = {'maj': {4, 11}, 'min': {3, 10}, 'dom': {4, 10}, 'sus': {5, 10}, 'hd': {3, 10}, 'dim': {3, 9}}


def degree(pc_off, q):
    d = {0: '1', 1: 'b9', 2: '9', 4: '3', 7: '5', 10: 'b7', 11: '7'}.get(pc_off)
    if d:
        return d
    if pc_off == 3:
        return 'b3' if q in ('min', 'hd', 'dim') else '#9'
    if pc_off == 5:
        return '4' if q == 'sus' else '11'
    if pc_off == 6:
        return 'b5' if q in ('hd', 'dim') else '#11'
    if pc_off == 8:
        return 'b13' if q in ('dom', 'hd') else '#5' if q == 'maj' else 'b6'
    if pc_off == 9:
        return 'bb7' if q == 'dim' else '13' if q == 'dom' else '6'
    return '?'


def disp(sym):
    """WJD chord spelling -> Jazzbug spelling (Bbj7 -> Bbmaj7, C-7 -> Cm7, D-7b5 -> Dm7b5, Co7 -> Cdim7)."""
    m = re.match(r'^([A-G][b#]?)(.*?)(/[A-G][b#]?)?$', sym)
    if not m:
        return sym
    r, q, bass = m.group(1), m.group(2), m.group(3) or ''
    if q.startswith('j'):
        q = 'maj' + (q[1:] or '7')
    if q.startswith('-'):
        q = 'm' + q[1:]
    if q.startswith('o'):
        q = 'dim' + q[1:]
    if q.startswith('m7b5') or q.startswith('mb5'):
        q = 'm7b5'
    return r + q + bass


def chord_at(evs, pos):
    for e in evs:
        if e['start'] <= pos < e['start'] + e['beats']:
            return e
    return None

# ----------------------------------------------------------------------------- guitar
OPEN = [64, 59, 55, 50, 45, 40]   # string 1 (high E) .. string 6 (low E)
LOW, HIGH = 40, 84   # E2 .. C6 (20th fret, high E string)


def fit_range(ps):
    """octave shift that puts the line on the guitar; (shift, ok)"""
    lo, hi = min(ps), max(ps)
    s = 0
    while lo + s < LOW:
        s += 12
    while hi + s > HIGH and lo + s - 12 >= LOW:
        s -= 12
    return s, lo + s >= LOW and hi + s <= HIGH


def finger(ps):
    """dynamic programming over (string, fret) choices; prefers one hand position, small shifts, frets 1-12."""
    cands = []
    for p in ps:
        c = [(s + 1, p - OPEN[s]) for s in range(6) if 0 <= p - OPEN[s] <= 20]
        cands.append(c or [(1, max(0, p - 64))])

    def own(f):
        return (0.25 if f == 0 else 0) + max(0, f - 12) * 0.35

    INF = 1e9
    cost = [own(f) for _, f in cands[0]]
    back = []
    for i in range(1, len(ps)):
        nc, nb = [], []
        for s2, f2 in cands[i]:
            best, bj = INF, 0
            for j, (s1, f1) in enumerate(cands[i - 1]):
                c = cost[j]
                if f1 and f2:
                    jump = abs(f2 - f1)
                    c += 0 if jump <= 3 else (jump - 3) * 1.2
                elif f1 or f2:
                    c += 0.3
                c += abs(s2 - s1) * 0.15 + (0.5 if s1 == s2 and f1 == f2 and ps[i] != ps[i - 1] else 0)
                if c < best:
                    best, bj = c, j
            nc.append(best + own(f2)); nb.append(bj)
        cost, back = nc, back + [nb]
    j = min(range(len(cost)), key=cost.__getitem__)
    path = [j]
    for nb in reversed(back):
        j = nb[j]; path.append(j)
    path.reverse()
    return [list(cands[i][k]) for i, k in enumerate(path)]

# ----------------------------------------------------------------------------- grammar


def contour(ps):
    if len(ps) < 3:
        return 'rising' if ps[-1] > ps[0] else 'falling'
    first, last = ps[0], ps[-1]
    hi, lo = max(ps), min(ps)
    ih, il = ps.index(hi), ps.index(lo)
    n = len(ps)
    span = max(1, hi - lo)
    if 0.2 * n < ih < 0.8 * n and hi - max(first, last) >= 0.35 * span:
        return 'arch'
    if 0.2 * n < il < 0.8 * n and min(first, last) - lo >= 0.35 * span:
        return 'valley'
    turns = sum(1 for i in range(1, n - 1) if (ps[i] - ps[i - 1]) * (ps[i + 1] - ps[i]) < 0)
    if turns >= n * 0.45:
        return 'wave'
    return 'rising' if last > first else 'falling'


def device(seq, cts_target):
    """name the connection device of a cell (pitches from one skeleton note to the next, both included)"""
    n = len(seq)
    d = [seq[i + 1] - seq[i] for i in range(n - 1)]
    ad = [abs(x) for x in d]
    t = seq[-1]
    if n >= 3 and sum(1 for x in d if x == 0) >= len(d) / 2:
        return 'repeated note'
    if n >= 4:
        a, b = seq[-3], seq[-2]
        if (0 < a - t <= 3 and 0 < t - b <= 2) or (0 < t - a <= 2 and 0 < b - t <= 3):
            return 'enclosure'
    if n >= 3 and seq[-3] == t and 1 <= abs(seq[-2] - t) <= 2:
        return 'neighbor'
    for i in range(len(d) - 1):
        if ad[i] == 1 and ad[i + 1] == 1 and d[i] == d[i + 1]:
            return 'chromatic passing'
    for i in range(len(d) - 2):
        tri = tuple(d[i:i + 3])
        if tri in ((2, 2, 3), (2, 1, 4), (-3, -2, -2), (-4, -1, -2), (2, 2, 1), (2, 1, 2)) and n >= 4:
            return 'digital pattern'
    for i in range(len(d) - 1):
        pair = (d[i], d[i + 1])
        if pair in ((4, 3), (3, 4), (3, 5), (4, 5), (5, 4), (5, 3), (-3, -4), (-4, -3), (-5, -3), (-5, -4), (-4, -5), (-3, -5)):
            return 'triad'
    if any(3 <= x <= 4 for x in ad) and sum(1 for x in ad if 3 <= x <= 5) >= max(1, len(ad) // 2):
        return 'arpeggio'
    for i in range(len(d) - 1):
        if ad[i] >= 5 and 1 <= ad[i + 1] <= 2 and d[i] * d[i + 1] < 0:
            return 'leap + step back'
    if n >= 5:
        for i in range(len(d) - 3):
            if d[i:i + 2] == d[i + 2:i + 4] and d[i] != 0:
                return 'sequence'
    if d and d[-1] == 1:
        return 'approach from below'
    if all(x <= 2 for x in ad):
        return 'scale step'
    if n == 2 and ad[0] >= 5:
        return 'leap'
    return 'mixed'


def analyse(ln, evs, bpb):
    """ln: notes [{p, pos, dur}] with pos relative to the lick's first bar line; evs: chord events, same origin."""
    ps = [x['p'] for x in ln]
    degs, cts = [], []
    for x in ln:
        e = chord_at(evs, x['pos'] + 1e-6) or (evs[0] if x['pos'] < evs[0]['start'] else evs[-1])
        off = (x['p'] - e['root']) % 12
        degs.append(degree(off, e['q']))
        cts.append(off in CT[e['q']])
    end = max(x['pos'] + x['dur'] for x in ln)
    marks = set(e['start'] for e in evs if 0 <= e['start'] < end)
    marks |= set(b for b in range(0, int(end) + 1, 2 if bpb == 4 else bpb) if b >= 0)
    skel = []
    for m in sorted(marks):
        best, bi = None, None
        for i, x in enumerate(ln):
            dt = x['pos'] - m
            if -0.26 <= dt < 0.75:
                sc = abs(dt) + (0 if cts[i] else 0.4)
                if best is None or sc < best:
                    best, bi = sc, i
        if bi is not None and bi not in skel:
            skel.append(bi)
    skel.sort()
    arrivals = []
    for e in evs[1:]:
        for i in skel:
            if -0.26 <= ln[i]['pos'] - e['start'] < 0.75:
                arrivals.append(i); break
    cells = []
    for a, b in zip(skel, skel[1:]):
        if b - a >= 1:
            e = chord_at(evs, ln[b]['pos'] + 1e-6) or evs[-1]
            cells.append([a, b, device(ps[a:b + 1], CT[e['q']])])
    if skel and skel[0] > 0:
        cells.insert(0, [0, skel[0], device(ps[:skel[0] + 1], set())])
    # rhythm
    first = ln[0]['pos']
    start_in_bar = round((first % bpb) * 4) / 4
    offbeat = sum(1 for x in ln if abs(x['pos'] - round(x['pos'])) > 0.1) / len(ln)
    trip = sum(1 for x in ln if x.get('div') in (3, 6)) / len(ln)
    six = sum(1 for x in ln if x.get('div') in (4, 8)) / len(ln)
    grid = 'triplets' if trip > 0.3 else '16ths' if six > 0.3 else '8ths'
    # resolution timing: first note that belongs to the arriving chord and not to the chord before it
    res = None
    if len(evs) >= 2:
        last, prev = evs[-1], evs[-2]
        for x in ln:
            if x['pos'] < last['start'] - 1:
                continue
            o_new = (x['p'] - last['root']) % 12
            o_old = (x['p'] - prev['root']) % 12
            if o_new in GUIDE[last['q']] and o_old not in CT[prev['q']]:
                res = round(x['pos'] - last['start'], 2)
                break
    tens = [degs[i] for i, x in enumerate(ln) if degs[i] in ('b9', '#9', '#11', 'b13')]
    return {
        'deg': degs, 'ct': [1 if c else 0 for c in cts], 'skel': skel, 'arrive': arrivals, 'cells': cells,
        'rhythm': {'start': start_in_bar, 'offbeat': round(offbeat, 2), 'grid': grid},
        'contour': contour(ps), 'resolve': res, 'tensions': sorted(set(tens)),
    }

# ----------------------------------------------------------------------------- candidates
MAX_BEATS = 16      # a lick covers at most 4 bars of 4/4
cands = []
stats = collections.Counter()
for melid, info in solos.items():
    evs, ns = events[melid], notes[melid]
    if not evs or not ns:
        continue
    bpb = bpb_of(info['sig'])
    segs = jc.tag(evs)
    # 12-bar blues: each chorus gives three 4-bar areas
    if info.get('form') == 'A12':
        for (bar0,) in con.execute("select min(bar) from beats where melid = ? and chorus_id > 0 group by chorus_id", (melid,)):
            p0 = bar0 * bpb
            e1, e5 = chord_at(evs, p0), chord_at(evs, p0 + 4 * bpb)
            if not e1 or not e5 or jc.iv(e1['root'], e5['root']) != 5:
                continue
            for k, var in enumerate(('bars 1–4', 'bars 5–8', 'bars 9–12')):
                segs.append({'id': 'blues', 'variant': var, 'start': p0 + 4 * bpb * k, 'end': p0 + 4 * bpb * (k + 1), 'key': jc.NAMES[e1['root']]})
    for seg in segs:
        s0, s1 = seg['start'], min(seg['end'], seg['start'] + MAX_BEATS)
        if seg['id'] == 'static':
            s1 = min(s1, s0 + 8)
        stats['segments'] += 1
        for a, b in phrases[melid]:
            ph = ns[a:b + 1]
            if not ph or ph[-1]['pos'] < s0 or ph[0]['pos'] > s1:
                continue
            idx = [i for i in range(a, b + 1) if s0 - 1.5 <= ns[i]['pos'] < s1 + 1.0]
            if len(idx) < 5 or len(idx) > 40:
                continue
            ln = [ns[i] for i in idx]
            gaps = [ln[i + 1]['pos'] - ln[i]['pos'] for i in range(len(ln) - 1)]
            if max(gaps) > 2.01:
                continue
            span_cov = (min(ln[-1]['pos'] + ln[-1]['dur'], s1) - max(ln[0]['pos'], s0)) / (s1 - s0)
            if span_cov < 0.7:
                continue
            seg_evs = [e for e in evs if e['start'] < s1 and e['start'] + e['beats'] > s0]
            if len(seg_evs) == 0:
                continue
            # the arrival chord must be reached for cadences
            if seg['id'] != 'static' and len(seg_evs) > 1 and ln[-1]['pos'] < seg_evs[-1]['start']:
                continue
            ps = [x['p'] for x in ln]
            shift, ok = fit_range(ps)
            if not ok:
                stats['out of range'] += 1
                continue
            dur_s = (ln[-1]['pos'] - ln[0]['pos']) * 60 / max(info['tempo'], 40)
            nps = len(ln) / max(dur_s, 0.25)
            # chord-tone share on strong positions
            strong = [x for x in ln if abs(x['pos'] - round(x['pos'])) < 0.1]
            ctr = sum(1 for x in strong if ((x['p'] - (chord_at(evs, x['pos'] + 1e-6) or seg_evs[0])['root']) % 12) in CT[(chord_at(evs, x['pos'] + 1e-6) or seg_evs[0])['q']]) / max(1, len(strong))
            score = span_cov * 2 + ctr * 2 - max(0, nps - 7) * 0.6 - (0.5 if info['tempo'] > 260 else 0) \
                + (0.6 if info['instrument'] == 'g' else 0) - abs(len(ln) - 14) * 0.03
            cands.append({'melid': melid, 'seg': seg, 's0': s0, 's1': s1, 'idx': idx, 'score': score,
                          'nps': nps, 'shift': shift, 'evs': seg_evs, 'bpb': bpb})
stats['candidates'] = len(cands)

# drop overlaps inside one solo (keep the better one)
cands.sort(key=lambda c: -c['score'])
used = collections.defaultdict(set)
uniq = []
for c in cands:
    u = used[c['melid']]
    if any(i in u for i in c['idx']):
        continue
    u.update(c['idx'])
    uniq.append(c)
stats['after overlap'] = len(uniq)

# per structure+variant quota, at most 3 per player per structure
QUOTA = {'ii-V-I': 90, 'ii-V-i': 60, 'static': 60, 'iiV-chain': 40, 'dom-chain': 40, 'iv-motion': 30,
         'tritone': 30, 'turnaround': 30, 'sec-dom': 30, 'borrowed': 30, 'iiV-shift': 25, 'key-shift': 25,
         'pass-dim': 20, 'blues': 60}
per_struct = collections.Counter(); per_player = collections.Counter(); per_var = collections.Counter()
pick = []
for c in uniq:
    sid = c['seg']['id']; var = c['seg']['variant']
    q = QUOTA.get(sid, 20)
    if per_struct[sid] >= q or per_player[(sid, solos[c['melid']]['performer'])] >= 3:
        continue
    if per_var[(sid, var)] >= max(8, q * 0.6):
        continue
    per_struct[sid] += 1; per_player[(sid, solos[c['melid']]['performer'])] += 1; per_var[(sid, var)] += 1
    pick.append(c)

# ----------------------------------------------------------------------------- export
fam = {a: b for a, b, _, _ in jc.STRUCTURES}


def slug(s):
    return re.sub(r'[^A-Za-z0-9]+', '', s.title())


licks = []
for c in pick:
    info = solos[c['melid']]; bpb = c['bpb']
    ns = notes[c['melid']]
    origin = math.floor(c['s0'] / bpb) * bpb          # bar line of the structure's first bar
    ln = [{'p': ns[i]['p'] + c['shift'], 'pos': round(ns[i]['pos'] - origin, 3), 'dur': round(ns[i]['dur'], 3),
           'div': ns[i]['div']} for i in c['idx']]
    # every chord of the tune under the lick, clipped to its span (from the bar of its first note to its end);
    # chords before the structure starts are the lead-in and are flagged so the page can show them apart
    lo = math.floor(min(x['pos'] for x in ln) / bpb) * bpb
    hi = max(x['pos'] + x['dur'] for x in ln)
    s_start = c['evs'][0]['start'] - origin
    s_end = c['evs'][-1]['start'] - origin + c['evs'][-1]['beats']
    evs = []
    for e in events[c['melid']]:
        if e['start'] - origin >= s_end:      # the structure's arrival chord is the last one shown
            continue
        a0, a1 = max(e['start'] - origin, lo), min(e['start'] - origin + e['beats'], math.ceil(hi))
        if a1 > a0:
            evs.append({'root': e['root'], 'q': e['q'], 'start': a0, 'beats': a1 - a0, 'sym': e['sym'],
                        'lead': e['start'] - origin < s_start})
    g = analyse(ln, evs, bpb)
    gtr = finger([x['p'] for x in ln])
    nbars = math.ceil((max(x['pos'] + x['dur'] for x in ln)) / bpb)
    level = 'advanced' if c['nps'] > 7 or info['tempo'] > 240 else 'intermediate' if c['nps'] > 4.5 or info['tempo'] > 170 else 'beginner'
    a, b = c['idx'][0], c['idx'][-1]
    licks.append({
        'id': f"wjd:{slug(info['performer'])}_{slug(info['title'])}:{a}-{b}",
        'structure': c['seg']['id'], 'variant': c['seg']['variant'], 'family': fam[c['seg']['id']],
        'key': c['seg']['key'], 'performer': info['performer'], 'instrument': info['instrument'],
        'tune': info['title'], 'year': info.get('year'), 'tempo': round(info['tempo']), 'feel': info['feel'],
        'style': info['style'], 'level': level, 'beatsPerBar': bpb, 'bars': max(1, nbars),
        'chords': [[disp(e['sym']), e['start'], e['beats']] + ([1] if e['lead'] else []) for e in evs],
        'notes': [[x['p'], x['pos'], x['dur']] for x in ln],
        'gtr': gtr, 'octaveShift': c['shift'] // 12,
        'grammar': g,
    })

licks.sort(key=lambda l: ([s[0] for s in jc.STRUCTURES].index(l['structure']), l['variant'], l['level'], l['performer']))
out = {'format': 1,
       'source': 'Weimar Jazz Database 2.1 (Jazzomat Research Project), Open Database License 1.0 / Database Contents License 1.0. '
                 'This lick collection is a derived database under the same licence.',
       'licks': licks}
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(out, f, ensure_ascii=False, separators=(',', ':'))

lines = [f'{k}: {v}' for k, v in stats.items()]
lines.append(f'licks kept: {len(licks)}  file {os.path.getsize(OUT) // 1024} KB')
for sid, *_ in jc.STRUCTURES:
    ls = [l for l in licks if l['structure'] == sid]
    if not ls:
        lines.append(f'  {sid:11s} 0'); continue
    v = collections.Counter(l['variant'] for l in ls)
    lv = collections.Counter(l['level'] for l in ls)
    ins = collections.Counter(l['instrument'] for l in ls)
    lines.append(f"  {sid:11s} {len(ls):3d}  players {len(set(l['performer'] for l in ls)):2d}  variants {dict(v)}  levels {dict(lv)}  instr {dict(ins)}")
dev = collections.Counter(c[2] for l in licks for c in l['grammar']['cells'])
lines.append('devices: ' + ', '.join(f'{k} {v}' for k, v in dev.most_common()))
lines.append('contours: ' + str(dict(collections.Counter(l['grammar']['contour'] for l in licks))))
lines.append('octave shifted: ' + str(sum(1 for l in licks if l['octaveShift'])))
print('\n'.join(lines))
if REPORT:
    open(REPORT, 'w', encoding='utf-8').write('\n'.join(lines))
