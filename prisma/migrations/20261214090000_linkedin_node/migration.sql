-- AlterEnum
ALTER TYPE "CredentialType" ADD VALUE 'LINKEDIN_APP';

-- AlterEnum
ALTER TYPE "NodeType" ADD VALUE 'LINKEDIN_POST';

-- CreateTable
CREATE TABLE "linkedin_account" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "credentialId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "linkedin_account_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "linkedin_account_userId_idx" ON "linkedin_account"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "linkedin_account_credentialId_memberId_key" ON "linkedin_account"("credentialId", "memberId");

-- AddForeignKey
ALTER TABLE "linkedin_account" ADD CONSTRAINT "linkedin_account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "linkedin_account" ADD CONSTRAINT "linkedin_account_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "Credential"("id") ON DELETE CASCADE ON UPDATE CASCADE;
