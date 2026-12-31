# Phoenix communications rebuild — delivery status

## What is changed in this archive

- The existing Supabase-backed inbox has been visually refreshed in place. It remains the source of truth for direct/group/project conversations and preserves its existing message, attachment, voice-note, search, pin, reaction, edit/delete, presence, typing, read-state, and project-sharing handlers.
- The inbox retains its responsive three-panel layout (conversation list, active thread, contextual details) and now has a unified Phoenix ember-accented visual treatment, clearer panel hierarchy, improved message/composer surfaces, focus-visible states, and mobile spacing.
- The global call provider remains mounted at the application root, so call state is not tied to the messages route. The existing call UI supports incoming accept/decline, voice/video, camera-off fallback/retry, independent screen-share streams, device selection, draggable/minimizable/expandable call window, and session resume/revalidation.
- Notification preferences retain their existing categories and master controls, with separate incoming-call desktop and in-app switches.
- Fixed the TypeScript error in `GlobalCalls.tsx`: Supabase's RPC query builder is PromiseLike and does not expose `.catch()` directly. The RPC is now awaited inside `try/catch`.
- Includes the additive migration `0041_phoenix_inbox_calls_hardening.sql` and deployment notes.

## Important scope and verification limits

This is an in-place UI rebuild using the existing inbox implementation, **not** the separate modular `app/messages/inbox/*` component tree described in Claude's transcript. The original transcript's modular files were not present in the delivered source tree, so they have not been represented as if they were included. The existing inbox already contains the underlying interactions and was preserved rather than replaced with a mock UI.

A full Next.js production build, real multi-browser WebRTC test, and migration execution against a live Supabase project have not been run in this environment. The package dependencies are not installed here. Consequently this archive is a substantial source update, but not a claim of production certification. Apply migration 0041 to staging, run `npm ci && npm run build`, and complete the two-user chat/call test matrix before production deployment.
