"use client";
import Link from "next/link";
import { PageHeader, Table, StatusBadge, Loading, ErrorBox } from "@/components/ui";
import { useGetQuery } from "@/store";
import { dt, inr } from "@/lib/format";

export default function Payments() {
  const { data = [], isLoading, error } = useGetQuery("/student/orders");
  return (
    <>
      <PageHeader title="Payments & invoices" subtitle="Your course purchases. Invoices are generated after payment is verified." />
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : (
        <Table testid="payments-table" rows={data} empty="No payments yet" columns={[
          { key: "number", label: "Order" },
          { key: "courseTitle", label: "Course" },
          { key: "createdAt", label: "Date", render: (r) => dt(r.paidAt || r.createdAt) },
          { key: "method", label: "Method", render: (r) => (r.method || "—").toUpperCase() },
          { key: "total", label: "Amount", render: (r) => inr(r.total) },
          { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
          { key: "inv", label: "", render: (r) => r.invoiceNo ? <Link href={`/student/invoice/${r.id}`} className="text-sm font-medium text-[#D95E00]" data-testid="payments-invoice-link">Invoice</Link> : null },
        ]} />
      )}
    </>
  );
}
