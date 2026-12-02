import type { SupabaseClient } from "@supabase/supabase-js";
import { deliver } from "./channels";
import { istNow, ymdKey, type YMD } from "./dates";
import { loadAll } from "./data";
import { planReminders, type PlannedMessage, type Slot } from "./reminders";

export interface RunOptions {
  dryRun: boolean;
  /** Override "today" (IST) for testing, YYYY-MM-DD. */
  date?: string;
  /** Override slot; default is morning when `date` is given, else derived from IST hour (>= 16:00 → evening). */
  slot?: Slot;
  /** Re-send even if already logged for this period. */
  force?: boolean;
}

export interface RunReportItem {
  kind: string;
  to: string;
  status: string;
  channel: string;
  text: string;
  link?: string | null;
  error?: string;
}

export interface RunReport {
  date: string;
  slot: Slot;
  dryRun: boolean;
  items: RunReportItem[];
}

export function resolveWhen(opts: Pick<RunOptions, "date" | "slot">, now = new Date()): { today: YMD; slot: Slot } {
  const ist = istNow(now);
  const today = opts.date ? (() => { const [y, m, d] = opts.date.split("-").map(Number); return { y, m, d }; })() : ist;
  // With an explicit date, default to the morning run; otherwise go by the current IST hour.
  const slot: Slot = opts.slot ?? (opts.date ? "morning" : ist.hour >= 16 ? "evening" : "morning");
  return { today, slot };
}

export function formatReport(r: RunReport): string {
  const head = `LendLedger reminders · ${r.date} · ${r.slot}${r.dryRun ? " · DRY RUN (nothing sent)" : ""}`;
  if (!r.items.length) return `${head}\nNo messages today.`;
  const body = r.items
    .map((i) => `── ${i.kind} → ${i.to} [${i.status}${i.channel ? `/${i.channel}` : ""}]\n${i.text}${i.link ? `\nwa.me: ${i.link}` : ""}${i.error ? `\nerror: ${i.error}` : ""}`)
    .join("\n\n");
  return `${head}\n\n${body}`;
}

export async function runReminders(db: SupabaseClient, opts: RunOptions): Promise<RunReport> {
  const { today, slot } = resolveWhen(opts);
  const data = await loadAll(db);
  const planned = planReminders({
    today,
    slot,
    ...data,
    baseUrl: process.env.APP_URL || "http://localhost:3000",
    admin: { name: data.settings.my_name, email: data.settings.my_email, phone: data.settings.my_phone },
  });

  // Skip anything already sent (or handed off manually) this period.
  const keys = planned.map((m) => m.dedupeKey);
  const sent = new Set<string>();
  if (keys.length && !opts.force) {
    const { data: rows, error } = await db
      .from("reminder_log")
      .select("dedupe_key")
      .in("dedupe_key", keys)
      .in("status", ["sent", "manual"]);
    if (error) throw new Error(error.message);
    rows?.forEach((r) => sent.add(r.dedupe_key as string));
  }

  const items: RunReportItem[] = [];
  const toClose = new Set<string>();

  for (const msg of planned) {
    const to = `${msg.recipient.name} (${msg.recipient.phone ?? msg.recipient.email ?? "no contact"})`;
    if (sent.has(msg.dedupeKey)) {
      items.push({ kind: msg.kind, to, status: "skipped (already sent)", channel: "", text: msg.text });
      continue;
    }
    if (opts.dryRun) {
      items.push({ kind: msg.kind, to, status: "dry_run", channel: "", text: msg.text, link: msg.waLink });
      continue;
    }
    const res = await deliver(msg);
    await log(db, msg, res.status, res.channel, res.recipient, res.link ?? null, res.error ?? null);
    items.push({ kind: msg.kind, to, status: res.status, channel: res.channel, text: msg.text, link: res.link, error: res.error });
    if (msg.closeLoanId) toClose.add(msg.closeLoanId);
  }

  for (const id of toClose) {
    await db
      .from("loans")
      .update({ status: "closed", closure_notified: true, closed_at: new Date().toISOString() })
      .eq("id", id);
  }

  return { date: ymdKey(today), slot, dryRun: opts.dryRun, items };
}

async function log(
  db: SupabaseClient,
  msg: PlannedMessage,
  status: string,
  channel: string,
  recipient: string | null,
  link: string | null,
  error: string | null,
) {
  const row = {
    dedupe_key: msg.dedupeKey,
    kind: msg.kind,
    loan_id: msg.loanId,
    friend_id: msg.friendId,
    period: msg.period,
    channel,
    status,
    recipient,
    message: msg.text,
    link,
    error,
  };
  // Failed attempts don't hold the dedupe slot, so the next run retries them.
  const { error: e } = await db.from("reminder_log").upsert(row, { onConflict: "dedupe_key" });
  if (e) console.error("reminder_log write failed:", e.message);
}
