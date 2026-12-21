// AWS S3 storage for course media (private bucket). Keys are generated server-side; the browser never
// sees credentials. Viewing uses short-lived presigned URLs or same-origin streaming through the API.
const fs = require("fs");
const crypto = require("crypto");
const { S3Client, GetObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");
const { Upload } = require("@aws-sdk/lib-storage");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { HttpError } = require("./http");

let client = null;
const bucket = () => process.env.AWS_S3_BUCKET;
function configured() {
  return !!(process.env.AWS_S3_BUCKET && process.env.AWS_REGION && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
}
function s3() {
  if (!configured()) throw new HttpError(503, "File storage (AWS S3) is not configured yet");
  if (!client) client = new S3Client({ region: process.env.AWS_REGION, requestHandler: { requestTimeout: 120000 } });
  return client;
}

// Upload/kind rules. Size limits are bytes; magic = leading-byte signatures checked on the real file.
const RULES = {
  THUMBNAIL: { types: ["image/jpeg", "image/png", "image/webp"], max: 5 * 1024 * 1024, label: "JPG, PNG or WebP up to 5 MB" },
  PDF: { types: ["application/pdf"], max: 100 * 1024 * 1024, label: "PDF up to 100 MB" },
  VIDEO: { types: ["video/mp4", "video/webm"], max: 2 * 1024 * 1024 * 1024, label: "MP4 or WebM up to 2 GB" },
};
function sniff(head) {
  const hex = head.toString("hex");
  if (hex.startsWith("ffd8ff")) return "image/jpeg";
  if (hex.startsWith("89504e470d0a1a0a")) return "image/png";
  if (head.slice(0, 4).toString() === "RIFF" && head.slice(8, 12).toString() === "WEBP") return "image/webp";
  if (head.slice(0, 5).toString() === "%PDF-") return "application/pdf";
  if (head.slice(4, 8).toString() === "ftyp") return "video/mp4";
  if (hex.startsWith("1a45dfa3")) return "video/webm";
  return null;
}
function validateFile(kind, file) {
  const rule = RULES[kind];
  if (!rule) throw new HttpError(422, "Unknown media kind");
  if (!file) throw new HttpError(422, "file is required");
  const fd = fs.openSync(file.path, "r");
  const head = Buffer.alloc(16);
  fs.readSync(fd, head, 0, 16, 0);
  fs.closeSync(fd);
  const real = sniff(head);
  if (!real || !rule.types.includes(real)) throw new HttpError(422, `Invalid file. Allowed: ${rule.label}`);
  if (file.size > rule.max) throw new HttpError(422, `File too large. Allowed: ${rule.label}`);
  return real;
}

async function putFile(kind, file, contentType) {
  const ext = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "application/pdf": ".pdf", "video/mp4": ".mp4", "video/webm": ".webm" }[contentType];
  const key = `course-media/${kind.toLowerCase()}/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}${ext}`;
  await new Upload({
    client: s3(),
    params: { Bucket: bucket(), Key: key, Body: fs.createReadStream(file.path), ContentType: contentType },
    queueSize: 4, partSize: 8 * 1024 * 1024,
  }).done();
  const head = await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
  if (Number(head.ContentLength) !== file.size) throw new HttpError(502, "Upload verification failed, please retry");
  return key;
}

const safeName = (n) => String(n || "file").replace(/[^\w.() -]/g, "_").slice(0, 120) || "file";

async function signedUrl(asset, { download = false, expiresIn = 3600 } = {}) {
  return getSignedUrl(s3(), new GetObjectCommand({
    Bucket: bucket(), Key: asset.key, ResponseContentType: asset.contentType,
    ResponseContentDisposition: `${download ? "attachment" : "inline"}; filename="${safeName(asset.originalName)}"`,
  }), { expiresIn });
}

// Stream an object through the API (same-origin: PDF.js rendering and reliable downloads).
async function streamAsset(asset, res, { download = false } = {}) {
  const obj = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: asset.key }));
  res.setHeader("Content-Type", asset.contentType);
  if (obj.ContentLength) res.setHeader("Content-Length", obj.ContentLength);
  res.setHeader("Content-Disposition", `${download ? "attachment" : "inline"}; filename="${safeName(asset.originalName)}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  obj.Body.pipe(res);
}

// Legacy resources point at an external https file URL; stream it the same way (https only).
async function streamExternal(url, name, res, { download = false, contentType = "application/pdf" } = {}) {
  let u;
  try { u = new URL(url); } catch { throw new HttpError(404, "File unavailable"); }
  if (u.protocol !== "https:") throw new HttpError(404, "File unavailable");
  const r = await fetch(u, { signal: AbortSignal.timeout(30000), redirect: "follow" });
  if (!r.ok || !r.body) throw new HttpError(502, "The file could not be fetched right now");
  const buf = Buffer.from(await r.arrayBuffer());
  if (contentType === "application/pdf" && buf.slice(0, 5).toString() !== "%PDF-") throw new HttpError(502, "The stored file is not a valid PDF");
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", buf.length);
  res.setHeader("Content-Disposition", `${download ? "attachment" : "inline"}; filename="${safeName(name)}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.end(buf);
}

module.exports = { configured, RULES, validateFile, putFile, signedUrl, streamAsset, streamExternal, safeName };
