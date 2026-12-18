"use client";
import { PageHeader, Table, Loading, ErrorBox, Card, Progress, Badge } from "@/components/ui";
import { useGetQuery } from "@/store";
import { dtt } from "@/lib/format";

export default function StudentProgress() {
  const home = useGetQuery("/student/home");
  const { data = [], isLoading, error } = useGetQuery("/student/quiz-history");
  return (
    <>
      <PageHeader title="Progress & quizzes" subtitle="Course completion, subject progress and your assessment history." />
      <ErrorBox error={error || home.error} />
      {home.data && (
        <div className="grid md:grid-cols-2 gap-6 mb-8">
          <Card><h3 className="font-semibold mb-3">Courses</h3>{home.data.courses.map((c) => <div key={c.id} className="mb-3"><div className="flex justify-between text-sm"><span className="truncate">{c.title}</span><span className="text-grey">{c.pct || 0}%</span></div><Progress value={c.pct} className="mt-1" /></div>)}</Card>
          <Card><h3 className="font-semibold mb-3">Subjects</h3>{home.data.subjects.map((s) => <div key={s.name} className="mb-3"><div className="flex justify-between text-sm"><span>{s.name}</span><span className="text-grey">{s.pct}%</span></div><Progress value={s.pct} className="mt-1" /></div>)}</Card>
        </div>
      )}
      <h2 className="font-bold text-lg mb-3">Quiz & practice history</h2>
      {isLoading ? <Loading /> : (
        <Table testid="quiz-history" rows={data} empty="No attempts yet" columns={[
          { key: "title", label: "Assessment" },
          { key: "kind", label: "Type", render: (r) => <Badge tone={r.kind === "CHAPTER_QUIZ" ? "brand" : "info"}>{r.kind === "CHAPTER_QUIZ" ? "Chapter quiz" : "Practice"}</Badge> },
          { key: "score", label: "Score", render: (r) => `${r.score}/${r.total}` },
          { key: "acc", label: "Accuracy", render: (r) => `${r.total ? Math.round((r.score / r.total) * 100) : 0}%` },
          { key: "createdAt", label: "Attempted", render: (r) => dtt(r.createdAt) },
        ]} />
      )}
    </>
  );
}
