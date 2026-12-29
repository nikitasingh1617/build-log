-- Phoenix call alert preferences, muted callers and background push notices.
begin;

create table if not exists public.phoenix_muted_callers (
  user_id uuid not null references auth.users(id) on delete cascade,
  muted_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, muted_user_id),
  check (user_id <> muted_user_id)
);
alter table public.phoenix_muted_callers enable row level security;
revoke all on public.phoenix_muted_callers from anon, authenticated;
grant select, insert, delete on public.phoenix_muted_callers to authenticated;
drop policy if exists phoenix_muted_callers_self on public.phoenix_muted_callers;
create policy phoenix_muted_callers_self on public.phoenix_muted_callers
for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.phoenix_notify_incoming_call()
returns trigger language plpgsql security definer set search_path=public
as $$
declare
  caller_name text;
  call_mode text;
  call_conversation uuid;
begin
  if new.event_type <> 'call-invite' then return new; end if;
  if exists (select 1 from public.phoenix_muted_callers m where m.user_id=new.recipient_user_id and m.muted_user_id=new.sender_id) then
    return new;
  end if;
  if exists (
    select 1 from public.notification_preferences p
    where p.user_id=new.recipient_user_id and p.enabled_categories->>'calls' = 'false'
  ) then return new; end if;

  select coalesce(nullif(full_name,''),username,'Someone') into caller_name
  from public.profiles where id=new.sender_id;
  call_mode := coalesce(new.payload->>'mode','voice');
  select conversation_id into call_conversation from public.phoenix_calls where id=new.call_id;

  insert into public.notifications(recipient_id,actor_id,event_type,title,body,href)
  values (
    new.recipient_user_id,new.sender_id,'incoming_call',
    coalesce(caller_name,'Someone') || ' is calling',
    case when call_mode='video' then 'Incoming video call' else 'Incoming voice call' end,
    '/messages?incomingCall=' || new.call_id::text
  );
  return new;
exception when others then
  raise warning 'phoenix_notify_incoming_call failed: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.phoenix_notify_incoming_call() from public,anon,authenticated;
drop trigger if exists phoenix_incoming_call_notification on public.phoenix_call_invites;
create trigger phoenix_incoming_call_notification after insert on public.phoenix_call_invites
for each row execute function public.phoenix_notify_incoming_call();

commit;
