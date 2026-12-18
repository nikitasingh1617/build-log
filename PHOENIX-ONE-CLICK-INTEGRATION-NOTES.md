# Phoenix one-click VS Code integration status

This patch adds the local Windows helper foundation. It is not the complete requested workflow yet.

## Required remaining server/web integration

1. Change contributor GitHub sign-in to request `public_repo` scope and persist only the contributor's encrypted provider token using the existing `COLLAB_TOKEN_KEY` mechanism.
2. Add a server endpoint that verifies the signed-in contributor, checks their approved `collab_requests` row, decrypts only that contributor's token, checks GitHub `/user`, creates/locates their fork, verifies the fork's `parent` points to the project's exact owner repository, and prepares a branch on that fork.
3. Return only public repository URLs, branch names and target branch; never return tokens.
4. Update `VsCodeClone` to show contributor/fork identity and launch the `phoenix://setup/` link only after the server has prepared the fork.
5. Add contributor-authenticated PR creation against the owner repository using the contributor's token; store the resulting PR/review snapshot and append the submitted event.
6. Add a Git Assistant panel whose command examples derive from the verified fork, upstream and active branch. Commands remain explanatory/copyable; no hidden command execution.
7. Test owner/contributor isolation, revoked OAuth, unapproved users, fork mismatch, malformed protocol URLs, existing folders, Git failures, PR identity, review snapshots and merge revalidation.

## Why this patch does not pretend those steps are complete

The current source's `prepare_vscode` action uses the project owner's token and creates a branch in the owner's repository. Reusing it to launch the helper would violate the requirement that contributors push through their own GitHub identity. The helper therefore refuses to be presented as an integrated one-click feature until the contributor-token fork endpoint exists.
