"use client";
import { use, useState } from "react";
import { PageHeader, Card, Loading, ErrorBox, Tabs, StatusBadge, Badge, Button, Modal, Field, Input, Textarea, Table, Toggle, useToast, EmailNotice } from "@/components/ui";
import UploadButton from "@/components/UploadButton";
import { useGetQuery, useMutateMutation } from "@/store";
import { api } from "@/lib/api";
import { dt, dtt } from "@/lib/format";

export default function SchoolDetail({ params }) {
  const { id } = use(params);
  const { data: s, isLoading, error } = useGetQuery(`/admin/schools/${id}`);
  const courseOpts = useGetQuery("/admin/courses/options");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [tab, setTab] = useState("overview");
  const [brand, setBrand] = useState(null);
  const [status, setStatus] = useState(null);
  const [impact, setImpact] = useState(null);
  const [newP, setNewP] = useState(null);
  const [link, setLink] = useState(null);
  const [courses, setCourses] = useState(null);
  const toast = useToast();
  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const run = async (args, ok) => { const r = await mutate(args); if (r.error) toast.error(r.error); else ok && toast.success(ok); return r; };
  const b = brand || s;
  const openStatus = async (next) => { setImpact(await api.get(`/admin/schools/${id}/impact`)); setStatus({ status: next, reason: "" }); };
  const selCourses = courses ?? s.courses.map((c) => c.courseId);

  return (
    <>
      <PageHeader title={s.displayName} subtitle={`${s.code} · ${s.subdomain}.apnaeschool.com · ${s.district}, ${s.state}`} actions={<>
        <StatusBadge status={s.status} data-testid="school-status" />
        {s.status !== "ACTIVE" && <Button size="sm" onClick={() => openStatus("ACTIVE")} data-testid="school-activate">Activate</Button>}
        {s.status === "ACTIVE" && <Button size="sm" variant="danger" onClick={() => openStatus("SUSPENDED")} data-testid="school-suspend">Suspend</Button>}
        {s.status !== "DEACTIVATED" && <Button size="sm" variant="danger" onClick={() => openStatus("DEACTIVATED")} data-testid="school-deactivate">Deactivate</Button>}
      </>} />
      {!s.signatureUrl && <div className="mb-4"><Badge tone="danger" data-testid="signature-missing">Signature missing — school certificates are blocked until the Principal signature is uploaded</Badge></div>}
      <Tabs testid="school-tabs" value={tab} onChange={setTab} tabs={[{ value: "overview", label: "Overview" }, { value: "branding", label: "Branding" }, { value: "principal", label: "Principal & staff" }, { value: "courses", label: "Courses" }, { value: "activity", label: "Activity log" }]} />
      {tab === "overview" && (
        <div className="grid md:grid-cols-2 gap-6">
          <Card><dl className="grid grid-cols-2 gap-4 text-sm">{[["Legal name", s.legalName], ["Boards", s.boards.join(", ")], ["Medium", s.medium], ["Classes", `${s.classFrom}–${s.classTo}`], ["UDISE", s.udise || "—"], ["Academic year", s.academicYear], ["Phone", s.phone], ["Email", s.email], ["Address", `${s.address}, ${s.pin}`], ["Onboarded", dt(s.createdAt)]].map(([k, v]) => <div key={k}><dt className="text-xs text-grey">{k}</dt><dd>{v}</dd></div>)}</dl></Card>
          <Card><h3 className="font-semibold mb-3">Counts (read-only)</h3><div className="grid grid-cols-2 gap-3 text-sm" data-testid="school-counts">{[["Principals", s.counts.PRINCIPAL], ["Teachers", s.counts.TEACHER], ["Students", s.counts.STUDENT], ["Classes", s.counts.classes]].map(([k, v]) => <div key={k} className="bg-panel rounded-lg p-3"><p className="text-xs text-grey">{k}</p><p className="font-heading text-xl font-bold">{v || 0}</p></div>)}</div>
            <div className="mt-4 text-sm space-y-1"><p>Principal approval for new students: <b>{s.requireApproval ? "On" : "Off"}</b></p>{s.suspendReason && <p className="text-red-700">Suspension reason: {s.suspendReason}</p>}{s.internalNotes && <p className="text-grey">Notes: {s.internalNotes}</p>}</div></Card>
        </div>
      )}
      {tab === "branding" && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="space-y-4">
            <Field label="Logo"><div className="flex items-center gap-3"><img src={b.logoUrl} alt="" className="w-12 h-12 rounded-lg border" /><UploadButton kind="logo" testid="branding-logo-upload" onDone={(url) => setBrand({ ...b, logoUrl: url })} /></div></Field>
            <Field label="Display name"><Input value={b.displayName} onChange={(e) => setBrand({ ...b, displayName: e.target.value })} data-testid="branding-display-name" /></Field>
            <Field label="Tagline"><Input value={b.tagline || ""} onChange={(e) => setBrand({ ...b, tagline: e.target.value })} data-testid="branding-tagline" /></Field>
            <div className="grid grid-cols-2 gap-3">{["primaryColor", "secondaryColor"].map((k) => <Field key={k} label={k === "primaryColor" ? "Primary" : "Secondary"}><div className="flex gap-2"><input type="color" value={b[k]} onChange={(e) => setBrand({ ...b, [k]: e.target.value })} className="h-10 w-12 rounded border" /><Input value={b[k]} onChange={(e) => setBrand({ ...b, [k]: e.target.value })} data-testid={`branding-${k}`} /></div></Field>)}</div>
            <Field label="Principal signature" hint="PNG/JPG, max 1 MB"><div className="flex items-center gap-3">{b.signatureUrl && <img src={b.signatureUrl} alt="" className="h-10" />}<UploadButton kind="signature" testid="branding-signature-upload" onDone={(url) => setBrand({ ...b, signatureUrl: url })} /></div></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Signatory name"><Input value={b.signatoryName || ""} onChange={(e) => setBrand({ ...b, signatoryName: e.target.value })} /></Field><Field label="Designation"><Input value={b.signatoryDesignation || ""} onChange={(e) => setBrand({ ...b, signatoryDesignation: e.target.value })} /></Field></div>
            <Toggle checked={b.showPoweredBy} onChange={(v) => setBrand({ ...b, showPoweredBy: v })} label='Show "Powered by Apna E-School"' />
            <Toggle checked={b.allowPrincipalBranding} onChange={(v) => setBrand({ ...b, allowPrincipalBranding: v })} label="Allow Principal to edit profile" />
            <Button disabled={!brand} loading={saving} onClick={async () => { const { logoUrl, displayName, tagline, primaryColor, secondaryColor, signatureUrl, signatoryName, signatoryDesignation, allowPrincipalBranding } = brand; const r = await run({ url: `/admin/schools/${id}`, method: "PATCH", body: { logoUrl, displayName, tagline, primaryColor, secondaryColor, signatureUrl, signatoryName, signatoryDesignation, allowPrincipalBranding } }, "Branding saved (audited)"); if (!r.error) setBrand(null); }} data-testid="branding-save">Save branding</Button>
          </Card>
          <div className="space-y-4" data-testid="branding-previews">
            <p className="text-sm font-semibold">Preview</p>
            <div className="rounded-xl overflow-hidden border border-gray-200"><div className="p-4 text-white flex items-center gap-3" style={{ background: b.primaryColor }}><img src={b.logoUrl} alt="" className="w-10 h-10 rounded bg-white" /><div><p className="font-bold">{b.displayName}</p><p className="text-xs opacity-80">{b.tagline}</p></div></div><div className="p-4 bg-white text-sm">Dashboard sidebar & login page use this theme.</div></div>
            <div className="rounded-xl border-4 p-6 bg-white text-center" style={{ borderColor: b.secondaryColor }}><img src={b.logoUrl} alt="" className="w-10 h-10 mx-auto" /><p className="font-heading font-bold mt-2">Certificate of Completion</p><p className="text-xs text-grey">{b.displayName}</p><div className="flex justify-around mt-6 text-xs"><div>{b.signatureUrl ? <img src={b.signatureUrl} alt="" className="h-8 mx-auto" /> : <span className="text-red-600">Signature missing</span>}<p className="border-t mt-1 pt-1">{b.signatoryName} · {b.signatoryDesignation}</p></div><div><p className="h-8" /><p className="border-t mt-1 pt-1">Apna E-School · Authorised signatory</p></div></div></div>
          </div>
        </div>
      )}
      {tab === "principal" && (
        <Card>
          <Table testid="school-principals" rows={s.principals} columns={[{ key: "name", label: "Name" }, { key: "email", label: "Email (masked)" }, { key: "mobile", label: "Mobile (masked)" }, { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> }, { key: "inv", label: "Invite expires", render: (r) => (r.status === "INVITED" ? dt(r.inviteExpires) : "—") }]} />
          <div className="flex gap-2 mt-4">
            {s.principals.some((x) => x.status === "INVITED") && <Button variant="secondary" onClick={async () => { const r = await run({ url: `/admin/schools/${id}/principal/resend`, method: "POST" }); if (!r.error) setLink(r.data); }} data-testid="principal-resend">Resend invitation</Button>}
            <Button variant="secondary" onClick={() => setNewP({ name: "", email: "", mobile: "" })} data-testid="principal-change">Change Principal</Button>
          </div>
        </Card>
      )}
      {tab === "courses" && (
        <Card>
          <p className="text-sm text-grey mb-3">Courses available to this school. The Principal can assign only these to classes.</p>
          <div className="grid sm:grid-cols-2 gap-2">{(courseOpts.data || []).map((c) => <label key={c.id} className="flex items-center gap-2 text-sm border border-gray-200 rounded-lg px-3 py-2"><input type="checkbox" checked={selCourses.includes(c.id)} onChange={(e) => setCourses(e.target.checked ? [...selCourses, c.id] : selCourses.filter((x) => x !== c.id))} data-testid={`school-course-${c.code}`} />{c.title}<Badge>{c.visibility}</Badge></label>)}</div>
          <Button className="mt-4" disabled={courses === null} loading={saving} onClick={async () => { const r = await run({ url: `/admin/schools/${id}/courses`, method: "PUT", body: { courseIds: selCourses } }, "School courses updated"); if (!r.error) setCourses(null); }} data-testid="school-courses-save">Save</Button>
        </Card>
      )}
      {tab === "activity" && <Table testid="school-activity" rows={s.activity} columns={[{ key: "createdAt", label: "When", render: (r) => dtt(r.createdAt) }, { key: "actorName", label: "By" }, { key: "actorRole", label: "Role" }, { key: "action", label: "Action" }]} />}

      <Modal open={!!status} onClose={() => setStatus(null)} title={`${status?.status === "ACTIVE" ? "Activate" : status?.status === "SUSPENDED" ? "Suspend" : "Deactivate"} school`} testid="status-modal" footer={<Button variant={status?.status === "ACTIVE" ? "primary" : "danger"} loading={saving} onClick={async () => { const r = await run({ url: `/admin/schools/${id}/status`, method: "POST", body: status }, "School status updated"); if (!r.error) setStatus(null); }} data-testid="status-confirm">Confirm</Button>}>
        {impact && <p className="text-sm">This affects {impact.PRINCIPAL || 0} Principal(s), {impact.TEACHER || 0} teacher(s) and {impact.STUDENT || 0} student(s). {status?.status !== "ACTIVE" && "Staff sessions end immediately. Students keep access to courses they bought."}</p>}
        {status?.status === "SUSPENDED" && <Field label="Reason (required)" className="mt-4"><Textarea rows={2} value={status.reason} onChange={(e) => setStatus({ ...status, reason: e.target.value })} data-testid="status-reason" /></Field>}
      </Modal>
      <Modal open={!!newP} onClose={() => setNewP(null)} title="Change Principal" testid="change-principal-modal" footer={<Button variant="danger" loading={saving} onClick={async () => { const r = await run({ url: `/admin/schools/${id}/principal`, method: "POST", body: newP }, "Principal changed"); if (!r.error) { setNewP(null); setLink(r.data); } }} data-testid="change-principal-submit">Replace Principal</Button>}>
        {newP && <div className="space-y-3"><p className="text-xs text-grey">The current Principal is deactivated and kept in history. A new signature is required before certificates can be issued.</p>{["name", "email", "mobile"].map((k) => <Field key={k} label={k[0].toUpperCase() + k.slice(1)}><Input value={newP[k]} onChange={(e) => setNewP({ ...newP, [k]: e.target.value })} data-testid={`new-principal-${k}`} /></Field>)}</div>}
      </Modal>
      <Modal open={!!link} onClose={() => setLink(null)} title="Invitation link" testid="invite-modal"><EmailNotice data={link} days="7 days" /><p className="text-xs bg-panel rounded-lg p-3 break-all mt-2" data-testid="invite-link">{typeof window !== "undefined" && window.location.origin}{link?.inviteLink}</p></Modal>
    </>
  );
}
