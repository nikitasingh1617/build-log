# Phoenix community + messaging overhaul

This patch continues the existing Phoenix / Build Log application. It preserves the existing Next.js and Supabase architecture and adds to the current social and chat systems.

## Included changes

- Profile pages now mount the follow component, showing follower/following counts, expandable member lists, follow/unfollow, and the existing block controls.
- Community stream distinguishes the public **Community** feed from the **Following** feed. The Following feed includes posts by followed people and posts from followed projects.
- Post cards expose follow/unfollow for the author, and the community feed includes a compact builder-discovery rail plus links into search, projects, and leaderboard.
- Search has been rebuilt as a discovery surface for people, projects, and posts, with result filters and follow actions on people.
- Removed the overlapping **All Updates** item from the main sidebar; the existing `/updates` route remains available for legacy links.
- Messaging adds in-conversation search, a Ctrl/Cmd+K quick switcher, replies, edit/delete for your own messages, reactions, pins, pinned-message shortcuts, emoji insertion, basic Markdown rendering, @profile mentions, live typing/online presence, file attachments, and voice-note recording/playback.
- Added `supabase/migrations/0027_chat_interactions.sql` for chat replies, edit timestamps, attachment metadata, private chat file storage, message reactions, and message pins.

## Apply

1. Back up the deployed project and merge this archive into the project root.
2. In Supabase SQL Editor, run `0027_chat_interactions.sql` **after** migrations `0021` through `0026` have been applied. This archive already contains migrations `0024`, `0025`, and `0026`; do not skip them if they are not yet deployed.
3. Deploy the application after the migration succeeds.
4. Test with two real accounts: follow/unfollow, check both profile lists, publish a post from one account, verify it appears in the other account's Following feed, and verify it also appears in Community.
5. In Messages, test a direct chat and a project/group chat with two accounts: send/reply/edit/delete, reactions, pin/unpin, search, Ctrl/Cmd+K, attach a file, record/play a voice note, and confirm typing/online status.
6. Confirm a non-member cannot read a private conversation or its uploaded files. The new attachment bucket is private; file access is limited by conversation membership.

## Notes and validation boundary

- The new migration is additive and uses `IF NOT EXISTS` / drop-and-recreate policies where applicable. It must still be run against the actual Supabase project to validate the existing schema and privileges.
- The project archive and changed TSX files were inspected. TypeScript/TSX parser checks pass for all changed TSX files.
- A full Next.js build could not be completed in this environment because the dependency installation did not finish and the available `node_modules` tree is incomplete. Run `npm ci` and `npm run build` in your normal project environment before production deployment.
- Browser behavior, actual Supabase RLS behavior, realtime presence, and two-account attachment permissions have not been verified against your live Supabase project. The checks above are required before treating this as production-ready.
