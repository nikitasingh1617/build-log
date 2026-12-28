-- Private saved posts and abuse reports. Safe to run more than once. Needs 0021.
begin;
create table if not exists public.saved_posts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  primary key (user_id, post_id));
create table if not exists public.post_reports (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  reason text not null default '' check (length(reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (user_id, post_id));
alter table public.saved_posts enable row level security;
alter table public.post_reports enable row level security;
revoke all on public.saved_posts, public.post_reports from anon, authenticated;
grant select, insert, delete on public.saved_posts to authenticated;
grant insert on public.post_reports to authenticated;
drop policy if exists own on public.saved_posts;
create policy own on public.saved_posts for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists own_report on public.post_reports;
create policy own_report on public.post_reports for insert to authenticated with check (user_id = (select auth.uid()));
drop trigger if exists require_two_factor on public.saved_posts;
create trigger require_two_factor before insert or update or delete on public.saved_posts for each row execute function public.require_two_factor();
commit;
