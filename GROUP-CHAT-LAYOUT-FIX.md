# Group chat layout correction

Group conversations were inheriting a stale details-panel state from a direct conversation, which could reserve a third grid column even when no group profile rail exists.

Fixes:
- Group chats receive an explicit `has-group` layout class and use the full area after the conversation list.
- Switching to a group closes stale direct-message details state.
- Group creation clears stale details state.
- The right-side details drawer is restricted to direct conversations; group messages occupy the full chat width.

This archive is cumulative and retains all files from the previous complete Phoenix ZIP.
