import type { PlannedMessage } from "./reminders";
import { phoneDigits } from "./templates";
import type { Channel, ReminderKind } from "./types";

export interface DeliveryResult {
  channel: Channel;
  status: "sent" | "failed" | "manual";
  recipient: string | null;
  error?: string;
  link?: string | null;
}

const TEMPLATE_ENV: Record<ReminderKind, string> = {
  friendly: "WHATSAPP_TEMPLATE_REMINDER",
  firm: "WHATSAPP_TEMPLATE_FIRM",
  summary: "WHATSAPP_TEMPLATE_SUMMARY",
  closed_friend: "WHATSAPP_TEMPLATE_CLOSED",
  closed_me: "WHATSAPP_TEMPLATE_CLOSED",
};

export function whatsappConfigured(kind?: ReminderKind): boolean {
  const base = !!process.env.WHATSAPP_TOKEN && !!process.env.WHATSAPP_PHONE_NUMBER_ID;
  return kind ? base && !!process.env[TEMPLATE_ENV[kind]] : base;
}

export function emailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.RESEND_FROM;
}

/** WhatsApp template params may not contain newlines, tabs or 4+ consecutive spaces. */
function cleanParam(s: string): string {
  return s.replace(/[\n\t]+/g, " · ").replace(/ {4,}/g, "   ").slice(0, 1000) || "-";
}

async function sendWhatsApp(msg: PlannedMessage): Promise<void> {
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID!;
  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: phoneDigits(msg.recipient.phone!),
      type: "template",
      template: {
        name: process.env[TEMPLATE_ENV[msg.kind]],
        language: { code: process.env.WHATSAPP_TEMPLATE_LANG || "en" },
        components: [
          { type: "body", parameters: msg.waParams.map((t) => ({ type: "text", text: cleanParam(t) })) },
        ],
      },
    }),
  });
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

async function sendEmail(msg: PlannedMessage): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESEND_FROM,
      to: [msg.recipient.email],
      subject: msg.subject,
      text: msg.text,
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

/** WhatsApp (approved template) → email (Resend) → manual wa.me link. */
export async function deliver(msg: PlannedMessage): Promise<DeliveryResult> {
  const errors: string[] = [];

  if (msg.recipient.phone && whatsappConfigured(msg.kind)) {
    try {
      await sendWhatsApp(msg);
      return { channel: "whatsapp", status: "sent", recipient: msg.recipient.phone };
    } catch (e) {
      errors.push((e as Error).message);
    }
  }

  if (msg.recipient.email && emailConfigured()) {
    try {
      await sendEmail(msg);
      return { channel: "email", status: "sent", recipient: msg.recipient.email, error: errors[0] };
    } catch (e) {
      errors.push((e as Error).message);
    }
  }

  return {
    channel: "manual",
    status: "manual",
    recipient: msg.recipient.phone ?? msg.recipient.email,
    link: msg.waLink,
    error: errors.join(" | ") || undefined,
  };
}
