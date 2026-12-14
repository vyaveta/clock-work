"use client"

import { useState, type FormEvent } from "react"
import { UserCheckIcon } from "lucide-react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import type { VariableInfo } from "@/lib/workflow-variables"
import { Note, ResultVariable, Section, Segmented, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import { APPROVAL_FIELDS, APPROVAL_TIMEOUTS, approvalProblem, timeoutOf, type ApprovalData, type ApprovalField } from "./config"

type Errors = Partial<Record<ApprovalField, string>>
type TextField = "title" | "details" | "content"

/** True when the emailed link would only open on the computer the app runs on. */
const LOCAL_LINKS = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000")

export function ApprovalDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: ApprovalData
    onSave: (value: ApprovalData) => void
    variables: VariableInfo[]
}) {
    const [form, setForm] = useState(value)
    const [someoneElse, setSomeoneElse] = useState(Boolean(value.approverEmail))
    const [errors, setErrors] = useState<Errors>({})
    const lastField = useLastTextField()

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setSomeoneElse(Boolean(value.approverEmail))
            setErrors({})
        }
    }

    const set = (changes: Partial<ApprovalData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    // A chip goes into the field used last, or the question.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const field = (element?.name || "title") as TextField
        set({ [field]: insertAtCursor(element, form[field], token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: ApprovalData = {
            ...form,
            title: form.title.trim(),
            details: form.details.trim(),
            content: form.content.trim(),
            approverEmail: form.sendEmail && someoneElse ? form.approverEmail.trim() : "",
        }
        const problem = approvalProblem(next)
        if (problem) return setErrors({ [problem.field]: problem.message })
        if (form.sendEmail && someoneElse && !next.approverEmail) return setErrors({ approverEmail: "Enter their email address, or choose Me." })
        onSave(next)
        onOpenChange(false)
    }

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={UserCheckIcon}
            title="Approval"
            description="Stops the run until someone approves or rejects, then goes on down that path."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Waits up to {timeoutOf(form.expiresIn).label}.</>}
            aside={(
                <>
                    <AsideTitle>How it works</AsideTitle>
                    <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                        <li>The run stops here and the request appears on the <span className="font-medium text-foreground">Approvals</span> page.</li>
                        <li><span className="font-medium text-foreground">Approve</span> runs the steps on the Approved output.</li>
                        <li><span className="font-medium text-foreground">Reject</span>, or no answer in time, runs the steps on the Rejected output.</li>
                        <li>Nothing runs while it waits. Restarting the app keeps the wait, but restarting a local Inngest server forgets it.</li>
                        <li>Inside For each, every item asks on its own, one after another. To approve a whole list once, put this step before the loop.</li>
                        <li>On Inngest&apos;s free plan a whole run, waits included, can last up to 30 days.</li>
                    </ul>
                </>
            )}
        >
            <Section title="The request">
                <div className="space-y-4">
                    <Field data-invalid={!!errors.title}>
                        <FieldLabel htmlFor="approval-title">What needs approving?</FieldLabel>
                        <Input id="approval-title" name="title" data-variables value={form.title} onChange={(event) => set({ title: event.target.value })} placeholder="Send this email to {{item.name}}?" aria-invalid={!!errors.title} />
                        {errors.title && <FieldError>{errors.title}</FieldError>}
                    </Field>
                    <Field data-invalid={!!errors.content}>
                        <FieldLabel htmlFor="approval-content">Text to review (optional)</FieldLabel>
                        <Textarea id="approval-content" name="content" data-variables value={form.content} onChange={(event) => set({ content: event.target.value })} rows={3} className="max-h-60" placeholder="{{aiPost}}" aria-invalid={!!errors.content} />
                        {errors.content
                            ? <FieldError>{errors.content}</FieldError>
                            : <FieldDescription>Shown in full to whoever decides, for example a draft an AI step wrote.</FieldDescription>}
                    </Field>
                    {form.content.trim() && (
                        <ToggleRow checked={form.editable} onChange={(editable) => set({ editable })} title="Let them edit the text before approving">
                            Later steps get the edited text as {"{{"}{form.variableName || "approval"}.text{"}}"}. Use that, not the original.
                        </ToggleRow>
                    )}
                    <Field data-invalid={!!errors.details}>
                        <FieldLabel htmlFor="approval-details">More details (optional)</FieldLabel>
                        <Textarea id="approval-details" name="details" data-variables value={form.details} onChange={(event) => set({ details: event.target.value })} rows={2} className="max-h-40" placeholder="To: {{item.email}}" aria-invalid={!!errors.details} />
                        {errors.details && <FieldError>{errors.details}</FieldError>}
                    </Field>
                    <VariableChips variables={variables} onInsert={insertVariable} />
                </div>
            </Section>

            <Section title="Who is asked">
                <ToggleRow checked={form.sendEmail} onChange={(sendEmail) => set({ sendEmail })} title="Email a link to decide from">
                    Without it, the request only waits on the Approvals page.
                </ToggleRow>
                {form.sendEmail && (
                    <div className="space-y-3">
                        <GoogleAccountPanel need="gmail" />
                        <Field data-invalid={!!errors.approverEmail}>
                            <FieldLabel>Send it to</FieldLabel>
                            <Segmented
                                label="Send it to"
                                value={someoneElse ? "other" : "me"}
                                onChange={(next) => {
                                    setSomeoneElse(next === "other")
                                    setErrors({})
                                }}
                                options={[{ value: "me", label: "Me" }, { value: "other", label: "Someone else" }]}
                                className="self-start"
                            />
                            {someoneElse && (
                                <Input
                                    type="email"
                                    aria-label="Their email address"
                                    value={form.approverEmail}
                                    onChange={(event) => set({ approverEmail: event.target.value })}
                                    placeholder="manager@example.com"
                                    aria-invalid={!!errors.approverEmail}
                                />
                            )}
                            {errors.approverEmail
                                ? <FieldError>{errors.approverEmail}</FieldError>
                                : <FieldDescription>{someoneElse ? "They don't need an account: anyone with the link can answer." : "Your own account's address."}</FieldDescription>}
                        </Field>
                        {LOCAL_LINKS && <Note tone="warning">The app runs on localhost, so the link in the email only opens on this computer.</Note>}
                    </div>
                )}
            </Section>

            <Section title="Wait up to" description="No answer in this time counts as rejected.">
                <Segmented
                    label="Wait up to"
                    value={form.expiresIn}
                    onChange={(expiresIn) => set({ expiresIn })}
                    options={APPROVAL_TIMEOUTS.map((option) => ({ value: option.value, label: option.label }))}
                />
            </Section>

            <ResultVariable
                id="approval-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="approval"
                outputs={APPROVAL_FIELDS}
            />
        </NodeDialog>
    )
}
