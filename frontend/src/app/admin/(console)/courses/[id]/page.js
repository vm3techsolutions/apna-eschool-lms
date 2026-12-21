"use client";
// Course builder. Every edit happens on a draft document: "Save draft" stores pending updates, "Update course"
// applies them to the live course (in one transaction) after explicit confirmation. Students never see drafts.
import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Trash2, PlayCircle, FileText, ListChecks, Eye, ArrowUp, ArrowDown, Pencil, Save, Undo2, UploadCloud, AlertTriangle, Clock } from "lucide-react";
import { PageHeader, Card, Loading, ErrorBox, Button, Modal, Field, Input, Select, StatusBadge, Badge, Tabs, Table, Toggle, useToast, cx } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { api, errorMessage } from "@/lib/api";
import { dt } from "@/lib/format";
import { stable, emptyResource, emptyTopic, emptyChapter, emptySubject, move, tmpId } from "@/lib/curriculumDoc";
import CourseDetailsForm, { useCurriculumOptions } from "@/components/course/CourseDetailsForm";
import MediaUpload from "@/components/course/MediaUpload";
import { StatusPill } from "@/components/course/CoursePlayer";

const ICON = { VIDEO: PlayCircle, PDF: FileText, QUIZ: ListChecks, PRACTICE: ListChecks };
const NEXT = { DRAFT: ["IN_REVIEW", "PUBLISHED"], IN_REVIEW: ["PUBLISHED", "DRAFT"], PUBLISHED: ["UNPUBLISHED"], UNPUBLISHED: ["PUBLISHED", "ARCHIVED"], ARCHIVED: ["DRAFT"] };

function findTopic(doc, topicId) {
  let hit = null;
  const walk = (t) => { if (t.id === topicId) hit = t; t.subtopics.forEach(walk); };
  doc.subjects.forEach((s) => s.chapters.forEach((c) => c.topics.forEach(walk)));
  return hit;
}
const errorList = (e) => (e?.data?.errors?.length ? e.data.errors.map((x) => x.item || `${x.field}: ${x.message}`) : [errorMessage(e)]);
const axiosErr = (e) => ({ data: e?.response?.data });

function ResourceModal({ value, onClose, onSave }) {
  const [r, setR] = useState(value);
  useEffect(() => setR(value), [value]);
  if (!r) return null;
  const set = (p) => setR({ ...r, ...p });
  const q = r.quiz || { durationSec: 300, passMark: 1, questions: [] };
  const setQ = (p) => set({ quiz: { ...q, ...p } });
  const setQuestion = (i, p) => setQ({ questions: q.questions.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const valid = r.title.trim().length >= 2 && (r.type !== "VIDEO" || (r.source === "EMBED" ? !!r.embedUrl : !!(r.assetId || r.url))) && (r.type !== "PDF" || !!(r.assetId || r.url)) && (!["QUIZ", "PRACTICE"].includes(r.type) || (q.questions.length && q.questions.every((x) => x.text && x.options.length >= 2)));
  return (
    <Modal open onClose={onClose} title={value.title ? "Edit learning resource" : "Add learning resource"} wide testid="resource-modal" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="brand" disabled={!valid} onClick={() => onSave(r)} data-testid="resource-submit">Done</Button></>}>
      <div className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Type"><Select value={r.type} onChange={(e) => set({ type: e.target.value, quiz: ["QUIZ", "PRACTICE"].includes(e.target.value) ? r.quiz || { durationSec: 300, passMark: 1, questions: [] } : null })} options={[{ value: "VIDEO", label: "Video" }, { value: "PDF", label: "PDF notes" }, { value: "QUIZ", label: "Chapter quiz" }, { value: "PRACTICE", label: "Practice exercise" }]} data-testid="resource-type" /></Field>
          <Field label="Title"><Input value={r.title} onChange={(e) => set({ title: e.target.value })} data-testid="resource-title" /></Field>
        </div>
        {r.type === "VIDEO" && <>
          <Field label="Source"><Select value={r.source} onChange={(e) => set({ source: e.target.value })} options={[{ value: "UPLOAD", label: "Upload video file (stored in S3)" }, { value: "EMBED", label: "YouTube / Vimeo link" }]} data-testid="resource-source" /></Field>
          {r.source === "UPLOAD" ? <Field label="Video file"><MediaUpload kind="VIDEO" testid="resource-video-upload" value={r.assetId || r.url ? { assetId: r.assetId, name: r.assetId ? r.assetName || "Uploaded video" : r.url, durationSec: r.durationSec } : null} onChange={(a) => set(a ? { assetId: a.assetId, assetName: a.name, url: null, durationSec: a.durationSec || r.durationSec } : { assetId: null, url: null })} /></Field>
            : <Field label="Video link" hint="YouTube or Vimeo URL or iframe code. Watch time is tracked through the player's API."><Input value={r.embedUrl || ""} onChange={(e) => set({ embedUrl: e.target.value })} placeholder="https://www.youtube.com/watch?v=…" data-testid="resource-embed" /></Field>}
          <Field label="Duration (seconds)" hint="Filled automatically from uploaded files. For links it is read from the player when students watch."><Input type="number" min="0" value={r.durationSec || ""} onChange={(e) => set({ durationSec: e.target.value ? Math.round(Number(e.target.value)) : null })} data-testid="resource-duration" /></Field>
        </>}
        {r.type === "PDF" && <>
          <Field label="PDF file"><MediaUpload kind="PDF" testid="resource-pdf-upload" value={r.assetId || r.url ? { assetId: r.assetId, name: r.assetId ? r.assetName || "Uploaded PDF" : r.url } : null} onChange={(a) => set(a ? { assetId: a.assetId, assetName: a.name, url: null } : { assetId: null, url: null })} /></Field>
          <Toggle checked={!!r.downloadable} onChange={(v) => set({ downloadable: v })} label="Allow download (students with access can always view it)" data-testid="resource-downloadable" />
        </>}
        {["QUIZ", "PRACTICE"].includes(r.type) && <div className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-4"><Field label="Time limit (minutes)"><Input type="number" min="1" value={Math.round((q.durationSec || 300) / 60)} onChange={(e) => setQ({ durationSec: Math.max(1, Number(e.target.value) || 5) * 60 })} data-testid="quiz-duration" /></Field><Field label="Pass mark"><Input type="number" min="0" value={q.passMark ?? 1} onChange={(e) => setQ({ passMark: Math.max(0, Number(e.target.value) || 0) })} data-testid="quiz-pass-mark" /></Field></div>
          {q.questions.map((x, i) => (
            <Card key={x.id} className="!p-3 space-y-2" data-testid="quiz-question">
              <div className="flex justify-between items-center"><p className="text-sm font-semibold">Question {i + 1}</p><button aria-label="Remove question" onClick={() => setQ({ questions: q.questions.filter((_, k) => k !== i) })} data-testid="quiz-question-remove"><Trash2 className="w-4 h-4 text-gray-400 hover:text-red-600" /></button></div>
              <Input placeholder="Question text" value={x.text} onChange={(e) => setQuestion(i, { text: e.target.value })} data-testid="quiz-q-text" />
              <Input placeholder="Options separated by |" value={x.options.join(" | ")} onChange={(e) => setQuestion(i, { options: e.target.value.split("|").map((o) => o.trim()).filter((o, k, a) => o || k < a.length - 1) })} data-testid="quiz-q-options" />
              <div className="grid grid-cols-2 gap-2"><Select value={String(x.correct)} onChange={(e) => setQuestion(i, { correct: e.target.value })} options={x.options.map((o, k) => ({ value: String(k), label: `Correct: ${o || `option ${k + 1}`}` }))} data-testid="quiz-q-correct" /><Input placeholder="Explanation (optional)" value={x.explanation || ""} onChange={(e) => setQuestion(i, { explanation: e.target.value })} /></div>
            </Card>
          ))}
          <Button size="sm" variant="secondary" onClick={() => setQ({ questions: [...q.questions, { id: tmpId("q"), type: "SINGLE", text: "", options: ["", ""], correct: "0", explanation: "", marks: 1 }] })} data-testid="quiz-add-question"><Plus className="w-3.5 h-3.5" />Question</Button>
        </div>}
      </div>
    </Modal>
  );
}

export default function CourseBuilder({ params }) {
  const { id } = use(params);
  const { data, isLoading, error, refetch } = useGetQuery(`/admin/courses/${id}`);
  const { opts } = useCurriculumOptions();
  const media = useGetQuery("/media/status");
  const [mutate] = useMutateMutation();
  const [doc, setDoc] = useState(null);
  const [base, setBase] = useState(null);
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState("details");
  const [busy, setBusy] = useState(null);
  const [problems, setProblems] = useState(null);
  const [confirmApply, setConfirmApply] = useState(false);
  const [resEdit, setResEdit] = useState(null);
  const [grant, setGrant] = useState({ identifier: "", reason: "" });
  const toast = useToast();

  const dirty = !!doc && !!base && stable(doc) !== stable(base);
  useEffect(() => {
    if (!data) return;
    if (!doc || !dirty) { const d = data.draft || data.live; setDoc(structuredClone(d)); setBase(d); }
    setVersion(data.draftVersion);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  const subjectNames = useMemo(() => (opts?.subjects || []).map((s) => s.name), [opts]);
  if (isLoading || (data && !doc)) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  const edit = (fn) => setDoc((d) => { const n = structuredClone(d); fn(n); return n; });
  const hasPending = !!data.draft;
  const save = async () => {
    setBusy("save"); setProblems(null);
    try { const r = await api.put(`/admin/courses/${id}/draft`, { doc, baseVersion: version }); setBase(structuredClone(doc)); setVersion(r.draftVersion); toast.success("Draft saved. Students still see the published version."); refetch(); }
    catch (e) { setProblems(errorList(axiosErr(e))); toast.error(e); }
    setBusy(null);
  };
  const apply = async () => {
    setBusy("apply"); setProblems(null);
    try { await api.post(`/admin/courses/${id}/apply`, { baseVersion: version }); toast.success("Course updated. Students now see the new version."); setConfirmApply(false); setDoc(null); refetch(); }
    catch (e) { setProblems(errorList(axiosErr(e))); setConfirmApply(false); toast.error(e); }
    setBusy(null);
  };
  const discardPending = async () => {
    if (!confirm("Discard all pending updates? The published course stays as it is.")) return;
    setBusy("discard");
    try { await api.del(`/admin/courses/${id}/draft?baseVersion=${version}`); toast.success("Pending updates discarded"); setDoc(null); refetch(); } catch (e) { toast.error(e); }
    setBusy(null);
  };
  const changeStatus = async (s) => {
    setProblems(null);
    const r = await mutate({ url: `/admin/courses/${id}/status`, method: "POST", body: { status: s } });
    if (r.error) { toast.error(r.error); setProblems(r.error.data?.errors ? r.error.data.errors.filter((x) => !x.ok).map((x) => x.item) : [errorMessage(r.error)]); } else toast.success(`Course ${s.toLowerCase().replace("_", " ")}`);
  };
  const saveResource = (topicId, res) => { edit((n) => { const t = findTopic(n, topicId); const i = t.resources.findIndex((x) => x.id === res.id); if (i >= 0) t.resources[i] = res; else t.resources.push(res); }); setResEdit(null); };

  const iconBtn = "p-1 rounded hover:bg-gray-100 disabled:opacity-30";
  const orderBtns = (arr, i, label) => <><button aria-label={`Move ${label} up`} className={iconBtn} disabled={i === 0} onClick={() => arr(-1)} data-testid={`move-${label}-up`}><ArrowUp className="w-3.5 h-3.5" /></button><button aria-label={`Move ${label} down`} className={iconBtn} onClick={() => arr(1)} data-testid={`move-${label}-down`}><ArrowDown className="w-3.5 h-3.5" /></button></>;

  const topicBlock = (t, ctx, depth = 0) => (
    <div key={t.id} className="border-l-2 border-gray-100 pl-3 mt-3" style={{ marginLeft: depth * 14 }} data-testid="builder-topic">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] uppercase tracking-wide text-grey">{depth ? "Subtopic" : "Topic"}</span>
        <Input className="!py-1 !text-sm flex-1 min-w-[160px]" value={t.title} placeholder="Topic title" onChange={(e) => edit((n) => { findTopic(n, t.id).title = e.target.value; })} data-testid="topic-title-input" />
        <Toggle checked={t.isFreePreview} onChange={(v) => edit((n) => { findTopic(n, t.id).isFreePreview = v; })} label="Free preview" data-testid="topic-free-preview" />
        {orderBtns((dir) => edit((n) => ctx.list(n) && move(ctx.list(n), ctx.index, dir)), ctx.index, "topic")}
        <Button size="sm" variant="ghost" onClick={() => setResEdit({ topicId: t.id, res: emptyResource() })} data-testid="add-resource"><Plus className="w-3.5 h-3.5" />Resource</Button>
        {!depth && <Button size="sm" variant="ghost" onClick={() => edit((n) => { findTopic(n, t.id).subtopics.push(emptyTopic("New subtopic")); })} data-testid="add-subtopic">+ Subtopic</Button>}
        <button aria-label="Delete topic" className={iconBtn} onClick={() => confirm("Remove this topic and its lessons? Student progress is kept.") && edit((n) => { const l = ctx.list(n); l.splice(ctx.index, 1); })} data-testid="delete-topic"><Trash2 className="w-4 h-4 text-gray-400 hover:text-red-600" /></button>
      </div>
      {t.resources.map((r, ri) => { const I = ICON[r.type]; const missing = (r.type === "VIDEO" && !(r.assetId || r.url || r.embedUrl)) || (r.type === "PDF" && !(r.assetId || r.url)); return (
        <div key={r.id} className="flex items-center justify-between gap-2 text-sm py-1.5 pl-2 group" data-testid="builder-resource">
          <span className="flex items-center gap-2 min-w-0"><I className="w-3.5 h-3.5 text-brand shrink-0" /><span className="truncate">{r.title || "Untitled"}</span>{r.source === "EMBED" && r.type === "VIDEO" && <Badge tone="info">link</Badge>}{r.assetId && <Badge>S3</Badge>}{r.type === "PDF" && <Badge tone={r.downloadable ? "active" : undefined}>{r.downloadable ? "download on" : "view only"}</Badge>}{missing && <Badge tone="danger">file missing</Badge>}</span>
          <span className="flex items-center gap-0.5">
            {orderBtns((dir) => edit((n) => move(findTopic(n, t.id).resources, ri, dir)), ri, "resource")}
            <button aria-label="Edit resource" className={iconBtn} onClick={() => setResEdit({ topicId: t.id, res: structuredClone(r) })} data-testid="edit-resource"><Pencil className="w-3.5 h-3.5" /></button>
            <button aria-label="Delete resource" className={iconBtn} onClick={() => edit((n) => { findTopic(n, t.id).resources.splice(ri, 1); })} data-testid="delete-resource"><Trash2 className="w-3.5 h-3.5 text-gray-400 hover:text-red-600" /></button>
          </span>
        </div>); })}
      {t.subtopics.map((s, i) => topicBlock(s, { list: (n) => findTopic(n, t.id).subtopics, index: i }, depth + 1))}
    </div>
  );

  return (
    <>
      <PageHeader title={doc.details.title || "Untitled course"} subtitle={`${data.code} · ${doc.details.board} · ${doc.details.medium || "-"} medium · Class ${doc.details.classes.join(", ")}`} actions={<>
        <StatusBadge status={data.status} data-testid="course-status" />
        {(NEXT[data.status] || []).map((s) => <Button key={s} size="sm" variant="secondary" onClick={() => changeStatus(s)} data-testid={`course-status-${s.toLowerCase()}`}>{s === "IN_REVIEW" ? "Send to review" : s[0] + s.slice(1).toLowerCase()}</Button>)}
        <Link href={`/admin/courses/${id}/preview`} target="_blank" className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg border border-gray-300 hover:bg-gray-50" data-testid="preview-live"><Eye className="w-4 h-4" />Preview live</Link>
        {hasPending && !dirty && <Link href={`/admin/courses/${id}/preview?source=draft`} target="_blank" className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg border border-brand text-brand hover:bg-brand-light" data-testid="preview-draft"><Eye className="w-4 h-4" />Preview updates</Link>}
      </>} />

      <div className="sticky top-16 z-20 -mx-1 mb-4">
        {dirty ? (
          <Card className="!py-3 flex flex-wrap items-center gap-3 border-amber-300 bg-amber-50" data-testid="unsaved-bar">
            <AlertTriangle className="w-4 h-4 text-amber-700" /><span className="text-sm flex-1">You have unsaved changes.</span>
            <Button size="sm" variant="secondary" onClick={() => { setDoc(structuredClone(base)); setProblems(null); }} data-testid="discard-changes"><Undo2 className="w-4 h-4" />Discard changes</Button>
            <Button size="sm" variant="brand" loading={busy === "save"} onClick={save} data-testid="save-draft"><Save className="w-4 h-4" />Save draft</Button>
          </Card>
        ) : hasPending ? (
          <Card className="!py-3 flex flex-wrap items-center gap-3 border-blue-200 bg-blue-50" data-testid="pending-bar">
            <Clock className="w-4 h-4 text-blue-700" /><span className="text-sm flex-1">Pending updates saved by {data.draftUpdatedBy || "an admin"} on {dt(data.draftUpdatedAt)}. Students still see the published version until you update.</span>
            <Button size="sm" variant="secondary" loading={busy === "discard"} onClick={discardPending} data-testid="discard-pending">Discard updates</Button>
            <Button size="sm" variant="brand" onClick={() => setConfirmApply(true)} data-testid="update-course"><UploadCloud className="w-4 h-4" />Update course</Button>
          </Card>
        ) : <p className="text-xs text-grey px-1" data-testid="no-changes">All changes are live. Edit anything below to start a draft.</p>}
      </div>
      {media.data && !media.data.configured && <Card className="mb-4 border-amber-300 bg-amber-50 text-sm" data-testid="storage-not-configured">File storage (AWS S3) is not configured, so uploads are disabled. Video links and existing files keep working.</Card>}
      {problems && <Card className="mb-4 border-red-200 bg-red-50" data-testid="course-problems"><p className="font-semibold text-sm mb-1 text-red-700">Please fix before continuing</p>{problems.map((p) => <p key={p} className="text-sm text-red-700">• {p}</p>)}</Card>}

      <Tabs testid="course-tabs" value={tab} onChange={setTab} tabs={[{ value: "details", label: "Details & pricing" }, { value: "curriculum", label: "Curriculum" }, { value: "enrolments", label: "Enrolments", count: data.enrollments.length }]} />
      {tab === "details" && <Card><CourseDetailsForm value={doc.details} onChange={(details) => edit((n) => { n.details = details; })} opts={opts} /></Card>}
      {tab === "curriculum" && (
        <div className="space-y-5" data-testid="curriculum-builder">
          {doc.subjects.map((s, si) => (
            <Card key={s.id} className="border-l-4 border-l-brand" data-testid="builder-subject">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-brand-ink">Subject {si + 1}</span>
                <Input list="subject-options" className="!py-1.5 flex-1 min-w-[180px] font-semibold" value={s.name} placeholder="Subject name" onChange={(e) => edit((n) => { n.subjects[si].name = e.target.value; })} data-testid="subject-name-input" />
                {orderBtns((dir) => edit((n) => move(n.subjects, si, dir)), si, "subject")}
                <button aria-label="Delete subject" className={iconBtn} disabled={doc.subjects.length === 1} onClick={() => confirm(`Remove subject "${s.name}" and everything in it? Student progress is kept.`) && edit((n) => { n.subjects.splice(si, 1); })} data-testid="delete-subject"><Trash2 className="w-4 h-4 text-gray-400 hover:text-red-600" /></button>
              </div>
              {s.chapters.map((ch, ci) => (
                <div key={ch.id} className="mt-4 rounded-lg border border-gray-200 p-3" data-testid="builder-chapter">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-grey">Ch {ci + 1}</span>
                    <Input className="!py-1.5 flex-1 min-w-[180px] font-medium" value={ch.title} placeholder="Chapter title" onChange={(e) => edit((n) => { n.subjects[si].chapters[ci].title = e.target.value; })} data-testid="chapter-title-input" />
                    {orderBtns((dir) => edit((n) => move(n.subjects[si].chapters, ci, dir)), ci, "chapter")}
                    <button aria-label="Delete chapter" className={iconBtn} onClick={() => confirm("Remove this chapter and its contents? Student progress is kept.") && edit((n) => { n.subjects[si].chapters.splice(ci, 1); })} data-testid="delete-chapter"><Trash2 className="w-4 h-4 text-gray-400 hover:text-red-600" /></button>
                  </div>
                  <Input className="!py-1 !text-xs mt-2" value={ch.objectives || ""} placeholder="Learning objectives (optional)" onChange={(e) => edit((n) => { n.subjects[si].chapters[ci].objectives = e.target.value; })} data-testid="chapter-objectives-input" />
                  {ch.topics.map((t, ti) => topicBlock(t, { list: (n) => n.subjects[si].chapters[ci].topics, index: ti }))}
                  <Button size="sm" variant="ghost" className="mt-2" onClick={() => edit((n) => { n.subjects[si].chapters[ci].topics.push(emptyTopic("New topic")); })} data-testid="add-topic-button"><Plus className="w-3.5 h-3.5" />Topic</Button>
                </div>
              ))}
              <Button size="sm" variant="secondary" className="mt-3" onClick={() => edit((n) => { n.subjects[si].chapters.push(emptyChapter("New chapter")); })} data-testid="curriculum-add-chapter"><Plus className="w-4 h-4" />Chapter</Button>
            </Card>
          ))}
          <datalist id="subject-options">{subjectNames.map((n) => <option key={n} value={n} />)}</datalist>
          <Button variant="secondary" onClick={() => edit((n) => { n.subjects.push(emptySubject("")); })} data-testid="curriculum-add-subject"><Plus className="w-4 h-4" />Add subject</Button>
        </div>
      )}
      {tab === "enrolments" && (
        <>
          <Card className="mb-4"><p className="font-semibold text-sm mb-3">Grant access (reason required, audited)</p><div className="grid sm:grid-cols-3 gap-3"><Input placeholder="Student email or mobile" value={grant.identifier} onChange={(e) => setGrant({ ...grant, identifier: e.target.value })} data-testid="grant-identifier" /><Input placeholder="Reason" value={grant.reason} onChange={(e) => setGrant({ ...grant, reason: e.target.value })} data-testid="grant-reason" /><Button onClick={async () => { const r = await mutate({ url: `/admin/courses/${id}/enrollments`, method: "POST", body: grant }); if (r.error) toast.error(r.error); else { toast.success("Access granted"); setGrant({ identifier: "", reason: "" }); } }} data-testid="grant-submit">Grant access</Button></div></Card>
          <Table testid="course-enrolments" rows={data.enrollments} columns={[
            { key: "s", label: "Student", render: (r) => <div><p>{r.student.name}</p><p className="text-xs text-grey">{r.student.email}</p></div> },
            { key: "source", label: "Source" }, { key: "startAt", label: "Start", render: (r) => dt(r.startAt) }, { key: "expiresAt", label: "Expiry", render: (r) => dt(r.expiresAt) },
            { key: "progress", label: "Progress", render: (r) => <div className="flex items-center gap-2"><span className="tabular-nums text-sm" data-testid="enrolment-progress-pct">{r.progress.pct}%</span><StatusPill status={r.progress.status} /></div> },
            { key: "status", label: "Access", render: (r) => <StatusBadge status={r.status} /> },
            { key: "a", label: "", render: (r) => <div className="flex gap-2 justify-end"><Button size="sm" variant="secondary" onClick={async () => { const reason = prompt("Reason for 30-day extension"); if (reason) { const x = await mutate({ url: `/admin/enrollments/${r.id}`, method: "PATCH", body: { action: "extend", days: 30, reason } }); x.error ? toast.error(x.error) : toast.success("Validity extended"); } }} data-testid="enrol-extend">Extend 30d</Button><Button size="sm" variant="danger" onClick={async () => { const reason = prompt("Reason for removal"); if (reason) { const x = await mutate({ url: `/admin/enrollments/${r.id}`, method: "PATCH", body: { action: "remove", reason } }); x.error ? toast.error(x.error) : toast.success("Access removed"); } }} data-testid="enrol-remove">Remove</Button></div> },
          ]} />
        </>
      )}

      {resEdit && <ResourceModal value={resEdit.res} onClose={() => setResEdit(null)} onSave={(r) => saveResource(resEdit.topicId, r)} />}
      <Modal open={confirmApply} onClose={() => setConfirmApply(false)} title="Update the live course?" testid="confirm-update-modal" footer={<><Button variant="secondary" onClick={() => setConfirmApply(false)}>Cancel</Button><Button variant="brand" loading={busy === "apply"} onClick={apply} data-testid="confirm-update">Update course</Button></>}>
        <div className="text-sm space-y-2">
          <p>The pending updates will replace what students currently see{data.status === "PUBLISHED" ? " in this published course" : ""}, including details, price and curriculum.</p>
          <p className="text-grey">Removed lessons are archived and existing student progress is preserved. Tip: <Link href={`/admin/courses/${id}/preview?source=draft`} target="_blank" className="text-brand underline">preview the updates</Link> first.</p>
        </div>
      </Modal>
    </>
  );
}
