"""Build data/solos.json: the complete Weimar Jazz Database solos on the 100 tunes, for the tune page's
Master solos tab (tab + chords + choruses, played with the trio).

Usage: python -I tools/build_solos.py <wjazzd.db> <data/tunes.json> <out solos.json>

Per solo: notes on a beat timeline (beat 0 = first beat of the first chorus; pickups are negative),
the recorded chord changes, chorus starts, and a guitar fingering. Horn lines that leave the guitar's
range are moved an octave per phrase; those notes carry an octave mark.
"""
import sqlite3, sys, os, json, re, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
DB, TUNES, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
con = sqlite3.connect(DB)

OPEN = [64, 59, 55, 50, 45, 40]
LOW, HIGH = 40, 84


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


def finger(ps):
    cands = []
    for p in ps:
        c = [(s + 1, p - OPEN[s]) for s in range(6) if 0 <= p - OPEN[s] <= 20]
        cands.append(c or [(1, max(0, p - 64))])

    def own(f):
        return (0.25 if f == 0 else 0) + max(0, f - 12) * 0.35
    cost = [own(f) for _, f in cands[0]]
    back = []
    for i in range(1, len(ps)):
        nc, nb = [], []
        for s2, f2 in cands[i]:
            best, bj = 1e9, 0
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
    return [cands[i][k] for i, k in enumerate(path)]


def shift_for(ps):
    lo, hi = min(ps), max(ps)
    s = 0
    while lo + s < LOW:
        s += 12
    while hi + s > HIGH and lo + s - 12 >= LOW:
        s -= 12
    return s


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

out, total_notes = {}, 0
for t in tunes:
    if not t.get('wjdSolos'):
        continue
    found = by_title.get(norm(t['title']), [])
    solos = []
    for s in found:
        melid, bpb = s['melid'], bpb_of(s['sig'])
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
        # octave moves and fingering per phrase
        ph = [(a, b) for a, b in con.execute("select start, end from sections where melid = ? and type = 'PHRASE' order by start", (melid,))]
        if not ph:
            ph = [(0, len(notes) - 1)]
        rows = []
        covered = set()
        for a, b in ph:
            idx = [i for i in range(a, b + 1) if i < len(notes) and i not in covered]
            if not idx:
                continue
            covered.update(idx)
            ps = [notes[i][0] for i in idx]
            sh = shift_for(ps)
            fs = finger([p + sh for p in ps])
            for i, (st, fr) in zip(idx, fs):
                n = notes[i]
                rows.append([n[0] + sh, round(n[1], 3), round(min(n[2], 4), 2), st, fr] + ([sh // 12] if sh else []))
        rows.sort(key=lambda r: r[1])
        total_notes += len(rows)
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
missing = [t['title'] for t in tunes if t.get('wjdSolos') and t['id'] not in out]
print('tunes with WJD names but no match:', missing)
