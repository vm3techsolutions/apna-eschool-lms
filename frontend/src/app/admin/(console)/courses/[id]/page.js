"use client";
// Curriculum builder: Chapter → Topic → Subtopic → Resources, publish checklist, enrolment admin.
import { use, useState } from "react";
import { Plus, Trash2, PlayCircle, FileText, ListChecks, Eye } from "lucide-react";
import { PageHeader, Card, Loading, ErrorBox, Button, Modal, Field, Input, Select, StatusBadge, Badge, Tabs, Table, Toggle, useToast } from "@/components/ui";
import UploadButton from "@/components/UploadButton";
import { useGetQuery, useMutateMutation } from "@/store";
import { dt } from "@/lib/format";

const ICON = { VIDEO: PlayCircle, PDF: FileText, QUIZ: ListChecks, PRACTICE: ListChecks };
const NEXT = { DRAFT: ["IN_REVIEW", "PUBLISHED"], IN_REVIEW: ["PUBLISHED", "DRAFT"], PUBLISHED: ["UNPUBLISHED"], UNPUBLISHED: ["PUBLISHED", "ARCHIVED"], ARCHIVED: ["DRAFT"] };

export default function CourseBuilder({ params }) {
  const { id } = use(params);
  const { data: c, isLoading, error } = useGetQuery(`/admin/courses/${id}`);
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [tab, setTab] = useState("curriculum");
  const [res, setRes] = useState(null);
  const [checklist, setChecklist] = useState(null);
  const [grant, setGrant] = useState({ identifier: "", reason: "" });
  const [newCh, setNewCh] = useState("");
  const [newTopic, setNewTopic] = useState({});
  const toast = useToast();
  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const run = async (args, ok) => { const r = await mutate(args); if (r.error) { toast.error(r.error); if (r.error.data?.errors) setChecklist(r.error.data.errors); } else if (ok) toast.success(ok); return r; };

  const addResource = async () => {
    const body = { ...res, durationSec: res.durationSec ? Number(res.durationSec) : null };
    if (res.type === "QUIZ" || res.type === "PRACTICE") body.quiz = { durationSec: 300, passMark: 1, questions: [{ id: "q1", type: "SINGLE", text: res.qText, options: res.qOptions.split("|").map((x) => x.trim()), correct: String(res.qCorrect), explanation: res.qExpl, marks: 1 }] };
    const r = await run({ url: `/admin/topics/${res.topicId}/resources`, method: "POST", body }, "Resource added");
    if (!r.error) setRes(null);
  };
  const topicBlock = (t, chId, depth = 0) => (
    <div key={t.id} className="border-l-2 border-gray-100 pl-3 mt-2" style={{ marginLeft: depth * 12 }} data-testid="builder-topic">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{depth ? "Subtopic" : "Topic"}: {t.title}</p>
        <div className="flex items-center gap-2">
          <Toggle checked={t.isFreePreview} onChange={(v) => run({ url: `/admin/topics/${t.id}`, method: "PATCH", body: { isFreePreview: v } })} label="Free preview" data-testid="topic-free-preview" />
          <Button size="sm" variant="ghost" onClick={() => setRes({ topicId: t.id, type: "VIDEO", source: "UPLOAD", title: "", url: "", embed: "", durationSec: "", downloadable: false, qText: "", qOptions: "", qCorrect: 0, qExpl: "" })} data-testid="add-resource"><Plus className="w-3.5 h-3.5" />Resource</Button>
          {!depth && <Button size="sm" variant="ghost" onClick={() => { const title = prompt("Subtopic title"); if (title) run({ url: `/admin/chapters/${chId}/topics`, method: "POST", body: { title, parentId: t.id } }); }} data-testid="add-subtopic">+ Subtopic</Button>}
          <button aria-label="Delete topic" onClick={() => confirm("Delete topic?") && run({ url: `/admin/topics/${t.id}`, method: "DELETE" })}><Trash2 className="w-4 h-4 text-gray-400 hover:text-red-600" /></button>
        </div>
      </div>
      {t.resources.map((r) => { const I = ICON[r.type]; return <div key={r.id} className="flex items-center justify-between text-sm py-1 pl-2"><span className="flex items-center gap-2"><I className="w-3.5 h-3.5 text-brand" />{r.title}{r.source === "EMBED" && <Badge tone="info">embed</Badge>}</span><button aria-label="Delete resource" onClick={() => run({ url: `/admin/resources/${r.id}`, method: "DELETE" })}><Trash2 className="w-3.5 h-3.5 text-gray-400 hover:text-red-600" /></button></div>; })}
      {(t.subtopics || []).map((s) => topicBlock(s, chId, depth + 1))}
    </div>
  );

  return (
    <>
      <PageHeader title={c.title} subtitle={`${c.code} · ${c.board} · Class ${c.classes.join(", ")} · ${c.subject} · ${c.visibility}`} actions={<>
        <StatusBadge status={c.status} data-testid="course-status" />
        {(NEXT[c.status] || []).map((s) => <Button key={s} size="sm" variant={s === "PUBLISHED" ? "brand" : "secondary"} onClick={() => { setChecklist(null); run({ url: `/admin/courses/${id}/status`, method: "POST", body: { status: s } }, `Course ${s.toLowerCase().replace("_", " ")}`); }} data-testid={`course-status-${s.toLowerCase()}`}>{s === "IN_REVIEW" ? "Send to review" : s[0] + s.slice(1).toLowerCase()}</Button>)}
      </>} />
      {checklist && <Card className="mb-4" data-testid="publish-checklist"><p className="font-semibold text-sm mb-2">Publish checklist</p>{checklist.map((x) => <p key={x.item} className={`text-sm ${x.ok ? "text-emerald-700" : "text-red-600"}`}>{x.ok ? "✓" : "✗"} {x.item}</p>)}</Card>}
      <Tabs testid="course-tabs" value={tab} onChange={setTab} tabs={[{ value: "curriculum", label: "Curriculum" }, { value: "enrolments", label: "Enrolments", count: c.enrollments.length }]} />
      {tab === "curriculum" && (
        <div className="space-y-4" data-testid="curriculum-builder">
          {c.chapters.map((ch, i) => (
            <Card key={ch.id} data-testid="builder-chapter">
              <div className="flex items-center justify-between"><p className="font-semibold">Chapter {i + 1}: {ch.title}</p><button aria-label="Delete chapter" onClick={() => confirm("Delete chapter and its contents?") && run({ url: `/admin/chapters/${ch.id}`, method: "DELETE" })}><Trash2 className="w-4 h-4 text-gray-400 hover:text-red-600" /></button></div>
              {ch.topics.map((t) => topicBlock(t, ch.id))}
              <div className="flex gap-2 mt-3"><Input className="!py-1.5" placeholder="New topic title" value={newTopic[ch.id] || ""} onChange={(e) => setNewTopic({ ...newTopic, [ch.id]: e.target.value })} data-testid="new-topic-input" /><Button size="sm" variant="secondary" disabled={!newTopic[ch.id]} onClick={async () => { const r = await run({ url: `/admin/chapters/${ch.id}/topics`, method: "POST", body: { title: newTopic[ch.id] } }); if (!r.error) setNewTopic({ ...newTopic, [ch.id]: "" }); }} data-testid="add-topic-button">Add topic</Button></div>
            </Card>
          ))}
          <div className="flex gap-2 max-w-lg"><Input placeholder="New chapter title" value={newCh} onChange={(e) => setNewCh(e.target.value)} data-testid="new-chapter-input" /><Button disabled={!newCh} onClick={async () => { const r = await run({ url: `/admin/courses/${id}/chapters`, method: "POST", body: { title: newCh } }); if (!r.error) setNewCh(""); }} data-testid="curriculum-add-chapter"><Plus className="w-4 h-4" />Chapter</Button></div>
        </div>
      )}
      {tab === "enrolments" && (
        <>
          <Card className="mb-4"><p className="font-semibold text-sm mb-3">Grant access (reason required, audited)</p><div className="grid sm:grid-cols-3 gap-3"><Input placeholder="Student email or mobile" value={grant.identifier} onChange={(e) => setGrant({ ...grant, identifier: e.target.value })} data-testid="grant-identifier" /><Input placeholder="Reason" value={grant.reason} onChange={(e) => setGrant({ ...grant, reason: e.target.value })} data-testid="grant-reason" /><Button onClick={async () => { const r = await run({ url: `/admin/courses/${id}/enrollments`, method: "POST", body: grant }, "Access granted"); if (!r.error) setGrant({ identifier: "", reason: "" }); }} data-testid="grant-submit">Grant access</Button></div></Card>
          <Table testid="course-enrolments" rows={c.enrollments} columns={[
            { key: "s", label: "Student", render: (r) => <div><p>{r.student.name}</p><p className="text-xs text-grey">{r.student.email}</p></div> },
            { key: "source", label: "Source" }, { key: "startAt", label: "Start", render: (r) => dt(r.startAt) }, { key: "expiresAt", label: "Expiry", render: (r) => dt(r.expiresAt) },
            { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
            { key: "a", label: "", render: (r) => <div className="flex gap-2 justify-end"><Button size="sm" variant="secondary" onClick={() => { const reason = prompt("Reason for 30-day extension"); if (reason) run({ url: `/admin/enrollments/${r.id}`, method: "PATCH", body: { action: "extend", days: 30, reason } }, "Validity extended"); }} data-testid="enrol-extend">Extend 30d</Button><Button size="sm" variant="danger" onClick={() => { const reason = prompt("Reason for removal"); if (reason) run({ url: `/admin/enrollments/${r.id}`, method: "PATCH", body: { action: "remove", reason } }, "Access removed"); }} data-testid="enrol-remove">Remove</Button></div> },
          ]} />
        </>
      )}
      <Modal open={!!res} onClose={() => setRes(null)} title="Add learning resource" testid="resource-modal" footer={<Button onClick={addResource} loading={saving} data-testid="resource-submit">Add</Button>}>
        {res && (
          <div className="space-y-4">
            <Field label="Type"><Select value={res.type} onChange={(e) => setRes({ ...res, type: e.target.value })} options={[{ value: "VIDEO", label: "Video" }, { value: "PDF", label: "PDF notes" }, { value: "QUIZ", label: "Chapter quiz" }, { value: "PRACTICE", label: "Practice exercise" }]} data-testid="resource-type" /></Field>
            <Field label="Title"><Input value={res.title} onChange={(e) => setRes({ ...res, title: e.target.value })} data-testid="resource-title" /></Field>
            {res.type === "VIDEO" && <>
              <Field label="Source"><Select value={res.source} onChange={(e) => setRes({ ...res, source: e.target.value })} options={[{ value: "UPLOAD", label: "Upload / file URL" }, { value: "EMBED", label: "Embed (YouTube / Vimeo)" }]} data-testid="resource-source" /></Field>
              {res.source === "UPLOAD" ? <Field label="Video file" hint="MP4/WebM up to 50 MB in this build"><div className="flex gap-2 items-center"><Input value={res.url} onChange={(e) => setRes({ ...res, url: e.target.value })} placeholder="https://…mp4" data-testid="resource-url" /><UploadButton kind="video" testid="resource-video-upload" onDone={(url) => setRes({ ...res, url })} /></div></Field>
                : <Field label="Video URL or iframe code" hint="Only approved hosts. Scripts and unknown attributes are stripped. Watermark & download blocking don't apply to embeds; use unlisted links for paid courses."><Input value={res.embed} onChange={(e) => setRes({ ...res, embed: e.target.value })} data-testid="resource-embed" /></Field>}
              <Field label="Duration (seconds)"><Input type="number" value={res.durationSec} onChange={(e) => setRes({ ...res, durationSec: e.target.value })} data-testid="resource-duration" /></Field>
            </>}
            {res.type === "PDF" && <><Field label="PDF"><div className="flex gap-2 items-center"><Input value={res.url} onChange={(e) => setRes({ ...res, url: e.target.value })} data-testid="resource-pdf-url" /><UploadButton kind="pdf" testid="resource-pdf-upload" onDone={(url) => setRes({ ...res, url })} /></div></Field><Toggle checked={res.downloadable} onChange={(v) => setRes({ ...res, downloadable: v })} label="Allow download" /></>}
            {(res.type === "QUIZ" || res.type === "PRACTICE") && <>
              <Field label="Question"><Input value={res.qText} onChange={(e) => setRes({ ...res, qText: e.target.value })} data-testid="quiz-q-text" /></Field>
              <Field label="Options" hint="Separate with |"><Input value={res.qOptions} onChange={(e) => setRes({ ...res, qOptions: e.target.value })} data-testid="quiz-q-options" /></Field>
              <Field label="Correct option number (starting at 0)"><Input type="number" value={res.qCorrect} onChange={(e) => setRes({ ...res, qCorrect: e.target.value })} data-testid="quiz-q-correct" /></Field>
              <Field label="Explanation"><Input value={res.qExpl} onChange={(e) => setRes({ ...res, qExpl: e.target.value })} /></Field>
            </>}
          </div>
        )}
      </Modal>
    </>
  );
}
