// Khatm al-Baqarah PWA v10 (overlay bars; v9 guide; v8 reading changes): offline app shell + the downloaded recitation.
// Shell: cache-first; bump VERSION on every release. Audio: its own cache ('khatm-audio-v1', kept across releases), answered
// with 206 Range replies, because Safari plays media only through Range requests (P0 spike d3, proven in Chromium).
const VERSION = 'khatm-pwa-v10-1';
const AUDIO_CACHE = 'khatm-audio-v1';
const AUDIO_PATH = 'audio/shahat-002.m4a';
const SHELL = [
  './', 'index.html', 'app.css', 'core.js', 'idb.js', 'strings_p4.js', 'strings_p5.js', 'app.js', 'progress.js', 'settings.js', 'guide.js', 'manifest.webmanifest',
  'assets/qurancom-pages-2.json', 'assets/qurancom-uthmani-1-1.json', 'assets/timings-shahat.json',
  'assets/amiri_quran.ttf', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('khatm-pwa-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function audioReply(req) {
  const hit = await (await caches.open(AUDIO_CACHE)).match(AUDIO_PATH, { ignoreSearch: true });
  if (!hit) return fetch(req); // not downloaded yet: straight to the network (the download itself goes this way)
  const blob = await hit.blob(), size = blob.size;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (!m) return new Response(blob, { headers: { 'Content-Type': 'audio/mp4', 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } });
  const a = m[1] ? +m[1] : Math.max(0, size - +m[2]);
  const z = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (a >= size) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(blob.slice(a, z + 1), { status: 206, headers: { 'Content-Type': 'audio/mp4',
    'Content-Range': `bytes ${a}-${z}/${size}`, 'Content-Length': String(z - a + 1), 'Accept-Ranges': 'bytes' } });
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // Groq (P5) and anything external go straight to the network
  if (url.pathname.endsWith('/' + AUDIO_PATH)) {
    // the download asks with ?dl=1 and must reach the network, never this cache
    if (url.searchParams.has('dl')) return;
    e.respondWith(audioReply(e.request));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
