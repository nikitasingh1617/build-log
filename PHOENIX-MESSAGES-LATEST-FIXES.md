# Phoenix messaging cumulative update

This archive is based on the previous cumulative Phoenix project and retains its earlier changes.

Latest messaging fixes:
- The microphone button now calls the browser permission API directly from the user gesture.
- The in-app permission dialog appears only when microphone access is denied or blocked; once the browser grants access, subsequent recordings do not reopen the dialog.
- The direct-chat profile rail now fetches and displays profile bio, GitHub username, and reputation in addition to avatar, display name, and handle.
- Message reaction control now opens a picker for the supported reaction set.
- Messaging profile rail spacing and typography have been refined for the existing light/dark theme tokens.
- Added migration `0029_message_content_and_voice_repair.sql` to repair the messages content check and explicitly grant member-scoped read/insert/update/delete policies for messages plus reaction/pin policies.

## Required database step
Run `supabase/migrations/0029_message_content_and_voice_repair.sql` in the Supabase SQL Editor after migrations 0027 and 0028.

## Verify before deployment
Run:
```bash
npm ci
npm run build
```
Then test reply, reaction, pin/unpin, edit, delete, microphone recording, preview, send, and playback with two signed-in accounts. A successful ZIP/TSX syntax check is not a substitute for a production build or live Supabase test.
