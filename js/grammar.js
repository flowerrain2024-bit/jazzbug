// Grammar cards: one index card per connection device and per landing note, with real licks and generated exercises.
(function () {
  'use strict';
  const D = window.JBData, P = window.JBPhrase;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CAP = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const STAMPS = ['PLAYED', 'CAN PLAY', 'ANY KEY', 'OWN IT'];
  const NAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  const DEVICES = {
    'scale step': 'Walk to the target through the scale, a step at a time.',
    'arpeggio': 'Climb or fall through chord tones in thirds.',
    'triad': 'Outline three notes of one plain triad inside the chord.',
    'chromatic passing': 'Fill the last whole step with the note in between.',
    'enclosure': 'Play one neighbour above and one below, then the target.',
    'neighbor': 'Leave the target by a step and come straight back.',
    'approach from below': 'Slide into the target from a half step under it.',
    'digital pattern': 'A four-note cell such as 1–2–3–5, moved to fit the chord.',
    'leap + step back': 'Jump a fourth or more, then step back the other way.',
    'repeated note': 'Stay on one note and let the rhythm do the work.'
  };
  const LANDINGS = {
    'land on the 3rd': { text: 'The 3rd on the change says the new chord out loud.', deg: ['3', 'b3'], land: (q) => (q === 'maj' || q === 'dom' ? 4 : q === 'sus' ? 5 : 3) },
    'land on the 7th': { text: 'The 7th on the change leans forward to the next chord.', deg: ['7', 'b7', 'bb7'], land: (q, s) => (/^[A-G][b#♭♯]?(m?6|m69|69)/.test(s) || q === 'dim' ? 9 : q === 'maj' ? 11 : 10) },
    'land on the 5th': { text: 'The 5th on the change is stable and leaves room to go on.', deg: ['5', 'b5'], land: (q) => (q === 'hd' || q === 'dim' ? 6 : 7) },
    'land on the 9th': { text: 'The 9th on the change adds colour without a clash.', deg: ['9', 'b9'], land: (q, s) => (q === 'dom' && /9|13|alt/.test(s) && /[♭b♯#]/.test(s.slice(1)) ? 1 : 2) },
    'land on the root': { text: 'The root on the change closes the sentence.', deg: ['1'], land: () => 0 },
    'land early': { text: 'Reach the new chord half a beat before the band does.', res: (r) => r != null && r <= -0.4, timing: 'early' },
    'land late': { text: 'Hold the old chord over the bar line and resolve a beat later.', res: (r) => r != null && r >= 0.9 && r <= 2, timing: 'late' }
  };
  // one short progression per structure, written in C
  const CHANGES = {
    'ii-V-I': 'Dm7|G7|Cmaj7|Cmaj7', 'ii-V-i': 'Dm7b5|G7b9|Cm6|Cm6', 'iiV-chain': 'Em7 A7|Dm7 G7|Cmaj7|Cmaj7', 'iiV-shift': 'Ebm7 Ab7|Dm7 G7|Cmaj7|Cmaj7',
    'sec-dom': 'Cmaj7|A7b9|Dm7|G7', 'dom-chain': 'E7|A7|D7|G7', 'tritone': 'Dm7|Db7|Cmaj7|Cmaj7', 'turnaround': 'Cmaj7 Am7|Dm7 G7|Cmaj7 Am7|Dm7 G7',
    'pass-dim': 'Cmaj7 C#dim7|Dm7 G7|Cmaj7|Cmaj7', 'iv-motion': 'C7|C7|F7|F7', 'borrowed': 'Fm7|Bb7|Cmaj7|Cmaj7', 'key-shift': 'Cmaj7|Bbm7 Eb7|Abmaj7|Abmaj7',
    'static': 'Dm7|Dm7|Dm7|Dm7', 'blues': 'C7|F7|C7|Gm7 C7'
  };
  const MIX = ['arpeggio', 'scale step', 'enclosure', 'chromatic passing', 'digital pattern', 'neighbor'];
  const all = Object.keys(DEVICES);
  const slug = (s) => s.replace(/ \+ /g, '-').replace(/ /g, '-');
  const names = all.concat(Object.keys(LANDINGS)), bySlug = {};
  names.forEach((n) => { bySlug[slug(n)] = n; });

  let data = null, progress = {}, st = null;
  const pid = (name) => 'grammar:' + slug(name);
  const level = (id) => (progress[id] || { level: 0 }).level || 0;
  async function load() {
    data = await D.masters(); P.learn(data.licks);
    progress = {};
    try { (await JBStore.entries('progress')).forEach(([k, v]) => { progress[k] = v; }); } catch (e) {}
  }
  const uses = (name) => {
    const L = LANDINGS[name];
    return data.licks.filter((l) => (L ? (L.res ? L.res(l.grammar.resolve) : l.grammar.arrive.some((i) => L.deg.includes(l.grammar.deg[i]))) : l.grammar.cells.some((c) => c[2] === name)));
  };

  // ---------- the drawer ----------
  function renderDrawer() { return '<div class="gr-pg" id="grPg"><div class="loading pencil">Loading the cards…</div></div>'; }
  async function mountDrawer() {
    const root = $('#grPg');
    try { await load(); } catch (e) { root.innerHTML = `<p class="readout">${esc(e.message)}</p>`; return; }
    if (!document.body.contains(root)) return;
    const card = (name) => {
      const u = uses(name), mine = u.filter((l) => level(l.id)).length, lv = level(pid(name));
      return `<a class="ix" href="#/grammar/${slug(name)}"><span class="ix-h">${esc(CAP(name))}</span><span class="ix-t">${esc(DEVICES[name] || LANDINGS[name].text)}</span>
        <span class="ix-n">In ${u.length} licks${mine ? ` · ${mine} of yours` : ''}</span>${lv ? `<span class="ix-st">${STAMPS[lv - 1]}</span>` : ''}</a>`;
    };
    root.innerHTML = `<h1 class="page-title">Grammar Cards</h1>
      <p class="sub">The parts every phrase is made of: how a line moves, and where it lands</p>
      <h2 class="gr-h">Moving · ${all.length} connections</h2><div class="ix-grid">${all.map(card).join('')}</div>
      <h2 class="gr-h">Landing · ${names.length - all.length} arrivals at a chord change</h2><div class="ix-grid">${Object.keys(LANDINGS).map(card).join('')}</div>`;
  }

  // ---------- one card ----------
  function renderCard() { return '<div class="tune" id="gram"><div class="loading pencil">Loading…</div></div>'; }
  async function mountCard(arg) {
    const root = $('#gram'), name = bySlug[arg];
    if (!name) { root.innerHTML = '<p class="readout">No such card. <a href="#/grammar">Back to the cards</a></p>'; return; }
    let saved = null;
    try { await load(); saved = await JBStore.get('settings', 'grammar'); } catch (e) { if (!data) { root.innerHTML = `<p class="readout">${esc(e.message)}</p>`; return; } }
    try { const mix = await JBStore.get('settings', 'mix2'); if (mix) Object.assign(JBPlayer.vol, mix); } catch (e) {}
    try { const ig = await JBStore.get('settings', 'inGain2'); if (ig) JBInput.gain = Math.min(5, ig); } catch (e) {}
    if (!document.body.contains(root)) return;
    const land = LANDINGS[name] || null, i = names.indexOf(name);
    st = { name, land, step: 1, struct: 'ii-V-I', keyPc: 0, tempo: 100, countIn: true, loop: null, page: 0, seed: 1 + Math.floor(Math.random() * 1e6), pick: 0, pass: 1 };
    if (saved) ['struct', 'keyPc', 'tempo'].forEach((k) => { if (saved[k] != null) st[k] = saved[k]; });
    if (!CHANGES[st.struct] || (land && st.struct === 'static')) st.struct = 'ii-V-I';
    const steps = land ? ['Real licks', 'Drill'] : ['Real licks', 'Drill', 'Swap', 'Build'];
    root.innerHTML = `<div class="tn-main" id="tnMain">
        <section class="tn-head"><div style="min-width: 0">
            <div class="lk-kicker"><span>Grammar card · ${land ? 'landing' : 'moving'} · in ${uses(name).length} licks</span></div>
            <h1 class="tn-title">${esc(CAP(name))}</h1><p class="lk-sub">${esc(DEVICES[name] || land.text)}</p></div>
          <div class="lk-right"><div class="row" style="gap: 6px; justify-content: flex-end">
              <a class="key-btn small" href="#/grammar/${slug(names[(i + names.length - 1) % names.length])}" aria-label="Previous card">◀</a><span class="label">${i + 1} / ${names.length}</span>
              <a class="key-btn small" href="#/grammar/${slug(names[(i + 1) % names.length])}" aria-label="Next card">▶</a><a class="key-btn small" href="#/grammar">All cards</a></div>
            <div class="row" style="gap: 8px" id="stamps"></div></div></section>
        <div class="tn-tabs" role="tablist" aria-label="Exercise">${steps.map((s, k) => `<button role="tab" data-step="${k + 1}">${k + 1} · ${s}</button>`).join('')}</div>
        <div class="tn-body"><section class="chart" id="chart" aria-label="Exercise"></section><aside class="tn-side" id="side"></aside></div>
      </div>${JBTunes.transport({ note: 'Medium Swing', reset: 100, count: 'Time' })}`;
    $('.mix-g').hidden = false;
    JBPlayer.load(); wire(); stamps(); fresh(); draw();
  }
  function save() { JBStore.put('settings', 'grammar', { struct: st.struct, keyPc: st.keyPc, tempo: st.tempo }).catch(() => {}); }
  function stamps() {
    const lv = level(pid(st.name));
    $('#stamps').innerHTML = STAMPS.map((n, i) => `<button class="stamp-btn ${lv === i + 1 ? 'on' : ''}" data-stamp="${i + 1}" style="transform: rotate(${i % 2 ? 3 : -3}deg)" aria-pressed="${lv === i + 1}">${n}</button>`).join('');
  }

  // ---------- the lines ----------
  function changes() {
    const out = [];
    CHANGES[st.struct].split('|').forEach((bar, i) => { const c = bar.split(' '); c.forEach((x, j) => out.push([D.transposeChord(x, st.keyPc, st.struct === 'ii-V-i' ? st.keyPc + 3 : st.keyPc), i * 4 + j * 4 / c.length, 4 / c.length])); });
    return out;
  }
  const degAt = (m, sym) => D.degree(D.mod(m - D.rootOf(sym), 12), D.quality(sym));
  const pack = (notes, chords, extra) => Object.assign({ notes, chords, bpb: 4, end: Math.ceil(Math.max(...chords.map((c) => c[1] + c[2])) / 4 - 0.01) * 4, choruses: [0], feel: 'SWING', labels: [] }, extra);

  // 1: real licks side by side, two bars each, all in the same key; the notes in question are blue
  function realLine() {
    const pool = uses(st.name).filter((l) => l.beatsPerBar === 4 && l.clarity >= 0.8);
    const cands = [], seen = new Set();
    pool.forEach((l) => {
      const v = D.view(l, st.keyPc), pos = JBRhythm.simplify(v.notes), g = l.grammar;
      const spans = st.land ? g.arrive.filter((i) => st.land.res || st.land.deg.includes(g.deg[i])).map((i) => [i, i]) : g.cells.filter((c) => c[2] === st.name && c[1] - c[0] >= 1 && c[1] - c[0] <= 5);
      for (const [a, b] of spans) {
        const w = Math.max(0, Math.floor((pos[b] + 1e-6) / 4) * 4 - 4), from = pos[a] >= w - 1e-6 ? w : null; if (from == null || seen.has(l.performer)) continue;
        const inside = pos.map((p, i) => i).filter((i) => pos[i] >= from - 1e-6 && pos[i] < from + 8 - 1e-6); if (inside.length < 5) continue;
        seen.add(l.performer); cands.push({ l, v, pos, from, a, b, inside }); break;
      }
    });
    const n = Math.min(4, cands.length), notes = [], chords = [], labels = [], picked = [];
    for (let k = 0; k < n; k++) {
      const x = cands[(st.page * 4 + k) % cands.length], off = k * 8 - x.from; picked.push(x);
      x.inside.forEach((i) => { const m = x.v.notes[i], mark = i >= x.a && i <= x.b; notes.push([m[0], x.pos[i] + off, Math.min(m[2], k * 8 + 8 - x.pos[i] - off), x.v.gtr[i][0], x.v.gtr[i][1], mark ? 1 : 0]); });
      const cs = x.v.chords.filter((c) => c[1] < x.from + 8 && c[1] + c[2] > x.from).map((c) => [c[0], Math.max(c[1], x.from) + off, 0]);
      if (!cs.length) cs.push([x.v.chords[x.v.chords.length - 1][0], k * 8, 0]);
      cs[0][1] = k * 8; cs.forEach((c, i) => { c[2] = (i + 1 < cs.length ? cs[i + 1][1] : k * 8 + 8) - c[1]; chords.push(c); });
      x.inside.filter((i) => i === x.b).forEach((i) => labels.push([x.pos[i] + off, degAt(x.v.notes[i][0], P.chordAt(cs, x.pos[i] + off + 0.01)[0]), 'deg']));
    }
    st.real = picked; st.more = cands.length > 4;
    return n ? pack(notes, chords, { labels }) : null;
  }
  // red = the skeleton; on a landing card only the landing notes
  function mark(r, chords, pts) {
    const f = P.finger(r.notes, chords), labels = [];
    r.skel.forEach((i, k) => {
      if (st.land && !(pts && pts[k].change)) return;
      f[i][5] = 2; labels.push([f[i][1], degAt(f[i][0], pts ? pts[k].sym : P.chordAt(chords, f[i][1])[0]), 'deg']);
    });
    return pack(f, chords, { labels });
  }
  function drillLine() {
    const chords = changes(), pts = P.points(chords, 16, st.land && st.land.timing), r = P.line(pts, { devs: st.land ? MIX : [st.name], land: st.land && st.land.land, seed: st.seed });
    return r && mark(r, chords, pts);
  }
  // 3 and 4: a phrase as skeleton notes [pitch, beat] and what joins them; dev null = the notes as played, 'hold' = nothing between
  function fresh() {
    st.seed = 1 + Math.floor(Math.random() * 1e6); st.shift = 0; st.gaps = null; st.loop = null;
  }
  function swapSource() {
    const pool = data.licks.filter((l) => l.beatsPerBar === 4 && l.clarity >= 0.95 && l.bars <= 4 && l.grammar.skel.length >= 4 && l.structure === st.struct);
    const fit = (pool.length ? pool : data.licks.filter((l) => l.beatsPerBar === 4 && l.clarity >= 0.9 && l.grammar.skel.length >= 3 && l.structure === st.struct))
      .filter((l) => { const pos = JBRhythm.simplify(l.notes), g = l.grammar; return g.cells.some(([a, b, dv]) => dv !== st.name && canFill(l.notes[a][0], l.notes[b][0], pos[b] - pos[a], P.chordAt(l.chords, pos[a])[0]).includes(st.name)); });
    st.pool = fit; return fit.length ? fit[st.pick % fit.length] : null;
  }
  const steps = (gap) => (gap < 0.99 ? 0 : Math.min(4, Math.round(gap * 2)));
  function canFill(a, b, gap, sym) { const n = steps(gap); return n < 2 ? [] : P.options(a, b, n, sym, [st.name].concat(all.filter((x) => x !== st.name))); }
  function phrase() {
    if (st.gaps) return;
    if (st.step === 3) {
      const l = st.lick = swapSource(); if (!l) { st.gaps = []; return; }
      const v = D.view(l, st.keyPc), pos = JBRhythm.simplify(v.notes), g = l.grammar;
      st.chords = v.chords.map((c) => [c[0], c[1], c[2]]);
      const e = Math.ceil((Math.max(st.chords[st.chords.length - 1][1], pos[pos.length - 1] + 0.5) + 0.01) / 4) * 4,   // the last chord lasts as long as the line, even moved later
         lc = st.chords[st.chords.length - 1]; if (lc[1] + lc[2] < e) lc[2] = e - lc[1];
      const line = v.notes.map((n, i) => [n[0], pos[i], n[2]]);
      st.head = line.slice(0, g.skel[0]); st.tail = line.slice(g.skel[g.skel.length - 1] + 1);
      st.bones = g.skel.map((i) => line[i]);
      st.gaps = g.skel.slice(1).map((b, k) => { const a = g.skel[k], c = g.cells.find((x) => x[0] === a && x[1] === b); return { dev: null, was: c ? c[2] : 'mixed', own: line.slice(a + 1, b) }; });
    } else {
      st.chords = changes();
      const r = P.line(P.points(st.chords, 16), { devs: ['scale step', 'arpeggio'], seed: st.seed });
      st.head = []; st.tail = []; st.bones = r.skel.map((i) => r.notes[i]); st.gaps = r.skel.slice(1).map(() => ({ dev: 'hold', was: null, own: [] }));
    }
    st.gaps.forEach((g, k) => { const a = st.bones[k], b = st.bones[k + 1]; g.sym = P.chordAt(st.chords, a[1])[0]; g.opts = canFill(a[0], b[0], b[1] - a[1], g.sym); });
  }
  function phraseLine() {
    phrase(); if (!st.gaps.length) return null;
    const notes = st.head.slice(), skel = [];
    st.bones.forEach((b, k) => {
      skel.push(notes.length); notes.push(b);
      const g = st.gaps[k], next = st.bones[k + 1]; if (!g) return;
      if (g.dev === null) notes.push(...g.own);
      else if (g.dev !== 'hold') { const n = steps(next[1] - b[1]), seq = P.cells(b[0], next[0], n, g.dev, g.sym)[0].seq; for (let j = 1; j < n; j++) notes.push([seq[j], next[1] - (n - j) * 0.5, 0.5]); }
    });
    notes.push(...st.tail);
    const moved = notes.map((n) => [n[0], n[1] + st.shift, n[2]]);
    if (st.step === 4) P.lengths(moved); else moved.forEach((n, i) => { if (i + 1 < moved.length) n[2] = Math.max(0.2, moved[i + 1][1] - n[1]); else n[2] = Math.min(n[2], 2); });
    return mark({ notes: moved, skel }, st.chords, null);
  }

  // ---------- drawing ----------
  function draw() {
    document.querySelectorAll('.tn-tabs [data-step]').forEach((b) => { const on = +b.dataset.step === st.step; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    const s = st.line = st.step === 1 ? realLine() : st.step === 2 ? drillLine() : phraseLine();
    st.els = null;
    const structs = Object.keys(CHANGES).filter((k) => !st.land || k !== 'static');
    $('#chart').innerHTML = `<div class="chips">${st.step === 1 ? '' : `<span class="tg"><button class="key-btn struct-btn" data-menu="structMenu" aria-haspopup="true">${esc(D.STRUCTURES[st.struct])} <span class="caret-i">▾</span></button>
        <span class="tool-menu col down" id="structMenu">${structs.map((k) => `<button class="menu-item ${k === st.struct ? 'on' : ''}" data-struct="${k}">${esc(D.STRUCTURES[k])}</button>`).join('')}</span></span>`}
        <span class="tg"><button class="key-btn struct-btn" data-menu="keyMenu" aria-haspopup="true">Key <b>${D.spell(st.keyPc, st.keyPc)}</b> <span class="caret-i">▾</span></button>
        <span class="tool-menu down key-grid" id="keyMenu" style="left: 0; right: auto">${NAT.map((_, pc) => `<button class="menu-item ${pc === st.keyPc ? 'on' : ''}" data-key="${pc}">${D.spell(pc, pc)}</button>`).join('')}</span></span>
        ${st.step === 1 ? (st.more ? '<button class="key-btn" data-new="1">Four others</button>' : '') : `<button class="key-btn" data-new="1">${['', '', 'New line', 'Another lick', 'New skeleton'][st.step]}</button>`}</div>
      ${s ? `<div class="solo-tab" id="soloTab">${JBTunes.tabRows(s, st.loop)}</div>` : `<div class="tn-empty"><div class="tn-empty-h">Nothing fits here</div><p>No plain lick on this structure has a spot for this move. Pick another structure.</p></div>`}`;
    side(); sync();
  }
  function side() {
    let h = '';
    const loop = `<div class="side-blk"><div class="label">Loop</div><p class="small" style="margin: 0">${st.loop ? `Bars ${st.loop[0] + 1} – ${st.loop[1] + 1} <button class="key-btn small" id="loopClear" style="margin-left: 6px">Whole line</button>` : 'Tap a bar to loop it; tap another to loop the bars between.'}</p></div>`;
    const p = (t) => `<p class="small" style="margin: 0; line-height: 1.55">${t}</p>`;
    if (st.step === 1) {
      h = `<div class="label">Two bars from each</div>${(st.real || []).map((x, i) => row(x.l, `Bars ${i * 2 + 1}–${i * 2 + 2}`)).join('')}${p(st.land ? 'Blue: the notes that land. Listen to how each player gets there.' : 'Blue: the same move, four players. Compare what comes before it and after it.')}`;
    } else if (st.step === 2) {
      h = `<div class="label">Drill</div>${p(st.land ? `Red: every chord change is met ${st.land.timing === 'early' ? 'half a beat early' : st.land.timing === 'late' ? 'one beat late' : 'on ' + esc(st.name.replace('land on ', ''))}. The notes between are up to the line.` : `Red: chord tones on beats 1 and 3. Every gap is filled with ${/^[aeiou]/.test(st.name) ? 'an' : 'a'} ${esc(st.name)}.`)}${p('Play it, then take a new line, another structure, another key.')}`;
    } else if (st.gaps && st.gaps.length) {
      h = `<div class="label">${st.step === 3 ? 'The joints of this lick' : 'The gaps between the red notes'}</div>
        ${st.gaps.map((g, k) => { const a = st.bones[k], b = st.bones[k + 1], to = P.chordAt(st.chords, b[1])[0]; return `<div class="fill-row"><span class="gap"><b class="${g.dev && g.dev !== 'hold' ? 'new' : ''}">${esc(CAP(g.dev === null ? (g.was === 'mixed' ? 'as played' : g.was) : g.dev === 'hold' ? 'empty' : g.dev))}</b><span>${k + 1} · ${a[1] < 0 ? 'pickup' : 'bar ' + (Math.floor(a[1] / 4 + 1e-6) + 1)} · ${degAt(a[0], g.sym)} → ${degAt(b[0], to)}</span></span>${g.opts.length ? `<button class="key-btn small" data-gap="${k}" aria-label="Change gap ${k + 1}">Swap</button>` : ''}</div>`; }).join('')}
        ${st.gaps.some((g) => g.dev !== (st.step === 3 ? null : 'hold')) ? `<button class="key-btn small" data-undo="1" style="justify-content: center">${st.step === 3 ? 'Undo the swaps' : 'Empty all gaps'}</button>` : ''}
        ${st.step === 3 ? `<div class="side-blk"><div class="label">Start</div><div class="row" style="gap: 6px">${[[-0.5, '½ earlier'], [0, 'As played'], [0.5, '½ later']].map(([v, n]) => `<button class="chip small ${st.shift === v ? 'on' : ''}" data-shift="${v}">${n}</button>`).join('')}</div></div>
          <div class="side-blk"><div class="label">Taken from</div>${row(st.lick)}</div>` : p('Red: a skeleton of chord tones. Play it alone first, then fill one gap at a time.')}`;
    }
    $('#side').innerHTML = h + (st.line ? loop : '');
  }
  function row(l, note) {
    const lv = level(l.id);
    return `<a class="sl" href="#/lick/${encodeURIComponent(l.id)}@${st.keyPc}"><span class="mini-tape" aria-hidden="true"><span style="border-bottom-color:${D.FAMILIES[l.family].color}"></span></span>
      <span class="sl-t"><b>${esc(l.performer)}</b><span>${note ? note + ' · ' : ''}${esc(l.tune)}</span></span>${lv ? `<span class="sl-st">${STAMPS[lv - 1]}</span>` : ''}</a>`;
  }

  // ---------- playing ----------
  function range() { const s = st.line, a = Math.floor(Math.min(0, s.notes[0][1]) / 4 + 1e-6); return st.loop ? [st.loop[0] * 4, st.loop[1] * 4 + 4] : [a * 4, s.end]; }
  function play() {
    const s = st.line; if (!s) return;
    const [a, b] = range();
    JBPlayer.play({ notes: s.notes.filter((n) => n[1] >= a - 1e-6 && n[1] < b), chords: s.chords }, { tempo: st.tempo, loop: true, countIn: st.countIn, style: 'Medium Swing', feel: 'SWING', bpb: 4, startB: a, endB: b, marks: [0], ending: s.chords[s.chords.length - 1][0] });
    st.pass = 1; st.last = -1e9; st.k = -1; sync();
  }
  function now(b) {
    if (!st.els) { st.els = {}; document.querySelectorAll('#soloTab .sn').forEach((e) => { st.els[e.dataset.i] = e; }); }
    let k = -1; st.line.notes.forEach((n, i) => { if (n[1] <= b + 0.02) k = i; });
    if (k !== st.k) { if (st.els[st.k]) st.els[st.k].classList.remove('now'); st.k = k; if (st.els[k]) st.els[k].classList.add('now'); }
    if (b < st.last - 0.5) st.pass++; st.last = b; $('#chorusN').textContent = st.pass;
  }
  function sync() {
    const on = JBPlayer.playing;
    $('#tPlay').classList.toggle('down', on); $('#tPlay').classList.toggle('red', on);
    $('#tCount').classList.toggle('down', st.countIn); $('#tCount').classList.toggle('on', st.countIn);
    document.querySelectorAll('#gram .track').forEach((b) => b.classList.toggle('on', JBPlayer.tracks[b.dataset.track]));
    $('#bpm').textContent = st.tempo; $('#tempoR').value = st.tempo; $('#tempoReset').disabled = st.tempo === 100;
    $('#monBtn').textContent = 'Hear: ' + (JBInput.monitor ? 'ON' : 'OFF'); $('#inBtn').textContent = JBInput.on ? 'Stop input' : 'Listen';
  }
  function setTempo(v) { st.tempo = Math.max(40, Math.min(320, Math.round(v))); save(); sync(); if (JBPlayer.playing) play(); }

  function wire() {
    const root = $('#gram');
    JBPlayer.onBeat = (b, countdown) => { if (!st || !st.line || !$('#soloTab')) return; if (b == null) $('#chorusN').textContent = countdown ? '–' : '1'; else now(b); };
    JBPlayer.onStop = () => { if (!st || !$('#tPlay')) return; document.querySelectorAll('#soloTab .now').forEach((x) => x.classList.remove('now')); st.k = -1; sync(); };
    // anything that changes the line keeps the band going
    const redraw = (f) => { const was = JBPlayer.playing, top = $('#tnMain').scrollTop; if (was) JBPlayer.stop(); f(); draw(); $('#tnMain').scrollTop = top; if (was) play(); };
    root.addEventListener('click', (e) => {
      const hit = e.target.closest('.bar-hit');
      if (hit) { const b = +hit.dataset.bar; redraw(() => { const l = st.loop; st.loop = !l ? [b, b] : l[0] === l[1] && b !== l[0] ? [Math.min(b, l[0]), Math.max(b, l[0])] : l[0] === b && l[1] === b ? null : [b, b]; }); return; }
      const t = e.target.closest('button, a'), d = t ? t.dataset : {};
      const open = d.menu ? $('#' + d.menu).classList.contains('open') : false;
      root.querySelectorAll('.tool-menu.open').forEach((m) => m.classList.remove('open'));
      if (!t) return;
      if (d.menu) { if (!open) $('#' + d.menu).classList.add('open'); return; }
      if (t.tagName === 'A') { if (/^#\/lick\//.test(t.getAttribute('href') || '')) { try { sessionStorage.setItem('jbFrom', JSON.stringify({ href: location.hash, label: CAP(st.name) })); } catch (err) {} } return; }
      if (d.step) { if (+d.step !== st.step) { if (JBPlayer.playing) JBPlayer.stop(); st.step = +d.step; fresh(); draw(); $('#tnMain').scrollTop = 0; } }
      else if (d.stamp) { const id = pid(st.name), n = +d.stamp; progress[id] = { level: level(id) === n ? n - 1 : n, t: Date.now() }; JBStore.put('progress', id, progress[id]).catch(() => {}); stamps(); }
      else if (d.struct) redraw(() => { st.struct = d.struct; st.pick = 0; fresh(); save(); });
      else if (d.key) redraw(() => { st.keyPc = +d.key; if (st.step === 3) { const devs = st.gaps && st.gaps.map((g) => g.dev), sh = st.shift; st.gaps = null; phrase(); st.gaps.forEach((g, i) => { if (devs && (devs[i] === null || g.opts.includes(devs[i]))) g.dev = devs[i]; }); st.shift = sh; } else st.gaps = null; save(); });
      else if (d.new) redraw(() => { if (st.step === 1) st.page++; else { st.pick++; fresh(); } st.loop = null; });
      else if (d.gap) redraw(() => { const g = st.gaps[+d.gap], list = [st.step === 3 ? null : 'hold'].concat(g.opts); g.dev = list[(list.indexOf(g.dev) + 1) % list.length]; });
      else if (d.undo) redraw(() => { st.gaps.forEach((g) => { g.dev = st.step === 3 ? null : 'hold'; }); });
      else if (d.shift) redraw(() => { st.shift = +d.shift; });
      else if (t.id === 'loopClear') redraw(() => { st.loop = null; });
      else if (d.tempo) setTempo(d.tempo === 'orig' ? 100 : st.tempo + +d.tempo);
      else if (d.track) { JBPlayer.setTrack(d.track, !JBPlayer.tracks[d.track]); sync(); }
      else if (t.id === 'tPlay') { if (JBPlayer.playing) JBPlayer.stop(); else play(); sync(); }
      else if (t.id === 'tStop') { JBPlayer.end(); sync(); }
      else if (t.id === 'tCount') { st.countIn = !st.countIn; sync(); }
      else if (t.id === 'inBtn') { if (JBInput.on) { JBInput.stop(); $('#inLabel').textContent = 'Off'; sync(); } else JBInput.start($('#inWave'), $('#inLabel'), $('#inLevel')).then(sync); }
      else if (t.id === 'monBtn') { JBInput.setMonitor(!JBInput.monitor); sync(); }
    });
    JBInput.onFeedback = () => { if (st && $('#tPlay')) sync(); };
    JBInput.onGain = (g) => { const r = $('#inGain'); if (r) { r.value = g; $('#inGainV').textContent = '×' + g.toFixed(1); } JBStore.put('settings', 'inGain2', g).catch(() => {}); };
    root.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'tempoR') $('#bpm').textContent = t.value;
      else if (t.id === 'inGain') { JBInput.setGain(+t.value); $('#inGainV').textContent = '×' + (+t.value).toFixed(1); JBStore.put('settings', 'inGain2', JBInput.gain).catch(() => {}); }
      else if (t.dataset.vol) { JBPlayer.setVol(t.dataset.vol, +t.value); JBStore.put('settings', 'mix2', JBPlayer.vol).catch(() => {}); }
    });
    root.addEventListener('change', (e) => { if (e.target.id === 'tempoR') setTempo(+e.target.value); });
  }
  function leave() { if (st) { JBPlayer.stop(); JBPlayer.onBeat = null; JBPlayer.onStop = null; JBInput.stop(); JBInput.onFeedback = null; JBInput.onGain = null; st = null; } }

  window.JBGrammar = { CHANGES, state: () => st, renderDrawer, mountDrawer, renderCard, mountCard, leave };
})();
