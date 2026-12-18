"use client";
import { useState } from "react";
import { useSelector } from "react-redux";
import { Download } from "lucide-react";
import { PageHeader, Table, Loading, ErrorBox, Button, Input, Select, Tabs, StatusBadge, Modal, Field, StatCard, useToast } from "@/components/ui";
import { useGetQuery, useMutateMutation } from "@/store";
import { dtt, inr, downloadCsv } from "@/lib/format";

function Coupons() {
  const { data = [], isLoading, error } = useGetQuery("/admin/coupons");
  const [mutate, { isLoading: saving }] = useMutateMutation();
  const [f, setF] = useState(null);
  const toast = useToast();
  const save = async () => {
    const num = (v) => (v === "" || v == null ? null : Number(v));
    const r = await mutate({ url: "/admin/coupons", method: "POST", body: { ...f, value: Number(f.value), maxDiscount: num(f.maxDiscount), minOrder: num(f.minOrder), usageLimit: num(f.usageLimit), perUserLimit: num(f.perUserLimit), validTo: f.validTo || null } });
    if (r.error) return toast.error(r.error);
    toast.success("Coupon created"); setF(null);
  };
  return (
    <>
      <Button className="mb-4" onClick={() => setF({ code: "", type: "PERCENT", value: "", maxDiscount: "", minOrder: "", usageLimit: "", perUserLimit: "", validTo: "" })} data-testid="btn-new-coupon">New coupon</Button>
      <ErrorBox error={error} />
      {isLoading ? <Loading /> : <Table testid="coupons-table" rows={data} columns={[
        { key: "code", label: "Code", render: (r) => <span className="font-mono font-medium">{r.code}</span> },
        { key: "v", label: "Value", render: (r) => (r.type === "PERCENT" ? `${r.value}%${r.maxDiscount ? ` (max ${inr(r.maxDiscount)})` : ""}` : inr(r.value)) },
        { key: "minOrder", label: "Min order", render: (r) => (r.minOrder ? inr(r.minOrder) : "—") },
        { key: "u", label: "Used", render: (r) => `${r.usedCount}${r.usageLimit ? ` / ${r.usageLimit}` : ""}` },
        { key: "active", label: "Status", render: (r) => <StatusBadge status={r.active ? "ACTIVE" : "INACTIVE"} /> },
        { key: "a", label: "", render: (r) => <Button size="sm" variant="secondary" onClick={() => mutate({ url: `/admin/coupons/${r.id}`, method: "PATCH", body: { active: !r.active } })} data-testid="coupon-toggle">{r.active ? "Disable" : "Enable"}</Button> },
      ]} />}
      <Modal open={!!f} onClose={() => setF(null)} title="New coupon" testid="coupon-modal" footer={<Button onClick={save} loading={saving} data-testid="coupon-submit">Create</Button>}>
        {f && <div className="grid grid-cols-2 gap-4">
          <Field label="Code"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} data-testid="coupon-code" /></Field>
          <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={[{ value: "PERCENT", label: "Percentage" }, { value: "FLAT", label: "Flat ₹" }]} data-testid="coupon-type" /></Field>
          {[["value", "Value"], ["maxDiscount", "Max discount ₹"], ["minOrder", "Min order ₹"], ["usageLimit", "Total usage limit"], ["perUserLimit", "Per-user limit"]].map(([k, l]) => <Field key={k} label={l}><Input type="number" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`coupon-${k}`} /></Field>)}
          <Field label="Valid till"><Input type="date" value={f.validTo} onChange={(e) => setF({ ...f, validTo: e.target.value })} /></Field>
        </div>}
      </Modal>
    </>
  );
}

export default function Orders() {
  const user = useSelector((s) => s.auth.user);
  const canCoupons = user.permissions.includes("*") || user.permissions.includes("coupons");
  const [tab, setTab] = useState("orders");
  const [f, setF] = useState({ status: "", q: "" });
  const { data, isLoading, error } = useGetQuery({ url: "/admin/orders", params: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
  const [open, setOpen] = useState(null);
  return (
    <>
      <PageHeader title="Sales & payments" subtitle="Razorpay orders (simulated gateway in this build), GST and coupons." />
      <Tabs testid="sales-tabs" value={tab} onChange={setTab} tabs={[{ value: "orders", label: "Orders" }, ...(canCoupons ? [{ value: "coupons", label: "Coupons" }] : [])]} />
      {tab === "coupons" ? <Coupons /> : (
        <>
          {data && <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5"><StatCard label="Paid (filtered)" value={inr(data.paidTotal)} testid="orders-paid-total" /><StatCard label="GST collected" value={inr(data.gstTotal)} testid="orders-gst-total" /></div>}
          <div className="flex flex-wrap gap-3 mb-4">
            <Input className="max-w-xs" placeholder="Order ID / Razorpay ID" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} data-testid="orders-search" />
            <Select className="max-w-xs" placeholder="All statuses" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={["PAID", "CREATED", "FAILED"]} data-testid="orders-filter-status" />
            <Button variant="secondary" onClick={() => downloadCsv("gst-sales-register.csv", (data?.items || []).filter((o) => o.status === "PAID").map((o) => ({ invoice: o.invoiceNo, date: o.paidAt, course: o.courseTitle, taxable: o.taxable, cgst: Math.round(o.gst / 2), sgst: o.gst - Math.round(o.gst / 2), igst: 0, total: o.total })))} data-testid="orders-gst-export"><Download className="w-4 h-4" />GST register</Button>
          </div>
          <ErrorBox error={error} />
          {isLoading ? <Loading /> : data && <Table testid="orders-table" rows={data.items} onRowClick={setOpen} columns={[
            { key: "number", label: "Order" }, { key: "s", label: "Student", render: (r) => r.student.name }, { key: "courseTitle", label: "Course" },
            { key: "total", label: "Total", render: (r) => inr(r.total) }, { key: "couponCode", label: "Coupon", render: (r) => r.couponCode || "—" },
            { key: "method", label: "Method", render: (r) => r.method || "—" }, { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> }, { key: "createdAt", label: "Created", render: (r) => dtt(r.createdAt) },
          ]} />}
        </>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={`Order ${open?.number || ""}`} testid="order-detail-modal">
        {open && <div className="text-sm space-y-2">
          {[["Course", open.courseTitle], ["List", inr(open.listAmount)], ["Discount", inr(open.discount)], ["Taxable", inr(open.taxable)], ["GST", inr(open.gst)], ["Total", inr(open.total)], ["Razorpay order", open.razorpayOrderId], ["Razorpay payment", open.razorpayPaymentId || "—"], ["Invoice", open.invoiceNo || "—"]].map(([k, v]) => <div key={k} className="flex justify-between"><span className="text-grey">{k}</span><span>{v}</span></div>)}
          <p className="font-semibold pt-3">Status timeline</p>
          {(open.timeline || []).map((t, i) => <p key={i} className="text-xs">{dtt(t.at)} · <b>{t.status}</b> · {t.note}</p>)}
        </div>}
      </Modal>
    </>
  );
}
