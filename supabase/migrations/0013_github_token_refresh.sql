-- GitHub OAuth expiring-token support. Safe additive migration; existing access tokens remain intact.
alter table public.github_tokens
  add column if not exists refresh_token_enc text,
  add column if not exists expires_at timestamptz,
  add column if not exists github_login text;

-- Keep provider credentials server-only. The service role used by Phoenix server routes bypasses RLS.
alter table public.github_tokens enable row level security;
revoke all on public.github_tokens from anon, authenticated;
