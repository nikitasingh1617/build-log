# IDE setup and deployment notes

This source now includes the CodeMirror 6 editor, xterm.js terminal frontend, authenticated terminal-session API, and authenticated shared-workspace file-sync API. The existing GitHub collaboration editor/commit/merge-request API remains the source of truth for branch commits and owner-approved merges.

## Install dependencies

The development environment used to prepare this archive had no DNS/network access to npm, so the package manifest and lockfile root manifest have been updated but the new package tarballs could not be downloaded and the full lockfile could not be regenerated here. In the project directory, run:

```bash
npm install
```

This resolves the CodeMirror/xterm packages and refreshes `package-lock.json`. Then run:

```bash
npm run lint
npm run build
```

Use the resulting refreshed lockfile in your deployment/CI. Do not run `npm ci` against the archive's pre-refresh lockfile; run `npm install` once first and commit the regenerated lockfile.

## Editor and source control

The CodeMirror editor provides syntax highlighting for TypeScript/JavaScript, Python, HTML, CSS, JSON and Markdown. Tabs, explorer, staged/unstaged changes, per-file diff preview, resize handles and fullscreen remain in `app/components/workspace/Ide.tsx`. Changes are committed to the contributor branch through the existing GitHub API endpoint. The owner approval/merge-request flow remains unchanged.

## Real terminal requirement

xterm.js is the terminal emulator, not the shell. For security, this app never executes shell commands inside Next.js or on Vercel. Configure and deploy the separate sandbox gateway described in `TERMINAL-GATEWAY.md`, then set `TERMINAL_GATEWAY_URL` and `TERMINAL_GATEWAY_SECRET` in server-side environment variables. Until that service exists, the UI displays an explicit unavailable message rather than pretending a shell is running.

The gateway must implement the documented session, PTY WebSocket, and shared file synchronization APIs. It must provide a disposable isolated container/microVM per approved user/project session. The gateway itself is not bundled in this ZIP and must pass an independent security review before production use.
