"use client";
import DashboardShell from "@/components/DashboardShell";

export default function Layout({ children }) {
  return <DashboardShell role="TEACHER">{children}</DashboardShell>;
}
