import { NextResponse, type NextRequest } from "next/server";
import { getAdmin } from "@/lib/auth";
import type { Slot } from "@/lib/reminders";
import { formatReport, runReminders } from "@/lib/runReminders";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vercel Cron hits this twice a day (see vercel.json):
 *   03:30 UTC = 09:00 IST  → slot=morning  (1st friendly, 3rd firm, closures)
 *   13:30 UTC = 19:00 IST  → slot=evening  (4th summary to me)
 *
 * Query params (admin or CRON_SECRET only): dry=1, date=YYYY-MM-DD, slot=morning|evening, force=1, format=text
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const bearerOk = !!secret && req.headers.get("authorization") === `Bearer ${secret}`;
  if (!bearerOk && !(await getAdmin())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const q = req.nextUrl.searchParams;
  const slot = q.get("slot");
  const dryRun = q.get("dry") === "1" || process.env.REMINDERS_DRY_RUN === "true";

  try {
    const report = await runReminders(createServiceClient(), {
      dryRun,
      date: q.get("date") ?? undefined,
      slot: slot === "morning" || slot === "evening" ? (slot as Slot) : undefined,
      force: q.get("force") === "1",
    });
    console.log(formatReport(report));
    if (q.get("format") === "text") {
      return new NextResponse(formatReport(report), { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    return NextResponse.json(report);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
