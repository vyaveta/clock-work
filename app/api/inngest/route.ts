import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { executeWorkflow } from "@/inngest/functions";
import { executeScheduledWorkflow } from "@/inngest/scheduled-workflow";
import { processOutreach } from "@/inngest/outreach";
import { checkCampaignReplies } from "@/inngest/campaign-replies";
import { remindOfQuests } from "@/inngest/life-quests";
import { closeExecutionHistory } from "@/inngest/execution-history";
import { pollGoogleSheetTriggers } from "@/features/triggers/google-sheets-trigger/poll";
import { checkRssTriggers } from "@/features/triggers/rss-trigger/poll";
import { checkGmailTriggers } from "@/features/triggers/gmail-trigger/poll";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    executeWorkflow,
    executeScheduledWorkflow,
    processOutreach,
    checkCampaignReplies,
    remindOfQuests,
    pollGoogleSheetTriggers,
    checkRssTriggers,
    checkGmailTriggers,
    closeExecutionHistory,
  ],
});
