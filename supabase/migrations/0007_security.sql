-- Hardening. Safe to re-run.
alter table public.change_requests add column if not exists head_sha text;
revoke all on public.github_tokens from anon, authenticated;

-- Stored links must be http(s). NOT VALID leaves old rows alone but checks every new or edited one.
do $$ declare c text; begin
  foreach c in array array['github_repo_url','live_demo_url','video_url','readme_url','thumbnail_url'] loop
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='projects' and column_name=c)
       and not exists (select 1 from pg_constraint where conname='projects_'||c||'_http') then
      execute format('alter table public.projects add constraint %I check (%I is null or %I ~* ''^https?://'') not valid', 'projects_'||c||'_http', c, c);
    end if;
  end loop;
end $$;
