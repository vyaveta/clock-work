"use client"

import { useCallback, useState } from "react"
import Image from "next/image"
import { createId } from "@paralleldrive/cuid2"
import { useReactFlow } from "@xyflow/react"
import { Command as CommandPrimitive, useCommandState } from "cmdk"
import {
    BriefcaseBusinessIcon, CalendarClockIcon, CheckCircle2Icon, CloudIcon, CornerDownLeftIcon, CpuIcon, DatabaseIcon, GlobeIcon, FolderOpenIcon, HourglassIcon, LayoutGridIcon,
    MailSearchIcon, MegaphoneIcon, MessageSquareIcon, MousePointerIcon, PlayIcon, PlusIcon, RepeatIcon, RouteIcon, ScanSearchIcon, SearchIcon, SparklesIcon, SplitIcon, SquareCodeIcon, UserCheckIcon, VariableIcon, WebhookIcon, ZapIcon, type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"
import { NodeType } from "@/lib/generated/prisma/enums"
import { createDefaultSchedulerConfig } from "@/features/triggers/scheduler-trigger/schedule-utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"

type Category = "trigger" | "ai" | "google" | "social" | "chat" | "web" | "data" | "flow"

export type NodeTypeOptions = {
    type: NodeType
    label: string
    /** One line, shown in the list. */
    description: string
    /** A little more, shown in the preview. */
    details: string
    /** What the user has to set up first. */
    needs: string
    category: Category
    icon: LucideIcon | string
}

const CATEGORIES: { id: Category; label: string; icon: LucideIcon | string; hint?: string }[] = [
    { id: "trigger", label: "Triggers", icon: PlayIcon, hint: "Start a workflow" },
    { id: "ai", label: "AI", icon: SparklesIcon },
    { id: "google", label: "Google", icon: "/logos/google.svg" },
    { id: "social", label: "Social", icon: MegaphoneIcon },
    { id: "chat", label: "Chat", icon: MessageSquareIcon, hint: "Message a channel" },
    { id: "web", label: "Web & data", icon: GlobeIcon },
    { id: "data", label: "Databases", icon: DatabaseIcon, hint: "Store and fetch data" },
    { id: "flow", label: "Flow", icon: SplitIcon, hint: "Wait, branch or repeat" },
]

const NODES: NodeTypeOptions[] = [
    {
        type: NodeType.MANUAL_TRIGGER, category: "trigger", icon: MousePointerIcon,
        label: "Trigger manually",
        description: "Start the workflow with a button click",
        details: "Runs the workflow when you press Execute workflow. Handy while building and testing. One per workflow.",
        needs: "Nothing to set up",
    },
    {
        type: NodeType.SCHEDULE_TRIGGER, category: "trigger", icon: CalendarClockIcon,
        label: "Schedule",
        description: "Run at specific dates and times",
        details: "Runs the workflow on a schedule you choose, in your time zone.",
        needs: "Nothing to set up",
    },
    {
        type: NodeType.WEBHOOK_TRIGGER, category: "trigger", icon: WebhookIcon,
        label: "Webhook",
        description: "When a URL is called",
        details: "Gives the workflow its own URL. Every time another app, a form or a script calls it, the workflow runs, with what was sent available as variables, like a list of emails.",
        needs: "Nothing to set up",
    },
    {
        type: NodeType.GOOGLE_SHEETS_TRIGGER, category: "trigger", icon: "/logos/googlesheets.webp",
        label: "Google Sheets trigger",
        description: "When a row is added or a column changes",
        details: "Starts when a row is added or a watched column changes. The whole row is available to the nodes after it.",
        needs: "A Google account with access to the sheet, plus the Apps Script webhook",
    },
    {
        type: NodeType.RSS_TRIGGER, category: "trigger", icon: "/logos/rss.svg",
        label: "RSS Trigger",
        description: "When a new article appears in a feed",
        details: "Checks RSS, Atom or JSON feeds on an interval you choose and starts the workflow once for each new article. Articles already there when you save don't start runs.",
        needs: "The address of a feed, or of a site that has one",
    },
    {
        type: NodeType.GMAIL_TRIGGER, category: "trigger", icon: "/logos/gmail.svg",
        label: "Gmail Trigger",
        description: "When an email arrives from someone or about something",
        details: "Checks your Gmail on an interval you choose and starts the workflow for each new email that matches your filters: sender, subject, words, attachments. The email's text is available to the steps after it.",
        needs: "A Google account, allowed to read your email",
    },
    {
        type: NodeType.GOOGLE_FORM_TRIGGER, category: "trigger", icon: "/logos/googleform.svg",
        label: "Google Form",
        description: "When a form response is submitted",
        details: "Starts each time someone submits your Google Form, with their answers as variables.",
        needs: "Edit access to the form, to add a small Apps Script",
    },
    {
        type: NodeType.GITHUB_TRIGGER, category: "trigger", icon: "/logos/github.svg",
        label: "GitHub",
        description: "When something happens in a GitHub repository",
        details: "Starts on a push, a new issue, a comment, a pull request opened or merged, a release or a star, through a webhook you add to the repository.",
        needs: "A GitHub repository you can add a webhook to",
    },
    {
        type: NodeType.STRIPE_TRIGGER, category: "trigger", icon: "/logos/stripe.svg",
        label: "Stripe",
        description: "When a Stripe event occurs",
        details: "Starts on Stripe events such as a successful payment, through a webhook.",
        needs: "A Stripe account with a webhook pointing here",
    },
    {
        type: NodeType.GEMINI, category: "ai", icon: "/logos/gemini.svg",
        label: "Gemini",
        description: "Write, summarise or extract with Gemini",
        details: "Sends a prompt to a Google Gemini model and saves the reply. Use variables from earlier nodes in the prompt.",
        needs: "A Gemini API key credential",
    },
    {
        type: NodeType.OPENAI, category: "ai", icon: "/logos/openai.svg",
        label: "OpenAI",
        description: "Write, summarise or extract with GPT models",
        details: "Sends a prompt to an OpenAI model and saves the reply. Each run is billed to your OpenAI account.",
        needs: "An OpenAI API key credential (paid)",
    },
    {
        type: NodeType.ANTHROPIC, category: "ai", icon: "/logos/anthropic.svg",
        label: "Anthropic",
        description: "Write, summarise or extract with Claude",
        details: "Sends a prompt to a Claude model and saves the reply. Each run is billed to your Anthropic account.",
        needs: "An Anthropic API key credential (paid)",
    },
    {
        type: NodeType.GROQ, category: "ai", icon: ZapIcon,
        label: "Groq",
        description: "Run prompts on fast Groq-hosted models",
        details: "Sends a prompt to an open model hosted by Groq. A good fallback on a Gemini node's error path.",
        needs: "A Groq API key credential",
    },
    {
        type: NodeType.OPENROUTER, category: "ai", icon: RouteIcon,
        label: "OpenRouter",
        description: "Run prompts on free models from many makers",
        details: "Sends a prompt to a free model on OpenRouter and saves the reply. \"Free Models Router\" picks one for you.",
        needs: "An OpenRouter API key credential (free)",
    },
    {
        type: NodeType.CLOUDFLARE_AI, category: "ai", icon: CloudIcon,
        label: "Cloudflare AI",
        description: "Run prompts on Cloudflare Workers AI",
        details: "Sends a prompt to an open model on Cloudflare Workers AI, within its free daily allowance, and saves the reply.",
        needs: "A Cloudflare API token and account ID (free)",
    },
    {
        type: NodeType.NVIDIA, category: "ai", icon: CpuIcon,
        label: "NVIDIA",
        description: "Run prompts on models hosted by NVIDIA",
        details: "Sends a prompt to an open model on NVIDIA's API and saves the reply. NVIDIA allows free use for building and testing, not for serving real users.",
        needs: "An NVIDIA API key credential (free)",
    },
    {
        type: NodeType.GMAIL_SEND, category: "google", icon: "/logos/gmail.svg",
        label: "Gmail",
        description: "Send an email from your Google account",
        details: "Sends an email from your Gmail. Recipient, subject and body can use variables, and you can attach files or your resume.",
        needs: "A connected Google account with Gmail send access",
    },
    {
        type: NodeType.GOOGLE_SHEETS, category: "google", icon: "/logos/googlesheets.webp",
        label: "Google Sheets",
        description: "Read, append, update or clear rows",
        details: "Works with rows in a Google Sheet: read them, add new ones, update or clear existing ones.",
        needs: "A Google account with access to the sheet",
    },
    {
        type: NodeType.GOOGLE_DOCS, category: "google", icon: "/logos/googledocs.svg",
        label: "Google Docs",
        description: "Create or fill in documents, add text, find and replace, read",
        details: "Makes a document for each customer from a template with placeholders, adds text to a document, replaces text in it, or reads its text.",
        needs: "A connected Google account with Drive access",
    },
    {
        type: NodeType.GOOGLE_DRIVE, category: "google", icon: "/logos/googledrive.svg",
        label: "Google Drive",
        description: "Find, read, save and share files",
        details: "Works with your Drive: search files, read the text of a Doc, Sheet or PDF, save text as a Google Doc or file, make folders, share, move or trash.",
        needs: "A connected Google account with Drive access",
    },
    {
        type: NodeType.GOOGLE_CALENDAR, category: "google", icon: "/logos/googlecalendar.svg",
        label: "Google Calendar",
        description: "Add, find and change events and meetings",
        details: "Works with your calendar: add events with guests and a Google Meet link, list what is on today or this week, move or cancel events.",
        needs: "A connected Google account with Calendar access",
    },
    {
        type: NodeType.GOOGLE_MEET, category: "google", icon: "/logos/googlemeet.svg",
        label: "Google Meet",
        description: "Schedule a meeting and get its link",
        details: "Books a meeting on your calendar with a Google Meet link. A later step, such as Gmail, can send the link.",
        needs: "A connected Google account with Calendar access",
    },
    {
        type: NodeType.FACEBOOK_POST, category: "social", icon: "/logos/facebook.svg",
        label: "Post to Facebook",
        description: "Publish a post on your Facebook Page",
        details: "Posts text, a link or a photo to a Facebook Page you manage. Pair it with an AI node to post what the AI writes.",
        needs: "A Facebook Page, connected with Facebook Login (free)",
    },
    {
        type: NodeType.INSTAGRAM_POST, category: "social", icon: "/logos/instagram.svg",
        label: "Post to Instagram",
        description: "Publish a photo or reel with a caption",
        details: "Publishes a photo or reel to your Instagram account, with a caption that can come from an AI node.",
        needs: "An Instagram Business or Creator account linked to a Facebook Page",
    },
    {
        type: NodeType.LINKEDIN_POST, category: "social", icon: "/logos/linkedin.svg",
        label: "Post to LinkedIn",
        description: "Publish a post on your LinkedIn profile",
        details: "Posts text, a link or an image to your own LinkedIn profile, with text that can come from an AI node.",
        needs: "Your own free LinkedIn app, saved under Credentials",
    },
    {
        type: NodeType.ASSETS, category: "social", icon: FolderOpenIcon,
        label: "Assets",
        description: "Pick or delete a stored picture, video or document, for example to post it to Instagram",
        details: "Picks a picture, short video or document (such as your resume) from your assets: the next unused one, a random one, or one you choose. Later steps get its web address and caption, so a scheduled workflow can post a new picture every day. It can also delete one once it has been posted.",
        needs: "Files added on the Assets page (free)",
    },
    {
        type: NodeType.DISCORD_MESSAGE, category: "chat", icon: "/logos/discord.svg",
        label: "Send to Discord",
        description: "Post a message in a Discord channel",
        details: "Sends a message to a Discord channel through a webhook, with text that can come from an AI node or earlier steps. Long messages are split, and nobody is pinged by accident.",
        needs: "A Discord webhook for the channel, saved under Credentials (free)",
    },
    {
        type: NodeType.SLACK_MESSAGE, category: "chat", icon: "/logos/slack.svg",
        label: "Send to Slack",
        description: "Post a message in a Slack channel",
        details: "Sends a message to a Slack channel through a webhook, with text that can come from an AI node or earlier steps. AI Markdown becomes Slack formatting, and nobody is pinged by accident.",
        needs: "A Slack webhook for the channel, saved under Credentials (free)",
    },
    {
        type: NodeType.TELEGRAM_MESSAGE, category: "chat", icon: "/logos/telegram.svg",
        label: "Send to Telegram",
        description: "Send a message, picture, file or video from your Telegram bot",
        details: "Sends a message from your own Telegram bot to a person, group or channel, with text that can come from an AI node or earlier steps. Long text is split, AI Markdown becomes Telegram formatting, and pictures, files and videos go by link.",
        needs: "A Telegram bot made with BotFather, saved under Credentials (free)",
    },
    {
        type: NodeType.WHATSAPP_MESSAGE, category: "chat", icon: "/logos/whatsapp.svg",
        label: "Send on WhatsApp",
        description: "Send a WhatsApp text, template, picture or document",
        details: "Sends a WhatsApp message from your own Business number through Meta's Cloud API: free text to people who wrote to you in the last 24 hours, or an approved template to start a conversation.",
        needs: "A WhatsApp Business phone number and access token from Meta, saved under Credentials. Meta may bill some messages.",
    },
    {
        type: NodeType.SMS_MESSAGE, category: "chat", icon: "/logos/twilio.svg",
        label: "Send SMS",
        description: "Text a phone number, or every number in a list (Twilio)",
        details: "Texts one number, or every customer in a Google Sheet when put inside a For each item step.",
        needs: "A Twilio account and a sender number, saved under Credentials. Twilio bills each text.",
    },
    {
        type: NodeType.HTTP_REQUEST, category: "web", icon: GlobeIcon,
        label: "HTTP request",
        description: "Call any API and save the response",
        details: "Sends a GET, POST, PUT, PATCH or DELETE request. JSON responses become variables for later nodes.",
        needs: "Nothing to set up",
    },
    {
        type: NodeType.JOB_SCRAPER, category: "web", icon: BriefcaseBusinessIcon,
        label: "Job search",
        description: "Find jobs on LinkedIn, Internshala, Shine and more",
        details: "Searches public job listings for a role and location, and saves the matches for your job campaign.",
        needs: "Nothing to set up",
    },
    {
        type: NodeType.GITHUB, category: "web", icon: "/logos/github.svg",
        label: "GitHub",
        description: "Issues, pull requests, files, releases and workflows",
        details: "Creates and comments on issues, adds labels, assigns people, lists issues and pull requests, reads a file, publishes a release, starts a GitHub Actions workflow or stars a repository.",
        needs: "A GitHub personal access token, saved under Credentials",
    },
    {
        type: NodeType.APIFY, category: "web", icon: ScanSearchIcon,
        label: "Apify",
        description: "Scrape websites, jobs and listings with an Apify Actor",
        details: "Runs an Apify Actor, a ready-made web scraper for job boards, Google Maps, websites and more, waits for it to finish and gives you the scraped items as a list. Loop over them with For each, or save them straight to a Google Sheet.",
        needs: "An Apify account's API token, saved under Credentials. Apify has a free plan.",
    },
    {
        type: NodeType.HR_EMAIL_FINDER, category: "web", icon: MailSearchIcon,
        label: "Find HR emails",
        description: "Find recruiter emails for saved jobs",
        details: "Looks for HR contact emails on job posts and company websites. Rows that already have an email are skipped.",
        needs: "Jobs saved by a Job search node or a sheet",
    },
    {
        type: NodeType.RSS_READ, category: "web", icon: "/logos/rss.svg",
        label: "RSS Read",
        description: "Read the newest articles from feeds",
        details: "Reads RSS, Atom or JSON feeds each time the workflow runs and returns the newest articles, for a digest or an AI summary.",
        needs: "The address of a feed, or of a site that has one",
    },
    {
        type: NodeType.SUPABASE, category: "data", icon: "/logos/supabase.svg",
        label: "Supabase",
        description: "Read, add, update or delete rows in your Supabase (Postgres) tables",
        details: "Works with your own Supabase project: get rows with filters, add one row or a list, update or delete the rows that match, add or update by a unique column, or run a database function. Updating and deleting always need a filter.",
        needs: "Your Supabase project's URL and an API key, saved under Credentials. Supabase has a free plan.",
    },
    {
        type: NodeType.REDIS, category: "data", icon: "/logos/redis.svg",
        label: "Redis",
        description: "Save and read values, counters, lists and queues in Redis",
        details: "Works with your own Redis: save a value that expires by itself, read it back, count, keep a queue or a list, store small records, find keys by a pattern, or publish a message. Handy for remembering what a workflow has already done.",
        needs: "A Redis connection URL, saved under Credentials. Upstash and Redis Cloud both have a free plan.",
    },
    {
        type: NodeType.NOTION, category: "data", icon: "/logos/notion.svg",
        label: "Notion",
        description: "Add, find, read and update pages and database items",
        details: "Works with your own Notion workspace: add a page or a database item, query a database with filters and an order, read a page with its text, change its properties, add text to it, or search. It reaches only what you share with your integration.",
        needs: "A Notion integration token, saved under Credentials",
    },
    {
        type: NodeType.IF_ELSE, category: "flow", icon: SplitIcon,
        label: "If/Else",
        description: "Take one branch if a condition is true, another if not",
        details: "Checks values from earlier steps, like a number, a date or some text, and carries on down the True or the False branch. Steps on the other branch are skipped.",
        needs: "Nothing to set up",
    },
    {
        type: NodeType.FOR_EACH, category: "flow", icon: RepeatIcon,
        label: "For each item",
        description: "Repeat steps for every item in a list",
        details: "Goes through a list, like the rows of a sheet or a list of emails, and runs the connected steps once for each item. When the last item is done, it carries on down “Once complete”.",
        needs: "A list from a Google Sheets, RSS or Webhook node, or typed in",
    },
    {
        type: NodeType.MODIFY, category: "flow", icon: VariableIcon,
        label: "Modify",
        description: "Set, edit or remove variables: join text, count, build a list",
        details: "Adds variables to the data, or changes the ones you already have, one change after another: set a value, join or clean up text, do sums, add to a list, or remove a variable. The steps after it can use the new values.",
        needs: "Nothing to set up",
    },
    {
        type: NodeType.CODE, category: "flow", icon: SquareCodeIcon,
        label: "Code",
        description: "Run your own JavaScript: filter, reshape, calculate",
        details: "Write a little JavaScript that reads the data from the earlier steps and returns what the later steps should use: filter rows, reshape lists, work out sums and dates. It runs in a sandbox with no internet access or packages, and stops after 2 seconds.",
        needs: "A few lines of JavaScript",
    },
    {
        type: NodeType.DELAY, category: "flow", icon: HourglassIcon,
        label: "Delay",
        description: "Wait a set time before the next step",
        details: "Pauses the run for seconds, minutes, hours or days (up to 7 days), then carries on. Nothing runs while it waits, and the data passes through unchanged.",
        needs: "Nothing to set up",
    },
    {
        type: NodeType.APPROVAL, category: "flow", icon: UserCheckIcon,
        label: "Approval",
        description: "Wait for someone to review and approve or reject",
        details: "Stops the run and asks you, or someone you name, for a yes or no, on the Approvals page or from an emailed link. It can show a draft to check and edit first. Then it goes down the Approved or the Rejected path.",
        needs: "Nothing to set up. Emailing the link needs Gmail.",
    },
]

/**
 * Every typed word must appear in the node's name, description or category. cmdk's default
 * fuzzy match lets "trig" match any long text containing t…r…i…g. Name matches rank first.
 */
function matchNode(value: string, search: string, keywords?: string[]) {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return 1
    const haystack = [value.replace(/_/g, " "), ...(keywords ?? [])].join(" ").toLowerCase()
    if (!words.every((word) => haystack.includes(word))) return 0
    const name = (keywords?.[0] ?? "").toLowerCase()
    return name.startsWith(words[0]) ? 1 : name.includes(words[0]) ? 0.8 : 0.5
}

const TONE: Record<Category, string> = {
    trigger: "text-primary",
    ai: "text-amber-600 dark:text-amber-400",
    google: "text-sky-700 dark:text-sky-400",
    social: "text-rose-600 dark:text-rose-400",
    chat: "text-indigo-600 dark:text-indigo-400",
    web: "text-teal-700 dark:text-teal-400",
    data: "text-emerald-700 dark:text-emerald-400",
    flow: "text-violet-600 dark:text-violet-400",
}

function Glyph({ icon, className, imageSize = 20 }: { icon: LucideIcon | string; className?: string; imageSize?: number }) {
    if (typeof icon === "string") return <Image src={icon} alt="" width={imageSize} height={imageSize} className="object-contain" style={{ width: imageSize, height: imageSize }} />
    const Icon = icon
    return <Icon className={className} />
}

function NodeTile({ node, size = "md" }: { node: NodeTypeOptions; size?: "md" | "lg" }) {
    return (
        <span className={cn(
            "flex shrink-0 items-center justify-center border bg-card shadow-xs",
            size === "lg" ? "size-14 rounded-2xl" : "size-10 rounded-xl",
        )}>
            <Glyph icon={node.icon} imageSize={size === "lg" ? 28 : 20} className={cn(size === "lg" ? "size-7" : "size-5", TONE[node.category])} />
        </span>
    )
}

interface NodeSelectorProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    children: React.ReactNode
}

/** "12 nodes", or "2 of 12 nodes" while searching. Must render inside the Command. */
function MatchCount({ searching }: { searching: boolean }) {
    const count = useCommandState((state) => state.filtered.count)
    return (
        <span className="ml-auto tabular-nums">
            {searching ? `${count} of ${NODES.length}` : count} node{(searching ? NODES.length : count) === 1 ? "" : "s"}
        </span>
    )
}

export function NodeSelector({ open, onOpenChange, children }: NodeSelectorProps) {
    const { setNodes, getNodes, screenToFlowPosition } = useReactFlow()
    const [search, setSearch] = useState("")
    const [category, setCategory] = useState<Category | "all">("all")
    const [active, setActive] = useState("")
    const [wasOpen, setWasOpen] = useState(open)

    // Every opening starts fresh: empty search, all categories, first addable node highlighted.
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setSearch("")
            setCategory("all")
            setActive("")
        }
    }

    // Read on every render (not only while open) so the list keeps its order during the close animation.
    const nodes = getNodes()
    const hasManualTrigger = nodes.some((node) => node.type === NodeType.MANUAL_TRIGGER)
    const hasTrigger = nodes.some((node) => NODES.some((option) => option.type === node.type && option.category === "trigger"))

    // A new workflow needs a trigger first; after that, actions are what people add.
    const groups = (hasTrigger ? [...CATEGORIES.slice(1), CATEGORIES[0]] : CATEGORIES)
        .filter((group) => search || category === "all" || group.id === category)
        .map((group) => ({ ...group, nodes: NODES.filter((node) => node.category === group.id) }))

    const activeNode = NODES.find((node) => node.type.toLowerCase() === active.toLowerCase())
    const unavailable = (node: NodeTypeOptions) => node.type === NodeType.MANUAL_TRIGGER && hasManualTrigger

    const addNode = useCallback((selection: NodeTypeOptions) => {
        if (selection.type === NodeType.MANUAL_TRIGGER && getNodes().some((node) => node.type === NodeType.MANUAL_TRIGGER)) {
            toast.error("Only one manual trigger is allowed per workflow")
            return
        }
        setNodes((current) => {
            const hasInitialTrigger = current.some((node) => node.type === NodeType.INITIAL)
            const position = screenToFlowPosition({
                x: window.innerWidth / 2 + (Math.random() - 0.5) * 200,
                y: window.innerHeight / 2 + (Math.random() - 0.5) * 200,
            })
            const newNode = {
                id: createId(),
                data: selection.type === NodeType.SCHEDULE_TRIGGER ? { schedule: createDefaultSchedulerConfig() } : {},
                position,
                type: selection.type,
            }
            // The empty-canvas placeholder is replaced by the first real node.
            return hasInitialTrigger ? [newNode] : [...current, newNode]
        })
        toast.success(`${selection.label} added`, { description: "Double-click it on the canvas to set it up." })
        onOpenChange(false)
    }, [setNodes, getNodes, onOpenChange, screenToFlowPosition])

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogTrigger asChild>{children}</DialogTrigger>
            <DialogContent showCloseButton={false} className="gap-0 overflow-hidden p-0 sm:max-w-4xl">
                <DialogTitle className="sr-only">Add a node</DialogTitle>
                <DialogDescription className="sr-only">Search for a trigger or an action and add it to your workflow.</DialogDescription>

                {/* min-w-0: the dialog is a grid, so without it anything wider than the dialog (a long description, say) widens everything inside. */}
                <CommandPrimitive value={active} onValueChange={setActive} filter={matchNode} loop className="flex min-w-0 flex-col">
                    {/* Search */}
                    <div className="flex items-center gap-3 border-b px-4">
                        <SearchIcon className="size-5 shrink-0 text-muted-foreground" />
                        <CommandPrimitive.Input
                            value={search}
                            onValueChange={setSearch}
                            autoFocus
                            placeholder="Search nodes: Gmail, AI, schedule…"
                            className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
                        />
                        <Kbd className="hidden sm:inline-flex">Esc</Kbd>
                    </div>

                    {/* Categories: they wrap onto a second row when the dialog is too narrow for one, so nothing here ever scrolls sideways. */}
                    <div className="flex flex-wrap gap-1 border-b px-3 py-2">
                        {[{ id: "all" as const, label: "All", icon: LayoutGridIcon }, ...CATEGORIES].map((item) => {
                            const selected = !search && category === item.id
                            const count = item.id === "all" ? NODES.length : NODES.filter((node) => node.category === item.id).length
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => { setSearch(""); setCategory(item.id) }}
                                    className={cn(
                                        "inline-flex h-8 items-center gap-1 rounded-full border px-2 text-sm whitespace-nowrap transition-colors",
                                        selected ? "border-primary/30 bg-primary/10 font-medium text-primary" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                                    )}
                                >
                                    <Glyph icon={item.icon} imageSize={14} className="size-3.5" />
                                    {item.label}
                                    <span className="text-xs tabular-nums opacity-70">{count}</span>
                                </button>
                            )
                        })}
                    </div>

                    <div className="grid h-[min(62vh,30rem)] md:grid-cols-[minmax(0,1fr)_17rem]">
                        <CommandPrimitive.List className="overflow-y-auto p-2 outline-none [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
                            <CommandPrimitive.Empty className="flex flex-col items-center px-6 py-14 text-center">
                                <SearchIcon className="size-8 text-muted-foreground/50" />
                                <p className="mt-3 font-medium">No node matches “{search}”</p>
                                <p className="mt-1 text-sm text-muted-foreground">Try a service name like Gmail, Sheets or Gemini.</p>
                            </CommandPrimitive.Empty>

                            {groups.map((group, index) => (
                                <CommandPrimitive.Group
                                    key={group.id}
                                    heading={
                                        <span className="flex items-center justify-between">
                                            <span>{group.label}</span>
                                            {group.id === "trigger" && !hasTrigger && <span className="font-normal normal-case tracking-normal text-primary">Start here</span>}
                                        </span>
                                    }
                                    className={cn(
                                        "**:[[cmdk-group-heading]]:px-2.5 **:[[cmdk-group-heading]]:pb-1.5 **:[[cmdk-group-heading]]:text-[11px] **:[[cmdk-group-heading]]:font-semibold **:[[cmdk-group-heading]]:tracking-wider **:[[cmdk-group-heading]]:text-muted-foreground **:[[cmdk-group-heading]]:uppercase",
                                        index > 0 ? "mt-3 **:[[cmdk-group-heading]]:pt-1" : "**:[[cmdk-group-heading]]:pt-1",
                                    )}
                                >
                                    {group.nodes.map((node) => {
                                        const blocked = unavailable(node)
                                        return (
                                            <CommandPrimitive.Item
                                                key={node.type}
                                                value={node.type}
                                                keywords={[node.label, node.description, group.label]}
                                                disabled={blocked}
                                                onSelect={() => addNode(node)}
                                                className="group flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 transition-colors outline-none data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-50 data-[selected=true]:bg-primary/8"
                                            >
                                                <NodeTile node={node} />
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-sm font-medium">{node.label}</p>
                                                    <p className="truncate text-xs text-muted-foreground">{node.description}</p>
                                                </div>
                                                {blocked
                                                    ? <span className="shrink-0 text-[11px] text-muted-foreground">Already added</span>
                                                    : <CornerDownLeftIcon className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-data-[selected=true]:opacity-100" />}
                                            </CommandPrimitive.Item>
                                        )
                                    })}
                                </CommandPrimitive.Group>
                            ))}
                        </CommandPrimitive.List>

                        {/* Preview of the highlighted node */}
                        {/* The panel is a fixed height, so a long description scrolls inside it while what the node needs and the button stay in view. */}
                        <aside className="hidden min-h-0 flex-col border-l bg-muted/30 md:flex">
                            {activeNode ? (
                                <>
                                    <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
                                        <div className="flex items-center gap-3">
                                            <NodeTile node={activeNode} size="lg" />
                                            <div className="min-w-0">
                                                <p className="text-lg leading-tight font-semibold tracking-tight">{activeNode.label}</p>
                                                <span className={cn("mt-1.5 inline-flex w-fit items-center gap-1 rounded-full bg-background px-2 py-0.5 text-xs font-medium ring-1 ring-border", TONE[activeNode.category])}>
                                                    {CATEGORIES.find((item) => item.id === activeNode.category)?.label}
                                                </span>
                                            </div>
                                        </div>
                                        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{activeNode.details}</p>
                                    </div>
                                    <div className="shrink-0 space-y-4 p-5 pt-4">
                                        <div className="rounded-lg border bg-background/70 p-3">
                                            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">You will need</p>
                                            <p className="mt-1.5 flex gap-2 text-sm">
                                                <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                                                {activeNode.needs}
                                            </p>
                                        </div>
                                        <Button className="w-full" onClick={() => addNode(activeNode)} disabled={unavailable(activeNode)}>
                                            <PlusIcon className="size-4" />Add to workflow
                                        </Button>
                                    </div>
                                </>
                            ) : (
                                <p className="m-auto p-5 text-center text-sm text-muted-foreground">Highlight a node to see what it does.</p>
                            )}
                        </aside>
                    </div>

                    {/* Keyboard help */}
                    <div className="flex items-center gap-4 border-t bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd>to move</span>
                        <span className="flex items-center gap-1.5"><Kbd>↵</Kbd>to add</span>
                        <span className="hidden items-center gap-1.5 sm:flex"><Kbd>Esc</Kbd>to close</span>
                        <MatchCount searching={Boolean(search)} />
                    </div>
                </CommandPrimitive>
            </DialogContent>
        </Dialog>
    )
}
