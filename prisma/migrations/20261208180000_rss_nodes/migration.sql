-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NodeType" ADD VALUE 'RSS_READ';
ALTER TYPE "NodeType" ADD VALUE 'RSS_TRIGGER';

-- CreateTable
CREATE TABLE "rss_trigger_state" (
    "nodeId" TEXT NOT NULL,
    "slot" BIGINT NOT NULL,
    "feeds" JSONB NOT NULL DEFAULT '{}',
    "lastCheckedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rss_trigger_state_pkey" PRIMARY KEY ("nodeId")
);

-- CreateTable
CREATE TABLE "rss_seen_item" (
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rss_seen_item_pkey" PRIMARY KEY ("scope","key")
);

-- CreateIndex
CREATE INDEX "rss_seen_item_scope_createdAt_idx" ON "rss_seen_item"("scope", "createdAt");

