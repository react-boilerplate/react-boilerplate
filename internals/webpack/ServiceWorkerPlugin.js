/**
 * Emits `service-worker.js`, a small offline-first service worker with no
 * runtime dependencies:
 *
 *  - on install it precaches every file webpack emitted (the app shell);
 *  - on activate it deletes caches left by previous builds;
 *  - page navigations are served network-first and fall back to the cached
 *    `index.html`, so the app opens offline and deep links keep working;
 *  - precached files (content-hashed, immutable) are served cache-first.
 *
 * The cache name contains the build hash, so every deploy gets a fresh cache.
 * The worker is registered from `app/app.js` in production only.
 */
const { Compilation, sources } = require('webpack');

const PLUGIN = 'ServiceWorkerPlugin';

const template = (cacheName, files, navigateFallback) => `/* eslint-disable */
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE = ${JSON.stringify(files, null, 2)};
const NAVIGATE_FALLBACK = ${JSON.stringify(navigateFallback)};
const PRECACHED = new Set(PRECACHE.map(file => new URL(file, self.location).href));

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(names =>
        Promise.all(
          names
            .filter(name => name.startsWith(${JSON.stringify(
              cacheName.split('-').slice(0, -1).join('-'),
            )}) && name !== CACHE_NAME)
            .map(name => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match(NAVIGATE_FALLBACK, { cacheName: CACHE_NAME }),
      ),
    );
    return;
  }

  if (PRECACHED.has(request.url)) {
    event.respondWith(
      caches
        .match(request, { cacheName: CACHE_NAME })
        .then(cached => cached || fetch(request)),
    );
  }
});
`;

class ServiceWorkerPlugin {
  constructor(options = {}) {
    this.options = {
      filename: 'service-worker.js',
      cachePrefix: 'app-shell',
      navigateFallback: '/index.html',
      // Files that should not be precached
      exclude: [/\.map$/, /\.gz$/, /\.htaccess$/, /\.LICENSE\.txt$/],
      ...options,
    };
  }

  apply(compiler) {
    const { filename, cachePrefix, navigateFallback, exclude } = this.options;

    compiler.hooks.thisCompilation.tap(PLUGIN, compilation => {
      compilation.hooks.processAssets.tap(
        // After minification and compression, so the list is final
        { name: PLUGIN, stage: Compilation.PROCESS_ASSETS_STAGE_REPORT },
        assets => {
          const publicPath =
            typeof compilation.outputOptions.publicPath === 'string' &&
            compilation.outputOptions.publicPath !== 'auto'
              ? compilation.outputOptions.publicPath
              : '/';
          const files = Object.keys(assets)
            .filter(name => name !== filename)
            .filter(name => !exclude.some(pattern => pattern.test(name)))
            .sort()
            .map(name => `${publicPath}${name}`);

          compilation.emitAsset(
            filename,
            new sources.RawSource(
              template(
                `${cachePrefix}-${compilation.fullHash}`,
                files,
                navigateFallback,
              ),
            ),
          );
        },
      );
    });
  }
}

module.exports = ServiceWorkerPlugin;
