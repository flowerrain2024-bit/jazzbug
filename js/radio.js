// Jazzbug house band: background music on the home page. The app's own trio plays the 100 tunes in a shuffled order:
// head, solos, head out, then the next tune. No recordings; the head comes from the private bundle where there is one.
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  let st = null, order = [], at = 0;        // the order lasts as long as the app is open, so coming back home goes on with it

  const render = () => `<div class="radio" id="radio" role="group" aria-label="Background music">
      <svg class="rd-disc" width="56" height="56" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="16" fill="#1E1A16"/><circle cx="17" cy="17" r="12" fill="none" stroke="#3A332C"/><circle cx="17" cy="17" r="8.5" fill="none" stroke="#3A332C"/><circle cx="17" cy="17" r="5.5" fill="#B3261E"/><circle cx="17" cy="17" r="1.6" fill="#EFE4CC"/><path d="M17 3 A14 14 0 0 1 29 10" fill="none" stroke="#6A5F52" stroke-width="1.4"/></svg>
      <div class="rd-text"><span class="label" id="rdState">The house trio</span><a id="rdTitle" class="rd-title">Press play for some jazz</a></div>
      <button class="key-btn red" id="rdPlay" aria-label="Play background music"></button>
      <button class="key-btn" id="rdNext" aria-label="Next tune"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 5l10 7-10 7zM16 5h3v14h-3z"/></svg></button>
      <button class="rd-auto" id="rdAuto" role="switch" aria-label="Start the music when the home page opens">Auto<i aria-hidden="true"></i></button>
    </div>`;

  function draw(state) {
    if (!$('#radio')) return;
    $('#radio').classList.toggle('on', st.on);
    $('#rdPlay').innerHTML = st.on ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>' : '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg>';
    $('#rdPlay').setAttribute('aria-label', st.on ? 'Pause background music' : 'Play background music');
    $('#rdAuto').setAttribute('aria-checked', st.auto);
    $('#rdState').textContent = state || (st.on ? 'Now playing' : st.now ? 'Music paused' : 'The house trio');
    const a = $('#rdTitle');
    if (st.now) { a.textContent = `${st.now.title} · ${st.now.style.toLowerCase()}`; a.href = '#/tune/' + encodeURIComponent(st.now.id); }
  }
  async function play() {
    const me = st, token = me.token = {}; me.on = true; draw('Tuning up…');
    try {
      if (!me.tunes) { me.tunes = (await JBData.tunes()).tunes; try { const mix = await JBStore.get('settings', 'mix2'); if (mix) Object.assign(JBPlayer.vol, mix); } catch (e) {} }
      if (st !== me || me.token !== token) return;
      if (order.length !== me.tunes.length) { order = me.tunes.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } }
      const t = me.now = me.tunes[order[at % order.length]];
      draw('Tuning up…');
      const s = await JBTunes.performance(t);
      if (st !== me || me.token !== token) return;
      me.mine = true; JBPlayer.play(s.v, s.opts); me.mine = false;
      draw();
    } catch (e) { if (st === me) { me.on = false; draw('No music: ' + e.message); } }
  }
  function pause() { st.on = false; st.token = null; clearTimeout(st.wait); JBPlayer.stop(); draw(); }
  function next() { at++; clearTimeout(st.wait); play(); }

  async function mount() {
    const me = st = { on: false, auto: true, now: null, tunes: null, token: null, mine: false, wait: 0, tracks: Object.assign({}, JBPlayer.tracks) };
    Object.keys(JBPlayer.tracks).forEach((k) => { JBPlayer.tracks[k] = true; });
    draw();
    JBPlayer.onBeat = null;
    // a tune that came to its end: a short breath, then the next one
    JBPlayer.onStop = () => { if (st === me && me.on && !me.mine && me.token) { me.token = null; me.wait = setTimeout(() => { if (st === me && me.on) next(); }, 1200); } };
    $('#rdPlay').addEventListener('click', () => { if (st.on) pause(); else play(); });
    $('#rdNext').addEventListener('click', next);
    $('#rdAuto').addEventListener('click', () => { st.auto = !st.auto; JBStore.put('settings', 'radioAuto', st.auto).catch(() => {}); draw(); });
    try { const a = await JBStore.get('settings', 'radioAuto'); if (a != null) me.auto = !!a; } catch (e) {}
    if (st !== me) return;
    draw();
    if (!me.auto || me.on) return;
    // browsers allow sound only after a first touch
    if (navigator.userActivation && navigator.userActivation.hasBeenActive) { play(); return; }
    $('#rdState').textContent = 'Tap anywhere to start the music';
    me.first = (e) => { document.removeEventListener('click', me.first, true); if (st === me && me.auto && !me.on && !e.target.closest('a, button, input')) play(); };
    document.addEventListener('click', me.first, true);
  }
  function leave() {
    if (!st) return; const me = st; st = null;
    clearTimeout(me.wait); if (me.first) document.removeEventListener('click', me.first, true);
    JBPlayer.stop(); JBPlayer.onStop = null; Object.assign(JBPlayer.tracks, me.tracks);
  }
  window.JBRadio = { render, mount, leave };
})();
