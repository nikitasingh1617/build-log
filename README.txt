Phoenix ReviewCenter TypeScript null-safety fix

Replace app/components/ReviewCenter.tsx with the included file.

Fix:
- Review action buttons are disabled when selected review ID is null.
- Each action handler guards selected before calling act().
- No TypeScript strictness or security checks are weakened.

After replacing the file, run:
  npm run build

This is a focused fix for the TypeScript error reported at ReviewCenter.tsx:112.
