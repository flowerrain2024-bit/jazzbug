// Jazzbug service worker: app files cached at install, fonts cached on first use.
// Bump VERSION whenever any app file changes so iPads pick up the new build.
const VERSION = 'jazzbug-1.2.3';
const APP = [
  './', 'index.html', 'css/app.css', 'js/store.js', 'js/check.js', 'js/structures.js', 'js/data.js', 'js/player.js', 'js/input.js', 'js/vendor/abcjs-basic-min.js', 'js/notation.js', 'js/rhythm.js', 'js/licks.js', 'js/improv.js', 'js/tunes.js', 'js/phrase.js', 'js/grammar.js', 'js/analyse.js', 'js/pitch.js', 'js/recorder-worklet.js', 'js/create.js', 'js/tuner.js', 'js/radio.js', 'js/app.js', 'data/licks.json', 'data/tunes.json', 'data/solos.json', 'samples/index.json',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-512.png'
];
const FONT_CACHE = 'jazzbug-fonts';
const SAMPLE_CACHE = 'jazzbug-samples-1'; // instrument samples: cache-first, kept across app versions

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache, so a new version never stores old files.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(APP.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== VERSION && k !== FONT_CACHE && k !== SAMPLE_CACHE).map((k) => caches.delete(k))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Google Fonts: cache-first, kept across app versions.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONT_CACHE).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok || res.type === 'opaque') c.put(e.request, res.clone());
      return res;
    }))));
    return;
  }
  if (url.origin !== location.origin) return;
  if (url.pathname.indexOf('/samples/') >= 0 && !/index\.json$/.test(url.pathname)) {
    e.respondWith(caches.open(SAMPLE_CACHE).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; }))));
    return;
  }
  // App files: network first (always the newest build when online), cache when offline or slow (3 s).
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const net = fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok && url.pathname.indexOf('/sw.js') < 0) cache.put(e.request, res.clone());
      return res;
    });
    const slow = new Promise((r) => setTimeout(r, 3000));
    const fallback = async () => (await cache.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? cache.match('index.html') : undefined);
    try {
      const res = await Promise.race([net, slow]);
      if (res) return res;
      return (await fallback()) || await net;
    } catch (err) {
      const hit = await fallback();
      if (hit) return hit;
      throw err;
    }
  })());
});
