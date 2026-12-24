// Jazzbug shell: routing, day/night theme, offline status.
(function () {
  'use strict';
  const view = document.getElementById('view');
  const themeBtn = document.getElementById('themeBtn');

  // ---- theme ----
  async function applyTheme(night) {
    document.body.className = night ? 'night' : 'day';
    themeBtn.textContent = night ? 'Day mode' : 'Night mode';
    document.querySelector('meta[name=theme-color]').content = night ? '#1B1511' : '#EFE4CC';
  }
  themeBtn.addEventListener('click', async () => {
    const night = document.body.className !== 'night';
    applyTheme(night);
    try { await JBStore.put('settings', 'night', night); } catch (e) { /* storage blocked: theme still works for this visit */ }
  });
  JBStore.get('settings', 'night').then((v) => applyTheme(!!v)).catch(() => {});

  // ---- pages ----
  const pages = {
    home: () => `
      <section class="home">
        <div>
          <div class="kicker">Jazz guitar language · from real solos</div>
          <h1 class="wordmark" aria-label="Jazzbug"><span class="jazz">JAZZ</span><span class="bug">BUG</span></h1>
          <p class="tagline">A practice book of phrases lifted from the masters, set in tab, played by a trio, and ready in any key.</p>
          <div class="stats">
            <div><b style="color: var(--red)">486</b><span class="label">Licks</span></div>
            <div><b>67</b><span class="label">Players</span></div>
            <div><b>14</b><span class="label">Structures</span></div>
            <div><b style="color: var(--blue)">100</b><span class="label">Standards</span></div>
          </div>
          ${window.JBRadio.render()}
        </div>
        <div class="cards">
          <div class="card">
            <div class="label">Phrases</div>
            <h3>The Lick Shelf</h3>
            <p>Master licks from real solos, sorted by chord structure. Each one in tab with its skeleton, connection cells and degrees, played by a trio in any key.</p>
            <a class="key-btn red" href="#/licks">Open the shelf</a>
          </div>
          <div class="card">
            <div class="label">Whole tunes</div>
            <h3>The Standards</h3>
            <p>The 100 tunes as charts. Each bar is coloured by its structure and filled in where your licks already cover it. Play along with the trio in any key.</p>
            <a class="key-btn" href="#/tunes">Open the charts</a>
          </div>
          <div class="card">
            <div class="label">Phrase grammar</div>
            <h3>The Grammar Cards</h3>
            <p>How a line moves and where it lands. Each card shows the move in real licks, then writes exercises for it on any structure, in any key.</p>
            <a class="key-btn" href="#/grammar">Open the cards</a>
          </div>
          <div class="card">
            <div class="label">Your own lines</div>
            <h3>The Tape Room</h3>
            <p>Record over the trio or trade fours with it. Your playing comes back as tab, and the good bars become licks on your shelf.</p>
            <a class="key-btn" href="#/create">Start a take</a>
          </div>
          <div class="card">
            <div class="label">Works offline</div>
            <p style="margin: 6px 0 0">On the iPad, open this page in Safari, tap <b>Share → Add to Home Screen</b>. Jazzbug then opens full-screen and keeps working without Wi-Fi.</p>
          </div>
        </div>
      </section>`,
    licks: () => window.JBLicks.renderLibrary(),
    lick: () => window.JBLicks.renderLick(),
    tunes: () => window.JBTunes.renderList(),
    tune: () => window.JBTunes.renderTune(),
    grammar: () => (location.hash.split('/')[2] ? window.JBGrammar.renderCard() : window.JBGrammar.renderDrawer()),
    create: () => window.JBCreate.render(),
    tuner: () => window.JBTuner.render(),
    check: () => window.JBCheck.render()
  };

  function route() {
    const parts = (location.hash.replace(/^#\/?/, '') || 'home').split('/');
    const name = parts[0];
    const page = pages[name] || pages.home;
    if (window.JBCheck && window.JBCheck.leave) window.JBCheck.leave();
    if (window.JBLicks) window.JBLicks.leave();
    if (window.JBTunes) window.JBTunes.leave();
    if (window.JBGrammar) window.JBGrammar.leave();
    if (window.JBCreate) window.JBCreate.leave();
    window.JBTuner.leave(); window.JBRadio.leave();
    view.innerHTML = page();
    const nav = name === 'lick' ? 'licks' : name === 'tune' ? 'tunes' : name;
    document.querySelectorAll('[data-route]').forEach((a) => a.classList.toggle('on', a.dataset.route === nav));
    if (name === 'home' || !pages[name]) window.JBRadio.mount();
    if (name === 'tuner') window.JBTuner.mount();
    if (name === 'check') window.JBCheck.mount(view);
    if (name === 'licks') window.JBLicks.mountLibrary(parts[1] ? decodeURIComponent(parts[1]) : null);
    if (name === 'tunes') window.JBTunes.mountList();
    if (name === 'tune') window.JBTunes.mountTune(decodeURIComponent(parts.slice(1).join('/')));
    if (name === 'grammar') { if (parts[1]) window.JBGrammar.mountCard(decodeURIComponent(parts[1])); else window.JBGrammar.mountDrawer(); }
    if (name === 'create') window.JBCreate.mount(parts.slice(1).map(decodeURIComponent));
    if (name === 'lick') window.JBLicks.mountLick(decodeURIComponent(parts.slice(1).join('/')));
    view.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  // the top menu starts afresh: forget the tune a lick was opened from
  document.addEventListener('click', (e) => { if (e.target.closest('[data-route]')) { try { sessionStorage.removeItem('jbFrom'); } catch (err) {} } });
  route();

  // ---- offline (service worker) ----
  const flag = document.getElementById('offlineFlag');
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      // Look for a new build whenever the app comes back to the front (iPad apps are rarely fully closed).
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
      return navigator.serviceWorker.ready;
    }).then(async () => {
      // the band's sounds belong to it: without them the app would fall back to plain synth sounds offline
      flag.textContent = 'Storing the sounds…'; await JBSounds.store();
      flag.textContent = 'Ready offline'; flag.classList.add('ok');
    }).catch((e) => { flag.textContent = 'Offline not available: ' + e.message; });
    // A new build took over: reload once so the page runs the new files.
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
  } else {
    flag.textContent = 'Offline needs https';
  }
})();
