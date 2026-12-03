const CACHE_VERSION = 'frogseek-offline-v3';
const MODEL_CACHE = 'frogseek-models-v1';

const FROG_IDS = [
  'polypedates-braueri',
  'duttaphrynus-melanostictus',
  'fejervarya-limnocharis',
  'polypedates-megacephalus',
  'zhangixalus-moltrechti',
  'zhangixalus-taipeianus',
  'kurixalus-idiootocus',
  'buergeria-japonica',
  'microhyla-fissipes',
  'microhyla-heymonsi',
  'hylarana-latouchii',
  'sylvirana-guentheri',
  'nidirana-adenopleura',
  'odorrana-swinhoana',
  'kaloula-pulchra',
  'lithobates-catesbeianus',
  'hyla-chinensis',
  'bufo-bankorensis',
  'rhinella-marina',
  'eleutherodactylus-planirostris',
  'microhyla-butleri',
  'micryletta-steinegeri',
  'hoplobatrachus-rugulosus',
  'limnonectes-fujianensis',
  'pelophylax-fukienensis',
  'hylarana-taipehensis',
  'rana-longicrus',
  'rana-sauteri',
  'nidirana-okinavana',
  'buergeria-robusta',
  'buergeria-otai',
  'kurixalus-eiffingeri',
  'kurixalus-wangi',
  'kurixalus-berylliniris',
  'zhangixalus-prasinatus',
  'zhangixalus-arvalis',
  'zhangixalus-aurantiventris',
  'fejervarya-cancrivora',
];

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  ...FROG_IDS.map((id) => `./media/photos/${id}.jpg`),
  ...FROG_IDS.map((id) => `./media/sounds/${id}.m4a`),
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      // Cache each asset individually so one hiccup never blocks installation
      await Promise.allSettled(
        CORE_ASSETS.map((url) =>
          cache.add(url).catch(() => {})
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_VERSION && k !== MODEL_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

function isModelAsset(url) {
  const h = url.hostname;
  return (
    h.includes('huggingface.co') ||
    h.includes('hf.co') ||
    h.includes('xethub.hf.co') ||
    url.pathname.endsWith('.wasm') ||
    url.pathname.endsWith('.onnx')
  );
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Cache BioCLIP ONNX model & WASM files permanently once downloaded
  if (isModelAsset(url)) {
    event.respondWith(
      caches.open(MODEL_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const fresh = await fetch(event.request);
        if (fresh && (fresh.ok || fresh.type === 'opaque')) {
          cache.put(event.request, fresh.clone()).catch(() => {});
        }
        return fresh;
      })
    );
    return;
  }

  // Same-origin app files, built JS/CSS, photos, sounds
  if (url.origin === self.location.origin) {
    // Handle range requests for offline audio cleanly
    if (event.request.headers.get('range')) {
      event.respondWith(
        caches.match(event.request.url).then((cached) => {
          if (!cached) return fetch(event.request);
          return cached.arrayBuffer().then((buf) => {
            const range = event.request.headers.get('range');
            const m = /bytes=(\d+)-(\d*)/.exec(range || '');
            const start = m ? Number(m[1]) : 0;
            const end = m && m[2] ? Number(m[2]) : buf.byteLength - 1;
            const sliced = buf.slice(start, end + 1);
            return new Response(sliced, {
              status: 206,
              statusText: 'Partial Content',
              headers: {
                'Content-Type': cached.headers.get('Content-Type') || 'audio/mp4',
                'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`,
                'Content-Length': String(sliced.byteLength),
                'Accept-Ranges': 'bytes',
              },
            });
          });
        }).catch(() => fetch(event.request))
      );
      return;
    }

    // Navigation requests: network-first, fallback to cached index.html
    if (event.request.mode === 'navigate') {
      event.respondWith(
        fetch(event.request)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_VERSION).then((c) => c.put('./index.html', copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => caches.match('./index.html'))
      );
      return;
    }

    // Static assets (JS, CSS, media): cache-first, populate cache on miss
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(event.request, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
  }
});
