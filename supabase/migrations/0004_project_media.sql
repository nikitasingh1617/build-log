-- Demo video and README link, plus owner editing. Safe to re-run.
alter table public.projects add column if not exists video_url text;
alter table public.projects add column if not exists readme_url text;
drop policy if exists "Owners edit their projects" on public.projects;
create policy "Owners edit their projects" on public.projects for update using (author_id = auth.uid()) with check (author_id = auth.uid());
