# Phoenix inbox restoration

## Root cause
The Messages page queried `profiles.reputation`, but the deployed Supabase
`profiles` table does not contain that column. Supabase rejected the entire
profile query (`column profiles.reputation does not exist`). Since the page
builds DM names, avatars, and conversation-member labels from those profile
rows, the inbox fell back to generic `Conversation` labels.

## Fix
Removed only the nonexistent `reputation` field from the Messages page profile
select. The query still fetches `id`, `username`, `full_name`, `avatar_url`,
`bio`, and `github_username`, which are used for inbox identity and profile UI.
The optional reputation section remains guarded and therefore does not render
when no reputation value is available.

## Preserved
This archive is cumulative and starts from the previous group-chat layout
repair ZIP, retaining the prior project files, group/direct layout changes,
and earlier JSX apostrophe fixes.

## Apply
Extract over the existing project, replacing files, then run:

```powershell
npm run build
```

After deployment, reload `/messages`. Existing conversations are read from
Supabase; this change does not delete, recreate, or migrate any messages.
