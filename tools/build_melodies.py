"""Build the PRIVATE melody bundle from your own Guitar Pro files (never committed, never put online).

Usage: python -I tools/build_melodies.py <pylib folder> <data/tunes.json> <gp_found.json> <out jazzbug-private.json>

gp_found.json lists candidate files per tune id: [{"path": ...}, ...].
For every candidate: parse it, take each pitched track, and find the transposition and starting bar where its notes
fit the tune's chart best (share of notes on chord tones, 9ths and 6ths). The best single-line track per tune wins
if it fits well enough; one chorus of it (the head) is kept, moved to the chart's original key.
"""
import sys, os, json, re
sys.path.insert(0, sys.argv[1])
import guitarpro  # noqa: E402  (pyguitarpro, LGPL-3.0, local tool only)
sys.stdout.reconfigure(encoding='utf-8')
TUNES, FOUND, OUT = sys.argv[2], sys.argv[3], sys.argv[4]

PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
# credit per interval above the root: 3rds and roots say more about where a phrase sits than 7ths and tensions do,
# which keeps a melody from sliding one bar along a cycle of fifths (Eb is the 3rd of Cm7 but also the 7th of F7)
CREDIT = {'maj': {0: .9, 4: 1, 7: .9, 11: .7, 9: .7, 2: .5}, 'min': {0: .9, 3: 1, 7: .9, 10: .7, 2: .5, 5: .4, 9: .4},
          'dom': {0: .9, 4: 1, 7: .9, 10: .7, 2: .5, 9: .5}, 'sus': {0: .9, 5: 1, 7: .9, 10: .7, 2: .5, 9: .5},
          'hd': {0: .9, 3: 1, 6: .9, 10: .7, 5: .4, 8: .4}, 'dim': {0: .9, 3: 1, 6: .9, 9: .9}}
CT = {'maj': {0, 4, 7, 11, 9, 2}, 'min': {0, 3, 7, 10, 2, 5, 9}, 'dom': {0, 4, 7, 10, 2, 9}, 'sus': {0, 5, 7, 10, 2, 9},
      'hd': {0, 3, 6, 10, 5, 8}, 'dim': {0, 3, 6, 9}}


def root_of(sym):
    m = re.match(r'^([A-G])([b#]?)', sym)
    return (PC[m.group(1)] + (1 if m.group(2) == '#' else -1 if m.group(2) == 'b' else 0)) % 12


def quality(sym):
    q = re.sub(r'^[A-G][b#]?', '', sym).split('/')[0]
    if re.match(r'^(m7b5|m9b5|h|ø)', q): return 'hd'
    if re.match(r'^(dim|o|0|°)', q): return 'dim'
    if re.match(r'^(m(?!aj)|-)', q): return 'min'
    if re.match(r'^(maj|\^|6|69|M|$)', q) and not re.match(r'^(maj)?.*sus', q): return 'maj' if not re.match(r'^7', q) else 'dom'
    if 'sus' in q: return 'sus'
    return 'dom'


def chart_grid(t):
    """chord (root, quality) for every beat of one chorus"""
    g = []
    for bar in t['bars']:
        for sym, beats in bar:
            g += [(root_of(sym), quality(sym))] * int(round(beats))
    return g


def track_notes(song, tr):
    """[pitch, start beat, length beats, string, fret] for one track; ties merged; 1 beat = a quarter note"""
    out, last_by_string = [], {}
    base = tr.measures[0].start if tr.measures else 0
    poly = mono = 0
    for meas in tr.measures:
        for voice in meas.voices[:1]:
            for beat in voice.beats:
                ns = [n for n in beat.notes if n.type != guitarpro.NoteType.dead]
                if not ns:
                    continue
                st = (beat.start - base) / 960
                dur = beat.duration.time / 960
                real = [n for n in ns if n.type != guitarpro.NoteType.tie]
                for n in ns:
                    if n.type == guitarpro.NoteType.tie and n.string in last_by_string:
                        last_by_string[n.string][2] = round(st + dur - last_by_string[n.string][1], 3)
                if not real:
                    continue
                if len(real) > 1: poly += 1
                else: mono += 1
                top = max(real, key=lambda n: n.realValue)
                row = [top.realValue, round(st, 3), round(dur, 3), top.string, top.value]
                out.append(row)
                last_by_string = {top.string: row}
    return out, mono / max(1, mono + poly)


def fit(notes, grid, bpb, nbars, tps=(0,)):
    """best (score, transpose, first bar) for the chart"""
    L = len(grid)
    best = (0, 0, 0, 0)
    for o in range(0, min(12, max(1, nbars - 4))):
        sel = [n for n in notes if o * bpb <= n[1] < o * bpb + L]
        if len(sel) < 12:
            continue
        for t in tps:
            good = tot = cr = 0
            for p, s, d, *_ in sel:
                w = (2 if abs(s - round(s)) < 1e-3 else 1) * min(4, max(0.5, d))
                r, q = grid[int(s - o * bpb) % L]
                iv = (p + t - r) % 12
                tot += w
                cr += w * CREDIT[q].get(iv, 0)
                if iv in CT[q]:
                    good += w
            sc = cr / tot - (0.002 if t else 0)
            if sc > best[0]:
                best = (sc, t, o, good / tot)
    return best


def norm(s):
    s = re.sub(r'\(.*?\)|\[.*?\]', '', s.lower())
    s = re.sub(r'^the ', '', s.strip())
    return re.sub(r'[^a-z0-9]', '', s)


def title_ok(path, title):
    """the file's own title (after 'Artist - ') must be the tune's title, not a song that merely contains it"""
    name = os.path.splitext(os.path.basename(path))[0]
    part = name.split(' - ')[-1]
    return norm(part) == norm(title) or norm(name) == norm(title)


# only jazz sources: a jazz or bossa folder, the composer, or a jazz musician (a big GP archive has many same-name pop songs)
JAZZ_DIR = re.compile(r'jazz|bossa|爵士', re.I)
JAZZ_NAMES = ('jazz standards', 'jazz excercises', 'jazz exercises', 'jazz licks', 'reinhardt', 'pass, joe', 'montgomery', 'benson',
              'metheny', 'evans, bill', 'davis, miles', 'miles, davis', 'coltrane', 'parker, charlie', 'rollins', 'rolins', 'dorham', 'monk',
              'ellington', 'brubeck', 'atkins', 'lagrene', 'real group', 'jobim', 'gershwin', 'kern', 'rodgers', 'porter', 'kosma',
              'getz', 'gilberto', 'hall, jim', 'burrell', 'green, grant', 'farlow', 'kessel', 'raney', 'scofield', 'martino', 'meola',
              'mclaughlin', 'lewis, morgan', 'garner', 'gillespie', 'basie', 'goodman', 'christian, charlie', 'byrd', 'bonfa', 'henderson',
              'hancock', 'shorter', 'silver, horace', 'rollins', 'konitz', 'baker, chet', 'mulligan', 'jarrett', 'peterson', 'pastorius',
              'grappelli', 'carmichael', 'arlen', 'gillespie', 'young, lester', 'webster', 'tatum', 'holiday', 'fitzgerald', 'sinatra')


def jazz_source(path, composer):
    d = os.path.dirname(path)
    if JAZZ_DIR.search(d):
        return True
    who = (os.path.basename(d) + ' | ' + os.path.basename(path).split(' - ')[0]).lower()
    if any(n in who for n in JAZZ_NAMES):
        return True
    return any(len(w) >= 4 and w in who for w in re.findall(r'[a-z]+', (composer or '').lower()))


NOT_MELODY = re.compile(r'solo|bass|bajo|baixo|basse|contreb|drum|bater|percu|kick|snare', re.I)
MELODY = re.compile(r'melod|theme|tema|th[eè]me|head|vocal|voice|voix|chant|sax|trump|flute|flaut|lead', re.I)

tunes = {t['id']: t for t in json.load(open(TUNES, encoding='utf-8'))['tunes']}
found = json.load(open(FOUND, encoding='utf-8'))
bundle, report = {}, []


def candidates(t, cands, bpb):
    """every single-line, non-bass track of every matching file: (file, track name, notes, mono share, tempo)"""
    out = []
    for c in cands:
        if not title_ok(c['path'], t['title']) or not jazz_source(c['path'], t.get('composer')):
            continue
        try:
            song = guitarpro.parse(c['path'])
        except Exception as e:
            report.append(f'{t["id"]}: cannot read {os.path.basename(c["path"])}: {type(e).__name__}')
            continue
        for tr in song.tracks:
            if tr.isPercussionTrack or not tr.measures or NOT_MELODY.search(tr.name or ''):
                continue
            ts = tr.measures[0].header.timeSignature
            if ts.numerator * 4 // ts.denominator.value != bpb:
                continue
            notes, mono = track_notes(song, tr)
            if len(notes) < 20 or mono < 0.8:
                continue
            if sorted(n[0] for n in notes)[len(notes) // 2] < 57:   # bass range: fits the chords well but is not the tune
                continue
            out.append((os.path.basename(c['path']), tr.name, notes, mono, song.tempo, len(tr.measures)))
    return out


def choose(cs, grid, bpb, tps, need):
    """the best candidate that looks like a head: in time with the chart, starting at once, not a busy arrangement"""
    best = None
    for fname, tname, notes, mono, tempo, nbars in cs:
        wsc, tp, o, sc = fit(notes, grid, bpb, nbars, tps)
        head = [n for n in notes if o * bpb <= n[1] < o * bpb + len(grid)]
        pre = [n for n in notes if (o - 1) * bpb <= n[1] < o * bpb]
        if pre and pre[0][1] > (o - 1) * bpb + 0.4:   # a pickup bar (it starts with a rest)
            head = pre + head
        if not head:
            continue
        dens = len(head) / len(grid)
        short = sum(1 for n in head if n[2] < 0.49) / len(head)
        late = head[0][1] - o * bpb >= 2 * bpb
        if sc < need or not 0.3 <= dens <= 2.2 or short > 0.45 or late:
            continue
        score = wsc - max(0, dens - 1.2) * 0.15 + (0.06 if MELODY.search(tname or '') else 0)
        if not best or score > best['score']:
            best = {'score': round(score, 3), 'fit': round(sc, 3), 'dens': round(dens, 2), 'mono': round(mono, 2), 'transpose': tp, 'bar0': o,
                    'file': fname, 'track': tname, 'tempo': tempo, 'notes': head}
    return best


# checked against the known heads: the best track in these files is an accompaniment or arrangement, not the melody
REJECT = {'autumn-leaves', 'caravan', 'fly-me-to-the-moon', 'waltz-for-debby', 'just-friends', 'manha-de-carnaval-black-orpheus',
          'in-a-sentimental-mood'}

for tid, cands in found.items():
    t = tunes[tid]
    if tid in REJECT:
        report.append(f'--  {tid}: left out (checked: not the head)')
        continue
    grid, bpb = chart_grid(t), t['beatsPerBar']
    cs = candidates(t, cands, bpb)
    # in the chart's key first; a file in another key only when it fits clearly better than chance
    best = choose(cs, grid, bpb, (0,), 0.75) or choose(cs, grid, bpb, range(12), 0.88)
    if not best:
        report.append(f'--  {tid}: no head found in {len(cs)} track(s)')
        continue
    report.append(f"OK  {tid}: fit {best['fit']} dens {best['dens']} t{best['transpose']} bar0 {best['bar0']} · {best['file']} [{best['track']}]")
    o, tp = best['bar0'], best['transpose']
    shift = tp if tp <= 6 else tp - 12   # move to the chart's key by the smallest step
    mel = [[p + shift, round(s - o * bpb, 3), d] for p, s, d, string, fret in best['notes']]
    bundle[tid] = {'source': 'Guitar Pro: ' + best['file'], 'track': best['track'], 'tempo': best['tempo'], 'fit': best['fit'], 'notes': mel}
json.dump({'format': 1, 'kind': 'jazzbug-private', 'note': 'Personal material. Do not share.', 'melodies': bundle},
          open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('\n'.join(sorted(report)))
print(len(bundle), 'melodies kept of', len(found), 'tunes with GP files;', os.path.getsize(OUT) // 1024, 'KB')
