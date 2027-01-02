import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shipWeek } from "@/app/components/community/week";

// Demo data is real rows, so every screen, permission and trigger behaves as it would with real users.
// It is recognisable so it can all be removed: demo people use this email domain, and rows owned by
// the admin have ids starting with this prefix.
export const DOMAIN = "@demo.phoenix.invalid";
const PREFIX = "de3000de-";
const demoId = () => PREFIX + randomUUID().slice(9);
const FIRST = `${PREFIX}0000-0000-0000-000000000000`, LAST = `${PREFIX}ffff-ffff-ffff-ffffffffffff`;

const DAY = 86400000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const people: [string, string, string][] = [
  ["Aarav Sharma", "aarav", "Full-stack builder. Ships on weekends."],
  ["Diya Reddy", "diya", "Designing interfaces people enjoy."],
  ["Kabir Nair", "kabir", "Hardware, sensors and soldering burns."],
  ["Meera Iyer", "meera", "ML engineer in training."],
  ["Rohan Das", "rohan", "Making games after class."],
  ["Sana Khan", "sana", "Mobile apps and clean APIs."],
  ["Vikram Rao", "vikram", "Security, CTFs and Linux."],
  ["Ananya Bose", "ananya", "Data stories and dashboards."],
];
// owner: index into people, or -1 for the admin
const projects: { owner: number; title: string; tagline: string; tags: string[]; language: string; open?: boolean; days: number; votes: number }[] = [
  { owner: -1, title: "Campus Connect", tagline: "Find teammates for your next hackathon", tags: ["social", "community"], language: "TypeScript", open: true, days: 20, votes: 8 },
  { owner: -1, title: "ResumeRadar", tagline: "AI feedback on your resume before recruiters see it", tags: ["ai", "hiring"], language: "Python", days: 9, votes: 6 },
  { owner: 0, title: "PocketLedger", tagline: "Split expenses without the awkward chat", tags: ["finance", "mobile"], language: "TypeScript", open: true, days: 2, votes: 7 },
  { owner: 1, title: "SketchFlow", tagline: "Turn rough sketches into UI mockups", tags: ["design", "ui"], language: "JavaScript", days: 5, votes: 5 },
  { owner: 2, title: "AgriSense", tagline: "Soil sensors that tell farmers when to water", tags: ["iot", "farm"], language: "C++", open: true, days: 11, votes: 6 },
  { owner: 3, title: "NoteMind", tagline: "Chat with your lecture notes", tags: ["ai", "students"], language: "Python", days: 1, votes: 4 },
  { owner: 4, title: "Neon Drift", tagline: "A synthwave racing game in the browser", tags: ["game", "3d"], language: "JavaScript", days: 6, votes: 7 },
  { owner: 5, title: "Queue Buddy", tagline: "Skip the canteen line with pre-orders", tags: ["food", "mobile"], language: "Dart", open: true, days: 14, votes: 3 },
  { owner: 6, title: "PhishNet", tagline: "Spot scam links before you click", tags: ["security"], language: "Go", days: 3, votes: 5 },
  { owner: 7, title: "Transit Pulse", tagline: "Live college bus map and delays", tags: ["data", "map"], language: "Python", days: 8, votes: 2 },
];
const posts: [number, string, number | null, string, number][] = [
  // author, kind, project index, text, days ago
  [0, "progress", 2, "Offline mode works. Expenses sync the moment you are back online.", 0.1],
  [3, "shipped", 5, "NoteMind answers questions from PDFs now. Try it with your worst lecture.", 0.3],
  [6, "stuck", 8, "Redirect chains break my URL checker after 3 hops. How do you handle this safely?", 0.6],
  [1, "feedback", 3, "Two onboarding flows for SketchFlow. Which one would you finish?", 1],
  [4, "progress", 6, "Added drifting sparks and a proper lap timer. It finally feels fast.", 1.4],
  [2, "progress", 4, "First field test: 12 sensors, 3 days of data, zero dead batteries.", 2],
  [5, "stuck", 7, "Payment webhook fires twice on retry. Looking for a clean idempotency pattern.", 2.5],
  [7, "shipped", 9, "Transit Pulse is live for the north campus route.", 3],
  [-1, "progress", 0, "Team matching now ranks by shared skills. Testing it this week.", 0.2],
  [-1, "feedback", 1, "Is the resume score useful, or would written suggestions alone be better?", 1.8],
];
const replies: [number, number, string][] = [
  // post index, author, text
  [0, 1, "This is so smooth. How are you resolving conflicts?"],
  [2, 0, "Resolve each hop yourself and cap it. Never follow into private IP ranges."],
  [3, 7, "The second one. Fewer fields, faster start."],
  [4, 2, "The sparks are a great touch."],
  [6, 3, "Store the event id with a unique constraint and ignore duplicates."],
  [8, 0, "Can I try it for my team? We need a designer."],
  [8, 3, "Skill ranking is a big improvement."],
  [9, 1, "Suggestions first, score second."],
];

function check<T extends { error: { message: string; code?: string } | null }>(result: T, what: string) {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result;
}

async function demoUsers(db: SupabaseClient) {
  const found: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    found.push(...data.users.filter((u) => u.email?.endsWith(DOMAIN)).map((u) => u.id));
    if (data.users.length < 200) return found;
  }
}

export async function isOn(db: SupabaseClient) {
  return (await demoUsers(db)).length > 0;
}

export async function remove(db: SupabaseClient) {
  const users = await demoUsers(db);
  check(await db.from("posts").delete().gte("id", FIRST).lte("id", LAST), "posts");
  check(await db.from("ship_goals").delete().gte("id", FIRST).lte("id", LAST), "goals");
  check(await db.from("projects").delete().gte("id", FIRST).lte("id", LAST), "projects");
  if (!users.length) return;
  // Conversations and notifications do not disappear with their people, so they go first.
  const member = check(await db.from("conversation_members").select("conversation_id").in("user_id", users), "chats");
  const chats = [...new Set((member.data || []).map((m) => m.conversation_id))];
  if (chats.length) {
    check(await db.from("messages").delete().in("conversation_id", chats), "messages");
    check(await db.from("conversations").delete().in("id", chats), "conversations");
  }
  check(await db.from("conversations").delete().in("created_by", users), "conversations");
  check(await db.from("messages").delete().in("sender_id", users), "messages");
  check(await db.from("notifications").delete().in("actor_id", users), "notifications");
  // The activity log keeps rows when a person goes. It is optional, so a missing table is fine.
  await db.from("activity_events").delete().in("actor_id", users);
  for (const id of users) {
    const { error } = await db.auth.admin.deleteUser(id);
    if (error) throw new Error(`Removing a demo account: ${error.message}`);
  }
}

export async function seed(db: SupabaseClient, admin: string) {
  await remove(db);
  const ids: string[] = [];
  for (const [name, handle] of people) {
    const { data, error } = await db.auth.admin.createUser({
      email: `${handle}${DOMAIN}`, email_confirm: true, app_metadata: { demo: true },
      user_metadata: { user_name: `${handle}-demo`, full_name: name },
    });
    if (error || !data.user) throw new Error(`Creating demo accounts: ${error?.message}`);
    ids.push(data.user.id);
  }
  const who = (i: number) => (i < 0 ? admin : ids[i]);
  check(await db.from("profiles").upsert(people.map(([full_name, handle, bio], i) => ({ id: ids[i], username: `${handle}-demo`, full_name, bio: `${bio} (Demo account)` }))), "profiles");

  const projectIds = projects.map(demoId);
  check(await db.from("projects").insert(projects.map((p, i) => ({
    id: projectIds[i], author_id: who(p.owner), title: p.title, tagline: p.tagline, description: `${p.tagline}. This is a demo project.`,
    tags: p.tags, github_language: p.language, sharing_mode: "showcase", ...(p.open && { collab_status: "open" }), created_at: ago(p.days),
  }))), "projects");
  // Publishing posts "Launched …" automatically, stamped now; date those like their projects.
  for (const [i, p] of projects.entries()) {
    check(await db.from("posts").update({ created_at: ago(p.days) }).eq("project_id", projectIds[i]).eq("kind", "shipped"), "launch posts");
  }

  const votes = projects.flatMap((p, i) => [admin, ...ids].filter((id) => id !== who(p.owner)).slice(0, p.votes)
    .map((user_id, n) => ({ project_id: projectIds[i], user_id, created_at: ago(Math.min(p.days, (n * 1.7 + i) % 13)) })))
    // The admin's own upvotes are left for them to try.
    .filter((v) => v.user_id !== admin);
  check(await db.from("project_upvotes").insert(votes), "upvotes");

  const postIds = posts.map(demoId);
  for (const [i, [author, kind, project, body, days]] of posts.entries()) {
    check(await db.from("posts").insert({ id: postIds[i], author_id: who(author), kind, project_id: project === null ? null : projectIds[project], body, created_at: ago(days) }), "posts");
  }
  check(await db.from("post_replies").insert(replies.map(([post, author, body], i) => ({ post_id: postIds[post], author_id: who(author), body, created_at: ago(Math.max(0.01, posts[post][4] - 0.04 - (i % 3) / 50)) }))), "replies");
  check(await db.from("post_reactions").insert(postIds.flatMap((post_id, i) => ids.filter((id) => id !== who(posts[i][0])).slice(0, 2 + ((i * 3) % 5)).map((user_id) => ({ post_id, user_id })))), "reactions");

  check(await db.from("user_follows").insert([
    ...ids.slice(0, 6).map((follower_id) => ({ follower_id, following_id: admin })),
    ...ids.slice(0, 3).map((following_id) => ({ follower_id: admin, following_id })),
    ...ids.map((follower_id, i) => ({ follower_id, following_id: ids[(i + 1) % ids.length] })),
  ]), "follows");

  const task = await db.from("help_tasks").insert([
    { project_id: projectIds[0], title: "Design the team profile page", beginner: true },
    { project_id: projectIds[1], title: "Improve PDF text extraction", beginner: false },
    { project_id: projectIds[2], title: "Add UPI deep links", beginner: false },
    { project_id: projectIds[4], title: "Write the sensor setup guide", beginner: true },
    { project_id: projectIds[7], title: "Fix the order status screen", beginner: true },
  ]).select("id, project_id");
  check(task, "tasks");
  const mineTask = task.data!.find((t) => t.project_id === projectIds[0])!;
  check(await db.from("task_offers").insert({ task_id: mineTask.id, helper_id: ids[1], note: "I can have a Figma draft by Friday.", status: "pending" }), "offers");
  check(await db.from("collab_requests").insert({ project_id: projectIds[0], requester_id: ids[5], message: "I would love to build the mobile app.", status: "pending" }), "join requests");

  // Goals: everyone this week, and a four week streak for the admin. A real goal of theirs is left alone.
  const goals = ["Offline sync", "New onboarding", "Field test round two", "PDF upload", "Boss level", "Order tracking", "Link scanner v2", "Route alerts"];
  check(await db.from("ship_goals").insert(goals.map((goal, i) => ({ id: demoId(), user_id: ids[i], goal, week: shipWeek().start, ...(i % 3 === 1 && { shipped_at: ago(0.5) }) }))), "goals");
  for (const [n, goal] of ["Ship team matching", "Publish ResumeRadar", "Dark mode everywhere", "First public launch"].entries()) {
    const { error } = await db.from("ship_goals").insert({ id: demoId(), user_id: admin, goal, week: shipWeek(n + 1).start, shipped_at: ago(7 * n + 3) });
    if (error && error.code !== "23505") throw new Error(`goals: ${error.message}`);
  }

  // Inbox: two direct chats and a group.
  const chats: { type: "direct" | "group"; name?: string; members: number[]; lines: [number, string][] }[] = [
    { type: "direct", members: [1], lines: [[1, "Hey! I saw Campus Connect. Need a designer?"], [-1, "Yes please. The team page needs love."], [1, "Sent you an offer on the task."]] },
    { type: "direct", members: [3], lines: [[3, "Your resume scorer is neat."], [3, "Which model are you using?"]] },
    { type: "group", name: "Hackathon crew", members: [0, 2, 4], lines: [[0, "Finals are in two weeks. Who is in?"], [4, "In. I will handle the demo video."], [2, "Bringing the sensors."]] },
  ];
  for (const chat of chats) {
    const id = demoId(), members = [admin, ...chat.members.map(who)];
    check(await db.from("conversations").insert({ id, type: chat.type, created_by: members[1], ...(chat.name && { name: chat.name }), ...(chat.type === "direct" && { direct_key: [...members].sort().join(":") }) }), "chats");
    check(await db.from("conversation_members").insert(members.map((user_id) => ({ conversation_id: id, user_id, role: user_id === members[1] ? "admin" : "member" }))), "chat members");
    for (const [i, [from, content]] of chat.lines.entries()) {
      check(await db.from("messages").insert({ conversation_id: id, sender_id: who(from), content, created_at: ago((chat.lines.length - i) / 100) }), "messages");
    }
  }
  for (const [i, id] of ids.entries()) check(await db.from("profiles").update({ rep_points: 40 + ((i * 47) % 160) }).eq("id", id), "points");
}
