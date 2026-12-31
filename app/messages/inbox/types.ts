export type Profile = { id: string; username: string; full_name: string | null; avatar_url: string | null; bio?: string | null; github_username?: string | null };
export type Conversation = { id: string; type: "direct" | "project" | "group"; name?: string | null; project_id: string | null; created_at: string; only_admins?: boolean };
export type Project = {
  id: string; title: string; author_id: string; tagline: string | null; thumbnail_url: string | null;
  sharing_mode: string | null; collab_status: string | null; github_repo_url: string | null;
};
export type Attachment = { path: string; name: string; type: string; size: number; url?: string };
export type Message = {
  id: string; conversation_id: string; sender_id: string; content: string; created_at: string;
  reply_to: string | null; edited_at: string | null; call_id?: string | null;
  reactions: { user_id: string; emoji: string }[]; attachments: Attachment[];
  /** Set only on messages still on their way out. */
  pending?: "sending" | "failed"; error?: string;
};
export type ChatState = { cleared_at: string | null; hidden: boolean; muted: boolean };
export type Summary = { last_content: string | null; last_sender: string | null; last_at: string | null; last_attachment_type: string | null; unread: number };
export type Member = { user_id: string; role?: string };
