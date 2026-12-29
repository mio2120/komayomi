// バージョンを上げると古いキャッシュが消えて更新される
const VERSION = "v2";
const SHELL = `shell-${VERSION}`;
const RUNTIME = `runtime-${VERSION}`;
// 作品の画像(/images/)は専用の場所に保存し、最近見た IMAGE_MAX 枚までにする(1枚300KBなら約90MB)
const IMAGES = `images-${VERSION}`;
const IMAGE_MAX = 300;
const SHELL_FILES = ["/", "/index.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => ![SHELL, RUNTIME, IMAGES].includes(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 保存した画像が IMAGE_MAX 枚を超えたら、古いものから消す。
// 画像は表示するたびに保存し直していて、そのたびに並び順の最後に移るので、先頭ほど長く見ていない画像になる。
// 同時に何枚も読み込むので、整理は1つずつ順番に行う
let trimming = Promise.resolve();
function trimImages(max = IMAGE_MAX) {
  trimming = trimming.then(async () => {
    const cache = await caches.open(IMAGES);
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map(k => cache.delete(k)));
  }).catch(() => {});
  return trimming;
}

// 作品の画像: 保存してあればすぐ返し、裏で取り直して保存し直す
async function imageResponse(e, url) {
  const cache = await caches.open(IMAGES);
  // 再試行のときに付く ?retry=… は外して、同じ画像を二重に保存しないようにする
  const key = url.origin + url.pathname;
  const hit = await cache.match(key);
  const fetching = fetch(e.request).then(res => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(
        cache.put(key, copy).then(() => trimImages())
          // 端末の空きが足りずに保存できないときは、半分まで減らして次に備える(表示には影響しない)
          .catch(() => trimImages(IMAGE_MAX / 2))
      );
    }
    return res;
  });
  if (!hit) return fetching;
  e.waitUntil(fetching.catch(() => {}));
  return hit;
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // 投稿・管理の画面と API(段階2)、読者のアカウントのページ(段階3)は端末に覚えさせない。
  // ログイン状態や審査中の画像が残らないよう、Service Worker を通さずそのままネットワークへ
  if (/^\/(api|studio|admin|account)(\/|$)/.test(url.pathname)) return;

  // ページ本体: ネットワーク優先、オフライン時はキャッシュ
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/index.html")));
    return;
  }

  // 作品データ: ネットワーク優先、オフライン時はキャッシュ。
  // キャッシュ優先にすると、公開や取り下げの直後に古い一覧が1回表示されてしまうため
  if (url.origin === location.origin && url.pathname === "/data/works.json") {
    e.respondWith(
      caches.open(RUNTIME).then(async cache => {
        try {
          const res = await fetch(req);
          if (res.ok) await cache.put(req, res.clone());
          return res;
        } catch (err) {
          const hit = await cache.match(req);
          if (hit) return hit;
          throw err;
        }
      })
    );
    return;
  }

  if (url.origin === location.origin && url.pathname.startsWith("/images/")) {
    e.respondWith(imageResponse(e, url));
    return;
  }

  // フォント・同一オリジンの静的ファイル: キャッシュ優先、裏で更新
  const cacheable = url.origin === location.origin || /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!cacheable) return;
  e.respondWith(
    caches.open(RUNTIME).then(async cache => {
      const hit = await cache.match(req);
      const fetching = fetch(req).then(res => {
        if (res.ok || res.type === "opaque") cache.put(req, res.clone());
        return res;
      }).catch(() => hit);
      return hit || fetching;
    })
  );
});
