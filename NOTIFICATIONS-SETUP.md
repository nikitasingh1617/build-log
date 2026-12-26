# Notifications + shared sidebar: setup

Copy these files over your project, keeping the folders. Then:

1. **Supabase SQL Editor:** run `supabase/migrations/0014_message_notifications_and_push.sql`.
   This alone makes message notifications work while Phoenix is open.
2. **Install and make keys:** `npm install`, then `npx web-push generate-vapid-keys`.
3. **Vercel environment variables** (then redeploy, the public key is read at build time):
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = public key
   - `VAPID_PRIVATE_KEY` = private key (keep secret)
   - `VAPID_SUBJECT` = `mailto:` + your email
   - `PUSH_WEBHOOK_SECRET` = any long random string
   - `SUPABASE_SERVICE_ROLE_KEY` must already be set
4. **Supabase > Database > Webhooks > Create:**
   - Table `public.notifications`, event **Insert**
   - Type HTTP Request, method POST, URL `https://YOUR-SITE/api/push/send`
   - Headers: `Content-Type: application/json` and `x-webhook-secret: <same secret as step 3>`
5. On **each account/device**: Settings > Notifications > **Allow alerts**, check the toggles, **Save preferences**.

## Test
Close every Phoenix tab on your account (leave the browser running) and send a message from your friend's account.

If nothing arrives, check in order: a row exists in `notifications`; a row exists in `push_subscriptions`;
the webhook's response in `net._http_response` (401 = secret mismatch, 503 = missing env variable);
your OS allows notifications for the browser.

## Limits set by browsers and operating systems
- Browser fully quit: enable "Continue running background apps" (Chrome/Edge on Windows). Otherwise alerts arrive at next launch.
- iPhone/iPad: needs the site added to the Home Screen, and this project has no web app manifest yet.
- The OS decides where the pop-up appears (Windows: bottom-right, macOS: top-right). The in-app alert drops from the top.
- The in-app chime can only play after you have clicked or typed once on the page.

`app/components/GlobalBrand.tsx` is no longer used and can be deleted.
