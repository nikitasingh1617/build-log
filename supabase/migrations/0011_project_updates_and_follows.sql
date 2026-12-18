-- Phoenix network updates and project follows. Additive; preserves messages and existing activity.

create table if not exists public.project_follows (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index if not exists project_follows_user_created_idx
  on public.project_follows(user_id, created_at desc);

alter table public.project_follows enable row level security;

drop policy if exists "Users read own project follows" on public.project_follows;
create policy "Users read own project follows" on public.project_follows
for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Users follow projects as themselves" on public.project_follows;
create policy "Users follow projects as themselves" on public.project_follows
for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.projects p
    where p.id = project_follows.project_id
      and p.sharing_mode = 'showcase'
  )
);

drop policy if exists "Users unfollow own projects" on public.project_follows;
create policy "Users unfollow own projects" on public.project_follows
for delete to authenticated using (user_id = (select auth.uid()));

-- Capture meaningful edits, not counters or incidental metadata changes.
create or replace function public.phoenix_project_updated_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  changed_fields text[] := array[]::text[];
  follower record;
  event_summary text;
begin
  if old.title is distinct from new.title then changed_fields := array_append(changed_fields, 'title'); end if;
  if old.tagline is distinct from new.tagline then changed_fields := array_append(changed_fields, 'tagline'); end if;
  if old.description is distinct from new.description then changed_fields := array_append(changed_fields, 'description'); end if;
  if old.github_repo_url is distinct from new.github_repo_url then changed_fields := array_append(changed_fields, 'repository'); end if;
  if old.live_demo_url is distinct from new.live_demo_url then changed_fields := array_append(changed_fields, 'live demo'); end if;
  if old.thumbnail_url is distinct from new.thumbnail_url then changed_fields := array_append(changed_fields, 'cover image'); end if;
  if old.tags is distinct from new.tags then changed_fields := array_append(changed_fields, 'technology tags'); end if;
  if old.collab_status is distinct from new.collab_status then changed_fields := array_append(changed_fields, 'collaboration status'); end if;
  if old.sharing_mode is distinct from new.sharing_mode then changed_fields := array_append(changed_fields, 'sharing mode'); end if;
  if old.video_url is distinct from new.video_url then changed_fields := array_append(changed_fields, 'video'); end if;
  if old.readme_url is distinct from new.readme_url then changed_fields := array_append(changed_fields, 'README'); end if;

  if cardinality(changed_fields) = 0 then return new; end if;

  event_summary := 'updated ' || array_to_string(changed_fields, ', ') || ' on ' || new.title;

  -- Activity events remain subject to the existing project visibility policy.
  insert into public.activity_events(project_id, actor_id, event_type, summary, metadata)
  values (
    new.id,
    auth.uid(),
    'project_updated',
    event_summary,
    jsonb_build_object('project_title', new.title, 'changed_fields', to_jsonb(changed_fields))
  );

  -- Followers receive private notifications; public feed visibility is handled separately.
  for follower in
    select pf.user_id from public.project_follows pf
    where pf.project_id = new.id and pf.user_id is distinct from auth.uid()
  loop
    insert into public.notifications(recipient_id, project_id, actor_id, event_type, title, body, href)
    values (
      follower.user_id,
      new.id,
      auth.uid(),
      'project_updated',
      'A project you follow was updated',
      event_summary,
      '/project/' || new.id::text
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists phoenix_project_updated_activity on public.projects;
create trigger phoenix_project_updated_activity
after update of title, tagline, description, github_repo_url, live_demo_url,
  thumbnail_url, tags, collab_status, sharing_mode, video_url, readme_url
on public.projects
for each row execute function public.phoenix_project_updated_activity();

revoke all on function public.phoenix_project_updated_activity() from public, anon, authenticated;

-- Add activity_events to realtime only when the publication exists and it is not already present.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'project_follows'
     ) then
    alter publication supabase_realtime add table public.project_follows;
  end if;
end $$;
