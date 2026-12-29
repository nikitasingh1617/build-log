-- Add per-user mute state for Phoenix conversations.
alter table public.conversation_reads
  add column if not exists muted boolean not null default false;
