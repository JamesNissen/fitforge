/* Simple offline cache for FitForge. Bump CACHE when app files change.
   Exercise photos are cached on first view in a separate store, not precached. */
var CACHE = 'fitforge-v5';
var IMG_CACHE = 'fitforge-images-v1';
var FILES = ['./', './index.html', './styles.css', './data.js', './engine.js', './demos.js', './app.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== IMG_CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function isExerciseImage(url) {
  try { return new URL(url).pathname.indexOf('/img/exercises/') !== -1; } catch (err) { return false; }
}
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  if (isExerciseImage(e.request.url)) {
    e.respondWith(caches.open(IMG_CACHE).then(function (c) {
      return c.match(e.request).then(function (hit) {
        var net = fetch(e.request).then(function (res) {
          if (res && res.ok) c.put(e.request, res.clone());
          return res;
        }).catch(function () { return hit; });
        return hit || net;
      });
    }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function (hit) {
    var net = fetch(e.request).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
      return res;
    }).catch(function () { return hit; });
    return hit || net;
  }));
});
