"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Button, Select, Card, Badge, StatusBadge, useToast, Tabs } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { downloadCsv, dt } from "@/lib/format";

export default function PrincipalCourses() {
  const [tab, setTab] = useState("assign");
  const { data: courses = [], isLoading, error } = useGetQuery("/principal/courses");
  const { data: classes = [] } = useGetQuery("/principal/classes");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [classId, setClassId] = useState("");
  const [sel, setSel] = useState(null);
  const [payCourse, setPayCourse] = useState("");
  const pay = useGetQuery(`/principal/classes/${classId}/payment-status`, { skip: !classId || tab !== "status" });
  const toast = useToast();
  const cls = classes.find((c) => c.id === classId);
  const selected = sel ?? (cls ? cls.courses.map((x) => x.courseId) : []);
  const save = async () => {
    const r = await mutate({ url: `/principal/classes/${classId}/courses`, method: "PUT", body: { courseIds: selected } });
    r.error ? toast.error(r.error) : toast.success("Course assignment saved. Students were notified.");
    setSel(null);
  };
  const rows = (pay.data || []).filter((r) => !payCourse || r.courseId === payCourse);
  return (
    <>
      <PageHeader title="Courses" subtitle="Courses Apna E-School has made available to your school. Assigned courses become available to students in that class to buy." />
      <Tabs testid="principal-course-tabs" value={tab} onChange={setTab} tabs={[{ value: "assign", label: "Assign to classes" }, { value: "status", label: "Class payment status" }]} />
      <ErrorBox error={error} />
      <Select className="max-w-xs mb-5" placeholder="Select class" value={classId} onChange={(e) => { setClassId(e.target.value); setSel(null); }} options={classes.map((c) => ({ value: c.id, label: `${c.name} (${c.academicYear})` }))} data-testid="course-class-select" />
      {tab === "assign" && (isLoading ? <Loading /> : (
        <>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4" data-testid="available-courses">
            {courses.map((c) => {
              const on = selected.includes(c.id);
              return (
                <Card key={c.id} className={on ? "border-[var(--school)]" : ""} data-testid="available-course-card">
                  <div className="flex gap-3">
                    {c.thumbnail && <img src={c.thumbnail} alt="" className="w-16 h-12 rounded object-cover" />}
                    <div className="flex-1 min-w-0"><p className="font-semibold text-sm">{c.title}</p><p className="text-xs text-grey">{c.code} · Class {c.classes.join(", ")}</p></div>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-3">{c.classLinks.map((l) => <Badge key={l.classId}>{l.name}</Badge>)}</div>
                  {classId && <label className="flex items-center gap-2 mt-3 text-sm"><input type="checkbox" checked={on} onChange={(e) => setSel(e.target.checked ? [...selected, c.id] : selected.filter((x) => x !== c.id))} data-testid={`assign-course-${c.code}`} />Assign to {cls?.name}</label>}
                </Card>
              );
            })}
          </div>
          {classId && <Button className="mt-5" onClick={save} loading={saving} disabled={sel === null} data-testid="save-course-assignment">Save assignment</Button>}
        </>
      ))}
      {tab === "status" && (!classId ? <p className="text-sm text-grey">Select a class to view payment status.</p> : pay.isLoading ? <Loading /> : (
        <>
          <div className="flex gap-3 mb-4">
            <Select className="max-w-xs" placeholder="All assigned courses" value={payCourse} onChange={(e) => setPayCourse(e.target.value)} options={[...new Map((pay.data || []).map((r) => [r.courseId, r.course])).entries()].map(([value, label]) => ({ value, label }))} data-testid="pay-status-course" />
            <Button variant="secondary" onClick={() => downloadCsv("class-payment-status.csv", rows.map(({ studentId, courseId, ...r }) => ({ ...r, paidDate: r.paidDate ? dt(r.paidDate) : "" })))} data-testid="pay-status-export"><Download className="w-4 h-4" />Export CSV</Button>
          </div>
          <Table testid="payment-status-table" rows={rows} rowKey="key" columns={[
            { key: "student", label: "Student" }, { key: "rollNo", label: "Roll" }, { key: "course", label: "Assigned course" },
            { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> }, { key: "paidDate", label: "Paid date", render: (r) => dt(r.paidDate) },
          ]} />
        </>
      ))}
    </>
  );
}
