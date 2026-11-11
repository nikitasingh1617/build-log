-- Build Log initial schema. Apply with Supabase CLI or SQL Editor.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text,
  avatar_url text,
  bio text,
  github_username text unique,
  reputation integer not null default 0 check (reputation >= 0),
  created_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  slug text unique not null,
  description text not null default '' check (char_length(description) <= 500),
  live_url text,
  repo_url text,
  thumbnail_url text,
  category text not null default 'Other',
  tags text[] not null default '{}',
  preview_enabled boolean not null default false,
  status text not null default 'published' check (status in ('draft','published','hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_created_at_idx on public.projects(created_at desc) where status = 'published';

create table public.votes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(project_id, user_id)
);
create index votes_project_id_idx on public.votes(project_id);

create table public.github_events (
  id bigint generated always as identity primary key,
  delivery_id text not null unique,
  event_type text not null,
  repository_full_name text,
  actor_login text,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index github_events_created_at_idx on public.github_events(created_at desc);

create table public.bounties (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null,
  staging_url text,
  pr_url text,
  reward_points integer not null default 50 check (reward_points between 1 and 500),
  deadline timestamptz not null,
  status text not null default 'open' check (status in ('open','reviewing','closed')),
  created_at timestamptz not null default now()
);

create table public.bounty_submissions (
  id uuid primary key default gen_random_uuid(),
  bounty_id uuid not null references public.bounties(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  feedback text not null,
  evidence_url text,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  unique(bounty_id, reviewer_id)
);

create table public.reputation_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  points integer not null,
  reason text not null,
  reference_id uuid,
  created_at timestamptz not null default now()
);

-- Enable RLS on every user-facing table.
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.votes enable row level security;
alter table public.github_events enable row level security;
alter table public.bounties enable row level security;
alter table public.bounty_submissions enable row level security;
alter table public.reputation_ledger enable row level security;

create policy "Profiles are publicly readable" on public.profiles for select using (true);
create policy "Users create their own profile" on public.profiles for insert with check (auth.uid() = id);
create policy "Users update their own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

create policy "Published projects are public" on public.projects for select using (status = 'published' or owner_id = auth.uid());
create policy "Users create projects" on public.projects for insert with check (owner_id = auth.uid());
create policy "Owners update projects" on public.projects for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "Owners delete projects" on public.projects for delete using (owner_id = auth.uid());

create policy "Votes are publicly readable" on public.votes for select using (true);
create policy "Authenticated users vote as themselves" on public.votes for insert with check (user_id = auth.uid());
create policy "Users remove their own votes" on public.votes for delete using (user_id = auth.uid());

create policy "GitHub events are not publicly readable" on public.github_events for select using (false);
create policy "Public can read open bounties" on public.bounties for select using (status = 'open' or creator_id = auth.uid());
create policy "Users create bounties for own projects" on public.bounties for insert with check (
  creator_id = auth.uid() and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid())
);
create policy "Bounty creators update own bounties" on public.bounties for update using (creator_id = auth.uid()) with check (creator_id = auth.uid());

create policy "Reviewers read own submissions; bounty creators read submissions" on public.bounty_submissions
for select using (reviewer_id = auth.uid() or exists (select 1 from public.bounties b where b.id = bounty_id and b.creator_id = auth.uid()));
create policy "Users submit own reviews" on public.bounty_submissions for insert with check (reviewer_id = auth.uid());

create policy "Reputation ledger is publicly readable" on public.reputation_ledger for select using (true);

-- Profile creation from Supabase Auth metadata. Username is normalized from GitHub login.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare candidate text;
begin
  candidate := lower(coalesce(new.raw_user_meta_data->>'user_name', new.raw_user_meta_data->>'preferred_username', split_part(new.email, '@', 1)));
  candidate := regexp_replace(candidate, '[^a-z0-9_-]', '', 'g');
  if candidate = '' then candidate := 'builder-' || substr(new.id::text, 1, 8); end if;
  insert into public.profiles (id, username, display_name, avatar_url, github_username)
  values (new.id, candidate || '-' || substr(new.id::text, 1, 5),
    coalesce(new.raw_user_meta_data->>'full_name', candidate),
    new.raw_user_meta_data->>'avatar_url',
    new.raw_user_meta_data->>'user_name')
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();
