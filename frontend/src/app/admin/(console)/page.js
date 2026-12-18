"use client";
import Link from "next/link";
import { School, Users, GraduationCap, IndianRupee, AlertTriangle, BookOpen, Activity } from "lucide-react";
import { PageHeader, StatCard, Card, Loading, ErrorBox, Badge } from "@/components/ui";
import { useGetQuery } from "@/store";
import { inr } from "@/lib/format";

function Bars({ data, valueKey, fmt = (v) => v }) {
  const max = Math.max(1, ...data.map((d) => d[valueKey]));
  return (
    <div className="flex items-end gap-1.5 h-36 mt-4">
      {data.map((d) => (
        <div key={d.date || d.title} className="flex-1 h-full flex flex-col justify-end items-center gap-1 group" title={`${d.date || d.title}: ${fmt(d[valueKey])}`}>
          <div className="w-full flex-1 flex items-end"><div className="w-full rounded-t bg-brand/80 group-hover:bg-brand transition-colors" style={{ height: `${(d[valueKey] / max) * 100}%`, minHeight: 2 }} /></div>
          <span className="text-[9px] text-grey">{(d.date || "").slice(8)}</span>
        </div>
      ))}
    </div>
  );
}

export default function AdminHome() {
  const { data, isLoading, error } = useGetQuery("/admin/dashboard");
  return (
    <>
      <PageHeader title="Platform dashboard" subtitle="Cards and queues shown are limited to your admin roles." />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6" data-testid="admin-kpis">
            {data.cards.schools && <StatCard label="Schools active / pending / suspended" value={`${data.cards.schools.active} / ${data.cards.schools.pending} / ${data.cards.schools.suspended}`} icon={School} testid="kpi-schools" />}
            <StatCard label="School-linked students" value={data.cards.users.schoolStudents} icon={Users} testid="kpi-school-students" />
            <StatCard label="Independent students" value={data.cards.users.indStudents} icon={Users} testid="kpi-independent-students" />
            <StatCard label="Teachers · active enrolments" value={`${data.cards.users.teachers} · ${data.cards.users.enrolments}`} icon={GraduationCap} testid="kpi-teachers" />
            {data.cards.revenue && <>
              <StatCard label="Revenue today" value={inr(data.cards.revenue.today)} icon={IndianRupee} testid="kpi-revenue-today" />
              <StatCard label="Revenue this month" value={inr(data.cards.revenue.month)} icon={IndianRupee} testid="kpi-revenue-month" />
              <StatCard label="Failed payments" value={data.cards.revenue.failedPayments} icon={AlertTriangle} testid="kpi-failed-payments" />
              <StatCard label="Pending refunds" value={data.cards.revenue.pendingRefunds} icon={AlertTriangle} testid="kpi-pending-refunds" />
            </>}
          </div>
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              {data.charts.revenue && <Card data-testid="chart-revenue"><h3 className="font-semibold">Revenue · last 14 days</h3><Bars data={data.charts.revenue} valueKey="revenue" fmt={inr} /></Card>}
              <Card data-testid="chart-registrations"><h3 className="font-semibold">Student registrations · last 14 days</h3><Bars data={data.charts.registrations} valueKey="count" /></Card>
              {data.charts.topCourses && <Card><h3 className="font-semibold mb-3">Top courses by enrolment</h3>{data.charts.topCourses.map((c) => <div key={c.title} className="flex justify-between text-sm py-1.5 border-b border-gray-100 last:border-0"><span>{c.title}</span><span className="font-medium">{c.count}</span></div>)}</Card>}
            </div>
            <div className="space-y-6">
              <Card data-testid="action-queue">
                <h3 className="font-semibold mb-3">Action queue</h3>
                {data.queue.schoolsAwaiting?.map((s) => <Link key={s.id} href={`/admin/schools/${s.id}`} className="flex justify-between py-2 text-sm border-b border-gray-100"><span>{s.displayName}</span><Badge tone="pending">awaiting activation</Badge></Link>)}
                {data.queue.signatureMissing?.map((s) => <Link key={s.id} href={`/admin/schools/${s.id}`} className="flex justify-between py-2 text-sm border-b border-gray-100"><span>{s.displayName}</span><Badge tone="danger">signature missing</Badge></Link>)}
                {data.queue.coursesInReview?.map((c) => <Link key={c.id} href={`/admin/courses/${c.id}`} className="flex justify-between py-2 text-sm border-b border-gray-100"><span>{c.title}</span><Badge tone="info">in review</Badge></Link>)}
                {data.queue.leads?.map((l) => <Link key={l.id} href="/admin/leads" className="flex justify-between py-2 text-sm border-b border-gray-100"><span>{l.schoolName || l.name}</span><Badge tone="brand">new lead</Badge></Link>)}
                {Object.values(data.queue).every((v) => !v?.length) && <p className="text-sm text-grey">Nothing needs attention.</p>}
              </Card>
              <Card data-testid="system-health">
                <h3 className="font-semibold mb-3 flex items-center gap-2"><Activity className="w-4 h-4" />System health</h3>
                {Object.entries(data.health).map(([k, v]) => <div key={k} className="flex justify-between text-sm py-1"><span className="capitalize">{k.replace(/([A-Z])/g, " $1")}</span><Badge tone={v === "ok" || v === "live" ? "active" : "pending"}>{v}</Badge></div>)}
              </Card>
              <Card><BookOpen className="w-4 h-4 text-brand" /><p className="text-sm mt-2">Razorpay runs in <b>simulated</b> mode until live keys are configured.</p></Card>
            </div>
          </div>
        </>
      )}
    </>
  );
}
