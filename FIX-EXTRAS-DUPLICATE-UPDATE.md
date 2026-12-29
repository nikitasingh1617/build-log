Build fix: duplicate `update` declaration in app/messages/extras.tsx

The voice-message player effect declared `const update` twice in the same scope.
Removed the earlier one-line declaration and kept the later handler, which updates
the playhead and refreshes duration metadata. All event listeners and cleanup
continue to reference the retained handler.

Replace app/messages/extras.tsx with the file in this patch, or use the complete
ZIP. This is a source-level fix; run `npm run build` locally to verify against
your installed dependencies.
