// JWT session auth + server-side RBAC and tenant guards. Every protected route goes through these.
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const prisma = require("./prisma");
const { HttpError } = require("./http");

const COOKIE = "aes_token";
const ADMIN_IDLE_MIN = 30;

// Admin role -> permissions. Effective permissions = union of the admin's roles.
const ADMIN_ROLE_PERMS = {
  SUPER_ADMIN: ["*"],
  ONBOARDING_MANAGER: ["dashboard", "schools", "leads", "reports.schools"],
  CONTENT_MANAGER: ["dashboard", "courses", "master", "certificates"],
  FINANCE_MANAGER: ["dashboard", "orders", "coupons", "refunds", "invoices"],
  SUPPORT_EXECUTIVE: ["dashboard", "users", "orders.read", "support"],
};
const ADMIN_ROLES = Object.keys(ADMIN_ROLE_PERMS);
const RISKY_PAIRS = [
  ["FINANCE_MANAGER", "SUPPORT_EXECUTIVE"],
  ["FINANCE_MANAGER", "CONTENT_MANAGER"],
  ["FINANCE_MANAGER", "ONBOARDING_MANAGER"],
];

function permsFor(roles = []) {
  return [...new Set(roles.flatMap((r) => ADMIN_ROLE_PERMS[r] || []))];
}
function grantingRole(roles = [], perm) {
  return roles.find((r) => {
    const p = ADMIN_ROLE_PERMS[r] || [];
    return p.includes("*") || p.includes(perm) || p.includes(perm.split(".")[0]);
  });
}

const hashPassword = (p) => bcrypt.hash(p, 10);
const checkPassword = (p, h) => (h ? bcrypt.compare(p, h) : false);

async function issueSession(res, user, req) {
  const session = await prisma.session.create({
    data: { userId: user.id, userAgent: req.headers["user-agent"]?.slice(0, 200), ip: req.ip },
  });
  setCookie(res, user, session.id);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), failedLogins: 0, lockedUntil: null } });
  return session;
}

function setCookie(res, user, sid) {
  const expiresIn = user.role === "ADMIN" ? `${ADMIN_IDLE_MIN}m` : "7d";
  const token = jwt.sign({ sub: user.id, sid, role: user.role }, process.env.JWT_SECRET, { expiresIn });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    maxAge: user.role === "ADMIN" ? ADMIN_IDLE_MIN * 60 * 1000 : 7 * 24 * 3600 * 1000,
    path: "/",
  });
}

// Resolves the user from the cookie; checks the session is not revoked and the account is active.
async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE];
    if (!token) throw new HttpError(401, "Not signed in");
    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      throw new HttpError(401, "Session expired");
    }
    const session = await prisma.session.findUnique({ where: { id: payload.sid } });
    if (!session || session.revokedAt) throw new HttpError(401, "Session ended");
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, include: { school: true } });
    if (!user || user.status !== "ACTIVE") throw new HttpError(401, "Account is not active");
    if (user.role !== "ADMIN" && user.school && user.role !== "STUDENT" && user.school.status !== "ACTIVE") {
      throw new HttpError(403, "Your school is not active on Apna E-School");
    }
    // Admin sliding idle timeout: refresh token on every request.
    if (user.role === "ADMIN") {
      setCookie(res, user, session.id);
      prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
    }
    req.user = user;
    req.sessionId = session.id;
    req.perms = user.role === "ADMIN" ? permsFor(user.adminRoles) : [];
    next();
  } catch (e) {
    next(e);
  }
}

const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user.role) ? next() : next(new HttpError(403, "You do not have access to this area"));

const requirePerm = (perm) => (req, _res, next) => {
  if (req.user.role !== "ADMIN") return next(new HttpError(403, "Admin access only"));
  const p = req.perms;
  if (p.includes("*") || p.includes(perm) || p.includes(perm.split(".")[0])) {
    req.grantedBy = grantingRole(req.user.adminRoles, perm);
    return next();
  }
  next(new HttpError(403, `Your admin roles do not include '${perm}'`));
};

// Principal/Teacher must belong to a school; that schoolId scopes every query.
const requireSchool = (req, _res, next) =>
  req.user.schoolId ? next() : next(new HttpError(403, "No school linked to this account"));

module.exports = {
  COOKIE, ADMIN_ROLES, ADMIN_ROLE_PERMS, RISKY_PAIRS, permsFor,
  hashPassword, checkPassword, issueSession, authenticate, requireRole, requirePerm, requireSchool,
};
