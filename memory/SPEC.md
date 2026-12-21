# Apna E-School: Living Spec

## Stack (as the SRS requires)
- Frontend: Next.js App Router, JavaScript/JSX only (`/app/frontend/src/app`), Tailwind, Redux Toolkit + RTK Query (`src/store`), and Lucide icons. All calls go through `src/lib/api.js` to relative `/api`. PDFs render with pdfjs-dist; its worker is copied to `public/pdf.worker.min.mjs` on postinstall.
- Backend: Node.js + Express (`/app/api/src`, port 8002), Prisma + PostgreSQL (`/app/api/prisma`, migrations in `prisma/migrations`), JWT in httpOnly cookies, and bcrypt.
- Media: AWS S3 private bucket (`src/lib/storage.js`). Env vars: AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, AWS_S3_BUCKET. Uploads stream through the API (multer to a temp file, then a multipart S3 upload). The real file signature is checked before anything is stored.
- POD-ONLY: `/app/backend/server.py` is a dev adapter. It runs a watchdog that starts Postgres (`api/scripts/dev-db.sh`, data in `/app/api/.pgdata`) and Express, then proxies `:8001/api` to `:8002`. It is not part of production.
- Reseed: `cd /app/api && node prisma/seed.js` (wipes the dev database and reseeds it). Apply migrations with `npx prisma migrate deploy`.

## Roles and login
- Students, teachers and principals sign in at `/login`. Platform admins sign in at `/admin/login` with a password, then a one-time code. The server enforces RBAC and tenant scope; credentials are in `memory/test_credentials.md`.

## Course module (v2)
- **Structure:** Course → Subject → Chapter → Topic (→ Subtopic) → Resource (VIDEO upload/embed, PDF, QUIZ, PRACTICE). A course can hold several subjects. `Course.subject` stores the first subject, used by catalogue filters. Removing an item soft-deletes it (`deletedAt`) so student progress is kept.
- **Board → Medium → Class:** comes from master data (types BOARD, MEDIUM, CLASS with `grade`) plus `CurriculumMap` rows (the valid triples). Admins edit these in Master data → "Board · Medium · Class". The server rejects invalid combinations (`lib/curriculum.js assertCombination`). The UI resets dependent selections when an earlier one changes.
- **Draft / Update flow:** the builder edits a draft document. "Save draft" (shown only when there are unsaved changes; "Save course" when creating) runs `PUT /api/admin/courses/:id/draft` with an optimistic `draftVersion` lock (stale saves get 409). "Update course" runs `POST /api/admin/courses/:id/apply` after a confirm modal. It applies everything in one transaction, updating rows by id and soft-deleting removed ones. Published courses must still pass the publish checklist. Students only ever see live rows.
- **Preview:** `/admin/courses/:id/preview?source=live|draft` uses the shared `components/course/CoursePlayer.js` in preview mode: thumbnail, description, price, subjects and the full curriculum, with no tracking.
- **Media endpoints:** `POST /api/media/upload?kind=THUMBNAIL|VIDEO|PDF` (admin); `GET /api/media/thumb/:id` (public redirect to a signed URL); `GET /api/media/:id/url` and `/:id/file` (admin preview). For students: `GET /api/student/resources/:id/video` (signed URL, legacy URL or embed) and `GET /api/student/resources/:id/file[?download=1]` (streams the PDF same-origin; download needs `Resource.downloadable`; viewing needs an entitlement or a free-preview topic).
- **Progress:** `POST /api/student/progress` takes `{resourceId, positionSec, durationSec, segments:[[from,to]], ended, clientTs}`. The server merges segments into unique `watchedRanges` inside a row-locked transaction, so duplicates and retries are harmless and re-watching or seeking can't complete a video. A video completes when watched ≥ `Course.completionThreshold`% (admin sets 50–100, default 90). Stale positions (older `clientTs`) are ignored. Rows store student, course, subject, chapter, topic, resource, watched/total seconds, %, position and timestamps. The client queues segments in localStorage and flushes every 10s, on pause, on end, on lesson change, on page hide (sendBeacon) and on reconnect. YouTube and Vimeo are tracked through their player APIs.
- **Aggregation:** `lib/progress.js courseTree/studentProgress`. Resource pct is 100 if completed, otherwise the watched % (videos); course, subject, chapter and topic pct is the mean over live resources. Status is Not started, In progress or Completed. Students, teachers, principals and admins (course → Enrolments tab) all use this same code.

## Email (Nodemailer over SMTP)
- `api/src/lib/mailer.js` sets up one pooled transporter from EMAIL_USER, EMAIL_PASSWORD, EMAIL_HOST, EMAIL_PORT (465 uses TLS from the start, anything else uses STARTTLS) and EMAIL_FROM_NAME (default "Apna E-School"). The From address is EMAIL_USER.
- Emails are sent with HTML and plain-text versions. Every attempt is logged in `EmailLog` (template, recipient, status, error), never codes or links. Receipts use `eventKey receipt:<orderId>` so each is sent at most once, whether the payment is confirmed by checkout or by the webhook.
- **Sent emails:**
  - Admin one-time sign-in code: on `/auth/admin/login`.
  - Password reset link: on `/auth/forgot-password`. The response is the same whether or not the account exists.
  - Activation/invite links: Principal (school create, resend, change), Admin user, Teacher, and Student (single or bulk).
  - Payment receipt: after a verified payment.
- **When email can't be sent:** the code or link shows on screen only when DEV_EXPOSE_OTP=true (preview). In production, admin sign-in returns 503 "couldn't send your code", and the forgot-password response stays generic. Admin invite screens still show the link and whether the email was sent.
- **Admin endpoints:** `GET /api/admin/email/status` (SMTP configured, recent deliveries) and `POST /api/admin/email/test` (checks the SMTP connection and sends a test email to the signed-in admin).

## Resolved decisions
- D-02: Teachers see nothing payment-based. D-03/D-04: assigning a course to a class only makes it available; students still buy it. Payments: Razorpay is SIMULATED.
- Video completion threshold: set by the admin per course. PDF download: set by the admin per PDF (viewing is always allowed with access). Existing courses were migrated to one subject named after their old subject.

## Open decisions
Email/SMS provider, live Razorpay keys, refund lifecycle, guardian consent, formal exams workflow, live classes, CMS, school-created courses.
