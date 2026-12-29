-- Repair message content validation so attachment-only and voice-note messages
-- can be inserted with a short visible label. Run after migrations 0027/0028.
begin;

-- Preserve the existing non-empty and bounded-content intent, but avoid rejecting
-- valid voice-note labels or attachment-only messages.
alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages
  add constraint messages_content_check
  check (
    content is not null and (
      char_length(btrim(content)) between 1 and 5000
      or (
        char_length(btrim(content)) = 0
        and jsonb_typeof(attachments) = 'array'
        and jsonb_array_length(attachments) > 0
      )
    )
  );

-- Ensure the message actions have explicit member-scoped policies. Existing
-- restrictive hardening policies still apply on top of these permissive grants.
drop policy if exists chat_messages_read_member on public.messages;
create policy chat_messages_read_member on public.messages for select to authenticated
using (public.can_access_conversation(conversation_id));

drop policy if exists chat_messages_insert_member on public.messages;
create policy chat_messages_insert_member on public.messages for insert to authenticated
with check (sender_id = auth.uid() and public.can_access_conversation(conversation_id));

drop policy if exists chat_messages_update_own on public.messages;
create policy chat_messages_update_own on public.messages for update to authenticated
using (sender_id = auth.uid() and public.can_access_conversation(conversation_id))
with check (sender_id = auth.uid() and public.can_access_conversation(conversation_id));

drop policy if exists chat_messages_delete_own on public.messages;
create policy chat_messages_delete_own on public.messages for delete to authenticated
using (sender_id = auth.uid() and public.can_access_conversation(conversation_id));

-- Keep chat reaction and pin access available to signed-in conversation members.
alter table public.message_reactions enable row level security;
alter table public.message_pins enable row level security;
grant select, insert, delete on public.message_reactions to authenticated;
grant select, insert, delete on public.message_pins to authenticated;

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
