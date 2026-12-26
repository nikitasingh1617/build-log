"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X, MessageCircle, Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Preferences = { enabled_categories: Record<string, boolean>; in_app_enabled: boolean; desktop_enabled: boolean; sound_enabled: boolean; quiet_start: string | null; quiet_end: string | null };
type ToastNotice = { id: string; title: string; body: string; href: string; kind: "message" | "alert" };
const categoryFor = (eventType: string) => eventType.includes("collab") ? "collaboration" : eventType.includes("change") || eventType.includes("contribution") || eventType.includes("pull") ? "contributions" : eventType.includes("message") ? "messages" : eventType.includes("announcement") ? "announcements" : eventType === "project_created" || eventType === "project_published" ? "project_published" : "project_updated";
function isQuietNow(start: string | null, end: string | null) { if (!start || !end) return false; const now = new Date(), current = now.getHours() * 60 + now.getMinutes(); const mins = (v: string) => { const [h,m] = v.split(":").map(Number); return h * 60 + m; }; const a=mins(start), b=mins(end); return a<=b ? current>=a&&current<b : current>=a||current<b; }
function playTone() { try { const Ctx = window.AudioContext || (window as typeof window & {webkitAudioContext?: typeof AudioContext}).webkitAudioContext; if (!Ctx) return; const ctx = new Ctx(); const osc=ctx.createOscillator(), gain=ctx.createGain(); osc.connect(gain); gain.connect(ctx.destination); osc.type="sine"; osc.frequency.value=740; gain.gain.setValueAtTime(.0001,ctx.currentTime); gain.gain.exponentialRampToValueAtTime(.055,ctx.currentTime+.025); gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.24); osc.start(); osc.stop(ctx.currentTime+.25); osc.onended=()=>void ctx.close(); } catch {} }

export default function NotificationRuntime() {
  const router = useRouter();
  const [toast, setToast] = useState<ToastNotice | null>(null);
  useEffect(() => {
    const supabase = createClient(); let active=true; let channel: ReturnType<typeof supabase.channel> | null=null; const handled = new Set<string>(); let toastTimer: ReturnType<typeof setTimeout> | undefined;
    const deliver = (notice: ToastNotice, prefs: Preferences) => {
      if (!active) return;
      if (prefs.in_app_enabled) { setToast(notice); if (toastTimer) clearTimeout(toastTimer); toastTimer=setTimeout(()=>setToast(null),6500); }
      if (prefs.desktop_enabled && "Notification" in window && Notification.permission === "granted") {
        const options: NotificationOptions = { body: notice.body, icon: "/phoenix-mark.webp", tag: `phoenix-${notice.id}`, data: { href: notice.href } };
        if ("serviceWorker" in navigator) void navigator.serviceWorker.ready.then(reg => reg.showNotification(notice.title, options)).catch(()=>new Notification(notice.title, options));
        else { const n=new Notification(notice.title,options); n.onclick=()=>{window.focus();router.push(notice.href);n.close();}; }
      }
      if (prefs.sound_enabled) playTone();
    };
    const start=async()=>{
      const {data:{user}}=await supabase.auth.getUser(); if(!active||!user) return;
      const readPrefs=async()=>{ const {data}=await supabase.from("notification_preferences").select("enabled_categories,in_app_enabled,desktop_enabled,sound_enabled,quiet_start,quiet_end").eq("user_id",user.id).maybeSingle(); return (data||{enabled_categories:{},in_app_enabled:true,desktop_enabled:false,sound_enabled:false,quiet_start:null,quiet_end:null}) as Preferences; };
      channel=supabase.channel(`phoenix-live-alerts-${user.id}`)
        .on("postgres_changes",{event:"INSERT",schema:"public",table:"notifications",filter:`recipient_id=eq.${user.id}`},async payload=>{
          const row=payload.new as {id?:string;event_type?:string;title?:string;body?:string;href?:string}; if(!row.id||handled.has(row.id))return; handled.add(row.id);
          const prefs=await readPrefs(), category=categoryFor(row.event_type||""); if(prefs.enabled_categories?.[category]===false||isQuietNow(prefs.quiet_start,prefs.quiet_end))return;
          deliver({id:row.id,title:row.title||"Phoenix update",body:row.body||"You have a new Phoenix notification.",href:row.href||"/notifications",kind:"alert"},prefs);
        })
        .on("postgres_changes",{event:"INSERT",schema:"public",table:"messages"},async payload=>{
          const msg=payload.new as {id:string;conversation_id:string;sender_id:string;content:string}; if(!msg.id||msg.sender_id===user.id||handled.has(`msg-${msg.id}`))return;
          const {data:membership}=await supabase.from("conversation_members").select("conversation_id").eq("user_id",user.id).eq("conversation_id",msg.conversation_id).maybeSingle(); if(!membership||!active)return;
          handled.add(`msg-${msg.id}`);
          const prefs=await readPrefs(); if(prefs.enabled_categories?.messages===false||isQuietNow(prefs.quiet_start,prefs.quiet_end))return;
          const [{data:sender},{data:conversation}]=await Promise.all([
            supabase.from("profiles").select("username,full_name").eq("id",msg.sender_id).maybeSingle(),
            supabase.from("conversations").select("name,type").eq("id",msg.conversation_id).maybeSingle(),
          ]);
          const name=sender?.full_name||sender?.username||"Someone";
          const body=(msg.content||"Sent you a message").replace(/^\s+|\s+$/g,"").slice(0,150);
          deliver({id:`msg-${msg.id}`,title:`${name}${conversation?.type==="group"&&conversation.name?` · ${conversation.name}`:""}`,body,href:`/messages?conversation=${encodeURIComponent(msg.conversation_id)}`,kind:"message"},prefs);
        }).subscribe();
    };
    void start(); return ()=>{active=false;if(toastTimer)clearTimeout(toastTimer);if(channel)void supabase.removeChannel(channel);};
  },[router]);
  return toast ? <div className="pin-live-toast" role="status" aria-live="polite"><span className="pin-live-toast-icon">{toast.kind==="message"?<MessageCircle size={19}/>:<Bell size={19}/>}</span><button className="pin-live-toast-copy" onClick={()=>{setToast(null);router.push(toast.href);}}><strong>{toast.title}</strong><span>{toast.body}</span><small>Click to open</small></button><button className="pin-live-toast-close" aria-label="Dismiss notification" onClick={()=>setToast(null)}><X size={16}/></button></div>:null;
}
