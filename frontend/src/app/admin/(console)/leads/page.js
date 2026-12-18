"use client";
import { PageHeader, Table, Loading, ErrorBox, Select, Badge } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { dtt } from "@/lib/format";

export default function Leads() {
  const { data = [], isLoading, error } = useGetQuery("/admin/leads");
  const [mutate] = useMutateMutation();
  return (
    <>
      <PageHeader title="Leads" subtitle="Demo requests and enquiries from the public website." />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : <Table testid="leads-table" rows={data} columns={[
        { key: "type", label: "Type", render: (r) => <Badge tone={r.type === "SCHOOL_DEMO" ? "brand" : "info"}>{r.type === "SCHOOL_DEMO" ? "School demo" : "Student enquiry"}</Badge> },
        { key: "name", label: "Contact", render: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-grey">{r.email} · {r.phone}</p></div> },
        { key: "schoolName", label: "School / city", render: (r) => [r.schoolName, r.city].filter(Boolean).join(", ") || "—" },
        { key: "message", label: "Message", render: (r) => <span className="text-xs">{r.message || "—"}</span> },
        { key: "createdAt", label: "Received", render: (r) => dtt(r.createdAt) },
        { key: "status", label: "Status", render: (r) => <Select className="!py-1.5 text-xs" value={r.status} onChange={(e) => mutate({ url: `/admin/leads/${r.id}`, method: "PATCH", body: { status: e.target.value } })} options={["NEW", "CONTACTED", "CONVERTED", "CLOSED"]} data-testid="lead-status" /> },
      ]} />}
    </>
  );
}
