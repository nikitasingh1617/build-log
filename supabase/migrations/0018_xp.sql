-- XP awards are recorded individually; profiles.rep_points is their cached total.
-- Safe to apply more than once.
begin;

create table if not exists public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('publish','upvote','merge','review')),
  source text not null,
  project_id uuid,
  points integer not null check (points > 0),
  created_at timestamptz not null default now(),
  unique (user_id, kind, source)
);
create index if not exists xp_events_user_created_idx
  on public.xp_events(user_id, created_at desc);

alter table public.xp_events enable row level security;
revoke all on public.xp_events from anon, authenticated;
grant select on public.xp_events to authenticated;
drop policy if exists "Read own XP" on public.xp_events;
drop policy if exists "Read public XP history" on public.xp_events;
create policy "Read public XP history" on public.xp_events
  for select to authenticated using (true);

create or replace function public.xp_total()
returns trigger language plpgsql security definer set search_path = public as $$
declare who uuid;
begin
  if tg_op = 'DELETE' then who := old.user_id; else who := new.user_id; end if;
  update public.profiles
    set rep_points = (select coalesce(sum(points), 0) from public.xp_events where user_id = who)
    where id = who;
  return null;
end $$;
drop trigger if exists xp_total on public.xp_events;
create trigger xp_total after insert or delete on public.xp_events
  for each row execute function public.xp_total();

-- A day is counted in Indian time. A null cap means unlimited.
create or replace function public.xp_award(
  p_user uuid, p_kind text, p_source text, p_project uuid,
  p_points integer, p_cap integer default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_cap is not null then
    -- Serialize awards sharing the same cap so concurrent webhook deliveries cannot exceed it.
    perform pg_advisory_xact_lock(
      hashtext(p_user::text),
      hashtext(p_kind || ':' || case when p_kind = 'publish' then 'all' else coalesce(p_project::text, '') end
        || ':' || (now() at time zone 'Asia/Kolkata')::date::text)
    );
  end if;
  if p_cap is not null and (
    select count(*) from public.xp_events
    where user_id = p_user and kind = p_kind
      and (p_kind = 'publish' or project_id = p_project)
      and (created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date
  ) >= p_cap then
    return;
  end if;
  insert into public.xp_events(user_id, kind, source, project_id, points)
    select p_user, p_kind, p_source, p_project, p_points
    from public.profiles where id = p_user
    on conflict (user_id, kind, source) do nothing;
end $$;
revoke all on function public.xp_award(uuid, text, text, uuid, integer, integer) from public, anon, authenticated;

create or replace function public.xp_project()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.xp_events where project_id = old.id and kind in ('publish','upvote');
  else
    perform public.xp_award(new.author_id, 'publish',
      coalesce(to_jsonb(new)->>'github_repo_id', lower(new.github_repo_url), new.id::text),
      new.id, 20, 3);
  end if;
  return null;
end $$;
drop trigger if exists xp_project on public.projects;
create trigger xp_project after insert or delete on public.projects
  for each row execute function public.xp_project();

create or replace function public.xp_upvote()
returns trigger language plpgsql security definer set search_path = public as $$
declare project_owner uuid;
begin
  if tg_op = 'DELETE' then
    delete from public.xp_events
      where kind = 'upvote' and source = old.project_id::text || ':' || old.user_id::text;
  else
    select author_id into project_owner from public.projects where id = new.project_id;
    if project_owner is not null and project_owner <> new.user_id then
      perform public.xp_award(project_owner, 'upvote',
        new.project_id::text || ':' || new.user_id::text, new.project_id, 5);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists xp_upvote on public.project_upvotes;
create trigger xp_upvote after insert or delete on public.project_upvotes
  for each row execute function public.xp_upvote();

create or replace function public.xp_merge()
returns trigger language plpgsql security definer set search_path = public as $$
declare project_owner uuid; award_source text;
begin
  if new.status <> 'merged' or old.status = 'merged' then return null; end if;
  select author_id into project_owner from public.projects where id = new.project_id;
  if project_owner is null or project_owner = new.author_id then return null; end if;
  award_source := new.project_id::text || ':' || new.pr_number::text;
  perform public.xp_award(new.author_id, 'merge', award_source, new.project_id, 50, 3);
  perform public.xp_award(project_owner, 'review', award_source, new.project_id, 10, 3);
  return null;
end $$;
drop trigger if exists xp_merge on public.change_requests;
create trigger xp_merge after update of status on public.change_requests
  for each row execute function public.xp_merge();

-- Backfill existing activity, enforcing the same daily caps.
with done as (
  select p.author_id as user_id, 'publish'::text as kind,
    coalesce(to_jsonb(p)->>'github_repo_id', lower(p.github_repo_url), p.id::text) as source,
    p.id as project_id, 20 as points, coalesce(p.created_at, now()) as at,
    3 as cap, ''::text as grp
  from public.projects p
  union all
  select p.author_id, 'upvote', p.id::text || ':' || v.user_id::text,
    p.id, 5, coalesce((to_jsonb(v)->>'created_at')::timestamptz, now()), null, p.id::text
  from public.project_upvotes v
  join public.projects p on p.id = v.project_id
  where v.user_id <> p.author_id
  union all
  select case k.kind when 'merge' then c.author_id else p.author_id end,
    k.kind, p.id::text || ':' || c.pr_number::text, p.id, k.points,
    min(c.created_at), 3, p.id::text
  from public.change_requests c
  join public.projects p on p.id = c.project_id
  cross join (values ('merge'::text, 50), ('review'::text, 10)) as k(kind, points)
  where c.status = 'merged' and c.author_id <> p.author_id
  group by 1,2,3,4,5,p.id
), ranked as (
  select *, row_number() over (
    partition by user_id, kind, grp, (at at time zone 'Asia/Kolkata')::date
    order by at
  ) as daily_number
  from done
)
insert into public.xp_events(user_id, kind, source, project_id, points, created_at)
select user_id, kind, source, project_id, points, at
from ranked
where (cap is null or daily_number <= cap)
  and user_id in (select id from public.profiles)
on conflict (user_id, kind, source) do nothing;

update public.profiles p
set rep_points = (select coalesce(sum(e.points), 0) from public.xp_events e where e.user_id = p.id);

-- Avoid signup failures when a GitHub login is already held by an older profile.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare student_username text;
begin
  student_username := coalesce(
    new.raw_user_meta_data ->> 'user_name',
    new.raw_user_meta_data ->> 'preferred_username',
    'student_' || left(new.id::text, 8)
  );
  if exists (
    select 1 from public.profiles
    where lower(username) = lower(student_username) and id <> new.id
  ) then
    -- Give the new account a collision-proof temporary handle. syncHandle()
    -- will replace it with the current GitHub login after authentication.
    student_username := 'student_' || replace(new.id::text, '-', '');
  end if;
  insert into public.profiles(id, username, full_name, avatar_url, rep_points)
  values (
    new.id, student_username,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', student_username),
    new.raw_user_meta_data ->> 'avatar_url', 0
  ) on conflict (id) do nothing;
  return new;
end $$;

commit;
