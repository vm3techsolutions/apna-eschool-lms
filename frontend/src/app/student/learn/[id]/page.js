"use client";
// Course player: curriculum tree + video (periodic progress save, resume, speed), PDF viewer, quizzes.
import Link from "next/link";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PlayCircle, FileText, ListChecks, Lock, CheckCircle2, ChevronLeft, ChevronRight, Download, Flag, Timer } from "lucide-react";
import { Button, Loading, ErrorBox, Badge, Progress, cx, useToast, Modal } from "@/components/ui";
import { useGetQuery } from "@/store";
import { api } from "@/lib/api";

const ICON = { VIDEO: PlayCircle, PDF: FileText, QUIZ: ListChecks, PRACTICE: ListChecks };
const SPEEDS = [0.5, 1, 1.25, 1.5, 2];

function flatten(course) {
  const out = [];
  const walk = (t, chapter) => { t.resources.forEach((r) => out.push({ ...r, locked: t.locked, topic: t.title, chapter })); (t.subtopics || []).forEach((s) => walk(s, chapter)); };
  course.chapters.forEach((ch) => ch.topics.forEach((t) => walk(t, ch.title)));
  return out;
}

function VideoLesson({ res, initial, onProgress }) {
  const ref = useRef(null);
  const last = useRef({ t: 0, sent: Date.now() });
  const [speed, setSpeed] = useState(1);
  const save = async (force) => {
    const v = ref.current; if (!v) return;
    const now = v.currentTime;
    const delta = Math.max(0, Math.min(60, now - last.current.t));
    if (!force && Date.now() - last.current.sent < 10000) return;
    last.current = { t: now, sent: Date.now() };
    try { const r = await api.post("/student/progress", { resourceId: res.id, positionSec: now, watchedDeltaSec: delta, durationSec: Math.round(v.duration || 0) }); onProgress(res.id, r); } catch { /* retried on next tick */ }
  };
  useEffect(() => () => { save(true); }, [res.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (res.embedUrl) return (
    <div>
      <iframe src={res.embedUrl} className="w-full aspect-video rounded-lg bg-black" allow="fullscreen; picture-in-picture" allowFullScreen title={res.title} sandbox="allow-scripts allow-same-origin allow-presentation" />
      <p className="text-xs text-gray-400 mt-2">Embedded video: watch-time tracking, watermark and download blocking are controlled by the video host.</p>
    </div>
  );
  return (
    <div>
      <video ref={ref} key={res.id} src={res.url} controls controlsList="nodownload" className="w-full aspect-video rounded-lg bg-black" data-testid="course-player-video"
        onLoadedMetadata={(e) => { if (initial?.positionSec && initial.positionSec < e.target.duration - 2) e.target.currentTime = initial.positionSec; last.current.t = e.target.currentTime; e.target.playbackRate = speed; }}
        onTimeUpdate={(e) => { if (e.target.currentTime < last.current.t) last.current.t = e.target.currentTime; save(false); }}
        onPause={() => save(true)} onEnded={() => save(true)} onSeeked={(e) => { last.current.t = e.target.currentTime; }} />
      <div className="flex items-center gap-2 mt-3" data-testid="speed-controls">
        <span className="text-xs text-gray-400">Speed</span>
        {SPEEDS.map((s) => <button key={s} onClick={() => { setSpeed(s); if (ref.current) ref.current.playbackRate = s; }} data-testid={`speed-${s}`} className={cx("text-xs px-2.5 py-1 rounded-md", speed === s ? "bg-brand text-white" : "bg-white/10 text-gray-300 hover:bg-white/20")}>{s}×</button>)}
        {initial?.positionSec > 0 && <span className="text-xs text-gray-400 ml-auto">Resumed at {Math.floor(initial.positionSec / 60)}:{String(Math.floor(initial.positionSec % 60)).padStart(2, "0")}</span>}
      </div>
    </div>
  );
}

function Quiz({ res, onDone }) {
  const q = res.quiz || { questions: [] };
  const [started, setStarted] = useState(false);
  const [i, setI] = useState(0);
  const [ans, setAns] = useState({});
  const [review, setReview] = useState({});
  const [left, setLeft] = useState(q.durationSec || 300);
  const [result, setResult] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const toast = useToast();
  const submit = async (timedOut = false) => {
    setConfirm(false);
    try { const r = await api.post(`/student/quiz/${res.id}/submit`, { answers: ans, timedOut }); setResult(r); onDone(res.id); } catch (e) { toast.error(e); }
  };
  useEffect(() => {
    if (!started || result) return;
    if (left <= 0) { submit(true); return; }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [started, left, result]); // eslint-disable-line react-hooks/exhaustive-deps

  if (result) return (
    <div className="bg-white text-black rounded-xl p-6" data-testid="quiz-result">
      <p className="font-heading text-2xl font-bold">Score {result.score}/{result.total} <span className="text-base text-grey">({result.accuracy}% accuracy)</span></p>
      {result.timedOut && <p className="text-sm text-amber-700">Time ran out — the quiz was submitted automatically.</p>}
      <div className="mt-4 space-y-3">{q.questions.map((qq, k) => { const r = result.results.find((x) => x.id === qq.id); return (
        <div key={qq.id} className={cx("rounded-lg border p-3 text-sm", r.correct ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50")}>
          <p className="font-medium">{k + 1}. {qq.text} {r.correct ? "✓" : "✗"}</p>
          <p className="text-xs mt-1">Correct answer: {[].concat(r.answer).map((a) => qq.options[a]).join(", ")}</p>
          {r.explanation && <p className="text-xs text-grey mt-1">{r.explanation}</p>}
        </div>); })}</div>
      <Button variant="secondary" className="mt-4" onClick={() => { setResult(null); setAns({}); setReview({}); setI(0); setLeft(q.durationSec || 300); setStarted(false); }} data-testid="quiz-retake">Retake</Button>
    </div>
  );
  if (!started) return (
    <div className="bg-white text-black rounded-xl p-6" data-testid="quiz-intro">
      <Badge tone="brand">{res.type === "QUIZ" ? "Chapter quiz" : "Practice test"}</Badge>
      <p className="font-heading text-xl font-bold mt-2">{res.title}</p>
      <p className="text-sm text-grey mt-2">{q.instructions || "Answer all questions."}</p>
      <p className="text-sm mt-2">{q.questions.length} questions · {Math.round((q.durationSec || 300) / 60)} minutes{q.passMark ? ` · pass mark ${q.passMark}` : ""}</p>
      <Button variant="brand" className="mt-4" onClick={() => setStarted(true)} data-testid="quiz-start">Start quiz</Button>
    </div>
  );
  const cur = q.questions[i];
  const pick = (v) => setAns({ ...ans, [cur.id]: cur.type === "MULTI" ? ((ans[cur.id] || []).includes(v) ? ans[cur.id].filter((x) => x !== v) : [...(ans[cur.id] || []), v]) : v });
  const chosen = (v) => (cur.type === "MULTI" ? (ans[cur.id] || []).includes(v) : ans[cur.id] === v);
  return (
    <div className="bg-white text-black rounded-xl p-6" data-testid="quiz-running">
      <div className="flex justify-between items-center mb-4"><span className="text-sm text-grey">Question {i + 1} of {q.questions.length}{cur.type === "MULTI" && " · select all that apply"}</span><span className={cx("flex items-center gap-1 text-sm font-semibold", left < 30 && "text-red-600")} data-testid="quiz-timer"><Timer className="w-4 h-4" />{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span></div>
      <p className="font-semibold">{cur.text}</p>
      <div className="mt-4 space-y-2">{cur.options.map((o, k) => (
        <button key={k} onClick={() => pick(String(k))} data-testid={`quiz-option-${k}`} className={cx("w-full text-left px-4 py-3 rounded-lg border text-sm transition-colors", chosen(String(k)) ? "border-brand bg-brand-light" : "border-gray-200 hover:bg-gray-50")}>{o}</button>
      ))}</div>
      <div className="flex flex-wrap gap-1.5 mt-5" data-testid="quiz-palette">{q.questions.map((qq, k) => (
        <button key={qq.id} onClick={() => setI(k)} className={cx("w-8 h-8 rounded-md text-xs font-medium border", k === i && "ring-2 ring-brand", review[qq.id] ? "bg-amber-100 border-amber-300" : ans[qq.id] !== undefined ? "bg-emerald-100 border-emerald-300" : "bg-white border-gray-200")}>{k + 1}</button>
      ))}</div>
      <div className="flex justify-between mt-5 gap-2 flex-wrap">
        <div className="flex gap-2"><Button variant="secondary" size="sm" disabled={i === 0} onClick={() => setI(i - 1)} data-testid="quiz-prev">Previous</Button><Button variant="secondary" size="sm" disabled={i === q.questions.length - 1} onClick={() => setI(i + 1)} data-testid="quiz-next">Next</Button></div>
        <div className="flex gap-2"><Button variant="ghost" size="sm" onClick={() => setReview({ ...review, [cur.id]: !review[cur.id] })} data-testid="quiz-mark-review"><Flag className="w-3.5 h-3.5" />{review[cur.id] ? "Unmark" : "Mark for review"}</Button><Button variant="brand" size="sm" onClick={() => setConfirm(true)} data-testid="quiz-submit">Submit</Button></div>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Submit quiz?" testid="quiz-confirm" footer={<><Button variant="secondary" onClick={() => setConfirm(false)}>Keep answering</Button><Button variant="brand" onClick={() => submit(false)} data-testid="quiz-confirm-submit">Submit</Button></>}>
        <p className="text-sm">You answered {Object.keys(ans).length} of {q.questions.length} questions.</p>
      </Modal>
    </div>
  );
}

export default function Learn({ params }) {
  const { id } = use(params);
  const sp = useSearchParams();
  const { data, isLoading, error, refetch } = useGetQuery(`/student/courses/${id}/learn`);
  const [current, setCurrent] = useState(null);
  const [prog, setProg] = useState({});
  const toast = useToast();
  useEffect(() => { if (data) setProg(data.progress); }, [data]);
  const items = useMemo(() => (data ? flatten(data.course) : []), [data]);
  useEffect(() => {
    if (!items.length || current) return;
    const want = sp.get("r");
    setCurrent(items.find((x) => x.id === want && !x.locked) || items.find((x) => !x.locked && !data.progress[x.id]?.completed) || items.find((x) => !x.locked) || items[0]);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const idx = items.findIndex((x) => x.id === current?.id);
  const done = items.filter((x) => prog[x.id]?.completed).length;
  const onProgress = (rid, r) => setProg((p) => ({ ...p, [rid]: { ...(p[rid] || {}), ...r } }));
  const markPdf = async () => { try { const r = await api.post("/student/progress", { resourceId: current.id, positionSec: 0, markComplete: true }); onProgress(current.id, r); toast.success("Marked as complete"); } catch (e) { toast.error(e); } };

  const tree = (t, depth = 0) => (
    <div key={t.id} style={{ paddingLeft: depth * 12 }}>
      <p className="text-xs font-semibold text-gray-500 px-2 pt-3 pb-1 flex items-center gap-1">{t.locked && <Lock className="w-3 h-3" />}{t.title}{t.isFreePreview && !data.enrolled && <Badge tone="active">Free</Badge>}</p>
      {t.resources.map((r) => { const I = ICON[r.type]; const c = prog[r.id]?.completed; return (
        <button key={r.id} disabled={t.locked} onClick={() => setCurrent(items.find((x) => x.id === r.id))} data-testid={`lesson-${r.id}`}
          className={cx("w-full flex items-center gap-2 px-2 py-2 rounded-md text-left text-sm transition-colors", current?.id === r.id ? "bg-brand-light text-brand-ink" : "hover:bg-gray-50", t.locked && "opacity-50 cursor-not-allowed")}>
          {c ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : t.locked ? <Lock className="w-4 h-4 text-gray-400 shrink-0" /> : <I className="w-4 h-4 text-gray-500 shrink-0" />}
          <span className="truncate">{r.title}</span>
        </button>); })}
      {(t.subtopics || []).map((s) => tree(s, depth + 1))}
    </div>
  );

  return (
    <div className="-mx-4 lg:-mx-8 -my-6 lg:-my-8 flex flex-col lg:flex-row min-h-[calc(100vh-64px)]">
      <div className="flex-1 bg-[#0A0A0A] text-white p-4 lg:p-6">
        <Link href="/student/access" className="text-xs text-gray-400 hover:text-white">← My courses</Link>
        <h1 className="text-lg font-bold mt-1" data-testid="player-course-title">{data.course.title}</h1>
        {!data.enrolled && <div className="mt-3 rounded-lg bg-white/10 px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2" data-testid="player-locked-banner"><span>You're viewing free previews. Buy the course to unlock every lesson.</span><Link href={`/courses/${data.course.slug}`} className="px-3 py-1.5 rounded-md bg-brand text-white text-xs font-medium">Unlock course</Link></div>}
        {current && (
          <div className="mt-4">
            <p className="text-xs text-gray-400">{current.chapter} · {current.topic}</p>
            <h2 className="text-xl font-bold mb-4" data-testid="player-lesson-title">{current.title}</h2>
            {current.locked ? <div className="aspect-video rounded-lg bg-white/5 flex items-center justify-center text-gray-400"><Lock className="w-6 h-6 mr-2" />Locked</div>
              : current.type === "VIDEO" ? <VideoLesson res={current} initial={prog[current.id]} onProgress={onProgress} />
              : current.type === "PDF" ? (
                <div>
                  <iframe src={current.url} className="w-full h-[65vh] rounded-lg bg-white" title={current.title} data-testid="pdf-viewer" />
                  <div className="flex gap-2 mt-3">
                    {current.downloadable && <a href={current.url} download target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20" data-testid="pdf-download"><Download className="w-4 h-4" />Download</a>}
                    {!prog[current.id]?.completed && <Button size="sm" variant="brand" onClick={markPdf} data-testid="pdf-mark-complete">Mark as complete</Button>}
                  </div>
                </div>
              ) : <Quiz res={current} onDone={(rid) => onProgress(rid, { completed: true })} />}
            <div className="flex justify-between mt-6">
              <Button variant="ghost" className="text-gray-300 hover:bg-white/10" disabled={idx <= 0 || items[idx - 1]?.locked} onClick={() => setCurrent(items[idx - 1])} data-testid="lesson-prev"><ChevronLeft className="w-4 h-4" />Previous</Button>
              <Button variant="ghost" className="text-gray-300 hover:bg-white/10" disabled={idx >= items.length - 1 || items[idx + 1]?.locked} onClick={() => { refetch(); setCurrent(items[idx + 1]); }} data-testid="lesson-next">Next<ChevronRight className="w-4 h-4" /></Button>
            </div>
          </div>
        )}
      </div>
      <aside className="w-full lg:w-80 bg-white border-l border-gray-200 p-4 lg:overflow-y-auto lg:max-h-[calc(100vh-64px)]" data-testid="player-curriculum">
        <p className="text-sm font-semibold">Course progress</p>
        <Progress value={items.length ? (done / items.length) * 100 : 0} className="mt-2" />
        <p className="text-xs text-grey mt-1" data-testid="player-progress-text">{done}/{items.length} completed</p>
        {data.course.chapters.map((ch, i) => (
          <div key={ch.id} className="mt-4"><p className="text-sm font-bold">Ch {i + 1}. {ch.title}</p>{ch.topics.map((t) => tree(t))}</div>
        ))}
      </aside>
    </div>
  );
}
