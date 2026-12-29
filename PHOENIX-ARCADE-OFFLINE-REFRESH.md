PHOENIX ARCADE + OFFLINE MODE REFINEMENT

Arcade library
- Retained Phoenix 2048, Phoenix: Sky Hunter and Vighnaharta Run 2D.
- Removed Memory Match and Reflex Rush from the library and removed their unused game pages.
- Made Phoenix 2048 the featured game.
- Replaced emoji/gradient placeholders with game-specific artwork derived from the actual game assets and a Phoenix 2048 board preview.
- Improved type size, letter spacing, line-height, card spacing and responsive layout.

Offline experience
- Kept the Phoenix Sky Hunter bird game as the offline fallback.
- Improved offline page typography while preserving the no-scroll, viewport-filling game frame.
- Added game artwork to the offline service-worker cache.
- Bumped service-worker cache to phoenix-arcade-v9.
- Kept public and supabase/public copies in sync.

No database migration is required.

Validation
- Source-level checks and archive integrity checks passed.
- A full Next.js production build was not run in this environment. Run npm ci and npm run build locally before deployment.
