// OmniFit 2, service worker (PWA offline)
const CACHE_NAME = 'omnifit2-v3-3';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './da.css',
  './app.js',
  './modules/home.js',
  './modules/nutrition.js',
  './modules/workout.js',
  './modules/progress.js',
  './modules/activity.js',
  './modules/calories.js',
  './modules/settings.js',
  './data/exercises.js',
  './data/foods.js',
  './data/enseignes.js',
  './data/recipes.js',
  './utils/storage.js',
  './utils/math.js',
  './utils/nav.js',
  './utils/charts.js',
  './utils/ui.js',
  './utils/wheel.js',
  './utils/bodyMap.js',
  './utils/body3d.js',
  './utils/bodyTrace.js',
  './utils/gestures.js',
  './utils/barcode.js',
  './utils/openfoodfacts.js',
  './vendor/chart.umd.min.js',
  './vendor/archivo-latin.woff2',
  './vendor/archivo-latin-ext.woff2',
  './assets/manifest.json',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-180.png',
  './assets/logo.png',
  './assets/grain.png',
  './assets/corps.bin',
  './utils/systeme.js',
];

// Installation : on télécharge chaque fichier en CONTOURNANT le cache HTTP
// (`cache: 'reload'`). GitHub Pages autorise le navigateur à garder ses
// fichiers 10 minutes : sans ça, une version publiée peu après la précédente
// se remplissait avec les ANCIENS fichiers.
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

// La première OmniFit partage cette adresse : on ne touche qu'à nos propres copies.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('omnifit2-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Fichiers de l'app : la copie locale d'abord, l'ouverture ne dépend donc plus du
// réseau. Une nouvelle version arrive par ce fichier (CACHE_NAME change) : elle
// se télécharge derrière, puis app.js recharge la page une fois.
// Fichier absent de la copie (la première OmniFit efface toutes les copies quand
// elle se met à jour) : on le reprend sur le réseau et on le range à nouveau.
// Le reste (Open Food Facts) passe par le réseau, sans copie.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone()).catch(() => {});
      return res;
    })
  );
});
