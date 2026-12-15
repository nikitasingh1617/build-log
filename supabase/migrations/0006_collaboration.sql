-- Collaboration requests, owner approval, and merge requests. Safe to re-run.
create table if not exists public.github_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_enc text not null,
  updated_at timestamptz not null default now());
alter table public.github_tokens enable row level security; -- no policies: only the server's service role can read it

create table if not exists public.collab_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  message text check (char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  created_at timestamptz not null default now(),
  unique (project_id, requester_id));
alter table public.collab_requests enable row level security;
drop policy if exists "See own or owned requests" on public.collab_requests;
create policy "See own or owned requests" on public.collab_requests for select using (
  requester_id = auth.uid() or exists (select 1 from public.projects p where p.id = project_id and p.author_id = auth.uid()));
drop policy if exists "Ask to collaborate" on public.collab_requests;
create policy "Ask to collaborate" on public.collab_requests for insert with check (
  requester_id = auth.uid() and status = 'pending'
  and not exists (select 1 from public.projects p where p.id = project_id and p.author_id = auth.uid()));

create table if not exists public.change_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  branch text not null, title text not null, pr_number int not null, pr_url text not null,
  status text not null default 'open' check (status in ('open','merged','declined')),
  created_at timestamptz not null default now());
alter table public.change_requests enable row level security;
drop policy if exists "See own or owned changes" on public.change_requests;
create policy "See own or owned changes" on public.change_requests for select using (
  author_id = auth.uid() or exists (select 1 from public.projects p where p.id = project_id and p.author_id = auth.uid()));
