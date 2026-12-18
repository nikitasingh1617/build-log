# Phoenix Collaborate UI + GitHub diagnostics patch

## Included files
- `app/components/Collab.tsx`: new VS Code-first collaboration introduction, keeps owner request/review UI, makes the browser editor an explicitly collapsed fallback.
- `app/components/VsCodeClone.tsx`: responsive VS Code workspace and command panel, clearer error display.
- `app/api/collab/route.ts`: distinguishes repository access failures, branch lookup failures and branch creation failures; handles a concurrent branch-create (422) by verifying the branch exists.
- `app/theme.css`: responsive styles and overflow containment for the redesigned Collaborate screen.

## Apply
1. Back up the current project.
2. Extract this ZIP into the project root, preserving paths and replacing the included files.
3. Run `npm ci`, `npm run lint`, and `npm run build`.
4. Test against a disposable public repository with an owner account that has write access.

## Important architecture note
This patch deliberately retains the existing owner-token / contributor-branch workflow. The current OAuth implementation stores the project owner's GitHub token; it does not yet store a contributor-authorized token or implement forks. Fork-based contributions remain a separate phase requiring a contributor OAuth authorization flow and corresponding secure token storage. Do not describe this patch as fork-based.

The new API errors include GitHub's HTTP status and response message where safe, and server logs include the status and repository/branch context. Never log access tokens.
