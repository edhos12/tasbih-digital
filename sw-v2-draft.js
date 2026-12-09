// Tasbih Digital — offline book cache.
// Caches the page itself (all 10 chapters live in index.html) plus fonts,
// so the whole book opens without internet after one online visit.
// The Busyro video keeps its own cache (tasbih-busyro-video-v1) and is
// deliberately NOT touched here.
var BOOK_CACHE = 'tasbih-buku-v2';
var BOOK_FILES = ['./', './index.html'];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(BOOK_CACHE)
      .then(function (cache) { return cache.addAll(BOOK_FILES); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        // Only prune old book/font caches; never delete the video cache.
        var oldBook = name.indexOf('tasbih-buku-') === 0 && name !== BOOK_CACHE;
        var oldFont = name.indexOf('tasbih-font-') === 0;
        if (oldBook || oldFont) return caches.delete(name);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // Leave the Busyro video (and any range request) to the page's own
  // offline logic.
  if (url.pathname.slice(-4) === '.mp4' || req.headers.get('range')) return;

  // Page navigations: fresh copy when online (and refresh the saved
  // book), cached book when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        // Only refresh the saved book with a successful response, so an
        // error page never replaces the good offline copy.
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(BOOK_CACHE).then(function (cache) {
            cache.put('./index.html', copy);
          });
        }
        return res;
      }).catch(function () {
        return caches.match('./index.html', { ignoreSearch: true });
      })
    );
    return;
  }

  // Google Fonts: serve cached, refresh in the background, so Arabic
  // text keeps its font offline too.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(BOOK_CACHE).then(function (cache) {
        return cache.match(req).then(function (cached) {
          var network = fetch(req).then(function (res) {
            if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
            return res;
          }).catch(function () { return cached; });
          return cached || network;
        });
      })
    );
    return;
  }

  // Other same-origin files: cache-first.
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then(function (cached) {
        return cached || fetch(req).then(function (res) {
          // Only cache successful responses. The home-screen icon/manifest
          // in assets/ are intentionally not uploaded yet; caching their
          // 404s would keep serving them after they are uploaded.
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(BOOK_CACHE).then(function (cache) { cache.put(req, copy); });
          }
          return res;
        });
      })
    );
  }
});
