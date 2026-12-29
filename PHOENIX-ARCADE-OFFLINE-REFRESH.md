PHOENIX ARCADE + OFFLINE MODE REFRESH

What changed
- Reworked app/arcade/page.tsx into a premium Phoenix Hub-style game library.
- Added category filters and live search.
- Added three playable mini-games: Memory Match, Reflex Rush and Phoenix 2048.
- Kept the existing Phoenix: Sky Hunter and Vighnaharta Run 2D games.
- Reworked public/offline.html to use a viewport-filling game frame with no page-level scrolling.
- Bumped the service-worker cache to phoenix-arcade-v8 and added the mini-game documents to optional precaching.
- Kept public and supabase/public offline/game copies in sync.

No database migration is required.

Apply
- Full cumulative ZIP: extract over the existing project root and replace files.
- Changed-files ZIP: extract over the same project root, preserving the folder paths.
- Deploy the Next.js project as usual. The service worker will install the v8 cache on the next visit.

Validation
- JavaScript syntax checks passed for all three new mini-games.
- Arcade TSX parsing was checked; a full Next.js build could not be run here because node_modules are not present.
- Run `npm ci` and `npm run build` locally before deploying.
