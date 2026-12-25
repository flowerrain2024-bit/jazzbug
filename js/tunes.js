// Jazzbug phase 3: the tune list and the tune page (chart as a coverage map, trio play-along).
// Coverage comes from the lick shelf: a structure on a tune counts as covered when you have stamped a lick
// for it ANY KEY or OWN IT, or CAN PLAY in the key the tune puts it in. PLAYED (or CAN PLAY in another key)
// counts as started.
(function () {
  'use strict';
  const D = window.JBData, S = window.JBStructures;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const STAMPS = ['PLAYED', 'CAN PLAY', 'ANY KEY', 'OWN IT'];
  const NAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];   // plain spelling for the player and iReal Pro
  const ROM = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII'];
  const TEMPO = { 'Medium Swing': 140, 'Up Tempo Swing': 220, 'Medium Up Swing': 180, 'Ballad': 66, 'Bossa Nova': 140, 'Latin': 180, 'Waltz': 150, 'Slow Swing': 100, 'Even 8ths': 130 };
  const EVEN = new Set(['Bossa Nova', 'Latin', 'Even 8ths']);
  const GROUPS = [
    ['all', 'All tunes', () => true],
    ['swing', 'Swing', (t) => /Swing/.test(t.style)],
    ['ballad', 'Ballads', (t) => t.style === 'Ballad'],
    ['latin', 'Latin & bossa', (t) => EVEN.has(t.style)],
    ['odd', 'Waltz & 5/4', (t) => t.beatsPerBar !== 4],
    ['blues', 'Blues', (t) => t.structures.some((s) => s.id === 'blues')]
  ];

  // ---------- shared data ----------
  let progress = {}, licks = null, byStruct = {};
  async function load() {
    const [tunes, ld] = await Promise.all([D.tunes(), D.licks()]);
    progress = {};
    try { (await JBStore.entries('progress')).forEach(([k, v]) => { progress[k] = v; }); } catch (e) {}
    if (licks !== ld) {
      licks = ld; byStruct = {}; JBPhrase.learn(ld.licks.filter((l) => !l.own));
      ld.licks.forEach((l) => { (byStruct[l.structure] = byStruct[l.structure] || []).push(l); });
    }
    return tunes;
  }
  const prog = (id) => progress[id] || { level: 0 };

  // 2 = covered, 1 = started, 0 = not yet
  function status(sid, pc) {
    let best = 0;
    for (const l of byStruct[sid] || []) {
      const p = prog(l.id);
      if (!p.level) continue;
      const k = p.key != null ? p.key : D.rootOf(l.key);
      if (p.level >= 3 || (p.level === 2 && k === pc)) return 2;
      best = 1;
    }
    return best;
  }
  const CLS = ['n', 'h', 'p'];

  // the tune's key; 13 charts have none, so take the last structure's key centre
  // an empty key in the iReal charts means C major
  function tuneKey(t) {
    const k = t.key || 'C';
    return { pc: D.rootOf(k), minor: /min$/.test(k) };
  }
  // the major key a key is spelled in; around: the same for the tune it is in
  const spellKey = (pc, minor, around) => (minor ? D.minorKey(pc, around) : D.mod(pc, 12));
  const keyName = (pc, minor, around) => D.spell(pc, spellKey(pc, minor, around)) + (minor ? 'm' : '');
  // The chord names of a tune moved by sh semitones, bar by bar. Each chord is heard in the key centre of the structure it
  // sits in, else in the tune's key; D.sharps then chooses ♯ or ♭. Your own choice (a mark like '#8' on the chord: a sharp
  // in the key with that pitch class) comes first, and only in the key you made it in.
  function chordNames(t, sh) {
    const o = tuneKey(t), home = D.mod(o.pc + sh, 12), around = spellKey(home, o.minor), bpb = t.beatsPerBar, line = [];
    const plain = t.structures.filter((g) => g.id !== 'blues'), whole = t.structures.filter((g) => g.id === 'blues'), keys = new Map();
    const keyOf = (g) => {
      if (!keys.has(g)) {
        const r = D.rootOf(g.key); let minor = g.id === 'ii-V-i';
        t.bars.forEach((bar, i) => { let b = i * bpb; bar.forEach(([s, d]) => { if (b >= g.start - 0.01 && b < g.end - 0.01 && D.rootOf(s) === r && g.id !== 'ii-V-i') minor = ['min', 'hd'].includes(D.quality(s)); b += d; }); });
        keys.set(g, spellKey(r + sh, minor, around));
      }
      return keys.get(g);
    };
    t.bars.forEach((bar, i) => { let b = i * bpb; bar.forEach(([s, d]) => { const on = (x) => x.start <= b + 0.01 && b + 0.01 < x.end, g = plain.find(on) || whole.find(on); line.push([D.moveChord(s, sh, false), g ? keyOf(g) : around, around]); b += d; }); });
    const up = D.sharps(line); let k = 0;
    const names = D.holdBass([].concat(...t.bars).map(([s, , mark], i) => D.moveChord(s, sh, mark && +mark.slice(1) === home ? mark[0] === '#' : up[i])));
    return t.bars.map((bar) => bar.map(() => names[k++]));
  }

  // which structure segment owns a bar (the one covering most of it)
  function barSegs(t) {
    const bpb = t.beatsPerBar;
    return t.bars.map((_, i) => {
      const a = i * bpb, b = a + bpb; let best = -1, ov = 0.01;
      t.structures.forEach((s, k) => { const o = Math.min(b, s.end) - Math.max(a, s.start); if (o > ov) { ov = o; best = k; } });
      // a structure you picked inside a blues shows on its own bars
      if (best >= 0 && t.structures[best].id === 'blues') { ov = 0.01; t.structures.forEach((s, k) => { const o = s.mine && s.id !== 'blues' ? Math.min(b, s.end) - Math.max(a, s.start) : 0; if (o > ov) { ov = o; best = k; } }); }
      return best;
    });
  }
  function coverage(t, shift) {
    const total = t.bars.length * t.beatsPerBar, on = new Set();      // half beats, each counted once (a blues lies over other structures)
    const st = t.structures.map((s) => { const v = status(s.id, D.mod(D.rootOf(s.key) + shift, 12)); if (v === 2) for (let k = Math.round(s.start * 2); k < s.end * 2 - 0.01; k++) on.add(k); return v; });
    return { share: total ? Math.min(1, on.size / 2 / total) : 0, st };
  }
  // Section letters. The chart source labels its sections in its own way (All the Things You Are comes as
  // "B C D -"), so letters are worked out from the chords: a section that repeats an earlier one, even moved
  // to another key, gets its letter; intro and verse keep theirs.
  function form(t) {
    if (t.book) return form(t.book);      // your chords do not rename the sections
    if (t._form) return t._form;
    const sig = (s) => {
      const r0 = D.rootOf(t.bars[s.bar][0][0]);
      return t.bars.slice(s.bar, s.bar + s.bars).map((b) => b.map(([c]) => D.mod(D.rootOf(c) - r0, 12) + D.quality(c)).join(' '));
    };
    const seen = [];   // [letter, signature, first root, one chord only]
    let next = 0, last = null;
    t._form = t.sections.map((s) => {
      if (/^[iv]$/i.test(s.label)) return { label: /^i$/i.test(s.label) ? 'Intro' : 'Verse', ending: null, small: true };
      if (s.ending > 1 && last) return { label: last, ending: s.ending, small: false };   // 2nd ending: same section
      const g = sig(s), r0 = D.rootOf(t.bars[s.bar][0][0]), modal = new Set(g).size === 1;
      // a one-chord (modal) section only repeats on the same root: So What's bridge is a new section
      const hit = seen.find(([, h, r, m]) => { if ((m || modal) && r !== r0) return false; const n = Math.min(h.length, g.length); let same = 0; for (let i = 0; i < n; i++) if (h[i] === g[i]) same++; return n && same / n >= 0.6; });
      let label;
      if (hit) label = hit[0];
      else { label = 'ABCDEFGH'.charAt(next++); seen.push([label, g, r0, modal]); }
      last = label;
      return { label, ending: s.ending, small: false };
    });
    return t._form;
  }
  const formText = (t) => form(t).map((f) => (f.small ? f.label.toLowerCase() : f.label) + (f.ending ? f.ending : '')).join(' ');

  const norm = (s) => String(s).toLowerCase().replace(/,\s*the$/, '').replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');
  const playerName = (s) => { const m = /^(.*)\((\w+(?:-\w+)?)\)$/.exec(s); return m ? [m[1].trim(), D.INSTR[m[2]] || m[2]] : [s, '']; };

  // =====================================================================================
  // Tune list
  const list = { group: 'all', q: '' };
  function renderList() { return `<div class="tunes-pg" id="tunesPg"><div class="loading pencil">Loading the charts…</div></div>`; }
  async function mountList() {
    const root = $('#tunesPg');
    let data;
    try { data = await load(); } catch (e) { root.innerHTML = `<p class="readout">Could not load the tunes: ${esc(e.message)}</p>`; return; }
    const tunes = data.tunes;
    // how much of all the bars in the 100 tunes your licks cover
    let allBeats = 0, covBeats = 0;
    tunes.forEach((t) => {
      const c = coverage(t, 0);
      allBeats += t.bars.length * t.beatsPerBar; covBeats += c.share * t.bars.length * t.beatsPerBar;
    });
    root.innerHTML = `
      <div class="shelf-head">
        <div><h1 class="page-title">The Standards</h1>
        <p class="sub">${tunes.length} tunes in chart form · each stripe is a structure · solid where your licks already cover it · <b>you can cover ${Math.round(covBeats / allBeats * 100)}% of all the bars</b></p></div>
        <label class="label search">Search title or composer
          <input type="search" id="tq" placeholder="e.g. Stella, Monk, blues" value="${esc(list.q)}"></label>
      </div>
     <div class="chips" id="tGroups"></div>
      <main class="tune-grid" id="tuneGrid"></main>`;
    const draw = () => {
      $('#tGroups').innerHTML = GROUPS.map(([k, n, f]) => `<button class="chip ${list.group === k ? 'on' : ''}" data-group="${k}" aria-pressed="${list.group === k}">${n} <span class="dim">${tunes.filter(f).length}</span></button>`).join('');
      const f = GROUPS.find((g) => g[0] === list.group)[2], q = norm(list.q);
      const shown = tunes.filter(f).filter((t) => !q || norm(t.title + t.composer).includes(q));
      $('#tuneGrid').innerHTML = shown.map((t) => {
        const k = tuneKey(t), c = coverage(t, 0), segs = barSegs(t);
        const strip = segs.map((g) => g < 0 ? '<i class="x"></i>' : `<i class="${CLS[c.st[g]]}" style="--c:${D.FAMILIES[data.structures.find((s) => s.id === t.structures[g].id).family].color}"></i>`).join('');
        return `<a class="tcard" href="#/tune/${encodeURIComponent(t.id)}">
          <div class="tc-top"><span>${esc(t.style)}${t.beatsPerBar !== 4 ? ' · ' + t.time : ''}</span><span>key ${keyName(k.pc, k.minor)}</span></div>
          <div class="tc-title">${esc(t.title)}</div>
          <div class="tc-who">${esc(t.composer)} · ${t.bars.length} bars · ${esc(formText(t))}</div>
          <div class="tc-strip" aria-hidden="true">${strip}</div>
          <div class="tc-cov"><b>${Math.round(c.share * 100)}%</b> covered by your licks</div>
        </a>`;
      }).join('') || '<p class="pencil">No tunes match.</p>';
    };
    root.addEventListener('click', (e) => { const g = e.target.closest('[data-group]'); if (g) { list.group = g.dataset.group; draw(); } });
    $('#tq').addEventListener('input', (e) => { list.q = e.target.value; draw(); });
    draw();
  }

  // =====================================================================================
  // Tune page
  let st = null;   // {t, data, orig, keyPc, shift, numerals, sel, tempo, countIn, segs, bar, chorus}
  function renderTune() { return `<div class="tune" id="tune"><div class="loading pencil">Loading…</div></div>`; }

  async function mountTune(id) {
    const root = $('#tune');
    let data;
    try { data = await load(); } catch (e) { root.innerHTML = `<p class="readout">${esc(e.message)}</p>`; return; }
    const t = data.tunes.find((x) => x.id === id);
    if (!t) { root.innerHTML = `<p class="readout">This tune is not in the list. <a href="#/tunes">Back to the tunes</a></p>`; return; }
    const orig = tuneKey(t);
    let saved = null;
    try { saved = await JBStore.get('settings', 'tune:' + id); } catch (e) {}
    await JBPlayer.loadMix();
    try { const ig = await JBStore.get('settings', 'inGain2'); if (ig) JBInput.gain = Math.min(5, ig); } catch (e) {}
    // before 0.5 a chart without a key had a guessed original key: a key saved then is not kept
    const keyPc = saved && saved.key != null && (t.key || saved.k2) ? saved.key : orig.pc;
    st = { t, data, orig, keyPc, shift: D.mod(keyPc - orig.pc, 12), numerals: !!(saved && saved.numerals), tempo: (saved && saved.tempo) || TEMPO[t.style] || 140, countIn: true, segs: barSegs(t), bar: -1, chorus: 1,
      view: (saved && saved.view) || 'chart', soloI: (saved && saved.soloI) || 0, soloTempo: null, loop: null, solos: null, playView: null, step: (saved && saved.step) || 1, joinSeed: 1, sect: null, secI: null, mine: saved ? saved.mine : null, fill: (saved && saved.fill) || null, set: { solos: 2, trade: true, comp: true, head: false } };
    try { Object.assign(st.set, await JBStore.get('settings', 'jamSet')); } catch (e) {}
    const c0 = coverage(t, st.shift);
    st.sel = c0.st.findIndex((v) => v < 2); if (st.sel < 0) st.sel = 0;
    const famColor = (sid) => D.FAMILIES[data.structures.find((s) => s.id === sid).family].color;
    st.famColor = famColor;
    const idx = data.tunes.indexOf(t), prev = data.tunes[(idx - 1 + data.tunes.length) % data.tunes.length], next = data.tunes[(idx + 1) % data.tunes.length];
    root.innerHTML = `
      <div class="tn-main" id="tnMain">
        <section class="tn-head">
          <div style="min-width: 0">
            <div class="lk-kicker"><span>${esc(t.style)} · ${t.time} · ${esc(formText(t))} · ${t.bars.length} bars</span><b id="mineLab" class="mine-lab" hidden>My version</b></div>
            <h1 class="tn-title">${esc(t.title)}</h1>
            <p class="lk-sub">${esc(t.composer)} · original key ${keyName(orig.pc, orig.minor)} · <b id="covLine"></b></p>
          </div>
          <div class="lk-right">
            <div class="row" style="gap: 6px; justify-content: flex-end">
              <a class="key-btn small" href="#/tune/${encodeURIComponent(prev.id)}" aria-label="Previous tune">◀</a>
              <span class="label">${idx + 1} / ${data.tunes.length}</span>
              <a class="key-btn small" href="#/tune/${encodeURIComponent(next.id)}" aria-label="Next tune">▶</a>
              <a class="key-btn small" href="#/tunes">All tunes</a>
            </div>
            <div class="row" style="gap: 8px; justify-content: flex-end">
              <span class="tg"><button class="key-btn struct-btn" data-menu="keyMenu" aria-haspopup="true">Key <b id="keyLab"></b> <span class="caret-i">▾</span></button>
                <span class="tool-menu down key-grid" id="keyMenu"></span></span>
              <button class="key-btn" id="editBtn" aria-pressed="false">Edit chords</button>
              <button class="key-btn" id="numBtn" aria-pressed="false">I–V numerals</button>
              <a class="key-btn" id="irealBtn" href="#">Open in iReal Pro</a>
            </div>
          </div>
        </section>
        <div class="tn-tabs" role="tablist" aria-label="Practice view">
          <button role="tab" data-view="chart">Chords &amp; coverage</button><button role="tab" data-view="melody">Melody</button><button role="tab" data-view="solo">Master solos${(t.wjdSolos || []).length ? '' : ' <span class="dim">·  none</span>'}</button><button role="tab" data-view="improv">Improvise</button><button role="tab" data-view="jam">Jam</button>
        </div>
        <div class="tn-body">
          <section class="chart" id="chart" aria-label="Chart"></section>
          <aside class="tn-side" id="side" aria-label="Selected structure"></aside>
        </div>
      </div>
      ${transport({ note: t.style, reset: TEMPO[t.style] || 140, count: 'Chorus' })}`;
    JBPlayer.load();
    wireTune();
    drawAll();
  }

  // the bar at the bottom: transport, tempo, tracks and guitar input (the grammar cards use it too)
  const transport = (o) => `<div class="tn-bottom">
        <footer class="transport-row">
          <div role="group" aria-label="Transport" class="row" style="gap: 6px">
            <button class="t-key" id="tPlay" aria-label="Play with the trio"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg></button>
            <button class="t-key" id="tStop" aria-label="End: the band plays a final chord" title="End with a final chord"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h12v12H6z"/></svg></button>
            <button class="t-key small-txt" id="tCount" aria-label="Count-in">1-2-3-4</button>
          </div>
          <div class="chorus"><span class="label">${o.count}</span><b id="chorusN">1</b></div>
          <div class="tempo">
            <div><div class="bpm"><span id="bpm"></span> <small>BPM</small></div><div class="dim small" id="tempoNote">${esc(o.note)}</div></div>
            <div class="col"><input type="range" id="tempoR" min="40" max="320" step="1" aria-label="Tempo">
            <div class="row" style="gap: 4px"><button class="key-btn small" data-tempo="-5">−5</button><button class="key-btn small" data-tempo="5">+5</button><button class="key-btn small" data-tempo="orig" id="tempoReset" title="Back to the usual tempo for ${esc(o.note)}">↺ ${o.reset}</button></div></div>
          </div>
          <div role="group" aria-label="Tracks" class="tracks"><span class="label">Trio</span>
            ${['guitar', 'piano', 'bass', 'drums'].map((k) => `<div class="mix${k === 'guitar' ? ' mix-g' : ''}"${k === 'guitar' ? ' hidden' : ''}><button class="track" data-track="${k}" aria-label="${k} on or off"><span class="led"></span>${k}</button>${JBPlayer.stepper(k)}</div>`).join('')}
          </div>
        </footer>
        <section class="input-strip" aria-label="Guitar input">
          <div style="flex: none; width: 190px"><div class="in-k">INPUT · iRIG 2</div><div class="in-s" id="inLabel">Off</div></div>
          <canvas id="inWave" width="800" height="44" aria-label="Live input waveform"></canvas>
          <span class="mono" id="inLevel" style="width: 64px">— dB</span>
          <label class="in-vol"><span>Guitar <b id="inGainV">×${JBInput.gain.toFixed(1)}</b></span><input type="range" id="inGain" min="0.25" max="5" step="0.05" value="${JBInput.gain}" aria-label="Guitar input volume"></label>
          <button class="key-btn small dark" id="inBtn">Listen</button>
          <button class="key-btn small dark" id="monBtn">Hear: ON</button>
        </section>
      </div>`;

  function save() {
    JBStore.put('settings', 'tune:' + st.t.id, { key: st.keyPc, k2: 1, tempo: st.tempo, numerals: st.numerals, view: st.view, soloI: st.soloI, step: st.step, mine: st.mine, fill: st.fill }).catch(() => {});
  }

  // ---------- chord text ----------
  const around = () => spellKey(st.keyPc, st.orig.minor);
  function names() { const n = st.nm; if (!n || n.t !== st.t || n.sh !== st.shift) st.nm = { t: st.t, sh: st.shift, bars: chordNames(st.t, st.shift) }; return st.nm.bars; }
  // chord k of bar i as it is shown
  function chordText(i, k) { return st.numerals ? numeral(st.t.bars[i][k][0]) : signs(names()[i][k]); }
  function signs(name) {
    return name.replace(/^([A-G][♭♯]?)07/, '$1°7').replace(/^([A-G][♭♯]?)0/, '$1°').replace(/^([A-G][♭♯]?)m7♭5/, '$1ø7');
  }
  function numeral(sym) {
    const r = D.rootOf(sym), q = D.quality(sym);
    let n = ROM[D.mod(r - st.orig.pc, 12)];
    let rest = D.pretty(sym.replace(/^[A-G][b#]?/, '').split('/')[0]);
    if (q === 'min') { n = n.toLowerCase(); rest = '–' + rest.replace(/^m/, ''); }
    else if (q === 'hd') { n = n.toLowerCase(); rest = 'ø7'; }
    else if (q === 'dim') { n = n.toLowerCase(); rest = '°' + rest.replace(/^0|^dim/, ''); }
    return n + rest;
  }
  const ascii = (sym) => { const m = /^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/.exec(sym); return m ? NAT[D.mod(D.rootOf(m[1]) + st.shift, 12)] + m[2] + (m[3] ? '/' + NAT[D.mod(D.rootOf(m[3]) + st.shift, 12)] : '') : sym; };

  function irealUrl(t, k) {
    const ir = (sym) => {
      const m = /^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/.exec(sym); if (!m) return sym;
      const q = m[2].replace(/^maj7/, '^7').replace(/^maj/, '^').replace(/^m7b5/, 'h7').replace(/^m\(maj7\)/, '-^7').replace(/^07/, 'o7').replace(/^0/, 'o').replace(/^m/, '-');
      return m[1] + q + (m[3] ? '/' + m[3] : '');
    };
    let prog = 'T' + t.time.replace('/', '');
    t.sections.forEach((s, si) => {
      const bars = t.bars.slice(s.bar, s.bar + s.bars).map((b) => b.map((c) => ir(c[0])).join(' '));
      const f = form(t)[si];
      prog += '[*' + (f.small ? (f.label === 'Intro' ? 'i' : 'V') : f.label) + bars.join('|') + (si === t.sections.length - 1 ? 'Z' : ']');
    });
    return encodeURI('irealbook://' + [t.title, t.composer, t.style, NAT[k.pc] + (k.minor ? '-' : ''), 'n', prog].join('='));
  }

  // ---------- drawing ----------
  function drawAll() {
    const c = coverage(st.t, st.shift);
    st.cov = c;
    $('#covLine').textContent = Math.round(c.share * 100) + '% covered by your licks in ' + keyName(st.keyPc, st.orig.minor);
    $('#keyLab').textContent = keyName(st.keyPc, st.orig.minor);
    $('#keyMenu').innerHTML = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((pc) => `<button class="menu-item ${pc === st.keyPc ? 'on' : ''}" data-key="${pc}">${keyName(pc, st.orig.minor)}${pc === st.orig.pc ? ' <span class="menu-n">orig</span>' : ''}</button>`).join('');
    $('#irealBtn').href = irealUrl(st.t, st.orig); $('#mineLab').hidden = !st.t.book;
    $('#editBtn').hidden = st.view !== 'chart'; $('#editBtn').textContent = st.ed ? 'Done' : 'Edit chords'; $('#editBtn').classList.toggle('on', !!st.ed); $('#editBtn').setAttribute('aria-pressed', !!st.ed);
    $('#numBtn').classList.toggle('on', st.numerals); $('#numBtn').setAttribute('aria-pressed', st.numerals);
    document.querySelectorAll('.tn-tabs [data-view]').forEach((b) => { const on = b.dataset.view === st.view; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $('.mix-g').hidden = st.view === 'chart';
    if (st.view === 'improv') drawImprov();
    else if (st.view === 'jam') drawJam();
    else if (st.view === 'solo') drawSolo();
    else if (st.view === 'melody') drawMelody();
    else { drawChart(); drawSide(); }
    syncTransport();
  }

  // ---------- melody: the head as a lead sheet in standard notation, from the private bundle (never on the public site) ----------
  let privP = null;
  const loadPrivate = () => (privP = privP || JBStore.get('bundles', 'private').then(async (r) => {
    if (!r || !r.blob) return null;
    const j = JSON.parse(await r.blob.text());
    return j && j.kind === 'jazzbug-private' ? j : null;
  }).catch(() => null));
  async function importPrivate(file) {
    const j = JSON.parse(await file.text());
    if (!j || j.kind !== 'jazzbug-private') throw new Error('This is not a Jazzbug private bundle.');
    await JBStore.put('bundles', 'private', { name: file.name, size: file.size, importedAt: new Date().toISOString(), blob: file });
    privP = Promise.resolve(j);
  }

  // the notation in the key you pick (the bundle says how far its lead sheet sits from the chart's key)
  function melodyScore() {
    const m = st.melody; if (!m) return null;
    if (m.cacheKey !== st.keyPc) {
      let sh = D.mod((m.transpose || 0) + st.shift, 12); if (sh > 6) sh -= 12;
      m.r = JBNotation.build(m, sh); m.cacheKey = st.keyPc;
    }
    return m.r;
  }
  const melBar = () => st.melody.time[0] * 4 / st.melody.time[1];
  // what plays: the head as written out (repeats, endings, D.C.), or the bars you loop
  function melodyLine() {
    const r = melodyScore(); if (!r) return null;
    const m = st.melody, bpb = melBar();
    let pd, pickup = 0;
    if (st.loop) pd = r.playData([[r.barStarts[st.loop[0]], st.loop[1] + 1 < r.barStarts.length ? r.barStarts[st.loop[1] + 1] : m.len]]);
    else { pd = r.playData(m.order); pickup = m.partial || 0; }
    // written beats to played beats: 1, or 2 where a lead sheet is in 6/8 against a chart in 3/4 (All Blues)
    const c = m.chorus, f = c && c.fit >= 0.9 && c.scale !== 1 ? 1 / c.scale : 1;
    const end = (pd.total - pickup) * f;
    const bar = bpb * f, pb = bar % st.t.beatsPerBar === 0 ? st.t.beatsPerBar : bar;
    // the pickup sounds in the count-in and then at the end of each time through, unless the last bar already has it written out
    const endHas = pickup > 0 && pd.notes.some((n) => (n.t - pickup) * f >= end - pickup * f - 1e-6);
    const notes = pd.notes.filter((n) => !(endHas && n.t < pickup - 1e-6)).map((n) => [n.m, (n.t - pickup) * f, n.d * f, 0, 0, 0, n.k]);
    const chords = pd.chords.map(([ch, t, d]) => [ch, Math.max(0, t - pickup) * f, (d - Math.max(0, pickup - t)) * f]).filter((x) => x[2] > 1e-6);
    if (!chords.length) return null;
    return { bpb: pb, notes, chords, end, marks: pd.marks.map((x) => (x - pickup) * f / pb) };
  }

  async function loadMelody() {
    const t = st.t, p = await loadPrivate();
    if (!st || st.t !== t || st.melody !== undefined) return;
    const x = p && p.melodies[t.id];
    st.melody = !p ? 'none' : x && x.items ? { ...x } : x ? 'old' : null;
  }
  async function drawMelody() {
    const chart = $('#chart'), side = $('#side');
    if (st.melody === undefined) {
      chart.innerHTML = '<div class="loading pencil">Loading the melody…</div>'; side.innerHTML = '';
      await loadMelody();
      if (!st || st.view !== 'melody') return;
    }
    if (typeof st.melody === 'string' || !st.melody) {
      const why = { none: ['Melody', 'The head comes as a lead sheet from your private bundle. It stays on this device and never goes on the public site.', 'Import private bundle'],
        old: ['A newer bundle is needed', 'This bundle is the old Guitar Pro one. The melody is now a lead sheet in standard notation: import the new bundle.', 'Import the new bundle'] }[st.melody]
        || ['No melody yet', 'Your private bundle has no lead sheet for this tune.', 'Import a newer bundle'];
      chart.innerHTML = `<div class="tn-empty"><div class="tn-empty-h">${why[0]}</div><p>${why[1]}</p>
        <p style="margin-top: 14px"><label class="key-btn" style="display: inline-flex; align-items: center; cursor: pointer">${why[2]}<input type="file" id="privFile" accept=".json,application/json" hidden></label></p>
        <p class="small" style="margin-top: 10px">File: iCloud Drive › Jazzbug › 私人资料包 › jazzbug-private.json</p>
        <p class="readout small" id="privMsg"></p></div>`;
      side.innerHTML = '';
      $('#privFile').addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { await importPrivate(f); st.melody = undefined; drawMelody(); } catch (err) { $('#privMsg').textContent = 'Import failed: ' + err.message; }
      });
      return;
    }
    const m = st.melody, r = melodyScore();
    chart.innerHTML = `<div class="solo-head"><span class="solo-name">The head</span><span class="dim">in ${esc(r.keyName.replace('b', '♭').replace('#', '♯') + (r.key.mode === 'min' ? ' minor' : ''))} · ${m.time[0]}/${m.time[1]} · lead sheet, ${esc(m.version)} version</span><span class="real-st">YOUR FILE</span></div>
      <div class="staff" id="staff"></div>`;
    const el = $('#staff'), w = el.clientWidth;
    ABCJS.renderAbc(el, r.abc, {
      add_classes: true, staffwidth: Math.max(480, w - 24), scale: 1, paddingleft: 0, paddingright: 0, paddingtop: 4, selectionColor: 'currentColor',
      clickListener: (abcElem, tuneNo, classes) => { const mm = /abcjs-mm(\d+)/.exec(classes || ''); if (mm) tapBar(+mm[1]); }
    });
    spreadChords(el);
    st.noteEls = [...el.querySelectorAll('.abcjs-note.abcjs-v0')];
    st.noteK = -1;
    markLoop();
    const year = (m.copyright || '').match(/\d{4}/);
    side.innerHTML = `${loopBlk(m.partial ? 1 : 0, 'head')}
      <div class="side-blk small" style="line-height: 1.55"><div class="label">Demo</div>
        The guitar track plays the head with the trio, in the key you pick, with the repeats and endings as written. Turn it off to play it yourself.</div>
      <div class="side-blk small" style="line-height: 1.55"><div class="label">Source</div>${esc(m.title)} · ${esc(m.composer)}${year ? ' · © ' + year[0] : ''}<br>Lead sheet from openbook (${esc(m.version)} version), in your private bundle, on this device only.${m.checked ? `<br>Checked against ${esc(m.checked)}.` : ''}</div>`;
    syncTransport();
  }
  // chord symbols that run into each other: move the later one right, or both left at the end of a line
  function spreadChords(el) {
    const GAP = 5, svg = el.querySelector('svg'), rows = new Map();
    if (!svg) return;
    const right = svg.getBoundingClientRect().width - 1;
    el.querySelectorAll('.abcjs-chord').forEach((t) => {
      const line = (/abcjs-l(\d+)/.exec(t.getAttribute('class')) || [])[1], b = t.getBBox(), k = line + ':' + Math.round(b.y);
      if (!rows.has(k)) rows.set(k, []);
      rows.get(k).push({ t, x: b.x, x0: b.x, w: b.width });
    });
    rows.forEach((r) => {
      r.sort((a, b) => a.x - b.x);
      for (let i = 1; i < r.length; i++) r[i].x = Math.max(r[i].x, r[i - 1].x + r[i - 1].w + GAP);
      for (let i = r.length - 1, lim = right; i >= 0; i--) { r[i].x = Math.min(r[i].x, lim - r[i].w); lim = r[i].x - GAP; }
      r.forEach((c) => {
        if (Math.abs(c.x - c.x0) < 0.5) return;
        [c.t, ...c.t.querySelectorAll('tspan')].forEach((n) => n.setAttribute('x', +n.getAttribute('x') + c.x - c.x0));
      });
    });
  }
  // tap a bar to loop it, tap another to loop the bars between, tap inside the loop to clear it
  function tapBar(bar) {
    const L = st.loop;
    st.loop = !L ? [bar, bar] : L[0] === L[1] && bar !== L[0] ? [Math.min(bar, L[0]), Math.max(bar, L[0])] : bar >= L[0] && bar <= L[1] ? null : [bar, bar];
    const was = JBPlayer.active && st.playView === 'solo';
    if (st.view === 'melody') { markLoop(); $('#side .side-blk').outerHTML = loopBlk(st.melody.partial ? 1 : 0, 'head'); } else drawLine();
    if (was) playSolo();
    syncTransport();
  }
  function markLoop() {
    document.querySelectorAll('#staff .loop').forEach((x) => x.classList.remove('loop'));
    if (!st.loop) return;
    document.querySelectorAll('#staff [class*="abcjs-mm"]').forEach((x) => {
      const mm = /abcjs-mm(\d+)/.exec(x.getAttribute('class')); if (mm && +mm[1] >= st.loop[0] && +mm[1] <= st.loop[1]) x.classList.add('loop');
    });
  }
  function melNow(b) {
    const s = st.melLine; if (!s || !st.noteEls) return;
    let lo = 0, hi = s.notes.length - 1, k = -1;
    while (lo <= hi) { const mi = (lo + hi) >> 1; if (s.notes[mi][1] <= b + 0.02) { k = mi; lo = mi + 1; } else hi = mi - 1; }
    if (k === st.noteK) return;
    document.querySelectorAll('#staff .now').forEach((x) => x.classList.remove('now'));
    st.noteK = k;
    if (k < 0) return;
    const els = s.notes[k][6].map((i) => st.noteEls[i]).filter(Boolean);
    els.forEach((x) => x.classList.add('now'));
    if (els[0]) {
      const mn = $('#tnMain'), rr = els[0].getBoundingClientRect(), mr = mn.getBoundingClientRect();
      if (rr.top < mr.top + 40 || rr.bottom > mr.bottom - 40) mn.scrollTop += rr.top - mr.top - mr.height * 0.3;
    }
  }

  // ---------- master solos: the whole Weimar transcription in tab, played with the trio ----------
  let solosP = null;
  const loadSolos = () => (solosP = solosP || fetch('data/solos.json').then((r) => { if (!r.ok) throw new Error('Could not load the solos'); return r.json(); }).then((d) => { Object.values(d.tunes).forEach((v) => v.forEach((s) => s.chords.forEach((c) => { c[0] = D.symbol(c[0]); }))); return d; }).catch((e) => { solosP = null; throw e; }));
  const INSTR = { g: 'guitar', as: 'alto sax', ts: 'tenor sax', ss: 'soprano sax', bs: 'baritone sax', tp: 'trumpet', tb: 'trombone', cl: 'clarinet', vib: 'vibraphone', p: 'piano', cor: 'cornet', bcl: 'bass clarinet', 'ts-c': 'C-melody sax' };
  const solo = () => (st.solos && st.solos.length ? st.solos[Math.min(st.soloI, st.solos.length - 1)] : null);
  function soloRange(s) {
    const bpb = s.bpb, first = Math.min(s.lead ? -bpb : 0, ...s.notes.slice(0, 1).map((n) => n[1]));
    return [Math.floor(first / bpb), Math.ceil(s.end / bpb)];
  }
  function chorusOf(s, pos) { let c = 0; s.choruses.forEach((x, i) => { if (pos >= x - 1e-6) c = i + 1; }); return c; }

  async function drawSolo() {
    const chart = $('#chart'), side = $('#side');
    if (!st.solos) {
      chart.innerHTML = '<div class="loading pencil">Loading the solos…</div>'; side.innerHTML = '';
      try { st.solos = (await loadSolos()).tunes[st.t.id] || []; } catch (e) { chart.innerHTML = `<p class="readout">${esc(e.message)}</p>`; return; }
      if (!st || st.view !== 'solo') return;
    }
    const s = solo();
    if (!s) {
      chart.innerHTML = `<div class="tn-empty"><div class="tn-empty-h">No master solo</div><p>The Weimar Jazz Database has no transcribed solo on this tune.</p></div>`;
      side.innerHTML = ''; return;
    }
    if (st.soloTempo == null) st.soloTempo = s.tempo;
    const [b0] = soloRange(s);
    chart.innerHTML = `<div class="solo-head"><span class="solo-name">${esc(s.performer)}</span><span class="dim">${esc(INSTR[s.instrument] || s.instrument)}${s.year ? ', ' + s.year : ''} · Weimar transcription · in ${esc(s.key.replace(/^([A-G])b/, '$1♭').replace(/^([A-G])#/, '$1♯').replace('-maj', '').replace('-min', ' minor').replace(/-.*/, ''))} as recorded · ${s.choruses.length} chorus${s.choruses.length === 1 ? '' : 'es'} of ${s.formBars} bars</span><span class="real-st">REAL SOLO</span></div>
      <div class="solo-tab" id="soloTab">${tabRows(s)}</div>`;
    st.noteEls = null;
    const fromHere = licks.licks.filter((l) => norm(l.tune) === norm(st.t.title) && l.performer === s.performer);
    side.innerHTML = `<div class="label">Master solos on this tune · Weimar</div>
      ${st.solos.map((x, i) => `<button class="solo-pick ${x === s ? 'on' : ''}" data-solo="${i}"><b>${esc(x.performer)}</b><span>${esc(INSTR[x.instrument] || x.instrument)}${x.year ? ' · ' + x.year : ''} · ${x.tempo} BPM</span></button>`).join('')}
      ${loopBlk(b0, 'solo', (bar) => { const p = bar * s.bpb, c = chorusOf(s, p); return c ? Math.round((p - s.choruses[c - 1]) / s.bpb) + 1 + (s.choruses.length > 1 ? ` (chorus ${c})` : '') : 'pickup'; })}
      <div class="side-blk small" style="line-height: 1.55"><div class="label">Demo</div>
        The guitar track plays the transcription with the trio; turn it off to play along. Fingering by Jazzbug: one hand position per phrase where the notes allow it. <span style="color: var(--blue)">Blue numbers</span>: the phrase was moved an octave to fit the guitar.</div>
      ${fromHere.length ? `<div class="side-blk"><div class="label">Lifted from this solo</div>${fromHere.slice(0, 4).map((l) => lickRow(l, D.rootOf(l.key))).join('')}</div>` : ''}`;
    syncTransport();
  }
  const loopBlk = (b0, what, name = (bar) => bar - b0 + 1) => `<div class="side-blk"><div class="label">Loop</div>
    <p class="small" style="margin: 0">${st.loop ? `${st.loop[0] === st.loop[1] ? 'Bar ' + name(st.loop[0]) : `Bars ${name(st.loop[0])} – ${name(st.loop[1])}`} <button class="key-btn small" id="loopClear" style="margin-left: 6px">Whole ${what}</button>` : 'Tap a bar to loop it; tap another to loop the bars between.'}</p></div>`;

  // tab rows for a line {notes [pitch, beat, length, string, fret, octave?], chords, bpb, choruses, end},
  // strictly in time, with the rhythm under the strings; bars with very fast notes get a row of their own
  function tabRows(s, loop = st && st.loop) {
    const bpb = s.bpb, all = soloRange(s), [b0, b1] = s.show || all, pl = s.plan = s.plan || JBRhythm.plan(s.notes, bpb, all[0] * bpb, all[1] * bpb);
    const W = s.W || 900, L = 30, full = W - L - 6, T0 = 52, SG = 16, yB = T0 + 5 * SG + 27, H = yB + 20;
    const gap = {};   // the closest pair of notes in each bar, in beats
    pl.pos.forEach((p, i) => { if (i + 1 < pl.pos.length) { const k = Math.floor(p / bpb + 1e-6); gap[k] = Math.min(gap[k] || 9, pl.pos[i + 1] - p); } });
    const wide = (bar) => (gap[bar] || 9) * full / 2 / bpb < 17.5;
    const formBar = (bar) => { if (s.through) return bar < 0 ? null : bar + 1; const p = bar * bpb, c = chorusOf(s, p); return c ? Math.round((p - s.choruses[c - 1]) / bpb) + 1 : null; };
    let ni = 0, h = '';
    // (a take starts with its count-in bar, on a short row of its own, so bar 1 always begins a row)
    for (let r = b0, perRow, take; r < b1; r += take) {
      perRow = wide(r) || (r + 1 < b1 && wide(r + 1)) ? 1 : 2;
      take = s.lead && r < 0 ? 1 : perRow;
      const bw = full / perRow, beatW = bw / bpb, bars = Math.min(b1 - r, take);
      const a = r * bpb, b = (r + bars) * bpb, right = L + bars * bw;
      let svg = `<text class="tab-l" x="4" y="${T0 + 2 * SG}">T</text><text class="tab-l" x="4" y="${T0 + 3 * SG + 2}">A</text><text class="tab-l" x="4" y="${T0 + 4 * SG + 4}">B</text>`;
      const xx = (p) => { const bar = Math.min(bars - 1, Math.floor((p - a) / bpb + 1e-6)); return L + bar * bw + 14 + (p - a - bar * bpb) * (bw - 14) / bpb; };   // a little room after each bar line
      for (let i = 0; i < 6; i++) svg += `<line class="str" x1="${L}" x2="${right}" y1="${T0 + i * SG}" y2="${T0 + i * SG}"/>`;
      for (let bar = r; bar < r + bars; bar++) {
        const bx = L + (bar - r) * bw;
        const inLoop = loop && bar >= loop[0] && bar <= loop[1];
        svg += `<rect class="bar-hit${inLoop ? ' loop' : ''}" data-bar="${bar}" x="${bx}" y="0" width="${bw}" height="${H - 2}"/>`;
        svg += `<line class="bl" x1="${bx}" x2="${bx}" y1="${T0}" y2="${T0 + 5 * SG}"/>`;
        const fb = formBar(bar);
        if (fb) svg += `<text class="bn" x="${bx + 3}" y="${T0 - 9}">${fb}</text>`;
      }
      svg += `<line class="bl" x1="${right}" x2="${right}" y1="${T0}" y2="${T0 + 5 * SG}"/>`;
      s.chords.forEach((c) => {
        const starts = c[1] >= a && c[1] < b, carry = c[1] < a && c[1] + c[2] > a;
        if (starts || carry) svg += `<text class="sc${carry ? ' carry' : ''}" x="${xx(starts ? c[1] : a) - 8}" y="20">${esc(D.pretty(c[0]).replace(/(^|\/)([A-G])b/g, '$1$2♭').replace(/(^|\/)([A-G])#/g, '$1$2♯').replace(/m7♭5/, 'ø7').replace(/dim7/, '°7').replace(/^([A-G][♭♯]?)0(7?)/, '$1°$2'))}</text>`;
      });
      svg += JBRhythm.draw(pl, a, b, { x: xx, y: (i) => T0 + (s.notes[i][3] - 1) * SG, fret: (i) => s.notes[i][4], yB, yR: T0 + 5 * SG + 4, left: L, right });
      while (ni < s.notes.length && pl.pos[ni] < b - 1e-6) {
        const n = s.notes[ni], p = pl.pos[ni];
        const room = Math.min(ni ? p - pl.pos[ni - 1] : 9, ni + 1 < pl.pos.length ? pl.pos[ni + 1] - p : 9) * beatW, tight = room < 21;
        if (p >= a - 1e-6) svg += `<text class="sn${n[5] === 2 ? ' sk' : n[5] ? ' oct' : ''}${tight ? ' tight' : ''}${room < 16 ? ' tiny' : ''}" data-i="${ni}" x="${xx(p)}" y="${T0 + (n[3] - 1) * SG + (tight ? 4 : 5)}">${n[4]}</text>`;
        ni++;
      }
      (s.labels || []).forEach(([p, text, cls]) => { if (p >= a - 1e-6 && p < b - 1e-6) svg += `<text class="sl-t ${cls || ''}" x="${xx(p) + (cls === 'deg' ? 9 : -4)}" y="${T0 - 9}">${esc(text)}</text>`; });
      const cStart = s.choruses.length > 1 ? s.choruses.findIndex((q) => q >= a && q < b) : -1;
      h += `<div class="srow" data-a="${a}" data-b="${b}">${cStart >= 0 ? `<span class="srow-c">${s.through || 'Chorus'} ${cStart + 1}</span>` : ''}<svg viewBox="0 0 ${W} ${H}" class="ssvg">${svg}</svg></div>`;
    }
    return h;
  }

  // the line shown in the solo or melody view
  const line = () => (st.view === 'melody' ? melodyLine() : st.view === 'improv' ? st.imp : solo());
  const drawLine = () => (st.view === 'melody' ? drawMelody() : st.view === 'improv' ? drawImprov() : drawSolo());

  function soloNow(b) {
    if (st.view === 'melody') { melNow(b); st.chorusM = b < st.lastB ? (st.chorusM || 1) + 1 : st.chorusM || 1; st.lastB = b; $('#chorusN').textContent = st.chorusM; return; }
    const s = line(); if (!s || !$('#soloTab')) return;
    if (!st.noteEls) { st.noteEls = {}; document.querySelectorAll('#soloTab .sn').forEach((e) => { st.noteEls[e.dataset.i] = e; }); }
    // the last note that has started
    let lo = 0, hi = s.notes.length - 1, k = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (s.notes[m][1] <= b + 0.02) { k = m; lo = m + 1; } else hi = m - 1; }
    if (k !== st.noteK) {
      if (st.noteEls[st.noteK]) st.noteEls[st.noteK].classList.remove('now');
      st.noteK = k;
      if (st.noteEls[k]) st.noteEls[k].classList.add('now');
    }
    const row = [...document.querySelectorAll('#soloTab .srow')].find((r) => b >= +r.dataset.a && b < +r.dataset.b);
    if (row && row !== st.rowNow) {
      if (st.rowNow) st.rowNow.classList.remove('now');
      row.classList.add('now'); st.rowNow = row;
      const m = $('#tnMain'), rr = row.getBoundingClientRect(), mr = m.getBoundingClientRect();
      if (rr.top < mr.top + 10 || rr.bottom > mr.bottom - 10) m.scrollTop += rr.top - mr.top - mr.height * 0.25;
    }
    if (st.view === 'improv') { if (b < st.lastB) st.chorusM++; st.lastB = b; $('#chorusN').textContent = st.chorusM; return; }
    const c = chorusOf(s, b);
    $('#chorusN').textContent = c || '–';
  }

  function playSolo() {
    const s = line(); if (!s) return;
    if (st.view === 'melody') {
      st.melLine = s; st.chorusM = 1; st.lastB = -1e9;
      JBPlayer.play({ notes: s.notes, chords: s.chords }, {
        tempo: st.tempo, loop: true, countIn: st.countIn, style: st.t.style, feel: EVEN.has(st.t.style) ? 'EVEN' : 'SWING', bpb: s.bpb, startB: 0, endB: s.end,
        marks: s.marks, ending: NAT[st.keyPc] + (st.orig.minor ? 'm6' : '6')
      });
      st.playView = 'solo'; st.noteK = -1;
      return;
    }
    st.chorusM = 1; st.lastB = -1e9;
    const bpb = s.bpb, [b0, b1] = soloRange(s);
    const whole = s.form || [b0 * bpb, b1 * bpb];
    const a = st.loop ? st.loop[0] * bpb : whole[0], b = st.loop ? (st.loop[1] + 1) * bpb : whole[1];
    const notes = s.notes.filter((n) => n[1] >= a - 1e-6 && n[1] < b);
    JBPlayer.play({ notes, chords: s.chords }, {
      tempo: tempoNow(), loop: true, countIn: st.countIn, style: st.t.style, feel: s.feel === 'SWING' ? 'SWING' : 'EVEN', bpb, startB: a, endB: b,
      marks: s.marks || s.choruses.map((x) => x / bpb), ending: s.ending || s.chords[s.chords.length - 1][0]
    });
    /* after play(): starting stops the last run, and that clears these */
    st.playView = 'solo'; st.noteK = -1; st.rowNow = null;
  }

  // ---------- improvise: 1 the guide-tone line, 2 licks where the changes let them in ----------
  // the tune's chords in the key you play, as [symbol, beat, beats]
  function tuneChords(t) {
    const out = [], nm = t ? chordNames(t, st.shift) : names();
    (t || st.t).bars.forEach((bar, i) => { let b = i * st.t.beatsPerBar; bar.forEach(([, d], k) => { out.push([nm[i][k], b, d]); b += d; }); });
    return out;
  }
  // the same for any tune and key, from the first bar of the form: what the Create page plays over
  function backing(t, keyPc) {
    const o = tuneKey(t), pc = keyPc == null ? o.pc : keyPc, sh = D.mod(pc - o.pc, 12), nm = chordNames(t, sh), bpb = t.beatsPerBar, [F0, F1] = t.loop || [0, t.bars.length], chords = [];
    for (let i = F0; i < F1; i++) {
      let b = (i - F0) * bpb;
      t.bars[i].forEach(([, d], k) => { chords.push([nm[i][k], b, d]); b += d; });
    }
    return { title: t.title, chords, bpb, L: (F1 - F0) * bpb, keyPc: pc, minor: o.minor, orig: o.pc, style: t.style, feel: EVEN.has(t.style) ? 'EVEN' : 'SWING', tempo: TEMPO[t.style] || 140, marks: t.sections.map((s) => s.bar - F0).filter((b) => b >= 0),
      segs: t.structures.map((g) => ({ id: g.id, keyPc: D.mod(D.rootOf(g.key) + sh, 12), a: g.start - F0 * bpb, z: g.end - F0 * bpb })), ending: NAT[pc] + (o.minor ? 'm6' : '6') };
  }
  // what repeats every chorus, in beats: without a verse, an intro or a tag
  const formOf = () => (st.t.loop || [0, st.t.bars.length]).map((b) => b * st.t.beatsPerBar);
  const tuneEnd = () => st.t.bars.length * st.t.beatsPerBar;
  const devOf = (l) => D.devices(l)[0] || l.grammar.contour + ' line';
  function impData() {
    if (!st.fit || st.fit.key !== st.keyPc) {
      const chords = tuneChords(), bpb = st.t.beatsPerBar;
      const all = JBImprov.placements(licks.licks, chords, bpb, tuneEnd());
      st.fit = { key: st.keyPc, chords, all, mine: all.filter((x) => x.l.own || prog(x.l.id).level > 0), guide: JBImprov.guideLine(chords, bpb) };
    }
    return st.fit;
  }
  // the licks standing in this chorus: the ones you kept, else a fresh choice (stamped licks first)
  function impPicked() {
    const f = impData(), mine = st.mine == null ? f.mine.length > 0 : st.mine, pool = mine ? f.mine : f.all;
    st.useMine = mine;
    if (st.fill) {
      const kept = st.fill.map(([p, id]) => pool.find((x) => x.p === p && x.l.id === id)).filter(Boolean);
      if (kept.length === st.fill.length && (kept.length || !pool.length)) return kept;
    }
    const picked = JBImprov.choose(pool, (l) => 1 + prog(l.id).level * 0.5 + (l.clarity || 0) * 0.5, 1 + Math.floor(Math.random() * 1e9));
    st.fill = picked.map((x) => [x.p, x.l.id]); save();
    return picked;
  }
  function drawImprov() {
    const f = impData(), bpb = st.t.beatsPerBar, two = st.step >= 2, joined = st.step === 3;
    let notes = f.guide.notes, labels = notes.map((n, i) => [n[1], f.guide.deg[i], 'deg']), picked = [];
    if (two) {
      picked = impPicked();
      const w = JBImprov.weave(picked, f.guide.notes, true);
      notes = w.notes;
      labels = picked.map((x, i) => [Math.max(0, x.a), (i + 1) + ' · ' + devOf(x.l), 'lick']).concat(notes.filter((_, i) => w.tag[i] < 0).map((n) => [n[1], f.guide.deg[f.guide.notes.findIndex((g) => g[1] <= n[1] + 1e-6 && g[1] + g[2] > n[1])], 'deg']));
    }
    if (joined) {
      const w = JBImprov.weave(picked, [], false), [F0, F1] = formOf();
      notes = JBPhrase.join(w.notes, w.tag, f.chords, bpb, F0, F1, st.joinSeed);
      labels = labels.filter((x) => x[2] === 'lick');
    }
    st.picked = picked;
    st.imp = { notes, labels, chords: f.chords, bpb, end: tuneEnd(), form: formOf(), choruses: [0], feel: EVEN.has(st.t.style) ? 'EVEN' : 'SWING', marks: st.t.sections.map((s) => s.bar), ending: NAT[st.keyPc] + (st.orig.minor ? 'm6' : '6') };
    const sec = st.secI == null ? null : st.t.sections[st.secI];
    if (sec) st.imp.show = [sec.bar, sec.bar + sec.bars];        // one section: only its bars
    $('#chart').innerHTML = `<div class="chips"><button class="chip ${st.step === 1 ? 'on' : ''}" data-step="1">1 · Guide tones</button><button class="chip ${st.step === 2 ? 'on' : ''}" data-step="2">2 · Licks in place</button><button class="chip ${joined ? 'on' : ''}" data-step="3">3 · Joined line</button>
        ${two ? `<span style="flex: 1"></span><button class="chip small ${st.useMine ? 'on' : ''}" data-mine="1" ${f.mine.length ? '' : 'disabled'}>My licks</button><button class="chip small ${st.useMine ? '' : 'on'}" data-mine="0">Whole shelf</button>` : ''}</div>
      <div class="chips"><span class="label">Section</span><button class="chip small ${sec ? '' : 'on'}" data-sect="all">Whole tune</button>${st.t.sections.map((s, i) => { const fm = form(st.t)[i], on = s === sec; return `<button class="chip small ${on ? 'on' : ''}" data-sect="${i}" aria-label="Section ${esc(fm.label)}, bars ${s.bar + 1} to ${s.bar + s.bars}">${esc(fm.label)}${fm.ending || ''}</button>`; }).join('')}</div>
      <div class="solo-tab" id="soloTab">${tabRows(st.imp, sec && st.loop && st.loop[0] === sec.bar && st.loop[1] === sec.bar + sec.bars - 1 ? null : st.loop)}</div>`;
    st.noteEls = null;
    const barsOf = (x) => { const a = Math.floor(Math.max(0, x.a) / bpb + 1e-6) + 1, b = Math.ceil(x.z / bpb - 0.05); return a >= b ? 'bar ' + a : `bars ${a}–${b}`; };
    const pool = st.useMine ? f.mine : f.all;
    $('#side').innerHTML = (two ? `<div class="label">Licks in this ${sec ? 'section' : 'chorus'}</div>
      ${picked.map((x, i) => (sec && (x.z <= sec.bar * bpb || x.a >= (sec.bar + sec.bars) * bpb) ? '' : `<div class="fill-row">${lickRow(x.l, D.mod(D.rootOf(x.l.key) + x.k, 12), '', `<b>${i + 1}</b> · ${barsOf(x)}`)}${JBImprov.others(pool, picked, i).length ? `<button class="key-btn small" data-swap="${i}" aria-label="Another lick for ${barsOf(x)}">Swap</button>` : ''}</div>`)).join('')
        || `<p class="small" style="margin: 0">${bpb === 4 ? 'None of these licks fits the changes here.' : `The shelf has no licks in ${st.t.time} that fit this tune, so ${joined ? 'the whole line is written by Jazzbug' : 'the guide tones stand alone'}.`}</p>`}
      ${picked.length ? '<button class="key-btn" data-reroll="1">New chorus</button>' : ''}
      ${joined ? '<button class="key-btn" data-rejoin="1">New joints</button>' : ''}
      <div class="side-blk small" style="line-height: 1.55"><div class="label">How it works</div>${joined ? '<span style="color: var(--blue)">Blue numbers</span> are written by Jazzbug: they lead from the last note of one lick into the first note of the next, using the moves on the grammar cards. Play the licks you know and make your own way across the blue.</div>' : `A lick stands only where the tune has the same chords, beat for beat. Guide tones fill the bars between. <b>My licks</b> are the ones you have stamped and the ones you made.</div>`}`
      : `<div class="label">Guide tones</div>
      <p class="small" style="margin: 0; line-height: 1.55">The 3rd or 7th of every chord, moving as little as possible from one chord to the next. Play it as written, then add your own rhythm, then notes in between.</p>`)
      + loopBlk(0, 'tune') + '<div class="side-blk small" style="line-height: 1.55"><div class="label">Demo</div>The guitar track plays the line with the trio. Turn it off to play it yourself.</div>';
    syncTransport();
  }
  function swapLick(i) {
    const f = impData(), list = JBImprov.others(st.useMine ? f.mine : f.all, st.picked, i).concat(st.picked[i]);
    list.sort((x, y) => prog(y.l.id).level - prog(x.l.id).level || (x.l.id < y.l.id ? -1 : 1) || x.p - y.p);
    st.picked[i] = list[(list.indexOf(st.picked[i]) + 1) % list.length];
    st.fill = st.picked.map((x) => [x.p, x.l.id]); save();
  }

  // ---------- jam: a whole performance, from the intro to the last chord ----------
  // the head from your private bundle, when its chords agree with the chart
  function headLine() {
    if (!st.melody || typeof st.melody !== 'object') return null;
    const loop = st.loop; st.loop = null; const m = melodyLine(); st.loop = loop;
    return m && JBImprov.head(m, st.t.book ? tuneChords(st.t.book) : impData().chords, formOf(), st.t.beatsPerBar);
  }
  // the set list: [{what, who, notes, head, piano}], one entry per time through the form
  function setList() {
    const s = st.set, out = [], head = s.head && headLine(), n = (formOf()[1] - formOf()[0]) / st.t.beatsPerBar;
    out.push({ what: 'Head', who: head ? 'band' : 'you', head: true });
    for (let i = 0; i < s.solos; i++) out.push({ what: 'Your solo', who: 'you', n: s.solos > 1 ? i + 1 : 0 });
    if (s.trade) for (let i = 0; i < (n < 16 ? 2 : 1); i++) out.push({ what: 'Trading fours', who: 'both', trade: i * n / 4, n: n < 16 ? i + 1 : 0 });
    if (s.comp) out.push({ what: 'You comp', who: 'comp', piano: false });
    out.push({ what: 'Head out', who: head ? 'band' : 'you', head: true });
    return out;
  }
  // who plays the 4 bars at beat b of a trading chorus: the band starts, you answer
  const bandsFour = (p, b) => (Math.floor((b - formOf()[0]) / (4 * st.t.beatsPerBar) + 1e-6) + p.trade) % 2 === 0;
  function bandSolo(keep) {
    const f = impData(), four = 4 * st.t.beatsPerBar, [F0, F1] = formOf(), group = (b) => Math.floor((b - F0) / four + 1e-6);
    const places = f.all.filter((x) => x.a >= F0 && x.z <= F1 + 0.5 && (!keep || (keep(x.a) && group(x.a) === group(x.z - 0.3))));
    const w = JBImprov.weave(JBImprov.choose(places, (l) => 1 + (l.clarity || 0), 1 + Math.floor(Math.random() * 1e9)), [], false);
    return JBPhrase.join(w.notes, w.tag, f.chords, st.t.beatsPerBar, F0, F1, 1 + Math.floor(Math.random() * 1e6)).filter((n) => n[1] >= F0 && n[1] < F1 && (!keep || keep(n[1])));
  }
  function drawJam() {
    if (st.melody === undefined) loadMelody().then(() => { if (st && st.view === 'jam' && !JBPlayer.playing) drawJam(); });
    drawChart();
    $('#chart').insertAdjacentHTML('afterbegin', '<div class="jam-now" id="jamNow" aria-live="polite"></div>');
    const s = st.set, canHead = !!headLine();
    const row = (label, body) => `<div class="jam-opt"><span>${label}</span><span class="row" style="gap: 6px">${body}</span></div>`;
    const yn = (k, on, a, b, dis) => `<button class="chip small ${on ? 'on' : ''}" data-set="${k}" data-to="1" ${dis ? 'disabled' : ''}>${a}</button><button class="chip small ${on ? '' : 'on'}" data-set="${k}" data-to="0">${b}</button>`;
    $('#side').innerHTML = `<div class="label">Set list</div><ol class="set-list" id="setList"></ol>
      <div class="side-blk"><div class="label">Change the set</div>
      ${row('Your solo choruses', `<button class="key-btn small" data-solos="-1" aria-label="One chorus less">−</button><b class="jam-n">${s.solos}</b><button class="key-btn small" data-solos="1" aria-label="One chorus more">+</button>`)}
      ${row('Trading fours', yn('trade', s.trade, 'On', 'Off'))}
      ${row('Band solos, you comp', yn('comp', s.comp, 'On', 'Off'))}
      ${row('Head', yn('head', s.head && canHead, 'Band', 'You', !canHead))}</div>
      <div class="side-blk"><a class="key-btn small" href="#/create/over/${encodeURIComponent(st.t.id)}" style="justify-content: center">Record yourself on this tune</a></div>`;
    st.jam = null; jamStage();
    syncTransport();
  }
  // a whole performance of any tune in its own key, for the music on the home page: head, solos, head out
  async function performance(t) {
    const data = await load(), p = await loadPrivate(), x = p && p.melodies[t.id], orig = tuneKey(t), was = st;
    // the jam helpers below work on the open tune, so this tune stands in for it while they run (nothing here waits)
    st = { t, data, orig, keyPc: orig.pc, shift: 0, segs: barSegs(t), loop: null, melody: x && x.items ? { ...x } : null, view: 'jam' };
    try {
      const bpb = t.beatsPerBar, tempo = TEMPO[t.style] || 140, [F0, F1] = formOf(), one = (F1 - F0) * 60 / tempo, n = Math.max(2, Math.min(8, Math.round(200 / one)));
      let head = null; try { head = headLine(); } catch (e) { head = null; }
      const solo = () => ({ notes: bandSolo(), head: false }), passes = [head ? { notes: head, head: true } : solo()];
      while (passes.length < n - (n > 2 ? 1 : 0)) passes.push(solo());
      if (n > 2) passes.push(head ? { notes: head, head: true } : solo());
      return { v: { notes: [], chords: impData().chords }, opts: { tempo, intro: true, feel: EVEN.has(t.style) ? 'EVEN' : 'SWING', style: t.style, bpb, startB: F0, endB: F1,
        marks: t.sections.map((s) => s.bar), ending: NAT[orig.pc] + (orig.minor ? 'm6' : '6'), passes } };
    } finally { st = was; }
  }
  function jamStage(pass, b, intro) {
    const L = st.jam || setList(), el = $('#jamNow'), on = pass != null && L[pass];
    if (!el) return;
    const sig = [pass, intro, on && on.trade != null ? bandsFour(on, b) : ''].join();
    if (sig !== st.jamSig || !el.innerHTML) {
      st.jamSig = sig;
      const you = on && (on.trade != null ? !bandsFour(on, b) : on.who !== 'band');
      const text = intro ? ['Intro', 'The band plays four bars, then the head'] : !on ? ['Ready', 'Press play: count-in, intro, and the whole set']
        : on.trade != null ? (you ? ['Your four', 'Answer the band'] : ['Band’s four', 'Listen, you are next'])
          : { Head: ['Head', you ? 'You play the melody' : 'The band plays the melody'], 'Your solo': ['Your solo' + (on.n ? ' · ' + on.n + ' of ' + st.set.solos : ''), 'The trio is behind you'], 'You comp': ['You comp', 'The band solos and the piano lays out'], 'Head out': ['Head out', you ? 'You play the melody, then the ending' : 'The band plays the melody, then the ending'] }[on.what];
      el.className = 'jam-now' + (you && !intro ? ' you' : '');
      el.innerHTML = `<b>${esc(text[0])}</b><span>${esc(text[1])}</span>`;
      $('#setList').innerHTML = L.map((x, i) => `<li class="${i === pass && !intro ? 'on' : ''} ${on && i < pass ? 'done' : ''}">${esc(x.what)}${x.n ? ' ' + x.n : ''}</li>`).join('');
    }
  }
  function playJam() {
    const t = st.t, bpb = t.beatsPerBar;
    const L = setList(), head = st.set.head && headLine();
    L.forEach((p) => { p.notes = p.head ? head || [] : p.trade != null ? bandSolo((b) => bandsFour(p, b)) : p.who === 'comp' ? bandSolo() : []; });
    st.chorus = 1; st.bar = -1; st.intro = false;
    JBPlayer.play({ notes: [], chords: impData().chords }, {
      tempo: st.tempo, countIn: true, intro: true, feel: EVEN.has(t.style) ? 'EVEN' : 'SWING', style: t.style, bpb, startB: formOf()[0], endB: formOf()[1],
      marks: t.sections.map((s) => s.bar), ending: NAT[st.keyPc] + (st.orig.minor ? 'm6' : '6'), passes: L.map((p) => ({ notes: p.notes, head: p.head, piano: p.piano }))
    });
    st.playView = 'jam'; st.jam = L; st.jamSig = null; jamStage();
  }

  function drawChart() {
    if (st.ed) { drawEditChart(); return; }
    const t = st.t, c = st.cov;
    let h = '';
    t.sections.forEach((s, si) => {
      const f = form(t)[si];
      h += `<div class="sec"><button class="sec-l ${f.small ? 'small-l' : ''}" data-sec="${si}" ${st.view === 'chart' ? '' : 'disabled'} aria-label="Section ${esc(f.label)}, bars ${s.bar + 1} to ${s.bar + s.bars}">${esc(f.label)}${f.ending ? `<sup>${f.ending}.</sup>` : ''}</button><div class="bars">`;
      for (let i = s.bar; i < s.bar + s.bars; i++) {
        const g = st.segs[i], seg = t.structures[g];
        const startsSeg = g >= 0 && Math.floor(seg.start / t.beatsPerBar + 1e-6) === i;
        const chords = t.bars[i].map((x, k) => `<span>${esc(chordText(i, k))}</span>`).join('');
        h += `<button class="tb ${i * t.beatsPerBar < formOf()[0] || i * t.beatsPerBar >= formOf()[1] ? 'once' : ''} ${(st.sect == null ? g === st.sel && g >= 0 : i >= t.sections[st.sect].bar && i < t.sections[st.sect].bar + t.sections[st.sect].bars) ? 'sel' : ''} ${i === st.bar ? 'now' : ''}" data-i="${i}" data-seg="${g}" ${g >= 0 ? `style="--c:${st.famColor(seg.id)}"` : ''} aria-label="Bar ${i + 1}: ${esc(t.bars[i].map((x, k) => chordText(i, k)).join(' '))}${g >= 0 ? ', ' + esc(D.STRUCTURES[seg.id]) : ''}">
          <span class="tb-n">${i + 1}</span>
          <span class="tb-ch ${t.bars[i].length > 2 ? 'many' : ''}">${chords}</span>
          <span class="tb-tag">${startsSeg ? esc(D.STRUCTURES[seg.id]) : ''}</span>
          ${g >= 0 ? `<span class="tb-band ${CLS[c.st[g]]}"></span>` : ''}
        </button>`;
      }
      h += `</div></div>`;
    });
    $('#chart').innerHTML = h + (st.view === 'chart' ? '<p class="pk-hint small dim" id="pkHint"></p>' : ''); markPick();
  }

  // ---------- edit mode: your own chords, and a structure from the 14 for any run of chords ----------
  // st.ed = {e: the edit (see structures.js), ev, segs, undo, sel: [first, last chord], whole, chord: {bar, beat, base}, note}
  const QUAL = [['Maj', ['maj7', '6', 'maj7#11', '']], ['Min', ['m7', 'm6', 'm9', 'm11', 'm', 'm(maj7)']], ['Dom', ['7', '9', '13', '7sus', '7b9', '7#9', '7#11', '7b13', '7alt']], ['Dim', ['m7b5', '07']]];
  const qText = (q) => (q === '' ? 'triad' : q === 'm' ? 'm' : D.pretty(q).replace(/^m7♭5/, 'ø7').replace(/^0/, '°'));
  const split = (sym) => { const m = /^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/.exec(sym); return { r: D.rootOf(m[1]), q: m[2], b: m[3] ? D.rootOf(m[3]) : null }; };
  const book = () => st.t.book || st.t;
  function startEdit() {
    if (JBPlayer.playing) JBPlayer.stop();
    st.pick = null; st.sect = null;
    st.ed = { e: JSON.parse(JSON.stringify(st.t.edit || S.blank())), undo: [], sel: null, whole: false, chord: null, note: '' };
    $('#tune').classList.add('editing'); $('#tnMain').scrollTop = 0;
    refreshEdit(); drawAll();
  }
  function endEdit(quiet) {
    if (JBPlayer.playing) JBPlayer.stop();
    $('#tune').classList.remove('editing'); $('#side').style.maxHeight = '';
    st.ed = null; st.held = false; st.sel = st.cov.st.findIndex((v) => v < 2); if (st.sel < 0) st.sel = 0;
    if (!quiet) drawAll();
  }
  function refreshEdit() { const t = book(), r = S.build(S.barsOf(t, st.ed.e), t.beatsPerBar, st.ed.e); st.ed.ev = r.ev; st.ed.segs = r.segs; }
  // the edit goes into the tune everywhere in the app, and into the storage
  function useEdit() {
    const o = book(), i = st.data.tunes.indexOf(st.t), t = S.apply(o, JSON.parse(JSON.stringify(st.ed.e)));
    st.data.tunes[i] = t; st.t = t; st.segs = barSegs(t); st.fit = null; st.fill = null; st.sel = -1;
    (t === o ? JBStore.del('settings', 'chart:' + o.id) : JBStore.put('settings', 'chart:' + o.id, t.edit)).catch(() => { st.ed.note = 'Could not save on this device.'; drawEditSide(); });
    save(); refreshEdit(); const top = $('#tnMain').scrollTop; drawAll(); $('#tnMain').scrollTop = top;
  }
  const nameIn = (x) => `${D.STRUCTURES[x.id]} · ${keyName(D.mod(D.rootOf(x.key) + st.shift, 12), x.id === 'ii-V-i', around())}`;
  function change(fn, keepUndo) {
    if (JBPlayer.playing) JBPlayer.stop();
    const ed = st.ed; if (!keepUndo) ed.undo.push(JSON.stringify(ed.e));
    fn(ed.e);
    const lost = S.tidy(book(), ed.e);
    ed.note = lost.map((p) => `Your ${D.STRUCTURES[p.id]} at bar ${Math.floor(p.from / st.t.beatsPerBar + 1e-6) + 1} no longer fits these chords, so Jazzbug chose again.`).join(' ');
    useEdit();
  }
  // mark: how you want its root written ('#8': with a sharp, in the key with pitch class 8)
  function writeChord(sym, mark) {
    const c = st.ed.chord, first = !c.base; if (first) c.base = JSON.stringify(st.ed.e);
    if (first) st.ed.undo.push(c.base);
    // always from where this chord started: root, then kind, is one change, and a structure is not lost half way
    change((e) => { const b = JSON.parse(c.base); Object.assign(e, b); S.setChord(book(), e, c.bar, c.beat, sym, mark); }, true);
  }
  const startsOf = (i) => { let p = 0; return st.t.bars[i].map(([s, d, mark], k) => { const x = { beat: p, sym: s, d, k, mark }; p += d; return x; }); };
  const beatAt = (el, x) => { const r = el.getBoundingClientRect(), bpb = st.t.beatsPerBar; return +el.dataset.i * bpb + Math.max(0, Math.min(0.999, (x - r.left) / r.width)) * bpb; };
  const hasBlues = () => st.ed.segs.some((s) => s.id === 'blues');
  // the structure you see at a beat (a blues covers all but your own)
  const segAt = (b) => { const on = st.ed.segs.filter((s) => s.start <= b + 1e-6 && b + 1e-6 < s.end); return on.find((s) => s.mine && s.id !== 'blues') || on[0]; };
  const barsOfSel = () => { const { ev, sel } = st.ed, a = ev[sel[0]], z = ev[sel[1]], bpb = st.t.beatsPerBar; return [Math.floor(a.start / bpb + 1e-6), Math.ceil((z.start + z.beats) / bpb - 1e-6) - 1]; };

  function drawEditChart() {
    const t = st.t, bpb = t.beatsPerBar, bookBars = book().bars;
    let h = '';
    t.sections.forEach((s, si) => {
      const f = form(t)[si];
      h += `<div class="sec"><div class="sec-l ${f.small ? 'small-l' : ''}">${esc(f.label)}${f.ending ? `<sup>${f.ending}.</sup>` : ''}</div><div class="bars">`;
      for (let i = s.bar; i < s.bar + s.bars; i++) {
        const cells = startsOf(i), a = i * bpb, pieces = [];
        for (let b = 0; b < bpb; b += 0.5) { const g = segAt(a + b), p = pieces[pieces.length - 1]; if (p && p.g === g) p.z = b + 0.5; else pieces.push({ g, a: b, z: b + 0.5 }); }
        h += `<div class="tb eb ${i === st.bar ? 'now' : ''}" data-i="${i}"><span class="tb-n">${i + 1}</span><div class="ecs">${cells.map((c) => {
          const text = chordText(i, c.k), cut = /^([A-G][♭♯]?)(.+)$/.exec(text);
          return `<button class="ec ${c.d / bpb < 0.3 ? 'thin' : ''} ${JSON.stringify(bookBars[i]) !== JSON.stringify(t.bars[i]) ? 'new' : ''}" style="flex: ${c.d} 1 0" data-bar="${i}" data-beat="${c.beat}" aria-label="Bar ${i + 1}, beat ${Math.floor(c.beat) + 1}: ${esc(text)}">${cut && !st.numerals ? `<b>${cut[1]}</b><span>${esc(cut[2])}</span>` : `<b>${esc(text)}</b>`}</button>`;
        }).join('')}</div><button class="es" data-strip="${i}" aria-label="Structure in bar ${i + 1}: ${pieces.map((p) => (p.g ? esc(D.STRUCTURES[p.g.id]) : 'none')).join(', ')}">${pieces.map((p) => (p.g ? `<span class="ep" style="left:${p.a / bpb * 100}%;width:${(p.z - p.a) / bpb * 100}%;--c:${st.famColor(p.g.id)}">${Math.abs(p.g.start - a - p.a) < 1e-6 || (p.g.id !== 'blues' && p.a > 0) ? `<i>${esc(D.STRUCTURES[p.g.id])}</i>` : ''}<span class="tb-band ${CLS[st.cov.st[t.structures.findIndex((x) => x.id === p.g.id && x.start === p.g.start)]] || 'n'}"></span></span>` : '')).join('')}</button></div>`;
      }
      h += '</div></div>';
    });
    $('#chart').innerHTML = h; markEdit();
  }
  function markEdit() {
    const c = $('#chart'), { sel, ev, chord } = st.ed, bpb = st.t.beatsPerBar; if (!c) return;
    const a = sel ? ev[sel[0]].start : 0, z = sel ? ev[sel[1]].start + ev[sel[1]].beats : 0; let first = null, last = null;
    c.querySelectorAll('.ec').forEach((x) => {
      const b = +x.dataset.bar * bpb + +x.dataset.beat, on = !!sel && b >= a - 1e-6 && b < z - 1e-6; if (on) { first = first || x; last = x; }
      x.classList.toggle('es-on', on); x.classList.toggle('cur', !!chord && chord.bar === +x.dataset.bar && Math.abs(chord.beat - x.dataset.beat) < 1e-6);
    });
    if (!first) { c.querySelectorAll('.pk-h').forEach((x) => x.remove()); return; }
    const o = c.getBoundingClientRect(); handle(c, o, 'a', first); handle(c, o, 'z', last);
  }
  function drawEditSide() {
    const ed = st.ed, side = $('#side'); if (!ed || !side) return;
    side.style.maxHeight = $('#tnMain').clientHeight - 6 + 'px';
    const foot = `${ed.note ? `<p class="ed-note" role="status">${esc(ed.note)}</p>` : ''}<div class="side-blk row" style="gap: 8px"><button class="key-btn small" data-ed="undo" ${ed.undo.length ? '' : 'disabled'}>↶ Undo</button><button class="key-btn small" data-ed="restore" ${S.empty(ed.e) ? 'disabled' : ''}>Restore original</button></div>`;
    if (ed.chord) { side.innerHTML = chordPanel() + foot; return; }
    if (ed.sel) { side.innerHTML = fitPanel() + foot; return; }
    side.innerHTML = `<div class="label">Edit chords</div>
      <p class="small" style="margin: 0; line-height: 1.6"><b>Change a chord:</b> tap it.</p>
      <p class="small" style="margin: 0; line-height: 1.6"><b>Change a structure:</b> tap its band, or hold a chord and drag over the chords you want. The structures that fit them appear here.</p>
      <p class="small dim" style="margin: 0; line-height: 1.6">Saved as you go, as your own version of this tune. The Melody page keeps the original chords.</p>${foot}`;
  }
  const other = (r) => { const pc = D.rootOf(r); return D.spell(pc, /♯/.test(r) ? 0 : 7); };
  function chordPanel() {
    const c = st.ed.chord, bpb = st.t.beatsPerBar, cells = startsOf(c.bar), cur = cells.find((x) => Math.abs(x.beat - c.beat) < 1e-6), show = (y) => signs(names()[c.bar][y.k]);
    const beats = bpb === 5 ? [0, 2.5] : Array.from({ length: bpb }, (_, i) => i), x = cur && split(cur.sym), rootName = cur && /^[A-G][♭♯]?/.exec(names()[c.bar][cur.k])[0], black = rootName && rootName.length > 1;
    // the chosen root as it is written in the chart, the others as they would come out here
    const q0 = x ? x.q : '7', spell = (pc) => (x && x.r === pc ? rootName : D.moveChord(NAT[pc], st.shift, D.sharps([[D.moveChord(NAT[pc] + q0, st.shift, false), around()]])[0]));
    const order = Array.from({ length: 12 }, (_, i) => D.mod(i - st.shift, 12));
    return `<div class="label">Bar ${c.bar + 1}</div>
      <div class="ed-beats" role="group" aria-label="Beat">${beats.map((b, i) => { const at = cells.find((y) => Math.abs(y.beat - b) < 1e-6); return `<button class="ed-beat ${Math.abs(b - c.beat) < 1e-6 ? 'on' : ''}" data-edbeat="${b}" aria-label="Beat ${Math.floor(b) + 1}${at ? ': ' + esc(show(at)) : ', empty'}"><small>${bpb === 5 ? ['1', '3½'][i] : b + 1}</small><b>${at ? esc(show(at)) : '+'}</b></button>`; }).join('')}</div>
      <div class="ed-roots" role="group" aria-label="Root">${order.map((pc) => `<button class="ed-k ${x && x.r === pc ? 'on' : ''}" data-edroot="${pc}">${spell(pc)}${black && x.r === pc ? '<i aria-hidden="true">⇄</i>' : ''}</button>`).join('')}</div>${black ? `<p class="small dim ed-hint">Tap ${rootName} again to write it as ${other(rootName)}.</p>` : ''}
      ${QUAL.map(([n, l], gi) => { const extra = x && !QUAL.some((g) => g[1].includes(x.q)) && ['maj', 'min', 'dom', 'hd'].indexOf({ sus: 'dom', dim: 'hd' }[D.quality(cur.sym)] || D.quality(cur.sym)) === gi ? [x.q] : []; return `<div class="ed-q"><span class="label">${n}</span><div>${l.concat(extra).map((q) => `<button class="ed-k ${x && x.q === q ? 'on' : ''}" data-edq="${esc(q)}">${esc(qText(q))}</button>`).join('')}</div></div>`; }).join('')}
      <div class="row" style="gap: 8px; justify-content: space-between"><label class="label ed-bass">Bass <select id="edBass" ${x ? '' : 'disabled'}><option value="">root</option>${order.map((pc) => `<option value="${pc}" ${x && x.b === pc ? 'selected' : ''}>${x && x.b === pc ? names()[c.bar][cur.k].split('/').pop() : x ? D.tone(rootName, pc - x.r) : spell(pc)}</option>`).join('')}</select></label>
      <button class="key-btn small" data-ed="nochord" ${cur && cells.length > 1 ? '' : 'disabled'}>Remove chord</button></div>`;
  }
  function fitPanel() {
    const ed = st.ed, { ev, segs, sel: [i, j] } = ed, bars = st.t.bars.length, bpb = st.t.beatsPerBar, [a, b] = barsOfSel(), chordsOf = (x, y) => ev.slice(x, y + 1).map((e) => { const i = Math.floor(e.start / bpb + 1e-6), c = startsOf(i).find((q) => Math.abs(q.beat - (e.start - i * bpb)) < 1e-6); return chordText(i, c.k); }).map(esc).join(' · ');
    const cur = curSeg(), list = S.fits(ev, i, j, bars, bpb), free = !ed.e.picks.concat(ed.e.gaps).some((p) => p.id === 'blues' || p.kind === 'blues' ? i === 0 && j === ev.length - 1 : S.at(ev, p.from) <= j && S.at(ev, p.last) >= i);
    const c = JSON.parse(JSON.stringify(ed.e)); S.auto(c, ev, i, j);
    const own = S.build(st.t.bars, bpb, c).segs, there = own.filter((s) => s.i <= j && s.j >= i), blues = there.find((s) => s.id === 'blues'), says = [...new Set((blues ? [blues] : there).map(nameIn))];
    const row = (attr, on, color, title, sub) => `<button class="fit ${on ? 'on' : ''}" ${attr} aria-pressed="${on}"><span class="sw" style="background:${color}"></span><span><b>${title}</b><small>${sub}</small></span>${on ? '<i>✓</i>' : ''}</button>`;
    const nearby = list.length ? [] : S.near(ev, i, j, bars, bpb);
    return `<div class="label">Selected · ${a === b ? 'bar ' + (a + 1) : `bars ${a + 1}–${b + 1}`}</div>
      <div class="side-ch" style="margin: 0">${j - i > 7 ? `${j - i + 1} chords` : chordsOf(i, j)}</div>
      <div class="label">Structures that fit</div>
      ${row('data-ed="auto"', free, 'transparent', 'Auto', 'Jazzbug’s choice: ' + (says.length > 3 ? says.slice(0, 3).map(esc).join(', ') + ' …' : says.map(esc).join(', ') || 'none'))}
      ${list.map((f) => row(`data-bind="${f.id}"`, !!cur && cur.id === f.id && !!cur.mine, st.famColor(f.id), esc(D.STRUCTURES[f.id]), `${keyName(D.mod(D.rootOf(f.key) + st.shift, 12), f.id === 'ii-V-i', around())} · ${esc(f.variant)} · ${(byStruct[f.id] || []).length} licks`)).join('')}
      ${list.length ? '' : `<p class="small" style="margin: 0">No matching structure for exactly these chords.${nearby.length ? ' Close by:' : ''}</p>${nearby.map(([x, y]) => `<button class="road" data-near="${x},${y}"><b>${chordsOf(x, y)}</b><span>${esc(D.STRUCTURES[S.fits(ev, x, y, bars, bpb)[0].id])}</span></button>`).join('')}`}
      ${cur ? `<button class="key-btn small" data-ed="remove" style="justify-content: center">Remove ${esc(D.STRUCTURES[cur.id])}</button>` : ''}`;
  }
  // the visible structure that is exactly the chords in the frame
  function curSeg() { const { segs, sel } = st.ed, bl = hasBlues(); return segs.find((s) => s.i === sel[0] && s.j === sel[1] && (!bl || s.mine || s.id === 'blues')); }
  // true when the click was for the edit mode
  function editClick(e) {
    const ed = st.ed, t = e.target.closest('button'), sym = () => { const c = startsOf(ed.chord.bar), here = c.find((x) => Math.abs(x.beat - ed.chord.beat) < 1e-6); return here || c.filter((x) => x.beat < ed.chord.beat).pop(); };
    const NATS = (x) => NAT[x.r] + x.q + (x.b != null && x.b !== x.r ? '/' + NAT[x.b] : '');
    if (!t) { if (e.target.closest('#chart') && !e.target.closest('.pk-h')) { ed.sel = null; ed.chord = null; markEdit(); drawEditSide(); return true; } return false; }
    const d = t.dataset;
    if (t.classList.contains('ec')) { ed.sel = null; ed.note = ''; ed.chord = { bar: +d.bar, beat: +d.beat }; markEdit(); drawEditSide(); return true; }
    if (d.strip) {
      const b = e.detail ? beatAt(t.closest('.tb'), e.clientX) : +d.strip * st.t.beatsPerBar, s = segAt(b), k = S.at(ed.ev, b); if (!s && k < 0) return true;
      ed.chord = null; ed.note = ''; ed.sel = s ? [s.i, s.j] : [k, k]; ed.whole = !!s && s.id === 'blues'; markEdit(); drawEditSide(); return true;
    }
    if (d.edbeat) { ed.chord = { bar: ed.chord.bar, beat: +d.edbeat }; markEdit(); drawEditSide(); return true; }
    if (d.edroot) {
      const h = sym(), x = split(h.sym), here = Math.abs(h.beat - ed.chord.beat) < 1e-6, r = /^[A-G][♭♯]?/.exec(names()[ed.chord.bar][h.k])[0];
      // the chosen root again: the other name for it
      if (here && x.r === +d.edroot) { if (r.length > 1) { const want = /♯/.test(r) ? 'b' : '#', bars = st.t.bars.map((y, i) => (i === ed.chord.bar ? y.map((z, k) => (k === h.k ? z.slice(0, 2) : z)) : y)), own = chordNames(Object.assign({}, st.t, { bars }), st.shift)[ed.chord.bar][h.k]; writeChord(h.sym, /♯/.test(own.slice(0, 2)) === (want === '#') ? null : want + st.keyPc); } return true; }
      if (x.b === x.r) x.b = null; x.r = +d.edroot; writeChord(NATS(x)); return true;
    }
    if (d.edq != null) { const h = sym(), x = split(h.sym), here = Math.abs(h.beat - ed.chord.beat) < 1e-6; x.q = d.edq; writeChord(NATS(x), here ? h.mark : null); return true; }
    if (d.bind) { const [i, j] = ed.sel; change((x) => S.bind(x, ed.ev, i, j, d.bind)); return true; }
    if (d.near) { ed.sel = d.near.split(',').map(Number); ed.whole = false; markEdit(); drawEditSide(); return true; }
    if (d.ed === 'nochord') { writeChord(null); ed.chord = { bar: ed.chord.bar, beat: 0 }; markEdit(); drawEditSide(); return true; }
    if (d.ed === 'auto') { const [i, j] = ed.sel; change((x) => S.auto(x, ed.ev, i, j)); return true; }
    if (d.ed === 'remove') { const s = curSeg(); change((x) => { if (s.mine && s.id !== 'blues' && hasBlues()) S.auto(x, ed.ev, s.i, s.j); else S.remove(x, ed.ev, s); }); return true; }
    if (d.ed === 'undo' || d.ed === 'restore') {
      if (JBPlayer.playing) JBPlayer.stop();
      if (d.ed === 'restore') { ed.undo.push(JSON.stringify(ed.e)); ed.e = S.blank(); ed.note = 'The original chords are back. Undo brings your version back.'; } else { ed.e = JSON.parse(ed.undo.pop()); ed.note = ''; }
      ed.sel = null; if (ed.chord) ed.chord = { bar: ed.chord.bar, beat: 0 }; useEdit(); return true;
    }
    return false;
  }

  // ---------- hold a bar to pick the bars that loop: drag on, or pull the handles ----------
  // (in edit mode the frame holds chords, not bars, and play loops the bars they are in)
  const picked = () => (st.view !== 'chart' ? null : st.ed ? (st.ed.sel && !st.ed.whole ? barsOfSel() : null) : st.pick);
  function markPick() {
    if (st.ed) { markEdit(); return; }
    const c = $('#chart'), p = picked(); if (!c) return;
    c.querySelectorAll('.tb').forEach((b) => { const i = +b.dataset.i; b.classList.toggle('pk', !!p && i >= p[0] && i <= p[1]); b.classList.toggle('pk-a', !!p && i === p[0]); b.classList.toggle('pk-z', !!p && i === p[1]); });
    const hint = $('#pkHint'); if (hint) hint.textContent = p ? `Play loops ${p[0] === p[1] ? 'bar ' + (p[0] + 1) : `bars ${p[0] + 1}–${p[1] + 1}`}. Tap outside the frame for the whole tune.` : 'Hold a bar to pick the bars you want to loop.';
    if (!p) { c.querySelectorAll('.pk-h').forEach((x) => x.remove()); return; }
    const o = c.getBoundingClientRect();
    [['a', p[0]], ['z', p[1]]].forEach(([k, i]) => handle(c, o, k, c.querySelector(`.tb[data-i="${i}"]`)));
  }
  function handle(c, o, k, b) {
      if (!b) return;
      const r = b.getBoundingClientRect(), h = c.querySelector(`.pk-h[data-h="${k}"]`) || c.appendChild(document.createElement('span'));   // moved, never remade: a finger may be on it
      h.className = 'pk-h'; h.dataset.h = k; h.style.left = (k === 'a' ? r.left : r.right) - o.left + 'px'; h.style.top = (r.top + r.bottom) / 2 - o.top + 'px';
  }
  function wirePick(root) {
    let hold = 0, x0 = 0, y0 = 0, anchor = -1, before = null;
    const barAt = (x, y) => { const e = document.elementsFromPoint(x, y).find((k) => k.classList.contains('tb')); return !e ? -1 : st.ed ? S.at(st.ed.ev, beatAt(e, x)) : +e.dataset.i; };
    const now = () => (st.ed ? st.ed.sel : st.pick), set = (p) => { if (st.ed) { st.ed.sel = p; st.ed.chord = null; st.ed.whole = false; } else st.pick = p; markPick(); };
    const drop = () => { clearTimeout(hold); hold = 0; };
    const begin = (i) => { anchor = i; before = now() ? now().join() : ''; };
    root.addEventListener('pointerdown', (e) => {
      if (!st || !e.isPrimary || e.button) return; st.held = false; drop(); anchor = -1;
      if (st.view !== 'chart') return;
      const h = e.target.closest('.pk-h'), tb = e.target.closest('.tb');
      if (h && now()) { begin(h.dataset.h === 'a' ? now()[1] : now()[0]); st.held = true; e.preventDefault(); return; }
      if (!tb) return;
      x0 = e.clientX; y0 = e.clientY; const i = barAt(x0, y0); if (i < 0) return;
      hold = setTimeout(() => { hold = 0; if (!st) return; begin(i); st.held = true; set([i, i]); }, 450);
    });
    // (on window: the finger may leave the chart while it drags)
    const move = (e) => {
      if (!st) return;
      if (hold && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) drop();
      if (anchor < 0) return;
      const i = barAt(e.clientX, e.clientY); if (i < 0) return;
      const p = [Math.min(anchor, i), Math.max(anchor, i)]; const q = now(); if (!q || p[0] !== q[0] || p[1] !== q[1]) set(p);
    };
    const up = () => {
      drop(); if (!st || anchor < 0) return; anchor = -1;
      if (st.ed) drawEditSide();
      if (JBPlayer.active && (now() ? now().join() : '') !== before) play(true);
    };
    const lost = () => up(), size = () => { if (st && now()) markPick(); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', lost); window.addEventListener('resize', size);
    // once a bar is held, the finger draws the frame and does not scroll the page
    root.addEventListener('touchmove', (e) => { if (anchor >= 0 && e.cancelable) e.preventDefault(); }, { passive: false });
    root.addEventListener('contextmenu', (e) => { if (e.target.closest('#chart .tb, .pk-h')) e.preventDefault(); });
    st.unwire = () => { drop(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', lost); window.removeEventListener('resize', size); };
  }
  function clearPick() { st.pick = null; markPick(); if (JBPlayer.active) play(true); }

  function lickRow(l, pc, note, lead) {
    const p = prog(l.id), fam = D.FAMILIES[l.family];
    const dev = l.name || D.devices(l)[0] || l.grammar.contour + ' line';
    return `<a class="sl" href="#/lick/${encodeURIComponent(l.id)}@${pc}" data-lick="1">
      <span class="mini-tape" aria-hidden="true"><span style="border-bottom-color:${fam.color}"></span></span>
      <span class="sl-t"><b>${esc(dev.charAt(0).toUpperCase() + dev.slice(1))}</b><span>${lead ? lead + ' · ' : ''}${esc(l.performer)} · ${esc(l.tune)}${note ? ' · ' + note : ''}</span></span>
      ${p.level ? `<span class="sl-st">${STAMPS[p.level - 1]}</span>` : ''}
    </a>`;
  }

  // a whole section: the road it takes, and the tunes that take the same one
  function drawSection() {
    const t = st.t, s = t.sections[st.sect], f = form(t)[st.sect], bpb = t.beatsPerBar, a = s.bar, z = s.bar + s.bars;
    const segs = t.structures.map((g, i) => [g, i]).filter(([g]) => g.end > a * bpb + 1e-6 && g.start < z * bpb - 1e-6);
    const twin = t.sections.map((x, i) => [x, i]).filter(([, i]) => i !== st.sect && form(t)[i].label === f.label).map(([x]) => `${x.bar + 1}–${x.bar + x.bars}`);
    const whole = s.bars > 4 ? JBImprov.elsewhere(st.data.tunes, t, a, s.bars, 0.85).slice(0, 5) : [], had = new Set(whole.map((m) => m.t)), parts = [];
    for (let i = a; i + 4 <= z; i += 4) { if (parts.some(([k]) => JBImprov.alike(t, k, t, i, 4) > 0.99)) continue; const m = JBImprov.elsewhere(st.data.tunes, t, i, 4, 0.95).filter((x) => !had.has(x.t)).slice(0, 4); if (m.length) parts.push([i, m]); }
    const span = (x, y) => (x === y ? 'bar ' + x : `bars ${x}–${y}`);
    const link = (m) => `<a class="road" href="#/tune/${encodeURIComponent(m.t.id)}"><b>${esc(m.t.title)}</b><span>bars ${m.bar + 1}–${m.bar + m.n} · from ${esc(D.transposeChord(m.t.bars[m.bar][0][0], 0, D.rootOf(m.t.bars[m.bar][0][0])))}${m.hit > 0.99 ? '' : ' · nearly the same'}</span></a>`;
    $('#side').innerHTML = `<div class="label">Section</div>
      <div><div class="side-h">${esc(f.label)}${f.ending ? ', ending ' + f.ending : ''}</div><div class="dim small">Bars ${a + 1}–${z}${twin.length ? ' · comes back in bars ' + twin.join(', ') : ''}</div></div>
      <button class="key-btn" data-practise="${st.sect}" style="justify-content: center">Improvise on this section</button>
      <div class="side-blk"><div class="label">The road</div>${segs.map(([g, i]) => `<button class="road" data-goseg="${i}"><b><span class="sw" style="background:${st.famColor(g.id)}"></span> ${esc(D.STRUCTURES[g.id])}</b><span>${span(Math.floor(g.start / bpb + 1e-6) + 1, Math.ceil(g.end / bpb - 1e-6))} · to ${keyName(D.mod(D.rootOf(g.key) + st.shift, 12), g.id === 'ii-V-i', around())}</span></button>`).join('') || '<p class="small dim" style="margin: 0">No tagged structure here.</p>'}</div>
      ${whole.length ? `<div class="side-blk"><div class="label">Same section in other tunes</div>${whole.map(link).join('')}</div>` : ''}
      ${parts.map(([i, m]) => `<div class="side-blk"><div class="label">Bars ${i + 1}–${i + 4} also in</div>${m.map(link).join('')}</div>`).join('')}
      ${whole.length || parts.length ? '' : '<p class="small dim" style="margin: 0">No other tune in the book takes this road.</p>'}`;
  }
  function drawSide() {
    if (st.ed) { drawEditSide(); return; }
    if (st.sect != null) { drawSection(); return; }
    const t = st.t, side = $('#side');
    const seg = t.structures[st.sel];
    const fromTune = licks.licks.filter((l) => norm(l.tune) === norm(t.title));
    const masters = [...new Set(t.wjdSolos || [])].map(playerName);
    const mastersHtml = `<div class="side-blk"><div class="label">Masters on this tune · Weimar Jazz Database</div>
      ${masters.length ? `<ul class="masters">${masters.map(([n, i]) => `<li>${esc(n)}${i ? ` <span class="dim">· ${esc(i)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="dim small" style="margin: 4px 0 0">No transcribed solo on this tune.</p>'}</div>`;
    if (!seg) {
      side.innerHTML = `<div class="label">No structure here</div><p class="dim" style="margin: 0">These bars have no tag: an intro, a pedal or a rare move. Tap a coloured bar.</p>${mastersHtml}`;
      return;
    }
    const fam = D.FAMILIES[st.data.structures.find((s) => s.id === seg.id).family];
    const bpb = t.beatsPerBar, a = Math.floor(seg.start / bpb + 1e-6) + 1, b = Math.ceil(seg.end / bpb - 1e-6);
    const pc = D.mod(D.rootOf(seg.key) + st.shift, 12);
    const minor = seg.id === 'ii-V-i';
    const chords = [];
    for (let i = a - 1; i < b; i++) t.bars[i].forEach((x, k) => chords.push(chordText(i, k)));
    const all = byStruct[seg.id] || [];
    const mine = all.filter((l) => prog(l.id).level).sort((x, y) => prog(y.id).level - prog(x.id).level).slice(0, 5);
    const here = fromTune.filter((l) => l.structure === seg.id).slice(0, 3);
    const ideas = mine.length ? [] : all.slice().sort((x, y) => (x.variant === seg.variant ? 0 : 1) - (y.variant === seg.variant ? 0 : 1)).slice(0, 3);
    const s = st.cov.st[st.sel];
    side.innerHTML = `
      <div class="label"><span class="sw" style="background:${fam.color}"></span> ${esc(fam.name)}</div>
      <div><div class="side-h">${esc(D.STRUCTURES[seg.id])}</div>
        <div class="dim small">${esc(seg.variant)} · bars ${a === b ? a : a + '–' + b} · key centre ${keyName(pc, minor, around())}</div>
        <div class="side-ch">${chords.map(esc).join(' · ')}</div>
        <span class="side-st st${s}">${['NOT YET', 'STARTED', 'COVERED'][s]}</span></div>
      <div class="side-blk"><div class="label">${mine.length ? 'Your licks, moved to ' + keyName(pc, minor, around()) : 'Start with one of these, in ' + keyName(pc, minor, around())}</div>
        ${(mine.length ? mine : ideas).map((l) => lickRow(l, pc)).join('')}</div>
      ${here.length ? `<div class="side-blk"><div class="label">Lifted from this tune</div>${here.map((l) => lickRow(l, pc, 'these bars')).join('')}</div>` : ''}
      ${mastersHtml}
      <a class="key-btn small side-more" href="#/licks/${seg.id}">All ${all.length} licks for this structure</a>`;
  }

  // ---------- playing ----------
  // on: it was playing already (the loop is counted in only once)
  function play(on) {
    if (st.view === 'jam') { playJam(); syncTransport(); return; }
    if (st.view !== 'chart') { if (line()) playSolo(); syncTransport(); return; }
    const t = st.t, bpb = t.beatsPerBar, chords = [];
    t.bars.forEach((bar, i) => { let b = i * bpb; bar.forEach(([sym, beats]) => { chords.push([ascii(sym), b, beats]); b += beats; }); });
    st.chorus = 1; st.bar = -1; st.intro = false;
    const p = picked(), quiet = on === true;
    if (p) {
      const a = p[0] * bpb, z = (p[1] + 1) * bpb, inside = chords.filter((c) => c[1] < z - 1e-6);
      JBPlayer.play({ notes: [], chords }, {
        tempo: st.tempo, loop: true, countIn: st.countIn && !quiet, feel: EVEN.has(t.style) ? 'EVEN' : 'SWING', style: t.style, bpb, startB: a, endB: z,
        marks: t.sections.map((s) => s.bar), ending: inside[inside.length - 1][0]
      });
      st.playView = 'chart'; syncTransport(); return;
    }
    JBPlayer.play({ notes: [], chords }, {
      tempo: st.tempo, loop: true, countIn: st.countIn && !quiet, feel: EVEN.has(t.style) ? 'EVEN' : 'SWING', style: t.style, bpb, startB: formOf()[0], endB: formOf()[1],
      head: true, marks: t.sections.map((s) => s.bar), intro: st.countIn && !quiet, ending: NAT[st.keyPc] + (st.orig.minor ? 'm6' : '6')
    });
    st.playView = 'chart';
    syncTransport();
  }
  function syncTransport() {
    const on = JBPlayer.active;
    $('#tPlay').classList.toggle('down', on); $('#tPlay').classList.toggle('red', on);
    $('#tCount').classList.toggle('down', st.countIn); $('#tCount').classList.toggle('on', st.countIn);
    document.querySelectorAll('.tune .track').forEach((b) => b.classList.toggle('on', JBPlayer.tracks[b.dataset.track]));
    const s = st.view === 'solo' ? solo() : null, tp = tempoNow(), orig = s ? s.tempo : TEMPO[st.t.style] || 140;
    $('#bpm').textContent = tp; $('#tempoR').value = tp;
    $('#tempoReset').disabled = tp === orig; $('#tempoReset').textContent = '↺ ' + orig;
    $('#tempoNote').textContent = s ? Math.round(tp / s.tempo * 100) + '% of the record' : st.t.style;
    if (!st.intro && st.playView !== 'solo') $('#chorusN').textContent = st.chorus;
    $('#monBtn').textContent = 'Hear: ' + (JBInput.monitor ? 'ON' : 'OFF');
    $('#inBtn').textContent = JBInput.on ? 'Stop input' : 'Listen';
  }
  // the solo view has its own tempo (the record's, slowed down as you like); the chart keeps the style tempo
  const tempoNow = () => (st.view === 'solo' && solo() ? st.soloTempo || solo().tempo : st.tempo);
  function setTempo(v) {
    v = Math.max(40, Math.min(320, Math.round(v)));
    if (st.view === 'solo' && solo()) st.soloTempo = v; else st.tempo = v;
    save(); syncTransport();
    if (JBPlayer.active) play(!!picked());
  }

  function wireTune() {
    const root = $('#tune');
    JBInput.attach($('#inWave'), $('#inLabel'), $('#inLevel'));
    JBPlayer.onBeat = (b, countdown, intro, pass) => {
      if (!st || !$('#chart')) return;
      if (st.playView === 'jam' && b != null) { jamStage(intro ? null : pass, b, intro); if (!intro && st.chorus !== pass + 1) { st.chorus = pass + 1; $('#chorusN').textContent = st.chorus; } }
      if (st.playView === 'solo') { if (b == null) $('#chorusN').textContent = countdown ? '–' : '1'; else soloNow(b); return; }
      // the intro plays the last bars before chorus 1: show "Intro" and do not count it as a chorus
      if (intro && !st.intro) { st.intro = true; $('#chorusN').textContent = 'Intro'; }
      if (!intro && st.intro && b != null) { st.intro = false; st.bar = -1; $('#chorusN').textContent = st.chorus; }
      const bar = b == null ? -1 : Math.floor(b / st.t.beatsPerBar + 1e-6);
      if (st.playView === 'chart' && picked() && b != null && st.chorus !== (pass || 0) + 1) { st.chorus = (pass || 0) + 1; $('#chorusN').textContent = st.chorus; }
      if (bar === st.bar) return;
      if (!intro && bar >= 0 && st.bar >= 0 && bar < st.bar && !(st.playView === 'chart' && picked())) { if (st.playView !== 'jam') st.chorus++; $('#chorusN').textContent = st.chorus; }
      const old = document.querySelector('.tb.now'); if (old) old.classList.remove('now');
      st.bar = bar;
      const el = document.querySelector(`.tb[data-i="${bar}"]`);
      if (el) {
        el.classList.add('now');
        const m = $('#tnMain'), r = el.getBoundingClientRect(), mr = m.getBoundingClientRect();
        if (r.top < mr.top + 10 || r.bottom > mr.bottom - 10) m.scrollTop += r.top - mr.top - mr.height * 0.3;
      }
    };
    JBPlayer.onStop = () => {
      if (!st || !$('#tPlay')) return;
      st.bar = -1; const o = document.querySelector('.tb.now'); if (o) o.classList.remove('now');
      document.querySelectorAll('#soloTab .now, #staff .now').forEach((x) => x.classList.remove('now'));
      if (st.playView === 'jam') { st.jam = null; st.jamSig = null; st.intro = false; st.chorus = 1; st.playView = null; jamStage(); }
      st.playView = null; st.noteK = -1; st.rowNow = null; syncTransport();
    };
    wirePick(root);
    root.addEventListener('click', (e) => {
      if (st.held) { st.held = false; if (e.target.closest('#chart')) return; }   // the end of a hold is not a tap
      if (st.ed && editClick(e)) return;
      if (!st.ed && picked() && e.target.closest('#tnMain') && !e.target.closest('.tb.pk, .tn-head, .tn-tabs, #side')) { clearPick(); return; }
      const hitBar = e.target.closest('.bar-hit');
      if (hitBar) { tapBar(+hitBar.dataset.bar); return; }
      const t = e.target.closest('button, a');
      const menuWas = t && t.dataset.menu ? $('#' + t.dataset.menu).classList.contains('open') : false;
      root.querySelectorAll('.tool-menu.open').forEach((m) => m.classList.remove('open'));
      if (!t) return;
      if (t.id === 'editBtn') { if (st.ed) endEdit(); else startEdit(); return; }
      if (t.dataset.view) { if (t.dataset.view !== st.view) { if (JBPlayer.playing) JBPlayer.stop(); if (st.ed) endEdit(true); st.view = t.dataset.view; st.loop = null; st.sect = null; st.secI = null; save(); drawAll(); } return; }
      if (t.dataset.solo) { if (JBPlayer.playing) JBPlayer.stop(); st.soloI = +t.dataset.solo; st.soloTempo = null; st.loop = null; save(); $('#tnMain').scrollTop = 0; drawAll(); return; }
      if (t.dataset.step || t.dataset.mine || t.dataset.swap || t.dataset.reroll || t.dataset.rejoin || t.dataset.sect) {
        const was = JBPlayer.active, top = $('#tnMain').scrollTop; if (JBPlayer.playing) JBPlayer.stop();
        if (t.dataset.step) st.step = +t.dataset.step;
        if (t.dataset.rejoin) st.joinSeed++;
        if (t.dataset.sect) { const s = st.t.sections[+t.dataset.sect]; st.secI = s ? +t.dataset.sect : null; st.loop = s ? [s.bar, s.bar + s.bars - 1] : null; }
        if (t.dataset.mine) { st.mine = t.dataset.mine === '1'; st.fill = null; }
        if (t.dataset.reroll) st.fill = null;
        if (t.dataset.swap) swapLick(+t.dataset.swap);
        save(); drawImprov(); $('#tnMain').scrollTop = top; if (was) play(); return;
      }
      if (t.dataset.set || t.dataset.solos) {
        if (JBPlayer.playing) JBPlayer.stop();
        if (t.dataset.set) st.set[t.dataset.set] = t.dataset.to === '1'; else st.set.solos = Math.max(1, Math.min(8, st.set.solos + +t.dataset.solos));
        JBStore.put('settings', 'jamSet', st.set).catch(() => {}); drawJam(); return;
      }
      if (t.id === 'loopClear') { st.loop = null; st.secI = null; const was = JBPlayer.active; drawLine(); if (was) playSolo(); return; }
      if (t.dataset.menu) { if (!menuWas) $('#' + t.dataset.menu).classList.add('open'); return; }
      // any way out to the licks (a lick, or the shelf for this structure) remembers this tune for the back button
      if (t.tagName === 'A' && /^#\/licks?\//.test(t.getAttribute('href') || '')) { try { sessionStorage.setItem('jbFrom', JSON.stringify({ href: location.hash, label: st.t.title.length > 28 ? st.t.title.slice(0, 26) + '…' : st.t.title })); } catch (err) {} return; }
      if (t.dataset.practise) { const s = st.t.sections[+t.dataset.practise]; if (JBPlayer.playing) JBPlayer.stop(); st.view = 'improv'; st.secI = +t.dataset.practise; st.loop = [s.bar, s.bar + s.bars - 1]; save(); drawAll(); $('#tnMain').scrollTop = 0; return; }
      if (t.dataset.sec) { st.sect = st.sect === +t.dataset.sec ? null : +t.dataset.sec; drawChart(); drawSide(); return; }
      if (t.dataset.goseg) { st.sect = null; st.sel = +t.dataset.goseg; drawChart(); drawSide(); return; }
      if (t.classList.contains('tb')) { if (st.view !== 'chart') return; if (st.sect != null) { st.sect = null; st.sel = +t.dataset.seg; drawChart(); drawSide(); return; } const g = +t.dataset.seg; st.sel = g; document.querySelectorAll('.tb').forEach((b) => b.classList.toggle('sel', g >= 0 && +b.dataset.seg === g)); drawSide(); return; }
      if (t.dataset.key) { st.keyPc = +t.dataset.key; st.shift = D.mod(st.keyPc - st.orig.pc, 12); save(); drawAll(); if (JBPlayer.active) play(!!picked()); return; }
      if (t.dataset.tempo) { setTempo(t.dataset.tempo === 'orig' ? (st.view === 'solo' && solo() ? solo().tempo : TEMPO[st.t.style] || 140) : tempoNow() + +t.dataset.tempo); return; }
      if (t.dataset.track) { JBPlayer.setTrack(t.dataset.track, !JBPlayer.tracks[t.dataset.track]); syncTransport(); return; }
      if (t.id === 'numBtn') { st.numerals = !st.numerals; save(); drawAll(); return; }
      if (t.id === 'tPlay') { JBPlayer.toggle(play); syncTransport(); return; }
      if (t.id === 'tStop') { JBPlayer.end(); syncTransport(); return; }
      if (t.id === 'tCount') { st.countIn = !st.countIn; syncTransport(); return; }
      if (t.id === 'inBtn') { if (JBInput.on) { JBInput.stop(); $('#inLabel').textContent = 'Off'; syncTransport(); } else JBInput.start($('#inWave'), $('#inLabel'), $('#inLevel')).then(syncTransport); return; }
      if (t.id === 'monBtn') { JBInput.setMonitor(!JBInput.monitor); syncTransport(); }
    });
    JBInput.onFeedback = () => { if (st && $('#tPlay')) syncTransport(); };
    JBInput.onGain = (g) => { const r = $('#inGain'); if (r) { r.value = g; $('#inGainV').textContent = '×' + g.toFixed(1); } JBStore.put('settings', 'inGain2', g).catch(() => {}); };
    root.addEventListener('input', (e) => {
      if (e.target.id === 'tempoR') { $('#bpm').textContent = e.target.value; return; }
      if (e.target.id === 'inGain') { JBInput.setGain(+e.target.value); $('#inGainV').textContent = '×' + (+e.target.value).toFixed(1); JBStore.put('settings', 'inGain2', JBInput.gain).catch(() => {}); return; }
    });
    root.addEventListener('change', (e) => {
      if (e.target.id === 'tempoR') setTempo(+e.target.value);
      if (e.target.id === 'edBass' && st.ed && st.ed.chord) { const c = st.ed.chord, h = startsOf(c.bar).find((x) => Math.abs(x.beat - c.beat) < 1e-6); if (h) { const x = split(h.sym), b = e.target.value; writeChord(NAT[x.r] + x.q + (b !== '' && +b !== x.r ? '/' + NAT[+b] : ''), h.mark); } }
    });
  }

  function leave() {
    if (st) { if (st.unwire) st.unwire(); JBPlayer.stop(); JBPlayer.onBeat = null; JBPlayer.onStop = null; JBInput.detach(); JBInput.onFeedback = null; JBInput.onGain = null; st = null; }
  }

  window.JBTunes = { chordNames, backing, performance, tabRows, transport, renderList, mountList, renderTune, mountTune, leave };
})();
