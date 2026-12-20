// Jazzbug data: loads licks/tunes, music-theory helpers, transposition and guitar fingering.
(function () {
  'use strict';
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const SHARP_KEYS = new Set([7, 2, 9, 4, 11, 6]); // G D A E B F♯
  const mod = (a, n) => ((a % n) + n) % n;

  const FAMILIES = {
    iiV: { name: 'ii–V family', short: 'ii–V', color: '#B3261E' },
    dom: { name: 'Dominant family', short: 'Dominants', color: '#2F5D9E' },
    turn: { name: 'Turnaround & connection', short: 'Turnarounds', color: '#C8962A' },
    borrow: { name: 'Borrowing & modulation', short: 'Borrowing', color: '#2E7D74' },
    form: { name: 'Static & form', short: 'Static & form', color: '#6B7A2E' }
  };
  const STRUCTURES = {
    'ii-V-I': 'Major ii–V–I', 'ii-V-i': 'Minor ii–V–i', 'iiV-chain': 'ii–V chain', 'iiV-shift': 'Chromatic ii–V shift',
    'sec-dom': 'Secondary dominant', 'dom-chain': 'Dominant chain', 'tritone': 'Tritone sub',
    'turnaround': 'I–vi–ii–V turnaround', 'pass-dim': 'Passing diminished', 'iv-motion': 'IV motion',
    'borrowed': 'Borrowed chords', 'key-shift': 'Key-centre shift', 'static': 'Static chord', 'blues': '12-bar blues'
  };
  const STRUCT_ORDER = Object.keys(STRUCTURES);
  const INSTR = { g: 'guitar', ts: 'tenor sax', as: 'alto sax', ss: 'soprano sax', bs: 'baritone sax', tp: 'trumpet', cor: 'cornet', tb: 'trombone', vib: 'vibraphone', cl: 'clarinet', p: 'piano', 'ts-c': 'C-melody sax' };
  const LEVEL_DOTS = { beginner: '●○○', intermediate: '●●○', advanced: '●●●' };

  // ---- chords ----
  function rootOf(name) {
    const m = /^([A-G])([b#♭♯]?)/.exec(name || '');
    if (!m) return null;
    return mod(PC[m[1]] + (/[#♯]/.test(m[2]) ? 1 : /[b♭]/.test(m[2]) ? -1 : 0), 12);
  }
  function quality(sym) {
    const q = sym.replace(/^[A-G][b#♭♯]?/, '').split('/')[0].replace(/♭/g, 'b').replace(/♯/g, '#');
    if (/^m7b5|^m9b5|^ø|^h/.test(q)) return 'hd';
    if (/^dim|^o|^0|^°/.test(q)) return 'dim';
    if (/^maj|^6|^add|^\^|^$|^69/.test(q)) return 'maj';
    if (/^m|^-/.test(q)) return 'min';
    if (/sus/.test(q)) return 'sus';
    return 'dom';
  }
  const spell = (pc, keyPc) => (SHARP_KEYS.has(mod(keyPc, 12)) ? SHARP : FLAT)[mod(pc, 12)];
  function transposeChord(sym, t, keyPc) {
    const m = /^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/.exec(sym);
    if (!m) return sym;
    const r = spell(rootOf(m[1]) + t, keyPc);
    const rest = m[2].replace(/b(\d)/g, '♭$1').replace(/#(\d)/g, '♯$1');
    return r + rest + (m[3] ? '/' + spell(rootOf(m[3]) + t, keyPc) : '');
  }
  const CT = { maj: [0, 4, 7, 11, 9], min: [0, 3, 7, 10, 9], dom: [0, 4, 7, 10], sus: [0, 5, 7, 10], hd: [0, 3, 6, 10], dim: [0, 3, 6, 9] };
  const GUIDE = { maj: [4, 11], min: [3, 10], dom: [4, 10], sus: [5, 10], hd: [3, 10], dim: [3, 9] };
  function degree(off, q) {
    const d = { 0: '1', 1: '♭9', 2: '9', 4: '3', 7: '5', 10: '♭7', 11: '7' }[off];
    if (d) return d;
    if (off === 3) return ['min', 'hd', 'dim'].includes(q) ? '♭3' : '♯9';
    if (off === 5) return q === 'sus' ? '4' : '11';
    if (off === 6) return ['hd', 'dim'].includes(q) ? '♭5' : '♯11';
    if (off === 8) return ['dom', 'hd'].includes(q) ? '♭13' : q === 'maj' ? '♯5' : '♭6';
    if (off === 9) return q === 'dim' ? '𝄫7' : q === 'dom' ? '13' : '6';
    return '?';
  }

  // ---- guitar ----
  const OPEN = [64, 59, 55, 50, 45, 40]; // string 1..6
  function finger(ps) {
    const cands = ps.map((p) => {
      const c = [];
      for (let s = 0; s < 6; s++) { const f = p - OPEN[s]; if (f >= 0 && f <= 20) c.push([s + 1, f]); }
      return c.length ? c : [[1, Math.max(0, p - 64)]];
    });
    const own = (f) => (f === 0 ? 0.25 : 0) + Math.max(0, f - 12) * 0.35;
    let cost = cands[0].map((c) => own(c[1]));
    const back = [];
    for (let i = 1; i < ps.length; i++) {
      const nc = [], nb = [];
      cands[i].forEach(([s2, f2]) => {
        let best = 1e9, bj = 0;
        cands[i - 1].forEach(([s1, f1], j) => {
          let c = cost[j];
          if (f1 && f2) { const jump = Math.abs(f2 - f1); c += jump <= 3 ? 0 : (jump - 3) * 1.2; } else if (f1 || f2) c += 0.3;
          c += Math.abs(s2 - s1) * 0.15 + (s1 === s2 && f1 === f2 && ps[i] !== ps[i - 1] ? 0.5 : 0);
          if (c < best) { best = c; bj = j; }
        });
        nc.push(best + own(f2)); nb.push(bj);
      });
      cost = nc; back.push(nb);
    }
    let j = cost.indexOf(Math.min(...cost));
    const path = [j];
    for (let k = back.length - 1; k >= 0; k--) { j = back[k][j]; path.push(j); }
    path.reverse();
    return path.map((k, i) => cands[i][k]);
  }

  // A lick shown in another key: notes, chords and fingering move; degrees stay.
  function view(lick, keyPc) {
    const orig = rootOf(lick.key);
    let t = mod(keyPc - orig, 12); if (t > 6) t -= 12;
    let ps = lick.notes.map((n) => n[0] + t);
    const lo = Math.min(...ps), hi = Math.max(...ps);
    let o = 0;
    while (lo + o < 40) o += 12;
    while (hi + o > 84 && lo + o - 12 >= 40) o -= 12;
    ps = ps.map((p) => p + o);
    return {
      t, keyPc, notes: lick.notes.map((n, i) => [ps[i], n[1], n[2]]),
      chords: lick.chords.map((c) => [transposeChord(c[0], t, keyPc), c[1], c[2], c[3] ? 1 : 0]),   // c[3]: lead-in chord before the structure
      gtr: t === 0 && o === 0 ? lick.gtr : finger(ps)
    };
  }

  // ---- descriptions ----
  const CAP = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function devices(lick) {
    const c = {};
    lick.grammar.cells.forEach((x) => { if (x[2] !== 'mixed') c[x[2]] = (c[x[2]] || 0) + (x[1] - x[0]); });
    return Object.keys(c).sort((a, b) => c[b] - c[a]);
  }
  function title(lick) {
    const d = devices(lick).slice(0, 2);
    return CAP(lick.grammar.contour) + ' line' + (d.length ? ' · ' + d.join(', ') : '');
  }

  // ---- loading ----
  let licksP = null, tunesP = null;
  const getJSON = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
  const Data = {
    licks() {
      if (!licksP) licksP = getJSON('data/licks.json').then((d) => {
        const lv = { beginner: 0, intermediate: 1, advanced: 2 };
        // rhythm clarity: notes on beats and &s count fully, 16ths and 8th triplets half, other tuplets not at all.
        // Within each structure the plainest lines come first, so practice starts with clean 8th-note vocabulary.
        const near = (f, d) => Math.abs(f * d - Math.round(f * d)) < 0.04;
        d.licks.forEach((l) => {
          l.clarity = l.notes.reduce((s, n) => { const f = n[1] - Math.floor(n[1]); return s + (near(f, 2) ? 1 : near(f, 4) || near(f, 3) ? 0.5 : 0); }, 0) / l.notes.length;
        });
        const band = (l) => Math.round(l.clarity * 10);   // steps of 10%, then easier and slower first
        d.licks.sort((a, b) => STRUCT_ORDER.indexOf(a.structure) - STRUCT_ORDER.indexOf(b.structure) || band(b) - band(a) || lv[a.level] - lv[b.level] || a.tempo - b.tempo);
        d.byId = {}; d.licks.forEach((l) => { d.byId[l.id] = l; l.keyName = FLAT[rootOf(l.key)]; });
        return d;
      });
      return licksP;
    },
    tunes() { if (!tunesP) tunesP = getJSON('data/tunes.json'); return tunesP; },
    FAMILIES, STRUCTURES, STRUCT_ORDER, INSTR, LEVEL_DOTS, FLAT, SHARP, CT, GUIDE,
    rootOf, quality, spell, transposeChord, degree, finger, view, devices, title, mod,
    pretty: (s) => String(s).replace(/b(\d)/g, '♭$1').replace(/#(\d)/g, '♯$1')
  };
  window.JBData = Data;
})();
