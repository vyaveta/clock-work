import Image from "next/image"
import {
    BanIcon, BriefcaseBusinessIcon, CalendarClockIcon, CheckIcon, CircleDashedIcon, CloudIcon, CpuIcon, GlobeIcon, FolderOpenIcon, HourglassIcon, LoaderIcon,
    MailSearchIcon, MousePointerIcon, PaletteIcon, PenLineIcon, PlayIcon, RepeatIcon, RouteIcon, ScanSearchIcon, SendIcon, SplitIcon, SquareCodeIcon, UserCheckIcon, VariableIcon, WebhookIcon, XIcon, ZapIcon, type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"

export type RunStatus = "RUNNING" | "SUCCESS" | "FAILED" | "CANCELLED"
export type StepStatus = "running" | "success" | "failed" | "cancelled" | "skipped"

export const RUN_STATUS: Record<RunStatus, { label: string; icon: LucideIcon; badge: string; ring: string }> = {
    SUCCESS: { label: "Succeeded", icon: CheckIcon, badge: "bg-primary/12 text-primary", ring: "bg-primary text-primary-foreground" },
    FAILED: { label: "Failed", icon: XIcon, badge: "bg-destructive/10 text-destructive", ring: "bg-destructive text-white" },
    RUNNING: { label: "Running", icon: LoaderIcon, badge: "bg-amber-500/12 text-amber-800 dark:text-amber-300", ring: "bg-amber-500 text-white" },
    CANCELLED: { label: "Cancelled", icon: BanIcon, badge: "bg-muted text-muted-foreground", ring: "bg-muted-foreground/60 text-background" },
}

export const STEP_STATUS: Record<StepStatus, { label: string; dot: string; text: string }> = {
    success: { label: "Done", dot: "bg-primary", text: "text-primary" },
    failed: { label: "Failed", dot: "bg-destructive", text: "text-destructive" },
    running: { label: "Running", dot: "bg-amber-500 animate-pulse", text: "text-amber-700 dark:text-amber-300" },
    cancelled: { label: "Stopped", dot: "bg-muted-foreground/50", text: "text-muted-foreground" },
    skipped: { label: "Not run", dot: "border border-muted-foreground/40 bg-transparent", text: "text-muted-foreground" },
}

export const stepStatus = (status: string): StepStatus => (status in STEP_STATUS ? status : "failed") as StepStatus

/**
 * The page anchor of a step's email or post card. A For each loop runs a step once per item, so the
 * item (the step's scope, see ExecutionStep.scope) is part of the anchor.
 */
export const stepAnchor = (kind: "email" | "post", step: { nodeId: string; scope?: string | null }) =>
    `${kind}-${step.nodeId}${step.scope ? `-${step.scope.replace(/[^A-Za-z0-9_-]+/g, "_")}` : ""}`

/** Which loop item a step ran in, from its scope: "item 3", or "item 2, item 1" for a loop inside a loop. */
export const scopeLabel = (scope: string) => scope.split("/").map((part) => `item ${part.split(":")[1] ?? "?"}`).join(", ")

export function StatusBadge({ status, className }: { status: RunStatus; className?: string }) {
    const meta = RUN_STATUS[status]
    return (
        <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium", meta.badge, className)}>
            <meta.icon className={cn("size-3.5", status === "RUNNING" && "animate-spin")} />
            {meta.label}
        </span>
    )
}

const NODE_ICONS: Record<string, LucideIcon | string> = {
    INITIAL: PlayIcon,
    MANUAL_TRIGGER: MousePointerIcon,
    GOOGLE_FORM_TRIGGER: "/logos/googleform.svg",
    STRIPE_TRIGGER: "/logos/stripe.svg",
    SCHEDULE_TRIGGER: CalendarClockIcon,
    GOOGLE_SHEETS_TRIGGER: "/logos/googlesheets.webp",
    RSS_TRIGGER: "/logos/rss.svg",
    GMAIL_TRIGGER: "/logos/gmail.svg",
    RSS_READ: "/logos/rss.svg",
    GOOGLE_SHEETS: "/logos/googlesheets.webp",
    GOOGLE_DRIVE: "/logos/googledrive.svg",
    GOOGLE_CALENDAR: "/logos/googlecalendar.svg",
    GOOGLE_MEET: "/logos/googlemeet.svg",
    HTTP_REQUEST: GlobeIcon,
    JOB_SCRAPER: BriefcaseBusinessIcon,
    HR_EMAIL_FINDER: MailSearchIcon,
    GEMINI: "/logos/gemini.svg",
    OPENAI: "/logos/openai.svg",
    ANTHROPIC: "/logos/anthropic.svg",
    GROQ: ZapIcon,
    OPENROUTER: RouteIcon,
    CLOUDFLARE_AI: CloudIcon,
    NVIDIA: CpuIcon,
    GMAIL_SEND: "/logos/gmail.svg",
    FACEBOOK_POST: "/logos/facebook.svg",
    INSTAGRAM_POST: "/logos/instagram.svg",
    LINKEDIN_POST: "/logos/linkedin.svg",
    DISCORD_MESSAGE: "/logos/discord.svg",
    SLACK_MESSAGE: "/logos/slack.svg",
    TELEGRAM_MESSAGE: "/logos/telegram.svg",
    WHATSAPP_MESSAGE: "/logos/whatsapp.svg",
    SMS_MESSAGE: "/logos/twilio.svg",
    GITHUB: "/logos/github.svg",
    GITHUB_TRIGGER: "/logos/github.svg",
    GOOGLE_DOCS: "/logos/googledocs.svg",
    APIFY: ScanSearchIcon,
    ASSETS: FolderOpenIcon,
    IMAGE_CARD: PaletteIcon,
    SUPABASE: "/logos/supabase.svg",
    REDIS: "/logos/redis.svg",
    NOTION: "/logos/notion.svg",
    DELAY: HourglassIcon,
    IF_ELSE: SplitIcon,
    FOR_EACH: RepeatIcon,
    MODIFY: VariableIcon,
    CODE: SquareCodeIcon,
    APPROVAL: UserCheckIcon,
    WEBHOOK_TRIGGER: WebhookIcon,
    CAMPAIGN: BriefcaseBusinessIcon,
    CAMPAIGN_WRITE: PenLineIcon,
    CAMPAIGN_SEND: SendIcon,
}

export function NodeIcon({ type, className }: { type?: string | null; className?: string }) {
    const icon = (type && NODE_ICONS[type]) || CircleDashedIcon
    if (typeof icon === "string") return <Image src={icon} alt="" width={16} height={16} className={cn("size-4 object-contain", className)} />
    const Icon = icon
    return <Icon className={cn("size-4", className)} />
}

/** Short description of what started a run, e.g. "Sheet row 12" or "Run manually". */
export function triggerText(type: string | null, data: unknown) {
    const values = data && typeof data === "object" ? Object.values(data as Record<string, unknown>) : []
    switch (type) {
        case "GOOGLE_SHEETS_TRIGGER": {
            const row = values.find((value) => value && typeof value === "object" && "rowNumber" in value) as { rowNumber?: number } | undefined
            return row?.rowNumber ? `Sheet row ${row.rowNumber}` : "Sheet change"
        }
        case "MANUAL_TRIGGER":
        case "INITIAL":
            return "Run manually"
        case "SCHEDULE_TRIGGER":
            return "On schedule"
        case "RSS_TRIGGER": {
            const article = values.find((value) => value && typeof value === "object" && "title" in value && "feed" in value) as { title?: string } | undefined
            return article?.title ? `New article: ${article.title}` : "Run manually"
        }
        case "GMAIL_TRIGGER": {
            const email = values.find((value) => value && typeof value === "object" && "subject" in value && "fromEmail" in value) as { subject?: string } | undefined
            return email?.subject ? `New email: ${email.subject}` : "New email"
        }
        case "GOOGLE_FORM_TRIGGER":
            return "Form response"
        case "STRIPE_TRIGGER":
            return "Stripe event"
        case "WEBHOOK_TRIGGER": {
            const method = (data as { webhook?: { method?: string } } | null)?.webhook?.method
            return method ? `Webhook call (${method})` : "Webhook call"
        }
        case "CAMPAIGN": {
            const task = (data as { task?: string } | null)?.task
            return task ? `Campaign · ${task.toLowerCase()}` : "Job campaign"
        }
        default:
            return "Workflow run"
    }
}

/** "820 ms", "4.2 s", "3 min 5 s". */
export function formatDuration(start: Date | string, end?: Date | string | null) {
    if (!end) return null
    const ms = Math.max(0, new Date(end).getTime() - new Date(start).getTime())
    if (ms < 1000) return `${ms} ms`
    if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`
    const minutes = Math.floor(ms / 60_000)
    const seconds = Math.round((ms % 60_000) / 1000)
    return minutes < 60 ? `${minutes} min${seconds ? ` ${seconds} s` : ""}` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}
