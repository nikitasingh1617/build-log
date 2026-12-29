# Phoenix — inline media and mobile responsive update

## Messaging media
- Image uploads remain in the existing `chat-attachments` Supabase Storage bucket and are rendered as inline image previews inside the message.
- Selecting an image opens an in-app lightbox; Escape, backdrop click, and the close control dismiss it.
- Video uploads are accepted using `video/*` and render inline with browser-native playback controls and `playsInline`.
- The existing audio player and file download behavior are retained.
- The existing 15 MB per-file and five-attachment limits remain unchanged.

## Mobile behavior
- The inbox list occupies the full available width when no conversation is selected.
- Opening a DM or group switches to a full-width conversation; Back returns to the inbox.
- The DM profile rail no longer remains visible by default on phone-sized screens. Details opens as a full-screen overlay.
- The message history flexes to consume available vertical space; the composer remains at the bottom and respects safe-area insets.
- Project preview stacks beneath the chat on phones; desktop keeps the side-by-side 75/25 default and draggable resizer.
- Added shared responsive guardrails for all project routes: prevent horizontal viewport overflow, constrain media/inputs, and allow wide tables and code blocks to scroll.

## Validation
- TypeScript transpile syntax checks passed for `app/messages/page.tsx` and `app/layout.tsx`.
- CSS brace balance passed.
- Full `npm run build`, browser device testing, and real Supabase upload/playback verification were not available in this packaging environment. Run `npm ci` and `npm run build` before deployment, then test image, video, audio, DM, group, project preview, and profile flows on a phone.
