"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowUpRight, Check, LogOut, Moon, Sun, UserRound, Settings as SettingsIcon } from "lucide-react";

export default function SettingsPage() {
 const [theme,setTheme]=useState("dark");
 const [saving,setSaving]=useState(false);
 const router=useRouter();
 useEffect(()=>{const stored=localStorage.getItem("build-log-theme")||"dark";setTheme(stored);document.documentElement.dataset.theme=stored;},[]);
 function changeTheme(next:string){setTheme(next);localStorage.setItem("build-log-theme",next);document.documentElement.dataset.theme=next;window.dispatchEvent(new CustomEvent("pin-theme-change",{detail:next}));}
 async function logout(){setSaving(true);const supabase=createClient();await supabase.auth.signOut({scope:"local"});router.push("/");router.refresh();}
 return <main className="pin-page"><section className="pin-page-inner">
  <div className="pin-eyebrow"><SettingsIcon size={15}/> WORKSPACE PREFERENCES</div><h1 className="pin-heading">Your <span>settings.</span></h1><p className="pin-lede">A consistent workspace, set up the way you like it.</p>
  <section className="pin-panel pin-settings-panel"><div className="pin-panel-head"><div><h2>Appearance</h2><p>Your choice applies across the entire Hub.</p></div></div>
   <div className="pin-theme-options"><button type="button" onClick={()=>changeTheme("dark")} className={theme==="dark"?"selected":""}><Moon size={19}/><strong>Obsidian</strong><small>Dark appearance</small>{theme==="dark"&&<Check size={16}/>}</button><button type="button" onClick={()=>changeTheme("light")} className={theme==="light"?"selected":""}><Sun size={19}/><strong>Ivory</strong><small>Light appearance</small>{theme==="light"&&<Check size={16}/>}</button></div>
  </section>
  <section className="pin-panel pin-settings-panel"><div className="pin-panel-head"><div><h2>Profile</h2><p>Manage the public details other builders see.</p></div></div><Link className="pin-settings-link" href="/profile"><span><UserRound size={18}/> Edit your profile</span><ArrowUpRight size={16}/></Link></section>
  <section className="pin-panel pin-settings-panel"><div className="pin-panel-head"><div><h2>Session</h2><p>Sign out of this browser on this device.</p></div></div><button className="pin-logout" onClick={logout} disabled={saving}><LogOut size={17}/>{saving?"Signing out…":"Sign out"}</button></section>
 </section></main>;
}
