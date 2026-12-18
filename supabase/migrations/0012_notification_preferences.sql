-- Per-user Phoenix notification preferences. Additive; no existing data is changed.
create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled_categories jsonb not null default
    '{"project_published":true,"project_updated":true,"collaboration":true,"contributions":true,"messages":true,"announcements":true}'::jsonb,
  in_app_enabled boolean not null default true,
  desktop_enabled boolean not null default false,
  sound_enabled boolean not null default false,
  quiet_start time,
  quiet_end time,
  updated_at timestamptz not null default now(),
  constraint notification_preferences_quiet_pair check (
    (quiet_start is null and quiet_end is null) or
    (quiet_start is not null and quiet_end is not null)
  )
);

alter table public.notification_preferences enable row level security;

drop policy if exists "Users read own notification preferences" on public.notification_preferences;
create policy "Users read own notification preferences"
on public.notification_preferences for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Users insert own notification preferences" on public.notification_preferences;
create policy "Users insert own notification preferences"
on public.notification_preferences for insert to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Users update own notification preferences" on public.notification_preferences;
create policy "Users update own notification preferences"
on public.notification_preferences for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

revoke all on public.notification_preferences from anon;
grant select, insert, update on public.notification_preferences to authenticated;
