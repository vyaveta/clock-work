"use client"

import { useState, type FormEvent } from "react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ChatPreview } from "@/features/chat/components/chat-preview"
import { DISCORD_MAX_CHARS, DISCORD_MAX_PARTS, DISCORD_NAME_MAX } from "@/features/chat/discord"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import type { VariableInfo } from "@/lib/workflow-variables"
import { ResultVariable, Section, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import { DISCORD_FIELDS, discordProblem, type DiscordField, type DiscordMessageData } from "./config"

type Errors = Partial<Record<DiscordField, string>>
type TextField = "message" | "senderName" | "avatarUrl"

export function DiscordMessageDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: DiscordMessageData
    onSave: (value: DiscordMessageData) => void
    variables: VariableInfo[]
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
    const lastField = useLastTextField()

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setErrors({})
        }
    }

    const set = (changes: Partial<DiscordMessageData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    // A chip goes into the field used last, or the message.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const field = (element?.name || "message") as TextField
        set({ [field]: insertAtCursor(element, form[field], token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: DiscordMessageData = { ...form, message: form.message.trim(), senderName: form.senderName.trim(), avatarUrl: form.avatarUrl.trim() }
        const problem = discordProblem(next)
        if (problem) return setErrors({ [problem.field]: problem.message })
        onSave(next)
        onOpenChange(false)
    }

    // Only when no variable is in it can the length be known before the run.
    const known = !/\{\{[^}]+\}\}/.test(form.message)
    const parts = known ? Math.ceil(form.message.trim().length / DISCORD_MAX_CHARS) : 0

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/discord.svg"
            title="Send to Discord"
            description="Posts a message in a Discord channel, through a webhook."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Over {DISCORD_MAX_CHARS.toLocaleString()} characters, it is sent as several messages.</>}
            aside={(
                <>
                    <AsideTitle>Preview</AsideTitle>
                    <ChatPreview service="discord" name={form.senderName} avatar={form.avatarUrl} text={form.message} />
                    <p className="mt-2 text-xs text-muted-foreground">Highlighted words are variables. They are filled in when the workflow runs.</p>

                    <div className="mt-6">
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>A webhook is made in Discord, under the channel&apos;s <span className="font-medium text-foreground">Integrations</span> settings, and posts to that one channel.</li>
                            <li>Nobody is notified by an <span className="font-medium text-foreground">@mention</span> unless you switch pings on.</li>
                            <li>Inside For each, one message goes out per item. If Discord says to slow down, the step waits and tries again.</li>
                            <li>Nothing is posted twice: a message is only sent again when Discord says it did not take it.</li>
                        </ul>
                    </div>
                </>
            )}
        >
            <Section title="Where to send it" description="A webhook posts to one channel. Save one for each channel under Credentials.">
                <CredentialSelect
                    type="DISCORD_WEBHOOK"
                    enabled={open}
                    value={form.credentialId}
                    onChange={(credentialId) => set({ credentialId })}
                    error={errors.credentialId ? { message: errors.credentialId } : undefined}
                />
            </Section>

            <Section title="The message">
                <Field data-invalid={!!errors.message}>
                    <FieldLabel htmlFor="discord-message">Message</FieldLabel>
                    <Textarea
                        id="discord-message"
                        name="message"
                        data-variables
                        value={form.message}
                        onChange={(event) => set({ message: event.target.value })}
                        rows={5}
                        className="max-h-72"
                        placeholder="New job: {{job.title}} at {{job.company}}"
                        aria-invalid={!!errors.message}
                    />
                    {errors.message
                        ? <FieldError>{errors.message}</FieldError>
                        : (
                            <FieldDescription>
                                Discord shows **bold**, *italics* and `code`.
                                {known && parts > 1 && <> This one is sent as {parts} messages{parts > DISCORD_MAX_PARTS ? `, more than the ${DISCORD_MAX_PARTS} allowed` : ""}.</>}
                            </FieldDescription>
                        )}
                </Field>
                <VariableChips variables={variables} onInsert={insertVariable} />
            </Section>

            <Section title="Who it comes from" description="Optional. Leave both empty to use the webhook's own name and picture.">
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field data-invalid={!!errors.senderName}>
                        <FieldLabel htmlFor="discord-sender">Name</FieldLabel>
                        <Input
                            id="discord-sender"
                            name="senderName"
                            data-variables
                            value={form.senderName}
                            onChange={(event) => set({ senderName: event.target.value })}
                            placeholder="Job alerts"
                            aria-invalid={!!errors.senderName}
                        />
                        {errors.senderName ? <FieldError>{errors.senderName}</FieldError> : <FieldDescription>Up to {DISCORD_NAME_MAX} characters.</FieldDescription>}
                    </Field>
                    <Field data-invalid={!!errors.avatarUrl}>
                        <FieldLabel htmlFor="discord-avatar">Picture link</FieldLabel>
                        <Input
                            id="discord-avatar"
                            name="avatarUrl"
                            data-variables
                            value={form.avatarUrl}
                            onChange={(event) => set({ avatarUrl: event.target.value })}
                            placeholder="https://example.com/logo.png"
                            aria-invalid={!!errors.avatarUrl}
                        />
                        {errors.avatarUrl ? <FieldError>{errors.avatarUrl}</FieldError> : <FieldDescription>A public link to an image.</FieldDescription>}
                    </Field>
                </div>
            </Section>

            <ToggleRow checked={form.allowMentions} onChange={(allowMentions) => set({ allowMentions })} title="Notify people who are @mentioned">
                Off: &ldquo;@everyone&rdquo;, &ldquo;@here&rdquo; and &lt;@id&gt; still show, but nobody gets a notification. Leave it off when the message holds text from outside, like form answers or an AI reply.
            </ToggleRow>

            <ResultVariable
                id="discord-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="discord"
                outputs={DISCORD_FIELDS}
            />
        </NodeDialog>
    )
}
