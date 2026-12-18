"use client";
import Link from "next/link";
import { useState } from "react";
import { BookOpen, PlayCircle, FileText, ListChecks, LineChart, School, ShieldCheck, Users, UserCheck, Palette, ArrowRight, CheckCircle2 } from "lucide-react";
import { PublicHeader, Footer } from "@/components/PublicChrome";
import CourseCard from "@/components/CourseCard";
import { Button, Input, Textarea, Field, useToast } from "@/components/ui";
import { useGetQuery } from "@/store";
import { api } from "@/lib/api";

const HERO_IMG = "https://images.pexels.com/photos/30858451/pexels-photo-30858451.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940";
const SCHOOL_IMG = "https://images.unsplash.com/photo-1613896527026-f195d5c818ed?crop=entropy&cs=srgb&fm=jpg&q=80&w=1200";

function LeadForm() {
  const [f, setF] = useState({ type: "SCHOOL_DEMO", name: "", email: "", phone: "", schoolName: "", city: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api.post("/public/leads", f); setDone(true); } catch (err) { toast.error(err); }
    setBusy(false);
  };
  if (done) return <div className="text-center py-10" data-testid="lead-success"><CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" /><p className="font-heading font-bold text-xl mt-3">Thank you!</p><p className="text-sm text-grey mt-1">Our school partnerships team will contact you within one working day.</p></div>;
  return (
    <form onSubmit={submit} className="grid sm:grid-cols-2 gap-4" data-testid="lead-form">
      <div className="sm:col-span-2 flex gap-2">
        {[["SCHOOL_DEMO", "I represent a school"], ["STUDENT_ENQUIRY", "I'm a student / parent"]].map(([v, l]) => (
          <button type="button" key={v} onClick={() => setF({ ...f, type: v })} data-testid={`lead-type-${v.toLowerCase()}`} className={`px-3.5 py-2 rounded-lg text-sm border ${f.type === v ? "border-brand bg-brand-light text-brand-ink" : "border-gray-200"}`}>{l}</button>
        ))}
      </div>
      <Field label="Full name"><Input required value={f.name} onChange={set("name")} data-testid="lead-name" /></Field>
      <Field label="Mobile"><Input required value={f.phone} onChange={set("phone")} placeholder="10-digit mobile" data-testid="lead-phone" /></Field>
      <Field label="Email"><Input required type="email" value={f.email} onChange={set("email")} data-testid="lead-email" /></Field>
      <Field label="City"><Input value={f.city} onChange={set("city")} data-testid="lead-city" /></Field>
      {f.type === "SCHOOL_DEMO" && <Field label="School name" className="sm:col-span-2"><Input value={f.schoolName} onChange={set("schoolName")} data-testid="lead-school" /></Field>}
      <Field label="Message" className="sm:col-span-2"><Textarea rows={3} value={f.message} onChange={set("message")} data-testid="lead-message" /></Field>
      <div className="sm:col-span-2"><Button variant="brand" type="submit" loading={busy} data-testid="lead-submit">{f.type === "SCHOOL_DEMO" ? "Book a school demo" : "Send enquiry"}</Button></div>
    </form>
  );
}

export default function Home() {
  const { data: courses = [], isLoading } = useGetQuery("/public/courses");
  const { data: stats } = useGetQuery("/public/stats");
  return (
    <>
      <PublicHeader />
      <section className="bg-[radial-gradient(ellipse_at_top_right,#FFF3E6_0%,#FFFFFF_65%)]">
        <div className="max-w-7xl mx-auto px-5 lg:px-8 pt-14 pb-16 lg:pt-20 lg:pb-24 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.15em] uppercase text-brand-ink bg-[#FFE8D1] px-3 py-1.5 rounded-full">CBSE · ICSE · State Boards</span>
            <h1 className="mt-5 text-4xl sm:text-5xl lg:text-[56px] font-extrabold leading-[1.05]" data-testid="hero-title">Padho kahi bhi,<br /><span className="text-brand">kabhi bhi.</span></h1>
            <p className="mt-5 text-lg text-muted max-w-xl">Structured courses with video lessons, chapter notes and quizzes — for independent learners and for students of our partner schools.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/courses" className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-brand text-white font-medium hover:bg-brand-hover shadow-sm" data-testid="hero-explore-courses">Explore courses <ArrowRight className="w-4 h-4" /></Link>
              <Link href="#schools" className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-gray-300 bg-white font-medium hover:bg-gray-50" data-testid="hero-partner-school">Partner your school</Link>
            </div>
            <div className="mt-10 flex gap-10" data-testid="hero-stats">
              {[["Partner schools", stats?.schools], ["Active learners", stats?.students], ["Courses", stats?.courses]].map(([l, v]) => (
                <div key={l}><p className="font-heading text-3xl font-extrabold">{v ?? "—"}</p><p className="text-sm text-grey">{l}</p></div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-6 relative">
            <img src={HERO_IMG} alt="Student learning online" className="rounded-2xl w-full aspect-[4/3] object-cover shadow-xl" />
            <div className="absolute -bottom-6 -left-4 sm:left-6 bg-white rounded-xl shadow-lg border border-gray-100 p-4 w-64">
              <p className="text-xs text-grey">Continue learning</p>
              <p className="font-semibold text-sm mt-0.5">Quadratic Equations · Ch 3</p>
              <div className="h-1.5 rounded-full bg-gray-100 mt-3"><div className="h-full w-2/3 rounded-full bg-brand" /></div>
              <p className="text-xs text-grey mt-1.5">66% complete</p>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="max-w-7xl mx-auto px-5 lg:px-8 py-20">
        <p className="text-xs font-semibold tracking-[0.15em] uppercase text-brand-ink">What you get</p>
        <h2 className="text-3xl font-bold mt-2 max-w-2xl">Everything a student needs, organised chapter by chapter</h2>
        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[[PlayCircle, "Video lessons", "Resume where you left off, at 0.5×–2× speed."], [FileText, "Notes & library", "Chapter-wise PDF notes in the built-in viewer."], [ListChecks, "Quizzes & practice", "Timed chapter quizzes with instant results and explanations."], [LineChart, "Progress tracking", "Subject, chapter and topic progress at a glance."]].map(([I, t, d]) => (
            <div key={t} className="p-6 rounded-xl border border-gray-200 bg-white"><I className="w-6 h-6 text-brand" /><p className="font-semibold mt-4">{t}</p><p className="text-sm text-grey mt-1">{d}</p></div>
          ))}
        </div>
      </section>

      <section className="bg-panel py-20">
        <div className="max-w-7xl mx-auto px-5 lg:px-8">
          <div className="flex items-end justify-between gap-4 mb-8">
            <div><p className="text-xs font-semibold tracking-[0.15em] uppercase text-brand-ink">Popular courses</p><h2 className="text-3xl font-bold mt-2">Start learning today</h2></div>
            <Link href="/courses" className="text-sm font-medium text-[#D95E00] hover:underline" data-testid="home-view-all-courses">View all courses →</Link>
          </div>
          {isLoading ? <p className="text-grey text-sm">Loading courses…</p> : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6" data-testid="home-course-grid">{courses.slice(0, 6).map((c) => <CourseCard key={c.id} course={c} />)}</div>
          )}
        </div>
      </section>

      <section id="schools" className="max-w-7xl mx-auto px-5 lg:px-8 py-20 grid lg:grid-cols-2 gap-12 items-center">
        <img src={SCHOOL_IMG} alt="Partner school campus" className="rounded-2xl w-full aspect-[4/3] object-cover" />
        <div>
          <p className="text-xs font-semibold tracking-[0.15em] uppercase text-brand-ink">For schools</p>
          <h2 className="text-3xl font-bold mt-2">Your school's own branded LMS</h2>
          <p className="text-muted mt-3">Every partner school gets its own web address, logo and colours, with separate consoles for the Principal, teachers and students.</p>
          <ul className="mt-6 space-y-4">
            {[[Palette, "White-label branding", "Your logo, colours and school address (yourschool.apnaeschool.com)."], [Users, "Teachers, classes & sections", "Assign teachers to classes, sections and subjects."], [UserCheck, "School-code registration", "Students join with your school code; the Principal approves each request."], [ShieldCheck, "Data stays private", "Each school sees only its own data."]].map(([I, t, d]) => (
              <li key={t} className="flex gap-3"><div className="w-9 h-9 rounded-lg bg-brand-light flex items-center justify-center shrink-0"><I className="w-4 h-4 text-brand" /></div><div><p className="font-semibold text-sm">{t}</p><p className="text-sm text-grey">{d}</p></div></li>
            ))}
          </ul>
        </div>
      </section>

      <section id="how" className="bg-panel py-20">
        <div className="max-w-7xl mx-auto px-5 lg:px-8 grid md:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-gray-200 p-7">
            <BookOpen className="w-6 h-6 text-brand" />
            <h3 className="text-xl font-bold mt-4">Independent students</h3>
            <ol className="mt-4 space-y-2 text-sm text-muted list-decimal list-inside"><li>Create a free account</li><li>Pick a course and preview free lessons</li><li>Pay securely through Razorpay</li><li>Learn and track your progress</li></ol>
            <Link href="/register" className="inline-block mt-6 text-sm font-medium text-[#D95E00]" data-testid="how-register-student">Create student account →</Link>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-7">
            <School className="w-6 h-6 text-brand" />
            <h3 className="text-xl font-bold mt-4">School students</h3>
            <ol className="mt-4 space-y-2 text-sm text-muted list-decimal list-inside"><li>Register with your school code</li><li>Your Principal approves your request</li><li>See the courses your school has assigned</li><li>Learn, take quizzes and track your progress</li></ol>
            <Link href="/register?mode=school" className="inline-block mt-6 text-sm font-medium text-[#D95E00]" data-testid="how-register-school">Join with school code →</Link>
          </div>
        </div>
      </section>

      <section id="contact" className="max-w-4xl mx-auto px-5 lg:px-8 py-20">
        <p className="text-xs font-semibold tracking-[0.15em] uppercase text-brand-ink">Contact</p>
        <h2 className="text-3xl font-bold mt-2 mb-8">Book a demo or ask us anything</h2>
        <div className="bg-white border border-gray-200 rounded-xl p-6 lg:p-8"><LeadForm /></div>
      </section>
      <Footer />
    </>
  );
}
