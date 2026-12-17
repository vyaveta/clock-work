-- Daily and monthly limits on how many workflow runs a user may start.
-- App-wide defaults: 10 a day for everyone, no monthly limit. -1 means "no limit".
-- Each user can have their own numbers; NULL means "use the default". Admins are never limited.

-- AlterTable
ALTER TABLE "app_settings" ADD COLUMN     "defaultDailyExecutions" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "defaultMonthlyExecutions" INTEGER NOT NULL DEFAULT -1;

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "dailyExecutionLimit" INTEGER,
ADD COLUMN     "monthlyExecutionLimit" INTEGER;
