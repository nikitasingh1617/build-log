-- Keep incoming-call ringing in the live Phoenix call UI only.
-- Remove the legacy notification-row trigger so calls do not create duplicate
-- inbox, toast, browser, or push notifications.
begin;
drop trigger if exists phoenix_incoming_call_notification on public.phoenix_call_invites;
drop function if exists public.phoenix_notify_incoming_call();
commit;
