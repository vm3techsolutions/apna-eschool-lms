# Apna E-School: Living Spec (Phase 1: core end-to-end journey)

## Stack (as the SRS requires)
- Frontend: Next.js App Router, JavaScript/JSX only (`/app/frontend/src/app`), Tailwind, Redux Toolkit + RTK Query (`src/store`), and Lucide icons. All calls go through `src/lib/api.js` to relative `/api`.
- Backend: Node.js + Express (`/app/api/src`, port 8002), Prisma + PostgreSQL (`/app/api/prisma`), JWT in httpOnly cookies, and bcrypt.
- POD-ONLY: `/app/backend/server.py` is a dev adapter. It starts Postgres (`api/scripts/dev-db.sh`, data in `/app/api/.pgdata`) and Express, then proxies `:8001/api` to `:8002`. It is not part of production. On Hostinger or AWS, run `node api/src/server.js` and `next start` behind a reverse proxy.
- Reseed: `cd /app/api && node prisma/seed.js` (wipes the dev database and reseeds it).

## Roles and login
- Students, teachers and principals sign in at `/login` with email, mobile or username plus a password. Principals can activate accounts at `/activate`.
- Platform admins sign in at `/admin/login` with a password, then a one-time code (MFA). Admin sub-roles: SUPER_ADMIN, CONTENT_MANAGER, SUPPORT_EXECUTIVE, FINANCE_MANAGER and ONBOARDING_MANAGER. Each sub-role is limited to its permitted pages.
- The server enforces RBAC and tenant scope on every query. Principals and teachers only see records from their own school.

## Core flows
1. Public site: home, course catalogue and detail (free preview), registration (independent, or school-linked pending approval), leads.
2. Purchase: create order with coupon quote → simulated Razorpay → server HMAC verify (idempotent) → enrolment + GST invoice. Failure path records FAILED.
3. Learning: player (video/notes/quiz), resume, progress %, quiz attempts.
4. Principal: teachers, students (bulk add), classes/sections, approvals, course availability per class, progress, announcements, school profile.
5. Teacher: assigned classes, students, courses, enrolment progress.
6. Admin: dashboard KPIs/charts, schools (onboarding/detail), courses + curriculum builder, master data, users/support, sales & payments (orders, refunds, coupons), leads, audit log, admin users.

## Resolved decisions
- D-02: Teachers see nothing payment-based (no prices, paid status, invoices, revenue).
- D-03/D-04: When a Principal assigns a course to a class, the course becomes available to that class only. Students still buy it, and access is granted only after the payment is verified.
- Payments: Razorpay is SIMULATED in this phase (gateway="simulated"). No real money moves.

## Open decisions (still not built; need product-owner input)
Email/SMS provider (D-17), media/S3 storage, live Razorpay keys, refund lifecycle details, guardian consent, formal exams workflow, live classes/doubts, CMS, school-created courses, school suspension entitlement rules.
