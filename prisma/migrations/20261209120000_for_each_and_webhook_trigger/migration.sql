-- AlterEnum
-- For each loops over a list; the Webhook trigger starts a run when its URL is called.
ALTER TYPE "NodeType" ADD VALUE 'FOR_EACH';
ALTER TYPE "NodeType" ADD VALUE 'WEBHOOK_TRIGGER';

-- AlterTable
-- A step inside a For each loop runs once per item, so a step is now identified by its node
-- and where it ran. "" is the main path, which is where every existing step ran.
ALTER TABLE "execution_step" ADD COLUMN "scope" TEXT NOT NULL DEFAULT '';

-- DropIndex
DROP INDEX "execution_step_executionId_nodeId_key";

-- CreateIndex
CREATE UNIQUE INDEX "execution_step_executionId_nodeId_scope_key" ON "execution_step"("executionId", "nodeId", "scope");
