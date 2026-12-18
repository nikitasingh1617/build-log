-- Phoenix Activity Center + recipient-only notifications.
-- Additive migration: does not alter or delete existing chat data.

create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  title text not null,
  body text not null default '',
  href text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  dismissed_at timestamptz
);

create index if not exists activity_events_created_idx on public.activity_events(created_at desc);
create index if not exists activity_events_project_created_idx on public.activity_events(project_id, created_at desc);
create index if not exists notifications_recipient_created_idx on public.notifications(recipient_id, created_at desc) where dismissed_at is null;

alter table public.activity_events enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "Visible project activity" on public.activity_events;
create policy "Visible project activity" on public.activity_events
for select to authenticated using (
  actor_id = (select auth.uid())
  or exists (
    select 1 from public.projects p
    where p.id = activity_events.project_id
      and (p.author_id = (select auth.uid()) or p.sharing_mode = 'showcase')
  )
);

-- Clients cannot manufacture activity records. Trusted database triggers insert them.
drop policy if exists "Recipients read own notifications" on public.notifications;
create policy "Recipients read own notifications" on public.notifications
for select to authenticated using (recipient_id = (select auth.uid()));
drop policy if exists "Recipients update own notifications" on public.notifications;
create policy "Recipients update own notifications" on public.notifications
for update to authenticated using (recipient_id = (select auth.uid()))
with check (recipient_id = (select auth.uid()));

create or replace function public.phoenix_record_activity(
  p_project_id uuid, p_actor_id uuid, p_event_type text, p_summary text,
  p_title text default null, p_body text default '', p_href text default null,
  p_notify_user uuid default null, p_metadata jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.activity_events(project_id, actor_id, event_type, summary, metadata)
  values (p_project_id, p_actor_id, p_event_type, p_summary, coalesce(p_metadata, '{}'::jsonb));

  if p_notify_user is not null and p_notify_user is distinct from p_actor_id then
    insert into public.notifications(recipient_id, project_id, actor_id, event_type, title, body, href)
    values (p_notify_user, p_project_id, p_actor_id, p_event_type,
      coalesce(p_title, p_summary), coalesce(p_body, ''), p_href);
  end if;
end;
$$;

create or replace function public.phoenix_activity_project_created()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  perform public.phoenix_record_activity(new.id, new.author_id, 'project_created',
    'published a project', 'Project published', new.title, '/project/' || new.id::text, null,
    jsonb_build_object('project_title', new.title));
  return new;
end;
$$;

drop trigger if exists phoenix_project_created_activity on public.projects;
create trigger phoenix_project_created_activity after insert on public.projects
for each row execute function public.phoenix_activity_project_created();

create or replace function public.phoenix_activity_collab_request()
returns trigger language plpgsql security definer set search_path = public
as $$
declare project_title text; project_owner uuid;
begin
  select p.title, p.author_id into project_title, project_owner
  from public.projects p where p.id = new.project_id;
  if not found then return new; end if;

  if tg_op = 'INSERT' then
    perform public.phoenix_record_activity(new.project_id, new.requester_id, 'collab_requested',
      'requested to collaborate on ' || project_title,
      'New collaboration request', coalesce(new.message, 'Someone wants to contribute to your project.'),
      '/project/' || new.project_id::text, project_owner,
      jsonb_build_object('request_id', new.id));
  elsif new.status is distinct from old.status then
    perform public.phoenix_record_activity(new.project_id, project_owner, 'collab_' || new.status,
      'marked a collaboration request ' || new.status || ' for ' || project_title,
      'Collaboration request ' || new.status,
      'Your request to join ' || project_title || ' was ' || new.status || '.',
      '/project/' || new.project_id::text, new.requester_id,
      jsonb_build_object('request_id', new.id, 'status', new.status));
  end if;
  return new;
end;
$$;

drop trigger if exists phoenix_collab_request_activity_insert on public.collab_requests;
create trigger phoenix_collab_request_activity_insert after insert on public.collab_requests
for each row execute function public.phoenix_activity_collab_request();
drop trigger if exists phoenix_collab_request_activity_update on public.collab_requests;
create trigger phoenix_collab_request_activity_update after update of status on public.collab_requests
for each row execute function public.phoenix_activity_collab_request();

create or replace function public.phoenix_activity_change_request()
returns trigger language plpgsql security definer set search_path = public
as $$
declare project_title text; project_owner uuid;
begin
  select p.title, p.author_id into project_title, project_owner
  from public.projects p where p.id = new.project_id;
  if not found then return new; end if;

  if tg_op = 'INSERT' then
    perform public.phoenix_record_activity(new.project_id, new.author_id, 'contribution_submitted',
      'submitted ' || new.title || ' for review on ' || project_title,
      'New contribution submitted', new.title,
      '/project/' || new.project_id::text || '/reviews', project_owner,
      jsonb_build_object('change_request_id', new.id, 'pr_number', new.pr_number, 'pr_url', new.pr_url));
  elsif new.status is distinct from old.status then
    perform public.phoenix_record_activity(new.project_id, project_owner, 'contribution_' || new.status,
      'marked ' || new.title || ' as ' || new.status,
      'Contribution ' || new.status, new.title,
      '/project/' || new.project_id::text, new.author_id,
      jsonb_build_object('change_request_id', new.id, 'pr_number', new.pr_number));
  end if;
  return new;
end;
$$;

drop trigger if exists phoenix_change_request_activity_insert on public.change_requests;
create trigger phoenix_change_request_activity_insert after insert on public.change_requests
for each row execute function public.phoenix_activity_change_request();
drop trigger if exists phoenix_change_request_activity_update on public.change_requests;
create trigger phoenix_change_request_activity_update after update of status on public.change_requests
for each row execute function public.phoenix_activity_change_request();

-- Realtime is optional for correctness; add tables only if the publication exists and they are absent.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='activity_events') then
      alter publication supabase_realtime add table public.activity_events;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then
      alter publication supabase_realtime add table public.notifications;
    end if;
  end if;
end $$;

-- Prevent direct RPC invocation of the SECURITY DEFINER trigger helpers.
revoke all on function public.phoenix_record_activity(uuid, uuid, text, text, text, text, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.phoenix_activity_project_created() from public, anon, authenticated;
revoke all on function public.phoenix_activity_collab_request() from public, anon, authenticated;
revoke all on function public.phoenix_activity_change_request() from public, anon, authenticated;
