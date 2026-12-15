-- Rate limiting. Safe to re-run.
create table if not exists public.rate_limits (key text primary key, window_start timestamptz not null, hits int not null);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

create or replace function public.hit_rate_limit(p_key text, p_max int, p_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare h int;
begin
  if random() < 0.01 then delete from rate_limits where window_start < now() - interval '1 day'; end if;
  insert into rate_limits as r (key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_seconds) then now() else r.window_start end
  returning hits into h;
  return h <= p_max;
end $$;
revoke all on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;

-- Row-level limits: trigger arguments are (name, column holding the person, max, window in seconds)
create or replace function public.rate_trigger() returns trigger language plpgsql security definer set search_path = public as $$
declare who text := to_jsonb(new) ->> tg_argv[1];
begin
  if who is null then return new; end if; -- never lump everyone together
  if not hit_rate_limit(tg_argv[0] || ':' || who, tg_argv[2]::int, tg_argv[3]::int) then
    raise exception 'You are doing that too quickly. Please wait a moment and try again.';
  end if;
  return new;
end $$;

drop trigger if exists rate_messages on public.messages;
create trigger rate_messages before insert on public.messages for each row execute function public.rate_trigger('msg', 'sender_id', '20', '10');
drop trigger if exists rate_collab on public.collab_requests;
create trigger rate_collab before insert on public.collab_requests for each row execute function public.rate_trigger('collab', 'requester_id', '10', '3600');
drop trigger if exists rate_groups on public.conversations;
create trigger rate_groups before insert on public.conversations for each row when (new.type::text = 'group') execute function public.rate_trigger('group', 'created_by', '10', '3600');
drop trigger if exists rate_projects on public.projects;
create trigger rate_projects before insert on public.projects for each row execute function public.rate_trigger('project', 'author_id', '20', '3600');
