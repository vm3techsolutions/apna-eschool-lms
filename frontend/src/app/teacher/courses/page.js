"use client";
import { useState } from "react";
import { PlayCircle, Lock } from "lucide-react";
import { PageHeader, Loading, ErrorBox, Empty, Modal, Badge } from "@/components/ui";
import { useGetQuery } from "@/store";

function CourseView({ id, onClose }) {
  const { data, isLoading } = useGetQuery(`/teacher/courses/${id}`);
  const [video, setVideo] = useState(null);
  return (
    <Modal open onClose={onClose} title={data?.title || "Course"} wide testid="teacher-course-modal">
      {isLoading ? <Loading /> : data && (
        <div>
          <p className="text-sm text-grey">{data.description}</p>
          {video && <video src={video} controls className="w-full aspect-video rounded-lg bg-black mt-4" data-testid="teacher-demo-video" />}
          <div className="mt-4 space-y-3">
            {data.chapters.map((ch, i) => (
              <div key={ch.id} className="border border-gray-200 rounded-lg p-3">
                <p className="font-semibold text-sm">Chapter {i + 1}: {ch.title}</p>
                {ch.topics.map((t) => (
                  <div key={t.id} className="flex items-center justify-between text-sm py-1.5 pl-3">
                    <span className="flex items-center gap-2">{t.locked ? <Lock className="w-3.5 h-3.5 text-gray-400" /> : <PlayCircle className="w-3.5 h-3.5 text-emerald-600" />}{t.title}</span>
                    {!t.locked && t.resources.find((r) => r.url && r.type === "VIDEO") && <button className="text-xs text-[#D95E00]" onClick={() => setVideo(t.resources.find((r) => r.type === "VIDEO").url)} data-testid="teacher-watch-demo">Watch free demo</button>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function TeacherCourses() {
  const { data = [], isLoading, error } = useGetQuery("/teacher/courses");
  const [open, setOpen] = useState(null);
  return (
    <>
      <PageHeader title="Course catalog" subtitle="Courses relevant to your assigned classes. Watch free demo lectures." />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data.length === 0 ? <Empty title="No relevant courses" /> : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5" data-testid="teacher-course-grid">
          {data.map((c) => (
            <button key={c.id} onClick={() => setOpen(c.id)} className="text-left bg-white border border-gray-200 rounded-xl overflow-hidden hover:border-brand-border transition-colors" data-testid="teacher-course-card">
              {c.thumbnail && <img src={c.thumbnail} alt="" className="aspect-video w-full object-cover" />}
              <div className="p-4"><div className="flex gap-1.5 mb-2"><Badge tone="brand">{c.board}</Badge><Badge>Class {c.classes.join(", ")}</Badge></div><p className="font-semibold">{c.title}</p><p className="text-xs text-grey mt-1">{c.subject}{c.educatorName && ` · ${c.educatorName}`}</p></div>
            </button>
          ))}
        </div>
      )}
      {open && <CourseView id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
