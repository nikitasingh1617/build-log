import { Suspense } from "react";
import Inbox from "./inbox/Inbox";

export default function MessagesPage() {
  return <Suspense fallback={<main className="min-h-screen bg-[var(--dash-bg)]" aria-busy="true" />}><Inbox /></Suspense>;
}
