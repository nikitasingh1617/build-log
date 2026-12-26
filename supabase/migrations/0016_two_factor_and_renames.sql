-- First-sign-up 2FA enforcement and GitHub rename support. Safe to run more than once.
begin;

-- One row per person who has passed the 2FA check. Server only.
do $$ begin
  if to_regclass('public.member_checks') is null then
    create table public.member_checks (
      user_id uuid primary key references auth.users(id) on delete cascade,
      verified_at timestamptz not null default now(),
      branch text unique);
    -- Accounts that already exist are not first-time users.
    insert into public.member_checks (user_id) select id from auth.users;
  end if;
end $$;
alter table public.member_checks enable row level security;
revoke all on public.member_checks from anon, authenticated;
grant select, insert, update, delete on public.member_checks to service_role;

-- A trigger (not a policy) so it also covers functions such as create_group.
create or replace function public.require_two_factor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not exists (select 1 from member_checks where user_id = auth.uid()) then
    raise exception 'Sign in through Phoenix with GitHub two-factor authentication enabled first';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['profiles','projects','project_upvotes','project_follows','conversations',
                           'conversation_members','messages','blocks','collab_requests'] loop
    execute format('drop trigger if exists require_two_factor on public.%I', t);
    execute format('create trigger require_two_factor before insert or update or delete on public.%I
                    for each row execute function public.require_two_factor()', t);
  end loop;
end $$;
drop policy if exists hard_images_two_factor on storage.objects;
create or replace function public.has_two_factor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from member_checks where user_id = auth.uid()) $$;
create policy hard_images_two_factor on storage.objects as restrictive for insert
  with check (bucket_id <> 'project-images' or public.has_two_factor());

-- Old handles, so old profile links keep working.
create table if not exists public.previous_handles (
  handle text primary key,
  user_id uuid not null references auth.users(id) on delete cascade);
alter table public.previous_handles enable row level security;
revoke all on public.previous_handles from anon, authenticated;
grant select, insert, update, delete on public.previous_handles to service_role;

-- GitHub's numeric ID never changes, unlike the username.
create or replace function public.github_id_of(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(identity_data->>'provider_id', identity_data->>'sub')
  from auth.identities where user_id = p_user and provider = 'github' limit 1 $$;
create or replace function public.user_for_github(p_github_id text, p_handle text) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select user_id from auth.identities where provider = 'github'
       and coalesce(identity_data->>'provider_id', identity_data->>'sub') = p_github_id limit 1),
    (select user_id from previous_handles where handle = lower(p_handle))) $$;
revoke all on function public.github_id_of(uuid) from public, anon, authenticated;
revoke all on function public.user_for_github(text, text) from public, anon, authenticated;
grant execute on function public.github_id_of(uuid), public.user_for_github(text, text) to service_role;

commit;
