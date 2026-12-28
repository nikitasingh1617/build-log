# Phoenix cumulative fix — inbox layout and voice player

This update is based on the previous cumulative Phoenix restoration ZIP. It preserves the prior inbox, DM/group layout, message actions, profile/presence, microphone and voice-note work.

## Fixes in this update

- Removed the embedded project-preview pane that was taking over the messaging workspace and compressing the active DM.
- Clicking a shared-project message now opens the actual project page in a separate browser tab. The inbox, conversation list, composer and DM profile panel remain in their normal layout.
- Shared-project links opened from Chat Details also open in a separate tab.
- Removed the preview state and iframe UI so project viewing cannot change the chat grid columns.
- Voice-message labels no longer wrap into narrow multi-line text.
- Voice duration metadata is read both from media events and immediately when already available, avoiding missed `loadedmetadata` events on cached audio.
- Unknown audio duration is displayed as `--:--` rather than incorrectly showing `0:00`.
- Voice-player layout has improved small-screen spacing.

## Validation

- Reviewed the affected JSX/TSX and CSS changes.
- `unzip -t` passes for the delivered archive.
- A full Next.js production build could not be run in this environment: `npm ci` timed out and dependencies were unavailable. Run `npm ci` and `npm run build` locally before deployment.
- This update does not include or modify `.env.local` or production secrets.
