"use client";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { useSelector } from "react-redux";
import { PlayCircle, FileText, ListChecks, Lock, Eye, ChevronDown } from "lucide-react";
import { PublicHeader, Footer } from "@/components/PublicChrome";
import CheckoutModal from "@/components/CheckoutModal";
import { Button, Loading, ErrorBox, Modal, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { inr } from "@/lib/format";

const ICON = { VIDEO: PlayCircle, PDF: FileText, QUIZ: ListChecks, PRACTICE: ListChecks };

function TopicRow({ t, onPreview, depth = 0 }) {
  return (
    <>
      <div className="flex items-center justify-between py-2.5 text-sm" style={{ paddingLeft: depth * 16 }}>
        <span className="flex items-center gap-2">{t.locked ? <Lock className="w-3.5 h-3.5 text-gray-400" /> : <Eye className="w-3.5 h-3.5 text-emerald-600" />}{t.title}</span>
        {t.isFreePreview && <button className="text-xs font-medium text-[#D95E00]" onClick={() => onPreview(t)} data-testid="free-preview-button">Free preview</button>}
      </div>
      {t.subtopics?.map((s) => <TopicRow key={s.id} t={s} onPreview={onPreview} depth={depth + 1} />)}
    </>
  );
}

function PreviewVideo({ res }) {
  const { data, isLoading, error } = useGetQuery(`/public/resources/${res.id}/preview-video`);
  if (isLoading) return <Loading />;
  if (error) return <p className="text-sm text-grey" data-testid="preview-video-error">This preview is unavailable right now.</p>;
  return data.url ? <video src={data.url} controls controlsList="nodownload" className="w-full rounded-lg bg-black aspect-video" data-testid="preview-video" /> : <iframe src={data.embedUrl} className="w-full aspect-video rounded-lg" allowFullScreen title="preview" />;
}

export default function CourseDetail({ params }) {
  const { slug } = use(params);
  const { data: c, isLoading, error } = useGetQuery(`/public/courses/${slug}`);
  const user = useSelector((s) => s.auth.user);
  const access = useGetQuery("/student/access", { skip: user?.role !== "STUDENT" });
  const [mutate, { isLoading: enrolling }] = useMutateMutation();
  const [checkout, setCheckout] = useState(false);
  const [preview, setPreview] = useState(null);
  const [openCh, setOpenCh] = useState(0);
  const router = useRouter();
  const toast = useToast();

  if (isLoading) return <><PublicHeader /><Loading /></>;
  if (error || !c) return <><PublicHeader /><div className="max-w-3xl mx-auto p-10"><ErrorBox error={error} /></div></>;
  const price = c.isFree ? 0 : c.offerPrice || c.listPrice;
  const owned = access.data?.enrolled?.some((e) => e.id === c.id && e.status === "active");
  const lessons = c.chapters.reduce((a, ch) => a + ch.topics.reduce((b, t) => b + t.resources.length + (t.subtopics || []).reduce((x, s) => x + s.resources.length, 0), 0), 0);

  const act = async () => {
    if (!user) return router.push(`/login?next=/courses/${slug}`);
    if (user.role !== "STUDENT") return toast.error("Only student accounts can enrol in courses.");
    if (owned) return router.push(`/student/learn/${c.id}`);
    if (c.isFree) {
      const r = await mutate({ url: "/student/enroll-free", method: "POST", body: { courseId: c.id } });
      if (r.error) return toast.error(r.error);
      toast.success("Enrolled!"); return router.push(`/student/learn/${c.id}`);
    }
    setCheckout(true);
  };
  const pv = preview?.resources.find((r) => r.type === "VIDEO");

  return (
    <>
      <PublicHeader />
      <section className="bg-[#111827] text-white">
        <div className="max-w-7xl mx-auto px-5 lg:px-8 py-12 grid lg:grid-cols-3 gap-10">
          <div className="lg:col-span-2">
            <p className="text-sm text-gray-400">{c.board} · Class {c.classes.join(", ")} · {c.subject}</p>
            <h1 className="text-3xl lg:text-4xl font-extrabold mt-2" data-testid="course-title">{c.title}</h1>
            <p className="text-gray-300 mt-4 max-w-2xl">{c.description}</p>
            <p className="text-sm text-gray-400 mt-4">{c.chapters.length} chapters · {lessons} lessons {c.educatorName && `· by ${c.educatorName}`}</p>
          </div>
          <div className="bg-white text-black rounded-xl p-5 self-start shadow-xl" data-testid="course-buy-card">
            {c.thumbnail && <img src={c.thumbnail} alt="" className="rounded-lg aspect-video object-cover w-full" />}
            <div className="flex items-baseline gap-2 mt-4">
              <span className="font-heading text-3xl font-extrabold" data-testid="course-price">{price === 0 ? "Free" : inr(price)}</span>
              {price > 0 && c.listPrice > price && <span className="text-grey line-through">{inr(c.listPrice)}</span>}
            </div>
            <p className="text-xs text-grey mt-1">{price > 0 && `GST ${c.gstMode === "EXTRA" ? "extra" : "included"} · `}{c.validityDays ? `${c.validityDays} days access` : "Lifetime access"}</p>
            <Button variant="brand" size="lg" className="w-full mt-4" onClick={act} loading={enrolling} data-testid="course-buy-button">
              {owned ? "Go to course" : c.isFree ? "Enrol for free" : "Buy now"}
            </Button>
          </div>
        </div>
      </section>
      <div className="max-w-7xl mx-auto px-5 lg:px-8 py-10 grid lg:grid-cols-3 gap-10">
        <div className="lg:col-span-2">
          <h2 className="text-xl font-bold mb-4">Curriculum</h2>
          <div className="border border-gray-200 rounded-xl divide-y divide-gray-100" data-testid="course-curriculum">
            {c.chapters.map((ch, i) => (
              <div key={ch.id}>
                {c.subjects?.length > 1 && (i === 0 || c.chapters[i - 1].subjectId !== ch.subjectId) && <p className="px-5 pt-4 pb-1 text-xs font-bold uppercase tracking-wide text-brand-ink" data-testid="course-subject-heading">{c.subjects.find((s) => s.id === ch.subjectId)?.name}</p>}
                <button className="w-full flex items-center justify-between px-5 py-4 text-left" onClick={() => setOpenCh(openCh === i ? -1 : i)} data-testid={`chapter-toggle-${i}`}>
                  <span><span className="text-xs text-grey">Chapter {i + 1}</span><span className="block font-semibold">{ch.title}</span></span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${openCh === i ? "rotate-180" : ""}`} />
                </button>
                {openCh === i && <div className="px-5 pb-4">{ch.objectives && <p className="text-sm text-grey mb-2">{ch.objectives}</p>}{ch.topics.map((t) => <TopicRow key={t.id} t={t} onPreview={setPreview} />)}</div>}
              </div>
            ))}
          </div>
        </div>
        {c.educatorName && <div><h2 className="text-xl font-bold mb-4">Educator</h2><div className="border border-gray-200 rounded-xl p-5"><p className="font-semibold">{c.educatorName}</p><p className="text-sm text-grey mt-1">{c.educatorBio || "Subject expert at Apna E-School"}</p></div></div>}
      </div>
      <Modal open={!!preview} onClose={() => setPreview(null)} title={`Free preview · ${preview?.title || ""}`} wide testid="preview-modal">
        {pv ? <PreviewVideo res={pv} /> : <p className="text-sm text-grey">This preview has notes only.</p>}
      </Modal>
      {checkout && <CheckoutModal course={c} open={checkout} onClose={() => setCheckout(false)} />}
      <Footer />
    </>
  );
}
