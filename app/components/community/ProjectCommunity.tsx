"use client";
import { useState } from "react";
import FeedbackBox from "./FeedbackBox";
import HelpWanted from "./HelpWanted";
import ProjectJourney from "./ProjectJourney";
import "./community.css";

export default function ProjectCommunity({ projectId, ownerId, userId }: { projectId: string; ownerId: string; userId: string | null }) {
  const [version, setVersion] = useState(0);
  const owner = userId === ownerId;
  return (
    <div className="pc-wrap">
      <ProjectJourney key={version} projectId={projectId} owner={owner} />
      <div className="pc-side">
        {!owner && <FeedbackBox projectId={projectId} userId={userId} onSent={() => setVersion((v) => v + 1)} />}
        <HelpWanted projectId={projectId} owner={owner} />
      </div>
    </div>
  );
}
