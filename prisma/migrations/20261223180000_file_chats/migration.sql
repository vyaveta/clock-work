-- AlterEnum
ALTER TYPE "CredentialType" ADD VALUE 'VECTOR_DB';

-- CreateTable
CREATE TABLE "file_limits" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "files" INTEGER NOT NULL DEFAULT 10,
    "pages" INTEGER NOT NULL DEFAULT 50,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "file_limits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_file_limits" (
    "userId" TEXT NOT NULL,
    "files" INTEGER,
    "pages" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_file_limits_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "user_file_limits" ADD CONSTRAINT "user_file_limits_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

