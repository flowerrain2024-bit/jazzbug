// Phrase grammar at work: finds the notes that connect one skeleton note to the next with a given device.
// Pure logic, no drawing. Every generated cell is checked with the same rules that named the cells in the real licks
// (device() mirrors tools/build_licks.py), and shapes the masters really played are preferred.
// Chords are [symbol, beat, beats]; notes [pitch, beat, length, string, fret].
window.JBPhrase = (function () {
  'use strict';
  const D = () => window.JBData;
  const mod = (a, n) => ((a % n) + n) % n;
  const LOW = 50, HIGH = 77;            // stays on the middle strings, below fret 15
  const has = (list, a) => list.some((x) => x.every((v, i) => v === a[i]));
  const RUNS = [[2, 2, 3], [2, 1, 4], [-3, -2, -2], [-4, -1, -2], [2, 2, 1], [2, 1, 2]];
  const TRIADS = [[4, 3], [3, 4], [3, 5], [4, 5], [5, 4], [5, 3], [-3, -4], [-4, -3], [-5, -3], [-5, -4], [-4, -5], [-3, -5]];

  // the name of a cell: pitches from one skeleton note to the next, both included
  function device(seq) {
    const n = seq.length, t = seq[n - 1], d = [];
    for (let i = 0; i + 1 < n; i++) d.push(seq[i + 1] - seq[i]);
    const ad = d.map(Math.abs);
    if (n >= 3 && d.filter((x) => !x).length >= d.length / 2) return 'repeated note';
    if (n >= 4) { const a = seq[n - 3], b = seq[n - 2]; if ((a - t > 0 && a - t <= 3 && t - b > 0 && t - b <= 2) || (t - a > 0 && t - a <= 2 && b - t > 0 && b - t <= 3)) return 'enclosure'; }
    if (n >= 3 && seq[n - 3] === t && ad[n - 2] >= 1 && ad[n - 2] <= 2) return 'neighbor';
    for (let i = 0; i + 1 < d.length; i++) if (ad[i] === 1 && d[i] === d[i + 1]) return 'chromatic passing';
    if (n >= 4) for (let i = 0; i + 2 < d.length; i++) if (has(RUNS, d.slice(i, i + 3))) return 'digital pattern';
    for (let i = 0; i + 1 < d.length; i++) if (has(TRIADS, d.slice(i, i + 2))) return 'triad';
    if (ad.some((x) => x === 3 || x === 4) && ad.filter((x) => x >= 3 && x <= 5).length >= Math.max(1, Math.floor(ad.length / 2))) return 'arpeggio';
    for (let i = 0; i + 1 < d.length; i++) if (ad[i] >= 5 && ad[i + 1] >= 1 && ad[i + 1] <= 2 && d[i] * d[i + 1] < 0) return 'leap + step back';
    if (n >= 5) for (let i = 0; i + 3 < d.length; i++) if (d[i] && d[i] === d[i + 2] && d[i + 1] === d[i + 3]) return 'sequence';
    if (d[d.length - 1] === 1) return 'approach from below';
    if (ad.every((x) => x <= 2)) return 'scale step';
    if (n === 2 && ad[0] >= 5) return 'leap';
    return 'mixed';
  }

  // the scale a line uses over a chord
  function scaleOf(sym) {
    const q = D().quality(sym), s = sym.replace(/♭/g, 'b').replace(/♯/g, '#');
    if (q === 'maj') return /#11/.test(s) ? [0, 2, 4, 6, 7, 9, 11] : [0, 2, 4, 5, 7, 9, 11];
    if (q === 'min') return /maj7/.test(s) ? [0, 2, 3, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 9, 10];
    if (q === 'hd') return [0, 1, 3, 5, 6, 8, 10];
    if (q === 'dim') return [0, 2, 3, 5, 6, 8, 9, 11];
    if (/b9|#9|b13|alt/.test(s)) return [0, 1, 4, 5, 7, 8, 10];
    return /#11/.test(s) ? [0, 2, 4, 6, 7, 9, 10] : [0, 2, 4, 5, 7, 9, 10];
  }
  const tones = (sym) => { const q = D().quality(sym); return /^[A-G][b#♭♯]?(m?6|m69|69)/.test(sym) ? [0, q === 'min' ? 3 : 4, 7, 9] : D().CT[q].slice(0, 4); };

  // how often each interval shape occurs in the real licks, per device
  let shapes = {};
  function learn(licks) {
    shapes = {}; memo = new Map();
    licks.forEach((l) => l.grammar.cells.forEach(([a, b, dev]) => {
      const d = []; for (let i = a; i < b; i++) d.push(l.notes[i + 1][0] - l.notes[i][0]);
      const k = dev + ':' + d.join(','); shapes[k] = (shapes[k] || 0) + 1;
    }));
  }

  // the best cells from one note to another in n steps: [{seq, cost}], cheapest first
  const CHROMATIC = { 'chromatic passing': 0.1, enclosure: 0.25, neighbor: 0.4, 'approach from below': 0.2 };
  const REACH = { 'scale step': 2, 'chromatic passing': 4, enclosure: 4, neighbor: 4, 'approach from below': 4, 'digital pattern': 4, triad: 5, arpeggio: 5, 'leap + step back': 9 };   // widest step inside a cell
  let memo = new Map();
  // the search is done once per chord kind and distance, then moved to the pitch needed
  function cells(from, to, n, dev, sym) {
    const root = D().rootOf(sym), at = 60 + mod(from - root, 12), kind = sym.replace(/^[A-G][b#♭♯]?/, '').split('/')[0];
    const own = [from, to, n, dev, root, kind].join('|'); if (memo.has(own)) return memo.get(own);
    const key = [at, to - from, n, dev, kind].join('/'); if (!memo.has(key)) memo.set(key, search(at, at + to - from, n, dev, 'C' + kind));
    const out = [], up = from - at;
    for (const x of memo.get(key)) { if (out.length === 6) break; const seq = x.seq.map((m) => m + up); if (seq.slice(1, -1).every((m) => m >= LOW && m <= HIGH)) out.push({ seq, cost: x.cost }); }
    if (memo.size > 80000) memo = new Map();
    memo.set(own, out); return out;
  }
  function search(from, to, n, dev, sym) {
    const root = D().rootOf(sym);
    const scale = scaleOf(sym), ct = tones(sym), out = [], chrom = CHROMATIC[dev] == null ? 3 : CHROMATIC[dev], leaps = REACH[dev] || 5;
    const walk = (seq, cost, big) => {
      const i = seq.length, last = seq[i - 1];
      if (i === n) {
        const j = Math.abs(to - last); if (j > leaps) return;
        const all = seq.concat(to); if (device(all) !== dev) return;
        const d = all.slice(1).map((x, k) => x - all[k]);
        out.push({ seq: all, cost: cost + (j > 5 ? 0.4 : 0) - Math.min(1.2, 0.5 * Math.log2(1 + (shapes[dev + ':' + d.join(',')] || 0))) });
        return;
      }
      for (let m = last - leaps; m <= last + leaps; m++) {
        const wide = Math.abs(m - last) > 5; if (wide && big) continue;                       // one wide leap at most
        if (Math.abs(to - m) > (dev === 'leap + step back' && (big || wide) ? 5 : leaps) * (n - i)) continue;
        const iv = mod(m - root, 12), on = n % 2 === i % 2;       // on: a note on the beat, counted back from the target
        let c = ct.includes(iv) ? 0 : scale.includes(iv) ? (on ? 0.35 : 0.1) : chrom + (on ? 0.35 : 0);
        if (c > 2) continue;
        if (m === last && dev !== 'repeated note') c += 0.8;
        if (wide) c += 0.3;
        walk(seq.concat(m), cost + c, big || wide);
      }
    };
    if (n >= 1) walk([from], 0);
    out.sort((a, b) => a.cost - b.cost); out.length = Math.min(out.length, 24);
    return out;
  }

  function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  const chordAt = (chords, b) => { let c = chords[0]; for (const x of chords) { if (x[1] <= b + 1e-6) c = x; else break; } return c; };

  // the plan of a line: skeleton points {b beat, sym chord heard there, change} two beats apart; timing 'early' lands half a beat
  // before each change, 'late' one beat after it
  function points(chords, end, timing) {
    const pts = [], change = (b) => b > 0 && chords.some((c) => Math.abs(c[1] - b) < 1e-6) && chordAt(chords, b)[0] !== chordAt(chords, b - 0.5)[0];
    const last = Math.max(...chords.map((c) => c[1])) === 0 ? end - 4 : Math.max(end - 4, 0);
    for (let b = 0; b <= last + 1e-6; b += 2) {
      const sym = chordAt(chords, b)[0], ch = change(b);
      if (timing === 'early' && ch) pts.push({ b: b - 0.5, sym, change: true });
      else if (timing === 'late' && ch) { pts.push({ b, sym: chordAt(chords, b - 0.5)[0], hold: true }); pts.push({ b: b + 1, sym, change: true }); }
      else pts.push({ b, sym, change: ch });
    }
    return pts;
  }

  // a line through the points. o: {devs: allowed devices for every gap (a list, or one list per gap), land: wanted degrees
  // at the changes (semitones above the root by chord quality), seed}
  function line(pts, o) {
    const rand = rng(o.seed || 1), per = Array.isArray(o.devs[0]) ? o.devs : null;
    const cand = pts.map((p) => {
      const root = D().rootOf(p.sym), q = D().quality(p.sym), ct = tones(p.sym), g = D().GUIDE[q], want = p.change && o.land ? o.land(q, p.sym) : null, list = [];
      for (let m = 53; m <= 74; m++) {
        const iv = mod(m - root, 12);
        if (p.fix != null ? m !== p.fix : want != null ? iv !== want : !ct.includes(iv)) continue;
        list.push({ m, c: Math.abs(m - 64) * 0.05 + (want != null || !p.change ? 0 : g.includes(iv) ? 0 : 0.7) + (iv === 0 && !p.change ? 0.2 : 0) + rand() * 1.1 });
      }
      if (p.fix != null && !list.length) list.push({ m: p.fix, c: 0 });
      return list.sort((a, b) => a.c - b.c).slice(0, 6);
    });
    const best = [cand[0].map((x) => ({ m: x.m, c: x.c, from: null, cell: null }))];
    for (let i = 1; i < pts.length; i++) {
      const gap = pts[i].b - pts[i - 1].b, n = Math.max(1, Math.min(4, Math.round(pts[i - 1].change && gap > 2 ? 4 : gap * 2))), devs = per ? per[i - 1] : o.devs;
      const jit = devs.map(() => rand() * (devs.length > 1 ? 1.4 : 0));
      best.push(cand[i].map((x) => {
        let top = null;
        best[i - 1].forEach((p) => {
          if (!p || Math.abs(p.m - x.m) > 9) return;
          devs.forEach((dev, k) => {
            const c0 = cells(p.m, x.m, n, dev, pts[i - 1].sym); if (!c0.length) return;
            const c = p.c + x.c + c0[0].cost + jit[k] + (p.m === x.m ? 0.5 : 0) + (p.from && p.from.m === x.m ? 0.5 : 0);   // a line that goes somewhere
            if (!top || c < top.c) top = { m: x.m, c, from: p, cell: c0[Math.floor(rand() * rand() * Math.min(3, c0.length))], dev, n };
          });
        });
        return top;
      }).filter(Boolean));
      if (!best[i].length) return null;
    }
    let p = best[best.length - 1].reduce((a, b) => (b.c < a.c ? b : a)); const path = [];
    for (; p; p = p.from) path.unshift(p);
    const notes = [], skel = [], cellList = [];
    path.forEach((x, i) => {
      if (i) {
        const mid = x.cell.seq.slice(1, -1), k = mid.length;
        mid.forEach((m, j) => notes.push([m, pts[i].b - (k - j) * 0.5, 0.5]));
        cellList.push([skel[i - 1], notes.length, x.dev]);
      }
      skel.push(notes.length); notes.push([x.m, pts[i].b, 0.5]);
    });
    lengths(notes); return { notes, skel, cells: cellList, cost: path[path.length - 1].c };
  }
  // every note lasts to the next one; the last one two beats
  function lengths(notes) { notes.forEach((n, i) => { n[2] = i + 1 < notes.length ? Math.max(0.25, notes[i + 1][1] - n[1]) : 2; }); return notes; }

  function finger(notes, chords) {
    const f = D().finger(notes.map((n) => [n[0], n[1], n[2]]), chords.map((c) => [c[0], c[1], c[2], 0]));
    return notes.map((n, i) => [n[0], n[1], n[2], f[i][0], f[i][1]]);
  }

  // ---- joining licks: the gaps of a chorus filled with connecting lines, from the last note of one lick to the first of the next ----
  const JOIN = ['scale step', 'arpeggio', 'enclosure', 'chromatic passing', 'digital pattern', 'neighbor'];
  const spots = (m) => [64, 59, 55, 50, 45, 40].map((o, s) => [s + 1, m - o]).filter((x) => x[1] >= 1 && x[1] <= 15);
  // frets for a joining line: one hand position as close as possible to the licks on both sides
  function near(notes, chords, hands) {
    let best = null;
    for (let p = 1; p <= 11; p++) {
      const f = notes.map((n) => spots(n[0]).find((x) => x[1] >= p && x[1] <= p + 4)); if (f.some((x) => !x)) continue;
      const c = hands.reduce((s, h) => s + Math.abs(h - p), 0) + (hands.length ? 0 : Math.abs(p - 5)); if (!best || c < best.c) best = { c, f };
    }
    if (best) return notes.map((n, i) => [n[0], n[1], n[2], best.f[i][0], best.f[i][1], 1]);
    return finger(notes, chords).map((n) => n.concat(1));
  }
  // notes: the licks in place, in order, tag: which lick each belongs to; [from, to) the beats to fill
  function join(notes, tag, chords, bpb, from, to, seed) {
    const out = notes.map((n) => n.slice()), hand = (list) => (list.length ? [Math.min(...list.map((n) => n[4]))] : []);
    const gaps = [], n = notes.length;
    for (let i = 0; i <= n; i++) if (i === 0 || i === n || tag[i] !== tag[i - 1]) gaps.push([i ? i - 1 : null, i < n ? i : null]);
    gaps.forEach(([l, r], gi) => {
      const a = l == null ? from : notes[l][1], z = r == null ? to : notes[r][1]; if (z - a < 1.4) return;
      const at = (b) => chordAt(chords, b + 0.01)[0], pts = l == null ? [] : [{ b: a, sym: at(a), fix: notes[l][0] }], phrase = 4 * bpb;
      for (let bar = Math.floor(a / bpb) * bpb; bar < z; bar += bpb) for (let k = 0; k < bpb; k += 2) {
        const b = bar + k; if (b < a + (l == null ? -1e-6 : 0.9) || b > z - 0.9) continue;
        const sym = at(b), change = b > 0 && sym !== at(b - 0.5);
        pts.push({ b, sym, change, rest: z - a > 2 * bpb && (b - from) % phrase >= phrase - 2 - 1e-6 });        // breathe every four bars
      }
      if (r != null) pts.push({ b: z, sym: at(z), fix: notes[r][0] });
      if (pts.length < 2) return;
      const got = line(pts, { devs: JOIN, seed: seed + gi * 7919 }); if (!got) return;
      const keep = [];
      got.notes.forEach((x, i) => {
        const k = got.skel.filter((s) => s <= i).length - 1, on = got.skel[k] === i;
        if ((on && pts[k].fix != null) || (!on && pts[k].rest)) return;
        keep.push([x[0], x[1], on && pts[k].rest ? 1 : x[2]]);
      });
      if (!keep.length) return;
      const last = keep[keep.length - 1]; if (r == null) last[2] = Math.min(last[2], to - last[1]);
      if (l != null) out[l][2] = Math.min(Math.max(out[l][2], 0.4), keep[0][1] - a);
      near(keep, chords, hand(l == null ? [] : notes.slice(Math.max(0, l - 3), l + 1)).concat(hand(r == null ? [] : notes.slice(r, r + 4)))).forEach((x) => out.push(x));
    });
    return out.sort((x, y) => x[1] - y[1]);
  }

  // other ways to fill one gap of a phrase: the devices that work between two fixed notes
  function options(from, to, n, sym, devs) { return devs.filter((d) => cells(from, to, n, d, sym).length); }

  return { device, scaleOf, tones, learn, cells, points, line, lengths, finger, options, join, chordAt };
})();
