-- Separate incoming-call desktop and in-app controls; preserve general notification switches.
alter table public.notification_preferences
  add column if not exists call_desktop_enabled boolean not null default true,
  add column if not exists call_in_app_enabled boolean not null default true;

create or replace function public.phoenix_notify_incoming_call()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_name text;
begin
  if new.event_type <> 'call-invite' then
    return new;
  end if;

  select coalesce(nullif(p.full_name, ''), p.username, 'A Phoenix member')
    into caller_name
  from public.profiles p
  where p.id = new.sender_id;

  insert into public.notifications(recipient_id, actor_id, event_type, title, body, href)
  values (
    new.recipient_user_id,
    new.sender_id,
    'call_incoming',
    coalesce(caller_name, 'Someone') || ' is calling',
    'Incoming Phoenix call',
    '/messages?incomingCall=' || new.call_id::text
  );

  return new;
end;
$$;

drop trigger if exists phoenix_incoming_call_notification on public.phoenix_call_invites;
create trigger phoenix_incoming_call_notification
after insert on public.phoenix_call_invites
for each row execute function public.phoenix_notify_incoming_call();
