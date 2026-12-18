"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Select, StatCard, Progress, Badge, Button } from "@/components/ui";
import { useGetQuery } from "@/store";
import { ago, downloadCsv } from "@/lib/format";

export default function PrincipalProgress() {
  const [f, setF] = useState({ classId: "", sectionId: "", courseId: "" });
  const classes = useGetQuery("/principal/classes");
  const courses = useGetQuery("/principal/courses");
  const { data, isLoading, error } = useGetQuery({ url: "/principal/progress", params: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
  const cls = (classes.data || []).find((c) => c.id === f.classId);
  const label = (r) => { const c = (classes.data || []).find((x) => x.id === r.classId); return c ? `${c.name}-${c.sections.find((s) => s.id === r.sectionId)?.name || ""}` : "—"; };
  return (
    <>
      <PageHeader title="Student progress" subtitle="Find students who haven't started or need academic support." actions={data && <Button variant="secondary" onClick={() => downloadCsv("student-progress.csv", data.students.map((s) => ({ name: s.name, roll: s.rollNo, class: label(s), courses: s.enrolledCourses, completion: `${s.pct}%`, lastActivity: s.lastActivity || "" })))} data-testid="progress-export"><Download className="w-4 h-4" />Export CSV</Button>} />
      <div className="grid sm:grid-cols-3 gap-3 mb-5">
        <Select placeholder="All classes" value={f.classId} onChange={(e) => setF({ ...f, classId: e.target.value, sectionId: "" })} options={(classes.data || []).map((c) => ({ value: c.id, label: c.name }))} data-testid="progress-class" />
        <Select placeholder="All sections" value={f.sectionId} onChange={(e) => setF({ ...f, sectionId: e.target.value })} options={(cls?.sections || []).map((s) => ({ value: s.id, label: s.name }))} data-testid="progress-section" />
        <Select placeholder="All courses" value={f.courseId} onChange={(e) => setF({ ...f, courseId: e.target.value })} options={(courses.data || []).map((c) => ({ value: c.id, label: c.title }))} data-testid="progress-course" />
      </div>
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <StatCard label="Students" value={data.summary.total} testid="progress-total" />
            <StatCard label="Enrolled" value={data.summary.enrolled} testid="progress-enrolled" />
            <StatCard label="Not started" value={data.summary.notStarted} testid="progress-not-started" />
            <StatCard label="Avg completion" value={`${data.summary.completion}%`} testid="progress-completion" />
          </div>
          <Table testid="progress-table" rows={data.students} columns={[
            { key: "name", label: "Student", render: (r) => <span className="font-medium">{r.name}</span> },
            { key: "cls", label: "Class", render: label },
            { key: "enrolledCourses", label: "Courses" },
            { key: "pct", label: "Completion", render: (r) => <div className="w-28"><Progress value={r.pct} /><span className="text-xs text-grey">{r.completed}/{r.total} · {r.pct}%</span></div> },
            { key: "flag", label: "Flag", render: (r) => (!r.enrolledCourses ? <Badge>Not enrolled</Badge> : !r.started ? <Badge tone="pending">Not started</Badge> : r.pct < 30 ? <Badge tone="danger">Needs support</Badge> : <Badge tone="active">On track</Badge>) },
            { key: "last", label: "Last activity", render: (r) => ago(r.lastActivity) },
          ]} />
        </>
      )}
    </>
  );
}
