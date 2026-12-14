const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" });

export function relativeTime(iso: string | null, now = Date.now()): string {
  if (!iso) return "unknown";
  const diff = (Date.parse(iso) - now) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return "just now";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  return dateFmt.format(new Date(iso));
}

export const absoluteTime = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : "unknown");

const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();

export function dayLabel(iso: string | null, now = Date.now()): string {
  if (!iso) return "Undated";
  const d = new Date(iso);
  const days = Math.round((startOfDay(new Date(now)) - startOfDay(d)) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return dayFmt.format(d);
}

export function timeOfDay(hour: number): string {
  if (hour < 6 || hour >= 20) return "Night";
  if (hour < 12) return "Morning";
  if (hour < 18) return "Afternoon";
  return "Evening";
}

export const clock = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/** D&D style ability modifier, matching dice.py. */
export const modifier = (value: number) => Math.floor((value - 10) / 2);
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "+0");

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Street_Smarts" -> "Street Smarts", "pages_left" -> "Pages left". */
export function humanize(key: string): string {
  const s = key.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatValue(value: unknown): string {
  if (value === true) return "yes";
  if (value === false) return "no";
  if (value == null) return "none";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
