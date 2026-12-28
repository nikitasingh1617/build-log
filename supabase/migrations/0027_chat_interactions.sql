-- Rich chat interactions. Safe to re-run after 0026.
begin;

alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null;
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists attachments jsonb not null default '[]'::jsonb;

create or replace function public.validate_message_reply() returns trigger
language plpgsql set search_path = public as $$
declare item jsonb;
begin
  if new.reply_to is not null and not exists (
    select 1 from public.messages parent
    where parent.id = new.reply_to and parent.conversation_id = new.conversation_id
  ) then
    raise exception 'A reply must belong to the same conversation';
  end if;
  if jsonb_typeof(new.attachments) <> 'array' or jsonb_array_length(new.attachments) > 5 then
    raise exception 'A message can contain up to five attachments';
  end if;
  for item in select * from jsonb_array_elements(new.attachments) loop
    if coalesce(item->>'path', '') not like new.conversation_id::text || '/' || new.sender_id::text || '/%' then
      raise exception 'Invalid chat attachment path';
    end if;
  end loop;
  if tg_op = 'UPDATE' and new.content is distinct from old.content then
    new.edited_at := now();
  end if;
  return new;
end $$;
drop trigger if exists validate_message_reply on public.messages;
create trigger validate_message_reply before insert or update on public.messages
for each row execute function public.validate_message_reply();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-attachments', 'chat-attachments', false, 15728640,
  array['image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain','audio/webm','audio/ogg','audio/mp4','audio/mpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists chat_attachments_read on storage.objects;
create policy chat_attachments_read on storage.objects for select to authenticated
using (bucket_id = 'chat-attachments'
  and public.can_access_conversation(((storage.foldername(name))[1])::uuid));
drop policy if exists chat_attachments_insert on storage.objects;
create policy chat_attachments_insert on storage.objects for insert to authenticated
with check (bucket_id = 'chat-attachments'
  and (storage.foldername(name))[2] = auth.uid()::text
  and public.can_access_conversation(((storage.foldername(name))[1])::uuid));

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('👍','❤️','😂','🎉','🔥','👀','🙏','🚀')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
alter table public.message_reactions enable row level security;
revoke all on public.message_reactions from anon, authenticated;
grant select, insert, delete on public.message_reactions to authenticated;
drop policy if exists chat_reactions_read on public.message_reactions;
create policy chat_reactions_read on public.message_reactions for select to authenticated
using (exists (select 1 from public.messages m where m.id = message_id and public.can_access_conversation(m.conversation_id)));
drop policy if exists chat_reactions_insert on public.message_reactions;
create policy chat_reactions_insert on public.message_reactions for insert to authenticated
with check (user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and public.can_access_conversation(m.conversation_id)));
drop policy if exists chat_reactions_delete on public.message_reactions;
create policy chat_reactions_delete on public.message_reactions for delete to authenticated
using (user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and public.can_access_conversation(m.conversation_id)));

create table if not exists public.message_pins (
  message_id uuid primary key references public.messages(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  pinned_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists message_pins_conversation_idx on public.message_pins(conversation_id, created_at desc);
alter table public.message_pins enable row level security;
revoke all on public.message_pins from anon, authenticated;
grant select, insert, delete on public.message_pins to authenticated;
drop policy if exists chat_pins_read on public.message_pins;
create policy chat_pins_read on public.message_pins for select to authenticated
using (public.can_access_conversation(conversation_id));
drop policy if exists chat_pins_insert on public.message_pins;
create policy chat_pins_insert on public.message_pins for insert to authenticated
with check (pinned_by = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and m.conversation_id = conversation_id and public.can_access_conversation(conversation_id)));
drop policy if exists chat_pins_delete on public.message_pins;
create policy chat_pins_delete on public.message_pins for delete to authenticated
using (exists (select 1 from public.messages m where m.id = message_id and public.can_access_conversation(m.conversation_id)));

commit;
