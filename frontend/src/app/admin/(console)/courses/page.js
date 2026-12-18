"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Button, Modal, Field, Input, Textarea, Select, StatusBadge, Toggle, Badge, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { inr } from "@/lib/format";

const INIT = { title: "", description: "", board: "", classes: [], subject: "", thumbnail: "", educatorName: "", listPrice: 0, offerPrice: 0, isFree: false, gstMode: "INCLUDED", validityDays: 365, visibility: "GLOBAL" };

export default function AdminCourses() {
  const [q, setQ] = useState("");
  const { data = [], isLoading, error } = useGetQuery({ url: "/admin/courses", params: q ? { q } : {} });
  const filters = useGetQuery("/public/filters");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [f, setF] = useState(null);
  const router = useRouter();
  const toast = useToast();
  const create = async () => {
    const r = await mutate({ url: "/admin/courses", method: "POST", body: { ...f, listPrice: Number(f.listPrice), offerPrice: Number(f.offerPrice), validityDays: f.validityDays ? Number(f.validityDays) : null } });
    if (r.error) return toast.error(r.error);
    router.push(`/admin/courses/${r.data.id}`);
  };
  return (
    <>
      <PageHeader title="Courses" subtitle="Global and school-only courses, pricing and curriculum." actions={<Button variant="brand" onClick={() => setF(INIT)} data-testid="btn-new-course"><Plus className="w-4 h-4" />New course</Button>} />
      <Input className="max-w-sm mb-4" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} data-testid="admin-course-search" />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : (
        <Table testid="admin-courses-table" rows={data} onRowClick={(r) => router.push(`/admin/courses/${r.id}`)} columns={[
          { key: "title", label: "Course", render: (r) => <div><p className="font-medium">{r.title}</p><p className="text-xs text-grey">{r.code} · {r.board} · Class {r.classes.join(", ")}</p></div> },
          { key: "price", label: "Price", render: (r) => (r.isFree ? "Free" : <span>{inr(r.offerPrice)} <span className="text-xs text-grey line-through">{inr(r.listPrice)}</span></span>) },
          { key: "visibility", label: "Visibility", render: (r) => <Badge>{r.visibility}</Badge> },
          { key: "chapters", label: "Chapters", render: (r) => r._count.chapters },
          { key: "enr", label: "Enrolments", render: (r) => r._count.enrollments },
          { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
        ]} />
      )}
      <Modal open={!!f} onClose={() => setF(null)} title="New course" wide testid="new-course-modal" footer={<Button variant="brand" onClick={create} loading={saving} data-testid="new-course-submit">Create draft</Button>}>
        {f && (
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="1. Board"><Select placeholder="Select board" value={f.board} onChange={(e) => setF({ ...f, board: e.target.value, classes: [], subject: "" })} options={filters.data?.boards || []} data-testid="course-board" /></Field>
            <Field label="2. Class(es)"><div className="flex flex-wrap gap-1.5">{[...Array(12)].map((_, i) => <label key={i} className={`text-xs border rounded px-2 py-1 ${!f.board ? "opacity-40" : ""}`}><input type="checkbox" disabled={!f.board} checked={f.classes.includes(i + 1)} onChange={(e) => setF({ ...f, classes: e.target.checked ? [...f.classes, i + 1] : f.classes.filter((x) => x !== i + 1) })} data-testid={`course-class-${i + 1}`} /> {i + 1}</label>)}</div></Field>
            <Field label="3. Subject"><Select placeholder="Select subject" disabled={!f.classes.length} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} options={filters.data?.subjects || []} data-testid="course-subject" /></Field>
            <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid="course-title-input" /></Field>
            <Field label="Description" className="sm:col-span-2"><Textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} data-testid="course-description" /></Field>
            <Field label="Thumbnail URL"><Input value={f.thumbnail} onChange={(e) => setF({ ...f, thumbnail: e.target.value })} data-testid="course-thumbnail" /></Field>
            <Field label="Educator"><Input value={f.educatorName} onChange={(e) => setF({ ...f, educatorName: e.target.value })} data-testid="course-educator" /></Field>
            <Toggle checked={f.isFree} onChange={(v) => setF({ ...f, isFree: v })} label="Free course" data-testid="course-free" />
            <Field label="Visibility"><Select value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })} options={[{ value: "GLOBAL", label: "Global" }, { value: "SCHOOL", label: "School-only" }]} data-testid="course-visibility" /></Field>
            {!f.isFree && <>
              <Field label="List price (₹)"><Input type="number" value={f.listPrice} onChange={(e) => setF({ ...f, listPrice: e.target.value })} data-testid="course-list-price" /></Field>
              <Field label="Offer price (₹)"><Input type="number" value={f.offerPrice} onChange={(e) => setF({ ...f, offerPrice: e.target.value })} data-testid="course-offer-price" /></Field>
              <Field label="GST"><Select value={f.gstMode} onChange={(e) => setF({ ...f, gstMode: e.target.value })} options={[{ value: "INCLUDED", label: "Included in price" }, { value: "EXTRA", label: "Extra" }]} data-testid="course-gst" /></Field>
            </>}
            <Field label="Validity (days)"><Input type="number" value={f.validityDays || ""} onChange={(e) => setF({ ...f, validityDays: e.target.value })} data-testid="course-validity" /></Field>
          </div>
        )}
      </Modal>
    </>
  );
}
