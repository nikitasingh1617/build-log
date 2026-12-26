import StreamFeed from "@/app/components/community/StreamFeed";

export default function StreamPage() {
  return (
    <main className="st-page">
      <header className="st-head"><h1>Build Stream</h1><p>What the community is building, shipping and stuck on.</p></header>
      <StreamFeed />
    </main>
  );
}
