// Rhythm notation under the tab, shared by the lick page and the master solos: note values, dots, ties over the beat
// and the bar line, beams, flags, tuplets and rests.
//   plan(notes, bpb, startB, endB)  notes [[pitch, beat, length], ...] -> { pos, items, tuplets }
//   draw(plan, a, b, geo)           svg for beats a..b; geo { x(beat), y(i), fret(i), yB, yR, left, right }
window.JBRhythm = (function () {
  'use strict';
  const EPS = 1e-6;
  const near = (a, b) => Math.abs(a - b) < 1e-4;
  const mod = (a, n) => ((a % n) + n) % n;

  // the plain grid (parts per beat) that a beat's note starts sit on, or 0
  function grid(fr) {
    for (const d of [1, 2, 4, 3, 6, 8, 5, 7]) if (fr.every((f) => Math.abs(f * d - Math.round(f * d)) < 0.04)) return d;
    return 0;
  }
  // notes (in order) onto slots 0..d-1 of a beat, one note per slot, least total distance
  function fit(fr, d) {
    const n = fr.length;
    if (n > d) return null;
    const INF = 1e9, cost = Array.from({ length: n + 1 }, () => new Array(d + 1).fill(INF)), from = Array.from({ length: n + 1 }, () => new Array(d + 1).fill(-1));
    for (let s = 0; s <= d; s++) cost[0][s] = 0;
    for (let j = 1; j <= n; j++) for (let s = j; s <= d; s++) {
      // note j-1 sits in slot s-1, the previous note somewhere before it
      let bestP = INF, arg = -1;
      for (let p = j - 1; p <= s - 1; p++) if (cost[j - 1][p] < bestP) { bestP = cost[j - 1][p]; arg = p; }
      if (j === 1) { bestP = 0; arg = 0; }
      cost[j][s] = bestP + Math.abs(fr[j - 1] - (s - 1) / d); from[j][s] = arg;
    }
    let s = -1, b = INF;
    for (let q = n; q <= d; q++) if (cost[n][q] < b) { b = cost[n][q]; s = q; }
    const sl = new Array(n);
    for (let j = n; j >= 1; j--) { sl[j - 1] = s - 1; s = from[j][s]; }
    return sl;
  }
  // Transcriber's rhythm: a beat whose notes sit on an odd grid is re-read on the nearest plain one (16ths, 8th
  // triplets or 8ths) when every note still gets its own slot. Real quintuplets, sextuplets and 32nds stay.
  function readBeat(fr) {
    const d = grid(fr);
    if ([1, 2, 3, 4].includes(d)) return { d, sl: fr.map((f) => Math.round(f * d)) };
    const tryAll = (ds, limit) => {
      let best = null;
      for (const q of ds) {
        const sl = fit(fr, q); if (!sl) continue;
        const off = fr.map((f, j) => Math.abs(f - sl[j] / q)), err = off.reduce((x, y) => x + y, 0);
        if (Math.max(...off) <= limit && (!best || err < best.err - 1e-9)) best = { err, d: q, sl };
      }
      return best;
    };
    // a very fast run is written as one even group (9, 10, 11 ... to the beat), after a rest if it starts late
    const run = (f) => {
      const n = f.length, d = Math.max(n, Math.round(n / (1 - f[0]))); if (n < 7 || d > 16) return null;
      const sl = f.map((_, j) => d - n + j);
      return Math.max(...f.map((q, j) => Math.abs(q - sl[j] / d))) <= 0.16 ? { d, sl } : null;
    };
    return tryAll([4, 3, 2], 0.21) || (d ? { d, sl: fr.map((f) => Math.round(f * d)) } : tryAll([6, 8, 5, 7], 0.09) || run(fr) || tryAll([8, 12, 16, 24, 32], 1));
  }
  function byBeat(notes) {
    const m = new Map();
    notes.forEach((n, i) => { const k = Math.floor(n[1] + EPS); if (!m.has(k)) m.set(k, []); m.get(k).push(i); });
    return m;
  }
  // the starts as read, for drawing notes where the rhythm puts them
  function simplify(notes) {
    const pos = notes.map((n) => n[1]);
    byBeat(notes).forEach((ids, k) => { const r = readBeat(ids.map((i) => notes[i][1] - k)); ids.forEach((i, j) => { pos[i] = k + r.sl[j] / r.d; }); });
    return pos;
  }

  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  function plan(notes, bpb, startB, endB) {
    const pos = notes.map((n) => n[1]), div = new Map();
    byBeat(notes).forEach((ids, k) => { const r = readBeat(ids.map((i) => notes[i][1] - k)); div.set(k, r.d); ids.forEach((i, j) => { pos[i] = k + r.sl[j] / r.d; }); });
    const D = (k) => div.get(k) || 1;
    const mid = bpb === 4 ? 2 : bpb === 6 || bpb === 5 ? 3 : 0;
    // ---- where each note ends on paper ----
    const spans = [];
    notes.forEach((n, i) => {
      const p = pos[i], next = i + 1 < notes.length ? Math.min(pos[i + 1], endB) : endB, k = Math.floor(p + EPS);
      if (p < startB - EPS || p >= endB - EPS) return;
      let end = next;
      if (next > k + 1 + EPS) {                      // the next note is in a later beat: the sounding length decides
        const want = p + Math.max(n[2], 1 / D(k));
        const cand = [next, k + 1];
        if (D(k) > 1) for (let s = 1; s <= D(k); s++) if (k + s / D(k) > p + EPS && (D(k) === 2 || D(k) === 4 || D(k) === 3)) cand.push(k + s / D(k));
        if (D(k) === 1) cand.push(k + 0.5);
        for (let b = k + 1; b <= next + EPS; b++) { cand.push(b); if (b + 0.5 < next - EPS && [1, 2, 4].includes(D(b)) && b + 0.5 - want < 0.3) cand.push(b + 0.5); }
        let best = 1e9;
        cand.forEach((c) => {
          if (c > next + EPS || c <= p + EPS) return;
          const cost = Math.abs(c - want) - (near(c, next) ? 0.35 : near(c, Math.round(c)) ? 0.2 : 0);
          if (cost < best - 1e-9) { best = cost; end = c; }
        });
      }
      spans.push([p, end, i]);
    });
    // rests fill what is left
    const all = []; let at = startB;
    spans.forEach((s) => { if (s[0] > at + 1e-4) all.push([at, s[0], -1]); all.push(s); at = s[1]; });
    if (at < endB - 1e-4) all.push([at, endB, -1]);

    // ---- cut at the beats ----
    const items = [], cuts = new Map();                // beat -> cut points, to find its grid
    const addCut = (k, f) => { if (!cuts.has(k)) cuts.set(k, []); cuts.get(k).push(f); };
    all.forEach(([a, b]) => { [a, b].forEach((q) => { const k = Math.floor(q + EPS); if (q - k > 1e-4) addCut(k, q - k); }); });
    const real = new Map();                            // smallest grid that holds every cut of the beat
    cuts.forEach((fs, k) => {
      let d = [2, 4, 3, 6, 8, 5, 7, 9, 10, 11, 12, 13, 14, 15, 16, 24, 32].find((q) => fs.every((f) => Math.abs(f * q - Math.round(f * q)) < 0.01)) || D(k);
      real.set(k, d);
    });
    const G = (k) => real.get(k) || 1;
    const even = (k) => G(k) <= 2;
    const push = (o) => items.push(Object.assign({ k: Math.floor(o.p + EPS) }, o));
    // a length in beats as printed values: [length, flags, dotted, hollow]
    const longVal = (len) => ({ 1: [0, 0, 0], 1.5: [0, 1, 0], 2: [0, 0, 2], 3: [0, 1, 2], 4: [0, 0, 4] }[len]);
    all.forEach(([a, b, i]) => {
      const mine = []; let p = a;
      const put = (len, fl, dot, hollow, extra) => { mine.push(Object.assign({ p, len, fl, dot, hollow, i }, extra)); p += len; };
      while (p < b - 1e-4) {
        const k = Math.floor(p + EPS), f = p - k, bar = Math.floor((k + EPS) / bpb) * bpb, inBar = k - bar, left = Math.min(b, bar + bpb) - p;
        if (f < 1e-4) {
          p = k;
          const whole = Math.floor(left + EPS);
          if (i < 0 && whole >= 1) {                   // rests: whole bar, half bar on 1 or 3, else quarters
            if (inBar === 0 && whole >= bpb) { put(bpb, 0, 0, 0, { rest: 'w' }); continue; }
            if (whole >= 2 && bpb === 4 && inBar % 2 === 0) { put(2, 0, 0, 0, { rest: 'h' }); continue; }
            put(1, 0, 0, 0, { rest: 'q' }); continue;
          }
          if (i >= 0 && whole >= 1) {
            // dotted quarter when it does not hide the middle of the bar
            if (whole === 1 && near(left, 1.5) && even(k + 1) && !(mid && inBar + 1 === mid)) { put(1.5, ...longVal(1.5)); continue; }
            const w = Math.min(4, whole); put(w, ...longVal(w)); continue;
          }
        } else if (i >= 0 && near(f, 0.5) && even(k) && left > 0.5 + 1e-4 && !(mid && inBar + 1 === mid)) {
          // off the beat: a quarter or dotted quarter on the "&", unless it hides the middle of the bar
          if (near(left, 1) && even(k + 1)) { put(1, ...longVal(1)); continue; }
          if (near(left, 1.5)) { put(1.5, ...longVal(1.5)); continue; }
        }
        // inside one beat, in parts of its grid
        const d = G(k), pw = 2 ** Math.floor(Math.log2(d) + EPS);
        let s = Math.round(f * d); const e = Math.round((Math.min(b, k + 1) - k) * d);
        if (e <= s) break;
        while (s < e) {
          let u = 1;
          for (const v of [1, 2, 3, 4, 6, 8, 12, 16, 24]) if (v <= e - s && !(i < 0 && (v % 3 === 0 || (d === pw && s % v)))) u = v;
          const base = u % 3 === 0 ? u / 3 * 2 : u, val = base / pw;
          p = k + s / d;
          put(u / d, Math.max(0, Math.round(-Math.log2(val))), u % 3 === 0 ? 1 : 0, 0, i < 0 ? { rest: 'f' } : null);
          s += u;
        }
        p = k + e / d;
      }
      mine.forEach((o, j) => { if (i >= 0) { o.cont = j > 0; o.tie = j + 1 < mine.length; } push(o); });
    });
    const tuplets = [];
    real.forEach((d, k) => { if (d & (d - 1)) tuplets.push([k, d]); });
    return { pos, items, tuplets };
  }

  function draw(pl, a, b, geo) {
    const { x, y, yB, yR } = geo, out = [], r1 = (v) => Math.round(v * 10) / 10;
    const its = pl.items.filter((o) => o.p >= a - EPS && o.p < b - EPS);
    const dotAt = (xx, yy) => out.push(`<circle class="restdot" cx="${r1(xx)}" cy="${yy}" r="1.8"/>`);
    const beats = new Map();
    its.forEach((o, n) => {
      const xx = x(o.p), prev = pl.items[pl.items.indexOf(o) - 1];
      if (o.rest) {
        const cx = o.rest === 'w' ? (x(o.p) + x(o.p + o.len)) / 2 : xx + (o.rest === 'f' ? 0 : 3);
        if (o.rest === 'w' || o.rest === 'h') out.push(`<path class="restbar" d="M${r1(cx - 7)} ${yR + 10}h14v${o.rest === 'w' ? 5 : -5}h-14z"/><line class="stem" x1="${r1(cx - 11)}" x2="${r1(cx + 11)}" y1="${yR + 10}" y2="${yR + 10}"/>`);
        else if (o.rest === 'q' || o.fl === 0) out.push(`<path class="rest" d="M${r1(cx - 2)} ${yR} l5 6 l-5 6 l5 6 m-1 0 c-5 -3 -6 4 -1 6"/>`);
        else {
          let d = `M${r1(cx + 4)} ${yR + 4} L${r1(cx - 1)} ${yR + 22}`;
          for (let j = 0; j < o.fl; j++) d += ` M${r1(cx - 3 - j * 1.6)} ${yR + 5 + j * 5} q3 3 ${r1(6.6 - j * 0.2)} -1`;
          out.push(`<path class="rest" d="${d}"/>`);
          for (let j = 0; j < o.fl; j++) out.push(`<circle class="restdot dim" cx="${r1(cx - 3 - j * 1.6)}" cy="${yR + 5 + j * 5}" r="1.8"/>`);
        }
        if (!beats.has(o.k)) beats.set(o.k, []); beats.get(o.k).push(o); return;
      }
      const top = y(o.i) + 9;
      if (o.hollow !== 4) out.push(`<line class="stem" x1="${r1(xx)}" y1="${top}" x2="${r1(xx)}" y2="${yB}"/>`);
      if (o.hollow) out.push(`<circle class="hollow" cx="${r1(xx)}" cy="${o.hollow === 4 ? yB - 4 : yB}" r="3.6"/>`);
      if (o.dot) dotAt(xx + (o.hollow ? 8 : 5), yB - (o.fl > 1 ? 3 : 4) - (o.fl > 1 ? (o.fl - 1) * 6 : 0));
      if (o.cont) {
        // tied over: the fret again in brackets, with the tie from the note before (or from the row's edge)
        const x0 = prev && prev.p >= a - EPS ? x(prev.p) : geo.left - 12, yy = y(o.i) + 7;
        out.push(`<text class="tied" x="${r1(xx)}" y="${y(o.i) + 4}">(${geo.fret(o.i)})</text>`);
        out.push(`<path class="tie" d="M${r1(x0 + 6)} ${yy} Q${r1((x0 + xx) / 2)} ${yy + 8} ${r1(xx - 6)} ${yy}"/>`);
      }
      if (o.tie && n === its.length - 1) { const yy = y(o.i) + 7; out.push(`<path class="tie" d="M${r1(xx + 6)} ${yy} Q${r1((xx + geo.right) / 2 + 3)} ${yy + 8} ${r1(geo.right + 4)} ${yy + 3}"/>`); }
      if (!beats.has(o.k)) beats.set(o.k, []); beats.get(o.k).push(o);
    });
    // ---- beams inside a beat, flags on single notes ----
    beats.forEach((os, k) => {
      let run = [], groups = 0;
      const flush = () => {
        if (!run.length) return;
        groups++;
        const xs = run.map((o) => x(o.p));
        if (run.length === 1) { for (let l = 0; l < run[0].fl; l++) out.push(`<path class="flag" d="M${r1(xs[0])} ${yB - l * 6} l9 -8"/>`); } else {
          for (let l = 1; l <= 4; l++) {
            const yy = yB - (l - 1) * 6;
            run.forEach((o, r) => {
              if (o.fl < l) return;
              if (run[r + 1] && run[r + 1].fl >= l) out.push(`<line class="beam" x1="${r1(xs[r])}" y1="${yy}" x2="${r1(xs[r + 1])}" y2="${yy}"/>`);
              else if (l > 1 && !(r > 0 && run[r - 1].fl >= l)) out.push(`<line class="beam" x1="${r1(xs[r])}" y1="${yy}" x2="${r1(xs[r] + (r > 0 ? -8 : 8))}" y2="${yy}"/>`);
            });
          }
        }
        run = [];
      };
      os.forEach((o) => { if (!o.rest && o.fl > 0) run.push(o); else { flush(); if (!run.length) groups += 1; } });
      flush();
      const t = pl.tuplets.find((q) => q[0] === k);
      if (t) {
        const x0 = x(os[0].p), x1 = x(os[os.length - 1].p), cx = (x0 + x1) / 2, yy = yB + 13;
        out.push(`<text class="tup" x="${r1(cx)}" y="${yy}">${t[1]}</text>`);
        if (groups > 1 && x1 - x0 > 24) out.push(`<path class="tupb" d="M${r1(x0 - 3)} ${yy - 9}v5H${r1(cx - 8)}M${r1(cx + 8)} ${yy - 4}H${r1(x1 + 3)}v-5"/>`);
      }
    });
    return out.join('');
  }

  return { grid, simplify, plan, draw };
})();
