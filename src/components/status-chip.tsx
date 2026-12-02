import { Badge } from "@/components/ui/primitives";
import type { FriendStatus } from "@/lib/ledger";

const MAP: Record<FriendStatus, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  paid: { label: "Paid", tone: "success" },
  due: { label: "Due", tone: "warning" },
  overdue: { label: "Overdue", tone: "danger" },
  upcoming: { label: "Upcoming", tone: "neutral" },
  closed: { label: "Closed", tone: "neutral" },
};

export function StatusChip({ status }: { status: FriendStatus }) {
  const s = MAP[status];
  return (
    <Badge tone={s.tone}>
      <span className="size-1.5 rounded-full bg-current" />
      {s.label}
    </Badge>
  );
}
