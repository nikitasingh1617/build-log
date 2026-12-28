# Phoenix cumulative update — voice notes

This archive retains the previously assembled Phoenix fixes and adds a complete voice-note draft/send flow.

## Voice note flow
- Record from the microphone control after granting browser permission.
- Recording panel shows an animated waveform and elapsed time.
- Pause/resume, finish, or discard the recording.
- Finished recordings can be previewed before sending.
- Pressing Send uploads the audio to the private `chat-attachments` bucket and then inserts the message with its attachment metadata.
- Audio-only messages use the non-empty message content `🎙️ Voice message`. This satisfies the existing `messages_content_check` constraint while the audio itself remains in the attachment payload.
- Sent audio is displayed with an in-chat audio player.

## Deployment
No new SQL migration is required for this voice-note fix. The existing `0027_chat_interactions.sql` and `0028_chat_interaction_repair.sql` migrations remain included from the prior cumulative package. Ensure those have already been applied if they were not applied previously.

Run:
```powershell
npm ci
npm run build
```

Then deploy the project. This archive has been syntax-transpiled for the modified TSX file; a full Next.js production build has not been run in this environment.
