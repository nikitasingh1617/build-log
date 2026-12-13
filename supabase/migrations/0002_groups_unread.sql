-- Group chats and unread counts. Safe to run more than once.
alter table public.conversations add column if not exists name text;

do $$ declare r record; t oid; begin
  select atttypid into t from pg_attribute where attrelid='public.conversations'::regclass and attname='type';
  if exists (select 1 from pg_type where oid=t and typtype='e') then
    execute format('alter type %s add value if not exists %L', t::regtype, 'group');
  end if;
  -- keep every existing rule, and additionally allow group rows
  for r in select conname, pg_get_expr(conbin,conrelid) e from pg_constraint
    where conrelid='public.conversations'::regclass and contype='c'
      and pg_get_expr(conbin,conrelid) ~ '\mtype\M' and pg_get_expr(conbin,conrelid) not like '%''group''%'
  loop
    execute format('alter table public.conversations drop constraint %I', r.conname);
    execute format('alter table public.conversations add constraint %I check ((type::text = ''group'') or (%s))', r.conname, r.e);
  end loop;
end $$;

create or replace function public.is_group_member(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversations v join conversation_members m on m.conversation_id = v.id
    where v.id = c and v.type::text = 'group' and m.user_id = auth.uid()) $$;

drop policy if exists "Group members read groups" on public.conversations;
create policy "Group members read groups" on public.conversations for select using (public.is_group_member(id));
drop policy if exists "Group members read members" on public.conversation_members;
create policy "Group members read members" on public.conversation_members for select using (public.is_group_member(conversation_id));
drop policy if exists "Group members read messages" on public.messages;
create policy "Group members read messages" on public.messages for select using (public.is_group_member(conversation_id));
drop policy if exists "Group members send messages" on public.messages;
create policy "Group members send messages" on public.messages for insert with check (sender_id = auth.uid() and public.is_group_member(conversation_id));

create or replace function public.create_group(p_name text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if char_length(trim(p_name)) not between 1 and 60 then raise exception 'Group name must be 1-60 characters'; end if;
  insert into conversations (type, created_by, name) values ('group', auth.uid(), trim(p_name)) returning id into c;
  insert into conversation_members (conversation_id, user_id)
    select c, id from profiles where id = auth.uid() or id = any(p_members);
  return c;
end $$;

create table if not exists public.conversation_reads (
  user_id uuid references auth.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, conversation_id));
alter table public.conversation_reads enable row level security;
drop policy if exists "Own read markers" on public.conversation_reads;
create policy "Own read markers" on public.conversation_reads for all using (user_id = auth.uid()) with check (user_id = auth.uid());
-- existing history starts as read
insert into public.conversation_reads (user_id, conversation_id)
  select user_id, conversation_id from public.conversation_members on conflict do nothing;

create or replace function public.unread_counts() returns table (conversation_id uuid, total bigint)
language sql stable security definer set search_path = public as $$
  select m.conversation_id, count(*) from conversation_members cm
  join messages m on m.conversation_id = cm.conversation_id and m.sender_id <> cm.user_id
  left join conversation_reads r on r.conversation_id = cm.conversation_id and r.user_id = cm.user_id
  where cm.user_id = auth.uid() and (r.last_read_at is null or m.created_at > r.last_read_at)
  group by m.conversation_id $$;
