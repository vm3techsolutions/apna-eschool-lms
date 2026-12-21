// Shared HTTP helpers: typed errors, async wrapper, zod validation, pagination, masking.
class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function validate(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    const details = r.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    throw new HttpError(422, details[0] ? `${details[0].field}: ${details[0].message}` : "Invalid input", details);
  }
  return r.data;
}

function paginate(req) {
  const page = Math.max(1, parseInt(req.query.page || "1", 10));
  const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize || "20", 10)));
  return { skip: (page - 1) * pageSize, take: pageSize, page, pageSize };
}

function maskEmail(e) {
  if (!e) return e;
  const [u, d] = e.split("@");
  return `${u.slice(0, 2)}***@${d}`;
}
function maskMobile(m) {
  if (!m) return m;
  return `${m.slice(0, 2)}******${m.slice(-2)}`;
}

function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ detail: err.message, errors: err.details });
  }
  if (err.code === "P2002") {
    return res.status(409).json({ detail: `Duplicate value for ${(err.meta?.target || []).join(", ")}` });
  }
  if (err.code === "P2025") return res.status(404).json({ detail: "Not found" });
  if (err.name === "MulterError") return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 422).json({ detail: err.code === "LIMIT_FILE_SIZE" ? "File is too large" : err.message });
  if (err.$metadata) { // AWS SDK (S3)
    console.error("S3 error:", err.name, err.$metadata.httpStatusCode);
    const denied = [401, 403].includes(err.$metadata.httpStatusCode) || ["AccessDenied", "InvalidAccessKeyId", "SignatureDoesNotMatch"].includes(err.name);
    if (err.name === "NoSuchKey") return res.status(404).json({ detail: "This file is unavailable right now" });
    return res.status(502).json({ detail: denied ? "File storage rejected the request (check the AWS key permissions)" : "File storage is unavailable, please retry" });
  }
  console.error(err);
  res.status(500).json({ detail: "Internal server error" });
}

module.exports = { HttpError, ah, validate, paginate, maskEmail, maskMobile, errorHandler };
