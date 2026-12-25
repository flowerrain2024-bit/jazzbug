// Jazzbug structure rules in the app: the same 22 patterns as tools/jb_chords.py, so that an edited chart gets its
// structures here. checks/check_structures.js proves that the 100 charts come out exactly as in data/tunes.json.
//   edit = {bars: {barIndex: [[symbol, beats], ...]}, picks: [{id, from, last}], gaps: [{from, last, sig, kind, a, z}]}
//   from/last: the beats where the first and the last chord of the place begin.
window.JBStructures = (function () {
  'use strict';
  const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'], PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, EPS = 1e-6;
  const iv = (a, b) => (((b - a) % 12) + 12) % 12;

  function quality(q) {
    if (q[0] === 'j') return 'maj';
    if (q[0] === '-' && q.includes('b5')) return 'hd';
    if (q.includes('m7b5') || /^(h|m9b5|m11b5)/.test(q)) return 'hd';
    if (/^(o|dim|0)/.test(q)) return 'dim';
    if (/^(mmaj|m\^|m6)/.test(q) || q === 'mb6') return 'min';
    if (/^(maj|\^|6)/.test(q) || ['', 'add9', '2'].includes(q)) return 'maj';
    if (/^[m-]/.test(q)) return 'min';
    if (q.includes('sus')) return 'sus';
    if (/^(7|9|11|13|alt|\+)/.test(q) || q === 'aug') return 'dom';
    return null;
  }
  function parse(sym) {
    const m = /^([A-G])([b#]?)([^/]*)(?:\/([A-G][b#]?))?$/.exec(sym.trim()); if (!m) return null;
    const q = quality(m[3]); return q ? [iv(0, PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12), q] : null;
  }
  // chords on the beat timeline; the same root and kind in a row is one chord
  function events(bars, bpb) {
    const out = [];
    bars.forEach((bar, i) => { let pos = i * bpb; bar.forEach(([sym, beats]) => {
      const p = parse(sym), e = out[out.length - 1];
      if (p && e && e.root === p[0] && e.q === p[1] && Math.abs(e.start + e.beats - pos) < EPS) e.beats += beats;
      else if (p) out.push({ root: p[0], q: p[1], start: pos, beats, sym });
      pos += beats;
    }); });
    return out;
  }

  const D = ['dom', 'sus'], M = ['min', 'hd'];
  const is = (w, ...qs) => qs.every((q, i) => (Array.isArray(q) ? q.includes(w[i].q) : w[i].q === q));
  const up = (w, i, j) => iv(w[i].root, w[j].root);
  // [id, chords, test, variant, which chord names the key (default: the last)]; earlier wins
  const PATTERNS = [
    ['iiV-chain', 4, (w) => is(w, M, D, M, D) && up(w, 0, 1) === 5 && up(w, 2, 3) === 5 && [5, 10, 11, 1, 2].includes(up(w, 1, 2)), 'chain'],
    ['ii-V-I', 3, (w) => is(w, 'min', D, 'maj') && up(w, 0, 1) === 5 && up(w, 1, 2) === 5, 'full'],
    ['ii-V-i', 3, (w) => is(w, M, D, 'min') && up(w, 0, 1) === 5 && up(w, 1, 2) === 5, 'full'],
    ['ii-V-I', 3, (w) => is(w, 'hd', D, 'maj') && up(w, 0, 1) === 5 && up(w, 1, 2) === 5, 'minor ii'],
    ['turnaround', 4, (w) => is(w, ['maj', 'min', 'dom'], ['min', 'dom', 'dim', 'hd'], ['min', 'dom', 'hd'], D) && up(w, 1, 2) === 5 && up(w, 2, 3) === 5 && [9, 1, 3].includes(up(w, 0, 1)), 'I-vi-ii-V', 0],
    ['iiV-shift', 4, (w) => is(w, M, D, M, D) && up(w, 0, 1) === 5 && up(w, 2, 3) === 5 && [1, 11].includes(up(w, 0, 2)), 'ii-V a half step away'],
    ['iiV-shift', 2, (w) => is(w, 'min', 'min') && up(w, 0, 1) === 11, 'descending m7'],
    ['tritone', 2, (w) => is(w, 'dom', ['maj', 'min', 'dom']) && up(w, 1, 0) === 1, 'subV'],
    ['dom-chain', 3, (w) => is(w, D, D, D) && up(w, 0, 1) === 5 && up(w, 1, 2) === 5, 'chain'],
    ['borrowed', 2, (w) => is(w, 'dom', 'maj') && up(w, 0, 1) === 2, 'backdoor bVII7'],
    ['borrowed', 3, (w) => is(w, 'min', D, 'maj') && up(w, 0, 1) === 5 && up(w, 1, 2) === 2, 'backdoor ii–V'],
    ['borrowed', 2, (w) => is(w, 'maj', 'min') && w[0].root === w[1].root, 'IV → iv'],
    ['borrowed', 2, (w) => (is(w, 'dom', D) && up(w, 1, 0) === 1) || (is(w, 'dom', 'maj') && up(w, 1, 0) === 8), 'bVI7'],
    ['dom-chain', 2, (w) => is(w, D, D) && up(w, 0, 1) === 5, 'V/V → V'],
    ['sec-dom', 2, (w) => is(w, 'dom', M) && up(w, 0, 1) === 5, 'V/ii'],
    ['pass-dim', 2, (w) => w[0].q === 'dim' && [1, 11, 0].includes(up(w, 0, 1)), 'passing'],
    ['iv-motion', 2, (w) => is(w, ['maj', 'dom'], ['maj', 'dom']) && up(w, 0, 1) === 5, 'I → IV', 0],
    ['iv-motion', 2, (w) => is(w, 'min', 'min') && up(w, 0, 1) === 5, 'i → iv', 0],
    ['key-shift', 2, (w) => is(w, ['maj', 'min'], ['maj', 'min']) && [3, 4, 8, 9].includes(up(w, 0, 1)), 'third relation'],
    ['ii-V-I', 2, (w) => is(w, 'min', D) && up(w, 0, 1) === 5, 'unresolved ii–V'],
    ['ii-V-i', 2, (w) => is(w, 'hd', D) && up(w, 0, 1) === 5, 'unresolved ii–V'],
    ['ii-V-I', 2, (w) => is(w, D, 'maj') && up(w, 0, 1) === 5, 'V–I'],
    ['ii-V-i', 2, (w) => is(w, D, 'min') && up(w, 0, 1) === 5, 'V–i']
  ];
  const KIND = { maj: 'maj7', min: 'm7', hd: 'm7', dim: 'm7', dom: 'dom7', sus: 'sus' };
  const CADENCE = 4, STATIC_MIN = 8, LONG_RES = 12;

  const isBlues = (ev, n, bpb) => { if (n !== 12 || !ev.length) return false; const b5 = ev.find((e) => e.start <= 4 * bpb && 4 * bpb < e.start + e.beats); return !!b5 && iv(ev[0].root, b5.root) === 5; };
  const at = (ev, beat) => ev.findIndex((e) => e.start <= beat + EPS && beat + EPS < e.start + e.beats);
  const sigOf = (ev, i, j) => ev.slice(i, j + 1).map((e) => e.root + e.q).join(' ');

  // every structure that is exactly these chords, best first: [{id, variant, key}]
  function fits(ev, i, j, bars, bpb) {
    const w = ev.slice(i, j + 1), out = [];
    PATTERNS.forEach(([id, n, test, variant, res]) => { if (n === w.length && !out.some((x) => x.id === id) && test(w)) out.push({ id, variant, key: NAMES[w[res == null ? n - 1 : res].root] }); });
    if (w.length === 1 && w[0].beats >= STATIC_MIN) out.push({ id: 'static', variant: KIND[w[0].q], key: NAMES[w[0].root] });
    if (i === 0 && j === ev.length - 1 && isBlues(ev, bars, bpb)) out.unshift({ id: 'blues', variant: 'form', key: NAMES[ev[0].root] });
    return out;
  }
  // when nothing fits: the nearest places that do, [[i, j]], the ones that keep most of the selection first
  function near(ev, i, j, bars, bpb) {
    const out = [];
    for (let a = Math.max(0, i - 3); a <= j; a++) for (let b = Math.max(a, i); b < Math.min(ev.length, a + 4); b++) {
      if (a === i && b === j) continue;
      const kept = Math.min(b, j) - Math.max(a, i) + 1; if (kept < 1) continue;
      if (fits(ev, a, b, bars, bpb).some((f) => f.id !== 'blues')) out.push([a, b, (j - i + 1 - kept) + (b - a + 1 - kept)]);
    }
    return out.sort((x, y) => x[2] - y[2] || (y[1] - y[0]) - (x[1] - x[0])).slice(0, 3).map((x) => [x[0], x[1]]);
  }

  // the structures of a chart: yours first, then the program's own on the chords that are left.
  // Returns {segs, ev, lost}: lost = picks whose chords no longer fit them (left out of the result).
  function build(bars, bpb, edit) {
    const ev = events(bars, bpb), n = ev.length, owner = new Array(n).fill(null), raw = [], lost = [], block = [];
    let blues = isBlues(ev, bars.length, bpb), bluesMine = false;
    ((edit && edit.picks) || []).forEach((p) => {
      if (p.id === 'blues') { if (blues) bluesMine = true; else lost.push(p); return; }
      const i = at(ev, p.from), j = at(ev, p.last), f = i < 0 || j < i ? null : fits(ev, i, j, bars.length, bpb).find((x) => x.id === p.id);
      if (!f || owner.slice(i, j + 1).some(Boolean)) { lost.push(p); return; }
      const seg = Object.assign({ i, j, mine: true }, f); raw.push(seg);
      for (let k = i; k <= j; k++) owner[k] = seg;
    });
    ((edit && edit.gaps) || []).forEach((g) => {
      if (g.kind === 'blues') { if (!bluesMine) blues = false; return; }
      const i = at(ev, g.from), j = at(ev, g.last);
      if (i < 0 || j < i || sigOf(ev, i, j) !== g.sig) return;            // its chords changed: open again
      block.push([g.a, g.z]);
      if (g.kind !== 'static') for (let k = i; k <= j; k++) owner[k] = owner[k] || 'gap';
    });
    PATTERNS.forEach(([id, len, test, variant, res]) => {
      for (let i = 0; i + len <= n; i++) {
        if (owner.slice(i, i + len).some(Boolean)) continue;
        const w = ev.slice(i, i + len); if (!test(w)) continue;
        const seg = { id, variant, i, j: i + len - 1, key: NAMES[w[res == null ? len - 1 : res].root] };
        for (let k = i; k < i + len; k++) owner[k] = seg;
        raw.push(seg);
      }
    });
    const out = raw.map((s) => {
      const first = ev[s.i], last = ev[s.j];
      if (s.id === 'static') return Object.assign({}, s, { start: first.start, end: first.start + first.beats });
      return Object.assign({}, s, { start: first.beats >= STATIC_MIN && s.j > s.i ? first.start + first.beats - CADENCE : first.start, end: last.start + (last.beats >= LONG_RES ? CADENCE : last.beats) });
    });
    const covered = out.map((s) => [s.start, s.end]).concat(block);
    ev.forEach((e, k) => {
      if (e.beats < STATIC_MIN) return;
      let free = [[e.start, e.start + e.beats]];
      covered.forEach(([c0, c1]) => { const nf = []; free.forEach(([a, b]) => { if (c1 <= a || c0 >= b) nf.push([a, b]); else { if (a < c0) nf.push([a, c0]); if (c1 < b) nf.push([c1, b]); } }); free = nf; });
      free.forEach(([a, b]) => { if (b - a >= CADENCE * 2 || (b - a >= CADENCE && e.beats >= LONG_RES)) out.push({ id: 'static', variant: KIND[e.q], start: a, end: b, key: NAMES[e.root], i: k, j: k }); });
    });
    out.sort((a, b) => a.start - b.start);
    if (blues) out.unshift({ id: 'blues', variant: 'form', start: 0, end: bars.length * bpb, key: NAMES[ev[0].root], i: 0, j: n - 1, mine: bluesMine || undefined });
    return { segs: out, ev, lost };
  }

  // ---------- your version of a chart ----------
  const blank = () => ({ bars: {}, picks: [], gaps: [] });
  const empty = (e) => !e || (!Object.keys(e.bars).length && !e.picks.length && !e.gaps.length);
  const barsOf = (t, e) => t.bars.map((b, i) => (e.bars[i] ? e.bars[i] : b));
  // the tune with your edit in it; the tune itself is never changed
  function apply(t, e) {
    if (empty(e)) return t;
    const bars = barsOf(t, e), r = build(bars, t.beatsPerBar, e), u = Object.assign({}, t, { bars, structures: r.segs, book: t, edit: e });
    delete u._beats; delete u._form; return u;
  }
  const touches = (ev, p, i, j) => { const a = at(ev, p.from), b = at(ev, p.last); return a <= j && b >= i; };
  // all of these change the edit they are given
  function bind(e, ev, i, j, id) {
    if (id === 'blues') { e.gaps = e.gaps.filter((g) => g.kind !== 'blues'); e.picks = e.picks.filter((p) => p.id !== 'blues').concat({ id, from: 0, last: ev[ev.length - 1].start }); return; }
    e.picks = e.picks.filter((p) => p.id === 'blues' || !touches(ev, p, i, j)).concat({ id, from: ev[i].start, last: ev[j].start });
    e.gaps = e.gaps.filter((g) => g.kind === 'blues' || !(at(ev, g.from) >= i && at(ev, g.last) <= j));
  }
  function auto(e, ev, i, j) {
    const all = i === 0 && j === ev.length - 1;
    e.picks = e.picks.filter((p) => (p.id === 'blues' ? !all : !touches(ev, p, i, j)));
    e.gaps = e.gaps.filter((g) => (g.kind === 'blues' ? !all : !touches(ev, g, i, j)));
  }
  function remove(e, ev, s) {
    if (s.id === 'blues') { e.picks = e.picks.filter((p) => p.id !== 'blues'); e.gaps.push({ kind: 'blues', from: 0, last: ev[ev.length - 1].start }); return; }
    if (s.mine) e.picks = e.picks.filter((p) => p.id === 'blues' || !touches(ev, p, s.i, s.j));
    e.gaps.push({ kind: s.id === 'static' && !s.mine ? 'static' : 'chords', from: ev[s.i].start, last: ev[s.j].start, sig: sigOf(ev, s.i, s.j), a: s.start, z: s.end });
  }
  // a chord written on a beat of a bar (mark: your choice of sharp or flat, see tunes.js); null takes the chord on that beat away
  function setChord(t, e, bar, beat, sym, mark) {
    const now = [], bpb = t.beatsPerBar; let p = 0;
    barsOf(t, e)[bar].forEach(([s, d, m]) => { now.push([p, s, m]); p += d; });
    let list = now.filter(([b]) => Math.abs(b - beat) > EPS);
    if (sym) list.push([beat, sym, mark]);
    if (!list.length) return;
    list.sort((a, b) => a[0] - b[0]); list[0][0] = 0;
    const next = list.map(([b, s, m], k) => [s, (k + 1 < list.length ? list[k + 1][0] : bpb) - b].concat(m ? [m] : []));
    if (JSON.stringify(next) === JSON.stringify(t.bars[bar])) delete e.bars[bar]; else e.bars[bar] = next;
  }
  // picks that lost their chords and gaps that opened again are forgotten; returns the lost picks
  function tidy(t, e) {
    const r = build(barsOf(t, e), t.beatsPerBar, e);
    e.picks = e.picks.filter((p) => !r.lost.includes(p));
    e.gaps = e.gaps.filter((g) => { if (g.kind === 'blues') return true; const i = at(r.ev, g.from), j = at(r.ev, g.last); return i >= 0 && j >= i && sigOf(r.ev, i, j) === g.sig; });
    return r.lost;
  }

  return { quality, parse, events, fits, near, build, apply, bind, auto, remove, setChord, tidy, blank, empty, barsOf, at };
})();
