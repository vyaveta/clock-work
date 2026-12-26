-- CreateTable
CREATE TABLE "user_focus" (
    "userId" TEXT NOT NULL,
    "focus" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_focus_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "user_focus" ADD CONSTRAINT "user_focus_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

