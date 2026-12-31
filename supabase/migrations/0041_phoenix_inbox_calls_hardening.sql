-- Phoenix Inbox and calling hardening.
-- Additive: preserves existing conversations, messages, call history and preferences.
begin;

-- Conversation membership changes must reach newly invited group members in realtime.
-- This fixes the case where the creator sees a new group but invitees only see it after refresh.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                     and schemaname = 'public' and tablename = 'conversation_members') then
    alter publication supabase_realtime add table public.conversation_members;
  end if;
end $$;
alter table public.conversation_members replica identity full;

-- Durable call state supports validated resume and explicit participant lifecycle.
alter table public.phoenix_calls
  add column if not exists mode text not null default 'voice',
  add column if not exists answered_at timestamptz;
alter table public.phoenix_calls drop constraint if exists phoenix_calls_mode_check;
alter table public.phoenix_calls add constraint phoenix_calls_mode_check check (mode in ('voice','video'));

alter table public.phoenix_call_members
  add column if not exists left_at timestamptz,
  add column if not exists last_seen_at timestamptz,
  add column if not exists declined_at timestamptz;

alter table public.phoenix_call_invites drop constraint if exists phoenix_call_invites_event_type_check;
alter table public.phoenix_call_invites add constraint phoenix_call_invites_event_type_check
  check (event_type in ('call-invite','call-cancel','call-decline','call-busy','call-accepted','call-ended'));

alter table public.messages add column if not exists call_id uuid references public.phoenix_calls(id) on delete set null;
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at desc);

-- Keep group creation atomic and reject invalid/blocked invitees. The SECURITY DEFINER
-- function executes the membership inserts under the trusted function owner while
-- still deriving the creator from auth.uid().
create or replace function public.create_group(p_name text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  c uuid;
  caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Sign in first'; end if;
  if char_length(trim(coalesce(p_name,''))) not between 1 and 60 then
    raise exception 'Group name must be 1-60 characters';
  end if;
  if exists (
    select 1 from public.profiles p
    where p.id = any(coalesce(p_members, '{}'::uuid[]))
      and (exists(select 1 from public.blocks b where b.blocker_id = caller and b.blocked_id = p.id)
        or exists(select 1 from public.blocks b where b.blocker_id = p.id and b.blocked_id = caller))
  ) then raise exception 'Remove blocked members before creating this group'; end if;

  insert into public.conversations(type, created_by, name)
  values ('group', caller, trim(p_name)) returning id into c;

  insert into public.conversation_members(conversation_id, user_id)
  select c, p.id from public.profiles p
  where p.id = caller or p.id = any(coalesce(p_members, '{}'::uuid[]))
  on conflict do nothing;

  if (select count(*) from public.conversation_members where conversation_id = c) < 2 then
    raise exception 'Choose at least one other member';
  end if;
  return c;
end $$;
revoke all on function public.create_group(text, uuid[]) from public, anon;
grant execute on function public.create_group(text, uuid[]) to authenticated;


-- Keep mode and participant presence in durable room state; clients cannot alter
-- another user's membership or revive an ended/expired room.
create or replace function public.set_phoenix_call_mode(p_call_id uuid, p_mode text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_mode not in ('voice','video') then raise exception 'Invalid call mode'; end if;
  update public.phoenix_calls set mode = p_mode
  where id = p_call_id and created_by = auth.uid() and ended_at is null and expires_at > now();
  if not found then raise exception 'Call is no longer active or you are not its creator'; end if;
end $$;
revoke all on function public.set_phoenix_call_mode(uuid,text) from public, anon;
grant execute on function public.set_phoenix_call_mode(uuid,text) to authenticated;

create or replace function public.mark_phoenix_call_joined(p_call_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_phoenix_call_member(p_call_id, auth.uid()) then raise exception 'Not an active call member'; end if;
  update public.phoenix_call_members set joined_at = coalesce(joined_at, now()), last_seen_at = now(), left_at = null
  where call_id = p_call_id and user_id = auth.uid();
  update public.phoenix_calls set answered_at = coalesce(answered_at, now()) where id = p_call_id;
end $$;
revoke all on function public.mark_phoenix_call_joined(uuid) from public, anon;
grant execute on function public.mark_phoenix_call_joined(uuid) to authenticated;

create or replace function public.mark_phoenix_call_left(p_call_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.phoenix_call_members set left_at = now(), last_seen_at = now()
  where call_id = p_call_id and user_id = auth.uid();
end $$;
revoke all on function public.mark_phoenix_call_left(uuid) from public, anon;
grant execute on function public.mark_phoenix_call_left(uuid) to authenticated;


-- Restore desktop-only incoming-call delivery without reviving the old duplicate
-- in-app notification path. The live call provider owns in-app ringing; this row
-- exists only when the recipient has explicitly enabled desktop call alerts.
create or replace function public.phoenix_enqueue_incoming_call_desktop()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  caller_name text;
  allowed boolean := false;
begin
  if new.event_type <> 'call-invite' then return new; end if;

  if exists (select 1 from public.phoenix_muted_callers m
             where m.user_id = new.recipient_user_id and m.muted_user_id = new.sender_id) then
    return new;
  end if;

  select coalesce(p.desktop_enabled, false) and coalesce(p.call_desktop_enabled, true)
    and coalesce(p.enabled_categories->>'calls', 'true') <> 'false'
    into allowed
  from public.notification_preferences p
  where p.user_id = new.recipient_user_id;
  if not coalesce(allowed, false) then return new; end if;

  if exists (select 1 from public.notifications n
             where n.recipient_id = new.recipient_user_id
               and n.event_type = 'call_incoming'
               and n.href = '/messages?incomingCall=' || new.call_id::text) then
    return new;
  end if;

  select coalesce(p.display_name, p.username, 'A Phoenix member') into caller_name
  from public.profiles p where p.id = new.sender_id;

  insert into public.notifications(recipient_id, actor_id, event_type, title, body, href)
  values (new.recipient_user_id, new.sender_id, 'call_incoming',
          coalesce(caller_name, 'Someone') || ' is calling',
          'Incoming Phoenix call', '/messages?incomingCall=' || new.call_id::text);
  return new;
end $$;
revoke all on function public.phoenix_enqueue_incoming_call_desktop() from public, anon, authenticated;
drop trigger if exists phoenix_incoming_call_desktop_notification on public.phoenix_call_invites;
create trigger phoenix_incoming_call_desktop_notification
  after insert on public.phoenix_call_invites
  for each row execute function public.phoenix_enqueue_incoming_call_desktop();

commit;
