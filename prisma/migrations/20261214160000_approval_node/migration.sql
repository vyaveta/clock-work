-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "NodeType" ADD VALUE 'APPROVAL';

-- CreateTable
CREATE TABLE "approval" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "executionId" TEXT,
    "nodeId" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL,
    "details" TEXT,
    "content" TEXT,
    "editable" BOOLEAN NOT NULL DEFAULT false,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "finalContent" TEXT,
    "comment" TEXT,
    "decidedVia" TEXT,
    "decidedAt" TIMESTAMP(3),
    "tokenHash" TEXT,
    "emailedTo" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "approval_tokenHash_key" ON "approval"("tokenHash");

-- CreateIndex
CREATE INDEX "approval_userId_status_createdAt_idx" ON "approval"("userId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "approval_workflowId_idx" ON "approval"("workflowId");

-- AddForeignKey
ALTER TABLE "approval" ADD CONSTRAINT "approval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval" ADD CONSTRAINT "approval_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

