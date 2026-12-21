// Student portal — own data only. Paid content unlocks only through an active enrollment.
const express = require("express");
const { z } = require("zod");
const prisma = require("../lib/prisma");
const { ah, validate, HttpError } = require("../lib/http");
const { authenticate, requireRole } = require("../lib/auth");
const { activeEnrollment, assignedCourseIds, audit, notify, expiryFor } = require("../lib/services");
const crypto = require("crypto");
const { studentProgress, courseTree, mergeRanges, sumRanges } = require("../lib/progress");
const storage = require("../lib/storage");
const { outline, courseInclude } = require("../lib/curriculum");
const pay = require("../lib/payments");

const r = express.Router();
r.use(authenticate, requireRole("STUDENT"));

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
  enr.forEach((e) => { const pc = prog.perCourse[e.courseId]; if (!pc) return; const s = (subjects[e.course.subject] ||= { score: 0, total: 0 }); s.score += pc.pct * pc.total; s.total += pc.total; });
  const cls = me.classId ? await prisma.academicClass.findUnique({ where: { id: me.classId }, include: { sections: { where: { id: me.sectionId || "" } } } }) : null;
  res.json({
    profile: { name: me.name, className: cls ? `${cls.name}${cls.sections[0] ? " - " + cls.sections[0].name : ""}` : null, board: me.board, school: me.school?.displayName || null, independent: !me.schoolId },
    courses: enr.map((e) => ({ id: e.course.id, title: e.course.title, subject: e.course.subject, thumbnail: e.course.thumbnail, expiresAt: e.expiresAt, ...(prog.perCourse[e.courseId] || {}) })),
    continue: last ? { courseId: last.resource.topic.chapter.course.id, courseTitle: last.resource.topic.chapter.course.title, resourceId: last.resourceId, title: last.resource.title, positionSec: last.positionSec } : null,
    overall: prog.pct,
    subjects: Object.entries(subjects).map(([name, v]) => ({ name, pct: v.total ? Math.round(v.score / v.total) : 0 })),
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

async function learnableCourse(req, courseId) {
  const c = await prisma.course.findUnique({ where: { id: courseId }, include: courseInclude });
  if (!c || c.status !== "PUBLISHED") throw new HttpError(404, "Course not found");
  if (c.visibility === "SCHOOL") {
    const ok = req.user.schoolId && (await prisma.schoolCourse.findUnique({ where: { schoolId_courseId: { schoolId: req.user.schoolId, courseId: c.id } } }));
    if (!ok) throw new HttpError(403, "This course is not available to you");
  }
  return c;
}
async function progressPayload(studentId, c) {
  const rows = await prisma.progress.findMany({ where: { studentId, courseId: c.id } });
  return courseTree(c, rows);
}

r.get("/courses/:id/learn", ah(async (req, res) => {
  const c = await learnableCourse(req, req.params.id);
  const enr = await activeEnrollment(req.user.id, c.id);
  const o = outline(c, { withContent: true, unlocked: !!enr });
  res.json({ course: o, enrolled: !!enr, expiresAt: enr?.expiresAt || null, completionThreshold: c.completionThreshold, tree: await progressPayload(req.user.id, c) });
}));
r.get("/courses/:id/progress", ah(async (req, res) => {
  const c = await learnableCourse(req, req.params.id);
  res.json(await progressPayload(req.user.id, c));
}));

// Lesson access: live resource + active enrolment (or a free-preview topic). Never trusts the client.
async function assertResourceAccess(req, resourceId) {
  const res = await prisma.resource.findFirst({ where: { id: resourceId, deletedAt: null, topic: { deletedAt: null, chapter: { deletedAt: null } } }, include: { topic: { include: { chapter: { include: { course: true } } } } } });
  if (!res || res.topic.chapter.course.status !== "PUBLISHED") throw new HttpError(404, "Lesson not found");
  const course = res.topic.chapter.course;
  const enr = await activeEnrollment(req.user.id, course.id);
  if (!enr && !res.topic.isFreePreview) throw new HttpError(403, "Enrol in this course to access this lesson");
  return { res, courseId: course.id, course };
}

// Video source: signed S3 URL (4h, refreshed by the player on error), legacy file URL, or a sanitised embed.
r.get("/resources/:id/video", ah(async (req, res) => {
  const { res: r0 } = await assertResourceAccess(req, req.params.id);
  if (r0.type !== "VIDEO") throw new HttpError(422, "Not a video lesson");
  if (r0.source === "EMBED") return res.json({ kind: "embed", embedUrl: r0.embedUrl });
  if (r0.assetId) {
    const a = await prisma.mediaAsset.findUnique({ where: { id: r0.assetId } });
    if (!a) throw new HttpError(404, "This video is unavailable right now");
    return res.json({ kind: "file", url: await storage.signedUrl(a, { expiresIn: 4 * 3600 }), durationSec: r0.durationSec || a.durationSec });
  }
  if (!r0.url) throw new HttpError(404, "This video is unavailable right now");
  res.json({ kind: "file", url: r0.url, durationSec: r0.durationSec });
}));

// PDF bytes, same-origin. Viewing needs lesson access; downloading additionally needs the admin's per-PDF permission.
r.get("/resources/:id/file", ah(async (req, res) => {
  const { res: r0 } = await assertResourceAccess(req, req.params.id);
  if (r0.type !== "PDF") throw new HttpError(422, "Not a document");
  const download = req.query.download === "1";
  if (download && !r0.downloadable) throw new HttpError(403, "Downloading is not allowed for this document");
  const name = `${r0.title.replace(/[^\w -]/g, "").trim() || "notes"}.pdf`;
  if (r0.assetId) {
    const a = await prisma.mediaAsset.findUnique({ where: { id: r0.assetId } });
    if (!a) throw new HttpError(404, "This document is unavailable right now");
    return storage.streamAsset({ ...a, originalName: name }, res, { download });
  }
  if (!r0.url) throw new HttpError(404, "This document is unavailable right now");
  await storage.streamExternal(r0.url, name, res, { download });
}));

// Progress save. Videos send watched segments [[from,to]] (continuous playback only, never seeks); the server
// merges them into unique watched ranges inside a row-locked transaction, so retries/duplicates/out-of-order
// requests are harmless and completion can never be faked by seeking or re-watching.
const progressZ = z.object({
  resourceId: z.string(),
  positionSec: z.number().min(0).max(86400),
  durationSec: z.number().min(0).max(86400).optional().nullable(),
  segments: z.array(z.tuple([z.number().min(0), z.number().min(0)])).max(500).default([]),
  ended: z.boolean().optional(),
  markComplete: z.boolean().optional(),
  clientTs: z.number().optional(),
});
r.post("/progress", ah(async (req, res) => {
  const b = validate(progressZ, req.body);
  const { res: resource, courseId, course } = await assertResourceAccess(req, b.resourceId);
  if (resource.type === "QUIZ" || resource.type === "PRACTICE") throw new HttpError(422, "Quizzes complete on submission");
  const studentId = req.user.id;
  const clientAt = b.clientTs && Math.abs(b.clientTs - Date.now()) < 7 * 86400000 ? new Date(b.clientTs) : new Date();
  const threshold = (course.completionThreshold || 90) / 100;
  const out = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`INSERT INTO "Progress" ("id", "studentId", "resourceId", "courseId", "updatedAt") VALUES (${crypto.randomUUID()}, ${studentId}, ${resource.id}, ${courseId}, NOW()) ON CONFLICT ("studentId", "resourceId") DO NOTHING`;
    const [row] = await tx.$queryRaw`SELECT * FROM "Progress" WHERE "studentId" = ${studentId} AND "resourceId" = ${resource.id} FOR UPDATE`;
    const data = { topicId: resource.topicId, chapterId: resource.topic.chapterId, subjectId: resource.topic.chapter.subjectId };
    if (resource.type === "VIDEO") {
      const duration = Math.round(resource.durationSec || Math.max(row.durationSec || 0, b.durationSec || 0)) || null;
      const cap = duration ? duration + 1 : 86400;
      const segs = b.segments.map(([a, z2]) => [Math.min(a, cap), Math.min(z2, cap)]).filter(([a, z2]) => z2 > a && z2 - a <= 900);
      const ranges = mergeRanges([...(row.watchedRanges || []), ...segs]);
      const watched = Math.min(sumRanges(ranges), duration || Infinity);
      const ratio = duration ? watched / duration : 0;
      const completed = row.completed || (duration > 0 && ratio >= threshold);
      Object.assign(data, { watchedRanges: ranges, watchedSec: watched, durationSec: duration, pct: completed ? 100 : Math.min(99, Math.floor(ratio * 100)), completed });
      if (completed && !row.completed) data.completedAt = new Date();
    } else if (resource.type === "PDF") {
      const completed = row.completed || !!b.markComplete;
      Object.assign(data, { completed, pct: completed ? 100 : 0 });
      if (completed && !row.completed) data.completedAt = new Date();
    }
    // Only the newest client report may move the resume position (protects against out-of-order saves).
    if (!row.positionAt || clientAt >= row.positionAt) Object.assign(data, { positionSec: Math.round(b.positionSec), positionAt: clientAt });
    return tx.progress.update({ where: { id: row.id }, data });
  });
  res.json({ resourceId: out.resourceId, completed: out.completed, pct: out.pct, watchedSec: out.watchedSec, durationSec: out.durationSec, positionSec: out.positionSec, status: out.completed ? "COMPLETED" : "IN_PROGRESS", newlyCompleted: out.completed && out.completedAt && Date.now() - out.completedAt.getTime() < 3000 });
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
    create: { studentId: req.user.id, resourceId: resource.id, courseId, topicId: resource.topicId, chapterId: resource.topic.chapterId, subjectId: resource.topic.chapter.subjectId, completed: true, pct: 100, completedAt: new Date() },
    update: { completed: true, pct: 100 },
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
  const r2 = await pay.markOrderPaid(b.razorpay_order_id, b.razorpay_payment_id, b.method || "online", "checkout signature", { origin: req.headers.origin });
  res.json({ ok: true, orderId: r2.order.id, invoiceNo: r2.order.invoiceNo, alreadyProcessed: r2.alreadyProcessed, receiptEmailed: !!r2.receiptEmailed });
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
