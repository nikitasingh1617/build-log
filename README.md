# Build Log — NIAT

A Next.js + Supabase foundation for a campus project showcase, GitHub activity wall, peer-review bounties, and student profiles.

## Included in this starter

- Light, responsive discovery landing page with sample projects
- Next.js App Router and TypeScript
- Supabase browser/server client helpers
- GitHub OAuth sign-in route and auth callback
- Initial Supabase schema with Row Level Security
- GitHub webhook endpoint with HMAC SHA-256 verification and delivery deduplication
- Data model for projects, votes, GitHub events, bounties, submissions, and reputation

The landing page intentionally uses sample data until the Supabase project is configured and the feed query is wired in.

## 1. Requirements

- Node.js 20.9+
- A Supabase project
- A GitHub OAuth App (for login)
- A GitHub webhook secret (for event ingestion)

## 2. Run locally

```bash
npm install
cp .env.example .env.local
# Fill in the Supabase and GitHub values
npm run dev
```

Open http://localhost:3000.

## 3. Configure Supabase

1. Create a Supabase project.
2. In Authentication → Providers, enable GitHub.
3. Configure the GitHub OAuth Client ID and Secret in Supabase's GitHub provider settings.
4. Add `http://localhost:3000/auth/callback` to the Supabase redirect URL allowlist.
5. Copy the project URL and anon key into `.env.local`.
6. Run `supabase/migrations/0001_initial_schema.sql` in the Supabase SQL Editor.

For production, add your deployed callback URL to the redirect allowlist too.

## 4. Configure GitHub webhooks

For each linked repository, configure a webhook pointing to:

`https://YOUR_DOMAIN/api/webhooks/github`

- Content type: `application/json`
- Secret: same value as `GITHUB_WEBHOOK_SECRET`
- Events: Pushes, Releases (and Pull requests when needed)

The endpoint verifies `X-Hub-Signature-256`, stores the raw event payload, and deduplicates deliveries using `X-GitHub-Delivery`.

## 5. Environment variables

- `NEXT_PUBLIC_SUPABASE_URL`: Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: public anon/publishable key
- `SUPABASE_SERVICE_ROLE_KEY`: server-only service role key; never prefix with `NEXT_PUBLIC_`
- `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`: GitHub OAuth app credentials (OAuth provider setup is managed in Supabase)
- `GITHUB_WEBHOOK_SECRET`: webhook HMAC secret
- `NEXT_PUBLIC_SITE_URL`: canonical site URL

## 6. Suggested implementation order

1. Replace sample feed with a Supabase query and project detail route.
2. Add authenticated project submission with URL validation and metadata extraction.
3. Add transactional vote/unvote RPC and computed vote counts.
4. Add GitHub repository linking and webhook-to-project ownership mapping.
5. Add Supabase Realtime subscription for the activity feed and `/tv`.
6. Add bounty acceptance workflow and server-side reputation ledger updates.

## Security notes

- Never expose the Supabase service role key to the browser.
- Keep RLS enabled; do not add broad write policies.
- Add rate limits to project submissions, votes, and webhook processing.
- Validate URL schemes and block private/loopback IP destinations in any URL metadata scraper to prevent SSRF.
- Treat iframe previews as untrusted content. Use restrictive sandbox attributes and a non-iframe fallback when embedding is blocked.
- Do not award reputation directly from client-side requests. Use server-validated RPCs or trusted server functions.
- Add admin/moderator roles before public launch.
