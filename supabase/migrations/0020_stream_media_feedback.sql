-- Screenshots on posts and feedback on projects. Safe to run more than once. Needs 0019.
begin;
alter table public.posts add column if not exists image_url text;
grant insert (image_url) on public.posts to authenticated;
-- Only pictures from the poster's own upload folder, so a post cannot load a tracking link.
alter table public.posts drop constraint if exists posts_image_check;
alter table public.posts add constraint posts_image_check check (image_url is null
  or image_url ~ ('^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/project-images/' || author_id::text || '/[A-Za-z0-9.-]+$'));
alter table public.posts drop constraint if exists posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('progress','shipped','stuck','feedback','review'));

-- Anyone signed in may leave feedback ('review') on someone else's project.
drop policy if exists own_insert on public.posts;
create policy own_insert on public.posts for insert with check (author_id = auth.uid() and (
  (kind = 'review' and exists (select 1 from public.projects p where p.id = project_id and p.author_id <> auth.uid()))
  or (kind <> 'review' and (project_id is null
    or exists (select 1 from public.projects p where p.id = project_id and p.author_id = auth.uid())
    or exists (select 1 from public.collab_requests c where c.project_id = posts.project_id and c.requester_id = auth.uid() and c.status = 'approved')))));

create or replace function public.notify_feedback() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (recipient_id, project_id, actor_id, event_type, title, body, href)
  select author_id, id, new.author_id, 'post_reply', 'New feedback on ' || title, left(new.body, 140), '/stream?post=' || new.id
  from projects where id = new.project_id and new.kind = 'review';
  return new;
end $$;
drop trigger if exists notify_feedback on public.posts;
create trigger notify_feedback after insert on public.posts for each row execute function public.notify_feedback();
commit;
