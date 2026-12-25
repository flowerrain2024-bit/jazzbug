// Create: the tape room. Record over the trio, trade fours with a band that answers your idea, read your playing back as
// tab, correct it, and put the good bars on the lick shelf.
(function () {
  'use strict';
  const D = window.JBData, P = window.JBPhrase;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const OPEN = [64, 59, 55, 50, 45, 40], EPS = 1e-6, MAXTAKE = 300;       // a take stops by itself after 5 minutes
  const STEPS = [[0.5, '8ths'], [1 / 3, 'Triplets'], [0.25, '16ths']];
  const ZOOM = 640;                                                      // the tab is drawn larger here: there is something to touch
  let st = null, tunes = null, licks = null;

  // ---------- what the trio plays ----------
  function backing(bk) {
    if (bk.kind === 'tune') { const t = tunes.find((x) => x.id === bk.id); return t ? JBTunes.backing(t, bk.keyPc) : null; }
    const ch = JBGrammar.CHANGES[bk.id]; if (!ch) return null;
    const pc = bk.keyPc || 0, sp = bk.id === 'ii-V-i' ? D.minorKey(pc) : pc; let chords = [];
    ch.split('|').forEach((bar, i) => { const c = bar.split(' '); c.forEach((x, j) => chords.push([x, i * 4 + j * 4 / c.length, 4 / c.length])); });
    chords = D.moveLine(chords, pc, sp);
    const L = ch.split('|').length * 4;
    return { title: D.STRUCTURES[bk.id], chords, bpb: 4, L, keyPc: pc, minor: bk.id === 'ii-V-i', orig: 0, style: 'Medium Swing', feel: 'SWING', tempo: 120, marks: [0], segs: [{ id: bk.id, keyPc: pc, a: 0, z: L }], ending: chords[chords.length - 1][0] };
  }
  const keyName = (b) => D.spell(b.keyPc, b.minor ? D.minorKey(b.keyPc) : b.keyPc) + (b.minor ? 'm' : '');
  const when = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const mmss = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

  // ---------- fingering: one hand position per phrase ----------
  function phrases(notes, gap = 1.4) {
    const out = [];
    notes.forEach((n, i) => { const b = notes[i - 1]; if (!b || n[1] - (b[1] + Math.min(b[2], 1)) >= gap - 0.5 || n[1] - b[1] >= gap + 0.6) out.push([]); out[out.length - 1].push(n); });
    return out;
  }
  function finger(notes, chords) {
    phrases(notes).forEach((ph) => { for (let i = 0; i < ph.length; i += 24) { const part = ph.slice(i, i + 24), c0 = chords.findIndex((c) => c[1] + c[2] > part[0][1] + EPS); P.finger(part, chords.slice(Math.max(0, c0))).forEach((f, k) => { part[k][3] = f[3]; part[k][4] = f[4]; }); } });
    return notes;
  }

  const GRIP = 2;                 // how a take is fingered; takes from before are done again when they open
  function follow(notes, chords) { D.flow(notes, chords).forEach((f, i) => { notes[i][3] = f[0]; notes[i][4] = f[1]; }); return notes; }

  // ---------- the band's four bars ----------
  const chordAt = (b) => P.chordAt(st.bg.chords, b + 0.01)[0];
  function fours() { const at = [], w = 4 * st.bg.bpb; for (let b = 0; b < st.bg.L - EPS; b += w) at.push(b); return at; }
  const bandsTurn = (pass, b) => (pass * fours().length + Math.floor(b / (4 * st.bg.bpb) + EPS)) % 2 === 0;
  // your phrase over the band's chords: same rhythm, same degrees, bent to the new chord's scale
  function echo(ph, srcFrom, to, end) {
    const out = [];
    ph.forEach((n) => {
      const off = n[1] - srcFrom, b = to + off; if (b < to - EPS || b >= end - 0.4) return;
      const c0 = P.chordAt(st.rec.abs, n[1] + 0.01)[0], c1 = chordAt(b), r0 = D.rootOf(c0), r1 = D.rootOf(c1), scale = P.scaleOf(c1);
      let iv = D.mod(n[0] - r0, 12); const chromatic = !P.scaleOf(c0).includes(iv);
      if (!chromatic && !scale.includes(iv)) iv = scale.reduce((a, x) => (Math.abs(x - iv) < Math.abs(a - iv) ? x : a));
      const prev = out[out.length - 1], aim = prev ? prev[0] + (n[0] - ph[out.length - 1][0]) : n[0];
      let m = r1 + iv; while (m < aim - 6) m += 12; while (m > aim + 6) m -= 12; while (m < 45) m += 12; while (m > 77) m -= 12;
      out.push([m, b, n[2]]);
    });
    return out;
  }
  function answer(from, to, yours, srcFrom) {
    const bg = st.bg, end = to - 1, seed = 1 + Math.floor(Math.random() * 1e6);
    if (!st.places) st.places = JBImprov.placements(licks.licks, bg.chords, bg.bpb, bg.L);
    const lickIn = (a, z) => JBImprov.weave(JBImprov.choose(st.places.filter((x) => x.a >= a - EPS && x.z <= z + EPS), (l) => 1 + (l.clarity || 0) + (l.own ? 1 : 0), seed), [], false);
    const ph = (yours && phrases(yours).filter((x) => x.length >= 3)[0] || []).filter((n) => n[1] < srcFrom + 2 * bg.bpb).slice(0, 10);
    let notes = [];
    if (ph.length >= 3) {
      // your idea first, a breath, then something of its own
      const head = echo(ph, srcFrom, from, end);
      if (head.length) {
        finger(head, bg.chords); notes = head;
        const go = Math.ceil(head[head.length - 1][1] + Math.min(1, head[head.length - 1][2]) + 0.5);
        if (end - go >= 3) { const w = lickIn(go, end); notes = notes.concat(w.notes.length ? w.notes : P.join([], [], bg.chords, bg.bpb, Math.ceil(go / 2 - EPS) * 2, end, seed)); }
      }
    }
    if (!notes.length) { const w = lickIn(from, end); notes = P.join(w.notes, w.tag, bg.chords, bg.bpb, from, end, seed); }
    return notes.filter((n) => n[1] >= from - EPS && n[1] < to).map((n) => [n[0], n[1], Math.min(n[2], to - n[1]), n[3], n[4]]);
  }

  // =====================================================================================
  function render() { return '<div class="tune" id="crt"><div class="loading pencil">Loading…</div></div>'; }
  async function mount(args) {
    const root = $('#crt');
    try { const [t, l] = await Promise.all([D.tunes(), D.licks()]); tunes = t.tunes; licks = l; P.learn(l.licks.filter((x) => !x.own)); } catch (e) { root.innerHTML = `<p class="readout">${esc(e.message)}</p>`; return; }
    let saved = null, takes = [], own = [];
    try { saved = await JBStore.get('settings', 'create'); } catch (e) {}
    await JBPlayer.loadMix();
    try { const ig = await JBStore.get('settings', 'inGain2'); if (ig) JBInput.gain = Math.min(5, ig); } catch (e) {}
    try { takes = (await JBStore.entries('takes')).map(([, v]) => v).sort((a, b) => b.created - a.created); own = (await JBStore.entries('licks')).map(([, v]) => v).sort((a, b) => b.created - a.created); } catch (e) {}
    if (!document.body.contains(root)) return;
    st = { page: 'room', tab: (saved && saved.tab) || 'rec', bk: (saved && saved.bk) || { kind: 'struct', id: 'ii-V-I', keyPc: 0 }, lag: saved && saved.lag != null ? saved.lag : null, tempo: null, tempos: (saved && saved.tempos) || {}, countIn: true, takes, own, sel: null, cur: null, step: 0.5, undo: [], loop: null, mode: 'listen', src: 'tab' };
    if (!backing(st.bk)) st.bk = { kind: 'struct', id: 'ii-V-I', keyPc: 0 };
    const [what, id] = args;
    if (what === 'over' && tunes.some((t) => t.id === id)) { let k = null; try { k = await JBStore.get('settings', 'tune:' + id); } catch (e) {} st.bk = { kind: 'tune', id, keyPc: k && k.key != null ? k.key : null }; if (st.tab !== 'trade') st.tab = 'rec'; }
    if (what === 'take') { const it = takes.find((t) => t.id === id); if (!it) return gone(root); st.page = 'take'; st.it = it; st.src = 'rec'; if (!it.edited && it.grip !== GRIP) { follow(it.notes, it.chords); it.grip = GRIP; store(); } }
    if (what === 'lick') {
      const it = id === 'new' ? blank() : own.find((l) => l.id === id); if (!it) return gone(root);
      st.page = 'lick'; st.it = it; st.mode = it.notes.length ? 'listen' : 'edit'; if (st.mode === 'edit') st.cur = { b: 0, s: 3 };
    }
    if (!st) return;
    if (st.page === 'room') room(root); else line(root);
    JBPlayer.load(); wire(root);
  }
  function gone(root) { st = null; root.innerHTML = '<p class="readout">This is not here any more. <a href="#/create">Back to the tape room</a></p>'; }
  function save() { JBStore.put('settings', 'create', { tab: st.tab, bk: st.bk, lag: st.lag, tempos: st.tempos }).catch(() => {}); }

  // =====================================================================================
  // The room: record, trade, takes, licks
  function room(root) {
    setBacking();
    root.innerHTML = `<div class="tn-main" id="tnMain">
        <section class="tn-head"><div style="min-width: 0"><h1 class="tn-title">The Tape Room</h1><p class="lk-sub">Play over the trio. Your lines come back as tab, and the good ones become licks.</p></div></section>
        <div class="tn-tabs" role="tablist" aria-label="Create">${[['rec', 'Record'], ['trade', 'Trade fours'], ['takes', `My takes · ${st.takes.length}`], ['licks', `My licks · ${st.own.length}`]].map(([k, n]) => `<button role="tab" data-tab="${k}">${n}</button>`).join('')}</div>
        <div class="tn-body" id="roomBody"></div>
      </div>${JBTunes.transport({ note: st.bg.style, reset: st.bg.tempo, count: 'Time' })}`;
    drawRoom();
  }
  const bkId = () => st.bk.kind + ':' + st.bk.id;
  function setBacking() { st.bg = backing(st.bk); st.places = null; st.tempo = st.tempos[bkId()] || st.bg.tempo; }
  function drawRoom() {
    document.querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === st.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    const body = $('#roomBody'), bg = st.bg, playing = st.tab === 'rec' || st.tab === 'trade';
    body.classList.toggle('wide', !playing); $('.mix-g').hidden = st.tab !== 'trade';
    if (playing) {
      const bars = [], n = bg.L / bg.bpb; for (let i = 0; i < n; i++) bars.push(bg.chords.filter((c) => c[1] >= i * bg.bpb - EPS && c[1] < (i + 1) * bg.bpb - EPS));
      body.innerHTML = `<section class="chart" id="chart"><div class="jam-now" id="stage" aria-live="polite"></div>
          <div class="chips"><span class="tg"><button class="key-btn struct-btn" data-menu="overMenu" aria-haspopup="true">Over <b>${esc(bg.title)}</b> <span class="caret-i">▾</span></button>
            <span class="tool-menu col down" id="overMenu"><span class="label menu-h">Short changes</span>${Object.keys(JBGrammar.CHANGES).map((k) => `<button class="menu-item ${bkId() === 'struct:' + k ? 'on' : ''}" data-over="struct:${k}">${esc(D.STRUCTURES[k])}</button>`).join('')}<span class="label menu-h">Tunes</span>${tunes.map((t) => `<button class="menu-item ${bkId() === 'tune:' + t.id ? 'on' : ''}" data-over="tune:${esc(t.id)}">${esc(t.title)}</button>`).join('')}</span></span>
          <span class="tg"><button class="key-btn struct-btn" data-menu="keyMenu" aria-haspopup="true">Key <b>${keyName(bg)}</b> <span class="caret-i">▾</span></button>
            <span class="tool-menu down key-grid" id="keyMenu" style="left: 0; right: auto">${NAT.map((_, pc) => `<button class="menu-item ${pc === bg.keyPc ? 'on' : ''}" data-key="${pc}">${keyName({ keyPc: pc, minor: bg.minor })}</button>`).join('')}</span></span></div>
          <div class="bars room-bars">${bars.map((b, i) => `<div class="tb" data-i="${i}"><span class="tb-n">${i + 1}</span><span class="tb-ch ${b.length > 2 ? 'many' : ''}">${b.map((c) => `<span>${esc(c[0])}</span>`).join('')}</span></div>`).join('')}</div></section>
        <aside class="tn-side">${st.tab === 'rec' ? `<div class="label">Record</div>
            <p class="small" style="margin: 0; line-height: 1.55">Plug in the iRig, wear headphones, and play single notes. After the count-in the trio keeps going round until you stop.</p>
            <p class="small" style="margin: 0; line-height: 1.55">The Play key below runs the trio alone, to warm up.</p>`
          : `<div class="label">Trade fours</div>
            <p class="small" style="margin: 0; line-height: 1.55">The band starts with four bars, you answer with four, and so on. The band listens: it picks up the idea you open with and carries it into its own four.</p>
            <p class="small" style="margin: 0; line-height: 1.55">Everything you play is recorded and comes back as tab, next to what the band played.</p>`}
          <div class="side-blk small" style="line-height: 1.55"><div class="label">Stop</div>The band plays a last chord and your take opens.</div></aside>`;
      stage();
    } else if (st.tab === 'takes') {
      body.innerHTML = `<div class="ix-grid">${st.takes.map((t) => `<a class="ix" href="#/create/take/${encodeURIComponent(t.id)}"><span class="ix-h">${esc(t.title)}</span><span class="ix-t">${t.kind === 'trade' ? 'Trading fours' : 'Take'} in ${esc(t.key)} at ${t.tempo} BPM<br>${mmss(t.end * 60 / t.tempo)} · ${t.notes.length} notes</span><span class="ix-n">${when(t.created)}</span></a>`).join('')}</div>${st.takes.length ? '' : '<div class="tn-empty"><div class="tn-empty-h">No takes yet</div><p>Record something, or trade fours with the band. Your takes are kept here, on this device.</p></div>'}`;
    } else {
      body.innerHTML = `<div class="row" style="margin-bottom: 16px"><a class="key-btn red" href="#/create/lick/new">Write a lick</a></div>
        <div class="ix-grid">${st.own.map((l) => `<a class="ix" href="#/create/lick/${encodeURIComponent(l.id)}"><span class="ix-h">${esc(l.name)}</span><span class="ix-t">${esc(D.STRUCTURES[l.structure])} in ${esc(D.spell(l.keyPc, l.keyPc))}<br>${l.notes.length} notes${l.from ? ' · from ' + esc(l.from) : ''}</span><span class="ix-n">${when(l.created)}</span></a>`).join('')}</div>${st.own.length ? '' : '<div class="tn-empty"><div class="tn-empty-h">No licks of your own yet</div><p>Open a take and pick the bars you like, or write one note by note.</p></div>'}`;
    }
    sync();
  }
  function stage(b, pass, intro) {
    const el = $('#stage'); if (!el) return;
    const r = st.rec, trade = st.tab === 'trade'; let cls = '', h = '', s = '';
    if (!r) { h = trade ? 'Your turn to talk' : 'Ready'; s = st.note || (trade ? 'The band has the first four' : 'Count-in, then you are on tape'); }
    else if (r.busy) { h = 'One moment'; s = r.busy; }
    else if (JBPlayer.ending) { h = 'Ending'; s = 'The band plays its last chord, then your take opens'; }
    else if (b == null) { h = 'Count-in'; s = trade ? 'The band has the first four' : 'You are on tape'; }
    else if (!trade) { cls = 'you'; h = 'Recording'; s = 'Time ' + (pass + 1) + ' · ' + mmss((pass * st.bg.L + b) * 60 / st.tempo); }
    else if (bandsTurn(pass, b)) { h = 'Band’s four'; s = 'Listen, you are next'; } else { cls = 'you'; h = 'Your four'; s = 'Say something back'; }
    const off = !!r && (!!r.busy || JBPlayer.ending), label = !r ? (trade ? '● Start trading' : '● Record') : r.done ? 'Saving…' : r.busy ? 'Opening…' : JBPlayer.ending ? 'Ending…' : '■ Stop';
    const sig = [cls, h, s, label].join('|'); if (sig === st.stageSig && el.innerHTML) return; st.stageSig = sig;
    el.className = 'jam-now ' + cls;
    el.innerHTML = `<b>${esc(h)}</b><span>${esc(s)}</span><button class="key-btn ${off ? 'wait' : 'red'} rec-btn" id="recBtn" ${off ? 'disabled' : ''}>${label}</button>`;
  }

  // ---------- recording ----------
  const latency = (ac) => (ac.outputLatency || ac.baseLatency || 0.01) + 0.015;
  async function record() {
    if (st.rec) return;
    const me = st, bg = st.bg, trade = st.tab === 'trade'; st.note = '';
    const r = st.rec = { busy: 'Opening the guitar input…', pcm: [], n: 0, t: null, peak: 0, band: [], trade, tempo: st.tempo, bg, bk: st.bk };
    stage();
    const fail = (m) => { if (st === me) { st.rec = null; st.note = m; stage(); sync(); } };
    try {
      if (JBPlayer.playing) JBPlayer.stop();
      if (!JBInput.ready || JBInput.waiting) await JBInput.start($('#inWave'), $('#inLabel'), $('#inLevel'));
      if (!JBInput.ready) { const why = $('#inLabel') ? $('#inLabel').textContent : ''; return fail(why || 'No guitar input.'); }
      if (st !== me) return;
      const ac = JBAudio.ctx(); r.sr = ac.sampleRate; r.tr = JBPitch.tracker(ac.sampleRate); r.lag = st.lag == null ? latency(ac) : st.lag;
      r.tap = await JBInput.tap((x, t) => {
        if (r.t == null) r.t = t;
        const q = new Int16Array(x.length); for (let i = 0; i < x.length; i++) { const v = Math.max(-1, Math.min(1, x[i])); q[i] = v * 32767; if (Math.abs(v) > r.peak) r.peak = Math.abs(v); }
        r.pcm.push(q); r.n += x.length; r.tr.push(x);
      });
    } catch (e) { if (r.tap) r.tap.stop(); return fail('Could not record: ' + e.message); }
    if (st !== me) { r.tap.stop(); return; }
    r.busy = null; r.abs = bg.chords; JBPlayer.clock = null; st.pass = 0;
    const four = 4 * bg.bpb;
    JBPlayer.play({ notes: [], chords: bg.chords }, {
      tempo: st.tempo, loop: true, countIn: true, style: bg.style, feel: bg.feel, bpb: bg.bpb, startB: 0, endB: bg.L, marks: bg.marks, ending: bg.ending,
      ask: trade ? { at: fours(), notes: (pass, b) => {
        if (!bandsTurn(pass, b)) return [];
        const now = pass * bg.L + b, to = Math.min(b + four, bg.L), before = pass || b ? now - Math.min(four, b ? four : bg.L - fours()[fours().length - 1]) : null;
        // what you played in the four before, on the form's own beats
        r.abs = unroll(bg, now + 1); const yours = before == null ? null : heard(r, before - 0.5, now).notes.filter((n) => n[1] >= before - EPS);
        const got = answer(b, to, yours, before);
        r.band.push(...got.map((n) => [n[0], n[1] + pass * bg.L, n[2], n[3], n[4], 1])); return got;
      } } : null
    });
    r.armed = true; r.cap = setTimeout(() => { if (st === me && st.rec === r) JBPlayer.end(); }, MAXTAKE * 1000);
    stage(); sync();
  }
  function unroll(bg, end) { const out = []; for (let p = 0; p * bg.L < end - EPS; p++) bg.chords.forEach((c) => out.push([c[0], c[1] + p * bg.L, c[2]])); return out; }
  // the notes between two beats, counted from the first beat of the take
  function heard(r, from, to, final) {
    const c = JBPlayer.clock || r.clock; if (!c || r.t == null) return { notes: [], lag: r.lag };
    const t0 = c.t0 - r.t, sec = (b) => t0 + r.lag + b * c.spb, list = r.tr.notes(Math.max(0, sec(from))).filter((x) => x.on >= sec(from) - 0.03 && x.on < sec(to) && x.m >= 40 && x.m <= 86);
    const q = JBPitch.quantize(list, { t0, spb: c.spb, swing: c.swing, lag: r.lag, fixed: !final, start: !!final });
    return q;
  }
  // the take is over: tab, sound and all are stored, and it opens
  async function finish(r) {
    const me = st; clearTimeout(r.cap); r.clock = JBPlayer.clock; const at = JBAudio.ctx().currentTime; r.tap.stop();
    if (me && me.rec === r) { r.busy = 'Writing down what you played…'; stage(); }
    const c = r.clock, bg = r.bg; let id = null, note = '';
    if (!c) note = 'Stopped before the band came in.';
    else {
      const stop = ((c.end || at) - c.t0) / c.spb, end = Math.ceil(Math.max(0, stop) / bg.bpb - 0.05) * bg.bpb;
      await new Promise((f) => setTimeout(f, 30));
      const got = heard(r, -bg.bpb, stop + 0.5, true); let notes = got.notes.filter((n) => n[1] < end - EPS);
      if (r.trade) { const four = 4 * bg.bpb; notes = notes.filter((n) => { const mine = (b) => { const p = Math.floor(b / bg.L + EPS); return b >= 0 && !bandsTurn2(bg, p, b - p * bg.L, four); }; return mine(n[1]) || mine(n[1] + 1); }); }
      if (end < bg.bpb) note = 'Too short: play at least a bar.';
      else if (!notes.length) note = JBInput.builtin ? 'No notes heard. Plug in the iRig and try again.' : 'No notes heard. Check the cable and the guitar volume.';
      else {
        const chords = unroll(bg, end); chords.forEach((x) => { if (x[1] + x[2] > end) x[2] = end - x[1]; }); const cs = chords.filter((x) => x[2] > EPS);
        follow(notes, cs);
        // where you come in before your bar line, the band's last notes make room
        const band = r.band.filter((b) => b[1] < end - EPS && !notes.some((n) => n[1] <= b[1] + EPS && b[1] - n[1] < 1.5 && Math.floor(n[1]) >= Math.floor(b[1]) - 1));
        id = 'take:' + Date.now().toString(36);
        const take = { id, created: Date.now(), kind: r.trade ? 'trade' : 'free', title: bg.title, key: keyName(bg), bk: r.bk, tempo: r.tempo, style: bg.style, feel: bg.feel, bpb: bg.bpb, L: bg.L, chords: cs, end, notes, band, at: c.t0 - r.t + got.lag, sr: r.sr, ending: bg.ending, grip: GRIP };
        const pcm = new Int16Array(r.n); let o = 0; r.pcm.forEach((x) => { pcm.set(x, o); o += x.length; });
        try { await JBStore.put('audio', id, { sr: r.sr, peak: r.peak, pcm: pcm.buffer }); await JBStore.put('takes', id, take); } catch (e) { id = null; note = 'Could not store the take: ' + e.message; }
        if (id && notes.length >= 12) { const lag = me.lag == null ? got.lag : me.lag * 0.6 + got.lag * 0.4; me.lag = Math.round(lag * 1000) / 1000; JBStore.put('settings', 'create', { tab: me.tab, bk: me.bk, lag: me.lag, tempos: me.tempos }).catch(() => {}); }
      }
    }
    if (st !== me || !me) return;
    st.rec = null;
    if (id) location.hash = '#/create/take/' + encodeURIComponent(id); else { st.note = note; stage(); sync(); }
  }
  const bandsTurn2 = (bg, pass, b, four) => (pass * Math.ceil(bg.L / four - EPS) + Math.floor(b / four + EPS)) % 2 === 0;

  // =====================================================================================
  // One line: a take, or a lick of your own. Listen to it, correct it note by note.
  function blank() {
    const bk = st.bk.kind === 'struct' ? st.bk : { kind: 'struct', id: 'ii-V-I', keyPc: st.bk.keyPc || 0 }, b = backing(bk);
    return { id: 'own:' + Date.now().toString(36), created: Date.now(), name: 'My lick ' + (st.own.length + 1), structure: bk.id, keyPc: bk.keyPc || 0, bpb: 4, tempo: 100, feel: 'SWING', style: 'Medium Swing', from: '', chords: b.chords, end: b.L, notes: [] };
  }
  function line(root) {
    const it = st.it, take = st.page === 'take'; st.tempo = it.tempo;
    root.innerHTML = `<div class="tn-main" id="tnMain">
        <section class="tn-head"><div style="min-width: 0">
            <div class="lk-kicker"><span>${take ? (it.kind === 'trade' ? 'Trading fours' : 'Take') + ' · ' + when(it.created) + ' · ' + it.tempo + ' BPM' : 'Your own lick' + (it.from ? ' · from ' + esc(it.from) : '')}</span></div>
            ${take ? `<h1 class="tn-title">${esc(it.title)}</h1><p class="lk-sub">In ${esc(it.key)}</p>` : `<input class="tn-title name-in" id="lkName" value="${esc(it.name)}" maxlength="40" aria-label="Name of the lick" autocomplete="off"><p class="lk-sub" id="lkSub"></p>`}</div>
          <div class="lk-right"><div class="row" style="gap: 6px; justify-content: flex-end"><button class="key-btn small" data-back="1">${take ? 'My takes' : 'My licks'}</button></div>
            <div class="row" style="gap: 8px"><button class="chip" data-mode="listen">Listen</button><button class="chip" data-mode="edit">Edit notes</button></div></div></section>
        <div class="tn-body"><section class="chart" id="chart"></section><aside class="tn-side" id="side"></aside></div>
      </div>${JBTunes.transport({ note: it.style || 'Medium Swing', reset: it.tempo, count: 'Time' })}`;
    $('.mix-g').hidden = false;
    draw(); if (take) loadAudio();
  }
  async function loadAudio() {
    const me = st; let a = null; try { a = await JBStore.get('audio', st.it.id); } catch (e) {}
    if (st !== me) return;
    if (!a) { st.src = 'tab'; st.noAudio = true; side(); return; }
    st.audio = a;
  }
  // the sound in the running audio engine (a new engine needs a new buffer)
  function tapeBuffer() {
    const a = st.audio, ac = JBAudio.ctx(); if (!a) return null;
    if (!a.buf || a.ac !== ac) { const x = new Int16Array(a.pcm), b = ac.createBuffer(1, x.length, a.sr), ch = b.getChannelData(0); for (let i = 0; i < x.length; i++) ch[i] = x[i] / 32768; a.buf = b; a.ac = ac; }
    return a.buf;
  }
  function build() {
    const it = st.it, notes = it.notes.concat(it.band || []).sort((a, b) => a[1] - b[1]);
    const ch = []; if (st.page === 'take') for (let b = 0; b < it.end - EPS; b += it.L) ch.push(b); else ch.push(0);
    const first = notes.length ? notes[0][1] : 0;
    return { notes, chords: it.chords, bpb: it.bpb, end: it.end, choruses: ch, labels: st.page === 'take' ? Array.from({ length: it.bpb }, (_, i) => [i - it.bpb, i + 1, 'cnt']) : [], lead: st.page === 'take', W: ZOOM, first, through: 'Time' };
  }
  function draw() {
    const s = st.line = build(); st.els = null; const top = $('#tnMain').scrollTop;
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === st.mode));
    $('#chart').innerHTML = `<div class="solo-tab ${st.mode === 'edit' ? 'editing' : ''}" id="soloTab">${JBTunes.tabRows(s, st.mode === 'edit' ? null : st.loop)}</div>`;
    mark(); side(); sync(); $('#tnMain').scrollTop = top;
  }
  const bars = (l) => (l[0] < 0 ? (l[1] < 0 ? 'the count-in' : `the count-in to bar ${l[1] + 1}`) : l[0] === l[1] ? 'bar ' + (l[0] + 1) : `bars ${l[0] + 1}–${l[1] + 1}`);
  const phraseBars = (ph) => { const b = st.it.bpb, z = ph[ph.length - 1][1]; return [Math.max(st.page === 'take' ? -1 : 0, Math.floor(ph[0][1] / b + EPS)), Math.floor(z / b + EPS)]; };
  function side() {
    const it = st.it, take = st.page === 'take', p = (t) => `<p class="small" style="margin: 0; line-height: 1.55">${t}</p>`; let h = '';
    if (st.mode === 'edit') {
      const n = st.sel;
      h = `<div class="label">${n ? 'The note you picked' : st.cur ? 'New note' : 'Edit notes'}</div>
        ${n ? p(`${D.spell(n[0], it.keyPc || 0)} · string ${n[3]}, fret ${n[4]}`) : st.cur ? p(`String ${st.cur.s} · ${st.cur.b < -EPS ? 'count-in' : 'bar ' + (Math.floor(st.cur.b / it.bpb + EPS) + 1)}, beat ${beatName(st.cur.b)}. Tap a fret to write it.`) : p('Tap a note to change it, or tap an empty spot on a string to write one there.')}
        <div class="pad" role="group" aria-label="Frets">${Array.from({ length: 18 }, (_, f) => `<button class="pad-k ${n && n[4] === f ? 'on' : ''}" data-fret="${f}" ${n || st.cur ? '' : 'disabled'}>${f}</button>`).join('')}</div>
        <div class="pad pad3">${[['left', '◀ Earlier'], ['right', 'Later ▶'], ['up', 'String ↑'], ['down', 'String ↓'], ['short', 'Shorter'], ['long', 'Longer']].map(([k, t]) => `<button class="key-btn small" data-ed="${k}" ${n ? '' : 'disabled'}>${t}</button>`).join('')}</div>
        <div class="row" style="gap: 6px"><button class="key-btn small" data-ed="del" ${n ? '' : 'disabled'}>Delete</button><button class="key-btn small" data-ed="undo" ${st.undo.length ? '' : 'disabled'}>Undo</button></div>
        <div class="side-blk"><div class="label">Step</div><div class="row" style="gap: 6px">${STEPS.map(([v, t]) => `<button class="chip small ${st.step === v ? 'on' : ''}" data-step="${v}">${t}</button>`).join('')}</div></div>`;
      if (!take) h += filed();
    } else if (take) {
      const phs = phrases(it.notes).filter((x) => x.length >= 3), long = st.loop && st.loop[1] - st.loop[0] > 7, inLoop = st.loop ? pick().length : 0;
      h = `<div class="label">You hear</div><div class="row" style="gap: 6px"><button class="chip small ${st.src === 'rec' ? 'on' : ''}" data-src="rec" ${st.noAudio ? 'disabled' : ''}>Your recording</button><button class="chip small ${st.src === 'tab' ? 'on' : ''}" data-src="tab">The tab</button></div>
        ${it.kind === 'trade' ? p('Black: you. <span style="color: var(--blue)">Blue: the band.</span>') : ''}
        <div class="side-blk"><div class="label">Make a lick</div>${st.loop ? `${p(`${bars(st.loop).replace(/^./, (c) => c.toUpperCase())} · ${inLoop} notes${long ? ' · pick 8 bars or fewer' : inLoop < 3 ? ' · needs 3 or more' : ''}`)}<div class="row" style="gap: 6px; margin-top: 8px"><button class="key-btn small red" data-make="1" ${long || inLoop < 3 ? 'disabled' : ''}>Make a lick</button><button class="key-btn small" id="loopClear">Whole take</button></div>` : p('Pick a phrase below, or tap the bars you like. They loop, and you can put them on the shelf.')}</div>
        ${phs.length ? `<div class="side-blk"><div class="label">Your phrases</div>${phs.map((x) => { const b = phraseBars(x), on = st.loop && st.loop[0] === b[0] && st.loop[1] === b[1]; return `<button class="road ${on ? 'on' : ''}" data-loop="${b.join(',')}"><b>${bars(b).replace(/^./, (c) => c.toUpperCase())}</b><span>${x.length} notes${it.chords.length ? ' · ' + esc(P.chordAt(it.chords, Math.max(0, x[0][1]) + 0.01)[0]) : ''}</span></button>`; }).join('')}</div>` : ''}
        <div class="side-blk row" style="gap: 6px; flex-wrap: wrap"><button class="key-btn small" data-save="1" ${st.noAudio ? 'disabled' : ''}>Save the sound</button><button class="key-btn small" data-del="1">Delete take</button></div>
        ${st.noAudio ? p('The sound of this take is not on this device.') : ''}`;
    } else {
      h = filed() + `<div class="side-blk"><div class="label">Loop</div>${st.loop ? `${p(bars(st.loop).replace(/^./, (c) => c.toUpperCase()))}<button class="key-btn small" id="loopClear" style="margin-top: 6px">Whole lick</button>` : p('Tap a bar to loop it; tap another to loop the bars between.')}</div>
        <div class="side-blk"><button class="key-btn small" data-del="1">Delete lick</button></div>`;
    }
    $('#side').innerHTML = h;
    if (!take) $('#lkSub').textContent = `${D.STRUCTURES[it.structure]} in ${D.spell(it.keyPc, it.keyPc)} · ${it.notes.length} notes`;
  }
  // where the lick lives on the shelf
  function filed() {
    const it = st.it, ready = it.notes.length >= 3;
    return `<div class="side-blk"><div class="label">Shelf</div><div class="row" style="gap: 6px; flex-wrap: wrap"><span class="tg"><button class="key-btn small struct-btn" data-menu="structMenu" aria-haspopup="true">${esc(D.STRUCTURES[it.structure])} <span class="caret-i">▾</span></button>
        <span class="tool-menu col down" id="structMenu" style="left: auto; right: 0">${D.STRUCT_ORDER.map((k) => `<button class="menu-item ${k === it.structure ? 'on' : ''}" data-struct="${k}">${esc(D.STRUCTURES[k])}</button>`).join('')}</span></span>
        ${it.notes.length ? '' : `<span class="tg"><button class="key-btn small struct-btn" data-menu="keyMenu" aria-haspopup="true">Key <b>${D.spell(it.keyPc, it.keyPc)}</b> <span class="caret-i">▾</span></button><span class="tool-menu down key-grid" id="keyMenu">${NAT.map((_, pc) => `<button class="menu-item ${pc === it.keyPc ? 'on' : ''}" data-key="${pc}">${D.spell(pc, pc)}</button>`).join('')}</span></span>`}</div>
      ${ready ? `<a class="key-btn small" style="margin-top: 8px; justify-content: center" href="#/lick/${encodeURIComponent(it.id)}">Open its lick page</a>` : '<p class="small dim" style="margin: 8px 0 0">With 3 notes it goes on the shelf by itself.</p>'}</div>`;
  }
  const beatName = (b) => { const k = Math.floor(b + EPS), f = b - k, n = D.mod(k, st.it.bpb) + 1; return n + (f < 0.04 ? '' : Math.abs(f - 0.5) < 0.04 ? ' and' : f < 0.5 ? (Math.abs(f - 0.25) < 0.04 ? ' e' : ' second triplet') : Math.abs(f - 0.75) < 0.04 ? ' a' : ' third triplet'); };

  // ---------- touching the tab ----------
  // where a tap falls: the beat and the string (the numbers match tabRows)
  function spot(e) {
    const row = e.target.closest('.srow'), svg = row && $('svg', row); if (!svg) return null;
    const r = svg.getBoundingClientRect(), k = ZOOM / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
    const hit = [...svg.querySelectorAll('.bar-hit')].find((q) => x >= +q.getAttribute('x') && x < +q.getAttribute('x') + +q.getAttribute('width')) || null; if (!hit) return null;
    const bx = +hit.getAttribute('x'), bw = +hit.getAttribute('width'), bpb = st.it.bpb;
    return { b: +hit.dataset.bar * bpb + Math.max(0, x - bx - 14) * bpb / (bw - 14), s: Math.max(1, Math.min(6, Math.round((y - 52) / 16) + 1)), x, y, row, wide: (bw - 14) / bpb };
  }
  function touch(e) {
    const q = spot(e); if (!q) return;
    // the nearest of your notes within a finger's width, else an empty spot
    let best = null, bd = 17; const pos = JBRhythm.simplify(st.line.notes);
    st.line.notes.forEach((n, i) => { if (n[5] === 1) return; const d = Math.hypot((pos[i] - q.b) * q.wide, (n[3] - q.s) * 9); if (d < bd) { bd = d; best = n; } });
    if (best) { st.sel = best; st.cur = null; if (!JBPlayer.playing) ping(best[0]); }
    else { st.sel = null; const k = Math.floor(q.b + EPS), slots = Math.round(1 / st.step); st.cur = { b: Math.min(st.it.end - st.step, Math.max(st.page === 'take' ? -st.it.bpb : 0, k + Math.round((q.b - k) * slots) * st.step)), s: q.s }; }
    mark(); side();
  }
  const ping = (m) => { if (JBPlayer.note) JBPlayer.note(m); };
  function mark() {
    document.querySelectorAll('#soloTab .pick, #soloTab .curs').forEach((x) => { if (x.classList.contains('curs')) x.remove(); else x.classList.remove('pick'); });
    if (st.mode !== 'edit') return;
    if (st.sel) { const i = st.line.notes.indexOf(st.sel), e = $(`#soloTab .sn[data-i="${i}"]`); if (e) e.classList.add('pick'); } else if (st.cur) {
      const bar = Math.floor(st.cur.b / st.it.bpb + EPS), hit = $(`#soloTab .bar-hit[data-bar="${bar}"]`); if (!hit) return;
      const bx = +hit.getAttribute('x'), bw = +hit.getAttribute('width'), c = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      c.setAttribute('class', 'curs'); c.setAttribute('x', bx + 14 + (st.cur.b - bar * st.it.bpb) * (bw - 14) / st.it.bpb - 8); c.setAttribute('y', 52 + (st.cur.s - 1) * 16 - 8); c.setAttribute('width', 16); c.setAttribute('height', 16); c.setAttribute('rx', 3);
      hit.parentNode.appendChild(c);
    }
  }
  // ---------- changing notes ----------
  const same = (a, b) => Math.abs(a - b) < 0.05;
  function change(f) {
    const it = st.it, before = JSON.stringify(it.notes), i = st.sel ? it.notes.indexOf(st.sel) : -1; f(it.notes);
    it.notes.sort((a, b) => a[1] - b[1]);
    it.notes.forEach((n, k) => { const nx = it.notes[k + 1]; if (nx && n[1] + n[2] > nx[1] + EPS) n[2] = Math.max(0.125, nx[1] - n[1]); if (n[1] + n[2] > it.end) n[2] = it.end - n[1]; });
    if (JSON.stringify(it.notes) === before) return;
    it.edited = true; st.undo.push([before, i]); if (st.undo.length > 60) st.undo.shift();
    store(); const was = JBPlayer.active; draw(); if (was && st.src === 'tab') play();
  }
  function store() {
    const it = st.it;
    if (st.page === 'take') { JBStore.put('takes', it.id, it).catch(() => {}); return; }
    if (it.notes.length) JBStore.put('licks', it.id, it).then(() => D.ownChanged()).catch(() => {}); else JBStore.del('licks', it.id).then(() => D.ownChanged()).catch(() => {});
    // the address of a new lick, so a reload finds it
    if (it.notes.length && /\/lick\/new$/.test(location.hash)) history.replaceState(null, '', '#/create/lick/' + encodeURIComponent(it.id));
  }
  function fret(f) {
    if (st.sel) { const n = st.sel; change(() => { n[4] = f; n[0] = OPEN[n[3] - 1] + f; }); ping(n[0]); return; }
    const c = st.cur; if (!c) return; const m = OPEN[c.s - 1] + f;
    change((list) => {
      const old = list.findIndex((n) => same(n[1], c.b)); if (old >= 0) list.splice(old, 1);
      // a note that was held over this spot ends here
      list.forEach((n) => { if (n[1] < c.b && n[1] + n[2] > c.b) n[2] = c.b - n[1]; });
      list.push([m, c.b, st.step, c.s, f]);
      // ready for the next one
      st.cur = c.b + st.step < st.it.end - 0.05 ? { b: Math.round((c.b + st.step) * 1200) / 1200, s: c.s } : c;
    });
    ping(m);
  }
  function edit(k) {
    if (k === 'undo') { const u = st.undo.pop(); if (!u) return; st.it.notes = JSON.parse(u[0]); st.sel = u[1] >= 0 ? st.it.notes[u[1]] : null; store(); draw(); return; }
    const n = st.sel; if (!n) return;
    change((list) => {
      if (k === 'del') { list.splice(list.indexOf(n), 1); st.sel = null; st.cur = { b: n[1], s: n[3] }; }
      if (k === 'left' || k === 'right') {
        const d = k === 'left' ? -1 : 1, slots = Math.round(1 / st.step), at = (d < 0 ? Math.ceil(n[1] * slots - 0.05) - 1 : Math.floor(n[1] * slots + 0.05) + 1) / slots;
        const low = -st.it.bpb; if (at < low || at > st.it.end - 0.1 || list.some((x) => x !== n && (same(x[1], at) || (x[1] - n[1]) * (x[1] - at) < 0))) return;   // never past a neighbour
        const b = list[list.indexOf(n) - 1]; if (d > 0 && b && same(b[1] + b[2], n[1])) b[2] = at - b[1]; n[1] = at;
      }
      if (k === 'up' || k === 'down') { const s = n[3] + (k === 'up' ? -1 : 1), f = s >= 1 && s <= 6 ? n[0] - OPEN[s - 1] : -1; if (f >= 0 && f <= 20) { n[3] = s; n[4] = f; } }
      if (k === 'short') n[2] = Math.max(0.25, Math.ceil(n[2] / st.step - 0.05) * st.step - st.step);
      if (k === 'long') { const nx = list[list.indexOf(n) + 1], z = nx ? nx[1] : st.it.end; n[2] = Math.min(z - n[1], Math.floor(n[2] / st.step + 0.05) * st.step + st.step); }
    });
  }

  // ---------- from a take to the shelf ----------
  function pick() { const b = st.it.bpb, a = st.loop[0] * b, z = (st.loop[1] + 1) * b; return st.it.notes.filter((n) => n[1] >= a - EPS && n[1] < z - EPS); }
  async function makeLick() {
    const it = st.it, bpb = it.bpb, got = pick(); let a = Math.max(0, st.loop[0]) * bpb; const z = (st.loop[1] + 1) * bpb;
    if (st.loop[1] > st.loop[0] && got[0][1] >= a + bpb - 1.6) a += bpb;        // it starts with a pickup into the next bar
    const from = Math.min(a, Math.floor(got[0][1] + EPS)), chords = [];
    it.chords.forEach((c) => { const s = Math.max(c[1], from), e = Math.min(c[1] + c[2], z); if (e - s < 0.05) return; if (s < a - EPS) { chords.push([c[0], s - a, Math.min(e, a) - s, 1]); if (e > a + EPS) chords.push([c[0], 0, e - a]); } else chords.push([c[0], s - a, e - s]); });
    // the structure that fills most of these bars
    const bg = backing(it.bk), L = it.L; let best = null;
    if (bg) bg.segs.forEach((g) => { let o = 0; for (let p = 0; p * L < z; p++) o += Math.max(0, Math.min(g.z + p * L, z) - Math.max(g.a + p * L, a)); if (o > 0 && (!best || o > best.o)) best = { o, g }; });
    const main = chords.find((c) => !c[3]) || chords[0];
    const l = { id: 'own:' + Date.now().toString(36), created: Date.now(), name: 'My lick ' + (st.own.length + 1), structure: best ? best.g.id : 'static', keyPc: best ? best.g.keyPc : D.rootOf(main[0]), bpb, tempo: it.tempo, feel: it.feel, style: it.style, from: it.title, chords, end: z - a, notes: got.map((n) => [n[0], Math.round((n[1] - a) * 1200) / 1200, n[2], n[3], n[4]]) };
    // one position for the whole lick, as on the shelf
    if (!it.edited) P.finger(l.notes, chords.filter((c) => !c[3])).forEach((f, i) => { l.notes[i][3] = f[3]; l.notes[i][4] = f[4]; });
    try { await JBStore.put('licks', l.id, l); } catch (e) { alert('Could not store the lick: ' + e.message); return; }
    D.ownChanged(); location.hash = '#/create/lick/' + encodeURIComponent(l.id);
  }
  // a plain WAV file of the take
  function wav(a) {
    const x = new Int16Array(a.pcm), h = new DataView(new ArrayBuffer(44)), t = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
    t(0, 'RIFF'); h.setUint32(4, 36 + x.length * 2, true); t(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, a.sr, true); h.setUint32(28, a.sr * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); t(36, 'data'); h.setUint32(40, x.length * 2, true);
    return new Blob([h.buffer, a.pcm], { type: 'audio/wav' });
  }

  // ---------- playing ----------
  function play() {
    if (st.page === 'room') {
      const bg = st.bg; JBPlayer.play({ notes: [], chords: bg.chords }, { tempo: st.tempo, loop: true, countIn: st.countIn, style: bg.style, feel: bg.feel, bpb: bg.bpb, startB: 0, endB: bg.L, marks: bg.marks, ending: bg.ending });
      sync(); return;
    }
    const it = st.it, s = st.line, bpb = it.bpb, low = Math.floor(Math.min(0, s.first) / bpb + EPS) * bpb || (s.lead && st.countIn ? -bpb : 0), a = st.loop && st.mode === 'listen' ? st.loop[0] * bpb : low, b = st.loop && st.mode === 'listen' ? (st.loop[1] + 1) * bpb : it.end;
    const buf = st.page === 'take' && st.src === 'rec' ? tapeBuffer() : null, own = buf ? s.notes.filter((n) => n[5] === 1) : s.notes;
    JBPlayer.play({ notes: own.filter((n) => n[1] >= a - EPS && n[1] < b - EPS), chords: it.chords.map((c) => c.slice(0, 3)) }, {
      tempo: st.tempo, loop: true, countIn: st.countIn, style: it.style || 'Medium Swing', feel: it.feel, bpb, startB: a, endB: b, lead: s.lead && a < 0 ? -a : 0, marks: [0], ending: it.ending || it.chords[it.chords.length - 1][0],
      tape: buf ? { buffer: buf, at: it.at, gain: Math.min(12, 1.6 / Math.max(0.02, st.audio.peak)) } : null
    });
    st.pass = 1; st.last = -1e9; st.k = -1; st.rowNow = null; sync();
  }
  function now(b) {
    if (!st.els) { st.els = {}; document.querySelectorAll('#soloTab .sn').forEach((e) => { st.els[e.dataset.i] = e; }); }
    let k = -1; const N = st.line.notes; for (let i = 0; i < N.length && N[i][1] <= b + 0.02; i++) k = i;
    if (k !== st.k) { if (st.els[st.k]) st.els[st.k].classList.remove('now'); st.k = k; if (st.els[k]) st.els[k].classList.add('now'); }
    const row = [...document.querySelectorAll('#soloTab .srow')].find((r) => b >= +r.dataset.a && b < +r.dataset.b);
    if (row && row !== st.rowNow) { if (st.rowNow) st.rowNow.classList.remove('now'); row.classList.add('now'); st.rowNow = row; const m = $('#tnMain'), rr = row.getBoundingClientRect(), mr = m.getBoundingClientRect(); if (rr.top < mr.top + 10 || rr.bottom > mr.bottom - 10) m.scrollTop += rr.top - mr.top - mr.height * 0.25; }
    if (b < st.last - 0.5) st.pass++; st.last = b; $('#chorusN').textContent = st.pass;
  }
  function sync() {
    const on = JBPlayer.active, usual = st.page === 'room' ? st.bg.tempo : st.it.tempo; if (!$('#tPlay')) return;
    $('#tPlay').classList.toggle('down', on); $('#tPlay').classList.toggle('red', on); $('#tPlay').disabled = !!st.rec;
    $('#tCount').classList.toggle('down', st.countIn); $('#tCount').classList.toggle('on', st.countIn);
    document.querySelectorAll('#crt .track').forEach((b) => b.classList.toggle('on', JBPlayer.tracks[b.dataset.track]));
    $('#bpm').textContent = st.tempo; $('#tempoR').value = st.tempo; $('#tempoR').disabled = !!st.rec; $('#tempoReset').disabled = st.tempo === usual; $('#tempoReset').textContent = '↺ ' + usual;
    $('#tempoNote').textContent = st.page === 'room' ? st.bg.style : st.src === 'rec' && st.page === 'take' ? 'As recorded' : st.it.style || 'Medium Swing';
    $('#monBtn').textContent = 'Hear: ' + (JBInput.monitor ? 'ON' : 'OFF'); $('#inBtn').textContent = JBInput.on ? 'Stop input' : 'Listen'; $('#inBtn').disabled = !!st.rec;
  }
  function setTempo(v) {
    if (st.rec) return;
    st.tempo = Math.max(40, Math.min(320, Math.round(v)));
    if (st.page === 'room') { st.tempos[bkId()] = st.tempo; save(); }
    if (st.page === 'take' && st.src === 'rec' && st.tempo !== st.it.tempo) { st.src = 'tab'; side(); }      // a recording has one tempo: at another one the tab plays
    if (st.page === 'lick') { st.it.tempo = st.tempo; if (st.it.notes.length) store(); }
    sync(); if (JBPlayer.active) play();
  }

  function wire(root) {
    JBPlayer.onBeat = (b, countdown, intro, pass) => {
      if (!st || !$('#chorusN')) return;
      if (st.page !== 'room') { if (!$('#soloTab')) return; if (b == null) $('#chorusN').textContent = countdown ? '–' : '1'; else now(b); return; }
      if (st.rec && !st.rec.busy) stage(b, pass || 0);
      $('#chorusN').textContent = b == null ? (countdown || '1') : (pass || 0) + 1;
      const bar = b == null ? -1 : Math.floor(b / st.bg.bpb + EPS); if (bar === st.bar) return; st.bar = bar;
      const old = $('.room-bars .now'); if (old) old.classList.remove('now');
      const el = $(`.room-bars [data-i="${bar}"]`); if (el) { el.classList.add('now'); const m = $('#tnMain'), r = el.getBoundingClientRect(), mr = m.getBoundingClientRect(); if (r.top < mr.top + 90 || r.bottom > mr.bottom - 10) m.scrollTop += r.top - mr.top - mr.height * 0.4; }
    };
    JBPlayer.onStop = () => {
      if (!st) return; const r = st.rec; st.k = -1; st.bar = -1;
      if (r && r.armed && !r.done) { r.done = true; finish(r); }
      document.querySelectorAll('#soloTab .now, .room-bars .now').forEach((x) => x.classList.remove('now')); sync();
    };
    const redraw = (f) => { const was = JBPlayer.active; if (JBPlayer.playing) JBPlayer.stop(); f(); draw(); if (was) play(); };
    root.addEventListener('click', (e) => {
      if (!st) return;
      if (e.target.closest('#soloTab')) {
        if (st.mode === 'edit') { touch(e); return; }
        const q = spot(e); if (!q) return; const b = Math.floor(q.b / st.it.bpb + EPS);
        redraw(() => { const l = st.loop; st.loop = !l ? [b, b] : l[0] === l[1] && b !== l[0] ? [Math.min(b, l[0]), Math.max(b, l[0])] : l[0] === b && l[1] === b ? null : [b, b]; }); return;
      }
      const t = e.target.closest('button, a'), d = t ? t.dataset : {}, open = d.menu ? $('#' + d.menu).classList.contains('open') : false;
      root.querySelectorAll('.tool-menu.open').forEach((m) => m.classList.remove('open'));
      if (!t) return;
      if (d.menu) { if (!open && !st.rec) $('#' + d.menu).classList.add('open'); return; }
      if (t.tagName === 'A') { if (/^#\/lick\//.test(t.getAttribute('href') || '')) { try { sessionStorage.setItem('jbFrom', JSON.stringify({ href: '#/create/lick/' + encodeURIComponent(st.it.id), label: 'the editor' })); } catch (err) {} } return; }
      if (t.id === 'recBtn') { if (!st.rec) record(); else { if (!JBPlayer.clock) JBPlayer.stop(); else JBPlayer.end(); if (st) stage(); } return; }
      if (d.tab) { if (st.rec || d.tab === st.tab) return; if (JBPlayer.playing) JBPlayer.stop(); st.tab = d.tab; st.note = ''; st.stageSig = null; save(); drawRoom(); $('#tnMain').scrollTop = 0; }
      else if (d.back) { JBStore.put('settings', 'create', { tab: st.page === 'take' ? 'takes' : 'licks', bk: st.bk, lag: st.lag, tempos: st.tempos }).catch(() => {}).then(() => { location.hash = '#/create'; }); }
      else if (d.over) { if (JBPlayer.playing) JBPlayer.stop(); const i = d.over.indexOf(':'), kind = d.over.slice(0, i); st.bk = { kind, id: d.over.slice(i + 1), keyPc: kind === 'struct' ? (st.bk.kind === 'struct' ? st.bk.keyPc : 0) : null }; setBacking(); st.stageSig = null; save(); drawRoom(); }
      else if (d.key && st.page === 'room') { const was = JBPlayer.active; if (JBPlayer.playing) JBPlayer.stop(); st.bk = Object.assign({}, st.bk, { keyPc: +d.key }); setBacking(); st.stageSig = null; save(); drawRoom(); if (was) play(); }
      else if (d.key || d.struct) redraw(() => { const it = st.it; if (d.key) it.keyPc = +d.key; else it.structure = d.struct; if (!it.notes.length) { const b = backing({ kind: 'struct', id: it.structure, keyPc: it.keyPc }); it.chords = b.chords; it.end = b.L; } else store(); });
      else if (d.mode) redraw(() => { st.mode = d.mode; st.sel = null; st.cur = null; });
      else if (d.src) redraw(() => { st.src = d.src; if (d.src === 'rec') st.tempo = st.it.tempo; });
      else if (d.loop) redraw(() => { const l = d.loop.split(',').map(Number); st.loop = st.loop && st.loop[0] === l[0] && st.loop[1] === l[1] ? null : l; const h = st.loop; if (h) setTimeout(() => { const b = $(`#soloTab .bar-hit[data-bar="${h[0]}"]`); if (b) b.scrollIntoView({ block: 'center' }); }, 0); });
      else if (t.id === 'loopClear') redraw(() => { st.loop = null; });
      else if (d.make) makeLick();
      else if (d.save) { const n = `jazzbug-${st.it.title.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-${st.it.id.slice(5)}.wav`; if (st.audio) JBCheck.saveFile(wav(st.audio), n); }
      else if (d.del) { const take = st.page === 'take'; if (!confirm(take ? 'Delete this take and its sound? This cannot be undone.' : 'Delete this lick? This cannot be undone.')) return; const id = st.it.id; JBPlayer.stop(); (take ? Promise.all([JBStore.del('takes', id), JBStore.del('audio', id)]) : Promise.all([JBStore.del('licks', id), JBStore.del('progress', id), JBStore.del('notes', 'lick:' + id)])).then(() => { D.ownChanged(); return JBStore.put('settings', 'create', { tab: take ? 'takes' : 'licks', bk: st.bk, lag: st.lag, tempos: st.tempos }); }).then(() => { location.hash = '#/create'; }); }
      else if (d.fret) fret(+d.fret);
      else if (d.ed) edit(d.ed);
      else if (d.step) { st.step = +d.step; side(); }
      else if (d.tempo) setTempo(d.tempo === 'orig' ? (st.page === 'room' ? st.bg.tempo : st.it.tempo) : st.tempo + +d.tempo);
      else if (d.track) { JBPlayer.setTrack(d.track, !JBPlayer.tracks[d.track]); sync(); }
      else if (t.id === 'tPlay') { if (st.rec) return; JBPlayer.toggle(play); sync(); }
      else if (t.id === 'tStop') { JBPlayer.end(); sync(); if (st.rec) stage(); }
      else if (t.id === 'tCount') { st.countIn = !st.countIn; sync(); }
      else if (t.id === 'inBtn') { if (JBInput.on) { JBInput.stop(); $('#inLabel').textContent = 'Off'; sync(); } else JBInput.start($('#inWave'), $('#inLabel'), $('#inLevel')).then(sync); }
      else if (t.id === 'monBtn') { JBInput.setMonitor(!JBInput.monitor); sync(); }
    });
    JBInput.attach($('#inWave'), $('#inLabel'), $('#inLevel'));
    JBInput.onFeedback = () => { if (st) sync(); };
    // the iRig went away in the middle of a take: stop and keep what is there
    JBInput.onLost = () => { if (st && st.rec && st.rec.armed && !st.rec.done) JBPlayer.stop(); };
    JBInput.onGain = (g) => { const r = $('#inGain'); if (r) { r.value = g; $('#inGainV').textContent = '×' + g.toFixed(1); } JBStore.put('settings', 'inGain2', g).catch(() => {}); };
    root.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'tempoR') $('#bpm').textContent = t.value;
      else if (t.id === 'lkName') { st.it.name = t.value.trim() || 'My lick'; if (st.it.notes.length) store(); }
      else if (t.id === 'inGain') { JBInput.setGain(+t.value); $('#inGainV').textContent = '×' + (+t.value).toFixed(1); JBStore.put('settings', 'inGain2', JBInput.gain).catch(() => {}); }
    });
    root.addEventListener('change', (e) => { if (e.target.id === 'tempoR') setTempo(+e.target.value); });
  }
  // leaving in the middle of a take keeps it
  function leave() { if (!st) return; JBPlayer.stop(); st = null; JBPlayer.onBeat = null; JBPlayer.onStop = null; JBInput.detach(); JBInput.onFeedback = null; JBInput.onLost = null; JBInput.onGain = null; }

  window.JBCreate = { state: () => st, render, mount, leave, answer, wav };
})();
