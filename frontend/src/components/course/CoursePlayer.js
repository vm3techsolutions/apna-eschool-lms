"use client";
// Shared course player used by students (tracked) and by admins (preview, untracked).
// Curriculum order: Subject → Chapter → Topic → Subtopic → Resource; Previous/Next follow that order across chapters and subjects.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PlayCircle, FileText, ListChecks, Lock, CheckCircle2, ChevronLeft, ChevronRight, ChevronDown, CircleDashed } from "lucide-react";
import { Button, Progress, cx } from "@/components/ui";
import { flattenLessons, STATUS_LABEL } from "@/lib/curriculumDoc";
import VideoPlayer from "./VideoPlayer";
import PdfViewer from "./PdfViewer";
import Quiz from "./Quiz";

const ICON = { VIDEO: PlayCircle, PDF: FileText, QUIZ: ListChecks, PRACTICE: ListChecks };
const TONE = { NOT_STARTED: "bg-gray-100 text-gray-600", IN_PROGRESS: "bg-amber-100 text-amber-800", COMPLETED: "bg-emerald-100 text-emerald-800" };

export function StatusPill({ status = "NOT_STARTED", pct, testid }) {
  return <span className={cx("inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap", TONE[status])} data-testid={testid}>{STATUS_LABEL[status]}{status === "IN_PROGRESS" && pct != null ? ` · ${pct}%` : ""}</span>;
}

export default function CoursePlayer({ course, mode = "student", enrolled = true, tree, threshold = 90, initialResourceId, onSelect, videoSource, pdfSrc, pdfDownload, onSaved, onQuizDone, onPdfComplete, onAuthError, backHref, backLabel, banner, unlockHref }) {
  const items = useMemo(() => flattenLessons(course), [course]);
  const [currentId, setCurrentId] = useState(null);
  const [open, setOpen] = useState({});
  useEffect(() => {
    if (!items.length || (currentId && items.some((x) => x.id === currentId))) return;
    const st = (id) => tree?.resources?.[id]?.status;
    const pick = items.find((x) => x.id === initialResourceId) || items.find((x) => !x.locked && st(x.id) === "IN_PROGRESS") || items.find((x) => !x.locked && st(x.id) !== "COMPLETED") || items.find((x) => !x.locked) || items[0];
    setCurrentId(pick.id);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const idx = items.findIndex((x) => x.id === currentId);
  const current = items[idx];
  const prev = idx > 0 ? items[idx - 1] : null;
  const next = idx >= 0 && idx < items.length - 1 ? items[idx + 1] : null;
  const go = (it) => { if (!it) return; setCurrentId(it.id); onSelect?.(it.id); if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" }); };
  const rp = (id) => tree?.resources?.[id];
  const subjects = course.subjects?.length ? course.subjects : [{ id: "all", name: course.subject, chapters: course.chapters }];
  const courseStat = tree?.course;

  const resourceRow = (r, locked) => {
    const I = ICON[r.type]; const p = rp(r.id); const st = p?.status || "NOT_STARTED";
    return (
      <button key={r.id} onClick={() => go(items.find((x) => x.id === r.id))} data-testid={`lesson-${r.id}`}
        className={cx("w-full flex items-center gap-2 px-2 py-2 rounded-md text-left text-sm transition-colors", currentId === r.id ? "bg-brand-light text-brand-ink" : "hover:bg-gray-50", locked && "opacity-60")}>
        {locked ? <Lock className="w-4 h-4 text-gray-400 shrink-0" /> : st === "COMPLETED" ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" data-testid="lesson-status-completed" /> : st === "IN_PROGRESS" ? <CircleDashed className="w-4 h-4 text-amber-600 shrink-0" data-testid="lesson-status-in-progress" /> : <I className="w-4 h-4 text-gray-500 shrink-0" />}
        <span className="truncate flex-1">{r.title}</span>
        {!locked && st === "IN_PROGRESS" && <span className="text-[10px] text-amber-700 tabular-nums">{p.pct}%</span>}
      </button>
    );
  };
  const topicTree = (t, depth = 0) => (
    <div key={t.id} style={{ paddingLeft: depth * 10 }}>
      <p className="text-xs font-semibold text-gray-500 px-2 pt-2 pb-1 flex items-center gap-1">{t.locked && <Lock className="w-3 h-3" />}{t.title}{t.isFreePreview && !enrolled && <span className="ml-1 text-[10px] px-1.5 rounded bg-emerald-100 text-emerald-700">Free</span>}</p>
      {t.resources.map((r) => resourceRow(r, t.locked))}
      {(t.subtopics || []).map((s) => topicTree(s, depth + 1))}
    </div>
  );

  const navBtn = "inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-[background-color,opacity] duration-150 max-w-[48%] disabled:opacity-35 disabled:cursor-not-allowed";
  return (
    <div className="-mx-4 lg:-mx-8 -my-6 lg:-my-8 flex flex-col lg:flex-row min-h-[calc(100vh-64px)]">
      <div className="flex-1 min-w-0 bg-[#0A0A0A] text-white p-4 lg:p-6">
        {backHref && <Link href={backHref} className="text-xs text-gray-400 hover:text-white" data-testid="player-back">← {backLabel}</Link>}
        <h1 className="text-lg font-bold mt-1" data-testid="player-course-title">{course.title}</h1>
        {banner}
        {mode === "student" && !enrolled && <div className="mt-3 rounded-lg bg-white/10 px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2" data-testid="player-locked-banner"><span>You&apos;re viewing free previews. Buy the course to unlock every lesson.</span>{unlockHref && <Link href={unlockHref} className="px-3 py-1.5 rounded-md bg-brand text-white text-xs font-medium">Unlock course</Link>}</div>}
        {!items.length && <p className="mt-6 text-sm text-gray-400" data-testid="player-empty">No lessons have been added yet.</p>}
        {current && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-2 justify-between">
              <p className="text-xs text-gray-400" data-testid="player-breadcrumb">{current.subject} · {current.chapter} · {current.path}</p>
              {mode === "student" && !current.locked && <StatusPill status={rp(current.id)?.status} pct={rp(current.id)?.pct} testid="player-lesson-status" />}
            </div>
            <h2 className="text-xl font-bold mb-4 mt-1" data-testid="player-lesson-title">{current.title}</h2>
            {current.locked ? (
              <div className="aspect-video rounded-lg bg-white/5 flex flex-col items-center justify-center text-gray-300 gap-3" data-testid="player-lesson-locked"><Lock className="w-7 h-7" /><p className="text-sm">This lesson unlocks when you buy the course.</p>{unlockHref && <Link href={unlockHref} className="px-4 py-2 rounded-md bg-brand text-white text-sm font-medium">Unlock course</Link>}</div>
            ) : current.type === "VIDEO" ? (
              <VideoPlayer key={current.id} res={current} source={() => videoSource(current)} initial={rp(current.id)} track={mode === "student"} threshold={threshold} onSaved={onSaved} onAuthError={onAuthError} />
            ) : current.type === "PDF" ? (
              <div>
                <PdfViewer key={current.id} src={pdfSrc(current)} downloadHref={current.downloadable ? pdfDownload(current) : null} title={current.title} />
                {mode === "student" && (rp(current.id)?.completed ? <p className="text-sm text-emerald-400 mt-3 flex items-center gap-1.5" data-testid="pdf-completed"><CheckCircle2 className="w-4 h-4" />Completed</p>
                  : <Button size="sm" variant="brand" className="mt-3" onClick={() => onPdfComplete?.(current)} data-testid="pdf-mark-complete">Mark as complete</Button>)}
                {!current.downloadable && <p className="text-xs text-gray-500 mt-2" data-testid="pdf-view-only">View only: downloading is turned off for this document.</p>}
              </div>
            ) : <Quiz key={current.id} res={current} preview={mode !== "student"} onDone={(rid) => onQuizDone?.(rid)} />}
            <div className="flex justify-between gap-3 mt-6" data-testid="lesson-nav">
              <button className={cx(navBtn, "bg-white/10 border border-white/30 text-white hover:bg-white/20")} disabled={!prev} onClick={() => go(prev)} data-testid="lesson-prev">
                <ChevronLeft className="w-4 h-4 shrink-0" /><span className="truncate">{prev ? `Previous: ${prev.title}` : "Previous"}</span>
              </button>
              <button className={cx(navBtn, "bg-brand text-white hover:bg-brand-hover")} disabled={!next} onClick={() => go(next)} data-testid="lesson-next">
                <span className="truncate">{next ? `Next: ${next.title}` : "Next"}</span>{next?.locked ? <Lock className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
              </button>
            </div>
          </div>
        )}
      </div>
      <aside className="w-full lg:w-80 bg-white border-l border-gray-200 p-4 lg:overflow-y-auto lg:max-h-[calc(100vh-64px)]" data-testid="player-curriculum">
        {mode === "student" ? <>
          <div className="flex items-center justify-between"><p className="text-sm font-semibold">Course progress</p><StatusPill status={courseStat?.status} testid="player-course-status" /></div>
          <Progress value={courseStat?.pct || 0} className="mt-2" />
          <p className="text-xs text-grey mt-1" data-testid="player-progress-text">{courseStat?.pct || 0}% · {courseStat?.done || 0}/{courseStat?.total || items.length} completed</p>
        </> : <p className="text-sm font-semibold">Curriculum ({items.length} lessons)</p>}
        {subjects.map((s) => {
          const ss = tree?.subjects?.[s.id];
          const collapsed = open[s.id] === false;
          return (
            <div key={s.id} className="mt-4" data-testid="player-subject">
              {subjects.length > 1 && <button onClick={() => setOpen({ ...open, [s.id]: collapsed })} className="w-full flex items-center justify-between gap-2 py-1.5 border-b border-gray-100 text-left" data-testid="player-subject-toggle">
                <span className="text-sm font-bold text-brand-ink">{s.name}</span>
                <span className="flex items-center gap-1.5">{mode === "student" && <StatusPill status={ss?.status} pct={ss?.pct} testid="player-subject-status" />}<ChevronDown className={cx("w-4 h-4 transition-transform", collapsed && "-rotate-90")} /></span>
              </button>}
              {!collapsed && s.chapters.map((ch, i) => {
                const cs = tree?.chapters?.[ch.id];
                return (
                  <div key={ch.id} className="mt-3" data-testid="player-chapter">
                    <div className="flex items-start justify-between gap-2"><p className="text-sm font-semibold">Ch {i + 1}. {ch.title}</p>{mode === "student" && <StatusPill status={cs?.status} pct={cs?.pct} testid="player-chapter-status" />}</div>
                    {ch.topics.map((t) => topicTree(t))}
                  </div>
                );
              })}
            </div>
          );
        })}
      </aside>
    </div>
  );
}
