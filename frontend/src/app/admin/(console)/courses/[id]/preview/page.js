"use client";
// Admin preview of the complete student experience (live version or pending draft). Nothing is tracked.
import { use } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye } from "lucide-react";
import { Loading, ErrorBox, Badge } from "@/components/ui";
import { useGetQuery } from "@/store";
import { api } from "@/lib/api";
import { inr } from "@/lib/format";
import CoursePlayer from "@/components/course/CoursePlayer";

export default function CoursePreview({ params }) {
  const { id } = use(params);
  const source = useSearchParams().get("source") === "draft" ? "draft" : "live";
  const { data, isLoading, error } = useGetQuery({ url: `/admin/courses/${id}/preview`, params: { source } });
  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const c = data.course;
  const video = async (r) => {
    if (r.source === "EMBED") return { kind: "embed", embedUrl: r.embedUrl };
    if (r.assetId) return { kind: "file", ...(await api.get(`/media/${r.assetId}/url`)) };
    if (r.url) return { kind: "file", url: r.url };
    throw new Error("No video file");
  };
  const pdf = (r, dl) => (r.assetId ? `/api/media/${r.assetId}/file${dl ? "?download=1" : ""}` : `/api/media/external-pdf?url=${encodeURIComponent(r.url || "")}${dl ? "&download=1" : ""}`);
  const banner = (<>
    <div className="mt-3 rounded-lg px-3 py-2.5 bg-amber-100 text-amber-900 text-sm flex flex-wrap items-center gap-2" data-testid="preview-mode-banner">
      <Eye className="w-4 h-4" /><span><b>Student preview</b> of the {source === "draft" ? "pending updates (not visible to students yet)" : "published version"}. Progress is not recorded.</span>
      <Link href={`/admin/courses/${id}`} className="ml-auto font-semibold underline" data-testid="preview-back-to-builder">Back to builder</Link>
    </div>
    <div className="mt-4 rounded-xl bg-white text-black overflow-hidden grid md:grid-cols-[280px_1fr]" data-testid="preview-overview">
      {c.thumbnail ? <img src={c.thumbnail} alt="Course thumbnail" className="w-full h-full object-cover aspect-video md:aspect-auto" data-testid="preview-thumbnail" /> : <div className="aspect-video bg-gray-100 flex items-center justify-center text-sm text-grey">No thumbnail</div>}
      <div className="p-5">
        <div className="flex flex-wrap gap-1.5 text-xs"><Badge tone="brand">{c.board}</Badge>{c.medium && <Badge>{c.medium} medium</Badge>}<Badge>Class {c.classes.join(", ")}</Badge><Badge tone="info">{c.visibility}</Badge></div>
        <p className="text-sm text-gray-700 mt-3 whitespace-pre-line" data-testid="preview-description">{c.description}</p>
        <p className="text-sm mt-3"><b data-testid="preview-price">{c.isFree ? "Free" : inr(c.offerPrice)}</b>{!c.isFree && c.listPrice > c.offerPrice && <span className="text-grey line-through ml-2">{inr(c.listPrice)}</span>}{c.validityDays ? <span className="text-grey"> · {c.validityDays} days access</span> : null}</p>
        <p className="text-xs text-grey mt-2" data-testid="preview-subjects">Subjects: {c.subjects.map((s) => s.name).join(", ")}{c.educatorName ? ` · by ${c.educatorName}` : ""}</p>
      </div>
    </div>
  </>);
  return (
    <>
      <CoursePlayer course={c} mode="preview" threshold={c.completionThreshold} videoSource={video} pdfSrc={(r) => pdf(r, false)} pdfDownload={(r) => pdf(r, true)} banner={banner} />
    </>
  );
}
