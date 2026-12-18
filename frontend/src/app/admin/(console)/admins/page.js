"use client";
import { useState } from "react";
import { useSelector } from "react-redux";
import { Plus } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Button, Modal, Field, Input, StatusBadge, Badge, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { ago } from "@/lib/format";

const ROLES = ["SUPER_ADMIN", "ONBOARDING_MANAGER", "CONTENT_MANAGER", "FINANCE_MANAGER", "SUPPORT_EXECUTIVE"];
const label = (r) => r.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

function RolePicker({ value, onChange }) {
  return (
    <div className="space-y-2">{ROLES.map((r) => (
      <label key={r} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.includes(r)} onChange={(e) => onChange(e.target.checked ? (r === "SUPER_ADMIN" ? [r] : [...value.filter((x) => x !== "SUPER_ADMIN"), r]) : value.filter((x) => x !== r))} data-testid={`role-${r.toLowerCase()}`} />{label(r)}</label>
    ))}<p className="text-xs text-grey">Super Admin cannot be combined with other roles. Finance + Support/Content/Onboarding is a risky combination and needs confirmation.</p></div>
  );
}

export default function Admins() {
  const me = useSelector((s) => s.auth.user);
  const { data = [], isLoading, error } = useGetQuery("/admin/admins");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [f, setF] = useState(null);
  const [edit, setEdit] = useState(null);
  const [link, setLink] = useState(null);
  const toast = useToast();
  const withRisk = async (args, ok) => {
    let r = await mutate(args);
    if (r.error?.status === 409 && /Risky/.test(r.error.data?.detail || "") && confirm(`${r.error.data.detail}. Confirm as Super Admin?`)) r = await mutate({ ...args, body: { ...args.body, confirmRisky: true } });
    if (r.error) toast.error(r.error); else toast.success(ok);
    return r;
  };
  return (
    <>
      <PageHeader title="Admin users" subtitle="Effective permissions are the union of an admin's roles. At least two active Super Admins must remain." actions={<Button variant="brand" onClick={() => setF({ name: "", email: "", roles: [] })} data-testid="btn-add-admin"><Plus className="w-4 h-4" />Add admin</Button>} />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : <Table testid="admins-table" rows={data} columns={[
        { key: "name", label: "Admin", render: (r) => <div><p className="font-medium">{r.name} {r.id === me.id && <span className="text-xs text-grey">(you)</span>}</p><p className="text-xs text-grey">{r.email}</p></div> },
        { key: "roles", label: "Roles", render: (r) => <div className="flex flex-wrap gap-1">{r.adminRoles.map((x) => <Badge key={x} tone="brand">{label(x)}</Badge>)}{r.risky.length > 0 && <Badge tone="danger">risky combination</Badge>}</div> },
        { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
        { key: "secondStep", label: "Second step" },
        { key: "last", label: "Last sign-in", render: (r) => ago(r.lastLoginAt) },
        { key: "a", label: "", render: (r) => r.id !== me.id && r.status !== "INVITED" && <div className="flex gap-2 justify-end"><Button size="sm" variant="secondary" onClick={() => setEdit({ id: r.id, roles: r.adminRoles })} data-testid="admin-edit-roles">Roles</Button><Button size="sm" variant={r.status === "ACTIVE" ? "danger" : "secondary"} onClick={() => withRisk({ url: `/admin/admins/${r.id}`, method: "PATCH", body: { status: r.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } }, "Admin updated")} data-testid="admin-toggle">{r.status === "ACTIVE" ? "Deactivate" : "Activate"}</Button></div> },
      ]} />}
      <Modal open={!!f} onClose={() => setF(null)} title="Add admin" testid="add-admin-modal" footer={<Button loading={saving} onClick={async () => { const r = await withRisk({ url: "/admin/admins", method: "POST", body: f }, "Invitation created (valid 48 hours)"); if (!r.error) { setF(null); setLink(r.data.inviteLink); } }} data-testid="add-admin-submit">Send invitation</Button>}>
        {f && <div className="space-y-4"><Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="admin-name" /></Field><Field label="Work email"><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="admin-email" /></Field><RolePicker value={f.roles} onChange={(roles) => setF({ ...f, roles })} /></div>}
      </Modal>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Edit roles" testid="edit-roles-modal" footer={<Button loading={saving} onClick={async () => { const r = await withRisk({ url: `/admin/admins/${edit.id}`, method: "PATCH", body: { roles: edit.roles } }, "Roles updated"); if (!r.error) setEdit(null); }} data-testid="edit-roles-submit">Save roles</Button>}>
        {edit && <RolePicker value={edit.roles} onChange={(roles) => setEdit({ ...edit, roles })} />}
      </Modal>
      <Modal open={!!link} onClose={() => setLink(null)} title="Admin invitation" testid="invite-modal"><p className="text-sm">Email delivery isn't connected yet. Share this link (valid 48 hours):</p><p className="text-xs bg-panel rounded-lg p-3 break-all mt-2">{typeof window !== "undefined" && window.location.origin}{link}</p></Modal>
    </>
  );
}
