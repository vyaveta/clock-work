"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { TRPCClientError } from "@trpc/client"
import { Controller, useForm, useWatch, type UseFormReturn } from "react-hook-form"
import z from "zod"
import {
    ArrowLeftIcon, ArrowUpRightIcon, CheckCircle2Icon, ChevronDownIcon, EyeIcon, EyeOffIcon, FileTextIcon, FolderCodeIcon, Loader2Icon, ScrollTextIcon, VaultIcon, WalletIcon, SendIcon, ShieldCheckIcon, SparklesIcon, Trash2Icon,
    TriangleAlertIcon, WorkflowIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CredentialType } from "@/lib/generated/prisma/enums"
import { cn } from "@/lib/utils"
import { TWILIO_ACCOUNT_SID_PATTERN, parseSender, shortSender } from "@/features/chat/sms"
import { TELEGRAM_TOKEN_PATTERN } from "@/features/chat/telegram"
import { parseWebhookUrl } from "@/features/chat/webhooks"
import { PHONE_NUMBER_ID_PATTERN } from "@/features/chat/whatsapp"
import { parsePostgresUrl } from "@/features/databases/postgres"
import { REDIS_URL_EXAMPLE, parseRedisUrl } from "@/features/databases/redis"
import { KEY_CHARACTERS, KEY_ROLE_LABELS, PROJECT_URL_EXAMPLE, hasFullAccess, parseProjectUrl, supabaseKeyRole, type SupabaseKeyRole } from "@/features/databases/supabase"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { CopyRedirectUri, DEVELOPMENT_MODE_NOTE, MetaSetupSteps } from "@/features/meta/components/meta-setup"
import { LINKEDIN_CALLBACK_PATH, LinkedInSetupSteps, SIGN_IN_LIMIT_NOTE } from "@/features/linkedin/components/linkedin-setup"
import { GuideSteps } from "@/features/pika/components/guide"
import { useFilesIn } from "@/features/documents/hooks/use-files-in"
import { useCodebasesIn } from "@/features/codebases/hooks/use-codebases-in"
import { useKeeperIn } from "@/features/keeper/hooks/use-keeper-in"
import { KEEPER_PAGE } from "@/features/keeper/options"
import { useMoneyIn } from "@/features/money/hooks/use-money-in"
import { MONEY_PAGE } from "@/features/money/options"
import { useQuestsIn } from "@/features/quests/hooks/use-quests-in"
import { QUESTS_PAGE } from "@/features/quests/options"
import { usePikaUses } from "@/features/pika/hooks/use-pika-uses"
import { listed } from "@/features/pika/lib/describe"
import { CODEBASES_PAGE, FILES_PAGE, GUIDES } from "@/features/pika/lib/guides"
import {
    CLOUDFLARE_ACCOUNT_ID_PATTERN, CREDENTIAL_TYPES, LINKEDIN_CLIENT_ID_PATTERN, META_APP_ID_PATTERN, META_CONFIG_ID_PATTERN, META_SECRET_PATTERN, canCheck,
    isAppCredential, isWebhookCredential, nounOf, secretWord, withArticle,
} from "../credential-types"
import { useCreateCredential, useSendTestMessage, useSuspenseCredential, useUpdateCredential } from "../hooks/use-credentials"
import { CostBadge } from "./cost-badge"
import { CredentialTile } from "./credential-logo"
import { DeleteCredentialDialog } from "./delete-credential-dialog"
import { CheckButton, CheckResult, useKeyCheck } from "./key-check"

type FormValues = {
    name: string; type: CredentialType; value: string; appId: string; appSecret: string; configId: string; accountId: string; phoneNumberId: string; projectUrl: string
    accountSid: string; sender: string
}
type SavedCredential = ReturnType<typeof useSuspenseCredential>["data"]

const FIELDS = ["name", "value", "appId", "appSecret", "configId", "accountId", "phoneNumberId", "projectUrl", "accountSid", "sender"] as const

/** Who checks a new key or address when it is saved, for the line under the box. */
const CHECKED_BY: Partial<Record<CredentialType, string>> = {
    WHATSAPP: "checks it with Meta", TELEGRAM_BOT: "checks it with Telegram", SUPABASE: "checks it with Supabase", REDIS: "connects to it", VECTOR_DB: "connects to it", TWILIO: "checks it with Twilio", GITHUB: "checks it with GitHub",
    NOTION: "checks it with Notion", YOUTUBE: "checks it with YouTube", GEMINI: "checks it with Google", GROQ: "checks it with Groq", OPENROUTER: "checks it with OpenRouter",
    OPENAI: "checks it with OpenAI", ANTHROPIC: "checks it with Anthropic", ELEVENLABS: "checks it with ElevenLabs", GOOGLE_TTS: "checks it with Google", APIFY: "checks it with Apify",
}

/** "service role key", from what was saved with a Supabase credential. Nothing for a key whose kind is not known. */
const keyRoleLabel = (role?: string) => role && role !== "unknown" && Object.hasOwn(KEY_ROLE_LABELS, role) ? KEY_ROLE_LABELS[role as SupabaseKeyRole] : undefined

/** The name used when the name box is left empty: "Groq key", then "Groq key 2" for a second one. */
const defaultName = (type: CredentialType, number = 1) =>
    `${CREDENTIAL_TYPES[type].label}${isAppCredential(type) || type === "VECTOR_DB" ? "" : ` ${secretWord(type)}`}${number > 1 ? ` ${number}` : ""}`

/** Field rules for both new and saved credentials. `saved` is the credential being edited. */
const schemaFor = (saved: { appId?: string; projectUrl?: string; accountSid?: string } | null) => z.object({
    name: z.string().trim().max(80, "Use 80 characters or fewer"),
    type: z.enum(CredentialType),
    value: z.string().trim(),
    appId: z.string().trim(),
    appSecret: z.string().trim(),
    configId: z.string().trim(),
    accountId: z.string().trim(),
    phoneNumberId: z.string().trim(),
    projectUrl: z.string().trim(),
    accountSid: z.string().trim(),
    sender: z.string().trim(),
}).superRefine((values, ctx) => {
    const issue = (path: (typeof FIELDS)[number], message: string) => ctx.addIssue({ code: "custom", path: [path], message })
    if (values.type === "META_APP") {
        if (!META_APP_ID_PATTERN.test(values.appId)) issue("appId", values.appId ? "An App ID is a long number, like 1234567890123456" : "Paste the App ID")
        const needsSecret = !saved || values.appId !== saved.appId
        if (needsSecret && !values.appSecret) issue("appSecret", saved ? "Each app has its own secret: paste this app's App Secret too" : "Paste the App Secret")
        if (/\s/.test(values.appSecret)) issue("appSecret", "Remove the spaces: paste just the secret")
        if (values.configId && !META_CONFIG_ID_PATTERN.test(values.configId)) issue("configId", "A configuration ID is a long number")
    } else if (values.type === "LINKEDIN_APP") {
        if (!LINKEDIN_CLIENT_ID_PATTERN.test(values.appId)) issue("appId", values.appId ? "A Client ID is a short code of letters and numbers, from your app's Auth tab" : "Paste the Client ID")
        const needsSecret = !saved || values.appId !== saved.appId
        if (needsSecret && !values.appSecret) issue("appSecret", saved ? "Each app has its own secret: paste this app's Client Secret too" : "Paste the Client Secret")
        if (/\s/.test(values.appSecret)) issue("appSecret", "Remove the spaces: paste just the secret")
    } else {
        if (!saved && !values.value) issue("value", `Paste the ${nounOf(CREDENTIAL_TYPES[values.type].kind)}`)
        if (isWebhookCredential(values.type)) {
            // A saved webhook stays when the box is left empty. A pasted one has to be an address of its own service.
            const pasted = values.value ? parseWebhookUrl(values.type, values.value) : null
            if (pasted && !pasted.ok) issue("value", pasted.message)
        } else if (values.type === "REDIS") {
            // A pasted connection has to be a redis:// or rediss:// address of a server out on the internet.
            const pasted = values.value ? parseRedisUrl(values.value) : null
            if (pasted && !pasted.ok) issue("value", pasted.message)
        } else if (values.type === "VECTOR_DB") {
            // The same for a postgresql:// address, which may be inside a command.
            const pasted = values.value ? parsePostgresUrl(values.value) : null
            if (pasted && !pasted.ok) issue("value", pasted.message)
        } else if (/\s/.test(values.value)) issue("value", "Remove the spaces: paste just the key")
        if (values.type === "SUPABASE") {
            const project = parseProjectUrl(values.projectUrl)
            if (!project.ok) issue("projectUrl", project.message)
            // A key belongs to one project, so moving a credential to another project needs that project's key.
            else if (saved && !values.value && project.url !== saved.projectUrl) issue("value", "Each project has its own keys: paste this project's key too")
            if (values.value && !/\s/.test(values.value) && !KEY_CHARACTERS.test(values.value)) issue("value", "That has characters an API key never has. Paste just the key.")
        }
        if (values.type === "CLOUDFLARE" && !CLOUDFLARE_ACCOUNT_ID_PATTERN.test(values.accountId)) {
            issue("accountId", values.accountId ? "An account ID is 32 letters and numbers" : "Paste the account ID")
        }
        // Unlike other keys, a bot token must have this shape: it becomes part of an address.
        if (values.type === "TELEGRAM_BOT" && values.value && !TELEGRAM_TOKEN_PATTERN.test(values.value)) {
            issue("value", "That does not look like a bot token. It is a number, a colon and about 35 letters and numbers: 123456789:AAH…")
        }
        if (values.type === "WHATSAPP" && !PHONE_NUMBER_ID_PATTERN.test(values.phoneNumberId)) {
            issue("phoneNumberId", values.phoneNumberId ? "A phone number ID is a long number, like 106540352242922. It is not the phone number itself." : "Paste the phone number ID")
        }
        if (values.type === "TWILIO") {
            if (!TWILIO_ACCOUNT_SID_PATTERN.test(values.accountSid)) {
                issue("accountSid", values.accountSid ? "An Account SID is AC followed by 32 letters and numbers" : "Paste the Account SID")
            } else if (saved && !values.value && values.accountSid !== saved.accountSid) {
                // A token belongs to one account, so moving a credential to another account needs that account's token.
                issue("value", "Each account has its own Auth Token: paste this account's token too")
            }
            const sender = parseSender(values.sender)
            if (!sender.ok) issue("sender", sender.message)
        }
    }
})

/** Shows a server error under its field, or above the buttons. */
function showServerError(form: UseFormReturn<FormValues>, error: unknown) {
    const field = error instanceof TRPCClientError ? (error.data as { field?: string } | undefined)?.field : undefined
    const message = error instanceof Error ? error.message : "Something went wrong. Try again."
    const known = FIELDS.find((name) => name === field)
    if (known) form.setError(known, { message }, { shouldFocus: true })
    else form.setError("root", { message })
}

/* ---------- Pieces ---------- */

type Back = {
    label: string
    href: string
    /** Goes back in place, without loading the page again. */
    onClick?: () => void
}

function BackLink({ label = "Credentials", href = "/credentials", onClick }: Partial<Back>) {
    return (
        <Link
            href={href}
            onClick={onClick && ((event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return
                event.preventDefault()
                onClick()
            })}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
            <ArrowLeftIcon className="size-4" />{label}
        </Link>
    )
}

function SecretInput({ invalid, className, ...props }: React.ComponentProps<typeof Input> & { invalid?: boolean }) {
    const [visible, setVisible] = useState(false)
    return (
        <div className="relative">
            <Input
                {...props}
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                spellCheck={false}
                aria-invalid={invalid}
                className={cn("pr-10 font-mono placeholder:font-sans", className)}
            />
            <button
                type="button"
                onClick={() => setVisible((current) => !current)}
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-1.5 text-muted-foreground hover:text-foreground"
                aria-label={visible ? "Hide" : "Show"}
                title={visible ? "Hide" : "Show"}
            >
                {visible ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
            </button>
        </div>
    )
}

/** A gentle note when a value does not look like what was asked for. It never blocks saving. */
function Hint({ children }: { children: React.ReactNode }) {
    return <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400"><TriangleAlertIcon className="mt-px size-3.5 shrink-0" />{children}</p>
}

/** A link inside a sentence. It wraps like the words around it, and the arrow stays with its last word. */
function HelpLink({ href, children }: { href: string; children: string }) {
    const last = children.lastIndexOf(" ") + 1;
    return (
        <a href={href} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
            {children.slice(0, last)}
            <span className="whitespace-nowrap">{children.slice(last)}<ArrowUpRightIcon className="ml-0.5 inline size-3" /></span>
        </a>
    )
}

/** Two ways to a free database, step by step. Pika tells the same steps to anyone who asks. */
function DatabaseHelp() {
    const [way, setWay] = useState<"neon" | "supabase">("neon")
    return (
        <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
            <h2 className="font-medium">Making a free database</h2>
            <Tabs value={way} onValueChange={(next) => setWay(next as typeof way)}>
                <TabsList className="w-full" aria-label="Where to make it">
                    <TabsTrigger value="neon">Neon</TabsTrigger>
                    <TabsTrigger value="supabase">Supabase</TabsTrigger>
                </TabsList>
            </Tabs>
            <GuideSteps guide={GUIDES[way]} />
            <p className="text-xs text-muted-foreground">
                Any other Postgres that can be reached over the internet works too. To talk about files, it also needs the{" "}
                <span className="font-mono text-foreground">vector</span> extension. Clock Work only uses a part of its own there,
                called <span className="font-mono text-foreground">clock_work</span>.
            </p>
            <p className="text-xs text-muted-foreground">Keep the URL private: anyone who has it can read and change everything in the database.</p>
        </section>
    )
}

/** Where to get the key or app, beside the form. */
function HelpCard({ type, appId }: { type: CredentialType; appId?: string }) {
    const info = CREDENTIAL_TYPES[type]
    if (type === "META_APP") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Setting up your Meta app</h2>
                <MetaSetupSteps last={<>Paste the App ID and App Secret from the app&apos;s <span className="font-medium">App settings &gt; Basic</span> page here.</>} />
                {appId && (
                    <a href={`https://developers.facebook.com/apps/${appId}/settings/basic/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                        Open this app in Meta for Developers<ArrowUpRightIcon className="size-3.5" />
                    </a>
                )}
                <p className="text-xs text-muted-foreground">{DEVELOPMENT_MODE_NOTE}</p>
            </section>
        )
    }
    if (type === "LINKEDIN_APP") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Setting up your LinkedIn app</h2>
                <LinkedInSetupSteps last={<>Paste the <span className="font-medium">Client ID</span> and <span className="font-medium">Primary Client Secret</span> from the same Auth tab here.</>} />
                <p className="text-xs text-muted-foreground">{SIGN_IN_LIMIT_NOTE}</p>
            </section>
        )
    }
    if (type === "DISCORD_WEBHOOK") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Making a Discord webhook</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>In Discord, open the settings of the channel to post in (the cog beside its name).</li>
                    <li>Go to <span className="font-medium text-foreground">Integrations</span>, then <span className="font-medium text-foreground">Webhooks</span>, and press <span className="font-medium text-foreground">New Webhook</span>.</li>
                    <li>Name it if you like, press <span className="font-medium text-foreground">Copy Webhook URL</span> and paste it here.</li>
                </ol>
                <p className="text-xs text-muted-foreground">
                    You need the Manage Webhooks permission on the server.{" "}
                    <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>
                </p>
                <p className="text-xs text-muted-foreground">Anyone with the URL can post to the channel, so keep it to yourself. After saving, open the credential and press Send a test message.</p>
            </section>
        )
    }
    if (type === "SLACK_WEBHOOK") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Making a Slack webhook</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                        and press <span className="font-medium text-foreground">Create New App</span>, then <span className="font-medium text-foreground">From scratch</span>. Pick your workspace.
                    </li>
                    <li>Open <span className="font-medium text-foreground">Incoming Webhooks</span> and switch it on.</li>
                    <li>Press <span className="font-medium text-foreground">Add New Webhook to Workspace</span>, pick the channel and allow it.</li>
                    <li>Copy the <span className="font-medium text-foreground">Webhook URL</span> and paste it here.</li>
                </ol>
                <p className="text-xs text-muted-foreground">Some workspaces need an admin to approve a new app.</p>
                <p className="text-xs text-muted-foreground">Anyone with the URL can post to the channel, so keep it to yourself. After saving, open the credential and press Send a test message.</p>
            </section>
        )
    }
    if (type === "TELEGRAM_BOT") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Making a Telegram bot</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        In Telegram, open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                        (the official bot for making bots).
                    </li>
                    <li>Send <span className="font-mono text-foreground">/newbot</span>, then choose a name and a username that ends in <span className="font-mono text-foreground">bot</span>.</li>
                    <li>BotFather replies with a token like <span className="font-mono text-foreground">123456789:AAH…</span>. Copy it and paste it here.</li>
                </ol>
                <p className="text-xs text-muted-foreground">
                    A bot can only write to a person who opened it and pressed Start, or to a group or channel it was added to (a channel needs it as an admin).
                    In a Telegram step, the Find my chats button lists the chats that have written to your bot.
                </p>
                <p className="text-xs text-muted-foreground">Anyone with the token can use your bot, so keep it private. To get a new one, send /revoke to BotFather. Telegram is free.</p>
            </section>
        )
    }
    if (type === "WHATSAPP") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Getting WhatsApp access from Meta</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        In{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>
                        , make an app and add the <span className="font-medium text-foreground">WhatsApp</span> product to it.
                    </li>
                    <li>Open <span className="font-medium text-foreground">WhatsApp &gt; API Setup</span>. Meta gives you a free test phone number there, and shows its <span className="font-medium text-foreground">Phone number ID</span>. Paste it here.</li>
                    <li>Paste an <span className="font-medium text-foreground">access token</span>. The temporary one on that page stops working within a day: for a workflow that keeps running, make a permanent one with a system user in Business Settings (permission whatsapp_business_messaging).</li>
                </ol>
                <p className="text-xs text-muted-foreground">A test number can only message up to 5 numbers you add and confirm under &ldquo;To&rdquo; on the API Setup page. To message anyone, add your own business phone number.</p>
                <p className="text-xs text-muted-foreground">
                    Meta bills your own WhatsApp Business account for some messages (mostly templates), and Clock Work adds nothing.{" "}
                    <HelpLink href="https://developers.facebook.com/docs/whatsapp/pricing">WhatsApp pricing</HelpLink>
                </p>
            </section>
        )
    }
    if (type === "TWILIO") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Getting a Twilio account for texts</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                        and sign up. A free trial comes with some credit.
                    </li>
                    <li>On the Console&apos;s home page, copy the <span className="font-medium text-foreground">Account SID</span> and the <span className="font-medium text-foreground">Auth Token</span> (press Show) and paste them here.</li>
                    <li>
                        Get a sender: under <span className="font-medium text-foreground">Phone Numbers &gt; Manage &gt; Buy a number</span>, choose a number that can send SMS (a trial account gets one free) and paste it as <span className="font-medium text-foreground">Send from</span>.
                        A <span className="font-medium text-foreground">Messaging Service</span> ID (it starts with MG) works too, and so does a sender name where your country allows one.
                    </li>
                </ol>
                <p className="text-xs text-muted-foreground">
                    A trial account can only text numbers you have verified in the Console, and starts every text with a line saying so. Upgrading the account lifts both.
                </p>
                <p className="text-xs text-muted-foreground">
                    Some countries want a sender registered before texts get through: the United States needs{" "}
                    <HelpLink href="https://www.twilio.com/docs/messaging/compliance/a2p-10dlc">A2P 10DLC</HelpLink>{" "}
                    for ordinary numbers, and India needs{" "}
                    <HelpLink href="https://www.twilio.com/en-us/guidelines/in/sms">DLT registration</HelpLink>
                    . Only text people who agreed to hear from you.
                </p>
                <p className="text-xs text-muted-foreground">
                    Twilio bills your own account for each part of each text, and Clock Work adds nothing.{" "}
                    <HelpLink href="https://www.twilio.com/en-us/sms/pricing">SMS pricing</HelpLink>
                </p>
                <p className="text-xs text-muted-foreground">Anyone with the Auth Token can use your account, so keep it private. You can change it in the Console, and then paste the new one here.</p>
            </section>
        )
    }
    if (type === "APIFY") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Getting an Apify API token</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                        and sign in. A free account is enough.
                    </li>
                    <li>Under <span className="font-medium text-foreground">Personal API tokens</span>, press <span className="font-medium text-foreground">Create a new token</span>. Naming it &ldquo;Clock Work&rdquo; makes it easy to find later.</li>
                    <li>Copy the token and paste it here. Keep it private: anyone who has it can run Actors on your account.</li>
                </ol>
                <p className="text-xs text-muted-foreground">Runs are billed to your own Apify account. Its free plan includes some usage each month, and every Apify step can set a spending limit.</p>
            </section>
        )
    }
    if (type === "GITHUB") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Getting a GitHub token</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                        and sign in.
                    </li>
                    <li>Choose the repositories the token may use, and give it the permissions the steps need: <span className="font-medium text-foreground">Issues</span>, <span className="font-medium text-foreground">Pull requests</span>, <span className="font-medium text-foreground">Contents</span> (read) or <span className="font-medium text-foreground">Actions</span> (write), as needed.</li>
                    <li>Press <span className="font-medium text-foreground">Generate token</span>, copy it and paste it here. Keep it private: anyone who has it can act on those repositories.</li>
                </ol>
            </section>
        )
    }
    if (type === "NOTION") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Getting a Notion integration token</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                        and press <span className="font-medium text-foreground">New connection</span>{" "}
                        (Notion&apos;s name for an integration). You need to be an owner of the workspace.
                    </li>
                    <li>Choose <span className="font-medium text-foreground">API token</span> as the authentication method and create it.</li>
                    <li>On its <span className="font-medium text-foreground">Configuration</span> tab, allow what your steps need: <span className="font-medium text-foreground">Read content</span>, <span className="font-medium text-foreground">Insert content</span> and <span className="font-medium text-foreground">Update content</span>. Copy the <span className="font-medium text-foreground">API token</span> from the same tab and paste it here.</li>
                    <li>In Notion, open each page or database the steps will use, choose <span className="font-medium text-foreground">••• → Connections</span> and add your integration. Pages inside it are included.</li>
                </ol>
                <p className="text-xs text-muted-foreground">The integration can only reach what you share with it. Keep the token private: anyone who has it can use those pages.</p>
            </section>
        )
    }
    if (type === "YOUTUBE") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Getting a YouTube API key</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>
                        , choose or make a project, and press <span className="font-medium text-foreground">Enable</span>.
                    </li>
                    <li>Go to <span className="font-medium text-foreground">APIs &amp; Services &gt; Credentials</span>, press <span className="font-medium text-foreground">Create credentials</span> and choose <span className="font-medium text-foreground">API key</span>.</li>
                    <li>Copy the key (it starts with <span className="font-mono text-foreground">AIza</span>) and paste it here. If you restrict it, allow <span className="font-medium text-foreground">YouTube Data API v3</span> and add no website or IP restriction: the app calls YouTube from its server.</li>
                </ol>
                <p className="text-xs text-muted-foreground">It is free and needs no billing account: the daily quota covers about 100 searches. A Gemini key from Google AI Studio does not work here.</p>
            </section>
        )
    }
    if (type === "ELEVENLABS") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Getting an ElevenLabs key</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                        and sign in. A free account is enough.
                    </li>
                    <li>Make a new API key. If you limit what it can do, allow <span className="font-medium text-foreground">Text to Speech</span>, <span className="font-medium text-foreground">Speech to Text</span> and <span className="font-medium text-foreground">Voices</span> (read).</li>
                    <li>Copy it and paste it here. ElevenLabs shows it only once.</li>
                </ol>
                <p className="text-xs text-muted-foreground">The free plan has 10,000 credits a month: about 20,000 spoken characters with the quicker voice. Listening uses the same credits. When they run out, Pika moves on to the next voice in your list.</p>
                <p className="text-xs text-muted-foreground">On the free plan, only the voices in your own account can be used from another app, so Pika lists those.</p>
            </section>
        )
    }
    if (type === "GOOGLE_TTS") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Getting a Google Text-to-Speech key</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>
                        , choose or make a project, and press <span className="font-medium text-foreground">Enable</span>. Google asks for a billing account here.
                    </li>
                    <li>Go to <span className="font-medium text-foreground">APIs &amp; Services &gt; Credentials</span>, press <span className="font-medium text-foreground">Create credentials</span> and choose <span className="font-medium text-foreground">API key</span>.</li>
                    <li>Copy the key and paste it here. If you restrict it, allow <span className="font-medium text-foreground">Cloud Text-to-Speech API</span> and add no website or IP restriction: the app calls Google from its server.</li>
                </ol>
                <p className="text-xs text-muted-foreground">
                    Free each month: a million characters with the newest voices, or 4 million with WaveNet and Standard ones. After that Google charges your billing account.
                    Pika stops at 90% of the free characters, but it can only count what it speaks itself.
                </p>
                <p className="text-xs text-muted-foreground">Don&apos;t want to give Google a card? Gemini, Groq and ElevenLabs voices need none.</p>
            </section>
        )
    }
    if (type === "SUPABASE") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Connecting a Supabase project</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                        and choose your project. A free project is enough.
                    </li>
                    <li>Copy a <span className="font-medium text-foreground">secret key</span> (it starts with <span className="font-mono text-foreground">sb_secret_</span>), or the older <span className="font-medium text-foreground">service_role</span> key under Legacy API keys, and paste it here.</li>
                    <li>Paste the <span className="font-medium text-foreground">project URL</span>, like <span className="font-mono break-all text-foreground">{PROJECT_URL_EXAMPLE}</span>. The project&apos;s dashboard link from your browser&apos;s address bar works too.</li>
                </ol>
                <p className="text-xs text-muted-foreground">
                    A secret or service_role key skips row-level security, so keep it private: anyone who has it can read and change every table.
                    A publishable (anon) key is safer, but it only reaches the rows your row-level security rules allow.
                </p>
                <p className="text-xs text-muted-foreground">Clock Work checks the project and key with Supabase when you save.</p>
            </section>
        )
    }
    if (type === "VECTOR_DB") return <DatabaseHelp />
    if (type === "REDIS") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Getting a Redis connection URL</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Make a free database with a Redis service, for example{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                        or Redis Cloud.
                    </li>
                    <li>Open the database and copy its <span className="font-medium text-foreground">connection URL</span>. It looks like <span className="font-mono break-all text-foreground">{REDIS_URL_EXAMPLE}</span> and holds the password.</li>
                    <li>If your service needs an encrypted connection (Upstash does) and the URL starts with <span className="font-mono text-foreground">redis://</span>, change that to <span className="font-mono text-foreground">rediss://</span> with two s.</li>
                </ol>
                <p className="text-xs text-muted-foreground">Clock Work connects from its own servers, so the database has to be reachable over the internet. Addresses that only exist on your own computer or network, like localhost, are refused.</p>
                <p className="text-xs text-muted-foreground">Keep the URL private: anyone who has it can read and change everything in the database. Clock Work connects to it when you save.</p>
            </section>
        )
    }
    if (type === "CLOUDFLARE") {
        return (
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <h2 className="font-medium">Getting a Cloudflare token</h2>
                <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                    <li>
                        Open{" "}
                        <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                        and sign in. A free account is enough.
                    </li>
                    <li>Press &ldquo;Use REST API&rdquo;, then &ldquo;Create a Workers AI API Token&rdquo;.</li>
                    <li>Copy the token and the Account ID from the same page and paste both here.</li>
                </ol>
            </section>
        )
    }
    return (
        <section className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
            <h2 className="font-medium">Getting {withArticle(info.label)} key</h2>
            <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground">
                <li>
                    Open{" "}
                    <HelpLink href={info.getUrl}>{info.getLabel}</HelpLink>{" "}
                    and sign in.
                </li>
                <li>Create a new API key. Naming it &ldquo;Clock Work&rdquo; makes it easy to find later.</li>
                <li>Copy it and paste it here. Most sites show a key only once.</li>
            </ol>
        </section>
    )
}

function SecurityNote() {
    return (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheckIcon className="mt-px size-3.5 shrink-0" />
            Secrets are encrypted before they are stored and are never sent back to your browser. To change one, paste a new one.
        </p>
    )
}

/** The fields for one credential type. */
function TypeFields({ form, type, saved }: {
    form: UseFormReturn<FormValues>
    type: CredentialType
    /** The credential being edited, or null for a new one. */
    saved: SavedCredential | null
}) {
    const info = CREDENTIAL_TYPES[type]
    // These ask for something else first, so the key isn't where people start.
    const hasFieldsBefore = ["CLOUDFLARE", "WHATSAPP", "TWILIO", "SUPABASE"].includes(type)
    const [value, appId, appSecret, configId, projectUrl, accountSid] = useWatch({ control: form.control, name: ["value", "appId", "appSecret", "configId", "projectUrl", "accountSid"] })
    const [advanced, setAdvanced] = useState(Boolean(configId))

    // A Supabase credential moved to another project needs that project's key: say so under the address.
    const typedProject = type === "SUPABASE" ? parseProjectUrl(projectUrl) : null
    const projectChanged = Boolean(saved && typedProject && typedProject.ok && typedProject.url !== saved.details.projectUrl)
    // The same for a Twilio credential moved to another account: the saved token belongs to the old one.
    const accountMoved = Boolean(saved && type === "TWILIO" && TWILIO_ACCOUNT_SID_PATTERN.test(accountSid.trim()) && accountSid.trim() !== saved.details.accountSid)

    /** The line under the key box: a warning when it looks wrong or is only a public key, otherwise what the key is for. */
    const keyNote = () => {
        const typed = value.trim()
        if (typed && info.looksRight && !info.looksRight.test(typed)) {
            if (type === "TELEGRAM_BOT") return <Hint>This does not look like a bot token: a number, a colon, then about 35 letters and numbers. Check that you copied all of it.</Hint>
            if (type === "SUPABASE") return <Hint>This does not look like a Supabase API key. New ones start with sb_secret_ or sb_publishable_, older ones are a long code in three parts joined by dots. Check that you copied all of it.</Hint>
            if (type === "TWILIO") return <Hint>An Auth Token is 32 letters and numbers. Check that you copied all of it, and that it is not the Account SID (which starts with AC).</Hint>
            return <Hint>This does not look like {withArticle(info.label)} key{info.placeholder ? ` (they start with ${info.placeholder.replace("...", "")})` : ""}. Check that you copied all of it.</Hint>
        }
        if (type === "SUPABASE") {
            const role = typed ? supabaseKeyRole(typed) : saved?.details.keyRole as SupabaseKeyRole | undefined
            if (role === "anon" || role === "publishable") {
                return <Hint>This is a public key. It only reaches the rows your row-level security rules allow, so adding or changing rows usually fails. For writes, use a secret or service role key.</Hint>
            }
            if (typed && role && hasFullAccess(role)) return <FieldDescription>A {KEY_ROLE_LABELS[role]}: it skips row-level security, so keep it private.</FieldDescription>
        }
        const checkedBy = CHECKED_BY[type]
        return <FieldDescription>{saved ? "Paste a new one only to replace the saved one." : checkedBy ? `Clock Work ${checkedBy} when you save.` : `Paste the whole ${secretWord(type)}, with nothing around it.`}</FieldDescription>
    }

    if (type === "LINKEDIN_APP") {
        const changed = Boolean(saved) && appId.trim() !== saved?.details.appId
        return (
            <>
                <Controller name="appId" control={form.control} render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="credential-client-id">Client ID</FieldLabel>
                        <Input {...field} id="credential-client-id" autoComplete="off" spellCheck={false} className="font-mono" placeholder="86abc12defgh34" aria-invalid={fieldState.invalid} />
                        {fieldState.invalid
                            ? <FieldError errors={[fieldState.error]} />
                            : changed && saved?.profiles.length
                                ? <Hint>A different app cannot use the profile connected through the current one, so saving disconnects it.</Hint>
                                : <FieldDescription>From your app&apos;s Auth tab. It is not secret.</FieldDescription>}
                    </Field>
                )} />
                <Controller name="appSecret" control={form.control} render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="credential-client-secret">Client Secret</FieldLabel>
                        <SecretInput
                            {...field}
                            id="credential-client-secret"
                            invalid={fieldState.invalid}
                            placeholder={saved && !changed ? "Leave empty to keep the saved secret" : "Primary Client Secret, from the Auth tab"}
                        />
                        {fieldState.invalid
                            ? <FieldError errors={[fieldState.error]} />
                            : <FieldDescription>LinkedIn checks it the first time you press Connect in a LinkedIn step.</FieldDescription>}
                    </Field>
                )} />
            </>
        )
    }

    if (type !== "META_APP") {
        return (
            <>
                {type === "CLOUDFLARE" && (
                    <Controller name="accountId" control={form.control} render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                            <FieldLabel htmlFor="credential-account-id">Account ID</FieldLabel>
                            <Input {...field} id="credential-account-id" autoComplete="off" spellCheck={false} className="font-mono" placeholder="0123456789abcdef0123456789abcdef" aria-invalid={fieldState.invalid} />
                            {fieldState.invalid
                                ? <FieldError errors={[fieldState.error]} />
                                : <FieldDescription>Shown beside the token on the Workers AI page. It is not secret.</FieldDescription>}
                        </Field>
                    )} />
                )}
                {type === "WHATSAPP" && (
                    <Controller name="phoneNumberId" control={form.control} render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                            <FieldLabel htmlFor="credential-phone-number-id">Phone number ID</FieldLabel>
                            <Input {...field} id="credential-phone-number-id" inputMode="numeric" autoComplete="off" spellCheck={false} className="font-mono" placeholder="106540352242922" aria-invalid={fieldState.invalid} />
                            {fieldState.invalid
                                ? <FieldError errors={[fieldState.error]} />
                                : saved?.details.phone
                                    ? <FieldDescription>Messages are sent from {saved.details.phone}{saved.details.verifiedName ? ` (${saved.details.verifiedName})` : ""}. Clock Work checks the token and this ID with Meta when you save.</FieldDescription>
                                    : <FieldDescription>Shown under WhatsApp &gt; API Setup, below the sender number. It is a long number, not the phone number itself.</FieldDescription>}
                        </Field>
                    )} />
                )}
                {type === "TWILIO" && (
                    <>
                        <Controller name="accountSid" control={form.control} render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                                <FieldLabel htmlFor="credential-account-sid">Account SID</FieldLabel>
                                <Input {...field} id="credential-account-sid" autoComplete="off" spellCheck={false} className="font-mono" placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" aria-invalid={fieldState.invalid} />
                                {fieldState.invalid
                                    ? <FieldError errors={[fieldState.error]} />
                                    : accountMoved
                                        ? <Hint>A token belongs to one account, so paste this account&apos;s Auth Token as well.</Hint>
                                        : <FieldDescription>Shown at the top of the Twilio Console. It starts with AC and is not secret.</FieldDescription>}
                            </Field>
                        )} />
                        <Controller name="sender" control={form.control} render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                                <FieldLabel htmlFor="credential-sender">Send from</FieldLabel>
                                <Input {...field} id="credential-sender" autoComplete="off" spellCheck={false} className="font-mono" placeholder="+14155552671" aria-invalid={fieldState.invalid} />
                                {fieldState.invalid
                                    ? <FieldError errors={[fieldState.error]} />
                                    : <FieldDescription>A Twilio number with its country code, a Messaging Service ID (MG…), or a sender name of up to 11 letters where your country allows one. Clock Work checks it with Twilio when you save.</FieldDescription>}
                            </Field>
                        )} />
                    </>
                )}
                {type === "SUPABASE" && (
                    <Controller name="projectUrl" control={form.control} render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                            <FieldLabel htmlFor="credential-project-url">Project URL</FieldLabel>
                            <Input {...field} id="credential-project-url" inputMode="url" autoComplete="off" spellCheck={false} className="font-mono" placeholder={PROJECT_URL_EXAMPLE} aria-invalid={fieldState.invalid} />
                            {fieldState.invalid
                                ? <FieldError errors={[fieldState.error]} />
                                : projectChanged
                                    ? <Hint>A key belongs to one project, so paste this project&apos;s key as well.</Hint>
                                    : <FieldDescription>From your project&apos;s settings, or its dashboard link in your browser&apos;s address bar. It is not secret.</FieldDescription>}
                        </Field>
                    )} />
                )}
                <Controller name="value" control={form.control} render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                        <div className="flex items-center justify-between gap-3">
                            <FieldLabel htmlFor="credential-value">{info.kind}</FieldLabel>
                            {!saved && (
                                <a href={info.getUrl} target="_blank" rel="noreferrer" title={info.getLabel} className="inline-flex items-center gap-0.5 text-xs font-medium text-primary hover:underline">
                                    Where to get it<ArrowUpRightIcon className="size-3" />
                                </a>
                            )}
                        </div>
                        <SecretInput
                            {...field}
                            id="credential-value"
                            autoFocus={!saved && !hasFieldsBefore}
                            invalid={fieldState.invalid}
                            placeholder={saved ? (projectChanged ? "Paste this project's key" : accountMoved ? "Paste this account's Auth Token" : `Leave empty to keep ${saved.details.hint ?? `the saved ${secretWord(type)}`}`) : info.placeholder}
                        />
                        {fieldState.invalid ? <FieldError errors={[fieldState.error]} /> : keyNote()}
                    </Field>
                )} />
            </>
        )
    }

    const appChanged = Boolean(saved) && appId.trim() !== saved?.details.appId
    return (
        <>
            <Controller name="appId" control={form.control} render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="credential-app-id">App ID</FieldLabel>
                    <Input {...field} id="credential-app-id" inputMode="numeric" autoComplete="off" spellCheck={false} className="font-mono" placeholder="1234567890123456" aria-invalid={fieldState.invalid} />
                    {fieldState.invalid
                        ? <FieldError errors={[fieldState.error]} />
                        : appChanged && saved?.pages.length
                            ? <Hint>A different app cannot use the {saved.pages.length} Page{saved.pages.length === 1 ? "" : "s"} connected through the current one, so saving disconnects {saved.pages.length === 1 ? "it" : "them"}.</Hint>
                            : <FieldDescription>A number from the top of App settings &gt; Basic. It is not secret.</FieldDescription>}
                </Field>
            )} />
            <Controller name="appSecret" control={form.control} render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="credential-app-secret">App Secret</FieldLabel>
                    <SecretInput
                        {...field}
                        id="credential-app-secret"
                        invalid={fieldState.invalid}
                        placeholder={saved && !appChanged ? "Leave empty to keep the saved secret" : "From App settings > Basic (press Show)"}
                    />
                    {fieldState.invalid
                        ? <FieldError errors={[fieldState.error]} />
                        : appSecret.trim() && !META_SECRET_PATTERN.test(appSecret.trim())
                            ? <Hint>App Secrets are usually 32 letters and numbers. Check that you copied all of it.</Hint>
                            : <FieldDescription>Clock Work checks it with Meta when you save.</FieldDescription>}
                </Field>
            )} />
            <div className="rounded-lg border">
                <button
                    type="button"
                    onClick={() => setAdvanced((current) => !current)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm"
                    aria-expanded={advanced}
                >
                    <span>Facebook Login for Business <span className="text-muted-foreground">(optional)</span></span>
                    <ChevronDownIcon className={cn("size-4 text-muted-foreground transition-transform", advanced && "rotate-180")} />
                </button>
                {advanced && (
                    <div className="border-t px-3 py-3">
                        <Controller name="configId" control={form.control} render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                                <FieldLabel htmlFor="credential-config-id">Login configuration ID</FieldLabel>
                                <Input {...field} id="credential-config-id" inputMode="numeric" autoComplete="off" className="font-mono" placeholder="Leave empty for regular Facebook Login" aria-invalid={fieldState.invalid} />
                                {fieldState.invalid
                                    ? <FieldError errors={[fieldState.error]} />
                                    : <FieldDescription>Only for apps that use Facebook Login for Business: the configuration that asks for Page and Instagram posting permissions.</FieldDescription>}
                            </Field>
                        )} />
                    </div>
                )}
            </div>
        </>
    )
}

function NameField({ form, type, number }: { form: UseFormReturn<FormValues>; type: CredentialType; number?: number }) {
    return (
        <Controller name="name" control={form.control} render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="credential-name">Name <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
                <Input {...field} id="credential-name" maxLength={80} placeholder={defaultName(type, number)} aria-invalid={fieldState.invalid} />
                {fieldState.invalid
                    ? <FieldError errors={[fieldState.error]} />
                    : <FieldDescription>How it appears wherever you choose it.</FieldDescription>}
            </Field>
        )} />
    )
}

function FormFooter({ form, pending, label, cancelHref }: { form: UseFormReturn<FormValues>; pending: boolean; label: string; cancelHref: string }) {
    const rootError = form.formState.errors.root?.message
    return (
        <div className="space-y-3 border-t pt-5">
            {rootError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{rootError}</p>}
            <div className="flex flex-wrap items-center justify-end gap-2">
                <Button type="button" variant="outline" asChild><Link href={cancelHref}>Cancel</Link></Button>
                <Button type="submit" disabled={pending}>
                    {pending && <Loader2Icon className="size-4 animate-spin" />}
                    {pending ? "Checking and saving…" : label}
                </Button>
            </div>
        </div>
    )
}

/* ---------- New credential ---------- */

export const CredentialForm = ({ type, pasted = "", number = 1, fromStep = false, purpose, back, onSaved }: {
    type: CredentialType
    /** A key that was pasted while choosing the service. */
    pasted?: string
    /** Which one of its kind it is, for the name it gets when none is typed. */
    number?: number
    /** Opened from a step's "Add" link, in a new tab: offer to go back there after saving. */
    fromStep?: boolean
    /** What happens with it once it is saved, when something is waiting for it. */
    purpose?: string | null
    back: Back
    onSaved: () => void
}) => {
    const createCredential = useCreateCredential()
    const info = CREDENTIAL_TYPES[type]
    const [savedName, setSavedName] = useState<string | null>(null)

    const form = useForm<FormValues>({
        resolver: zodResolver(schemaFor(null)),
        defaultValues: { name: "", type, value: pasted, appId: "", appSecret: "", configId: "", accountId: "", phoneNumberId: "", projectUrl: "", accountSid: "", sender: "" },
    })

    const onSubmit = (values: FormValues) => {
        const name = values.name.trim() || defaultName(values.type, number)
        const input = values.type === "META_APP"
            ? { type: values.type, name, appId: values.appId.trim(), appSecret: values.appSecret.trim(), configId: values.configId.trim() || undefined }
            : values.type === "LINKEDIN_APP"
                ? { type: values.type, name, appId: values.appId.trim(), appSecret: values.appSecret.trim() }
                : values.type === "CLOUDFLARE"
                    ? { type: values.type, name, value: values.value.trim(), accountId: values.accountId.trim() }
                    : values.type === "WHATSAPP"
                        ? { type: values.type, name, value: values.value.trim(), phoneNumberId: values.phoneNumberId.trim() }
                        : values.type === "SUPABASE"
                            ? { type: values.type, name, value: values.value.trim(), projectUrl: values.projectUrl.trim() }
                            : values.type === "TWILIO"
                                ? { type: values.type, name, value: values.value.trim(), accountSid: values.accountSid.trim(), sender: values.sender.trim() }
                                : { type: values.type, name, value: values.value.trim() }
        createCredential.mutate(input, {
            onSuccess: (created) => fromStep ? setSavedName(created.name) : onSaved(),
            onError: (error) => showServerError(form, error),
        })
    }

    if (savedName) return <SavedForStep name={savedName} />

    return (
        <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <BackLink {...back} />
            <header className="flex items-center gap-4">
                <CredentialTile type={type} className="size-12 rounded-2xl" />
                <div className="min-w-0">
                    <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight">
                        Connect {type === "VECTOR_DB" ? "your database" : info.label}<CostBadge cost={info.cost} />
                    </h1>
                    <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">{info.usedBy}</p>
                </div>
            </header>
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_20rem]">
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 rounded-xl border bg-card p-5 sm:p-6" noValidate>
                    {purpose && <p className="rounded-lg bg-primary/8 px-3 py-2 text-sm">{purpose}</p>}
                    <TypeFields form={form} type={type} saved={null} />
                    <NameField form={form} type={type} number={number} />
                    <SecurityNote />
                    <FormFooter form={form} pending={createCredential.isPending} label="Save" cancelHref={purpose ? back.href : "/credentials"} />
                </form>
                <aside className="lg:sticky lg:top-6">
                    <HelpCard type={type} />
                </aside>
            </div>
        </div>
    )
}

/** After saving from a step's link: the step's tab already lists it when you go back. */
function SavedForStep({ name }: { name: string }) {
    const [closeBlocked, setCloseBlocked] = useState(false)
    return (
        <div className="mx-auto flex w-full max-w-md flex-col items-center px-4 py-16 text-center">
            <CheckCircle2Icon className="size-10 text-primary" />
            <h1 className="mt-4 text-xl font-semibold tracking-tight">{name} is saved</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
                Go back to the tab with your workflow. The step lists it as soon as you return.
            </p>
            {closeBlocked && <p className="mt-3 text-sm font-medium">Your browser kept this tab open: close it yourself, or switch tabs.</p>}
            <div className="mt-6 flex gap-2">
                <Button variant="outline" asChild><Link href="/credentials">All credentials</Link></Button>
                <Button onClick={() => { window.close(); setTimeout(() => setCloseBlocked(true), 300) }}>Close this tab</Button>
            </div>
        </div>
    )
}

/* ---------- Saved credential ---------- */

export const CredentialEditor = ({ id }: { id: string }) => {
    const { data } = useSuspenseCredential(id)
    // Remount after each save, so the form starts from what was saved.
    return <EditCredential key={`${data.id}-${String(data.updatedAt)}`} credential={data} />
}

function EditCredential({ credential }: { credential: SavedCredential }) {
    const router = useRouter()
    const updateCredential = useUpdateCredential()
    const [deleting, setDeleting] = useState(false)
    const sendTest = useSendTestMessage()
    const info = CREDENTIAL_TYPES[credential.type]
    const steps = credential.workflows.reduce((total, workflow) => total + workflow.steps, 0)
    const pika = usePikaUses(credential.id)
    const files = useFilesIn(credential)
    const hasQuests = useQuestsIn(credential)
    const hasCodebases = useCodebasesIn(credential)
    const hasKeeper = useKeeperIn(credential)
    const hasMoney = useMoneyIn(credential)
    const check = useKeyCheck(credential.id)

    const form = useForm<FormValues>({
        resolver: zodResolver(schemaFor({ appId: credential.details.appId, projectUrl: credential.details.projectUrl, accountSid: credential.details.accountSid })),
        defaultValues: {
            name: credential.name,
            type: credential.type,
            value: "",
            appId: credential.details.appId ?? "",
            appSecret: "",
            configId: credential.details.configId ?? "",
            accountId: credential.details.accountId ?? "",
            phoneNumberId: credential.details.phoneNumberId ?? "",
            projectUrl: credential.details.projectUrl ?? "",
            accountSid: credential.details.accountSid ?? "",
            sender: credential.details.sender ?? "",
        },
    })

    const onSubmit = (values: FormValues) => {
        const name = values.name.trim() || defaultName(values.type)
        const input = isAppCredential(credential.type)
            ? { id: credential.id, name, appId: values.appId.trim(), appSecret: values.appSecret.trim() || undefined, configId: credential.type === "META_APP" ? values.configId.trim() : undefined }
            : {
                id: credential.id,
                name,
                value: values.value.trim() || undefined,
                accountId: credential.type === "CLOUDFLARE" ? values.accountId.trim() : undefined,
                phoneNumberId: credential.type === "WHATSAPP" ? values.phoneNumberId.trim() : undefined,
                projectUrl: credential.type === "SUPABASE" ? values.projectUrl.trim() : undefined,
                accountSid: credential.type === "TWILIO" ? values.accountSid.trim() : undefined,
                sender: credential.type === "TWILIO" ? values.sender.trim() : undefined,
            }
        updateCredential.mutate(input, { onError: (error) => showServerError(form, error) })
    }

    // Names in the normal font, ids and key ends in monospace.
    const details = [
        credential.details.appName && { text: credential.details.appName, mono: false },
        credential.details.appId && { text: `${credential.type === "LINKEDIN_APP" ? "Client ID" : "App ID"} ${credential.details.appId}`, mono: true },
        credential.details.accountId && { text: `Account ${credential.details.accountId}`, mono: true },
        credential.details.accountName && { text: credential.details.accountName, mono: false },
        credential.details.accountType && { text: `${credential.details.accountType} account`, mono: false },
        credential.details.sender && { text: shortSender(credential.details.sender), mono: true },
        credential.details.username && { text: `@${credential.details.username}`, mono: false },
        credential.details.verifiedName && { text: credential.details.verifiedName, mono: false },
        credential.details.phone && { text: credential.details.phone, mono: true },
        credential.details.projectUrl && { text: credential.details.projectUrl.replace(/^https:\/\//, "").split(".")[0], mono: true },
        keyRoleLabel(credential.details.keyRole) && { text: keyRoleLabel(credential.details.keyRole) as string, mono: false },
        credential.details.hint && { text: credential.details.hint, mono: true },
    ].filter((item) => !!item)

    return (
        <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <BackLink />
            <header className="flex items-center gap-4">
                <CredentialTile type={credential.type} className="size-12 rounded-2xl" />
                <div className="min-w-0">
                    <h1 className="truncate text-2xl font-semibold tracking-tight">{credential.name}</h1>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
                        <span>{isAppCredential(credential.type) ? info.label : `${info.label} ${nounOf(info.kind)}`}</span>
                        {details.map((item) => (
                            <span key={item.text} className="contents"><span aria-hidden>·</span><span className={cn(item.mono && "min-w-0 font-mono text-xs break-all")}>{item.text}</span></span>
                        ))}
                        <span aria-hidden>·</span><span>Added <RelativeTime date={credential.createdAt} /></span>
                    </p>
                </div>
            </header>

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_20rem]">
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 rounded-xl border bg-card p-5 sm:p-6" noValidate>
                    <NameField form={form} type={credential.type} />
                    <TypeFields form={form} type={credential.type} saved={credential} />
                    <SecurityNote />
                    <FormFooter form={form} pending={updateCredential.isPending} label="Save changes" cancelHref="/credentials" />
                </form>

                <aside className="space-y-4 lg:sticky lg:top-6">
                    <section className="rounded-xl border bg-card p-4">
                        <h2 className="text-sm font-medium">{credential.type === "VECTOR_DB" ? "Kept in it" : "Used by"}</h2>
                        {credential.type === "VECTOR_DB" ? (
                            <ul className="mt-2 space-y-1">
                                <li>
                                    <Link href={QUESTS_PAGE} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors -mx-2 hover:bg-muted">
                                        <ScrollTextIcon className="size-4 shrink-0 text-muted-foreground" />
                                        <span className="min-w-0 flex-1 truncate">Your life quests</span>
                                        <span className="shrink-0 text-xs text-muted-foreground">{hasQuests ? "in here" : "not in here"}</span>
                                    </Link>
                                </li>
                                <li>
                                    <Link href={MONEY_PAGE} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors -mx-2 hover:bg-muted">
                                        <WalletIcon className="size-4 shrink-0 text-muted-foreground" />
                                        <span className="min-w-0 flex-1 truncate">Your payments</span>
                                        <span className="shrink-0 text-xs text-muted-foreground">{hasMoney ? "in here" : "not in here"}</span>
                                    </Link>
                                </li>
                                <li>
                                    <Link href={KEEPER_PAGE} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors -mx-2 hover:bg-muted">
                                        <VaultIcon className="size-4 shrink-0 text-muted-foreground" />
                                        <span className="min-w-0 flex-1 truncate">Your Secret Keeper vault</span>
                                        <span className="shrink-0 text-xs text-muted-foreground">{hasKeeper ? "in here" : "not in here"}</span>
                                    </Link>
                                </li>
                                <li>
                                    <Link href={FILES_PAGE} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors -mx-2 hover:bg-muted">
                                        <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
                                        <span className="min-w-0 flex-1 truncate">Files you talk to Pika about</span>
                                        <span className="shrink-0 text-xs text-muted-foreground">{files || "none yet"}</span>
                                    </Link>
                                </li>
                                <li>
                                    <Link href={CODEBASES_PAGE} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors -mx-2 hover:bg-muted">
                                        <FolderCodeIcon className="size-4 shrink-0 text-muted-foreground" />
                                        <span className="min-w-0 flex-1 truncate">Your codebases</span>
                                        <span className="shrink-0 text-xs text-muted-foreground">{hasCodebases ? "in here" : "not in here"}</span>
                                    </Link>
                                </li>
                            </ul>
                        ) : credential.workflows.length || pika.length ? (
                            <ul className="mt-2 space-y-1">
                                {pika.length > 0 && (
                                    <li>
                                        <Link href="/pika" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors -mx-2 hover:bg-muted">
                                            <SparklesIcon className="size-4 shrink-0 text-muted-foreground" />
                                            <span className="min-w-0 flex-1 truncate">Pika</span>
                                            <span className="shrink-0 text-xs text-muted-foreground">to {listed(pika)}</span>
                                        </Link>
                                    </li>
                                )}
                                {credential.workflows.map((workflow) => (
                                    <li key={workflow.id}>
                                        <Link href={`/workflows/${workflow.id}`} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors -mx-2 hover:bg-muted">
                                            <WorkflowIcon className="size-4 shrink-0 text-muted-foreground" />
                                            <span className="min-w-0 flex-1 truncate">{workflow.name}</span>
                                            <span className="shrink-0 text-xs text-muted-foreground">{workflow.steps} step{workflow.steps === 1 ? "" : "s"}</span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="mt-1 text-sm text-muted-foreground">No step uses it yet. Choose it in {credential.type === "META_APP" ? "a Facebook or Instagram" : credential.type === "LINKEDIN_APP" ? "a LinkedIn" : withArticle(info.label)} step.</p>
                        )}
                    </section>

                    {canCheck(credential.type) && (
                        <section className="rounded-xl border bg-card p-4">
                            <div className="flex items-center justify-between gap-3">
                                <h2 className="text-sm font-medium">Does it still work?</h2>
                                <CheckButton check={check} name={credential.name} />
                            </div>
                            <p className="mt-1 text-sm text-muted-foreground">{credential.type === "VECTOR_DB" ? "Connects to your database once, the way Pika does." : `Asks ${info.label} about the saved ${secretWord(credential.type)}. It costs nothing.`}</p>
                            <CheckResult check={check} className="pt-2.5" />
                        </section>
                    )}

                    {isWebhookCredential(credential.type) && (
                        <section className="space-y-3 rounded-xl border bg-card p-4">
                            <div>
                                <h2 className="text-sm font-medium">Try it</h2>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    Posts a short message in the channel this webhook belongs to, to show it works. It uses the saved webhook, so save any change first.
                                </p>
                            </div>
                            <Button type="button" variant="outline" size="sm" disabled={sendTest.isPending} onClick={() => sendTest.mutate({ id: credential.id })}>
                                {sendTest.isPending ? <Loader2Icon className="size-3.5 animate-spin" /> : <SendIcon className="size-3.5" />}
                                {sendTest.isPending ? "Sending…" : "Send a test message"}
                            </Button>
                        </section>
                    )}

                    {credential.type === "META_APP" && (
                        <section className="space-y-3 rounded-xl border bg-card p-4">
                            <div>
                                <h2 className="text-sm font-medium">Connected Pages</h2>
                                {credential.pages.length ? (
                                    <ul className="mt-2 space-y-1.5">
                                        {credential.pages.map((page) => (
                                            <li key={page.pageId} className="text-sm">
                                                <span className="font-medium">{page.name}</span>
                                                {page.instagramUsername && <span className="text-muted-foreground"> · Instagram @{page.instagramUsername}</span>}
                                            </li>
                                        ))}
                                        <li className="pt-1 text-xs text-muted-foreground">Connected by {credential.pages[0].connectedBy}. Add or remove Pages with Reconnect in a Facebook or Instagram step.</li>
                                    </ul>
                                ) : (
                                    <p className="mt-1 text-sm text-muted-foreground">None yet. Press Connect Facebook in a Facebook or Instagram step to choose Pages.</p>
                                )}
                            </div>
                            <div className="space-y-1.5 border-t pt-3">
                                <p className="text-xs text-muted-foreground">Valid OAuth redirect URI for the app&apos;s Facebook Login settings:</p>
                                <CopyRedirectUri />
                            </div>
                            {credential.details.appId && (
                                <a href={`https://developers.facebook.com/apps/${credential.details.appId}/settings/basic/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                                    Open in Meta for Developers<ArrowUpRightIcon className="size-3.5" />
                                </a>
                            )}
                        </section>
                    )}

                    {credential.type === "LINKEDIN_APP" && (
                        <section className="space-y-3 rounded-xl border bg-card p-4">
                            <div>
                                <h2 className="text-sm font-medium">Connected profile</h2>
                                {credential.profiles.length ? (
                                    <ul className="mt-2 space-y-1.5">
                                        {credential.profiles.map((profile) => (
                                            <li key={profile.memberId} className="text-sm">
                                                <span className="font-medium">{profile.name}</span>
                                                <span className={cn("block text-xs", profile.ended ? "text-destructive" : "text-muted-foreground")}>Sign-in {profile.ended ? "ended" : "ends"} <RelativeTime date={profile.expiresAt} /></span>
                                            </li>
                                        ))}
                                        <li className="pt-1 text-xs text-muted-foreground">Press Reconnect in a LinkedIn step to renew it.</li>
                                    </ul>
                                ) : (
                                    <p className="mt-1 text-sm text-muted-foreground">None yet. Press Connect LinkedIn in a LinkedIn step.</p>
                                )}
                            </div>
                            <div className="space-y-1.5 border-t pt-3">
                                <p className="text-xs text-muted-foreground">Authorized redirect URL for the app&apos;s Auth tab:</p>
                                <CopyRedirectUri path={LINKEDIN_CALLBACK_PATH} />
                            </div>
                        </section>
                    )}

                    <section className="rounded-xl border border-destructive/25 p-4">
                        <h2 className="text-sm font-medium">Delete credential</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {steps ? "Steps that use it stop working until you choose another."
                                : pika.length ? "No step uses it, but Pika does. It moves on to the next service in your list."
                                : credential.pages.length ? "No step uses it, but its connected Pages are disconnected too."
                                    : credential.profiles.length ? "No step uses it, but its connected profile is disconnected too."
                                        : files ? `Then Pika can't read the ${files === 1 ? "file" : `${files} files`} in it any more. ${files === 1 ? "It stays" : "They stay"} in your database.`
                                            : "Nothing uses it, so nothing breaks."}
                        </p>
                        <Button type="button" variant="outline" size="sm" className="mt-3 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setDeleting(true)}>
                            <Trash2Icon className="size-3.5" />Delete
                        </Button>
                    </section>
                </aside>
            </div>

            <DeleteCredentialDialog
                credential={credential}
                steps={steps}
                pika={pika.length > 0}
                files={files}
                quests={hasQuests}
                keeper={hasKeeper}
                money={hasMoney}
                codebases={hasCodebases}
                workflows={credential.workflows.length}
                pages={credential.pages.length}
                profiles={credential.profiles.length}
                open={deleting}
                onOpenChange={setDeleting}
                onDeleted={() => router.push("/credentials")}
            />
        </div>
    )
}
