-- Repair/ensure chat interaction tables and policies. Safe to run more than once.
-- Run after the existing chat base migrations (0026 and 0027).
begin;

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('👍','❤️','😂','🎉','🔥','👀','🙏','🚀')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create table if not exists public.message_pins (
  message_id uuid primary key references public.messages(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  pinned_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists message_pins_conversation_idx
  on public.message_pins(conversation_id, created_at desc);

alter table public.message_reactions enable row level security;
alter table public.message_pins enable row level security;

revoke all on public.message_reactions, public.message_pins from anon, authenticated;
grant select, insert, delete on public.message_reactions, public.message_pins to authenticated;

drop policy if exists chat_reactions_read on public.message_reactions;
create policy chat_reactions_read on public.message_reactions for select to authenticated
using (exists (
  select 1 from public.messages m
  where m.id = message_id and public.can_access_conversation(m.conversation_id)
));

drop policy if exists chat_reactions_insert on public.message_reactions;
create policy chat_reactions_insert on public.message_reactions for insert to authenticated
with check (
  user_id = auth.uid() and exists (
    select 1 from public.messages m
    where m.id = message_id and public.can_access_conversation(m.conversation_id)
  )
);

drop policy if exists chat_reactions_delete on public.message_reactions;
create policy chat_reactions_delete on public.message_reactions for delete to authenticated
using (
  user_id = auth.uid() and exists (
    select 1 from public.messages m
    where m.id = message_id and public.can_access_conversation(m.conversation_id)
  )
);

drop policy if exists chat_pins_read on public.message_pins;
create policy chat_pins_read on public.message_pins for select to authenticated
using (public.can_access_conversation(conversation_id));

drop policy if exists chat_pins_insert on public.message_pins;
create policy chat_pins_insert on public.message_pins for insert to authenticated
with check (
  pinned_by = auth.uid() and exists (
    select 1 from public.messages m
    where m.id = message_id and m.conversation_id = conversation_id
      and public.can_access_conversation(conversation_id)
  )
);

drop policy if exists chat_pins_delete on public.message_pins;
create policy chat_pins_delete on public.message_pins for delete to authenticated
using (public.can_access_conversation(conversation_id));

commit;
