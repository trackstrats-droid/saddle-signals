// Only presentation and card lookups use this calendar. Never change the job clock.
const london = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London" });
export function holidayDate(day, now = new Date()) {
  const date = london.format(now).split("/").reverse().join("-");
  if (date < "2026-12-23" || date >= "2026-12-26") return null;
  return day === "today" ? "2026-12-26" : day === "tomorrow" ? "2026-12-27" : null;
}
export function dayLabel(day, now = new Date()) {
  if (holidayDate(day, now)) return day === "today" ? "Boxing Day" : "27 Dec";
  return day === "today" ? "Today" : "Tomorrow";
}
