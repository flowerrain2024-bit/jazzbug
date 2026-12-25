// Jazzbug notation: a lead sheet (from the private bundle, see tools/build_openbook.py) to standard notation in any key.
// It writes ABC for abcjs and keeps the engraving rules a reader expects: spelling follows the key, an accidental holds
// for the rest of its bar and is cancelled with a natural, a tied-over note shows none, eighths are beamed by the beat
// (four to a half bar in 4/4), notes keep the written values, dots, ties, rests and triplets of the source, and the
// repeats, endings, section letters, Fine / D.C. / Coda and line breaks of the lead sheet are kept.
(function () {
  'use strict';
  const mod = (a, n) => ((a % n) + n) % n;
  const SEMI = [0, 2, 4, 5, 7, 9, 11];
  const LET = 'CDEFGAB';
  // the usual spelling of each key: tonic letter, accidental
  const MAJ = { 0: [0, 0], 7: [4, 0], 2: [1, 0], 9: [5, 0], 4: [2, 0], 11: [6, 0], 6: [4, -1], 1: [1, -1], 8: [5, -1], 3: [2, -1], 10: [6, -1], 5: [3, 0] };
  const MIN = { 9: [5, 0], 4: [2, 0], 11: [6, 0], 6: [3, 1], 1: [0, 1], 8: [4, 1], 2: [1, 0], 7: [4, 0], 0: [0, 0], 5: [3, 0], 10: [6, -1], 3: [2, -1] };
  const ACC = { '-2': '__', '-1': '_', 0: '=', 1: '^', 2: '^^' };
  const ACCNAME = { '-2': 'bb', '-1': 'b', 0: '', 1: '#', 2: '##' };

  // key signature: accidental per letter for a key (tonic letter + accidental, mode)
  function keySig(l, a, mode) {
    const pc = mod(SEMI[l] + a + (mode === 'min' ? 3 : 0), 12);   // relative major
    const order = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7 };
    const majL = mode === 'min' ? mod(l + 2, 7) : l;
    const majA = pc - SEMI[majL];
    const name = LET[majL] + (mod(majA + 6, 12) - 6 === 1 ? '#' : mod(majA + 6, 12) - 6 === -1 ? 'b' : '');
    const n = order[name] || 0;
    const sig = [0, 0, 0, 0, 0, 0, 0];
    const SH = [3, 0, 4, 1, 5, 2, 6], FL = [6, 2, 5, 1, 4, 0, 3];
    for (let i = 0; i < n; i++) sig[SH[i]] = 1;
    for (let i = 0; i < -n; i++) sig[FL[i]] = -1;
    return sig;
  }

  // transpose a spelled pitch by a key-to-key interval (diatonic steps + semitones)
  function moveNote(n, steps, semis) {
    const m = 12 * (n.o + 1) + SEMI[n.l] + n.a + semis;
    let l = n.l + steps, o = n.o;
    while (l > 6) { l -= 7; o++; }
    while (l < 0) { l += 7; o--; }
    let a = m - (12 * (o + 1) + SEMI[l]);
    if (a > 2 || a < -2) {   // respell (very rare)
      const pc = mod(m, 12);
      const k = SEMI.indexOf(pc) >= 0 ? SEMI.indexOf(pc) : SEMI.indexOf(mod(pc - 1, 12));
      l = k; a = pc - SEMI[k]; o = Math.floor(m / 12) - 1;
    }
    return { l, a, o, m };
  }

  function targetKey(src, shift) {
    const pc = mod(SEMI[src.l] + src.a + shift, 12);
    const [l, a] = (src.mode === 'min' ? MIN : MAJ)[pc];
    return { l, a, mode: src.mode, steps: mod(l - src.l, 7), pc };
  }

  // ABC pitch: C4 = 'C', C5 = 'c', C6 = "c'", C3 = 'C,'
  function abcPitch(l, o) {
    if (o >= 5) return LET[l].toLowerCase() + "'".repeat(o - 5);
    return LET[l] + ','.repeat(Math.max(0, 4 - o));
  }

  // note length in sixteenths (L:1/16), as an ABC length
  function len16(q) {      // q: quarters (a Fraction-like number)
    const u = Math.round(q * 4 * 1000) / 1000;
    if (u === 1) return '';
    if (Number.isInteger(u)) return String(u);
    if (Math.abs(u - 0.5) < 1e-6) return '/';
    if (Math.abs(u - 0.25) < 1e-6) return '/4';
    if (Math.abs(u * 2 - Math.round(u * 2)) < 1e-6) return Math.round(u * 2) + '/2';
    return Math.round(u * 4) + '/4';
  }
  // the written values a length is made of, longest first (for splitting at a barline)
  const VALUES = [16, 12, 8, 6, 4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25].map((x) => x / 4);
  function pieces(q) {
    const out = [];
    let left = q;
    while (left > 1e-6) {
      const v = VALUES.find((x) => x <= left + 1e-6) || left;
      out.push(v); left -= v;
    }
    return out;
  }

  // chord symbol for display: root spelled in the key, readable quality
  function chordText(sym, steps, semis, K) {
    K = K || { a: 0 };
    if (sym === 'NC') return 'N.C.';
    const m = /^([A-G])([b#]*)(.*?)(?:\/([A-G][b#]*))?$/.exec(sym);
    if (!m) return sym;
    const sp = (L, acc) => {
      const n = moveNote({ l: LET.indexOf(L), a: (acc.match(/#/g) || []).length - (acc.match(/b/g) || []).length, o: 4 }, steps, semis);
      const name = LET[n.l] + ACCNAME[n.a];
      // chord roots are read fast: no Fb, Cb, E#, B# or doubles
      if (/^(Fb|Cb|E#|B#)$|bb|##/.test(name)) {
        const pc = mod(SEMI[n.l] + n.a, 12);
        return (K.a > 0 ? ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] : ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'])[pc];
      }
      return name;
    };
    let q = m[3];
    q = q.replace(/^m7b5/, 'ø7').replace(/^o7/, '°7').replace(/^o$/, '°').replace(/^mmaj7/, 'm(maj7)').replace(/^69/, '6/9');
    const bass = m[4] ? '/' + sp(m[4][0], m[4].slice(1)) : '';
    return (sp(m[1], m[2]) + q + bass).replace(/b(?=\d|$|\/)/g, '♭').replace(/#/g, '♯').replace(/([A-G])b/g, '$1♭');
  }
  // chord symbol for the player (ASCII root, same quality vocabulary as the charts)
  function chordPlay(sym, steps, semis) {
    if (sym === 'NC') return null;
    const m = /^([A-G])([b#]*)(.*?)(?:\/([A-G][b#]*))?$/.exec(sym);
    if (!m) return sym;
    const pcOf = (L, acc) => { const n = moveNote({ l: LET.indexOf(L), a: (acc.match(/#/g) || []).length - (acc.match(/b/g) || []).length, o: 4 }, steps, semis); return mod(SEMI[n.l] + n.a, 12); };
    const NAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
    return NAT[pcOf(m[1], m[2])] + m[3].replace(/^o7?$/, (x) => (x === 'o7' ? 'o7' : 'o')) + (m[4] ? '/' + NAT[pcOf(m[4][0], m[4].slice(1))] : '');
  }

  // ---------------------------------------------------------------------------------------------
  // build: { abc, notes: [{i, bar, p}], bars: [{a, b}], play: {...} }
  function build(score, shift, opts) {
    opts = opts || {};
    const src = score.key;
    const K = targetKey(src, shift);
    // letters move the same way as the pitch: a step up for a semitone up, down for down
    let steps = K.steps, semis = shift;
    if (semis < 0 && steps > 0) steps -= 7;
    if (semis > 0 && steps < 0) steps += 7;
    // keep the head on the staff: about A3 to C6 for a treble lead sheet
    {
      const ms = score.items.filter((it) => it.k === 'n').map((it) => it.m + semis);
      if (ms.length) {
        const lo = Math.min(...ms), hi = Math.max(...ms);
        if (hi > 86 && lo - 12 >= 52) { semis -= 12; steps -= 7; }
        else if (lo < 55 && hi + 12 <= 88 && score.clef !== 'bass') { semis += 12; steps += 7; }
      }
    }
    const sig = keySig(K.l, K.a, K.mode);
    const [tn, td] = score.time;
    let barLen = tn * 4 / td;
    const compound = td === 8 && tn % 3 === 0;
    const items = score.items;

    // markers by position
    const at = new Map();
    items.forEach((it) => { if (!['n', 'r', 'tup', 'tupe'].includes(it.k)) { const k = r6(it.p); if (!at.has(k)) at.set(k, []); at.get(k).push(it); } });
    const breaks = new Set((score.breaks || []).map(r6));
    const parts = new Map((score.parts || []).map(([p, s]) => [r6(p), s]));

    // barlines
    const barAt = [];   // written positions of barlines
    {
      let p = score.partial > 0 ? score.partial : barLen;
      const timeAt = items.filter((it) => it.k === 'time');
      let bl = barLen;
      while (p < score.len - 1e-6) {
        barAt.push(r6(p));
        const t = timeAt.find((x) => Math.abs(x.p - p) < 1e-6);
        if (t) bl = t.n * 4 / t.dd;
        p += bl;
      }
    }
    const barStarts = [0, ...barAt];
    const barOf = (p) => { let i = 0; while (i + 1 < barStarts.length && barStarts[i + 1] <= p + 1e-6) i++; return i; };

    const KEYNAME = LET[K.l] + (K.a === 1 ? '#' : K.a === -1 ? 'b' : '') + (K.mode === 'min' ? 'm' : '');
    const head = [
      'X:1', `M:${score.time[0]}/${score.time[1]}`, 'L:1/16', '%%stretchlast false', '%%partsbox true',
      `K:${KEYNAME}${score.clef === 'bass' ? ' clef=bass' : ''}`
    ];

    let out = '';
    const noteMap = [];          // rendered note -> item index
    let accState = sig.slice();  // per letter (ignoring octave is not standard; track letter+octave below)
    let accBar = new Map(), accTied = new Map();
    let pos = 0;
    let barIdx = 0;
    let beamOpen = false;
    let pendingDecor = '';
    let pendingVolta = false;
    let inVolta = false;
    let tupLeft = 0;
    let inTup = null;
    let slurOpen = 0;
    let lastBeatGroup = null;
    let chordsI = 0;
    const chords = (score.chords || []).slice();
    const barline = (p) => {
      // the barline at written position p: repeat, volta, double, final
      const ms = at.get(r6(p)) || [];
      const has = (k) => ms.some((m) => m.k === k);
      let s = '|';
      if (has('re') && has('rs')) s = ':||:';
      else if (has('re')) s = ':|';
      else if (has('rs')) s = '|:';
      else if (has('end')) s = '|]';
      else if (has('ve') && !ms.some((m) => m.k === 'vs')) s = '||';
      else if (parts.has(r6(p)) && p > 0) s = '||';
      const vs = ms.find((m) => m.k === 'vs');
      // an ending bracket opens after the line break, so it starts the new line
      return { s, v: vs ? '[' + vs.s.replace(/\.$/, '').replace(/\s/g, '') + ' ' : '' };
    };
    const fieldsAt = (p) => {
      let f = '';
      const ms = at.get(r6(p)) || [];
      ms.forEach((m) => {
        if (m.k === 'key') { const k2 = targetKey({ l: m.l, a: m.a, mode: m.mode }, shift); f += `[K:${LET[k2.l]}${k2.a === 1 ? '#' : k2.a === -1 ? 'b' : ''}${k2.mode === 'min' ? 'm' : ''}]`; }
        if (m.k === 'time') f += `[M:${m.n}/${m.dd}]`;
        if (m.k === 'clef') f += `[K:clef=${/bass|F/.test(m.c) ? 'bass' : 'treble'}]`;
        if (m.k === 'coda') pendingDecor += '!coda!';
        if (m.k === 'segno') pendingDecor += '!segno!';
        if (m.k === 'part') f += `[P:${m.s}]`;
      });
      if (parts.has(r6(p))) f += `[P:${parts.get(r6(p))}]`;
      return f;
    };
    const newBar = () => { accBar = new Map(); accTied = new Map(); };

    // beaming: break the beam at each beat; in 4/4 and 2/2 four plain eighths from beat 1 or 3 share one beam
    const beatLen = compound ? 1.5 : (td === 2 ? 1 : 4 / td);
    const groupOf = (p, d) => {
      const inBar = p - (barStarts[barOf(p)] || 0);
      if (compound) return Math.floor(inBar / 1.5 + 1e-6);
      return Math.floor(inBar / beatLen + 1e-6);
    };
    const halfGroups = (barNo) => {
      // which beats can join: true when the beats 0-1 (or 2-3) of this bar are plain eighths only
      if (compound || !(tn === 4 && td === 4) && !(tn === 2 && td === 2)) return new Set();
      const a = barStarts[barNo], b = barStarts[barNo + 1] || score.len;
      const ok = new Set();
      [0, 2].forEach((g) => {
        const s = a + g, e = a + g + 2;
        const inside = items.filter((it) => (it.k === 'n' || it.k === 'r') && !it.gr && it.p >= s - 1e-6 && it.p < e - 1e-6);
        if (inside.length === 4 && inside.every((it) => it.k === 'n' && !it.sc && Math.abs(it.d[0] / it.d[1] - 0.5) < 1e-6)) ok.add(g);
      });
      return ok;
    };
    let joinable = halfGroups(0);

    // chord symbols ride on the note or rest that starts where they change; a change inside a held note gets
    // an invisible spacer in a second voice (see below), so it still stands over the right beat
    const chordAtPos = new Map();
    chords.forEach(([p, s, par]) => { const k = r6(p); chordAtPos.set(k, (par ? '(' : '') + chordText(s, steps, semis, K) + (par ? ')' : '')); });
    const starts = new Set(items.filter((it) => (it.k === 'n' || it.k === 'r') && !it.gr).map((it) => r6(it.p)));
    const floating = [...chordAtPos.keys()].filter((k) => !starts.has(k));

    let first = true;
    let lastBarDrawn = -1;
    const emitBarlineAt = (p) => {
      const bl = barline(p);
      out += bl.s;
      if (breaks.has(r6(p))) out += '\n';
      out += bl.v;
      newBar();
      barIdx = barOf(p + 1e-6);
      joinable = halfGroups(barIdx);
      out += fieldsAt(p);
      lastBarDrawn = r6(p);
    };

    out += fieldsAt(0);
    const writeNote = (it, idx, q, tieOut, decor) => {
      // q: written length in quarters of this piece (notated, before tuplet scaling)
      let s = '';
      const k = r6(pos);
      if (chordAtPos.has(k) && !it.gr) { s += `"${chordAtPos.get(k)}"`; chordAtPos.delete(k); }
      if (decor) s += decor;
      if (it.k === 'r') {
        s += (it.inv ? 'x' : 'z') + len16(q);
        return s;
      }
      const n = moveNote(it, steps, semis);
      const key = n.l + ':' + n.o;
      const want = n.a;
      const have = accBar.has(key) ? accBar.get(key) : sig[n.l];
      let acc = '';
      // a tied-over note shows no accidental and leaves the bar's accidentals alone (standard engraving);
      // the pitch it sounds is taken from the bundle, not from abcjs
      // the next note on that line then gets its accidental even where the key already says it, as a reminder
      if (it.tied) { if (want !== have) accTied.set(key, want); }
      else {
        if (want !== have || (accTied.has(key) && accTied.get(key) !== want)) { acc = ACC[want]; accBar.set(key, want); }
        accTied.delete(key);
      }
      if (it.sh === 'x') s += '!style=x!';
      if (it.sh === 'slash') s += '!style=rhythm!';
      s += acc + abcPitch(n.l, n.o) + len16(q);
      if (tieOut) s += '-';
      return s;
    };

    const nItems = items.length;
    for (let idx = 0; idx < nItems; idx++) {
      const it = items[idx];
      if (it.k === 'tup') { inTup = it; tupLeft = 0; continue; }
      if (it.k === 'tupe') { inTup = null; tupLeft = 0; continue; }
      if (it.k !== 'n' && it.k !== 'r') continue;
      if (it.gr) {
        const n = moveNote(it, steps, semis);
        out += `{${abcPitch(n.l, n.o)}${len16(it.d[0] / it.d[1])}}`;
        continue;
      }
      // barline due here?
      while (barAt.length && barAt.find((b) => b > lastBarDrawn + 1e-6 && b <= it.p + 1e-6) !== undefined) {
        const b = barAt.find((x) => x > lastBarDrawn + 1e-6 && x <= it.p + 1e-6);
        pos = b;
        emitBarlineAt(b);
      }
      pos = it.p;
      const notated = it.d[0] / it.d[1];
      const scale = it.sc ? it.sc[0] / it.sc[1] : 1;
      const written = notated * scale;
      // beam: space before this note unless it continues the beam
      const g = groupOf(it.p, written);
      const sameBeat = lastBeatGroup !== null && lastBeatGroup.bar === barIdx && (lastBeatGroup.g === g || (joinable.has(g - 1) && g % 2 === 1 && lastBeatGroup.g === g - 1));
      const beamable = it.k === 'n' && notated < 1 - 1e-6;
      if (!(beamable && sameBeat && lastBeatGroup.beam) && !out.endsWith(' ') && !out.endsWith('\n') && !/\(\d+:\d+:\d+$/.test(out)) out += ' ';
      let decor = pendingDecor; pendingDecor = '';
      (it.dec || []).forEach((d) => { decor += { staccato: '.', accent: '!accent!', marcato: '!marcato!', tenuto: '!tenuto!', fermata: '!fermata!', staccatissimo: '!wedge!' }[d] || ''; });
      (it.txt || []).forEach((t) => { decor += `"^${t.replace(/"/g, "'")}"`; });
      if (inTup && tupLeft === 0) {
        // a tuplet bracket never crosses a barline: count its notes up to the closing brace or the next bar
        const nb = barAt.find((b) => b > it.p + 1e-6);
        let c = 0;
        for (let j = idx; j < nItems && items[j].k !== 'tupe'; j++) {
          const x = items[j];
          if ((x.k === 'n' || x.k === 'r') && !x.gr) { if (nb !== undefined && x.p >= nb - 1e-6) break; c++; }
        }
        if (c > inTup.n && c % inTup.n === 0) c = inTup.n;   // a run of triplets: one bracket per group
        out += `(${inTup.n}:${inTup.q}:${c}`;
        tupLeft = c;
      }
      if (inTup && tupLeft > 0) tupLeft--;
      if (it.sl) out += '('.repeat(it.sl);
      // split at a barline (tied pieces), keep the written value otherwise
      const nextBar = barAt.find((b) => b > it.p + 1e-6);
      let segs = [written];
      if (nextBar !== undefined && it.p + written > nextBar + 1e-6 && !it.sc) {
        segs = [...pieces(nextBar - it.p), ...pieces(it.p + written - nextBar)];
      }
      const mm = it.k === 'r' && it.mm && written >= barLen - 1e-6 && Math.abs(written / barLen - Math.round(written / barLen)) < 1e-6;
      if (mm && written > barLen + 1e-6) {
        out += 'Z' + Math.round(written / barLen);
        pos = it.p + written;
        lastBeatGroup = null;
      } else {
        let p0 = it.p;
        segs.forEach((q, si) => {
          if (si > 0) {
            const b = barAt.find((x) => x > lastBarDrawn + 1e-6 && x <= p0 + 1e-6);
            if (b !== undefined) { pos = b; emitBarlineAt(b); }
            out += ' ';
          }
          pos = p0;
          const last = si === segs.length - 1;
          const tieOut = it.k === 'n' && (!last || it.tie);
          const piece = Object.assign({}, it, { tied: si > 0 || (idx > 0 && prevTied(items, idx)) });
          if (it.k === 'n' && (si === 0)) noteMap.push({ i: idx, bar: barOf(p0), p: p0 });
          out += writeNote(piece, idx, q / scale, tieOut, si === 0 ? decor : '');
          p0 += q;
        });
        pos = it.p + written;
        lastBeatGroup = { bar: barIdx, g, beam: beamable };
      }
      if (it.sle) out += ')';
    }
    // close
    const endM = at.get(r6(score.len)) || [];
    out += endM.some((m) => m.k === 're') ? ':|' : '|]';

    // floating chord symbols: a second, silent voice with spacers carrying the chords that change inside a held note
    let abc;
    if (floating.length) {
      let v2 = '', p = 0;
      const marks = [...new Set([0, ...floating.map(Number), ...barStarts.map(r6), r6(score.len)])].sort((a, b) => a - b);
      const ftexts = new Map();
      (score.chords || []).forEach(([cp, s, par]) => { const k = r6(cp); if (floating.includes(k)) ftexts.set(k, (par ? '(' : '') + chordText(s, steps, semis, K) + (par ? ')' : '')); });
      for (let i = 0; i < marks.length - 1; i++) {
        const a = marks[i], b = marks[i + 1];
        if (i > 0 && barStarts.some((x) => Math.abs(x - a) < 1e-6) && a > 0) v2 += breaks.has(a) ? '|\n' : '|';
        v2 += (ftexts.has(a) ? `"${ftexts.get(a)}"` : '') + 'x' + len16(b - a) + ' ';
        p = b;
      }
      v2 += '|]';
      abc = head.join('\n').replace(/K:.*$/, (k) => '%%score (1 2)\n' + k) + '\nV:1\n' + out + '\nV:2\n' + v2;
    } else {
      abc = head.join('\n') + '\n' + out;
    }

    // playback for a list of written ranges [[a, b], ...], in played beats from the first range's start
    const chordAtW = (p) => { let c = null; (score.chords || []).forEach((x) => { if (x[0] <= p + 1e-6) c = x; }); return c; };
    function playData(order) {
      const raw = [], chordsPlay = [], marks = [];
      let off = 0;
      order.forEach(([a, b]) => {
        noteMap.forEach((nm, k) => {
          const it = items[nm.i];
          if (it.p >= a - 1e-6 && it.p < b - 1e-6) raw.push([moveNote(it, steps, semis).m, off + it.p - a, playLen(items, nm.i), k]);
        });
        const c0 = chordAtW(a);
        if (c0 && c0[0] < a - 1e-6) { const c = chordPlay(c0[1], steps, semis); if (c) chordsPlay.push([c, off]); }
        (score.chords || []).forEach(([p, s]) => { if (p >= a - 1e-6 && p < b - 1e-6) { const c = chordPlay(s, steps, semis); if (c) chordsPlay.push([c, off + p - a]); } });
        (score.parts || []).forEach(([p]) => { if (p >= a - 1e-6 && p < b - 1e-6) marks.push(off + p - a); });
        off += b - a;
      });
      // a tie makes one longer note
      const notes = [];
      raw.forEach((x) => {
        const it = items[noteMap[x[3]].i], prev = notes[notes.length - 1];
        if (prev && prev.tie && prev.m === x[0] && Math.abs(prev.t + prev.d - x[1]) < 1e-6) { prev.d += x[2]; prev.tie = !!it.tie; prev.k.push(x[3]); return; }
        notes.push({ m: x[0], t: x[1], d: x[2], tie: !!it.tie, k: [x[3]] });
      });
      const ch = chordsPlay.filter((c, i) => !(i + 1 < chordsPlay.length && Math.abs(chordsPlay[i + 1][1] - c[1]) < 1e-6));
      const chords = ch.map(([s, t], i) => [s, t, (i + 1 < ch.length ? ch[i + 1][1] : off) - t]);
      return { notes, chords, total: off, marks };
    }
    return { abc, noteMap, barStarts, len: score.len, playData, key: K, keyName: LET[K.l] + ACCNAME[K.a], semis };
  }

  function prevTied(items, idx) {
    for (let j = idx - 1; j >= 0; j--) {
      const x = items[j];
      if (x.k === 'n' && !x.gr) return !!x.tie;
      if (x.k === 'r') return false;
    }
    return false;
  }
  function playLen(items, idx) {
    const it = items[idx];
    return it.d[0] / it.d[1] * (it.sc ? it.sc[0] / it.sc[1] : 1);
  }
  function r6(x) { return Math.round(x * 1e6) / 1e6; }

  window.JBNotation = { build, chordText, targetKey };
})();
