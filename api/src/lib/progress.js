// Learning progress: one implementation shared by Student, Teacher, Principal and Admin views.
// Everything is computed from stored Progress rows against the LIVE curriculum (soft-deleted items excluded).
const prisma = require("./prisma");
const { LIVE, groupSubjects } = require("./curriculum");

// ---- watched-range maths (unique seconds; rewatching the same part never inflates completion) ----
function mergeRanges(ranges) {
  const sorted = ranges.filter((r) => Array.isArray(r) && r.length === 2 && r[1] > r[0]).map(([a, b]) => [Math.max(0, a), b]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out.map(([a, b]) => [Math.round(a * 10) / 10, Math.round(b * 10) / 10]);
}
const sumRanges = (ranges) => Math.round(ranges.reduce((s, [a, b]) => s + (b - a), 0));

const statusOf = (row) => (!row ? "NOT_STARTED" : row.completed ? "COMPLETED" : "IN_PROGRESS");
const scoreOf = (row) => (!row ? 0 : row.completed ? 1 : Math.min(99, row.pct || 0) / 100);

function nodeStats(resourceIds, rows) {
  const total = resourceIds.length;
  let done = 0; let score = 0; let started = false;
  resourceIds.forEach((id) => { const p = rows[id]; if (p) started = true; if (p?.completed) done += 1; score += scoreOf(p); });
  const pct = total ? Math.round((score / total) * 100) : 0;
  return { total, done, pct, status: total && done === total ? "COMPLETED" : started ? "IN_PROGRESS" : "NOT_STARTED" };
}

// Per-node progress for one student and one course (course loaded with curriculum.courseInclude).
function courseTree(course, progressRows) {
  const rows = Object.fromEntries(progressRows.map((p) => [p.resourceId, p]));
  const out = { resources: {}, topics: {}, chapters: {}, subjects: {}, course: null };
  const all = [];
  groupSubjects(course).forEach((s) => {
    const sIds = [];
    s.chapters.forEach((ch) => {
      const cIds = [];
      const topicIds = (t) => [...t.resources.map((r) => r.id), ...ch.topics.filter((x) => x.parentId === t.id).flatMap(topicIds)];
      ch.topics.forEach((t) => { out.topics[t.id] = nodeStats(topicIds(t), rows); });
      ch.topics.forEach((t) => t.resources.forEach((r) => {
        const p = rows[r.id];
        out.resources[r.id] = { status: statusOf(p), pct: p ? (p.completed ? 100 : Math.min(99, p.pct || 0)) : 0, completed: !!p?.completed, positionSec: p?.positionSec || 0, watchedSec: p?.watchedSec || 0, durationSec: p?.durationSec || r.durationSec || null, updatedAt: p?.updatedAt || null };
        cIds.push(r.id);
      }));
      out.chapters[ch.id] = nodeStats(cIds, rows);
      sIds.push(...cIds);
    });
    out.subjects[s.id] = nodeStats(sIds, rows);
    all.push(...sIds);
  });
  out.course = nodeStats(all, rows);
  return out;
}

async function liveResources(courseIds) {
  if (!courseIds.length) return [];
  return prisma.resource.findMany({ where: { ...LIVE, topic: { ...LIVE, chapter: { ...LIVE, courseId: { in: courseIds } } } }, select: { id: true, topic: { select: { chapter: { select: { courseId: true } } } } } });
}
async function courseResourceCounts(courseIds) {
  const out = {};
  (await liveResources(courseIds)).forEach((r) => { const c = r.topic.chapter.courseId; out[c] = (out[c] || 0) + 1; });
  return out;
}

// Per student: { enrolledCourses, completed, total, pct, started, lastActivity, lastTitle, perCourse: {courseId: {done,total,pct,status,lastTitle,lastActivity}} }
async function studentProgress(studentIds, courseFilter) {
  if (!studentIds.length) return {};
  const enrolls = await prisma.enrollment.findMany({
    where: { studentId: { in: studentIds }, status: "ACTIVE", ...(courseFilter ? { courseId: courseFilter } : {}) },
    select: { studentId: true, courseId: true, expiresAt: true },
  });
  const live = enrolls.filter((e) => !e.expiresAt || e.expiresAt > new Date());
  const courseIds = [...new Set(live.map((e) => e.courseId))];
  const resources = await liveResources(courseIds);
  const byCourse = {};
  resources.forEach((r) => { (byCourse[r.topic.chapter.courseId] ||= []).push(r.id); });
  const liveIds = new Set(resources.map((r) => r.id));
  const prog = courseIds.length ? await prisma.progress.findMany({ where: { studentId: { in: studentIds }, courseId: { in: courseIds } }, select: { studentId: true, courseId: true, resourceId: true, completed: true, pct: true, updatedAt: true, resource: { select: { title: true } } }, orderBy: { updatedAt: "desc" } }) : [];
  const rowsBy = {};
  prog.filter((p) => liveIds.has(p.resourceId)).forEach((p) => { ((rowsBy[p.studentId] ||= {})[p.courseId] ||= []).push(p); });
  const out = {};
  studentIds.forEach((id) => { out[id] = { enrolledCourses: 0, completed: 0, total: 0, pct: 0, started: false, lastActivity: null, lastTitle: null, perCourse: {} }; });
  live.forEach((e) => {
    const s = out[e.studentId];
    const rows = rowsBy[e.studentId]?.[e.courseId] || [];
    const st = nodeStats(byCourse[e.courseId] || [], Object.fromEntries(rows.map((p) => [p.resourceId, p])));
    s.enrolledCourses += 1;
    s.perCourse[e.courseId] = { ...st, lastTitle: rows[0]?.resource.title || null, lastActivity: rows[0]?.updatedAt || null };
    s.total += st.total; s.completed += st.done;
    if (rows.length) s.started = true;
    if (rows[0] && (!s.lastActivity || rows[0].updatedAt > s.lastActivity)) { s.lastActivity = rows[0].updatedAt; s.lastTitle = rows[0].resource.title; }
  });
  Object.values(out).forEach((s) => {
    const pcs = Object.values(s.perCourse);
    // overall = resource-weighted across all enrolled courses
    const weighted = pcs.reduce((a, pc) => a + pc.pct * pc.total, 0);
    s.pct = s.total ? Math.round(weighted / s.total) : 0;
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

module.exports = { studentProgress, summarize, courseResourceCounts, courseTree, mergeRanges, sumRanges };
