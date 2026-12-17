# Isolated terminal gateway contract

The IDE uses xterm.js in the browser. The application server deliberately does **not** spawn a shell. A separate sandbox service is required before real shell execution is enabled.

## Application configuration

Set these server-only environment variables in local development and the deployment platform:

- `TERMINAL_GATEWAY_URL`: HTTPS origin of the isolated terminal control plane.
- `TERMINAL_GATEWAY_SECRET`: long random service-to-service bearer secret. Never prefix it with `NEXT_PUBLIC_` and never expose it to the browser.

The app's `POST /api/workspace/terminal/session` route authenticates the user, checks that the project is open for collaboration, checks owner/approved-collaborator status, verifies the repository is public, applies a per-user rate limit, and then calls `POST {TERMINAL_GATEWAY_URL}/v1/sessions` using the server secret.

## Gateway `POST /v1/sessions`

Request JSON:

```json
{
  "projectId": "database project id",
  "userId": "authenticated user id",
  "repository": {
    "owner": "github owner",
    "name": "repository name",
    "cloneUrl": "https://github.com/owner/repository.git"
  },
  "branch": "pin/contributor",
  "baseBranch": "main",
  "limits": {
    "cpu": 2,
    "memoryMb": 2048,
    "diskMb": 4096,
    "idleTimeoutSeconds": 1800,
    "maxLifetimeSeconds": 3600
  }
}
```

Return JSON:

```json
{
  "websocketUrl": "wss://same-gateway-host/session/one-time-ticket",
  "ticket": "single-use-short-lived-ticket",
  "expiresAt": "ISO-8601 timestamp"
}
```

The app accepts only `wss:` URLs on the configured gateway hostname. The ticket is sent as a WebSocket subprotocol (`phoenix-terminal`, ticket), not as a query-string parameter.

## Shared working-copy synchronization

The editor sends debounced writes to `POST /api/workspace/terminal/sync` with `{ "action":"write", "projectId":"...", "path":"src/file.ts", "content":"..." }`. The app validates the signed-in user, project eligibility, approved collaboration status and path, then calls `PUT /v1/workspaces/{projectId}/files` with `{ userId, path, content }` on the gateway. A read uses the same app route with `action:"read"` and maps to `POST /v1/workspaces/{projectId}/files`; a delete maps to `DELETE`.

The gateway must resolve these operations only to the authenticated user's active session for that project, reject paths outside the repository root, preserve file modes safely, and emit a `workspace:changed` WebSocket packet when a terminal command changes or deletes a file. The editor listens for those packets and refreshes open files. The container's repository worktree is therefore the shared filesystem for the terminal and editor.

## WebSocket protocol

Client to gateway JSON messages:

- `{ "type": "input", "data": "..." }` — terminal stdin.
- `{ "type": "resize", "cols": 120, "rows": 30 }` — PTY dimensions.

Gateway to client JSON messages:

- `{ "type": "output", "data": "..." }` — terminal stdout/stderr.
- `{ "type": "error", "message": "..." }` — safe user-facing error.

## Isolation requirements (mandatory before production)

The gateway must create one disposable container/microVM per session; run as an unprivileged user; enforce CPU, memory, disk, process, network and wall-clock limits; mount no host paths or Docker socket; use a read-only base image; disable privileged mode and host networking; enforce idle shutdown; validate one-use tickets and bind them to the authenticated user/project; audit session creation/termination; and destroy the workspace on expiry. Do not pass the owner's GitHub token or the app's service-role key into the shell environment.

The app includes the authenticated session and file-sync control-plane routes, but a gateway implementation is not included in this repository. Until it is deployed and configured, the terminal clearly reports that the isolated service is unavailable; it does not silently fall back to executing commands on the web server.
