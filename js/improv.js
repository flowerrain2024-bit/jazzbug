// Improvising over a whole tune: the guide-tone line, which licks fit where, and a chorus built from them.
// Pure logic, no drawing. Chords are [symbol, beat, beats] in the key being played; notes [pitch, beat, length, string, fret].
window.JBImprov = (function () {
  'use strict';
  const D = () => window.JBData;
  const OPEN = [64, 59, 55, 50, 45, 40];
  const mod = (a, n) => ((a % n) + n) % n;
  const same = (a, b) => a === b || (a === 'sus' && b === 'dom') || (a === 'dom' && b === 'sus');

  function chordAt(chords, b) { let c = chords[0]; for (const x of chords) { if (x[1] <= b + 1e-6) c = x; else break; } return c; }

  // ---- guide tones: the 3rd or 7th of every chord, each as close as possible to the one before ----
  function guide(chords, bpb) {
    const slots = [];
    chords.forEach((c) => {
      const last = slots[slots.length - 1];
      if (last && last.sym === c[0] && last.b % bpb && c[1] % bpb) { last.d += c[2]; return; }
      for (let b = c[1], end = c[1] + c[2]; b < end - 1e-6;) { const e = Math.min(end, (Math.floor(b / bpb + 1e-6) + 1) * bpb); slots.push({ sym: c[0], b, d: e - b }); b = e; }
    });
    let prev = null; const hist = [];
    slots.forEach((s, i) => {
      const r = D().rootOf(s.sym), q = D().quality(s.sym), tones = /^[A-G][b#♭♯]?(m?6|m69|69)/.test(s.sym) ? [q === 'min' ? 3 : 4, 9] : D().GUIDE[q];
      const cur = [];
      for (let m = 57; m <= 74; m++) {
        const iv = mod(m - r, 12); if (!tones.includes(iv)) continue;
        const own = Math.abs(m - 65) * 0.12;
        if (!prev) { cur.push({ m, iv, c: own, from: null }); continue; }
        const held = slots[i - 1].sym === s.sym;           // the same chord again: move to its other guide tone
        let best = null, bc = 1e9;
        prev.forEach((p) => { const c = p.c + (held ? (p.m === m ? 4 : Math.abs(p.m - m) * 0.3) : Math.abs(p.m - m)); if (c < bc) { bc = c; best = p; } });
        cur.push({ m, iv, c: bc + own, from: best });
      }
      hist.push(cur); prev = cur;
    });
    let p = prev.reduce((a, b) => (b.c < a.c ? b : a)); const out = [];
    for (let i = slots.length - 1; i >= 0; i--, p = p.from) out.unshift({ m: p.m, b: slots[i].b, d: slots[i].d, deg: D().degree(p.iv, D().quality(slots[i].sym)) });
    return out;
  }
  function guideLine(chords, bpb) {
    const g = guide(chords, bpb), f = D().finger(g.map((n) => [n.m, n.b, n.d]), chords.map((c) => [c[0], c[1], c[2], 0]));
    return { notes: g.map((n, i) => [n.m, n.b, n.d, f[i][0], f[i][1]]), deg: g.map((n) => n.deg) };
  }

  // ---- where a lick fits: from a bar line on, every beat it plays over has the same chord, moved to some key ----
  function outline(l) {
    if (l._out) return l._out;
    const main = l.chords.filter((c) => !c[3]), a = Math.min(...l.notes.map((n) => n[1])), z = Math.max(...l.notes.map((n) => n[1] + Math.min(n[2], 1)));
    const beats = [];
    for (let b = 0; b < z - 0.05; b++) { const c = chordAt(main, b); beats.push([D().rootOf(c[0]), D().quality(c[0])]); }
    return (l._out = { a, z, beats, root: main.length && main[0][1] <= 1e-6 ? beats[0] && beats[0][0] : null });
  }
  function placements(licks, chords, bpb, end) {
    const grid = []; for (let b = 0; b < end; b++) { const c = chordAt(chords, b); grid.push([D().rootOf(c[0]), D().quality(c[0])]); }
    const out = [];
    licks.forEach((l) => {
      if (l.beatsPerBar !== bpb) return;
      const o = outline(l); if (o.root == null) return;
      for (let p = 0; p < end; p += bpb) {
        if (p + o.a < 0 || p + o.z > end + 0.5) continue;
        const k = mod(grid[p][0] - o.root, 12);
        if (o.beats.every(([r, q], i) => p + i >= end || (mod(r + k, 12) === grid[p + i][0] && same(q, grid[p + i][1])))) out.push({ l, p, k, a: p + o.a, z: p + o.z });
      }
    });
    return out;
  }

  // a seeded random source, so a chorus can be built again the same
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

  const fitsIn = (x, lo, hi) => x.a >= lo + 0.4 && x.z <= hi - 0.4;
  // the best set of licks that do not overlap; weight(l) says how much a lick is wanted
  function choose(places, weight, seed) {
    const r = rng(seed), jit = new Map();
    const W = (l) => { if (!jit.has(l.id)) jit.set(l.id, weight(l) * (0.6 + r() * 0.8)); return jit.get(l.id); };
    const list = places.slice().sort((x, y) => x.z - y.z), best = [];
    list.forEach((x, i) => {
      let j = i - 1; while (j >= 0 && list[j].z > x.a - 0.4) j--;
      const v = (x.z - x.a) * W(x.l) + (j >= 0 ? best[j].v : 0);
      best.push(i && best[i - 1].v >= v ? { v: best[i - 1].v } : { v, take: true, j });
    });
    const picked = [];
    for (let i = list.length - 1; i >= 0;) { if (best[i].take) { picked.unshift(list[i]); i = best[i].j; } else i--; }
    // a lick already played earlier in the chorus gives way to another one that fits its place
    const used = new Set();
    picked.forEach((x, i) => {
      if (used.has(x.l.id)) {
        const alt = others(places, picked, i).filter((y) => !used.has(y.l.id) && !picked.some((q) => q.l === y.l) && y.z - y.a >= (x.z - x.a) * 0.5);
        if (alt.length) picked[i] = alt.reduce((p, q) => ((q.z - q.a) * W(q.l) > (p.z - p.a) * W(p.l) ? q : p));
      }
      used.add(picked[i].l.id);
    });
    return picked;
  }
  // what else could stand where lick i stands, between its neighbours
  function others(places, picked, i) {
    const x = picked[i], lo = i ? picked[i - 1].z : -9, hi = i + 1 < picked.length ? picked[i + 1].a : 1e9;
    return places.filter((y) => y.l !== x.l && y.a < x.z && y.z > x.a && fitsIn(y, lo, hi));
  }

  // a chorus: the chosen licks in place, guide tones in the bars between them
  function weave(picked, guideNotes, withGuide) {
    const notes = [], tag = [];
    picked.forEach((x, i) => {
      const v = D().view(x.l, mod(D().rootOf(x.l.key) + x.k, 12));
      v.notes.forEach((n, j) => { notes.push([n[0], n[1] + x.p, n[2], v.gtr[j][0], v.gtr[j][1]]); tag.push(i); });
    });
    if (withGuide) guideNotes.forEach((n) => {
      let a = n[1], z = n[1] + n[2];
      picked.forEach((x) => { if (x.a < z && x.z > a) { if (x.a > a + 0.95) z = Math.min(z, x.a); else a = Math.max(a, Math.ceil(x.z - 0.05)); } });
      if (z - a < 1.95) return;
      // on the string nearest to where the hand is
      const near = notes.reduce((q, m, i) => (tag[i] >= 0 && (!q || Math.abs(m[1] - a) < Math.abs(q[1] - a)) ? m : q), null) || n;
      let s = n[3], f = n[4];
      OPEN.forEach((o, i) => { const g = n[0] - o; if (g > 0 && g <= 15 && Math.abs(g - near[4]) < Math.abs(f - near[4])) { s = i + 1; f = g; } });
      notes.push([n[0], a, z - a, s, f]); tag.push(-1);
    });
    const order = notes.map((_, i) => i).sort((i, j) => notes[i][1] - notes[j][1]);
    return { notes: order.map((i) => notes[i]), tag: order.map((i) => tag[i]) };
  }

  // ---- the same road in other tunes: runs of bars with the same chords, moved to any key ----
  const beatsOf = (t) => t._beats || (t._beats = t.bars.map((bar) => { const o = []; bar.forEach(([s, d]) => { for (let i = 0; i < d; i++) o.push([D().rootOf(s), D().quality(s)]); }); return o; }));
  // the usual stand-ins count nearly as much as the same chord: VI7 for vi, ii for V, iii for I
  function close(r1, q1, r2, q2) {
    const d = mod(r2 - r1, 12), pair = (a, b) => (q1 === a && q2 === b), dom = (q) => q === 'dom' || q === 'sus', minor = (q) => q === 'min' || q === 'hd';
    if (!d) return same(q1, q2) ? 1 : (minor(q1) && dom(q2)) || (dom(q1) && minor(q2)) || pair('maj', 'dom') || pair('dom', 'maj') ? 0.75 : 0.4;
    if ((d === 7 && dom(q1) && minor(q2)) || (d === 5 && minor(q1) && dom(q2))) return 0.75;
    if ((d === 4 && pair('maj', 'min')) || (d === 8 && pair('min', 'maj'))) return 0.7;
    return 0;
  }
  // how alike n bars are, in the key that fits best
  function alike(a, ai, b, bi, n) {
    const x = beatsOf(a), y = beatsOf(b); let best = 0;
    for (let k = 0; k < 12; k++) {
      let hit = 0, tot = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < x[ai + i].length; j++) { tot++; const p = x[ai + i][j], q = y[bi + i][j]; if (q) hit += close(mod(p[0] + k, 12), p[1], q[0], q[1]); }
      best = Math.max(best, hit / tot);
    }
    return best;
  }
  // [{t, bar, n, hit}] the best place in every other tune for these bars; starting where a section starts, a little less will do
  function elsewhere(tunes, t, bar, n, least) {
    const out = [];
    tunes.forEach((u) => {
      if (u === t || u.beatsPerBar !== t.beatsPerBar) return;
      let top = null; const starts = new Set(u.sections.map((s) => s.bar));
      for (let i = 0; i + n <= u.bars.length; i++) { if (i % 2 && !starts.has(i)) continue; const h = alike(t, bar, u, i, n) + (starts.has(i) ? 0.001 : 0); if (h >= least - (starts.has(i) ? 0.1 : 0) && (!top || h > top.hit)) top = { t: u, bar: i, n, hit: h }; }
      if (top) out.push(top);
    });
    return out.sort((a, b) => b.hit - a.hit);
  }

  // the head for one time through the form: cut from the lead sheet where its chords agree best with the chart's
  // m {notes, chords, end} on its own timeline; form [first, last) beat of the chart. Null when it does not agree.
  function head(m, chords, form, bpb) {
    const L = form[1] - form[0], root = (list, b) => D().rootOf(chordAt(list, b)[0]);
    let best = null;
    const test = (from, len) => {
      let hit = 0; for (let b = 0; b < L; b++) if (root(chords, form[0] + b) === root(m.chords, from + (b % len))) hit++;
      if (!best || hit / L > best.hit + 0.02) best = { hit: hit / L, from, len };
    };
    for (let o = 0; o + L <= m.end + bpb + 1e-6; o += bpb) test(o, L);
    if (Math.abs(m.end * 2 - L) <= bpb) test(0, L / 2);
    if (!best || best.hit < 0.6) return null;
    const out = [];
    for (let k = 0; k * best.len < L; k++) m.notes.forEach((n) => { const b = n[1] - best.from; if (b >= -1e-6 && b < best.len - 1e-6) out.push([n[0], form[0] + b + k * best.len, Math.min(n[2], best.len - b)]); });
    out.hit = best.hit; return out;
  }

  return { elsewhere, alike, head, guide, guideLine, placements, choose, others, weave, chordAt };
})();
