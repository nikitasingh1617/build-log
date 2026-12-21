-- Store rotating GitHub OAuth refresh credentials and expiry metadata.
-- Existing encrypted access tokens are preserved; reconnecting once populates
-- refresh_token_enc when the GitHub OAuth app issues expiring user tokens.
alter table public.github_tokens
  add column if not exists refresh_token_enc text,
  add column if not exists expires_at timestamptz,
  add column if not exists github_login text;

-- Keep this table server-only. No client roles may read or write credentials.
alter table public.github_tokens enable row level security;
revoke all on public.github_tokens from anon, authenticated;
