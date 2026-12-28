# Phoenix messaging: restore in-page project split view

## Behaviour restored
- Clicking a shared project message opens its project route inside the existing Messages workspace in an iframe pane; it does not call `window.open` or create a new browser tab.
- On desktop, the inbox sidebar and DM profile/details panel are hidden while the split view is active, leaving the conversation and project visible side-by-side.
- The project pane has Expand/Restore and Close controls. Expand overlays the workspace; Restore returns to the split view.
- Closing the project pane removes the split-view state, which restores the normal inbox + conversation + DM profile layout.
- Opening a different conversation, starting a DM, switching inbox tabs, or opening a project discussion clears any stale project preview.
- On smaller screens, the inbox/profile columns are hidden while preview is open and the conversation and project stack vertically.

## Preservation
This update starts from the latest cumulative three-dot-actions/wider-chat ZIP. Existing message action menus, reactions, pins, reply/edit/delete handlers, voice messaging and profile rendering were retained.

## Validation
- TypeScript/TSX transpile syntax checks passed for `app/messages/page.tsx` and `app/messages/extras.tsx`.
- Full Next.js production build and live Supabase/iframe integration were not run in this environment.
