-- Phoenix Calls security hardening.
-- Private Realtime channels, server-derived conversation membership, and expiring call sessions.
begin;

create table if not exists public.phoenix_calls (
  id uuid primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '2 hours'),
  ended_at timestamptz
);
create index if not exists phoenix_calls_expiry_idx
  on public.phoenix_calls(expires_at) where ended_at is null;

create table if not exists public.phoenix_call_members (
  call_id uuid not null references public.phoenix_calls(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz,
  primary key (call_id, user_id)
);
create index if not exists phoenix_call_members_user_idx
  on public.phoenix_call_members(user_id, call_id);

alter table public.phoenix_calls enable row level security;
alter table public.phoenix_call_members enable row level security;
revoke all on public.phoenix_calls, public.phoenix_call_members from anon, authenticated;
grant select on public.phoenix_calls, public.phoenix_call_members to authenticated;
grant update (ended_at) on public.phoenix_calls to authenticated;

drop policy if exists phoenix_calls_member_read on public.phoenix_calls;
drop policy if exists phoenix_calls_caller_end on public.phoenix_calls;
create policy phoenix_calls_caller_end on public.phoenix_calls
for update to authenticated using (created_by = auth.uid())
with check (created_by = auth.uid());

create or replace function public.is_phoenix_call_member(p_call_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.phoenix_call_members m
    join public.phoenix_calls c on c.id = m.call_id
    where m.call_id = p_call_id and m.user_id = p_user_id
      and c.ended_at is null and c.expires_at > now()
  );
$$;
revoke all on function public.is_phoenix_call_member(uuid, uuid) from public, anon;
grant execute on function public.is_phoenix_call_member(uuid, uuid) to authenticated;

create policy phoenix_calls_member_read on public.phoenix_calls
for select to authenticated using (
  public.is_phoenix_call_member(id, auth.uid())
);

drop policy if exists phoenix_call_members_self_read on public.phoenix_call_members;
create policy phoenix_call_members_self_read on public.phoenix_call_members
for select to authenticated using (
  public.is_phoenix_call_member(call_id, auth.uid())
);

create or replace function public.create_phoenix_call(p_call_id uuid, p_conversation_id uuid)
returns uuid[]
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  members uuid[];
begin
  if caller is null then raise exception 'Authentication required'; end if;
  if not exists (
    select 1 from public.conversations c
    join public.conversation_members cm on cm.conversation_id = c.id
    where c.id = p_conversation_id and cm.user_id = caller
  ) then raise exception 'You are not a member of this conversation'; end if;

  select array_agg(distinct cm.user_id) into members
  from public.conversation_members cm
  where cm.conversation_id = p_conversation_id;

  if coalesce(array_length(members, 1), 0) < 2 then
    raise exception 'At least two conversation members are required';
  end if;

  insert into public.phoenix_calls(id, conversation_id, created_by, expires_at)
  values (p_call_id, p_conversation_id, caller, now() + interval '2 hours');

  insert into public.phoenix_call_members(call_id, user_id)
  select p_call_id, unnest(members);

  return members;
end;
$$;
revoke all on function public.create_phoenix_call(uuid, uuid) from public, anon;
grant execute on function public.create_phoenix_call(uuid, uuid) to authenticated;

-- Private call inbox subscriptions are owner-only. Call room channels require
-- an active database-backed participant membership.
drop policy if exists phoenix_call_private_read on realtime.messages;
create policy phoenix_call_private_read on realtime.messages
for select to authenticated using (
  (realtime.topic() = 'phoenix-call-inbox-' || auth.uid()::text)
  or
  (realtime.topic() ~ '^phoenix-call-room-[0-9a-fA-F-]{36}$'
   and public.is_phoenix_call_member(
     substring(realtime.topic() from '^phoenix-call-room-(.+)$')::uuid, auth.uid()))
);

drop policy if exists phoenix_call_private_write on realtime.messages;
create policy phoenix_call_private_write on realtime.messages
for insert to authenticated with check (
  realtime.topic() ~ '^phoenix-call-room-[0-9a-fA-F-]{36}$'
  and public.is_phoenix_call_member(
    substring(realtime.topic() from '^phoenix-call-room-(.+)$')::uuid, auth.uid())
);

-- Call invitations and participant status are durable, RLS-protected events.
create table if not exists public.phoenix_call_invites (
  id bigint generated always as identity primary key,
  call_id uuid not null references public.phoenix_calls(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('call-invite','call-cancel','call-decline','call-busy')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes')
);
create index if not exists phoenix_call_invites_recipient_idx
  on public.phoenix_call_invites(recipient_user_id, created_at desc);
alter table public.phoenix_call_invites enable row level security;
revoke all on public.phoenix_call_invites from anon, authenticated;
grant select, insert on public.phoenix_call_invites to authenticated;

drop policy if exists phoenix_call_invites_read_own on public.phoenix_call_invites;
create policy phoenix_call_invites_read_own on public.phoenix_call_invites
for select to authenticated
using (recipient_user_id = auth.uid() and expires_at > now());

drop policy if exists phoenix_call_invites_send_member on public.phoenix_call_invites;
create policy phoenix_call_invites_send_member on public.phoenix_call_invites
for insert to authenticated
with check (
  sender_id = auth.uid()
  and public.is_phoenix_call_member(call_id, auth.uid())
  and public.is_phoenix_call_member(call_id, recipient_user_id)
  and exists (
    select 1 from public.phoenix_calls c
    where c.id = call_id and c.ended_at is null and c.expires_at > now()
  )
);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'phoenix_call_invites'
  ) then
    alter publication supabase_realtime add table public.phoenix_call_invites;
  end if;
end $$;

commit;
