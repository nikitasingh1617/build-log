# GitHub credential reliability patch

This patch changes only the listed files and adds one Supabase migration.

## Files
- `lib/collab.ts` — central encrypted token loading and refresh/rotation.
- `app/auth/callback/route.ts` — persists and verifies access token, refresh token, expiry and GitHub login.
- `app/api/collab/route.ts` — uses the central credential helper for owner and contributor operations.
- `app/api/workspace/terminal/session/route.ts` — uses the same helper.
- `supabase/migrations/0011_github_token_refresh.sql` — adds refresh metadata columns.

## Apply
1. Copy the files into the matching locations in your project, preserving the folders.
2. Run `0011_github_token_refresh.sql` in the Supabase SQL Editor.
3. In Vercel, confirm `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `COLLAB_TOKEN_KEY` are set for Production and Preview. **Do not regenerate `COLLAB_TOKEN_KEY`**; it must remain the same key used to encrypt existing rows.
4. Deploy the updated project.
5. Reconnect GitHub once using the Phoenix collaboration button. This refreshes the saved token record and stores a refresh token if GitHub/Supabase supplies one.
6. Open the collaboration status again. It should show the verified GitHub login and repository access result.

## Important limitations
GitHub only supplies refresh tokens when the OAuth app/provider flow is configured for expiring user tokens and the provider returns one. Existing access tokens that have already expired and have no stored refresh token cannot be recovered; one fresh OAuth connection is required. This patch does not change contributor approvals, review history, or repository permissions.

The callback still requires the existing Supabase GitHub provider configuration and `public_repo` scope for collaboration connections.
