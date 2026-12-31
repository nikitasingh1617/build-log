# Phoenix communications rebuild

This rebuild starts from the uploaded `build-log-main` source archive and preserves the existing Phoenix Hub application structure, Supabase client setup, messaging tables, authentication, project collaboration, and notification settings.

## Included changes

- Incoming video calls now fall back to audio-only when camera capture fails. The camera can be retried after joining.
- Camera and screen share use separate pre-negotiated WebRTC video senders, so sharing does not replace the camera track.
- Remote audio and camera tracks are merged for playback; remote screen-share streams are kept separately for presentation rendering.
- Added microphone, camera, and speaker device selectors. Device changes replace the active sender rather than restarting the call.
- Added a soft repeating incoming-call ring, background desktop call notifications controlled by the general desktop switch and the incoming-call desktop switch, and room-ID de-duplication across tabs.
- Active calls are persisted per browser tab and revalidated against call membership, expiry, and room state after refresh.
- Added periodic call-membership heartbeats and ICE restart attempts after transient network interruption.
- Added draggable, minimizable, and expandable call windows.
- Added per-person call mute controls in the existing conversation options.
- Added a database migration that publishes conversation-membership inserts to Supabase Realtime, hardens group creation, and records call mode and participant lifecycle timestamps.
- Added subtle inbox motion, focus-visible treatments, and call-stage layout refinements consistent with Phoenix's existing visual tokens.

## Database migration

Apply `supabase/migrations/0041_phoenix_inbox_calls_hardening.sql` after the existing migrations (through `0040_call_notification_controls.sql`). The migration is additive and keeps existing conversations, messages, call history, and notification preferences.

## Deployment requirements

- Configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as usual.
- For better connectivity across restrictive networks, configure `TURN_URL` and `TURN_SHARED_SECRET` as documented in `.env.example`. STUN-only calls cannot guarantee connectivity through every NAT/firewall.
- Camera, microphone, and screen sharing require a secure context (HTTPS, or localhost during development).
- Desktop incoming-call alerts require browser notification permission, both desktop notification switches, VAPID keys, and the Supabase Database Webhook for `notifications` to call `/api/push/send` with `x-webhook-secret`. The new migration queues only desktop-enabled call alerts; the live provider owns the in-app ringing surface. Shared notification tags prevent the live-tab fallback and push copy from stacking as two alerts.

## Verification status

The changed TypeScript/TSX files were syntax-transpiled with the available TypeScript compiler. A full `next build`, browser-based multi-user test, and live Supabase migration run could not be completed in this environment because the package installation could not complete and no Supabase/Postgres service was available. Do not treat this archive as a substitute for staging verification. Run `npm ci`, `npm run build`, and the Phoenix multi-session call/chat tests after applying the migration in a Supabase staging project.
