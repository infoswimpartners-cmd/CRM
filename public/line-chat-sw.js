// LINEチャット専用アプリ向け軽量 Service Worker
// チャット履歴・認証情報・リアルタイム通信の古いキャッシュ表示を防ぐため、
// 通常通信は常にネットワーク優先とし、ページ遷移時のオフラインフォールバックのみを担当する。

const CACHE_NAME = 'sp-line-chat-offline-v1';
const OFFLINE_URL = '/line-chat-offline.html';
const PRECACHE_ASSETS = [OFFLINE_URL, '/line-chat-icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('sp-line-chat-offline-') && key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // GET のページ遷移（navigate）以外は介入しない
  if (event.request.method !== 'GET' || event.request.mode !== 'navigate') {
    return;
  }

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cachedOfflinePage = await caches.match(OFFLINE_URL);
      if (cachedOfflinePage) {
        return cachedOfflinePage;
      }
      return new Response('オフラインです。通信状況を確認して再読み込みしてください。', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    })
  );
});
