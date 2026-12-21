# Phoenix GitHub token-renewal patch

Based on `build-log-main (4)(2).zip`. Changed files only:
- `lib/collab.ts` — encrypted credential loading and refresh-token rotation.
- `app/auth/callback/route.ts` — saves and verifies the GitHub access token, refresh token, expiry and account login.
- `app/api/collab/route.ts` — uses the central credential helper for owner and contributor GitHub operations.
- `app/api/workspace/terminal/session/route.ts` — uses the same helper for workspace setup.
- `supabase/migrations/0013_github_token_refresh.sql` — additive credential metadata columns.

## Apply in this order
1. Back up your current project and merge these files into the project root, preserving folders. Do not replace the whole project.
2. Run `0013_github_token_refresh.sql` in Supabase SQL Editor. **Do not run a migration named 0011**; your project already uses that number.
3. In Vercel, confirm the existing platform GitHub OAuth App's `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` are configured for Production. Keep `COLLAB_TOKEN_KEY` exactly unchanged. Never put a personal access token in Vercel.
4. Run `npm run build`. Deploy only if it succeeds.
5. After deployment is Ready, the project owner reconnects through Phoenix's collaboration GitHub button once. The callback must report a verified save.
6. Re-open the workspace and check Vercel logs. Do not ask contributors to reconnect unless their own GitHub token is also expired.

## Important behavior
- GitHub only issues refresh credentials when the OAuth app/provider is configured to issue expiring user tokens and the provider response contains a refresh token. This patch stores it if Supabase exposes `provider_refresh_token`; it does not invent one.
- Legacy non-expiring GitHub access tokens continue to work. An already-expired token without a refresh credential requires one fresh owner authorization.
- Refresh credentials are encrypted with the existing `COLLAB_TOKEN_KEY`; no token is returned to the browser or logged.
- Existing collaboration requests, approvals, review history and access tokens are not deleted.
- The callback records an approximately 7h50m expiry for GitHub expiring access tokens to renew before the documented 8-hour lifetime.

## Validation
The archive paths and contents were checked. A full `npm run build` was not run in this environment; run it locally before deployment.
