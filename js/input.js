// Jazzbug guitar input (iRig 2): live waveform, level and headphone monitoring.
// Same rules the device check proved on the iPad: prefer the non-built-in input, fresh audio engine
// after the mic opens, guitar arrives on the left channel only -> mix to mono, Safari needs a path to the output.
(function () {
  'use strict';
  const BUILTIN = /^(ipad|iphone)\b|built-?in|内建|内置|default/i;
  const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  let st = null;

  async function open() {
    const saved = await JBStore.get('settings', 'inputId').catch(() => '');
    const c = (id) => ({ audio: Object.assign({}, RAW, id ? { deviceId: { exact: id } } : {}) });
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia(c(saved)); } catch (e) { stream = await navigator.mediaDevices.getUserMedia(c('')); }
    const tr = stream.getAudioTracks()[0];
    if (BUILTIN.test(tr.label || '')) {
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
      const ext = list.find((d) => d.label && !BUILTIN.test(d.label));
      if (ext) { stream.getTracks().forEach((t) => t.stop()); stream = await navigator.mediaDevices.getUserMedia(c(ext.deviceId)); }
    }
    const t2 = stream.getAudioTracks()[0];
    const id = t2.getSettings ? t2.getSettings().deviceId : '';
    if (id && !BUILTIN.test(t2.label || '')) JBStore.put('settings', 'inputId', id).catch(() => {});
    return stream;
  }

  const Input = {
    get on() { return !!st; },
    monitor: true,
    gain: 1, onGain: null,
    setGain(v) { Input.gain = v; if (st && st.vol) st.vol.gain.setTargetAtTime(v, JBAudio.ctx().currentTime, 0.02); },
    async start(canvas, label, levelEl) {
      if (st) return;
      if (window.JBPlayer && JBPlayer.playing) JBPlayer.stop();
      st = { stopped: false };
      let stream;
      try { stream = await open(); } catch (e) { st = null; label.textContent = 'No input: ' + e.message; return; }
      const ac = await JBAudio.reset();
      try { await ac.resume(); } catch (e) {}
      const src = ac.createMediaStreamSource(stream);
      const split = ac.createChannelSplitter(2), mono = ac.createGain();
      mono.channelCount = 1; mono.channelCountMode = 'explicit'; mono.channelInterpretation = 'discrete';
      src.connect(split); split.connect(mono, 0); split.connect(mono, 1);
      const an = ac.createAnalyser(); an.fftSize = 2048;
      const mute = ac.createGain(); mute.gain.value = 0;
      const mon = ac.createGain();
      // guitar level: low cut (rumble), the player's volume, then a soft clip so peaks round off.
      // No compressor: its make-up gain lifts the quiet hum and can start a feedback loop through the iRig.
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70;
      const vol = ac.createGain(); vol.gain.value = Input.gain;
      const lim = ac.createWaveShaper(); const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(2 * x); }   // with the 0.5 in front: gain 1 for normal playing, rounds off above full scale
      const pre = ac.createGain(); pre.gain.value = 0.5;
      lim.curve = curve;
      const name = stream.getAudioTracks()[0].label || 'input';
      const builtin = BUILTIN.test(name);
      mon.gain.value = Input.monitor && !builtin ? 1 : 0;
      mono.connect(hp); hp.connect(vol); vol.connect(pre); pre.connect(lim); lim.connect(an); an.connect(mute); mute.connect(ac.destination); lim.connect(mon); mon.connect(ac.destination);
      const buf = new Float32Array(an.fftSize), g = canvas.getContext('2d');
      label.textContent = builtin ? '● iPad microphone (plug in the iRig)' : '● ' + name;
      label.style.color = builtin ? '#E0A040' : '#A9BC5A';
      let raf = 0, loudSince = 0;
      const draw = () => {
        an.getFloatTimeDomainData(buf);
        const W = canvas.width, H = canvas.height;
        g.clearRect(0, 0, W, H);
        g.strokeStyle = '#5A4C3C'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
        g.strokeStyle = '#F3E9D2'; g.lineWidth = 2; g.beginPath();
        let rms = 0;
        for (let x = 0; x < W; x++) { const v = buf[Math.floor(x / W * buf.length)]; rms += v * v; const y = H / 2 - v * H * 1.8; x ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.stroke();
        rms = Math.sqrt(rms / W);
        const db = 20 * Math.log10(rms || 1e-9);
        levelEl.textContent = rms ? Math.round(db) + ' dB' : '— dB';
        // feedback guard: a roar that stays near full scale halves the guitar volume and mutes it for a moment
        if (rms > 0.45) { if (!loudSince) loudSince = performance.now(); } else loudSince = 0;
        if (loudSince && performance.now() - loudSince > 350 && Input.monitor && !builtin) {
          loudSince = 0;
          Input.setGain(Math.max(0.25, Input.gain / 2));
          mon.gain.setValueAtTime(0, ac.currentTime); mon.gain.setTargetAtTime(1, ac.currentTime + 0.6, 0.1);
          label.textContent = '● Too loud: guitar volume lowered (check the iRig gain)'; label.style.color = '#E0A040';
          if (Input.onGain) Input.onGain(Input.gain);
        }
        if (ac.state !== 'running') ac.resume().catch(() => {});
        raf = requestAnimationFrame(draw);
      };
      draw();
      st = { stop: () => { cancelAnimationFrame(raf); try { src.disconnect(); mono.disconnect(); hp.disconnect(); vol.disconnect(); pre.disconnect(); lim.disconnect(); mon.disconnect(); } catch (e) {} stream.getTracks().forEach((t) => t.stop()); }, mon, vol, builtin };
    },
    setMonitor(on) { Input.monitor = on; if (st && st.mon) st.mon.gain.value = on && !st.builtin ? 1 : 0; },
    stop() { if (st && st.stop) st.stop(); st = null; }
  };
  window.JBInput = Input;
})();
