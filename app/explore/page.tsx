import { Suspense } from "react";
import Explore from "./Explore";

export default function ExplorePage() {
  return <Suspense fallback={<main className="buildlog-home" />}><Explore /></Suspense>;
}
