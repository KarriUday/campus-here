-- AlterEnum
ALTER TYPE "FileKind" ADD VALUE 'PROJECT_REPORT';

-- AlterTable
ALTER TABLE "Faculty" ADD COLUMN "isHod" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ProjectReport" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "fileId" TEXT,
    "filename" TEXT NOT NULL,
    "extractedChars" INTEGER NOT NULL DEFAULT 0,
    "rawText" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiEvaluation" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "projectTitle" TEXT NOT NULL,
    "criteriaRows" JSONB NOT NULL,
    "scoreOutOf50" DECIMAL(5,2) NOT NULL,
    "overallSummary" TEXT NOT NULL,
    "strengths" JSONB,
    "improvements" JSONB,
    "modelUsed" TEXT NOT NULL,
    "analyzedById" TEXT NOT NULL,
    "analyzedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectReport_groupId_key" ON "ProjectReport"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectReport_fileId_key" ON "ProjectReport"("fileId");

-- CreateIndex
CREATE INDEX "ProjectReport_cycleId_updatedAt_idx" ON "ProjectReport"("cycleId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AiEvaluation_groupId_key" ON "AiEvaluation"("groupId");

-- CreateIndex
CREATE INDEX "AiEvaluation_cycleId_scoreOutOf50_idx" ON "AiEvaluation"("cycleId", "scoreOutOf50");

-- AddForeignKey
ALTER TABLE "ProjectReport" ADD CONSTRAINT "ProjectReport_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "ProjectCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectReport" ADD CONSTRAINT "ProjectReport_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectReport" ADD CONSTRAINT "ProjectReport_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "UploadedFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectReport" ADD CONSTRAINT "ProjectReport_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiEvaluation" ADD CONSTRAINT "AiEvaluation_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "ProjectCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiEvaluation" ADD CONSTRAINT "AiEvaluation_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiEvaluation" ADD CONSTRAINT "AiEvaluation_analyzedById_fkey" FOREIGN KEY ("analyzedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
