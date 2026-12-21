// Transactional email over SMTP (Nodemailer). One pooled transporter per process.
// Env: EMAIL_USER, EMAIL_PASSWORD, EMAIL_HOST, EMAIL_PORT (465 implicit TLS | 587 STARTTLS), EMAIL_FROM_NAME.
// Never logs passwords, one-time codes or links; EmailLog stores only template / recipient / status.
const nodemailer = require("nodemailer");
const prisma = require("./prisma");

let transporter = null;
const configured = () => !!(process.env.EMAIL_USER && process.env.EMAIL_PASSWORD && process.env.EMAIL_HOST && process.env.EMAIL_PORT);
// Preview pods expose codes/links on screen only when email could not be delivered (never in production).
const devExpose = () => process.env.DEV_EXPOSE_OTP === "true";

function transport() {
  if (!transporter) {
    const port = Number(process.env.EMAIL_PORT);
    transporter = nodemailer.createTransport({
      pool: true, maxConnections: 3, maxMessages: 100,
      host: process.env.EMAIL_HOST, port, secure: port === 465, requireTLS: port !== 465,
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASSWORD },
      connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 30000,
      disableFileAccess: true, disableUrlAccess: true,
    });
  }
  return transporter;
}
const from = () => ({ name: process.env.EMAIL_FROM_NAME || "Apna E-School", address: process.env.EMAIL_USER });

async function verify() {
  if (!configured()) return { ok: false, error: "Email (SMTP) is not configured" };
  try { await transport().verify(); return { ok: true }; } catch (e) { return { ok: false, error: friendly(e) }; }
}
function friendly(e) {
  if (e.code === "EAUTH") return "SMTP login failed (check EMAIL_USER / EMAIL_PASSWORD)";
  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS"].includes(e.code)) return "Could not reach the SMTP server (check EMAIL_HOST / EMAIL_PORT)";
  return e.responseCode ? `SMTP server rejected the message (${e.responseCode})` : "Email could not be sent";
}

// Returns { sent: boolean, error? }. Never throws. eventKey makes the send at-most-once.
async function sendEmail({ template, to, subject, text, html, eventKey }) {
  if (eventKey && (await prisma.emailLog.findUnique({ where: { eventKey } }))?.status === "SENT") return { sent: true, duplicate: true };
  const log = (data) => (eventKey
    ? prisma.emailLog.upsert({ where: { eventKey }, create: { template, to, subject, eventKey, ...data }, update: data })
    : prisma.emailLog.create({ data: { template, to, subject, ...data } })).catch(() => {});
  if (!configured()) { await log({ status: "SKIPPED", error: "not configured" }); return { sent: false, error: "Email is not configured" }; }
  try {
    const info = await transport().sendMail({ from: from(), to, subject, text, html });
    await log({ status: "SENT", messageId: info.messageId, error: null });
    return { sent: true };
  } catch (e) {
    const error = friendly(e);
    console.error("email send failed:", template, e.code || "", e.responseCode || "");
    await log({ status: "FAILED", error });
    return { sent: false, error };
  }
}

// ---------- templates ----------
const esc = (v) => String(v ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c]);
const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
function layout(title, bodyHtml) {
  return `<!doctype html><html><body style="margin:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#FF7301;padding:16px 24px;color:#fff;font-size:18px;font-weight:bold">Apna E-School</td></tr>
<tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>${bodyHtml}</td></tr>
<tr><td style="padding:16px 24px;background:#fafafa;color:#777;font-size:12px">This is an automated message from Apna E-School. Please do not reply.</td></tr>
</table></td></tr></table></body></html>`;
}
const button = (url, label) => `<p style="margin:24px 0"><a href="${esc(url)}" style="background:#FF7301;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block">${esc(label)}</a></p><p style="font-size:12px;color:#777">Or open this link: <br><a href="${esc(url)}" style="color:#FF7301;word-break:break-all">${esc(url)}</a></p>`;

const templates = {
  adminOtp: ({ name, code, minutes }) => ({
    template: "ADMIN_OTP", subject: `${code} is your Apna E-School admin sign-in code`,
    text: `Hello ${name},\n\nYour admin sign-in code is ${code}. It expires in ${minutes} minutes and can be used once.\nIf you did not try to sign in, change your password immediately.`,
    html: layout("Your sign-in code", `<p>Hello ${esc(name)},</p><p>Use this code to finish signing in to the Admin console:</p><p style="font-size:32px;letter-spacing:6px;font-weight:bold;margin:16px 0">${esc(code)}</p><p>It expires in ${minutes} minutes and can be used once. If you did not try to sign in, change your password immediately.</p>`),
  }),
  passwordReset: ({ name, url }) => ({
    template: "PASSWORD_RESET", subject: "Reset your Apna E-School password",
    text: `Hello ${name},\n\nReset your password using this link (valid for 1 hour, single use):\n${url}\n\nIf you did not request this, you can ignore this email.`,
    html: layout("Reset your password", `<p>Hello ${esc(name)},</p><p>We received a request to reset your password. This link is valid for 1 hour and can be used once.</p>${button(url, "Set a new password")}<p>If you did not request this, you can ignore this email.</p>`),
  }),
  invite: ({ name, url, role, schoolName, days }) => ({
    template: "INVITE", subject: `Activate your Apna E-School ${role.toLowerCase()} account`,
    text: `Hello ${name},\n\nYou have been invited to Apna E-School as ${role.toLowerCase()}${schoolName ? ` at ${schoolName}` : ""}.\nActivate your account and set your password (link valid for ${days} days):\n${url}`,
    html: layout("Activate your account", `<p>Hello ${esc(name)},</p><p>You have been invited to Apna E-School as <b>${esc(role.toLowerCase())}</b>${schoolName ? ` at <b>${esc(schoolName)}</b>` : ""}.</p><p>Activate your account and set your password. The link is valid for ${days} days.</p>${button(url, "Activate account")}`),
  }),
  receipt: ({ name, order, invoiceUrl, gstRate }) => ({
    template: "PAYMENT_RECEIPT", subject: `Payment receipt ${order.invoiceNo} · ${order.courseTitle}`,
    text: `Hello ${name},\n\nThank you for your purchase. "${order.courseTitle}" is now in My Courses.\n\nInvoice: ${order.invoiceNo}\nOrder: ${order.number}\nPaid on: ${new Date(order.paidAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}\nList price: ${inr(order.listAmount)}\nDiscount${order.couponCode ? ` (${order.couponCode})` : ""}: -${inr(order.discount)}\nTaxable value: ${inr(order.taxable)}\nGST (${gstRate}%): ${inr(order.gst)}\nTotal paid: ${inr(order.total)}\nPayment method: ${order.method || "-"}\nPayment ID: ${order.razorpayPaymentId || "-"}\n\nView / download your invoice: ${invoiceUrl}`,
    html: layout("Payment received", `<p>Hello ${esc(name)},</p><p>Thank you for your purchase. <b>${esc(order.courseTitle)}</b> is now in My Courses.</p>
<table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:14px;margin:16px 0">
${[["Invoice", order.invoiceNo], ["Order", order.number], ["Paid on", new Date(order.paidAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })], ["List price", inr(order.listAmount)], [`Discount${order.couponCode ? ` (${order.couponCode})` : ""}`, `-${inr(order.discount)}`], ["Taxable value", inr(order.taxable)], [`GST (${gstRate}%)`, inr(order.gst)]].map(([k, v]) => `<tr><td style="border-bottom:1px solid #eee;color:#555">${esc(k)}</td><td align="right" style="border-bottom:1px solid #eee">${esc(v)}</td></tr>`).join("")}
<tr><td style="font-weight:bold;padding-top:10px">Total paid</td><td align="right" style="font-weight:bold;padding-top:10px">${esc(inr(order.total))}</td></tr></table>
<p style="font-size:12px;color:#777">Payment method: ${esc(order.method || "-")} · Payment ID: ${esc(order.razorpayPaymentId || "-")}</p>${button(invoiceUrl, "View invoice")}`),
  }),
  test: () => ({ template: "TEST", subject: "Apna E-School test email", text: "Your SMTP settings work. Emails from Apna E-School will be delivered from this address.", html: layout("SMTP is working", "<p>Your SMTP settings work. Emails from Apna E-School will be delivered from this address.</p>") }),
};

// Public base URL for links: the browser's origin (same site that made the request), else APP_URL.
function baseUrl(req) {
  const o = req?.headers?.origin;
  if (o && /^https?:\/\/[^/]+$/.test(o)) return o;
  return (process.env.PUBLIC_APP_URL || process.env.APP_URL || "").replace(/\/$/, "");
}

const ROLE = { ADMIN: "Admin", PRINCIPAL: "Principal", TEACHER: "Teacher", STUDENT: "Student" };
// Invitation / activation email for a newly created (INVITED) account. Never throws.
async function sendInvite(req, user, { token, schoolName, days = 7 }) {
  if (!user.email) return { sent: false, error: "No email address on file" };
  const url = `${baseUrl(req)}/activate?token=${token}`;
  return sendEmail({ to: user.email, ...templates.invite({ name: user.name, url, role: ROLE[user.role] || user.role, schoolName, days }) });
}

module.exports = { configured, devExpose, verify, sendEmail, templates, baseUrl, sendInvite };
