# Phoenix cumulative update

This archive is a complete project snapshot assembled from the supplied Phoenix project and the subsequent requested fixes. It includes the community/social updates, the successive messaging UI and interaction updates, microphone permission handling, profile details panel improvements, and the build compatibility fixes.

## Included fixes

- Community: Following and general community feed work, profile follower/following lists and actions, search/discovery updates.
- Messaging: Discord-inspired three-column chat layout and spacing refinements, composer controls, emoji picker, voice-note recording/playback, attachments, message replies, edit/delete, reactions, pins, search, and profile details panel.
- Presence and confirmations: online/presence display updates and in-app confirmation provider in place of native confirmation prompts where integrated.
- Microphone: `Permissions-Policy` allows microphone access for this site (`microphone=(self)`); browser permission must still be granted by the user and the deployment must use HTTPS.
- Build fixes: app-root compatibility exports for legacy `./extras` and `./controls` imports, and `ProjectCard` now owns its `Project` type instead of importing a route module type.

## Apply

1. Back up your current project.
2. Extract this archive and replace the project files with the contents of the `build-log-main` folder (or open that folder as the project root).
3. Keep your existing `.env.local` and other deployment secrets; do not overwrite them with example values.
4. Install dependencies and build:

   ```powershell
   npm ci
   npm run build
   ```

5. Apply Supabase migrations in order if they have not already been applied. The chat interaction migrations included here are `0027_chat_interactions.sql` and `0028_chat_interaction_repair.sql`, after the earlier project migrations.
6. Deploy the application. Test messaging with two accounts, including send/reply/edit/delete, emoji reactions, pin/unpin, attachments, voice notes, and online status.

## Important validation note

This archive consolidates the changes and includes the reported missing-import and `ProjectCard` type fixes. A clean production build and live Supabase/browser verification could not be completed in this packaging environment. Run `npm ci` and `npm run build` locally before deploying, and share any next compiler error so it can be fixed against this same cumulative snapshot.

## 2026-12-29 — Vertical chat space, audio-only voice notes, builder profile

- Expanded usable conversation height within the viewport and reduced excess composer/share-selector height.
- Removed duplicate voice-note text labels; voice messages display the audio player only.
- Refined the right-side builder profile using fetched profile fields, with a more premium banner, identity, about and GitHub presentation.
- Preserved all earlier inbox, DM/group, in-page project split-view, recording, and message-action fixes.
- See `FIXES-2026-12-29-VERTICAL-CHAT-VOICE-AND-BUILDER-PROFILE.md`.

## 2026-12-29 — Project panel resizing and functional expand/restore
- Default project preview split is 75% conversation / 25% project.
- Added a draggable, keyboard-accessible divider with sensible min/max panel widths.
- Expand hides the conversation and lets the project occupy the workspace; Restore returns to the previous split layout.
- Close restores the regular inbox panels. All prior cumulative fixes remain in the source tree.
