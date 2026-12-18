"use client";
// Shared split-layout for sign-in pages; shows school branding when a tenant is resolved.
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";

export default function AuthLayout({ tenant, title, subtitle, children }) {
  const color = tenant?.primaryColor || "#FF7301";
  return (
    <div className="min-h-screen grid lg:grid-cols-2" style={{ "--school": color }}>
      <div className="hidden lg:flex flex-col justify-between p-12 text-white" style={{ background: color }}>
        <Link href="/" className="flex items-center gap-3">
          <img src={tenant?.logoUrl || "/logo-mark.png"} alt="" className="w-12 h-12 rounded-xl bg-white object-contain" />
          <span className="font-heading font-extrabold text-xl">{tenant?.displayName || "Apna E-School"}</span>
        </Link>
        <div>
          <h2 className="text-4xl font-extrabold leading-tight">{tenant ? tenant.tagline || "Welcome back to your school" : "Padho kahi bhi, kabhi bhi."}</h2>
          <ul className="mt-8 space-y-3 text-white/90">
            {["Video lessons that resume where you stopped", "Chapter notes and timed quizzes", "Progress your teachers can follow"].map((t) => <li key={t} className="flex gap-2 items-center"><CheckCircle2 className="w-5 h-5" />{t}</li>)}
          </ul>
        </div>
        <p className="text-sm text-white/70">{tenant && tenant.showPoweredBy ? "Powered by Apna E-School" : "© Apna E-School"}</p>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-12 bg-white">
        <div className="w-full max-w-md">
          <Link href="/" className="lg:hidden flex items-center gap-2 mb-8"><img src={tenant?.logoUrl || "/logo-mark.png"} alt="" className="w-10 h-10 rounded-lg" /><span className="font-heading font-extrabold">{tenant?.displayName || "Apna E-School"}</span></Link>
          <h1 className="text-3xl font-bold">{title}</h1>
          {subtitle && <p className="text-grey mt-1.5 text-sm">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
