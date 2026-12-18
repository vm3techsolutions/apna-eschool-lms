"use client";
import { use } from "react";
import { Printer } from "lucide-react";
import { Button, Loading, ErrorBox } from "@/components/ui";
import { useGetQuery } from "@/store";
import { dt, inr } from "@/lib/format";

export default function Invoice({ params }) {
  const { id } = use(params);
  const { data: o, isLoading, error } = useGetQuery(`/student/orders/${id}/invoice`);
  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const half = Math.round(o.gst / 2);
  return (
    <div className="max-w-3xl">
      <div className="flex justify-end mb-3 print:hidden"><Button variant="secondary" onClick={() => window.print()} data-testid="invoice-print"><Printer className="w-4 h-4" />Print / Save PDF</Button></div>
      <div className="bg-white border border-gray-200 rounded-xl p-8" data-testid="invoice">
        <div className="flex justify-between items-start">
          <div><img src="/logo-mark.png" alt="" className="w-12 h-12 rounded-lg" /><p className="font-heading font-bold mt-2">{o.seller.name}</p><p className="text-xs text-grey">{o.seller.address}<br />GSTIN {o.seller.gstin} · State code {o.seller.stateCode}</p></div>
          <div className="text-right"><p className="font-heading text-2xl font-extrabold">TAX INVOICE</p><p className="text-sm mt-1" data-testid="invoice-number">{o.invoiceNo}</p><p className="text-xs text-grey">Date {dt(o.paidAt)}</p></div>
        </div>
        <div className="mt-6 text-sm"><p className="text-xs text-grey uppercase">Billed to</p><p className="font-medium">{o.buyer.name}</p><p className="text-grey">{o.buyer.email} · {o.buyer.mobile}</p></div>
        <table className="w-full text-sm mt-6 border-t border-gray-200">
          <thead><tr className="text-left text-xs text-grey uppercase"><th className="py-2">Description</th><th>SAC</th><th className="text-right">Amount</th></tr></thead>
          <tbody>
            <tr className="border-t border-gray-100"><td className="py-2">{o.courseTitle}</td><td>{o.seller.sac}</td><td className="text-right">{inr(o.listAmount)}</td></tr>
            {o.discount > 0 && <tr><td className="py-1">Discount ({o.couponCode})</td><td /><td className="text-right">-{inr(o.discount)}</td></tr>}
            <tr className="border-t border-gray-100"><td className="py-1">Taxable value</td><td /><td className="text-right">{inr(o.taxable)}</td></tr>
            <tr><td className="py-1">CGST @ {o.gstRate / 2}%</td><td /><td className="text-right">{inr(half)}</td></tr>
            <tr><td className="py-1">SGST @ {o.gstRate / 2}%</td><td /><td className="text-right">{inr(o.gst - half)}</td></tr>
            <tr className="border-t border-gray-200 font-semibold"><td className="py-2">Total</td><td /><td className="text-right" data-testid="invoice-total">{inr(o.total)}</td></tr>
          </tbody>
        </table>
        <p className="text-xs text-grey mt-6">Order {o.number} · Razorpay order {o.razorpayOrderId} · Payment {o.razorpayPaymentId}. CGST/SGST shown for intra-state supply; IGST applies for other states.</p>
      </div>
    </div>
  );
}
