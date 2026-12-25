// From guitar sound to notes: a one-note-at-a-time pitch tracker (YIN), note starts from the pick attack or a change of
// pitch, and the reading of the times as jazz rhythm. Pure logic, no audio nodes, no drawing.
//   const t = JBPitch.tracker(sampleRate); t.push(Float32Array); t.notes() -> [{m, on, off, peak}] in seconds
//   JBPitch.quantize(notes, {t0, spb, swing, bpb, lag}) -> {notes: [[pitch, beat, length]], lag}
window.JBPitch = (function () {
  'use strict';
  const LO = 75, HI = 1250;                 // a little under the low E, a little over fret 22

  function tracker(sr) {
    const dec = Math.max(1, Math.round(sr / 12000)), fs = sr / dec, hop = Math.round(fs * 0.005), tMax = Math.ceil(fs / LO) + 2, tMin = Math.max(4, Math.floor(fs / HI)), W = tMax + 40;
    const need = W + tMax + 2;
    const buf = new Float32Array(need * 4); let fill = 0, used = 0;       // used: decimated samples dropped from the front of buf
    // low-pass before leaving samples out: a short windowed sinc
    const N = dec * 8 + 1, fir = new Float32Array(N); let sum = 0;
    for (let i = 0; i < N; i++) { const x = (i - (N - 1) / 2) / dec, s = x === 0 ? 1 : Math.sin(Math.PI * x * 0.9) / (Math.PI * x * 0.9); fir[i] = s * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (N - 1))); sum += fir[i]; }
    for (let i = 0; i < N; i++) fir[i] /= sum;
    const hist = new Float32Array(N * 2); let hp = 0, ph = 0;
    const F = [];                           // frames: [midi or 0, level in dB, clearness]
    const d = new Float32Array(tMax + 2);
    let floor = 1e-4;

    function frame() {
      // level over the first 10 ms, so an attack shows at its own time
      const n10 = hop * 2; let e = 0; for (let i = 0; i < n10; i++) e += buf[i] * buf[i];
      const rms = Math.sqrt(e / n10), db = 20 * Math.log10(rms + 1e-7);
      let mi = 0, clear = 0;
      if (rms > floor) {
        let run = 0, tau = -1; d[0] = 1;
        for (let t = 1; t <= tMax; t++) {
          let s = 0; for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + t]; s += x * x; }
          run += s; d[t] = run > 0 ? s * t / run : 1;
        }
        let low = 1, at = -1;
        for (let t = tMin; t <= tMax - 1; t++) {
          if (d[t] < low) { low = d[t]; at = t; }
          if (tau < 0 && d[t] < 0.15 && d[t] <= d[t + 1]) { tau = t; break; }
        }
        if (tau < 0 && low < 0.35) tau = at;
        if (tau > 0 && tau < tMax) {
          const a = d[tau - 1], b = d[tau], c = d[tau + 1], q = a - 2 * b + c, off = q > 0 ? Math.max(-1, Math.min(1, 0.5 * (a - c) / q)) : 0;
          mi = 69 + 12 * Math.log2(fs / (tau + off) / 440); clear = 1 - b;
        }
      }
      F.push([mi, db, clear]);
    }
    function push(x) {
      for (let i = 0; i < x.length; i++) {
        hist[hp] = hist[hp + N] = x[i]; hp = (hp + 1) % N;
        if (++ph < dec) continue; ph = 0;
        let s = 0; for (let k = 0; k < N; k++) s += hist[hp + k] * fir[k];
        buf[fill++] = s;
        if (fill >= need) { frame(); buf.copyWithin(0, hop, fill); fill -= hop; used += hop; }
      }
    }
    const secs = (i) => (i * hop - (N - 1) / 2 / dec) / fs;

    // frames -> notes. from: leave out everything before this second
    function notes(from) {
      const n = F.length, out = []; if (n < 6) return out;
      const start = Math.max(0, Math.floor((from || 0) * fs / hop) - 10);
      let top = -120; for (let i = 0; i < n; i++) if (F[i][0] > 0 && F[i][1] > top) top = F[i][1];   // your loudest note so far: a quiet stretch is not turned up
      const gate = Math.max(-62, top - 38);
      // attacks: the level jumps over what it was just before
      const hit = new Uint8Array(n); let last = -99;
      for (let i = start + 2; i < n - 2; i++) {
        let was = 1e9; for (let k = Math.max(start, i - 7); k < i - 1; k++) was = Math.min(was, F[k][1]);
        let prev = -1e9; for (let k = Math.max(start, i - 7); k < i - 1; k++) prev = Math.max(prev, F[k][1]);
        const now = Math.max(F[i][1], F[i + 1][1]);
        if (now > gate && now - was > 6 && now - prev > 2.5 && i - last > 11) { hit[i] = 1; last = i; }
      }
      // steady stretches of one pitch, cut at attacks
      let cur = null;
      const close = (end) => { if (cur) { cur.end = end; if (cur.n >= 5) out.push(cur); cur = null; } };
      let odd = 0, oddP = 0, quiet = 0;
      for (let i = start; i < n; i++) {
        const [mi, db] = F[i], voiced = mi > 0 && db > gate, p = Math.round(mi);
        if (hit[i]) { close(i); cur = { at: i, p: null, h: {}, n: 0, peak: db, hit: true }; odd = 0; quiet = 0; }
        if (!voiced) { if (++quiet > 8) { close(i - 8); odd = 0; } continue; }
        quiet = 0;
        if (!cur) { cur = { at: i, p: null, h: {}, n: 0, peak: db, hit: false }; odd = 0; }
        cur.peak = Math.max(cur.peak, db);
        if (cur.p != null && Math.abs(mi - cur.p) > 0.7) {
          if (p === oddP) odd++; else { odd = 1; oddP = p; }
          if (odd >= 8) { const at = i - odd + 1; close(at); cur = { at, p, h: { [p]: odd }, n: odd, peak: db, hit: false }; odd = 0; }
          continue;
        }
        odd = 0;
        cur.h[p] = (cur.h[p] || 0) + 1; cur.n++;
        if (cur.n >= 4) cur.p = +Object.keys(cur.h).reduce((a, b) => (cur.h[b] > cur.h[a] ? b : a));
      }
      close(n);
      const res = [];
      out.forEach((c) => {
        const m = +Object.keys(c.h).reduce((a, b) => (c.h[b] > c.h[a] ? b : a)), b = res[res.length - 1];
        // the same pitch again without an attack is still the same note; an octave flicker in a dying note is not a new one
        if (b && !c.hit && c.at - b.endF < 12 && (b.m === m || (Math.abs(b.m - m) % 12 === 0 && c.peak < b.peak - 6))) { b.endF = c.end; b.off = secs(c.end); return; }
        if (m < 38 || m > 89) return;
        // two strings ringing together for a moment read as a wrong pitch: the note that stays is the one that was picked
        if (b && !c.hit && b.hit && c.at - b.endF < 4 && b.endF - b.at < 18 && c.end - c.at > b.endF - b.at) { Object.assign(b, { m, off: secs(c.end), endF: c.end, peak: Math.max(b.peak, c.peak) }); return; }
        res.push({ m, at: c.at, on: secs(c.at), off: secs(c.end), endF: c.end, peak: c.peak, hit: c.hit });
      });
      // crumbs: very short and much softer than what stands around them
      return res.filter((x, i) => { const near = Math.max(...[res[i - 1], res[i + 1]].filter(Boolean).map((y) => y.peak), -120); return x.off - x.on >= 0.04 && !(x.off - x.on < 0.07 && !x.hit && x.peak < near - 8) && x.peak > near - 26; });
    }
    return { push, notes, frames: F, get time() { return secs(F.length); } };
  }

  // ---------- rhythm ----------
  // a beat read as a quarter, (swung) eighths, triplets or sixteenths
  function grids(sw) {
    return [{ c: 0, s: [[0, 0], [sw, 0.5]] }, { c: 0.1, s: [[0, 0], [1 / 3, 1 / 3], [2 / 3, 2 / 3]] }, { c: 0.13, s: [[0, 0], [0.25, 0.25], [0.5, 0.5], [0.75, 0.75]] }];
  }
  function readBeat(fr, G) {
    let best = null;
    G.forEach((g) => {
      // notes in order onto rising slots
      const n = fr.length, S = g.s; if (n > S.length) return;
      const go = (i, from, cost, put) => {
        if (i === n) { const c = cost + g.c * (n > 0 ? 1 : 0); if (!best || c < best.c) best = { c, put: put.slice() }; return; }
        for (let k = from; k <= S.length - (n - i); k++) go(i + 1, k + 1, cost + Math.abs(fr[i] - S[k][0]), put.concat(S[k][1]));
      };
      go(0, 0, 0, []);
    });
    return best;
  }
  function quantize(list, o) {
    const G = grids(o.swing || 0.5), spb = o.spb;
    // the first note of a take, played a little ahead of bar 1, belongs to bar 1 (unless you really played into it)
    const at0 = (x) => (x.on - o.t0 - (o.lag == null ? 0.03 : o.lag)) / spb;
    const i0 = o.start ? list.findIndex((x, i) => { const b = at0(x); return b > -0.36 && b < 0 && (!i || at0(list[i - 1]) < b - 1) && (i + 1 === list.length || at0(list[i + 1]) > 0.25); }) : -1;
    const read = (lag) => {
      const beats = new Map(); let cost = 0;
      list.forEach((x, i) => { const b = (x.on - o.t0 - lag) / spb, k = Math.floor(b + (o.start && i === i0 ? 0.3 : 0.16)); if (!beats.has(k)) beats.set(k, []); beats.get(k).push([i, b - k]); });
      const pos = new Array(list.length).fill(null);
      beats.forEach((v, k) => {
        // more notes than any grid holds: the shortest ones go
        while (v.length > 4) v.splice(v.reduce((a, x, j) => (list[x[0]].off - list[x[0]].on < list[v[a][0]].off - list[v[a][0]].on ? j : a), 0), 1);
        const r = readBeat(v.map((x) => x[1]), G); cost += r.c; v.forEach((x, j) => { pos[x[0]] = k + r.put[j]; });
      });
      return { pos, cost: cost / Math.max(1, list.length) };
    };
    // how late everything arrives (sound card and hands): the shift that makes the rhythm read best, near the usual one
    const base = o.lag == null ? 0.03 : o.lag; let lag = base, got = read(base);
    if (!o.fixed && list.length >= 4) {
      const span = Math.min(0.06, spb * 0.2); let top = got.cost;
      for (let q = -span; q <= span + 1e-9; q += 0.005) { const r = read(base + q), c = r.cost + Math.abs(q) * 0.5; if (c < top - 1e-9) { top = c; lag = base + q; got = r; } }
    }
    const notes = [];
    list.forEach((x, i) => { if (got.pos[i] != null) notes.push([x.m, got.pos[i], (x.off - x.on) / spb]); });
    notes.sort((a, b) => a[1] - b[1]);
    notes.forEach((n, i) => { const gap = i + 1 < notes.length ? notes[i + 1][1] - n[1] : 9; n[2] = gap - n[2] < 0.35 ? gap : Math.max(0.25, Math.min(gap, Math.round(n[2] * 2) / 2 || 0.25)); });
    return { notes, lag, cost: got.cost };
  }
  return { tracker, quantize };
})();
