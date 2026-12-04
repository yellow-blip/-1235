export const WEEKDAYS = ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"];
const TAIPEI = "Asia/Taipei";

export function taipeiDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TAIPEI, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const part = Object.fromEntries(parts.map((item) => [item.type, item.value]));
  return `${part.year}-${part.month}-${part.day}`;
}

export function dateWeekday(isoDate) {
  const day = new Date(`${isoDate}T12:00:00+08:00`).getDay();
  return day === 0 ? 7 : day;
}

export function addDays(isoDate, amount) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount, 12));
  return [date.getUTCFullYear(), String(date.getUTCMonth() + 1).padStart(2, "0"), String(date.getUTCDate()).padStart(2, "0")].join("-");
}

export function dayDifference(fromDate, toDate) {
  const parse = (value) => {
    const [year, month, day] = value.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((parse(toDate) - parse(fromDate)) / 86_400_000);
}

export function formatDate(isoDate, options = { month: "long", day: "numeric", weekday: "long" }) {
  if (!isoDate) return "";
  return new Intl.DateTimeFormat("zh-TW", { ...options, timeZone: TAIPEI }).format(new Date(`${isoDate}T12:00:00+08:00`));
}

export function formatShortDate(isoDate) {
  return formatDate(isoDate, { month: "numeric", day: "numeric" });
}

export function todayWeekday(date = new Date()) {
  return dateWeekday(taipeiDate(date));
}

export function dueLabel(dueDate, today = taipeiDate()) {
  const difference = dayDifference(today, dueDate);
  if (difference === 0) return { label: "今天到期", tone: "danger" };
  if (difference === 1) return { label: "明天到期", tone: "warning" };
  if (difference < 0) return { label: `逾期 ${Math.abs(difference)} 天`, tone: "danger" };
  return { label: formatShortDate(dueDate), tone: "muted" };
}

export function countdownLabel(eventDate, today = taipeiDate()) {
  const difference = dayDifference(today, eventDate);
  if (difference === 0) return "今天";
  if (difference > 0) return `還有 ${difference} 天`;
  return `已過 ${Math.abs(difference)} 天`;
}

export function currentTimeLabel(date = new Date()) {
  return new Intl.DateTimeFormat("zh-TW", { timeZone: TAIPEI, hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

export function weekLabel(day) {
  return WEEKDAYS[day - 1] || "";
}
