# Phoenix secure collaboration upgrade

## Included

- A dedicated owner-only Review Center at `/project/[id]/reviews`.
- Review history listing is database-backed and does not require an active GitHub token. Live diff inspection and approve/reject/merge still require the owner's valid GitHub connection.
- Contributor workspace preparation uses the signed-in contributor's encrypted GitHub token, verifies an approved collaboration request on the server, creates/uses the contributor's own public-repository fork, and creates a contributor branch there.
- The VS Code instructions clone the contributor fork, add the original repository as `upstream`, fetch/switch to the contributor branch, and include a GitHub CLI command to open a PR against the original repository.
- Contributor workspace availability is no longer incorrectly gated by the owner's GitHub connection status.
- Contributor display names prefer profile display name, then full name, then username.

## Security behavior

- GitHub provider tokens remain encrypted in `github_tokens`; no token is returned to the browser or placed in a URL/terminal command.
- The API authenticates the current Supabase user and checks approval before using that user's GitHub token.
- Contributors do not use the owner's token to create their fork or branch.
- Fork setup is limited to public GitHub repositories. The original repository remains the upstream remote.
- Local Git commands are displayed for the user to inspect and run. This patch does not install a background agent or execute shell commands from the browser.
- Owner review actions remain owner-only and are revalidated server-side.

## Setup

1. Apply the existing Supabase migrations in order, including `0009_contribution_review_history.sql` if it has not already been applied.
2. Keep the existing `COLLAB_TOKEN_KEY`; do not rotate it, because doing so makes previously encrypted GitHub tokens unreadable.
3. Ensure GitHub OAuth requests `read:user public_repo` for the collaboration connection. Each contributor must reconnect their own GitHub account using the “Reconnect your own GitHub account” link so their own token is stored server-side.
4. Confirm `SUPABASE_SERVICE_ROLE_KEY` and `COLLAB_TOKEN_KEY` exist only in server-side deployment environment variables.
5. Contributors need Git, VS Code (`code` on PATH), and GitHub CLI (`gh`) installed and authenticated as their own GitHub account to use the final PR command.

## Important current boundary

This patch prepares contributor-owned forks and branches and provides the local VS Code/Git workflow. It does not yet implement a one-click native local helper, nor does it create the PR automatically from Phoenix. The PR command opens GitHub's PR form using the contributor's local GitHub CLI identity. Do not describe the browser as capable of silently running local commands.

## Validation

The source patch was reviewed statically. A full dependency install/build could not be completed in the build environment because `npm ci` timed out while fetching packages. Run `npm ci`, `npm run lint`, and `npm run build` in the project environment before deploying.
