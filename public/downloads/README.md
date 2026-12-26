# Phoenix Local Workspace Helper (Windows starter)

This is the local execution component for Phoenix's one-click VS Code workflow. It is a small, free Node.js helper; it does not run a local web server and does not receive GitHub access tokens.

## Requirements

- Windows 10/11
- Node.js 20 or newer
- Git for Windows with Git Credential Manager configured
- Visual Studio Code with the `code` command available on PATH

## Install once

1. Extract this folder to a stable location (for example `%LOCALAPPDATA%\Phoenix\helper`).
2. Open PowerShell in this folder.
3. Run `Set-ExecutionPolicy -Scope Process Bypass` (only for this PowerShell window).
4. Run `./install-windows.ps1`.

The installer registers the `phoenix://` protocol only for the current Windows user. It does not require administrator rights. It registers CMD with `/k` so the terminal stays open for the confirmation prompt, Git output, and any errors. Review the script before running it.

**If the helper was already installed:** replace the helper folder files with this updated version, then rerun `./install-windows.ps1` from PowerShell. Re-running the installer refreshes the Windows protocol command; no administrator rights or workspace deletion is needed.

## Link contract

Phoenix may launch a URL shaped like:

`phoenix://setup/?repo=https%3A%2F%2Fgithub.com%2FCONTRIBUTOR%2FPROJECT.git&upstream=https%3A%2F%2Fgithub.com%2FOWNER%2FPROJECT.git&branch=phoenix%2Fcontributor&target=main`

The helper validates the scheme, host, both credential-free GitHub URLs and branch names. It uses `spawn()` with argument arrays and `shell:false`; it never interpolates webpage data into a shell command. It prompts the user before running Git. The Windows protocol opens a persistent CMD window, so the prompt and errors remain visible. After successful clone/remote/branch setup, it launches VS Code with the prepared folder. Existing destination directories are never overwritten. Git credentials are handled by Git Credential Manager, not Phoenix.

## Important integration/security notes

- Phoenix server must create/verify the contributor fork and branch using that contributor's own OAuth token before emitting this link. Never substitute the owner's token or the owner's repository clone URL for `repo`.
- Do not put OAuth tokens, Supabase tokens, passwords, or signed credentials in the protocol URL.
- The helper currently targets Windows. macOS/Linux installers and full server-side fork/PR integration are separate integration work; do not advertise those platforms as supported yet.
- The helper intentionally refuses to overwrite an existing workspace. Recovery from a partial clone is manual: inspect the folder, then remove or rename it yourself before retrying.
- This starter is not yet a complete production integration by itself. The Phoenix web button must only generate this URL after server-side authorization and contributor-fork preparation are implemented.

## Uninstall

Run `./uninstall-windows.ps1`. This removes the per-user protocol registration; it does not delete your workspace folders or Git credentials.
