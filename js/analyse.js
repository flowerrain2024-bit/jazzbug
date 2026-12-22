// Grammar of a phrase you wrote or played: the same rules as analyse() in tools/build_licks.py, so your own licks
// carry a skeleton, cells and degrees like the ones from the records. Change both together.
//   JBAnalyse.lick({notes: [[pitch, beat, length, string, fret]], chords: [[symbol, beat, beats]], ...}) -> a full lick record
window.JBAnalyse = (function () {
  'use strict';
  const D = () => window.JBData;
  const mod = (a, n) => ((a % n) + n) % n;
  const ASCII = { '♭9': 'b9', '♯9': '#9', '♯11': '#11', '♭13': 'b13', '♭3': 'b3', '♭5': 'b5', '♭7': 'b7', '♯5': '#5', '♭6': 'b6', '𝄫7': 'bb7' };

  function contour(ps) {
    const first = ps[0], last = ps[ps.length - 1], n = ps.length;
    if (n < 3) return last > first ? 'rising' : 'falling';
    const hi = Math.max(...ps), lo = Math.min(...ps), ih = ps.indexOf(hi), il = ps.indexOf(lo), span = Math.max(1, hi - lo);
    if (0.2 * n < ih && ih < 0.8 * n && hi - Math.max(first, last) >= 0.35 * span) return 'arch';
    if (0.2 * n < il && il < 0.8 * n && Math.min(first, last) - lo >= 0.35 * span) return 'valley';
    let turns = 0; for (let i = 1; i < n - 1; i++) if ((ps[i] - ps[i - 1]) * (ps[i + 1] - ps[i]) < 0) turns++;
    if (turns >= n * 0.45) return 'wave';
    return last > first ? 'rising' : 'falling';
  }

  function grammar(notes, chords, bpb) {
    const ps = notes.map((n) => n[0]), at = (b) => JBPhrase.chordAt(chords, b), info = (c) => ({ r: D().rootOf(c[0]), q: D().quality(c[0]) });
    const deg = [], ct = [];
    notes.forEach((n) => { const c = info(at(n[1])), off = mod(n[0] - c.r, 12), d = D().degree(off, c.q); deg.push(ASCII[d] || d); ct.push(D().CT[c.q].includes(off) ? 1 : 0); });
    const end = Math.max(...notes.map((n) => n[1] + n[2])), marks = new Set(chords.map((c) => c[1]).filter((b) => b >= 0 && b < end));
    for (let b = 0; b <= Math.floor(end); b += bpb === 4 ? 2 : bpb) marks.add(b);
    const skel = [];
    [...marks].sort((a, b) => a - b).forEach((m) => {
      let best = 9, bi = -1;
      notes.forEach((n, i) => { const dt = n[1] - m; if (dt >= -0.26 && dt < 0.75) { const sc = Math.abs(dt) + (ct[i] ? 0 : 0.4); if (sc < best) { best = sc; bi = i; } } });
      if (bi >= 0 && !skel.includes(bi)) skel.push(bi);
    });
    skel.sort((a, b) => a - b);
    const arrive = [];
    chords.slice(1).forEach((c) => { const i = skel.find((k) => notes[k][1] - c[1] >= -0.26 && notes[k][1] - c[1] < 0.75); if (i != null) arrive.push(i); });
    const cells = skel.slice(1).map((b, k) => [skel[k], b, JBPhrase.device(ps.slice(skel[k], b + 1))]);
    if (skel.length && skel[0] > 0) cells.unshift([0, skel[0], JBPhrase.device(ps.slice(0, skel[0] + 1))]);
    const fr = (n) => n[1] - Math.floor(n[1] + 1e-6), near = (f, d) => Math.abs(f * d - Math.round(f * d)) < 0.04;
    const trip = notes.filter((n) => near(fr(n), 3) && !near(fr(n), 1)).length / notes.length, six = notes.filter((n) => near(fr(n), 4) && !near(fr(n), 2)).length / notes.length;
    let resolve = null;
    if (chords.length >= 2) {
      const last = chords[chords.length - 1], a = info(last), b = info(chords[chords.length - 2]);
      const n = notes.find((x) => x[1] >= last[1] - 1 && D().GUIDE[a.q].includes(mod(x[0] - a.r, 12)) && !D().CT[b.q].includes(mod(x[0] - b.r, 12)));
      if (n) resolve = Math.round((n[1] - last[1]) * 100) / 100;
    }
    return {
      deg, ct, skel, arrive, cells, contour: contour(ps), resolve,
      rhythm: { start: Math.round(mod(notes[0][1], bpb) * 4) / 4, offbeat: Math.round(notes.filter((n) => Math.abs(n[1] - Math.round(n[1])) > 0.1).length / notes.length * 100) / 100, grid: trip > 0.2 ? 'triplets' : six > 0.2 ? '16ths' : '8ths' },
      tensions: [...new Set(deg.filter((d) => ['b9', '#9', '#11', 'b13'].includes(d)))].sort()
    };
  }

  const FAMILY = { 'ii-V-I': 'iiV', 'ii-V-i': 'iiV', 'iiV-chain': 'iiV', 'iiV-shift': 'iiV', 'sec-dom': 'dom', 'dom-chain': 'dom', tritone: 'dom', turnaround: 'turn', 'pass-dim': 'turn', 'iv-motion': 'turn', borrowed: 'borrow', 'key-shift': 'borrow', static: 'form', blues: 'form' };
  const NAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  // a stored line of yours -> a lick the shelf, the lick page and Improvise can use
  function lick(o) {
    const bpb = o.bpb || 4, notes = o.notes.map((n) => [n[0], n[1], n[2]]), end = Math.max(...notes.map((n) => n[1] + n[2])), first = notes[0][1];
    // the chords under the notes; what comes after the last note is not part of the lick
    const chords = o.chords.filter((c) => c[1] < end - 0.05 && c[1] + c[2] > Math.min(0, Math.floor(first / bpb) * bpb)).map((c) => [c[0], c[1], Math.min(c[2], Math.ceil(end / bpb - 0.01) * bpb - c[1])].concat(c[3] ? [1] : []));
    const nps = notes.length / Math.max(0.5, (end - first) * 60 / o.tempo);
    const gtr = o.notes.every((n) => n[3]) ? o.notes.map((n) => [n[3], n[4]]) : null;
    const l = {
      id: o.id, own: true, name: o.name || '', structure: o.structure, variant: 'your own', family: FAMILY[o.structure], key: NAT[o.keyPc], performer: 'You', instrument: 'g', tune: o.from || 'Written in Jazzbug',
      year: o.created ? new Date(o.created).getFullYear() : null, tempo: o.tempo, feel: o.feel || 'SWING', style: '', level: nps > 7 || o.tempo > 240 ? 'advanced' : nps > 4.5 || o.tempo > 170 ? 'intermediate' : 'beginner',
      beatsPerBar: bpb, bars: Math.max(1, Math.ceil(end / bpb - 0.01)), chords, notes, octaveShift: 0, grammar: grammar(notes, chords, bpb)
    };
    if (gtr) l.shape = { o: 0, gtr };             // your own fingering stays as you set it
    return l;
  }
  return { grammar, lick, contour };
})();
