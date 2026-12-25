const CACHE = "phoenix-arcade-v4";
const OFFLINE = "/offline.html";
const GAME_FILES = [
  "/games/phoenix-coin/index.html",
  "/games/phoenix-coin/game.js",
  "/games/phoenix-coin/style.css",
  "/games/phoenix-coin/assets/background.jpg",
  "/games/phoenix-coin/assets/coin.png",
  "/games/phoenix-coin/assets/phoenix.png",
  "/games/phoenix-coin/assets/sounds/coin.mp3",
  "/games/phoenix-coin/assets/sounds/gameover.mp3",
  "/games/phoenix-coin/assets/sounds/hit.mp3",
  "/games/phoenix-coin/assets/sounds/levelup.mp3",
  "/games/vighnaharta-run2d/index.html",
  "/games/vighnaharta-run2d/css/style.css",
  "/games/vighnaharta-run2d/assets/instructions-mobile.png",
  "/games/vighnaharta-run2d/assets/menu-bg.png",
  "/games/vighnaharta-run2d/src/main.js",
  "/games/vighnaharta-run2d/src/cloud.js",
  "/games/vighnaharta-run2d/src/draw.js",
  "/games/vighnaharta-run2d/src/cheats.js",
  "/games/vighnaharta-run2d/src/util/drawing.js",
  "/games/vighnaharta-run2d/src/core/config.js",
  "/games/vighnaharta-run2d/src/core/canvas.js",
  "/games/vighnaharta-run2d/src/core/state.js",
  "/games/vighnaharta-run2d/src/core/save.js",
  "/games/vighnaharta-run2d/src/core/input.js",
  "/games/vighnaharta-run2d/src/core/audio.js",
  "/games/vighnaharta-run2d/src/core/loop.js",
  "/games/vighnaharta-run2d/src/gameplay/rounds.js",
  "/games/vighnaharta-run2d/src/gameplay/lightCycle.js",
  "/games/vighnaharta-run2d/src/gameplay/scoring.js",
  "/games/vighnaharta-run2d/src/gameplay/playing.js",
  "/games/vighnaharta-run2d/src/world/background.js",
  "/games/vighnaharta-run2d/src/world/coins.js",
  "/games/vighnaharta-run2d/src/world/obstacles.js",
  "/games/vighnaharta-run2d/src/world/christmasTree.js",
  "/games/vighnaharta-run2d/src/world/snowAmbient.js",
  "/games/vighnaharta-run2d/src/world/pandal.js",
  "/games/vighnaharta-run2d/src/world/props.js",
  "/games/vighnaharta-run2d/src/world/obstaclesChristmas.js",
  "/games/vighnaharta-run2d/src/world/particles.js",
  "/games/vighnaharta-run2d/src/player/accessories.js",
  "/games/vighnaharta-run2d/src/player/draw.js",
  "/games/vighnaharta-run2d/src/player/physics.js",
  "/games/vighnaharta-run2d/src/player/christmasOutfit.js",
  "/games/vighnaharta-run2d/src/data/difficulties.js",
  "/games/vighnaharta-run2d/src/data/outfits.js",
  "/games/vighnaharta-run2d/src/data/scenes.js",
  "/games/vighnaharta-run2d/src/screens/user.js",
  "/games/vighnaharta-run2d/src/screens/hud.js",
  "/games/vighnaharta-run2d/src/screens/menu.js",
  "/games/vighnaharta-run2d/src/screens/pause.js",
  "/games/vighnaharta-run2d/src/screens/leaderboard.js",
  "/games/vighnaharta-run2d/src/screens/instructionsMobile.js",
  "/games/vighnaharta-run2d/src/screens/intro.js",
  "/games/vighnaharta-run2d/src/screens/exit.js",
  "/games/vighnaharta-run2d/src/screens/nameEntry.js",
  "/games/vighnaharta-run2d/src/screens/_background.js",
  "/games/vighnaharta-run2d/src/screens/diffSelect.js",
  "/games/vighnaharta-run2d/src/screens/sceneSelect.js",
  "/games/vighnaharta-run2d/src/screens/instructions.js",
  "/games/vighnaharta-run2d/src/screens/shop.js",
  "/games/vighnaharta-run2d/src/screens/overlays.js",
  "/games/vighnaharta-run2d/src/screens/tutorial.js",
  "/games/vighnaharta-run2d/src/ui/buttons.js",
  "/games/vighnaharta-run2d/src/ui/virtualKeyboard.js",
  "/games/vighnaharta-run2d/src/ui/cards.js",
  "/games/vighnaharta-run2d/src/ui/touchControls.js",
  "/games/vighnaharta-run2d/src/ui/registry.js",
  "/games/vighnaharta-run2d/assets/sounds/success.mp3",
  "/games/vighnaharta-run2d/assets/sounds/jump.mp3",
  "/games/vighnaharta-run2d/assets/sounds/coin.mp3",
  "/games/vighnaharta-run2d/assets/sounds/caution.mp3",
  "/games/vighnaharta-run2d/assets/sounds/click.mp3",
  "/games/vighnaharta-run2d/assets/sounds/bell.mp3"
];

// Cache the fallback first. Optional game assets are cached independently so
// one missing file can never prevent the offline page from being installed.
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.add(OFFLINE);
    await Promise.allSettled(GAME_FILES.map(async path => {
      try {
        const response = await fetch(path, { cache: "reload" });
        if (response.ok) await cache.put(path, response);
      } catch {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("phoenix-arcade-") && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        return response;
      } catch {
        const cache = await caches.open(CACHE);
        return (await cache.match(OFFLINE)) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/games/phoenix-coin/") || url.pathname.startsWith("/games/vighnaharta-run2d/")) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try { return await fetch(request); } catch { return Response.error(); }
    })());
  }
});
