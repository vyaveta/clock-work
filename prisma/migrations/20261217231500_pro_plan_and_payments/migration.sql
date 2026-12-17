-- The Pro plan and the payments behind it. Polar (the payment service) holds the real subscription and the money;
-- these columns and this table are a copy, so a limit check never waits on Polar and an admin can see every payment.
-- What a Pro account may run: 30 a day, no monthly limit, until an admin changes it. -1 means "no limit".

-- AlterTable
ALTER TABLE "app_settings" ADD COLUMN     "proDailyExecutions" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "proMonthlyExecutions" INTEGER NOT NULL DEFAULT -1;

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "planSyncedAt" TIMESTAMP(3),
ADD COLUMN     "proRenews" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "proStatus" TEXT,
ADD COLUMN     "proSubscriptionId" TEXT,
ADD COLUMN     "proUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "payment" (
    "id" TEXT NOT NULL,
    "polarOrderId" TEXT NOT NULL,
    "userId" TEXT,
    "customerEmail" TEXT,
    "customerName" TEXT,
    "polarCustomerId" TEXT,
    "polarSubscriptionId" TEXT,
    "productName" TEXT,
    "status" TEXT NOT NULL,
    "billingReason" TEXT,
    "subtotalAmount" INTEGER NOT NULL,
    "discountAmount" INTEGER NOT NULL DEFAULT 0,
    "netAmount" INTEGER NOT NULL,
    "taxAmount" INTEGER NOT NULL DEFAULT 0,
    "totalAmount" INTEGER NOT NULL,
    "refundedAmount" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL,
    "invoiceNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "polarModifiedAt" TIMESTAMP(3),
    "syncedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_polarOrderId_key" ON "payment"("polarOrderId");

-- CreateIndex
CREATE INDEX "payment_userId_createdAt_idx" ON "payment"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "payment_createdAt_idx" ON "payment"("createdAt");

-- CreateIndex
CREATE INDEX "payment_status_idx" ON "payment"("status");

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
