// Course curriculum: Course -> Subject -> Chapter -> Topic (-> Subtopic) -> Resource.
// Live rows are those with deletedAt = null (removal is a soft delete so student progress is never lost).
// Edits are made on a draft document (Course.draft) and only reach students when an admin applies it.
const { z } = require("zod");
const prisma = require("./prisma");
const { HttpError } = require("./http");
const { sanitizeEmbed } = require("./services");

const LIVE = { deletedAt: null };
const byOrder = (a, b) => a.order - b.order;
const courseInclude = {
  subjects: { where: LIVE, orderBy: { order: "asc" } },
  chapters: { where: LIVE, include: { topics: { where: LIVE, include: { resources: { where: LIVE } } } } },
};
const PRIVATE_COURSE_FIELDS = ["draft", "draftVersion", "draftUpdatedAt", "draftUpdatedBy"];

function stripAnswers(quiz) {
  if (!quiz) return quiz;
  return { ...quiz, questions: (quiz.questions || []).map(({ correct, explanation, ...q }) => q) };
}

function groupSubjects(course) {
  const subjects = [...(course.subjects || [])].sort(byOrder);
  const chapters = [...(course.chapters || [])].sort(byOrder);
  const out = subjects.map((s) => ({ ...s, chapters: chapters.filter((c) => c.subjectId === s.id) }));
  const orphan = chapters.filter((c) => !subjects.some((s) => s.id === c.subjectId));
  if (orphan.length) {
    if (out.length) out[0].chapters = [...out[0].chapters, ...orphan];
    else out.push({ id: "default", name: course.subject, order: 0, chapters: orphan });
  }
  return out;
}

// Student/public-facing outline. Content (file references, quiz questions) only for unlocked topics.
function outline(course, { withContent = false, unlocked = false } = {}) {
  const base = { ...course };
  PRIVATE_COURSE_FIELDS.forEach((k) => delete base[k]);
  const mapTopic = (ch) => (t) => {
    const open = unlocked || t.isFreePreview;
    return {
      id: t.id, title: t.title, order: t.order, isFreePreview: t.isFreePreview, locked: !open,
      resources: [...t.resources].sort(byOrder).map((res) => ({
        id: res.id, type: res.type, title: res.title, durationSec: res.durationSec, source: res.source,
        downloadable: res.downloadable, hasAsset: !!res.assetId,
        ...(withContent && open ? { url: res.assetId ? null : res.url, embedUrl: res.embedUrl, quiz: stripAnswers(res.quiz) } : {}),
      })),
      subtopics: ch.topics.filter((s) => s.parentId === t.id).sort(byOrder).map(mapTopic(ch)),
    };
  };
  const subjects = groupSubjects(course).map((s) => ({
    id: s.id, name: s.name, order: s.order,
    chapters: s.chapters.map((ch) => ({ id: ch.id, title: ch.title, objectives: ch.objectives, order: ch.order, subjectId: s.id, topics: ch.topics.filter((t) => !t.parentId).sort(byOrder).map(mapTopic(ch)) })),
  }));
  base.subjects = subjects;
  base.chapters = subjects.flatMap((s) => s.chapters);
  return base;
}

// ---------- Draft document ----------
const resDoc = (r) => ({ id: r.id, type: r.type, title: r.title, source: r.source, url: r.url, assetId: r.assetId, embedUrl: r.embedUrl, durationSec: r.durationSec, downloadable: r.downloadable, quiz: r.quiz || null });
function docFromCourse(c) {
  const topicDoc = (ch) => (t) => ({ id: t.id, title: t.title, isFreePreview: t.isFreePreview, resources: [...t.resources].sort(byOrder).map(resDoc), subtopics: ch.topics.filter((s) => s.parentId === t.id).sort(byOrder).map(topicDoc(ch)) });
  return {
    details: {
      title: c.title, description: c.description, board: c.board, medium: c.medium || "", classes: c.classes,
      thumbnail: c.thumbnail || null, thumbnailAssetId: c.thumbnailAssetId || null, educatorName: c.educatorName || "", educatorBio: c.educatorBio || "",
      listPrice: c.listPrice, offerPrice: c.offerPrice, isFree: c.isFree, gstMode: c.gstMode, validityDays: c.validityDays,
      validUntil: c.validUntil ? new Date(c.validUntil).toISOString().slice(0, 10) : null, visibility: c.visibility, completionThreshold: c.completionThreshold,
    },
    subjects: groupSubjects(c).map((s) => ({ id: s.id, name: s.name, chapters: s.chapters.map((ch) => ({ id: ch.id, title: ch.title, objectives: ch.objectives || "", topics: ch.topics.filter((t) => !t.parentId).sort(byOrder).map(topicDoc(ch)) })) })),
  };
}

const id = z.string().max(64).optional().nullable();
const resourceZ = z.object({
  id, type: z.enum(["VIDEO", "PDF", "QUIZ", "PRACTICE"]), title: z.string().max(200), source: z.enum(["UPLOAD", "EMBED"]).default("UPLOAD"),
  url: z.string().max(2000).optional().nullable(), assetId: z.string().max(64).optional().nullable(), embedUrl: z.string().max(2000).optional().nullable(),
  durationSec: z.number().int().min(0).optional().nullable(), downloadable: z.boolean().default(false), quiz: z.any().optional().nullable(),
});
const topicZ = z.object({ id, title: z.string().max(200), isFreePreview: z.boolean().default(false), resources: z.array(resourceZ).max(200).default([]), subtopics: z.array(z.lazy(() => topicZ)).max(100).default([]) });
const detailsZ = z.object({
  title: z.string().max(150), description: z.string().max(10000), board: z.string().max(80), medium: z.string().max(80).optional().nullable(),
  classes: z.array(z.number().int().min(0).max(20)).max(20), thumbnail: z.string().max(2000).optional().nullable(), thumbnailAssetId: z.string().max(64).optional().nullable(),
  educatorName: z.string().max(120).optional().nullable(), educatorBio: z.string().max(2000).optional().nullable(),
  listPrice: z.number().int().min(0), offerPrice: z.number().int().min(0), isFree: z.boolean(), gstMode: z.enum(["INCLUDED", "EXTRA"]),
  validityDays: z.number().int().positive().optional().nullable(), validUntil: z.string().optional().nullable(),
  visibility: z.enum(["GLOBAL", "SCHOOL"]), completionThreshold: z.number().int().min(50).max(100),
});
const docZ = z.object({
  details: detailsZ,
  subjects: z.array(z.object({ id, name: z.string().max(80), chapters: z.array(z.object({ id, title: z.string().max(200), objectives: z.string().max(2000).optional().nullable(), topics: z.array(topicZ).max(200).default([]) })).max(200).default([]) })).max(30),
});
function parseDoc(raw) {
  const r = docZ.safeParse(raw);
  if (!r.success) throw new HttpError(422, "Invalid course data", r.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })));
  // normalise embeds server-side so stored drafts never hold raw iframe code
  const walk = (t) => { t.resources.forEach((x) => { if (x.type === "VIDEO" && x.source === "EMBED") x.embedUrl = sanitizeEmbed(x.embedUrl) || x.embedUrl; }); t.subtopics.forEach(walk); };
  r.data.subjects.forEach((s) => s.chapters.forEach((c) => c.topics.forEach(walk)));
  return r.data;
}

// Board -> Medium -> Class validity (master data driven).
async function curriculumOptions({ activeOnly = true } = {}) {
  const [md, maps] = await Promise.all([
    prisma.masterData.findMany({ where: { type: { in: ["BOARD", "MEDIUM", "CLASS", "SUBJECT"] }, ...(activeOnly ? { active: true } : {}) }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.curriculumMap.findMany(),
  ]);
  const pick = (t) => md.filter((m) => m.type === t).map((m) => ({ id: m.id, name: m.name, grade: m.grade }));
  return { boards: pick("BOARD"), mediums: pick("MEDIUM"), classes: pick("CLASS"), subjects: pick("SUBJECT"), maps: maps.map((m) => ({ boardId: m.boardId, mediumId: m.mediumId, classId: m.classId })) };
}
async function assertCombination(board, medium, grades) {
  const o = await curriculumOptions();
  const b = o.boards.find((x) => x.name === board);
  if (!b) return ["Select a valid board"];
  const m = o.mediums.find((x) => x.name === medium);
  if (!m || !o.maps.some((x) => x.boardId === b.id && x.mediumId === m.id)) return [`Medium "${medium || "-"}" is not offered for ${board}`];
  if (!grades.length) return ["Select at least one class"];
  const bad = grades.filter((g) => { const c = o.classes.find((x) => x.grade === g); return !c || !o.maps.some((x) => x.boardId === b.id && x.mediumId === m.id && x.classId === c.id); });
  return bad.length ? [`Class ${bad.join(", ")} is not offered for ${board} / ${medium}`] : [];
}

function allTopics(doc) { const out = []; const walk = (t) => { out.push(t); t.subtopics.forEach(walk); }; doc.subjects.forEach((s) => s.chapters.forEach((c) => c.topics.forEach(walk))); return out; }

// Full validation required before a draft can go live.
async function validateForApply(doc) {
  const e = [];
  const d = doc.details;
  if (d.title.trim().length < 3) e.push("Title must be at least 3 characters");
  if (d.description.trim().length < 10) e.push("Description must be at least 10 characters");
  e.push(...(await assertCombination(d.board, d.medium, d.classes)));
  if (!d.isFree && d.offerPrice > d.listPrice) e.push("Offer price cannot exceed list price");
  if (!d.isFree && d.listPrice <= 0) e.push("Set a price or mark the course free");
  if (!doc.subjects.length) e.push("Add at least one subject");
  const names = doc.subjects.map((s) => s.name.trim().toLowerCase());
  if (names.some((n) => !n)) e.push("Every subject needs a name");
  if (new Set(names).size !== names.length) e.push("Subject names must be unique within the course");
  doc.subjects.forEach((s) => s.chapters.forEach((c) => { if (c.title.trim().length < 2) e.push(`Subject "${s.name}": every chapter needs a title`); }));
  const assetIds = [];
  allTopics(doc).forEach((t) => {
    if (t.title.trim().length < 2) e.push("Every topic needs a title");
    t.resources.forEach((r) => {
      const where = `"${r.title || "Untitled"}" in topic "${t.title}"`;
      if (r.title.trim().length < 2) e.push(`Resource title missing in topic "${t.title}"`);
      if (r.type === "VIDEO" && r.source === "EMBED" && !sanitizeEmbed(r.embedUrl)) e.push(`${where}: only YouTube or Vimeo embeds are accepted`);
      if (r.type === "VIDEO" && r.source === "UPLOAD" && !r.assetId && !r.url) e.push(`${where}: upload a video file`);
      if (r.type === "PDF" && !r.assetId && !r.url) e.push(`${where}: upload a PDF`);
      if ((r.type === "QUIZ" || r.type === "PRACTICE") && !(r.quiz?.questions?.length)) e.push(`${where}: add at least one question`);
      if (r.assetId) assetIds.push([r.assetId, r.type]);
    });
  });
  if (d.thumbnailAssetId) assetIds.push([d.thumbnailAssetId, "THUMBNAIL"]);
  if (assetIds.length) {
    const found = await prisma.mediaAsset.findMany({ where: { id: { in: assetIds.map((a) => a[0]) } }, select: { id: true, kind: true } });
    assetIds.forEach(([aid, kind]) => { const f = found.find((x) => x.id === aid); if (!f || f.kind !== kind) e.push(`A ${kind.toLowerCase()} file is missing or invalid; upload it again`); });
  }
  return e;
}

function publishChecklist(doc) {
  const topics = allTopics(doc);
  const resources = topics.flatMap((t) => t.resources);
  return [
    { item: "Thumbnail", ok: !!(doc.details.thumbnailAssetId || doc.details.thumbnail) },
    { item: "Price set (or free)", ok: doc.details.isFree || doc.details.listPrice > 0 },
    { item: "At least one lesson", ok: resources.length > 0 },
    { item: "At least one free preview", ok: topics.some((t) => t.isFreePreview) },
  ];
}

const thumbUrl = (assetId) => `/api/media/thumb/${assetId}`;

// Applies a validated draft in ONE transaction: updates rows in place by id (so progress keeps pointing at the
// same resources), creates new rows, soft-deletes removed rows, then re-syncs progress locations.
async function applyDoc(courseId, doc, status) {
  const errors = await validateForApply(doc);
  if (status === "PUBLISHED") publishChecklist(doc).filter((x) => !x.ok).forEach((x) => errors.push(`Publish checklist: ${x.item}`));
  if (errors.length) throw new HttpError(422, errors[0], errors.map((m) => ({ item: m, ok: false })));
  const d = doc.details;
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const [subs, chs, tops, ress] = await Promise.all([
      tx.subject.findMany({ where: { courseId, ...LIVE }, select: { id: true } }),
      tx.chapter.findMany({ where: { courseId, ...LIVE }, select: { id: true } }),
      tx.topic.findMany({ where: { chapter: { courseId }, ...LIVE }, select: { id: true } }),
      tx.resource.findMany({ where: { topic: { chapter: { courseId } }, ...LIVE }, select: { id: true } }),
    ]);
    const own = (rows) => new Set(rows.map((r) => r.id));
    const S = own(subs); const C = own(chs); const T = own(tops); const R = own(ress);
    const keep = { S: new Set(), C: new Set(), T: new Set(), R: new Set() };
    await tx.course.update({ where: { id: courseId }, data: {
      title: d.title.trim(), description: d.description.trim(), board: d.board, medium: d.medium, classes: [...new Set(d.classes)].sort((a, b) => a - b),
      subject: doc.subjects[0].name.trim(), thumbnailAssetId: d.thumbnailAssetId || null, thumbnail: d.thumbnailAssetId ? thumbUrl(d.thumbnailAssetId) : d.thumbnail || null,
      educatorName: d.educatorName || null, educatorBio: d.educatorBio || null, listPrice: d.isFree ? 0 : d.listPrice, offerPrice: d.isFree ? 0 : d.offerPrice, isFree: d.isFree,
      gstMode: d.gstMode, validityDays: d.validityDays || null, validUntil: d.validUntil ? new Date(d.validUntil) : null, visibility: d.visibility,
      completionThreshold: d.completionThreshold, draft: null, draftUpdatedAt: null, draftUpdatedBy: null, draftVersion: { increment: 1 },
    } });
    const saveResource = async (r, topicId, order) => {
      const data = { topicId, order, type: r.type, title: r.title.trim(), source: r.type === "VIDEO" ? r.source : "UPLOAD", url: r.assetId ? null : r.url || null, assetId: r.assetId || null,
        embedUrl: r.type === "VIDEO" && r.source === "EMBED" ? sanitizeEmbed(r.embedUrl) : null, durationSec: r.durationSec || null, downloadable: r.type === "PDF" ? !!r.downloadable : false,
        quiz: r.type === "QUIZ" || r.type === "PRACTICE" ? r.quiz : undefined, processing: "READY" };
      if (r.id && R.has(r.id)) { await tx.resource.update({ where: { id: r.id }, data }); keep.R.add(r.id); } else keep.R.add((await tx.resource.create({ data })).id);
    };
    const saveTopic = async (t, chapterId, parentId, order) => {
      const data = { chapterId, parentId, order, title: t.title.trim(), isFreePreview: t.isFreePreview };
      let tid = t.id;
      if (tid && T.has(tid)) await tx.topic.update({ where: { id: tid }, data }); else tid = (await tx.topic.create({ data })).id;
      keep.T.add(tid);
      for (const [i, r] of t.resources.entries()) await saveResource(r, tid, i);
      for (const [i, s] of t.subtopics.entries()) await saveTopic(s, chapterId, tid, i);
    };
    let chOrder = 0;
    for (const [si, s] of doc.subjects.entries()) {
      let sid = s.id;
      if (sid && S.has(sid)) await tx.subject.update({ where: { id: sid }, data: { name: s.name.trim(), order: si } }); else sid = (await tx.subject.create({ data: { courseId, name: s.name.trim(), order: si } })).id;
      keep.S.add(sid);
      for (const c of s.chapters) {
        let cid = c.id;
        const data = { courseId, subjectId: sid, title: c.title.trim(), objectives: c.objectives || null, order: chOrder++ };
        if (cid && C.has(cid)) await tx.chapter.update({ where: { id: cid }, data }); else cid = (await tx.chapter.create({ data })).id;
        keep.C.add(cid);
        for (const [ti, t] of c.topics.entries()) await saveTopic(t, cid, null, ti);
      }
    }
    const gone = (set, kept) => [...set].filter((x) => !kept.has(x));
    await tx.resource.updateMany({ where: { id: { in: gone(R, keep.R) } }, data: { deletedAt: now } });
    await tx.topic.updateMany({ where: { id: { in: gone(T, keep.T) } }, data: { deletedAt: now } });
    await tx.chapter.updateMany({ where: { id: { in: gone(C, keep.C) } }, data: { deletedAt: now } });
    await tx.subject.updateMany({ where: { id: { in: gone(S, keep.S) } }, data: { deletedAt: now } });
    await tx.$executeRaw`UPDATE "Progress" p SET "topicId" = t."id", "chapterId" = ch."id", "subjectId" = ch."subjectId"
      FROM "Resource" r JOIN "Topic" t ON t."id" = r."topicId" JOIN "Chapter" ch ON ch."id" = t."chapterId"
      WHERE r."id" = p."resourceId" AND p."courseId" = ${courseId}`;
    return tx.course.findUnique({ where: { id: courseId } });
  }, { timeout: 30000 });
}

module.exports = { LIVE, courseInclude, outline, stripAnswers, docFromCourse, parseDoc, curriculumOptions, assertCombination, validateForApply, publishChecklist, applyDoc, thumbUrl, groupSubjects };
