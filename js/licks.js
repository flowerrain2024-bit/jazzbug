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
  async function mountLibrary() {
    const root = $('#shelf');
    let data;
    try { [data] = await Promise.all([D.licks(), loadProgress()]); } catch (e) { root.innerHTML = `<p class="readout">Could not load the licks: ${esc(e.message)}</p>`; return; }
    const all = data.licks;
    const players = new Set(all.map((l) => l.performer));
    root.innerHTML = `
      <div class="shelf-head">
        <div><h1 class="page-title">The Lick Shelf</h1>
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
        <select class="key-btn" id="struct"><option value="all">All structures</option>${structs.map((s) => `<option value="${s}" ${lib.struct === s ? 'selected' : ''}>${D.STRUCTURES[s]} (${all.filter((l) => l.structure === s).length})</option>`).join('')}</select>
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
      $('#more').hidden = list.length <= lib.show;
      $('#more').textContent = `More tapes (${list.length - lib.show} left)`;
    };
    root.addEventListener('click', (e) => {
      const f = e.target.closest('[data-fam]'), s = e.target.closest('[data-status]');
      if (f) { lib.fam = f.dataset.fam; lib.struct = 'all'; lib.show = 48; draw(); }
      if (s) { lib.status = s.dataset.status; lib.show = 48; draw(); }
      if (e.target.id === 'more') { lib.show += 48; draw(); }
    });
    root.addEventListener('change', (e) => { if (e.target.id === 'struct') { lib.struct = e.target.value; lib.show = 48; draw(); } });
    $('#q').addEventListener('input', (e) => { lib.q = e.target.value; lib.show = 48; draw(); });
    draw();
  }

  // =====================================================================================
  // Lick page
  const COF = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
  const ui = { skel: true, cells: true, rhythm: false, contour: false, g: { beat: true, deg: true, guide: true, theory: true }, heard: true, tool: 'none', ink: '#55504A', notesOn: true, loop: true, countIn: true };
  let cur = null;   // {lick, v, keyPc, tempo, strokes}

  function renderLick() { return `<div class="lick" id="lick"><div class="loading pencil">Loading…</div></div>`; }

  async function mountLick(id) {
    const root = $('#lick');
    let data;
    try { [data] = await Promise.all([D.licks(), loadProgress()]); } catch (e) { root.innerHTML = `<p class="readout">${esc(e.message)}</p>`; return; }
    const lick = data.byId[id];
    if (!lick) { root.innerHTML = `<p class="readout">This lick is not in the library any more. <a href="#/licks">Back to the shelf</a></p>`; return; }
    const p = prog(id);
    const orig = D.rootOf(lick.key);
    cur = { lick, keyPc: p.key != null ? p.key : orig, tempo: p.tempo || Math.min(lick.tempo, 120), strokes: [] };
    try { cur.strokes = (await JBStore.get('notes', 'lick:' + id)) || []; } catch (e) {}
    const fam = D.FAMILIES[lick.family];
    const list = data.licks.filter((l) => l.structure === lick.structure);
    const pos = list.indexOf(lick);
    const prev = list[(pos - 1 + list.length) % list.length], next = list[(pos + 1) % list.length];
    root.innerHTML = `
      <section class="lk-head">
        <div style="min-width: 0">
          <div class="lk-kicker"><span class="sw" style="background:${fam.color}"></span><span>${esc(fam.name)} · ${esc(D.STRUCTURES[lick.structure])} · ${esc(lick.variant)}</span><span class="dim">· Level ${D.LEVEL_DOTS[lick.level]} ${lick.level}</span></div>
          <h1 class="lk-title">${esc(D.title(lick))}</h1>
          <p class="lk-sub"><b class="real">REAL SOLO</b> · ${esc(lick.performer)}, <i>${esc(lick.tune)}</i> · ${esc(D.INSTR[lick.instrument] || lick.instrument)}${lick.year ? ', ' + lick.year : ''} · original key ${lick.keyName}<span id="shownIn"></span>${lick.octaveShift ? ' · moved ' + (lick.octaveShift > 0 ? 'up' : 'down') + ' an octave for guitar' : ''}</p>
        </div>
        <div class="lk-right">
          <div class="row" style="gap: 6px; justify-content: flex-end">
            <a class="key-btn small" href="#/lick/${encodeURIComponent(prev.id)}" aria-label="Previous lick">◀</a>
            <span class="label">${pos + 1} / ${list.length}</span>
            <a class="key-btn small" href="#/lick/${encodeURIComponent(next.id)}" aria-label="Next lick">▶</a>
            <a class="key-btn small" href="#/licks">Shelf</a>
          </div>
          <span class="label">Stamp your progress</span>
          <div class="row" style="gap: 8px" id="stamps"></div>
        </div>
      </section>
      <section class="lk-tab" id="tab" aria-label="Tab with analysis"><div class="tab-in" id="tabIn"></div><canvas id="ink" class="ink"></canvas></section>
      <section class="lk-gram" aria-label="Grammar">
        <div class="gram-bar"><span class="label">Grammar · show / hide</span><span id="gToggles"></span><span class="divider"></span><span class="label">Degrees vs</span><span id="degModes"></span></div>
        <div id="gRows"></div>
      </section>
      <div class="lk-layers">
        <span class="label">Layers</span>
        <button class="chip red-line" id="lSkel">Skeleton · red pencil</button>
        <button class="chip blue-line" id="lCells">Cells · blue pencil</button>
        <button class="chip" id="lRhythm">Rhythm</button>
        <button class="chip" id="lContour">Contour</button>
        <span id="layerInfo" class="pencil" style="font-size: 19px"></span>
        <span style="flex: 1"></span>
        <div role="toolbar" aria-label="My notes" class="row" style="gap: 6px">
          <span class="label">My notes</span>
          <button class="icon-btn" id="pen" aria-label="Pencil"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/></svg></button>
          ${[['#55504A', 'Graphite pencil'], ['#B3261E', 'Red pencil'], ['#26427C', 'Blue pencil']].map(([c, n]) => `<button class="ink-dot" data-ink="${c}" aria-label="${n}"><span style="background:${c}"></span></button>`).join('')}
          <button class="icon-btn" id="eraser" aria-label="Eraser"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8 20h12"/><path d="M3 15l9-9 6 6-7 7H7z"/></svg></button>
          <button class="key-btn small" id="clearInk">Clear</button>
          <button class="key-btn small" id="hideInk">Hide notes</button>
        </div>
      </div>
      <div class="lk-bottom">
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
              ${['guitar', 'piano', 'bass', 'drums'].map((t) => `<button class="track" data-track="${t}"><span class="led"></span>${t}</button>`).join('')}
            </div>
          </footer>
          <section class="input-strip" aria-label="Guitar input">
            <div style="flex: none; width: 190px"><div class="in-k">INPUT · iRIG 2</div><div class="in-s" id="inLabel">Off</div></div>
            <canvas id="inWave" width="800" height="44" aria-label="Live input waveform"></canvas>
            <span class="mono" id="inLevel" style="width: 64px">— dB</span>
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
  let geo = null;
  function layout() {
    const { lick } = cur;
    cur.v = D.view(lick, cur.keyPc);
    const v = cur.v, bpb = lick.beatsPerBar;
    const first = Math.min(...v.notes.map((n) => n[1]));
    const barStart = Math.floor(first / bpb) * bpb;
    // a pickup is drawn from just before its first note, not from the start of its (mostly empty) bar
    const startB = first < 0 ? Math.max(barStart, Math.floor(first * 2) / 2 - 0.5) : barStart;
    const endN = Math.max(...v.notes.map((n) => n[1] + n[2]), ...v.chords.map((c) => c[1] + c[2]));
    const endB = Math.max(barStart + bpb, Math.ceil((endN - 0.05) / bpb) * bpb);
    const tab = $('#tabIn');
    const W = tab.clientWidth, L = 34;
    const x = (b) => L + 12 + (b - startB) / (endB - startB) * (W - L - 24);
    geo = { x, startB, endB, W, bpb };
    const minGap = Math.min(...v.notes.slice(1).map((n, i) => x(n[1]) - x(v.notes[i][1])));
    const small = minGap < 24;
    const T0 = 92, SG = 24;
    const g = lick.grammar;
    let h = '';
    v.chords.forEach((c) => { h += `<span class="t-chord" style="left:${x(Math.max(c[1], startB)) - 4}px">${esc(c[0])}</span>`; });
    if (ui.cells) g.cells.forEach(([a, b, dev]) => {
      const l = x(v.notes[a][1]) - 10, w = x(v.notes[b][1]) - x(v.notes[a][1]) + 20;
      h += `<div class="bracket" style="left:${l}px;width:${w}px"></div><div class="bracket-t" style="left:${l}px;width:${w}px">${esc(dev)}</div>`;
    });
    h += `<div class="tab-letters">T<br>A<br>B</div>`;
    for (let s = 0; s < 6; s++) h += `<div class="string" style="top:${T0 + s * SG}px"></div>`;
    for (let b = barStart; b <= endB; b += bpb) if (b >= startB) h += `<div class="barline" style="left:${x(b) - 1}px"></div>`;
    for (let b = Math.ceil(startB); b < endB; b++) if (D.mod(b, bpb)) h += `<div class="beattick" style="left:${x(b)}px"></div>`;
    if (ui.contour) {
      const ps = v.notes.map((n) => n[0]), lo = Math.min(...ps), hi = Math.max(...ps);
      const pts = v.notes.map((n) => `${x(n[1]).toFixed(1)},${(T0 + 5 * SG - (n[0] - lo) / Math.max(1, hi - lo) * 5 * SG).toFixed(1)}`).join(' ');
      h += `<svg class="contour" viewBox="0 0 ${W} 260" preserveAspectRatio="none"><polyline points="${pts}" /></svg>`;
    }
    v.notes.forEach((n, i) => {
      const [s, f] = v.gtr[i];
      const top = T0 + (s - 1) * SG;
      const off = ui.rhythm && Math.abs(n[1] - Math.round(n[1])) > 0.1;
      h += `<span class="t-note ${small ? 'small' : ''} ${off ? 'off' : ''}" data-i="${i}" style="left:${x(n[1])}px;top:${top}px">${f}</span>`;
      if (ui.skel && g.skel.includes(i)) h += `<span class="ring" style="left:${x(n[1])}px;top:${top}px"></span>`;
    });
    h += `<div class="playhead" id="ph" style="left:${x(startB)}px; opacity: 0"></div>`;
    h += `<div class="countdown" id="cd"></div>`;
    tab.innerHTML = h;
    // shown-in key
    $('#shownIn').textContent = cur.keyPc !== D.rootOf(lick.key) ? ', shown in ' + D.spell(cur.keyPc, cur.keyPc) : '';
    drawGrammar();
    drawCof();
    sizeInk();
    $('#layerInfo').textContent = ui.rhythm ? rhythmText() : ui.contour ? 'Contour: ' + g.contour : '';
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
    const v = cur.v, lick = cur.lick, res = lick.grammar.resolve;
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
    return cur.v.notes.map((n) => {
      const s = segs.find((x) => n[1] >= x.a - 1e-6 && n[1] < x.b) || (n[1] < segs[0].a ? segs[0] : segs[segs.length - 1]);
      const r = D.rootOf(s.name), q = D.quality(s.name);
      const off = D.mod(n[0] - r, 12);
      return { t: D.degree(off, q), ct: D.CT[q].includes(off), guide: D.GUIDE[q].includes(off) };
    });
  }

  function drawGrammar() {
    const { x } = geo, lick = cur.lick, v = cur.v, g = lick.grammar, bpb = lick.beatsPerBar;
    $('#gToggles').innerHTML = [['beat', 'Beats'], ['deg', 'Degrees'], ['guide', 'Guide tones'], ['theory', 'Theory']]
      .map(([k, n]) => `<button class="chip small ${ui.g[k] ? 'on' : ''}" data-g="${k}">${n}</button>`).join('');
    $('#degModes').innerHTML = [[true, 'Heard chord'], [false, 'Written chord']]
      .map(([k, n]) => `<button class="chip small blue ${ui.heard === k ? 'on' : ''}" data-heard="${k}">${n}</button>`).join('');
    const segs = heardChords(), degs = degreesFor(segs);
    let h = '';
    if (ui.g.beat) {
      h += `<div class="g-row" style="height: 26px"><span class="g-lab">BEAT</span>`;
      v.notes.forEach((n) => { const [t, strong] = beatName(n[1], bpb); h += `<span class="g-beat ${strong ? 'strong' : ''}" style="left:${x(n[1])}px">${t}</span>`; });
      h += `</div>`;
    }
    if (ui.g.deg) {
      h += `<div class="g-row" style="height: 58px"><span class="g-lab" style="top: 22px">DEG</span>`;
      segs.forEach((s) => { const a = Math.max(s.a, geo.startB), b = Math.min(s.b, geo.endB); if (b > a) h += `<span class="g-seg ${s.heard ? 'heard' : ''}" style="left:${x(a)}px;width:${x(b) - x(a)}px">${esc(s.heard ? s.note : (ui.heard ? 'heard as ' : 'written ') + s.name)}</span>`; });
      let lastX = -99, low = false;
      degs.forEach((d, i) => {
        const nx = x(v.notes[i][1]);
        low = nx - lastX < 26 ? !low : false; // stagger crowded degrees on two lines
        lastX = nx;
        h += `<span class="g-deg ${d.ct ? 'ct' : ''} ${g.skel.includes(i) ? 'sk' : ''}" style="left:${nx}px;top:${low ? 33 : 19}px">${d.t}</span>`;
      });
      h += `</div>`;
    }
    if (ui.g.guide) {
      h += `<div class="g-row" style="height: 54px"><span class="g-lab" style="top: 8px">GT</span>`;
      v.chords.forEach((c) => {
        const r = D.rootOf(c[0]), q = D.quality(c[0]);
        h += `<span class="g-gtbar" style="left:${x(Math.max(c[1], geo.startB)) + 4}px">${esc(c[0])}: ${D.GUIDE[q].map((i) => D.spell(r + i, cur.keyPc)).join(' · ')}</span>`;
      });
      g.skel.forEach((i) => { if (degs[i].guide) h += `<span class="g-hit" style="left:${x(v.notes[i][1])}px">${D.spell(v.notes[i][0], cur.keyPc)} = ${degs[i].t}</span>`; });
      h += `</div>`;
    }
    if (ui.g.theory) {
      const cols = v.chords.map((c, ci) => theory(c, ci, degs));
      h += `<div class="g-theory" style="grid-template-columns: repeat(${cols.length}, minmax(0, 1fr))">${cols.map((t) => `<p><b>${esc(t.h)}</b> ${esc(t.t)}</p>`).join('')}</div>`;
    }
    $('#gRows').innerHTML = h;
  }

  const ORD = (s) => ({ '1': 'root', '3': '3rd', '♭3': '♭3rd', '5': '5th', '♭7': '♭7th', '7': '7th', '9': '9th', '♭9': '♭9', '♯9': '♯9', '11': '11th', '♯11': '♯11', '13': '13th', '♭13': '♭13', '6': '6th', '♭5': '♭5' }[s] || s);
  function theory(c, ci, degs) {
    const lick = cur.lick, v = cur.v, g = lick.grammar;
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
    const tab = $('#tab'), cv = $('#ink');
    const dpr = window.devicePixelRatio || 1;
    cv.width = tab.clientWidth * dpr; cv.height = tab.clientHeight * dpr;
    cv.style.width = tab.clientWidth + 'px'; cv.style.height = tab.clientHeight + 'px';
    cv.classList.toggle('active', ui.tool !== 'none');
    drawInk();
  }
  function drawInk() {
    const cv = $('#ink'); if (!cv) return;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    if (!ui.notesOn) return;
    cur.strokes.forEach((s) => {
      g.strokeStyle = s.c; g.lineWidth = 2.4 * (window.devicePixelRatio || 1); g.lineCap = 'round'; g.lineJoin = 'round';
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
      `<button class="like ${p.like ? 'on' : ''}" id="like" aria-label="Like this lick" aria-pressed="${!!p.like}"><svg width="20" height="20" viewBox="0 0 24 24" fill="${p.like ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.5 3 4.5 6.8 4.5c2.2 0 3.6 1.3 4.2 2.4.6-1.1 2-2.4 4.2-2.4 3.8 0 5.9 4 4.4 7.3C19.5 16.4 12 21 12 21z"/></svg></button>`;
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
    ['lSkel', 'lCells', 'lRhythm', 'lContour'].forEach((id, i) => $('#' + id).classList.toggle('on', [ui.skel, ui.cells, ui.rhythm, ui.contour][i]));
    $('#pen').classList.toggle('on', ui.tool === 'pen'); $('#eraser').classList.toggle('on', ui.tool === 'eraser');
    document.querySelectorAll('.ink-dot').forEach((b) => b.classList.toggle('on', b.dataset.ink === ui.ink));
    $('#hideInk').textContent = ui.notesOn ? 'Hide notes' : 'Show notes';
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
      ph.style.opacity = 0.85; ph.style.left = geo.x(b) + 'px';
      let k = -1; cur.v.notes.forEach((n, i) => { if (n[1] <= b + 0.02) k = i; });
      document.querySelectorAll('.t-note').forEach((n) => n.classList.toggle('now', +n.dataset.i === k && b - cur.v.notes[k][1] < cur.v.notes[k][2] + 0.1));
    };
    JBPlayer.onStop = () => { if ($('#tPlay')) syncTransport(); };
    root.addEventListener('click', (e) => {
      const t = e.target.closest('button, a'); if (!t) return;
      const id = t.id;
      if (t.dataset.stamp) { const n = +t.dataset.stamp; saveProg(cur.lick.id, { level: prog(cur.lick.id).level === n ? n - 1 : n }); drawStamps(); }
      else if (id === 'like') { saveProg(cur.lick.id, { like: !prog(cur.lick.id).like }); drawStamps(); }
      else if (t.dataset.key) { cur.keyPc = +t.dataset.key; saveProg(cur.lick.id, { key: cur.keyPc }); const was = JBPlayer.playing; layout(); if (was) play(); }
      else if (t.dataset.g) { ui.g[t.dataset.g] = !ui.g[t.dataset.g]; drawGrammar(); }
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
      else if (id === 'lRhythm') { ui.rhythm = !ui.rhythm; layout(); }
      else if (id === 'lContour') { ui.contour = !ui.contour; layout(); }
      else if (id === 'pen') { ui.tool = ui.tool === 'pen' ? 'none' : 'pen'; sizeInk(); }
      else if (id === 'eraser') { ui.tool = ui.tool === 'eraser' ? 'none' : 'eraser'; sizeInk(); }
      else if (id === 'clearInk') { if (cur.strokes.length && confirm('Clear all your notes on this lick?')) { cur.strokes = []; saveInk(); drawInk(); } }
      else if (id === 'hideInk') { ui.notesOn = !ui.notesOn; drawInk(); }
      else if (id === 'inBtn') { if (JBInput.on) JBInput.stop(); else JBInput.start($('#inWave'), $('#inLabel'), $('#inLevel')).then(syncTransport); if (!JBInput.on) $('#inLabel').textContent = 'Off'; }
      else if (id === 'monBtn') JBInput.setMonitor(!JBInput.monitor);
      syncTransport();
    });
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
    window.addEventListener('resize', onResize);
    syncTransport();
  }
  function onResize() { if (cur && $('#tabIn')) layout(); }

  function leave() {
    if (window.JBPlayer) JBPlayer.stop();
    if (window.JBInput) JBInput.stop();
    window.removeEventListener('resize', onResize);
    if (window.JBPlayer) { JBPlayer.onBeat = null; JBPlayer.onStop = null; }
  }

  window.JBLicks = { renderLibrary, mountLibrary, renderLick, mountLick, leave };
})();
