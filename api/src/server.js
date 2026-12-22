require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const prisma = require("./lib/prisma");
const { ah, HttpError, errorHandler } = require("./lib/http");
const { authenticate, requireRole } = require("./lib/auth");
const { storeFile, streamStoredFile, s3Configured, cleanSvg, UPLOAD_DIR } = require("./lib/services");
const pay = require("./lib/payments");

const app = express();
app.set("trust proxy", true);
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());

// Razorpay webhook needs the raw body for signature verification; idempotent by event id.
app.post("/api/payments/webhook", express.raw({ type: "*/*" }), ah(async (req, res) => {
  const raw = req.body.toString("utf8");
  if (!pay.verifyWebhook(raw, req.headers["x-razorpay-signature"])) throw new HttpError(400, "Invalid webhook signature");
  const evt = JSON.parse(raw);
  const eventId = req.headers["x-razorpay-event-id"] || `${evt.event}:${evt.payload?.payment?.entity?.id}`;
  const exists = await prisma.webhookEvent.findUnique({ where: { eventId } });
  if (exists) return res.json({ ok: true, duplicate: true });
  await prisma.webhookEvent.create({ data: { eventId, type: evt.event, payload: evt } });
  const p = evt.payload?.payment?.entity;
  if (evt.event === "payment.captured" && p) await pay.markOrderPaid(p.order_id, p.id, p.method, "webhook");
  res.json({ ok: true });
}));

app.use(express.json({ limit: "2mb" }));

// Host isolation: Admin API is never served through a school address.
app.use("/api/admin", (req, _res, next) => {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
  const root = (process.env.ROOT_DOMAIN || "").toLowerCase();
  if (root && host.endsWith(`.${root}`) && !host.startsWith("admin.")) return next(new HttpError(404, "Not found"));
  next();
});

app.get("/api", (_req, res) => res.json({ service: "apna-eschool-api", ok: true }));
app.get("/api/health", ah(async (_req, res) => { await prisma.$queryRaw`SELECT 1`; res.json({ ok: true, db: "ok", gateway: pay.simulated() ? "simulated" : "live" }); }));

app.use("/api/auth", require("./routes/auth").router);
app.use("/api/public", require("./routes/public").router);
app.use("/api/admin", require("./routes/admin").router);
app.use("/api/principal", require("./routes/principal").router);
app.use("/api/teacher", require("./routes/teacher").router);
app.use("/api/student", require("./routes/student").router);
app.use("/api/media", require("./routes/media").router);

// Uploads (logos, signatures, thumbnails, PDFs). S3 when configured, local disk otherwise.
const IMG = ["image/png", "image/jpeg", "image/svg+xml", "image/webp"];
const upload = multer({ limits: { fileSize: 50 * 1024 * 1024 } });
const KIND_RULES = { logo: { types: IMG, max: 2 }, signature: { types: ["image/png", "image/jpeg"], max: 1 }, thumbnail: { types: IMG, max: 2 }, pdf: { types: ["application/pdf"], max: 25 }, video: { types: ["video/mp4", "video/webm"], max: 50 } };
app.post("/api/uploads", authenticate, requireRole("ADMIN", "PRINCIPAL"), upload.single("file"), ah(async (req, res) => {
  const kind = String(req.query.kind || "");
  const rule = KIND_RULES[kind];
  if (!rule) throw new HttpError(422, "Unknown upload kind");
  if (!req.file) throw new HttpError(422, "file is required");
  if (!rule.types.includes(req.file.mimetype)) throw new HttpError(422, `Allowed types: ${rule.types.join(", ")}`);
  if (req.file.size > rule.max * 1024 * 1024) throw new HttpError(422, `Maximum ${rule.max} MB`);
  if (req.file.mimetype === "image/svg+xml") req.file.buffer = cleanSvg(req.file.buffer);
  res.status(201).json(await storeFile(req.file));
}));
app.get("/api/files/uploads/*", ah(async (req, res) => {
  const segments = String(req.params[0] || "").split(/[\\/]+/);
  if (!segments.length || segments.some((part) => !part || part === "." || part === "..")) throw new HttpError(404, "File not found");
  if (s3Configured()) {
    await streamStoredFile(`uploads/${segments.join("/")}`, res);
    return;
  }
  const root = path.resolve(UPLOAD_DIR);
  const p = path.resolve(root, ...segments);
  if (!p.startsWith(`${root}${path.sep}`) || !fs.existsSync(p)) throw new HttpError(404, "File not found");
  res.sendFile(p);
}));

app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));
app.use(errorHandler);

const port = Number(process.env.PORT || 8002);
app.listen(port, "0.0.0.0", () => {
  console.log(`Apna E-School API on :${port}`);
  require("./lib/mailer").verify().then((v) => console.log(v.ok ? "SMTP ready" : `SMTP not ready: ${v.error}`));
});
