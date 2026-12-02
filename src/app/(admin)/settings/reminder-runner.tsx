"use client";

import { useFormState } from "react-dom";
import { previewReminders, sendRemindersNow } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, Input, Select } from "@/components/ui/primitives";

export function ReminderRunner({ today }: { today: string }) {
  const [preview, previewAction] = useFormState(previewReminders, null);
  const [sent, sendAction] = useFormState(sendRemindersNow, null);
  const output = sent ?? preview;

  const fields = (
    <>
      <Field label="Pretend today is">
        <Input name="date" type="date" defaultValue={today} />
      </Field>
      <Field label="Run">
        <Select name="slot" defaultValue="morning">
          <option value="morning">Morning (1st / 3rd / closures)</option>
          <option value="evening">Evening (4th summary)</option>
        </Select>
      </Field>
    </>
  );

  return (
    <div className="space-y-4">
      <form action={previewAction} className="grid items-end gap-3 sm:grid-cols-3">
        {fields}
        <SubmitButton variant="secondary" pendingText="Running…">Preview (dry run)</SubmitButton>
      </form>
      <form action={sendAction} className="flex flex-wrap items-center gap-3 border-t pt-4">
        <input type="hidden" name="slot" value="morning" />
        <p className="flex-1 text-xs text-muted-foreground">Send today&apos;s morning reminders for real (skips anything already sent this month).</p>
        <SubmitButton variant="outline" size="sm" pendingText="Sending…" confirm="Send today's reminders now?">Send today&apos;s reminders</SubmitButton>
      </form>
      {output && (
        <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap rounded-lg border bg-background p-4 text-xs leading-relaxed text-muted-foreground">{output}</pre>
      )}
    </div>
  );
}
