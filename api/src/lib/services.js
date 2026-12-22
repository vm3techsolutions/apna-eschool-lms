// Cross-module services: audit log, notifications, entitlement checks, embed sanitising, storage.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const prisma = require("./prisma");

let s3Client;
const s3Configured = () => Boolean(process.env.AWS_S3_BUCKET && process.env.AWS_ACCESS_KEY_ID);
function getS3Client() {
  if (!s3Client) {
    const { S3Client } = require("@aws-sdk/client-s3");
    s3Client = new S3Client({ region: process.env.AWS_REGION });
  }
  return s3Client;
}

async function audit(req, action, entity, entityId, before, after) {
  await prisma.auditLog.create({
    data: {
      actorId: req.user?.id,
      actorName: req.user?.name,
      actorRole: req.user ? (req.user.role === "ADMIN" ? req.user.adminRoles.join("+") : req.user.role) : "PUBLIC",
      grantedBy: req.grantedBy || null,
      action, entity, entityId: entityId || null,
      before: before ?? undefined, after: after ?? undefined,
      ip: req.ip,
    },
  });
}

async function notify(userIds, title, body) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  await prisma.notification.createMany({ data: ids.map((userId) => ({ userId, title, body })) });
}

// Entitlement = active, unexpired enrollment (purchase / free / admin grant). Assignment alone never grants access (decision D-03/D-04).
async function activeEnrollment(studentId, courseId) {
  const e = await prisma.enrollment.findUnique({ where: { studentId_courseId: { studentId, courseId } } });
  if (!e || e.status !== "ACTIVE") return null;
  if (e.expiresAt && e.expiresAt < new Date()) return null;
  return e;
}

function expiryFor(course, from = new Date()) {
  if (course.validUntil) return course.validUntil;
  if (course.validityDays) return new Date(from.getTime() + course.validityDays * 86400000);
  return null;
}

// Courses a school student may see/buy: school-available courses + class assignments + student assignments.
async function assignedCourseIds(student) {
  if (!student.schoolId) return [];
  const [cls, own] = await Promise.all([
    student.classId ? prisma.classCourse.findMany({ where: { classId: student.classId } }) : [],
    prisma.studentCourseAssignment.findMany({ where: { studentId: student.id } }),
  ]);
  return [...new Set([...cls.map((c) => c.courseId), ...own.map((c) => c.courseId)])];
}

// Embed safety: accept URL or iframe code from approved hosts only; rebuild a clean embed URL.
const ALLOWED_HOSTS = ["youtube.com", "www.youtube.com", "youtu.be", "vimeo.com", "player.vimeo.com", "www.youtube-nocookie.com"];
function sanitizeEmbed(input) {
  if (!input) return null;
  let raw = String(input).trim();
  const m = raw.match(/src\s*=\s*["']([^"']+)["']/i);
  if (m) raw = m[1];
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" || !ALLOWED_HOSTS.includes(u.hostname)) return null;
  let id;
  if (u.hostname === "youtu.be") id = u.pathname.slice(1);
  else if (u.hostname.includes("youtube")) id = u.searchParams.get("v") || u.pathname.split("/embed/")[1];
  if (id) return `https://www.youtube-nocookie.com/embed/${id.replace(/[^\w-]/g, "")}`;
  const vid = u.pathname.split("/").filter(Boolean).pop();
  if (u.hostname.includes("vimeo") && /^\d+$/.test(vid || "")) return `https://player.vimeo.com/video/${vid}`;
  return null;
}

// Storage: AWS S3 when configured, otherwise local disk (dev fallback).
const UPLOAD_DIR = path.join(__dirname, "..", "..", "uploads");
async function storeFile(file) {
  const ext = path.extname(file.originalname || "").toLowerCase().replace(/[^.\w]/g, "");
  const key = `uploads/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}${ext}`;
  if (s3Configured()) {
    const { PutObjectCommand } = require("@aws-sdk/client-s3");
    await getS3Client().send(new PutObjectCommand({ Bucket: process.env.AWS_S3_BUCKET, Key: key, Body: file.buffer, ContentType: file.mimetype }));
    return { key, url: `/api/files/${key}`, storage: "s3" };
  }
  const dest = path.join(UPLOAD_DIR, key.replace(/^uploads\//, ""));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, file.buffer);
  return { key, url: `/api/files/${key}`, storage: "local" };
}

async function streamStoredFile(key, res) {
  const { GetObjectCommand } = require("@aws-sdk/client-s3");
  const object = await getS3Client().send(new GetObjectCommand({ Bucket: process.env.AWS_S3_BUCKET, Key: key }));
  res.setHeader("Content-Type", object.ContentType || "application/octet-stream");
  if (object.ContentLength) res.setHeader("Content-Length", object.ContentLength);
  object.Body.pipe(res);
}

function cleanSvg(buf) {
  return Buffer.from(
    buf.toString("utf8")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, "")
      .replace(/javascript:/gi, "")
  );
}

function hexLuminance(hex) {
  const c = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastWithWhite(hex) {
  return (1.05) / (hexLuminance(hex) + 0.05);
}

module.exports = {
  audit, notify, activeEnrollment, expiryFor, assignedCourseIds, sanitizeEmbed, ALLOWED_HOSTS,
  storeFile, streamStoredFile, s3Configured, cleanSvg, contrastWithWhite, UPLOAD_DIR,
};
