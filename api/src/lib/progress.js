// Learning-progress aggregation shared by Principal, Teacher and Student views (one implementation).
const prisma = require("./prisma");

async function courseResourceCounts(courseIds) {
  if (!courseIds.length) return {};
  const res = await prisma.resource.findMany({ where: { topic: { chapter: { courseId: { in: courseIds } } } }, select: { topic: { select: { chapter: { select: { courseId: true } } } } } });
  const out = {};
  res.forEach((r) => { const c = r.topic.chapter.courseId; out[c] = (out[c] || 0) + 1; });
  return out;
}

// Returns per student: { enrolledCourses, completed, total, pct, started, lastActivity, perCourse: {courseId: {done,total,pct,lastTitle}} }
async function studentProgress(studentIds, courseFilter) {
  if (!studentIds.length) return {};
  const enrolls = await prisma.enrollment.findMany({
    where: { studentId: { in: studentIds }, status: "ACTIVE", ...(courseFilter ? { courseId: courseFilter } : {}) },
    select: { studentId: true, courseId: true, expiresAt: true },
  });
  const live = enrolls.filter((e) => !e.expiresAt || e.expiresAt > new Date());
  const courseIds = [...new Set(live.map((e) => e.courseId))];
  const [counts, prog] = await Promise.all([
    courseResourceCounts(courseIds),
    prisma.progress.findMany({ where: { studentId: { in: studentIds }, courseId: { in: courseIds } }, select: { studentId: true, courseId: true, completed: true, updatedAt: true, resource: { select: { title: true } } }, orderBy: { updatedAt: "desc" } }),
  ]);
  const out = {};
  studentIds.forEach((id) => { out[id] = { enrolledCourses: 0, completed: 0, total: 0, pct: 0, started: false, lastActivity: null, lastTitle: null, perCourse: {} }; });
  live.forEach((e) => {
    const s = out[e.studentId];
    s.enrolledCourses += 1;
    s.perCourse[e.courseId] = { done: 0, total: counts[e.courseId] || 0, pct: 0, lastTitle: null, lastActivity: null };
    s.total += counts[e.courseId] || 0;
  });
  prog.forEach((p) => {
    const s = out[p.studentId];
    const pc = s.perCourse[p.courseId];
    if (!pc) return;
    s.started = true;
    if (!s.lastActivity) { s.lastActivity = p.updatedAt; s.lastTitle = p.resource.title; }
    if (!pc.lastActivity) { pc.lastActivity = p.updatedAt; pc.lastTitle = p.resource.title; }
    if (p.completed) { pc.done += 1; s.completed += 1; }
  });
  Object.values(out).forEach((s) => {
    s.pct = s.total ? Math.round((s.completed / s.total) * 100) : 0;
    Object.values(s.perCourse).forEach((pc) => { pc.pct = pc.total ? Math.round((pc.done / pc.total) * 100) : 0; });
  });
  return out;
}

function summarize(progressMap) {
  const vals = Object.values(progressMap);
  const week = Date.now() - 7 * 86400000;
  const enrolled = vals.filter((v) => v.enrolledCourses > 0);
  return {
    total: vals.length,
    enrolled: enrolled.length,
    active: enrolled.filter((v) => v.lastActivity && new Date(v.lastActivity).getTime() > week).length,
    notStarted: enrolled.filter((v) => !v.started).length,
    completion: enrolled.length ? Math.round(enrolled.reduce((a, v) => a + v.pct, 0) / enrolled.length) : 0,
  };
}

module.exports = { studentProgress, summarize, courseResourceCounts };
