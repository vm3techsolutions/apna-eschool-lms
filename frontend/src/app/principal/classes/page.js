"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { PageHeader, Card, Loading, ErrorBox, Button, Modal, Field, Input, Select, Empty, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";

export default function Classes() {
  const { data = [], isLoading, error } = useGetQuery("/principal/classes");
  const teachers = useGetQuery("/principal/teachers");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ grade: "", academicYear: "2026-27", sections: "A, B" });
  const [sec, setSec] = useState({});
  const toast = useToast();
  const run = async (args, ok) => { const r = await mutate(args); r.error ? toast.error(r.error) : ok && toast.success(ok); return r; };
  const create = async () => {
    const r = await run({ url: "/principal/classes", method: "POST", body: { grade: Number(f.grade), academicYear: f.academicYear, sections: f.sections.split(",").map((s) => s.trim()).filter(Boolean) } }, "Class created");
    if (!r.error) setAdd(false);
  };
  const tOpts = (teachers.data || []).filter((t) => t.status === "ACTIVE").map((t) => ({ value: t.id, label: t.name }));
  return (
    <>
      <PageHeader title="Classes & sections" subtitle="Academic structure for each academic year, with class teachers." actions={<Button onClick={() => setAdd(true)} data-testid="btn-add-class"><Plus className="w-4 h-4" />Add class</Button>} />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data.length === 0 ? <Empty title="No classes yet" text="Create your first class to start adding students." /> : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5" data-testid="classes-grid">
          {data.map((c) => (
            <Card key={c.id} data-testid="class-card">
              <div className="flex justify-between items-start"><div><p className="font-heading font-bold text-lg">{c.name}</p><p className="text-xs text-grey">{c.academicYear} · {c.courses.length} courses assigned</p></div></div>
              <div className="mt-4 space-y-2">
                {c.sections.map((s) => (
                  <div key={s.id} className="flex items-center gap-2 text-sm" data-testid="section-row">
                    <span className="w-14 font-medium">Sec {s.name}</span>
                    <span className="text-xs text-grey w-20">{s.students} students</span>
                    <Select className="!py-1.5 text-xs" placeholder="Class teacher" value={s.classTeacherId || ""} options={tOpts} onChange={(e) => run({ url: `/principal/sections/${s.id}`, method: "PATCH", body: { classTeacherId: e.target.value || null } }, "Class teacher updated")} data-testid="section-class-teacher" />
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mt-4">
                <Input className="!py-1.5" placeholder="New section (e.g. C)" value={sec[c.id] || ""} onChange={(e) => setSec({ ...sec, [c.id]: e.target.value })} data-testid="new-section-input" />
                <Button size="sm" variant="secondary" disabled={!sec[c.id]} onClick={async () => { const r = await run({ url: `/principal/classes/${c.id}/sections`, method: "POST", body: { name: sec[c.id] } }, "Section added"); if (!r.error) setSec({ ...sec, [c.id]: "" }); }} data-testid="add-section-button">Add</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={add} onClose={() => setAdd(false)} title="Add class" testid="add-class-modal" footer={<Button onClick={create} loading={saving} data-testid="add-class-submit">Create class</Button>}>
        <div className="space-y-4">
          <Field label="Class (grade)"><Select placeholder="Select" value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })} options={[...Array(12)].map((_, i) => ({ value: String(i + 1), label: `Class ${i + 1}` }))} data-testid="class-grade" /></Field>
          <Field label="Academic year"><Input value={f.academicYear} onChange={(e) => setF({ ...f, academicYear: e.target.value })} data-testid="class-year" /></Field>
          <Field label="Sections" hint="Comma-separated, e.g. A, B, C"><Input value={f.sections} onChange={(e) => setF({ ...f, sections: e.target.value })} data-testid="class-sections" /></Field>
        </div>
      </Modal>
    </>
  );
}
