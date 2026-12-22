"use client";
// Role dashboards share one shell: guarded by role, sidebar per role, school theme from /auth/me.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import {
  LayoutDashboard, School, BookOpen, Users, ShoppingCart, ScrollText, Database, ShieldCheck, Megaphone, LogOut, Bell,
  GraduationCap, UserCheck, Layers, LineChart, Building2, Library, Receipt, UserCircle, Menu, X, Inbox, ClipboardList,
} from "lucide-react";
import { api } from "@/lib/api";
import { cx, Loading } from "./ui";
import { ROLE_HOME } from "@/lib/format";

const NAV = {
  ADMIN: [
    { href: "/admin", label: "Dashboard", icon: LayoutDashboard, perm: "dashboard" },
    { href: "/admin/schools", label: "Schools", icon: School, perm: "schools" },
    { href: "/admin/courses", label: "Courses", icon: BookOpen, perm: "courses" },
    // { href: "/admin/master", label: "Master data", icon: Database, perm: "master" },
    { href: "/admin/users", label: "Users & support", icon: Users, perm: "users" },
    { href: "/admin/orders", label: "Sales & payments", icon: ShoppingCart, perm: "orders.read" },
    // { href: "/admin/leads", label: "Leads", icon: Inbox, perm: "leads" },
    { href: "/admin/audit", label: "Audit log", icon: ScrollText, perm: "audit" },
    { href: "/admin/admins", label: "Admin users", icon: ShieldCheck, perm: "admins" },
  ],
  PRINCIPAL: [
    { href: "/principal", label: "Dashboard", icon: LayoutDashboard },
    { href: "/principal/teachers", label: "Teachers", icon: GraduationCap },
    { href: "/principal/students", label: "Students", icon: Users },
    { href: "/principal/classes", label: "Classes & sections", icon: Layers },
    { href: "/principal/approvals", label: "Student approvals", icon: UserCheck },
    { href: "/principal/courses", label: "Courses", icon: BookOpen },
    // { href: "/principal/progress", label: "Student progress", icon: LineChart },
    // { href: "/principal/announcements", label: "Announcements", icon: Megaphone },
    { href: "/principal/profile", label: "School profile", icon: Building2 },
  ],
  TEACHER: [
    { href: "/teacher", label: "Dashboard", icon: LayoutDashboard },
    { href: "/teacher/students", label: "My classes & students", icon: Users },
    { href: "/teacher/courses", label: "Course catalog", icon: Library },
    { href: "/teacher/enrolments", label: "Course enrolments", icon: ClipboardList },
    // { href: "/notifications", label: "Notifications", icon: Bell },
  ],
  STUDENT: [
    { href: "/student", label: "Home", icon: LayoutDashboard },
    { href: "/student/access", label: "My courses", icon: BookOpen },
    { href: "/courses", label: "Browse courses", icon: Library },
    { href: "/student/progress", label: "Progress & quizzes", icon: LineChart },
    { href: "/student/payments", label: "Payments & invoices", icon: Receipt },
    // { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/student/profile", label: "Profile", icon: UserCircle },
  ],
};
const ROLE_LABEL = { ADMIN: "Platform Admin", PRINCIPAL: "Principal", TEACHER: "Teacher", STUDENT: "Student" };

export function useSignOut() {
  return async () => {
    await api.post("/auth/logout").catch(() => {});
    window.location.replace("/login"); // full reload discards the Redux store and RTK Query cache, so no account data leaks
  };
}

export default function DashboardShell({ role, children }) {
  const { user, status } = useSelector((s) => s.auth);
  const router = useRouter();
  const path = usePathname();
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  const roles = Array.isArray(role) ? role : [role];

  useEffect(() => {
    if (status !== "ready") return;
    if (!user) router.replace(roles.includes("ADMIN") ? "/admin/login" : `/login?next=${encodeURIComponent(path)}`);
    else if (!roles.includes(user.role)) router.replace(ROLE_HOME[user.role]);
  }, [status, user]); // eslint-disable-line react-hooks/exhaustive-deps

  if (status !== "ready" || !user || !roles.includes(user.role)) return <Loading label="Checking your session…" />;

  const perms = user.permissions || [];
  const can = (p) => !p || perms.includes("*") || perms.includes(p) || perms.includes(p.split(".")[0]);
  const items = (NAV[user.role] || []).filter((n) => can(n.perm));
  const brand = user.school?.primaryColor || "#FF7301";

  const nav = (
    <nav className="flex flex-col gap-0.5" data-testid="sidebar-nav">
      {items.map((n) => {
        const active = n.href === path || (n.href !== ROLE_HOME[user.role] && path.startsWith(n.href + "/"));
        return (
          <Link key={n.href} href={n.href} onClick={() => setOpen(false)} data-testid={`sidebar-${n.label.toLowerCase().replace(/[^a-z]+/g, "-")}`}
            className={cx("flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors", active ? "bg-[color-mix(in_srgb,var(--school)_10%,white)] text-[var(--school)] font-semibold" : "text-gray-600 hover:text-black hover:bg-gray-100")}>
            <n.icon className="w-4 h-4" />{n.label}
          </Link>
        );
      })}
    </nav>
  );

  const header = (
    <div className="px-3 pb-5 mb-4 border-b border-gray-200">
      {user.school ? (
        <div className="flex items-center gap-2.5" data-testid="school-brand">
          <img src={user.school.logoUrl} alt="" className="w-9 h-9 rounded-lg object-contain bg-white border border-gray-100" />
          <div className="leading-tight min-w-0">
            <p className="font-heading font-bold text-sm truncate">{user.school.displayName}</p>
            {user.school.showPoweredBy && <p className="text-[10px] text-grey">Powered by Apna E-School</p>}
          </div>
        </div>
      ) : (
        <Link href="/" className="flex items-center gap-2.5"><img src="/logo-mark.png" alt="" className="w-9 h-9 rounded-lg" /><span className="font-heading font-extrabold text-sm">Apna E-School</span></Link>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-panel" style={{ "--school": brand }}>
      <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-gray-200 bg-[#FAFAFA] py-5 px-3 sticky top-0 h-screen">
        <div className="overflow-y-auto">{header}{nav}</div>
        <button onClick={signOut} data-testid="sidebar-logout" className="flex items-center gap-3 px-3 py-2.5 rounded-md text-sm text-gray-600 hover:bg-gray-100"><LogOut className="w-4 h-4" />Sign out</button>
      </aside>
      {open && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/30" onClick={() => setOpen(false)}>
          <aside className="w-72 h-full bg-white py-5 px-3 flex flex-col justify-between" onClick={(e) => e.stopPropagation()}>
            <div>{header}{nav}</div>
            <button onClick={signOut} className="flex items-center gap-3 px-3 py-2.5 text-sm text-gray-600"><LogOut className="w-4 h-4" />Sign out</button>
          </aside>
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 lg:px-8 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button className="lg:hidden p-1" aria-label="Open menu" data-testid="mobile-menu" onClick={() => setOpen(true)}>{open ? <X /> : <Menu />}</button>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-brand-light text-brand-ink border border-brand-border" data-testid="role-chip">
              {ROLE_LABEL[user.role]}{user.role === "ADMIN" && ` · ${user.adminRoles.map((r) => r.replace(/_/g, " ").toLowerCase()).join(" + ")}`}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link href={user.role === "ADMIN" || user.role === "PRINCIPAL" ? path : "/notifications"} aria-label="Notifications" data-testid="header-notifications" className="p-2 rounded-lg hover:bg-gray-100"><Bell className="w-5 h-5 text-gray-600" /></Link>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-[var(--school)] text-white flex items-center justify-center text-sm font-semibold">{user.name[0]}</div>
              <div className="hidden sm:block leading-tight"><p className="text-sm font-medium" data-testid="header-user-name">{user.name}</p><p className="text-xs text-grey">{user.email}</p></div>
            </div>
          </div>
        </header>
        <main className="flex-1 px-4 lg:px-8 py-6 lg:py-8 animate-fade-up">{children}</main>
      </div>
    </div>
  );
}
