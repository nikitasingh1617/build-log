-- Help workflow (offer, accept, done) and notifications for it. Safe to run more than once. Needs 0019.
begin;
alter table public.help_tasks add column if not exists helper_id uuid references public.profiles(id) on delete set null;

create table if not exists public.task_offers (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.help_tasks(id) on delete cascade,
  helper_id uuid not null references public.profiles(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  unique (task_id, helper_id));
alter table public.task_offers enable row level security;
revoke all on public.task_offers from anon, authenticated;
-- Writes only happen through the functions below.
grant select on public.task_offers to anon, authenticated;
drop policy if exists read_own on public.task_offers;
create policy read_own on public.task_offers for select using (helper_id = auth.uid() or exists (
  select 1 from public.help_tasks t join public.projects p on p.id = t.project_id where t.id = task_id and p.author_id = auth.uid()));
drop trigger if exists require_two_factor on public.task_offers;
create trigger require_two_factor before insert or update or delete on public.task_offers for each row execute function public.require_two_factor();

create or replace function public.notify_member(p_to uuid, p_project uuid, p_from uuid, p_type text, p_title text, p_body text, p_href text)
returns void language sql security definer set search_path = public as $$
  insert into notifications (recipient_id, project_id, actor_id, event_type, title, body, href)
  select p_to, p_project, p_from, p_type, p_title, left(coalesce(p_body, ''), 140), p_href where p_to is not null and p_to is distinct from p_from;
$$;
revoke all on function public.notify_member(uuid, uuid, uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.offer_help(p_task uuid, p_note text default '') returns void language plpgsql security definer set search_path = public as $$
declare t help_tasks; owner uuid; who text;
begin
  if not exists (select 1 from member_checks where user_id = auth.uid()) then raise exception 'Sign in first'; end if;
  select * into t from help_tasks where id = p_task for update;
  select author_id into owner from projects where id = t.project_id;
  if t.id is null or t.status <> 'open' or t.helper_id is not null then raise exception 'This task is no longer open'; end if;
  if owner = auth.uid() then raise exception 'This is your own task'; end if;
  if (select count(*) from task_offers where helper_id = auth.uid() and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'Too many offers. Try again in a few minutes.'; end if;
  insert into task_offers (task_id, helper_id, note) values (t.id, auth.uid(), left(btrim(coalesce(p_note, '')), 300))
    on conflict (task_id, helper_id) do nothing;
  if found then
    select username into who from profiles where id = auth.uid();
    perform notify_member(owner, t.project_id, auth.uid(), 'task_offer', '@' || who || ' offered to help',
      t.title || coalesce(': ' || nullif(btrim(p_note), ''), ''), '/project/' || t.project_id || '#tasks');
  end if;
end $$;

create or replace function public.answer_offer(p_offer uuid, p_accept boolean) returns void language plpgsql security definer set search_path = public as $$
declare o task_offers; t help_tasks; owner uuid; name text;
begin
  select * into o from task_offers where id = p_offer;
  select * into t from help_tasks where id = o.task_id for update;
  select author_id, title into owner, name from projects where id = t.project_id;
  if owner is distinct from auth.uid() or o.status <> 'pending' or t.status <> 'open' or (p_accept and t.helper_id is not null) then
    raise exception 'This offer can no longer be answered'; end if;
  update task_offers set status = case when p_accept then 'accepted' else 'declined' end where id = o.id;
  if p_accept then update help_tasks set helper_id = o.helper_id where id = t.id; end if;
  perform notify_member(o.helper_id, t.project_id, auth.uid(), case when p_accept then 'task_accepted' else 'task_declined' end,
    case when p_accept then 'You''re on the task' else 'Offer not accepted' end, name || ': ' || t.title, '/project/' || t.project_id || '#tasks');
end $$;

create or replace function public.release_task(p_task uuid) returns void language plpgsql security definer set search_path = public as $$
declare t help_tasks; owner uuid;
begin
  select * into t from help_tasks where id = p_task for update;
  select author_id into owner from projects where id = t.project_id;
  if t.helper_id is null or auth.uid() is null or (auth.uid() <> owner and auth.uid() <> t.helper_id) then raise exception 'You cannot release this task'; end if;
  update help_tasks set helper_id = null where id = t.id;
  delete from task_offers where task_id = t.id and helper_id = t.helper_id;
  perform notify_member(case when auth.uid() = owner then t.helper_id else owner end, t.project_id, auth.uid(), 'task_released',
    'A task is open again', t.title, '/project/' || t.project_id || '#tasks');
end $$;
revoke all on function public.offer_help(uuid, text), public.answer_offer(uuid, boolean), public.release_task(uuid) from public, anon;
grant execute on function public.offer_help(uuid, text), public.answer_offer(uuid, boolean), public.release_task(uuid) to authenticated;

create or replace function public.notify_task() returns trigger language plpgsql security definer set search_path = public as $$
declare owner uuid; name text;
begin
  select author_id, title into owner, name from projects where id = new.project_id;
  if tg_op = 'INSERT' then
    perform notify_member(f.user_id, new.project_id, owner, 'task_new', name || ' needs help', new.title, '/project/' || new.project_id || '#tasks')
      from project_follows f where f.project_id = new.project_id;
  elsif new.status = 'done' and old.status <> 'done' then
    perform notify_member(new.helper_id, new.project_id, owner, 'task_done', 'Task completed', name || ': ' || new.title, '/project/' || new.project_id);
  end if;
  return new;
end $$;
drop trigger if exists notify_task on public.help_tasks;
create trigger notify_task after insert or update of status on public.help_tasks for each row execute function public.notify_task();

create or replace function public.notify_post() returns trigger language plpgsql security definer set search_path = public as $$
declare name text;
begin
  if tg_op = 'INSERT' then
    if new.kind = 'stuck' and new.project_id is not null then
      select title into name from projects where id = new.project_id;
      perform notify_member(f.user_id, new.project_id, new.author_id, 'post_stuck', name || ' is stuck', new.body, '/stream?post=' || new.id)
        from project_follows f where f.project_id = new.project_id;
    end if;
  elsif new.solution_reply_id is not null and old.solution_reply_id is null then
    perform notify_member(r.author_id, new.project_id, new.author_id, 'post_solution', 'Your reply solved it', r.body, '/stream?post=' || new.id)
      from post_replies r where r.id = new.solution_reply_id;
  end if;
  return new;
end $$;
drop trigger if exists notify_post on public.posts;
create trigger notify_post after insert or update of solution_reply_id on public.posts for each row execute function public.notify_post();
commit;
