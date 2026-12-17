"use client"

import { useState, type FormEvent } from "react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { ChatPreview } from "@/features/chat/components/chat-preview"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import type { VariableInfo } from "@/lib/workflow-variables"
import { ResultVariable, Section, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import { SLACK_FIELDS, slackProblem, type SlackField, type SlackMessageData } from "./config"

type Errors = Partial<Record<SlackField, string>>

export function SlackMessageDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: SlackMessageData
    onSave: (value: SlackMessageData) => void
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

    const set = (changes: Partial<SlackMessageData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    const insertVariable = (token: string) => {
        const element = lastField.current()
        set({ message: insertAtCursor(element, form.message, token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: SlackMessageData = { ...form, message: form.message.trim() }
        const problem = slackProblem(next)
        if (problem) return setErrors({ [problem.field]: problem.message })
        onSave(next)
        onOpenChange(false)
    }

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/slack.svg"
            title="Send to Slack"
            description="Posts a message in a Slack channel, through a webhook."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            aside={(
                <>
                    <AsideTitle>Preview</AsideTitle>
                    <ChatPreview service="slack" text={form.message} />
                    <p className="mt-2 text-xs text-muted-foreground">Highlighted words are variables. They are filled in when the workflow runs.</p>

                    <div className="mt-6">
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>A webhook is made in your Slack app, under <span className="font-medium text-foreground">Incoming Webhooks</span>, and posts to the channel you picked.</li>
                            <li>Nobody is notified by <span className="font-medium text-foreground">@channel</span>, <span className="font-medium text-foreground">@here</span> or a name unless you switch pings on.</li>
                            <li>Inside For each, one message goes out per item. If Slack says to slow down, the step waits and tries again.</li>
                            <li>Nothing is posted twice: a message is only sent again when Slack says it did not take it.</li>
                        </ul>
                    </div>
                </>
            )}
        >
            <Section title="Where to send it" description="A webhook posts to one channel. Save one for each channel under Credentials.">
                <CredentialSelect
                    type="SLACK_WEBHOOK"
                    enabled={open}
                    value={form.credentialId}
                    onChange={(credentialId) => set({ credentialId })}
                    error={errors.credentialId ? { message: errors.credentialId } : undefined}
                />
            </Section>

            <Section title="The message">
                <Field data-invalid={!!errors.message}>
                    <FieldLabel htmlFor="slack-message">Message</FieldLabel>
                    <Textarea
                        id="slack-message"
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
                        : <FieldDescription>Slack shows *bold*, _italics_ and `code`. Links look like &lt;https://example.com|a name&gt;.</FieldDescription>}
                </Field>
                <VariableChips variables={variables} onInsert={insertVariable} />
            </Section>

            <ToggleRow checked={form.markdown} onChange={(markdown) => set({ markdown })} title="Turn Markdown into Slack formatting">
                What an AI writes, like **bold**, [a link](https://example.com), # headings and - lists, becomes Slack&apos;s *bold*, links and bullets. Code is left as it is.
            </ToggleRow>

            <ToggleRow checked={form.allowMentions} onChange={(allowMentions) => set({ allowMentions })} title="Notify people who are @mentioned">
                Off: &lt;!channel&gt;, &lt;!here&gt; and &lt;@U123&gt; show as plain text, so nobody gets a notification. Leave it off when the message holds text from outside, like form answers or an AI reply.
            </ToggleRow>

            <ResultVariable
                id="slack-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="slack"
                outputs={SLACK_FIELDS}
            />
        </NodeDialog>
    )
}
