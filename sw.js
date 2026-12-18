// Baraat Run service worker — cache-first, offline after first load.
// Bump CACHE_VERSION on every release that changes the game bundle,
// otherwise returning players keep playing the cached build.
'use strict';

var CACHE_VERSION = 'baraat-run-v3';
var PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(function (cache) { return cache.addAll(PRECACHE_URLS); })
      .then(function () { return self.skipWaiting(); })
      .catch(function () { /* Precache is best-effort; fetch handler still fills the cache. */ })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) {
          return key === CACHE_VERSION ? null : caches.delete(key);
        }));
      })
      .then(function () { return self.clients.claim(); })
      .catch(function () { /* Old caches are harmless if cleanup fails. */ })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url;
  try {
    url = new URL(request.url);
  } catch (err) {
    return;
  }
  // Same-origin only: the game loads nothing external, and we never
  // intercept or cache third-party requests.
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cached) {
      if (cached) return cached;
      return fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_VERSION)
            .then(function (cache) { return cache.put(request, copy); })
            .catch(function () { /* Quota/private-mode failures must not break play. */ });
        }
        return response;
      }).catch(function () {
        // Offline and uncached: navigations fall back to the game shell.
        if (request.mode === 'navigate') {
          return caches.match('./index.html').then(function (shell) {
            return shell || caches.match('./');
          });
        }
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    })
  );
});
