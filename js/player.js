// Jazzbug player: a sampled jazz trio (piano, upright bass, drums) that plays a chord list in one of 8 styles.
// Samples: Splendid Grand Piano (public domain, AKAI), D. Smolken double bass pizzicato (CC0),
// Hydrogen GM drum kit (GPL-2.0), all via github.com/smpldsnds. Guitar (for licks) and brushes are synthesized.
(function () {
  'use strict';
  const D = () => window.JBData;
  let ctx = null;
  const Audio = {
    ctx() {
      if (!ctx || ctx.state === 'closed') ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state !== 'running') ctx.resume().catch(() => {});   // 'suspended', or 'interrupted' on the iPad after a call or the lock screen
      return ctx;
    },
    // after the mic opens on iOS the old engine can go silent: start a fresh one
    async reset() { if (ctx) { try { await ctx.close(); } catch (e) {} } ctx = null; return Audio.ctx(); }
  };
  window.JBAudio = Audio;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ctx) Audio.ctx(); });
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  // is the engine's clock moving? After an interruption it can stand still although it was asked to go on
  async function moving(ac) {
    const t = ac.currentTime;
    for (let i = 0; i < 40; i++) { if (ac.state === 'running' && ac.currentTime > t) return true; await nap(20); }
    return false;
  }

  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // ---------- samples ----------
  // raw bytes are fetched once; they are decoded again for each new AudioContext (decoding detaches the bytes, so copies are decoded)
  let raw = null, index = null;
  const decoded = new WeakMap();
  function fetchRaw() {
    if (!raw) raw = fetch('samples/index.json').then((r) => r.json()).then((idx) => {
      index = idx;
      return Promise.all(idx.files.map((f) => fetch('samples/' + f).then((r) => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); }).then((b) => [f, b])));
    }).then((list) => new Map(list)).catch((e) => { raw = null; throw e; });
    return raw;
  }
  // puts every sound file that is not there yet into the offline store (the same one sw.js reads: SAMPLE_CACHE)
  window.JBSounds = {
    async store() {
      const c = await caches.open('jazzbug-samples-1'), idx = await (await fetch('samples/index.json')).json(), miss = [];
      for (const f of idx.files) if (!(await c.match('samples/' + f))) miss.push('samples/' + f);
      await Promise.all(miss.map((u) => c.add(u))); return miss.length;
    }
  };
  function decode(ac, bytes) {
    return new Promise((res, rej) => {
      const p = ac.decodeAudioData(bytes.slice(0), res, rej);
      if (p && p.then) p.then(res, rej);
    });
  }
  // trim the silence before the attack and level every sample to the same peak
  function prep(buf) {
    let peak = 0;
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; } }
    const th = peak * 0.04, d0 = buf.getChannelData(0);
    let on = 0; while (on < d0.length && Math.abs(d0[on]) < th) on++;
    return { buf, off: Math.max(0, on / buf.sampleRate - 0.003), norm: peak ? 1 / peak : 1 };
  }
  function samplesFor(ac) {
    if (decoded.has(ac)) return decoded.get(ac);
    const p = fetchRaw().then(async (bytes) => {
      const S = { piano: {}, bass: {}, drums: {} };
      const get = async (f) => prep(await decode(ac, bytes.get(f)));
      for (const layer of Object.keys(index.piano)) S.piano[layer] = await Promise.all(index.piano[layer].map(async ([m, f]) => ({ m, ...(await get('piano/' + f)) })));
      for (const dyn of Object.keys(index.bass)) {
        S.bass[dyn] = [];
        for (const m of Object.keys(index.bass[dyn])) S.bass[dyn].push({ m: +m, rr: await Promise.all(index.bass[dyn][m].map((f) => get('bass/' + f))) });
        S.bass[dyn].sort((a, b) => a.m - b.m);
      }
      for (const k of Object.keys(index.drums)) S.drums[k] = await Promise.all(index.drums[k].map((f) => get('drums/' + f)));
      return S;
    });
    decoded.set(ac, p);
    p.catch(() => decoded.delete(ac));
    return p;
  }

  // one sample hit: start at the attack, bend to pitch, fade at the end
  function hit(ac, out, s, t, gain, rate, dur, rel) {
    const src = ac.createBufferSource(); src.buffer = s.buf; src.playbackRate.value = rate || 1;
    const g = ac.createGain();
    const v = Math.max(0.0001, gain * s.norm);
    g.gain.setValueAtTime(v, t);
    if (dur != null) { g.gain.setValueAtTime(v, t + dur); g.gain.exponentialRampToValueAtTime(0.0005, t + dur + (rel || 0.12)); }
    src.connect(g).connect(out);
    src.start(t, s.off);
    src.stop(dur != null ? t + dur + (rel || 0.12) + 0.05 : t + Math.min(6, (s.buf.duration - s.off) / (rate || 1)));
  }
  const nearest = (list, m) => list.reduce((a, b) => (Math.abs(b.m - m) < Math.abs(a.m - m) ? b : a));
  function pianoNote(ac, out, S, m, t, vel, dur) {
    const s = nearest(S.piano[vel < 0.55 ? 'soft' : 'mid'], m);
    hit(ac, out, s, t, 0.16 + vel * 0.3, Math.pow(2, (m - s.m) / 12), dur, 0.18);
  }
  let rrN = 0;
  function bassNote(ac, out, S, m, t, vel, dur) {
    const z = nearest(S.bass[vel > 0.75 ? 'f' : 'm'], m), s = z.rr[rrN++ % z.rr.length];
    hit(ac, out, s, t, 0.5 + vel * 0.5, Math.pow(2, (m - z.m) / 12), dur, 0.08);
  }
  function drum(ac, out, S, k, t, vel) {
    const l = S.drums[k]; if (!l) return;
    const s = l[Math.max(0, Math.min(l.length - 1, Math.floor(vel * l.length)))];
    hit(ac, out, s, t, 0.12 + vel * 0.88, 1 + (Math.random() - 0.5) * 0.02, null);
  }

  // ---------- synthesized voices (guitar for licks, brushes, and a fallback trio when samples fail) ----------
  const cache = {};
  function pluck(ac, midi, kind) {
    const key = kind + midi + '@' + ac.sampleRate;
    if (cache[key]) return cache[key];
    const sr = ac.sampleRate, secs = kind === 'bass' ? 1.6 : 2.2;
    const len = Math.floor(sr * secs), N = Math.max(2, Math.round(sr / hz(midi)));
    const buf = ac.createBuffer(1, len, sr), y = buf.getChannelData(0);
    let prev = 0;
    const bright = kind === 'bass' ? 0.25 : 0.3, P = Math.max(1, Math.round(N * (kind === 'bass' ? 0.3 : 0.22)));
    for (let i = 0; i < N; i++) {
      const tri = i < P ? i / P : (N - i) / (N - P);
      const r = (Math.random() * 2 - 1) * (kind === 'bass' ? 0.5 : 0.18);
      prev = prev + bright * (tri - 0.5 + r - prev); y[i] = prev;
    }
    for (let pass = 0; pass < 2; pass++) for (let i = 1; i < N - 1; i++) y[i] = (y[i - 1] + 2 * y[i] + y[i + 1]) / 4;
    const damp = kind === 'bass' ? 0.996 : midi > 76 ? 0.993 : 0.996;
    for (let i = N; i < len; i++) y[i] = damp * 0.5 * (y[i - N] + y[i - N - 1 < 0 ? 0 : i - N - 1]);
    let mx = 0; for (let i = 0; i < len; i++) mx = Math.max(mx, Math.abs(y[i]));
    if (mx) for (let i = 0; i < len; i++) y[i] /= mx;
    cache[key] = buf;
    return buf;
  }
  let noiseBuf = null;
  function noise(ac) {
    if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  function playPluck(ac, out, midi, t, dur, vel, kind) {
    const s = ac.createBufferSource(); s.buffer = pluck(ac, midi, kind);
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'bass' ? 700 : 2100; f.Q.value = 0.5;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.006);
    g.gain.setValueAtTime(vel, t + Math.max(0.03, dur));
    g.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(0.03, dur) + 0.12);
    s.connect(f).connect(g).connect(out);
    s.start(t); s.stop(t + dur + 0.2);
  }
  function synthPiano(ac, out, m, t, vel, dur) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = hz(m);
    const v = 0.03 + vel * 0.05;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(v * 0.35, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0005, t + dur + 0.15);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.2);
  }
  function noiseHit(ac, out, t, vel, type, freq, q, len, attack) {
    const s = ac.createBufferSource(); s.buffer = noise(ac);
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + (attack || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0005, t + (attack || 0) + len);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random()); s.stop(t + (attack || 0) + len + 0.05);
  }
  // brushes: a slow swish across the head, and a short tap
  const brushSweep = (ac, out, t, vel, len) => noiseHit(ac, out, t, vel * 0.09, 'bandpass', 2600, 0.7, len * 0.6, len * 0.4);
  const brushTap = (ac, out, t, vel) => noiseHit(ac, out, t, vel * 0.35, 'bandpass', 3200, 0.9, 0.09);
  function synthDrum(ac, out, k, t, vel) {
    if (k === 'kick') {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      g.gain.setValueAtTime(vel * 0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
    } else if (k === 'ride' || k === 'bell' || k === 'crash') noiseHit(ac, out, t, vel * 0.5, 'highpass', 6500, 0.7, k === 'crash' ? 1.2 : 0.45);
    else if (k === 'hatPedal' || k === 'hatClosed') noiseHit(ac, out, t, vel * 0.4, 'bandpass', 9000, 1.2, 0.06);
    else noiseHit(ac, out, t, vel * 0.5, 'bandpass', k === 'stick' ? 1800 : 1200, 1, 0.12);
  }

  // ---------- harmony ----------
  const SCALE = { maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 9, 10], dom: [0, 2, 4, 5, 7, 9, 10], sus: [0, 2, 5, 7, 9, 10], hd: [0, 1, 3, 5, 6, 8, 10], dim: [0, 2, 3, 5, 6, 8, 9, 11] };
  // the note the bass plays: the one after the slash (F7/Eb), else the root
  const bassOf = (sym) => { const m = /\/([A-G][b#♭♯]?)$/.exec(sym); return D().rootOf(m ? m[1] : sym); };
  // rootless voicings, A and B forms (intervals above the root)
  function forms(sym) {
    const q = D().quality(sym), x = sym.replace(/♭/g, 'b').replace(/♯/g, '#').replace(/^[A-G][b#]?/, '');
    if (q === 'maj') return /^6|^69/.test(x) ? [[4, 7, 9, 14], [9, 14, 16, 19]] : [[4, 7, 11, 14], [11, 14, 16, 19]];
    if (q === 'min') return /^m6|^m69/.test(x) ? [[3, 7, 9, 14], [9, 14, 15, 19]] : /^m\(?(?:\^|maj|M)/.test(x) ? [[3, 7, 11, 14], [11, 14, 15, 19]] : [[3, 7, 10, 14], [10, 14, 15, 19]];
    if (q === 'dom') return /alt|b9|#9|#5|\+/.test(x) ? [[4, 8, 10, 13], [10, 13, 16, 20]] : [[4, 9, 10, 14], [10, 14, 16, 21]];
    if (q === 'sus') return [[5, 7, 10, 14], [10, 14, 17, 19]];
    if (q === 'hd') return [[3, 6, 10, 12], [10, 12, 15, 18]];
    return [[3, 6, 9, 12], [9, 12, 15, 18]];
  }
  // pick the A/B form and octave closest to the last voicing, with the bottom note between D3 and A3
  function voiceLead(sym, prev) {
    const r = D().rootOf(sym);
    let best = null, bestCost = 1e9;
    forms(sym).forEach((f) => {
      for (let base = 36 + r; base < 72; base += 12) {
        const v = f.map((i) => base + i);
        if (v[0] < 50 || v[0] > 57) continue;
        const cost = prev ? v.reduce((a, m, i) => a + Math.abs(m - prev[i]), 0) : Math.abs(v[0] - 53) * 2;
        if (cost < bestCost) { bestCost = cost; best = v; }
      }
    });
    return best || forms(sym)[0].map((i) => 48 + r + i);
  }
  function chordAt(chords, b) {
    let c = chords[0];
    for (const x of chords) if (x[1] <= b + 1e-6) c = x;
    return c;
  }
  // a seeded random source, so every chorus is different but a restart sounds the same
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  const pick = (r, list) => list[Math.floor(r() * list.length)];

  // ---------- styles ----------
  // swing ratio by tempo: a triplet lilt when slow, flatter when fast
  const swingRatio = (tempo) => Math.max(0.55, Math.min(0.67, 0.67 - (tempo - 110) / 140 * 0.12));
  const STYLES = {
    swing: { swing: true, bass: 'walk', head: 'two', drums: 'ride', comp: 'swing' },
    up: { swing: true, bass: 'walk', drums: 'ride', comp: 'up' },
    ballad: { swing: true, bass: 'two', drums: 'brush', comp: 'ballad' },
    bossa: { swing: false, bass: 'bossa', drums: 'bossa', comp: 'bossa' },
    latin: { swing: false, bass: 'tumbao', drums: 'latin', comp: 'latin' },
    waltz: { swing: true, bass: 'walk', head: 'two', drums: 'waltz', comp: 'waltz' },
    even: { swing: false, bass: 'even', drums: 'even', comp: 'even' },
    five: { swing: true, bass: 'walk', drums: 'five', comp: 'five' }
  };
  // the tune list's style names, and a lick's feel, mapped onto the 8 grooves
  function styleOf(opts) {
    const bpb = opts.bpb || 4, s = opts.style || '';
    if (bpb === 5) return 'five';
    if (bpb === 3) return 'waltz';
    if (/bossa/i.test(s)) return 'bossa';
    if (/latin|afro|calypso|samba|mambo/i.test(s)) return 'latin';
    if (/even|rock|funk|straight/i.test(s) || opts.feel === 'EVEN' && !s) return 'even';
    if (/ballad/i.test(s)) return 'ballad';
    if (/up tempo|fast/i.test(s) || (opts.tempo || 0) >= 230) return 'up';
    return 'swing';
  }

  // comping rhythms: [beat, length in beats, 'n' = anticipates the next bar's chord]
  const COMP = {
    swing: [[[0, 0.6], [1.5, 0.4]], [[1.5, 0.5], [3, 0.4]], [[1.5, 0.4], [3.5, 0.9, 'n']], [[0, 1.2], [2.5, 0.4]], [[1, 0.4], [2.5, 0.6]], [[3.5, 0.9, 'n']], [[0.5, 0.4], [2, 0.6]], [[0, 0.4], [1.5, 0.4], [3, 0.5]], [[2, 1.5]]],
    up: [[[0, 1.6]], [[1.5, 1.2]], [[3.5, 1, 'n']], [[0, 0.5], [2.5, 1]], [[1, 2]], []],
    ballad: [[[0, 3.6]], [[0, 1.8], [2, 1.8]], [[0, 2.4], [2.5, 1.2]], [[0, 3], [3.5, 1, 'n']]],
    waltz: [[[0, 0.6], [1.5, 0.6]], [[1.5, 1.2]], [[0, 0.5], [2, 0.6]], [[1, 0.4], [2.5, 0.6, 'n']], [[0, 2.4]], [[1, 0.5], [2, 0.5]]],
    bossa: [[[0, 0.9], [1.5, 0.4], [3, 0.9]], [[1, 0.9], [2.5, 1.4]]],
    latin: [[[0, 0.4], [1.5, 0.4], [3, 0.4]], [[0.5, 0.4], [2, 0.4], [3.5, 0.6, 'n']]],
    even: [[[0, 0.8], [1.5, 0.4], [3, 0.4]], [[0.5, 0.4], [2, 1.2]], [[0, 1.5], [2.5, 0.4], [3.5, 0.5, 'n']], [[1, 0.4], [2.5, 1]]],
    five: [[[0, 0.6], [1.5, 1.2], [3, 0.6]], [[0, 0.6], [1.5, 0.6], [3, 0.5], [4, 0.5]]]
  };

  // one pass through the chords -> events {b: beat from startB, k: kind, ...}
  function buildPass(P, n, st) {
    const { chords, startB, endB, bpb, style, tempo } = P, Y = STYLES[style];
    const r = rng(P.seed + n * 7919);
    const ev = [];
    const sw = Y.swing ? (style === 'ballad' ? 0.67 : swingRatio(tempo)) : 0.5;
    const warp = (p) => { const b = Math.floor(p + 1e-9), f = p - b; return b + (f < 0.5 ? f * sw / 0.5 : sw + (f - 0.5) * (1 - sw) / 0.5); };
    const at = (b) => warp(b) - startB;
    const head = P.heads ? P.heads[n] : P.head && n === 0;
    const bars = []; for (let b = startB; b < endB; b += bpb) bars.push(b);
    const lastBar = endB - bpb;
    const marks = new Set((P.marks || []).map((m) => m * bpb));

    // ---- bass ----
    const bassMode = head && Y.head ? Y.head : Y.bass;
    const inRange = (m, prev) => {
      let x = m; if (prev != null) { while (x - prev > 6) x -= 12; while (prev - x > 6) x += 12; }
      while (x < 28) x += 12; while (x > 52) x -= 12; return x;
    };
    const B = (b, m, vel, d) => { ev.push({ b: at(b), k: 'b', m, v: vel, d }); st.bass = m; };
    if (bassMode === 'walk') {
      for (let x = startB; x < endB; x++) {
        const c = chordAt(chords, x), q = D().quality(c[0]), r0 = D().rootOf(c[0]), b0 = bassOf(c[0]), slash = b0 !== r0;
        const nx = x + 1 < endB ? chordAt(chords, x + 1) : chords[0];
        const nr = bassOf(nx[0]);
        const first = Math.abs(x - c[1]) < 1e-6 || x === startB;
        const beforeChange = nx !== c || x + 1 >= endB;
        let m;
        if (first) m = inRange(b0 + ((x - startB) % bpb !== 0 && r() < 0.1 && !slash ? (q === 'min' || q === 'hd' || q === 'dim' ? 3 : 4) : 0), st.bass);
        // a slash chord keeps its bass note: on the strong beats, and as a pedal when the next chord has it too
        else if (slash && ((x - c[1]) % 2 === 0 || nr === b0)) m = inRange(b0, st.bass);
        else if (beforeChange) {
          const target = inRange(nr, st.bass);
          const ch = r();
          m = ch < 0.45 ? target - 1 : ch < 0.75 ? target + 1 : ch < 0.9 ? target + 7 - 12 * (target + 7 > 50 ? 1 : 0) : target + 2;
          if (Math.abs(m - st.bass) > 7) m += m > st.bass ? -12 : 12;
        } else {
          const strong = (x - startB) % 2 === 0;
          const pool = (strong ? D().CT[q] : SCALE[q]).map((i) => D().mod(r0 + i, 12));
          const target = inRange(nr, st.bass);
          const dir = target > st.bass ? 1 : target < st.bass ? -1 : (r() < 0.5 ? 1 : -1);
          const cands = [];
          for (let d = 1; d <= 5; d++) { const y = st.bass + dir * d; if (pool.includes(D().mod(y, 12))) cands.push(y); }
          m = cands.length ? cands[Math.min(cands.length - 1, Math.floor(r() * 2))] : inRange(r0 + 7, st.bass);
        }
        if (m < 28) m += 12; if (m > 52) m -= 12;
        B(x, m, 0.55 + r() * 0.2 + (x % bpb === 0 ? 0.08 : 0), 0.9);
        // a ghosted skip note now and then, swung into the next beat
        if (Y.swing && r() < 0.05 && !beforeChange && tempo < 200) ev.push({ b: at(x + 0.5), k: 'b', m: st.bass, v: 0.3, d: 0.2 });
      }
    } else if (bassMode === 'two') {
      bars.forEach((bar) => {
        const halves = bpb === 3 ? [0] : [0, 2];
        halves.forEach((h) => {
          const b = bar + h, c = chordAt(chords, b), r0 = bassOf(c[0]), slash = r0 !== D().rootOf(c[0]);
          // the root when a chord starts here, else its fifth; a slash chord keeps its bass note
          const m = h === 0 || slash || Math.abs(c[1] - b) < 1e-6 ? inRange(r0, st.bass) : inRange(r0 + 7, st.bass);
          B(b, m, 0.6 + r() * 0.15, (bpb === 3 ? 2.8 : 1.9));
        });
        // a pickup into the next bar
        const nb = bar + bpb, nc = chordAt(chords, nb < endB ? nb : startB);
        if (r() < (style === 'ballad' ? 0.35 : 0.25)) { const tm = inRange(bassOf(nc[0]), st.bass); B(bar + bpb - 1, tm + (r() < 0.5 ? 1 : -1), 0.5, 0.9); }
      });
    } else if (bassMode === 'bossa' || bassMode === 'even') {
      bars.forEach((bar) => {
        const halves = bpb === 4 ? [0, 2] : [0];
        halves.forEach((h) => {
          const c = chordAt(chords, bar + h), r0 = inRange(bassOf(c[0]), st.bass), five = bassOf(c[0]) !== D().rootOf(c[0]) ? r0 : r0 + 7 > 52 ? r0 - 5 : r0 + 7;
          if (bassMode === 'bossa') { B(bar + h, h === 0 ? r0 : five, 0.62, 1.4); B(bar + h + 1.5, h === 0 ? five : r0, 0.5, 0.45); }
          else { B(bar + h, r0, 0.62, 1.4); B(bar + h + 1.5, h === 0 ? r0 : five, 0.5, 0.45); }
        });
      });
    } else if (bassMode === 'tumbao') {
      bars.forEach((bar) => {
        const c = chordAt(chords, bar + 1.5), r0 = inRange(bassOf(c[0]), st.bass), five = bassOf(c[0]) !== D().rootOf(c[0]) ? r0 : r0 + 7 > 52 ? r0 - 5 : r0 + 7;
        const nb = bar + bpb < endB ? bar + bpb : startB, nc = chordAt(chords, nb);
        B(bar + 1.5, five, 0.6, 1.4);
        B(bar + 3, inRange(bassOf(nc[0]), st.bass), 0.66, 1.4);
      });
    }

    // ---- piano ----
    let skipDown = st.skipDown;
    bars.forEach((bar, bi) => {
      const inBar = chords.filter((c) => c[1] >= bar - 1e-6 && c[1] < bar + bpb - 1e-6);
      let pat;
      if (style === 'bossa' || style === 'latin') pat = COMP[style][bi % 2];
      else if (inBar.length > 1 && style !== 'ballad') {
        // two chords in the bar: one hit for each, on the beat or a swung eighth early
        pat = inBar.map((c, i) => { const o = c[1] - bar; const early = i > 0 && r() < 0.4 ? 0.5 : 0; return [o - early, Math.max(0.4, (i + 1 < inBar.length ? inBar[i + 1][1] - bar : bpb) - o - 0.6)]; });
        if (inBar[0][1] > bar + 1e-6) pat.unshift([0, 0.5]);
      } else if (style === 'ballad' && inBar.length > 1) pat = inBar.map((c, i) => [c[1] - bar, (i + 1 < inBar.length ? inBar[i + 1][1] : bar + bpb) - c[1] - 0.15]);
      else pat = pick(r, COMP[style]);
      pat.forEach(([o, d, nxt]) => {
        if (skipDown && o < 0.01) return;
        const cb = nxt ? Math.min(bar + bpb, endB - 1e-3) : bar + o + 0.01;
        const c = nxt && bar + bpb >= endB ? chords[0] : chordAt(chords, cb);
        st.voice = voiceLead(c[0], st.voice);
        const vel = (style === 'ballad' ? 0.35 : 0.42) + r() * 0.2 + (o % 1 ? 0.05 : 0);
        ev.push({ b: at(bar + o), k: 'p', v: st.voice, vel, d: d });
      });
      skipDown = pat.some((p) => p[2]);
    });
    st.skipDown = skipDown;

    // ---- drums ----
    const Dr = (b, k, vel) => ev.push({ b: at(b), k: 'd', s: k, v: vel });
    bars.forEach((bar, bi) => {
      const fill = bar === lastBar || marks.has(bar + bpb);
      if (n > 0 && bar === startB && Y.drums !== 'brush') Dr(bar, 'crash', 0.45);
      if (Y.drums === 'ride' || Y.drums === 'waltz' || Y.drums === 'five') {
        for (let x = 0; x < bpb; x++) {
          const back = Y.drums === 'waltz' ? x > 0 : x % 2 === 1;
          Dr(bar + x, 'ride', (back ? 0.5 : 0.4) + r() * 0.08);
          const skip = Y.drums === 'waltz' ? x === 1 : Y.drums === 'five' ? x === 1 || x === 4 : x % 2 === 1;
          if (skip && !(style === 'up' && r() < 0.3)) Dr(bar + x + 0.5, 'ride', 0.3 + r() * 0.06);
          if (Y.drums === 'waltz' ? x > 0 : Y.drums === 'five' ? x === 1 || x === 3 : x % 2 === 1) Dr(bar + x, 'hatPedal', 0.45);
          Dr(bar + x, 'kick', 0.05);
        }
        if (fill) {
          if (bpb >= 4) { Dr(bar + bpb - 2 + 0.5, 'snare', 0.3); Dr(bar + bpb - 1, 'snare', 0.42); Dr(bar + bpb - 0.5, 'kick', 0.45); }
          else Dr(bar + bpb - 0.5, 'snare', 0.4);
        } else if (r() < (style === 'up' ? 0.25 : 0.4)) {
          const o = Math.floor(r() * bpb) + (r() < 0.7 ? 0.5 : 0);
          Dr(bar + o, r() < 0.15 ? 'kick' : 'snare', r() < 0.12 ? 0.45 : 0.16 + r() * 0.1);
        }
      } else if (Y.drums === 'brush') {
        for (let x = 0; x < bpb; x += 2) ev.push({ b: at(bar + x), k: 'sweep', v: 0.8, d: 2 });
        for (let x = 1; x < bpb; x += 2) { ev.push({ b: at(bar + x), k: 'tap', v: 0.55 }); Dr(bar + x, 'hatPedal', 0.3); }
        if (fill) ev.push({ b: at(bar + bpb - 0.5), k: 'tap', v: 0.4 });
        Dr(bar, 'kick', 0.05);
      } else if (Y.drums === 'bossa') {
        const clave = bi % 2 === 0 ? [0, 1.5, 3] : [1, 2.5];
        clave.forEach((o) => Dr(bar + o, 'stick', 0.55));
        for (let x = 0; x < bpb; x += 0.5) Dr(bar + x, 'hatClosed', x % 1 ? 0.18 : 0.3);
        [0, 1.5, 2, 3.5].forEach((o) => Dr(bar + o, 'kick', o % 1 ? 0.15 : 0.3));
      } else if (Y.drums === 'latin') {
        const bell = bi % 2 === 0 ? [0, 1, 2, 2.5, 3.5] : [0, 1, 1.5, 2.5, 3.5];
        bell.forEach((o) => Dr(bar + o, 'bell', o % 1 ? 0.35 : 0.5));
        const clave = bi % 2 === 0 ? [1, 2] : [0, 1.5, 3];
        clave.forEach((o) => Dr(bar + o, 'stick', 0.5));
        [1.5, 3].forEach((o) => Dr(bar + o, 'kick', 0.3));
        if (fill) { Dr(bar + 3, 'snare', 0.4); Dr(bar + 3.5, 'snare', 0.45); }
      } else if (Y.drums === 'even') {
        for (let x = 0; x < bpb; x += 0.5) Dr(bar + x, 'ride', x % 1 ? 0.3 : 0.42);
        [1, 3].forEach((o) => Dr(bar + o, 'stick', 0.45));
        [0, 2.5].forEach((o) => Dr(bar + o, 'kick', 0.3));
        if (fill) { Dr(bar + 3, 'snare', 0.35); Dr(bar + 3.5, 'snare', 0.42); }
      }
    });
    ev.sort((a, b) => a.b - b.b);
    return ev;
  }

  // ---------- transport ----------
  const Player = {
    playing: false, ending: false, onBeat: null, ready: false,
    // playing on, not just ringing out after Stop
    get active() { return Player.playing && !Player.ending; },
    // the Play key: start, or stop. While the band is still loading or rings out, it never cancels what you asked for
    toggle(go) { if (!Player.active) go(); else if (Player._stop) Player.stop(); },
    tracks: { guitar: true, piano: true, bass: true, drums: true },
    gains: {},
    styleOf,
    setTrack(name, on) {
      Player.tracks[name] = on;
      if (Player.gains[name]) Player.gains[name].gain.setTargetAtTime(on ? Player.level(name) : 0, Audio.ctx().currentTime, 0.02);
    },
    // volume 0..10, 3 dB a step (0 is silent), times a per-instrument trim that makes the four equally loud at the same number
    vol: { guitar: 5, piano: 5, bass: 5, drums: 5 },
    trim: { guitar: 0.45, piano: 1.7, bass: 0.85, drums: 1 },
    level(name) { const v = Player.vol[name]; return v ? 0.125 * Math.pow(10, (v - 5) * 3 / 20) * Player.trim[name] : 0; },
    stepper: (name) => `<div class="vol" role="group" aria-label="${name} volume"><button data-vstep="-1" data-vof="${name}" aria-label="${name} softer">−</button><b data-vnow="${name}">${Player.vol[name]}</b><button data-vstep="1" data-vof="${name}" aria-label="${name} louder">+</button></div>`,
    async loadMix() { try { const m = await JBStore.get('settings', 'mix3'); if (m) Object.assign(Player.vol, m); } catch (e) {} },
    setVol(name, v) {
      Player.vol[name] = v = Math.max(0, Math.min(10, Math.round(v)));
      document.querySelectorAll(`[data-vnow="${name}"]`).forEach((b) => { b.textContent = v; });
      JBStore.put('settings', 'mix3', Player.vol).catch(() => {});
      if (Player.gains[name] && Player.tracks[name]) Player.gains[name].gain.setTargetAtTime(Player.level(name), Audio.ctx().currentTime, 0.02);
    },
    // start loading the samples early (on page open) so Play starts at once
    load() { return samplesFor(Audio.ctx()).then(() => { Player.ready = true; }, () => {}); },
    // view: {notes, chords}; opts: {tempo, loop, countIn, feel, bpb, style, startB, endB, head, marks, intro, ending,
    //        passes: [{notes, head, piano}] = a set list, one entry per time through, then the ending,
    //        ask: {at: [beats of the form], notes(pass, beat)} = called just before each of these beats, returns what the guitar plays from there,
    //        lead: beats at the start where the band only counts (the count-in bar of a take, with what you played in it),
    //        tape: {buffer, at, gain} = a recording, `at` = where beat 0 is in it, in seconds}
    // clock: once the band is running, {t0: audio time of the first beat, spb, L, swing, end}
    play(v, opts) {
      Player.stop();
      const ac = Audio.ctx();
      const token = {};
      Player._token = token;
      Player.playing = true;
      const sounds = (a) => Promise.race([samplesFor(a).catch(() => null), nap(12000).then(() => null)]);   // no sounds in 12 s: the plain synth trio plays
      (async () => {
        let a = ac, S = await sounds(a);
        if (Player._token !== token) return;
        if (!(await moving(a)) && Player._token === token) { if (window.JBInput && JBInput.on) { await JBInput.restart(true); a = Audio.ctx(); } else a = await Audio.reset(); S = await sounds(a); }
        if (Player._token === token) start(a, v, opts, S);
      })();
    },
    setLoop(on) { if (Player._setLoop) Player._setLoop(on); },
    // end with a final chord on the next downbeat, then stop
    end() {
      if (!Player._end) return Player.stop();
      Player._end();
    },
    stop() {
      Player._token = null;
      if (Player._stop) Player._stop();
      Player._stop = null; Player._setLoop = null; Player._end = null; Player.playing = false; Player.ending = false;
      if (Player.onBeat) Player.onBeat(null, 0);
      if (Player.onStop) Player.onStop();
    },
    // one note on its own, to hear what you wrote
    note(m) { const ac = Audio.ctx(), g = ac.createGain(); g.gain.value = Player.level('guitar'); g.connect(ac.destination); playPluck(ac, g, m, ac.currentTime + 0.01, 0.6, 0.9, 'gtr'); setTimeout(() => g.disconnect(), 1500); },
    // warm the pluck cache for a lick so the first notes are not late
    prepare(v) { const ac = Audio.ctx(); v.notes.forEach((n) => pluck(ac, n[0], 'gtr')); Player.load(); }
  };

  function start(ac, v, opts, S) {
    const bpb = opts.bpb || 4, spb = 60 / opts.tempo;
    // a lick plays the bars its notes cover; a whole tune (no notes) passes its own range
    const first = opts.startB != null ? opts.startB : Math.min(...v.notes.map((n) => n[1]));
    const startB = Math.floor(first / bpb) * bpb;
    const endN = opts.endB != null ? opts.endB : Math.max(...v.notes.map((n) => n[1] + n[2]), ...v.chords.map((c) => c[1] + c[2]));
    const endB = Math.max(startB + bpb, Math.ceil((endN - 0.05) / bpb) * bpb);
    const L = endB - startB, lead = opts.lead || 0, bandB = startB + lead;
    const style = styleOf(opts), Y = STYLES[style];
    const sw = Y.swing ? (style === 'ballad' ? 0.67 : swingRatio(opts.tempo)) : 0.5;
    const warp = (p) => { const b = Math.floor(p), f = p - b; return b + (f < 0.5 ? f * sw / 0.5 : sw + (f - 0.5) * (1 - sw) / 0.5); };
    const chords = v.chords.slice().sort((a, b) => a[1] - b[1]);
    if (chords[0][1] > bandB) chords[0] = [chords[0][0], bandB, chords[0][2] + chords[0][1] - bandB];
    const P = { chords, startB: bandB, endB, bpb, style, tempo: opts.tempo, head: !!opts.head, marks: opts.marks, seed: 12345 + Math.floor(Math.random() * 1e6) };
    const gst = { bass: null, voice: null, skipDown: false };
    // transcribed notes: only a straight eighth upbeat is swung; triplets and sixteenths stay where they were written
    const gw = (p) => { const b = Math.floor(p + 1e-9), f = p - b; return Math.abs(f - 0.5) < 0.02 ? b + sw : p; };
    const line = (notes) => notes.map((n) => ({ b: gw(n[1]) - startB, k: 'g', m: n[0], d: n[2] }));
    const guitar = line(v.notes);
    // a set list (opts.passes) gives every time through the form its own guitar line, and may leave the piano out
    const SL = opts.passes || null;
    if (SL) P.heads = SL.map((p) => !!p.head);
    const passEvents = (n) => {
      if (lead) { const ev = buildPass(P, n, gst).map((e) => Object.assign({}, e, { b: e.b + lead })); for (let i = 0; i < lead; i++) ev.push({ b: i, k: 'd', s: 'hatClosed', v: i % bpb ? 0.6 : 0.8 }); return ev.concat(guitar).sort((a, b) => a.b - b.b); }
      if (!SL) return buildPass(P, n, gst).concat(guitar).sort((a, b) => a.b - b.b);
      const ev = buildPass(P, n, gst);
      return (SL[n].piano === false ? ev.filter((e) => e.k !== 'p') : ev).concat(line(SL[n].notes || [])).sort((a, b) => a.b - b.b);
    };

    // mixer
    const master = ac.createGain(); master.gain.value = 0.9;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
    master.connect(comp).connect(ac.destination);
    Player.gains = {};
    ['guitar', 'piano', 'bass', 'drums'].forEach((t) => { const g = ac.createGain(); g.gain.value = Player.tracks[t] ? Player.level(t) : 0; g.connect(master); Player.gains[t] = g; });
    const G = Player.gains;
    const fire = (e, t) => {
      const j = (s) => t + (Math.random() - 0.5) * s;
      if (e.k === 'g') playPluck(ac, G.guitar, e.m, t, Math.min(e.d * spb, 2), 0.9, 'gtr');
      else if (e.k === 'b') { if (S) bassNote(ac, G.bass, S, e.m, j(0.01), e.v * (0.92 + Math.random() * 0.16), e.d * spb); else playPluck(ac, G.bass, e.m, t, spb * 0.92, 0.3, 'bass'); }
      else if (e.k === 'p') {
        const tt = j(0.014);
        e.v.forEach((m, i) => { const vv = e.vel * (0.9 + Math.random() * 0.2) * (i === e.v.length - 1 ? 1.05 : 0.95); if (S) pianoNote(ac, G.piano, S, m, tt + i * 0.004, vv, e.d * spb); else synthPiano(ac, G.piano, m, tt, vv, e.d * spb); });
      } else if (e.k === 'd') { const vv = Math.min(1, e.v * (0.9 + Math.random() * 0.2)); if (S) drum(ac, G.drums, S, e.s, j(0.006), vv); else synthDrum(ac, G.drums, e.s, t, vv); }
      else if (e.k === 'sweep') brushSweep(ac, G.drums, t, e.v, e.d * spb);
      else if (e.k === 'tap') brushTap(ac, G.drums, j(0.008), e.v);
    };

    // count-in on the hi-hat, then (on a whole tune) an intro: the band plays the last 4 bars
    const count = opts.countIn && !lead ? bpb : 0;
    const introBars = opts.intro && L >= 8 * bpb ? 4 : 0;
    const introL = introBars * bpb;
    const t0 = ac.currentTime + 0.15 + (count + introL) * spb;
    for (let i = 0; i < count; i++) {
      const t = t0 - (count + introL - i) * spb;
      if (S) drum(ac, G.drums, S, 'hatClosed', t, i === 0 ? 0.8 : 0.6); else synthDrum(ac, G.drums, 'hatClosed', t, 0.6);
    }
    if (introL) {
      const P2 = Object.assign({}, P, { startB: endB - introL, head: false, seed: P.seed + 1 });
      buildPass(P2, 1, gst).forEach((e) => { if (e.k === 'd' && e.s === 'crash') return; fire(e, t0 + (e.b - introL) * spb); });
    }
    Player.clock = { t0, spb, L, swing: sw, end: null };
    let loopN = 0, idx = 0, timer = 0, ev = passEvents(0), cutoff = Infinity;
    // questions to the page: what does the guitar play from here on
    const ask = opts.ask || null; let askPass = 0, askI = 0; const later = {};
    const askNow = () => {
      while (ask && t0 + (askPass * L + ask.at[askI] - startB) * spb < ac.currentTime + 0.35) {
        let got = []; try { got = line(ask.notes(askPass, ask.at[askI]) || []); } catch (e) { console.error(e); }
        if (askPass === loopN) ev = ev.slice(0, idx).concat(ev.slice(idx).concat(got).sort((a, b) => a.b - b.b)); else later[askPass] = (later[askPass] || []).concat(got);
        if (++askI === ask.at.length) { askI = 0; askPass++; }
      }
    };
    // a recording runs along, one stretch per time through
    const tapes = [];
    const tape = (n) => {
      if (!opts.tape) return;
      const { buffer, at, gain } = opts.tape, wait = Math.max(0, -(at + startB * spb)), off = Math.max(0, at + startB * spb), len = L * spb - wait; if (len <= 0 || off >= buffer.duration) return;
      const node = ac.createBufferSource(), g = ac.createGain(), t = t0 + n * L * spb + wait; if (t >= cutoff - 0.01) return; node.buffer = buffer; node.connect(g).connect(G.guitar);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain || 1, t + 0.008); g.gain.setValueAtTime(gain || 1, t + len - 0.01); g.gain.linearRampToValueAtTime(0, t + len);
      node.start(t, off, len); tapes.push({ node, g });
    };
    tape(0);
    const S2 = { loop: !!opts.loop || !!SL };
    function schedule() {
      askNow();
      const horizon = ac.currentTime + 0.2;
      for (;;) {
        if (idx >= ev.length) {
          if (SL && loopN + 1 >= SL.length) { if (Player._end) finale(t0 + SL.length * L * spb); return; }
          if (!S2.loop) { if (ac.currentTime > t0 + (loopN + 1) * L * spb + 0.3) Player.stop(); return; }
          idx = 0; loopN++; ev = passEvents(loopN); if (later[loopN]) { ev = ev.concat(later[loopN]).sort((a, b) => a.b - b.b); delete later[loopN]; } tape(loopN);
        }
        const e = ev[idx];
        const t = t0 + (loopN * L + e.b) * spb;
        if (t > horizon) return;
        idx++;
        if (t < ac.currentTime - 0.05 || t >= cutoff - 0.01) continue;
        fire(e, t);
      }
    }
    timer = setInterval(schedule, 25); schedule();
    let raf = 0;
    const tick = () => {
      const el = (ac.currentTime - t0) / spb;
      if (Player.onBeat) {
        if (el < 0) Player.onBeat(el < -introL ? null : endB + el, el < -introL ? Math.ceil(-el - introL) : 0, el >= -introL);
        else if (el * spb < cutoff - t0) Player.onBeat(startB + (S2.loop ? el % L : Math.min(el, L)), 0, false, Math.floor(el / L));
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    Player._stop = () => { clearInterval(timer); cancelAnimationFrame(raf); setTimeout(() => tapes.forEach((x) => { try { x.node.stop(); } catch (e) {} }), 200); try { master.gain.setTargetAtTime(0, ac.currentTime, 0.03); setTimeout(() => master.disconnect(), 400); } catch (e) {} };
    Player._setLoop = (on) => { S2.loop = on; };
    Player._end = () => {
      const now = ac.currentTime;
      if (now < t0) return Player.stop();
      const el = (now + 0.1 - t0) / spb;
      finale(t0 + Math.ceil(el / bpb) * bpb * spb);
    };
    // the band's last chord
    function finale(tEnd) {
      const now = ac.currentTime;
      cutoff = tEnd; Player.clock.end = tEnd;
      // your recording ends with the band's last bar; only the last chord rings on
      tapes.forEach((x) => { try { x.g.gain.setTargetAtTime(0, tEnd, 0.02); x.node.stop(tEnd + 0.15); } catch (e) {} });
      Player._end = null; Player.ending = true;
      const mine = Player._stop;   // only this run may be stopped when its last chord has rung out
      const sym = opts.ending || chords[0][0];
      const r0 = D().rootOf(sym);
      fire({ k: 'p', v: voiceLead(sym, null).concat([60 + r0 > 66 ? 48 + r0 : 60 + r0]), vel: 0.5, d: 3 / spb * 1 }, tEnd);
      if (S) { bassNote(ac, G.bass, S, 28 + D().mod(bassOf(sym) - 4, 12), tEnd, 0.7, 3); drum(ac, G.drums, S, 'crash', tEnd, 0.6); drum(ac, G.drums, S, 'kick', tEnd, 0.5); }
      setTimeout(() => { if (mine && Player._stop === mine) Player.stop(); }, (tEnd - now + 3.2) * 1000);
    }
  }
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-vstep]'); if (b) Player.setVol(b.dataset.vof, Player.vol[b.dataset.vof] + +b.dataset.vstep); });
  window.JBPlayer = Player;
})();
