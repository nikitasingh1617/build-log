-- Shared call outcomes and chat timeline entries.
begin;

create table if not exists public.phoenix_call_events (
  call_id uuid primary key references public.phoenix_calls(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  ended_by uuid references auth.users(id) on delete set null,
  outcome text not null check (outcome in ('completed','missed','declined','cancelled')),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  created_at timestamptz not null default now()
);
alter table public.phoenix_call_events enable row level security;
revoke all on public.phoenix_call_events from anon, authenticated;
grant select on public.phoenix_call_events to authenticated;
drop policy if exists phoenix_call_events_member_read on public.phoenix_call_events;
create policy phoenix_call_events_member_read on public.phoenix_call_events
for select to authenticated using (public.can_access_conversation(conversation_id));

create or replace function public.finish_phoenix_call(
  p_call_id uuid,
  p_outcome text,
  p_duration_seconds integer default 0
) returns void
language plpgsql security definer set search_path = public
as $$
declare
  c public.phoenix_calls%rowtype;
  call_mode text;
  label text;
  safe_duration integer := greatest(0, least(coalesce(p_duration_seconds,0), 86400));
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_outcome not in ('completed','missed','declined','cancelled') then
    raise exception 'Invalid call outcome';
  end if;
  select * into c from public.phoenix_calls where id = p_call_id for update;
  if not found or not public.is_phoenix_call_member(p_call_id, auth.uid()) then
    raise exception 'Call not found or access denied';
  end if;
  if exists (select 1 from public.phoenix_call_events where call_id = p_call_id) then return; end if;

  insert into public.phoenix_call_events(call_id, conversation_id, ended_by, outcome, duration_seconds)
  values (p_call_id, c.conversation_id, auth.uid(), p_outcome, safe_duration)
  on conflict (call_id) do nothing;

  update public.phoenix_calls set ended_at = coalesce(ended_at, now()) where id = p_call_id;

  call_mode := coalesce((select payload->>'mode' from public.phoenix_call_invites where call_id=p_call_id order by created_at limit 1), 'voice');
  label := case p_outcome
    when 'completed' then 'Call ended · ' || lpad((safe_duration/60)::text,2,'0') || ':' || lpad((safe_duration%60)::text,2,'0')
    when 'missed' then 'Missed call'
    when 'declined' then 'Call declined'
    else 'Call cancelled'
  end;
  -- A single shared timeline entry is visible to all members of this conversation.
  insert into public.messages(conversation_id, sender_id, content)
  values (c.conversation_id, c.created_by, case when call_mode='video' then '📹 ' else '📞 ' end || label);
end;
$$;
revoke all on function public.finish_phoenix_call(uuid,text,integer) from public, anon;
grant execute on function public.finish_phoenix_call(uuid,text,integer) to authenticated;

commit;
