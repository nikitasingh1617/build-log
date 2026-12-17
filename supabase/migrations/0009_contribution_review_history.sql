-- Phoenix Review Center: immutable review-cycle identity and append-only event history.
-- Existing change_requests remain the compatibility layer for current submissions.
create table if not exists public.contribution_reviews (
  id uuid primary key default gen_random_uuid(),
  change_request_id uuid not null unique references public.change_requests(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  author_id uuid not null references auth.users(id) on delete restrict,
  repository_id bigint not null,
  pr_number integer not null,
  target_branch text not null,
  submitted_head_sha text not null,
  original_base_sha text not null,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.contribution_review_events (
  id bigint generated always as identity primary key,
  review_id uuid not null references public.contribution_reviews(id) on delete restrict,
  event_type text not null check (event_type in ('submitted','approved','rejected','invalidated','merge_failed','merged')),
  actor_id uuid references auth.users(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists contribution_reviews_project_created_idx on public.contribution_reviews(project_id, created_at desc);
create index if not exists contribution_review_events_review_created_idx on public.contribution_review_events(review_id, created_at desc, id desc);
create unique index if not exists contribution_review_one_approval_per_snapshot
  on public.contribution_review_events (
    review_id,
    (payload->>'head_sha'),
    (payload->>'original_base_sha'),
    (payload->>'target_sha')
  ) where event_type = 'approved';

alter table public.contribution_reviews enable row level security;
alter table public.contribution_review_events enable row level security;

drop policy if exists "Review participants can read review cycles" on public.contribution_reviews;
create policy "Review participants can read review cycles" on public.contribution_reviews for select using (
  author_id = auth.uid() or exists (select 1 from public.projects p where p.id = project_id and p.author_id = auth.uid())
);
drop policy if exists "Review participants can read review events" on public.contribution_review_events;
create policy "Review participants can read review events" on public.contribution_review_events for select using (
  exists (
    select 1 from public.contribution_reviews r
    join public.projects p on p.id = r.project_id
    where r.id = review_id and (r.author_id = auth.uid() or p.author_id = auth.uid())
  )
);

-- No client-side writes. The server uses the service role after authorization.
revoke all on public.contribution_reviews from anon, authenticated;
revoke all on public.contribution_review_events from anon, authenticated;
grant select on public.contribution_reviews, public.contribution_review_events to authenticated;
grant insert, select on public.contribution_reviews to service_role;
grant insert, select on public.contribution_review_events to service_role;
grant usage, select on sequence public.contribution_review_events_id_seq to service_role;

create or replace function public.prevent_review_event_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'Contribution review events are append-only';
end;
$$;
drop trigger if exists contribution_review_events_no_update on public.contribution_review_events;
create trigger contribution_review_events_no_update before update or delete on public.contribution_review_events
for each row execute function public.prevent_review_event_mutation();

-- Prevent the immutable identity/snapshot fields from being changed after creation.
create or replace function public.prevent_review_identity_mutation()
returns trigger language plpgsql as $$
begin
  if new.change_request_id is distinct from old.change_request_id
    or new.project_id is distinct from old.project_id
    or new.author_id is distinct from old.author_id
    or new.repository_id is distinct from old.repository_id
    or new.pr_number is distinct from old.pr_number
    or new.target_branch is distinct from old.target_branch
    or new.submitted_head_sha is distinct from old.submitted_head_sha
    or new.original_base_sha is distinct from old.original_base_sha
    or new.submitted_at is distinct from old.submitted_at then
    raise exception 'Contribution review identity and submission snapshot are immutable';
  end if;
  return new;
end;
$$;
drop trigger if exists contribution_reviews_identity_immutable on public.contribution_reviews;
create trigger contribution_reviews_identity_immutable before update on public.contribution_reviews
for each row execute function public.prevent_review_identity_mutation();
