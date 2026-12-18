"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { PublicHeader, Footer } from "@/components/PublicChrome";
import CourseCard from "@/components/CourseCard";
import { Input, Select, Loading, Empty, ErrorBox } from "@/components/ui";
import { useGetQuery } from "@/store";

export default function Courses() {
  const [f, setF] = useState({ q: "", board: "", subject: "", cls: "" });
  const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v));
  const { data = [], isLoading, error } = useGetQuery({ url: "/public/courses", params });
  const { data: filters } = useGetQuery("/public/filters");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <PublicHeader />
      <div className="max-w-7xl mx-auto px-5 lg:px-8 py-10">
        <h1 className="text-3xl font-bold">Courses</h1>
        <p className="text-grey mt-1">Browse by board, class and subject. Every course has free preview lessons.</p>
        <div className="mt-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-3" data-testid="course-filters">
          <div className="relative"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-3" /><Input className="pl-9" placeholder="Search courses" value={f.q} onChange={set("q")} data-testid="course-search" /></div>
          <Select placeholder="All boards" options={filters?.boards || []} value={f.board} onChange={set("board")} data-testid="filter-board" />
          <Select placeholder="All subjects" options={filters?.subjects || []} value={f.subject} onChange={set("subject")} data-testid="filter-subject" />
          <Select placeholder="All classes" options={[...Array(12)].map((_, i) => ({ value: String(i + 1), label: `Class ${i + 1}` }))} value={f.cls} onChange={set("cls")} data-testid="filter-class" />
        </div>
        <div className="mt-8">
          <ErrorBox error={error} />
          {isLoading ? <Loading /> : data.length === 0 ? <Empty title="No courses match" text="Try a different filter." /> : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6" data-testid="course-grid">{data.map((c) => <CourseCard key={c.id} course={c} />)}</div>
          )}
        </div>
      </div>
      <Footer />
    </>
  );
}
