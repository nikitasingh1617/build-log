# Phoenix inbox restoration + cumulative messaging repair

This update is layered on top of the supplied `build-log-main` project snapshot. It preserves the existing community, social, profile, project, authentication, notification and messaging implementation rather than replacing the app.

## Restorations and fixes in this update

- Kept the inbox profile query limited to real profile fields (`id`, `username`, `full_name`, `avatar_url`, `bio`, `github_username`); it does not request the nonexistent `profiles.reputation` column.
- Filtered the message timeline to the currently selected conversation so cached messages from another DM/group cannot appear in the open thread.
- Reset conversation-scoped composer state when switching chats. Replies, edits, queued attachments and voice drafts can no longer accidentally carry over into a different conversation (which previously could cause cross-conversation reply/attachment validation failures).
- Loads the full message row on initial open and after realtime message changes, including `reply_to`, `edited_at`, reactions, pins and attachments with fresh signed URLs.
- Makes message refreshes authoritative, so deleted messages disappear instead of remaining in the local cache.
- Subscribes to message, reaction and pin changes so other participants' actions refresh the open thread.
- Corrected reaction aggregation so the current user's reaction state is shown even when another member reacted first.
- Direct-message presence counts only the other participant. Group presence counts online participants in that group, including the current user, and excludes unrelated users.
- Prevents a voice note from pushing an outgoing message beyond the five-attachment database limit.
- Fixes discard-while-recording so the asynchronous recorder stop event cannot resurrect a discarded voice draft.
- Adds a custom in-app voice player with play/pause, waveform seek, elapsed time and duration rather than relying on the browser's default audio controls.
- Restores consistent outer spacing, rounded panel edges, readable message typography and visible message action controls.
- Group chats use the full conversation width and do not reserve the direct-message profile rail.
- Preserves the existing in-app confirmation provider for destructive actions and the microphone Permissions-Policy (`microphone=(self)`).
- Keeps the existing owner-verified profile editor on the public profile page. A DM's right rail displays the other participant's profile as read-only; the app must not allow one member to edit another member's profile.

## Supabase migration

Run `supabase/migrations/0030_chat_realtime_publication.sql` after migrations `0027`, `0028` and `0029`. It safely adds `messages`, `message_reactions` and `message_pins` to the `supabase_realtime` publication when that publication exists and the tables are not already included.

Do not rerun earlier migrations if they have already been applied unless your normal Supabase migration process requires it.

## Install and verify

Keep your existing `.env.local` and deployment secrets. From the project root:

```powershell
npm ci
npm run build
```

Then test with two accounts:

1. Confirm existing DM names, avatars and message history are present.
2. Open a group and confirm the message column uses the space previously reserved for the DM profile rail.
3. Switch DM → group → DM and verify the composer, reply target, attachments and profile panel do not leak stale state.
4. Send, reply, edit, delete, react and pin/unpin messages.
5. Send a file attachment and a voice note; verify playback from the other account.
6. Verify the microphone prompt is not shown again after permission is granted.
7. Verify DM online status only reflects the other participant and group online counts reflect group participants.
8. Check both light and dark themes at desktop and mobile widths.

## Validation status

- Passed: TypeScript/TSX transpile syntax check for all 92 application, component and library source files.
- Passed: CSS parsing for `app/theme.css` and `app/globals.css`.
- Not verified: Full Next.js production build. Dependency installation did not complete in this packaging environment, and `next` was unavailable when `npm run build` was attempted.
- Not verified: Live Supabase policies, realtime publication, storage permissions or two-account end-to-end behavior. Those require your Supabase project and deployed environment.

This archive does not include `.env.local` or other deployment secrets.
