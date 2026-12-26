-- Build Stream and Help wanted. Safe to run more than once.
begin;
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  kind text not null check (kind in ('progress','shipped','stuck','feedback')),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  solution_reply_id uuid,
  created_at timestamptz not null default now());
create table if not exists public.post_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now());
create table if not exists public.post_reactions (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (post_id, user_id));
create table if not exists public.help_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  beginner boolean not null default false,
  status text not null default 'open' check (status in ('open','done')),
  created_at timestamptz not null default now());

alter table public.posts enable row level security;
alter table public.post_replies enable row level security;
alter table public.post_reactions enable row level security;
alter table public.help_tasks enable row level security;
revoke all on public.posts, public.post_replies, public.post_reactions, public.help_tasks from anon, authenticated;
grant select on public.posts, public.post_replies, public.post_reactions, public.help_tasks to anon, authenticated;
-- solution_reply_id is only set through mark_solution(), so there is no update grant on posts.
grant insert (author_id, project_id, kind, body), delete on public.posts to authenticated;
grant insert (post_id, author_id, body), delete on public.post_replies to authenticated;
grant insert, delete on public.post_reactions to authenticated;
grant insert (project_id, title, beginner), update (status), delete on public.help_tasks to authenticated;

do $$ declare t text; begin
  foreach t in array array['posts','post_replies','post_reactions','help_tasks'] loop
    execute format('drop policy if exists read_all on public.%I', t);
    execute format('create policy read_all on public.%I for select using (true)', t);
    execute format('drop trigger if exists require_two_factor on public.%I', t);
    execute format('create trigger require_two_factor before insert or update or delete on public.%I for each row execute function public.require_two_factor()', t);
  end loop;
end $$;

drop policy if exists own_insert on public.posts;
create policy own_insert on public.posts for insert with check (author_id = auth.uid() and (project_id is null
  or exists (select 1 from public.projects p where p.id = project_id and p.author_id = auth.uid())
  or exists (select 1 from public.collab_requests c where c.project_id = posts.project_id and c.requester_id = auth.uid() and c.status = 'approved')));
drop policy if exists own_delete on public.posts;
create policy own_delete on public.posts for delete using (author_id = auth.uid());
drop policy if exists own_insert on public.post_replies;
create policy own_insert on public.post_replies for insert with check (author_id = auth.uid());
drop policy if exists own_delete on public.post_replies;
create policy own_delete on public.post_replies for delete using (author_id = auth.uid());
drop policy if exists own_all on public.post_reactions;
create policy own_all on public.post_reactions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists owner_all on public.help_tasks;
create policy owner_all on public.help_tasks for all
  using (exists (select 1 from public.projects p where p.id = project_id and p.author_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.author_id = auth.uid()));

create or replace function public.limit_posting() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  execute format('select count(*) from public.%I where author_id = $1 and created_at > now() - interval ''10 minutes''', tg_table_name) into n using new.author_id;
  if n >= (case tg_table_name when 'posts' then 5 else 20 end) then raise exception 'You are posting too fast. Try again in a few minutes.'; end if;
  return new;
end $$;
drop trigger if exists limit_posting on public.posts;
create trigger limit_posting before insert on public.posts for each row execute function public.limit_posting();
drop trigger if exists limit_posting on public.post_replies;
create trigger limit_posting before insert on public.post_replies for each row execute function public.limit_posting();

create or replace function public.notify_reply() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (recipient_id, project_id, actor_id, event_type, title, body, href)
  select author_id, project_id, new.author_id, 'post_reply', 'New reply to your post', left(new.body, 140), '/stream?post=' || id
  from posts where id = new.post_id and author_id <> new.author_id;
  return new;
end $$;
drop trigger if exists notify_reply on public.post_replies;
create trigger notify_reply after insert on public.post_replies for each row execute function public.notify_reply();

alter table public.xp_events drop constraint if exists xp_events_kind_check;
alter table public.xp_events add constraint xp_events_kind_check check (kind in ('publish','upvote','merge','review','solution'));

create or replace function public.mark_solution(p_reply uuid) returns void language plpgsql security definer set search_path = public as $$
declare r post_replies; p posts;
begin
  if not exists (select 1 from member_checks where user_id = auth.uid()) then raise exception 'Sign in first'; end if;
  select * into r from post_replies where id = p_reply;
  select * into p from posts where id = r.post_id for update;
  if p.author_id is distinct from auth.uid() or r.author_id = auth.uid() or p.solution_reply_id is not null or p.kind <> 'stuck' then
    raise exception 'That reply cannot be marked as the solution';
  end if;
  update posts set solution_reply_id = r.id where id = p.id;
  if (select count(*) from xp_events where user_id = r.author_id and kind = 'solution' and created_at > now() - interval '1 day') < 3 then
    insert into xp_events (user_id, kind, source, project_id, points)
    values (r.author_id, 'solution', p.id::text, p.project_id, 15) on conflict (user_id, kind, source) do nothing;
  end if;
end $$;
revoke all on function public.mark_solution(uuid) from public, anon;
grant execute on function public.mark_solution(uuid) to authenticated;

-- Dates upvotes from now on, for "trending this week". Older votes stay undated.
alter table public.project_upvotes add column if not exists created_at timestamptz;
alter table public.project_upvotes alter column created_at set default now();
commit;
