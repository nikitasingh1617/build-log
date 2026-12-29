# Phoenix Calls

Phoenix Calls adds global one-to-one and group voice/video calling to the existing Messages experience. The call runtime is mounted in the root layout, so navigating between Phoenix pages does not unmount an active call.

## Included

- Voice and video call buttons in direct, group, and project conversation headers.
- Global incoming-call prompt, including while the recipient is on another Phoenix page.
- Accept, decline, hang up, minimize, and restore controls.
- Microphone mute, camera toggle, and video-call screen sharing.
- Group-call mesh connections using browser WebRTC.
- No recording API, recording UI, or recording storage is included.
- Existing Supabase authentication and conversation membership data are reused; no database migration is required.

## Network configuration

Calls use WebRTC with Google STUN servers by default. For reliable connections across restrictive NATs and corporate/mobile networks, configure a TURN server that supports the coturn REST credential scheme.

Add these server-only variables to `.env.local` and your deployment environment:

```env
TURN_URL=turn:your-turn-host.example:3478?transport=udp
TURN_SHARED_SECRET=your-coturn-static-auth-secret
```

The `/api/calls/ice-config` endpoint checks the signed-in Supabase session and creates one-hour, per-user TURN credentials. The shared secret is never sent to the browser. Do not use a long-lived credential as `TURN_SHARED_SECRET` in client-side variables.

If TURN is not configured, calls still attempt a direct STUN-assisted WebRTC connection, but some networks may not permit peer-to-peer media.

## Apply and verify

1. Extract the updated project ZIP over the existing Phoenix project, replacing files.
2. Keep the existing `.env.local`; add the optional TURN variables above if you have a TURN service.
3. Run `npm ci` and `npm run build`.
4. Deploy the application.
5. Test with two signed-in accounts in separate browsers/devices: voice call, video call, accept/decline, mute, camera, screen share, navigation during a call, and hang-up.
6. Test a group conversation with at least three accounts.

Browser microphone/camera permissions and HTTPS are required. Screen sharing is available only where the browser supports `getDisplayMedia`.

## Current limitations

- Group calls use a peer-to-peer mesh. This is appropriate for small groups, but a dedicated SFU such as LiveKit is recommended if Phoenix needs larger rooms or consistently high-quality group calls.
- Call history is not persisted in this first implementation.
- A full production build and live multi-account WebRTC test have not been completed in this packaging environment because the project dependencies and live Supabase/TURN services are not available here.
