-- Videos on community posts. Safe to run more than once. Needs 0019 and 0020.
begin;
alter table public.posts add column if not exists video_url text;
grant insert (video_url) on public.posts to authenticated;
-- Only videos from the poster's own upload folder, so a post cannot load a tracking link.
alter table public.posts drop constraint if exists posts_video_check;
alter table public.posts add constraint posts_video_check check (video_url is null
  or video_url ~ ('^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/post-videos/' || author_id::text || '/[A-Za-z0-9.-]+$'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-videos', 'post-videos', true, 52428800, array['video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists post_videos_read on storage.objects;
create policy post_videos_read on storage.objects for select using (bucket_id = 'post-videos');
drop policy if exists post_videos_insert on storage.objects;
create policy post_videos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'post-videos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists post_videos_delete on storage.objects;
create policy post_videos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'post-videos' and (storage.foldername(name))[1] = auth.uid()::text);
-- Same two-factor rule as pictures.
drop policy if exists post_videos_two_factor on storage.objects;
create policy post_videos_two_factor on storage.objects as restrictive for insert
  with check (bucket_id <> 'post-videos' or public.has_two_factor());
commit;
notify pgrst, 'reload schema';
