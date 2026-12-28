# Phoenix cumulative update — message actions and conversation workspace

## Changes in this update

- Replaced the always-visible Reply / reaction / Pin / Edit / Delete action row with a single three-dot overflow control.
- Added an accessible action popover with Reply, Add reaction, Pin/Unpin, Edit and Delete actions.
- Kept existing reaction chips visible and interactive; reaction selection is now available from the overflow menu.
- Preserved existing handlers and Supabase operations for all message actions.
- Added outside-click and Escape dismissal for the action menu.
- Made the DM workspace taller on desktop and reduced excess outer padding.
- Reduced the left inbox and right profile rails to give the center conversation more horizontal space.
- Increased message text/bubble maximum widths to make better use of the expanded conversation column.
- Kept group chats on the two-column expanded layout without the DM profile rail.

## Files changed

- `app/messages/page.tsx`
- `app/theme.css`

## Validation

- TypeScript TSX transpilation syntax check passed (0 diagnostics).
- CSS brace-balance check passed.
- Full `next build` was not run in this environment because dependencies are not installed here. Run `npm ci` and `npm run build` locally before deploying.

## Cumulative baseline

This update is based on the latest Phoenix cumulative project archive available in the working session. Existing application files, migrations, and prior fixes are retained in this full-project archive.
