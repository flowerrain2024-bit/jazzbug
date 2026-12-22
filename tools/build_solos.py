"""Build data/solos.json: the complete Weimar Jazz Database solos on the 100 tunes, for the tune page's
Master solos tab (tab + chords + choruses, played with the trio).

Usage: python -I tools/build_solos.py <wjazzd.db> <data/tunes.json> <out solos.json>

Per solo: notes on a beat timeline (beat 0 = first beat of the first chorus; pickups are negative),
the recorded chord changes, chorus starts, and a guitar fingering: one hand position per phrase where the
notes allow it. Phrases that go above fret 17 are moved an octave as a whole; those notes carry an octave mark.
"""
import sqlite3, sys, os, json, re, collections, bisect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
DB, TUNES, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
con = sqlite3.connect(DB)

OPEN = [64, 59, 55, 50, 45, 40]
LOW, TOP, HIGH = 40, 81, 84      # low E, fret 17 (highest a phrase may go), fret 20 (only for phrases that fit in no octave)


def norm(s):
    s = re.sub(r'\(.*?\)', '', s.lower())
    s = re.sub(r'^the |, the$', '', s.strip())
    return re.sub(r'[^a-z0-9]', '', s)


def bpb_of(sig):
    try:
        n, d = (sig or '4/4').split('/')
        return int(n) if d == '4' else max(1, int(n) * 4 // int(d))
    except Exception:
        return 4


def disp(sym):
    m = re.match(r'^([A-G][b#]?)(.*?)(/[A-G][b#]?)?$', sym)
    if not m:
        return sym
    r, q = m.group(1), m.group(2)
    if q.startswith('j'):
        q = 'maj' + (q[1:] or '7')
    if q.startswith('-'):
        q = 'm' + q[1:]
    if q.startswith('o'):
        q = 'dim' + q[1:]
    if q.startswith('m7b5') or q.startswith('mb5'):
        q = 'm7b5'
    return r + q


# At most six solos per tune. Only Body and Soul has more in the database; these are the ones kept.
KEEP = {'body-and-soul': {96, 279, 367, 140, 220, 398}}   # Hawkins, Young, Eldridge, Byas, Coltrane (master take), Getz

PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def root_pc(sym):
    return (PC[sym[0]] + (1 if sym[1:2] == '#' else -1 if sym[1:2] == 'b' else 0)) % 12


def near_root(pos, pc):
    """How close a hand position sits to a root on the low strings (as in js/data.js)."""
    best = 2
    for s, extra in ((5, 0), (4, 0), (3, .3)):
        for k, c in ((0, 0), (1, 0), (3, .4), (4, .5), (2, .6)):
            if (OPEN[s] + pos + k) % 12 == pc:
                best = min(best, c + extra)
    return best


def finger(notes, starts, chords):
    """Fingering in 5-fret boxes: a phrase stays in one position, the hand moves between phrases.

    notes: [pitch, beat, length]; starts: indexes where a phrase begins. Inside a phrase the hand moves only when
    the notes do not fit, preferably after a long note or at a chord change. Returns [(string 1-6, fret, position)].
    """
    onsets = [c[1] for c in chords]
    prev, hist = None, []
    pc = None
    for i, (m, beat, _) in enumerate(notes):
        ci = max(0, bisect.bisect_right(onsets, beat + 1e-6) - 1)
        free = i in starts
        if free or pc is None:
            pc = root_pc(chords[ci][0]) if chords else 0
        if i:
            ioi = beat - notes[i - 1][1]
            new_chord = bool(chords) and onsets[ci] > notes[i - 1][1] + 1e-6
            step, per = (1.0, .25) if free else (30 - (8 if ioi >= .99 else 0) - (4 if new_chord else 0), 2)
        cur = {}
        for p in range(1, 17):
            for s in range(6):
                f = m - OPEN[s]
                if not (p <= f <= p + 4 or (f == 0 and p == 1)):
                    continue
                own = (.15 if f == p + 4 else 0) + (2 if f == 0 else 0) + max(0, p - 9) * .05
                if free or i == 0:
                    own += .5 * near_root(p, pc)
                if prev is None:
                    cur[p, s] = (own, None)
                    continue
                best, arg = 1e18, None
                for (q, r), (c, _b) in prev.items():
                    c += abs(s - r) * .05 + (step + abs(p - q) * per if p != q else 0)
                    if c < best:
                        best, arg = c, (q, r)
                cur[p, s] = (best + own, arg)
        hist.append(cur)
        prev = cur
    k = min(prev, key=lambda x: prev[x][0])
    out = []
    for i in range(len(notes) - 1, -1, -1):
        out.append((k[1] + 1, notes[i][0] - OPEN[k[1]], k[0]))
        k = hist[i][k][1]
    return out[::-1]


def shifts(notes, idx):
    """Octave move for a phrase, as a list of (indexes, semitones). Whole phrases move; one that fits in no octave
    stays where it was played, and is cut at its longest gap only if it leaves the fretboard."""
    ps = [notes[i][0] for i in idx]
    lo, hi = min(ps), max(ps)
    for sh in (0, -12, 12, -24, 24):
        if lo + sh >= LOW and hi + sh <= TOP:
            return [(idx, sh)]
    for sh in (0, -12, 12, -24, 24):
        if lo + sh >= LOW and hi + sh <= HIGH:
            return [(idx, sh)]
    k = max(range(1, len(idx)), key=lambda j: notes[idx[j]][1] - notes[idx[j - 1]][1])
    return shifts(notes, idx[:k]) + shifts(notes, idx[k:])


tunes = json.load(open(TUNES, encoding='utf-8'))['tunes']
by_title = collections.defaultdict(list)
for melid, perf, title, ins, tempo, feel, key, sig, recid, trackid in con.execute(
        "select melid, performer, title, instrument, avgtempo, rhythmfeel, key, signature, recordid, trackid from solo_info"):
    by_title[norm(title)].append(dict(melid=melid, performer=perf, title=title, instrument=ins, tempo=tempo or 0,
                                      feel=feel, key=key, sig=sig, trackid=trackid))
years = {}
for trackid, date in con.execute("select trackid, recordingdate from track_info"):
    m = re.search(r'(19|20)\d\d', date or '')
    years[trackid] = int(m.group(0)) if m else None

out, total_notes, phrases, moves = {}, 0, 0, 0
for t in tunes:
    if not t.get('wjdSolos'):
        continue
    found = by_title.get(norm(t['title']), [])
    solos = []
    for s in found:
        melid, bpb = s['melid'], bpb_of(s['sig'])
        if t['id'] in KEEP and melid not in KEEP[t['id']]:
            continue
        beats = list(con.execute("select bar, beat, chord, chorus_id from beats where melid = ? order by beatid", (melid,)))
        first = [b for b in beats if b[3] and b[3] > 0]
        if not first:
            continue
        p0 = first[0][0] * bpb + first[0][1] - 1
        # chords: runs of the same symbol on the beat grid
        chords, cur = [], None
        for bar, beat, chord, cid in beats:
            pos = bar * bpb + beat - 1 - p0
            if chord:
                cur = None if chord.startswith('NC') else disp(chord)
            if cur is None:
                continue
            if chords and chords[-1][0] == cur and chords[-1][1] + chords[-1][2] == pos and not chord:
                chords[-1][2] += 1
            elif chords and chords[-1][0] == cur and chords[-1][1] + chords[-1][2] == pos and chord and chord != cur:
                chords[-1][2] += 1
            else:
                chords.append([cur, pos, 1])
        chorus = []
        last = None
        for bar, beat, chord, cid in beats:
            if cid and cid > 0 and cid != last:
                chorus.append(bar * bpb + beat - 1 - p0); last = cid
        end = beats[-1][0] * bpb + beats[-1][1] - p0
        form = (chorus[1] - chorus[0]) // bpb if len(chorus) > 1 else (end - chorus[0]) // bpb
        notes = [[int(round(p)), bar * bpb + (beat - 1) + (tatum - 1) / max(div, 1) - p0, (dur / bd) if bd else 0.5]
                 for p, bar, beat, tatum, div, dur, bd in con.execute(
                     "select pitch, bar, beat, tatum, division, duration, beatdur from melody where melid = ? order by eventid", (melid,))]
        # phrases as marked by the transcribers; octave moves and hand positions follow them
        starts = sorted({a for a, _ in con.execute("select start, end from sections where melid = ? and type = 'PHRASE'", (melid,)) if 0 < a < len(notes)} | {0})
        starts = sorted(set(starts) | {i for i in range(1, len(notes)) if notes[i][1] - notes[i - 1][1] - notes[i - 1][2] >= 2})
        moved = {}
        for a, b in zip(starts, starts[1:] + [len(notes)]):
            for idx, sh in shifts(notes, list(range(a, b))):
                moved.update((i, sh) for i in idx)
        line = [[n[0] + moved[i], n[1], n[2]] for i, n in enumerate(notes)]
        rows = []
        fs = finger(line, set(starts), chords)
        phrases += len(starts); moves += sum(1 for i in range(1, len(fs)) if fs[i][2] != fs[i - 1][2] and i not in starts)
        for i, (n, (st, fr, _)) in enumerate(zip(line, fs)):
            rows.append([n[0], round(n[1], 3), round(min(n[2], 8), 2), st, fr] + ([moved[i] // 12] if moved[i] else []))
        total_notes += len(rows)
        assert len(rows) == len(notes)
        solos.append({
            'id': 'wjd:%d' % melid, 'performer': s['performer'], 'instrument': s['instrument'], 'year': years.get(s['trackid']),
            'tempo': round(s['tempo']), 'feel': s['feel'], 'key': s['key'], 'bpb': bpb, 'formBars': form,
            'choruses': chorus, 'end': end, 'chords': chords, 'notes': rows})
    if solos:
        solos.sort(key=lambda x: (x['instrument'] != 'g', x['performer']))
        out[t['id']] = solos

json.dump({'format': 1, 'source': 'Weimar Jazz Database 2.1, Jazzomat Research Project (ODbL 1.0)', 'tunes': out},
          open(OUT, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
print(len(out), 'tunes,', sum(len(v) for v in out.values()), 'solos,', total_notes, 'notes,', os.path.getsize(OUT) // 1024, 'KB')
print(phrases, 'phrases,', moves, 'position moves inside a phrase')
missing = [t['title'] for t in tunes if t.get('wjdSolos') and t['id'] not in out]
print('tunes with WJD names but no match:', missing)
