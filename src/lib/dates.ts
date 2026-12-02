export const TZ = "Asia/Kolkata";

export type YM = { y: number; m: number }; // m: 1-12
export type YMD = YM & { d: number };
export type ISTNow = YMD & { hour: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Current wall-clock date/hour in Asia/Kolkata. */
export function istNow(date: Date = new Date()): ISTNow {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return { y: get("year"), m: get("month"), d: get("day"), hour: get("hour") };
}

/** Accepts "YYYY-MM" or "YYYY-MM-DD". */
export function parseMonth(s: string): YM {
  const [y, m] = s.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) throw new Error(`Bad month: ${s}`);
  return { y, m };
}

export function parseYMD(s: string): YMD {
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) throw new Error(`Bad date: ${s}`);
  return { y, m, d };
}

const pad = (n: number) => String(n).padStart(2, "0");
export const monthKey = (a: YM) => `${a.y}-${pad(a.m)}`;
export const ymdKey = (a: YMD) => `${a.y}-${pad(a.m)}-${pad(a.d)}`;

export function addMonths(a: YM, k: number): YM {
  const idx = a.y * 12 + (a.m - 1) + k;
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1 };
}

/** Whole months from a to b (b - a). */
export function monthDiff(a: YM, b: YM): number {
  return b.y * 12 + b.m - (a.y * 12 + a.m);
}

export function daysInMonth(a: YM): number {
  return new Date(Date.UTC(a.y, a.m, 0)).getUTCDate();
}

/** Due date in a month, clamping e.g. day 31 to Feb 28. */
export function dueDateIn(a: YM, day: number): YMD {
  return { ...a, d: Math.min(day, daysInMonth(a)) };
}

export function addDays(a: YMD, k: number): YMD {
  const t = new Date(Date.UTC(a.y, a.m - 1, a.d + k));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

export function compareYMD(a: YMD, b: YMD): number {
  return a.y - b.y || a.m - b.m || a.d - b.d;
}

/** "2026-10" -> "Oct 2026" */
export function formatMonth(s: string | YM): string {
  const a = typeof s === "string" ? parseMonth(s) : s;
  return `${MONTHS[a.m - 1]} ${a.y}`;
}

/** {2026,12,5} -> "5 Dec" */
export function formatDayMonth(a: YMD): string {
  return `${a.d} ${MONTHS[a.m - 1]}`;
}

export function formatDate(s: string): string {
  const a = parseYMD(s);
  return `${a.d} ${MONTHS[a.m - 1]} ${a.y}`;
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  const suffix = ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suffix}`;
}

export function todayKeyIST(): string {
  return ymdKey(istNow());
}
