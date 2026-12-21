// Course media in AWS S3: admin uploads (validated by real file signature), public course thumbnails,
// and admin-only preview access. Student access to lesson files lives in routes/student.js.
const os = require("os");
const fs = require("fs");
const express = require("express");
const multer = require("multer");
const prisma = require("../lib/prisma");
const { ah, HttpError } = require("../lib/http");
const { authenticate, requirePerm } = require("../lib/auth");
const storage = require("../lib/storage");

const r = express.Router();
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: storage.RULES.VIDEO.max } });

r.get("/status", authenticate, requirePerm("courses"), (_req, res) => res.json({ configured: storage.configured(), rules: Object.fromEntries(Object.entries(storage.RULES).map(([k, v]) => [k, { types: v.types, maxBytes: v.max, label: v.label }])) }));

r.post("/upload", authenticate, requirePerm("courses"), upload.single("file"), ah(async (req, res) => {
  const kind = String(req.query.kind || "").toUpperCase();
  try {
    const contentType = storage.validateFile(kind, req.file);
    const key = await storage.putFile(kind, req.file, contentType);
    const durationSec = kind === "VIDEO" && Number(req.body?.durationSec) > 0 ? Math.round(Number(req.body.durationSec)) : null;
    const a = await prisma.mediaAsset.create({ data: { kind, key, contentType, sizeBytes: req.file.size, originalName: storage.safeName(req.file.originalname), durationSec, createdBy: req.user.id } });
    res.status(201).json({ id: a.id, kind: a.kind, originalName: a.originalName, sizeBytes: a.sizeBytes, contentType: a.contentType, durationSec: a.durationSec, url: kind === "THUMBNAIL" ? `/api/media/thumb/${a.id}` : null });
  } finally {
    if (req.file?.path) fs.unlink(req.file.path, () => {});
  }
}));

// Course thumbnails are public catalogue images: redirect to a short-lived signed URL.
r.get("/thumb/:id", ah(async (req, res) => {
  const a = await prisma.mediaAsset.findUnique({ where: { id: req.params.id } });
  if (!a || a.kind !== "THUMBNAIL") throw new HttpError(404, "Image not found");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.redirect(302, await storage.signedUrl(a, { expiresIn: 900 }));
}));

const adminAsset = async (id) => {
  const a = await prisma.mediaAsset.findUnique({ where: { id } });
  if (!a) throw new HttpError(404, "File not found");
  return a;
};
r.get("/:id/url", authenticate, requirePerm("courses"), ah(async (req, res) => {
  res.json({ url: await storage.signedUrl(await adminAsset(req.params.id), { expiresIn: 4 * 3600 }) });
}));
r.get("/:id/file", authenticate, requirePerm("courses"), ah(async (req, res) => {
  await storage.streamAsset(await adminAsset(req.params.id), res, { download: req.query.download === "1" });
}));

// Preview of legacy (external https) PDFs for admins
r.get("/external-pdf", authenticate, requirePerm("courses"), ah(async (req, res) => {
  await storage.streamExternal(String(req.query.url || ""), "document.pdf", res, { download: req.query.download === "1" });
}));

module.exports = { router: r };
