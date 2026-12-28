-- Ship week: one weekly goal per builder. Safe to run more than once. Needs 0019, 0020 and 0021.
begin;
create or replace function public.ship_week() returns date language sql stable as $$
  select date_trunc('week', now() at time zone 'Asia/Kolkata')::date;
$$;
create table if not exists public.ship_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  week date not null default public.ship_week(),
  goal text not null check (char_length(btrim(goal)) between 5 and 140),
  post_id uuid references public.posts(id) on delete set null,
  shipped_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, week));
alter table public.ship_goals enable row level security;
revoke all on public.ship_goals from anon, authenticated;
grant select on public.ship_goals to anon, authenticated;
-- week and shipped_at cannot be set by the browser.
grant insert (user_id, project_id, goal), delete on public.ship_goals to authenticated;
drop policy if exists read_all on public.ship_goals;
create policy read_all on public.ship_goals for select using (true);
drop policy if exists own_insert on public.ship_goals;
create policy own_insert on public.ship_goals for insert with check (user_id = auth.uid() and (project_id is null
  or exists (select 1 from public.projects p where p.id = project_id and p.author_id = auth.uid())
  or exists (select 1 from public.collab_requests c where c.project_id = ship_goals.project_id and c.requester_id = auth.uid() and c.status = 'approved')));
drop policy if exists own_delete on public.ship_goals;
create policy own_delete on public.ship_goals for delete using (user_id = auth.uid() and shipped_at is null);
drop trigger if exists require_two_factor on public.ship_goals;
create trigger require_two_factor before insert or update or delete on public.ship_goals for each row execute function public.require_two_factor();

-- Marks this week's goal shipped and posts it to Build Stream in one step.
create or replace function public.ship_goal(p_goal uuid, p_text text, p_image text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare g ship_goals; new_post uuid; name text;
begin
  if not exists (select 1 from member_checks where user_id = auth.uid()) then raise exception 'Sign in first'; end if;
  select * into g from ship_goals where id = p_goal for update;
  if g.user_id is distinct from auth.uid() or g.shipped_at is not null or g.week <> ship_week() then
    raise exception 'This goal can no longer be marked as shipped'; end if;
  insert into posts (author_id, project_id, kind, body, image_url)
    values (g.user_id, g.project_id, 'shipped', p_text, p_image) returning id into new_post;
  update ship_goals set shipped_at = now(), post_id = new_post where id = g.id;
  if g.project_id is not null then
    select title into name from projects where id = g.project_id;
    perform notify_member(f.user_id, g.project_id, g.user_id, 'post_shipped', name || ' shipped', p_text, '/stream?post=' || new_post)
      from project_follows f where f.project_id = g.project_id;
  end if;
  return new_post;
end $$;
revoke all on function public.ship_goal(uuid, text, text) from public, anon;
grant execute on function public.ship_goal(uuid, text, text) to authenticated;
commit;
