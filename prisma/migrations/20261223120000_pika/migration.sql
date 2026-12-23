-- AlterEnum
ALTER TYPE "CredentialType" ADD VALUE 'ELEVENLABS';
ALTER TYPE "CredentialType" ADD VALUE 'GOOGLE_TTS';

-- CreateTable
CREATE TABLE "PikaSettings" (
    "userId" TEXT NOT NULL,
    "settings" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PikaSettings_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "PikaService" (
    "userId" TEXT NOT NULL,
    "job" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "credentialId" TEXT,
    "restingUntil" TIMESTAMP(3),
    "reason" TEXT,
    "month" TEXT,
    "characters" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PikaService_pkey" PRIMARY KEY ("userId","job","service")
);

-- AddForeignKey
ALTER TABLE "PikaSettings" ADD CONSTRAINT "PikaSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PikaService" ADD CONSTRAINT "PikaService_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
