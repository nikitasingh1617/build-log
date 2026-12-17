# Phoenix Review Center patch

This patch extends the existing collaboration flow; it does not replace GitHub OAuth, token encryption, collaborator permissions, the editor, commits, or PR creation.

## Files
- `supabase/migrations/0009_contribution_review_history.sql` — review-cycle identity and append-only event history.
- `app/api/collab/route.ts` — snapshot capture, owner review, approval, rejection, merge validation, and audit events.
- `app/components/Collab.tsx` — owner Review Center with file-by-file GitHub patches and separate approve/merge actions.

## Apply safely
1. Back up the Supabase database.
2. Apply `0009_contribution_review_history.sql` to the same Supabase project used by the deployed Phoenix app (SQL Editor is suitable).
3. Deploy the two updated application files with the migration.
4. Test with a non-production GitHub repository before using this on important repositories.

Existing `change_requests` rows are intentionally retained for compatibility. This migration does not fabricate review history for contributions submitted before it was installed; only new submissions create `contribution_reviews` and `submitted` events. Existing open PRs created before this migration will remain visible through the legacy table but will not have an immutable snapshot approval record. Do not use the old direct merge action for them; submit a fresh contribution after deployment.

## Important GitHub limitation
GitHub's pull-request merge API accepts an expected head SHA but does not accept an expected target/base SHA. Phoenix checks the target branch immediately before requesting the merge and records the approved target SHA, but a concurrent target-branch update can still race with that request. Configure branch protection or a GitHub merge queue for stronger repository-side controls. This patch does not claim an atomic target-SHA lock.

## Verification status
The source files were updated and reviewed. A full `npm run build` / lint verification could not be completed in this environment because `npm ci` did not finish and the local Next.js dependencies were unavailable. Run `npm ci`, `npm run lint`, and `npm run build` locally before deploying. If either check fails, do not deploy until corrected.
