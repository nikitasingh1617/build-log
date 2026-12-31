"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatState, Conversation, Member, Profile, Project, Summary } from "./types";

export type Inbox = ReturnType<typeof useInbox>;

/** Everything the conversation list needs, kept live. */
export function useInbox(db: SupabaseClient, userId: string | null) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [members, setMembers] = useState<Record<string, Member[]>>({});
  const [summaries, setSummaries] = useState<Record<string, Summary>>({});
  const [states, setStates] = useState<Record<string, ChatState>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const version = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const run = ++version.current;
    const [own, summary, reads] = await Promise.all([
      db.from("conversation_members").select("conversation_id").eq("user_id", userId),
      db.rpc("phoenix_inbox"),
      db.from("conversation_reads").select("conversation_id, cleared_at, hidden, muted").eq("user_id", userId),
    ]);
    const rows = (summary.data || []) as (Summary & { conversation_id: string })[];
    const ids = [...new Set([...(own.data || []).map((r: { conversation_id: string }) => r.conversation_id), ...rows.map((r) => r.conversation_id)])];
    const [chats, everyone] = ids.length ? await Promise.all([
      db.from("conversations").select("*").in("id", ids),
      db.from("conversation_members").select("*").in("conversation_id", ids),
    ]) : [{ data: [], error: null }, { data: [], error: null }];
    if (run !== version.current) return;
    const failure = own.error || chats.error;
    setError(failure ? failure.message : summary.error
      ? "Previews and unread counts need the latest database update (migration 0041)." : "");
    const grouped: Record<string, Member[]> = {};
    for (const m of (everyone.data || []) as (Member & { conversation_id: string })[]) (grouped[m.conversation_id] ||= []).push(m);
    setMembers(grouped);
    setConversations((chats.data || []) as Conversation[]);
    setSummaries(Object.fromEntries(rows.map((r) => [r.conversation_id, { ...r, unread: Number(r.unread) }])));
    setStates(Object.fromEntries((reads.data || []).map((r: ChatState & { conversation_id: string }) => [r.conversation_id, r])));
    setLoading(false);
  }, [db, userId]);

  const loadDirectory = useCallback(async () => {
    const [people, work] = await Promise.all([
      db.from("profiles").select("id, username, full_name, avatar_url, bio, github_username").order("username"),
      db.from("projects").select("id, title, author_id, tagline, thumbnail_url, sharing_mode, collab_status, github_repo_url").order("created_at", { ascending: false }),
    ]);
    if (people.error || work.error) setError((people.error || work.error)!.message);
    setProfiles((people.data || []) as Profile[]);
    setProjects((work.data || []) as Project[]);
  }, [db]);

  useEffect(() => {
    if (!userId) return;
    void loadDirectory();
    void refresh();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => void refresh(), 250); };
    let joinedOnce = false;
    const channel = db.channel(`inbox-${userId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, soon)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "conversation_members", filter: `user_id=eq.${userId}` }, soon)
      // A rejoin after a dropped connection may have missed events.
      .subscribe((status) => { if (status === "SUBSCRIBED") { if (joinedOnce) soon(); joinedOnce = true; } });
    const wake = () => { if (document.visibilityState === "visible") soon(); };
    window.addEventListener("pin-chat-read", soon);
    window.addEventListener("online", soon);
    document.addEventListener("visibilitychange", wake);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("pin-chat-read", soon);
      window.removeEventListener("online", soon);
      document.removeEventListener("visibilitychange", wake);
      void db.removeChannel(channel);
    };
  }, [db, loadDirectory, refresh, userId]);

  const byId = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const describe = useCallback((chat: Conversation) => {
    const people = (members[chat.id] || []).map((m) => byId.get(m.user_id)).filter(Boolean) as Profile[];
    const other = chat.type === "direct" ? people.find((p) => p.id !== userId) : undefined;
    const project = chat.type === "project" ? projects.find((p) => p.id === chat.project_id) : undefined;
    const title = chat.type === "direct" ? other?.full_name || other?.username || "Conversation"
      : chat.type === "group" ? chat.name || "Group" : project?.title || "Project discussion";
    return { title, other, project, people, avatar: other?.avatar_url ?? project?.thumbnail_url ?? null };
  }, [byId, members, projects, userId]);

  return { conversations, profiles, projects, members, summaries, states, loading, error, setError, refresh, byId, describe };
}
