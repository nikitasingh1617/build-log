# Phoenix messages — vertical chat, audio-only voice notes, builder profile

This cumulative update builds on the previous in-page project split-view restoration. It does not replace the messages page or remove earlier inbox, DM, group, profile, project-preview, message-action, or recording behaviour.

## Changes in this update

- Increased the usable vertical height of the messages workspace by making the inbox wrapper a full-height flex layout and allowing the conversation grid/history to consume the remaining viewport height.
- Tightened the composer and project-share selector so they take less vertical space while keeping attach, record, formatting, emoji, text entry, and send controls available.
- Removed the redundant `Voice message` text bubble for legacy voice-note placeholder content. Voice-note messages now present the audio player only.
- Removed the repeated `Voice message` / `Preview` caption from the audio player. The player retains play/pause, waveform seeking, elapsed/total duration, and volume icon.
- Refined the right-hand builder profile with a branded banner, clearer identity hierarchy, improved avatar treatment, profile/about card, GitHub link treatment, and a stronger full-profile action. It only displays fields actually fetched from the `profiles` table; it does not invent profile statistics or presence.
- Kept project preview in the same page, with split view, expand/restore, and close behaviour from the prior cumulative update.

## Files changed

- `app/messages/page.tsx`
- `app/messages/extras.tsx`
- `app/theme.css`

## Validation

TypeScript transpilation syntax checks were run for the two changed TSX files. A full Next.js production build was not run because this ZIP does not include `node_modules`; run `npm ci` followed by `npm run build` in the project directory.
