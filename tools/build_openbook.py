"""Build the PRIVATE melody bundle from openbook lead sheets (github.com/veltzer/book-openbook, LilyPond sources).

The tunes are copyrighted by their owners, so the result goes only into the private bundle (never committed, never online).

Usage: python -I tools/build_openbook.py <openbook src/openbook dir> <data/tunes.json> <out jazzbug-private.json> [corrections dir]

For each Jazzbug tune: find the openbook file by title, pick the best version (Real Book first), and read its melody and
chords exactly as written: pitch spelling, note values, dots, ties, rests, triplets, slurs, articulations, repeats and
endings, section letters, line breaks, Fine / D.C. / Coda. The app turns this into standard notation in any key.
The corrections dir (private too) holds files named <tune id>.ly.tera, which are used instead of openbook's; a line
"checked against <book>:" in the notes of a file is shown in the app.
Every bar is checked against the time signature; a tune with a bad bar is reported and left out.
"""
import os, re, sys, json
from fractions import Fraction as F
sys.stdout.reconfigure(encoding='utf-8')
SRC, TUNES, OUT = sys.argv[1:4]
FIXED = sys.argv[4] if len(sys.argv) > 4 else None
SRC = '\\\\?\\' + os.path.abspath(SRC)   # long Windows paths

PREFER = ['Real', 'Fake', 'Aebersold', 'Laurent', 'Wikifonia']
STEP = {'c': 0, 'd': 1, 'e': 2, 'f': 3, 'g': 4, 'a': 5, 'b': 6}
SEMI = [0, 2, 4, 5, 7, 9, 11]
ACC = {'': 0, 'is': 1, 'es': -1, 's': -1, 'isis': 2, 'eses': -2, 'ses': -2}
ALIAS = {'on-green-dolphin-street': 'Green Dolphin Street', 'manha-de-carnaval-black-orpheus': 'Black Orpheus', 'corcovado': 'Quiet Nights Of Quiet Stars',
         'over-the-rainbow-somewhere': 'Somewhere Over The Rainbow', 'desafinado-original': 'Desafinado',
         'milestones-old': 'Milestones', 'girl-from-ipanema-the': 'The Girl From Ipanema'}


# checked by hand: same title, different tune
DIFFERENT = {'milestones-old': 'the 1958 modal Milestones, not the 1947 bebop tune',
             'joy-spring': 'only a 12/8 Wikifonia import with a wrong key signature'}


class Bad(Exception):
    pass


# ---------------------------------------------------------------- tokens
TOK = re.compile(r'''
  (?P<cmt>%\{.*?%\}|%[^\n]*)
 |(?P<str>"(?:[^"\\]|\\.)*")
 |(?P<cmd>\\[A-Za-z][A-Za-z-]*|\\[()<>!])
 |(?P<dopen><<)|(?P<dclose>>>)
 |(?P<open>\{)|(?P<close>\})
 |(?P<chopen><)|(?P<chclose>>)
 |(?P<note>(?<![A-Za-z#])[a-g](?:isis|eses|ses|is|es|s)?[',]*[!?]?(?![A-Za-z]))
 |(?P<rest>(?<![A-Za-z#])[rRs](?![A-Za-z]))
 |(?P<word>[A-Za-z][A-Za-z.]+)
 |(?P<frac>\d+/\d+)
 |(?P<dur>(?:128|64|32|16|8|4|2|1)\.*(?:\*\d+(?:/\d+)?)*)
 |(?P<num>\d+)
 |(?P<art>[-^_][.>^_!+-](?![\d]))
 |(?P<dir>[-^_](?=["\\]))
 |(?P<tie>~)
 |(?P<bar>\|)
 |(?P<colon>:[A-Za-z0-9.+\-^]*)
 |(?P<slash>/\+?)
 |(?P<other>\S)
''', re.X | re.S)


class Toks:
    def __init__(self, text):
        self.t = [(m.lastgroup, m.group()) for m in TOK.finditer(text) if m.lastgroup != 'cmt']
        self.i = 0

    def peek(self, k=0):
        j = self.i + k
        return self.t[j] if j < len(self.t) else (None, None)

    def next(self):
        x = self.peek(); self.i += 1; return x

    def block_text(self):
        """consume a { ... } block (already at '{') and return its inner tokens as text"""
        k, v = self.next()
        if k != 'open':
            return v or ''
        depth, out = 1, []
        while True:
            k, v = self.next()
            if k is None:
                return ' '.join(out)
            if k == 'open':
                depth += 1
            elif k == 'close':
                depth -= 1
                if depth == 0:
                    return ' '.join(out)
            out.append(v)


def dur_of(s):
    m = re.match(r'(\d+)(\.*)((?:\*\d+(?:/\d+)?)*)', s)
    base = F(4, int(m.group(1)))
    d, add = base, base
    for _ in m.group(2):
        add /= 2; d += add
    mult = F(1)
    for a, b in re.findall(r'\*(\d+)(?:/(\d+))?', m.group(3)):
        mult *= F(int(a), int(b or 1))
    return d * mult, base, len(m.group(2)), mult


def markup_text(s):
    s = re.sub(r'\\musicglyph\s*#?"scripts\.coda"', ' 𝄌 ', s)
    s = re.sub(r'\\musicglyph\s*#?"scripts\.segno"', ' 𝄋 ', s)
    s = re.sub(r'\\[A-Za-z-]+(\s*#[-\d.]+)?', ' ', s)
    s = re.sub(r'[{}"]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


# ---------------------------------------------------------------- voice
class Voice:
    def __init__(self, text):
        self.T = Toks(text)
        self.items = []            # written order
        self.pos = F(0)            # written beats from the start (pickup included)
        self.prev = (0, 4)         # relative-mode reference: diatonic step, octave (c' = C4)
        self.absolute = False
        self.dur = (F(1), F(1), 0, F(1))
        self.scale = F(1)
        self.key = None
        self.time = None
        self.partial = F(0)
        self.slash = False
        self.xnote = False
        self.bar_checks = []       # written positions of '|'
        self.texts = []            # (pos, text) for D.C. / Fine / Coda

    # pitch
    def pitch(self, tok, ref=None):
        m = re.match(r"([a-g])((?:isis|eses|ses|is|es|s)?)([',]*)", tok)
        n, acc, marks = m.groups()
        step, a = STEP[n], ACC[acc]
        if self.absolute:
            o = 3 + marks.count("'") - marks.count(',')
        else:
            ps, po = ref or self.prev
            best = None
            for o in (po - 1, po, po + 1):
                dist = (o * 7 + step) - (po * 7 + ps)
                if abs(dist) <= 3 and (best is None or abs(dist) < abs(best[1])):
                    best = (o, dist)
            o = best[0] + marks.count("'") - marks.count(',')
        return {'l': step, 'a': a, 'o': o, 'm': 12 * (o + 1) + SEMI[step] + a}

    def add(self, it):
        self.items.append(it)
        return it

    def run(self):
        self.seq(top=True)
        return self

    def seq(self, top=False):
        """read until the closing brace; returns playback segments [[a, b], ...] in written beats"""
        segs = []
        start = self.pos

        def flush():
            nonlocal start
            if self.pos > start:
                segs.append([start, self.pos])
            start = self.pos
        while True:
            k, v = self.T.peek()
            if k is None:
                flush(); return segs
            if k == 'close':
                self.T.next(); flush(); return segs
            if k == 'open':
                self.T.next(); flush(); segs += self.seq(); start = self.pos; continue
            if k == 'cmd' and v == '\\repeat':
                flush(); segs += self.repeat(); start = self.pos; continue
            if k == 'cmd' and v == '\\absolute':              # keep the repeats inside it
                self.T.next(); flush(); self.absolute = True
                if self.T.peek()[0] == 'open':
                    self.T.next(); segs += self.seq()
                self.absolute = False; start = self.pos; continue
            self.T.next()
            if k == 'note':
                self.note([self.pitch(v)], v)
            elif k == 'chopen':
                ps, first, ref = [], None, self.prev
                while True:
                    k2, v2 = self.T.next()
                    if k2 in (None, 'chclose'):
                        break
                    if k2 == 'note':
                        p = self.pitch(v2, ref)
                        ref = (p['l'], p['o'])
                        if first is None:
                            first = ref
                        ps.append(p)
                if ps:
                    self.note(ps, None, first)
            elif k == 'rest':
                self.rest(v)
            elif k == 'bar':
                self.bar_checks.append(self.pos)
            elif k == 'cmd':
                self.command(v)
            elif k in ('dopen', 'dclose', 'other', 'tie', 'art', 'num', 'frac', 'str', 'dur', 'colon', 'slash', 'chclose', 'dir'):
                pass

    def read_dur(self):
        k, v = self.T.peek()
        if k == 'dur':
            self.T.next(); self.dur = dur_of(v)
        elif k == 'num' and v in ('1', '2', '4', '8', '16', '32', '64'):
            self.T.next(); self.dur = dur_of(v)
        return self.dur

    def post(self, it):
        """ties, slurs, articulations and text after a note or rest"""
        while True:
            k, v = self.T.peek()
            if k == 'tie':
                self.T.next(); it['tie'] = 1
            elif k == 'other' and v == '(':
                self.T.next(); it['sl'] = it.get('sl', 0) + 1
            elif k == 'other' and v == ')':
                self.T.next(); it['sle'] = 1
            elif k == 'other' and v in '[]':
                self.T.next()
            elif k == 'art':
                self.T.next()
                d = {'.': 'staccato', '>': 'accent', '^': 'marcato', '-': 'tenuto', '_': 'tenuto', '!': 'staccatissimo'}.get(v[1])
                if d:
                    it.setdefault('dec', []).append(d)
            elif k == 'dir':
                self.T.next()
                k2, v2 = self.T.peek()
                if k2 == 'str':
                    self.T.next(); txt = v2.strip('"')
                elif k2 == 'cmd' and v2 == '\\markup':
                    self.T.next(); txt = markup_text(self.T.block_text())
                elif k2 == 'cmd':
                    self.T.next(); txt = ''
                    if v2 == '\\fermata':
                        it.setdefault('dec', []).append('fermata')
                else:
                    txt = ''
                if txt:
                    it.setdefault('txt', []).append(txt)
                    self.texts.append((self.pos - self.dur_written(it), txt))
            elif k == 'cmd' and v in ('\\fermata', '\\laissezVibrer', '\\repeatTie', '\\glissando', '\\breathe', '\\staccato', '\\accent'):
                self.T.next()
                if v == '\\fermata':
                    it.setdefault('dec', []).append('fermata')
                elif v in ('\\staccato', '\\accent'):
                    it.setdefault('dec', []).append(v[1:])
            elif k == 'colon':     # tremolo like :32
                self.T.next()
            else:
                return

    def dur_written(self, it):
        return F(it['d'][0], it['d'][1]) * F(it.get('sc', [1, 1])[0], it.get('sc', [1, 1])[1])

    def note(self, ps, tok, ref=None):
        d, base, dots, mult = self.read_dur()
        top = max(ps, key=lambda p: p['m'])
        self.prev = ref or (ps[0]['l'], ps[0]['o'])
        notated = d
        it = {'k': 'n', 'l': top['l'], 'a': top['a'], 'o': top['o'], 'm': top['m'], 'd': [notated.numerator, notated.denominator], 'p': self.pos}
        if self.scale != 1:
            it['sc'] = [self.scale.numerator, self.scale.denominator]
        if self.grace:
            it['gr'] = 1
        if self.slash:
            it['sh'] = 'slash'
        elif self.xnote:
            it['sh'] = 'x'
        self.add(it)
        if not self.grace:
            self.pos += notated * self.scale
        self.post(it)

    grace = False

    def rest(self, tok):
        d, base, dots, mult = self.read_dur()
        it = {'k': 'r', 'd': [d.numerator, d.denominator], 'p': self.pos}
        if tok == 's':
            it['inv'] = 1
        if tok == 'R':
            it['mm'] = 1
        if self.scale != 1:
            it['sc'] = [self.scale.numerator, self.scale.denominator]
        self.add(it)
        self.pos += d * self.scale
        self.post(it)

    def command(self, c):
        T = self.T
        if c in ('\\tuplet', '\\times'):
            k, v = T.next()
            a, b = map(int, v.split('/'))
            f = F(a, b) if c == '\\times' else F(b, a)
            if T.peek()[0] in ('dur', 'num'):
                T.next()
            old = self.scale
            self.scale = old * f
            n = (b if c == '\\times' else a)
            self.add({'k': 'tup', 'n': n, 'q': (a if c == '\\times' else b), 'p': self.pos})
            if T.peek()[0] == 'open':
                T.next(); self.seq()
            self.add({'k': 'tupe'})
            self.scale = old
        elif c in ('\\grace', '\\acciaccatura', '\\appoggiatura', '\\slashedGrace'):
            self.grace = True
            if T.peek()[0] == 'open':
                T.next(); self.seq()
            else:
                k, v = T.next()
                if k == 'note':
                    self.note([self.pitch(v)], v)
            self.grace = False
        elif c == '\\afterGrace':
            pass
        elif c == '\\partial':
            k, v = T.next(); self.partial = dur_of(v)[0]
        elif c == '\\time':
            k, v = T.next(); n, d = map(int, v.split('/'))
            if self.time is None:
                self.time = (n, d)
            else:
                self.add({'k': 'time', 'n': n, 'dd': d, 'p': self.pos})
        elif c == '\\key':
            k, v = T.next(); k2, mode = T.next()
            p = self.pitch(v, (0, 4))
            key = {'l': p['l'], 'a': p['a'], 'mode': 'min' if mode == '\\minor' else 'maj'}
            if self.key is None:
                self.key = key
            elif key != self.key:
                self.add({'k': 'key', **key, 'p': self.pos})
        elif c == '\\clef':
            k, v = T.next()
            self.add({'k': 'clef', 'c': v.strip('"'), 'p': self.pos})
        elif c == '\\tempo':
            while T.peek()[0] in ('str', 'num', 'other', 'dur', 'frac'):
                if T.peek()[0] == 'other' and T.peek()[1] in '{}':
                    break
                T.next()
            if T.peek() == ('cmd', '\\markup'):
                T.next(); T.block_text()
        elif c in ('\\mark', '\\textMark'):
            if T.peek() == ('cmd', '\\markup'):
                T.next(); txt = markup_text(T.block_text())
            elif T.peek()[0] == 'str':
                txt = T.next()[1].strip('"')
            else:
                T.next(); txt = ''
            if '𝄌' in txt:
                self.add({'k': 'coda', 'p': self.pos}); self.texts.append((self.pos, 'CODA'))
            elif '𝄋' in txt:
                self.add({'k': 'segno', 'p': self.pos})
            elif txt:
                self.add({'k': 'part', 's': txt, 'p': self.pos})
        elif c == '\\markup':
            T.block_text()
        elif c == '\\relative':
            if T.peek()[0] == 'note':
                k, v = T.next(); p = self.pitch(v, (0, 4)) if False else None
                m = re.match(r"([a-g])[a-z]*([',]*)", v)
                self.prev = (STEP[m.group(1)], 3 + m.group(2).count("'") - m.group(2).count(','))
        elif c == '\\xNote':
            if T.peek()[0] == 'open':
                self.xnote = True; T.next(); self.seq(); self.xnote = False
            else:
                self.xnote = True
                k, v = T.next()
                if k == 'note':
                    self.note([self.pitch(v)], v)
                self.xnote = False
        elif c == '\\improvisationOn':
            self.slash = True
        elif c == '\\improvisationOff':
            self.slash = False
        elif c == '\\override':
            rest = []
            while T.peek()[0] not in (None, 'note', 'rest', 'cmd', 'open', 'close', 'bar'):
                rest.append(T.next()[1])
            if 'slash' in ''.join(rest):
                self.slash = True
        elif c == '\\revert':
            while T.peek()[0] not in (None, 'note', 'rest', 'cmd', 'open', 'close', 'bar'):
                T.next()
            self.slash = False
        elif c == '\\set':
            line = []
            while T.peek()[0] not in (None, 'note', 'rest', 'cmd', 'close', 'bar'):
                line.append(T.next()[1])
                if T.peek()[0] == 'open':
                    break
            s = ' '.join(line)
            if 'repeatCommands' in s:
                for lab in re.findall(r'volta\s*"([^"]*)"', s):
                    self.add({'k': 'vs', 's': lab, 'p': self.pos})
                if 'end-repeat' in s:
                    self.add({'k': 're', 'p': self.pos})
                if 'start-repeat' in s:
                    self.add({'k': 'rs', 'p': self.pos})
                if '(volta #f)' in s.replace(' ', '').replace('(volta#f)', '(volta #f)') or 'volta #f' in s:
                    self.add({'k': 've', 'p': self.pos})
        elif c in ('\\endBar', '\\bar'):
            if c == '\\bar' and T.peek()[0] == 'str':
                b = T.next()[1].strip('"')
                self.add({'k': 'bar', 's': b, 'p': self.pos})
            else:
                self.add({'k': 'end', 'p': self.pos})
        elif c in ('\\once', '\\omit', '\\hide', '\\undo'):
            while T.peek()[0] not in (None, 'note', 'rest', 'cmd', 'open', 'close', 'bar', 'chopen'):
                T.next()
        # \parenthesize, \startPart, \myEndLine, \musicglyph ... : nothing to draw or play

    def repeat(self):
        T = self.T
        T.next()                       # \repeat
        k, kind = T.next()
        n = 2
        if T.peek()[0] in ('num', 'dur') and T.peek()[1].isdigit():
            n = int(T.next()[1])
        if kind == 'unfold':
            out = []
            mark = len(self.items)
            if T.peek()[0] == 'open':
                T.next()
            s0 = self.pos
            segs = self.seq()
            body = self.items[mark:]
            blen = self.pos - s0
            for r in range(1, n):
                for it in body:
                    c = dict(it)
                    if 'p' in c:
                        c['p'] = c['p'] + blen * r
                    self.items.append(c)
            out = [[a + blen * r, b + blen * r] for r in range(n) for a, b in segs]
            self.pos = s0 + blen * n
            return out
        # volta (and percent, drawn the same way)
        self.add({'k': 'rs', 'p': self.pos})
        if T.peek()[0] == 'open':
            T.next()
        body = self.seq()
        alts = []
        if T.peek() == ('cmd', '\\alternative'):
            T.next()
            if T.peek()[0] == 'open':
                T.next()
            while True:
                k, v = T.peek()
                if k in (None, 'close'):
                    T.next(); break
                if k == 'open':
                    T.next()
                    i = len(alts)
                    alts.append(None)
                    lab_start = len(self.items)
                    self.add({'k': 'vs', 's': '', 'p': self.pos})
                    seg = self.seq()
                    alts[i] = seg
                    if i == 0 or True:
                        pass
                else:
                    T.next()
            # labels and repeat ends: every alternative but the last ends with :|
            vs = [it for it in self.items if it['k'] == 'vs' and it['s'] == '']
            vs = vs[-len(alts):]
            extra = max(0, n - len(alts))
            for i, it in enumerate(vs):
                if i == 0 and extra:
                    it['s'] = ', '.join(str(x) for x in range(1, 2 + extra)) + '.'
                else:
                    it['s'] = f'{i + 1 + extra}.'
            # insert a repeat end before each next volta start, and a volta end after the last
            out_items = []
            seen = 0
            for it in self.items:
                if it is vs[0]:
                    seen = 1
                elif seen and it['k'] == 'vs' and it in vs:
                    out_items.append({'k': 're', 'p': it['p']})
                out_items.append(it)
            self.items = out_items
            self.add({'k': 've', 'p': self.pos})
            plays = max(n, len(alts))
            out = []
            for r in range(plays):
                out += body
                out += alts[min(r if r < len(alts) else len(alts) - 1, len(alts) - 1)] if r >= extra else alts[0]
            return out
        self.add({'k': 're', 'p': self.pos})
        return body * n


# ---------------------------------------------------------------- chords
NAMES = {
    '': '', 'maj': 'maj7', 'maj7': 'maj7', 'm': 'm', 'm7': 'm7', '7': '7', '6': '6', 'm6': 'm6', '9': '9', 'm9': 'm9',
    'maj9': 'maj9', 'maj7.9': 'maj9', '13': '13', '11': '11', 'm11': 'm11', 'm7.5-': 'm7b5', 'dim': 'o', 'dim7': 'o7',
    '7.9-': '7b9', '9-': '7b9', '7.9+': '7#9', '7.5+': '7#5', 'aug7': '7#5', '5+': '+', 'aug': '+', '7.5-': '7b5',
    '7sus4': '7sus', 'sus4': 'sus', '9sus4': '9sus', '9-sus4': '7b9sus', 'm7+': 'mmaj7', 'm7.9': 'm9', '7.9': '9',
    '7.5-.9-': '7b5b9', '7.5-.9+': '7b5#9', '7.5+.9-': '7#5b9', '7.5+.9+': '7#5#9', '6.9': '69', '9.11+': '9#11',
    '7.11+': '7#11', '9.5+': '9#5', '9.5-': '9b5', 'm7.9-': 'm7b9', '13.11': '13sus', '7.13-': '7b13', 'm7.11': 'm11',
    '13.9-': '13b9', 'maj7.11+': 'maj7#11', 'maj7.5+': 'maj7#5', 'm9.11': 'm11', '7.9-.13-': '7b9b13'}
LETTER = 'CDEFGAB'


def chord_name(root, qual):
    m = re.match(r"([a-g])((?:isis|eses|ses|is|es|s)?)", root)
    r = LETTER[STEP[m.group(1)]] + {0: '', 1: '#', -1: 'b', 2: '##', -2: 'bb'}[ACC[m.group(2)]]
    q = qual or ''
    if q not in NAMES:
        raise Bad('chord quality ' + q)
    return r + NAMES[q]


def chords(text, bpb_written):
    """written-order chords: [[pos, symbol, paren], ...], section letters [[pos, 'A']], line ends [pos]"""
    T = Toks(text)
    out, parts, breaks = [], [], []
    st = {'pos': F(0), 'dur': F(4), 'paren': False}

    def seq():
        while True:
            k, v = T.peek()
            if k in (None, 'close'):
                T.next(); return
            T.next()
            if k == 'open':
                seq()
            elif k == 'note' or k == 'rest':
                kk, vv = T.peek()
                if kk in ('dur', 'num'):
                    T.next(); st['dur'] = dur_of(vv)[0]
                q, bass = '', None
                if T.peek()[0] == 'colon':
                    q = T.next()[1][1:]
                if T.peek()[0] == 'slash':
                    T.next()
                    if T.peek()[0] == 'note':
                        bass = T.next()[1]
                if k == 'note':
                    sym = chord_name(v, q)
                    if bass:
                        sym += '/' + chord_name(bass, '')
                    out.append([st['pos'], sym, st['paren']])
                elif v == 'r':
                    out.append([st['pos'], 'NC', False])
                st['pos'] += st['dur']
            elif k == 'cmd':
                if v == '\\partial':
                    T.next()
                elif v == '\\myMark':
                    if T.peek()[0] == 'str':
                        parts.append([st['pos'], T.next()[1].strip('"')])
                elif v.startswith('\\myEndLine'):
                    breaks.append(st['pos'])
                elif v == '\\LPC' or v == '\\OPC':
                    st['paren'] = True
                elif v == '\\RPC':
                    st['paren'] = False
                elif v == '\\repeat':
                    T.next()
                    if T.peek()[0] in ('num', 'dur') and T.peek()[1].isdigit():
                        T.next()
                elif v in ('\\markup', '\\mark'):
                    if T.peek() == ('cmd', '\\markup'):
                        T.next()
                    if T.peek()[0] == 'open':
                        T.block_text()
                    elif T.peek()[0] == 'str':
                        T.next()
    seq()
    return out, parts, breaks


# ---------------------------------------------------------------- per tune
def blocks(text):
    return {m.group(1): m.group(2) for m in re.finditer(r'\{%\s*if part == "(\w+)"\s*%\}(.*?)\{%\s*endif\s*%\}', text, re.S)}


def attr(text, key):
    m = re.search(r'^\s*' + key + r'\s*=\s*"(.*?)"', text, re.M)
    return m.group(1) if m else None


def norm(s):
    s = re.sub(r'\(.*?\)', '', s.lower())
    s = re.sub(r',\s*the$', '', s.strip())
    s = re.sub(r'^(the|a) ', '', s.strip())
    return re.sub(r'[^a-z0-9]', '', s)


def check_bars(v, bar):
    """every bar check '|' must fall on a barline"""
    bad = [p for p in v.bar_checks if (p - v.partial) % bar != 0]
    total = v.pos - v.partial
    return bad, total % bar


def build(text):
    b = blocks(text)
    vers = [x for x in PREFER if 'Voice' + x in b] + sorted(n[5:] for n in b if n.startswith('Voice') and n[5:] not in PREFER)
    errors = []
    for ver in vers:
        try:
            v = Voice('{' + b['Voice' + ver] + '}').run()
            if not [i for i in v.items if i['k'] == 'n']:
                raise Bad('no notes')
            n, d = v.time or (4, 4)
            bar = F(n * 4, d)
            badc, tail = check_bars(v, bar)
            if badc:
                raise Bad(f'{len(badc)} bar check(s) off, first at beat {float(badc[0])}')
            ch, parts, breaks = chords(b.get('Chords' + ver, ''), bar)
            if ch and abs(ch[-1][0] - v.pos) > bar * 2 and ch[-1][0] < v.pos - bar * 2:
                pass
            return ver, v, ch, parts, breaks, bar
        except Bad as e:
            errors.append(f'{ver}: {e}')
        except Exception as e:
            errors.append(f'{ver}: {type(e).__name__} {e}')
    raise Bad('; '.join(errors) or 'no voice')


PCN = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def chart_key_pc(key):
    """'Gmin' / 'Ab' -> pitch class of the relative major"""
    m = re.match(r'([A-G])([b#]?)(min|m|-)?', key or 'C')
    pc = (PCN[m.group(1)] + (1 if m.group(2) == '#' else -1 if m.group(2) == 'b' else 0)) % 12
    return (pc + 3) % 12 if m.group(3) else pc


def ob_key_pc(k):
    pc = (SEMI[k['l']] + k['a']) % 12
    return (pc + 3) % 12 if k['mode'] == 'min' else pc


def chord_hist(seq):
    """duration-weighted share of each (root pitch class, quality) in a chord list [[pos, symbol], ...] with end"""
    from collections import Counter
    h = Counter()
    for (p, sym, *_), nxt in zip(seq, seq[1:] + [[seq[-1][0] + 4]]):
        m = re.match(r'([A-G])([b#]*)(.*)', sym)
        if not m:
            continue
        pc = (PCN[m.group(1)] + m.group(2).count('#') - m.group(2).count('b')) % 12
        q = re.sub(r'/.*', '', m.group(3))
        q = 'hd' if 'm7b5' in q else 'dim' if q.startswith('o') else 'min' if re.match(r'm(?!aj)', q) else 'maj' if re.match(r'(maj|6|69|$)', q) else 'dom'
        h[(pc, q)] += float(nxt[0] - p)
    tot = sum(h.values()) or 1
    return {k: v / tot for k, v in h.items()}


def root_pc(sym):
    m = re.match(r'([A-G])([b#]*)', sym or '')
    return None if not m else (PCN[m.group(1)] + m.group(2).count('#') - m.group(2).count('b')) % 12


def chorus_window(order, chords, shift, tune):
    """where one chorus of the chart sits in the played lead sheet: (start, scale, length) in written beats.
    The lead sheet's chords are matched to the chart's, beat by beat, for every start at a chord change and a
    scale of 1/2, 1 or 2 written beats per chart beat; this skips an intro and a second time through the head."""
    played, off = [], 0                                   # chords on the played timeline
    for a, b in order:
        before = [c for c in chords if c[0] <= a + 1e-6]
        if before and before[-1][0] < a - 1e-6:
            played.append((off, before[-1][1]))
        played += [(off + p - a, sym) for p, sym, *_ in chords if a - 1e-6 <= p < b - 1e-6]
        off += b - a
    total = off
    total = float(total)                                  # plain numbers: fractions are far too slow here
    played = [(float(t), root_pc(sym)) for t, sym in played if sym != 'NC']
    chart, pos = [], 0
    for bar in tune['bars']:
        for sym, beats in bar:
            chart.append((pos, beats, root_pc(sym)))
            pos += beats
    F = pos
    grid = [(x / 2, next(r for p, d, r in chart if p <= x / 2 < p + d)) for x in range(int(F * 2))]
    def at(t):
        r = None
        for p, pc in played:
            if p <= t + 1e-6:
                r = pc
            else:
                break
        return None if r is None else (r + shift) % 12
    best = None
    starts = sorted({t for t, _ in played if t < total - 4} | {0})
    for sc in (1, 2, 0.5):
        for o in starts:
            if o > 80:                                     # room for a 20-bar verse
                break
            hit = sum(1 for x, r in grid if o + x * sc < total and at(o + x * sc) == r)
            score = hit / len(grid)
            if best is None or score > best[0] + 0.02:
                best = (score, o, sc)
    score, o, sc = best
    return fnum(round(o, 6)), sc, fnum(round(min(F * sc, total - o), 6)), round(score, 2)


def best_shift(ob_chords, tune):
    """semitones that move openbook's chords onto the chart's chords (whatever the key signatures say)"""
    chart, pos = [], 0
    for bar in tune['bars']:
        for sym, beats in bar:
            chart.append([pos, sym]); pos += beats
    a, b = chord_hist([c for c in ob_chords if c[1] != 'NC']), chord_hist(chart)
    scores = []
    ra, rb = {}, {}
    for (pc, q), v in a.items():
        ra[pc] = ra.get(pc, 0) + v
    for (pc, q), v in b.items():
        rb[pc] = rb.get(pc, 0) + v
    for t in range(12):
        # roots count most (lead sheets often write B-flat where a chart has B-flat 7), chord types settle ties
        sc = 0.7 * sum(min(v, rb.get((pc + t) % 12, 0)) for pc, v in ra.items()) + \
            0.3 * sum(min(v, b.get(((pc + t) % 12, q), 0)) for (pc, q), v in a.items())
        scores.append((sc, -min(t, 12 - t), t))
    sc, _, t = max(scores)
    return (t - 12 if t > 6 else t), round(sc, 2)


SPELL_MAJ = {0: (0, 0), 7: (4, 0), 2: (1, 0), 9: (5, 0), 4: (2, 0), 11: (6, 0), 6: (3, 1), 1: (1, -1), 8: (5, -1), 3: (2, -1), 10: (6, -1), 5: (3, 0)}


def fix_key(key, ver, shift, tune):
    """keep the key signature of a book version (open key signatures are deliberate there); give other
    imports the chart's key when theirs does not match. Accidentals are worked out from the pitches,
    so the signature never changes a note."""
    key = key or {'l': 0, 'a': 0, 'mode': 'maj'}
    if ver in ('Real', 'Fake', 'Aebersold', 'Laurent'):
        return key
    if (ob_key_pc(key) + shift) % 12 == chart_key_pc(tune.get('key')):
        return key
    minor = bool(re.match(r'[A-G][b#]?(min|m|-)', tune.get('key') or ''))
    rel = (chart_key_pc(tune.get('key')) - shift) % 12         # relative major, before transposing
    pc = (rel - 3) % 12 if minor else rel
    l, a = SPELL_MAJ[pc] if not minor else {9: (5, 0), 4: (2, 0), 11: (6, 0), 6: (3, 1), 1: (0, 1), 8: (4, 1), 2: (1, 0), 7: (4, 0), 0: (0, 0), 5: (3, 0), 10: (6, -1), 3: (2, -1)}[pc]
    return {'l': l, 'a': a, 'mode': 'min' if minor else 'maj'}


def fnum(x):
    x = F(x)
    return x.numerator if x.denominator == 1 else round(float(x), 6)


def main():
    files = {}
    for f in os.listdir(SRC):
        if f.endswith('.ly.tera'):
            t = open(os.path.join(SRC, f), encoding='utf-8', errors='replace').read()
            files.setdefault(norm(attr(t, 'title') or f), (f, t))
    fixed = {f[:-len('.ly.tera')]: (f, open(os.path.join(FIXED, f), encoding='utf-8').read())
             for f in (os.listdir(FIXED) if FIXED else []) if f.endswith('.ly.tera')}
    tunes = json.load(open(TUNES, encoding='utf-8'))['tunes']
    out, report = {}, []
    for tune in tunes:
        hit = fixed.get(tune['id']) or files.get(norm(ALIAS.get(tune['id'], tune['title'])))
        if not hit:
            report.append(f'--   {tune["id"]}: not in openbook'); continue
        fname, text = hit
        if tune['id'] in DIFFERENT:
            report.append(f'--   {tune["id"]}: left out ({DIFFERENT[tune["id"]]})'); continue
        try:
            ver, v, ch, parts, breaks, bar = build(text)
        except Bad as e:
            report.append(f'BAD  {tune["id"]}: {e}'); continue
        n, d = v.time or (4, 4)
        items = []
        for it in v.items:
            it = dict(it)
            if 'p' in it:
                it['p'] = fnum(it['p'])
            items.append(it)
        if tune['beatsPerBar'] != n * 4 / d:
            report.append(f'NOTE {tune["id"]}: meter {n}/{d} vs chart {tune["beatsPerBar"]} beats')
        shift, match = best_shift(ch, tune)
        out[tune['id']] = {
            'source': 'openbook', 'file': fname, 'version': ver, 'title': attr(text, 'title'), 'composer': attr(text, 'composer'),
            'copyright': attr(text, 'copyright'), 'completion': attr(text, 'completion'),
            'time': [n, d], 'partial': fnum(v.partial), 'len': fnum(v.pos),
            'transpose': shift, 'match': match, 'key': fix_key(v.key, ver, shift, tune),
            'chorus': dict(zip(('start', 'scale', 'len', 'fit'), chorus_window(v.order, ch, shift, tune))),
            'items': items, 'order': [[fnum(a), fnum(b)] for a, b in v.order],
            'chords': [[fnum(p), s, 1 if par else 0] for p, s, par in ch],
            'checked': (re.findall(r'checked against ([^:\n]+):', text) or [''])[0],
            'parts': [[fnum(p), s] for p, s in parts], 'breaks': [fnum(p) for p in breaks]}
        nn = sum(1 for i in items if i['k'] == 'n')
        report.append(f'OK   {tune["id"]}: {ver}, {nn} notes, {fnum((v.pos - v.partial) / bar)} bars written, '
                      f'{len(ch)} chords, completion {attr(text, "completion")}')
    json.dump({'format': 2, 'kind': 'jazzbug-private', 'note': 'Personal material. Do not share.', 'melodies': out},
              open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('\n'.join(sorted(report)))
    print(len(out), 'melodies;', os.path.getsize(OUT) // 1024, 'KB')


# the top-level sequence returns the playback order
_run = Voice.run


def _run_order(self):
    self.order = self.seq(top=True)
    return self


Voice.run = _run_order

if __name__ == '__main__':
    main()
