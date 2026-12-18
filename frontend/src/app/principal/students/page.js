"use client";
import { useState } from "react";
import { Plus, Upload, Download } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Button, Modal, Field, Input, Select, StatusBadge, Progress, Badge, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation, apiSlice } from "@/store";
import { useDispatch } from "react-redux";
import { http, errorMessage } from "@/lib/api";
import { downloadCsv, dt } from "@/lib/format";

const EMPTY = { name: "", email: "", mobile: "", admissionNo: "", rollNo: "", classId: "", sectionId: "", dob: "", extraCourseIds: [] };

function ImportModal({ onClose }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const dispatch = useDispatch();
  const doPreview = async () => {
    const fd = new FormData(); fd.append("file", file); setBusy(true);
    try { setPreview((await http.post("/principal/students/import/preview", fd)).data); } catch (e) { toast.error(errorMessage(e)); }
    setBusy(false);
  };
  const commit = async () => {
    setBusy(true);
    try { setResult((await http.post("/principal/students/import/commit", { rows: preview.rows.filter((r) => !r.errors.length).map((r) => r.data) })).data); dispatch(apiSlice.util.invalidateTags(["Data"])); }
    catch (e) { toast.error(errorMessage(e)); }
    setBusy(false);
  };
  const template = () => downloadCsv("student-import-template.csv", [{ name: "Riya Verma", email: "riya@example.com", phone: "9876500001", roll_no: "21", class_name: "Class 10", section: "A", extra_course_codes: "C10SCI" }]);
  return (
    <Modal open onClose={onClose} title="Bulk import students" wide testid="import-modal">
      {result ? (
        <div data-testid="import-result"><p className="font-semibold">{result.created} students imported, {result.failed.length} failed.</p>{result.failed.length > 0 && <Button size="sm" variant="secondary" className="mt-3" onClick={() => downloadCsv("import-errors.csv", result.failed.map((f) => ({ row: f.row, errors: f.errors.join("; ") })))}>Download error report</Button>}</div>
      ) : !preview ? (
        <div className="space-y-4">
          <p className="text-sm text-grey">Upload a CSV or Excel file with columns <code className="text-xs bg-gray-100 px-1">name, email, phone, roll_no, class_name, section, extra_course_codes</code>. Email or phone is required.</p>
          <Button size="sm" variant="ghost" onClick={template} data-testid="import-template"><Download className="w-4 h-4" />Download template</Button>
          <input type="file" accept=".csv,.xlsx,.xls" onChange={(e) => setFile(e.target.files[0])} data-testid="import-file" className="block text-sm" />
          <Button onClick={doPreview} disabled={!file} loading={busy} data-testid="import-preview">Preview & validate</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2"><Badge tone="active">{preview.valid} valid</Badge><Badge tone="danger">{preview.invalid} with errors</Badge></div>
          <Table testid="import-preview-table" rowKey="row" rows={preview.rows} columns={[
            { key: "row", label: "Row" }, { key: "n", label: "Name", render: (r) => r.data.name }, { key: "c", label: "Class", render: (r) => `${r.data.class_name} ${r.data.section}` },
            { key: "e", label: "Result", render: (r) => (r.errors.length ? <span className="text-xs text-red-600">{r.errors.join("; ")}</span> : <Badge tone="active">OK</Badge>) },
          ]} />
          <div className="flex gap-2">
            {preview.invalid > 0 && <Button variant="secondary" onClick={() => downloadCsv("import-errors.csv", preview.rows.filter((r) => r.errors.length).map((r) => ({ row: r.row, ...r.data, errors: r.errors.join("; ") })))} data-testid="import-error-report">Download error report</Button>}
            <Button onClick={commit} disabled={!preview.valid} loading={busy} data-testid="import-commit">Import {preview.valid} valid rows</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function Students() {
  const [flt, setFlt] = useState({ q: "", classId: "" });
  const { data = [], isLoading, error } = useGetQuery({ url: "/principal/students", params: Object.fromEntries(Object.entries(flt).filter(([, v]) => v)) });
  const classes = useGetQuery("/principal/classes");
  const courses = useGetQuery("/principal/courses");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [add, setAdd] = useState(false);
  const [imp, setImp] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [invite, setInvite] = useState(null);
  const [view, setView] = useState(null);
  const detail = useGetQuery(`/principal/students/${view}`, { skip: !view });
  const toast = useToast();
  const cls = (classes.data || []).find((c) => c.id === f.classId);
  const secLabel = (r) => { const c = (classes.data || []).find((x) => x.id === r.classId); return c ? `${c.name} – ${c.sections.find((s) => s.id === r.sectionId)?.name || "?"}` : "—"; };

  const create = async () => {
    const r = await mutate({ url: "/principal/students", method: "POST", body: f });
    if (r.error) return toast.error(r.error);
    setAdd(false); setInvite(r.data.inviteLink); setF(EMPTY);
  };
  return (
    <>
      <PageHeader title="Students" subtitle="Add students one by one or import them in bulk." actions={<><Button variant="secondary" onClick={() => setImp(true)} data-testid="btn-csv-import-students"><Upload className="w-4 h-4" />Import CSV / Excel</Button><Button onClick={() => setAdd(true)} data-testid="btn-add-student"><Plus className="w-4 h-4" />Add student</Button></>} />
      <div className="flex flex-wrap gap-3 mb-4">
        <Input className="max-w-xs" placeholder="Search name, admission or roll no." value={flt.q} onChange={(e) => setFlt({ ...flt, q: e.target.value })} data-testid="student-search" />
        <Select className="max-w-xs" placeholder="All classes" value={flt.classId} onChange={(e) => setFlt({ ...flt, classId: e.target.value })} options={(classes.data || []).map((c) => ({ value: c.id, label: c.name }))} data-testid="student-filter-class" />
      </div>
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : (
        <Table testid="students-table" rows={data} onRowClick={(r) => setView(r.id)} columns={[
          { key: "name", label: "Student", render: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-grey">{r.email || r.mobile}</p></div> },
          { key: "admissionNo", label: "Admission no.", render: (r) => r.admissionNo || "—" },
          { key: "rollNo", label: "Roll" },
          { key: "cls", label: "Class", render: secLabel },
          { key: "p", label: "Progress", render: (r) => <div className="w-24"><Progress value={r.progress?.pct} /><span className="text-xs text-grey">{r.progress?.pct || 0}%</span></div> },
          { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
        ]} />
      )}
      <Modal open={add} onClose={() => setAdd(false)} title="Add student" wide testid="add-student-modal" footer={<Button onClick={create} loading={saving} data-testid="add-student-submit">Create & invite</Button>}>
        <div className="grid sm:grid-cols-2 gap-4">
          {[["name", "Full name"], ["email", "Email"], ["mobile", "Mobile"], ["admissionNo", "Admission no."], ["rollNo", "Roll no."], ["dob", "Date of birth"]].map(([k, l]) => <Field key={k} label={l}><Input type={k === "dob" ? "date" : "text"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`student-${k}`} /></Field>)}
          <Field label="Class"><Select placeholder="Select class" value={f.classId} onChange={(e) => setF({ ...f, classId: e.target.value, sectionId: "" })} options={(classes.data || []).map((c) => ({ value: c.id, label: c.name }))} data-testid="student-class" /></Field>
          <Field label="Section"><Select placeholder="Select section" value={f.sectionId} onChange={(e) => setF({ ...f, sectionId: e.target.value })} options={(cls?.sections || []).map((s) => ({ value: s.id, label: s.name }))} data-testid="student-section" /></Field>
          <Field label="Extra courses (optional)" className="sm:col-span-2">
            <div className="flex flex-wrap gap-2">{(courses.data || []).map((c) => <label key={c.id} className="text-xs flex items-center gap-1.5 border border-gray-200 rounded-full px-2.5 py-1"><input type="checkbox" checked={f.extraCourseIds.includes(c.id)} onChange={(e) => setF({ ...f, extraCourseIds: e.target.checked ? [...f.extraCourseIds, c.id] : f.extraCourseIds.filter((x) => x !== c.id) })} />{c.title}</label>)}</div>
          </Field>
        </div>
      </Modal>
      <Modal open={!!invite} onClose={() => setInvite(null)} title="Student created" testid="invite-modal">
        <p className="text-sm">SMS/email delivery isn't connected yet. Share this activation link (valid 7 days):</p>
        <p className="mt-3 text-xs bg-panel rounded-lg p-3 break-all" data-testid="invite-link">{typeof window !== "undefined" && window.location.origin}{invite}</p>
      </Modal>
      {imp && <ImportModal onClose={() => setImp(false)} />}
      <Modal open={!!view} onClose={() => setView(null)} title={detail.data?.student.name || "Student"} wide testid="student-detail-modal">
        {detail.isLoading ? <Loading /> : detail.data && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3 text-sm"><div><p className="text-xs text-grey">Guardian</p><p>{detail.data.student.guardianName || "—"}</p></div><div><p className="text-xs text-grey">DOB</p><p>{detail.data.student.dob || "—"}</p></div><div><p className="text-xs text-grey">Completion</p><p>{detail.data.progress?.pct || 0}%</p></div></div>
            <Table testid="student-detail-enrollments" rows={detail.data.enrollments} empty="No course enrolments" columns={[{ key: "c", label: "Course", render: (r) => r.course.title }, { key: "source", label: "Access" }, { key: "s", label: "Since", render: (r) => dt(r.startAt) }, { key: "p", label: "Progress", render: (r) => `${detail.data.progress?.perCourse?.[r.courseId]?.pct || 0}%` }]} />
          </div>
        )}
      </Modal>
    </>
  );
}
