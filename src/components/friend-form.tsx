import { saveFriend } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { Field, Input } from "@/components/ui/primitives";
import type { Friend } from "@/lib/types";

export function FriendForm({ friend }: { friend?: Friend }) {
  return (
    <form action={saveFriend} className="grid gap-4 sm:grid-cols-2">
      {friend && <input type="hidden" name="id" value={friend.id} />}
      <Field label="Name">
        <Input name="name" defaultValue={friend?.name} required placeholder="Rahul Menon" />
      </Field>
      <Field label="WhatsApp number" hint="10 digits; +91 is added for you">
        <Input name="phone" type="tel" defaultValue={friend?.phone} required placeholder="+91 98765 43210" />
      </Field>
      <Field label="Email (optional)" hint="Used as fallback if WhatsApp fails">
        <Input name="email" type="email" defaultValue={friend?.email ?? ""} placeholder="rahul@example.com" />
      </Field>
      <Field label="UPI note (optional)">
        <Input name="upi_note" defaultValue={friend?.upi_note ?? ""} placeholder="Pays via GPay" />
      </Field>
      <div className="sm:col-span-2">
        <SubmitButton>{friend ? "Save changes" : "Add friend"}</SubmitButton>
      </div>
    </form>
  );
}
