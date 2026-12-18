Build lint fix — one file only

Replace:
app/components/NotificationPreferences.tsx

This escapes two apostrophes in JSX text using &apos;, resolving the two
react/no-unescaped-entities errors reported by next build.

No other files are changed. The <img> and useCallback messages in your log
are warnings, not build-blocking errors. Re-run npm run build after replacing
the file. This patch has not been run through your local build environment.
