"use client";
import Link from "next/link";
import { Users, GraduationCap, Layers, Grid3x3, BookOpen, UserCheck, Target, UserPlus } from "lucide-react";
import { PageHeader, StatCard, Card, Loading, ErrorBox } from "@/components/ui";
import { useGetQuery } from "@/store";
import { ago } from "@/lib/format";

export default function PrincipalHome() {
  const { data, isLoading, error } = useGetQuery("/principal/dashboard");
  return (
    <>
      <PageHeader title="School dashboard" subtitle="Overview of your school's teachers, students and learning." actions={<Link href="/principal/students" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--school)] text-white text-sm font-medium" data-testid="dash-add-students"><UserPlus className="w-4 h-4" />Add students</Link>} />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8" data-testid="principal-kpis">
            <StatCard label="Total students" value={data.stats.students} icon={Users} testid="kpi-students" />
            <StatCard label="Active teachers" value={data.stats.teachers} icon={GraduationCap} testid="kpi-teachers" />
            <StatCard label="Classes · sections" value={`${data.stats.classes} · ${data.stats.sections}`} icon={Layers} testid="kpi-classes" />
            <StatCard label="Available courses" value={data.stats.availableCourses} icon={BookOpen} testid="kpi-courses" />
            <StatCard label="Enrolled students" value={data.stats.enrolledStudents} icon={Grid3x3} testid="kpi-enrolled" />
            <StatCard label="Pending requests" value={data.stats.pendingRequests} icon={UserCheck} testid="kpi-pending" />
            <StatCard label="Course completion" value={`${data.stats.completion}%`} icon={Target} testid="kpi-completion" />
          </div>
          <Card>
            <h3 className="font-semibold mb-3">Recent activity</h3>
            {data.activity.length === 0 ? <p className="text-sm text-grey">No activity yet</p> : data.activity.map((a, i) => (
              <div key={i} className="flex justify-between py-2 border-b border-gray-100 last:border-0 text-sm" data-testid="activity-item"><span>{a.text}</span><span className="text-xs text-grey">{ago(a.at)}</span></div>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
