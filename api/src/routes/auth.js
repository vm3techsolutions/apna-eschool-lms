const express = require("express");
const crypto = require("crypto");
const { z } = require("zod");
const prisma = require("../lib/prisma");
const { ah, validate, HttpError, maskEmail } = require("../lib/http");
const { hashPassword, checkPassword, issueSession, authenticate, permsFor, COOKIE } = require("../lib/auth");
const { audit, notify } = require("../lib/services");

const r = express.Router();
const LOCK_AFTER = 5;
const LOCK_MIN = 15;
const mailer = require("../lib/mailer");

function publicUser(u) {
  return {
    id: u.id, name: u.name, email: u.email, mobile: u.mobile, role: u.role, adminRoles: u.adminRoles,
    permissions: u.role === "ADMIN" ? permsFor(u.adminRoles) : [], status: u.status,
    schoolId: u.schoolId, classId: u.classId, sectionId: u.sectionId, board: u.board, academicYear: u.academicYear,
    admissionNo: u.admissionNo, rollNo: u.rollNo, guardianName: u.guardianName, guardianMobile: u.guardianMobile,
    school: u.school ? {
      id: u.school.id, displayName: u.school.displayName, code: u.school.code, logoUrl: u.school.logoUrl,
      primaryColor: u.school.primaryColor, secondaryColor: u.school.secondaryColor, subdomain: u.school.subdomain,
      tagline: u.school.tagline, showPoweredBy: u.school.showPoweredBy,
    } : null,
  };
}

async function findByIdentifier(identifier) {
  const id = identifier.trim().toLowerCase();
  return prisma.user.findFirst({
    where: { OR: [{ email: id }, { mobile: identifier.trim() }, { username: id }] },
    include: { school: true },
  });
}

async function checkCredentials(identifier, password) {
  const user = await findByIdentifier(identifier);
  if (!user) throw new HttpError(401, "Invalid credentials");
  if (user.lockedUntil && user.lockedUntil > new Date()) throw new HttpError(423, "Account temporarily locked after repeated failed sign-ins. Try again later.");
  const ok = await checkPassword(password, user.passwordHash);
  if (!ok) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: failed, lockedUntil: failed >= LOCK_AFTER ? new Date(Date.now() + LOCK_MIN * 60000) : null },
    });
    await prisma.auditLog.create({ data: { actorId: user.id, actorName: user.name, actorRole: user.role, action: "auth.signin_failed", entity: "user", entityId: user.id } });
    throw new HttpError(401, "Invalid credentials");
  }
  if (user.status === "PENDING_APPROVAL") throw new HttpError(403, "Your registration is waiting for your school Principal's approval.");
  if (user.status === "INVITED") throw new HttpError(403, "Please activate your account from the invitation link first.");
  if (user.status !== "ACTIVE") throw new HttpError(403, `Your account is ${user.status.toLowerCase()}.`);
  return user;
}

// Principal / Teacher / Student sign-in (username, email or mobile + password)
r.post("/login", ah(async (req, res) => {
  const body = validate(z.object({ identifier: z.string().min(3), password: z.string().min(1) }), req.body);
  const user = await checkCredentials(body.identifier, body.password);
  if (user.role === "ADMIN") throw new HttpError(403, "Admins must sign in from the Admin console.");
  if (user.school && user.role !== "STUDENT" && user.school.status !== "ACTIVE") throw new HttpError(403, "Your school is not active on Apna E-School.");
  await issueSession(res, user, req);
  res.json({ user: publicUser(user) });
}));

// Admin step 1: email + password -> OTP challenge (mandatory second step)
r.post("/admin/login", ah(async (req, res) => {
  const body = validate(z.object({ email: z.string().email(), password: z.string().min(1) }), req.body);
  const user = await checkCredentials(body.email, body.password);
  if (user.role !== "ADMIN") throw new HttpError(403, "Not an admin account");
  const code = String(crypto.randomInt(100000, 999999));
  const ch = await prisma.otpChallenge.create({
    data: { userId: user.id, codeHash: await hashPassword(code), expiresAt: new Date(Date.now() + 5 * 60000) },
  });
  const mail = await mailer.sendEmail({ to: user.email, ...mailer.templates.adminOtp({ name: user.name, code, minutes: 5 }) });
  // Production: the code only ever travels by email. Preview pods show it on screen when email could not be delivered.
  if (!mail.sent && !mailer.devExpose()) {
    await prisma.otpChallenge.update({ where: { id: ch.id }, data: { usedAt: new Date() } });
    throw new HttpError(503, "We couldn't send your sign-in code right now. Please try again in a few minutes.");
  }
  res.json({ mfaRequired: true, challengeId: ch.id, channel: "email", sentTo: maskEmail(user.email), emailSent: mail.sent, devOtp: !mail.sent && mailer.devExpose() ? code : undefined });
}));

// Admin step 2: verify OTP -> session
r.post("/admin/verify-otp", ah(async (req, res) => {
  const body = validate(z.object({ challengeId: z.string(), code: z.string().length(6) }), req.body);
  const ch = await prisma.otpChallenge.findUnique({ where: { id: body.challengeId } });
  if (!ch || ch.usedAt || ch.expiresAt < new Date() || ch.attempts >= 5) throw new HttpError(401, "Code expired. Sign in again.");
  const ok = await checkPassword(body.code, ch.codeHash);
  if (!ok) {
    await prisma.otpChallenge.update({ where: { id: ch.id }, data: { attempts: { increment: 1 } } });
    throw new HttpError(401, "Incorrect code");
  }
  await prisma.otpChallenge.update({ where: { id: ch.id }, data: { usedAt: new Date() } });
  const user = await prisma.user.findUnique({ where: { id: ch.userId }, include: { school: true } });
  const knownDevice = await prisma.session.findFirst({ where: { userId: user.id, userAgent: req.headers["user-agent"]?.slice(0, 200) } });
  await issueSession(res, user, req);
  if (!knownDevice) await notify([user.id], "New device sign-in", "Your admin account was signed in from a new device.");
  req.user = user;
  await audit(req, "auth.admin_signin", "user", user.id);
  res.json({ user: publicUser(user) });
}));

r.post("/logout", ah(async (req, res) => {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const p = require("jsonwebtoken").verify(token, process.env.JWT_SECRET);
      await prisma.session.update({ where: { id: p.sid }, data: { revokedAt: new Date() } });
    } catch { /* already invalid */ }
  }
  res.clearCookie(COOKIE, { path: "/" });
  res.json({ ok: true });
}));

r.get("/me", authenticate, ah(async (req, res) => res.json({ user: publicUser(req.user) })));

const pw = z.string().min(8, "Password must be at least 8 characters").regex(/[A-Za-z]/, "Password needs a letter").regex(/\d/, "Password needs a number");

// Student self-registration: independent, or school-linked via school code (pending Principal approval by default)
r.post("/register", ah(async (req, res) => {
  const body = validate(z.object({
    name: z.string().min(2).max(100),
    email: z.string().email(),
    mobile: z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile"),
    password: pw,
    schoolCode: z.string().optional().nullable(),
    className: z.string().optional().nullable(),
  }), req.body);
  const email = body.email.toLowerCase();
  const dup = await prisma.user.findFirst({ where: { OR: [{ email }, { mobile: body.mobile }] } });
  if (dup) throw new HttpError(409, "An account with this email or mobile already exists");
  let school = null;
  if (body.schoolCode) {
    school = await prisma.school.findUnique({ where: { code: body.schoolCode.trim().toUpperCase() } });
    if (!school || school.status !== "ACTIVE") throw new HttpError(404, "School code not found or school not active");
  }
  const needsApproval = school ? school.requireApproval : false;
  const user = await prisma.user.create({
    data: {
      name: body.name, email, mobile: body.mobile, passwordHash: await hashPassword(body.password), role: "STUDENT",
      status: needsApproval ? "PENDING_APPROVAL" : "ACTIVE", schoolId: school && !needsApproval ? school.id : null,
    },
  });
  if (school) {
    await prisma.registrationRequest.create({
      data: { schoolId: school.id, studentId: user.id, name: body.name, email, mobile: body.mobile, className: body.className, status: needsApproval ? "PENDING" : "APPROVED" },
    });
    const principals = await prisma.user.findMany({ where: { schoolId: school.id, role: "PRINCIPAL", status: "ACTIVE" } });
    if (needsApproval) await notify(principals.map((p) => p.id), "New student registration", `${body.name} requested to join using the school code.`);
  }
  if (!needsApproval) {
    const full = await prisma.user.findUnique({ where: { id: user.id }, include: { school: true } });
    await issueSession(res, full, req);
    return res.json({ status: "ACTIVE", user: publicUser(full) });
  }
  res.json({ status: "PENDING_APPROVAL", message: `Request sent to ${school.displayName}. You can sign in once the Principal approves it.` });
}));

// Invitation acceptance (Principal 7 days, Admin 48h, Teacher/Student invites)
r.get("/invite/:token", ah(async (req, res) => {
  const u = await prisma.user.findUnique({ where: { inviteToken: req.params.token }, include: { school: true } });
  if (!u || !u.inviteExpires || u.inviteExpires < new Date()) throw new HttpError(410, "This invitation link has expired. Ask for a new one.");
  res.json({ name: u.name, email: u.email, role: u.role, school: u.school?.displayName || null });
}));

r.post("/invite/accept", ah(async (req, res) => {
  const body = validate(z.object({ token: z.string(), password: pw }), req.body);
  const u = await prisma.user.findUnique({ where: { inviteToken: body.token } });
  if (!u || !u.inviteExpires || u.inviteExpires < new Date()) throw new HttpError(410, "This invitation link has expired.");
  const user = await prisma.user.update({
    where: { id: u.id },
    data: { passwordHash: await hashPassword(body.password), status: "ACTIVE", inviteToken: null, inviteExpires: null },
    include: { school: true },
  });
  if (user.role === "PRINCIPAL" && user.school?.status === "PENDING") {
    await prisma.school.update({ where: { id: user.schoolId }, data: { status: "ACTIVE" } });
  }
  req.user = user;
  await audit(req, "auth.invite_accepted", "user", user.id);
  res.json({ ok: true, role: user.role });
}));

r.post("/change-password", authenticate, ah(async (req, res) => {
  const body = validate(z.object({ current: z.string(), next: pw }), req.body);
  if (!(await checkPassword(body.current, req.user.passwordHash))) throw new HttpError(400, "Current password is incorrect");
  await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await hashPassword(body.next) } });
  // Password change signs out all other sessions
  await prisma.session.updateMany({ where: { userId: req.user.id, revokedAt: null, NOT: { id: req.sessionId } }, data: { revokedAt: new Date() } });
  await audit(req, "auth.password_changed", "user", req.user.id);
  res.json({ ok: true });
}));

r.post("/forgot-password", ah(async (req, res) => {
  const body = validate(z.object({ identifier: z.string().min(3) }), req.body);
  const user = await findByIdentifier(body.identifier);
  let devLink;
  if (user && user.email && user.status !== "INACTIVE") {
    const token = crypto.randomBytes(24).toString("hex");
    await prisma.user.update({ where: { id: user.id }, data: { inviteToken: token, inviteExpires: new Date(Date.now() + 3600000) } });
    const url = `${mailer.baseUrl(req)}/activate?token=${token}`;
    const mail = await mailer.sendEmail({ to: user.email, ...mailer.templates.passwordReset({ name: user.name, url }) });
    if (!mail.sent && mailer.devExpose()) devLink = `/activate?token=${token}`;
  }
  // Same response whether or not the account exists (no account enumeration)
  res.json({ ok: true, message: "If the account exists, a reset link has been sent to its email address.", devLink });
}));

// Notification centre for every role
r.get("/notifications", authenticate, ah(async (req, res) => res.json(await prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: "desc" }, take: 100 }))));
r.post("/notifications/read-all", authenticate, ah(async (req, res) => { await prisma.notification.updateMany({ where: { userId: req.user.id, read: false }, data: { read: true } }); res.json({ ok: true }); }));

r.get("/sessions", authenticate, ah(async (req, res) => {
  const s = await prisma.session.findMany({ where: { userId: req.user.id, revokedAt: null }, orderBy: { lastSeenAt: "desc" } });
  res.json(s.map((x) => ({ ...x, current: x.id === req.sessionId })));
}));
r.post("/sessions/revoke-others", authenticate, ah(async (req, res) => {
  await prisma.session.updateMany({ where: { userId: req.user.id, revokedAt: null, NOT: { id: req.sessionId } }, data: { revokedAt: new Date() } });
  res.json({ ok: true });
}));

module.exports = { router: r, publicUser };
