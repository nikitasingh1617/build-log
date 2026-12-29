# Inline media presentation fix

- Image/video/file-only messages no longer insert the visible `📎 Attachment` text label.
- Voice-only messages retain the voice-note label for the existing audio UI.
- Legacy messages with the old `📎 Attachment` placeholder hide that redundant bubble when attachments are present.
- Images and videos are constrained to a compact size and aligned to the sender's side.
- Apply Supabase migration `0030_attachment_only_messages.sql` before deploying. Migration `0029` is also updated for fresh installs.

Run `npm run build` after applying the migration and updating the app.
