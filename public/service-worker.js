const APP_CACHE = "stormwater-app-v1";
const TILE_CACHE = "stormwater-map-tiles-v1";
const MAX_CACHED_TILES = 1500;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => cache.addAll(["/", "/index.html"]))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((key) => key.startsWith("stormwater-") && ![APP_CACHE, TILE_CACHE].includes(key))
        .map((key) => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (isArcGisMapAsset(url)) {
    event.respondWith(cacheFirst(request, TILE_CACHE, true));
    return;
  }

  if (url.origin === self.location.origin) {
    if (request.mode === "navigate") {
      event.respondWith(networkFirst(request, APP_CACHE, "/index.html"));
    } else {
      event.respondWith(networkFirst(request, APP_CACHE));
    }
  }
});

function isArcGisMapAsset(url) {
  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();
  const isEsriHost = host.includes("arcgis.com") || host.includes("arcgisonline.com") || host.includes("esri.com");
  return isEsriHost && /(\/tile\/|vectortileserver|\/resources\/(styles|sprites|fonts))/i.test(path);
}

async function cacheFirst(request, cacheName, limitEntries = false) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }

  const response = await fetch(request);
  if (response.ok || response.type === "opaque") {
    await cache.put(request, response.clone());
    if (limitEntries) {
      const keys = await cache.keys();
      await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_CACHED_TILES)).map((key) => cache.delete(key)));
    }
  }
  return response;
}

async function networkFirst(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return (await cache.match(request)) || (fallbackUrl ? cache.match(fallbackUrl) : undefined) || Response.error();
  }
}