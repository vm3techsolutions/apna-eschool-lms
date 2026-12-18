"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Input, Button } from "@/components/ui";
import { useGetQuery } from "@/store";
import { dtt, downloadCsv } from "@/lib/format";

export default function Audit() {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useGetQuery({ url: "/admin/audit", params: { page, pageSize: 50, ...(action ? { action } : {}) } });
  return (
    <>
      <PageHeader title="Audit log" subtitle="Immutable record of privileged actions: who, when, role used, IP and before/after values." actions={<Button variant="secondary" onClick={() => downloadCsv("audit-log.csv", (data?.items || []).map((a) => ({ at: a.createdAt, actor: a.actorName, role: a.actorRole, grantedBy: a.grantedBy, action: a.action, entity: a.entity, entityId: a.entityId, ip: a.ip, before: JSON.stringify(a.before), after: JSON.stringify(a.after) })))} data-testid="audit-export"><Download className="w-4 h-4" />Export</Button>} />
      <Input className="max-w-xs mb-4" placeholder="Filter by action (e.g. school.)" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} data-testid="audit-filter" />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data && (
        <>
          <Table testid="audit-table" rows={data.items} columns={[
            { key: "createdAt", label: "When", render: (r) => <span className="whitespace-nowrap">{dtt(r.createdAt)}</span> },
            { key: "actorName", label: "Actor", render: (r) => <div><p>{r.actorName || "—"}</p><p className="text-xs text-grey">{r.actorRole}{r.grantedBy && ` · via ${r.grantedBy}`}</p></div> },
            { key: "action", label: "Action", render: (r) => <span className="font-mono text-xs">{r.action}</span> },
            { key: "entity", label: "Item", render: (r) => `${r.entity}${r.entityId ? ` · ${r.entityId.slice(0, 8)}` : ""}` },
            { key: "ch", label: "Before → After", render: (r) => <span className="text-xs text-grey break-all">{r.before ? JSON.stringify(r.before).slice(0, 80) : "—"} → {r.after ? JSON.stringify(r.after).slice(0, 80) : "—"}</span> },
            { key: "ip", label: "IP", render: (r) => <span className="text-xs">{r.ip}</span> },
          ]} />
          <div className="flex justify-end gap-2 mt-4"><Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</Button><Button size="sm" variant="secondary" disabled={page * 50 >= data.total} onClick={() => setPage(page + 1)}>Next</Button></div>
        </>
      )}
    </>
  );
}
