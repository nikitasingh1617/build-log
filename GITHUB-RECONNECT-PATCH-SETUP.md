# Phoenix owner GitHub reconnect patch

## Files
- `app/api/collab/route.ts`
- `app/components/Collab.tsx`

## What changes
- The collaboration status endpoint now validates the saved owner token against the actual public GitHub repository instead of treating any encrypted token as valid.
- It distinguishes missing authorization, expired/revoked authorization (401), insufficient access/rate limiting (403), and repository visibility/access problems (404).
- The project owner sees a `Reconnect GitHub` action when the saved connection is missing or cannot access the repository.
- The reconnect link uses the existing `/auth/login?collab=1` OAuth flow and existing encrypted token storage. No new secrets, migration, or encryption key rotation are required.

## Apply
1. Back up your current project.
2. Extract this ZIP into the project root, preserving folder paths and replacing the two files.
3. Run:
   ```powershell
   npm run lint
   npm run build
   ```
4. If both pass, commit and push, then wait for Vercel deployment to become Ready.
5. Sign in as the project owner and open the project. If GitHub needs reconnecting, click `Reconnect GitHub`, authorize the same GitHub account that owns or can write to the public repository, and return to the project.
6. Click `Prepare my VS Code workspace` again.

## Notes
- This does not change the existing owner-token architecture or implement fork-based contributor OAuth.
- The OAuth callback must continue to have the existing `public_repo` scope for the collaboration flow.
- Do not regenerate `COLLAB_TOKEN_KEY`; doing so would make previously encrypted GitHub tokens unreadable.
- The status check is diagnostic. The workspace preparation endpoint still performs its own authorization and branch operations.
