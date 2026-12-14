-- Lets owners delete their own projects. Safe to re-run.
drop policy if exists "Owners delete their projects" on public.projects;
create policy "Owners delete their projects" on public.projects for delete using (author_id = auth.uid());
