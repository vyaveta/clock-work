-- AlterTable
ALTER TABLE "user_focus" ADD COLUMN     "sidebar" JSONB;

-- CreateTable
CREATE TABLE "hidden_page" (
    "page" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hidden_page_pkey" PRIMARY KEY ("page")
);
