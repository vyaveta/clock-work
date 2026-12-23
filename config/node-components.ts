import { InitialNode } from "@/components/layout/initial-node";
import { HttpRequestNode } from "@/features/executions/components/http-request/node";
import { JobScraperNode } from "@/features/executions/components/job-scraper/node";
import { HrEmailFinderNode } from "@/features/executions/components/hr-email-finder/node";
import { GoogleFormTriggerNode } from "@/features/triggers/google-form-trigger/node";
import { ManualTriggerNode } from "@/features/triggers/manual-trigger/node";
import { GithubTriggerNode } from "@/features/triggers/github-trigger/node";
import { GithubNode } from "@/features/executions/components/github/node";
import { GoogleDocsNode } from "@/features/executions/components/google-docs/node";
import { StripeTriggerNode } from "@/features/triggers/stripe-trigger/node";
import { SchedulerNode } from "@/features/triggers/scheduler-trigger/node";
import { NodeType } from "@/lib/generated/prisma/enums";
import { NodeTypes } from "@xyflow/react";
import { GeminiNode } from "@/features/executions/components/gemini/node";
import { GroqNode } from "@/features/executions/components/groq/node";
import { GmailSendNode } from "@/features/executions/components/gmail-send/node";

import { GoogleSheetsNode } from "@/features/executions/components/google-sheets/node";

import { GoogleSheetsTriggerNode } from "@/features/triggers/google-sheets-trigger/node";
import { FacebookPostNode } from "@/features/executions/components/facebook-post/node";
import { InstagramPostNode } from "@/features/executions/components/instagram-post/node";
import { LinkedInPostNode } from "@/features/executions/components/linkedin-post/node";
import { RssReadNode } from "@/features/executions/components/rss-read/node";
import { RssTriggerNode } from "@/features/triggers/rss-trigger/node";
import { DelayNode } from "@/features/executions/components/delay/node";
import { IfElseNode } from "@/features/executions/components/if-else/node";
import { ForEachNode } from "@/features/executions/components/for-each/node";
import { ModifyNode } from "@/features/executions/components/modify/node"
import { CodeNode } from "@/features/executions/components/code/node";
import { WebhookTriggerNode } from "@/features/triggers/webhook-trigger/node";
import { AnthropicNode, CloudflareNode, NvidiaNode, OpenAiNode, OpenRouterNode } from "@/features/executions/components/ai-prompt/node";
import { GoogleDriveNode } from "@/features/executions/components/google-drive/node";
import { GoogleCalendarNode } from "@/features/executions/components/google-calendar/node";
import { GoogleMeetNode } from "@/features/executions/components/google-meet/node";
import { GmailTriggerNode } from "@/features/triggers/gmail-trigger/node";
import { ApprovalNode } from "@/features/executions/components/approval/node";
import { DiscordMessageNode } from "@/features/executions/components/discord-message/node";
import { SlackMessageNode } from "@/features/executions/components/slack-message/node";
import { TelegramMessageNode } from "@/features/executions/components/telegram-message/node";
import { WhatsAppMessageNode } from "@/features/executions/components/whatsapp-message/node";
import { SmsMessageNode } from "@/features/executions/components/sms-message/node";
import { ApifyNode } from "@/features/executions/components/apify/node";
import { AssetsNode } from "@/features/executions/components/assets/node";
import { ImageCardNode } from "@/features/executions/components/image-card/node";
import { SupabaseNode } from "@/features/executions/components/supabase/node";
import { RedisNode } from "@/features/executions/components/redis/node";
import { NotionNode } from "@/features/executions/components/notion/node";

export const nodeComponents = {
    [NodeType.INITIAL]: InitialNode,
    [NodeType.MANUAL_TRIGGER]: ManualTriggerNode,
    [NodeType.HTTP_REQUEST]: HttpRequestNode,
    [NodeType.JOB_SCRAPER]: JobScraperNode,
    [NodeType.HR_EMAIL_FINDER]: HrEmailFinderNode,
    [NodeType.GOOGLE_FORM_TRIGGER]: GoogleFormTriggerNode,
    [NodeType.STRIPE_TRIGGER]: StripeTriggerNode,
    [NodeType.SCHEDULE_TRIGGER]: SchedulerNode,
    [NodeType.GEMINI]: GeminiNode,
    [NodeType.GROQ]: GroqNode,
    [NodeType.OPENROUTER]: OpenRouterNode,
    [NodeType.CLOUDFLARE_AI]: CloudflareNode,
    [NodeType.NVIDIA]: NvidiaNode,
    [NodeType.OPENAI]: OpenAiNode,
    [NodeType.ANTHROPIC]: AnthropicNode,
    [NodeType.GMAIL_SEND]: GmailSendNode,
    [NodeType.GOOGLE_SHEETS]: GoogleSheetsNode,
    [NodeType.GOOGLE_SHEETS_TRIGGER]: GoogleSheetsTriggerNode,
    [NodeType.GOOGLE_DRIVE]: GoogleDriveNode,
    [NodeType.GOOGLE_CALENDAR]: GoogleCalendarNode,
    [NodeType.GOOGLE_MEET]: GoogleMeetNode,
    [NodeType.FACEBOOK_POST]: FacebookPostNode,
    [NodeType.INSTAGRAM_POST]: InstagramPostNode,
    [NodeType.LINKEDIN_POST]: LinkedInPostNode,
    [NodeType.DISCORD_MESSAGE]: DiscordMessageNode,
    [NodeType.SLACK_MESSAGE]: SlackMessageNode,
    [NodeType.TELEGRAM_MESSAGE]: TelegramMessageNode,
    [NodeType.WHATSAPP_MESSAGE]: WhatsAppMessageNode,
    [NodeType.SMS_MESSAGE]: SmsMessageNode,
    [NodeType.GITHUB]: GithubNode,
    [NodeType.GITHUB_TRIGGER]: GithubTriggerNode,
    [NodeType.GOOGLE_DOCS]: GoogleDocsNode,
    [NodeType.APIFY]: ApifyNode,
    [NodeType.ASSETS]: AssetsNode,
    [NodeType.IMAGE_CARD]: ImageCardNode,
    [NodeType.SUPABASE]: SupabaseNode,
    [NodeType.REDIS]: RedisNode,
    [NodeType.NOTION]: NotionNode,
    [NodeType.RSS_READ]: RssReadNode,
    [NodeType.RSS_TRIGGER]: RssTriggerNode,
    [NodeType.GMAIL_TRIGGER]: GmailTriggerNode,
    [NodeType.DELAY]: DelayNode,
    [NodeType.IF_ELSE]: IfElseNode,
    [NodeType.FOR_EACH]: ForEachNode,
    [NodeType.MODIFY]: ModifyNode,
    [NodeType.CODE]: CodeNode,
    [NodeType.APPROVAL]: ApprovalNode,
    [NodeType.WEBHOOK_TRIGGER]: WebhookTriggerNode,
} as const satisfies NodeTypes

export type RegisterNodeType = keyof typeof nodeComponents
