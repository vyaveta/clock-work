import { NodeType } from "@/lib/generated/prisma/enums";
import { NodeExecutor } from "../types";
import { manualTriggerExecutor } from "@/features/triggers/manual-trigger/executor";
import { httpRequestExecutor } from "../components/http-request/executor";
import { googleFormTriggerExecutor } from "@/features/triggers/google-form-trigger/executor";
import { githubTriggerExecutor } from "@/features/triggers/github-trigger/executor";
import { githubExecutor } from "../components/github/executor";
import { googleDocsExecutor } from "../components/google-docs/executor";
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
import { linkedInPostExecutor } from "../components/linkedin-post/executor";
import { rssReadExecutor } from "../components/rss-read/executor";
import { rssTriggerExecutor } from "@/features/triggers/rss-trigger/executor";
import { delayExecutor } from "../components/delay/executor";
import { ifElseExecutor } from "../components/if-else/executor";
import { forEachExecutor } from "../components/for-each/executor";
import { modifyExecutor } from "../components/modify/executor";
import { codeExecutor } from "../components/code/executor";
import { webhookTriggerExecutor } from "@/features/triggers/webhook-trigger/executor";
import { anthropicExecutor, cloudflareExecutor, nvidiaExecutor, openAiExecutor, openRouterExecutor } from "../components/ai-prompt/executor";
import { googleDriveExecutor } from "../components/google-drive/executor";
import { googleCalendarExecutor } from "../components/google-calendar/executor";
import { googleMeetExecutor } from "../components/google-meet/executor";
import { gmailTriggerExecutor } from "@/features/triggers/gmail-trigger/executor";
import { approvalExecutor } from "../components/approval/executor";
import { discordMessageExecutor } from "../components/discord-message/executor";
import { slackMessageExecutor } from "../components/slack-message/executor";
import { telegramMessageExecutor } from "../components/telegram-message/executor";
import { whatsappMessageExecutor } from "../components/whatsapp-message/executor";
import { smsMessageExecutor } from "../components/sms-message/executor";
import { apifyExecutor } from "../components/apify/executor";
import { assetsExecutor } from "../components/assets/executor";
import { imageCardExecutor } from "../components/image-card/executor";
import { supabaseExecutor } from "../components/supabase/executor";
import { redisExecutor } from "../components/redis/executor";
import { notionExecutor } from "../components/notion/executor";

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
    [NodeType.OPENROUTER]: openRouterExecutor as NodeExecutor,
    [NodeType.CLOUDFLARE_AI]: cloudflareExecutor as NodeExecutor,
    [NodeType.NVIDIA]: nvidiaExecutor as NodeExecutor,
    [NodeType.GMAIL_SEND]: gmailSendExecutor,
    [NodeType.GOOGLE_SHEETS]: googleSheetsExecutor,
    [NodeType.GOOGLE_DRIVE]: googleDriveExecutor,
    [NodeType.GOOGLE_CALENDAR]: googleCalendarExecutor,
    [NodeType.GOOGLE_MEET]: googleMeetExecutor,
    [NodeType.GOOGLE_SHEETS_TRIGGER]: googleSheetsTriggerExecutor,
    [NodeType.FACEBOOK_POST]: facebookPostExecutor as NodeExecutor,
    [NodeType.INSTAGRAM_POST]: instagramPostExecutor as NodeExecutor,
    [NodeType.LINKEDIN_POST]: linkedInPostExecutor as NodeExecutor,
    [NodeType.DISCORD_MESSAGE]: discordMessageExecutor as NodeExecutor,
    [NodeType.SLACK_MESSAGE]: slackMessageExecutor as NodeExecutor,
    [NodeType.TELEGRAM_MESSAGE]: telegramMessageExecutor as NodeExecutor,
    [NodeType.WHATSAPP_MESSAGE]: whatsappMessageExecutor as NodeExecutor,
    [NodeType.SMS_MESSAGE]: smsMessageExecutor as NodeExecutor,
    [NodeType.GITHUB]: githubExecutor as NodeExecutor,
    [NodeType.GITHUB_TRIGGER]: githubTriggerExecutor,
    [NodeType.GOOGLE_DOCS]: googleDocsExecutor as NodeExecutor,
    [NodeType.APIFY]: apifyExecutor as NodeExecutor,
    [NodeType.ASSETS]: assetsExecutor as NodeExecutor,
    [NodeType.IMAGE_CARD]: imageCardExecutor as NodeExecutor,
    [NodeType.SUPABASE]: supabaseExecutor as NodeExecutor,
    [NodeType.REDIS]: redisExecutor as NodeExecutor,
    [NodeType.NOTION]: notionExecutor as NodeExecutor,
    [NodeType.RSS_READ]: rssReadExecutor as NodeExecutor,
    [NodeType.RSS_TRIGGER]: rssTriggerExecutor,
    [NodeType.GMAIL_TRIGGER]: gmailTriggerExecutor,
    [NodeType.DELAY]: delayExecutor as NodeExecutor,
    [NodeType.IF_ELSE]: ifElseExecutor as NodeExecutor,
    [NodeType.FOR_EACH]: forEachExecutor as NodeExecutor,
    [NodeType.MODIFY]: modifyExecutor as NodeExecutor,
    [NodeType.CODE]: codeExecutor as NodeExecutor,
    [NodeType.APPROVAL]: approvalExecutor,
    [NodeType.WEBHOOK_TRIGGER]: webhookTriggerExecutor,
    [NodeType.OPENAI]: openAiExecutor as NodeExecutor,
    [NodeType.ANTHROPIC]: anthropicExecutor as NodeExecutor,
}

export const getExecutor = (type: NodeType): NodeExecutor => {
    const executor = executorRegistry[type]

    if (!executor) {
        throw new Error(`Executor for type "${type}" not found`)
    }

    return executor
}
