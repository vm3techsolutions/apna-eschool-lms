"use client";
import { useState } from "react";
import { PageHeader, Table, Loading, ErrorBox, Select, Empty, Progress, Badge } from "@/components/ui";
import { useGetQuery } from "@/store";
import { ago } from "@/lib/format";

export default function Enrolments() {
  const classes = useGetQuery("/teacher/classes");
  const courses = useGetQuery("/teacher/courses");
  const [f, setF] = useState({ sectionId: "", courseId: "" });
  const { data = [], isLoading, error } = useGetQuery({ url: "/teacher/enrolments", params: { courseId: f.courseId, ...(f.sectionId ? { sectionId: f.sectionId } : {}) } }, { skip: !f.courseId });
  return (
    <>
      <PageHeader title="Course enrolments" subtitle="Students from your classes who have access to the selected course." />
      <div className="grid sm:grid-cols-2 gap-3 mb-5 max-w-2xl">
        <Select placeholder="All my sections" value={f.sectionId} onChange={(e) => setF({ ...f, sectionId: e.target.value })} options={(classes.data || []).map((c) => ({ value: c.sectionId, label: `${c.className} – ${c.section}` }))} data-testid="enrol-filter-section" />
        <Select placeholder="Select a course" value={f.courseId} onChange={(e) => setF({ ...f, courseId: e.target.value })} options={(courses.data || []).map((c) => ({ value: c.id, label: c.title }))} data-testid="enrol-filter-course" />
      </div>
      <ErrorBox error={error} />
      {!f.courseId ? <Empty title="Select a course" text="Choose a course to see which of your students are enrolled." /> : isLoading ? <Loading /> : (
        <Table testid="enrolments-table" rows={data} empty="None of your students are enrolled in this course yet" columns={[
          { key: "name", label: "Student", render: (r) => <span className="font-medium">{r.name}</span> },
          { key: "id", label: "Student ID", render: (r) => <span className="text-xs text-grey">{r.id.slice(0, 8)}</span> },
          { key: "cls", label: "Class", render: (r) => `${r.className} – ${r.section}` },
          { key: "pct", label: "Progress", render: (r) => <div className="w-28"><Progress value={r.pct} /><span className="text-xs text-grey">{r.done}/{r.total} lessons</span></div> },
          { key: "st", label: "Status", render: (r) => (r.pct === 100 ? <Badge tone="active">Completed</Badge> : r.started ? <Badge tone="info">Learning</Badge> : <Badge tone="pending">Not started</Badge>) },
          { key: "lastTitle", label: "Last watched", render: (r) => r.lastTitle || "—" },
          { key: "la", label: "Last activity", render: (r) => ago(r.lastActivity) },
        ]} />
      )}
    </>
  );
}
