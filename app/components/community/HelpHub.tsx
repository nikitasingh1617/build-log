"use client";
import { useState } from "react";
import HelpWanted from "./HelpWanted";
import NeedsFeedback from "./NeedsFeedback";
import StuckList from "./StuckList";

export default function HelpHub({ counts }: { counts: { tasks: number; stuck: number } }) {
  const [kind, setKind] = useState("tasks");
  const options: [string, string, number | null][] = [["tasks", "Pick up a task", counts.tasks], ["stuck", "Unblock someone", counts.stuck], ["feedback", "Give feedback", null]];
  return (
    <div className="hub-help">
      <div className="hub-choices">
        {options.map(([key, label, count]) => <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)}><b>{label}</b><small>{count === null ? "Projects nobody has answered" : `${count} waiting`}</small></button>)}
      </div>
      {kind === "tasks" && <HelpWanted />}
      {kind === "stuck" && <StuckList />}
      {kind === "feedback" && <NeedsFeedback />}
    </div>
  );
}
