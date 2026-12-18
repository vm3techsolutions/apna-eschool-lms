"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Download } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Input, Select, StatusBadge, Button } from "@/components/ui";
import { useGetQuery } from "@/store";
import { dt, downloadCsv } from "@/lib/format";

export default function Schools() {
  const [f, setF] = useState({ q: "", status: "", state: "", page: 1 });
  const { data, isLoading, error } = useGetQuery({ url: "/admin/schools", params: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
  const filters = useGetQuery("/public/filters");
  const router = useRouter();
  const pages = data ? Math.ceil(data.total / data.pageSize) : 1;
  return (
    <>
      <PageHeader title="Schools" subtitle="Partner schools, their status and onboarding." actions={<>
        <Button variant="secondary" onClick={() => downloadCsv("schools.csv", (data?.items || []).map((s) => ({ code: s.code, name: s.displayName, state: s.state, district: s.district, boards: s.boards.join("/"), status: s.status, subdomain: s.subdomain, onboarded: dt(s.createdAt) })))} data-testid="schools-export"><Download className="w-4 h-4" />Export</Button>
        <Link href="/admin/schools/new" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-brand text-white text-sm font-medium hover:bg-brand-hover" data-testid="btn-add-school"><Plus className="w-4 h-4" />Add school</Link>
      </>} />
      <div className="grid sm:grid-cols-3 gap-3 mb-4">
        <Input placeholder="Search name, code or district" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value, page: 1 })} data-testid="schools-search" />
        <Select placeholder="All statuses" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })} options={["DRAFT", "PENDING", "ACTIVE", "SUSPENDED", "DEACTIVATED"]} data-testid="schools-filter-status" />
        <Select placeholder="All states" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value, page: 1 })} options={filters.data?.states || []} data-testid="schools-filter-state" />
      </div>
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data && (
        <>
          <Table testid="schools-table" rows={data.items} onRowClick={(r) => router.push(`/admin/schools/${r.id}`)} columns={[
            { key: "name", label: "School", render: (r) => <div className="flex items-center gap-3"><img src={r.logoUrl} alt="" className="w-8 h-8 rounded-md" /><div><p className="font-medium">{r.displayName}</p><p className="text-xs text-grey">{r.code}</p></div></div> },
            { key: "loc", label: "Location", render: (r) => `${r.district}, ${r.state}` },
            { key: "boards", label: "Board", render: (r) => r.boards.join(", ") },
            { key: "subdomain", label: "Address", render: (r) => <span className="text-xs">{r.subdomain}.apnaeschool.com</span> },
            { key: "users", label: "Users", render: (r) => r._count.members },
            { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
            { key: "createdAt", label: "Onboarded", render: (r) => dt(r.createdAt) },
          ]} />
          <div className="flex justify-end gap-2 mt-4 text-sm items-center"><span className="text-grey">Page {data.page} of {pages || 1}</span><Button size="sm" variant="secondary" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}>Prev</Button><Button size="sm" variant="secondary" disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>Next</Button></div>
        </>
      )}
    </>
  );
}
