-- Limit every conversation to three pinned messages.
-- Keep the three most recently pinned messages in each conversation.
begin;

with ranked as (
  select message_id,
         row_number() over (
           partition by conversation_id
           order by created_at desc, message_id desc
         ) as position
  from public.message_pins
)
delete from public.message_pins p
using ranked r
where p.message_id = r.message_id
  and r.position > 3;

create or replace function public.enforce_three_message_pins()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  current_count integer;
begin
  -- Serialize concurrent pin attempts within the same conversation.
  perform pg_advisory_xact_lock(hashtextextended(new.conversation_id::text, 0));

  select count(*) into current_count
  from public.message_pins
  where conversation_id = new.conversation_id;

  if current_count >= 3 then
    raise exception 'This conversation already has 3 pinned messages. Unpin one before adding another.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_three_message_pins on public.message_pins;
create trigger enforce_three_message_pins
before insert on public.message_pins
for each row execute function public.enforce_three_message_pins();

commit;
