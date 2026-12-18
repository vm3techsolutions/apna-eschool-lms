"use client";
import Link from "next/link";
import { useSelector } from "react-redux";
import { PlayCircle, Clock, ListChecks, CheckCircle2, Bell, BookOpen } from "lucide-react";
import { Card, PageHeader, Progress, Loading, ErrorBox, Empty, StatCard, Badge } from "@/components/ui";
import { useGetQuery } from "@/store";
import { ago, dt } from "@/lib/format";

export default function StudentHome() {
  const user = useSelector((s) => s.auth.user);
  const { data, isLoading, error } = useGetQuery("/student/home");
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return (
    <>
      <PageHeader title={`${greet}, ${user.name.split(" ")[0]} 👋`} subtitle={data ? [data.profile.className, data.profile.board, data.profile.school || "Independent learner"].filter(Boolean).join(" · ") : ""} />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {data.continue ? (
              <div className="rounded-xl p-6 text-white bg-[#111827] flex flex-col sm:flex-row sm:items-center justify-between gap-4" data-testid="continue-learning-card">
                <div><p className="text-xs uppercase tracking-[0.15em] text-gray-400">Continue learning</p><p className="font-heading text-xl font-bold mt-1">{data.continue.title}</p><p className="text-sm text-gray-400">{data.continue.courseTitle}</p></div>
                <Link href={`/student/learn/${data.continue.courseId}?r=${data.continue.resourceId}`} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-hover font-medium" data-testid="continue-learning-button"><PlayCircle className="w-4 h-4" />Resume</Link>
              </div>
            ) : (
              <Card><p className="font-semibold">Start your first lesson</p><p className="text-sm text-grey mt-1">Pick a course from the catalogue — every course has free previews.</p><Link href="/courses" className="inline-block mt-3 text-sm font-medium text-[#D95E00]">Browse courses →</Link></Card>
            )}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard label="Overall" value={`${data.overall}%`} icon={CheckCircle2} testid="kpi-overall" />
              <StatCard label="Lessons this week" value={data.week.lessonsCompleted} icon={BookOpen} testid="kpi-week-lessons" />
              <StatCard label="Minutes this week" value={data.week.minutes} icon={Clock} testid="kpi-week-minutes" />
              <StatCard label="Tests this week" value={data.week.testsAttempted} icon={ListChecks} testid="kpi-week-tests" />
            </div>
            <div>
              <div className="flex justify-between items-center mb-3"><h2 className="font-bold text-lg">My courses</h2><Link href="/student/access" className="text-sm text-[#D95E00]">View all</Link></div>
              {data.courses.length === 0 ? <Empty title="No courses yet" text="Enrol in a course to start learning." action={<Link href="/courses" className="text-sm font-medium text-[#D95E00]">Browse courses</Link>} /> : (
                <div className="grid sm:grid-cols-2 gap-4" data-testid="my-courses">
                  {data.courses.map((c) => (
                    <Link key={c.id} href={`/student/learn/${c.id}`} className="bg-white border border-gray-200 rounded-xl p-4 flex gap-3 hover:border-brand-border transition-colors" data-testid="my-course-card">
                      {c.thumbnail && <img src={c.thumbnail} alt="" className="w-20 h-16 rounded-md object-cover" />}
                      <div className="flex-1 min-w-0"><p className="font-semibold text-sm leading-snug line-clamp-2">{c.title}</p><Progress value={c.pct} className="mt-2" /><p className="text-xs text-grey mt-1">{c.pct || 0}% · {c.done || 0}/{c.total || 0} lessons{c.expiresAt && ` · till ${dt(c.expiresAt)}`}</p></div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="space-y-6">
            <Card>
              <h3 className="font-semibold mb-3">Subject progress</h3>
              {data.subjects.length === 0 ? <p className="text-sm text-grey">No data yet</p> : data.subjects.map((s) => (
                <div key={s.name} className="mb-3" data-testid="subject-progress"><div className="flex justify-between text-sm"><span>{s.name}</span><span className="text-grey">{s.pct}%</span></div><Progress value={s.pct} className="mt-1" /></div>
              ))}
            </Card>
            <Card>
              <h3 className="font-semibold mb-3">Recently accessed</h3>
              {data.recent.length === 0 ? <p className="text-sm text-grey">Nothing yet</p> : data.recent.map((r, i) => (
                <Link key={i} href={`/student/learn/${r.courseId}?r=${r.resourceId}`} className="flex justify-between text-sm py-1.5 hover:text-brand"><span className="truncate">{r.title}</span><span className="text-xs text-grey whitespace-nowrap ml-2">{ago(r.at)}</span></Link>
              ))}
            </Card>
            <Card>
              <h3 className="font-semibold mb-3 flex items-center gap-2"><Bell className="w-4 h-4" />Announcements & alerts</h3>
              {data.notifications.length === 0 ? <p className="text-sm text-grey">No notifications</p> : data.notifications.map((n) => (
                <div key={n.id} className="py-2 border-b border-gray-100 last:border-0"><p className="text-sm font-medium">{n.title} {!n.read && <Badge tone="brand">new</Badge>}</p><p className="text-xs text-grey">{n.body}</p></div>
              ))}
            </Card>
            <Card><h3 className="font-semibold">Upcoming tests & assignments</h3><p className="text-sm text-grey mt-1">Nothing scheduled.</p></Card>
          </div>
        </div>
      )}
    </>
  );
}
