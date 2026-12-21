const express = require("express");
const crypto = require("crypto");
const { z } = require("zod");
const prisma = require("../lib/prisma");
const { ah, validate, HttpError, paginate, maskEmail, maskMobile } = require("../lib/http");
const { authenticate, requirePerm, ADMIN_ROLES, RISKY_PAIRS, hashPassword } = require("../lib/auth");
const { audit, sanitizeEmbed, contrastWithWhite, expiryFor, notify } = require("../lib/services");
const cur = require("../lib/curriculum");
const mailer = require("../lib/mailer");
const { studentProgress } = require("../lib/progress");

const r = express.Router();
r.use(authenticate);

const RESERVED = ["admin", "www", "api", "app", "mail", "support", "help", "static", "cdn", "login", "apnaeschool", "test", "dev"];
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex colour");

async function schoolCode() {
  for (;;) {
    const code = `AES${crypto.randomInt(10000, 99999)}`;
    if (!(await prisma.school.findUnique({ where: { code } }))) return code;
  }
}

// ---------- Dashboard ----------
r.get("/dashboard", requirePerm("dashboard"), ah(async (req, res) => {
  const p = req.perms;
  const can = (x) => p.includes("*") || p.includes(x);
  const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
  const startMonth = new Date(startToday.getFullYear(), startToday.getMonth(), 1);
  const out = { cards: {}, queue: {}, charts: {} };
  if (can("schools")) {
    const g = await prisma.school.groupBy({ by: ["status"], _count: true });
    const m = Object.fromEntries(g.map((x) => [x.status, x._count]));
    out.cards.schools = { active: m.ACTIVE || 0, pending: (m.PENDING || 0) + (m.DRAFT || 0), suspended: m.SUSPENDED || 0 };
    out.queue.schoolsAwaiting = await prisma.school.findMany({ where: { status: { in: ["PENDING", "DRAFT"] } }, select: { id: true, displayName: true, status: true }, take: 5 });
    out.queue.signatureMissing = await prisma.school.findMany({ where: { signatureUrl: null, status: { not: "DEACTIVATED" } }, select: { id: true, displayName: true }, take: 5 });
    out.queue.leads = await prisma.lead.findMany({ where: { status: "NEW" }, orderBy: { createdAt: "desc" }, take: 5 });
  }
  const [schoolStudents, indStudents, teachers, enrolments] = await Promise.all([
    prisma.user.count({ where: { role: "STUDENT", schoolId: { not: null }, status: "ACTIVE" } }),
    prisma.user.count({ where: { role: "STUDENT", schoolId: null, status: "ACTIVE" } }),
    prisma.user.count({ where: { role: "TEACHER", status: "ACTIVE" } }),
    prisma.enrollment.count({ where: { status: "ACTIVE" } }),
  ]);
  out.cards.users = { schoolStudents, indStudents, teachers, enrolments };
  if (can("orders")) {
    const [today, month, failed] = await Promise.all([
      prisma.order.aggregate({ _sum: { total: true }, where: { status: "PAID", paidAt: { gte: startToday } } }),
      prisma.order.aggregate({ _sum: { total: true }, where: { status: "PAID", paidAt: { gte: startMonth } } }),
      prisma.order.count({ where: { status: "FAILED" } }),
    ]);
    out.cards.revenue = { today: today._sum.total || 0, month: month._sum.total || 0, failedPayments: failed, pendingRefunds: 0 };
    const since = new Date(Date.now() - 13 * 86400000); since.setHours(0, 0, 0, 0);
    const paid = await prisma.order.findMany({ where: { status: "PAID", paidAt: { gte: since } }, select: { total: true, paidAt: true } });
    const days = [...Array(14)].map((_, i) => { const d = new Date(since.getTime() + i * 86400000); return { date: d.toISOString().slice(0, 10), revenue: 0 }; });
    paid.forEach((o) => { const d = days.find((x) => x.date === o.paidAt.toISOString().slice(0, 10)); if (d) d.revenue += o.total; });
    out.charts.revenue = days;
  }
  if (can("courses")) {
    out.queue.coursesInReview = await prisma.course.findMany({ where: { status: "IN_REVIEW" }, select: { id: true, title: true }, take: 5 });
    const top = await prisma.enrollment.groupBy({ by: ["courseId"], _count: true, orderBy: { _count: { courseId: "desc" } }, take: 5 });
    const cs = await prisma.course.findMany({ where: { id: { in: top.map((t) => t.courseId) } }, select: { id: true, title: true } });
    out.charts.topCourses = top.map((t) => ({ title: cs.find((c) => c.id === t.courseId)?.title, count: t._count }));
  }
  const since = new Date(Date.now() - 13 * 86400000); since.setHours(0, 0, 0, 0);
  const regs = await prisma.user.findMany({ where: { role: "STUDENT", createdAt: { gte: since } }, select: { createdAt: true } });
  out.charts.registrations = [...Array(14)].map((_, i) => {
    const d = new Date(since.getTime() + i * 86400000).toISOString().slice(0, 10);
    return { date: d, count: regs.filter((x) => x.createdAt.toISOString().slice(0, 10) === d).length };
  });
  out.health = { api: "ok", database: "ok", paymentGateway: process.env.RAZORPAY_KEY_ID ? "live" : "simulated", email: "not configured (D-17)" };
  res.json(out);
}));

// ---------- Schools ----------
const schoolSchema = z.object({
  legalName: z.string().min(2).max(150),
  displayName: z.string().min(2).max(150),
  boards: z.array(z.string()).min(1, "Select at least one board"),
  medium: z.string().min(1),
  classFrom: z.number().int().min(1).max(12),
  classTo: z.number().int().min(1).max(12),
  address: z.string().min(3),
  state: z.string().min(2),
  district: z.string().min(2),
  pin: z.string().regex(/^\d{6}$/, "PIN must be 6 digits"),
  phone: z.string().regex(/^\d{10,12}$/, "Enter a valid phone"),
  email: z.string().email(),
  udise: z.string().regex(/^\d{11}$/, "UDISE must be 11 digits").optional().nullable().or(z.literal("")),
  schoolType: z.string().optional().nullable(),
  strength: z.number().int().positive().optional().nullable(),
  academicYear: z.string().regex(/^\d{4}-\d{2}$/, "Use format 2026-27"),
  subdomain: z.string().regex(/^[a-z0-9-]{3,32}$/, "3–32 lowercase letters, numbers or hyphens"),
  logoUrl: z.string().min(1, "Logo is required"),
  faviconUrl: z.string().optional().nullable(),
  bannerUrl: z.string().optional().nullable(),
  tagline: z.string().max(120).optional().nullable(),
  primaryColor: hex,
  secondaryColor: hex,
  accentColor: hex.optional().nullable().or(z.literal("")),
  signatureUrl: z.string().optional().nullable(),
  signatoryName: z.string().optional().nullable(),
  signatoryDesignation: z.string().optional().nullable(),
  requireApproval: z.boolean().default(true),
  allowSchoolCourses: z.boolean().default(false),
  allowPrincipalBranding: z.boolean().default(false),
  internalNotes: z.string().optional().nullable(),
});
const principalSchema = z.object({
  name: z.string().min(2).max(100),
  mobile: z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile"),
  email: z.string().email(),
});

r.get("/schools/subdomain-check", requirePerm("schools"), ah(async (req, res) => {
  const name = String(req.query.name || "").toLowerCase();
  if (!/^[a-z0-9-]{3,32}$/.test(name)) return res.json({ status: "Invalid" });
  if (RESERVED.includes(name)) return res.json({ status: "Reserved" });
  const taken = await prisma.school.findFirst({ where: { subdomain: name, NOT: req.query.exclude ? { id: String(req.query.exclude) } : undefined } });
  res.json({ status: taken ? "Taken" : "Available" });
}));

r.get("/schools", requirePerm("schools"), ah(async (req, res) => {
  const { q, status, state, board } = req.query;
  const where = {};
  if (status) where.status = status;
  if (state) where.state = state;
  if (board) where.boards = { has: board };
  if (q) where.OR = [{ displayName: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }, { district: { contains: q, mode: "insensitive" } }];
  const pg = paginate(req);
  const [items, total] = await Promise.all([
    prisma.school.findMany({ where, orderBy: { createdAt: "desc" }, skip: pg.skip, take: pg.take, include: { _count: { select: { members: true } } } }),
    prisma.school.count({ where }),
  ]);
  res.json({ items, total, page: pg.page, pageSize: pg.pageSize });
}));

r.post("/schools", requirePerm("schools"), ah(async (req, res) => {
  const s = validate(schoolSchema, req.body.school || {});
  const p = validate(principalSchema, req.body.principal || {});
  if (s.classTo < s.classFrom) throw new HttpError(422, "classTo: must be greater than or equal to classFrom");
  if (RESERVED.includes(s.subdomain)) throw new HttpError(422, "subdomain: this name is reserved");
  if (await prisma.school.findUnique({ where: { subdomain: s.subdomain } })) throw new HttpError(409, "Subdomain is already taken");
  if (s.udise && (await prisma.school.findUnique({ where: { udise: s.udise } }))) throw new HttpError(409, "A school with this UDISE already exists");
  if (await prisma.user.findFirst({ where: { OR: [{ email: p.email.toLowerCase() }, { mobile: p.mobile }] } })) throw new HttpError(409, "Principal email or mobile is already registered");
  const warnings = [];
  const sameName = await prisma.school.findFirst({ where: { displayName: { equals: s.displayName, mode: "insensitive" }, district: s.district } });
  if (sameName) warnings.push("A school with the same name exists in this district");
  if (contrastWithWhite(s.primaryColor) < 3) warnings.push("Primary colour has low contrast against white");
  const token = crypto.randomBytes(24).toString("hex");
  const school = await prisma.school.create({
    data: {
      ...s, udise: s.udise || null, accentColor: s.accentColor || null, code: await schoolCode(), status: "PENDING",
      signatoryName: s.signatoryName || p.name,
      members: { create: { name: p.name, email: p.email.toLowerCase(), mobile: p.mobile, role: "PRINCIPAL", status: "INVITED", inviteToken: token, inviteExpires: new Date(Date.now() + 7 * 86400000) } },
    },
  });
  await audit(req, "school.create", "school", school.id, null, { code: school.code, displayName: school.displayName, subdomain: school.subdomain });
  const mail = await mailer.sendInvite(req, { name: p.name, email: p.email, role: "PRINCIPAL" }, { token, schoolName: school.displayName, days: 7 });
  res.status(201).json({ school, warnings, inviteLink: `/activate?token=${token}`, emailSent: mail.sent, emailError: mail.error });
}));

r.get("/schools/:id", requirePerm("schools"), ah(async (req, res) => {
  const s = await prisma.school.findUnique({ where: { id: req.params.id }, include: { courses: { include: { course: { select: { id: true, title: true, code: true } } } } } });
  if (!s) throw new HttpError(404, "School not found");
  const [principals, counts, classes, activity] = await Promise.all([
    prisma.user.findMany({ where: { schoolId: s.id, role: "PRINCIPAL" }, select: { id: true, name: true, email: true, mobile: true, status: true, inviteExpires: true, lastLoginAt: true } }),
    prisma.user.groupBy({ by: ["role"], where: { schoolId: s.id }, _count: true }),
    prisma.academicClass.count({ where: { schoolId: s.id } }),
    prisma.auditLog.findMany({ where: { entity: "school", entityId: s.id }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  res.json({
    ...s,
    principals: principals.map((x) => ({ ...x, email: maskEmail(x.email), mobile: maskMobile(x.mobile) })),
    counts: { ...Object.fromEntries(counts.map((c) => [c.role, c._count])), classes },
    activity,
  });
}));

r.patch("/schools/:id", requirePerm("schools"), ah(async (req, res) => {
  const before = await prisma.school.findUnique({ where: { id: req.params.id } });
  if (!before) throw new HttpError(404, "School not found");
  const data = validate(schoolSchema.partial(), req.body);
  if (data.subdomain && data.subdomain !== before.subdomain) {
    if (RESERVED.includes(data.subdomain)) throw new HttpError(422, "subdomain: reserved");
    if (await prisma.school.findUnique({ where: { subdomain: data.subdomain } })) throw new HttpError(409, "Subdomain is already taken");
  }
  const s = await prisma.school.update({ where: { id: req.params.id }, data: { ...data, udise: data.udise === "" ? null : data.udise, accentColor: data.accentColor === "" ? null : data.accentColor } });
  const changed = Object.keys(data).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(s[k]));
  await audit(req, "school.update", "school", s.id, Object.fromEntries(changed.map((k) => [k, before[k]])), Object.fromEntries(changed.map((k) => [k, s[k]])));
  res.json(s);
}));

r.post("/schools/:id/status", requirePerm("schools"), ah(async (req, res) => {
  const body = validate(z.object({ status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]), reason: z.string().optional() }), req.body);
  if (body.status === "SUSPENDED" && !body.reason?.trim()) throw new HttpError(422, "reason: suspension requires a reason");
  const before = await prisma.school.findUnique({ where: { id: req.params.id } });
  if (!before) throw new HttpError(404, "School not found");
  const s = await prisma.school.update({ where: { id: before.id }, data: { status: body.status, suspendReason: body.status === "SUSPENDED" ? body.reason : null } });
  if (body.status !== "ACTIVE") {
    // End staff sessions immediately; students keep access to courses they bought (enrolments untouched).
    const staff = await prisma.user.findMany({ where: { schoolId: s.id, role: { in: ["PRINCIPAL", "TEACHER"] } }, select: { id: true } });
    await prisma.session.updateMany({ where: { userId: { in: staff.map((x) => x.id) }, revokedAt: null }, data: { revokedAt: new Date() } });
  }
  await audit(req, `school.status.${body.status.toLowerCase()}`, "school", s.id, { status: before.status }, { status: s.status, reason: body.reason });
  res.json(s);
}));

r.get("/schools/:id/impact", requirePerm("schools"), ah(async (req, res) => {
  const g = await prisma.user.groupBy({ by: ["role"], where: { schoolId: req.params.id }, _count: true });
  res.json(Object.fromEntries(g.map((x) => [x.role, x._count])));
}));

r.post("/schools/:id/principal/resend", requirePerm("schools"), ah(async (req, res) => {
  const pr = await prisma.user.findFirst({ where: { schoolId: req.params.id, role: "PRINCIPAL", status: "INVITED" } });
  if (!pr) throw new HttpError(404, "No pending Principal invitation");
  const token = crypto.randomBytes(24).toString("hex");
  await prisma.user.update({ where: { id: pr.id }, data: { inviteToken: token, inviteExpires: new Date(Date.now() + 7 * 86400000) } });
  await audit(req, "school.principal_invite_resent", "school", req.params.id);
  const school = await prisma.school.findUnique({ where: { id: req.params.id }, select: { displayName: true } });
  const mail = await mailer.sendInvite(req, pr, { token, schoolName: school?.displayName, days: 7 });
  res.json({ inviteLink: `/activate?token=${token}`, emailSent: mail.sent, emailError: mail.error });
}));

// Change Principal: old one deactivated & retained; new signature required before certificates.
r.post("/schools/:id/principal", requirePerm("schools"), ah(async (req, res) => {
  const p = validate(principalSchema, req.body);
  if (await prisma.user.findFirst({ where: { OR: [{ email: p.email.toLowerCase() }, { mobile: p.mobile }] } })) throw new HttpError(409, "Email or mobile already registered");
  const old = await prisma.user.findMany({ where: { schoolId: req.params.id, role: "PRINCIPAL", status: { in: ["ACTIVE", "INVITED"] } } });
  await prisma.user.updateMany({ where: { id: { in: old.map((o) => o.id) } }, data: { status: "INACTIVE" } });
  await prisma.session.updateMany({ where: { userId: { in: old.map((o) => o.id) } }, data: { revokedAt: new Date() } });
  const token = crypto.randomBytes(24).toString("hex");
  const np = await prisma.user.create({ data: { name: p.name, email: p.email.toLowerCase(), mobile: p.mobile, role: "PRINCIPAL", status: "INVITED", schoolId: req.params.id, inviteToken: token, inviteExpires: new Date(Date.now() + 7 * 86400000) } });
  await prisma.school.update({ where: { id: req.params.id }, data: { signatureUrl: null, signatoryName: p.name, signatoryDesignation: "Principal" } });
  await audit(req, "school.principal_changed", "school", req.params.id, { principals: old.map((o) => o.name) }, { principal: np.name });
  const school = await prisma.school.findUnique({ where: { id: req.params.id }, select: { displayName: true } });
  const mail = await mailer.sendInvite(req, np, { token, schoolName: school?.displayName, days: 7 });
  res.json({ inviteLink: `/activate?token=${token}`, emailSent: mail.sent, emailError: mail.error });
}));

r.put("/schools/:id/courses", requirePerm("schools"), ah(async (req, res) => {
  const { courseIds } = validate(z.object({ courseIds: z.array(z.string()) }), req.body);
  await prisma.$transaction([
    prisma.schoolCourse.deleteMany({ where: { schoolId: req.params.id, courseId: { notIn: courseIds } } }),
    ...courseIds.map((courseId) => prisma.schoolCourse.upsert({ where: { schoolId_courseId: { schoolId: req.params.id, courseId } }, create: { schoolId: req.params.id, courseId }, update: {} })),
  ]);
  await audit(req, "school.courses_updated", "school", req.params.id, null, { courseIds });
  res.json({ ok: true });
}));

// ---------- Master data ----------
r.get("/master", requirePerm("dashboard"), ah(async (req, res) => {
  res.json(await prisma.masterData.findMany({ where: req.query.type ? { type: String(req.query.type) } : {}, orderBy: [{ type: "asc" }, { sortOrder: "asc" }] }));
}));
r.post("/master", requirePerm("master"), ah(async (req, res) => {
  const body = validate(z.object({ type: z.enum(["BOARD", "MEDIUM", "CLASS", "SUBJECT", "EXAM", "LANGUAGE", "STREAM", "STATE"]), name: z.string().trim().min(1).max(80), grade: z.number().int().min(0).max(20).optional().nullable() }), req.body);
  if (body.type === "CLASS" && body.grade == null) throw new HttpError(422, "grade: enter the class number (e.g. 10)");
  if (body.type !== "CLASS") delete body.grade;
  if (await prisma.masterData.findUnique({ where: { type_name: { type: body.type, name: body.name } } })) throw new HttpError(409, `${body.name} already exists`);
  const count = await prisma.masterData.count({ where: { type: body.type } });
  const m = await prisma.masterData.create({ data: { ...body, sortOrder: body.type === "CLASS" ? body.grade : count } });
  await audit(req, "master.create", "master", m.id, null, body);
  res.status(201).json(m);
}));
r.patch("/master/:id", requirePerm("master"), ah(async (req, res) => {
  const body = validate(z.object({ name: z.string().trim().min(1).optional(), active: z.boolean().optional(), sortOrder: z.number().int().optional() }), req.body);
  const m = await prisma.masterData.update({ where: { id: req.params.id }, data: body });
  await audit(req, "master.update", "master", m.id, null, body);
  res.json(m);
}));
// Board -> Medium -> Class combinations
r.get("/curriculum-map", requirePerm("dashboard"), ah(async (_req, res) => res.json(await cur.curriculumOptions({ activeOnly: false }))));
r.put("/curriculum-map", requirePerm("master"), ah(async (req, res) => {
  const b = validate(z.object({ boardId: z.string(), mediumId: z.string(), classIds: z.array(z.string()).max(50) }), req.body);
  const md = await prisma.masterData.findMany({ where: { id: { in: [b.boardId, b.mediumId, ...b.classIds] } } });
  const t = (id) => md.find((m) => m.id === id)?.type;
  if (t(b.boardId) !== "BOARD" || t(b.mediumId) !== "MEDIUM" || b.classIds.some((c) => t(c) !== "CLASS")) throw new HttpError(422, "Invalid board, medium or class");
  await prisma.$transaction([
    prisma.curriculumMap.deleteMany({ where: { boardId: b.boardId, mediumId: b.mediumId, classId: { notIn: b.classIds } } }),
    prisma.curriculumMap.createMany({ data: b.classIds.map((classId) => ({ boardId: b.boardId, mediumId: b.mediumId, classId })), skipDuplicates: true }),
  ]);
  await audit(req, "master.curriculum_map", "master", b.boardId, null, b);
  res.json({ ok: true });
}));

// ---------- Email (SMTP) ----------
r.get("/email/status", requirePerm("admins"), ah(async (_req, res) => {
  const recent = await prisma.emailLog.findMany({ orderBy: { createdAt: "desc" }, take: 20, select: { id: true, template: true, to: true, subject: true, status: true, error: true, createdAt: true } });
  res.json({ configured: mailer.configured(), fromName: process.env.EMAIL_FROM_NAME || "Apna E-School", fromAddress: process.env.EMAIL_USER || null, recent: recent.map((x) => ({ ...x, to: maskEmail(x.to) })) });
}));
r.post("/email/test", requirePerm("admins"), ah(async (req, res) => {
  const v = await mailer.verify();
  if (!v.ok) throw new HttpError(503, v.error);
  const r0 = await mailer.sendEmail({ to: req.user.email, ...mailer.templates.test() });
  if (!r0.sent) throw new HttpError(502, r0.error);
  await audit(req, "email.test_sent", "user", req.user.id);
  res.json({ ok: true, to: maskEmail(req.user.email) });
}));

// ---------- Courses ----------
// Admins edit a draft document; students only ever see the live rows. "Update" applies the draft in a transaction.
const slugify = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const listSelect = { id: true, title: true, code: true, slug: true, board: true, medium: true, classes: true, subject: true, thumbnail: true, listPrice: true, offerPrice: true, isFree: true, visibility: true, status: true, draftUpdatedAt: true, updatedAt: true };

r.get("/courses", requirePerm("courses"), ah(async (req, res) => {
  const where = {};
  if (req.query.status) where.status = req.query.status;
  if (req.query.q) where.title = { contains: String(req.query.q), mode: "insensitive" };
  const rows = await prisma.course.findMany({ where, orderBy: { updatedAt: "desc" }, select: { ...listSelect, _count: { select: { enrollments: true, chapters: { where: cur.LIVE }, subjects: { where: cur.LIVE } } } } });
  res.json(rows.map((c) => ({ ...c, hasPendingUpdates: !!c.draftUpdatedAt })));
}));
r.get("/courses/options", requirePerm("schools"), ah(async (_req, res) => {
  res.json(await prisma.course.findMany({ where: { status: "PUBLISHED" }, select: { id: true, title: true, code: true, visibility: true } }));
}));
r.get("/curriculum/options", requirePerm("courses"), ah(async (_req, res) => res.json(await cur.curriculumOptions())));

r.post("/courses", requirePerm("courses"), ah(async (req, res) => {
  const doc = cur.parseDoc({ details: req.body?.details, subjects: (req.body?.subjects || []).map((s) => ({ name: s.name, chapters: [] })) });
  const errors = await cur.validateForApply(doc);
  if (errors.length) throw new HttpError(422, errors[0], errors.map((m) => ({ item: m, ok: false })));
  let slug = slugify(doc.details.title);
  if (await prisma.course.findUnique({ where: { slug } })) slug = `${slug}-${crypto.randomInt(100, 999)}`;
  const c = await prisma.course.create({ data: { slug, code: `C${crypto.randomInt(10000, 99999)}`, title: doc.details.title, description: doc.details.description, board: doc.details.board, classes: doc.details.classes, subject: doc.subjects[0].name, status: "DRAFT" } });
  await cur.applyDoc(c.id, doc, "DRAFT");
  await audit(req, "course.create", "course", c.id, null, { title: c.title });
  res.status(201).json({ id: c.id });
}));

async function loadCourse(id) {
  const c = await prisma.course.findUnique({ where: { id }, include: cur.courseInclude });
  if (!c) throw new HttpError(404, "Course not found");
  return c;
}
r.get("/courses/:id", requirePerm("courses"), ah(async (req, res) => {
  const c = await loadCourse(req.params.id);
  const enrollments = await prisma.enrollment.findMany({ where: { courseId: c.id }, include: { student: { select: { name: true, email: true } } }, orderBy: { startAt: "desc" } });
  const prog = await studentProgress(enrollments.map((e) => e.studentId), c.id);
  res.json({
    id: c.id, code: c.code, slug: c.slug, status: c.status, updatedAt: c.updatedAt,
    live: cur.docFromCourse(c), draft: c.draft, draftVersion: c.draftVersion, draftUpdatedAt: c.draftUpdatedAt, draftUpdatedBy: c.draftUpdatedBy,
    checklist: cur.publishChecklist(cur.docFromCourse(c)),
    enrollments: enrollments.map((e) => ({ ...e, student: { name: e.student.name, email: maskEmail(e.student.email) }, progress: prog[e.studentId]?.perCourse[c.id] || { pct: 0, done: 0, total: 0, status: "NOT_STARTED" } })),
  });
}));

// Save pending updates (optimistic lock on draftVersion so two admins can't silently overwrite each other)
r.put("/courses/:id/draft", requirePerm("courses"), ah(async (req, res) => {
  const baseVersion = Number(req.body?.baseVersion);
  const doc = cur.parseDoc(req.body?.doc);
  const now = new Date();
  const u = await prisma.course.updateMany({ where: { id: req.params.id, draftVersion: baseVersion }, data: { draft: doc, draftVersion: { increment: 1 }, draftUpdatedAt: now, draftUpdatedBy: req.user.name } });
  if (!u.count) throw new HttpError(409, "This course was changed by someone else. Reload to see the latest version.");
  await audit(req, "course.draft_saved", "course", req.params.id);
  res.json({ draftVersion: baseVersion + 1, draftUpdatedAt: now });
}));
r.delete("/courses/:id/draft", requirePerm("courses"), ah(async (req, res) => {
  const baseVersion = Number(req.query.baseVersion);
  const u = await prisma.course.updateMany({ where: { id: req.params.id, draftVersion: baseVersion }, data: { draft: null, draftVersion: { increment: 1 }, draftUpdatedAt: null, draftUpdatedBy: null } });
  if (!u.count) throw new HttpError(409, "This course was changed by someone else. Reload to see the latest version.");
  await audit(req, "course.draft_discarded", "course", req.params.id);
  res.json({ draftVersion: baseVersion + 1 });
}));
// Explicit "Update": the only path that changes what students see.
r.post("/courses/:id/apply", requirePerm("courses"), ah(async (req, res) => {
  const baseVersion = Number(req.body?.baseVersion);
  const c = await loadCourse(req.params.id);
  if (c.draftVersion !== baseVersion) throw new HttpError(409, "This course was changed by someone else. Reload to see the latest version.");
  if (!c.draft) throw new HttpError(422, "There are no pending updates to apply");
  const doc = cur.parseDoc(c.draft);
  const before = { title: c.title, list: c.listPrice, offer: c.offerPrice, isFree: c.isFree };
  const u = await cur.applyDoc(c.id, doc, c.status);
  await audit(req, "course.update_applied", "course", c.id, before, { title: u.title, list: u.listPrice, offer: u.offerPrice, isFree: u.isFree });
  if (before.list !== u.listPrice || before.offer !== u.offerPrice) await audit(req, "course.price_change", "course", c.id, { list: before.list, offer: before.offer }, { list: u.listPrice, offer: u.offerPrice });
  res.json({ ok: true, draftVersion: u.draftVersion });
}));

// Student-facing preview of the live course or the pending draft (admin only; nothing is tracked).
r.get("/courses/:id/preview", requirePerm("courses"), ah(async (req, res) => {
  const c = await loadCourse(req.params.id);
  const useDraft = req.query.source === "draft" && c.draft;
  const doc = useDraft ? cur.parseDoc(c.draft) : cur.docFromCourse(c);
  const d = doc.details;
  const mapRes = (x, i) => ({ id: x.id || `new-${i}-${x.title}`, type: x.type, title: x.title, durationSec: x.durationSec, source: x.source, downloadable: x.downloadable, assetId: x.assetId || null, url: x.assetId ? null : x.url, embedUrl: x.type === "VIDEO" && x.source === "EMBED" ? sanitizeEmbed(x.embedUrl) : null, quiz: cur.stripAnswers(x.quiz) });
  let n = 0;
  const mapTopic = (t) => ({ id: t.id || `t${n++}`, title: t.title, isFreePreview: t.isFreePreview, locked: false, resources: t.resources.map(mapRes), subtopics: t.subtopics.map(mapTopic) });
  const subjects = doc.subjects.map((s, si) => ({ id: s.id || `s${si}`, name: s.name, chapters: s.chapters.map((ch, ci) => ({ id: ch.id || `c${si}-${ci}`, title: ch.title, objectives: ch.objectives, topics: ch.topics.map(mapTopic) })) }));
  res.json({ source: useDraft ? "draft" : "live", course: { id: c.id, slug: c.slug, code: c.code, status: c.status, ...d, thumbnail: d.thumbnailAssetId ? cur.thumbUrl(d.thumbnailAssetId) : d.thumbnail, subject: doc.subjects[0]?.name, subjects, chapters: subjects.flatMap((s) => s.chapters) } });
}));

r.post("/courses/:id/status", requirePerm("courses"), ah(async (req, res) => {
  const { status } = validate(z.object({ status: z.enum(["DRAFT", "IN_REVIEW", "PUBLISHED", "UNPUBLISHED", "ARCHIVED"]) }), req.body);
  const c = await loadCourse(req.params.id);
  if (status === "PUBLISHED") {
    const checklist = cur.publishChecklist(cur.docFromCourse(c));
    const failed = checklist.filter((x) => !x.ok);
    if (failed.length) throw new HttpError(422, `Publish checklist failed: ${failed.map((f) => f.item).join(", ")}`, checklist);
  }
  const u = await prisma.course.update({ where: { id: c.id }, data: { status }, select: { id: true, status: true } });
  await audit(req, `course.status.${status.toLowerCase()}`, "course", c.id, { status: c.status }, { status });
  res.json(u);
}));

// Enrolment admin: grant / extend / remove — reason mandatory, audited
r.post("/courses/:id/enrollments", requirePerm("courses"), ah(async (req, res) => {
  const b = validate(z.object({ identifier: z.string().min(3), reason: z.string().min(3, "Reason is required") }), req.body);
  const st = await prisma.user.findFirst({ where: { role: "STUDENT", OR: [{ email: b.identifier.toLowerCase() }, { mobile: b.identifier }] } });
  if (!st) throw new HttpError(404, "Student not found");
  const course = await prisma.course.findUnique({ where: { id: req.params.id } });
  const e = await prisma.enrollment.upsert({
    where: { studentId_courseId: { studentId: st.id, courseId: course.id } },
    create: { studentId: st.id, courseId: course.id, source: "ADMIN_GRANT", reason: b.reason, expiresAt: expiryFor(course) },
    update: { status: "ACTIVE", reason: b.reason, expiresAt: expiryFor(course) },
  });
  await audit(req, "enrollment.admin_grant", "course", course.id, null, { student: st.id, reason: b.reason });
  await notify([st.id], "Course access granted", `You now have access to "${course.title}".`);
  res.json(e);
}));
r.patch("/enrollments/:id", requirePerm("courses"), ah(async (req, res) => {
  const b = validate(z.object({ action: z.enum(["extend", "remove"]), days: z.number().int().positive().optional(), reason: z.string().min(3, "Reason is required") }), req.body);
  const before = await prisma.enrollment.findUnique({ where: { id: req.params.id } });
  if (!before) throw new HttpError(404, "Enrollment not found");
  const data = b.action === "remove" ? { status: "REVOKED", reason: b.reason }
    : { expiresAt: new Date(Math.max(Date.now(), (before.expiresAt || new Date()).getTime()) + (b.days || 30) * 86400000), reason: b.reason, status: "ACTIVE" };
  const e = await prisma.enrollment.update({ where: { id: before.id }, data });
  await audit(req, `enrollment.${b.action}`, "enrollment", e.id, { status: before.status, expiresAt: before.expiresAt }, { status: e.status, expiresAt: e.expiresAt, reason: b.reason });
  res.json(e);
}));

// ---------- Users (masked by default; reveal is logged) ----------
r.get("/users", requirePerm("users"), ah(async (req, res) => {
  const { q, role, status, schoolId } = req.query;
  const where = { role: role ? String(role) : { not: "ADMIN" } };
  if (status) where.status = status;
  if (schoolId === "none") where.schoolId = null; else if (schoolId) where.schoolId = schoolId;
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { mobile: { contains: q } }, { id: q }];
  const pg = paginate(req);
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, skip: pg.skip, take: pg.take, orderBy: { createdAt: "desc" }, select: { id: true, name: true, email: true, mobile: true, role: true, status: true, createdAt: true, lastLoginAt: true, school: { select: { displayName: true } } } }),
    prisma.user.count({ where }),
  ]);
  res.json({ items: items.map((u) => ({ ...u, email: maskEmail(u.email), mobile: maskMobile(u.mobile) })), total, page: pg.page, pageSize: pg.pageSize });
}));
r.post("/users/:id/reveal", requirePerm("users"), ah(async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.params.id }, select: { email: true, mobile: true } });
  await audit(req, "user.reveal_personal_data", "user", req.params.id);
  res.json(u);
}));
r.post("/users/:id/status", requirePerm("users"), ah(async (req, res) => {
  const { status } = validate(z.object({ status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]) }), req.body);
  const u = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!u || u.role === "ADMIN") throw new HttpError(404, "User not found");
  await prisma.user.update({ where: { id: u.id }, data: { status, failedLogins: 0, lockedUntil: null } });
  if (status !== "ACTIVE") await prisma.session.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(req, `user.status.${status.toLowerCase()}`, "user", u.id, { status: u.status }, { status });
  res.json({ ok: true });
}));

// ---------- Orders & coupons ----------
r.get("/orders", requirePerm("orders.read"), ah(async (req, res) => {
  const { status, q } = req.query;
  const where = {};
  if (status) where.status = status;
  if (q) where.OR = [{ number: { contains: q } }, { razorpayOrderId: { contains: q } }, { razorpayPaymentId: { contains: q } }];
  const pg = paginate(req);
  const [items, total, sum] = await Promise.all([
    prisma.order.findMany({ where, skip: pg.skip, take: pg.take, orderBy: { createdAt: "desc" }, include: { student: { select: { name: true, schoolId: true } } } }),
    prisma.order.count({ where }),
    prisma.order.aggregate({ where: { ...where, status: "PAID" }, _sum: { total: true, gst: true } }),
  ]);
  res.json({ items, total, page: pg.page, pageSize: pg.pageSize, paidTotal: sum._sum.total || 0, gstTotal: sum._sum.gst || 0 });
}));
r.get("/coupons", requirePerm("coupons"), ah(async (_req, res) => res.json(await prisma.coupon.findMany({ orderBy: { code: "asc" } }))));
r.post("/coupons", requirePerm("coupons"), ah(async (req, res) => {
  const b = validate(z.object({ code: z.string().regex(/^[A-Z0-9]{4,20}$/, "4–20 uppercase letters/numbers"), type: z.enum(["PERCENT", "FLAT"]), value: z.number().int().positive(), maxDiscount: z.number().int().positive().optional().nullable(), minOrder: z.number().int().positive().optional().nullable(), usageLimit: z.number().int().positive().optional().nullable(), perUserLimit: z.number().int().positive().optional().nullable(), validTo: z.string().optional().nullable() }), req.body);
  if (b.type === "PERCENT" && b.value > 100) throw new HttpError(422, "value: percentage cannot exceed 100");
  const c = await prisma.coupon.create({ data: { ...b, validTo: b.validTo ? new Date(b.validTo) : null } });
  await audit(req, "coupon.create", "coupon", c.id, null, b);
  res.status(201).json(c);
}));
r.patch("/coupons/:id", requirePerm("coupons"), ah(async (req, res) => {
  const { active } = validate(z.object({ active: z.boolean() }), req.body);
  const c = await prisma.coupon.update({ where: { id: req.params.id }, data: { active } });
  await audit(req, "coupon.toggle", "coupon", c.id, null, { active });
  res.json(c);
}));

// ---------- Leads ----------
r.get("/leads", requirePerm("leads"), ah(async (_req, res) => res.json(await prisma.lead.findMany({ orderBy: { createdAt: "desc" }, take: 200 }))));
r.patch("/leads/:id", requirePerm("leads"), ah(async (req, res) => {
  const { status } = validate(z.object({ status: z.enum(["NEW", "CONTACTED", "CONVERTED", "CLOSED"]) }), req.body);
  res.json(await prisma.lead.update({ where: { id: req.params.id }, data: { status } }));
}));

// ---------- Audit ----------
r.get("/audit", requirePerm("audit"), ah(async (req, res) => {
  const where = {};
  if (req.query.action) where.action = { contains: String(req.query.action) };
  const pg = paginate(req);
  const [items, total] = await Promise.all([prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: pg.skip, take: pg.take }), prisma.auditLog.count({ where })]);
  res.json({ items, total, page: pg.page, pageSize: pg.pageSize });
}));

// ---------- Admin users (Super Admin only via '*') ----------
const adminRolesSchema = z.array(z.enum(ADMIN_ROLES)).min(1).refine((rs) => !(rs.includes("SUPER_ADMIN") && rs.length > 1), "Super Admin cannot be combined with another role");
function risky(roles) { return RISKY_PAIRS.filter(([a, b]) => roles.includes(a) && roles.includes(b)).map((p) => p.join(" + ")); }

r.get("/admins", requirePerm("admins"), ah(async (_req, res) => {
  const a = await prisma.user.findMany({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, adminRoles: true, status: true, lastLoginAt: true, inviteExpires: true } });
  res.json(a.map((x) => ({ ...x, risky: risky(x.adminRoles), secondStep: "Email OTP" })));
}));
r.post("/admins", requirePerm("admins"), ah(async (req, res) => {
  const b = validate(z.object({ name: z.string().min(2), email: z.string().email(), roles: adminRolesSchema, confirmRisky: z.boolean().default(false) }), req.body);
  const flags = risky(b.roles);
  if (flags.length && !b.confirmRisky) throw new HttpError(409, `Risky role combination (${flags.join(", ")}) needs Super Admin confirmation`);
  const token = crypto.randomBytes(24).toString("hex");
  const a = await prisma.user.create({ data: { name: b.name, email: b.email.toLowerCase(), role: "ADMIN", adminRoles: b.roles, status: "INVITED", inviteToken: token, inviteExpires: new Date(Date.now() + 48 * 3600000) } });
  await audit(req, "admin.create", "user", a.id, null, { roles: b.roles, riskyConfirmed: flags });
  const mail = await mailer.sendInvite(req, a, { token, days: 2 });
  res.status(201).json({ id: a.id, inviteLink: `/activate?token=${token}`, emailSent: mail.sent, emailError: mail.error });
}));
r.patch("/admins/:id", requirePerm("admins"), ah(async (req, res) => {
  const b = validate(z.object({ roles: adminRolesSchema.optional(), status: z.enum(["ACTIVE", "INACTIVE"]).optional(), confirmRisky: z.boolean().default(false) }), req.body);
  if (req.params.id === req.user.id) throw new HttpError(403, "You cannot change your own roles or deactivate yourself");
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target || target.role !== "ADMIN") throw new HttpError(404, "Admin not found");
  const nextRoles = b.roles || target.adminRoles;
  const nextStatus = b.status || target.status;
  if (target.adminRoles.includes("SUPER_ADMIN") && (!nextRoles.includes("SUPER_ADMIN") || nextStatus !== "ACTIVE")) {
    const supers = await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE", adminRoles: { has: "SUPER_ADMIN" } } });
    if (supers <= 2) throw new HttpError(409, "At least two active Super Admins must remain");
  }
  const flags = risky(nextRoles);
  if (b.roles && flags.length && !b.confirmRisky) throw new HttpError(409, `Risky role combination (${flags.join(", ")}) needs confirmation`);
  const u = await prisma.user.update({ where: { id: target.id }, data: { adminRoles: nextRoles, status: nextStatus } });
  if (nextStatus !== "ACTIVE") await prisma.session.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(req, "admin.update", "user", u.id, { roles: target.adminRoles, status: target.status }, { roles: u.adminRoles, status: u.status });
  res.json({ ok: true });
}));

module.exports = { router: r, hashPassword };
