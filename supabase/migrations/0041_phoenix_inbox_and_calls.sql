-- Phoenix Inbox + Calls. Additive and safe to run more than once.
-- Run after 0040. Existing conversations, messages and call history are kept.
begin;

-- ───────────────────────── Call room state ─────────────────────────
alter table public.phoenix_calls add column if not exists mode text not null default 'voice';
alter table public.phoenix_calls add column if not exists answered_at timestamptz;
alter table public.phoenix_calls drop constraint if exists phoenix_calls_mode_check;
alter table public.phoenix_calls add constraint phoenix_calls_mode_check check (mode in ('voice','video'));

alter table public.phoenix_call_members add column if not exists left_at timestamptz;
alter table public.phoenix_call_members add column if not exists last_seen_at timestamptz;
alter table public.phoenix_call_members add column if not exists declined_at timestamptz;

alter table public.phoenix_call_invites drop constraint if exists phoenix_call_invites_event_type_check;
alter table public.phoenix_call_invites add constraint phoenix_call_invites_event_type_check
  check (event_type in ('call-invite','call-cancel','call-decline','call-busy','call-accepted','call-ended'));

-- Calls created before this migration have no room state, so close them.
update public.phoenix_calls set ended_at = now()
  where ended_at is null and not exists (
    select 1 from public.phoenix_call_members m where m.call_id = phoenix_calls.id and m.last_seen_at is not null);

-- Call log rows in the chat timeline. Only the database may set call_id.
alter table public.messages add column if not exists call_id uuid references public.phoenix_calls(id) on delete set null;

create or replace function public.guard_message_call_id() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') then
    if tg_op = 'INSERT' then new.call_id := null; else new.call_id := old.call_id; end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_message_call_id on public.messages;
create trigger guard_message_call_id before insert or update on public.messages
  for each row execute function public.guard_message_call_id();

-- Internal: close a call once, record the outcome and tell every member.
create or replace function public.phoenix_end_call(p_call_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c public.phoenix_calls%rowtype;
  result text;
  seconds integer := 0;
  label text;
  caller_name text;
  invited integer;
  declined integer;
begin
  select * into c from public.phoenix_calls where id = p_call_id for update;
  if not found or c.ended_at is not null then return; end if;

  select count(*), count(declined_at) into invited, declined
    from public.phoenix_call_members where call_id = p_call_id and user_id <> c.created_by;

  if c.answered_at is not null then
    result := 'completed';
    seconds := least(86400, greatest(0, extract(epoch from (now() - c.answered_at))::integer));
  elsif invited > 0 and declined >= invited then result := 'declined';
  elsif now() - c.created_at >= interval '40 seconds' then result := 'missed';
  else result := 'cancelled';
  end if;

  update public.phoenix_calls set ended_at = now() where id = p_call_id;
  update public.phoenix_call_members set left_at = coalesce(left_at, now()) where call_id = p_call_id;
  insert into public.phoenix_call_events(call_id, conversation_id, ended_by, outcome, duration_seconds)
    values (p_call_id, c.conversation_id, auth.uid(), result, seconds) on conflict (call_id) do nothing;

  label := (case when c.mode = 'video' then '📹 ' else '📞 ' end) || case result
    when 'completed' then 'Call ended · ' || lpad((seconds/60)::text,2,'0') || ':' || lpad((seconds%60)::text,2,'0')
    when 'missed' then 'Missed call'
    when 'declined' then 'Call declined'
    else 'Call cancelled' end;
  begin
    insert into public.messages(conversation_id, sender_id, content, call_id)
      values (c.conversation_id, c.created_by, label, p_call_id);
  exception when others then
    raise warning 'phoenix call log skipped: %', sqlerrm;
  end;

  insert into public.phoenix_call_invites(call_id, recipient_user_id, sender_id, event_type, payload)
    select p_call_id, m.user_id, coalesce(auth.uid(), c.created_by), 'call-ended',
           jsonb_build_object('callId', p_call_id, 'outcome', result)
    from public.phoenix_call_members m where m.call_id = p_call_id;

  -- One alert per call: answered/declined ones are cleared, unanswered ones become "missed".
  if result in ('missed','cancelled') then
    select coalesce(nullif(full_name,''), username, 'Someone') into caller_name from public.profiles where id = c.created_by;
    update public.notifications set event_type = 'call_missed',
        title = 'Missed call from ' || coalesce(caller_name, 'Someone'),
        body = case when c.mode = 'video' then 'Video call' else 'Voice call' end,
        href = '/messages?chat=' || c.conversation_id::text
      where href = '/messages?incomingCall=' || p_call_id::text and read_at is null;
  else
    update public.notifications set read_at = coalesce(read_at, now())
      where href = '/messages?incomingCall=' || p_call_id::text;
  end if;
end $$;
revoke all on function public.phoenix_end_call(uuid) from public, anon, authenticated;

-- Internal: close rooms nobody is connected to any more (tab closed, crash, lost network).
create or replace function public.phoenix_reap_calls(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    select c.id from public.phoenix_calls c
    join public.phoenix_call_members me on me.call_id = c.id and me.user_id = p_user
    where c.ended_at is null and (c.expires_at <= now() or not exists (
      select 1 from public.phoenix_call_members m
      where m.call_id = c.id and m.joined_at is not null and m.left_at is null
        and m.last_seen_at > now() - interval '120 seconds'))
  loop
    perform public.phoenix_end_call(r.id);
  end loop;
end $$;
revoke all on function public.phoenix_reap_calls(uuid) from public, anon, authenticated;

-- Validated room state for a member. Returns null to anybody else.
create or replace function public.get_phoenix_call(p_call_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.phoenix_calls%rowtype;
begin
  select * into c from public.phoenix_calls where id = p_call_id;
  if not found or not exists (select 1 from public.phoenix_call_members where call_id = p_call_id and user_id = auth.uid())
     or not public.can_access_conversation(c.conversation_id) then
    return null;
  end if;
  return jsonb_build_object(
    'call_id', c.id, 'conversation_id', c.conversation_id, 'mode', c.mode, 'created_by', c.created_by,
    'created_at', c.created_at, 'answered_at', c.answered_at,
    'active', c.ended_at is null and c.expires_at > now(),
    'now', now(),
    'members', (select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id, 'joined', m.joined_at is not null and m.left_at is null,
        'declined', m.declined_at is not null))
      from public.phoenix_call_members m where m.call_id = c.id));
end $$;

create or replace function public.join_phoenix_call(p_call_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.phoenix_calls%rowtype; me uuid := auth.uid();
begin
  select * into c from public.phoenix_calls where id = p_call_id for update;
  if not found or c.ended_at is not null or c.expires_at <= now() then raise exception 'This call has ended'; end if;
  if not public.can_access_conversation(c.conversation_id) then raise exception 'You no longer have access to this call'; end if;
  update public.phoenix_call_members
    set joined_at = coalesce(joined_at, now()), left_at = null, declined_at = null, last_seen_at = now()
    where call_id = p_call_id and user_id = me;
  if not found then raise exception 'You are not part of this call'; end if;
  update public.phoenix_calls set expires_at = now() + interval '2 hours',
    answered_at = case when me <> created_by then coalesce(answered_at, now()) else answered_at end
    where id = p_call_id;
  update public.notifications set read_at = coalesce(read_at, now())
    where recipient_id = me and href = '/messages?incomingCall=' || p_call_id::text;
  -- Stops the ringing on this person's other tabs and devices.
  insert into public.phoenix_call_invites(call_id, recipient_user_id, sender_id, event_type, payload)
    values (p_call_id, me, me, 'call-accepted', jsonb_build_object('callId', p_call_id));
  return public.get_phoenix_call(p_call_id);
end $$;

-- Starts a call, or returns the one already running in this conversation.
create or replace function public.start_phoenix_call(p_call_id uuid, p_conversation_id uuid, p_mode text default 'voice')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  existing uuid;
  kind text;
  group_name text;
  caller_name text;
  caller_avatar text;
begin
  if me is null then raise exception 'Authentication required'; end if;
  if p_mode not in ('voice','video') then raise exception 'Invalid call type'; end if;
  select type::text, name into kind, group_name from public.conversations where id = p_conversation_id;
  if not exists (select 1 from public.conversation_members where conversation_id = p_conversation_id and user_id = me) then
    raise exception 'You are not a member of this conversation';
  end if;
  if kind = 'direct' and exists (
      select 1 from public.conversation_members cm where cm.conversation_id = p_conversation_id and cm.user_id <> me
        and (public.is_blocked(me, cm.user_id)
          or exists (select 1 from public.blocks b where (b.blocker_id = me and b.blocked_id = cm.user_id)
                                                     or (b.blocker_id = cm.user_id and b.blocked_id = me)))) then
    raise exception 'You cannot call this person';
  end if;
  if (select count(*) from public.conversation_members where conversation_id = p_conversation_id) < 2 then
    raise exception 'At least two conversation members are required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('phoenix-call:' || p_conversation_id::text, 0));
  perform public.phoenix_reap_calls(me);
  select id into existing from public.phoenix_calls
    where conversation_id = p_conversation_id and ended_at is null and expires_at > now()
    order by created_at desc limit 1;
  if existing is not null then
    insert into public.phoenix_call_members(call_id, user_id) values (existing, me) on conflict do nothing;
    return public.join_phoenix_call(existing) || jsonb_build_object('existing', true);
  end if;

  insert into public.phoenix_calls(id, conversation_id, created_by, mode, expires_at)
    values (p_call_id, p_conversation_id, me, p_mode, now() + interval '2 hours');
  insert into public.phoenix_call_members(call_id, user_id)
    select p_call_id, user_id from public.conversation_members where conversation_id = p_conversation_id
    on conflict do nothing;
  update public.phoenix_call_members set joined_at = now(), last_seen_at = now() where call_id = p_call_id and user_id = me;

  select coalesce(nullif(full_name,''), username, 'A Phoenix member'), avatar_url into caller_name, caller_avatar
    from public.profiles where id = me;
  insert into public.phoenix_call_invites(call_id, recipient_user_id, sender_id, event_type, payload)
    select p_call_id, m.user_id, me, 'call-invite', jsonb_build_object(
      'callId', p_call_id, 'conversationId', p_conversation_id, 'mode', p_mode,
      'title', case when kind = 'direct' then caller_name else coalesce(group_name, 'Group call') end,
      'group', kind <> 'direct', 'callerId', me, 'callerName', caller_name, 'callerAvatar', caller_avatar)
    from public.phoenix_call_members m where m.call_id = p_call_id and m.user_id <> me
      and not public.is_blocked(me, m.user_id);
  return public.get_phoenix_call(p_call_id) || jsonb_build_object('existing', false);
end $$;

-- Heartbeat. Returns false once the room has ended.
create or replace function public.ping_phoenix_call(p_call_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.phoenix_call_members set last_seen_at = now()
    where call_id = p_call_id and user_id = auth.uid() and left_at is null;
  update public.phoenix_calls set expires_at = now() + interval '2 hours'
    where id = p_call_id and ended_at is null and expires_at > now()
      and exists (select 1 from public.phoenix_call_members m where m.call_id = p_call_id and m.user_id = auth.uid());
  return found;
end $$;

create or replace function public.leave_phoenix_call(p_call_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.phoenix_calls%rowtype; kind text;
begin
  select * into c from public.phoenix_calls where id = p_call_id for update;
  if not found or c.ended_at is not null then return; end if;
  update public.phoenix_call_members set left_at = now() where call_id = p_call_id and user_id = auth.uid();
  if not found then return; end if;
  select type::text into kind from public.conversations where id = c.conversation_id;
  -- A 1:1 call ends for both. A group call ends when the room empties, or the caller gives up before anyone answers.
  if kind = 'direct' or (c.answered_at is null and auth.uid() = c.created_by) or not exists (
      select 1 from public.phoenix_call_members where call_id = p_call_id and joined_at is not null and left_at is null) then
    perform public.phoenix_end_call(p_call_id);
  end if;
end $$;

create or replace function public.decline_phoenix_call(p_call_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c public.phoenix_calls%rowtype; me uuid := auth.uid();
begin
  select * into c from public.phoenix_calls where id = p_call_id for update;
  if not found or c.ended_at is not null or me = c.created_by then return; end if;
  update public.phoenix_call_members set declined_at = now(), left_at = now()
    where call_id = p_call_id and user_id = me and joined_at is null;
  if not found then return; end if;
  insert into public.phoenix_call_invites(call_id, recipient_user_id, sender_id, event_type, payload)
    values (p_call_id, c.created_by, me, 'call-decline', jsonb_build_object('callId', p_call_id)),
           (p_call_id, me, me, 'call-decline', jsonb_build_object('callId', p_call_id));
  update public.notifications set read_at = coalesce(read_at, now())
    where recipient_id = me and href = '/messages?incomingCall=' || p_call_id::text;
  if c.answered_at is null and not exists (
      select 1 from public.phoenix_call_members where call_id = p_call_id and user_id <> c.created_by and declined_at is null) then
    perform public.phoenix_end_call(p_call_id);
  end if;
end $$;

-- Running calls in any of my conversations (drives "Join" banners and ringing after a reload).
create or replace function public.list_active_phoenix_calls()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  perform public.phoenix_reap_calls(auth.uid());
  return coalesce((select jsonb_agg(public.get_phoenix_call(c.id) order by c.created_at desc)
    from public.phoenix_calls c
    join public.phoenix_call_members m on m.call_id = c.id and m.user_id = auth.uid()
    where c.ended_at is null and c.expires_at > now() and public.can_access_conversation(c.conversation_id)), '[]'::jsonb);
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'get_phoenix_call(uuid)','join_phoenix_call(uuid)','start_phoenix_call(uuid,uuid,text)','ping_phoenix_call(uuid)',
    'leave_phoenix_call(uuid)','decline_phoenix_call(uuid)','list_active_phoenix_calls()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
-- Outcomes are now worked out by the database, so browsers may not write them.
revoke all on function public.finish_phoenix_call(uuid,text,integer) from public, anon, authenticated;

-- ───────────────────────── Incoming-call alert ─────────────────────────
create or replace function public.phoenix_notify_incoming_call()
returns trigger language plpgsql security definer set search_path = public as $$
declare caller_name text;
begin
  if new.event_type <> 'call-invite' then return new; end if;
  if exists (select 1 from public.phoenix_muted_callers m
             where m.user_id = new.recipient_user_id and m.muted_user_id = new.sender_id) then return new; end if;
  select coalesce(nullif(full_name,''), username, 'A Phoenix member') into caller_name
    from public.profiles where id = new.sender_id;
  insert into public.notifications(recipient_id, actor_id, event_type, title, body, href)
    values (new.recipient_user_id, new.sender_id, 'call_incoming', coalesce(caller_name,'Someone') || ' is calling',
      case when new.payload->>'mode' = 'video' then 'Incoming video call' else 'Incoming voice call' end,
      '/messages?incomingCall=' || new.call_id::text);
  return new;
exception when others then
  raise warning 'phoenix_notify_incoming_call failed: %', sqlerrm;
  return new;
end $$;
revoke all on function public.phoenix_notify_incoming_call() from public, anon, authenticated;

-- ───────────────────────── Message alerts ─────────────────────────
-- Same recipients as before; now skips call-log rows and muted chats, and describes shares and files.
create or replace function public.phoenix_notify_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare c record; sender text; heading text; preview text;
begin
  if new.call_id is not null then return new; end if;
  select type::text as kind, name, project_id into c from public.conversations where id = new.conversation_id;
  if not found then return new; end if;
  select coalesce(nullif(full_name, ''), username, 'Someone') into sender from public.profiles where id = new.sender_id;
  sender := coalesce(sender, 'Someone');
  heading := case
    when c.kind = 'group' then sender || ' in ' || coalesce(c.name, 'a group')
    when c.kind = 'project' then sender || ' in ' || coalesce((select title from public.projects where id = c.project_id), 'a project chat')
    else sender end;
  preview := case
    when new.content ~ '^/project/[A-Za-z0-9_-]+#update:[A-Za-z0-9-]+$' then 'Shared a project update'
    when new.content ~ '^/project/[A-Za-z0-9_-]+#task:[A-Za-z0-9-]+$' then 'Shared a task'
    when new.content ~ '^/project/[A-Za-z0-9_-]+$' then 'Shared a project'
    when btrim(new.content) = '' and coalesce(new.attachments->0->>'type','') like 'audio/%' then 'Sent a voice message'
    when btrim(new.content) = '' then 'Sent an attachment'
    else left(new.content, 140) end;

  insert into public.notifications (recipient_id, project_id, actor_id, event_type, title, body, href)
  select r.id, c.project_id, new.sender_id, 'message_received', heading, preview,
         '/messages?chat=' || new.conversation_id::text
  from (
    select user_id as id from public.conversation_members where conversation_id = new.conversation_id
    union select author_id from public.projects where c.kind = 'project' and id = c.project_id
    union select sender_id from public.messages where c.kind = 'project' and conversation_id = new.conversation_id
  ) r
  join auth.users u on u.id = r.id
  where r.id <> new.sender_id
    and not exists (select 1 from public.blocks b where b.blocker_id = r.id and b.blocked_id = new.sender_id)
    and not exists (select 1 from public.conversation_reads cr
                    where cr.user_id = r.id and cr.conversation_id = new.conversation_id and cr.muted);
  return new;
exception when others then
  raise warning 'phoenix_notify_message failed: %', sqlerrm;
  return new;
end $$;
revoke all on function public.phoenix_notify_message() from public, anon, authenticated;

-- ───────────────────────── Inbox reads ─────────────────────────
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at desc);

-- One row per chat in my inbox: latest visible message and unread count.
create or replace function public.phoenix_inbox()
returns table (conversation_id uuid, last_content text, last_sender uuid, last_at timestamptz,
               last_attachment_type text, unread bigint)
language sql stable security definer set search_path = public as $$
  with mine as (
    select cm.conversation_id as id from conversation_members cm where cm.user_id = auth.uid()
    union
    select c.id from conversations c join projects p on p.id = c.project_id
      where c.type::text = 'project' and (p.author_id = auth.uid()
        or exists (select 1 from messages m where m.conversation_id = c.id and m.sender_id = auth.uid()))
  )
  select mine.id, l.content, l.sender_id, l.created_at, l.kind,
    (select count(*) from messages m where m.conversation_id = mine.id and m.sender_id <> auth.uid()
       and m.created_at > greatest(coalesce(r.last_read_at, '-infinity'), coalesce(r.cleared_at, '-infinity')))
  from mine
  left join conversation_reads r on r.conversation_id = mine.id and r.user_id = auth.uid()
  left join lateral (
    select m.content, m.sender_id, m.created_at, m.attachments->0->>'type' as kind from messages m
    where m.conversation_id = mine.id and m.created_at > coalesce(r.cleared_at, '-infinity')
    order by m.created_at desc limit 1) l on true
  where public.can_access_conversation(mine.id) $$;

-- Read receipts: how far each participant has read, visible only inside the chat.
create or replace function public.phoenix_read_state(p_conversation_id uuid)
returns table (user_id uuid, last_read_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.user_id, r.last_read_at from conversation_reads r
  where r.conversation_id = p_conversation_id and public.can_access_conversation(p_conversation_id) $$;

revoke all on function public.phoenix_inbox(), public.phoenix_read_state(uuid) from public, anon;
grant execute on function public.phoenix_inbox(), public.phoenix_read_state(uuid) to authenticated;

-- Private per-chat channel for typing, receipts and "something changed" signals.
drop policy if exists phoenix_chat_private_read on realtime.messages;
create policy phoenix_chat_private_read on realtime.messages for select to authenticated using (
  case when realtime.topic() ~ '^phoenix-chat-[0-9a-fA-F-]{36}$'
    then public.can_access_conversation(substring(realtime.topic() from '^phoenix-chat-(.+)$')::uuid) else false end);
drop policy if exists phoenix_chat_private_write on realtime.messages;
create policy phoenix_chat_private_write on realtime.messages for insert to authenticated with check (
  case when realtime.topic() ~ '^phoenix-chat-[0-9a-fA-F-]{36}$'
    then public.can_access_conversation(substring(realtime.topic() from '^phoenix-chat-(.+)$')::uuid) else false end);

-- ───────────────────────── Preferences and files ─────────────────────────
alter table public.notification_preferences add column if not exists call_sound_enabled boolean not null default true;

-- The bucket refused videos and common documents, so those uploads always failed.
update storage.buckets set allowed_mime_types = array[
  'image/png','image/jpeg','image/webp','image/gif','image/avif',
  'video/mp4','video/webm','video/quicktime','video/ogg',
  'audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/x-m4a',
  'application/pdf','text/plain','text/markdown','text/csv','application/json','application/zip','application/x-zip-compressed',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation']
where id = 'chat-attachments';

commit;

-- A new or newly joined conversation appears in the inbox without waiting for a message.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                     and schemaname = 'public' and tablename = 'conversation_members') then
    alter publication supabase_realtime add table public.conversation_members;
  end if;
end $$;
