export type LiveClass = {
  id: string;
  name: string;
  date: string;
  from: string;
  to: string;
  zone: string;
  zoomUrl: string;
  startsAt: string;
  endsAt: string;
};

export const classZones = ["Europe/London", "Asia/Kolkata", "UTC"];

export function localDay(instant: Date, timeZone: string) {
  return instant.toLocaleDateString("sv-SE", { timeZone });
}

export class ScheduleError extends Error {}

// Resolve the wall clock separately for every date so weekly classes follow UK daylight saving.
function instant(date: string, time: string, timeZone: string) {
  const wall = date + "T" + time;
  const ms = Date.parse(wall + ":00Z");
  const candidates = [0, 60, 330].map(offset => new Date(ms - offset * 60000))
    .filter(d => Number.isFinite(d.getTime()) && localDay(d, timeZone) === date &&
      d.toLocaleTimeString("en-GB", { timeZone, hour:"2-digit", minute:"2-digit" }) === time);
  if (candidates.length !== 1) throw new ScheduleError("Invalid or ambiguous time on " + date + ". Check the clock change.");
  return candidates[0].toISOString();
}

export function validateSchedule(input: unknown): LiveClass[] {
  if (!Array.isArray(input) || input.length > 500) throw new ScheduleError("Use up to 500 classes per course.");
  const ids = new Set<string>();
  const classes = input.map(item => {
    const { id, date, from, to, zone } = item ?? {};
    const name = typeof item?.name === "string" ? item.name.trim() : "";
    const zoomUrl = typeof item?.zoomUrl === "string" ? item.zoomUrl.trim() : "";
    if (!name || name.length > 150 || typeof id !== "string" || !/^[\w-]{1,70}$/.test(id) || ids.has(id))
      throw new ScheduleError("Each class needs a name and a unique ID.");
    ids.add(id);
    if (!classZones.includes(zone) || typeof date !== "string" || !/^20\d\d-\d\d-\d\d$/.test(date) ||
        ![from,to].every(t => typeof t === "string" && /^\d\d:\d\d$/.test(t)) || from >= to)
      throw new ScheduleError("Choose a date and an end time after the start time.");
    if (zoomUrl) {
      let url;
      try { url = new URL(zoomUrl); } catch { /* invalid link */ }
      if (!url || zoomUrl.length > 1200 || url.protocol !== "https:" || url.username || url.password ||
          url.port || !/(^|\.)zoom\.(us|com)$/.test(url.hostname) || url.pathname === "/")
        throw new ScheduleError("Enter an HTTPS Zoom meeting link or leave it blank.");
    }
    return { id, name, date, from, to, zone, zoomUrl,
      startsAt:instant(date, from, zone), endsAt:instant(date, to, zone) };
  }).sort((a,b) => a.startsAt.localeCompare(b.startsAt));
  for (let i=1; i<classes.length; i++) {
    if (classes[i].startsAt < classes[i-1].endsAt)
      throw new ScheduleError("Classes overlap on " + classes[i].date + ". Choose a different time.");
  }
  return classes;
}

export function timetable(classes: LiveClass[], now = new Date()) {
  const time = now.toISOString();
  const upcoming = classes.filter(c => c.endsAt > time);
  const today = upcoming.find(c => c.date === localDay(now, c.zone)) ?? null;
  return { upcoming, today };
}
