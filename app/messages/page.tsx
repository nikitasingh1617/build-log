
"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Hash,
  Loader2,
  MessageCircle,
  MessagesSquare,
  Plus,
  Search,
  Send,
} from "lucide-react";
import { Badge, ChatDetails, MessageBody, NewGroup, ProjectPane, ShareProject, useUnread } from "./extras";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Profile = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
};

type Conversation = {
  id: string;
  type: "direct" | "project" | "group";
  name?: string | null;
  project_id: string | null;
  created_at: string;
};

type Project = {
  id: string;
  title: string;
  author_id: string;
};

type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
};

const initials = (name: string) =>
  (name || "?").trim().slice(0, 1).toUpperCase();

export default function MessagesPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement>(null);

  const [user, setUser] = useState<{ id: string } | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [members, setMembers] = useState<Record<string, Profile[]>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeConversation, setActiveConversation] =
    useState<Conversation | null>(null);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [tab, setTab] = useState<"direct" | "project">("direct");
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [starting, setStarting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [realtimeStatus, setRealtimeStatus] = useState("idle");

  const [preview, setPreview] = useState<{ chat: string; id: string } | null>(null);
  const unread = useUnread(supabase, user?.id, activeConversation?.id, messages.length);
  const shown = preview && preview.chat === activeConversation?.id ? preview.id : null;

  const loadMessages = useCallback(
    async (conversationId: string) => {
      const { data, error: messageError } = await supabase
        .from("messages")
        .select("id, conversation_id, sender_id, content, created_at")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });

      if (messageError) {
        setError(messageError.message);
        return;
      }

      const fetched = (data || []) as ChatMessage[];
      setMessages((current) => {
        const currentForConversation = current.filter(
          (message) => message.conversation_id === conversationId
        );
        const byId = new Map<string, ChatMessage>();

        [...fetched, ...currentForConversation].forEach((message) => {
          byId.set(message.id, message);
        });

        return [...byId.values()].sort(
          (a, b) =>
            new Date(a.created_at).getTime() -
            new Date(b.created_at).getTime()
        );
      });
    },
    [supabase]
  );

  const loadData = useCallback(
    async (userId: string) => {
      setLoading(true);
      setError("");

      const [memberResult, profileResult, projectResult] =
        await Promise.all([
          supabase
            .from("conversation_members")
            .select("conversation_id, user_id")
            .eq("user_id", userId),

          supabase
            .from("profiles")
            .select("id, username, full_name, avatar_url")
            .order("username"),

          supabase
            .from("projects")
            .select("id, title, author_id")
            .order("created_at", { ascending: false }),
        ]);

      if (memberResult.error) setError(memberResult.error.message);
      if (profileResult.error) setError(profileResult.error.message);
      if (projectResult.error) setError(projectResult.error.message);

      const profileRows = (profileResult.data || []) as Profile[];
      setProfiles(profileRows);
      setProjects((projectResult.data || []) as Project[]);

      const ids = [
        ...new Set(
          (memberResult.data || []).map((row) => row.conversation_id)
        ),
      ];

      if (ids.length) {
        const { data: conversationRows, error: conversationError } =
          await supabase
            .from("conversations")
            .select("*")
            .in("id", ids)
            .order("created_at", { ascending: false });

        if (conversationError) setError(conversationError.message);

        const rows = (conversationRows || []) as Conversation[];
        setConversations(rows);

        const { data: allMembers } = await supabase
          .from("conversation_members")
          .select("conversation_id, user_id")
          .in("conversation_id", ids);

        const profileMap = new Map(
          profileRows.map((profile) => [profile.id, profile])
        );

        const grouped: Record<string, Profile[]> = {};

        (allMembers || []).forEach((member) => {
          const profile = profileMap.get(member.user_id);

          if (profile) {
            grouped[member.conversation_id] = [
              ...(grouped[member.conversation_id] || []),
              profile,
            ];
          }
        });

        setMembers(grouped);
      } else {
        setConversations([]);
        setMembers({});
      }

      setLoading(false);
    },
    [supabase]
  );

  useEffect(() => {
    let alive = true;

    (async () => {
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();

      if (!alive) return;

      if (!currentUser) {
        router.replace("/auth/login");
        return;
      }

      setUser({ id: currentUser.id });
      await loadData(currentUser.id);
    })();

    return () => {
      alive = false;
    };
  }, [supabase, router, loadData]);

  // Subscribe to messages in the currently open conversation.
  // The initial fetch runs after the subscription is created so new messages
  // arriving during the fetch are not missed.
  useEffect(() => {
    const conversationId = activeConversation?.id;

    if (!conversationId) {
      setMessages([]);
      setRealtimeStatus("idle");
      return;
    }

    let active = true;
    setRealtimeStatus("connecting");

    const channel = supabase
      .channel(`messages-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          if (!active) return;

          const incoming = payload.new as ChatMessage;

          setMessages((current) => {
            const currentForConversation = current.filter(
              (message) => message.conversation_id === conversationId
            );

            if (
              currentForConversation.some(
                (message) => message.id === incoming.id
              )
            ) {
              return currentForConversation;
            }

            return [...currentForConversation, incoming].sort(
              (a, b) =>
                new Date(a.created_at).getTime() -
                new Date(b.created_at).getTime()
            );
          });
        }
      )
      .subscribe((status, err) => {
        console.info("[Phoenix Innovation Hub] Messages Realtime:", status, err || "");
        if (active) setRealtimeStatus(status);
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("[Phoenix Innovation Hub] Messages Realtime error:", err || status);
        }
      });

    const fetchInitialMessages = async () => {
      const { data, error: messageError } = await supabase
        .from("messages")
        .select("id, conversation_id, sender_id, content, created_at")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });

      if (!active) return;

      if (messageError) {
        setError(messageError.message);
        return;
      }

      const fetched = (data || []) as ChatMessage[];

      setMessages((current) => {
        const currentForConversation = current.filter(
          (message) => message.conversation_id === conversationId
        );
        const byId = new Map<string, ChatMessage>();

        [...fetched, ...currentForConversation].forEach((message) => {
          byId.set(message.id, message);
        });

        return [...byId.values()].sort(
          (a, b) =>
            new Date(a.created_at).getTime() -
            new Date(b.created_at).getTime()
        );
      });
    };

    void fetchInitialMessages();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [activeConversation?.id, supabase]);

  // When another student adds this user to a conversation, refresh the
  // conversation list so the new chat appears without a page refresh.
  useEffect(() => {
    if (!user?.id) return;

    const channel = supabase
      .channel(`conversation-members-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversation_members",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void loadData(user.id);
        }
      )
      .subscribe((status, err) => {
        console.info("[Phoenix Innovation Hub] Conversation-list Realtime:", status, err || "");
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("[Phoenix Innovation Hub] Conversation-list Realtime error:", err || status);
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, supabase, loadData]);

  useEffect(() => {
    const log = bottomRef.current?.closest(".pin-chat-log");
    log?.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const startDirect = async (other: Profile) => {
    if (!user || other.id === user.id || starting) return;

    setStarting(true);
    setError("");

    try {
      const {
        data: { user: authenticatedUser },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !authenticatedUser) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      const currentUserId = authenticatedUser.id;
      const directKey = [currentUserId, other.id].sort().join(":");

      const { data: existing, error: findError } = await supabase
        .from("conversations")
        .select("*")
        .eq("type", "direct")
        .eq("direct_key", directKey)
        .maybeSingle();

      if (findError) throw findError;

      let conversation = existing as Conversation | null;

      if (!conversation) {
        const { data: created, error: createError } = await supabase
          .from("conversations")
          .insert({
            type: "direct",
            project_id: null,
            direct_key: directKey,
            created_by: currentUserId,
          })
          .select("*")
          .single();

        if (createError) throw createError;

        conversation = created as Conversation;

        const { error: memberError } = await supabase
          .from("conversation_members")
          .insert([
            { conversation_id: conversation.id, user_id: currentUserId },
            { conversation_id: conversation.id, user_id: other.id },
          ]);

        if (memberError) throw memberError;
      }

      await loadData(currentUserId);
      setTab("direct");
      setActiveProject(null);
      setActiveConversation(conversation);
    } catch (e: unknown) {
      console.error("Start conversation failed:", e);

      const error = e as {
        message?: string;
        details?: string;
        hint?: string;
        code?: string;
      };

      setError(
        [
          error.message || "Unknown error",
          error.details,
          error.hint,
          error.code ? `Code: ${error.code}` : null,
        ]
          .filter(Boolean)
          .join(" — ")
      );
    } finally {
      setStarting(false);
    }
  };

  const openProjectDiscussion = async (project: Project) => {
    if (!user) {
      setError("Please sign in to open a project discussion.");
      return;
    }

    setError("");
    setStarting(true);

    try {
      const { data: existing, error: findError } = await supabase
        .from("conversations")
        .select("*")
        .eq("type", "project")
        .eq("project_id", project.id)
        .maybeSingle();

      if (findError) throw findError;

      let conversation = existing as Conversation | null;

      if (!conversation) {
        const { data: created, error: createError } = await supabase
          .from("conversations")
          .insert({
            type: "project",
            project_id: project.id,
            created_by: user.id,
          })
          .select("*")
          .single();

        if (createError) {
          const { data: retry } = await supabase
            .from("conversations")
            .select("*")
            .eq("type", "project")
            .eq("project_id", project.id)
            .maybeSingle();

          if (!retry) throw createError;

          conversation = retry as Conversation;
        } else {
          conversation = created as Conversation;
        }
      }

      setActiveConversation(conversation);
      setActiveProject(project);
      setTab("project");
    } catch (e: unknown) {
      console.error("Open project discussion failed:", e);
      const error = e as { message?: string; code?: string };

      setError(
        [error.message || "Could not open this project discussion.", error.code]
          .filter(Boolean)
          .join(" — ")
      );
    } finally {
      setStarting(false);
    }
  };

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();

    if (
      !user ||
      !activeConversation ||
      !draft.trim() ||
      sending
    ) {
      return;
    }

    setSending(true);
    setError("");

    const content = draft.trim();

    const { error: sendError } = await supabase.from("messages").insert({
      conversation_id: activeConversation.id,
      sender_id: user.id,
      content,
    });

    if (sendError) {
      setError(sendError.message);
    } else {
      setDraft("");
      await loadMessages(activeConversation.id);
    }

    setSending(false);
  };

  const visiblePeople = profiles.filter((profile) => {
    if (profile.id === user?.id) return false;

    const term = search.toLowerCase();

    return (
      !term ||
      `${profile.full_name || ""} ${profile.username}`
        .toLowerCase()
        .includes(term)
    );
  });

  const visibleProjects = projects.filter((project) =>
    !search ||
    project.title.toLowerCase().includes(search.toLowerCase())
  );

  const directConversations = conversations.filter(
    (conversation) => conversation.type !== "project"
  );

  const projectConversations = conversations.filter(
    (conversation) => conversation.type === "project"
  );

  const activeTitle =
    (activeConversation?.type === "group" && activeConversation.name) ||
    activeProject?.title ||
    (activeConversation
      ? (members[activeConversation.id] || []).find(
          (person) => person.id !== user?.id
        )?.full_name ||
        (members[activeConversation.id] || []).find(
          (person) => person.id !== user?.id
        )?.username ||
        "Conversation"
      : "Choose a conversation");

  return (
    <main
      className="pin-adapt pin-chat min-h-screen bg-[var(--dash-bg)] text-[var(--dash-text)]"
    >
      <div className="pin-chat-wrap mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-7">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            

            <h1 className="mt-3 text-3xl font-black tracking-tight">
              Your conversations
              <span className="text-orange-300">.</span>
            </h1>

            <p className="mt-1 text-sm text-slate-400">
              Meet builders, exchange ideas, and make things together.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-[var(--dash-border)] bg-white/[0.04] px-3 py-2 text-xs text-slate-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Phoenix Innovation Hub community
          </div>
        </header>

        {error && (
          <div className="mb-4 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <section className={`${shown ? "has-project " : ""}pin-chat-grid grid min-h-[680px] overflow-hidden rounded-3xl border border-[var(--dash-border)] bg-[var(--dash-panel)] shadow-2xl shadow-black/20 lg:grid-cols-[340px_minmax(0,1fr)]`}>
          <aside className="pin-chat-side border-b border-[var(--dash-border)] lg:border-b-0 lg:border-r">
            <div className="border-b border-[var(--dash-border)] p-4">
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-black/20 p-1">
                <button
                  onClick={() => {
                    setTab("direct");
                    setActiveConversation(null);
                    setActiveProject(null);
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-bold ${
                    tab === "direct"
                      ? "bg-red-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <MessageCircle className="mr-1 inline" size={14} />
                  Messages
                <Badge n={Object.values(unread).reduce((a, b) => a + b, 0)} />
              </button>

                <button
                  onClick={() => {
                    setTab("project");
                    setActiveConversation(null);
                    setActiveProject(null);
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-bold ${
                    tab === "project"
                      ? "bg-orange-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <MessagesSquare className="mr-1 inline" size={14} />
                  Discussions
                </button>
              </div>

              <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--dash-border)] bg-black/20 px-3">
                <Search size={15} className="text-slate-500" />

                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    tab === "direct"
                      ? "Find a student..."
                      : "Find a project..."
                  }
                  className="w-full bg-transparent py-3 text-sm outline-none placeholder:text-slate-500"
                />
              </div>
            </div>

            <div className="pin-chat-list max-h-[560px] space-y-1 overflow-y-auto p-2">
              {loading ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  <Loader2 className="mx-auto mb-2 animate-spin" />
                  Loading conversations...
                </div>
              ) : tab === "direct" ? (
                <>
                  <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">
                    Start a conversation
                  </p>

                  {visiblePeople.slice(0, 30).map((person) => (
                    <button
                      key={person.id}
                      onClick={() => startDirect(person)}
                      disabled={starting}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-white/[0.05] disabled:opacity-50"
                    >
                      {person.avatar_url ? (
                        <img
                          src={person.avatar_url}
                          alt=""
                          className="h-9 w-9 rounded-full object-cover"
                        />
                      ) : (
                        <span className="grid h-9 w-9 place-items-center rounded-full bg-red-500/20 text-sm font-bold text-red-200">
                          {initials(person.username)}
                        </span>
                      )}

                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">
                          {person.full_name || person.username}
                        </span>
                        <span className="text-xs text-slate-500">
                          @{person.username}
                        </span>
                      </span>

                      <Plus size={15} className="text-slate-500" />
                    </button>
                  ))}

                  <div className="my-2 border-t border-white/[0.07]" />

                  <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">
                    Your chats
                  </p>

                  <NewGroup supabase={supabase} people={profiles.filter((p) => p.id !== user?.id)} onCreated={async (id) => {
                    if (!user) return;
                    await loadData(user.id);
                    const { data } = await supabase.from("conversations").select("*").eq("id", id).single();
                    setActiveProject(null);
                    setActiveConversation(data as Conversation);
                  }} />
                  {directConversations.map((conversation) => {
                    const other = conversation.type === "group"
                      ? { full_name: conversation.name || "Group", username: "group", avatar_url: null }
                      : (members[conversation.id] || []).find((person) => person.id !== user?.id);

                    return (
                      <button
                        key={conversation.id}
                        onClick={() => {
                          setActiveConversation(conversation);
                          setActiveProject(null);
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left ${
                          activeConversation?.id === conversation.id
                            ? "bg-red-500/15"
                            : "hover:bg-white/[0.05]"
                        }`}
                      >
                        <span className="grid h-9 w-9 place-items-center rounded-full bg-red-500/15 text-red-300">
                          {initials(other?.username || "C")}
                        </span>

                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                          {other?.full_name || other?.username || "Student"}
                        </span>
                        <Badge n={unread[conversation.id]} />
                      </button>
                    );
                  })}

                  {!directConversations.length && (
                    <p className="px-3 py-2 text-xs text-slate-500">
                      Your conversations will appear here.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">
                    Project spaces
                  </p>

                  {visibleProjects.slice(0, 50).map((project) => {
                    const conversation = projectConversations.find(
                      (item) => item.project_id === project.id
                    );

                    return (
                      <button
                        key={project.id}
                        onClick={() => openProjectDiscussion(project)}
                        disabled={starting}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${
                          activeProject?.id === project.id
                            ? "bg-orange-500/10"
                            : "hover:bg-white/[0.05]"
                        }`}
                      >
                        <span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-500/10 text-orange-300">
                          <Hash size={17} />
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">
                            {project.title}
                          </span>
                          <span className="text-xs text-slate-500">
                            {conversation
                              ? "Open discussion"
                              : "Start discussion"}
                          </span>
                        </span>

                        <ArrowUpRight
                          size={14}
                          className="text-slate-500"
                        />
                      </button>
                    );
                  })}

                  {!visibleProjects.length && (
                    <p className="px-3 py-2 text-xs text-slate-500">
                      No projects found.
                    </p>
                  )}
                </>
              )}
            </div>
          </aside>

          <div className="pin-chat-col flex min-h-[560px] flex-col">
            <div className="flex items-center gap-3 border-b border-[var(--dash-border)] px-5 py-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-red-500/20 to-orange-500/20 text-orange-300">
                {activeProject ? (
                  <Hash size={19} />
                ) : (
                  <MessageCircle size={19} />
                )}
              </span>

              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold">
                  {activeTitle}
                </h2>

                <p className="text-xs text-slate-500">
                  {activeProject
                    ? "Public project discussion"
                    : activeConversation
                      ? "Private conversation"
                      : "Select a student or project to get started"}
                </p>
                {activeConversation && (
                  <p className="mt-1 text-[10px] text-slate-500" aria-live="polite">
                    {realtimeStatus === "SUBSCRIBED" ? "Live" : realtimeStatus === "connecting" ? "Connecting…" : "Live updates paused. Refresh to retry."}
                  </p>
                )}
              </div>

              {activeProject && (
                <a
                  href={`/project/${activeProject.id}`}
                  className="ml-auto text-xs font-semibold text-orange-300 hover:text-orange-200"
                >
                  View project ↗
                </a>
              )}
            </div>

            <div className="pin-chat-log flex-1 space-y-4 overflow-y-auto p-5">
              {!activeConversation ? (
                <div className="flex h-full min-h-[380px] flex-col items-center justify-center text-center">
                  <div className="grid h-16 w-16 place-items-center rounded-2xl bg-red-500/10 text-red-300">
                    <MessagesSquare size={28} />
                  </div>

                  <h3 className="mt-5 text-lg font-bold">
                    Good ideas start with a conversation.
                  </h3>

                  <p className="mt-2 max-w-sm text-sm leading-6 text-slate-400">
                    Choose a student to send a private message, or open a
                    project discussion to talk with the community.
                  </p>
                </div>
              ) : messages.length ? (
                messages.map((message) => {
                  const mine = message.sender_id === user?.id;

                  const sender = profiles.find(
                    (profile) => profile.id === message.sender_id
                  );

                  return (
                    <div
                      key={message.id}
                      className={`flex ${
                        mine ? "justify-end" : "justify-start"
                      }`}
                    >
                      <div
                        className={`max-w-[min(80%,560px)] rounded-2xl px-4 py-3 ${
                          mine
                            ? "bg-red-600 text-white"
                            : "border border-[var(--dash-border)] bg-white/[0.05] text-[var(--dash-text)]"
                        }`}
                      >
                        {!mine && activeProject && (
                          <p className="mb-1 text-[10px] font-bold text-orange-300">
                            {sender?.full_name ||
                              sender?.username ||
                              "Builder"}
                          </p>
                        )}

                        <p className="whitespace-pre-wrap break-words text-sm leading-6">
                          {activeConversation?.type === "group" && message.sender_id !== user?.id && <small className="pin-sender">{profiles.find((p) => p.id === message.sender_id)?.username}</small>}
                          <MessageBody content={message.content} projects={projects} onOpen={(id) => setPreview({ chat: message.conversation_id, id })} />
                        </p>

                        <p
                          className={`mt-1 text-right text-[10px] ${
                            mine ? "text-white/60" : "text-slate-500"
                          }`}
                        >
                          {new Date(
                            message.created_at
                          ).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="flex h-full min-h-[380px] items-center justify-center text-center text-sm text-slate-500">
                  No messages yet. Say hello! 👋
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            <ShareProject projects={projects} disabled={!activeConversation || !user} onShare={async (content) => {
              if (!user || !activeConversation) return;
              const { error: shareError } = await supabase.from("messages").insert({ conversation_id: activeConversation.id, sender_id: user.id, content });
              if (shareError) setError(shareError.message);
              else await loadMessages(activeConversation.id);
            }} />
            <form
              onSubmit={sendMessage}
              className="border-t border-[var(--dash-border)] p-4"
            >
              <div className="flex items-end gap-2 rounded-2xl border border-[var(--dash-border)] bg-black/20 p-2">
                <textarea
                  aria-label="Write a message. Press Enter to send, Shift plus Enter for a new line."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  disabled={!activeConversation}
                  rows={2}
                  maxLength={5000}
                  placeholder={
                    activeConversation
                      ? "Write a message..."
                      : "Choose a conversation first"
                  }
                  className="max-h-32 min-h-12 flex-1 resize-y bg-transparent px-3 py-2 text-sm outline-none placeholder:text-slate-600 disabled:cursor-not-allowed"
                />

                <button
                  type="submit"
                  disabled={
                    !activeConversation || !draft.trim() || sending
                  }
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-red-600 to-amber-600 text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Send message"
                >
                  {sending ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Send size={17} />
                  )}
                </button>
              </div>

              <p className="mt-2 text-[10px] text-slate-600">
                Be kind. Keep it constructive. Messages are limited to 5,000
                characters.
              </p>
            </form>
          </div>
          {shown && <ProjectPane id={shown} onClose={() => setPreview(null)} />}
        </section>
        {activeConversation && <ChatDetails key={activeConversation.id} messages={messages.filter((m) => m.conversation_id === activeConversation.id)} people={profiles} projects={projects} onOpen={(id) => {
          setPreview({ chat: activeConversation.id, id });
          document.querySelector(".pin-chat-grid")?.scrollIntoView({ behavior: "smooth" });
        }} />}
      </div>
    </main>
  );
}
