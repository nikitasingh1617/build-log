import Link from "next/link";

export default function Brand() {
  return (
    <Link href="/" className="bl-brand">
      <span className="bl-brand-mark bl-brand-image"><img src="/phoenix-mark.webp" alt="Phoenix Innovation Hub phoenix emblem" /></span>
      <span className="bl-brand-name">Phoenix <span>Innovation Hub</span><small>PART OF PIN NETWORK</small></span>
    </Link>
  );
}
