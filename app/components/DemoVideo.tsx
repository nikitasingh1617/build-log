export default function DemoVideo({ url }: { url: string }) {
  if (!/^https:\/\//i.test(url)) return null;
  const youtube = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([\w-]{11})/)?.[1];
  const loom = url.match(/loom\.com\/(?:share|embed)\/(\w+)/)?.[1];
  const drive = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/)?.[1];
  const embed = youtube ? `https://www.youtube.com/embed/${youtube}` : loom ? `https://www.loom.com/embed/${loom}` : drive ? `https://drive.google.com/file/d/${drive}/preview` : "";
  if (embed) return <iframe className="pin-video" src={embed} title="Project demo video" allow="fullscreen; picture-in-picture" allowFullScreen />;
  if (/\.(mp4|webm)(\?|$)/i.test(url)) return <video className="pin-video" src={url} controls preload="metadata" />;
  return <a href={url} target="_blank" rel="noreferrer">Watch the demo video</a>;
}
