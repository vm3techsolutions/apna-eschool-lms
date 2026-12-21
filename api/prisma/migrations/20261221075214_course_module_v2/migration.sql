-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "subjectId" TEXT;

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "completionThreshold" INTEGER NOT NULL DEFAULT 90,
ADD COLUMN     "draft" JSONB,
ADD COLUMN     "draftUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "draftUpdatedBy" TEXT,
ADD COLUMN     "draftVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "medium" TEXT,
ADD COLUMN     "thumbnailAssetId" TEXT;

-- AlterTable
ALTER TABLE "MasterData" ADD COLUMN     "grade" INTEGER;

-- AlterTable
ALTER TABLE "Progress" ADD COLUMN     "chapterId" TEXT,
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "durationSec" INTEGER,
ADD COLUMN     "pct" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "positionAt" TIMESTAMP(3),
ADD COLUMN     "subjectId" TEXT,
ADD COLUMN     "topicId" TEXT,
ADD COLUMN     "watchedRanges" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Resource" ADD COLUMN     "assetId" TEXT,
ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Topic" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CurriculumMap" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "mediumId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,

    CONSTRAINT "CurriculumMap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "originalName" TEXT NOT NULL,
    "durationSec" INTEGER,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subject" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CurriculumMap_boardId_mediumId_idx" ON "CurriculumMap"("boardId", "mediumId");

-- CreateIndex
CREATE UNIQUE INDEX "CurriculumMap_boardId_mediumId_classId_key" ON "CurriculumMap"("boardId", "mediumId", "classId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_key_key" ON "MediaAsset"("key");

-- CreateIndex
CREATE INDEX "Subject_courseId_idx" ON "Subject"("courseId");

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chapter" ADD CONSTRAINT "Chapter_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------- Data backfill (preserves existing courses and student progress) ----------
-- 1) Every existing course gets one subject (named after its current subject); its chapters move under it.
INSERT INTO "Subject" ("id", "courseId", "name", "order")
SELECT gen_random_uuid()::text, c."id", c."subject", 0 FROM "Course" c
WHERE NOT EXISTS (SELECT 1 FROM "Subject" s WHERE s."courseId" = c."id");
UPDATE "Chapter" ch SET "subjectId" = s."id" FROM "Subject" s WHERE s."courseId" = ch."courseId" AND ch."subjectId" IS NULL;

-- 2) Progress rows get their curriculum location + watched ranges / % derived from what was stored.
UPDATE "Progress" p SET "topicId" = t."id", "chapterId" = ch."id", "subjectId" = ch."subjectId"
FROM "Resource" r JOIN "Topic" t ON t."id" = r."topicId" JOIN "Chapter" ch ON ch."id" = t."chapterId"
WHERE r."id" = p."resourceId";
UPDATE "Progress" p SET "watchedRanges" = jsonb_build_array(jsonb_build_array(0, p."watchedSec")) WHERE p."watchedSec" > 0;
UPDATE "Progress" p SET "pct" = CASE WHEN p."completed" THEN 100
  WHEN r."type" = 'VIDEO' AND COALESCE(r."durationSec", 0) > 0 THEN LEAST(99, (p."watchedSec" * 100) / r."durationSec") ELSE 0 END,
  "durationSec" = r."durationSec", "completedAt" = CASE WHEN p."completed" THEN p."updatedAt" ELSE NULL END
FROM "Resource" r WHERE r."id" = p."resourceId";

-- 3) Master data: Medium + Class lists (editable by admins), existing courses default to English medium.
INSERT INTO "MasterData" ("id", "type", "name", "sortOrder")
SELECT gen_random_uuid()::text, 'MEDIUM', m.name, ROW_NUMBER() OVER (ORDER BY m.name) - 1
FROM (SELECT DISTINCT "medium" AS name FROM "School" WHERE "medium" <> '' UNION SELECT 'English') m
ON CONFLICT ("type", "name") DO NOTHING;
INSERT INTO "MasterData" ("id", "type", "name", "grade", "sortOrder")
SELECT gen_random_uuid()::text, 'CLASS', 'Class ' || g, g, g FROM generate_series(1, 12) g
ON CONFLICT ("type", "name") DO UPDATE SET "grade" = EXCLUDED."grade";
UPDATE "Course" SET "medium" = 'English' WHERE "medium" IS NULL;
-- Initial valid combinations: every existing board x medium x class (admins prune/extend in Master data).
INSERT INTO "CurriculumMap" ("id", "boardId", "mediumId", "classId")
SELECT gen_random_uuid()::text, b."id", m."id", c."id"
FROM "MasterData" b, "MasterData" m, "MasterData" c
WHERE b."type" = 'BOARD' AND m."type" = 'MEDIUM' AND c."type" = 'CLASS'
ON CONFLICT DO NOTHING;
