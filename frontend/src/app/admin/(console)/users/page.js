"use client";
import { useState } from "react";
import { Eye } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Button, Input, Select, StatusBadge, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { api } from "@/lib/api";
import { ago, dt } from "@/lib/format";

export default function Users() {
  const [f, setF] = useState({ q: "", role: "", status: "", schoolId: "" });
  const { data, isLoading, error } = useGetQuery({ url: "/admin/users", params: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
  const [mutate] = useMutateMutation();
  const [revealed, setRevealed] = useState({});
  const toast = useToast();
  const reveal = async (id) => { try { setRevealed({ ...revealed, [id]: await api.post(`/admin/users/${id}/reveal`) }); toast.success("Revealed — this action was logged"); } catch (e) { toast.error(e); } };
  const setStatus = async (u, status) => { const r = await mutate({ url: `/admin/users/${u.id}/status`, method: "POST", body: { status } }); r.error ? toast.error(r.error) : toast.success(`User ${status.toLowerCase()}`); };
  return (
    <>
      <PageHeader title="Users & support" subtitle="Personal data is masked by default. Revealing it is audit-logged." />
      <div className="grid sm:grid-cols-4 gap-3 mb-4">
        <Input placeholder="Name, mobile, email or user ID" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} data-testid="users-search" />
        <Select placeholder="All roles" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} options={["STUDENT", "TEACHER", "PRINCIPAL"]} data-testid="users-filter-role" />
        <Select placeholder="All statuses" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={["ACTIVE", "INVITED", "PENDING_APPROVAL", "INACTIVE", "SUSPENDED"]} data-testid="users-filter-status" />
        <Select placeholder="Any school" value={f.schoolId} onChange={(e) => setF({ ...f, schoolId: e.target.value })} options={[{ value: "none", label: "Independent (no school)" }]} data-testid="users-filter-school" />
      </div>
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data && (
        <Table testid="users-table" rows={data.items} columns={[
          { key: "name", label: "User", render: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-grey" data-testid="user-contact">{revealed[r.id] ? `${revealed[r.id].email || ""} · ${revealed[r.id].mobile || ""}` : `${r.email || "—"} · ${r.mobile || "—"}`}</p></div> },
          { key: "role", label: "Role" },
          { key: "school", label: "School", render: (r) => r.school?.displayName || "Independent" },
          { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
          { key: "createdAt", label: "Registered", render: (r) => dt(r.createdAt) },
          { key: "last", label: "Last sign-in", render: (r) => ago(r.lastLoginAt) },
          { key: "a", label: "", render: (r) => <div className="flex gap-2 justify-end"><Button size="sm" variant="ghost" onClick={() => reveal(r.id)} aria-label="Reveal contact" data-testid="user-reveal"><Eye className="w-4 h-4" /></Button>{r.status === "ACTIVE" ? <Button size="sm" variant="danger" onClick={() => setStatus(r, "SUSPENDED")} data-testid="user-suspend">Suspend</Button> : ["INACTIVE", "SUSPENDED"].includes(r.status) && <Button size="sm" variant="secondary" onClick={() => setStatus(r, "ACTIVE")} data-testid="user-reactivate">Reactivate / unlock</Button>}</div> },
        ]} />
      )}
    </>
  );
}
