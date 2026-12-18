"use client";
// Add School form (SRS 6.5): school info, Principal, branding, web address, options.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader, Card, Field, Input, Select, Textarea, Toggle, Button, Badge, Modal, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { api } from "@/lib/api";
import UploadButton from "@/components/UploadButton";

const INIT = { legalName: "", displayName: "", boards: [], medium: "English", classFrom: 1, classTo: 10, address: "", state: "", district: "", pin: "", phone: "", email: "", udise: "", schoolType: "", strength: "", academicYear: "2026-27", subdomain: "", logoUrl: "", tagline: "", primaryColor: "#1D4ED8", secondaryColor: "#0F172A", accentColor: "", signatureUrl: "", signatoryName: "", signatoryDesignation: "Principal", requireApproval: true, allowSchoolCourses: false, allowPrincipalBranding: false, internalNotes: "" };

export default function NewSchool() {
  const [s, setS] = useState(INIT);
  const [p, setP] = useState({ name: "", mobile: "", email: "" });
  const [avail, setAvail] = useState(null);
  const [done, setDone] = useState(null);
  const filters = useGetQuery("/public/filters");
  const [mutate, { isLoading }] = useMutateMutation();
  const toast = useToast();
  const router = useRouter();
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value });

  useEffect(() => {
    if (!s.subdomain) return setAvail(null);
    const t = setTimeout(() => api.get("/admin/schools/subdomain-check", { name: s.subdomain }).then((r) => setAvail(r.status)).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [s.subdomain]);
  const suggest = () => setS({ ...s, subdomain: s.displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) });

  const submit = async () => {
    const school = { ...s, classFrom: Number(s.classFrom), classTo: Number(s.classTo), strength: s.strength ? Number(s.strength) : null, udise: s.udise || null };
    const r = await mutate({ url: "/admin/schools", method: "POST", body: { school, principal: p } });
    if (r.error) return toast.error(r.error);
    setDone(r.data);
  };
  const tone = { Available: "active", Taken: "danger", Reserved: "danger", Invalid: "pending" };

  return (
    <>
      <PageHeader title="Add school" subtitle="A unique school code is generated automatically." />
      <div className="space-y-6 max-w-4xl" data-testid="add-school-form">
        <Card>
          <h3 className="font-semibold mb-4">School information</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Legal name" hint="2–150 characters"><Input value={s.legalName} onChange={set("legalName")} data-testid="school-legal-name" /></Field>
            <Field label="Display name"><Input value={s.displayName} onChange={set("displayName")} data-testid="school-display-name" /></Field>
            <Field label="Boards">
              <div className="flex flex-wrap gap-2">{(filters.data?.boards || []).map((b) => <label key={b} className="text-sm flex items-center gap-1.5"><input type="checkbox" checked={s.boards.includes(b)} onChange={(e) => setS({ ...s, boards: e.target.checked ? [...s.boards, b] : s.boards.filter((x) => x !== b) })} data-testid={`school-board-${b}`} />{b}</label>)}</div>
            </Field>
            <Field label="Medium"><Select value={s.medium} onChange={set("medium")} options={filters.data?.languages || ["English"]} data-testid="school-medium" /></Field>
            <Field label="Classes from"><Select value={String(s.classFrom)} onChange={set("classFrom")} options={[...Array(12)].map((_, i) => String(i + 1))} data-testid="school-class-from" /></Field>
            <Field label="Classes to"><Select value={String(s.classTo)} onChange={set("classTo")} options={[...Array(12)].map((_, i) => String(i + 1))} data-testid="school-class-to" /></Field>
            <Field label="Address" className="sm:col-span-2"><Input value={s.address} onChange={set("address")} data-testid="school-address" /></Field>
            <Field label="State"><Select placeholder="Select state" value={s.state} onChange={set("state")} options={filters.data?.states || []} data-testid="school-state" /></Field>
            <Field label="District"><Input value={s.district} onChange={set("district")} data-testid="school-district" /></Field>
            <Field label="PIN code"><Input maxLength={6} value={s.pin} onChange={set("pin")} data-testid="school-pin" /></Field>
            <Field label="School phone"><Input value={s.phone} onChange={set("phone")} data-testid="school-phone" /></Field>
            <Field label="School email"><Input value={s.email} onChange={set("email")} data-testid="school-email" /></Field>
            <Field label="UDISE (optional)" hint="11 digits, must be unique"><Input value={s.udise} onChange={set("udise")} data-testid="school-udise" /></Field>
            <Field label="School type (optional)"><Select placeholder="—" value={s.schoolType} onChange={set("schoolType")} options={["Private", "Government", "Aided", "International"]} data-testid="school-type" /></Field>
            <Field label="Approx. student strength (optional)"><Input type="number" value={s.strength} onChange={set("strength")} data-testid="school-strength" /></Field>
            <Field label="Academic year"><Input value={s.academicYear} onChange={set("academicYear")} data-testid="school-year" /></Field>
          </div>
        </Card>
        <Card>
          <h3 className="font-semibold mb-4">Principal</h3>
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Name"><Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} data-testid="principal-name" /></Field>
            <Field label="Mobile" hint="Verified by OTP at first sign-in"><Input value={p.mobile} onChange={(e) => setP({ ...p, mobile: e.target.value })} data-testid="principal-mobile" /></Field>
            <Field label="Email" hint="Invitation is sent here"><Input value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} data-testid="principal-email" /></Field>
          </div>
        </Card>
        <Card>
          <h3 className="font-semibold mb-4">Branding</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Logo (required)" hint="PNG/JPG/SVG, max 2 MB"><div className="flex items-center gap-3">{s.logoUrl && <img src={s.logoUrl} alt="" className="w-12 h-12 rounded-lg border" />}<UploadButton kind="logo" testid="school-logo-upload" onDone={(url) => setS({ ...s, logoUrl: url })} /></div></Field>
            <Field label="Tagline (optional)"><Input value={s.tagline} onChange={set("tagline")} data-testid="school-tagline" /></Field>
            {[["primaryColor", "Primary colour"], ["secondaryColor", "Secondary colour"]].map(([k, l]) => (
              <Field key={k} label={l}><div className="flex gap-2"><input type="color" value={s[k]} onChange={set(k)} className="h-10 w-12 rounded border" /><Input value={s[k]} onChange={set(k)} data-testid={`school-${k}`} /></div></Field>
            ))}
            <Field label="Principal signature (can be added later)" hint="Certificates can't be issued until a signature exists"><div className="flex items-center gap-3">{s.signatureUrl && <img src={s.signatureUrl} alt="" className="h-10" />}<UploadButton kind="signature" testid="school-signature-upload" onDone={(url) => setS({ ...s, signatureUrl: url })} /></div></Field>
            <Field label="Signatory designation"><Input value={s.signatoryDesignation} onChange={set("signatoryDesignation")} data-testid="school-signatory-designation" /></Field>
          </div>
          <div className="mt-4 rounded-lg p-4 text-white flex items-center gap-3" style={{ background: s.primaryColor }} data-testid="branding-preview">
            {s.logoUrl && <img src={s.logoUrl} alt="" className="w-10 h-10 rounded bg-white" />}<div><p className="font-bold">{s.displayName || "School name"}</p><p className="text-xs opacity-80">{s.tagline || "Dashboard preview"}</p></div>
          </div>
        </Card>
        <Card>
          <h3 className="font-semibold mb-4">Web address & options</h3>
          <Field label="Subdomain" hint="3–32 lowercase letters, numbers or hyphens">
            <div className="flex gap-2 items-center"><Input value={s.subdomain} onChange={(e) => setS({ ...s, subdomain: e.target.value.toLowerCase() })} data-testid="school-subdomain" /><span className="text-sm text-grey whitespace-nowrap">.apnaeschool.com</span>{avail && <Badge tone={tone[avail]} data-testid="subdomain-status">{avail}</Badge>}<Button size="sm" variant="ghost" onClick={suggest} disabled={!s.displayName}>Suggest</Button></div>
          </Field>
          <div className="space-y-3 mt-5">
            <Toggle checked={s.requireApproval} onChange={(v) => setS({ ...s, requireApproval: v })} label="Principal approval for new students" data-testid="opt-require-approval" />
            <Toggle checked={s.allowSchoolCourses} onChange={(v) => setS({ ...s, allowSchoolCourses: v })} label="Allow school-created courses" data-testid="opt-school-courses" />
            <Toggle checked={s.allowPrincipalBranding} onChange={(v) => setS({ ...s, allowPrincipalBranding: v })} label="Allow Principal to edit profile/branding" data-testid="opt-principal-branding" />
          </div>
          <Field label="Internal notes (Admins only)" className="mt-4"><Textarea rows={2} value={s.internalNotes} onChange={set("internalNotes")} data-testid="school-notes" /></Field>
        </Card>
        <Button variant="brand" size="lg" onClick={submit} loading={isLoading} data-testid="add-school-submit">Create school & invite Principal</Button>
      </div>
      <Modal open={!!done} onClose={() => router.push(`/admin/schools/${done.school.id}`)} title="School created" testid="school-created-modal" footer={<Button variant="brand" onClick={() => router.push(`/admin/schools/${done.school.id}`)} data-testid="school-created-open">Open school</Button>}>
        {done && <div className="text-sm space-y-2"><p>School code: <b data-testid="created-school-code">{done.school.code}</b></p>{done.warnings.map((w) => <Badge key={w} tone="pending">{w}</Badge>)}<p>Email/SMS delivery isn't connected yet. Share this Principal invitation link (valid 7 days):</p><p className="text-xs bg-panel rounded-lg p-3 break-all" data-testid="principal-invite-link">{window.location.origin}{done.inviteLink}</p></div>}
      </Modal>
    </>
  );
}
