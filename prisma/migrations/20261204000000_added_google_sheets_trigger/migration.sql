-- AlterEnum
ALTER TYPE "NodeType" ADD VALUE 'GOOGLE_SHEETS_TRIGGER';

-- CreateTable
CREATE TABLE "sheet_trigger_row" (
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sheet_trigger_row_pkey" PRIMARY KEY ("scope","key")
);
