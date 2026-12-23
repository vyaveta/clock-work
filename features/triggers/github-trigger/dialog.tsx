"use client"

import { useEffect, useState, type FormEvent } from "react"
import { CopyIcon, KeyRoundIcon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { CopyToken, Note, Section } from "@/features/executions/components/shared/fields"
import { AsideTitle, NodeDialog } from "@/features/executions/components/shared/node-dialog"
import { WORKFLOW_SAVED_EVENT } from "@/features/editor/lib/workflow-saved"
import { GITHUB_EVENTS, GITHUB_TRIGGER_FIELDS, type GithubEventKey, type GithubTriggerData } from "@/features/github/config"
import { getGithubWebhookUrl } from "./actions"

async function copy(text: string, what: string) {
    try {
        await navigator.clipboard.writeText(text)
        toast.success(`${what} copied`)
    } catch {
        toast.error(`Could not copy the ${what.toLowerCase()}`)
    }
}

export function GithubTriggerDialog({ open, onOpenChange, nodeId, value, onSave }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    nodeId: string
    value: GithubTriggerData
    onSave: (value: GithubTriggerData) => void
}) {
    const [form, setForm] = useState(value)
    // undefined: still asking. null: the trigger isn't saved yet, so it has no URL yet.
    const [url, setUrl] = useState<string | null | undefined>(undefined)
    const [saves, setSaves] = useState(0)

    // A trigger added since the last save has no URL until the workflow is saved, so ask again then.
    useEffect(() => {
        const onSaved = () => setSaves((count) => count + 1)
        window.addEventListener(WORKFLOW_SAVED_EVENT, onSaved)
        return () => window.removeEventListener(WORKFLOW_SAVED_EVENT, onSaved)
    }, [])

    useEffect(() => {
        if (!open) return
        let current = true
        getGithubWebhookUrl(nodeId)
            .then((next) => current && setUrl(next))
            .catch(() => {
                if (!current) return
                setUrl(null)
                toast.error("Could not get this trigger's URL")
            })
        return () => { current = false }
    }, [open, nodeId, saves])

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setUrl(undefined)
        }
    }

    const toggle = (event: GithubEventKey, on: boolean) =>
        setForm((current) => ({ ...current, events: on ? [...current.events, event] : current.events.filter((item) => item !== event) }))

    const save = (event: FormEvent) => {
        event.preventDefault()
        onSave({ events: GITHUB_EVENTS.map((item) => item.value).filter((item) => form.events.includes(item)), branch: form.branch.trim().replace(/^refs\/heads\//, "") })
        onOpenChange(false)
    }

    const localhost = !!url && ["//localhost", "//127.0.0.1"].some((host) => url.includes(host))
    const needsGithub = [...new Set((form.events.length ? GITHUB_EVENTS.filter((item) => form.events.includes(item.value)) : GITHUB_EVENTS).map((item) => item.github))]

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/github.svg"
            title="GitHub trigger"
            description="Starts this workflow when something happens in a GitHub repository."
            onSubmit={save}
            footer="GitHub sends the event to your URL. Nothing is stored on GitHub except the webhook you add."
            aside={(
                <div className="space-y-6 text-sm">
                    <div>
                        <AsideTitle>Set it up in GitHub</AsideTitle>
                        <ol className="list-decimal space-y-1.5 pl-4 text-xs text-muted-foreground">
                            <li>Save this workflow, then copy the URL here.</li>
                            <li>In your repository, open <span className="font-medium text-foreground">Settings → Webhooks → Add webhook</span>.</li>
                            <li>Paste the URL as the <span className="font-medium text-foreground">Payload URL</span>, and choose <span className="font-medium text-foreground">application/json</span> as the content type.</li>
                            <li>Leave the secret empty. The URL is the secret.</li>
                            <li>Choose <span className="font-medium text-foreground">Let me select individual events</span> and tick: {needsGithub.join(", ")}.</li>
                        </ol>
                    </div>
                    <div>
                        <AsideTitle>Keep it private</AsideTitle>
                        <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                            <li>Anyone who has the URL can start the workflow. Treat it like a password.</li>
                            <li>A copy of the workflow gets a URL of its own.</li>
                            <li>GitHub keeps what each delivery sent. A run starts only for the events you chose here; the rest are answered and ignored.</li>
                        </ul>
                    </div>
                </div>
            )}
        >
            <Section title="Your URL" description="Paste it into your repository's webhook settings.">
                {url === undefined && <div className="h-9 animate-pulse rounded-lg bg-muted" aria-label="Loading the URL" />}
                {url && (
                    <div className="flex gap-2">
                        <Input aria-label="GitHub webhook URL" data-pika="secret" value={url} readOnly spellCheck={false} onFocus={(event) => event.currentTarget.select()} className="font-mono text-[13px]" />
                        <Button type="button" variant="outline" size="icon" aria-label="Copy the URL" title="Copy the URL" onClick={() => copy(url, "URL")}>
                            <CopyIcon className="size-4" />
                        </Button>
                    </div>
                )}
                {url === null && <Note tone="warning" icon={KeyRoundIcon}>This trigger has no URL yet. Save the workflow, and the URL appears here.</Note>}
                {url && <Note icon={KeyRoundIcon}>Anyone with this URL can start the workflow. Treat it like a password.</Note>}
                {localhost && (
                    <Note tone="warning" icon={TriangleAlertIcon}>
                        This address only works on this computer. For GitHub to call it, start a public tunnel, set NEXT_PUBLIC_APP_URL to its address and restart Clock Work.
                    </Note>
                )}
            </Section>

            <Section title="When to start" description="Choose none to start on every event GitHub sends.">
                <ul className="space-y-1.5">
                    {GITHUB_EVENTS.map((item) => (
                        <li key={item.value}>
                            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-sm has-[:checked]:border-primary/50 has-[:checked]:bg-primary/5">
                                <Checkbox checked={form.events.includes(item.value)} onCheckedChange={(checked) => toggle(item.value, checked === true)} className="mt-0.5" />
                                <span>
                                    <span className="font-medium">{item.label}</span>
                                    <span className="block text-xs text-muted-foreground">{item.hint}</span>
                                </span>
                            </label>
                        </li>
                    ))}
                </ul>
                {(form.events.length === 0 || form.events.includes("push")) && (
                    <div className="space-y-1.5">
                        <label htmlFor="github-branch" className="text-sm font-medium">Only this branch for pushes<span className="ml-2 text-xs font-normal text-muted-foreground">Optional</span></label>
                        <Input id="github-branch" value={form.branch} onChange={(event) => setForm((current) => ({ ...current, branch: event.target.value }))} placeholder="main" spellCheck={false} autoComplete="off" className="font-mono sm:w-60" />
                    </div>
                )}
            </Section>

            <Section title="What the workflow receives" description="Later steps can use these.">
                <ul className="space-y-2">
                    {GITHUB_TRIGGER_FIELDS.map(([path, description]) => (
                        <li key={path} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            <CopyToken token={`{{github.${path}}}`} />
                            <span className="min-w-0 text-xs text-muted-foreground">{description}</span>
                        </li>
                    ))}
                </ul>
            </Section>
        </NodeDialog>
    )
}
