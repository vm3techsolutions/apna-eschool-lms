// Student portal — own data only. Paid content unlocks only through an active enrollment.
const express = require("express");
const { z } = require("zod");
const prisma = require("../lib/prisma");
const { ah, validate, HttpError } = require("../lib/http");
const { authenticate, requireRole } = require("../lib/auth");
const { activeEnrollment, assignedCourseIds, audit, notify, expiryFor } = require("../lib/services");
const { studentProgress } = require("../lib/progress");
const { outline, courseInclude } = require("./public");
const pay = require("../lib/payments");

const r = express.Router();
r.use(authenticate, requireRole("STUDENT"));
const COMPLETE_AT = 0.9; // video completes at 90% watched (opening alone never completes)

r.get("/home", ah(async (req, res) => {
  const me = req.user;
  const enr = await prisma.enrollment.findMany({ where: { studentId: me.id, status: "ACTIVE" }, include: { course: true } });
  const prog = (await studentProgress([me.id]))[me.id];
  const last = await prisma.progress.findFirst({ where: { studentId: me.id }, orderBy: { updatedAt: "desc" }, include: { resource: { include: { topic: { include: { chapter: { include: { course: { select: { id: true, title: true } } } } } } } } } });
  const week = new Date(Date.now() - 7 * 86400000);
  const [weekDone, weekAttempts, weekWatch, notifications, recent] = await Promise.all([
    prisma.progress.count({ where: { studentId: me.id, completed: true, updatedAt: { gte: week } } }),
    prisma.quizAttempt.count({ where: { studentId: me.id, createdAt: { gte: week } } }),
    prisma.progress.aggregate({ where: { studentId: me.id, updatedAt: { gte: week } }, _sum: { watchedSec: true } }),
    prisma.notification.findMany({ where: { userId: me.id }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.progress.findMany({ where: { studentId: me.id }, orderBy: { updatedAt: "desc" }, take: 5, include: { resource: { select: { title: true, type: true } } } }),
  ]);
  const subjects = {};
  enr.forEach((e) => { const pc = prog.perCourse[e.courseId]; if (!pc) return; const s = (subjects[e.course.subject] ||= { done: 0, total: 0 }); s.done += pc.done; s.total += pc.total; });
  const cls = me.classId ? await prisma.academicClass.findUnique({ where: { id: me.classId }, include: { sections: { where: { id: me.sectionId || "" } } } }) : null;
  res.json({
    profile: { name: me.name, className: cls ? `${cls.name}${cls.sections[0] ? " - " + cls.sections[0].name : ""}` : null, board: me.board, school: me.school?.displayName || null, independent: !me.schoolId },
    courses: enr.map((e) => ({ id: e.course.id, title: e.course.title, subject: e.course.subject, thumbnail: e.course.thumbnail, expiresAt: e.expiresAt, ...(prog.perCourse[e.courseId] || {}) })),
    continue: last ? { courseId: last.resource.topic.chapter.course.id, courseTitle: last.resource.topic.chapter.course.title, resourceId: last.resourceId, title: last.resource.title, positionSec: last.positionSec } : null,
    overall: prog.pct,
    subjects: Object.entries(subjects).map(([name, v]) => ({ name, pct: v.total ? Math.round((v.done / v.total) * 100) : 0 })),
    week: { lessonsCompleted: weekDone, testsAttempted: weekAttempts, minutes: Math.round((weekWatch._sum.watchedSec || 0) / 60) },
    recent: recent.map((p) => ({ title: p.resource.title, type: p.resource.type, at: p.updatedAt, courseId: p.courseId, resourceId: p.resourceId })),
    notifications,
  });
}));

// My Access: enrolled courses + school-assigned (available to buy) courses, with status
r.get("/access", ah(async (req, res) => {
  const me = req.user;
  const enr = await prisma.enrollment.findMany({ where: { studentId: me.id }, include: { course: { select: { id: true, title: true, subject: true, thumbnail: true, slug: true } } }, orderBy: { startAt: "desc" } });
  const assignedIds = await assignedCourseIds(me);
  const assigned = await prisma.course.findMany({ where: { id: { in: assignedIds }, status: "PUBLISHED" }, select: { id: true, title: true, subject: true, thumbnail: true, slug: true, offerPrice: true, listPrice: true, isFree: true } });
  const now = new Date();
  res.json({
    enrolled: enr.map((e) => ({ ...e.course, source: e.source, startAt: e.startAt, expiresAt: e.expiresAt, status: e.status !== "ACTIVE" ? "locked" : e.expiresAt && e.expiresAt < now ? "expired" : "active" })),
    assigned: assigned.filter((c) => !enr.some((e) => e.courseId === c.id && e.status === "ACTIVE")).map((c) => ({ ...c, status: "available_to_buy" })),
  });
}));

r.get("/courses/:id/learn", ah(async (req, res) => {
  const c = await prisma.course.findUnique({ where: { id: req.params.id }, include: courseInclude });
  if (!c || c.status !== "PUBLISHED") throw new HttpError(404, "Course not found");
  if (c.visibility === "SCHOOL") {
    const ok = req.user.schoolId && (await prisma.schoolCourse.findUnique({ where: { schoolId_courseId: { schoolId: req.user.schoolId, courseId: c.id } } }));
    if (!ok) throw new HttpError(403, "This course is not available to you");
  }
  const enr = await activeEnrollment(req.user.id, c.id);
  const o = outline(c, { withContent: true, unlocked: !!enr });
  const prog = await prisma.progress.findMany({ where: { studentId: req.user.id, courseId: c.id } });
  const pm = Object.fromEntries(prog.map((p) => [p.resourceId, { positionSec: p.positionSec, completed: p.completed, watchedSec: p.watchedSec }]));
  res.json({ course: o, enrolled: !!enr, expiresAt: enr?.expiresAt || null, progress: pm });
}));

async function assertResourceAccess(req, resourceId) {
  const res = await prisma.resource.findUnique({ where: { id: resourceId }, include: { topic: { include: { chapter: true } } } });
  if (!res) throw new HttpError(404, "Resource not found");
  const courseId = res.topic.chapter.courseId;
  const enr = await activeEnrollment(req.user.id, courseId);
  if (!enr && !res.topic.isFreePreview) throw new HttpError(403, "Enrol in this course to access this lesson");
  return { res, courseId };
}

// Periodic progress save from the player (every ~10s and on pause/exit)
r.post("/progress", ah(async (req, res) => {
  const b = validate(z.object({ resourceId: z.string(), positionSec: z.number().min(0), watchedDeltaSec: z.number().min(0).max(60).default(0), durationSec: z.number().min(0).optional(), markComplete: z.boolean().optional() }), req.body);
  const { res: resource, courseId } = await assertResourceAccess(req, b.resourceId);
  const prev = await prisma.progress.findUnique({ where: { studentId_resourceId: { studentId: req.user.id, resourceId: b.resourceId } } });
  const watched = (prev?.watchedSec || 0) + Math.round(b.watchedDeltaSec);
  const duration = resource.durationSec || b.durationSec || 0;
  let completed = prev?.completed || false;
  if (resource.type === "VIDEO" && duration > 0 && watched >= duration * COMPLETE_AT) completed = true;
  if (resource.type === "PDF" && b.markComplete) completed = true;
  const p = await prisma.progress.upsert({
    where: { studentId_resourceId: { studentId: req.user.id, resourceId: b.resourceId } },
    create: { studentId: req.user.id, resourceId: b.resourceId, courseId, positionSec: Math.round(b.positionSec), watchedSec: watched, completed },
    update: { positionSec: Math.round(b.positionSec), watchedSec: watched, completed },
  });
  res.json({ completed: p.completed, watchedSec: p.watchedSec, positionSec: p.positionSec });
}));

// Quiz / practice submission — evaluated server-side
r.post("/quiz/:resourceId/submit", ah(async (req, res) => {
  const b = validate(z.object({ answers: z.record(z.any()), timedOut: z.boolean().default(false) }), req.body);
  const { res: resource, courseId } = await assertResourceAccess(req, req.params.resourceId);
  if (!["QUIZ", "PRACTICE"].includes(resource.type)) throw new HttpError(422, "Not an assessment");
  const quiz = resource.quiz || { questions: [] };
  const prevAttempts = await prisma.quizAttempt.count({ where: { studentId: req.user.id, resourceId: resource.id } });
  if (quiz.maxAttempts && prevAttempts >= quiz.maxAttempts) throw new HttpError(409, "No attempts left for this quiz");
  let score = 0; let total = 0;
  const results = quiz.questions.map((q) => {
    const marks = q.marks || 1; total += marks;
    const given = b.answers[q.id];
    let correct;
    if (q.type === "MULTI") correct = Array.isArray(given) && [...given].sort().join() === [...q.correct].sort().join();
    else correct = given !== undefined && String(given) === String(q.correct);
    if (correct) score += marks; else if (given !== undefined && q.negative) score -= q.negative;
    return { id: q.id, correct, given: given ?? null, answer: q.correct, explanation: q.explanation || null };
  });
  score = Math.max(0, score);
  const attempt = await prisma.quizAttempt.create({ data: { studentId: req.user.id, resourceId: resource.id, courseId, kind: resource.type === "QUIZ" ? "CHAPTER_QUIZ" : "PRACTICE", score, total, answers: b.answers } });
  await prisma.progress.upsert({
    where: { studentId_resourceId: { studentId: req.user.id, resourceId: resource.id } },
    create: { studentId: req.user.id, resourceId: resource.id, courseId, completed: true },
    update: { completed: true },
  });
  res.json({ attemptId: attempt.id, score, total, accuracy: total ? Math.round((score / total) * 100) : 0, passed: quiz.passMark ? score >= quiz.passMark : true, results, timedOut: b.timedOut });
}));
r.get("/quiz-history", ah(async (req, res) => {
  const a = await prisma.quizAttempt.findMany({ where: { studentId: req.user.id }, orderBy: { createdAt: "desc" }, take: 50 });
  const titles = await prisma.resource.findMany({ where: { id: { in: a.map((x) => x.resourceId) } }, select: { id: true, title: true } });
  res.json(a.map((x) => ({ ...x, title: titles.find((t) => t.id === x.resourceId)?.title, answers: undefined })));
}));

// ---------- Commerce ----------
async function purchasableCourse(req, courseId) {
  const c = await prisma.course.findUnique({ where: { id: courseId } });
  if (!c || c.status !== "PUBLISHED") throw new HttpError(404, "Course not found");
  if (c.visibility === "SCHOOL") {
    const ok = req.user.schoolId && (await prisma.schoolCourse.findUnique({ where: { schoolId_courseId: { schoolId: req.user.schoolId, courseId } } }));
    if (!ok) throw new HttpError(403, "This course is only available to selected schools");
  }
  if (await activeEnrollment(req.user.id, courseId)) throw new HttpError(409, "You already have access to this course");
  return c;
}

r.post("/checkout/quote", ah(async (req, res) => {
  const b = validate(z.object({ courseId: z.string(), couponCode: z.string().optional().nullable() }), req.body);
  const c = await purchasableCourse(req, b.courseId);
  res.json(await pay.priceQuote(c, b.couponCode, req.user.id));
}));

r.post("/enroll-free", ah(async (req, res) => {
  const { courseId } = validate(z.object({ courseId: z.string() }), req.body);
  const c = await purchasableCourse(req, courseId);
  if (!c.isFree) throw new HttpError(402, "This course requires payment");
  await prisma.enrollment.upsert({ where: { studentId_courseId: { studentId: req.user.id, courseId } }, create: { studentId: req.user.id, courseId, source: "FREE", expiresAt: expiryFor(c) }, update: { status: "ACTIVE", source: "FREE", expiresAt: expiryFor(c) } });
  await notify([req.user.id], "Enrolled", `You are enrolled in "${c.title}".`);
  res.json({ ok: true });
}));

r.post("/orders", ah(async (req, res) => {
  const b = validate(z.object({ courseId: z.string(), couponCode: z.string().optional().nullable() }), req.body);
  const c = await purchasableCourse(req, b.courseId);
  if (c.isFree) throw new HttpError(422, "Free course — use free enrolment");
  const q = await pay.priceQuote(c, b.couponCode, req.user.id);
  const number = `AES${Date.now().toString().slice(-9)}`;
  const g = await pay.createGatewayOrder(q.total * 100, number);
  const order = await prisma.order.create({ data: { number, studentId: req.user.id, courseId: c.id, courseTitle: c.title, listAmount: q.listAmount, discount: q.discount, taxable: q.taxable, gst: q.gst, total: q.total, couponCode: q.couponCode, razorpayOrderId: g.id, timeline: [{ at: new Date().toISOString(), status: "CREATED", note: "Order created" }] } });
  res.status(201).json({ orderId: order.id, number, razorpayOrderId: g.id, amount: q.total * 100, currency: "INR", keyId: process.env.RAZORPAY_KEY_ID || "rzp_test_SIMULATED", simulated: pay.simulated(), quote: q, prefill: { name: req.user.name, email: req.user.email, contact: req.user.mobile } });
}));

// SIMULATED gateway only: plays the role of Razorpay Checkout and returns a signed payment response.
r.post("/payments/simulate", ah(async (req, res) => {
  if (!pay.simulated()) throw new HttpError(404, "Not available in live mode");
  const b = validate(z.object({ razorpayOrderId: z.string(), method: z.string(), outcome: z.enum(["success", "failure"]) }), req.body);
  const order = await prisma.order.findFirst({ where: { razorpayOrderId: b.razorpayOrderId, studentId: req.user.id } });
  if (!order) throw new HttpError(404, "Order not found");
  if (b.outcome === "failure") {
    await prisma.order.update({ where: { id: order.id }, data: { status: "FAILED", method: b.method, timeline: [...order.timeline, { at: new Date().toISOString(), status: "FAILED", note: "Payment declined (simulated)" }] } });
    return res.json({ error: { code: "BAD_REQUEST_ERROR", description: "Payment failed. No money was deducted." } });
  }
  const paymentId = `pay_SIM${require("crypto").randomBytes(7).toString("hex")}`;
  res.json({ razorpay_order_id: order.razorpayOrderId, razorpay_payment_id: paymentId, razorpay_signature: pay.sign(order.razorpayOrderId, paymentId), method: b.method });
}));

// Server-side signature verification → idempotent activation
r.post("/payments/verify", ah(async (req, res) => {
  const b = validate(z.object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string(), method: z.string().optional() }), req.body);
  const order = await prisma.order.findFirst({ where: { razorpayOrderId: b.razorpay_order_id, studentId: req.user.id } });
  if (!order) throw new HttpError(404, "Order not found");
  if (!pay.verifySignature(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature)) {
    await prisma.order.update({ where: { id: order.id }, data: { status: "FAILED", timeline: [...order.timeline, { at: new Date().toISOString(), status: "FAILED", note: "Signature verification failed" }] } });
    throw new HttpError(400, "Payment verification failed");
  }
  const r2 = await pay.markOrderPaid(b.razorpay_order_id, b.razorpay_payment_id, b.method || "online", "checkout signature");
  res.json({ ok: true, orderId: r2.order.id, invoiceNo: r2.order.invoiceNo, alreadyProcessed: r2.alreadyProcessed });
}));

r.get("/orders", ah(async (req, res) => {
  res.json(await prisma.order.findMany({ where: { studentId: req.user.id }, orderBy: { createdAt: "desc" }, select: { id: true, number: true, courseTitle: true, total: true, status: true, invoiceNo: true, createdAt: true, paidAt: true, method: true } }));
}));
r.get("/orders/:id/invoice", ah(async (req, res) => {
  const o = await prisma.order.findFirst({ where: { id: req.params.id, studentId: req.user.id, status: "PAID" } });
  if (!o) throw new HttpError(404, "Invoice not available");
  res.json({ ...o, seller: { name: "Apna E-School Pvt. Ltd.", address: "Pune, Maharashtra 411001", gstin: "27AAAAA0000A1Z5 (sample)", sac: "999293", stateCode: "27" }, buyer: { name: req.user.name, email: req.user.email, mobile: req.user.mobile }, gstRate: Number(process.env.GST_RATE || 18) });
}));

// ---------- Notifications / announcements / profile ----------
r.get("/notifications", ah(async (req, res) => res.json(await prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: "desc" }, take: 100 }))));
r.post("/notifications/read-all", ah(async (req, res) => { await prisma.notification.updateMany({ where: { userId: req.user.id, read: false }, data: { read: true } }); res.json({ ok: true }); }));

r.patch("/profile", ah(async (req, res) => {
  const b = validate(z.object({ name: z.string().min(2).max(100).optional(), guardianName: z.string().max(100).optional().nullable(), guardianMobile: z.string().regex(/^[6-9]\d{9}$/).optional().nullable().or(z.literal("")) }), req.body);
  await prisma.user.update({ where: { id: req.user.id }, data: b });
  await audit(req, "student.profile_update", "user", req.user.id);
  res.json({ ok: true });
}));

module.exports = { router: r };
