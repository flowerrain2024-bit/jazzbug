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
    gain: 2,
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
      // guitar level: a boost the player sets, then a limiter so loud notes never crack
      const vol = ac.createGain(); vol.gain.value = Input.gain;
      const lim = ac.createDynamicsCompressor();
      lim.threshold.value = -6; lim.knee.value = 4; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
      const name = stream.getAudioTracks()[0].label || 'input';
      const builtin = BUILTIN.test(name);
      mon.gain.value = Input.monitor && !builtin ? 1 : 0;
      mono.connect(an); an.connect(mute); mute.connect(ac.destination); mono.connect(vol); vol.connect(lim); lim.connect(mon); mon.connect(ac.destination);
      const buf = new Float32Array(an.fftSize), g = canvas.getContext('2d');
      label.textContent = builtin ? '● iPad microphone (plug in the iRig)' : '● ' + name;
      label.style.color = builtin ? '#E0A040' : '#A9BC5A';
      let raf = 0;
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
        if (ac.state !== 'running') ac.resume().catch(() => {});
        raf = requestAnimationFrame(draw);
      };
      draw();
      st = { stop: () => { cancelAnimationFrame(raf); try { src.disconnect(); mono.disconnect(); vol.disconnect(); lim.disconnect(); mon.disconnect(); } catch (e) {} stream.getTracks().forEach((t) => t.stop()); }, mon, vol, builtin };
    },
    setMonitor(on) { Input.monitor = on; if (st && st.mon) st.mon.gain.value = on && !st.builtin ? 1 : 0; },
    stop() { if (st && st.stop) st.stop(); st = null; }
  };
  window.JBInput = Input;
})();
