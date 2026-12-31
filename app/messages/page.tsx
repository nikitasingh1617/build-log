
"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  Hash,
  Loader2,
  MessageCircle,
  MessagesSquare,
  Plus,
  Search,
  Send,
  MoreHorizontal,
  Reply as ReplyIcon,
  SmilePlus,
  Pin as PinIcon,
  Pencil,
  Trash2,
  Phone,
  Video,
} from "lucide-react";
import { Badge, ChatDetails, ChatList, Suggestions, MessageBody, NewGroup, ProjectPane, ShareProject, VoiceMessagePlayer, useUnread } from "./extras";
import { ChatMenu, useChatState } from "./controls";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useConfirm } from "@/app/components/ConfirmProvider";
import { useGlobalPresence } from "@/app/components/GlobalPresence";
import { useGlobalCalls } from "@/app/components/GlobalCalls";

type Profile = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  bio?: string | null;
  github_username?: string | null;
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

type ChatAttachment = { path: string; name: string; type: string; size: number; url?: string };
type ChatMediaPreview = { url: string; type: "image" | "video"; name: string };
const attachmentKind = (attachment: ChatAttachment): "image" | "video" | "audio" | "file" => {
  const type = (attachment.type || "").toLowerCase();
  const name = (attachment.name || "").toLowerCase();
  if (type.startsWith("image/") || /\\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(name)) return "image";
  if (type.startsWith("video/") || /\\.(mp4|webm|mov|m4v|ogv)$/i.test(name)) return "video";
  if (type.startsWith("audio/") || /\\.(mp3|wav|ogg|m4a|aac|opus)$/i.test(name)) return "audio";
  return "file";
};
type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  reply_to?: string | null;
  edited_at?: string | null;
  reactions?: { user_id: string; emoji: string }[];
  pins?: { message_id: string; pinned_by: string; created_at?: string }[];
  attachments?: ChatAttachment[];
};

const initials = (name: string) =>
  (name || "?").trim().slice(0, 1).toUpperCase();

export default function MessagesPage() {
  const { confirm } = useConfirm();
  const { onlineUserIds } = useGlobalPresence();
  const { startCall, busy: callBusy } = useGlobalCalls();
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const emojiButtonRef = useRef<HTMLButtonElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const [emojiPosition, setEmojiPosition] = useState<{ left: number; top: number } | null>(null);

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
  // Shared projects open beside the active conversation in the same workspace.
  const [preview, setPreview] = useState<{ chat: string; id: string } | null>(null);
  // Project preview starts at one quarter of the workspace; the divider can resize it.
  const [projectRatio, setProjectRatio] = useState(25);
  const [projectExpanded, setProjectExpanded] = useState(false);
  const [profileWidth, setProfileWidth] = useState(236);
  const [listWidth, setListWidth] = useState(280);
  const [tab, setTab] = useState<"direct" | "project">("direct");
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [messageSearch, setMessageSearch] = useState("");
  const [pinnedExpanded, setPinnedExpanded] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState("");
  const [typing, setTyping] = useState(false);
  const [queuedAttachments, setQueuedAttachments] = useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingPaused, setRecordingPaused] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceDraft, setVoiceDraft] = useState<Blob | null>(null);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState<string | null>(null);
  const [mediaPreview, setMediaPreview] = useState<ChatMediaPreview | null>(null);
  const [micPromptOpen, setMicPromptOpen] = useState(false);
  const [micPromptError, setMicPromptError] = useState("");
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const discardRecording = useRef(false);
  const recordingChunks = useRef<Blob[]>([]);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const presenceChannel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const [sending, setSending] = useState(false);
  const [pinningMessage, setPinningMessage] = useState<string | null>(null);
  const [reactionMenuMessage, setReactionMenuMessage] = useState<string | null>(null);
  const [actionMenuMessage, setActionMenuMessage] = useState<string | null>(null);
  const messageActionMenuRef = useRef<HTMLDivElement>(null);
  const reactionLocks = useRef<Set<string>>(new Set());
  const messageLoadVersion = useRef(new Map<string, number>());
  const [starting, setStarting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [realtimeStatus, setRealtimeStatus] = useState("idle");
  const [blockedPeer, setBlockedPeer] = useState(false);

  useEffect(() => {
    if (!recording || recordingPaused) return;
    const timer = window.setInterval(() => setRecordingSeconds((seconds) => seconds + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording, recordingPaused]);

  useEffect(() => () => {
    if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
  }, [voicePreviewUrl]);

  useEffect(() => {
    if (!mediaPreview) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMediaPreview(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mediaPreview]);

  // Conversation-scoped composer state must never leak into another DM/group.
  // In particular, reply_to and attachment paths belong to one conversation;
  // carrying them across chats makes otherwise-valid sends fail in Supabase.
  useEffect(() => {
    setReplyTo(null);
    setEditingMessage(null);
    setDraft("");
    setMessageSearch("");
    setQueuedAttachments([]);
    setVoicePreviewUrl(null);
    setVoiceDraft(null);
    setRecording(false);
    setRecordingPaused(false);
    setRecordingSeconds(0);
    setEmojiOpen(false);
    setReactionMenuMessage(null);
    setActionMenuMessage(null);
    if (mediaRecorder.current && mediaRecorder.current.state !== "inactive") {
      discardRecording.current = true;
      mediaRecorder.current.stop();
    }
  }, [activeConversation?.id]);

  useEffect(() => {
    if (!emojiOpen) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (emojiButtonRef.current?.contains(target) || emojiPickerRef.current?.contains(target)) return;
      setEmojiOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setEmojiOpen(false); };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [emojiOpen]);

  useEffect(() => {
    if (!actionMenuMessage) return;
    const closeMenu = (event: PointerEvent) => {
      if (!messageActionMenuRef.current?.contains(event.target as Node)) {
        setActionMenuMessage(null);
        setReactionMenuMessage(null);
      }
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActionMenuMessage(null);
        setReactionMenuMessage(null);
      }
    };
    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [actionMenuMessage]);

  const toggleEmojiPicker = () => {
    if (emojiOpen) { setEmojiOpen(false); return; }
    const rect = emojiButtonRef.current?.getBoundingClientRect();
    if (rect) {
      const width = 248;
      setEmojiPosition({
        left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
        top: Math.max(12, rect.top - 270),
      });
    }
    setEmojiOpen(true);
  };

  const handledLink = useRef(false);
  const [suggest, setSuggest] = useState(false);
  const [version, setVersion] = useState(0);
  const chatState = useChatState(supabase, user?.id, activeConversation?.id, version);
  // Never let another conversation's cached messages leak into the active thread.
  // Messages stay cached per conversation so switching chats remains instant.
  const visibleMessages = messages.filter((m) =>
    m.conversation_id === activeConversation?.id &&
    m.created_at > (chatState[m.conversation_id]?.cleared_at || "")
  );
  const searchedMessages = messageSearch.trim()
    ? visibleMessages.filter((m) => m.content.toLowerCase().includes(messageSearch.trim().toLowerCase()))
    : visibleMessages;
  const pinnedMessages = visibleMessages
    .filter((m) => m.pins?.length)
    .sort((a, b) => {
      const ap = (a.pins?.[0] as { created_at?: string } | undefined)?.created_at || a.created_at;
      const bp = (b.pins?.[0] as { created_at?: string } | undefined)?.created_at || b.created_at;
      return new Date(bp).getTime() - new Date(ap).getTime();
    })
    .slice(0, 3);
  const unread = useUnread(supabase, user?.id, activeConversation?.id, messages.length);

  const loadMessages = useCallback(
    async (conversationId: string) => {
      const requestVersion = (messageLoadVersion.current.get(conversationId) || 0) + 1;
      messageLoadVersion.current.set(conversationId, requestVersion);
      const { data, error: messageError } = await supabase
        .from("messages")
        .select("id, conversation_id, sender_id, content, created_at, reply_to, edited_at, reactions:message_reactions(user_id, emoji), attachments")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });

      if (messageError) {
        setError(messageError.message);
        return;
      }

      const fetched = (data || []) as ChatMessage[];
      // Fetch pins independently instead of relying on PostgREST's nested relation
      // embedding. This keeps the pinned state reliable across existing schemas.
      const { data: pinRows, error: pinReadError } = await supabase
        .from("message_pins")
        .select("message_id, pinned_by, created_at")
        .eq("conversation_id", conversationId);
      if (pinReadError) {
        setError(`Could not load pinned messages: ${pinReadError.message}`);
      }
      const pinsByMessage = new Map<string, { message_id: string; pinned_by: string; created_at?: string }[]>();
      (pinRows || []).forEach((pin) => {
        const rows = pinsByMessage.get(pin.message_id) || [];
        rows.push({ message_id: pin.message_id, pinned_by: pin.pinned_by });
        pinsByMessage.set(pin.message_id, rows);
      });
      fetched.forEach((message) => {
        message.pins = pinsByMessage.get(message.id) || [];
      });
      await Promise.all(fetched.map(async (message) => {
        message.attachments = await Promise.all((message.attachments || []).map(async (attachment) => {
          const { data: signed } = await supabase.storage.from("chat-attachments").createSignedUrl(attachment.path, 60 * 60);
          return { ...attachment, url: signed?.signedUrl };
        }));
      }));
      if (messageLoadVersion.current.get(conversationId) !== requestVersion) return;
      setMessages((current) => [
        ...current.filter((message) => message.conversation_id !== conversationId),
        ...fetched,
      ].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()));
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
            .select("id, username, full_name, avatar_url, bio, github_username")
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

  // Keep the direct-message composer in sync with the authoritative block row.
  // A blocked chat remains readable, but sends and collaboration shares are disabled.
  useEffect(() => {
    let active = true;
    const other = activeConversation?.type === "direct"
      ? (members[activeConversation.id] || []).find((person) => person.id !== user?.id)
      : null;
    if (!user?.id || !other?.id) { setBlockedPeer(false); return; }
    void supabase.from("blocks").select("blocked_id")
      .eq("blocker_id", user.id).eq("blocked_id", other.id).maybeSingle()
      .then(({ data, error: blockError }) => {
        if (active) setBlockedPeer(!blockError && Boolean(data));
      });
    return () => { active = false; };
  }, [activeConversation?.id, activeConversation?.type, members, user?.id, version, supabase]);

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
          event: "*",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          // Reload the complete row after inserts, edits and deletes. A thin
          // realtime payload omits attachments/reactions/pins and made those
          // features appear to randomly disappear until a manual refresh.
          if (active) void loadMessages(conversationId);
        }
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "message_reactions" }, () => {
        if (active) void loadMessages(conversationId);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "message_pins" }, () => {
        if (active) void loadMessages(conversationId);
      })
      .subscribe((status, err) => {
        console.info("[Phoenix Innovation Hub] Messages Realtime:", status, err || "");
        if (active) setRealtimeStatus(status);
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("[Phoenix Innovation Hub] Messages Realtime error:", err || status);
        }
      });

    void loadMessages(conversationId);

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [activeConversation?.id, supabase, loadMessages]);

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
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setQuickOpen(true);
      }
      if (event.key === "Escape") { setQuickOpen(false); setQuickQuery(""); }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  // Presence is app-wide: a person remains online while browsing any Phoenix page.
  // Only the typing signal is scoped to the active conversation.
  const onlineMembers = useMemo(() => {
    if (!activeConversation || !user) return 0;
    const participantIds = new Set((members[activeConversation.id] || []).map((member) => member.id));
    const countable = activeConversation.type === "group"
      ? [...onlineUserIds].filter((id) => participantIds.has(id))
      : [...onlineUserIds].filter((id) => id !== user.id && participantIds.has(id));
    return countable.length;
  }, [activeConversation?.id, activeConversation?.type, members, onlineUserIds, user?.id]);

  useEffect(() => {
    if (!activeConversation || !user) { setTyping(false); return; }
    const channel = supabase.channel(`presence-${activeConversation.id}`);
    presenceChannel.current = channel;
    channel.on("broadcast", { event: "typing" }, ({ payload }) => {
      if (payload?.user_id !== user.id) {
        setTyping(true);
        if (typingTimer.current) clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTyping(false), 1800);
      }
    }).subscribe();
    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      presenceChannel.current = null;
      void supabase.removeChannel(channel);
      setTyping(false);
    };
  }, [activeConversation?.id, user?.id, supabase]);

  const broadcastTyping = () => {
    if (!activeConversation || !user) return;
    void presenceChannel.current?.send({
      type: "broadcast", event: "typing", payload: { user_id: user.id },
    });
  };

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
      setInfo(false);
      setPreview(null);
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
      setPreview(null);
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

      setInfo(false);
      setPreview(null);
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

  const uploadAttachment = async (file: File | Blob, preferredName?: string) => {
    if (!user || !activeConversation) return;
    if (file.size > 15 * 1024 * 1024) { setError("Files must be 15 MB or smaller."); return; }
    setUploading(true);
    const originalName = preferredName || (file instanceof File ? file.name : "voice-note.webm");
    const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-90);
    const path = `${activeConversation.id}/${user.id}/${crypto.randomUUID()}-${safeName}`;
    const normalizedType = file.type.split(";")[0] || "application/octet-stream";
    const { error: uploadError } = await supabase.storage.from("chat-attachments").upload(path, file, {
      contentType: normalizedType, upsert: false,
    });
    if (uploadError) setError(uploadError.message);
    else setQueuedAttachments((items) => [...items, { path, name: originalName, type: normalizedType, size: file.size }].slice(0, 5));
    setUploading(false);
  };

  const startVoiceNote = () => {
    // Ask the browser directly from the microphone click. Once the user grants
    // permission, the browser remembers it for this origin; do not show our own
    // permission dialog again on every recording.
    setMicPromptError("");
    void requestMicrophoneAccess();
  };

  const requestMicrophoneAccess = async () => {
    setMicPromptError("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setMicPromptError("Voice notes need a supported browser and a secure HTTPS connection.");
      return;
    }
    try {
      // This runs only after the user presses the in-app Allow microphone button,
      // which lets the browser display its native permission prompt.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorder.current = recorder;
      discardRecording.current = false;
      recordingChunks.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size) recordingChunks.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(recordingChunks.current, { type: recorder.mimeType || "audio/webm" });
        stream.getTracks().forEach((track) => track.stop());
        if (discardRecording.current) {
          discardRecording.current = false;
          recordingChunks.current = [];
          return;
        }
        if (!blob.size) {
          setError("The recording was empty. Please try again.");
          return;
        }
        if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
        setVoicePreviewUrl(URL.createObjectURL(blob));
        setVoiceDraft(blob);
        setRecordingPaused(false);
      };
      recorder.start(250);
      setRecordingSeconds(0);
      setRecordingPaused(false);
      setRecording(true);
      setMicPromptOpen(false);
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      const name = error.name;
      const policy = document as Document & {
        permissionsPolicy?: { allowsFeature: (feature: string) => boolean };
        featurePolicy?: { allowsFeature: (feature: string) => boolean };
      };
      const microphoneAllowedByPage = policy.permissionsPolicy?.allowsFeature("microphone")
        ?? policy.featurePolicy?.allowsFeature("microphone");
      setMicPromptError(name === "NotAllowedError" || name === "PermissionDeniedError"
        ? microphoneAllowedByPage === false
          ? "Phoenix's deployment is blocking microphone access through its Permissions-Policy header. Allow microphone access for this site in the deployment configuration, then redeploy."
          : "Microphone access is blocked for this site or by your operating system. Allow it in the browser's site settings, then choose Try again."
        : name === "NotFoundError"
          ? "No microphone was found. Connect or enable a microphone, then try again."
          : name === "NotReadableError"
            ? "The microphone is already in use or unavailable. Close other apps using it, then try again."
            : `Could not access the microphone (${name || "unknown error"}). Check the connected input device and browser permissions.`);
      if (name === "NotAllowedError" || name === "PermissionDeniedError" || !window.isSecureContext) {
        setMicPromptOpen(true);
      } else {
        setError(name === "NotFoundError" ? "No microphone was found." : "Could not start recording. Check your microphone and try again.");
      }
    }
  };

  const stopVoiceNote = () => {
    if (mediaRecorder.current && mediaRecorder.current.state !== "inactive") mediaRecorder.current.stop();
    setRecording(false);
    setRecordingPaused(false);
  };

  const togglePauseVoiceNote = () => {
    const recorder = mediaRecorder.current;
    if (!recorder) return;
    if (recorder.state === "recording") {
      recorder.pause();
      setRecordingPaused(true);
    } else if (recorder.state === "paused") {
      recorder.resume();
      setRecordingPaused(false);
    }
  };

  const discardVoiceNote = () => {
    discardRecording.current = true;
    if (mediaRecorder.current && mediaRecorder.current.state !== "inactive") {
      mediaRecorder.current.stop();
    }
    if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
    setVoicePreviewUrl(null);
    setVoiceDraft(null);
    setRecording(false);
    setRecordingPaused(false);
    setRecordingSeconds(0);
  };

  const formatRecordingTime = (seconds: number) =>
    `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;

  const applyFormat = (marker: string) => {
    setDraft((current) => current ? `${marker}${current}${marker}` : `${marker}text${marker}`);
    requestAnimationFrame(() => draftRef.current?.focus());
  };

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();

    if (
      !user ||
      !activeConversation ||
      (!draft.trim() && !queuedAttachments.length && !voiceDraft) ||
      blockedPeer || sending
    ) {
      return;
    }

    setSending(true);
    setError("");

    const editing = editingMessage;
    let attachments = [...queuedAttachments];
    let content = draft.trim();

    // Upload a finished voice recording only when the user presses Send.
    // Audio-only messages still need non-empty content for the existing
    // messages_content_check database constraint.
    if (!editing && voiceDraft) {
      if (attachments.length >= 5) {
        setError("A message can contain up to five attachments. Remove one file before sending this voice note.");
        setSending(false);
        return;
      }
      setUploading(true);
      const extension = voiceDraft.type.includes("ogg") ? "ogg" : voiceDraft.type.includes("mp4") ? "m4a" : "webm";
      const mimeType = voiceDraft.type.split(";")[0] || "audio/webm";
      const fileName = `voice-note-${Date.now()}.${extension}`;
      const path = `${activeConversation.id}/${user.id}/${crypto.randomUUID()}-${fileName}`;
      const { error: uploadError } = await supabase.storage.from("chat-attachments").upload(path, voiceDraft, {
        contentType: mimeType,
        upsert: false,
      });
      setUploading(false);
      if (uploadError) {
        setError(`Voice note upload failed: ${uploadError.message}`);
        setSending(false);
        return;
      }
      attachments = [...attachments, { path, name: fileName, type: mimeType, size: voiceDraft.size }];
    }

    // Voice notes keep a short label for the existing audio UI. For
    // image/video/file-only messages, the media itself is the message.
    if (!content && voiceDraft) {
      content = "🎙️ Voice message";
    }

    const { error: sendError } = editing
      ? await supabase.from("messages").update({ content }).eq("id", editing).eq("sender_id", user.id)
      : await supabase.from("messages").insert({
          conversation_id: activeConversation.id,
          sender_id: user.id,
          content,
          reply_to: replyTo?.id || null,
          attachments: attachments.map(({ path, name, type, size }) => ({ path, name, type, size })),
        });

    if (sendError) {
      setError(sendError.message);
    } else {
      setDraft("");
      setReplyTo(null);
      setEditingMessage(null);
      setQueuedAttachments([]);
      if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
      setVoicePreviewUrl(null);
      setVoiceDraft(null);
      setRecordingSeconds(0);
      await loadMessages(activeConversation.id);
    }

    setSending(false);
  };

  const reactToMessage = async (message: ChatMessage, emoji: string) => {
    if (!user) { setError("Sign in to react to messages."); return; }
    const lock = `${message.id}:${emoji}`;
    if (reactionLocks.current.has(lock)) return;
    reactionLocks.current.add(lock);
    setError("");
    try {
      // Read the authoritative row first. The rendered message can be stale when
      // two tabs/devices react at nearly the same time.
      const { data: existing, error: readError } = await supabase
        .from("message_reactions").select("message_id")
        .eq("message_id", message.id).eq("user_id", user.id).eq("emoji", emoji).maybeSingle();
      if (readError) throw readError;
      if (existing) {
        const { error: deleteError } = await supabase.from("message_reactions")
          .delete().eq("message_id", message.id).eq("user_id", user.id).eq("emoji", emoji);
        if (deleteError) throw deleteError;
      } else {
        const { error: insertError } = await supabase.from("message_reactions")
          .upsert({ message_id: message.id, user_id: user.id, emoji },
            { onConflict: "message_id,user_id,emoji", ignoreDuplicates: true });
        if (insertError && insertError.code !== "23505") throw insertError;
      }
      if (activeConversation?.id === message.conversation_id) await loadMessages(message.conversation_id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the reaction.");
    } finally {
      reactionLocks.current.delete(lock);
    }
  };

  const pinMessage = async (message: ChatMessage) => {
    if (!user || !activeConversation || pinningMessage) return;
    const conversationId = activeConversation.id;
    const wasPinned = Boolean(message.pins?.length);
    const currentPinnedCount = visibleMessages.filter((item) => item.pins?.length).length;
    if (!wasPinned && currentPinnedCount >= 3) {
      setError("This conversation already has 3 pinned messages. Unpin one before adding another.");
      return;
    }
    setPinningMessage(message.id);
    setError("");

    // Reflect the action immediately; the database response below confirms it.
    setMessages((current) => current.map((item) => {
      if (item.id !== message.id) return item;
      return {
        ...item,
        pins: wasPinned ? [] : [{ message_id: message.id, pinned_by: user.id }],
      };
    }));

    try {
      if (wasPinned) {
        const { error: actionError } = await supabase
          .from("message_pins")
          .delete()
          .eq("message_id", message.id)
          .eq("conversation_id", conversationId);
        if (actionError) throw actionError;
      } else {
        const { error: actionError } = await supabase
          .from("message_pins")
          .insert({
            message_id: message.id,
            conversation_id: conversationId,
            pinned_by: user.id,
          });
        // A duplicate means the message is already pinned; all other failures
        // (especially RLS / missing migration) must be shown to the user.
        if (actionError && actionError.code !== "23505") throw actionError;
      }

      await loadMessages(conversationId);
    } catch (cause) {
      // Roll back optimistic UI so it never claims a pin was saved when it was not.
      setMessages((current) => current.map((item) => {
        if (item.id !== message.id) return item;
        return {
          ...item,
          pins: wasPinned ? message.pins || [] : [],
        };
      }));
      const detail = cause instanceof Error ? cause.message : "Unknown database error";
      setError(`Could not ${wasPinned ? "unpin" : "pin"} this message: ${detail}. Check that migration 0032_message_pins_repair.sql has been run in Supabase.`);
    } finally {
      setPinningMessage(null);
    }
  };

    const deleteMessage = async (message: ChatMessage) => {
    if (!user || !activeConversation || message.sender_id !== user.id) return;
    if (!(await confirm("Delete this message for everyone in this conversation?", { title: "Delete message", confirmLabel: "Delete message", destructive: true }))) return;
    const { error: actionError } = await supabase.from("messages").delete().eq("id", message.id).eq("sender_id", user.id);
    if (actionError) setError(actionError.message);
    else await loadMessages(activeConversation.id);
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

  const shown = preview && preview.chat === activeConversation?.id ? preview.id : null;

  useEffect(() => {
    setPinnedExpanded(false);
  }, [activeConversation?.id]);

  useEffect(() => {
    if (shown) {
      setProjectRatio(25);
      setProjectExpanded(false);
    } else {
      setProjectExpanded(false);
    }
  }, [shown]);

  return (
    <main
      className="pin-adapt pin-chat min-h-screen bg-[var(--dash-bg)] text-[var(--dash-text)]"
    >
      <div className="pin-chat-wrap mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-7">
        <h1 className="sr-only">Messages</h1>

        {error && (
          <div role="alert" className="pin-chat-error-toast">
            <span>{error}</span>
            <button type="button" aria-label="Dismiss error" onClick={() => setError("")}>×</button>
          </div>
        )}

        <section style={{ "--profile-width": `${profileWidth}px`, "--list-width": `${listWidth}px`, ...(shown ? { "--project-ratio": `${projectRatio}%` } : {}) } as CSSProperties} className={`${activeConversation ? "has-chat " : ""}${activeConversation?.type === "group" ? "has-group " : ""}${shown ? "has-project " : (info || activeConversation?.type === "direct") ? "has-side " : ""}${shown && projectExpanded ? "project-expanded " : ""}pin-chat-grid grid min-h-[680px] overflow-hidden rounded-3xl border border-[var(--dash-border)] bg-[var(--dash-panel)] shadow-2xl shadow-black/20 lg:grid-cols-[340px_minmax(0,1fr)]`}>
          <aside onBlur={(e) => { if (!e.relatedTarget?.closest(".pin-suggest, input")) setSuggest(false); }} className="pin-chat-side border-b border-[var(--dash-border)] lg:border-b-0 lg:border-r">
            <div className="border-b border-[var(--dash-border)] p-4">
              <div className="pin-chat-side-tabs">
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 rounded-xl bg-black/20 p-1">
                <button
                  onClick={() => {
                    setTab("direct");
                    setPreview(null);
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
                    setPreview(null);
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
              </div>

              <button type="button" onClick={() => setQuickOpen(true)} className="mt-3 flex w-full items-center justify-between rounded-lg border border-[var(--dash-border)] px-3 py-2 text-left text-xs text-slate-500 hover:border-orange-400/40">
                <span>Jump to a conversation or person…</span><kbd className="rounded border border-[var(--dash-border)] px-1.5 py-0.5 text-[10px]">Ctrl K</kbd>
              </button>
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
                        setInfo(false);
                        setPreview(null);
                        setActiveConversation(conversations.find((c) => c.id === id) || null);
                        setActiveProject(null);
                      }}>
                        {type === "group" && <NewGroup supabase={supabase} people={profiles.filter((p) => p.id !== user?.id)} onCreated={async (id) => {
                    if (!user) return;
                    await loadData(user.id);
                    const { data } = await supabase.from("conversations").select("*").eq("id", id).single();
                    setInfo(false);
                    setPreview(null);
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

          {!shown && <div
            className="dc-list-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize conversation list"
            aria-valuemin={200}
            aria-valuemax={420}
            aria-valuenow={listWidth}
            tabIndex={0}
            title="Drag to resize the conversation list"
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const grid = event.currentTarget.closest(".pin-chat-grid");
              const bounds = grid?.getBoundingClientRect();
              if (!bounds) return;
              setListWidth(Math.max(200, Math.min(420, Math.round(event.clientX - bounds.left))));
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") { event.preventDefault(); setListWidth((width) => Math.max(200, width - 8)); }
              if (event.key === "ArrowRight") { event.preventDefault(); setListWidth((width) => Math.min(420, width + 8)); }
            }}
          />}

          <div className="pin-chat-col flex min-h-[560px] flex-col">
            <div className="flex items-center gap-3 border-b border-[var(--dash-border)] px-5 py-4">
              {activeConversation && <button type="button" className="dc-back" aria-label="Back to chats" onClick={() => { setActiveConversation(null); setActiveProject(null); setPreview(null); setInfo(false); }}>←</button>}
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
                {activeConversation && <span
                  className={`mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold ${onlineMembers > 0 ? "text-emerald-500" : "text-slate-500"}`}
                  role="status"
                  aria-live="polite"
                >
                  <i className={`h-1.5 w-1.5 rounded-full ${onlineMembers > 0 ? "bg-emerald-500" : "bg-slate-400"}`} />
                  {activeConversation.type === "group"
                    ? (onlineMembers > 0 ? `${onlineMembers} online` : "Offline")
                    : (onlineMembers > 0 ? "Online" : "Offline")}
                </span>}
              </div>

              <div className="dc-header-actions">
                <div className="dc-header-action-row">
                  {activeConversation && user && <div className="dc-call-actions" aria-label="Call controls">
                    <button type="button" title="Start voice call" aria-label="Start voice call" disabled={callBusy} onClick={() => { const people = (members[activeConversation.id] || []).map((person) => ({ id: person.id, name: person.full_name || person.username, avatar: person.avatar_url })); void startCall(activeConversation.id, activeTitle, people, "voice").catch((reason) => setError(reason instanceof Error ? reason.message : "Could not start voice call.")); }}><Phone size={16}/></button>
                    {activeConversation.type === "direct" && <button type="button" title="Start video call" aria-label="Start video call" disabled={callBusy} onClick={() => { const people = (members[activeConversation.id] || []).map((person) => ({ id: person.id, name: person.full_name || person.username, avatar: person.avatar_url })); void startCall(activeConversation.id, activeTitle, people, "video").catch((reason) => setError(reason instanceof Error ? reason.message : "Could not start video call.")); }}><Video size={16}/></button>}
                  </div>}
                  {activeConversation && <button type="button" className="dc-info" aria-pressed={info} onClick={() => { setPreview(null); setInfo((open) => !open); }}>Details</button>}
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
                </div>
                {activeProject && (
                  <a href={`/project/${activeProject.id}`} aria-label="View project" className="dc-view-project">
                    View project <ArrowUpRight size={12} />
                  </a>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 border-b border-[var(--dash-border)] px-4 py-2">
              <Search size={14} className="text-slate-500" />
              <input value={messageSearch} onChange={(e) => setMessageSearch(e.target.value)} placeholder="Search messages in this conversation…" className="min-w-0 flex-1 bg-transparent py-1 text-xs outline-none placeholder:text-slate-500" aria-label="Search messages in conversation" />
              {messageSearch && <button type="button" onClick={() => setMessageSearch("")} className="text-xs text-slate-400">Clear</button>}
            </div>
            {pinnedMessages.length > 0 && <section className={`dc-pinned-compact mx-4 mt-2 ${pinnedExpanded ? "is-expanded" : ""}`} aria-label="Pinned messages">
              <button type="button" className="dc-pinned-toggle" aria-expanded={pinnedExpanded} onClick={() => setPinnedExpanded((open) => !open)}>
                <PinIcon size={13} />
                <span>Pinned</span>
                <span className="dc-pinned-count">{pinnedMessages.length}/3</span>
                <span className="dc-pinned-chevron">{pinnedExpanded ? "⌃" : "⌄"}</span>
              </button>
              {pinnedExpanded && <div className="dc-pinned-list">{pinnedMessages.map((message) => <button key={message.id} type="button" onClick={() => document.getElementById(`message-${message.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })} title={message.content || "Attachment"}>{message.content?.trim() || "📎 Attachment"}</button>)}</div>}
            </section>}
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
              ) : searchedMessages.length ? (
                searchedMessages.map((message, index) => {
                  const sender = profiles.find((p) => p.id === message.sender_id);
                  const name = sender?.full_name || sender?.username || "Builder";
                  const sent = new Date(message.created_at);
                  const before = searchedMessages[index - 1];
                  const newDay = !before || new Date(before.created_at).toDateString() !== sent.toDateString();
                  const joined = !newDay && before.sender_id === message.sender_id && sent.getTime() - new Date(before.created_at).getTime() < 7 * 60000;
                  const time = sent.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
                  // Voice-note rows are represented by the audio player alone; the
                  // legacy placeholder text is intentionally not rendered as a bubble.
                  const isVoicePlaceholder = /^🎙️?\s*Voice message$/i.test(message.content.trim());
                  return (
                    <Fragment key={message.id}>
                      {newDay && <div className="dc-day"><span>{sent.toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" })}</span></div>}
                      <div className={`${joined ? "dc-msg joined" : "dc-msg"} ${message.sender_id === user?.id ? "is-own" : "is-other"}`}>
                        {joined ? <time className="dc-gutter">{time.replace(/\s?[ap]\.?m\.?$/i, "")}</time> : <span className="dc-face">{sender?.avatar_url ? <img src={sender.avatar_url} alt="" /> : name[0].toUpperCase()}</span>}
                        <div className="dc-text">
                          {!joined && <p><strong>{name}</strong> <time>{sent.toLocaleDateString([], { day: "2-digit", month: "2-digit", year: "numeric" })} {time}</time></p>}
                          {message.reply_to && <button type="button" className="mb-1 block text-left text-[11px] text-orange-300" onClick={() => document.getElementById(`message-${message.reply_to}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}>↳ Reply to an earlier message</button>}
                          {!isVoicePlaceholder && !(/^📎\s*Attachment$/i.test(message.content.trim()) && !!message.attachments?.length) && !!message.content.trim() && <div id={`message-${message.id}`} className="whitespace-pre-wrap break-words"><MessageBody content={message.content} projects={projects} onOpen={(id) => { setInfo(false); setPreview({ chat: message.conversation_id, id }); }} /></div>}
                          {!!message.attachments?.length && <div className={`dc-chat-attachments mt-2 ${message.sender_id === user?.id ? "is-own" : "is-other"}`}>{message.attachments.map((attachment) => {
                            const kind = attachmentKind(attachment);
                            if (kind === "audio" && attachment.url) {
                              return <VoiceMessagePlayer key={attachment.path} src={attachment.url} />;
                            }
                            if (kind === "image" && attachment.url) {
                              return <button key={attachment.path} type="button" className="dc-chat-image-button" onClick={() => setMediaPreview({ url: attachment.url!, type: "image", name: attachment.name })} aria-label={`View image ${attachment.name}`}>
                                <img className="dc-chat-image" src={attachment.url} alt={attachment.name || "Image attachment"} loading="lazy" />
                              </button>;
                            }
                            if (kind === "video" && attachment.url) {
                              return <div key={attachment.path} className="dc-chat-video-wrap">
                                <video className="dc-chat-video" src={attachment.url} controls playsInline preload="metadata" aria-label={attachment.name || "Video attachment"} />
                                <div className="dc-chat-media-caption"><span className="truncate">{attachment.name}</span><button type="button" onClick={() => setMediaPreview({ url: attachment.url!, type: "video", name: attachment.name })}>Expand</button></div>
                              </div>;
                            }
                            return attachment.url
                              ? <a key={attachment.path} href={attachment.url} download={attachment.name} className="flex min-w-0 items-center gap-2 rounded-lg border border-[var(--dash-border)] bg-black/10 px-3 py-2 text-xs hover:border-orange-400/50"><span className="text-base">📎</span><span className="min-w-0 flex-1 truncate">{attachment.name}</span><span className="shrink-0 text-slate-500">{(attachment.size / 1024).toFixed(0)} KB</span></a>
                              : <div key={attachment.path} className="rounded-lg border border-[var(--dash-border)] px-3 py-2 text-xs text-slate-500">Attachment unavailable: {attachment.name}</div>;
                          })}</div>}
                          <div className="dc-message-actions mt-1 flex flex-wrap items-center gap-1">
                            {(message.reactions || []).reduce((acc, reaction) => { const found = acc.find((x) => x.emoji === reaction.emoji); if (found) { found.count++; found.mine = found.mine || reaction.user_id === user?.id; } else acc.push({ emoji: reaction.emoji, count: 1, mine: reaction.user_id === user?.id }); return acc; }, [] as {emoji:string;count:number;mine:boolean}[]).map((reaction) => <button key={reaction.emoji} type="button" onClick={() => void reactToMessage(message, reaction.emoji)} className={`dc-reaction-chip rounded-full border px-2 py-0.5 text-[11px] ${reaction.mine ? "border-orange-400/60 bg-orange-500/10" : "border-[var(--dash-border)]"}`}>{reaction.emoji} {reaction.count}</button>)}
                            <div className="dc-message-action-menu ml-auto" ref={actionMenuMessage === message.id ? messageActionMenuRef : null}>
                              {message.edited_at && <span className="mr-2 text-[10px] text-slate-500">edited</span>}
                              <button type="button" title="More message actions" aria-label="More message actions" aria-haspopup="menu" aria-expanded={actionMenuMessage === message.id} onClick={() => { setActionMenuMessage((current) => current === message.id ? null : message.id); setReactionMenuMessage(null); }} className="dc-more-actions-button"><MoreHorizontal size={19} strokeWidth={2.2} /></button>
                              {actionMenuMessage === message.id && <div className="dc-message-action-popover" role="menu" aria-label="Message actions">
                                <button type="button" role="menuitem" onClick={() => { setReplyTo(message); setEditingMessage(null); setActionMenuMessage(null); }}><ReplyIcon size={15}/> Reply</button>
                                <button type="button" role="menuitem" onClick={() => setReactionMenuMessage((current) => current === message.id ? null : message.id)}><SmilePlus size={15}/> Add reaction</button>
                                {reactionMenuMessage === message.id && <div className="dc-menu-emoji-grid" aria-label="Choose a reaction">
                                  {["👍","❤️","😂","🎉","🔥","👀","🙏","🚀"].map((emoji) => <button key={emoji} type="button" title={`React ${emoji}`} onClick={() => { setReactionMenuMessage(null); setActionMenuMessage(null); void reactToMessage(message, emoji); }}>{emoji}</button>)}
                                </div>}
                                <button type="button" role="menuitem" disabled={pinningMessage === message.id} onClick={() => { setActionMenuMessage(null); void pinMessage(message); }}><PinIcon size={15}/> {pinningMessage === message.id ? "Saving…" : message.pins?.length ? "Unpin message" : "Pin message"}</button>
                                {message.sender_id === user?.id && <>
                                  <button type="button" role="menuitem" onClick={() => { setEditingMessage(message.id); setReplyTo(null); setDraft(message.content); setActionMenuMessage(null); }}><Pencil size={15}/> Edit message</button>
                                  <button type="button" role="menuitem" className="danger" onClick={() => { setActionMenuMessage(null); void deleteMessage(message); }}><Trash2 size={15}/> Delete message</button>
                                </>}
                              </div>}
                            </div>
                          </div>
                        </div>
                      </div>
                    </Fragment>
                  );
                })
              ) : (
                <div className="flex h-full min-h-[380px] items-center justify-center text-center text-sm text-slate-500">
                  {messageSearch ? "No messages match that search." : "No messages yet. Say hello! 👋"}
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {activeConversation && <>
            {blockedPeer && activeConversation?.type === "direct" && <div className="dc-blocked-notice" role="status"><span>Messaging is paused because you blocked this person.</span><button type="button" onClick={async () => {
              const other = (members[activeConversation.id] || []).find((person) => person.id !== user?.id);
              if (!other || !user) return;
              const { error: unblockError } = await supabase.from("blocks").delete().eq("blocker_id", user.id).eq("blocked_id", other.id);
              if (unblockError) setError(unblockError.message);
              else { setBlockedPeer(false); setVersion((current) => current + 1); }
            }}>Unblock to message</button></div>}
            <ShareProject projects={projects} disabled={!activeConversation || !user || blockedPeer} onShare={async (content) => {
              if (!user || !activeConversation) return;
              const { error: shareError } = await supabase.from("messages").insert({ conversation_id: activeConversation.id, sender_id: user.id, content });
              if (shareError) setError(shareError.message);
              else await loadMessages(activeConversation.id);
            }} />
            {(replyTo || editingMessage) && <div className="mx-4 mt-3 flex items-center justify-between rounded-lg border border-orange-400/20 bg-orange-500/5 px-3 py-2 text-xs">
              <span className="truncate text-orange-200">{editingMessage ? "Editing your message" : `Replying to ${(profiles.find((p) => p.id === replyTo?.sender_id)?.full_name || "message")}: ${replyTo?.content.slice(0, 90)}`}</span>
              <button type="button" onClick={() => { setReplyTo(null); setEditingMessage(null); setDraft(""); }} className="ml-3 text-slate-400">Cancel</button>
            </div>}
            <form
              onSubmit={sendMessage}
              className="dc-form"
            >
              <div className="dc-composer">
                <div className="dc-composer-tools">
                  <div className="flex items-center gap-1">
                    <label title="Attach a file" aria-label="Attach a file" className="dc-tool-button grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-slate-400 hover:bg-white/5">＋<input type="file" className="sr-only" accept="image/*,video/*,.pdf,.txt,audio/*" disabled={blockedPeer || uploading || recording || !!voiceDraft || queuedAttachments.length >= 5} onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadAttachment(file); e.currentTarget.value = ""; }} /></label>
                    <button type="button" title={recording ? "Finish recording" : "Record voice message"} aria-label={recording ? "Finish recording" : "Record voice message"} aria-pressed={recording} disabled={blockedPeer || uploading || !!voiceDraft} onClick={() => recording ? stopVoiceNote() : void startVoiceNote()} className={`dc-tool-button grid h-9 w-9 place-items-center rounded-lg text-sm ${recording ? "bg-red-500/15 text-red-300 ring-1 ring-red-400/40" : "text-slate-400 hover:bg-white/5"}`}>{recording ? "■" : "🎙"}</button>
                    <span className="ml-1 text-[11px] text-slate-500">{uploading ? "Uploading…" : recording ? `${recordingPaused ? "Paused" : "Recording"} · ${formatRecordingTime(recordingSeconds)}` : voiceDraft ? "Voice message ready to send" : queuedAttachments.length ? `${queuedAttachments.length} attachment(s) ready` : "Attach or record"}</span>
                  </div>
                  <div className="flex items-center gap-1" aria-label="Message formatting">
                    <button type="button" title="Bold" onClick={() => applyFormat("**")} className="dc-tool-button rounded-lg px-2.5 py-2 text-xs font-black text-slate-400 hover:bg-white/5">B</button>
                    <button type="button" title="Italic" onClick={() => applyFormat("*")} className="dc-tool-button rounded-lg px-2.5 py-2 text-xs italic text-slate-400 hover:bg-white/5">I</button>
                    <button type="button" title="Inline code" onClick={() => applyFormat("`")} className="dc-tool-button rounded-lg px-2.5 py-2 text-xs font-mono text-slate-400 hover:bg-white/5">{`</>`}</button>
                    <button type="button" title="Mention a member" onClick={() => { setDraft((v) => `${v}${v && !v.endsWith(" ") ? " " : ""}@`); draftRef.current?.focus(); }} className="dc-tool-button rounded-lg px-2.5 py-2 text-xs font-bold text-slate-400 hover:bg-white/5">@</button>
                  </div>
                </div>
                {recording && <div className="dc-recording-panel">
                  <span className={`dc-recording-dot ${recordingPaused ? "is-paused" : ""}`} />
                  <div className="dc-waveform" aria-label="Recording in progress">{Array.from({ length: 28 }, (_, index) => <i key={index} style={{ height: `${8 + ((index * 17) % 23)}px`, animationDelay: `${index * 24}ms` }} />)}</div>
                  <strong className="dc-recording-time">{formatRecordingTime(recordingSeconds)}</strong>
                  <button type="button" onClick={togglePauseVoiceNote} className="dc-recording-action">{recordingPaused ? "Resume" : "Pause"}</button>
                  <button type="button" onClick={stopVoiceNote} className="dc-recording-send">Done</button>
                  <button type="button" onClick={discardVoiceNote} aria-label="Discard recording" className="dc-recording-discard">×</button>
                </div>}
                {voiceDraft && voicePreviewUrl && !recording && <div className="dc-voice-preview">
                  <div className="dc-voice-icon" aria-hidden="true">♫</div>
                  <div className="min-w-0 flex-1"><VoiceMessagePlayer src={voicePreviewUrl} /></div>
                  <button type="button" onClick={discardVoiceNote} className="dc-recording-discard" aria-label="Discard voice message">×</button>
                </div>}
                {queuedAttachments.length > 0 && <div className="dc-composer-files flex flex-wrap gap-1">{queuedAttachments.map((file) => <span key={file.path} className="rounded-md border border-orange-400/20 px-2 py-1 text-[10px] text-orange-200">{file.name}<button type="button" onClick={() => setQueuedAttachments((items) => items.filter((item) => item.path !== file.path))} className="ml-2">×</button></span>)}</div>}
                <div className="dc-composer-emoji relative flex items-center">
                  <button ref={emojiButtonRef} type="button" aria-label="Insert emoji" aria-expanded={emojiOpen} onClick={toggleEmojiPicker} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--dash-border)] text-xl text-slate-300 transition hover:border-[#5865f2]/60 hover:bg-[#5865f2]/10">😊</button>
                  {emojiOpen && emojiPosition && typeof document !== "undefined" && createPortal(
                    <div ref={emojiPickerRef} role="dialog" aria-label="Choose an emoji" className="fixed z-[10020] grid w-[248px] grid-cols-6 gap-1 rounded-2xl border border-[var(--dash-border-strong)] bg-[var(--dash-panel)] p-3 shadow-[0_18px_60px_rgba(0,0,0,.55)]" style={{ left: emojiPosition.left, top: emojiPosition.top }}>
                      <div className="col-span-6 mb-1 flex items-center justify-between px-1"><strong className="text-xs text-[var(--dash-text)]">Choose an emoji</strong><button type="button" onClick={() => setEmojiOpen(false)} aria-label="Close emoji picker" className="rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-white/10">✕</button></div>
                      {["😀","😂","🥹","😍","😎","🤔","🔥","🚀","🎉","👏","💡","👀","❤️","🙏","✨","💯","🙌","👍","👎","😭","🤝","💻","⚡","🥳"].map((emoji) => <button key={emoji} type="button" aria-label={`Insert ${emoji}`} onClick={() => { setDraft((v) => `${v}${emoji}`); setEmojiOpen(false); requestAnimationFrame(() => draftRef.current?.focus()); }} className="grid h-9 w-9 place-items-center rounded-lg text-xl transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#5865f2]">{emoji}</button>)}
                    </div>, document.body
                  )}
                </div>
                <textarea
                  ref={draftRef}
                  aria-label="Write a message. Press Enter to send, Shift plus Enter for a new line."
                  value={draft}
                  onChange={(e) => { setDraft(e.target.value); broadcastTyping(); }}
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
                  disabled={!activeConversation || blockedPeer}
                  rows={1}
                  maxLength={5000}
                  placeholder={
                    editingMessage ? "Edit your message…" : replyTo ? "Write a reply…" : activeConversation
                      ? `Message ${activeConversation.type === "direct" ? "@" : ""}${activeTitle}`
                      : "Choose a conversation first"
                  }
                  className="max-h-32 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-sm outline-none placeholder:text-slate-600 disabled:cursor-not-allowed"
                />

                <button
                  type="submit"
                  disabled={
                    !activeConversation || blockedPeer || (!draft.trim() && !queuedAttachments.length && !voiceDraft) || sending || uploading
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
            <aside className="dc-side info" aria-label="Conversation details">
              <div className="dc-side-head"><div><strong>Conversation details</strong><span className="dc-details-kind">{activeConversation.type === "direct" ? "Private chat" : activeConversation.type === "group" ? "Group conversation" : "Project discussion"}</span></div><button type="button" onClick={() => setInfo(false)} aria-label="Close details">✕</button></div>
              {activeConversation.type === "direct" ? (
                <ChatDetails key={activeConversation.id} messages={visibleMessages.filter((m) => m.conversation_id === activeConversation.id)} people={profiles} projects={projects} onOpen={(id) => { setInfo(false); setPreview({ chat: activeConversation.id, id }); }} />
              ) : (
                <div className="dc-details-content">
                  <section><span>CONVERSATION</span><h3>{activeTitle}</h3><p>{activeConversation.type === "group" ? "A shared space for group messages and updates." : "A public discussion connected to this Phoenix project."}</p></section>
                  <section><span>ACTIVITY</span><p>{visibleMessages.length} messages</p><p>{pinnedMessages.length} pinned messages</p></section>
                  <section><span>MEMBERS</span>{(members[activeConversation.id] || []).map((person) => <div className="dc-details-person" key={person.id}><span className="dc-details-avatar">{person.avatar_url ? <img src={person.avatar_url} alt="" /> : initials(person.full_name || person.username)}</span><span>{person.full_name || person.username}<small>@{person.username}</small></span></div>)}</section>
                  {activeProject && <a className="dc-details-project-link" href={`/project/${activeProject.id}`}>Open project <ArrowUpRight size={14} /></a>}
                </div>
              )}
            </aside>
          )}
          {!shown && !info && activeConversation?.type === "direct" && <div
            className="dc-profile-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize builder profile panel"
            aria-valuemin={190}
            aria-valuemax={360}
            aria-valuenow={profileWidth}
            tabIndex={0}
            title="Drag to resize the builder profile panel"
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const grid = event.currentTarget.closest(".pin-chat-grid");
              const bounds = grid?.getBoundingClientRect();
              if (!bounds) return;
              setProfileWidth(Math.max(190, Math.min(360, Math.round(bounds.right - event.clientX))));
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") { event.preventDefault(); setProfileWidth((width) => Math.min(360, width + 8)); }
              if (event.key === "ArrowRight") { event.preventDefault(); setProfileWidth((width) => Math.max(190, width - 8)); }
            }}
          />}
          {!shown && !info && activeConversation?.type === "direct" && (() => {
            const other = (members[activeConversation.id] || []).find((p) => p.id !== user?.id);
            return other ? <aside className="dc-side profile">
              <div className="dc-banner"><span className="dc-profile-banner-kicker">PHOENIX / BUILDER</span><span className="dc-profile-banner-orb" /></div>
              <span className="dc-face big">{other.avatar_url ? <img src={other.avatar_url} alt={`${other.full_name || other.username} avatar`} /> : (other.full_name || other.username || "?")[0].toUpperCase()}</span>
              <div className="dc-profile-identity">
                <span className="dc-profile-eyebrow">BUILDER PROFILE</span>
                <h3>{other.full_name || other.username}</h3>
                <p>@{other.username}</p>
              </div>
              <div className="dc-profile-meta">
                <section className="dc-profile-about"><span>ABOUT</span><p>{other.bio || <em className="dc-profile-empty">No bio added yet.</em>}</p></section>
                {other.github_username && <section className="dc-profile-social"><span>GITHUB</span><a className="dc-profile-inline-link" href={`https://github.com/${encodeURIComponent(other.github_username)}`} target="_blank" rel="noreferrer"><span className="dc-profile-social-mark">GH</span><span>@{other.github_username}</span><ArrowUpRight size={14} /></a></section>}
                <a className="dc-profile-full" href={`/profile/${encodeURIComponent(other.username)}`}><span>Explore builder profile</span><ArrowUpRight size={16} /></a>
              </div>
            </aside> : null;
          })()}
          {shown && <ProjectPane key={shown} id={shown} expanded={projectExpanded} onToggleExpanded={() => setProjectExpanded((value) => !value)} projectPercent={projectRatio} onResize={setProjectRatio} onClose={() => { setPreview(null); setProjectExpanded(false); setProjectRatio(25); }} />}
        </section>
      </div>
      {mediaPreview && <div className="dc-media-lightbox" role="dialog" aria-modal="true" aria-label={mediaPreview.type === "image" ? "Image preview" : "Video preview"} onMouseDown={(event) => { if (event.target === event.currentTarget) setMediaPreview(null); }}>
        <button type="button" className="dc-media-lightbox-close" onClick={() => setMediaPreview(null)} aria-label="Close media preview">×</button>
        {mediaPreview.type === "image"
          ? <img src={mediaPreview.url} alt={mediaPreview.name || "Image attachment"} />
          : <video src={mediaPreview.url} controls autoPlay playsInline />}
      </div>}
      {micPromptOpen && <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-black/70 px-4 py-6 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setMicPromptOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="mic-permission-title" aria-describedby="mic-permission-description" className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--dash-border-strong)] bg-[var(--dash-panel)] shadow-2xl">
          <div className="flex items-start gap-3 border-b border-[var(--dash-border)] px-5 py-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#5865f2]/15 text-xl" aria-hidden="true">🎙️</span>
            <div className="min-w-0 flex-1">
              <h2 id="mic-permission-title" className="text-base font-bold text-[var(--dash-text)]">Allow microphone access</h2>
              <p id="mic-permission-description" className="mt-1 text-sm leading-6 text-[var(--dash-muted)]">Phoenix needs microphone access to record and send voice notes in this conversation. Your microphone is used only when you start recording.</p>
            </div>
          </div>
          {micPromptError && <div role="alert" className="mx-5 mt-4 rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-2.5 text-xs leading-5 text-amber-200">{micPromptError}<p className="mt-1 text-amber-100/80">If your browser previously blocked access, open the site settings from the icon beside the address bar, change Microphone to Allow, then return here.</p></div>}
          <div className="flex flex-col-reverse gap-2 px-5 py-4 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setMicPromptOpen(false)} className="rounded-xl border border-[var(--dash-border)] px-4 py-2.5 text-sm font-semibold text-[var(--dash-text)] transition hover:bg-white/5">Not now</button>
            <button type="button" onClick={() => void requestMicrophoneAccess()} className="rounded-xl bg-[#5865f2] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110">{micPromptError ? "Try again" : "Allow microphone"}</button>
          </div>
          <p className="px-5 pb-4 text-[11px] leading-5 text-[var(--dash-muted)]">If access was blocked, allow the microphone for this site in your browser&apos;s site settings, then select Try again. Phoenix will not ask again once permission is granted.</p>
        </section>
      </div>}
      {quickOpen && <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setQuickOpen(false); }}>
        <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-panel)] shadow-2xl">
          <div className="flex items-center gap-3 border-b border-[var(--dash-border)] px-4"><Search size={17} className="text-slate-500"/><input autoFocus value={quickQuery} onChange={(e) => setQuickQuery(e.target.value)} placeholder="Search conversations and people…" className="h-14 min-w-0 flex-1 bg-transparent text-sm outline-none"/><kbd className="rounded border border-[var(--dash-border)] px-2 py-1 text-[10px] text-slate-500">ESC</kbd></div>
          <div className="max-h-[55vh] overflow-y-auto p-2">
            <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">Conversations</p>
            {conversations.filter((c) => `${c.name || ""} ${(members[c.id] || []).map((p) => `${p.full_name || ""} ${p.username}`).join(" ")}`.toLowerCase().includes(quickQuery.toLowerCase())).slice(0,8).map((c) => <button key={c.id} type="button" onClick={() => { setActiveConversation(c); setActiveProject(null); setPreview(null); setInfo(false); setQuickOpen(false); setQuickQuery(""); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm hover:bg-white/5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-orange-500/10 text-orange-300">{c.type === "project" ? "#" : "◉"}</span><span className="min-w-0 flex-1 truncate">{c.name || (members[c.id] || []).filter((p) => p.id !== user?.id).map((p) => p.full_name || p.username).join(", ") || "Conversation"}</span><span className="text-[10px] text-slate-500">{c.type}</span></button>)}
            <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">People</p>
            {profiles.filter((p) => p.id !== user?.id && `${p.full_name || ""} ${p.username}`.toLowerCase().includes(quickQuery.toLowerCase())).slice(0,6).map((p) => <button key={p.id} type="button" onClick={() => { setQuickOpen(false); setQuickQuery(""); void startDirect(p); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm hover:bg-white/5"><span className="grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-orange-600 text-xs font-bold text-white">{p.avatar_url ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover"/> : initials(p.full_name || p.username)}</span><span className="min-w-0 flex-1 truncate">{p.full_name || p.username}</span><span className="text-xs text-slate-500">@{p.username}</span></button>)}
            {!conversations.length && !profiles.length && <p className="p-6 text-center text-xs text-slate-500">No conversations or people to show yet.</p>}
          </div>
          <div className="border-t border-[var(--dash-border)] px-4 py-2 text-[10px] text-slate-500">Navigate instantly · Enter to open · Esc to close</div>
        </div>
      </div>}
    </main>
  );
}
