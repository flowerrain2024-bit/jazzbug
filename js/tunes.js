// Jazzbug phase 3: the tune list and the tune page (chart as a coverage map, trio play-along).
// Coverage comes from the lick shelf: a structure on a tune counts as covered when you have stamped a lick
// for it ANY KEY or OWN IT, or CAN PLAY in the key the tune puts it in. PLAYED (or CAN PLAY in another key)
// counts as started.
(function () {
  'use strict';
  const D = window.JBData;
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
      licks = ld; byStruct = {};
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
  const keyName = (pc, minor) => D.spell(pc, minor ? pc + 3 : pc) + (minor ? 'm' : '');

  // which structure segment owns a bar (the one covering most of it)
  function barSegs(t) {
    const bpb = t.beatsPerBar;
    return t.bars.map((_, i) => {
      const a = i * bpb, b = a + bpb; let best = -1, ov = 0.01;
      t.structures.forEach((s, k) => { const o = Math.min(b, s.end) - Math.max(a, s.start); if (o > ov) { ov = o; best = k; } });
      return best;
    });
  }
  function coverage(t, shift) {
    const total = t.bars.length * t.beatsPerBar;
    let got = 0;
    const st = t.structures.map((s) => { const v = status(s.id, D.mod(D.rootOf(s.key) + shift, 12)); if (v === 2) got += s.end - s.start; return v; });
    return { share: total ? got / total : 0, st };
  }
  // Section letters. The chart source labels its sections in its own way (All the Things You Are comes as
  // "B C D -"), so letters are worked out from the chords: a section that repeats an earlier one, even moved
  // to another key, gets its letter; intro and verse keep theirs.
  function form(t) {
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
    try { const mix = await JBStore.get('settings', 'mix2'); if (mix) Object.assign(JBPlayer.vol, mix); } catch (e) {}
    try { const ig = await JBStore.get('settings', 'inGain2'); if (ig) JBInput.gain = Math.min(5, ig); } catch (e) {}
    // before 0.5 a chart without a key had a guessed original key: a key saved then is not kept
    const keyPc = saved && saved.key != null && (t.key || saved.k2) ? saved.key : orig.pc;
    st = { t, data, orig, keyPc, shift: D.mod(keyPc - orig.pc, 12), numerals: !!(saved && saved.numerals), tempo: (saved && saved.tempo) || TEMPO[t.style] || 140, countIn: true, segs: barSegs(t), bar: -1, chorus: 1,
      view: (saved && saved.view) || 'chart', soloI: (saved && saved.soloI) || 0, soloTempo: null, loop: null, solos: null, playView: null };
    const c0 = coverage(t, st.shift);
    st.sel = c0.st.findIndex((v) => v < 2); if (st.sel < 0) st.sel = 0;
    const famColor = (sid) => D.FAMILIES[data.structures.find((s) => s.id === sid).family].color;
    st.famColor = famColor;
    const idx = data.tunes.indexOf(t), prev = data.tunes[(idx - 1 + data.tunes.length) % data.tunes.length], next = data.tunes[(idx + 1) % data.tunes.length];
    root.innerHTML = `
      <div class="tn-main" id="tnMain">
        <section class="tn-head">
          <div style="min-width: 0">
            <div class="lk-kicker"><span>${esc(t.style)} · ${t.time} · ${esc(formText(t))} · ${t.bars.length} bars</span></div>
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
              <button class="key-btn" id="numBtn" aria-pressed="false">I–V numerals</button>
              <a class="key-btn" id="irealBtn" href="#">Open in iReal Pro</a>
            </div>
          </div>
        </section>
        <div class="tn-tabs" role="tablist" aria-label="Practice view">
          <button role="tab" data-view="chart">Chords &amp; coverage</button><button role="tab" data-view="melody">Melody</button><button role="tab" data-view="solo">Master solos${(t.wjdSolos || []).length ? '' : ' <span class="dim">·  none</span>'}</button>
        </div>
        <div class="tn-body">
          <section class="chart" id="chart" aria-label="Chart"></section>
          <aside class="tn-side" id="side" aria-label="Selected structure"></aside>
        </div>
      </div>
      <div class="tn-bottom">
        <footer class="transport-row">
          <div role="group" aria-label="Transport" class="row" style="gap: 6px">
            <button class="t-key" id="tPlay" aria-label="Play with the trio"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg></button>
            <button class="t-key" id="tStop" aria-label="End: the band plays a final chord" title="End with a final chord"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h12v12H6z"/></svg></button>
            <button class="t-key small-txt" id="tCount" aria-label="Count-in">1-2-3-4</button>
          </div>
          <div class="chorus"><span class="label">Chorus</span><b id="chorusN">1</b></div>
          <div class="tempo">
            <div><div class="bpm"><span id="bpm"></span> <small>BPM</small></div><div class="dim small" id="tempoNote">${esc(t.style)}</div></div>
            <div class="col"><input type="range" id="tempoR" min="40" max="320" step="1" aria-label="Tempo">
            <div class="row" style="gap: 4px"><button class="key-btn small" data-tempo="-5">−5</button><button class="key-btn small" data-tempo="5">+5</button><button class="key-btn small" data-tempo="orig" id="tempoReset" title="Back to the usual tempo for ${esc(t.style)}">↺ ${TEMPO[t.style] || 140}</button></div></div>
          </div>
          <div role="group" aria-label="Tracks" class="tracks"><span class="label">Trio</span>
            ${['guitar', 'piano', 'bass', 'drums'].map((k) => `<div class="mix${k === 'guitar' ? ' mix-g' : ''}"${k === 'guitar' ? ' hidden' : ''}><button class="track" data-track="${k}" aria-label="${k} on or off"><span class="led"></span>${k}</button><input type="range" class="vol" data-vol="${k}" min="0" max="1" step="0.02" value="${JBPlayer.vol[k]}" aria-label="${k} volume"></div>`).join('')}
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
    $('#irealBtn').href = irealUrl(t, orig);
    JBPlayer.load();
    wireTune();
    drawAll();
  }

  function save() {
    JBStore.put('settings', 'tune:' + st.t.id, { key: st.keyPc, k2: 1, tempo: st.tempo, numerals: st.numerals, view: st.view, soloI: st.soloI }).catch(() => {});
  }

  // ---------- chord text ----------
  // chords are spelled in their local key: the key centre of the structure they sit in, else the tune's key
  function spellKey(g) {
    const s = g >= 0 ? st.t.structures[g] : null;
    if (!s) return st.orig.minor ? st.keyPc + 3 : st.keyPc;
    const pc = D.mod(D.rootOf(s.key) + st.shift, 12);
    return s.id === 'ii-V-i' ? pc + 3 : pc;
  }
  function chordText(sym, g) {
    if (st.numerals) return numeral(sym);
    return D.transposeChord(sym, st.shift, spellKey(g == null ? -1 : g)).replace(/^([A-G][♭♯]?)07/, '$1°7').replace(/^([A-G][♭♯]?)0/, '$1°').replace(/^([A-G][♭♯]?)m7♭5/, '$1ø7');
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
  const ascii = (sym) => { const m = /^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/.exec(sym); return m ? NAT[D.mod(D.rootOf(m[1]) + st.shift, 12)] + m[2] : sym; };

  function irealUrl(t, k) {
    const ir = (sym) => {
      const m = /^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/.exec(sym); if (!m) return sym;
      const q = m[2].replace(/^maj7/, '^7').replace(/^maj/, '^').replace(/^m7b5/, 'h7').replace(/^07/, 'o7').replace(/^0/, 'o').replace(/^m/, '-');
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
    $('#numBtn').classList.toggle('on', st.numerals); $('#numBtn').setAttribute('aria-pressed', st.numerals);
    document.querySelectorAll('.tn-tabs [data-view]').forEach((b) => { const on = b.dataset.view === st.view; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $('.mix-g').hidden = st.view === 'chart';
    if (st.view === 'solo') drawSolo();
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

  async function drawMelody() {
    const chart = $('#chart'), side = $('#side');
    if (st.melody === undefined) {
      chart.innerHTML = '<div class="loading pencil">Loading the melody…</div>'; side.innerHTML = '';
      const p = await loadPrivate();
      if (!st || st.view !== 'melody') return;
      const x = p && p.melodies[st.t.id];
      st.melody = !p ? 'none' : x && x.items ? { ...x } : x ? 'old' : null;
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
    st.noteEls = [...el.querySelectorAll('.abcjs-note.abcjs-v0')];
    st.noteK = -1;
    markLoop();
    const year = (m.copyright || '').match(/\d{4}/);
    side.innerHTML = `${loopBlk(m.partial ? 1 : 0, 'head')}
      <div class="side-blk small" style="line-height: 1.55"><div class="label">Demo</div>
        The guitar track plays the head with the trio, in the key you pick, with the repeats and endings as written. Turn it off to play it yourself.</div>
      <div class="side-blk small" style="line-height: 1.55"><div class="label">Source</div>${esc(m.title)} · ${esc(m.composer)}${year ? ' · © ' + year[0] : ''}<br>Lead sheet from openbook (${esc(m.version)} version), in your private bundle, on this device only.</div>`;
    syncTransport();
  }
  // tap a bar to loop it, tap another to loop the bars between, tap inside the loop to clear it
  function tapBar(bar) {
    const L = st.loop;
    st.loop = !L ? [bar, bar] : L[0] === L[1] && bar !== L[0] ? [Math.min(bar, L[0]), Math.max(bar, L[0])] : bar >= L[0] && bar <= L[1] ? null : [bar, bar];
    const was = JBPlayer.playing && st.playView === 'solo';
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
    const bpb = s.bpb, first = Math.min(0, ...s.notes.slice(0, 1).map((n) => n[1]));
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
  function tabRows(s) {
    const bpb = s.bpb, [b0, b1] = soloRange(s), pl = s.plan = s.plan || JBRhythm.plan(s.notes, bpb, b0 * bpb, b1 * bpb);
    const W = 900, L = 30, full = W - L - 6, T0 = 52, SG = 16, yB = T0 + 5 * SG + 27, H = yB + 20;
    const gap = {};   // the closest pair of notes in each bar, in beats
    pl.pos.forEach((p, i) => { if (i + 1 < pl.pos.length) { const k = Math.floor(p / bpb + 1e-6); gap[k] = Math.min(gap[k] || 9, pl.pos[i + 1] - p); } });
    const wide = (bar) => (gap[bar] || 9) * full / 2 / bpb < 17.5;
    const formBar = (bar) => { const p = bar * bpb, c = chorusOf(s, p); return c ? Math.round((p - s.choruses[c - 1]) / bpb) + 1 : null; };
    let ni = 0, h = '';
    for (let r = b0, perRow; r < b1; r += perRow) {
      perRow = wide(r) || (r + 1 < b1 && wide(r + 1)) ? 1 : 2;
      const bw = full / perRow, beatW = bw / bpb, bars = Math.min(b1 - r, perRow);
      const a = r * bpb, b = (r + bars) * bpb, right = L + bars * bw;
      let svg = `<text class="tab-l" x="4" y="${T0 + 2 * SG}">T</text><text class="tab-l" x="4" y="${T0 + 3 * SG + 2}">A</text><text class="tab-l" x="4" y="${T0 + 4 * SG + 4}">B</text>`;
      const xx = (p) => { const bar = Math.min(bars - 1, Math.floor((p - a) / bpb + 1e-6)); return L + bar * bw + 14 + (p - a - bar * bpb) * (bw - 14) / bpb; };   // a little room after each bar line
      for (let i = 0; i < 6; i++) svg += `<line class="str" x1="${L}" x2="${right}" y1="${T0 + i * SG}" y2="${T0 + i * SG}"/>`;
      for (let bar = r; bar < r + bars; bar++) {
        const bx = L + (bar - r) * bw;
        const inLoop = st.loop && bar >= st.loop[0] && bar <= st.loop[1];
        svg += `<rect class="bar-hit${inLoop ? ' loop' : ''}" data-bar="${bar}" x="${bx}" y="0" width="${bw}" height="${H - 2}"/>`;
        svg += `<line class="bl" x1="${bx}" x2="${bx}" y1="${T0}" y2="${T0 + 5 * SG}"/>`;
        const fb = formBar(bar);
        if (fb) svg += `<text class="bn" x="${bx + 3}" y="${T0 - 9}">${fb}</text>`;
      }
      svg += `<line class="bl" x1="${right}" x2="${right}" y1="${T0}" y2="${T0 + 5 * SG}"/>`;
      s.chords.forEach((c) => {
        const starts = c[1] >= a && c[1] < b, carry = c[1] < a && c[1] + c[2] > a;
        if (starts || carry) svg += `<text class="sc${carry ? ' carry' : ''}" x="${xx(starts ? c[1] : a) - 8}" y="20">${esc(D.pretty(c[0]).replace(/(^|\/)([A-G])b/g, '$1$2♭').replace(/(^|\/)([A-G])#/g, '$1$2♯').replace(/m7♭5/, 'ø7').replace(/dim7/, '°7'))}</text>`;
      });
      svg += JBRhythm.draw(pl, a, b, { x: xx, y: (i) => T0 + (s.notes[i][3] - 1) * SG, fret: (i) => s.notes[i][4], yB, yR: T0 + 5 * SG + 4, left: L, right });
      while (ni < s.notes.length && pl.pos[ni] < b - 1e-6) {
        const n = s.notes[ni], p = pl.pos[ni];
        const room = Math.min(ni ? p - pl.pos[ni - 1] : 9, ni + 1 < pl.pos.length ? pl.pos[ni + 1] - p : 9) * beatW, tight = room < 21;
        if (p >= a - 1e-6) svg += `<text class="sn${n[5] ? ' oct' : ''}${tight ? ' tight' : ''}${room < 16 ? ' tiny' : ''}" data-i="${ni}" x="${xx(p)}" y="${T0 + (n[3] - 1) * SG + (tight ? 4 : 5)}">${n[4]}</text>`;
        ni++;
      }
      const cStart = s.choruses.length > 1 ? s.choruses.findIndex((q) => q >= a && q < b) : -1;
      h += `<div class="srow" data-a="${a}" data-b="${b}">${cStart >= 0 ? `<span class="srow-c">Chorus ${cStart + 1}</span>` : ''}<svg viewBox="0 0 ${W} ${H}" class="ssvg">${svg}</svg></div>`;
    }
    return h;
  }

  // the line shown in the solo or melody view
  const line = () => (st.view === 'melody' ? melodyLine() : solo());
  const drawLine = () => (st.view === 'melody' ? drawMelody() : drawSolo());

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
    const bpb = s.bpb, [b0, b1] = soloRange(s);
    const a = (st.loop ? st.loop[0] : b0) * bpb, b = (st.loop ? st.loop[1] + 1 : b1) * bpb;
    const notes = s.notes.filter((n) => n[1] >= a - 1e-6 && n[1] < b);
    JBPlayer.play({ notes, chords: s.chords }, {
      tempo: st.soloTempo, loop: true, countIn: st.countIn, style: st.t.style, feel: s.feel === 'SWING' ? 'SWING' : 'EVEN', bpb, startB: a, endB: b,
      marks: s.choruses.map((x) => x / bpb), ending: s.chords[s.chords.length - 1][0]
    });
    /* after play(): starting stops the last run, and that clears these */
    st.playView = 'solo'; st.noteK = -1; st.rowNow = null;
  }

  function drawChart() {
    const t = st.t, c = st.cov;
    let h = '';
    t.sections.forEach((s, si) => {
      const f = form(t)[si];
      h += `<div class="sec"><div class="sec-l ${f.small ? 'small-l' : ''}">${esc(f.label)}${f.ending ? `<sup>${f.ending}.</sup>` : ''}</div><div class="bars">`;
      for (let i = s.bar; i < s.bar + s.bars; i++) {
        const g = st.segs[i], seg = t.structures[g];
        const startsSeg = g >= 0 && Math.floor(seg.start / t.beatsPerBar + 1e-6) === i;
        const chords = t.bars[i].map((x) => `<span>${esc(chordText(x[0], g))}</span>`).join('');
        h += `<button class="tb ${g === st.sel && g >= 0 ? 'sel' : ''} ${i === st.bar ? 'now' : ''}" data-i="${i}" data-seg="${g}" ${g >= 0 ? `style="--c:${st.famColor(seg.id)}"` : ''} aria-label="Bar ${i + 1}: ${esc(t.bars[i].map((x) => chordText(x[0], g)).join(' '))}${g >= 0 ? ', ' + esc(D.STRUCTURES[seg.id]) : ''}">
          <span class="tb-n">${i + 1}</span>
          <span class="tb-ch ${t.bars[i].length > 2 ? 'many' : ''}">${chords}</span>
          <span class="tb-tag">${startsSeg ? esc(D.STRUCTURES[seg.id]) : ''}</span>
          ${g >= 0 ? `<span class="tb-band ${CLS[c.st[g]]}"></span>` : ''}
        </button>`;
      }
      h += `</div></div>`;
    });
    $('#chart').innerHTML = h;
  }

  function lickRow(l, pc, note) {
    const p = prog(l.id), fam = D.FAMILIES[l.family];
    const dev = D.devices(l)[0] || l.grammar.contour + ' line';
    return `<a class="sl" href="#/lick/${encodeURIComponent(l.id)}@${pc}" data-lick="1">
      <span class="mini-tape" aria-hidden="true"><span style="border-bottom-color:${fam.color}"></span></span>
      <span class="sl-t"><b>${esc(dev.charAt(0).toUpperCase() + dev.slice(1))}</b><span>${esc(l.performer)} · ${esc(l.tune)}${note ? ' · ' + note : ''}</span></span>
      ${p.level ? `<span class="sl-st">${STAMPS[p.level - 1]}</span>` : ''}
    </a>`;
  }

  function drawSide() {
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
    for (let i = a - 1; i < b; i++) t.bars[i].forEach((x) => chords.push(chordText(x[0], st.sel)));
    const all = byStruct[seg.id] || [];
    const mine = all.filter((l) => prog(l.id).level).sort((x, y) => prog(y.id).level - prog(x.id).level).slice(0, 5);
    const here = fromTune.filter((l) => l.structure === seg.id).slice(0, 3);
    const ideas = mine.length ? [] : all.slice().sort((x, y) => (x.variant === seg.variant ? 0 : 1) - (y.variant === seg.variant ? 0 : 1)).slice(0, 3);
    const s = st.cov.st[st.sel];
    side.innerHTML = `
      <div class="label"><span class="sw" style="background:${fam.color}"></span> ${esc(fam.name)}</div>
      <div><div class="side-h">${esc(D.STRUCTURES[seg.id])}</div>
        <div class="dim small">${esc(seg.variant)} · bars ${a === b ? a : a + '–' + b} · key centre ${keyName(pc, minor)}</div>
        <div class="side-ch">${chords.map(esc).join(' · ')}</div>
        <span class="side-st st${s}">${['NOT YET', 'STARTED', 'COVERED'][s]}</span></div>
      <div class="side-blk"><div class="label">${mine.length ? 'Your licks, moved to ' + keyName(pc, minor) : 'Start with one of these, in ' + keyName(pc, minor)}</div>
        ${(mine.length ? mine : ideas).map((l) => lickRow(l, pc)).join('')}</div>
      ${here.length ? `<div class="side-blk"><div class="label">Lifted from this tune</div>${here.map((l) => lickRow(l, pc, 'these bars')).join('')}</div>` : ''}
      ${mastersHtml}
      <a class="key-btn small side-more" href="#/licks/${seg.id}">All ${all.length} licks for this structure</a>`;
  }

  // ---------- playing ----------
  function play() {
    if (st.view !== 'chart') { if (line()) playSolo(); syncTransport(); return; }
    const t = st.t, bpb = t.beatsPerBar, chords = [];
    t.bars.forEach((bar, i) => { let b = i * bpb; bar.forEach(([sym, beats]) => { chords.push([ascii(sym), b, beats]); b += beats; }); });
    st.chorus = 1; st.bar = -1; st.intro = false;
    JBPlayer.play({ notes: [], chords }, {
      tempo: st.tempo, loop: true, countIn: st.countIn, feel: EVEN.has(t.style) ? 'EVEN' : 'SWING', style: t.style, bpb, startB: 0, endB: t.bars.length * bpb,
      head: true, marks: t.sections.map((s) => s.bar), intro: st.countIn, ending: NAT[st.keyPc] + (st.orig.minor ? 'm6' : '6')
    });
    st.playView = 'chart';
    syncTransport();
  }
  function syncTransport() {
    const on = JBPlayer.playing;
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
    if (JBPlayer.playing) play();
  }

  function wireTune() {
    const root = $('#tune');
    JBPlayer.onBeat = (b, countdown, intro) => {
      if (!st || !$('#chart')) return;
      if (st.playView === 'solo') { if (b == null) $('#chorusN').textContent = countdown ? '–' : '1'; else soloNow(b); return; }
      // the intro plays the last bars before chorus 1: show "Intro" and do not count it as a chorus
      if (intro && !st.intro) { st.intro = true; $('#chorusN').textContent = 'Intro'; }
      if (!intro && st.intro && b != null) { st.intro = false; st.bar = -1; $('#chorusN').textContent = st.chorus; }
      const bar = b == null ? -1 : Math.floor(b / st.t.beatsPerBar + 1e-6);
      if (bar === st.bar) return;
      if (!intro && bar >= 0 && st.bar >= 0 && bar < st.bar) { st.chorus++; $('#chorusN').textContent = st.chorus; }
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
      st.playView = null; st.noteK = -1; st.rowNow = null; syncTransport();
    };
    root.addEventListener('click', (e) => {
      const hitBar = e.target.closest('.bar-hit');
      if (hitBar) { tapBar(+hitBar.dataset.bar); return; }
      const t = e.target.closest('button, a');
      const menuWas = t && t.dataset.menu ? $('#' + t.dataset.menu).classList.contains('open') : false;
      root.querySelectorAll('.tool-menu.open').forEach((m) => m.classList.remove('open'));
      if (!t) return;
      if (t.dataset.view) { if (t.dataset.view !== st.view) { if (JBPlayer.playing) JBPlayer.stop(); st.view = t.dataset.view; st.loop = null; save(); drawAll(); } return; }
      if (t.dataset.solo) { if (JBPlayer.playing) JBPlayer.stop(); st.soloI = +t.dataset.solo; st.soloTempo = null; st.loop = null; save(); $('#tnMain').scrollTop = 0; drawAll(); return; }
      if (t.id === 'loopClear') { st.loop = null; const was = JBPlayer.playing; drawLine(); if (was) playSolo(); return; }
      if (t.dataset.menu) { if (!menuWas) $('#' + t.dataset.menu).classList.add('open'); return; }
      // any way out to the licks (a lick, or the shelf for this structure) remembers this tune for the back button
      if (t.tagName === 'A' && /^#\/licks?\//.test(t.getAttribute('href') || '')) { try { sessionStorage.setItem('jbFrom', JSON.stringify({ href: location.hash, label: st.t.title.length > 28 ? st.t.title.slice(0, 26) + '…' : st.t.title })); } catch (err) {} return; }
      if (t.classList.contains('tb')) { const g = +t.dataset.seg; st.sel = g; document.querySelectorAll('.tb').forEach((b) => b.classList.toggle('sel', g >= 0 && +b.dataset.seg === g)); drawSide(); return; }
      if (t.dataset.key) { st.keyPc = +t.dataset.key; st.shift = D.mod(st.keyPc - st.orig.pc, 12); save(); drawAll(); if (JBPlayer.playing) play(); return; }
      if (t.dataset.tempo) { setTempo(t.dataset.tempo === 'orig' ? (st.view === 'solo' && solo() ? solo().tempo : TEMPO[st.t.style] || 140) : tempoNow() + +t.dataset.tempo); return; }
      if (t.dataset.track) { JBPlayer.setTrack(t.dataset.track, !JBPlayer.tracks[t.dataset.track]); syncTransport(); return; }
      if (t.id === 'numBtn') { st.numerals = !st.numerals; save(); drawAll(); return; }
      if (t.id === 'tPlay') { if (JBPlayer.playing) JBPlayer.stop(); else play(); syncTransport(); return; }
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
      if (e.target.dataset.vol) { JBPlayer.setVol(e.target.dataset.vol, +e.target.value); JBStore.put('settings', 'mix2', JBPlayer.vol).catch(() => {}); }
    });
    root.addEventListener('change', (e) => { if (e.target.id === 'tempoR') setTempo(+e.target.value); });
  }

  function leave() {
    if (st) { JBPlayer.stop(); JBPlayer.onBeat = null; JBPlayer.onStop = null; JBInput.stop(); JBInput.onFeedback = null; JBInput.onGain = null; st = null; }
  }

  window.JBTunes = { renderList, mountList, renderTune, mountTune, leave };
})();
