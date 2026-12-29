PHOENIX MESSAGES UI POLISH

Updated
- app/components/ConfirmProvider.tsx is unchanged functionally; its dialog presentation is refined in app/theme.css.
- app/messages/extras.tsx: compact custom voice player with visible elapsed/total duration and a cycling 1x / 1.5x / 2x playback-speed control.
- app/messages/page.tsx: accessible drag/keyboard resizer for the direct-message builder profile panel.
- app/theme.css: smaller in-page confirmation surface, lighter non-blurred backdrop, compact audio player, single-line message controls and profile CTA, plus draggable profile edge styling.

Existing functionality retained
- Existing message actions and confirm flow remain wired to their existing handlers.
- Existing project preview divider remains available.
- Existing cumulative Arcade, offline-game and previous Phoenix updates remain in the full archive.

Validation
- TypeScript transpile syntax checks passed for app/messages/page.tsx, app/messages/extras.tsx and app/components/ConfirmProvider.tsx.
- Full Next.js build was not run because dependencies are not installed in this environment.
- Run npm ci and npm run build before deploying.
