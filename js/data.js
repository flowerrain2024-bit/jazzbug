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
  // the Weimar database writes 79b, 7911#, m7911 ...: put into the usual symbols
  const WEIMAR = { 79: '9', '79b': '7b9', '79#': '7#9', 7913: '13', '7911#': '7#11', '79b13': '13b9', '79b13b': '7b9b13', m79: 'm9', m7911: 'm11', mj7: 'm(maj7)',
    'maj7911#': 'maj7#11', 'maj79#11#': 'maj7#9#11', '+7911#': '+7#11', '+j7': 'maj7#5', sus7: '7sus', sus79: '9sus', sus7913: '13sus' };
  const symbol = (s) => { const m = /^([A-G][b#]?)([^/]*)(.*)$/.exec(s); return m && WEIMAR[m[2]] ? m[1] + WEIMAR[m[2]] + m[3] : s; };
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
  const TOP = 15, REACH = 17;            // a lick that goes above fret 15 drops an octave; 17 only where nothing lower works
  // how close a hand position (its lowest fret) sits to a root on the low strings: best under the index or middle finger
  function nearRoot(pos, rootPc) {
    let best = 2;
    [[5, 0], [4, 0], [3, 0.3]].forEach(([s, extra]) => {
      [[0, 0], [1, 0], [3, 0.4], [4, 0.5], [2, 0.6]].forEach(([k, c]) => { if (mod(OPEN[s] + pos + k, 12) === rootPc) best = Math.min(best, c + extra); });
    });
    return best;
  }
  // Fingering in boxes: the whole lick stays in one 5-fret position near the root of its first chord. The hand moves only
  // when the notes do not fit, as few times and as little as possible, and then where a chord changes or there is time.
  // notes: [[pitch, beat, length]], chords: [[symbol, beat, beats, lead-in?]] -> [[string 1-6, fret]]
  function finger(notes, chords) {
    const home = chords.find((c) => !c[3]) || chords[0], rootPc = rootOf(home[0]);
    const posCost = [];
    for (let p = 1; p <= 18; p++) posCost[p] = 0.25 * nearRoot(p, rootPc) + Math.max(0, p - 9) * 0.12;
    const hist = [];
    notes.forEach(([m, beat], i) => {
      const cur = [], prev = hist[i - 1], before = i ? notes[i - 1] : null;
      const late = i && !chords.some((c) => c[1] > before[1] + 1e-6 && c[1] <= beat + 1e-6) && beat - before[1] < 0.99;
      for (let p = 1; p <= 18; p++) {
        for (let s = 0; s < 6; s++) {
          const f = m - OPEN[s];
          if (!((f >= p && f <= p + 4) || (f === 0 && p === 1)) || f > 22) continue;
          const own = posCost[p] + (f === p + 4 ? 0.15 : 0) + (f === 0 ? 2 : 0);   // open strings only when needed
          if (!i) { cur.push({ p, s, f, c: own, from: null }); continue; }
          let best = null, bc = Infinity;
          prev.forEach((q) => {
            const mv = Math.abs(p - q.p);
            const c = q.c + Math.abs(s - q.s) * 0.05 + (mv ? 100 + mv * 3 + (late ? 4 : 0) : 0);
            if (c < bc) { bc = c; best = q; }
          });
          cur.push({ p, s, f, c: bc + own, from: best });
        }
      }
      hist.push(cur);
    });
    let q = hist[hist.length - 1].reduce((x, y) => (y.c < x.c ? y : x));
    const out = [];
    for (; q; q = q.from) out.push([q.s + 1, q.f]);
    return out.reverse();
  }

  // the lick's own shape, in its original key; a line that goes above fret 15 drops an octave
  function shape(lick) {
    if (!lick.shape) {
      const at = (o) => ({ o, gtr: finger(lick.notes.map((n) => [n[0] + o, n[1], n[2]]), lick.chords) });
      const top = (x) => Math.max(...x.gtr.map((g) => g[1]));
      const here = at(0);
      const low = top(here) > TOP && Math.min(...lick.notes.map((n) => n[0])) - 12 >= OPEN[5] ? at(-12) : null;
      lick.shape = low || here;
    }
    return lick.shape;
  }

  // A lick shown in another key: the same shape slides along the neck; degrees stay.
  function view(lick, keyPc) {
    let t = mod(keyPc - rootOf(lick.key), 12); if (t > 6) t -= 12;
    const base = shape(lick), frets = base.gtr.map((g) => g[1]);
    const lo = Math.min(...frets), hi = Math.max(...frets);
    // slide the short way, else the long way round; only a shape that fits neither way is fingered again
    const fits = (max) => [t, t > 0 ? t - 12 : t + 12].find((x) => lo + x >= 1 && hi + x <= max);
    const slide = t === 0 ? 0 : fits(TOP) !== undefined ? fits(TOP) : fits(REACH);
    const chords = lick.chords.map((c) => [transposeChord(c[0], t, keyPc), c[1], c[2], c[3] ? 1 : 0]);   // c[3]: lead-in chord before the structure
    let move = base.o + (slide === undefined ? t : slide), gtr = null;
    if (slide === undefined) {
      const ps = lick.notes.map((n) => n[0] + move);
      if (Math.min(...ps) < OPEN[5]) move += 12; else if (Math.max(...ps) > OPEN[0] + TOP && Math.min(...ps) - 12 >= OPEN[5]) move -= 12;
      gtr = finger(lick.notes.map((n) => [n[0] + move, n[1], n[2]]), chords);
    } else gtr = base.gtr.map(([s, f]) => [s, f + slide]);
    return { t, keyPc, notes: lick.notes.map((n) => [n[0] + move, n[1], n[2]]), chords, gtr };
  }

  // ---- descriptions ----
  const CAP = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function devices(lick) {
    const c = {};
    lick.grammar.cells.forEach((x) => { if (x[2] !== 'mixed') c[x[2]] = (c[x[2]] || 0) + (x[1] - x[0]); });
    return Object.keys(c).sort((a, b) => c[b] - c[a]);
  }
  function title(lick) {
    if (lick.name) return lick.name;
    const d = devices(lick).slice(0, 2);
    return CAP(lick.grammar.contour) + ' line' + (d.length ? ' · ' + d.join(', ') : '');
  }

  // ---- loading ----
  let licksP = null, tunesP = null, allP = null;
  const getJSON = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
  const Data = {
    // the shelf: your own licks first, then the ones from the records
    licks() {
      if (!allP) allP = Data.masters().then(async (d) => {
        let mine = [];
        try { mine = (await JBStore.entries('licks')).map(([, v]) => v).filter((v) => v.notes.length >= 3).sort((a, b) => b.created - a.created); } catch (e) {}
        mine = mine.map((v) => { const l = JBAnalyse.lick(v); l.clarity = 1; l.keyName = FLAT[rootOf(l.key)]; return l; });
        if (!mine.length) return d;
        const all = Object.assign({}, d, { licks: mine.concat(d.licks), byId: Object.assign({}, d.byId) });
        mine.forEach((l) => { all.byId[l.id] = l; });
        return all;
      }).catch((e) => { allP = null; throw e; });
      return allP;
    },
    ownChanged() { allP = null; },
    masters() {
      if (!licksP) licksP = getJSON('data/licks.json').then((d) => {
        const lv = { beginner: 0, intermediate: 1, advanced: 2 };
        // rhythm clarity: notes on beats and &s count fully, 16ths and 8th triplets half, other tuplets not at all.
        // Within each structure the plainest lines come first, so practice starts with clean 8th-note vocabulary.
        const near = (f, d) => Math.abs(f * d - Math.round(f * d)) < 0.04;
        d.licks.forEach((l) => {
          l.chords.forEach((c) => { c[0] = symbol(c[0]); });
          l.clarity = l.notes.reduce((s, n) => { const f = n[1] - Math.floor(n[1]); return s + (near(f, 2) ? 1 : near(f, 4) || near(f, 3) ? 0.5 : 0); }, 0) / l.notes.length;
        });
        const band = (l) => Math.round(l.clarity * 10);   // steps of 10%, then easier and slower first
        d.licks.sort((a, b) => STRUCT_ORDER.indexOf(a.structure) - STRUCT_ORDER.indexOf(b.structure) || band(b) - band(a) || lv[a.level] - lv[b.level] || a.tempo - b.tempo);
        d.byId = {}; d.licks.forEach((l) => { d.byId[l.id] = l; l.keyName = FLAT[rootOf(l.key)]; });
        return d;
      });
      return licksP;
    },
    // the charts, with your own versions in place of the originals (each keeps its original as .book)
    tunes() {
      if (!tunesP) tunesP = Promise.all([getJSON('data/tunes.json'), JBStore.entries('settings').catch(() => [])]).then(([d, rows]) => {
        const mine = new Map(rows.filter(([k]) => /^chart:/.test(k)).map(([k, v]) => [k.slice(6), v]));
        d.tunes = d.tunes.map((t) => { try { return mine.has(t.id) ? JBStructures.apply(t, mine.get(t.id)) : t; } catch (e) { return t; } });
        return d;
      }).catch((e) => { tunesP = null; throw e; });
      return tunesP;
    },
    tunesChanged() { tunesP = null; },
    FAMILIES, STRUCTURES, STRUCT_ORDER, INSTR, LEVEL_DOTS, FLAT, SHARP, CT, GUIDE,
    rootOf, quality, symbol, spell, transposeChord, degree, finger, shape, view, devices, title, mod,
    pretty: (s) => String(s).replace(/b(\d)/g, '♭$1').replace(/#(\d)/g, '♯$1')
  };
  window.JBData = Data;
})();
