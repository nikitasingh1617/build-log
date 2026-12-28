-- Follow people. Safe to run more than once. Needs 0021.
begin;
create table if not exists public.user_follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id));
create index if not exists user_follows_following_idx on public.user_follows(following_id);
alter table public.user_follows enable row level security;
revoke all on public.user_follows from anon, authenticated;
grant select on public.user_follows to anon, authenticated;
grant insert, delete on public.user_follows to authenticated;
drop policy if exists read_all on public.user_follows;
create policy read_all on public.user_follows for select using (true);
drop policy if exists own_insert on public.user_follows;
create policy own_insert on public.user_follows for insert to authenticated with check (follower_id = (select auth.uid()));
drop policy if exists own_delete on public.user_follows;
create policy own_delete on public.user_follows for delete to authenticated using (follower_id = (select auth.uid()));
drop trigger if exists require_two_factor on public.user_follows;
create trigger require_two_factor before insert or update or delete on public.user_follows for each row execute function public.require_two_factor();

create or replace function public.notify_new_follower() returns trigger language plpgsql security definer set search_path = public as $$
declare who text;
begin
  -- Following, unfollowing and following again must not spam the person.
  if not exists (select 1 from notifications where recipient_id = new.following_id and actor_id = new.follower_id
      and event_type = 'post_follower' and created_at > now() - interval '1 day') then
    select username into who from profiles where id = new.follower_id;
    perform notify_member(new.following_id, null, new.follower_id, 'post_follower',
      '@' || coalesce(who, 'someone') || ' started following you', '', coalesce('/profile/' || who, '/notifications'));
  end if;
  return new;
end $$;
drop trigger if exists notify_new_follower on public.user_follows;
create trigger notify_new_follower after insert on public.user_follows for each row execute function public.notify_new_follower();

-- Launches and shipped posts reach the author's followers. Project followers are skipped so nobody is told twice.
create or replace function public.notify_followed_ship() returns trigger language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if new.kind = 'shipped' then
    select username into who from profiles where id = new.author_id;
    perform notify_member(f.follower_id, new.project_id, new.author_id, 'post_shipped',
      '@' || coalesce(who, 'someone') || ' shipped something', new.body, '/stream?post=' || new.id)
    from user_follows f where f.following_id = new.author_id
      and not exists (select 1 from project_follows p where p.project_id = new.project_id and p.user_id = f.follower_id);
  end if;
  return new;
exception when others then
  return new; -- an alert problem must never block a post
end $$;
drop trigger if exists notify_followed_ship on public.posts;
create trigger notify_followed_ship after insert on public.posts for each row execute function public.notify_followed_ship();
revoke all on function public.notify_new_follower(), public.notify_followed_ship() from public, anon, authenticated;
commit;
