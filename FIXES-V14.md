# Phoenix v14 — messaging fixes

This update addresses the messaging issues shown in the supplied production screenshot.

## Changes
- Pinning now prevents repeat clicks while a pin operation is in flight.
- A duplicate `message_pins` primary-key response (`23505`) is treated as an already-pinned state and the conversation is reloaded instead of showing a fatal error.
- Unpin operations are scoped to the active conversation.
- The messages page now fills the available viewport below the application header rather than rendering as a centered, oversized card.
- Desktop chat columns use tighter proportions; the profile rail and message gutter are narrower.
- The composer toolbar is denser and no longer forces the input area into an unnecessarily tall grid.
- Tablet and phone layouts retain the one-pane-at-a-time behavior.

## Apply
1. Replace the project files with this archive.
2. Run `npm ci` and `npm run build` locally or in CI.
3. Deploy the updated project.

No new database migration is required for these UI and duplicate-conflict handling fixes. Keep the existing `0027_chat_interactions.sql` migration from v13 if it has already been applied; do not create a second copy of its tables.
