"use client";
import Link from "next/link";
import { useState } from "react";
import { useSelector } from "react-redux";
import { Menu, X } from "lucide-react";
import { Logo } from "./Logo";
import { ROLE_HOME } from "@/lib/format";

const NAV = [
  { href: "/courses", label: "Courses" },
  { href: "/#schools", label: "For Schools" },
  { href: "/#features", label: "Features" },
  { href: "/#how", label: "How it works" },
  { href: "/#contact", label: "Contact" },
];

export function PublicHeader() {
  const user = useSelector((s) => s.auth.user);
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-50 backdrop-blur-xl bg-white/90 border-b border-gray-100">
      <div className="max-w-7xl mx-auto px-5 lg:px-8 py-3 flex items-center justify-between gap-6">
        <Logo />
        <nav className="hidden lg:flex items-center gap-7 text-sm text-gray-700">
          {NAV.map((n) => <Link key={n.href} href={n.href} className="hover:text-brand transition-colors" data-testid={`nav-${n.label.toLowerCase().replace(/\s/g, "-")}`}>{n.label}</Link>)}
        </nav>
        <div className="hidden lg:flex items-center gap-3">
          {user ? (
            <Link href={ROLE_HOME[user.role]} className="px-4 py-2.5 rounded-lg bg-brand text-white text-sm font-medium hover:bg-brand-hover" data-testid="nav-dashboard">Go to dashboard</Link>
          ) : (
            <>
              <Link href="/login" className="px-4 py-2.5 rounded-lg border border-gray-300 text-sm font-medium hover:bg-gray-50" data-testid="nav-login">Log in</Link>
              <Link href="/#contact" className="px-4 py-2.5 rounded-lg bg-brand text-white text-sm font-medium hover:bg-brand-hover" data-testid="nav-partner">Partner with us</Link>
            </>
          )}
        </div>
        <button className="lg:hidden p-2" aria-label="Menu" data-testid="nav-mobile-toggle" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      </div>
      {open && (
        <div className="lg:hidden border-t border-gray-100 bg-white px-5 py-4 flex flex-col gap-3">
          {NAV.map((n) => <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="py-1.5">{n.label}</Link>)}
          <Link href={user ? ROLE_HOME[user.role] : "/login"} className="py-2.5 text-center rounded-lg bg-brand text-white font-medium">{user ? "Go to dashboard" : "Log in"}</Link>
        </div>
      )}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="bg-[#111827] text-gray-300 mt-20">
      <div className="max-w-7xl mx-auto px-5 lg:px-8 py-14 grid gap-10 md:grid-cols-4">
        <div className="md:col-span-2">
          <div className="flex items-center gap-3">
            <img src="/logo-mark.png" alt="" className="w-10 h-10 rounded-lg" />
            <span className="font-heading font-extrabold text-white text-lg">Apna E-School</span>
          </div>
          <p className="text-sm text-gray-400 mt-4 max-w-sm">Structured courses, video lessons, notes and quizzes for school students — and a complete LMS for partner schools.</p>
        </div>
        <div>
          <p className="text-white font-semibold mb-3 text-sm">Learn</p>
          <ul className="space-y-2 text-sm"><li><Link href="/courses" className="hover:text-[#FF9442]">All courses</Link></li><li><Link href="/register" className="hover:text-[#FF9442]">Create account</Link></li><li><Link href="/login" className="hover:text-[#FF9442]">Student login</Link></li></ul>
        </div>
        <div>
          <p className="text-white font-semibold mb-3 text-sm">Schools</p>
          <ul className="space-y-2 text-sm"><li><Link href="/#schools" className="hover:text-[#FF9442]">School partnership</Link></li><li><Link href="/#contact" className="hover:text-[#FF9442]">Book a demo</Link></li><li><Link href="/login" className="hover:text-[#FF9442]">Principal & teacher login</Link></li></ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-gray-500">© {new Date().getFullYear()} Apna E-School. All rights reserved.</div>
    </footer>
  );
}
