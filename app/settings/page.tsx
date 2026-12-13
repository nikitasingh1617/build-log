"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Check, LogOut, Moon, Sun, UserRound, Settings as SettingsIcon } from "lucide-react";

export default function SettingsPage() {
 const [theme,setTheme]=useState("dark");
 const [saving,setSaving]=useState(false);
 const router=useRouter();
 useEffect(()=>{const stored=localStorage.getItem("pin-theme");if(stored==="light"||stored==="dark")setTheme(stored);},[]);
 function changeTheme(next:string){setTheme(next);localStorage.setItem("pin-theme",next);document.documentElement.dataset.theme=next;}
 async function logout(){setSaving(true);const supabase=createClient();await supabase.auth.signOut({scope:"local"});router.push("/");router.refresh();}
 return <main className="pin-page"><section className="pin-page-inner">
  <div className="pin-eyebrow"><SettingsIcon size={15}/> YOUR WORKSPACE</div><h1 className="pin-heading">Your <span>settings.</span></h1><p className="pin-lede">Make the Hub feel right for the way you work.</p>
  <div className="pin-settings-grid">
   <section className="pin-panel"><div className="pin-panel-head"><div><h2>Appearance</h2><p>Choose the theme for this browser.</p></div></div>
    <div className="pin-theme-options"><button onClick={()=>changeTheme("dark")} className={theme==="dark"?"selected":""}><Moon size={19}/><strong>Obsidian</strong><small>Dark theme</small>{theme==="dark"&&<Check size={16}/>}</button><button onClick={()=>changeTheme("light")} className={theme==="light"?"selected":""}><Sun size={19}/><strong>Ivory</strong><small>Light theme</small>{theme==="light"&&<Check size={16}/>}</button></div>
   </section>
   <section className="pin-panel"><div className="pin-panel-head"><div><h2>Profile</h2><p>Update the information other builders see.</p></div></div><div className="pin-settings-link"><span><UserRound size={18}/> Public profile</span><span className="pin-footnote">Profile details are managed on your profile page.</span></div></section>
   <section className="pin-panel pin-danger"><div className="pin-panel-head"><div><h2>Session</h2><p>Sign out of this browser on this device.</p></div></div><button className="pin-logout" onClick={logout} disabled={saving}><LogOut size={17}/>{saving?"Signing out…":"Sign out"}</button></section>
  </div>
 </section></main>;
}
