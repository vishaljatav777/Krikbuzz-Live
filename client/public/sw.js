const CACHE_NAME = 'krikbuzz-live-v3';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('krikbuzz-live-') && k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/ws')) return;

  // Match details are cached by the live page, including updates received over WebSocket.
  if (url.pathname === '/api/matches') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            // Store only the public URL, without the request's authorization header.
            event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(url.href, copy)).catch(() => undefined));
          }
          return res;
        })
        .catch(async () => (await caches.match(url.href, { cacheName: CACHE_NAME })) ?? Response.error()),
    );
    return;
  }

  // Other API calls bypass cache
  if (url.pathname.startsWith('/api/')) return;

  // Keep the shell in sync with the current bundle, including direct links to match pages.
  const navigation = request.mode === 'navigate';
  const cacheKey = navigation ? '/index.html' : request;
  const network = fetch(request).then((res) => {
    if (res.ok && res.status !== 206) {
      const copy = res.clone();
      event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(cacheKey, copy)).catch(() => undefined));
    }
    return res;
  });
  event.waitUntil(network.catch(() => undefined));
  event.respondWith((async () => {
    const cached = await caches.match(cacheKey, { cacheName: CACHE_NAME });
    if (!navigation && cached) return cached;
    return network.catch(() => cached ?? Response.error());
  })());
});

self.addEventListener('push', (event) => {
  let payload = null;
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      try {
        payload = { title: 'Krikbuzz Live', body: event.data.text() };
      } catch {
        payload = null;
      }
    }
  }

  const title =
    payload && typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim()
      : 'Krikbuzz Live';
  const body =
    payload && typeof payload.body === 'string' && payload.body.trim()
      ? payload.body.trim()
      : 'Live cricket match update';
  const data = payload && typeof payload.data === 'object' && payload.data ? payload.data : {};
  const matchId = typeof data.matchId === 'string' && data.matchId ? data.matchId : 'demo';
  const eventType = typeof data.eventType === 'string' ? data.eventType : 'match_update';
  const url =
    typeof data.url === 'string' && data.url.startsWith('/')
      ? data.url
      : `/match/${encodeURIComponent(matchId)}`;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: (payload && payload.icon) || '/icons/icon.svg',
      badge: (payload && payload.badge) || '/icons/icon.svg',
      tag: (payload && payload.tag) || `krikbuzz-${matchId}-${eventType}`,
      renotify: true,
      timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
      data: {
        matchId,
        eventType,
        url,
      },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetPath =
    typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/match/demo';
  const target = new URL(targetPath, self.location.origin);
  const targetUrl = target.origin === self.location.origin ? target.href : self.location.origin;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url === targetUrl && 'focus' in client) {
          return client.focus();
        }
      }
      for (const client of clients) {
        if ('navigate' in client && 'focus' in client) {
          return client.navigate(targetUrl).then((c) => (c ? c.focus() : undefined));
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
