-- Follow any project, open-source activity visible, launches in the Community feed. Safe to run more than once.
begin;
drop policy if exists "Users follow projects as themselves" on public.project_follows;
create policy "Users follow projects as themselves" on public.project_follows for insert to authenticated
with check (user_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_follows.project_id));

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

drop policy if exists "Visible project activity" on public.activity_events;
create policy "Visible project activity" on public.activity_events for select to authenticated using (
  actor_id = (select auth.uid()) or exists (select 1 from public.projects p where p.id = activity_events.project_id
    and (p.author_id = (select auth.uid()) or p.sharing_mode in ('showcase','open_source'))));

create or replace function public.phoenix_launch_post() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.posts(author_id, project_id, kind, body)
  values (new.author_id, new.id, 'shipped', left('Launched ' || new.title || coalesce('. ' || nullif(btrim(new.tagline),''), ''), 1000));
  return new;
exception when others then
  return new; -- a feed problem must never block publishing a project
end $$;
revoke all on function public.phoenix_launch_post() from public, anon, authenticated;
drop trigger if exists phoenix_launch_post on public.projects;
create trigger phoenix_launch_post after insert on public.projects for each row execute function public.phoenix_launch_post();
commit;
