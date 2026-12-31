const CACHE = "phoenix-arcade-v9";
const OFFLINE = "/offline.html";
const REQUIRED_SKY_HUNTER_FILES = [
  "/games/phoenix-coin/assets/background.jpg",
  "/games/phoenix-coin/assets/coin.png",
  "/games/phoenix-coin/assets/phoenix.png",
  "/games/phoenix-coin/assets/sounds/coin.mp3",
  "/games/phoenix-coin/assets/sounds/gameover.mp3",
  "/games/phoenix-coin/assets/sounds/hit.mp3",
  "/games/phoenix-coin/assets/sounds/levelup.mp3",
  "/games/phoenix-coin/embed.css",
  "/games/phoenix-coin/game.js",
  "/games/phoenix-coin/index.html",
  "/games/phoenix-coin/style.css"
];

const GAME_FILES = [
  "/games/phoenix-coin/assets/background.jpg",
  "/games/phoenix-coin/assets/coin.png",
  "/games/phoenix-coin/assets/phoenix.png",
  "/games/phoenix-coin/assets/sounds/coin.mp3",
  "/games/phoenix-coin/assets/sounds/gameover.mp3",
  "/games/phoenix-coin/assets/sounds/hit.mp3",
  "/games/phoenix-coin/assets/sounds/levelup.mp3",
  "/games/phoenix-coin/embed.css",
  "/games/phoenix-coin/game.js",
  "/games/phoenix-coin/index.html",
  "/games/phoenix-coin/style.css",
  "/games/vighnaharta-run2d/assets/instructions-mobile.png",
  "/games/vighnaharta-run2d/assets/menu-bg.png",
  "/games/vighnaharta-run2d/assets/sounds/bell.mp3",
  "/games/vighnaharta-run2d/assets/sounds/caution.mp3",
  "/games/vighnaharta-run2d/assets/sounds/click.mp3",
  "/games/vighnaharta-run2d/assets/sounds/coin.mp3",
  "/games/vighnaharta-run2d/assets/sounds/jump.mp3",
  "/games/vighnaharta-run2d/assets/sounds/success.mp3",
  "/games/vighnaharta-run2d/css/style.css",
  "/games/vighnaharta-run2d/index.html",
  "/games/vighnaharta-run2d/src/cheats.js",
  "/games/vighnaharta-run2d/src/cloud.js",
  "/games/vighnaharta-run2d/src/core/audio.js",
  "/games/vighnaharta-run2d/src/core/canvas.js",
  "/games/vighnaharta-run2d/src/core/config.js",
  "/games/vighnaharta-run2d/src/core/input.js",
  "/games/vighnaharta-run2d/src/core/loop.js",
  "/games/vighnaharta-run2d/src/core/save.js",
  "/games/vighnaharta-run2d/src/core/state.js",
  "/games/vighnaharta-run2d/src/data/difficulties.js",
  "/games/vighnaharta-run2d/src/data/outfits.js",
  "/games/vighnaharta-run2d/src/data/scenes.js",
  "/games/vighnaharta-run2d/src/draw.js",
  "/games/vighnaharta-run2d/src/gameplay/lightCycle.js",
  "/games/vighnaharta-run2d/src/gameplay/playing.js",
  "/games/vighnaharta-run2d/src/gameplay/rounds.js",
  "/games/vighnaharta-run2d/src/gameplay/scoring.js",
  "/games/vighnaharta-run2d/src/main.js",
  "/games/vighnaharta-run2d/src/player/accessories.js",
  "/games/vighnaharta-run2d/src/player/christmasOutfit.js",
  "/games/vighnaharta-run2d/src/player/draw.js",
  "/games/vighnaharta-run2d/src/player/physics.js",
  "/games/vighnaharta-run2d/src/screens/_background.js",
  "/games/vighnaharta-run2d/src/screens/diffSelect.js",
  "/games/vighnaharta-run2d/src/screens/exit.js",
  "/games/vighnaharta-run2d/src/screens/hud.js",
  "/games/vighnaharta-run2d/src/screens/instructions.js",
  "/games/vighnaharta-run2d/src/screens/instructionsMobile.js",
  "/games/vighnaharta-run2d/src/screens/intro.js",
  "/games/vighnaharta-run2d/src/screens/leaderboard.js",
  "/games/vighnaharta-run2d/src/screens/menu.js",
  "/games/vighnaharta-run2d/src/screens/nameEntry.js",
  "/games/vighnaharta-run2d/src/screens/overlays.js",
  "/games/vighnaharta-run2d/src/screens/pause.js",
  "/games/vighnaharta-run2d/src/screens/sceneSelect.js",
  "/games/vighnaharta-run2d/src/screens/shop.js",
  "/games/vighnaharta-run2d/src/screens/tutorial.js",
  "/games/vighnaharta-run2d/src/screens/user.js",
  "/games/vighnaharta-run2d/src/ui/buttons.js",
  "/games/vighnaharta-run2d/src/ui/cards.js",
  "/games/vighnaharta-run2d/src/ui/registry.js",
  "/games/vighnaharta-run2d/src/ui/touchControls.js",
  "/games/vighnaharta-run2d/src/ui/virtualKeyboard.js",
  "/games/vighnaharta-run2d/src/util/drawing.js",
  "/games/vighnaharta-run2d/src/world/background.js",
  "/games/vighnaharta-run2d/src/world/christmasTree.js",
  "/games/vighnaharta-run2d/src/world/coins.js",
  "/games/vighnaharta-run2d/src/world/obstacles.js",
  "/games/vighnaharta-run2d/src/world/obstaclesChristmas.js",
  "/games/vighnaharta-run2d/src/world/pandal.js",
  "/games/vighnaharta-run2d/src/world/particles.js",
  "/games/vighnaharta-run2d/src/world/props.js",
  "/games/vighnaharta-run2d/src/world/snowAmbient.js",
  "/games/phoenix-2048/index.html",
  "/arcade/phoenix-2048.webp",
  "/arcade/phoenix-sky-hunter.webp",
  "/arcade/vighnaharta-run-2d.webp"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // The fallback page is the only required install asset.
    await cache.add(OFFLINE);
    // Sky Hunter is the offline fallback, so do not activate this worker
    // until every file it needs is safely stored for this visitor.
    await Promise.all(REQUIRED_SKY_HUNTER_FILES.map(async path => {
      const response = await fetch(path, { cache: "reload" });
      if (!response.ok) throw new Error(`Could not precache ${path}`);
      await cache.put(path, response);
    }));

    // The secondary game is optional; its missing files must not block Sky Hunter.
    const optionalFiles = GAME_FILES.filter(path => !REQUIRED_SKY_HUNTER_FILES.includes(path));
    await Promise.allSettled(optionalFiles.map(async path => {
      try {
        const response = await fetch(path, { cache: "reload" });
        if (response.ok) await cache.put(path, response);
      } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key =>
      key.startsWith("phoenix-arcade-") && key !== CACHE
    ).map(key => caches.delete(key)));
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
        if (response && response.ok) {
          const cache = await caches.open(CACHE);
          // Keep the offline fallback and the static game documents current.
          if (url.pathname === OFFLINE || url.pathname.startsWith("/games/")) {
            await cache.put(request, response.clone());
          }
        }
        return response;
      } catch (_) {
        const cache = await caches.open(CACHE);
        // Prefer the exact requested document (notably the original game).
        const exact = await cache.match(request, { ignoreSearch: true });
        if (exact) return exact;
        return (await cache.match(OFFLINE)) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/games/")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        return Response.error();
      }
    })());
  }
});


// Background push: runs even when no Phoenix tab is open.
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {}
  event.waitUntil((async () => {
    // A focused Phoenix window already handles the alert itself (see NotificationRuntime).
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (windows.some(client => client.focused)) return;
    await self.registration.showNotification(data.title || "Phoenix update", {
      body: data.body || "You have a new Phoenix notification.",
      icon: "/phoenix-mark.webp",
      tag: data.tag || `phoenix-${data.id || "update"}`,
      silent: Boolean(data.silent),
      data: { href: data.href || "/notifications" },
      actions: Array.isArray(data.actions) ? data.actions.slice(0, 2) : []
    });
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  if (event.action === "dismiss") return;
  let target = new URL(event.notification.data?.href || "/notifications", self.location.origin);
  if (target.origin !== self.location.origin) target = new URL("/notifications", self.location.origin);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // Answering a call must not reload a tab (it may already be in a call).
    const callId = target.searchParams.get("incomingCall");
    if (callId && windows.length) {
      try {
        await windows[0].focus();
        windows[0].postMessage({ type: "phoenix-open-call", callId });
        return;
      } catch (_) {}
    }
    for (const client of windows) {
      try {
        await client.focus();
        await client.navigate(target.href);
        return;
      } catch (_) {}
    }
    await self.clients.openWindow(target.href);
  })());
});
