
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NodeType" ADD VALUE 'FACEBOOK_POST';
ALTER TYPE "NodeType" ADD VALUE 'INSTAGRAM_POST';

-- CreateTable
CREATE TABLE "meta_page" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "instagramId" TEXT,
    "instagramUsername" TEXT,
    "connectedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meta_page_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "meta_page_userId_idx" ON "meta_page"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "meta_page_userId_pageId_key" ON "meta_page"("userId", "pageId");

-- AddForeignKey
ALTER TABLE "meta_page" ADD CONSTRAINT "meta_page_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

