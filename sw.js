const CACHE_NAME = 'kid-abc-rogue-v8';
const APP_SHELL = [
  './',
  './manifest.webmanifest',
  './assets/spritesheet.png',
  './assets/letter-tiles.png',
  './assets/PressStart2P-Regular.ttf',
  './images/kid-abc-rogue-header.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];
const GAME_WORDS = [
  'APPLE',
  'BALL',
  'CAT',
  'DOG',
  'EAGLE',
  'FROG',
  'GORILLA',
  'HIPPO',
  'ICE',
  'JAGUAR',
  'KANGAROO',
  'LEMON',
  'MOON',
  'NUT',
  'OWL',
  'PANDA',
  'QUOKKA',
  'RABBIT',
  'SNAKE',
  'TURTLE',
  'UNICORN',
  'VOLCANO',
  'WALRUS',
  'XRAY',
  'YAK',
  'ZEBRA',
  'JACKET',
];
const AUDIO_ASSETS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ...GAME_WORDS].map(
  (token) => `./assets/audio/${encodeURIComponent(token)}.mp3`,
);

function findPageAssets(html, pageUrl) {
  const assets = [];
  const assetPattern = /(?:src|href)="([^"]+)"/g;
  let match = assetPattern.exec(html);
  while (match !== null) {
    const reference = match[1];
    if (reference !== undefined && !reference.startsWith('data:')) {
      const url = new URL(reference, pageUrl);
      if (url.origin === self.location.origin) {
        assets.push(url.href);
      }
    }
    match = assetPattern.exec(html);
  }
  return assets;
}

async function createRangeResponse(response, rangeHeader) {
  const range = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
  if (range === null) {
    return response;
  }

  const bytes = await response.arrayBuffer();
  const start = Number(range[1]);
  const requestedEnd = range[2] === '' ? bytes.byteLength - 1 : Number(range[2]);
  const end = Math.min(requestedEnd, bytes.byteLength - 1);
  if (start > end) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${String(bytes.byteLength)}` },
    });
  }

  const headers = new Headers(response.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Length', String(end - start + 1));
  headers.set('Content-Range', `bytes ${String(start)}-${String(end)}/${String(bytes.byteLength)}`);
  return new Response(bytes.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers,
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const pageUrl = new URL('./', self.registration.scope);
      const pageResponse = await fetch(pageUrl, { cache: 'reload' });
      const html = await pageResponse.clone().text();
      await cache.put(pageUrl, pageResponse);
      const assets = new Set(
        [...APP_SHELL.slice(1), ...AUDIO_ASSETS, ...findPageAssets(html, pageUrl)].map(
          (asset) => new URL(asset, pageUrl).href,
        ),
      );
      await cache.addAll([...assets]);
      await self.skipWaiting();
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached !== undefined) {
        const range = event.request.headers.get('range');
        if (range !== null) {
          return createRangeResponse(cached, range);
        }
        return cached;
      }

      return fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => {
          if (event.request.mode === 'navigate') {
            return caches.match('./');
          }
          return Response.error();
        });
    }),
  );
});
