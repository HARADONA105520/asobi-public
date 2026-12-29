'use strict';
// 完全オフラインPWA: 全アセットをキャッシュする（通信は初回の読み込みと、ページ本体の更新確認だけ）
// 注意: どのファイルを変更したときも VERSION を上げること。上げないと、一度開いた端末に新しいコードが届かない
const PREFIX = 'asobi-public-';
const VERSION = 'v1';
const CACHE = PREFIX + VERSION;
const ASSETS = ['./', './style.css', './logic.js', './core.js', './games_action.js', './games.js',
  './manifest.json', './icon.svg', './icon-180.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  // GitHub Pages のファイルはブラウザに10分ほど残るので、それを使わずに必ずサーバーから取り直す
  const fresh = ASSETS.map((u) => new Request(u, { cache: 'reload' }));
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(fresh)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // GitHub Pages では同じドメインに別のアプリも並ぶので、このアプリの古いキャッシュだけを消す
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const cached = (key) => caches.open(CACHE).then((c) => c.match(key));
  // ページ本体は network-first: つながるときは必ず最新版を取り、圏外のときだけキャッシュを使う
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => cached('./')));
    return;
  }
  e.respondWith(cached(e.request).then((hit) => hit || fetch(e.request)));
});
