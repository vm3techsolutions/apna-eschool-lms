// Teacher workspace — only assigned classes/sections; never any price, payment or financial field.
const express = require("express");
const prisma = require("../lib/prisma");
const { ah, HttpError } = require("../lib/http");
const { authenticate, requireRole, requireSchool } = require("../lib/auth");
const { studentProgress, summarize } = require("../lib/progress");
const { outline, courseInclude } = require("./public");

const r = express.Router();
r.use(authenticate, requireRole("TEACHER"), requireSchool);

const SAFE_COURSE = { id: true, title: true, subject: true, board: true, classes: true, description: true, thumbnail: true, educatorName: true, slug: true };

async function scope(req) {
  const asg = await prisma.teacherAssignment.findMany({ where: { teacherId: req.user.id } });
  const sectionIds = [...new Set(asg.map((a) => a.sectionId))];
  const classIds = [...new Set(asg.map((a) => a.classId))];
  return { asg, sectionIds, classIds };
}
async function myStudents(req, filter = {}) {
  const { sectionIds } = await scope(req);
  if (filter.sectionId && !sectionIds.includes(filter.sectionId)) throw new HttpError(403, "Section not assigned to you");
  return prisma.user.findMany({
    where: { schoolId: req.user.schoolId, role: "STUDENT", status: "ACTIVE", sectionId: filter.sectionId ? filter.sectionId : { in: sectionIds }, ...(filter.classId ? { classId: filter.classId } : {}), ...(filter.q ? { OR: [{ name: { contains: filter.q, mode: "insensitive" } }, { id: filter.q }, { rollNo: filter.q }] } : {}) },
    select: { id: true, name: true, rollNo: true, admissionNo: true, email: true, classId: true, sectionId: true },
    orderBy: { name: "asc" },
  });
}

r.get("/dashboard", ah(async (req, res) => {
  const st = await myStudents(req);
  const prog = await studentProgress(st.map((s) => s.id));
  const sum = summarize(prog);
  const recent = st.map((s) => ({ name: s.name, ...prog[s.id] })).filter((s) => s.lastActivity).sort((a, b) => new Date(b.lastActivity) - new Date(a.lastActivity)).slice(0, 6).map((s) => ({ name: s.name, lastTitle: s.lastTitle, lastActivity: s.lastActivity, pct: s.pct }));
  res.json({ kpis: { myStudents: sum.total, enrolledStudents: sum.enrolled, activeLearners: sum.active, notStarted: sum.notStarted, completion: sum.completion }, recent });
}));

r.get("/classes", ah(async (req, res) => {
  const { asg, sectionIds } = await scope(req);
  const sections = await prisma.section.findMany({ where: { id: { in: sectionIds } }, include: { class: true } });
  const counts = await prisma.user.groupBy({ by: ["sectionId"], where: { sectionId: { in: sectionIds }, role: "STUDENT", status: "ACTIVE" }, _count: true });
  res.json(sections.map((s) => ({ sectionId: s.id, section: s.name, classId: s.classId, className: s.class.name, academicYear: s.class.academicYear, isClassTeacher: s.classTeacherId === req.user.id, subjects: asg.filter((a) => a.sectionId === s.id).map((a) => a.subject), students: counts.find((c) => c.sectionId === s.id)?._count || 0 })));
}));

r.get("/students", ah(async (req, res) => {
  const st = await myStudents(req, { classId: req.query.classId, sectionId: req.query.sectionId, q: req.query.q });
  const prog = await studentProgress(st.map((s) => s.id));
  res.json(st.map((s) => ({ ...s, enrolledCourses: prog[s.id].enrolledCourses, pct: prog[s.id].pct, started: prog[s.id].started, lastActivity: prog[s.id].lastActivity, notEnrolled: prog[s.id].enrolledCourses === 0 })));
}));

r.get("/students/:id", ah(async (req, res) => {
  const [s] = await myStudents(req, { q: req.params.id });
  if (!s || s.id !== req.params.id) throw new HttpError(404, "Student is not in your assigned classes");
  const enr = await prisma.enrollment.findMany({ where: { studentId: s.id, status: "ACTIVE" }, select: { courseId: true, course: { select: { title: true, subject: true } } } });
  const prog = await studentProgress([s.id]);
  const attempts = await prisma.quizAttempt.findMany({ where: { studentId: s.id }, orderBy: { createdAt: "desc" }, take: 10, select: { score: true, total: true, kind: true, createdAt: true } });
  res.json({ student: s, courses: enr.map((e) => ({ ...e.course, courseId: e.courseId, ...prog[s.id].perCourse[e.courseId] })), progress: { ...prog[s.id], perCourse: undefined }, attempts });
}));

// Course catalogue relevant to assigned classes — no prices / purchase info
r.get("/courses", ah(async (req, res) => {
  const { classIds } = await scope(req);
  const grades = (await prisma.academicClass.findMany({ where: { id: { in: classIds } }, select: { grade: true } })).map((c) => c.grade);
  const avail = (await prisma.schoolCourse.findMany({ where: { schoolId: req.user.schoolId } })).map((x) => x.courseId);
  const courses = await prisma.course.findMany({ where: { status: "PUBLISHED", classes: { hasSome: grades.length ? grades : [-1] }, OR: [{ visibility: "GLOBAL" }, { id: { in: avail } }] }, select: SAFE_COURSE });
  res.json(courses);
}));
r.get("/courses/:id", ah(async (req, res) => {
  const c = await prisma.course.findUnique({ where: { id: req.params.id }, include: courseInclude });
  if (!c || c.status !== "PUBLISHED") throw new HttpError(404, "Course not found");
  const o = outline(c, { withContent: true, unlocked: false }); // free demo lectures only
  ["listPrice", "offerPrice", "gstMode", "isFree", "validityDays", "validUntil"].forEach((k) => delete o[k]);
  res.json(o);
}));

// Course-wise enrolments: only students who received access to the selected course
r.get("/enrolments", ah(async (req, res) => {
  const { classId, courseId, sectionId } = req.query;
  if (!courseId) throw new HttpError(422, "Select a course");
  const st = await myStudents(req, { classId, sectionId });
  const enr = await prisma.enrollment.findMany({ where: { courseId: String(courseId), studentId: { in: st.map((s) => s.id) }, status: "ACTIVE" }, select: { studentId: true } });
  const ids = enr.map((e) => e.studentId);
  const prog = await studentProgress(ids, String(courseId));
  const sections = await prisma.section.findMany({ where: { id: { in: st.map((s) => s.sectionId).filter(Boolean) } }, include: { class: true } });
  res.json(st.filter((s) => ids.includes(s.id)).map((s) => {
    const sec = sections.find((x) => x.id === s.sectionId);
    const pc = prog[s.id].perCourse[courseId] || {};
    return { id: s.id, name: s.name, rollNo: s.rollNo, className: sec?.class.name, section: sec?.name, pct: pc.pct || 0, done: pc.done || 0, total: pc.total || 0, lastTitle: pc.lastTitle, lastActivity: pc.lastActivity, started: !!pc.lastActivity };
  }));
}));

module.exports = { router: r };
