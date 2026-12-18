"use client";
import DashboardShell from "@/components/DashboardShell";
import { Button, Card, PageHeader, Loading, Empty } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { ago } from "@/lib/format";

export default function Notifications() {
  const { data = [], isLoading } = useGetQuery("/auth/notifications");
  const [mutate] = useMutateMutation();
  return (
    <DashboardShell role={["STUDENT", "TEACHER", "PRINCIPAL", "ADMIN"]}>
      <PageHeader title="Notifications" actions={<Button variant="secondary" onClick={() => mutate({ url: "/auth/notifications/read-all", method: "POST" })} data-testid="notifications-read-all">Mark all read</Button>} />
      {isLoading ? <Loading /> : data.length === 0 ? <Empty title="You're all caught up" /> : (
        <Card className="p-0 divide-y divide-gray-100" data-testid="notifications-list">
          {data.map((n) => (
            <div key={n.id} className="px-5 py-4 flex gap-3" data-testid="notification-item">
              <span className={`w-2 h-2 rounded-full mt-2 ${n.read ? "bg-gray-200" : "bg-brand"}`} />
              <div className="flex-1"><p className="font-medium text-sm">{n.title}</p><p className="text-sm text-grey">{n.body}</p></div>
              <span className="text-xs text-grey whitespace-nowrap">{ago(n.createdAt)}</span>
            </div>
          ))}
        </Card>
      )}
    </DashboardShell>
  );
}
