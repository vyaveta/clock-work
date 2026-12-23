"use client"

import { useCallback, useEffect, useState, type FormEvent } from "react"
import { CheckIcon, CopyIcon, KeyRoundIcon, TriangleAlertIcon, WebhookIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { CopyToken, Note, Section, Segmented } from "@/features/executions/components/shared/fields"
import { AsideTitle, NodeDialog } from "@/features/executions/components/shared/node-dialog"
import { WORKFLOW_SAVED_EVENT } from "@/features/editor/lib/workflow-saved"
import { getWebhookUrl } from "./actions"
import { CALLS_PER_MINUTE, MAX_BODY_KB, WEBHOOK_FIELDS, WEBHOOK_VARIABLE } from "./config"

type Example = "curl" | "powershell" | "javascript"

/** A call that sends a list of emails, written for the tool the person uses. */
function exampleCall(kind: Example, url: string) {
    const body = '{"emails": ["ada@example.com", "grace@example.com"]}'
    switch (kind) {
        case "curl":
            return `curl -X POST "${url}" \\\n  -H "Content-Type: application/json" \\\n  -d '${body}'`
        case "powershell":
            return `Invoke-RestMethod -Method Post -Uri "${url}" \`\n  -ContentType "application/json" \`\n  -Body '${body}'`
        case "javascript":
            return `await fetch("${url}", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({ emails: ["ada@example.com", "grace@example.com"] }),\n})`
    }
}

async function copy(text: string, what: string) {
    try {
        await navigator.clipboard.writeText(text)
        toast.success(`${what} copied`)
    } catch {
        toast.error(`Could not copy the ${what.toLowerCase()}`)
    }
}

export function WebhookTriggerDialog({ open, onOpenChange, nodeId }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    nodeId: string
}) {
    // undefined: still asking. null: the trigger isn't saved yet, so it has no URL yet.
    const [url, setUrl] = useState<string | null | undefined>(undefined)
    const [example, setExample] = useState<Example>("curl")
    const [saves, setSaves] = useState(0)

    // A trigger added since the last save has no URL until the workflow is saved, so ask again then.
    useEffect(() => {
        const onSaved = () => setSaves((count) => count + 1)
        window.addEventListener(WORKFLOW_SAVED_EVENT, onSaved)
        return () => window.removeEventListener(WORKFLOW_SAVED_EVENT, onSaved)
    }, [])

    // The URL is made on the server, which only makes it for the owner of a saved trigger.
    useEffect(() => {
        if (!open) return
        let current = true
        getWebhookUrl(nodeId)
            .then((next) => current && setUrl(next))
            .catch(() => {
                if (!current) return
                setUrl(null)
                toast.error("Could not get this trigger's URL")
            })
        return () => { current = false }
    }, [open, nodeId, saves])

    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) setUrl(undefined)
    }

    const submit = useCallback((event: FormEvent) => {
        event.preventDefault()
        onOpenChange(false)
    }, [onOpenChange])

    const call = url ? exampleCall(example, url) : ""
    // The same check the Google Sheets trigger makes: other services can't reach this computer.
    const localhost = !!url && ["//localhost", "//127.0.0.1"].some((host) => url.includes(host))

    const aside = (
        <div className="space-y-6 text-sm">
            <div>
                <AsideTitle>How it works</AsideTitle>
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li>Every call to the URL starts one run of this workflow. GET, POST, PUT, PATCH and DELETE all work.</li>
                    <li>The caller gets &ldquo;Workflow started&rdquo; straight away. The workflow runs in the background, so the caller doesn&apos;t see its result.</li>
                    <li>JSON, URL-encoded forms and plain text are understood. A body can be up to about {MAX_BODY_KB} KB.</li>
                    <li>Each URL accepts up to {CALLS_PER_MINUTE} calls a minute. Beyond that the caller gets a 429 answer until the minute is over.</li>
                    <li>The workflow must be saved. Deleting this trigger, or saving the workflow without it, turns its URL off.</li>
                </ul>
            </div>
            <div>
                <AsideTitle>Keep it private</AsideTitle>
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li>The URL is the only thing protecting this trigger. Anyone who has it can start the workflow.</li>
                    <li>A copy of the workflow, or a duplicated trigger, gets a URL of its own.</li>
                    <li>To get a new URL, add a new Webhook trigger, connect it in place of this one and delete this one.</li>
                </ul>
            </div>
        </div>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={WebhookIcon}
            title="Webhook trigger"
            description="Gives this workflow a URL. Each time something calls it, the workflow runs."
            onSubmit={submit}
            aside={aside}
            submitLabel="Done"
            footer="Nothing to set up: the URL is the trigger."
        >
            <Section title="Your URL" description="Call it from another app, a form or a script.">
                {url === undefined && <div className="h-9 animate-pulse rounded-lg bg-muted" aria-label="Loading the URL" />}
                {url && (
                    <div className="flex gap-2">
                        <Input
                            aria-label="Webhook URL"
                            data-pika="secret"
                            value={url}
                            readOnly
                            spellCheck={false}
                            onFocus={(event) => event.currentTarget.select()}
                            className="font-mono text-[13px]"
                        />
                        <Button type="button" variant="outline" size="icon" aria-label="Copy the URL" title="Copy the URL" onClick={() => copy(url, "URL")}>
                            <CopyIcon className="size-4" />
                        </Button>
                    </div>
                )}
                {url === null && (
                    <Note tone="warning" icon={KeyRoundIcon}>
                        This trigger has no URL yet. Save the workflow, and the URL appears here.
                    </Note>
                )}
                {url && (
                    <Note icon={KeyRoundIcon}>
                        Anyone with this URL can start the workflow. Treat it like a password.
                    </Note>
                )}
                {localhost && (
                    <Note tone="warning" icon={TriangleAlertIcon}>
                        This address only works on this computer. For other services to call it, start a public tunnel, set NEXT_PUBLIC_APP_URL to its address and restart Clock Work.
                    </Note>
                )}
            </Section>

            <Section title="What the workflow receives" description="Later steps can use what the call sent.">
                <ul className="space-y-2">
                    {WEBHOOK_FIELDS.map(([path, description]) => (
                        <li key={path} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            <CopyToken token={`{{${WEBHOOK_VARIABLE}.${path}}}`} />
                            <span className="min-w-0 text-xs text-muted-foreground">{description}</span>
                        </li>
                    ))}
                </ul>
                <Note icon={CheckIcon}>
                    To email a list, send JSON like <code className="rounded bg-background px-1 font-mono">{'{"emails": [...]}'}</code> and
                    put <code className="rounded bg-background px-1 font-mono">{"{{webhook.body.emails}}"}</code> in a For each item node.
                </Note>
            </Section>

            {url && (
                <Section
                    title="Try it"
                    description="This call sends a list of emails."
                    action={
                        <Segmented
                            label="Example for"
                            value={example}
                            onChange={setExample}
                            options={[
                                { value: "curl", label: "curl" },
                                { value: "powershell", label: "PowerShell" },
                                { value: "javascript", label: "JavaScript" },
                            ]}
                        />
                    }
                >
                    <div className="relative">
                        <pre data-pika="secret" className="max-h-44 overflow-auto rounded-xl border bg-muted/40 p-3 pr-11 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all">{call}</pre>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="absolute top-1.5 right-1.5 size-8"
                            aria-label="Copy the example"
                            title="Copy the example"
                            onClick={() => copy(call, "Example")}
                        >
                            <CopyIcon className="size-4" />
                        </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">The workflow starts when the call arrives. Look at the run history to see what it received.</p>
                </Section>
            )}
        </NodeDialog>
    )
}
