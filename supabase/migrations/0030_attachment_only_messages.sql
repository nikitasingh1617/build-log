-- Allow media-only messages without a redundant visible "Attachment" label.
begin;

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

commit;
