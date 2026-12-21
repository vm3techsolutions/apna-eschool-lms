"use client";
// Razorpay checkout. In SIMULATED mode (no keys) this modal stands in for Razorpay's hosted widget;
// the server still issues the order, signs the payment and verifies the signature before access.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Smartphone, CreditCard, Landmark, ShieldCheck, CheckCircle2, XCircle } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { inr } from "@/lib/format";
import { Button, Modal, Input, cx, useToast } from "./ui";
import { useDispatch } from "react-redux";
import { apiSlice } from "@/store";

const METHODS = [
  { id: "upi", label: "UPI", icon: Smartphone, opts: ["Google Pay", "PhonePe", "Paytm", "BHIM UPI"] },
  { id: "card", label: "Card", icon: CreditCard, opts: ["Visa", "RuPay", "Mastercard"] },
  { id: "netbanking", label: "Netbanking", icon: Landmark, opts: ["SBI", "HDFC", "ICICI", "Axis"] },
];

export default function CheckoutModal({ course, open, onClose }) {
  const [step, setStep] = useState("summary");
  const [coupon, setCoupon] = useState("");
  const [quote, setQuote] = useState(null);
  const [order, setOrder] = useState(null);
  const [method, setMethod] = useState("upi");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const toast = useToast();
  const router = useRouter();
  const dispatch = useDispatch();

  const loadQuote = async (code) => {
    try { setQuote(await api.post("/student/checkout/quote", { courseId: course.id, couponCode: code || null })); }
    catch (e) { toast.error(e); if (code) setCoupon(""); }
  };
  useEffect(() => { if (open && !quote) loadQuote(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // const startPayment = async () => {
  //   setBusy(true);
  //   try { setOrder(await api.post("/student/orders", { courseId: course.id, couponCode: quote?.couponCode })); setStep("gateway"); }
  //   catch (e) { toast.error(e); }
  //   setBusy(false);
  // };
const startPayment = async () => {
  setBusy(true);

  try {
    const createdOrder = await api.post("/student/orders", {
      courseId: course.id,
      couponCode: quote?.couponCode,
    });

    setOrder(createdOrder);

    if (createdOrder.simulated) {
      setStep("gateway");
      return;
    }

    if (!window.Razorpay) {
      throw new Error("Razorpay Checkout failed to load");
    }

    const razorpay = new window.Razorpay({
      key: createdOrder.keyId,
      amount: createdOrder.amount,
      currency: createdOrder.currency,
      name: "Apna E-School",
      description: course.title,
      order_id: createdOrder.razorpayOrderId,
      prefill: createdOrder.prefill,

      handler: async (response) => {
        try {
          const verification = await api.post("/student/payments/verify", {
            ...response,
            method: "online",
          });

          dispatch(apiSlice.util.invalidateTags(["Data"]));
          setResult({
            ok: true,
            invoiceNo: verification.invoiceNo,
            orderId: verification.orderId,
          });
          setStep("result");
        } catch (error) {
          setResult({
            ok: false,
            message: errorMessage(error),
          });
          setStep("result");
        }
      },

      modal: {
        ondismiss: () => setBusy(false),
      },

      theme: {
        color: "#0B1E3F",
      },
    });

    razorpay.on("payment.failed", (response) => {
      setResult({
        ok: false,
        message: response.error?.description || "Payment failed",
      });
      setStep("result");
    });

    razorpay.open();
  } catch (error) {
    toast.error(error);
  } finally {
    setBusy(false);
  }
};

  
  const pay = async (outcome) => {
    setBusy(true);
    try {
      const resp = await api.post("/student/payments/simulate", { razorpayOrderId: order.razorpayOrderId, method, outcome });
      if (resp.error) { setResult({ ok: false, message: resp.error.description }); setStep("result"); return; }
      const v = await api.post("/student/payments/verify", resp);
      dispatch(apiSlice.util.invalidateTags(["Data"]));
      setResult({ ok: true, invoiceNo: v.invoiceNo, orderId: v.orderId, receiptEmailed: v.receiptEmailed }); setStep("result");
    } catch (e) { setResult({ ok: false, message: errorMessage(e) }); setStep("result"); }
    finally { setBusy(false); }
  };

  const close = () => { setStep("summary"); setQuote(null); setOrder(null); setResult(null); onClose(); };

  return (
   <Modal open={open} onClose={close} title={step === "gateway" ? "Razorpay Secure Checkout" : "Checkout"} testid="checkout-modal">
      {step === "summary" && (
        <div className="space-y-4">
          <div className="flex gap-3">
            {course.thumbnail && <img src={course.thumbnail} alt="" className="w-20 h-14 rounded-md object-cover" />}
            <div><p className="font-semibold">{course.title}</p><p className="text-xs text-grey">{course.validityDays ? `${course.validityDays} days access` : "Access as per course validity"}</p></div>
          </div>
          <div className="flex gap-2">
            <Input placeholder="Coupon code (e.g. WELCOME20)" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} data-testid="checkout-coupon-input" />
            <Button variant="secondary" onClick={() => loadQuote(coupon)} disabled={!coupon} data-testid="checkout-apply-coupon">Apply</Button>
          </div>
          {quote && (
            <dl className="text-sm space-y-2 bg-panel rounded-lg p-4" data-testid="checkout-summary">
              <div className="flex justify-between"><dt className="text-grey">Course price</dt><dd>{inr(quote.listAmount)}</dd></div>
              {quote.discount > 0 && <div className="flex justify-between text-emerald-700"><dt>Coupon {quote.couponCode}</dt><dd>-{inr(quote.discount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-grey">Taxable value</dt><dd>{inr(quote.taxable)}</dd></div>
              <div className="flex justify-between"><dt className="text-grey">GST @ {quote.gstRate}% ({course.gstMode === "EXTRA" ? "extra" : "included"})</dt><dd>{inr(quote.gst)}</dd></div>
              <div className="flex justify-between font-semibold text-base pt-2 border-t border-gray-200"><dt>Total payable</dt><dd data-testid="checkout-total">{inr(quote.total)}</dd></div>
            </dl>
          )}
          <Button variant="brand" className="w-full" onClick={startPayment} loading={busy} disabled={!quote} data-testid="checkout-proceed">Proceed to pay {quote && inr(quote.total)}</Button>
        </div>
      )}
      {step === "gateway" && order && (
        <div className="space-y-4" data-testid="razorpay-simulated">
          <div className="flex items-center justify-between rounded-lg bg-[#0B1E3F] text-white px-4 py-3">
            <div><p className="text-xs opacity-70">Apna E-School</p><p className="font-semibold">{inr(order.amount / 100)}</p></div>
            <p className="text-[11px] opacity-70 text-right">Order {order.razorpayOrderId}<br />{order.simulated && "TEST MODE · simulated"}</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <button key={m.id} onClick={() => setMethod(m.id)} data-testid={`pay-method-${m.id}`}
                className={cx("flex flex-col items-center gap-1 py-3 rounded-lg border text-sm transition-colors", method === m.id ? "border-brand bg-brand-light text-brand-ink" : "border-gray-200 hover:bg-gray-50")}>
                <m.icon className="w-5 h-5" />{m.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">{METHODS.find((m) => m.id === method).opts.map((o) => <span key={o} className="text-xs px-2.5 py-1 rounded-full border border-gray-200">{o}</span>)}</div>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <Button variant="secondary" onClick={() => pay("failure")} disabled={busy} data-testid="btn-razorpay-simulate-failure">Simulate failure</Button>
            <Button variant="brand" onClick={() => pay("success")} loading={busy} data-testid="btn-razorpay-pay-now">Pay {inr(order.amount / 100)}</Button>
          </div>
          <p className="text-xs text-grey flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5" />Simulated gateway — no real money moves. Payment is verified on the server before access is granted.</p>
        </div>
      )}
      {step === "result" && result && (
        <div className="text-center py-4" data-testid="checkout-result">
          {result.ok ? <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" /> : <XCircle className="w-12 h-12 text-red-600 mx-auto" />}
          <p className="font-heading font-bold text-xl mt-3">{result.ok ? "Payment successful" : "Payment failed"}</p>
          <p className="text-sm text-grey mt-1">{result.ok ? `Invoice ${result.invoiceNo}. The course is now in My Courses.${result.receiptEmailed ? " A receipt has been emailed to you." : ""}` : result.message}</p>
          <div className="flex gap-2 justify-center mt-5">
            {result.ok ? (
              <>
                <Button variant="secondary" onClick={() => router.push(`/student/invoice/${result.orderId}`)} data-testid="checkout-view-invoice">View invoice</Button>
                <Button variant="brand" onClick={() => router.push(`/student/learn/${course.id}`)} data-testid="checkout-start-learning">Start learning</Button>
              </>
            ) : <Button variant="brand" onClick={() => { setStep("summary"); setOrder(null); }} data-testid="checkout-retry">Try again</Button>}
          </div>
        </div>
      )}
    </Modal>
  
  );
}
