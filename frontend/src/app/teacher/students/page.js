"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader, Table, Loading, ErrorBox, Select, Input, Badge, Progress, Modal } from "@/components/ui";
import { useGetQuery } from "@/store";
import { ago, dt } from "@/lib/format";

function Detail({ id, onClose }) {
  const { data, isLoading } = useGetQuery(`/teacher/students/${id}`);
  return (
    <Modal open onClose={onClose} title={data?.student.name || "Student"} wide testid="teacher-student-modal">
      {isLoading ? <Loading /> : data && (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3 text-sm"><div><p className="text-xs text-grey">Roll no.</p><p>{data.student.rollNo}</p></div><div><p className="text-xs text-grey">Email</p><p>{data.student.email}</p></div><div><p className="text-xs text-grey">Overall completion</p><p>{data.progress.pct}%</p></div></div>
          <Table testid="teacher-student-courses" rows={data.courses} rowKey="courseId" empty="Not enrolled in any course" columns={[
            { key: "title", label: "Course" }, { key: "pct", label: "Progress", render: (r) => <div className="w-32"><Progress value={r.pct} /><span className="text-xs text-grey">{r.done}/{r.total} · {r.pct}%</span></div> },
            { key: "lastTitle", label: "Last watched", render: (r) => r.lastTitle || "—" }, { key: "la", label: "Last activity", render: (r) => ago(r.lastActivity) },
          ]} />
          <Table testid="teacher-student-attempts" rows={data.attempts} rowKey="createdAt" empty="No quiz attempts" columns={[{ key: "kind", label: "Type" }, { key: "s", label: "Score", render: (r) => `${r.score}/${r.total}` }, { key: "d", label: "Date", render: (r) => dt(r.createdAt) }]} />
        </div>
      )}
    </Modal>
  );
}

function Inner() {
  const sp = useSearchParams();
  const [sectionId, setSection] = useState(sp.get("sectionId") || "");
  const [q, setQ] = useState("");
  const [show, setShow] = useState("all");
  const [open, setOpen] = useState(null);
  const classes = useGetQuery("/teacher/classes");
  const { data = [], isLoading, error } = useGetQuery({ url: "/teacher/students", params: { ...(sectionId ? { sectionId } : {}), ...(q ? { q } : {}) } });
  const rows = data.filter((s) => show === "all" || (show === "not-enrolled" && s.notEnrolled) || (show === "not-started" && !s.notEnrolled && !s.started) || (show === "completed" && s.pct === 100) || (show === "low" && !s.notEnrolled && s.pct < 30));
  return (
    <>
      <PageHeader title="My classes & students" subtitle="Students in the classes and sections assigned to you." />
      <div className="grid sm:grid-cols-3 gap-3 mb-5">
        <Select placeholder="All my sections" value={sectionId} onChange={(e) => setSection(e.target.value)} options={(classes.data || []).map((c) => ({ value: c.sectionId, label: `${c.className} – ${c.section}` }))} data-testid="teacher-filter-section" />
        <Input placeholder="Search name, roll no. or student ID" value={q} onChange={(e) => setQ(e.target.value)} data-testid="teacher-search" />
        <Select value={show} onChange={(e) => setShow(e.target.value)} options={[{ value: "all", label: "All students" }, { value: "not-enrolled", label: "Not enrolled in any course" }, { value: "not-started", label: "Enrolled, not started" }, { value: "low", label: "Low progress (<30%)" }, { value: "completed", label: "Completed" }]} data-testid="teacher-filter-status" />
      </div>
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : (
        <Table testid="teacher-students-table" rows={rows} onRowClick={(r) => setOpen(r.id)} columns={[
          { key: "name", label: "Student", render: (r) => <span className="font-medium">{r.name}</span> },
          { key: "rollNo", label: "Roll no." },
          { key: "enrolledCourses", label: "Courses", render: (r) => (r.notEnrolled ? <Badge tone="inactive">Not enrolled</Badge> : r.enrolledCourses) },
          { key: "pct", label: "Progress", render: (r) => <div className="w-28"><Progress value={r.pct} /><span className="text-xs text-grey">{r.pct}%</span></div> },
          { key: "status", label: "Status", render: (r) => (r.notEnrolled ? "—" : r.pct === 100 ? <Badge tone="active">Completed</Badge> : r.started ? <Badge tone="info">Learning</Badge> : <Badge tone="pending">Not started</Badge>) },
          { key: "lastActivity", label: "Last activity", render: (r) => ago(r.lastActivity) },
        ]} />
      )}
      {open && <Detail id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
export default function TeacherStudents() { return <Suspense><Inner /></Suspense>; }
