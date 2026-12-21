"use client";
// Student course player: server-computed progress (video → topic → chapter → subject → course), resume, PDFs, quizzes.
import { use, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loading, ErrorBox, useToast } from "@/components/ui";
import { useGetQuery } from "@/store";
import { api } from "@/lib/api";
import CoursePlayer from "@/components/course/CoursePlayer";

export default function Learn({ params }) {
  const { id } = use(params);
  const sp = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { data, isLoading, error } = useGetQuery(`/student/courses/${id}/learn`);
  const prog = useGetQuery(`/student/courses/${id}/progress`, { skip: !data, refetchOnMountOrArgChange: true });
  const tree = prog.data || data?.tree;
  const refresh = prog.refetch;

  const onSaved = useCallback((r) => { if (r.newlyCompleted) toast.success("Lesson completed"); if (data) refresh(); }, [data, refresh, toast]);
  const onAuthError = useCallback(() => { toast.error("Your session has expired. Your progress is kept on this device; sign in again to sync it."); }, [toast]);
  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  const markPdf = async (res) => {
    try { await api.post("/student/progress", { resourceId: res.id, positionSec: 0, markComplete: true, clientTs: Date.now() }); toast.success("Marked as complete"); refresh(); } catch (e) { toast.error(e); }
  };
  return (
    <CoursePlayer
      course={data.course} mode="student" enrolled={data.enrolled} tree={tree} threshold={data.completionThreshold}
      initialResourceId={sp.get("r")} onSelect={(rid) => router.replace(`/student/learn/${id}?r=${rid}`, { scroll: false })}
      videoSource={(res) => api.get(`/student/resources/${res.id}/video`)}
      pdfSrc={(res) => `/api/student/resources/${res.id}/file`} pdfDownload={(res) => `/api/student/resources/${res.id}/file?download=1`}
      onSaved={onSaved} onAuthError={onAuthError} onPdfComplete={markPdf} onQuizDone={() => refresh()}
      backHref="/student/access" backLabel="My courses" unlockHref={`/courses/${data.course.slug}`}
    />
  );
}
