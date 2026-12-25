// Phase 0 device check: can this iPad run Jazzbug well?
// Each test writes a one-line result into `results`; "Copy report" collects them for Claude.
(function () {
  'use strict';
  const BUILD = '1.2.1'; // keep in step with sw.js VERSION
  const results = {};
  let ctx = null;            // shared AudioContext (created on first tap — iOS rule)
  let stopFns = [];          // cleanup when leaving the page
  const heldBuffers = [];    // sample-memory test keeps these alive on purpose

  const $ = (sel) => document.querySelector(sel);
  const setStamp = (id, state, text) => { const el = $('#st-' + id); if (!el) return; el.className = 'stamp ' + (state === 'ok' ? 'ok' : state === 'bad' ? '' : 'wait'); el.textContent = text; };
  const say = (id, text) => { const el = $('#out-' + id); if (el) el.textContent = text; };
  const record = (id, line, state) => { results[id] = (state === 'ok' ? 'PASS ' : state === 'bad' ? 'FAIL ' : 'INFO ') + line; };
  const audio = () => { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); if (ctx.state === 'suspended') ctx.resume(); return ctx; };
  const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); };

  // Share a file to the iOS share sheet (→ Save to Files → iCloud Drive/Jazzbug), or download on desktop.
  async function saveFile(blob, name) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return 'downloaded';
  }

  const card = (id, n, title, text, body) => `
    <section class="test" aria-labelledby="h-${id}">
      <header><span class="num">${n}</span><h2 id="h-${id}">${title}</h2><span class="stamp wait" id="st-${id}">NOT RUN</span></header>
      <p>${text}</p>${body}
      <div class="readout" id="out-${id}" aria-live="polite"></div>
    </section>`;

  function render() {
    return `
    <div class="check-head">
      <div><div class="kicker">Phase 0 · foundation · build ${BUILD}</div><h1>Device check</h1></div>
      <p class="pencil" style="max-width: 460px; margin: 0">Run each test with headphones on and the iRig 2 plugged in. When you're done, tap Save report to Files and put it in iCloud Drive › Jazzbug.</p>
    </div>
    <div class="grid">
      ${card('device', 1, 'This device', 'Screen, storage space and whether Jazzbug is installed on the Home Screen.', '<div class="row"><button class="key-btn" id="b-device">Read device</button><button class="key-btn" id="b-persist">Keep my data</button></div>')}
      ${card('draw', 2, 'Drawing speed', 'Animates a 36-bar chart and a tab with a moving playhead for 6 seconds. Smooth = 55+ frames a second.', '<canvas id="cv-draw" width="1100" height="220" style="height: 160px"></canvas><div class="row"><button class="key-btn" id="b-draw">Run</button></div>')}
      ${card('sound', 3, 'Trio sound engine', 'Loads sample-sized audio into memory step by step (the real piano, bass and drums need 200–300 MB), then plays a swing trio loop to check the timing stays steady.', '<div class="row"><button class="key-btn" id="b-mem">Load +100 MB</button><button class="key-btn" id="b-trio">Play trio</button><button class="key-btn" id="b-trio-stop">Stop</button></div>')}
      ${card('input', 4, 'Guitar input (iRig 2)', 'Turn the iRig 2 volume up a little and play. You should see the wave move and your note appear. Safari will ask to use the microphone: tap Allow.', '<canvas id="cv-wave" width="1100" height="120" style="height: 90px"></canvas><div class="row"><span class="bignote" id="note">–</span><div style="flex: 1; min-width: 160px"><div class="meter"><i id="lvl"></i></div><div class="label" id="lvlTxt" style="margin-top: 6px">no signal</div></div></div><div class="row"><button class="key-btn" id="b-in">Listen</button><button class="key-btn" id="b-in-stop">Stop</button><button class="key-btn" id="b-mon">Hear guitar: ON</button><label class="label">Input <select id="sel-in" class="key-btn"><option value="">Auto (prefer iRig)</option></select></label></div>')}
      ${card('rec', 5, 'Record a take', 'Records your guitar for up to 30 seconds, plays it back, and saves it to Files (choose iCloud Drive › Jazzbug › 录音).', '<div class="row"><button class="key-btn red" id="b-rec">● Record</button><button class="key-btn" id="b-rec-stop">■ Stop</button><button class="key-btn" id="b-rec-save" disabled>Save to Files</button></div><audio id="take" controls hidden></audio>')}
      ${card('data', 6, 'Backup & private bundle', 'Saves a test practice mark, backs it up to Files, restores it, and imports a big file the way the private bundle (Real Book pages, melodies) will come from iCloud Drive.', '<div class="row"><button class="key-btn" id="b-mark">Save test mark</button><button class="key-btn" id="b-backup">Back up</button><label class="key-btn" for="f-restore">Restore…</label><label class="key-btn" for="f-bundle">Import bundle…</label></div><input type="file" id="f-restore" accept=".json,application/json"><input type="file" id="f-bundle">')}
    </div>
    <div class="row report"><button class="key-btn red" id="b-report-save">Save report to Files</button><button class="key-btn" id="b-report">Copy report</button><span class="pencil" id="reportMsg"></span></div>`;
  }

  // ---------- 1. device ----------
  async function testDevice() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const lines = [
      'Screen ' + screen.width + '×' + screen.height + ' @' + devicePixelRatio + 'x, window ' + innerWidth + '×' + innerHeight,
      'Home Screen app: ' + (standalone ? 'yes' : 'no (open in Safari → Share → Add to Home Screen)'),
      'Touch points: ' + (navigator.maxTouchPoints || 0) + ' · cores: ' + (navigator.hardwareConcurrency || '?')
    ];
    let state = 'ok';
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      const gb = (e.quota || 0) / 1e9;
      lines.push('Storage allowed: ' + gb.toFixed(1) + ' GB, used ' + ((e.usage || 0) / 1e6).toFixed(1) + ' MB');
      if (gb < 1) state = 'warn';
      const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      lines.push('Data protected from cleanup: ' + (persisted ? 'yes' : 'not yet (tap Keep my data)'));
    }
    say('device', lines.join('\n'));
    setStamp('device', state, state === 'ok' ? 'OK' : 'LOW SPACE');
    record('device', lines.join(' | '), state);
  }
  async function persist() {
    if (!(navigator.storage && navigator.storage.persist)) { say('device', 'This browser cannot protect site data. Backups to iCloud Drive matter even more.'); return; }
    const ok = await navigator.storage.persist();
    say('device', ok ? 'Done: Safari will keep Jazzbug data even when space runs low.' : 'Safari said no. Add Jazzbug to the Home Screen first, then try again.');
    testDevice();
  }

  // ---------- 2. drawing ----------
  function testDraw() {
    const cv = $('#cv-draw'), g = cv.getContext('2d');
    const css = getComputedStyle(document.body);
    const ink = css.getPropertyValue('--ink').trim(), red = css.getPropertyValue('--red').trim(), paper = css.getPropertyValue('--paper').trim(), rule = css.getPropertyValue('--rule').trim();
    const fam = ['#B3261E', '#2F5D9E', '#C8962A', '#2E7D74', '#6B7A2E'];
    const chords = ['Fm7','B♭m7','E♭7','A♭maj7','D♭maj7','G7','Cmaj7','Cmaj7','Cm7','Fm7','B♭7','E♭maj7'];
    const W = cv.width, H = cv.height, frames = [];
    let start = null, last = null, raf = 0;
    setStamp('draw', 'wait', 'RUNNING'); say('draw', 'Running…');
    function frame(t) {
      if (start === null) { start = t; last = t; }
      frames.push(t - last); last = t;
      const p = (t - start) / 1000;
      g.fillStyle = paper; g.fillRect(0, 0, W, H);
      // chart: 36 cells
      const cw = W / 18;
      for (let i = 0; i < 36; i++) {
        const x = (i % 18) * cw, y = i < 18 ? 0 : 46;
        g.fillStyle = fam[(i * 7) % 5]; g.globalAlpha = .85; g.fillRect(x + 2, y + 34, cw - 4, 6); g.globalAlpha = 1;
        g.strokeStyle = ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 42); g.stroke();
        g.fillStyle = ink; g.font = 'bold 15px "Libre Baskerville", Georgia, serif'; g.fillText(chords[i % 12], x + 5, y + 22);
      }
      // tab: 6 strings, 96 notes scrolling
      const top = 110, sg = 18;
      g.strokeStyle = rule; g.lineWidth = 1;
      for (let s = 0; s < 6; s++) { g.beginPath(); g.moveTo(0, top + s * sg); g.lineTo(W, top + s * sg); g.stroke(); }
      const off = (p * 120) % 44;
      g.font = 'bold 16px "Courier Prime", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let n = 0; n < 30; n++) {
        const x = n * 44 - off, s = (n * 5) % 6, f = (n * 7) % 15;
        g.fillStyle = paper; g.fillRect(x - 10, top + s * sg - 9, 20, 18);
        g.fillStyle = Math.abs(x - W / 2) < 22 ? red : ink; g.fillText(String(f), x, top + s * sg);
      }
      g.textAlign = 'start'; g.textBaseline = 'alphabetic';
      g.fillStyle = red; g.fillRect(W / 2 - 1.5, top - 16, 3, sg * 5 + 32);
      if (p < 6) raf = requestAnimationFrame(frame); else finish();
    }
    function finish() {
      const ft = frames.slice(5).sort((a, b) => a - b);
      const avg = ft.reduce((a, b) => a + b, 0) / ft.length;
      const fps = 1000 / avg, worst = ft[ft.length - 1], p95 = ft[Math.floor(ft.length * .95)];
      const state = fps >= 55 ? 'ok' : fps >= 40 ? 'warn' : 'bad';
      const line = fps.toFixed(0) + ' fps average, 95% of frames under ' + p95.toFixed(1) + ' ms, worst ' + worst.toFixed(0) + ' ms';
      say('draw', line); setStamp('draw', state, state === 'ok' ? 'SMOOTH' : state === 'warn' ? 'OK-ISH' : 'SLOW'); record('draw', line, state);
    }
    raf = requestAnimationFrame(frame);
    stopFns.push(() => cancelAnimationFrame(raf));
  }

  // ---------- 3. sound engine ----------
  function loadMem() {
    const ac = audio();
    const t0 = performance.now();
    // 100 MB of float32 stereo at 44.1 kHz ≈ 297 s of audio. Split into 30 s "samples" like real instrument files.
    const secs = 30, perBuf = secs * ac.sampleRate * 2 * 4, count = Math.round(100e6 / perBuf);
    try {
      for (let i = 0; i < count; i++) {
        const b = ac.createBuffer(2, secs * ac.sampleRate, ac.sampleRate);
        const d = b.getChannelData(0); for (let j = 0; j < d.length; j += 4096) d[j] = Math.random() * 1e-4; // touch pages so memory is really used
        heldBuffers.push(b);
      }
    } catch (e) {
      say('sound', 'Stopped at ' + mb() + ' MB: ' + e.message); setStamp('sound', 'bad', 'OUT OF MEMORY'); record('sound-mem', 'failed at ' + mb() + ' MB', 'bad'); return;
    }
    const ms = performance.now() - t0, total = mb();
    const state = total >= 300 ? 'ok' : 'wait';
    say('sound', 'Holding ' + total + ' MB of audio in memory (this step took ' + ms.toFixed(0) + ' ms).' + (total >= 300 ? '\nEnough for the full trio. Now tap Play trio.' : '\nTap again until 300 MB.'));
    if (total >= 300) setStamp('sound', 'ok', '300 MB OK');
    record('sound-mem', 'held ' + total + ' MB without crashing', state === 'ok' ? 'ok' : 'info');
  }
  const mb = () => Math.round(heldBuffers.reduce((a, b) => a + b.length * b.numberOfChannels * 4, 0) / 1e6);

  let trio = null;
  function playTrio() {
    const ac = audio();
    if (trio) return;
    const bpm = 160, beat = 60 / bpm, swing = 0.62;
    const master = ac.createGain(); master.gain.value = 0.7; master.connect(ac.destination);
    // short noise buffer for ride/hi-hat
    const nb = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate); const nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const ride = (t, v) => { const s = ac.createBufferSource(); s.buffer = nb; const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6500; const g = ac.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28); s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + 0.3); };
    const bass = (t, hz) => { const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = hz; const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.01); g.gain.exponentialRampToValueAtTime(0.05, t + beat * 0.9); o.connect(g).connect(master); o.start(t); o.stop(t + beat); };
    const piano = (t, hzs) => hzs.forEach((hz) => { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = hz; const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6); o.connect(g).connect(master); o.start(t); o.stop(t + 0.65); });
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    // ii–V–I–VI in F: Gm7 C7 Fmaj7 D7, walking bass
    const walk = [43, 46, 50, 49, 48, 52, 55, 54, 41, 45, 48, 51, 50, 54, 45, 44];
    const voicings = [[58, 62, 65, 69], [58, 62, 64, 69], [57, 60, 64, 67], [57, 60, 63, 66]];
    let next = ac.currentTime + 0.15, n = 0, lates = [], timer, lastTick = performance.now();
    function schedule() {
      const now = performance.now(); if (n > 0) lates.push(now - lastTick); lastTick = now;
      while (next < ac.currentTime + 0.12) {
        const bar = Math.floor(n / 4) % 4, b = n % 4;
        bass(next, hz(walk[(n % 16)]));
        ride(next, b % 2 ? 0.22 : 0.3);
        if (b === 1 || b === 3) ride(next + beat * swing, 0.14);
        if (b === 0 || (b === 2 && bar % 2)) piano(next + (b === 2 ? beat * swing : 0), voicings[bar].map(hz));
        next += beat; n++;
      }
    }
    timer = setInterval(schedule, 25); schedule();
    trio = { stop: () => { clearInterval(timer); master.disconnect(); trio = null; } };
    stopFns.push(() => trio && trio.stop());
    setTimeout(() => {
      if (!trio) return;
      const lat = ((ac.baseLatency || 0) + (ac.outputLatency || 0)) * 1000;
      const worstLate = lates.length ? Math.max(...lates) : 0;
      const state = worstLate < 100 ? 'ok' : 'bad';
      const line = 'trio at 160 BPM over 8 s: longest pause between scheduler ticks ' + worstLate.toFixed(0) + ' ms (must stay under 100; lookahead is 120), audio output latency ' + (lat ? lat.toFixed(0) + ' ms' : 'not reported') + ', sample rate ' + ac.sampleRate + ' Hz, memory held ' + mb() + ' MB';
      say('sound', line + (state === 'ok' ? '\nThe beat should sound steady. Did it?' : '\nThe beat may stutter: tell Claude.'));
      setStamp('sound', state, state === 'ok' ? 'STEADY' : 'STUTTERS');
      record('sound-trio', line, state);
    }, 8000);
    say('sound', 'Playing… listen for 8 seconds.');
  }

  // ---------- 4. guitar input ----------
  let input = null;
  // Chosen input device ('' = auto: prefer anything that is not the iPad's own microphone, e.g. the iRig 2 / headset input).
  let inputId = '';
  let goodId = ''; // the input on which Listen last heard the guitar; Record uses it too
  // Headphone monitoring: play the guitar back to the output while listening/recording.
  // Kept off for the iPad's own mic (speaker → mic feedback).
  let monitorOn = true, monGain = null, monLabel = '';
  // The iRig 2 arrives as a 2-channel input with the guitar on the left only. Sum L+R into one channel
  // (the silent side adds nothing), which the output then plays in both ears.
  function mono(ac, src) {
    const split = ac.createChannelSplitter(2);
    const m = ac.createGain();
    m.channelCount = 1; m.channelCountMode = 'explicit'; m.channelInterpretation = 'discrete';
    src.connect(split); split.connect(m, 0); split.connect(m, 1);
    return m;
  }
  function monitor(ac, src, label) {
    monLabel = label;
    monGain = ac.createGain();
    monGain.gain.value = monitorOn && !BUILTIN.test(label) ? 1 : 0;
    mono(ac, src).connect(monGain); monGain.connect(ac.destination);
    const lat = ((ac.baseLatency || 0) + (ac.outputLatency || 0)) * 1000;
    return lat ? ' · monitor delay ≈ ' + lat.toFixed(0) + ' ms + input' : '';
  }
  function toggleMonitor() {
    monitorOn = !monitorOn;
    const b = $('#b-mon'); if (b) b.textContent = 'Hear guitar: ' + (monitorOn ? 'ON' : 'OFF');
    if (monGain) monGain.gain.value = monitorOn && !BUILTIN.test(monLabel) ? 1 : 0;
  }
  const BUILTIN = /^(ipad|iphone)\b|built-?in|内建|内置|default/i;
  const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  const audioC = (base, id) => { const a = Object.assign({}, base); if (id) a.deviceId = { exact: id }; return { audio: Object.keys(a).length ? a : true }; };
  async function audioInputs() {
    try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'); } catch (e) { return []; }
  }
  // Opens the input; in auto mode, switches away from the built-in mic when another input is listed.
  async function openInput(base) {
    const want = inputId || goodId;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia(audioC(base, want)); }
    catch (e) { if (!want || inputId) throw e; goodId = ''; stream = await navigator.mediaDevices.getUserMedia(audioC(base, '')); }
    const list = await audioInputs(); // labels are only filled in after permission
    let picked = want;
    if (!inputId) {
      const cur = stream.getAudioTracks()[0];
      const curId = cur.getSettings ? cur.getSettings().deviceId : '';
      const ext = list.find((d) => d.label && !BUILTIN.test(d.label));
      if (ext && ext.deviceId !== curId && BUILTIN.test(cur.label || '')) {
        stream.getTracks().forEach((t) => t.stop());
        stream = await navigator.mediaDevices.getUserMedia(audioC(base, ext.deviceId));
        picked = ext.deviceId;
      }
    }
    fillPicker(list);
    return { stream, list, auto: !inputId, picked };
  }
  function fillPicker(list) {
    const sel = $('#sel-in'); if (!sel) return;
    sel.innerHTML = '<option value="">Auto (prefer iRig)</option>' + list.map((d, i) => '<option value="' + d.deviceId + '">' + (d.label || 'Input ' + (i + 1)).replace(/</g, '&lt;') + '</option>').join('');
    sel.value = inputId;
  }
  const seen = (list) => list.map((d) => d.label || '?').join(' | ') || 'none listed';
  async function listen() {
    if (input) return;
    JBInput.stop();             // the guitar input of the other pages would hold the iRig
    input = { stop: () => {} }; // guard against double taps while we start
    audio(); // touch the AudioContext inside the tap (iOS gesture rule)
    // Mode A = raw guitar (no voice processing). Mode B = Safari defaults, used if A gives digital silence on this iPad.
    const MODES = [
      { name: 'raw', a: RAW },
      { name: 'default', a: {} }
    ];
    let mode = 0, stream, src, an, mute, buf, label, ac, inputs = [], devId = '';
    async function open(m) {
      try { const r = await openInput(MODES[m].a); stream = r.stream; inputs = r.list; }
      catch (e) {
        input = null;
        say('input', 'No access to the input: ' + e.message + '\nOn iPad: Settings › Apps › Safari › Microphone › Allow, then reopen Jazzbug.');
        setStamp('input', 'bad', 'NO ACCESS'); record('input', 'getUserMedia failed: ' + e.name, 'bad'); return false;
      }
      // getUserMedia switches the iOS audio session to record mode, which can leave an older AudioContext
      // silent or suspended. Start a fresh one after the stream exists.
      if (ctx) { try { await ctx.close(); } catch (e) {} ctx = null; }
      ac = audio();
      try { await ac.resume(); } catch (e) {}
      const track = stream.getAudioTracks()[0];
      label = track.label || 'unnamed input';
      src = ac.createMediaStreamSource(stream);
      an = ac.createAnalyser(); an.fftSize = 2048;
      // Safari only processes nodes that lead to the speakers: route through a silent gain.
      mute = ac.createGain(); mute.gain.value = 0;
      src.connect(an); an.connect(mute); mute.connect(ac.destination);
      const monNote = monitor(ac, src, label);
      buf = new Float32Array(an.fftSize);
      const st = track.getSettings ? track.getSettings() : {};
      devId = st.deviceId || '';
      diag ='input "' + label + '" · mode ' + MODES[m].name + ' · track ' + track.readyState + (track.muted ? ' (muted)' : '') + ' · audio engine ' + ac.state + ' @' + ac.sampleRate + ' Hz' + (st.sampleRate ? ' · track ' + st.sampleRate + ' Hz' : '') + monNote + '\ninputs Safari can see: ' + seen(inputs);
      return true;
    }
    function close() { try { src.disconnect(); an.disconnect(); mute.disconnect(); monGain.disconnect(); } catch (e) {} monGain = null; if (stream) stream.getTracks().forEach((t) => t.stop()); }
    let diag = '';
    if (!(await open(0))) return;
    const cv = $('#cv-wave'), g = cv.getContext('2d');
    let raf = 0, peakDb = -200, notes = {}, t0 = performance.now(), switching = false, everNonZero = false;
    const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
    function loop() {
      if (switching) { raf = requestAnimationFrame(loop); return; }
      an.getFloatTimeDomainData(buf);
      let rms = 0; for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i]; rms = Math.sqrt(rms / buf.length);
      if (rms > 0) everNonZero = true;
      const db = 20 * Math.log10(rms || 1e-10); peakDb = Math.max(peakDb, db);
      // Exact zeros for 3 s = the audio path is dead (not just a quiet guitar): retry once with Safari's default mode.
      if (!everNonZero && mode === 0 && performance.now() - t0 > 3000) {
        switching = true; mode = 1; close();
        say('input', diag + '\nNo data at all in raw mode — retrying in Safari default mode…');
        open(1).then((ok) => { if (!ok) return; t0 = performance.now(); switching = false; say('input', diag + '\nPlay a few notes, then tap Stop.'); });
      }
      if (ac.state !== 'running') ac.resume().catch(() => {});
      const css = getComputedStyle(document.body);
      g.fillStyle = css.getPropertyValue('--paper'); g.fillRect(0, 0, cv.width, cv.height);
      g.strokeStyle = css.getPropertyValue('--ink'); g.lineWidth = 2; g.beginPath();
      for (let x = 0; x < cv.width; x++) { const v = buf[Math.floor(x / cv.width * buf.length)]; const y = cv.height / 2 - v * cv.height * 2.2; x ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
      $('#lvl').style.width = Math.max(0, Math.min(100, (db + 60) / 60 * 100)) + '%';
      $('#lvlTxt').textContent = (rms === 0 ? 'no data (engine ' + ac.state + ')' : db.toFixed(0) + ' dB') + (db > -3 ? ' — too loud, turn the iRig down' : db < -60 && rms > 0 ? ' — very quiet: turn the iRig gain up' : '');
      if (db > -50) {
        const f = pitch(buf, ac.sampleRate);
        if (f) { const m = 69 + 12 * Math.log2(f / 440), r = Math.round(m), c = Math.round((m - r) * 100); const nm = NAMES[(r % 12 + 12) % 12]; $('#note').textContent = nm; notes[nm] = 1; $('#lvlTxt').textContent += ' · ' + f.toFixed(1) + ' Hz ' + (c >= 0 ? '+' : '') + c + '¢'; }
      }
      raf = requestAnimationFrame(loop);
    }
    loop();
    input = { stop: () => { cancelAnimationFrame(raf); close(); input = null; report(); } };
    stopFns.push(() => input && input.stop());
    say('input', diag + '\nPlay a few notes, then tap Stop.');
    setStamp('input', 'wait', 'LISTENING');
    function report() {
      const heard = Object.keys(notes);
      const state = peakDb > -45 && heard.length ? 'ok' : 'bad';
      if (state === 'ok' && devId) goodId = devId;
      const onlyBuiltin = inputs.length && inputs.every((d) => BUILTIN.test(d.label || ''));
      const why = !everNonZero ? ' — no data reached the page at all (Safari audio path problem, not the guitar)'
        : state === 'ok' ? ''
        : onlyBuiltin ? ' — Safari only sees the iPad microphone, not the iRig: unplug and re-plug the iRig with Jazzbug open, then Listen again'
        : BUILTIN.test(label || '') ? ' — this is the iPad microphone: pick the iRig / headset input in the Input menu'
        : ' — signal is weak: turn the iRig 2 gain up';
      const line = diag + ' · loudest ' + (everNonZero ? peakDb.toFixed(0) + ' dB' : 'silence') + ' · notes heard: ' + (heard.join(' ') || 'none') + why;
      say('input', line); setStamp('input', state, state === 'ok' ? 'GUITAR HEARD' : 'NO GUITAR'); record('input', line, state);
    }
  }
  // Autocorrelation pitch detector (good enough for single guitar notes 80–1000 Hz).
  function pitch(b, sr) {
    const n = b.length, minLag = Math.floor(sr / 1000), maxLag = Math.floor(sr / 75);
    let best = -1, bestC = 0, prev = 1;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let c = 0; for (let i = 0; i < n - lag; i++) c += b[i] * b[i + lag];
      c /= n - lag;
      if (c > bestC && c > prev) { bestC = c; best = lag; }
      prev = c;
    }
    if (best < 0) return null;
    let e = 0; for (let i = 0; i < n; i++) e += b[i] * b[i]; e /= n;
    if (bestC < e * 0.5) return null;
    return sr / best;
  }

  // ---------- 5. record ----------
  let rec = null, lastTake = null;
  async function startRec() {
    if (rec) return;
    if (!window.MediaRecorder) { say('rec', 'This browser cannot record. iPadOS 14.3+ Safari can.'); setStamp('rec', 'bad', 'NO RECORDER'); record('rec', 'MediaRecorder missing', 'bad'); return; }
    if (input) input.stop(); // one input user at a time
    JBInput.stop(); rec = { stop: () => {} }; // guard against double taps
    audio();
    let stream;
    try { stream = (await openInput(RAW)).stream; }
    catch (e) { rec = null; say('rec', 'No access to the input: ' + e.message); setStamp('rec', 'bad', 'NO ACCESS'); return; }
    const track = stream.getAudioTracks()[0];
    const label = track.label || 'unnamed input';
    // Record through the same Web Audio path that Listen proved works (iPad Safari's MediaRecorder can
    // otherwise fall back to the built-in mic). Fresh engine after the mic opens, as in Listen.
    if (ctx) { try { await ctx.close(); } catch (e) {} ctx = null; }
    const ac = audio(); try { await ac.resume(); } catch (e) {}
    const src = ac.createMediaStreamSource(stream);
    const an = ac.createAnalyser(); an.fftSize = 2048;
    const mute = ac.createGain(); mute.gain.value = 0;
    src.connect(an); an.connect(mute); mute.connect(ac.destination);
    monitor(ac, src, label);
    let recStream = stream, via = 'direct';
    if (ac.createMediaStreamDestination) { const dest = ac.createMediaStreamDestination(); try { dest.channelCount = 1; } catch (e) {} mono(ac, src).connect(dest); recStream = dest.stream; via = 'audio engine'; }
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    let mr;
    try { mr = new MediaRecorder(recStream, type ? { mimeType: type } : undefined); }
    catch (e) { mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined); via = 'direct'; }
    const chunks = []; const t0 = performance.now();
    const buf = new Float32Array(an.fftSize); let peak = -200, raf = 0;
    const meter = () => {
      an.getFloatTimeDomainData(buf);
      let r = 0; for (let i = 0; i < buf.length; i++) r += buf[i] * buf[i]; r = Math.sqrt(r / buf.length);
      const db = 20 * Math.log10(r || 1e-10); peak = Math.max(peak, db);
      say('rec', 'Recording from "' + label + '" (' + via + ')… level ' + (r ? db.toFixed(0) + ' dB' : 'no data') + '. Play, then tap Stop.');
      raf = requestAnimationFrame(meter);
    };
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      cancelAnimationFrame(raf);
      try { src.disconnect(); an.disconnect(); mute.disconnect(); monGain.disconnect(); } catch (e) {} monGain = null;
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: mr.mimeType || type || 'audio/mp4' });
      const secs = (performance.now() - t0) / 1000;
      lastTake = blob;
      const a = $('#take'); if (a) { a.src = URL.createObjectURL(blob); a.hidden = false; }
      const btn = $('#b-rec-save'); if (btn) btn.disabled = false;
      const line = secs.toFixed(1) + ' s recorded from "' + label + '" via ' + via + ' as ' + (blob.type || 'unknown') + ', ' + (blob.size / 1024).toFixed(0) + ' KB, loudest ' + peak.toFixed(0) + ' dB' + (BUILTIN.test(label) ? ' — this is the iPad microphone: run Listen first so Record can use the iRig' : '');
      const state = blob.size > 2000 && !BUILTIN.test(label) ? 'ok' : 'bad';
      say('rec', line + '\nPlay it back above. Then Save to Files.'); setStamp('rec', state, state === 'ok' ? 'RECORDED' : 'EMPTY'); record('rec', line, state);
      rec = null;
    };
    mr.start(1000);
    const cap = setTimeout(() => mr.state === 'recording' && mr.stop(), 30000);
    rec = { stop: () => { clearTimeout(cap); if (mr.state === 'recording') mr.stop(); } };
    stopFns.push(() => rec && rec.stop());
    setStamp('rec', 'wait', 'RECORDING'); meter();
  }
  async function saveTake() {
    if (!lastTake) return;
    const ext = /mp4|aac|m4a/.test(lastTake.type) ? 'm4a' : 'webm';
    const how = await saveFile(lastTake, 'jazzbug-take-' + stamp() + '.' + ext);
    say('rec', 'Take ' + how + '.' + (how === 'shared' ? ' If you picked Save to Files › iCloud Drive › Jazzbug › 录音, it is now on the PC too.' : ''));
    results['rec-save'] = 'INFO take ' + how;
  }

  // ---------- 6. data ----------
  async function saveMark() {
    try {
      await JBStore.put('progress', 'wjd:PatMetheny_AllTheThingsYouAre:105-107', { level: 'can-play', like: true, at: new Date().toISOString() });
      const back = await JBStore.get('progress', 'wjd:PatMetheny_AllTheThingsYouAre:105-107');
      say('data', 'Saved and read back: Metheny lick = ' + back.level + (back.like ? ' ♥' : ''));
      setStamp('data', 'ok', 'SAVED'); record('data-store', 'IndexedDB write/read ok', 'ok');
    } catch (e) { say('data', 'Storage failed: ' + e.message); setStamp('data', 'bad', 'NO STORAGE'); record('data-store', 'IndexedDB failed: ' + e.message, 'bad'); }
  }
  async function backup() {
    const data = await JBStore.makeBackup();
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const how = await saveFile(blob, 'jazzbug-backup-' + stamp() + '.json');
    say('data', 'Backup with ' + data.progress.length + ' progress marks, ' + data.licks.length + ' licks of your own and ' + data.takes.length + ' takes (tab only) ' + how + '.' + (how === 'shared' ? '\nPick Save to Files › iCloud Drive › Jazzbug › 进度备份.' : ''));
    record('data-backup', 'backup ' + how, 'ok');
  }
  async function restore(file) {
    try {
      const data = JSON.parse(await file.text());
      const r = await JBStore.restoreBackup(data); JBData.ownChanged(); JBData.tunesChanged();
      say('data', 'Restored ' + r.progress + ' progress marks from ' + file.name + '.'); setStamp('data', 'ok', 'RESTORED'); record('data-restore', 'restore ok (' + r.progress + ' marks)', 'ok');
    } catch (e) { say('data', 'Could not restore: ' + e.message); record('data-restore', 'restore failed: ' + e.message, 'bad'); }
  }
  async function importBundle(file) {
    const t0 = performance.now();
    say('data', 'Importing ' + file.name + ' (' + (file.size / 1e6).toFixed(1) + ' MB)…');
    try {
      await JBStore.put('bundles', 'private', { name: file.name, size: file.size, importedAt: new Date().toISOString(), blob: file });
      const back = await JBStore.get('bundles', 'private');
      const ms = performance.now() - t0;
      const line = 'stored ' + (back.size / 1e6).toFixed(1) + ' MB file "' + file.name + '" in ' + (ms / 1000).toFixed(1) + ' s';
      say('data', 'Done: ' + line + '.\n(The real private bundle will be made on the PC in phase 1.)'); setStamp('data', 'ok', 'IMPORTED'); record('data-bundle', line, 'ok');
    } catch (e) { say('data', 'Import failed: ' + e.message); setStamp('data', 'bad', 'IMPORT FAILED'); record('data-bundle', 'failed for ' + (file.size / 1e6).toFixed(1) + ' MB: ' + e.message, 'bad'); }
  }

  // ---------- report ----------
  function reportText() {
    const head = 'Jazzbug device check (build ' + BUILD + ') ' + new Date().toISOString() + '\n' + navigator.userAgent + '\n';
    const body = Object.keys(results).map((k) => k + ': ' + results[k]).join('\n') || '(no tests run yet)';
    return head + body;
  }
  async function saveReport() {
    const how = await saveFile(new Blob([reportText()], { type: 'text/plain' }), 'jazzbug-report-' + stamp() + '.txt');
    $('#reportMsg').textContent = how === 'shared' ? 'Pick Save to Files › iCloud Drive › Jazzbug. Claude can read it from the PC.' : 'Report ' + how + '.';
  }
  async function copyReport() {
    const text = reportText();
    try { await navigator.clipboard.writeText(text); $('#reportMsg').textContent = 'Copied — paste it to Claude.'; }
    catch (e) { say('device', text); $('#reportMsg').textContent = 'Copy blocked: the report is in box 1, select and copy it.'; }
  }

  function mount() {
    const on = (id, fn) => { const el = $('#' + id); if (el) el.addEventListener('click', fn); };
    on('b-device', testDevice); on('b-persist', persist); on('b-draw', testDraw);
    on('b-mem', loadMem); on('b-trio', playTrio); on('b-trio-stop', () => trio && trio.stop());
    on('b-in', listen); on('b-in-stop', () => input && input.stop()); on('b-mon', toggleMonitor);
    const sel = $('#sel-in');
    if (sel) sel.addEventListener('change', () => { inputId = sel.value; if (input) { input.stop(); listen(); } });
    on('b-rec', startRec); on('b-rec-stop', () => rec && rec.stop()); on('b-rec-save', saveTake);
    on('b-mark', saveMark); on('b-backup', backup); on('b-report', copyReport); on('b-report-save', saveReport);
    $('#f-restore').addEventListener('change', (e) => e.target.files[0] && restore(e.target.files[0]));
    $('#f-bundle').addEventListener('change', (e) => e.target.files[0] && importBundle(e.target.files[0]));
  }
  function leave() { stopFns.forEach((f) => { try { f(); } catch (e) {} }); stopFns = []; }

  window.JBCheck = { saveFile, render, mount, leave };
})();
