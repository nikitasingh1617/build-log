const CACHE = "phoenix-arcade-v3";
const OFFLINE = "/offline.html";
const GAME_FILES = [
  OFFLINE,
  "/games/phoenix-coin/index.html",
  "/games/phoenix-coin/game.js",
  "/games/phoenix-coin/style.css",
  "/games/phoenix-coin/embed.css",
  "/games/phoenix-coin/assets/background.jpg",
  "/games/phoenix-coin/assets/coin.png",
  "/games/phoenix-coin/assets/phoenix.png",
  "/games/phoenix-coin/assets/sounds/coin.mp3",
  "/games/phoenix-coin/assets/sounds/gameover.mp3",
  "/games/phoenix-coin/assets/sounds/hit.mp3",
  "/games/phoenix-coin/assets/sounds/levelup.mp3"
];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(GAME_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith("phoenix-arcade-") && key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/games/phoenix-coin/")) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
    return;
  }

  // Only the dashboard and arcade may fall back to the cached offline game.
  // Never replace Messages, Notifications, Settings, profiles, or project pages.
  if (request.mode === "navigate" && (url.pathname === "/" || url.pathname === "/arcade")) {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)));
  }
});
