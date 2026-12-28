# Project preview resize and expand fix

- Project preview now opens at 25% of the inbox workspace, leaving 75% for the conversation.
- Added a draggable vertical splitter between the conversation and project preview.
- Splitter supports pointer dragging and keyboard arrow keys; project width is constrained to 22%-60%.
- Expand now switches the workspace to a true project-only view; Restore returns to the split view.
- Closing the project restores the normal inbox layout, including the chat list and direct-message profile panel.
- The change is cumulative: it is applied on top of the existing inbox restoration, voice-message, profile, message-action, and in-page project-preview work.
