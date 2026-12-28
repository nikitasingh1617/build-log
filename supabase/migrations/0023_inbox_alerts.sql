-- Follow any project, quieter update alerts, launches in the Community feed. Safe to run more than once.
begin;
drop policy if exists "Users follow projects as themselves" on public.project_follows;
create policy "Users follow projects as themselves" on public.project_follows for insert to authenticated
with check (user_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_follows.project_id));

create or replace function public.phoenix_project_updated_activity() returns trigger language plpgsql security definer set search_path = public as $$
declare what text;
begin
  what := case
    when new.live_demo_url is distinct from old.live_demo_url and coalesce(new.live_demo_url,'') <> '' then 'has a new live demo'
    when new.video_url is distinct from old.video_url and coalesce(new.video_url,'') <> '' then 'added a demo video'
    when new.collab_status is distinct from old.collab_status and new.collab_status = 'open' then 'is open to collaborators'
  end;
  if what is not null then
    insert into public.notifications(recipient_id, project_id, actor_id, event_type, title, body, href)
    select user_id, new.id, auth.uid(), 'project_updated', new.title || ' ' || what, '', '/project/' || new.id
    from public.project_follows where project_id = new.id and user_id is distinct from auth.uid();
  end if;
  return new;
end $$;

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
