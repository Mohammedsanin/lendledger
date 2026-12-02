import { saveSettings } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Textarea } from "@/components/ui/primitives";
import { emailConfigured, whatsappConfigured } from "@/lib/channels";
import { istNow, ymdKey } from "@/lib/dates";
import { loadSettings } from "@/lib/data";
import { createServiceClient } from "@/lib/supabase/service";
import { DEFAULT_TEMPLATES, PLACEHOLDERS } from "@/lib/templates";
import type { ReminderKind } from "@/lib/types";
import { ReminderRunner } from "./reminder-runner";

export const metadata = { title: "Settings" };

const TEMPLATES: { key: ReminderKind; label: string; when: string }[] = [
  { key: "friendly", label: "Friendly reminder", when: "1st of the month · to each friend with a due" },
  { key: "firm", label: "Firm reminder", when: "3rd · to anyone still unpaid" },
  { key: "summary", label: "Summary to you", when: "4th evening · who hasn't paid" },
  { key: "closed_friend", label: "Loan closed → friend", when: "day after the last EMI (or after foreclosure)" },
  { key: "closed_me", label: "Loan closed → you", when: "same time" },
];

export default async function SettingsPage() {
  const s = await loadSettings(createServiceClient());
  const dry = process.env.REMINDERS_DRY_RUN === "true";

  return (
    <>
      <h1 className="text-2xl font-semibold">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Channels</CardTitle>
          <CardDescription>Configured through environment variables. Order: WhatsApp → email → wa.me link for you to tap.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge tone={whatsappConfigured() ? "success" : "neutral"}>WhatsApp Cloud API {whatsappConfigured() ? "on" : "off"}</Badge>
          <Badge tone={emailConfigured() ? "success" : "neutral"}>Resend email {emailConfigured() ? "on" : "off"}</Badge>
          <Badge tone="success">wa.me links always on</Badge>
          {dry && <Badge tone="warning">REMINDERS_DRY_RUN=true — cron only prints</Badge>}
        </CardContent>
      </Card>

      <form action={saveSettings} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>You</CardTitle>
            <CardDescription>Used in UPI links and for your own summaries.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Name shown on UPI"><Input name="my_name" defaultValue={s.my_name} /></Field>
            <Field label="Your UPI ID" hint="e.g. sanin@okaxis"><Input name="my_upi" defaultValue={s.my_upi} required /></Field>
            <Field label="Your WhatsApp (for summaries)"><Input name="my_phone" defaultValue={s.my_phone ?? ""} /></Field>
            <Field label="Your email (for summaries)"><Input name="my_email" type="email" defaultValue={s.my_email ?? ""} /></Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Message templates</CardTitle>
            <CardDescription>
              Used for email and wa.me messages. WhatsApp API messages use your approved Meta template (see README). Clear a box to restore the default.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {TEMPLATES.map((t) => (
              <Field
                key={t.key}
                label={`${t.label} — ${t.when}`}
                hint={<>Placeholders: {PLACEHOLDERS[t.key].map((p) => <code key={p} className="mr-1 rounded bg-muted px-1">{`{${p}}`}</code>)}</>}
              >
                <Textarea name={`tpl_${t.key}`} defaultValue={s[`tpl_${t.key}` as const]} placeholder={DEFAULT_TEMPLATES[t.key]} rows={t.key === "friendly" || t.key === "firm" ? 5 : 3} />
              </Field>
            ))}
          </CardContent>
        </Card>
        <SubmitButton>Save settings</SubmitButton>
      </form>

      <Card>
        <CardHeader>
          <CardTitle>Test the reminder engine</CardTitle>
          <CardDescription>Dry run prints the messages that would go out on any date — nothing is sent or logged.</CardDescription>
        </CardHeader>
        <CardContent>
          <ReminderRunner today={ymdKey(istNow())} />
        </CardContent>
      </Card>
    </>
  );
}
