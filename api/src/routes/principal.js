// Principal console — every query is scoped to req.user.schoolId (tenant isolation).
const express = require("express");
const crypto = require("crypto");
const mailer = require("../lib/mailer");
const multer = require("multer");
const Papa = require("papaparse");
const XLSX = require("xlsx");
const { z } = require("zod");
const prisma = require("../lib/prisma");
const { ah, validate, HttpError } = require("../lib/http");
const { authenticate, requireRole, requireSchool } = require("../lib/auth");
const { audit, notify } = require("../lib/services");
const { studentProgress, summarize } = require("../lib/progress");

const r = express.Router();
r.use(authenticate, requireRole("PRINCIPAL"), requireSchool);
const upload = multer({ limits: { fileSize: 5 * 1024 * 1024 } });
const sid = (req) => req.user.schoolId;

async function ownClass(req, classId) {
  const c = await prisma.academicClass.findFirst({ where: { id: classId, schoolId: sid(req) }, include: { sections: true } });
  if (!c) throw new HttpError(404, "Class not found in your school");
  return c;
}
async function ownUser(req, id, role) {
  const u = await prisma.user.findFirst({ where: { id, schoolId: sid(req), role } });
  if (!u) throw new HttpError(404, `${role.toLowerCase()} not found in your school`);
  return u;
}

r.get("/dashboard", ah(async (req, res) => {
  const s = sid(req);
  const [students, teachers, classes, sections, available, pending, recentStudents, recentTeachers, announcements] = await Promise.all([
    prisma.user.findMany({ where: { schoolId: s, role: "STUDENT", status: "ACTIVE" }, select: { id: true } }),
    prisma.user.count({ where: { schoolId: s, role: "TEACHER", status: "ACTIVE" } }),
    prisma.academicClass.count({ where: { schoolId: s } }),
    prisma.section.count({ where: { class: { schoolId: s } } }),
    prisma.schoolCourse.count({ where: { schoolId: s, course: { status: "PUBLISHED" } } }),
    prisma.registrationRequest.count({ where: { schoolId: s, status: "PENDING" } }),
    prisma.user.findMany({ where: { schoolId: s, role: "STUDENT" }, orderBy: { createdAt: "desc" }, take: 5, select: { name: true, createdAt: true } }),
    prisma.user.findMany({ where: { schoolId: s, role: "TEACHER" }, orderBy: { createdAt: "desc" }, take: 3, select: { name: true, createdAt: true } }),
    prisma.announcement.findMany({ where: { schoolId: s, status: "PUBLISHED" }, orderBy: { createdAt: "desc" }, take: 3 }),
  ]);
  const prog = await studentProgress(students.map((x) => x.id));
  const sum = summarize(prog);
  const activity = [
    ...recentStudents.map((x) => ({ type: "student", text: `${x.name} joined`, at: x.createdAt })),
    ...recentTeachers.map((x) => ({ type: "teacher", text: `Teacher ${x.name} added`, at: x.createdAt })),
    ...announcements.map((a) => ({ type: "announcement", text: `Announcement: ${a.title}`, at: a.createdAt })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 8);
  res.json({ stats: { students: students.length, teachers, classes, sections, availableCourses: available, enrolledStudents: sum.enrolled, pendingRequests: pending, completion: sum.completion }, activity });
}));

// ---------- Classes & sections ----------
r.get("/classes", ah(async (req, res) => {
  const cls = await prisma.academicClass.findMany({ where: { schoolId: sid(req) }, orderBy: [{ academicYear: "desc" }, { grade: "asc" }], include: { sections: { orderBy: { name: "asc" } }, courses: { include: { course: { select: { id: true, title: true } } } } } });
  const counts = await prisma.user.groupBy({ by: ["sectionId"], where: { schoolId: sid(req), role: "STUDENT", status: "ACTIVE" }, _count: true });
  const cm = Object.fromEntries(counts.map((c) => [c.sectionId, c._count]));
  res.json(cls.map((c) => ({ ...c, sections: c.sections.map((s) => ({ ...s, students: cm[s.id] || 0 })) })));
}));
r.post("/classes", ah(async (req, res) => {
  const b = validate(z.object({ grade: z.number().int().min(1).max(12), academicYear: z.string().regex(/^\d{4}-\d{2}$/), sections: z.array(z.string().min(1).max(5)).default(["A"]) }), req.body);
  const c = await prisma.academicClass.create({ data: { schoolId: sid(req), grade: b.grade, name: `Class ${b.grade}`, academicYear: b.academicYear, sections: { create: [...new Set(b.sections.map((x) => x.toUpperCase()))].map((name) => ({ name })) } }, include: { sections: true } });
  await audit(req, "class.create", "class", c.id, null, { name: c.name, academicYear: c.academicYear });
  res.status(201).json(c);
}));
r.post("/classes/:id/sections", ah(async (req, res) => {
  await ownClass(req, req.params.id);
  const { name } = validate(z.object({ name: z.string().min(1).max(5) }), req.body);
  res.status(201).json(await prisma.section.create({ data: { classId: req.params.id, name: name.toUpperCase() } }));
}));
r.patch("/sections/:id", ah(async (req, res) => {
  const sec = await prisma.section.findFirst({ where: { id: req.params.id, class: { schoolId: sid(req) } } });
  if (!sec) throw new HttpError(404, "Section not found");
  const b = validate(z.object({ classTeacherId: z.string().nullable() }), req.body);
  if (b.classTeacherId) await ownUser(req, b.classTeacherId, "TEACHER");
  res.json(await prisma.section.update({ where: { id: sec.id }, data: b }));
}));

// ---------- Teachers ----------
r.get("/teachers", ah(async (req, res) => {
  const q = req.query.q ? String(req.query.q) : null;
  const t = await prisma.user.findMany({
    where: { schoolId: sid(req), role: "TEACHER", ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {}) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, mobile: true, employeeId: true, qualification: true, status: true, lastLoginAt: true, teacherAssignments: true },
  });
  res.json(t);
}));
const teacherSchema = z.object({ name: z.string().min(2).max(100), email: z.string().email(), mobile: z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile"), employeeId: z.string().optional().nullable(), qualification: z.string().optional().nullable() });
r.post("/teachers", ah(async (req, res) => {
  const b = validate(teacherSchema, req.body);
  if (await prisma.user.findFirst({ where: { OR: [{ email: b.email.toLowerCase() }, { mobile: b.mobile }] } })) throw new HttpError(409, "Email or mobile already registered");
  const token = crypto.randomBytes(24).toString("hex");
  const t = await prisma.user.create({ data: { ...b, email: b.email.toLowerCase(), role: "TEACHER", status: "INVITED", schoolId: sid(req), inviteToken: token, inviteExpires: new Date(Date.now() + 7 * 86400000) } });
  await audit(req, "teacher.create", "user", t.id, null, { name: t.name });
  const mail = await mailer.sendInvite(req, t, { token, schoolName: req.user.school.displayName, days: 7 });
  res.status(201).json({ id: t.id, inviteLink: `/activate?token=${token}`, emailSent: mail.sent, emailError: mail.error });
}));
r.patch("/teachers/:id", ah(async (req, res) => {
  const t = await ownUser(req, req.params.id, "TEACHER");
  const b = validate(teacherSchema.partial().extend({ status: z.enum(["ACTIVE", "INACTIVE"]).optional() }), req.body);
  if (b.status === "ACTIVE" && t.status === "INVITED") throw new HttpError(409, "Teacher must accept the invitation first");
  const u = await prisma.user.update({ where: { id: t.id }, data: { ...b, email: b.email?.toLowerCase() } });
  if (b.status === "INACTIVE") await prisma.session.updateMany({ where: { userId: t.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(req, "teacher.update", "user", t.id, { status: t.status }, { status: u.status });
  res.json({ ok: true });
}));
r.post("/teachers/:id/assignments", ah(async (req, res) => {
  const t = await ownUser(req, req.params.id, "TEACHER");
  const b = validate(z.object({ classId: z.string(), sectionId: z.string(), subject: z.string().min(2) }), req.body);
  const c = await ownClass(req, b.classId);
  if (!c.sections.find((s) => s.id === b.sectionId)) throw new HttpError(422, "Section does not belong to class");
  const a = await prisma.teacherAssignment.create({ data: { teacherId: t.id, ...b } });
  await audit(req, "teacher.assign", "user", t.id, null, b);
  await notify([t.id], "New class assignment", `You were assigned ${c.name} for ${b.subject}.`);
  res.status(201).json(a);
}));
r.delete("/assignments/:id", ah(async (req, res) => {
  const a = await prisma.teacherAssignment.findFirst({ where: { id: req.params.id, teacher: { schoolId: sid(req) } } });
  if (!a) throw new HttpError(404, "Assignment not found");
  await prisma.teacherAssignment.delete({ where: { id: a.id } });
  await audit(req, "teacher.unassign", "user", a.teacherId, a, null);
  res.json({ ok: true });
}));

// ---------- Students ----------
r.get("/students", ah(async (req, res) => {
  const { q, classId, sectionId } = req.query;
  const where = { schoolId: sid(req), role: "STUDENT", status: { in: ["ACTIVE", "INVITED", "INACTIVE"] } };
  if (classId) where.classId = classId;
  if (sectionId) where.sectionId = sectionId;
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { admissionNo: { contains: q } }, { rollNo: { contains: q } }];
  const st = await prisma.user.findMany({ where, orderBy: { name: "asc" }, select: { id: true, name: true, email: true, mobile: true, admissionNo: true, rollNo: true, classId: true, sectionId: true, status: true, dob: true, board: true, academicYear: true } });
  const prog = await studentProgress(st.map((s) => s.id));
  res.json(st.map((s) => ({ ...s, progress: prog[s.id] })));
}));

const studentSchema = z.object({
  name: z.string().min(2).max(100), email: z.string().email().optional().nullable().or(z.literal("")),
  mobile: z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile").optional().nullable().or(z.literal("")),
  admissionNo: z.string().optional().nullable(), rollNo: z.string().min(1, "Roll number is required"),
  classId: z.string(), sectionId: z.string(), dob: z.string().optional().nullable(),
  extraCourseIds: z.array(z.string()).default([]),
});

async function createStudent(req, b, school) {
  const email = b.email ? b.email.toLowerCase() : null;
  const mobile = b.mobile || null;
  if (!email && !mobile) throw new HttpError(422, "Email or phone is required");
  if (await prisma.user.findFirst({ where: { OR: [email ? { email } : null, mobile ? { mobile } : null].filter(Boolean) } })) throw new HttpError(409, "Email or phone already registered");
  const cls = await ownClass(req, b.classId);
  if (!cls.sections.find((s) => s.id === b.sectionId)) throw new HttpError(422, "Section does not belong to class");
  const avail = new Set((await prisma.schoolCourse.findMany({ where: { schoolId: school.id } })).map((x) => x.courseId));
  const extra = b.extraCourseIds.filter((c) => avail.has(c));
  const token = crypto.randomBytes(24).toString("hex");
  // Principal-added students are linked directly and invited (D-05 pending: they bypass self-registration approval).
  return prisma.user.create({
    data: {
      name: b.name, email, mobile, admissionNo: b.admissionNo || null, rollNo: b.rollNo, dob: b.dob || null,
      role: "STUDENT", status: "INVITED", schoolId: school.id, classId: cls.id, sectionId: b.sectionId,
      board: school.boards[0], academicYear: cls.academicYear, inviteToken: token, inviteExpires: new Date(Date.now() + 7 * 86400000),
      studentCourseAssignments: { create: extra.map((courseId) => ({ courseId })) },
    },
  }).then((u) => ({ ...u, token, inviteLink: `/activate?token=${token}` }));
}

r.post("/students", ah(async (req, res) => {
  const b = validate(studentSchema, req.body);
  const u = await createStudent(req, b, req.user.school);
  await audit(req, "student.create", "user", u.id, null, { name: u.name });
  const mail = await mailer.sendInvite(req, u, { token: u.token, schoolName: req.user.school.displayName, days: 7 });
  res.status(201).json({ id: u.id, inviteLink: u.inviteLink, emailSent: mail.sent, emailError: mail.error });
}));
r.patch("/students/:id", ah(async (req, res) => {
  const st = await ownUser(req, req.params.id, "STUDENT");
  const b = validate(z.object({ name: z.string().min(2).optional(), admissionNo: z.string().optional().nullable(), rollNo: z.string().optional(), classId: z.string().optional(), sectionId: z.string().optional(), dob: z.string().optional().nullable(), status: z.enum(["ACTIVE", "INACTIVE"]).optional() }), req.body);
  if (b.classId || b.sectionId) {
    const cls = await ownClass(req, b.classId || st.classId);
    if (!cls.sections.find((s) => s.id === (b.sectionId || st.sectionId))) throw new HttpError(422, "Section does not belong to class");
  }
  const u = await prisma.user.update({ where: { id: st.id }, data: b });
  await audit(req, "student.update", "user", st.id, { classId: st.classId, sectionId: st.sectionId, status: st.status }, { classId: u.classId, sectionId: u.sectionId, status: u.status });
  res.json({ ok: true });
}));
r.get("/students/:id", ah(async (req, res) => {
  const st = await ownUser(req, req.params.id, "STUDENT");
  const [enr, prog, attempts] = await Promise.all([
    prisma.enrollment.findMany({ where: { studentId: st.id }, include: { course: { select: { title: true, subject: true } } } }),
    studentProgress([st.id]),
    prisma.quizAttempt.findMany({ where: { studentId: st.id }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const { passwordHash, inviteToken, ...safe } = st;
  res.json({ student: safe, enrollments: enr, progress: prog[st.id], attempts });
}));

// Bulk import: columns name, email, phone, roll_no, class_name, section, extra_course_codes
function parseUpload(file) {
  const name = (file.originalname || "").toLowerCase();
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    const wb = XLSX.read(file.buffer, { type: "buffer" });
    return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  }
  if (!name.endsWith(".csv")) throw new HttpError(422, "Upload a .csv or .xlsx file");
  return Papa.parse(file.buffer.toString("utf8"), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim().toLowerCase() }).data;
}
async function validateRows(req, rows) {
  const school = req.user.school;
  const classes = await prisma.academicClass.findMany({ where: { schoolId: school.id, academicYear: school.academicYear }, include: { sections: true } });
  const avail = await prisma.schoolCourse.findMany({ where: { schoolId: school.id }, include: { course: { select: { code: true } } } });
  const codeMap = Object.fromEntries(avail.map((a) => [a.course.code, a.courseId]));
  const seen = new Set();
  const existing = await prisma.user.findMany({ where: { OR: [{ email: { in: rows.map((r) => String(r.email || "").toLowerCase()).filter(Boolean) } }, { mobile: { in: rows.map((r) => String(r.phone || "")).filter(Boolean) } }] }, select: { email: true, mobile: true } });
  const exists = new Set(existing.flatMap((e) => [e.email, e.mobile]).filter(Boolean));
  return rows.map((raw, i) => {
    const row = { name: String(raw.name || "").trim(), email: String(raw.email || "").trim().toLowerCase(), phone: String(raw.phone || "").trim(), roll_no: String(raw.roll_no || "").trim(), class_name: String(raw.class_name || "").trim(), section: String(raw.section || "A").trim().toUpperCase(), extra_course_codes: String(raw.extra_course_codes || "").trim() };
    const errors = [];
    if (row.name.length < 2) errors.push("name is required");
    if (!row.email && !row.phone) errors.push("email or phone is required");
    if (row.email && !/^\S+@\S+\.\S+$/.test(row.email)) errors.push("invalid email");
    if (row.phone && !/^[6-9]\d{9}$/.test(row.phone)) errors.push("invalid phone");
    if (!row.roll_no) errors.push("roll_no is required");
    const grade = parseInt(row.class_name.replace(/\D/g, ""), 10);
    const cls = classes.find((c) => c.grade === grade);
    const sec = cls?.sections.find((s) => s.name === row.section);
    if (!cls) errors.push(`class '${row.class_name}' not found`);
    else if (!sec) errors.push(`section '${row.section}' not found`);
    const codes = row.extra_course_codes ? row.extra_course_codes.split(/[;|]/).map((c) => c.trim()).filter(Boolean) : [];
    const bad = codes.filter((c) => !codeMap[c]);
    if (bad.length) errors.push(`unknown course code(s): ${bad.join(", ")}`);
    [row.email, row.phone].filter(Boolean).forEach((k) => {
      if (exists.has(k)) errors.push(`${k} already registered`);
      if (seen.has(k)) errors.push(`${k} duplicated in file`);
      seen.add(k);
    });
    return { row: i + 2, data: row, errors, resolved: errors.length ? null : { name: row.name, email: row.email || null, mobile: row.phone || null, rollNo: row.roll_no, classId: cls.id, sectionId: sec.id, extraCourseIds: codes.map((c) => codeMap[c]) } };
  });
}
r.post("/students/import/preview", upload.single("file"), ah(async (req, res) => {
  if (!req.file) throw new HttpError(422, "file is required");
  const rows = parseUpload(req.file);
  if (!rows.length) throw new HttpError(422, "The file has no data rows");
  if (rows.length > 2000) throw new HttpError(422, "Maximum 2000 rows per import");
  const checked = await validateRows(req, rows);
  res.json({ rows: checked, valid: checked.filter((r) => !r.errors.length).length, invalid: checked.filter((r) => r.errors.length).length });
}));
r.post("/students/import/commit", ah(async (req, res) => {
  const { rows } = validate(z.object({ rows: z.array(z.record(z.any())).min(1) }), req.body);
  const checked = await validateRows(req, rows); // re-validate server-side; never trust the preview
  const created = []; const failed = [];
  for (const c of checked) {
    if (c.errors.length) { failed.push({ row: c.row, errors: c.errors }); continue; }
    try {
      const u = await createStudent(req, c.resolved, req.user.school);
      created.push({ row: c.row, id: u.id, name: u.name });
      mailer.sendInvite(req, u, { token: u.token, schoolName: req.user.school.displayName, days: 7 }); // background; logged in EmailLog
    }
    catch (e) { failed.push({ row: c.row, errors: [e.message] }); }
  }
  await audit(req, "student.bulk_import", "school", sid(req), null, { created: created.length, failed: failed.length });
  res.json({ created: created.length, failed, createdRows: created });
}));

// ---------- Registration approvals ----------
r.get("/requests", ah(async (req, res) => {
  res.json(await prisma.registrationRequest.findMany({ where: { schoolId: sid(req), ...(req.query.status ? { status: String(req.query.status) } : {}) }, orderBy: { createdAt: "desc" } }));
}));
r.post("/requests/:id/decision", ah(async (req, res) => {
  const b = validate(z.object({ decision: z.enum(["APPROVED", "REJECTED"]), classId: z.string().optional(), sectionId: z.string().optional(), reason: z.string().optional() }), req.body);
  const rq = await prisma.registrationRequest.findFirst({ where: { id: req.params.id, schoolId: sid(req) } });
  if (!rq) throw new HttpError(404, "Request not found");
  if (rq.status !== "PENDING") throw new HttpError(409, "Request already reviewed");
  let link = {};
  if (b.decision === "APPROVED") {
    if (!b.classId || !b.sectionId) throw new HttpError(422, "Select class and section to approve");
    const cls = await ownClass(req, b.classId);
    if (!cls.sections.find((s) => s.id === b.sectionId)) throw new HttpError(422, "Section does not belong to class");
    link = { schoolId: sid(req), classId: cls.id, sectionId: b.sectionId, academicYear: cls.academicYear, board: req.user.school.boards[0] };
  }
  await prisma.$transaction([
    prisma.registrationRequest.update({ where: { id: rq.id }, data: { status: b.decision, reason: b.reason, reviewedAt: new Date(), reviewedBy: req.user.id } }),
    prisma.user.update({ where: { id: rq.studentId }, data: { status: b.decision === "APPROVED" ? "ACTIVE" : "REJECTED", ...link } }),
  ]);
  await audit(req, `registration.${b.decision.toLowerCase()}`, "user", rq.studentId, { status: "PENDING" }, { status: b.decision });
  if (b.decision === "APPROVED") await notify([rq.studentId], "Welcome to your school", `${req.user.school.displayName} approved your registration.`);
  res.json({ ok: true });
}));

// ---------- Courses ----------
r.get("/courses", ah(async (req, res) => {
  const sc = await prisma.schoolCourse.findMany({ where: { schoolId: sid(req), course: { status: "PUBLISHED" } }, include: { course: { include: { classLinks: { include: { class: { select: { id: true, name: true, schoolId: true } } } } } } } });
  res.json(sc.map(({ course }) => ({ ...course, classLinks: course.classLinks.filter((l) => l.class.schoolId === sid(req)).map((l) => ({ classId: l.classId, name: l.class.name })) })));
}));
r.put("/classes/:id/courses", ah(async (req, res) => {
  const cls = await ownClass(req, req.params.id);
  const { courseIds } = validate(z.object({ courseIds: z.array(z.string()) }), req.body);
  const avail = new Set((await prisma.schoolCourse.findMany({ where: { schoolId: sid(req) } })).map((x) => x.courseId));
  const bad = courseIds.filter((c) => !avail.has(c));
  if (bad.length) throw new HttpError(403, "Only courses made available to your school can be assigned");
  const before = (await prisma.classCourse.findMany({ where: { classId: cls.id } })).map((x) => x.courseId);
  await prisma.$transaction([
    prisma.classCourse.deleteMany({ where: { classId: cls.id, courseId: { notIn: courseIds } } }),
    ...courseIds.map((courseId) => prisma.classCourse.upsert({ where: { classId_courseId: { classId: cls.id, courseId } }, create: { classId: cls.id, courseId }, update: {} })),
  ]);
  const added = courseIds.filter((c) => !before.includes(c));
  if (added.length) {
    const st = await prisma.user.findMany({ where: { classId: cls.id, role: "STUDENT", status: "ACTIVE" }, select: { id: true } });
    await notify(st.map((s) => s.id), "New course available", `${added.length} new course(s) were assigned to ${cls.name}. Open My Access to view.`);
  }
  await audit(req, "class.courses_assigned", "class", cls.id, { courseIds: before }, { courseIds });
  res.json({ ok: true });
}));
// Per-class payment status (Principal only — Teachers never see this, decision D-02)
r.get("/classes/:id/payment-status", ah(async (req, res) => {
  const cls = await ownClass(req, req.params.id);
  const [students, links] = await Promise.all([
    prisma.user.findMany({ where: { classId: cls.id, role: "STUDENT", status: "ACTIVE" }, select: { id: true, name: true, rollNo: true } }),
    prisma.classCourse.findMany({ where: { classId: cls.id }, include: { course: { select: { id: true, title: true } } } }),
  ]);
  const enr = await prisma.enrollment.findMany({ where: { studentId: { in: students.map((s) => s.id) }, courseId: { in: links.map((l) => l.courseId) }, source: "PURCHASE" }, include: { student: false } });
  const rows = [];
  students.forEach((s) => links.forEach((l) => {
    const e = enr.find((x) => x.studentId === s.id && x.courseId === l.courseId);
    rows.push({ studentId: s.id, student: s.name, rollNo: s.rollNo, courseId: l.courseId, course: l.course.title, status: e ? "Paid" : "Not purchased", paidDate: e?.startAt || null });
  }));
  res.json(rows);
}));

// ---------- Progress ----------
r.get("/progress", ah(async (req, res) => {
  const { classId, sectionId, courseId } = req.query;
  const st = await prisma.user.findMany({ where: { schoolId: sid(req), role: "STUDENT", status: "ACTIVE", ...(classId ? { classId } : {}), ...(sectionId ? { sectionId } : {}) }, select: { id: true, name: true, rollNo: true, classId: true, sectionId: true } });
  const prog = await studentProgress(st.map((s) => s.id), courseId || undefined);
  res.json({ summary: summarize(prog), students: st.map((s) => ({ ...s, ...prog[s.id], perCourse: undefined })) });
}));

// ---------- Announcements ----------
r.get("/announcements", ah(async (req, res) => res.json(await prisma.announcement.findMany({ where: { schoolId: sid(req) }, orderBy: { createdAt: "desc" } }))));
const annSchema = z.object({ title: z.string().min(3).max(150), body: z.string().min(3).max(3000), audience: z.enum(["ALL_TEACHERS", "ALL_STUDENTS", "CLASS"]), classId: z.string().optional().nullable(), sectionId: z.string().optional().nullable() });
async function audienceIds(req, a) {
  const base = { schoolId: sid(req), status: "ACTIVE" };
  if (a.audience === "ALL_TEACHERS") return (await prisma.user.findMany({ where: { ...base, role: "TEACHER" }, select: { id: true } })).map((x) => x.id);
  if (a.audience === "ALL_STUDENTS") return (await prisma.user.findMany({ where: { ...base, role: "STUDENT" }, select: { id: true } })).map((x) => x.id);
  return (await prisma.user.findMany({ where: { ...base, role: "STUDENT", classId: a.classId, ...(a.sectionId ? { sectionId: a.sectionId } : {}) }, select: { id: true } })).map((x) => x.id);
}
r.post("/announcements", ah(async (req, res) => {
  const b = validate(annSchema, req.body);
  if (b.audience === "CLASS") { if (!b.classId) throw new HttpError(422, "classId: select a class"); await ownClass(req, b.classId); }
  const a = await prisma.announcement.create({ data: { ...b, schoolId: sid(req), createdBy: req.user.id } });
  await notify(await audienceIds(req, a), `📢 ${a.title}`, a.body.slice(0, 200));
  await audit(req, "announcement.publish", "announcement", a.id, null, { title: a.title, audience: a.audience });
  res.status(201).json(a);
}));
r.patch("/announcements/:id", ah(async (req, res) => {
  const a = await prisma.announcement.findFirst({ where: { id: req.params.id, schoolId: sid(req) } });
  if (!a) throw new HttpError(404, "Announcement not found");
  const b = validate(annSchema.partial().extend({ status: z.enum(["PUBLISHED", "ARCHIVED"]).optional() }), req.body);
  res.json(await prisma.announcement.update({ where: { id: a.id }, data: b }));
}));
r.delete("/announcements/:id", ah(async (req, res) => {
  const a = await prisma.announcement.findFirst({ where: { id: req.params.id, schoolId: sid(req) } });
  if (!a) throw new HttpError(404, "Announcement not found");
  await prisma.announcement.delete({ where: { id: a.id } });
  await audit(req, "announcement.delete", "announcement", a.id, { title: a.title }, null);
  res.json({ ok: true });
}));

// ---------- School profile ----------
r.get("/school", ah(async (req, res) => {
  const s = req.user.school;
  res.json({ name: s.displayName, code: s.code, address: `${s.address}, ${s.district}, ${s.state} - ${s.pin}`, phone: s.phone, email: s.email, website: s.website, boards: s.boards, medium: s.medium, logoUrl: s.logoUrl, academicYear: s.academicYear, subdomain: s.subdomain, canEdit: s.allowPrincipalBranding, signatureMissing: !s.signatureUrl });
}));
r.patch("/school", ah(async (req, res) => {
  if (!req.user.school.allowPrincipalBranding) throw new HttpError(403, "Platform Admin has not enabled profile editing for your school");
  const b = validate(z.object({ phone: z.string().regex(/^\d{10,12}$/).optional(), email: z.string().email().optional(), website: z.string().url().optional().nullable(), tagline: z.string().max(120).optional() }), req.body);
  await prisma.school.update({ where: { id: sid(req) }, data: b });
  await audit(req, "school.profile_update", "school", sid(req), null, b);
  res.json({ ok: true });
}));

module.exports = { router: r };
