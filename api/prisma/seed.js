// Idempotent demo seed: `node prisma/seed.js` (wipes and recreates demo data).
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");
const prisma = new PrismaClient();

const IMG = {
  c1: "https://images.pexels.com/photos/3231358/pexels-photo-3231358.jpeg?auto=compress&cs=tinysrgb&w=800",
  c2: "https://images.unsplash.com/photo-1686624386665-4cd01b96d0f6?crop=entropy&cs=srgb&fm=jpg&q=80&w=800",
  c3: "https://images.unsplash.com/photo-1571260899304-425eee4c7efc?crop=entropy&cs=srgb&fm=jpg&q=80&w=800",
  c4: "https://images.unsplash.com/photo-1573894999291-f440466112cc?crop=entropy&cs=srgb&fm=jpg&q=80&w=800",
  c5: "https://images.pexels.com/photos/3231359/pexels-photo-3231359.jpeg?auto=compress&cs=tinysrgb&w=800",
};
const VIDEO = "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4";
const VIDEO2 = "https://test-videos.co.uk/vids/jellyfish/mp4/h264/360/Jellyfish_360_10s_1MB.mp4";
const PDF = "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf";

const quiz = (topic) => ({
  durationSec: 300, passMark: 2, maxAttempts: 5,
  instructions: "Answer all questions. The quiz auto-submits when the timer ends.",
  questions: [
    { id: "q1", type: "SINGLE", text: `Which statement about ${topic} is correct?`, options: ["It is a basic concept", "It has no applications", "It was never studied", "None of these"], correct: "0", explanation: `${topic} is a foundational concept used widely.`, marks: 1 },
    { id: "q2", type: "TRUE_FALSE", text: `${topic} appears in the Class syllabus.`, options: ["True", "False"], correct: "0", explanation: "It is part of the prescribed syllabus.", marks: 1 },
    { id: "q3", type: "MULTI", text: "Select all good study habits.", options: ["Regular revision", "Skipping practice", "Solving examples", "Cramming the night before"], correct: ["0", "2"], explanation: "Revision and solving examples build understanding.", marks: 1 },
  ],
});

async function courseWithCurriculum(data, chapters) {
  const course = await prisma.course.create({ data: { medium: "English", ...data, subjects: { create: [{ name: data.subject, order: 0 }] } }, include: { subjects: true } });
  for (const [ci, ch] of chapters.entries()) {
    await prisma.chapter.create({
      data: {
        courseId: course.id, subjectId: course.subjects[0].id, title: ch.title, objectives: ch.objectives, order: ci,
        topics: {
          create: ch.topics.map((t, ti) => ({
            title: t, order: ti, isFreePreview: ci === 0 && ti === 0,
            resources: {
              create: [
                { type: "VIDEO", title: `${t} — Video lesson`, url: ti % 2 ? VIDEO2 : VIDEO, durationSec: 10, order: 0 },
                { type: "PDF", title: `${t} — Notes`, url: PDF, order: 1, downloadable: ti % 2 === 0 },
                ...(ti === ch.topics.length - 1 ? [{ type: "QUIZ", title: `${ch.title} — Chapter quiz`, order: 2, quiz: quiz(t) }] : []),
              ],
            },
          })),
        },
      },
    });
  }
  return course;
}

async function main() {
  const tables = ["Subject", "MediaAsset", "CurriculumMap", "AuditLog", "Notification", "Announcement", "QuizAttempt", "Progress", "WebhookEvent", "Order", "Coupon", "Enrollment", "Resource", "Topic", "Chapter", "ClassCourse", "SchoolCourse", "StudentCourseAssignment", "Course", "MasterData", "RegistrationRequest", "TeacherAssignment", "Section", "AcademicClass", "OtpChallenge", "Session", "User", "School", "Lead"];
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t}"`).join(", ")} CASCADE`);
  const pw = await bcrypt.hash("Demo@1234", 10);

  const master = { BOARD: ["CBSE", "ICSE", "Maharashtra State Board"], SUBJECT: ["Mathematics", "Science", "Physics", "English", "Social Science"], EXAM: ["JEE", "NEET", "UPSC", "MPSC", "Olympiad", "Scholarship"], LANGUAGE: ["English", "Hindi", "Marathi"], STREAM: ["Science", "Commerce", "Arts"], STATE: ["Maharashtra", "Delhi", "Karnataka", "Gujarat"] };
  master.MEDIUM = ["English", "Hindi", "Marathi"];
  for (const [type, names] of Object.entries(master)) await prisma.masterData.createMany({ data: names.map((name, i) => ({ type, name, sortOrder: i })) });
  await prisma.masterData.createMany({ data: [...Array(12)].map((_, i) => ({ type: "CLASS", name: `Class ${i + 1}`, grade: i + 1, sortOrder: i + 1 })) });
  // Valid Board -> Medium -> Class combinations (demo): CBSE English/Hindi 1-12, ICSE English 1-10, State Board English/Marathi 1-12
  const md = await prisma.masterData.findMany({ where: { type: { in: ["BOARD", "MEDIUM", "CLASS"] } } });
  const mid = (type, name) => md.find((m) => m.type === type && m.name === name).id;
  const combos = [["CBSE", "English", 12], ["CBSE", "Hindi", 12], ["ICSE", "English", 10], ["Maharashtra State Board", "English", 12], ["Maharashtra State Board", "Marathi", 12]];
  for (const [b, m, upTo] of combos) await prisma.curriculumMap.createMany({ data: [...Array(upTo)].map((_, i) => ({ boardId: mid("BOARD", b), mediumId: mid("MEDIUM", m), classId: mid("CLASS", `Class ${i + 1}`) })) });

  // Admins (two active Super Admins minimum)
  await prisma.user.createMany({ data: [
    { name: "Aarav Mehta", email: "superadmin@apnaeschool.com", role: "ADMIN", adminRoles: ["SUPER_ADMIN"], passwordHash: pw },
    { name: "Kavya Iyer", email: "superadmin2@apnaeschool.com", role: "ADMIN", adminRoles: ["SUPER_ADMIN"], passwordHash: pw },
    { name: "Rohan Desai", email: "content@apnaeschool.com", role: "ADMIN", adminRoles: ["CONTENT_MANAGER", "SUPPORT_EXECUTIVE"], passwordHash: pw },
    { name: "Neha Kapoor", email: "finance@apnaeschool.com", role: "ADMIN", adminRoles: ["FINANCE_MANAGER"], passwordHash: pw },
    { name: "Imran Shaikh", email: "onboarding@apnaeschool.com", role: "ADMIN", adminRoles: ["ONBOARDING_MANAGER"], passwordHash: pw },
  ] });

  const school = await prisma.school.create({ data: {
    code: "AES10234", legalName: "Delhi Public Academy Educational Trust", displayName: "Delhi Public Academy", boards: ["CBSE"], medium: "English",
    classFrom: 1, classTo: 12, address: "Sector 14, Kharghar", state: "Maharashtra", district: "Raigad", pin: "410210", phone: "02227741234",
    email: "office@dpa.edu.in", udise: "27251234567", academicYear: "2026-27", subdomain: "dpa", logoUrl: "/seed/dpa-logo.svg",
    primaryColor: "#1D4ED8", secondaryColor: "#0F172A", tagline: "Knowledge • Character • Service", status: "ACTIVE",
    signatureUrl: "/seed/signature.svg", signatoryName: "Dr. Sunita Rao", signatoryDesignation: "Principal", website: "https://dpa.edu.in",
  } });
  const school2 = await prisma.school.create({ data: {
    code: "AES20871", legalName: "St. Xavier E-Campus Society", displayName: "St. Xavier E-Campus", boards: ["ICSE"], medium: "English",
    classFrom: 5, classTo: 10, address: "MG Road", state: "Karnataka", district: "Bengaluru Urban", pin: "560001", phone: "08022334455",
    email: "admin@stxavier.edu.in", academicYear: "2026-27", subdomain: "stxavier", logoUrl: "/seed/sx-logo.svg",
    primaryColor: "#047857", secondaryColor: "#064E3B", status: "ACTIVE", requireApproval: false, signatoryName: "Fr. Thomas George",
  } });

  const principal = await prisma.user.create({ data: { name: "Dr. Sunita Rao", email: "principal@dpa.edu.in", mobile: "9820011111", role: "PRINCIPAL", schoolId: school.id, passwordHash: pw } });
  await prisma.user.create({ data: { name: "Fr. Thomas George", email: "principal@stxavier.edu.in", mobile: "9820022222", role: "PRINCIPAL", schoolId: school2.id, passwordHash: pw } });

  const c9 = await prisma.academicClass.create({ data: { schoolId: school.id, name: "Class 9", grade: 9, academicYear: "2026-27", sections: { create: [{ name: "A" }, { name: "B" }] } }, include: { sections: true } });
  const c10 = await prisma.academicClass.create({ data: { schoolId: school.id, name: "Class 10", grade: 10, academicYear: "2026-27", sections: { create: [{ name: "A" }, { name: "B" }] } }, include: { sections: true } });
  const sx8 = await prisma.academicClass.create({ data: { schoolId: school2.id, name: "Class 8", grade: 8, academicYear: "2026-27", sections: { create: [{ name: "A" }] } }, include: { sections: true } });
  const [s10A, s10B] = c10.sections.sort((a, b) => a.name.localeCompare(b.name));
  const s9A = c9.sections.find((s) => s.name === "A");

  const teacher = await prisma.user.create({ data: { name: "Mr. Vikram Joshi", email: "teacher@dpa.edu.in", mobile: "9820033333", role: "TEACHER", schoolId: school.id, employeeId: "DPA-T-021", qualification: "M.Sc. Mathematics, B.Ed.", passwordHash: pw } });
  await prisma.user.create({ data: { name: "Ms. Priya Nair", email: "teacher2@dpa.edu.in", mobile: "9820044444", role: "TEACHER", schoolId: school.id, employeeId: "DPA-T-034", qualification: "M.Sc. Physics", passwordHash: pw } });
  await prisma.teacherAssignment.createMany({ data: [
    { teacherId: teacher.id, classId: c10.id, sectionId: s10A.id, subject: "Mathematics" },
    { teacherId: teacher.id, classId: c10.id, sectionId: s10B.id, subject: "Mathematics" },
  ] });
  await prisma.section.update({ where: { id: s10A.id }, data: { classTeacherId: teacher.id } });

  const maths10 = await courseWithCurriculum({ slug: "cbse-class-10-mathematics", code: "C10MATH", title: "CBSE Class 10 Mathematics — Complete Course", description: "Full Class 10 Maths syllabus with concept videos, chapter notes and chapter quizzes aligned to the latest CBSE pattern.", board: "CBSE", classes: [10], subject: "Mathematics", thumbnail: IMG.c1, educatorName: "Anjali Verma", educatorBio: "12 years teaching CBSE Mathematics", listPrice: 4999, offerPrice: 2999, gstMode: "INCLUDED", validityDays: 365, status: "PUBLISHED", visibility: "GLOBAL" },
    [{ title: "Real Numbers", objectives: "Euclid's division lemma, fundamental theorem of arithmetic", topics: ["Euclid's Division Lemma", "Fundamental Theorem of Arithmetic"] },
     { title: "Polynomials", objectives: "Zeros of a polynomial and their relation with coefficients", topics: ["Zeros of a Polynomial", "Division Algorithm"] },
     { title: "Quadratic Equations", objectives: "Solving quadratics by factorisation and formula", topics: ["Factorisation Method", "Quadratic Formula"] }]);
  const science10 = await courseWithCurriculum({ slug: "cbse-class-10-science", code: "C10SCI", title: "CBSE Class 10 Science", description: "Physics, Chemistry and Biology for Class 10 with animated explanations and practice quizzes.", board: "CBSE", classes: [10], subject: "Science", thumbnail: IMG.c5, educatorName: "Rahul Kulkarni", listPrice: 4499, offerPrice: 2499, gstMode: "INCLUDED", validityDays: 365, status: "PUBLISHED", visibility: "GLOBAL" },
    [{ title: "Chemical Reactions", topics: ["Types of Reactions", "Balancing Equations"] }, { title: "Light — Reflection", topics: ["Laws of Reflection", "Spherical Mirrors"] }]);
  const maths9 = await courseWithCurriculum({ slug: "cbse-class-9-mathematics", code: "C9MATH", title: "CBSE Class 9 Mathematics", description: "Build strong Class 9 foundations — number systems, polynomials and geometry with chapter quizzes.", board: "CBSE", classes: [9], subject: "Mathematics", thumbnail: IMG.c3, educatorName: "Anjali Verma", listPrice: 3999, offerPrice: 1999, gstMode: "EXTRA", validityDays: 365, status: "PUBLISHED", visibility: "GLOBAL" },
    [{ title: "Number Systems", topics: ["Irrational Numbers", "Real Numbers and Decimal Expansion"] }]);
  const jee = await courseWithCurriculum({ slug: "jee-foundation-physics", code: "JEEPHY", title: "JEE Foundation — Physics", description: "Early JEE preparation for Classes 11–12: mechanics fundamentals and problem-solving practice.", board: "CBSE", classes: [11, 12], subject: "Physics", thumbnail: IMG.c2, educatorName: "Dr. S. Banerjee", listPrice: 9999, offerPrice: 6999, gstMode: "INCLUDED", validityDays: 730, status: "PUBLISHED", visibility: "GLOBAL" },
    [{ title: "Kinematics", topics: ["Motion in a Straight Line", "Projectile Motion"] }]);
  const english = await courseWithCurriculum({ slug: "spoken-english-basics", code: "ENGFREE", title: "Spoken English Basics (Free)", description: "A free starter course on everyday spoken English for school students.", board: "CBSE", classes: [6, 7, 8, 9, 10], subject: "English", thumbnail: IMG.c4, educatorName: "Meera Pillai", listPrice: 0, offerPrice: 0, isFree: true, status: "PUBLISHED", visibility: "GLOBAL" },
    [{ title: "Introductions", topics: ["Greeting People", "Talking About Yourself"] }]);
  await courseWithCurriculum({ slug: "maharashtra-board-class-10-marathi-draft", medium: "Marathi", code: "C10MAR", title: "Class 10 Marathi (Draft)", description: "Draft course awaiting content review before publishing.", board: "Maharashtra State Board", classes: [10], subject: "English", listPrice: 1999, offerPrice: 1499, status: "IN_REVIEW", visibility: "GLOBAL" },
    [{ title: "Gadya", topics: ["Path 1"] }]);

  await prisma.schoolCourse.createMany({ data: [maths10, science10, maths9, english].map((c) => ({ schoolId: school.id, courseId: c.id })) });
  await prisma.schoolCourse.createMany({ data: [english].map((c) => ({ schoolId: school2.id, courseId: c.id })) });
  await prisma.classCourse.createMany({ data: [{ classId: c10.id, courseId: maths10.id }, { classId: c10.id, courseId: science10.id }, { classId: c9.id, courseId: maths9.id }] });

  const mk = (name, email, mobile, sec, cls, roll, extra = {}) => prisma.user.create({ data: { name, email, mobile, role: "STUDENT", schoolId: school.id, classId: cls.id, sectionId: sec.id, rollNo: roll, admissionNo: `DPA${roll}${cls.grade}`, board: "CBSE", academicYear: "2026-27", passwordHash: pw, guardianName: "Parent of " + name.split(" ")[0], guardianMobile: "98" + mobile.slice(2), ...extra } });
  const ananya = await mk("Ananya Sharma", "student@dpa.edu.in", "9811100001", s10A, c10, "01");
  const kabir = await mk("Kabir Singh", "kabir@dpa.edu.in", "9811100002", s10A, c10, "02");
  const isha = await mk("Isha Patel", "isha@dpa.edu.in", "9811100003", s10B, c10, "03");
  await mk("Arjun Reddy", "arjun@dpa.edu.in", "9811100004", s10B, c10, "04");
  await mk("Sara Khan", "sara@dpa.edu.in", "9811100005", s9A, c9, "05");
  await prisma.user.create({ data: { name: "Leo Fernandes", email: "leo@stxavier.edu.in", mobile: "9811100009", role: "STUDENT", schoolId: school2.id, classId: sx8.id, sectionId: sx8.sections[0].id, rollNo: "11", board: "ICSE", academicYear: "2026-27", passwordHash: pw } });
  const indie = await prisma.user.create({ data: { name: "Rhea Gupta", email: "independent@apnaeschool.com", mobile: "9811100010", role: "STUDENT", passwordHash: pw } });

  // Pending school-code registration
  const pend = await prisma.user.create({ data: { name: "Dev Malhotra", email: "dev.m@example.com", mobile: "9811100011", role: "STUDENT", status: "PENDING_APPROVAL", passwordHash: pw } });
  await prisma.registrationRequest.create({ data: { schoolId: school.id, studentId: pend.id, name: pend.name, email: pend.email, mobile: pend.mobile, className: "Class 10" } });

  // Paid orders -> enrollments
  let n = 1;
  async function paidOrder(student, course, daysAgo, method = "upi") {
    const total = course.offerPrice; const taxable = Math.round(total / 1.18);
    const paidAt = new Date(Date.now() - daysAgo * 86400000);
    const o = await prisma.order.create({ data: { number: `AES00000${n}`, studentId: student.id, courseId: course.id, courseTitle: course.title, listAmount: total, taxable, gst: total - taxable, total, status: "PAID", razorpayOrderId: `order_SEED${n}`, razorpayPaymentId: `pay_SEED${n}`, method, invoiceNo: `AES/2026-27/0000${n}`, paidAt, createdAt: paidAt, timeline: [{ at: paidAt.toISOString(), status: "PAID", note: "Seeded" }] } });
    n += 1;
    await prisma.enrollment.create({ data: { studentId: student.id, courseId: course.id, source: "PURCHASE", orderId: o.id, startAt: paidAt, expiresAt: new Date(paidAt.getTime() + 365 * 86400000) } });
  }
  await paidOrder(ananya, maths10, 6);
  await paidOrder(kabir, maths10, 3, "card");
  await paidOrder(isha, science10, 1);
  await paidOrder(indie, jee, 2, "netbanking");
  await prisma.enrollment.create({ data: { studentId: ananya.id, courseId: english.id, source: "FREE" } });

  // Some progress for Ananya
  const res = await prisma.resource.findMany({ where: { topic: { chapter: { courseId: maths10.id } } }, orderBy: [{ topic: { chapter: { order: "asc" } } }, { topic: { order: "asc" } }, { order: "asc" }], take: 3 });
  for (const [i, r] of res.entries()) await prisma.progress.create({ data: { studentId: ananya.id, resourceId: r.id, courseId: maths10.id, positionSec: i === 2 ? 4 : 10, watchedSec: i === 2 ? 4 : 10, watchedRanges: [[0, i === 2 ? 4 : 10]], durationSec: r.durationSec, pct: i < 2 ? 100 : r.type === "VIDEO" ? 40 : 0, completed: i < 2, completedAt: i < 2 ? new Date() : null, topicId: r.topicId } });
  await prisma.$executeRawUnsafe(`UPDATE "Progress" p SET "chapterId" = t."chapterId", "subjectId" = c."subjectId" FROM "Topic" t JOIN "Chapter" c ON c."id" = t."chapterId" WHERE t."id" = p."topicId"`);

  await prisma.coupon.createMany({ data: [
    { code: "WELCOME20", type: "PERCENT", value: 20, maxDiscount: 1000, perUserLimit: 1, usageLimit: 500 },
    { code: "FLAT500", type: "FLAT", value: 500, minOrder: 2000 },
  ] });
  await prisma.announcement.create({ data: { schoolId: school.id, title: "Unit test schedule released", body: "Class 10 unit tests begin next Monday. Revise chapters 1–3 on Apna E-School.", audience: "ALL_STUDENTS", createdBy: principal.id } });
  await prisma.notification.createMany({ data: [
    { userId: ananya.id, title: "📢 Unit test schedule released", body: "Class 10 unit tests begin next Monday." },
    { userId: ananya.id, title: "New lesson added", body: "Quadratic Formula lesson is now live in Class 10 Mathematics." },
    { userId: teacher.id, title: "New class assignment", body: "You were assigned Class 10 for Mathematics." },
  ] });
  await prisma.lead.create({ data: { type: "SCHOOL_DEMO", name: "Mr. Anil Kumar", email: "anil@sunriseschool.in", phone: "9876543210", schoolName: "Sunrise International School", city: "Nagpur", message: "Interested in LMS for 900 students" } });
  console.log("Seed complete");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
