import './core/canvas.js';
import './gameplay/rounds.js';
import { installInput } from './core/input.js';
import { startLoop } from './core/loop.js';
import { save } from './core/save.js';
import { fetchLeaderboard } from './cloud.js';

window.__save = save;

/* Keep the site-level Phoenix service worker registered. It provides the shared offline fallback. */

/* Prefetch the leaderboard at boot so it's ready when the user opens it */
setTimeout(() => {
  fetchLeaderboard().catch(() => {});
}, 500);

installInput();
startLoop();