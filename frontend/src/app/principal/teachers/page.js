"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Button, Modal, Field, Input, Select, StatusBadge, Badge, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { ago } from "@/lib/format";

export default function Teachers() {
  const [q, setQ] = useState("");
  const { data = [], isLoading, error } = useGetQuery({ url: "/principal/teachers", params: q ? { q } : {} });
  const classes = useGetQuery("/principal/classes");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ name: "", email: "", mobile: "", employeeId: "", qualification: "" });
  const [invite, setInvite] = useState(null);
  const [assign, setAssign] = useState(null);
  const [a, setA] = useState({ classId: "", sectionId: "", subject: "" });
  const toast = useToast();
  const sectionName = (id) => { for (const c of classes.data || []) { const s = c.sections.find((x) => x.id === id); if (s) return `${c.name}-${s.name}`; } return "?"; };

  const create = async () => {
    const r = await mutate({ url: "/principal/teachers", method: "POST", body: f });
    if (r.error) return toast.error(r.error);
    setAdd(false); setInvite(r.data.inviteLink); setF({ name: "", email: "", mobile: "", employeeId: "", qualification: "" });
  };
  const toggle = async (t) => {
    const r = await mutate({ url: `/principal/teachers/${t.id}`, method: "PATCH", body: { status: t.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } });
    r.error ? toast.error(r.error) : toast.success("Teacher updated");
  };
  const doAssign = async () => {
    const r = await mutate({ url: `/principal/teachers/${assign.id}/assignments`, method: "POST", body: a });
    if (r.error) return toast.error(r.error);
    toast.success("Assignment added"); setAssign(null);
  };
  const cls = (classes.data || []).find((c) => c.id === a.classId);

  return (
    <>
      <PageHeader title="Teachers" subtitle="Invite teachers and assign them to classes, sections and subjects." actions={<Button onClick={() => setAdd(true)} data-testid="btn-add-teacher"><Plus className="w-4 h-4" />Add teacher</Button>} />
      <Input className="max-w-sm mb-4" placeholder="Search teachers" value={q} onChange={(e) => setQ(e.target.value)} data-testid="teacher-search" />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : (
        <Table testid="teachers-table" rows={data} columns={[
          { key: "name", label: "Teacher", render: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-grey">{r.email} · {r.mobile}</p></div> },
          { key: "employeeId", label: "Employee ID", render: (r) => r.employeeId || "—" },
          { key: "asg", label: "Assignments", render: (r) => <div className="flex flex-wrap gap-1">{r.teacherAssignments.map((x) => <span key={x.id} className="inline-flex items-center gap-1 text-xs bg-gray-100 rounded-full px-2 py-0.5">{sectionName(x.sectionId)} · {x.subject}<button aria-label="Remove assignment" onClick={() => mutate({ url: `/principal/assignments/${x.id}`, method: "DELETE" })} data-testid="remove-assignment"><Trash2 className="w-3 h-3 text-gray-400 hover:text-red-600" /></button></span>)}{r.teacherAssignments.length === 0 && <span className="text-xs text-grey">None</span>}</div> },
          { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
          { key: "last", label: "Last sign-in", render: (r) => ago(r.lastLoginAt) },
          { key: "act", label: "", render: (r) => <div className="flex gap-2 justify-end"><Button size="sm" variant="secondary" onClick={() => { setAssign(r); setA({ classId: "", sectionId: "", subject: "" }); }} data-testid="btn-assign-teacher">Assign</Button>{r.status !== "INVITED" && <Button size="sm" variant={r.status === "ACTIVE" ? "danger" : "secondary"} onClick={() => toggle(r)} data-testid="btn-toggle-teacher">{r.status === "ACTIVE" ? "Deactivate" : "Activate"}</Button>}</div> },
        ]} />
      )}
      <Modal open={add} onClose={() => setAdd(false)} title="Add teacher" testid="add-teacher-modal" footer={<Button onClick={create} loading={saving} data-testid="add-teacher-submit">Send invitation</Button>}>
        <div className="grid sm:grid-cols-2 gap-4">
          {[["name", "Full name"], ["email", "Email"], ["mobile", "Mobile"], ["employeeId", "Employee ID (optional)"], ["qualification", "Qualification (optional)"]].map(([k, l]) => <Field key={k} label={l}><Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`teacher-${k}`} /></Field>)}
        </div>
      </Modal>
      <Modal open={!!invite} onClose={() => setInvite(null)} title="Invitation created" testid="invite-modal">
        <p className="text-sm">Email delivery isn't connected yet, so share this activation link with the teacher (valid 7 days):</p>
        <p className="mt-3 text-xs bg-panel rounded-lg p-3 break-all" data-testid="invite-link">{typeof window !== "undefined" && window.location.origin}{invite}</p>
      </Modal>
      <Modal open={!!assign} onClose={() => setAssign(null)} title={`Assign ${assign?.name || ""}`} testid="assign-modal" footer={<Button onClick={doAssign} loading={saving} data-testid="assign-submit">Add assignment</Button>}>
        <div className="space-y-4">
          <Field label="Class"><Select placeholder="Select class" value={a.classId} onChange={(e) => setA({ ...a, classId: e.target.value, sectionId: "" })} options={(classes.data || []).map((c) => ({ value: c.id, label: `${c.name} (${c.academicYear})` }))} data-testid="assign-class" /></Field>
          <Field label="Section"><Select placeholder="Select section" value={a.sectionId} onChange={(e) => setA({ ...a, sectionId: e.target.value })} options={(cls?.sections || []).map((s) => ({ value: s.id, label: s.name }))} data-testid="assign-section" /></Field>
          <Field label="Subject"><Input value={a.subject} onChange={(e) => setA({ ...a, subject: e.target.value })} placeholder="Mathematics" data-testid="assign-subject" /></Field>
          <Badge tone="info">A teacher may hold several class/section/subject assignments.</Badge>
        </div>
      </Modal>
    </>
  );
}
