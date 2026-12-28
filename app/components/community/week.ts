// Ship weeks run Monday to Sunday, India time. Matches public.ship_week() in the database.
export function shipWeek(weeksAgo = 0) {
  const now = new Date(Date.now() + 5.5 * 3600000);
  const day = (now.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day - 7 * weeksAgo));
  return { start: monday.toISOString().slice(0, 10), monday, daysLeft: 7 - day };
}
