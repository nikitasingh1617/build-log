# Phoenix VS Code contributor workflow patch

## Included files
- `app/components/VsCodeClone.tsx`: guided command panel with per-command and copy-all controls.
- `app/components/Collab.tsx`: shows the VS Code workflow to approved contributors and keeps the existing browser IDE available under a disclosure.
- `app/api/collab/route.ts`: adds the authenticated `prepare_vscode` action. It verifies approved collaboration, creates the contributor branch from the repository default branch when missing, and returns repository/branch details.

## Important architecture note
This first integration uses the existing Phoenix collaboration architecture: the project owner's encrypted GitHub OAuth token creates a dedicated branch in the owner's public repository. It does NOT yet implement fork-based contributions. Fork mode needs a contributor-authorized GitHub token or a GitHub App flow and should be a separate security-reviewed phase. Do not describe this version as fork-based.

## Apply
1. Back up your current project.
2. Extract this ZIP into the project root, preserving paths and replacing the included files.
3. Run `npm ci`, `npm run lint`, and `npm run build`.
4. Test with a disposable public repository and an approved collaborator before deploying.

The commands shown to contributors are explicit local commands; Phoenix does not execute commands on their computers. The `code .` command requires VS Code's `code` CLI to be installed and available on PATH.

## Existing behavior
The legacy browser IDE remains available under “Use the legacy browser editor instead”. Existing collaboration approval and Review Center behavior are not intentionally replaced.
