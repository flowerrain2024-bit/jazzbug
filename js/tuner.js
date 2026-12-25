// Jazzbug tuner: the needle follows the guitar (iRig, or the microphone), string by string.
//   const t = JBTuner.listener(sampleRate); t.push(Float32Array); t.read() -> {hz, db} or null       (pure logic)
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const TUNINGS = { std: ['Standard', [40, 45, 50, 55, 59, 64]], half: ['Half step down', [39, 44, 49, 54, 58, 63]], dropd: ['Drop D', [38, 45, 50, 55, 59, 64]] };
  const IN_TUNE = 3;                        // cents

  // ---------- pitch, finer than the note tracker in pitch.js: the period is measured over many cycles ----------
  function listener(sr) {
    const dec = Math.max(1, Math.round(sr / 24000)), fs = sr / dec, W = Math.round(fs * 0.05), LONG = Math.round(fs * 0.062), size = W + LONG + 4;
    const tMin = Math.floor(fs / 700), tMax = Math.ceil(fs / 55), buf = new Float32Array(size), d = new Float32Array(tMax + 2);
    let at = 0, full = false, ph = 0, acc = 0;
    // low-pass at 1 kHz: the string's own note counts, not the pick and the high overtones
    const w0 = 2 * Math.PI * 1000 / fs, al = Math.sin(w0) / 1.414, a0 = 1 + al, b1 = (1 - Math.cos(w0)) / a0, b0 = b1 / 2, a1 = -2 * Math.cos(w0) / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    function push(x) {
      for (let i = 0; i < x.length; i++) {
        acc += x[i]; if (++ph < dec) continue;
        const v = acc / dec; acc = 0; ph = 0;
        const y = b0 * v + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y;
        buf[at] = y; if (++at === size) { at = 0; full = true; }
      }
    }
    function read() {
      if (!full) return null;
      const s = new Float32Array(size); s.set(buf.subarray(at)); s.set(buf.subarray(0, at), size - at);
      let mean = 0; for (let i = 0; i < size; i++) mean += s[i]; mean /= size;
      let e = 0; for (let i = 0; i < size; i++) { s[i] -= mean; e += s[i] * s[i]; }
      const db = 10 * Math.log10(e / size + 1e-12);
      if (db < -66) return null;
      const diff = (t) => { let q = 0; for (let i = 0; i < W; i++) { const y = s[i] - s[i + t]; q += y * y; } return q; };
      const vertex = (a, b, c) => { const q = a - 2 * b + c; return q > 0 ? Math.max(-1, Math.min(1, 0.5 * (a - c) / q)) : 0; };
      let run = 0, tau = -1; d[0] = 1;
      for (let t = 1; t <= tMax + 1; t++) { const q = diff(t); run += q; d[t] = run > 0 ? q * t / run : 1; }
      for (let t = tMin; t <= tMax; t++) if (d[t] < 0.12 && d[t] <= d[t + 1]) { tau = t; break; }
      if (tau < 1) return null;
      let p = tau + vertex(d[tau - 1], d[tau], d[tau + 1]);
      // the same period again after 2, 4, 8 ... cycles: the error is shared out over all of them
      for (let k = 2; k * p < LONG - 2; k *= 2) {
        const c = Math.round(k * p); let best = c, q = Infinity;
        for (let t = c - 2; t <= c + 2; t++) { const v = diff(t); if (v < q) { q = v; best = t; } }
        p = (best + vertex(diff(best - 1), q, diff(best + 1))) / k;
      }
      return { hz: fs / p, db };
    }
    return { push, read };
  }

  // ---------- the page ----------
  let st = null;
  const freq = (m) => st.ref * Math.pow(2, (m - 69) / 12);
  const nameOf = (m) => [NOTE[m % 12], Math.floor(m / 12) - 1];
  const strings = () => TUNINGS[st.tuning][1];
  const P = (c, r) => { const a = (c * 0.9 - 90) * Math.PI / 180; return [(380 + r * Math.cos(a)).toFixed(1), (340 + r * Math.sin(a)).toFixed(1)]; };

  function render() {
    let ticks = '', labels = '';
    for (let c = -50; c <= 50; c += 5) { const big = c % 25 === 0, a = P(c, 252), b = P(c, big ? 212 : 230); ticks += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke-width="${big ? 4 : 2}"/>`; }
    [-50, -25, 0, 25, 50].forEach((c) => { const p = P(c, 190); labels += `<text x="${p[0]}" y="${+p[1] + 6}">${c > 0 ? '+' + c : c}</text>`; });
    return `<section class="tuner" id="tuner">
      <div class="tu-main">
        <div class="tu-case"><div class="tu-face">
          <svg viewBox="0 0 760 380" role="img" aria-label="Tuning meter">
            <path d="M150,330 A230,230 0 0 1 610,330" fill="none" stroke="#E2D2AE" stroke-width="44"/>
            <path d="M364,103 A230,230 0 0 1 396,103" fill="none" stroke="#6B7A2E" stroke-width="44" opacity=".55"/>
            <g stroke="#1E1A16">${ticks}</g><g class="tu-num" text-anchor="middle">${labels}</g>
            <text class="tu-side" x="170" y="365">FLAT ♭</text><text class="tu-side" x="590" y="365" text-anchor="end">♯ SHARP</text>
            <text class="tu-cents" x="380" y="250" text-anchor="middle">cents</text>
            <g id="tuNeedle" class="off"><line x1="380" y1="340" x2="380" y2="96" stroke="#B3261E" stroke-width="5" stroke-linecap="round"/></g>
            <circle cx="380" cy="340" r="20" fill="#2B2520"/><circle cx="380" cy="340" r="7" fill="#D6AE62"/>
          </svg>
          <span class="tu-model">JAZZBUG · TUNER</span><span class="tu-stamp" id="tuStamp">PLAY A STRING</span>
        </div></div>
        <div class="tu-read"><div class="tu-note"><span id="tuNote">–</span><small id="tuOct"></small></div>
          <div><div class="tu-hz" id="tuHz">— Hz</div><div class="label" id="tuCents">Play one string at a time</div></div></div>
        <div class="tu-strings" role="group" aria-label="String" id="tuStrings"></div>
      </div>
      <aside class="tu-side-col">
        <div class="card tu-card"><div class="label">Input</div>
          <div class="tu-in"><div id="tuIn">Off</div><canvas id="tuWave" width="600" height="80" aria-label="Live input waveform"></canvas><span class="mono" id="tuLevel">— dB</span></div>
          <button class="key-btn red" id="tuListen">Listen</button></div>
        <div class="card tu-card"><div class="label">Reference pitch</div>
          <div class="tu-ref"><button class="key-btn" data-ref="-1" aria-label="Lower reference">−</button><div><b id="tuRef"></b><span class="label">A4 · Hz</span></div><button class="key-btn" data-ref="1" aria-label="Raise reference">+</button></div>
          <div class="label">Tuning</div><div class="chips" style="margin: 0" id="tuTunings"></div>
          <button class="key-btn" id="tuTone">Play reference tone</button></div>
      </aside></section>`;
  }

  function drawKeys() {
    $('#tuRef').textContent = st.ref;
    $('#tuTunings').innerHTML = Object.entries(TUNINGS).map(([k, v]) => `<button class="chip small ${k === st.tuning ? 'on' : ''}" data-tuning="${k}" aria-pressed="${k === st.tuning}">${v[0]}</button>`).join('');
    $('#tuStrings').innerHTML = `<button class="tu-str auto ${st.lock == null ? 'on' : ''}" data-str="auto" aria-pressed="${st.lock == null}"><b>Auto</b><span>any string</span></button>` +
      strings().map((m, i) => `<button class="tu-str ${st.lock === i ? 'on' : ''}" data-str="${i}" aria-pressed="${st.lock === i}"><b>${nameOf(m)[0]}</b><span>${['6th', '5th', '4th', '3rd', '2nd', '1st'][i]}</span></button>`).join('');
  }
  const save = () => JBStore.put('settings', 'tuner', { ref: st.ref, tuning: st.tuning }).catch(() => {});

  function show(hz) {
    const S = strings(), cents = (m) => 1200 * Math.log2(hz / freq(m));
    const i = st.lock != null ? st.lock : S.reduce((b, m, k) => (Math.abs(cents(m)) < Math.abs(cents(S[b])) ? k : b), 0);
    const c = cents(S[i]), ok = Math.abs(c) <= IN_TUNE, [n, o] = nameOf(S[i]);
    st.last = i;
    $('#tuNeedle').classList.remove('off'); $('#tuNeedle').style.transform = `rotate(${Math.max(-52, Math.min(52, c)) * 0.9}deg)`;
    $('#tuNote').textContent = n; $('#tuOct').textContent = o;
    $('#tuHz').textContent = hz.toFixed(1) + ' Hz';
    $('#tuCents').textContent = `${c > 0 ? '+' : c < 0 ? '−' : ''}${Math.abs(Math.round(c))} cents · target ${freq(S[i]).toFixed(1)} Hz`;
    const s = $('#tuStamp'); s.textContent = ok ? 'IN TUNE' : c < 0 ? 'FLAT · TUNE UP' : 'SHARP · TUNE DOWN'; s.className = 'tu-stamp ' + (ok ? 'ok' : 'no');
    document.querySelectorAll('.tu-str').forEach((b) => b.classList.toggle('hear', b.dataset.str === String(i)));
  }
  function quiet() {
    $('#tuNeedle').classList.add('off'); $('#tuStamp').textContent = 'PLAY A STRING'; $('#tuStamp').className = 'tu-stamp';
    document.querySelectorAll('.tu-str.hear').forEach((b) => b.classList.remove('hear'));
  }

  async function listen() {
    const me = st, btn = $('#tuListen'); btn.textContent = 'Starting…';
    try {
      await JBInput.start($('#tuWave'), $('#tuIn'), $('#tuLevel'));
      if (st !== me || !JBInput.ready) { if (st === me) btn.textContent = 'Listen'; return; }
      const L = listener(JBAudio.ctx().sampleRate);
      const tap = await JBInput.tap((x) => L.push(x));
      if (st !== me) { tap.stop(); return; }
      me.tap = tap; btn.textContent = 'Stop listening';
      let got = [], silent = 0;
      me.timer = setInterval(() => {
        if (performance.now() < (me.toneUntil || 0)) return;          // the reference tone itself is not tuned
        const r = L.read();
        if (!r) { if (++silent === 20) { got = []; quiet(); } return; }
        silent = 0;
        // the middle of the last readings; a new string starts afresh
        if (got.length && Math.abs(1200 * Math.log2(r.hz / got[got.length - 1])) > 60) got = [];
        got.push(r.hz); if (got.length > 7) got.shift();
        if (got.length >= 3) show(got.slice().sort((a, b) => a - b)[got.length >> 1]);
      }, 60);
    } catch (e) { if (st === me) { $('#tuIn').textContent = 'No input: ' + e.message; stop(); } }
  }
  function idle() { if (st) { clearInterval(st.timer); if (st.tap) st.tap.stop(); st.tap = null; } }
  // the input was taken away: listen again once it is back
  function lost() { const me = st; idle(); const wait = setInterval(() => { if (st !== me) clearInterval(wait); else if (!JBInput.waiting) { clearInterval(wait); if (JBInput.ready) listen(); else if ($('#tuListen')) { $('#tuListen').textContent = 'Listen'; quiet(); } } }, 400); }
  function stop() {
    idle(); JBInput.stop();
    const b = $('#tuListen'); if (b) { b.textContent = 'Listen'; if (!/^No input/.test($('#tuIn').textContent)) $('#tuIn').textContent = 'Off'; $('#tuLevel').textContent = '— dB'; quiet(); }
  }
  function tone() {
    const ac = JBAudio.ctx(), m = strings()[st.lock != null ? st.lock : st.last == null ? 1 : st.last], t = ac.currentTime + 0.02, out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(0.22, t + 0.03); out.gain.setValueAtTime(0.22, t + 2); out.gain.exponentialRampToValueAtTime(0.0005, t + 2.6); out.connect(ac.destination);
    [[1, 1], [2, 0.45], [3, 0.25], [4, 0.12]].forEach(([k, v]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = freq(m) * k; g.gain.value = v; o.connect(g).connect(out); o.start(t); o.stop(t + 2.7); });
    st.toneUntil = performance.now() + 2800;
  }

  async function mount() {
    const me = st = { ref: 440, tuning: 'std', lock: null, last: null, timer: 0, tap: null, monitor: JBInput.monitor, was: JBInput.on };
    JBInput.setMonitor(false);                // a held string would sound like feedback, and tuning needs no headphone sound
    try { const s = await JBStore.get('settings', 'tuner'); if (s && TUNINGS[s.tuning]) { me.ref = s.ref; me.tuning = s.tuning; } } catch (e) {}
    if (st !== me) return;
    drawKeys();
    $('#tuner').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.str) { st.lock = b.dataset.str === 'auto' || st.lock === +b.dataset.str ? null : +b.dataset.str; drawKeys(); quiet(); }
      else if (b.dataset.ref) { st.ref = Math.max(432, Math.min(446, st.ref + +b.dataset.ref)); save(); drawKeys(); }
      else if (b.dataset.tuning) { st.tuning = b.dataset.tuning; st.lock = null; st.last = null; save(); drawKeys(); quiet(); }
      else if (b.id === 'tuTone') tone();
      else if (b.id === 'tuListen') { if (st.tap || JBInput.on) stop(); else listen(); }
    });
    JBInput.onFeedback = null; JBInput.onLost = lost;
    listen();
  }
  // the guitar stays connected; only the iPad's own microphone, opened just for tuning, is closed again
  function leave() { if (!st) return; idle(); JBInput.onLost = null; if (JBInput.builtin && !st.was) JBInput.stop(); JBInput.detach(); JBInput.setMonitor(st.monitor); st = null; }

  window.JBTuner = { listener, render, mount, leave };
})();
