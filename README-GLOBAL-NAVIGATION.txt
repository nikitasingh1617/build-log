PHOENIX GLOBAL NAVIGATION PATCH

Purpose
- Makes the global Phoenix navigation visible on the main dashboard as well as inner pages.
- Keeps Updates, Notifications, Activity, Inbox and Notification Preferences in one consistent app-wide header.
- Adds a live unread notification count to the Notifications navigation item.

Install
1. Copy app/components/GlobalBrand.tsx into the same path in your project, replacing the existing file.
2. Run: npm run build
3. If the build succeeds, commit and deploy using your usual workflow.

Important
- This patch uses the existing notifications table from migration 0010.
- It does not modify the database, messages, activity data, or project pages.
- The Preferences link is a navigation destination only; the notification-preferences page and persistent category controls are a separate implementation step.
- Desktop push notifications are not included in this navigation-only patch. They require notification preference storage, a service worker, VAPID keys, and a server-side Web Push endpoint.
- The unread badge is driven by the existing notifications table and realtime updates. It requires the notifications table to be included in Supabase Realtime for immediate updates; page navigation also refreshes the count.
