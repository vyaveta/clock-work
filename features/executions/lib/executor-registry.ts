import { NodeType } from "@/lib/generated/prisma/enums";
import { NodeExecutor } from "../types";
import { manualTriggerExecutor } from "@/features/triggers/manual-trigger/executor";
import { httpRequestExecutor } from "../components/http-request/executor";
import { googleFormTriggerExecutor } from "@/features/triggers/google-form-trigger/executor";
import { stripeTriggerExecutor } from "@/features/triggers/stripe-trigger/executor";
import { jobScraperExecutor } from "@/features/executions/components/job-scraper/executor";
import { hrEmailFinderExecutor } from "@/features/executions/components/hr-email-finder/executor";
import { schedulerTriggerExecutor } from "@/features/triggers/scheduler-trigger/executor";
import { GeminiExecutor } from "../components/gemini/executor";
import { GroqExecutor } from "../components/groq/executor";
import { gmailSendExecutor } from "../components/gmail-send/executor";

import { googleSheetsExecutor } from "../components/google-sheets/executor";

import { googleSheetsTriggerExecutor } from "@/features/triggers/google-sheets-trigger/executor";
import { facebookPostExecutor } from "../components/facebook-post/executor";
import { instagramPostExecutor } from "../components/instagram-post/executor";
import { rssReadExecutor } from "../components/rss-read/executor";
import { rssTriggerExecutor } from "@/features/triggers/rss-trigger/executor";
import { delayExecutor } from "../components/delay/executor";
import { ifElseExecutor } from "../components/if-else/executor";
import { forEachExecutor } from "../components/for-each/executor";
import { modifyExecutor } from "../components/modify/executor";
import { webhookTriggerExecutor } from "@/features/triggers/webhook-trigger/executor";

export const executorRegistry: Record<NodeType, NodeExecutor> = {
    [NodeType.MANUAL_TRIGGER]: manualTriggerExecutor,
    [NodeType.INITIAL]: manualTriggerExecutor,
    [NodeType.HTTP_REQUEST]: httpRequestExecutor,
    [NodeType.GOOGLE_FORM_TRIGGER]: googleFormTriggerExecutor,
    [NodeType.STRIPE_TRIGGER]: stripeTriggerExecutor,
    [NodeType.JOB_SCRAPER]: jobScraperExecutor,
    [NodeType.HR_EMAIL_FINDER]: hrEmailFinderExecutor,
    [NodeType.SCHEDULE_TRIGGER]: schedulerTriggerExecutor,
    [NodeType.GEMINI]: GeminiExecutor,
    [NodeType.GROQ]: GroqExecutor,
    [NodeType.GMAIL_SEND]: gmailSendExecutor,
    [NodeType.GOOGLE_SHEETS]: googleSheetsExecutor,
    [NodeType.GOOGLE_SHEETS_TRIGGER]: googleSheetsTriggerExecutor,
    [NodeType.FACEBOOK_POST]: facebookPostExecutor as NodeExecutor,
    [NodeType.INSTAGRAM_POST]: instagramPostExecutor as NodeExecutor,
    [NodeType.RSS_READ]: rssReadExecutor as NodeExecutor,
    [NodeType.RSS_TRIGGER]: rssTriggerExecutor,
    [NodeType.DELAY]: delayExecutor as NodeExecutor,
    [NodeType.IF_ELSE]: ifElseExecutor as NodeExecutor,
    [NodeType.FOR_EACH]: forEachExecutor as NodeExecutor,
    [NodeType.MODIFY]: modifyExecutor as NodeExecutor,
    [NodeType.WEBHOOK_TRIGGER]: webhookTriggerExecutor,
    //@ts-ignore temp ts fix, will add real executors for below later
    [NodeType.ANTHROPIC]: GeminiExecutor,
    [NodeType.OPENAI]: GeminiExecutor,
}

export const getExecutor = (type: NodeType): NodeExecutor => {
    const executor = executorRegistry[type]

    if (!executor) {
        throw new Error(`Executor for type "${type}" not found`)
    }

    return executor
}
