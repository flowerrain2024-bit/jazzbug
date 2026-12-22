// Jazzbug phase 2: the lick shelf (cassette wall) and the lick page.
(function () {
  'use strict';
  const D = window.JBData;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const STAMPS = ['PLAYED', 'CAN PLAY', 'ANY KEY', 'OWN IT'];
  let progress = {};          // lick id -> {level 0-4, like, tempo, key}
  async function loadProgress() {
    try { (await JBStore.entries('progress')).forEach(([k, v]) => { progress[k] = v; }); } catch (e) {}
  }
  const prog = (id) => progress[id] || { level: 0, like: false };
  function saveProg(id, patch) {
    progress[id] = Object.assign({}, prog(id), patch, { t: Date.now() });
    JBStore.put('progress', id, progress[id]).catch(() => {});
  }

  // =====================================================================================
  // Library
  const lib = { fam: 'all', struct: 'all', status: 'all', q: '', show: 48 };
  function renderLibrary() {
    return `<div class="shelf" id="shelf"><div class="loading pencil">Loading the tapes…</div></div>`;
  }
  async function mountLibrary(struct) {
    const root = $('#shelf');
    let from = null;
    try { from = JSON.parse(sessionStorage.getItem('jbFrom') || 'null'); } catch (e) {}
    if (struct && D.STRUCTURES[struct]) { lib.fam = 'all'; lib.struct = struct; lib.status = 'all'; lib.q = ''; lib.show = 48; }
    let data;
    try { [data] = await Promise.all([D.licks(), loadProgress()]); } catch (e) { root.innerHTML = `<p class="readout">Could not load the licks: ${esc(e.message)}</p>`; return; }
    const all = data.licks;
    const players = new Set(all.map((l) => l.performer));
    root.innerHTML = `
      <div class="shelf-head">
        <div>${from ? `<a class="key-btn small back-btn" href="${esc(from.href)}">◂ Back to ${esc(from.label)}</a>` : ''}<h1 class="page-title">The Lick Shelf</h1>
        <p class="sub">${all.length} tapes lifted from ${players.size} players' real solos · stripe colour = structure family</p></div>
        <label class="label search">Search player, tune or device
          <input type="search" id="q" placeholder="e.g. enclosure, Parker, Donna Lee" value="${esc(lib.q)}"></label>
      </div>
      <div class="chips" id="fams"></div>
      <div class="chips" id="filters"></div>
      <main class="tapes" id="tapes"></main>
      <div class="row" style="justify-content: center; margin-top: 18px"><button class="key-btn" id="more">More tapes</button></div>`;
    const draw = () => {
      const fams = [['all', 'All families', 'transparent']].concat(Object.entries(D.FAMILIES).map(([k, f]) => [k, f.short, f.color]));
      $('#fams').innerHTML = fams.map(([k, n, c]) => `<button class="chip ${lib.fam === k ? 'on' : ''}" data-fam="${k}" aria-pressed="${lib.fam === k}"><span class="sw" style="background:${c}"></span>${n}</button>`).join('');
      const structs = D.STRUCT_ORDER.filter((s) => lib.fam === 'all' || all.some((l) => l.structure === s && l.family === lib.fam));
      $('#filters').innerHTML = `<span class="label">Structure</span>
        <span class="tg"><button class="key-btn struct-btn" data-menu="structMenu" aria-haspopup="true">${lib.struct === 'all' ? 'All structures' : esc(D.STRUCTURES[lib.struct])} <span class="caret-i">▾</span></button>
        <span class="tool-menu col down" id="structMenu">${[['all', 'All structures', all.filter((l) => lib.fam === 'all' || l.family === lib.fam).length]].concat(structs.map((s) => [s, D.STRUCTURES[s], all.filter((l) => l.structure === s).length]))
          .map(([k, n, c]) => `<button class="menu-item ${lib.struct === k ? 'on' : ''}" data-struct="${k}">${esc(n)} <span class="menu-n">${c}</span></button>`).join('')}</span></span>
        <span class="divider"></span><span class="label">Status</span>
        ${[['all', 'All'], ['new', 'Not yet'], ['started', 'Stamped'], ['like', '♥ Liked']].map(([k, n]) => `<button class="chip small ${lib.status === k ? 'on' : ''}" data-status="${k}">${n}</button>`).join('')}`;
      const q = lib.q.trim().toLowerCase();
      const list = all.filter((l) => (lib.fam === 'all' || l.family === lib.fam) && (lib.struct === 'all' || l.structure === lib.struct))
        .filter((l) => { const p = prog(l.id); return lib.status === 'all' || (lib.status === 'new' && !p.level) || (lib.status === 'started' && p.level) || (lib.status === 'like' && p.like); })
        .filter((l) => !q || [l.performer, l.tune, D.STRUCTURES[l.structure], l.variant, D.devices(l).join(' '), l.grammar.contour].join(' ').toLowerCase().includes(q));
      $('#tapes').innerHTML = list.slice(0, lib.show).map((l, i) => {
        const p = prog(l.id), fam = D.FAMILIES[l.family];
        const dev = D.devices(l)[0] || l.grammar.contour + ' line';
        return `<a class="tape" href="#/lick/${encodeURIComponent(l.id)}">
          <div class="tape-label">
            <div class="tape-top"><span>${esc(D.STRUCTURES[l.structure])}</span><span>${D.LEVEL_DOTS[l.level]}</span></div>
            <div class="tape-dev">${esc(dev.charAt(0).toUpperCase() + dev.slice(1))}${p.like ? ' <span class="heart">♥</span>' : ''}</div>
            <div class="tape-who">${esc(l.performer)} · <i>${esc(l.tune)}</i></div>
            <div class="stripe" style="background:${fam.color}"></div><div class="stripe2" style="background:${fam.color}"></div>
            ${p.level ? `<span class="tape-stamp">${STAMPS[p.level - 1]}</span>` : ''}
          </div>
          <div class="reels" aria-hidden="true"><span></span><span></span></div>
          <div class="side">${esc(l.variant)} · key ${l.keyName}</div>
        </a>`;
      }).join('') || '<p class="pencil">No tapes match.</p>';
      // more tapes while some are left; once all are out the same button folds the shelf back
      const left = list.length - lib.show;
      $('#more').hidden = list.length <= 48;
      $('#more').dataset.fold = left > 0 ? '' : '1';
      $('#more').textContent = left > 0 ? `More tapes (${left} left)` : 'Show fewer';
    };
    root.addEventListener('click', (e) => {
      const f = e.target.closest('[data-fam]'), s = e.target.closest('[data-status]'), st = e.target.closest('[data-struct]'), mb = e.target.closest('[data-menu]');
      const menuWas = mb ? $('#' + mb.dataset.menu).classList.contains('open') : false;
      root.querySelectorAll('.tool-menu.open').forEach((m) => m.classList.remove('open'));
      if (mb) { if (!menuWas) $('#' + mb.dataset.menu).classList.add('open'); return; }
      if (st) { lib.struct = st.dataset.struct; lib.show = 48; draw(); }
      if (f) { lib.fam = f.dataset.fam; lib.struct = 'all'; lib.show = 48; draw(); }
      if (s) { lib.status = s.dataset.status; lib.show = 48; draw(); }
      if (e.target.id === 'more') {
        if (e.target.dataset.fold) { lib.show = 48; draw(); $('#tapes').scrollIntoView({ block: 'start' }); }
        else { lib.show += 48; draw(); }
      }
    });
    $('#q').addEventListener('input', (e) => { lib.q = e.target.value; lib.show = 48; draw(); });
    draw();
  }

  // =====================================================================================
  // Lick page
  const COF = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
  const ui = { exact: false, skel: true, cells: true, contour: false, g: { beat: true, deg: true, guide: true, theory: true }, heard: true, tool: 'none', ink: '#55504A', notesOn: true, loop: true, countIn: true };
  let cur = null;   // {lick, v, keyPc, tempo, strokes}

  function renderLick() { return `<div class="lick" id="lick"><div class="loading pencil">Loading…</div></div>`; }

  async function mountLick(arg) {
    const root = $('#lick');
    // "<id>@<pitch class>" opens the lick in that key (the tune page sends licks moved to the tune's spot)
    const [id, keyArg] = String(arg).split('@');
    let from = null;
    try { from = JSON.parse(sessionStorage.getItem('jbFrom') || 'null'); } catch (e) {}
    let data;
    try { [data] = await Promise.all([D.licks(), loadProgress()]); } catch (e) { root.innerHTML = `<p class="readout">${esc(e.message)}</p>`; return; }
    const lick = data.byId[id];
    if (!lick) { root.innerHTML = `<p class="readout">This lick is not in the library any more. <a href="#/licks">Back to the shelf</a></p>`; return; }
    const p = prog(id);
    const orig = D.rootOf(lick.key), octs = lick.octaveShift + D.shape(lick).o / 12;
    cur = { lick, keyPc: keyArg !== undefined && keyArg !== '' ? D.mod(+keyArg, 12) : p.key != null ? p.key : orig, tempo: p.tempo || Math.min(lick.tempo, 120), strokes: [] };
    try { cur.strokes = (await JBStore.get('notes', 'lick:' + id)) || []; } catch (e) {}
    try { const mix = await JBStore.get('settings', 'mix2'); if (mix) Object.assign(JBPlayer.vol, mix); } catch (e) {}
    try { const ig = await JBStore.get('settings', 'inGain2'); if (ig) JBInput.gain = Math.min(5, ig); } catch (e) {}
    const fam = D.FAMILIES[lick.family];
    const list = data.licks.filter((l) => l.structure === lick.structure);
    const pos = list.indexOf(lick);
    const prev = list[(pos - 1 + list.length) % list.length], next = list[(pos + 1) % list.length];
    root.innerHTML = `
      <div class="lk-main"><section class="lk-head">
        <div style="min-width: 0">
          ${from ? `<a class="key-btn small back-btn" href="${esc(from.href)}">◂ Back to ${esc(from.label)}</a>` : ''}
          <div class="lk-kicker"><span class="sw" style="background:${fam.color}"></span><span>${esc(fam.name)} · ${esc(D.STRUCTURES[lick.structure])} · ${esc(lick.variant)}</span><span class="dim">· Level ${D.LEVEL_DOTS[lick.level]} ${lick.level}</span></div>
          <h1 class="lk-title">${esc(D.title(lick))}</h1>
          <p class="lk-sub"><b class="real">REAL SOLO</b> · ${esc(lick.performer)}, <i>${esc(lick.tune)}</i> · ${esc(D.INSTR[lick.instrument] || lick.instrument)}${lick.year ? ', ' + lick.year : ''} · original key ${lick.keyName}<span id="shownIn"></span>${octs ? ' · moved ' + (octs > 0 ? 'up' : 'down') + (Math.abs(octs) > 1 ? ` ${Math.abs(octs)} octaves` : ' an octave') + ' for guitar' : ''}</p>
        </div>
        <div class="lk-right">
          <div class="row" style="gap: 6px; justify-content: flex-end">
            <a class="key-btn small" href="#/lick/${encodeURIComponent(prev.id)}" aria-label="Previous lick">◀</a>
            <span class="label">${pos + 1} / ${list.length}</span>
            <a class="key-btn small" href="#/lick/${encodeURIComponent(next.id)}" aria-label="Next lick">▶</a>
            <a class="key-btn small" href="#/licks">Shelf</a>
          </div>

          <div class="row" style="gap: 8px" id="stamps"></div>
        </div>
      </section>
      <section class="lk-tab" id="tab" aria-label="Tab with analysis"><div class="tab-scroll" id="tabScroll"><div class="tab-in" id="tabIn"></div><canvas id="ink" class="ink"></canvas></div><div class="countdown" id="cd"></div><div class="draw-flag" id="drawFlag"></div></section>
      <section class="lk-gram" aria-label="Grammar">

        <div class="g-scroll" id="gScroll"><div id="gRows"></div></div>
        <div id="gTheory"></div>
      </section>
      <div class="lk-tools">
        <span class="label">Show</span><span id="gToggles" class="row" style="gap: 6px"></span><span class="divider"></span>
        <button class="chip red-line" id="lSkel">Skeleton · red</button>
        <button class="chip blue-line" id="lCells">Cells · blue</button>
        <button class="chip" id="lContour">Contour</button>
        <span class="divider"></span><span class="label">Degrees vs</span><span id="degModes" class="row" style="gap: 6px"></span>
        <span style="flex: 1"></span>
        <div role="toolbar" aria-label="My notes" class="row" style="gap: 8px">
          <span class="label">My notes</span>
          <div class="tg">
            <button class="icon-btn" id="pen" aria-label="Pencil"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/></svg><span class="pen-dot" id="penDot"></span></button>
            <button class="caret" data-menu="penMenu" aria-label="Pencil colour" aria-haspopup="true">▾</button>
            <div class="tool-menu" id="penMenu" role="menu">${[['#55504A', 'Graphite'], ['#B3261E', 'Red'], ['#26427C', 'Blue']].map(([c, n]) => `<button class="ink-dot" data-ink="${c}" role="menuitem" aria-label="${n} pencil"><span style="background:${c}"></span></button>`).join('')}</div>
          </div>
          <div class="tg">
            <button class="icon-btn" id="eraser" aria-label="Eraser"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8 20h12"/><path d="M3 15l9-9 6 6-7 7H7z"/></svg></button>
            <button class="caret" data-menu="eraseMenu" aria-label="More note options" aria-haspopup="true">▾</button>
            <div class="tool-menu col" id="eraseMenu" role="menu"><button class="menu-item" id="hideInk" role="menuitem">Hide notes</button><button class="menu-item danger" id="clearInk" role="menuitem">Clear all notes</button></div>
          </div>
        </div>
      </div>
      </div><div class="lk-bottom">
        <div class="lk-controls">
          <footer class="transport-row">
            <div role="group" aria-label="Transport" class="row" style="gap: 6px">
              <button class="t-key" id="tStart" aria-label="Back to start"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M5 5h2v14H5zM20 5v14L9 12z"/></svg></button>
              <button class="t-key" id="tPlay" aria-label="Play"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" id="playIcon"><path d="M7 4l13 8-13 8z"/></svg></button>
              <button class="t-key" id="tStop" aria-label="Stop"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h12v12H6z"/></svg></button>
              <button class="t-key" id="tLoop" aria-label="Loop"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"/></svg></button>
              <button class="t-key small-txt" id="tCount" aria-label="Count-in">1-2-3-4</button>
            </div>
            <div class="tempo">
              <svg id="knob" width="52" height="52" viewBox="0 0 52 52" role="img" aria-label="Tempo knob"><circle cx="26" cy="26" r="23" fill="#2B2520" stroke="#7A5718" stroke-width="3"/><line id="knobLine" x1="26" y1="26" x2="38" y2="12" stroke="#F3E9D2" stroke-width="3" stroke-linecap="round"/></svg>
              <div><div class="bpm"><span id="bpm"></span> <small>BPM</small></div><div class="dim small">Original ${lick.tempo}</div></div>
              <div class="col"><input type="range" id="tempoR" min="40" max="${Math.max(260, lick.tempo)}" step="1" aria-label="Tempo">
              <div class="row" style="gap: 4px"><button class="key-btn small" data-tempo="-5">−5</button><button class="key-btn small" data-tempo="5">+5</button><button class="key-btn small" data-tempo="orig">Orig</button></div></div>
            </div>
            <div role="group" aria-label="Tracks" class="tracks"><span class="label">Tracks</span>
              ${['guitar', 'piano', 'bass', 'drums'].map((t) => `<div class="mix"><button class="track" data-track="${t}" aria-label="${t} on or off"><span class="led"></span>${t}</button><input type="range" class="vol" data-vol="${t}" min="0" max="1" step="0.02" value="${JBPlayer.vol[t]}" aria-label="${t} volume"></div>`).join('')}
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
        </div>
        <div class="cof" role="group" aria-label="Key, circle of fifths" id="cof"></div>
      </div>`;
    wireLick();
    layout();
  }

  // ---------- drawing ----------
  // The tab is drawn on a beat grid: every bar and beat has a line, each chord shades the beats it lasts,
  // and rhythm stems under the strings show note values. Beats with fast notes get wider so fret numbers
  // never collide; when the line no longer fits the panel scrolls sideways.
  let geo = null;
  const MINGAP = 30, MAXBEAT = 220;
  const T0 = 120, SG = 22;                       // first string y, string gap
  const YB = T0 + 5 * SG + 26;                    // stems hang from the fret numbers down to the beams here
  const TAB_H = YB + 22;
  function beatDiv(fr) {
    for (const d of [1, 2, 4, 3, 6, 8, 5, 7]) if (fr.every((f) => Math.abs(f * d - Math.round(f * d)) < 0.04)) return d;
    return 4;
  }

  // Transcriber's rhythm: a beat whose notes sit on a 5-, 6-, 7- or 8-part grid is re-read on the nearest
  // plain grid (16ths, 8th triplets or 8ths) when every note still gets its own slot. Real quintuplets
  // (five notes in one beat) stay as they are.
  // notes (in order) onto slots 0..d-1 of a beat, one note per slot, least total distance
  function fit(fr, d) {
    const n = fr.length;
    if (n > d) return null;
    const INF = 1e9, cost = Array.from({ length: n + 1 }, () => new Array(d + 1).fill(INF)), from = Array.from({ length: n + 1 }, () => new Array(d + 1).fill(-1));
    for (let s = 0; s <= d; s++) cost[0][s] = 0;
    for (let j = 1; j <= n; j++) for (let s = j; s <= d; s++) {
      // note j-1 sits in slot s-1, the previous note somewhere before it
      let bestP = INF, arg = -1;
      for (let p = j - 1; p <= s - 1; p++) if (cost[j - 1][p] < bestP) { bestP = cost[j - 1][p]; arg = p; }
      if (j === 1) { bestP = 0; arg = 0; }
      cost[j][s] = bestP + Math.abs(fr[j - 1] - (s - 1) / d); from[j][s] = arg;
    }
    let s = -1, b = INF;
    for (let q = n; q <= d; q++) if (cost[n][q] < b) { b = cost[n][q]; s = q; }
    const sl = new Array(n);
    for (let j = n; j >= 1; j--) { sl[j - 1] = s - 1; s = from[j][s]; }
    return sl;
  }
  function simplify(v) {
    const pos = v.notes.map((n) => n[1]);
    const byBeat = {};
    pos.forEach((p, i) => { const k = Math.floor(p + 1e-6); (byBeat[k] = byBeat[k] || []).push(i); });
    Object.keys(byBeat).forEach((k) => {
      const ids = byBeat[k], fr = ids.map((i) => pos[i] - k);
      if ([1, 2, 3, 4].includes(beatDiv(fr))) return;
      let best = null;
      for (const d of [4, 3, 2]) {
        const sl = fit(fr, d);
        if (!sl) continue;
        const err = fr.reduce((e, f, j) => e + Math.abs(f - sl[j] / d), 0);
        if (Math.max(...fr.map((f, j) => Math.abs(f - sl[j] / d))) > 0.21) continue;   // too far from where it was played
        if (!best || err < best.err - 1e-9) best = { err, d, sl };
      }
      if (best) ids.forEach((i, j) => { pos[i] = +k + best.sl[j] / best.d; });
    });
    return Object.assign({}, v, { notes: v.notes.map((n, i) => [n[0], pos[i], n[2]]) });
  }

  function layout() {
    const { lick } = cur;
    cur.v = D.view(lick, cur.keyPc);
    cur.vd = ui.exact ? cur.v : simplify(cur.v);     // what the tab shows; playback keeps the exact timing
    const v = cur.vd, bpb = lick.beatsPerBar, g = lick.grammar;
    const N = v.notes.length;
    const first = v.notes[0][1];
    const barStart = Math.floor(first / bpb) * bpb;
    const startB = first < 0 ? Math.floor(first + 1e-6) : barStart;   // a pickup starts at its first note's beat
    const endN = Math.max(...v.notes.map((n) => n[1] + Math.min(n[2], 2)), ...v.chords.map((c) => c[1] + c[2]));
    const endB = Math.max(barStart + bpb, Math.ceil((endN - 0.05) / bpb) * bpb);
    const nb = endB - startB;
    // the last chord holds to the end of its bar (the lick stops, the tune's harmony does not)
    const lc = v.chords[v.chords.length - 1];
    if (lc && lc[1] + lc[2] < endB) v.chords[v.chords.length - 1] = [lc[0], lc[1], endB - lc[1]];
    // ---- spacing ----
    // Strictly in time: every beat has the same width, so half a beat of rest takes half a beat's room
    // and the eye can read the rhythm from the spacing. The width is what the closest pair of notes
    // needs (capped); very fast notes that still do not fit are drawn with a smaller number.
    let minGap = 1;
    for (let i = 0; i + 1 < N; i++) minGap = Math.min(minGap, Math.max(0.05, v.notes[i + 1][1] - v.notes[i][1]));
    const scroller = $('#tabScroll');
    const L = 52, R = 18;
    const avail = Math.max(300, scroller.clientWidth - L - R);
    const base = Math.max(avail / nb, Math.min(MAXBEAT, MINGAP / minGap));
    const W = L + nb * base + R;
    const x = (b) => L + (b - startB) * base;
    const tight = MINGAP / base;   // notes closer than this many beats get the small number
    geo = { x, startB, endB, W, bpb, cw: scroller.clientWidth };
    const tab = $('#tabIn');
    tab.style.width = W + 'px'; tab.style.height = TAB_H + 'px';
    const sv = [];   // svg pieces (grid, stems, beams)
    let h = '';
    // ---- chord regions ----
    const chords = v.chords.filter((c) => c[1] + c[2] > startB && c[1] < endB);
    chords.forEach((c, ci) => {
      const a = x(Math.max(c[1], startB)), b = x(Math.min(c[1] + c[2], endB));
      sv.push(`<rect x="${a}" y="0" width="${b - a}" height="${T0 + 5 * SG + 6}" class="${c[3] ? 'czl' : ci % 2 ? 'cz2' : 'cz1'}"/>`);
      sv.push(`<line x1="${a}" y1="2" x2="${a}" y2="36" class="cstart"/>`);
      h += `<span class="t-chord ${c[3] ? 'lead' : ''}" style="left:${a + 6}px">${esc(c[0])}<small>${c[3] ? '' : c[2] >= bpb ? Math.round(c[2] / bpb * 10) / 10 + (c[2] === bpb ? ' bar' : ' bars') : c[2] + (c[2] === 1 ? ' beat' : ' beats')}</small></span>`;
    });
    if (!chords.length || chords[0][1] > startB + 1e-6) h += `<span class="t-chord pick" style="left:${x(startB) + 6}px">pickup</span>`;
    // ---- grid ----
    for (let s = 0; s < 6; s++) sv.push(`<line x1="${L - 8}" y1="${T0 + s * SG}" x2="${W - R}" y2="${T0 + s * SG}" class="str"/>`);
    for (let k = 0; k <= nb; k++) {
      const b = startB + k, xx = x(b);
      if (D.mod(b, bpb) === 0) {
        sv.push(`<line x1="${xx}" y1="${T0 - 2}" x2="${xx}" y2="${YB}" class="bar"/>`);
        if (k < nb) h += `<span class="t-barno" style="left:${xx + 4}px;top:${T0 - 46}px">${b < 0 ? 'pickup' : 'bar ' + (b / bpb + 1)}</span>`;
      } else if (k < nb) sv.push(`<line x1="${xx}" y1="${T0 - 8}" x2="${xx}" y2="${T0 + 5 * SG}" class="beat"/>`);
    }
    // ---- cells ----
    if (ui.cells) g.cells.forEach(([a, b, dev]) => {
      const l = x(v.notes[a][1]) - 12, ww = x(v.notes[b][1]) - x(v.notes[a][1]) + 24;
      h += `<div class="bracket" style="left:${l}px;width:${ww}px"></div><div class="bracket-t" style="left:${l}px;width:${ww}px">${esc(dev)}</div>`;
    });
    h += `<div class="tab-letters" style="top:${T0 - 9}px">T<br>A<br>B</div>`;
    // ---- contour ----
    if (ui.contour) {
      const ps = v.notes.map((n) => n[0]), lo = Math.min(...ps), hi = Math.max(...ps);
      sv.push(`<polyline class="contour" points="${v.notes.map((n) => `${x(n[1]).toFixed(1)},${(T0 + 5 * SG - (n[0] - lo) / Math.max(1, hi - lo) * 5 * SG).toFixed(1)}`).join(' ')}"/>`);
    }
    // ---- fret numbers ----
    v.notes.forEach((n, i) => {
      const [s, f] = v.gtr[i];
      const sk = ui.skel && g.skel.includes(i);
      const close = (i > 0 && n[1] - v.notes[i - 1][1] < tight - 1e-6) || (i + 1 < N && v.notes[i + 1][1] - n[1] < tight - 1e-6);
      h += `<span class="t-note ${sk ? 'sk' : ''} ${close ? 'small' : ''}" data-i="${i}" style="left:${x(n[1])}px;top:${T0 + (s - 1) * SG}px">${f}</span>`;
    });
    // ---- rhythm ----
    sv.push(rhythm(v, startB, nb, x, bpb));
    // ---- count ----
    if (ui.g.beat) for (let k = 0; k < nb; k++) {
      const b = startB + k;
      h += `<span class="t-count" style="left:${x(b)}px;top:${T0 - 26}px">${D.mod(b, bpb) + 1}</span><span class="t-count and" style="left:${x(b + 0.5)}px;top:${T0 - 26}px">&amp;</span>`;
    }
    h += `<svg class="tab-svg" width="${W}" height="${TAB_H}" viewBox="0 0 ${W} ${TAB_H}" aria-hidden="true">${sv.join('')}</svg>`;
    h += `<div class="playhead" id="ph" style="left:${x(startB)}px;top:${T0 - 30}px;height:${YB - T0 + 34}px;opacity:0"></div>`;
    tab.innerHTML = h;
    $('#cd').textContent = '';
    $('#shownIn').textContent = cur.keyPc !== D.rootOf(lick.key) ? ', shown in ' + D.spell(cur.keyPc, cur.keyPc) : '';
    drawGrammar();
    drawCof();
    sizeInk();

    // filling the grammar rows can make the page scroll and the panel narrower: fit again once
    if (Math.abs(scroller.clientWidth - geo.cw) > 1 && !layout.again) { layout.again = true; layout(); layout.again = false; }
  }

  // Rhythm in the tab, the way tab books print it (stems hang from the fret numbers): stems, beams within a beat, flags, dots, tuplet numbers, rests.
  function rhythm(v, startB, nb, x, bpb) {
    const N = v.notes.length, out = [];
    const yB = YB;
    const top = (i) => T0 + (v.gtr[i][0] - 1) * SG + 11;   // just under the fret number
    const rel = v.notes.map((n) => n[1] - startB);
    const inBeat = Array.from({ length: nb }, () => []);
    rel.forEach((r, i) => { const k = Math.floor(r + 1e-6); if (k >= 0 && k < nb) inBeat[k].push(i); });
    let soundTo = -1;            // beat position (relative) the last note still sounds until
    let covered = -1;            // beats taken by a long note value
    const restAt = (xx, kind) => {
      const y = T0 + 5 * SG + 3;                            // rests sit under the strings, never among the fret numbers
      if (kind === 'q') out.push(`<path class="rest" d="M${xx - 2} ${y} l5 6 l-5 6 l5 6 m-1 0 c-5 -3 -6 4 -1 6"/>`);
      else {
        const hooks = kind === '16' ? 2 : 1;
        let d = `M${xx + 4} ${y + 4} L${xx - 1} ${y + 22}`;
        for (let j = 0; j < hooks; j++) d += ` M${xx - 3 - j * 2} ${y + 5 + j * 7} q3 3 ${7 - j} ${-1 + 0}`;
        out.push(`<path class="rest" d="${d}"/>`);
        for (let j = 0; j < hooks; j++) out.push(`<circle class="restdot" cx="${xx - 3 - j * 2}" cy="${y + 5 + j * 7}" r="2"/>`);
      }
    };
    for (let k = 0; k < nb; k++) {
      const ids = inBeat[k];
      if (!ids.length) {
        if (k > covered && soundTo < k + 0.5) restAt(x(startB + k + 0.5), 'q');
        continue;
      }
      const fr = ids.map((i) => rel[i] - k);
      const d = beatDiv(fr);
      const us = fr.map((f) => Math.round(f * d));
      const ends = ids.map((i, j) => {
        if (j + 1 < ids.length) return us[j + 1];
        const nxt = i + 1 < N ? rel[i + 1] : rel[i] + v.notes[i][2];
        const len = Math.min(nxt - rel[i], Math.max(v.notes[i][2], 1 / d));
        return Math.min(d, us[j] + Math.max(1, Math.round(len * d)));
      });
      // rest before the first note of the beat
      if (us[0] > 0 && soundTo < k + 0.05) restAt(x(startB + k + us[0] / d / 2), us[0] / d <= 0.25 + 1e-6 ? '16' : '8');
      const tuplet = [3, 5, 6, 7].includes(d);
      const lv = ids.map((_, j) => {
        const du = ends[j] - us[j];
        if (du >= d) return 0;
        if (tuplet) { const base = d === 3 ? 1 : 2; return du === 1 ? base : Math.max(1, base - 1); }
        const val = du / d;
        return val >= 0.5 ? 1 : val >= 0.25 ? 2 : 3;
      });
      const dots = ids.map((_, j) => !tuplet && [0.75, 0.375].some((q) => Math.abs((ends[j] - us[j]) / d - q) < 1e-6));
      // a lone note on the beat that lasts: quarter, half, dotted half or whole
      if (ids.length === 1 && us[0] === 0 && lv[0] === 0) {
        const i = ids[0], nxt = i + 1 < N ? rel[i + 1] : rel[i] + v.notes[i][2];
        let beats = Math.max(1, Math.min(Math.floor(nxt - rel[i] + 0.05), Math.round(v.notes[i][2] + 0.25), bpb - D.mod(startB + k, bpb)));
        beats = Math.min(beats, 4);
        const xx = x(startB + rel[i]);
        if (beats < 4) out.push(`<line class="stem" x1="${xx}" y1="${top(i)}" x2="${xx}" y2="${yB}"/>`);
        if (beats >= 2) out.push(`<circle class="hollow" cx="${xx}" cy="${beats >= 4 ? yB - 4 : yB}" r="3.6"/>`);
        if (beats === 3) out.push(`<circle class="restdot" cx="${xx + 8}" cy="${yB - 2}" r="1.8"/>`);
        covered = k + beats - 1;
        soundTo = rel[i] + v.notes[i][2];
        continue;
      }
      const xs = ids.map((i) => x(startB + rel[i]));
      xs.forEach((xx, j) => {
        out.push(`<line class="stem" x1="${xx}" y1="${top(ids[j])}" x2="${xx}" y2="${yB}"/>`);
        if (dots[j]) out.push(`<circle class="restdot" cx="${xx + 6}" cy="${yB - 3}" r="1.8"/>`);
      });
      // beam groups: runs of notes with at least one beam, broken by rests inside the beat
      let run = [];
      const flush = () => {
        if (run.length === 1) {
          const j = run[0];
          for (let l = 0; l < lv[j]; l++) out.push(`<path class="flag" d="M${xs[j]} ${yB - l * 6} l9 -8"/>`);
        } else if (run.length > 1) {
          for (let l = 1; l <= 3; l++) {
            const yy = yB - (l - 1) * 6;
            for (let r = 0; r < run.length; r++) {
              const j = run[r];
              if (lv[j] < l) continue;
              const nj = run[r + 1];
              if (nj !== undefined && lv[nj] >= l) out.push(`<line class="beam" x1="${xs[j]}" y1="${yy}" x2="${xs[nj]}" y2="${yy}"/>`);
              else if (l > 1 && !(r > 0 && lv[run[r - 1]] >= l)) {
                const dir = nj !== undefined ? 1 : -1;
                out.push(`<line class="beam" x1="${xs[j]}" y1="${yy}" x2="${xs[j] + dir * 10}" y2="${yy}"/>`);
              }
            }
          }
        }
        run = [];
      };
      ids.forEach((_, j) => {
        if (j > 0 && ends[j - 1] < us[j]) {   // a rest inside the beat
          flush();
          restAt((xs[j - 1] + xs[j]) / 2, (us[j] - ends[j - 1]) / d <= 0.25 + 1e-6 ? '16' : '8');
        }
        if (lv[j] > 0) run.push(j); else flush();
      });
      flush();
      if (ends[ends.length - 1] < d) restAt((xs[xs.length - 1] + x(startB + k + 1)) / 2, (d - ends[ends.length - 1]) / d <= 0.25 + 1e-6 ? '16' : '8');
      if (tuplet) out.push(`<text class="tup" x="${(xs[0] + xs[xs.length - 1]) / 2}" y="${yB + 13}">${d}</text>`);
      const li = ids[ids.length - 1];
      soundTo = rel[li] + v.notes[li][2];
      if (ends[ends.length - 1] < d && soundTo > k + 1) soundTo = k + 1;   // a short last note leaves a rest
      covered = k;
    }
    return out.join('');
  }

  function beatName(p, bpb) {
    const b = Math.floor(p + 1e-6), f = p - b;
    const n = ((b % bpb) + bpb) % bpb + 1;
    if (f < 0.08) return [String(n), 1];
    if (Math.abs(f - 0.5) < 0.08) return ['&', 0];
    if (Math.abs(f - 0.25) < 0.08) return ['e', 0];
    if (Math.abs(f - 0.75) < 0.08) return ['a', 0];
    return ['3', 0];
  }
  function rhythmText() {
    const r = cur.lick.grammar.rhythm;
    const [n] = beatName(r.start, cur.lick.beatsPerBar);
    const where = n === '&' ? 'the & of ' + (Math.floor(r.start) + 1) : n === 'e' || n === 'a' ? 'a 16th off beat ' + (Math.floor(r.start) + 1) : 'beat ' + n;
    return `Starts on ${where} · ${Math.round(r.offbeat * 100)}% of notes off the beat · ${r.grid} line`;
  }

  // degrees against the heard chord: a delayed resolution keeps the old chord sounding past the change
  function heardChords() {
    const v = cur.vd, lick = cur.lick, res = lick.grammar.resolve;
    const segs = v.chords.map((c) => ({ name: c[0], a: c[1], b: c[1] + c[2], heard: false }));
    if (!ui.heard || segs.length < 2 || res == null || Math.abs(res) < 0.4) return segs;
    const last = segs[segs.length - 1], prev = segs[segs.length - 2];
    if (res > 0) {
      const cut = Math.min(last.b, last.a + res);
      segs.splice(segs.length - 1, 0, { name: prev.name, a: last.a, b: cut, heard: true, note: `still ${prev.name} · delayed resolution (written ${last.name})` });
      last.a = cut;
    } else {
      const cut = Math.max(prev.a, last.a + res);
      segs.splice(segs.length - 1, 0, { name: last.name, a: cut, b: last.a, heard: true, note: `${last.name} early · anticipated (written ${prev.name})` });
      prev.b = cut;
    }
    return segs.filter((s) => s.b > s.a);
  }
  function degreesFor(segs) {
    return cur.vd.notes.map((n) => {
      const s = segs.find((x) => n[1] >= x.a - 1e-6 && n[1] < x.b) || (n[1] < segs[0].a ? segs[0] : segs[segs.length - 1]);
      const r = D.rootOf(s.name), q = D.quality(s.name);
      const off = D.mod(n[0] - r, 12);
      return { t: D.degree(off, q), ct: D.CT[q].includes(off), guide: D.GUIDE[q].includes(off) };
    });
  }

  function drawGrammar() {
    const { x } = geo, lick = cur.lick, v = cur.vd, g = lick.grammar, bpb = lick.beatsPerBar;
    $('#gToggles').innerHTML = [['beat', 'Beats'], ['deg', 'Degrees'], ['guide', 'Guide tones'], ['theory', 'Theory']]
      .map(([k, n]) => `<button class="chip small ${ui.g[k] ? 'on' : ''}" data-g="${k}">${n}</button>`).join('');
    $('#degModes').innerHTML = [[true, 'Heard chord'], [false, 'Written chord']]
      .map(([k, n]) => `<button class="chip small blue ${ui.heard === k ? 'on' : ''}" data-heard="${k}">${n}</button>`).join('');
    const segs = heardChords(), degs = degreesFor(segs);
    let h = '';
    $('#gRows').style.width = geo.W + 'px';
    // rows are always drawn and only hidden, so toggling them never moves the page
    {
      h += `<div class="g-row ${ui.g.deg ? '' : 'off'}" style="height: 54px"><span class="g-lab" style="top: 20px">DEG</span>`;
      segs.forEach((s) => { const a = Math.max(s.a, geo.startB), b = Math.min(s.b, geo.endB); if (b > a) h += `<span class="g-seg ${s.heard ? 'heard' : ''}" style="left:${x(a)}px;width:${x(b) - x(a)}px">${esc(s.heard ? s.note : (ui.heard ? 'heard as ' : 'written ') + s.name)}</span>`; });
      let lastX = -99, low = false;
      degs.forEach((d, i) => {
        const nx = x(v.notes[i][1]);
        low = nx - lastX < 26 ? !low : false; // stagger crowded degrees on two lines
        lastX = nx;
        h += `<span class="g-deg ${d.ct ? 'ct' : ''} ${g.skel.includes(i) ? 'sk' : ''}" style="left:${nx}px;top:${low ? 28 : 17}px">${d.t}</span>`;
      });
      h += `</div>`;
    }
    {
      // each chord's guide tones, kept inside the chord's own width
      h += `<div class="g-row ${ui.g.guide ? '' : 'off'}" style="height: 26px"><span class="g-lab" style="top: 4px">GT</span>`;
      v.chords.forEach((c) => {
        const a = Math.max(c[1], geo.startB), b = Math.min(c[1] + c[2], geo.endB);
        if (b - a < 0.01) return;                                   // chord not on the tab
        const r = D.rootOf(c[0]), q = D.quality(c[0]), w = x(b) - x(a) - 8;
        const tones = D.GUIDE[q].map((i) => D.spell(r + i, cur.keyPc)).join(' · ');
        const txt = w > 12 * (c[0].length + tones.length) * 0.62 ? `${esc(c[0])}: ${tones}` : tones;   // narrow chord: tones only
        h += `<span class="g-gtbar" style="left:${x(a) + 4}px;max-width:${Math.max(w, 30)}px">${txt}</span>`;
      });
      h += `</div>`;
    }
    $('#gRows').innerHTML = h;
    let th = '';
    {
      const cols = v.chords.map((c, ci) => theory(c, ci, degs)).filter((t, ci) => Math.min(v.chords[ci][1] + v.chords[ci][2], geo.endB) - Math.max(v.chords[ci][1], geo.startB) > 0.01);
      th = `<div class="g-theory ${ui.g.theory ? '' : 'off'}" style="grid-template-columns: repeat(${cols.length}, minmax(0, 1fr))">${cols.map((t) => `<p><b>${esc(t.h)}</b> ${esc(t.t)}</p>`).join('')}</div>`;
    }
    if (g.contour) th = `<div class="g-contour pencil ${ui.contour ? '' : 'off'}">Contour: ${esc(g.contour)}</div>` + th;
    $('#gTheory').innerHTML = th;
  }

  const ORD = (s) => ({ '1': 'root', '3': '3rd', '♭3': '♭3rd', '5': '5th', '♭7': '♭7th', '7': '7th', '9': '9th', '♭9': '♭9', '♯9': '♯9', '11': '11th', '♯11': '♯11', '13': '13th', '♭13': '♭13', '6': '6th', '♭5': '♭5' }[s] || s);
  function theory(c, ci, degs) {
    const lick = cur.lick, v = cur.vd, g = lick.grammar;
    const a = c[1], b = c[1] + c[2];
    const inside = (i) => v.notes[i][1] >= a - 0.26 && v.notes[i][1] < b - 0.26;
    const sk = g.skel.filter(inside).map((i) => degs[i].t);
    const parts = [];
    if (sk.length) parts.push('Skeleton ' + sk.join(' → ') + '.');
    const cells = g.cells.filter(([x0, x1]) => inside(x1)).map(([x0, x1, dev]) => dev === 'mixed' ? null : `${dev} into the ${ORD(degs[x1].t)}`).filter(Boolean);
    if (cells.length) parts.push(cells.slice(0, 2).join('; ').replace(/^./, (m) => m.toUpperCase()) + '.');
    const arr = g.arrive.find((i) => Math.abs(v.notes[i][1] - a) < 0.76 && ci > 0);
    if (arr != null) parts.push(`Lands on the ${ORD(degs[arr].t)} at the change.`);
    const tens = [...new Set(g.skel.concat(v.notes.map((_, i) => i)).filter(inside).map((i) => degs[i].t).filter((t) => ['♭9', '♯9', '♯11', '♭13'].includes(t)))];
    if (tens.length) parts.push('Altered colour: ' + tens.join(', ') + '.');
    if (ci === v.chords.length - 1 && g.resolve != null && v.chords.length > 1) {
      if (g.resolve > 0.4) parts.push(`Resolution arrives ${g.resolve} beats late: the line keeps the old chord's tension past the downbeat.`);
      else if (g.resolve < -0.4) parts.push(`Resolves ${-g.resolve} beats early: the new chord is heard before it is played.`);
    }
    return { h: c[0], t: parts.join(' ') || 'Rest / sustain.' };
  }

  function drawCof() {
    const R = 50;
    const name = (pc) => D.spell(pc, pc);
    const minor = (pc) => D.spell(pc + 9, pc + 9) + 'm';
    $('#cof').innerHTML = `<svg viewBox="0 0 132 132" class="cof-bg"><circle cx="66" cy="66" r="65"/></svg>` +
      COF.map((pc, i) => { const a = i * Math.PI / 6; const on = pc === cur.keyPc; return `<button class="cof-k ${on ? 'on' : ''}" data-key="${pc}" style="left:${(66 + R * Math.sin(a)).toFixed(1)}px;top:${(66 - R * Math.cos(a)).toFixed(1)}px" aria-pressed="${on}" aria-label="Key ${name(pc)}">${name(pc)}</button>`; }).join('') +
      `<div class="cof-c"><span>${name(cur.keyPc)}</span><small>${minor(cur.keyPc)}</small></div>`;
  }

  // ---------- notes (pencil) ----------
  function sizeInk() {
    const cv = $('#ink');
    const dpr = window.devicePixelRatio || 1;
    cv.width = geo.W * dpr; cv.height = TAB_H * dpr;
    cv.style.width = geo.W + 'px'; cv.style.height = TAB_H + 'px';
    cv.classList.toggle('active', ui.tool !== 'none');
    $('#tab').classList.toggle('drawing', ui.tool !== 'none');
    $('#drawFlag').textContent = ui.tool === 'pen' ? 'Drawing · tap the pencil again to stop' : ui.tool === 'eraser' ? 'Erasing · tap the eraser again to stop' : '';
    drawInk();
  }
  function drawInk() {
    const cv = $('#ink'); if (!cv) return;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    if (!ui.notesOn) return;
    cur.strokes.forEach((s) => {
      g.strokeStyle = s.c; g.lineWidth = 2.4 * (window.devicePixelRatio || 1); g.lineCap = 'round'; g.lineJoin = 'round';
      if (s.p.length === 1) { g.fillStyle = s.c; g.beginPath(); g.arc(s.p[0][0] * cv.width, s.p[0][1] * cv.height, g.lineWidth, 0, 7); g.fill(); return; }
      g.beginPath(); s.p.forEach(([px, py], i) => { const X = px * cv.width, Y = py * cv.height; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke();
    });
  }
  function saveInk() { JBStore.put('notes', 'lick:' + cur.lick.id, cur.strokes).catch(() => {}); }

  // ---------- wiring ----------
  function setTempo(t) {
    cur.tempo = Math.max(40, Math.min(Math.max(260, cur.lick.tempo), Math.round(t)));
    $('#bpm').textContent = cur.tempo; $('#tempoR').value = cur.tempo;
    const a = (-135 + (cur.tempo - 40) / 260 * 270) * Math.PI / 180;
    const ln = $('#knobLine'); ln.setAttribute('x2', (26 + 13 * Math.sin(a)).toFixed(1)); ln.setAttribute('y2', (26 - 13 * Math.cos(a)).toFixed(1));
    saveProg(cur.lick.id, { tempo: cur.tempo });
    if (JBPlayer.playing) play();
  }
  function drawStamps() {
    const p = prog(cur.lick.id);
    $('#stamps').innerHTML = STAMPS.map((n, i) => `<button class="stamp-btn ${p.level === i + 1 ? 'on' : ''}" data-stamp="${i + 1}" style="transform: rotate(${i % 2 ? 3 : -3}deg)" aria-pressed="${p.level === i + 1}">${n}</button>`).join('') +
      `<button class="like ${p.like ? 'on' : ''}" id="like" aria-label="Like this lick" aria-pressed="${!!p.like}"><svg width="30" height="30" viewBox="0 0 24 24" fill="${p.like ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.5 3 4.5 6.8 4.5c2.2 0 3.6 1.3 4.2 2.4.6-1.1 2-2.4 4.2-2.4 3.8 0 5.9 4 4.4 7.3C19.5 16.4 12 21 12 21z"/></svg></button>`;
  }
  function play() {
    JBPlayer.prepare(cur.v);
    JBPlayer.play(cur.v, { tempo: cur.tempo, loop: ui.loop, countIn: ui.countIn, feel: cur.lick.feel, bpb: cur.lick.beatsPerBar });
    syncTransport();
  }
  function syncTransport() {
    const on = JBPlayer.playing;
    $('#tPlay').classList.toggle('down', on); $('#tPlay').classList.toggle('red', on);
    $('#playIcon').innerHTML = on ? '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>' : '<path d="M7 4l13 8-13 8z"/>';
    $('#tLoop').classList.toggle('down', ui.loop); $('#tLoop').classList.toggle('on', ui.loop);
    $('#tCount').classList.toggle('down', ui.countIn); $('#tCount').classList.toggle('on', ui.countIn);
    document.querySelectorAll('.track').forEach((b) => { const on2 = JBPlayer.tracks[b.dataset.track]; b.classList.toggle('on', on2); });
    ['lSkel', 'lCells', 'lContour'].forEach((id, i) => $('#' + id).classList.toggle('on', [ui.skel, ui.cells, ui.contour][i]));
    $('#pen').classList.toggle('on', ui.tool === 'pen'); $('#eraser').classList.toggle('on', ui.tool === 'eraser');
    document.querySelectorAll('.ink-dot').forEach((b) => b.classList.toggle('on', b.dataset.ink === ui.ink));
    $('#hideInk').textContent = ui.notesOn ? 'Hide notes' : 'Show notes';
    $('#penDot').style.background = ui.ink;
    $('#monBtn').textContent = 'Hear: ' + (JBInput.monitor ? 'ON' : 'OFF');
    $('#inBtn').textContent = JBInput.on ? 'Stop input' : 'Listen';
  }
  function wireLick() {
    const root = $('#lick');
    drawStamps();
    setTempo(cur.tempo);
    JBPlayer.onBeat = (b, countdown) => {
      const ph = $('#ph'), cd = $('#cd'); if (!ph) return;
      cd.textContent = countdown ? countdown : '';
      if (b == null) { ph.style.opacity = 0; document.querySelectorAll('.t-note.now').forEach((n) => n.classList.remove('now')); return; }
      const px = geo.x(b), sc = $('#tabScroll');
      ph.style.opacity = 0.85; ph.style.left = px + 'px';
      // a tab wider than the window glides along with the playhead, kept about a third of the way in
      if (sc.scrollWidth > sc.clientWidth + 2) sc.scrollLeft = Math.max(0, Math.min(sc.scrollWidth - sc.clientWidth, px - sc.clientWidth * 0.35));
      let k = -1; cur.v.notes.forEach((n, i) => { if (n[1] <= b + 0.02) k = i; });
      document.querySelectorAll('.t-note').forEach((n) => n.classList.toggle('now', +n.dataset.i === k && b - cur.v.notes[k][1] < cur.v.notes[k][2] + 0.1));
    };
    JBPlayer.onStop = () => { if ($('#tPlay')) syncTransport(); };
    root.addEventListener('click', (e) => {
      const t = e.target.closest('button, a');
      const menuWas = t && t.dataset.menu ? $('#' + t.dataset.menu).classList.contains('open') : false;
      document.querySelectorAll('.tool-menu.open').forEach((m) => m.classList.remove('open'));   // any tap closes an open menu
      if (!t) return;
      if (t.dataset.menu) { if (!menuWas) $('#' + t.dataset.menu).classList.add('open'); return; }
      const id = t.id;
      if (t.dataset.stamp) { const n = +t.dataset.stamp; saveProg(cur.lick.id, { level: prog(cur.lick.id).level === n ? n - 1 : n, key: cur.keyPc }); /* the key it was stamped in counts for tune coverage */ drawStamps(); }
      else if (id === 'like') { saveProg(cur.lick.id, { like: !prog(cur.lick.id).like }); drawStamps(); }
      else if (t.dataset.key) { cur.keyPc = +t.dataset.key; saveProg(cur.lick.id, { key: cur.keyPc }); const was = JBPlayer.playing; layout(); if (was) play(); }
      else if (t.dataset.g) { ui.g[t.dataset.g] = !ui.g[t.dataset.g]; if (t.dataset.g === 'beat') layout(); else drawGrammar(); }
      else if (t.dataset.heard) { ui.heard = t.dataset.heard === 'true'; drawGrammar(); }
      else if (t.dataset.track) { JBPlayer.setTrack(t.dataset.track, !JBPlayer.tracks[t.dataset.track]); }
      else if (t.dataset.tempo) { setTempo(t.dataset.tempo === 'orig' ? cur.lick.tempo : cur.tempo + +t.dataset.tempo); }
      else if (t.dataset.ink) { ui.ink = t.dataset.ink; ui.tool = 'pen'; sizeInk(); }
      else if (id === 'tPlay') { if (JBPlayer.playing) JBPlayer.stop(); else play(); }
      else if (id === 'tStop') JBPlayer.stop();
      else if (id === 'tStart') { if (JBPlayer.playing) play(); }
      else if (id === 'tLoop') { ui.loop = !ui.loop; JBPlayer.setLoop(ui.loop); }
      else if (id === 'tCount') ui.countIn = !ui.countIn;
      else if (id === 'lSkel') { ui.skel = !ui.skel; layout(); }
      else if (id === 'lCells') { ui.cells = !ui.cells; layout(); }
      else if (id === 'lContour') { ui.contour = !ui.contour; layout(); }
      else if (id === 'pen') { ui.tool = ui.tool === 'pen' ? 'none' : 'pen'; sizeInk(); }
      else if (id === 'eraser') { ui.tool = ui.tool === 'eraser' ? 'none' : 'eraser'; sizeInk(); }
      else if (id === 'clearInk') { if (cur.strokes.length && confirm('Clear all your notes on this lick?')) { cur.strokes = []; saveInk(); drawInk(); } }
      else if (id === 'hideInk') { ui.notesOn = !ui.notesOn; drawInk(); }
      else if (id === 'inBtn') { if (JBInput.on) JBInput.stop(); else JBInput.start($('#inWave'), $('#inLabel'), $('#inLevel')).then(syncTransport); if (!JBInput.on) $('#inLabel').textContent = 'Off'; }
      else if (id === 'monBtn') JBInput.setMonitor(!JBInput.monitor);
      syncTransport();
    });
    root.addEventListener('input', (e) => {
      if (e.target.id === 'inGain') { JBInput.setGain(+e.target.value); $('#inGainV').textContent = '×' + (+e.target.value).toFixed(1); JBStore.put('settings', 'inGain2', JBInput.gain).catch(() => {}); return; }
      const r = e.target.closest('[data-vol]'); if (!r) return;
      JBPlayer.setVol(r.dataset.vol, +r.value);
      JBStore.put('settings', 'mix2', JBPlayer.vol).catch(() => {});
    });
    JBInput.onFeedback = () => { if ($('#tPlay')) syncTransport(); };
    JBInput.onGain = (g) => { const r = $('#inGain'); if (r) { r.value = g; $('#inGainV').textContent = '×' + g.toFixed(1); } JBStore.put('settings', 'inGain2', g).catch(() => {}); };
    $('#tempoR').addEventListener('change', (e) => setTempo(+e.target.value));
    $('#tempoR').addEventListener('input', (e) => { $('#bpm').textContent = e.target.value; });
    // pencil
    const cv = $('#ink');
    let stroke = null;
    const pt = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    cv.addEventListener('pointerdown', (e) => {
      if (ui.tool === 'none') return;
      cv.setPointerCapture(e.pointerId);
      if (ui.tool === 'pen') { stroke = { c: ui.ink, p: [pt(e)] }; cur.strokes.push(stroke); ui.notesOn = true; }
      else stroke = { erase: true };
    });
    cv.addEventListener('pointermove', (e) => {
      if (!stroke) return;
      const p = pt(e);
      if (stroke.erase) {
        const before = cur.strokes.length;
        cur.strokes = cur.strokes.filter((s) => !s.p.some(([a, b]) => Math.hypot((a - p[0]) * cv.clientWidth, (b - p[1]) * cv.clientHeight) < 14));
        if (cur.strokes.length !== before) drawInk();
      } else { stroke.p.push(p); drawInk(); }
    });
    const end = () => { if (stroke) { stroke = null; saveInk(); } };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    // iPad Safari can still take a finger drag inside a scrolling panel as a scroll: block it while drawing
    const hold = (e) => { if (ui.tool !== 'none') e.preventDefault(); };
    cv.addEventListener('touchstart', hold, { passive: false }); cv.addEventListener('touchmove', hold, { passive: false });
    window.addEventListener('resize', onResize);
    // the page scrollbar can appear after the first layout and narrow the panel: lay out again when it does
    if (window.ResizeObserver) { ro = new ResizeObserver(() => { const s = $('#tabScroll'); if (s && geo && Math.abs(s.clientWidth - geo.cw) > 1) layout(); }); ro.observe($('#tabScroll')); }
    // the grammar rows follow the tab when it scrolls sideways
    const ts = $('#tabScroll'), gs = $('#gScroll');
    ts.addEventListener('scroll', () => { if (gs.scrollLeft !== ts.scrollLeft) gs.scrollLeft = ts.scrollLeft; }, { passive: true });
    gs.addEventListener('scroll', () => { if (ts.scrollLeft !== gs.scrollLeft) ts.scrollLeft = gs.scrollLeft; }, { passive: true });
    syncTransport();
  }
  let ro = null;
  function onResize() { if (cur && $('#tabIn')) layout(); }

  function leave() {
    if (window.JBPlayer) JBPlayer.stop();
    if (window.JBInput) JBInput.stop();
    window.removeEventListener('resize', onResize);
    if (ro) { ro.disconnect(); ro = null; }
    if (window.JBPlayer) { JBPlayer.onBeat = null; JBPlayer.onStop = null; }
  }

  window.JBLicks = { renderLibrary, mountLibrary, renderLick, mountLick, leave };
})();
