// Razorpay payment service. With real keys it creates real Razorpay orders; without keys it runs a
// SIMULATED gateway that issues order/payment ids and signs them exactly like Razorpay (HMAC-SHA256),
// so the same server-side verification + idempotent activation path is exercised.
const crypto = require("crypto");
const mailer = require("./mailer");
const prisma = require("./prisma");
const { HttpError } = require("./http");
const { expiryFor, notify } = require("./services");

const simulated = () => !(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
const keySecret = () => (simulated() ? process.env.RAZORPAY_SIMULATED_SECRET : process.env.RAZORPAY_KEY_SECRET);
const GST_RATE = () => Number(process.env.GST_RATE || 18);

function sign(orderId, paymentId) {
  return crypto.createHmac("sha256", keySecret()).update(`${orderId}|${paymentId}`).digest("hex");
}
function verifySignature(orderId, paymentId, signature) {
  const expected = sign(orderId, paymentId);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function verifyWebhook(rawBody, signature) {
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET || "").update(rawBody).digest("hex");
  return expected === signature;
}

async function priceQuote(course, couponCode, studentId) {
  const base = course.isFree ? 0 : course.offerPrice || course.listPrice;
  let discount = 0;
  let coupon = null;
  if (couponCode) {
    coupon = await prisma.coupon.findUnique({ where: { code: couponCode.toUpperCase() } });
    if (!coupon || !coupon.active) throw new HttpError(400, "Coupon is not valid");
    if (coupon.validTo && coupon.validTo < new Date()) throw new HttpError(400, "Coupon has expired");
    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) throw new HttpError(400, "Coupon usage limit reached");
    if (coupon.minOrder && base < coupon.minOrder) throw new HttpError(400, `Minimum order ₹${coupon.minOrder} for this coupon`);
    if (coupon.perUserLimit) {
      const used = await prisma.order.count({ where: { studentId, couponCode: coupon.code, status: "PAID" } });
      if (used >= coupon.perUserLimit) throw new HttpError(400, "You have already used this coupon");
    }
    discount = coupon.type === "PERCENT" ? Math.round((base * coupon.value) / 100) : coupon.value;
    if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
    discount = Math.min(discount, base);
  }
  const net = base - discount;
  let taxable, gst, total;
  if (course.gstMode === "EXTRA") {
    taxable = net; gst = Math.round((net * GST_RATE()) / 100); total = net + gst;
  } else {
    total = net; taxable = Math.round(net / (1 + GST_RATE() / 100)); gst = total - taxable;
  }
  return { listAmount: base, discount, taxable, gst, total, couponCode: coupon?.code || null, gstRate: GST_RATE() };
}

async function createGatewayOrder(amountPaise, receipt) {
  if (simulated()) return { id: `order_SIM${crypto.randomBytes(7).toString("hex")}` };
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const r = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt }),
  });
  if (!r.ok) throw new HttpError(502, "Payment gateway unavailable");
  return r.json();
}

// Idempotent: repeated verify calls / webhook deliveries never duplicate enrollment or invoice.
async function markOrderPaid(razorpayOrderId, razorpayPaymentId, method, via, { origin } = {}) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { razorpayOrderId } });
    if (!order) throw new HttpError(404, "Order not found");
    if (order.status === "PAID") return { order, alreadyProcessed: true };
    const course = await tx.course.findUnique({ where: { id: order.courseId } });
    const count = await tx.order.count({ where: { status: "PAID" } });
    const fy = (() => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${String(y + 1).slice(2)}`; })();
    const invoiceNo = `AES/${fy}/${String(count + 1).padStart(5, "0")}`;
    const timeline = [...(order.timeline || []), { at: new Date().toISOString(), status: "PAID", note: `Verified via ${via}` }];
    const paid = await tx.order.update({
      where: { id: order.id },
      data: { status: "PAID", razorpayPaymentId, method, paidAt: new Date(), invoiceNo, timeline },
    });
    await tx.enrollment.upsert({
      where: { studentId_courseId: { studentId: order.studentId, courseId: order.courseId } },
      create: { studentId: order.studentId, courseId: order.courseId, source: "PURCHASE", orderId: order.id, expiresAt: expiryFor(course) },
      update: { status: "ACTIVE", source: "PURCHASE", orderId: order.id, startAt: new Date(), expiresAt: expiryFor(course) },
    });
    if (order.couponCode) await tx.coupon.update({ where: { code: order.couponCode }, data: { usedCount: { increment: 1 } } });
    return { order: paid, alreadyProcessed: false };
  }).then(async (r) => {
    if (!r.alreadyProcessed) {
      await notify([r.order.studentId], "Course activated", `Payment received. "${r.order.courseTitle}" is now in My Courses.`);
      // Receipt email after the payment is committed; eventKey makes it exactly-once across verify + webhook.
      const student = await prisma.user.findUnique({ where: { id: r.order.studentId }, select: { name: true, email: true } });
      if (student?.email) {
        const base = mailer.baseUrl(origin ? { headers: { origin } } : null);
        const mail = await mailer.sendEmail({ to: student.email, eventKey: `receipt:${r.order.id}`, ...mailer.templates.receipt({ name: student.name, order: r.order, invoiceUrl: `${base}/student/invoice/${r.order.id}`, gstRate: GST_RATE() }) });
        r.receiptEmailed = mail.sent;
      }
    }
    return r;
  });
}

module.exports = { simulated, sign, verifySignature, verifyWebhook, priceQuote, createGatewayOrder, markOrderPaid };
