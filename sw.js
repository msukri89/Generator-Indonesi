/**
 * Service Worker — SuaraNusantara Studio PWA
 * Naikkan nilai CACHE_NAME (mis. v2, v3) setiap kali Anda memperbarui kode di GitHub
 * agar perangkat pengguna otomatis mengambil versi terbaru.
 */
const CACHE_NAME = "suaranusantara-studio-v1";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon.svg"
];

const OPTIONAL_ASSETS = [
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
  "./icons/apple-touch-icon.png"
];

const ALLOWED_CDN_HOSTS = [
  "cdn.tailwindcss.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(CORE_ASSETS);
      // Ikon PNG dicache secara aman agar instalasi SW tidak gagal bila salah satu file belum diunggah
      await Promise.allSettled(
        OPTIONAL_ASSETS.map((url) =>
          fetch(url).then((res) => {
            if (res.ok) return cache.put(url, res);
          })
        )
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }

  // Abaikan skema non-HTTP(S) seperti blob: atau data:
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // Jangan pernah meng-cache atau mencegat permintaan Gemini API / TTS
  if (url.hostname === "generativelanguage.googleapis.com") return;

  // Navigasi HTML: Network-First agar pembaruan cepat masuk, fallback ke cache saat offline
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const networkRes = await fetch(request);
          if (networkRes && networkRes.ok) {
            const cache = await caches.open(CACHE_NAME);
            cache.put("./index.html", networkRes.clone());
          }
          return networkRes;
        } catch (_) {
          const cached =
            (await caches.match(request)) ||
            (await caches.match("./index.html")) ||
            (await caches.match("./"));
          return cached || Response.error();
        }
      })()
    );
    return;
  }

  // Aset lokal (same-origin): Cache-First
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const networkRes = await fetch(request);
        if (networkRes && networkRes.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, networkRes.clone());
        }
        return networkRes;
      })()
    );
    return;
  }

  // CDN Font & Tailwind: Stale-While-Revalidate agar UI tetap rapi saat offline
  if (ALLOWED_CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((networkRes) => {
            if (networkRes && (networkRes.ok || networkRes.type === "opaque")) {
              cache.put(request, networkRes.clone());
            }
            return networkRes;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })()
    );
  }
});
