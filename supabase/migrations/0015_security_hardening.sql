-- Security hardening. Safe to run more than once.
-- "restrictive" policies are ANDed with your existing ones, so they only narrow access.
begin;

-- Restrictive rules do nothing while row security is off. Where it is off, turn it on
-- with an allow-all base rule, so that only the limits below change behaviour.
do $$ declare t text; begin
  foreach t in array array['profiles','projects','project_upvotes','conversations','conversation_members',
                           'messages','collab_requests','change_requests'] loop
    if not (select relrowsecurity from pg_class where oid = ('public.'||t)::regclass) then
      execute format('create policy hard_base on public.%I for all using (true) with check (true)', t);
      execute format('alter table public.%I enable row level security', t);
      raise notice 'Row security was OFF on %', t;
    end if;
  end loop;
end $$;

-- 1. People cannot edit their own points or take someone else's GitHub handle.
--    pg_trigger_depth() > 1 lets your other triggers (point awards) keep working.
create or replace function public.guard_profile() returns trigger language plpgsql set search_path = public as $$
declare col text;
begin
  if current_user not in ('authenticated','anon') or pg_trigger_depth() > 1 then return new; end if;
  if tg_op = 'INSERT' then raise exception 'Profiles are created automatically'; end if;
  foreach col in array array['id','username','github_username','rep_points','reputation'] loop
    if (to_jsonb(new) -> col) is distinct from (to_jsonb(old) -> col) then
      raise exception 'You cannot change %', col;
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before insert or update on public.profiles
  for each row execute function public.guard_profile();

-- 2. Private chats.
create or replace function public.can_access_conversation(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversations v where v.id = c and (
    v.type::text = 'project'
    or (v.type::text = 'direct' and auth.uid()::text = any(string_to_array(v.direct_key, ':')))
    or exists (select 1 from conversation_members m where m.conversation_id = v.id and m.user_id = auth.uid()))) $$;

create or replace function public.is_member(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversation_members where conversation_id = c and user_id = auth.uid()) $$;

create or replace function public.can_add_direct_member(c uuid, person uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversations v where v.id = c and v.type::text = 'direct'
    and auth.uid()::text = any(string_to_array(v.direct_key, ':'))
    and person::text = any(string_to_array(v.direct_key, ':'))) $$;

-- Reads this row's own columns, so it also works on a chat that was just inserted.
drop policy if exists hard_conversations_read on public.conversations;
create policy hard_conversations_read on public.conversations as restrictive for select using (
  type::text = 'project'
  or (type::text = 'direct' and auth.uid()::text = any(string_to_array(direct_key, ':')))
  or public.is_member(id));
drop policy if exists hard_conversations_create on public.conversations;
create policy hard_conversations_create on public.conversations as restrictive for insert with check (
  created_by = auth.uid() and (
    type::text = 'project'
    or (type::text = 'direct' and array_length(string_to_array(direct_key, ':'), 1) = 2
        and auth.uid()::text = any(string_to_array(direct_key, ':')))));
drop policy if exists hard_conversations_delete on public.conversations;
create policy hard_conversations_delete on public.conversations as restrictive for delete using (false);

create or replace function public.guard_conversation_identity() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') and pg_trigger_depth() = 1 and
     (new.id, new.type, new.created_by, new.direct_key, new.project_id)
       is distinct from (old.id, old.type, old.created_by, old.direct_key, old.project_id) then
    raise exception 'A chat cannot be changed that way';
  end if;
  return new;
end $$;
drop trigger if exists guard_conversation_identity on public.conversations;
create trigger guard_conversation_identity before update on public.conversations
  for each row execute function public.guard_conversation_identity();

drop policy if exists hard_members_read on public.conversation_members;
create policy hard_members_read on public.conversation_members as restrictive for select
  using (public.can_access_conversation(conversation_id));
drop policy if exists hard_members_add on public.conversation_members;
create policy hard_members_add on public.conversation_members as restrictive for insert
  with check (public.can_add_direct_member(conversation_id, user_id));
drop policy if exists hard_members_update on public.conversation_members;
create policy hard_members_update on public.conversation_members as restrictive for update using (false);
drop policy if exists hard_members_delete on public.conversation_members;
create policy hard_members_delete on public.conversation_members as restrictive for delete using (user_id = auth.uid());

drop policy if exists hard_messages_read on public.messages;
create policy hard_messages_read on public.messages as restrictive for select
  using (public.can_access_conversation(conversation_id));
drop policy if exists hard_messages_send on public.messages;
create policy hard_messages_send on public.messages as restrictive for insert
  with check (sender_id = auth.uid() and public.can_access_conversation(conversation_id));
drop policy if exists hard_messages_update on public.messages;
create policy hard_messages_update on public.messages as restrictive for update
  using (sender_id = auth.uid()) with check (sender_id = auth.uid() and public.can_access_conversation(conversation_id));
drop policy if exists hard_messages_delete on public.messages;
create policy hard_messages_delete on public.messages as restrictive for delete using (sender_id = auth.uid());

-- 3. You can only write projects and upvotes as yourself.
do $$ declare x text[]; begin
  foreach x slice 1 in array array[['projects','author_id'],['project_upvotes','user_id']] loop
    execute format('drop policy if exists hard_insert on public.%I', x[1]);
    execute format('create policy hard_insert on public.%I as restrictive for insert with check (%I = auth.uid())', x[1], x[2]);
    execute format('drop policy if exists hard_update on public.%I', x[1]);
    execute format('create policy hard_update on public.%I as restrictive for update using (%I = auth.uid()) with check (%I = auth.uid())', x[1], x[2], x[2]);
    execute format('drop policy if exists hard_delete on public.%I', x[1]);
    execute format('create policy hard_delete on public.%I as restrictive for delete using (%I = auth.uid())', x[1], x[2]);
  end loop;
end $$;

-- 4. Only the server may approve requests or write contribution records.
drop policy if exists hard_update on public.collab_requests;
create policy hard_update on public.collab_requests as restrictive for update using (false);
drop policy if exists hard_insert on public.change_requests;
create policy hard_insert on public.change_requests as restrictive for insert with check (false);
drop policy if exists hard_update on public.change_requests;
create policy hard_update on public.change_requests as restrictive for update using (false);
drop policy if exists hard_delete on public.change_requests;
create policy hard_delete on public.change_requests as restrictive for delete using (false);

-- 5. Cover images: only inside your own folder, 5 MB, pictures only.
drop policy if exists hard_images_insert on storage.objects;
create policy hard_images_insert on storage.objects as restrictive for insert with check (
  bucket_id <> 'project-images' or (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists hard_images_update on storage.objects;
create policy hard_images_update on storage.objects as restrictive for update using (
  bucket_id <> 'project-images' or (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id <> 'project-images' or (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists hard_images_delete on storage.objects;
create policy hard_images_delete on storage.objects as restrictive for delete using (
  bucket_id <> 'project-images' or (storage.foldername(name))[1] = auth.uid()::text);
update storage.buckets set file_size_limit = 5242880,
  allowed_mime_types = array['image/png','image/jpeg','image/webp','image/gif']
  where id = 'project-images';

commit;
