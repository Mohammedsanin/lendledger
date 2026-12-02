import Link from "next/link";
import { FriendForm } from "@/components/friend-form";
import { StatusChip } from "@/components/status-chip";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { istNow } from "@/lib/dates";
import { loadAll } from "@/lib/data";
import { rupees } from "@/lib/money";
import { createServiceClient } from "@/lib/supabase/service";
import { buildViews } from "@/lib/views";

export const metadata = { title: "Friends" };

export default async function FriendsPage() {
  const data = await loadAll(createServiceClient());
  const { friends } = buildViews(data, istNow());

  return (
    <>
      <h1 className="text-2xl font-semibold">Friends</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {friends.map((f) => (
          <Link key={f.friend.id} href={`/friends/${f.friend.id}`}>
            <Card className="h-full transition-colors hover:border-primary/40">
              <CardContent className="space-y-3 pt-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{f.friend.name}</p>
                    <p className="text-xs text-muted-foreground">{f.friend.phone}</p>
                  </div>
                  <StatusChip status={f.status} />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="text-muted-foreground">Due this month</p>
                    <p className="num text-sm font-medium">{rupees(f.dueThisMonth)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Outstanding</p>
                    <p className="num text-sm font-medium">{rupees(f.outstanding)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <Card id="new">
        <CardHeader>
          <CardTitle>Add a friend</CardTitle>
        </CardHeader>
        <CardContent>
          <FriendForm />
        </CardContent>
      </Card>
    </>
  );
}
