-- Blocking, enforced by the database. Safe to run more than once. Needs 0021 and 0024.
begin;
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  primary key (blocker_id, blocked_id), check (blocker_id <> blocked_id));
alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from anon, authenticated;
grant select, insert, delete on public.user_blocks to authenticated;
drop policy if exists own on public.user_blocks;
create policy own on public.user_blocks for all to authenticated using (blocker_id = (select auth.uid())) with check (blocker_id = (select auth.uid()));

-- True if either person blocked the other.
create or replace function public.is_blocked(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;
grant execute on function public.is_blocked(uuid, uuid) to anon, authenticated;

drop policy if exists hide_blocked on public.posts;
create policy hide_blocked on public.posts as restrictive for select using (not public.is_blocked((select auth.uid()), author_id));
drop policy if exists hide_blocked on public.post_replies;
create policy hide_blocked on public.post_replies as restrictive for select using (not public.is_blocked((select auth.uid()), author_id));

create or replace function public.stop_blocked() returns trigger language plpgsql security definer set search_path = public as $$
declare hit boolean := false;
begin
  if tg_table_name = 'user_follows' then
    hit := is_blocked(new.follower_id, new.following_id);
  elsif tg_table_name = 'post_replies' then
    select is_blocked(new.author_id, author_id) into hit from posts where id = new.post_id;
  elsif tg_table_name = 'task_offers' then
    select is_blocked(new.helper_id, p.author_id) into hit from help_tasks t join projects p on p.id = t.project_id where t.id = new.task_id;
  elsif tg_table_name = 'messages' then
    -- Direct chats only: a block does not silence anyone in a group or project room.
    select exists (select 1 from conversations c join conversation_members m on m.conversation_id = c.id
      where c.id = new.conversation_id and c.type = 'direct' and is_blocked(new.sender_id, m.user_id)) into hit;
  end if;
  if hit then raise exception 'You can’t interact with this person'; end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['user_follows','post_replies','task_offers','messages'] loop
    execute format('drop trigger if exists stop_blocked on public.%I', t);
    execute format('create trigger stop_blocked before insert on public.%I for each row execute function public.stop_blocked()', t);
  end loop;
end $$;

-- No alerts between blocked people, whatever caused them.
create or replace function public.mute_blocked() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_blocked(new.recipient_id, new.actor_id) then return null; end if;
  return new;
end $$;
drop trigger if exists mute_blocked on public.notifications;
create trigger mute_blocked before insert on public.notifications for each row execute function public.mute_blocked();

create or replace function public.unfollow_blocked() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from user_follows where (follower_id = new.blocker_id and following_id = new.blocked_id) or (follower_id = new.blocked_id and following_id = new.blocker_id);
  delete from project_follows f using projects p where p.id = f.project_id and f.user_id = new.blocked_id and p.author_id = new.blocker_id;
  return new;
end $$;
drop trigger if exists unfollow_blocked on public.user_blocks;
create trigger unfollow_blocked after insert on public.user_blocks for each row execute function public.unfollow_blocked();
revoke all on function public.stop_blocked(), public.mute_blocked(), public.unfollow_blocked() from public, anon, authenticated;
commit;
