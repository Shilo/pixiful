import type { RecoveryEntry } from "../types.js";

/** Keep the ordinary label short and add precision only when it distinguishes two drafts. */
export function recoveryTimes(records: readonly RecoveryEntry[], locale?: string, now = new Date()): string[] {
  const clock = new Intl.DateTimeFormat(locale, { timeStyle: "short" });
  const seconds = new Intl.DateTimeFormat(locale, { timeStyle: "medium" });
  const hourAndMinute = { hour: "numeric", minute: "2-digit" } as const;
  const date = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", ...hourAndMinute });
  const yearDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const dateSeconds = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", ...hourAndMinute, second: "2-digit" });
  const yearSeconds = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" });
  const ordinal = new Intl.NumberFormat(locale);
  const stamps = records.map(({ savedAt }) => new Date(savedAt ?? NaN));
  const sameDay = stamps.map((stamp) => stamp.toDateString() === now.toDateString());
  const short = stamps.map((stamp, i) => !Number.isFinite(stamp.getTime()) ? "" : sameDay[i]
    ? clock.format(stamp) : (stamp.getFullYear() === now.getFullYear() ? date : yearDate).format(stamp));
  const refined = short.map((label, i) => {
    if (!label || short.indexOf(label) === short.lastIndexOf(label)) return label;
    const stamp = stamps[i]!;
    return (sameDay[i] ? seconds : stamp.getFullYear() === now.getFullYear() ? dateSeconds : yearSeconds).format(stamp);
  });
  return refined.map((label, i) => !label || refined.indexOf(label) === refined.lastIndexOf(label) ? label
    : `${label} · #${ordinal.format(refined.slice(0, i + 1).filter((value) => value === label).length)}`);
}
