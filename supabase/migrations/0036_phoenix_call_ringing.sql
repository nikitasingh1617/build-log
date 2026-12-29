-- Allow the recipient to acknowledge an incoming call so the caller's
-- audible ringback stops immediately when somebody answers.
begin;
alter table public.phoenix_call_invites
  drop constraint if exists phoenix_call_invites_event_type_check;
alter table public.phoenix_call_invites
  add constraint phoenix_call_invites_event_type_check
  check (event_type in ('call-invite','call-cancel','call-decline','call-busy','call-accepted'));
commit;
