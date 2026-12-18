"use client";
import Link from "next/link";
import { PageHeader, Table, StatusBadge, Loading, ErrorBox, Badge } from "@/components/ui";
import { useGetQuery } from "@/store";
import { dt, inr } from "@/lib/format";

const SRC = { PURCHASE: "Purchased", FREE: "Free", ADMIN_GRANT: "Granted by admin" };

export default function MyAccess() {
  const { data, isLoading, error } = useGetQuery("/student/access");
  return (
    <>
      <PageHeader title="My courses" subtitle="Courses you can access, and courses your school has made available." />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : data && (
        <div className="space-y-8">
          <Table testid="access-enrolled" columns={[
            { key: "title", label: "Course", render: (r) => <span className="font-medium">{r.title}</span> },
            { key: "source", label: "Access type", render: (r) => SRC[r.source] || r.source },
            { key: "startAt", label: "Started", render: (r) => dt(r.startAt) },
            { key: "expiresAt", label: "Valid till", render: (r) => (r.expiresAt ? dt(r.expiresAt) : "No expiry") },
            { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
            { key: "go", label: "", render: (r) => r.status === "active" ? <Link href={`/student/learn/${r.id}`} className="text-sm font-medium text-[#D95E00]" data-testid="access-open-course">Open →</Link> : <Link href={`/courses/${r.slug}`} className="text-sm text-[#D95E00]">Renew</Link> },
          ]} rows={data.enrolled} empty="You are not enrolled in any course yet" />
          {data.assigned.length > 0 && (
            <div>
              <h2 className="font-bold text-lg mb-1">Assigned by your school</h2>
              <p className="text-sm text-grey mb-3">Your Principal assigned these courses to your class. Buy a course to unlock all its lessons.</p>
              <Table testid="access-assigned" columns={[
                { key: "title", label: "Course", render: (r) => <span className="font-medium">{r.title}</span> },
                { key: "subject", label: "Subject" },
                { key: "price", label: "Price", render: (r) => (r.isFree ? "Free" : inr(r.offerPrice || r.listPrice)) },
                { key: "status", label: "Status", render: () => <Badge tone="brand">Available to buy</Badge> },
                { key: "go", label: "", render: (r) => <Link href={`/courses/${r.slug}`} className="text-sm font-medium text-[#D95E00]" data-testid="access-buy-course">View & buy →</Link> },
              ]} rows={data.assigned} />
            </div>
          )}
        </div>
      )}
    </>
  );
}
