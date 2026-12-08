-- AlterEnum
ALTER TYPE "CredentialType" ADD VALUE 'META_APP';

-- AlterTable
ALTER TABLE "Credential" ADD COLUMN "details" JSONB;

-- Pages are now connected through each user's own Meta app (a credential) instead of one
-- app set in the server's environment. A Page connected the old way has no app to sign its
-- calls with, so it is removed; it can be connected again from the Facebook or Instagram step.
DELETE FROM "meta_page";

-- DropIndex
DROP INDEX "meta_page_userId_pageId_key";

-- AlterTable
ALTER TABLE "meta_page" ADD COLUMN "credentialId" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "meta_page_credentialId_pageId_key" ON "meta_page"("credentialId", "pageId");

-- AddForeignKey
ALTER TABLE "meta_page" ADD CONSTRAINT "meta_page_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "Credential"("id") ON DELETE CASCADE ON UPDATE CASCADE;
