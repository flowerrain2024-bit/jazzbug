// Jazzbug player: plays a lick with a light trio (walking bass, piano comping, ride cymbal).
// Phase 2 sound: synthesized (plucked-string model for guitar and bass). Real samples come in phase 3.
(function () {
  'use strict';
  const D = () => window.JBData;
  let ctx = null;
  const Audio = {
    ctx() {
      if (!ctx || ctx.state === 'closed') ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    },
    // after the mic opens on iOS the old engine can go silent: start a fresh one
    async reset() { if (ctx) { try { await ctx.close(); } catch (e) {} } ctx = null; return Audio.ctx(); }
  };
  window.JBAudio = Audio;

  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  // ---- plucked string (Karplus–Strong), one buffer per pitch, cached ----
  const cache = {};
  function pluck(ac, midi, kind) {
    const key = kind + midi + '@' + ac.sampleRate;
    if (cache[key]) return cache[key];
    const sr = ac.sampleRate, secs = kind === 'bass' ? 1.6 : 2.2;
    const len = Math.floor(sr * secs), N = Math.max(2, Math.round(sr / hz(midi)));
    const buf = ac.createBuffer(1, len, sr), y = buf.getChannelData(0);
    // excitation: a finger-like pluck shape (triangle, plucked near the neck) with a little dark noise,
    // smoothed so the attack is round, like a clean archtop on the neck pickup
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
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  // ---- voices ----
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
  function playPiano(ac, out, midis, t, dur, vel) {
    midis.forEach((m) => {
      const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = hz(m); o2.frequency.value = hz(m) * 2;
      const g2 = ac.createGain(); g2.gain.value = 0.25;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vel, t + 0.008);
      g.gain.exponentialRampToValueAtTime(vel * 0.35, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0005, t + dur + 0.15);
      o.connect(g); o2.connect(g2).connect(g); g.connect(out);
      o.start(t); o2.start(t); o.stop(t + dur + 0.2); o2.stop(t + dur + 0.2);
    });
  }
  function playCymbal(ac, out, t, vel, hat) {
    const s = ac.createBufferSource(); s.buffer = noise(ac);
    const f = ac.createBiquadFilter(); f.type = hat ? 'bandpass' : 'highpass'; f.frequency.value = hat ? 9000 : 6500; if (hat) f.Q.value = 1.2;
    const g = ac.createGain(); const len = hat ? 0.06 : 0.45;
    g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + len + 0.02);
  }
  function playKick(ac, out, t, vel) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
  }

  // ---- accompaniment from the chord list ----
  const VOICING = { maj: [4, 7, 11, 14], min: [3, 7, 10, 14], dom: [4, 9, 10, 14], sus: [5, 7, 10, 14], hd: [3, 6, 10, 12], dim: [0, 3, 6, 9] };
  function chordAt(chords, b) {
    let c = chords[0];
    for (const x of chords) if (x[1] <= b + 1e-6) c = x;
    return c;
  }
  function voicing(sym) {
    const r = D().rootOf(sym), q = D().quality(sym);
    let base = 48 + r; if (base > 55) base -= 12;
    return VOICING[q].map((i) => base + i).map((m) => (m > 70 ? m - 12 : m));
  }
  function walk(chords, a, b) {
    // one bass note per beat: root on a chord's first beat, chord tones in between, chromatic approach into the next chord
    const out = [];
    let prev = null;
    for (let x = a; x < b; x++) {
      const c = chordAt(chords, x), r = D().rootOf(c[0]), q = D().quality(c[0]);
      const next = chordAt(chords, x + 1), nr = D().rootOf(next[0]);
      const changes = next !== c || x + 1 >= b;
      const ct = D().CT[q];
      let target;
      if (Math.abs(x - c[1]) < 1e-6 || x === a) target = r;
      else if (changes) target = nr + (prev !== null && (prev % 12) > nr ? 1 : -1);
      else target = r + ct[1 + ((x - c[1]) % 3) % (ct.length - 1)];
      let m = 33 + D().mod(target - 33, 12); // E1..D#2 region
      if (prev !== null && Math.abs(m - prev) > 7) m += m > prev ? -12 : 12;
      if (m < 28) m += 12; if (m > 50) m -= 12;
      out.push([x, m]); prev = m;
    }
    return out;
  }

  // ---- transport ----
  const Player = {
    playing: false, onBeat: null,
    tracks: { guitar: true, piano: true, bass: true, drums: true },
    gains: {},
    setTrack(name, on) {
      Player.tracks[name] = on;
      if (Player.gains[name]) Player.gains[name].gain.setTargetAtTime(on ? Player.level(name) : 0, Audio.ctx().currentTime, 0.02);
    },
    // slider 0..1 -> gain: squared so the bottom of the slider is fine control, times a per-instrument trim
    // (guitar, bass and drums synthesise much louder than the piano)
    vol: { guitar: 0.5, piano: 0.55, bass: 0.5, drums: 0.5 },
    trim: { guitar: 0.45, piano: 1, bass: 0.3, drums: 0.3 },
    level(name) { const v = Player.vol[name]; return v * v * Player.trim[name]; },
    setVol(name, v) {
      Player.vol[name] = v;
      if (Player.gains[name] && Player.tracks[name]) Player.gains[name].gain.setTargetAtTime(Player.level(name), Audio.ctx().currentTime, 0.02);
    },
    // lick view: {notes, chords}; opts: {tempo, loop, countIn, feel, bpb}
    play(v, opts) {
      Player.stop();
      const ac = Audio.ctx();
      const bpb = opts.bpb || 4, spb = 60 / opts.tempo;
      // a lick plays the bars its notes cover; a whole tune (no notes) passes its own range
      const first = opts.startB != null ? opts.startB : Math.min(...v.notes.map((n) => n[1]));
      const startB = Math.floor(first / bpb) * bpb;
      const endN = opts.endB != null ? opts.endB : Math.max(...v.notes.map((n) => n[1] + n[2]), ...v.chords.map((c) => c[1] + c[2]));
      const endB = Math.max(startB + bpb, Math.ceil((endN - 0.05) / bpb) * bpb);
      const L = endB - startB;
      const swing = opts.feel === 'SWING' || !opts.feel ? Math.max(0.55, Math.min(0.66, 0.66 - (opts.tempo - 120) / 120 * 0.1)) : 0.5;
      const warp = (p) => { const b = Math.floor(p), f = p - b; return b + (f < 0.5 ? f * swing / 0.5 : swing + (f - 0.5) * (1 - swing) / 0.5); };
      const chords = v.chords.slice().sort((a, b) => a[1] - b[1]);
      if (chords[0][1] > startB) chords[0] = [chords[0][0], startB, chords[0][2] + chords[0][1] - startB];
      // events in beats from startB
      const ev = [];
      v.notes.forEach((n) => ev.push({ b: warp(n[1]) - startB, k: 'g', m: n[0], d: n[2] }));
      walk(chords, startB, endB).forEach(([x, m]) => ev.push({ b: x - startB, k: 'b', m }));
      for (let bar = startB; bar < endB; bar += bpb) {
        const c1 = chordAt(chords, bar);
        ev.push({ b: bar - startB, k: 'p', v: voicing(c1[0]), d: 0.7 });
        const c2 = chordAt(chords, bar + 2 - 0.5);
        if (bpb === 4) ev.push({ b: warp(bar + 1.5) - startB, k: 'p', v: voicing(c2[0]), d: 0.5 });
        chords.forEach((c) => { if (c[1] > bar + 0.01 && c[1] < bar + bpb && Math.abs(c[1] - (bar + 2)) < 0.01) ev.push({ b: c[1] - startB, k: 'p', v: voicing(c[0]), d: 0.6 }); });
        for (let x = 0; x < bpb; x++) {
          ev.push({ b: bar + x - startB, k: 'r', v: x % 2 ? 0.16 : 0.22 });
          if (x % 2 === 1) { ev.push({ b: warp(bar + x + 0.5) - startB, k: 'r', v: 0.12 }); ev.push({ b: bar + x - startB, k: 'h' }); }
          ev.push({ b: bar + x - startB, k: 'k' });
        }
      }
      ev.sort((a, b) => a.b - b.b);
      // mixer
      const master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
      Player.gains = {};
      ['guitar', 'piano', 'bass', 'drums'].forEach((t) => { const g = ac.createGain(); g.gain.value = Player.tracks[t] ? Player.level(t) : 0; g.connect(master); Player.gains[t] = g; });
      const count = opts.countIn ? bpb : 0;
      const t0 = ac.currentTime + 0.12 + count * spb;
      for (let i = 0; i < count; i++) playCymbal(ac, Player.gains.drums, t0 - (count - i) * spb, i === 0 ? 0.5 : 0.35, true);
      let loopN = 0, idx = 0, timer = 0;
      const S = { t0, spb, L, startB, loop: !!opts.loop, master };
      function schedule() {
        const horizon = ac.currentTime + 0.15;
        for (;;) {
          if (idx >= ev.length) {
            if (!S.loop) { if (ac.currentTime > S.t0 + (loopN + 1) * L * spb + 0.3) Player.stop(); return; }
            idx = 0; loopN++;
          }
          const e = ev[idx];
          const t = S.t0 + (loopN * L + e.b) * spb;
          if (t > horizon) return;
          idx++;
          if (t < ac.currentTime - 0.05) continue;
          if (e.k === 'g') playPluck(ac, Player.gains.guitar, e.m, t, Math.min(e.d * spb, 2), 0.9, 'gtr');
          else if (e.k === 'b') playPluck(ac, Player.gains.bass, e.m, t, spb * 0.92, 0.9, 'bass');
          else if (e.k === 'p') playPiano(ac, Player.gains.piano, e.v, t, e.d * spb, 0.12);
          else if (e.k === 'r') playCymbal(ac, Player.gains.drums, t, e.v, false);
          else if (e.k === 'h') playCymbal(ac, Player.gains.drums, t, 0.18, true);
          else if (e.k === 'k') playKick(ac, Player.gains.drums, t, 0.12);
        }
      }
      timer = setInterval(schedule, 25); schedule();
      let raf = 0;
      const tick = () => {
        const el = (ac.currentTime - S.t0) / spb;
        if (Player.onBeat) Player.onBeat(el < 0 ? null : startB + (S.loop ? el % L : Math.min(el, L)), el < 0 ? Math.ceil(-el) : 0);
        raf = requestAnimationFrame(tick);
      };
      tick();
      Player.playing = true;
      Player._stop = () => { clearInterval(timer); cancelAnimationFrame(raf); try { master.gain.setTargetAtTime(0, ac.currentTime, 0.03); setTimeout(() => master.disconnect(), 300); } catch (e) {} };
      Player._setLoop = (on) => { S.loop = on; };
    },
    setLoop(on) { if (Player._setLoop) Player._setLoop(on); },
    stop() {
      if (Player._stop) Player._stop();
      Player._stop = null; Player._setLoop = null; Player.playing = false;
      if (Player.onBeat) Player.onBeat(null, 0);
      if (Player.onStop) Player.onStop();
    },
    // warm the pluck cache for a lick so the first notes are not late
    prepare(v) { const ac = Audio.ctx(); v.notes.forEach((n) => pluck(ac, n[0], 'gtr')); }
  };
  window.JBPlayer = Player;
})();
