import Link from "next/link";

export default function UnreadNotice({ total }: { total: number }) {
  if (!total) return null;
  return <Link href="/messages" className="pin-notice" role="status"><b>{total > 99 ? "99+" : total}</b> new {total === 1 ? "message" : "messages"}</Link>;
}
