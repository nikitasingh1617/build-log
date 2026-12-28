# Apply this build fix

The JSX apostrophe in the microphone permission helper at line 1445 is now escaped:
`your browser&apos;s site settings`

The earlier plain-text occurrence in the microphone error string is also escaped.

This archive is cumulative and retains the previous Phoenix project changes.

After extracting over the project folder, verify:
`Select-String -Path .\app\messages\page.tsx -Pattern "browser.*site settings"`

Both occurrences should contain `&apos;`, not a raw apostrophe.

Then run:
`npm run build`

The `<img>` and React Hook messages in the supplied build log are warnings; the unescaped JSX apostrophe was the blocking error.
