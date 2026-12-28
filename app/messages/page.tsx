
"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { Badge, ChatDetails, ChatList, Suggestions, MessageBody, NewGroup, ProjectPane, ShareProject, useUnread } from "./extras";
import { ChatMenu, useChatState } from "./controls";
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
  const [info, setInfo] = useState(false);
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

  const handledLink = useRef(false);
  const [suggest, setSuggest] = useState(false);
  const [preview, setPreview] = useState<{ chat: string; id: string } | null>(null);
  const [version, setVersion] = useState(0);
  const chatState = useChatState(supabase, user?.id, activeConversation?.id, version);
  const visibleMessages = messages.filter((m) => m.created_at > (chatState[m.conversation_id]?.cleared_at || ""));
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
      }

      // Also repairs a chat whose members failed to save the first time.
      const { data: members, error: readError } = await supabase
        .from("conversation_members")
        .select("user_id")
        .eq("conversation_id", conversation.id);

      if (readError) throw readError;

      const missing = [currentUserId, other.id].filter((id) => !members?.some((m) => m.user_id === id));

      if (missing.length) {
        const { error: memberError } = await supabase
          .from("conversation_members")
          .insert(missing.map((id) => ({ conversation_id: conversation!.id, user_id: id })));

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
  // Opened from a "Message" button: /messages?with=<user id> starts that chat.
  useEffect(() => {
    const target = new URLSearchParams(window.location.search).get("with");
    if (!target || !user || handledLink.current) return;
    const person = profiles.find((p) => p.id === target);
    if (!person) return;
    handledLink.current = true;
    window.history.replaceState(null, "", "/messages");
    void startDirect(person);
  });


  // Opened from a notification: /messages?chat=<conversation id>.
  const handledChat = useRef(false);
  useEffect(() => {
    const target = new URLSearchParams(window.location.search).get("chat");
    if (!target || !user || loading || handledChat.current) return;
    handledChat.current = true;
    window.history.replaceState(null, "", "/messages");
    void supabase.from("conversations").select("*").eq("id", target).maybeSingle().then(({ data }) => {
      const conversation = data as Conversation | null;
      if (!conversation) return;
      const project = projects.find((p) => p.id === conversation.project_id) || null;
      setActiveProject(conversation.type === "project" ? project : null);
      setTab(conversation.type === "project" ? "project" : "direct");
      setActiveConversation(conversation);
    });
  }, [supabase, user, loading, projects]);

  // On wide screens, open straight to the chat with the newest message.
  const openedLatest = useRef(false);
  useEffect(() => {
    if (!user || loading || openedLatest.current || !conversations.length) return;
    openedLatest.current = true;
    const query = new URLSearchParams(window.location.search);
    if (query.has("chat") || query.has("with") || !window.matchMedia("(min-width: 1024px)").matches) return;
    const ids = conversations.filter((c) => c.type !== "project").map((c) => c.id);
    void supabase.from("messages").select("conversation_id").in("conversation_id", ids).order("created_at", { ascending: false }).limit(1).maybeSingle().then(({ data }) => {
      const latest = conversations.find((c) => c.id === data?.conversation_id);
      if (latest) setActiveConversation((current) => current || latest);
    });
  }, [supabase, user, loading, conversations]);

  // The chat fills whatever is left under the top bar, which is only there when the sidebar is closed.
  useEffect(() => {
    const grid = document.querySelector<HTMLElement>(".pin-chat-grid");
    if (!grid) return;
    const fit = () => grid.style.setProperty("--chat-top", `${Math.round(grid.getBoundingClientRect().top + window.scrollY)}px`);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [error]);

  // Lets the notification runtime stay quiet for the chat you are reading.
  useEffect(() => {
    const root = document.documentElement;
    if (activeConversation?.id) root.dataset.activeChat = activeConversation.id;
    return () => { delete root.dataset.activeChat; };
  }, [activeConversation?.id]);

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
        <h1 className="sr-only">Messages</h1>

        {error && (
          <div className="mb-4 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <section className={`${activeConversation ? "has-chat " : ""}${shown ? "has-project " : info && activeConversation ? "has-side " : activeConversation?.type === "direct" ? "has-side " : ""}pin-chat-grid grid min-h-[680px] overflow-hidden rounded-3xl border border-[var(--dash-border)] bg-[var(--dash-panel)] shadow-2xl shadow-black/20 lg:grid-cols-[340px_minmax(0,1fr)]`}>
          <aside onBlur={(e) => { if (!e.relatedTarget?.closest(".pin-suggest, input")) setSuggest(false); }} className="pin-chat-side border-b border-[var(--dash-border)] lg:border-b-0 lg:border-r">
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
                  onChange={(e) => { setSearch(e.target.value); setSuggest(true); }}
                  onFocus={() => setSuggest(true)}
                  onKeyDown={(e) => { if (e.key === "Escape") setSuggest(false); }}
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
              {suggest && tab === "direct" && <Suggestions people={visiblePeople} onPick={(person) => {
                setSuggest(false);
                setSearch("");
                void startDirect(person);
              }} />}

              {loading ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  <Loader2 className="mx-auto mb-2 animate-spin" />
                  Loading conversations...
                </div>
              ) : tab === "direct" ? (
                <>
                  {([["Your chats", "direct", "Search a student above to start chatting."], ["Groups", "group", "No groups yet."]] as const).map(([title, type, empty]) => {
                    const rows = conversations.filter((c) => c.type === type && (!chatState[c.id]?.hidden || unread[c.id] || c.id === activeConversation?.id)).map((c) => {
                      const other = (members[c.id] || []).find((person) => person.id !== user?.id);
                      return { id: c.id, name: type === "group" ? c.name || "Group" : other?.full_name || other?.username || "Conversation", url: type === "group" ? null : other?.avatar_url };
                    });
                    return (
                      <ChatList key={type} title={title} empty={empty} rows={rows} activeId={activeConversation?.id} unread={unread} onOpen={(id) => {
                        setActiveConversation(conversations.find((c) => c.id === id) || null);
                        setActiveProject(null);
                      }}>
                        {type === "group" && <NewGroup supabase={supabase} people={profiles.filter((p) => p.id !== user?.id)} onCreated={async (id) => {
                    if (!user) return;
                    await loadData(user.id);
                    const { data } = await supabase.from("conversations").select("*").eq("id", id).single();
                    setActiveProject(null);
                    setActiveConversation(data as Conversation);
                  }} />}
                      </ChatList>
                    );
                  })}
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
            {activeConversation && user && (
              <ChatMenu key={activeConversation.id} supabase={supabase} chat={activeConversation} userId={user.id} people={profiles} onDone={async (close) => {
                setVersion((v) => v + 1);
                if (close) setActiveConversation(null);
                await loadData(user.id);
                if (!close) {
                  const { data } = await supabase.from("conversations").select("*").eq("id", activeConversation.id).maybeSingle();
                  if (data) setActiveConversation(data as Conversation);
                }
              }} />
            )}
            <div className="flex items-center gap-3 border-b border-[var(--dash-border)] px-5 py-4">
              {activeConversation && <button type="button" className="dc-back" aria-label="Back to chats" onClick={() => { setActiveConversation(null); setActiveProject(null); setInfo(false); }}>←</button>}
              <span className="dc-hash grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-red-500/20 to-orange-500/20 text-orange-300">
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
                      ? (activeConversation?.type === "group" ? "Group chat" : "Private conversation")
                      : "Select a student or project to get started"}
                </p>
                {activeConversation && (
                  <p className="mt-1 text-[10px] text-slate-500" aria-live="polite">
                    {realtimeStatus === "SUBSCRIBED" ? "Live" : realtimeStatus === "connecting" ? "Connecting…" : "Live updates paused. Refresh to retry."}
                  </p>
                )}
              </div>

              {activeConversation && <button type="button" className="dc-info" aria-pressed={info} onClick={() => { setPreview(null); setInfo(!info); }}>Details</button>}
              {activeProject && (
                <a
                  href={`/project/${activeProject.id}`}
                  aria-label="View project"
                  className="text-xs font-semibold text-orange-300 hover:text-orange-200"
                >
                  <span className="dc-wide">View project </span>↗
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
              ) : visibleMessages.length ? (
                visibleMessages.map((message, index) => {
                  const sender = profiles.find((p) => p.id === message.sender_id);
                  const name = sender?.full_name || sender?.username || "Builder";
                  const sent = new Date(message.created_at);
                  const before = visibleMessages[index - 1];
                  const newDay = !before || new Date(before.created_at).toDateString() !== sent.toDateString();
                  const joined = !newDay && before.sender_id === message.sender_id && sent.getTime() - new Date(before.created_at).getTime() < 7 * 60000;
                  const time = sent.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
                  return (
                    <Fragment key={message.id}>
                      {newDay && <div className="dc-day"><span>{sent.toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" })}</span></div>}
                      <div className={joined ? "dc-msg joined" : "dc-msg"}>
                        {joined ? <time className="dc-gutter">{time.replace(/\s?[ap]\.?m\.?$/i, "")}</time> : <span className="dc-face">{sender?.avatar_url ? <img src={sender.avatar_url} alt="" /> : name[0].toUpperCase()}</span>}
                        <div className="dc-text">
                          {!joined && <p><strong>{name}</strong> <time>{sent.toLocaleDateString([], { day: "2-digit", month: "2-digit", year: "numeric" })} {time}</time></p>}
                          <div className="whitespace-pre-wrap break-words"><MessageBody content={message.content} projects={projects} onOpen={(id) => setPreview({ chat: message.conversation_id, id })} /></div>
                        </div>
                      </div>
                    </Fragment>
                  );
                })
              ) : (
                <div className="flex h-full min-h-[380px] items-center justify-center text-center text-sm text-slate-500">
                  No messages yet. Say hello! 👋
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {activeConversation && <>
            <ShareProject projects={projects} disabled={!activeConversation || !user} onShare={async (content) => {
              if (!user || !activeConversation) return;
              const { error: shareError } = await supabase.from("messages").insert({ conversation_id: activeConversation.id, sender_id: user.id, content });
              if (shareError) setError(shareError.message);
              else await loadMessages(activeConversation.id);
            }} />
            <form
              onSubmit={sendMessage}
              className="dc-form"
            >
              <div className="dc-composer">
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
                  rows={1}
                  maxLength={5000}
                  placeholder={
                    activeConversation
                      ? `Message ${activeConversation.type === "direct" ? "@" : ""}${activeTitle}`
                      : "Choose a conversation first"
                  }
                  className="max-h-32 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-sm outline-none placeholder:text-slate-600 disabled:cursor-not-allowed"
                />

                <button
                  type="submit"
                  disabled={
                    !activeConversation || !draft.trim() || sending
                  }
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#5865f2] text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Send message"
                >
                  {sending ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Send size={17} />
                  )}
                </button>
              </div>

            </form>
            </>}
          </div>
          {!shown && activeConversation && info && (
            <aside className="dc-side info" aria-label="Chat details">
              <div className="dc-side-head"><strong>Details</strong><button type="button" onClick={() => setInfo(false)} aria-label="Close details">✕</button></div>
              <ChatDetails key={activeConversation.id} messages={visibleMessages.filter((m) => m.conversation_id === activeConversation.id)} people={profiles} projects={projects} onOpen={(id) => { setInfo(false); setPreview({ chat: activeConversation.id, id }); }} />
            </aside>
          )}
          {!shown && !info && activeConversation?.type === "direct" && (() => {
            const other = (members[activeConversation.id] || []).find((p) => p.id !== user?.id);
            return other ? <aside className="dc-side profile">
              <div className="dc-banner" />
              <span className="dc-face big">{other.avatar_url ? <img src={other.avatar_url} alt="" /> : (other.full_name || other.username || "?")[0].toUpperCase()}</span>
              <h3>{other.full_name || other.username}</h3>
              <p>@{other.username}</p>
              <a href={`/profile/${encodeURIComponent(other.username)}`}>View full profile</a>
            </aside> : null;
          })()}
          {shown && <ProjectPane id={shown} onClose={() => setPreview(null)} />}
        </section>
      </div>
    </main>
  );
}
