"use client";
import { useState } from "react";
import { PageHeader, Table, Loading, ErrorBox, Button, Tabs, Select, Modal, Field, StatusBadge, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { dt } from "@/lib/format";

export default function Approvals() {
  const [tab, setTab] = useState("PENDING");
  const { data = [], isLoading, error } = useGetQuery({ url: "/principal/requests", params: { status: tab } });
  const classes = useGetQuery("/principal/classes");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [approve, setApprove] = useState(null);
  const [f, setF] = useState({ classId: "", sectionId: "" });
  const toast = useToast();
  const decide = async (id, decision, extra = {}) => {
    const r = await mutate({ url: `/principal/requests/${id}/decision`, method: "POST", body: { decision, ...extra } });
    if (r.error) return toast.error(r.error);
    toast.success(decision === "APPROVED" ? "Student approved and linked to your school" : "Request rejected"); setApprove(null);
  };
  const cls = (classes.data || []).find((c) => c.id === f.classId);
  return (
    <>
      <PageHeader title="Student approvals" subtitle="Students who registered with your school code." />
      <Tabs testid="approval-tabs" value={tab} onChange={setTab} tabs={[{ value: "PENDING", label: "Pending" }, { value: "APPROVED", label: "Approved" }, { value: "REJECTED", label: "Rejected" }]} />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : (
        <Table testid="approvals-table" rows={data} empty={`No ${tab.toLowerCase()} requests`} columns={[
          { key: "name", label: "Student", render: (r) => <span className="font-medium">{r.name}</span> },
          { key: "contact", label: "Contact", render: (r) => <span className="text-xs">{r.email}<br />{r.mobile}</span> },
          { key: "className", label: "Stated class", render: (r) => r.className || "—" },
          { key: "createdAt", label: "Requested", render: (r) => dt(r.createdAt) },
          { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
          { key: "act", label: "", render: (r) => r.status === "PENDING" && <div className="flex gap-2 justify-end"><Button size="sm" variant="danger" onClick={() => decide(r.id, "REJECTED")} data-testid="btn-reject-request">Reject</Button><Button size="sm" onClick={() => { setApprove(r); setF({ classId: "", sectionId: "" }); }} data-testid="btn-approve-request">Approve</Button></div> },
        ]} />
      )}
      <Modal open={!!approve} onClose={() => setApprove(null)} title={`Approve ${approve?.name || ""}`} testid="approve-modal" footer={<Button onClick={() => decide(approve.id, "APPROVED", f)} loading={saving} data-testid="approve-submit">Approve & link</Button>}>
        <div className="space-y-4">
          <Field label="Class"><Select placeholder="Select class" value={f.classId} onChange={(e) => setF({ classId: e.target.value, sectionId: "" })} options={(classes.data || []).map((c) => ({ value: c.id, label: c.name }))} data-testid="approve-class" /></Field>
          <Field label="Section"><Select placeholder="Select section" value={f.sectionId} onChange={(e) => setF({ ...f, sectionId: e.target.value })} options={(cls?.sections || []).map((s) => ({ value: s.id, label: s.name }))} data-testid="approve-section" /></Field>
        </div>
      </Modal>
    </>
  );
}
