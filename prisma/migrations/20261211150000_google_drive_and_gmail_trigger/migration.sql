-- AlterEnum
ALTER TYPE "NodeType" ADD VALUE 'GOOGLE_DRIVE';
ALTER TYPE "NodeType" ADD VALUE 'GMAIL_TRIGGER';

-- CreateTable
CREATE TABLE "gmail_trigger_state" (
    "nodeId" TEXT NOT NULL,
    "slot" BIGINT NOT NULL,
    "query" TEXT NOT NULL DEFAULT '',
    "since" BIGINT NOT NULL DEFAULT 0,
    "checkpoint" BIGINT NOT NULL DEFAULT 0,
    "seen" JSONB NOT NULL DEFAULT '[]',
    "failures" INTEGER NOT NULL DEFAULT 0,
    "lastEmail" JSONB,
    "lastCheckedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gmail_trigger_state_pkey" PRIMARY KEY ("nodeId")
);
