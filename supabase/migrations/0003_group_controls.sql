-- Group admins, blocking, clear/delete chat. Run after 0002. Safe to re-run.
alter table public.conversations add column if not exists only_admins boolean not null default false;
alter table public.conversation_members add column if not exists role text not null default 'member';
alter table public.conversation_reads add column if not exists cleared_at timestamptz;
alter table public.conversation_reads add column if not exists hidden boolean not null default false;
update public.conversation_members m set role='admin' from public.conversations c
  where c.id=m.conversation_id and c.type::text='group' and c.created_by=m.user_id;

create table if not exists public.blocks (
  blocker_id uuid references auth.users(id) on delete cascade,
  blocked_id uuid references auth.users(id) on delete cascade,
  primary key (blocker_id, blocked_id));
alter table public.blocks enable row level security;
drop policy if exists "Own blocks" on public.blocks;
create policy "Own blocks" on public.blocks for all using (blocker_id=auth.uid()) with check (blocker_id=auth.uid());

create or replace function public.is_group(c uuid) returns boolean language sql stable security definer set search_path=public as
  $$ select exists(select 1 from conversations where id=c and type::text='group') $$;

create or replace function public.guard_message() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if exists(select 1 from conversations c join conversation_members m on m.conversation_id=c.id join blocks b
      on (b.blocker_id=m.user_id and b.blocked_id=new.sender_id) or (b.blocker_id=new.sender_id and b.blocked_id=m.user_id)
      where c.id=new.conversation_id and c.type::text='direct') then
    raise exception 'You cannot message this person';
  end if;
  if is_group(new.conversation_id) and not exists(select 1 from conversations c join conversation_members m on m.conversation_id=c.id
      where c.id=new.conversation_id and m.user_id=new.sender_id and (not c.only_admins or m.role='admin')) then
    raise exception 'Only admins can send messages in this group';
  end if;
  return new;
end $$;
drop trigger if exists guard_message on public.messages;
create trigger guard_message before insert on public.messages for each row execute function public.guard_message();

-- Group rows may only change through the functions below, never straight from the browser.
create or replace function public.guard_member() returns trigger language plpgsql set search_path=public as $$
declare r record;
begin
  if tg_op='DELETE' then r:=old; else r:=new; end if;
  if is_group(r.conversation_id) and current_user in ('authenticated','anon') then raise exception 'Use the group controls'; end if;
  if tg_op='INSERT' and is_group(r.conversation_id) then
    if exists(select 1 from blocks where blocker_id=new.user_id and blocked_id=auth.uid()) then return null; end if;
    if exists(select 1 from conversations where id=new.conversation_id and created_by=new.user_id) then new.role:='admin'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists guard_member on public.conversation_members;
create trigger guard_member before insert or update or delete on public.conversation_members for each row execute function public.guard_member();

create or replace function public.guard_group() returns trigger language plpgsql set search_path=public as $$
begin
  if old.type::text='group' and current_user in ('authenticated','anon') then raise exception 'Use the group controls'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists guard_group on public.conversations;
create trigger guard_group before update or delete on public.conversations for each row execute function public.guard_group();

create or replace function public.group_action(c uuid, action text, target uuid default null, value text default null)
returns void language plpgsql security definer set search_path=public as $$
declare me text;
begin
  select role into me from conversation_members where conversation_id=c and user_id=auth.uid();
  if me is null or not is_group(c) then raise exception 'You are not in this group'; end if;
  if action<>'leave' and me<>'admin' then raise exception 'Only admins can do that'; end if;
  if action='add' then
    insert into conversation_members(conversation_id,user_id) select c,target
      where exists(select 1 from profiles where id=target)
      and not exists(select 1 from conversation_members where conversation_id=c and user_id=target);
  elsif action in ('remove','leave') then
    delete from conversation_members where conversation_id=c and user_id=case when action='leave' then auth.uid() else target end;
  elsif action in ('promote','demote') then
    update conversation_members set role=case when action='promote' then 'admin' else 'member' end where conversation_id=c and user_id=target;
  elsif action='rename' then
    if char_length(trim(value)) not between 1 and 60 then raise exception 'Group name must be 1-60 characters'; end if;
    update conversations set name=trim(value) where id=c;
  elsif action='only_admins' then update conversations set only_admins=(value='true') where id=c;
  elsif action<>'delete' then raise exception 'Unknown action';
  end if;
  -- never leave a group without an admin
  if action<>'delete' and not exists(select 1 from conversation_members where conversation_id=c and role='admin') then
    update conversation_members set role='admin' where conversation_id=c and user_id=(select user_id from conversation_members where conversation_id=c limit 1);
  end if;
  if action='delete' or not exists(select 1 from conversation_members where conversation_id=c) then
    delete from messages where conversation_id=c;
    delete from conversation_reads where conversation_id=c;
    delete from conversation_members where conversation_id=c;
    delete from conversations where id=c;
  end if;
end $$;
