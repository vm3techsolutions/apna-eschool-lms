const express = require("express");
const { z } = require("zod");
const prisma = require("../lib/prisma");
const { ah, validate, HttpError } = require("../lib/http");

const r = express.Router();

function outline(course, { withContent = false, unlocked = false } = {}) {
  return {
    ...course,
    chapters: (course.chapters || []).sort((a, b) => a.order - b.order).map((ch) => {
      const top = ch.topics.filter((t) => !t.parentId).sort((a, b) => a.order - b.order);
      const mapTopic = (t) => {
        const open = unlocked || t.isFreePreview;
        return {
          id: t.id, title: t.title, order: t.order, isFreePreview: t.isFreePreview, locked: !open,
          resources: t.resources.sort((a, b) => a.order - b.order).map((res) => ({
            id: res.id, type: res.type, title: res.title, durationSec: res.durationSec, source: res.source,
            downloadable: res.downloadable,
            ...(withContent && open ? { url: res.url, embedUrl: res.embedUrl, quiz: stripAnswers(res.quiz) } : {}),
          })),
          subtopics: ch.topics.filter((s) => s.parentId === t.id).sort((a, b) => a.order - b.order).map(mapTopic),
        };
      };
      return { id: ch.id, title: ch.title, objectives: ch.objectives, order: ch.order, topics: top.map(mapTopic) };
    }),
  };
}
function stripAnswers(quiz) {
  if (!quiz) return quiz;
  return { ...quiz, questions: (quiz.questions || []).map(({ correct, explanation, ...q }) => q) };
}
const courseInclude = { chapters: { include: { topics: { include: { resources: true } } } } };

r.get("/courses", ah(async (req, res) => {
  const { board, subject, cls, q } = req.query;
  const where = { status: "PUBLISHED", visibility: "GLOBAL" };
  if (board) where.board = board;
  if (subject) where.subject = subject;
  if (cls) where.classes = { has: parseInt(cls, 10) };
  if (q) where.title = { contains: q, mode: "insensitive" };
  const courses = await prisma.course.findMany({ where, orderBy: { createdAt: "desc" }, include: { _count: { select: { enrollments: true } } } });
  res.json(courses);
}));

r.get("/courses/:slug", ah(async (req, res) => {
  const c = await prisma.course.findUnique({ where: { slug: req.params.slug }, include: courseInclude });
  if (!c || c.status !== "PUBLISHED") throw new HttpError(404, "Course not found");
  res.json(outline(c, { withContent: true, unlocked: false }));
}));

r.get("/filters", ah(async (_req, res) => {
  const md = await prisma.masterData.findMany({ where: { active: true }, orderBy: [{ type: "asc" }, { sortOrder: "asc" }] });
  const by = (t) => md.filter((m) => m.type === t).map((m) => m.name);
  res.json({ boards: by("BOARD"), subjects: by("SUBJECT"), exams: by("EXAM"), languages: by("LANGUAGE"), states: by("STATE") });
}));

r.get("/stats", ah(async (_req, res) => {
  const [schools, students, courses] = await Promise.all([
    prisma.school.count({ where: { status: "ACTIVE" } }),
    prisma.user.count({ where: { role: "STUDENT", status: "ACTIVE" } }),
    prisma.course.count({ where: { status: "PUBLISHED" } }),
  ]);
  res.json({ schools, students, courses });
}));

// Tenant resolution: school subdomain (or ?school= in preview) -> public branding only
r.get("/tenant", ah(async (req, res) => {
  const sub = String(req.query.school || "").toLowerCase();
  if (!sub) return res.json({ tenant: null });
  const s = await prisma.school.findUnique({ where: { subdomain: sub } });
  if (!s || s.status !== "ACTIVE") return res.status(404).json({ detail: "This address is not available." });
  res.json({ tenant: { displayName: s.displayName, logoUrl: s.logoUrl, primaryColor: s.primaryColor, secondaryColor: s.secondaryColor, tagline: s.tagline, code: s.code, showPoweredBy: s.showPoweredBy } });
}));

r.post("/leads", ah(async (req, res) => {
  const body = validate(z.object({
    type: z.enum(["SCHOOL_DEMO", "STUDENT_ENQUIRY"]),
    name: z.string().min(2).max(100), email: z.string().email(), phone: z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile"),
    schoolName: z.string().max(150).optional().nullable(), city: z.string().max(80).optional().nullable(), message: z.string().max(1000).optional().nullable(),
  }), req.body);
  const lead = await prisma.lead.create({ data: body });
  res.status(201).json({ id: lead.id, ok: true });
}));

module.exports = { router: r, outline, courseInclude };
