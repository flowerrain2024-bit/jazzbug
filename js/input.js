// Jazzbug guitar input (iRig 2): live waveform, level and headphone monitoring.
// Same rules the device check proved on the iPad: prefer the non-built-in input, fresh audio engine
// after the mic opens, guitar arrives on the left channel only -> mix to mono, Safari needs a path to the output.
(function () {
  'use strict';
  const BUILTIN = /^(ipad|iphone)\b|built-?in|内建|内置|default/i;
  const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  let st = null, tapped = null;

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
      const me = st = { stopped: false };
      const gone = () => { if (st === me) return false; stream.getTracks().forEach((t) => t.stop()); return true; };   // stopped while it was still opening
      let stream;
      try { stream = await open(); } catch (e) { if (st === me) { st = null; label.textContent = 'No input: ' + e.message; } return; }
      if (gone()) return;
      const ac = await JBAudio.reset();
      if (gone()) return;
      try { await ac.resume(); } catch (e) {}
      if (gone()) return;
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
      // the monitor fades in over a second so a feedback loop is caught before it gets loud
      mon.gain.setValueAtTime(0, ac.currentTime);
      if (Input.monitor && !builtin) mon.gain.setTargetAtTime(1, ac.currentTime + 0.2, 0.3);
      const raw = ac.createAnalyser(); raw.fftSize = 2048; mono.connect(raw); raw.connect(mute);
      const rbuf = new Float32Array(raw.fftSize);
      mono.connect(hp); hp.connect(vol); vol.connect(pre); pre.connect(lim); lim.connect(an); an.connect(mute); mute.connect(ac.destination); lim.connect(mon); mon.connect(ac.destination);
      const buf = new Float32Array(an.fftSize), g = canvas.getContext('2d');
      label.textContent = builtin ? '● iPad microphone (plug in the iRig)' : '● ' + name;
      label.style.color = builtin ? '#E0A040' : '#A9BC5A';
      let raf = 0, loudSince = 0;
      Input.feedback = false;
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
        // feedback guard. The iRig 2 shares the iPad's headphone jack for input and output, so the guitar we
        // send back can leak into the input and run away as a roar. A real guitar decays; a loop holds the raw
        // input loud. If the raw input stays above -14 dB for 0.4 s while we monitor, monitoring goes off.
        raw.getFloatTimeDomainData(rbuf);
        let rr = 0; for (let i = 0; i < rbuf.length; i += 4) rr += rbuf[i] * rbuf[i];
        rr = Math.sqrt(rr / (rbuf.length / 4));
        if (rr > 0.2 && Input.monitor && !builtin) { if (!loudSince) loudSince = performance.now(); } else loudSince = 0;
        if (loudSince && performance.now() - loudSince > 400) {
          loudSince = 0;
          Input.setMonitor(false);
          Input.feedback = true;
          label.textContent = '● Feedback: headphone sound turned off. Lower the iPad volume or iRig gain, then Hear: ON'; label.style.color = '#E0A040';
          if (Input.onFeedback) Input.onFeedback();
        }
        if (ac.state !== 'running') ac.resume().catch(() => {});
        raf = requestAnimationFrame(draw);
      };
      draw();
      st = { stop: () => { cancelAnimationFrame(raf); try { src.disconnect(); mono.disconnect(); hp.disconnect(); vol.disconnect(); pre.disconnect(); lim.disconnect(); mon.disconnect(); raw.disconnect(); } catch (e) {} stream.getTracks().forEach((t) => t.stop()); }, mon, vol, builtin, mono, mute, name };
    },
    onFeedback: null,
    get builtin() { return !!(st && st.builtin); },
    // hands over the guitar as it comes in, block by block: onBlock(Float32Array, time of its first sample)
    async tap(onBlock) {
      const ac = JBAudio.ctx(); if (!st || !st.mono) throw new Error('The input is off.');
      if (!ac.audioWorklet) throw new Error('This browser cannot record here.');
      if (tapped !== ac) { await ac.audioWorklet.addModule('js/recorder-worklet.js'); tapped = ac; }
      if (!st || !st.mono) throw new Error('The input was turned off.');
      const node = new AudioWorkletNode(ac, 'jb-recorder', { channelCount: 1, channelCountMode: 'explicit' }), from = st.mono;
      node.port.onmessage = (e) => onBlock(e.data.x, e.data.t);
      from.connect(node); node.connect(st.mute);
      return { ac, stop() { node.port.onmessage = null; try { from.disconnect(node); node.disconnect(); } catch (e) {} } };
    },
    setMonitor(on) {
      Input.monitor = on;
      if (st && st.mon) { const ac = JBAudio.ctx(); st.mon.gain.cancelScheduledValues(ac.currentTime); st.mon.gain.setValueAtTime(st.mon.gain.value, ac.currentTime); if (on && !st.builtin) st.mon.gain.setTargetAtTime(1, ac.currentTime, 0.3); else st.mon.gain.setValueAtTime(0, ac.currentTime); }
    },
    stop() { if (st && st.stop) st.stop(); st = null; }
  };
  window.JBInput = Input;
})();
