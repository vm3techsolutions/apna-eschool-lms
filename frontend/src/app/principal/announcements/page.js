"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { PageHeader, Card, Loading, ErrorBox, Button, Modal, Field, Input, Textarea, Select, StatusBadge, Empty, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { dtt } from "@/lib/format";

const AUD = { ALL_TEACHERS: "All teachers", ALL_STUDENTS: "All students", CLASS: "Selected class / section" };
const EMPTY = { title: "", body: "", audience: "ALL_STUDENTS", classId: "", sectionId: "" };

export default function Announcements() {
  const { data = [], isLoading, error } = useGetQuery("/principal/announcements");
  const classes = useGetQuery("/principal/classes");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [form, setForm] = useState(null);
  const toast = useToast();
  const cls = (classes.data || []).find((c) => c.id === form?.classId);
  const run = async (args, ok) => { const r = await mutate(args); r.error ? toast.error(r.error) : toast.success(ok); return r; };
  const save = async () => {
    const body = { ...form, classId: form.classId || null, sectionId: form.sectionId || null };
    const r = form.id ? await run({ url: `/principal/announcements/${form.id}`, method: "PATCH", body: { title: body.title, body: body.body } }, "Announcement updated") : await run({ url: "/principal/announcements", method: "POST", body }, "Announcement published");
    if (!r.error) setForm(null);
  };
  return (
    <>
      <PageHeader title="Announcements" subtitle="Publish to teachers, students, or a selected class or section." actions={<Button onClick={() => setForm(EMPTY)} data-testid="btn-new-announcement"><Plus className="w-4 h-4" />New announcement</Button>} />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data.length === 0 ? <Empty title="No announcements yet" /> : (
        <div className="space-y-3" data-testid="announcements-list">
          {data.map((a) => (
            <Card key={a.id} data-testid="announcement-card">
              <div className="flex justify-between gap-3">
                <div><p className="font-semibold">{a.title}</p><p className="text-xs text-grey">{AUD[a.audience]} · {dtt(a.createdAt)}</p></div>
                <StatusBadge status={a.status} />
              </div>
              <p className="text-sm mt-2 whitespace-pre-line">{a.body}</p>
              <div className="flex gap-2 mt-3">
                <Button size="sm" variant="secondary" onClick={() => setForm(a)} data-testid="announcement-edit">Edit</Button>
                <Button size="sm" variant="secondary" onClick={() => run({ url: `/principal/announcements/${a.id}`, method: "PATCH", body: { status: a.status === "ARCHIVED" ? "PUBLISHED" : "ARCHIVED" } }, "Updated")} data-testid="announcement-archive">{a.status === "ARCHIVED" ? "Restore" : "Archive"}</Button>
                <Button size="sm" variant="danger" onClick={() => confirm("Delete this announcement?") && run({ url: `/principal/announcements/${a.id}`, method: "DELETE" }, "Deleted")} data-testid="announcement-delete">Delete</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "Edit announcement" : "New announcement"} testid="announcement-modal" footer={<Button onClick={save} loading={saving} data-testid="announcement-submit">{form?.id ? "Save" : "Publish"}</Button>}>
        {form && (
          <div className="space-y-4">
            <Field label="Title"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} data-testid="announcement-title" /></Field>
            <Field label="Message"><Textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} data-testid="announcement-body" /></Field>
            {!form.id && <Field label="Audience"><Select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} options={Object.entries(AUD).map(([value, label]) => ({ value, label }))} data-testid="announcement-audience" /></Field>}
            {!form.id && form.audience === "CLASS" && (
              <div className="grid grid-cols-2 gap-3">
                <Select placeholder="Class" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value, sectionId: "" })} options={(classes.data || []).map((c) => ({ value: c.id, label: c.name }))} data-testid="announcement-class" />
                <Select placeholder="All sections" value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })} options={(cls?.sections || []).map((s) => ({ value: s.id, label: s.name }))} data-testid="announcement-section" />
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
