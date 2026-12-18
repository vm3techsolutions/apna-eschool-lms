"use client";
import Link from "next/link";
import { Users, UserCheck, Activity, Hourglass, Target, Library, ClipboardList, Bell } from "lucide-react";
import { PageHeader, StatCard, Card, Loading, ErrorBox, Progress } from "@/components/ui";
import { useGetQuery } from "@/store";
import { ago } from "@/lib/format";

export default function TeacherHome() {
  const { data, isLoading, error } = useGetQuery("/teacher/dashboard");
  const classes = useGetQuery("/teacher/classes");
  return (
    <>
      <PageHeader title="Teacher dashboard" subtitle="Your assigned classes, students and their learning progress." />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8" data-testid="teacher-kpis">
            <StatCard label="My students" value={data.kpis.myStudents} icon={Users} testid="kpi-my-students" />
            <StatCard label="Enrolled students" value={data.kpis.enrolledStudents} icon={UserCheck} testid="kpi-enrolled" />
            <StatCard label="Active learners" value={data.kpis.activeLearners} icon={Activity} hint="last 7 days" testid="kpi-active" />
            <StatCard label="Not started" value={data.kpis.notStarted} icon={Hourglass} testid="kpi-not-started" />
            <StatCard label="Course completion" value={`${data.kpis.completion}%`} icon={Target} testid="kpi-completion" />
          </div>
          <div className="grid lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <h3 className="font-semibold mb-3">My classes</h3>
              <div className="grid sm:grid-cols-2 gap-3" data-testid="teacher-classes">
                {(classes.data || []).map((c) => (
                  <Link key={c.sectionId} href={`/teacher/students?sectionId=${c.sectionId}`} className="border border-gray-200 rounded-lg p-4 hover:border-brand-border transition-colors">
                    <p className="font-semibold">{c.className} – {c.section} {c.isClassTeacher && <span className="text-xs text-brand-ink">(class teacher)</span>}</p>
                    <p className="text-sm text-grey">{c.subjects.join(", ")} · {c.students} students</p>
                  </Link>
                ))}
                {classes.data?.length === 0 && <p className="text-sm text-grey">No classes assigned yet. Your Principal assigns classes.</p>}
              </div>
            </Card>
            <Card>
              <h3 className="font-semibold mb-3">Recent activity</h3>
              {data.recent.length === 0 ? <p className="text-sm text-grey">No recent learning activity</p> : data.recent.map((r, i) => (
                <div key={i} className="py-2 border-b border-gray-100 last:border-0"><p className="text-sm font-medium">{r.name}</p><p className="text-xs text-grey truncate">{r.lastTitle} · {ago(r.lastActivity)}</p><Progress value={r.pct} className="mt-1.5" /></div>
              ))}
            </Card>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6" data-testid="teacher-quick-actions">
            {[["/teacher/students", "My students", Users], ["/teacher/courses", "Course catalog", Library], ["/teacher/enrolments", "Course enrolments", ClipboardList], ["/notifications", "Notifications", Bell]].map(([h, l, I]) => (
              <Link key={h} href={h} className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-4 py-3 text-sm font-medium hover:border-brand-border"><I className="w-4 h-4 text-brand" />{l}</Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}
