"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Button, Modal, Field, Input, StatusBadge, Badge, useToast } from "@/components/ui";
import CourseDetailsForm, { useCurriculumOptions } from "@/components/course/CourseDetailsForm";
import { useGetQuery, useMutateMutation } from "@/store";
import { inr } from "@/lib/format";

const INIT = { title: "", description: "", board: "", medium: "", classes: [], thumbnail: null, thumbnailAssetId: null, educatorName: "", educatorBio: "", listPrice: 0, offerPrice: 0, isFree: false, gstMode: "INCLUDED", validityDays: 365, validUntil: null, visibility: "GLOBAL", completionThreshold: 90 };

export default function AdminCourses() {
  const [q, setQ] = useState("");
  const { data = [], isLoading, error } = useGetQuery({ url: "/admin/courses", params: q ? { q } : {} });
  const { opts } = useCurriculumOptions();
  const [subject, setSubject] = useState("");
  const [problems, setProblems] = useState(null);
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [f, setF] = useState(null);
  const router = useRouter();
  const toast = useToast();
  const create = async () => {
    setProblems(null);
    const r = await mutate({ url: "/admin/courses", method: "POST", body: { details: f, subjects: [{ name: subject.trim() }] } });
    if (r.error) { setProblems(r.error.data?.errors?.map((x) => x.item || `${x.field}: ${x.message}`) || null); return toast.error(r.error); }
    toast.success("Course created as a draft");
    router.push(`/admin/courses/${r.data.id}`);
  };
  return (
    <>
      <PageHeader title="Courses" subtitle="Global and school-only courses, pricing and curriculum." actions={<Button variant="brand" onClick={() => { setF(INIT); setSubject(""); setProblems(null); }} data-testid="btn-new-course"><Plus className="w-4 h-4" />New course</Button>} />
      <Input className="max-w-sm mb-4" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} data-testid="admin-course-search" />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : (
        <Table testid="admin-courses-table" rows={data} onRowClick={(r) => router.push(`/admin/courses/${r.id}`)} columns={[
          { key: "title", label: "Course", render: (r) => <div><p className="font-medium">{r.title}</p><p className="text-xs text-grey">{r.code} · {r.board}{r.medium ? ` · ${r.medium}` : ""} · Class {r.classes.join(", ")}</p></div> },
          { key: "price", label: "Price", render: (r) => (r.isFree ? "Free" : <span>{inr(r.offerPrice)} <span className="text-xs text-grey line-through">{inr(r.listPrice)}</span></span>) },
          { key: "visibility", label: "Visibility", render: (r) => <Badge>{r.visibility}</Badge> },
          { key: "chapters", label: "Subjects · chapters", render: (r) => `${r._count.subjects} · ${r._count.chapters}` },
          { key: "enr", label: "Enrolments", render: (r) => r._count.enrollments },
          { key: "status", label: "Status", render: (r) => <div className="flex flex-wrap gap-1"><StatusBadge status={r.status} />{r.hasPendingUpdates && <Badge tone="info" data-testid="course-pending-badge">pending updates</Badge>}</div> },
        ]} />
      )}
      <Modal open={!!f} onClose={() => setF(null)} title="New course" wide testid="new-course-modal" footer={<Button variant="brand" onClick={create} loading={saving} disabled={!f?.title || !subject.trim()} data-testid="new-course-submit">Save course</Button>}>
        {f && <>
          {problems && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700" data-testid="new-course-problems">{problems.map((p) => <p key={p}>• {p}</p>)}</div>}
          <CourseDetailsForm value={f} onChange={setF} opts={opts} />
          <Field label="First subject" hint="You can add more subjects in the curriculum builder" className="mt-4"><Input list="new-subject-options" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Mathematics" data-testid="new-course-subject" /></Field>
          <datalist id="new-subject-options">{(opts?.subjects || []).map((x) => <option key={x.id} value={x.name} />)}</datalist>
        </>}
      </Modal>
    </>
  );
}
