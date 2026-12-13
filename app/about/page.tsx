import Link from "next/link";
import { ArrowUpRight, Compass, Github, Lightbulb, Users, Flame } from "lucide-react";

const pillars = [
  { icon: Lightbulb, title: "Make ideas real", text: "Turn experiments, prototypes and ambitious concepts into projects people can explore." },
  { icon: Users, title: "Build in public", text: "Meet fellow makers, find collaborators and learn from the work happening across the network." },
  { icon: Github, title: "Share what you build", text: "Showcase public repositories and give others a clear path to understand your work." },
];

export default function AboutPage() {
 return <main className="pin-page"><section className="pin-page-inner">
  <div className="pin-eyebrow"><Flame size={15}/> PHOENIX INNOVATION NETWORK</div>
  <h1 className="pin-heading">Ideas deserve <span>to take flight.</span></h1>
  <p className="pin-lede">Phoenix Innovation Hub is a home for curious minds, ambitious builders and people who believe the best way forward is to make something.</p>
  <div className="pin-about-hero"><div className="pin-about-mark">P<span>I</span>N</div><div><p className="pin-kicker">ONE NETWORK. MANY POSSIBILITIES.</p><h2>Build. Share. Connect.</h2><p>Part of Phoenix Innovation Network, the Hub brings projects and people together in one place—so good ideas can find the momentum and community they need.</p><Link className="pin-primary" href="/explore">Explore projects <ArrowUpRight size={16}/></Link></div></div>
  <div className="pin-pillar-grid">{pillars.map(({icon:Icon,title,text})=><article className="pin-pillar" key={title}><span><Icon size={20}/></span><h3>{title}</h3><p>{text}</p></article>)}</div>
  <div className="pin-about-bottom"><div><p className="pin-kicker">YOUR NEXT CHAPTER STARTS HERE</p><h2>Have something in the works?</h2><p>Put your project out there and invite the network into your journey.</p></div><Link className="pin-primary" href="/submit">Share a project <ArrowUpRight size={16}/></Link></div>
 </section></main>;
}
