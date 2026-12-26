-- Message notifications + Web Push device storage. Additive and safe to run again.

create or replace function public.phoenix_notify_message()
returns trigger language plpgsql security definer set search_path = public
as $$
declare c record; sender text; heading text; preview text;
begin
  select type::text as kind, name, project_id into c from public.conversations where id = new.conversation_id;
  if not found then return new; end if;

  select coalesce(nullif(full_name, ''), username, 'Someone') into sender from public.profiles where id = new.sender_id;
  sender := coalesce(sender, 'Someone');
  heading := case
    when c.kind = 'group' then sender || ' in ' || coalesce(c.name, 'a group')
    when c.kind = 'project' then sender || ' in ' || coalesce((select title from public.projects where id = c.project_id), 'a project chat')
    else sender
  end;
  preview := case when new.content ~ '^/project/[A-Za-z0-9_-]+$' then 'Shared a project' else left(new.content, 140) end;

  insert into public.notifications (recipient_id, project_id, actor_id, event_type, title, body, href)
  select r.id, c.project_id, new.sender_id, 'message_received', heading, preview,
         '/messages?chat=' || new.conversation_id::text
  from (
    select user_id as id from public.conversation_members where conversation_id = new.conversation_id
    union
    select author_id from public.projects where c.kind = 'project' and id = c.project_id
    union
    select sender_id from public.messages where c.kind = 'project' and conversation_id = new.conversation_id
  ) r
  join auth.users u on u.id = r.id
  where r.id <> new.sender_id
    and not exists (select 1 from public.blocks b where b.blocker_id = r.id and b.blocked_id = new.sender_id);
  return new;
exception when others then
  -- A notification problem must never stop the message itself from sending.
  raise warning 'phoenix_notify_message failed: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.phoenix_notify_message() from public, anon, authenticated;

drop trigger if exists phoenix_message_notification on public.messages;
create trigger phoenix_message_notification after insert on public.messages
for each row execute function public.phoenix_notify_message();

-- One row per browser/device. Only server routes (service role) may touch it.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  timezone text,
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

alter table public.notification_preferences alter column sound_enabled set default true;
