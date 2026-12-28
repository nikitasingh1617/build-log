# Messages interaction and layout hotfix

This hotfix updates `app/messages/page.tsx` and `app/theme.css`.

## What changed
- Reaction toggles now read the authoritative reaction row before changing it, prevent duplicate in-flight clicks, and use conflict-safe inserts. This fixes the `message_reactions_pkey` duplicate-key error.
- Pin creation uses an idempotent conflict-safe upsert, so concurrent clicks/devices do not surface duplicate-key errors.
- Error feedback is now a dismissible fixed toast instead of a normal flex child that can consume a large portion of the inbox width.
- Desktop chat columns use the available viewport width with tighter, responsive side rails.

## Apply
Merge the two changed files into the project root, preserving the folder structure. No new database migration is required for this code-only hotfix. Keep the already-applied chat migration `0027_chat_interactions.sql` in place.

Then run `npm ci`, `npm run build`, and deploy. Verify reactions by clicking the same emoji twice (add then remove), pin/unpin a message, reply, edit/delete an owned message, and test from a second account/browser session.

## Validation note
The source edits and archive were checked. A production build could not be completed in this environment because the local dependency install was incomplete (`next` was missing); `npm ci` also timed out. Run the build locally before deploying.
