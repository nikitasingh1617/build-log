-- Remove access, leave, ask again, and replaced submissions. Safe to run more than once.
begin;

alter table public.collab_requests drop constraint if exists collab_requests_status_check;
alter table public.collab_requests add constraint collab_requests_status_check
  check (status in ('pending','approved','declined','revoked','left'));
alter table public.change_requests drop constraint if exists change_requests_status_check;
alter table public.change_requests add constraint change_requests_status_check
  check (status in ('open','merged','declined','superseded'));

-- Notify the right person for each change.
create or replace function public.phoenix_activity_collab_request()
returns trigger language plpgsql security definer set search_path = public as $$
declare project_title text; project_owner uuid;
begin
  select p.title, p.author_id into project_title, project_owner from public.projects p where p.id = new.project_id;
  if not found then return new; end if;

  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then return new; end if;
  end if;

  if new.status = 'pending' then
    perform public.phoenix_record_activity(new.project_id, new.requester_id, 'collab_requested',
      'requested to collaborate on ' || project_title,
      'New collaboration request', coalesce(new.message, 'Someone wants to contribute to your project.'),
      '/project/' || new.project_id::text, project_owner, jsonb_build_object('request_id', new.id));
  elsif new.status = 'left' then
    perform public.phoenix_record_activity(new.project_id, new.requester_id, 'collab_left',
      'stopped collaborating on ' || project_title,
      'A collaborator left', 'Someone left ' || project_title || '.',
      '/project/' || new.project_id::text, project_owner, jsonb_build_object('request_id', new.id));
  else
    perform public.phoenix_record_activity(new.project_id, project_owner, 'collab_' || new.status,
      'marked a collaboration request ' || new.status || ' for ' || project_title,
      case when new.status = 'revoked' then 'Collaborator access removed' else 'Collaboration request ' || new.status end,
      case when new.status = 'revoked' then 'Your access to ' || project_title || ' was removed.'
           else 'Your request to join ' || project_title || ' was ' || new.status || '.' end,
      '/project/' || new.project_id::text, new.requester_id,
      jsonb_build_object('request_id', new.id, 'status', new.status));
  end if;
  return new;
end $$;
revoke all on function public.phoenix_activity_collab_request() from public, anon, authenticated;

commit;
