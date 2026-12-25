-- CreateEnum
CREATE TYPE "ComputerTaskStatus" AS ENUM ('WAITING', 'CLAIMED', 'DONE', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "computer" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "name" TEXT,
    "platform" TEXT,
    "version" TEXT,
    "codeHash" TEXT,
    "codeExpiresAt" TIMESTAMP(3),
    "tokenHash" TEXT,
    "linkedAt" TIMESTAMP(3),
    "session" TEXT,
    "live" BOOLEAN NOT NULL DEFAULT false,
    "seenAt" TIMESTAMP(3),
    "onlineUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "computer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "computer_task" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "executionId" TEXT,
    "place" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "status" "ComputerTaskStatus" NOT NULL DEFAULT 'WAITING',
    "patient" BOOLEAN NOT NULL DEFAULT false,
    "computerId" TEXT,
    "claimedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "claimBy" TIMESTAMP(3) NOT NULL,
    "result" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "computer_task_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "computer_codeHash_key" ON "computer"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "computer_tokenHash_key" ON "computer"("tokenHash");

-- CreateIndex
CREATE INDEX "computer_userId_place_idx" ON "computer"("userId", "place");

-- CreateIndex
CREATE INDEX "computer_task_userId_place_status_idx" ON "computer_task"("userId", "place", "status");

-- AddForeignKey
ALTER TABLE "computer" ADD CONSTRAINT "computer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "computer_task" ADD CONSTRAINT "computer_task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "computer_task" ADD CONSTRAINT "computer_task_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "computer_task" ADD CONSTRAINT "computer_task_computerId_fkey" FOREIGN KEY ("computerId") REFERENCES "computer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

